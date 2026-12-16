// @ts-check
/**
 * One coaching tip per run, read from what the player actually did.
 * The tip is stored as a short code plus a number so it fits in the take-home card link.
 */

/** @typedef {{ code: string, n: number }} Tip */

const DIRS = { right: "to the right of", left: "to the left of", low: "below", high: "above" };

/** Tip codes and their wording. */
export const TIPS = {
  early: (/** @type {number} */ n) => `${n} early clicks added ${n * 40} ms. Keep still until the sky turns coral.`,
  slow: (/** @type {number} */ n) => `Your reaction median was ${n} ms. Watch the whole sky, not one spot, and click on the first change.`,
  uneven: (/** @type {number} */ n) => `Your reaction times spread over ${n} ms. The same grip on every trial steadies them.`,
  ally: (/** @type {number} */ n) => `You hit ${n} round blue allies (−60 each). Check the shape first: only diamonds are targets.`,
  right: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.right} the diamond. Stop the flick a little sooner.`,
  left: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.left} the diamond. Stop the flick a little sooner.`,
  low: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.low} the diamond. Lift your aim a touch.`,
  high: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.high} the diamond. Drop your aim a touch.`,
  escape: (/** @type {number} */ n) => `${n} diamonds got away. Click on first sight and correct as you go.`,
  trail: (/** @type {number} */ n) => `You trailed the glider ${n}% of the time. Aim where it is going, not where it is.`,
  over: (/** @type {number} */ n) => `You ran past the glider ${n}% of the time. Ease off through the turns.`,
  clean: (/** @type {number} */ _n) => `Clean run on every stage. Now beat today's #1 on the same course.`,
};

/**
 * @param {Tip | null} tip
 * @returns {string}
 */
export function tipText(tip) {
  if (!tip) return "";
  const f = Reflect.get(TIPS, tip.code);
  return typeof f === "function" ? f(tip.n) : "";
}

/**
 * @param {any} r reaction stage result
 * @returns {Tip | null}
 */
function reactionTip(r) {
  if (!r) return null;
  if (r.falseStarts >= 2) return { code: "early", n: r.falseStarts };
  const times = (r.times || []).filter((/** @type {number} */ t) => t < 1000);
  if (times.length >= 3) {
    const spread = Math.round(Math.max(...times) - Math.min(...times));
    if (spread >= 160) return { code: "uneven", n: spread };
  }
  if (r.medianMs >= 300) return { code: "slow", n: Math.round(r.medianMs) };
  return null;
}

/**
 * @param {any} f flick stage result
 * @returns {Tip | null}
 */
function flickTip(f) {
  if (!f) return null;
  if (f.allyHits >= 2) return { code: "ally", n: f.allyHits };
  const offs = /** @type {number[][]} */ (f.missOffsets || []);
  if (offs.length >= 3) {
    const mx = offs.reduce((a, o) => a + o[0], 0) / offs.length;
    const my = offs.reduce((a, o) => a + o[1], 0) / offs.length;
    if (Math.max(Math.abs(mx), Math.abs(my)) >= 0.4) {
      const code = Math.abs(mx) >= Math.abs(my) ? (mx > 0 ? "right" : "left") : (my > 0 ? "low" : "high");
      const n = offs.filter((o) => (code === "right" ? o[0] > 0 : code === "left" ? o[0] < 0 : code === "low" ? o[1] > 0 : o[1] < 0)).length;
      return { code, n };
    }
  }
  const escaped = (f.spawned || 0) - (f.hits || 0);
  if (f.spawned > 0 && escaped / f.spawned >= 0.25) return { code: "escape", n: escaped };
  return null;
}

/**
 * @param {any} t track stage result
 * @returns {Tip | null}
 */
function trackTip(t) {
  if (!t || !t.totalMs) return null;
  const behind = Math.round((100 * (t.behindMs || 0)) / t.totalMs);
  const ahead = Math.round((100 * (t.aheadMs || 0)) / t.totalMs);
  if (behind >= 15 && behind >= ahead) return { code: "trail", n: behind };
  if (ahead >= 15) return { code: "over", n: ahead };
  return null;
}

/**
 * Pick the tip for the player's weakest stage that has something specific to say.
 * @param {{ scores: number[], reaction: any, flick: any, track: any }} s run summary
 * @returns {Tip}
 */
export function coachTip(s) {
  const finders = [() => reactionTip(s.reaction), () => flickTip(s.flick), () => trackTip(s.track)];
  const order = [0, 1, 2].sort((a, b) => s.scores[a] - s.scores[b]);
  for (const i of order) {
    const tip = finders[i]();
    if (tip) return tip;
  }
  return { code: "clean", n: 0 };
}

/**
 * Parse a tip from a card link value like "trail-34".
 * @param {string | null} v
 * @returns {Tip | null}
 */
export function parseTip(v) {
  const m = /^([a-z]+)-(\d{1,5})$/.exec(v || "");
  if (!m || !Object.prototype.hasOwnProperty.call(TIPS, m[1])) return null;
  return { code: m[1], n: Number(m[2]) };
}
