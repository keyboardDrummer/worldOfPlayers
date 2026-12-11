/**
 * The three skills the flower hunt showcases (design doc, Sport games: Flower hunt).
 * Ranks are 0..MAX_RANK and every player spends from the same small budget,
 * so a build is always a trade-off.
 */
export interface Skills {
  sight: number;
  sixthSense: number;
  running: number;
}

export const SKILL_BUDGET = 12;
export const MAX_RANK = 8;

export const SKILL_INFO: Record<keyof Skills, { label: string; help: string }> = {
  sight: { label: 'Sight', help: 'See flowers from further away, spot ones hidden in bushes, and pigeons among the leaves' },
  sixthSense: {
    label: 'Sixth sense: quests',
    help: 'Sense the nearest flower (Q) or the way to a totem (T). Higher ranks hold more, refill faster and reach further',
  },
  running: { label: 'Running', help: 'Sprint faster and longer (Shift)' },
};

export const skillTotal = (s: Skills) => s.sight + s.sixthSense + s.running;

export const isValidBuild = (s: Skills) =>
  skillTotal(s) <= SKILL_BUDGET &&
  [s.sight, s.sixthSense, s.running].every((r) => Number.isInteger(r) && r >= 0 && r <= MAX_RANK);

/** Distance at which a flower in the open becomes visible. */
export const sightRange = (s: Skills) => 9 + 2.5 * s.sight;
/** Distance at which a flower hidden in a bush becomes visible. */
export const hiddenSightRange = (s: Skills) => 2 + 0.7 * s.sight;

/** Distance at which a pigeon sitting among the leaves becomes visible. */
export const pigeonSightRange = (s: Skills) => 14 + 3 * s.sight;

export const senseRange = (s: Skills) => 16 + 5 * s.sixthSense;
export const SENSE_REVEAL_SECONDS = 4;

/**
 * Sixth sense is a bar, like stamina: every use costs some of it, and it refills
 * over time. Sensing a flower costs about what the old fixed cooldown did.
 */
export const senseMax = (s: Skills) => 8 + s.sixthSense;
export const senseRegen = (s: Skills) => 0.3 + 0.05 * s.sixthSense;

/** What the totem finding spell looks for: any quest totem, or one kind (more expensive). */
export type SeekKind = 'any' | 'devil' | 'angel' | 'revive';
export const SENSE_COST = {
  flower: 5,
  /** Any quest totem, devil or angel. */
  any: 5,
  /** One kind of quest totem. */
  kind: 8,
  /** A ghost sensing the way to a revival totem. */
  revive: 4,
};
export const seekCost = (k: SeekKind) => (k === 'any' ? SENSE_COST.any : k === 'revive' ? SENSE_COST.revive : SENSE_COST.kind);
/** How long the totem compass lasts. */
export const seekDuration = (s: Skills) => 30 + 3 * s.sixthSense;
/** The totem compass ends this close to the totem: you are there. */
export const SEEK_ARRIVE = 8;

/** Distance at which you notice a totem (and it goes on your map). */
export const totemSightRange = (s: Skills) => 28 + 2 * s.sight;

export const WALK_SPEED = 4.2;
export const sprintSpeed = (s: Skills) => 6.2 + 0.4 * s.running;
export const staminaMax = (s: Skills) => 3 + 0.8 * s.running;
export const STAMINA_REGEN = 0.6; // seconds of sprint regained per second of not sprinting
