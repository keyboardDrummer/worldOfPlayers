import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { populate } from '../src/sim/roster';
import { Sim, emptyInput } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { Guest, makeSnapshot } from '../src/net';

describe('multiplayer snapshots', () => {
  it("a guest's mirror matches the host's game", () => {
    const world = new World(11);
    const host = new Sim(world, 2);
    const ai = new AIDirector(host, 3);
    const me = populate(host, ai, { humanName: 'Host', humanSkills: { sight: 4, sixthSense: 4, running: 4 }, bots: 3 });
    const c = host.hunts[0].arena.center;
    me.pos = { ...c, x: c.x + 1 };
    me.input = { ...emptyInput(), interact: true };
    host.step(1 / 60);
    // A pigeon shoot runs too.
    const shooter = host.addPlayer({ name: 'S', color: 0, skills: { sight: 4, sixthSense: 4, running: 4 }, pos: { ...host.ranges[0].arena.center } });
    shooter.input = { ...emptyInput(), interact: true };
    host.step(1 / 60);
    shooter.input = emptyInput();
    for (let i = 0; i < 600; i++) {
      ai.update(1 / 60);
      host.step(1 / 60);
    }
    const mirror = new Sim(new World(11));
    const guest = new Guest();
    // Through JSON, like the network.
    guest.apply(mirror, JSON.parse(JSON.stringify(makeSnapshot(host))));
    guest.smooth(mirror, 10);
    expect(mirror.hunts[0].game?.startedBy).toBe(me.id);
    expect(mirror.hunts.map((h) => h.arena)).toEqual(host.hunts.map((h) => h.arena));
    expect(mirror.totems).toEqual(host.totems);
    expect(mirror.fields.map((f) => f.arena)).toEqual(host.fields.map((f) => f.arena));
    expect(mirror.players.map((p) => [p.id, p.name, p.prestige])).toEqual(host.players.map((p) => [p.id, p.name, p.prestige]));
    expect(mirror.players[1].pos.x).toBeCloseTo(host.players[1].pos.x, 3);
    expect(mirror.flowers.length).toBe(host.flowers.length);
    expect(mirror.ranges.map((r) => r.arena)).toEqual(host.ranges.map((r) => r.arena));
    expect(mirror.ranges[0].game?.startedBy).toBe(shooter.id);
    expect(mirror.pigeons.length).toBe(host.pigeons.length);
    expect(mirror.pigeons.length).toBeGreaterThan(0);
    expect(mirror.events.at(-1)?.seq).toBe(host.events.at(-1)?.seq);
    // The same world is generated from the seed.
    expect(mirror.world.terrainAt(10, 20)).toBe(host.world.terrainAt(10, 20));
  });
});
