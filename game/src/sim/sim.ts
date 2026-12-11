import {
  Rng,
  angleDiff,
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
  wrap,
  wrapDelta,
} from './math';
import {
  SENSE_REVEAL_SECONDS,
  STAMINA_REGEN,
  Skills,
  WALK_SPEED,
  hiddenSightRange,
  pigeonSightRange,
  senseCooldown,
  senseRange,
  sightRange,
  sprintSpeed,
  staminaMax,
} from './skills';
import { PLAYER_RADIUS } from './constants';
import { Arena, World, insideArena } from './world';
import { Outfit, Slot, Wardrobe, cosmetic, price, sanitizeWardrobe, withArticle } from './cosmetics';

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
/** How many flower hunt spots exist at once. Each moves after its hunt ends. */
export const HUNT_SPOTS = 12;

// ---- totems, quests and combat ------------------------------------------------
export const TOTEM_RANGE = 2.5;
export const QUEST_SECONDS = 60;
export const PRESTIGE_PER_KILL = 40;
/** Disarming a devil is the big prize: harder and braver than a kill. */
export const PRESTIGE_PER_DISARM = 60;
/** A devil or angel totem returns somewhere else this long after its quest was taken. */
export const QUEST_TOTEM_RESPAWN = 15;
/** A revival totem disappears when used and appears somewhere else after this long. */
export const REVIVE_TOTEM_RESPAWN = 3;
/** Devils outnumber angels: fights should be common. Enough revival totems that a ghost anywhere, the pigeon shoots included, has one within reach. */
export const TOTEM_COUNTS: Record<TotemKind, number> = { devil: 4, angel: 2, revive: 5 };
/** After reviving, a player cannot be hit for a moment. */
export const REVIVE_SAFE_SECONDS = 3;
/** Ghosts float quickly, so the walk to a revival totem does not take ages. */
export const GHOST_SPEED = 1.5;
/**
 * Shops sell clothes and accessories for coins. Only ghosts can see and use them:
 * dying is when you go shopping. Every Prestige point earned also pays one coin.
 */
export const SHOP_COUNT = 4;
export const SHOP_RANGE = 3.5;
export const COINS_PER_PRESTIGE = 1;
/** Angels move faster, so they can catch up with the armed. */
export const ANGEL_SPEED_BOOST = 1.3;

/**
 * Sword combo: a slash from the right, a backhand from the left, then an overhead
 * finisher with more reach. The first swing is raised longest (the telegraph); a
 * follow-up pressed soon after a strike comes faster. Each strike lunges forward.
 */
export const SWORD_WINDUP = 0.4;
export const SWORD_COMBO_WINDUP = 0.25;
export const SWORD_FINISHER_WINDUP = 0.35;
/** How long after a strike the next press continues the combo. */
export const SWORD_COMBO_WINDOW = 0.7;
export const SWORD_RANGE = 2.3;
export const SWORD_FINISHER_RANGE = 2.9;
/** Half-angle of a slash, in radians. The overhead finisher is narrower. */
export const SWORD_ARC = 1.1;
export const SWORD_FINISHER_ARC = 0.55;
export const SWORD_LUNGE = 0.7;
/** Pause after a slash before the next, and after the finisher before starting over. */
export const SWORD_RECOVER = 0.12;
export const SWORD_FINISHER_RECOVER = 1.0;
/** Drawing the bow takes a while: the archer is slow and exposed. */
export const BOW_DRAW = 1.0;
export const BOW_COOLDOWN = 1.8;
/** Arrows fly in an arc under gravity, aimed to come down at the chosen distance. */
export const ARROW_SPEED = 26;
export const ARROW_GRAVITY = 9.8;
export const ARROW_MIN_RANGE = 6;
export const ARROW_MAX_RANGE = 45;
export const ARROW_DEFAULT_RANGE = 25;
/** Arrows start at this height above the archer's feet. */
export const ARROW_LAUNCH_HEIGHT = 1.3;
export const ARROW_HIT_RADIUS = 0.55;
/** Body height an arrow can hit. */
export const PLAYER_HEIGHT = 1.8;
/**
 * A raised shield blocks for this long; pressing again only works after the cooldown.
 * It is shorter than a sword's windup, so raising it before the swing starts is too early.
 */
export const BLOCK_TIME = 0.3;
export const BLOCK_COOLDOWN = 0.9;
/** Half-angle in front of the shield that it covers. */
export const BLOCK_ARC = 1.3;
/** Raising the shield into an armed player this close disarms them. */
export const BASH_RANGE = 0.6;

// ---- pigeon shoots --------------------------------------------------------------
/** How many pigeon shoot spots exist at once. Each moves after its shoot ends. */
export const SHOOT_SPOTS = 3;
export const SHOOT_DURATION = 75;
export const PIGEONS_PER_SHOOT = 18;
/** A pigeon sitting in a tree is the easy shot; one in flight pays far more. */
export const PRESTIGE_PER_PIGEON = 10;
export const PRESTIGE_PER_FLYING_PIGEON = 20;
/** Pigeons fly this fast (m/s) from tree to tree. */
export const PIGEON_SPEED = 8;
export const PIGEON_HIT_RADIUS = 0.6;
/** A sprinting player flushes perched pigeons this far away. */
export const STARTLE_SPRINT = 10;
/** Walking right under a tree flushes them too; standing still or creeping does not. */
export const STARTLE_WALK = 3.5;
/** A stone or arrow passing this close flushes a pigeon. */
export const STARTLE_SHOT = 1.8;
/** When a hit pigeon falls, the others this close fly off. */
export const STARTLE_HIT = 4;
/** Chance that a flushed pigeon leaves the shoot for good instead of moving to another tree. */
export const PIGEON_FLEE_CHANCE = 0.3;
/**
 * A catapult (a hand slingshot) for the pigeon shoot. It is quick to draw, and its
 * stones are harmless to players: sport is not a fight.
 */
export const CATAPULT_DRAW = 0.45;
export const CATAPULT_COOLDOWN = 1.0;
/** Shots aimed at something high can be close by. */
export const HIGH_SHOT_MIN_RANGE = 2;
/** A borrowed catapult is handed back when you walk this far out of the shoot area. */
export const CATAPULT_LEASH = 6;

// ---- keep-up ---------------------------------------------------------------------
/**
 * Keep-up: balls must be kept in the air. You touch a ball only by jumping into it, one
 * ball per jump, and it flies on where you face, too far to reach yourself, so scoring
 * always takes someone else to catch it. A post holds a reserve of balls and hands them
 * out one at a time; a crowd can keep several up at once. An empty post moves elsewhere.
 */
export const BALL_FIELDS = 3;
/** Radius of the open ground around a keep-up post. */
export const BALL_FIELD_RADIUS = 13;
/** How far a touched ball flies before it comes down to catching height. */
export const BALL_PASS_DIST = 12;
/** Seconds from a touch until the ball is back at catching height (for a ball sent the full pass distance). */
export const BALL_FLIGHT = 1.9;
export const BALL_GRAVITY = 8;
/**
 * A bounce is never quite clean: it veers up to this many radians off the facing,
 * and flies up to this share shorter or longer, so the catcher has to read it.
 */
export const BALL_SCATTER_ANGLE = 0.4;
export const BALL_SCATTER_DIST = 0.33;
/** Height above the ground where a ball comes down to be caught (by someone jumping). */
export const BALL_CATCH_HEIGHT = 1.8;
/**
 * A falling ball within this height above the feet and this horizontal distance touches a
 * player, but only one in the air (at least JUMP_MIN_HEIGHT up), and only one ball per jump.
 */
export const BALL_REACH = 2.6;
export const JUMP_MIN_HEIGHT = 0.25;
export const BALL_TOUCH_RADIUS = 0.7;
export const BALL_SERVE_RANGE = 2.4;
/**
 * Every catch pays the passer and the catcher alike. Consecutive catches multiply it,
 * capped so long rallies by good players do not run away with Prestige.
 */
export const PRESTIGE_PER_PASS = 10;
export const MAX_STREAK_MULTIPLIER = 3;
/** Balls a post holds. When they are all used up, the post moves somewhere else. */
export const BALL_RESERVE = 12;
/** Seconds between two balls from the same post. */
export const BALL_DISPENSE_DELAY = 1.2;
/** A tossed ball comes down this far in front of whoever asked for it, this long after. */
export const BALL_TOSS_DIST = 1.2;
export const BALL_TOSS_TIME = 1.1;
/**
 * Jumping (Space): about a meter high and 0.7 s in the air; it costs a little stamina.
 * A higher jump also reaches a ball before someone else does.
 */
export const JUMP_SPEED = 5.5;
export const JUMP_GRAVITY = 16;
export const JUMP_STAMINA = 0.35;
/** The highest a jump gets you, in meters. */
export const JUMP_HEIGHT = (JUMP_SPEED * JUMP_SPEED) / (2 * JUMP_GRAVITY);

export type TotemKind = 'devil' | 'angel' | 'revive';
export type Item = 'sword' | 'bow' | 'shield' | 'catapult';
export type Sport = 'flowers' | 'pigeons';
export type QuestKind = 'devil' | 'angel';

export const TRAMPLE_RADIUS = 0.6;

export interface PlayerInput {
  /** Desired move direction in world space, length 0..1. */
  move: Vec2;
  sprint: boolean;
  /** Held: start a hunt at a marker, take a totem's quest, revive, or pick a flower. */
  interact: boolean;
  /** Pressed this tick: use Sixth sense. */
  sense: boolean;
  /** Pressed this tick: attack with the weapon, or raise the shield. */
  use: boolean;
  /** Pressed this tick: jump. */
  jump?: boolean;
  /** Held down: keep the shield raised for as long as it is held. */
  hold?: boolean;
  /** Direction to attack or block in (radians); defaults to the facing. */
  aim?: number;
  /** How far away a bow or catapult shot should come down (meters). */
  aimDist?: number;
  /** The height (above sea level) the shot should be at when it gets there. Defaults to chest height. */
  aimY?: number;
  /** Optional facing override (radians). */
  face?: number;
  /** Pressed this tick, at a shop: buy this item (and put it on). */
  buy?: string;
  /** Pressed this tick, at a shop: put on this item you own, or take it off if you wear it. */
  wear?: string;
}

export const emptyInput = (): PlayerInput => ({
  move: v(0, 0),
  sprint: false,
  interact: false,
  sense: false,
  use: false,
});

export interface Quest {
  kind: QuestKind;
  until: number;
  /** Kills (devil) or disarms (angel) so far. */
  count: number;
}

export interface Action {
  kind: 'swing' | 'draw' | 'block';
  start: number;
  end: number;
  /** For a swing: 0 slash from the right, 1 backhand from the left, 2 overhead finisher. */
  step?: number;
}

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
  /** Coins to spend at the shops: one for every Prestige point earned. */
  coins: number;
  /** Clothes and accessories bought, by id (see cosmetics.ts). */
  owned: string[];
  /** What is worn: at most one item per slot. Only for looks. */
  outfit: Outfit;
  /** A ghost was hit by a weapon. It walks to a revival totem to come back. */
  ghost: boolean;
  item: Item | null;
  quest: Quest | null;
  action: Action | null;
  /** The weapon or shield can be used again from this time. */
  readyAt: number;
  /** Cannot be hit until this time (just revived). */
  safeUntil: number;
  /** Height of a jump above the ground, and its vertical speed (both 0 when standing). */
  jumpY: number;
  jumpVy: number;
  /** Whether this jump already touched a ball: one ball per jump. */
  jumpTouched: boolean;
  /** The last sword strike of a combo, and until when the next press continues it. */
  combo: { step: number; until: number } | null;
  stats: { picked: number; trampled: number; games: number; kills: number; deaths: number; disarms: number; pigeons: number };
  input: PlayerInput;
}

export interface Ball {
  id: number;
  pos: Vec2;
  /** Height above sea level. */
  y: number;
  vel: Vec2;
  vy: number;
  /** Who touched it last: they cannot touch it again until someone else has. -1 for a ball just tossed out. */
  lastTouch: number;
  /** Catches in a row so far; the next catch pays ballMultiplier(streak) times. */
  streak: number;
  /** Where it comes down to catching height, worked out when it was touched. */
  target: Vec2;
  /** Prestige earned in this rally, per player id. */
  earned: Record<number, number>;
}

/** A keep-up post with open ground around it, and the balls in the air there. */
export interface BallField {
  arena: Arena;
  balls: Ball[];
  /** Balls the post has left to hand out. */
  reserve: number;
  /** The post can hand out the next ball from this time. */
  freeAt: number;
}

/** ×1 for the first catch, ×2 for the second, then ×3 for every catch after that. */
export const ballMultiplier = (streak: number) => Math.min(streak + 1, MAX_STREAK_MULTIPLIER);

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
  arenaId: number;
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

/** A place where flower hunts are played. There are several on the map at once. */
export interface HuntSpot {
  arena: Arena;
  game: ActiveGame | null;
  /** A new hunt can start here from this time. */
  freeAt: number;
}

export type PigeonState = 'perched' | 'flying' | 'hit' | 'fled';

export interface Perch {
  pos: Vec2;
  /** Height above sea level. */
  y: number;
}

export interface Pigeon {
  id: number;
  gameId: number;
  state: PigeonState;
  pos: Vec2;
  y: number;
  /** Index in world.trees of the tree it sits in or flies to. */
  tree: number;
  /** A flight goes from one perch to the next (or away, when leaving). */
  from: Perch;
  to: Perch;
  flyStart: number;
  flyEnd: number;
  leaving: boolean;
  /** Who hit it, and when (it tumbles down). */
  by: number | null;
  hitAt: number;
}

/** Where a pigeon is at a given time: on its perch, or along its arcing flight. */
export function pigeonAt(pg: Pigeon, t: number): Perch {
  if (pg.state !== 'flying') return { pos: pg.pos, y: pg.y };
  const k = Math.max(0, Math.min(1, (t - pg.flyStart) / Math.max(0.01, pg.flyEnd - pg.flyStart)));
  const e = k * k * (3 - 2 * k);
  const hop = 1.5 + 0.08 * dist(pg.from.pos, pg.to.pos);
  return {
    pos: wrap(add(pg.from.pos, scale(sub(pg.to.pos, pg.from.pos), e))),
    y: pg.from.y + (pg.to.y - pg.from.y) * e + Math.sin(Math.PI * k) * hop,
  };
}

export interface ShootGame {
  id: number;
  arenaId: number;
  startedBy: number;
  timeLeft: number;
  pigeonIds: number[];
  /** Indices in world.trees of the trees in the shoot area. */
  trees: number[];
  /** Pigeons hit in this shoot, and the Prestige they paid, per player id. */
  hits: Record<number, number>;
  earned: Record<number, number>;
  hit: number;
  fled: number;
  emptyTime: number;
}

/** A place where pigeon shoots are played: a patch of trees with a pigeon totem. */
export interface ShootSpot {
  arena: Arena;
  game: ShootGame | null;
  freeAt: number;
}

/** A shop stall. Only ghosts can see it; walking up to it opens its inventory. */
export interface Shop {
  id: number;
  pos: Vec2;
}

export interface Totem {
  id: number;
  kind: TotemKind;
  pos: Vec2;
  /** The totem is there and usable from this time. Before that it is gone. */
  readyAt: number;
}

export interface Arrow {
  id: number;
  owner: number;
  pos: Vec2;
  /** Height above sea level. */
  y: number;
  /** Horizontal direction (unit). */
  dir: Vec2;
  /** Vertical speed: arrows rise, then fall. */
  vy: number;
  traveled: number;
  /** A catapult stone: it can hit pigeons, but is harmless to players. */
  stone?: boolean;
}

export type EndReason = 'time' | 'cleared' | 'abandoned';

export interface GameResult {
  sport: Sport;
  gameId: number;
  arenaId: number;
  center: Vec2;
  startedBy: number;
  /** Flowers picked, or pigeons hit, per player id. */
  picks: Record<number, number>;
  /** Flowers picked, or pigeons hit. */
  picked: number;
  /** Flowers trampled, or pigeons that flew off. */
  trampled: number;
  /** Prestige earned per player id, when it is not a fixed amount per pick (pigeons). */
  earned?: Record<number, number>;
  reason: EndReason;
  endedAt: number;
}

export type EventKind = 'info' | 'good' | 'bad';
export type EventType =
  | 'post'
  | 'claim'
  | 'pick'
  | 'trample'
  | 'end'
  | 'arena'
  | 'join'
  | 'leave'
  | 'quest'
  | 'questEnd'
  | 'swing'
  | 'draw'
  | 'shoot'
  | 'block'
  | 'kill'
  | 'disarm'
  | 'revive'
  | 'serve'
  | 'pass'
  | 'drop'
  | 'sling'
  | 'pigeon'
  | 'flush'
  | 'buy';
export interface SimEvent {
  /** Increases by one per event; never reused, even after old events are dropped. */
  seq: number;
  t: number;
  type: EventType;
  text: string;
  kind: EventKind;
  /** Players involved; the acting player first. */
  involves: number[];
  /** Where it happened, for sounds. */
  at?: Vec2;
  /** How high it happened (above sea level), for things up in the air like a hit pigeon. */
  y?: number;
}

const FLOWER_COLORS = [0xff5fa2, 0xffd23f, 0xb084ff, 0xff7b39, 0x6ad1ff, 0xffffff];
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** "north-east" and so on, with north toward -z (the top of the map). */
export function compassDir(from: Vec2, to: Vec2) {
  const d = sub(to, from);
  const ang = Math.atan2(d.x, -d.z);
  return DIRS[(Math.round(ang / (Math.PI / 4)) + 8) % 8];
}

export interface NewPlayer {
  name: string;
  color: number;
  skills: Skills;
  isHuman?: boolean;
  pos?: Vec2;
  /** Coins and clothes kept from earlier games. */
  wardrobe?: Wardrobe;
}

export class Sim {
  time = 0;
  readonly players: Player[] = [];
  readonly flowers: Flower[] = [];
  /** The flower hunt spots. Each moves somewhere else after its hunt. */
  readonly hunts: HuntSpot[] = [];
  /** The pigeon shoot spots. Each moves somewhere else after its shoot. */
  readonly ranges: ShootSpot[] = [];
  readonly pigeons: Pigeon[] = [];
  readonly totems: Totem[] = [];
  /** Keep-up fields. A post moves somewhere else when its balls run out. */
  readonly fields: BallField[] = [];
  /** Shop stalls, seen only by ghosts. They stay where they are. */
  readonly shops: Shop[] = [];
  readonly arrows: Arrow[] = [];
  readonly results: GameResult[] = [];
  readonly events: SimEvent[] = [];
  private eventSeq = 0;
  private nextPlayerId = 1;
  private nextFlowerId = 1;
  private nextGameId = 1;
  private nextArenaId = 1;
  private nextTotemId = 1;
  private nextArrowId = 1;
  private nextPigeonId = 1;
  private readonly rng: Rng;

  constructor(
    readonly world: World,
    seed = 1,
    opts: { huntSpots?: number; shootSpots?: number; ballFields?: number; totems?: Partial<Record<TotemKind, number>>; shops?: number } = {},
  ) {
    this.rng = new Rng(seed);
    const first = world.firstArena;
    this.nextArenaId = first.id + 1;
    this.hunts.push({ arena: first, game: null, freeAt: 0 });
    const spots = opts.huntSpots ?? HUNT_SPOTS;
    for (let i = 1; i < spots; i++) {
      const a = this.findHuntSite(first.center, 45, world.halfSize * 1.4);
      if (a) this.hunts.push({ arena: a, game: null, freeAt: 0 });
    }
    // The first pigeon shoot is not far from the start; the others anywhere.
    const shoots = opts.shootSpots ?? SHOOT_SPOTS;
    for (let i = 0; i < shoots; i++) {
      const a = i === 0 ? this.findShootSite(world.spawnPoint, 40, 130) : this.findShootSite(v(0, 0), 0, world.halfSize * 1.4);
      if (a) this.ranges.push({ arena: a, game: null, freeAt: 0 });
    }
    // Keep-up fields draw from their own random numbers, so hunts and totems come out as without them.
    const fieldRng = new Rng(seed * 7919 + 17);
    for (let i = 0; i < (opts.ballFields ?? BALL_FIELDS); i++) {
      // The first field is not too far from the start.
      const a = this.findFieldSite(fieldRng, i === 0 ? world.spawnPoint : undefined);
      if (a) this.fields.push({ arena: a, balls: [], reserve: BALL_RESERVE, freeAt: 0 });
    }
    const counts = { ...TOTEM_COUNTS, ...opts.totems };
    for (const kind of ['revive', 'devil', 'angel'] as TotemKind[]) {
      for (let i = 0; i < counts[kind]; i++) {
        // The first quest totems are not too far from the start.
        const near = kind === 'revive' ? undefined : world.spawnPoint;
        this.totems.push({ id: this.nextTotemId++, kind, pos: this.findTotemSpot(near), readyAt: 0 });
      }
    }
    // Shops spread over the map: of a few candidate spots, the one furthest from the other shops.
    const shops = opts.shops ?? SHOP_COUNT;
    for (let i = 0; i < shops; i++) {
      let best: Vec2 | null = null;
      let bestGap = -1;
      for (let k = 0; k < 12; k++) {
        const c = this.findTotemSpot();
        const gap = Math.min(Infinity, ...this.shops.map((s) => dist(s.pos, c)));
        if (gap > bestGap) {
          bestGap = gap;
          best = c;
        }
      }
      this.shops.push({ id: i + 1, pos: best! });
    }
  }

  /** The hunt spot nearest to a position. */
  nearestHunt(pos: Vec2, filter: (h: HuntSpot) => boolean = () => true): HuntSpot | undefined {
    let best: HuntSpot | undefined;
    let bestD = Infinity;
    for (const h of this.hunts) {
      if (!filter(h)) continue;
      const d = dist(pos, h.arena.center);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    }
    return best;
  }

  huntById(gameId: number): HuntSpot | undefined {
    return this.hunts.find((h) => h.game?.id === gameId);
  }

  addPlayer(p: NewPlayer): Player {
    const wardrobe = sanitizeWardrobe(p.wardrobe);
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
      coins: wardrobe.coins,
      owned: wardrobe.owned,
      outfit: wardrobe.outfit,
      ghost: false,
      item: null,
      quest: null,
      action: null,
      readyAt: 0,
      safeUntil: 0,
      jumpY: 0,
      jumpVy: 0,
      jumpTouched: false,
      combo: null,
      stats: { picked: 0, trampled: 0, games: 0, kills: 0, deaths: 0, disarms: 0, pigeons: 0 },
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

  /** The running hunt a player is taking part in (is in the area of), if any. */
  huntOf(p: Player): HuntSpot | undefined {
    if (p.ghost) return undefined;
    return this.hunts.find((h) => h.game && dist(p.pos, h.arena.center) <= h.arena.radius + 4);
  }

  isHunting(p: Player): boolean {
    return !!this.huntOf(p);
  }

  /** The free hunt spot whose marker the player stands at, if any. */
  claimable(p: Player): HuntSpot | undefined {
    if (p.ghost) return undefined;
    return this.hunts.find((h) => !h.game && this.time >= h.freeAt && dist(p.pos, h.arena.center) <= CLAIM_RANGE);
  }

  canClaim(p: Player): boolean {
    return !!this.claimable(p);
  }

  /** The running pigeon shoot a player is taking part in (is in the area of), if any. */
  rangeOf(p: Player): ShootSpot | undefined {
    if (p.ghost) return undefined;
    return this.ranges.find((r) => r.game && dist(p.pos, r.arena.center) <= r.arena.radius + 4);
  }

  /**
   * The pigeon shoot marker a player stands at, if pressing E there does something:
   * start a shoot at a free spot, or borrow a catapult at a running one.
   */
  rangeMarker(p: Player): ShootSpot | undefined {
    if (p.ghost) return undefined;
    return this.ranges.find((r) => {
      if (dist(p.pos, r.arena.center) > CLAIM_RANGE) return false;
      return r.game ? p.item === null : this.time >= r.freeAt;
    });
  }

  nearestRange(pos: Vec2, filter: (r: ShootSpot) => boolean = () => true): ShootSpot | undefined {
    let best: ShootSpot | undefined;
    let bestD = Infinity;
    for (const r of this.ranges) {
      if (!filter(r)) continue;
      const d = dist(pos, r.arena.center);
      if (d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  pigeon(id: number): Pigeon | undefined {
    return this.pigeons.find((pg) => pg.id === id);
  }

  /** Pigeons still in play: on a branch, or flying to another one. */
  livePigeons(): Pigeon[] {
    return this.pigeons.filter((pg) => pg.state === 'perched' || (pg.state === 'flying' && !pg.leaving));
  }

  /**
   * Whether a player can see a pigeon. One sitting in a tree is hard to make out
   * among the leaves (Sight sets how far); one in flight is easy to spot.
   */
  canSeePigeon(p: Player, pg: Pigeon): boolean {
    if (p.ghost || pg.state === 'fled') return false;
    const d = dist(p.pos, pg.pos);
    return pg.state === 'perched' ? d <= pigeonSightRange(p.skills) : d <= 70;
  }

  /**
   * Whether a low shot from one point toward another passes no tree trunk or boulder
   * on the way (the last couple of meters, up in the target's own tree, do not count).
   */
  clearShot(from: Vec2, to: Vec2): boolean {
    const d = dist(from, to);
    const dir = norm(sub(to, from));
    for (let s = 0.8; s < d - 2; s += 0.5) {
      if (this.world.obstaclesNear(add(from, scale(dir, s)), 0.15).length > 0) return false;
    }
    return true;
  }

  /** The shop a ghost stands at, if any. The living cannot see the shops. */
  shopAt(p: Player): Shop | undefined {
    if (!p.ghost) return undefined;
    return this.shops.find((s) => dist(p.pos, s.pos) <= SHOP_RANGE);
  }

  /** What an item costs this player now: dearer with every item they already own. */
  priceFor(p: Player, id: string): number {
    const c = cosmetic(id);
    return c ? price(c, p.owned.length) : Infinity;
  }

  /** Whether the player can buy an item right now. */
  canBuy(p: Player, id: string): boolean {
    return !!this.shopAt(p) && !!cosmetic(id) && !p.owned.includes(id) && p.coins >= this.priceFor(p, id);
  }

  /** Pays Prestige, and as many coins with it. */
  award(p: Player, prestige: number) {
    p.prestige += prestige;
    p.coins += prestige * COINS_PER_PRESTIGE;
  }

  /** The totem a player can use right now, if any. */
  usableTotem(p: Player): Totem | undefined {
    return this.totems.find((t) => {
      if (t.readyAt > this.time || dist(p.pos, t.pos) > TOTEM_RANGE) return false;
      return p.ghost ? t.kind === 'revive' : t.kind !== 'revive' && !p.quest;
    });
  }

  /** What a player can perceive: the same rule for humans (rendering) and AI (decisions). */
  canSee(p: Player, f: Flower): boolean {
    if (f.state !== 'growing' || p.ghost) return false;
    if (p.sense && p.sense.flowerId === f.id && p.sense.until > this.time) return true;
    const range = f.hidden ? hiddenSightRange(p.skills) : sightRange(p.skills);
    return dist(p.pos, f.pos) <= range;
  }

  isBlocking(p: Player): boolean {
    return p.action?.kind === 'block' && p.action.end > this.time;
  }

  canBeHit(p: Player): boolean {
    return !p.ghost && this.time >= p.safeUntil;
  }

  log(type: EventType, text: string, kind: EventKind, involves: number[], at?: Vec2, y?: number) {
    this.events.push({
      seq: ++this.eventSeq,
      t: this.time,
      type,
      text,
      kind,
      involves,
      ...(at ? { at: { ...at } } : {}),
      ...(y !== undefined ? { y } : {}),
    });
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
  }

  step(dt: number) {
    this.time += dt;
    for (const p of [...this.players]) this.stepPlayer(p, dt);
    this.stepPigeons();
    this.stepArrows(dt);
    for (const f of this.fields) this.stepField(f, dt);
    this.resolveCollisions();
    // The map wraps around: whoever walked off one edge comes back in at the other.
    for (const p of this.players) p.pos = wrap(p.pos);
    for (const a of this.arrows) a.pos = wrap(a.pos);
    this.trample();
    this.startlePigeons();
    for (const h of this.hunts) this.updateGame(h, dt);
    for (const r of this.ranges) this.updateShoot(r, dt);
    this.returnCatapults();
    for (const p of this.players) {
      p.input.sense = false;
      p.input.use = false;
      p.input.jump = false;
      p.input.buy = undefined;
      p.input.wear = undefined;
    }
  }

  // ---- players -------------------------------------------------------------

  private stepPlayer(p: Player, dt: number) {
    p.senseCooldown = Math.max(0, p.senseCooldown - dt);
    if (p.sense && p.sense.until <= this.time) p.sense = null;

    const input = p.input;

    if (p.quest && this.time >= p.quest.until) this.endQuest(p);
    this.stepAction(p, input);

    if (input.face !== undefined && !p.action) p.facing = input.face;
    if (input.sense && !p.ghost) this.useSense(p);
    if (input.use) this.use(p, input);
    this.stepJump(p, input, dt);
    if (input.buy) this.buy(p, input.buy);
    if (input.wear) this.wear(p, input.wear);

    // Interact: revive or take a quest at a totem, start a hunt or a shoot, borrow a catapult, otherwise pick.
    const totem = input.interact ? this.usableTotem(p) : undefined;
    const spot = input.interact && p.pickTarget === null ? this.claimable(p) : undefined;
    const field = input.interact && !totem && !spot ? this.servable(p) : undefined;
    const range = input.interact && !totem && !spot && p.pickTarget === null ? this.rangeMarker(p) : undefined;
    if (totem) {
      this.useTotem(p, totem);
    } else if (field) {
      this.serve(field, p);
    } else if (spot) {
      this.startGame(spot, p);
    } else if (range) {
      if (range.game) this.borrowCatapult(p);
      else this.startShoot(range, p);
    } else if (input.interact && !p.ghost) {
      this.pick(p, dt);
    } else {
      p.pickTarget = null;
      p.pickProgress = 0;
    }

    // Movement with stamina-limited sprint. Ghosts drift at walking pace.
    const move = clampLen(input.move, 1);
    const moving = len(move) > 0.05;
    const max = staminaMax(p.skills);
    if (p.exhausted && p.stamina >= Math.min(1, max)) p.exhausted = false;
    p.sprinting = input.sprint && moving && !p.exhausted && p.stamina > 0 && !p.ghost;
    if (p.sprinting) {
      p.stamina = Math.max(0, p.stamina - dt);
      if (p.stamina === 0) p.exhausted = true;
    } else {
      p.stamina = Math.min(max, p.stamina + STAMINA_REGEN * dt);
    }
    // Picking means crouching: slow walk only. Swinging, drawing and blocking slow you too.
    const picking = p.pickTarget !== null;
    let speed = picking ? 1.2 : p.sprinting ? sprintSpeed(p.skills) : WALK_SPEED;
    // An angel is quick, but walks at normal speed behind a raised shield.
    if (p.item === 'shield' && p.action?.kind !== 'block') speed *= ANGEL_SPEED_BOOST;
    if (p.action && p.action.kind !== 'block') speed *= 0.5;
    if (p.ghost) speed = WALK_SPEED * GHOST_SPEED;
    if (moving && !p.ghost) {
      // Uphill is slower, downhill a little faster.
      const rise = this.world.groundAt(add(p.pos, norm(move))) - this.world.groundAt(p.pos);
      speed *= rise > 0 ? 1 / (1 + rise * 0.9) : Math.min(1.15, 1 - rise * 0.1);
    }
    const desired = scale(move, speed);
    const k = Math.min(1, dt * 12);
    p.vel = add(p.vel, scale(sub(desired, p.vel), k));
    this.moveBy(p, scale(p.vel, dt));
    if (input.face === undefined && !p.action && len(p.vel) > 0.4) p.facing = heading(p.vel);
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

  // ---- shopping ----------------------------------------------------------------

  private buy(p: Player, id: string) {
    if (!this.canBuy(p, id)) return;
    const c = cosmetic(id)!;
    const cost = this.priceFor(p, id);
    p.coins -= cost;
    p.owned.push(id);
    p.outfit = { ...p.outfit, [c.slot]: id };
    this.log('buy', `${p.name} bought ${withArticle(c)}`, 'good', [p.id], p.pos);
  }

  /** Puts on an item you own, or takes it off if you already wear it. */
  private wear(p: Player, id: string) {
    const c = cosmetic(id);
    if (!c || !p.owned.includes(id) || !this.shopAt(p)) return;
    const slot: Slot = c.slot;
    const outfit = { ...p.outfit };
    if (outfit[slot] === id) delete outfit[slot];
    else outfit[slot] = id;
    p.outfit = outfit;
  }

  private completePick(p: Player, f: Flower) {
    p.pickTarget = null;
    p.pickProgress = 0;
    f.by = p.id;
    const g = this.huntById(f.gameId)?.game;
    f.state = 'picked';
    p.stats.picked++;
    this.award(p, PRESTIGE_PER_FLOWER);
    if (g) {
      g.picked++;
      g.picks[p.id] = (g.picks[p.id] ?? 0) + 1;
    }
    this.log('pick', `${p.name} picked a flower (+${PRESTIGE_PER_FLOWER})`, 'good', [p.id], f.pos);
  }

  private trample() {
    for (const p of this.players) {
      if (p.ghost || !p.sprinting || len(p.vel) < WALK_SPEED + 0.3) continue;
      for (const f of this.flowers) {
        if (f.state !== 'growing' || f.hidden) continue;
        if (dist(p.pos, f.pos) > TRAMPLE_RADIUS) continue;
        f.state = 'trampled';
        f.by = p.id;
        p.stats.trampled++;
        const g = this.huntById(f.gameId)?.game;
        if (g) g.trampled++;
        this.log('trample', `${p.name} trampled a flower`, 'bad', [p.id], f.pos);
      }
    }
  }

  private resolveCollisions() {
    const markers = [...this.hunts, ...this.ranges, ...this.fields].map((h) => ({ pos: h.arena.center, radius: 0.6 }));
    const totems = this.totems.filter((t) => t.readyAt <= this.time).map((t) => ({ pos: t.pos, radius: 0.55 }));
    for (const p of this.players) {
      for (const o of [...this.world.obstaclesNear(p.pos, PLAYER_RADIUS), ...markers, ...totems]) {
        const min = o.radius + PLAYER_RADIUS;
        const d = dist(p.pos, o.pos);
        if (d >= min || d < 1e-6) continue;
        const out = add(o.pos, scale(sub(p.pos, o.pos), min / d));
        if (!this.world.blocked(out)) p.pos = out;
      }
    }
    // Ghosts pass through the living.
    const solid = this.players.filter((p) => !p.ghost);
    for (let i = 0; i < solid.length; i++) {
      for (let j = i + 1; j < solid.length; j++) {
        const a = solid[i];
        const b = solid[j];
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

  // ---- totems and quests ----------------------------------------------------

  private useTotem(p: Player, t: Totem) {
    if (t.kind === 'revive') {
      p.ghost = false;
      p.pos = wrap(add(t.pos, scale(fromHeading(p.facing), -1.2)));
      if (this.world.blocked(p.pos)) p.pos = this.world.findLand(this.rng, t.pos, 1, 2.5);
      p.safeUntil = this.time + REVIVE_SAFE_SECONDS;
      p.stamina = staminaMax(p.skills);
      p.exhausted = false;
      this.log('revive', `${p.name} came back to life at a revival totem`, 'info', [p.id], t.pos);
      this.relocateTotem(t, REVIVE_TOTEM_RESPAWN);
      return;
    }
    const kind: QuestKind = t.kind;
    const item: Item = kind === 'angel' ? 'shield' : this.rng.next() < 0.5 ? 'sword' : 'bow';
    p.item = item;
    p.quest = { kind, until: this.time + QUEST_SECONDS, count: 0 };
    p.action = null;
    p.readyAt = this.time + 0.3;
    p.pickTarget = null;
    p.pickProgress = 0;
    const text =
      kind === 'devil'
        ? `${p.name} took the devil's quest and has a ${item}`
        : `${p.name} took the angel's quest and has a shield`;
    this.log('quest', text, kind === 'devil' ? 'bad' : 'good', [p.id], t.pos);
    this.relocateTotem(t, QUEST_TOTEM_RESPAWN);
  }

  private endQuest(p: Player) {
    const q = p.quest!;
    const what = q.kind === 'devil' ? `${q.count} kill${q.count === 1 ? '' : 's'}` : `${q.count} disarmed`;
    this.log('questEnd', `${p.name}'s ${q.kind} quest is over: ${what}`, 'info', [p.id]);
    p.quest = null;
    p.item = null;
    p.action = null;
  }

  private relocateTotem(t: Totem, after: number) {
    if (t.kind === 'revive') {
      // Keep revival totems spread out, so a ghost anywhere has one within reach:
      // of a few candidate spots, take the one furthest from the other revival totems.
      let best = t.pos;
      let bestGap = -1;
      for (let i = 0; i < 12; i++) {
        const c = this.findTotemSpot();
        const gap = Math.min(...this.totems.filter((o) => o !== t && o.kind === 'revive').map((o) => dist(o.pos, c)), Infinity);
        if (gap > bestGap) {
          bestGap = gap;
          best = c;
        }
      }
      t.pos = best;
    } else t.pos = this.findTotemSpot();
    t.readyAt = this.time + after;
  }

  /** Somewhere on dry, open land, away from hunt areas and other totems. */
  findTotemSpot(near?: Vec2): Vec2 {
    const w = this.world;
    const lim = w.halfSize;
    for (let attempt = 0; attempt < 600; attempt++) {
      const relax = attempt > 400;
      const c = near
        ? wrap(add(near, scale(fromHeading(this.rng.range(0, Math.PI * 2)), this.rng.range(20, 60))))
        : v(this.rng.range(-lim, lim), this.rng.range(-lim, lim));
      if (w.blocked(c) || w.streamDistAt(c) < 4 || w.obstaclesNear(c, 2).length > 0) continue;
      if ([...this.hunts, ...this.fields].some((h) => dist(c, h.arena.center) < h.arena.radius + 6)) continue;
      if (this.ranges.some((r) => dist(c, r.arena.center) < r.arena.radius * 0.6)) continue;
      if (!relax && this.totems.some((t) => dist(c, t.pos) < 25)) continue;
      if (!relax && this.shops.some((s) => dist(c, s.pos) < 12)) continue;
      return c;
    }
    return w.findLand(this.rng, w.spawnPoint, 6, 20);
  }

  // ---- combat ----------------------------------------------------------------

  private use(p: Player, input: PlayerInput) {
    if (p.ghost || !p.item || p.action || this.time < p.readyAt) return;
    if (input.aim !== undefined) p.facing = input.aim;
    p.pickTarget = null;
    p.pickProgress = 0;
    const t = this.time;
    if (p.item === 'sword') {
      const c = p.combo && t <= p.combo.until && p.combo.step < 2 ? p.combo.step + 1 : 0;
      const windup = c === 0 ? SWORD_WINDUP : c === 1 ? SWORD_COMBO_WINDUP : SWORD_FINISHER_WINDUP;
      p.action = { kind: 'swing', start: t, end: t + windup, step: c };
    } else if (p.item === 'catapult') {
      p.action = { kind: 'draw', start: t, end: t + CATAPULT_DRAW };
    } else if (p.item === 'bow') {
      p.action = { kind: 'draw', start: t, end: t + BOW_DRAW };
      this.log('draw', `${p.name} draws the bow`, 'info', [p.id], p.pos);
    } else {
      p.action = { kind: 'block', start: t, end: t + BLOCK_TIME };
      p.readyAt = t + BLOCK_COOLDOWN;
      this.shieldBash(p);
    }
  }

  private stepAction(p: Player, input: PlayerInput) {
    const a = p.action;
    if (!a) return;
    // A drawn bow and a raised shield follow the aim; a swing is committed.
    if (a.kind !== 'swing' && input.aim !== undefined) p.facing = input.aim;
    if (a.kind === 'block') {
      if (input.hold && p.item === 'shield') {
        // Held: the shield stays up; the pause before raising it again starts on letting go.
        a.end = Math.max(a.end, this.time + 0.05);
        p.readyAt = Math.max(p.readyAt, a.end + BLOCK_COOLDOWN - BLOCK_TIME);
      }
      if (this.time >= a.end) p.action = null;
      else this.shieldBash(p);
      return;
    }
    if (this.time < a.end) return;
    p.action = null;
    if (a.kind === 'swing') {
      const step = a.step ?? 0;
      p.readyAt = this.time + (step === 2 ? SWORD_FINISHER_RECOVER : SWORD_RECOVER);
      p.combo = step === 2 ? null : { step, until: this.time + SWORD_COMBO_WINDOW };
      // Lunge into the strike.
      this.moveBy(p, scale(fromHeading(p.facing), SWORD_LUNGE));
      this.log('swing', `${p.name} swings a sword`, 'info', [p.id], p.pos);
      this.strike(p, step);
    } else if (p.item === 'catapult') {
      p.readyAt = this.time + Math.max(0.2, CATAPULT_COOLDOWN - CATAPULT_DRAW);
      this.shoot(p, input.aimDist, input.aimY, true);
    } else {
      p.readyAt = this.time + Math.max(0.3, BOW_COOLDOWN - BOW_DRAW);
      this.shoot(p, input.aimDist, input.aimY);
    }
  }

  /** Whether a raised shield faces something coming from the given point. */
  private shieldFaces(p: Player, from: Vec2): boolean {
    return this.isBlocking(p) && Math.abs(angleDiff(heading(sub(from, p.pos)), p.facing)) <= BLOCK_ARC;
  }

  /**
   * Fires an arrow (or a catapult stone) in an arc that is at the aimed height when it
   * has flown the aimed distance: chest height by default, or up in a tree for a pigeon.
   */
  private shoot(p: Player, aimDist?: number, aimY?: number, stone = false) {
    const dir = fromHeading(p.facing);
    const y = this.world.groundAt(p.pos) + ARROW_LAUNCH_HEIGHT;
    const high = aimY !== undefined && aimY > y + 1;
    const min = high ? HIGH_SHOT_MIN_RANGE : ARROW_MIN_RANGE;
    const range = Math.min(ARROW_MAX_RANGE, Math.max(min, aimDist ?? ARROW_DEFAULT_RANGE));
    const start = add(p.pos, scale(dir, PLAYER_RADIUS + 0.2));
    // y(T) = target, with T the time to fly the rest of the way.
    const land = add(p.pos, scale(dir, range));
    const targetY = aimY ?? this.world.groundAt(land) + 1.1;
    const T = Math.max(0.05, (range - PLAYER_RADIUS - 0.2) / ARROW_SPEED);
    const vy = (targetY - y + 0.5 * ARROW_GRAVITY * T * T) / T;
    this.arrows.push({ id: this.nextArrowId++, owner: p.id, pos: start, y, dir, vy, traveled: 0, ...(stone ? { stone: true } : {}) });
    if (stone) this.log('sling', `${p.name} slings a stone`, 'info', [p.id], p.pos);
    else this.log('shoot', `${p.name} shoots an arrow`, 'info', [p.id], p.pos);
  }

  private strike(p: Player, step = 0) {
    const range = step === 2 ? SWORD_FINISHER_RANGE : SWORD_RANGE;
    const arc = step === 2 ? SWORD_FINISHER_ARC : SWORD_ARC;
    for (const q of this.players) {
      if (q === p || !this.canBeHit(q)) continue;
      const d = dist(p.pos, q.pos);
      if (d > range || Math.abs(angleDiff(heading(sub(q.pos, p.pos)), p.facing)) > arc) continue;
      if (this.shieldFaces(q, p.pos)) {
        this.log('block', `${q.name} blocked ${p.name}'s sword`, 'good', [q.id, p.id], q.pos);
        this.disarm(p, q);
        return; // the blocked swing ends the attack
      }
      this.kill(q, p, 'sword');
    }
  }

  private shieldBash(p: Player) {
    for (const q of this.players) {
      if (q === p || q.ghost || (q.item !== 'sword' && q.item !== 'bow')) continue;
      if (dist(p.pos, q.pos) > BASH_RANGE + PLAYER_RADIUS) continue;
      if (Math.abs(angleDiff(heading(sub(q.pos, p.pos)), p.facing)) > BLOCK_ARC) continue;
      this.disarm(q, p);
    }
  }

  private stepArrows(dt: number) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      let gone = false;
      // Sub-steps so a fast arrow cannot skip over a player.
      const n = 4;
      const h = dt / n;
      for (let s = 0; s < n && !gone; s++) {
        a.pos = add(a.pos, scale(a.dir, ARROW_SPEED * h));
        a.y += a.vy * h - 0.5 * ARROW_GRAVITY * h * h;
        a.vy -= ARROW_GRAVITY * h;
        a.traveled += ARROW_SPEED * h;
        const ground = this.world.groundAt(a.pos);
        if (a.traveled > ARROW_MAX_RANGE * 1.6 || a.y < ground) gone = true; // stuck in the ground
        else if (a.y < ground + 4 && this.world.obstaclesNear(a.pos, 0.1).some((o) => dist(o.pos, a.pos) < o.radius)) gone = true;
        else if (this.shotNearPigeons(a)) gone = true;
        else {
          for (const q of this.players) {
            if (q.id === a.owner || !this.canBeHit(q) || dist(q.pos, a.pos) > ARROW_HIT_RADIUS) continue;
            const feet = this.world.groundAt(q.pos);
            if (a.y < feet || a.y > feet + PLAYER_HEIGHT) continue; // over their head
            if (a.stone) {
              gone = true; // a stone bounces off harmlessly
              break;
            }
            const shooter = this.player(a.owner);
            if (this.shieldFaces(q, sub(a.pos, a.dir))) {
              this.log('block', `${q.name} blocked an arrow${shooter ? ` from ${shooter.name}` : ''}`, 'good', [q.id, a.owner], q.pos);
            } else {
              this.kill(q, shooter, 'arrow');
            }
            gone = true;
            break;
          }
        }
      }
      if (gone) this.arrows.splice(i, 1);
    }
  }

  private kill(q: Player, by: Player | undefined, how: 'sword' | 'arrow') {
    q.ghost = true;
    q.item = null;
    q.quest = null;
    q.action = null;
    q.pickTarget = null;
    q.pickProgress = 0;
    q.sense = null;
    q.sprinting = false;
    q.stats.deaths++;
    let bonus = '';
    if (by) {
      by.stats.kills++;
      if (by.quest?.kind === 'devil') {
        by.quest.count++;
        this.award(by, PRESTIGE_PER_KILL);
        bonus = ` (+${PRESTIGE_PER_KILL})`;
      }
    }
    const verb = how === 'sword' ? 'cut down' : 'shot';
    this.log(
      'kill',
      `${by ? by.name : 'Someone'} ${verb} ${q.name}${bonus}. ${q.name} is a ghost now`,
      'bad',
      by ? [by.id, q.id] : [q.id],
      q.pos,
    );
  }

  private disarm(q: Player, by: Player) {
    q.item = null;
    q.action = null;
    if (q.quest) q.quest = null;
    by.stats.disarms++;
    let bonus = '';
    if (by.quest?.kind === 'angel') {
      by.quest.count++;
      this.award(by, PRESTIGE_PER_DISARM);
      bonus = ` (+${PRESTIGE_PER_DISARM})`;
    }
    this.log('disarm', `${by.name} disarmed ${q.name}${bonus}!`, 'good', [by.id, q.id], q.pos);
  }

  // ---- keep-up ------------------------------------------------------------------

  /** The keep-up field whose post the player stands at, if it can hand out a ball now. */
  servable(p: Player): BallField | undefined {
    if (p.ghost) return undefined;
    return this.fields.find(
      (f) => f.reserve > 0 && this.time >= f.freeAt && dist(p.pos, f.arena.center) <= BALL_SERVE_RANGE,
    );
  }

  /** The keep-up field a player is on (with some margin), if any. */
  fieldOf(p: Player): BallField | undefined {
    if (p.ghost) return undefined;
    return this.fields.find((f) => dist(p.pos, f.arena.center) <= f.arena.radius + 4);
  }

  /** A jump: up from the ground, back down under gravity. Only from standing on the ground. */
  private stepJump(p: Player, input: PlayerInput, dt: number) {
    if (input.jump && !p.ghost && p.jumpY === 0 && p.jumpVy === 0 && p.stamina >= JUMP_STAMINA) {
      p.jumpVy = JUMP_SPEED;
      p.jumpTouched = false;
      p.stamina -= JUMP_STAMINA;
      p.pickTarget = null;
      p.pickProgress = 0;
    }
    if (p.jumpY > 0 || p.jumpVy > 0) {
      p.jumpY += p.jumpVy * dt - 0.5 * JUMP_GRAVITY * dt * dt;
      p.jumpVy -= JUMP_GRAVITY * dt;
      if (p.jumpY <= 0 || p.ghost) {
        p.jumpY = 0;
        p.jumpVy = 0;
      }
    }
  }

  /** Whether a player may touch the ball now: alive, and not the one who touched it last. */
  canTouch(p: Player, b: Ball): boolean {
    return !p.ghost && p.id !== b.lastTouch;
  }

  /**
   * The post tosses a ball up, to come down just in front of whoever asked for it:
   * they jump into it to send it on. Its first touch pays nothing; the catch after it does.
   */
  private serve(f: BallField, p: Player) {
    const c = f.arena.center;
    const from = { ...c };
    const y = this.world.groundAt(c) + 2.2;
    const target = wrap(add(p.pos, scale(fromHeading(p.facing), BALL_TOSS_DIST)));
    const ty = this.world.groundAt(target) + BALL_CATCH_HEIGHT;
    const T = BALL_TOSS_TIME;
    const ball: Ball = {
      id: this.nextBallId++,
      pos: from,
      y,
      vel: scale(sub(target, from), 1 / T),
      vy: (ty - y + 0.5 * BALL_GRAVITY * T * T) / T,
      lastTouch: -1,
      streak: 0,
      target,
      earned: {},
    };
    f.balls.push(ball);
    f.reserve--;
    f.freeAt = this.time + BALL_DISPENSE_DELAY;
    p.pickTarget = null;
    p.pickProgress = 0;
    this.log('serve', `${p.name} got a keep-up ball (${f.reserve} left)`, 'info', [p.id], c);
  }
  private nextBallId = 1;

  /**
   * Sends the ball from a point toward a heading, to come down about BALL_PASS_DIST away.
   * The bounce scatters a little in direction and distance; the horizontal speed stays
   * the same, so a longer bounce also stays in the air longer.
   */
  private launch(b: Ball, from: Vec2, facing: number) {
    const dir = fromHeading(facing + this.rng.range(-BALL_SCATTER_ANGLE, BALL_SCATTER_ANGLE));
    const d = BALL_PASS_DIST * (1 + this.rng.range(-BALL_SCATTER_DIST, BALL_SCATTER_DIST));
    const target = wrap(add(from, scale(dir, d)));
    const ty = this.world.groundAt(target) + BALL_CATCH_HEIGHT;
    const T = BALL_FLIGHT * (d / BALL_PASS_DIST);
    b.pos = { ...from };
    b.vel = scale(dir, d / T);
    b.vy = (ty - b.y + 0.5 * BALL_GRAVITY * T * T) / T;
    b.target = target;
  }

  private stepField(f: BallField, dt: number) {
    for (const b of [...f.balls]) this.stepBall(f, b, dt);
    // An empty post moves somewhere else, with a full reserve.
    if (f.reserve <= 0 && f.balls.length === 0) {
      const a = this.findFieldSite(this.rng);
      if (!a) return;
      const from = f.arena.center;
      f.arena = a;
      f.reserve = BALL_RESERVE;
      f.freeAt = this.time + BALL_DISPENSE_DELAY;
      this.log('post', `A keep-up post ran out of balls and moved ${Math.round(dist(from, a.center))} m`, 'info', [], a.center);
    }
  }

  private stepBall(f: BallField, b: Ball, dt: number) {
    b.pos = wrap(add(b.pos, scale(b.vel, dt)));
    b.y += b.vy * dt - 0.5 * BALL_GRAVITY * dt * dt;
    b.vy -= BALL_GRAVITY * dt;
    // A falling ball touches the nearest player who may touch it and can reach it.
    if (b.vy < 0) {
      let best: Player | undefined;
      let bestD = PLAYER_RADIUS + BALL_TOUCH_RADIUS;
      for (const p of this.players) {
        // Only in the air, and one ball per jump.
        if (!this.canTouch(p, b) || p.jumpY < JUMP_MIN_HEIGHT || p.jumpTouched) continue;
        const d = dist(p.pos, b.pos);
        if (d > bestD) continue;
        const above = b.y - this.world.groundAt(p.pos) - p.jumpY;
        if (above < 0.2 || above > BALL_REACH) continue;
        best = p;
        bestD = d;
      }
      if (best) {
        best.jumpTouched = true;
        this.catchBall(b, best);
        return;
      }
    }
    if (b.y <= this.world.groundAt(b.pos) + 0.15) this.dropBall(f, b);
  }

  /** A catch pays the passer and the catcher the same, then the ball flies on where the catcher faces. */
  private catchBall(b: Ball, p: Player) {
    // A ball fresh from the post: the first touch sends it on, and pays nothing yet.
    if (b.lastTouch < 0) {
      b.lastTouch = p.id;
      this.launch(b, p.pos, p.facing);
      this.log('serve', `${p.name} served a keep-up ball`, 'info', [p.id], b.pos);
      return;
    }
    const passer = this.player(b.lastTouch);
    const mult = ballMultiplier(b.streak);
    const pts = PRESTIGE_PER_PASS * mult;
    b.streak++;
    p.prestige += pts;
    b.earned[p.id] = (b.earned[p.id] ?? 0) + pts;
    if (passer) {
      passer.prestige += pts;
      b.earned[passer.id] = (b.earned[passer.id] ?? 0) + pts;
    }
    const x = mult > 1 ? ` ×${mult}` : '';
    this.log(
      'pass',
      passer ? `${passer.name} → ${p.name}: +${pts} each${x}` : `${p.name} caught the ball (+${pts})`,
      'good',
      passer ? [p.id, passer.id] : [p.id],
      b.pos,
    );
    b.lastTouch = p.id;
    this.launch(b, p.pos, p.facing);
  }

  private dropBall(f: BallField, b: Ball) {
    f.balls.splice(f.balls.indexOf(b), 1);
    const n = b.streak;
    const others = Object.keys(b.earned).map(Number).filter((id) => id !== b.lastTouch);
    this.log(
      'drop',
      n === 0 ? 'A keep-up ball dropped before anyone caught it' : `A keep-up ball dropped after ${n} catch${n === 1 ? '' : 'es'}`,
      'info',
      [b.lastTouch, ...others],
      b.pos,
    );
  }

  /** Open, dry and fairly flat ground with no trees near the post, away from hunts and other fields. */
  private findFieldSite(rng: Rng, near?: Vec2): Arena | null {
    const w = this.world;
    const r = BALL_FIELD_RADIUS;
    const lim = w.halfSize - r - 8;
    for (let attempt = 0; attempt < 1500; attempt++) {
      const relax = attempt > 1000;
      const c =
        near && attempt < 500
          ? wrap(add(near, scale(fromHeading(rng.range(0, Math.PI * 2)), rng.range(25, 70))))
          : v(rng.range(-lim, lim), rng.range(-lim, lim));
      if (Math.abs(c.x) > lim || Math.abs(c.z) > lim) continue;
      if (w.blocked(c) || w.streamDistAt(c) < r * 0.6) continue;
      if (w.obstaclesNear(c, relax ? 3 : 6).length > 0) continue;
      // A field is open grass: few bushes to run around.
      if (w.bushesNear(c, r * 0.8).length > (relax ? 8 : 2)) continue;
      let lo = Infinity;
      let hi = -Infinity;
      let wet = false;
      for (let k = 0; k < 12; k++) {
        const q = add(c, scale(fromHeading((k / 12) * Math.PI * 2), r * 0.8));
        if (w.isWater(q)) wet = true;
        const h = w.terrainAt(q.x, q.z);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      if (wet || hi - lo > (relax ? 6 : 3.5)) continue;
      if (this.hunts.some((h) => dist(c, h.arena.center) < h.arena.radius + r + 8)) continue;
      if (this.ranges.some((s) => dist(c, s.arena.center) < s.arena.radius + r + 8)) continue;
      if (this.fields.some((f) => dist(c, f.arena.center) < r * 2 + 30)) continue;
      return { id: this.nextArenaId++, center: c, radius: r };
    }
    return null;
  }

  // ---- the flower hunts ------------------------------------------------------

  startGame(spot: HuntSpot, starter: Player) {
    const id = this.nextGameId++;
    const flowerIds = this.spawnFlowers(spot.arena, id);
    spot.game = {
      id,
      arenaId: spot.arena.id,
      startedBy: starter.id,
      timeLeft: GAME_DURATION,
      flowerIds,
      picks: {},
      picked: 0,
      trampled: 0,
      emptyTime: 0,
    };
    starter.stats.games++;
    this.log('claim', `${starter.name} started a flower hunt`, 'info', [starter.id], spot.arena.center);
  }

  private spawnFlowers(a: Arena, gameId: number): number[] {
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
        pos = this.openSpot(a);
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

  private openSpot(arena: Arena): Vec2 {
    const w = this.world;
    for (let attempt = 0; attempt < 200; attempt++) {
      const a = this.rng.range(0, Math.PI * 2);
      const r = 2.5 + Math.sqrt(this.rng.next()) * (arena.radius - 4);
      const p = wrap(add(arena.center, scale(fromHeading(a), r)));
      if (w.blocked(p) || w.obstaclesNear(p, 0.8).length > 0) continue;
      if (w.bushesNear(p, 2).some((b) => dist(b.pos, p) < b.radius + 0.6)) continue;
      if (this.flowers.some((f) => f.state === 'growing' && dist(f.pos, p) < 2.5)) continue;
      return p;
    }
    return wrap(add(arena.center, v(1.5, 0)));
  }

  private updateGame(h: HuntSpot, dt: number) {
    const g = h.game;
    if (!g) return;
    g.timeLeft -= dt;
    const anyone = this.players.some((p) => !p.ghost && dist(p.pos, h.arena.center) <= h.arena.radius + 4);
    g.emptyTime = anyone ? 0 : g.emptyTime + dt;
    const remaining = g.flowerIds.filter((id) => this.flower(id)!.state === 'growing').length;
    if (g.emptyTime >= ABANDON_SECONDS) this.endGame(h, 'abandoned');
    else if (remaining === 0) this.endGame(h, 'cleared');
    else if (g.timeLeft <= 0) this.endGame(h, 'time');
  }

  endGame(h: HuntSpot, reason: EndReason) {
    const g = h.game;
    if (!g) return;
    for (const id of g.flowerIds) {
      const f = this.flower(id)!;
      if (f.state === 'growing') f.state = 'withered';
    }
    const result: GameResult = {
      sport: 'flowers',
      gameId: g.id,
      arenaId: h.arena.id,
      center: { ...h.arena.center },
      startedBy: g.startedBy,
      picks: { ...g.picks },
      picked: g.picked,
      trampled: g.trampled,
      reason,
      endedAt: this.time,
    };
    this.results.push(result);
    h.game = null;
    h.freeAt = this.time + ARENA_REST_SECONDS;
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
      `A flower hunt ended, ${why}: ${g.picked} picked, ${g.trampled} trampled` +
        (top ? `. Most flowers: ${top.name} (${best[1]})` : ''),
      'info',
      Object.keys(g.picks).map(Number),
      h.arena.center,
    );
    this.moveArena(h);
  }

  /** A hunt spot moves somewhere else in the landscape after its hunt. */
  moveArena(h: HuntSpot) {
    const from = h.arena;
    const next =
      this.findHuntSite(from.center, 55, 120, h) ??
      this.findHuntSite(from.center, 30, 220, h) ??
      this.findHuntSite(from.center, 30, this.world.halfSize * 2.8, h);
    if (!next) return;
    h.arena = next;
    // A totem that now stands in the new hunt area moves out of the way.
    for (const t of this.totems) {
      if (dist(t.pos, next.center) < next.radius + 6) t.pos = this.findTotemSpot();
    }
    const d = Math.round(dist(from.center, next.center));
    this.log('arena', `A new flower hunt spot appeared ${d} m ${compassDir(from.center, next.center)} of the last one`, 'info', [], next.center);
  }

  /** A site for a hunt spot that keeps its distance from the other spots. */
  private findHuntSite(near: Vec2, minDist: number, maxDist: number, self?: HuntSpot): Arena | null {
    for (let attempt = 0; attempt < 200; attempt++) {
      const a = this.world.findArenaSite(this.rng, near, minDist, maxDist, this.nextArenaId);
      if (!a) return null;
      if (this.hunts.some((h) => h !== self && dist(h.arena.center, a.center) < h.arena.radius + a.radius + 15)) continue;
      // The map is nearly full of hunt spots, so a hunt area may overlap a keep-up field;
      // only the markers keep apart. Arenas stay open, so a rally can run through a hunt.
      if (this.fields.some((f) => dist(f.arena.center, a.center) < 12)) continue;
      if (this.ranges.some((r) => dist(r.arena.center, a.center) < (r.arena.radius + a.radius) * 0.65)) continue;
      this.nextArenaId++;
      return a;
    }
    return null;
  }

  /** Whether a position is in any hunt or shoot area. */
  inArena(p: Vec2) {
    return this.hunts.some((h) => insideArena(h.arena, p)) || this.ranges.some((r) => insideArena(r.arena, p));
  }

  // ---- the pigeon shoots -----------------------------------------------------

  startShoot(spot: ShootSpot, starter: Player) {
    const id = this.nextGameId++;
    const w = this.world;
    const trees = w.treesNear(spot.arena.center, spot.arena.radius - 2).map((t) => w.trees.indexOf(t));
    // Shuffle, then seat the pigeons around the trees, at most two per tree.
    for (let i = trees.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i + 1);
      [trees[i], trees[j]] = [trees[j], trees[i]];
    }
    const count = Math.min(PIGEONS_PER_SHOOT, trees.length * 2);
    const pigeonIds: number[] = [];
    for (let i = 0; i < count; i++) {
      const tree = trees[i % trees.length];
      const perch = w.perchSpot(w.trees[tree], this.rng.range(0, Math.PI * 2));
      const pg: Pigeon = {
        id: this.nextPigeonId++,
        gameId: id,
        state: 'perched',
        pos: perch.pos,
        y: perch.y,
        tree,
        from: perch,
        to: perch,
        flyStart: 0,
        flyEnd: 0,
        leaving: false,
        by: null,
        hitAt: 0,
      };
      this.pigeons.push(pg);
      pigeonIds.push(pg.id);
    }
    spot.game = {
      id,
      arenaId: spot.arena.id,
      startedBy: starter.id,
      timeLeft: SHOOT_DURATION,
      pigeonIds,
      trees,
      hits: {},
      earned: {},
      hit: 0,
      fled: 0,
      emptyTime: 0,
    };
    starter.stats.games++;
    this.log('claim', `${starter.name} started a pigeon shoot`, 'info', [starter.id], spot.arena.center);
    this.borrowCatapult(starter);
  }

  /** Anyone without gear can borrow a catapult at a running shoot's marker. */
  borrowCatapult(p: Player) {
    if (p.item) return;
    p.item = 'catapult';
    p.action = null;
    p.readyAt = this.time + 0.3;
    p.pickTarget = null;
    p.pickProgress = 0;
  }

  private shootById(gameId: number): ShootGame | undefined {
    return this.ranges.find((r) => r.game?.id === gameId)?.game ?? undefined;
  }

  /** Moves flying pigeons along; they land on their next tree, or are gone when they leave. */
  private stepPigeons() {
    for (const pg of this.pigeons) {
      if (pg.state !== 'flying') continue;
      if (this.time < pg.flyEnd) {
        const at = pigeonAt(pg, this.time);
        pg.pos = at.pos;
        pg.y = at.y;
        continue;
      }
      if (pg.leaving) {
        pg.state = 'fled';
        const g = this.shootById(pg.gameId);
        if (g) g.fled++;
      } else {
        pg.state = 'perched';
        pg.pos = { ...pg.to.pos };
        pg.y = pg.to.y;
      }
    }
  }

  /**
   * Startles a perched pigeon. It flies to another tree in the shoot area, or (now
   * and then, or if there is nowhere else to go) leaves for good.
   */
  private flush(pg: Pigeon): boolean {
    if (pg.state !== 'perched') return false;
    const g = this.shootById(pg.gameId);
    const w = this.world;
    const from: Perch = { pos: { ...pg.pos }, y: pg.y };
    const others = g ? g.trees.filter((t) => t !== pg.tree) : [];
    let to: Perch;
    if (!g || others.length === 0 || this.rng.next() < PIGEON_FLEE_CHANCE) {
      const r = this.ranges.find((x) => x.game === g);
      const away = r ? norm(sub(pg.pos, r.arena.center)) : fromHeading(this.rng.range(0, Math.PI * 2));
      const dir = fromHeading(heading(away) + this.rng.range(-0.8, 0.8));
      to = { pos: add(pg.pos, scale(dir, 60)), y: pg.y + 16 };
      pg.leaving = true;
    } else {
      // Rather a tree some way off: a pigeon does not settle right next to the danger.
      const far = others.filter((t) => dist(w.trees[t].pos, pg.pos) > 6);
      pg.tree = this.rng.pick(far.length ? far : others);
      to = w.perchSpot(w.trees[pg.tree], this.rng.range(0, Math.PI * 2));
    }
    pg.state = 'flying';
    pg.from = from;
    pg.to = to;
    pg.flyStart = this.time;
    pg.flyEnd = this.time + Math.max(1.2, dist(from.pos, to.pos) / PIGEON_SPEED);
    return true;
  }

  /** Flushes every perched pigeon within r of a point (in 3D), and logs it once. */
  private flushNear(at: Vec2, y: number, r: number, cause: Player | undefined) {
    let n = 0;
    for (const pg of this.pigeons) {
      if (pg.state !== 'perched' || Math.hypot(dist(pg.pos, at), pg.y - y) > r) continue;
      if (this.flush(pg)) n++;
    }
    if (n > 0) this.log('flush', `${n} pigeon${n === 1 ? '' : 's'} flew up`, 'info', cause ? [cause.id] : [], at);
  }

  /** Sprinting nearby, or walking right under their tree, flushes perched pigeons. */
  private startlePigeons() {
    for (const r of this.ranges) {
      if (!r.game) continue;
      for (const p of this.players) {
        if (p.ghost || dist(p.pos, r.arena.center) > r.arena.radius + STARTLE_SPRINT) continue;
        const reach = p.sprinting ? STARTLE_SPRINT : len(p.vel) > 1.5 ? STARTLE_WALK : 1.2;
        let n = 0;
        for (const id of r.game.pigeonIds) {
          const pg = this.pigeon(id);
          if (pg?.state === 'perched' && dist(pg.pos, p.pos) <= reach && this.flush(pg)) n++;
        }
        if (n > 0) this.log('flush', `${p.name} startled ${n} pigeon${n === 1 ? '' : 's'}`, 'info', [p.id], p.pos);
      }
    }
  }

  /** A shot in flight: hits a pigeon it touches, and flushes those it only passes close to. */
  private shotNearPigeons(a: Arrow): boolean {
    for (const pg of this.pigeons) {
      if (pg.state !== 'perched' && pg.state !== 'flying') continue;
      if (Math.abs(wrapDelta(pg.pos.x - a.pos.x)) > STARTLE_SHOT || Math.abs(wrapDelta(pg.pos.z - a.pos.z)) > STARTLE_SHOT) continue;
      const d = Math.hypot(dist(pg.pos, a.pos), pg.y - a.y);
      if (d <= PIGEON_HIT_RADIUS) {
        this.hitPigeon(pg, this.player(a.owner));
        return true;
      }
      // A near miss startles it once the shot has gone past (not on its way in).
      const passed = wrapDelta(pg.pos.x - a.pos.x) * a.dir.x + wrapDelta(pg.pos.z - a.pos.z) * a.dir.z < 0;
      if (passed && d <= STARTLE_SHOT && pg.state === 'perched') this.flushNear(pg.pos, pg.y, 0.1, this.player(a.owner));
    }
    return false;
  }

  private hitPigeon(pg: Pigeon, by: Player | undefined) {
    const flying = pg.state === 'flying';
    pg.state = 'hit';
    pg.hitAt = this.time;
    pg.by = by?.id ?? null;
    const g = this.shootById(pg.gameId);
    let bonus = '';
    if (by) {
      const pay = flying ? PRESTIGE_PER_FLYING_PIGEON : PRESTIGE_PER_PIGEON;
      this.award(by, pay);
      by.stats.pigeons++;
      bonus = ` (+${pay})`;
      if (g) {
        g.hits[by.id] = (g.hits[by.id] ?? 0) + 1;
        g.earned[by.id] = (g.earned[by.id] ?? 0) + pay;
      }
    }
    if (g) g.hit++;
    this.log('pigeon', `${by ? by.name : 'Someone'} hit a ${flying ? 'flying ' : ''}pigeon${bonus}`, 'good', by ? [by.id] : [], pg.pos, pg.y);
    // The thud sends the pigeons nearby flying.
    this.flushNear(pg.pos, pg.y, STARTLE_HIT, by);
  }

  /** A borrowed catapult goes back when you leave the shoot area, or when its shoot is over. */
  private returnCatapults() {
    for (const p of this.players) {
      if (p.item !== 'catapult') continue;
      const inShoot = this.ranges.some((r) => r.game && dist(p.pos, r.arena.center) <= r.arena.radius + CATAPULT_LEASH);
      if (inShoot) continue;
      p.item = null;
      p.action = null;
    }
  }

  private updateShoot(r: ShootSpot, dt: number) {
    const g = r.game;
    if (!g) return;
    g.timeLeft -= dt;
    const anyone = this.players.some((p) => !p.ghost && dist(p.pos, r.arena.center) <= r.arena.radius + 4);
    g.emptyTime = anyone ? 0 : g.emptyTime + dt;
    const remaining = g.pigeonIds.some((id) => {
      const pg = this.pigeon(id);
      return !!pg && (pg.state === 'perched' || (pg.state === 'flying' && !pg.leaving));
    });
    if (g.emptyTime >= ABANDON_SECONDS) this.endShoot(r, 'abandoned');
    else if (!remaining) this.endShoot(r, 'cleared');
    else if (g.timeLeft <= 0) this.endShoot(r, 'time');
  }

  endShoot(r: ShootSpot, reason: EndReason) {
    const g = r.game;
    if (!g) return;
    this.results.push({
      sport: 'pigeons',
      gameId: g.id,
      arenaId: r.arena.id,
      center: { ...r.arena.center },
      startedBy: g.startedBy,
      picks: { ...g.hits },
      earned: { ...g.earned },
      picked: g.hit,
      trampled: g.fled,
      reason,
      endedAt: this.time,
    });
    r.game = null;
    r.freeAt = this.time + ARENA_REST_SECONDS;
    for (let i = this.pigeons.length - 1; i >= 0; i--) {
      if (this.pigeons[i].gameId === g.id) this.pigeons.splice(i, 1);
    }
    const why = reason === 'abandoned' ? 'everyone left the area' : reason === 'cleared' ? 'no pigeons left' : "time's up";
    const best = Object.entries(g.hits).sort((a, b) => b[1] - a[1])[0];
    const top = best ? this.player(Number(best[0])) : undefined;
    this.log(
      'end',
      `A pigeon shoot ended, ${why}: ${g.hit} hit, ${g.fled} flew off` + (top ? `. Best shot: ${top.name} (${best[1]})` : ''),
      'info',
      Object.keys(g.hits).map(Number),
      r.arena.center,
    );
    this.returnCatapults();
    this.moveRange(r);
  }

  /** A shoot spot moves to another patch of trees after its shoot. */
  moveRange(r: ShootSpot) {
    const from = r.arena;
    const next = this.findShootSite(from.center, 55, 140, r) ?? this.findShootSite(from.center, 30, 260, r);
    if (!next) return;
    r.arena = next;
    for (const t of this.totems) {
      if (dist(t.pos, next.center) < next.radius * 0.6) t.pos = this.findTotemSpot();
    }
    const d = Math.round(dist(from.center, next.center));
    this.log('arena', `A new pigeon shoot appeared ${d} m ${compassDir(from.center, next.center)} of the last one`, 'info', [], next.center);
  }

  /** A site for a shoot spot that keeps its distance from hunt spots and other shoot spots. */
  private findShootSite(near: Vec2, minDist: number, maxDist: number, self?: ShootSpot): Arena | null {
    for (let attempt = 0; attempt < 120; attempt++) {
      const a = this.world.findShootSite(this.rng, near, minDist, maxDist, this.nextArenaId);
      if (!a) return null;
      // Big shoot areas may overlap the edge of a flower hunt area, but the markers stay well apart.
      if (this.hunts.some((h) => dist(h.arena.center, a.center) < (h.arena.radius + a.radius) * 0.65)) continue;
      if (this.ranges.some((r) => r !== self && dist(r.arena.center, a.center) < r.arena.radius + a.radius + 15)) continue;
      // A shoot needs trees and a keep-up field is open grass, so they barely overlap; keep the markers apart.
      if (this.fields.some((f) => dist(f.arena.center, a.center) < 15)) continue;
      this.nextArenaId++;
      return a;
    }
    return null;
  }
}

