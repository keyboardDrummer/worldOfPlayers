import './style.css';
import { Music, Sfx } from './audio';
import { Hud } from './hud';
import { HumanInput } from './input';
import { WorldView } from './render/view';
import { AIDirector } from './sim/ai';
import { AI_PLAYERS, populate } from './sim/roster';
import { Sim } from './sim/sim';
import { MAX_RANK, SKILL_BUDGET, SKILL_INFO, Skills, skillTotal } from './sim/skills';
import { World } from './sim/world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---- start menu ------------------------------------------------------------

const build: Skills = { sight: 4, sixthSense: 4, running: 4 };

function renderSkills() {
  const left = SKILL_BUDGET - skillTotal(build);
  $('points-left').textContent = String(left);
  $('skills').innerHTML = (Object.keys(SKILL_INFO) as (keyof Skills)[])
    .map(
      (k) => `<div class="skill">
        <div><b>${SKILL_INFO[k].label}</b><br><small>${SKILL_INFO[k].help}</small></div>
        <div class="ranks">
          <button data-k="${k}" data-d="-1" ${build[k] <= 0 ? 'disabled' : ''}>−</button>
          <span>${build[k]}</span>
          <button data-k="${k}" data-d="1" ${build[k] >= MAX_RANK || left <= 0 ? 'disabled' : ''}>+</button>
        </div>
      </div>`,
    )
    .join('');
}

$('skills').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b) return;
  const k = b.dataset.k as keyof Skills;
  build[k] += Number(b.dataset.d);
  renderSkills();
});
renderSkills();

const renderRoster = () => {
  const n = Number($<HTMLSelectElement>('bots').value);
  $('roster-help').innerHTML = n
    ? 'Everyone plays for themselves. ' + AI_PLAYERS.slice(0, n).map((r) => `<b>${r.name}</b>: ${r.blurb}`).join('; ') + '.'
    : 'Just you in the landscape.';
};
$('bots').addEventListener('change', renderRoster);
renderRoster();

const music = new Music();
const volume = $<HTMLInputElement>('volume');
volume.value = String(Math.round(music.volume * 100));
volume.addEventListener('input', () => music.setVolume(Number(volume.value) / 100));

$('start').addEventListener('click', () => {
  const name = ($<HTMLInputElement>('name').value || 'Remy').trim().slice(0, 16);
  start({
    humanName: name,
    humanSkills: { ...build },
    bots: Number($<HTMLSelectElement>('bots').value),
  });
});

// ---- the game --------------------------------------------------------------

function start(opts: Parameters<typeof populate>[2]) {
  $('menu').style.display = 'none';
  music.start(); // inside the Play click, so browsers allow audio
  const sim = new Sim(new World((Math.random() * 1e9) | 0), (Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const me = populate(sim, ai, opts);
  const view = new WorldView($('app'), sim, me);
  view.cameraYaw = Math.atan2(sim.arena.center.x - me.pos.x, sim.arena.center.z - me.pos.z);
  const input = new HumanInput(view);
  input.enabled = true;
  const hud = new Hud(sim, me, view);

  let paused = false;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') $('help').classList.toggle('open');
    if (e.code === 'KeyP') paused = !paused;
    if (e.code === 'KeyM') music.setMuted(!music.muted);
  });

  // Sound effects for what happens to or by the player, and the music's mood.
  let heardEvents = 0;
  let lastSense = me.sense;
  const sounds = () => {
    while (heardEvents < sim.events.length) {
      const e = sim.events[heardEvents++];
      const [actor, other] = e.involves;
      const byMe = actor === me.id;
      const toMe = other === me.id;
      const sfx: Sfx | null =
        e.type === 'claim' ? 'claim'
        : e.type === 'end' ? (byMe ? 'end' : null)
        : e.type === 'pick' ? (byMe ? 'pick' : null)
        : e.type === 'steal' ? (byMe ? 'steal' : toMe ? 'stolen' : null)
        : e.type === 'trample' ? (byMe || toMe ? 'trample' : null)
        : e.type === 'shove' ? (byMe ? 'shove' : toMe ? 'shoved' : null)
        : null;
      if (sfx) music.play(sfx);
    }
    if (me.sense && me.sense !== lastSense) music.play('sense');
    lastSense = me.sense;
    const g = sim.game;
    music.mood = !g ? 'calm' : g.owner === me.id && g.timeLeft < 15 ? 'urgent' : 'hunt';
    $('sound').textContent = music.muted ? 'Music off (M)' : 'Music on (M)';
  };

  // Exposed for debugging in the browser console.
  (window as unknown as { game: unknown }).game = { sim, ai, me, view, music };

  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused) {
      acc += dt;
      while (acc >= STEP) {
        me.input = input.read(STEP);
        ai.update(STEP);
        sim.step(STEP);
        acc -= STEP;
      }
    }
    view.update(dt, now / 1000);
    hud.update(dt);
    sounds();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
