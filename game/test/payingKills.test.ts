import { describe, expect, it } from 'vitest';
import { AIDirector } from '../src/sim/ai';
import { v } from '../src/sim/math';
import { populate } from '../src/sim/roster';
import { Player, Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';

const DT = 1 / 30;
const build = { sight: 4, sixthSense: 4, running: 4 };

describe('bots only kill for Prestige', () => {
  it('a bot with nothing to gain from a kill does not try to kill', { timeout: 180000 }, () => {
    let kills = 0;
    let unpaid = 0;
    const why: string[] = [];
    // Stray kills are rare and vary a lot per game: several games, so one unlucky game does not decide it.
    for (const seed of [3, 4, 5, 6, 7, 8]) {
      const sim = new Sim(new World(7), seed);
      const ai = new AIDirector(sim, 17);
      const human = populate(sim, ai, { humanName: 'Remy', humanSkills: build, bots: 14 });
      human.pos = v(150, 150);
      // Look at each kill just before it happens, while the killer's quest is still on.
      const s = sim as unknown as { kill: (q: Player, by: Player | undefined, how: string, weapon?: string) => void };
      const kill = s.kill.bind(sim);
      s.kill = (q, by, how, weapon) => {
        // (An arrow may still land after its shooter died: that was no choice made now.)
        if (by && !by.isHuman && !by.ghost) {
          kills++;
          if (!sim.killPays(by, q)) {
            unpaid++;
            why.push(`${by.name} (${by.quest?.kind ?? 'no quest'}) killed ${q.name} (${q.quest?.kind ?? 'no quest'}) by ${weapon ?? how}`);
          }
        }
        kill(q, by, how, weapon);
      };
      for (let t = 0; t < 600; t += DT) {
        ai.update(DT);
        human.pos = v(150, 150);
        sim.step(DT);
      }
    }
    console.log(`bot kills ${kills}, unpaid ${unpaid}\n${why.join('\n')}`);
    expect(kills).toBeGreaterThan(5);
    // Only a stray hit on someone next to the target may still kill for nothing now and then.
    expect(unpaid).toBeLessThanOrEqual(Math.max(1, kills * 0.05));
  });
});
