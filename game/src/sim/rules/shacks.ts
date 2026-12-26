/** Building shacks and other buildings, and bringing them down (what the kinds are is in ../../buildings). */
import { cleanDesign, MonumentDesign } from '../monuments';
import { PLAYER_RADIUS } from '../constants';
import { ATTACKER_SECONDS } from '../contracts';
import {
  add,
  dist,
  fromHeading,
  Rng,
  scale,
  Vec2,
  wrap,
  wrapX,
  wrapZ,
} from '../math';
import {
  Road,
  ROAD_LINKS,
  roadCost,
  RoadNet,
} from '../roads';
import {
  BUILD_CLEAR,
  BUILD_DIST,
  BUILD_SLOPE,
  BUILDING_GAP,
  BuildOrder,
  extraRoom,
  isShackKind,
  isShop,
  isWaypoint,
  seenByGhosts,
  Shack,
  SHACK_GAP,
  SHACK_RANGE,
  shackBody,
  shackCost,
  shackHeight,
  shackHp,
  ShackKind,
  shackRadius,
  shackSpec,
  SHOP_UPKEEP_EVERY,
  UPKEEP_FREE,
} from '../shacks';
import type { Sim, SimOptions } from '../sim';
import { Weapon } from '../weapons';
import { Arrow } from './combat';
import { OnSim } from './onSim';
import { cleanTownName } from '../townNames';
import { ghostOnly } from './totems';
import type { Player } from './types';

/** A waypoint's place and turn, in the hundredths that guests get: a road is worked out from them, and must run the same for everyone. */
export const waypointAt = (pos: Vec2, turn: number) => {
  const r = (x: number) => Math.round(x * 100) / 100;
  return { pos: { x: r(wrapX(pos.x)), z: r(wrapZ(pos.z)) }, turn: r(turn) };
};
/** Only what belongs in a building order; nothing if it is none, or its monument is not a good one. */
function cleanBuild(x: unknown): BuildOrder | undefined {
  const b = x as BuildOrder | undefined;
  if (!isShackKind(b?.kind)) return undefined;
  const { kind, turn, links, gate } = b;
  const monument = kind === 'monument' ? cleanDesign(b.monument) : undefined;
  const town = kind === 'town' ? cleanTownName(b.town) : '';
  if ((kind === 'monument' && !monument) || (kind === 'town' && !town)) return undefined;
  return {
    kind,
    turn: Number.isFinite(turn) ? turn : 0,
    ...(monument ? { monument } : {}),
    ...(kind === 'teleporter' && Number.isInteger(gate) ? { gate } : {}),
    ...(town ? { town } : {}),
    ...(isWaypoint(kind) && Array.isArray(links) ? { links: (links as unknown[]).filter((x): x is number => Number.isInteger(x)).slice(0, ROAD_LINKS) } : {}),
  };
}

export class ShackRules extends OnSim {
  static readonly lists = {
    shacks: 'shared',
  } as const;
  static readonly ids = {
    nextShackId: (sim: Sim) => sim.shacks.map((s) => s.id),
  };
  static readonly orders = {
    build: cleanBuild,
  };

  /** The shacks players built, seen only by the living (but markets by ghosts too). They stand until someone brings them down. */
  readonly shacks: Shack[] = [];
  nextShackId = 1;
  shackRng!: Rng;

  /** The neutral shacks, as the game starts. */
  setUpShacks(this: Sim, seed: number, _opts: SimOptions) {
    this.shackRng = new Rng(seed * 6700417 + 5);
    this.roadNet = new RoadNet(this.world);
    this.keepNeutralShacks();
  }

  /**
   * The nearest shack a player stands at, if any (some buildings sell nothing). Ghosts see only the markets (see
   * seenByGhosts); riders must get off first.
   */
  shackAt(this: Sim, p: Player): Shack | undefined {
    if (p.ride) return undefined;
    let best: Shack | undefined;
    for (const s of this.shacks) {
      if (!isShop(s.kind)) continue;
      if (p.ghost && !seenByGhosts(s.kind)) continue;
      const d = dist(p.pos, s.pos);
      if (d <= SHACK_RANGE && (!best || d < dist(p.pos, best.pos))) best = s;
    }
    return best;
  }

  /** Where a player facing this way would build: a few steps in front of them, further for a big monument. */
  buildSpot(this: Sim, p: Player, facing = p.facing, monument?: Pick<MonumentDesign, 'size'>): Vec2 {
    return wrap(add(p.pos, scale(fromHeading(facing), BUILD_DIST + (monument ? extraRoom({ kind: 'monument', monument }) : 0))));
  }

  /**
   * Why a player facing this way cannot build this kind now, in a few words; null when they can. Shops keep SHACK_GAP
   * apart; anything else only BUILDING_GAP, so a waypoint can stand among the shops of a village. Around a monument that much
   * more is needed as it is bigger than a shack. A waypoint comes with these roads.
   */
  buildProblem(this: Sim, p: Player, facing = p.facing, kind: ShackKind = 'melee', roads: readonly Road[] = [], monument?: Pick<MonumentDesign, 'size'>): string | null {
    if (p.ghost) return 'ghosts cannot build';
    if (p.ride) return 'get off first';
    const cost = shackCost({ kind, monument }) + roads.reduce((sum, r) => sum + roadCost(r.length), 0);
    if (p.coins < cost) return `it costs ${cost} coins`;
    const c = this.buildSpot(p, facing, monument);
    return this.spotProblem(c, kind, p, monument) ?? roads.find((r) => r.problem)?.problem ?? null;
  }

  /** Why nobody can build this kind here now, in a few words; null when the ground is clear. (p, if given, is not in the way.) */
  spotProblem(this: Sim, c: Vec2, kind: ShackKind, p?: Player, monument?: Pick<MonumentDesign, 'size'>): string | null {
    const w = this.world;
    const what = { kind, monument };
    const extra = extraRoom(what);
    const tooNear = kind === 'town' ? this.townSpotProblem(c) : null;
    if (tooNear) return tooNear;
    if (isShop(kind) && this.shacks.some((s) => isShop(s.kind) && dist(s.pos, c) < SHACK_GAP)) return 'too close to another shack';
    if (this.shacks.some((s) => dist(s.pos, c) < BUILDING_GAP + extra + extraRoom(s))) return 'too close to another building';
    if (!isWaypoint(kind) && this.roads.on(c, shackRadius(what))) return 'a road is in the way';
    const markers = this.fields.map((h) => h.arena.center);
    // (Totems only ghosts can see do not count: that would give them away, and ghosts float through shacks.)
    const totems = this.totems.filter((t) => t.readyAt <= this.time && !ghostOnly(t.kind)).map((t) => t.pos);
    if ([...markers, ...totems].some((m) => dist(m, c) < SHACK_GAP / 2 + extra)) return 'too close to a totem';
    const clear = BUILD_CLEAR + extra;
    if (w.obstaclesNear(c, clear).length > 0) return 'something is in the way';
    if (this.players.some((q) => q !== p && !q.ghost && dist(q.pos, c) < shackRadius(what) + PLAYER_RADIUS)) return 'someone is in the way';
    let lo = w.groundAt(c);
    let hi = lo;
    for (let i = 0; i < 8; i++) {
      const q = add(c, scale(fromHeading((i * Math.PI) / 4), clear));
      if (w.isWater(q)) return `too close to the ${w.streamKindAt(q.x)}`;
      lo = Math.min(lo, w.groundAt(q));
      hi = Math.max(hi, w.groundAt(q));
    }
    return hi - lo > BUILD_SLOPE + extra * 0.3 ? 'too steep' : null;
  }

  /** Whether any shack stands this close to a point. */
  shackNear(this: Sim, c: Vec2, r: number): boolean {
    return this.shacks.some((s) => dist(s.pos, c) < r);
  }

  /** Builds a shack in front of p, if they can pay for it and the ground there is clear. */
  build(this: Sim, p: Player, order: BuildOrder, facing = p.facing) {
    const monument = order.kind === 'monument' ? cleanDesign(order.monument) : undefined;
    if (order.kind === 'monument' && !monument) return;
    // (Someone else may just have given their town this name.)
    const town = order.kind === 'town' ? cleanTownName(order.town) : undefined;
    if (town !== undefined && this.townNameProblem(town)) return;
    // The teleporter to link it to may just have come down, or been linked to another.
    const gate = order.kind === 'teleporter' && order.gate !== undefined ? this.freeGates(p).find((s) => s.id === order.gate) : undefined;
    if (order.gate !== undefined && !gate) return;
    const wanted = isWaypoint(order.kind) ? [...new Set(order.links)] : [];
    const at = this.buildSpot(p, facing, monument);
    const roads = wanted.length ? this.roadOptions(at, order.turn).filter((r) => wanted.includes(r.to.id)) : [];
    // (A waypoint it was to have a road to may just have come down.)
    if (roads.length < wanted.length || this.buildProblem(p, facing, order.kind, roads, monument)) return;
    const cost = shackCost({ kind: order.kind, monument }) + roads.reduce((sum, r) => sum + r.cost, 0);
    p.coins -= cost;
    const s = this.placeShack(order.kind, at, order.turn, p, roads.map((r) => r.to.id), monument, town);
    if (gate) s.gate = gate.id;
    const what = !roads.length ? '' : roads.length === 1 ? ' and a road' : ` and ${roads.length} roads`;
    this.log('build', `${p.name} ${town ? `founded ${town}: ${shackSpec(s.kind).article}` : `built ${shackSpec(s.kind).article}`}${what} (−${cost})`, 'good', [p.id], s.pos);
  }

  /**
   * Of each of the zone's neutral kinds of shack that no player has standing, there is one neutral one, so it can always be found
   * somewhere. It goes once a player builds one, and a new one appears when the last of those is gone. In a mixed world this goes
   * for each zone by itself.
   */
  keepNeutralShacks(this: Sim) {
    for (const { zone, region } of this.world.regions) {
      for (const kind of zone.neutralShacks) {
        const all = this.shacks.filter((s) => s.kind === kind && this.world.regionOf(s.pos) === region);
        if (all.some((s) => s.owner >= 0)) {
          for (const s of all) if (s.owner < 0) this.shacks.splice(this.shacks.indexOf(s), 1);
        } else if (!all.length) {
          // As far from the other shacks as a few tries allow, and not on top of anyone.
          const spots = Array.from({ length: 8 }, () => this.findTotemSpot(undefined, this.shackRng, region));
          const gap = (c: Vec2) => (this.players.some((p) => dist(p.pos, c) < 6) || this.roads.on(c, 1) ? 0 : Math.min(Infinity, ...this.shacks.map((s) => dist(s.pos, c))));
          this.placeShack(kind, spots.reduce((a, b) => (gap(b) > gap(a) ? b : a)), this.shackRng.range(0, Math.PI * 2));
        }
      }
    }
  }

  /** Puts a new shack on the map, whatever stands there. A waypoint gets roads to the ones with these ids, a town square this name. */
  placeShack(this: Sim, kind: ShackKind, pos: Vec2, turn: number, owner?: Player, links: number[] = [], design?: MonumentDesign, town?: string): Shack {
    const monument = design && { ...design, outfit: { ...owner?.outfit }, donated: 0 };
    if (isWaypoint(kind)) ({ pos, turn } = waypointAt(pos, turn));
    const s: Shack = { id: this.nextShackId++, kind, pos: wrap(pos), turn, hp: shackHp({ kind, monument }), owner: owner?.id ?? -1, ownerName: owner?.name ?? 'Someone', sales: 0, earned: 0, price: 1, ...(links.length ? { links } : {}), ...(monument ? { monument } : {}), ...(kind === 'town' ? { town: town ?? this.freeTownName(this.shackRng.next()) } : {}) };
    this.shacks.push(s);
    if (isShop(kind) || kind === 'town') this.nameTowns();
    if (shackSpec(kind).upkeep) s.upkeepAt = this.time + UPKEEP_FREE;
    if (isShop(kind)) s.dueAt = this.time + SHOP_UPKEEP_EVERY;
    return s;
  }

  /**
   * A blow or an arrow hits a shack. At the last one it comes down, which pays a devil. Your own you cannot harm.
   * Lightning (no one, no weapon) burns a shop down at once: storms keep the number of shops in check. Other buildings it cannot harm.
   */
  hitShack(this: Sim, s: Shack, by: Player | undefined, weapon?: Weapon) {
    if (by && by.id === s.owner) return;
    if (!by && !weapon && !isShop(s.kind)) return;
    s.hp = by || weapon ? s.hp - 1 : 0;
    const what = shackSpec(s.kind).name.toLowerCase();
    const name = s.owner < 0 ? `an old ${what}` : `${s.ownerName}'s ${what}`;
    // No one and no weapon: lightning.
    const who = by?.name ?? (weapon ? 'Someone' : 'Lightning');
    const involves = by ? [by.id, s.owner] : [s.owner];
    if (by) for (const o of this.contracts) if (o.shack === s.id) o.attacker = { id: by.id, until: this.time + ATTACKER_SECONDS };
    if (s.hp > 0) {
      this.log('shackHit', `${who} damaged ${name}`, 'bad', involves, s.pos, undefined, weapon);
      return;
    }
    this.shacks.splice(this.shacks.indexOf(s), 1);
    if (s.kind === 'town') this.nameTowns();
    let bonus = '';
    if (by?.quest?.kind === 'devil') {
      const pay = this.payWreck(by, s, shackSpec(s.kind).devilPay ?? this.payAt(s.pos).shack);
      if (pay) bonus = ` (+${pay}${this.packOf(by).length > 1 ? ' each' : ''})`;
    }
    this.log('shackDown', `${who} ${by || weapon ? 'brought' : 'burned'} down ${name}${bonus}`, 'bad', involves, s.pos, undefined, weapon);
    this.returnUpkeep(s);
    this.failProtection((o) => o.shack === s.id, by, s.pos);
  }

  /** An arrow below a shack's roof hits it. A stone, or the builder's own arrow, just stops there. */
  shotHitsShack(this: Sim, a: Arrow, ground: number): boolean {
    const s = this.shacks.find((x) => a.y < ground + shackHeight(x) && dist(shackBody(x).pos, a.pos) < shackRadius(x));
    if (!s) return false;
    if (!a.stone) this.hitShack(s, this.player(a.owner), a.weapon ?? 'bow');
    return true;
  }
}
