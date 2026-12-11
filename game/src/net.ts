import Peer, { DataConnection, PeerOptions } from 'peerjs';
import { Vec2, clampLen, dist, v, wrap, wrapDelta } from './sim/math';
import {
  ARROW_GRAVITY,
  ARROW_SPEED,
  Arrow,
  BALL_GRAVITY,
  BallField,
  Flower,
  GameResult,
  HuntSpot,
  Pigeon,
  Player,
  PlayerInput,
  ShootSpot,
  Shop,
  Sim,
  SimEvent,
  Totem,
  emptyInput,
} from './sim/sim';
import { Skills, isValidBuild } from './sim/skills';
import { Wardrobe, sanitizeWardrobe } from './sim/cosmetics';

/**
 * Multiplayer, hosted in a browser.
 *
 * The host's browser runs the real game (rules and AI players). Guests connect to
 * it peer to peer over WebRTC, send their keyboard input, and get snapshots of
 * the game back to draw. The world itself is not sent: it is generated from the
 * same seed on every machine.
 *
 * PeerJS is used for WebRTC. Its signaling server only introduces the peers; it
 * defaults to the free public PeerJS server and can be replaced with a self-hosted
 * peerjs-server through URL parameters (peerHost, peerPort, peerPath, peerSecure, peerKey)
 * or VITE_PEER_* build variables.
 */

/** Most friends who can join one game (AI players do not count). */
export const MAX_GUESTS = 11;
const SNAPSHOT_HZ = 20;
const ID_PREFIX = 'wop-flowerhunt-';
const GUEST_COLORS = [0xf06292, 0x4dd0e1, 0xaed581, 0xba68c8, 0xff8a65, 0x90a4ae, 0xdce775, 0x7986cb];

// ---- messages ------------------------------------------------------------------

type GuestMessage = { t: 'hello'; name: string; skills: Skills; wardrobe?: Wardrobe } | { t: 'input'; input: PlayerInput };

interface PlayerState extends Omit<Player, 'input' | 'stats'> {
  stats: Player['stats'];
}

interface Snapshot {
  t: 'snap';
  time: number;
  hunts: HuntSpot[];
  fields: BallField[];
  ranges: ShootSpot[];
  pigeons: Pigeon[];
  totems: Totem[];
  shops: Shop[];
  arrows: Arrow[];
  players: PlayerState[];
  flowers: Flower[];
  events: SimEvent[];
  results: GameResult[];
}

type HostMessage =
  | { t: 'welcome'; worldSeed: number; id: number }
  | { t: 'full' }
  | Snapshot;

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

// ---- host ---------------------------------------------------------------------

export class Host {
  readonly code = randomCode();
  private peer: Peer | null = null;
  private guests = new Map<DataConnection, number>();
  /** When each guest last sent anything; a closed browser tab is not always reported. */
  private lastHeard = new Map<DataConnection, number>();
  private timer: number | null = null;
  onChange: () => void = () => {};
  status = 'starting';
  private ticks = 0;

  constructor(
    private readonly sim: Sim,
    private readonly spawnNear: () => Vec2,
  ) {}

  get guestCount() {
    return this.guests.size;
  }

  start(): Promise<string> {
    return new Promise((resolve, reject) => {
      const peer = new Peer(ID_PREFIX + this.code, peerOptions());
      this.peer = peer;
      peer.on('open', () => {
        this.status = 'open';
        this.onChange();
        resolve(inviteLink(this.code));
      });
      peer.on('error', (err) => {
        this.status = `error: ${err.type ?? err.message}`;
        this.onChange();
        reject(err);
      });
      peer.on('connection', (conn) => this.accept(conn));
      this.timer = window.setInterval(() => this.broadcast(), 1000 / SNAPSHOT_HZ);
    });
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.peer?.destroy();
  }

  private accept(conn: DataConnection) {
    conn.on('data', (raw) => {
      this.lastHeard.set(conn, performance.now());
      this.receive(conn, raw as GuestMessage);
    });
    const leave = () => {
      const id = this.guests.get(conn);
      this.guests.delete(conn);
      this.lastHeard.delete(conn);
      if (id !== undefined) this.sim.removePlayer(id);
      this.onChange();
    };
    conn.on('close', leave);
    conn.on('error', leave);
  }

  private receive(conn: DataConnection, msg: GuestMessage) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello' && !this.guests.has(conn)) {
      if (this.guests.size >= MAX_GUESTS) {
        conn.send({ t: 'full' } satisfies HostMessage);
        setTimeout(() => conn.close(), 500);
        return;
      }
      const name = String(msg.name ?? 'Guest').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Guest';
      const skills = isValidBuild(msg.skills) ? msg.skills : { sight: 4, sixthSense: 4, running: 4 };
      const p = this.sim.addPlayer({
        name,
        color: GUEST_COLORS[this.guests.size % GUEST_COLORS.length],
        skills,
        isHuman: true,
        pos: this.spawnNear(),
        // The guest's coins and clothes from earlier games. Trusted, like everything a guest sends in this prototype.
        wardrobe: sanitizeWardrobe(msg.wardrobe),
      });
      this.sim.log('join', `${name} joined the game`, 'info', [p.id]);
      this.guests.set(conn, p.id);
      conn.send({ t: 'welcome', worldSeed: this.sim.world.seed, id: p.id } satisfies HostMessage);
      this.onChange();
    } else if (msg.t === 'input') {
      const id = this.guests.get(conn);
      const p = id !== undefined ? this.sim.player(id) : undefined;
      if (!p) return;
      const i = msg.input;
      const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
      // Sense and use are one-shot: keep them set until the game has used them.
      p.input = {
        move: clampLen(v(num(i?.move?.x), num(i?.move?.z)), 1),
        sprint: !!i?.sprint,
        interact: !!i?.interact,
        sense: p.input.sense || !!i?.sense,
        use: p.input.use || !!i?.use,
        jump: !!p.input.jump || !!i?.jump,
        hold: !!i?.hold,
        buy: p.input.buy ?? (typeof i?.buy === 'string' ? i.buy : undefined),
        wear: p.input.wear ?? (typeof i?.wear === 'string' ? i.wear : undefined),
        ...(typeof i?.aim === 'number' && Number.isFinite(i.aim) ? { aim: i.aim } : {}),
        ...(typeof i?.aimDist === 'number' && Number.isFinite(i.aimDist) ? { aimDist: i.aimDist } : {}),
        ...(typeof i?.face === 'number' && Number.isFinite(i.face) ? { face: i.face } : {}),
        ...(typeof i?.aimY === 'number' && Number.isFinite(i.aimY) ? { aimY: i.aimY } : {}),
      };
    }
  }

  private broadcast() {
    const now = performance.now();
    for (const [conn, t] of this.lastHeard) {
      if (now - t > 6000) {
        // Silent for too long: treat as gone.
        conn.close();
        const id = this.guests.get(conn);
        this.guests.delete(conn);
        this.lastHeard.delete(conn);
        if (id !== undefined) this.sim.removePlayer(id);
        this.onChange();
      }
    }
    if (this.guests.size === 0) return;
    // With big crowds, snapshots get large: send them half as often.
    this.ticks++;
    if (this.sim.players.length > 30 && this.ticks % 2 === 1) return;
    const snap = makeSnapshot(this.sim);
    for (const conn of this.guests.keys()) if (conn.open) conn.send(snap);
  }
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
    arrows: sim.arrows,
    players: sim.players.map(({ input: _input, ...rest }) => rest),
    flowers: sim.flowers,
    events: sim.events.slice(-20),
    results: sim.results.slice(-5),
  };
}

// ---- guest --------------------------------------------------------------------

export class Guest {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  /** Where the host says each player is; drawn positions glide toward it. */
  private targets = new Map<number, Vec2>();
  private lastEventSeq = 0;
  private lastResultId = 0;
  sim: Sim | null = null;
  myId = -1;
  onLost: (why: string) => void = () => {};

  /** Connects and introduces the player. Resolves with the world seed and the player's id. */
  join(code: string, name: string, skills: Skills, wardrobe?: Wardrobe): Promise<{ worldSeed: number; id: number }> {
    return new Promise((resolve, reject) => {
      const peer = new Peer(peerOptions());
      this.peer = peer;
      let settled = false;
      const timeout = setTimeout(() => {
        if (!settled) fail('Could not reach the game. Check the link, or ask the host to invite you again.');
      }, 15000);
      const fail = (why: string) => {
        clearTimeout(timeout);
        if (!settled) {
          settled = true;
          reject(new Error(why));
        } else this.onLost(why);
      };
      peer.on('error', (err) =>
        fail(err.type === 'peer-unavailable' ? 'That game is not running any more.' : `Connection error: ${err.type ?? err.message}`),
      );
      peer.on('open', () => {
        const conn = peer.connect(ID_PREFIX + code, { reliable: true, serialization: 'json' });
        this.conn = conn;
        conn.on('open', () => conn.send({ t: 'hello', name, skills, wardrobe } satisfies GuestMessage));
        conn.on('data', (raw) => {
          const msg = raw as HostMessage;
          if (msg.t === 'welcome') {
            settled = true;
            clearTimeout(timeout);
            this.myId = msg.id;
            resolve({ worldSeed: msg.worldSeed, id: msg.id });
          } else if (msg.t === 'full') fail('That game is full.');
          else if (msg.t === 'snap' && this.sim) this.apply(this.sim, msg);
        });
        conn.on('close', () => fail('The host left the game.'));
      });
    });
  }

  sendInput(input: PlayerInput) {
    if (this.conn?.open) this.conn.send({ t: 'input', input } satisfies GuestMessage);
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
    sim.arrows.splice(0, sim.arrows.length, ...s.arrows);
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
        Object.assign(p, ps);
        p.pos = drawn;
      }
      this.targets.set(ps.id, ps.pos);
    }
    for (const e of s.events) {
      if (e.seq <= this.lastEventSeq) continue;
      this.lastEventSeq = e.seq;
      sim.events.push(e);
    }
    if (sim.events.length > 200) sim.events.splice(0, sim.events.length - 200);
    for (const r of s.results) {
      if (r.gameId <= this.lastResultId) continue;
      this.lastResultId = r.gameId;
      sim.results.push(r);
    }
  }

  /** Glide drawn positions toward the latest snapshot, to hide the 20 Hz updates. */
  smooth(sim: Sim, dt: number) {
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
      a.pos = wrap(v(a.pos.x + a.dir.x * ARROW_SPEED * dt, a.pos.z + a.dir.z * ARROW_SPEED * dt));
      a.y += a.vy * dt;
      a.vy -= ARROW_GRAVITY * dt;
    }
    for (const p of sim.players) {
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

  leave() {
    this.conn?.close();
    this.peer?.destroy();
  }
}
