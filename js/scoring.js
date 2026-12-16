// @ts-check
/** Pure scoring rules. Every stage is worth 0..1000, so a run is worth 0..3000. */

export const STAGE_MAX = 1000;

/** Reaction times at or below this get full marks (ms). */
export const REACTION_BEST_MS = 160;
/** Reaction times at or above this get zero (ms). */
export const REACTION_WORST_MS = 520;
/** Each false start adds this much to the median before scoring (ms). */
export const FALSE_START_PENALTY_MS = 40;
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
 * @param {{ times: number[], falseStarts: number }} r
 * @returns {{ score: number, medianMs: number }}
 */
export function reactionScore(r) {
  if (r.times.length === 0) return { score: 0, medianMs: NaN };
  const med = median(r.times);
  const effective = med + r.falseStarts * FALSE_START_PENALTY_MS;
  const t = (REACTION_WORST_MS - effective) / (REACTION_WORST_MS - REACTION_BEST_MS);
  return { score: Math.round(clamp(t, 0, 1) * STAGE_MAX), medianMs: Math.round(med) };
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
 * Share of earlier scores that this score beats (0..100). Ties do not count as beaten.
 * @param {number} total
 * @param {number[]} others
 */
export function percentBeaten(total, others) {
  if (others.length === 0) return 100;
  const beaten = others.filter((s) => s < total).length;
  return Math.round((beaten / others.length) * 100);
}
