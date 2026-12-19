// @ts-check
/**
 * One coaching tip per run, read from what the player actually did.
 * The tip is stored as a short code plus a number so it fits in the take-home card link.
 */

/** @typedef {{ code: string, n: number }} Tip */

const DIRS = { right: "to the right of", left: "to the left of", low: "below", high: "above" };

/** Tip codes and their wording. */
export const TIPS = {
  early: (/** @type {number} */ n) => `You clicked ${n} drones before their bar turned gold (−30 each). Wait for the gold.`,
  slow: (/** @type {number} */ n) => `Your last hits came ${n} ms after the gold. Rest your crosshair on the lowest bar so you only have to click.`,
  lost: (/** @type {number} */ n) => `The lane took ${n} drones before you did. Watch the lowest bars, not the newest drone.`,
  ally: (/** @type {number} */ n) => `You hit ${n} allies with their hands up (−60 each). Check the shape first: only the spiky monsters are targets.`,
  right: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.right} the monster. Stop the flick a little sooner.`,
  left: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.left} the monster. Stop the flick a little sooner.`,
  low: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.low} the monster. Lift your aim a touch.`,
  high: (/** @type {number} */ n) => `${n} of your misses landed ${DIRS.high} the monster. Drop your aim a touch.`,
  escape: (/** @type {number} */ n) => `${n} monsters got away. Click on first sight and correct as you go.`,
  trail: (/** @type {number} */ n) => `You trailed the ship ${n}% of the time. Aim where it is going, not where it is.`,
  over: (/** @type {number} */ n) => `You ran past the ship ${n}% of the time. Ease off through the turns.`,
  clean: (/** @type {number} */ _n) => `Clean run on every stage. Only speed is left, and the course stays the same all day.`,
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
 * @param {any} r last-hit stage result
 * @returns {Tip | null}
 */
function lastHitTip(r) {
  if (!r) return null;
  if (r.falseStarts >= 2) return { code: "early", n: r.falseStarts };
  const windows = (r.cs || 0) + (r.lost || 0);
  if (windows > 0 && r.lost / windows >= 0.25) return { code: "lost", n: r.lost };
  if (r.medianMs >= 380) return { code: "slow", n: Math.round(r.medianMs) };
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
 * @param {{ scores: number[], lasthit: any, flick: any, track: any }} s run summary
 * @returns {Tip}
 */
export function coachTip(s) {
  const finders = [() => lastHitTip(s.lasthit), () => flickTip(s.flick), () => trackTip(s.track)];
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
