import { it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { v, dist } from '../src/sim/math';
import { populate } from '../src/sim/roster';
import { Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';
it('probe', () => {
  for (const seed of [3, 4, 5]) {
    const t0 = performance.now();
    const world = new World(seed);
    const t1 = performance.now();
    const sim = new Sim(world, seed);
    const ai = new AIDirector(sim, seed * 3);
    const t2 = performance.now();
    const human = populate(sim, ai, { humanName: 'Remy', humanSkills: { sight: 4, sixthSense: 4, running: 4 }, bots: 6 });
    human.pos = v(world.halfSize - 5, world.halfSize - 5);
    let had = false; let start = 0;
    const DT = 1 / 30; const lines: string[] = [];
    for (let t = 0; t < 600; t += DT) {
      ai.update(DT); sim.step(DT);
      if (sim.game && !had) { had = true; start = sim.time; }
      if (!sim.game && had) { had = false; const r = sim.results.at(-1)!; lines.push(`${sim.player(r.owner)!.name} @${start.toFixed(0)}s dur ${(sim.time - start).toFixed(0)}: ${r.score}/${r.stolen}/${r.trampled} ${r.reason}`); }
    }
    console.log(`seed ${seed} world ${(t1-t0).toFixed(0)}ms nav ${(t2-t1).toFixed(0)}ms sim ${(performance.now()-t2).toFixed(0)}ms bridges ${world.bridges.length} trees ${world.trees.length} bushes ${world.bushes.length}\n` + lines.join('\n') + '\n' + ai.brains.map(b => `${b.player.name} ${b.mode} d=${dist(b.player.pos, sim.arena.center).toFixed(0)}`).join(', '));
  }
});
