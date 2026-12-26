import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { populate, worldOptionsFor } from '../src/sim/roster';
import {
  isShop,
  SHACK_COST,
  ShackKind,
  SHOP_UPKEEP,
  SHOP_UPKEEP_EVERY,
} from '../src/sim/shacks';
import { Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { zoneOf } from '../src/sim/zones';

/**
 * What contracts do to a zone: plays a game with bots that post and take them, or (BOT_CONTRACTS=0) do not, and
 * prints one line of numbers. Too slow for every test run; scripts/contract-effects.mjs plays many games both ways:
 * node scripts/contract-effects.mjs warzone 1,2,3,4
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const DT = 1 / 20;
const WARMUP = 420;
const MEASURE = Number(env.MEASURE ?? 1800);

describe.runIf(env.CONTRACT_ZONE)('what contracts do', () => {
  it('measure', () => {
    const seed = Number(env.SEED ?? 3);
    const sim = new Sim(new World(seed, undefined, zoneOf(env.CONTRACT_ZONE)), seed + 1, worldOptionsFor(40));
    const ai = new AIDirector(sim, seed + 2);
    if (env.BOT_CONTRACTS === '0') ai.contractsOn = false;
    populate(sim, ai, { humanName: 'H', humanSkills: { sight: 4, sixthSense: 4, running: 4 }, bots: 39 });
    const n: Record<string, number> = { minutes: MEASURE / 60, earned: 0, deaths: 0, ghostTime: 0, shackMinutes: 0, lost: 0, builderShare: 0, built: 0 };
    let on = false;
    const award = sim.award.bind(sim);
    sim.award = (p, c) => {
      if (on) n.earned += c;
      award(p, c);
    };
    // What creators pay protectors, less the stakes they get from those who fail.
    const s = sim as unknown as { payProtector: (o: { held: number }, i: number) => void };
    const pay = s.payProtector.bind(sim);
    s.payProtector = (o, i) => {
      const was = o.held;
      pay(o, i);
      if (on) add('protectionCost', was - o.held);
    };
    const add = (k: string, x = 1) => (n[k] = (n[k] ?? 0) + x);
    /** The shops with a protector a moment ago. */
    let guarded = new Set<number>();
    let had = new Map<number, { kind: ShackKind; earned: number }>();
    let seq = 0;
    for (let t = 0; t < WARMUP + MEASURE; t += DT) {
      on = t >= WARMUP;
      ai.update(DT);
      sim.step(DT);
      const now = new Map(sim.shacks.filter((s) => s.owner >= 0 && isShop(s.kind)).map((s) => [s.id, { kind: s.kind, earned: s.earned }]));
      if (on) {
        n.shackMinutes += (now.size * DT) / 60;
        for (const [id, s] of now) n.builderShare += s.earned - (had.get(id)?.earned ?? 0);
        for (const id of had.keys()) {
          if (now.has(id)) continue;
          n.lost++;
          if (guarded.has(id)) add('lostGuarded');
        }
        guarded = new Set(sim.contracts.filter((o) => o.takers.length && o.shack !== undefined && now.has(o.shack)).map((o) => o.shack!));
        add('guardedMinutes', (guarded.size * DT) / 60);
        for (const p of sim.players) if (p.ghost) n.ghostTime += DT / 60;
      }
      had = now;
      for (const e of sim.events) {
        if (e.seq <= seq) continue;
        seq = e.seq;
        if (!on) continue;
        if (e.type === 'kill') n.deaths++;
        if (e.type === 'build') n.built++;
        if (e.type === 'shackDown' && e.text.startsWith('Lightning')) add('burned');
        const kind = /protect/.test(e.text) ? 'Protect' : 'Kill';
        if (e.type === 'contract' || e.type === 'contractTaken' || e.type === 'contractDone' || e.type === 'contractLost') add(e.type + kind);
        if (e.type === 'contractLost') add('protectionCost', -Number(/: (\d+) coins/.exec(e.text)![1]));
      }
    }
    console.log(`RESULT ${JSON.stringify({ ...n, cost: SHACK_COST, upkeep: (SHOP_UPKEEP * 60) / SHOP_UPKEEP_EVERY })}`);
    expect(n.shackMinutes).toBeGreaterThan(0);
  }, 900_000);
});
