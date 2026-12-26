import {
  FINISHES,
  finishSpec,
  MONUMENT_HITS,
  MONUMENT_MAX,
  MONUMENT_MIN,
  MONUMENT_TEXT_MAX,
  monumentCost,
  monumentHp,
  monumentRadius,
  POSES,
} from '../sim/monuments';
import { building, COINS_PER_SHACK } from './building';
import { SIGNS } from '../mapIcons';

/** A statue of its builder, of the size they choose, which sets what it costs and takes (the numbers are in ../sim/monuments.ts). */
export const monument = building({
  id: 'monument',
  key: 8,
  name: 'Monument',
  article: 'a monument',
  blurb: 'A statue of you, as big as you can pay for, with a donation box.',
  color: 0xd9a520,
  cost: monumentCost(MONUMENT_MIN),
  designed: true,
  sized: ({ monument: m }) =>
    m && {
      cost: monumentCost(m.size),
      hp: monumentHp(m.size),
      radius: monumentRadius(m.size),
      height: m.size,
    },
  shop: false,
  neutral: false,
  // Far too many hits for the time a devil has.
  botsWreck: false,
  chips: ({ monument: m }) => [m ? finishSpec(m.finish).color : 0xa9a79f, 0x8f8d86, 0x5c5a55],
  legend: 'monument',
  sign: SIGNS.statue,
  // In what it is made of.
  signColor: ({ monument: m }) => finishSpec(m?.finish ?? 'stone').color,
  manual: {
    look: 'a statue on a plinth, with a donation box',
    use: 'see <i>Monuments</i>',
    page: {
      id: 'monuments',
      title: 'Monuments',
      html: () => `
      <p>A <b>monument</b> is a statue of yourself, with your name on it. It sells nothing: it shows everyone how rich you were. Only the living see it.</p>
      <h4>Building one</h4>
      <ul>
        <li>Press <kbd>Z</kbd>, then <kbd>8</kbd>. Choose the size, a pose (${POSES.map((p) => p.name.toLowerCase()).join(', ')}), what it is made of (${FINISHES.map((f) => f.name.toLowerCase()).join(', ')}; all but stone gleam)
        and a text of at most ${MONUMENT_TEXT_MAX} characters. Then place it like a shack. It needs more room the bigger it is.</li>
        <li><b>The size sets the price</b>, and twice as high costs four times as much:</li>
      </ul>
      <table><tr><th>Height</th><th>Cost</th><th>Hits</th></tr>${[MONUMENT_MIN, 5, 8, MONUMENT_MAX].map((s) => `<tr><td>${s} m</td><td>◉ ${monumentCost(s)}</td><td>${monumentHp(s)}</td></tr>`).join('')}</table>
      <ul>
        <li>The statue wears what you wear when you build it. It cannot be changed afterwards.</li>
      </ul>
      <h4>The donation box</h4>
      <ul>
        <li>Walk up to someone's monument and press <kbd>E</kbd> to read it and to put coins in its box. They go to its builder at once, wherever they are. That only works while they are in the game.</li>
      </ul>
      <h4>Bringing one down</h4>
      <ul>
        <li>It takes <b>${MONUMENT_HITS} hits for every meter</b>, from any blade or arrow but its builder's. It cracks, then loses an arm, and does not mend.</li>
        <li>Lightning does it no harm.</li>
        <li>It pays a devil the same as a shack: +${COINS_PER_SHACK}.</li>
      </ul>`,
    },
  },
});
