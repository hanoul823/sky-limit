// @ts-check
import { fieldScale } from "../config.js";
import { flickScore } from "../scoring.js";
import { drawRange } from "../arena.js";
import { AIM, drawAlly, drawBulletMark, drawEnemy, drawCover } from "../draw.js";

/** How long a target takes to slide out from cover, and back in at the end of its life (ms). */
export const PEEK_MS = 110;

/**
 * Stage 2: targets peek out from behind cover, like an opponent swinging an angle.
 * Hit the spiky coral monsters, leave the blue allies alone.
 * Targets get smaller and shorter-lived as the stage goes on.
 *
 * @typedef {{ x: number, y: number, r: number, born: number, life: number, kind: "enemy" | "ally",
 *   cover: number, side: number, fy: number }} Target
 * cover: which cover it peeks from, side: -1 left edge / 1 right edge, fy: height along the cover 0..1.
 */
/**
 * How far from a target's center a click still counts, in target radii. 1.35 reaches the ring that shows its
 * time left: at 1.15 shots on the monster's edge missed, and a player testing the game found the hit area too narrow.
 */
export const HIT_REACH = 1.35;

export class FlickStage {
  static title = "FLICK";
  static hint = "Shoot the monsters as they peek. Never the allies with hands up.";
  /**
   * The firing range drawn behind this stage, also during its intro.
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number} _now same call shape as the other stages' backdrops
   */
  static backdrop = (g, w, h, _now) => drawRange(g, w, h, h * 0.88);

  /** @param {{ rng: () => number, now: number, w: number, h: number, durationMs?: number, hard?: boolean, touch?: boolean }} o */
  constructor(o) {
    this.rng = o.rng;
    this.w = o.w;
    this.h = o.h;
    this.start = o.now;
    this.duration = o.durationMs ?? 30000;
    this.hard = !!o.hard;
    /** Played by finger: targets keep a fingertip's size on a small screen. */
    this.touch = !!o.touch;
    /** @type {Target | null} */
    this.target = null;
    this.nextSpawnAt = o.now + 350;
    this.hits = 0;
    this.misses = 0;
    this.allyHits = 0;
    this.spawned = 0;
    this.allyAvoided = 0;
    /** Consecutive enemy hits. Feedback only: it does not change the score. */
    this.streak = 0;
    this.bestStreak = 0;
    /** @type {number[]} */
    this.hitTimes = [];
    /** When each enemy hit landed, in ms from the stage start (for the ghost race). */
    /** @type {number[]} */
    this.hitAt = [];
    /** Where missed clicks landed relative to the target, in target radii (for coaching). */
    /** @type {number[][]} */
    this.missOffsets = [];
    this.lastNow = o.now;
    this.done = false;
    /**
     * Shots that hit a cover instead: which cover, where on it (0..1 across and down, so a resize keeps
     * the dent on the panel), when, and a tilt for the spark. Drawing and sound only, at most 8.
     */
    /** @type {{ c: number, fx: number, fy: number, at: number, tilt: number }[]} */
    this.marks = [];
    /** Whether the latest click hit cover, so it can clank. */
    this.clanked = false;
  }

  /** 0..1 through the stage */
  progress(now = this.lastNow) {
    return Math.min(1, (now - this.start) / this.duration);
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  /** Three covers across the screen, sized from the current screen. */
  covers() {
    const w = Math.min(170, this.w * 0.09);
    const top = Math.max(150, this.h * 0.3);
    const bottom = this.h * 0.88;
    return [0.22, 0.5, 0.78].map((f) => ({ x: this.w * f - w / 2, y: top, w, h: bottom - top }));
  }

  /**
   * Where a target is at a time: hidden behind the cover edge, sliding out, holding, sliding back.
   * @param {Target} t
   * @param {number} now
   */
  targetPos(t, now) {
    const c = this.covers()[t.cover];
    const edge = t.side < 0 ? c.x : c.x + c.w;
    const age = now - t.born;
    const out = Math.min(1, age / PEEK_MS, Math.max(0, (t.life - age) / PEEK_MS));
    const ease = 1 - Math.pow(1 - out, 2);
    const hidden = edge - t.side * t.r * 1.1;
    const shown = edge + t.side * t.r * 1.5;
    const span = c.h - t.r * 2.4;
    return { x: hidden + (shown - hidden) * ease, y: c.y + t.r * 1.2 + span * t.fy };
  }

  /** @param {number} now */
  spawn(now) {
    const p = this.progress(now);
    const size = fieldScale(this.w, this.h, this.touch) * (this.hard ? 0.85 : 1);
    const r = (30 - 12 * p) * size;
    const life = (1100 - 560 * p) * (this.hard ? 0.85 : 1) + PEEK_MS;
    const kind = this.rng() < 0.25 ? "ally" : "enemy";
    const cover = Math.floor(this.rng() * 3);
    const side = this.rng() < 0.5 ? -1 : 1;
    const fy = this.rng();
    /** @type {Target} */
    const t = { x: 0, y: 0, r, born: now, life, kind, cover, side, fy };
    Object.assign(t, this.targetPos(t, now));
    this.target = t;
    if (kind === "enemy") this.spawned++;
  }

  /** @param {number} now */
  update(now) {
    this.lastNow = now;
    if (this.done) return;
    if (now - this.start >= this.duration) {
      this.done = true;
      this.target = null;
      return;
    }
    const t = this.target;
    if (t) Object.assign(t, this.targetPos(t, now));
    if (t && now - t.born >= t.life) {
      if (t.kind === "ally") this.allyAvoided++;
      else this.streak = 0; // let an enemy escape
      this.target = null;
      this.nextSpawnAt = now + 120;
    }
    if (!this.target && now >= this.nextSpawnAt) this.spawn(now);
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} now
   */
  pointerDown(x, y, now) {
    this.clanked = false;
    if (this.done) return "none";
    const t = this.target;
    if (t) Object.assign(t, this.targetPos(t, now));
    if (t && Math.hypot(x - t.x, y - t.y) <= t.r * HIT_REACH) {
      this.target = null;
      this.nextSpawnAt = now + 150;
      if (t.kind === "enemy") {
        this.hits++;
        this.streak++;
        this.bestStreak = Math.max(this.bestStreak, this.streak);
        this.hitTimes.push(now - t.born);
        this.hitAt.push(Math.round(now - this.start));
        return "hit";
      }
      this.allyHits++;
      this.streak = 0;
      return "ally";
    }
    this.misses++;
    this.streak = 0;
    const hitCover = this.covers().findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
    if (hitCover >= 0) {
      const c = this.covers()[hitCover];
      this.marks.push({ c: hitCover, fx: (x - c.x) / c.w, fy: (y - c.y) / c.h, at: now, tilt: (x * 7.3 + y * 3.1) % (Math.PI * 2) });
      if (this.marks.length > 8) this.marks.shift();
      this.clanked = true;
    }
    if (t) {
      const dx = (x - t.x) / t.r, dy = (y - t.y) / t.r;
      if (Math.hypot(dx, dy) <= 4) this.missOffsets.push([dx, dy]); // only clicks aimed at the target
    }
    return "miss";
  }

  /**
   * @param {number} _x
   * @param {number} _y
   */
  pointerMove(_x, _y) {}

  hud() {
    // "in a row", not "x9": the streak is not a score multiplier and should not look like one
    return this.streak >= 3 ? `${this.hits} hits · ${this.streak} in a row` : `${this.hits} hits`;
  }

  result() {
    return {
      ...flickScore({ hits: this.hits, misses: this.misses, allyHits: this.allyHits, spawned: this.spawned }),
      hits: this.hits, misses: this.misses, allyHits: this.allyHits, spawned: this.spawned, bestStreak: this.bestStreak,
      hitAt: [...this.hitAt], missOffsets: this.missOffsets.map((o) => [...o]),
    };
  }

  /**
   * @param {CanvasRenderingContext2D} g
   * @param {number} _w
   * @param {number} _h
   * @param {number} now
   */
  render(g, _w, _h, now) {
    const t = this.target;
    if (t) {
      const p = this.targetPos(t, now);
      const left = Math.max(0, 1 - (now - t.born) / t.life);
      if (t.kind === "enemy") drawEnemy(g, p.x, p.y, t.r, left, now - t.born, AIM);
      else drawAlly(g, p.x, p.y, t.r, Math.sin((now - t.born) / 70));
    }
    // Cover is drawn last so a target sliding out is partly hidden behind it.
    const covers = this.covers();
    covers.forEach((c, i) => drawCover(g, c.x, c.y, c.w, c.h, "ABC"[i]));
    for (const m of this.marks) {
      const c = covers[m.c];
      drawBulletMark(g, c.x + c.w * m.fx, c.y + c.h * m.fy, now - m.at, m.tilt);
    }
  }
}
