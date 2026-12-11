import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { Vec2, add, dist, v } from '../src/sim/math';
import {
  SNEAK_SEEN_BUSH,
  SNEAK_SEEN_MOVING,
  SNEAK_SEEN_STILL,
  SNEAK_SEEN_TREE,
  Player,
  Sim,
  emptyInput,
} from '../src/sim/sim';
import { WALK_SPEED } from '../src/sim/skills';
import { Bush, World } from '../src/sim/world';

const world = new World(7);
const build = { sight: 4, sixthSense: 4, running: 4 };
const DT = 1 / 30;

function run(sim: Sim, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) {
    each?.();
    sim.step(DT);
  }
}

/** Open, dry ground: nothing to hide behind within r. */
function open(sim: Sim, p: Vec2, r: number) {
  const w = sim.world;
  return !w.blocked(p) && w.obstaclesNear(p, r).length === 0 && w.bushesNear(p, r + 2).length === 0;
}

/** A bush on dry land with open ground around it, and an open spot `away` meters from it. */
function lonelyBush(sim: Sim, away: number): { bush: Bush; far: Vec2 } {
  const w = sim.world;
  for (const bush of w.bushes) {
    if (w.blocked(bush.pos) || w.obstaclesNear(bush.pos, 4).length > 0 || w.bushesNear(bush.pos, 6).length > 1) continue;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const far = add(bush.pos, v(Math.sin(a) * away, Math.cos(a) * away));
      if (open(sim, far, 3)) return { bush, far };
    }
  }
  throw new Error('no lonely bush');
}

function arm(p: Player) {
  p.item = 'sword';
  p.quest = { kind: 'devil', until: 1e9, count: 0 };
}

describe('sneaking', () => {
  it('is slower than walking, and you cannot sprint while sneaking', () => {
    const sim = new Sim(world, 3);
    const start = world.findLand({ next: () => 0.5, range: (a: number, b: number) => (a + b) / 2 } as never, world.spawnPoint, 0, 1);
    const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: start });
    a.input = { ...emptyInput(), move: v(1, 0), sneak: true, sprint: true };
    run(sim, 1);
    expect(a.sneaking).toBe(true);
    expect(a.sprinting).toBe(false);
    expect(Math.hypot(a.vel.x, a.vel.z)).toBeLessThan(WALK_SPEED * 0.7);
  });

  it('a sneaker is seen only close by, closer still standing still, in a bush or by a tree', () => {
    const sim = new Sim(world, 3);
    const { bush, far } = lonelyBush(sim, 9);
    const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: far });
    const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: add(far, v(0.01, SNEAK_SEEN_MOVING - 1)) });
    // Walking normally: seen from anywhere.
    sim.step(DT);
    expect(a.seenWithin).toBeNull();
    expect(sim.canSeePlayer(b, a)).toBe(true);
    // Sneaking along: seen within 12 m.
    a.input = { ...emptyInput(), move: v(0.01, 0), sneak: true };
    run(sim, 0.2);
    expect(a.seenWithin).toBe(SNEAK_SEEN_MOVING);
    // Standing still in the open: only within 6 m, so B (11 m off) loses sight.
    a.input = { ...emptyInput(), sneak: true };
    run(sim, 1);
    expect(a.seenWithin).toBe(SNEAK_SEEN_STILL);
    expect(sim.canSeePlayer(b, a)).toBe(false);
    expect(sim.canSeePlayer(a, b)).toBe(true); // B is not sneaking
    // Still, in a bush.
    a.pos = { ...bush.pos };
    run(sim, 1);
    expect(a.cover).toBe('bush');
    expect(a.seenWithin).toBe(SNEAK_SEEN_BUSH);
    // Better Sight spots a sneaker from a little further.
    b.pos = add(bush.pos, v(0, SNEAK_SEEN_BUSH + 0.3));
    expect(sim.canSeePlayer(b, a)).toBe(false);
    b.skills = { ...build, sight: 8 };
    expect(sim.canSeePlayer(b, a)).toBe(true);
    // Still, by a tree.
    const tree = world.trees.find((t) => !world.blocked(add(t.pos, v(t.trunkRadius + 0.6, 0))) && world.bushesNear(t.pos, 5).length === 0)!;
    a.pos = add(tree.pos, v(tree.trunkRadius + 0.6, 0));
    run(sim, 1);
    expect(a.cover).toBe('tree');
    expect(a.seenWithin).toBe(SNEAK_SEEN_TREE);
  });

  it('attacking gives a sneaker away', () => {
    const sim = new Sim(world, 3);
    const { far } = lonelyBush(sim, 9);
    const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: far });
    arm(a);
    a.input = { ...emptyInput(), sneak: true };
    run(sim, 1);
    expect(a.seenWithin).toBe(SNEAK_SEEN_STILL);
    a.input = { ...emptyInput(), sneak: true, use: true };
    sim.step(DT);
    expect(a.action?.kind).toBe('swing');
    expect(a.seenWithin).toBeNull();
  });
});

describe('devils hunting sneakers', () => {
  it('a devil that loses sight of someone searches the cover nearby and finds them', () => {
    const sim = new Sim(world, 3, { huntSpots: 1, shootSpots: 0, totems: { devil: 0, angel: 0, revive: 1 }, shops: 0 });
    const { bush, far } = lonelyBush(sim, 9);
    const ai = new AIDirector(sim, 4);
    const prey = sim.addPlayer({ name: 'Prey', color: 0, skills: build, pos: far, isHuman: true });
    const devil = sim.addPlayer({ name: 'Devil', color: 0, skills: build, pos: add(far, v(0.01, 16)) });
    while (sim.world.blocked(devil.pos)) devil.pos = add(devil.pos, v(1, 0));
    arm(devil);
    const brain = ai.add(devil, { role: 'fighter' });
    // The devil sees the prey standing in the open.
    run(sim, 0.5, () => ai.update(DT));
    expect(brain.sightings.has(prey.id)).toBe(true);
    // The prey slips into the bush and keeps still.
    prey.pos = { ...bush.pos };
    prey.input = { ...emptyInput(), sneak: true };
    run(sim, 1, () => ai.update(DT));
    expect(prey.seenWithin).toBe(SNEAK_SEEN_BUSH);
    expect(sim.canSeePlayer(devil, prey)).toBe(false);
    let searched = false;
    let found = -1;
    run(sim, 25, () => {
      ai.update(DT);
      if (brain.search) searched = true;
      if (found < 0 && sim.canSeePlayer(devil, prey)) found = sim.time;
    });
    expect(searched).toBe(true);
    expect(found).toBeGreaterThan(0);
    expect(prey.ghost).toBe(true);
  });

  it('a devil gives up on someone who got away, and does not see through cover from afar', () => {
    const sim = new Sim(world, 3, { huntSpots: 1, shootSpots: 0, totems: { devil: 0, angel: 0, revive: 1 }, shops: 0 });
    const { far } = lonelyBush(sim, 9);
    const ai = new AIDirector(sim, 4);
    const prey = sim.addPlayer({ name: 'Prey', color: 0, skills: build, pos: far, isHuman: true });
    const devil = sim.addPlayer({ name: 'Devil', color: 0, skills: build, pos: add(far, v(0.01, 16)) });
    while (sim.world.blocked(devil.pos)) devil.pos = add(devil.pos, v(1, 0));
    arm(devil);
    const brain = ai.add(devil, { role: 'fighter' });
    run(sim, 0.5, () => ai.update(DT));
    // The prey vanishes far away (well out of any search), sneaking and still.
    const hideout = sim.world.findLand({ next: Math.random, range: (a: number, b: number) => a + (b - a) * Math.random() } as never, far, 150, 160);
    prey.pos = hideout;
    prey.input = { ...emptyInput(), sneak: true };
    run(sim, 35, () => {
      ai.update(DT);
      prey.pos = hideout;
    });
    expect(prey.ghost).toBe(false);
    expect(brain.sightings.has(prey.id)).toBe(false);
    expect(brain.search).toBeNull();
    expect(dist(devil.pos, hideout)).toBeGreaterThan(20);
  });

  it('a cautious bot sneaks into a bush when it spots someone armed', () => {
    const sim = new Sim(world, 3, { huntSpots: 1, shootSpots: 0, totems: { devil: 0, angel: 0, revive: 1 }, shops: 0 });
    const { bush, far } = lonelyBush(sim, 5);
    const ai = new AIDirector(sim, 4);
    const bot = sim.addPlayer({ name: 'Bot', color: 0, skills: build, pos: far });
    const brain = ai.add(bot, { role: 'builder', caution: 1 });
    // A devil stands still some way off, on the other side of the bot from the bush.
    const devil = sim.addPlayer({ name: 'Devil', color: 0, skills: build, pos: add(far, scaleTo(sub2(far, bush.pos), 14)), isHuman: true });
    arm(devil);
    let hid = false;
    run(sim, 8, () => {
      ai.update(DT);
      devil.input = emptyInput();
      if (brain.mode === 'hide') hid = true;
    });
    expect(hid).toBe(true);
    expect(bot.sneaking).toBe(true);
    expect(bot.cover).toBe('bush');
    expect(sim.canSeePlayer(devil, bot)).toBe(false);
  });
});

const sub2 = (a: Vec2, b: Vec2) => v(a.x - b.x, a.z - b.z);
const scaleTo = (a: Vec2, l: number) => {
  const n = Math.hypot(a.x, a.z) || 1;
  return v((a.x / n) * l, (a.z / n) * l);
};
