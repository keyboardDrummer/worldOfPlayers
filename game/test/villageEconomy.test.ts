import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { bestShop } from '../src/sim/keepers';
import { dist, Vec2, within } from '../src/sim/math';
import { populate, worldOptionsFor } from '../src/sim/roster';
import {
  isShop,
  Shack,
  SHACK_COST,
  SHOP_UPKEEP,
  SHOP_UPKEEP_EVERY,
} from '../src/sim/shacks';
import { VILLAGE_LINK, villages } from '../src/sim/shops';
import { Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { zoneOf } from '../src/sim/zones';

/**
 * How many villages there are in the start zone, and how they compete (truth V1 in balanceGuide.md): plays one game with 40 bots
 * and prints one line of numbers. Too slow for every test run; scripts/villages.mjs plays many games: npm run tune:villages
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const DT = 1 / 20;
const WARMUP = 420;
const MEASURE = Number(env.MEASURE ?? 1800);

describe.runIf(env.VILLAGES)('villages in the start zone', () => {
  it('plays one game', () => {
    const seed = Number(env.SEED ?? 3);
    const zone = { ...zoneOf(env.ZONE ?? 'start') };
    if (env.VILLAGES === 'off') zone.villages = false;
    Object.assign(zone, JSON.parse(env.SET ?? '{}'));
    const sim = new Sim(new World(seed, undefined, zone), seed + 1, worldOptionsFor(40));
    const ai = new AIDirector(sim, seed + 2);
    populate(sim, ai, { humanName: 'H', humanSkills: { sight: 4, sixthSense: 4, running: 4 }, bots: 39 });
    if (env.KITES === 'off') for (const b of ai.brains) b.kiter.on = false;
    if (env.ROADS === 'off') for (const b of ai.brains) b.keeper.roads = false;
    const n: Record<string, number> = {};
    const add = (k: string, x = 1) => (n[k] = (n[k] ?? 0) + x);
    /** What each village sold, by the id of its oldest shop. */
    const sold = new Map<number, number>();
    let had = new Map<number, { sales: number; earned: number; kind: string }>();
    let on = false;
    const award = sim.award.bind(sim);
    sim.award = (p, c) => {
      if (on) add('income', c);
      award(p, c);
    };
    const kill = sim.kill.bind(sim);
    sim.kill = (p, by, weapon) => {
      if (on && weapon === 'lightning') add('struck');
      kill(p, by, weapon);
    };
    // Which storm burns down how many shops.
    let bolt: string | undefined;
    const lightning = sim.lightning.bind(sim);
    sim.lightning = (pos) => {
      bolt = sim.storms.find((s) => s.strike?.pos === pos)?.kind;
      lightning(pos);
      bolt = undefined;
    };
    const hitShack = sim.hitShack.bind(sim);
    sim.hitShack = (s, ...rest) => {
      hitShack(s, ...rest);
      if (on && bolt && isShop(s.kind) && s.owner >= 0 && !sim.shacks.includes(s)) add(`burned ${bolt}`);
    };
    const log = sim.log.bind(sim);
    sim.log = (type, ...rest) => {
      if (on && (type === 'glass' || type === 'kite' || type === 'lightning' || type === 'upkeepLow')) add(type);
      log(type, ...rest);
    };
    /** Whether a road leads to a place: one of its ends is there. */
    const roadTo = (c: Vec2) => sim.roads.roads.some((r) => within(r.from.pos, c, VILLAGE_LINK) || within(r.to.pos, c, VILLAGE_LINK));
    /** The shop each bot is on its way to, to see when it sets out for one. */
    const trips = new Map<number, Shack | undefined>();
    const tripOf = (b: unknown) => {
      const t = b as { shopTarget?: { shop: Shack } | null; armTarget?: { shack: Shack } | null; shoeTarget?: { shack: Shack } | null };
      return t.shoeTarget?.shack ?? t.armTarget?.shack ?? t.shopTarget?.shop;
    };
    const trip = (from: Vec2, to: Shack) => {
      add('trips');
      if (roadTo(to.pos)) add('tripsToRoad');
      const way = sim.roads.route(from, to.pos);
      if (!way) return;
      add('tripsByRoad');
      add('saved', dist(from, to.pos) - way.length);
      // Whether it would have gone to another shop of the kind without roads.
      const net = sim.roads;
      net.route = () => null;
      if (bestShop(sim, from, to.kind)?.shop !== to) add('drawn');
      delete (net as { route?: unknown }).route;
    };
    let seq = 0;
    const secs = MEASURE;
    for (let t = 0, i = 0; t < WARMUP + MEASURE; t += DT, i++) {
      on = t >= WARMUP;
      ai.update(DT);
      sim.step(DT);
      for (const e of sim.events) {
        if (e.seq <= seq) continue;
        seq = e.seq;
        if (on && e.type === 'upkeepOut') add(e.text.includes('waypoint') ? 'waypointsOut' : 'shopsOut');
        if (!on || (e.type !== 'kill' && e.type !== 'shackDown')) continue;
        add(e.type);
        const [by, q] = e.involves.map((id) => sim.player(id));
        // (Lightning involves only the owner.)
        if (e.type === 'shackDown' && q !== by && e.involves.length > 1 && by?.quest?.kind === 'devil') add('devilWrecks');
        if (e.type === 'kill' && by && by.quest?.kind === 'devil') {
          add('devilKills');
          if (by.village && q?.village && by.village !== q.village) add('villageKills');
        }
      }
      for (const b of ai.brains) {
        const to = tripOf(b);
        if (on && to && trips.get(b.player.id) !== to && !b.player.ghost) trip(b.player.pos, to);
        trips.set(b.player.id, to);
        if (on && !b.player.ghost && sim.roads.on(b.player.pos)) add(to ? 'shoppersOnRoad' : 'othersOnRoad', DT / secs);
      }
      if (i % 20) continue;
      if (on && zone.war) {
        const living = sim.players.filter((p) => !p.ghost);
        add('ghosts', (sim.players.length - living.length) / secs);
        add('sided', sim.players.filter((p) => p.village).length / secs);
        for (const b of ai.brains) if (b.mode === 'defend' && !b.player.ghost) add('defending', 1 / secs);
        for (const b of ai.brains) if (b.raid && !b.player.ghost) add('packed', 1 / secs);
        const sides = new Map<string, number>();
        for (const p of sim.players) if (p.village) sides.set(p.village, (sides.get(p.village) ?? 0) + 1);
        const sizes = [...sides.values()].sort((a, b) => b - a);
        if (sizes.length > 1) {
          add('big', sizes[0]);
          add('second', sizes[1]);
          add('sides');
        }
      }
      const shops = sim.shacks.filter((s) => s.owner >= 0 && isShop(s.kind));
      const now = new Map(shops.map((s) => [s.id, { sales: s.sales, earned: s.earned, kind: s.kind }]));
      if (on) {
        const vs = villages(sim.shacks);
        const inVillage = new Set(vs.flatMap((v) => v.shops.map((s) => s.id)));
        add('villages', vs.length / secs);
        add(`has${Math.min(4, vs.length)}`, 1 / secs);
        add('towns', sim.shacks.filter((x) => x.kind === 'town').length / secs);
        add('named', vs.filter((v) => v.name).length / secs);
        add('roadTowns', vs.filter((v) => roadTo(v.center)).length / secs);
        add('owners', new Set(vs.map((v) => v.owner)).size / secs);
        add('shops', shops.length / secs);
        add('lone', (shops.length - inVillage.size) / secs);
        add('roads', sim.roads.roads.length / secs);
        for (const s of sim.storms) {
          const { moves } = sim.pull(s);
          const n = sim.fliers(s).length;
          const each = sim.storms.filter((x) => x.kind === s.kind).length;
          if (n) add(`${moves ? 'pulled' : 'stuck'} ${s.kind}`, 1 / secs / each);
          if (moves) add(`crew ${s.kind}`, n);
          if (moves) add(`crews ${s.kind}`);
        }
        add('waypoints', sim.shacks.filter((s) => s.kind === 'waypoint').length / secs);
        for (const p of sim.players) if (!p.ghost && !p.ride && sim.roads.on(p.pos)) add('onRoad', 1 / secs);
        for (const p of sim.players) if (!p.ghost && p.boots !== 'plain') add('booted', 1 / secs / 40);
        if (vs.length >= 3) {
          add('closest', Math.min(...vs.flatMap((v, i) => vs.slice(0, i).map((x) => dist(x.center, v.center)))));
          add('closests');
        }
        for (const v of vs) {
          const others = vs.filter((x) => x !== v).map((x) => dist(x.center, v.center));
          if (others.length) {
            add('gap', Math.min(...others));
            add('gaps');
          }
        }
        for (const s of shops) {
          const was = had.get(s.id);
          add('sales', s.sales - (was?.sales ?? 0));
          add('earned', s.earned - (was?.earned ?? 0));
          add(`price ${s.kind}`, s.price);
          add(`stood ${s.kind}`);
          add(`sales ${s.kind}`, s.sales - (was?.sales ?? 0));
          add(`earned ${s.kind}`, s.earned - (was?.earned ?? 0));
          const v = vs.find((x) => x.shops.includes(s));
          if (v) sold.set(v.id, (sold.get(v.id) ?? 0) + s.sales - (was?.sales ?? 0));
        }
        for (const [id, s] of had) if (!now.has(id)) add(`lost ${s.kind}`);
      }
      had = now;
      if (env.LOG && i % 1200 === 0)
        console.log(`${Math.round(t / 60)}: ${villages(sim.shacks).map((v) => `${v.name} [${v.shops.map((s) => `${s.kind}${s.owner === v.owner ? '' : '*'} ${s.price}`).join(', ')}]`).join(' | ')} + ${n.lone ?? 0}`);
    }
    // How much the biggest village sold, of all the villages.
    const all = [...sold.values()].sort((a, b) => b - a);
    // (Over the whole game, warming up included.)
    for (const [k, x] of Object.entries(ai.packs.stats)) n[`pack ${k}`] = x;
    n.top = all[0] / Math.max(1, all.reduce((a, b) => a + b, 0));
    console.log(`RESULT ${JSON.stringify({ ...n, minutes: secs / 60, cost: SHACK_COST, upkeep: (SHOP_UPKEEP * 60) / SHOP_UPKEEP_EVERY })}`);
    expect(n.shops).toBeGreaterThan(0);
  }, 900_000);
});
