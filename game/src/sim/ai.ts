import { Rng, Vec2, add, dist, len, norm, scale, sub, v } from './math';
import { CLAIM_RANGE, PICK_RANGE, PLAYER_RADIUS, Player, Sim, emptyInput } from './sim';
import { NavGrid } from './nav';
import { sightRange } from './skills';

/**
 * AI players for the flower hunt.
 *
 * Bots play by the same rules as the human: they only know about flowers they
 * can see (Sight) or sense (Sixth sense), they move with the same speeds and
 * stamina, and they act only through the same PlayerInput a keyboard produces.
 */
export interface Personality {
  /** Starts hunts of its own when the area is free. */
  startsHunts: boolean;
  /** 0..1: how likely it is to join a hunt someone else started. */
  joinChance: number;
  /** Sprints even close to flowers, so it tramples some. */
  careless?: boolean;
}

type Mode = 'claim' | 'wait' | 'hunt';

const CELL = 6;
const THINK_INTERVAL = 0.2;

export class BotBrain {
  mode: Mode = 'wait';
  /** Flowers this bot knows about: seen or sensed. */
  readonly known = new Map<number, Vec2>();
  targetFlower: number | null = null;
  waypoint: Vec2 | null = null;
  private visited = new Set<number>();
  private gameId = -1;
  private joining = false;
  restUntil: number;
  private thinkTimer = 0;
  private stuckTimer = 0;
  private lastPos: Vec2;
  private detour: { pos: Vec2; until: number } | null = null;
  private loiter: Vec2 = v(0, 0);
  private loiterArena = -1;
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
    // Give the human a head start before any bot starts a hunt.
    this.restUntil = rng.range(12, 25);
  }

  update(dt: number) {
    const p = this.player;
    const sim = this.sim;
    const g = sim.game;
    const input = emptyInput();

    if (g && g.id !== this.gameId) {
      this.gameId = g.id;
      this.known.clear();
      this.visited.clear();
      this.targetFlower = null;
      this.waypoint = null;
      this.joining = g.startedBy === p.id || this.rng.next() < this.personality.joinChance;
    }

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = THINK_INTERVAL;
      this.perceive();
      this.checkStuck();
    }

    this.mode = this.chooseMode();
    switch (this.mode) {
      case 'claim':
        this.moveTo(input, sim.arena.center, dist(p.pos, sim.arena.center) > 30 && p.stamina > 2);
        if (dist(p.pos, sim.arena.center) < CLAIM_RANGE - 0.4) input.interact = true;
        break;
      case 'wait':
        if (this.loiterArena !== sim.arena.id) {
          // Wait at the edge of wherever the next hunt is.
          this.loiterArena = sim.arena.id;
          this.loiter = sim.world.findLand(this.rng, sim.arena.center, sim.arena.radius + 3, sim.arena.radius + 9);
        }
        if (dist(p.pos, this.loiter) > 1.5) this.moveTo(input, this.loiter, false);
        break;
      case 'hunt':
        this.hunt(input);
        break;
    }
    p.input = input;
  }

  private chooseMode(): Mode {
    const sim = this.sim;
    if (!sim.game) {
      if (this.personality.startsHunts && sim.time >= this.restUntil && sim.time >= sim.arenaFreeAt) return 'claim';
      return 'wait';
    }
    return this.joining ? 'hunt' : 'wait';
  }

  /** Called by the director when a game ends. */
  onGameEnded(startedBy: number, endedAt: number) {
    if (!this.personality.startsHunts) return;
    // Bots that just started a hunt wait longer, so others (and the human) get to start one.
    const rest = startedBy === this.player.id ? this.rng.range(20, 35) : this.rng.range(5, 15);
    this.restUntil = Math.max(this.restUntil, endedAt + rest);
  }

  // ---- perception ----------------------------------------------------------

  private perceive() {
    const sim = this.sim;
    const p = this.player;
    if (!sim.game) {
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
    const a = this.sim.arena;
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

  private hunt(input: ReturnType<typeof emptyInput>) {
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

  private explore(input: ReturnType<typeof emptyInput>) {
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
  private moveTo(input: ReturnType<typeof emptyInput>, goal: Vec2, sprint: boolean) {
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

  private steer(input: ReturnType<typeof emptyInput>, goal: Vec2, sprint: boolean) {
    const p = this.player;
    const to = sub(goal, p.pos);
    if (len(to) < 0.2) return;
    const dir = norm(to);
    let steer = dir;
    // Steer around tree trunks (and the marker) a few meters ahead.
    const obstacles = [
      ...this.sim.world.obstaclesNear(p.pos, 4).map((o) => ({ pos: o.pos, r: o.radius })),
      { pos: this.sim.arena.center, r: 0.6 },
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
