import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { InputPump, makeSnapshot, sanitizeInput } from '../src/net';
import { startPlaytest } from '../src/playtest';
import { buildMonument, wrapWords } from '../src/render/monuments';
import { add, dist, v } from '../src/sim/math';
import {
  cleanDesign,
  FINISHES,
  MONUMENT_MAX,
  MONUMENT_MIN,
  MONUMENT_TEXT_MAX,
  monumentCost,
  MonumentDesign,
  monumentHp,
  POSES,
} from '../src/sim/monuments';
import {
  COINS_PER_SHACK,
  Shack,
  SHACK_COST,
  SHACK_HP,
  shackRadius,
} from '../src/sim/shacks';
import { emptyInput, Player, Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';

const world = new World(7);
const skills = { sight: 4, sixthSense: 4, running: 4 };
const DT = 1 / 30;
const design = (d: Partial<MonumentDesign> = {}): MonumentDesign => ({ size: 3, pose: 'hero', finish: 'gold', text: 'Look at me', ...d });

/** Ann with room to build toward +z and plenty of coins, and Bea far away. */
function setup(size = 3) {
  const sim = new Sim(world, 5);
  const a = sim.addPlayer({ name: 'Ann', color: 0, skills, isHuman: true });
  const b = sim.addPlayer({ name: 'Bea', color: 0, skills, isHuman: true, pos: v(150, 150) });
  a.coins = 100000;
  a.facing = 0;
  let tries = 0;
  do a.pos = sim.findTotemSpot();
  while (sim.buildProblem(a, 0, 'monument', [], { size }) && ++tries < 5000);
  return { sim, a, b };
}
function press(sim: Sim, p: Player, input: Partial<Player['input']>) {
  p.input = { ...emptyInput(), ...input };
  sim.step(DT);
  p.input = emptyInput();
}
function build(sim: Sim, p: Player, d: MonumentDesign | undefined = design()): Shack | undefined {
  const n = sim.shacks.length;
  press(sim, p, { build: { kind: 'monument', turn: 0, monument: d }, aim: 0, face: 0 });
  return sim.shacks[n];
}
const at = (s: Shack) => add(s.pos, v(0, -shackRadius(s) - 0.8));
type Rules = { hitShack(s: Shack, by?: Player, w?: string): void; lightning(p: { x: number; z: number }): void };
const rules = (sim: Sim) => sim as unknown as Rules;

describe('building a monument', () => {
  it('costs more the bigger it is, and always a lot', () => {
    expect(monumentCost(MONUMENT_MIN)).toBeGreaterThan(SHACK_COST * 10);
    expect(monumentCost(10)).toBe(4 * monumentCost(5));
    const { sim, a } = setup();
    a.outfit = { hat: 'crown' };
    const s = build(sim, a)!;
    expect(s).toMatchObject({ kind: 'monument', owner: a.id, ownerName: 'Ann', hp: monumentHp(3), monument: { size: 3, pose: 'hero', finish: 'gold', text: 'Look at me', outfit: { hat: 'crown' }, donated: 0 } });
    expect(a.coins).toBe(100000 - monumentCost(3));
    // What the builder puts on later does not change it.
    a.outfit.hat = 'beanie';
    expect(s.monument!.outfit.hat).toBe('crown');
  });

  it('needs the coins and a design that makes sense', () => {
    const t = setup();
    press(t.sim, t.a, { build: { kind: 'monument', turn: 0 }, aim: 0, face: 0 });
    expect(build(t.sim, t.a, design({ size: 1 }))).toBeUndefined();
    t.a.coins = monumentCost(3) - 1;
    expect(build(t.sim, t.a)).toBeUndefined();
    expect(t.a.coins).toBe(monumentCost(3) - 1);
    expect(t.sim.shacks).toEqual([]);
  });

  it('puts the biggest far enough away that the builder is not inside it', () => {
    const { sim, a } = setup(MONUMENT_MAX);
    const s = build(sim, a, design({ size: MONUMENT_MAX }))!;
    expect(s).toBeDefined();
    expect(dist(a.pos, s.pos)).toBeGreaterThan(shackRadius(s) + 0.5);
  });

  it('keeps other buildings off its plinth', () => {
    const { sim, a } = setup(8);
    const s = build(sim, a, design({ size: 8 }))!;
    a.pos = add(s.pos, v(0, -shackRadius(s) - 3.5));
    expect(sim.buildProblem(a, 0, 'waypoint')).toMatch(/building/);
  });
});

describe('bringing a monument down', () => {
  it('takes as many hits as its size says, and pays a devil far less than it cost', () => {
    const { sim, a, b } = setup();
    const s = build(sim, a, design({ size: 4 }))!;
    for (let i = 0; i < 100; i++) rules(sim).hitShack(s, a, 'axe');
    expect(s.hp).toBe(40);
    b.quest = { kind: 'devil', until: sim.time + 99, count: 0 };
    for (let i = 0; i < 39; i++) rules(sim).hitShack(s, b, 'axe');
    expect(sim.shacks).toContain(s);
    rules(sim).hitShack(s, b, 'axe');
    expect(sim.shacks).not.toContain(s);
    expect(b.coins).toBe(COINS_PER_SHACK);
    expect(monumentCost(MONUMENT_MIN)).toBeGreaterThan(COINS_PER_SHACK);
  });

  it('is hit by a real swing from beside its plinth, however wide', () => {
    const { sim, a, b } = setup(8);
    const s = build(sim, a, design({ size: 8 }))!;
    b.pos = at(s);
    b.carried = b.item = 'axe';
    press(sim, b, { use: true, aim: 0, face: 0 });
    for (let t = 0; t < 1; t += DT) sim.step(DT);
    expect(s.hp).toBe(monumentHp(8) - 1);
  });

  it('stands up to lightning: only shops burn', () => {
    const { sim, a } = setup();
    const s = build(sim, a)!;
    a.pos = v(150, 150);
    rules(sim).lightning(s.pos);
    expect(s.hp).toBe(monumentHp(3));
    const shack = sim.placeShack('melee', add(s.pos, v(0, 20)), 0, a);
    expect(shack.hp).toBe(SHACK_HP);
    rules(sim).lightning(shack.pos);
    expect(sim.shacks).not.toContain(shack);
  });
});

describe('the donation box', () => {
  it('gives coins to the builder, wherever they are', () => {
    const { sim, a, b } = setup();
    const s = build(sim, a)!;
    const had = a.coins;
    b.coins = 120;
    a.pos = v(150, 150);
    b.pos = at(s);
    press(sim, b, { donate: { to: s.id, amount: 100 } });
    expect([a.coins, b.coins, s.monument!.donated]).toEqual([had + 100, 20, 100]);
    expect(sim.events.at(-1)).toMatchObject({ type: 'donate', involves: [b.id, a.id] });
    // Once per press.
    sim.step(DT);
    expect(b.coins).toBe(20);
  });

  it('takes no coins you do not have, from afar, from ghosts, from the builder, or for someone who left', () => {
    const { sim, a, b } = setup();
    const s = build(sim, a)!;
    const give = (p: Player, amount = 50) => {
      const before = [a.coins, b.coins];
      press(sim, p, { donate: { to: s.id, amount } });
      expect([a.coins, b.coins]).toEqual(before);
      expect(s.monument!.donated).toBe(0);
    };
    b.coins = 100;
    give(b);
    b.pos = at(s);
    give(b, 101);
    give(b, -50);
    give(b, 0.5);
    b.ghost = true;
    give(b);
    b.ghost = false;
    a.pos = at(s);
    give(a);
    sim.players.splice(sim.players.indexOf(a), 1);
    b.pos = at(s);
    expect(sim.donateProblem(b, s)).toMatch(/left/);
    give(b);
  });
});

describe('monuments between browsers', () => {
  it('cleans what a guest sends', () => {
    const send = (i: object) => sanitizeInput(emptyInput(), { ...emptyInput(), ...i } as Player['input']);
    const evil = { ...design({ text: `  a\n\tb\u202e${'x'.repeat(500)}` }), extra: 1 };
    const b = send({ build: { kind: 'monument', turn: 1, monument: evil } }).build!;
    expect(b.monument).not.toHaveProperty('extra');
    expect(b.monument!.text).toMatch(/^a b x+$/);
    expect([...b.monument!.text]).toHaveLength(MONUMENT_TEXT_MAX);
    for (const bad of [{ size: 2 }, { size: 99 }, { size: 3.2 }, { size: NaN }, { pose: 'x' }, { finish: 'x' }]) expect(send({ build: { kind: 'monument', turn: 0, monument: { ...design(), ...bad } } }).build).toBeUndefined();
    expect(send({ build: { kind: 'monument', turn: 0 } }).build).toBeUndefined();
    expect(send({ build: { kind: 'boots', turn: 2 } }).build).toEqual({ kind: 'boots', turn: 2 });
    expect(send({ donate: { to: 1, amount: 50, x: 1 } }).donate).toEqual({ to: 1, amount: 50 });
    for (const bad of [{ to: 1, amount: -5 }, { to: 1, amount: 1.5 }, { to: 1 }, 5]) expect(send({ donate: bad }).donate).toBeUndefined();
  });

  it('sends a donation once, and the monument with the state', () => {
    const sent: Player['input'][] = [];
    const pump = new InputPump((i) => sent.push(i));
    for (let i = 0; i < 12; i++) pump.push({ ...emptyInput(), ...(i === 2 ? { donate: { to: 1, amount: 10 } } : {}) }, 1 / 60);
    expect(sent.filter((i) => i.donate)).toHaveLength(1);
    const { sim, a } = setup();
    build(sim, a);
    expect(makeSnapshot(sim).shacks![0].monument).toMatchObject(design());
  });

  it('keeps text free of what is not text', () => {
    expect(cleanDesign(design({ text: 5 as never }))!.text).toBe('');
    expect(cleanDesign(design({ text: '👑'.repeat(90) }))!.text).toBe('👑'.repeat(MONUMENT_TEXT_MAX));
  });
});

describe('the model of a monument', () => {
  it('comes in every pose, material and state, as high as it should be, in a few meshes', () => {
    for (const { id: pose } of POSES)
      for (const { id: finish } of FINISHES)
        for (const hp of [50, 30, 5]) {
          const m = buildMonument({ ...design({ size: 5, pose, finish }), outfit: { back: 'red-cape', face: 'mustache' } }, 'Ann', hp);
          let n = 0;
          m.traverse((o) => o instanceof THREE.Mesh && n++);
          expect(n).toBeLessThanOrEqual(8);
          const top = new THREE.Box3().setFromObject(m).max.y;
          expect(top).toBeGreaterThan(4.4);
          expect(top).toBeLessThan(6.2);
        }
  });

  it('breaks the text into lines that fit', () => {
    const fits = (s: string) => s.length <= 8;
    expect(wrapWords('I was here before you', fits)).toEqual(['I was', 'here', 'before', 'you']);
    expect(wrapWords('abcdefghijklmnopqrst uv', fits)).toEqual(['abcdefgh', 'ijklmnop', 'qrst uv']);
  });

  it('has a playtest with one of each material', () => {
    const sim = new Sim(new World(11), 5);
    const test = startPlaytest('monument', sim, { humanName: 'Me', humanSkills: skills, humanTag: null });
    expect(sim.shacks.map((s) => s.monument?.finish)).toEqual(['stone', 'bronze', 'silver', 'gold']);
    expect(test.me.coins).toBeGreaterThanOrEqual(monumentCost(MONUMENT_MAX));
  });
});
