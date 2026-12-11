import { angleDiff, dist, heading, sub, wrapDelta } from './sim/math';
import {
  CLAIM_RANGE,
  GameResult,
  PRESTIGE_PER_FLOWER,
  PRESTIGE_PER_FLYING_PIGEON,
  PRESTIGE_PER_PIGEON,
  Player,
  ShootGame,
  Sim,
  Totem,
  TotemKind,
  TotemMemory,
  compassDir,
} from './sim/sim';
import { Vec2 } from './sim/math';
import { SENSE_COST, SeekKind, seekCost, senseMax, staminaMax } from './sim/skills';
import { WorldView, escapeHtml } from './render/view';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const TOTEM_COLORS: Record<TotemKind, string> = { devil: '#ff3b30', angel: '#ffd54a', revive: '#5ff0ff' };
const TOTEM_NAMES: Record<TotemKind, string> = { devil: 'devil totem', angel: 'angel totem', revive: 'revival totem' };
/** The choices on the totem finding screen, with their key. */
const SEEK_CHOICES: { kind: SeekKind; key: string; label: string }[] = [
  { kind: 'any', key: '1', label: 'Any totem' },
  { kind: 'devil', key: '2', label: '<span class="devil">Devil</span> totem' },
  { kind: 'angel', key: '3', label: '<span class="angel">Angel</span> totem' },
];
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

/** The HTML overlay: arena status, prompts, meters, feed, leaderboard and minimap. */
export class Hud {
  private status = $('status');
  private prompt = $('prompt');
  private stamina = $<HTMLDivElement>('stamina-fill');
  private sense = $<HTMLDivElement>('sense-fill');
  private senseLabel = $('sense-label');
  private senseGhost: boolean | null = null;
  private compass = $('compass');
  private compassHtml = '';
  private seekMenu = $('seek-menu');
  private seekMenuOpen = false;
  private found = $('found');
  private foundTimer = 0;
  /** The totems you found: only these are on your map. */
  readonly memory = new TotemMemory();
  private memoryPrimed = false;
  /** Cast a totem finding spell (wired to the input by the game loop). */
  onSeek: (kind: SeekKind) => void = () => {};
  /** You just found a totem (the game loop adds the sound and sparkles). */
  onFound: (t: Totem) => void = () => {};
  private feed = $('feed');
  private board = $('board');
  private result = $('result');
  private minimap = $<HTMLCanvasElement>('minimap');
  private bigMap = $<HTMLCanvasElement>('bigmap');
  private bigMapOpen = false;
  private lastEventSeq = 0;
  private shownResults = 0;
  private slowTimer = 0;
  private resultTimer = 0;
  private boardHtml = '';

  constructor(
    private readonly sim: Sim,
    private readonly me: Player,
    private readonly view: WorldView,
  ) {
    $('hud').style.display = 'block';
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === 'KeyX') this.closeResult();
      if (e.code === 'KeyT') {
        // A ghost has only one thing to look for.
        if (this.me.ghost) this.onSeek('revive');
        else this.setSeekMenu(!this.seekMenuOpen);
      }
      if (this.seekMenuOpen) {
        if (e.code === 'Escape') this.setSeekMenu(false);
        const choice = SEEK_CHOICES.find((c) => e.code === `Digit${c.key}` || e.code === `Numpad${c.key}`);
        if (choice) this.chooseSeek(choice.kind);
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
      SEEK_CHOICES.map(
        (c) =>
          `<button data-kind="${c.kind}"><kbd>${c.key}</kbd><span class="label">${c.label}</span><span class="cost">${seekCost(c.kind)}</span></button>`,
      ).join('') +
      '<p class="small">A compass leads you to the nearest one for a while. <kbd>T</kbd> closes.</p>';
    for (const b of this.seekMenu.querySelectorAll('button')) {
      b.addEventListener('click', () => this.chooseSeek(b.dataset.kind as SeekKind));
    }
  }

  private setSeekMenu(open: boolean) {
    this.seekMenuOpen = open && !this.me.ghost;
    this.seekMenu.style.display = this.seekMenuOpen ? 'block' : 'none';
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
    if (this.senseGhost !== me.ghost) {
      this.senseGhost = me.ghost;
      this.senseLabel.innerHTML = me.ghost
        ? 'Sixth sense · <kbd>Q</kbd> the way back'
        : 'Sixth sense · <kbd>Q</kbd> flower · <kbd>T</kbd> totem';
    }
    if (this.seekMenuOpen) {
      if (me.ghost) this.setSeekMenu(false);
      for (const b of this.seekMenu.querySelectorAll('button')) {
        b.disabled = me.senseEnergy < seekCost(b.dataset.kind as SeekKind);
      }
    }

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

    // Status line: ghost, quest, hunt, or where to go.
    const spot = sim.huntOf(me);
    const g = spot?.game;
    const range = sim.rangeOf(me);
    const sg = range?.game;
    const q = me.quest;
    if (me.ghost) {
      this.status.innerHTML =
        '<b>You are a ghost.</b> Find a <span class="revive">revival totem</span> (cyan) and press <kbd>E</kbd> to come back' +
        (me.seek ? '' : me.senseEnergy >= SENSE_COST.revive ? ' · <kbd>Q</kbd> senses the way' : ' · your Sixth sense is refilling');
    } else if (q) {
      const left = fmt(q.until - sim.time);
      this.status.innerHTML =
        q.kind === 'devil'
          ? `<b class="devil">Devil quest</b> · ${left} · ${q.count} kill${q.count === 1 ? '' : 's'} · <kbd>F</kbd>/click: ${me.item === 'bow' ? 'shoot' : 'swing'}`
          : `<b class="angel">Angel quest</b> · ${left} · ${q.count} disarmed · <kbd>F</kbd>/click: shield up`;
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
        const shoots: string[] = [];
        if (runningShoot) shoots.push(`<b>running</b> ${this.where(runningShoot.arena.center)}`);
        else if (freeShoot) shoots.push(`<b>free</b> ${this.where(freeShoot.arena.center)}`);
        this.status.innerHTML =
          (parts.length ? 'Flower hunts: ' + parts.join(', ') + '. ' : 'New flower hunts are getting ready… ') +
          (shoots.length ? `<span class="shoot">Pigeon shoot</span>: ${shoots[0]}. ` : '') +
          'Follow the light beams.';
      }
    }

    // Contextual prompt.
    let prompt = '';
    const totem = sim.usableTotem(me);
    const nearQuestTotem = sim.totems.find(
      (t) => t.kind !== 'revive' && t.readyAt <= sim.time && dist(me.pos, t.pos) < 4,
    );
    if (totem?.kind === 'revive') prompt = 'Press <kbd>E</kbd> to come back to life';
    else if (totem?.kind === 'devil')
      prompt = "Press <kbd>E</kbd> for the devil's quest: a sword or a bow, and 60 seconds to hunt players";
    else if (totem?.kind === 'angel')
      prompt = "Press <kbd>E</kbd> for the angel's quest: a shield, and 60 seconds to disarm anyone armed";
    else if (nearQuestTotem && !me.ghost && me.quest) prompt = 'Finish your quest first';
    else if (me.ghost) prompt = '';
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
        (o) => o !== me && !o.ghost && (o.item === 'sword' || o.item === 'bow') && dist(o.pos, me.pos) < 18,
      );
      if (threat) prompt = `<span class="warn">Careful: ${escapeHtml(threat.name)} has a ${threat.item} nearby</span>`;
      else if (
        sim.hunts.some((h) => !h.game && dist(me.pos, h.arena.center) < CLAIM_RANGE + 4) ||
        sim.ranges.some((r) => dist(me.pos, r.arena.center) < CLAIM_RANGE + 4)
      )
        prompt = 'Walk up to the totem';
    }
    this.prompt.innerHTML = prompt;
    this.prompt.style.display = prompt ? 'block' : 'none';

    // Event feed.
    for (const e of sim.events) {
      if (e.seq <= this.lastEventSeq) continue;
      this.lastEventSeq = e.seq;
      if (e.type === 'swing' || e.type === 'shoot' || e.type === 'draw' || e.type === 'sling' || e.type === 'flush') continue; // heard, not listed
      const div = document.createElement('div');
      div.className = `ev ${e.kind}` + (e.involves.includes(me.id) ? ' mine' : '');
      div.textContent = e.text;
      this.feed.prepend(div);
      setTimeout(() => div.classList.add('old'), 9000);
      while (this.feed.children.length > 7) this.feed.lastChild!.remove();
    }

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

  private where(c: Vec2) {
    return `${Math.round(dist(this.me.pos, c))} m ${compassDir(this.me.pos, c)}`;
  }

  private celebrate(t: Totem) {
    this.onFound(t);
    const name = TOTEM_NAMES[t.kind];
    this.found.innerHTML = `You found ${/^[aeiou]/.test(name) ? 'an' : 'a'} <b class="${t.kind}">${name}</b>!`;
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
    // The totems you found, as small diamonds: where you last saw them (fainter when out of sight).
    for (const [id, t] of this.memory.known) {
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

    for (const f of sim.growingFlowers()) {
      if (!sim.canSee(me, f)) continue;
      ctx.fillStyle = hex(f.color);
      ctx.beginPath();
      ctx.arc(tx(f.pos.x), tz(f.pos.z), 2.5 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of sim.players) {
      ctx.globalAlpha = p.ghost ? 0.4 : 1;
      ctx.fillStyle = hex(p.color);
      ctx.strokeStyle = p.id === me.id ? '#000' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = (p.id === me.id ? 2 : 1) * k;
      ctx.beginPath();
      ctx.arc(tx(p.pos.x), tz(p.pos.z), (p.id === me.id ? 4.5 : 3.5) * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;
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
    const goalHunt = goalTotem || me.ghost ? undefined : (sim.nearestHunt(me.pos, (h) => !!h.game) ?? sim.nearestHunt(me.pos));
    const goal = goalTotem ? goalTotem.pos : goalHunt?.arena.center;
    const goalColor = goalTotem ? TOTEM_COLORS[goalTotem.kind] : goalHunt?.game ? '#ff5fa2' : '#55cc55';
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
