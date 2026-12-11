import { COSMETICS, PRICE_OWNED_GROWTH, SLOTS, SLOT_LABEL, Slot } from './sim/cosmetics';
import { Player, Sim } from './sim/sim';
import { HumanInput } from './input';
import { itemThumbnails } from './render/cosmetics';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

/**
 * The shop's inventory. A ghost at a shop stall presses E to open it, and E or Esc
 * to close it. It also closes when they walk away (or come back to life).
 */
export class ShopPanel {
  private el = $('shop');
  private open = false;
  private tab: Slot = 'hat';
  private html = '';

  constructor(
    private readonly sim: Sim,
    private readonly me: Player,
    private readonly input: HumanInput,
  ) {
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.tab) this.tab = b.dataset.tab as Slot;
      if (b.dataset.buy) this.input.buy(b.dataset.buy);
      if (b.dataset.wear) this.input.wear(b.dataset.wear);
      this.render(true);
    });
    // Clicks in the shop must not reach the game.
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      if (e.code === 'Escape') this.setOpen(false);
      // E at a shop; but at a revival totem E brings you back to life instead.
      if (e.code === 'KeyE' && this.sim.shopAt(this.me) && !this.sim.usableTotem(this.me)) this.setOpen(!this.open);
    });
  }

  /** Whether the shop window is open. */
  get isOpen() {
    return this.open;
  }

  private setOpen(open: boolean) {
    if (open === this.open) return;
    this.open = open;
    this.el.style.display = open ? 'block' : 'none';
    // Free the mouse so the shop can be clicked.
    if (open && document.pointerLockElement) document.exitPointerLock();
    if (open) this.render(true);
  }

  update() {
    if (!this.sim.shopAt(this.me)) this.setOpen(false);
    if (this.open) this.render();
  }

  private render(force = false) {
    const me = this.me;
    const sim = this.sim;
    const thumbs = itemThumbnails(COSMETICS.map((c) => c.id));
    const items = COSMETICS.filter((c) => c.slot === this.tab);
    const tabs = SLOTS.map(
      (s) => `<button class="tab${s === this.tab ? ' on' : ''}" data-tab="${s}">${SLOT_LABEL[s]}${me.outfit[s] ? ' •' : ''}</button>`,
    ).join('');
    const cards = items
      .map((c) => {
        const owned = me.owned.includes(c.id);
        const worn = me.outfit[c.slot] === c.id;
        const cost = sim.priceFor(me, c.id);
        const pic = thumbs.get(c.id);
        const img = pic ? `<img src="${pic}" alt="">` : `<span class="swatch" style="background:${hex(c.color)}"></span>`;
        const action = owned
          ? `<button data-wear="${c.id}" class="${worn ? 'worn' : 'wear'}">${worn ? 'Take off' : 'Wear'}</button>`
          : `<button data-buy="${c.id}" class="buy" ${me.coins < cost ? 'disabled' : ''}>◉ ${cost}</button>`;
        return `<div class="item${worn ? ' worn' : owned ? ' owned' : ''}">${img}<div class="name">${c.name}</div><div class="tier">${'★'.repeat(c.tier + 1)}</div>${action}</div>`;
      })
      .join('');
    const html =
      `<div class="head"><h2>Ghost market</h2><div class="coins">◉ <b>${me.coins}</b> coins</div></div>` +
      `<p class="small">Clothes and accessories are only for looks. Every Prestige point you earn pays a coin. Prices double with each ★, and every item you own makes the next one ${Math.round((PRICE_OWNED_GROWTH - 1) * 100)}% dearer. You own ${me.owned.length}.</p>` +
      `<div class="tabs">${tabs}</div><div class="items">${cards}</div>` +
      '<p class="small">Press <kbd>E</kbd> or <kbd>Esc</kbd> to close the shop. Revival totems are cyan.</p>';
    if (!force && html === this.html) return;
    this.html = html;
    this.el.innerHTML = html;
  }
}
