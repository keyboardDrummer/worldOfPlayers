import { Wardrobe, sanitizeWardrobe } from './sim/cosmetics';
import { Player } from './sim/sim';

/**
 * Your coins and clothes are kept in this browser between games, so what you
 * buy stays yours. (There is no server: clearing the site's data resets it.)
 */
const KEY = 'wop-wardrobe';

export function loadWardrobe(): Wardrobe {
  try {
    return sanitizeWardrobe(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return sanitizeWardrobe(null);
  }
}

let lastSaved = '';

/** Saves the player's coins and clothes when they changed. */
export function saveWardrobe(p: Player) {
  const json = JSON.stringify({ coins: p.coins, owned: p.owned, outfit: p.outfit } satisfies Wardrobe);
  if (json === lastSaved) return;
  lastSaved = json;
  try {
    localStorage.setItem(KEY, json);
  } catch {
    /* storage can be blocked; the wardrobe then lasts only this game */
  }
}
