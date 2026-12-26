import { building, SHACK_HP } from './building';
import { clock, pct } from './format';
import { SIGNS } from '../mapIcons';

/** A waypoint on its own. Its roads come on top, by the meter (see roadCost). */
export const WAYPOINT_COST = 30;
/** For a devil who brings one down: less than it costs. */
export const COINS_PER_WAYPOINT = 15;
/**
 * A waypoint is a paved circle to walk over, with a signpost beside it, between two of the four ways a road can leave:
 * this far from the middle, and turned this far from its front. Only the post is solid, and takes hits.
 */
export const WAYPOINT_RADIUS = 1.5;
export const POST_DIST = 1.8;
export const POST_ANGLE = Math.PI / 4;
export const POST_RADIUS = 0.25;
export const POST_HEIGHT = 2.6;

/** A road is this wide to each side of its middle (meters). */
export const ROAD_HALF_WIDTH = 1.2;
/** The longest road between two waypoints, as the crow flies. */
export const ROAD_MAX = 60;
/** Coins per meter of road. */
export const ROAD_METER_COST = 1;
export const roadCost = (length: number) => Math.round(length * ROAD_METER_COST);
/** The living go this much faster on a road, on foot (not while sneaking) and by bike. */
export const ROAD_SPEED = 1.25;
/** The most roads a new waypoint can start with. */
export const ROAD_LINKS = 6;

/** A waypoint's upkeep: one coin this often (seconds), from a random player who put some in it. */
export const UPKEEP_EVERY = 20;
/** The first of its upkeep is in its price: this long (seconds). */
export const UPKEEP_FREE = 300;
/** With less than this left (seconds), its owner and those who paid for it are warned. */
export const UPKEEP_WARNING = 60;
/** This close to its middle, a living player can pay for it. */
export const UPKEEP_REACH = WAYPOINT_RADIUS + 1;
/** What you can put in at once, as often as you like. */
export const UPKEEP_PAYMENTS = [10, 50, 100, 500, 1000];

/** What a waypoint and a teleporter have in common: roads run to them, and only their post is solid. */
export const roadNode = {
  radius: POST_RADIUS,
  height: POST_HEIGHT,
  post: { dist: POST_DIST, angle: POST_ANGLE },
  shop: false,
  roads: true,
  neutral: false,
};

/** For the building prompt: the roads one here would get, and how to choose them. */
export function roadsText(plan: { roads: unknown[]; chosen(): unknown[] } | null): string {
  if (!plan?.roads.length) return ` (no other waypoint within ${ROAD_MAX} m to run a road to yet)`;
  const n = plan.chosen().length;
  const keys = plan.roads.length === 1 ? '<kbd>1</kbd>' : `<kbd>1</kbd>–<kbd>${plan.roads.length}</kbd>`;
  return ` with ${n === 0 ? 'no road' : n === 1 ? '1 road' : `${n} roads`} · ${keys}: roads on and off`;
}

/** Where roads meet (see sim/roads.ts). */
export const waypoint = building({
  ...roadNode,
  id: 'waypoint',
  key: 6,
  name: 'Waypoint',
  article: 'a waypoint',
  blurb: 'Roads run between these: everyone is faster on a road. It needs upkeep.',
  color: 0xd8c39a,
  cost: WAYPOINT_COST,
  devilPay: COINS_PER_WAYPOINT,
  botsWreck: false,
  upkeep: true,
  keepPlacing: true,
  placing: ({ plan }) => roadsText(plan),
  legend: 'road waypoint',
  sign: SIGNS.signpost,
  signSize: 0.65,
  manual: {
    look: 'a paved circle with a signpost',
    use: 'see <i>Roads</i>',
    section: () => `
    <h4 id="roads">Roads</h4>
    <ul>
      <li>Everyone alive is <b>${pct(ROAD_SPEED - 1)} faster on a road</b>, on foot and by bike, whoever built it. Not while sneaking.</li>
      <li>Roads run between <b>waypoints</b>. A waypoint costs ${WAYPOINT_COST} coins, and each road from it to a waypoint that is there already
      costs <b>${ROAD_METER_COST} coin${ROAD_METER_COST === 1 ? '' : 's'} a meter</b> on top, so a road twice as long costs twice as much. A road spans at most ${ROAD_MAX} m.</li>
      <li>While you place one, every waypoint in reach shows a digit and the price of a road to it: press the digit to turn that road on or off.
      The nearest is on to begin with. You can connect to anyone's waypoints. After placing one you go on with the next; <kbd>X</kbd> stops.</li>
      <li>Roads <b>curve</b>. They leave a waypoint along one of its four ways, so turning it bends the road, and they bend around trees and rocks by themselves.</li>
      <li>A road <b>cannot go through a river or canyon</b>, but it takes a bridge that is close to its way.</li>
      <li>A waypoint is brought down like a shack: ${SHACK_HP} hits (on its signpost). <b>All its roads go with it.</b> It pays a devil +${COINS_PER_WAYPOINT}. Storms do it no harm.</li>
      <li>A waypoint needs <b>upkeep</b>: 1 coin every ${UPKEEP_EVERY} s, after the first ${clock(UPKEEP_FREE)} minutes, which are in its price. When there is nothing left to pay it with, it falls apart.</li>
      <li>Stand on one and press <kbd>E</kbd> to <b>pay ahead</b>, as much as you like, for anyone's waypoint. Several players can pay for the same one: each coin it uses comes from a random one of them.</li>
      <li>However a waypoint comes to its end, everyone who paid <b>gets back what was not used</b> of theirs. So do you when you leave the game: the waypoint then has to do without your coins.</li>
    </ul>
    `,
  },
});
