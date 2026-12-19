import './style.css';
import * as THREE from 'three';
import { Music, Sfx } from './audio';
import { Hud } from './hud';
import { Manual } from './manual';
import { versionLine } from './version';
import { ShopPanel } from './shop';
import { ShackPanel } from './shack';
import { shotStats, weaponClass } from './sim/weapons';
import { FREE_TRACK, ownsTrack, radioStations, track } from './sim/tracks';
import { loadWardrobe, saveWardrobe } from './wardrobe';
import { addFriend, loadFriends, myFriendCode, myTag, removeFriend } from './friends';
import { HumanInput } from './input';
import { Guest, Host, InputPump, MAX_GUESTS, clientId, joinCode, privatePeerId, publicSize } from './net';
import { frameTick, localStats } from './quality';
import { PublicSession } from './session';
import { PLAYTESTS, startPlaytest } from './playtest';
import { WorldView, escapeHtml } from './render/view';
import { AIDirector } from './sim/ai';
import { AI_PLAYERS, populate, worldOptionsFor } from './sim/roster';
import { Rng } from './sim/math';
import {
  ARROW_DEFAULT_RANGE,
  ARROW_MAX_RANGE,
  ARROW_SPEED,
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

// Public (everyone together) or private (alone, or with invited friends).
let mode: 'public' | 'private' = 'public';
try {
  if (localStorage.getItem('wop-mode') === 'private') mode = 'private';
} catch {
  // No storage: public by default.
}

const renderRoster = () => {
  const n = Number($<HTMLSelectElement>('bots').value);
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name=mode]')) r.checked = r.value === mode;
  $('bots-row').style.display = mode === 'public' || code ? 'none' : '';
  if (code) return;
  $('start').textContent = mode === 'public' ? 'Join the public game' : 'Play';
  $('roster-help').innerHTML = mode === 'public'
    ? `Play with everyone who picks <b>Public game</b>: up to ${publicSize()} players, with AI players in the places nobody takes. When it is full you go to the next public game.`
    : !n
    ? 'Just you in the landscape.'
    : n <= AI_PLAYERS.length
      ? 'Everyone plays for themselves. ' + AI_PLAYERS.slice(0, n).map((r) => `<b>${r.name}</b>: ${r.blurb}`).join('; ') + '.'
      : `Everyone plays for themselves: ${n} AI builders, fighters and guardians. Big crowds get more shops, and revival totems with more charges.`;
};
$('bots').addEventListener('change', renderRoster);
$('mode-row').addEventListener('change', (e) => {
  mode = (e.target as HTMLInputElement).value === 'private' ? 'private' : 'public';
  try {
    localStorage.setItem('wop-mode', mode);
  } catch {
    // Not remembered, fine.
  }
  renderRoster();
});

const music = new Music();
const volume = $<HTMLInputElement>('volume');
volume.value = String(Math.round(music.volume * 100));
volume.addEventListener('input', () => music.setVolume(Number(volume.value) / 100));

// Joining a friend's game through an invite link (?join=code).
const code = joinCode();
if (code) {
  $('menu-title').textContent = "Join a friend's flower hunt";
  $('mode-row').style.display = 'none';
  $('roster-help').textContent = 'The host runs the game and its AI players. Pick a name and your skills, then join.';
  $('start').textContent = 'Join game';
  $<HTMLInputElement>('name').value = '';
  $<HTMLInputElement>('name').placeholder = 'Your name';
}
renderRoster();

// ---- friends ---------------------------------------------------------------

function renderFriends() {
  const code = myFriendCode();
  $<HTMLInputElement>('my-code').value = code;
  const list = loadFriends();
  $('friend-list').innerHTML = list.length
    ? list
        .map(
          (f) =>
            `<li><b>${escapeHtml(f.name)}</b> <small>${escapeHtml(f.code.slice(0, 8))}…</small><button type="button" data-remove="${escapeHtml(f.code)}">Remove</button></li>`,
        )
        .join('')
    : '<li class="small">No friends yet. Give your code to a friend, and add theirs below.</li>';
}

$('copy-code').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(myFriendCode());
    $('copy-code').textContent = 'Copied';
    setTimeout(() => ($('copy-code').textContent = 'Copy'), 1500);
  } catch {
    $<HTMLInputElement>('my-code').select();
  }
});
$('friend-add').addEventListener('submit', (e) => {
  e.preventDefault();
  const codeIn = $<HTMLInputElement>('friend-code');
  const nameIn = $<HTMLInputElement>('friend-name');
  const why = addFriend(codeIn.value, nameIn.value);
  $('friend-error').textContent = why ?? '';
  if (!why) {
    codeIn.value = '';
    nameIn.value = '';
  }
  renderFriends();
});
$('friend-list').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-remove]');
  if (!b) return;
  removeFriend(b.dataset.remove!);
  renderFriends();
});
renderFriends();

const manual = new Manual();
$('manual-btn').addEventListener('click', () => manual.open());
$('version').innerHTML = `${versionLine()} · <a href="#" id="whats-new">What's new</a>`;
$('whats-new').addEventListener('click', (e) => {
  e.preventDefault();
  manual.open('version');
});

$('start').addEventListener('click', async () => {
  const name = ($<HTMLInputElement>('name').value.trim() || (code ? 'Guest' : 'Remy')).slice(0, 16);
  music.start(); // inside the click, so browsers allow audio
  const btn = $<HTMLButtonElement>('start');
  if (!code && mode === 'private') {
    startLocal({ humanName: name, humanSkills: { ...build }, bots: Number($<HTMLSelectElement>('bots').value), wardrobe: loadWardrobe(), humanTag: myTag() });
    return;
  }
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Connecting…';
  $('menu-error').textContent = '';
  if (!code) {
    try {
      const session = await PublicSession.join({ name, skills: { ...build }, wardrobe: loadWardrobe(), tag: myTag() }, (text) => (btn.textContent = text));
      startPublic(session);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = label;
      $('menu-error').textContent = `${(err as Error).message} You can still play a private game.`;
    }
    return;
  }
  const guest = new Guest();
  try {
    const w = await guest.join(privatePeerId(code), { name, skills: { ...build }, wardrobe: loadWardrobe(), client: clientId(), tag: myTag() });
    startGuest(guest, w.worldSeed, w.id);
  } catch (err) {
    guest.leave();
    btn.disabled = false;
    btn.textContent = 'Join game';
    $('menu-error').textContent = (err as Error).message;
  }
});

// Playtests: tucked away under the version line.
$('playtest-list').innerHTML = PLAYTESTS.map(
  (t) => `<button type="button" data-test="${t.id}"><b>${escapeHtml(t.label)}</b><br><small>${escapeHtml(t.help)}</small></button>`,
).join('');
$('playtest-list').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-test]');
  if (!b) return;
  const name = ($<HTMLInputElement>('name').value.trim() || 'Remy').slice(0, 16);
  music.start();
  const sim = new Sim(new World((Math.random() * 1e9) | 0), (Math.random() * 1e9) | 0, worldOptionsFor(0));
  const test = startPlaytest(b.dataset.test!, sim, { humanName: name, humanSkills: { ...build }, humanTag: myTag() });
  const me = test.me;
  run(sim, me, (input, step) => {
    me.input = withAim(sim, me, input.view, input.read(step));
    test.step(step);
    sim.step(step);
  }, { playtest: b.dataset.test });
});

// ---- the game --------------------------------------------------------------

/** Single player, and the host of a multiplayer game. */
function startLocal(opts: Parameters<typeof populate>[2]) {
  const sim = new Sim(new World((Math.random() * 1e9) | 0), (Math.random() * 1e9) | 0, worldOptionsFor(opts.bots));
  const ai = new AIDirector(sim, (Math.random() * 1e9) | 0);
  const me = populate(sim, ai, opts);
  const host = new Host(sim, {
    clientId: clientId(),
    selfId: me.id,
    maxHumans: MAX_GUESTS + 1,
    spawnNear: () => sim.world.findLand(new Rng((Math.random() * 1e9) | 0), me.pos, 2, 6),
  });
  window.addEventListener('pagehide', () => host.stop());
  setupInvite(host);
  run(sim, me, (input, step) => {
    me.input = withAim(sim, me, input.view, input.read(step));
    ai.update(step);
    sim.step(step);
  }, { ai, host });
}

/** A guest draws the host's game and sends its input. */
function startGuest(guest: Guest, worldSeed: number, id: number) {
  const sim = new Sim(new World(worldSeed));
  guest.attach(sim);
  window.addEventListener('pagehide', () => guest.leave());
  // Wait for the first snapshot so our own player exists.
  const wait = () => {
    const me = sim.player(id);
    if (!me) {
      requestAnimationFrame(wait);
      return;
    }
    $('invite').style.display = 'none';
    guest.onLost = (lost) => {
      const why = lost.why === 'silent' ? 'The host stopped answering.' : 'The host left the game.';
      $('result').innerHTML = `<h2>Disconnected</h2><p>${escapeHtml(why)}</p><p class="hint">Reload the page to play on your own.</p>`;
      $('result').style.display = 'block';
    };
    const pump = new InputPump((i) => guest.sendInput(i));
    run(sim, me, (input, step) => {
      const i = withAim(sim, me, input.view, input.read(step));
      pump.push(i, step);
      guest.smooth(sim, step, i);
    }, { guest });
  };
  wait();
}

/** A public game: this browser hosts it or is a guest, and that can change while playing. */
function startPublic(session: PublicSession) {
  const { sim, me } = session;
  window.addEventListener('pagehide', () => session.leave());
  $('invite-btn').style.display = 'none';
  $('invite').style.display = 'block';
  const render = () => ($('invite-status').textContent = session.status());
  session.onChange = render;
  setInterval(render, 1000);
  render();
  session.onFailed = (why) => {
    $('result').innerHTML = `<h2>Disconnected</h2><p>${escapeHtml(why)}</p><p class="hint">Reload the page to join a public game again.</p>`;
    $('result').style.display = 'block';
  };
  run(sim, me, (input, step) => session.tick(withAim(sim, me, input.view, input.read(step)), step), {
    session,
  });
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
  const shop = new ShopPanel(sim, me, input, music);
  const shack = new ShackPanel(sim, me, input);
  // The radio plays only songs you own: a remembered station you no longer own falls back to the free one.
  if (!ownsTrack(me.owned, music.track)) music.setTrack(FREE_TRACK);
  let songsOwned = me.owned.filter((id) => track(id)).length;
  const hud = new Hud(sim, me, view, () => shop.isOpen || shack.isOpen);
  hud.onSeek = (kind) => input.queueSeek(kind);
  hud.onSenseFriends = (tags) => input.queueFriendSense(tags);
  hud.onRitual = (kind, friends) => input.queueRitual(kind, friends);
  hud.onFound = (t) => {
    music.play('found');
    view.celebrateTotem(t);
  };

  let paused = false;
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    // Pausing a shared game would freeze everyone, so only single player can pause.
    if (e.code === 'KeyP' && !debug.guest && !debug.session && !(debug.host as Host | undefined)?.guestCount) paused = !paused;
    if (e.code === 'KeyM') music.setMuted(!music.muted);
    // N: the next song on the radio (Shift+N: the one before).
    if (e.code === 'KeyN' && !e.repeat) {
      const stations = radioStations(me.owned);
      const at = stations.findIndex((t) => t.id === music.track);
      const next = stations[(at + (e.shiftKey ? -1 : 1) + stations.length) % stations.length];
      music.setTrack(next.id);
      if (music.muted) music.setMuted(false);
    }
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
  let devilWasNear = false;
  let lastSeekUntil = -1;
  let soundHtml = '';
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
        : e.type === 'swing' ? (byMe || close(e.at, 25) ? (e.weapon === 'spear' ? 'spear' : e.weapon === 'axe' ? 'axe' : 'swing') : null)
        : e.type === 'shoot' ? (byMe || close(e.at, 30) ? (e.weapon === 'longbow' ? 'longbow' : e.weapon === 'crossbow' ? 'crossbow' : 'shoot') : null)
        : e.type === 'kill' ? (mine || close(e.at, 30) ? (!e.weapon ? 'kill' : weaponClass(e.weapon) === 'bow' ? 'pierce' : 'cut') : null)
        : e.type === 'block' ? (mine || close(e.at, 25) ? (!e.weapon ? 'block' : weaponClass(e.weapon) === 'bow' ? 'thock' : 'clang') : null)
        : e.type === 'raise' ? (byMe || close(e.at, 15) ? 'raise' : null)
        : e.type === 'stick' ? (close(e.at, 20) ? 'stick' : null)
        : e.type === 'disarm' ? (byMe && e.kind === 'good' ? 'celebrate' : mine || close(e.at, 30) ? 'disarm' : null)
        : e.type === 'arm' || e.type === 'grab' ? (byMe ? 'arm' : null)
        : e.type === 'revenge' ? (byMe ? 'quest' : mine ? 'gasp' : null)
        : e.type === 'draw' ? (byMe || close(e.at, 20) ? (e.weapon === 'longbow' ? 'drawLong' : e.weapon === 'crossbow' ? 'crank' : 'draw') : null)
        : e.type === 'revive' ? (byMe ? 'revive' : null)
        : e.type === 'serve' ? (byMe || close(e.at, 30) ? 'bounce' : null)
        : e.type === 'pass' ? (mine ? 'catch' : close(e.at, 30) ? 'bounce' : null)
        : e.type === 'drop' ? (mine || close(e.at, 30) ? 'drop' : null)
        : e.type === 'buy' ? (byMe ? 'celebrate' : null)
        : e.type === 'duel' ? (mine ? 'quest' : null)
        : e.type === 'duelEnd' ? (byMe && e.kind === 'good' ? 'celebrate' : mine ? 'end' : null)
        : e.type === 'sling' ? (byMe || close(e.at, 20) ? 'sling' : null)
        : e.type === 'pigeon' ? (byMe ? 'pigeonHit' : close(e.at, 30) ? 'thud' : null)
        : e.type === 'flush' ? (close(e.at, 30) ? 'flap' : null)
        : null;
      if (sfx) music.play(sfx);
    }
    // A devil comes close: a gasp, once, with the warning line.
    const devilNear = !!sim.devilNear(me);
    if (devilNear && !devilWasNear) music.play('gasp');
    devilWasNear = devilNear;
    if (me.sense && me.sense.until !== lastSenseUntil) music.play('sense');
    lastSenseUntil = me.sense ? me.sense.until : -1;
    if (me.seek && me.seek.until !== lastSeekUntil) music.play('seek');
    lastSeekUntil = me.seek ? me.seek.until : -1;
    const g = sim.huntOf(me)?.game ?? sim.rangeOf(me)?.game;
    const rally = sim.fieldOf(me)?.balls.length;
    const until = Math.min(me.quest?.until ?? Infinity, me.duel?.until ?? Infinity);
    music.mood = until < Infinity
      ? until - sim.time < 10 ? 'urgent' : 'hunt'
      : g ? (g.timeLeft < 15 ? 'urgent' : 'hunt')
      : rally ? 'hunt'
      : 'calm';
    // A song you just bought goes straight on the radio.
    const songs = me.owned.filter((id) => track(id));
    if (songs.length > songsOwned) music.setTrack(songs[songs.length - 1]);
    songsOwned = songs.length;
    const sound = `📻 <span class="station">${track(music.track)?.name ?? ''}</span> (N) · ${music.muted ? 'Music off (M)' : 'Music on (M)'}`;
    if (sound !== soundHtml) $('sound').innerHTML = soundHtml = sound;
  };

  // Exposed for debugging in the browser console.
  (window as unknown as { game: unknown }).game = { sim, me, view, music, stats: localStats, ...debug };

  const STEP = 1 / 60;
  let acc = 0;
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    frameTick(dt);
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
    shack.update();
    saveWardrobe(me);
    sounds();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** How close (in radians) a pigeon must be to your line of aim for the shot to go to its height. */
const PIGEON_AIM_HELP = 0.12;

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
  if (weaponClass(me.item) !== 'bow' || i.aim === undefined || !view) return i;
  const { from, dir } = view.aimRay();
  const shot = me.item === 'catapult' ? { draw: CATAPULT_DRAW, speed: ARROW_SPEED, maxRange: ARROW_MAX_RANGE } : shotStats(me.item);
  // When the shot leaves: the end of the draw, or a full draw from now.
  const release = me.action ? me.action.end : sim.time + shot.draw;
  let pigeon: { d: number; y: number } | null = null;
  let bestOff = PIGEON_AIM_HELP;
  for (const pg of sim.pigeons) {
    if ((pg.state !== 'perched' && pg.state !== 'flying') || !sim.canSeePigeon(me, pg)) continue;
    let at = pigeonAt(pg, release);
    at = pigeonAt(pg, release + dist(me.pos, at.pos) / shot.speed);
    // The short way, also across the edge of the wrap-around map.
    const to = new THREE.Vector3(wrapDelta(at.pos.x - from.x), at.y - from.y, wrapDelta(at.pos.z - from.z));
    const d = Math.hypot(to.x, to.z);
    if (d > shot.maxRange) continue;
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
    if (q === me || q.ghost || !sim.canSeePlayer(me, q)) continue;
    const d = dist(me.pos, q.pos);
    if (d > shot.maxRange) continue;
    const off = Math.abs(angleDiff(heading(sub(q.pos, me.pos)), i.aim));
    if (off < bestPlayerOff) {
      bestPlayerOff = off;
      best = d;
    }
  }
  return { ...i, aimDist: best };
}
