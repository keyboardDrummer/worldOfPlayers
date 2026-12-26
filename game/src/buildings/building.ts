/**
 * What every kind of building has in common. Each kind is described once, in a file of its own in this folder: its price
 * and rules, what bots do with it, how the menus, the map and the manual show it, and what it sells. The file next to it
 * that ends in `.model.ts` is how it looks in 3D (apart, because the rules also run without graphics).
 *
 * A new kind of building: write those two files, and add it to the lists in index.ts and models.ts.
 */
import type { Icon } from '../mapIcons';
import type { Vec2 } from '../sim/math';
import type { MonumentDesign } from '../sim/monuments';
import type { Shack } from '../sim/shacks';
import type { Player, Sim } from '../sim/sim';
import type { ShackKind } from './index';
import type { RoadPlan } from '../roadPlan';

/** Coins it takes to build a shack. An average player earns about this in three minutes. */
export const SHACK_COST = 400;
/** The builder's share of what others spend at their shack, in coins. It adds up over sales, and is paid in whole coins. */
export const SHACK_SHARE = 0.17;
/** A shack is solid, this far around its middle; arrows below its roof hit it. */
export const SHACK_RADIUS = 0.9;
export const SHACK_HEIGHT = 2.6;
/** Hits a shack takes: at the last one it comes down. */
export const SHACK_HP = 3;
/** A shop's upkeep: its owner pays this many coins, this often (seconds), wherever they are. */
export const SHOP_UPKEEP = 8;
export const SHOP_UPKEEP_EVERY = 60;
/** When they cannot, it falls apart this much later (seconds), unless they have the coins before that. */
export const SHOP_GRACE = 60;
/** For a devil who brings a shack down. Less than it costs, so nobody gains by building one for a friend to wreck. */
export const COINS_PER_SHACK = 200;

/** You are about to build it here: what the prompt can tell. */
export interface Placing {
  sim: Sim;
  me: Player;
  at: Vec2;
  plan: RoadPlan | null;
  /** "20 m north". */
  where: (p: Vec2) => string;
}

/** What this shop asks for something that usually costs this much. */
export type Asks = (list: number) => number;

/** A shop's window. */
export interface Stock {
  /** What to know about these goods. */
  note: string;
  /** The goods, as cards. */
  cards: string;
}

/** What sets the cost and measures of a building: its kind, and for some its size. */
export interface Built {
  kind: ShackKind;
  monument?: Pick<MonumentDesign, 'size'>;
}

/** What it costs and takes. */
export interface Measures {
  /** Coins it takes to build one (without its roads). */
  cost: number;
  /** Hits it takes when new. */
  hp: number;
  /** How far around its middle (or its post) it is solid. Arrows lower than its height hit it. */
  radius: number;
  height: number;
}

export interface Building extends Measures {
  id: ShackKind;
  /** The digit that chooses it in the building menu (Z). */
  key: number;
  name: string;
  /** "a smithy". */
  article: string;
  /** One line for the building menu. */
  blurb: string;
  color: number;
  /** For a kind that comes in sizes: the measures of this one (those of the kind itself are of the smallest). */
  sized?(b: Built): Measures | undefined;
  /** Whether you design it first, in a window of its own (see main.ts). */
  designed: boolean;
  /** The builder's share of what others spend there. */
  share: number;
  /** What a devil gets for bringing it down, if not the usual. */
  devilPay?: number;
  /** Only a post beside its middle is solid: how far off, and which way from its front. */
  post?: { dist: number; angle: number };
  /** Whether it sells something: a player at it can press E, it keeps SHACK_GAP from other shops, its owner pays upkeep, and lightning burns it down. */
  shop: boolean;
  /** Whether ghosts see and use it too. */
  ghosts: boolean;
  /** Whether roads can run to it. */
  roads: boolean;
  /** Whether one that belongs to nobody stands somewhere as long as no player has built one. */
  neutral: boolean;
  /** One for this many players is enough: bots build no more (Infinity: none). As many as pay their builders back, see balanceGuide.md. */
  playersPer: number;
  /** Whether a devil bot goes out of its way to bring it down. */
  botsWreck: boolean;
  /** Whether it falls apart when nobody pays ahead for its upkeep (see sim/rules/waypoints.ts). Shops take theirs from their owner (see sim/rules/shops.ts). */
  upkeep: boolean;
  /** What flies off when it is hit (left out: wood). */
  chips?(s: Shack): number[];
  /** Whether you go on placing the next one after building it. */
  keepPlacing: boolean;
  /** More for the prompt while you place it. */
  placing?(p: Placing): string;
  /** What it sells, for the window E opens. (The market has a window of its own: see shop.ts.) */
  stock?(me: Player, now: number, pictures: Map<string, string>, asks: Asks): Stock;
  /** What it is called in the map's legend; null: not in it. */
  legend: string | null;
  /** Its sign on the map, on a tile in its colour (see ../mapIcons.ts); how big that is, against the usual; and the colour of this one, if they differ. */
  sign: Icon;
  signSize: number;
  signColor?(s: Shack): number;
  /** The manual: how it looks and what it is for, and a section (or a whole page) of its own if it needs one. */
  manual: {
    look: string;
    use: string;
    section?: () => string;
    page?: { id: string; title: string; html: () => string };
  };
}

type Told = 'id' | 'key' | 'name' | 'article' | 'blurb' | 'color' | 'legend' | 'sign' | 'manual';

/** A building: what is not told is as for a shack. */
export const building = (b: Pick<Building, Told> & Partial<Building>): Building => ({
  cost: SHACK_COST,
  hp: SHACK_HP,
  designed: false,
  signSize: 0.85,
  upkeep: false,
  share: SHACK_SHARE,
  radius: SHACK_RADIUS,
  height: SHACK_HEIGHT,
  shop: true,
  ghosts: false,
  roads: false,
  neutral: true,
  playersPer: Infinity,
  botsWreck: true,
  keepPlacing: false,
  ...b,
});
