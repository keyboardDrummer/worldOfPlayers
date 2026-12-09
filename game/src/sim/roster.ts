import { AIDirector, Personality } from './ai';
import { Rng, v } from './math';
import { Player, Sim } from './sim';
import { Skills } from './skills';

export interface BotProfile {
  name: string;
  color: number;
  skills: Skills;
  personality: Personality;
  blurb: string;
}

/**
 * AI players. Everyone plays for themselves: some start hunts when the area is
 * free, and they join hunts others started, yours included.
 */
export const AI_PLAYERS: BotProfile[] = [
  {
    name: 'Bram',
    color: 0x3f7fd9,
    skills: { sight: 5, sixthSense: 2, running: 5 },
    personality: { startsHunts: true, joinChance: 0.8, angel: 0.5, devil: 0.15, reflex: 0.75 },
    blurb: 'a steady all-rounder who likes to keep the peace',
  },
  {
    name: 'Ilse',
    color: 0xd9433f,
    skills: { sight: 2, sixthSense: 2, running: 8 },
    personality: { startsHunts: false, joinChance: 0.9, devil: 0.6 },
    blurb: 'very fast, joins almost every hunt, and loves a devil quest',
  },
  {
    name: 'Joost',
    color: 0x9b59b6,
    skills: { sight: 3, sixthSense: 7, running: 2 },
    personality: { startsHunts: true, joinChance: 0.6, angel: 0.4, reflex: 0.85 },
    blurb: 'a sixth-sense specialist',
  },
  {
    name: 'Noor',
    color: 0xe68a00,
    skills: { sight: 7, sixthSense: 3, running: 2 },
    personality: { startsHunts: true, joinChance: 0.7, devil: 0.25, angel: 0.2 },
    blurb: 'sharp eyes, slow legs',
  },
  {
    name: 'Fenna',
    color: 0x2bb673,
    skills: { sight: 5, sixthSense: 5, running: 2 },
    personality: { startsHunts: true, joinChance: 0.5, angel: 0.15 },
    blurb: 'a careful searcher',
  },
  {
    name: 'Tijs',
    color: 0x1fa5a5,
    skills: { sight: 3, sixthSense: 2, running: 7 },
    personality: { startsHunts: false, joinChance: 0.8, careless: true, devil: 0.5, reflex: 0.5 },
    blurb: 'fast and careless: he sprints over flowers',
  },
];

export interface SetupOptions {
  humanName: string;
  humanSkills: Skills;
  /** How many AI players, taken in order from AI_PLAYERS. */
  bots: number;
}

export function populate(sim: Sim, ai: AIDirector, opts: SetupOptions): Player {
  const sp = sim.world.spawnPoint;
  const human = sim.addPlayer({
    name: opts.humanName,
    color: 0xffc83d,
    skills: opts.humanSkills,
    isHuman: true,
    pos: { ...sp },
  });
  AI_PLAYERS.slice(0, opts.bots).forEach((b, i) => {
    // A row next to the human, moved onto dry land if that spot is in a stream.
    let pos = v(sp.x - 12 + i * 5, sp.z + 6);
    if (sim.world.blocked(pos) || sim.world.obstaclesNear(pos, 1).length > 0)
      pos = sim.world.findLand(new Rng(i + 1), sp, 3, 12);
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos });
    ai.add(p, b.personality);
  });
  return human;
}
