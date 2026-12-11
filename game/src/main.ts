import './style.css';
import * as THREE from 'three';
import { Music, Sfx } from './audio';
import { Hud } from './hud';
import { ShopPanel } from './shop';
import { loadWardrobe, saveWardrobe } from './wardrobe';
import { HumanInput } from './input';
import { Guest, Host, joinCode } from './net';
import { WorldView, escapeHtml } from './render/view';
import { AIDirector } from './sim/ai';
import { AI_PLAYERS, populate, worldOptionsFor } from './sim/roster';
import { Rng } from './sim/math';
import {
  ARROW_DEFAULT_RANGE,
  ARROW_MAX_RANGE,
  ARROW_SPEED,
  BOW_DRAW,
  CATAPULT_DRAW,
  Player,
  PlayerInput,
  Sim,
  pigeonAt,
} from './sim/sim';
import { angleDiff, dist, heading, sub, wrapDelta } from './sim/math';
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
  $('roster-help').innerHTML = !n
    ? 'Just you in the landscape.'
    : n <= AI_PLAYERS.length
      ? 'Everyone plays for themselves. ' + AI_PLAYERS.slice(0, n).map((r) => `<b>${r.name}</b>: ${r.blurb}`).join('; ') + '.'
      : `Everyone plays for themselves: ${n} AI builders, fighters and guardians. Big crowds get more hunt spots and totems.`;
};
$('bots').addEventListener('change', renderRoster);
renderRoster();

const music = new Music();
const volume = $<HTMLInputElement>('volume');
volume.value = String(Math.round(music.volume * 100));
volume.addEventListener('input', () => music.setVolume(Number(volume.value) / 100));

// Joining a friend's game through an invite link (?join=code).
const code = joinCode();
if (code) {
  $('menu-title').textContent = "Join a friend's flower hunt";
  $('bots-row').style.display = 'none';
  $('roster-help').textContent = 'The host runs the game and its AI players. Pick a name and your skills, then join.';
  $('start').textContent = 'Join game';
  $<HTMLInputElement>('name').value = '';
  $<HTMLInputElement>('name').placeholder = 'Your name';
}

$('start').addEventListener('click', async () => {
  const name = ($<HTMLInputElement>('name').value.trim() || (code ? 'Guest' : 'Remy')).slice(0, 16);
  music.start(); // inside the click, so browsers allow audio
  if (!code) {
    startLocal({ humanName: name, humanSkills: { ...build }, bots: Number($<HTMLSelectElement>('bots').value), wardrobe: loadWardrobe() });
    return;
  }
  const btn = $<HTMLButtonElement>('start');
  btn.disabled = true;
  btn.textContent = 'Connecting…';
  $('menu-error').textContent = '';
  const guest = new Guest();
  try {
    const { worldSeed, id } = await guest.join(code, name, { ...build }, loadWardrobe());
    startGuest(guest, worldSeed, id);
  } catch (err) {
    guest.leave();
    btn.disabled = false;
    btn.textContent = 'Join game';
    $('menu-error').textContent = (err as Error).message;
  }
});

// ---- the game --------------------------------------------------------------

/** Single player, and the host of a multiplayer game. */
function startLocal(opts: Parameters<typeof populate>[2]) {
  const sim = new Sim(new World((Math.random() * 1e9) | 0), (Math.random() * 1e9) | 0, worldOptionsFor(opts.bots));
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const me = populate(sim, ai, opts);
  const host = new Host(sim, () => sim.world.findLand(new Rng((Math.random() * 1e9) | 0), me.pos, 2, 6));
  setupInvite(host);
  run(sim, me, (input, step) => {
    me.input = withKeepUpFacing(sim, me, withAim(sim, me, input.view, input.read(step)));
    ai.update(step);
    sim.step(step);
  }, { ai, host });
}

/** A guest draws the host's game and sends its input. */
function startGuest(guest: Guest, worldSeed: number, id: number) {
  const sim = new Sim(new World(worldSeed));
  guest.sim = sim;
  // Wait for the first snapshot so our own player exists.
  const wait = () => {
    const me = sim.player(id);
    if (!me) {
      requestAnimationFrame(wait);
      return;
    }
    $('invite').style.display = 'none';
    guest.onLost = (why) => {
      $('result').innerHTML = `<h2>Disconnected</h2><p>${escapeHtml(why)}</p><p class="hint">Reload the page to play on your own.</p>`;
      $('result').style.display = 'block';
    };
    let sendTimer = 0;
    let pending: PlayerInput | null = null;
    run(sim, me, (input, step) => {
      const i = withKeepUpFacing(sim, me, withAim(sim, me, input.view, input.read(step)));
      // Keep one-shot actions until they are sent.
      pending = pending
        ? {
            ...i,
            sense: pending.sense || i.sense,
            use: pending.use || i.use,
            jump: pending.jump || i.jump,
            buy: i.buy ?? pending.buy,
            wear: i.wear ?? pending.wear,
          }
        : i;
      sendTimer -= step;
      if (sendTimer <= 0) {
        guest.sendInput(pending);
        pending = null;
        sendTimer = 1 / 30;
      }
      guest.smooth(sim, step);
    }, { guest });
  };
  wait();
}

function setupInvite(host: Host) {
  const panel = $('invite');
  const btn = $<HTMLButtonElement>('invite-btn');
  const out = $('invite-out');
  const render = (link?: string) => {
    if (link) {
      out.innerHTML = `<input id="invite-link" readonly value="${escapeHtml(link)}"><button id="invite-copy">Copy</button>`;
      $('invite-copy').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(link);
          $('invite-copy').textContent = 'Copied';
        } catch {
          $<HTMLInputElement>('invite-link').select();
        }
      });
    }
    $('invite-status').textContent =
      host.status === 'open'
        ? `${host.guestCount} friend${host.guestCount === 1 ? '' : 's'} connected`
        : host.status.startsWith('error')
          ? `Could not start hosting (${host.status.slice(7)}). Multiplayer needs WebRTC and the PeerJS signaling server, which some previews and networks block. Try the game from its own web page.`
          : '';
  };
  host.onChange = () => render();
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Starting…';
    try {
      const link = await host.start();
      btn.style.display = 'none';
      render(link);
    } catch {
      btn.disabled = false;
      btn.textContent = 'Invite friends';
      render();
    }
  });
  panel.style.display = 'block';
}

function run(
  sim: Sim,
  me: Player,
  tick: (input: HumanInput, step: number) => void,
  debug: Record<string, unknown>,
) {
  $('menu').style.display = 'none';
  const view = new WorldView($('app'), sim, me);
  const firstHunt = sim.nearestHunt(me.pos)!.arena.center;
  view.cameraYaw = heading(sub(firstHunt, me.pos));
  const input = new HumanInput(view);
  input.enabled = true;
  const shop = new ShopPanel(sim, me, input);
  const hud = new Hud(sim, me, view, () => shop.isOpen);

  let paused = false;
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'KeyH') $('help').classList.toggle('open');
    // Pausing a shared game would freeze everyone, so only single player can pause.
    if (e.code === 'KeyP' && !debug.guest && !(debug.host as Host | undefined)?.guestCount) paused = !paused;
    if (e.code === 'KeyM') music.setMuted(!music.muted);
  });

  // Sound effects for what happens to or by the player, and the music's mood.
  let heardSeq = 0;
  const near = (id: number, r = 12) => {
    const p = sim.player(id);
    return !!p && dist(p.pos, me.pos) < r;
  };
  const close = (at: { x: number; z: number } | undefined, r: number) =>
    !!at && dist(at, me.pos) < r;
  let lastSenseUntil = -1;
  const sounds = () => {
    for (const e of sim.events) {
      if (e.seq <= heardSeq) continue;
      heardSeq = e.seq;
      const [actor] = e.involves;
      const byMe = actor === me.id;
      const mine = e.involves.includes(me.id);
      const sfx: Sfx | null =
        e.type === 'claim' ? (byMe || close(e.at, 60) ? 'claim' : null)
        : e.type === 'end' ? (close(e.at, 40) || mine ? 'end' : null)
        : e.type === 'pick' ? (byMe ? 'pick' : null)
        : e.type === 'trample' ? (byMe || near(actor) ? 'trample' : null)
        : e.type === 'quest' ? (byMe ? 'quest' : close(e.at, 40) ? 'questFar' : null)
        : e.type === 'swing' ? (byMe || close(e.at, 25) ? 'swing' : null)
        : e.type === 'shoot' ? (byMe || close(e.at, 30) ? 'shoot' : null)
        : e.type === 'block' ? (mine || close(e.at, 25) ? 'block' : null)
        : e.type === 'kill' ? (mine || close(e.at, 30) ? 'kill' : null)
        : e.type === 'disarm' ? (byMe ? 'celebrate' : mine || close(e.at, 30) ? 'disarm' : null)
        : e.type === 'draw' ? (byMe || close(e.at, 20) ? 'draw' : null)
        : e.type === 'revive' ? (byMe ? 'revive' : null)
        : e.type === 'serve' ? (byMe || close(e.at, 30) ? 'bounce' : null)
        : e.type === 'pass' ? (mine ? 'catch' : close(e.at, 30) ? 'bounce' : null)
        : e.type === 'drop' ? (mine || close(e.at, 30) ? 'drop' : null)
        : e.type === 'buy' ? (byMe ? 'celebrate' : null)
        : e.type === 'sling' ? (byMe || close(e.at, 20) ? 'sling' : null)
        : e.type === 'pigeon' ? (byMe ? 'pigeonHit' : close(e.at, 30) ? 'thud' : null)
        : e.type === 'flush' ? (close(e.at, 30) ? 'flap' : null)
        : null;
      if (sfx) music.play(sfx);
    }
    if (me.sense && me.sense.until !== lastSenseUntil) music.play('sense');
    lastSenseUntil = me.sense ? me.sense.until : -1;
    const g = sim.huntOf(me)?.game ?? sim.rangeOf(me)?.game;
    const rally = sim.fieldOf(me)?.balls.length;
    music.mood = me.quest
      ? me.quest.until - sim.time < 10 ? 'urgent' : 'hunt'
      : g ? (g.timeLeft < 15 ? 'urgent' : 'hunt')
      : rally ? 'hunt'
      : 'calm';
    $('sound').textContent = music.muted ? 'Music off (M)' : 'Music on (M)';
  };

  // Exposed for debugging in the browser console.
  (window as unknown as { game: unknown }).game = { sim, me, view, music, ...debug };

  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused) {
      acc += dt;
      while (acc >= STEP) {
        tick(input, STEP);
        acc -= STEP;
      }
    }
    view.update(dt, now / 1000);
    hud.update(dt);
    shop.update();
    saveWardrobe(me);
    sounds();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** How close (in radians) a pigeon must be to your line of aim for the shot to go to its height. */
const PIGEON_AIM_HELP = 0.12;

/**
 * Keep-up: a touched ball flies where you face. On a keep-up field your character
 * turns to where the camera looks, so the mouse aims the next pass.
 */
function withKeepUpFacing(sim: Sim, me: Player, i: PlayerInput): PlayerInput {
  if (me.item || i.aim === undefined || !sim.fieldOf(me)) return i;
  return { ...i, face: i.aim };
}

/**
 * Bow and catapult aiming. You choose the direction with the camera: its heading,
 * and how far it is tilted up (look up past level to aim up into the trees).
 * - A pigeon close to your line of aim: the shot arcs to be at its height when it
 *   gets there (where a flying one will be by then). The heading is still yours.
 * - Otherwise, looking up: the shot follows your line of aim.
 * - Otherwise: the shot is lobbed to come down at the distance of whoever is closest
 *   to your line of aim, at chest height.
 */
function withAim(sim: Sim, me: Player, view: WorldView | null, i: PlayerInput): PlayerInput {
  if ((me.item !== 'bow' && me.item !== 'catapult') || i.aim === undefined || !view) return i;
  const { from, dir } = view.aimRay();
  // When the shot leaves: the end of the draw, or a full draw from now.
  const release = me.action ? me.action.end : sim.time + (me.item === 'catapult' ? CATAPULT_DRAW : BOW_DRAW);
  let pigeon: { d: number; y: number } | null = null;
  let bestOff = PIGEON_AIM_HELP;
  for (const pg of sim.pigeons) {
    if ((pg.state !== 'perched' && pg.state !== 'flying') || !sim.canSeePigeon(me, pg)) continue;
    let at = pigeonAt(pg, release);
    at = pigeonAt(pg, release + dist(me.pos, at.pos) / ARROW_SPEED);
    // The short way, also across the edge of the wrap-around map.
    const to = new THREE.Vector3(wrapDelta(at.pos.x - from.x), at.y - from.y, wrapDelta(at.pos.z - from.z));
    const d = Math.hypot(to.x, to.z);
    if (d > ARROW_MAX_RANGE) continue;
    const off = to.angleTo(dir);
    if (off < bestOff) {
      bestOff = off;
      pigeon = { d, y: at.y };
    }
  }
  if (pigeon) return { ...i, aimDist: pigeon.d, aimY: pigeon.y };
  const el = Math.asin(dir.y);
  if (el > 0.12) {
    // Looking up at nothing in particular: along the line of aim.
    const d = Math.min(ARROW_DEFAULT_RANGE, 30 / Math.max(0.2, Math.tan(el)));
    return { ...i, aimDist: d, aimY: from.y + Math.tan(el) * d };
  }
  let best = ARROW_DEFAULT_RANGE;
  let bestPlayerOff = 0.3;
  for (const q of sim.players) {
    if (q === me || q.ghost) continue;
    const d = dist(me.pos, q.pos);
    if (d > ARROW_MAX_RANGE) continue;
    const off = Math.abs(angleDiff(heading(sub(q.pos, me.pos)), i.aim));
    if (off < bestPlayerOff) {
      bestPlayerOff = off;
      best = d;
    }
  }
  return { ...i, aimDist: best };
}
