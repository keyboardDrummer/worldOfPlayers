import { Rng, Vec2, add, angleDiff, dist, heading, len, norm, scale, sub, v } from './math';
import {
  ARROW_SPEED,
  BASH_RANGE,
  BLOCK_TIME,
  CLAIM_RANGE,
  HuntSpot,
  PICK_RANGE,
  PLAYER_RADIUS,
  Player,
  PlayerInput,
  SWORD_ARC,
  SWORD_RANGE,
  Sim,
  TOTEM_RANGE,
  Totem,
  emptyInput,
} from './sim';
import { NavGrid } from './nav';
import { sightRange } from './skills';

/**
 * AI players.
 *
 * Bots play by the same rules as the human: they only know about flowers they
 * can see (Sight) or sense (Sixth sense), they move with the same speeds and
 * stamina, and they act only through the same PlayerInput a keyboard produces.
 * Their reactions with a shield are not perfect: each attack gets one roll.
 */
export interface Personality {
  /** Starts hunts of its own when a spot is free. */
  startsHunts: boolean;
  /** 0..1: how likely it is to join a hunt someone else started. */
  joinChance: number;
  /** Sprints even close to flowers, so it tramples some. */
  careless?: boolean;
  /** 0..1: how keen it is on the devil's quest (weapons). */
  devil?: number;
  /** 0..1: how keen it is on the angel's quest (a shield). */
  angel?: number;
  /** 0..1: chance to raise the shield in time against an attack. */
  reflex?: number;
}

type Mode = 'claim' | 'wait' | 'hunt' | 'totem' | 'devil' | 'angel' | 'ghost';

const CELL = 6;
const THINK_INTERVAL = 0.2;
const QUEST_THINK_INTERVAL = 4;

export class BotBrain {
  mode: Mode = 'wait';
  /** Flowers this bot knows about: seen or sensed. */
  readonly known = new Map<number, Vec2>();
  targetFlower: number | null = null;
  waypoint: Vec2 | null = null;
  /** The hunt spot this bot is playing at or heading for. */
  spot: HuntSpot | null = null;
  /** The totem it is walking to, for a quest or to revive. */
  totemGoal: number | null = null;
  /** Who it is after during a quest. */
  targetPlayer: number | null = null;
  private visited = new Set<number>();
  private gameId = -1;
  private joins = new Map<number, boolean>();
  restUntil: number;
  private thinkTimer = 0;
  private questTimer: number;
  private stuckTimer = 0;
  private lastPos: Vec2;
  private detour: { pos: Vec2; until: number } | null = null;
  private loiter: Vec2 = v(0, 0);
  private loiterArena = -1;
  /** One reaction roll per incoming attack: swing (attacker id + start) or arrow id. */
  private reactions = new Map<string, boolean>();
  private strafe = 1;
  /** Current route from the path finder. */
  path: Vec2[] | null = null;
  private pathGoal: Vec2 = v(0, 0);
  private pathTime = -99;

  constructor(
    readonly sim: Sim,
    readonly player: Player,
    readonly personality: Personality,
    private readonly rng: Rng,
    private readonly nav: NavGrid,
  ) {
    this.lastPos = { ...player.pos };
    // Give the human a head start before any bot starts a hunt or takes a quest.
    this.restUntil = rng.range(12, 25);
    this.questTimer = rng.range(8, 20);
  }

  update(dt: number) {
    const p = this.player;
    const input = emptyInput();

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = THINK_INTERVAL;
      this.perceive();
      this.checkStuck();
    }
    this.questTimer -= dt;
    if (this.questTimer <= 0) {
      this.questTimer = QUEST_THINK_INTERVAL;
      this.considerQuest();
    }

    this.mode = this.chooseMode();
    switch (this.mode) {
      case 'ghost':
        this.revive(input);
        break;
      case 'totem':
        this.goToTotem(input);
        break;
      case 'devil':
        this.devil(input);
        break;
      case 'angel':
        this.angel(input);
        break;
      case 'claim': {
        const c = this.spot!.arena.center;
        this.moveTo(input, c, dist(p.pos, c) > 30 && p.stamina > 2);
        if (dist(p.pos, c) < CLAIM_RANGE - 0.4) input.interact = true;
        break;
      }
      case 'wait': {
        const a = this.spot!.arena;
        if (this.loiterArena !== a.id) {
          // Wait at the edge of the nearest hunt spot.
          this.loiterArena = a.id;
          this.loiter = this.sim.world.findLand(this.rng, a.center, a.radius + 3, a.radius + 9);
        }
        if (dist(p.pos, this.loiter) > 1.5) this.moveTo(input, this.loiter, false);
        break;
      }
      case 'hunt':
        this.hunt(input);
        break;
    }
    // Anyone with a shield raises it against attacks, whatever else they are doing.
    if (p.item === 'shield') this.defend(input);
    p.input = input;
  }

  private chooseMode(): Mode {
    const sim = this.sim;
    const p = this.player;
    if (p.ghost) return 'ghost';
    if (p.item === 'sword' || p.item === 'bow') return 'devil';
    if (p.item === 'shield') return 'angel';
    if (this.totemGoal !== null) {
      const t = this.totem(this.totemGoal);
      if (t && t.readyAt <= sim.time && !p.quest) return 'totem';
      this.totemGoal = null;
    }

    // Decide once per hunt whether to join it.
    for (const h of sim.hunts) {
      const g = h.game;
      if (!g || this.joins.has(g.id)) continue;
      const far = dist(p.pos, h.arena.center) > 100;
      this.joins.set(g.id, g.startedBy === p.id || this.rng.next() < this.personality.joinChance * (far ? 0.4 : 1));
    }
    if (!(this.spot?.game && this.joins.get(this.spot.game.id))) {
      this.spot = sim.nearestHunt(p.pos, (h) => !!h.game && !!this.joins.get(h.game.id)) ?? null;
    }
    if (this.spot?.game) {
      if (this.spot.game.id !== this.gameId) {
        this.gameId = this.spot.game.id;
        this.known.clear();
        this.visited.clear();
        this.targetFlower = null;
        this.waypoint = null;
      }
      return 'hunt';
    }
    if (this.personality.startsHunts && sim.time >= this.restUntil) {
      const free = sim.nearestHunt(p.pos, (h) => !h.game && sim.time >= h.freeAt);
      if (free) {
        this.spot = free;
        return 'claim';
      }
    }
    this.spot = sim.nearestHunt(p.pos) ?? sim.hunts[0];
    return 'wait';
  }

  /** Called by the director when a game ends. */
  onGameEnded(startedBy: number, endedAt: number) {
    if (!this.personality.startsHunts) return;
    // Bots that just started a hunt wait longer, so others (and the human) get to start one.
    const rest = startedBy === this.player.id ? this.rng.range(20, 35) : this.rng.range(5, 15);
    this.restUntil = Math.max(this.restUntil, endedAt + rest);
  }

  private totem(id: number): Totem | undefined {
    return this.sim.totems.find((t) => t.id === id);
  }

  // ---- quests, fighting and reviving ----------------------------------------

  /** Now and then, walk to a devil or angel totem nearby and take its quest. */
  private considerQuest() {
    const sim = this.sim;
    const p = this.player;
    if (p.ghost || p.quest || this.totemGoal !== null) return;
    // Busy in a flower hunt: much less likely to walk away from it.
    const busy = this.mode === 'hunt' && sim.isHunting(p) ? 0.12 : 1;
    for (const t of sim.totems) {
      if (t.kind === 'revive' || t.readyAt > sim.time) continue;
      const far = dist(p.pos, t.pos) > 140 ? 0.4 : 1;
      let keen = (t.kind === 'devil' ? this.personality.devil : this.personality.angel) ?? 0;
      // Angels are wanted while someone is out there with a weapon.
      if (t.kind === 'angel' && sim.players.some((q) => q.item === 'sword' || q.item === 'bow')) keen = Math.min(1, keen * 3);
      if (this.rng.next() < keen * 0.7 * busy * far) {
        this.totemGoal = t.id;
        return;
      }
    }
  }

  private goToTotem(input: PlayerInput) {
    const t = this.totem(this.totemGoal!)!;
    const d = dist(this.player.pos, t.pos);
    this.moveTo(input, t.pos, d > 15 && this.player.stamina > 2);
    if (d < TOTEM_RANGE - 0.3) {
      input.interact = true;
      this.totemGoal = null;
    }
  }

  private revive(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    // The nearest revival totem; if none is there right now, wait where one will be.
    let best: Totem | undefined;
    let bestD = Infinity;
    for (const t of sim.totems) {
      if (t.kind !== 'revive') continue;
      const d = dist(p.pos, t.pos) + (t.readyAt > sim.time ? 40 : 0);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (!best) return;
    const d = dist(p.pos, best.pos);
    if (d > TOTEM_RANGE - 0.5) this.moveTo(input, best.pos, false);
    else input.interact = true;
  }

  private pickVictim(): Player | undefined {
    const sim = this.sim;
    const p = this.player;
    const cur = this.targetPlayer !== null ? sim.player(this.targetPlayer) : undefined;
    let best: Player | undefined;
    let bestScore = Infinity;
    for (const q of sim.players) {
      if (q === p || q.ghost) continue;
      let score = dist(p.pos, q.pos);
      if (score > 80) continue;
      if (q.item === 'shield') score += 25; // a shield can disarm you: pick easier prey
      if (q === cur) score -= 6;
      if (sim.time < q.safeUntil) score += 30;
      if (score < bestScore) {
        bestScore = score;
        best = q;
      }
    }
    this.targetPlayer = best ? best.id : null;
    return best;
  }

  private devil(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    const q = this.pickVictim();
    if (!q) {
      // Nobody around: roam toward the nearest hunt spot, where players gather.
      const h = sim.nearestHunt(p.pos);
      if (h) this.moveTo(input, h.arena.center, false);
      return;
    }
    const d = dist(p.pos, q.pos);
    const toQ = heading(sub(q.pos, p.pos));
    const guarded = sim.isBlocking(q) && Math.abs(angleDiff(heading(sub(p.pos, q.pos)), q.facing)) < 1.3;
    if (p.item === 'sword') {
      if (guarded && d < 3) {
        // Wait out a raised shield instead of swinging into it.
        this.steer(input, add(p.pos, scale(norm(sub(p.pos, q.pos)), 2)), false);
        return;
      }
      if (d > SWORD_RANGE - 0.6) this.moveTo(input, q.pos, d > 4 && p.stamina > 0.5);
      if (d <= SWORD_RANGE - 0.3 && sim.time >= p.readyAt && !p.action && sim.time >= q.safeUntil) {
        input.use = true;
        input.aim = toQ;
      }
      if (p.action) input.aim = toQ;
      return;
    }
    // Bow: keep a good distance with a clear shot.
    const clear = this.nav.clearLine(p.pos, q.pos);
    if (d > 20 || !clear) this.moveTo(input, q.pos, d > 30 && p.stamina > 1);
    else if (d < 7) this.steer(input, add(p.pos, scale(norm(sub(p.pos, q.pos)), 3)), true);
    else {
      // Side-step while shooting.
      if (this.rng.next() < 0.01) this.strafe *= -1;
      const side = scale(v(Math.cos(toQ), -Math.sin(toQ)), this.strafe);
      input.move = scale(side, 0.6);
    }
    // Lead the target a little, with some aiming error.
    const lead = add(q.pos, scale(q.vel, d / ARROW_SPEED));
    const aim = heading(sub(lead, p.pos)) + this.rng.range(-0.05, 0.05);
    input.face = aim;
    if (p.action) input.aim = aim;
    if (clear && d < 32 && !guarded && sim.time >= p.readyAt && !p.action && sim.time >= q.safeUntil) {
      input.use = true;
      input.aim = aim;
    }
  }

  private angel(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    // Go after the nearest armed player and raise the shield into them.
    let best: Player | undefined;
    let bestD = 90;
    for (const q of sim.players) {
      if (q === p || q.ghost || (q.item !== 'sword' && q.item !== 'bow')) continue;
      const d = dist(p.pos, q.pos);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    if (!best) {
      // Nobody armed: keep watch at the nearest hunt spot.
      const h = sim.nearestHunt(p.pos);
      if (h && dist(p.pos, h.arena.center) > 8) this.moveTo(input, h.arena.center, false);
      return;
    }
    this.targetPlayer = best.id;
    const d = bestD;
    this.moveTo(input, best.pos, d > 6 && p.stamina > 1);
    input.face = heading(sub(best.pos, p.pos));
    if (d < BASH_RANGE + PLAYER_RADIUS - 0.1 && sim.time >= p.readyAt && !p.action) {
      input.use = true;
      input.aim = input.face;
    }
  }

  /** Raise the shield against a sword about to land or an arrow about to hit, if the reflexes allow. */
  private defend(input: PlayerInput) {
    const sim = this.sim;
    const p = this.player;
    if (p.action || sim.time < p.readyAt) return;
    const reflex = this.personality.reflex ?? 0.7;
    for (const q of sim.players) {
      const a = q.action;
      if (q === p || !a || a.kind !== 'swing') continue;
      if (dist(p.pos, q.pos) > SWORD_RANGE + 0.6) continue;
      if (Math.abs(angleDiff(heading(sub(p.pos, q.pos)), q.facing)) > SWORD_ARC + 0.2) continue;
      const key = `s${q.id}:${a.start}`;
      if (!this.reactions.has(key)) this.reactions.set(key, this.rng.next() < reflex);
      if (this.reactions.get(key) && a.end - sim.time < BLOCK_TIME * 0.7) {
        input.use = true;
        input.aim = heading(sub(q.pos, p.pos));
        return;
      }
    }
    for (const ar of sim.arrows) {
      if (ar.owner === p.id) continue;
      const rel = sub(p.pos, ar.pos);
      const along = rel.x * ar.dir.x + rel.z * ar.dir.z;
      if (along < 0 || along > 9) continue;
      const lateral = len(sub(rel, scale(ar.dir, along)));
      if (lateral > 0.9) continue;
      const key = `a${ar.id}`;
      if (!this.reactions.has(key)) this.reactions.set(key, this.rng.next() < reflex * 0.85);
      if (this.reactions.get(key) && along / ARROW_SPEED < BLOCK_TIME * 0.7) {
        input.use = true;
        input.aim = heading(scale(ar.dir, -1));
        return;
      }
    }
    if (this.reactions.size > 50) this.reactions.clear();
  }

  // ---- perception ----------------------------------------------------------

  private perceive() {
    const sim = this.sim;
    const p = this.player;
    if (this.mode !== 'hunt' || !this.spot?.game) {
      this.known.clear();
      return;
    }
    for (const f of sim.growingFlowers()) {
      if (sim.canSee(p, f)) this.known.set(f.id, { ...f.pos });
    }
    for (const id of [...this.known.keys()]) {
      const f = sim.flower(id);
      if (!f || f.state !== 'growing') this.known.delete(id);
    }
    // Mark explored cells: anything well within open-ground sight range.
    const r = sightRange(p.skills) * 0.6;
    for (const [key, c] of this.cells()) {
      if (dist(c, p.pos) <= r) this.visited.add(key);
    }
  }

  private cellsCache: { arena: number; cells: [number, Vec2][] } | null = null;
  /** The arena split into cells to explore. */
  private cells(): [number, Vec2][] {
    const a = (this.spot ?? this.sim.hunts[0]).arena;
    if (this.cellsCache && this.cellsCache.arena === a.id) return this.cellsCache.cells;
    const out: [number, Vec2][] = [];
    const n = Math.ceil((a.radius * 2) / CELL);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const c = v(a.center.x - a.radius + (i + 0.5) * CELL, a.center.z - a.radius + (j + 0.5) * CELL);
        if (dist(c, a.center) <= a.radius - 2 && !this.nav.isBlocked(c)) out.push([i * 1000 + j, c]);
      }
    }
    this.cellsCache = { arena: a.id, cells: out };
    return out;
  }

  // ---- playing -------------------------------------------------------------

  private hunt(input: PlayerInput) {
    const p = this.player;
    const target = this.chooseTarget();
    this.targetFlower = target ? target.id : null;
    if (target) {
      const d = dist(p.pos, target.pos);
      if (d > PICK_RANGE - 0.4) {
        // Sprint when far, but not close to flowers (sprinting over one tramples it).
        const sprintFrom = this.personality.careless ? 2.5 : 7;
        this.moveTo(input, target.pos, d > sprintFrom && p.stamina > 1 && !p.exhausted);
      }
      if (d <= PICK_RANGE - 0.1) input.interact = true;
      return;
    }
    if (p.senseCooldown === 0 && this.sim.isHunting(p)) input.sense = true;
    this.explore(input);
  }

  private chooseTarget(): { id: number; pos: Vec2 } | null {
    const sim = this.sim;
    const p = this.player;
    let best: { id: number; pos: Vec2 } | null = null;
    let bestScore = Infinity;
    for (const [id, pos] of this.known) {
      let score = dist(p.pos, pos);
      for (const o of sim.players) {
        if (o === p) continue;
        if (o.pickTarget === id) score += 30;
        else if (dist(o.pos, pos) < Math.min(3, score)) score += 8;
      }
      if (id === this.targetFlower) score -= 2; // a little commitment avoids dithering
      if (score < bestScore) {
        bestScore = score;
        best = { id, pos };
      }
    }
    return best;
  }

  private explore(input: PlayerInput) {
    const p = this.player;
    if (this.waypoint && (dist(p.pos, this.waypoint) < 2.5 || this.visitedAt(this.waypoint))) this.waypoint = null;
    if (!this.waypoint) {
      let cells = this.cells().filter(([k]) => !this.visited.has(k));
      if (cells.length === 0) {
        this.visited.clear();
        cells = this.cells();
      }
      let bestScore = Infinity;
      for (const [, c] of cells) {
        let score = dist(p.pos, c) + this.rng.range(0, 4);
        if (score < bestScore) {
          bestScore = score;
          this.waypoint = c;
        }
      }
    }
    if (this.waypoint) this.moveTo(input, this.waypoint, dist(p.pos, this.waypoint) > 12 && p.stamina > 2);
  }

  private visitedAt(pos: Vec2): boolean {
    for (const [k, c] of this.cells()) if (dist(c, pos) < 0.1) return this.visited.has(k);
    return false;
  }

  // ---- movement ------------------------------------------------------------

  /** Walk toward a goal: straight when the way is clear, otherwise along a planned path. */
  private moveTo(input: PlayerInput, goal: Vec2, sprint: boolean) {
    const p = this.player;
    if (this.detour && this.detour.until > this.sim.time) {
      this.steer(input, this.detour.pos, sprint);
      return;
    }
    const near = dist(p.pos, goal) < 8;
    if (near && this.nav.clearLine(p.pos, goal)) {
      this.path = null;
      this.steer(input, goal, sprint);
      return;
    }
    const t = this.sim.time;
    if (!this.path || dist(this.pathGoal, goal) > 2.5 || t - this.pathTime > 5) {
      this.path = this.nav.findPath(p.pos, goal) ?? [goal];
      this.pathGoal = { ...goal };
      this.pathTime = t;
    }
    const path = this.path;
    while (path.length > 1 && (dist(p.pos, path[0]) < 1.0 || this.nav.clearLine(p.pos, path[1]))) path.shift();
    this.steer(input, path[0], sprint);
  }

  private steer(input: PlayerInput, goal: Vec2, sprint: boolean) {
    const p = this.player;
    const to = sub(goal, p.pos);
    if (len(to) < 0.2) return;
    const dir = norm(to);
    let steer = dir;
    // Steer around tree trunks (and the marker) a few meters ahead.
    const obstacles = [
      ...this.sim.world.obstaclesNear(p.pos, 4).map((o) => ({ pos: o.pos, r: o.radius })),
      ...this.sim.hunts.filter((h) => dist(h.arena.center, p.pos) < 6).map((h) => ({ pos: h.arena.center, r: 0.6 })),
      ...this.sim.totems.filter((t) => dist(t.pos, p.pos) < 6 && t.id !== this.totemGoal).map((t) => ({ pos: t.pos, r: 0.55 })),
    ];
    for (const o of obstacles) {
      const rel = sub(o.pos, p.pos);
      const along = rel.x * dir.x + rel.z * dir.z;
      if (along < 0 || along > Math.min(3.5, len(to))) continue;
      const lateral = sub(rel, scale(dir, along));
      const perp = len(lateral);
      const clearance = o.r + PLAYER_RADIUS + 0.4;
      if (perp >= clearance) continue;
      const away = perp > 1e-3 ? scale(lateral, -1 / perp) : v(-dir.z, dir.x);
      steer = add(steer, scale(away, ((clearance - perp) / clearance) * 2));
    }
    input.move = norm(steer);
    input.sprint = sprint;
  }

  private checkStuck() {
    const p = this.player;
    const moved = dist(p.pos, this.lastPos);
    this.lastPos = { ...p.pos };
    const wantsToMove = len(p.input.move) > 0.1;
    if (wantsToMove && moved < 0.15) this.stuckTimer += THINK_INTERVAL;
    else this.stuckTimer = 0;
    if (this.stuckTimer > 0.8) {
      this.stuckTimer = 0;
      const a = this.rng.range(0, Math.PI * 2);
      this.detour = { pos: add(p.pos, v(Math.sin(a) * 3, Math.cos(a) * 3)), until: this.sim.time + 0.8 };
      this.path = null; // replan after the detour
    }
  }
}

/** Owns all bot brains and tells them when a game ends. */
export class AIDirector {
  readonly brains: BotBrain[] = [];
  private seenResults = 0;
  private readonly rng: Rng;
  readonly nav: NavGrid;

  constructor(
    readonly sim: Sim,
    seed = 99,
  ) {
    this.rng = new Rng(seed);
    this.nav = new NavGrid(sim.world);
  }

  add(player: Player, personality: Personality): BotBrain {
    const brain = new BotBrain(this.sim, player, personality, new Rng(Math.floor(this.rng.next() * 1e9)), this.nav);
    this.brains.push(brain);
    return brain;
  }

  update(dt: number) {
    while (this.seenResults < this.sim.results.length) {
      const r = this.sim.results[this.seenResults++];
      for (const b of this.brains) b.onGameEnded(r.startedBy, r.endedAt);
    }
    for (const b of this.brains) b.update(dt);
  }

  brainFor(playerId: number): BotBrain | undefined {
    return this.brains.find((b) => b.player.id === playerId);
  }
}
