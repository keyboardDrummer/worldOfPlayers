/** Storms, lightning and lightning glass (the numbers are in ../storm.ts). */
import {
  add,
  dist,
  fromHeading,
  Rng,
  scale,
  Vec2,
  within,
  wrap,
} from '../math';
import { isShop, shackRadius } from '../shacks';
import type { Sim, SimOptions } from '../sim';
import {
  BURN_RADIUS,
  Glass,
  GLASS_REACH,
  GLASS_SECONDS,
  Storm,
  STORM_LEG_MAX,
  STORM_LEG_MIN,
  StormKind,
  stormPos,
  STORMS,
  STRIKE_AIMED,
  STRIKE_LEAD,
  STRIKE_RADIUS,
  STRIKE_WARNING,
} from '../storm';
import { HULL_RADIUS, HULL_UP, ZEPPELIN_LIGHTNING } from '../zeppelin';
import { OnSim } from './onSim';

export class StormRules extends OnSim {
  static readonly lists = {
    storms: 'copied',
    glass: 'shared',
  } as const;
  static readonly ids = {
    nextGlassId: (sim: Sim) => sim.glass.map((g) => g.id),
  };

  /** Glass left by lightning, until it crumbles or someone walks over it. */
  readonly glass: Glass[] = [];
  nextGlassId = 1;
  /** Storm clouds drifting over the map, striking with lightning (see storm.ts). Only the host moves them. */
  readonly storms: Storm[] = [];
  stormRng!: Rng;

  /** The storm clouds, as the game starts. */
  setUpStorms(this: Sim, seed: number, opts: SimOptions) {
    const { world } = this;
    // Storms start anywhere but near the start (in a mixed world: in their own zone). Their own random numbers too.
    this.stormRng = new Rng(seed * 86028121 + 13);
    for (const { zone, region } of world.regions) {
      for (const kind of opts.storms ?? zone.storms ?? []) {
        const at =
          region === undefined
            ? world.findLand(this.stormRng, world.spawnPoint, STORMS[kind].radius + 40, world.halfSize)
            : world.findLand(this.stormRng, world.pointIn(this.stormRng, region), 0, 10, region);
        this.addStorm(kind, at);
      }
    }
  }

  /** A new storm here; it heads for `to`, if given, and wanders off from there. */
  addStorm(this: Sim, kind: StormKind, at: Vec2, to?: Vec2): Storm {
    const s: Storm = { id: this.storms.length + 1, kind, from: { ...at }, to: { ...at }, leftAt: this.time, arrivesAt: this.time, nextAt: this.time + this.stormRng.range(...STORMS[kind].strikeEvery), strike: null, strip: this.world.regionOf(at) };
    this.storms.push(s);
    if (to) {
      s.to = wrap(to);
      s.arrivesAt = this.time + dist(s.from, s.to) / STORMS[kind].speed;
    } else this.sendStorm(s);
    return s;
  }

  /** Under which storm a spot is, if any. */
  stormOver(this: Sim, pos: Vec2): Storm | undefined {
    return this.storms.find((s) => within(pos, stormPos(s, this.time), STORMS[s.kind].radius));
  }

  /** The bolt about to land closest to a spot, if one lands within this distance of it. */
  strikeNear(this: Sim, pos: Vec2, within: number): { pos: Vec2; at: number } | undefined {
    let best: { pos: Vec2; at: number } | undefined;
    for (const s of this.storms) if (s.strike && dist(s.strike.pos, pos) <= within && (!best || dist(s.strike.pos, pos) < dist(best.pos, pos))) best = s.strike;
    return best;
  }

  stepStorms(this: Sim) {
    const rng = this.stormRng;
    this.stepGlass();
    for (const s of this.storms) {
      const { radius, strikeEvery } = STORMS[s.kind];
      if (this.time >= s.arrivesAt) this.sendStorm(s);
      if (s.strike && this.time >= s.strike.at) {
        this.lightning(s.strike.pos);
        s.strike = null;
        s.nextAt = this.time + rng.range(...strikeEvery);
      }
      if (!s.strike && this.time >= s.nextAt) {
        const c = stormPos(s, this.time);
        // Now and then at someone under the cloud: the bolt lands where they will be if they keep going, so they have to turn or
        // stop to get away (which on the wet ground only sprint boots do quickly). Otherwise anywhere under it. Never at a
        // building: those it hits by accident, each as often, whatever stands around it. So nothing can be built to draw the bolts.
        const people = this.players.filter((p) => !p.ghost && within(p.pos, c, radius)).map((p) => wrap(add(p.pos, scale(p.vel, STRIKE_WARNING * STRIKE_LEAD))));
        const pos = people.length && rng.next() < STRIKE_AIMED ? { ...rng.pick(people) } : wrap(add(c, scale(fromHeading(rng.range(0, Math.PI * 2)), radius * Math.sqrt(rng.next()))));
        s.strike = { pos, at: this.time + STRIKE_WARNING };
      }
    }
  }

  /** A bolt lands: it kills the living close by (also the just revived), burns down the shops it hits, and harms a zeppelin above. */
  lightning(this: Sim, pos: Vec2) {
    this.log('lightning', 'Lightning struck', 'info', [], pos);
    for (const p of [...this.players]) if (!p.ghost && !this.aloft(p) && within(p.pos, pos, STRIKE_RADIUS)) this.kill(p, undefined, 'lightning');
    // (It protects whoever is aboard.)
    for (const z of [...this.zeppelins]) if (within(z.pos, pos, STRIKE_RADIUS + HULL_RADIUS)) this.hitZeppelin(z, ZEPPELIN_LIGHTNING, undefined, z.y + HULL_UP);
    for (const x of [...this.shacks]) if (isShop(x.kind) && within(x.pos, pos, BURN_RADIUS + shackRadius(x))) this.hitShack(x, undefined);
    if (!this.world.blocked(pos)) this.glass.push({ id: this.nextGlassId++, pos: { ...pos }, until: this.time + GLASS_SECONDS });
  }

  /** Crumbles old glass, and gives glass to the living who walk over it (on foot). */
  stepGlass(this: Sim) {
    const { glass } = this;
    for (let i = glass.length - 1; i >= 0; i--) {
      const g = glass[i];
      if (g.until <= this.time) {
        glass.splice(i, 1);
        continue;
      }
      const p = this.players.find((q) => !q.ghost && !q.ride && within(q.pos, g.pos, GLASS_REACH));
      if (!p) continue;
      glass.splice(i, 1);
      const pay = this.payAt(g.pos).glass;
      this.award(p, pay);
      this.log('glass', `${p.name} picked up lightning glass (+${pay})`, 'good', [p.id], g.pos);
    }
  }

  /** Sends a storm from where it is to somewhere else, anywhere on the map (in a mixed world: in its own zone, also when kites pulled it out of there). */
  sendStorm(this: Sim, s: Storm) {
    const rng = this.stormRng;
    const from = stormPos(s, this.time);
    s.to = this.world.pointNear(rng, from, STORM_LEG_MIN, STORM_LEG_MAX, s.strip);
    s.from = from;
    s.leftAt = this.time;
    s.arrivesAt = this.time + dist(s.from, s.to) / STORMS[s.kind].speed;
  }
}
