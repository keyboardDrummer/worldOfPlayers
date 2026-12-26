/**
 * Roads: a player builds waypoints, and pays by the meter for roads to waypoints that are there already. The living
 * are faster on a road, whoever built it. A road is there as long as the waypoints at both its ends are, so
 * bringing one down (or lightning) takes its roads with it.
 *
 * Roads curve. One leaves a waypoint straight ahead, back, left or right (whichever is closest to where it is going),
 * so a waypoint in the middle of a road makes no corner, and turning it shapes the curve. In between, a road
 * bends around trees and boulders. It cannot cross a river, except over a bridge that is close to its way.
 *
 * A teleporter is a waypoint too (see shacks.ts): roads run to it just the same.
 *
 * Only the waypoints are in the game's state: where a road runs follows from the two at its ends and the land, so every
 * browser works it out for itself.
 */
import {
  add,
  dist,
  dot,
  fromHeading,
  heading,
  len,
  norm,
  scale,
  sub,
  v,
  Vec2,
  within,
  wrap,
  wrapX,
  wrapZ,
} from './math';
import {
  ROAD_HALF_WIDTH,
  ROAD_LINKS,
  ROAD_MAX,
  ROAD_SPEED,
  roadCost,
  WAYPOINT_RADIUS,
} from '../buildings/waypoint';
import { isWaypoint, Shack, shackBody } from './shacks';
import { World } from './world';

export {
  ROAD_HALF_WIDTH,
  ROAD_LINKS,
  ROAD_MAX,
  ROAD_METER_COST,
  ROAD_SPEED,
  roadCost,
} from '../buildings/waypoint';

/** About how far apart the points along a road are. */
const STEP = 1.5;
/** A road takes a bridge if that makes its way at most this much longer: this many times, and this many meters on top. */
const BRIDGE_DETOUR = 1.3;
const BRIDGE_EXTRA = 8;

/** One end of a road. */
export type RoadEnd = Pick<Shack, 'pos' | 'turn'>;

export interface Road {
  /** Along its middle. Not wrapped: it runs on from the first point, also across the edge of the map. */
  points: Vec2[];
  length: number;
  /** Why it cannot be built, in a few words; null when it can. */
  problem: string | null;
}

/** Of the four ways a road can leave a waypoint, the one closest to a direction. */
function arm(turn: number, dir: Vec2): Vec2 {
  const quarter = Math.PI / 2;
  return fromHeading(turn + Math.round((heading(dir) - turn) / quarter) * quarter);
}

/** A smooth curve from a to b that leaves along `da` and arrives along `db`; without its last point. */
function curve(a: Vec2, da: Vec2, b: Vec2, db: Vec2): Vec2[] {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(d / STEP));
  const p = add(a, scale(da, d / 3));
  const q = add(b, scale(db, -d / 3));
  return Array.from({ length: n }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    const [k0, k1, k2, k3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return v(k0 * a.x + k1 * p.x + k2 * q.x + k3 * b.x, k0 * a.z + k1 * p.z + k2 * q.z + k3 * b.z);
  });
}

/** Whether a road can lie here: no part of it in a river. */
const dry = (w: World, p: Vec2, side: Vec2) => [0, 0.6, -0.6].every((k) => !w.blocked(wrap(add(p, scale(side, k)))));

/** The way across a road at point i. */
function across(points: Vec2[], i: number): Vec2 {
  const a = points[Math.max(0, i - 1)];
  const b = points[Math.min(points.length - 1, i + 1)];
  const d = norm(v(b.x - a.x, b.z - a.z));
  return v(-d.z, d.x);
}

/** The bridge to take from a to b (not wrapped: b is where it is seen from a), as its two ends in order, if one is close to the way. */
function bridgeEnds(w: World, a: Vec2, b: Vec2): [Vec2, Vec2] | undefined {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  let best: [Vec2, Vec2] | undefined;
  let shortest = d * BRIDGE_DETOUR + BRIDGE_EXTRA;
  for (const br of w.bridges) {
    const c = add(a, sub(br.center, a));
    // A little past the bridge, so the road is straight before it turns.
    const half = scale(br.dir, br.length / 2 + 0.5);
    const ends: [Vec2, Vec2] = dot(half, sub(b, a)) >= 0 ? [sub2(c, half), add(c, half)] : [add(c, half), sub2(c, half)];
    const total = Math.hypot(ends[0].x - a.x, ends[0].z - a.z) + br.length + 1 + Math.hypot(b.x - ends[1].x, b.z - ends[1].z);
    if (total >= shortest) continue;
    shortest = total;
    best = ends;
  }
  return best;
}
/** a - b, without wrapping. */
const sub2 = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z });

/** Moves the points of a road off the trees and boulders they run into, and evens that out along the road. `fixed` points stay. */
function bend(w: World, base: Vec2[], fixed: boolean[]): Vec2[] {
  const n = base.length;
  const sides = base.map((_, i) => across(base, i));
  // How far each point is moved sideways; and for each tree or boulder on the way, which side the road passes it on.
  let off = new Array<number>(n).fill(0);
  const passes = new Map<object, number>();
  const at = (i: number) => add(base[i], scale(sides[i], off[i]));
  let clear = true;
  for (let round = 0; round < 40; round++) {
    clear = true;
    for (let i = 1; i < n - 1; i++) {
      if (fixed[i]) continue;
      const p = at(i);
      for (const o of w.obstaclesNear(wrap(p), ROAD_HALF_WIDTH)) {
        const rel = sub(p, o.pos);
        const lateral = dot(rel, sides[i]);
        let side = passes.get(o);
        if (side === undefined) passes.set(o, (side = lateral >= 0 ? 1 : -1));
        const need = o.radius + ROAD_HALF_WIDTH + 0.1;
        const ahead = rel.x * sides[i].z - rel.z * sides[i].x;
        const want = Math.sqrt(Math.max(0, need * need - ahead * ahead));
        if (lateral * side >= want) continue;
        off[i] += side * want - lateral;
        clear = false;
      }
    }
    if (clear) break;
    // Not after the last push: the evening out may bring the road back under a tree.
    if (round < 39) off = off.map((o, i) => (i === 0 || i === n - 1 || fixed[i] ? 0 : o * 0.5 + (off[i - 1] + off[i + 1]) * 0.25));
  }
  return base.map((_, i) => at(i));
}

/** Where a road from a to b runs, and whether it can be built. Buildings on the way (but for waypoints) stop it. */
export function planRoad(w: World, a: RoadEnd, b: RoadEnd, buildings: readonly Shack[] = []): Road {
  const from = a.pos;
  const way = sub(b.pos, from);
  const to = add(from, way);
  if (len(way) > ROAD_MAX) return { points: [from, to], length: len(way), problem: 'too far away' };
  const lay = (ends?: [Vec2, Vec2]) => {
    if (!ends) {
      const line = curve(from, arm(a.turn, way), to, scale(arm(b.turn, scale(way, -1)), -1));
      return bend(w, [...line, to], [...line.map(() => false), false]);
    }
    const [e, f] = ends;
    const over = norm(sub2(f, e));
    const before = curve(from, arm(a.turn, sub2(e, from)), e, over);
    const bridge = curve(e, over, f, over);
    const after = curve(f, over, to, scale(arm(b.turn, sub2(f, to)), -1));
    return bend(w, [...before, ...bridge, ...after, to], [...before.map(() => false), ...bridge.map(() => true), ...after.map((_, i) => i === 0), false]);
  };
  const wet = (points: Vec2[]) =>
    points.some((p, i) => {
      const side = across(points, i);
      const next = points[i + 1];
      return !dry(w, p, side) || (next && !dry(w, v((p.x + next.x) / 2, (p.z + next.z) / 2), side));
    });
  let points = lay();
  let river = wet(points);
  if (river) {
    const ends = bridgeEnds(w, from, to);
    const over = ends && lay(ends);
    if (over && !wet(over)) {
      points = over;
      river = false;
    }
  }
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  const solid = buildings.filter((s) => !isWaypoint(s.kind)).map(shackBody);
  const problem = river
    ? `a ${w.streamKindAt((from.x + to.x) / 2) === 'canyon' ? 'canyon' : 'river'} is in the way`
    : points.some((p) => w.obstaclesNear(wrap(p), 0.5).length > 0)
      ? 'trees or rocks are in the way'
      : points.some((p) => solid.some((s) => within(s.pos, p, s.radius + ROAD_HALF_WIDTH - 0.3)))
        ? 'a building is in the way'
        : null;
  return { points, length, problem };
}

/** A road that is there, and the waypoints at its ends. */
export interface BuiltRoad extends Road {
  id: string;
  from: Shack;
  to: Shack;
}

/** Side of the squares that roads are sorted into, to find what is close to a spot quickly. */
const CELL = 4;

/** All the roads there are. */
export class RoadNet {
  readonly roads: BuiltRoad[] = [];
  /** Goes up whenever a waypoint or road comes or goes. */
  version = 0;
  private key = '';
  /** Pieces of road (and waypoints: from and to are the same), by the square they are in. */
  private readonly cells = new Map<string, { a: Vec2; b: Vec2; r: number }[]>();

  constructor(private readonly world: World) {}

  /** Brings the roads up to date with the buildings there are now. Quick when no waypoint came or went. */
  update(shacks: readonly Shack[]): this {
    let key = '';
    for (const s of shacks) if (isWaypoint(s.kind)) key += `${s.id},`;
    if (key === this.key) return this;
    this.key = key;
    this.version++;
    const old = new Map(this.roads.map((r) => [r.id, r]));
    const points = new Map(shacks.filter((s) => isWaypoint(s.kind)).map((s) => [s.id, s]));
    this.roads.length = 0;
    this.cells.clear();
    for (const from of points.values()) {
      this.addPiece(from.pos, from.pos, WAYPOINT_RADIUS);
      for (const id of from.links ?? []) {
        const to = points.get(id);
        if (!to) continue;
        const name = `${from.id}-${id}`;
        const road = old.get(name) ?? { ...planRoad(this.world, from, to), id: name, from, to };
        this.roads.push(road);
        for (let i = 1; i < road.points.length; i++) this.addPiece(road.points[i - 1], road.points[i], ROAD_HALF_WIDTH);
      }
    }
    return this;
  }

  /**
   * The way from a to b along the roads, if that is quicker than going straight: the points to walk to, from where it gets on a road
   * to where it leaves the last one, and how far it is, counted in meters off the road. Rivers and trees on the way there and
   * from there are left to whoever walks.
   */
  route(a: Vec2, b: Vec2): { points: Vec2[]; length: number } | null {
    const direct = dist(a, b);
    if (!this.roads.length || direct < 12) return null;
    interface Stop {
      cost: number;
      points: Vec2[];
    }
    /** Per road: how far each of its points is along it, and its points closest to a and b. */
    const lines = this.roads.map((r) => {
      const at = [0];
      for (let i = 1; i < r.points.length; i++) at.push(at[i - 1] + dist(r.points[i - 1], r.points[i]));
      const nearest = (p: Vec2) => r.points.reduce((best, q, i) => (dist(q, p) < dist(r.points[best], p) ? i : best), 0);
      return { r, at, on: nearest(a), off: nearest(b) };
    });
    type Line = (typeof lines)[number];
    const ride = (l: Line, i: number, k: number) => Math.abs(l.at[i] - l.at[k]) / ROAD_SPEED;
    const piece = (l: Line, i: number, k: number) => (i <= k ? l.r.points.slice(i, k + 1) : l.r.points.slice(k, i + 1).reverse()).map(wrap);
    const best = new Map<number, Stop>();
    const reach = (id: number, s: Stop) => {
      if (s.cost < (best.get(id)?.cost ?? direct)) best.set(id, s);
    };
    let found: Stop = { cost: direct - 3, points: [] };
    const arrive = (s: Stop) => {
      if (s.cost < found.cost) found = s;
    };
    for (const l of lines) {
      const walk = dist(a, l.r.points[l.on]);
      if (walk >= direct) continue;
      arrive({ cost: walk + ride(l, l.on, l.off) + dist(l.r.points[l.off], b), points: piece(l, l.on, l.off) });
      reach(l.r.from.id, { cost: walk + ride(l, l.on, 0), points: piece(l, l.on, 0) });
      reach(l.r.to.id, { cost: walk + ride(l, l.on, l.at.length - 1), points: piece(l, l.on, l.at.length - 1) });
    }
    const open = new Set(best.keys());
    while (open.size) {
      const id = [...open].reduce((x, y) => (best.get(y)!.cost < best.get(x)!.cost ? y : x));
      open.delete(id);
      const s = best.get(id)!;
      for (const l of lines) {
        const end = l.at.length - 1;
        const i = l.r.from.id === id ? 0 : l.r.to.id === id ? end : -1;
        if (i < 0) continue;
        arrive({ cost: s.cost + ride(l, i, l.off) + dist(l.r.points[l.off], b), points: [...s.points, ...piece(l, i, l.off)] });
        const other = i ? l.r.from.id : l.r.to.id;
        const was = best.get(other);
        reach(other, { cost: s.cost + ride(l, 0, end), points: [...s.points, ...piece(l, i, end - i)] });
        if (best.get(other) !== was) open.add(other);
      }
    }
    return found.points.length ? { points: found.points, length: found.cost } : null;
  }

  private cell(x: number, z: number) {
    return `${Math.floor(wrapX(x) / CELL)},${Math.floor(wrapZ(z) / CELL)}`;
  }

  /** Puts a piece in every square within a square's reach of it. */
  private addPiece(a: Vec2, b: Vec2, r: number) {
    const mid = v((a.x + b.x) / 2, (a.z + b.z) / 2);
    const keys = new Set<string>();
    for (let dx = -CELL; dx <= CELL; dx += CELL / 2) for (let dz = -CELL; dz <= CELL; dz += CELL / 2) keys.add(this.cell(mid.x + dx, mid.z + dz));
    for (const k of keys) {
      const list = this.cells.get(k);
      if (list) list.push({ a, b, r });
      else this.cells.set(k, [{ a, b, r }]);
    }
  }

  /** Whether a spot is on a road or waypoint, or within `margin` (at most a meter) of one. */
  on(p: Vec2, margin = 0): boolean {
    if (!this.cells.size) return false;
    const list = this.cells.get(this.cell(p.x, p.z));
    return !!list && list.some(({ a, b, r }) => {
      const ab = v(b.x - a.x, b.z - a.z);
      const ap = sub(p, a);
      const l2 = dot(ab, ab);
      const t = l2 > 0 ? Math.max(0, Math.min(1, dot(ap, ab) / l2)) : 0;
      return Math.hypot(ap.x - ab.x * t, ap.z - ab.z * t) <= r + margin;
    });
  }
}

/** A waypoint a new one could get a road to, and that road. */
export interface RoadOption extends Road {
  to: Shack;
  cost: number;
}

/** The waypoints in reach of a new one, the nearest first, with the road to each. */
export function roadOptions(w: World, at: RoadEnd, shacks: readonly Shack[]): RoadOption[] {
  return shacks
    .filter((s) => isWaypoint(s.kind) && within(s.pos, at.pos, ROAD_MAX))
    .sort((a, b) => dist(a.pos, at.pos) - dist(b.pos, at.pos))
    .slice(0, ROAD_LINKS)
    .map((to) => {
      const road = planRoad(w, at, to, shacks);
      return { ...road, to, cost: roadCost(road.length) };
    });
}
