// @ts-check
/** Pure scoring rules. Every stage is worth 0..1000, so a run is worth 0..3000. */

export const STAGE_MAX = 1000;

/** Last hit: a drone is finishable once its health is at or below this (percent). */
export const LAST_HIT_DAMAGE = 24;
/** Last-hit reaction at or below this gets full speed marks (ms). */
export const LAST_HIT_BEST_MS = 180;
/** Last-hit reaction at or above this gets no speed marks (ms). */
export const LAST_HIT_WORST_MS = 700;
/** Clicking a drone before its bar turns gold costs this many points. */
export const EARLY_CLICK_PENALTY = 30;
/** Hitting a friendly (blue) target in the flick stage costs this many points. */
export const ALLY_HIT_PENALTY = 60;

/**
 * @param {number} v
 * @param {number} lo
 * @param {number} hi
 */
export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** @param {number[]} values */
export function median(values) {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Last-hit stage: share of gold windows you took, weighted by how fast you took them.
 * @param {{ times: number[], falseStarts: number, lost: number }} r
 * times = reaction of each last hit, lost = drones the lane took before you did
 * @returns {{ score: number, medianMs: number, csRate: number }}
 */
export function lastHitScore(r) {
  const windows = r.times.length + r.lost;
  const csRate = windows === 0 ? 0 : r.times.length / windows;
  if (r.times.length === 0) return { score: 0, medianMs: NaN, csRate };
  const med = median(r.times);
  const speed = clamp((LAST_HIT_WORST_MS - med) / (LAST_HIT_WORST_MS - LAST_HIT_BEST_MS), 0, 1);
  const raw = STAGE_MAX * csRate * (0.6 + 0.4 * speed) - r.falseStarts * EARLY_CLICK_PENALTY;
  return { score: Math.round(clamp(raw, 0, STAGE_MAX)), medianMs: Math.round(med), csRate };
}

/**
 * @param {{ hits: number, misses: number, allyHits: number, spawned: number }} f
 * spawned = enemy targets shown; misses = clicks on empty sky
 * @returns {{ score: number, accuracy: number, hitRate: number }}
 */
export function flickScore(f) {
  const clicks = f.hits + f.misses + f.allyHits;
  const accuracy = clicks === 0 ? 0 : f.hits / clicks;
  const hitRate = f.spawned === 0 ? 0 : f.hits / f.spawned;
  const raw = STAGE_MAX * hitRate * (0.5 + 0.5 * accuracy) - f.allyHits * ALLY_HIT_PENALTY;
  return { score: Math.round(clamp(raw, 0, STAGE_MAX)), accuracy, hitRate };
}

/**
 * @param {{ onMs: number, totalMs: number }} t
 * @returns {{ score: number, ratio: number }}
 */
export function trackScore(t) {
  const ratio = t.totalMs <= 0 ? 0 : clamp(t.onMs / t.totalMs, 0, 1);
  return { score: Math.round(ratio * STAGE_MAX), ratio };
}

export const RANKS = [
  { min: 2500, name: "ORBIT", blurb: "Above the weather. Pro-level hands." },
  { min: 2000, name: "STRATOSPHERE", blurb: "Sharp, fast and calm under pressure." },
  { min: 1500, name: "JETSTREAM", blurb: "Quick hands. A few more reps and you fly." },
  { min: 900, name: "NIMBUS", blurb: "Solid run. The sky is opening up." },
  { min: 0, name: "CUMULUS", blurb: "Warm-up done. Try once more." },
];

/** @param {number} total */
export function rankFor(total) {
  return RANKS.find((r) => total >= r.min) ?? RANKS[RANKS.length - 1];
}

/**
 * What to aim for next, under the score on the result screen: points to the next rank, or the
 * top rank's line once there is nothing above it.
 * @param {number} total
 */
export function nextRankText(total) {
  const i = RANKS.indexOf(rankFor(total));
  if (i <= 0) return RANKS[0].blurb;
  const next = RANKS[i - 1];
  return `${next.min - total} more to ${next.name}`;
}

/**
 * Share of earlier scores that this score beats (0..100). Ties do not count as beaten.
 * @param {number} total
 * @param {number[]} others
 */
export function percentBeaten(total, others) {
  if (others.length === 0) return 100;
  const beaten = others.filter((s) => s < total).length;
  return Math.round((beaten / others.length) * 100);
}
