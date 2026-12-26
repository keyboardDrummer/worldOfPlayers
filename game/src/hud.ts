import type { MonumentDesign } from './sim/monuments';
import type { GameType } from './sim/zones';
import { stormPos, STORMS, STRIKE_RADIUS } from './sim/storm';
import { BOOT_WORN_SECONDS, bootSpec } from './sim/boots';
import { lookOf, mapColorsAt } from './render/zoneLooks';
import {
  angleDiff,
  dist,
  heading,
  sub,
  within,
  wrapDX,
  wrapDZ,
} from './sim/math';
import {
  ANGEL_QUEST_SECONDS,
  ballMultiplier,
  BLOOM_RADIUS,
  bloomPos,
  compassDir,
  CrowdedPlace,
  DEVIL_COMPASS_SECONDS,
  DEVIL_QUEST_SECONDS,
  DEVIL_RITUAL_SECONDS,
  DEVIL_WARN_RANGE,
  FLOWER_GUIDE_SECONDS,
  FLOWER_RITUAL_SECONDS,
  GameResult,
  ghostOnly,
  MAX_STREAK_MULTIPLIER,
  PACK_NEWS_RANGE,
  PACK_SECONDS,
  Player,
  PlayerInput,
  RitualKind,
  ShootGame,
  Sim,
  STEAL_SECONDS,
  STILL_SECONDS,
  SURVIVAL_GATHER_SECONDS,
  SURVIVAL_PAY_INTERVAL,
  SURVIVAL_SECONDS,
  Totem,
  TotemKind,
  TotemMemory,
} from './sim/sim';
import { EMOTES } from './sim/emotes';
import { MUSHROOM_PICK_TIME, MUSHROOM_SECONDS } from './sim/mushrooms';
import {
  CROWN_GLINT_EVERY,
  CROWN_HUNT,
  CROWN_LINGER,
  CROWN_PAY_SECONDS,
  CROWN_SPOT_SECONDS,
  CROWN_VEIL,
  CrownSpot,
} from './sim/crown';
import {
  alive,
  calm,
  DEER_SIGHT,
  DEER_TOUCH,
  deerWatches,
  POINT_BLANK,
  POINT_BLANK_CALM,
} from './sim/herding';
import { Vec2 } from './sim/math';
import {
  seekCost,
  SeekKind,
  SENSE_COST,
  senseMax,
  staminaMax,
} from './sim/skills';
import { CROWN_COLOR, WorldView } from './render/view';
import { buildingTag, escapeHtml } from './buildings/format';
import { kiteText } from './kiting';
import {
  drawIcon,
  ICON_COLORS,
  IconId,
  ICONS,
  iconTag,
  onTile,
} from './mapIcons';
import { priceText } from './shopkeeping';
import { villages } from './sim/shops';
import { upkeepPrompt } from './waypoint';
import {
  killsDeer,
  Weapon,
  WEAPON_WORN_SECONDS,
  weaponClass,
  weaponSpec,
  weaponWithArticle,
} from './sim/weapons';
import { ZEPPELIN_HP } from './sim/zeppelin';
import {
  ROAD_HALF_WIDTH,
  ROAD_MAX,
  ROAD_METER_COST,
  ROAD_SPEED,
} from './sim/roads';
import { RoadPlan } from './roadPlan';
import {
  COINS_PER_SHACK,
  isShop,
  seenByGhosts,
  Shack,
  SHACK_COST,
  SHACK_HP,
  SHACK_SHARE,
  shackCost,
  ShackKind,
  SHACKS,
  shackSpec,
  SHOP_UPKEEP,
  WEAPON_SHARE,
} from './sim/shacks';
import { Friend, friendsByTag } from './friends';
import { contractLeft, contractTerms, contractTitle } from './contractMenu';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const TOTEM_COLORS: Record<TotemKind, string> = ICON_COLORS;
const KEEPUP_COLORS = { free: '#b388ff', rally: '#ff4fd8', rest: '#bbbbbb' };
/** A shack's name in its own colour. */
const shackName = (kind: ShackKind) => `<span class="shack" style="color:${hex(shackSpec(kind).color)}">${shackSpec(kind).name.toLowerCase()}</span>`;
const TOTEM_NAMES: Record<TotemKind, string> = { devil: 'devil totem', angel: 'angel totem', revive: 'revival totem', survival: 'survival totem', judge: 'judge totem', law: 'law totem' };
/** The choices on the totem finding screen, with their key. */
const SEEK_CHOICES: { kind: SeekKind; key: string; label: string }[] = [
  { kind: 'any', key: '1', label: 'Any totem' },
  { kind: 'devil', key: '2', label: '<span class="devil">Devil</span> totem' },
  { kind: 'angel', key: '3', label: '<span class="angel">Angel</span> totem' },
  { kind: 'survival', key: '5', label: '<span class="survival">Survival</span> totem' },
];
/** The places bots get angry at you for joining. */
const FULL_PLACE: Record<CrowdedPlace, string> = { bloom: 'a full flower bloom', shoot: 'a full pigeon shoot', ball: 'a full keep-up game', crown: 'a full hidden crown game' };
/** Your duel opponent or your killer, on the compass and the map. */
const FOE_COLOR = '#ff4f6a';
/** Survivors, when they light up, on the compass and the map. */
const SURVIVOR_COLOR = '#ff8a1f';
/** Your friends, on the compass and the map. */
const FRIEND_COLOR = '#5cf28a';
const CROWN = hex(CROWN_COLOR);
/** How wide the small map is on the screen (pixels, as in style.css). */
const MINIMAP_SIZE = 180;
/** What you protect for another player. */
const CONTRACT_COLOR = '#7fd1ff';
const SHOOT_RUNNING = ICON_COLORS.pigeon;
const pigeonsLeft = (sim: Sim, g: ShootGame) =>
  g.pigeonIds.filter((id) => {
    const pg = sim.pigeon(id);
    return !!pg && (pg.state === 'perched' || pg.state === 'sky' || (pg.state === 'flying' && !pg.leaving));
  }).length;
const fmt = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** What the legend of the whole map has, before the buildings. */
const MAP_LEGEND: [IconId, string][] = [
  ['flower', 'flower you can see'],
  ['pigeon', 'pigeon shoot'],
  ['crown', 'hidden crown'],
  ['ball', 'keep-up field'],
  ['mushroom', 'mushroom you can see'],
  ['deer', 'deer you can see'],
  ['storm', 'storm'],
  ['contract', 'contract to take'],
  ['devil', 'devil totem'],
  ['angel', 'angel totem'],
  ['survival', 'survival totem'],
  ['law', 'law totem'],
  ['revive', 'revival totem (ghosts only)'],
  ['judge', 'judge totem (ghosts only)'],
];

/** The HTML overlay: arena status, prompts, meters, leaderboard and minimap. */
export class Hud {
  private status = $('status');
  private prompt = $('prompt');
  private stamina = $<HTMLDivElement>('stamina-fill');
  private staminaLabel = $<HTMLSpanElement>('stamina-label');
  private staminaText = '';
  private sense = $<HTMLDivElement>('sense-fill');
  private senseLabel = $('sense-label');
  private coins = $('coins');
  private stealth = $('stealth');
  private stealthHtml = '';
  private coinsHtml = '';
  private senseKey = '';
  private compass = $('compass');
  private compassHtml = '';
  private seekMenu = $('seek-menu');
  private seekMenuOpen = false;
  private ritualMenu = $('ritual-menu');
  private ritualMenuOpen = false;
  /** What the ritual menu offers now; it is drawn again when this changes. */
  private ritualMenuKey = '';
  /** Perform a ritual, or stop looking for a duel (wired to the input by the game loop). */
  onRitual: (kind: NonNullable<PlayerInput['ritual']>, friends?: string[]) => void = () => {};
  private buildMenu = $('build-menu');
  private buildMenuOpen = false;
  private buildMenuHtml = '';
  /** The shack you are placing, if any (set by the game loop). */
  placing: { kind: ShackKind; problem: string | null; monument?: MonumentDesign; town?: string } | null = null;
  /** Start placing a shack, turn the one being placed, or stop (wired to the input by the game loop). */
  onPlace: (kind: ShackKind) => void = () => {};
  /** Open the window where you design one of this kind, before you place it. */
  onDesign: Partial<Record<ShackKind, () => void>> = {};
  onTurnShack: (dir: number) => void = () => {};
  /** The roads the waypoint being placed would get (set by the game loop). */
  roadPlan: RoadPlan | null = null;
  onStopPlacing: () => void = () => {};
  /** Events up to this one were looked at for news about your shacks. */
  private newsSeq = -1;
  /** Your monument takes many hits: you are told about them at most this often. */
  private monumentNewsAt = -Infinity;
  private found = $('found');
  private foundTimer = 0;
  /** A warning while someone is on a revenge against you, and who they were last time we looked. */
  private threat = $('threat');
  private threatHtml = '';
  private avengers = new Set<number>();
  /** The totems you found: only these are on your map. */
  readonly memory = new TotemMemory();
  private memoryPrimed = false;
  /** Cast a totem finding spell (wired to the input by the game loop). */
  onSeek: (kind: SeekKind) => void = () => {};
  /** Sense your friends, by their friend tags (wired to the input by the game loop). */
  onSenseFriends: (tags: string[]) => void = () => {};
  /** Your friends by tag: read again whenever you sense them. */
  private friends = new Map<string, Friend>();
  /** A note on the compass until this time (seconds of the page clock). */
  private friendNote: { html: string; until: number } | null = null;
  /** You just found a totem (the game loop adds the sound and sparkles). */
  onFound: (t: Totem) => void = () => {};
  private board = $('board');
  private result = $('result');
  private minimap = $<HTMLCanvasElement>('minimap');
  private bigMap = $<HTMLCanvasElement>('bigmap');
  private bigMapOpen = false;
  private shownResults = 0;
  private slowTimer = 0;
  private resultTimer = 0;
  private boardHtml = '';

  constructor(
    private readonly sim: Sim,
    private readonly me: Player,
    private readonly view: WorldView,
    /** Whether the shop window is open (then the prompt to open it is not needed). */
    private readonly shopOpen: () => boolean = () => false,
  ) {
    $('map-legend').innerHTML = [
      ...MAP_LEGEND.map(([id, text]) => iconTag(id) + text),
      ...SHACKS.filter((b) => b.legend).map((b) => buildingTag(b) + b.legend),
    ].map((x) => `<span>${x}</span>`).join('');
    $('hud').style.display = 'block';
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyX') this.closeResult();
      if (this.placing) {
        if (e.code === 'KeyZ') this.onTurnShack(e.shiftKey ? -1 : 1);
        if (e.code === 'KeyX' || e.code === 'Escape') this.onStopPlacing();
        const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
        if (n && !this.seekMenuOpen && !this.ritualMenuOpen) this.roadPlan?.toggle(Number(n));
        if ((e.code === 'Digit0' || e.code === 'Numpad0') && this.placing.kind === 'teleporter') this.roadPlan?.nextGate(this.me);
      } else if (e.code === 'KeyZ') this.setBuildMenu(!this.buildMenuOpen);
      else if (this.buildMenuOpen) {
        if (e.code === 'Escape') this.setBuildMenu(false);
        const n = /^(?:Digit|Numpad)([0-9])$/.exec(e.code)?.[1];
        const b = n ? this.buildMenu.querySelector<HTMLButtonElement>(`button[data-key="${n}"]`) : null;
        if (b && !b.disabled) this.chooseBuild(b.dataset.kind as ShackKind);
      }
      if (e.code === 'KeyT') {
        this.setRitualMenu(false);
        this.setBuildMenu(false);
        // A ghost looks for a way back: a judge totem if it can take revenge, otherwise a revival totem.
        if (this.me.ghost) this.onSeek(this.sim.canTakeRevenge(this.me) ? 'judge' : 'revive');
        else this.setSeekMenu(!this.seekMenuOpen);
      }
      if (this.seekMenuOpen) {
        if (e.code === 'Escape') this.setSeekMenu(false);
        const choice = SEEK_CHOICES.find((c) => e.code === `Digit${c.key}` || e.code === `Numpad${c.key}`);
        if (choice) this.chooseSeek(choice.kind);
        if (e.code === 'Digit4' || e.code === 'Numpad4') this.senseFriends();
      }
      if (e.code === 'KeyG') this.senseFriends();
      if (e.code === 'KeyB') {
        this.setSeekMenu(false);
        this.setBuildMenu(false);
        this.setRitualMenu(!this.ritualMenuOpen);
      } else if (this.ritualMenuOpen) {
        if (e.code === 'Escape') this.setRitualMenu(false);
        const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
        const b = n ? this.ritualMenu.querySelector<HTMLButtonElement>(`button[data-key="${n}"]`) : null;
        if (b && !b.disabled) b.click();
      }
      if (e.code === 'Tab') {
        e.preventDefault(); // hold Tab for the whole map; the browser would move focus
        this.setBigMap(true);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') this.setBigMap(false);
    });
    window.addEventListener('blur', () => this.setBigMap(false));
    this.buildMenu.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b && !b.disabled) this.chooseBuild(b.dataset.kind as ShackKind);
    });
    this.seekMenu.innerHTML =
      '<div class="title">Find a totem <small>Sixth sense</small></div>' +
      [...SEEK_CHOICES]
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((c) => `<button data-kind="${c.kind}"><kbd>${c.key}</kbd><span class="label">${c.label}</span><span class="cost">${seekCost(c.kind)}</span></button>`)
        .join('')
        .replace(
          '<button data-kind="survival">',
          `<button data-friends="1"><kbd>4</kbd><span class="label"><span class="friend">Friends</span> <small>(also <kbd>G</kbd>)</small></span><span class="cost">${SENSE_COST.friends}</span></button><button data-kind="survival">`,
        ) +
      '<p class="small">A compass leads you to the nearest one for a while, or to each of your friends in this game. <kbd>T</kbd> closes.</p>';
    for (const b of this.seekMenu.querySelectorAll('button')) {
      b.addEventListener('click', () => (b.dataset.friends ? this.senseFriends() : this.chooseSeek(b.dataset.kind as SeekKind)));
    }
  }

  private setSeekMenu(open: boolean) {
    this.seekMenuOpen = open && !this.me.ghost;
    this.seekMenu.style.display = this.seekMenuOpen ? 'block' : 'none';
  }

  private setBuildMenu(open: boolean) {
    this.buildMenuOpen = open && !this.me.ghost;
    this.buildMenu.style.display = this.buildMenuOpen ? 'block' : 'none';
    if (!this.buildMenuOpen) return;
    this.setSeekMenu(false);
    this.setRitualMenu(false);
    this.drawBuildMenu();
  }

  /** The building menu (Z): which shack to build, for how much. */
  private drawBuildMenu() {
    const short = this.me.coins < SHACK_COST;
    const html =
      '<div class="title">Build <small><kbd>Z</kbd> closes</small></div>' +
      SHACKS.map(
        (s) =>
          // One that comes in sizes says in its window how much it takes. The tenth has the 0.
          `<button data-key="${s.key % 10}" data-kind="${s.id}"${!s.sized && this.me.coins < s.cost ? ' disabled' : ''}><kbd>${s.key % 10}</kbd><span class="label">${shackName(s.id)}<br><small>${s.blurb}</small></span><span class="price">${s.sized ? 'from ' : ''}◉ ${s.cost}${s.roads ? '+' : ''}</span></button>`,
      ).join('') +
      (short ? `<p class="note">You have ◉ ${this.me.coins}: a shack costs ◉ ${SHACK_COST}.</p>` : '') +
      `<p class="small">You set the prices of your shacks. At the usual ones you keep ${Math.round(SHACK_SHARE * 100)}% of what others pay, at a smithy or bowyer ${Math.round(WEAPON_SHARE * 100)}%. ` +
      `${SHACK_HP} hits bring it down, and devils are paid for that. Lightning burns it down in one go: pull storms away with kites. Its upkeep is ◉ ${SHOP_UPKEEP} a minute, from your coins: when you cannot pay, it falls apart. ` +
      `A road to a waypoint within ${ROAD_MAX} m costs ◉ ${ROAD_METER_COST} a meter, and makes everyone on it ${Math.round((ROAD_SPEED - 1) * 100)}% faster. A teleporter needs a second one to go to, anywhere on the map.</p>`;
    if (html !== this.buildMenuHtml) this.buildMenu.innerHTML = this.buildMenuHtml = html;
  }

  private chooseBuild(kind: ShackKind) {
    this.setBuildMenu(false);
    if (shackSpec(kind).designed) this.onDesign[kind]?.();
    else this.onPlace(kind);
  }

  /** Another menu opens. */
  closeMenus() {
    this.setSeekMenu(false);
    this.setBuildMenu(false);
    this.setRitualMenu(false);
  }

  private setRitualMenu(open: boolean) {
    this.ritualMenuOpen = open && !this.me.ghost;
    this.ritualMenu.style.display = this.ritualMenuOpen ? 'block' : 'none';
    if (this.ritualMenuOpen) this.drawRitualMenu();
  }

  /** The ritual menu (B): what you can do depends on whether you look for a duel, fight one, or neither. */
  private drawRitualMenu() {
    const me = this.me;
    const sim = this.sim;
    const state = me.duel ? 'duel' : me.duelSeek ? (me.duelSeek.friendsOnly ? 'seekF' : 'seek') : 'free';
    const short = (kind: RitualKind) => me.senseEnergy < SENSE_COST[kind];
    const key = `${state}:${!!me.ritual}:${short('duel')}:${short('compass')}:${short('devil')}:${short('flowerGuide')}`;
    if (key === this.ritualMenuKey) return;
    this.ritualMenuKey = key;
    const button = (n: string, kind: string, label: string, disabled = false, cost?: number) =>
      `<button data-key="${n}" data-kind="${kind}"${disabled ? ' disabled' : ''}><kbd>${n}</kbd><span class="label">${label}</span>` +
      (cost !== undefined ? `<span class="cost">${cost}</span>` : '') +
      '</button>';
    let body = '';
    // Finding the nearest devil or a flower can be done any time: they come last, after the duel's own rituals.
    const devils = sim.hasTotem('devil');
    const find = (n: number) =>
      (!devils
        ? ''
        : button(`${n}`, 'devil', '<span class="devil">Find a devil</span>', !sim.canRitual(me, 'devil'), SENSE_COST.devil) +
      `<p class="small">Keep still for ${DEVIL_RITUAL_SECONDS} s: a compass then points to the nearest devil for ${DEVIL_COMPASS_SECONDS} s.</p>`) +
      button(`${devils ? n + 1 : n}`, 'flowerGuide', '<span class="bloom">Find a flower</span>', !sim.canRitual(me, 'flowerGuide'), SENSE_COST.flowerGuide) +
      `<p class="small">Keep still for ${FLOWER_RITUAL_SECONDS} s: for ${FLOWER_GUIDE_SECONDS} s a compass then leads to the nearest flower, however far, and on to the next when it is gone.</p>`;
    if (state === 'duel') {
      body =
        button('1', 'compass', 'Sense your opponent', !sim.canRitual(me, 'compass'), SENSE_COST.compass) +
        `<p class="small">Keep still for a moment: a compass then points to your opponent for a few seconds. Rituals cost Sixth sense.</p>` +
        find(2);
    } else if (state === 'seek' || state === 'seekF') {
      body =
        `<p class="note">You are looking for a duel${state === 'seekF' ? ' with a friend' : ''}. You are matched with the next player who looks too.</p>` +
        button('1', 'stop', 'Stop looking') +
        find(2);
    } else {
      body =
        button('1', 'duel', '<span class="duel">Duel</span> anyone', short('duel'), SENSE_COST.duel) +
        button('2', 'duelFriends', '<span class="duel">Duel</span> a friend <small>(friends only)</small>', short('duel'), SENSE_COST.duel) +
        `<p class="small">Keep still for a moment to call for a duel (rituals cost Sixth sense). When someone else calls too, you fight with the weapon you carry (a sword is lent if you have none): whoever kills the other takes ${this.here.duel} coins from them. ` +
        `The duel runs in the background: quests, flowers and pigeon shoots go on meanwhile.</p>` +
        find(3);
    }
    this.ritualMenu.innerHTML = '<div class="title">Rituals <small><kbd>B</kbd> closes</small></div>' + body;
    for (const b of this.ritualMenu.querySelectorAll<HTMLButtonElement>('button')) {
      b.addEventListener('click', () => this.chooseRitual(b.dataset.kind!));
    }
  }

  private chooseRitual(kind: string) {
    if (kind === 'duelFriends') {
      const tags = [...friendsByTag().keys()];
      if (!tags.length) {
        this.friendNote = { html: 'You have no friends to duel yet: add their friend codes on the start screen', until: performance.now() / 1000 + 5 };
        this.setRitualMenu(false);
        return;
      }
      this.onRitual('duel', tags);
    } else this.onRitual(kind as RitualKind | 'stop');
    this.setRitualMenu(false);
  }

  /** Sense whether your friends are in this game, and where (G, or 4 on the totem finding screen). */
  private senseFriends() {
    this.friends = friendsByTag();
    const now = performance.now() / 1000;
    if (!this.friends.size) {
      this.friendNote = { html: 'You have no friends to sense yet: add their friend codes on the start screen', until: now + 5 };
    } else if (this.me.senseEnergy < SENSE_COST.friends) {
      this.friendNote = { html: 'Not enough Sixth sense to sense your friends', until: now + 3 };
    } else {
      this.friendNote = null;
      this.onSenseFriends([...this.friends.keys()]);
    }
    this.setSeekMenu(false);
  }

  private chooseSeek(kind: SeekKind) {
    if (this.me.senseEnergy < seekCost(kind) || this.seekMenu.querySelector<HTMLButtonElement>(`button[data-kind="${kind}"]`)?.hidden) return;
    this.onSeek(kind);
    this.setSeekMenu(false);
  }

  update(dt: number) {
    const sim = this.sim;
    const me = this.me;
    this.announceZone();
    // Meters every frame.
    this.stamina.style.width = `${(me.stamina / staminaMax(me.skills)) * 100}%`;
    this.stamina.classList.toggle('exhausted', me.exhausted);
    this.stamina.classList.toggle('winded', !me.exhausted && sim.isWinded(me));
    // Which boots, and how long they last: the bar is shorter in plain shoes.
    const left = Math.max(0, me.bootsUntil - sim.time);
    const bootsText = me.ghost
      ? 'Stamina (Shift)'
      : me.boots === 'plain'
        ? 'Stamina (Shift) · plain shoes: boots at a cobbler'
        : `Stamina (Shift) · ${bootSpec(me.boots)!.name.toLowerCase()} ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    if (bootsText !== this.staminaText) {
      this.staminaText = bootsText;
      this.staminaLabel.textContent = bootsText;
      this.staminaLabel.classList.toggle('wearing-out', me.boots !== 'plain' && left < BOOT_WORN_SECONDS);
    }
    this.sense.style.width = `${(me.senseEnergy / senseMax(me.skills)) * 100}%`;
    const cheapest = me.ghost ? SENSE_COST.revive : Math.min(SENSE_COST.flowerGuide, SENSE_COST.any);
    this.sense.classList.toggle('low', me.senseEnergy < cheapest);
    const senseKey = me.ghost ? (sim.canTakeRevenge(me) ? 'avenger' : 'ghost') : me.quest?.kind === 'revenge' ? 'revenge' : 'alive';
    if (this.senseKey !== senseKey) {
      this.senseKey = senseKey;
      this.senseLabel.innerHTML =
        senseKey === 'avenger'
          ? 'Sixth sense · <kbd>Q</kbd> revival totem · <kbd>T</kbd> judge totem · <kbd>G</kbd> friends'
          : senseKey === 'ghost'
            ? 'Sixth sense · <kbd>Q</kbd> the way back · <kbd>G</kbd> friends'
            : senseKey === 'revenge'
              ? 'Sixth sense · <kbd>Q</kbd> your killer · <kbd>T</kbd> totem · <kbd>G</kbd> friends'
              : 'Sixth sense · <kbd>T</kbd> totem · <kbd>G</kbd> friends · <kbd>B</kbd> rituals · <kbd>Z</kbd> build · <kbd>J</kbd> contracts';
    }
    if (this.ritualMenuOpen) {
      if (me.ghost) this.setRitualMenu(false);
      else this.drawRitualMenu();
    }
    if (this.buildMenuOpen) {
      if (me.ghost) this.setBuildMenu(false);
      else this.drawBuildMenu();
    }
    if (this.seekMenuOpen) {
      if (me.ghost) this.setSeekMenu(false);
      for (const b of this.seekMenu.querySelectorAll('button')) {
        const kind = b.dataset.kind as SeekKind;
        // No such totems in this zone: nothing to find.
        if (!b.dataset.friends) b.hidden = kind === 'any' ? !sim.hasTotem('devil', 'angel', 'survival') : !sim.hasTotem(kind as TotemKind);
        b.disabled = me.senseEnergy < (b.dataset.friends ? SENSE_COST.friends : seekCost(kind));
      }
    }
    // How hidden you are while sneaking.
    let stealth = '';
    if (me.sneaking && me.hideWidth !== null) {
      const where = me.cover === 'bush' ? 'in a bush' : me.cover === 'tree' ? 'by a tree' : me.stillFor >= STILL_SECONDS ? 'keeping still' : 'sneaking';
      // Whether anyone has spotted you, or is looking right at you and will if they keep looking.
      const others = sim.players.filter((o) => o !== me);
      const spotted = others.some((o) => sim.canSeePlayer(o, me));
      const watched = !spotted && others.some((o) => o.watching[me.id] !== undefined);
      stealth = spotted
        ? `<span class="eye">◉</span> <b>Spotted</b>, ${where}: someone kept looking right at you <small>(C to stop)</small>`
        : watched
          ? `<span class="eye">◑</span> <b>Hidden</b>, ${where}: someone is looking right at you <small>(C to stop)</small>`
          : `<span class="eye">◐</span> <b>Hidden</b>, ${where}: only seen by whoever keeps looking right at you <small>(C to stop)</small>`;
    } else if (me.sneaking) stealth = '<span class="eye">●</span> <b>Seen</b>: attacking gives you away';
    if (stealth !== this.stealthHtml) {
      this.stealth.innerHTML = this.stealthHtml = stealth;
      this.stealth.style.display = stealth ? 'block' : 'none';
    }
    // Stolen from, but you have not noticed yet: what is gone still shows.
    const unnoticed = me.robbed && !me.robbed.noticed ? me.robbed : undefined;
    const coins = `<span class="coin">◉</span> <b>${me.coins + (unnoticed?.coins ?? 0)}</b> coins <small>· weapons and boots at shacks; clothes and songs at a market, alive or a ghost</small>`;
    if (coins !== this.coinsHtml) this.coins.innerHTML = this.coinsHtml = coins;

    // Compass arrows toward a sensed flower and toward the totem the finding spell leads to.
    const compassRows: string[] = [];
    const arrow = (to: Vec2, color = '') =>
      `<span class="arrow" style="transform:rotate(${-angleDiff(heading(sub(to, me.pos)), this.view.cameraYaw)}rad)${color ? `;color:${color}` : ''}">▲</span>`;
    const sensed = me.sense && me.sense.flowerId !== null ? sim.flower(me.sense.flowerId) : undefined;
    if (me.sense && me.sense.flowerId === null) {
      compassRows.push(`<div class="none">Sensing… no flower grows anywhere</div>`);
    } else if (sensed && sensed.state === 'growing') {
      compassRows.push(`<div>${arrow(sensed.pos)}<span>${Math.round(dist(me.pos, sensed.pos))} m</span></div>`);
    }
    const sought = sim.seekTarget(me);
    if (me.seek && sought && sought.readyAt <= sim.time) {
      compassRows.push(
        `<div class="seek">${arrow(sought.pos, TOTEM_COLORS[sought.kind])}<span>${TOTEM_NAMES[sought.kind]} · ${Math.round(dist(me.pos, sought.pos))} m</span></div>`,
      );
    } else if (me.seek) {
      compassRows.push(`<div class="none">Sensing… no ${me.seek.kind === 'any' ? 'totem' : TOTEM_NAMES[me.seek.kind]} is out right now</div>`);
    }
    // Your duel opponent or your killer, for the few seconds the compass shows them.
    for (const { foe, kind } of sim.foeCompasses(me)) {
      const who = kind === 'mark' ? 'Your target' : kind === 'revenge' ? (me.quest?.law === undefined ? 'Your killer' : 'The killer') : kind === 'devil' ? 'Devil' : 'Opponent';
      compassRows.push(
        `<div class="seek">${arrow(foe.pos, FOE_COLOR)}<span>${who} ${escapeHtml(foe.name)}${foe.ghost ? ' · a ghost for now' : ''} · ${Math.round(dist(me.pos, foe.pos))} m</span></div>`,
      );
    }
    if (me.devilSense && !sim.sensedDevil(me)) {
      compassRows.push(`<div class="none">${me.devilSense.id === null ? 'Sensing… no devil is out right now' : 'The devil you sensed is a devil no more'}</div>`);
    }
    // Survivors light up now and then for everyone: the nearest one you could hunt.
    let lit: Player | undefined;
    for (const q of sim.players) {
      if (q === me || !sim.isRevealed(q) || !sim.isPrey(me, q)) continue;
      if (!lit || dist(me.pos, q.pos) < dist(me.pos, lit.pos)) lit = q;
    }
    if (lit) {
      const n = sim.survivalGroup(lit).length;
      compassRows.push(
        `<div class="seek">${arrow(lit.pos, SURVIVOR_COLOR)}<span>Survivor ${escapeHtml(lit.name)}${n > 1 ? ` and ${n - 1} more` : ''} · up to +${this.here.bounty} a kill · ${Math.round(dist(me.pos, lit.pos))} m</span></div>`,
      );
    }
    // Where the crown last glinted: a fresh trail for whoever looks for it.
    const crown = sim.crownNear(me);
    if (crown?.glint && !me.crown && sim.time - crown.glint.at < CROWN_GLINT_EVERY) {
      compassRows.push(
        `<div class="seek">${arrow(crown.glint.pos, CROWN)}<span>The crown glinted here ${Math.round(sim.time - crown.glint.at)} s ago · ${Math.round(dist(me.pos, crown.glint.pos))} m</span></div>`,
      );
    }
    // The contracts of other players that you took: the way to what you protect, and whom to kill (Q shows where they are).
    for (const o of sim.contracts) {
      if (!o.takers.includes(me.id)) continue;
      const at = o.kind === 'protect' ? sim.contractAt(o) : undefined;
      const danger = o.kind === 'protect' && sim.players.some((q) => sim.endangers(q, o));
      compassRows.push(
        `<div class="seek">${at ? arrow(at, CONTRACT_COLOR) : ''}<span>${contractTitle(o, me)} · ${contractTerms(o)} · ${contractLeft(o, sim.time)}` +
          (at ? ` · ${Math.round(dist(me.pos, at))} m` : o.kind === 'kill' && !me.ghost ? ` · <kbd>Q</kbd> senses them` : '') +
          (danger ? ' · <b class="devil">in danger!</b>' : '') +
          '</span></div>',
      );
    }
    if (me.duelSeek && !me.ritual) {
      compassRows.push(`<div class="none">Looking for a duel${me.duelSeek.friendsOnly ? ' with a friend' : ''}… <kbd>B</kbd> to stop</div>`);
    }
    // A friend calls for a duel with a friend: tell you how to answer, for as long as they wait.
    if (!me.duelSeek) {
      for (const q of sim.players) {
        if (q === me || !q.duelSeek?.friendsOnly || !q.tag || !this.friends.has(q.tag)) continue;
        const nick = escapeHtml(this.friends.get(q.tag)?.name || q.name);
        const how = me.duel ? 'finish your duel first, then' : me.ghost ? 'come back to life, then' : '';
        compassRows.push(
          `<div class="seek">${arrow(q.pos, FRIEND_COLOR)}<span><span class="duel">${nick} wants to duel a friend</span> · ${how} <kbd>B</kbd> → Duel a friend to answer</span></div>`,
        );
      }
    }
    // Your friends in this game, each with a compass arrow.
    if (me.friendSense) {
      const found = sim.sensedFriends(me);
      if (!me.friendSense.ids.length) compassRows.push('<div class="none">None of your friends is in this game</div>');
      else if (!found.length) compassRows.push('<div class="none">Your friends left this game</div>');
      for (const q of found) {
        const nick = (q.tag && this.friends.get(q.tag)?.name) || q.name;
        const name = nick === q.name ? escapeHtml(nick) : `${escapeHtml(nick)} <small>(${escapeHtml(q.name)})</small>`;
        compassRows.push(
          `<div class="seek">${arrow(q.pos, FRIEND_COLOR)}<span>${name}${q.ghost ? ' · ghost' : ''} · ${Math.round(dist(me.pos, q.pos))} m</span></div>`,
        );
      }
    }
    if (this.friendNote && this.friendNote.until > performance.now() / 1000) compassRows.push(`<div class="none">${this.friendNote.html}</div>`);
    this.compass.style.display = compassRows.length ? 'block' : 'none';
    const compassHtml = compassRows.join('');
    if (this.compassHtml !== compassHtml) this.compass.innerHTML = this.compassHtml = compassHtml;

    this.slowTimer -= dt;
    if (this.slowTimer > 0) return;
    this.slowTimer = 0.1;

    // Finding a totem is a happy moment (not at the very start, for what is already in view).
    const fresh = this.memory.update(sim, me);
    if (this.memoryPrimed) for (const t of fresh) this.celebrate(t);
    this.memoryPrimed = true;

    this.warnOfAvengers();
    this.crownNews();
    this.news();

    // Status line: ghost, quest, game, or where to go.
    const range = sim.rangeOf(me);
    // Sneaking up on deer: when to move and when to keep still matters most.
    const stalking = me.sneaking && killsDeer(me.item) && sim.deer.some((d) => calm(d) && dist(me.pos, d.pos) <= DEER_SIGHT);
    const sg = range?.game;
    const q = me.quest;
    if (me.ghost) {
      const shop = this.nearestShack((s) => s.kind === 'fun');
      const killer = sim.canTakeRevenge(me) ? sim.player(me.revengeOn!) : undefined;
      this.status.innerHTML =
        (me.unwelcome && me.killedBy !== null && me.unwelcome.hunters.includes(me.killedBy)
          ? `${EMOTES.angry} ${escapeHtml(sim.player(me.killedBy)?.name ?? 'Someone')} killed you for joining ${FULL_PLACE[me.unwelcome.place]}.<br>`
          : '') +
        '<b>You are a ghost.</b> Find a <span class="revive">revival totem</span> (cyan) and press <kbd>E</kbd> to come back' +
        (me.seek ? '' : me.senseEnergy >= SENSE_COST.revive ? ' · <kbd>Q</kbd> senses the way' : ' · your Sixth sense is refilling') +
        (killer
          ? `<br>Or take <b class="devil">revenge</b> on ${escapeHtml(killer.name)}: come back at a <span class="judge">judge totem</span> (only ghosts see them) instead` +
            ` and kill them to take up to ${this.here.revenge} coins from them${me.seek ? '' : ' · <kbd>T</kbd> senses the way'}`
          : '') +
        (shop
          ? `<br>Of the shacks, ghosts see only the <span class="shop">markets</span> (violet on your map): clothes and songs for your coins · nearest ${Math.round(dist(me.pos, shop.pos))} m ${compassDir(me.pos, shop.pos)}`
          : '');
    } else if (q) {
      const left = fmt(q.until - sim.time);
      const killer = sim.revengeFoe(me);
      const attack = attackHint(sim, me);
      const pack = sim.packOf(me);
      this.status.innerHTML =
        q.kind === 'revenge'
          ? `${q.law === undefined ? '<b class="devil">Revenge</b> on' : `<b class="law">The law</b> (for ${escapeHtml(sim.player(q.law)?.name ?? 'someone')}): you are after`} ${killer ? escapeHtml(killer.name) : 'nobody'} · ${left} · kill them to take up to ${this.here.revenge} coins from them · <kbd>Q</kbd>: sense them · ${attack}`
          : q.kind === 'survival'
          ? `<b class="survival">Survival</b> · stay alive ${left} · +${q.count} so far, +${this.here.survival} every ${SURVIVAL_PAY_INTERVAL} s` +
            ` · ${this.groupText()} · anyone else who kills you takes what you won, up to ${this.here.bounty} · ${attack}`
          : q.kind === 'devil'
          ? `<b class="devil">${pack.length > 1 ? 'Pack of devils' : 'Devil quest'}</b> · ${left}${pack.length > 1 ? ` · ${this.groupText()}` : ''} · ${q.count} kill${q.count === 1 ? '' : 's'} · a kill takes up to ${this.here.kill} of their coins, the richer the more; <b>+${COINS_PER_SHACK}</b> for bringing down a shack${pack.length > 1 ? ', shared by the pack' : ''}${this.nearestShackText((s) => !pack.some((m) => m.id === s.owner) && s.owner !== me.id)} · ${attack}`
          : `<b class="angel">Angel quest</b> · ${left} · ${q.count} devil${q.count === 1 ? '' : 's'} killed or disarmed · each takes up to ${this.here.devil} coins from a devil (horns, a tail and a red name rim) · ${attack}`;
    } else if (crown && (me.crown || !stalking)) {
      this.status.innerHTML = this.crownText(crown);
    } else if (sg && range && !stalking) {
      this.status.innerHTML =
        `<b class="shoot">Pigeon shoot</b> · ${pigeonsLeft(sim, sg)} pigeons left` +
        ` · you hit <b>${sg.hits[me.id] ?? 0}</b>` +
        (sg.leaving
          ? ' · <span class="warn">the flock is flying off</span>'
          : sim.inSky(sg)
            ? ' · <span class="warn">the pigeons are up in the sky: wait for them to land</span>'
            : '') +
        (sim.canShootPigeons(me)
          ? ` · <kbd>F</kbd>/click: ${me.item === 'slingshot' ? 'sling' : 'shoot'} · a hit or near miss scatters them: shoot together with others`
          : ` · <span class="warn">you cannot hunt with ${weaponWithArticle(me.carried!)}: only with the slingshot (or a bow)</span>`);
    } else if (sim.fieldOf(me) && !stalking) {
      const f = sim.fieldOf(me)!;
      const left = `${f.reserve} ball${f.reserve === 1 ? '' : 's'} left at the post`;
      // The ball that comes down soonest, of those you may touch.
      const b = f.balls.filter((x) => x.lastTouch !== me.id).sort((x, y) => dist(x.pos, x.target) - dist(y.pos, y.target))[0];
      if (b) {
        const mult = ballMultiplier(b.streak);
        const n = f.balls.length;
        this.status.innerHTML =
          `<b class="keepup">Keep-up</b> · ${n} ball${n === 1 ? '' : 's'} in the air · ${left}` +
          (b.lastTouch < 0
            ? ' · a fresh ball: <b>jump</b> into it to serve it where you look'
            : ` · ${b.streak} catch${b.streak === 1 ? '' : 'es'} in a row, next <b>+${mult * this.here.pass}</b>` +
              ` for the passer and the catcher${mult === MAX_STREAK_MULTIPLIER ? ' (max)' : ''}` +
              ' · read where it comes down and <b>jump</b> into it; one ball per jump');
      } else if (f.balls.length) {
        this.status.innerHTML =
          `<b class="keepup">Keep-up</b> · ${left} · <span class="warn">you touched the ball last: someone else has to catch it</span>`;
      } else {
        this.status.innerHTML =
          '<b class="keepup">Keep-up</b>: get a ball at the post and <b>jump</b> into it to send it where you look, ' +
          `too far to catch yourself. Every catch pays the passer and the catcher; catches in a row pay up to ×3. ${left}; ` +
          'when they are gone, the post moves.';
      }
    } else if (!stalking && sim.mushrooms.some((m) => sim.canSeeMushroom(me, m))) {
      const m = sim.mushrooms.filter((x) => sim.canSeeMushroom(me, x)).sort((a, b) => dist(me.pos, a.pos) - dist(me.pos, b.pos))[0];
      this.status.innerHTML =
        `<b class="mushroom">A mushroom!</b> ${Math.round(dist(me.pos, m.pos))} m away. Hold <kbd>E</kbd> for ${MUSHROOM_PICK_TIME} s to pick it; whoever finishes first has it${this.paying('competitiveSafe')}. ` +
        `It rots in ${Math.max(0, Math.ceil(MUSHROOM_SECONDS - (sim.time - m.grewAt)))} s.`;
    } else if (sim.deer.some((d) => alive(d) && sim.canSeeDeer(me, d))) {
      const herd = sim.deer.filter((d) => alive(d) && sim.canSeeDeer(me, d));
      const near = Math.round(Math.min(...herd.map((d) => dist(me.pos, d.pos))));
      const unaware = herd.every(calm);
      this.status.innerHTML = herd.some((d) => d.state === 'cornered')
        ? `<b class="deer">Cornered!</b> Draw the circle tight, then ${killsDeer(me.item) ? `strike a deer or shoot it from within ${POINT_BLANK} m (<kbd>F</kbd>/click)` : 'let someone with a bow or a blade kill a deer: yours cannot'}${this.paying('cooperativeSafe')}.`
        : !killsDeer(me.item)
          ? `<b class="deer">Deer!</b> ${near} m away. It takes a bow or a blade to kill one${me.item === 'slingshot' ? '; a stone only makes them run' : ''}${this.paying('cooperativeSafe')}.`
          : near < POINT_BLANK_CALM && weaponClass(me.item) === 'bow' && unaware
          ? `<b class="deer">Close enough!</b> An arrow at a deer hits from here (<kbd>F</kbd>/click)${this.paying('cooperativeSafe')}.`
          : unaware && me.sneaking && herd.some((d) => deerWatches(d, me))
          ? `<b class="deer">Don't move!</b> ${near} m away, and a deer looks your way. Keep still until they all have their backs to you.`
          : unaware && me.sneaking && near <= DEER_SIGHT
          ? `<b class="deer">Go on!</b> ${near} m away, with their backs to you. ${weaponClass(me.item) === 'bow' ? `Shoot from within ${POINT_BLANK_CALM} m; at ${DEER_TOUCH} m they notice you` : `They notice you at ${DEER_TOUCH} m: only a spear reaches that far`}.`
          : `<b class="deer">Deer!</b> ${near} m away. Surround them with at least three players, or sneak up (<kbd>C</kbd>): within ${DEER_SIGHT} m, move only while they have their backs to you${this.paying('cooperativeSafe')}.`;
    } else if (sim.growingFlowers().some((f) => sim.canSee(me, f))) {
      this.status.innerHTML =
        `<b>Flowers!</b> Hold <kbd>E</kbd> at one to pick it${this.paying('soloSafe')}. New ones only grow at the front of the bloom, on the ground it reaches: move along with it. Sprinting tramples them.`;
    } else {
      const nearRange = sim.nearestRange(me.pos);
      const runningShoot = sim.nearestRange(me.pos, (r) => !!r.game && !r.game.leaving);
      if (nearRange && !nearRange.game && dist(me.pos, nearRange.arena.center) < nearRange.arena.radius) {
        this.status.innerHTML = 'No pigeons here now: a new flock is on its way somewhere.';
      } else {
        const rally = this.nearestField(true);
        const shoots: string[] = [];
        if (runningShoot) shoots.push(`a flock ${this.where(runningShoot.arena.center)}`);
        this.status.innerHTML =
          '<b>Flowers</b> bloom somewhere: see where others are picking, or <kbd>B</kbd> to find a flower. ' +
          (shoots.length ? `<span class="shoot">Pigeon shoot</span>: ${shoots[0]}. ` : '') +
          this.nearestCrownText() +
          (rally ? `<span class="keepup">Keep-up</span>: a rally is on ${this.where(rally.arena.center)}. ` : '') +
          this.shackText() +
          'Hold <kbd>Tab</kbd> for the map.';
      }
    }
    // A duel runs in the background: its own line, under whatever else you are doing.
    const duelFoe = me.duel && !me.ghost ? sim.duelFoe(me) : undefined;
    if (me.duel && duelFoe) {
      this.status.innerHTML +=
        `<br><b class="devil">Duel</b> with ${escapeHtml(duelFoe.name)} · ${fmt(me.duel.until - sim.time)}` +
        ` · kill them to take ${this.here.duel} coins from them (they take it from you if they win) · <kbd>B</kbd>: sense them`;
    }

    // Contextual prompt.
    let prompt = '';
    const totem = sim.usableTotem(me);
    const gathering = sim.gatheringNear(me);
    const noWeapon = me.carried && me.carried !== 'shield' ? '' : '. <span class="warn">You have no weapon to kill with</span>';
    const gate = sim.gateAt(me);
    // Whose pockets you are at, once you sneak.
    const mark = me.sneaking ? sim.stealMark(me) : undefined;
    const nearQuestTotem = sim.totems.find(
      (t) => t.kind !== 'revive' && t.kind !== 'judge' && t.readyAt <= sim.time && dist(me.pos, t.pos) < 4,
    );
    if (sim.isStunned(me)) prompt = `<span class="warn">Stunned by a stone${me.unwelcome ? `: you joined ${FULL_PLACE[me.unwelcome.place]}` : ''}!</span>`;
    else if (this.placing)
      prompt = this.placing.problem
        ? `<span class="warn">You cannot build here: ${this.placing.problem}</span>${this.roadsCost() ? ' · digits: roads on and off' : ''} · <kbd>X</kbd> cancels`
        : `<kbd>F</kbd>/click: build ${this.placing.town ? `the town square of ${escapeHtml(this.placing.town)}` : shackSpec(this.placing.kind).article} here for ◉ ${shackCost(this.placing) + this.roadsCost()}${this.placingText(this.placing.kind)} · mouse wheel or <kbd>Z</kbd>: turn it · <kbd>X</kbd> cancels`;
    else if (me.ritual)
      prompt = `${me.ritual.kind === 'duel' ? 'Calling for a duel' : me.ritual.kind === 'devil' ? 'Sensing the nearest devil' : me.ritual.kind === 'flowerGuide' ? 'Sensing the way to a flower' : 'Sensing your opponent'}… keep still · ${Math.round(sim.ritualProgress(me) * 100)}%`;
    else if (me.steal) prompt = `Picking ${escapeHtml(sim.player(me.steal.victim)?.name ?? '')}'s pocket… stay behind them · ${Math.round(sim.stealProgress(me) * 100)}%`;
    else if (totem?.kind === 'revive') {
      const left = totem.charges ?? 1;
      prompt = `Press <kbd>E</kbd> to come back to life <small>(${left === 1 ? 'its last charge' : `${left} charges left`})</small>`;
    } else if (totem?.kind === 'judge')
      prompt = `Press <kbd>E</kbd> to come back for revenge on ${escapeHtml(sim.player(me.revengeOn!)?.name ?? '')}: kill them to take up to ${this.here.revenge} coins from them. You get a weapon to do it with`;
    else if (totem?.kind === 'devil') {
      const others = sim.packWaiting(totem).filter((q) => q !== me);
      const who = others.length ? `you, ${others.map((q) => escapeHtml(q.name)).join(' and ')} set out as a <b class="devil">pack of devils</b> at once` : `you are a <b class="devil">devil</b> at once, on your own. Or wait here for others`;
      prompt =
        `Press <kbd>E</kbd> and ${who}: for ${sim.world.zoneAt(totem.pos).war ? PACK_SECONDS : DEVIL_QUEST_SECONDS} seconds, killing anyone${others.length ? ' else' : ''} takes up to ${this.here.kill} of their coins,` +
        ` and a shack brought down pays +${COINS_PER_SHACK}${others.length ? ' to share' : ''}${noWeapon}`;
    } else if (nearQuestTotem?.kind === 'devil' && !me.quest && !me.ghost && sim.packWaiting(nearQuestTotem).includes(me))
      prompt = `You are in the ring: when anyone presses <kbd>E</kbd> at the totem, you are a <b class="devil">devil</b> with them. Step out if you do not want that`;
    else if (totem?.kind === 'survival')
      prompt =
        `Press <kbd>E</kbd> to call for a <b>survival</b>: in ${SURVIVAL_GATHER_SECONDS} s, everyone close to the totem must stay alive for ${SURVIVAL_SECONDS / 60} minutes.` +
        ` Coins keep coming while you live, but anyone who kills you takes what you won, up to ${this.here.bounty}`;
    else if (gathering && !me.ghost)
      prompt = me.quest
        ? `A survival starts here in ${Math.ceil(gathering.gatherUntil! - sim.time)} s: finish your quest first to join`
        : `<b>Survival</b> starts in ${Math.ceil(gathering.gatherUntil! - sim.time)} s · stay close to the totem to join`;
    else if (totem?.kind === 'law')
      prompt = `Press <kbd>E</kbd> to be the <b class="law">law</b>: hunt ${escapeHtml(sim.player(totem.law!.foe)?.name ?? '')} for killing ${escapeHtml(sim.player(totem.law!.victim)?.name ?? 'someone')}, and take up to ${this.here.revenge} of their coins${me.carried === 'shield' ? '. <span class="warn">A shield does not kill</span>' : me.carried ? '' : '. You get a weapon to do it with'}`;
    else if (nearQuestTotem?.law && !me.quest && !me.ghost)
      prompt = nearQuestTotem.law.foe === me.id ? 'A <b class="law">law totem</b>: whoever takes it hunts you' : 'Your <b class="law">law totem</b>: someone else can go after your killer here';
    else if (totem?.kind === 'angel')
      prompt = `Press <kbd>E</kbd> for the angel's quest: ${ANGEL_QUEST_SECONDS / 60} minutes in which killing or disarming a devil takes up to ${this.here.devil} of their coins${me.carried ? '' : '. <span class="warn">You have only the slingshot: it stuns, but kills nobody</span>'}`;
    else if (nearQuestTotem && !me.ghost && me.quest) prompt = 'Finish your quest first';
    else if (me.ghost) prompt = sim.shopAt(me) && !this.shopOpen() ? 'Press <kbd>E</kbd> to open the market' : '';
    else if (sim.grabbable(me) && !this.shopOpen()) {
      const name = weaponSpec(sim.grabbable(me)!.weapon)!.name.toLowerCase();
      prompt = me.carried
        ? `Press <kbd>E</kbd> to swap your ${weaponSpec(me.carried)!.name.toLowerCase()} for the ${name} on the ground`
        : `Press <kbd>E</kbd> to pick up the ${name}`;
    } else if (sim.takeableCrown(me)) {
      const wearer = sim.player(sim.takeableCrown(me)!.wearer ?? -1);
      prompt = wearer ? `Press <kbd>E</kbd> to take the crown from ${escapeHtml(wearer.name)}!` : 'Press <kbd>E</kbd> to take the crown, and hide';
    } else if (mark)
      prompt = mark.problem
        ? `You cannot steal from ${escapeHtml(mark.victim.name)}: ${mark.problem}`
        : `Hold <kbd>E</kbd> to steal from ${escapeHtml(mark.victim.name)} · stay behind them for ${STEAL_SECONDS} s`;
    else if (gate && sim.gateOf(gate))
      prompt = sim.warpProgress(me) > 0
        ? `Teleporting… · ${Math.round(sim.warpProgress(me) * 100)}%`
        : `Hold <kbd>E</kbd> to go to the other teleporter, ${this.where(sim.gateOf(gate)!.pos)}`;
    else if (gate) prompt = 'This teleporter goes nowhere yet: build a second one (<kbd>Z</kbd>) and link it to this one';
    else if (sim.shackAt(me) && !sim.servable(me))
      prompt = this.shopOpen() ? '' : sim.shopAt(me) ? 'Press <kbd>E</kbd> to open the market' : `Press <kbd>E</kbd> to see what the ${shackName(sim.shackAt(me)!.kind)} sells${sim.shackAt(me)!.price === 1 ? '' : ` <small>(${priceText(sim.shackAt(me)!.price)})</small>`}`;
    else if (sim.monumentAt(me) && !sim.servable(me))
      prompt = this.shopOpen() ? '' : `Press <kbd>E</kbd> to read ${sim.monumentAt(me)!.owner === me.id ? 'your monument' : `${escapeHtml(sim.monumentAt(me)!.ownerName)}'s monument, or to donate`}`;
    else if (sim.waypointBy(me) && !sim.servable(me))
      prompt = this.shopOpen() ? '' : upkeepPrompt(sim, sim.waypointBy(me)!, me);
    else if (sim.servable(me)) prompt = `Press <kbd>E</kbd> for a ball, then <kbd>Space</kbd> to jump into it${this.paying('cooperativeSafe')}`;
    else if (me.pickTarget !== null) prompt = 'Picking…';
    else if (sim.pickableMushroom(me)) prompt = `Hold <kbd>E</kbd> for ${MUSHROOM_PICK_TIME} s to pick the mushroom: +${this.here.mushroom} coins`;
    else if (sim.growingFlowers().some((f) => sim.canSee(me, f) && dist(f.pos, me.pos) <= 1.6))
      prompt = 'Hold <kbd>E</kbd> to pick';
    else {
      const threat = sim.players.find(
        (o) => o !== me && !o.ghost && weaponSpec(o.item) && dist(o.pos, me.pos) < 18 && sim.canSeePlayer(me, o),
      );
      if (threat) prompt = `<span class="warn">Careful: ${escapeHtml(threat.name)} has ${weaponWithArticle(threat.item as Weapon)} nearby</span>`;
    }
    // Someone's contract within reach: J, next to what E does here.
    if (!me.ghost && !this.placing && !me.ritual && !this.shopOpen()) {
      const o = sim.contractsNear(me).find((x) => x.target !== me.id || x.kind === 'protect');
      if (o) prompt = `${prompt ? `${prompt} · ` : ''}<kbd>J</kbd>: ${escapeHtml(o.byName)}'s contract: ${contractTitle(o, me)}, ${contractTerms(o)}`;
    }
    // A bike or a zeppelin: what X does, next to what E does here.
    const riding = me.ride ? sim.bike(me.ride.vehicle) : undefined;
    const ship = me.ride ? sim.zeppelin(me.ride.vehicle) : undefined;
    if (me.ride && riding) {
      const left = riding.until - sim.time;
      const lasts = `the bike lasts ${left < 10 ? `<span class="warn">${fmt(left)}</span>` : fmt(left)}`;
      prompt =
        me.ride.phase === 'on' ? 'Getting on…'
        : me.ride.phase === 'off' ? 'Getting off…'
        : `<kbd>X</kbd> gets off · ${me.ride.seat === 'driver' ? 'you cannot attack while riding' : 'on the back you can attack'} · ${lasts}`;
    } else if (me.ride && ship) {
      const left = ship.until - sim.time;
      prompt =
        me.ride.phase === 'on' ? 'Climbing up…'
        : me.ride.phase === 'off' ? 'Climbing down…'
        : `${sim.canLeave(ship) ? '<kbd>X</kbd> climbs down' : `<span class="warn">${sim.world.streamKindAt(ship.pos.x)} below: you cannot climb down</span>`} · ` +
          `${me.ride.seat === 'driver' ? 'you steer, so you cannot shoot' : 'you can shoot from here'} · ` +
          `the zeppelin lasts ${left < 60 ? `<span class="warn">${fmt(left)}</span>` : fmt(left)}, or ${ship.hp <= ZEPPELIN_HP / 3 ? `<span class="warn">${ship.hp}</span>` : ship.hp} more hit${ship.hp === 1 ? '' : 's'}`;
    } else if (!me.ritual && !this.placing && !this.shopOpen()) {
      const at = sim.boardable(me);
      const up = at ? undefined : sim.boardableZeppelin(me);
      if (up) {
        const whose = up.zeppelin.owner === me.id ? 'your zeppelin' : `${escapeHtml(up.zeppelin.ownerName)}'s zeppelin`;
        const what = up.seat === 'driver' ? `<kbd>X</kbd> climbs up to steer ${whose}` : `<kbd>X</kbd> climbs aboard ${whose}`;
        prompt = prompt ? `${prompt} · ${what}` : what;
      }
      if (at) {
        const owner = at.bike.owner !== me.id ? sim.player(at.bike.owner) : undefined;
        const whose = owner ? `${escapeHtml(owner.name)}'s bike` : 'the bike';
        const what =
          at.seat === 'passenger' ? `<kbd>X</kbd> gets on the back of ${whose}` : owner ? `<kbd>X</kbd> steals ${whose}` : '<kbd>X</kbd> gets on the bike';
        prompt = prompt ? `${prompt} · ${what}` : `${what} <small>(it lasts ${fmt(at.bike.until - sim.time)})</small>`;
      }
    }
    // Close to a storm: what Y does. With a kite up, that is all there is to say.
    const kite = this.placing || me.ritual || this.shopOpen() ? '' : kiteText(sim, me);
    if (kite) prompt = me.kite !== null || !prompt ? kite : `${prompt} · ${kite}`;
    this.prompt.innerHTML = prompt;
    this.prompt.style.display = prompt ? 'block' : 'none';

    // Leaderboard: the top 8, plus your own place if you are further down.
    const rows = [...sim.players].sort((a, b) => b.coins - a.coins);
    const row = (p: Player, i: number) =>
      `<div class="row${p.id === me.id ? ' me' : ''}"><span>${i + 1}.</span><span class="dot" style="background:${hex(p.color)}"></span><span class="name">${escapeHtml(p.name)}</span><span class="val">◉ ${p.coins + (p === me ? (unnoticed?.coins ?? 0) : 0)}</span></div>`;
    const myPlace = rows.indexOf(me);
    const html =
      `<div class="title">Coins${rows.length > 8 ? ` <small>(${rows.length} players)</small>` : ''}</div>` +
      rows.slice(0, 8).map(row).join('') +
      (myPlace >= 8 ? '<div class="row gap">…</div>' + row(me, myPlace) : '');
    if (this.boardHtml !== html) this.board.innerHTML = this.boardHtml = html;

    // Result card for games the player took part in.
    while (this.shownResults < sim.results.length) {
      const r = sim.results[this.shownResults++];
      if (r.picks[me.id] !== undefined || dist(me.pos, r.center) < 30) this.showResult(r);
    }

    this.drawMinimap();
    if (this.bigMapOpen) this.drawBigMap();
  }

  private setBigMap(open: boolean) {
    if (open === this.bigMapOpen) return;
    this.bigMapOpen = open;
    $('bigmap-wrap').style.display = open ? 'flex' : 'none';
    if (open) this.drawBigMap();
  }

  /** The whole map, north up, sized to fill the screen. */
  private drawBigMap() {
    const c = this.bigMap;
    const size = Math.floor(Math.min(window.innerWidth, window.innerHeight) * 0.9 * Math.min(2, window.devicePixelRatio || 1));
    if (c.width !== size) c.width = c.height = size;
    // Centered on you: the map wraps around, so there is no fixed middle. It is a square as high as the world, so nothing
    // shows twice: a whole world of one zone, and of a mixed world (longer east-west) as much as one zone's square.
    this.drawMap(c, this.me.pos.x, this.me.pos.z, this.sim.world.halfZ, 1.8 * (size / 900));
    this.nameVillages(c, 1.8 * (size / 900));
  }

  /** On the whole map, for the living: the towns by name, with how the prices in every village compare to the usual ones; and lone shops with other prices. */
  private nameVillages(c: HTMLCanvasElement, k: number) {
    const { sim, me } = this;
    if (me.ghost) return;
    const ctx = c.getContext('2d')!;
    const s = c.width / (sim.world.halfZ * 2);
    const x = (p: Vec2) => c.width / 2 + wrapDX(p.x - me.pos.x) * s;
    const y = (p: Vec2) => c.width / 2 + wrapDZ(p.z - me.pos.z) * s;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 * k;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    const write = (text: string, at: number, line: number, size: number, color: string) => {
      ctx.font = `bold ${size * k}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.strokeText(text, at, line);
      ctx.fillText(text, at, line);
    };
    const prices = (shops: Shack[], at: number, line: number) => {
      const off = Math.round((shops.reduce((sum, x) => sum + x.price, 0) / shops.length - 1) * 100);
      if (off) write(`${Math.abs(off)}% ${off > 0 ? 'dearer' : 'cheaper'}`, at, line, 7, off > 0 ? '#ffb3a0' : '#a8f0a0');
      return off !== 0;
    };
    const all = villages(sim.shacks);
    for (const v of all) {
      const top = Math.min(...v.shops.map((shop) => y(shop.pos))) - 9 * k;
      const priced = prices(v.shops, x(v.center), top);
      if (!v.name) continue;
      const side = v.owner === me.id ? ' (yours)' : sim.world.zoneAt(v.center).war && v.name === me.village ? ' (your town)' : '';
      write(v.name + side, x(v.center), top - (priced ? 9 * k : 0), 9, '#fff3c4');
    }
    // A town of one shop, or none (yet).
    for (const t of sim.shacks) if (t.town && !all.some((v) => v.name === t.town)) write(t.town, x(t.pos), y(t.pos) - 9 * k, 9, '#fff3c4');
    for (const shop of sim.shacks) if (isShop(shop.kind) && !all.some((v) => v.shops.includes(shop))) prices([shop], x(shop.pos), y(shop.pos) - 9 * k);
  }

  /** Those who are in it with you: your survival group or your pack of devils, still alive, without you. */
  private mates(): Player[] {
    return [...this.sim.survivalGroup(this.me), ...this.sim.packOf(this.me)].filter((q) => q !== this.me);
  }

  private groupText(): string {
    const mates = this.mates();
    return mates.length ? `with ${mates.map((q) => escapeHtml(q.name)).join(', ')}` : 'on your own';
  }

  private where(c: Vec2) {
    return `${Math.round(dist(this.me.pos, c))} m ${compassDir(this.me.pos, c)}`;
  }

  private nearestField(withBall: boolean) {
    let best;
    let bestD = Infinity;
    for (const f of this.sim.fields) {
      if (withBall && !f.balls.length) continue;
      const d = dist(this.me.pos, f.arena.center);
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  }

  /** What the roads of the waypoint being placed cost. */
  private roadsCost() {
    return (this.roadPlan?.chosen() ?? []).reduce((sum, r) => sum + r.cost, 0);
  }

  /** What the kind being placed has to say about this spot. */
  private placingText(kind: ShackKind) {
    const { sim, me } = this;
    return shackSpec(kind).placing?.({ sim, me, at: sim.buildSpot(me, this.view.cameraYaw), plan: this.roadPlan ?? null, where: (p) => this.where(p) }) ?? '';
  }

  private nearestShack(filter: (s: Shack) => boolean = () => true) {
    let best: Shack | undefined;
    let bestD = Infinity;
    for (const s of this.sim.shacks) {
      if (!filter(s)) continue;
      const d = dist(this.me.pos, s.pos);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  private nearestShackText(filter?: (s: Shack) => boolean) {
    const s = this.nearestShack(filter);
    return s ? ` (the nearest: ${Math.round(dist(this.me.pos, s.pos))} m ${compassDir(this.me.pos, s.pos)})` : '';
  }

  /** What you carry, and where to buy something else, for the status line when nothing else is going on. */
  private shackText() {
    const me = this.me;
    const left = Math.max(0, me.carriedUntil - this.sim.time);
    const wears = me.carriedUntil > 0 ? ` <small class="${left < WEAPON_WORN_SECONDS ? 'warn' : ''}">(wears out in ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')})</small>` : '';
    const what = me.carried ? `You carry ${weaponWithArticle(me.carried)}${wears}` : 'You carry only your slingshot';
    const shop = this.nearestShack((s) => s.kind === 'melee' || s.kind === 'ranged');
    const where = shop ? `a ${shackName(shop.kind)} ${this.where(shop.pos)} sells weapons` : 'nobody has built a weapon shack yet';
    const build = me.coins >= SHACK_COST ? '; <kbd>Z</kbd> builds one of your own' : '';
    const side = !this.sim.world.war ? '' : me.village ? `You belong to <b>${escapeHtml(me.village)}</b>. ` : '';
    return `${side}${what}; ${where}${build}. `;
  }

  /** Short banners: someone damages or brings down a shack you built, steals from you, or you stole something. */
  private news() {
    const primed = this.newsSeq >= 0;
    for (const e of this.sim.events) {
      if (e.seq <= this.newsSeq) continue;
      this.newsSeq = e.seq;
      if (!primed) continue;
      const own = e.involves[0] === this.me.id;
      if (own && e.type === 'steal') this.pop(escapeHtml(e.text.replace(this.me.name, 'You')));
      if (own && e.type === 'robbed') this.pop(`⚠ ${escapeHtml(e.text.replace(`${this.me.name} was`, 'You were'))}`, 'threat');
      if (own && e.type === 'law') this.pop('⚖ You left your revenge to the law<br><small>Someone else can go after your killer at the law totem here</small>');
      if (own && e.type === 'village') this.pop(`⚔ ${escapeHtml(e.text.replace(`${this.me.name} belongs`, 'You belong'))}`);
      // A pack of devils: you are in it, or it set out close by.
      if (e.type === 'pack' && (e.involves.includes(this.me.id) || (e.at && within(this.me.pos, e.at, PACK_NEWS_RANGE)))) this.pop(`😈 ${escapeHtml(e.text)}`, e.involves.includes(this.me.id) ? '' : 'threat');
      if (own && e.type === 'weaponWorn') this.pop(`${escapeHtml(e.text.replace(`${this.me.name}'s`, 'Your'))}: buy a new one at a shack`);
      if ((e.type === 'upkeepLow' || e.type === 'upkeepOut') && e.involves.includes(this.me.id)) this.pop(`⚠ ${escapeHtml(e.text.replace(`${this.me.name}'s`, e.text.startsWith(this.me.name) ? 'Your' : 'your'))}!`, 'threat');
      if (own && e.type === 'upkeepBack') this.pop(`◉ ${escapeHtml(e.text.replace(this.me.name, 'You'))}`);
      // How the contracts you made or took end (the first involved is who took it; for one that just ran out, who made it).
      if ((e.type === 'contractTaken' && !own) || e.type === 'contractDone' || e.type === 'contractLost' || e.type === 'contractOver') {
        if (e.involves.includes(this.me.id)) this.pop(`📜 ${escapeHtml(e.text)}`, own && e.type === 'contractLost' ? 'threat' : '');
        continue;
      }
      if (e.type === 'donate' && !own && e.involves.includes(this.me.id)) this.pop(`◉ ${escapeHtml(e.text.replace(`${this.me.name}'s`, 'your'))}`);
      if ((e.type !== 'shackHit' && e.type !== 'shackDown') || e.involves.at(-1) !== this.me.id) continue;
      if (e.type === 'shackHit' && e.text.endsWith(' monument')) {
        if (this.sim.time < this.monumentNewsAt) continue;
        this.monumentNewsAt = this.sim.time + 8;
      }
      this.pop(`⚠ ${escapeHtml(e.text.split(' (')[0].replace(`${this.me.name}'s`, 'your'))}!`, 'threat');
    }
    if (!primed) this.newsSeq = Math.max(0, this.newsSeq);
  }

  /**
   * Someone you killed came back for revenge: a banner the moment they swear it, and a
   * warning line for as long as it lasts. You learn who and for how long, not where they are.
   */
  private warnOfAvengers() {
    const sim = this.sim;
    const avengers = sim.avengersOn(this.me);
    const fresh = avengers.filter((q) => !this.avengers.has(q.id));
    this.avengers = new Set(avengers.map((q) => q.id));
    if (fresh.length) {
      const names = fresh.map((q) => `<b>${escapeHtml(q.name)}</b>`).join(' and ');
      this.pop(`⚠ ${names} ${fresh.every((q) => q.quest!.law === undefined) ? 'swore revenge on you' : `${fresh.length === 1 ? 'is' : 'are'} after you`}!`, 'threat');
    }
    const lines = avengers.map(
      (q) => `⚠ <b>${escapeHtml(q.name)}</b> ${q.quest!.law === undefined ? 'is out for revenge on you' : `is after you for killing ${escapeHtml(sim.player(q.quest!.law)?.name ?? 'someone')}`} · ${fmt(q.quest!.until - sim.time)} · they take up to ${this.here.revenge} coins if they kill you`,
    );
    // Someone took a contract to kill you: you learn who paid, not who is coming.
    for (const o of sim.contracts) {
      if (o.kind === 'kill' && o.target === this.me.id && o.takers.length)
        lines.push(`⚠ <b>${escapeHtml(o.byName)}</b> put ◉ ${o.pay} on your head · ${o.takers.length} player${o.takers.length === 1 ? ' is' : 's are'} after it · ${contractLeft(o, sim.time)}`);
    }
    // Bots that mind you joining a full place: what for, and what to do about it.
    const angry = this.me.ghost ? null : this.me.unwelcome;
    const hunters = (angry?.hunters ?? []).flatMap((id) => sim.player(id) ?? []);
    if (angry)
      lines.push(
        hunters.length
          ? `${EMOTES.angry} ${hunters.map((q) => `<b>${escapeHtml(q.name)}</b>`).join(' and ')} ${hunters.length === 1 ? 'is' : 'are'} out to kill you for joining ${FULL_PLACE[angry.place]}: get away!`
          : `${EMOTES.angry} You joined ${FULL_PLACE[angry.place]}: leave, or the AI players here may ${sim.world.zoneAt(this.me.pos).botsFight ? 'attack you' : 'sling stones at you'}`,
      );
    // A devil close by, seen or not: you learn that one is near, not where (B → Find a devil shows the way).
    if (sim.devilNear(this.me))
      lines.push(`⚠ <span class="devil">A devil is nearby</span> (within ${DEVIL_WARN_RANGE} m) · <kbd>B</kbd> → Find a devil shows the way`);
    const html = lines.join('<br>');
    if (html !== this.threatHtml) {
      this.threatHtml = html;
      this.threat.innerHTML = html;
      this.threat.style.display = html ? 'block' : 'none';
    }
  }

  /** What the zone does to a type of game's pay, for the prompt to start one; nothing at base pay. */
  private paying(type: GameType) {
    const m = this.sim.world.zoneAt(this.me.pos).multiplier[type];
    return m === 1 ? '' : ` · pays <b>×${m}</b> in this zone`;
  }

  /** Which zone you are in, as a banner when you arrive. */
  welcome() {
    const { title, danger } = this.sim.world.zoneAt(this.me.pos);
    this.zoneShown = this.sim.world.stripAt(this.me.pos);
    if (danger) this.pop(`${title}<br><small>${danger}</small>`, 'zone');
  }

  /** What everything pays where you are (see Sim.payAt). */
  private get here() {
    return this.sim.payAt(this.me.pos);
  }

  /** The strip whose zone was last announced. */
  private zoneShown = -1;
  /** In a mixed world: announces a zone once you are well inside it, so walking along a border does not keep popping it up. */
  private announceZone() {
    const w = this.sim.world;
    if (!w.mixed || this.zoneShown < 0) return;
    const mix = w.mixAt(this.me.pos.x);
    if (mix.length > 1) return;
    if (mix[0].strip === this.zoneShown) return;
    const was = w.strips[this.zoneShown];
    this.zoneShown = mix[0].strip;
    // Two strips of the same zone (the two average ones) are no news.
    if (w.strips[this.zoneShown].id !== was.id) this.welcome();
  }

  /** The status line around a crown: what to do, for its wearer and for whoever looks for it. */
  private crownText(c: CrownSpot): string {
    const { sim, me } = this;
    const name = '<b class="crown">Hidden crown</b>';
    const risky = sim.world.zoneAt(me.pos).riskyCrowns;
    const left = c.until === null ? '' : ` · <b${c.until - sim.time < 30 ? ' class="warn"' : ''}>${fmt(c.until - sim.time)}</b> until it disappears`;
    if (me.crown) {
      if (sim.time < me.crown.glintUntil) return `${name}${left} · <span class="warn"><b>It glints: everyone sees you!</b></span> In a moment you vanish: get ready to dash`;
      if (sim.isVeiled(me)) return `${name}${left} · nobody can see you for <b>${Math.ceil(me.crown.veilUntil - sim.time)} s</b>: dash to another place, then <kbd>C</kbd> to sneak`;
      const pay = sim.crownPay(c);
      return (
        `${name}${left} · ${sim.crownLingers(c) ? `<span class="warn">you have been here for over ${CROWN_LINGER} s: move on, or it pays nothing</span>` : pay ? `<b>+${pay}</b> every ${CROWN_PAY_SECONDS} s${pay > this.here.crown ? ', double with someone this close!' : ''}` : `<span class="warn">nobody within ${CROWN_HUNT} m: it pays nothing. Go back to where they look for you</span>`}` +
        (risky ? ` · it paid you <b>◉ ${c.purse ?? 0}</b>: whoever takes it takes that too` : '') +
        ` · it glints in ${Math.max(0, Math.ceil(c.glintAt - sim.time))} s · <kbd>C</kbd>: sneak, almost as fast as you walk`
      );
    }
    if (c.wearer === null) return `${name}${left} · it lies ${this.where(c.pos)}: take it and hide. It pays while others look for you${risky ? ', but whoever takes it from you also takes what it paid you' : ''}${this.paying(risky ? 'competitiveRisky' : 'competitiveSafe')}`;
    const wearer = sim.player(c.wearer);
    if (wearer && sim.canSeePlayer(me, wearer)) return `${name}${left} · <b>there is ${escapeHtml(wearer.name)}</b>, ${this.where(wearer.pos)}: get to them and take it with <kbd>E</kbd>${risky ? `, and the ◉ ${c.purse ?? 0} it paid them` : ''}`;
    return `${name}${left} · <b>${escapeHtml(wearer?.name ?? 'Someone')}</b> hides around here with it. Keep looking right at where they may be for ${CROWN_SPOT_SECONDS} s to see them, and watch for the glint`;
  }

  /** Where the nearest crown is, for the status line when nothing else is going on. */
  private nearestCrownText(): string {
    const { sim, me } = this;
    const c = sim.crowns.filter((x) => sim.hasCrown(x)).sort((a, b) => dist(me.pos, a.known.pos) - dist(me.pos, b.known.pos))[0];
    return c ? `<span class="crown">Hidden crown</span>: ${c.wearer === null ? '' : 'last seen '}${this.where(c.known.pos)}. ` : '';
  }

  private crownSeq = 0;
  /** You got the crown, or lost it: a banner. */
  private crownNews() {
    for (const e of this.sim.events) {
      if (e.seq <= this.crownSeq) continue;
      this.crownSeq = e.seq;
      if (this.sim.time - e.t > 3) continue;
      const coins = e.type === 'crown' ? / and (\d+) coins$/.exec(e.text)?.[1] : undefined;
      if (e.type === 'crown' && e.involves[0] === this.me.id) this.pop(`You have the crown${coins ? ` and ${coins} coins` : ''}: hide!<br><small>Nobody can see you for ${CROWN_VEIL} seconds</small>`);
      else if (e.type === 'crown' && e.involves[1] === this.me.id) this.pop(`${escapeHtml(this.sim.player(e.involves[0])?.name ?? 'Someone')} took your crown${coins ? `, and ${coins} coins` : ''}!`, 'threat');
      else if (e.type === 'crownDrop' && e.involves[0] === this.me.id) {
        const why = this.me.ghost ? 'you died' : 'you got on a bike or zeppelin';
        this.pop(`You lost the crown<br><small>${why}</small>`, 'threat');
      } else if (e.type === 'crownGone' && e.involves[0] === this.me.id) this.pop('The crown disappeared: its time was up<br><small>Another comes up somewhere else soon</small>');
    }
  }

  private celebrate(t: Totem) {
    // No banner: the sound and sparkles are enough.
    this.onFound(t);
  }

  /** A short banner in the middle of the screen. */
  private pop(html: string, style = '') {
    this.found.innerHTML = html;
    this.found.className = style;
    // Restart the pop-in animation.
    this.found.style.display = 'none';
    void this.found.offsetWidth;
    this.found.style.display = 'block';
    clearTimeout(this.foundTimer);
    this.foundTimer = window.setTimeout(() => (this.found.style.display = 'none'), 2600);
  }

  private showResult(r: GameResult) {
    const reason = r.reason === 'cleared' ? 'No pigeons left.' : "Time's up.";
    const mine = r.picks[this.me.id] ?? 0;
    const ranking = Object.entries(r.picks)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, n]) => {
        const p = this.sim.player(Number(id));
        return `<li>${escapeHtml(p ? p.name : 'Someone')}: ${n}</li>`;
      })
      .join('');
    this.result.innerHTML =
      '<button class="close" title="Close (X)">×</button>' +
      `<h2>Pigeon shoot over</h2><p class="why">${reason}</p>` +
      `<p>You hit <b>${mine}</b> of ${r.picked}${r.trampled ? ` (${r.trampled} flew off)` : ''} · <span class="big">+${r.earned?.[this.me.id] ?? 0}</span></p>` +
      `<p class="small">${this.here.pigeon} coins for a pigeon in a tree, ${this.here.flyingPigeon} for one in flight.</p>` +
      (ranking ? `<ol class="ranking">${ranking}</ol>` : '');
    this.result.style.display = 'block';
    this.result.querySelector('.close')!.addEventListener('click', () => this.closeResult());
    clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => this.closeResult(), 10000);
  }

  closeResult() {
    this.result.style.display = 'none';
  }

  /** The whole landscape drawn once: hills shaded, water blue, bridges brown. */
  private terrainImage: HTMLCanvasElement | null = null;
  private terrain(): HTMLCanvasElement {
    if (this.terrainImage) return this.terrainImage;
    const w = this.sim.world;
    const map = lookOf(w.zone);
    const c = document.createElement('canvas');
    c.width = w.sizeX;
    c.height = w.sizeZ;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(w.sizeX, w.sizeZ);
    for (let j = 0; j < w.sizeZ; j++) {
      for (let i = 0; i < w.sizeX; i++) {
        const x = i - w.halfX;
        const z = j - w.halfZ;
        const k = (j * w.sizeX + i) * 4;
        const colors = w.mixed ? mapColorsAt(w, x) : map.map;
        if (w.isWater({ x, z })) {
          img.data.set([...colors.water, 255], k);
          continue;
        }
        const h = w.terrainAt(x, z);
        const shade = w.terrainAt(x - 1, z - 1) - h; // light from the north-west
        const l = Math.max(0.6, Math.min(1.3, 1 + h * 0.02 + shade * 0.25));
        img.data.set([colors.land[0] * l, colors.land[1] * l, colors.land[2] * l, 255], k);
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = map.map.tree;
    for (const t of w.trees) {
      if (w.mixed) ctx.fillStyle = lookOf(w.zoneAt(t.pos)).map.tree;
      ctx.fillRect(t.pos.x + w.halfX - 1, t.pos.z + w.halfZ - 1, 2, 2);
    }
    ctx.fillStyle = '#9a8f80';
    for (const b of w.boulders) ctx.fillRect(b.pos.x + w.halfX - b.radius, b.pos.z + w.halfZ - b.radius, b.radius * 2, b.radius * 2);
    ctx.strokeStyle = '#8a6a42';
    ctx.lineWidth = 3;
    for (const b of w.bridges) {
      ctx.beginPath();
      ctx.moveTo(b.center.x - (b.dir.x * b.length) / 2 + w.halfX, b.center.z - (b.dir.z * b.length) / 2 + w.halfZ);
      ctx.lineTo(b.center.x + (b.dir.x * b.length) / 2 + w.halfX, b.center.z + (b.dir.z * b.length) / 2 + w.halfZ);
      ctx.stroke();
    }
    this.terrainImage = c;
    return c;
  }

  /** A map of the area around you, north up, with the game areas and everyone on it. */
  private drawMinimap() {
    const me = this.me;
    const range = 70; // meters from the center of the map to its edge
    // As sharp as the screen is.
    const k = Math.min(2, window.devicePixelRatio || 1);
    const wide = Math.round(MINIMAP_SIZE * k);
    if (this.minimap.width !== wide) this.minimap.width = this.minimap.height = wide;
    this.drawMap(this.minimap, me.pos.x, me.pos.z, range, k);
    const ctx = this.minimap.getContext('2d')!;
    const size = this.minimap.width;
    const cx = me.pos.x;
    const cz = me.pos.z;
    this.drawGoalPointer(ctx, size, cx, cz, range, k);
  }

  /** Terrain, game spots, totems, flowers you can see and players, around (cx, cz). Marks are scaled by k. */
  private drawMap(c: HTMLCanvasElement, cx: number, cz: number, range: number, k: number) {
    const ctx = c.getContext('2d')!;
    const sim = this.sim;
    const w = sim.world;
    const me = this.me;
    const size = c.width;
    const s = size / (range * 2);
    // The short way from the center, also across the edges of the wrap-around map.
    const tx = (x: number) => size / 2 + wrapDX(x - cx) * s;
    const tz = (z: number) => size / 2 + wrapDZ(z - cz) * s;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#1d2a16';
    ctx.fillRect(0, 0, size, size);
    // The terrain image repeats in every direction, like the map itself.
    const pattern = ctx.createPattern(this.terrain(), 'repeat')!;
    pattern.setTransform(new DOMMatrix().translateSelf(size / 2 - (cx + w.halfX) * s, size / 2 - (cz + w.halfZ) * s).scaleSelf(s, s));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, size, size);

    // Where the flocks of pigeons are now (a spot without one is not shown).
    for (const r of sim.ranges) {
      if (!r.game || r.game.leaving) continue;
      const a = r.arena;
      const col = SHOOT_RUNNING;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * k;
      ctx.setLineDash([6 * k, 4 * k]);
      ctx.beginPath();
      ctx.arc(tx(a.center.x), tz(a.center.z), a.radius * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      drawIcon(ctx, ICONS.pigeon, tx(a.center.x), tz(a.center.z), 0.95 * k, col);
    }
    // Storm clouds: a dark patch, and a spark where a bolt is about to land.
    for (const st of sim.storms) {
      const at = stormPos(st, sim.time);
      const edge = STORMS[st.kind].radius * s;
      ctx.fillStyle = st.kind === 'big' ? 'rgba(64, 70, 80, 0.55)' : 'rgba(120, 128, 140, 0.45)';
      ctx.strokeStyle = 'rgba(200, 210, 230, 0.7)';
      ctx.lineWidth = 1.5 * k;
      ctx.beginPath();
      ctx.arc(tx(at.x), tz(at.z), edge, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Where it is heading, and the kites that pull it.
      const go = Math.atan2(wrapDZ(st.to.z - st.from.z), wrapDX(st.to.x - st.from.x));
      const [ax, ay] = [tx(at.x) + Math.cos(go) * (edge + 13 * k), tz(at.z) + Math.sin(go) * (edge + 13 * k)];
      ctx.fillStyle = 'rgba(225, 232, 245, 0.95)';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - Math.cos(go - 0.7) * 13 * k, ay - Math.sin(go - 0.7) * 13 * k);
      ctx.lineTo(ax - Math.cos(go + 0.7) * 13 * k, ay - Math.sin(go + 0.7) * 13 * k);
      ctx.closePath();
      ctx.fill();
      for (const p of me.ghost ? [] : sim.fliers(st)) {
        ctx.strokeStyle = hex(p.color);
        ctx.lineWidth = 1.5 * k;
        ctx.beginPath();
        ctx.moveTo(tx(p.pos.x), tz(p.pos.z));
        ctx.lineTo(tx(at.x), tz(at.z));
        ctx.stroke();
      }
      drawIcon(ctx, ICONS.storm, tx(at.x), tz(at.z), (st.kind === 'big' ? 1.4 : 0.9) * k, ICON_COLORS.storm);
      if (st.strike) {
        ctx.fillStyle = '#fff27a';
        ctx.beginPath();
        ctx.arc(tx(st.strike.pos.x), tz(st.strike.pos.z), Math.max(2 * k, STRIKE_RADIUS * s), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Lightning glass, for the taking.
    ctx.fillStyle = '#9fe4ff';
    for (const g of me.ghost ? [] : sim.glass) {
      ctx.beginPath();
      ctx.arc(tx(g.pos.x), tz(g.pos.z), 1.8 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    // Debug mode: the blooms, and where each is headed.
    for (const b of this.view.debug ? sim.blooms : []) {
      const at = bloomPos(b, sim.time);
      const [x, z] = [tx(at.x), tz(at.z)];
      ctx.strokeStyle = ctx.fillStyle = '#ff5fa2';
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(x, z, BLOOM_RADIUS * s, 0, Math.PI * 2);
      ctx.moveTo(x, z);
      ctx.lineTo(x + wrapDX(b.to.x - at.x) * s, z + wrapDZ(b.to.z - at.z) * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, z, 4 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pigeons you can see (debug mode: all of them, coloured by what they do: sitting, landing, up in the sky).
    const debugPigeon: Partial<Record<string, string>> = { perched: '#ffe14d', flying: '#ff9f40', sky: '#7fd4ff' };
    for (const pg of sim.pigeons) {
      const live = pg.state === 'perched' || pg.state === 'flying' || pg.state === 'sky';
      if (this.view.debug ? !live || pg.leaving : (pg.state !== 'perched' && pg.state !== 'flying') || !sim.canSeePigeon(me, pg)) continue;
      drawIcon(ctx, ICONS.pigeon, tx(pg.pos.x), tz(pg.pos.z), 0.5 * k, this.view.debug ? debugPigeon[pg.state]! : '#e8edf3');
    }
    // Hidden crowns: where the crown lies, was taken or last glinted (never where its wearer is, except in debug mode).
    for (const c of sim.crowns) {
      if (!sim.hasCrown(c)) continue;
      const known = c.wearer === null || this.view.debug;
      const at = known ? c.pos : c.known.pos;
      ctx.globalAlpha = known ? 1 : Math.max(0.2, 1 - (sim.time - c.known.at) / CROWN_GLINT_EVERY);
      drawIcon(ctx, ICONS.crown, tx(at.x), tz(at.z), 0.95 * k, CROWN);
      ctx.globalAlpha = 1;
    }
    // Keep-up fields, and the ball when one is in the air.
    for (const f of sim.fields) {
      const a = f.arena;
      const col = f.balls.length ? KEEPUP_COLORS.rally : f.reserve > 0 ? KEEPUP_COLORS.free : KEEPUP_COLORS.rest;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(tx(a.center.x), tz(a.center.z), a.radius * s, 0, Math.PI * 2);
      ctx.stroke();
      drawIcon(ctx, ICONS.ball, tx(a.center.x), tz(a.center.z), 0.85 * k, col);
      for (const b of f.balls) {
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = KEEPUP_COLORS.rally;
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.arc(tx(b.pos.x), tz(b.pos.z), 3 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    // The totems you found: where you last saw them (fainter when out of sight).
    for (const [id, t] of this.memory.known) {
      if (ghostOnly(t.kind) && !me.ghost) continue; // the ghost world's: the living do not see them
      const live = sim.totems.find((x) => x.id === id);
      ctx.globalAlpha = live && sim.canSeeTotem(me, live) ? 1 : 0.6;
      drawIcon(ctx, ICONS[t.kind], tx(t.pos.x), tz(t.pos.z), 0.95 * k, TOTEM_COLORS[t.kind]);
      ctx.globalAlpha = 1;
    }
    // Roads, under the buildings.
    if (!me.ghost) {
      ctx.strokeStyle = '#e3cd9c';
      ctx.lineWidth = Math.max(1.5 * k, ROAD_HALF_WIDTH * 2 * s);
      ctx.lineJoin = 'round';
      for (const { points } of sim.roads.roads) {
        const x = tx(points[0].x);
        const z = tz(points[0].z);
        ctx.beginPath();
        for (const p of points) ctx.lineTo(x + (p.x - points[0].x) * s, z + (p.z - points[0].z) * s);
        ctx.stroke();
      }
    }
    // Buildings (for ghosts only the markets), each with the sign of its kind, and a white rim when it is yours.
    for (const shack of sim.shacks) {
      if (me.ghost && !seenByGhosts(shack.kind)) continue;
      const spec = shackSpec(shack.kind);
      const color = spec.signColor?.(shack) ?? spec.color;
      const mine = shack.owner === me.id;
      drawIcon(ctx, onTile(spec.sign, color), tx(shack.pos.x), tz(shack.pos.z), spec.signSize * k, hex(color), mine ? '#fff' : '#000', mine ? 2 : 1);
    }

    // Contracts for the taking (a little sheet by who or what they hang on), and what you protect (a blue ring).
    for (const o of sim.contracts) {
      const mine = o.kind === 'protect' && o.takers.includes(me.id);
      const at = mine ? sim.contractAt(o) : sim.openContract(me, o)?.at;
      if (!at) continue;
      if (!mine) {
        drawIcon(ctx, ICONS.contract, tx(at.x) + 7 * k, tz(at.z) - 7 * k, 0.65 * k, ICON_COLORS.contract);
        continue;
      }
      ctx.strokeStyle = CONTRACT_COLOR;
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(tx(at.x), tz(at.z), 9 * k, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Zeppelins: everyone sees them, wherever they are. Yours has a white rim.
    for (const z of sim.zeppelins) {
      ctx.save();
      ctx.translate(tx(z.pos.x), tz(z.pos.z));
      ctx.rotate(Math.atan2(Math.cos(z.heading), Math.sin(z.heading)));
      ctx.fillStyle = hex(z.color);
      ctx.strokeStyle = z.owner === me.id ? '#fff' : '#000';
      ctx.lineWidth = (z.owner === me.id ? 2 : 1) * k;
      ctx.beginPath();
      ctx.moveTo(-6 * k, 0);
      ctx.lineTo(-11 * k, -4 * k);
      ctx.lineTo(-11 * k, 4 * k);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, 9 * k, 4 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const m of sim.mushrooms) {
      if (!(this.view.debug ? m.state === 'growing' : sim.canSeeMushroom(me, m))) continue;
      drawIcon(ctx, ICONS.mushroom, tx(m.pos.x), tz(m.pos.z), 0.8 * k, ICON_COLORS.mushroom);
    }
    for (const d of sim.deer) {
      if (!alive(d) || !(this.view.debug || sim.canSeeDeer(me, d))) continue;
      drawIcon(ctx, ICONS.deer, tx(d.pos.x), tz(d.pos.z), 0.75 * k, ICON_COLORS.deer);
    }
    for (const f of sim.growingFlowers()) {
      if (!sim.canSee(me, f)) continue;
      drawIcon(ctx, ICONS.flower, tx(f.pos.x), tz(f.pos.z), 0.6 * k, hex(f.color));
    }
    for (const p of sim.players) {
      if (!sim.canSeePlayer(me, p)) continue; // sneakers out of sight are not on the map either
      ctx.globalAlpha = p.ghost ? 0.4 : p.hideWidth !== null ? 0.6 : 1;
      ctx.fillStyle = hex(p.color);
      ctx.strokeStyle = p.id === me.id ? '#000' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = (p.id === me.id ? 2 : 1) * k;
      ctx.beginPath();
      ctx.arc(tx(p.pos.x), tz(p.pos.z), (p.id === me.id ? 4.5 : 3.5) * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Your duel opponent or your killer while the compass shows them.
    for (const { foe } of sim.foeCompasses(me)) {
      ctx.strokeStyle = FOE_COLOR;
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(tx(foe.pos.x), tz(foe.pos.z), 6 * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Your own survival group or pack of devils always, other survivors while they are lit up. An orange ring, or a red one.
    const mates = this.mates();
    for (const q of sim.players) {
      if (q === me || !(mates.includes(q) || sim.isRevealed(q))) continue;
      ctx.strokeStyle = q.quest?.kind === 'devil' ? TOTEM_COLORS.devil : SURVIVOR_COLOR;
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(tx(q.pos.x), tz(q.pos.z), 6 * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Friends you sensed, as a green ring, also when they are out of sight.
    for (const q of sim.sensedFriends(me)) {
      ctx.strokeStyle = FRIEND_COLOR;
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(tx(q.pos.x), tz(q.pos.z), 6 * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    // View direction.
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = k;
    ctx.beginPath();
    ctx.moveTo(tx(me.pos.x), tz(me.pos.z));
    ctx.lineTo(tx(me.pos.x) + Math.sin(this.view.cameraYaw) * 14 * k, tz(me.pos.z) + Math.cos(this.view.cameraYaw) * 14 * k);
    ctx.stroke();
  }

  private drawGoalPointer(ctx: CanvasRenderingContext2D, size: number, cx: number, cz: number, range: number, k: number) {
    const sim = this.sim;
    const me = this.me;

    // Point from the edge to what matters off the map: the totem your Sixth sense leads to, or who the compass points at.
    const sought = me.seek ? sim.seekTarget(me) : undefined;
    const goalTotem = sought && sought.readyAt <= sim.time ? sought : undefined;
    const goalFoe = sim.foeCompass(me);
    const goal = goalFoe ? goalFoe.pos : goalTotem?.pos;
    const goalColor = goalFoe ? FOE_COLOR : goalTotem ? TOTEM_COLORS[goalTotem.kind] : '';
    const dx = goal ? wrapDX(goal.x - cx) : 0;
    const dz = goal ? wrapDZ(goal.z - cz) : 0;
    const d = Math.hypot(dx, dz);
    if (goal && d > range - 4) {
      const ex = size / 2 + (dx / d) * (size / 2 - 10 * k);
      const ez = size / 2 + (dz / d) * (size / 2 - 10 * k);
      ctx.save();
      ctx.translate(ex, ez);
      ctx.rotate(Math.atan2(dz, dx));
      ctx.scale(k, k);
      ctx.lineWidth = 1;
      ctx.fillStyle = goalColor;
      ctx.strokeStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-6, -6);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** What F does with what you hold. */
function attackHint(sim: Sim, me: Player): string {
  if (!sim.handsFree(me)) return `<span class="warn">you cannot attack while ${sim.zeppelin(me.ride!.vehicle) ? 'steering or on the ladder' : 'riding: get off with <kbd>X</kbd>'}</span>`;
  const cls = weaponClass(me.item);
  if (sim.aloft(me) && cls !== 'bow') return '<span class="warn">nobody is in reach from up here: bring a bow, or the slingshot</span>';
  if (!cls) return '';
  if (me.item === 'slingshot') return '<kbd>F</kbd>/click: sling a stone (it stuns, but kills nobody: buy a weapon at a shack)';
  if (cls === 'shield') return '<kbd>F</kbd>/click (either button): raise the shield (hold to keep it up; push it into someone to take their weapon)';
  if (me.item === 'swordShield') return '<kbd>F</kbd>/click: swing · hold right click: raise the shield';
  return `<kbd>F</kbd>/click: ${cls === 'bow' ? 'shoot' : 'swing'}`;
}
