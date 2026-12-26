import {
  add,
  dist,
  fromHeading,
  norm,
  Rng,
  scale,
  setWrapPeriod,
  sub,
  v,
  Vec2,
  within,
  wrap,
  wrapX,
  wrapZ,
} from './math';
import {
  PLAIN,
  StreamKind,
  Terrain,
  Zone,
} from './zones';

/**
 * A procedurally generated landscape: rolling hills, streams with bridges,
 * boulders, groves of trees and bushes. The places of the games are picked from it
 * on the fly, so each game can happen somewhere else.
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
  private periodX = 0;
  private periodZ = 0;
  private lattice(ix: number, iz: number) {
    const PX = this.periodX;
    const PZ = this.periodZ;
    if (PX > 0) ix = ((ix % PX) + PX) % PX;
    if (PZ > 0) iz = ((iz % PZ) + PZ) % PZ;
    return this.vals[this.perm[(ix & 255) + this.perm[iz & 255]]];
  }
  /** Smooth noise in -1..1 that repeats every `periodX` lattice cells east-west and `periodZ` north-south (0: never). */
  at(x: number, z: number, periodX = 0, periodZ = periodX) {
    this.periodX = periodX;
    this.periodZ = periodZ;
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
/** Meters on either side of a border between two zones over which their land blends: no hard line anywhere. */
export const ZONE_BLEND = 20;
/** How much land a zone's counts of boulders and trees are for, when it does not say its size: 320 x 320 m. */
const USUAL_AREA = 320 * 320;

export class World {
  /** Half the map's longer side: a search this far around any spot reaches all of the map. */
  readonly halfSize: number;
  /** Half the map's width east-west and north-south. A world of one zone is square; a mixed world is longer east-west. */
  readonly halfX: number;
  readonly halfZ: number;
  /** The map's width east-west and north-south: walking this far in a straight line brings you back. */
  readonly sizeX: number;
  readonly sizeZ: number;
  /** Samples east-west and north-south of the 1 m height and water grids (the grid wraps around). */
  readonly nx: number;
  readonly nz: number;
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
  private readonly obstacleBuckets: Buckets<Obstacle>;
  private readonly bushBuckets: Buckets<Bush>;
  /** The trees, by their index in `trees`. */
  private readonly treeBuckets: Buckets<number>;
  readonly spawnPoint: Vec2;
  readonly firstArena: Arena;
  private readonly noise: ValueNoise;
  private readonly detail: ValueNoise;
  /** The zones side by side, west to east, each a strip that runs north-south (see Zone.strips); one zone: just that one. */
  readonly strips: Zone[];
  /** How wide each strip is: the whole map for a world of one zone. */
  readonly stripWidth: number;

  constructor(
    readonly seed = 7,
    halfSize?: number,
    /** The zone this land is in: it shapes the land, and the games on it (see zones.ts). */
    readonly zone: Zone = PLAIN,
  ) {
    const rng = new Rng(seed);
    halfSize ??= zone.halfSize ?? 160;
    this.strips = zone.strips?.length ? zone.strips : [zone];
    // Each zone is a square: a mixed world has its strips side by side, so it is as many squares long east-west.
    this.halfZ = halfSize;
    this.halfX = halfSize * this.strips.length;
    this.halfSize = Math.max(this.halfX, this.halfZ);
    this.sizeX = this.nx = this.halfX * 2;
    this.sizeZ = this.nz = this.halfZ * 2;
    this.stripWidth = this.sizeX / this.strips.length;
    setWrapPeriod(this.sizeX, this.sizeZ);
    this.obstacleBuckets = new Buckets(this.sizeX, this.sizeZ);
    this.bushBuckets = new Buckets(this.sizeX, this.sizeZ);
    this.treeBuckets = new Buckets(this.sizeX, this.sizeZ);
    this.noise = new ValueNoise(rng);
    this.detail = new ValueNoise(rng);
    this.heights = new Float32Array(this.nx * this.nz);
    this.streamDist = new Float32Array(this.nx * this.nz).fill(99);
    this.waterLevel = new Float32Array(this.nx * this.nz);

    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        this.heights[j * this.nx + i] = this.baseHeight(i - this.halfX, j - this.halfZ);
      }
    }
    // A stream that runs east-west through every zone, and one north-south through each zone's square.
    this.addStream(rng, true, 0, this.halfZ);
    this.strips.forEach((_, k) => this.addStream(rng, false, k * this.stripWidth, this.stripWidth / 2));
    this.carveStreams();
    for (const s of this.streams) this.addBridges(rng, s);
    this.scatterProps(rng);
    this.firstArena = this.findArenaSite(rng, v(0, 0), 0, 70, 1, this.home) ?? { id: 1, center: v(0, 0), radius: 24 };
    this.spawnPoint = this.findLand(rng, this.firstArena.center, this.firstArena.radius + 8, this.firstArena.radius + 14, this.home);
  }

  // ---- zones -----------------------------------------------------------------

  /** Whether there is more than one zone. */
  get mixed() {
    return this.strips.length > 1;
  }

  /** The strip you start in: the first, around x = 0. Undefined in a world of one zone, where any place will do. */
  get home(): number | undefined {
    return this.mixed ? 0 : undefined;
  }

  /** Which strip a spot is in (0 in a world of one zone). */
  stripAt(p: Vec2): number {
    const n = this.strips.length;
    return n === 1 ? 0 : ((Math.round(wrapX(p.x) / this.stripWidth) % n) + n) % n;
  }

  /** The zone a spot is in: what its games pay, and what bots do there. */
  zoneAt(p: Vec2): Zone {
    return this.strips[this.stripAt(p)];
  }

  /** What is in the streams at this x: that of the zone there. */
  streamKindAt(x: number): StreamKind {
    return this.zoneAt(v(x, 0)).streams ?? 'water';
  }

  /**
   * How much of each strip's zone there is at this x: all of one, except within ZONE_BLEND of a border, where it shades
   * from one into the other (half and half on the border). The weights add up to 1.
   */
  mixAt(x: number): { strip: number; weight: number }[] {
    const n = this.strips.length;
    if (n === 1) return [{ strip: 0, weight: 1 }];
    const w = this.stripWidth;
    const k = Math.round(wrapX(x) / w);
    const off = wrapX(x) - k * w; // -w/2..w/2 from the middle of strip k
    const edge = w / 2 - Math.abs(off);
    const here = ((k % n) + n) % n;
    if (edge >= ZONE_BLEND) return [{ strip: here, weight: 1 }];
    // Across the band, from ZONE_BLEND inside this strip to as far inside the next one, the next one's share rises
    // smoothly from 0 to 1; this side is the first half of it.
    const u = (ZONE_BLEND - edge) / (2 * ZONE_BLEND);
    const s = u * u * (3 - 2 * u);
    const next = (((k + Math.sign(off || 1)) % n) + n) % n;
    return [
      { strip: here, weight: 1 - s },
      { strip: next, weight: s },
    ];
  }

  /** The shape of the land at this x: the zones' terrain, blended near a border. */
  landAt(x: number): Terrain {
    const mix = this.mixAt(x);
    if (mix.length === 1) return this.strips[mix[0].strip].terrain;
    const out = { hills: 0, boulders: 0, trees: 0, grove: 0, open: 0, blossom: 0, bridgeEvery: 0 };
    for (const { strip, weight } of mix) {
      const t = this.strips[strip].terrain;
      for (const key of Object.keys(out) as (keyof Terrain)[]) out[key] += t[key] * weight;
    }
    return out;
  }

  /** Whether villages raid each other in any of the zones (see Zone.war). */
  get war(): boolean {
    return this.strips.some((z) => z.war);
  }

  /** The strip that a game at this spot must stay in when it moves on: in a mixed world its zone's; otherwise none. */
  regionOf(p: Vec2): number | undefined {
    return this.mixed ? this.stripAt(p) : undefined;
  }

  /**
   * The zones, for giving each its own games as the game starts: `region` is the strip to keep them in (none in a world of
   * one zone), and `home` says whether you start there.
   */
  get regions(): { zone: Zone; region: number | undefined; home: boolean }[] {
    return this.strips.map((zone, k) => ({ zone, region: this.mixed ? k : undefined, home: !this.mixed || k === this.home }));
  }

  /** A random spot in a strip (anywhere, in a world of one zone). */
  pointIn(rng: Rng, strip: number | undefined): Vec2 {
    const H = this.halfZ;
    if (strip === undefined || !this.mixed) return v(rng.range(-this.halfX, this.halfX), rng.range(-H, H));
    return wrap(v(strip * this.stripWidth + rng.range(-this.stripWidth / 2, this.stripWidth / 2), rng.range(-H, H)));
  }

  /**
   * A random spot between rMin and rMax from c. With a strip, one in that strip: a few tries around c, and if none of them
   * lands there (c is far from it), anywhere in it.
   */
  pointNear(rng: Rng, c: Vec2, rMin: number, rMax: number, strip?: number): Vec2 {
    const tries = strip === undefined || !this.mixed ? 1 : 8;
    for (let i = 0; i < tries; i++) {
      const p = wrap(add(c, scale(fromHeading(rng.range(0, Math.PI * 2)), rng.range(rMin, rMax))));
      if (tries === 1 || this.stripAt(p) === strip) return p;
    }
    return this.pointIn(rng, strip);
  }

  /** Noise with features about `scale` meters across that tiles seamlessly around the map. */
  private tiled(noise: ValueNoise, x: number, z: number, scale: number, ox = 0, oz = 0) {
    const cx = Math.max(1, Math.round(this.sizeX / scale));
    const cz = Math.max(1, Math.round(this.sizeZ / scale));
    return noise.at((x + this.halfX) * (cx / this.sizeX) + ox, (z + this.halfZ) * (cz / this.sizeZ) + oz, cx, cz);
  }

  private baseHeight(x: number, z: number) {
    const h =
      this.tiled(this.noise, x, z, 90) * 11 + this.tiled(this.noise, x, z, 35, 17, -5) * 4 + this.tiled(this.detail, x, z, 9) * 0.5;
    return (h < 0 ? h * 0.6 : h) * this.landAt(x).hills; // flatter valleys make meadows
  }

  // ---- streams and bridges ---------------------------------------------------

  /**
   * A stream that runs all the way around the map and joins up with itself:
   * east-west or north-south, somewhere within `spread` of `center` across it. It meanders with a few
   * waves that fit a whole number of times around, so both ends meet.
   */
  private addStream(rng: Rng, alongX: boolean, center: number, spread: number) {
    const H = alongX ? this.halfX : this.halfZ;
    const L = alongX ? this.sizeX : this.sizeZ;
    const t = center + rng.range(-spread, spread);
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
    const raw = points.slice(0, steps).map((q) => this.baseHeight(wrapX(q.x), wrapZ(q.z)));
    const waterY = points.map((_, i) => {
      let sum = 0;
      for (let k = i - 8; k <= i + 8; k++) sum += raw[((k % steps) + steps) % steps];
      return sum / 17 - 1.2;
    });
    this.streams.push({ points, waterY });
  }

  private carveStreams() {
    const { halfX, halfZ, sizeX, sizeZ } = this;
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
            const idx = ((((z + halfZ) % sizeZ) + sizeZ) % sizeZ) * this.nx + ((((x + halfX) % sizeX) + sizeX) % sizeX);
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
      if (walked < this.landAt(c.x).bridgeEvery) continue;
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
    const H = this.halfZ;
    const grove = (x: number, z: number) => this.tiled(this.noise, x, z, 40, 31, -9);
    const bushy = (x: number, z: number) => this.tiled(this.noise, x, z, 25, -13, 41);
    const free = (p: Vec2, r: number) =>
      this.streamDistAt(p) > STREAM_HALF_WIDTH + r + 1 &&
      this.obstaclesNear(p, r + 1.2).length === 0 &&
      !this.bridges.some((b) => dist(b.center, p) < b.length / 2 + 4);
    // A spot in strip k. In a mixed world each strip has its zone's boulders and trees, as many per square meter as in
    // that zone's own world; a little spread across the borders, so each zone fades into the next.
    const spot = (k: number) => {
      if (!this.mixed) return v(rng.range(-this.halfX, this.halfX), rng.range(-H, H));
      const x = k * this.stripWidth + rng.range(-this.stripWidth / 2, this.stripWidth / 2) + rng.range(-ZONE_BLEND, ZONE_BLEND);
      return wrap(v(x, rng.range(-H, H)));
    };
    const share = (z: Zone) => (this.mixed ? (this.stripWidth * this.sizeZ) / (z.halfSize ? 4 * z.halfSize * z.halfSize : USUAL_AREA) : 1);

    this.strips.forEach((z, k) => {
      const count = Math.round(z.terrain.boulders * share(z));
      for (let i = 0; i < count; i++) {
        const p = spot(k);
        const r = rng.next() < 0.15 ? rng.range(1.8, 3.2) : rng.range(0.6, 1.6);
        if (!free(p, r)) continue;
        this.addObstacle({ pos: p, radius: r });
        this.boulders.push({ pos: p, radius: r, height: r * rng.range(0.7, 1.2) });
      }
    });
    this.strips.forEach((z, k) => {
      const want = Math.round(z.terrain.trees * share(z));
      for (let i = 0, grown = 0; i < 12000 * share(z) && grown < want; i++) {
        const p = spot(k);
        const land = this.landAt(p.x);
        const g = grove(p.x, p.z);
        if (rng.next() > (g > 0.25 ? land.grove : land.open)) continue;
        if (!free(p, 0.5)) continue;
        const blossom = g < 0.25 ? rng.next() < land.blossom : rng.next() < land.blossom / 7;
        const t: Tree = {
          pos: p,
          trunkRadius: blossom ? 0.35 : 0.5,
          height: blossom ? rng.range(3.2, 4.6) : rng.range(5, 9),
          blossom,
        };
        this.trees.push(t);
        grown++;
        this.addObstacle({ pos: p, radius: t.trunkRadius });
        this.treeBuckets.add(p, this.trees.length - 1);
      }
    });
    // Bushes do not depend on the zone: 1400 on a world of one zone, whatever its size; a mixed world as many per strip.
    const bushes = 1400 * this.strips.length;
    for (let i = 0; i < 15000 * this.strips.length && this.bushes.length < bushes; i++) {
      const p = v(rng.range(-this.halfX, this.halfX), rng.range(-H, H));
      if (rng.next() > (bushy(p.x, p.z) > 0 ? 0.6 : 0.15)) continue;
      const r = rng.range(0.9, 1.4);
      if (!free(p, r)) continue;
      if (this.bushesNear(p, 3).length > 0) continue;
      const b = { pos: p, radius: r };
      this.bushes.push(b);
      this.bushBuckets.add(p, b);
    }
  }

  private addObstacle(o: Obstacle) {
    this.obstacleBuckets.add(o.pos, o);
  }

  /** Tree trunks and boulders that come within r of p. */
  obstaclesNear(p: Vec2, r: number): Obstacle[] {
    const out: Obstacle[] = [];
    for (const o of this.obstacleBuckets.around(p, r + 3.5)) if (within(o.pos, p, r + o.radius)) out.push(o);
    return out;
  }

  /** Bushes whose centers are within r of p. */
  bushesNear(p: Vec2, r: number): Bush[] {
    const out: Bush[] = [];
    for (const b of this.bushBuckets.around(p, r)) if (within(b.pos, p, r)) out.push(b);
    return out;
  }

  // ---- queries ---------------------------------------------------------------

  private sample(arr: Float32Array, x: number, z: number) {
    const { nx, nz } = this;
    const fx = wrapX(x) + this.halfX;
    const fz = wrapZ(z) + this.halfZ;
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const i0 = ((i % nx) + nx) % nx;
    const j0 = ((j % nz) + nz) % nz;
    const i1 = (i0 + 1) % nx;
    const j1 = (j0 + 1) % nz;
    const a = arr[j0 * nx + i0];
    const b = arr[j0 * nx + i1];
    const c = arr[j1 * nx + i0];
    const d = arr[j1 * nx + i1];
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

  /** Height of what you see from above: the water in a stream, otherwise the ground or a bridge. */
  surfaceAt(p: Vec2) {
    const ground = this.groundAt(p);
    return this.streamDistAt(p) < STREAM_HALF_WIDTH + 0.8 ? Math.max(ground, this.waterLevelAt(p)) : ground;
  }

  /** Players cannot walk into streams (water, lava or a canyon), except over bridges. (There is no edge: the map wraps around.) */
  blocked(p: Vec2) {
    return this.isWater(p) && !this.bridgeAt(p);
  }

  // ---- arenas ----------------------------------------------------------------

  /** A good place for a bloom of flowers to travel to: dry, not too steep, and with bushes to hide flowers in. */
  findArenaSite(rng: Rng, near: Vec2, minDist: number, maxDist: number, id: number, strip?: number): Arena | null {
    for (let attempt = 0; attempt < 500; attempt++) {
      const c = this.pointNear(rng, near, minDist, maxDist, strip);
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
      if (this.obstaclesNear(c, 3).length > 0) continue;
      if (this.obstaclesNear(c, radius).length > 60) continue; // not a dense forest
      return { id, center: c, radius };
    }
    return null;
  }

  /**
   * A good spot for a pigeon shoot: dry, not too steep, open enough to walk and
   * aim, with enough trees for the pigeons to sit in.
   */
  findShootSite(rng: Rng, near: Vec2, minDist: number, maxDist: number, id: number, strip?: number): Arena | null {
    for (let attempt = 0; attempt < 600; attempt++) {
      const c = this.pointNear(rng, near, minDist, maxDist, strip);
      const radius = rng.range(34, 42);
      if (this.streamDistAt(c) < radius * 0.4) continue;
      if (this.obstaclesNear(c, 3).length > 0 || this.blocked(c)) continue; // room for the totem
      const trees = this.treesNear(c, radius - 2);
      if (trees.length < 14 || trees.length > 140) continue;
      if (this.obstaclesNear(c, radius).length > 200) continue;
      return { id, center: c, radius };
    }
    return null;
  }

  /** A good spot for a hidden crown: mostly dry, not too steep, and full of bushes to hide in. */
  findCrownSite(rng: Rng, near: Vec2, minDist: number, maxDist: number, id: number, strip?: number): Arena | null {
    for (let attempt = 0; attempt < 600; attempt++) {
      const c = this.pointNear(rng, near, minDist, maxDist, strip);
      const radius = rng.range(26, 30);
      if (this.streamDistAt(c) < radius * 0.7) continue;
      if (this.obstaclesNear(c, 3).length > 0) continue; // room for the crown
      if (this.bushesNear(c, radius - 2).length < 14) continue;
      if (this.obstaclesNear(c, radius).length > 110) continue; // not a dense forest
      const around = [...Array(16).keys()].map((k) => add(c, scale(fromHeading((k / 16) * Math.PI * 2), radius * 0.7)));
      const heights = around.map((p) => this.terrainAt(p.x, p.z));
      if (Math.max(...heights) - Math.min(...heights) > 9) continue;
      return { id, center: c, radius };
    }
    return null;
  }

  /** Trees whose trunks stand within r of p, in the order they have in `trees`. */
  treesNear(p: Vec2, r: number): Tree[] {
    const out: number[] = [];
    for (const i of this.treeBuckets.around(p, r)) if (within(this.trees[i].pos, p, r)) out.push(i);
    return out.sort((a, b) => a - b).map((i) => this.trees[i]);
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

  /** A dry, unobstructed point between rMin and rMax from c; with a strip, one in that strip (see pointNear). */
  findLand(rng: Rng, c: Vec2, rMin: number, rMax: number, strip?: number): Vec2 {
    for (let attempt = 0; attempt < 300; attempt++) {
      const p = this.pointNear(rng, c, rMin, rMax, strip);
      if (this.blocked(p) || this.obstaclesNear(p, 1.5).length > 0) continue;
      return p;
    }
    return strip === undefined || !this.mixed || this.stripAt(c) === strip ? { ...c } : this.pointIn(rng, strip);
  }
}

/**
 * Things that stay where they are, in buckets of BUCKET metres, to find those close to a spot quickly.
 * Buckets wrap around with the map: a bucket index is taken modulo the number across, east-west or north-south.
 */
class Buckets<T> {
  private readonly buckets = new Map<number, T[]>();
  /** What is in each block of buckets asked for so far, always in the same order. */
  private readonly blocks = new Map<number, T[]>();
  private readonly acrossX: number;
  private readonly acrossZ: number;

  constructor(sizeX: number, sizeZ: number) {
    this.acrossX = Math.max(1, Math.round(sizeX / BUCKET));
    this.acrossZ = Math.max(1, Math.round(sizeZ / BUCKET));
  }

  private index(c: number, across: number) {
    return ((Math.floor(c / BUCKET) % across) + across) % across;
  }

  add(p: Vec2, item: T) {
    const key = this.index(wrapX(p.x) + 1000, this.acrossX) * 10000 + this.index(wrapZ(p.z) + 1000, this.acrossZ);
    const list = this.buckets.get(key);
    if (list) list.push(item);
    else this.buckets.set(key, [item]);
    this.blocks.clear();
  }

  /** Everything within r of p, and some things around it: check the distance. Not a copy: leave it as it is. */
  around(p: Vec2, r: number): readonly T[] {
    const { acrossX: ax, acrossZ: az } = this;
    const span = Math.ceil((2 * r) / BUCKET) + 1;
    const sx = Math.min(ax - 1, span);
    const sz = Math.min(az - 1, span);
    const bx0 = this.index(wrapX(p.x) - r + 1000, ax);
    const bz0 = this.index(wrapZ(p.z) - r + 1000, az);
    const key = ((bx0 * az + bz0) * (ax + 1) + sx) * (az + 1) + sz;
    let block = this.blocks.get(key);
    if (!block) {
      block = [];
      for (let dx = 0; dx <= sx; dx++) {
        for (let dz = 0; dz <= sz; dz++) {
          const list = this.buckets.get(((bx0 + dx) % ax) * 10000 + ((bz0 + dz) % az));
          if (list) for (const item of list) block.push(item);
        }
      }
      this.blocks.set(key, block);
    }
    return block;
  }
}

export const insideArena = (a: Arena, p: Vec2) => dist(p, a.center) <= a.radius;
