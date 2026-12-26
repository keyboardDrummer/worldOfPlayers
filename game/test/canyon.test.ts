import * as THREE from 'three';
import {
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';
import { cutCanyons, falls } from '../src/render/canyon';
import { DesertPlants, plantOf } from '../src/render/desert';
import { keepKind, ribbon, streamParts } from '../src/render/lava';
import { lookOf } from '../src/render/zoneLooks';
import { STREAM_HALF_WIDTH, World } from '../src/sim/world';
import { ZoneId, zoneOf } from '../src/sim/zones';

/** The land as WorldView builds it: a point per meter. */
function landOf(w: World) {
  const geo = new THREE.PlaneGeometry(w.sizeX, w.sizeZ, w.sizeX, w.sizeZ).rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setY(i, w.terrainAt(pos.getX(i), pos.getZ(i)));
  return geo;
}
/** The middle of every triangle. */
function middles(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const at = (i: number) => (geo.index ? geo.index.getX(i) : i);
  const out: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < (geo.index?.count ?? pos.count); i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    out.push({ x: (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, y: (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3, z: (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3 });
  }
  return out;
}

describe('the canyons of Midland', () => {
  // (Distances wrap around the world that was made last, so it is made here, right before its tests.)
  let w: World;
  let land: THREE.BufferGeometry;
  let rock: THREE.Mesh;
  beforeAll(() => {
    w = new World(5, undefined, zoneOf('average'));
    land = landOf(w);
    rock = cutCanyons(w, land);
  });

  it('are open exactly where nobody can walk: the land stops at the line where the rules stop you', () => {
    expect(middles(land).every((p) => w.streamDistAt(p) > STREAM_HALF_WIDTH - 0.1)).toBe(true);
    const pos = land.getAttribute('position');
    // The points added along the edge lie on that line, as high as the ground someone stands on there.
    const grid = (w.sizeX + 1) * (w.sizeZ + 1);
    expect(pos.count).toBeGreaterThan(grid + 1000);
    for (let i = grid; i < pos.count; i++) {
      const p = { x: pos.getX(i), z: pos.getZ(i) };
      expect(Math.abs(w.streamDistAt(p) - STREAM_HALF_WIDTH)).toBeLessThan(0.3);
      expect(Math.abs(pos.getY(i) - w.terrainAt(p.x, p.z))).toBeLessThan(0.3);
    }
  });

  it('are deep everywhere, with nothing sticking out above the land', () => {
    const box = new THREE.Box3().setFromBufferAttribute(rock.geometry.getAttribute('position') as THREE.BufferAttribute);
    for (const s of w.streams) for (const y of s.waterY) expect(y - box.min.y).toBeGreaterThan(10);
    expect(middles(rock.geometry).filter((p) => p.y > w.terrainAt(p.x, p.z) + 1.5)).toEqual([]);
    for (const name of ['position', 'normal', 'color']) expect(rock.geometry.getAttribute(name).array.every(Number.isFinite)).toBe(true);
  });

  it('are only a look: the land is the same as with water in the streams', () => {
    const wet = new World(5, undefined, { ...zoneOf('average'), streams: 'water' });
    expect(wet.trees).toEqual(w.trees);
    expect(wet.bridges).toEqual(w.bridges);
    for (let k = -150; k < 150; k += 7) expect(wet.groundAt({ x: k, z: -k })).toBe(w.groundAt({ x: k, z: -k }));
  });
});

describe('streams at the borders of the mixed world', () => {
  let w: World;
  beforeAll(() => {
    w = new World(5, undefined, zoneOf('mixed'));
  });

  it('flow up to the canyon and fall into it there', () => {
    for (const [kind, zone] of [['water', 'start'], ['lava', 'warzone']] as [('water' | 'lava'), ZoneId][]) {
      let drawn = 0;
      for (const s of w.streams) {
        for (const part of streamParts(w, s, kind)) {
          for (const p of middles(keepKind(w, ribbon(part.points, part.height), kind))) {
            drawn++;
            expect(w.zoneAt(p).id).toBe(zone);
          }
        }
      }
      expect(drawn).toBeGreaterThan(100);
      const fall = falls(w, kind, 5, 1)!;
      for (const p of middles(fall)) {
        expect(w.streamKindAt(p.x)).toBe('canyon');
        expect(w.streamDistAt(p)).toBeLessThan(STREAM_HALF_WIDTH + 0.5);
      }
    }
  });

  it('are cut open only in Midland', () => {
    const land = landOf(w);
    cutCanyons(w, land);
    const open = new Set<string>();
    for (const p of middles(land)) if (w.streamDistAt(p) < STREAM_HALF_WIDTH - 0.5) open.add(w.zoneAt(p).id);
    expect([...open].sort()).toEqual(['start', 'warzone']);
  });
});

describe('the plants of the desert', () => {
  it('are as high as the rules have it: pigeons sit on top, not in the air', () => {
    const w = new World(5, undefined, zoneOf('average'));
    const seen = new Set<string>();
    for (const t of w.trees) {
      const plant = plantOf(w, t);
      if (seen.has(plant)) continue;
      seen.add(plant);
      const plants = new DesertPlants(lookOf(w.zone).desert!);
      plants.add(plant, t, w.terrainAt(t.pos.x, t.pos.z) - 0.1);
      let top = -Infinity;
      for (const m of plants.meshes()) {
        const at = new THREE.Matrix4();
        m.getMatrixAt(0, at);
        m.geometry.applyMatrix4(at).computeBoundingBox();
        top = Math.max(top, m.geometry.boundingBox!.max.y);
      }
      expect(Math.abs(w.perchSpot(t, 0).y - top)).toBeLessThan(0.4);
    }
    expect([...seen].sort()).toEqual(['acacia', 'cactus', 'palm']);
  });
});
