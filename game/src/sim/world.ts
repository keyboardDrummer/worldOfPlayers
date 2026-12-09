import { Rng, Vec2, dist, v } from './math';

export interface Tree {
  pos: Vec2;
  trunkRadius: number;
  height: number;
  inOrchard: boolean;
}

export interface Bush {
  pos: Vec2;
  radius: number;
}

export interface WorldLayout {
  /** Half the size of the square world. */
  halfSize: number;
  arenaCenter: Vec2;
  arenaRadius: number;
  /** Where a game is started (and the arena claimed). */
  marker: Vec2;
  /** Gap in the orchard fence, next to the marker. */
  gateAngle: number;
  trees: Tree[];
  bushes: Bush[];
  spawnPoint: Vec2;
}

/** Builds the orchard arena and the meadow around it. Deterministic per seed. */
export function buildWorld(seed = 7): WorldLayout {
  const rng = new Rng(seed);
  const arenaCenter = v(0, 0);
  const arenaRadius = 30;
  const gateAngle = 0; // +z side
  // Beside the path, so walking in from the meadow does not bump into it.
  const marker = v(3.5, arenaRadius + 3.5);
  const trees: Tree[] = [];
  const bushes: Bush[] = [];

  // Orchard rows inside the arena, with jitter so it does not look like a grid.
  const spacing = 7.5;
  for (let x = -arenaRadius; x <= arenaRadius; x += spacing) {
    for (let z = -arenaRadius; z <= arenaRadius; z += spacing) {
      const p = v(x + rng.range(-1.2, 1.2), z + rng.range(-1.2, 1.2));
      if (dist(p, arenaCenter) > arenaRadius - 3) continue;
      if (rng.next() < 0.12) continue; // a few missing trees make clearings
      trees.push({ pos: p, trunkRadius: 0.35, height: rng.range(3.2, 4.6), inOrchard: true });
    }
  }

  // Bushes: hiding places for flowers.
  let attempts = 0;
  while (bushes.length < 34 && attempts++ < 2000) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * (arenaRadius - 2);
    const p = v(arenaCenter.x + Math.sin(a) * r, arenaCenter.z + Math.cos(a) * r);
    if (dist(p, marker) < 8) continue;
    if (trees.some((t) => dist(t.pos, p) < 2.2)) continue;
    if (bushes.some((b) => dist(b.pos, p) < 3)) continue;
    bushes.push({ pos: p, radius: rng.range(0.9, 1.4) });
  }

  // Wild trees in the meadow outside the arena, keeping the path to the gate clear.
  attempts = 0;
  let wild = 0;
  const halfSize = 75;
  while (wild < 60 && attempts++ < 3000) {
    const p = v(rng.range(-halfSize + 3, halfSize - 3), rng.range(-halfSize + 3, halfSize - 3));
    if (dist(p, arenaCenter) < arenaRadius + 6) continue;
    if (Math.abs(p.x) < 8 && p.z > 0) continue; // the approach path
    if (trees.some((t) => dist(t.pos, p) < 4)) continue;
    trees.push({ pos: p, trunkRadius: 0.5, height: rng.range(5, 9), inOrchard: false });
    wild++;
  }

  return {
    halfSize,
    arenaCenter,
    arenaRadius,
    marker,
    gateAngle,
    trees,
    bushes,
    spawnPoint: v(0, arenaRadius + 12),
  };
}

export const insideArena = (w: WorldLayout, p: Vec2) => dist(p, w.arenaCenter) <= w.arenaRadius;
