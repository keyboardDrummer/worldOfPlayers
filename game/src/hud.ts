import { angleDiff, dist, heading, sub } from './sim/math';
import { CLAIM_RANGE, GameResult, Player, Sim } from './sim/sim';
import { senseCooldown, staminaMax } from './sim/skills';
import { WorldView } from './render/view';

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
  private shownEvents = 0;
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
      const owner = sim.player(g.claimants[0])!;
      const mine = g.claimants.includes(me.id);
      this.status.innerHTML =
        `<span class="dot" style="background:${hex(owner.color)}"></span><b>${mine ? 'Your' : `Team ${g.team}'s`} flower hunt</b>` +
        ` · ${fmt(g.timeLeft)} · picked <b>${g.score}</b> · left ${remaining}` +
        (g.stolen || g.trampled ? ` · stolen ${g.stolen} · trampled ${g.trampled}` : '') +
        (g.awayTime > 0 ? ` · <span class="warn">team outside the orchard, times out in ${fmt(15 - g.awayTime)}</span>` : '');
    } else if (sim.time < sim.arenaFreeAt) {
      this.status.textContent = 'The orchard is resting…';
    } else {
      this.status.innerHTML = 'The orchard is <b>free</b>. Start a flower hunt at the marker stone.';
    }

    // Contextual prompt.
    let prompt = '';
    if (sim.canClaim(me)) prompt = 'Press <kbd>E</kbd> to claim the orchard and start a flower hunt';
    else if (me.pickTarget !== null) prompt = g && !g.claimants.includes(me.id) ? 'Stealing…' : 'Picking…';
    else if (sim.growingFlowers().some((f) => sim.canSee(me, f) && dist(f.pos, me.pos) <= 1.6))
      prompt = g && !g.claimants.includes(me.id) ? 'Hold <kbd>E</kbd> to steal this flower' : 'Hold <kbd>E</kbd> to pick';
    else if (!g && dist(me.pos, sim.world.marker) < CLAIM_RANGE + 4) prompt = 'Walk up to the marker stone';
    else if (g && !g.claimants.includes(me.id) && sim.inArena(me.pos))
      prompt = 'Someone else holds the orchard. You can still steal, trample (sprint) or shove (<kbd>F</kbd>)';
    this.prompt.innerHTML = prompt;
    this.prompt.style.display = prompt ? 'block' : 'none';

    // Event feed.
    while (this.shownEvents < sim.events.length) {
      const e = sim.events[this.shownEvents++];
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
            `<div class="row${p.id === me.id ? ' me' : ''}"><span>${i + 1}.</span><span class="dot" style="background:${hex(p.color)}"></span><span class="name">${p.name}${p.team === me.team && p.id !== me.id ? ' <small>(team)</small>' : ''}</span><span class="val">★ ${p.prestige}</span></div>`,
        )
        .join('');

    // Result card for games the human was part of.
    while (this.shownResults < sim.results.length) {
      const r = sim.results[this.shownResults++];
      if (r.claimants.includes(me.id)) this.showResult(r);
    }

    this.drawMinimap();
  }

  private showResult(r: GameResult) {
    const reason =
      r.reason === 'abandoned' ? 'Timed out: your team left the orchard.' : r.reason === 'cleared' ? 'Every flower is gone.' : "Time's up.";
    this.result.innerHTML =
      `<h2>Flower hunt over</h2><p>${reason}</p>` +
      `<p>Your team picked <b>${r.score}</b> flowers. Others stole ${r.stolen} and trampled ${r.trampled}.</p>` +
      `<p class="big">+${r.prestigeEach} Prestige${r.claimants.length > 1 ? ' each' : ''}</p>` +
      '<p class="hint">The orchard is free again in a moment. Start another hunt, or go and spoil someone else\'s.</p>';
    this.result.style.display = 'block';
    setTimeout(() => (this.result.style.display = 'none'), 7000);
  }

  private drawMinimap() {
    const c = this.minimap;
    const ctx = c.getContext('2d')!;
    const w = this.sim.world;
    const size = c.width;
    const range = w.arenaRadius + 14;
    const s = size / (range * 2);
    const tx = (x: number) => size / 2 + (x - w.arenaCenter.x) * s;
    const tz = (z: number) => size / 2 + (z - w.arenaCenter.z) * s;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(40,70,30,0.75)';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#86bb55';
    ctx.beginPath();
    ctx.arc(tx(w.arenaCenter.x), tz(w.arenaCenter.z), w.arenaRadius * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f6b2a';
    for (const b of w.bushes) {
      ctx.beginPath();
      ctx.arc(tx(b.pos.x), tz(b.pos.z), Math.max(1.5, b.radius * s), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ddd';
    ctx.fillRect(tx(w.marker.x) - 3, tz(w.marker.z) - 3, 6, 6);
    for (const f of this.sim.growingFlowers()) {
      if (!this.sim.canSee(this.me, f)) continue;
      ctx.fillStyle = hex(f.color);
      ctx.beginPath();
      ctx.arc(tx(f.pos.x), tz(f.pos.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of this.sim.players) {
      ctx.fillStyle = hex(p.color);
      ctx.strokeStyle = p.id === this.me.id ? '#000' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = p.id === this.me.id ? 2 : 1;
      ctx.beginPath();
      ctx.arc(tx(p.pos.x), tz(p.pos.z), p.id === this.me.id ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // View direction.
    const m = this.me;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(tx(m.pos.x), tz(m.pos.z));
    ctx.lineTo(tx(m.pos.x) + Math.sin(this.view.cameraYaw) * 14, tz(m.pos.z) + Math.cos(this.view.cameraYaw) * 14);
    ctx.stroke();
  }
}
