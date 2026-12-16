// @ts-check
import { mulberry32, range } from "./rng.js";
import { COLORS } from "./draw.js";

/** Animated sky background: gradient, drifting clouds, a few stars. Fixed-size arrays, so no memory growth. */
export class Sky {
  /** @param {number} seed */
  constructor(seed = 9) {
    const rng = mulberry32(seed);
    this.clouds = Array.from({ length: 14 }, () => ({
      x: rng(), y: range(rng, 0.12, 0.95), s: range(rng, 0.5, 1.4),
      v: range(rng, 0.004, 0.014), puffs: Array.from({ length: 5 }, () => [range(rng, -1, 1), range(rng, -0.3, 0.3), range(rng, 0.5, 1)]),
    }));
    this.stars = Array.from({ length: 60 }, () => ({ x: rng(), y: rng() * 0.5, a: rng() }));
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
    grad.addColorStop(0.6, COLORS.ink);
    grad.addColorStop(1, "#3B2E55");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);

    const t = now / 1000;
    for (const s of this.stars) {
      g.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * Math.abs(Math.sin(t * 0.7 + s.a * 6))})`;
      g.fillRect(s.x * w, s.y * h, 2, 2);
    }

    for (const c of this.clouds) {
      const x = (((c.x + t * c.v) % 1.3) - 0.15) * w;
      const y = c.y * h;
      const base = 60 * c.s * Math.max(0.6, Math.min(w, h) / 900);
      // Faint on purpose: clouds sit behind targets and must never hide one.
      g.fillStyle = `rgba(255,255,255,${0.025 + 0.025 * c.s})`;
      for (const [dx, dy, r] of c.puffs) {
        g.beginPath();
        g.arc(x + dx * base * 1.6, y + dy * base, r * base, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}
