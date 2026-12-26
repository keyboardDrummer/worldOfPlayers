/**
 * Canyons: what the streams are in a zone that has them (Zone.streams). Only a look, like lava: to the rules it is a stream
 * like any other, that nobody can cross but over a bridge (see World.blocked), and the heights people stand on stay as they are.
 *
 * The land is cut open exactly along the line where the rules stop you, so nobody hangs over the edge or sinks into
 * it. From there the walls go down in layers of rock, each sticking out a little further than the one above, to a flat bottom.
 * Where the canyon meets a zone with water or lava, its stream falls over the edge.
 */
import * as THREE from 'three';
import { Rng } from '../sim/math';
import { STREAM_HALF_WIDTH, World } from '../sim/world';
import type { StreamKind } from '../sim/zones';

/** How far the bottom lies below the lowest edge of any canyon in the world: they are all this deep or deeper. */
const DEPTH = 11;
/** The furthest a layer sticks out from the edge, so that the bottom stays open. */
const MAX_LEDGE = 1.15;
/** The rock, layer by layer, over and over. */
const LAYERS = [0xc8683a, 0xe0975a, 0xa84e30, 0xd67f48, 0xefbf85, 0xb85a34];
const FLOOR = 0xd9a066;
/** How much of its light is left at the bottom. */
const DARKEST = 0.3;

interface Layer {
  top: number;
  bottom: number;
  color: THREE.Color;
  /** How far this one sticks out, besides what comes with its depth. */
  ledge: number;
}

/** A point on the edge of a canyon: where, how high the land is there, and which way the open side is. */
interface Edge {
  x: number;
  y: number;
  z: number;
  inX: number;
  inZ: number;
}

/** Whether the square meter of land that starts at x is in a zone with canyons. */
const isCanyon = (w: World, x: number) => w.streamKindAt(x + 0.5) === 'canyon';

export const hasCanyons = (w: World) => w.strips.some((z) => z.streams === 'canyon');

/**
 * Cuts the canyons out of the land (a grid of one point per meter, see WorldView.buildTerrain), and gives their walls and bottom.
 * The land's other attributes (normals, colours) are blended at the new points along the edge.
 */
export function cutCanyons(w: World, land: THREE.BufferGeometry): THREE.Mesh {
  const pos = land.getAttribute('position') as THREE.BufferAttribute;
  const index = land.getIndex()!;
  const far = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) far[i] = w.streamDistAt({ x: pos.getX(i), z: pos.getZ(i) }) - STREAM_HALF_WIDTH;

  const names = Object.keys(land.attributes);
  const data = names.map((n) => Array.from(land.getAttribute(n).array));
  const kept: number[] = [];
  /** The points on the edge, by the two points of the grid that they lie between. */
  const between = new Map<number, number>();
  const edgePoint = (a: number, b: number) => {
    const [i, j] = a < b ? [a, b] : [b, a];
    const key = i * pos.count + j;
    let k = between.get(key);
    if (k === undefined) {
      const t = far[i] / (far[i] - far[j]);
      k = data[0].length / 3;
      for (const list of data) {
        const size = list.length / k;
        for (let c = 0; c < size; c++) list.push(list[i * size + c] * (1 - t) + list[j * size + c] * t);
      }
      between.set(key, k);
    }
    return k;
  };

  const cuts: [number, number][] = [];
  const floor: number[] = [];
  for (let f = 0; f < index.count; f += 3) {
    const tri = [index.getX(f), index.getX(f + 1), index.getX(f + 2)];
    const open = tri.filter((i) => far[i] < 0).length;
    if (!open || !isCanyon(w, Math.min(...tri.map((i) => pos.getX(i))))) {
      kept.push(...tri);
      continue;
    }
    floor.push(...tri);
    if (open === 3) continue;
    // What is left of this triangle, going round it: its dry corners, and where its sides cross the edge.
    const rest: number[] = [];
    const cut: number[] = [];
    for (let c = 0; c < 3; c++) {
      const a = tri[c];
      const b = tri[(c + 1) % 3];
      if (far[a] >= 0) rest.push(a);
      if (far[a] >= 0 !== far[b] >= 0) {
        const k = edgePoint(a, b);
        rest.push(k);
        cut.push(k);
      }
    }
    for (let c = 2; c < rest.length; c++) kept.push(rest[0], rest[c - 1], rest[c]);
    cuts.push([cut[0], cut[1]]);
  }
  names.forEach((n, i) => land.setAttribute(n, new THREE.Float32BufferAttribute(data[i], land.getAttribute(n).itemSize)));
  land.setIndex(kept);

  const at = data[names.indexOf('position')];
  const edges = new Map<number, Edge>();
  const edge = (k: number): Edge => {
    let e = edges.get(k);
    if (!e) {
      const [x, y, z] = [at[k * 3], at[k * 3 + 1], at[k * 3 + 2]];
      // Toward the middle: where the stream gets closer.
      const dx = w.streamDistAt({ x: x - 0.5, z }) - w.streamDistAt({ x: x + 0.5, z });
      const dz = w.streamDistAt({ x, z: z - 0.5 }) - w.streamDistAt({ x, z: z + 0.5 });
      const l = Math.hypot(dx, dz) || 1;
      edges.set(k, (e = { x, y, z, inX: dx / l, inZ: dz / l }));
    }
    return e;
  };
  const walls: [Edge, Edge][] = cuts.map(([a, b]) => [edge(a), edge(b)]);
  for (const b of borders(w)) {
    for (const [z0, z1] of b.open) {
      const end = (z: number): Edge => ({ x: b.x, y: w.terrainAt(b.x, z), z, inX: b.side, inZ: 0 });
      walls.push([end(z0), end(z1)]);
    }
  }
  return rockMesh(walls, floor.map((i) => [pos.getX(i), pos.getZ(i)]), bottomOf(w));
}

/** How high the bottom of the canyons lies: the same everywhere, so where two of them cross they meet. */
function bottomOf(w: World): number {
  let low = Infinity;
  for (const s of w.streams) s.points.forEach((p, i) => w.streamKindAt(p.x) === 'canyon' && (low = Math.min(low, s.waterY[i])));
  return low - DEPTH;
}

/** The walls below the edges, in layers, with the bottom. */
function rockMesh(walls: [Edge, Edge][], floor: number[][], bottom: number): THREE.Mesh {
  const highest = Math.max(bottom, ...walls.map(([a]) => a.y), ...walls.map(([, b]) => b.y)) + 0.1;
  const rng = new Rng(51);
  const layers: Layer[] = [];
  for (let top = highest, k = 0; top > bottom; k++) {
    // The last one takes what is left, so there is never a sliver at the bottom.
    let low = top - rng.range(0.7, 2.3);
    if (low < bottom + 0.5) low = bottom;
    layers.push({ top, bottom: low, color: new THREE.Color(LAYERS[k % LAYERS.length]), ledge: rng.range(0, 0.3) });
    top = low;
  }
  const verts: number[] = [];
  const colors: number[] = [];
  const point = (e: Edge, y: number, out: number, c: THREE.Color) => {
    verts.push(e.x + e.inX * out, y, e.z + e.inZ * out);
    // The light fails on the way down.
    const light = DARKEST + (1 - DARKEST) * Math.exp(-Math.max(0, e.y - y) / 6);
    colors.push(c.r * light, c.g * light, c.b * light);
  };
  const quad = (a: Edge, b: Edge, ya: number[], yb: number[], oa: number[], ob: number[], c: THREE.Color) => {
    point(a, ya[0], oa[0], c);
    point(b, yb[0], ob[0], c);
    point(a, ya[1], oa[1], c);
    point(b, yb[0], ob[0], c);
    point(b, yb[1], ob[1], c);
    point(a, ya[1], oa[1], c);
  };
  /** How far a layer sticks out here: nothing at the very top, where the land begins. */
  const out = (e: Edge, l: Layer) => (l.top >= e.y ? 0 : Math.min(MAX_LEDGE, 0.1 + (e.y - l.top) * 0.08 + l.ledge));
  for (const [a, b] of walls) {
    let before: Layer | null = null;
    for (const l of layers) {
      if (l.bottom >= a.y && l.bottom >= b.y) continue;
      const [ta, tb] = [Math.min(l.top, a.y), Math.min(l.top, b.y)];
      const [la, lb] = [Math.min(l.bottom, a.y), Math.min(l.bottom, b.y)];
      const [oa, ob] = [out(a, l), out(b, l)];
      if (before) {
        const [pa, pb] = [out(a, before), out(b, before)];
        if (pa !== oa || pb !== ob) quad(a, b, [ta, ta], [tb, tb], [pa, oa], [pb, ob], l.color);
      }
      quad(a, b, [ta, la], [tb, lb], [oa, oa], [ob, ob], l.color);
      before = l;
    }
  }
  const sand = new THREE.Color(FLOOR).multiplyScalar(DARKEST);
  for (const [x, z] of floor) {
    verts.push(x, bottom, z);
    colors.push(sand.r, sand.g, sand.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

// ---- where a canyon meets another kind of stream ---------------------------------

interface Border {
  x: number;
  /** Which way the canyon is: 1 east, -1 west. */
  side: 1 | -1;
  /** What flows on the other side. */
  kind: StreamKind;
  /** Where streams cross the border, from z to z, in pieces of at most a meter. */
  open: [number, number][];
}

/** The borders between a zone with canyons and one without. */
function borders(w: World): Border[] {
  const out: Border[] = [];
  if (!w.mixed) return out;
  for (let k = 0; k < w.strips.length; k++) {
    // (The land runs from -halfX to halfX, so both ends of it are the same line: only its start is taken.)
    const x = ((((k + 0.5) * w.stripWidth + w.halfX) % w.sizeX) + w.sizeX) % w.sizeX - w.halfX;
    const [west, east] = [w.streamKindAt(x - 0.5), w.streamKindAt(x + 0.5)];
    if ((west === 'canyon') === (east === 'canyon')) continue;
    const side = east === 'canyon' ? 1 : -1;
    const open: [number, number][] = [];
    for (let z = -w.halfZ; z < w.halfZ; z++) {
      const a = STREAM_HALF_WIDTH - w.streamDistAt({ x, z });
      const b = STREAM_HALF_WIDTH - w.streamDistAt({ x, z: z + 1 });
      if (a <= 0 && b <= 0) continue;
      open.push([a > 0 ? z : z + a / (a - b), b > 0 ? z + 1 : z + a / (a - b)]);
    }
    out.push({ x, side, kind: side > 0 ? west : east, open });
  }
  return out;
}

/** From where to where the stream at z crosses a border: all pieces that join up with the one that starts there. */
function opening(b: Border, z: number): [number, number] {
  let i = b.open.findIndex((o) => o[0] === z);
  let j = i;
  while (i > 0 && b.open[i - 1][1] === b.open[i][0]) i--;
  while (j + 1 < b.open.length && b.open[j][1] === b.open[j + 1][0]) j++;
  return [b.open[i][0], b.open[j][1]];
}

/**
 * Sheets of water or lava that fall into the canyons at the borders. Their texture runs up in v, in meters over `meters`, and
 * across in u, from 0 on one side of a stream to `across` on the other. Null when there are none.
 */
export function falls(w: World, kind: StreamKind, meters: number, across: number): THREE.BufferGeometry | null {
  const verts: number[] = [];
  const uv: number[] = [];
  const bottom = hasCanyons(w) ? bottomOf(w) : 0;
  for (const b of borders(w)) {
    if (b.kind !== kind) continue;
    for (const [z0, z1] of b.open) {
      const [from, to] = opening(b, z0);
      const top = (z: number) => w.waterLevelAt({ x: b.x, z });
      // It bends over the edge, and falls a little way out from the wall.
      const steps = [[0, 0], [0.35, 0.12], [0.6, 0.6], [0.7, 1.6]];
      const row = (z: number) => [...steps.map(([o, d]) => [b.x + b.side * o, top(z) - d, z]), [b.x + b.side * 0.9, bottom, z]];
      const [p, q] = [row(z0), row(z1)];
      for (let i = 1; i < p.length; i++) {
        for (const [x, y, z] of [p[i - 1], q[i - 1], p[i], q[i - 1], q[i], p[i]]) {
          verts.push(x, y, z);
          uv.push(((z - from) / (to - from)) * across, y / meters);
        }
      }
    }
  }
  if (!verts.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Falling water: white streaks running down over blue. */
export class Waterfalls {
  readonly mesh: THREE.Mesh;
  private readonly streaks: THREE.Texture;

  constructor(geo: THREE.BufferGeometry, color: number) {
    this.streaks = streakTexture(color);
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({ map: this.streaks, transparent: true, opacity: 0.9, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: this.streaks, emissiveIntensity: 0.25 }),
    );
  }

  update(time: number) {
    this.streaks.offset.y = (time * 1.1) % 1;
  }
}

/** Thin streaks from top to bottom, that repeat seamlessly. */
function streakTexture(color: number): THREE.Texture {
  const n = 64;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, n, n);
  const rng = new Rng(52);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rng.range(0.15, 0.6)})`;
    const [x, y, l] = [rng.int(0, n), rng.int(0, n), rng.range(8, 34)];
    ctx.fillRect(x, y, 1.5, l);
    ctx.fillRect(x, y - n, 1.5, l);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
