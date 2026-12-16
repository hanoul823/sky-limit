// @ts-check
import { range } from "../rng.js";
import { trackScore } from "../scoring.js";
import { drawGlider } from "../draw.js";

/**
 * Stage 3: keep your crosshair on the glider. It speeds up and changes direction.
 * Score = share of time the crosshair stayed on it (after a short grace period).
 */
export class TrackStage {
  static title = "TRACK";
  static hint = "Keep your crosshair on the glider.";

  /** @param {{ rng: () => number, now: number, w: number, h: number, durationMs?: number, hard?: boolean }} o */
  constructor(o) {
    this.rng = o.rng;
    this.w = o.w;
    this.h = o.h;
    this.start = o.now;
    this.duration = o.durationMs ?? 25000;
    this.grace = 800;
    this.hard = !!o.hard;
    this.px = -1000;
    this.py = -1000;
    this.onMs = 0;
    this.totalMs = 0;
    /** Off-target time split by where the crosshair was: behind the glider or past it (for coaching). */
    this.behindMs = 0;
    this.aheadMs = 0;
    this.lastNow = o.now;
    // Path shape: two sine waves per axis with random phases, so every run differs.
    this.fx = [range(this.rng, 0.5, 0.8), range(this.rng, 1.1, 1.6)];
    this.fy = [range(this.rng, 0.6, 0.9), range(this.rng, 1.3, 1.9)];
    this.ph = [0, 1, 2, 3].map(() => range(this.rng, 0, Math.PI * 2));
    this.locked = false;
    this.done = false;
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  progress(now = this.lastNow) {
    return Math.min(1, (now - this.start) / this.duration);
  }

  radius() {
    const scale = Math.max(0.7, Math.min(this.w, this.h) / 900);
    return (this.hard ? 30 : 36) * scale;
  }

  /**
   * Glider position at a time.
   * @param {number} now
   */
  pos(now) {
    const s = (now - this.start) / 1000;
    const speed = (this.hard ? 1.25 : 1) * (1 + 0.6 * this.progress(now));
    const t = s * speed;
    const cx = this.w / 2, cy = (this.h + 100) / 2;
    const ax = this.w * 0.36, ay = (this.h - 100) * 0.34;
    const x = cx + ax * (0.7 * Math.sin(this.fx[0] * t + this.ph[0]) + 0.3 * Math.sin(this.fx[1] * t + this.ph[1]));
    const y = cy + ay * (0.7 * Math.sin(this.fy[0] * t + this.ph[2]) + 0.3 * Math.sin(this.fy[1] * t + this.ph[3]));
    return { x, y };
  }

  /**
   * How far a point sits along the glider's direction of travel, in glider radii.
   * Negative means behind (late), positive means past it (overshoot).
   * @param {number} now
   * @param {number} x
   * @param {number} y
   */
  alongPath(now, x, y) {
    const a = this.pos(now);
    const b = this.pos(now + 16);
    const vx = b.x - a.x, vy = b.y - a.y;
    const len = Math.hypot(vx, vy);
    if (len < 1e-6) return 0;
    return ((x - a.x) * vx + (y - a.y) * vy) / len / this.radius();
  }

  /** @param {number} now */
  update(now) {
    if (this.done) return;
    const dt = Math.min(100, Math.max(0, now - this.lastNow)); // clamp tab stalls
    this.lastNow = now;
    if (now - this.start >= this.duration) {
      this.done = true;
      return;
    }
    const { x, y } = this.pos(now);
    this.locked = Math.hypot(this.px - x, this.py - y) <= this.radius() * 1.1;
    if (now - this.start > this.grace) {
      this.totalMs += dt;
      if (this.locked) this.onMs += dt;
      else {
        const along = this.alongPath(now, this.px, this.py);
        if (along < -0.5) this.behindMs += dt;
        else if (along > 0.5) this.aheadMs += dt;
      }
    }
  }

  /**
   * @param {number} _x
   * @param {number} _y
   * @param {number} _now
   */
  pointerDown(_x, _y, _now) {
    return "none";
  }

  /**
   * @param {number} x
   * @param {number} y
   */
  pointerMove(x, y) {
    this.px = x;
    this.py = y;
  }

  hud() {
    const pct = this.totalMs > 0 ? Math.round((this.onMs / this.totalMs) * 100) : 0;
    return `${pct}% on target`;
  }

  result() {
    return {
      ...trackScore({ onMs: this.onMs, totalMs: this.totalMs }),
      onMs: this.onMs, totalMs: this.totalMs, behindMs: this.behindMs, aheadMs: this.aheadMs,
    };
  }

  /**
   * @param {CanvasRenderingContext2D} g
   * @param {number} _w
   * @param {number} _h
   * @param {number} now
   */
  render(g, _w, _h, now) {
    const a = this.pos(now);
    const b = this.pos(now + 16);
    // short trail
    g.save();
    for (let i = 1; i <= 6; i++) {
      const p = this.pos(now - i * 45);
      g.fillStyle = `rgba(255,255,255,${0.18 - i * 0.025})`;
      g.beginPath();
      g.arc(p.x, p.y, this.radius() * (0.5 - i * 0.05), 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    drawGlider(g, a.x, a.y, this.radius(), Math.atan2(b.y - a.y, b.x - a.x), this.locked);
  }
}
