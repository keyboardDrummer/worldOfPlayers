/**
 * What grows in a zone with a desert (ZoneLook.desert). To the rules nothing is different: every tree and bush stands
 * where it stood and is as big, so pigeons sit on top of them (see World.perchSpot) and bushes hide as much as anywhere.
 *
 * The groves are oases: acacias in one, palms in the next, on ground that is green around them. The lone trees of the open
 * land are cacti on bare sand. Rocks are of red sandstone, and the biggest carry a pillar of it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../sim/math';
import type { Boulder, Tree, World } from '../sim/world';
import type { ZoneLook } from './zoneLooks';

export type DesertLook = NonNullable<ZoneLook['desert']>;
export type Plant = 'acacia' | 'palm' | 'cactus';

/** How far the ground is green around a tree of a grove. */
const GREEN_REACH = 6.5;

/** What a tree is there: by the kind it has in the rules, and for the groves by where it is, so that neighbours are alike. */
export function plantOf(w: World, t: Tree): Plant {
  if (t.blossom) return 'cactus';
  const [a, b] = [(t.pos.x / w.sizeZ) * Math.PI * 2, (t.pos.z / w.sizeZ) * Math.PI * 2];
  return Math.sin(3 * a + 1 + Math.sin(2 * b)) + Math.sin(3 * b + 4 + Math.sin(2 * a)) > 0.35 ? 'palm' : 'acacia';
}

/** How green the ground is, 0 to 1, per square meter: around the trees of the groves. Read it with greenAt. */
export function oases(w: World): Float32Array {
  const green = new Float32Array(w.nx * w.nz);
  const r = Math.ceil(GREEN_REACH);
  for (const t of w.trees) {
    if (t.blossom) continue;
    const [cx, cz] = [Math.round(t.pos.x), Math.round(t.pos.z)];
    for (let z = cz - r; z <= cz + r; z++) {
      for (let x = cx - r; x <= cx + r; x++) {
        const k = 1 - Math.hypot(x - t.pos.x, z - t.pos.z) / GREEN_REACH;
        if (k <= 0) continue;
        const i = cell(w, x, z);
        // One tree alone makes a hint of green, a few together a meadow.
        green[i] = 1 - (1 - green[i]) * (1 - 0.6 * k);
      }
    }
  }
  return green;
}

const cell = (w: World, x: number, z: number) =>
  ((((Math.round(z) + w.halfZ) % w.nz) + w.nz) % w.nz) * w.nx + ((((Math.round(x) + w.halfX) % w.nx) + w.nx) % w.nx);

export const greenAt = (w: World, green: Float32Array, x: number, z: number) => green[cell(w, x, z)];

/** The four pads of an acacia's crown: where, how wide and how thick. */
const PADS = [[0, 0.945, 0, 0.4, 0.095], [0.24, 0.87, 0.08, 0.26, 0.065], [-0.2, 0.86, 0.17, 0.25, 0.06], [-0.06, 0.88, -0.25, 0.25, 0.06]];
/** Spheres that about fill each crown, for a plant 1 m high: x, y, z and radius. */
const CROWNS: Record<Plant, number[][]> = {
  acacia: PADS.map(([x, y, z], i) => [x, y, z, i ? 0.19 : 0.17]),
  palm: [[0, 0.98, 0, 0.2]],
  cactus: [[0, 0.7, 0, 0.12]],
};

/** Gathers the plants of the desert, to draw all of a kind at once. */
export class DesertPlants {
  private readonly at: Record<Plant, THREE.Matrix4[]> = { acacia: [], palm: [], cactus: [] };
  private readonly rng = new Rng(53);

  constructor(private readonly look: DesertLook) {}

  /** Plants a tree on ground this high, and gives the spheres that fill its crown (for the camera, which stays out of them). */
  add(plant: Plant, t: Tree, y: number): { c: THREE.Vector3; r: number }[] {
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.rng.range(0, Math.PI * 2), 0));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(t.pos.x, y, t.pos.z), turn, new THREE.Vector3(t.height, t.height, t.height));
    this.at[plant].push(m);
    return CROWNS[plant].map(([cx, cy, cz, r]) => ({ c: new THREE.Vector3(cx, cy, cz).applyMatrix4(m), r: r * t.height }));
  }

  meshes(): THREE.InstancedMesh[] {
    const { acacia, palm, cactus } = this.at;
    const l = this.look;
    return [
      ...instances(acaciaWood(), acacia, [l.bark]),
      ...instances(acaciaCrown(), acacia, l.acacia),
      ...instances(palmWood(), palm, [l.palmBark]),
      ...instances(palmFronds(), palm, l.palm, THREE.DoubleSide),
      ...instances(cactusBody(), cactus, l.cactus),
      ...instances(cactusFlowers(), cactus, l.cactusFlower),
    ];
  }
}

/** Pillars of layered rock on the biggest boulders (which are solid anyway), narrower than the boulder. */
export function pillars(boulders: Boulder[], ground: (b: Boulder) => number, colors: number[]): THREE.InstancedMesh[] {
  const rng = new Rng(54);
  const places = boulders
    .filter((b) => b.radius >= 1.8)
    .map((b) => {
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.05, 0.05), rng.range(0, Math.PI * 2), rng.range(-0.05, 0.05)));
      return new THREE.Matrix4().compose(
        new THREE.Vector3(b.pos.x, ground(b) + b.height * 0.7, b.pos.z), turn,
        new THREE.Vector3(b.radius * 0.8, rng.range(3, 5.5), b.radius * 0.8),
      );
    });
  // One mesh for each colour: layers of the same colour in every pillar.
  const layers = pillarLayers();
  return colors.flatMap((c, i) => {
    const mine = layers.filter((_, k) => k % colors.length === i);
    return mine.length ? instances(merge(mine), places, [c]) : [];
  });
}

function instances(geo: THREE.BufferGeometry, places: THREE.Matrix4[], colors: number[], side: THREE.Side = THREE.FrontSide): THREE.InstancedMesh[] {
  if (!places.length) return [];
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, side }), places.length);
  const c = new THREE.Color();
  places.forEach((m, i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(colors[(i * 7 + (i >> 2)) % colors.length]));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return [mesh];
}

// ---- the shapes: all of a plant 1 m high, scaled to the height of its tree ------------

const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

/** A round stem from one point to another, thinner toward its end. */
function limb(from: number[], to: number[], r0: number, r1: number, sides = 6): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const d = new THREE.Vector3(...to).sub(a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, true).applyQuaternion(q).translate(a.x + d.x / 2, a.y + d.y / 2, a.z + d.z / 2);
}

/** A trunk that forks low and spreads to a wide, flat crown. */
function acaciaWood(): THREE.BufferGeometry {
  return merge([
    limb([0, -0.02, 0], [0.02, 0.46, 0], 0.075, 0.05, 7),
    limb([0.02, 0.44, 0], [0.24, 0.86, 0.06], 0.042, 0.02),
    limb([0.02, 0.44, 0], [-0.2, 0.85, 0.13], 0.04, 0.02),
    limb([0.02, 0.42, 0], [-0.04, 0.88, -0.22], 0.038, 0.02),
  ]);
}

/** Its top is where perchSpot puts the pigeons: 1.04 of the tree's height. */
function acaciaCrown(): THREE.BufferGeometry {
  return merge(PADS.map(([x, y, z, r, h], i) => new THREE.IcosahedronGeometry(1, i ? 0 : 1).scale(r, h, r).translate(x, y, z)));
}

function palmWood(): THREE.BufferGeometry {
  // A slender trunk with a bend in it, that ends above where it stands.
  const bend = [[0, -0.02, 0], [0.035, 0.25, 0], [0.05, 0.5, 0.01], [0.035, 0.76, 0.01], [0, 1, 0]];
  const parts = bend.slice(1).map((p, i) => limb(bend[i], p, 0.062 - i * 0.008, 0.05 - i * 0.008, 7));
  for (let k = 0; k < 3; k++) parts.push(new THREE.IcosahedronGeometry(0.03, 0).translate(Math.sin(k * 2.1) * 0.05, 0.955, Math.cos(k * 2.1) * 0.05));
  return merge(parts);
}

/** Leaves that rise from the top, and hang down at their ends. */
function palmFronds(): THREE.BufferGeometry {
  const verts: number[] = [];
  const count = 9;
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + (k % 3) * 0.12;
    const droop = 1 + (k % 2) * 0.45;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    // Along the leaf: how far out, how high, and how wide it is there.
    const spine = [[0, 1, 0.012], [0.12, 1.05, 0.05], [0.27, 1.05 - 0.045 * droop, 0.07], [0.4, 1.0 - 0.1 * droop, 0.045], [0.48, 0.93 - 0.14 * droop, 0.004]];
    const at = ([r, y, half]: number[], side: number) => [s * r + c * half * side, y - Math.abs(side) * half * 0.55, c * r - s * half * side];
    for (let i = 1; i < spine.length; i++) {
      for (const side of [-1, 1]) {
        const [p0, p1, q0, q1] = [at(spine[i - 1], 0), at(spine[i], 0), at(spine[i - 1], side), at(spine[i], side)];
        verts.push(...p0, ...q0, ...p1, ...q0, ...q1, ...p1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A stem with ribs and a round top, standing on y = low. */
function ribbed(r: number, low: number, high: number, sides = 7): THREE.BufferGeometry {
  const dome = r * 0.9;
  const shape = [[r * 0.92, low], [r, low + (high - low) * 0.4], [r, high - dome], [r * 0.72, high - dome * 0.35], [0, high]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(shape, sides * 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getX(i), pos.getZ(i));
    const k = Math.round((a / (Math.PI * 2)) * sides * 2) % 2 ? 0.8 : 1;
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** A big cactus with two arms, well above everyone's head. */
function cactusBody(): THREE.BufferGeometry {
  const arm = (side: number, from: number, top: number) => [
    limb([0, from, 0], [side * 0.2, from + 0.02, 0], 0.05, 0.052, 8),
    ribbed(0.055, from - 0.03, top, 5).translate(side * 0.21, 0, 0),
  ];
  return merge([ribbed(0.105, -0.03, 1.07), ...arm(1, 0.6, 0.93), ...arm(-1, 0.68, 0.86)]);
}

/** A wreath of flowers on top, where the pigeons sit, and one on each arm. */
function cactusFlowers(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    parts.push(new THREE.OctahedronGeometry(0.026, 0).translate(Math.sin(a) * 0.075, 1.045, Math.cos(a) * 0.075));
  }
  parts.push(new THREE.OctahedronGeometry(0.026, 0).translate(0.21, 0.935, 0), new THREE.OctahedronGeometry(0.024, 0).translate(-0.21, 0.865, 0));
  return merge(parts);
}

/** The layers of a pillar from bottom to top, 1 m high and at most 1 m to a side: a waist, and a wider cap. */
function pillarLayers(): THREE.BufferGeometry[] {
  const shape = [[1, 0.9, 0.2], [0.84, 0.88, 0.16], [0.72, 0.66, 0.2], [0.62, 0.7, 0.14], [0.86, 0.98, 0.12], [1, 0.8, 0.18]];
  let y = 0;
  return shape.map(([low, high, h], k) => {
    const g = new THREE.CylinderGeometry(high * 0.9, low * 0.9, h, 7).rotateY(k * 0.5).translate(0, y + h / 2, 0);
    y += h;
    return g;
  });
}

/** A bush of the desert: as big as any other, but ragged. */
export function shrub(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    // By where the corner is, so that the faces around it stay together.
    const k = 1.02 + 0.13 * Math.sin(pos.getX(i) * 9 + pos.getY(i) * 13 + pos.getZ(i) * 17);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
  }
  return geo;
}
