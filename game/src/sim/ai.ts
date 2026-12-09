import { Rng, Vec2, add, dist, heading, len, norm, scale, sub, v } from './math';
import { CLAIM_RANGE, PICK_RANGE, PLAYER_RADIUS, Player, Sim, emptyInput } from './sim';
import { sightRange } from './skills';

/**
 * AI players for the flower hunt.
 *
 * Bots play by the same rules as the human: they only know about flowers they
 * can see (Sight) or sense (Sixth sense), they move with the same speeds and
 * stamina, and they act only through the same PlayerInput a keyboard produces.
 */
export interface Personality {
  /** Wants to claim the orchard and play its own games. */
  competitive: boolean;
  /** 0..1: how likely it is to interfere with other teams' games, and how rough it plays. */
  aggression: number;
  /** For teammates: the player they follow between games. */
  leaderId?: number;
}

type Mode = 'claim' | 'wait' | 'follow' | 'hunt' | 'interfere';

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
  private interfering = false;
  /** Interference is a raid, not a siege: bots give up after a while. */
  private interfereUntil = 0;
  /** Per-flower choice between trampling and stealing, for spoilers. */
  private trampleChoice = new Map<number, boolean>();
  restUntil: number;
  private thinkTimer = 0;
  private stuckTimer = 0;
  private lastPos: Vec2;
  private detour: { pos: Vec2; until: number } | null = null;
  private readonly loiter: Vec2;
  private roughThisThink = false;

  constructor(
    readonly sim: Sim,
    readonly player: Player,
    readonly personality: Personality,
    private readonly director: AIDirector,
    private readonly rng: Rng,
  ) {
    const m = sim.world.marker;
    this.loiter = v(m.x + rng.range(-10, 10), m.z + rng.range(4, 9));
    this.lastPos = { ...player.pos };
    // Give the human a head start before any bot grabs the orchard.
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
      this.interfering = this.rng.next() < this.personality.aggression;
      this.interfereUntil = sim.time + this.rng.range(15, 40);
      this.trampleChoice.clear();
    }

    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = THINK_INTERVAL;
      this.perceive();
      this.roughThisThink = this.rng.next() < 0.3 + this.personality.aggression * 0.6;
      this.checkStuck();
    }

    this.mode = this.chooseMode();
    switch (this.mode) {
      case 'claim':
        this.moveTo(input, sim.world.marker, false);
        if (dist(p.pos, sim.world.marker) < CLAIM_RANGE - 0.4) input.interact = true;
        break;
      case 'wait':
        if (dist(p.pos, this.loiter) > 1.5) this.moveTo(input, this.loiter, false);
        break;
      case 'follow': {
        const leader = sim.player(this.personality.leaderId!);
        if (leader && dist(p.pos, leader.pos) > 3.5) this.moveTo(input, leader.pos, dist(p.pos, leader.pos) > 10);
        break;
      }
      case 'hunt':
        this.hunt(input, false);
        break;
      case 'interfere':
        this.hunt(input, true);
        break;
    }
    p.input = input;
  }

  private chooseMode(): Mode {
    const sim = this.sim;
    const p = this.player;
    const g = sim.game;
    const leader = this.personality.leaderId !== undefined ? sim.player(this.personality.leaderId) : undefined;
    if (!g) {
      if (leader) return 'follow';
      if (this.personality.competitive && sim.time >= this.restUntil && sim.time >= sim.arenaFreeAt) return 'claim';
      return 'wait';
    }
    if (sim.isClaimant(p)) return 'hunt';
    if (g.team === p.team) return leader ? 'follow' : 'wait';
    // Someone else's game. Teammates back up their leader if the leader goes in.
    if (leader) return sim.inArena(leader.pos) ? 'interfere' : 'follow';
    return this.interfering && sim.time < this.interfereUntil ? 'interfere' : 'wait';
  }

  /** Called by the director when a game ends. */
  onGameEnded(claimants: number[], endedAt: number) {
    if (!this.personality.competitive) return;
    const played = claimants.includes(this.player.id);
    // Bots that just played rest longer, so other players (and the human) get a turn.
    const rest = played ? this.rng.range(20, 35) : this.rng.range(5, 15);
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

  private cellsCache: [number, Vec2][] | null = null;
  private cells(): [number, Vec2][] {
    if (this.cellsCache) return this.cellsCache;
    const w = this.sim.world;
    const out: [number, Vec2][] = [];
    const n = Math.ceil((w.arenaRadius * 2) / CELL);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const c = v(w.arenaCenter.x - w.arenaRadius + (i + 0.5) * CELL, w.arenaCenter.z - w.arenaRadius + (j + 0.5) * CELL);
        if (dist(c, w.arenaCenter) <= w.arenaRadius - 2) out.push([i * 1000 + j, c]);
      }
    }
    this.cellsCache = out;
    return out;
  }

  // ---- playing -------------------------------------------------------------

  private hunt(input: ReturnType<typeof emptyInput>, interfering: boolean) {
    const sim = this.sim;
    const p = this.player;
    const g = sim.game!;
    const aggression = this.personality.aggression;

    // Shove opponents who are picking or competing for our flower.
    const target = this.chooseTarget();
    this.targetFlower = target ? target.id : null;
    if (p.shoveCooldown === 0 && this.roughThisThink && aggression > 0.25) {
      for (const o of sim.players) {
        if (o.team === p.team || dist(o.pos, p.pos) > 2.0) continue;
        const rival = interfering ? g.claimants.includes(o.id) : true;
        const contested = o.pickTarget !== null || (target && dist(o.pos, target.pos) < 2.5);
        if (rival && contested) {
          input.face = heading(sub(o.pos, p.pos));
          input.shove = true;
          break;
        }
      }
    }

    // Spoilers chase claimants who are busy picking, to chase them off.
    if (interfering && aggression >= 0.6 && p.shoveCooldown === 0) {
      const victim = this.nearest(
        sim.players.filter((o) => g.claimants.includes(o.id) && o.pickTarget !== null),
        10,
      );
      if (victim && (!target || dist(p.pos, victim.pos) < dist(p.pos, target.pos))) {
        this.moveTo(input, victim.pos, true);
        return;
      }
    }

    if (target) {
      const d = dist(p.pos, target.pos);
      const f = sim.flower(target.id)!;
      if (!this.trampleChoice.has(target.id)) {
        this.trampleChoice.set(target.id, interfering && aggression >= 0.6 && this.rng.next() < 0.35);
      }
      const trample = this.trampleChoice.get(target.id)! && !f.hidden && p.stamina > 0.5 && !p.exhausted;
      if (trample) {
        // Run straight through it.
        this.moveTo(input, add(target.pos, scale(norm(sub(target.pos, p.pos)), 1.5)), true);
        return;
      }
      if (d > PICK_RANGE - 0.4) {
        // Sprint when far, but never close to flowers we want to keep.
        this.moveTo(input, target.pos, d > 7 && p.stamina > 1 && !p.exhausted);
      }
      if (d <= PICK_RANGE - 0.1) input.interact = true;
      return;
    }

    if (p.senseCooldown === 0) input.sense = true;

    if (interfering) {
      // No flowers known: shadow a claimant, who will lead us to flowers.
      const shadow = this.nearest(
        sim.players.filter((o) => g.claimants.includes(o.id)),
        Infinity,
      );
      if (shadow && dist(p.pos, shadow.pos) > 4) {
        this.moveTo(input, shadow.pos, dist(p.pos, shadow.pos) > 12);
        return;
      }
    }
    this.explore(input);
  }

  private chooseTarget(): { id: number; pos: Vec2 } | null {
    const sim = this.sim;
    const p = this.player;
    let best: { id: number; pos: Vec2 } | null = null;
    let bestScore = Infinity;
    for (const [id, pos] of this.known) {
      let score = dist(p.pos, pos);
      if (this.director.reservedByTeammate(this, id)) score += 1000;
      for (const o of sim.players) {
        if (o === p) continue;
        if (o.pickTarget === id) score += 30;
        else if (o.team !== p.team && dist(o.pos, pos) < Math.min(3, score)) score += 8;
      }
      if (id === this.targetFlower) score -= 2; // a little commitment avoids dithering
      if (score < bestScore) {
        bestScore = score;
        best = { id, pos };
      }
    }
    return bestScore >= 1000 ? null : best;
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
        if (this.director.teammateHeadingNear(this, c, 9)) score += 25;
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

  private nearest(players: Player[], maxDist: number): Player | null {
    let best: Player | null = null;
    let bestD = maxDist;
    for (const o of players) {
      const d = dist(o.pos, this.player.pos);
      if (d < bestD) {
        best = o;
        bestD = d;
      }
    }
    return best;
  }

  // ---- movement ------------------------------------------------------------

  private moveTo(input: ReturnType<typeof emptyInput>, goal: Vec2, sprint: boolean) {
    const p = this.player;
    if (this.detour && this.detour.until > this.sim.time) goal = this.detour.pos;
    const to = sub(goal, p.pos);
    if (len(to) < 0.2) return;
    const dir = norm(to);
    let steer = dir;
    // Steer around tree trunks (and the marker) a few meters ahead.
    const obstacles = [
      ...this.sim.world.trees.map((t) => ({ pos: t.pos, r: t.trunkRadius })),
      { pos: this.sim.world.marker, r: 0.6 },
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
    }
  }
}

/** Owns all bot brains, and shares what a team knows between teammates. */
export class AIDirector {
  readonly brains: BotBrain[] = [];
  private seenResults = 0;
  private readonly rng: Rng;

  constructor(
    readonly sim: Sim,
    seed = 99,
  ) {
    this.rng = new Rng(seed);
  }

  add(player: Player, personality: Personality): BotBrain {
    const brain = new BotBrain(this.sim, player, personality, this, new Rng(Math.floor(this.rng.next() * 1e9)));
    this.brains.push(brain);
    return brain;
  }

  update(dt: number) {
    while (this.seenResults < this.sim.results.length) {
      const r = this.sim.results[this.seenResults++];
      for (const b of this.brains) b.onGameEnded(r.claimants, r.endedAt);
    }
    for (const b of this.brains) b.update(dt);
  }

  brainFor(playerId: number): BotBrain | undefined {
    return this.brains.find((b) => b.player.id === playerId);
  }

  reservedByTeammate(self: BotBrain, flowerId: number): boolean {
    return this.brains.some(
      (b) => b !== self && b.player.team === self.player.team && b.targetFlower === flowerId &&
        dist(b.player.pos, b.known.get(flowerId) ?? b.player.pos) <= dist(self.player.pos, self.known.get(flowerId)!),
    );
  }

  teammateHeadingNear(self: BotBrain, pos: Vec2, radius: number): boolean {
    return this.brains.some(
      (b) => b !== self && b.player.team === self.player.team && b.waypoint && dist(b.waypoint, pos) < radius,
    );
  }
}
