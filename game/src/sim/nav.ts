import { Vec2, dist, v, wrapDelta } from './math';
import { PLAYER_RADIUS } from './constants';
import { World } from './world';

/**
 * Grid path finding for AI players, so they can cross the landscape: around
 * boulders and trees, over bridges, and never into a stream. The grid wraps
 * around with the map, so a path can cross the edge.
 */
export class NavGrid {
  readonly cell = 1;
  readonly n: number;
  private readonly half: number;
  /** 1 = blocked. */
  private readonly blocked: Uint8Array;
  private readonly cost: Float32Array;
  private readonly g: Float32Array;
  private readonly from: Int32Array;
  private readonly seen: Uint32Array;
  private stamp = 0;

  constructor(world: World) {
    this.half = world.halfSize;
    this.n = this.half * 2;
    const N = this.n * this.n;
    this.blocked = new Uint8Array(N);
    this.cost = new Float32Array(N);
    this.g = new Float32Array(N);
    this.from = new Int32Array(N);
    this.seen = new Uint32Array(N);
    for (let j = 0; j < this.n; j++) {
      for (let i = 0; i < this.n; i++) {
        const p = v(i - this.half, j - this.half);
        const idx = j * this.n + i;
        if (world.blocked(p)) this.blocked[idx] = 1;
        // Steep ground costs more, so paths prefer the easy way around a hill.
        const dh = Math.abs(world.terrainAt(p.x + 1, p.z) - world.terrainAt(p.x - 1, p.z)) +
          Math.abs(world.terrainAt(p.x, p.z + 1) - world.terrainAt(p.x, p.z - 1));
        this.cost[idx] = 1 + dh * 0.6;
      }
    }
    for (const b of world.boulders) this.blockCircle(b.pos, b.radius + PLAYER_RADIUS + 0.2);
    for (const t of world.trees) this.blockCircle(t.pos, t.trunkRadius + PLAYER_RADIUS);
  }

  blockCircle(c: Vec2, r: number) {
    for (let j = Math.floor(c.z - r); j <= Math.ceil(c.z + r); j++) {
      for (let i = Math.floor(c.x - r); i <= Math.ceil(c.x + r); i++) {
        if (Math.hypot(i - c.x, j - c.z) > r) continue;
        const idx = this.index(i, j);
        if (idx >= 0) this.blocked[idx] = 1;
      }
    }
  }

  private index(x: number, z: number) {
    const n = this.n;
    const i = (((Math.round(x) + this.half) % n) + n) % n;
    const j = (((Math.round(z) + this.half) % n) + n) % n;
    return j * n + i;
  }

  isBlocked(p: Vec2) {
    const idx = this.index(p.x, p.z);
    return idx < 0 || this.blocked[idx] === 1;
  }

  /** Whether a straight walk from a to b stays on walkable cells. */
  clearLine(a: Vec2, b: Vec2) {
    const d = dist(a, b);
    const steps = Math.ceil(d / 0.5);
    const dx = wrapDelta(b.x - a.x);
    const dz = wrapDelta(b.z - a.z);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (this.isBlocked(v(a.x + dx * t, a.z + dz * t))) return false;
    }
    return true;
  }

  private nearestFree(p: Vec2): number {
    let idx = this.index(p.x, p.z);
    if (idx >= 0 && !this.blocked[idx]) return idx;
    for (let r = 1; r < 8; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          idx = this.index(p.x + dx, p.z + dz);
          if (idx >= 0 && !this.blocked[idx]) return idx;
        }
      }
    }
    return -1;
  }

  /** A* from a to b. Returns waypoints (smoothed), ending at b, or null if unreachable. */
  findPath(a: Vec2, b: Vec2, maxExpand = 60000): Vec2[] | null {
    if (this.clearLine(a, b)) return [b];
    const start = this.nearestFree(a);
    const goal = this.nearestFree(b);
    if (start < 0 || goal < 0) return null;
    const n = this.n;
    const gx = goal % n;
    const gz = Math.floor(goal / n);
    const h = (idx: number) => {
      const dx = Math.abs(wrapDelta((idx % n) - gx));
      const dz = Math.abs(wrapDelta(Math.floor(idx / n) - gz));
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    this.stamp++;
    const heap = new MinHeap();
    this.g[start] = 0;
    this.from[start] = -1;
    this.seen[start] = this.stamp;
    heap.push(start, h(start));
    let expanded = 0;
    let found = false;
    const closed = new Set<number>();
    while (heap.size > 0) {
      const cur = heap.pop();
      if (cur === goal) {
        found = true;
        break;
      }
      if (closed.has(cur)) continue;
      closed.add(cur);
      if (++expanded > maxExpand) break;
      const cx = cur % n;
      const cz = Math.floor(cur / n);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const x = (cx + dx + n) % n;
          const z = (cz + dz + n) % n;
          const nb = z * n + x;
          if (this.blocked[nb]) continue;
          // No cutting corners past blocked cells.
          if (dx && dz && (this.blocked[cz * n + x] || this.blocked[z * n + cx])) continue;
          const step = (dx && dz ? 1.414 : 1) * (this.cost[nb] + this.cost[cur]) * 0.5;
          const ng = this.g[cur] + step;
          if (this.seen[nb] === this.stamp && ng >= this.g[nb]) continue;
          this.seen[nb] = this.stamp;
          this.g[nb] = ng;
          this.from[nb] = cur;
          heap.push(nb, ng + h(nb));
        }
      }
    }
    if (!found) return null;
    const cells: Vec2[] = [];
    for (let c = goal; c !== -1; c = this.from[c]) cells.push(v((c % n) - this.half, Math.floor(c / n) - this.half));
    cells.reverse();
    cells[cells.length - 1] = b;
    // String-pulling: keep only the corners needed to stay on walkable ground.
    const out: Vec2[] = [];
    let anchor = a;
    let i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.clearLine(anchor, cells[j])) j--;
      out.push(cells[j]);
      anchor = cells[j];
      i = j + 1;
    }
    return out;
  }
}

class MinHeap {
  private items: number[] = [];
  private keys: number[] = [];
  get size() {
    return this.items.length;
  }
  push(item: number, key: number) {
    const it = this.items;
    const ks = this.keys;
    it.push(item);
    ks.push(key);
    let i = it.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (ks[p] <= ks[i]) break;
      [it[p], it[i]] = [it[i], it[p]];
      [ks[p], ks[i]] = [ks[i], ks[p]];
      i = p;
    }
  }
  pop(): number {
    const it = this.items;
    const ks = this.keys;
    const top = it[0];
    const lastI = it.pop()!;
    const lastK = ks.pop()!;
    if (it.length > 0) {
      it[0] = lastI;
      ks[0] = lastK;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < it.length && ks[l] < ks[m]) m = l;
        if (r < it.length && ks[r] < ks[m]) m = r;
        if (m === i) break;
        [it[m], it[i]] = [it[i], it[m]];
        [ks[m], ks[i]] = [ks[i], ks[m]];
        i = m;
      }
    }
    return top;
  }
}
