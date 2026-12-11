
import { Rng, Vec2, add, angleDiff, dist, fromHeading, heading, len, norm, scale, sub, v, wrapDelta } from './math';
import {
  ARROW_SPEED,
  BALL_PASS_DIST,
  BALL_SERVE_RANGE,
  BALL_GRAVITY,
  BALL_CATCH_HEIGHT,
  BALL_REACH,
  BALL_TOUCH_RADIUS,
  JUMP_STAMINA,
  JUMP_SPEED,
  JUMP_GRAVITY,
  JUMP_MIN_HEIGHT,
  Ball,
  BallField,
  BLOCK_TIME,
  CATAPULT_DRAW,
  CLAIM_RANGE,
  HuntSpot,
  Pigeon,
  ShootGame,
  ShootSpot,
  PICK_RANGE,
  PLAYER_RADIUS,
  Player,
  PlayerInput,
  SWORD_ARC,
  SWORD_RANGE,
  Sim,
  TOTEM_RANGE,
  SHOP_RANGE,
  Shop,
  Totem,
  emptyInput,
  pigeonAt,
} from './sim';
import { NavGrid } from './nav';
import { sightRange, sprintSpeed } from './skills';
import { COSMETICS } from './cosmetics';

/** A ghost bot visits a shop when it is roughly on the way to a revival totem: at most this many meters out of its way. */
const SHOP_DETOUR = 30;
/** And gives up on shopping after this long. */
const SHOP_PATIENCE = 20;

/**
 * AI players.
 *
 * Bots play by the same rules as the human: they only know about flowers they
 * can see (Sight) or sense (Sixth sense), they move with the same speeds and
 * stamina, and they act only through the same PlayerInput a keyboard produces.
 * Their reactions with a shield are not perfect: each attack gets one roll.
 */
/**
 * What a bot likes best. It still goes for whatever earns Prestige closest by,
 * but its favourite counts as this much closer: a fighter walks a bit further
 * for a devil totem, yet skips one that is really far away.
 */
export type Role = 'builder' | 'fighter' | 'guardian';

export const ROLE_PREFERENCE: Record<Role, { hunt: number; shoot: number; ball: number; devil: number; angel: number }> = {
  // Devil quests pay well, so everyone likes them a bit; fighters love them.
  // A pigeon shoot is about aim, which fighters like a little more than flowers.
  // Keep-up is team play: guardians like it most, fighters least.
  builder: { hunt: 1.4, shoot: 1.1, ball: 0.9, devil: 1.3, angel: 0.9 },
  fighter: { hunt: 1, shoot: 1.3, ball: 0.5, devil: 2.6, angel: 0.8 },
  guardian: { hunt: 1, shoot: 1.1, ball: 1.1, devil: 1.1, angel: 1.8 },
};

export interface Personality {
  role: Role;
  /** Sprints even close to flowers, so it tramples some. */
  careless?: boolean;
  /** 0..1: chance to raise the shield in time against an attack. */
  reflex?: number;
}

/** Where a bot is headed for Prestige. */
/** A hunt goal remembers which game it was for (null: the spot was free), so it ends with that game. */
type Goal =
  | { kind: 'hunt'; spot: HuntSpot; gameId: number | null }
  | { kind: 'shoot'; spot: ShootSpot; gameId: number | null }
  | { kind: 'totem'; totem: Totem }
  | { kind: 'ball'; field: BallField };

/** The crowd key of a goal: h<arena id> for a hunt spot, s<arena id> for a shoot spot, b<arena id> for a keep-up field, t<id> for a totem. */
const goalKey = (g: Goal) =>
  g.kind === 'hunt' ? `h${g.spot.arena.id}` : g.kind === 'shoot' ? `s${g.spot.arena.id}` : g.kind === 'ball' ? `b${g.field.arena.id}` : `t${g.totem.id}`;

/** A bot shoots pigeons from about this far: close enough to aim, far enough not to startle them. */
const SHOOT_NEAR = 8;
const SHOOT_FAR = 13;
/** How far a bot fires at a bird in flight. */
const SHOOT_FLYING_MAX = 18;

/** A bot alone at a keep-up field with no ball gives up after this long. */
const LONELY_SECONDS = 8;
/** How far off (m) a bot with Sight 0 may guess where a keep-up ball comes down. */
export const KEEPUP_JUDGE_ERROR = 1.6;
/** The share of a bot's misjudgement left when the ball is about to come down. */
export const KEEPUP_REREAD = 0.6;
/** How much earlier than the last possible moment a bot with sharp reflexes jumps (seconds, on top of a little chance). */
export const KEEPUP_JUMP_MARGIN = 0.06;

type Mode = 'claim' | 'hunt' | 'totem' | 'devil' | 'angel' | 'ghost' | 'range' | 'shoot' | 'ball';

const CELL = 6;
const THINK_INTERVAL = 0.2;
/** How often a bot reconsiders where to go. */
/** A bot keeps its goal until it is gone or done; this is only a safety net against getting stuck on one. */
const GOAL_MAX_HOLD = 60;
/** How close an angel bot gets before holding its shield up. */
const ANGEL_SHIELD_UP_RANGE = 4;
/** How much a bot's taste varies from one choice to the next (costs are scaled by e^±this). */
const GOAL_WHIM = 0.6;

export class BotBrain {
  mode: Mode = 'claim';
  /** Flowers this bot knows about: seen or sensed. */
  readonly known = new Map<number, Vec2>();
  targetFlower: number | null = null;
  waypoint: Vec2 | null = null;
  /** The hunt spot this bot is playing at or heading for. */
  spot: HuntSpot | null = null;
  /** Where it is headed for Prestige. */
  goal: Goal | null = null;
  private goalTimer = 0;
  private retarget = true;
  private sprintUntil = 0;
  /** The revival totem a ghost is walking to. */
  reviveTarget: number | null = null;
  private revivePos: Vec2 | null = null;
  /** Whether this ghost has been shopping already (or decided not to), until it is alive again. */
  private shopped = false;
  private shopTarget: { shop: Shop; item: string; until: number } | null = null;
  /** How many others are at or headed for a place (set by the director). */
  crowd: (key: string, self: BotBrain) => number = () => 0;
  /** Whether someone plays keep-up at a field: a human there, or a bot that has it as its goal (set by the director). */
  playsAt: (q: Player, f: BallField) => boolean = (q, f) => dist(q.pos, f.arena.center) <= f.arena.radius + 4;
  /** Who it is after during a quest. */
  targetPlayer: number | null = null;
  /** The pigeon it is after during a shoot, and where it stands to shoot it. */
  targetPigeon: number | null = null;
  private stand: { pigeon: number; at: Vec2; from: Vec2 } | null = null;
  private scoutTree: number | null = null;
  /** This shot's aiming error (heading and height), drawn when the bot pulls back the catapult. */
  private aimError = { yaw: 0, y: 0 };
  /** Pigeons it gave up on for now (no clear shot), until the given time. */
  private skip = new Map<number, number>();
  private visited = new Set<number>();
  /** How long it has been alone at a keep-up field with nobody to pass to. */
  private lonely = 0;
  private gameId = -1;
  private thinkTimer = 0;
  private stuckTimer = 0;
  private lastPos: Vec2;
  private detour: { pos: Vec2; until: number } | null = null;
  /** One reaction roll per incoming attack: swing (attacker id + start) or arrow id. */
  private reactions = new Map<string, boolean>();
  private strafe = 1;
  /** Current route from the path finder. */
  path: Vec2[] | null = null;
  private pathGoal: Vec2 = v(0, 0);
  private pathTime = -99;

  constructor(
    readonly sim: Sim,
    readonly player: Player,
    readonly personality: Personality,
    private readonly rng: Rng,
    private readonly nav: NavGrid,
  ) {
    this.lastPos = { ...player.pos };
    // Spread the thinking over time, so a hundred bots do not all plan in the same frame.
    this.thinkTimer = rng.range(0, THINK_INTERVAL);
    this.goalTimer = 0;
  }

  update(dt: number) {
    const p = this.player;
    const input = emptyInput();

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = THINK_INTERVAL;
      this.perceive();
      this.checkStuck();
      this.retarget = true;
    }
    this.goalTimer -= dt;

    this.mode = this.chooseMode();
    switch (this.mode) {
      case 'ghost':
        this.revive(input);
        break;
      case 'totem':
        this.goToTotem(input);
        break;
      case 'devil':
        this.devil(input);
        break;
      case 'angel':
        this.angel(input);
        break;
      case 'claim':
        this.claim(input);
        break;
      case 'hunt':
        this.hunt(input);
        break;
      case 'ball':
        this.keepUp(input, dt);
        break;
      case 'range':
        this.goToRange(input);
        break;
      case 'shoot':
        this.shoot(input);
        break;
    }
    // Anyone with a shield raises it against attacks, whatever else they are doing.
    if (p.item === 'shield') this.defend(input);
    p.input = input;
  }

  private chooseMode(): Mode {
    const p = this.player;
    if (!p.ghost) {
      this.shopped = false;
      this.shopTarget = null;
    }
    if (p.ghost) {
      this.goal = null; // after reviving, choose afresh from where the revival happened
      return 'ghost';
    }
    if (p.item === 'sword' || p.item === 'bow') return 'devil';
    if (p.item === 'shield') return 'angel';
    if (p.item === 'catapult') return 'shoot';
    if (this.goalTimer <= 0 || !this.goalValid()) {
      this.goalTimer = GOAL_MAX_HOLD;
      this.goal = this.chooseGoal(true);
    }
    const g = this.goal;
    if (g?.kind === 'totem') return 'totem';
    if (g?.kind === 'ball') return 'ball';
    if (g?.kind === 'shoot') return 'range';
    if (g?.kind === 'hunt') {
      this.setSpot(g.spot);
      return g.spot.game ? 'hunt' : 'claim';
    }
    return 'claim';
  }

  private goalValid(): boolean {
    const g = this.goal;
    if (!g) return false;
    if (g.kind === 'totem') return g.totem.readyAt <= this.sim.time && !this.player.quest;
    if (g.kind === 'ball') return this.lonely < LONELY_SECONDS;
    if (g.kind === 'shoot') {
      if (!this.sim.ranges.includes(g.spot)) return false;
      const shoot = g.spot.game;
      if (g.gameId === null) {
        if (shoot) g.gameId = shoot.id;
        return true;
      }
      return shoot?.id === g.gameId && this.pigeonsLeft(shoot) > 0;
    }
    if (!this.sim.hunts.includes(g.spot)) return false;
    const game = g.spot.game;
    if (g.gameId === null) {
      // Heading for a free spot: if a hunt starts there (by us or anyone), the goal becomes that hunt.
      if (game) g.gameId = game.id;
      return true;
    }
    // Heading for a running hunt: the goal lasts until that hunt is over or picked clean.
    if (game?.id !== g.gameId) return false;
    return game.flowerIds.some((id) => this.sim.flower(id)?.state === 'growing');
  }

  /**
   * The closest way to earn Prestige, with the bot's favourite counting as closer.
   * Each choice is a little whimsical, so bots do not all flock to the same place.
   */
  private chooseGoal(withTotems: boolean, withShoots = withTotems): Goal | null {
    const sim = this.sim;
    const p = this.player;
    const pref = ROLE_PREFERENCE[this.personality.role];
    const cur = this.goal;
    let best: Goal | null = null;
    let bestCost = Infinity;
    for (const h of sim.hunts) {
      const a = h.arena;
      const d = Math.max(0, dist(p.pos, a.center) - (h.game ? a.radius : 0));
      let cost = (d + 5) / pref.hunt;
      if (h.game) {
        const left = h.game.flowerIds.filter((id) => sim.flower(id)?.state === 'growing').length;
        if (left <= 3) cost *= 2; // nearly picked clean
      } else if (sim.time < h.freeAt) cost *= 1.2; // free again in a moment
      // Prefer quiet places: every other player there or on the way makes it less attractive.
      cost *= 1 + 0.3 * this.crowd(`h${a.id}`, this);
      cost *= this.whim();
      if (cur?.kind === 'hunt' && cur.spot === h) cost *= h.game && sim.isHunting(p) ? 0.4 : 0.8;
      if (cost < bestCost) {
        bestCost = cost;
        best = { kind: 'hunt', spot: h, gameId: h.game?.id ?? null };
      }
    }
    if (withTotems) {
      for (const f of sim.fields) {
        const d = Math.max(0, dist(p.pos, f.arena.center) - f.arena.radius);
        let cost = (d + 5) / pref.ball;
        // Keep-up needs company: an empty field is only worth it when others come too.
        const others = this.crowd(`b${f.arena.id}`, this);
        if (others === 0 && !f.balls.length) cost *= 3;
        else if (others > 5) cost *= 1 + 0.25 * (others - 5);
        cost *= this.whim();
        if (cur?.kind === 'ball' && cur.field === f) cost *= 0.6;
        if (cost < bestCost) {
          bestCost = cost;
          best = { kind: 'ball', field: f };
        }
      }
    }
    if (best?.kind === 'ball' && cur !== best) this.lonely = 0;
    if (withShoots && !p.item) {
      for (const r of sim.ranges) {
        const a = r.arena;
        // A catapult is borrowed at the marker, so that is where the bot heads.
        let cost = (dist(p.pos, a.center) + 5) / pref.shoot;
        if (r.game) {
          if (this.pigeonsLeft(r.game) <= 3) cost *= 2; // nearly over
        } else if (sim.time < r.freeAt) cost *= 1.2;
        cost *= 1 + 0.3 * this.crowd(`s${a.id}`, this);
        cost *= this.whim();
        if (cur?.kind === 'shoot' && cur.spot === r) cost *= 0.8;
        if (cost < bestCost) {
          bestCost = cost;
          best = { kind: 'shoot', spot: r, gameId: r.game?.id ?? null };
        }
      }
    }
    if (withTotems && !p.quest) {
      const armed = sim.players.some((q) => q !== p && !q.ghost && (q.item === 'sword' || q.item === 'bow'));
      for (const t of sim.totems) {
        if (t.kind === 'revive' || t.readyAt > sim.time) continue;
        let k = pref[t.kind];
        if (t.kind === 'angel' && !armed) k *= 0.6; // nobody to disarm yet
        let cost = (dist(p.pos, t.pos) + 5) / k;
        // Only one player gets a totem's quest: others racing for it make it a long shot.
        cost *= 1 + this.crowd(`t${t.id}`, this);
        cost *= this.whim();
        if (cur?.kind === 'totem' && cur.totem === t) cost *= 0.8;
        if (cost < bestCost) {
          bestCost = cost;
          best = { kind: 'totem', totem: t };
        }
      }
    }
    return best;
  }

  private whim() {
    return Math.exp(this.rng.range(-GOAL_WHIM, GOAL_WHIM));
  }

  private setSpot(h: HuntSpot) {
    this.spot = h;
    const id = h.game?.id ?? -1;
    if (id !== this.gameId) {
      this.gameId = id;
      this.known.clear();
      this.visited.clear();
      this.targetFlower = null;
      this.waypoint = null;
    }
  }

  /** Walk to a free hunt spot's totem and start the hunt there. */
  private claim(input: PlayerInput) {
    const p = this.player;
    const spot = this.spot ?? this.sim.nearestHunt(p.pos)!;
    const c = spot.arena.center;
    const d = dist(p.pos, c);
    if (d > CLAIM_RANGE - 0.6) this.moveTo(input, c, d > 30 && p.stamina > 2);
    else input.interact = true;
  }

  /** With nobody to fight right now, a quest holder gathers flowers at the best hunt spot. */
  private gather(input: PlayerInput) {
    // Keep the hunt we were heading for while it lasts; otherwise choose one.
    if (this.goal?.kind !== 'hunt' || !this.goalValid()) this.goal = this.chooseGoal(false, false);
    const g = this.goal;
    if (g?.kind !== 'hunt') return;
    this.setSpot(g.spot);
    if (g.spot.game) this.hunt(input);
    else this.claim(input);
  }



  // ---- keep-up -----------------------------------------------------------------

  /**
   * Keep-up: whoever may touch the ball and is nearest to where it comes down runs there
   * and turns toward someone about a pass away. Everyone else spreads out around the post.
   */
  private keepUp(input: PlayerInput, dt: number) {
    const sim = this.sim;
    const p = this.player;
    const f = (this.goal as { field: BallField }).field;
    const c = f.arena.center;
    // Teammates: those playing here, not whoever happens to walk across the field.
    const mates = sim.players.filter((q) => q !== p && !q.ghost && this.playsAt(q, f));
    const ready = mates.filter((q) => dist(q.pos, c) <= f.arena.radius && len(q.vel) < 1.5);
    this.lonely = !f.balls.length && mates.length === 0 && dist(p.pos, c) < f.arena.radius ? this.lonely + dt : 0;
    const b = this.ballFor(f);
    if (b) {
      // The guess gets better as the ball comes down, but not all the way.
      const reread = Math.max(KEEPUP_REREAD, Math.min(1, this.timeLeft(b) / 1.2));
      const spot = add(b.target, scale(this.misjudge(b), reread));
      const d = dist(p.pos, spot);
      // Sprint there, but keep enough stamina for the jump.
      if (d > 0.25) this.moveTo(input, spot, d > 3 && p.stamina > JUMP_STAMINA + 0.4);
      input.face = this.passAim(f, b.target, mates);
      this.timeJump(input, b);
      return;
    }
    // Get another ball from the post while there are fewer than one per two players.
    const want = Math.max(1, Math.floor((mates.length + 1) / 2));
    if (f.balls.length < want && f.reserve > 0 && sim.time >= f.freeAt && ready.length > 0 && this.isServer(f)) {
      const d = dist(p.pos, c);
      if (d > BALL_SERVE_RANGE - 0.6) this.moveTo(input, c, false);
      else {
        // Face away from the post, so the ball comes down in the open.
        input.face = heading(sub(p.pos, c));
        input.interact = true;
      }
      return;
    }
    if (f.balls.length) {
      // Play for the return: stand about a pass away from where the nearest ball will be caught,
      // on our side of it, so the catcher is likely to send it here.
      let near = f.balls[0];
      for (const x of f.balls) if (dist(p.pos, x.target) < dist(p.pos, near.target)) near = x;
      const away = sub(p.pos, near.target);
      const dir = len(away) > 0.5 ? norm(away) : fromHeading(p.id * 2.39996);
      const spot = add(near.target, scale(dir, BALL_PASS_DIST));
      const d = dist(p.pos, spot);
      if (d > 1) this.moveTo(input, spot, d > 6 && p.stamina > 1.5);
      input.face = heading(sub(near.pos, p.pos));
      return;
    }
    // Wait at a spot on a ring around the post: across the ring is about a pass away.
    const slot = add(c, scale(fromHeading(p.id * 2.39996), BALL_PASS_DIST / 2));
    const d = dist(p.pos, slot);
    if (d > 1) this.moveTo(input, slot, d > 20 && p.stamina > 2);
    input.face = heading(sub(c, p.pos));
  }

  /** One flight of one ball: it changes when someone touches it. */
  private static flight(b: Ball): string {
    return `${b.id}:${b.streak}:${b.lastTouch}`;
  }

  /** Seconds until a ball is down at catching height where it is headed. */
  private timeLeft(b: Ball): number {
    const ty = this.sim.world.groundAt(b.target) + BALL_CATCH_HEIGHT;
    return (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * BALL_GRAVITY * (b.y - ty)))) / BALL_GRAVITY;
  }

  /**
   * The ball this bot goes for, if any. The balls are shared out among the bots playing here:
   * the one coming down first goes to the nearest bot, the next to the nearest of the others,
   * and so on. With more than two bots, a bot without a ball of its own races another for
   * one it can get to in time, half the time. Bots never wait for a human: whoever gets there
   * first and jumps into it, catches it.
   */
  private races = new Map<string, boolean>();
  private ballFor(f: BallField): Ball | null {
    const sim = this.sim;
    const p = this.player;
    const mine = shareBalls(f, sim, this.playsAt, (b) => this.timeLeft(b)).get(p.id);
    if (mine) return mine;
    const bots = sim.players.filter((q) => !q.isHuman && !q.ghost && this.playsAt(q, f)).length;
    if (bots <= 2) return null;
    if (this.races.size > 64) this.races.clear();
    for (const b of f.balls) {
      if (!sim.canTouch(p, b)) continue;
      const key = BotBrain.flight(b);
      let go = this.races.get(key);
      if (go === undefined) {
        go = dist(p.pos, b.target) / sprintSpeed(p.skills) < this.timeLeft(b) && this.rng.next() < 0.5;
        this.races.set(key, go);
      }
      if (go) return b;
    }
    return null;
  }

  /**
   * Bots judge where a ball comes down a little wrong, once per flight: sharp eyes (Sight)
   * judge better, careless bots worse. A bad enough guess misses the ball.
   */
  private judged = new Map<string, Vec2>();
  private misjudge(b: Ball): Vec2 {
    const key = BotBrain.flight(b);
    let off = this.judged.get(key);
    if (!off) {
      if (this.judged.size > 64) this.judged.clear();
      // A ball tossed out by the post, coming down just in front, is easy to judge.
      const short = b.lastTouch < 0 ? 0.25 : 1;
      const max = short * (KEEPUP_JUDGE_ERROR - 0.05 * this.player.skills.sight + (this.personality.careless ? 0.5 : 0));
      // Uniform over a disc of that radius.
      off = scale(fromHeading(this.rng.range(0, Math.PI * 2)), max * Math.sqrt(this.rng.next()));
      this.judged.set(key, off);
    }
    return off;
  }

  /**
   * Jump into the ball, a little late: bots wait for about the last moment a jump from here
   * still meets it, so they touch it low. A human who jumps in time meets it higher up and
   * steals the catch. The margin is a little random, and slow reflexes leave less of it.
   */
  private jumpPlan: { key: string; margin: number } | null = null;
  private timeJump(input: PlayerInput, b: Ball) {
    const sim = this.sim;
    const p = this.player;
    if (p.jumpY > 0 || p.jumpVy > 0 || p.stamina < JUMP_STAMINA || !sim.canTouch(p, b)) return;
    if (this.timeLeft(b) > 1.2) return;
    const key = BotBrain.flight(b);
    let plan = this.jumpPlan;
    if (plan?.key !== key) {
      const reflex = this.personality.reflex ?? 0.7;
      const margin = this.rng.range(0.02, 0.08) + reflex * KEEPUP_JUMP_MARGIN;
      plan = this.jumpPlan = { key, margin };
    }
    // Go once waiting any longer than the margin would be too late.
    if (this.wouldMeet(b, 0) && !this.wouldMeet(b, plan.margin)) input.jump = true;
  }

  /** Whether a jump started this many seconds from now, from where this bot stands, would touch the ball. */
  private wouldMeet(b: Ball, delay: number): boolean {
    const p = this.player;
    const ground = this.sim.world.groundAt(p.pos);
    const r = PLAYER_RADIUS + BALL_TOUCH_RADIUS - 0.1;
    const air = (2 * JUMP_SPEED) / JUMP_GRAVITY;
    for (let j = 1 / 60; j < air; j += 1 / 60) {
      const t = delay + j;
      const jy = JUMP_SPEED * j - 0.5 * JUMP_GRAVITY * j * j;
      if (jy < JUMP_MIN_HEIGHT || b.vy - BALL_GRAVITY * t >= 0) continue;
      const above = b.y + b.vy * t - 0.5 * BALL_GRAVITY * t * t - ground - jy;
      if (above < 0.2 || above > BALL_REACH) continue;
      if (dist(p.pos, add(b.pos, scale(b.vel, t))) <= r) return true;
    }
    return false;
  }

  /** The bot nearest to the post, of those playing here without a ball to go for, gets the next ball. */
  private isServer(f: BallField): boolean {
    const me = this.player;
    const c = f.arena.center;
    const mine = dist(me.pos, c);
    const busy = shareBalls(f, this.sim, this.playsAt, (b) => this.timeLeft(b));
    return !this.sim.players.some((q) => {
      if (q === me || q.ghost || q.isHuman || busy.has(q.id) || !this.playsAt(q, f)) return false;
      const d = dist(q.pos, c);
      return d < mine || (d === mine && q.id < me.id);
    });
  }

  /** Which way to face from a point so the ball goes to someone about a pass away, with some error. */
  private passAim(f: BallField, from: Vec2, mates: Player[]): number {
    let best: Player | undefined;
    let bestScore = Infinity;
    for (const q of mates) {
      const score = Math.abs(dist(from, q.pos) - BALL_PASS_DIST) + dist(q.pos, f.arena.center) / 3;
      if (score < bestScore) {
        bestScore = score;
        best = q;
      }
    }
    const to = best ? best.pos : f.arena.center;
    const base = dist(from, to) > 0.5 ? heading(sub(to, from)) : this.rng.range(-Math.PI, Math.PI);
    const err = this.personality.careless ? 0.35 : 0.12;
    return base + this.rng.range(-err, err);
  }

  // ---- pigeon shoots ---------------------------------------------------------

  private pigeonsLeft(g: ShootGame): number {
    let n = 0;
    for (const id of g.pigeonIds) {
      const pg = this.sim.pigeon(id);
      if (pg && (pg.state === 'perched' || (pg.state === 'flying' && !pg.leaving))) n++;
    }
    return n;
  }

  /** Walk to a shoot spot's totem: start the shoot there, or borrow a catapult for one that runs. */
  private goToRange(input: PlayerInput) {
    const p = this.player;
    const r = (this.goal as { spot: ShootSpot }).spot;
    const d = dist(p.pos, r.arena.center);
    // Walk, not sprint, the last stretch through a running shoot: sprinting scares the pigeons.
    const sprint = p.stamina > 2 && (r.game ? d > r.arena.radius + 12 : d > 30);
    if (d > CLAIM_RANGE - 0.6) this.moveTo(input, r.arena.center, sprint);
    else input.interact = true;
  }

  private shoot(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    const r = sim.rangeOf(p) ?? sim.ranges.find((x) => x.game && dist(p.pos, x.arena.center) < x.arena.radius + 8);
    const g = r?.game;
    if (!r || !g) return; // the catapult goes back in a moment
    let target = this.targetPigeon !== null ? sim.pigeon(this.targetPigeon) : undefined;
    const usable = (pg: Pigeon | undefined) =>
      !!pg && (pg.state === 'perched' || (pg.state === 'flying' && !pg.leaving)) && sim.canSeePigeon(p, pg);
    // Keep the target through a draw; otherwise re-pick a few times a second.
    if (!usable(target) || (this.retarget && !p.action)) {
      this.retarget = false;
      target = this.choosePigeon(g);
    }
    this.targetPigeon = target ? target.id : null;
    if (!target) {
      this.scout(input, g);
      return;
    }
    const d = dist(p.pos, target.pos);
    const flying = target.state === 'flying';
    if (!flying) {
      // Find a place to shoot from: not too close, not too far, with no trunk in the way.
      const ok = d >= SHOOT_NEAR - 2 && d <= SHOOT_FAR + 3 && sim.clearShot(p.pos, target.pos);
      if (!ok) {
        const stand = this.standFor(target);
        if (!stand || dist(p.pos, stand) < 0.3) {
          // Nowhere to shoot it from (or the spot is no good after all): try another one for a while.
          this.skip.set(target.id, sim.time + 8);
          this.targetPigeon = null;
          this.scout(input, g);
          return;
        }
        const sprint = !!this.personality.careless && dist(p.pos, stand) > 12 && p.stamina > 1;
        if (dist(p.pos, stand) < 2) this.steer(input, stand, false);
        else this.moveTo(input, stand, sprint);
        return;
      }
    } else if (d > SHOOT_FLYING_MAX) {
      // Out of reach in flight: follow it to the tree it is heading for.
      const goal = target.leaving ? r.arena.center : add(target.to.pos, scale(norm(sub(p.pos, target.to.pos)), SHOOT_FAR - 2));
      this.moveTo(input, goal, false);
      return;
    }
    // Aim where the pigeon will be when the stone gets there.
    const release = p.action ? p.action.end : sim.time + CATAPULT_DRAW;
    let at = pigeonAt(target, release);
    for (let k = 0; k < 2; k++) at = pigeonAt(target, release + dist(p.pos, at.pos) / ARROW_SPEED);
    if (!p.action) {
      // A fresh aiming error for each shot: a perched bird is the easier mark.
      const spread = flying ? 0.12 : 0.08;
      this.aimError = { yaw: this.rng.range(-spread, spread), y: this.rng.range(-0.5, 0.5) };
    }
    const aim = heading(sub(at.pos, p.pos)) + this.aimError.yaw;
    input.face = aim;
    input.aimDist = dist(p.pos, at.pos);
    input.aimY = at.y + this.aimError.y;
    if (p.action) input.aim = aim;
    else if (sim.time >= p.readyAt) {
      input.use = true;
      input.aim = aim;
    }
  }

  /** The visible pigeon most worth a shot: close, sitting still, and not someone else's target. */
  private choosePigeon(g: ShootGame): Pigeon | undefined {
    const sim = this.sim;
    const p = this.player;
    let best: Pigeon | undefined;
    let bestScore = Infinity;
    for (const id of g.pigeonIds) {
      const pg = sim.pigeon(id);
      if (!pg || !(pg.state === 'perched' || (pg.state === 'flying' && !pg.leaving)) || !sim.canSeePigeon(p, pg)) continue;
      if ((this.skip.get(pg.id) ?? 0) > sim.time) continue;
      const d = dist(p.pos, pg.pos);
      let score = Math.abs(d - (SHOOT_NEAR + SHOOT_FAR) / 2);
      if (pg.state === 'flying') score += d > SHOOT_FLYING_MAX ? 99 : 6;
      if (pg.id === this.targetPigeon) score -= 3;
      for (const o of sim.players) {
        if (o !== p && o.item === 'catapult' && dist(o.pos, pg.pos) < d - 2) score += 4; // someone closer is on it
      }
      if (score < bestScore) {
        bestScore = score;
        best = pg;
      }
    }
    return best;
  }

  /** A spot on open ground, 8 to 13 m from a perched pigeon, with a clear shot at it. */
  private standFor(pg: Pigeon): Vec2 | null {
    const sim = this.sim;
    const p = this.player;
    if (this.stand && this.stand.pigeon === pg.id && dist(this.stand.from, pg.pos) < 0.1) return this.stand.at;
    let best: Vec2 | null = null;
    let bestD = Infinity;
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2;
      const r = k % 2 ? SHOOT_NEAR + 1 : SHOOT_FAR - 1;
      const c = add(pg.pos, v(Math.sin(ang) * r, Math.cos(ang) * r));
      if (this.nav.isBlocked(c) || sim.world.obstaclesNear(c, 1).length > 0 || !sim.clearShot(c, pg.pos)) continue;
      const d = dist(p.pos, c);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    this.stand = best ? { pigeon: pg.id, at: best, from: { ...pg.pos } } : null;
    return best;
  }

  /** No pigeon in sight: walk among the shoot's trees, looking up. */
  private scout(input: PlayerInput, g: ShootGame) {
    const sim = this.sim;
    const p = this.player;
    const trees = sim.world.trees;
    if (this.scoutTree === null || !g.trees.includes(this.scoutTree) || dist(p.pos, trees[this.scoutTree].pos) < 9) {
      this.scoutTree = this.rng.pick(g.trees);
    }
    const t = trees[this.scoutTree].pos;
    // Head for a point some way short of the tree, so walking up does not flush what sits in it.
    const goal = add(t, scale(norm(sub(p.pos, t)), 8));
    this.moveTo(input, goal, false);
  }

  // ---- quests, fighting and reviving ----------------------------------------

  private goToTotem(input: PlayerInput) {
    const t = (this.goal as { totem: Totem }).totem;
    const d = dist(this.player.pos, t.pos);
    this.moveTo(input, t.pos, d > 15 && this.player.stamina > 2);
    if (d < TOTEM_RANGE - 0.3) input.interact = true;
  }

  private revive(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    if (this.goShopping(input)) return;
    // Pick one revival totem, the nearer the likelier, and keep going there until it moves away.
    let t = this.reviveTarget !== null ? sim.totems.find((x) => x.id === this.reviveTarget) : undefined;
    if (!t || !this.revivePos || dist(t.pos, this.revivePos) > 0.5) {
      t = this.pickReviveTotem();
      if (!t) return;
      this.reviveTarget = t.id;
      this.revivePos = { ...t.pos };
    }
    const d = dist(p.pos, t.pos);
    if (d > TOTEM_RANGE - 0.5) this.moveTo(input, t.pos, false);
    else input.interact = true;
  }

  /**
   * Dead is when you go shopping: a ghost with coins to spare walks to a nearby shop
   * first and buys something it does not have yet, preferably for a slot it has free.
   * Returns whether it is busy shopping.
   */
  private goShopping(input: PlayerInput): boolean {
    const sim = this.sim;
    const p = this.player;
    if (this.shopped) return false;
    if (!this.shopTarget) {
      this.shopped = true; // decide once per death
      const shop = sim.shops.reduce<Shop | undefined>((a, s) => (!a || dist(p.pos, s.pos) < dist(p.pos, a.pos) ? s : a), undefined);
      if (!shop) return false;
      const revive = sim.totems.filter((t) => t.kind === 'revive');
      const toTotem = (from: Vec2) => Math.min(Infinity, ...revive.map((t) => dist(from, t.pos)));
      if (dist(p.pos, shop.pos) + toTotem(shop.pos) > toTotem(p.pos) + SHOP_DETOUR) return false;
      const affordable = COSMETICS.filter((c) => !p.owned.includes(c.id) && sim.priceFor(p, c.id) <= p.coins);
      if (!affordable.length) return false;
      const free = affordable.filter((c) => !p.outfit[c.slot]);
      const pool = free.length ? free : affordable;
      this.shopTarget = { shop, item: this.rng.pick(pool).id, until: sim.time + SHOP_PATIENCE };
      this.shopped = false;
    }
    const { shop, item } = this.shopTarget;
    if (p.owned.includes(item) || sim.priceFor(p, item) > p.coins || sim.time > this.shopTarget.until) {
      this.shopTarget = null;
      this.shopped = true;
      return false;
    }
    if (dist(p.pos, shop.pos) > SHOP_RANGE - 0.8) this.moveTo(input, shop.pos, false);
    else input.buy = item;
    return true;
  }

  /** A random revival totem, weighted by 1 / distance² (and less if other ghosts already head there). */
  private pickReviveTotem(): Totem | undefined {
    const sim = this.sim;
    const p = this.player;
    const options = sim.totems.filter((t) => t.kind === 'revive');
    const weights = options.map((t) => {
      const d = Math.max(10, dist(p.pos, t.pos));
      return 1 / (d * d) / (1 + this.crowd(`r${t.id}`, this));
    });
    let r = this.rng.next() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < options.length; i++) {
      r -= weights[i];
      if (r <= 0) return options[i];
    }
    return options[options.length - 1];
  }

  private pickVictim(): Player | undefined {
    const sim = this.sim;
    const p = this.player;
    const cur = this.targetPlayer !== null ? sim.player(this.targetPlayer) : undefined;
    let best: Player | undefined;
    let bestScore = Infinity;
    for (const q of sim.players) {
      if (q === p || q.ghost) continue;
      let score = dist(p.pos, q.pos);
      if (score > 80) continue;
      if (q.item === 'shield') score += 25; // a shield can disarm you: pick easier prey
      if (q === cur) score -= 6;
      if (sim.time < q.safeUntil) score += 30;
      if (score < bestScore) {
        bestScore = score;
        best = q;
      }
    }
    this.targetPlayer = best ? best.id : null;
    return best;
  }

  private devil(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    const q = this.pickVictim();
    if (!q) {
      // Nobody around: gather flowers meanwhile, where other players will come.
      this.gather(input);
      return;
    }
    const d = dist(p.pos, q.pos);
    const toQ = heading(sub(q.pos, p.pos));
    const guarded = sim.isBlocking(q) && Math.abs(angleDiff(heading(sub(p.pos, q.pos)), q.facing)) < 1.3;
    if (p.item === 'sword') {
      if (guarded && d < 3) {
        // Wait out a raised shield instead of swinging into it.
        this.steer(input, add(p.pos, scale(norm(sub(p.pos, q.pos)), 2)), false);
        return;
      }
      if (d > SWORD_RANGE - 0.6) this.moveTo(input, q.pos, d > 4 && p.stamina > 0.5);
      if (d <= SWORD_RANGE - 0.3 && sim.time >= p.readyAt && !p.action && sim.time >= q.safeUntil) {
        input.use = true;
        input.aim = toQ;
      }
      if (p.action) input.aim = toQ;
      return;
    }
    // Bow: keep a good distance with a clear shot.
    const clear = this.nav.clearLine(p.pos, q.pos);
    if (d > 20 || !clear) this.moveTo(input, q.pos, d > 30 && p.stamina > 1);
    else if (d < 7) this.steer(input, add(p.pos, scale(norm(sub(p.pos, q.pos)), 3)), true);
    else {
      // Side-step while shooting.
      if (this.rng.next() < 0.01) this.strafe *= -1;
      const side = scale(v(Math.cos(toQ), -Math.sin(toQ)), this.strafe);
      input.move = scale(side, 0.6);
    }
    // Lead the target a little, with some aiming error.
    const lead = add(q.pos, scale(q.vel, d / ARROW_SPEED));
    const aim = heading(sub(lead, p.pos)) + this.rng.range(-0.05, 0.05);
    input.face = aim;
    // The arrow arcs: aim it to come down where the target will be.
    input.aimDist = dist(p.pos, lead);
    if (p.action) input.aim = aim;
    if (clear && d < 32 && !guarded && sim.time >= p.readyAt && !p.action && sim.time >= q.safeUntil) {
      input.use = true;
      input.aim = aim;
    }
  }

  private angel(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    // Go after the nearest armed player and raise the shield into them.
    let best: Player | undefined;
    let bestD = 90;
    for (const q of sim.players) {
      if (q === p || q.ghost || (q.item !== 'sword' && q.item !== 'bow')) continue;
      const d = dist(p.pos, q.pos);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    if (!best) {
      // Nobody armed: gather flowers while keeping watch.
      this.gather(input);
      return;
    }
    this.targetPlayer = best.id;
    const d = bestD;
    this.moveTo(input, best.pos, d > 6 && p.stamina > 1);
    input.face = heading(sub(best.pos, p.pos));
    // Close in behind a raised shield: slower, but safe, and it disarms on contact.
    if (d < ANGEL_SHIELD_UP_RANGE) {
      input.aim = input.face;
      if (sim.isBlocking(p)) input.hold = true;
      else if (sim.time >= p.readyAt && !p.action) {
        input.use = true;
        input.hold = true;
      }
    }
  }

  /** Raise the shield against a sword about to land or an arrow about to hit, if the reflexes allow. */
  private defend(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    if (p.action || sim.time < p.readyAt) return;
    const reflex = this.personality.reflex ?? 0.7;
    for (const q of sim.players) {
      const a = q.action;
      if (q === p || !a || a.kind !== 'swing') continue;
      if (dist(p.pos, q.pos) > SWORD_RANGE + 0.6) continue;
      if (Math.abs(angleDiff(heading(sub(p.pos, q.pos)), q.facing)) > SWORD_ARC + 0.2) continue;
      const key = `s${q.id}:${a.start}`;
      if (!this.reactions.has(key)) this.reactions.set(key, this.rng.next() < reflex);
      if (this.reactions.get(key) && a.end - sim.time < BLOCK_TIME * 0.7) {
        input.use = true;
        input.aim = heading(sub(q.pos, p.pos));
        return;
      }
    }
    for (const ar of sim.arrows) {
      if (ar.owner === p.id) continue;
      const rel = sub(p.pos, ar.pos);
      const along = rel.x * ar.dir.x + rel.z * ar.dir.z;
      if (along < 0 || along > 9) continue;
      const lateral = len(sub(rel, scale(ar.dir, along)));
      if (lateral > 0.9) continue;
      const key = `a${ar.id}`;
      if (!this.reactions.has(key)) this.reactions.set(key, this.rng.next() < reflex * 0.85);
      if (this.reactions.get(key) && along / ARROW_SPEED < BLOCK_TIME * 0.7) {
        input.use = true;
        input.aim = heading(scale(ar.dir, -1));
        return;
      }
    }
    if (this.reactions.size > 50) this.reactions.clear();
  }

  // ---- perception ----------------------------------------------------------

  private perceive() {
    const sim = this.sim;
    const p = this.player;
    if (!this.spot?.game) {
      this.known.clear();
      return;
    }
    for (const f of sim.growingFlowers()) {
      if (sim.canSee(p, f)) this.known.set(f.id, { ...f.pos });
    }
    for (const id of [...this.known.keys()]) {
      const f = sim.flower(id);
      if (!f || f.state !== 'growing') this.known.delete(id);
    }
    // Mark explored cells: anything well within open-ground sight range.
    const r = sightRange(p.skills) * 0.6;
    for (const [key, c] of this.cells()) {
      if (dist(c, p.pos) <= r) this.visited.add(key);
    }
  }

  private cellsCache: { arena: number; cells: [number, Vec2][] } | null = null;
  /** The arena split into cells to explore. */
  private cells(): [number, Vec2][] {
    const a = (this.spot ?? this.sim.hunts[0]).arena;
    if (this.cellsCache && this.cellsCache.arena === a.id) return this.cellsCache.cells;
    const out: [number, Vec2][] = [];
    const n = Math.ceil((a.radius * 2) / CELL);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const c = v(a.center.x - a.radius + (i + 0.5) * CELL, a.center.z - a.radius + (j + 0.5) * CELL);
        if (dist(c, a.center) <= a.radius - 2 && !this.nav.isBlocked(c)) out.push([i * 1000 + j, c]);
      }
    }
    this.cellsCache = { arena: a.id, cells: out };
    return out;
  }

  // ---- playing -------------------------------------------------------------

  private hunt(input: PlayerInput) {
    const p = this.player;
    // Re-pick the flower a few times a second, or when the one it was after is gone.
    const cur = this.targetFlower !== null ? this.known.get(this.targetFlower) : undefined;
    let target: { id: number; pos: Vec2 } | null = cur ? { id: this.targetFlower!, pos: cur } : null;
    if (this.retarget || !target) {
      this.retarget = false;
      target = this.chooseTarget();
    }
    this.targetFlower = target ? target.id : null;
    if (target) {
      const d = dist(p.pos, target.pos);
      if (d > PICK_RANGE - 0.4) {
        // Sprint when far, but not close to flowers (sprinting over one tramples it).
        const sprintFrom = this.personality.careless ? 2.5 : 7;
        this.moveTo(input, target.pos, d > sprintFrom && p.stamina > 1 && !p.exhausted);
      }
      if (d <= PICK_RANGE - 0.1) input.interact = true;
      return;
    }
    if (p.senseCooldown === 0 && this.sim.isHunting(p)) input.sense = true;
    this.explore(input);
  }

  private chooseTarget(): { id: number; pos: Vec2 } | null {
    const sim = this.sim;
    const p = this.player;
    const near = sim.players.filter((o) => o !== p && !o.ghost && Math.abs(wrapDelta(o.pos.x - p.pos.x)) < 30 && Math.abs(wrapDelta(o.pos.z - p.pos.z)) < 30);
    let best: { id: number; pos: Vec2 } | null = null;
    let bestScore = Infinity;
    for (const [id, pos] of this.known) {
      let score = dist(p.pos, pos);
      for (const o of near) {
        if (o.pickTarget === id) score += 30;
        else if (dist(o.pos, pos) < Math.min(3, score)) score += 8;
      }
      if (id === this.targetFlower) score -= 2; // a little commitment avoids dithering
      if (score < bestScore) {
        bestScore = score;
        best = { id, pos };
      }
    }
    return best;
  }

  private explore(input: PlayerInput) {
    const p = this.player;
    if (this.waypoint && (dist(p.pos, this.waypoint) < 2.5 || this.visitedAt(this.waypoint))) this.waypoint = null;
    if (!this.waypoint) {
      let cells = this.cells().filter(([k]) => !this.visited.has(k));
      if (cells.length === 0) {
        this.visited.clear();
        cells = this.cells();
      }
      let bestScore = Infinity;
      for (const [, c] of cells) {
        let score = dist(p.pos, c) + this.rng.range(0, 4);
        if (score < bestScore) {
          bestScore = score;
          this.waypoint = c;
        }
      }
    }
    if (this.waypoint) this.moveTo(input, this.waypoint, dist(p.pos, this.waypoint) > 12 && p.stamina > 2);
  }

  private visitedAt(pos: Vec2): boolean {
    for (const [k, c] of this.cells()) if (dist(c, pos) < 0.1) return this.visited.has(k);
    return false;
  }

  // ---- movement ------------------------------------------------------------

  /** Walk toward a goal: straight when the way is clear, otherwise along a planned path. */
  private moveTo(input: PlayerInput, goal: Vec2, sprint: boolean) {
    const p = this.player;
    if (this.detour && this.detour.until > this.sim.time) {
      this.steer(input, this.detour.pos, sprint);
      return;
    }
    const near = dist(p.pos, goal) < 8;
    if (near && this.nav.clearLine(p.pos, goal)) {
      this.path = null;
      this.steer(input, goal, sprint);
      return;
    }
    const t = this.sim.time;
    if (!this.path || dist(this.pathGoal, goal) > 2.5 || t - this.pathTime > 5) {
      this.path = this.nav.findPath(p.pos, goal) ?? [goal];
      this.pathGoal = { ...goal };
      this.pathTime = t;
    }
    const path = this.path;
    while (path.length > 1 && (dist(p.pos, path[0]) < 1.0 || this.nav.clearLine(p.pos, path[1]))) path.shift();
    this.steer(input, path[0], sprint);
  }

  private steer(input: PlayerInput, goal: Vec2, sprint: boolean) {
    const p = this.player;
    const to = sub(goal, p.pos);
    if (len(to) < 0.2) return;
    const dir = norm(to);
    let steer = dir;
    // Steer around tree trunks (and the marker) a few meters ahead.
    const obstacles = [
      ...this.sim.world.obstaclesNear(p.pos, 4).map((o) => ({ pos: o.pos, r: o.radius })),
      ...[...this.sim.hunts, ...this.sim.ranges, ...this.sim.fields].filter((h) => dist(h.arena.center, p.pos) < 6).map((h) => ({ pos: h.arena.center, r: 0.6 })),
      ...this.sim.totems.filter((t) => dist(t.pos, p.pos) < 6 && !(this.goal?.kind === 'totem' && this.goal.totem === t)).map((t) => ({ pos: t.pos, r: 0.55 })),
    ];
    for (const o of obstacles) {
      const rel = sub(o.pos, p.pos);
      const along = rel.x * dir.x + rel.z * dir.z;
      if (along < 0 || along > Math.min(3.5, len(to))) continue;
      const lateral = sub(rel, scale(dir, along));
      const perp = len(lateral);
      const clearance = o.r + PLAYER_RADIUS + 0.4;
      if (perp >= clearance) continue;
      const away = perp > 1e-3 ? scale(lateral, -1 / perp) : v(-dir.z, dir.x);
      steer = add(steer, scale(away, ((clearance - perp) / clearance) * 2));
    }
    input.move = norm(steer);
    // Keep a sprint going a moment, so speed does not flicker between walking and running.
    if (sprint) this.sprintUntil = this.sim.time + 0.35;
    input.sprint = sprint || (this.sim.time < this.sprintUntil && !this.player.exhausted);
  }

  private checkStuck() {
    const p = this.player;
    const moved = dist(p.pos, this.lastPos);
    this.lastPos = { ...p.pos };
    const wantsToMove = len(p.input.move) > 0.1;
    if (wantsToMove && moved < 0.15) this.stuckTimer += THINK_INTERVAL;
    else this.stuckTimer = 0;
    if (this.stuckTimer > 0.8) {
      this.stuckTimer = 0;
      const a = this.rng.range(0, Math.PI * 2);
      this.detour = { pos: add(p.pos, v(Math.sin(a) * 3, Math.cos(a) * 3)), until: this.sim.time + 0.8 };
      this.path = null; // replan after the detour
    }
  }
}

/** Owns all bot brains and tells them when a game ends. */
export class AIDirector {
  readonly brains: BotBrain[] = [];
  private readonly rng: Rng;
  readonly nav: NavGrid;

  constructor(
    readonly sim: Sim,
    seed = 99,
  ) {
    this.rng = new Rng(seed);
    this.nav = new NavGrid(sim.world);
  }

  /** Players at or headed for each hunt spot (h<arena id>) and totem (t<id>), refreshed twice a second. */
  private crowdCounts = new Map<string, number>();
  private byPlayer = new Map<number, BotBrain>();
  private crowdTimer = 0;

  private countCrowds() {
    const sim = this.sim;
    const c = new Map<string, number>();
    const bump = (k: string) => c.set(k, (c.get(k) ?? 0) + 1);
    const goalOf = new Map<number, string>();
    for (const b of this.brains) {
      const g = b.goal;
      if (b.player.ghost) {
        if (b.reviveTarget !== null) goalOf.set(b.player.id, `r${b.reviveTarget}`);

      } else if (b.player.item === 'catapult') {
        const r = sim.rangeOf(b.player);
        if (r) goalOf.set(b.player.id, `s${r.arena.id}`);
      } else if (g) goalOf.set(b.player.id, goalKey(g));
    }
    for (const p of sim.players) {
      const goal = goalOf.get(p.id);
      if (p.ghost && !goal) continue;
      if (goal) {
        bump(goal);
        continue;
      }
      // Humans count where they are.
      const h = sim.hunts.find((x) => dist(p.pos, x.arena.center) < x.arena.radius + 6);
      if (h) bump(`h${h.arena.id}`);
      const f = sim.fieldOf(p);
      if (f) bump(`b${f.arena.id}`);
      const r = sim.ranges.find((x) => dist(p.pos, x.arena.center) < x.arena.radius + 6);
      if (r) bump(`s${r.arena.id}`);
    }
    this.crowdCounts = c;
  }

  add(player: Player, personality: Personality): BotBrain {
    const brain = new BotBrain(this.sim, player, personality, new Rng(Math.floor(this.rng.next() * 1e9)), this.nav);
    brain.crowd = (key, self) => {
      const n = this.crowdCounts.get(key) ?? 0;
      const g = self.goal;
      const mine = self.player.ghost
        ? key === `r${self.reviveTarget}`
        : g && goalKey(g) === key;
      return Math.max(0, n - (mine ? 1 : 0));
    };
    brain.playsAt = (q, f) => {
      const g = this.byPlayer.get(q.id)?.goal;
      return g ? g.kind === 'ball' && g.field === f : dist(q.pos, f.arena.center) <= f.arena.radius + 4;
    };
    this.brains.push(brain);
    this.byPlayer.set(player.id, brain);
    return brain;
  }

  update(dt: number) {
    this.crowdTimer -= dt;
    if (this.crowdTimer <= 0) {
      this.crowdTimer = 0.5;
      this.countCrowds();
    }
    for (const b of this.brains) b.update(dt);
  }

  brainFor(playerId: number): BotBrain | undefined {
    return this.brains.find((b) => b.player.id === playerId);
  }
}

/**
 * Shares the balls of a field out among the bots playing there, the same for every bot:
 * the ball coming down first goes to the nearest bot that may touch it, the next to the
 * nearest of the rest, and so on. Worked out once per tick.
 */
const shared = new WeakMap<BallField, { time: number; map: Map<number, Ball> }>();
function shareBalls(
  f: BallField,
  sim: Sim,
  playsAt: (q: Player, f: BallField) => boolean,
  timeLeft: (b: Ball) => number,
): Map<number, Ball> {
  const cached = shared.get(f);
  if (cached && cached.time === sim.time) return cached.map;
  const map = new Map<number, Ball>();
  const bots = sim.players.filter((q) => !q.isHuman && !q.ghost && playsAt(q, f));
  for (const b of [...f.balls].sort((x, y) => timeLeft(x) - timeLeft(y))) {
    let best: Player | undefined;
    let bestD = Infinity;
    for (const q of bots) {
      if (map.has(q.id) || !sim.canTouch(q, b)) continue;
      const d = dist(q.pos, b.target);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    if (best) map.set(best.id, b);
  }
  shared.set(f, { time: sim.time, map });
  return map;
}
