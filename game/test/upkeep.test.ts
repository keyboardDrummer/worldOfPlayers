import { describe, expect, it } from 'vitest';
import type { BotBrain } from '../src/sim/ai';
import { Keeper, SQUARE } from '../src/sim/keepers';
import { makeSnapshot, sanitizeInput } from '../src/net';
import { diff, patch, toWire } from '../src/sync';
import { add, Rng, v } from '../src/sim/math';
import {
  Shack,
  SHACK_HP,
  shackHp,
  SHOP_GRACE,
  SHOP_UPKEEP,
  SHOP_UPKEEP_EVERY,
  UPKEEP_EVERY,
  UPKEEP_FREE,
  UPKEEP_WARNING,
} from '../src/sim/shacks';
import {
  emptyInput,
  Player,
  Sim,
  upkeepIn,
} from '../src/sim/sim';
import { World } from '../src/sim/world';

const world = new World(7);
const skills = { sight: 4, sixthSense: 4, running: 4 };
const DT = 0.5;

function setup() {
  const sim = new Sim(world, 5, { blooms: 0, shootSpots: 0, crowns: 0, storms: [] });
  const at = sim.findTotemSpot();
  const player = (name: string, dx: number) => {
    const p = sim.addPlayer({ name, color: 0, skills, isHuman: true, pos: add(at, v(dx, 0)) });
    p.coins = 1000;
    return p;
  };
  const [ann, bea, cat] = [player('Ann', 0), player('Bea', 1), player('Cat', -1)];
  const w = sim.placeShack('waypoint', at, 0, ann);
  return { sim, w, ann, bea, cat };
}
function run(sim: Sim, seconds: number) {
  for (let t = 0; t < seconds - 1e-6; t += DT) sim.step(DT);
}
function pay(sim: Sim, p: Player, w: Shack, amount: number) {
  p.input = { ...emptyInput(), payUpkeep: { to: w.id, amount } };
  sim.step(DT);
}
const told = (sim: Sim, type: string) => sim.events.filter((e) => e.type === type);
const bring = (sim: Sim, w: Shack, by: Player) => {
  for (let i = 0; i < SHACK_HP; i++) sim.hitShack(w, by, 'axe');
};

describe('the upkeep of waypoints', () => {
  it('is in the price at first; then a waypoint nobody pays for falls apart, after a warning', () => {
    const { sim, w, ann } = setup();
    run(sim, UPKEEP_FREE - UPKEEP_WARNING - 2);
    expect(told(sim, 'upkeepLow')).toHaveLength(0);
    run(sim, UPKEEP_WARNING - 2);
    expect(sim.shacks).toContain(w);
    expect(told(sim, 'upkeepLow').map((e) => e.involves)).toEqual([[ann.id]]);
    run(sim, 6);
    expect(sim.shacks).not.toContain(w);
    expect(told(sim, 'upkeepOut')).toHaveLength(1);
  });

  it('can be paid ahead by anyone, as much and as often as they like, and lasts that much longer', () => {
    const { sim, w, ann, bea } = setup();
    const before = sim.upkeepLeft(w);
    for (const [p, n] of [[ann, 10], [bea, 500], [bea, 500], [ann, 5]] as const) pay(sim, p, w, n);
    expect(w.upkeep).toEqual([{ id: ann.id, name: 'Ann', coins: 15 }, { id: bea.id, name: 'Bea', coins: 1000 }]);
    expect([ann.coins, bea.coins]).toEqual([985, 0]);
    expect(sim.upkeepLeft(w)).toBeCloseTo(before - 4 * DT + 1015 * UPKEEP_EVERY, 3);
  });

  it('cannot be paid from afar, as a ghost, with coins you do not have, or for another building', () => {
    const { sim, w, ann, bea, cat } = setup();
    pay(sim, ann, w, 1001);
    bea.ghost = true;
    pay(sim, bea, w, 10);
    cat.pos = add(w.pos, v(20, 0));
    pay(sim, cat, w, 10);
    const smithy = sim.placeShack('melee', add(w.pos, v(-20, 0)), 0, ann);
    pay(sim, ann, smithy, 10);
    expect(upkeepIn(w)).toBe(0);
    expect([ann.coins, bea.coins, cat.coins]).toEqual([1000, 1000, 1000]);
  });

  it('uses one coin a tick, each from a random player who still has some in it', () => {
    const { sim, w, ann, bea, cat } = setup();
    pay(sim, ann, w, 100);
    pay(sim, bea, w, 100);
    pay(sim, cat, w, 3);
    run(sim, UPKEEP_FREE + 99 * UPKEEP_EVERY);
    const inIt = (p: Player) => w.upkeep!.find((d) => d.id === p.id)?.coins ?? 0;
    expect(upkeepIn(w)).toBe(103);
    expect(inIt(cat)).toBe(0);
    for (const p of [ann, bea]) {
      expect(inIt(p)).toBeGreaterThan(30);
      expect(inIt(p)).toBeLessThan(75);
    }
    // To the last coin, and then it goes.
    run(sim, 103 * UPKEEP_EVERY - 5);
    expect(sim.shacks).toContain(w);
    run(sim, UPKEEP_EVERY + 5);
    expect(sim.shacks).not.toContain(w);
    expect([ann.coins, bea.coins, cat.coins]).toEqual([900, 900, 997]);
  });

  it('goes back to those who paid when the waypoint is brought down, as far as it was not used', () => {
    const { sim, w, ann, bea, cat } = setup();
    pay(sim, ann, w, 200);
    pay(sim, bea, w, 50);
    run(sim, UPKEEP_FREE + 9 * UPKEEP_EVERY);
    const used = 250 - upkeepIn(w);
    expect(used).toBeGreaterThan(5);
    const left = new Map(w.upkeep!.map((d) => [d.id, d.coins]));
    bea.ghost = true;
    bring(sim, w, cat);
    expect(sim.shacks).not.toContain(w);
    expect(ann.coins).toBe(800 + left.get(ann.id)!);
    expect(bea.coins).toBe(950 + left.get(bea.id)!);
    expect(ann.coins + bea.coins + cat.coins).toBe(3000 - used);
    expect(told(sim, 'upkeepBack').map((e) => e.involves)).toEqual([[ann.id], [bea.id]]);
  });

  it('counts as the coins of who paid when they leave, once', () => {
    const { sim, w, ann, bea } = setup();
    pay(sim, ann, w, 200);
    pay(sim, bea, w, 50);
    expect(ann.coins + sim.setAside(ann)).toBe(1000);
    sim.removePlayer(ann.id);
    expect(ann.coins).toBe(1000);
    expect(w.upkeep).toEqual([{ id: bea.id, name: 'Bea', coins: 50 }]);
  });

  it('warns again when it runs low once more, and whoever paid for it too', () => {
    const { sim, w, ann, bea } = setup();
    run(sim, UPKEEP_FREE - 30);
    pay(sim, bea, w, 10);
    run(sim, 30 + 9 * UPKEEP_EVERY);
    expect(told(sim, 'upkeepLow').map((e) => e.involves)).toEqual([[ann.id], [ann.id, bea.id]]);
  });

  it('is not a matter of lightning: storms burn down shops, and do no other building harm', () => {
    const { sim, w, ann, bea, cat } = setup();
    for (const p of [ann, bea, cat]) p.pos = add(w.pos, v(60, 0));
    const smithy = sim.placeShack('melee', add(w.pos, v(5, 0)), 0, ann);
    const others = (['teleporter', 'town'] as const).map((kind, i) => sim.placeShack(kind, add(w.pos, v(-5, i * 5)), 0, ann));
    others.push(sim.placeShack('monument', add(w.pos, v(0, 5)), 0, ann, [], { size: 3, pose: 'thinker', material: 'stone', text: '' } as never));
    for (let i = 0; i < 10; i++) sim.lightning(w.pos);
    expect(sim.shacks).toContain(w);
    expect(w.hp).toBe(SHACK_HP);
    for (const s of others) {
      expect(sim.shacks).toContain(s);
      expect(s.hp).toBe(shackHp(s));
    }
    expect(sim.shacks).not.toContain(smithy);
  });

  it('is only for waypoints', () => {
    const { sim, w } = setup();
    for (const kind of ['teleporter', 'town', 'melee'] as const) expect(sim.placeShack(kind, add(w.pos, v(0, 30)), 0).upkeepAt).toBeUndefined();
  });

  it('reaches guests, and orders from them are cleaned', () => {
    const { sim, w, ann, bea } = setup();
    pay(sim, ann, w, 20);
    const old = toWire(makeSnapshot(sim));
    const guest = structuredClone(old);
    pay(sim, bea, w, 30);
    patch(guest, diff(old, toWire(makeSnapshot(sim))));
    expect((guest.shacks as Shack[]).find((s) => s.id === w.id)!.upkeep).toEqual(w.upkeep);
    const clean = (payUpkeep: unknown) => sanitizeInput(emptyInput(), { ...emptyInput(), payUpkeep } as never).payUpkeep;
    expect(clean({ to: 3, amount: 10, more: 1 })).toEqual({ to: 3, amount: 10 });
    for (const amount of [-5, 0, 1.5, NaN, '10']) expect(clean({ to: 3, amount })).toBeUndefined();
  });

  it('is paid by bots with a shop, for their own waypoints, in time', () => {
    const { sim, w, ann } = setup();
    // Its shop looks out on the waypoint.
    sim.placeShack('melee', add(w.pos, v(0, -SQUARE)), 0, ann);
    const keeper = new Keeper({ sim, player: ann } as BotBrain, new Rng(1));
    ann.pos = add(w.pos, v(4, -4));
    let paid = 0;
    for (let t = 0; t < 1200; t += DT) {
      ann.input = emptyInput();
      keeper.look([], 1e9);
      // (Only this work: not the prices of the shop.)
      if (keeper.wants(true, false)) {
        const to = keeper.work(ann.input);
        if (to) ann.pos = { ...to };
      }
      paid += ann.input.payUpkeep?.amount ?? 0;
      sim.step(DT);
    }
    expect(sim.shacks).toContain(w);
    // What it takes, and not much more.
    expect(paid).toBeGreaterThanOrEqual((1200 - UPKEEP_FREE) / UPKEEP_EVERY);
    expect(paid).toBeLessThanOrEqual((1200 - UPKEEP_FREE) / UPKEEP_EVERY + 45);
  });

  it('does not touch the other random numbers of a game', () => {
    const { sim, w, ann } = setup();
    pay(sim, ann, w, 5);
    const pick = sim.upkeepRng.pick.bind(sim.upkeepRng);
    let picks = 0;
    sim.upkeepRng.pick = ((a: never[]) => (picks++, pick(a))) as Rng['pick'];
    run(sim, UPKEEP_FREE + 5);
    expect(picks).toBe(1);
  });
});

describe('the upkeep of shops', () => {
  function shop() {
    const x = setup();
    x.sim.shacks.splice(0);
    const s = x.sim.placeShack('melee', add(x.ann.pos, v(0, 12)), 0, x.ann);
    return { ...x, s };
  }

  it('comes from the pocket of the owner, wherever they are, alive or not, and never goes up', () => {
    const { sim, ann, bea, s } = shop();
    ann.pos = add(s.pos, v(80, 0));
    ann.ghost = true;
    run(sim, 10 * SHOP_UPKEEP_EVERY + 5);
    expect(ann.coins).toBe(1000 - 10 * SHOP_UPKEEP);
    expect(bea.coins).toBe(1000);
    sim.placeShack('boots', add(s.pos, v(0, 12)), 0, ann);
    run(sim, SHOP_UPKEEP_EVERY);
    expect(ann.coins).toBe(1000 - 12 * SHOP_UPKEEP);
  });

  it('that is not paid makes a shop fall apart, after a warning', () => {
    const { sim, ann, s } = shop();
    ann.coins = SHOP_UPKEEP - 1;
    run(sim, SHOP_UPKEEP_EVERY + 2);
    expect(told(sim, 'upkeepLow').map((e) => e.involves)).toEqual([[ann.id]]);
    run(sim, SHOP_GRACE - 4);
    expect(sim.shacks).toContain(s);
    run(sim, 5);
    expect(sim.shacks).not.toContain(s);
    expect(told(sim, 'upkeepOut')).toHaveLength(1);
    // Nothing is taken for a shop that fell.
    expect(ann.coins).toBe(SHOP_UPKEEP - 1);
  });

  it('can still be paid during the warning: then the shop stays', () => {
    const { sim, ann, s } = shop();
    ann.coins = 0;
    run(sim, SHOP_UPKEEP_EVERY + 2);
    ann.coins = 100;
    run(sim, SHOP_GRACE);
    expect(sim.shacks).toContain(s);
    expect(s.fallsAt).toBeUndefined();
    expect(ann.coins).toBe(100 - SHOP_UPKEEP);
  });

  it('is not there for shops of nobody, and nobody pays it once the owner has left', () => {
    const { sim, ann, s } = shop();
    const old = sim.placeShack('boots', add(s.pos, v(0, 12)), 0);
    sim.removePlayer(ann.id);
    run(sim, SHOP_UPKEEP_EVERY + SHOP_GRACE + 2);
    expect(sim.shacks).not.toContain(s);
    expect(sim.shacks).toContain(old);
  });

  it('that ran out costs no protector their stake', () => {
    const { sim, ann, bea, s } = shop();
    sim.makeContract(ann, { kind: 'protect', shack: s.id, pay: 60, minutes: 5, stake: 200, limit: 1 } as never);
    if (!sim.contracts.length) throw new Error(sim.contractProblem(ann, { kind: 'protect', shack: s.id, pay: 60, minutes: 5, stake: 200, limit: 1 } as never) ?? 'no contract');
    bea.pos = add(s.pos, v(3, 0));
    sim.takeContract(bea, sim.contracts[0].id);
    expect(sim.contracts[0].takers).toEqual([bea.id]);
    ann.coins = 0;
    run(sim, SHOP_UPKEEP_EVERY + SHOP_GRACE + 2);
    expect(sim.shacks).not.toContain(s);
    expect(sim.contracts).toHaveLength(0);
    expect(bea.coins).toBeGreaterThanOrEqual(1000);
  });
});
