/**
 * Running a shop: setting its prices (the numbers are in ../shops.ts), and its upkeep (those are in ../../buildings/building.ts).
 * The upkeep comes straight out of the owner's pocket, wherever they are, also as a ghost. When they cannot pay they are warned, and
 * the shop falls apart after SHOP_GRACE unless they have the coins by then. Shops that belong to nobody have no upkeep.
 */
import {
  isShop,
  shackSpec,
  SHOP_GRACE,
  SHOP_UPKEEP,
  SHOP_UPKEEP_EVERY,
} from '../shacks';
import { cleanLevel, priceAt } from '../shops';
import type { Sim } from '../sim';
import { OnSim } from './onSim';
import type { Player } from './types';

export class ShopRules extends OnSim {
  static readonly orders = {
    setPrice: (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined),
  };

  /** What something costs at the shop p stands at, if it usually costs this much. */
  askedPrice(this: Sim, p: Player, list: number): number {
    return priceAt(list, this.shackAt(p)?.price ?? 1);
  }

  /** The owner of a shop, standing at it, sets its prices: this many times the usual ones. */
  setPrice(this: Sim, p: Player, level: number) {
    const s = this.shackAt(p);
    if (s && s.owner === p.id && !p.ghost) s.price = cleanLevel(s.kind, level);
  }

  stepShopUpkeep(this: Sim) {
    for (const s of [...this.shacks]) {
      if (!isShop(s.kind) || s.owner < 0 || this.time < (s.dueAt ?? Infinity)) continue;
      // (An owner who left the game cannot pay either.)
      const owner = this.player(s.owner);
      if (owner && owner.coins >= SHOP_UPKEEP) {
        owner.coins -= SHOP_UPKEEP;
        s.dueAt = this.time + SHOP_UPKEEP_EVERY;
        delete s.fallsAt;
        continue;
      }
      const name = `${s.ownerName}'s ${shackSpec(s.kind).name.toLowerCase()}`;
      if (s.fallsAt === undefined) {
        s.fallsAt = this.time + SHOP_GRACE;
        this.log('upkeepLow', `${name} falls apart in ${SHOP_GRACE} s: there are no ${SHOP_UPKEEP} coins for its upkeep`, 'bad', [s.owner], s.pos);
      } else if (this.time >= s.fallsAt) {
        this.shacks.splice(this.shacks.indexOf(s), 1);
        this.log('upkeepOut', `${name} fell apart: its upkeep was not paid`, 'bad', [s.owner], s.pos);
      }
    }
  }
}
