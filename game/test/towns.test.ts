import { describe, expect, it } from 'vitest';
import { buildLifeless, buildShack } from '../src/buildings/models';
import { makeSnapshot, sanitizeInput } from '../src/net';
import { AIDirector } from '../src/sim/ai';
import { bootSpec } from '../src/sim/boots';
import { add, dist, v } from '../src/sim/math';
import { populate, worldOptionsFor } from '../src/sim/roster';
import {
  BUILD_DIST,
  Shack,
  SHACK_SHARE,
  TOWN_BOOST,
  TOWN_COST,
  TOWN_GAP,
  TOWN_REACH,
} from '../src/sim/shacks';
import { villages } from '../src/sim/shops';
import {
  emptyInput,
  Player,
  PlayerInput,
  Sim,
} from '../src/sim/sim';
import { suggestTownName, TOWN_NAME_MAX, TOWN_NAMES } from '../src/sim/townNames';
import { World } from '../src/sim/world';
import { zoneOf } from '../src/sim/zones';

const DT = 1 / 30;
const skills = { sight: 4, sixthSense: 4, running: 4 };
const world = new World(7);

/** Ann, with room for a town square in front of her (toward +z), and Bea far away. */
function setup() {
  const sim = new Sim(world, 5, { storms: [] });
  sim.shacks.length = 0;
  const a = sim.addPlayer({ name: 'Ann', color: 0, skills, isHuman: true });
  const b = sim.addPlayer({ name: 'Bea', color: 0, skills, isHuman: true, pos: v(150, 150) });
  a.coins = 10000;
  find(sim, a);
  return { sim, a, b };
}
function find(sim: Sim, p: Player, ok: () => boolean = () => true) {
  let tries = 0;
  do p.pos = sim.findTotemSpot();
  while ((sim.buildProblem(p, 0, 'town') || !ok()) && ++tries < 5000);
  expect(tries).toBeLessThan(5000);
}
function press(sim: Sim, p: Player, input: Partial<PlayerInput>) {
  p.input = { ...emptyInput(), ...input };
  sim.step(DT);
  p.input = emptyInput();
}
function found(sim: Sim, p: Player, town?: string): Shack | undefined {
  const n = sim.shacks.length;
  press(sim, p, { build: { kind: 'town', turn: 0, town }, aim: 0, face: 0 });
  return sim.shacks[n];
}

describe('a town square', () => {
  it('gives the town the name its builder chose', () => {
    const { sim, a } = setup();
    expect(found(sim, a, '  Annville ')).toMatchObject({ kind: 'town', town: 'Annville', owner: a.id });
    expect(a.coins).toBe(10000 - TOWN_COST);
    expect(sim.events.some((e) => e.text.includes('founded Annville'))).toBe(true);
  });

  it('needs a name that no other town has', () => {
    const { sim, a } = setup();
    expect(found(sim, a)).toBeUndefined();
    expect(found(sim, a, ' \n ')).toBeUndefined();
    expect(found(sim, a, 'Annville')).toBeDefined();
    find(sim, a);
    expect(found(sim, a, 'ANNVILLE')).toBeUndefined();
    expect(found(sim, a, 'New Annville')).toBeDefined();
  });

  it('cannot stand close to another one', () => {
    const { sim, a } = setup();
    const first = found(sim, a, 'Annville')!;
    const spot = a.pos;
    // Anywhere that is close is refused for that reason; where the ground is fine, a bit further is good.
    for (const d of [5, TOWN_REACH, TOWN_GAP - 0.5]) {
      a.pos = add(first.pos, v(d, -BUILD_DIST));
      expect(sim.buildProblem(a, 0, 'town')).toBe('too close to the town square of Annville');
      expect(found(sim, a, 'Bobville')).toBeUndefined();
    }
    expect(sim.townSpotProblem(add(first.pos, v(TOWN_GAP + 0.5, 0)))).toBeNull();
    // Once it is gone there is room again.
    sim.shacks.length = 0;
    a.pos = spot;
    expect(found(sim, a, 'Bobville')).toBeDefined();
    // No shop can be in two towns.
    expect(TOWN_GAP).toBeGreaterThan(2 * TOWN_REACH);
  });

  it('makes the shops around it earn 5% more, at the same price', () => {
    const { sim, a, b } = setup();
    const at = a.pos;
    const { price } = bootSpec('runner')!;
    const sell = (s: Shack) => {
      const { earned } = s;
      b.pos = { ...s.pos };
      b.coins = price;
      b.boots = 'plain';
      press(sim, b, { boots: 'runner' });
      expect(b.boots).toBe('runner');
      expect(b.coins).toBe(0);
      return s.earned - earned;
    };
    const near = sim.placeShack('boots', add(at, v(TOWN_REACH - 1, 0)), 0, a);
    const far = sim.placeShack('boots', add(at, v(TOWN_REACH + 1, 0)), 0, a);
    expect(sell(near)).toBeCloseTo(price * SHACK_SHARE);
    const square = sim.placeShack('town', at, 0, b, [], undefined, 'Beaton');
    expect(TOWN_BOOST).toBe(1.05);
    expect(sell(near)).toBeCloseTo(price * SHACK_SHARE * 1.05);
    expect(near.village).toBe('Beaton');
    // Coins are whole, but nothing is lost.
    const coins = a.coins;
    const before = near.earned;
    for (let i = 0; i < 20; i++) sell(near);
    expect(a.coins - coins).toBe(Math.floor(near.earned + 1e-6) - Math.floor(before + 1e-6));
    sim.shacks.splice(sim.shacks.indexOf(near), 1);
    expect(sell(far)).toBeCloseTo(price * SHACK_SHARE);
    expect(square.town).toBe('Beaton');
  });

  it('takes the name with it when it comes down, and lightning does not bring it down', () => {
    const { sim, a, b } = setup();
    const s = sim.placeShack('town', a.pos, 0, a, [], undefined, 'Annville');
    const shop = sim.placeShack('boots', add(a.pos, v(8, 0)), 0, a);
    for (let i = 0; i < 5; i++) sim.hitShack(s, undefined);
    expect(shop.village).toBe('Annville');
    sim.hitShack(s, b, 'axe');
    sim.hitShack(s, b, 'axe');
    sim.hitShack(s, b, 'axe');
    expect(sim.shacks).not.toContain(s);
    expect(shop.village).toBeUndefined();
  });

  it('is a waypoint: roads run to it', () => {
    const { sim, a } = setup();
    const s = found(sim, a, 'Annville')!;
    const [road] = sim.roadOptions(add(s.pos, v(0, 25)), 0);
    expect(road.to).toBe(s);
    sim.placeShack('waypoint', add(s.pos, v(0, 25)), 0, a, [s.id]);
    expect(sim.roads.roads).toHaveLength(1);
  });

  it('reaches guests with its name, and theirs is cleaned up', () => {
    const { sim, a } = setup();
    found(sim, a, 'Annville');
    expect(makeSnapshot(sim).shacks![0].town).toBe('Annville');
    const send = (town: unknown) => sanitizeInput(emptyInput(), { ...emptyInput(), build: { kind: 'town', turn: 0, town } } as PlayerInput).build;
    expect(send(`a\u202e\n b${'x'.repeat(99)}`)!.town).toMatch(/^a bx+$/);
    expect(send('x'.repeat(99))!.town).toHaveLength(TOWN_NAME_MAX);
    for (const bad of ['', ' ', 5, null, undefined, {}]) expect(send(bad)).toBeUndefined();
  });

  it('has a model for every state', () => {
    for (const hp of [3, 2, 1]) expect(buildShack('town', hp).getObjectByName('board')).toBeDefined();
    expect(buildLifeless({ kind: 'town', hp: 1, ownerName: '' }).children.length).toBeGreaterThan(0);
  });
});

describe('town names', () => {
  it('are suggested only when free, however many there are', () => {
    const taken: string[] = [];
    for (let i = 0; i < TOWN_NAMES.length * 2 + 5; i++) taken.push(suggestTownName(taken, (i % 7) / 6));
    expect(new Set(taken).size).toBe(taken.length);
  });
});

describe('bots', () => {
  it('found a town in the middle of their village, with a name, and no two close together', () => {
    const sim = new Sim(new World(4, undefined, zoneOf('start')), 5, worldOptionsFor(40));
    const ai = new AIDirector(sim, 6);
    populate(sim, ai, { humanName: 'H', humanSkills: skills, bots: 39 });
    const towns = () => sim.shacks.filter((s) => s.kind === 'town');
    for (const p of sim.players) p.coins = 1500;
    for (let t = 0; t < 300 && towns().length < 2; t += 1 / 20) {
      ai.update(1 / 20);
      sim.step(1 / 20);
    }
    expect(towns().length).toBeGreaterThan(0);
    for (const t of towns()) {
      expect(TOWN_NAMES).toContain(t.town);
      for (const x of towns()) if (x !== t) expect(dist(x.pos, t.pos)).toBeGreaterThanOrEqual(TOWN_GAP);
    }
    expect(villages(sim.shacks).some((x) => x.name)).toBe(true);
  }, 60_000);
});
