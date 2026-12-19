import { Player, Sim } from './sim/sim';
import { HumanInput } from './input';
import { WEAPONS, Weapon, weaponSpec } from './sim/weapons';
import { weaponThumbnails } from './render/weapons';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * A weapon shack's rack. A living player at a shack presses E to open it, and E or
 * Esc to close it. It also closes when they walk away (or die).
 */
export class ShackPanel {
  private el = $('shack');
  private open = false;
  private html = '';

  constructor(
    private readonly sim: Sim,
    private readonly me: Player,
    private readonly input: HumanInput,
  ) {
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.arm) this.input.arm(b.dataset.arm as Weapon);
      this.render(true);
    });
    // Clicks in the shack must not reach the game.
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      if (e.code === 'Escape') this.setOpen(false);
      // E at a shack; but at a totem, a marker or a ball post E does that instead.
      if (e.code === 'KeyE' && this.sim.shackAt(this.me) && !this.busyHere()) this.setOpen(!this.open);
    });
  }

  /** Whether E means something else here. */
  private busyHere() {
    const sim = this.sim;
    const me = this.me;
    return !!sim.usableTotem(me) || sim.canClaim(me) || !!sim.rangeMarker(me) || !!sim.servable(me) || (!this.open && !!sim.grabbable(me));
  }

  get isOpen() {
    return this.open;
  }

  private setOpen(open: boolean) {
    if (open === this.open) return;
    this.open = open;
    this.el.style.display = open ? 'block' : 'none';
    // Free the mouse so the rack can be clicked.
    if (open && document.pointerLockElement) document.exitPointerLock();
    if (open) this.render(true);
  }

  update() {
    if (!this.sim.shackAt(this.me)) this.setOpen(false);
    if (this.open) this.render();
  }

  private render(force = false) {
    const me = this.me;
    const thumbs = weaponThumbnails();
    const carrying = me.carried ? weaponSpec(me.carried)!.name.toLowerCase() : null;
    const cards = WEAPONS.map((w) => {
      const carried = me.carried === w.id;
      const pic = thumbs.get(w.id);
      const img = pic ? `<img src="${pic}" alt="">` : '<span class="swatch" style="background:#8a8a96"></span>';
      const action = carried
        ? '<button class="worn" disabled>Carrying</button>'
        : `<button data-arm="${w.id}" class="buy" ${me.coins < w.price ? 'disabled' : ''}>◉ ${w.price}</button>`;
      return `<div class="item${carried ? ' worn' : ''}">${img}<div class="name">${w.name}</div><div class="blurb">${w.blurb}</div>${action}</div>`;
    }).join('');
    const html =
      `<div class="head"><h2>Weapon shack</h2><div class="coins">◉ <b>${me.coins}</b> coins</div></div>` +
      `<p class="small">You carry one thing at a time: what you buy takes the place of ${carrying ? `your ${carrying}` : 'empty hands'}, and it is yours until you die. ` +
      `Then you come back with nothing.</p>` +
      `<div class="items">${cards}</div>` +
      '<p class="small">Press <kbd>E</kbd> or <kbd>Esc</kbd> to close the shack.</p>';
    if (!force && html === this.html) return;
    this.html = html;
    this.el.innerHTML = html;
  }
}
