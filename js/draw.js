// @ts-check
/** Shared colors and drawing helpers. All art is drawn in code: no external assets. */

export const COLORS = {
  ink: "#14213D",
  inkDeep: "#0B1428",
  coral: "#FF6B5B",
  coralSoft: "#FFB4A8",
  sky: "#8EC5FF",
  mint: "#7CF2C6",
  white: "#FFFFFF",
  dim: "rgba(255,255,255,0.6)",
};

export const FONT = `"Segoe UI", "Helvetica Neue", Arial, sans-serif`;

/**
 * @param {CanvasRenderingContext2D} g
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @param {string} color
 */
export function drawCenteredText(g, text, x, y, size, color) {
  g.save();
  g.font = `800 ${size}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 12;
  g.fillText(text, x, y);
  g.restore();
}

/**
 * Enemy marker: a coral diamond with a shrinking timer ring.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} lifeLeft 0..1
 */
export function drawEnemy(g, x, y, r, lifeLeft) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, 0, r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeLeft);
  g.stroke();
  g.rotate(Math.PI / 4);
  g.fillStyle = COLORS.coral;
  g.shadowColor = COLORS.coral;
  g.shadowBlur = 18;
  g.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
  g.fillStyle = COLORS.white;
  g.fillRect(-r * 0.2, -r * 0.2, r * 0.4, r * 0.4);
  g.restore();
}

/**
 * Ally marker: a sky-blue circle with a wing mark. Do not shoot.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
export function drawAlly(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.fillStyle = COLORS.sky;
  g.shadowColor = COLORS.sky;
  g.shadowBlur = 16;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = COLORS.ink;
  g.lineWidth = 5;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(-r * 0.5, r * 0.05);
  g.quadraticCurveTo(0, -r * 0.55, r * 0.5, r * 0.05);
  g.stroke();
  g.restore();
}

/**
 * The glider you follow in the tracking stage.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} angle
 * @param {boolean} locked
 */
export function drawGlider(g, x, y, r, angle, locked) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = locked ? COLORS.mint : "rgba(255,255,255,0.5)";
  g.lineWidth = locked ? 5 : 3;
  g.beginPath();
  g.arc(0, 0, r * 1.1, 0, Math.PI * 2);
  g.stroke();
  g.rotate(angle);
  g.fillStyle = locked ? COLORS.mint : COLORS.white;
  g.shadowColor = locked ? COLORS.mint : COLORS.white;
  g.shadowBlur = locked ? 22 : 8;
  g.beginPath();
  g.moveTo(r * 0.9, 0);
  g.lineTo(-r * 0.6, -r * 0.6);
  g.lineTo(-r * 0.3, 0);
  g.lineTo(-r * 0.6, r * 0.6);
  g.closePath();
  g.fill();
  g.restore();
}

export const STAT_LABELS = ["REACTION", "FLICK", "TRACK"];

/**
 * Three-axis skill radar. Your shape in coral, today's crowd average as a dashed outline.
 * @param {CanvasRenderingContext2D} g
 * @param {number} cx
 * @param {number} cy
 * @param {number} r
 * @param {number[]} scores 0..1000 each
 * @param {number[] | null} avg crowd average, or null
 * @param {number} [grow] 0..1 animation progress
 */
export function drawRadar(g, cx, cy, r, scores, avg, grow = 1) {
  const angle = (/** @type {number} */ i) => -Math.PI / 2 + (i * Math.PI * 2) / 3;
  const pt = (/** @type {number} */ i, /** @type {number} */ v) => [cx + Math.cos(angle(i)) * r * v, cy + Math.sin(angle(i)) * r * v];
  const poly = (/** @type {number[]} */ vals) => {
    g.beginPath();
    vals.forEach((v, i) => { const [x, y] = pt(i, v); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); });
    g.closePath();
  };
  g.save();
  g.lineWidth = 1;
  g.strokeStyle = "rgba(255,255,255,0.18)";
  for (const k of [0.25, 0.5, 0.75, 1]) { poly([k, k, k]); g.stroke(); }
  for (let i = 0; i < 3; i++) {
    const [x, y] = pt(i, 1);
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke();
  }
  if (avg) {
    g.setLineDash([6, 6]);
    g.strokeStyle = COLORS.sky;
    g.lineWidth = 2;
    poly(avg.map((v) => v / 1000));
    g.stroke();
    g.setLineDash([]);
  }
  const vals = scores.map((v) => Math.max(0.04, (v / 1000) * grow));
  poly(vals);
  g.fillStyle = "rgba(255,107,91,0.35)";
  g.fill();
  g.strokeStyle = COLORS.coral;
  g.lineWidth = 3;
  g.stroke();
  vals.forEach((v, i) => {
    const [x, y] = pt(i, v);
    g.fillStyle = COLORS.white;
    g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
  });
  g.font = `800 ${Math.round(r * 0.14)}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  STAT_LABELS.forEach((label, i) => {
    const [x, y] = pt(i, 1.22);
    g.fillStyle = COLORS.dim;
    g.fillText(label, x, y);
    g.fillStyle = COLORS.white;
    g.fillText(String(Math.round(scores[i] * grow)), x, y + r * 0.16);
  });
  g.restore();
}

/**
 * Crosshair cursor.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 */
export function drawCrosshair(g, x, y) {
  g.save();
  g.strokeStyle = COLORS.white;
  g.lineWidth = 2;
  g.shadowColor = "rgba(0,0,0,0.6)";
  g.shadowBlur = 4;
  const s = 10, gap = 4;
  g.beginPath();
  g.moveTo(x - s - gap, y); g.lineTo(x - gap, y);
  g.moveTo(x + gap, y); g.lineTo(x + s + gap, y);
  g.moveTo(x, y - s - gap); g.lineTo(x, y - gap);
  g.moveTo(x, y + gap); g.lineTo(x, y + s + gap);
  g.stroke();
  g.fillStyle = COLORS.coral;
  g.fillRect(x - 1.5, y - 1.5, 3, 3);
  g.restore();
}

/**
 * The leader's ghost in the track stage: a faint dashed ring with their initials.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {string} who initials
 */
export function drawGhostCrosshair(g, x, y, who) {
  g.save();
  g.globalAlpha = 0.7;
  g.strokeStyle = COLORS.sky;
  g.lineWidth = 2;
  g.setLineDash([5, 4]);
  g.beginPath();
  g.arc(x, y, 13, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = COLORS.sky;
  g.font = `800 15px ${FONT}`;
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText(who, x + 19, y - 15);
  g.restore();
}
