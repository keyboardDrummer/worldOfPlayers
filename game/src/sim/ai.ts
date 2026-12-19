
import { Rng, Vec2, add, angleDiff, dist, fromHeading, heading, len, norm, scale, sub, v, wrap, wrapDelta } from './math';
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
  QuestKind,
  PlayerInput,
  SNEAK_SPEED,
  SPOT_SECONDS,
  SWORD_ARC,
  SWORD_FINISHER_RANGE,
  SWORD_RANGE,
  Sim,
  TOTEM_RANGE,
  SHOP_RANGE,
  Shop,
  Totem,
  TotemKind,
  TotemMemory,
  emptyInput,
  pigeonAt,
  SURVIVAL_CALL_RANGE,
  SURVIVAL_RANGE,
  DroppedWeapon,
} from './sim';
import { NavGrid } from './nav';
import { SENSE_COST, SeekKind, WALK_SPEED, seekCost, sightRange, sprintSpeed } from './skills';
import { COSMETICS } from './cosmetics';
import { GRAB_RANGE, WEAPONS, WEAPON_SHACK_RANGE, Weapon, shotStats, weaponClass, weaponSpec } from './weapons';
import type { RitualKind, WeaponShack } from './sim';

/** How keen each role is to call for a duel when it picks something new to do. */
const DUEL_WISH: Record<Role, number> = { fighter: 0.1, guardian: 0.04, builder: 0.02 };
/** The chance per think (5 a second) that a bot answers someone else's open call for a duel. */
const DUEL_ANSWER: Record<Role, number> = { fighter: 0.015, guardian: 0.006, builder: 0.003 };
/** The chance a bot that sees a survival being gathered goes to join it (one roll per gathering). */
const SURVIVAL_JOIN: Record<Role, number> = { guardian: 0.8, builder: 0.65, fighter: 0.45 };
/** The chance a free bot joins a gang to hunt a survival group (one roll per group). */
const GANG_WISH: Record<Role, number> = { fighter: 0.6, guardian: 0.35, builder: 0.2 };
/** Gangs recruit bots this close to where the survivors were last known to be. */
const GANG_RECRUIT_RANGE = 100;
/** A gang gathers this far from the survivors, out of their sight, until it outnumbers them. */
const GANG_RALLY_DIST = 28;
/** Members this close to the rally point count as there. */
const GANG_RALLY_NEAR = 14;
/** A gang that has waited this long attacks if it at least matches the survivors' numbers. */
const GANG_PATIENCE = 90;
/** What a gang knows about a group goes cold after this long. */
const GANG_INTEL_SECONDS = 40;
/** A survivor runs from anyone who comes this close: it gains nothing by fighting. */
const SURVIVOR_FLEE = 12;
/** Followers keep this close to their group's leader. */
const SURVIVOR_FOLLOW = 3.5;
/** After lighting up, a survival group's leader moves this far to a new hideout. */
const SURVIVOR_MOVE = 45;

/**
 * Bots band together to hunt a survival group: a gang gathers at a rally point near
 * where the survivors were last seen, and attacks once it outnumbers them (or has
 * waited long enough to at least match them). What one member sees, all know.
 */
export interface Gang {
  group: string;
  members: Set<number>;
  /** Where the survivors were last seen, by any member or when they lit up. */
  intel: { pos: Vec2; t: number } | null;
  rally: Vec2 | null;
  /** Where the survivors were when the rally point was chosen. */
  rallyFor: Vec2 | null;
  attacking: boolean;
  since: number;
}
/**
 * In a duel, a bot only counts its opponent as seen this close (bots otherwise see
 * anyone who does not sneak): further away it needs the compass ritual, like a human.
 */
const DUEL_SIGHT = 60;
/** A bot goes looking where it last saw or sensed its opponent, for this long. */
const DUEL_TRAIL_SECONDS = 25;
/** An angel with no devil in sight performs the devil finding ritual at most this often (seconds). */
const DEVIL_RITUAL_EVERY = 20;
/** How keen an armed bot is to buy a better weapon at a shack, rolled once per life (an unarmed bot always is, once it can pay). */
const ARM_WISH: Record<Role, number> = { fighter: 0.6, guardian: 0.45, builder: 0.15 };
/** What each role likes to buy. */
const ARM_LIKES: Record<Role, Weapon[]> = {
  fighter: ['spear', 'axe', 'longbow', 'crossbow'],
  guardian: ['shield', 'shield', 'spear', 'longbow'],
  builder: ['shield', 'crossbow'],
};
/** It buys only with this many times the price in coins (it keeps some for clothes), unless disarmed. */
const ARM_RESERVE = 3;
/** It walks at most this far to a shack for a better weapon, and gives up after ARM_PATIENCE seconds. */
const ARM_DETOUR = 60;
const ARM_PATIENCE = 25;
/** An unarmed bot goes for a dropped weapon at most this far away. */
const DROP_SIGHT = 30;

/** How keen a ghost bot is to take revenge on its killer, rolled once per death. */
const REVENGE_WISH: Record<Role, number> = { fighter: 0.9, guardian: 0.6, builder: 0.4 };

/** A ghost bot visits a shop when it is roughly on the way to a revival totem: at most this many meters out of its way. */
const SHOP_DETOUR = 30;
/** And gives up on shopping after this long. */
const SHOP_PATIENCE = 20;

/**
 * AI players.
 *
 * Bots play by the same rules as the human: they only know about flowers they
 * can see (Sight) or sense (Sixth sense), only know the totems they found
 * themselves (seen, or sensed with the finding spell), they move with the same speeds and
 * stamina, and they act only through the same PlayerInput a keyboard produces.
 */
/**
 * What a bot likes best. It still goes for whatever earns Prestige closest by,
 * but its favourite counts as this much closer: a fighter walks a bit further
 * for a devil totem, yet skips one that is really far away.
 */
export type Role = 'builder' | 'fighter' | 'guardian';

export const ROLE_PREFERENCE: Record<Role, { hunt: number; shoot: number; ball: number; devil: number; angel: number; survival: number }> = {
  // Devil quests pay well, so everyone likes them a bit; fighters love them.
  // A pigeon shoot is about aim, which fighters like a little more than flowers.
  // Keep-up is team play: guardians like it most, fighters least.
  // A survival is long and safest in numbers: guardians like it most.
  builder: { hunt: 1.4, shoot: 1.1, ball: 0.9, devil: 1.3, angel: 0.9, survival: 0.8 },
  fighter: { hunt: 1, shoot: 1.3, ball: 0.5, devil: 2.6, angel: 0.8, survival: 0.6 },
  guardian: { hunt: 1, shoot: 1.1, ball: 1.1, devil: 1.1, angel: 1.8, survival: 1.2 },
};

export interface Personality {
  role: Role;
  /** Sprints even close to flowers, so it tramples some. */
  careless?: boolean;
  /** 0..1: how quick its reactions are (keep-up jumps). */
  reflex?: number;
  /** 0..1: chance to sneak into hiding when it spots a devil. Defaults by role. */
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
  /** Points the devil walked through: open ground close to them has been looked at. */
  looked: Vec2[];
  /** Hiding places the devil stood and stared at. */
  checked: Vec2[];
  spot: SearchSpot | null;
  /** Since when the devil has been staring at the current spot. */
  staring: number | null;
}

interface SearchSpot {
  pos: Vec2;
  /** Seen to be empty once the devil comes this close. */
  r: number;
  /**
   * A hiding place: walking by is not enough, since a hidden sneaker is spotted only by
   * looking right at them for a while. The devil stops there and stares.
   */
  stare?: boolean;
}

/** A trail goes cold: a bot forgets someone it has not seen or heard for this long. */
const MEMORY_SECONDS = 25;
/** How far off a bot hears what someone does. */
const NOISE: Partial<Record<EventType, number>> = {
  swing: 25,
  shoot: 20,
  draw: 12,
  sling: 15,
  pick: 8,
  trample: 12,
  flush: 25,
};
/** A devil stares at a hiding place from this close. */
const STARE_FROM = 8;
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

type Mode = 'claim' | 'hunt' | 'totem' | 'devil' | 'angel' | 'ghost' | 'range' | 'shoot' | 'ball' | 'hide' | 'survive' | 'gang' | 'arm';

const CELL = 6;
const THINK_INTERVAL = 0.2;
/** How often a bot reconsiders where to go. */
/** A bot keeps its goal until it is gone or done; this is only a safety net against getting stuck on one. */
const GOAL_MAX_HOLD = 60;
/** How much a bot's taste varies from one choice to the next (costs are scaled by e^±this). */
const GOAL_WHIM = 0.6;

/**
 * What a bot is out to do: its quest, otherwise its duel. A duel runs next to any quest for
 * players, but a bot keeps it simple: in a duel it takes on nothing else.
 */
function questOf(p: Player): QuestKind | 'duel' | undefined {
  return p.quest?.kind ?? (p.duel ? 'duel' : undefined);
}

/** Whether a bot has a quest or a duel on its hands. */
function busy(p: Player): boolean {
  return !!p.quest || !!p.duel;
}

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
  /** Totems this bot found: seen, or reached with the finding spell. */
  readonly totems = new TotemMemory();
  /** The revival totem a ghost is walking to. */
  reviveTarget: number | null = null;
  /** Where that totem was when the ghost set off for it, to tell whether it ran out meanwhile. */
  private headedTo: { id: number; pos: Vec2 } | null = null;
  /** Totems this ghost walked to that were used up (or gone) before it got there. */
  private wastedTrips = 0;
  private wasGhost = false;
  /** Told when this bot comes back to life: how many revival totems it walked to, the last one included (set by the director). */
  onRevived: (trips: number) => void = () => {};
  /** Whether this ghost has been shopping already (or decided not to), until it is alive again. */
  private shopped = false;
  private shopTarget: { shop: Shop; item: string; until: number } | null = null;
  /** Whether it wants a weapon from a shack: one roll per life and per weapon carried. */
  private armRoll: { key: string; wants: boolean } | null = null;
  /** A weapon on the ground it goes to pick up, and those it gave up on. */
  private dropTarget: DroppedWeapon | null = null;
  private readonly skipDrops = new Set<number>();
  private armTarget: { shack: WeaponShack; item: Weapon; until: number } | null = null;
  /** A finding spell to cast this tick. */
  private castSeek: SeekKind | null = null;
  /** Where a ghost that knows no revival totem roams meanwhile. */
  private roam: Vec2 | null = null;
  /** How many others are at or headed for a place (set by the director). */
  crowd: (key: string, self: BotBrain) => number = () => 0;
  /** Whether someone plays keep-up at a field: a human there, or a bot that has it as its goal (set by the director). */
  playsAt: (q: Player, f: BallField) => boolean = (q, f) => dist(q.pos, f.arena.center) <= f.arena.radius + 4;
  /** A ritual to start this tick (it then keeps still until the ritual is done). */
  private ritualWanted: RitualKind | null = null;
  /** When it last performed the devil finding ritual (an angel with no devil in sight does, now and then). */
  private devilRitualAt = -Infinity;
  /** Where it last saw or sensed its duel opponent or its killer. */
  private foeTrail: { pos: Vec2; t: number } | null = null;
  /** Whether this ghost wants revenge on its killer: one roll per death (keyed by the death count). */
  private revengeRoll: { deaths: number; wants: boolean } | null = null;
  /** Who it is after during a quest. */
  targetPlayer: number | null = null;
  /** The gang it hunts a survival group with (set by the director). */
  gang: Gang | null = null;
  /** A survival group's leader: where it lies low until the next time it lights up, and for which reveal. */
  private hideout: { spot: Vec2; inBush: boolean; reveal: number } | null = null;
  /** One roll per survival, for a leader: lie low between reveals (or gather flowers). */
  private lieLow = new Map<string, boolean>();
  /** One roll per gathering seen: whether to join it. */
  private joinRolls = new Map<string, boolean>();
  /** Where it last saw or heard each other player (forgotten when the trail goes cold). */
  readonly sightings = new Map<number, Sighting>();
  private heardSeq = 0;
  /** A devil's search for someone it lost sight of. */
  search: Search | null = null;
  /** The nearest threat it can see (a devil, or someone out for revenge on it), refreshed when it thinks. */
  private alert: Player | null = null;
  /** Hiding from a threat: from whom, and the spot it sneaks to. */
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
  /** How long it has been alone at a keep-up field with nobody to pass to. */
  private lonely = 0;
  private gameId = -1;
  private thinkTimer = 0;
  private stuckTimer = 0;
  private lastPos: Vec2;
  private detour: { pos: Vec2; until: number } | null = null;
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
      this.maybeAnswerDuel();
      this.maybeJoinSurvival();
      this.retarget = true;
    }
    this.goalTimer -= dt;

    if (this.ritualWanted || p.ritual) {
      // Keep still for the ritual; if danger shows up meanwhile, give it up and carry on.
      if (!this.alert) {
        if (this.ritualWanted && this.sim.canRitual(p, this.ritualWanted)) input.ritual = this.ritualWanted;
        this.ritualWanted = null;
        if (input.ritual || p.ritual) {
          p.input = input;
          return;
        }
      }
      this.ritualWanted = null;
    }
    this.mode = this.chooseMode();
    const fights = this.mode === 'ghost' || this.mode === 'devil' || this.mode === 'angel' || this.mode === 'survive' || this.mode === 'gang';
    if (!fights && this.takeCover(input)) this.mode = 'hide';
    switch (this.mode) {
      case 'hide':
        break;
      case 'ghost':
        this.revive(input);
        break;
      case 'arm':
        this.goArm(input);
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
      case 'survive':
        this.survive(input);
        break;
      case 'gang':
        this.huntSurvivors(input);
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
    if (this.castSeek) {
      input.seek = this.castSeek;
      this.castSeek = null;
    }
    p.input = input;
  }

  private chooseMode(): Mode {
    const p = this.player;
    if (this.wasGhost !== p.ghost) {
      // (Coming back for revenge at a judge totem is no revival totem trip.)
      if (this.wasGhost && p.quest?.kind !== 'revenge') this.onRevived(1 + this.wastedTrips);
      this.wasGhost = p.ghost;
      this.wastedTrips = 0;
      this.headedTo = null;
    }
    if (!p.ghost) {
      this.shopped = false;
      this.shopTarget = null;
    }
    if (p.ghost) {
      this.goal = null; // after reviving, choose afresh from where the revival happened
      return 'ghost';
    }
    // A bot that lost its weapon to a shield, or fancies a better one, walks to a weapon shack.
    if (this.wantsWeapon()) return 'arm';
    // The quest says what to do with the weapon (an unarmed bot on a quest re-arms above, if it can pay).
    const q = questOf(p);
    if (q === 'survival') return 'survive';
    if (this.gang && (!q || q === 'devil')) return 'gang';
    if (q === 'devil' || q === 'duel' || q === 'revenge') return 'devil';
    if (q === 'angel') return 'angel';
    if (p.item === 'catapult') return 'shoot';
    if (this.goalTimer <= 0 || !this.goalValid()) {
      this.goalTimer = GOAL_MAX_HOLD;
      this.goal = this.chooseGoal(true);
      if (this.wantsDuel(DUEL_WISH[this.personality.role])) this.ritualWanted = 'duel';
      const want = this.wantSeek();
      if (want) {
        // Choose again once the spell shows the way.
        this.castSeek = want;
        this.goalTimer = 0.3;
      }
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
    if (g.kind === 'totem') return !busy(this.player) && this.totemPos(g.totem) !== undefined;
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
    if (withShoots && !busy(p)) {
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
    if (withTotems && !busy(p)) {
      const devils = this.devilsAbout();
      for (const t of sim.totems) {
        if (t.kind === 'revive' || t.kind === 'judge') continue;
        const at = this.totemPos(t);
        if (!at) continue;
        let k = pref[t.kind];
        // Empty-handed is fine: the devil totem gives a weapon, the angel totem a shield. A devil needs more than a shield.
        if (t.kind === 'devil' && p.carried === 'shield') continue;
        if (t.kind === 'angel' && !devils) k *= 0.6; // no devils to hunt yet
        let cost = (dist(p.pos, at) + 5) / k;
        if (t.kind === 'survival') {
          // A survival is better in company: a gathering under way, or others on the way, make it more attractive.
          if (t.gatherUntil !== undefined) {
            if (!this.canMakeGathering(t)) continue;
            cost *= 0.4;
          }
          cost /= 1 + 0.3 * this.crowd(`t${t.id}`, this);
        } else {
          // Only one player gets a totem's quest: others racing for it make it a long shot.
          cost *= 1 + this.crowd(`t${t.id}`, this);
        }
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

  /**
   * Where the bot believes a totem is: where its finding spell points, or where it
   * last saw it. Undefined if it does not know (anymore).
   */
  private totemPos(t: Totem): Vec2 | undefined {
    const sought = this.sim.seekTarget(this.player);
    if (sought === t && t.readyAt <= this.sim.time) return t.pos;
    return this.totems.known.get(t.id)?.pos;
  }

  private knowsTotem(kind: TotemKind) {
    for (const k of this.totems.known.values()) if (k.kind === kind) return true;
    return false;
  }

  /**
   * Cast the finding spell when the bot knows no totem it would like: a fighter looks
   * for a devil, a guardian for an angel (once there are devils), a builder now and then
   * for any. Not during a hunt: the Sixth sense is for flowers there.
   */
  private wantSeek(): SeekKind | null {
    const sim = this.sim;
    const p = this.player;
    if (busy(p) || p.item === 'catapult' || p.seek || sim.isHunting(p)) return null;
    const role = this.personality.role;
    let want: SeekKind = role === 'fighter' ? 'devil' : role === 'guardian' && this.devilsAbout() ? 'angel' : 'any';
    if (want === 'any' ? this.knowsTotem('devil') || this.knowsTotem('angel') : this.knowsTotem(want)) return null;
    if (role === 'builder' && this.rng.next() < 0.5) return null;
    if (p.senseEnergy < seekCost(want)) want = 'any';
    return p.senseEnergy >= seekCost(want) ? want : null;
  }

  /** Whether anyone else is on a devil's quest right now. */
  private devilsAbout(): boolean {
    return this.sim.players.some((q) => q !== this.player && !q.ghost && q.quest?.kind === 'devil');
  }

  /** Whether q is out to kill this bot: a devil, or someone on a revenge against it. */
  private threat(q: Player): boolean {
    if (q.ghost || !q.quest) return false;
    return q.quest.kind === 'devil' || (q.quest.kind === 'revenge' && q.quest.foe === this.player.id);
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
      if (!target.leaving && dist(p.pos, goal) < 1.5 && dist(p.pos, target.to.pos) > SHOOT_NEAR) {
        // There before the bird: creep toward its tree (creeping does not flush it) until it lands.
        input.sneak = true;
        this.steer(input, target.to.pos, false);
      } else this.moveTo(input, goal, false);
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
    const at = this.totemPos(t) ?? t.pos;
    const d = dist(this.player.pos, at);
    if (t.gatherUntil !== undefined) {
      // A survival is being gathered: get well inside the ring and wait for it to start.
      if (d > SURVIVAL_RANGE - 2) this.moveTo(input, at, d > 10 && this.player.stamina > 1);
      return;
    }
    this.moveTo(input, at, d > 15 && this.player.stamina > 2);
    if (d < TOTEM_RANGE - 0.3) input.interact = true;
  }

  private revive(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    if (this.goShopping(input)) return;
    if (this.takeRevenge(input)) return;
    // Follow the Sixth sense if it shows the way. Otherwise pick a revival totem it knows of,
    // the nearer the likelier, and keep going there until it is not there.
    const sought = sim.seekTarget(p);
    let t = (sought?.kind === 'revive' ? sought : undefined) ?? (this.reviveTarget !== null ? sim.totems.find((x) => x.id === this.reviveTarget) : undefined);
    let at = t && this.totemPos(t);
    if (!t || !at) {
      t = this.pickReviveTotem();
      at = t && this.totemPos(t);
    }
    this.reviveTarget = t && at ? t.id : null;
    this.noteHeading(t && at ? { id: t.id, pos: at } : null);
    // Knows none, or only far away ones: sense the way (Q).
    if (!p.seek && p.senseEnergy >= SENSE_COST.revive && (!at || dist(p.pos, at) > 40)) input.sense = true;
    if (!t || !at) {
      // Roam meanwhile.
      if (!this.roam || dist(p.pos, this.roam) < 4) this.roam = sim.world.findLand(this.rng, p.pos, 30, 60);
      this.moveTo(input, this.roam, false);
      return;
    }
    this.roam = null;
    const d = dist(p.pos, at);
    if (d > TOTEM_RANGE - 0.5) this.moveTo(input, at, false);
    else input.interact = true;
  }

  /**
   * A ghost that was killed may go to a judge totem instead, to come back with a
   * revenge on its killer: to one it knows, or one its Sixth sense finds. Returns
   * whether it is on its way there.
   */
  private takeRevenge(input: PlayerInput): boolean {
    const sim = this.sim;
    const p = this.player;
    if (!sim.canTakeRevenge(p)) return false;
    if (this.revengeRoll?.deaths !== p.stats.deaths) {
      this.revengeRoll = { deaths: p.stats.deaths, wants: this.rng.next() < REVENGE_WISH[this.personality.role] };
    }
    if (!this.revengeRoll.wants) return false;
    const sought = sim.seekTarget(p);
    let t = sought?.kind === 'judge' ? sought : undefined;
    if (!t) {
      let bestD = Infinity;
      for (const [id, k] of this.totems.known) {
        const x = sim.totems.find((o) => o.id === id);
        if (k.kind !== 'judge' || !x || x.readyAt > sim.time) continue;
        const d = dist(p.pos, k.pos);
        if (d < bestD) {
          bestD = d;
          t = x;
        }
      }
    }
    if (t) {
      const at = this.totemPos(t) ?? t.pos;
      // Only a far one known: sense the way, there may be one nearer (as on the way back to life).
      if (!p.seek && dist(p.pos, at) > 40 && p.senseEnergy >= seekCost('judge')) this.castSeek = 'judge';
      if (dist(p.pos, at) > TOTEM_RANGE - 0.5) this.moveTo(input, at, false);
      else input.interact = true;
      return true;
    }
    // Knows none: sense the way to one, once. If none is out, come back at a revival totem.
    if (p.seek?.kind === 'judge') return false;
    if (!p.seek && p.senseEnergy >= seekCost('judge')) {
      this.castSeek = 'judge';
      return true;
    }
    return false;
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
      const revive = [...this.totems.known.values()].filter((t) => t.kind === 'revive');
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

  private armKey() {
    return `${this.player.stats.deaths}/${this.player.carried}`;
  }

  /**
   * Whether to go to a weapon shack now. An unarmed bot (everyone starts so) goes to buy anything it can pay for;
   * otherwise, once per life, a bot with no quest and coins to spare may go for a weapon it likes
   * if a shack is not far.
   */
  private wantsWeapon(): boolean {
    const sim = this.sim;
    const p = this.player;
    this.dropTarget = null;
    if (p.ghost || p.item === 'catapult' || p.duel) {
      this.armTarget = null;
      return false;
    }
    // Unarmed (everyone starts so), or on a quest to kill with only a shield, which cannot: it needs a weapon.
    // (An angel's shield will do: disarming a devil pays as much as killing one.)
    const killing = p.quest?.kind === 'devil' || p.quest?.kind === 'revenge';
    const disarmed = p.carried === null || (p.carried === 'shield' && killing);
    // A weapon lying close by is free: better than any shack.
    if (disarmed && (this.dropTarget = this.nearbyDrop(killing))) return true;
    const t = this.armTarget;
    if (t) {
      if (p.carried === t.item || sim.time > t.until || p.coins < weaponSpec(t.item)!.price) {
        this.armTarget = null;
        this.armRoll = { key: this.armKey(), wants: false };
        return false;
      }
      return true;
    }
    if (!disarmed && p.quest) return false;
    // On its way to join a survival gathering: join first (the group needs it there in time), buy later.
    if (!busy(p) && this.goal?.kind === 'totem' && this.goal.totem.kind === 'survival') return false;
    const key = this.armKey();
    if (this.armRoll?.key !== key) this.armRoll = { key, wants: disarmed || this.rng.next() < ARM_WISH[this.personality.role] };
    if (!this.armRoll.wants && !disarmed) return false;
    const shack = sim.shacks.reduce<WeaponShack | undefined>((a, s) => (!a || dist(p.pos, s.pos) < dist(p.pos, a.pos) ? s : a), undefined);
    if (!shack) return false;
    // Armed, it detours only a little for a better weapon. Unarmed with nothing to kill for, it goes a bit
    // further, and otherwise keeps playing until a shack is nearer. With a quest to kill for, it goes however far.
    const reach = !disarmed ? ARM_DETOUR : killing ? Infinity : ARM_DETOUR * 2;
    if (dist(p.pos, shack.pos) > reach) return false;
    const useful = (w: Weapon) => w !== p.carried && !(killing && w === 'shield');
    const likes = ARM_LIKES[this.personality.role].filter((w) => useful(w) && weaponSpec(w)!.price * (disarmed ? 1 : ARM_RESERVE) <= p.coins);
    // Disarmed and none it likes within reach: the cheapest it can pay for.
    const cheapest = disarmed ? WEAPONS.filter((w) => useful(w.id) && w.price <= p.coins).sort((a, b) => a.price - b.price)[0]?.id : undefined;
    const item = likes.length ? this.rng.pick(likes) : cheapest;
    if (!item) {
      // Unarmed, it keeps checking: it goes as soon as it has the coins. Otherwise not again this life.
      if (!disarmed) this.armRoll.wants = false;
      return false;
    }
    this.armTarget = { shack, item, until: sim.time + ARM_PATIENCE + dist(p.pos, shack.pos) / WALK_SPEED };
    return true;
  }

  /** The nearest weapon on the ground it can use and reach before it is gone. */
  private nearbyDrop(killing: boolean): DroppedWeapon | null {
    const sim = this.sim;
    const p = this.player;
    let best: DroppedWeapon | null = null;
    let bestD = DROP_SIGHT;
    for (const d of sim.dropped) {
      const gap = dist(p.pos, d.pos);
      if (gap > bestD || this.skipDrops.has(d.id) || (killing && d.weapon === 'shield')) continue;
      if (d.until - sim.time < gap / WALK_SPEED) continue;
      best = d;
      bestD = gap;
    }
    return best;
  }

  /** Walk to a dropped weapon and pick it up, or to the weapon shack and buy one. */
  private goArm(input: PlayerInput) {
    const p = this.player;
    const drop = this.dropTarget;
    if (drop) {
      const gap = dist(p.pos, drop.pos);
      if (gap > GRAB_RANGE - 0.8) this.moveTo(input, drop.pos, gap > 10 && p.stamina > 1);
      else if (this.sim.grabbable(p)) input.interact = true;
      // E does something else here (a totem, a flower): leave it.
      else if (!p.action && !p.ritual) this.skipDrops.add(drop.id);
      return;
    }
    const { shack, item } = this.armTarget!;
    const d = dist(p.pos, shack.pos);
    if (d > WEAPON_SHACK_RANGE - 0.8) this.moveTo(input, shack.pos, p.carried === null && d > 10 && p.stamina > 1);
    else input.arm = item;
  }

  /** A ghost changed where it is going: was the totem it walked to still there? */
  private noteHeading(next: { id: number; pos: Vec2 } | null) {
    const h = this.headedTo;
    if (h && next && h.id === next.id && dist(h.pos, next.pos) < 0.5) return;
    if (h) {
      const t = this.sim.totems.find((x) => x.id === h.id);
      if (!t || t.readyAt > this.sim.time || dist(t.pos, h.pos) > 0.5) this.wastedTrips++;
    }
    this.headedTo = next && { id: next.id, pos: { ...next.pos } };
  }

  /** A random revival totem it knows of, weighted by 1 / distance² (and less if other ghosts already head there). */
  private pickReviveTotem(): Totem | undefined {
    const sim = this.sim;
    const p = this.player;
    const options = sim.totems.filter((t) => t.kind === 'revive' && this.totemPos(t));
    if (options.length === 0) return undefined;
    const weights = options.map((t) => {
      const d = Math.max(10, dist(p.pos, this.totemPos(t)!));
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
      if (q.quest?.kind === 'angel') score += 15; // an angel is out for devils: it fights back
      if (sim.isPrey(p, q)) score -= 30; // a survivor pays a big bounty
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

  // ---- survival ------------------------------------------------------------------

  /** Whether the bot can get inside a gathering's ring before the survival starts. */
  private canMakeGathering(t: Totem): boolean {
    const p = this.player;
    const d = Math.max(0, dist(p.pos, t.pos) - (SURVIVAL_RANGE - 2));
    return d < (t.gatherUntil! - this.sim.time - 0.5) * sprintSpeed(p.skills) * 0.85;
  }

  /** A bot that sees a survival being gathered may go and join it. */
  private maybeJoinSurvival() {
    const p = this.player;
    if (p.ghost || busy(p) || p.ritual || this.gang || p.item === 'catapult') return;
    if (this.goal?.kind === 'totem' && this.goal.totem.gatherUntil !== undefined) return;
    for (const t of this.sim.totems) {
      // The call is heard some way off, and the gathering is seen from further than a totem.
      const noticed = this.sim.canSeeTotem(p, t) || dist(p.pos, t.pos) <= SURVIVAL_CALL_RANGE;
      if (t.gatherUntil === undefined || !noticed || !this.canMakeGathering(t)) continue;
      const key = `${t.id}@${t.gatherUntil}`;
      if (!this.joinRolls.has(key)) {
        if (this.joinRolls.size > 50) this.joinRolls.clear();
        // Mid-hunt, it is less tempting.
        const k = this.sim.isHunting(p) ? 0.4 : 1;
        this.joinRolls.set(key, this.rng.next() < SURVIVAL_JOIN[this.personality.role] * k);
      }
      if (!this.joinRolls.get(key)) continue;
      this.goal = { kind: 'totem', totem: t };
      this.goalTimer = GOAL_MAX_HOLD;
      return;
    }
  }

  /**
   * On a survival: stick together and stay alive. The group follows one leader (a human
   * member if there is one) who gathers flowers. A survivor gains nothing by killing,
   * so it does not fight: it runs from anyone who comes close, and when a bigger band
   * of hunters shows up, the leader runs from it.
   */
  private survive(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    const group = sim.survivalGroup(p);
    // Run from the nearest hunter who comes close.
    let near: Player | undefined;
    let nearD = SURVIVOR_FLEE;
    let hunters = 0;
    let away = v(0, 0);
    for (const q of sim.players) {
      if (q === p || q.ghost || group.includes(q) || !sim.canSeePlayer(p, q)) continue;
      const d = dist(p.pos, q.pos);
      if (d < 30) {
        hunters++;
        away = add(away, scale(norm(sub(p.pos, q.pos)), 1 / Math.max(d, 1)));
      }
      if (d < nearD) {
        nearD = d;
        near = q;
      }
    }
    // Out of the way of a friend's swing, and of a friend's arrows on their way.
    for (const m of group) {
      if (m === p || m.action?.kind !== 'swing') continue;
      const rel = sub(p.pos, m.pos);
      if (len(rel) < SWORD_FINISHER_RANGE + 1 && Math.abs(angleDiff(heading(rel), m.facing)) < SWORD_ARC + 0.3) {
        this.steer(input, add(p.pos, scale(norm(rel), 3)), false);
        return;
      }
    }
    for (const ar of sim.arrows) {
      if (ar.owner === p.id || !group.some((m) => m.id === ar.owner)) continue;
      const rel = sub(p.pos, ar.pos);
      const along = rel.x * ar.dir.x + rel.z * ar.dir.z;
      const lateral = rel.x * ar.dir.z - rel.z * ar.dir.x;
      if (along > 0 && along < 12 && Math.abs(lateral) < 1.3) {
        input.move = scale(v(ar.dir.z, -ar.dir.x), lateral >= 0 ? 1 : -1);
        return;
      }
    }
    // Out of the way of a friend drawing a bow.
    for (const m of group) {
      if (m === p || m.action?.kind !== 'draw') continue;
      const rel = sub(p.pos, m.pos);
      const along = rel.x * Math.sin(m.facing) + rel.z * Math.cos(m.facing);
      const lateral = rel.x * Math.cos(m.facing) - rel.z * Math.sin(m.facing);
      if (along > 0 && along < 35 && Math.abs(lateral) < 2) {
        const side = lateral >= 0 ? 1 : -1;
        input.move = scale(v(Math.cos(m.facing), -Math.sin(m.facing)), side);
        return;
      }
    }
    if (near) {
      this.targetPlayer = null;
      this.steer(input, add(p.pos, scale(norm(sub(p.pos, near.pos)), 6)), p.stamina > 0.5);
      return;
    }
    const leader = group.find((q) => q.isHuman) ?? group[0] ?? p;
    if (leader === p) {
      if (hunters > group.length) {
        // Outnumbered: get away from them, with the group in tow.
        this.hideout = null;
        this.steer(input, add(p.pos, scale(norm(away), 8)), p.stamina > 1.5);
        return;
      }
      const q = p.quest!;
      if (!this.lieLow.has(q.group!)) {
        if (this.lieLow.size > 20) this.lieLow.clear();
        this.lieLow.set(q.group!, this.rng.next() < (this.personality.caution ?? CAUTION[this.personality.role]));
      }
      if (!this.lieLow.get(q.group!)) {
        this.gather(input);
        return;
      }
      // Everyone saw where we lit up: move well away from it, then lie low until the next time.
      const reveal = q.revealAt ?? 0;
      if (!this.hideout || this.hideout.reveal !== reveal) {
        const dir = fromHeading(this.rng.range(0, Math.PI * 2));
        const far = sim.world.findLand(this.rng, wrap(add(p.pos, scale(dir, SURVIVOR_MOVE))), 0, 6);
        const bush = sim.world.bushesNear(far, 12).find((b) => !this.nav.isBlocked(b.pos));
        this.hideout = bush ? { spot: { ...bush.pos }, inBush: true, reveal } : { spot: far, inBush: false, reveal };
      }
      const d = dist(p.pos, this.hideout.spot);
      if (d > 1) {
        this.moveTo(input, this.hideout.spot, d > 8 && p.stamina > 1.5);
        if (d < 10) input.sneak = true;
      } else input.sneak = true;
      return;
    }
    const d = dist(p.pos, leader.pos);
    // The leader is in a flower hunt: pick there too, never far from them.
    const spot = sim.huntOf(leader);
    if (spot?.game && !leader.sneaking && d < 15) {
      this.setSpot(spot);
      this.hunt(input);
      return;
    }
    if (d > SURVIVOR_FOLLOW) this.moveTo(input, leader.pos, d > 10 && p.stamina > 1);
    else if (input.move.x === 0 && input.move.z === 0) input.face = leader.facing;
    // Lie low with the leader.
    if (leader.sneaking && d < SURVIVOR_FOLLOW * 3) input.sneak = true;
  }

  /**
   * In a gang against a survival group: wait at the rally point until the gang is big
   * enough, then attack together. Survivors who come close are fought anyway.
   */
  private huntSurvivors(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    const g = this.gang!;
    const prey = sim.survivors(g.group);
    let target: Player | undefined;
    let targetD = Infinity;
    for (const q of prey) {
      if (!sim.canSeePlayer(p, q) && !sim.isRevealed(q)) continue;
      const d = dist(p.pos, q.pos);
      if (d < targetD) {
        targetD = d;
        target = q;
      }
    }
    if (target && (g.attacking || targetD < 10)) {
      this.targetPlayer = target.id;
      if (sim.canSeePlayer(p, target)) this.engage(input, target);
      else this.moveTo(input, target.pos, targetD > 8 && p.stamina > 1);
      return;
    }
    if (g.attacking && g.intel) {
      const d = dist(p.pos, g.intel.pos);
      if (d > 4) {
        this.moveTo(input, g.intel.pos, d > 12 && p.stamina > 1);
        return;
      }
      // Nobody where they were: look around the hiding places near it.
      const lost = prey.find((q) => this.sightings.has(q.id));
      if (lost) this.searchFor(input, lost.id);
      else this.gather(input);
      return;
    }
    if (g.rally) {
      const d = dist(p.pos, g.rally);
      if (d > 3) this.moveTo(input, g.rally, d > 20 && p.stamina > 2);
      else input.sneak = true; // keep out of sight while the gang gathers
      return;
    }
    this.gather(input);
  }

  /** Whether to call for a duel now, with this chance: only when free, and not mid-hunt. */
  private wantsDuel(chance: number): boolean {
    const p = this.player;
    if (p.ghost || busy(p) || p.duelSeek || p.ritual || this.ritualWanted || this.sim.isHunting(p)) return false;
    return this.rng.next() < chance;
  }

  /** Someone calls for a duel that anyone may answer: now and then, a bot answers. */
  private maybeAnswerDuel() {
    const p = this.player;
    if (!this.sim.players.some((q) => q !== p && q.duelSeek && !q.duelSeek.friendsOnly)) return;
    if (this.wantsDuel(DUEL_ANSWER[this.personality.role])) this.ritualWanted = 'duel';
  }

  /**
   * A duel or a revenge: only the foe counts. Fight them when in sight; otherwise go
   * where they were last seen or sensed, and when that trail is cold, sense them again:
   * the compass ritual in a duel, Sixth sense in a revenge.
   */
  private pursue(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    const revenge = p.quest?.kind === 'revenge';
    const foe = revenge ? sim.revengeFoe(p) : sim.duelFoe(p);
    if (!foe) return;
    const inSight = !foe.ghost && sim.canSeePlayer(p, foe) && dist(p.pos, foe.pos) <= DUEL_SIGHT;
    if (inSight || sim.foeCompasses(p).some((c) => c.foe === foe)) this.foeTrail = { pos: { ...foe.pos }, t: sim.time };
    if (inSight) {
      this.targetPlayer = foe.id;
      this.engage(input, foe);
      return;
    }
    const trail = this.foeTrail;
    if (trail && sim.time - trail.t < DUEL_TRAIL_SECONDS && dist(p.pos, trail.pos) > 6) {
      const d = dist(p.pos, trail.pos);
      this.moveTo(input, trail.pos, d > 25 && p.stamina > 1.5);
      return;
    }
    this.foeTrail = null;
    // Lost them: sense them again, or gather flowers until the Sixth sense allows it.
    if (revenge && !foe.ghost && p.senseEnergy >= SENSE_COST.revenge) input.sense = true;
    else if (!revenge && sim.canRitual(p, 'compass')) this.ritualWanted = 'compass';
    else this.gather(input);
  }

  private devil(input: PlayerInput) {
    const p = this.player;
    if (questOf(p) === 'duel' || p.quest?.kind === 'revenge') {
      this.pursue(input);
      return;
    }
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
    this.engage(input, q);
  }

  /**
   * Whether a fellow survivor or gang member would be hit by attacking q: within a
   * sword's reach and arc, or close to the arrow's line before q. Bots hold back then.
   */
  private mateInTheWay(q: Player): boolean {
    const sim = this.sim;
    const p = this.player;
    const mates = p.quest?.kind === 'survival' ? sim.survivalGroup(p) : this.gang ? [...this.gang.members].map((id) => sim.player(id)) : [];
    if (!mates.length) return false;
    const toQ = heading(sub(q.pos, p.pos));
    const dq = dist(p.pos, q.pos);
    for (const m of mates) {
      if (!m || m === p || m === q || m.ghost) continue;
      const rel = sub(m.pos, p.pos);
      const d = len(rel);
      const cls = weaponClass(p.item);
      if (cls === 'shield') continue; // a shield does not hurt
      if (cls === 'blade') {
        const strike = weaponSpec(p.item)?.strike;
        const reach = strike?.range ?? SWORD_FINISHER_RANGE;
        if (d <= reach + 0.5 && Math.abs(angleDiff(heading(rel), toQ)) <= (strike?.arc ?? SWORD_ARC) + 0.2) return true;
      } else {
        const along = (rel.x * Math.sin(toQ) + rel.z * Math.cos(toQ));
        const lateral = Math.abs(rel.x * Math.cos(toQ) - rel.z * Math.sin(toQ));
        if (along > 0 && along < dq + 1 && lateral < 1.6) return true;
      }
    }
    return false;
  }

  /**
   * Fight a player in sight: with a blade up close, with a bow from a distance, or with a
   * shield held up and pushed into them to take their weapon. Unarmed, or with nothing to gain by a kill, it backs off.
   */
  private engage(input: PlayerInput, q: Player) {
    const sim = this.sim;
    const p = this.player;
    const d = dist(p.pos, q.pos);
    const toQ = heading(sub(q.pos, p.pos));
    const cls = weaponClass(p.item);
    // A kill that pays nothing is not worth trying: keep away instead.
    if (!cls || !sim.killPays(p, q)) {
      this.steer(input, add(p.pos, scale(norm(sub(p.pos, q.pos)), 4)), d < 12 && p.stamina > 0.5);
      return;
    }
    if (cls === 'shield') {
      // Nothing left to take: keep watch from close by.
      if (!q.item || q.item === 'catapult') {
        if (d > 3) this.moveTo(input, q.pos, false);
        return;
      }
      if (d > 0.9) this.moveTo(input, q.pos, d > 6 && p.stamina > 0.5);
      if (d < 4) {
        // Up close the shield goes up and stays up, facing them, while it walks in.
        if (!sim.isBlocking(p) && sim.time >= p.readyAt) input.use = true;
        input.hold = true;
        input.aim = toQ;
        input.face = toQ;
      }
      return;
    }
    if (cls === 'blade') {
      const reach = weaponSpec(p.item)?.strike?.range ?? SWORD_RANGE;
      const inside = weaponSpec(p.item)?.strike?.minRange ?? 0;
      // Too close for a spear's point: step back first.
      if (d < inside + 0.3) {
        this.steer(input, add(p.pos, scale(norm(sub(p.pos, q.pos)), 3)), false);
        input.face = toQ;
        return;
      }
      if (d > reach - 0.6) this.moveTo(input, q.pos, d > 4 && p.stamina > 0.5);
      if (d <= reach - 0.3 && sim.time >= p.readyAt && !p.action && sim.time >= q.safeUntil && !this.mateInTheWay(q)) {
        input.use = true;
        input.aim = toQ;
      }
      if (p.action) input.aim = toQ;
      return;
    }
    // Bow: keep a good distance with a clear shot (a longbow further, a crossbow closer).
    const shot = shotStats(p.item);
    const far = shot.maxRange * 0.45;
    const clear = this.nav.clearLine(p.pos, q.pos);
    if (d > far || !clear) this.moveTo(input, q.pos, d > far + 10 && p.stamina > 1);
    else if (d < 7) this.steer(input, add(p.pos, scale(norm(sub(p.pos, q.pos)), 3)), true);
    else {
      // Side-step while shooting.
      if (this.rng.next() < 0.01) this.strafe *= -1;
      const side = scale(v(Math.cos(toQ), -Math.sin(toQ)), this.strafe);
      input.move = scale(side, 0.6);
    }
    // Lead the target a little, with some aiming error.
    const lead = add(q.pos, scale(q.vel, d / shot.speed));
    const aim = heading(sub(lead, p.pos)) + this.rng.range(-0.05, 0.05);
    input.face = aim;
    // The arrow arcs: aim it to come down where the target will be.
    input.aimDist = dist(p.pos, lead);
    const mateInTheWay = this.mateInTheWay(q);
    if (mateInTheWay) {
      // A friend in the line of fire: step aside for a clear shot, and turn a drawn bow away from them.
      input.move = scale(v(Math.cos(toQ), -Math.sin(toQ)), this.strafe);
    }
    if (p.action) input.aim = mateInTheWay ? aim + 0.7 * this.strafe : aim;
    if (clear && d < shot.maxRange * 0.7 && sim.time >= p.readyAt && !p.action && sim.time >= q.safeUntil && !mateInTheWay) {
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
        checked: [],
        spot: null,
        staring: null,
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
    if (sr.spot.stare && d < STARE_FROM) {
      // Close enough: stand and stare at it, a little longer than it takes to spot someone.
      // (No need to walk up to it: a devil looks precisely enough from a few meters.)
      sr.staring ??= this.sim.time;
      if (d > 0.2) input.face = heading(sub(sr.spot.pos, p.pos));
      if (this.sim.time - sr.staring >= SPOT_SECONDS + 0.5) {
        sr.checked.push({ ...sr.spot.pos });
        sr.spot = null;
        sr.staring = null;
      }
      return;
    }
    sr.staring = null;
    this.moveTo(input, sr.spot.pos, d > 14 && p.stamina > 2);
  }

  private searched(sr: Search, spot: SearchSpot): boolean {
    if (spot.stare) return sr.checked.some((c) => dist(c, spot.pos) < 0.5);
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
    // Bushes and trees are stared at from close by: someone hidden there is a narrow target.
    for (const b of w.bushesNear(sr.from, reach)) options.push({ spot: { pos: b.pos, r: 1.6, stare: true }, bonus: 5 });
    for (const t of w.treesNear(sr.from, reach)) {
      const side = t.trunkRadius + 1;
      const toward = dist(t.pos, p.pos) > 0.1 ? norm(sub(p.pos, t.pos)) : v(1, 0);
      options.push({ spot: { pos: add(t.pos, scale(toward, side)), r: side + 1.2, stare: true }, bonus: 2 });
    }
    // Some open ground in a ring, for someone standing still in the open.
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
    // Go after the nearest devil it can see, or one it saw not long ago.
    let best: Player | undefined;
    let bestAt: Vec2 = p.pos;
    let bestD = 90;
    let bestSeen = false;
    for (const q of sim.players) {
      if (q === p || q.ghost || q.quest?.kind !== 'devil') continue;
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
      // No devils in sight: follow the devil finding ritual's compass, or perform the ritual now and then.
      const sensed = sim.sensedDevil(p);
      if (sensed) {
        this.sightings.set(sensed.id, { pos: { ...sensed.pos }, vel: { ...sensed.vel }, t: sim.time });
        this.moveTo(input, sensed.pos, dist(p.pos, sensed.pos) > 6 && p.stamina > 1);
        return;
      }
      if (!this.alert && !p.devilSense && sim.time - this.devilRitualAt > DEVIL_RITUAL_EVERY && sim.canRitual(p, 'devil')) {
        this.devilRitualAt = sim.time;
        this.ritualWanted = 'devil';
        return;
      }
      // Nothing to go on: gather flowers while keeping watch.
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
    if (!bestSeen) {
      this.moveTo(input, bestAt, d > 6 && p.stamina > 1);
      return;
    }
    this.engage(input, best);
  }

  /**
   * Someone without a quest who spots a threat (a devil, or someone out for revenge on it) may sneak into the nearest bush (or behind a
   * tree) away from it and keep still until it has gone. Found anyway: run.
   * Returns whether it is busy hiding or fleeing.
   */
  private takeCover(input: PlayerInput): boolean {
    const sim = this.sim;
    const p = this.player;
    if (busy(p)) {
      // On a quest or in a duel it fights instead.
      this.hiding = null;
      return false;
    }
    const from = this.hiding ? sim.player(this.hiding.from) : this.alert;
    if (sim.time < this.fleeUntil && from && !from.ghost) {
      this.steer(input, add(p.pos, scale(norm(sub(p.pos, from.pos)), 5)), true);
      return true;
    }
    if (!from || !this.threat(from)) {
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
    if (seen && d < HIDE_FOUND && from.hideWidth === null) {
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
      const seen = this.sightings.get(q.id);
      if (seen) {
        seen.pos.x = q.pos.x;
        seen.pos.z = q.pos.z;
        seen.vel.x = q.vel.x;
        seen.vel.z = q.vel.z;
        seen.t = now;
      } else this.sightings.set(q.id, { pos: { ...q.pos }, vel: { ...q.vel }, t: now });
      const d = dist(p.pos, q.pos);
      if (this.threat(q) && d < alertD) {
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
    this.totems.update(sim, p);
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
    if (p.senseEnergy >= SENSE_COST.flower && this.sim.isHunting(p)) input.sense = true;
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

const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z;

/** Owns all bot brains and tells them when a game ends. */
export class AIDirector {
  readonly brains: BotBrain[] = [];
  /** Bot revivals, and the revival totems walked to for them (the ones they came back at included). trips / revives is the average walks per revival. */
  readonly reviveStats = { revives: 0, trips: 0 };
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
    brain.onRevived = (trips) => {
      this.reviveStats.revives++;
      this.reviveStats.trips += trips;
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
      this.organizeGangs();
    }
    for (const b of this.brains) b.update(dt);
  }

  /** Stop playing a bot (its player is about to leave the game). */
  remove(playerId: number) {
    const i = this.brains.findIndex((b) => b.player.id === playerId);
    if (i >= 0) this.brains.splice(i, 1);
    this.byPlayer.delete(playerId);
    for (const g of this.gangs.values()) g.members.delete(playerId);
  }

  /** The gangs hunting survival groups, by group. */
  readonly gangs = new Map<string, Gang>();
  /** Which bots rolled to join a gang against which group: one roll each. */
  private gangRolls = new Map<string, boolean>();

  /** Whether a bot is free to be in a gang: alive, and with no quest but a devil's. */
  private canGang(b: BotBrain): boolean {
    const p = b.player;
    return !p.ghost && p.item !== 'catapult' && !p.ritual && !p.duel && (!p.quest || p.quest.kind === 'devil');
  }

  /**
   * Bands bots together against each survival group: shares what members see,
   * recruits until the gang outnumbers the group, chooses a rally point out of the
   * survivors' sight, and says when to attack.
   */
  private organizeGangs() {
    const sim = this.sim;
    const groups = new Map<string, Player[]>();
    for (const q of sim.players) {
      if (q.ghost || q.quest?.kind !== 'survival') continue;
      const g = q.quest.group!;
      groups.set(g, [...(groups.get(g) ?? []), q]);
    }
    for (const [id, g] of this.gangs) {
      if (groups.has(id)) continue;
      for (const m of g.members) {
        const b = this.byPlayer.get(m);
        if (b?.gang === g) b.gang = null;
      }
      this.gangs.delete(id);
    }
    for (const [id, prey] of groups) {
      let g = this.gangs.get(id);
      if (!g) {
        g = { group: id, members: new Set(), intel: null, rally: null, rallyFor: null, attacking: false, since: sim.time };
        this.gangs.set(id, g);
      }
      // Drop members who died, left or took on something else.
      for (const m of [...g.members]) {
        const b = this.byPlayer.get(m);
        if (!b || !this.canGang(b)) {
          g.members.delete(m);
          if (b?.gang === g) b.gang = null;
        }
      }
      // What the gang knows: survivors lit up for all, or seen by a member.
      for (const q of prey) {
        const at = sim.isRevealed(q) ? { pos: { ...q.pos }, t: sim.time } : undefined;
        let best = at;
        for (const m of g.members) {
          const s = this.byPlayer.get(m)?.sightings.get(q.id);
          if (s && (!best || s.t > best.t)) best = { pos: { ...s.pos }, t: s.t };
        }
        if (best && (!g.intel || best.t > g.intel.t)) g.intel = best;
      }
      if (g.intel && sim.time - g.intel.t > GANG_INTEL_SECONDS) {
        g.intel = null;
        g.attacking = false;
      }
      if (!g.intel) continue;
      // Recruit the nearest willing bots until the gang outnumbers them.
      const want = prey.length + 1;
      if (g.members.size < want) {
        const free = this.brains
          .filter((b) => !b.gang && !prey.includes(b.player) && this.canGang(b) && dist(b.player.pos, g!.intel!.pos) < GANG_RECRUIT_RANGE)
          .sort((a, b) => dist(a.player.pos, g!.intel!.pos) - dist(b.player.pos, g!.intel!.pos));
        for (const b of free) {
          if (g.members.size >= want) break;
          const key = `${b.player.id}:${id}`;
          if (!this.gangRolls.has(key)) {
            if (this.gangRolls.size > 500) this.gangRolls.clear();
            this.gangRolls.set(key, this.rng.next() < GANG_WISH[b.personality.role]);
          }
          if (!this.gangRolls.get(key)) continue;
          g.members.add(b.player.id);
          b.gang = g;
        }
      }
      // The rally point: some way from the survivors, on the side where the gang comes from.
      const members = [...g.members].map((m) => this.byPlayer.get(m)!.player);
      if (!members.length) continue;
      if (!g.rally || !g.rallyFor || dist(g.rallyFor, g.intel.pos) > 8) {
        const from = members[0].pos;
        const dir = dist(from, g.intel.pos) > 1 ? norm(sub(from, g.intel.pos)) : v(1, 0);
        g.rally = sim.world.findLand(this.rng, wrap(add(g.intel.pos, scale(dir, GANG_RALLY_DIST))), 0, 4);
        g.rallyFor = { ...g.intel.pos };
      }
      // Attack when the gang outnumbers them, or matches them after a long wait; regroup when it is outnumbered.
      const there = members.filter((q) => dist(q.pos, g!.rally!) < GANG_RALLY_NEAR || dist(q.pos, g!.intel!.pos) < GANG_RALLY_DIST).length;
      if (!g.attacking) {
        g.attacking = there > prey.length || (sim.time - g.since > GANG_PATIENCE && there >= prey.length);
      } else if (members.length < prey.length) {
        g.attacking = false;
        g.since = sim.time;
      }
    }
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
