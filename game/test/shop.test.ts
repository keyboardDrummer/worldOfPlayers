import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { COSMETICS, PRICE_BASE, cosmetic, price, sanitizeWardrobe } from '../src/sim/cosmetics';
import { populate } from '../src/sim/roster';
import { PRESTIGE_PER_FLOWER, SHOP_COUNT, Sim, emptyInput } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { Guest, makeSnapshot } from '../src/net';

const world = new World(7);
const build = { sight: 4, sixthSense: 4, running: 4 };
const DT = 1 / 30;

function setup(coins = 0) {
  const sim = new Sim(world, 3);
  const shop = sim.shops[0];
  const p = sim.addPlayer({ name: 'A', color: 0, skills: build, pos: { ...shop.pos, x: shop.pos.x + 1 }, wardrobe: { coins, owned: [], outfit: {} } });
  return { sim, p };
}

const act = (sim: Sim, p: ReturnType<typeof setup>['p'], input: Partial<ReturnType<typeof emptyInput>>) => {
  p.input = { ...emptyInput(), ...input };
  sim.step(DT);
};

describe('cosmetics shop', () => {
  it('there are shops spread over the map', () => {
    const sim = new Sim(world, 3);
    expect(sim.shops).toHaveLength(SHOP_COUNT);
    for (const s of sim.shops) expect(world.blocked(s.pos)).toBe(false);
  });

  it('earning Prestige pays as many coins', () => {
    const sim = new Sim(world, 3);
    const p = sim.addPlayer({ name: 'A', color: 0, skills: build });
    sim.award(p, PRESTIGE_PER_FLOWER);
    expect(p.prestige).toBe(PRESTIGE_PER_FLOWER);
    expect(p.coins).toBe(PRESTIGE_PER_FLOWER);
  });

  it('prices grow exponentially with the tier and with what you own', () => {
    const c = (tier: number) => COSMETICS.find((x) => x.tier === tier)!;
    expect(price(c(0), 0)).toBe(PRICE_BASE);
    expect(price(c(3), 0)).toBe(PRICE_BASE * 8);
    expect(price(c(0), 5) / price(c(0), 4)).toBeCloseTo(1.2, 1);
  });

  it('the living cannot shop; a ghost at a shop can', () => {
    const { sim, p } = setup(1000);
    expect(sim.shopAt(p)).toBeUndefined();
    act(sim, p, { buy: 'beanie' });
    expect(p.owned).toEqual([]);
    p.ghost = true;
    expect(sim.shopAt(p)).toBe(sim.shops[0]);
    act(sim, p, { buy: 'beanie' });
    expect(p.owned).toEqual(['beanie']);
    expect(p.outfit.hat).toBe('beanie');
    expect(p.coins).toBe(1000 - PRICE_BASE);
    expect(sim.events.some((e) => e.type === 'buy' && e.involves[0] === p.id)).toBe(true);
  });

  it('buying needs enough coins, and each item is bought once', () => {
    const { sim, p } = setup(30);
    p.ghost = true;
    act(sim, p, { buy: 'crown' });
    expect(p.owned).toEqual([]);
    act(sim, p, { buy: 'beanie' });
    act(sim, p, { buy: 'beanie' });
    expect(p.owned).toEqual(['beanie']);
    expect(p.coins).toBe(5);
  });

  it('the next item costs more once you own one', () => {
    const { sim, p } = setup(1000);
    p.ghost = true;
    const before = sim.priceFor(p, 'scarf');
    act(sim, p, { buy: 'beanie' });
    expect(sim.priceFor(p, 'scarf')).toBeGreaterThan(before);
  });

  it('owned items can be put on and taken off at a shop, one per slot', () => {
    const { sim, p } = setup(1000);
    p.ghost = true;
    act(sim, p, { buy: 'beanie' });
    act(sim, p, { buy: 'top-hat' });
    expect(p.outfit.hat).toBe('top-hat');
    act(sim, p, { wear: 'beanie' });
    expect(p.outfit.hat).toBe('beanie');
    act(sim, p, { wear: 'beanie' });
    expect(p.outfit.hat).toBeUndefined();
    act(sim, p, { wear: 'crown' }); // not owned
    expect(p.outfit.hat).toBeUndefined();
  });

  it('a stored wardrobe is cleaned up: unknown items dropped, worn only if owned', () => {
    const w = sanitizeWardrobe({ coins: -5, owned: ['beanie', 'nope', 'beanie', 3], outfit: { hat: 'beanie', face: 'monocle', neck: 'beanie' } });
    expect(w).toEqual({ coins: 0, owned: ['beanie'], outfit: { hat: 'beanie' } });
    expect(cosmetic('nope')).toBeUndefined();
  });

  it('ghost bots with coins go shopping before they revive', () => {
    const sim = new Sim(world, 5);
    const ai = new AIDirector(sim, 9);
    populate(sim, ai, { humanName: 'H', humanSkills: build, bots: 3 });
    const bot = sim.players[1];
    bot.coins = 500;
    bot.ghost = true;
    // Right between a shop and a revival totem: the shop is on the way.
    const shop = sim.shops[0];
    const totem = sim.totems.find((t) => t.kind === 'revive')!;
    totem.pos = { ...shop.pos, x: shop.pos.x - 15 };
    bot.pos = { ...shop.pos, x: shop.pos.x + 12 };
    for (let t = 0; t < 30 && bot.owned.length === 0; t += DT) {
      ai.update(DT);
      sim.step(DT);
    }
    expect(bot.owned.length).toBe(1);
    expect(Object.values(bot.outfit)).toContain(bot.owned[0]);
  });

  it('a guest sees the shops, coins and clothes', () => {
    const { sim, p } = setup(1000);
    p.ghost = true;
    act(sim, p, { buy: 'red-cape' });
    const mirror = new Sim(world);
    new Guest().apply(mirror, JSON.parse(JSON.stringify(makeSnapshot(sim))));
    expect(mirror.shops).toEqual(sim.shops);
    const q = mirror.player(p.id)!;
    expect([q.coins, q.owned, q.outfit]).toEqual([p.coins, p.owned, p.outfit]);
  });
});
