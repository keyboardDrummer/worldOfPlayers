/**
 * The game manual: abilities, keys, the games and the scoring. Numbers come
 * straight from the rules, so the manual stays right when they are tuned.
 */
import { PRICE_BASE, PRICE_OWNED_GROWTH, PRICE_TIER_GROWTH } from './sim/cosmetics';
import { BASH_DELAY, BLOCK_COOLDOWN, BLOCK_TIME, DROPPED_SECONDS, SHIELD_SPEED, WEAPONS, WEAPON_SURVIVAL } from './sim/weapons';
import {
  ABANDON_SECONDS,
  BALL_DISPENSE_DELAY,
  BALL_PASS_DIST,
  BALL_RESERVE,
  BOW_DRAW,
  CATAPULT_DRAW,
  COINS_PER_PRESTIGE,
  COMPASS_RITUAL_SECONDS,
  DEVIL_COMPASS_SECONDS,
  DEVIL_RITUAL_SECONDS,
  DEVIL_WARN_RANGE,
  DUEL_COMPASS_SECONDS,
  DUEL_RITUAL_SECONDS,
  DUEL_SECONDS,
  DUEL_STAKE,
  SURVIVAL_BOUNTY,
  SURVIVAL_GATHER_SECONDS,
  SURVIVAL_PAY,
  SURVIVAL_PAY_INTERVAL,
  SURVIVAL_RANGE,
  SURVIVAL_REVEAL_INTERVAL,
  SURVIVAL_REVEAL_SECONDS,
  SURVIVAL_SECONDS,
  FLOWERS_PER_GAME,
  GAME_DURATION,
  JUMP_HEIGHT,
  MAX_STREAK_MULTIPLIER,
  PICK_TIME,
  PIGEONS_PER_SHOOT,
  PIGEON_FLEE_CHANCE,
  PRESTIGE_PER_DEVIL,
  PRESTIGE_PER_FLOWER,
  PRESTIGE_PER_FLYING_PIGEON,
  PRESTIGE_PER_KILL,
  PRESTIGE_PER_PASS,
  PRESTIGE_PER_PIGEON,
  QUEST_SECONDS,
  QUEST_TOTEM_RESPAWN,
  REVENGE_COMPASS_SECONDS,
  REVENGE_REWARD,
  REVENGE_SECONDS,
  REVIVE_SAFE_SECONDS,
  SNEAK_WIDTH_BUSH,
  SNEAK_WIDTH_MOVING,
  SNEAK_WIDTH_STILL,
  SNEAK_WIDTH_TREE,
  SPOT_GRACE,
  SPOT_RANGE,
  SPOT_SECONDS,
  SNEAK_SPEED,
  SHOOT_DURATION,
  STARTLE_SPRINT,
  STARTLE_WALK,
  SWORD_WINDUP,
} from './sim/sim';
import {
  MAX_RANK,
  SENSE_COST,
  SENSE_REVEAL_SECONDS,
  SKILL_BUDGET,
  STAMINA_REGEN,
  SEEK_ARRIVE,
  Skills,
  WALK_SPEED,
  hiddenSightRange,
  pigeonSightRange,
  seekDuration,
  friendSenseDuration,
  senseMax,
  senseRange,
  senseRegen,
  sightFactor,
  sightRange,
  sprintSpeed,
  staminaMax,
  totemSightRange,
} from './sim/skills';

import { releaseNotesHtml } from './version';
import { BLIND_SPOT_ANGLE } from './sim/constants';

const r1 = (n: number) => (Math.round(n * 10) / 10).toString();
const r2 = (n: number) => (Math.round(n * 100) / 100).toString();
const pct = (f: number) => `${Math.round(f * 100)}%`;
const at = (rank: number): Skills => ({ sight: rank, sixthSense: rank, running: rank });
/** A table row with a skill's effect at rank 0, 4 and the maximum rank. */
const rankRow = (what: string, f: (s: Skills) => number, unit: string, round = r1) =>
  `<tr><td>${what}</td>${[0, 4, MAX_RANK].map((r) => `<td>${round(f(at(r)))} ${unit}</td>`).join('')}</tr>`;
const dot = (kind: string) => `<span class="mc ${kind}"></span>`;

const degrees = (rad: number) => {
  const d = (rad * 180) / Math.PI;
  return d >= 10 ? Math.round(d).toString() : r1(d);
};

/** The four ways of hiding, widest band first, with their colours in the pictures. */
const SNEAK_BANDS = [
  { label: 'Moving', width: SNEAK_WIDTH_MOVING, color: '#f2c14e' },
  { label: 'Lying still', width: SNEAK_WIDTH_STILL, color: '#9bc46a' },
  { label: 'By a tree', width: SNEAK_WIDTH_TREE, color: '#5e9a48' },
  { label: 'In a bush', width: SNEAK_WIDTH_BUSH, color: '#2f6b35' },
];

/** Seen from above: the watcher, the middle of its view, and the band for each way of hiding. */
function sneakBands(): string {
  const m = 24; // pixels per meter
  const x0 = 46;
  const y0 = 120;
  const len = 24; // meters shown
  const x = (d: number) => x0 + d * m;
  const bands = SNEAK_BANDS.map(
    (b) => `<rect x="${x0}" y="${y0 - b.width * m}" width="${len * m}" height="${2 * b.width * m}" fill="${b.color}" opacity="0.55"/>`,
  ).join('');
  const ticks = [5, 10, 15, 20]
    .map((d) => `<line x1="${x(d)}" y1="${y0 + 66}" x2="${x(d)}" y2="${y0 + 72}" stroke="#776"/><text x="${x(d)}" y="${y0 + 86}" text-anchor="middle">${d} m</text>`)
    .join('');
  // A sneaker lying still, inside its band far off (found), and one moving, outside its band close by (not found).
  const found = { d: 18, off: SNEAK_WIDTH_STILL * 0.5 };
  const missed = { d: 7.5, off: SNEAK_WIDTH_MOVING + 0.4 };
  // The angle of the widest band, near and far.
  const ray = (d: number) => `<line x1="${x0}" y1="${y0}" x2="${x(d)}" y2="${y0 - SNEAK_WIDTH_MOVING * m}" stroke="#555" stroke-dasharray="3 3"/>`;
  const legend = SNEAK_BANDS.map(
    (b, i) => `<rect x="${x0 + i * 132}" y="8" width="12" height="12" fill="${b.color}" opacity="0.8"/><text x="${x0 + i * 132 + 17}" y="18">${b.label}: ${b.width} m</text>`,
  ).join('');
  return `<svg class="manual-figure" viewBox="0 0 640 220" role="img" aria-label="The band along the middle of someone's view, for each way of hiding">
    ${legend}
    ${bands}
    <line x1="${x0}" y1="${y0}" x2="${x(len)}" y2="${y0}" stroke="#333" stroke-width="1.5"/>
    <text x="${x(len) - 2}" y="${y0 - 4}" text-anchor="end" font-style="italic">middle of their view</text>
    ${ray(3)}${ray(20)}
    <text x="${x(3) + 4}" y="${y0 - SNEAK_WIDTH_MOVING * m - 4}">±${degrees(Math.atan(SNEAK_WIDTH_MOVING / 3))}° at 3 m</text>
    <text x="${x(20) - 4}" y="${y0 - SNEAK_WIDTH_MOVING * m - 4}" text-anchor="end">±${degrees(Math.atan(SNEAK_WIDTH_MOVING / 20))}° at 20 m</text>
    <circle cx="${x0}" cy="${y0}" r="9" fill="#b43c78"/><polygon points="${x0 + 9},${y0 - 5} ${x0 + 17},${y0} ${x0 + 9},${y0 + 5}" fill="#b43c78"/>
    <text x="${x0}" y="${y0 + 26}" text-anchor="middle">watcher</text>
    <circle cx="${x(found.d)}" cy="${y0 - found.off * m}" r="6" fill="#fff" stroke="#b43c78" stroke-width="2.5"/>
    <text x="${x(found.d)}" y="${y0 + 58}" text-anchor="middle">lying still, inside its band: found</text>
    <line x1="${x(found.d)}" y1="${y0 - found.off * m + 7}" x2="${x(found.d)}" y2="${y0 + 46}" stroke="#b43c78" stroke-dasharray="2 2"/>
    <circle cx="${x(missed.d)}" cy="${y0 + missed.off * m}" r="6" fill="#fff" stroke="#999" stroke-width="2.5" stroke-dasharray="3 2"/>
    <text x="${x(missed.d) + 10}" y="${y0 + missed.off * m + 4}">moving, but outside: not found</text>
    ${ticks}
  </svg>`;
}

/** What the watcher sees of a sneaker over time, while looking at them and after looking away. */
function sneakTimeline(): string {
  const s = 70; // pixels per second
  const x0 = 20;
  const look = SPOT_SECONDS + 2; // keeps looking a while after spotting
  const xSpot = x0 + SPOT_SECONDS * s;
  const xAway = x0 + look * s;
  const xGone = xAway + SPOT_GRACE * s;
  return `<svg class="manual-figure" viewBox="0 0 640 96" role="img" aria-label="Fading in while looked at, spotted after ${SPOT_SECONDS} seconds">
    <defs><linearGradient id="fade-in" x1="0" x2="1"><stop offset="0" stop-color="#b43c78" stop-opacity="0"/><stop offset="1" stop-color="#b43c78" stop-opacity="0.45"/></linearGradient></defs>
    <rect x="${x0}" y="24" width="${xSpot - x0}" height="22" fill="url(#fade-in)" stroke="#b43c78"/>
    <rect x="${xSpot}" y="24" width="${xGone - xSpot}" height="22" fill="#b43c78" opacity="0.8"/>
    <text x="${(x0 + xSpot) / 2}" y="16" text-anchor="middle">looking: fades in</text>
    <text x="${(xSpot + xAway) / 2}" y="16" text-anchor="middle">spotted</text>
    <text x="${(xAway + xGone) / 2}" y="16" text-anchor="middle">${SPOT_GRACE} s more</text>
    <line x1="${xSpot}" y1="20" x2="${xSpot}" y2="62" stroke="#333"/>
    <line x1="${xAway}" y1="20" x2="${xAway}" y2="62" stroke="#333" stroke-dasharray="3 3"/>
    <text x="${x0}" y="78">starts looking</text>
    <text x="${xSpot}" y="78" text-anchor="middle">${SPOT_SECONDS} s</text>
    <text x="${xAway}" y="78" text-anchor="middle">looks away</text>
    <text x="${xGone + 6}" y="40">gone</text>
  </svg>`;
}

export const MANUAL_SECTIONS: { id: string; title: string; html: () => string }[] = [
  {
    id: 'basics',
    title: 'Basics',
    html: () => `
      <p>World of Players is one big landscape full of small games that everyone plays at the same time. You walk from
      game to game: <b>flower hunts</b>, <b>pigeon shoots</b> and <b>keep-up fields</b>, plus <b>totems</b> that hand out
      quests to fight or to stop fights. AI players play by the same rules as you and fill the free places.
      They only attack when a kill pays them Prestige: on a devil's or angel's quest, in a duel or a revenge, or for a survivor's bounty.</p>
      <p>There are no teams: everyone plays for themselves. Your goal is to earn <b>Prestige</b> (★). It shows on your
      name tag and on the leaderboard, and every point also pays a <b>coin</b> to spend in the shops.</p>
      <h4>Public or private</h4>
      <ul>
        <li><b>Public game</b>: everyone who picks it plays together, with AI players filling the places humans do not take.</li>
        <li><b>Private game</b>: alone, with as many AI players as you like, or with friends: click <b>Invite friends</b>
        (bottom right) and send them the link.</li>
      </ul>
      <h4>Finding your way</h4>
      <ul>
        <li>Game spots are on your map. Totems are not: they are hidden around the land, and you have to find them
        (or sense them, see <i>Quests</i>). Once found, a totem stays on your map until you come back and it has moved.</li>
        <li>After a game ends, its spot moves somewhere else.</li>
        <li>Streams can only be crossed at bridges, and hills slow you down.</li>
        <li>The world has no edge: walk off one side and you come back in on the other.</li>
      </ul>
      <h4>Reading the screen</h4>
      <ul>
        <li><b>Top middle</b>: what you are doing, the time left, and where to go next.</li>
        <li><b>Top right</b>: the Prestige leaderboard.</li>
        <li><b>Bottom left</b>: your stamina and Sixth sense bars, and your coins.</li>
        <li><b>Bottom right</b>: the minimap, north up. Hold <kbd>Tab</kbd> for the whole map.</li>
      </ul>
      <h4>Map colours</h4>
      <ul class="legend">
        <li>${dot('hunt')}Flower hunt: green when free, ${dot('running')}pink while it runs</li>
        <li>${dot('shoot')}Pigeon shoot: blue when free, ${dot('shooting')}orange while it runs</li>
        <li>${dot('keepup')}Keep-up field: violet post with a ball on top</li>
        <li>${dot('devil')}Devil totem ${dot('angel')}Angel totem ${dot('survival')}Survival totem ${dot('revive')}Revival totem (ghosts only) ${dot('judge')}Judge totem (ghosts only) ${dot('shop')}Shop (ghosts only) ${dot('shack')}Weapon shack (the living only)</li>
        <li>An orange ring: a survivor (your own group always, others while they light up)</li>
      </ul>`,
  },
  {
    id: 'keys',
    title: 'Keys',
    html: () => `
      <table class="keys">
        <tr><td><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></td><td>Move, relative to the camera. You always face where the camera looks, so <kbd>S</kbd> walks backwards (a little slower). The arrow keys also move forward and back, and turn the camera.</td></tr>
        <tr><td>Mouse</td><td>Look around. Click the game to lock the mouse, or drag to look. The wheel zooms.</td></tr>
        <tr><td>Mouse up, <kbd>R</kbd> / <kbd>V</kbd></td><td>Look and aim up or down, for example into the trees at a pigeon shoot.</td></tr>
        <tr><td><kbd>Shift</kbd></td><td>Sprint. Uses stamina.</td></tr>
        <tr><td><kbd>C</kbd></td><td>Sneak: move slower and stay hidden. Press again, or sprint, to stop.</td></tr>
        <tr><td><kbd>Space</kbd></td><td>Jump, about ${r1(JUMP_HEIGHT)} m high. Costs a little stamina. The only way to touch a keep-up ball.</td></tr>
        <tr><td><kbd>E</kbd> (hold)</td><td>Interact: start a game at its totem or post, pick a flower, borrow a catapult, get a keep-up ball,
        take a totem's quest, come back to life at a revival totem (or for revenge at a judge totem), open a weapon shack, or open a shop as a ghost.</td></tr>
        <tr><td><kbd>F</kbd> or left click</td><td>Use what you hold, toward where you look: swing a blade, shoot a bow, raise the shield (hold to keep it up), or sling a stone.
        A click only does this while the mouse is locked.</td></tr>
        <tr><td><kbd>Q</kbd></td><td>Sixth sense: a beam of light marks the nearest flower. On a revenge: where your killer is. As a ghost: sense the way to a revival totem.</td></tr>
        <tr><td><kbd>T</kbd>, then <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></td><td>Totem finding spell: any totem, a devil totem or an angel totem. As a ghost who can take revenge: the way to a judge totem.</td></tr>
        <tr><td><kbd>G</kbd> (or <kbd>T</kbd>, then <kbd>4</kbd>)</td><td>Sense your friends: are they in this game, and which way.</td></tr>
        <tr><td><kbd>B</kbd>, then <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></td><td>Rituals: call for a duel with anyone or with a friend, stop looking for one,
        during a duel sense where your opponent is, or find the nearest devil (always the last one). Keep still while it lasts.</td></tr>
        <tr><td><kbd>Tab</kbd> (hold)</td><td>The whole map.</td></tr>
        <tr><td><kbd>X</kbd></td><td>Close a game's result card.</td></tr>
        <tr><td><kbd>Esc</kbd></td><td>Close a menu, the shop or this manual.</td></tr>
        <tr><td><kbd>M</kbd></td><td>Music on or off.</td></tr>
        <tr><td><kbd>N</kbd></td><td>Radio: the next song you own (<kbd>Shift</kbd>+<kbd>N</kbd>: the one before). Buy more in the shops.</td></tr>
        <tr><td><kbd>H</kbd></td><td>Open or close this manual.</td></tr>
        <tr><td><kbd>P</kbd></td><td>Pause, only when you play alone: a shared game cannot be paused.</td></tr>
      </table>`,
  },
  {
    id: 'skills',
    title: 'Skills',
    html: () => `
      <p>Before you play you spend <b>${SKILL_BUDGET} skill points</b> over three skills, at most ${MAX_RANK} in one. Everyone has
      the same budget, so every build is a trade-off. The table shows each skill at rank 0, 4 and ${MAX_RANK}.</p>
      <table class="ranks-table">
        <tr><th></th><th>Rank 0</th><th>Rank 4</th><th>Rank ${MAX_RANK}</th></tr>
        <tr><th colspan="4" class="skill-name">Sight</th></tr>
        ${rankRow('See flowers in the open', sightRange, 'm')}
        ${rankRow('See flowers hidden in bushes', hiddenSightRange, 'm')}
        ${rankRow('Make out a pigeon among the leaves', pigeonSightRange, 'm')}
        ${rankRow('Notice a totem', totemSightRange, 'm')}
        ${rankRow('Spot a moving sneaker this far off your line of sight', (s) => SNEAK_WIDTH_MOVING * sightFactor(s), 'm', r2)}
        <tr><th colspan="4" class="skill-name">Sixth sense</th></tr>
        ${rankRow('Size of the bar', senseMax, '')}
        ${rankRow('Refills per second', senseRegen, '', r2)}
        ${rankRow('Flower sense reaches', senseRange, 'm')}
        ${rankRow('Totem compass lasts', seekDuration, 's')}
        <tr><th colspan="4" class="skill-name">Running</th></tr>
        ${rankRow(`Sprint speed (walking: ${r1(WALK_SPEED)} m/s)`, sprintSpeed, 'm/s')}
        ${rankRow('Stamina: seconds of sprint', staminaMax, 's')}
      </table>
      <h4>Sight</h4>
      <p>You can only see, and so only pick, flowers within range. Flowers hidden in bushes sparkle only when you are
      close. At a pigeon shoot, Sight sets how far away you spot a pigeon sitting in a tree; one in flight is always easy to see.
      Sight also lets you spot sneaking players without looking quite so precisely at them.</p>
      <h4>Sixth sense</h4>
      <p>A bar, like stamina, that refills over time. Each use costs some of it:</p>
      <ul>
        <li><kbd>Q</kbd> <b>Sense a flower</b> (${SENSE_COST.flower}): a beam of light marks the nearest flower for ${SENSE_REVEAL_SECONDS} s, even one
        you cannot see yet, and an arrow at the top points to it.</li>
        <li><kbd>T</kbd> <b>Find a totem</b>: any quest totem (${SENSE_COST.any}), or a devil, angel or survival totem (${SENSE_COST.kind}, keys <kbd>2</kbd>, <kbd>3</kbd> and <kbd>5</kbd>). A compass leads to the
        nearest one; it ends when you are within ${SEEK_ARRIVE} m, and moves on to the next if someone takes yours first.</li>
        <li><b>As a ghost</b>, <kbd>Q</kbd> senses the way to a revival totem (${SENSE_COST.revive}). If you can take revenge, <kbd>T</kbd>
        senses the way to a judge totem (${SENSE_COST.kind}).</li>
        <li><b>On a revenge</b>, <kbd>Q</kbd> senses your killer (${SENSE_COST.revenge}) instead of a flower: a compass points to them for ${REVENGE_COMPASS_SECONDS} s.</li>
        <li><kbd>G</kbd> <b>Sense your friends</b> (${SENSE_COST.friends}): tells you which of your friends are in this game, and for
        ${friendSenseDuration(at(4))} s at rank 4 (${friendSenseDuration(at(0))} s at 0, ${friendSenseDuration(at(8))} s at 8) a compass points to
        each of them, with a green ring on your map, wherever they are. Add friends under <i>Friends</i> on the start screen: give
        them your friend code and add theirs.</li>
      </ul>
      <h4>Running</h4>
      <p>Sprinting drains stamina, which comes back at ${r1(STAMINA_REGEN)} s per second while you do not sprint. Run it dry and the
      bar turns red: you are exhausted until it recovers. Careful: sprinting over a flower in the open <b>tramples</b> it,
      and sprinting near trees scares pigeons off.</p>`,
  },
  {
    id: 'sports',
    title: 'Sports',
    html: () => `
      <p>Sports are open to everyone: anyone can walk in and play, also after someone else started. Starting a game gives
      no special role or reward. Everyone carries a weapon, so a devil may still come by.</p>
      <h4>${dot('hunt')}Flower hunt</h4>
      <ol>
        <li>Find a hunt spot on your map and hold <kbd>E</kbd> at the <b>flower totem</b> (a basket of flowers) in its middle.</li>
        <li>${FLOWERS_PER_GAME} flowers appear in the area, some in the open, some hidden in bushes.</li>
        <li>Walk up to a flower you can see and hold <kbd>E</kbd> for ${r1(PICK_TIME)} s to pick it.</li>
      </ol>
      <ul>
        <li>A hunt lasts <b>${GAME_DURATION} s</b>. It ends early when every flower is gone, and stops when nobody has been in the
        area for ${ABANDON_SECONDS} s.</li>
        <li>Sprinting over a flower in the open tramples it, whoever it was meant for.</li>
      </ul>
      <h4>${dot('shoot')}Pigeon shoot</h4>
      <ol>
        <li>Find a shoot spot (a large wooded area) and hold <kbd>E</kbd> at the <b>pigeon totem</b> (a big pigeon on a perch)
        to start a <b>${SHOOT_DURATION} s</b> shoot. If one is already running, <kbd>E</kbd> there lends you a catapult.</li>
        <li>${PIGEONS_PER_SHOOT} pigeons sit on top of the tree crowns. Look up (mouse up, or <kbd>R</kbd>) and shoot with <kbd>F</kbd> or
        click. The crosshair shows where your shot goes, and a shot aimed close to a pigeon goes to its height.
        After a shot a ring fills around it while you reload (a crossbow shows no bolt until then).</li>
        <li>The catapult draws in ${r2(CATAPULT_DRAW)} s. Its stones fly in an arc and never hurt players.</li>
      </ol>
      <ul>
        <li>Pigeons fly up when someone sprints within ${STARTLE_SPRINT} m, walks within ${STARTLE_WALK} m, a shot passes close, or a
        neighbour is hit. Usually they land in another tree, but ${pct(PIGEON_FLEE_CHANCE)} leave for good. Creep, do not sprint.</li>
        <li>A pigeon in flight is the hard shot, and pays double.</li>
        <li>The catapult goes back when you walk out of the area or the shoot ends. A devil's bow can hit pigeons too.</li>
        <li>A shoot ends when time runs out or no pigeons are left, and stops when the area has been empty for ${ABANDON_SECONDS} s.</li>
      </ul>
      <h4>${dot('keepup')}Keep-up</h4>
      <ol>
        <li>Hold <kbd>E</kbd> at a keep-up post. It tosses a ball up to come down in front of you.</li>
        <li><b>Jump</b> (<kbd>Space</kbd>) into the ball to touch it. Standing, it falls past you. One ball per jump.</li>
        <li>A touched ball flies about ${BALL_PASS_DIST} m toward where you look: too far to reach yourself, and you cannot touch it
        twice in a row anyway. Someone else has to catch it, by jumping into it.</li>
      </ol>
      <ul>
        <li>The first touch (the serve) pays nothing. Every catch after that pays the passer and the catcher alike.</li>
        <li>Bounces scatter a little, so read the flight and run. Nothing marks where a ball lands, but its shadow helps.</li>
        <li>A ball that touches the ground is gone. The post hands out a ball every ${r1(BALL_DISPENSE_DELAY)} s, so a crowd can keep
        several up. After ${BALL_RESERVE} balls the post moves somewhere else.</li>
        <li>Anyone except the last toucher may catch, passers-by included.</li>
      </ul>`,
  },
  {
    id: 'quests',
    title: 'Quests & fights',
    html: () => `
      <p>Nobody starts with a weapon: buy one with coins at a <b>weapon shack</b> (see <i>Weapon shacks</i>), and you lose it when you die.
      Your first coins come from Prestige, for instance by picking flowers.
      <kbd>F</kbd> or click attacks where you look. Anyone can kill anyone, but a kill only pays during a quest that rewards it.</p>
      <ul>
        <li><b>Sword</b>: the first swing is raised for ${r1(SWORD_WINDUP)} s before it strikes, so others see it coming. Press again
        right after a strike for a quicker backhand, then an overhead finisher with more reach. Every strike lunges forward.</li>
        <li><b>Bow</b>: drawing takes ${r1(BOW_DRAW)} s. The arrow flies in an arc and comes down at the distance of whoever is closest
        to your aim. Arrows can sail over heads and stop at trees, boulders and the ground.</li>
      </ul>
      <p>Totems hand out quests of ${QUEST_SECONDS} s. You can have one quest at a time. It ends when the time runs out, or when you are
      killed. A totem moves somewhere else when its quest is taken, and returns ${QUEST_TOTEM_RESPAWN} s later.
      Totems are not on your map until you have found one: you notice it when you get close enough (see <i>Sight</i>),
      or use the totem finding spell (<kbd>T</kbd>).</p>
      <h4>${dot('devil')}Devil quest: hunt players</h4>
      <p>Hold <kbd>E</kbd> at a red devil totem: every kill pays <b>+${PRESTIGE_PER_KILL}</b> while the quest runs. Devils wear big red horns and a pointed tail, their eyes glow red and their name tag has a red rim.
        Empty-handed, the totem gives you a weapon (any but the shield).</p>
      <h4>${dot('angel')}Angel quest: hunt the devils</h4>
      <p>Hold <kbd>E</kbd> at a gold angel totem: every devil you kill, or disarm with a shield, pays <b>+${PRESTIGE_PER_DEVIL}</b> while the quest runs. Angels wear a golden halo and white wings, and their name tag has a gold rim.
        Empty-handed, the totem gives you a shield.</p>
      <p>No devil in sight? The <b>devil finding ritual</b> (<kbd>B</kbd>, then the last number, ${SENSE_COST.devil} Sixth sense): keep still for
        ${DEVIL_RITUAL_SECONDS} s, and a compass points to the nearest devil for ${DEVIL_COMPASS_SECONDS} s. Anyone can perform it, on a quest or not.
        Disarming a devil is a good deed and is celebrated; disarming anyone else is not.
        Unless you are a devil yourself, a warning (and a gasp) tells you when a devil is within ${DEVIL_WARN_RANGE} m, even one you cannot see.</p>
      <h4>${dot('survival')}Survival: stay alive together</h4>
      <p>Hold <kbd>E</kbd> at an orange survival totem to call for a survival. Everyone sees the ring around the totem, and the call is
      heard some way off. When ${SURVIVAL_GATHER_SECONDS} s are up, everyone alive within ${SURVIVAL_RANGE} m of the totem who has no quest is in the group.</p>
      <ul>
        <li>The survival lasts <b>${SURVIVAL_SECONDS / 60} minutes</b>. Every ${SURVIVAL_PAY_INTERVAL} s you are alive pays <b>+${SURVIVAL_PAY}</b>:
        <b>+${(SURVIVAL_SECONDS / SURVIVAL_PAY_INTERVAL) * SURVIVAL_PAY}</b> if you make it to the end.</li>
        <li>Anyone outside your group who kills one of you gets <b>+${SURVIVAL_BOUNTY}</b>, with or without a quest.</li>
        <li>Survivors carry a little flame. At the start and every ${SURVIVAL_REVEAL_INTERVAL} s after, they <b>light up</b> for
        ${SURVIVAL_REVEAL_SECONDS} s: a beam of light over them, and a compass and map ring for everyone else. Move on after that!</li>
        <li>Dying puts you out; the others carry on. Your group is on your map, so you can stay together.</li>
        <li>Watch out for gangs: other players band together and wait until they outnumber you before they strike.</li>
      </ul>
      <h4>Duel: one opponent, high stakes</h4>
      <p>A duel needs no totem: it starts with a <b>ritual</b>. Rituals draw on your Sixth sense, like its spells: the cost is paid
      when you start one, even if it is broken off. Press <kbd>B</kbd> (${SENSE_COST.duel}) and keep still for ${DUEL_RITUAL_SECONDS} s; moving,
      attacking, jumping or getting hit breaks it off, and everyone sees the red bar over your head while it lasts.</p>
      <ul>
        <li>After the ritual you look for a duel. As soon as someone else does too, wherever they are, you are matched for a duel of
        ${DUEL_SECONDS / 60} minutes, each with the weapon you carry; with none, you are lent a <b>sword</b> until it is over. You can do other things while you wait.</li>
        <li>A duel runs in the background. Call for one during a quest, and during a duel take a devil's or angel's quest, join a
        survival, hunt flowers or borrow a catapult at a pigeon shoot: your weapon (or the lent sword) comes back when the catapult goes back.</li>
        <li><b>Friends only</b> (<kbd>B</kbd>, then <kbd>2</kbd>): you are only matched with one of your friends who looks for a duel too.</li>
        <li>Whoever kills the other takes <b>${DUEL_STAKE} Prestige</b> from them: the winner gains what the loser loses. Coins are
        not touched.</li>
        <li>At the start you get a glimpse of where your opponent is. After that, the <b>compass ritual</b> (<kbd>B</kbd>, then <kbd>1</kbd>, ${SENSE_COST.compass}):
        keep still for ${COMPASS_RITUAL_SECONDS} s, and a compass points to them for only ${DUEL_COMPASS_SECONDS} s.</li>
        <li>Nobody pays when time runs out, or when someone else kills one of you: the duel is over for both.</li>
        <li>Duelists wear a red headband. Losing a duel gives no revenge: you agreed to it.</li>
      </ul>
      <h4>${dot('judge')}Revenge: only from the ghost world</h4>
      <p>Killed by someone? As a ghost, go to a <b>judge totem</b> instead of a revival totem and hold <kbd>E</kbd>
      (<kbd>T</kbd> senses the way). A judge wears a black robe and a white wig, with the scales of justice turning above:
      only ghosts can see them, there are fewer of them than devil totems, and they never run out or move. You come back to life there with a revenge quest on your killer, for ${REVENGE_SECONDS / 60} minutes, and a weapon (any but the shield).</p>
      <ul>
        <li>You get a glimpse of where your killer is at the start; after that, <kbd>Q</kbd> (${SENSE_COST.revenge}) shows a compass to them
        for ${REVENGE_COMPASS_SECONDS} s.</li>
        <li>Killing your killer pays <b>+${REVENGE_REWARD}</b>. Nobody else counts.</li>
        <li>Your killer is warned the moment you swear it, and sees how long your revenge has left, but not where you are.</li>
        <li>Your killer cannot take revenge back for that kill.</li>
        <li>The chance is gone once you come back to life at a revival totem, or your killer leaves the game.</li>
        <li>Avengers wear a red headband.</li>
      </ul>
      <h4>Sneaking: hide from devils</h4>
      <p>Press <kbd>C</kbd> to sneak, and you are only seen by whoever keeps looking right at you. See <i>Sneaking</i>.</p>
      <h4>${dot('revive')}Ghosts and revival</h4>
      <ul>
        <li>Anyone hit by a blade or an arrow becomes a <b>ghost</b> where they fell, and loses their quest. You keep
        your Prestige and coins, but lose your weapon (it may drop for others to take, see <i>Weapon shacks</i>): you come back empty-handed.</li>
        <li>Ghosts float fast and drift through the living, but cannot pick, play, fight or take quests.</li>
        <li>Find a cyan revival totem (<kbd>Q</kbd> senses the way) and hold <kbd>E</kbd> to come back. Only ghosts see them. Each one moves elsewhere after use.</li>
        <li>Or, if someone killed you, take revenge at a judge totem, which only ghosts see (see <i>Revenge</i>).</li>
        <li>After reviving you cannot be hit for ${REVIVE_SAFE_SECONDS} s.</li>
      </ul>`,
  },
  {
    id: 'sneaking',
    title: 'Sneaking',
    html: () => `
      <p>Press <kbd>C</kbd> to sneak. You move at ${pct(SNEAK_SPEED)} of walking speed, look see-through, and are not on anyone's
      map. <kbd>C</kbd> again, or sprinting, stops sneaking. Attacking gives you away.</p>
      <h4>Being spotted</h4>
      <p>Others only see you by <b>looking right at you</b>. Picture a band along the middle of their view, as wide as how well you
      hide. Once you have been inside it for ${SPOT_SECONDS} s in a row, they spot you. A quick look around finds nobody, and if you
      leave the band before then, the count starts over.</p>
      ${sneakBands()}
      <p>The band is the same width all the way along, so the further away you are, the more precisely they must look: right next
      to them, anywhere in their view will do; far off, they must aim almost exactly at you. Only the blind spot behind them
      (${Math.round((BLIND_SPOT_ANGLE * 180) / Math.PI)}°) never sees you, however close. Nobody spots you from further than ${SPOT_RANGE} m.
      Players with more Sight have slightly wider bands.</p>
      ${sneakTimeline()}
      <p>While someone looks at you, you slowly fade in on their screen, so they can tell someone is there. Once spotted, you stay
      in sight while they keep looking, and for ${SPOT_GRACE} s after they look away. Someone who sees you when you start sneaking
      keeps seeing you while they keep looking at you.</p>
      <h4>How precisely they must look</h4>
      <p>How far off the middle of their view you can be, and still be found (for an average Sight):</p>
      <table class="ranks-table">
        <tr><th></th>${SNEAK_BANDS.map((b) => `<th>${b.label}</th>`).join('')}</tr>
        ${[2, 5, 10, 20, 40]
          .map(
            (d) =>
              `<tr><td>${d} m away</td>${SNEAK_BANDS.map((b) => `<td>±${degrees(Math.atan(b.width / d))}°</td>`).join('')}</tr>`,
          )
          .join('')}
      </table>
      <h4>Tips</h4>
      <ul>
        <li>Keep still: after a moment you lie flat, and your band shrinks to ${SNEAK_WIDTH_STILL} m. Next to a tree it is
        ${SNEAK_WIDTH_TREE} m, and inside a bush ${SNEAK_WIDTH_BUSH} m.</li>
        <li>Stay out of the way someone is looking: in the blind spot behind them, you are never seen.</li>
        <li>The status line tells you when someone is looking right at you, and when you have been spotted.</li>
        <li>Devils remember where they last saw or heard you and come looking. They stop and stare at the bushes and trees
        around that spot, starting in the direction you were going.</li>
      </ul>
    `,
  },
  {
    id: 'shacks',
    title: 'Weapon shacks',
    html: () => `
      <p>${dot('shack')}Weapon shacks are small orange-roofed huts that <b>only the living</b> can see, on the map too. Walk up to one
      and press <kbd>E</kbd> to open its rack; <kbd>E</kbd> or <kbd>Esc</kbd> closes it.</p>
      <ul>
        <li>You carry <b>one thing at a time</b>: what you buy takes the place of what you carry.</li>
        <li>It is yours <b>until you die</b>. Coming back to life, you have nothing until you buy again or pick one up.</li>
        <li>When someone dies, their weapon has a ${pct(WEAPON_SURVIVAL)} chance to <b>drop to the ground</b>; otherwise it breaks. Anyone alive
        can pick it up with <kbd>E</kbd>, leaving what they carried in its place. It is gone after ${DROPPED_SECONDS} s.</li>
        <li>Weapons are paid for with coins, at a fixed price each.</li>
      </ul>
      <table>
        ${WEAPONS.map((w) => `<tr><td><b>${w.name}</b> · ◉ ${w.price}</td><td>${w.blurb}</td></tr>`).join('')}
      </table>
      <h4>The shield</h4>
      <ul>
        <li>Press <kbd>F</kbd> or click to raise it, and hold to keep it up. It covers you from the front: blades and arrows coming
        from there are stopped.</li>
        <li>Behind a raised shield you move at ${pct(SHIELD_SPEED)} of your speed. After lowering it, it takes ${r1(BLOCK_COOLDOWN - BLOCK_TIME)} s
        before you can raise it again.</li>
        <li>Raise it into someone, or walk into them with it up, and once it has been up for ${r1(BASH_DELAY)} s you knock their weapon out of their hands. They carry nothing until
        they buy another at a shack or pick one up.</li>
        <li>A shield cannot kill. In a duel, losing your weapon to a shield ends the duel with no winner.</li>
      </ul>`,
  },
  {
    id: 'shops',
    title: 'Shops',
    html: () => `
      <p>Every Prestige point you earn also pays ${COINS_PER_PRESTIGE === 1 ? 'one coin' : `${COINS_PER_PRESTIGE} coins`}. Prestige is your score; coins are what you spend.</p>
      <ul>
        <li>Shops are violet market stalls that <b>only ghosts</b> can see, on the map too. Dying is when you go shopping.</li>
        <li>Walk up to one and press <kbd>E</kbd> to open it; <kbd>E</kbd> or <kbd>Esc</kbd> closes it, and so does walking away. At a
        revival totem, <kbd>E</kbd> brings you back to life instead.</li>
        <li>Shops sell hats, glasses and masks, scarves, capes, backpacks and wings, and shoes: one item per slot is worn and
        everyone sees it. They are only for looks: nothing changes how you play.</li>
        <li>Buying an item puts it on. At a shop you can swap between items you own.</li>
        <li>A ★ item costs ${PRICE_BASE} coins and the price grows ×${PRICE_TIER_GROWTH} with every ★. Every item you own makes the next
        one ${pct(PRICE_OWNED_GROWTH - 1)} dearer.</li>
        <li>The <b>♪ Music</b> tab sells songs for the background music: a waltz, a sea shanty, chiptune, bossa nova and a ghost
        choir. They are priced like clothes. A song you buy starts playing; press <kbd>N</kbd> during play to switch your radio
        between the songs you own (<kbd>Shift</kbd>+<kbd>N</kbd> goes back). Only you hear your radio.</li>
        <li>Your coins, clothes and songs are kept in this browser for your next game.</li>
      </ul>`,
  },
  {
    id: 'scoring',
    title: 'Scoring',
    html: () => `
      <p>Everything that earns Prestige (and as many coins). Prestige is never taken away.</p>
      <table class="score">
        <tr><th>Flower hunt</th><th></th></tr>
        <tr><td>Pick a flower</td><td class="pts">+${PRESTIGE_PER_FLOWER}</td></tr>
        <tr><th>Pigeon shoot</th><th></th></tr>
        <tr><td>Hit a pigeon sitting in a tree</td><td class="pts">+${PRESTIGE_PER_PIGEON}</td></tr>
        <tr><td>Hit a pigeon in flight</td><td class="pts">+${PRESTIGE_PER_FLYING_PIGEON}</td></tr>
        <tr><th>Keep-up</th><th></th></tr>
        <tr><td>A catch, to the passer and the catcher each</td><td class="pts">+${PRESTIGE_PER_PASS}</td></tr>
        <tr><td>The second catch in a row of the same ball</td><td class="pts">+${PRESTIGE_PER_PASS * 2} each</td></tr>
        <tr><td>Every catch after that (×${MAX_STREAK_MULTIPLIER} at most)</td><td class="pts">+${PRESTIGE_PER_PASS * MAX_STREAK_MULTIPLIER} each</td></tr>
        <tr><th>Quests</th><th></th></tr>
        <tr><td>Kill a player during your devil quest</td><td class="pts">+${PRESTIGE_PER_KILL}</td></tr>
        <tr><td>Kill or disarm a devil during your angel quest</td><td class="pts">+${PRESTIGE_PER_DEVIL}</td></tr>
        <tr><td>Kill your killer during your revenge</td><td class="pts">+${REVENGE_REWARD}</td></tr>
        <tr><td>Every ${SURVIVAL_PAY_INTERVAL} s alive during your survival</td><td class="pts">+${SURVIVAL_PAY}</td></tr>
        <tr><td>Kill a survivor (anyone outside their group)</td><td class="pts">+${SURVIVAL_BOUNTY}</td></tr>
        <tr><td>Win a duel (taken from the loser)</td><td class="pts">+${DUEL_STAKE}</td></tr>
        <tr><td>Lose a duel</td><td class="pts">−${DUEL_STAKE}</td></tr>
        <tr><th>Nothing</th><th></th></tr>
        <tr><td>Starting a game, serving a ball, trampling, dying, or a kill without a quest that pays for it</td><td class="pts">0</td></tr>
      </table>
      <ul>
        <li>Points go to whoever does it, not to whoever started the game.</li>
        <li>Kills only pay while your quest of the right kind runs. Ghosts and just-revived players cannot be hit.</li>
        <li>Revenge pays the most: you have to come back for it, and find your killer.</li>
        <li>Dying costs time, not Prestige: the walk to a revival totem, and the rest of your quest. Only losing a duel costs Prestige.</li>
        <li>When a game you played in ends, a result card shows what you earned and who did best.</li>
      </ul>`,
  },
  {
    id: 'version',
    title: "What's new",
    html: releaseNotesHtml,
  },
];

/** Builds the manual into its overlay and wires the tabs, close button and keys. */
export class Manual {
  private el = document.getElementById('manual')!;

  constructor() {
    const nav = MANUAL_SECTIONS.map((s) => `<button data-tab="${s.id}">${s.title}</button>`).join('');
    const pages = MANUAL_SECTIONS.map((s) => `<section data-page="${s.id}">${s.html()}</section>`).join('');
    this.el.innerHTML =
      '<div class="manual-card" role="dialog" aria-label="Manual">' +
      '<header><h2>Manual</h2><button class="manual-close" title="Close (H or Esc)">×</button></header>' +
      `<nav>${nav}</nav><div class="manual-body">${pages}</div>` +
      '<p class="small foot">Press <kbd>H</kbd> or <kbd>Esc</kbd> to close.</p></div>';
    this.el.querySelector('nav')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.tab) this.show(b.dataset.tab);
    });
    this.el.querySelector('.manual-close')!.addEventListener('click', () => this.close());
    this.el.addEventListener('mousedown', (e) => {
      e.stopPropagation(); // clicks in the manual must not reach the game
      if (e.target === this.el) this.close(); // a click beside the card closes it
    });
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyH') this.toggle();
      else if (e.code === 'Escape') this.close();
    });
    this.show(MANUAL_SECTIONS[0].id);
  }

  get isOpen() {
    return this.el.classList.contains('open');
  }

  show(tab: string) {
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-tab]')) b.classList.toggle('active', b.dataset.tab === tab);
    for (const p of this.el.querySelectorAll<HTMLElement>('[data-page]')) p.hidden = p.dataset.page !== tab;
    this.el.querySelector('.manual-body')!.scrollTop = 0;
  }

  open(tab?: string) {
    if (tab) this.show(tab);
    if (document.pointerLockElement) document.exitPointerLock(); // free the mouse to click the tabs
    this.el.classList.add('open');
  }

  close() {
    this.el.classList.remove('open');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }
}
