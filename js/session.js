// @ts-check
import { mulberry32 } from "./rng.js";
import { LastHitStage } from "./stages/lasthit.js";
import { FlickStage } from "./stages/flick.js";
import { TrackStage } from "./stages/track.js";
import { rankFor } from "./scoring.js";
import { stageSeed } from "./course.js";

export const STAGES = [LastHitStage, FlickStage, TrackStage];
/** How long the "next stage" card shows before play starts (ms). */
export const INTRO_MS = 2200;
/**
 * A breath between stages: the stage just played shows its score before the next intro starts. A player testing the game
 * felt the jump from flicking straight into the Track intro was too sudden.
 */
// 1.8 s: at 1 s the score had barely finished counting up before it faded (playtest).
export const CLEAR_MS = 1800;

/**
 * One player's run: intro card → stage → intro card → stage … → finished.
 * Has no DOM code, so tests can drive it with fake time and fake pointer events.
 */
export class Session {
  /**
   * @param {{ now: number, w: number, h: number, seed?: number, hard?: boolean, daily?: boolean,
   *   durations?: { lasthit?: number, flick?: number, track?: number },
   *   follow?: { track: number[], who: string } | null, touch?: boolean }} o
   */
  constructor(o) {
    /** Played by finger (see fieldScale). */
    this.touch = !!o.touch;
    this.seed = o.seed ?? Math.floor(Math.random() * 2 ** 31);
    /** True when the seed is today's shared course (so the run can be raced as a ghost). */
    this.daily = !!o.daily;
    this.w = o.w;
    this.h = o.h;
    this.hard = !!o.hard;
    this.durations = o.durations ?? {};
    /** On a Beat the Pro day: the pro's track-stage line, which the glider replays. */
    this.follow = o.follow ?? null;
    this.index = 0;
    /** @type {"intro" | "play" | "finished"} */
    this.phase = "intro";
    this.phaseAt = o.now;
    /** @type {any} */
    this.stage = null;
    /** @type {any[]} */
    this.results = [];
  }

  get StageClass() {
    return STAGES[this.index];
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  resize(w, h) {
    this.w = w;
    this.h = h;
    if (this.stage && this.stage.resize) this.stage.resize(w, h);
  }

  /** @param {number} now */
  makeStage(now) {
    const C = this.StageClass;
    const base = { rng: mulberry32(stageSeed(this.seed, this.index)), now, w: this.w, h: this.h, hard: this.hard, touch: this.touch };
    if (C === LastHitStage) return new LastHitStage({ ...base, durationMs: this.durations.lasthit });
    if (C === FlickStage) return new FlickStage({ ...base, durationMs: this.durations.flick });
    return new TrackStage({ ...base, durationMs: this.durations.track, follow: this.follow });
  }

  /** How long the current intro lasts: after the first stage it opens with the last stage's score. */
  introMs() {
    return INTRO_MS + (this.index > 0 ? CLEAR_MS : 0);
  }

  /** @param {number} now */
  update(now) {
    if (this.phase === "intro" && now - this.phaseAt >= this.introMs()) {
      this.phase = "play";
      this.phaseAt = now;
      this.stage = this.makeStage(now);
    }
    if (this.phase === "play") {
      this.stage.update(now);
      if (this.stage.done) {
        this.results.push(this.stage.result());
        this.index++;
        this.stage = null;
        this.phaseAt = now;
        this.phase = this.index >= STAGES.length ? "finished" : "intro";
      }
    }
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} now
   */
  pointerDown(x, y, now) {
    if (this.phase === "play") return this.stage.pointerDown(x, y, now);
    return "none";
  }

  /**
   * @param {number} x
   * @param {number} y
   */
  pointerMove(x, y) {
    if (this.phase === "play") this.stage.pointerMove(x, y);
  }

  /** Whole-run progress 0..1 for the top bar. */
  progress() {
    const inStage = this.phase === "play" ? this.stage.progress() : 0;
    return Math.min(1, (this.index + inStage) / STAGES.length);
  }

  /**
   * @typedef {{ total: number, rank: string, blurb: string, lasthit: any, flick: any, track: any,
   *   scores: number[], reactionMs: number, cs: number, accuracy: number, trackRatio: number, seed: number }} Summary
   * reactionMs: median time from a drone's bar turning gold to the last hit.
   * @returns {Summary}
   */
  summary() {
    const [r, f, t] = this.results;
    const total = (r?.score ?? 0) + (f?.score ?? 0) + (t?.score ?? 0);
    const rank = rankFor(total);
    return {
      total,
      rank: rank.name,
      blurb: rank.blurb,
      lasthit: r,
      flick: f,
      track: t,
      scores: [r?.score ?? 0, f?.score ?? 0, t?.score ?? 0],
      reactionMs: Number.isFinite(r?.medianMs) ? r.medianMs : 0,
      cs: r?.cs ?? 0,
      accuracy: f?.accuracy ?? 0,
      trackRatio: t?.ratio ?? 0,
      seed: this.seed,
    };
  }
}
