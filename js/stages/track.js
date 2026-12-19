// @ts-check
import { fieldScale } from "../config.js";
import { range } from "../rng.js";
import { trackScore } from "../scoring.js";
import { drawGlider, drawCenteredText } from "../draw.js";
import { ghostPos } from "../ghost.js";

/** How far the pro's line may stray from the day's glider path, in glider radii. Keeps every day's course equally hard. */
export const FOLLOW_MAX_DEV = 1.2;
/** Half-width of the smoothing window on the pro's recorded crosshair (ms). */
export const FOLLOW_SMOOTH_MS = 90;

/**
 * Stage 3: keep your crosshair on the starship. It speeds up and changes direction.
 * Score = share of time the crosshair stayed on it (after a short grace period).
 * On a Beat the Pro day the glider follows the pro's smoothed crosshair near the day's path,
 * fading back to the day's path when their hand wanders too far away.
 */
export class TrackStage {
  static title = "TRACK";
  static hint = "Keep your crosshair on the starship.";

  /**
   * @param {{ rng: () => number, now: number, w: number, h: number, durationMs?: number, hard?: boolean, touch?: boolean,
   *   follow?: { track: number[], who: string } | null }} o
   */
  constructor(o) {
    this.rng = o.rng;
    this.w = o.w;
    this.h = o.h;
    this.start = o.now;
    this.duration = o.durationMs ?? 25000;
    this.grace = 800;
    this.hard = !!o.hard;
    /** Played by finger: targets keep a fingertip's size on a small screen. */
    this.touch = !!o.touch;
    this.px = -1000;
    this.py = -1000;
    this.onMs = 0;
    this.totalMs = 0;
    /** Off-target time split by where the crosshair was: behind the glider or past it (for coaching). */
    this.behindMs = 0;
    this.aheadMs = 0;
    /** Longest unbroken time on target, and the current run of it. */
    this.bestStreakMs = 0;
    this.streakMs = 0;
    this.lastNow = o.now;
    // Path shape: two sine waves per axis with random phases, so every run differs.
    this.fx = [range(this.rng, 0.5, 0.8), range(this.rng, 1.1, 1.6)];
    this.fy = [range(this.rng, 0.6, 0.9), range(this.rng, 1.3, 1.9)];
    this.ph = [0, 1, 2, 3].map(() => range(this.rng, 0, Math.PI * 2));
    this.locked = false;
    this.onHand = false;
    this.done = false;
    /** The pro's recorded crosshair path the glider replays, or null for the day's own path. */
    this.follow = o.follow && o.follow.track.length >= 6 ? o.follow : null;
    /** The ship's drawn nose direction (radians), eased toward its course; NaN until the first frame. */
    this.heading = NaN;
    this.headingAt = -Infinity;
    /** For the drawing only: how fast the ship flies (0..1) and how hard it rolls into a turn (-1..1). */
    this.thrust = 0;
    this.bank = 0;
    /** Drawing size against the hit radius; the board's zoomed-out replay draws the ship bigger. */
    this.drawScale = 1;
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
    return (this.hard ? 30 : 36) * fieldScale(this.w, this.h, this.touch);
  }

  /**
   * Glider position at a time: the day's path, or the pro's line on a Beat the Pro day.
   * @param {number} now
   */
  pos(now) {
    const base = this.basePos(now);
    if (!this.follow) return base;
    return followPoint(base, this.handAt(now - this.start), this.radius() * FOLLOW_MAX_DEV, followWeight(now - this.start));
  }

  /**
   * The pro's crosshair at a stage time, averaged over a short window to take out sampling jitter.
   * @param {number} ms
   * @returns {{ x: number, y: number } | null}
   */
  handAt(ms) {
    if (!this.follow) return null;
    let x = 0, y = 0, n = 0;
    for (const d of [-FOLLOW_SMOOTH_MS, -FOLLOW_SMOOTH_MS / 2, 0, FOLLOW_SMOOTH_MS / 2, FOLLOW_SMOOTH_MS]) {
      const p = ghostPos(this.follow.track, ms + d, this.w, this.h);
      if (p) { x += p.x; y += p.y; n++; }
    }
    return n ? { x: x / n, y: y / n } : null;
  }

  /**
   * The day's own glider path.
   * @param {number} now
   */
  basePos(now) {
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

  /**
   * How much bigger the aim is than the starship. A finger holds a little below the ship so as not to
   * cover it: in a test on a phone the ship sat well inside the drawn corners and still counted as lost. By finger the
   * reticle is drawn 1.6 times bigger, and the lock reaches as far as it is drawn.
   */
  aimScale() {
    return this.touch ? 1.6 : 1;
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
    const reach = this.radius() * 1.1 * this.aimScale();
    this.locked = Math.hypot(this.px - x, this.py - y) <= reach;
    const hand = this.handAt(now - this.start);
    this.onHand = !!hand && Math.hypot(hand.x - x, hand.y - y) <= reach;
    if (now - this.start > this.grace) {
      this.totalMs += dt;
      if (this.locked) this.onMs += dt;
      if (this.locked && (!this.follow || this.onHand)) {
        this.streakMs += dt;
        this.bestStreakMs = Math.max(this.bestStreakMs, this.streakMs);
      } else {
        this.streakMs = 0;
        if (!this.locked) {
          const along = this.alongPath(now, this.px, this.py);
          if (along < -0.5) this.behindMs += dt;
          else if (along > 0.5) this.aheadMs += dt;
        }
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
      onMs: this.onMs, totalMs: this.totalMs, behindMs: this.behindMs, aheadMs: this.aheadMs, bestStreakMs: this.bestStreakMs,
    };
  }

  /**
   * Turn the ship's nose toward its course. The course is read over 180 ms and the turn is eased.
   * Reading it frame to frame let the tremor in a pro's recorded hand wobble the nose about
   * 11 times a second. When the ship all but stops, it keeps its heading.
   * @param {number} now
   */
  steer(now) {
    const p0 = this.pos(now - 90), p1 = this.pos(now + 90);
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const dt = now - this.headingAt;
    this.headingAt = now;
    const ease = Math.min(1, Math.max(0, dt) / 110);
    // radii per second over the 180 ms window: about 12 is a cruise, 30 a dash
    this.thrust += (Math.min(1, Math.hypot(dx, dy) / 0.18 / (this.radius() * 25)) - this.thrust) * ease;
    if (Math.hypot(dx, dy) < this.radius() * 0.15) {
      if (Number.isNaN(this.heading)) this.heading = 0;
      this.bank -= this.bank * ease;
      return;
    }
    const target = Math.atan2(dy, dx);
    if (Number.isNaN(this.heading) || dt > 250) { this.heading = target; this.bank = 0; return; }
    let d = target - this.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.heading += d * ease;
    // roll with the turn rate: about 90 degrees a second rolls it a quarter of the way, and the
    // sharpest turns (where it slows to swing round) stop at 70%
    const rate = dt > 0 ? (d * ease) / (dt / 1000) : 0;
    this.bank += (Math.max(-0.7, Math.min(0.7, rate / 6)) - this.bank) * ease * 0.5;
  }

  /**
   * @param {CanvasRenderingContext2D} g
   * @param {number} _w
   * @param {number} _h
   * @param {number} now
   */
  render(g, _w, _h, now) {
    const a = this.pos(now);
    this.steer(now);
    // exhaust: a thin streak along the path it just flew, fading and thinning behind it,
    // coral while you're off it and mint while you hold the lock
    g.save();
    g.lineCap = "butt"; // round caps overlap and bead where the faded segments meet
    const r = this.radius() * this.drawScale, steps = 12;
    let prev = a;
    for (let i = 1; i <= steps; i++) {
      const p = this.pos(now - i * 30), k = 1 - i / (steps + 1);
      g.strokeStyle = this.locked ? `rgba(124,242,198,${0.5 * k})` : `rgba(255,180,168,${0.42 * k})`;
      g.lineWidth = 1.5 + r * 0.24 * k;
      g.beginPath();
      g.moveTo(prev.x, prev.y);
      g.lineTo(p.x, p.y);
      g.stroke();
      prev = p;
    }
    g.restore();
    drawGlider(g, a.x, a.y, r, this.heading, this.locked, { now, thrust: this.thrust, bank: this.bank });
    if (this.follow && this.onHand) {
      // above the lock reticle's top tick (1.5 radii plus 11 px) when the reticle sits on the ship
      drawCenteredText(g, `${this.follow.who}'S HAND`, a.x, a.y - this.radius() * 1.5 - 26, 16, "rgba(255,255,255,0.8)");
    }
  }
}

/**
 * Pull a point toward the pro's hand, fading the pull from maxDev to zero at twice that distance.
 * @param {{ x: number, y: number }} base the day's glider position
 * @param {{ x: number, y: number } | null} hand the pro's smoothed crosshair, null outside their recording
 * @param {number} maxDev pixels
 * @param {number} weight 0 = the day's path, 1 = the pro's hand (clamped)
 */
export function followPoint(base, hand, maxDev, weight) {
  if (!hand || weight <= 0 || maxDev <= 0) return base;
  let dx = hand.x - base.x, dy = hand.y - base.y;
  const d = Math.hypot(dx, dy);
  const fade = d > maxDev ? Math.max(0, (2 * maxDev - d) / maxDev) : 1;
  if (d > maxDev) { dx *= maxDev / d; dy *= maxDev / d; }
  const k = Math.min(1, weight) * fade;
  return { x: base.x + dx * k, y: base.y + dy * k };
}

/**
 * The pro's hand fades in over the first second, while they were still finding the glider.
 * @param {number} ms stage time
 */
export function followWeight(ms) {
  return Math.min(1, Math.max(0, (ms - 300) / 700));
}
