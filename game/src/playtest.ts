import { MONUMENT_MAX, monumentCost } from './sim/monuments';
/**
 * Playtests: small, made-up situations to try one thing out, started from a tucked-away part of
 * the start menu. They run as a private game on this browser only.
 */
import { CROWN_ROOM } from './sim/crown';
import {
  add,
  along,
  dist,
  fromHeading,
  heading,
  len,
  norm,
  Rng,
  scale,
  sub,
  Vec2,
  wrap,
} from './sim/math';
import { SQUARE } from './sim/keepers';
import {
  BLOOM_RADIUS,
  bloomPos,
  emptyInput,
  Player,
  Sim,
} from './sim/sim';
import { botProfiles } from './sim/roster';
import {
  isShop,
  SHACK_COST,
  SHACKS,
  SHOP_UPKEEP,
  SHOP_UPKEEP_EVERY,
  TELEPORTER_COST,
} from './sim/shacks';
import { Skills } from './sim/skills';
import { HULL_UP, ZEPPELIN_PRICE } from './sim/zeppelin';
import { AIDirector, BOT_TYPES } from './sim/ai';
import { Weapon } from './sim/weapons';

export interface Playtest {
  id: string;
  label: string;
  help: string;
}

export const PLAYTESTS: Playtest[] = [
  {
    id: 'fight',
    label: 'Fighting',
    help: 'You have a crossbow, and devils come for you: one with a sword, one with a spear, one with a sword and shield. Watch your back: the first two sneak up on you. A smithy close by sells you a sword and shield of your own: left click swings, holding the right button raises the shield.',
  },
  {
    id: 'crouch',
    label: 'Crouching',
    help: 'A small patch with bushes and trees, where the bots sneak: creeping about, lying still, hiding in bushes. Now and then one stands up for a few seconds.',
  },
  {
    id: 'crown',
    label: 'Hidden crown',
    help: 'A crown lies some way ahead of you, and seven AI players come for it from all around. You are the closest. Take it (E) and hide (C) while they look for you, or find whoever has it.',
  },
  {
    id: 'herding',
    label: 'Herding deer',
    help: 'A herd of deer close by, and four cooperative AI players who come to surround it. Take a side of the circle, close in with them, and shoot a cornered deer from close by. Or sneak up on one while the herd has its backs to you, and keep still when one looks your way. You and two of them have a bow: mind who stands behind the deer.',
  },
  {
    id: 'crowded',
    label: 'Crowded bloom',
    help: 'You stand just outside a bloom where six aggressive AI players pick flowers: it is full. Walk in, and they tell you that it is too crowded. Stay, and the lone wolves shoot their slingshot at you. One of them carries an axe: it comes to kill you.',
  },
  {
    id: 'bike',
    label: 'Bike',
    help: 'A bike next to you (X gets on and off), and an archer who hops on the back when you stop near them and shoots at the others. A new bike comes when the old one falls apart.',
  },
  {
    id: 'monument',
    label: 'Monuments',
    help: 'Coins enough for the biggest monument (Z, then 8), and one of each material built by others, to read, donate to (E) or hack at with your axe.',
  },
  {
    id: 'zeppelin',
    label: 'Zeppelin',
    help: 'Your own zeppelin overhead (X climbs the ladder), and a vehicle shop with the coins for another. Three friends with bows climb aboard after you and shoot at the crowd below, where two archers shoot back at the zeppelin.',
  },
  {
    id: 'shacks',
    label: 'Building and wrecking shacks',
    help: 'Plenty of coins to build shacks with (Z), one of each kind built by someone else to shop at or wreck, and a devil totem close by.',
  },
  {
    id: 'village',
    label: 'Villages and prices',
    help: 'You run a village of three shops; a rival has the same three across the field, a little cheaper. Twenty bots play around you and shop where price and walk suit them best. Open your shops (E) to change your prices, found a town in the middle (Z, 9), build what is missing (Z), and watch both villages on the map (Tab).',
  },
  {
    id: 'war',
    label: 'Packs of devils',
    help: 'You and ten bots belong to your village, ten others to the one across the field. A devil totem stands close to each. Wait at yours for others: when anyone presses E, all in the ring are a pack at once. Then raid the other village together. Killing without a pack pays nothing, and your victim may take revenge.',
  },
  {
    id: 'roads',
    label: 'Roads and teleporters',
    help: 'A bridge over the river, a road that starts near it, two linked teleporters, and plenty of coins. Build waypoints (Z, 6): the digits turn the road to each waypoint around on and off, turning one shapes the curve. Try to get a road over the bridge. Press E on a waypoint to pay for its upkeep; the ones there have some of their owner in them, but one runs out soon. Hold E on a teleporter to go to the other one, or build two of your own (Z, 7).',
  },
  {
    id: 'contracts',
    label: 'Contracts',
    help: 'A shop of your own, one of a bot that asks for protection, armed bots who take contracts that pay well, and a devil who comes back every minute. J makes and takes contracts: have your shop protected, protect the other one, or put a reward on someone.',
  },
  {
    id: 'pickpocket',
    label: 'Pickpocketing',
    help: 'Bots with full pockets stroll about and stop now and then. Sneak up behind one (C) and hold E. A cobbler close by sells quiet boots, to keep up with the ones that walk.',
  },
  {
    id: 'storm',
    label: 'Storm kites',
    help: 'A big storm comes for your village behind you, and a light one from the side. Close to a storm, press Y to fly your kite. The light one follows you alone. The big one takes four kites on one side: bots who like to help come and fly theirs with you. Walk on ahead of the storm, around the village. Watch for the glowing circles where lightning lands.',
  },
];

export interface PlaytestOptions {
  humanName: string;
  humanSkills: Skills;
  humanTag: string | null;
}

/** A running playtest: the human player, and what drives the bots each step. */
export interface PlaytestRun {
  me: Player;
  /** Which way to look at first (radians), if not at the nearest game. */
  look?: number;
  step(dt: number): void;
}

export function startPlaytest(id: string, sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const run = setUp(id, sim, opts);
  // Whoever has a shop here can pay its upkeep for an hour.
  for (const s of sim.shacks) {
    const owner = isShop(s.kind) ? sim.player(s.owner) : undefined;
    if (owner) owner.coins = Math.max(owner.coins, (SHOP_UPKEEP * 3600) / SHOP_UPKEEP_EVERY);
  }
  return run;
}

function setUp(id: string, sim: Sim, opts: PlaytestOptions): PlaytestRun {
  switch (id) {
    case 'fight':
      return fightTest(sim, opts);
    case 'crown':
      return crownTest(sim, opts);
    case 'herding':
      return herdingTest(sim, opts);
    case 'crowded':
      return crowdedTest(sim, opts);
    case 'zeppelin':
      return zeppelinTest(sim, opts);
    case 'bike':
      return bikeTest(sim, opts);
    case 'monument':
      return monumentTest(sim, opts);
    case 'village':
      return villageTest(sim, opts);
    case 'war':
      return warTest(sim, opts);
    case 'shacks':
      return shackTest(sim, opts);
    case 'roads':
      return roadTest(sim, opts);
    case 'contracts':
      return offersTest(sim, opts);
    case 'pickpocket':
      return pickpocketTest(sim, opts);
    case 'storm':
      return stormTest(sim, opts);
    case 'crouch':
    default:
      return crouchTest(sim, opts);
  }
}

// ---- fighting --------------------------------------------------------------------

/** Someone killed in the fighting playtest is back after this long (seconds). */
const FIGHT_BACK = 5;

/** You with a crossbow, and three devils with blades who are after you alone. Everyone comes back to life by themselves. */
function fightTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const at = sim.findTotemSpot();
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: at, tag: opts.humanTag ?? undefined });
  me.carried = me.item = 'crossbow';
  const arms: Weapon[] = ['sword', 'spear', 'swordShield'];
  const bots = botProfiles(arms.length).map((b, i) => {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, at, 40, 55) });
    ai.add(p, { ...b.personality, ...BOT_TYPES['lone wolf'] });
    return { p, arm: arms[i] };
  });
  const spot = w.findLand(rng, at, 7, 12);
  sim.placeShack('melee', spot, heading(sub(at, spot)), me);
  const diedAt = new Map<number, number>();
  const back = (p: Player): boolean => {
    if (!p.ghost) return false;
    if (!diedAt.has(p.id)) diedAt.set(p.id, sim.time);
    if (sim.time - diedAt.get(p.id)! < FIGHT_BACK) return false;
    diedAt.delete(p.id);
    p.ghost = false;
    p.revengeOn = null;
    p.safeUntil = sim.time + 2;
    return true;
  };
  return {
    me,
    look: heading(sub(spot, at)),
    step(dt) {
      me.coins = Math.max(me.coins, 300);
      if (back(me)) me.carried = me.item = 'crossbow';
      for (const { p, arm } of bots) {
        if (back(p)) p.pos = w.findLand(rng, me.pos, 40, 55);
        if (p.ghost) continue;
        if (p.carried !== arm) p.carried = p.item = arm;
        // Always a devil, and always on your trail.
        if (p.quest?.kind !== 'devil') p.quest = { kind: 'devil', until: sim.time + 1e6, count: 0 };
        const brain = ai.brainFor(p.id)!;
        if (!me.ghost && !brain.sightings.has(me.id)) brain.sightings.set(me.id, { pos: { ...me.pos }, vel: { x: 0, z: 0 }, t: sim.time });
      }
      ai.update(dt);
    },
  };
}

// ---- the hidden crown -------------------------------------------------------------

function crownTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  // Only this one: otherwise some of the others go and play with another crown.
  sim.crowns.splice(1);
  // (A map without room for a crown: then around the start.)
  const { center, radius } = { center: sim.crowns[0]?.known.pos ?? w.spawnPoint, radius: CROWN_ROOM };
  // Nobody starts near it: you a short walk away, the others further off, each from their own side.
  const start = rng.range(0, Math.PI * 2);
  const around = (k: number, d: number) => w.findLand(rng, add(center, scale(fromHeading(start + (k / 8) * Math.PI * 2), d)), 0, 5);
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: around(0, radius + 4), tag: opts.humanTag ?? undefined });
  for (const [k, b] of botProfiles(7).entries()) {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: around(k + 1, radius + 34) });
    ai.add(p, b.personality).only = 'crown';
  }
  return { me, look: heading(sub(center, me.pos)), step: (dt) => ai.update(dt) };
}

// ---- herding --------------------------------------------------------------------

/** A herd some way off, and a team of cooperative bots around you. */
function herdingTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const at = sim.findTotemSpot();
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: at, tag: opts.humanTag ?? undefined });
  me.item = me.carried = 'bow';
  for (const [i, b] of botProfiles(4).entries()) {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, at, 4, 10) });
    if (i < 2) p.item = p.carried = 'bow';
    ai.add(p, { ...b.personality, ...BOT_TYPES.socialite });
  }
  sim.addHerd(1, w.findLand(rng, at, 25, 32));
  return { me, step: (dt) => ai.update(dt) };
}

// ---- a crowded bloom --------------------------------------------------------------

/** A bloom full of pack hunters and lone wolves, and you at its edge. */
function crowdedTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const at = sim.blooms[0] ? bloomPos(sim.blooms[0], sim.time) : w.spawnPoint;
  const pos = w.findLand(rng, at, BLOOM_RADIUS + 4, BLOOM_RADIUS + 10);
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos, tag: opts.humanTag ?? undefined });
  const look = heading(sub(at, pos));
  botProfiles(6).forEach((b, i) => {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, at, 2, BLOOM_RADIUS * 0.6) });
    if (i === 5) p.item = p.carried = 'axe';
    ai.add(p, { ...b.personality, ...BOT_TYPES[i % 2 ? 'lone wolf' : 'pack hunter'] }).only = 'hunt';
  });
  return { me, look, step: (dt) => ai.update(dt) };
}

// ---- shacks -----------------------------------------------------------------------

/** Someone else's shacks in front of you, means to build your own, and a devil totem that never runs out. */
function shackTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const at = sim.findTotemSpot();
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: at, tag: opts.humanTag ?? undefined });
  me.coins = SHACK_COST * 10;
  me.carried = me.item = 'axe';
  const b = botProfiles(1)[0];
  const other = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, at, 20, 30) });
  SHACKS.filter(({ id }) => isShop(id)).forEach(({ id }, i) => {
    let spot = add(at, scale(fromHeading(i * 2.1), 12));
    for (let k = 0; k < 60 && (w.blocked(spot) || w.obstaclesNear(spot, 1.5).length || sim.shackNear(spot, 8)); k++) spot = w.findLand(rng, at, 9, 22);
    sim.placeShack(id, spot, heading(sub(at, spot)), other);
  });
  const devil = sim.totems.find((t) => t.kind === 'devil');
  const home = w.findLand(rng, at, 4, 7);
  return {
    me,
    step() {
      // The devil totem stays close.
      if (devil && (devil.readyAt > sim.time || dist(devil.pos, home) > 1)) {
        devil.pos = { ...home };
        devil.readyAt = 0;
      }
    },
  };
}

// ---- villages ---------------------------------------------------------------------

/** A village of yours and one of a rival, with bots around who shop. */
function villageTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  // (Nobody else's shops yet, and the neutral ones go as soon as a player has one.)
  const kinds = ['boots', 'melee', 'fun'] as const;
  const room = (c: Vec2) => kinds.every((_, i) => !sim.spotProblem(slot(c, i), 'melee'));
  const slot = (c: Vec2, i: number) => wrap(add(c, scale(fromHeading(i * 1.4), SQUARE)));
  let at = sim.findTotemSpot();
  let there = at;
  for (let k = 0; k < 400 && !(room(at) && room(there) && dist(at, there) > 45); k++) {
    if (!room(at)) at = sim.findTotemSpot();
    there = w.findLand(rng, at, 50, 70);
  }
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: at, tag: opts.humanTag ?? undefined });
  me.coins = SHACK_COST * 4;
  const bots = botProfiles(20).map((b) => {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, along(at, there, 0.5), 5, 45) });
    p.coins = Math.floor(rng.range(100, 500));
    ai.add(p, b.personality);
    return p;
  });
  for (const [c, owner, price] of [[at, me, 1], [there, bots[0], 0.95]] as const)
    kinds.forEach((kind, i) => {
      sim.placeShack(kind, slot(c, i), heading(sub(c, slot(c, i))), owner).price = price;
    });
  // The rival's is a town already; you can found your own.
  sim.placeShack('town', there, 0, bots[0]);
  return { me, look: 0, step: (dt) => ai.update(dt) };
}

// ---- villages at war --------------------------------------------------------------

/** The same two villages, in a zone at war: half of the bots belong to yours, half to the other, all with a weapon, and each has a devil totem close by. */
function warTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  // (A zone of its own: the plain one is shared by all playtests.)
  const zone = { ...sim.world.zone, war: true };
  Object.assign(sim.world, { zone, strips: [zone] });
  const run = villageTest(sim, opts);
  // Sides go by the names of towns.
  sim.placeShack('town', run.me.pos, 0, run.me);
  const [ours, theirs] = [run.me, sim.players[1]].map((p) => sim.shacks.find((s) => s.owner === p.id)!.village);
  sim.players.forEach((p, i) => {
    p.village = i % 2 ? theirs : ours;
    p.carried = p.item = (['sword', 'bow', 'axe', 'spear'] as const)[Math.floor(i / 2) % 4];
    if (!p.isHuman) p.pos = sim.world.findLand(new Rng(i + 1), sim.shacks.find((s) => s.village === p.village)!.pos, 6, 18);
  });
  // Each village keeps its devil totem: a while after a pack set out the totem is back.
  const homes = [ours, theirs].map((name) => sim.world.findLand(new Rng(7), sim.shacks.find((s) => s.village === name)!.pos, 16, 24));
  const totems = sim.totems.filter((t) => t.kind === 'devil').slice(0, 2);
  sim.totems.splice(0, sim.totems.length, ...sim.totems.filter((t) => t.kind !== 'devil' || totems.includes(t)));
  return {
    ...run,
    step: (dt) => {
      totems.forEach((t, i) => (t.pos = { ...homes[i] }));
      run.step(dt);
    },
  };
}

// ---- monuments --------------------------------------------------------------------

/** Four monuments of others in front of you, in every material and several sizes, and the coins for the biggest of your own. */
function monumentTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const at = sim.findTotemSpot();
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: at, tag: opts.humanTag ?? undefined });
  me.coins = monumentCost(MONUMENT_MAX) * 2;
  me.carried = me.item = 'axe';
  const designs = [
    { size: 3, pose: 'thinker', finish: 'stone', text: 'I think, therefore I am rich.' },
    { size: 4, pose: 'headspin', finish: 'bronze', text: 'Slayer of 3 devils' },
    { size: 5, pose: 'superfly', finish: 'silver', text: '' },
    { size: 7, pose: 'rider', finish: 'gold', text: 'Richest player of the Meadows. Please help me stay that way: the box is on your right!' },
  ] as const;
  botProfiles(designs.length).forEach((b, i) => {
    const owner = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, at, 25, 35) });
    owner.outfit = [{}, { back: 'red-cape' }, { hat: 'top-hat', face: 'mustache' }, { hat: 'crown', back: 'royal-cape' }][i];
    let spot = add(at, scale(fromHeading(-0.75 + i * 0.5), 13));
    for (let k = 0; k < 60 && (w.blocked(spot) || w.obstaclesNear(spot, 2.5).length || sim.shackNear(spot, 7)); k++) spot = w.findLand(rng, at, 9, 20);
    sim.placeShack('monument', spot, heading(sub(at, spot)), owner, [], { ...designs[i] });
  });
  return { me, look: 0, step() {} };
}

// ---- roads ------------------------------------------------------------------------

/** You at a bridge, a road someone built near it, and two linked teleporters: one close by, one far away. */
function roadTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const bridge = rng.pick(w.bridges);
  const at = add(bridge.center, scale(bridge.dir, -bridge.length / 2 - 6));
  const start = w.blocked(at) ? w.findLand(rng, at, 0, 6) : at;
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: start, tag: opts.humanTag ?? undefined });
  me.coins = TELEPORTER_COST * 4;
  me.carried = me.item = 'axe';
  const b = botProfiles(1)[0];
  const other = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, start, 20, 30) });
  const spot = (near: Vec2, min: number, max: number) => {
    let c = w.findLand(rng, near, min, max);
    for (let k = 0; k < 200 && (w.streamDistAt(c) < 6 || w.obstaclesNear(c, 2.5).length || sim.shackNear(c, 6)); k++) c = w.findLand(rng, near, min, max);
    return c;
  };
  // A road of three pieces, each to a spot a road can reach.
  let last = sim.placeShack('waypoint', spot(start, 8, 16), rng.range(0, 6), other);
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 60; k++) {
      const c = spot(last.pos, 18, 32);
      const turn = heading(sub(c, last.pos)) + rng.range(-0.6, 0.6);
      if (sim.roadOptions(c, turn).some((r) => r.to.id === last.id && !r.problem)) {
        last = sim.placeShack('waypoint', c, turn, other, [last.id]);
        break;
      }
    }
  }
  // Paid for by their owner, but the last one runs out while you watch.
  for (const s of sim.shacks) if (s.upkeepAt !== undefined && s !== last) s.upkeep = [{ id: other.id, name: other.name, coins: 100 }];
  last.upkeepAt = sim.time + 90;
  const gate = sim.placeShack('teleporter', spot(start, 6, 14), 0, other);
  sim.placeShack('teleporter', spot(start, 90, 140), 0, other).gate = gate.id;
  return { me, look: heading(bridge.dir), step() {} };
}

// ---- contracts of players ---------------------------------------------------------------

/** Your shop and a bot's, armed bots around them, and one of them turns into a devil now and then. */
function offersTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const at = sim.findTotemSpot();
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: at, tag: opts.humanTag ?? undefined });
  me.coins = 3000;
  me.carried = me.item = 'sword';
  const bots = botProfiles(6).map((b) => {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, at, 8, 25) });
    p.coins = 800;
    ai.add(p, { ...b.personality, ...BOT_TYPES['pack hunter'] });
    return p;
  });
  const shop = (kind: 'melee' | 'ranged', owner: Player) => {
    let spot = w.findLand(rng, at, 6, 14);
    for (let k = 0; k < 60 && (w.obstaclesNear(spot, 1.5).length || sim.shackNear(spot, 9)); k++) spot = w.findLand(rng, at, 6, 18);
    sim.placeShack(kind, spot, heading(sub(at, spot)), owner);
    return spot;
  };
  const look = heading(sub(shop('ranged', bots[0]), at));
  shop('melee', me);
  let next = 45;
  return {
    me,
    look,
    step(dt) {
      for (const p of bots) if (!p.ghost && !p.carried) p.carried = p.item = 'sword';
      if (sim.time > next) {
        next = sim.time + 60;
        const p = bots.find((q) => !q.ghost && !q.quest && q !== bots[0] && !sim.contracts.some((o) => o.takers.includes(q.id)));
        if (p) p.quest = { kind: 'devil', until: sim.time + 50, count: 0 };
      }
      ai.update(dt);
    },
  };
}

// ---- storm ------------------------------------------------------------------------

/** Your village with a big storm coming for it and a light one from the side, and bots about who help you. */
function stormTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const at = sim.findTotemSpot();
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: at, tag: opts.humanTag ?? undefined });
  for (const b of botProfiles(STORM_BOTS)) {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, at, 4, 14) });
    ai.add(p, { ...b.personality, teamwork: 1 });
  }
  // The village lies behind you, as seen from the storm.
  const from = rng.range(0, Math.PI * 2);
  const village = add(at, scale(fromHeading(from), -15));
  (['melee', 'ranged', 'boots'] as const).forEach((kind, i) => {
    const spot = add(village, scale(fromHeading((i * 2 * Math.PI) / 3), 6));
    if (!w.blocked(spot)) sim.placeShack(kind, spot, heading(sub(village, spot)), me);
  });
  sim.addStorm('big', add(at, scale(fromHeading(from), 45)), village);
  sim.addStorm('light', add(at, scale(fromHeading(from + Math.PI / 2), 80)), village);
  return { me, look: from, step: (dt) => ai.update(dt) };
}

const STORM_BOTS = 7;

// ---- pickpocketing ----------------------------------------------------------------

/** Bots to steal from, walking upright around a small patch, and a cobbler for quiet boots. */
function pickpocketTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const run = crouchTest(sim, opts, false);
  const { me } = run;
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  me.coins = 200;
  const bots = sim.players.filter((p) => p !== me);
  for (const p of bots) {
    p.coins = Math.floor(rng.range(50, 600));
  }
  let spot = w.findLand(rng, me.pos, 5, 9);
  for (let k = 0; k < 100 && w.obstaclesNear(spot, 1.5).length; k++) spot = w.findLand(rng, me.pos, 5, 12);
  sim.placeShack('boots', spot, heading(sub(me.pos, spot)), bots[0]);
  return run;
}

// ---- crouching ------------------------------------------------------------------

/** How big the patch is, and how many bots sneak around in it. */
const CROUCH_RADIUS = 18;
const CROUCH_BOTS = 12;
/** Each bot sneaks for a while, then walks upright (in plain sight) for a bit, and so on. */
const SNEAK_MIN = 6;
const SNEAK_MAX = 14;
const UPRIGHT_MIN = 3;
const UPRIGHT_MAX = 6;

interface Sneaker {
  p: Player;
  /** Where it creeps to, or null while it keeps still. */
  target: Vec2 | null;
  /** Until when it keeps still, or gives up on reaching the target. */
  until: number;
  /** Where it was a moment ago, to notice being stuck. */
  checkPos: Vec2;
  checkAt: number;
  /** Now and then a bot stands up and walks normally for a bit, in plain sight, until this time. */
  upright: boolean;
  switchAt: number;
}

/** @param hide False: the bots never sneak, but walk about and stop in plain sight. */
function crouchTest(sim: Sim, opts: PlaytestOptions, hide = true): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const center = coverPatch(sim);
  const me = sim.addPlayer({
    name: opts.humanName,
    color: 0xffc83d,
    skills: opts.humanSkills,
    isHuman: true,
    pos: w.findLand(rng, center, 0, 2),
    tag: opts.humanTag ?? undefined,
  });
  const bushes = w.bushesNear(center, CROUCH_RADIUS).filter((b) => dist(b.pos, center) < CROUCH_RADIUS && !w.blocked(b.pos));
  const spot = (): Vec2 =>
    bushes.length && rng.next() < 0.4 ? { ...bushes[Math.floor(rng.next() * bushes.length)].pos } : w.findLand(rng, center, 0, CROUCH_RADIUS);
  const sneakers: Sneaker[] = botProfiles(CROUCH_BOTS).map((b) => {
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, center, 5, CROUCH_RADIUS) });
    p.facing = rng.range(0, Math.PI * 2);
    const upright = !hide || rng.next() < 0.3;
    return {
      p,
      target: null,
      until: sim.time + rng.range(0, 4),
      checkPos: { ...p.pos },
      checkAt: sim.time,
      upright,
      switchAt: !hide ? Infinity : sim.time + (upright ? rng.range(UPRIGHT_MIN, UPRIGHT_MAX) : rng.range(0, SNEAK_MAX)),
    };
  });

  return {
    me,
    step() {
      const t = sim.time;
      for (const s of sneakers) {
        const p = s.p;
        if (t >= s.switchAt) {
          s.upright = !s.upright;
          s.switchAt = t + (s.upright ? rng.range(UPRIGHT_MIN, UPRIGHT_MAX) : rng.range(SNEAK_MIN, SNEAK_MAX));
        }
        // Standing up, it is seen by everyone; whoever is looking at it when it crouches again keeps it in sight.
        const input = { ...emptyInput(), sneak: !s.upright };
        p.input = input;
        if (p.ghost) continue;
        if (!s.target) {
          // Keeping still (lying flat after a moment), looking one way.
          if (t < s.until) continue;
          s.target = spot();
          s.until = t + 20;
          s.checkPos = { ...p.pos };
          s.checkAt = t;
        }
        const to = sub(s.target, p.pos);
        // Stuck against a tree or the water for a while: pick somewhere else.
        if (t - s.checkAt > 2) {
          const stuck = dist(p.pos, s.checkPos) < 0.4;
          s.checkPos = { ...p.pos };
          s.checkAt = t;
          if (stuck) s.target = spot();
        }
        // Too far out (the map is open all around): head back in.
        if (dist(p.pos, center) > CROUCH_RADIUS + 3) s.target = w.findLand(rng, center, 0, CROUCH_RADIUS * 0.5);
        if (len(to) < 0.4 || t > s.until) {
          s.target = null;
          s.until = t + rng.range(2, 8);
          p.facing = rng.range(0, Math.PI * 2);
          continue;
        }
        input.move = norm(to);
      }
    },
  };
}

// ---- the bike -------------------------------------------------------------------

const BIKE_RADIUS = 30;
const BIKE_TARGETS = 8;

function bikeTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const center = w.spawnPoint;
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: { ...center }, tag: opts.humanTag ?? undefined });
  me.item = me.carried = 'sword';
  const [friend, ...others] = botProfiles(BIKE_TARGETS + 1).map((b, i) =>
    sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, center, i ? 12 : 2, i ? BIKE_RADIUS : 4) }),
  );
  friend.item = friend.carried = 'bow';
  const targets = new Map<number, Vec2>();
  const newBike = () => sim.addBike(w.findLand(rng, me.pos, 1, 2.5), me.facing, me.id);
  newBike();
  return {
    me,
    step() {
      if (!sim.bikes.length) newBike();
      const input = (friend.input = emptyInput());
      if (friend.ghost) return;
      const mine = me.ride?.seat === 'driver' ? sim.bike(me.ride.vehicle) : undefined;
      if (friend.ride) {
        // Off again when you get off; otherwise it shoots at whoever is nearest.
        if (!mine && friend.ride.phase === 'riding') input.mount = true;
        const near = others.filter((q) => !q.ghost && dist(q.pos, friend.pos) < 30).sort((a, b) => dist(a.pos, friend.pos) - dist(b.pos, friend.pos))[0];
        if (near) {
          input.aim = input.face = heading(sub(near.pos, friend.pos));
          input.aimDist = dist(near.pos, friend.pos);
          input.use = true;
        }
      } else if (mine && me.ride!.phase === 'riding' && sim.boardable(friend)?.seat === 'passenger') input.mount = true;
      else {
        const to = sub(me.pos, friend.pos);
        if (len(to) > 1.6) input.move = norm(to);
      }
      // The others stroll around, unarmed.
      for (const q of others) {
        q.input = emptyInput();
        const at = targets.get(q.id);
        if (!at || dist(q.pos, at) < 1 || rng.next() < 0.002) targets.set(q.id, w.findLand(rng, center, 4, BIKE_RADIUS));
        else q.input.move = scale(norm(sub(at, q.pos)), 0.6);
      }
    },
  };
}

// ---- the zeppelin ----------------------------------------------------------------

const ZEPPELIN_CROWD = 10;
/** The archers in the crowd shoot at the zeppelin this often (seconds). */
const FLAK_EVERY = 5;

function zeppelinTest(sim: Sim, opts: PlaytestOptions): PlaytestRun {
  const w = sim.world;
  const rng = new Rng((Math.random() * 1e9) | 0);
  const center = w.spawnPoint;
  const me = sim.addPlayer({ name: opts.humanName, color: 0xffc83d, skills: opts.humanSkills, isHuman: true, pos: { ...center }, tag: opts.humanTag ?? undefined });
  me.item = me.carried = 'bow';
  me.coins = ZEPPELIN_PRICE + 1000;
  const bots = botProfiles(3 + ZEPPELIN_CROWD).map((b, i) =>
    sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: w.findLand(rng, center, i < 3 ? 3 : 15, i < 3 ? 6 : BIKE_RADIUS) }),
  );
  const friends = bots.slice(0, 3);
  const crowd = bots.slice(3);
  for (const q of [...friends, ...crowd.slice(0, 2)]) q.item = q.carried = 'bow';
  let shopAt = w.findLand(rng, center, 5, 9);
  for (let i = 0; i < 60 && w.obstaclesNear(shopAt, 2).length; i++) shopAt = w.findLand(rng, center, 5, 9);
  sim.placeShack('vehicles', shopAt, heading(sub(center, shopAt)), friends[0]);
  sim.addZeppelin(center, 0, me);
  const targets = new Map<number, Vec2>();
  const shoot = (p: Player, at: Vec2, y?: number) => {
    p.input.aim = p.input.face = heading(sub(at, p.pos));
    p.input.aimDist = dist(at, p.pos);
    p.input.aimY = y;
    p.input.use = true;
  };
  return {
    me,
    look: heading(sub(shopAt, center)),
    step() {
      const mine = sim.aloft(me);
      for (const p of friends) {
        p.input = emptyInput();
        if (p.ghost) continue;
        if (p.ride) {
          // Down again when you go down; one who got the wheel waits for you below.
          if (p.ride.phase === 'riding' && (sim.aloft(p) !== mine || p.ride.seat === 'driver')) p.input.mount = true;
          const near = crowd.filter((q) => !q.ghost && dist(q.pos, p.pos) < 35).sort((a, b) => dist(a.pos, p.pos) - dist(b.pos, p.pos))[0];
          if (near) shoot(p, near.pos);
          continue;
        }
        if (mine && sim.boardableZeppelin(p)?.zeppelin === mine) p.input.mount = true;
        else if (dist(me.pos, p.pos) > 1.8) p.input.move = norm(sub(me.pos, p.pos));
      }
      for (const [i, q] of crowd.entries()) {
        q.input = emptyInput();
        const at = targets.get(q.id);
        if (!at || dist(q.pos, at) < 1 || rng.next() < 0.002) targets.set(q.id, w.findLand(rng, center, 4, BIKE_RADIUS));
        else q.input.move = scale(norm(sub(at, q.pos)), 0.6);
        // (They keep aiming until the arrow is off.)
        if (i < 2 && mine && (q.action || (dist(mine.pos, q.pos) < 35 && (sim.time + i * 2) % FLAK_EVERY < 0.1))) shoot(q, mine.pos, mine.y + HULL_UP);
      }
    },
  };
}

/** The middle of a patch of land with plenty of bushes and trees to hide by. */
function coverPatch(sim: Sim): Vec2 {
  const w = sim.world;
  let best = w.spawnPoint;
  let bestScore = -1;
  for (const b of w.bushes) {
    if (w.blocked(b.pos)) continue;
    const score = w.bushesNear(b.pos, CROUCH_RADIUS).length * 2 + w.treesNear(b.pos, CROUCH_RADIUS).length;
    if (score > bestScore) {
      bestScore = score;
      best = b.pos;
    }
  }
  // Stand a little off the bush itself.
  return add(best, scale(fromHeading(0), 3));
}
