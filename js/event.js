// @ts-check
/**
 * Booth event modes, set from the operator menu and kept on the booth PC:
 * - Beat the Pro: a guest pro (or a staff member) plays one run, and every fan after that races their ghost.
 * - Team battle: each player picks one of two sides when saving, and the second screen shows the team averages.
 */

export const EVENT_KEY = "skylimit.event.v1";

/** @typedef {{ proArmed: boolean, teamsOn: boolean, teams: [string, string] }} EventSettings */

/** @returns {EventSettings} */
export function defaultEvent() {
  return { proArmed: false, teamsOn: false, teams: ["SKY", "STORM"] };
}

/**
 * Team names shown on a public screen: short, plain letters and digits.
 * @param {string} raw
 * @param {string} fallback
 */
export function cleanTeamName(raw, fallback) {
  const name = String(raw || "").toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim().slice(0, 12);
  return name || fallback;
}

/**
 * @param {{ getItem(k: string): string | null }} kv
 * @returns {EventSettings}
 */
export function loadEvent(kv) {
  const d = defaultEvent();
  try {
    const v = JSON.parse(kv.getItem(EVENT_KEY) || "null");
    if (!v || typeof v !== "object") return d;
    const teams = Array.isArray(v.teams) ? v.teams : d.teams;
    return {
      proArmed: v.proArmed === true,
      teamsOn: v.teamsOn === true,
      teams: [cleanTeamName(teams[0], d.teams[0]), cleanTeamName(teams[1], d.teams[1])],
    };
  } catch {
    return d;
  }
}

/**
 * @param {{ setItem(k: string, v: string): void }} kv
 * @param {EventSettings} e
 */
export function saveEvent(kv, e) {
  try {
    kv.setItem(EVENT_KEY, JSON.stringify(e));
  } catch {
    // Storage full: the setting lasts until the page reloads.
  }
}

/**
 * Today's pro run (their best one, if they played more than once) and how many fans beat it.
 * @param {{ id: string, initials: string, total: number, pro?: boolean, ts: number }[]} today
 */
export function proStats(today) {
  const pros = today.filter((e) => e.pro === true).sort((a, b) => b.total - a.total || a.ts - b.ts);
  const pro = pros[0] ?? null;
  if (!pro) return null;
  const fans = today.filter((e) => e.pro !== true);
  return { pro, fans: fans.length, beaten: fans.filter((e) => e.total > pro.total).length };
}

/**
 * @param {number} total
 * @param {number | null} bestProTotal
 */
export function shouldReplaceProGhost(total, bestProTotal) {
  return bestProTotal === null || total > bestProTotal;
}

/**
 * Average and count per team today. Players who skipped the team pick are left out.
 * @param {{ total: number, team?: number, pro?: boolean }[]} today
 * @returns {{ count: number, avg: number, best: number }[]}
 */
export function teamStats(today) {
  return [0, 1].map((t) => {
    const list = today.filter((e) => e.team === t && e.pro !== true);
    const sum = list.reduce((a, e) => a + e.total, 0);
    return { count: list.length, avg: list.length ? Math.round(sum / list.length) : 0, best: list.reduce((a, e) => Math.max(a, e.total), 0) };
  });
}

/**
 * Which team is ahead: by average once both sides have at least 3 players, else nobody yet.
 * @param {{ count: number, avg: number }[]} stats
 * @returns {number | null}
 */
export function teamLeader(stats) {
  if (stats[0].count < 3 || stats[1].count < 3 || stats[0].avg === stats[1].avg) return null;
  return stats[0].avg > stats[1].avg ? 0 : 1;
}

/** A gap of this many points in team averages pushes the tug-of-war bar most of the way. */
export const TEAM_SWING_POINTS = 400;

/**
 * Where the tug-of-war bar splits, as the first team's share in percent (10–90).
 * Averages sit close together, so the split shows the gap in points, not the ratio of the two.
 * @param {{ count: number, avg: number }[]} stats
 */
export function teamSplit(stats) {
  if (!stats[0].count || !stats[1].count) return 50;
  const swing = ((stats[0].avg - stats[1].avg) / TEAM_SWING_POINTS) * 50;
  return Math.round(50 + Math.max(-40, Math.min(40, swing)));
}

/**
 * How the guest pro is named on screen. Initials that already read PRO are not doubled.
 * @param {string} initials
 */
export function proName(initials) {
  return initials === "PRO" ? "PRO" : `PRO ${initials}`;
}
