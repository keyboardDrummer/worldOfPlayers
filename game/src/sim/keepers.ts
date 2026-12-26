/**
 * Bots as customers and as shopkeepers.
 *
 * As a customer, a bot weighs the price against the walk: a dearer shop counts as further away (see shopDistance), so a cheap
 * village draws from afar, and a dear one keeps only those who live next door.
 *
 * As a keeper, a bot runs the shops it built. Now and then it comes by to set each price to what earns the most from the
 * players around, given what others ask. In a zone with villages (see zones.ts) it builds its shops together: it either founds
 * a village where many customers are closer to it than to anyone else, or adds what is missing to one. A village gets
 * a town square from it, with a name, and roads from there to the games close by.
 */
import { type BotBrain, enoughShacks } from './ai';
import {
  add,
  dist,
  fromHeading,
  heading,
  norm,
  Rng,
  scale,
  sub,
  Vec2,
  within,
  wrap,
} from './math';
import { ROAD_MAX } from './roads';
import {
  BUILD_DIST,
  BuildOrder,
  isShop,
  isWaypoint,
  Shack,
  SHACK_COST,
  SHACK_RANGE,
  ShackKind,
  shackSpec,
  TOWN_BOOST,
  UPKEEP_REACH,
  WAYPOINT_COST,
} from './shacks';
import {
  cleanLevel,
  ownerCut,
  PRICE_MAX,
  PRICE_STEP,
  priceMin,
  townAt,
  VILLAGE_LINK,
  VILLAGE_SHOPS,
} from './shops';
import type { Player, PlayerInput, Sim } from './sim';
import { WALK_SPEED } from './skills';

/** What a meter of walking is worth to a bot, in coins: about what it earns in the time that takes. */
export const WALK_COIN = 0.5;
/** Per kind of shop, about: what a sale is at the usual prices, how far bots go for it (meters), and how often each of them buys there (a minute). */
export const TRADE: Partial<Record<ShackKind, { list: number; reach: number; rate: number }>> = {
  boots: { list: 105, reach: 80, rate: 0.17 },
  fun: { list: 150, reach: 80, rate: 0.11 },
  melee: { list: 35, reach: 100, rate: 0.1 },
  ranged: { list: 35, reach: 100, rate: 0.08 },
};

/** How far a shop is to a customer who would pay the usual price (list) for something there: its higher (or lower) price counts as a longer (or shorter) walk. */
export const shopDistance = (sim: Sim, from: Vec2, s: Shack, list = TRADE[s.kind]?.list ?? 0) =>
  (sim.roads.route(from, s.pos)?.length ?? dist(from, s.pos)) + (list * (s.price - 1)) / WALK_COIN;

/** The shop of a kind that suits a customer best, and how far that is, if any is within reach. */
export function bestShop(sim: Sim, from: Vec2, kind: ShackKind, reach = Infinity, list?: number): { shop: Shack; far: number } | undefined {
  let best: { shop: Shack; far: number } | undefined;
  for (const s of sim.shacks) {
    if (s.kind !== kind) continue;
    const far = shopDistance(sim, from, s, list);
    if (far <= reach && (!best || far < best.far)) best = { shop: s, far };
  }
  return best;
}

/** Customers are not where they will be when they need something, so who goes where is not sharp: over about this many meters. */
const DRIFT = 15;
/** Prices a keeper considers go up or down by at most this much each time it comes by, at most this often (seconds). */
const PRICE_CHANGE = 0.1;
const PRICE_EVERY = 150;

/**
 * What a shop here would earn its owner a minute at this price, from the players there are now: each goes to it, to another shop or
 * to none, whichever is best. Customers it takes from the owner's other shops are no gain.
 */
export function takings(sim: Sim, kind: ShackKind, at: Vec2, level: number, owner: number, self?: Shack): number {
  const t = TRADE[kind];
  if (!t) return 0;
  const others = sim.shacks.filter((s) => s.kind === kind && s !== self && s.owner >= 0);
  const dearer = (price: number) => (t.list * (price - 1)) / WALK_COIN;
  let sum = 0;
  for (const q of sim.players) {
    if (q.id === owner || (q.ghost && !shackSpec(kind).ghosts)) continue;
    let rival = t.reach;
    let lost = 0;
    for (const s of others) {
      const far = dist(q.pos, s.pos) + dearer(s.price);
      if (far >= rival) continue;
      rival = far;
      lost = s.owner === owner ? ownerCut(kind, t.list, s.price) : 0;
    }
    const comes = 1 / (1 + Math.exp((dist(q.pos, at) + dearer(level) - rival) / DRIFT));
    sum += comes * (ownerCut(kind, t.list, level) - lost);
  }
  return sum * t.rate;
}

/** The price level (of those from lo to hi) at which a shop here earns its owner the most, and what that is a minute. */
export function bestLevel(sim: Sim, kind: ShackKind, at: Vec2, owner: number, self?: Shack, lo = priceMin(kind), hi = PRICE_MAX): { level: number; earns: number } {
  let best = { level: cleanLevel(kind, lo), earns: -Infinity };
  for (let level = cleanLevel(kind, lo); level <= hi + 1e-6; level = cleanLevel(kind, level + PRICE_STEP)) {
    const earns = takings(sim, kind, at, level, owner, self);
    if (earns > best.earns) best = { level, earns };
    if (level >= PRICE_MAX) break;
  }
  return best;
}

/** The shops of a village stand around a square, this far from its middle and with their fronts to it. There is room for five, with a waypoint in the middle. */
export const SQUARE = 7;
/** The middle of the square that a shop looks out on. */
export const squareOf = (s: Pick<Shack, 'pos' | 'turn'>): Vec2 => wrap(add(s.pos, scale(fromHeading(s.turn), SQUARE)));
const SLOTS = 10;

/** Shops of a kind keep this far apart (meters), as far as bots are concerned. */
const SAME_KIND = 95;
/** A new village needs room for at least this many shops. */
const ROOM = 4;
/** A founder looks at this many places, this far from the middle of a game (meters). */
export const SITES = 10;
export const SITE_NEAR = 16;
export const SITE_FAR = 32;
/** How long a keeper expects a shop to stand (minutes). */
const LIFE = 10;
/** Each other shop around the square makes a place this much better: customers come by for that one too. */
const COMPANY = 0.4;
/** It looks around for something to build this often (seconds)... */
const LOOK_EVERY = 6;
/** ...and gives up after this long (on top of the walk), and then leaves it for a while. */
const PATIENCE = 20;
/** The most roads it lays from its square. */
const ROADS = 2;
/** It pays for the upkeep of its waypoints when they have less than this left (seconds), this many coins at a time. */
const UPKEEP_LOW = 180;
const UPKEEP_PAY = 30;

interface Errand {
  /** Where it will stand, and the way it faces (its front will face the bot). */
  at: Vec2;
  /** Where the building will be. */
  spot: Vec2;
  facing: number;
  order: BuildOrder;
  until: number;
}

/** The part of a bot that runs its shops. */
export class Keeper {
  /** On its way to build this. */
  errand: Errand | null = null;
  private lookAt: number;
  /** The shop it walks to, to set its prices, and until when it tries. */
  private round: { shop: Shack; until: number } | null = null;
  /** The waypoint it walks to, to pay for its upkeep, and until when it tries. */
  private chore: { waypoint: Shack; until: number } | null = null;
  /** It just built a shop: its prices can be set right away. */
  private fresh = false;
  private readonly pricedAt = new Map<number, number>();
  /** Games no road could be laid to, by arena id. */
  private readonly noRoad = new Set<number>();
  constructor(
    private readonly brain: BotBrain,
    private readonly rng: Rng,
  ) {
    this.lookAt = brain.sim.time + rng.range(0, LOOK_EVERY);
  }

  private get sim(): Sim {
    return this.brain.sim;
  }
  private get me(): Player {
    return this.brain.player;
  }

  /** The shops it built. */
  shops(): Shack[] {
    const { id } = this.me;
    return this.sim.shacks.filter((s) => s.owner === id && isShop(s.kind));
  }

  /** What it is off to build, if it is a shop. */
  get building(): ShackKind | undefined {
    const kind = this.errand?.order.kind;
    return kind && isShop(kind) ? kind : undefined;
  }

  /** Whether it is on its way to build something, or to a shop or waypoint of its own. */
  get busy(): boolean {
    return !!this.errand || !!this.chore || !!this.round || this.fresh;
  }

  /** When a shop was last looked after. */
  private last = (s: Shack) => this.pricedAt.get(s.id) ?? -Infinity;

  /**
   * Whether it has work to do for its shops now: something to build, or prices to look at. `free`: whether it can leave what it
   * is doing; `idle`: whether it is between two things, for work that can wait.
   */
  wants(free: boolean, idle: boolean): boolean {
    const { sim } = this;
    if (!free) {
      this.errand = this.chore = this.round = null;
      return false;
    }
    if (this.errand && (sim.time > this.errand.until || (this.building && this.late(this.building, this.errand.spot)))) {
      this.errand = null;
      this.lookAt = sim.time + PATIENCE;
    }
    if (this.errand) return true;
    if (this.chore && (sim.time > this.chore.until || !sim.shacks.includes(this.chore.waypoint))) this.chore = null;
    if (this.chore) return true;
    if (this.round && (sim.time > this.round.until || !sim.shacks.includes(this.round.shop))) this.round = null;
    if (this.round) return true;
    if (!idle && !this.fresh) return false;
    this.fresh = false;
    const due = this.shops().filter((s) => sim.time - this.last(s) > PRICE_EVERY);
    if (!due.length) return false;
    const shop = due.reduce((a, b) => (dist(b.pos, this.me.pos) < dist(a.pos, this.me.pos) ? b : a));
    this.round = { shop, until: sim.time + PATIENCE + (1.3 * dist(shop.pos, this.me.pos)) / WALK_SPEED };
    return true;
  }

  /** Thinks about building, now and then. `shortages`: the kinds there are too few of. `reserve`: it builds only with this many times the cost in coins. */
  look(shortages: ShackKind[], reserve: number) {
    const { sim, me } = this;
    if (this.errand || this.chore || sim.time < this.lookAt) return;
    if (this.upkeep()) return;
    this.lookAt = sim.time + LOOK_EVERY;
    if (this.found() || this.road()) return;
    if (!sim.world.zoneAt(me.pos).villages || me.coins < SHACK_COST * reserve) return;
    this.lookForPlace(shortages);
  }

  /** Whether players have built enough shops of a kind (in a mixed world: in the zone of this spot): someone was first, then, if it was on its way to build one. */
  private enough(kind: ShackKind, spot: Vec2): boolean {
    const { sim } = this;
    const w = sim.world;
    const strip = w.stripAt(spot);
    const here = (x: { pos: Vec2 }) => w.stripAt(x.pos) === strip;
    return sim.shacks.filter((s) => s.kind === kind && s.owner >= 0 && here(s)).length >= enoughShacks(kind, sim.players.filter(here).length, w.zoneAt(spot));
  }

  /** Whether someone else was first: there are enough shops of this kind now, or there is one close to where it would build its own. */
  private late(kind: ShackKind, spot: Vec2): boolean {
    // (It chose the square, and builds at the side of it.)
    return this.enough(kind, spot) || this.crowded(kind, spot, SAME_KIND - SQUARE);
  }

  /** Whether a shop of this kind here is too close to another of the same kind. */
  private crowded(kind: ShackKind, at: Vec2, apart = SAME_KIND): boolean {
    const { sim } = this;
    return sim.shacks.some((s) => s.kind === kind && s.owner >= 0 && within(s.pos, at, apart));
  }

  /** The places around a square where a shop could stand. */
  private slots(square: Vec2, from = 0): Vec2[] {
    const { sim } = this;
    const all = Array.from({ length: SLOTS }, (_, i) => wrap(add(square, scale(fromHeading(from + (i * Math.PI * 2) / SLOTS), SQUARE))));
    return all.filter((c) => !sim.inArena(c) && !sim.spotProblem(c, 'melee'));
  }

  /** Looks for the best place for a shop: in its own village, in someone else's, or somewhere new. */
  private lookForPlace(shortages: ShackKind[]) {
    const { sim, me, rng } = this;
    if (!shortages.length) return;
    const mine = this.shops();
    const squares: Vec2[] = [];
    // A keeper stays with the village it has.
    for (const s of mine.length ? mine : sim.shacks.filter((x) => isShop(x.kind) && x.owner >= 0)) {
      const q = squareOf(s);
      // Only where there is room for one more: a full square must not keep it from building elsewhere.
      if (!squares.some((x) => within(x, q, SQUARE)) && this.slots(q).length) squares.push(q);
    }
    if (!mine.length) {
      const games = [...sim.ranges, ...sim.fields].map((g) => g.arena);
      for (let i = 0; i < SITES && games.length; i++) {
        const g = rng.pick(games);
        const c = sim.world.findLand(rng, g.center, Math.max(SITE_NEAR, g.radius + SQUARE), SITE_FAR);
        // Not right next to a village: there it joins, or stays away. And where it can have a town square of its own.
        if (sim.townSpotProblem(c)) continue;
        if (sim.shacks.some((s) => isShop(s.kind) && s.owner >= 0 && within(s.pos, c, VILLAGE_LINK + 2 * SQUARE))) continue;
        if (this.slots(c).length >= ROOM) squares.push(c);
      }
    }
    // A town that lost its shops has a square already.
    if (!mine.length)
      for (const t of sim.shacks) if (t.kind === 'town' && !squares.some((x) => within(x, t.pos, SQUARE)) && this.slots(t.pos).length) squares.push(t.pos);
    let best: { kind: ShackKind; square: Vec2; score: number } | undefined;
    const strip = sim.world.stripAt(me.pos);
    for (const square of squares) {
      // (What there are too few of is counted per zone: this is about the one it is in.)
      if (sim.world.stripAt(square) !== strip) continue;
      const company = sim.shacks.filter((s) => isShop(s.kind) && s.owner >= 0 && within(s.pos, square, SQUARE + 3)).length;
      for (const kind of shortages) {
        if (!TRADE[kind] || this.crowded(kind, square)) continue;
        const earns = bestLevel(sim, kind, square, me.id).earns * LIFE * (1 + COMPANY * company) * (townAt(sim.shacks, square) ? TOWN_BOOST : 1) * Math.exp(rng.range(-0.2, 0.2));
        // (Not the upkeep: what it expects to earn is on the low side, and in Frozen Hell bots then build too little for two villages.)
        const score = earns - SHACK_COST - dist(me.pos, square) * WALK_COIN;
        if (score > 0 && (!best || score > best.score)) best = { kind, square, score };
      }
    }
    if (!best) return;
    const { kind, square } = best;
    const turned = this.slots(square, rng.range(0, 1));
    const slots = turned.length ? turned : this.slots(square);
    // Next to the shops there are already, so the square fills up from one side.
    const near = (c: Vec2) => Math.min(...sim.shacks.map((s) => dist(s.pos, c)), Infinity);
    const at = slots.reduce((a, b) => (near(b) < near(a) ? b : a));
    this.goBuild({ kind, turn: 0 }, at, square);
    this.brain.onBuild(kind);
  }

  /** Sets off to build this here, with its front to `front`. */
  private goBuild(order: BuildOrder, spot: Vec2, front: Vec2) {
    const { sim, me } = this;
    const facing = heading(sub(spot, front));
    const at = wrap(add(spot, scale(fromHeading(facing), -BUILD_DIST)));
    this.errand = { at, spot, facing, order: { ...order, turn: facing + Math.PI }, until: sim.time + PATIENCE + (1.3 * dist(me.pos, at)) / WALK_SPEED };
  }

  /** Somewhere in the middle of a square with room for a waypoint or town square. */
  private inSquare(square: Vec2, kind: 'waypoint' | 'town'): Vec2 | undefined {
    const spots = [square, ...Array.from({ length: 6 }, (_, i) => wrap(add(square, scale(fromHeading((i * Math.PI) / 3), 2.2))))];
    return spots.find((c) => !this.sim.spotProblem(c, kind));
  }

  /** Its village, by the middle of its square and the shop of its own that looks out on it, if it has one and coins to spare for it. */
  private home(): { square: Vec2; shop: Shack } | undefined {
    const { sim, me } = this;
    if (me.coins < SHACK_COST * 1.5) return undefined;
    const [shop] = this.shops();
    if (!shop || !sim.world.zoneAt(shop.pos).villages) return undefined;
    const square = squareOf(shop);
    return sim.shacks.filter((s) => isShop(s.kind) && s.owner >= 0 && within(s.pos, square, SQUARE + 3)).length < VILLAGE_SHOPS ? undefined : { square, shop };
  }

  /** It makes its village a town: with a square, and a name. */
  private found(): boolean {
    const { sim, rng } = this;
    const home = this.home();
    if (!home || sim.townSpotProblem(home.square)) return false;
    const spot = this.inSquare(home.square, 'town');
    if (!spot) return false;
    this.goBuild({ kind: 'town', turn: 0, town: sim.freeTownName(rng.next()) }, spot, home.shop.pos);
    return true;
  }

  /** It lays roads from the square of its village to the games close by. */
  private road(): boolean {
    const { sim, me } = this;
    const home = this.roads ? this.home() : undefined;
    if (!home) return false;
    const { square, shop } = home;
    const hub = sim.shacks.find((s) => isWaypoint(s.kind) && within(s.pos, square, SQUARE));
    if (!hub) {
      this.noRoad.clear();
      const spot = this.inSquare(square, 'waypoint');
      if (!spot) return false;
      this.goBuild({ kind: 'waypoint', turn: 0 }, spot, shop.pos);
      return true;
    }
    if (sim.roads.roads.filter((r) => r.from === hub || r.to === hub).length >= ROADS) return false;
    const games = [...sim.fields, ...sim.ranges]
      .map((g) => g.arena)
      .filter((g) => !this.noRoad.has(g.id) && within(g.center, square, ROAD_MAX) && dist(g.center, square) - g.radius > 12)
      .sort((a, b) => dist(a.center, square) - dist(b.center, square));
    for (const g of games) {
      this.noRoad.add(g.id);
      const spot = wrap(add(g.center, scale(norm(sub(square, g.center)), g.radius + 1)));
      const turn = heading(sub(hub.pos, spot));
      if (sim.shacks.some((s) => isWaypoint(s.kind) && within(s.pos, spot, 10)) || sim.spotProblem(spot, 'waypoint')) continue;
      const road = sim.roadOptions(spot, turn).find((r) => r.to === hub);
      if (!road || road.problem || me.coins < SHACK_COST + WAYPOINT_COST + road.cost) continue;
      this.goBuild({ kind: 'waypoint', turn: 0, links: [hub.id] }, spot, hub.pos);
      return true;
    }
    return false;
  }
  /** Whether it lays roads (off: to measure what those do). */
  roads = true;

  /** As long as it has a shop, it keeps up the waypoints it built, and the one on its square, whoever built that. */
  private upkeep(): boolean {
    const { sim, me } = this;
    if (!this.roads || me.coins < UPKEEP_PAY * 2) return false;
    const shops = this.shops();
    if (!shops.length) return false;
    const square = squareOf(shops[0]);
    const low = sim.shacks.filter((s) => s.upkeepAt !== undefined && (s.owner === me.id || within(s.pos, square, SQUARE)) && sim.upkeepLeft(s) < UPKEEP_LOW);
    if (!low.length) return false;
    const waypoint = low.reduce((a, b) => (dist(b.pos, me.pos) < dist(a.pos, me.pos) ? b : a));
    this.lookAt = sim.time + LOOK_EVERY;
    this.chore = { waypoint, until: sim.time + PATIENCE + (1.3 * dist(waypoint.pos, me.pos)) / WALK_SPEED };
    return true;
  }

  /** Works for its shops. Returns where it wants to walk to, if anywhere. */
  work(input: PlayerInput): Vec2 | null {
    const { sim, me } = this;
    const e = this.errand;
    if (e) {
      if (dist(me.pos, e.at) > 0.5) return e.at;
      this.errand = null;
      if (sim.buildProblem(me, e.facing, e.order.kind)) {
        this.lookAt = sim.time + LOOK_EVERY;
        return null;
      }
      input.build = e.order;
      input.aim = e.facing;
      this.fresh = isShop(e.order.kind);
      return null;
    }
    const waypoint = this.chore?.waypoint;
    if (waypoint) {
      if (dist(me.pos, waypoint.pos) > UPKEEP_REACH - 0.8) return waypoint.pos;
      this.chore = null;
      // (Someone else may just have paid.)
      if (sim.upkeepLeft(waypoint) < UPKEEP_LOW && me.coins >= UPKEEP_PAY) input.payUpkeep = { to: waypoint.id, amount: UPKEEP_PAY };
      return null;
    }
    const shop = this.round?.shop;
    if (!shop) return null;
    if (dist(me.pos, shop.pos) > SHACK_RANGE - 0.8) return shop.pos;
    this.round = null;
    this.pricedAt.set(shop.id, sim.time);
    if (sim.shackAt(me) !== shop) return null;
    const [lo, hi] = shop.sales ? [shop.price - PRICE_CHANGE, Math.min(PRICE_MAX, shop.price + PRICE_CHANGE)] : [];
    const { level } = bestLevel(sim, shop.kind, shop.pos, me.id, shop, lo, hi);
    if (level !== shop.price) input.setPrice = level;
    return null;
  }
}
