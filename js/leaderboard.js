// @ts-check
/**
 * Offline leaderboard. Everything lives in the booth PC's localStorage,
 * so it keeps working with no Wi-Fi.
 *
 * @typedef {{ id: string, initials: string, total: number, reactionMs: number,
 *   accuracy: number, trackRatio: number, rank: string, ts: number, day: string, scores?: number[],
 *   pro?: boolean, team?: number, hard?: boolean, daily?: boolean, touch?: boolean }} Entry
 * @typedef {{ hard: boolean, daily: boolean }} RunSettings
 * pro: played by the guest pro in Beat the Pro mode. team: 0 or 1 in a team battle.
 * touch: played by finger, which is easier than a mouse: marked TOUCH wherever the score is shown.
 * @typedef {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} KV
 */

export const STORAGE_KEY = "skylimit.scores.v1";
/** Sample data is kept outside the booth's skylimit.* storage keys. */
export const SAMPLE_NAMESPACE = "sample";
export const SAMPLE_STORAGE_PREFIX = `${SAMPLE_NAMESPACE}:`;
/** Hard cap so a week-long event can't fill storage or slow the board. */
export const MAX_ENTRIES = 5000;
/** The all-time best runs are kept when the cap drops the oldest entries. */
export const KEEP_BEST = 10;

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
    let trimmed = list;
    if (list.length > MAX_ENTRIES) {
      // Drop the oldest runs, but never the all-time best: the board and the CSV still show them.
      const best = new Set([...list].sort(compareEntries).slice(0, KEEP_BEST));
      const recent = list.filter((e) => !best.has(e)).slice(-(MAX_ENTRIES - best.size));
      const keep = new Set([...best, ...recent]);
      trimmed = list.filter((e) => keep.has(e));
    }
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

  /** @param {RunSettings} [settings] */
  today(settings) {
    const d = dayOf(this.now());
    return this.all().filter((e) => e.day === d && (!settings || matchesSettings(e, settings)));
  }

  /**
   * @param {number} n
   * @param {RunSettings} [settings]
   */
  topToday(n, settings) {
    return this.today(settings).sort(compareEntries).slice(0, n);
  }

  /** @param {number} n */
  topAll(n) {
    return this.all().sort(compareEntries).slice(0, n);
  }

  /**
   * 1-based place of an entry among today's runs.
   * @param {string} id
   * @param {RunSettings} [settings]
   */
  placeToday(id, settings) {
    const sorted = this.today(settings).sort(compareEntries);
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

/**
 * @param {Entry} entry
 * @param {RunSettings} settings
 */
function matchesSettings(entry, settings) {
  return (entry.hard === true) === settings.hard && (entry.daily !== false) === settings.daily;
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

/** Storage adapter that keeps failed writes readable in memory without throwing. */
export class SafeStorage {
  /**
   * @param {KV} storage
   * @param {boolean} [failed]
   */
  constructor(storage, failed = false) {
    this.storage = storage;
    this.failed = failed;
    /** @type {Map<string, string | null>} */
    this.overlay = new Map();
  }

  /** @param {string} k */
  getItem(k) {
    if (this.overlay.has(k)) return this.overlay.get(k) ?? null;
    try {
      return this.storage.getItem(k);
    } catch {
      this.failed = true;
      return null;
    }
  }

  /**
   * @param {string} k
   * @param {string} v
   */
  setItem(k, v) {
    try {
      this.storage.setItem(k, v);
      this.overlay.delete(k);
    } catch {
      this.failed = true;
      this.overlay.set(k, v);
    }
  }

  /** @param {string} k */
  removeItem(k) {
    try {
      this.storage.removeItem(k);
      this.overlay.delete(k);
    } catch {
      this.failed = true;
      this.overlay.set(k, null);
    }
  }
}

/**
 * Prefix every physical key so a sample event can never read or write booth data.
 * @param {KV & { failed?: boolean }} storage
 * @param {string} prefix
 * @returns {KV & { readonly failed: boolean }}
 */
export function namespacedStorage(storage, prefix) {
  return {
    getItem: (key) => storage.getItem(`${prefix}${key}`),
    setItem: (key, value) => storage.setItem(`${prefix}${key}`, value),
    removeItem: (key) => storage.removeItem(`${prefix}${key}`),
    get failed() { return Boolean(storage.failed); },
  };
}

/** Use localStorage when available; failed writes are retained in a memory overlay. */
export function defaultStorage() {
  try {
    return new SafeStorage(localStorage);
  } catch {
    return new SafeStorage(new MemoryKV(), true);
  }
}
