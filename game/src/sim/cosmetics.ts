/**
 * Clothing and accessories. They are only for looks: nothing here changes how a
 * player plays. They are bought with coins at the shops, which only ghosts can see.
 */

export type Slot = 'hat' | 'face' | 'neck' | 'back' | 'feet';
export const SLOTS: Slot[] = ['hat', 'face', 'neck', 'back', 'feet'];
export const SLOT_LABEL: Record<Slot, string> = {
  hat: 'Hats',
  face: 'Faces',
  neck: 'Necks',
  back: 'Backs',
  feet: 'Feet',
};

export interface Cosmetic {
  id: string;
  name: string;
  slot: Slot;
  /** 0 is the cheapest; each tier up doubles the price. */
  tier: number;
  /** The main colour, also used for the swatch in the shop. */
  color: number;
  /** A pair of something ("bought rain boots", not "a rain boots"). */
  plural?: true;
}

export const COSMETICS: Cosmetic[] = [
  { id: 'beanie', name: 'Beanie', slot: 'hat', tier: 0, color: 0xe85d4a },
  { id: 'straw-hat', name: 'Straw hat', slot: 'hat', tier: 1, color: 0xe8c66a },
  { id: 'flower-crown', name: 'Flower crown', slot: 'hat', tier: 2, color: 0xff8fc8 },
  { id: 'cowboy-hat', name: 'Cowboy hat', slot: 'hat', tier: 3, color: 0x8a5a2e },
  { id: 'top-hat', name: 'Top hat', slot: 'hat', tier: 4, color: 0x26262e },
  { id: 'wizard-hat', name: 'Wizard hat', slot: 'hat', tier: 5, color: 0x5b3fc4 },
  { id: 'crown', name: 'Golden crown', slot: 'hat', tier: 6, color: 0xffcc33 },

  { id: 'round-glasses', name: 'Round glasses', slot: 'face', tier: 0, color: 0x3a3a46, plural: true },
  { id: 'mustache', name: 'Mustache', slot: 'face', tier: 1, color: 0x4a3020 },
  { id: 'sunglasses', name: 'Sunglasses', slot: 'face', tier: 2, color: 0x16161c, plural: true },
  { id: 'monocle', name: 'Monocle', slot: 'face', tier: 3, color: 0xd4af37 },
  { id: 'star-glasses', name: 'Star glasses', slot: 'face', tier: 4, color: 0xff4fa8, plural: true },
  { id: 'masquerade', name: 'Masquerade mask', slot: 'face', tier: 5, color: 0x8e2bd6 },

  { id: 'scarf', name: 'Striped scarf', slot: 'neck', tier: 0, color: 0x3f8fd8 },
  { id: 'bow-tie', name: 'Bow tie', slot: 'neck', tier: 1, color: 0xd8262a },
  { id: 'bead-necklace', name: 'Bead necklace', slot: 'neck', tier: 2, color: 0x5fd0c0 },
  { id: 'ruff', name: 'Lace ruff', slot: 'neck', tier: 4, color: 0xfaf6ee },
  { id: 'gold-chain', name: 'Gold chain', slot: 'neck', tier: 5, color: 0xffcc33 },

  { id: 'backpack', name: 'Backpack', slot: 'back', tier: 0, color: 0x6b8e3a },
  { id: 'red-cape', name: 'Red cape', slot: 'back', tier: 2, color: 0xc62828 },
  { id: 'butterfly-wings', name: 'Butterfly wings', slot: 'back', tier: 4, color: 0xffa040, plural: true },
  { id: 'royal-cape', name: 'Royal cape', slot: 'back', tier: 5, color: 0x6a1b9a },
  { id: 'dragon-wings', name: 'Dragon wings', slot: 'back', tier: 6, color: 0x2e7d32, plural: true },

  { id: 'rain-boots', name: 'Rain boots', slot: 'feet', tier: 0, color: 0xffd23f, plural: true },
  { id: 'sneakers', name: 'Sneakers', slot: 'feet', tier: 1, color: 0xf4f4f4, plural: true },
  { id: 'clogs', name: 'Wooden clogs', slot: 'feet', tier: 2, color: 0xd9a55a, plural: true },
  { id: 'golden-boots', name: 'Golden boots', slot: 'feet', tier: 5, color: 0xffcc33, plural: true },
];

/** "a beanie", "an orange hat", or just "sunglasses". */
export function withArticle(c: Cosmetic): string {
  const name = c.name.toLowerCase();
  return c.plural ? name : `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
}

const BY_ID = new Map(COSMETICS.map((c) => [c.id, c]));
export const cosmetic = (id: string): Cosmetic | undefined => BY_ID.get(id);

/** The cheapest tier costs this many coins. */
export const PRICE_BASE = 25;
/** Each tier up costs this many times more. */
export const PRICE_TIER_GROWTH = 2;
/** Every item you already own makes the next one this many times dearer. */
export const PRICE_OWNED_GROWTH = 1.2;

/** Prices grow exponentially: with the item's tier, and with how much you already own. */
export function price(c: Cosmetic, ownedCount: number): number {
  return Math.round(PRICE_BASE * PRICE_TIER_GROWTH ** c.tier * PRICE_OWNED_GROWTH ** ownedCount);
}

/** What a player wears: at most one item per slot. */
export type Outfit = Partial<Record<Slot, string>>;

/** A player's coins and clothes, kept between games in the browser. */
export interface Wardrobe {
  coins: number;
  owned: string[];
  outfit: Outfit;
}

/** Cleans up a wardrobe from storage or from the network: known items only, worn only if owned. */
export function sanitizeWardrobe(w: unknown): Wardrobe {
  const x = (w ?? {}) as Partial<Wardrobe>;
  const coins = typeof x.coins === 'number' && Number.isFinite(x.coins) ? Math.max(0, Math.floor(x.coins)) : 0;
  const owned = Array.isArray(x.owned) ? [...new Set(x.owned.filter((id): id is string => typeof id === 'string' && BY_ID.has(id)))] : [];
  const outfit: Outfit = {};
  const raw = (x.outfit ?? {}) as Record<string, unknown>;
  for (const slot of SLOTS) {
    const id = raw[slot];
    if (typeof id === 'string' && owned.includes(id) && BY_ID.get(id)!.slot === slot) outfit[slot] = id;
  }
  return { coins, owned, outfit };
}
