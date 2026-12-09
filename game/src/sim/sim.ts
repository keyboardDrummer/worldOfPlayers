import {
  Rng,
  Vec2,
  add,
  angleDiff,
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
import { WorldLayout, insideArena } from './world';

export const PLAYER_RADIUS = 0.45;
export const PICK_RANGE = 1.6;
export const PICK_TIME = 0.8;
export const CLAIM_RANGE = 2.8;
/** Teammates this close to the marker join the game when it starts. */
export const GROUP_JOIN_RANGE = 14;
export const GAME_DURATION = 90;
export const FLOWERS_PER_GAME = 20;
export const HIDDEN_FLOWER_SHARE = 0.4;
/** Prestige per flower for the team that started the game, split among its players. */
export const PRESTIGE_PER_FLOWER = 10;
/** An interferer who picks a flower during someone else's game keeps it. */
export const PRESTIGE_PER_STOLEN_FLOWER = 5;
/** The game times out if every claimant stays out of the arena this long. */
export const ABANDON_SECONDS = 15;
export const ARENA_REST_SECONDS = 3;
export const SHOVE_RANGE = 2.3;
export const SHOVE_COOLDOWN = 2.5;
export const SHOVE_STAGGER = 0.9;
export const TRAMPLE_RADIUS = 0.6;

export interface PlayerInput {
  /** Desired move direction in world space, length 0..1. */
  move: Vec2;
  sprint: boolean;
  /** Held: claim the arena at the marker, or pick a flower. */
  interact: boolean;
  /** Pressed this tick: use Sixth sense. */
  sense: boolean;
  /** Pressed this tick: shove the player in front. */
  shove: boolean;
  /** Optional facing override (radians); AI uses it to aim shoves. */
  face?: number;
}

export const emptyInput = (): PlayerInput => ({
  move: v(0, 0),
  sprint: false,
  interact: false,
  sense: false,
  shove: false,
});

export interface Player {
  id: number;
  name: string;
  team: string;
  color: number;
  isHuman: boolean;
  skills: Skills;
  pos: Vec2;
  vel: Vec2;
  knock: Vec2;
  facing: number;
  stamina: number;
  exhausted: boolean;
  sprinting: boolean;
  stagger: number;
  shoveCooldown: number;
  senseCooldown: number;
  /** Flower revealed by Sixth sense, until the given sim time. */
  sense: { flowerId: number | null; until: number } | null;
  pickTarget: number | null;
  pickProgress: number;
  prestige: number;
  stats: { picked: number; stolen: number; trampled: number; shoves: number; games: number };
  input: PlayerInput;
}

export type FlowerState = 'growing' | 'picked' | 'stolen' | 'trampled' | 'withered';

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
  team: string;
  claimants: number[];
  timeLeft: number;
  flowerIds: number[];
  score: number;
  stolen: number;
  trampled: number;
  awayTime: number;
}

export type EndReason = 'time' | 'cleared' | 'abandoned';

export interface GameResult {
  gameId: number;
  team: string;
  claimants: number[];
  score: number;
  stolen: number;
  trampled: number;
  prestigeEach: number;
  reason: EndReason;
  endedAt: number;
}

export type EventKind = 'info' | 'good' | 'bad';
export interface SimEvent {
  t: number;
  text: string;
  kind: EventKind;
  involves: number[];
}

const FLOWER_COLORS = [0xff5fa2, 0xffd23f, 0xb084ff, 0xff7b39, 0x6ad1ff, 0xffffff];

export interface NewPlayer {
  name: string;
  team: string;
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
  arenaFreeAt = 0;
  readonly results: GameResult[] = [];
  readonly events: SimEvent[] = [];
  private nextFlowerId = 1;
  private nextGameId = 1;
  private readonly rng: Rng;

  constructor(
    readonly world: WorldLayout,
    seed = 1,
  ) {
    this.rng = new Rng(seed);
  }

  addPlayer(p: NewPlayer): Player {
    const player: Player = {
      id: this.players.length + 1,
      name: p.name,
      team: p.team,
      color: p.color,
      isHuman: !!p.isHuman,
      skills: { ...p.skills },
      pos: p.pos ? { ...p.pos } : { ...this.world.spawnPoint },
      vel: v(0, 0),
      knock: v(0, 0),
      facing: Math.PI,
      stamina: staminaMax(p.skills),
      exhausted: false,
      sprinting: false,
      stagger: 0,
      shoveCooldown: 0,
      senseCooldown: 0,
      sense: null,
      pickTarget: null,
      pickProgress: 0,
      prestige: 0,
      stats: { picked: 0, stolen: 0, trampled: 0, shoves: 0, games: 0 },
      input: emptyInput(),
    };
    this.players.push(player);
    return player;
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

  isClaimant(p: Player): boolean {
    return !!this.game && this.game.claimants.includes(p.id);
  }

  canClaim(p: Player): boolean {
    return !this.game && this.time >= this.arenaFreeAt && dist(p.pos, this.world.marker) <= CLAIM_RANGE;
  }

  /** What a player can perceive: the same rule for humans (rendering) and AI (decisions). */
  canSee(p: Player, f: Flower): boolean {
    if (f.state !== 'growing') return false;
    if (p.sense && p.sense.flowerId === f.id && p.sense.until > this.time) return true;
    const range = f.hidden ? hiddenSightRange(p.skills) : sightRange(p.skills);
    return dist(p.pos, f.pos) <= range;
  }

  log(text: string, kind: EventKind, involves: number[]) {
    this.events.push({ t: this.time, text, kind, involves });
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
      p.input.shove = false;
    }
  }

  // ---- players -------------------------------------------------------------

  private stepPlayer(p: Player, dt: number) {
    p.shoveCooldown = Math.max(0, p.shoveCooldown - dt);
    p.senseCooldown = Math.max(0, p.senseCooldown - dt);
    if (p.sense && p.sense.until <= this.time) p.sense = null;

    const staggered = p.stagger > 0;
    p.stagger = Math.max(0, p.stagger - dt);
    const input = staggered ? emptyInput() : p.input;

    if (input.face !== undefined) p.facing = input.face;
    if (input.sense) this.useSense(p);
    if (input.shove) this.shove(p);

    // Interact: claim first, otherwise pick.
    if (input.interact && this.canClaim(p)) {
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
    const speed = picking ? 1.2 : p.sprinting ? sprintSpeed(p.skills) : WALK_SPEED;
    const desired = scale(move, speed);
    const k = Math.min(1, dt * 12);
    p.vel = add(p.vel, scale(sub(desired, p.vel), k));
    p.knock = scale(p.knock, Math.exp(-dt * 5));
    p.pos = add(p.pos, scale(add(p.vel, p.knock), dt));
    if (input.face === undefined && len(p.vel) > 0.4) p.facing = heading(p.vel);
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

  private shove(p: Player) {
    if (p.shoveCooldown > 0) return;
    p.shoveCooldown = SHOVE_COOLDOWN;
    let target: Player | null = null;
    let bestD = Infinity;
    for (const o of this.players) {
      if (o === p) continue;
      const d = dist(p.pos, o.pos);
      if (d > SHOVE_RANGE || d >= bestD) continue;
      const ang = Math.abs(angleDiff(heading(sub(o.pos, p.pos)), p.facing));
      if (ang > (75 * Math.PI) / 180) continue;
      target = o;
      bestD = d;
    }
    if (!target) return;
    const dir = norm(sub(target.pos, p.pos));
    target.knock = scale(len(dir) > 0 ? dir : fromHeading(p.facing), 8);
    target.stagger = SHOVE_STAGGER;
    target.pickTarget = null;
    target.pickProgress = 0;
    p.stats.shoves++;
    this.log(`${p.name} shoved ${target.name}`, 'bad', [p.id, target.id]);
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
    if (g && g.flowerIds.includes(f.id) && !g.claimants.includes(p.id)) {
      f.state = 'stolen';
      g.stolen++;
      p.prestige += PRESTIGE_PER_STOLEN_FLOWER;
      p.stats.stolen++;
      this.log(`${p.name} stole a flower from team ${g.team} (+${PRESTIGE_PER_STOLEN_FLOWER})`, 'bad', [p.id]);
    } else {
      f.state = 'picked';
      if (g) g.score++;
      p.stats.picked++;
      this.log(`${p.name} picked a flower (${g ? g.score : 1})`, 'good', [p.id]);
    }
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
        this.log(`${p.name} trampled a flower`, 'bad', [p.id]);
      }
    }
  }

  private resolveCollisions() {
    const half = this.world.halfSize - 1;
    for (const p of this.players) {
      for (const t of this.world.trees) {
        const min = t.trunkRadius + PLAYER_RADIUS;
        const d = dist(p.pos, t.pos);
        if (d < min && d > 1e-6) p.pos = add(t.pos, scale(sub(p.pos, t.pos), min / d));
      }
      const mmin = 0.6 + PLAYER_RADIUS;
      const md = dist(p.pos, this.world.marker);
      if (md < mmin && md > 1e-6) p.pos = add(this.world.marker, scale(sub(p.pos, this.world.marker), mmin / md));
      p.pos.x = Math.max(-half, Math.min(half, p.pos.x));
      p.pos.z = Math.max(-half, Math.min(half, p.pos.z));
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
        a.pos = sub(a.pos, scale(n, push));
        b.pos = add(b.pos, scale(n, push));
      }
    }
  }

  // ---- the arena game ------------------------------------------------------

  startGame(starter: Player) {
    const claimants = this.players
      .filter(
        (o) => o === starter || (o.team === starter.team && dist(o.pos, this.world.marker) <= GROUP_JOIN_RANGE),
      )
      .map((o) => o.id);
    const id = this.nextGameId++;
    const flowerIds = this.spawnFlowers(id);
    this.game = {
      id,
      team: starter.team,
      claimants,
      timeLeft: GAME_DURATION,
      flowerIds,
      score: 0,
      stolen: 0,
      trampled: 0,
      awayTime: 0,
    };
    for (const cid of claimants) this.player(cid)!.stats.games++;
    const names = claimants.map((c) => this.player(c)!.name).join(', ');
    this.log(`${names} claimed the orchard and started a flower hunt`, 'info', claimants);
  }

  private spawnFlowers(gameId: number): number[] {
    const w = this.world;
    const ids: number[] = [];
    const hiddenCount = Math.round(FLOWERS_PER_GAME * HIDDEN_FLOWER_SHARE);
    const bushes = [...w.bushes];
    for (let i = 0; i < FLOWERS_PER_GAME; i++) {
      let pos: Vec2;
      let hidden = false;
      if (i < hiddenCount && bushes.length > 0) {
        const b = bushes.splice(this.rng.int(0, bushes.length), 1)[0];
        const a = this.rng.range(0, Math.PI * 2);
        pos = add(b.pos, scale(fromHeading(a), this.rng.range(0, b.radius * 0.4)));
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
    for (let attempt = 0; attempt < 200; attempt++) {
      const a = this.rng.range(0, Math.PI * 2);
      const r = Math.sqrt(this.rng.next()) * (w.arenaRadius - 1.5);
      const p = add(w.arenaCenter, scale(fromHeading(a), r));
      if (w.trees.some((t) => dist(t.pos, p) < t.trunkRadius + 0.8)) continue;
      if (w.bushes.some((b) => dist(b.pos, p) < b.radius + 0.6)) continue;
      if (this.flowers.some((f) => f.state === 'growing' && dist(f.pos, p) < 2.5)) continue;
      return p;
    }
    return { ...w.arenaCenter };
  }

  private updateGame(dt: number) {
    const g = this.game;
    if (!g) return;
    g.timeLeft -= dt;
    const anyInside = g.claimants.some((id) => {
      const p = this.player(id)!;
      return dist(p.pos, this.world.arenaCenter) <= this.world.arenaRadius + 4;
    });
    g.awayTime = anyInside ? 0 : g.awayTime + dt;
    const remaining = g.flowerIds.filter((id) => this.flower(id)!.state === 'growing').length;
    if (g.awayTime >= ABANDON_SECONDS) this.endGame('abandoned');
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
    const prestigeEach =
      reason === 'abandoned' ? 0 : Math.round((g.score * PRESTIGE_PER_FLOWER) / g.claimants.length);
    for (const id of g.claimants) this.player(id)!.prestige += prestigeEach;
    const result: GameResult = {
      gameId: g.id,
      team: g.team,
      claimants: [...g.claimants],
      score: g.score,
      stolen: g.stolen,
      trampled: g.trampled,
      prestigeEach,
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
      reason === 'abandoned' ? 'timed out (team left the orchard)' : reason === 'cleared' ? 'all flowers gone' : "time's up";
    this.log(
      `Team ${g.team}'s hunt ended, ${why}: ${g.score} picked, ${g.stolen} stolen, ${g.trampled} trampled. +${prestigeEach} Prestige each`,
      'info',
      g.claimants,
    );
  }

  /** Whether a position counts as in the arena. */
  inArena(p: Vec2) {
    return insideArena(this.world, p);
  }
}
