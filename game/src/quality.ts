/**
 * How well a browser can host a game. The host runs the game for everyone and sends it to every guest,
 * so it needs a steady frame rate, a visible tab (browsers stop animating hidden tabs, which would
 * freeze the game for everyone), a fast machine and a good connection.
 */

/** What a browser reports about itself, about every two seconds. */
export interface HostStats {
  /** Frames per second, averaged. */
  fps: number;
  /** The tab is in the background. */
  hidden: boolean;
  cores: number;
  /** A phone or tablet (a coarse pointer and no hover). */
  mobile: boolean;
  /** Estimated download speed in Mbit/s, when the browser tells (Chrome caps it at 10). */
  downlink?: number;
  /** On mobile data. */
  cellular?: boolean;
}

/** What the host knows about a possible next host. */
export interface Candidate extends HostStats {
  /** Round trip to the current host, in ms (for the host itself: the median of its guests'). */
  rtt: number;
  /** Seconds it has been in the game. */
  age: number;
  /** 0..1: how badly its upload kept up when it hosted before (0: fine or never hosted). */
  trouble: number;
}

let fps = 60;
/** Called every frame, to keep the frame rate average. */
export function frameTick(dt: number) {
  if (dt > 0 && dt < 1) fps += (1 / dt - fps) * Math.min(1, dt * 2);
}

export function localStats(): HostStats {
  const nav = navigator as Navigator & { connection?: { downlink?: number; type?: string; effectiveType?: string } };
  const conn = nav.connection;
  return {
    fps: Math.round(fps),
    hidden: typeof document !== 'undefined' && document.hidden,
    cores: nav.hardwareConcurrency || 4,
    mobile: typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (hover: none)').matches,
    ...(conn?.downlink !== undefined ? { downlink: conn.downlink } : {}),
    ...(conn?.type === 'cellular' || /^(slow-)?2g|3g$/.test(conn?.effectiveType ?? '') ? { cellular: true } : {}),
  };
}

/** Higher is better; 0 means it cannot host now. */
export function hostScore(c: Candidate): number {
  if (c.hidden) return 0;
  const frames = Math.min(60, Math.max(0, c.fps)) / 60;
  const cpu = 0.5 + Math.min(8, c.cores) / 16;
  const latency = 1 / (1 + Math.max(0, c.rtt) / 150);
  const net = (c.downlink !== undefined ? 0.6 + Math.min(10, c.downlink) / 25 : 0.85) * (c.cellular ? 0.4 : 1);
  const device = c.mobile ? 0.5 : 1;
  // Someone who just arrived may leave again soon.
  const settled = c.age < 30 ? 0.7 : 1;
  return frames * frames * cpu * latency * net * device * settled * (1 - 0.8 * Math.min(1, c.trouble));
}

/** The order in which guests would take over, best first. */
export function succession(candidates: Map<string, Candidate>): string[] {
  return [...candidates.entries()]
    .map(([id, c]) => [id, hostScore(c)] as const)
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

/** Better by this factor, for a while, before the game moves to another host (switching costs a short pause). */
export const SWITCH_FACTOR = 1.5;
/** Seconds between planned host switches, at least. */
export const SWITCH_COOLDOWN = 90;
