// @ts-check
import { ghostHitsBy } from "./ghost.js";

/**
 * Beat the Pro: most fans lose to the pro overall, so the result screen and the phone card
 * find the one moment where the fan was better. Stored as a short code so it fits the card link.
 */

/** @typedef {{ code: "stage" | "lead" | "streak", a: number, b: number, c: number }} Moment */

const STAGE_NAMES = ["Last Hit", "Flick", "Track"];

/**
 * @param {{ scores: number[], lastHits: number[], flickHits: number[], streakMs: number }} fan
 * @param {{ scores: number[], lastHits: number[], flickHits: number[] }} pro
 * @returns {Moment | null}
 */
export function beatMoment(fan, pro) {
  // 1. A whole stage won, the widest margin first.
  let stage = -1, margin = 0;
  for (let i = 0; i < 3; i++) {
    const m = (fan.scores[i] ?? 0) - (pro.scores[i] ?? 0);
    if (m > margin) { margin = m; stage = i; }
  }
  if (stage >= 0) return { code: "stage", a: stage, b: fan.scores[stage], c: pro.scores[stage] };
  // 2. A lead in hits at some point of Last Hit or Flick, on the same course at the same moment.
  /** @type {Moment | null} */
  let lead = null;
  [[fan.lastHits, pro.lastHits], [fan.flickHits, pro.flickHits]].forEach(([mine, theirs], i) => {
    mine.forEach((t, k) => {
      const ahead = k + 1 - ghostHitsBy(theirs, t);
      if (ahead > 0 && (!lead || ahead > lead.b)) lead = { code: "lead", a: i, b: ahead, c: Math.max(1, Math.round(t / 1000)) };
    });
  });
  const streak = Math.round(fan.streakMs / 100); // tenths of a second
  /** @type {Moment | null} */
  const glued = streak >= 15 ? { code: "streak", a: streak, b: 0, c: 0 } : null;
  const l = /** @type {Moment | null} */ (lead);
  if (l && l.b >= 2) return l;
  if (glued && glued.a >= 30) return glued;
  return l ?? glued;
}

/**
 * @param {Moment | null} m
 * @param {string} who e.g. "PRO ABC"
 */
export function momentText(m, who) {
  if (!m) return "";
  if (m.code === "stage") return `You beat ${who} at ${STAGE_NAMES[m.a]}: ${m.b} to ${m.c}.`;
  if (m.code === "lead") {
    const unit = m.a === 0 ? "CS" : m.b === 1 ? "hit" : "hits";
    return `${m.c} s into ${STAGE_NAMES[m.a]} you were ${m.b} ${unit} ahead of ${who}.`;
  }
  return `You stayed on ${who}'s hand for ${(m.a / 10).toFixed(1)} s straight.`;
}

/**
 * The same moment without the pro's name, for the card line that already starts with it.
 * @param {Moment | null} m
 */
export function momentShort(m) {
  if (!m) return "";
  if (m.code === "stage") return `won ${STAGE_NAMES[m.a]}, ${m.b} to ${m.c}.`;
  if (m.code === "lead") return `${m.b} ${m.a === 0 ? "CS" : m.b === 1 ? "hit" : "hits"} ahead, ${m.c} s into ${STAGE_NAMES[m.a]}.`;
  return `${(m.a / 10).toFixed(1)} s straight on the pro's hand.`;
}

/** @param {Moment} m */
export function encodeMoment(m) {
  return `${m.code}-${m.a}-${m.b}-${m.c}`;
}

/**
 * @param {string | null} s
 * @returns {Moment | null}
 */
export function parseMoment(s) {
  const [code, ...rest] = (s || "").split("-");
  const [a, b, c] = rest.map(Number);
  if (rest.length !== 3 || ![a, b, c].every((n) => Number.isInteger(n) && n >= 0 && n <= 3000)) return null;
  if (code === "stage" && a <= 2 && b <= 1000 && c <= 1000) return { code, a, b, c };
  if (code === "lead" && a <= 1 && b >= 1 && b <= 200 && c >= 1 && c <= 120) return { code, a, b, c };
  if (code === "streak" && a >= 1 && a <= 1200) return { code, a, b, c };
  return null;
}
