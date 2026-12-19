// @ts-check
import { fieldScale } from "../config.js";
import { range } from "../rng.js";
import { lastHitScore, LAST_HIT_DAMAGE } from "../scoring.js";
import { drawDrone, DISPLAY, MOTION } from "../draw.js";
import { TOWER, drawLane, drawHoverShadow, towerPoint } from "../arena.js";

/** Shortest time between two drones turning gold, so you can take one and still reach the next. */
export const LAST_HIT_GAP_MS = 350;
/** How long an escaped drone takes to fly back to the tower (ms). */
const ESCAPE_MS = 520;

/**
 * Word shown under each last hit.
 * @param {number} ms time from the bar turning gold to the click
 */
export function lastHitLabel(ms) {
  if (ms < 220) return "LIGHTNING!";
  if (ms < 300) return "CLEAN";
  if (ms < 420) return "GOOD";
  return "JUST IN TIME";
}

/**
 * @typedef {{ fx: number, fy: number, spawnAt: number, ticks: { at: number, hp: number }[], openAt: number, closeAt: number,
 *   state: "alive" | "hit" | "lost", shownAt: number | null, endAt: number, earlyAt: number,
 *   rot: number, rotAt: number }} Drone (rot and rotAt only turn the propellers on screen)
 * fx, fy: position as a share of the screen. spawnAt, ticks, openAt, closeAt: ms from the stage start.
 */

/**
 * Stage 1, inspired by last-hitting in lane games: storm drones lose health on their own.
 * When a drone's bar turns gold your hit is enough to finish it. Click it then. Too early wastes the hit,
 * too late and the lane takes it. Measures reaction time on a real game cue, plus reading which bar drops first.
 * The whole schedule is made up front from the seed, so every player on today's course sees the same drones.
 */
export class LastHitStage {
  static title = "LAST HIT";
  static hint = "Click a drone the moment its bar turns gold.";
  /** The lane drawn behind this stage, also during its intro. */
  static backdrop = drawLane;

  /** @param {{ rng: () => number, now: number, w: number, h: number, durationMs?: number, hard?: boolean, touch?: boolean }} o */
  constructor(o) {
    this.rng = o.rng;
    this.w = o.w;
    this.h = o.h;
    this.start = o.now;
    this.duration = o.durationMs ?? 20000;
    this.hard = !!o.hard;
    /** Played by finger: targets keep a fingertip's size on a small screen. */
    this.touch = !!o.touch;
    /** @type {Drone[]} */
    this.drones = [];
    this.makeWaves();
    /** Reaction time of each last hit (ms from the frame that first showed the gold bar). */
    /** @type {number[]} */
    this.times = [];
    /** When each last hit landed, in ms from the stage start (for the ghost race). */
    /** @type {number[]} */
    this.hitAt = [];
    /** Clicks on a drone before its bar turned gold. */
    this.falseStarts = 0;
    this.lost = 0;
    /** Things that happened on their own this frame, for effects (a drone taken by the lane). */
    /** @type {{ type: "lost", x: number, y: number }[]} */
    this.events = [];
    this.lastText = "";
    this.lastLabel = "";
    this.lastAt = -Infinity;
    /** Where the last hit drone was, so its time floats up from it. */
    this.lastX = 0;
    this.lastY = 0;
    this.lastNow = o.now;
    this.done = false;
  }

  makeWaves() {
    const waveEvery = 4600;
    const perWave = 4;
    for (let wave = 0; 300 + wave * waveEvery + 1300 < this.duration - 900; wave++) {
      const spawnAt = 300 + wave * waveEvery;
      // When each drone of the wave turns gold, at least LAST_HIT_GAP_MS apart: two bars turning gold
      // together left one of them impossible to take. Random times in a shorter range, sorted, then
      // pushed apart by the gap, keep them random and still inside 1.3 to 3.7 s after the spawn.
      const opens = Array.from({ length: perWave }, () => range(this.rng, 1300, 3700 - (perWave - 1) * LAST_HIT_GAP_MS))
        .sort((a, b) => a - b)
        .map((o, j) => spawnAt + o + j * LAST_HIT_GAP_MS);
      // Which lane position turns gold first is random too.
      for (let j = opens.length - 1; j > 0; j--) {
        const m = Math.floor(this.rng() * (j + 1));
        [opens[j], opens[m]] = [opens[m], opens[j]];
      }
      for (let i = 0; i < perWave; i++) {
        const openAt = opens[i];
        if (openAt > this.duration - 900) continue; // a shortened stage ends before this one would turn gold
        const k = openAt / this.duration;
        const window = (700 - 280 * k) * (this.hard ? 0.85 : 1);
        // Health drops in uneven chunks until it is low enough for your hit.
        const n = 3 + Math.floor(this.rng() * 3);
        const final = range(this.rng, 6, LAST_HIT_DAMAGE - 2);
        /** @type {{ at: number, hp: number }[]} */
        const ticks = [];
        let hp = 100;
        const step = (openAt - spawnAt - 450) / (n + 1);
        const jitter = Math.min(120, step / 3); // small enough that the chunks keep their order
        for (let j = 1; j <= n; j++) {
          const at = spawnAt + 450 + step * j + range(this.rng, -jitter, jitter);
          hp = Math.max(LAST_HIT_DAMAGE + 4, hp - range(this.rng, 8, (hp - LAST_HIT_DAMAGE) / (n - j + 1) * 1.6));
          ticks.push({ at, hp: Math.round(hp) });
        }
        ticks.push({ at: openAt, hp: Math.round(final) });
        this.drones.push({
          fx: 0.2 + i * 0.2 + range(this.rng, -0.04, 0.04),
          fy: range(this.rng, 0.42, 0.72),
          spawnAt, ticks, openAt, closeAt: openAt + window,
          state: "alive", shownAt: null, endAt: 0, earlyAt: -Infinity, rot: 0, rotAt: 0,
        });
      }
    }
  }

  /**
   * @param {number} w
   * @param {number} h
   */
  resize(w, h) {
    this.w = w;
    this.h = h;
  }

  radius() {
    return fieldScale(this.w, this.h, this.touch) * (this.hard ? 36 : 40);
  }

  /** @param {Drone} d */
  pos(d) {
    // a phone held upright has a tall, narrow lane: the drones sit lower, nearer the thumbs
    const fy = this.h > this.w * 1.2 && this.w < 640 ? 0.12 + d.fy * 0.92 : d.fy * 0.92;
    return { x: d.fx * this.w, y: 110 + fy * (this.h - 110) };
  }

  /**
   * Health of a drone at a time in the stage (ms from the start).
   * @param {Drone} d
   * @param {number} t
   */
  hp(d, t) {
    let hp = 100;
    for (const tick of d.ticks) if (tick.at <= t) hp = tick.hp;
    return hp;
  }

  /**
   * Drones on screen and still standing.
   * @param {number} now
   * @returns {Drone[]}
   */
  alive(now) {
    const t = now - this.start;
    return this.drones.filter((d) => d.state === "alive" && d.spawnAt <= t);
  }

  /** Drones whose window has opened so far (hit, lost or open now). */
  opened() {
    return this.drones.filter((d) => d.state !== "alive" || d.shownAt !== null).length;
  }

  get cs() {
    return this.times.length;
  }

  progress(now = this.lastNow) {
    return Math.min(1, (now - this.start) / this.duration);
  }

  /** @param {number} now */
  update(now) {
    this.lastNow = now;
    if (this.done) return;
    const t = now - this.start;
    for (const d of this.drones) {
      if (d.state !== "alive") continue;
      // Time from the frame that first shows the gold bar, as in a reaction test.
      if (t >= d.openAt && d.shownAt === null) d.shownAt = now;
      if (t >= d.closeAt) {
        d.state = "lost";
        d.endAt = now;
        this.lost++;
        this.events.push({ type: "lost", ...this.pos(d) });
        TOWER.alarmAt = now + ESCAPE_MS * 0.8; // the beacon flashes as the drone arrives
      }
    }
    if (t >= this.duration) this.done = true;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} now
   */
  pointerDown(x, y, now) {
    if (this.done) return "none";
    const r = this.radius() * 1.4; // the propellers reach about 1.37 radii out
    let best = null, bestD = Infinity;
    for (const d of this.alive(now)) {
      const p = this.pos(d);
      const dist = Math.hypot(x - p.x, y - p.y);
      if (dist <= r && dist < bestD) { best = d; bestD = dist; }
    }
    if (!best) return "none";
    if (best.shownAt === null) {
      best.earlyAt = now;
      this.falseStarts++;
      return "miss";
    }
    const ms = Math.max(0, now - best.shownAt);
    best.state = "hit";
    best.endAt = now;
    this.times.push(ms);
    this.hitAt.push(Math.round(now - this.start));
    this.lastText = `${Math.round(ms)} ms`;
    this.lastLabel = lastHitLabel(ms);
    this.lastAt = now;
    const hit = this.pos(best);
    this.lastX = hit.x;
    this.lastY = hit.y;
    return "hit";
  }

  /**
   * @param {number} _x
   * @param {number} _y
   */
  pointerMove(_x, _y) {}

  /** Effects queued since the last call. */
  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  hud() {
    return `${this.cs} CS`;
  }

  result() {
    const r = lastHitScore({ times: this.times, falseStarts: this.falseStarts, lost: this.lost });
    return { ...r, times: [...this.times], hitAt: [...this.hitAt], falseStarts: this.falseStarts, lost: this.lost, cs: this.cs };
  }

  /**
   * Shows the rule in play over a first-time player's drones: WAIT over a white bar and CLICK! over a
   * gold one. The labels go away after three last hits.
   * @param {CanvasRenderingContext2D} g
   * @param {Drone} d
   * @param {{ x: number, y: number }} p
   * @param {number} r
   * @param {boolean} open
   * @param {number} t ms into the stage
   * @param {number} now
   */
  drawPrompt(g, d, p, r, open, t, now) {
    if (!open && (this.times.length > 0 || t - d.spawnAt < 300)) return; // WAIT only until the first hit
    const y = p.y - r * 2.05;
    g.save();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,0.75)";
    g.shadowBlur = 8;
    if (open) {
      const beat = 0.5 + 0.5 * Math.sin(now / 70);
      g.font = `700 ${Math.round(r * 0.62 + 4 * beat)}px ${DISPLAY}`;
      g.fillStyle = "#FFD36B";
      g.fillText(this.touch ? "TAP!" : "CLICK!", p.x, y);
      // a gold ring closing in on the drone
      g.strokeStyle = `rgba(255,211,107,${0.4 + 0.5 * beat})`;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(p.x, p.y, r * (1.9 - 0.3 * beat), 0, Math.PI * 2);
      g.stroke();
    } else {
      g.font = `700 ${Math.round(r * 0.45)}px ${DISPLAY}`;
      g.fillStyle = "rgba(255,255,255,0.6)";
      g.fillText("WAIT", p.x, y);
    }
    g.restore();
  }

  /**
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number} now
   */
  render(g, w, h, now) {
    const t = now - this.start;
    const r = this.radius();
    for (const d of this.drones) {
      if (d.spawnAt > t) continue;
      const lost = d.state === "lost";
      // an escaped drone flies back to the tower, shrinking into the distance
      const k = lost ? Math.min(1, (now - d.endAt) / ESCAPE_MS) : 0;
      const fade = d.state === "alive" ? Math.min(1, (t - d.spawnAt) / 250)
        : lost ? 1 - k : Math.max(0, 1 - (now - d.endAt) / 220);
      if (fade <= 0) continue;
      let p = this.pos(d);
      if (lost) {
        const to = towerPoint(w, h), e = k * k;
        p = { x: p.x + (to.x - p.x) * e, y: p.y + (to.y - p.y) * e };
      }
      const open = d.state === "alive" && d.shownAt !== null;
      const left = open ? Math.max(0, 1 - (t - d.openAt) / (d.closeAt - d.openAt)) : 0;
      if (!lost) drawHoverShadow(g, p.x, p.y, r, fade);
      g.save();
      g.globalAlpha = fade;
      // propellers speed up once the drone turns gold, and race as it flies off; the angle carries
      // over so they don't jump
      const speed = lost ? 0.045 : open ? 0.03 : 0.018;
      d.rot += Math.min(100, now - (d.rotAt || now)) * speed * MOTION.pace;
      d.rotAt = now;
      drawDrone(g, p.x, p.y + Math.sin(now / 300 + d.fx * 9) * 3 * (1 - k), r * (1 - 0.75 * k), this.hp(d, t) / 100,
        LAST_HIT_DAMAGE / 100, open, left, now - d.earlyAt < 260, lost, d.rot);
      g.restore();
      if (!lost && this.times.length < 3) this.drawPrompt(g, d, p, r, open, t, now);
    }
    // Playtesters stood still through the first wave, not knowing what to do: until a player has
    // taken a last hit and two drones got away, the rule stays on screen.
    if (this.times.length === 0 && this.lost >= 2) {
      const word = this.touch ? "Tap" : "Click";
      g.save();
      g.font = `700 ${Math.round(Math.min(30, this.w / 22))}px ${DISPLAY}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.shadowColor = "rgba(0,0,0,0.8)";
      g.shadowBlur = 12;
      g.fillStyle = "#FFD36B";
      g.globalAlpha = 0.75 + 0.25 * Math.sin(now / 180);
      g.fillText(`${word} a drone when its bar turns GOLD`, this.w / 2, this.h * 0.86); // the empty foot of the lane
      g.restore();
    }
    // The hit's time rises from the drone you broke. It used to sit at a fixed spot over the tower,
    // where it covered the beacon and read as part of the tower.
    if (now - this.lastAt < 650) {
      const k = (now - this.lastAt) / 650;
      const text = `${this.lastText}  ${this.lastLabel}`;
      g.save();
      g.globalAlpha = 1 - k * k;
      g.font = `700 32px ${DISPLAY}`;
      g.textAlign = "center";
      const half = g.measureText(text).width / 2 + 16;
      const x = Math.min(this.w - half, Math.max(half, this.lastX));
      const y = Math.max(140, this.lastY - this.radius() * 2.2 - 24 * k);
      g.shadowColor = "rgba(0,0,0,0.7)";
      g.shadowBlur = 10;
      g.fillStyle = "#FFD36B";
      g.fillText(text, x, y);
      g.restore();
    }
  }
}
