// @ts-check
import { range } from "../rng.js";
import { reactionScore } from "../scoring.js";
import { COLORS, drawCenteredText } from "../draw.js";

/**
 * Word shown under each reaction time.
 * @param {number} ms
 */
export function reactionLabel(ms) {
  if (ms < 200) return "LIGHTNING!";
  if (ms < 250) return "FAST";
  if (ms < 320) return "GOOD";
  if (ms < 1000) return "OK";
  return "TOO SLOW";
}

/**
 * Stage 1: wait for the sky to flash, then click as fast as you can.
 * Five trials. Clicking before the flash is a false start and the trial repeats.
 */
export class ReactionStage {
  static title = "REACTION";
  static hint = "Wait for the coral flash, then click.";

  /** @param {{ rng: () => number, now: number, trials?: number }} o */
  constructor(o) {
    this.rng = o.rng;
    this.trials = o.trials ?? 5;
    /** @type {number[]} */
    this.times = [];
    this.falseStarts = 0;
    /** @type {"wait" | "go" | "feedback" | "early"} */
    this.state = "wait";
    this.stateAt = o.now;
    this.goAt = o.now + this.nextDelay();
    this.lastText = "";
    this.lastLabel = "";
    this.done = false;
  }

  nextDelay() {
    return range(this.rng, 900, 2600);
  }

  /** @param {number} now */
  update(now) {
    if (this.done) return;
    if (this.state === "wait" && now >= this.goAt) {
      this.state = "go";
      // Time from the frame that first shows the flash, not from the scheduled moment:
      // a player can't react to a flash that isn't on screen yet, and slower PCs would be penalized.
      this.stateAt = now;
    } else if (this.state === "go" && now - this.stateAt > 1500) {
      // No click within 1.5 s counts as a slow 1000 ms trial so the booth line keeps moving.
      this.record(1000, now);
    } else if ((this.state === "feedback" || this.state === "early") && now - this.stateAt > 700) {
      if (this.times.length >= this.trials) {
        this.done = true;
        return;
      }
      this.state = "wait";
      this.stateAt = now;
      this.goAt = now + this.nextDelay();
    }
  }

  /**
   * @param {number} ms
   * @param {number} now
   */
  record(ms, now) {
    this.times.push(ms);
    this.lastText = `${Math.round(ms)} ms`;
    this.lastLabel = reactionLabel(ms);
    this.state = "feedback";
    this.stateAt = now;
  }

  /**
   * @param {number} _x
   * @param {number} _y
   * @param {number} now
   */
  pointerDown(_x, _y, now) {
    if (this.done) return "none";
    if (this.state === "wait") {
      this.falseStarts++;
      this.state = "early";
      this.stateAt = now;
      return "miss";
    }
    if (this.state === "go") {
      this.record(Math.max(0, now - this.stateAt), now);
      return "hit";
    }
    return "none";
  }

  /**
   * @param {number} _x
   * @param {number} _y
   */
  pointerMove(_x, _y) {}

  /** 0..1 for the progress bar */
  progress() {
    return this.times.length / this.trials;
  }

  hud() {
    return `${this.times.length}/${this.trials}`;
  }

  result() {
    const r = reactionScore({ times: this.times, falseStarts: this.falseStarts });
    return { ...r, times: [...this.times], falseStarts: this.falseStarts };
  }

  /**
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number} now
   */
  render(g, w, h, now) {
    if (this.state === "go") {
      const k = Math.min(1, (now - this.stateAt) / 90);
      g.fillStyle = `rgba(255,107,91,${0.55 + 0.35 * k})`;
      g.fillRect(0, 0, w, h);
      drawCenteredText(g, "CLICK!", w / 2, h / 2, 120, COLORS.white);
    } else if (this.state === "wait") {
      drawCenteredText(g, "Wait for it…", w / 2, h / 2, 64, COLORS.white);
    } else if (this.state === "early") {
      drawCenteredText(g, "Too early!", w / 2, h / 2, 72, COLORS.coral);
      drawCenteredText(g, "+40 ms penalty", w / 2, h / 2 + 64, 28, COLORS.white);
    } else {
      drawCenteredText(g, this.lastText, w / 2, h / 2, 96, COLORS.white);
      drawCenteredText(g, this.lastLabel, w / 2, h / 2 + 80, 34, this.lastLabel === "LIGHTNING!" ? COLORS.mint : COLORS.sky);
    }
  }
}
