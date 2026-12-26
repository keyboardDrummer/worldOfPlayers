import { describe, expect, it } from 'vitest';
import { AIDirector, BOT_PROTECT, BOT_TYPES } from '../src/sim/ai';
import { CONTRACT_MAX_COINS, ContractOrder, isContractOrder } from '../src/sim/contracts';
import { SHACK_HP, SHOP_UPKEEP } from '../src/sim/shacks';
import { emptyInput, Player, Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { Guest, makeSnapshot, sanitizeInput } from '../src/net';

const DT = 1 / 30;
const skills = { sight: 4, sixthSense: 4, running: 4 };
const world = new World(7);

function game() {
  const sim = new Sim(world, 3, { blooms: 0, mushrooms: 0, herds: 0, shootSpots: 0, ballFields: 0, crowns: 0 });
  const at = sim.findTotemSpot();
  const add = (name: string, dx: number, coins = 1000) => {
    const p = sim.addPlayer({ name, color: 0, skills, isHuman: true, pos: { x: at.x + dx, z: at.z } });
    p.coins = coins;
    return p;
  };
  const run = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) sim.step(DT);
  };
  const send = (p: Player, i: object) => {
    p.input = { ...emptyInput(), ...i };
    sim.step(DT);
    p.input = emptyInput();
  };
  /** Kills or wrecks through the same private rules a blow goes through. */
  const rules = sim as unknown as { kill: (q: Player, by: Player | undefined, how: string) => void; hitShack: (s: unknown, by?: Player, w?: string) => void };
  return { sim, at, add, run, send, rules };
}
const protect = (on: object, more: object = {}): ContractOrder => ({ kind: 'protect', pay: 60, stake: 100, minutes: 2, limit: 1, ...on, ...more });
const kill = (target: number, more: object = {}): ContractOrder => ({ kind: 'kill', target, pay: 200, stake: 0, minutes: 2, limit: 0, ...more });
const total = (sim: Sim) => sim.players.reduce((n, p) => n + p.coins + sim.setAside(p), 0);

describe('protect contracts', () => {
  function posted() {
    const g = game();
    const [a, b, c] = [g.add('A', 0), g.add('B', 3), g.add('C', -3)];
    const shack = g.sim.placeShack('melee', { x: g.at.x, z: g.at.z + 4 }, 0, a);
    g.send(a, { contract: protect({ shack: shack.id }) });
    return { ...g, a, b, c, shack, contract: g.sim.contracts[0] };
  }

  it('pays the taker over time, and gives the stake and the rest back at the end', () => {
    const { sim, a, b, c, run, send, contract } = posted();
    expect(a.coins).toBe(1000 - 120);
    run(30);
    send(b, { takeContract: contract.id });
    expect([b.coins, contract.takers]).toEqual([900, [b.id]]);
    // It is for one protector: nobody else can take it.
    send(c, { takeContract: contract.id });
    expect(c.coins).toBe(1000);
    run(30);
    expect(b.coins).toBeGreaterThanOrEqual(925);
    expect(b.coins).toBeLessThanOrEqual(930);
    run(65);
    expect(sim.contracts).toEqual([]);
    // It lasts from when it was made: 90 of its 120 seconds were protected.
    expect(b.coins).toBe(1089);
    // (And two minutes of upkeep for the shop.)
    expect(a.coins).toBe(1000 - 89 - 2 * SHOP_UPKEEP);
    expect(total(sim)).toBe(3000 - 2 * SHOP_UPKEEP);
  });

  it('when it is destroyed, the taker pays the creator', () => {
    const { sim, a, b, c, run, send, rules, shack, contract } = posted();
    send(b, { takeContract: contract.id });
    run(20);
    for (let i = 0; i < SHACK_HP; i++) rules.hitShack(shack, c, 'sword');
    expect(sim.contracts).toEqual([]);
    expect(b.coins).toBe(1000 - 100 + 20);
    expect(a.coins).toBe(1000 + 100 - 20);
    expect(sim.events.some((e) => e.type === 'contractLost')).toBe(true);
  });

  it('who hits the building is a danger the taker is paid to stop, and so is a devil close by', () => {
    const { sim, b, c, send, rules, shack, contract } = posted();
    send(b, { takeContract: contract.id });
    expect(sim.killPays(b, c)).toBe(false);
    rules.hitShack(shack, c, 'sword');
    expect(sim.killPays(b, c)).toBe(true);
    contract.attacker = undefined;
    c.quest = { kind: 'devil', until: sim.time + 60, count: 0 };
    expect(sim.killPays(b, c)).toBe(true);
  });

  it('protects a player too, but costs the taker nothing when the creator does the killing', () => {
    for (const byCreator of [false, true]) {
      const { sim, add, send, rules } = game();
      const [a, b, c, d] = [add('A', 0), add('B', 3), add('C', -3), add('D', 0.5)];
      send(a, { contract: protect({ target: d.id }) });
      send(b, { takeContract: sim.contracts[0].id });
      rules.kill(d, byCreator ? a : c, 'sword');
      expect([a.coins, b.coins]).toEqual(byCreator ? [1000, 1000] : [1100, 900]);
    }
  });

  it('is only for what is close by, except your own shop; the stake must be there', () => {
    const { sim, a, b, c, send, shack, contract } = posted();
    a.pos = { x: a.pos.x + 60, z: a.pos.z };
    c.pos = { x: c.pos.x - 60, z: c.pos.z };
    expect(sim.contractProblem(a, protect({ shack: shack.id }))).toBeNull();
    expect(sim.contractProblem(c, protect({ shack: shack.id }))).toBe('stand next to it');
    expect(sim.takeProblem(c, contract)).toBe('it is not here');
    b.coins = 99;
    send(b, { takeContract: contract.id });
    expect(contract.takers).toEqual([]);
  });

  it('a protector who leaves makes room for another; a creator who leaves ends it', () => {
    const { sim, a, b, c, run, send, contract } = posted();
    send(b, { takeContract: contract.id });
    run(30);
    sim.removePlayer(b.id);
    expect(b.coins).toBe(1030);
    send(c, { takeContract: contract.id });
    expect(contract.takers).toEqual([c.id]);
    sim.removePlayer(a.id);
    expect(sim.contracts).toEqual([]);
    expect(c.coins).toBe(1000);
    expect(a.coins).toBe(1000 - 30);
  });
});

describe('kill contracts', () => {
  it('hang on their creator; several take one, and the first to kill the target is paid', () => {
    const { sim, add, send, rules } = game();
    const [a, b, c, d] = [add('A', 0), add('B', 3), add('C', -3), add('D', 10)];
    send(a, { contract: kill(d.id) });
    const [contract] = sim.contracts;
    expect(a.coins).toBe(800);
    expect(sim.contractAt(contract)).toEqual(a.pos);
    send(b, { takeContract: contract.id });
    send(c, { takeContract: contract.id });
    expect(contract.takers).toEqual([b.id, c.id]);
    expect(sim.killPays(b, d)).toBe(true);
    // Q shows a hunter where the target is.
    send(b, { sense: true });
    expect(sim.foeCompasses(b)).toEqual([{ foe: d, kind: 'mark' }]);
    rules.kill(d, c, 'sword');
    expect([a.coins, b.coins, c.coins]).toEqual([800, 1000, 1200]);
    expect(sim.contracts).toEqual([]);
  });

  it('is not paid to someone who did not take it, and the reward comes back when the time is up', () => {
    const { sim, add, run, send, rules } = game();
    const [a, b, d] = [add('A', 0), add('B', 3), add('D', 10)];
    send(a, { contract: kill(d.id) });
    rules.kill(d, b, 'sword');
    expect(b.coins).toBe(1000);
    expect(sim.contracts.length).toBe(1);
    run(121);
    expect([a.coins, sim.contracts.length]).toEqual([1000, 0]);
  });

  it('is for someone you see, or whoever killed you last, wherever they are', () => {
    const { sim, add, rules } = game();
    const [a, d] = [add('A', 0), add('D', 10)];
    expect(sim.contractProblem(a, kill(a.id))).toBe('that is you');
    d.pos = { x: a.pos.x + 100, z: a.pos.z };
    expect(sim.contractProblem(a, kill(d.id))).toBe('you do not see them');
    rules.kill(a, d, 'sword');
    expect(sim.contractProblem(a, kill(d.id))).toBe('ghosts cannot make contracts');
    a.ghost = false;
    expect(sim.contractProblem(a, kill(d.id))).toBeNull();
    a.coins = 199;
    expect(sim.contractProblem(a, kill(d.id))).toBe('it takes 200 coins');
  });
});

describe('a limit on the players', () => {
  it('several protectors are each paid from when they took it, and nobody more can take it', () => {
    const { sim, at, add, run, send } = game();
    const [a, b, c, d] = [add('A', 0), add('B', 3), add('C', -3), add('D', 2)];
    const shack = sim.placeShack('melee', { x: at.x, z: at.z + 4 }, 0, a);
    send(a, { contract: protect({ shack: shack.id }, { limit: 2 }) });
    const [contract] = sim.contracts;
    expect(a.coins).toBe(1000 - 240);
    send(b, { takeContract: contract.id });
    run(60);
    send(c, { takeContract: contract.id });
    send(d, { takeContract: contract.id });
    expect(contract.takers).toEqual([b.id, c.id]);
    expect(d.coins).toBe(1000);
    run(65);
    expect(sim.contracts).toEqual([]);
    expect(b.coins).toBeGreaterThanOrEqual(1119);
    expect(c.coins).toBeGreaterThanOrEqual(1059);
    expect(c.coins).toBeLessThanOrEqual(1060);
    expect(total(sim)).toBe(4000 - 2 * SHOP_UPKEEP);
  });

  it('when it is destroyed, each protector pays; one who left does not, and their place is free again', () => {
    const { sim, at, add, run, send, rules } = game();
    const [a, b, c, d, e] = [add('A', 0), add('B', 3), add('C', -3), add('D', 2), add('E', 1)];
    const shack = sim.placeShack('melee', { x: at.x, z: at.z + 4 }, 0, a);
    send(a, { contract: protect({ shack: shack.id }, { limit: 2 }) });
    const [contract] = sim.contracts;
    send(b, { takeContract: contract.id });
    send(c, { takeContract: contract.id });
    run(30);
    sim.removePlayer(b.id);
    expect(b.coins).toBe(1030);
    send(d, { takeContract: contract.id });
    expect(contract.takers).toEqual([c.id, d.id]);
    run(10);
    for (let i = 0; i < SHACK_HP; i++) rules.hitShack(shack, e, 'sword');
    expect(c.coins).toBe(1000 - 100 + 40);
    expect(d.coins).toBe(1000 - 100 + 10);
    expect(a.coins).toBe(1000 + 200 - 30 - 40 - 10);
    expect(sim.events.filter((x) => x.type === 'contractLost').length).toBe(2);
  });

  it('a kill can be for a few hunters only', () => {
    const { sim, add, send, rules } = game();
    const [a, b, c, d] = [add('A', 0), add('B', 3), add('C', -3), add('D', 10)];
    send(a, { contract: kill(d.id, { limit: 1 }) });
    const [contract] = sim.contracts;
    send(b, { takeContract: contract.id });
    send(c, { takeContract: contract.id });
    expect(contract.takers).toEqual([b.id]);
    expect(sim.openContract(c, contract)).toBeUndefined();
    rules.kill(d, b, 'sword');
    expect([a.coins, b.coins]).toEqual([800, 1200]);
  });
});

describe('over the network', () => {
  it('only sound orders get through, and guests see the contracts', () => {
    for (const bad of [null, {}, kill(1, { pay: -5 }), kill(1, { pay: 1.5 }), kill(1, { pay: CONTRACT_MAX_COINS + 1 }), kill(1, { minutes: 0 }), protect({}), protect({ target: 1, shack: 1 }), protect({ shack: 1 }, { limit: 0 }), kill(1, { limit: -1 }), kill(1, { limit: 11 }), kill(1, { limit: undefined }), kill(1, { pay: NaN })]) {
      expect(isContractOrder(bad)).toBe(false);
      expect(sanitizeInput(emptyInput(), { ...emptyInput(), contract: bad as ContractOrder }).contract).toBeUndefined();
    }
    const kept = sanitizeInput(sanitizeInput(emptyInput(), { ...emptyInput(), contract: kill(1, { extra: 1 }), takeContract: 4 }), emptyInput());
    expect([kept.contract, kept.takeContract]).toEqual([kill(1), 4]);
    const { sim, add, send } = game();
    const [a, d] = [add('A', 0), add('D', 10)];
    send(a, { contract: kill(d.id) });
    const mirror = new Sim(world);
    new Guest().apply(mirror, JSON.parse(JSON.stringify(makeSnapshot(sim))));
    expect(mirror.contracts).toEqual(sim.contracts);
    mirror.resumeAsHost(undefined);
    expect(mirror.counters().nextContractId).toBe(2);
  });
});

describe('bots', () => {
  it('a shop owner asks for protection, and an armed bot close by takes it and fights the devil who comes', () => {
    const { sim, at, add } = game();
    const ai = new AIDirector(sim, 5);
    const [owner, guard, devil] = [add('Owner', 0), add('Guard', 5), add('Devil', 25, 0)];
    for (const p of [owner, guard]) p.isHuman = false;
    const shack = sim.placeShack('melee', { x: at.x, z: at.z + 4 }, 0, owner);
    guard.carried = guard.item = 'sword';
    ai.add(owner, BOT_TYPES.hermit);
    ai.add(guard, BOT_TYPES['pack hunter']);
    const tick = (seconds: number, stop: () => boolean) => {
      for (let t = 0; t < seconds && !stop(); t += DT) {
        ai.update(DT);
        sim.step(DT);
      }
    };
    // (Not every bot cares for every contract.)
    tick(400, () => sim.contracts.some((o) => o.takers.includes(guard.id)));
    const contract = sim.contracts.find((o) => o.takers.includes(guard.id))!;
    expect(contract).toMatchObject({ shack: shack.id, by: owner.id, ...BOT_PROTECT });
    devil.pos = { x: shack.pos.x + 12, z: shack.pos.z };
    devil.quest = { kind: 'devil', until: sim.time + 60, count: 0 };
    devil.carried = devil.item = 'axe';
    // Killed, or disarmed with a shield (the guard may buy one at the shop it guards).
    tick(30, () => !devil.quest);
    expect(devil.quest).toBeNull();
  }, 60000);
});
