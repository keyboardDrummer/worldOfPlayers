import { describe, expect, it } from 'vitest';
import { makeSnapshot } from '../src/net';
import { AIDirector } from '../src/sim/ai';
import { add, dist, v } from '../src/sim/math';
import { populate } from '../src/sim/roster';
import {
  ARROW_SPEED,
  BOW_DRAW,
  PRESTIGE_PER_DEVIL,
  Player,
  SWORD_RANGE,
  SWORD_WINDUP,
  Sim,
  Totem,
  emptyInput,
} from '../src/sim/sim';
import { WALK_SPEED } from '../src/sim/skills';
import { BASH_DELAY, DROPPED_SECONDS, WEAPON_SHACK_RANGE, weaponSpec } from '../src/sim/weapons';
import { World } from '../src/sim/world';

const world = new World(7);
const build = { sight: 4, sixthSense: 4, running: 4 };
const DT = 1 / 30;
/** Level, open ground with nothing in the way for a while toward +z. */
const OPEN = (() => {
  const sim = new Sim(world, 5);
  for (;;) {
    const c = sim.findTotemSpot(world.spawnPoint);
    let ok = true;
    for (let z = -2; z <= 25; z += 0.5) {
      const q = v(c.x, c.z + z);
      if (world.blocked(q) || world.obstaclesNear(q, 1.2).length || Math.abs(world.groundAt(q) - world.groundAt(c)) > 0.6) ok = false;
    }
    if (ok) return c;
  }
})();

function setup() {
  const sim = new Sim(world, 5);
  const a = sim.addPlayer({ name: 'Ann', color: 0, skills: build, isHuman: true });
  const b = sim.addPlayer({ name: 'Bea', color: 0, skills: build, isHuman: true, pos: add(a.pos, v(0, 100)) });
  a.carried = a.item = 'sword'; // as if bought at a weapon shack
  b.carried = b.item = 'bow';
  return { sim, a, b };
}

function press(sim: Sim, p: Player, input: Partial<Player['input']>) {
  p.input = { ...emptyInput(), ...input };
  sim.step(DT);
  p.input = emptyInput();
}

function wait(sim: Sim, seconds: number) {
  for (let t = 0; t < seconds; t += DT) sim.step(DT);
}

/** Puts p at a weapon shack, with coins to spend. */
function atShack(sim: Sim, p: Player, coins = 500) {
  p.pos = add(sim.shacks[0].pos, v(0, WEAPON_SHACK_RANGE - 1));
  p.coins = coins;
}

/** Puts a this far in front of b, facing b. */
function face(a: Player, b: Player, d: number) {
  a.pos = { ...OPEN };
  b.pos = add(a.pos, v(0, d));
  a.facing = 0; // toward +z, at b
  b.facing = Math.PI; // toward a
  a.readyAt = 0;
  b.safeUntil = 0;
}

function totemBy(sim: Sim, p: Player, kind: Totem['kind']): Totem {
  const t = sim.totems.find((x) => x.kind === kind)!;
  t.pos = add(p.pos, v(1.5, 0));
  t.readyAt = 0;
  return t;
}

describe('weapon shacks', () => {
  it('are the only way to a weapon: nobody starts with one', () => {
    const sim = new Sim(world, 5);
    const p = sim.addPlayer({ name: 'Ann', color: 0, skills: build, isHuman: true });
    const bot = sim.addPlayer({ name: 'Bot', color: 0, skills: build });
    for (const q of [p, bot]) {
      expect(q.carried).toBeNull();
      expect(q.item).toBeNull();
    }
    atShack(sim, p, weaponSpec('sword')!.price);
    press(sim, p, { arm: 'sword' });
    expect(p.item).toBe('sword');
    expect(p.coins).toBe(0);
  });

  it('stand on the map for the living only', () => {
    const { sim, a } = setup();
    expect(sim.shacks.length).toBe(3);
    for (const s of sim.shacks) for (const o of sim.shacks) if (s !== o) expect(dist(s.pos, o.pos)).toBeGreaterThan(20);
    atShack(sim, a);
    expect(sim.shackAt(a)).toBeDefined();
    a.ghost = true;
    expect(sim.shackAt(a)).toBeUndefined();
    // Guests get them with the game state.
    expect(makeSnapshot(sim).shacks).toEqual(sim.shacks);
  });

  it('sell a weapon that takes the place of what you carry, until you die', () => {
    const { sim, a, b } = setup();
    atShack(sim, a, 100);
    press(sim, a, { arm: 'spear' });
    expect(a.item).toBe('spear');
    expect(a.carried).toBe('spear');
    expect(a.coins).toBe(100 - weaponSpec('spear')!.price);
    // One at a time: the next replaces it. Without the coins, nothing happens.
    press(sim, a, { arm: 'axe' });
    expect(a.item).toBe('spear');
    a.coins = 500;
    press(sim, a, { arm: 'axe' });
    expect(a.item).toBe('axe');
    // Dying takes it: you come back with nothing.
    b.pos = add(a.pos, v(0, 1.5));
    b.carried = b.item = 'sword';
    face(b, a, 1.5);
    press(sim, b, { use: true, aim: b.facing });
    wait(sim, SWORD_WINDUP + 0.1);
    expect(a.ghost).toBe(true);
    totemBy(sim, a, 'revive');
    press(sim, a, { interact: true });
    expect(a.ghost).toBe(false);
    expect(a.item).toBeNull();
    expect(a.carried).toBeNull();
  });

  it('cannot be used away from a shack', () => {
    const { sim, a } = setup();
    a.coins = 500;
    a.pos = add(sim.shacks[0].pos, v(0, 30));
    press(sim, a, { arm: 'spear' });
    expect(a.item).toBe('sword');
    expect(a.coins).toBe(500);
  });
});

describe('bought weapons', () => {
  it('a spear reaches further than a sword', () => {
    const { sim, a, b } = setup();
    a.carried = a.item = 'spear';
    face(a, b, SWORD_RANGE + 0.8);
    press(sim, a, { use: true, aim: 0 });
    wait(sim, weaponSpec('spear')!.strike!.windup + 0.1);
    expect(b.ghost).toBe(true);
  });

  it('a spear cannot hit someone inside its point', () => {
    const { sim, a, b } = setup();
    a.carried = a.item = 'spear';
    // So close that even after the lunge they are inside the point.
    face(a, b, 1.0);
    a.vel = v(0, 0);
    press(sim, a, { use: true, aim: 0 });
    wait(sim, weaponSpec('spear')!.strike!.windup + 0.1);
    expect(b.ghost).toBe(false);
  });

  it('a sword strikes before a spear, and the crossbow draws slower than either swings', () => {
    expect(SWORD_WINDUP).toBeLessThan(weaponSpec('spear')!.strike!.windup);
    expect(weaponSpec('crossbow')!.shot!.draw).toBeGreaterThan(weaponSpec('spear')!.strike!.windup);
  });

  it('a crossbow draws quicker than a bow, and its bolt flies faster than an arrow', () => {
    const { sim, a, b } = setup();
    a.carried = a.item = 'crossbow';
    face(a, b, 20);
    press(sim, a, { use: true, aim: 0, aimDist: 20 });
    const shot = weaponSpec('crossbow')!.shot!;
    for (let t = 0; t < shot.draw + 0.05; t += DT) press(sim, a, { aim: 0, aimDist: 20 });
    expect(sim.arrows.length).toBe(1);
    expect(sim.arrows[0].speed).toBe(shot.speed);
    expect(shot.speed).toBeGreaterThan(ARROW_SPEED);
    expect(shot.draw).toBeLessThan(BOW_DRAW);
    wait(sim, 20 / shot.speed + 0.2);
    expect(b.ghost).toBe(true);
  });
});

describe('the shield', () => {
  it('blocks a blade from the front, but not from behind', () => {
    const { sim, a, b } = setup();
    b.carried = b.item = 'shield';
    // Out of the shield's push, in reach of the sword.
    face(a, b, 2.1);
    press(sim, b, { use: true, hold: true, aim: Math.PI });
    press(sim, a, { use: true, aim: 0 });
    for (let t = 0; t < SWORD_WINDUP + 0.1; t += DT) press(sim, b, { hold: true, aim: Math.PI });
    expect(b.ghost).toBe(false);
    // (The sword's lunge took Ann into the shield's push: it knocked her sword away.)
    expect(a.item).toBeNull();
    // Turned away, the shield does not help.
    wait(sim, 1.5);
    a.carried = a.item = 'sword';
    a.combo = null;
    face(a, b, 2.1);
    b.facing = 0;
    press(sim, b, { use: true, hold: true, aim: 0 });
    press(sim, a, { use: true, aim: 0 });
    for (let t = 0; t < SWORD_WINDUP + 0.1; t += DT) press(sim, b, { hold: true, aim: 0 });
    expect(b.ghost).toBe(true);
  });

  it('blocks an arrow from the front', () => {
    const { sim, a, b } = setup();
    a.carried = a.item = 'bow';
    b.carried = b.item = 'shield';
    face(a, b, 15);
    press(sim, b, { use: true, hold: true, aim: Math.PI });
    press(sim, a, { use: true, aim: 0, aimDist: 15 });
    for (let t = 0; t < BOW_DRAW + 15 / ARROW_SPEED + 0.3; t += DT) {
      a.input = { ...emptyInput(), aim: 0, aimDist: 15 };
      press(sim, b, { hold: true, aim: Math.PI });
    }
    expect(b.ghost).toBe(false);
    expect(sim.events.some((e) => e.type === 'block')).toBe(true);
  });

  it('stays up while held, and slows you down', () => {
    const { sim, a } = setup();
    a.carried = a.item = 'shield';
    press(sim, a, { use: true, hold: true });
    for (let t = 0; t < 2; t += DT) press(sim, a, { hold: true, move: v(0, 1) });
    expect(sim.isBlocking(a)).toBe(true);
    const slow = Math.hypot(a.vel.x, a.vel.z);
    expect(slow).toBeLessThan(WALK_SPEED * 0.6);
    // Let go: it comes down.
    wait(sim, 0.4);
    expect(sim.isBlocking(a)).toBe(false);
  });

  it('pushed into someone, takes their weapon until they buy another or die', () => {
    const { sim, a, b } = setup();
    a.carried = a.item = 'shield';
    face(a, b, 1.2);
    press(sim, a, { use: true, hold: true, aim: 0 });
    // Not at once: it has to be up for a moment first.
    expect(b.item).toBe('bow');
    for (let t = 0; t < BASH_DELAY + 0.05; t += DT) press(sim, a, { hold: true, aim: 0 });
    expect(b.item).toBeNull();
    expect(b.carried).toBeNull();
    expect(a.stats.disarms).toBe(1);
    // Not a devil: no good deed, so no celebration.
    expect(sim.events.find((e) => e.type === 'disarm')?.kind).toBe('info');
    // Unarmed, F does nothing.
    press(sim, b, { use: true, aim: Math.PI });
    expect(b.action).toBeNull();
    // A shack sells another.
    atShack(sim, b, 50);
    press(sim, b, { arm: 'bow' });
    expect(b.item).toBe('bow');
  });

  it('pays an angel for disarming a devil', () => {
    const { sim, a, b } = setup();
    a.carried = a.item = 'shield';
    totemBy(sim, a, 'angel');
    press(sim, a, { interact: true });
    totemBy(sim, b, 'devil');
    press(sim, b, { interact: true });
    expect(a.quest?.kind).toBe('angel');
    expect(b.quest?.kind).toBe('devil');
    const before = a.prestige;
    face(a, b, 1.2);
    a.readyAt = 0;
    press(sim, a, { use: true, hold: true, aim: 0 });
    for (let t = 0; t < BASH_DELAY + 0.05; t += DT) press(sim, a, { hold: true, aim: 0 });
    expect(b.item).toBeNull();
    expect(a.prestige).toBe(before + PRESTIGE_PER_DEVIL);
    expect(a.quest?.count).toBe(1);
    // A good deed: the disarmer celebrates.
    expect(sim.events.find((e) => e.type === 'disarm')?.kind).toBe('good');
  });

  it('gives the empty-handed a weapon at a devil totem and a shield at an angel totem', () => {
    const { sim, a, b } = setup();
    a.carried = a.item = null;
    b.carried = b.item = null;
    totemBy(sim, a, 'devil');
    press(sim, a, { interact: true });
    expect(a.quest?.kind).toBe('devil');
    expect(a.item).not.toBeNull();
    expect(a.item).not.toBe('shield');
    expect(a.carried).toBe(a.item);
    totemBy(sim, b, 'angel');
    press(sim, b, { interact: true });
    expect(b.quest?.kind).toBe('angel');
    expect(b.item).toBe('shield');
    // Someone armed keeps what they hold.
    const { sim: sim2, a: c } = setup();
    totemBy(sim2, c, 'angel');
    press(sim2, c, { interact: true });
    expect(c.item).toBe('sword');
  });

  it('gives a weapon (not a shield) to a ghost who swears revenge', () => {
    const { sim, a, b } = setup();
    face(a, b, 1.5);
    press(sim, a, { use: true, aim: a.facing });
    wait(sim, SWORD_WINDUP + 0.1);
    expect(b.ghost).toBe(true);
    expect(b.revengeOn).toBe(a.id);
    totemBy(sim, b, 'judge');
    press(sim, b, { interact: true });
    expect(b.ghost).toBe(false);
    expect(b.quest?.kind).toBe('revenge');
    expect(b.item).not.toBeNull();
    expect(b.item).not.toBe('shield');
  });
});

describe('dropped weapons', () => {
  /** Ann cuts Bea down; returns Bea's weapon on the ground, if it survived. */
  function fell(survival: number) {
    const s = setup();
    s.sim.weaponSurvival = survival;
    face(s.a, s.b, 1.5);
    press(s.sim, s.a, { use: true, aim: 0 });
    wait(s.sim, 1.5);
    expect(s.b.ghost).toBe(true);
    return s;
  }

  it('survive a death half the time', () => {
    const sim = new Sim(world, 5);
    const p = sim.addPlayer({ name: 'Ann', color: 0, skills: build });
    const n = 2000;
    for (let i = 0; i < n; i++) {
      p.ghost = false;
      p.carried = p.item = 'spear';
      sim['kill'](p, undefined, 'sword');
    }
    expect(sim.dropped.length / n).toBeGreaterThan(0.45);
    expect(sim.dropped.length / n).toBeLessThan(0.55);
  });

  it('lie where their carrier fell, or break', () => {
    expect(fell(0).sim.dropped).toEqual([]);
    const { sim, b } = fell(1);
    expect(sim.dropped.map((d) => d.weapon)).toEqual(['bow']);
    expect(dist(sim.dropped[0].pos, b.pos)).toBeLessThan(1);
    expect(b.carried).toBeNull();
    expect(makeSnapshot(sim).dropped).toEqual(sim.dropped);
    // A ghost cannot take it back.
    press(sim, b, { interact: true });
    expect(sim.dropped.length).toBe(1);
    wait(sim, DROPPED_SECONDS);
    expect(sim.dropped).toEqual([]);
  });

  it('are picked up with E, swapping once per press', () => {
    const { sim, a } = fell(1);
    a.pos = { ...sim.dropped[0].pos };
    for (let i = 0; i < 10; i++) press(sim, a, { interact: true });
    expect(a.carried).toBe('bow');
    expect(a.item).toBe('bow');
    expect(sim.dropped.map((d) => d.weapon)).toEqual(['sword']);
    wait(sim, 0.1);
    press(sim, a, { interact: true });
    expect(a.item).toBe('sword');
    a.carried = a.item = null;
    wait(sim, 0.1);
    press(sim, a, { interact: true });
    expect(a.item).toBe('bow');
    expect(sim.dropped).toEqual([]);
  });

  it('never include a sword lent for a duel', () => {
    const { sim, a } = setup();
    sim.weaponSurvival = 1;
    a.carried = null;
    a.item = 'sword';
    sim['kill'](a, undefined, 'sword');
    expect(sim.dropped).toEqual([]);
  });

  it('are picked up by unarmed bots', () => {
    const sim = new Sim(world, 5);
    const ai = new AIDirector(sim, 11);
    populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 1 });
    const bot = sim.players.find((p) => !p.isHuman)!;
    bot.pos = { ...OPEN };
    sim.dropped.push({ id: 1, weapon: 'spear', pos: add(OPEN, v(0, 12)), until: 60 });
    for (let t = 0; t < 15 && !bot.carried; t += DT) {
      ai.update(DT);
      sim.step(DT);
    }
    expect(bot.carried).toBe('spear');
  });
});

describe('bots and weapon shacks', () => {
  it('bots buy weapons, and a disarmed bot goes to re-arm', () => {
    const sim = new Sim(new World(7), 5);
    const ai = new AIDirector(sim, 11);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 10 });
    for (const p of sim.players) p.coins = 400;
    const bot = sim.players.find((p) => !p.isHuman)!;
    bot.carried = bot.item = null;
    let rearmed = false;
    // (Counted as they happen: the event log keeps only the latest events.)
    const bought = new Set<number>();
    const log = sim.log.bind(sim);
    sim.log = (type, text, kind, involves, ...rest) => {
      if (type === 'arm') bought.add(involves[0]);
      log(type, text, kind, involves, ...rest);
    };
    for (let t = 0; t < 600; t += DT) {
      ai.update(DT);
      human.pos = v(150, 150);
      sim.step(DT);
      if (!bot.ghost && bot.carried) rearmed = true;
    }
    expect(rearmed).toBe(true);
    expect(bought.size).toBeGreaterThan(2);
  });
});
