// @ts-check
/**
 * Offline leaderboard. Everything lives in the booth PC's localStorage,
 * so it keeps working with no Wi-Fi.
 *
 * @typedef {{ id: string, initials: string, total: number, reactionMs: number,
 *   accuracy: number, trackRatio: number, rank: string, ts: number, day: string, scores?: number[],
 *   pro?: boolean, team?: number }} Entry
 * pro: played by the guest pro in Beat the Pro mode. team: 0 or 1 in a team battle.
 * @typedef {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} KV
 */

export const STORAGE_KEY = "skylimit.scores.v1";
/** Hard cap so a week-long event can't fill storage or slow the board. */
export const MAX_ENTRIES = 5000;

/** @param {number} ts */
export function dayOf(ts) {
  const d = new Date(ts);
  const p = (/** @type {number} */ n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Highest total first; earlier run wins a tie.
 * @param {Entry} a
 * @param {Entry} b
 */
export function compareEntries(a, b) {
  return b.total - a.total || a.ts - b.ts;
}

export class Leaderboard {
  /**
   * @param {KV} storage
   * @param {() => number} [now]
   * @param {string} [key]
   */
  constructor(storage, now = () => Date.now(), key = STORAGE_KEY) {
    this.storage = storage;
    this.now = now;
    this.key = key;
  }

  /** @returns {Entry[]} */
  all() {
    try {
      const raw = this.storage.getItem(this.key);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((e) => e && typeof e.total === "number") : [];
    } catch {
      // A corrupted value must never stop the booth. Start fresh.
      return [];
    }
  }

  /** @param {Entry[]} list */
  save(list) {
    const trimmed = list.length > MAX_ENTRIES ? list.slice(list.length - MAX_ENTRIES) : list;
    this.storage.setItem(this.key, JSON.stringify(trimmed));
  }

  /**
   * @param {Omit<Entry, "id" | "ts" | "day">} data
   * @returns {Entry}
   */
  add(data) {
    const ts = this.now();
    /** @type {Entry} */
    const entry = { ...data, ts, day: dayOf(ts), id: `${ts}-${Math.floor(Math.random() * 1e6)}` };
    const list = this.all();
    list.push(entry);
    this.save(list);
    return entry;
  }

  today() {
    const d = dayOf(this.now());
    return this.all().filter((e) => e.day === d);
  }

  /** @param {number} n */
  topToday(n) {
    return this.today().sort(compareEntries).slice(0, n);
  }

  /** @param {number} n */
  topAll(n) {
    return this.all().sort(compareEntries).slice(0, n);
  }

  /**
   * 1-based place of an entry among today's runs.
   * @param {string} id
   */
  placeToday(id) {
    const sorted = this.today().sort(compareEntries);
    return sorted.findIndex((e) => e.id === id) + 1;
  }

  clearToday() {
    const d = dayOf(this.now());
    this.save(this.all().filter((e) => e.day !== d));
  }

  clearAll() {
    this.storage.removeItem(this.key);
  }

  toCSV() {
    const head = "day,time,initials,total,rank,lasthit_ms,accuracy,track_ratio,lasthit_score,flick_score,track_score";
    const rows = this.all().map((e) =>
      [e.day, new Date(e.ts).toISOString(), e.initials, e.total, e.rank, e.reactionMs,
        e.accuracy.toFixed(3), e.trackRatio.toFixed(3), ...(e.scores ?? ["", "", ""])].join(","));
    return [head, ...rows].join("\n");
  }
}

/** In-memory storage for tests and for browsers that block localStorage. */
export class MemoryKV {
  constructor() {
    /** @type {Map<string, string>} */
    this.map = new Map();
  }
  /** @param {string} k */
  getItem(k) {
    return this.map.has(k) ? /** @type {string} */ (this.map.get(k)) : null;
  }
  /**
   * @param {string} k
   * @param {string} v
   */
  setItem(k, v) {
    this.map.set(k, v);
  }
  /** @param {string} k */
  removeItem(k) {
    this.map.delete(k);
  }
}

/** Use localStorage when it works, memory otherwise. */
export function defaultStorage() {
  try {
    const probe = "__skylimit_probe__";
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    return new MemoryKV();
  }
}
