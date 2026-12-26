import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { populate, worldOptionsFor } from '../src/sim/roster';
import {
  isShop,
  SHACK_COST,
  ShackKind,
  SHACKS,
  SHOP_UPKEEP,
  SHOP_UPKEEP_EVERY,
} from '../src/sim/shacks';
import { Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { zoneOf } from '../src/sim/zones';

/**
 * How many shacks of each kind pay their builders back in a zone (truth S2 in balanceGuide.md), with 40 bots that build,
 * wreck and shop as they always do. Too slow for every test run:
 * SHACK_ZONE=start npx vitest run test/shackIncome.test.ts --reporter verbose   (SEEDS=3,5,7: which games)
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const DT = 1 / 20;
/** Bots need this long to earn and build the first ones (seconds). */
const WARMUP = 420;
const MEASURE = 1800;

describe.runIf(env.SHACK_ZONE)('what shacks earn', () => {
  it('measure: how many of each kind pay', () => {
    const seeds = (env.SEEDS ?? '3,5,7').split(',').map(Number);
    /** Per kind: coins spent at those that players built, minutes they stood (added up), and how many were lost. */
    const of = new Map<ShackKind, { sales: number; earned: number; minutes: number; lost: number }>();
    for (const { id } of SHACKS) if (isShop(id)) of.set(id, { sales: 0, earned: 0, minutes: 0, lost: 0 });
    for (const seed of seeds) {
      const sim = new Sim(new World(seed, undefined, zoneOf(env.SHACK_ZONE)), seed + 1, worldOptionsFor(40));
      const ai = new AIDirector(sim, seed + 2);
      populate(sim, ai, { humanName: 'H', humanSkills: { sight: 4, sixthSense: 4, running: 4 }, bots: 39 });
      /** The shacks that stood a moment ago, with their sales by then. */
      let had = new Map<number, { kind: ShackKind; sales: number; earned: number }>();
      for (let t = 0; t < WARMUP + MEASURE; t += DT) {
        ai.update(DT);
        sim.step(DT);
        const now = new Map(sim.shacks.filter((s) => s.owner >= 0 && isShop(s.kind)).map((s) => [s.id, { kind: s.kind, sales: s.sales, earned: s.earned }]));
        if (t >= WARMUP) {
          for (const [id, s] of now) {
            const o = of.get(s.kind)!;
            o.minutes += DT / 60;
            o.sales += s.sales - (had.get(id)?.sales ?? 0);
            o.earned += s.earned - (had.get(id)?.earned ?? 0);
          }
          for (const [id, s] of had) if (!now.has(id)) of.get(s.kind)!.lost++;
        }
        had = now;
      }
    }
    const minutes = (seeds.length * MEASURE) / 60;
    for (const [kind, o] of of) {
      if (!o.minutes) continue;
      const spent = o.sales / minutes;
      const life = o.minutes / Math.max(1, o.lost);
      const pays = ((o.earned / minutes) * life) / (SHACK_COST + (SHOP_UPKEEP * 60 * life) / SHOP_UPKEEP_EVERY);
      console.log(`${env.SHACK_ZONE} ${kind}: ${spent.toFixed(0)} coins spent a minute, ${(o.minutes / minutes).toFixed(1)} standing, each lasts ${life.toFixed(1)} min: ${pays.toFixed(1)} pay`);
    }
    expect(of.get('boots')!.sales).toBeGreaterThan(0);
  }, 600_000);
});
