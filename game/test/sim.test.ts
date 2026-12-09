import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { dist, v } from '../src/sim/math';
import { NavGrid } from '../src/sim/nav';
import { populate } from '../src/sim/roster';
import {
  ABANDON_SECONDS,
  FLOWERS_PER_GAME,
  PICK_TIME,
  PRESTIGE_PER_FLOWER,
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
  it('a player starts a hunt at the marker and flowers spawn', () => {
    const { sim, a } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.startedBy).toBe(a.id);
    expect(sim.growingFlowers()).toHaveLength(FLOWERS_PER_GAME);
    expect(sim.growingFlowers().some((f) => f.hidden)).toBe(true);
  });

  it('only one hunt runs at a time', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.startedBy).toBe(a.id);
    expect(sim.canClaim(b)).toBe(false);
  });

  it('everyone who picks a flower earns the same Prestige, starter or not', () => {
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
    expect(f2.state).toBe('picked');
    expect(f2.by).toBe(b.id);
    expect(a.prestige).toBe(PRESTIGE_PER_FLOWER);
    expect(b.prestige).toBe(PRESTIGE_PER_FLOWER);
    sim.endGame('time');
    expect(a.prestige).toBe(PRESTIGE_PER_FLOWER);
    expect(sim.results[0].picks).toEqual({ [a.id]: 1, [b.id]: 1 });
    expect(sim.game).toBeNull();
  });

  it('the hunt keeps going while anyone is in the area, even if the starter leaves', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    a.input = emptyInput();
    a.pos = v(sim.arena.center.x + 60, sim.arena.center.z);
    run(sim, ABANDON_SECONDS + 2);
    expect(sim.game).not.toBeNull();
    b.pos = v(sim.arena.center.x - 60, sim.arena.center.z);
    run(sim, ABANDON_SECONDS + 1);
    expect(sim.results[0]?.reason).toBe('abandoned');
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
  it('bots start hunts, join each other and pick flowers without a human playing', () => {
    const sim = new Sim(world, 5);
    const ai = new AIDirector(sim, 11);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 4 });
    human.pos = v(60, 60); // the human stays out of it
    run(sim, 400, () => ai.update(DT));
    const finished = sim.results.filter((r) => r.reason !== 'abandoned');
    const picked = finished.reduce((n, r) => n + r.picked, 0);
    console.log(
      sim.results
        .map((r) => `${r.picked} picked, ${r.trampled} trampled (${r.reason}): ` +
          Object.entries(r.picks).map(([id, n]) => `${sim.player(Number(id))!.name} ${n}`).join(', '))
        .join('\n'),
    );
    expect(finished.length).toBeGreaterThanOrEqual(2);
    expect(picked / finished.length).toBeGreaterThan(6);
    // Hunts are shared: in some hunt more than one player picked.
    expect(sim.results.some((r) => Object.keys(r.picks).length > 1)).toBe(true);
  });

  it("bots join a hunt the human started and pick there too", () => {
    const sim = new Sim(world, 8);
    const ai = new AIDirector(sim, 12);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 6 });
    human.pos = { ...sim.arena.center, z: sim.arena.center.z + 1 };
    human.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.startedBy).toBe(human.id);
    human.input = emptyInput();
    run(sim, 60, () => ai.update(DT));
    const bots = sim.players.filter((p) => !p.isHuman);
    expect(bots.reduce((n, p) => n + p.stats.picked, 0)).toBeGreaterThan(0);
  });
});
