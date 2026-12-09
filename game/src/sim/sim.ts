import {
  Rng,
  Vec2,
  add,
  clampLen,
  dist,
  fromHeading,
  heading,
  len,
  norm,
  scale,
  sub,
  v,
} from './math';
import {
  SENSE_REVEAL_SECONDS,
  STAMINA_REGEN,
  Skills,
  WALK_SPEED,
  hiddenSightRange,
  senseCooldown,
  senseRange,
  sightRange,
  sprintSpeed,
  staminaMax,
} from './skills';
import { PLAYER_RADIUS } from './constants';
import { Arena, World, insideArena } from './world';

export { PLAYER_RADIUS };
export const PICK_RANGE = 1.6;
export const PICK_TIME = 0.8;
export const CLAIM_RANGE = 2.8;
export const GAME_DURATION = 90;
export const FLOWERS_PER_GAME = 20;
export const HIDDEN_FLOWER_SHARE = 0.4;
/**
 * Prestige for every flower picked, paid to whoever picks it. Starting a hunt
 * gives no special role or reward: everyone in the area plays on equal terms.
 */
export const PRESTIGE_PER_FLOWER = 10;
/** A hunt stops when nobody has been in its area for this long. */
export const ABANDON_SECONDS = 15;
export const ARENA_REST_SECONDS = 3;
export const TRAMPLE_RADIUS = 0.6;

export interface PlayerInput {
  /** Desired move direction in world space, length 0..1. */
  move: Vec2;
  sprint: boolean;
  /** Held: claim the arena at the marker, or pick a flower. */
  interact: boolean;
  /** Pressed this tick: use Sixth sense. */
  sense: boolean;
  /** Optional facing override (radians). */
  face?: number;
}

export const emptyInput = (): PlayerInput => ({
  move: v(0, 0),
  sprint: false,
  interact: false,
  sense: false,
});

export interface Player {
  id: number;
  name: string;
  color: number;
  isHuman: boolean;
  skills: Skills;
  pos: Vec2;
  vel: Vec2;
  facing: number;
  stamina: number;
  exhausted: boolean;
  sprinting: boolean;
  senseCooldown: number;
  /** Flower revealed by Sixth sense, until the given sim time. */
  sense: { flowerId: number | null; until: number } | null;
  pickTarget: number | null;
  pickProgress: number;
  prestige: number;
  stats: { picked: number; trampled: number; games: number };
  input: PlayerInput;
}

export type FlowerState = 'growing' | 'picked' | 'trampled' | 'withered';

export interface Flower {
  id: number;
  gameId: number;
  pos: Vec2;
  hidden: boolean;
  color: number;
  state: FlowerState;
  by: number | null;
}

export interface ActiveGame {
  id: number;
  /** Who started the hunt. Only for the record: it gives no special role. */
  startedBy: number;
  timeLeft: number;
  flowerIds: number[];
  /** Flowers picked in this hunt, per player id. */
  picks: Record<number, number>;
  picked: number;
  trampled: number;
  /** How long nobody has been in the area. */
  emptyTime: number;
}

export type EndReason = 'time' | 'cleared' | 'abandoned';

export interface GameResult {
  gameId: number;
  startedBy: number;
  picks: Record<number, number>;
  picked: number;
  trampled: number;
  reason: EndReason;
  endedAt: number;
}

export type EventKind = 'info' | 'good' | 'bad';
export type EventType = 'claim' | 'pick' | 'trample' | 'end' | 'arena' | 'join' | 'leave';
export interface SimEvent {
  /** Increases by one per event; never reused, even after old events are dropped. */
  seq: number;
  t: number;
  type: EventType;
  text: string;
  kind: EventKind;
  /** Players involved; the acting player first. */
  involves: number[];
}

const FLOWER_COLORS = [0xff5fa2, 0xffd23f, 0xb084ff, 0xff7b39, 0x6ad1ff, 0xffffff];

export interface NewPlayer {
  name: string;
  color: number;
  skills: Skills;
  isHuman?: boolean;
  pos?: Vec2;
}

export class Sim {
  time = 0;
  readonly players: Player[] = [];
  readonly flowers: Flower[] = [];
  game: ActiveGame | null = null;
  /** Where the next (or current) flower hunt is. It moves after every hunt. */
  arena: Arena;
  arenaFreeAt = 0;
  readonly results: GameResult[] = [];
  readonly events: SimEvent[] = [];
  private eventSeq = 0;
  private nextPlayerId = 1;
  private nextFlowerId = 1;
  private nextGameId = 1;
  private readonly rng: Rng;

  constructor(
    readonly world: World,
    seed = 1,
  ) {
    this.rng = new Rng(seed);
    this.arena = world.firstArena;
  }

  addPlayer(p: NewPlayer): Player {
    const player: Player = {
      id: this.nextPlayerId++,
      name: p.name,
      color: p.color,
      isHuman: !!p.isHuman,
      skills: { ...p.skills },
      pos: p.pos ? { ...p.pos } : { ...this.world.spawnPoint },
      vel: v(0, 0),
      facing: Math.PI,
      stamina: staminaMax(p.skills),
      exhausted: false,
      sprinting: false,
      senseCooldown: 0,
      sense: null,
      pickTarget: null,
      pickProgress: 0,
      prestige: 0,
      stats: { picked: 0, trampled: 0, games: 0 },
      input: emptyInput(),
    };
    this.players.push(player);
    return player;
  }

  /** A player leaves (for example a multiplayer guest disconnects). */
  removePlayer(id: number) {
    const p = this.player(id);
    if (!p) return;
    this.players.splice(this.players.indexOf(p), 1);
    this.log('leave', `${p.name} left`, 'info', []);
  }

  player(id: number): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  flower(id: number): Flower | undefined {
    return this.flowers.find((f) => f.id === id);
  }

  growingFlowers(): Flower[] {
    return this.flowers.filter((f) => f.state === 'growing');
  }

  /** Whether a player is taking part in the running hunt (is in its area). */
  isHunting(p: Player): boolean {
    return !!this.game && dist(p.pos, this.arena.center) <= this.arena.radius + 4;
  }

  canClaim(p: Player): boolean {
    return !this.game && this.time >= this.arenaFreeAt && dist(p.pos, this.arena.center) <= CLAIM_RANGE;
  }

  /** What a player can perceive: the same rule for humans (rendering) and AI (decisions). */
  canSee(p: Player, f: Flower): boolean {
    if (f.state !== 'growing') return false;
    if (p.sense && p.sense.flowerId === f.id && p.sense.until > this.time) return true;
    const range = f.hidden ? hiddenSightRange(p.skills) : sightRange(p.skills);
    return dist(p.pos, f.pos) <= range;
  }

  log(type: EventType, text: string, kind: EventKind, involves: number[]) {
    this.events.push({ seq: ++this.eventSeq, t: this.time, type, text, kind, involves });
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
  }

  step(dt: number) {
    this.time += dt;
    for (const p of this.players) this.stepPlayer(p, dt);
    this.resolveCollisions();
    this.trample();
    this.updateGame(dt);
    for (const p of this.players) {
      p.input.sense = false;
    }
  }

  // ---- players -------------------------------------------------------------

  private stepPlayer(p: Player, dt: number) {
    p.senseCooldown = Math.max(0, p.senseCooldown - dt);
    if (p.sense && p.sense.until <= this.time) p.sense = null;

    const input = p.input;

    if (input.face !== undefined) p.facing = input.face;
    if (input.sense) this.useSense(p);

    // Interact: claim first, otherwise pick.
    if (input.interact && this.canClaim(p) && p.pickTarget === null) {
      this.startGame(p);
    } else if (input.interact) {
      this.pick(p, dt);
    } else {
      p.pickTarget = null;
      p.pickProgress = 0;
    }

    // Movement with stamina-limited sprint.
    const move = clampLen(input.move, 1);
    const moving = len(move) > 0.05;
    const max = staminaMax(p.skills);
    if (p.exhausted && p.stamina >= Math.min(1, max)) p.exhausted = false;
    p.sprinting = input.sprint && moving && !p.exhausted && p.stamina > 0;
    if (p.sprinting) {
      p.stamina = Math.max(0, p.stamina - dt);
      if (p.stamina === 0) p.exhausted = true;
    } else {
      p.stamina = Math.min(max, p.stamina + STAMINA_REGEN * dt);
    }
    // Picking means crouching: slow walk only.
    const picking = p.pickTarget !== null;
    let speed = picking ? 1.2 : p.sprinting ? sprintSpeed(p.skills) : WALK_SPEED;
    if (moving) {
      // Uphill is slower, downhill a little faster.
      const rise = this.world.groundAt(add(p.pos, norm(move))) - this.world.groundAt(p.pos);
      speed *= rise > 0 ? 1 / (1 + rise * 0.9) : Math.min(1.15, 1 - rise * 0.1);
    }
    const desired = scale(move, speed);
    const k = Math.min(1, dt * 12);
    p.vel = add(p.vel, scale(sub(desired, p.vel), k));
    this.moveBy(p, scale(p.vel, dt));
    if (input.face === undefined && len(p.vel) > 0.4) p.facing = heading(p.vel);
  }

  /** Moves a player, sliding along stream banks instead of walking into the water. */
  private moveBy(p: Player, d: Vec2) {
    const w = this.world;
    const full = add(p.pos, d);
    if (!w.blocked(full)) p.pos = full;
    else if (!w.blocked(v(p.pos.x + d.x, p.pos.z))) p.pos = v(p.pos.x + d.x, p.pos.z);
    else if (!w.blocked(v(p.pos.x, p.pos.z + d.z))) p.pos = v(p.pos.x, p.pos.z + d.z);
  }

  private useSense(p: Player) {
    if (p.senseCooldown > 0) return;
    p.senseCooldown = senseCooldown(p.skills);
    const range = senseRange(p.skills);
    let best: Flower | null = null;
    let bestD = Infinity;
    for (const f of this.growingFlowers()) {
      const d = dist(p.pos, f.pos);
      if (d <= range && d < bestD) {
        best = f;
        bestD = d;
      }
    }
    p.sense = { flowerId: best ? best.id : null, until: this.time + SENSE_REVEAL_SECONDS };
  }

  private pick(p: Player, dt: number) {
    let target = p.pickTarget !== null ? this.flower(p.pickTarget) : undefined;
    if (!target || target.state !== 'growing' || dist(p.pos, target.pos) > PICK_RANGE) {
      target = undefined;
      let bestD = Infinity;
      for (const f of this.growingFlowers()) {
        const d = dist(p.pos, f.pos);
        if (d <= PICK_RANGE && d < bestD && this.canSee(p, f)) {
          target = f;
          bestD = d;
        }
      }
      p.pickProgress = 0;
    }
    if (!target) {
      p.pickTarget = null;
      return;
    }
    p.pickTarget = target.id;
    p.pickProgress += dt;
    if (p.pickProgress >= PICK_TIME) this.completePick(p, target);
  }

  private completePick(p: Player, f: Flower) {
    p.pickTarget = null;
    p.pickProgress = 0;
    f.by = p.id;
    const g = this.game;
    f.state = 'picked';
    p.stats.picked++;
    p.prestige += PRESTIGE_PER_FLOWER;
    if (g) {
      g.picked++;
      g.picks[p.id] = (g.picks[p.id] ?? 0) + 1;
    }
    this.log('pick', `${p.name} picked a flower (+${PRESTIGE_PER_FLOWER})`, 'good', [p.id]);
  }

  private trample() {
    for (const p of this.players) {
      if (!p.sprinting || len(p.vel) < WALK_SPEED + 0.3) continue;
      for (const f of this.flowers) {
        if (f.state !== 'growing' || f.hidden) continue;
        if (dist(p.pos, f.pos) > TRAMPLE_RADIUS) continue;
        f.state = 'trampled';
        f.by = p.id;
        p.stats.trampled++;
        if (this.game) this.game.trampled++;
        this.log('trample', `${p.name} trampled a flower`, 'bad', [p.id]);
      }
    }
  }

  private resolveCollisions() {
    const marker = { pos: this.arena.center, radius: 0.6 };
    for (const p of this.players) {
      for (const o of [...this.world.obstaclesNear(p.pos, PLAYER_RADIUS), marker]) {
        const min = o.radius + PLAYER_RADIUS;
        const d = dist(p.pos, o.pos);
        if (d >= min || d < 1e-6) continue;
        const out = add(o.pos, scale(sub(p.pos, o.pos), min / d));
        if (!this.world.blocked(out)) p.pos = out;
      }
    }
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const b = this.players[j];
        const d = dist(a.pos, b.pos);
        const min = PLAYER_RADIUS * 2;
        if (d >= min) continue;
        const n = d > 1e-6 ? scale(sub(b.pos, a.pos), 1 / d) : v(1, 0);
        const push = (min - d) / 2;
        const na = sub(a.pos, scale(n, push));
        const nb = add(b.pos, scale(n, push));
        if (!this.world.blocked(na)) a.pos = na;
        if (!this.world.blocked(nb)) b.pos = nb;
      }
    }
  }

  // ---- the arena game ------------------------------------------------------

  startGame(starter: Player) {
    const id = this.nextGameId++;
    const flowerIds = this.spawnFlowers(id);
    this.game = {
      id,
      startedBy: starter.id,
      timeLeft: GAME_DURATION,
      flowerIds,
      picks: {},
      picked: 0,
      trampled: 0,
      emptyTime: 0,
    };
    starter.stats.games++;
    this.log('claim', `${starter.name} started a flower hunt`, 'info', [starter.id]);
  }

  private spawnFlowers(gameId: number): number[] {
    const a = this.arena;
    const ids: number[] = [];
    const hiddenCount = Math.round(FLOWERS_PER_GAME * HIDDEN_FLOWER_SHARE);
    const bushes = this.world.bushesNear(a.center, a.radius - 1);
    for (let i = 0; i < FLOWERS_PER_GAME; i++) {
      let pos: Vec2;
      let hidden = false;
      if (i < hiddenCount && bushes.length > 0) {
        const b = bushes.splice(this.rng.int(0, bushes.length), 1)[0];
        pos = add(b.pos, scale(fromHeading(this.rng.range(0, Math.PI * 2)), this.rng.range(0, b.radius * 0.4)));
        hidden = true;
      } else {
        pos = this.openSpot();
      }
      const f: Flower = {
        id: this.nextFlowerId++,
        gameId,
        pos,
        hidden,
        color: this.rng.pick(FLOWER_COLORS),
        state: 'growing',
        by: null,
      };
      this.flowers.push(f);
      ids.push(f.id);
    }
    return ids;
  }

  private openSpot(): Vec2 {
    const w = this.world;
    const arena = this.arena;
    for (let attempt = 0; attempt < 200; attempt++) {
      const a = this.rng.range(0, Math.PI * 2);
      const r = 2.5 + Math.sqrt(this.rng.next()) * (arena.radius - 4);
      const p = add(arena.center, scale(fromHeading(a), r));
      if (w.blocked(p) || w.obstaclesNear(p, 0.8).length > 0) continue;
      if (w.bushesNear(p, 2).some((b) => dist(b.pos, p) < b.radius + 0.6)) continue;
      if (this.flowers.some((f) => f.state === 'growing' && dist(f.pos, p) < 2.5)) continue;
      return p;
    }
    return add(arena.center, v(1.5, 0));
  }

  private updateGame(dt: number) {
    const g = this.game;
    if (!g) return;
    g.timeLeft -= dt;
    const anyone = this.players.some((p) => this.isHunting(p));
    g.emptyTime = anyone ? 0 : g.emptyTime + dt;
    const remaining = g.flowerIds.filter((id) => this.flower(id)!.state === 'growing').length;
    if (g.emptyTime >= ABANDON_SECONDS) this.endGame('abandoned');
    else if (remaining === 0) this.endGame('cleared');
    else if (g.timeLeft <= 0) this.endGame('time');
  }

  endGame(reason: EndReason) {
    const g = this.game;
    if (!g) return;
    for (const id of g.flowerIds) {
      const f = this.flower(id)!;
      if (f.state === 'growing') f.state = 'withered';
    }
    const result: GameResult = {
      gameId: g.id,
      startedBy: g.startedBy,
      picks: { ...g.picks },
      picked: g.picked,
      trampled: g.trampled,
      reason,
      endedAt: this.time,
    };
    this.results.push(result);
    this.game = null;
    this.arenaFreeAt = this.time + ARENA_REST_SECONDS;
    // Drop finished flowers from memory so the list stays small.
    for (let i = this.flowers.length - 1; i >= 0; i--) {
      if (this.flowers[i].gameId === g.id) this.flowers.splice(i, 1);
    }
    const why =
      reason === 'abandoned' ? 'everyone left the area' : reason === 'cleared' ? 'all flowers gone' : "time's up";
    const best = Object.entries(g.picks).sort((a, b) => b[1] - a[1])[0];
    const top = best ? this.player(Number(best[0])) : undefined;
    this.log(
      'end',
      `The flower hunt ended, ${why}: ${g.picked} picked, ${g.trampled} trampled` +
        (top ? `. Most flowers: ${top.name} (${best[1]})` : ''),
      'info',
      Object.keys(g.picks).map(Number),
    );
    this.moveArena();
  }

  /** The next hunt happens somewhere else in the landscape. */
  moveArena() {
    const from = this.arena;
    const next =
      this.world.findArenaSite(this.rng, from.center, 55, 120, from.id + 1) ??
      this.world.findArenaSite(this.rng, from.center, 30, 220, from.id + 1);
    if (!next) return;
    this.arena = next;
    const d = Math.round(dist(from.center, next.center));
    const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
    // On screen, north is -z (the top of the map).
    const ang = Math.atan2(next.center.x - from.center.x, -(next.center.z - from.center.z));
    const dir = dirs[(Math.round(ang / (Math.PI / 4)) + 8) % 8];
    this.log('arena', `The next flower hunt is ${d} m ${dir} of here. Follow the light beam`, 'info', []);
  }

  /** Whether a position counts as in the arena. */
  inArena(p: Vec2) {
    return insideArena(this.arena, p);
  }
}
