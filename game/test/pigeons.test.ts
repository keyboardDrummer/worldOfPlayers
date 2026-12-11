import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { Rng, dist, heading, sub, v } from '../src/sim/math';
import { populate } from '../src/sim/roster';
import {
  CATAPULT_COOLDOWN,
  CATAPULT_DRAW,
  PRESTIGE_PER_PIGEON,
  Pigeon,
  Player,
  ShootSpot,
  Sim,
  emptyInput,
} from '../src/sim/sim';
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
  // A fixed layout of the spots (as with 12 hunts and 3 shoots), so the shots below have a clear line.
  const sim = new Sim(world, 3, { huntSpots: 12, shootSpots: 3 });
  const r = sim.ranges[0];
  const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: v(r.arena.center.x + 1, r.arena.center.z) });
  const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: v(r.arena.center.x - 1.2, r.arena.center.z + 0.5) });
  return { sim, r, a, b };
}

function start(sim: Sim, p: Player, r: ShootSpot) {
  p.input = { ...emptyInput(), interact: true };
  sim.step(DT);
  p.input = emptyInput();
  expect(r.game).not.toBeNull();
  run(sim, 0.4); // the catapult is ready a moment after you get it
}

/** Presses the trigger once, keeps aiming for a while. */
function fire(sim: Sim, p: Player, aim: () => ReturnType<typeof emptyInput>, seconds: number) {
  let first = true;
  run(sim, seconds, () => {
    p.input = { ...aim(), use: first };
    first = false;
  });
  p.input = emptyInput();
}

/** Stands a player on open ground about d meters from a pigeon. */
function standNear(sim: Sim, p: Player, pg: Pigeon, d: number) {
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const pos = v(pg.pos.x + Math.sin(a) * d, pg.pos.z + Math.cos(a) * d);
    if (!sim.world.blocked(pos) && sim.world.obstaclesNear(pos, 1).length === 0 && sim.clearShot(pos, pg.pos)) {
      p.pos = pos;
      p.vel = v(0, 0);
      return;
    }
  }
  throw new Error('no place to stand');
}

/** A perfectly aimed catapult shot at a pigeon: the direction, distance and height of its perch. */
function aimAt(p: Player, pg: Pigeon) {
  return { ...emptyInput(), aim: heading(sub(pg.pos, p.pos)), aimDist: dist(p.pos, pg.pos), aimY: pg.y };
}

describe('pigeon shoot', () => {
  it('has a few big shoot spots among trees, apart from the flower hunts, on any map', () => {
    for (const seed of [7, 11, 123, 4242, 99]) {
      const sim = new Sim(new World(seed), seed);
      expect(sim.ranges.length).toBeGreaterThanOrEqual(2);
      for (const r of sim.ranges) {
        expect(r.arena.radius).toBeGreaterThan(30);
        expect(sim.world.treesNear(r.arena.center, r.arena.radius - 2).length).toBeGreaterThanOrEqual(14);
        for (const h of sim.hunts) expect(dist(h.arena.center, r.arena.center)).toBeGreaterThan(25);
      }
    }
  });

  it('starting a shoot seats pigeons in the trees and hands the starter a catapult; others borrow one', () => {
    const { sim, r, a, b } = setup();
    start(sim, a, r);
    expect(a.item).toBe('catapult');
    expect(sim.livePigeons().length).toBeGreaterThanOrEqual(14);
    for (const pg of sim.livePigeons()) {
      expect(pg.state).toBe('perched');
      expect(pg.y).toBeGreaterThan(sim.world.groundAt(pg.pos) + 2.5); // up in a tree crown
    }
    expect(b.item).toBeNull();
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(b.item).toBe('catapult');
    expect(r.game!.startedBy).toBe(a.id);
  });

  it('an aimed stone hits a perched pigeon: Prestige for the shooter, and its neighbours fly up', () => {
    const { sim, r, a } = setup();
    start(sim, a, r);
    const pg = sim.livePigeons()[0];
    standNear(sim, a, pg, 10);
    fire(sim, a, () => aimAt(a, pg), CATAPULT_DRAW + 1);
    expect(pg.state).toBe('hit');
    expect(pg.by).toBe(a.id);
    expect(a.prestige).toBe(PRESTIGE_PER_PIGEON);
    expect(r.game!.hits[a.id]).toBe(1);
    expect(sim.events.some((e) => e.type === 'pigeon')).toBe(true);
  });

  it('a catapult reloads quickly and takes the aimed height into account for close, high shots', () => {
    const { sim, r, a } = setup();
    start(sim, a, r);
    const targets = sim.livePigeons().slice(0, 6);
    let hits = 0;
    for (const pg of targets) {
      if (pg.state !== 'perched') continue;
      standNear(sim, a, pg, 4.5);
      fire(sim, a, () => aimAt(a, pg), CATAPULT_COOLDOWN + 0.2);
      if ((pg.state as string) === 'hit') hits++;
    }
    expect(hits).toBeGreaterThanOrEqual(4);
  });

  it('stones never hurt players', () => {
    const { sim, r, a, b } = setup();
    start(sim, a, r);
    b.pos = v(a.pos.x, a.pos.z + 8);
    fire(sim, a, () => ({ ...emptyInput(), aim: heading(sub(b.pos, a.pos)), aimDist: 8 }), 2);
    expect(sim.events.some((e) => e.type === 'sling')).toBe(true);
    expect(b.ghost).toBe(false);
  });

  it('sprinting near the trees flushes pigeons: they fly to another tree, or away for good', () => {
    const { sim, r, a } = setup();
    start(sim, a, r);
    const pg = sim.livePigeons()[0];
    standNear(sim, a, pg, 6);
    run(sim, 0.5, () => (a.input = { ...emptyInput(), move: v(1, 0), sprint: true }));
    a.input = emptyInput();
    a.pos = v(r.arena.center.x + r.arena.radius + 30, r.arena.center.z); // out of the way
    expect(pg.state).toBe('flying');
    expect(sim.events.some((e) => e.type === 'flush')).toBe(true);
    const leaving = pg.leaving;
    const tree = pg.tree;
    run(sim, 12);
    expect(pg.state).toBe(leaving ? 'fled' : 'perched');
    if (!leaving) expect(dist(pg.pos, sim.world.trees[tree].pos)).toBeLessThan(5);
  });

  it('standing still under the trees does not startle them', () => {
    const { sim, r, a } = setup();
    start(sim, a, r);
    const pg = sim.livePigeons()[0];
    standNear(sim, a, pg, 3);
    run(sim, 3);
    expect(pg.state).toBe('perched');
  });

  it('a borrowed catapult goes back when you leave the area, and when the shoot ends', () => {
    const { sim, r, a, b } = setup();
    start(sim, a, r);
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    b.input = emptyInput();
    expect(b.item).toBe('catapult');
    b.pos = v(r.arena.center.x + r.arena.radius + 20, r.arena.center.z);
    sim.step(DT);
    expect(b.item).toBeNull();
    sim.endShoot(r, 'time');
    expect(a.item).toBeNull();
    expect(sim.pigeons).toHaveLength(0);
    const res = sim.results.at(-1)!;
    expect(res.sport).toBe('pigeons');
  });

  it('the shoot ends when no pigeons are left, and the spot moves elsewhere', () => {
    const { sim, r, a } = setup();
    start(sim, a, r);
    const before = { ...r.arena.center };
    for (const pg of sim.livePigeons()) pg.state = 'fled';
    sim.step(DT);
    expect(r.game).toBeNull();
    expect(sim.results.at(-1)!.reason).toBe('cleared');
    expect(dist(before, r.arena.center)).toBeGreaterThan(20);
  });

  it('Sight decides how far away a pigeon among the leaves can be seen', () => {
    const { sim, r, a } = setup();
    start(sim, a, r);
    const pg = sim.livePigeons()[0];
    const keen = sim.addPlayer({ name: 'K', color: 0, skills: { sight: 8, sixthSense: 2, running: 2 }, pos: v(pg.pos.x + 30, pg.pos.z) });
    const dim = sim.addPlayer({ name: 'D', color: 0, skills: { sight: 0, sixthSense: 6, running: 6 }, pos: v(pg.pos.x + 30, pg.pos.z) });
    expect(sim.canSeePigeon(keen, pg)).toBe(true);
    expect(sim.canSeePigeon(dim, pg)).toBe(false);
  });
});

describe('pigeon shoot AI', () => {
  it('bots start shoots, borrow catapults, and hit pigeons, perched and flying', () => {
    let hits = 0;
    let flyingHits = 0;
    let shoots = 0;
    let borrowed = 0;
    for (const seed of [5, 6]) {
      // Only shoot spots and no quest totems, so the bots have nothing else to do.
      const sim = new Sim(new World(seed), seed, { huntSpots: 1, totems: { devil: 0, angel: 0, revive: 2 } });
      sim.hunts.splice(0, sim.hunts.length);
      const ai = new AIDirector(sim, seed);
      const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 6 });
      for (const p of sim.players) {
        p.pos = sim.world.findLand(new Rng(p.id), sim.ranges[p.id % sim.ranges.length].arena.center, 5, 30);
      }
      const log = sim.log.bind(sim);
      sim.log = (type, text, ...rest) => {
        if (type === 'pigeon') {
          hits++;
          if (text.includes('flying')) flyingHits++;
        }
        if (type === 'claim') shoots++;
        log(type, text, ...rest);
      };
      const had = new Set<number>();
      run(sim, 240, () => {
        ai.update(DT);
        human.pos = v(150, 150);
        for (const p of sim.players) if (p.item === 'catapult') had.add(p.id);
      });
      borrowed += had.size;
    }
    expect(shoots).toBeGreaterThan(2);
    expect(borrowed).toBeGreaterThan(8);
    expect(hits).toBeGreaterThan(20);
    expect(flyingHits).toBeGreaterThan(0);
  });
});
