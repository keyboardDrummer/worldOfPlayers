import { AIDirector, Personality } from './ai';
import { Rng, dist, v } from './math';
import { HUNT_SPOTS, Player, SHOP_COUNT, Sim, TOTEM_COUNTS } from './sim';
import { Wardrobe } from './cosmetics';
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
    personality: { role: 'guardian', reflex: 0.75 },
    blurb: 'a guardian: a steady all-rounder who likes the angel totems',
  },
  {
    name: 'Ilse',
    color: 0xd9433f,
    skills: { sight: 2, sixthSense: 2, running: 8 },
    personality: { role: 'fighter' },
    blurb: 'a fighter: very fast, and fond of devil totems',
  },
  {
    name: 'Joost',
    color: 0x9b59b6,
    skills: { sight: 3, sixthSense: 7, running: 2 },
    personality: { role: 'guardian', reflex: 0.85 },
    blurb: 'a guardian: a sixth-sense specialist with quick shield reflexes',
  },
  {
    name: 'Noor',
    color: 0xe68a00,
    skills: { sight: 7, sixthSense: 3, running: 2 },
    personality: { role: 'builder' },
    blurb: 'a builder: sharp eyes, slow legs, mostly gathers flowers',
  },
  {
    name: 'Fenna',
    color: 0x2bb673,
    skills: { sight: 5, sixthSense: 5, running: 2 },
    personality: { role: 'builder' },
    blurb: 'a builder: a careful flower searcher',
  },
  {
    name: 'Tijs',
    color: 0x1fa5a5,
    skills: { sight: 3, sixthSense: 2, running: 7 },
    personality: { role: 'fighter', careless: true, reflex: 0.5 },
    blurb: 'a fighter: fast and careless, he sprints over flowers',
  },
];

/** The most AI players the start screen offers. */
export const MAX_BOTS = 100;

const EXTRA_NAMES = [
  'Anouk', 'Bas', 'Cato', 'Daan', 'Eva', 'Femke', 'Gijs', 'Hanna', 'Isa', 'Jesse', 'Kees', 'Lotte', 'Maas', 'Nina',
  'Olaf', 'Pien', 'Quinten', 'Roos', 'Sem', 'Tess', 'Ufuk', 'Vera', 'Wout', 'Xander', 'Yara', 'Zoë', 'Amir', 'Bo',
  'Chiara', 'Dewi', 'Elif', 'Finn', 'Guus', 'Hidde', 'Iris', 'Jaap', 'Kiki', 'Lars', 'Mila', 'Niels', 'Oona', 'Pim',
  'Rosa', 'Siem', 'Teun', 'Usha', 'Vince', 'Wies', 'Yusuf', 'Zeno', 'Aya', 'Bente', 'Cas', 'Dirk', 'Emma', 'Floor',
  'Gerrit', 'Hugo', 'Ilja', 'Jet', 'Koen', 'Lieke', 'Mees', 'Noah', 'Otto', 'Puck', 'Rik', 'Sara', 'Thijmen', 'Ula',
  'Victor', 'Wendy', 'Yfke', 'Zara', 'Abel', 'Britt', 'Cor', 'Dana', 'Esmee', 'Fleur', 'Gwen', 'Henk', 'Ivo', 'Julia',
  'Kas', 'Luuk', 'Merel', 'Nout', 'Olivia', 'Pepijn', 'Ravi', 'Saar', 'Tim', 'Vos',
];
const ROLES = ['builder', 'fighter', 'guardian'] as const;

/** HSL (0..1 each) to a 0xRRGGBB colour. */
function hsl(h: number, s: number, l: number): number {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

/** AI players beyond the named six: varied names, colours, roles and skill builds. */
function extraBot(i: number): BotProfile {
  const rng = new Rng(1000 + i * 7);
  const role = ROLES[i % ROLES.length];
  // A valid build of 12 points, leaning toward what the role needs.
  const skills: Skills = { sight: 2, sixthSense: 2, running: 2 };
  const lean: (keyof Skills)[] = role === 'builder' ? ['sight', 'sixthSense'] : ['running'];
  for (let k = 0; k < 6; k++) {
    const key: keyof Skills = rng.next() < 0.6 ? lean[rng.int(0, lean.length)] : (['sight', 'sixthSense', 'running'] as const)[rng.int(0, 3)];
    if (skills[key] < 8) skills[key]++;
    else skills.sight < 8 ? skills.sight++ : skills.sixthSense++;
  }
  const color = hsl(rng.next(), 0.55 + rng.next() * 0.3, 0.45 + rng.next() * 0.15);
  return {
    name: EXTRA_NAMES[i % EXTRA_NAMES.length] + (i >= EXTRA_NAMES.length ? ` ${Math.floor(i / EXTRA_NAMES.length) + 1}` : ''),
    color,
    skills,
    personality: { role, careless: rng.next() < 0.15, reflex: 0.5 + rng.next() * 0.35 },
    blurb: `a ${role}`,
  };
}

/** The first n AI players: the named six, then generated ones. */
export function botProfiles(n: number): BotProfile[] {
  const out = AI_PLAYERS.slice(0, n);
  for (let i = 0; out.length < n; i++) out.push(extraBot(i));
  return out;
}

/** Bigger crowds get more hunt spots and totems, so there is room for everyone. */
export function worldOptionsFor(bots: number) {
  // Flower spots, devil totems and angel totems come in a 6 : 2 : 1 ratio.
  // About a dozen flower spots is all the map holds, whatever the crowd.
  return {
    huntSpots: HUNT_SPOTS,
    totems: { ...TOTEM_COUNTS, revive: 5 + Math.floor(bots / 8) },
    shops: SHOP_COUNT + Math.floor(bots / 30),
  };
}

export interface SetupOptions {
  humanName: string;
  humanSkills: Skills;
  /** How many AI players: the named six first, then generated ones. */
  bots: number;
  /** The human's coins and clothes from earlier games. */
  wardrobe?: Wardrobe;
}

export function populate(sim: Sim, ai: AIDirector, opts: SetupOptions): Player {
  const sp = sim.world.spawnPoint;
  const human = sim.addPlayer({
    name: opts.humanName,
    color: 0xffc83d,
    skills: opts.humanSkills,
    isHuman: true,
    pos: { ...sp },
    wardrobe: opts.wardrobe,
  });
  botProfiles(Math.min(MAX_BOTS, opts.bots)).forEach((b, i) => {
    // Anywhere on dry land across the map, so the start is not crowded.
    const w = sim.world;
    const pos = w.findLand(new Rng(sim.world.seed * 31 + i + 1), v(0, 0), 0, w.halfSize * 1.4);
    const p = sim.addPlayer({ name: b.name, color: b.color, skills: b.skills, pos });
    ai.add(p, b.personality);
  });
  return human;
}

/** Players in a public game, humans and AI together: AI players fill the places humans do not take. */
export const PUBLIC_PLAYERS = 40;

/** A bot's personality when the host that made it is gone and nobody remembers it. */
export function fallbackPersonality(playerId: number): Personality {
  return { role: ROLES[playerId % ROLES.length], reflex: 0.7 };
}

/** Adds one AI player (one whose name is not in the game yet), away from the humans. */
export function addBot(sim: Sim, ai: AIDirector, rng: Rng): Player {
  const taken = new Set(sim.players.map((p) => p.name));
  const profile = botProfiles(MAX_BOTS + sim.players.length).find((b) => !taken.has(b.name))!;
  const w = sim.world;
  const humans = sim.players.filter((p) => p.isHuman);
  let pos = w.findLand(rng, v(0, 0), 0, w.halfSize * 1.4);
  // Of a few spots, the one furthest from any human, so nobody sees it appear.
  let bestGap = -1;
  for (let k = 0; k < 6; k++) {
    const c = w.findLand(rng, v(0, 0), 0, w.halfSize * 1.4);
    const gap = Math.min(Infinity, ...humans.map((h) => dist(h.pos, c)));
    if (gap > bestGap) {
      bestGap = gap;
      pos = c;
    }
  }
  const p = sim.addPlayer({ name: profile.name, color: profile.color, skills: profile.skills, pos });
  ai.add(p, profile.personality);
  return p;
}

/** Removes the AI player furthest from any human (preferring one not in a game), to make room for a human. */
export function removeBot(sim: Sim, ai: AIDirector): boolean {
  const humans = sim.players.filter((p) => p.isHuman);
  let best: Player | undefined;
  let bestScore = -Infinity;
  for (const p of sim.players) {
    if (p.isHuman) continue;
    const gap = Math.min(1000, ...humans.map((h) => dist(h.pos, p.pos)));
    const busy = sim.huntOf(p) || sim.rangeOf(p) || p.quest ? 500 : 0;
    if (gap - busy > bestScore) {
      bestScore = gap - busy;
      best = p;
    }
  }
  if (!best) return false;
  ai.remove(best.id);
  sim.removePlayer(best.id, false);
  return true;
}

/** Keeps a public game at `crowd` players: one AI player less for every human. */
export function balanceBots(sim: Sim, ai: AIDirector, crowd: number, rng: Rng) {
  const humans = sim.players.filter((p) => p.isHuman).length;
  let bots = sim.players.length - humans;
  const want = Math.max(0, crowd - humans);
  while (bots > want && removeBot(sim, ai)) bots--;
  for (; bots < want; bots++) addBot(sim, ai, rng);
}
