import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { COINS_PER_SHACK } from '../src/buildings/building';
import {
  add,
  v,
  Vec2,
  wrap,
} from '../src/sim/math';
import {
  emptyInput,
  PACK_RANGE,
  Player,
  Sim,
} from '../src/sim/sim';
import { World } from '../src/sim/world';
import { ZoneId, zoneOf } from '../src/sim/zones';

const DT = 1 / 20;
const skills = { sight: 4, sixthSense: 4, running: 4 };

/** Two towns of two shops each, with an owner for each. */
function setup(zone: ZoneId = 'warzone') {
  const sim = new Sim(new World(5, undefined, zoneOf(zone)), 6, { storms: [] });
  sim.shacks.length = 0;
  const join = (name: string, pos: Vec2) => sim.addPlayer({ name, color: 0, skills, pos });
  const [ann, ben] = [join('Ann', v(-100, -100)), join('Ben', v(100, 100))];
  const shops = [
    sim.placeShack('boots', v(40, 40), 0, ann),
    sim.placeShack('melee', v(50, 40), 0, ann),
    sim.placeShack('boots', v(-40, 40), 0, ben),
    sim.placeShack('melee', v(-50, 40), 0, ben),
  ];
  sim.placeShack('town', v(45, 46), 0, ann, [], undefined, 'East');
  sim.placeShack('town', v(-45, 46), 0, ben, [], undefined, 'West');
  sim.step(DT);
  return { sim, ann, ben, join, shops, east: shops[0].village!, west: shops[2].village! };
}
const shopAt = (sim: Sim, p: Player, pos: Vec2) => {
  p.pos = wrap(add(pos, v(2, 0)));
  p.coins = 1000;
  p.input = { ...emptyInput(), boots: 'runner' };
  sim.step(DT);
  p.input = emptyInput();
};

const wait = (sim: Sim, seconds: number, each = () => {}) => {
  for (let t = 0; t < seconds; t += DT) {
    each();
    sim.step(DT);
  }
};
/** Makes these a pack of devils, as if they had stood at a totem together. */
const pack = (group: string, ...members: Player[]) => {
  for (const p of members) p.quest = { kind: 'devil', until: Infinity, count: 0, group };
};
const wreck = (sim: Sim, s: Sim['shacks'][number], by: Player) => {
  while (sim.shacks.includes(s)) sim.hitShack(s, by, 'sword');
};

describe('villages in Frozen Hell', () => {
  it('have on their side who owns a shop there, and who shops there', () => {
    const { sim, ann, ben, join, shops, east, west } = setup();
    expect([east, west]).toEqual(['East', 'West']);
    expect([ann.village, ben.village]).toEqual([east, west]);
    const cas = join('Cas', v(0, 0));
    expect(cas.village).toBeUndefined();
    shopAt(sim, cas, shops[0].pos);
    expect(cas.boots).toBe('runner');
    expect(cas.village).toBe(east);
    // Buying at the other one changes sides, but not for who has a shop.
    shopAt(sim, cas, shops[2].pos);
    expect(cas.village).toBe(west);
    shopAt(sim, ann, shops[2].pos);
    expect(ann.village).toBe(east);
  });

  it('are no reason to kill by themselves', () => {
    const { sim, ann, ben } = setup();
    ann.coins = ben.coins = 1000;
    expect(sim.killPays(ann, ben)).toBe(false);
    sim.kill(ben, ann, 'sword', 'sword');
    expect([ann.coins, ben.coins]).toEqual([1000, 1000]);
    expect(ben.revengeOn).toBe(ann.id);
  });

  it('have nobody anymore when no shop of it stands', () => {
    const { sim, ann, ben, west } = setup();
    sim.shacks.splice(0, 2);
    wait(sim, 1.2);
    expect([ann.village, ben.village]).toEqual([undefined, west]);
  });

  it('have people of their own only there', () => {
    for (const zone of ['start', 'average'] as const) {
      const { ann, ben } = setup(zone);
      expect([ann.village, ben.village]).toEqual([undefined, undefined]);
    }
  });
});

describe('a pack of devils', () => {
  it('is whoever stands at the devil totem, the moment one of them uses it', () => {
    const { sim, ann, ben, join } = setup();
    const [cas, dee] = [join('Cas', v(0, 0)), join('Dee', v(0, 0))];
    const t = sim.totems.find((x) => x.kind === 'devil')!;
    const at = { ...t.pos };
    ann.pos = wrap(add(at, v(1.5, 0)));
    ben.pos = wrap(add(at, v(0, PACK_RANGE - 0.5)));
    cas.pos = wrap(add(at, v(0, -PACK_RANGE - 1)));
    dee.pos = wrap(add(at, v(-2, 0)));
    dee.quest = { kind: 'angel', until: Infinity, count: 0 };
    // Nothing happens as long as they wait for each other.
    wait(sim, 5);
    expect(sim.packWaiting(t)).toEqual([ann, ben]);
    expect([ann.quest, ben.quest]).toEqual([null, null]);
    ann.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect([ann, ben, cas, dee].map((p) => p.quest?.kind)).toEqual(['devil', 'devil', undefined, 'angel']);
    // From different villages, and yet together.
    expect(sim.packOf(ann)).toEqual([ann, ben]);
    expect(t.readyAt).toBeGreaterThan(sim.time);
  });

  it('can be one devil, and waiting ones are seen from further', () => {
    const { sim, ann, ben } = setup('average');
    const t = sim.totems.find((x) => x.kind === 'devil')!;
    ben.pos = wrap(add(t.pos, v(0, 70)));
    expect(sim.canSeeTotem(ben, t)).toBe(false);
    ann.pos = wrap(add(t.pos, v(1.5, 0)));
    expect(sim.canSeeTotem(ben, t)).toBe(true);
    ann.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.packOf(ann)).toEqual([ann]);
    expect(ben.quest).toBeNull();
  });

  it('takes coins from anyone but each other', () => {
    const { sim, ann, ben, join } = setup();
    const [cas, dee] = [join('Cas', v(0, 0)), join('Dee', v(0, 0))];
    for (const p of [ann, ben, cas, dee]) p.coins = 1000;
    pack('a', ann, ben);
    pack('b', cas);
    expect([sim.killPays(ann, ben), sim.killPays(ann, cas), sim.killPays(ann, dee)]).toEqual([false, true, true]);
    sim.kill(ben, ann, 'sword', 'sword');
    expect([ann.coins, ben.coins, ann.quest!.count]).toEqual([1000, 1000, 0]);
    sim.kill(cas, ann, 'sword', 'sword');
    expect(ann.coins).toBeGreaterThan(1000);
    expect(ann.coins + cas.coins).toBe(2000);
    // The one of its own pack may take revenge, the victim of the quest may not.
    expect([ben.revengeOn, cas.revengeOn]).toEqual([ann.id, null]);
  });

  it('divides what a building pays, and gets nothing for one of its own', () => {
    const { sim, ann, ben, join, shops } = setup();
    const cas = join('Cas', v(0, 0));
    pack('a', ann, cas);
    for (const p of [ann, ben, cas]) p.coins = 0;
    wreck(sim, shops[2], ann);
    expect([ann.coins, cas.coins, ben.coins]).toEqual([COINS_PER_SHACK / 2, COINS_PER_SHACK / 2, 0]);
    wreck(sim, shops[0], cas);
    expect([ann.coins, cas.coins]).toEqual([COINS_PER_SHACK / 2, COINS_PER_SHACK / 2]);
  });

  /** Bots of the east with a sword, around a devil totem beside their village. No other totems, and nobody is home in the west. */
  function raiders() {
    const all = setup();
    const { sim, shops, east } = all;
    // (For the upkeep of their shops.)
    all.ann.coins = all.ben.coins = 1000;
    const ai = new AIDirector(sim, 6);
    const t = sim.totems.find((x) => x.kind === 'devil')!;
    sim.totems.splice(0, sim.totems.length, t);
    t.pos = sim.world.findLand(sim.rng, shops[0].pos, 12, 20);
    const bots = Array.from({ length: 6 }, (_, i) => {
      const p = sim.addPlayer({ name: `e${i}`, color: 0, skills, pos: sim.world.findLand(sim.rng, t.pos, 3, 12) });
      p.village = east;
      p.carried = p.item = 'sword';
      p.coins = 90;
      ai.add(p, { aggression: 0.95, teamwork: 0.95 });
      return p;
    });
    bots[0].pos = wrap(add(t.pos, v(1.5, 0)));
    return { ...all, ai, bots };
  }

  it('of bots gathers, walks to another village together and brings its shops down, but spares its own', () => {
    const { sim, ai, shops } = raiders();
    let most = 0;
    wait(sim, 150, () => {
      ai.update(DT);
      most = Math.max(most, ...sim.players.map((p) => sim.packOf(p).length));
    });
    expect(most).toBeGreaterThan(2);
    expect(ai.packs.stats.arrived).toBeGreaterThan(0);
    expect(sim.shacks.includes(shops[2]) && sim.shacks.includes(shops[3])).toBe(false);
    expect(sim.shacks.includes(shops[0]) && sim.shacks.includes(shops[1])).toBe(true);
  }, 60_000);

  it('of bots goes for a shop by itself when there is no other village', () => {
    const { sim, ai, shops } = raiders();
    sim.shacks.splice(sim.shacks.indexOf(shops[3]), 1);
    wait(sim, 150, () => ai.update(DT));
    expect(sim.shacks.includes(shops[2])).toBe(false);
    expect(sim.shacks.includes(shops[0]) && sim.shacks.includes(shops[1])).toBe(true);
  }, 60_000);

  it('of bots does not freeze in a melee: whoever has a friend in the way walks around the enemy', () => {
    const { sim } = setup();
    const ai = new AIDirector(sim, 6);
    const at = sim.world.findLand(sim.rng, v(0, 0), 0, 30);
    // A tight ring, friends and enemies in turns: everyone has a friend behind whoever they could hit.
    const groups = ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b'];
    const fighters = groups.map((group, i) => {
      const p = sim.addPlayer({ name: `p${i}`, color: 0, skills, pos: wrap(add(at, v(Math.sin((i * Math.PI) / 4), Math.cos((i * Math.PI) / 4)))) });
      pack(group, p);
      p.carried = p.item = 'sword';
      p.coins = 90; // (Not enough for boots: nobody goes shopping.)
      ai.add(p, { aggression: 1, teamwork: 0.2 });
      return p;
    });
    const left = () => ['a', 'b'].map((g) => fighters.filter((p, i) => groups[i] === g && !p.ghost).length);
    for (let t = 0; t < 25 && Math.min(...left()) > 1; t += DT) {
      ai.update(DT);
      sim.step(DT);
    }
    expect(Math.min(...left())).toBeLessThan(2);
  });
});
