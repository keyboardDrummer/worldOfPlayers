import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import {
  SITE_FAR,
  SITE_NEAR,
  SITES,
  takings,
} from '../src/sim/keepers';
import { Rng, Vec2 } from '../src/sim/math';
import { populate, worldOptionsFor } from '../src/sim/roster';
import { Sim } from '../src/sim/sim';
import { Shack, SHOP_UPKEEP, SHOP_UPKEEP_EVERY } from '../src/sim/shacks';
import { World } from '../src/sim/world';
import { zoneOf } from '../src/sim/zones';

/**
 * The cobbler economy of the start zone (see balanceGuide.md): with three cobblers in good spots, building one pays back its cost
 * and upkeep over the time lightning leaves it standing; with four, it does not.
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const DT = 1 / 20;
const WARMUP = 300;
const MEASURE = Number(env.COBBLER_SECONDS ?? 2400);

interface Run {
  /** What they asked on average, against the usual price: their builders set the prices. */
  price: number;
  /** Builder's coins per minute, per cobbler. */
  sharePerMinute: number;
  /** Minutes a cobbler stood, per lightning strike that burned one. */
  lifeMinutes: number;
  burned: number;
  /** Share of the living's time in bought boots. */
  booted: number;
}

function run(cobblers: number, seed: number): Run {
  const sim = new Sim(new World(seed, undefined, zoneOf('start')), seed + 1, worldOptionsFor(40));
  const ai = new AIDirector(sim, seed + 2);
  populate(sim, ai, { humanName: 'H', humanSkills: { sight: 4, sixthSense: 4, running: 4 }, bots: 39 });
  // Only our cobblers: the bots build none of their own here.
  for (const b of ai.brains) {
    b.shortages = () => [];
    b.keeper.roads = false;
  }
  const owners = ai.brains.slice(0, cobblers).map((b) => b.player);
  const rng = new Rng(seed + 3);
  /** A good spot: like a bot, it looks at some places close to games, and takes the one with the most customers that are not closer to another cobbler. */
  const goodSpot = (owner: number): Vec2 => {
    const games = [...sim.ranges, ...sim.fields].map((g) => g.arena);
    let best: { at: Vec2; earns: number } | undefined;
    for (let i = 0; i < SITES * 5 && (i < SITES || !best); i++) {
      const at = sim.world.findLand(rng, rng.pick(games).center, SITE_NEAR, SITE_FAR);
      if (sim.inArena(at) || sim.spotProblem(at, 'boots')) continue;
      const earns = takings(sim, 'boots', at, 1, owner);
      if (!best || earns > best.earns) best = { at, earns };
    }
    if (!best) throw new Error('no room for a cobbler near any game');
    return best.at;
  };
  const place = (i: number) => sim.placeShack('boots', goodSpot(owners[i].id), 0, owners[i]);
  const standing: Shack[] = owners.map((_, i) => place(i));
  let earned = 0;
  let shackSeconds = 0;
  let price = 0;
  let burned = 0;
  let booted = 0;
  let alive = 0;
  const steps = Math.round((WARMUP + MEASURE) / DT);
  for (let i = 0; i < steps; i++) {
    ai.update(DT);
    sim.step(DT);
    const measuring = i * DT >= WARMUP;
    if (measuring)
      for (const p of sim.players) {
        if (p.ghost) continue;
        alive++;
        if (p.boots !== 'plain') booted++;
      }
    standing.forEach((s, k) => {
      if (sim.shacks.includes(s)) {
        if (measuring) {
          shackSeconds += DT;
          price += s.price * DT;
        }
        return;
      }
      // Burned down: count what it sold, and its builder builds it again somewhere else.
      if (measuring) {
        burned++;
        earned += s.earned;
      }
      standing[k] = place(k);
    });
    if (i * DT < WARMUP) for (const s of standing) s.earned = 0;
  }
  for (const s of standing) earned += s.earned;
  return {
    price: price / shackSeconds,
    sharePerMinute: earned / (shackSeconds / 60),
    lifeMinutes: shackSeconds / 60 / Math.max(1, burned),
    burned,
    booted: booted / Math.max(1, alive),
  };
}

/**
 * One game, for scripts/tune-cobblers.mjs (npm run tune:cobblers), which plays several at the same time and adds them up.
 * COBBLERS: how many there are; SEED: which game.
 */
describe.runIf(env.COBBLERS)('cobbler economy in the start zone', () => {
  it('plays one game', () => {
    const r = run(Number(env.COBBLERS), Number(env.SEED ?? 3));
    console.log(`RESULT ${JSON.stringify({ ...r, upkeep: (SHOP_UPKEEP * 60) / SHOP_UPKEEP_EVERY })}`);
    expect(r.sharePerMinute).toBeGreaterThan(0);
  }, 600_000);
});
