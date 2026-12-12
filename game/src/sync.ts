/**
 * Sending the game state to guests compactly.
 *
 * The host turns the game into a plain JSON "wire state" (numbers rounded to hundredths), sends a guest
 * the whole of it once, and after that only what changed since the previous broadcast: for lists of
 * things with an id (players, flowers, pigeons...) the fields that changed per thing, plus which things
 * appeared or went away; for the event feed, the new events. Messages arrive reliably and in order, so a
 * guest can apply each change to its copy of the previous state.
 */

export type WireState = Record<string, unknown>;

type Key = number | string;
type Entity = Record<string, unknown>;

/**
 * A change to one list: [key, changed fields, 0] per changed thing ([key, thing, 1] for a new one),
 * removed keys, and the new order of keys when it is not "old order, then new things".
 */
interface ListDelta {
  u?: [Key, Entity, 0 | 1][];
  r?: Key[];
  o?: Key[];
}

/** In a change to an object: a field that is itself an object, changed in part. */
const NESTED = '$n';
/** In a change to an object: the fields that went away. */
const GONE = '$x';

type Part = { v: unknown } | { a: unknown[] } | ListDelta;
export type Delta = Record<string, Part>;

/** Lists that only grow at the end (only their newest items are kept): the field that numbers their items. */
const APPEND: Record<string, { by: string; keep: number }> = {
  events: { by: 'seq', keep: 20 },
  results: { by: 'gameId', keep: 5 },
};

const PRECISION = 100;
/** Numbers that change all the time but are only shown roughly: to tenths, so they change less often. */
const ROUGH = new Set(['stamina', 'senseCooldown', 'timeLeft', 'emptyTime', 'traveled']);
const r = (x: number, p: number) => (Number.isInteger(x) ? x : Math.round(x * p) / p);
function roundNumbers(k: string, v: unknown) {
  if (typeof v === 'number') return r(v, ROUGH.has(k) ? 10 : PRECISION);
  // Speed only drives the walking animation.
  if (k === 'vel' && isObj(v) && typeof v.x === 'number' && typeof v.z === 'number') return { x: r(v.x, 10), z: r(v.z, 10) };
  return v;
}

/** A plain, rounded copy of some state, as a guest will see it. */
export function toWire(state: object): WireState {
  return JSON.parse(JSON.stringify(state, roundNumbers));
}

const isObj = (x: unknown): x is Entity => !!x && typeof x === 'object' && !Array.isArray(x);
const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));
const isList = (x: unknown): x is Entity[] => Array.isArray(x) && x.every(isObj);
const keyOf = (x: Entity, i: number): Key => (typeof x.id === 'number' || typeof x.id === 'string' ? x.id : i);

/** What changed from `prev` to `cur` (both wire states). */
export function diff(prev: WireState, cur: WireState): Delta {
  const out: Delta = {};
  for (const k of Object.keys(cur)) {
    const a = prev[k];
    const b = cur[k];
    const app = APPEND[k];
    if (app && Array.isArray(a) && Array.isArray(b)) {
      const last = a.reduce((m: number, x) => Math.max(m, Number((x as Entity)[app.by]) || 0), 0);
      const fresh = b.filter((x) => Number((x as Entity)[app.by]) > last);
      if (fresh.length) out[k] = { a: fresh };
    } else if (isList(a) && isList(b)) {
      const d = diffList(a, b);
      if (d) out[k] = d;
    } else if (!same(a, b)) out[k] = { v: b };
  }
  return out;
}

/** The fields of b that differ from a; fields that are objects in both are compared field by field. */
function diffObj(a: Entity, b: Entity): Entity | null {
  const f: Entity = {};
  let changed = false;
  for (const k of Object.keys(b)) {
    const x = a[k];
    const y = b[k];
    if (x === y) continue;
    if (isObj(x) && isObj(y)) {
      const sub = diffObj(x, y);
      if (sub) {
        // In part only when that is shorter (not for small things like a position).
        const part = { [NESTED]: sub };
        f[k] = JSON.stringify(part).length < JSON.stringify(y).length ? part : y;
        changed = true;
      }
    } else if (!same(x, y)) {
      f[k] = y;
      changed = true;
    }
  }
  const gone = Object.keys(a).filter((k) => !(k in b));
  if (gone.length) {
    f[GONE] = gone;
    changed = true;
  }
  return changed ? f : null;
}

function patchObj(a: Entity, f: Entity): Entity {
  const out = { ...a };
  for (const [k, v] of Object.entries(f)) {
    if (k === GONE) continue;
    out[k] = isObj(v) && NESTED in v ? patchObj(isObj(a[k]) ? a[k] : {}, v[NESTED] as Entity) : v;
  }
  for (const k of (f[GONE] as string[] | undefined) ?? []) delete out[k];
  return out;
}

function diffList(a: Entity[], b: Entity[]): ListDelta | null {
  const before = new Map<Key, Entity>();
  a.forEach((x, i) => before.set(keyOf(x, i), x));
  const d: ListDelta = {};
  const seen = new Set<Key>();
  const added: Key[] = [];
  b.forEach((x, i) => {
    const k = keyOf(x, i);
    seen.add(k);
    const p = before.get(k);
    if (!p) {
      (d.u ??= []).push([k, x, 1]);
      added.push(k);
      return;
    }
    const f = diffObj(p, x);
    if (f) (d.u ??= []).push([k, f, 0]);
  });
  const removed = [...before.keys()].filter((k) => !seen.has(k));
  if (removed.length) d.r = removed;
  const expected = [...[...before.keys()].filter((k) => seen.has(k)), ...added];
  const order = b.map((x, i) => keyOf(x, i));
  if (expected.some((k, i) => k !== order[i])) d.o = order;
  return d.u || d.r || d.o ? d : null;
}

/** Applies a delta to a guest's copy of the state, in place. Changed things become new objects. */
export function patch(state: WireState, delta: Delta) {
  for (const [k, part] of Object.entries(delta)) {
    if ('v' in part) state[k] = part.v;
    else if ('a' in part) {
      const keep = APPEND[k]?.keep ?? 50;
      state[k] = [...((state[k] as unknown[]) ?? []), ...part.a].slice(-keep);
    } else state[k] = patchList((state[k] as Entity[]) ?? [], part as ListDelta);
  }
}

function patchList(list: Entity[], d: ListDelta): Entity[] {
  const byKey = new Map<Key, Entity>();
  list.forEach((x, i) => byKey.set(keyOf(x, i), x));
  for (const k of d.r ?? []) byKey.delete(k);
  for (const [k, f, isNew] of d.u ?? []) {
    const old = byKey.get(k);
    if (isNew || !old) byKey.set(k, f);
    else byKey.set(k, patchObj(old, f));
  }
  // Things are put back in the list's order (new ones at the end).
  const oldKeys = list.map((x, i) => keyOf(x, i));
  const had = new Set(oldKeys);
  const order = d.o ?? [...oldKeys, ...(d.u ?? []).filter(([k, , n]) => n && !had.has(k)).map(([k]) => k)];
  return order.filter((k) => byKey.has(k)).map((k) => byKey.get(k)!);
}
