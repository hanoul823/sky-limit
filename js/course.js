// @ts-check
/**
 * Today's course: every player on the same day gets the same targets in the same order and
 * the same glider path, so the daily leaderboard compares like with like and the leader's
 * run can be raced as a ghost.
 */

/**
 * FNV-1a hash of a string, as an unsigned 32-bit number.
 * @param {string} s
 */
export function hash32(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Seed for a day's course.
 * @param {string} day "YYYY-MM-DD"
 */
export function daySeed(day) {
  return hash32(`skylimit:${day}`);
}

/**
 * Each stage gets its own seed, so what you do in one stage (false starts, misses)
 * can never change the course of the next one.
 * @param {number} seed
 * @param {number} index stage index
 */
export function stageSeed(seed, index) {
  return hash32(`${seed >>> 0}:${index}`);
}
