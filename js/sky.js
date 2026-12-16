// @ts-check
import { mulberry32, range } from "./rng.js";
import { COLORS } from "./draw.js";

/**
 * @typedef {{ x: number, y: number, s: number, v: number, bumps: number[][], far: boolean,
 *   fill?: CanvasGradient }} Cloud
 */

/**
 * Animated sky background: gradient, stars, two layers of flat-bottomed clouds, far ridges with a glow
 * behind them. Fixed-size arrays, so no memory growth.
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
  }

  /**
   * @param {CanvasRenderingContext2D} g
   * @param {number} w
   * @param {number} h
   * @param {number} now
   */
  render(g, w, h, now) {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, COLORS.inkDeep);
    grad.addColorStop(0.55, COLORS.ink);
    grad.addColorStop(1, "#3B2E55");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    const t = now / 1000;
    for (const s of this.stars) {
      g.fillStyle = `rgba(255,255,255,${0.2 + 0.4 * Math.abs(Math.sin(t * 0.7 + s.a * 6))})`;
      const size = s.big ? 3 : 2;
      g.fillRect(s.x * w, s.y * h, size, size);
    }

    // Glow low on the horizon, like arena lights behind the hills.
    const glow = g.createRadialGradient(w / 2, h * 1.05, 0, w / 2, h * 1.05, h * 0.75);
    glow.addColorStop(0, "rgba(255,107,91,0.22)");
    glow.addColorStop(1, "rgba(255,107,91,0)");
    g.fillStyle = glow;
    g.fillRect(0, h * 0.3, w, h * 0.7);

    const unit = Math.max(0.6, Math.min(w, h) / 900);
    for (const c of this.clouds) if (c.far) this.cloud(g, c, w, h, t, unit);
    this.ridge(g, w, h, this.ridges[0], 0.8, 0.09, "#2A2149");
    this.ridge(g, w, h, this.ridges[1], 0.87, 0.07, "#211A3B");
    for (const c of this.clouds) if (!c.far) this.cloud(g, c, w, h, t, unit);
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
