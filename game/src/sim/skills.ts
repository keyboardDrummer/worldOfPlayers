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
  sight: { label: 'Sight', help: 'See flowers from further away, spot ones hidden in bushes, pigeons among the leaves, and sneaking players' },
  sixthSense: {
    label: 'Sixth sense: quests',
    help: 'Sense the nearest flower (Q). Higher ranks reach further and recharge faster',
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

/** How much further than average you spot a sneaking player: 0.8 at Sight 0, 1 at 4, 1.2 at 8. */
export const sightFactor = (s: Skills) => 0.8 + 0.05 * s.sight;

/** Distance at which a pigeon sitting among the leaves becomes visible. */
export const pigeonSightRange = (s: Skills) => 14 + 3 * s.sight;

export const senseRange = (s: Skills) => 16 + 5 * s.sixthSense;
export const senseCooldown = (s: Skills) => 18 - 1.5 * s.sixthSense;
export const SENSE_REVEAL_SECONDS = 4;

export const WALK_SPEED = 4.2;
export const sprintSpeed = (s: Skills) => 6.2 + 0.4 * s.running;
export const staminaMax = (s: Skills) => 3 + 0.8 * s.running;
export const STAMINA_REGEN = 0.6; // seconds of sprint regained per second of not sprinting
