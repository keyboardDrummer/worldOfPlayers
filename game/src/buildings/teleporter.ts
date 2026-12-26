import { building, COINS_PER_SHACK } from './building';
import { escapeHtml, r1 } from './format';
import { roadNode, roadsText } from './waypoint';
import { SIGNS } from '../mapIcons';

/** One teleporter (it takes two): very expensive. An average player earns about this in eleven minutes. */
export const TELEPORTER_COST = 1500;
/** Standing on a teleporter's paving, a player is taken to the other one after holding E this long. */
export const TELEPORT_SECONDS = 1.5;

/** A waypoint that also takes people to one other teleporter, however far (see Sim.gateOf). */
export const teleporter = building({
  ...roadNode,
  id: 'teleporter',
  key: 7,
  name: 'Teleporter',
  article: 'a teleporter',
  blurb: 'A waypoint that takes anyone to the teleporter it is linked to, at once.',
  color: 0x3fd0ff,
  cost: TELEPORTER_COST,
  /** What one here would be linked to, and its roads. */
  placing({ sim, me, plan, where }) {
    const to = plan?.gate(me);
    const others = sim.freeGates(me).length;
    if (!others) return `, the first of two: it works once a second one is linked to it${roadsText(plan)}`;
    const which = to ? `linked to ${to.owner === me.id ? 'your' : `${escapeHtml(to.ownerName)}'s`} teleporter ${where(to.pos)}` : 'linked to none yet';
    return `, ${which} (<kbd>0</kbd>: ${to && others === 1 ? 'no link' : 'another'})${roadsText(plan)}`;
  },
  legend: 'teleporter',
  sign: SIGNS.portal,
  manual: {
    look: 'a dark circle with a bright obelisk',
    use: 'see <i>Teleporters</i>',
    section: () => `
    <h4>Teleporters</h4>
    <ul>
      <li>A teleporter is a waypoint that also takes you to <b>one other teleporter</b>, however far away. One costs <b>${TELEPORTER_COST} coins</b>, and it takes two.</li>
      <li>The second one you build is linked to your first. <kbd>0</kbd> chooses another teleporter that has no link yet, also someone else's.</li>
      <li>Stand on it and <b>hold <kbd>E</kbd></b> for ${r1(TELEPORT_SECONDS)} s. Anyone alive can use it, for free, but not on a bike. A stone that stuns you stops it.</li>
      <li>A column of light stands on it when it goes somewhere. If one of the two comes down, the other goes nowhere until a new one is linked to it.</li>
      <li>It comes down like a shack, and pays a devil +${COINS_PER_SHACK}. Lightning does it no harm, and it has no upkeep.</li>
    </ul>
    `,
  },
});
