import { angleDiff, dist, heading, sub } from './sim/math';
import { CLAIM_RANGE, GameResult, Player, Sim } from './sim/sim';
import { senseCooldown, staminaMax } from './sim/skills';
import { WorldView, escapeHtml } from './render/view';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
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
  private compass = $('compass');
  private feed = $('feed');
  private board = $('board');
  private result = $('result');
  private minimap = $<HTMLCanvasElement>('minimap');
  private lastEventSeq = 0;
  private shownResults = 0;
  private slowTimer = 0;

  constructor(
    private readonly sim: Sim,
    private readonly me: Player,
    private readonly view: WorldView,
  ) {
    $('hud').style.display = 'block';
  }

  update(dt: number) {
    const sim = this.sim;
    const me = this.me;
    const g = sim.game;

    // Meters every frame.
    this.stamina.style.width = `${(me.stamina / staminaMax(me.skills)) * 100}%`;
    this.stamina.classList.toggle('exhausted', me.exhausted);
    const cd = senseCooldown(me.skills);
    this.sense.style.width = `${(1 - me.senseCooldown / cd) * 100}%`;
    this.senseLabel.textContent = me.senseCooldown > 0 ? `Sixth sense ${Math.ceil(me.senseCooldown)}s` : 'Sixth sense ready (Q)';

    // Compass arrow toward a sensed flower.
    const sensed = me.sense && me.sense.flowerId !== null ? sim.flower(me.sense.flowerId) : undefined;
    if (me.sense && me.sense.flowerId === null) {
      this.compass.style.display = 'block';
      this.compass.innerHTML = '<span class="none">No flower within range</span>';
    } else if (sensed && sensed.state === 'growing') {
      const rel = angleDiff(heading(sub(sensed.pos, me.pos)), this.view.cameraYaw);
      this.compass.style.display = 'block';
      this.compass.innerHTML = `<span class="arrow" style="transform:rotate(${-rel}rad)">▲</span><span>${Math.round(dist(me.pos, sensed.pos))} m</span>`;
    } else {
      this.compass.style.display = 'none';
    }

    this.slowTimer -= dt;
    if (this.slowTimer > 0) return;
    this.slowTimer = 0.1;

    // Arena status.
    if (g) {
      const remaining = g.flowerIds.filter((id) => sim.flower(id)?.state === 'growing').length;
      const owner = sim.player(g.owner)!;
      const mine = g.owner === me.id;
      this.status.innerHTML =
        `<span class="dot" style="background:${hex(owner.color)}"></span><b>${mine ? 'Your' : `${escapeHtml(owner.name)}'s`} flower hunt</b>` +
        ` · ${fmt(g.timeLeft)} · picked <b>${g.score}</b> · left ${remaining}` +
        (g.stolen || g.trampled ? ` · stolen ${g.stolen} · trampled ${g.trampled}` : '') +
        (g.awayTime > 0 ? ` · <span class="warn">${mine ? 'you are' : `${escapeHtml(owner.name)} is`} outside the hunt area, times out in ${fmt(15 - g.awayTime)}</span>` : '');
    } else if (sim.time < sim.arenaFreeAt) {
      this.status.textContent = 'A new flower hunt is getting ready…';
    } else {
      const d = Math.round(dist(me.pos, sim.arena.center));
      this.status.innerHTML =
        d > sim.arena.radius
          ? `A flower hunt is <b>free</b> ${d} m away. Follow the green light beam.`
          : 'This flower hunt is <b>free</b>. Start it at the marker stone in the middle.';
    }

    // Contextual prompt.
    let prompt = '';
    if (sim.canClaim(me)) prompt = 'Press <kbd>E</kbd> to start a flower hunt here';
    else if (me.pickTarget !== null) prompt = g && g.owner !== me.id ? 'Stealing…' : 'Picking…';
    else if (sim.growingFlowers().some((f) => sim.canSee(me, f) && dist(f.pos, me.pos) <= 1.6))
      prompt = g && g.owner !== me.id ? 'Hold <kbd>E</kbd> to steal this flower' : 'Hold <kbd>E</kbd> to pick';
    else if (!g && dist(me.pos, sim.arena.center) < CLAIM_RANGE + 4) prompt = 'Walk up to the marker stone';
    else if (g && g.owner !== me.id && sim.inArena(me.pos))
      prompt = 'This is someone else\'s hunt. You can still steal, trample (sprint) or shove (<kbd>F</kbd>)';
    this.prompt.innerHTML = prompt;
    this.prompt.style.display = prompt ? 'block' : 'none';

    // Event feed.
    for (const e of sim.events) {
      if (e.seq <= this.lastEventSeq) continue;
      this.lastEventSeq = e.seq;
      const div = document.createElement('div');
      div.className = `ev ${e.kind}` + (e.involves.includes(me.id) ? ' mine' : '');
      div.textContent = e.text;
      this.feed.prepend(div);
      setTimeout(() => div.classList.add('old'), 9000);
      while (this.feed.children.length > 7) this.feed.lastChild!.remove();
    }

    // Leaderboard.
    const rows = [...sim.players].sort((a, b) => b.prestige - a.prestige);
    this.board.innerHTML =
      '<div class="title">Prestige</div>' +
      rows
        .map(
          (p, i) =>
            `<div class="row${p.id === me.id ? ' me' : ''}"><span>${i + 1}.</span><span class="dot" style="background:${hex(p.color)}"></span><span class="name">${escapeHtml(p.name)}</span><span class="val">★ ${p.prestige}</span></div>`,
        )
        .join('');

    // Result card for games the human was part of.
    while (this.shownResults < sim.results.length) {
      const r = sim.results[this.shownResults++];
      if (r.owner === me.id) this.showResult(r);
    }

    this.drawMinimap();
  }

  private showResult(r: GameResult) {
    const reason =
      r.reason === 'abandoned' ? 'Timed out: you left the hunt area.' : r.reason === 'cleared' ? 'Every flower is gone.' : "Time's up.";
    this.result.innerHTML =
      `<h2>Flower hunt over</h2><p>${reason}</p>` +
      `<p>You picked <b>${r.score}</b> flowers. Others stole ${r.stolen} and trampled ${r.trampled}.</p>` +
      `<p class="big">+${r.prestige} Prestige</p>` +
      '<p class="hint">The next hunt is somewhere else: follow the light beam. Start it yourself, or go and spoil someone else\'s.</p>';
    this.result.style.display = 'block';
    setTimeout(() => (this.result.style.display = 'none'), 7000);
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
    const c = this.minimap;
    const ctx = c.getContext('2d')!;
    const sim = this.sim;
    const w = sim.world;
    const me = this.me;
    const size = c.width;
    const range = 70; // meters from the center of the map to its edge
    const s = size / (range * 2);
    const cx = me.pos.x;
    const cz = me.pos.z;
    const tx = (x: number) => size / 2 + (x - cx) * s;
    const tz = (z: number) => size / 2 + (z - cz) * s;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#1d2a16';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.terrain(), cx - range + w.halfSize, cz - range + w.halfSize, range * 2, range * 2, 0, 0, size, size);

    // The hunt area.
    const a = sim.arena;
    const owner = sim.game ? sim.player(sim.game.owner) : undefined;
    ctx.strokeStyle = owner ? hex(owner.color) : '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx(a.center.x), tz(a.center.z), a.radius * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = owner ? hex(owner.color) : '#55cc55';
    ctx.fillRect(tx(a.center.x) - 3, tz(a.center.z) - 3, 6, 6);

    for (const f of sim.growingFlowers()) {
      if (!sim.canSee(me, f)) continue;
      ctx.fillStyle = hex(f.color);
      ctx.beginPath();
      ctx.arc(tx(f.pos.x), tz(f.pos.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of sim.players) {
      ctx.fillStyle = hex(p.color);
      ctx.strokeStyle = p.id === me.id ? '#000' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = p.id === me.id ? 2 : 1;
      ctx.beginPath();
      ctx.arc(tx(p.pos.x), tz(p.pos.z), p.id === me.id ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // View direction.
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(tx(me.pos.x), tz(me.pos.z));
    ctx.lineTo(tx(me.pos.x) + Math.sin(this.view.cameraYaw) * 14, tz(me.pos.z) + Math.cos(this.view.cameraYaw) * 14);
    ctx.stroke();

    // When the hunt area is off the map, point to it from the edge.
    const dx = a.center.x - cx;
    const dz = a.center.z - cz;
    const d = Math.hypot(dx, dz);
    if (d > range - 4) {
      const ex = size / 2 + (dx / d) * (size / 2 - 10);
      const ez = size / 2 + (dz / d) * (size / 2 - 10);
      ctx.save();
      ctx.translate(ex, ez);
      ctx.rotate(Math.atan2(dz, dx));
      ctx.fillStyle = owner ? hex(owner.color) : '#55cc55';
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
