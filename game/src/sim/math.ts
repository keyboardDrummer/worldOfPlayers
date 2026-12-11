export interface Vec2 {
  x: number;
  z: number;
}

export const v = (x: number, z: number): Vec2 => ({ x, z });

// ---- the wrap-around world ---------------------------------------------------
// The map is a torus: walk off the east edge and you come back in from the west,
// and the same for north and south. Positions live in [-period/2, period/2), and
// every difference between two positions takes the short way around.

let PERIOD = 0;
let HALF = 0;

/** Set the size of the wrap-around map (0 turns wrapping off). */
export function setWrapPeriod(period: number) {
  PERIOD = period;
  HALF = period / 2;
}

export const wrapPeriod = () => PERIOD;

/** A coordinate difference, the short way around the map. */
export function wrapDelta(d: number): number {
  if (PERIOD === 0 || (d < HALF && d >= -HALF)) return d;
  return d - PERIOD * Math.round(d / PERIOD);
}

/** A coordinate brought back onto the map. */
export function wrapCoord(x: number): number {
  if (PERIOD === 0 || (x < HALF && x >= -HALF)) return x;
  return x - PERIOD * Math.floor((x + HALF) / PERIOD);
}

/** A position brought back onto the map. */
export const wrap = (p: Vec2): Vec2 => ({ x: wrapCoord(p.x), z: wrapCoord(p.z) });

/** The copy of p that is closest to ref (for drawing things next to the camera). */
export const nearCopy = (p: Vec2, ref: Vec2): Vec2 => ({ x: ref.x + wrapDelta(p.x - ref.x), z: ref.z + wrapDelta(p.z - ref.z) });

export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z });
/** a - b; for positions this is the shortest way around the wrap-around map. */
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: wrapDelta(a.x - b.x), z: wrapDelta(a.z - b.z) });
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, z: a.z * s });
export const len = (a: Vec2): number => Math.hypot(a.x, a.z);
/** Distance between positions, the short way around the wrap-around map. */
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(wrapDelta(a.x - b.x), wrapDelta(a.z - b.z));
export const norm = (a: Vec2): Vec2 => {
  const l = len(a);
  return l > 1e-6 ? { x: a.x / l, z: a.z / l } : { x: 0, z: 0 };
};
export const clampLen = (a: Vec2, max: number): Vec2 => {
  const l = len(a);
  return l > max ? scale(a, max / l) : a;
};
/** Heading angle where 0 points along +z, matching three.js rotation.y for a model facing +z. */
export const heading = (a: Vec2): number => Math.atan2(a.x, a.z);
export const fromHeading = (h: number): Vec2 => ({ x: Math.sin(h), z: Math.cos(h) });
export const angleDiff = (a: number, b: number): number => {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Small deterministic PRNG (mulberry32) so tests and AI runs are reproducible. */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }
  int(min: number, maxExclusive: number): number {
    return Math.floor(this.range(min, maxExclusive));
  }
  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length)];
  }
}
