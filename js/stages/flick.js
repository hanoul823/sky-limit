// @ts-check
import { range } from "../rng.js";
import { flickScore } from "../scoring.js";
import { drawAlly, drawEnemy } from "../draw.js";

/**
 * Stage 2: targets pop out of the clouds. Hit the coral diamonds, leave the blue allies alone.
 * Targets get smaller and shorter-lived as the stage goes on.
 *
 * @typedef {{ x: number, y: number, r: number, born: number, life: number, kind: "enemy" | "ally" }} Target
 */
export class FlickStage {
  static title = "FLICK";
  static hint = "Hit the diamonds. Never the round blue allies.";

  /** @param {{ rng: () => number, now: number, w: number, h: number, durationMs?: number, hard?: boolean }} o */
  constructor(o) {
    this.rng = o.rng;
    this.w = o.w;
    this.h = o.h;
    this.start = o.now;
    this.duration = o.durationMs ?? 30000;
    this.hard = !!o.hard;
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

  /** @param {number} now */
  spawn(now) {
    const p = this.progress(now);
    const scale = Math.min(this.w, this.h) / 900;
    const size = Math.max(0.7, scale) * (this.hard ? 0.85 : 1);
    const r = (34 - 12 * p) * size;
    const life = (1300 - 650 * p) * (this.hard ? 0.85 : 1);
    // Margin from the largest size, so the nth target lands on the same spot for every player
    // whenever it spawns (today's course).
    const margin = 34 * size + 40;
    const top = 110; // keep clear of the HUD bar
    const kind = this.rng() < 0.2 ? "ally" : "enemy";
    this.target = {
      x: range(this.rng, margin, this.w - margin),
      y: range(this.rng, top + margin, this.h - margin),
      r, born: now, life, kind,
    };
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
    if (this.done) return "none";
    const t = this.target;
    if (t && Math.hypot(x - t.x, y - t.y) <= t.r * 1.15) {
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
    return this.streak >= 3 ? `${this.hits} hits · x${this.streak}` : `${this.hits} hits`;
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
    if (!t) return;
    const left = Math.max(0, 1 - (now - t.born) / t.life);
    const pop = Math.min(1, (now - t.born) / 80);
    if (t.kind === "enemy") drawEnemy(g, t.x, t.y, t.r * pop, left);
    else drawAlly(g, t.x, t.y, t.r * pop);
  }
}
