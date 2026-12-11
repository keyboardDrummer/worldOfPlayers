import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { Rng, dist, v } from '../src/sim/math';
import { NavGrid } from '../src/sim/nav';
import { populate } from '../src/sim/roster';
import {
  ABANDON_SECONDS,
  ARROW_SPEED,
  BOW_DRAW,
  SWORD_FINISHER_RECOVER,
  SWORD_RECOVER,
  BLOCK_TIME,
  HUNT_SPOTS,
  PRESTIGE_PER_DISARM,
  PRESTIGE_PER_KILL,
  QUEST_SECONDS,
  SWORD_WINDUP,
  Player,
  Totem,
  FLOWERS_PER_GAME,
  GameResult,
  PICK_TIME,
  PRESTIGE_PER_FLOWER,
  Sim,
  emptyInput,
  BALL_FIELDS,
  BALL_FLIGHT,
  BALL_PASS_DIST,
  BALL_REST_SECONDS,
  BALL_SCATTER_ANGLE,
  BALL_SCATTER_DIST,
  BallField,
  MAX_STREAK_MULTIPLIER,
  PRESTIGE_PER_PASS,
  ballMultiplier,
  BALL_REACH,
  BALL_CATCH_HEIGHT,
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
  const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: { ...sim.hunts[0].arena.center, x: sim.hunts[0].arena.center.x + 1 } });
  const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: v(sim.hunts[0].arena.center.x - 1.2, sim.hunts[0].arena.center.z + 0.5) });
  return { sim, a, b };
}

describe('arena rules', () => {
  it('a player starts a hunt at the marker and flowers spawn', () => {
    const { sim, a } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.hunts[0].game?.startedBy).toBe(a.id);
    expect(sim.growingFlowers()).toHaveLength(FLOWERS_PER_GAME);
    expect(sim.growingFlowers().some((f) => f.hidden)).toBe(true);
  });

  it('only one hunt runs at a time', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.hunts[0].game?.startedBy).toBe(a.id);
    expect(sim.canClaim(b)).toBe(false);
    expect(sim.hunts[1].game).toBeNull();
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
    sim.endGame(sim.hunts[0], 'time');
    expect(a.prestige).toBe(PRESTIGE_PER_FLOWER);
    expect(sim.results[0].picks).toEqual({ [a.id]: 1, [b.id]: 1 });
    expect(sim.hunts[0].game).toBeNull();
  });

  it('the hunt keeps going while anyone is in the area, even if the starter leaves', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    a.input = emptyInput();
    a.pos = v(sim.hunts[0].arena.center.x + 60, sim.hunts[0].arena.center.z);
    run(sim, ABANDON_SECONDS + 2);
    expect(sim.hunts[0].game).not.toBeNull();
    b.pos = v(sim.hunts[0].arena.center.x - 60, sim.hunts[0].arena.center.z);
    run(sim, ABANDON_SECONDS + 1);
    expect(sim.results[0]?.reason).toBe('abandoned');
  });

  it('the next hunt happens somewhere else', () => {
    const { sim, a } = setup();
    const first = sim.hunts[0].arena;
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    sim.endGame(sim.hunts[0], 'time');
    expect(sim.hunts[0].arena.id).not.toBe(first.id);
    expect(dist(sim.hunts[0].arena.center, first.center)).toBeGreaterThan(30);
    expect(world.isWater(sim.hunts[0].arena.center)).toBe(false);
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

describe('several hunt spots', () => {
  it('has several spots far apart, and hunts can run at the same time', () => {
    const sim = new Sim(world, 3);
    expect(sim.hunts.length).toBe(HUNT_SPOTS);
    for (let i = 0; i < sim.hunts.length; i++)
      for (let j = i + 1; j < sim.hunts.length; j++)
        expect(dist(sim.hunts[i].arena.center, sim.hunts[j].arena.center)).toBeGreaterThan(50);
    const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: v(sim.hunts[0].arena.center.x + 1, sim.hunts[0].arena.center.z) });
    const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: v(sim.hunts[1].arena.center.x + 1, sim.hunts[1].arena.center.z) });
    a.input = { ...emptyInput(), interact: true };
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.hunts[0].game?.startedBy).toBe(a.id);
    expect(sim.hunts[1].game?.startedBy).toBe(b.id);
    expect(sim.growingFlowers()).toHaveLength(FLOWERS_PER_GAME * 2);
    expect(sim.huntOf(a)).toBe(sim.hunts[0]);
  });
});

/** Two players face to face on open land, with the totems moved next to them. */
function duel(seed = 4) {
  const sim = new Sim(world, seed);
  // Open land that stays level for a bow shot straight ahead (+z).
  let spot = sim.findTotemSpot(world.spawnPoint);
  for (let i = 0; i < 50; i++) {
    const h = world.groundAt(spot);
    const level = [3, 6, 9, 12, 15].every((d) => Math.abs(world.groundAt(v(spot.x, spot.z + d)) - h) < 0.6);
    const open = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].every((d) => world.obstaclesNear(v(spot.x, spot.z + d), 1).length === 0);
    if (level && open) break;
    spot = sim.findTotemSpot(world.spawnPoint);
  }
  const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: spot });
  const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: v(spot.x, spot.z + 1.8) });
  a.facing = 0; // toward +z, at B
  b.facing = Math.PI; // toward A
  const totem = (kind: Totem['kind']) => sim.totems.find((t) => t.kind === kind)!;
  return { sim, a, b, totem };
}

function giveQuest(sim: Sim, p: Player, kind: 'devil' | 'angel', item: 'sword' | 'bow' | 'shield') {
  const t = sim.totems.find((x) => x.kind === kind)!;
  const keep = { ...p.pos };
  t.pos = v(p.pos.x + 1.5, p.pos.z);
  p.input = { ...emptyInput(), interact: true };
  sim.step(DT);
  p.input = emptyInput();
  p.pos = keep;
  p.readyAt = 0; // skip the short pause after taking a quest
  p.item = item; // the devil hands out a sword or a bow at random; tests pick one
}

describe('totems, quests and combat', () => {
  it("the devil's totem gives a weapon and a timed quest, then moves away", () => {
    const { sim, a, totem } = duel();
    const t = totem('devil');
    const before = { ...t.pos };
    t.pos = v(a.pos.x + 1.5, a.pos.z);
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(a.quest?.kind).toBe('devil');
    expect(['sword', 'bow']).toContain(a.item);
    expect(t.readyAt).toBeGreaterThan(sim.time);
    expect(dist(t.pos, a.pos)).toBeGreaterThan(5);
    expect(before).toBeTruthy();
    a.input = emptyInput();
    run(sim, QUEST_SECONDS + 0.5);
    expect(a.quest).toBeNull();
    expect(a.item).toBeNull();
  });

  it('a sword swing is telegraphed, then kills: the victim becomes a ghost', () => {
    const { sim, a, b } = duel();
    giveQuest(sim, a, 'devil', 'sword');
    a.input = { ...emptyInput(), use: true, aim: 0 };
    sim.step(DT);
    expect(a.action?.kind).toBe('swing');
    expect(b.ghost).toBe(false);
    run(sim, SWORD_WINDUP + 0.05);
    expect(b.ghost).toBe(true);
    expect(a.prestige).toBe(PRESTIGE_PER_KILL);
    expect(a.quest?.count).toBe(1);
    // Ghosts cannot pick flowers or be hit again.
    expect(sim.canBeHit(b)).toBe(false);
  });

  it('an angel can hold the shield up, walking at normal speed behind it', () => {
    const { sim, a, b } = duel();
    giveQuest(sim, a, 'devil', 'sword');
    giveQuest(sim, b, 'angel', 'shield');
    b.input = { ...emptyInput(), use: true, hold: true, aim: Math.PI };
    run(sim, 2);
    expect(sim.isBlocking(b)).toBe(true);
    // Still up long after a tap would have dropped it: a swing now is blocked.
    a.input = { ...emptyInput(), use: true, aim: 0 };
    run(sim, SWORD_WINDUP + 0.05);
    expect(b.ghost).toBe(false);
    expect(a.item).toBeNull();
    // Letting go lowers it.
    b.input = { ...emptyInput(), aim: Math.PI };
    run(sim, 0.2);
    expect(sim.isBlocking(b)).toBe(false);

    // Walking behind the shield is slower than an angel's usual pace.
    const pace = (hold: boolean) => {
      const d = duel();
      giveQuest(d.sim, d.b, 'angel', 'shield');
      d.b.input = { ...emptyInput(), move: v(1, 0), use: hold, hold, aim: Math.PI };
      const start = { ...d.b.pos };
      run(d.sim, 1);
      return dist(start, d.b.pos);
    };
    const held = pace(true);
    const free = pace(false);
    expect(held).toBeLessThan(free * 0.9);
    expect(held).toBeGreaterThan(free * 0.6);
  });

  it('a well-timed shield block disarms the swordsman; one raised too early gets you killed', () => {
    const { sim, a, b } = duel();
    giveQuest(sim, a, 'devil', 'sword');
    giveQuest(sim, b, 'angel', 'shield');
    a.input = { ...emptyInput(), use: true, aim: 0 };
    sim.step(DT);
    run(sim, SWORD_WINDUP - BLOCK_TIME / 2);
    b.input = { ...emptyInput(), use: true, aim: Math.PI };
    run(sim, BLOCK_TIME / 2 + 0.05);
    expect(b.ghost).toBe(false);
    expect(a.item).toBeNull();
    expect(a.quest).toBeNull();
    expect(b.prestige).toBe(PRESTIGE_PER_DISARM);

    const late = duel(9);
    giveQuest(late.sim, late.a, 'devil', 'sword');
    giveQuest(late.sim, late.b, 'angel', 'shield');
    late.a.input = { ...emptyInput(), use: true, aim: 0 };
    late.sim.step(DT);
    // Raised far too early: the shield is down again when the blade lands.
    late.b.input = { ...emptyInput(), use: true, aim: Math.PI };
    late.sim.step(DT);
    run(late.sim, SWORD_WINDUP);
    expect(late.b.ghost).toBe(true);
    expect(late.a.item).toBe('sword');
  });

  it('raising the shield into an armed player disarms them', () => {
    const { sim, a, b } = duel();
    giveQuest(sim, a, 'devil', 'bow');
    giveQuest(sim, b, 'angel', 'shield');
    b.pos = v(a.pos.x, a.pos.z + 0.95);
    b.input = { ...emptyInput(), use: true, aim: Math.PI };
    sim.step(DT);
    expect(a.item).toBeNull();
    expect(b.quest?.count).toBe(1);
  });

  it('arrows arc to come down at the aimed distance, and a shield facing them stops them', () => {
    const { sim, a, b } = duel();
    giveQuest(sim, a, 'devil', 'bow');
    b.pos = v(a.pos.x, a.pos.z + 12);
    a.input = { ...emptyInput(), use: true, aim: 0, aimDist: 12 };
    run(sim, BOW_DRAW + 0.05);
    expect(sim.arrows.length).toBe(1);
    const arrow = sim.arrows[0];
    // It climbs faster than the straight line to the target would: an arc.
    const endY = world.groundAt(b.pos) + 1.1;
    const remaining = (12 - arrow.traveled) / ARROW_SPEED;
    expect(arrow.vy).toBeGreaterThan((endY - arrow.y) / remaining + 1);
    run(sim, 0.2 + 12 / ARROW_SPEED);
    expect(b.ghost).toBe(true);

    // Aimed much further: it sails over the head of someone close by.
    const far = duel(5);
    giveQuest(far.sim, far.a, 'devil', 'bow');
    far.b.pos = v(far.a.pos.x, far.a.pos.z + 12);
    far.a.input = { ...emptyInput(), use: true, aim: 0, aimDist: 40 };
    run(far.sim, BOW_DRAW + 0.05 + 14 / ARROW_SPEED);
    expect(far.b.ghost).toBe(false);

    const d = duel(9);
    giveQuest(d.sim, d.a, 'devil', 'bow');
    giveQuest(d.sim, d.b, 'angel', 'shield');
    d.b.pos = v(d.a.pos.x, d.a.pos.z + 12);
    d.a.input = { ...emptyInput(), use: true, aim: 0, aimDist: 12 };
    run(d.sim, BOW_DRAW + 0.05);
    expect(d.sim.arrows.length).toBe(1);
    run(d.sim, 0.25);
    d.b.input = { ...emptyInput(), use: true, aim: Math.PI };
    run(d.sim, 12 / ARROW_SPEED);
    expect(d.b.ghost).toBe(false);
    expect(d.sim.arrows.length).toBe(0);
  });

  it('the sword chains a slash, a backhand and an overhead finisher', () => {
    const { sim, a, b } = duel();
    giveQuest(sim, a, 'devil', 'sword');
    b.pos = v(a.pos.x + 30, a.pos.z); // nobody to hit: just the combo
    const steps: number[] = [];
    for (let i = 0; i < 4; i++) {
      a.input = { ...emptyInput(), use: true, aim: 0 };
      sim.step(DT);
      steps.push(a.action?.step ?? -1);
      a.input = emptyInput();
      run(sim, (a.action ? a.action.end - sim.time : 0) + SWORD_RECOVER + DT);
      if (i === 2) run(sim, SWORD_FINISHER_RECOVER);
    }
    expect(steps).toEqual([0, 1, 2, 0]);
  });

  it('a ghost comes back at a revival totem, which then moves elsewhere', () => {
    const { sim, a, b } = duel();
    giveQuest(sim, a, 'devil', 'sword');
    a.input = { ...emptyInput(), use: true, aim: 0 };
    run(sim, SWORD_WINDUP + 0.1);
    expect(b.ghost).toBe(true);
    // Ghosts cannot take quests.
    const devil = sim.totems.find((t) => t.kind === 'devil')!;
    devil.pos = v(b.pos.x - 1.5, b.pos.z);
    devil.readyAt = 0;
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(b.quest).toBeNull();
    const t = sim.totems.find((x) => x.kind === 'revive')!;
    t.pos = v(b.pos.x + 1.5, b.pos.z);
    const at = { ...t.pos };
    sim.step(DT);
    expect(b.ghost).toBe(false);
    expect(dist(t.pos, at)).toBeGreaterThan(5);
    expect(t.readyAt).toBeGreaterThan(sim.time);
    // Just revived: safe for a moment.
    expect(sim.canBeHit(b)).toBe(false);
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

describe('the map wraps around', () => {
  const H = world.halfSize;
  /** A row (z) where the land at the east and west edges is dry, open and fairly flat. */
  function seamRow() {
    for (let z = -H + 5; z < H - 5; z += 1) {
      const pts = [-H + 0.5, -H + 3, -H + 8, H - 0.5, H - 3, H - 8].map((x) => v(x, z));
      if (pts.some((p) => world.blocked(p) || world.obstaclesNear(p, 1.5).length > 0)) continue;
      const hs = pts.map((p) => world.groundAt(p));
      if (Math.max(...hs) - Math.min(...hs) < 1) return z;
    }
    throw new Error('no open land at the seam');
  }

  it('has no seam in the landscape', () => {
    for (let k = -H; k < H; k += 7.3) {
      expect(Math.abs(world.terrainAt(H - 0.001, k) - world.terrainAt(-H, k))).toBeLessThan(0.05);
      expect(Math.abs(world.terrainAt(k, H - 0.001) - world.terrainAt(k, -H))).toBeLessThan(0.05);
      expect(world.isWater(v(H - 0.001, k))).toBe(world.isWater(v(-H, k)));
    }
    // Distances and directions take the short way across the edge.
    expect(dist(v(H - 1, 0), v(-H + 1, 0))).toBeCloseTo(2);
  });

  it('walking off the east edge brings you back in from the west', () => {
    const sim = new Sim(world, 3);
    const z = seamRow();
    const p = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: v(H - 2, z) });
    p.input = { ...emptyInput(), move: v(1, 0) };
    run(sim, 1.5);
    expect(p.pos.x).toBeLessThan(-H + 6);
    expect(p.pos.x).toBeGreaterThanOrEqual(-H);
  });

  it('a sword reaches someone just across the edge, and an arrow flies over it', () => {
    const z = seamRow();
    const sim = new Sim(world, 4);
    const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: v(H - 0.9, z) });
    const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: v(-H + 0.9, z) });
    a.facing = Math.PI / 2; // east, toward B on the far side of the edge
    giveQuest(sim, a, 'devil', 'sword');
    a.input = { ...emptyInput(), use: true, aim: Math.PI / 2 };
    sim.step(DT);
    run(sim, SWORD_WINDUP + 0.05);
    expect(b.ghost).toBe(true);

    const s2 = new Sim(world, 4);
    const archer = s2.addPlayer({ name: 'A', color: 0, skills: build, pos: v(H - 6, z) });
    const target = s2.addPlayer({ name: 'B', color: 0, skills: build, pos: v(-H + 4, z) });
    giveQuest(s2, archer, 'devil', 'bow');
    archer.input = { ...emptyInput(), use: true, aim: Math.PI / 2, aimDist: 10 };
    run(s2, BOW_DRAW + 0.05 + 10 / ARROW_SPEED + 0.3);
    expect(target.ghost).toBe(true);
  });

  it('bots find their way across the edge', () => {
    const z = seamRow();
    const nav = new NavGrid(world);
    const path = nav.findPath(v(H - 8, z), v(-H + 8, z));
    expect(path).not.toBeNull();
    let len = 0;
    let prev = v(H - 8, z);
    for (const p of path!) {
      len += dist(prev, p);
      prev = p;
    }
    expect(len).toBeLessThan(40); // the short way, not 300 m back across the map
  });
});

describe('AI players', () => {
  it('bots start hunts, join each other and pick flowers without a human playing', () => {
    // Two games, since who happens to meet whom is a matter of chance.
    const results: GameResult[] = [];
    for (const seed of [5, 6]) {
      const sim = new Sim(world, seed);
      const ai = new AIDirector(sim, 11);
      const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 4 });
      human.pos = v(60, 60); // the human stays out of it
      run(sim, 400, () => ai.update(DT));
      results.push(...sim.results);
    }
    const finished = results.filter((r) => r.sport === 'flowers' && r.reason !== 'abandoned');
    const picked = finished.reduce((n, r) => n + r.picked, 0);
    expect(finished.length).toBeGreaterThanOrEqual(4);
    expect(picked / finished.length).toBeGreaterThan(6);
    // Games are shared: in some hunt or shoot more than one player scored.
    expect(results.some((r) => Object.keys(r.picks).length > 1)).toBe(true);
  });

  it('bots never idle: they take quests, fight, block, and come back from the dead', () => {
    const sim = new Sim(new World(7), 5);
    const ai = new AIDirector(sim, 11);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 6 });
    const seen: Record<string, number> = {};
    const log = sim.log.bind(sim);
    sim.log = (type, ...rest) => {
      seen[type] = (seen[type] ?? 0) + 1;
      log(type, ...rest);
    };
    // How long each bot has been standing idle (not moving, picking or fighting).
    const idle = new Map<number, number>();
    let longestIdle = 0;
    const ghostTime = new Map<number, number>();
    let longestGhost = 0;
    run(sim, 900, () => {
      ai.update(DT);
      human.pos = v(150, 150); // out of the way
      for (const p of sim.players) {
        if (p.isHuman) continue;
        // Waiting for the ball at a keep-up field is playing, not idling.
        const waiting = ai.brainFor(p.id)?.mode === 'ball';
        const still = Math.hypot(p.vel.x, p.vel.z) < 0.3 && p.pickTarget === null && !p.action && !waiting;
        const t = still ? (idle.get(p.id) ?? 0) + DT : 0;
        idle.set(p.id, t);
        longestIdle = Math.max(longestIdle, t);
        const g = p.ghost ? (ghostTime.get(p.id) ?? 0) + DT : 0;
        ghostTime.set(p.id, g);
        longestGhost = Math.max(longestGhost, g);
      }
    });
    // Bots always head somewhere to earn Prestige.
    expect(longestIdle).toBeLessThan(3);
    const bots = sim.players.filter((p) => !p.isHuman);
    expect(seen.quest).toBeGreaterThan(3);
    expect(seen.kill).toBeGreaterThan(2);
    expect(seen.disarm).toBeGreaterThan(0);
    // Every ghost found a revival totem, except those still walking to one.
    const ghosts = sim.players.filter((p) => p.ghost).length;
    expect(seen.revive).toBe(seen.kill - ghosts);
    expect(longestGhost).toBeLessThan(60);
    // Fighting does not crowd out the sport.
    expect(bots.reduce((n, p) => n + p.stats.picked, 0)).toBeGreaterThan(300);
  });

  it("bots join a hunt the human started and pick there too", () => {
    const sim = new Sim(world, 8);
    const ai = new AIDirector(sim, 12);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 6 });
    human.pos = { ...sim.hunts[0].arena.center, z: sim.hunts[0].arena.center.z + 1 };
    human.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.hunts[0].game?.startedBy).toBe(human.id);
    human.input = emptyInput();
    run(sim, 60, () => ai.update(DT));
    const bots = sim.players.filter((p) => !p.isHuman);
    expect(bots.reduce((n, p) => n + p.stats.picked, 0)).toBeGreaterThan(0);
  });
});

describe('keep-up', () => {
  function field() {
    const sim = new Sim(world, 3);
    const f = sim.fields[0];
    const c = f.arena.center;
    const a = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: v(c.x + 1, c.z) });
    const b = sim.addPlayer({ name: 'B', color: 0, skills: build, pos: v(c.x + 1, c.z + 50) });
    return { sim, f, c, a, b };
  }

  /** Puts a player where the ball comes down, facing a heading, and runs until the ball is caught or dropped. */
  function catchAt(sim: Sim, f: BallField, p: Player, face: number) {
    const touches = f.ball!.streak;
    p.pos = { ...f.ball!.target };
    p.input = { ...emptyInput(), face };
    for (let i = 0; i < 200 && f.ball && f.ball.streak === touches; i++) sim.step(DT);
  }

  it('has keep-up fields on open ground, away from hunts', () => {
    const sim = new Sim(world, 3);
    expect(sim.fields.length).toBe(BALL_FIELDS);
    for (const f of sim.fields) {
      expect(sim.world.blocked(f.arena.center)).toBe(false);
      for (const h of sim.hunts) expect(dist(f.arena.center, h.arena.center)).toBeGreaterThan(f.arena.radius + h.arena.radius);
    }
  });

  it('serving sends the ball a pass away toward where the server faces, and the server cannot touch it', () => {
    const { sim, f, c, a } = field();
    a.input = { ...emptyInput(), interact: true, face: 0 };
    sim.step(DT);
    expect(f.ball).not.toBeNull();
    // About a pass away, scattered a little in distance and direction (heading 0 points along +z).
    const d = dist(f.ball!.target, c);
    expect(d).toBeGreaterThanOrEqual(BALL_PASS_DIST * (1 - BALL_SCATTER_DIST) - 0.01);
    expect(d).toBeLessThanOrEqual(BALL_PASS_DIST * (1 + BALL_SCATTER_DIST) + 0.01);
    const off = Math.atan2(f.ball!.target.x - c.x, f.ball!.target.z - c.z);
    expect(Math.abs(off)).toBeLessThanOrEqual(BALL_SCATTER_ANGLE + 0.01);
    // The server runs to where it comes down, but cannot catch it.
    a.input = emptyInput();
    a.pos = { ...f.ball!.target };
    run(sim, BALL_FLIGHT + 1);
    expect(f.ball).toBeNull();
    expect(a.prestige).toBe(0);
    expect(sim.events.at(-1)?.type).toBe('drop');
  });

  it('a catch pays passer and catcher the same: x1, x2, then capped at x3', () => {
    const { sim, f, a, b } = field();
    a.input = { ...emptyInput(), interact: true, face: 0 };
    sim.step(DT);
    a.input = emptyInput();
    const paid: number[] = [];
    let before = 0;
    // A and B pass it back and forth: each faces back the way the ball came.
    for (let i = 0; i < 5; i++) {
      const catcher = i % 2 === 0 ? b : a;
      const back = Math.atan2(-f.ball!.vel.x, -f.ball!.vel.z);
      catchAt(sim, f, catcher, back);
      expect(f.ball).not.toBeNull();
      paid.push(a.prestige + b.prestige - before);
      before = a.prestige + b.prestige;
    }
    // Both get the same each catch, so the pair earns twice the pass value.
    expect(paid).toEqual([1, 2, 3, 3, 3].map((m) => 2 * m * PRESTIGE_PER_PASS));
    expect(a.prestige).toBe(b.prestige);
    expect(ballMultiplier(10)).toBe(MAX_STREAK_MULTIPLIER);
  });

  it('a drop ends the rally, the streak starts over, and the post rests a moment', () => {
    const { sim, f, a, b } = field();
    a.input = { ...emptyInput(), interact: true, face: 0 };
    sim.step(DT);
    a.input = emptyInput();
    catchAt(sim, f, b, Math.PI);
    catchAt(sim, f, a, 0);
    expect(f.ball!.streak).toBe(2);
    b.pos = v(b.pos.x + 30, b.pos.z); // nobody there
    run(sim, BALL_FLIGHT + 1);
    expect(f.ball).toBeNull();
    a.pos = { ...f.arena.center, x: f.arena.center.x + 1 };
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(f.ball).toBeNull(); // resting
    run(sim, BALL_REST_SECONDS);
    expect(f.ball).not.toBeNull();
    expect(f.ball!.streak).toBe(0);
  });

  it('a jump meets the ball earlier, before someone standing where it comes down', () => {
    // Record where the served ball flies, with nobody in the way.
    const trace: { t: number; pos: { x: number; z: number }; above: number }[] = [];
    {
      const { sim, f, a } = field();
      a.input = { ...emptyInput(), interact: true, face: 0 };
      sim.step(DT);
      a.pos = v(a.pos.x + 40, a.pos.z);
      a.input = emptyInput();
      while (f.ball) {
        const above = f.ball.y - sim.world.groundAt(f.ball.pos);
        // Only the way down to where B waits, not past it.
        if (f.ball.vy < 0 && above > BALL_CATCH_HEIGHT) trace.push({ t: sim.time, pos: { ...f.ball.pos }, above });
        sim.step(DT);
      }
    }
    const play = (at: { x: number; z: number }, jumpAt: number | null) => {
      const { sim, f, a, b } = field();
      const c = sim.addPlayer({ name: 'C', color: 0, skills: build, pos: v(0, 0) });
      a.input = { ...emptyInput(), interact: true, face: 0 };
      sim.step(DT);
      a.pos = v(a.pos.x + 40, a.pos.z);
      a.input = emptyInput();
      b.pos = { ...f.ball!.target }; // B waits where it comes down
      c.pos = { ...at }; // C stands further up its path
      let jumped = false;
      while (f.ball && f.ball.streak === 0) {
        if (jumpAt !== null && !jumped && sim.time >= jumpAt) {
          c.input = { ...emptyInput(), jump: true };
          jumped = true;
        }
        sim.step(DT);
      }
      return f.ball?.lastTouch === c.id ? 'C' : f.ball?.lastTouch === b.id ? 'B' : 'nobody';
    };
    // The latest spot on its way down where C, standing, cannot reach it before B does.
    let i = trace.length - 1;
    while (i > 0 && play(trace[i].pos, null) !== 'B') i--;
    const spot = trace[i];
    expect(spot.above).toBeGreaterThan(BALL_REACH);
    expect(play(spot.pos, null)).toBe('B');
    // From there, a well-timed jump gets C the ball first.
    const wins = [0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15, 0.1].filter((lead) => play(spot.pos, spot.t - lead) === 'C');
    expect(wins.length).toBeGreaterThan(0);
  });

  it('a bystander can intercept: anyone but the last toucher may catch', () => {
    const { sim, f, a, b } = field();
    const c = sim.addPlayer({ name: 'C', color: 0, skills: build, pos: v(0, 0) });
    a.input = { ...emptyInput(), interact: true, face: 0 };
    sim.step(DT);
    a.input = emptyInput();
    a.pos = v(a.pos.x + 40, a.pos.z); // out of the way: B passes to whoever is there
    catchAt(sim, f, b, Math.PI);
    catchAt(sim, f, c, 0); // C was never in the rally, and still keeps it going
    expect(f.ball!.streak).toBe(2);
    expect(c.prestige).toBe(2 * PRESTIGE_PER_PASS);
    expect(b.prestige).toBe(PRESTIGE_PER_PASS + 2 * PRESTIGE_PER_PASS);
  });

  it('bots serve on their own: an idle human, even at the post, does not hold them up', () => {
    const sim = new Sim(world, 3);
    const ai = new AIDirector(sim, 21);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 4 });
    const f = sim.fields[0];
    const c = f.arena.center;
    // Bots start on their waiting spots around the post, and play keep-up there.
    for (const p of sim.players) {
      if (p.isHuman) continue;
      p.pos = { x: c.x + Math.sin(p.id * 2.39996) * 6, z: c.z + Math.cos(p.id * 2.39996) * 6 };
      ai.brainFor(p.id)!.goal = { kind: 'ball', field: f };
    }
    let servedBy: number | null = null;
    run(sim, 15, () => {
      human.pos = v(c.x + 1.5, c.z); // right at the post, idle: the bots do not wait for it
      ai.update(DT);
      if (f.ball && servedBy === null) servedBy = f.ball.lastTouch;
    });
    expect(servedBy).not.toBeNull();
    expect(servedBy).not.toBe(human.id);
  });

  it('bots on a field keep the ball up and pass it around', () => {
    const sim = new Sim(world, 3);
    const ai = new AIDirector(sim, 21);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 4 });
    human.pos = v(150, 150);
    const f = sim.fields[0];
    for (const p of sim.players) if (!p.isHuman) p.pos = sim.world.findLand(new Rng(p.id), f.arena.center, 3, 8);
    let catches = 0;
    let longest = 0;
    const last = new Map<BallField, number>();
    run(sim, 120, () => {
      ai.update(DT);
      for (const g of sim.fields) {
        const s = g.ball?.streak ?? 0;
        if (s > (last.get(g) ?? 0)) catches++;
        longest = Math.max(longest, s);
        last.set(g, s);
      }
    });
    console.log(`keep-up: ${catches} catches, longest rally ${longest}`);
    expect(catches).toBeGreaterThan(10);
    expect(longest).toBeGreaterThanOrEqual(3);
  });
});
