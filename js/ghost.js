// @ts-check
/**
 * Race today's leader. The run that holds today's #1 spot is kept as a ghost:
 * its reaction times, when each flick hit landed, and its crosshair path in the track stage.
 * Everyone plays the same course on a given day, so the ghost lines up with your run.
 */

export const GHOST_KEY = "skylimit.ghost.v1";
/** Track-stage crosshair samples per second. */
export const GHOST_HZ = 30;

/**
 * @typedef {{ day: string, seed: number, hard: boolean, id: string, initials: string, total: number,
 *   reaction: number[], flickHits: number[], track: number[] }} Ghost
 * track is flat: [ms, x, y, ms, x, y, ...] with x and y in 0..1000 of the screen size.
 */

/** Collects the track-stage path while a run is played. */
export class GhostRecorder {
  constructor() {
    /** @type {number[]} */
    this.track = [];
    this.lastAt = -Infinity;
  }

  /**
   * @param {number} stageMs time since the track stage started
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   */
  sample(stageMs, x, y, w, h) {
    if (stageMs - this.lastAt < 1000 / GHOST_HZ) return;
    this.lastAt = stageMs;
    const q = (/** @type {number} */ v, /** @type {number} */ size) => Math.round(Math.min(1, Math.max(0, v / size)) * 1000);
    this.track.push(Math.round(stageMs), q(x, w), q(y, h));
  }
}

/**
 * Crosshair position of the ghost at a time in the track stage, in pixels.
 * @param {number[]} track flat [ms, x, y, ...]
 * @param {number} ms
 * @param {number} w
 * @param {number} h
 * @returns {{ x: number, y: number } | null}
 */
export function ghostPos(track, ms, w, h) {
  const n = track.length / 3;
  if (n < 1 || ms < track[0] || ms > track[(n - 1) * 3]) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid * 3] <= ms) lo = mid; else hi = mid;
  }
  const t0 = track[lo * 3], t1 = track[hi * 3];
  const k = t1 > t0 ? (ms - t0) / (t1 - t0) : 0;
  const x = track[lo * 3 + 1] + (track[hi * 3 + 1] - track[lo * 3 + 1]) * k;
  const y = track[lo * 3 + 2] + (track[hi * 3 + 2] - track[lo * 3 + 2]) * k;
  return { x: (x / 1000) * w, y: (y / 1000) * h };
}

/**
 * How many flick hits the ghost had landed by a time in the flick stage.
 * @param {number[]} hits ms from stage start, ascending
 * @param {number} ms
 */
export function ghostHitsBy(hits, ms) {
  let n = 0;
  while (n < hits.length && hits[n] <= ms) n++;
  return n;
}

/** Keeps today's leader ghost in browser storage. */
export class GhostStore {
  /** @param {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} kv */
  constructor(kv) {
    this.kv = kv;
  }

  /** @param {Ghost} ghost */
  save(ghost) {
    try {
      this.kv.setItem(GHOST_KEY, JSON.stringify(ghost));
    } catch {
      // Storage full: the race is a bonus, the game goes on without it.
    }
  }

  /**
   * The ghost for this day, course and difficulty, if there is one.
   * @param {string} day
   * @param {number} seed
   * @param {boolean} hard
   * @returns {Ghost | null}
   */
  load(day, seed, hard) {
    try {
      const g = JSON.parse(this.kv.getItem(GHOST_KEY) || "null");
      if (!g || g.day !== day || g.seed !== seed || g.hard !== hard) return null;
      if (!Array.isArray(g.reaction) || !Array.isArray(g.flickHits) || !Array.isArray(g.track)) return null;
      return g;
    } catch {
      return null;
    }
  }

  clear() {
    this.kv.removeItem(GHOST_KEY);
  }
}
