import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { dist, v } from '../src/sim/math';
import { NavGrid } from '../src/sim/nav';
import { populate } from '../src/sim/roster';
import {
  FLOWERS_PER_GAME,
  PICK_TIME,
  PRESTIGE_PER_FLOWER,
  PRESTIGE_PER_STOLEN_FLOWER,
  Sim,
  emptyInput,
} from '../src/sim/sim';
import { isValidBuild } from '../src/sim/skills';
import { World } from '../src/sim/world';

const world = new World(7);

const build = { sight: 4, sixthSense: 4, running: 4 };
const DT = 1 / 30;

function run(sim: Sim, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) {
    each?.();
    sim.step(DT);
  }
}

function setup() {
  const sim = new Sim(world, 3);
  const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: { ...sim.arena.center, x: sim.arena.center.x + 1 } });
  const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: v(sim.arena.center.x - 1.2, sim.arena.center.z + 0.5) });
  return { sim, a, b };
}

describe('arena rules', () => {
  it('a player claims the orchard at the marker and flowers spawn', () => {
    const { sim, a } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.owner).toBe(a.id);
    expect(sim.growingFlowers()).toHaveLength(FLOWERS_PER_GAME);
    expect(sim.growingFlowers().some((f) => f.hidden)).toBe(true);
  });

  it('only one game runs at a time', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.owner).toBe(a.id);
    expect(sim.canClaim(b)).toBe(false);
  });

  it('the owner scores, interferers steal, and Prestige is paid at the end', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    a.input = emptyInput();
    const [f1, f2] = sim.growingFlowers().filter((f) => !f.hidden);
    a.pos = { ...f1.pos };
    b.pos = { ...f2.pos };
    a.input = { ...emptyInput(), interact: true };
    b.input = { ...emptyInput(), interact: true };
    run(sim, PICK_TIME + 0.1);
    expect(f1.state).toBe('picked');
    expect(f2.state).toBe('stolen');
    expect(b.prestige).toBe(PRESTIGE_PER_STOLEN_FLOWER);
    sim.endGame('time');
    expect(a.prestige).toBe(PRESTIGE_PER_FLOWER);
    expect(sim.game).toBeNull();
  });

  it('a game times out when the owner leaves the orchard', () => {
    const { sim, a } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    a.input = emptyInput();
    a.pos = v(sim.arena.center.x + 60, sim.arena.center.z);
    run(sim, 16);
    expect(sim.results[0]?.reason).toBe('abandoned');
    expect(a.prestige).toBe(0);
  });

  it('the next hunt happens somewhere else', () => {
    const { sim, a } = setup();
    const first = sim.arena;
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    sim.endGame('time');
    expect(sim.arena.id).toBe(first.id + 1);
    expect(dist(sim.arena.center, first.center)).toBeGreaterThan(30);
    expect(world.isWater(sim.arena.center)).toBe(false);
  });

  it('a shove interrupts picking and nobody gets hurt', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    const f = sim.growingFlowers().find((x) => !x.hidden)!;
    a.pos = { ...f.pos };
    a.input = { ...emptyInput(), interact: true };
    run(sim, PICK_TIME / 2);
    b.pos = v(a.pos.x, a.pos.z - 1);
    b.input = { ...emptyInput(), shove: true, face: 0 };
    sim.step(DT);
    expect(a.stagger).toBeGreaterThan(0);
    expect(a.pickProgress).toBe(0);
    expect(f.state).toBe('growing');
  });

  it('sprinting over an open flower tramples it', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    a.input = emptyInput();
    const f = sim.growingFlowers().find((x) => !x.hidden)!;
    b.pos = v(f.pos.x, f.pos.z - 3);
    b.input = { ...emptyInput(), move: v(0, 1), sprint: true };
    run(sim, 1.2);
    expect(f.state).toBe('trampled');
  });

  it('validates skill budgets', () => {
    expect(isValidBuild(build)).toBe(true);
    expect(isValidBuild({ sight: 8, sixthSense: 8, running: 0 })).toBe(false);
  });
});

describe('landscape', () => {
  it('has streams with bridges, boulders, trees and bushes', () => {
    expect(world.streams.length).toBe(2);
    expect(world.bridges.length).toBeGreaterThan(3);
    expect(world.boulders.length).toBeGreaterThan(50);
    expect(world.trees.length).toBeGreaterThan(200);
    expect(world.bushes.length).toBeGreaterThan(300);
  });

  it('water blocks walking except on bridges, and paths use the bridges', () => {
    const b = world.bridges[0];
    expect(world.isWater(b.center)).toBe(true);
    expect(world.blocked(b.center)).toBe(false);
    const nav = new NavGrid(world);
    const a = { x: b.center.x - b.dir.x * 12, z: b.center.z - b.dir.z * 12 };
    const c = { x: b.center.x + b.dir.x * 12, z: b.center.z + b.dir.z * 12 };
    const path = nav.findPath(a, c);
    expect(path).not.toBeNull();
    // Every leg of the path stays out of the water.
    let prev = a;
    for (const p of path!) {
      for (let t = 0; t <= 1; t += 0.05) {
        const q = { x: prev.x + (p.x - prev.x) * t, z: prev.z + (p.z - prev.z) * t };
        expect(world.blocked(q)).toBe(false);
      }
      prev = p;
    }
  });
});

describe('AI players', () => {
  it('rival bots claim the orchard, find flowers and interfere without a human playing', () => {
    const sim = new Sim(world, 5);
    const ai = new AIDirector(sim, 11);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 4 });
    human.pos = v(60, 60); // the human stays out of it
    run(sim, 400, () => ai.update(DT));
    const finished = sim.results.filter((r) => r.reason !== 'abandoned');
    const picked = finished.reduce((n, r) => n + r.score, 0);
    const interfered = sim.players.reduce((n, p) => n + p.stats.stolen + p.stats.trampled + p.stats.shoves, 0);
    console.log(
      sim.results.map((r) => `${sim.player(r.owner)!.name}: ${r.score} picked, ${r.stolen} stolen, ${r.trampled} trampled (${r.reason})`).join('\n'),
    );
    expect(finished.length).toBeGreaterThanOrEqual(2);
    expect(picked / finished.length).toBeGreaterThan(6);
    expect(interfered).toBeGreaterThan(0);
  });

  it("AI players raid the human's hunt, and nobody else scores in it", () => {
    const sim = new Sim(world, 8);
    const ai = new AIDirector(sim, 12);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 6 });
    human.pos = { ...sim.arena.center, z: sim.arena.center.z + 1 };
    human.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.owner).toBe(human.id);
    human.input = emptyInput();
    human.pos = { ...sim.arena.center, x: sim.arena.center.x + 3 }; // stays inside so the game does not time out
    run(sim, 60, () => ai.update(DT));
    const bots = sim.players.filter((p) => !p.isHuman);
    expect(bots.reduce((n, p) => n + p.stats.picked, 0)).toBe(0);
    expect(bots.reduce((n, p) => n + p.stats.stolen + p.stats.trampled, 0)).toBeGreaterThan(0);
  });
});
