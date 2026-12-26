/**
 * The rules of the game, one file per feature. Each has the feature's numbers and types, and a class that Sim takes over
 * (see `rules` below and Sim's constructor): its fields and methods become Sim's own, so `this` in them is the Sim.
 * The class can also say, in static fields,
 * - `lists`: which of its fields guests are sent;
 * - `ids`: its id counters, and which ids are in use, for whoever takes over as host;
 * - `orders`: what a player can ask for with one press (fields of PlayerInput), and how to clean up what a guest sends.
 *
 * A new feature: write its file and add it in the three places below. What it does every tick goes in Sim.step.
 */
import { BikeRules } from './bikes';
import { CombatRules } from './combat';
import { ContractRules } from './contracts';
import { CrownRules } from './crowns';
import { DuelRules } from './duels';
import { FlowerRules } from './flowers';
import { HerdRules } from './herding';
import { KeepUpRules } from './keepUp';
import { KiteRules } from './kites';
import { MonumentRules } from './monuments';
import { MovementRules } from './movement';
import { MushroomRules } from './mushrooms';
import { PackRules } from './packs';
import { PickpocketRules } from './pickpocketing';
import { PigeonRules } from './pigeons';
import { RevengeRules } from './revenge';
import { RoadRules } from './roads';
import { SenseRules } from './senses';
import { ShackRules } from './shacks';
import { ShoppingRules } from './shopping';
import { ShopRules } from './shops';
import { SneakRules } from './sneaking';
import { StormRules } from './storms';
import { SurvivalRules } from './survival';
import { TotemRules } from './totems';
import { TownRules } from './towns';
import { WarRules } from './war';
import { WaypointRules } from './waypoints';
import { ZeppelinRules } from './zeppelins';
import type { Sim } from '../sim';

export * from './bikes';
export * from './combat';
export * from './contracts';
export * from './crowns';
export * from './duels';
export * from './flowers';
export * from './herding';
export * from './keepUp';
export * from './kites';
export * from './monuments';
export * from './movement';
export * from './mushrooms';
export * from './packs';
export * from './pickpocketing';
export * from './pigeons';
export * from './revenge';
export * from './roads';
export * from './senses';
export * from './shacks';
export * from './shopping';
export * from './shops';
export * from './sneaking';
export * from './storms';
export * from './survival';
export * from './totems';
export * from './towns';
export * from './types';
export * from './war';
export * from './waypoints';
export * from './zeppelins';

export const RULES = [
  BikeRules,
  CombatRules,
  ContractRules,
  CrownRules,
  DuelRules,
  FlowerRules,
  HerdRules,
  KeepUpRules,
  KiteRules,
  MonumentRules,
  MovementRules,
  MushroomRules,
  PackRules,
  PickpocketRules,
  PigeonRules,
  RevengeRules,
  RoadRules,
  SenseRules,
  ShackRules,
  ShoppingRules,
  ShopRules,
  SneakRules,
  StormRules,
  SurvivalRules,
  TotemRules,
  TownRules,
  WarRules,
  WaypointRules,
  ZeppelinRules,
] as const;

/** Everything the features add to Sim. */
export interface AllRules
  extends BikeRules,
    CombatRules,
    ContractRules,
    CrownRules,
    DuelRules,
    FlowerRules,
    HerdRules,
    KeepUpRules,
    KiteRules,
    MonumentRules,
    MovementRules,
    MushroomRules,
    PackRules,
    PickpocketRules,
    PigeonRules,
    RevengeRules,
    RoadRules,
    SenseRules,
    ShackRules,
    ShoppingRules,
    ShopRules,
    SneakRules,
    StormRules,
    SurvivalRules,
    TotemRules,
    TownRules,
    WarRules,
    WaypointRules,
    ZeppelinRules {}

type Union<T> = T extends unknown ? keyof T : never;
type Rules = (typeof RULES)[number];
type Statics<K extends string> = Rules extends infer R ? (R extends Record<K, infer V> ? V : never) : never;
/** The fields of Sim that guests are sent. */
export type ListName = Union<Statics<'lists'>>;
export type OrderName = Union<Statics<'orders'>>;

const all = <V>(what: 'lists' | 'ids' | 'orders') => Object.assign({}, ...RULES.map((r) => (r as unknown as Record<string, object>)[what] ?? {})) as Record<string, V>;

/**
 * How a guest takes over each list: `shared` as received, `copied` when the guest moves the things on between updates (which
 * must not change what it received), `glided` when it also smooths where they are (see Guest in net.ts).
 */
export const LISTS = all<'shared' | 'copied' | 'glided'>('lists') as Record<ListName, 'shared' | 'copied' | 'glided'>;
export const IDS = all<(sim: Sim) => number[]>('ids');
/** Cleans up one order from a guest: undefined if it makes no sense. */
export const ORDERS = all<(x: unknown) => unknown>('orders') as Record<OrderName, (x: unknown) => unknown>;
