/**
 * Zones: the start, average and warzone (see designerGuide.md), which players know as Meadows, Midland and Frozen Hell. For now each zone is a game of its own:
 * there are three public games to choose from, and a private game is played in one of them.
 *
 * A zone forbids players nothing: anyone can attack anyone in all of them, though bots do not in the start zone. It sets the circumstances: which games
 * are around and what they pay, how open the land is, and how far it is to a weapon or back to life.
 */
import { BOT_KINDS, NEUTRAL_KINDS, ShackKind } from '../buildings';
import type { StormKind } from './storm';

export type ZoneId = 'start' | 'average' | 'warzone';
/** What you choose on the start screen: one zone, or the mixed world that has all three. */
export type WorldId = ZoneId | 'mixed';

/** The types of games, from the designer guide. */
export type GameType = 'soloSafe' | 'cooperativeSafe' | 'competitiveSafe' | 'competitiveRisky' | 'competitiveDangerous';

/** What is in the streams. To the rules they are all alike: nobody can cross them, but over a bridge. */
export type StreamKind = 'water' | 'lava' | 'canyon';

/** The shape of the land. */
export interface Terrain {
  /** Height of the hills, against the usual. */
  hills: number;
  boulders: number;
  trees: number;
  /** Chance that a tree grows on a spot tried inside and outside the groves: the higher outside, the less open land. */
  grove: number;
  open: number;
  /** Share of blossom trees among those outside the groves. */
  blossom: number;
  /** Meters of stream between two bridges: the fewer bridges, the more everyone must cross the same ones. */
  bridgeEvery: number;
}

export interface Zone {
  id: WorldId | 'plain';
  name: string;
  /** What to call it in a sentence: "Plain zone". */
  title: string;
  /** One line for the start screen. */
  blurb: string;
  /** What you can lose there, in a few words. */
  danger: string;
  /** What each type of game pays, against its base pay. */
  multiplier: Record<GameType, number>;
  /** Half the width of the map (it wraps around); left out: 160 m. Fewer meters, more games per walk: the land's counts below are for this size. */
  halfSize?: number;
  /** How many of each game there are. Left out: the usual number (see rules). */
  games: { blooms?: number; mushrooms?: number; herds?: number; shootSpots?: number; ballFields?: number; crowns?: number };
  totems: { devil?: number; angel?: number; survival?: number; judge?: number };
  /** The storm clouds that drift over the map, striking with lightning (see storm.ts). Left out: none. */
  storms?: StormKind[];
  /** How far a ghost is from the nearest revival totem, on average (meters). */
  reviveDistance: number;
  /** How keen bots are on a duel with each other there, against the usual. (A human who calls gets the usual answer.) */
  duelWish: number;
  /** How keen bots are to pick pockets there, against the most they ever are (see STEAL_WISH in ai.ts). Left out: they do not. */
  thieves?: number;
  /** Whether hidden crowns are a risky game there: whoever takes a crown off someone's head also takes what it paid them (see crown.ts). */
  riskyCrowns?: boolean;
  /**
   * Whether bots attack players there. Where they do not, they take no revenge and no contracts, and the angry ones
   * use only their slingshot, which kills nobody. Humans can attack anyone, and a duel is a duel.
   */
  botsFight: boolean;
  /** The kinds of which a neutral shack stands there while no player has built one (see Sim.keepNeutralShacks). */
  neutralShacks: ShackKind[];
  /** Whether bots build their shops together, in villages that compete with each other (see keepers.ts). Left out: where they happen to be. */
  villages?: boolean;
  /** Whether devils go out in packs, which makes villages raid each other (see rules/packs.ts), and players belong to one (see rules/war.ts). */
  war?: boolean;
  /** The shacks bots build when there are too few (see playersPer in ../buildings, and REBUILD_WAIT in ai.ts). */
  botShacks: ShackKind[];
  /** One of a kind for this many players is enough there, for the kinds where that is not the usual number (playersPer in ../buildings). */
  playersPer?: Partial<Record<ShackKind, number>>;
  terrain: Terrain;
  /** What the streams are there. Left out: water. */
  streams?: StreamKind;
  /**
   * A world of several zones: squares side by side from west to east, each as big as halfSize says, so that the world
   * is one square north-south (each zone runs all the way round that way) and as many squares long east-west. The first is centered on the start (x = 0); east of the last comes the first again.
   * Each strip is its zone: the land, the games and their pay, and what bots do there. Left out: one zone everywhere.
   */
  strips?: Zone[];
}

const USUAL_LAND: Terrain = { hills: 1, boulders: 260, trees: 900, grove: 0.9, open: 0.06, blossom: 0.7, bridgeEvery: 50 };

/** No zone in particular: everything as the rules have it, at base pay. For playtests and unit tests. */
export const PLAIN: Zone = {
  id: 'plain',
  name: 'Plain',
  title: 'Plain zone',
  blurb: '',
  danger: '',
  multiplier: { soloSafe: 1, cooperativeSafe: 1, competitiveSafe: 1, competitiveRisky: 1, competitiveDangerous: 1 },
  games: {},
  totems: {},
  reviveDistance: 40,
  duelWish: 1,
  botsFight: true,
  neutralShacks: [],
  botShacks: BOT_KINDS,
  terrain: USUAL_LAND,
};

/**
 * The numbers of games follow the shares in the designer guide. Solo safe: flower hunt and pigeon shoot. Cooperative safe:
 * keep-up and herding. Competitive safe: the hidden crown and mushrooms (in the warzone the crown is competitive risky). Competitive dangerous: the devil, angel and survival quests, and duels.
 * Competitive risky is also pickpocketing: it has no place of its own, so it is not counted here. (The warzone
 * has one flower hunt and one pigeon shoot: a little over its share, but fewer would leave one of them out.)
 */
export const ZONES: (Zone & { id: ZoneId })[] = [
  {
    id: 'start',
    name: 'Meadows',
    title: 'Meadows',
    blurb: 'Sunny grassland with long views, and three roaming storm clouds, two small and one big. Safe games: flower hunts, pigeon shoots, keep-up, herding, hidden crowns and mushrooms. Now and then someone picks a pocket.',
    danger: 'AI players do not kill you here, but some steal; mind the lightning',
    multiplier: { soloSafe: 1, cooperativeSafe: 1, competitiveSafe: 1, competitiveRisky: 1, competitiveDangerous: 1 },
    halfSize: 130,
    games: { blooms: 3, mushrooms: 3, herds: 2, shootSpots: 3, ballFields: 3, crowns: 2 },
    totems: { devil: 0, angel: 0, survival: 0, judge: 3 },
    storms: ['light', 'light', 'big'],
    reviveDistance: 28,
    duelWish: 0,
    thieves: 0.35,
    botsFight: false,
    neutralShacks: NEUTRAL_KINDS,
    botShacks: BOT_KINDS,
    villages: true,
    // Three of each for 40 players, like the cobblers: enough for three villages.
    playersPer: { melee: 13, ranged: 13 },
    terrain: { hills: 0.6, boulders: 73, trees: 345, grove: 0.5, open: 0.045, blossom: 0.9, bridgeEvery: 40 },
  },
  {
    id: 'average',
    name: 'Midland',
    title: 'Midland',
    blurb: 'Desert cut by deep canyons, with green oases, and one big roaming storm cloud. Safe games that pay more, crowns whose coins others can take, and the odd devil, angel and survival.',
    danger: 'You can be robbed, and killed; mind the lightning',
    multiplier: { soloSafe: 1.5, cooperativeSafe: 1.5, competitiveSafe: 1.5, competitiveRisky: 1, competitiveDangerous: 1 },
    games: { blooms: 1, mushrooms: 2, herds: 2, shootSpots: 1, ballFields: 3, crowns: 4 },
    totems: { devil: 1, angel: 1, survival: 1, judge: 2 },
    storms: ['big'],
    reviveDistance: 40,
    duelWish: 0.35,
    thieves: 0.5,
    riskyCrowns: true,
    botsFight: true,
    neutralShacks: NEUTRAL_KINDS,
    botShacks: BOT_KINDS,
    villages: true,
    // More shops than usual, for more than one village: about as many as still pay.
    playersPer: { boots: 10, melee: 10, ranged: 13, fun: 20 },
    terrain: USUAL_LAND,
    streams: 'canyon',
  },
  {
    id: 'warzone',
    name: 'Frozen Hell',
    title: 'Frozen Hell',
    blurb: 'Snowy forest cut by rivers of lava, with few bridges. Packs of devils that raid villages, thieves everywhere, the odd survival, and crowns whose coins others can take.',
    danger: 'Expect to die, often',
    multiplier: { soloSafe: 3, cooperativeSafe: 2.5, competitiveSafe: 2.5, competitiveRisky: 2, competitiveDangerous: 2 },
    games: { blooms: 1, mushrooms: 2, herds: 1, shootSpots: 1, ballFields: 1, crowns: 4 },
    totems: { devil: 5, angel: 0, survival: 1, judge: 1 },
    storms: ['big'],
    reviveDistance: 58,
    duelWish: 1,
    thieves: 1,
    riskyCrowns: true,
    botsFight: true,
    neutralShacks: NEUTRAL_KINDS,
    botShacks: BOT_KINDS,
    villages: true,
    war: true,
    // Four of each for 40 players, and two markets: villages to raid. They pay there.
    playersPer: { boots: 10, melee: 10, ranged: 10, fun: 20 },
    terrain: { hills: 1.3, boulders: 420, trees: 1500, grove: 0.95, open: 0.2, blossom: 0, bridgeEvery: 85 },
    streams: 'lava',
  },
];

const [START, AVERAGE, WARZONE] = ZONES;

/**
 * All three zones in one world: four squares of 320 x 320 m side by side, 1280 m east-west and 320 m north-south. From
 * west to east: average, start, average, warzone, and past the warzone the first average again; walking north or south
 * you stay in the same zone, all the way round. So the two average zones lie between the start and the warzone, and you
 * can walk from any zone into the next one. Each square has that zone's games, as if it were that zone's own game (the
 * start's land spread over the bigger area at the same density); the bigger map is for four times the players.
 */
export const MIXED: Zone & { id: 'mixed' } = {
  ...AVERAGE,
  id: 'mixed',
  name: 'Mixed',
  title: 'Mixed world',
  blurb: 'All three zones side by side, without borders: desert and canyons on either side of the Meadows, and Frozen Hell beyond them.',
  danger: 'Safe in the Meadows, deadly at the far side',
  // Half of each zone's square (see World: the mixed world is as many squares long east-west).
  halfSize: 160,
  games: {},
  totems: {},
  neutralShacks: [],
  strips: [START, AVERAGE, WARZONE, AVERAGE],
};

/** The worlds to choose from on the start screen: each zone on its own, and the mixed world. */
export const WORLDS: (Zone & { id: WorldId })[] = [...ZONES, MIXED];

export const isZoneId = (x: unknown): x is ZoneId => ZONES.some((z) => z.id === x);
export const isWorldId = (x: unknown): x is WorldId => WORLDS.some((z) => z.id === x);
/** The zone or world with this id; the plain one for anything else. */
export const zoneOf = (id: unknown): Zone => WORLDS.find((z) => z.id === id) ?? PLAIN;
/** What a game of this type pays in a zone, for this base pay. */
export const zonePay = (zone: Zone, type: GameType, base: number) => Math.round(base * zone.multiplier[type]);
