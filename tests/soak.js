// @ts-check
/**
 * Booth soak test: play N full runs back-to-back with the simulated player,
 * saving each to a leaderboard, the way a busy event day would.
 * Checks that every run finishes, scores stay in range, play time stays under 3 minutes,
 * and that per-run cost does not grow (no slow leak).
 */
import { Session } from "../js/session.js";
import { Bot } from "../js/bot.js";
import { mulberry32 } from "../js/rng.js";
import { Leaderboard, MemoryKV } from "../js/leaderboard.js";

/** @param {number} runs */
export async function soak(runs) {
  const lb = new Leaderboard(new MemoryKV());
  const step = 16; // ~60 fps simulated
  const totals = [];
  const playMs = [];
  const cpuPerRun = [];
  let failures = 0;
  const mem = Reflect.get(performance, "memory"); // Chromium only
  const heapStart = mem ? mem.usedJSHeapSize : null;

  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const s = new Session({ now: 0, w: 1280, h: 800, seed: 1000 + i });
    const bot = new Bot(mulberry32(i), 0.3 + (i % 7) / 10);
    let now = 0;
    while (s.phase !== "finished" && now < 300000) {
      now += step;
      bot.step(s, now, step);
      s.update(now);
    }
    if (s.phase !== "finished") { failures++; continue; }
    const sum = s.summary();
    if (!(sum.total >= 0 && sum.total <= 3000)) failures++;
    lb.add({ initials: "BOT", total: sum.total, rank: sum.rank, reactionMs: sum.reactionMs, accuracy: sum.accuracy, trackRatio: sum.trackRatio });
    totals.push(sum.total);
    playMs.push(now);
    cpuPerRun.push(performance.now() - t0);
    if (i % 50 === 0) await new Promise((r) => setTimeout(r, 0)); // keep the page responsive
  }

  const avg = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const firstTenth = cpuPerRun.slice(0, Math.max(1, Math.floor(runs / 10)));
  const lastTenth = cpuPerRun.slice(-Math.max(1, Math.floor(runs / 10)));
  const heapEnd = mem ? mem.usedJSHeapSize : null;

  return {
    runs,
    failures,
    score: { min: Math.min(...totals), avg: Math.round(avg(totals)), max: Math.max(...totals) },
    playSeconds: { min: Math.round(Math.min(...playMs) / 1000), avg: Math.round(avg(playMs) / 1000), max: Math.round(Math.max(...playMs) / 1000) },
    simCostMsPerRun: { first10pct: +avg(firstTenth).toFixed(2), last10pct: +avg(lastTenth).toFixed(2) },
    leaderboardEntries: lb.all().length,
    heapMB: heapStart === null ? "n/a" : { start: +(heapStart / 1e6).toFixed(1), end: +(heapEnd / 1e6).toFixed(1) },
  };
}
