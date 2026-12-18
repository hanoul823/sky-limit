// @ts-check
import { DISPLAY } from "./draw.js";

/**
 * Hit sparks, confetti, floating text and screen shake.
 * Everything lives in fixed-size pools that are reused, so a full day of play never grows memory.
 */
export const MAX_PARTICLES = 400;
export const MAX_TEXTS = 16;
export const MAX_RINGS = 8;
const FLASH_MS = 320;

export class Fx {
  constructor() {
    this.p = Array.from({ length: MAX_PARTICLES }, () => ({
      alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, age: 0, size: 0, color: "", gravity: 0, spin: 0, rot: 0, rect: false,
    }));
    this.next = 0;
    this.t = Array.from({ length: MAX_TEXTS }, () => ({ alive: false, x: 0, y: 0, text: "", color: "", size: 0, age: 0, life: 0 }));
    this.nextText = 0;
    this.rings = Array.from({ length: MAX_RINGS }, () => ({ alive: false, x: 0, y: 0, color: "", radius: 0, age: 0, life: 0 }));
    this.nextRing = 0;
    /** Full-screen tint after hitting an ally: color and ms left. */
    this.flashColor = "";
    this.flashLeft = 0;
    this.shakeAmp = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    /** Reduced motion: no screen shake, fewer sparks and confetti. */
    this.calm = false;
  }

  /** Oldest particle is overwritten when the pool is full. */
  slot() {
    const s = this.p[this.next];
    this.next = (this.next + 1) % MAX_PARTICLES;
    return s;
  }

  /**
   * Radial burst of sparks.
   * @param {number} x
   * @param {number} y
   * @param {string} color
   * @param {number} n
   * @param {number} speed px/s
   */
  burst(x, y, color, n = 14, speed = 380) {
    if (this.calm) { n = Math.ceil(n / 3); speed *= 0.5; }
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const v = speed * (0.4 + Math.random() * 0.8);
      Object.assign(this.slot(), {
        alive: true, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 380 + Math.random() * 260, age: 0,
        size: 2 + Math.random() * 3, color, gravity: 300, spin: 0, rot: 0, rect: false,
      });
    }
  }

  /**
   * Pieces that tumble away and fall, such as a drone's propellers.
   * @param {number} x
   * @param {number} y
   * @param {string} color
   * @param {number} n
   * @param {number} size px
   */
  debris(x, y, color, n = 4, size = 14) {
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.PI / 4 + (Math.random() - 0.5) * 0.5;
      const v = (this.calm ? 120 : 260) * (0.7 + Math.random() * 0.6);
      Object.assign(this.slot(), {
        alive: true, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: 650, age: 0,
        size, color, gravity: 900, spin: this.calm ? 0 : (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 8), rot: a, rect: true,
      });
    }
  }

  /**
   * A ring that grows out from a point and fades.
   * @param {number} x
   * @param {number} y
   * @param {string} color
   * @param {number} radius px it grows to
   */
  ring(x, y, color, radius = 60) {
    const s = this.rings[this.nextRing];
    this.nextRing = (this.nextRing + 1) % MAX_RINGS;
    Object.assign(s, { alive: true, x, y, color, radius, age: 0, life: 320 });
  }

  /**
   * Tint the edges of the screen for a moment. Reduced motion keeps it faint.
   * @param {string} color an rgb() color
   */
  flash(color) {
    this.flashColor = color;
    this.flashLeft = FLASH_MS;
  }

  /**
   * Single drifting mote (tracking trail).
   * @param {number} x
   * @param {number} y
   * @param {string} color
   */
  mote(x, y, color) {
    Object.assign(this.slot(), {
      alive: true, x, y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, life: 420, age: 0,
      size: 2 + Math.random() * 2, color, gravity: 0, spin: 0, rot: 0, rect: false,
    });
  }

  /**
   * Confetti falling from the top edge.
   * @param {number} w
   * @param {number} n
   * @param {string[]} colors
   */
  confetti(w, n, colors) {
    if (this.calm) n = Math.ceil(n / 5);
    for (let i = 0; i < n; i++) {
      Object.assign(this.slot(), {
        alive: true, x: Math.random() * w, y: -20 - Math.random() * 200, vx: (Math.random() - 0.5) * 120,
        vy: 120 + Math.random() * 160, life: 3200 + Math.random() * 1200, age: 0, size: 5 + Math.random() * 5,
        color: colors[i % colors.length], gravity: 60, spin: (Math.random() - 0.5) * 10, rot: Math.random() * 6, rect: true,
      });
    }
  }

  /**
   * Floating text that rises and fades.
   * @param {number} x
   * @param {number} y
   * @param {string} text
   * @param {string} color
   * @param {number} size
   */
  text(x, y, text, color, size = 28) {
    const s = this.t[this.nextText];
    this.nextText = (this.nextText + 1) % MAX_TEXTS;
    Object.assign(s, { alive: true, x, y, text, color, size, age: 0, life: 800 });
  }

  /** @param {number} amp px */
  shake(amp) {
    if (this.calm) return;
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }

  /** @param {number} dt ms */
  update(dt) {
    const s = dt / 1000;
    for (const q of this.p) {
      if (!q.alive) continue;
      q.age += dt;
      if (q.age >= q.life) { q.alive = false; continue; }
      q.vy += q.gravity * s;
      q.x += q.vx * s;
      q.y += q.vy * s;
      q.rot += q.spin * s;
    }
    for (const q of this.t) {
      if (!q.alive) continue;
      q.age += dt;
      if (q.age >= q.life) q.alive = false;
    }
    for (const q of this.rings) {
      if (!q.alive) continue;
      q.age += dt;
      if (q.age >= q.life) q.alive = false;
    }
    this.flashLeft = Math.max(0, this.flashLeft - dt);
    this.shakeAmp *= Math.pow(0.0015, s); // fast decay
    if (this.shakeAmp < 0.3) this.shakeAmp = 0;
    this.shakeX = (Math.random() - 0.5) * 2 * this.shakeAmp;
    this.shakeY = (Math.random() - 0.5) * 2 * this.shakeAmp;
  }

  /** @param {CanvasRenderingContext2D} g */
  render(g) {
    g.save();
    for (const q of this.rings) {
      if (!q.alive) continue;
      const k = q.age / q.life;
      g.globalAlpha = 1 - k;
      g.strokeStyle = q.color;
      g.lineWidth = 2 + 5 * (1 - k);
      g.beginPath();
      g.arc(q.x, q.y, q.radius * (0.35 + 0.65 * (1 - Math.pow(1 - k, 2))), 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    for (const q of this.p) {
      if (!q.alive) continue;
      g.globalAlpha = 1 - q.age / q.life;
      g.fillStyle = q.color;
      if (q.rect) {
        g.save();
        g.translate(q.x, q.y);
        g.rotate(q.rot);
        g.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2);
        g.restore();
      } else {
        g.beginPath();
        g.arc(q.x, q.y, q.size, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const q of this.t) {
      if (!q.alive) continue;
      const k = q.age / q.life;
      g.globalAlpha = 1 - k * k;
      g.font = `700 ${q.size * (1 + 0.25 * Math.min(1, k * 6))}px ${DISPLAY}`;
      g.fillStyle = q.color;
      g.shadowColor = "rgba(0,0,0,0.5)";
      g.shadowBlur = 8;
      g.fillText(q.text, q.x, q.y - k * 50);
    }
    g.restore();
  }

  /**
   * The edge tint, drawn over everything in screen pixels.
   * @param {CanvasRenderingContext2D} g
   */
  renderFlash(g) {
    if (this.flashLeft <= 0) return;
    const k = this.flashLeft / FLASH_MS;
    const w = g.canvas.width, h = g.canvas.height;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.hypot(w, h) / 2);
    v.addColorStop(0, this.flashColor.replace("rgb(", "rgba(").replace(")", ",0)"));
    v.addColorStop(1, this.flashColor.replace("rgb(", "rgba(").replace(")", `,${(this.calm ? 0.25 : 0.65) * k})`));
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
    g.restore();
  }

  liveCount() {
    return this.p.filter((q) => q.alive).length;
  }

  clear() {
    for (const q of this.p) q.alive = false;
    for (const q of this.t) q.alive = false;
    for (const q of this.rings) q.alive = false;
    this.flashLeft = 0;
    this.shakeAmp = 0;
  }
}
