import Peer, { DataConnection, PeerOptions } from 'peerjs';
import { Vec2, clampLen, dist, v, wrap, wrapDelta } from './sim/math';
import {
  ARROW_GRAVITY,
  ARROW_SPEED,
  Arrow, DroppedWeapon,
  BALL_GRAVITY,
  BallField,
  Flower,
  GameResult,
  HuntSpot,
  JUMP_AIR_TIME,
  JUMP_SPEED,
  JUMP_STAMINA,
  Pigeon,
  Player,
  PlayerInput,
  ShootSpot,
  Shop,
  WeaponShack,
  Sim,
  SimCounters,
  SimEvent,
  Totem,
  emptyInput,
  stepFall,
} from './sim/sim';
import { AIDirector, Personality } from './sim/ai';
import { Rng } from './sim/math';
import { PUBLIC_PLAYERS, balanceBots } from './sim/roster';
import { SeekKind, Skills, isValidBuild } from './sim/skills';
import { Wardrobe, sanitizeWardrobe } from './sim/cosmetics';
import { Weapon, isWeapon } from './sim/weapons';
import { Frame, Reassembler, frameBytes, frames } from './wire';
import { MAX_FRIENDS, isTag } from './friends';
import { Delta, WireState, diff, patch, toWire } from './sync';
import { Candidate, HostStats, SWITCH_COOLDOWN, SWITCH_FACTOR, hostScore, localStats, succession } from './quality';

const SEEK_KINDS: SeekKind[] = ['any', 'devil', 'angel', 'revive', 'survival', 'judge'];

/**
 * Multiplayer, hosted in a browser.
 *
 * The host's browser runs the real game (rules and AI players). Guests connect to
 * it peer to peer over WebRTC, send their keyboard input, and get the game state
 * back to draw: all of it once, then what changed, 10 to 20 times a second. The
 * world itself is not sent: it is generated from the same seed on every machine.
 *
 * In a public game the host is whoever can host best, and can change during the
 * game: the state every guest receives is enough to carry on hosting it (see
 * session.ts).
 *
 * PeerJS is used for WebRTC. Its signaling server only introduces the peers; it
 * defaults to the free public PeerJS server and can be replaced with a self-hosted
 * peerjs-server through URL parameters (peerHost, peerPort, peerPath, peerSecure, peerKey)
 * or VITE_PEER_* build variables.
 */

/** This build of the game. Only browsers on the same build play together. */
export const BUILD_ID: string = import.meta.env.VITE_BUILD_ID ?? 'dev';
/** Most friends who can join a private game (AI players do not count). */
export const MAX_GUESTS = 11;
const SNAPSHOT_HZ = 20;
const ID_PREFIX = 'wop-flowerhunt-';
const GUEST_COLORS = [0xf06292, 0x4dd0e1, 0xaed581, 0xba68c8, 0xff8a65, 0x90a4ae, 0xdce775, 0x7986cb];
/** A guest that drops out of a public game keeps its place this long, to come back (also after a host switch). */
const REJOIN_GRACE_MS = 20000;
/** Bytes waiting to go out to one guest: above this its connection cannot keep up. */
const BACKLOG_SLOW = 256 * 1024;
const BACKLOG_STOP = 1024 * 1024;

export const privatePeerId = (code: string) => ID_PREFIX + code;
/**
 * Players in a public game: PUBLIC_PLAYERS, or ?publicSize=N in the page URL (for trying things out
 * with few browsers; such games are separate from the normal ones).
 */
export function publicSize(): number {
  const n = Number(new URLSearchParams(location.search).get('publicSize'));
  return Number.isInteger(n) && n >= 2 && n <= 100 ? n : PUBLIC_PLAYERS;
}

/** Public game n (1, 2, ...) of this build. */
export function publicPeerId(n: number, size = PUBLIC_PLAYERS) {
  return `${ID_PREFIX}pub-${BUILD_ID.replace(/[^a-z0-9]/gi, '')}-${size === PUBLIC_PLAYERS ? '' : `s${size}-`}${n}`;
}

/** Identifies this browser tab in a game, also across a reload and a host switch. */
export function clientId(): string {
  const fresh = () => Math.random().toString(36).slice(2, 12);
  try {
    let id = sessionStorage.getItem('wop-client');
    if (!id) {
      id = fresh();
      sessionStorage.setItem('wop-client', id);
    }
    return id;
  } catch {
    return fresh();
  }
}

// ---- messages ------------------------------------------------------------------

export interface Hello {
  t: 'hello';
  name: string;
  skills: Skills;
  wardrobe?: Wardrobe;
  build?: string;
  client?: string;
  /** The player's friend tag (see friends.ts). */
  tag?: string;
}

type GuestMessage =
  | Hello
  | { t: 'input'; input: PlayerInput }
  | { t: 'pong'; at: number; stats: HostStats }
  | { t: 'resync' }
  | { t: 'bye' };

export interface Welcome {
  worldSeed: number;
  id: number;
}

type HostMessage =
  | ({ t: 'welcome' } & Welcome)
  | { t: 'full' }
  | { t: 'version'; build: string }
  /** The whole state, and the number of the broadcast it is. */
  | { t: 'f'; s: number; w: WireState }
  /** What changed in broadcast s. */
  | { t: 'd'; s: number; w: Delta }
  | { t: 'ping'; at: number }
  /** The host stops; this guest (client id) takes over. */
  | { t: 'handoff'; to: string };

/** Who is in a public game and who hosts it; part of the state every guest receives. */
export interface SessionMeta {
  /** Client id of the host. */
  host: string;
  /** Client id to player id, for every human (the host too). */
  humans: Record<string, number>;
  /** Client ids of the guests, best next host first. */
  succession: string[];
  /** Players in the game, humans and AI; 0 in a private game. */
  crowd: number;
  /** Client id to how badly its upload kept up while it hosted (0..1), so it is not picked again soon. */
  record: Record<string, number>;
}

interface PlayerState extends Omit<Player, 'input' | 'stats'> {
  stats: Player['stats'];
}

export interface Snapshot {
  t?: 'snap';
  time: number;
  hunts: HuntSpot[];
  fields: BallField[];
  ranges: ShootSpot[];
  pigeons: Pigeon[];
  totems: Totem[];
  shops: Shop[];
  shacks?: WeaponShack[];
  dropped?: DroppedWeapon[];
  arrows: Arrow[];
  players: PlayerState[];
  flowers: Flower[];
  events: SimEvent[];
  results: GameResult[];
  counters?: SimCounters;
  meta?: SessionMeta;
  /** The AI players' personalities, by player id. */
  bots?: Record<number, Personality>;
}

// ---- signaling configuration ---------------------------------------------------

export function peerOptions(): PeerOptions {
  const q = new URLSearchParams(location.search);
  const env = import.meta.env;
  const opts: PeerOptions = { debug: 1 };
  const host = q.get('peerHost') ?? env.VITE_PEER_HOST;
  if (host) {
    opts.host = host;
    const port = q.get('peerPort') ?? env.VITE_PEER_PORT;
    if (port) opts.port = Number(port);
    opts.path = q.get('peerPath') ?? env.VITE_PEER_PATH ?? '/';
    const secure = q.get('peerSecure') ?? env.VITE_PEER_SECURE;
    opts.secure = secure ? secure === 'true' : location.protocol === 'https:';
    const key = q.get('peerKey') ?? env.VITE_PEER_KEY;
    if (key) opts.key = key;
  }
  return opts;
}

/** The URL a friend opens to join, keeping any custom signaling server settings. */
export function inviteLink(code: string) {
  const url = new URL(location.href);
  const keep = ['peerHost', 'peerPort', 'peerPath', 'peerSecure', 'peerKey'];
  for (const k of [...url.searchParams.keys()]) if (!keep.includes(k)) url.searchParams.delete(k);
  url.searchParams.set('join', code);
  url.hash = '';
  return url.toString();
}

export const joinCode = () => new URLSearchParams(location.search).get('join');

function randomCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/**
 * Connects to the signaling server, under a given id or a random one. Rejects with the PeerJS error,
 * whose type is 'unavailable-id' when another browser has the id (for a game id: hosts that game).
 */
export function openPeer(id?: string): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, peerOptions()) : new Peer(peerOptions());
    const timer = setTimeout(() => {
      peer.destroy();
      reject(Object.assign(new Error('The signaling server did not answer.'), { type: 'timeout' }));
    }, 12000);
    peer.once('open', () => {
      clearTimeout(timer);
      resolve(peer);
    });
    peer.once('error', (err) => {
      clearTimeout(timer);
      peer.destroy();
      reject(err);
    });
  });
}

function send(conn: DataConnection, fs: Frame[]) {
  if (!conn.open) return;
  for (const f of fs) conn.send(f);
}

/** Bytes waiting to go out on a connection. */
function backlog(conn: DataConnection): number {
  const c = conn as DataConnection & { bufferSize?: number };
  return (conn.dataChannel?.bufferedAmount ?? 0) + (c.bufferSize ?? 0) * 16000;
}

// ---- host ---------------------------------------------------------------------

export interface HostOptions {
  /** This browser's client id. */
  clientId: string;
  /** The host's own player. */
  selfId: number;
  /** Most humans in the game, the host included. */
  maxHumans: number;
  spawnNear: () => Vec2;
  /** Public games: this many players, AI filling the places humans do not take. Needs `ai`. */
  crowd?: number;
  ai?: AIDirector;
  /** Public games: pick the best next host, and hand over to a better one or when this tab is hidden. */
  migrate?: boolean;
  /** Carrying on a game another host ran. */
  resume?: SessionMeta;
  selfStats?: () => HostStats;
}

interface Conn {
  asm: Reassembler;
  lastHeard: number;
  /** Set once the guest said hello and has a player. */
  client?: string;
  id?: number;
  since: number;
  stats?: HostStats;
  rtt: number;
  /** Send it the whole state at the next broadcast (it fell behind, or asked). */
  needsFull: boolean;
}

export class Host {
  readonly code = randomCode();
  private peer: Peer | null = null;
  private conns = new Map<DataConnection, Conn>();
  /** Humans who are expected back (they dropped out, or the game just changed host), with when to give up. */
  private expected = new Map<string, { id: number; until: number }>();
  private timers: number[] = [];
  private prev: WireState | null = null;
  private seq = 0;
  private ticks = 0;
  private hiddenSince: number | null = null;
  private betterFor = 0;
  private readonly startedAt = performance.now();
  private readonly rng = new Rng((Math.random() * 1e9) | 0);
  private handingOff = false;
  readonly meta: SessionMeta;
  /** 0..1: how often guests' connections could not keep up lately (the host's upload is too slow). */
  trouble = 0;
  /** Bytes per second sent, averaged. */
  sendRate = 0;
  peerId = '';
  onChange: () => void = () => {};
  /** The host stopped, and the guest with this client id takes over. */
  onHandoff: (to: string) => void = () => {};
  status = 'starting';

  constructor(
    private readonly sim: Sim,
    private readonly opts: HostOptions,
  ) {
    const r = opts.resume;
    this.meta = {
      host: opts.clientId,
      humans: { ...(r?.humans ?? {}), [opts.clientId]: opts.selfId },
      succession: [],
      crowd: opts.crowd ?? 0,
      record: { ...(r?.record ?? {}) },
    };
    const until = performance.now() + REJOIN_GRACE_MS;
    for (const [client, id] of Object.entries(this.meta.humans)) {
      if (client === opts.clientId) continue;
      if (sim.player(id)) this.expected.set(client, { id, until });
      else delete this.meta.humans[client];
    }
  }

  get guestCount() {
    let n = 0;
    for (const c of this.conns.values()) if (c.client) n++;
    return n;
  }

  /** Humans in the game, the host included, and those expected back. */
  get humanCount() {
    return Object.keys(this.meta.humans).length;
  }

  /** Starts hosting under a game id (default: a new private game). Resolves with the invite link. */
  async start(peerId = privatePeerId(this.code), peer?: Peer): Promise<string> {
    this.peerId = peerId;
    try {
      this.peer = peer ?? (await openPeer(peerId));
    } catch (err) {
      const e = err as { type?: string; message?: string };
      this.status = `error: ${e.type ?? e.message}`;
      this.onChange();
      throw err;
    }
    const p = this.peer;
    this.status = 'open';
    p.on('connection', (conn) => this.accept(conn));
    // Stay findable when the signaling server drops the connection (it does, now and then).
    p.on('disconnected', () => {
      if (!p.destroyed && !this.handingOff) setTimeout(() => !p.destroyed && p.reconnect(), 1000);
    });
    p.on('error', (err) => console.warn('host:', err.type, err.message));
    this.timers.push(window.setInterval(() => this.broadcast(), 1000 / SNAPSHOT_HZ));
    this.timers.push(window.setInterval(() => this.checkIn(), 2000));
    if (this.opts.crowd && this.opts.ai) balanceBots(this.sim, this.opts.ai, this.opts.crowd, this.rng);
    this.onChange();
    return inviteLink(this.code);
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    this.peer?.destroy();
  }

  /** The page is closing: let the best guest take over straight away. */
  leaving() {
    if (this.opts.migrate && this.meta.succession[0]) {
      this.handingOff = true;
      this.broadcast(true);
      const fs = frames({ t: 'handoff', to: this.meta.succession[0] } satisfies HostMessage);
      for (const [conn, c] of this.conns) if (c.client) send(conn, fs);
    }
    this.stop();
  }

  private accept(conn: DataConnection) {
    // Handing over: newcomers should wait for the new host (this browser may even be connecting to itself).
    if (this.handingOff) {
      conn.on('open', () => conn.close());
      return;
    }
    const c: Conn = { asm: new Reassembler(), lastHeard: performance.now(), since: performance.now(), rtt: 150, needsFull: false };
    this.conns.set(conn, c);
    conn.on('data', (raw) => {
      c.lastHeard = performance.now();
      const msg = c.asm.push(raw) as GuestMessage | undefined;
      if (msg && typeof msg === 'object') this.receive(conn, c, msg);
    });
    const gone = () => this.drop(conn, false);
    conn.on('close', gone);
    conn.on('error', gone);
  }

  /** A connection ended. Its player waits a while in a public game (the guest may come back), unless it said bye. */
  private drop(conn: DataConnection, bye: boolean) {
    const c = this.conns.get(conn);
    if (!c) return;
    this.conns.delete(conn);
    if (conn.open) conn.close();
    if (c.client === undefined || c.id === undefined) return;
    // Already back on a new connection.
    if ([...this.conns.values()].some((o) => o.client === c.client)) return;
    if (this.opts.migrate && !bye) this.expected.set(c.client, { id: c.id, until: performance.now() + REJOIN_GRACE_MS });
    else this.removeHuman(c.client, c.id);
    this.onChange();
  }

  private removeHuman(client: string, id: number) {
    this.expected.delete(client);
    delete this.meta.humans[client];
    this.sim.removePlayer(id);
    if (this.opts.crowd && this.opts.ai) balanceBots(this.sim, this.opts.ai, this.opts.crowd, this.rng);
  }

  private receive(conn: DataConnection, c: Conn, msg: GuestMessage) {
    if (msg.t === 'hello' && c.client === undefined) this.hello(conn, c, msg);
    else if (msg.t === 'input') {
      const p = c.id !== undefined ? this.sim.player(c.id) : undefined;
      if (p) p.input = sanitizeInput(p.input, msg.input);
    } else if (msg.t === 'pong') {
      const rtt = performance.now() - Number(msg.at);
      if (Number.isFinite(rtt) && rtt >= 0) c.rtt += (rtt - c.rtt) * 0.3;
      if (msg.stats && typeof msg.stats === 'object') c.stats = msg.stats;
    } else if (msg.t === 'resync') c.needsFull = true;
    else if (msg.t === 'bye') this.drop(conn, true);
  }

  private hello(conn: DataConnection, c: Conn, msg: Hello) {
    const reply = (m: HostMessage) => send(conn, frames(m));
    if ((msg.build ?? 'unknown') !== BUILD_ID) {
      reply({ t: 'version', build: BUILD_ID });
      setTimeout(() => conn.close(), 500);
      return;
    }
    const client = typeof msg.client === 'string' && msg.client ? msg.client.slice(0, 32) : `anon-${Math.random().toString(36).slice(2)}`;
    if (client === this.opts.clientId) {
      // This browser, connecting to itself.
      conn.close();
      return;
    }
    // The same browser on an older connection (it reconnected before we noticed it was gone).
    for (const [other, o] of this.conns) {
      if (other !== conn && o.client === client) {
        o.client = undefined;
        this.conns.delete(other);
        other.close();
      }
    }
    let p = this.meta.humans[client] !== undefined ? this.sim.player(this.meta.humans[client]) : undefined;
    if (p) {
      this.expected.delete(client);
      // Back after a host switch or a dropped connection: same player, same Prestige.
      p.input = emptyInput();
    } else {
      if (this.humanCount >= this.opts.maxHumans) {
        reply({ t: 'full' });
        setTimeout(() => conn.close(), 500);
        return;
      }
      const name = String(msg.name ?? 'Guest').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Guest';
      const skills = isValidBuild(msg.skills) ? msg.skills : { sight: 4, sixthSense: 4, running: 4 };
      p = this.sim.addPlayer({
        name,
        color: GUEST_COLORS[this.humanCount % GUEST_COLORS.length],
        skills,
        isHuman: true,
        pos: this.opts.spawnNear(),
        // The guest's coins and clothes from earlier games. Trusted, like everything a guest sends in this prototype.
        wardrobe: sanitizeWardrobe(msg.wardrobe),
        ...(isTag(msg.tag) ? { tag: msg.tag } : {}),
      });
      this.sim.log('join', `${name} joined the game`, 'info', [p.id]);
      this.meta.humans[client] = p.id;
      if (this.opts.crowd && this.opts.ai) balanceBots(this.sim, this.opts.ai, this.opts.crowd, this.rng);
    }
    c.client = client;
    c.id = p.id;
    c.since = performance.now();
    reply({ t: 'welcome', worldSeed: this.sim.world.seed, id: p.id });
    if (!this.prev) this.prev = this.wire();
    reply({ t: 'f', s: this.seq, w: this.prev });
    this.onChange();
  }

  private wire(): WireState {
    return wireState(this.sim, this.meta, this.opts.ai);
  }

  private broadcast(force = false) {
    const now = performance.now();
    for (const [conn, c] of this.conns) {
      // Silent for too long: treat as gone (a closed tab is not always reported).
      if (now - c.lastHeard > 8000) this.drop(conn, false);
    }
    for (const [client, e] of this.expected) {
      if (now > e.until) {
        this.removeHuman(client, e.id);
        this.onChange();
      }
    }
    const targets = [...this.conns].filter(([, c]) => c.client !== undefined);
    if (targets.length === 0) {
      this.prev = null;
      return;
    }
    // With big crowds, or when the upload cannot keep up, send less often.
    this.ticks++;
    const every = (this.sim.players.length > 30 ? 2 : 1) * (this.trouble > 0.5 ? 2 : 1);
    if (!force && this.ticks % every !== 0) return;
    const cur = this.wire();
    const fs = frames({ t: 'd', s: ++this.seq, w: diff(this.prev ?? {}, cur) } satisfies HostMessage);
    let full: Frame[] | null = null;
    let slow = false;
    let bytes = 0;
    for (const [conn, c] of targets) {
      const b = backlog(conn);
      if (b > BACKLOG_SLOW) slow = true;
      if (c.needsFull) {
        if (b > BACKLOG_SLOW) continue;
        full ??= frames({ t: 'f', s: this.seq, w: cur } satisfies HostMessage);
        send(conn, full);
        bytes += frameBytes(full);
        c.needsFull = false;
      } else if (b > BACKLOG_STOP) {
        // It cannot keep up: skip it, and send it everything once it has caught up.
        c.needsFull = true;
      } else {
        send(conn, fs);
        bytes += frameBytes(fs);
      }
    }
    this.prev = cur;
    this.trouble += ((slow ? 1 : 0) - this.trouble) * 0.05;
    this.sendRate += (bytes * (SNAPSHOT_HZ / every) - this.sendRate) * 0.1;
  }

  /** Every two seconds: measure the guests, and decide who would host next (and whether that should be now). */
  private checkIn() {
    const now = performance.now();
    const ping = frames({ t: 'ping', at: now } satisfies HostMessage);
    const cands = new Map<string, Candidate>();
    const rtts: number[] = [];
    for (const [conn, c] of this.conns) {
      if (c.client === undefined) continue;
      send(conn, ping);
      rtts.push(c.rtt);
      if (c.stats) cands.set(c.client, { ...c.stats, rtt: c.rtt, age: (now - c.since) / 1000, trouble: this.meta.record[c.client] ?? 0 });
    }
    if (this.trouble > (this.meta.record[this.opts.clientId] ?? 0)) this.meta.record[this.opts.clientId] = Math.round(this.trouble * 100) / 100;
    this.meta.succession = succession(cands);
    this.onChange();
    if (!this.opts.migrate || this.handingOff) return;
    const best = this.meta.succession[0];
    if (!best) return;
    const self = this.opts.selfStats?.() ?? localStats();
    if (self.hidden) {
      // A hidden tab stops animating, which freezes the game for everyone: hand over quickly.
      this.hiddenSince ??= now;
      if (now - this.hiddenSince >= 1500) this.handoff(best);
      return;
    }
    this.hiddenSince = null;
    rtts.sort((a, b) => a - b);
    const mine = hostScore({ ...self, rtt: rtts[rtts.length >> 1] ?? 0, age: 1e9, trouble: this.trouble });
    const theirs = hostScore(cands.get(best)!);
    const cooledDown = (now - this.startedAt) / 1000 > SWITCH_COOLDOWN;
    this.betterFor = cooledDown && theirs > mine * SWITCH_FACTOR ? this.betterFor + 1 : 0;
    // Clearly better for a while (not a passing hiccup): switch.
    if (this.betterFor >= 8) this.handoff(best);
  }

  /** Stops hosting; the guest with this client id takes over. */
  handoff(to: string) {
    if (this.handingOff) return;
    this.handingOff = true;
    this.broadcast(true);
    this.meta.succession = [to, ...this.meta.succession.filter((c) => c !== to)];
    const fs = frames({ t: 'handoff', to } satisfies HostMessage);
    for (const [conn, c] of this.conns) if (c.client) send(conn, fs);
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    // Give the messages a moment to go out before the game id is freed for the new host.
    setTimeout(() => this.peer?.destroy(), 300);
    this.onHandoff(to);
  }
}

const RITUAL_INPUTS: string[] = ['duel', 'compass', 'devil', 'stop'];

function sanitizeInput(prev: PlayerInput, i: PlayerInput): PlayerInput {
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
  // Sense, seek, use and jump are one-shot: keep them set until the game has used them.
  return {
    move: clampLen(v(num(i?.move?.x), num(i?.move?.z)), 1),
    sprint: !!i?.sprint,
    sneak: !!i?.sneak,
    interact: !!i?.interact,
    sense: prev.sense || !!i?.sense,
    use: prev.use || !!i?.use,
    jump: !!prev.jump || !!i?.jump,
    ...(prev.seek || SEEK_KINDS.includes(i?.seek as SeekKind) ? { seek: prev.seek ?? (i.seek as SeekKind) } : {}),
    ...(prev.senseFriends || Array.isArray(i?.senseFriends)
      ? { senseFriends: prev.senseFriends ?? (i.senseFriends as unknown[]).filter(isTag).slice(0, MAX_FRIENDS) }
      : {}),
    ...(prev.ritual || RITUAL_INPUTS.includes(i?.ritual as string)
      ? { ritual: prev.ritual ?? (i.ritual as PlayerInput['ritual']) }
      : {}),
    ...(prev.duelFriends || (Array.isArray(i?.duelFriends) && !prev.ritual)
      ? { duelFriends: prev.duelFriends ?? (i.duelFriends as unknown[]).filter(isTag).slice(0, MAX_FRIENDS) }
      : {}),
    buy: prev.buy ?? (typeof i?.buy === 'string' ? i.buy : undefined),
    wear: prev.wear ?? (typeof i?.wear === 'string' ? i.wear : undefined),
    hold: !!i?.hold,
    ...(prev.arm || isWeapon(i?.arm) ? { arm: prev.arm ?? (i.arm as Weapon) } : {}),
    ...(typeof i?.aim === 'number' && Number.isFinite(i.aim) ? { aim: i.aim } : {}),
    ...(typeof i?.aimDist === 'number' && Number.isFinite(i.aimDist) ? { aimDist: i.aimDist } : {}),
    ...(typeof i?.aimY === 'number' && Number.isFinite(i.aimY) ? { aimY: i.aimY } : {}),
    ...(typeof i?.face === 'number' && Number.isFinite(i.face) ? { face: i.face } : {}),
  };
}

/** Everything a guest needs to draw the game, and to take over hosting it, as sent. */
export function wireState(sim: Sim, meta: SessionMeta, ai?: AIDirector): WireState {
  const bots: Record<number, Personality> = {};
  for (const b of ai?.brains ?? []) bots[b.player.id] = b.personality;
  const { t: _t, ...snap } = makeSnapshot(sim);
  return toWire({ ...snap, counters: sim.counters(), meta, bots });
}

export function makeSnapshot(sim: Sim): Snapshot {
  return {
    t: 'snap',
    time: sim.time,
    hunts: sim.hunts,
    fields: sim.fields,
    ranges: sim.ranges,
    pigeons: sim.pigeons,
    totems: sim.totems,
    shops: sim.shops,
    shacks: sim.shacks,
    dropped: sim.dropped,
    arrows: sim.arrows,
    players: sim.players.map(({ input: _input, ...rest }) => rest),
    flowers: sim.flowers,
    events: sim.events.slice(-20),
    results: sim.results.slice(-5),
  };
}

// ---- guest --------------------------------------------------------------------

export type JoinFailure = 'unavailable' | 'full' | 'version' | 'timeout' | 'network';

export class JoinError extends Error {
  constructor(
    readonly kind: JoinFailure,
    message: string,
  ) {
    super(message);
  }
}

/** Why a guest lost its game: the host closed or went quiet, or handed over to someone (client id). */
export type Lost = { why: 'closed' | 'silent' } | { why: 'handoff'; to: string };

export class Guest {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private attempt = 0;
  private failAttempt: ((e: JoinError) => void) | null = null;
  private watchdog: number | null = null;
  private lastHeard = 0;
  /** Where the host says each player is; drawn positions glide toward it. */
  private targets = new Map<number, Vec2>();
  /**
   * Our own jump is drawn the moment we press Space, not a round trip later: the host's
   * copy of it (kept here) is not drawn. A jump only the host saw is taken over.
   */
  private hostJump = { jumpY: 0, jumpVy: 0 };
  private clock = 0;
  private ownJumpAt = -Infinity;
  private lastEventSeq = 0;
  private seq = -1;
  /** The latest state from the host, as sent. */
  mirror: WireState | null = null;
  sim: Sim | null = null;
  myId = -1;
  onLost: (lost: Lost) => void = () => {};

  /** @param watch Treat a host that is silent for 5 seconds as gone (public games). */
  constructor(private readonly watch = false) {}

  get meta(): SessionMeta | undefined {
    return this.mirror?.meta as SessionMeta | undefined;
  }

  get counters(): SimCounters | undefined {
    return this.mirror?.counters as SimCounters | undefined;
  }

  get bots(): Record<number, Personality> {
    return (this.mirror?.bots as Record<number, Personality> | undefined) ?? {};
  }

  /** Connects to a game and introduces the player. Rejects with a JoinError. */
  async join(peerId: string, hello: Omit<Hello, 't' | 'build'>, timeoutMs = 15000): Promise<Welcome> {
    this.disconnect();
    const attempt = ++this.attempt;
    if (!this.peer || this.peer.destroyed) {
      try {
        this.peer = await openPeer();
      } catch (err) {
        throw new JoinError('network', `Could not reach the signaling server (${(err as { type?: string }).type ?? (err as Error).message}).`);
      }
      const peer = this.peer;
      peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') this.failAttempt?.(new JoinError('unavailable', 'That game is not running any more.'));
        else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error')
          this.failAttempt?.(new JoinError('network', `Connection error: ${err.type}`));
      });
      peer.on('disconnected', () => {
        if (!peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1000);
      });
    }
    const peer = this.peer;
    return new Promise<Welcome>((resolve, reject) => {
      let settled = false;
      const asm = new Reassembler();
      const timer = setTimeout(() => fail(new JoinError('timeout', 'Could not reach the game. Check the link, or ask the host to invite you again.')), timeoutMs);
      const fail = (e: JoinError) => {
        if (settled || attempt !== this.attempt) return;
        settled = true;
        clearTimeout(timer);
        this.failAttempt = null;
        this.disconnect();
        reject(e);
      };
      this.failAttempt = fail;
      const conn = peer.connect(peerId, { reliable: true, serialization: 'raw' });
      this.conn = conn;
      conn.on('open', () => this.send({ t: 'hello', ...hello, build: BUILD_ID }));
      conn.on('data', (raw) => {
        if (attempt !== this.attempt) return;
        this.lastHeard = performance.now();
        const msg = asm.push(raw) as HostMessage | undefined;
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'welcome') {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.failAttempt = null;
          this.myId = msg.id;
          this.startWatchdog(attempt);
          resolve({ worldSeed: msg.worldSeed, id: msg.id });
        } else if (msg.t === 'full') fail(new JoinError('full', 'That game is full.'));
        else if (msg.t === 'version')
          fail(new JoinError('version', 'That game runs another version of Flower hunt. Reload the page (and ask the host to reload theirs) to get the latest version.'));
        else if (settled) this.receive(msg);
      });
      conn.on('close', () => {
        if (attempt !== this.attempt) return;
        if (!settled) fail(new JoinError('unavailable', 'That game is not running any more.'));
        else this.lose({ why: 'closed' });
      });
    });
  }

  private startWatchdog(attempt: number) {
    if (!this.watch) return;
    if (this.watchdog !== null) clearInterval(this.watchdog);
    this.watchdog = window.setInterval(() => {
      if (attempt === this.attempt && performance.now() - this.lastHeard > 5000) this.lose({ why: 'silent' });
    }, 1000);
  }

  private lose(lost: Lost) {
    this.disconnect();
    this.onLost(lost);
  }

  private receive(msg: HostMessage) {
    if (msg.t === 'f') {
      this.mirror = msg.w;
      this.seq = msg.s;
      this.applyMirror();
    } else if (msg.t === 'd') {
      if (!this.mirror) return;
      if (msg.s !== this.seq + 1) {
        // Missed one (should not happen on a reliable channel): ask for everything.
        this.mirror = null;
        this.send({ t: 'resync' });
        return;
      }
      patch(this.mirror, msg.w);
      this.seq = msg.s;
      this.applyMirror();
    } else if (msg.t === 'ping') this.send({ t: 'pong', at: msg.at, stats: localStats() });
    else if (msg.t === 'handoff') this.lose({ why: 'handoff', to: msg.to });
  }

  /** Draws into this sim from now on (with what has arrived so far). */
  attach(sim: Sim) {
    this.sim = sim;
    // Events and results already in the sim are not added again.
    for (const e of sim.events) this.lastEventSeq = Math.max(this.lastEventSeq, e.seq);
    this.applyMirror();
  }

  private applyMirror() {
    if (this.sim && this.mirror) this.apply(this.sim, this.mirror as unknown as Snapshot);
  }

  private send(msg: GuestMessage) {
    if (this.conn?.open) send(this.conn, frames(msg));
  }

  sendInput(input: PlayerInput) {
    this.send({ t: 'input', input });
  }

  /** Copies the host's game state into the local mirror. Player objects keep their identity. */
  apply(sim: Sim, s: Snapshot) {
    sim.time = s.time;
    sim.hunts.splice(0, sim.hunts.length, ...s.hunts);
    sim.fields.splice(0, sim.fields.length, ...(s.fields ?? []));
    sim.ranges.splice(0, sim.ranges.length, ...(s.ranges ?? []));
    sim.pigeons.splice(0, sim.pigeons.length, ...(s.pigeons ?? []));
    sim.totems.splice(0, sim.totems.length, ...s.totems);
    sim.shops.splice(0, sim.shops.length, ...(s.shops ?? []));
    sim.shacks.splice(0, sim.shacks.length, ...(s.shacks ?? []));
    sim.dropped.splice(0, sim.dropped.length, ...(s.dropped ?? []));
    // Copies: arrows fly on between snapshots here, which must not change the received state.
    sim.arrows.splice(0, sim.arrows.length, ...s.arrows.map((a) => ({ ...a })));
    sim.flowers.splice(0, sim.flowers.length, ...s.flowers);
    const ids = new Set(s.players.map((p) => p.id));
    for (let i = sim.players.length - 1; i >= 0; i--) if (!ids.has(sim.players[i].id)) sim.players.splice(i, 1);
    for (const ps of s.players) {
      let p = sim.player(ps.id);
      if (!p) {
        p = { ...ps, input: emptyInput() } as Player;
        sim.players.push(p);
      } else {
        const drawn = p.pos;
        const { jumpY, jumpVy } = p;
        Object.assign(p, ps);
        p.pos = drawn;
        if (p.id === this.myId) {
          this.hostJump = { jumpY: ps.jumpY ?? 0, jumpVy: ps.jumpVy ?? 0 };
          const predicted = this.clock - this.ownJumpAt < JUMP_AIR_TIME + 1;
          if (airborne(this.hostJump) && !airborne({ jumpY, jumpVy }) && !predicted) this.ownJumpAt = -Infinity;
          else {
            p.jumpY = jumpY;
            p.jumpVy = jumpVy;
          }
        }
      }
      this.targets.set(ps.id, ps.pos);
    }
    for (const e of s.events) {
      if (e.seq <= this.lastEventSeq) continue;
      this.lastEventSeq = e.seq;
      sim.events.push(e);
    }
    if (sim.events.length > 200) sim.events.splice(0, sim.events.length - 200);
    // Results come in the order games ended, not by game number: a game started later can end first.
    for (const r of s.results) {
      if (sim.results.some((x) => x.gameId === r.gameId)) continue;
      sim.results.push(r);
    }
  }

  /**
   * Glide drawn positions toward the latest snapshot, to hide the 10-20 Hz updates.
   * @param input What we pressed this step: a jump is drawn at once.
   */
  smooth(sim: Sim, dt: number, input?: PlayerInput) {
    this.clock += dt;
    // The clock runs on between snapshots, so pigeons fly smoothly (the next snapshot resets it).
    sim.time += dt;
    // Keep-up balls fly on between snapshots.
    for (const b of sim.fields.flatMap((f) => f.balls)) {
      b.pos = wrap(v(b.pos.x + b.vel.x * dt, b.pos.z + b.vel.z * dt));
      b.y += b.vy * dt;
      b.vy -= BALL_GRAVITY * dt;
    }
    // Arrows fly on between snapshots.
    for (const a of sim.arrows) {
      a.pos = wrap(v(a.pos.x + a.dir.x * (a.speed ?? ARROW_SPEED) * dt, a.pos.z + a.dir.z * (a.speed ?? ARROW_SPEED) * dt));
      a.y += a.vy * dt;
      a.vy -= ARROW_GRAVITY * dt;
    }
    for (const p of sim.players) {
      // Jumps rise and fall between snapshots. Ours starts here, if the host will let it:
      // it ignores a jump while it still sees us in the air.
      if (p.id === this.myId && input?.jump && !p.ghost && !airborne(p) && !airborne(this.hostJump) && p.stamina >= JUMP_STAMINA) {
        p.jumpVy = JUMP_SPEED;
        this.ownJumpAt = this.clock;
      }
      stepFall(p, dt);
      const t = this.targets.get(p.id);
      if (!t) continue;
      if (dist(p.pos, t) > 6) p.pos = { ...t };
      else {
        const k = Math.min(1, dt * 15);
        // The short way, also across the edge of the wrap-around map.
        p.pos = wrap(v(p.pos.x + wrapDelta(t.x - p.pos.x) * k, p.pos.z + wrapDelta(t.z - p.pos.z) * k));
      }
    }
  }

  /** Puts everyone where the host last said they are (before taking over as host). */
  snapToTargets(sim: Sim) {
    for (const p of sim.players) {
      const t = this.targets.get(p.id);
      if (t) p.pos = { ...t };
    }
  }

  /** Closes the connection to the game, keeping the signaling connection for joining again. */
  disconnect() {
    if (this.watchdog !== null) clearInterval(this.watchdog);
    this.watchdog = null;
    this.attempt++;
    this.failAttempt = null;
    const c = this.conn;
    this.conn = null;
    if (c?.open) c.close();
  }

  /** Leaves for good: tells the host (so it does not keep the place), and disconnects. */
  leave() {
    this.send({ t: 'bye' });
    this.disconnect();
    this.peer?.destroy();
    this.peer = null;
  }

  /** Releases the signaling connection (before claiming the game id as its new host). */
  releasePeer() {
    this.disconnect();
    this.peer?.destroy();
    this.peer = null;
  }
}

function airborne(j: { jumpY: number; jumpVy: number }): boolean {
  return j.jumpY > 0 || j.jumpVy > 0;
}

/** Sends a guest's input 30 times a second, keeping one-shot actions until they are sent. */
export class InputPump {
  private pending: PlayerInput | null = null;
  private timer = 0;

  constructor(private readonly sendInput: (i: PlayerInput) => void) {}

  push(i: PlayerInput, step: number) {
    const p = this.pending;
    this.pending = p
      ? { ...i, sense: p.sense || i.sense, use: p.use || i.use, jump: p.jump || i.jump, seek: i.seek ?? p.seek, senseFriends: i.senseFriends ?? p.senseFriends, ritual: i.ritual ?? p.ritual, duelFriends: i.ritual ? i.duelFriends : p.duelFriends, buy: i.buy ?? p.buy, wear: i.wear ?? p.wear, arm: i.arm ?? p.arm }
      : i;
    this.timer -= step;
    if (this.timer <= 0) {
      this.sendInput(this.pending);
      this.pending = null;
      this.timer = 1 / 30;
    }
  }
}
