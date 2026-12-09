import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { v } from '../src/sim/math';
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
import { buildWorld } from '../src/sim/world';

const build = { sight: 4, sixthSense: 4, running: 4 };
const DT = 1 / 30;

function run(sim: Sim, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) {
    each?.();
    sim.step(DT);
  }
}

function setup() {
  const sim = new Sim(buildWorld(), 3);
  const a = sim.addPlayer({ name: 'A', team: 'A', color: 0, skills: build, pos: { ...sim.world.marker } });
  const b = sim.addPlayer({ name: 'B', team: 'B', color: 0, skills: build, pos: v(sim.world.marker.x + 1.5, sim.world.marker.z) });
  return { sim, a, b };
}

describe('arena rules', () => {
  it('a player claims the orchard at the marker and flowers spawn', () => {
    const { sim, a } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.team).toBe('A');
    expect(sim.game?.claimants).toEqual([a.id]);
    expect(sim.growingFlowers()).toHaveLength(FLOWERS_PER_GAME);
    expect(sim.growingFlowers().some((f) => f.hidden)).toBe(true);
  });

  it('only one game runs at a time', () => {
    const { sim, a, b } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    b.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.team).toBe('A');
    expect(sim.canClaim(b)).toBe(false);
  });

  it('claimants score, interferers steal, and Prestige is paid at the end', () => {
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

  it('a game times out when the claimants leave the orchard', () => {
    const { sim, a } = setup();
    a.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    a.input = emptyInput();
    a.pos = v(0, 60);
    run(sim, 16);
    expect(sim.results[0]?.reason).toBe('abandoned');
    expect(a.prestige).toBe(0);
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

describe('AI players', () => {
  it('rival bots claim the orchard, find flowers and interfere without a human playing', () => {
    const sim = new Sim(buildWorld(), 5);
    const ai = new AIDirector(sim, 11);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, teammates: 0, rivals: 4 });
    human.pos = v(60, 60); // the human stays out of it
    run(sim, 400, () => ai.update(DT));
    const finished = sim.results.filter((r) => r.reason !== 'abandoned');
    const picked = finished.reduce((n, r) => n + r.score, 0);
    const interfered = sim.players.reduce((n, p) => n + p.stats.stolen + p.stats.trampled + p.stats.shoves, 0);
    console.log(
      sim.results.map((r) => `${r.team}: ${r.score} picked, ${r.stolen} stolen, ${r.trampled} trampled (${r.reason})`).join('\n'),
    );
    expect(finished.length).toBeGreaterThanOrEqual(2);
    expect(picked / finished.length).toBeGreaterThan(6);
    expect(interfered).toBeGreaterThan(0);
  });

  it('teammates join the human when the human starts a game and pick flowers for the team', () => {
    const sim = new Sim(buildWorld(), 8);
    const ai = new AIDirector(sim, 12);
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, teammates: 2, rivals: 0 });
    // Walk the human to the marker; teammates follow.
    run(sim, 6, () => {
      human.input = { ...emptyInput(), move: v(0, -1) };
      ai.update(DT);
    });
    human.pos = { ...sim.world.marker, z: sim.world.marker.z + 1 };
    human.input = { ...emptyInput(), interact: true };
    sim.step(DT);
    expect(sim.game?.claimants.length).toBe(3);
    human.input = emptyInput();
    human.pos = { ...sim.world.arenaCenter, x: 3 }; // stays inside so the game does not time out
    run(sim, 60, () => ai.update(DT));
    const teamPicks = sim.players.filter((p) => !p.isHuman).reduce((n, p) => n + p.stats.picked, 0);
    expect(teamPicks).toBeGreaterThan(5);
  });
});
