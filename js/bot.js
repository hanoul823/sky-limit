// @ts-check
import { range } from "./rng.js";
import { LastHitStage } from "./stages/lasthit.js";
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

    if (st instanceof LastHitStage) {
      const t = now - st.start;
      const alive = st.alive(now);
      // Take the gold drone that closes first; otherwise wait over the one that opens next.
      const open = alive.filter((d) => d.shownAt !== null).sort((a, b) => a.closeAt - b.closeAt)[0];
      const next = open ?? alive.filter((d) => d.shownAt === null).sort((a, b) => a.openAt - b.openAt)[0];
      if (next) {
        const p = st.pos(next);
        this.moveToward(p.x, p.y, dt, open ? 0.02 + 0.02 * this.skill : 0.004 + 0.004 * this.skill);
        s.pointerMove(this.x, this.y);
      }
      if (open) {
        if (this.aimed !== open) {
          this.aimed = open;
          this.clickAt = now + range(this.rng, 250, 430) - this.skill * 130;
        }
        if (this.clickAt !== null && now >= this.clickAt) {
          const err = st.radius() * (1.3 - this.skill) * (this.rng() - 0.5);
          out.push(s.pointerDown(this.x + err, this.y + err, now));
          this.clickAt = null;
        }
      } else {
        this.aimed = null;
        this.clickAt = null;
        // rare early click, like a real nervous player
        if (next && next.openAt - t < 300 && this.rng() < 0.002 * (1 - this.skill)) out.push(s.pointerDown(this.x, this.y, now));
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
