import { clock, escapeHtml } from './buildings/format';
import { HumanInput } from './input';
import { eBusyHere } from './shack';
import {
  Shack,
  UPKEEP_EVERY,
  UPKEEP_PAYMENTS,
  UPKEEP_WARNING,
} from './sim/shacks';
import { Player, Sim, upkeepIn } from './sim/sim';

/** Seconds as "4:05", or "2 h 05 min" when it is long. */
const lasts = (s: number) => (s < 3600 ? clock(s) : `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`);
const left = (sim: Sim, s: Shack) => {
  const t = sim.upkeepLeft(s);
  return t <= UPKEEP_WARNING ? `<span class="warn">${lasts(t)}</span>` : lasts(t);
};

/** What the prompt says at a waypoint. */
export const upkeepPrompt = (sim: Sim, s: Shack, me: Player) =>
  `Press <kbd>E</kbd> to pay for the upkeep of ${s.owner === me.id ? 'your' : s.owner < 0 ? 'this' : `${escapeHtml(s.ownerName)}'s`} waypoint <small>(paid for ${left(sim, s)})</small>`;

/** Paying ahead for a waypoint's upkeep: E at one opens it, E or Esc closes it, and so does walking away. */
export class WaypointPanel {
  private readonly el = document.getElementById('waypoint')!;
  private open = false;
  private html = '';

  constructor(
    private readonly sim: Sim,
    private readonly me: Player,
    private readonly input: HumanInput,
  ) {
    // Clicks here must not reach the game.
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      const s = this.here();
      if (b && !b.disabled && b.dataset.pay && s) this.input.payUpkeep({ to: s.id, amount: Number(b.dataset.pay) });
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyE' && this.here() && !eBusyHere(this.sim, this.me, this.open)) this.setOpen(!this.open);
      else if (['Escape', 'KeyZ', 'KeyJ', 'KeyB', 'KeyT'].includes(e.code)) this.setOpen(false);
    });
  }

  get isOpen() {
    return this.open;
  }

  /** The waypoint E is about here: a shop or monument within reach goes first. */
  private here() {
    return this.sim.shackAt(this.me) || this.sim.monumentAt(this.me) ? undefined : this.sim.waypointBy(this.me);
  }

  private setOpen(open: boolean) {
    if (open === this.open) return;
    this.open = open;
    this.html = '';
    this.el.style.display = open ? 'block' : 'none';
    if (open && document.pointerLockElement) document.exitPointerLock();
    this.update();
  }

  /** Call every frame. */
  update() {
    if (!this.open) return;
    const { sim, me } = this;
    const s = this.here();
    if (!s) return this.setOpen(false);
    const donors = [...(s.upkeep ?? [])].sort((a, b) => b.coins - a.coins);
    // The time left changes all the time: apart, so that the buttons stay put while you click them.
    const html =
      `<div class="head"><h2>${s.owner === me.id ? 'Your waypoint' : s.owner < 0 ? 'An old waypoint' : `${escapeHtml(s.ownerName)}'s waypoint`}</h2><div class="coins">◉ <b>${me.coins}</b> coins</div></div>` +
      `<p>Its upkeep is ◉ 1 every ${UPKEEP_EVERY} s. It is paid for <b class="left"></b>, and then it falls apart, with its roads.</p>` +
      (donors.length
        ? `<p>Paid ahead: <b>◉ ${upkeepIn(s)}</b></p><ul>${donors.map((d) => `<li>${d.id === me.id ? 'You' : escapeHtml(d.name)}: ◉ ${d.coins}</li>`).join('')}</ul>`
        : '<p>Nobody has paid ahead.</p>') +
      `<div class="row">${UPKEEP_PAYMENTS.map((n) => `<button data-pay="${n}"${me.coins < n ? ' disabled' : ''}>◉ ${n}<small>+${lasts(n * UPKEEP_EVERY)}</small></button>`).join('')}</div>` +
      '<p class="small">Pay as much as you like. Each coin it uses comes from a random player who paid. If it comes down, everyone gets back what was not used of theirs. <kbd>E</kbd> or <kbd>Esc</kbd> closes.</p>';
    if (html !== this.html) this.el.innerHTML = this.html = html;
    const time = left(sim, s);
    const el = this.el.querySelector('.left')!;
    if (el.innerHTML !== time) el.innerHTML = time;
  }
}
