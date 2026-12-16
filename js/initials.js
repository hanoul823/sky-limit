// @ts-check
/** Initials are three characters A-Z or 0-9, shown on a public screen, so a few combos are blocked. */

export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

// Common offensive three-letter combos for arcade-style initials.
const BLOCKED = new Set([
  "ASS", "FUK", "FUC", "FCK", "FUQ", "SEX", "KKK", "NIG", "NGR", "FAG", "CUM", "DIK", "DIC",
  "COK", "COC", "KOK", "TIT", "TWT", "PUS", "PSY", "VAG", "JIZ", "GAY", "WTF", "STD", "HOE",
  "SHT", "SHI", "CNT", "KYS", "NAZ", "SS1", "666", "420", "69X", "X69", "NUT", "POO", "PEE",
]);

/**
 * Normalize to exactly three allowed characters (pads with "-").
 * @param {string} raw
 */
export function normalizeInitials(raw) {
  const chars = (raw || "").toUpperCase().split("").filter((c) => ALPHABET.includes(c));
  return (chars.join("") + "---").slice(0, 3);
}

/** @param {string} initials */
export function isBlocked(initials) {
  return BLOCKED.has(normalizeInitials(initials));
}

/**
 * What actually goes on the leaderboard.
 * @param {string} raw
 */
export function publicInitials(raw) {
  const n = normalizeInitials(raw);
  return isBlocked(n) ? "???" : n;
}
