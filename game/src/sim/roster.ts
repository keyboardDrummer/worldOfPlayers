import { AIDirector, Personality } from './ai';
import { v } from './math';
import { Player, Sim } from './sim';
import { Skills } from './skills';

export interface BotProfile {
  name: string;
  color: number;
  skills: Skills;
  personality: Omit<Personality, 'leaderId'>;
  blurb: string;
}

/** Rivals play their own hunts and may interfere with yours. Each is a team of one. */
export const RIVALS: BotProfile[] = [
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
];

/** Teammates join the human's hunts and follow them between games. */
export const TEAMMATES: BotProfile[] = [
  {
    name: 'Fenna',
    color: 0x2bb673,
    skills: { sight: 5, sixthSense: 5, running: 2 },
    personality: { competitive: false, aggression: 0.3 },
    blurb: 'a careful searcher',
  },
  {
    name: 'Tijs',
    color: 0x1fa5a5,
    skills: { sight: 3, sixthSense: 2, running: 7 },
    personality: { competitive: false, aggression: 0.5 },
    blurb: 'fast, covers ground',
  },
];

export interface SetupOptions {
  humanName: string;
  humanSkills: Skills;
  teammates: number;
  rivals: number;
}

export function populate(sim: Sim, ai: AIDirector, opts: SetupOptions): Player {
  const sp = sim.world.spawnPoint;
  const team = opts.humanName;
  const human = sim.addPlayer({
    name: opts.humanName,
    team,
    color: 0xffc83d,
    skills: opts.humanSkills,
    isHuman: true,
    pos: { ...sp },
  });
  TEAMMATES.slice(0, opts.teammates).forEach((b, i) => {
    const p = sim.addPlayer({ name: b.name, team, color: b.color, skills: b.skills, pos: v(sp.x + (i ? 2 : -2), sp.z + 2) });
    ai.add(p, { ...b.personality, leaderId: human.id });
  });
  RIVALS.slice(0, opts.rivals).forEach((b, i) => {
    const p = sim.addPlayer({ name: b.name, team: b.name, color: b.color, skills: b.skills, pos: v(sp.x - 9 + i * 6, sp.z + 6) });
    ai.add(p, b.personality);
  });
  return human;
}
