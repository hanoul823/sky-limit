// @ts-check
import { mulberry32, range } from "./rng.js";
import { COLORS, MOTION } from "./draw.js";

/**
 * @typedef {{ x: number, y: number, s: number, v: number, bumps: number[][], far: boolean,
 *   fill?: CanvasGradient }} Cloud
 */

/**
 * Animated sky background: gradient, stars, two layers of flat-bottomed clouds, far ridges with a glow
 * behind them. Fixed-size arrays, so no memory growth.
 *
 * The run climbs as it goes: Last Hit is on the ground at dusk, Flick is deeper into the night, and
 * Track is up above the clouds as dawn comes up, with the hills sunk below a sea of cloud and wind
 * streaking past. `climb` is the stage (0, 1, 2) and the sky eases toward it over about a second.
 */
export class Sky {
  /** @param {number} seed */
  constructor(seed = 9) {
    const rng = mulberry32(seed);
    /** @param {boolean} far */
    const cloud = (far) => {
      const n = 3 + Math.floor(rng() * 2);
      return {
      x: rng(),
      y: far ? range(rng, 0.1, 0.45) : range(rng, 0.25, 0.8),
      s: far ? range(rng, 0.45, 0.75) : range(rng, 0.9, 1.4),
      v: far ? range(rng, 0.002, 0.005) : range(rng, 0.006, 0.012),
      // [x offset, radius] for each puff on top of the flat base, in base units
      bumps: Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * range(rng, 0.85, 1.05), range(rng, 0.55, 0.95)]),
      far,
      };
    };
    /** @type {Cloud[]} */
    this.clouds = [...Array.from({ length: 7 }, () => cloud(true)), ...Array.from({ length: 5 }, () => cloud(false))];
    this.stars = Array.from({ length: 70 }, () => ({ x: rng(), y: rng() * 0.55, a: rng(), big: rng() < 0.12 }));
    // Two ridge lines across the horizon, as heights 0..1 at fixed steps.
    this.ridges = [0, 1].map((k) => Array.from({ length: 33 }, (_, i) => 0.5 + 0.28 * Math.sin(i * (0.55 + k * 0.3) + k * 2) + 0.2 * Math.sin(i * 1.7 + k) * rng()));
    // The cloud sea under Track: two rows of big puffs, [x 0..1, radius share of height, height wobble].
    this.sea = [0, 1].map((row) => {
      const n = 11 + row * 3;
      return Array.from({ length: n }, (_, i) => [i / n, range(rng, 0.07, 0.11) + row * 0.02, rng()]);
    });
    // Wind streaks while above the clouds: [y 0..1, length share of width, speed, phase].
    this.wind = Array.from({ length: 12 }, () => [range(rng, 0.08, 0.8), range(rng, 0.05, 0.12), range(rng, 0.5, 0.9), rng()]);
    /** Which stage the sky is showing (0 ground, 1 night, 2 above the clouds), and where it has got to. */
    this.climb = 0;
    this.level = 0;
    this.levelAt = -Infinity;
  }

  /**
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number} now
   */
  render(g, w, h, now) {
    const dt = Math.min(100, Math.max(0, now - this.levelAt));
    this.levelAt = now;
    this.level += (this.climb - this.level) * Math.min(1, dt / 450);
    const night = Math.min(1, this.level) - Math.max(0, Math.min(1, this.level - 1)); // peaks on Flick
    const up = Math.max(0, Math.min(1, this.level - 1)); // above the clouds on Track

    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, COLORS.inkDeep);
    grad.addColorStop(0.55, COLORS.ink);
    grad.addColorStop(1, `rgb(${mix([59, 46, 85], night > up ? [40, 33, 70] : [92, 62, 96], Math.max(night * 0.8, up))})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    const t = now / 1000;
    for (const s of this.stars) {
      g.fillStyle = `rgba(255,255,255,${(0.2 + 0.4 * Math.abs(Math.sin(t * 0.7 + s.a * 6))) * (1 - 0.55 * up * (1 - s.y))})`;
      const size = s.big ? 3 : 2;
      g.fillRect(s.x * w, s.y * h, size, size);
    }

    // Glow low on the horizon, like arena lights behind the hills; on Track it is the dawn, warmer and wider.
    const reach = h * (0.75 + 0.25 * up);
    const glow = g.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, reach);
    const [gr, gg, gb] = mix([255, 107, 91], [255, 170, 110], up);
    glow.addColorStop(0, `rgba(${gr},${gg},${gb},${0.22 - 0.08 * night + 0.1 * up})`);
    glow.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
    g.fillStyle = glow;
    g.fillRect(0, h * 1.05 - reach, w, reach); // the whole circle's height, so no edge shows

    const unit = Math.max(0.6, Math.min(w, h) / 900);
    for (const c of this.clouds) if (c.far) this.cloud(g, c, w, h, t, unit);
    // the hills sink out of sight as the run climbs above the clouds
    const sink = up * 0.3;
    if (sink < 0.2) {
      this.ridge(g, w, h, this.ridges[0], 0.8 + sink, 0.09, "#2A2149");
      this.ridge(g, w, h, this.ridges[1], 0.87 + sink, 0.07, "#211A3B");
    }
    if (up > 0.01) this.cloudSea(g, w, h, t, up);
    for (const c of this.clouds) if (!c.far) this.cloud(g, c, w, h, t, unit);
    if (up > 0.01) this.windStreaks(g, w, h, t, up);
  }

  /**
   * The sea of cloud the run flies over on Track, rising into view from below. It drifts left a
   * little faster than the sky clouds, so you feel yourself flying over it.
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number} t seconds
   * @param {number} up 0..1
   */
  cloudSea(g, w, h, t, up) {
    const rise = h * 0.2 * up;
    // Each row's shading is built once per screen height and drawn shifted down to the row's base.
    if (this.seaFillH !== h) {
      this.seaFillH = h;
      this.seaFill = [0, 1].map((k) => {
        const fill = g.createLinearGradient(0, -h * 0.16, 0, h * 0.3);
        // lit faintly from the dawn above, dark underneath; the front row darker so the two separate
        fill.addColorStop(0, k ? "rgba(74,60,112,0.85)" : "rgba(128,112,170,0.3)");
        fill.addColorStop(0.5, k ? "rgba(40,32,72,0.95)" : "rgba(70,58,110,0.4)");
        fill.addColorStop(1, k ? "rgba(26,21,50,1)" : "rgba(40,32,72,0.5)");
        return fill;
      });
    }
    this.sea.forEach((row, k) => {
      const base = h + h * 0.06 - rise * (k ? 0.75 : 1);
      const speed = (k ? 0.012 : 0.007) * MOTION.pace;
      g.save();
      g.translate(0, base);
      g.fillStyle = this.seaFill[k];
      g.beginPath();
      g.rect(0, 0, w, h - base + 2);
      for (const [x, r, wob] of row) {
        const px = ((((x - t * speed) % 1) + 1) % 1) * w * 1.1 - w * 0.05;
        const pr = h * r;
        const py = -pr * (0.25 + 0.2 * wob);
        g.moveTo(px + pr, py);
        g.arc(px, py, pr, 0, Math.PI * 2);
      }
      g.fill();
      g.restore();
    });
  }

  /**
   * Thin streaks of wind blowing past right to left while above the clouds. Faint: the starship must
   * stay the brightest moving thing on screen.
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number} t seconds
   * @param {number} up 0..1
   */
  windStreaks(g, w, h, t, up) {
    // One fading streak shape, built once per width and stretched to each streak's length.
    if (this.windFadeW !== w) {
      this.windFadeW = w;
      this.windFade = g.createLinearGradient(0, 0, 1, 0);
      this.windFade.addColorStop(0, "rgba(220,230,255,0.16)");
      this.windFade.addColorStop(1, "rgba(220,230,255,0)");
    }
    g.save();
    g.globalAlpha = up;
    g.fillStyle = this.windFade;
    for (const [y, len, speed, ph] of this.wind) {
      const span = w * (1 + len) + w * 0.2;
      const x = w * 1.1 - (((t * speed * MOTION.pace * 0.55 + ph) % 1) * span);
      g.save();
      g.translate(x, y * h);
      g.scale(w * len, 1);
      g.fillRect(0, -0.75, 1, 1.5);
      g.restore();
    }
    g.restore();
  }

  /**
   * One flat-bottomed cloud, lit from above. Faint on purpose: clouds sit behind targets and must never hide one.
   * @param {CanvasRenderingContext2D} g
   * @param {Cloud} c
   * @param {number} w
   * @param {number} h
   * @param {number} t
   * @param {number} unit
   */
  cloud(g, c, w, h, t, unit) {
    const base = 46 * c.s * unit;
    const x = (((c.x + t * c.v) % 1.4) - 0.2) * w;
    const y = c.y * h;
    const half = base * (c.bumps.length * 0.5 + 0.4);
    if (!c.fill) {
      // Built once in the cloud's own coordinates and reused every frame.
      c.fill = g.createLinearGradient(0, -base * 1.6, 0, 0);
      const a = c.far ? 0.07 : 0.11;
      c.fill.addColorStop(0, `rgba(214,226,255,${a})`);
      c.fill.addColorStop(1, `rgba(150,160,220,${a * 0.35})`);
    }
    g.save();
    g.translate(x, y);
    g.fillStyle = c.fill;
    g.beginPath();
    g.roundRect(-half, -base * 0.55, half * 2, base * 0.55, base * 0.27);
    for (const [bx, br] of c.bumps) {
      g.moveTo(bx * base + br * base, -base * 0.4);
      g.arc(bx * base, -base * 0.4, br * base, 0, Math.PI * 2);
    }
    g.fill();
    g.restore();
  }

  /**
   * A soft ridge line along the bottom of the screen.
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number[]} pts heights 0..1
   * @param {number} top y of the ridge's middle, as a share of the height
   * @param {number} amp ridge height, as a share of the height
   * @param {string} color
   */
  ridge(g, w, h, pts, top, amp, color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    pts.forEach((p, i) => g.lineTo((i / (pts.length - 1)) * w, h * (top - amp * p)));
    g.lineTo(w, h);
    g.closePath();
    g.fill();
  }
}

/**
 * Blend two RGB colors.
 * @param {number[]} a
 * @param {number[]} b
 * @param {number} k how far toward b, from 0 to 1
 * @returns {number[]}
 */
function mix(a, b, k) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * k));
}
