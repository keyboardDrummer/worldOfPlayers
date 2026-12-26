/**
 * The upkeep of waypoints (its numbers are in ../../buildings/waypoint.ts). Anyone alive can put coins in one, as many as they
 * like. Every tick of UPKEEP_EVERY one coin is used, of a random player who still has some in it. When nothing is left the
 * waypoint falls apart. Whatever way it goes, everyone gets back what was not used of theirs.
 */
import { dist, Rng, within } from '../math';
import { Donation, isDonation } from '../monuments';
import {
  Shack,
  UPKEEP_EVERY,
  UPKEEP_REACH,
  UPKEEP_WARNING,
} from '../shacks';
import type { Sim } from '../sim';
import { OnSim } from './onSim';
import type { Player } from './types';

/** Coins in a waypoint that have not been used yet. */
export const upkeepIn = (s: Shack) => (s.upkeep ?? []).reduce((sum, d) => sum + d.coins, 0);
const nameOf = (s: Shack) => (s.owner < 0 ? 'an old waypoint' : `${s.ownerName}'s waypoint`);

export class WaypointRules extends OnSim {
  static readonly orders = {
    payUpkeep: (x: unknown) => (isDonation(x) ? { to: x.to, amount: x.amount } : undefined),
  };

  upkeepRng!: Rng;

  /** Its own random numbers, so that upkeep changes nothing else in a game. */
  setUpUpkeep(this: Sim, seed: number) {
    this.upkeepRng = new Rng(seed * 49979687 + 17);
  }

  /** The waypoint a living player on foot stands at, if any: the nearest. */
  waypointBy(this: Sim, p: Player): Shack | undefined {
    if (p.ghost || p.ride) return undefined;
    let best: Shack | undefined;
    for (const s of this.shacks) if (s.upkeepAt !== undefined && within(s.pos, p.pos, UPKEEP_REACH) && (!best || dist(s.pos, p.pos) < dist(best.pos, p.pos))) best = s;
    return best;
  }

  /** How long a waypoint stands with what is in it now (seconds). */
  upkeepLeft(this: Sim, s: Shack): number {
    return Math.max(0, (s.upkeepAt ?? Infinity) - this.time) + upkeepIn(s) * UPKEEP_EVERY;
  }

  /** p puts coins in the waypoint they stand at, for its upkeep. */
  payUpkeep(this: Sim, p: Player, d: Donation) {
    const s = this.waypointBy(p);
    if (!isDonation(d) || !s || s.id !== d.to || p.coins < d.amount) return;
    p.coins -= d.amount;
    const mine = s.upkeep?.find((x) => x.id === p.id);
    // (A new list each time: guests are sent what changed.)
    s.upkeep = mine ? s.upkeep!.map((x) => (x === mine ? { ...x, coins: x.coins + d.amount } : x)) : [...(s.upkeep ?? []), { id: p.id, name: p.name, coins: d.amount }];
    this.log('upkeep', `${p.name} paid ${d.amount} coins of upkeep for ${s.owner === p.id ? 'their own waypoint' : nameOf(s)}`, 'good', [p.id, s.owner], s.pos);
  }

  stepUpkeep(this: Sim) {
    for (const s of [...this.shacks]) {
      if (s.upkeepAt === undefined) continue;
      if (this.time >= s.upkeepAt) {
        if (!s.upkeep?.length) {
          this.shacks.splice(this.shacks.indexOf(s), 1);
          const name = nameOf(s);
          this.log('upkeepOut', `${name[0].toUpperCase()}${name.slice(1)} fell apart: its upkeep ran out`, 'bad', [s.owner], s.pos);
          continue;
        }
        const from = this.upkeepRng.pick(s.upkeep);
        s.upkeep = s.upkeep.map((x) => (x === from ? { ...x, coins: x.coins - 1 } : x)).filter((x) => x.coins > 0);
        s.upkeepAt += UPKEEP_EVERY;
      }
      // Its owner and whoever paid for it hear about it once, each time it nearly runs out.
      const low = this.upkeepLeft(s) <= UPKEEP_WARNING;
      if (low && !s.upkeepLow) {
        s.upkeepLow = true;
        this.log('upkeepLow', `The upkeep of ${nameOf(s)} is about to run out`, 'bad', [...new Set([s.owner, ...(s.upkeep ?? []).map((x) => x.id)])], s.pos);
      } else if (!low && s.upkeepLow) delete s.upkeepLow;
    }
  }

  /** A waypoint came down: everyone gets back what was not used of theirs. */
  returnUpkeep(this: Sim, s: Shack) {
    for (const d of s.upkeep ?? []) {
      const p = this.player(d.id);
      if (!p) continue;
      p.coins += d.coins;
      this.log('upkeepBack', `${p.name} got back ${d.coins} coins of upkeep`, 'info', [p.id], s.pos);
    }
    delete s.upkeep;
  }

  /** Coins of p's in waypoints that have not been used yet. */
  upkeepOf(this: Sim, p: Player): number {
    return this.shacks.reduce((sum, s) => sum + (s.upkeep?.find((d) => d.id === p.id)?.coins ?? 0), 0);
  }

  /** p leaves the game: they take what was not used of theirs along. */
  leaveUpkeep(this: Sim, p: Player) {
    p.coins += this.upkeepOf(p);
    for (const s of this.shacks) if (s.upkeep) s.upkeep = s.upkeep.filter((d) => d.id !== p.id);
  }
}
