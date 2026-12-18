// @ts-check
/**
 * Race today's leader. The run that holds today's #1 spot is kept as a ghost:
 * when each last hit and each flick hit landed, and its crosshair path in the track stage.
 * Everyone plays the same course on a given day, so the ghost lines up with your run.
 */

export const GHOST_KEY = "skylimit.ghost.v2";
/** The guest pro's run in Beat the Pro mode, kept apart from the daily leader. */
export const PRO_GHOST_KEY = "skylimit.proghost.v1";
/** Track-stage crosshair samples per second. */
export const GHOST_HZ = 30;

/**
 * @typedef {{ day: string, seed: number, hard: boolean, id: string, initials: string, total: number,
 *   lastHits: number[], flickHits: number[], track: number[], pro?: boolean,
 *   trackWidth?: number, trackHeight?: number, trackDurationMs?: number }} Ghost
 * track is flat: [ms, x, y, ms, x, y, ...] with x and y in 0..1000 of the screen size.
 */

/**
 * Whether a recording used the same Track duration as the current run. Older ghosts are 25 seconds.
 * @param {Ghost | null} ghost
 * @param {number} durationMs
 */
export function matchesTrackDuration(ghost, durationMs) {
  return !!ghost && (ghost.trackDurationMs === undefined ? 25000 : ghost.trackDurationMs) === durationMs;
}

/** @typedef {{ id: string, total: number, day: string, hard?: boolean, daily?: boolean, pro?: boolean } | null} ReplayEntry */

/**
 * Pick the current board leader's ghost, or the pro recording on a Beat the Pro day.
 * A replay is only safe when its stored identity and course match the selected score.
 * @param {{ leader: ReplayEntry, pro: ReplayEntry, proDay: boolean, leaderGhost: Ghost | null,
 *   proGhost: Ghost | null, day: string, seed: number, hard: boolean, daily: boolean }} o
 * @returns {Ghost | null}
 */
export function selectReplayGhost(o) {
  if (!o.daily) return null;
  const entry = o.proDay ? o.pro : o.leader;
  const ghost = o.proDay ? o.proGhost : o.leaderGhost;
  if (!entry || !ghost || entry.day !== o.day) return null;
  if ((entry.hard === true) !== o.hard || (entry.daily !== false) !== o.daily) return null;
  if (entry.id !== ghost.id || entry.total !== ghost.total || ghost.day !== o.day || ghost.seed !== o.seed) return null;
  if (ghost.hard !== o.hard || (o.proDay && (entry.pro !== true || ghost.pro !== true))) return null;
  if (!Array.isArray(ghost.track) || ghost.track.length < 6 || ghost.track.length % 3 !== 0) return null;
  if ((ghost.trackWidth === undefined) !== (ghost.trackHeight === undefined)) return null;
  if (ghost.trackWidth !== undefined && (!Number.isFinite(ghost.trackWidth) || ghost.trackWidth <= 0 || ghost.trackWidth > 10000)) return null;
  if (ghost.trackHeight !== undefined && (!Number.isFinite(ghost.trackHeight) || ghost.trackHeight <= 0 || ghost.trackHeight > 10000)) return null;
  if (ghost.trackDurationMs !== undefined && (!Number.isFinite(ghost.trackDurationMs) || ghost.trackDurationMs <= 0 || ghost.trackDurationMs > 120000)) return null;
  for (let i = 0; i < ghost.track.length; i += 3) {
    const [ms, x, y] = ghost.track.slice(i, i + 3);
    if (!Number.isFinite(ms) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (ms < 0 || (i > 0 && ms <= ghost.track[i - 3]) || x < 0 || x > 1000 || y < 0 || y > 1000) return null;
  }
  return ghost;
}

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
 * How many hits (last hits or flick hits) the ghost had landed by a time in a stage.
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
  /**
   * @param {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} kv
   * @param {string} [key]
   */
  constructor(kv, key = GHOST_KEY) {
    this.kv = kv;
    this.key = key;
  }

  /** @param {Ghost} ghost */
  save(ghost) {
    try {
      this.kv.setItem(this.key, JSON.stringify(ghost));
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
      const g = JSON.parse(this.kv.getItem(this.key) || "null");
      if (!g || g.day !== day || g.seed !== seed || g.hard !== hard) return null;
      if (!Array.isArray(g.lastHits) || !Array.isArray(g.flickHits) || !Array.isArray(g.track)) return null;
      return g;
    } catch {
      return null;
    }
  }

  clear() {
    try {
      this.kv.removeItem(this.key);
    } catch {
      // Storage full or unavailable: the game goes on without clearing the ghost.
    }
  }
}
