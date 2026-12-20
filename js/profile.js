// @ts-check
import { parseTip } from "./coach.js";
import { encodeMoment, parseMoment } from "./moment.js";
/**
 * Skill profile: what kind of player you are and how you compare with today's crowd.
 * Names are original on purpose (no game-specific role names).
 */

export const PLAYER_TYPES = {
  LIGHTNING: { name: "LIGHTNING", line: "The bar turns gold and the hit is already yours." },
  SHARPSHOOTER: { name: "SHARPSHOOTER", line: "Snap, click, gone. Your flicks land." },
  SKYHAWK: { name: "SKYHAWK", line: "Once you lock on, you stay on." },
  ALLROUNDER: { name: "ALL-ROUNDER", line: "No weak spot. Every skill pulls its weight." },
};

/** Stats closer together than this count as balanced. */
export const BALANCE_SPREAD = 90;

/**
 * @param {number[]} scores last-hit, flick and track scores, each 0..1000
 */
export function playerType(scores) {
  const max = Math.max(...scores);
  const min = Math.min(...scores);
  if (max - min < BALANCE_SPREAD) return PLAYER_TYPES.ALLROUNDER;
  const i = scores.indexOf(max);
  return [PLAYER_TYPES.LIGHTNING, PLAYER_TYPES.SHARPSHOOTER, PLAYER_TYPES.SKYHAWK][i];
}

/**
 * "Top X%" for each stat among today's runs plus yours (1..100, lower is better).
 * 0 means nobody today did better (ties share the better place), so the best of the day
 * reads "Best" instead of "Top 17%" with six runs on the board.
 * Runs saved before stage scores were stored are skipped.
 * @param {number[]} scores
 * @param {{ scores?: number[] }[]} today
 */
export function statTopPct(scores, today) {
  const withScores = today.filter((e) => Array.isArray(e.scores) && e.scores.length === 3);
  return scores.map((s, i) => {
    const higher = withScores.filter((e) => /** @type {number[]} */ (e.scores)[i] > s).length;
    if (higher === 0 && withScores.length) return 0;
    return Math.max(1, Math.round(((higher + 1) / (withScores.length + 1)) * 100));
  });
}

/**
 * How a per-stat place reads on screen. The bottom half sees how many they are ahead of
 * ("Beat 36%") instead of "Top 100%", which reads like a win to some and a joke to others.
 * @param {number} pct from statTopPct, 0..100
 */
export function statText(pct) {
  if (pct === 0) return "Best";
  if (pct <= 50) return `Top ${pct}%`;
  const ahead = 100 - pct;
  // short enough to stay on one line in a result tile, like "Top 10% today"
  return ahead >= 1 ? `Beat ${ahead}%` : "Room to climb";
}

/**
 * Average stage scores of today's crowd, or null if nobody has played yet.
 * @param {{ scores?: number[] }[]} today
 */
export function crowdAverage(today) {
  const withScores = today.filter((e) => Array.isArray(e.scores) && e.scores.length === 3);
  if (withScores.length === 0) return null;
  return [0, 1, 2].map((i) => Math.round(withScores.reduce((a, e) => a + /** @type {number[]} */ (e.scores)[i], 0) / withScores.length));
}

/**
 * Where you would finish today if you keep this pace.
 * @param {number[]} doneScores stage scores so far
 * @param {number[]} todayTotals
 * @param {number} stages
 */
export function paceRank(doneScores, todayTotals, stages = 3) {
  if (doneScores.length === 0) return null;
  const projected = Math.round((doneScores.reduce((a, b) => a + b, 0) / doneScores.length) * stages);
  const rank = 1 + todayTotals.filter((t) => t > projected).length;
  return { projected, rank };
}

/**
 * Your place among today's runs (ties share the better place).
 * @param {number} total
 * @param {number[]} others today's totals before this run
 * @returns {{ place: number, of: number }}
 */
export function placeAmong(total, others) {
  return { place: 1 + others.filter((t) => t > total).length, of: others.length + 1 };
}

/**
 * The take-home card link. Data goes after "#", so it never reaches any server log.
 * @param {string} base public URL of card.html
 * @param {{ initials: string, total: number, scores: number[], place: number, of: number, statPct: number[], day: string,
 *   tip?: { code: string, n: number } | null, moment?: import("./moment.js").Moment | null, pro?: string,
 *   team?: { i: number, name: string } | null, touch?: boolean }} d
 */
export function cardUrl(base, d) {
  const p = new URLSearchParams({
    i: d.initials,
    t: String(d.total),
    s: d.scores.join("-"),
    r: String(d.place),
    n: String(d.of),
    q: d.statPct.join("-"),
    d: d.day.replaceAll("-", ""),
  });
  if (d.tip) p.set("c", `${d.tip.code}-${d.tip.n}`);
  if (d.moment && d.pro) {
    p.set("m", encodeMoment(d.moment));
    p.set("p", d.pro);
  }
  if (d.team) p.set("k", `${d.team.i}${d.team.name}`);
  if (d.touch) p.set("x", "t"); // played by finger
  return `${base}#${p.toString()}`;
}

/**
 * Read a card link back. Returns null if anything is missing or out of range.
 * @param {string} hash location.hash, with or without "#"
 */
export function parseCard(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const nums = (/** @type {string | null} */ v) => (v || "").split("-").map(Number);
  const scores = nums(p.get("s"));
  const statPct = nums(p.get("q"));
  const total = Number(p.get("t"));
  const place = Number(p.get("r"));
  const of = Number(p.get("n"));
  const initials = (p.get("i") || "").toUpperCase().replace(/[^A-Z0-9?-]/g, "").slice(0, 3);
  const dayRaw = p.get("d") || "";
  const okScore = (/** @type {number} */ n) => Number.isFinite(n) && n >= 0 && n <= 1000;
  if (scores.length !== 3 || !scores.every(okScore)) return null;
  if (statPct.length !== 3 || !statPct.every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) return null;
  if (!Number.isFinite(total) || total < 0 || total > 3000) return null;
  if (!Number.isInteger(place) || !Number.isInteger(of) || place < 1 || of < place || of > 100000) return null;
  if (!/^\d{8}$/.test(dayRaw)) return null;
  return {
    initials: initials || "---", total, scores, statPct, place, of, tip: parseTip(p.get("c")),
    moment: parseMoment(p.get("m")), pro: (p.get("p") || "").toUpperCase().replace(/[^A-Z0-9?-]/g, "").slice(0, 3),
    day: `${dayRaw.slice(0, 4)}-${dayRaw.slice(4, 6)}-${dayRaw.slice(6, 8)}`,
    team: parseTeam(p.get("k")),
    touch: p.get("x") === "t",
  };
}

/**
 * The side a fan picked, from the card link: "0SKY" is team 0 named SKY. Anything else is no team.
 * @param {string | null} raw
 * @returns {{ i: number, name: string } | null}
 */
function parseTeam(raw) {
  const m = /^([01])([A-Z0-9 ]{1,12})$/.exec(raw || "");
  return m ? { i: Number(m[1]), name: m[2].trim() || "TEAM" } : null;
}

/**
 * A score to beat before anyone has played today. Someone trying the game at home finds an empty board,
 * so the maker's own first run (normal difficulty) stands in as the bar.
 */
export const MAKER_RUN = Object.freeze({ initials: "KHW", total: 2377 });

/**
 * @param {number} total
 * @param {{ initials: string, total: number }} [maker]
 */
export function makerLine(total, maker = MAKER_RUN) {
  return total > maker.total ? `You beat the maker's ${maker.total}!` : `${maker.total - total} short of the maker's ${maker.total}.`;
}

/**
 * Human wording for a place.
 * @param {number} place
 * @param {number} of
 * @param {string} when e.g. "today" or "that day"
 */
export function placeText(place, of, when) {
  return of <= 1 ? `First player ${when}` : `#${place} of ${of} players ${when}`;
}
