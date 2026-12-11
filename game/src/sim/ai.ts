import { Rng, Vec2, add, angleDiff, dist, fromHeading, heading, len, norm, scale, sub, v, wrapDelta } from './math';
import {
  ARROW_SPEED,
  BLOCK_TIME,
  CATAPULT_DRAW,
  CLAIM_RANGE,
  HuntSpot,
  Pigeon,
  ShootGame,
  ShootSpot,
  EventType,
  PICK_RANGE,
  PLAYER_RADIUS,
  Player,
  PlayerInput,
  SWORD_ARC,
  SNEAK_SPEED,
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
import { WALK_SPEED, sightRange } from './skills';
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

export const ROLE_PREFERENCE: Record<Role, { hunt: number; shoot: number; devil: number; angel: number }> = {
  // Devil quests pay well, so everyone likes them a bit; fighters love them.
  // A pigeon shoot is about aim, which fighters like a little more than flowers.
  builder: { hunt: 1.4, shoot: 1.1, devil: 1.3, angel: 0.9 },
  fighter: { hunt: 1, shoot: 1.3, devil: 2.6, angel: 0.8 },
  guardian: { hunt: 1, shoot: 1.1, devil: 1.1, angel: 1.8 },
};

export interface Personality {
  role: Role;
  /** Sprints even close to flowers, so it tramples some. */
  careless?: boolean;
  /** 0..1: chance to raise the shield in time against an attack. */
  reflex?: number;
  /** 0..1: chance to sneak into hiding when it spots someone armed. Defaults by role. */
  caution?: number;
}

const CAUTION: Record<Role, number> = { builder: 0.7, guardian: 0.4, fighter: 0.25 };

/** Where a bot last saw (or heard) another player, and how they were moving. */
interface Sighting {
  pos: Vec2;
  vel: Vec2;
  t: number;
}

/**
 * A devil looking for someone it lost sight of. It goes to where they vanished,
 * then checks the places a sneaker would hide (bushes, then trees, then open
 * ground along the way they were going), in a circle that widens as the trail
 * gets colder. Wherever it has been, it has looked.
 */
interface Search {
  target: number;
  /** The time of the sighting this search started from. */
  since: number;
  from: Vec2;
  /** Which way they were going when last seen, if they were moving. */
  dir: Vec2 | null;
  /** Points the devil walked through: everything close to them has been looked at. */
  looked: Vec2[];
  spot: SearchSpot | null;
}

interface SearchSpot {
  pos: Vec2;
  /** Seen to be empty once the devil comes this close. */
  r: number;
}

/** A trail goes cold: a bot forgets someone it has not seen or heard for this long. */
const MEMORY_SECONDS = 25;
/** How far off a bot hears what someone does. */
const NOISE: Partial<Record<EventType, number>> = {
  swing: 25,
  shoot: 20,
  draw: 12,
  sling: 15,
  block: 20,
  pick: 8,
  trample: 12,
  flush: 25,
};
/** A search covers how far a sneaker could have gone, up to this. */
const SEARCH_MAX_RADIUS = 26;
/** Bots notice someone armed this close, and may hide. */
const HIDE_ALERT = 22;
/** They come out once the armed player is this far, or out of sight for HIDE_CALM_SECONDS. */
const HIDE_CLEAR = 32;
const HIDE_CALM_SECONDS = 6;
/** Found in hiding: run for it. */
const HIDE_FOUND = 3.5;
const FLEE_SECONDS = 3;

/** Where a bot is headed for Prestige. */
/** A hunt goal remembers which game it was for (null: the spot was free), so it ends with that game. */
type Goal =
  | { kind: 'hunt'; spot: HuntSpot; gameId: number | null }
  | { kind: 'shoot'; spot: ShootSpot; gameId: number | null }
  | { kind: 'totem'; totem: Totem };

/** The crowd key of a goal: h<arena id> for a hunt spot, s<arena id> for a shoot spot, t<id> for a totem. */
const goalKey = (g: Goal) => (g.kind === 'hunt' ? `h${g.spot.arena.id}` : g.kind === 'shoot' ? `s${g.spot.arena.id}` : `t${g.totem.id}`);

/** A bot shoots pigeons from about this far: close enough to aim, far enough not to startle them. */
const SHOOT_NEAR = 8;
const SHOOT_FAR = 13;
/** How far a bot fires at a bird in flight. */
const SHOOT_FLYING_MAX = 18;

type Mode = 'claim' | 'hunt' | 'totem' | 'devil' | 'angel' | 'ghost' | 'range' | 'shoot' | 'hide';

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
  /** Who it is after during a quest. */
  targetPlayer: number | null = null;
  /** Where it last saw or heard each other player (forgotten when the trail goes cold). */
  readonly sightings = new Map<number, Sighting>();
  private heardSeq = 0;
  /** A devil's search for someone it lost sight of. */
  search: Search | null = null;
  /** The nearest armed player it can see, refreshed when it thinks. */
  private alert: Player | null = null;
  /** Hiding from someone armed: from whom, and the spot it sneaks to. */
  hiding: { from: number; spot: Vec2; inBush: boolean } | null = null;
  private fleeUntil = 0;
  /** One roll per devil quest: whether to hide from it. */
  private hideRolls = new Map<string, boolean>();
  /** The pigeon it is after during a shoot, and where it stands to shoot it. */
  targetPigeon: number | null = null;
  private stand: { pigeon: number; at: Vec2; from: Vec2 } | null = null;
  private scoutTree: number | null = null;
  /** This shot's aiming error (heading and height), drawn when the bot pulls back the catapult. */
  private aimError = { yaw: 0, y: 0 };
  /** Pigeons it gave up on for now (no clear shot), until the given time. */
  private skip = new Map<number, number>();
  private visited = new Set<number>();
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
    if (this.mode !== 'ghost' && this.mode !== 'devil' && this.mode !== 'angel' && this.takeCover(input)) this.mode = 'hide';
    switch (this.mode) {
      case 'hide':
        break;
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

  /**
   * Someone to go after: a player it can see, or one it lost sight of not long ago.
   * A lost trail counts as further away, and more so the colder it gets.
   */
  private pickVictim(): { q: Player; seen: boolean } | undefined {
    const sim = this.sim;
    const p = this.player;
    const cur = this.targetPlayer !== null ? sim.player(this.targetPlayer) : undefined;
    let best: { q: Player; seen: boolean } | undefined;
    let bestScore = Infinity;
    for (const q of sim.players) {
      if (q === p || q.ghost) continue;
      const seen = sim.canSeePlayer(p, q);
      const s = seen ? undefined : this.sightings.get(q.id);
      if (!seen && !s) continue;
      let score = dist(p.pos, seen ? q.pos : s!.pos);
      if (score > 80) continue;
      if (s) score += 8 + (sim.time - s.t) * 1.5;
      if (q.item === 'shield') score += 25; // a shield can disarm you: pick easier prey
      if (q === cur) score -= 6;
      if (sim.time < q.safeUntil) score += 30;
      if (score < bestScore) {
        bestScore = score;
        best = { q, seen };
      }
    }
    this.targetPlayer = best ? best.q.id : null;
    return best;
  }

  private devil(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    const victim = this.pickVictim();
    if (!victim) {
      // Nobody around: gather flowers meanwhile, where other players will come.
      this.search = null;
      this.gather(input);
      return;
    }
    const q = victim.q;
    if (!victim.seen) {
      this.searchFor(input, q.id);
      return;
    }
    this.search = null;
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

  /**
   * Look for someone who slipped out of sight: first where they were last seen,
   * then the hiding places around it (see Search).
   */
  private searchFor(input: PlayerInput, id: number) {
    const p = this.player;
    const s = this.sightings.get(id)!;
    let sr = this.search;
    if (!sr || sr.target !== id || sr.since !== s.t) {
      // A fresh trail (just lost them, or heard them somewhere): start from there.
      sr = this.search = {
        target: id,
        since: s.t,
        from: { ...s.pos },
        dir: len(s.vel) > 0.5 ? norm(s.vel) : null,
        looked: [],
        spot: null,
      };
    }
    const last = sr.looked[sr.looked.length - 1];
    if (!last || dist(last, p.pos) > 1.5) sr.looked.push({ ...p.pos });
    if (sr.spot && this.searched(sr, sr.spot)) sr.spot = null;
    if (!sr.spot) sr.spot = this.nextSearchSpot(sr);
    if (!sr.spot) {
      // Looked everywhere they could be: the trail has gone cold.
      this.sightings.delete(id);
      this.search = null;
      return;
    }
    const d = dist(p.pos, sr.spot.pos);
    this.moveTo(input, sr.spot.pos, d > 14 && p.stamina > 2);
  }

  private searched(sr: Search, spot: SearchSpot): boolean {
    return sr.looked.some((l) => dist(l, spot.pos) < spot.r);
  }

  /**
   * The most promising place not yet looked at: close to the devil, close to where
   * the prey vanished, ahead of the way they were going, and good cover.
   */
  private nextSearchSpot(sr: Search): SearchSpot | null {
    const sim = this.sim;
    const w = sim.world;
    const p = this.player;
    const age = sim.time - sr.since;
    // How far a sneaker could have got by now.
    const reach = Math.min(SEARCH_MAX_RADIUS, 5 + WALK_SPEED * SNEAK_SPEED * age);
    const options: { spot: SearchSpot; bonus: number }[] = [{ spot: { pos: sr.from, r: 2 }, bonus: 10 }];
    if (sr.dir) {
      for (let k = 5; k <= reach; k += 5) options.push({ spot: { pos: add(sr.from, scale(sr.dir, k)), r: 4 }, bonus: 3 });
    }
    // A still sneaker in a bush is seen from about 2 m, by a tree from about 4.
    for (const b of w.bushesNear(sr.from, reach)) options.push({ spot: { pos: b.pos, r: 1.6 }, bonus: 5 });
    for (const t of w.treesNear(sr.from, reach)) {
      const side = t.trunkRadius + 1;
      const toward = dist(t.pos, p.pos) > 0.1 ? norm(sub(p.pos, t.pos)) : v(1, 0);
      options.push({ spot: { pos: add(t.pos, scale(toward, side)), r: side + 1.2 }, bonus: 2 });
    }
    // Some open ground in a ring, for someone standing still in the open (seen from about 6 m).
    for (let k = 0; k < 8; k++) {
      options.push({ spot: { pos: add(sr.from, scale(fromHeading((k / 8) * Math.PI * 2), reach * 0.6)), r: 4.5 }, bonus: 0 });
    }
    let best: SearchSpot | null = null;
    let bestScore = Infinity;
    for (const { spot, bonus } of options) {
      if (this.nav.isBlocked(spot.pos) || this.searched(sr, spot)) continue;
      let score = dist(p.pos, spot.pos) + 0.6 * dist(sr.from, spot.pos) - bonus * 2;
      if (sr.dir) {
        const off = sub(spot.pos, sr.from);
        if (len(off) > 1) score -= 5 * (norm(off).x * sr.dir.x + norm(off).z * sr.dir.z);
      }
      score += this.rng.range(0, 2); // not every devil searches in the same order
      if (score < bestScore) {
        bestScore = score;
        best = spot;
      }
    }
    return best;
  }

  private angel(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    // Go after the nearest armed player it can see, or one it saw not long ago.
    let best: Player | undefined;
    let bestAt: Vec2 = p.pos;
    let bestD = 90;
    let bestSeen = false;
    for (const q of sim.players) {
      if (q === p || q.ghost || (q.item !== 'sword' && q.item !== 'bow')) continue;
      const seen = sim.canSeePlayer(p, q);
      const s = this.sightings.get(q.id);
      if (!seen && (!s || sim.time - s.t > 10)) continue;
      const at = seen ? q.pos : s!.pos;
      const d = dist(p.pos, at) + (seen ? 0 : 6);
      if (d < bestD) {
        bestD = d;
        best = q;
        bestAt = at;
        bestSeen = seen;
      }
    }
    if (!best) {
      // Nobody armed: gather flowers while keeping watch.
      this.gather(input);
      return;
    }
    this.targetPlayer = best.id;
    const d = dist(p.pos, bestAt);
    if (!bestSeen && d < 2) {
      // Not here any more: forget that lead.
      this.sightings.delete(best.id);
      return;
    }
    this.moveTo(input, bestAt, d > 6 && p.stamina > 1);
    if (!bestSeen) return;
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

  /**
   * Someone unarmed who spots a devil may sneak into the nearest bush (or behind a
   * tree) away from it and keep still until it has gone. Found anyway: run.
   * Returns whether it is busy hiding or fleeing.
   */
  private takeCover(input: PlayerInput): boolean {
    const sim = this.sim;
    const p = this.player;
    if (p.item === 'shield' || p.item === 'sword' || p.item === 'bow') {
      this.hiding = null;
      return false;
    }
    const from = this.hiding ? sim.player(this.hiding.from) : this.alert;
    if (sim.time < this.fleeUntil && from && !from.ghost) {
      this.steer(input, add(p.pos, scale(norm(sub(p.pos, from.pos)), 5)), true);
      return true;
    }
    if (!from || from.ghost || (from.item !== 'sword' && from.item !== 'bow')) {
      this.hiding = null;
      return false;
    }
    if (!this.hiding) {
      const key = `${from.id}:${from.quest?.until ?? 0}`;
      if (!this.hideRolls.has(key)) {
        if (this.hideRolls.size > 50) this.hideRolls.clear();
        this.hideRolls.set(key, this.rng.next() < (this.personality.caution ?? CAUTION[this.personality.role]));
      }
      if (!this.hideRolls.get(key)) return false;
      this.hiding = { from: from.id, ...this.hidingSpot(from) };
    }
    const seen = sim.canSeePlayer(p, from);
    const s = this.sightings.get(from.id);
    const d = dist(p.pos, from.pos);
    if ((seen && d > HIDE_CLEAR) || (!seen && (!s || sim.time - s.t > HIDE_CALM_SECONDS))) {
      this.hiding = null; // it has gone
      return false;
    }
    if (seen && d < HIDE_FOUND && from.seenWithin === null) {
      // Found: run for it.
      this.hiding = null;
      this.fleeUntil = sim.time + FLEE_SECONDS;
      this.steer(input, add(p.pos, scale(norm(sub(p.pos, from.pos)), 5)), true);
      return true;
    }
    input.sneak = true;
    const h = this.hiding;
    const there = dist(p.pos, h.spot) < (h.inBush ? 0.5 : 0.8);
    if (!there) this.moveTo(input, h.spot, false);
    return true;
  }

  /** The nearest bush away from the threat; otherwise the far side of a tree; otherwise just away. */
  private hidingSpot(from: Player): { spot: Vec2; inBush: boolean } {
    const sim = this.sim;
    const p = this.player;
    const away = dist(p.pos, from.pos) > 0.1 ? norm(sub(p.pos, from.pos)) : v(1, 0);
    const toThreat = dist(p.pos, from.pos);
    let best: { spot: Vec2; inBush: boolean } | null = null;
    let bestScore = Infinity;
    for (const b of sim.world.bushesNear(p.pos, 14)) {
      if (dist(b.pos, from.pos) < toThreat - 2 || this.nav.isBlocked(b.pos)) continue;
      const score = dist(p.pos, b.pos) - 3 * dot(norm(sub(b.pos, p.pos)), away);
      if (score < bestScore) {
        bestScore = score;
        best = { spot: { ...b.pos }, inBush: true };
      }
    }
    if (best) return best;
    for (const t of sim.world.treesNear(p.pos, 10)) {
      const spot = add(t.pos, scale(norm(sub(t.pos, from.pos)), t.trunkRadius + PLAYER_RADIUS + 0.3));
      if (dist(spot, from.pos) < toThreat - 2 || this.nav.isBlocked(spot)) continue;
      const score = dist(p.pos, spot) + 3;
      if (score < bestScore) {
        bestScore = score;
        best = { spot, inBush: false };
      }
    }
    return best ?? { spot: add(p.pos, scale(away, 6)), inBush: false };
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

  /**
   * Who it can see, and what it hears: fighting, shooting, picking, trampling and
   * startled pigeons give away where someone is, even someone sneaking.
   */
  private watchPlayers() {
    const sim = this.sim;
    const p = this.player;
    const now = sim.time;
    let alert: Player | null = null;
    let alertD = HIDE_ALERT;
    for (const q of sim.players) {
      if (q === p) continue;
      if (q.ghost) {
        this.sightings.delete(q.id);
        continue;
      }
      if (!sim.canSeePlayer(p, q)) continue;
      this.sightings.set(q.id, { pos: { ...q.pos }, vel: { ...q.vel }, t: now });
      const d = dist(p.pos, q.pos);
      if ((q.item === 'sword' || q.item === 'bow') && d < alertD) {
        alertD = d;
        alert = q;
      }
    }
    this.alert = alert;
    const events = sim.events;
    let i = events.length;
    while (i > 0 && events[i - 1].seq > this.heardSeq) i--;
    for (; i < events.length; i++) {
      const e = events[i];
      this.heardSeq = e.seq;
      const range = NOISE[e.type];
      const who = e.involves[0];
      if (!range || !e.at || who === undefined || who === p.id || dist(e.at, p.pos) > range) continue;
      const prev = this.sightings.get(who);
      if (prev && prev.t >= e.t) continue;
      this.sightings.set(who, { pos: { ...e.at }, vel: v(0, 0), t: e.t });
    }
    for (const [id, s] of this.sightings) {
      if (now - s.t > MEMORY_SECONDS || !sim.player(id)) this.sightings.delete(id);
    }
  }

  private perceive() {
    const sim = this.sim;
    const p = this.player;
    this.watchPlayers();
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
      ...[...this.sim.hunts, ...this.sim.ranges].filter((h) => dist(h.arena.center, p.pos) < 6).map((h) => ({ pos: h.arena.center, r: 0.6 })),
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

const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z;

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
    this.brains.push(brain);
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
