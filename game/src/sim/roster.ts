import { AIDirector, Personality } from './ai';
import { v } from './math';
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
 * AI players. It is free for all: each plays for themselves, runs their own hunts
 * when the hunt area is free, and may raid anyone else's hunt, yours included.
 */
export const AI_PLAYERS: BotProfile[] = [
  {
    name: 'Bram',
    color: 0x3f7fd9,
    skills: { sight: 5, sixthSense: 2, running: 5 },
    personality: { competitive: true, aggression: 0.15 },
    blurb: 'a fair player who mostly minds his own hunts',
  },
  {
    name: 'Ilse',
    color: 0xd9433f,
    skills: { sight: 2, sixthSense: 2, running: 8 },
    personality: { competitive: false, aggression: 0.9 },
    blurb: 'a spoiler: steals, tramples and shoves',
  },
  {
    name: 'Joost',
    color: 0x9b59b6,
    skills: { sight: 3, sixthSense: 7, running: 2 },
    personality: { competitive: true, aggression: 0.5 },
    blurb: 'a sixth-sense specialist who sometimes steals',
  },
  {
    name: 'Noor',
    color: 0xe68a00,
    skills: { sight: 7, sixthSense: 3, running: 2 },
    personality: { competitive: true, aggression: 0.35 },
    blurb: 'sharp eyes, slow legs',
  },
  {
    name: 'Fenna',
    color: 0x2bb673,
    skills: { sight: 5, sixthSense: 5, running: 2 },
    personality: { competitive: true, aggression: 0.25 },
    blurb: 'a careful searcher',
  },
  {
    name: 'Tijs',
    color: 0x1fa5a5,
    skills: { sight: 3, sixthSense: 2, running: 7 },
    personality: { competitive: false, aggression: 0.6 },
    blurb: 'a fast raider who never starts hunts himself',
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
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos: v(sp.x - 12 + i * 5, sp.z + 6) });
    ai.add(p, b.personality);
  });
  return human;
}
