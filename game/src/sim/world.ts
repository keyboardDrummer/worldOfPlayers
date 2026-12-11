import { Rng, Vec2, add, dist, fromHeading, norm, scale, setWrapPeriod, sub, v, wrap, wrapCoord, wrapDelta, wrapPeriod } from './math';

/**
 * A procedurally generated landscape: rolling hills, streams with bridges,
 * boulders, groves of trees and bushes. Flower hunt arenas are picked from it
 * on the fly, so each hunt can happen somewhere else.
 *
 * The map wraps around like a torus: everything in it, the hills, streams,
 * groves and noise, tiles seamlessly across the east-west and north-south edges.
 */

export interface Tree {
  pos: Vec2;
  trunkRadius: number;
  height: number;
  blossom: boolean;
}

export interface Bush {
  pos: Vec2;
  radius: number;
}

export interface Boulder {
  pos: Vec2;
  radius: number;
  height: number;
}

export interface Stream {
  points: Vec2[];
  /** Water surface height at each point. */
  waterY: number[];
}

export interface Bridge {
  center: Vec2;
  /** Unit vector along the bridge (across the stream). */
  dir: Vec2;
  length: number;
  width: number;
  /** Deck height at each end. */
  yA: number;
  yB: number;
}

export interface Arena {
  id: number;
  center: Vec2;
  radius: number;
}

export interface Obstacle {
  pos: Vec2;
  radius: number;
}

// ---- noise -------------------------------------------------------------------

class ValueNoise {
  private readonly perm = new Uint8Array(512);
  private readonly vals = new Float32Array(256);
  constructor(rng: Rng) {
    const p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    for (let i = 0; i < 256; i++) this.vals[i] = rng.next() * 2 - 1;
  }
  private period = 0;
  private lattice(ix: number, iz: number) {
    const P = this.period;
    if (P > 0) {
      ix = ((ix % P) + P) % P;
      iz = ((iz % P) + P) % P;
    }
    return this.vals[this.perm[(ix & 255) + this.perm[iz & 255]]];
  }
  /** Smooth noise in -1..1 that repeats every `period` lattice cells (0: never). */
  at(x: number, z: number, period = 0) {
    this.period = period;
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const a = this.lattice(ix, iz);
    const b = this.lattice(ix + 1, iz);
    const c = this.lattice(ix, iz + 1);
    const d = this.lattice(ix + 1, iz + 1);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  }
}

// ---- the world ---------------------------------------------------------------

export const WATER_DEPTH = 0.9;
/** Half the width of every stream. */
export const STREAM_HALF_WIDTH = 2.5;
const BUCKET = 8;

export class World {
  readonly halfSize: number;
  /** Samples per side of the 1 m height and water grids (the grid wraps around). */
  readonly n: number;
  /** The width of the map: walking this far in a straight line brings you back. */
  readonly size: number;
  private readonly heights: Float32Array;
  /** Distance to the nearest stream's centerline (capped), per sample. */
  private readonly streamDist: Float32Array;
  /** Water surface height of the nearest stream, per sample. */
  private readonly waterLevel: Float32Array;
  readonly streams: Stream[] = [];
  readonly bridges: Bridge[] = [];
  readonly trees: Tree[] = [];
  readonly bushes: Bush[] = [];
  readonly boulders: Boulder[] = [];
  private readonly obstacleBuckets = new Map<number, Obstacle[]>();
  private readonly bushBuckets = new Map<number, Bush[]>();
  readonly spawnPoint: Vec2;
  readonly firstArena: Arena;
  private readonly noise: ValueNoise;
  private readonly detail: ValueNoise;

  constructor(
    readonly seed = 7,
    halfSize = 160,
  ) {
    const rng = new Rng(seed);
    this.halfSize = halfSize;
    this.size = halfSize * 2;
    this.n = this.size;
    setWrapPeriod(this.size);
    this.noise = new ValueNoise(rng);
    this.detail = new ValueNoise(rng);
    this.heights = new Float32Array(this.n * this.n);
    this.streamDist = new Float32Array(this.n * this.n).fill(99);
    this.waterLevel = new Float32Array(this.n * this.n);

    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        this.heights[j * this.n + i] = this.baseHeight(i - halfSize, j - halfSize);
      }
    }
    for (let s = 0; s < 2; s++) this.addStream(rng, s);
    this.carveStreams();
    for (const s of this.streams) this.addBridges(rng, s);
    this.scatterProps(rng);
    this.firstArena = this.findArenaSite(rng, v(0, 0), 0, 70, 1) ?? { id: 1, center: v(0, 0), radius: 24 };
    this.spawnPoint = this.findLand(rng, this.firstArena.center, this.firstArena.radius + 8, this.firstArena.radius + 14);
  }

  /** Noise with features about `scale` meters across that tiles seamlessly around the map. */
  private tiled(noise: ValueNoise, x: number, z: number, scale: number, ox = 0, oz = 0) {
    const cells = Math.max(1, Math.round(this.size / scale));
    const k = cells / this.size;
    return noise.at((x + this.halfSize) * k + ox, (z + this.halfSize) * k + oz, cells);
  }

  private baseHeight(x: number, z: number) {
    const h =
      this.tiled(this.noise, x, z, 90) * 11 + this.tiled(this.noise, x, z, 35, 17, -5) * 4 + this.tiled(this.detail, x, z, 9) * 0.5;
    return h < 0 ? h * 0.6 : h; // flatter valleys make meadows
  }

  // ---- streams and bridges ---------------------------------------------------

  /**
   * A stream that runs all the way around the map and joins up with itself:
   * the first runs east-west, the second north-south. It meanders with a few
   * waves that fit a whole number of times around, so both ends meet.
   */
  private addStream(rng: Rng, index: number) {
    const H = this.halfSize;
    const L = this.size;
    const alongX = index % 2 === 0;
    const t = rng.range(-H, H);
    const waves = [1, 2, 3, 5].map((k, i) => ({
      k,
      amp: [rng.range(12, 30), rng.range(6, 14), rng.range(3, 7), rng.range(1, 3)][i],
      phase: rng.range(0, Math.PI * 2),
    }));
    const lateral = (a: number) =>
      t + waves.reduce((sum, w) => sum + w.amp * Math.sin((2 * Math.PI * w.k * (a + H)) / L + w.phase), 0);
    const steps = Math.round(L / 3);
    const points: Vec2[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = -H + (L * i) / steps;
      const b = lateral(a);
      points.push(alongX ? v(a, b) : v(b, a));
    }
    // The water follows the terrain, smoothed along the course (all the way round) and sunk into a channel.
    const raw = points.slice(0, steps).map((q) => this.baseHeight(wrapCoord(q.x), wrapCoord(q.z)));
    const waterY = points.map((_, i) => {
      let sum = 0;
      for (let k = i - 8; k <= i + 8; k++) sum += raw[((k % steps) + steps) % steps];
      return sum / 17 - 1.2;
    });
    this.streams.push({ points, waterY });
  }

  private carveStreams() {
    const H = this.halfSize;
    const L = this.size;
    const half = STREAM_HALF_WIDTH;
    const reach = half * 5;
    for (const s of this.streams) {
      for (let k = 0; k < s.points.length - 1; k++) {
        const a = s.points[k];
        const b = s.points[k + 1];
        const ab = sub(b, a);
        const abl = ab.x * ab.x + ab.z * ab.z;
        const minX = Math.floor(Math.min(a.x, b.x) - reach);
        const maxX = Math.ceil(Math.max(a.x, b.x) + reach);
        const minZ = Math.floor(Math.min(a.z, b.z) - reach);
        const maxZ = Math.ceil(Math.max(a.z, b.z) + reach);
        for (let z = minZ; z <= maxZ; z++) {
          for (let x = minX; x <= maxX; x++) {
            const t = Math.max(0, Math.min(1, ((x - a.x) * ab.x + (z - a.z) * ab.z) / abl));
            const d = Math.hypot(x - (a.x + ab.x * t), z - (a.z + ab.z * t));
            // The course may run past the edge: the cell is wherever that lands on the map.
            const idx = ((((z + H) % L) + L) % L) * this.n + ((((x + H) % L) + L) % L);
            if (d < this.streamDist[idx]) {
              this.streamDist[idx] = d;
              this.waterLevel[idx] = s.waterY[k] + (s.waterY[k + 1] - s.waterY[k]) * t;
            }
          }
        }
      }
    }
    // Shape the channel and its banks from the distance field.
    for (let idx = 0; idx < this.heights.length; idx++) {
      const d = this.streamDist[idx];
      if (d > half * 5) continue;
      const water = this.waterLevel[idx];
      const h = this.heights[idx];
      if (d <= half) {
        const k = d / half;
        const bed = water - WATER_DEPTH;
        this.heights[idx] = bed + (water - 0.1 - bed) * k * k;
      } else {
        // Banks: just above the water at the edge, blending back into the hills.
        const k = Math.min(1, (d - half) / (half * 4));
        const s = k * k * (3 - 2 * k);
        const bank = water + 0.3 + (d - half) * 0.15;
        this.heights[idx] = Math.min(h, bank) * (1 - s) + h * s;
        if (h < bank) this.heights[idx] = bank * (1 - s) + Math.max(h, water + 0.3) * s;
      }
    }
  }

  private addBridges(rng: Rng, s: Stream) {
    let walked = rng.range(20, 45);
    for (let i = 1; i < s.points.length - 1; i++) {
      walked += 3;
      const c = s.points[i];
      if (walked < 50) continue;
      walked = rng.range(-10, 10);
      const tangent = norm(sub(s.points[i + 1], s.points[i - 1]));
      const dir = v(-tangent.z, tangent.x);
      let length = STREAM_HALF_WIDTH * 2 + 4;
      while (length < STREAM_HALF_WIDTH * 2 + 14) {
        const a = add(c, scale(dir, -length / 2));
        const b = add(c, scale(dir, length / 2));
        if (!this.isWater(a) && !this.isWater(b)) break;
        length += 1;
      }
      const a = add(c, scale(dir, -length / 2));
      const b = add(c, scale(dir, length / 2));
      const water = this.sample(this.waterLevel, c.x, c.z);
      this.bridges.push({
        center: wrap(c),
        dir,
        length,
        width: 3,
        yA: Math.max(this.terrainAt(a.x, a.z), water + 0.4),
        yB: Math.max(this.terrainAt(b.x, b.z), water + 0.4),
      });
    }
  }

  // ---- props -----------------------------------------------------------------

  private scatterProps(rng: Rng) {
    const H = this.halfSize;
    const grove = (x: number, z: number) => this.tiled(this.noise, x, z, 40, 31, -9);
    const bushy = (x: number, z: number) => this.tiled(this.noise, x, z, 25, -13, 41);
    const free = (p: Vec2, r: number) =>
      this.streamDistAt(p) > STREAM_HALF_WIDTH + r + 1 &&
      this.obstaclesNear(p, r + 1.2).length === 0 &&
      !this.bridges.some((b) => dist(b.center, p) < b.length / 2 + 4);

    for (let i = 0; i < 260; i++) {
      const p = v(rng.range(-H, H), rng.range(-H, H));
      const r = rng.next() < 0.15 ? rng.range(1.8, 3.2) : rng.range(0.6, 1.6);
      if (!free(p, r)) continue;
      this.addObstacle({ pos: p, radius: r });
      this.boulders.push({ pos: p, radius: r, height: r * rng.range(0.7, 1.2) });
    }
    for (let i = 0; i < 12000 && this.trees.length < 900; i++) {
      const p = v(rng.range(-H, H), rng.range(-H, H));
      const g = grove(p.x, p.z);
      if (rng.next() > (g > 0.25 ? 0.9 : 0.06)) continue;
      if (!free(p, 0.5)) continue;
      const blossom = g < 0.25 ? rng.next() < 0.7 : rng.next() < 0.1;
      const t: Tree = {
        pos: p,
        trunkRadius: blossom ? 0.35 : 0.5,
        height: blossom ? rng.range(3.2, 4.6) : rng.range(5, 9),
        blossom,
      };
      this.trees.push(t);
      this.addObstacle({ pos: p, radius: t.trunkRadius });
    }
    for (let i = 0; i < 15000 && this.bushes.length < 1400; i++) {
      const p = v(rng.range(-H, H), rng.range(-H, H));
      if (rng.next() > (bushy(p.x, p.z) > 0 ? 0.6 : 0.15)) continue;
      const r = rng.range(0.9, 1.4);
      if (!free(p, r)) continue;
      if (this.bushesNear(p, 3).length > 0) continue;
      const b = { pos: p, radius: r };
      this.bushes.push(b);
      pushTo(this.bushBuckets, bucketKey(p), b);
    }
  }

  private addObstacle(o: Obstacle) {
    pushTo(this.obstacleBuckets, bucketKey(o.pos), o);
  }

  /** Tree trunks and boulders that come within r of p. */
  obstaclesNear(p: Vec2, r: number): Obstacle[] {
    return nearby(this.obstacleBuckets, p, r + 3.5).filter((o) => dist(o.pos, p) <= r + o.radius);
  }

  /** Bushes whose centers are within r of p. */
  bushesNear(p: Vec2, r: number): Bush[] {
    return nearby(this.bushBuckets, p, r).filter((b) => dist(b.pos, p) <= r);
  }

  // ---- queries ---------------------------------------------------------------

  private sample(arr: Float32Array, x: number, z: number) {
    const n = this.n;
    const fx = wrapCoord(x) + this.halfSize;
    const fz = wrapCoord(z) + this.halfSize;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const i0 = ((i % n) + n) % n;
    const j0 = ((j % n) + n) % n;
    const i1 = (i0 + 1) % n;
    const j1 = (j0 + 1) % n;
    const a = arr[j0 * n + i0];
    const b = arr[j0 * n + i1];
    const c = arr[j1 * n + i0];
    const d = arr[j1 * n + i1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  /** Ground height, ignoring bridges. */
  terrainAt(x: number, z: number) {
    return this.sample(this.heights, x, z);
  }

  streamDistAt(p: Vec2) {
    return this.sample(this.streamDist, p.x, p.z);
  }

  /** Water surface height at p (meaningful near streams). */
  waterLevelAt(p: Vec2) {
    return this.sample(this.waterLevel, p.x, p.z);
  }

  isWater(p: Vec2) {
    return this.streamDistAt(p) <= STREAM_HALF_WIDTH;
  }

  bridgeAt(p: Vec2): { bridge: Bridge; y: number } | null {
    for (const b of this.bridges) {
      const rel = sub(p, b.center);
      if (Math.abs(rel.x) > b.length && Math.abs(rel.z) > b.length) continue;
      const t = rel.x * b.dir.x + rel.z * b.dir.z;
      const s = -rel.x * b.dir.z + rel.z * b.dir.x;
      if (Math.abs(t) <= b.length / 2 && Math.abs(s) <= b.width / 2) {
        const k = (t + b.length / 2) / b.length;
        return { bridge: b, y: b.yA + (b.yB - b.yA) * k };
      }
    }
    return null;
  }

  /** Height you stand at: the bridge deck on a bridge, otherwise the ground. */
  groundAt(p: Vec2) {
    const br = this.isWater(p) || this.streamDistAt(p) < STREAM_HALF_WIDTH + 4 ? this.bridgeAt(p) : null;
    return br ? Math.max(br.y + 0.15, this.terrainAt(p.x, p.z)) : this.terrainAt(p.x, p.z);
  }

  /** Players cannot walk into streams, except over bridges. (There is no edge: the map wraps around.) */
  blocked(p: Vec2) {
    return this.isWater(p) && !this.bridgeAt(p);
  }

  // ---- arenas ----------------------------------------------------------------

  /** A good spot for a flower hunt: dry, not too steep, and with bushes to hide flowers in. */
  findArenaSite(rng: Rng, near: Vec2, minDist: number, maxDist: number, id: number): Arena | null {
    for (let attempt = 0; attempt < 500; attempt++) {
      const c = wrap(add(near, scale(fromHeading(rng.range(0, Math.PI * 2)), rng.range(minDist, maxDist))));
      const radius = rng.range(20, 26);
      if (this.streamDistAt(c) < radius + 4) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < 24; k++) {
        for (const rr of [radius * 0.5, radius]) {
          const p = add(c, scale(fromHeading((k / 24) * Math.PI * 2), rr));
          const h = this.terrainAt(p.x, p.z);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
      }
      if (hi - lo > 8) continue;
      if (this.bushesNear(c, radius - 2).length < 10) continue;
      if (this.obstaclesNear(c, 3).length > 0) continue; // room for the marker stone
      if (this.obstaclesNear(c, radius).length > 60) continue; // not a dense forest
      return { id, center: c, radius };
    }
    return null;
  }

  /**
   * A good spot for a pigeon shoot: dry, not too steep, open enough to walk and
   * aim, with enough trees for the pigeons to sit in.
   */
  findShootSite(rng: Rng, near: Vec2, minDist: number, maxDist: number, id: number): Arena | null {
    for (let attempt = 0; attempt < 600; attempt++) {
      const c = wrap(add(near, scale(fromHeading(rng.range(0, Math.PI * 2)), rng.range(minDist, maxDist))));
      const radius = rng.range(34, 42);
      if (this.streamDistAt(c) < radius * 0.4) continue;
      if (this.obstaclesNear(c, 3).length > 0 || this.blocked(c)) continue; // room for the marker stone
      const trees = this.treesNear(c, radius - 2);
      if (trees.length < 14 || trees.length > 140) continue;
      if (this.obstaclesNear(c, radius).length > 200) continue;
      return { id, center: c, radius };
    }
    return null;
  }

  /** Trees whose trunks stand within r of p. */
  treesNear(p: Vec2, r: number): Tree[] {
    return this.trees.filter(
      (t) => Math.abs(wrapDelta(t.pos.x - p.x)) <= r && Math.abs(wrapDelta(t.pos.z - p.z)) <= r && dist(t.pos, p) <= r,
    );
  }

  /**
   * A spot on top of a tree's crown, matching how the renderer draws trees: a crown
   * of radius r (squashed to 0.85 r high) above a trunk of 0.45 of the tree's height.
   * Pigeons sit near the top, so they can be seen from every side (from a little
   * way off: right below, the crown hides them). The angle picks the side.
   */
  perchSpot(t: Tree, angle: number): { pos: Vec2; y: number } {
    const ground = this.terrainAt(t.pos.x, t.pos.z) - 0.1;
    const r = t.blossom ? t.height * 0.42 : t.height * 0.38;
    const cy = ground + t.height * 0.45 + r * 0.7;
    const out = 0.25;
    return { pos: add(t.pos, scale(fromHeading(angle), out * r)), y: cy + r * 0.85 * Math.sqrt(1 - out * out) + 0.15 };
  }

  /** A dry, unobstructed point between rMin and rMax from c. */
  findLand(rng: Rng, c: Vec2, rMin: number, rMax: number): Vec2 {
    for (let attempt = 0; attempt < 300; attempt++) {
      const p = wrap(add(c, scale(fromHeading(rng.range(0, Math.PI * 2)), rng.range(rMin, rMax))));
      if (this.blocked(p) || this.obstaclesNear(p, 1.5).length > 0) continue;
      return p;
    }
    return { ...c };
  }
}

/** Buckets wrap around with the map: a bucket index is taken modulo the number across. */
function bucketIndex(c: number) {
  const across = Math.max(1, Math.round(wrapPeriodOr(2000) / BUCKET));
  return ((Math.floor((c + 1000) / BUCKET) % across) + across) % across;
}

function bucketKey(p: Vec2) {
  return bucketIndex(wrapCoord(p.x)) * 10000 + bucketIndex(wrapCoord(p.z));
}

function wrapPeriodOr(fallback: number) {
  return wrapPeriod() || fallback;
}

function pushTo<T>(m: Map<number, T[]>, key: number, item: T) {
  const list = m.get(key);
  if (list) list.push(item);
  else m.set(key, [item]);
}

function nearby<T>(m: Map<number, T[]>, p: Vec2, r: number): T[] {
  const out: T[] = [];
  const across = Math.max(1, Math.round(wrapPeriodOr(2000) / BUCKET));
  const span = Math.min(across - 1, Math.ceil((2 * r) / BUCKET) + 1);
  const bx0 = Math.floor((wrapCoord(p.x) - r + 1000) / BUCKET);
  const bz0 = Math.floor((wrapCoord(p.z) - r + 1000) / BUCKET);
  for (let dx = 0; dx <= span; dx++) {
    for (let dz = 0; dz <= span; dz++) {
      const bx = (((bx0 + dx) % across) + across) % across;
      const bz = (((bz0 + dz) % across) + across) % across;
      const list = m.get(bx * 10000 + bz);
      if (list) out.push(...list);
    }
  }
  return out;
}

export const insideArena = (a: Arena, p: Vec2) => dist(p, a.center) <= a.radius;
