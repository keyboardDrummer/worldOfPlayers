import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { Rng } from '../src/sim/math';
import { PUBLIC_PLAYERS, balanceBots, populate, worldOptionsFor } from '../src/sim/roster';
import { Sim, SimCounters } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { BUILD_ID, Guest, SessionMeta, Snapshot, publicPeerId, wireState } from '../src/net';
import { Reassembler, frameBytes, frames } from '../src/wire';
import { WireState, diff, patch, toWire } from '../src/sync';
import { Candidate, hostScore, succession } from '../src/quality';
import { carryOn } from '../src/session';

const skills = { sight: 4, sixthSense: 4, running: 4 };

function publicGame(seed = 5) {
  const sim = new Sim(new World(seed), seed + 1, worldOptionsFor(PUBLIC_PLAYERS));
  const ai = new AIDirector(sim, seed + 2);
  const me = populate(sim, ai, { humanName: 'Host', humanSkills: skills, bots: PUBLIC_PLAYERS - 1 });
  const meta: SessionMeta = { host: 'h', humans: { h: me.id }, succession: [], crowd: PUBLIC_PLAYERS, record: {} };
  return { sim, ai, me, meta };
}

const run = (sim: Sim, ai: AIDirector, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) {
    ai.update(1 / 60);
    sim.step(1 / 60);
  }
};

/** Through the wire: framed, reassembled, parsed. */
function transmit(msg: unknown) {
  const asm = new Reassembler();
  let out: unknown;
  for (const f of frames(msg)) out = asm.push(f instanceof Uint8Array ? f.slice().buffer : f) ?? out;
  return out;
}

describe('wire framing', () => {
  it('splits big messages into pieces under 16 kB and puts them back together', () => {
    const big = { names: Array.from({ length: 3000 }, (_, i) => `Zoë ${i} 🌸`) };
    const fs = frames(big);
    expect(fs.length).toBeGreaterThan(1);
    for (const f of fs) expect(typeof f === 'string' ? f.length : f.byteLength).toBeLessThanOrEqual(16000);
    expect(transmit(big)).toEqual(big);
    expect(transmit({ t: 'input', x: 1 })).toEqual({ t: 'input', x: 1 });
  });
});

describe('state sync', () => {
  it('a guest that applies the changes has exactly what the host sent', () => {
    const { sim, ai, meta } = publicGame();
    let prev: WireState = {};
    const mirror: WireState = {};
    const rng = new Rng(9);
    for (let k = 0; k < 120; k++) {
      run(sim, ai, 0.25);
      // Humans come and go, and the AI keeps the crowd at its size.
      if (k % 30 === 10) {
        const p = sim.addPlayer({ name: `G${k}`, color: 0, skills, isHuman: true });
        meta.humans[`g${k}`] = p.id;
        balanceBots(sim, ai, PUBLIC_PLAYERS, rng);
      }
      if (k % 30 === 25) {
        const [client, id] = Object.entries(meta.humans).find(([c]) => c !== 'h')!;
        delete meta.humans[client];
        sim.removePlayer(id);
        balanceBots(sim, ai, PUBLIC_PLAYERS, rng);
      }
      const cur = wireState(sim, meta, ai);
      patch(mirror, transmit(diff(prev, cur)) as ReturnType<typeof diff>);
      expect(mirror).toEqual(cur);
      prev = cur;
    }
    expect(sim.players.length).toBe(PUBLIC_PLAYERS);
  });

  it('changes are much smaller than the whole state', () => {
    const { sim, ai, meta } = publicGame(8);
    run(sim, ai, 60);
    const a = wireState(sim, meta, ai);
    run(sim, ai, 0.1);
    const b = wireState(sim, meta, ai);
    const full = frameBytes(frames({ t: 'f', s: 1, w: b }));
    const delta = frameBytes(frames({ t: 'd', s: 2, w: diff(a, b) }));
    // eslint-disable-next-line no-console
    console.log(`${PUBLIC_PLAYERS} players: whole state ${full} bytes, one update ${delta} bytes`);
    expect(delta).toBeLessThan(full / 3);
  });
});

describe('public games', () => {
  it('keep the crowd at its size: one AI player less for each human', () => {
    const { sim, ai } = publicGame();
    const rng = new Rng(3);
    for (let i = 0; i < 5; i++) sim.addPlayer({ name: `H${i}`, color: 0, skills, isHuman: true });
    balanceBots(sim, ai, PUBLIC_PLAYERS, rng);
    expect(sim.players.length).toBe(PUBLIC_PLAYERS);
    expect(sim.players.filter((p) => !p.isHuman).length).toBe(PUBLIC_PLAYERS - 6);
    expect(ai.brains.length).toBe(PUBLIC_PLAYERS - 6);
    for (const p of sim.players.filter((q) => q.isHuman && q.name.startsWith('H'))) sim.removePlayer(p.id);
    balanceBots(sim, ai, PUBLIC_PLAYERS, rng);
    expect(sim.players.length).toBe(PUBLIC_PLAYERS);
    expect(new Set(sim.players.map((p) => p.name)).size).toBe(PUBLIC_PLAYERS);
    run(sim, ai, 5);
  });

  it('are separate per build of the game, under valid PeerJS ids', () => {
    expect(publicPeerId(3)).toContain(BUILD_ID);
    expect(publicPeerId(3)).not.toBe(publicPeerId(4));
    expect(publicPeerId(12)).toMatch(/^[A-Za-z0-9]+(?:[ _-][A-Za-z0-9]+)*$/);
  });

  it("a guest's copy of the game can carry on as the host", () => {
    const { sim, ai, meta } = publicGame(13);
    const guestPlayer = sim.addPlayer({ name: 'Guest', color: 0, skills, isHuman: true });
    meta.humans.g = guestPlayer.id;
    balanceBots(sim, ai, PUBLIC_PLAYERS, new Rng(1));
    run(sim, ai, 45);
    // The guest's copy, through the wire.
    const mirror = new Sim(new World(13));
    const guest = new Guest();
    guest.attach(mirror);
    guest.apply(mirror, transmit(wireState(sim, meta, ai)) as Snapshot);
    const w = transmit(wireState(sim, meta, ai)) as WireState;
    const me = mirror.player(guestPlayer.id)!;
    guest.snapToTargets(mirror);
    const ai2 = carryOn(mirror, me, w.meta as SessionMeta, w.counters as SimCounters, w.bots as never);
    expect(ai2.brains.length).toBe(PUBLIC_PLAYERS - 2);
    // The same personalities (rounded on the way).
    expect(ai2.brains.map((b) => b.personality.role)).toEqual(ai.brains.map((b) => b.personality.role));
    ai2.brains.forEach((b, i) => expect(b.personality.reflex ?? 0.7).toBeCloseTo(ai.brains[i].personality.reflex ?? 0.7, 1));
    const lastSeq = mirror.events.at(-1)!.seq;
    const before = new Set(mirror.players.map((p) => p.id));
    run(mirror, ai2, 60);
    // New ids and event numbers carry on after the old host's.
    const unique = (ids: number[]) => new Set(ids).size === ids.length;
    expect(unique(mirror.players.map((p) => p.id))).toBe(true);
    expect(unique(mirror.flowers.map((f) => f.id))).toBe(true);
    expect(unique(mirror.pigeons.map((p) => p.id))).toBe(true);
    expect(mirror.events.filter((e) => e.seq <= lastSeq && e.t > 45.1).length).toBe(0);
    expect(mirror.players.every((p) => before.has(p.id))).toBe(true);
    // The AI is still playing: someone earned Prestige after the switch.
    expect(mirror.players.some((p) => p.prestige > (sim.player(p.id)?.prestige ?? 0))).toBe(true);
  });
});

describe('host choice', () => {
  const base: Candidate = { fps: 60, hidden: false, cores: 8, mobile: false, rtt: 40, age: 120, trouble: 0 };
  it('prefers a fast, visible, wired browser', () => {
    expect(hostScore({ ...base, hidden: true })).toBe(0);
    expect(hostScore(base)).toBeGreaterThan(hostScore({ ...base, fps: 30 }));
    expect(hostScore(base)).toBeGreaterThan(hostScore({ ...base, mobile: true }));
    expect(hostScore(base)).toBeGreaterThan(hostScore({ ...base, cellular: true }));
    expect(hostScore(base)).toBeGreaterThan(hostScore({ ...base, trouble: 1 }));
    expect(hostScore(base)).toBeGreaterThan(hostScore({ ...base, age: 5 }));
    const order = succession(
      new Map<string, Candidate>([
        ['phone', { ...base, mobile: true }],
        ['desk', base],
        ['away', { ...base, hidden: true }],
        ['slow', { ...base, fps: 25 }],
      ]),
    );
    expect(order).toEqual(['desk', 'phone', 'slow']);
  });
});

it('rounded wire state stays close to the real numbers', () => {
  const w = toWire({ a: 1.23456, b: [2, { c: -0.005 }], d: 7 });
  expect(w).toEqual({ a: 1.23, b: [2, { c: 0 }], d: 7 });
});
