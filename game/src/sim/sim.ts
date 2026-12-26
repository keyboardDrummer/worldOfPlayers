import { COINS_PER_CROWN, CROWN_ROOM } from './crown';
import { sanitizeWardrobe } from './cosmetics';
import { COINS_PER_DEER } from './herding';
import {
  dist,
  Rng,
  setWrapPeriod,
  v,
  Vec2,
  within,
  wrap,
} from './math';
import { COINS_PER_MUSHROOM } from './mushrooms';
import {
  AllRules,
  COINS_PER_DEVIL,
  COINS_PER_FLOWER,
  COINS_PER_FLYING_PIGEON,
  COINS_PER_PASS,
  COINS_PER_PIGEON,
  DUEL_STAKE,
  emptyInput,
  EventKind,
  EventType,
  GameResult,
  GHOST_AVERAGE_SECONDS,
  ghostOnly,
  IDS,
  MAX_KILL_LOOT,
  NewPlayer,
  OrderName,
  ORDERS,
  Player,
  REVENGE_REWARD,
  RULES,
  SimEvent,
  SURVIVAL_BOUNTY,
  SURVIVAL_PAY,
  TotemKind,
} from './rules';
import { COINS_PER_SHACK } from './shacks';
import { senseMax, staminaMax } from './skills';
import { COINS_PER_GLASS, StormKind } from './storm';
import { Weapon } from './weapons';
import { Arena, insideArena, World } from './world';
import { Zone, zonePay } from './zones';

export * from './rules';
export { PLAYER_RADIUS } from './constants';
export {
  BASH_RANGE,
  BLOCK_ARC,
  BLOCK_COOLDOWN,
  BLOCK_TIME,
  SHIELD_SPEED,
} from './weapons';
export type { Weapon } from './weapons';

/** A game between other browsers needs these, besides the state itself, to go on: id counters, by the name of their field in Sim. */
export type SimCounters = Partial<Record<string, number>>;

/** What everything pays in a zone: the base pay times the zone's multiplier for that type of game. */
export function payIn(zone: Zone) {
  const dangerous = (base: number) => zonePay(zone, 'competitiveDangerous', base);
  const solo = (base: number) => zonePay(zone, 'soloSafe', base);
  return {
    flower: solo(COINS_PER_FLOWER),
    pigeon: solo(COINS_PER_PIGEON),
    flyingPigeon: solo(COINS_PER_FLYING_PIGEON),
    pass: zonePay(zone, 'cooperativeSafe', COINS_PER_PASS),
    crown: zonePay(zone, zone.riskyCrowns ? 'competitiveRisky' : 'competitiveSafe', COINS_PER_CROWN),
    mushroom: zonePay(zone, 'competitiveSafe', COINS_PER_MUSHROOM),
    deer: zonePay(zone, 'cooperativeSafe', COINS_PER_DEER),
    glass: zonePay(zone, 'competitiveSafe', COINS_PER_GLASS),
    // What is taken from other players, at most (see takeCoins).
    kill: dangerous(MAX_KILL_LOOT),
    devil: dangerous(COINS_PER_DEVIL),
    revenge: dangerous(REVENGE_REWARD),
    survival: dangerous(SURVIVAL_PAY),
    bounty: dangerous(SURVIVAL_BOUNTY),
    duel: dangerous(DUEL_STAKE),
    // The same everywhere: it must stay below what a shack costs, or friends could build shacks for each other to wreck.
    shack: COINS_PER_SHACK,
  };
}

/** How many of everything a game has, if not what its zone says. */
export interface SimOptions {
  blooms?: number;
  mushrooms?: number;
  herds?: number;
  shootSpots?: number;
  ballFields?: number;
  crowns?: number;
  totems?: Partial<Record<TotemKind, number>>;
  storms?: StormKind[];
}

const ORDER_NAMES = Object.keys(ORDERS) as OrderName[];

/** What the features add (see rules/index.ts). */
export interface Sim extends AllRules {}

/**
 * The game: its players, its clock, and what every feature adds to it (see rules/index.ts). Only the host runs it; guests have
 * a copy that follows the host's.
 */
export class Sim {
  time = 0;
  /** What everything pays where you start (see payIn): in a world of one zone, everywhere. Use payAt for what happens somewhere. */
  readonly pay: ReturnType<typeof payIn>;
  /** What everything pays in each strip's zone (see World.strips). */
  private readonly pays: ReturnType<typeof payIn>[];
  readonly players: Player[] = [];
  readonly results: GameResult[] = [];
  readonly events: SimEvent[] = [];
  private eventSeq = 0;
  private nextPlayerId = 1;
  nextGameId = 1;
  nextArenaId = 1;
  readonly rng: Rng;

  constructor(
    readonly world: World,
    seed = 1,
    opts: SimOptions = {},
  ) {
    for (const R of RULES) new R(this);
    // Another world, of another size, may have been made since this one.
    setWrapPeriod(world.sizeX, world.sizeZ);
    this.rng = new Rng(seed);
    this.pays = world.strips.map(payIn);
    this.pay = this.payAt(world.spawnPoint);
    // In this order: what comes later keeps away from what is there already.
    this.setUpShoots(seed, opts);
    this.setUpFields(seed, opts);
    this.setUpTotems(seed, opts);
    this.setUpCrowns(seed, opts);
    this.setUpShacks(seed, opts);
    this.setUpBlooms(seed, opts);
    this.setUpMushrooms(seed, opts);
    this.setUpHerds(seed, opts);
    this.setUpStorms(seed, opts);
    this.setUpUpkeep(seed);
  }

  /** What everything pays at a spot: what its zone pays (see payIn). */
  payAt(p: Vec2): ReturnType<typeof payIn> {
    return this.pays[this.world.stripAt(p)];
  }

  addPlayer(p: NewPlayer): Player {
    const wardrobe = sanitizeWardrobe(p.wardrobe);
    const id = this.nextPlayerId++;
    const player: Player = {
      id,
      name: p.name,
      color: p.color,
      isHuman: !!p.isHuman,
      skills: { ...p.skills },
      pos: p.pos ? { ...p.pos } : { ...this.world.spawnPoint },
      vel: v(0, 0),
      facing: Math.PI,
      stamina: staminaMax(p.skills),
      exhausted: false,
      sprinting: false,
      senseEnergy: senseMax(p.skills),
      sneaking: false,
      stillFor: 0,
      cover: null,
      hideWidth: null,
      watching: {},
      spotted: {},
      sense: null,
      seek: null,
      tag: p.tag ?? null,
      friendSense: null,
      devilSense: null,
      pickTarget: null,
      pickProgress: 0,
      crown: null,
      kite: null,
      steal: null,
      robbed: null,
      coins: wardrobe.coins,
      owned: wardrobe.owned,
      outfit: wardrobe.outfit,
      ghost: false,
      revengeOn: null,
      killedBy: null,
      markSense: null,
      carried: null,
      carriedUntil: 0,
      boots: 'plain',
      bootsUntil: 0,
      glide: 0,
      glideDir: 0,
      ride: null,
      item: 'slingshot',
      emote: null,
      unwelcome: null,
      stunnedUntil: 0,
      quest: null,
      duel: null,
      ritual: null,
      duelSeek: null,
      action: null,
      readyAt: 0,
      safeUntil: 0,
      jumpY: 0,
      jumpVy: 0,
      jumpTouched: false,
      combo: null,
      stats: { picked: 0, trampled: 0, kills: 0, deaths: 0, pigeons: 0, disarms: 0 },
      input: emptyInput(),
    };
    this.players.push(player);
    return player;
  }

  /** A player leaves (for example a multiplayer guest disconnects). */
  removePlayer(id: number, announce = true) {
    const p = this.player(id);
    if (!p) return;
    const foe = this.duelFoe(p);
    if (foe) this.finishDuel(p, foe, null, `${p.name} left`);
    this.duelFriends.delete(p.id);
    this.leaveContracts(p);
    this.leaveUpkeep(p);
    this.players.splice(this.players.indexOf(p), 1);
    if (announce) this.log('leave', `${p.name} left`, 'info', []);
  }

  player(id: number): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  /** The id counters and event number: what another browser needs, besides the game state, to take over as host. */
  counters(): SimCounters {
    const next = this as unknown as Record<string, number>;
    return {
      eventSeq: this.eventSeq,
      nextPlayerId: this.nextPlayerId,
      nextGameId: this.nextGameId,
      nextArenaId: this.nextArenaId,
      ghostAverage: this.ghostAverage,
      ...Object.fromEntries(Object.keys(IDS).map((k) => [k, next[k]])),
    };
  }

  /**
   * Continue as the host of a game this sim mirrored: take the old host's counters, and make sure no
   * new id or event number can clash with what is already in the game (the counters may be a moment old).
   */
  resumeAsHost(c: Partial<SimCounters> | undefined) {
    const above = (ids: number[]) => ids.reduce((m, x) => Math.max(m, x + 1), 1);
    const games = [...this.ranges.map((r) => r.game?.id ?? 0), ...this.results.map((r) => r.gameId)];
    const arenas = [...[...this.ranges, ...this.fields].map((h) => h.arena.id), ...this.crowns.map((c) => c.id)];
    this.eventSeq = Math.max(this.eventSeq, c?.eventSeq ?? 0, ...this.events.map((e) => e.seq));
    this.nextPlayerId = Math.max(this.nextPlayerId, c?.nextPlayerId ?? 0, above(this.players.map((p) => p.id)));
    this.nextGameId = Math.max(this.nextGameId, c?.nextGameId ?? 0, above(games));
    this.nextArenaId = Math.max(this.nextArenaId, c?.nextArenaId ?? 0, above(arenas));
    const next = this as unknown as Record<string, number>;
    for (const [k, inUse] of Object.entries(IDS)) next[k] = Math.max(next[k], c?.[k] ?? 0, above(inUse(this)));
    if (c?.ghostAverage !== undefined) this.ghostAverage = c.ghostAverage;
    // Who a friends-only duel seeker accepts stayed with the old host: they have to call again.
    for (const p of this.players) if (p.duelSeek?.friendsOnly && !this.duelFriends.has(p.id)) p.duelSeek = null;
  }

  /** Pays new coins, for what a game is worth. Never for killing someone: see takeCoins. */
  award(p: Player, coins: number) {
    p.coins += coins;
  }

  /**
   * Moves up to this many coins from one player to another, never more than there are; returns how many. Whatever a player gets for
   * beating another goes through here, so it is zero sum: friends earn nothing by killing each other.
   */
  takeCoins(from: Player, to: Player, most: number): number {
    const coins = Math.max(0, Math.min(most, from.coins));
    from.coins -= coins;
    to.coins += coins;
    return coins;
  }

  log(type: EventType, text: string, kind: EventKind, involves: number[], at?: Vec2, y?: number, weapon?: Weapon) {
    this.events.push({
      seq: ++this.eventSeq,
      t: this.time,
      type,
      text,
      kind,
      involves,
      ...(at ? { at: { ...at } } : {}),
      ...(y !== undefined ? { y } : {}),
      ...(weapon ? { weapon } : {}),
    });
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
  }

  step(dt: number) {
    this.time += dt;
    // The ghost count, averaged: it sets the charges of new revival totems.
    const ghosts = this.players.reduce((n, p) => n + (p.ghost ? 1 : 0), 0);
    this.ghostAverage += (ghosts - this.ghostAverage) * Math.min(1, dt / GHOST_AVERAGE_SECONDS);
    for (const p of [...this.players]) this.stepPlayer(p, dt);
    this.stepPigeons();
    this.stepHerds(dt);
    this.stepArrows(dt);
    for (const f of this.fields) this.stepField(f, dt);
    this.resolveCollisions();
    this.stepBikes(dt);
    this.stepZeppelins(dt);
    // The map wraps around: whoever walked off one edge comes back in at the other.
    for (const p of this.players) p.pos = wrap(p.pos);
    for (const a of this.arrows) a.pos = wrap(a.pos);
    this.updateGaze();
    this.trample();
    this.startlePigeons();
    this.stepBlooms();
    this.stepMushrooms();
    this.stepCrowns();
    this.stepKites();
    this.stepStorms();
    this.stepUpkeep();
    this.stepShopUpkeep();
    for (const r of this.ranges) this.updateShoot(r, dt);
    this.duelHands();
    this.matchDuels();
    this.stepGatherings();
    this.stepLaw();
    this.stepContracts();
    this.keepNeutralShacks();
    this.stepWar();
    for (let i = this.dropped.length - 1; i >= 0; i--) if (this.dropped[i].until <= this.time) this.dropped.splice(i, 1);
    for (const p of this.players) {
      p.input.ritual = undefined;
      p.input.duelFriends = undefined;
      p.input.sense = false;
      p.input.seek = undefined;
      p.input.senseFriends = undefined;
      p.input.use = false;
      p.input.jump = false;
      for (const k of ORDER_NAMES) p.input[k] = undefined;
    }
  }

  /** The games of the map that blooms keep away from. (Not the crowns: those go anywhere.) */
  gameArenas(): Arena[] {
    return [...this.ranges, ...this.fields].map((g) => g.arena);
  }

  /** Whether E does something else here: no flowers grow right at a totem, a game's marker or a shack. */
  nearInteraction(p: Vec2): boolean {
    const markers = this.fields.map((h) => h.arena.center);
    const totems = this.totems.filter((t) => !ghostOnly(t.kind)).map((t) => t.pos);
    return [...markers, ...totems, ...this.shacks.map((x) => x.pos)].some((m) => dist(m, p) < 4.5);
  }

  /** Whether a position is in any shoot area, or close to where a crown is. */
  inArena(p: Vec2) {
    return this.ranges.some((r) => insideArena(r.arena, p)) || this.crowns.some((c) => within(p, c.known.pos, CROWN_ROOM));
  }
}

// Everything the features can do, Sim can.
for (const { prototype } of RULES)
  for (const [name, method] of Object.entries(Object.getOwnPropertyDescriptors(prototype))) if (name !== 'constructor') Object.defineProperty(Sim.prototype, name, method);
