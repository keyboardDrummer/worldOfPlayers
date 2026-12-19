
import { angleDiff, dist, heading, sub, wrapDelta } from './sim/math';
import {
  CLAIM_RANGE,
  STILL_SECONDS,
  GameResult,
  MAX_STREAK_MULTIPLIER,
  PRESTIGE_PER_FLOWER,
  PRESTIGE_PER_FLYING_PIGEON,
  PRESTIGE_PER_PASS,
  PRESTIGE_PER_PIGEON,
  DEVIL_COMPASS_SECONDS,
  DEVIL_RITUAL_SECONDS,
  DEVIL_WARN_RANGE,
  DUEL_STAKE,
  RitualKind,
  PRESTIGE_PER_DEVIL,
  PRESTIGE_PER_KILL,
  REVENGE_REWARD,
  SURVIVAL_BOUNTY,
  SURVIVAL_GATHER_SECONDS,
  SURVIVAL_PAY,
  SURVIVAL_PAY_INTERVAL,
  SURVIVAL_SECONDS,
  Player,
  PlayerInput,
  ShootGame,
  Sim,
  Totem,
  TotemKind,
  ballMultiplier,
  TotemMemory,
  compassDir,
  ghostOnly,
} from './sim/sim';
import { Vec2 } from './sim/math';
import { SENSE_COST, SeekKind, seekCost, senseMax, staminaMax } from './sim/skills';
import { SHACK_COLOR, SHOP_COLOR, WorldView, escapeHtml } from './render/view';
import { Weapon, weaponClass, weaponSpec, weaponWithArticle } from './sim/weapons';
import { Friend, friendsByTag } from './friends';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const TOTEM_COLORS: Record<TotemKind, string> = { devil: '#ff3b30', angel: '#ffd54a', revive: '#5ff0ff', survival: '#ff8a1f', judge: '#e6ecff' };
const KEEPUP_COLORS = { free: '#b388ff', rally: '#ff4fd8', rest: '#bbbbbb' };
const SHOP = hex(SHOP_COLOR);
const SHACK = hex(SHACK_COLOR);
const TOTEM_NAMES: Record<TotemKind, string> = { devil: 'devil totem', angel: 'angel totem', revive: 'revival totem', survival: 'survival totem', judge: 'judge totem' };
/** The choices on the totem finding screen, with their key. */
const SEEK_CHOICES: { kind: SeekKind; key: string; label: string }[] = [
  { kind: 'any', key: '1', label: 'Any totem' },
  { kind: 'devil', key: '2', label: '<span class="devil">Devil</span> totem' },
  { kind: 'angel', key: '3', label: '<span class="angel">Angel</span> totem' },
  { kind: 'survival', key: '5', label: '<span class="survival">Survival</span> totem' },
];
/** Your duel opponent or your killer, on the compass and the map. */
const FOE_COLOR = '#ff4f6a';
/** Survivors, when they light up, on the compass and the map. */
const SURVIVOR_COLOR = '#ff8a1f';
/** Your friends, on the compass and the map. */
const FRIEND_COLOR = '#5cf28a';
const SHOOT_FREE = '#6ab7ff';
const SHOOT_RUNNING = '#ff9f40';
const pigeonsLeft = (sim: Sim, g: ShootGame) =>
  g.pigeonIds.filter((id) => {
    const pg = sim.pigeon(id);
    return !!pg && (pg.state === 'perched' || (pg.state === 'flying' && !pg.leaving));
  }).length;
const fmt = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** The HTML overlay: arena status, prompts, meters, leaderboard and minimap. */
export class Hud {
  private status = $('status');
  private prompt = $('prompt');
  private stamina = $<HTMLDivElement>('stamina-fill');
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
    $('hud').style.display = 'block';
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyX') this.closeResult();
      if (e.code === 'KeyT') {
        this.setRitualMenu(false);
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
    const key = `${state}:${!!me.ritual}:${short('duel')}:${short('compass')}:${short('devil')}`;
    if (key === this.ritualMenuKey) return;
    this.ritualMenuKey = key;
    const button = (n: string, kind: string, label: string, disabled = false, cost?: number) =>
      `<button data-key="${n}" data-kind="${kind}"${disabled ? ' disabled' : ''}><kbd>${n}</kbd><span class="label">${label}</span>` +
      (cost !== undefined ? `<span class="cost">${cost}</span>` : '') +
      '</button>';
    let body = '';
    // Finding the nearest devil can be done any time: it comes last, after the duel's own rituals.
    const findDevil = (n: string) =>
      button(n, 'devil', '<span class="devil">Find a devil</span>', !sim.canRitual(me, 'devil'), SENSE_COST.devil) +
      `<p class="small">Keep still for ${DEVIL_RITUAL_SECONDS} s: a compass then points to the nearest devil for ${DEVIL_COMPASS_SECONDS} s.</p>`;
    if (state === 'duel') {
      body =
        button('1', 'compass', 'Sense your opponent', !sim.canRitual(me, 'compass'), SENSE_COST.compass) +
        `<p class="small">Keep still for a moment: a compass then points to your opponent for a few seconds. Rituals cost Sixth sense.</p>` +
        findDevil('2');
    } else if (state === 'seek' || state === 'seekF') {
      body =
        `<p class="note">You are looking for a duel${state === 'seekF' ? ' with a friend' : ''}. You are matched with the next player who looks too.</p>` +
        button('1', 'stop', 'Stop looking') +
        findDevil('2');
    } else {
      body =
        button('1', 'duel', '<span class="duel">Duel</span> anyone', short('duel'), SENSE_COST.duel) +
        button('2', 'duelFriends', '<span class="duel">Duel</span> a friend <small>(friends only)</small>', short('duel'), SENSE_COST.duel) +
        `<p class="small">Keep still for a moment to call for a duel (rituals cost Sixth sense). When someone else calls too, you fight with the weapon you carry (a sword is lent if you have none): whoever kills the other takes ${DUEL_STAKE} Prestige from them. ` +
        `The duel runs in the background: quests, hunts and pigeon shoots go on meanwhile.</p>` +
        findDevil('3');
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
    if (this.me.senseEnergy < seekCost(kind)) return;
    this.onSeek(kind);
    this.setSeekMenu(false);
  }

  update(dt: number) {
    const sim = this.sim;
    const me = this.me;
    // Meters every frame.
    this.stamina.style.width = `${(me.stamina / staminaMax(me.skills)) * 100}%`;
    this.stamina.classList.toggle('exhausted', me.exhausted);
    this.sense.style.width = `${(me.senseEnergy / senseMax(me.skills)) * 100}%`;
    const cheapest = me.ghost ? SENSE_COST.revive : Math.min(SENSE_COST.flower, SENSE_COST.any);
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
              : 'Sixth sense · <kbd>Q</kbd> flower · <kbd>T</kbd> totem · <kbd>G</kbd> friends · <kbd>B</kbd> rituals';
    }
    if (this.ritualMenuOpen) {
      if (me.ghost) this.setRitualMenu(false);
      else this.drawRitualMenu();
    }
    if (this.seekMenuOpen) {
      if (me.ghost) this.setSeekMenu(false);
      for (const b of this.seekMenu.querySelectorAll('button')) {
        b.disabled = me.senseEnergy < (b.dataset.friends ? SENSE_COST.friends : seekCost(b.dataset.kind as SeekKind));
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
    const coins = `<span class="coin">◉</span> <b>${me.coins}</b> coins <small>· weapons at the weapon shacks; clothes and songs at the shops as a ghost</small>`;
    if (coins !== this.coinsHtml) this.coins.innerHTML = this.coinsHtml = coins;

    // Compass arrows toward a sensed flower and toward the totem the finding spell leads to.
    const compassRows: string[] = [];
    const arrow = (to: Vec2, color = '') =>
      `<span class="arrow" style="transform:rotate(${-angleDiff(heading(sub(to, me.pos)), this.view.cameraYaw)}rad)${color ? `;color:${color}` : ''}">▲</span>`;
    const sensed = me.sense && me.sense.flowerId !== null ? sim.flower(me.sense.flowerId) : undefined;
    if (me.sense && me.sense.flowerId === null) {
      compassRows.push('<div class="none">No flower within range</div>');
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
      const who = kind === 'revenge' ? 'Your killer' : kind === 'devil' ? 'Devil' : 'Opponent';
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
        `<div class="seek">${arrow(lit.pos, SURVIVOR_COLOR)}<span>Survivor ${escapeHtml(lit.name)}${n > 1 ? ` and ${n - 1} more` : ''} · +${SURVIVAL_BOUNTY} a kill · ${Math.round(dist(me.pos, lit.pos))} m</span></div>`,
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

    // Status line: ghost, quest, hunt, or where to go.
    const spot = sim.huntOf(me);
    const g = spot?.game;
    const range = sim.rangeOf(me);
    const sg = range?.game;
    const q = me.quest;
    if (me.ghost) {
      const shop = this.nearestShop();
      const killer = sim.canTakeRevenge(me) ? sim.player(me.revengeOn!) : undefined;
      this.status.innerHTML =
        '<b>You are a ghost.</b> Find a <span class="revive">revival totem</span> (cyan) and press <kbd>E</kbd> to come back' +
        (me.seek ? '' : me.senseEnergy >= SENSE_COST.revive ? ' · <kbd>Q</kbd> senses the way' : ' · your Sixth sense is refilling') +
        (killer
          ? `<br>Or take <b class="devil">revenge</b> on ${escapeHtml(killer.name)}: come back at a <span class="judge">judge totem</span> (only ghosts see them) instead` +
            ` and kill them for +${REVENGE_REWARD}${me.seek ? '' : ' · <kbd>T</kbd> senses the way'}`
          : '') +
        (shop
          ? `<br>Only ghosts see the <span class="shop">shops</span> (violet on your map): clothes and songs for your coins · nearest ${Math.round(dist(me.pos, shop.pos))} m ${compassDir(me.pos, shop.pos)}`
          : '');
    } else if (q) {
      const left = fmt(q.until - sim.time);
      const killer = sim.revengeFoe(me);
      const attack = attackHint(me);
      this.status.innerHTML =
        q.kind === 'revenge'
          ? `<b class="devil">Revenge</b> on ${killer ? escapeHtml(killer.name) : 'nobody'} · ${left} · kill them for +${REVENGE_REWARD} · <kbd>Q</kbd>: sense them · ${attack}`
          : q.kind === 'survival'
          ? `<b class="survival">Survival</b> · stay alive ${left} · +${q.count} so far, +${SURVIVAL_PAY} every ${SURVIVAL_PAY_INTERVAL} s` +
            ` · ${this.groupText()} · everyone else gets +${SURVIVAL_BOUNTY} for killing one of you · ${attack}`
          : q.kind === 'devil'
          ? `<b class="devil">Devil quest</b> · ${left} · ${q.count} kill${q.count === 1 ? '' : 's'} · +${PRESTIGE_PER_KILL} a kill · ${attack}`
          : `<b class="angel">Angel quest</b> · ${left} · ${q.count} devil${q.count === 1 ? '' : 's'} killed or disarmed · +${PRESTIGE_PER_DEVIL} a devil (horns, a tail and a red name rim) · ${attack}`;
    } else if (sg && range) {
      this.status.innerHTML =
        `<b class="shoot">Pigeon shoot</b> · ${fmt(sg.timeLeft)} · ${pigeonsLeft(sim, sg)} pigeons left` +
        ` · you hit <b>${sg.hits[me.id] ?? 0}</b>` +
        (me.item === 'catapult'
          ? ' · <kbd>F</kbd>/click: sling · look up to aim into the trees'
          : me.item
            ? ''
            : ' · borrow a catapult at the pigeon totem') +
        (sg.emptyTime > 0 ? ` · <span class="warn">nobody in the area, it stops in ${fmt(15 - sg.emptyTime)}</span>` : '');
    } else if (g && spot) {
      const remaining = g.flowerIds.filter((id) => sim.flower(id)?.state === 'growing').length;
      this.status.innerHTML =
        `<b>Flower hunt</b> · ${fmt(g.timeLeft)} · ${remaining} flowers left` +
        ` · you picked <b>${g.picks[me.id] ?? 0}</b>` +
        (g.emptyTime > 0 ? ` · <span class="warn">nobody in the area, it stops in ${fmt(15 - g.emptyTime)}</span>` : '');
    } else if (sim.fieldOf(me)) {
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
            : ` · ${b.streak} catch${b.streak === 1 ? '' : 'es'} in a row, next <b>+${mult * PRESTIGE_PER_PASS}</b>` +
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
    } else {
      const running = sim.nearestHunt(me.pos, (h) => !!h.game);
      const free = sim.nearestHunt(me.pos, (h) => !h.game && sim.time >= h.freeAt);
      const near = sim.nearestHunt(me.pos)!;
      const nearRange = sim.nearestRange(me.pos);
      const runningShoot = sim.nearestRange(me.pos, (r) => !!r.game);
      const freeShoot = sim.nearestRange(me.pos, (r) => !r.game && sim.time >= r.freeAt);
      if (nearRange && !nearRange.game && dist(me.pos, nearRange.arena.center) < nearRange.arena.radius) {
        this.status.innerHTML =
          sim.time < nearRange.freeAt
            ? 'A new pigeon shoot is getting ready…'
            : 'This pigeon shoot is <b>free</b>. Start it at the pigeon totem in the middle.';
      } else if (near && !near.game && dist(me.pos, near.arena.center) < near.arena.radius) {
        this.status.innerHTML =
          sim.time < near.freeAt
            ? 'A new flower hunt is getting ready…'
            : 'This flower hunt is <b>free</b>. Start it at the flower basket in the middle.';
      } else {
        const parts: string[] = [];
        if (running) parts.push(`a hunt is <b>running</b> ${this.where(running.arena.center)}`);
        if (free) parts.push(`a hunt is <b>free</b> ${this.where(free.arena.center)}`);
        const rally = this.nearestField(true);
        const shoots: string[] = [];
        if (runningShoot) shoots.push(`<b>running</b> ${this.where(runningShoot.arena.center)}`);
        else if (freeShoot) shoots.push(`<b>free</b> ${this.where(freeShoot.arena.center)}`);
        this.status.innerHTML =
          (parts.length ? 'Flower hunts: ' + parts.join(', ') + '. ' : 'New flower hunts are getting ready… ') +
          (shoots.length ? `<span class="shoot">Pigeon shoot</span>: ${shoots[0]}. ` : '') +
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
        ` · kill them for +${DUEL_STAKE} (they take it from you if they win) · <kbd>B</kbd>: sense them`;
    }

    // Contextual prompt.
    let prompt = '';
    const totem = sim.usableTotem(me);
    const gathering = sim.gatheringNear(me);
    const nearQuestTotem = sim.totems.find(
      (t) => t.kind !== 'revive' && t.kind !== 'judge' && t.readyAt <= sim.time && dist(me.pos, t.pos) < 4,
    );
    if (me.ritual)
      prompt = `${me.ritual.kind === 'duel' ? 'Calling for a duel' : me.ritual.kind === 'devil' ? 'Sensing the nearest devil' : 'Sensing your opponent'}… keep still · ${Math.round(sim.ritualProgress(me) * 100)}%`;
    else if (totem?.kind === 'revive') {
      const left = totem.charges ?? 1;
      prompt = `Press <kbd>E</kbd> to come back to life <small>(${left === 1 ? 'its last charge' : `${left} charges left`})</small>`;
    } else if (totem?.kind === 'judge')
      prompt = `Press <kbd>E</kbd> to come back for revenge on ${escapeHtml(sim.player(me.revengeOn!)?.name ?? '')}: +${REVENGE_REWARD} if you kill them, and a weapon to do it with`;
    else if (totem?.kind === 'devil')
      prompt = `Press <kbd>E</kbd> for the devil's quest: 60 seconds in which every kill pays +${PRESTIGE_PER_KILL}${me.carried ? '' : ', and a weapon to kill with'}`;
    else if (totem?.kind === 'survival')
      prompt =
        `Press <kbd>E</kbd> to call for a <b>survival</b>: in ${SURVIVAL_GATHER_SECONDS} s, everyone close to the totem must stay alive for ${SURVIVAL_SECONDS / 60} minutes.` +
        ` Prestige keeps coming while you live, but anyone who kills one of you gets +${SURVIVAL_BOUNTY}`;
    else if (gathering && !me.ghost)
      prompt = me.quest
        ? `A survival starts here in ${Math.ceil(gathering.gatherUntil! - sim.time)} s: finish your quest first to join`
        : `<b>Survival</b> starts in ${Math.ceil(gathering.gatherUntil! - sim.time)} s · stay close to the totem to join`;
    else if (totem?.kind === 'angel')
      prompt = `Press <kbd>E</kbd> for the angel's quest: 60 seconds in which every devil you kill or disarm pays +${PRESTIGE_PER_DEVIL}${me.carried ? '' : ', and a shield to disarm them with'}`;
    else if (nearQuestTotem && !me.ghost && me.quest) prompt = 'Finish your quest first';
    else if (me.ghost) prompt = sim.shopAt(me) && !this.shopOpen() ? 'Press <kbd>E</kbd> to open the shop' : '';
    else if (sim.grabbable(me) && !this.shopOpen()) {
      const name = weaponSpec(sim.grabbable(me)!.weapon)!.name.toLowerCase();
      prompt = me.carried
        ? `Press <kbd>E</kbd> to swap your ${weaponSpec(me.carried)!.name.toLowerCase()} for the ${name} on the ground`
        : `Press <kbd>E</kbd> to pick up the ${name}`;
    } else if (sim.shackAt(me) && !sim.servable(me) && !sim.canClaim(me) && !sim.rangeMarker(me))
      prompt = this.shopOpen() ? '' : 'Press <kbd>E</kbd> to open the <span class="shack">weapon shack</span>';
    else if (sim.servable(me)) prompt = 'Press <kbd>E</kbd> for a ball, then <kbd>Space</kbd> to jump into it';
    else if (sim.canClaim(me)) prompt = 'Press <kbd>E</kbd> to start a flower hunt here';
    else if (sim.rangeMarker(me))
      prompt = sim.rangeMarker(me)!.game
        ? 'Press <kbd>E</kbd> to borrow a catapult'
        : 'Press <kbd>E</kbd> to start a pigeon shoot here: a catapult and 75 seconds to hit pigeons in the trees';
    else if (me.pickTarget !== null) prompt = 'Picking…';
    else if (sim.growingFlowers().some((f) => sim.canSee(me, f) && dist(f.pos, me.pos) <= 1.6))
      prompt = 'Hold <kbd>E</kbd> to pick';
    else {
      const threat = sim.players.find(
        (o) => o !== me && !o.ghost && weaponSpec(o.item) && dist(o.pos, me.pos) < 18 && sim.canSeePlayer(me, o),
      );
      if (threat) prompt = `<span class="warn">Careful: ${escapeHtml(threat.name)} has ${weaponWithArticle(threat.item as Weapon)} nearby</span>`;
      else if (
        sim.hunts.some((h) => !h.game && dist(me.pos, h.arena.center) < CLAIM_RANGE + 4) ||
        sim.ranges.some((r) => dist(me.pos, r.arena.center) < CLAIM_RANGE + 4)
      )
        prompt = 'Walk up to the totem';
    }
    this.prompt.innerHTML = prompt;
    this.prompt.style.display = prompt ? 'block' : 'none';

    // Leaderboard: the top 8, plus your own place if you are further down.
    const rows = [...sim.players].sort((a, b) => b.prestige - a.prestige);
    const row = (p: Player, i: number) =>
      `<div class="row${p.id === me.id ? ' me' : ''}"><span>${i + 1}.</span><span class="dot" style="background:${hex(p.color)}"></span><span class="name">${escapeHtml(p.name)}</span><span class="val">★ ${p.prestige}</span></div>`;
    const myPlace = rows.indexOf(me);
    const html =
      `<div class="title">Prestige${rows.length > 8 ? ` <small>(${rows.length} players)</small>` : ''}</div>` +
      rows.slice(0, 8).map(row).join('') +
      (myPlace >= 8 ? '<div class="row gap">…</div>' + row(me, myPlace) : '');
    if (this.boardHtml !== html) this.board.innerHTML = this.boardHtml = html;

    // Result card for hunts the player took part in.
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
    // Centered on you: the map wraps around, so there is no fixed middle.
    this.drawMap(c, this.me.pos.x, this.me.pos.z, this.sim.world.halfSize, 1.8 * (size / 900));
  }

  /** Who else is in your survival group, and still alive. */
  private groupText(): string {
    const mates = this.sim.survivalGroup(this.me).filter((q) => q !== this.me);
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

  private nearestShack() {
    let best;
    let bestD = Infinity;
    for (const s of this.sim.shacks) {
      const d = dist(this.me.pos, s.pos);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  private nearestShackText() {
    const s = this.nearestShack();
    return s ? ` (${Math.round(dist(this.me.pos, s.pos))} m ${compassDir(this.me.pos, s.pos)})` : '';
  }

  /** What you carry, and where to buy something else, for the status line when nothing else is going on. */
  private shackText() {
    const me = this.me;
    const what = me.carried ? `You carry ${weaponWithArticle(me.carried)}` : 'You carry nothing';
    return `${what}; <span class="shack">weapon shacks</span> (orange on your map) sell others${this.nearestShackText()}. `;
  }

  private nearestShop() {
    let best;
    let bestD = Infinity;
    for (const s of this.sim.shops) {
      const d = dist(this.me.pos, s.pos);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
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
      this.pop(`⚠ ${names} swore revenge on you!`, 'threat');
    }
    const lines = avengers.map(
      (q) => `⚠ <b>${escapeHtml(q.name)}</b> is out for revenge on you · ${fmt(q.quest!.until - sim.time)} · they get +${REVENGE_REWARD} if they kill you`,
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
    const pigeons = r.sport === 'pigeons';
    const reason =
      r.reason === 'abandoned'
        ? 'Everyone left the area.'
        : r.reason === 'cleared'
          ? pigeons
            ? 'No pigeons left.'
            : 'Every flower is gone.'
          : "Time's up.";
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
      (pigeons
        ? `<h2>Pigeon shoot over</h2><p class="why">${reason}</p>` +
          `<p>You hit <b>${mine}</b> of ${r.picked}${r.trampled ? ` (${r.trampled} flew off)` : ''} · <span class="big">+${r.earned?.[this.me.id] ?? 0}</span></p>` +
          `<p class="small">${PRESTIGE_PER_PIGEON} Prestige for a pigeon in a tree, ${PRESTIGE_PER_FLYING_PIGEON} for one in flight.</p>`
        : `<h2>Flower hunt over</h2><p class="why">${reason}</p>` +
          `<p>You picked <b>${mine}</b> of ${r.picked}${r.trampled ? ` (${r.trampled} trampled)` : ''} · <span class="big">+${mine * PRESTIGE_PER_FLOWER}</span></p>`) +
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
    const n = w.halfSize * 2;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(n, n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = i - w.halfSize;
        const z = j - w.halfSize;
        const k = (j * n + i) * 4;
        if (w.isWater({ x, z })) {
          img.data.set([63, 143, 208, 255], k);
          continue;
        }
        const h = w.terrainAt(x, z);
        const shade = w.terrainAt(x - 1, z - 1) - h; // light from the north-west
        const l = Math.max(0.6, Math.min(1.3, 1 + h * 0.02 + shade * 0.25));
        img.data.set([110 * l, 165 * l, 75 * l, 255], k);
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = 'rgba(30,70,30,0.5)';
    for (const t of w.trees) ctx.fillRect(t.pos.x + w.halfSize - 1, t.pos.z + w.halfSize - 1, 2, 2);
    ctx.fillStyle = '#9a8f80';
    for (const b of w.boulders) ctx.fillRect(b.pos.x + w.halfSize - b.radius, b.pos.z + w.halfSize - b.radius, b.radius * 2, b.radius * 2);
    ctx.strokeStyle = '#8a6a42';
    ctx.lineWidth = 3;
    for (const b of w.bridges) {
      ctx.beginPath();
      ctx.moveTo(b.center.x - (b.dir.x * b.length) / 2 + w.halfSize, b.center.z - (b.dir.z * b.length) / 2 + w.halfSize);
      ctx.lineTo(b.center.x + (b.dir.x * b.length) / 2 + w.halfSize, b.center.z + (b.dir.z * b.length) / 2 + w.halfSize);
      ctx.stroke();
    }
    this.terrainImage = c;
    return c;
  }

  /** A map of the area around you, north up, with the hunt area and everyone on it. */
  private drawMinimap() {
    const me = this.me;
    const range = 70; // meters from the center of the map to its edge
    this.drawMap(this.minimap, me.pos.x, me.pos.z, range, 1);
    const ctx = this.minimap.getContext('2d')!;
    const size = this.minimap.width;
    const cx = me.pos.x;
    const cz = me.pos.z;
    this.drawGoalPointer(ctx, size, cx, cz, range);
  }

  /** Terrain, hunt spots, totems, flowers you can see and players, around (cx, cz). Marks are scaled by k. */
  private drawMap(c: HTMLCanvasElement, cx: number, cz: number, range: number, k: number) {
    const ctx = c.getContext('2d')!;
    const sim = this.sim;
    const w = sim.world;
    const me = this.me;
    const size = c.width;
    const s = size / (range * 2);
    // The short way from the center, also across the edges of the wrap-around map.
    const tx = (x: number) => size / 2 + wrapDelta(x - cx) * s;
    const tz = (z: number) => size / 2 + wrapDelta(z - cz) * s;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#1d2a16';
    ctx.fillRect(0, 0, size, size);
    // The terrain image repeats in every direction, like the map itself.
    const pattern = ctx.createPattern(this.terrain(), 'repeat')!;
    pattern.setTransform(new DOMMatrix().translateSelf(size / 2 - (cx + w.halfSize) * s, size / 2 - (cz + w.halfSize) * s).scaleSelf(s, s));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, size, size);

    // Hunt areas.
    for (const h of sim.hunts) {
      const a = h.arena;
      const col = h.game ? '#ff5fa2' : sim.time < h.freeAt ? '#bbbbbb' : '#55cc55';
      ctx.strokeStyle = h.game ? '#ff5fa2' : '#ffffff';
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(tx(a.center.x), tz(a.center.z), a.radius * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillRect(tx(a.center.x) - 3 * k, tz(a.center.z) - 3 * k, 6 * k, 6 * k);
    }
    // Pigeon shoot areas.
    for (const r of sim.ranges) {
      const a = r.arena;
      const col = r.game ? SHOOT_RUNNING : sim.time < r.freeAt ? '#bbbbbb' : SHOOT_FREE;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * k;
      ctx.setLineDash([6 * k, 4 * k]);
      ctx.beginPath();
      ctx.arc(tx(a.center.x), tz(a.center.z), a.radius * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(tx(a.center.x), tz(a.center.z), 3.5 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pigeons you can see.
    ctx.fillStyle = '#e8edf3';
    for (const pg of sim.pigeons) {
      if ((pg.state !== 'perched' && pg.state !== 'flying') || !sim.canSeePigeon(me, pg)) continue;
      ctx.fillRect(tx(pg.pos.x) - 1.5 * k, tz(pg.pos.z) - 1.5 * k, 3 * k, 3 * k);
    }
    // Keep-up fields: a round post mark, and the ball when one is in the air.
    for (const f of sim.fields) {
      const a = f.arena;
      const col = f.balls.length ? KEEPUP_COLORS.rally : f.reserve > 0 ? KEEPUP_COLORS.free : KEEPUP_COLORS.rest;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(tx(a.center.x), tz(a.center.z), a.radius * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(tx(a.center.x), tz(a.center.z), 3.5 * k, 0, Math.PI * 2);
      ctx.fill();
      for (const b of f.balls) {
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = KEEPUP_COLORS.rally;
        ctx.beginPath();
        ctx.arc(tx(b.pos.x), tz(b.pos.z), 3 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    // The totems you found, as small diamonds: where you last saw them (fainter when out of sight).
    for (const [id, t] of this.memory.known) {
      if (ghostOnly(t.kind) && !me.ghost) continue; // the ghost world's: the living do not see them
      const live = sim.totems.find((x) => x.id === id);
      ctx.globalAlpha = live && sim.canSeeTotem(me, live) ? 1 : 0.6;
      ctx.fillStyle = TOTEM_COLORS[t.kind];
      ctx.strokeStyle = '#000';
      ctx.lineWidth = k;
      ctx.beginPath();
      ctx.moveTo(tx(t.pos.x), tz(t.pos.z) - 5 * k);
      ctx.lineTo(tx(t.pos.x) + 4 * k, tz(t.pos.z));
      ctx.lineTo(tx(t.pos.x), tz(t.pos.z) + 5 * k);
      ctx.lineTo(tx(t.pos.x) - 4 * k, tz(t.pos.z));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Weapon shacks, for the living only: an orange house.
    if (!me.ghost) {
      for (const shack of sim.shacks) {
        const x = tx(shack.pos.x);
        const z = tz(shack.pos.z);
        ctx.fillStyle = SHACK;
        ctx.strokeStyle = '#000';
        ctx.lineWidth = k;
        ctx.beginPath();
        ctx.moveTo(x - 5 * k, z + 5 * k);
        ctx.lineTo(x - 5 * k, z - 1 * k);
        ctx.lineTo(x, z - 6 * k);
        ctx.lineTo(x + 5 * k, z - 1 * k);
        ctx.lineTo(x + 5 * k, z + 5 * k);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    // Shops, for ghosts only: a violet square with a gold dot.
    if (me.ghost) {
      for (const shop of sim.shops) {
        const x = tx(shop.pos.x);
        const z = tz(shop.pos.z);
        ctx.fillStyle = SHOP;
        ctx.strokeStyle = '#000';
        ctx.lineWidth = k;
        ctx.fillRect(x - 5 * k, z - 5 * k, 10 * k, 10 * k);
        ctx.strokeRect(x - 5 * k, z - 5 * k, 10 * k, 10 * k);
        ctx.fillStyle = '#ffcc33';
        ctx.beginPath();
        ctx.arc(x, z, 2.2 * k, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const f of sim.growingFlowers()) {
      if (!sim.canSee(me, f)) continue;
      ctx.fillStyle = hex(f.color);
      ctx.beginPath();
      ctx.arc(tx(f.pos.x), tz(f.pos.z), 2.5 * k, 0, Math.PI * 2);
      ctx.fill();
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
    // Survivors: your own group always, others while they are lit up. An orange ring.
    const mates = sim.survivalGroup(me);
    for (const q of sim.players) {
      if (q === me || !(mates.includes(q) || sim.isRevealed(q))) continue;
      ctx.strokeStyle = SURVIVOR_COLOR;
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

  private drawGoalPointer(ctx: CanvasRenderingContext2D, size: number, cx: number, cz: number, range: number) {
    const sim = this.sim;
    const me = this.me;

    // Point from the edge to what matters off the map: the totem your Sixth sense leads to, otherwise the nearest hunt.
    const sought = me.seek ? sim.seekTarget(me) : undefined;
    const goalTotem = sought && sought.readyAt <= sim.time ? sought : undefined;
    const goalFoe = sim.foeCompass(me);
    const goalHunt = goalFoe || goalTotem || me.ghost ? undefined : (sim.nearestHunt(me.pos, (h) => !!h.game) ?? sim.nearestHunt(me.pos));
    const goal = goalFoe ? goalFoe.pos : goalTotem ? goalTotem.pos : goalHunt?.arena.center;
    const goalColor = goalFoe ? FOE_COLOR : goalTotem ? TOTEM_COLORS[goalTotem.kind] : goalHunt?.game ? '#ff5fa2' : '#55cc55';
    const dx = goal ? wrapDelta(goal.x - cx) : 0;
    const dz = goal ? wrapDelta(goal.z - cz) : 0;
    const d = Math.hypot(dx, dz);
    if (goal && d > range - 4) {
      const ex = size / 2 + (dx / d) * (size / 2 - 10);
      const ez = size / 2 + (dz / d) * (size / 2 - 10);
      ctx.save();
      ctx.translate(ex, ez);
      ctx.rotate(Math.atan2(dz, dx));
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
function attackHint(me: Player): string {
  const cls = weaponClass(me.item);
  if (!cls) return '<span class="warn">no weapon: buy one at a <span class="shack">weapon shack</span>, or pick up a dropped one</span>';
  if (cls === 'shield') return '<kbd>F</kbd>/click: raise the shield (hold to keep it up; push it into someone to take their weapon)';
  return `<kbd>F</kbd>/click: ${cls === 'bow' ? 'shoot' : 'swing'}`;
}
