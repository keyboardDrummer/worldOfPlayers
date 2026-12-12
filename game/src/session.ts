import Peer from 'peerjs';
import { Guest, Host, InputPump, JoinError, Lost, SessionMeta, Welcome, clientId, openPeer, publicPeerId, publicSize } from './net';
import { AIDirector, Personality } from './sim/ai';
import { Rng } from './sim/math';
import { fallbackPersonality, populate, worldOptionsFor } from './sim/roster';
import { Player, PlayerInput, Sim, SimCounters, emptyInput } from './sim/sim';
import { Skills } from './sim/skills';
import { Wardrobe } from './sim/cosmetics';
import { World } from './sim/world';

/**
 * Public games: everyone who picks "Public game" plays in the same game, public game 1, until it has
 * PUBLIC_PLAYERS humans; then newcomers go to game 2, and so on. AI players fill the places humans do
 * not take. Public games of different builds of the game are separate (see BUILD_ID).
 *
 * There is no server: a public game is a well-known PeerJS id, and whoever holds that id hosts the game.
 * The first player to find it free takes it and starts the game. The host passes the game to a guest
 * that can host better, or when its tab goes into the background (a hidden tab stops running the game).
 * When the host disappears, the best guest takes over from its copy of the game, which has everything
 * needed to carry on (see Host.wire); the others reconnect to the same id and keep their players.
 */

/** Public games tried before giving up. */
const MAX_PUBLIC_GAMES = 50;
/** How long to keep trying to carry on a game after its host disappeared. */
const MOVE_TIMEOUT = 90000;
/** Each next guest in line waits this much longer before trying to take over a game whose host disappeared. */
const RANK_WAIT = 4000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rand = () => (Math.random() * 1e9) | 0;

export interface PublicPlayer {
  name: string;
  skills: Skills;
  wardrobe?: Wardrobe;
}

export type Role = 'host' | 'guest' | 'moving';

export class PublicSession {
  readonly client = clientId();
  role: Role = 'guest';
  /** Which public game (1, 2, ...). */
  n = 1;
  sim!: Sim;
  me!: Player;
  host: Host | null = null;
  ai: AIDirector | null = null;
  guest: Guest;
  /** Players in the game, humans and AI. */
  readonly size = publicSize();
  /** Shown while the game moves to another host. */
  notice = '';
  private readonly pump: InputPump;
  private readonly rng = new Rng(rand());
  /** Called when something the status line shows changed. */
  onChange: () => void = () => {};
  /** The game could not carry on. */
  onFailed: (why: string) => void = () => {};

  private constructor(private readonly player: PublicPlayer) {
    this.guest = this.newGuest();
    this.pump = new InputPump((i) => this.guest.sendInput(i));
  }

  get peerId() {
    return publicPeerId(this.n, this.size);
  }

  private hello() {
    return { name: this.player.name, skills: this.player.skills, wardrobe: this.player.wardrobe, client: this.client };
  }

  /** Finds a public game with room and joins it, or starts one. */
  static async join(player: PublicPlayer, progress: (text: string) => void = () => {}): Promise<PublicSession> {
    const s = new PublicSession(player);
    for (let n = 1; n <= MAX_PUBLIC_GAMES; n++) {
      s.n = n;
      for (let tries = 0; tries < 3; tries++) {
        progress(n === 1 ? 'Looking for the public game…' : `Public game ${n - 1} is full. Trying game ${n}…`);
        let failure: JoinError;
        try {
          const w = await s.guest.join(s.peerId, s.hello(), 10000);
          await s.startGuest(w);
          return s;
        } catch (err) {
          if (!(err instanceof JoinError)) throw err;
          failure = err;
        }
        if (failure.kind === 'network') throw failure;
        // Full, or held by a host that does not answer: try the next game.
        if (failure.kind !== 'unavailable') break;
        // Nobody hosts it: start it.
        progress(`Starting public game ${n}…`);
        let peer: Peer;
        try {
          peer = await openPeer(s.peerId);
        } catch (err) {
          // Someone else just started it: join theirs.
          if ((err as { type?: string }).type === 'unavailable-id') continue;
          throw new JoinError('network', `Could not reach the signaling server (${(err as { type?: string }).type ?? (err as Error).message}).`);
        }
        s.guest.releasePeer();
        await s.startHost(peer);
        return s;
      }
    }
    throw new JoinError('full', 'All public games are full. Try again later, or play a private game.');
  }

  /** The first host of a new public game. */
  private async startHost(peer: Peer) {
    const sim = new Sim(new World(rand()), rand(), worldOptionsFor(this.size));
    const ai = new AIDirector(sim, rand());
    this.sim = sim;
    this.me = populate(sim, ai, { humanName: this.player.name, humanSkills: this.player.skills, bots: this.size - 1, wardrobe: this.player.wardrobe });
    await this.hostWith(peer, ai);
  }

  private async hostWith(peer: Peer, ai: AIDirector, resume?: Host['meta']) {
    const sim = this.sim;
    const host = new Host(sim, {
      clientId: this.client,
      selfId: this.me.id,
      maxHumans: this.size,
      spawnNear: () => sim.world.findLand(this.rng, sim.world.spawnPoint, 2, 12),
      crowd: this.size,
      ai,
      migrate: true,
      resume,
    });
    host.onChange = () => this.onChange();
    host.onHandoff = (to) => this.stepDown(to);
    await host.start(this.peerId, peer);
    this.host = host;
    this.ai = ai;
    this.role = 'host';
    this.notice = '';
    this.onChange();
  }

  private newGuest() {
    const g = new Guest(true);
    g.onLost = (lost) => void this.move(lost);
    return g;
  }

  /** Joined as a guest: wait for the game state, which brings our own player. */
  private async startGuest(w: Welcome) {
    const sim = new Sim(new World(w.worldSeed));
    this.sim = sim;
    this.guest.attach(sim);
    for (let t = 0; !sim.player(w.id); t += 50) {
      if (t > 10000) throw new JoinError('timeout', 'The game did not send its state.');
      await sleep(50);
    }
    this.me = sim.player(w.id)!;
    this.role = 'guest';
    this.onChange();
  }

  /** Runs one step of the game: as its host, or by sending input to the host. */
  tick(input: PlayerInput, step: number) {
    if (this.role === 'host' && this.host && this.ai) {
      this.me.input = input;
      this.ai.update(step);
      this.sim.step(step);
    } else if (this.role === 'guest') {
      this.pump.push(input, step);
      this.guest.smooth(this.sim, step);
    } else this.guest.smooth(this.sim, step);
  }

  /** One line about the game, for the corner panel. */
  status(): string {
    if (this.role === 'moving') return this.notice;
    const humans = this.sim.players.filter((p) => p.isHuman).length;
    const ai = this.sim.players.length - humans;
    const meta = this.host?.meta ?? this.guest.meta;
    const hostId = meta ? meta.humans[meta.host] : undefined;
    const hostName = this.role === 'host' ? 'you' : (hostId !== undefined && this.sim.player(hostId)?.name) || '…';
    return `Public game ${this.n} · ${humans} ${humans === 1 ? 'person' : 'people'}, ${ai} AI · host: ${hostName}`;
  }

  /** The page closes. */
  leave() {
    if (this.host) this.host.leaving();
    else this.guest.leave();
  }

  /** This browser hosted, and handed the game to another guest: carry on as its guest. */
  private stepDown(to: string) {
    this.host = null;
    this.ai = null;
    this.guest = this.newGuest();
    this.guest.attach(this.sim);
    void this.move({ why: 'handoff', to });
  }

  /**
   * The host is gone (or handed over): carry on with the new host. The guest it named, or else the best
   * guest in line, takes over the game id; the others connect to it again. Who is next in line waits a
   * little longer before trying, so normally one guest takes over and nobody else needs to.
   */
  private async move(lost: Lost) {
    if (this.role === 'moving') return;
    this.role = 'moving';
    this.notice = lost.why === 'handoff' ? 'Moving the game to a new host…' : 'The host left. Finding a new host…';
    this.onChange();
    const meta = this.guest.meta;
    const order = lost.why === 'handoff' ? [lost.to] : (meta?.succession ?? []).filter((c) => c !== meta?.host);
    const mine = order.indexOf(this.client);
    const rank = mine < 0 ? order.length + 1 : mine;
    const named = lost.why === 'handoff' && lost.to === this.client;
    const t0 = performance.now();
    let full = 0;
    while (performance.now() - t0 < MOVE_TIMEOUT) {
      const waited = performance.now() - t0;
      if ((named || waited >= rank * RANK_WAIT) && (await this.takeOver())) return;
      // The one named takes a few seconds to take over before it also looks for someone else hosting.
      if (!named || waited > 10000) {
        try {
          const w = await this.guest.join(this.peerId, this.hello(), 5000);
          this.rejoined(w);
          return;
        } catch (err) {
          const kind = err instanceof JoinError ? err.kind : 'network';
          // Full can be a passing state while hosts switch; only believe it when it lasts.
          if (kind === 'version' || (kind === 'full' && ++full >= 3)) {
            this.fail('The game moved to a new host, but there was no room for you any more.');
            return;
          }
        }
      }
      await sleep(named ? 700 : 1000);
    }
    this.fail('Lost the connection to the game.');
  }

  /** Back in the game under the new host. */
  private rejoined(w: Welcome) {
    // Normally the same player; if the host gave us a new one, keep drawing it as "me".
    if (w.id !== this.me.id) {
      this.sim.players.splice(0, this.sim.players.length, ...this.sim.players.filter((p) => p === this.me || p.id !== w.id));
      this.me.id = w.id;
    }
    this.guest.attach(this.sim);
    this.role = 'guest';
    this.notice = '';
    this.onChange();
  }

  /** Tries to become the host of this game, carrying on from our copy of it. */
  private async takeOver(): Promise<boolean> {
    const g = this.guest;
    const meta = g.meta;
    const counters = g.counters;
    const bots = g.bots;
    // Our copy of the game is only complete with the host's notes in it.
    if (!meta || !counters) return false;
    let peer: Peer;
    try {
      peer = await openPeer(this.peerId);
    } catch {
      // Someone else hosts it (or the old host's id is not free yet).
      return false;
    }
    g.releasePeer();
    const sim = this.sim;
    g.snapToTargets(sim);
    const ai = carryOn(sim, this.me, meta, counters, bots);
    try {
      await this.hostWith(peer, ai, { ...meta, humans: { ...meta.humans, [this.client]: this.me.id } });
    } catch {
      peer.destroy();
      return false;
    }
    sim.log('join', `${this.me.name} hosts the game now`, 'info', [this.me.id]);
    return true;
  }

  private fail(why: string) {
    this.notice = why;
    this.onChange();
    this.onFailed(why);
  }
}

/**
 * Makes a guest's copy of a game ready to be hosted: ids carry on from the old host's, humans the old
 * host no longer had are dropped, and the AI players play on with their personalities (their plans
 * start afresh).
 */
export function carryOn(
  sim: Sim,
  me: Player,
  meta: SessionMeta,
  counters: SimCounters | undefined,
  bots: Record<number, Personality>,
): AIDirector {
  sim.resumeAsHost(counters);
  const humans = new Set(Object.values(meta.humans));
  for (const p of [...sim.players]) {
    p.input = emptyInput();
    if (p.isHuman && p !== me && !humans.has(p.id)) sim.removePlayer(p.id, false);
  }
  const ai = new AIDirector(sim, rand());
  for (const p of sim.players) if (!p.isHuman) ai.add(p, bots[p.id] ?? fallbackPersonality(p.id));
  return ai;
}
