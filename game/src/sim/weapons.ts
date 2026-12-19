/**
 * Weapons, and the weapon shacks that sell them. Nobody starts with a weapon: at a
 * weapon shack a living player buys one for coins. It takes the place of what they
 * carry (you carry one thing at a time) and stays until they die. Then it either
 * breaks or drops to the ground, for anyone alive to pick up. Coming back to life,
 * they have nothing again.
 */

/** Everything a player can carry and fight with. */
export type Weapon = 'sword' | 'bow' | 'spear' | 'axe' | 'longbow' | 'crossbow' | 'shield';
/** How a weapon is used: swung, shot, or held up. */
export type WeaponClass = 'blade' | 'bow' | 'shield';

/** A blade that is not the sword: one strike, no combo. */
export interface StrikeStats {
  windup: number;
  range: number;
  /** Half-angle of the strike, in radians. */
  arc: number;
  lunge: number;
  recover: number;
  /** Too close to hit: someone nearer than this (centre to centre) is inside the point. */
  minRange?: number;
}

/** A bow's draw and the arrow (or bolt) it shoots. */
export interface ShotStats {
  draw: number;
  /** From one draw to the next. */
  cooldown: number;
  speed: number;
  maxRange: number;
}

export interface WeaponSpec {
  id: Weapon;
  name: string;
  cls: WeaponClass;
  /** Coins at a weapon shack. */
  price: number;
  /** One line for the shack. */
  blurb: string;
  strike?: StrikeStats;
  shot?: ShotStats;
}

/** A plain bow's arrows; the sword's numbers are in sim.ts (it has a combo of its own). */
export const BOW_SHOT: ShotStats = { draw: 1.0, cooldown: 1.8, speed: 26, maxRange: 45 };

export const WEAPONS: WeaponSpec[] = [
  { id: 'sword', name: 'Sword', cls: 'blade', price: 10, blurb: 'The quickest strike, in a three-strike combo, up close.' },
  { id: 'bow', name: 'Bow', cls: 'bow', price: 20, blurb: 'Arrows that arc, up to 45 m.', shot: BOW_SHOT },
  {
    id: 'spear',
    name: 'Spear',
    cls: 'blade',
    price: 50,
    blurb: 'A long, narrow thrust: hit them before they reach you, but useless once they are inside the point.',
    strike: { windup: 0.55, range: 3.6, arc: 0.4, lunge: 0.9, recover: 0.55, minRange: 1.5 },
  },
  {
    id: 'axe',
    name: 'Great axe',
    cls: 'blade',
    price: 70,
    blurb: 'A slow, wide sweep that cuts down everyone around you.',
    strike: { windup: 0.5, range: 2.8, arc: 1.9, lunge: 0.4, recover: 0.9 },
  },
  {
    id: 'longbow',
    name: 'Longbow',
    cls: 'bow',
    price: 45,
    blurb: 'A long draw, but fast arrows that fly up to 70 m.',
    shot: { draw: 1.5, cooldown: 2.4, speed: 34, maxRange: 70 },
  },
  {
    id: 'crossbow',
    name: 'Crossbow',
    cls: 'bow',
    price: 60,
    blurb: 'A short draw and a fast, flat bolt; very slow to reload.',
    shot: { draw: 0.65, cooldown: 4.0, speed: 42, maxRange: 35 },
  },
  {
    id: 'shield',
    name: 'Shield',
    cls: 'shield',
    price: 50,
    blurb: 'Hold it up to block blades and arrows from the front. Raise it into someone to take their weapon.',
  },
];

const BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
export const weaponSpec = (id: string | null | undefined): WeaponSpec | undefined => (id ? BY_ID.get(id as Weapon) : undefined);
export const isWeapon = (id: unknown): id is Weapon => typeof id === 'string' && BY_ID.has(id as Weapon);
/** How an item in hand is used; a catapult shoots like a bow. */
export const weaponClass = (item: string | null | undefined): WeaponClass | null =>
  item === 'catapult' ? 'bow' : (weaponSpec(item)?.cls ?? null);
/** The bow numbers for something that shoots arrows. */
export const shotStats = (item: string | null | undefined): ShotStats => weaponSpec(item)?.shot ?? BOW_SHOT;
/** "a spear", "an axe". */
export const weaponWithArticle = (id: Weapon) => {
  const n = weaponSpec(id)!.name.toLowerCase();
  return `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`;
};

// ---- weapon shacks ----------------------------------------------------------------
/** Weapon shacks stand on the map for good. Only the living can see and use them. */
export const WEAPON_SHACK_COUNT = 3;
export const WEAPON_SHACK_RANGE = 3.5;

// ---- dropped weapons ---------------------------------------------------------------
/** The chance that a weapon survives its carrier's death and drops to the ground. Otherwise it breaks. */
export const WEAPON_SURVIVAL = 0.5;
/** A weapon on the ground is gone after this many seconds. */
export const DROPPED_SECONDS = 60;
/** How close you must be to pick it up. */
export const GRAB_RANGE = 1.8;

// ---- the shield --------------------------------------------------------------------
/**
 * A raised shield stays up for at least this long, and for as long as F is held;
 * after lowering it, it can be raised again after the cooldown.
 */
export const BLOCK_TIME = 0.3;
export const BLOCK_COOLDOWN = 0.9;
/** Half-angle in front of the shield that it covers. */
export const BLOCK_ARC = 1.3;
/** Behind a raised shield you move this much slower. */
export const SHIELD_SPEED = 0.45;
/** Raising the shield into an armed player this close (edge to edge) takes their weapon away. */
export const BASH_RANGE = 0.6;
/** The shield takes weapons only once it has been up this long, so a quick blade can still beat it. */
export const BASH_DELAY = 0.2;
