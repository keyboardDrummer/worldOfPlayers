/**
 * Shacks: the buildings that sell weapons, boots and vehicles, and the market with clothes and songs. None stand on the map at the start:
 * a living player builds one, for a good deal of coins. From then on a share of every
 * sale goes to its builder. A shack takes a few hits before it comes down, and a
 * devil is richly paid for bringing one down.
 *
 * What the kinds are, and everything that is different about each, is in ../buildings: here is only what holds for all.
 */
import type { Monument, MonumentDesign } from './monuments';
import { Built, Measures, SHACK_RADIUS } from '../buildings/building';
import { ShackKind, shackSpec } from '../buildings';
import {
  add,
  fromHeading,
  scale,
  Vec2,
  wrap,
} from './math';
import { Weapon, weaponClass } from './weapons';

export {
  BOT_KINDS,
  isShackKind,
  NEUTRAL_KINDS,
  SHACKS,
  shackSpec,
} from '../buildings';
export type { ShackKind } from '../buildings';
export {
  COINS_PER_SHACK,
  SHACK_COST,
  SHACK_HEIGHT,
  SHACK_HP,
  SHACK_RADIUS,
  SHACK_SHARE,
  SHOP_GRACE,
  SHOP_UPKEEP,
  SHOP_UPKEEP_EVERY,
} from '../buildings/building';
export * from '../buildings/teleporter';
export * from '../buildings/townSquare';
export * from '../buildings/waypoint';
export { WEAPON_SHARE } from '../buildings/weaponShop';

/** Whether ghosts see and use this kind of shack too. */
export const seenByGhosts = (kind: ShackKind) => shackSpec(kind).ghosts;
/** Whether a building sells something. */
export const isShop = (kind: ShackKind) => shackSpec(kind).shop;
/** Whether roads can run to it. */
export const isWaypoint = (kind: ShackKind) => shackSpec(kind).roads;
/** Which shack sells a weapon. */
export const shackFor = (w: Weapon): ShackKind => (weaponClass(w) === 'bow' ? 'ranged' : 'melee');

export interface Shack {
  id: number;
  kind: ShackKind;
  pos: Vec2;
  /** Which way its front faces (a heading, in radians): chosen by the builder. */
  turn: number;
  /** Hits it can still take. */
  hp: number;
  /** Who built it (player id), and their name, also for when they have left. */
  owner: number;
  ownerName: string;
  /** Coins others have spent here: whatever its prices were. */
  sales: number;
  /** What its owner has earned with it. They have been paid the whole coins of it. */
  earned: number;
  /** A shop only: its prices, against the usual ones (see shops.ts). */
  price: number;
  /** A shop only: when its owner pays its next upkeep. */
  dueAt?: number;
  /** A shop only: its owner could not pay its upkeep, and it falls apart then if they still cannot. */
  fallsAt?: number;
  /** A shop only: the name of the town it is in, if any (see Sim.nameTowns). */
  village?: string;
  /** A town square only: the name its builder gave the town. */
  town?: string;
  /** A monument only: its size, looks and text. */
  monument?: Monument;
  /** A waypoint only: the older waypoints (ids) its builder ran a road to. Those that are gone no longer count. */
  links?: number[];
  /** A waypoint only: coins players put in it for its upkeep that are not used yet, by player (id). Each has at least one. */
  upkeep?: { id: number; name: string; coins: number }[];
  /** A waypoint only: when it uses the next coin, or falls apart if there is none. */
  upkeepAt?: number;
  /** A waypoint only: its upkeep has nearly run out, and those it concerns were told. */
  upkeepLow?: boolean;
  /** A teleporter only: the older one (id) it was linked to when it was built (see Sim.gateOf). */
  gate?: number;
}

/** A building order: which shack, and which way its front faces. */
export interface BuildOrder {
  kind: ShackKind;
  turn: number;
  /** For a monument: what it should be like. */
  monument?: MonumentDesign;
  /** For a waypoint: the waypoints (ids) to run a road to. */
  links?: number[];
  /** For a teleporter: the teleporter (id) to link it to. */
  gate?: number;
  /** For a town square: the name of the town. */
  town?: string;
}

const measures = (b: Built): Measures => shackSpec(b.kind).sized?.(b) ?? shackSpec(b.kind);
/** Hits this building takes when new. */
export const shackHp = (b: Built) => measures(b).hp;
/** Coins it takes to build this (a waypoint: without roads). */
export const shackCost = (b: Built) => measures(b).cost;
export const shackShare = (kind: ShackKind) => shackSpec(kind).share;
/** Coins a shack at the usual prices has paid its builder after this many coins of sales. (The bit extra is for rounding errors.) */
export const shackEarned = (kind: ShackKind, sales: number) => Math.floor(sales * shackShare(kind) + 1e-6);
/** This close (to its middle), a living player can use a shack. */
export const SHACK_RANGE = 3.5;
/** A shack is built this far in front of you, on clear ground this wide around its middle. */
export const BUILD_DIST = 2.8;
export const BUILD_CLEAR = 1.3;
/** Shacks keep this far apart, and this far from totems, posts and game markers. */
export const SHACK_GAP = 8;
/** A building that sells nothing keeps this far from any other: a waypoint may stand right between the shops of a village. */
export const BUILDING_GAP = 3.5;
/** The most the ground may differ in height under a shack. */
export const BUILD_SLOPE = 1.2;
/** How far around its middle (or its post) a building is solid. */
export const shackRadius = (b: Built) => measures(b).radius;
/** Arrows lower than this hit it. */
export const shackHeight = (b: Built) => measures(b).height;
/** How much further than a shack a building must stay from things, and its builder from it: monuments can be big. */
export const extraRoom = (b: Built) => (b.monument ? Math.max(0, shackRadius(b) - SHACK_RADIUS) : 0);
/** Where a building is solid and can be hit, and how far around that. */
export const shackBody = (s: Pick<Shack, 'kind' | 'pos' | 'turn' | 'monument'>): { pos: Vec2; radius: number } => {
  const { post } = shackSpec(s.kind);
  return { pos: post ? wrap(add(s.pos, scale(fromHeading(s.turn + post.angle), post.dist))) : s.pos, radius: shackRadius(s) };
};
