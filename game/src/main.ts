import './style.css';
import { Hud } from './hud';
import { HumanInput } from './input';
import { WorldView } from './render/view';
import { AIDirector } from './sim/ai';
import { RIVALS, TEAMMATES, populate } from './sim/roster';
import { Sim } from './sim/sim';
import { MAX_RANK, SKILL_BUDGET, SKILL_INFO, Skills, skillTotal } from './sim/skills';
import { buildWorld } from './sim/world';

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

$('roster-help').innerHTML =
  '<b>Teammates</b> join your hunts: ' +
  TEAMMATES.map((t) => `${t.name}, ${t.blurb}`).join('; ') +
  '.<br><b>Rivals</b> play their own hunts and may spoil yours: ' +
  RIVALS.map((r) => `${r.name}, ${r.blurb}`).join('; ') +
  '.';

$('start').addEventListener('click', () => {
  const name = ($<HTMLInputElement>('name').value || 'Remy').trim().slice(0, 16);
  start({
    humanName: name,
    humanSkills: { ...build },
    teammates: Number($<HTMLSelectElement>('teammates').value),
    rivals: Number($<HTMLSelectElement>('rivals').value),
  });
});

// ---- the game --------------------------------------------------------------

function start(opts: Parameters<typeof populate>[2]) {
  $('menu').style.display = 'none';
  const sim = new Sim(buildWorld(), (Math.random() * 1e9) | 0);
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const me = populate(sim, ai, opts);
  const view = new WorldView($('app'), sim, me);
  const input = new HumanInput(view);
  input.enabled = true;
  const hud = new Hud(sim, me, view);

  let paused = false;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') $('help').classList.toggle('open');
    if (e.code === 'KeyP') paused = !paused;
  });

  // Exposed for debugging in the browser console.
  (window as unknown as { game: unknown }).game = { sim, ai, me, view };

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
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
