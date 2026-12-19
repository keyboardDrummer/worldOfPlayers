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
  SEEK_ARRIVE,
  SENSE_COST,
  SENSE_REVEAL_SECONDS,
  STAMINA_REGEN,
  SeekKind,
  Skills,
  WALK_SPEED,
  hiddenSightRange,
  pigeonSightRange,
  seekCost,
  seekDuration,
  friendSenseDuration,
  senseMax,
  senseRange,
  senseRegen,
  sightFactor,
  sightRange,
  sprintSpeed,
  staminaMax,
  totemSightRange,
} from './skills';
import { BLIND_SPOT_ANGLE, PLAYER_RADIUS } from './constants';
import { Arena, World, insideArena } from './world';
import { Outfit, Slot, Wardrobe, cosmetic, price, sanitizeWardrobe, withArticle } from './cosmetics';
import { FREE_TRACK, track } from './tracks';
import {
  DROPPED_SECONDS,
  GRAB_RANGE,
  WEAPON_SURVIVAL,
  BASH_RANGE,
  BASH_DELAY,
  BLOCK_ARC,
  BLOCK_COOLDOWN,
  BLOCK_TIME,
  BOW_SHOT,
  SHIELD_SPEED,
  WEAPON_SHACK_COUNT,
  WEAPON_SHACK_RANGE,
  WEAPONS,
  Weapon,
  shotStats,
  weaponClass,
  weaponSpec,
  weaponWithArticle,
} from './weapons';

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
export const HUNT_SPOTS = 6;

// ---- totems, quests and combat ------------------------------------------------
export const TOTEM_RANGE = 2.5;
export const QUEST_SECONDS = 60;
/** Weapons are bought at weapon shacks and lost on death. A devil's quest pays for every kill while it runs. */
export const PRESTIGE_PER_KILL = 40;
/** An angel's quest pays for killing a devil (someone on a devil's quest): fewer to find, and they fight back. */
export const PRESTIGE_PER_DEVIL = 60;
/** A devil or angel totem returns somewhere else this long after its quest was taken. */
export const QUEST_TOTEM_RESPAWN = 15;
/** A revival totem disappears when its last charge is used and appears somewhere else after this long. */
export const REVIVE_TOTEM_RESPAWN = 3;
/** Devils outnumber angels: fights should be common. The revival totems are counted from the map's area (see reviveTotemCount). */
export const TOTEM_COUNTS: Record<'devil' | 'angel' | 'survival' | 'judge', number> = { devil: 4, angel: 2, survival: 2, judge: 2 };
/**
 * How far, on average, a ghost is from the nearest revival totem. The map's area sets the number of revival
 * totems: a ghost at a random spot is about 0.44 * sqrt(area / count) from the nearest one that is there
 * (measured: on a perfect grid it would be 0.38, but a new totem takes the best of a few random spots, and
 * some are respawning). So count = 0.44² * area / distance².
 */
export const REVIVE_DISTANCE = 40;
export const reviveTotemCount = (area: number) => Math.max(1, Math.round((0.44 * 0.44 * area) / (REVIVE_DISTANCE * REVIVE_DISTANCE)));
/**
 * K: the charges a new revival totem gets, against the ghosts that walk to it during one ghost's walk. The ghosts
 * on the map divided by the revival totems is about that number (Little's law), so a new totem gets
 * ceil(K * ghosts / totems) charges, at least one. If ghosts were spread evenly, K = 1.5 would have a ghost walk
 * to 1.5 totems on average; but the ghosts of a fight all head for the same totem at once, so it takes more.
 * Tuned with `npm run tune:revive` (bot games of 10, 30 and 60 bots): K = 12 gave 1.4 to 1.7 totems walked to
 * per revival, against 1.5 to 2.2 for K = 3; with revenge and everyone armed from the start, 1.3 to 1.4 (since weapons must be bought: not retuned). Retune when ghost speed, the map or the bots' choice of totem change.
 */
export const REVIVE_CHARGE_FACTOR = 12;
/** The ghost count for the charges is averaged over about this long, so a big fight does not swing it. */
export const GHOST_AVERAGE_SECONDS = 45;
export const reviveCharges = (ghosts: number, totems: number, k = REVIVE_CHARGE_FACTOR) =>
  Math.max(1, Math.ceil((k * ghosts) / Math.max(1, totems)));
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

// ---- revenge --------------------------------------------------------------------
/**
 * A ghost who was killed can take revenge: at a judge totem it comes back to life
 * with a revenge quest on its killer, who is the only one it earns for. Sixth sense
 * (Q) then points to the killer for a while. Killing them pays a big reward, and
 * nobody gets revenge for a revenge kill.
 * Judge totems belong to the ghost world: only ghosts see them, they are fewer than
 * devil totems (see TOTEM_COUNTS), and they have no charges: they never run out or move.
 */
export const REVENGE_SECONDS = 300;
export const REVENGE_REWARD = 250;
/** How long the Sixth sense compass to your killer lasts. */
export const REVENGE_COMPASS_SECONDS = 8;

// ---- survival --------------------------------------------------------------------
/**
 * A survival is entered as a group: someone starts it at a survival totem, and
 * when the gathering countdown runs out everyone alive and without a quest who
 * stands within SURVIVAL_RANGE of the totem is in. For as long as they stay
 * alive the members earn Prestige; everyone else earns a big bounty for killing
 * one. Every so often the survivors light up for all to see, so they can be hunted.
 */
export const SURVIVAL_SECONDS = 300;
export const SURVIVAL_GATHER_SECONDS = 15;
/** The call for a survival is heard this far away. */
export const SURVIVAL_CALL_RANGE = 70;
/** Who stands this close to the totem when the countdown runs out is in the group. */
export const SURVIVAL_RANGE = 6;
/** Every member alive is paid SURVIVAL_PAY this often. */
export const SURVIVAL_PAY_INTERVAL = 10;
export const SURVIVAL_PAY = 10;
/** Killing a survivor pays this, to anyone but a member of the same group. */
export const SURVIVAL_BOUNTY = 120;
/** Survivors light up for everyone this often, for this long (and once at the start). */
export const SURVIVAL_REVEAL_INTERVAL = 45;
export const SURVIVAL_REVEAL_SECONDS = 6;
/** A survival totem comes back somewhere else this long after its survival started. */
export const SURVIVAL_TOTEM_RESPAWN = 120;

// ---- rituals and duels ------------------------------------------------------
/**
 * A ritual is performed standing still: moving, attacking, jumping or using
 * something breaks it off, and so does dying. It leaves you open while it lasts.
 */
export const DUEL_RITUAL_SECONDS = 3;
/** During a duel, a shorter ritual shows a compass to your opponent, very briefly. */
export const COMPASS_RITUAL_SECONDS = 2;
export const DUEL_COMPASS_SECONDS = 3;
/** The devil finding ritual: keep still this long, and a compass points to the nearest devil for a while. */
export const DEVIL_RITUAL_SECONDS = 3;
export const DEVIL_COMPASS_SECONDS = 10;
/** Anyone but a devil is warned when a living devil is this close (seen or not). */
export const DEVIL_WARN_RANGE = 35;
/** A duel lasts this long; when it runs out nobody wins. */
export const DUEL_SECONDS = 600;
/**
 * Whoever kills the other in a duel takes this much Prestige from them: the loser
 * loses what the winner gains, so a duel is zero sum. (Coins are not touched.)
 */
export const DUEL_STAKE = 150;

// ---- sneaking ---------------------------------------------------------------------
/**
 * Anyone can sneak: slower, and only seen by someone who keeps looking right at you.
 * You are spotted once you have been near the middle of their view for SPOT_SECONDS in a row,
 * and they lose you SPOT_GRACE seconds after you leave it. "Near the middle" is how far
 * off their line of sight you are, in meters, so the further away, the more precisely they
 * must look. Standing still hides you better, and better still by a tree or inside a bush.
 * Attacking gives you away. These widths are for a viewer with an average Sight (rank 4); see sightFactor.
 */
export const SNEAK_SPEED = 0.8;
/** Walking or sprinting backwards (against your facing) goes at this share of the speed. */
export const BACKWARD_SPEED = 0.95;
export const SNEAK_WIDTH_MOVING = 2;
export const SNEAK_WIDTH_STILL = 1.2;
export const SNEAK_WIDTH_TREE = 0.8;
export const SNEAK_WIDTH_BUSH = 0.5;
export const SPOT_SECONDS = 3;
export const SPOT_GRACE = 1.5;
/** Nobody hidden is spotted from further than this. */
export const SPOT_RANGE = 60;
/** The cosine of how far to the side you can see: everywhere but the blind spot behind you. */
const VIEW_COS = Math.cos(Math.PI - BLIND_SPOT_ANGLE / 2);
/** Standing still counts after this long. */
export const STILL_SECONDS = 0.6;
/** Within this of a trunk's edge counts as near a tree. */
export const TREE_COVER = 1.5;
export type Cover = 'bush' | 'tree';

/**
 * Sword combo: a slash from the right, a backhand from the left, then an overhead
 * finisher with more reach. The first swing is raised longest (the telegraph); a
 * follow-up pressed soon after a strike comes faster. Each strike lunges forward.
 */
export const SWORD_WINDUP = 0.3;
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
export const BOW_DRAW = BOW_SHOT.draw;
export const BOW_COOLDOWN = BOW_SHOT.cooldown;
/** Arrows fly in an arc under gravity, aimed to come down at the chosen distance. (A longbow's and a crossbow's fly faster: see weapons.ts.) */
export const ARROW_SPEED = BOW_SHOT.speed;
export const ARROW_GRAVITY = 9.8;
export const ARROW_MIN_RANGE = 6;
export const ARROW_MAX_RANGE = BOW_SHOT.maxRange;
export const ARROW_DEFAULT_RANGE = 25;
/** Arrows start at this height above the archer's feet. */
export const ARROW_LAUNCH_HEIGHT = 1.3;
export const ARROW_HIT_RADIUS = 0.55;
/** Body height an arrow can hit. */
export const PLAYER_HEIGHT = 1.8;

// ---- pigeon shoots --------------------------------------------------------------
/** How many pigeon shoot spots exist at once. Each moves after its shoot ends. */
export const SHOOT_SPOTS = 6;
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
export const BALL_FIELDS = 6;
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
/** How long a jump keeps you in the air, in seconds. */
export const JUMP_AIR_TIME = (2 * JUMP_SPEED) / JUMP_GRAVITY;

/** Moves a jumping player on by dt: up, then back down under gravity until they land. */
export function stepFall(p: { jumpY: number; jumpVy: number; ghost: boolean }, dt: number) {
  if (!(p.jumpY > 0) && !(p.jumpVy > 0)) return;
  p.jumpY += p.jumpVy * dt - 0.5 * JUMP_GRAVITY * dt * dt;
  p.jumpVy -= JUMP_GRAVITY * dt;
  if (p.jumpY <= 0 || p.ghost) {
    p.jumpY = 0;
    p.jumpVy = 0;
  }
}

export type TotemKind = 'devil' | 'angel' | 'revive' | 'survival' | 'judge';
/** The ghost world's totems: revival and judge totems. Only ghosts see them, and the living walk through them. */
export const ghostOnly = (kind: TotemKind) => kind === 'revive' || kind === 'judge';
export type { Weapon };
export { BASH_RANGE, BLOCK_ARC, BLOCK_TIME, BLOCK_COOLDOWN, SHIELD_SPEED, WEAPON_SHACK_RANGE };
export type Item = Weapon | 'catapult';
export type Sport = 'flowers' | 'pigeons';
export type QuestKind = 'devil' | 'angel' | 'revenge' | 'survival';
/** The rituals: look for a duel, (during one) sense where your opponent is, or find the nearest devil. */
export type RitualKind = 'duel' | 'compass' | 'devil';

export const TRAMPLE_RADIUS = 0.6;

export interface PlayerInput {
  /** Desired move direction in world space, length 0..1. */
  move: Vec2;
  sprint: boolean;
  /** Held: start a hunt at a marker, take a totem's quest, revive, or pick a flower. */
  interact: boolean;
  /** Pressed this tick: use Sixth sense on the nearest flower (a ghost: on the way to a revival totem). */
  sense: boolean;
  /** Pressed this tick: cast the totem finding spell for this kind of totem. */
  seek?: SeekKind;
  /** Pressed this tick: sense which of these players (by friend tag, see friends.ts) are in the game, and where. */
  senseFriends?: string[];
  /** Pressed this tick: attack with the weapon, or raise the shield. */
  use: boolean;
  /** Held down: keep the shield raised for as long as it is held. */
  hold?: boolean;
  /** Pressed this tick: jump. */
  jump?: boolean;
  /** Direction to attack or block in (radians); defaults to the facing. */
  aim?: number;
  /** How far away a bow or catapult shot should come down (meters). */
  aimDist?: number;
  /** The height (above sea level) the shot should be at when it gets there. Defaults to chest height. */
  aimY?: number;
  /** Optional facing override (radians). */
  face?: number;
  /** Held: sneak (slower, and only seen up close). */
  sneak?: boolean;
  /**
   * Pressed this tick: start a ritual, or stop looking for a duel. With 'duel',
   * duelFriends limits the match to these players (by friend tag): friends only.
   */
  ritual?: RitualKind | 'stop';
  duelFriends?: string[];
  /** Pressed this tick, at a shop: buy this item (and put it on). */
  buy?: string;
  /** Pressed this tick, at a shop: put on this item you own, or take it off if you wear it. */
  wear?: string;
  /** Pressed this tick, at a weapon shack: buy this weapon (it replaces what you carry). */
  arm?: Weapon;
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
  /** Kills (devil), devils killed (angel) or Prestige earned (survival) so far. */
  count: number;
  /** A survival's group: the same for all its members. */
  group?: string;
  /** During a survival: the next payment is due at this time. */
  payAt?: number;
  /** During a survival: everyone can see where this survivor is until this time; the next time that happens. */
  revealUntil?: number;
  revealAt?: number;
  /** The killer a revenge is on (player id). */
  foe?: number;
  /** During a revenge: the compass to the killer shows until this time. */
  compassUntil?: number;
}

/**
 * A duel runs in the background: it is no quest, so during one you can still take a
 * quest, go to a pigeon shoot, a flower hunt or a keep-up field, or join a survival.
 */
export interface Duel {
  /** The opponent (player id). */
  foe: number;
  until: number;
  /** The compass to the opponent shows until this time. */
  compassUntil: number;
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
  /** The Sixth sense bar: uses cost some of it, and it refills over time. */
  senseEnergy: number;
  sneaking: boolean;
  /** How long the player has been standing still. */
  stillFor: number;
  /** Cover the player is in (only counts while sneaking and standing still). */
  cover: Cover | null;
  /**
   * Hidden: others spot this player only by looking within this many meters of them (for an
   * average Sight), long enough; null: seen by everyone.
   */
  hideWidth: number | null;
  /** Hidden players near the middle of this player's view, and since when (sim time). */
  watching: Record<number, number>;
  /** Hidden players this player spotted and then looked away from: still seen until the given time. */
  spotted: Record<number, number>;
  /** Flower revealed by Sixth sense, until the given sim time. */
  sense: { flowerId: number | null; until: number } | null;
  /** The totem finding spell: a compass to the nearest totem of a kind (null: none there right now), until the given time. */
  seek: { kind: SeekKind; totemId: number | null; until: number } | null;
  /** A human's friend tag (a hash of their friend code), so friends can sense them; null for AI players. */
  tag: string | null;
  /** Sixth sense on your friends: the players found (empty: none in this game), with a compass to them until the given time. */
  friendSense: { ids: number[]; until: number } | null;
  /** The devil finding ritual: the devil found (null: none out right now), with a compass to them until the given time. */
  devilSense: { id: number | null; until: number } | null;
  pickTarget: number | null;
  pickProgress: number;
  prestige: number;
  /** Coins to spend at the shops: one for every Prestige point earned. */
  coins: number;
  /** Clothes, accessories and songs bought, by id (see cosmetics.ts and tracks.ts). */
  owned: string[];
  /** What is worn: at most one item per slot. Only for looks. */
  outfit: Outfit;
  /** A ghost was hit by a weapon. It walks to a revival totem to come back. */
  ghost: boolean;
  /** A ghost's killer (player id), on whom it can take revenge at a judge totem. Null: no revenge to take. */
  revengeOn: number | null;
  /**
   * What they carry now: a weapon bought at a weapon shack, theirs until they die.
   * Null: nothing yet, or a shield took it away. Everyone starts, and comes back to life, with nothing.
   */
  carried: Weapon | null;
  /** What is in hand: what they carry, a duel's sword (lent to the empty-handed), a borrowed catapult, or nothing (a ghost). */
  item: Item | null;
  quest: Quest | null;
  /** A duel going on, next to any quest. */
  duel: Duel | null;
  /** A ritual being performed: it completes at end, if the player keeps still until then. */
  ritual: { kind: RitualKind; start: number; end: number } | null;
  /** Looking for a duel (after the duel ritual), open to anyone or to friends only, since the given time. */
  duelSeek: { friendsOnly: boolean; since: number } | null;
  action: Action | null;
  /** The weapon can be used again from this time. */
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
  stats: { picked: number; trampled: number; games: number; kills: number; deaths: number; pigeons: number; disarms: number };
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

/** A weapon shack. Only the living can see it; walking up to it opens its rack. */
export interface WeaponShack {
  id: number;
  pos: Vec2;
}

/** A weapon on the ground, where its carrier died (or swapped it for another). Anyone alive can pick it up. */
export interface DroppedWeapon {
  id: number;
  weapon: Weapon;
  pos: Vec2;
  /** It is gone at this time. */
  until: number;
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
  /** A revival totem's uses left: it moves elsewhere when they run out. Quest totems have one use. */
  charges: number;
  /** A survival totem whose gathering countdown runs: the survival starts at this time. */
  gatherUntil?: number;
  /** Who started the gathering (player id). */
  gatherBy?: number;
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
  /** Speed and how far it can fly, when not a plain bow's (a longbow or crossbow shot). */
  speed?: number;
  maxRange?: number;
  /** What shot it, for the sound it makes landing. */
  weapon?: Weapon;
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
  | 'kill'
  | 'revive'
  | 'serve'
  | 'pass'
  | 'drop'
  | 'sling'
  | 'pigeon'
  | 'flush'
  | 'buy'
  | 'arm'
  | 'grab'
  | 'block'
  | 'raise'
  | 'stick'
  | 'disarm'
  | 'ritual'
  | 'duel'
  | 'duelEnd'
  | 'revenge'
  | 'gather'
  | 'survival'
  | 'reveal';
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
  /** The weapon used (for a block or a kill: the one that struck), so each sounds like itself. */
  weapon?: Weapon;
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
  /** A human's friend tag. */
  tag?: string;
}

export interface SimCounters {
  eventSeq: number;
  nextPlayerId: number;
  nextFlowerId: number;
  nextGameId: number;
  nextArenaId: number;
  nextTotemId: number;
  nextArrowId: number;
  nextPigeonId: number;
  nextBallId: number;
  nextDropId: number;
  /** Not an id, but the new host needs it too: the averaged ghost count that sets revival totem charges. */
  ghostAverage?: number;
}

export class Sim {
  time = 0;
  /** The number of ghosts, averaged over about GHOST_AVERAGE_SECONDS. */
  ghostAverage = 0;
  /** K for new revival totems' charges (a field, so the tuning script can try others). */
  reviveChargeFactor = REVIVE_CHARGE_FACTOR;
  /** The chance that a weapon drops when its carrier dies (a field, so tests can fix it). */
  weaponSurvival = WEAPON_SURVIVAL;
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
  /** Weapon shacks, seen only by the living. They stay where they are. */
  readonly shacks: WeaponShack[] = [];
  /** Weapons lying on the ground. */
  readonly dropped: DroppedWeapon[] = [];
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
  private nextDropId = 1;
  /** Who picked up a weapon and still holds E: they must let go first, or they would swap back and forth. */
  private readonly grabbing = new Set<number>();
  private readonly rng: Rng;
  /**
   * The friend tags a friends-only duel seeker accepts, by player id. Only the host
   * knows them: they are not part of the player, which every guest is sent.
   */
  private readonly duelFriends = new Map<number, Set<string>>();

  constructor(
    readonly world: World,
    seed = 1,
    opts: { huntSpots?: number; shootSpots?: number; ballFields?: number; totems?: Partial<Record<TotemKind, number>>; shops?: number; shacks?: number } = {},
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
    const counts = { ...TOTEM_COUNTS, revive: reviveTotemCount(world.size * world.size), ...opts.totems };
    for (const kind of ['revive', 'devil', 'angel', 'survival'] as TotemKind[]) {
      for (let i = 0; i < counts[kind]; i++) {
        // The first quest totems are not too far from the start.
        const near = kind === 'revive' ? undefined : world.spawnPoint;
        this.totems.push({ id: this.nextTotemId++, kind, pos: this.findTotemSpot(near), readyAt: 0, charges: 1 });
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
    // Weapon shacks the same way, away from the shops and each other. They draw from their own random
    // numbers, so the rest of the map comes out as without them.
    const shackRng = new Rng(seed * 104729 + 31);
    for (let i = 0; i < (opts.shacks ?? WEAPON_SHACK_COUNT); i++) {
      let best: Vec2 | null = null;
      let bestGap = -1;
      for (let k = 0; k < 12; k++) {
        const c = this.findTotemSpot(undefined, shackRng);
        const gap = Math.min(Infinity, ...[...this.shops, ...this.shacks].map((s) => dist(s.pos, c)));
        if (gap > bestGap) {
          bestGap = gap;
          best = c;
        }
      }
      this.shacks.push({ id: i + 1, pos: best! });
    }
    // Judge totems, for ghosts to swear revenge at, anywhere on the map. Their own random numbers too.
    const judgeRng = new Rng(seed * 15485863 + 47);
    for (let i = 0; i < counts.judge; i++) {
      this.totems.push({ id: this.nextTotemId++, kind: 'judge', pos: this.findTotemSpot(undefined, judgeRng), readyAt: 0, charges: 1 });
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
    const id = this.nextPlayerId++;
    const player: Player = {
      id,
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
      senseEnergy: senseMax(p.skills),
      sneaking: false,
      stillFor: 0,
      cover: null,
      hideWidth: null,
      watching: {},
      spotted: {},
      sense: null,
      seek: null,
      tag: p.tag ?? null,
      friendSense: null,
      devilSense: null,
      pickTarget: null,
      pickProgress: 0,
      prestige: 0,
      coins: wardrobe.coins,
      owned: wardrobe.owned,
      outfit: wardrobe.outfit,
      ghost: false,
      revengeOn: null,
      carried: null,
      item: null,
      quest: null,
      duel: null,
      ritual: null,
      duelSeek: null,
      action: null,
      readyAt: 0,
      safeUntil: 0,
      jumpY: 0,
      jumpVy: 0,
      jumpTouched: false,
      combo: null,
      stats: { picked: 0, trampled: 0, games: 0, kills: 0, deaths: 0, pigeons: 0, disarms: 0 },
      input: emptyInput(),
    };
    this.players.push(player);
    return player;
  }

  /** A player leaves (for example a multiplayer guest disconnects). */
  removePlayer(id: number, announce = true) {
    const p = this.player(id);
    if (!p) return;
    const foe = this.duelFoe(p);
    if (foe) this.finishDuel(p, foe, null, `${p.name} left`);
    this.duelFriends.delete(p.id);
    this.players.splice(this.players.indexOf(p), 1);
    if (announce) this.log('leave', `${p.name} left`, 'info', []);
  }

  player(id: number): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  /** The id counters and event number: what another browser needs, besides the game state, to take over as host. */
  counters(): SimCounters {
    return {
      eventSeq: this.eventSeq,
      nextPlayerId: this.nextPlayerId,
      nextFlowerId: this.nextFlowerId,
      nextGameId: this.nextGameId,
      nextArenaId: this.nextArenaId,
      nextTotemId: this.nextTotemId,
      nextArrowId: this.nextArrowId,
      nextPigeonId: this.nextPigeonId,
      nextBallId: this.nextBallId,
      nextDropId: this.nextDropId,
      ghostAverage: this.ghostAverage,
    };
  }

  /**
   * Continue as the host of a game this sim mirrored: take the old host's counters, and make sure no
   * new id or event number can clash with what is already in the game (the counters may be a moment old).
   */
  resumeAsHost(c: Partial<SimCounters> | undefined) {
    const above = (ids: number[]) => ids.reduce((m, x) => Math.max(m, x + 1), 1);
    const games = [...this.hunts.map((h) => h.game?.id ?? 0), ...this.ranges.map((r) => r.game?.id ?? 0), ...this.results.map((r) => r.gameId)];
    const arenas = [...this.hunts, ...this.ranges, ...this.fields].map((h) => h.arena.id);
    this.eventSeq = Math.max(this.eventSeq, c?.eventSeq ?? 0, ...this.events.map((e) => e.seq));
    this.nextPlayerId = Math.max(this.nextPlayerId, c?.nextPlayerId ?? 0, above(this.players.map((p) => p.id)));
    this.nextFlowerId = Math.max(this.nextFlowerId, c?.nextFlowerId ?? 0, above(this.flowers.map((f) => f.id)));
    this.nextGameId = Math.max(this.nextGameId, c?.nextGameId ?? 0, above(games));
    this.nextArenaId = Math.max(this.nextArenaId, c?.nextArenaId ?? 0, above(arenas));
    this.nextTotemId = Math.max(this.nextTotemId, c?.nextTotemId ?? 0, above(this.totems.map((t) => t.id)));
    this.nextArrowId = Math.max(this.nextArrowId, c?.nextArrowId ?? 0, above(this.arrows.map((a) => a.id)));
    this.nextPigeonId = Math.max(this.nextPigeonId, c?.nextPigeonId ?? 0, above(this.pigeons.map((p) => p.id)));
    const balls = this.fields.flatMap((f) => f.balls.map((b) => b.id));
    this.nextBallId = Math.max(this.nextBallId, c?.nextBallId ?? 0, above(balls));
    this.nextDropId = Math.max(this.nextDropId, c?.nextDropId ?? 0, above(this.dropped.map((d) => d.id)));
    if (c?.ghostAverage !== undefined) this.ghostAverage = c.ghostAverage;
    // Who a friends-only duel seeker accepts stayed with the old host: they have to call again.
    for (const p of this.players) if (p.duelSeek?.friendsOnly && !this.duelFriends.has(p.id)) p.duelSeek = null;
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
      return r.game ? this.canBorrowCatapult(p) : this.time >= r.freeAt;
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
    const c = cosmetic(id) ?? (id === FREE_TRACK ? undefined : track(id));
    return c ? price(c, p.owned.length) : Infinity;
  }

  /** Whether the player can buy an item right now. */
  canBuy(p: Player, id: string): boolean {
    return !!this.shopAt(p) && !p.owned.includes(id) && p.coins >= this.priceFor(p, id);
  }

  /** The weapon shack a living player stands at, if any. Ghosts cannot see the shacks. */
  shackAt(p: Player): WeaponShack | undefined {
    if (p.ghost) return undefined;
    return this.shacks.find((s) => dist(p.pos, s.pos) <= WEAPON_SHACK_RANGE);
  }

  /**
   * The weapon on the ground that E picks up right now, if any: the nearest in reach that is not what
   * they carry already. Totems, markers, ball posts and flowers go first.
   */
  grabbable(p: Player): DroppedWeapon | undefined {
    if (p.ghost || p.action || p.ritual || p.pickTarget !== null) return undefined;
    let best: DroppedWeapon | undefined;
    let bestD = GRAB_RANGE;
    for (const d of this.dropped) {
      const gap = dist(p.pos, d.pos);
      if (gap > bestD || d.weapon === p.carried || d.until <= this.time) continue;
      best = d;
      bestD = gap;
    }
    if (!best || this.usableTotem(p) || this.claimable(p) || this.servable(p) || this.rangeMarker(p)) return undefined;
    if (this.growingFlowers().some((f) => dist(p.pos, f.pos) <= PICK_RANGE && this.canSee(p, f))) return undefined;
    return best;
  }

  /** Whether the player can buy this weapon right now: at a shack, with the coins, and not carrying one already. */
  canArm(p: Player, id: Weapon): boolean {
    const w = weaponSpec(id);
    return !!w && !!this.shackAt(p) && p.carried !== id && p.coins >= w.price;
  }

  /** Whether a raised shield is up right now. */
  isBlocking(p: Player): boolean {
    return p.action?.kind === 'block' && p.action.end > this.time;
  }

  /** Pays Prestige, and as many coins with it. */
  award(p: Player, prestige: number) {
    p.prestige += prestige;
    p.coins += prestige * COINS_PER_PRESTIGE;
  }

  /** The totem a player can use right now, if any. A ghost with a killer to pay back can use a judge totem. */
  usableTotem(p: Player): Totem | undefined {
    return this.totems.find((t) => {
      if (t.readyAt > this.time || dist(p.pos, t.pos) > TOTEM_RANGE) return false;
      if (p.ghost) return t.kind === 'revive' || (t.kind === 'judge' && this.canTakeRevenge(p));
      if (t.kind === 'survival') return !p.quest && t.gatherUntil === undefined;
      return t.kind !== 'revive' && t.kind !== 'judge' && !p.quest;
    });
  }

  /** A survival totem whose gathering countdown runs, near enough to join, if any. */
  gatheringNear(p: Player): Totem | undefined {
    return this.totems.find((t) => t.gatherUntil !== undefined && dist(p.pos, t.pos) <= SURVIVAL_RANGE);
  }

  /** The living members of a survival group. */
  survivors(group: string): Player[] {
    return this.players.filter((q) => !q.ghost && q.quest?.kind === 'survival' && q.quest.group === group);
  }

  /** The living members of p's survival group, p included; empty if p is not on a survival. */
  survivalGroup(p: Player): Player[] {
    const g = p.quest?.kind === 'survival' ? p.quest.group : undefined;
    return g === undefined ? [] : this.survivors(g);
  }

  /** Whether q is on a survival that p is not part of: killing q pays p the bounty. */
  isPrey(p: Player, q: Player): boolean {
    if (q.ghost || q.quest?.kind !== 'survival') return false;
    return !(p.quest?.kind === 'survival' && p.quest.group === q.quest.group);
  }

  /**
   * Whether p would gain Prestige by killing q: on a devil's quest anyone pays, on an
   * angel's quest a devil does, in a duel or a revenge the foe does, and a survivor
   * pays its bounty to anyone outside its group. Bots only attack when it does.
   */
  killPays(p: Player, q: Player): boolean {
    if (p.ghost || q.ghost || p === q) return false;
    const k = p.quest?.kind;
    if (k === 'devil') return true;
    if (k === 'angel' && q.quest?.kind === 'devil') return true;
    if (this.duelFoe(p) === q || this.revengeFoe(p) === q) return true;
    return this.isPrey(p, q);
  }

  /** Whether everyone can see where this survivor is right now. */
  isRevealed(q: Player): boolean {
    return q.quest?.kind === 'survival' && !q.ghost && (q.quest.revealUntil ?? 0) > this.time;
  }

  /** Whether a ghost can take revenge: it was killed, and its killer is still in the game. */
  canTakeRevenge(p: Player): boolean {
    return p.ghost && p.revengeOn !== null && !!this.player(p.revengeOn);
  }

  /** Whether a player notices a totem: it is there and near enough. The same rule for humans and AI. Only ghosts see revival and judge totems. */
  canSeeTotem(p: Player, t: Totem): boolean {
    if (ghostOnly(t.kind) && !p.ghost) return false;
    // A survival being gathered draws the eye: it is seen from much further.
    const range = totemSightRange(p.skills) * (t.gatherUntil !== undefined ? 3 : 1);
    return t.readyAt <= this.time && dist(p.pos, t.pos) <= range;
  }

  /** The totem a player's finding spell points to, if any. */
  seekTarget(p: Player): Totem | undefined {
    const id = p.seek?.totemId;
    return id === null || id === undefined ? undefined : this.totems.find((t) => t.id === id);
  }

  /** What a player can perceive: the same rule for humans (rendering) and AI (decisions). */
  canSee(p: Player, f: Flower): boolean {
    if (f.state !== 'growing' || p.ghost) return false;
    if (p.sense && p.sense.flowerId === f.id && p.sense.until > this.time) return true;
    const range = f.hidden ? hiddenSightRange(p.skills) : sightRange(p.skills);
    return dist(p.pos, f.pos) <= range;
  }

  /**
   * Whether a viewer can see another player. A hidden sneaker is seen only once the viewer has
   * kept them near the middle of its view for a while, and a little after. Ghosts and yourself
   * are always seen.
   */
  canSeePlayer(viewer: Player, q: Player): boolean {
    if (q === viewer || q.ghost || q.hideWidth === null) return true;
    const since = viewer.watching[q.id];
    if (since !== undefined && this.time - since >= SPOT_SECONDS) return true;
    return this.time < (viewer.spotted[q.id] ?? -Infinity);
  }

  /**
   * Whether a hidden player is near the middle of a viewer's view: close enough to its line of
   * sight, and not in the blind spot behind it. Close by, that is anywhere in view.
   */
  inGaze(viewer: Player, q: Player): boolean {
    if (q.hideWidth === null) return false;
    const rel = sub(q.pos, viewer.pos);
    const d = len(rel);
    if (d > SPOT_RANGE) return false;
    const f = fromHeading(viewer.facing);
    if (rel.x * f.x + rel.z * f.z < VIEW_COS * d) return false;
    return Math.abs(rel.x * f.z - rel.z * f.x) <= q.hideWidth * sightFactor(viewer.skills);
  }

  /** Players who started hiding this step. */
  private justHid: Player[] = [];

  /** Keeps track of who is looking at whom among the hidden. */
  private updateGaze() {
    for (const v of this.players) {
      for (const key of Object.keys(v.watching)) {
        const id = Number(key);
        const q = this.player(id);
        if (q && this.inGaze(v, q)) continue;
        // Looked away from someone spotted: they stay seen a moment longer.
        if (q && q.hideWidth !== null && this.time - v.watching[id] >= SPOT_SECONDS) v.spotted[id] = this.time + SPOT_GRACE;
        delete v.watching[id];
      }
      for (const key of Object.keys(v.spotted)) {
        const id = Number(key);
        const q = this.player(id);
        if (!q || q.hideWidth === null || this.time >= v.spotted[id]) delete v.spotted[id];
      }
    }
    for (const q of this.players) {
      if (q.hideWidth === null) continue;
      const fresh = this.justHid.includes(q);
      for (const v of this.players) {
        if (v === q || v.watching[q.id] !== undefined) continue;
        if (this.inGaze(v, q)) {
          // Someone already in view who starts sneaking is not lost: they were watched all along.
          v.watching[q.id] = fresh ? this.time - SPOT_SECONDS : this.time;
          if (fresh) delete v.spotted[q.id];
        } else if (fresh) v.spotted[q.id] = this.time + SPOT_GRACE;
      }
    }
    this.justHid = [];
  }

  /** The cover at a spot: inside a bush, or close to a tree trunk. */
  coverAt(pos: Vec2): Cover | null {
    if (this.world.bushesNear(pos, 3).some((b) => dist(b.pos, pos) <= b.radius)) return 'bush';
    if (this.world.treesNear(pos, 5).some((t) => dist(t.pos, pos) <= t.trunkRadius + TREE_COVER)) return 'tree';
    return null;
  }

  /** Works out from how far a player can be seen, after they moved this step. */
  private updateStealth(p: Player, dt: number) {
    const was = p.hideWidth;
    this.setStealth(p, dt);
    if (was === null && p.hideWidth !== null) this.justHid.push(p);
  }

  private setStealth(p: Player, dt: number) {
    const still = len(p.vel) < 0.3 && len(p.input.move) < 0.05;
    p.stillFor = still ? p.stillFor + dt : 0;
    // Swinging or drawing a bow gives you away.
    if (!p.sneaking || p.ghost || p.action) {
      p.cover = null;
      p.hideWidth = null;
      return;
    }
    if (p.stillFor < STILL_SECONDS) {
      p.cover = null;
      p.hideWidth = SNEAK_WIDTH_MOVING;
      return;
    }
    p.cover = this.coverAt(p.pos);
    p.hideWidth = p.cover === 'bush' ? SNEAK_WIDTH_BUSH : p.cover === 'tree' ? SNEAK_WIDTH_TREE : SNEAK_WIDTH_STILL;
  }

  canBeHit(p: Player): boolean {
    return !p.ghost && this.time >= p.safeUntil;
  }

  log(type: EventType, text: string, kind: EventKind, involves: number[], at?: Vec2, y?: number, weapon?: Weapon) {
    this.events.push({
      seq: ++this.eventSeq,
      t: this.time,
      type,
      text,
      kind,
      involves,
      ...(at ? { at: { ...at } } : {}),
      ...(y !== undefined ? { y } : {}),
      ...(weapon ? { weapon } : {}),
    });
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
  }

  step(dt: number) {
    this.time += dt;
    // The ghost count, averaged: it sets the charges of new revival totems.
    const ghosts = this.players.reduce((n, p) => n + (p.ghost ? 1 : 0), 0);
    this.ghostAverage += (ghosts - this.ghostAverage) * Math.min(1, dt / GHOST_AVERAGE_SECONDS);
    for (const p of [...this.players]) this.stepPlayer(p, dt);
    this.stepPigeons();
    this.stepArrows(dt);
    for (const f of this.fields) this.stepField(f, dt);
    this.resolveCollisions();
    // The map wraps around: whoever walked off one edge comes back in at the other.
    for (const p of this.players) p.pos = wrap(p.pos);
    for (const a of this.arrows) a.pos = wrap(a.pos);
    this.updateGaze();
    this.trample();
    this.startlePigeons();
    for (const h of this.hunts) this.updateGame(h, dt);
    for (const r of this.ranges) this.updateShoot(r, dt);
    this.returnCatapults();
    this.matchDuels();
    this.stepGatherings();
    for (let i = this.dropped.length - 1; i >= 0; i--) if (this.dropped[i].until <= this.time) this.dropped.splice(i, 1);
    for (const p of this.players) {
      p.input.ritual = undefined;
      p.input.duelFriends = undefined;
      p.input.sense = false;
      p.input.seek = undefined;
      p.input.senseFriends = undefined;
      p.input.use = false;
      p.input.jump = false;
      p.input.buy = undefined;
      p.input.wear = undefined;
      p.input.arm = undefined;
    }
  }

  // ---- players -------------------------------------------------------------

  private stepPlayer(p: Player, dt: number) {
    p.senseEnergy = Math.min(senseMax(p.skills), p.senseEnergy + senseRegen(p.skills) * dt);
    if (p.sense && p.sense.until <= this.time) p.sense = null;
    this.stepSeek(p);
    if (p.friendSense && p.friendSense.until <= this.time) p.friendSense = null;
    if (p.devilSense && p.devilSense.until <= this.time) p.devilSense = null;

    const input = p.input;

    if (p.duel) this.stepDuel(p);
    if (p.quest && this.time >= p.quest.until) this.endQuest(p);
    else if (p.quest?.kind === 'revenge' && !this.revengeFoe(p)) this.endQuest(p); // the killer left
    if (p.quest?.kind === 'survival') this.stepSurvival(p);
    if (p.ghost && p.revengeOn !== null && !this.player(p.revengeOn)) p.revengeOn = null;
    this.stepAction(p, input);

    if (input.face !== undefined && !p.action) p.facing = input.face;
    // A ghost has only one thing to sense: the way back to life. On a revenge, it is the killer.
    if (input.sense) p.ghost ? this.castSeek(p, 'revive') : p.quest?.kind === 'revenge' ? this.senseKiller(p) : this.useSense(p);
    else if (input.seek) this.castSeek(p, input.seek);
    if (input.senseFriends) this.senseFriends(p, input.senseFriends);
    if (input.use) this.use(p, input);
    this.stepJump(p, input, dt);
    if (input.buy) this.buy(p, input.buy);
    if (input.wear) this.wear(p, input.wear);
    if (input.arm) this.arm(p, input.arm);
    if (input.ritual) this.startRitual(p, input.ritual, input.duelFriends);
    this.stepRitual(p, input);

    // Interact: revive or take a quest at a totem, start a hunt or a shoot, borrow a catapult, otherwise pick.
    const totem = input.interact ? this.usableTotem(p) : undefined;
    const spot = input.interact && p.pickTarget === null ? this.claimable(p) : undefined;
    const field = input.interact && !totem && !spot ? this.servable(p) : undefined;
    const range = input.interact && !totem && !spot && p.pickTarget === null ? this.rangeMarker(p) : undefined;
    if (!input.interact) this.grabbing.delete(p.id);
    const drop = input.interact && !this.grabbing.has(p.id) ? this.grabbable(p) : undefined;
    if (drop) {
      this.grab(p, drop);
    } else if (totem) {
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
    p.sneaking = !!input.sneak && !p.ghost;
    p.sprinting = input.sprint && !p.sneaking && moving && !p.exhausted && p.stamina > 0 && !p.ghost;
    if (p.sprinting) {
      p.stamina = Math.max(0, p.stamina - dt);
      if (p.stamina === 0) p.exhausted = true;
    } else {
      p.stamina = Math.min(max, p.stamina + STAMINA_REGEN * dt);
    }
    // Picking means crouching: slow walk only. Swinging and drawing slow you too, and a raised shield more.
    const picking = p.pickTarget !== null;
    let speed = picking ? 1.2 : p.sprinting ? sprintSpeed(p.skills) : p.sneaking ? WALK_SPEED * SNEAK_SPEED : WALK_SPEED;
    if (p.action) speed *= p.action.kind === 'block' ? SHIELD_SPEED : 0.5;
    // Walking (or sprinting) backwards, against the way you face, is a little slower.
    if (moving && Math.abs(angleDiff(heading(move), p.facing)) > Math.PI / 2) speed *= BACKWARD_SPEED;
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
    this.updateStealth(p, dt);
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
    if (p.senseEnergy < SENSE_COST.flower) return;
    p.senseEnergy -= SENSE_COST.flower;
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

  /**
   * Sixth sense on your friends: costs a little, and finds the players in this game with one of these
   * friend tags. The compass then points to each of them for a while (also when they are out of sight).
   */
  private senseFriends(p: Player, tags: string[]) {
    if (p.senseEnergy < SENSE_COST.friends) return;
    p.senseEnergy -= SENSE_COST.friends;
    const wanted = new Set(tags);
    const ids = this.players.filter((q) => q !== p && q.tag !== null && q.tag !== p.tag && wanted.has(q.tag)).map((q) => q.id);
    p.friendSense = { ids, until: this.time + friendSenseDuration(p.skills) };
  }

  /** Your friends that the friend sense found and that are still in the game. */
  sensedFriends(p: Player): Player[] {
    if (!p.friendSense) return [];
    return p.friendSense.ids.map((id) => this.player(id)).filter((q): q is Player => !!q);
  }

  /** Which totems a finding spell for this kind leads to. */
  private seekMatches(kind: SeekKind, t: Totem) {
    return kind === 'any' ? t.kind !== 'revive' && t.kind !== 'judge' : t.kind === kind;
  }

  /** The totem finding spell: costs Sixth sense, then a compass points to the nearest totem of that kind for a while. */
  private castSeek(p: Player, kind: SeekKind) {
    // A ghost looks for a way back: a revival totem, or a judge totem to take revenge.
    // (An older client may still ask for a devil totem for that.)
    if (p.ghost) kind = (kind === 'judge' || kind === 'devil') && p.revengeOn !== null ? 'judge' : 'revive';
    else if (kind === 'revive' || kind === 'judge') return; // nothing to come back from
    const cost = seekCost(kind);
    if (p.senseEnergy < cost) return;
    p.senseEnergy -= cost;
    p.seek = { kind, totemId: null, until: this.time + seekDuration(p.skills) };
    this.stepSeek(p);
  }

  /** Keep the compass on the nearest totem of its kind (another may have been taken meanwhile); end it on arrival. */
  private stepSeek(p: Player) {
    const s = p.seek;
    if (!s) return;
    const ghostly = s.kind === 'revive' || (s.kind === 'judge' && p.revengeOn !== null);
    if (s.until <= this.time || (p.ghost ? !ghostly : s.kind === 'revive' || s.kind === 'judge')) {
      p.seek = null;
      return;
    }
    const cur = this.seekTarget(p);
    if (cur && cur.readyAt <= this.time) {
      if (dist(p.pos, cur.pos) <= SEEK_ARRIVE) p.seek = null;
      return;
    }
    let best: Totem | null = null;
    let bestD = Infinity;
    for (const t of this.totems) {
      if (t.readyAt > this.time || !this.seekMatches(s.kind, t)) continue;
      const d = dist(p.pos, t.pos);
      if (d < bestD) {
        best = t;
        bestD = d;
      }
    }
    s.totemId = best ? best.id : null;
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
    const cost = this.priceFor(p, id);
    p.coins -= cost;
    p.owned.push(id);
    const c = cosmetic(id);
    if (c) {
      p.outfit = { ...p.outfit, [c.slot]: id };
      this.log('buy', `${p.name} bought ${withArticle(c)}`, 'good', [p.id], p.pos);
    } else {
      this.log('buy', `${p.name} bought the song ${track(id)!.name}`, 'good', [p.id], p.pos);
    }
  }

  /**
   * Buys a weapon at a shack. You carry one thing: it takes the place of what you
   * carry, and it is yours until you die. A borrowed catapult, or the sword lent to
   * someone empty-handed for a duel, stays in hand until handed back.
   */
  private arm(p: Player, id: Weapon) {
    if (!this.canArm(p, id)) return;
    const w = weaponSpec(id)!;
    p.coins -= w.price;
    this.carry(p, id);
    this.log('arm', `${p.name} bought ${weaponWithArticle(id)}`, 'info', [p.id], p.pos);
  }

  /** Gives p a weapon to carry, in hand at once unless something borrowed is. */
  private carry(p: Player, id: Weapon) {
    const inHand = p.item === p.carried || p.item === null;
    p.carried = id;
    if (!inHand) return;
    p.item = id;
    p.action = null;
    p.combo = null;
  }

  /** Picks a weapon up from the ground. What they carried is left in its place. */
  private grab(p: Player, d: DroppedWeapon) {
    this.grabbing.add(p.id);
    this.dropped.splice(this.dropped.indexOf(d), 1);
    if (p.carried) this.dropWeapon(p.carried, d.pos);
    this.carry(p, d.weapon);
    this.log('grab', `${p.name} picked up ${weaponWithArticle(d.weapon)}`, 'info', [p.id], p.pos);
  }

  private dropWeapon(weapon: Weapon, pos: Vec2) {
    this.dropped.push({ id: this.nextDropId++, weapon, pos: { ...pos }, until: this.time + DROPPED_SECONDS });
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
    const totems = this.totems.filter((t) => t.readyAt <= this.time);
    const solidFor = (all: boolean) => totems.filter((t) => all || !ghostOnly(t.kind)).map((t) => ({ pos: t.pos, radius: 0.55 }));
    // Revival and judge totems are not there for the living: they walk through them, as they cannot see them.
    const forGhosts = solidFor(true);
    const forLiving = solidFor(false);
    // A weapon shack is solid for the living; ghosts float through it.
    const shacks = this.shacks.map((s) => ({ pos: s.pos, radius: 0.9 }));
    for (const p of this.players) {
      for (const o of [...this.world.obstaclesNear(p.pos, PLAYER_RADIUS), ...markers, ...(p.ghost ? forGhosts : forLiving), ...(p.ghost ? [] : shacks)]) {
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
    p.seek = null;
    if (p.ghost) {
      const killer = t.kind === 'judge' ? this.player(p.revengeOn ?? -1) : undefined;
      this.revive(p, t);
      if (killer) {
        // Revenge: back to life, with a quest on the killer and a first glimpse of where they are.
        p.quest = { kind: 'revenge', until: this.time + REVENGE_SECONDS, count: 0, foe: killer.id, compassUntil: this.time + REVENGE_COMPASS_SECONDS };
        const gift = this.giveTotemWeapon(p, 'devil');
        this.log('revenge', `${p.name} swore revenge on ${killer.name} at a judge totem${gift}`, 'bad', [p.id, killer.id], t.pos);
        // No charges: the judge stays where it is, for the next ghost.
      } else {
        this.log('revive', `${p.name} came back to life at a revival totem`, 'info', [p.id], t.pos);
        // (A totem from an older host may have no charges: it has one.)
        t.charges = (t.charges ?? 1) - 1;
        if (t.charges <= 0) this.relocateTotem(t, REVIVE_TOTEM_RESPAWN);
      }
      return;
    }
    if (t.kind === 'survival') {
      this.startGathering(p, t);
      return;
    }
    const kind: QuestKind = t.kind === 'angel' ? 'angel' : 'devil';
    p.quest = { kind, until: this.time + QUEST_SECONDS, count: 0 };
    // A borrowed catapult goes back: a quest is fought with the weapon you carry.
    if (p.item === 'catapult') {
      p.item = this.armed(p);
      p.action = null;
    }
    p.pickTarget = null;
    p.pickProgress = 0;
    const gift = this.giveTotemWeapon(p, kind);
    const text =
      kind === 'devil'
        ? `${p.name} took the devil's quest: every kill pays${gift}`
        : `${p.name} took the angel's quest: every devil killed or disarmed pays${gift}`;
    this.log('quest', text, kind === 'devil' ? 'bad' : 'good', [p.id], t.pos);
    this.relocateTotem(t, QUEST_TOTEM_RESPAWN);
  }

  /**
   * Someone empty-handed who takes a devil's quest at a devil totem (or swears revenge at a judge totem) is given a weapon to kill with:
   * any but the shield, at random. At an angel totem they are given a shield, to disarm devils with. Returns the log's tail.
   */
  private giveTotemWeapon(p: Player, kind: 'devil' | 'angel'): string {
    if (p.carried !== null) return '';
    const id: Weapon = kind === 'angel' ? 'shield' : this.rng.pick(WEAPONS.filter((w) => w.id !== 'shield')).id;
    p.carried = id;
    if (p.item === null) {
      p.item = id;
      p.action = null;
      p.combo = null;
    }
    return `, and was given ${weaponWithArticle(id)}`;
  }

  /** A ghost comes back to life next to a totem, empty-handed: a weapon must be bought again. Its chance of revenge is over. */
  private revive(p: Player, t: Totem) {
    p.ghost = false;
    p.revengeOn = null;
    p.carried = null;
    p.item = null;
    p.action = null;
    p.combo = null;
    p.readyAt = this.time + 0.3;
    p.pos = wrap(add(t.pos, scale(fromHeading(p.facing), -1.2)));
    if (this.world.blocked(p.pos)) p.pos = this.world.findLand(this.rng, t.pos, 1, 2.5);
    p.safeUntil = this.time + REVIVE_SAFE_SECONDS;
    p.stamina = staminaMax(p.skills);
    p.exhausted = false;
  }

  private endQuest(p: Player) {
    const q = p.quest!;
    if (q.kind === 'survival') this.stepSurvival(p); // the last payment falls due at the very end
    p.quest = null;
    if (q.kind === 'survival') {
      this.log('questEnd', `${p.name} survived! ${SURVIVAL_SECONDS / 60} minutes, +${q.count} in all`, 'good', [p.id]);
      return;
    }
    if (q.kind === 'revenge') {
      const foe = q.foe !== undefined ? this.player(q.foe) : undefined;
      this.log('questEnd', `${p.name}'s revenge${foe ? ` on ${foe.name}` : ''} is over: ${foe ? "time's up" : 'they left'}`, 'info', [p.id]);
      return;
    }
    const what = q.kind === 'devil' ? `${q.count} kill${q.count === 1 ? '' : 's'}` : `${q.count} devil${q.count === 1 ? '' : 's'} killed`;
    this.log('questEnd', `${p.name}'s ${q.kind} quest is over: ${what}`, 'info', [p.id]);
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
      const count = this.totems.filter((o) => o.kind === 'revive').length;
      t.charges = reviveCharges(this.ghostAverage, count, this.reviveChargeFactor);
    } else {
      t.pos = this.findTotemSpot();
      t.charges = 1;
    }
    t.readyAt = this.time + after;
  }

  /** Somewhere on dry, open land, away from hunt areas and other totems. */
  findTotemSpot(near?: Vec2, rng: Rng = this.rng): Vec2 {
    const w = this.world;
    const lim = w.halfSize;
    for (let attempt = 0; attempt < 600; attempt++) {
      const relax = attempt > 400;
      const c = near
        ? wrap(add(near, scale(fromHeading(rng.range(0, Math.PI * 2)), rng.range(20, 60))))
        : v(rng.range(-lim, lim), rng.range(-lim, lim));
      if (w.blocked(c) || w.streamDistAt(c) < 4 || w.obstaclesNear(c, 2).length > 0) continue;
      if ([...this.hunts, ...this.fields].some((h) => dist(c, h.arena.center) < h.arena.radius + 6)) continue;
      if (this.ranges.some((r) => dist(c, r.arena.center) < r.arena.radius * 0.6)) continue;
      if (!relax && this.totems.some((t) => dist(c, t.pos) < 25)) continue;
      if (!relax && [...this.shops, ...this.shacks].some((s) => dist(c, s.pos) < 12)) continue;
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
    const strike = weaponSpec(p.item)?.strike;
    if (p.item === 'sword') {
      const c = p.combo && t <= p.combo.until && p.combo.step < 2 ? p.combo.step + 1 : 0;
      const windup = c === 0 ? SWORD_WINDUP : c === 1 ? SWORD_COMBO_WINDUP : SWORD_FINISHER_WINDUP;
      p.action = { kind: 'swing', start: t, end: t + windup, step: c };
    } else if (strike) {
      p.action = { kind: 'swing', start: t, end: t + strike.windup, step: 0 };
    } else if (p.item === 'catapult') {
      p.action = { kind: 'draw', start: t, end: t + CATAPULT_DRAW };
    } else if (p.item === 'shield') {
      p.action = { kind: 'block', start: t, end: t + BLOCK_TIME };
      p.readyAt = t + BLOCK_COOLDOWN;
      this.log('raise', `${p.name} raises a shield`, 'info', [p.id], p.pos, undefined, 'shield');
    } else {
      p.action = { kind: 'draw', start: t, end: t + shotStats(p.item).draw };
      this.log('draw', `${p.name} draws the ${weaponSpec(p.item)!.name.toLowerCase()}`, 'info', [p.id], p.pos, undefined, p.item as Weapon);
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
      if (this.time >= a.end || p.item !== 'shield') p.action = null;
      else if (this.time >= a.start + BASH_DELAY) this.shieldBash(p);
      return;
    }
    if (this.time < a.end) return;
    p.action = null;
    const strike = weaponSpec(p.item)?.strike;
    if (a.kind === 'swing' && strike) {
      p.readyAt = this.time + strike.recover;
      this.moveBy(p, scale(fromHeading(p.facing), strike.lunge));
      this.log('swing', `${p.name} swings ${weaponWithArticle(p.item as Weapon)}`, 'info', [p.id], p.pos, undefined, p.item as Weapon);
      this.strike(p, 0, strike);
    } else if (a.kind === 'swing') {
      const step = a.step ?? 0;
      p.readyAt = this.time + (step === 2 ? SWORD_FINISHER_RECOVER : SWORD_RECOVER);
      p.combo = step === 2 ? null : { step, until: this.time + SWORD_COMBO_WINDOW };
      // Lunge into the strike.
      this.moveBy(p, scale(fromHeading(p.facing), SWORD_LUNGE));
      this.log('swing', `${p.name} swings a sword`, 'info', [p.id], p.pos, undefined, 'sword');
      this.strike(p, step);
    } else if (p.item === 'catapult') {
      p.readyAt = this.time + Math.max(0.2, CATAPULT_COOLDOWN - CATAPULT_DRAW);
      this.shoot(p, input.aimDist, input.aimY, true);
    } else if (weaponClass(p.item) === 'bow') {
      const shot = shotStats(p.item);
      p.readyAt = this.time + Math.max(0.3, shot.cooldown - shot.draw);
      this.shoot(p, input.aimDist, input.aimY);
    }
  }

  /** Whether a raised shield faces something coming from the given point. */
  private shieldFaces(p: Player, from: Vec2): boolean {
    return this.isBlocking(p) && Math.abs(angleDiff(heading(sub(from, p.pos)), p.facing)) <= BLOCK_ARC;
  }

  /** A raised shield pushed into someone holding a weapon (or a shield) takes it away from them. */
  private shieldBash(p: Player) {
    for (const q of this.players) {
      if (q === p || q.ghost || !q.item || q.item === 'catapult') continue;
      if (dist(p.pos, q.pos) > BASH_RANGE + 2 * PLAYER_RADIUS) continue;
      if (Math.abs(angleDiff(heading(sub(q.pos, p.pos)), p.facing)) > BLOCK_ARC) continue;
      this.disarm(q, p);
    }
  }

  /**
   * Takes away what q holds. They carry nothing until they buy something at a weapon shack. A duel ends with nobody winning. An angel who disarms a devil is paid
   * as for killing one. Only disarming a devil is a good deed (the disarmer hears a celebration); anyone else is just disarmed.
   */
  private disarm(q: Player, by: Player) {
    const lost = q.item!;
    const foe = this.duelFoe(q);
    if (foe) this.finishDuel(q, foe, null, `${q.name} was disarmed`);
    q.carried = null;
    q.item = null;
    q.action = null;
    q.combo = null;
    by.stats.disarms++;
    let bonus = '';
    const devil = q.quest?.kind === 'devil';
    if (by.quest?.kind === 'angel' && devil) {
      by.quest.count++;
      this.award(by, PRESTIGE_PER_DEVIL);
      bonus = ` (+${PRESTIGE_PER_DEVIL})`;
    }
    this.log('disarm', `${by.name} knocked ${weaponWithArticle(lost as Weapon)} out of ${q.name}'s hands${bonus}!`, devil ? 'good' : 'info', [by.id, q.id], q.pos);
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
    const shot = stone ? BOW_SHOT : shotStats(p.item);
    const range = Math.min(shot.maxRange, Math.max(min, aimDist ?? ARROW_DEFAULT_RANGE));
    const start = add(p.pos, scale(dir, PLAYER_RADIUS + 0.2));
    // y(T) = target, with T the time to fly the rest of the way.
    const land = add(p.pos, scale(dir, range));
    const targetY = aimY ?? this.world.groundAt(land) + 1.1;
    const T = Math.max(0.05, (range - PLAYER_RADIUS - 0.2) / shot.speed);
    const vy = (targetY - y + 0.5 * ARROW_GRAVITY * T * T) / T;
    const fast = shot !== BOW_SHOT ? { speed: shot.speed, maxRange: shot.maxRange } : {};
    const weapon = stone ? {} : { weapon: p.item as Weapon };
    this.arrows.push({ id: this.nextArrowId++, owner: p.id, pos: start, y, dir, vy, traveled: 0, ...(stone ? { stone: true } : {}), ...fast, ...weapon });
    if (stone) this.log('sling', `${p.name} slings a stone`, 'info', [p.id], p.pos);
    else this.log('shoot', `${p.name} shoots ${p.item === 'crossbow' ? 'a bolt' : 'an arrow'}`, 'info', [p.id], p.pos, undefined, p.item as Weapon);
  }

  private strike(p: Player, step = 0, stats?: { range: number; arc: number; minRange?: number }) {
    const range = stats?.range ?? (step === 2 ? SWORD_FINISHER_RANGE : SWORD_RANGE);
    const arc = stats?.arc ?? (step === 2 ? SWORD_FINISHER_ARC : SWORD_ARC);
    for (const q of this.players) {
      if (q === p || !this.canBeHit(q)) continue;
      const d = dist(p.pos, q.pos);
      if (d > range || d < (stats?.minRange ?? 0) || Math.abs(angleDiff(heading(sub(q.pos, p.pos)), p.facing)) > arc) continue;
      if (this.shieldFaces(q, p.pos)) {
        this.log('block', `${q.name} blocked ${p.name}'s ${weaponSpec(p.item)?.name.toLowerCase() ?? 'blow'}`, 'good', [q.id, p.id], q.pos, undefined, (p.item ?? 'sword') as Weapon);
        continue;
      }
      this.kill(q, p, 'sword', (p.item ?? 'sword') as Weapon);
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
        const speed = a.speed ?? ARROW_SPEED;
        a.pos = add(a.pos, scale(a.dir, speed * h));
        a.y += a.vy * h - 0.5 * ARROW_GRAVITY * h * h;
        a.vy -= ARROW_GRAVITY * h;
        a.traveled += speed * h;
        const ground = this.world.groundAt(a.pos);
        if (a.traveled > (a.maxRange ?? ARROW_MAX_RANGE) * 1.6) gone = true;
        else if (a.y < ground || (a.y < ground + 4 && this.world.obstaclesNear(a.pos, 0.1).some((o) => dist(o.pos, a.pos) < o.radius))) {
          // Stuck in the ground or a tree.
          gone = true;
          if (!a.stone) this.log('stick', 'An arrow lands', 'info', [a.owner], a.pos, Math.max(a.y, ground), a.weapon);
        }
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
              this.log('block', `${q.name} blocked an arrow${shooter ? ` from ${shooter.name}` : ''}`, 'good', [q.id, a.owner], q.pos, undefined, a.weapon ?? 'bow');
            } else this.kill(q, shooter, 'arrow', a.weapon ?? 'bow');
            gone = true;
            break;
          }
        }
      }
      if (gone) this.arrows.splice(i, 1);
    }
  }

  private kill(q: Player, by: Player | undefined, how: 'sword' | 'arrow', weapon?: Weapon) {
    const foe = this.duelFoe(q);
    const duelWin = !!foe && by === foe;
    // What the victim was doing counts, so read it before the death clears it.
    const wasDevil = q.quest?.kind === 'devil';
    const bounty = by && this.isPrey(by, q) ? SURVIVAL_BOUNTY : 0;
    const group = q.quest?.kind === 'survival' ? q.quest.group : undefined;
    const revenged = !!by && this.revengeFoe(by) === q;
    if (foe) this.finishDuel(q, foe, duelWin ? foe : null, `${q.name} was killed by someone else`);
    this.stopSeekingDuel(q);
    q.ritual = null;
    q.ghost = true;
    q.item = null;
    // The weapon is lost to them: it drops to the ground, or breaks. (Only what they carry: a lent sword or catapult goes back.)
    if (q.carried && this.rng.next() < this.weaponSurvival) this.dropWeapon(q.carried, q.pos);
    q.carried = null;
    q.quest = null;
    q.duel = null;
    q.action = null;
    q.pickTarget = null;
    q.pickProgress = 0;
    q.sense = null;
    q.seek = null;
    q.sprinting = false;
    q.sneaking = false;
    q.hideWidth = null;
    q.cover = null;
    q.stats.deaths++;
    // The victim may take revenge as a ghost; not for a duel it agreed to, and not for a revenge kill.
    q.revengeOn = by && !duelWin && !revenged ? by.id : null;
    let bonus = '';
    if (by) {
      by.stats.kills++;
      const pay = revenged ? REVENGE_REWARD : by.quest?.kind === 'devil' ? PRESTIGE_PER_KILL : by.quest?.kind === 'angel' && wasDevil ? PRESTIGE_PER_DEVIL : 0;
      if (pay && !revenged) by.quest!.count++;
      if (pay + bounty) {
        this.award(by, pay + bounty);
        bonus = ` (+${pay + bounty})`;
      }
    }
    const verb = how === 'sword' ? 'cut down' : 'shot';
    this.log(
      'kill',
      `${by ? by.name : 'Someone'} ${verb} ${q.name}${bonus}${revenged ? ': revenge!' : ''}. ${q.name} is a ghost now`,
      'bad',
      by ? [by.id, q.id] : [q.id],
      q.pos,
      undefined,
      weapon,
    );
    if (by && revenged) by.quest = null;
    if (group !== undefined) {
      const left = this.survivors(group).length;
      this.log('survival', left ? `${left} survivor${left === 1 ? '' : 's'} left in ${q.name}'s group` : `${q.name}'s survival group is wiped out`, 'info', [q.id], q.pos);
    }
  }

  // ---- survival --------------------------------------------------------------------

  /** Someone starts the gathering at a survival totem: whoever stands close when it runs out is in. */
  private startGathering(p: Player, t: Totem) {
    t.gatherUntil = this.time + SURVIVAL_GATHER_SECONDS;
    t.gatherBy = p.id;
    p.pickTarget = null;
    p.pickProgress = 0;
    this.log('gather', `${p.name} calls for a survival: stand close to the totem to join, it starts in ${SURVIVAL_GATHER_SECONDS} s`, 'info', [p.id], t.pos);
  }

  /** Starts the survivals whose gathering ran out. */
  private stepGatherings() {
    for (const t of this.totems) {
      if (t.gatherUntil === undefined || this.time < t.gatherUntil) continue;
      const members = this.players.filter((q) => !q.ghost && !q.quest && dist(q.pos, t.pos) <= SURVIVAL_RANGE);
      t.gatherUntil = undefined;
      t.gatherBy = undefined;
      if (!members.length) {
        this.log('gather', 'Nobody was at the survival totem when the survival started', 'info', [], t.pos);
        continue;
      }
      const group = `${t.id}@${this.time.toFixed(2)}`;
      for (const q of members) {
        q.quest = {
          kind: 'survival',
          until: this.time + SURVIVAL_SECONDS,
          count: 0,
          group,
          payAt: this.time + SURVIVAL_PAY_INTERVAL,
          revealUntil: this.time + SURVIVAL_REVEAL_SECONDS,
          revealAt: this.time + SURVIVAL_REVEAL_INTERVAL,
        };
        if (q.item === 'catapult') {
          q.item = this.armed(q);
          q.action = null;
        }
      }
      const names = members.map((q) => q.name).join(', ');
      this.log(
        'survival',
        `Survival! ${names} must stay alive for ${SURVIVAL_SECONDS / 60} minutes: +${SURVIVAL_BOUNTY} to anyone who kills one`,
        'bad',
        members.map((q) => q.id),
        t.pos,
      );
      this.relocateTotem(t, SURVIVAL_TOTEM_RESPAWN);
    }
  }

  /** A survivor alive is paid now and then, and lights up for everyone now and then. */
  private stepSurvival(p: Player) {
    const q = p.quest!;
    if (q.payAt !== undefined && this.time >= q.payAt) {
      q.payAt += SURVIVAL_PAY_INTERVAL;
      q.count += SURVIVAL_PAY;
      this.award(p, SURVIVAL_PAY);
    }
    if (q.revealAt !== undefined && this.time >= q.revealAt) {
      q.revealAt += SURVIVAL_REVEAL_INTERVAL;
      q.revealUntil = this.time + SURVIVAL_REVEAL_SECONDS;
      this.log('reveal', `${p.name} lights up: a survivor is here`, 'info', [p.id], p.pos);
    }
  }

  // ---- revenge -------------------------------------------------------------------

  /** The killer a player's revenge is on, if they are on one and the killer is still in the game. */
  revengeFoe(p: Player): Player | undefined {
    return p.quest?.kind === 'revenge' && p.quest.foe !== undefined ? this.player(p.quest.foe) : undefined;
  }

  /** The players on a revenge against p right now: they swore it at a judge totem after p killed them. */
  avengersOn(p: Player): Player[] {
    return this.players.filter((q) => q.quest?.kind === 'revenge' && q.quest.foe === p.id && !q.ghost);
  }

  /** The foes whose compass shows right now: your killer on a revenge, your opponent in a duel. */
  foeCompasses(p: Player): { foe: Player; kind: 'revenge' | 'duel' | 'devil' }[] {
    const out: { foe: Player; kind: 'revenge' | 'duel' | 'devil' }[] = [];
    const killer = (p.quest?.compassUntil ?? 0) > this.time ? this.revengeFoe(p) : undefined;
    if (killer) out.push({ foe: killer, kind: 'revenge' });
    const opponent = (p.duel?.compassUntil ?? 0) > this.time ? this.duelFoe(p) : undefined;
    if (opponent && opponent !== killer) out.push({ foe: opponent, kind: 'duel' });
    const devil = this.sensedDevil(p);
    if (devil && devil !== killer && devil !== opponent) out.push({ foe: devil, kind: 'devil' });
    return out;
  }

  /** The devil the devil finding ritual found, while its compass shows and they are still a devil (alive). */
  sensedDevil(p: Player): Player | undefined {
    const id = p.devilSense?.id;
    const q = id == null ? undefined : this.player(id);
    return q && !q.ghost && q.quest?.kind === 'devil' ? q : undefined;
  }

  /** Whether p (alive, not a devil) should be warned of a devil close by: the nearest one within range, if any. */
  devilNear(p: Player): Player | undefined {
    if (p.ghost || p.quest?.kind === 'devil') return undefined;
    const q = this.nearestDevil(p);
    return q && dist(p.pos, q.pos) <= DEVIL_WARN_RANGE ? q : undefined;
  }

  /** The nearest living devil to p, other than p. */
  private nearestDevil(p: Player): Player | undefined {
    let best: Player | undefined;
    for (const q of this.players) {
      if (q === p || q.ghost || q.quest?.kind !== 'devil') continue;
      if (!best || dist(p.pos, q.pos) < dist(p.pos, best.pos)) best = q;
    }
    return best;
  }

  /** The foe whose compass shows right now (the killer first, if both show). */
  foeCompass(p: Player): Player | undefined {
    return this.foeCompasses(p)[0]?.foe;
  }

  /** On a revenge, Sixth sense points to the killer for a while, wherever they are. */
  private senseKiller(p: Player) {
    if (p.quest?.kind !== 'revenge' || p.senseEnergy < SENSE_COST.revenge) return;
    p.senseEnergy -= SENSE_COST.revenge;
    p.quest.compassUntil = this.time + REVENGE_COMPASS_SECONDS;
  }

  // ---- rituals and duels -----------------------------------------------------------

  /** Whether a player can start this ritual now. */
  canRitual(p: Player, kind: RitualKind): boolean {
    if (p.ghost || p.ritual || p.senseEnergy < SENSE_COST[kind]) return false;
    return this.canRitualNow(p, kind);
  }

  /** How far along a ritual is, 0..1. */
  ritualProgress(p: Player): number {
    const r = p.ritual;
    return r ? Math.max(0, Math.min(1, (this.time - r.start) / Math.max(0.01, r.end - r.start))) : 0;
  }

  private startRitual(p: Player, kind: RitualKind | 'stop', friends?: string[]) {
    if (kind === 'stop') {
      p.ritual = null;
      if (p.duelSeek) {
        this.stopSeekingDuel(p);
        this.log('ritual', `${p.name} no longer looks for a duel`, 'info', [p.id], p.pos);
      }
      return;
    }
    if (!this.canRitual(p, kind)) return;
    // Rituals draw on Sixth sense, paid up front: one broken off is paid for all the same.
    p.senseEnergy -= SENSE_COST[kind];
    const t = this.time;
    p.ritual = { kind, start: t, end: t + (kind === 'duel' ? DUEL_RITUAL_SECONDS : kind === 'devil' ? DEVIL_RITUAL_SECONDS : COMPASS_RITUAL_SECONDS) };
    p.pickTarget = null;
    p.pickProgress = 0;
    if (kind === 'duel') {
      // Who a friends-only seeker accepts is kept on the host only.
      if (friends) this.duelFriends.set(p.id, new Set(friends));
      else this.duelFriends.delete(p.id);
    }
  }

  /** A ritual completes if the player kept still until its end; anything else breaks it off. */
  private stepRitual(p: Player, input: PlayerInput) {
    const r = p.ritual;
    if (!r || this.time === r.start) return;
    const broken =
      p.ghost || len(input.move) > 0.05 || input.use || input.jump || input.interact || !!p.action || !this.canRitualNow(p, r.kind);
    if (broken) {
      p.ritual = null;
      return;
    }
    if (this.time < r.end) return;
    p.ritual = null;
    if (r.kind === 'duel') {
      const friends = this.duelFriends.get(p.id);
      const friendsOnly = !!friends;
      p.duelSeek = { friendsOnly, since: this.time };
      // A call to friends involves the friends in the game, so it stands out in their feed.
      const called = friends ? this.players.filter((q) => q !== p && q.tag !== null && q.tag !== p.tag && friends.has(q.tag)).map((q) => q.id) : [];
      this.log('ritual', `${p.name} looks for a duel${friendsOnly ? ' with a friend' : ''}`, 'info', [p.id, ...called], p.pos);
    } else if (r.kind === 'devil') {
      const devil = this.nearestDevil(p);
      p.devilSense = { id: devil ? devil.id : null, until: this.time + DEVIL_COMPASS_SECONDS };
      this.log('ritual', `${p.name} senses where the nearest devil is`, 'info', [p.id], p.pos);
    } else if (p.duel) {
      p.duel.compassUntil = this.time + DUEL_COMPASS_SECONDS;
      this.log('ritual', `${p.name} senses where their opponent is`, 'info', [p.id], p.pos);
    }
  }

  /**
   * Whether a ritual under way can still complete (a duel may have begun or ended meanwhile):
   * calling for a duel when in none (a quest is no matter), sensing the opponent during one. Finding a devil works any time.
   */
  private canRitualNow(p: Player, kind: RitualKind) {
    return kind === 'devil' ? true : kind === 'duel' ? !p.duel : !!this.duelFoe(p);
  }

  private stopSeekingDuel(p: Player) {
    p.duelSeek = null;
    this.duelFriends.delete(p.id);
  }

  /** Whether a duel seeker accepts this opponent: anyone, or with friends only, a friend. */
  private acceptsDuel(p: Player, q: Player): boolean {
    if (!p.duelSeek!.friendsOnly) return true;
    const tags = this.duelFriends.get(p.id);
    return !!tags && q.tag !== null && q.tag !== p.tag && tags.has(q.tag);
  }

  /** Pairs up players who look for a duel, longest waiting first, wherever they are. */
  private matchDuels() {
    const seekers = this.players.filter((p) => p.duelSeek);
    if (seekers.length < 2) return;
    seekers.sort((a, b) => a.duelSeek!.since - b.duelSeek!.since);
    const matched = new Set<Player>();
    for (let i = 0; i < seekers.length; i++) {
      const a = seekers[i];
      if (matched.has(a)) continue;
      for (let j = i + 1; j < seekers.length; j++) {
        const b = seekers[j];
        if (matched.has(b) || !this.acceptsDuel(a, b) || !this.acceptsDuel(b, a)) continue;
        matched.add(a);
        matched.add(b);
        this.startDuel(a, b);
        break;
      }
    }
  }

  private startDuel(a: Player, b: Player) {
    const until = this.time + DUEL_SECONDS;
    for (const [p, foe] of [
      [a, b],
      [b, a],
    ] as const) {
      this.stopSeekingDuel(p);
      if (p.ritual?.kind === 'duel') p.ritual = null;
      // A first glimpse of where the opponent is; after that it takes the compass ritual.
      p.duel = { foe: foe.id, until, compassUntil: this.time + DUEL_COMPASS_SECONDS };
      // You duel with what you carry; empty-handed, you are lent a sword. A borrowed catapult stays in hand until it goes back.
      if (p.item !== 'catapult') {
        p.item = this.armed(p);
        p.action = null;
        p.combo = null;
        p.readyAt = this.time + 0.3;
      }
    }
    this.log('duel', `${a.name} and ${b.name} meet in a duel: ${DUEL_STAKE} Prestige at stake`, 'bad', [a.id, b.id]);
  }

  /** A player's duel opponent, if they are in a duel and the opponent is still in it too. */
  duelFoe(p: Player): Player | undefined {
    if (!p.duel) return undefined;
    const foe = this.player(p.duel.foe);
    return foe && foe.duel?.foe === p.id ? foe : undefined;
  }

  /** What goes in hand when a borrowed catapult goes back: what you carry, or in a duel, empty-handed, a lent sword. */
  armed(p: Player): Weapon | null {
    return p.carried ?? (p.duel ? 'sword' : null);
  }

  /** A duel ends when its time is up, or when the opponent left the game. */
  private stepDuel(p: Player) {
    const foe = this.duelFoe(p);
    if (!foe) this.clearDuel(p, 'your opponent left');
    else if (this.time >= p.duel!.until) this.finishDuel(p, foe, null, "time's up");
  }

  /** Ends a duel for one player: a lent sword goes back (a borrowed catapult stays in hand). */
  private endDuelFor(p: Player) {
    p.duel = null;
    if (p.ghost || p.item === 'catapult') return;
    p.item = p.carried;
    p.action = null;
    p.combo = null;
    if (p.ritual?.kind === 'compass') p.ritual = null;
  }

  private clearDuel(p: Player, why: string) {
    if (!p.duel) return;
    this.endDuelFor(p);
    this.log('duelEnd', `${p.name}'s duel is over: ${why}`, 'info', [p.id]);
  }

  /**
   * Ends a duel for both. The winner takes the stake from the loser; without a
   * winner (time ran out, someone else killed one of them) nobody pays.
   */
  private finishDuel(a: Player, b: Player, winner: Player | null, why: string) {
    for (const p of [a, b]) this.endDuelFor(p);
    if (winner) {
      const loser = winner === a ? b : a;
      winner.prestige += DUEL_STAKE;
      loser.prestige -= DUEL_STAKE;
      this.log('duelEnd', `${winner.name} won the duel against ${loser.name} (+${DUEL_STAKE}, ${loser.name} −${DUEL_STAKE})`, 'good', [winner.id, loser.id], loser.pos);
    } else {
      this.log('duelEnd', `The duel between ${a.name} and ${b.name} is over, ${why}: nobody wins`, 'info', [a.id, b.id]);
    }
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
    stepFall(p, dt);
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

  /**
   * Anyone alive and without a quest can borrow a catapult: it takes the weapon's place until handed back.
   * A duel is no quest: it goes on meanwhile.
   */
  canBorrowCatapult(p: Player): boolean {
    return !p.ghost && !p.quest && p.item !== 'catapult';
  }

  borrowCatapult(p: Player) {
    if (!this.canBorrowCatapult(p)) return;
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
      p.item = this.armed(p);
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


/**
 * The totems someone has found: seen with their own eyes or reached with the finding
 * spell. A remembered totem is forgotten when you come back and it is no longer there.
 * The map (for humans) and the bots' choices both use this, so nobody knows more than
 * they found.
 */
export class TotemMemory {
  readonly known = new Map<number, { kind: TotemKind; pos: Vec2 }>();

  /** Looks around; returns the totems found just now. */
  update(sim: Sim, p: Player): Totem[] {
    const found: Totem[] = [];
    for (const t of sim.totems) {
      if (!sim.canSeeTotem(p, t)) continue;
      const k = this.known.get(t.id);
      if (!k || dist(k.pos, t.pos) > 0.5) {
        found.push(t);
        this.known.set(t.id, { kind: t.kind, pos: { ...t.pos } });
      }
    }
    const look = totemSightRange(p.skills) * 0.8;
    for (const [id, k] of this.known) {
      if (dist(p.pos, k.pos) > look) continue;
      const t = sim.totems.find((x) => x.id === id);
      if (!t || t.readyAt > sim.time || dist(t.pos, k.pos) > 0.5) this.known.delete(id);
    }
    return found;
  }
}
