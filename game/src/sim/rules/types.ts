/** What a player is, does and gets told: types that all the rules share. */
import type { Crowned } from '../crown';
import { Donation } from '../monuments';
import { Ride } from '../bike';
import { Boot } from '../boots';
import { ContractOrder } from '../contracts';
import { Outfit, Wardrobe } from '../cosmetics';
import { Emote } from '../emotes';
import { sub, v, Vec2 } from '../math';
import { BuildOrder } from '../shacks';
import { SeekKind, Skills } from '../skills';
import { Weapon } from '../weapons';
import { VehicleKind } from './bikes';

export type Cover = 'bush' | 'tree';
/** The places that can be too full for another player. */
export type CrowdedPlace = 'bloom' | 'shoot' | 'ball' | 'crown';
/** Why bots are angry at someone: the full place they walked into, and who are out to kill them for it (player ids). */
export interface Unwelcome {
  place: CrowdedPlace;
  hunters: number[];
}
/** From this far off an emoji over someone's head is noticed (name tags show up to 45 m). */
export const EMOTE_RANGE = 30;
export type TotemKind = 'devil' | 'angel' | 'revive' | 'survival' | 'judge' | 'law';
export type Item = Weapon | 'slingshot';
export type Sport = 'pigeons';
export type QuestKind = 'devil' | 'angel' | 'revenge' | 'survival';
/** The rituals: look for a duel, (during one) sense where your opponent is, or find the nearest devil. */
export type RitualKind = 'duel' | 'compass' | 'devil' | 'flowerGuide';
export interface PlayerInput {
  /** Desired move direction in world space, length 0..1. */
  move: Vec2;
  sprint: boolean;
  /** Held: start a game at a marker, take a totem's quest, revive, or pick a flower. */
  interact: boolean;
  /** AI players only: what they hold E for is the pocket they are at (they may hold it for something else with someone in front of them). */
  pickpocket?: boolean;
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
  /** Held down: raise the shield and keep it up (the right mouse button). The only way with a sword in the other hand. */
  block?: boolean;
  /** Pressed this tick: jump. */
  jump?: boolean;
  /** Direction to attack or block in (radians); defaults to the facing. */
  aim?: number;
  /** How far away a bow or catapult shot should come down (meters). */
  aimDist?: number;
  /** The height (above sea level) the shot should be at when it gets there. Defaults to chest height. */
  aimY?: number;
  /** Held as a slingshot draw ends: lower it without shooting (the mark is gone). */
  holdFire?: boolean;
  /** Optional facing override (radians). */
  face?: number;
  /** Held: sneak (slower, and only seen up close). */
  sneak?: boolean;
  /** Pressed this tick: show this emoji over your head. Only AI players do. */
  emote?: Emote;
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
  /** Pressed this tick, at a shack that sells it: buy this weapon (it replaces what you carry). */
  arm?: Weapon;
  /** Pressed this tick, at a shop of your own: ask this many times the usual prices (see shops.ts). */
  setPrice?: number;
  /** Pressed this tick, at a cobbler: buy these boots (the same kind again: a new pair). */
  boots?: Boot;
  /** Pressed this tick, at a vehicle shop: buy a bike or a zeppelin. */
  buyVehicle?: VehicleKind;
  /** Pressed this tick: get on the bike next to you (or up the ladder of a zeppelin), or off the one you are on. */
  mount?: boolean;
  /** Pressed this tick, close to a storm: put your kite up, or take it down (see kites.ts). */
  kite?: boolean;
  /** Pressed this tick: build this shack in front of you, turned this way. */
  build?: BuildOrder;
  /** Pressed this tick: put coins in the donation box of the monument next to you. */
  donate?: Donation;
  /** Pressed this tick: put coins in the waypoint you stand at, for its upkeep. */
  payUpkeep?: Donation;
  /** Pressed this tick: make this contract for other players (see contracts.ts), or take the one with this id. */
  contract?: ContractOrder;
  takeContract?: number;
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
  /** Kills (devil), devils killed (angel) or coins earned (survival) so far. */
  count: number;
  /** A survival's group, or a pack of devils: the same for all its members. */
  group?: string;
  /** During a survival: the next payment is due at this time. */
  payAt?: number;
  /** During a survival: everyone can see where this survivor is until this time; the next time that happens. */
  revealUntil?: number;
  revealAt?: number;
  /** The killer a revenge is on (player id). */
  foe?: number;
  /** A revenge someone else left, taken at a law totem: whose killing it is for (player id). */
  law?: number;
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
  /** A sensed flower (null: none found), marked until the given time. guide: found by the flower finding ritual, which moves on to the next flower when this one is gone. */
  sense: { flowerId: number | null; until: number; guide?: boolean } | null;
  /** The totem finding spell: a compass to the nearest totem of a kind (null: none there right now), until the given time. */
  seek: { kind: SeekKind; totemId: number | null; until: number } | null;
  /** A human's friend tag (a hash of their friend code), so friends can sense them; null for AI players. */
  tag: string | null;
  /** Sixth sense on your friends: the players found (empty: none in this game), with a compass to them until the given time. */
  friendSense: { ids: number[]; until: number } | null;
  /** The devil finding ritual: the devil found (null: none out right now), with a compass to them until the given time. */
  devilSense: { id: number | null; until: number } | null;
  /** The flower or mushroom being picked (they share one series of ids), and for how many seconds so far. */
  pickTarget: number | null;
  pickProgress: number;
  /** Holding E on a teleporter: for how long (seconds). Below 0: just taken, and E must be let go first. */
  warp?: number;
  /** Picking someone's pocket: whose (player id), since when, and when it succeeds. */
  steal: { victim: number; start: number; end: number } | null;
  /** The last theft from this player: when, what it took, and whether they noticed yet. Forgotten once they can be robbed again. */
  robbed: { at: number; coins: number; noticed: boolean } | null;
  /** Coins: the score, and what is spent at the shops and shacks. */
  coins: number;
  /** Clothes, accessories and songs bought, by id (see cosmetics.ts and tracks.ts). */
  owned: string[];
  /** What is worn: at most one item per slot. Only for looks. */
  outfit: Outfit;
  /** A ghost was hit by a weapon. It walks to a revival totem to come back. */
  ghost: boolean;
  /** A ghost's killer (player id), on whom it can take revenge at a judge totem. Null: no revenge to take. */
  revengeOn: number | null;
  /** Whoever killed them last (player id), also once they are back: they can put a reward on them from anywhere. */
  killedBy: number | null;
  /** In a zone at war: the village they belong to, by name, if any (see war.ts). */
  village?: string;
  /** On a kill contract from another player: Sixth sense points to the target until this time. */
  markSense: { id: number; until: number } | null;
  /**
   * What they carry now: a weapon bought at a shack, theirs until they die.
   * Null: nothing but the slingshot, which everyone has: they start, and come back to life, with only that.
   */
  carried: Weapon | null;
  /** When that wears out (0: never). */
  carriedUntil: number;
  /** The boots worn: plain shoes, or boots bought at a cobbler (worn out at bootsUntil, lost on death). */
  boots: Boot;
  /** When the bought boots wear out (sim time); 0 in plain shoes. */
  bootsUntil: number;
  /** On skates: the speed picked up by going straight, 0 (slower than walking) to 1 (top speed), and the way they last went. */
  glide: number;
  glideDir: number;
  /** On a bike or a zeppelin, or getting on or off one. */
  ride: Ride | null;
  /** The storm (id) they fly a kite at, if any. */
  kite: number | null;
  /** What is in hand: what they carry, a duel's sword (lent to the empty-handed), the slingshot (carrying nothing else), or nothing (a ghost). */
  item: Item | null;
  /** The emoji over their head, until the given time. */
  emote: { kind: Emote; until: number } | null;
  /** Bots are angry at them for joining a full place. Kept while they are a ghost, to tell what they were killed for. */
  unwelcome: Unwelcome | null;
  /** Stunned by a slingshot stone until this time: they cannot move or act. 0: never stunned. */
  stunnedUntil: number;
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
  /** Wearing the crown (see crown.ts). */
  crown: Crowned | null;
  stats: { picked: number; trampled: number; kills: number; deaths: number; pigeons: number; disarms: number };
  input: PlayerInput;
}
export type EndReason = 'time' | 'cleared';
export interface GameResult {
  sport: Sport;
  gameId: number;
  arenaId: number;
  center: Vec2;
  startedBy: number;
  /** Pigeons hit, per player id. */
  picks: Record<number, number>;
  /** Pigeons hit in all. */
  picked: number;
  /** Pigeons that flew off. */
  trampled: number;
  /** Coins earned per player id. */
  earned?: Record<number, number>;
  reason: EndReason;
  endedAt: number;
}
export type EventKind = 'info' | 'good' | 'bad';
export type EventType =
  | 'post'
  | 'pick'
  | 'mushroom'
  | 'deer'
  | 'glass'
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
  | 'kite'
  | 'revive'
  | 'serve'
  | 'pass'
  | 'drop'
  | 'sling'
  | 'stun'
  | 'pigeon'
  | 'flock'
  | 'flockGone'
  | 'flush'
  | 'buy'
  | 'arm'
  | 'village'
  | 'pack'
  | 'grab'
  | 'bike'
  | 'bikeEnd'
  | 'zeppelin'
  | 'zeppelinHit'
  | 'zeppelinDown'
  | 'build'
  | 'crown'
  | 'crownDrop'
  | 'crownGone'
  | 'glint'
  | 'donate'
  | 'upkeep'
  | 'upkeepBack'
  | 'upkeepLow'
  | 'upkeepOut'
  | 'teleport'
  | 'shackHit'
  | 'shackDown'
  | 'block'
  | 'raise'
  | 'stick'
  | 'disarm'
  | 'ritual'
  | 'duel'
  | 'duelEnd'
  | 'revenge'
  | 'law'
  | 'gather'
  | 'survival'
  | 'reveal'
  | 'steal'
  | 'robbed'
  | 'lightning'
  | 'wornOut'
  | 'contract'
  | 'contractTaken'
  | 'contractDone'
  | 'contractLost'
  | 'contractOver'
  | 'weaponWorn';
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

