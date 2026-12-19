// @ts-check
/**
 * Booth health: frame rate, slow frames, memory and uptime, so staff can see at a glance
 * that the game is still running smoothly after hours of use.
 */

/** Frames slower than this count as a hitch (ms). */
export const SLOW_FRAME_MS = 50;
/** Frame times kept for the rolling numbers (about 5 s at 60 fps). */
export const WINDOW = 300;

export class Health {
  /** @param {number} now */
  constructor(now) {
    this.startedAt = now;
    this.times = new Float32Array(WINDOW);
    this.count = 0;
    this.slowFrames = 0;
    this.runs = 0;
  }

  /** @param {number} dt ms since the last frame */
  frame(dt) {
    this.times[this.count % WINDOW] = dt;
    this.count++;
    if (dt > SLOW_FRAME_MS) this.slowFrames++;
  }

  /**
   * @param {number} now
   * @returns {{ fps: number, worstMs: number, slowFrames: number, uptimeMin: number, runs: number, heapMB: number | null }}
   */
  snapshot(now) {
    const n = Math.min(this.count, WINDOW);
    let sum = 0, worst = 0;
    for (let i = 0; i < n; i++) {
      sum += this.times[i];
      worst = Math.max(worst, this.times[i]);
    }
    const mem = Reflect.get(performance, "memory");
    return {
      fps: n && sum > 0 ? Math.round((n * 1000) / sum) : 0,
      worstMs: Math.round(worst),
      slowFrames: this.slowFrames,
      uptimeMin: Math.floor((now - this.startedAt) / 60000),
      runs: this.runs,
      heapMB: mem && mem.usedJSHeapSize ? Math.round(mem.usedJSHeapSize / 1048576) : null,
    };
  }
}

/**
 * One line for the operator menu.
 * @param {ReturnType<Health["snapshot"]>} s
 * @param {boolean} [storageFailed]
 */
export function healthLine(s, storageFailed = false) {
  const up = s.uptimeMin >= 60 ? `${Math.floor(s.uptimeMin / 60)} h ${s.uptimeMin % 60} min` : `${s.uptimeMin} min`;
  const heap = s.heapMB === null ? "" : ` · memory ${s.heapMB} MB`;
  const storage = storageFailed ? "Storage full: tell staff · " : "";
  return `${storage}${s.fps} fps · worst frame ${s.worstMs} ms · ${s.slowFrames} slow frames · up ${up} · ${s.runs} runs since it opened${heap}`;
}
