// @ts-check
import { range } from "./rng.js";
import { ReactionStage } from "./stages/reaction.js";
import { FlickStage } from "./stages/flick.js";
import { TrackStage } from "./stages/track.js";

/**
 * A simulated player. Used for the attract-mode demo on the booth screen
 * and for the 1,000-run soak test. It plays like a decent human, not perfectly.
 */
export class Bot {
  /**
   * @param {() => number} rng
   * @param {number} [skill] 0..1
   */
  constructor(rng, skill = 0.6) {
    this.rng = rng;
    this.skill = skill;
    this.x = 400;
    this.y = 300;
    /** @type {number | null} */
    this.clickAt = null;
    /** @type {any} */
    this.aimed = null;
  }

  /**
   * Advance the bot and feed its input into the session.
   * @param {import("./session.js").Session} s
   * @param {number} now
   * @param {number} dt ms since last step
   * @returns {string[]} outcomes of any clicks ("hit", "miss", ...)
   */
  step(s, now, dt) {
    /** @type {string[]} */
    const out = [];
    if (s.phase !== "play" || !s.stage) return out;
    const st = s.stage;

    if (st instanceof ReactionStage) {
      if (st.state === "go") {
        if (this.clickAt === null) this.clickAt = now + range(this.rng, 300, 420) - this.skill * 140;
        if (now >= this.clickAt) {
          out.push(s.pointerDown(this.x, this.y, now));
          this.clickAt = null;
        }
      } else {
        this.clickAt = null;
        // rare false start, like a real nervous player
        if (st.state === "wait" && this.rng() < 0.0004 * (1 - this.skill)) out.push(s.pointerDown(this.x, this.y, now));
      }
    } else if (st instanceof FlickStage) {
      const t = st.target;
      if (t && t.kind === "enemy") {
        if (this.aimed !== t) {
          this.aimed = t;
          this.clickAt = now + range(this.rng, 260, 520) - this.skill * 120;
        }
        this.moveToward(t.x, t.y, dt, 0.02 + 0.02 * this.skill);
        s.pointerMove(this.x, this.y);
        if (this.clickAt !== null && now >= this.clickAt) {
          // Small aim error: better bots land closer to the center.
          const err = t.r * (1.4 - this.skill) * (this.rng() - 0.5);
          out.push(s.pointerDown(this.x + err, this.y + err, now));
          this.clickAt = null;
        }
      } else {
        this.aimed = t;
        this.clickAt = null;
      }
    } else if (st instanceof TrackStage) {
      const p = st.pos(now - (1 - this.skill) * 140); // reaction lag
      this.moveToward(p.x, p.y, dt, 0.012 + 0.012 * this.skill);
      s.pointerMove(this.x, this.y);
    }
    return out;
  }

  /**
   * @param {number} tx
   * @param {number} ty
   * @param {number} dt
   * @param {number} k
   */
  moveToward(tx, ty, dt, k) {
    const f = 1 - Math.pow(1 - Math.min(0.5, k), dt);
    this.x += (tx - this.x) * f;
    this.y += (ty - this.y) * f;
  }
}
