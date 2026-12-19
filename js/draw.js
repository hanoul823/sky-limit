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

/** Gold marks a drone you can finish now. */
export const GOLD = "#FFD36B";

/** Where the player is aiming, in canvas pixels; monsters look at it. NaN when unknown. */
export const AIM = { x: NaN, y: NaN };

/**
 * Reduced motion for the drawings. Small motion inside a target (propellers, waving hands) only
 * slows down: Windows turns reduced motion on whenever "Animation effects" is off, and a drone
 * with frozen propellers reads as broken. Shake, flashes and drifting move to the screen-wide fx.
 */
export const MOTION = { calm: false, /** speed of small in-target motion */ get pace() { return this.calm ? 0.5 : 1; } };

export const FONT = `"Segoe UI", "Helvetica Neue", Arial, sans-serif`;
/** Display face for big canvas text (bundled in assets/fonts, SIL OFL). */
export const DISPLAY = `"Chakra Petch", ${FONT}`;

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
  g.font = `700 ${size}px ${DISPLAY}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 12;
  g.fillText(text, x, y);
  g.restore();
}

/**
 * Enemy marker: a spiky coral space monster with one slit-pupil eye, fangs and a shrinking timer ring.
 * The spikes keep it apart from the round allies by shape as well as color.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} lifeLeft 0..1, the timer ring; 0 draws no ring
 * @param {number} [age] ms since it peeked out: the eye snaps open over the first 160 ms
 * @param {{ x: number, y: number } | null} [look] a point the pupil turns toward (the crosshair)
 */
export function drawEnemy(g, x, y, r, lifeLeft, age = Infinity, look = null) {
  g.save();
  g.translate(x, y);
  // in its last 30% it narrows its eye and bares its teeth: it is about to duck back
  const fury = lifeLeft > 0 ? Math.min(1, Math.max(0, (0.3 - lifeLeft) / 0.3)) : 0;
  // it breathes: the spikes swell and settle
  const breath = Number.isFinite(age) ? Math.sin(age / 110) * 0.05 * MOTION.pace : 0;
  if (lifeLeft > 0) {
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeLeft);
    g.stroke();
  }
  // Spiky body: ten points, the two at the top drawn longer as horns.
  const spikes = 10;
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = -Math.PI / 2 + Math.PI / spikes + (i * Math.PI) / spikes;
    const horn = i === spikes * 2 - 2 || i === 0;
    const rr = i % 2 === 0 ? r * ((horn ? 1.12 : 0.98) + breath) : r * (0.72 + breath * 0.4);
    if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  const body = g.createRadialGradient(0, -r * 0.2, r * 0.1, 0, 0, r * 1.05);
  body.addColorStop(0, COLORS.coralSoft);
  body.addColorStop(0.45, COLORS.coral);
  body.addColorStop(1, "#B8243F");
  g.fillStyle = body;
  g.shadowColor = COLORS.coral;
  g.shadowBlur = 20;
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = "#5A0E22";
  g.lineWidth = Math.max(1.5, r * 0.06);
  g.lineJoin = "round";
  g.stroke();
  // One big yellow eye with a slit pupil. It snaps open as the monster peeks out, follows the
  // crosshair, and narrows when time is nearly up.
  const open = Math.min(1, Math.max(0, age / 160));
  const eye = open * (1 - 0.45 * fury);
  if (open < 0.15) {
    g.strokeStyle = "#1A0208";
    g.lineWidth = Math.max(2, r * 0.07);
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(-r * 0.32, -r * 0.1);
    g.quadraticCurveTo(0, -r * 0.02, r * 0.32, -r * 0.1);
    g.stroke();
  } else {
    const ex = 0, ey = -r * 0.1, rx = r * 0.36, ry = r * 0.28 * eye;
    g.fillStyle = "#FFE27A";
    g.beginPath();
    g.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    let px = 0, py = 0;
    if (look && Number.isFinite(look.x)) {
      const dx = look.x - x, dy = look.y - (y + ey), d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / (r * 3)); // close in, it looks straight at you
      px = (dx / d) * k * rx * 0.55;
      py = (dy / d) * k * ry * 0.3;
    }
    g.save();
    g.beginPath();
    g.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "#1A0208";
    g.beginPath();
    g.ellipse(ex + px, ey + py, r * 0.075, r * 0.25 * eye, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // the glint sits inside the eye, on the upper right of the pupil
    if (eye > 0.4) {
      g.fillStyle = COLORS.white;
      g.beginPath();
      g.arc(ex + px + r * 0.1, ey + py - ry * 0.4, r * 0.05, 0, Math.PI * 2);
      g.fill();
    }
  }
  // A wide mouth with fangs.
  g.fillStyle = "#2A0612";
  g.beginPath();
  g.moveTo(-r * 0.4, r * 0.24);
  g.quadraticCurveTo(0, r * (0.68 + 0.16 * fury), r * 0.4, r * 0.24);
  g.quadraticCurveTo(0, r * 0.4, -r * 0.4, r * 0.24);
  g.fill();
  g.fillStyle = COLORS.white;
  for (const [fx, len] of [[-0.21, 0.16], [-0.07, 0.1], [0.07, 0.1], [0.21, 0.16]]) {
    g.beginPath();
    g.moveTo(r * (fx - 0.055), r * 0.31);
    g.lineTo(r * (fx + 0.055), r * 0.31);
    g.lineTo(r * fx, r * (0.31 + len));
    g.closePath();
    g.fill();
  }
  g.restore();
}

/**
 * Ally marker: a sky-blue disc with a person holding both hands up, the "don't shoot" figure of a
 * shooting range, so it reads as a person to spare before anyone learns the colors.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} [wave] -1..1, the waving hands: -1 apart, 1 swung in over the head
 */
export function drawAlly(g, x, y, r, wave = 0) {
  g.save();
  g.translate(x, y);
  g.fillStyle = COLORS.sky;
  g.shadowColor = COLORS.sky;
  g.shadowBlur = 16;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = COLORS.white;
  g.lineWidth = Math.max(2, r * 0.08);
  g.beginPath();
  g.arc(0, 0, r * 0.94, 0, Math.PI * 2);
  g.stroke();
  // The figure is cut off at the rim, like someone standing behind a window.
  g.beginPath();
  g.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = COLORS.ink;
  g.strokeStyle = COLORS.ink;
  g.lineCap = "round";
  g.lineJoin = "round";
  // Arms raised from the shoulders, waving over the head: the hands swing in toward each other
  // and back out, a "don't shoot" signal. wave -1..1 maps from hands apart to nearly crossed.
  const swing = ((wave + 1) / 2) * MOTION.pace; // 0 = apart, 1 = together
  g.lineWidth = r * 0.15;
  for (const side of [-1, 1]) {
    const up = (-0.15 - 0.2 * swing) * side; // upper arm leans in from vertical-ish
    const fore = (0.15 - 0.85 * swing) * side; // forearm: a little out when apart, well in when together
    const sx = side * r * 0.2, sy = r * 0.12;
    const elx = sx + Math.cos(-Math.PI / 2 + side * 0.85 + up) * r * 0.42;
    const ely = sy + Math.sin(-Math.PI / 2 + side * 0.85 + up) * r * 0.42;
    const hx = elx + Math.sin(fore) * r * 0.34;
    const hy = ely - Math.cos(fore) * r * 0.34;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(elx, ely);
    g.lineTo(hx, hy);
    g.stroke();
    g.beginPath();
    g.arc(hx, hy, r * 0.11, 0, Math.PI * 2);
    g.fill();
  }
  // Head and shoulders.
  g.beginPath();
  g.arc(0, -r * 0.2, r * 0.2, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(-r * 0.34, r);
  g.lineTo(-r * 0.34, r * 0.24);
  g.quadraticCurveTo(-r * 0.34, r * 0.06, -r * 0.16, r * 0.06);
  g.lineTo(r * 0.16, r * 0.06);
  g.quadraticCurveTo(r * 0.34, r * 0.06, r * 0.34, r * 0.24);
  g.lineTo(r * 0.34, r);
  g.closePath();
  g.fill();
  g.restore();
}

/**
 * The starship you follow in the tracking stage: a swept-wing fighter, nose first along its path,
 * with a canopy, wingtip lights and an engine flame. On target the ring, glow and flame turn mint.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} angle
 * @param {boolean} locked
 * @param {Flight | null} [fly] how it is flying right now; leave out for a still picture
 */
export function drawGlider(g, x, y, r, angle, locked, fly = null) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = locked ? COLORS.mint : "rgba(255,255,255,0.5)";
  g.lineWidth = locked ? 5 : 3;
  g.beginPath();
  g.arc(0, 0, r * 1.1, 0, Math.PI * 2);
  g.stroke();
  g.rotate(angle);
  drawShip(g, r, locked, fly);
  g.restore();
}

/**
 * @typedef {{ now: number, thrust: number, bank: number }} Flight
 * now: ms clock for the flame flicker and the wingtip blink; thrust: 0..1, how fast it is going;
 * bank: -1..1, how hard it is turning (the wings narrow as it rolls into the turn).
 */

/**
 * The starship itself, nose along +x, in the caller's frame.
 * @param {CanvasRenderingContext2D} g
 * @param {number} r
 * @param {boolean} locked
 * @param {Flight | null} [fly]
 */
function drawShip(g, r, locked, fly = null) {
  const lit = locked ? COLORS.mint : COLORS.coral;
  const now = fly ? fly.now : 0;
  g.save();
  // rolling into a turn shows the wings edge-on, so they narrow
  if (fly) g.scale(1, 1 - 0.38 * Math.min(1, Math.abs(fly.bank)));
  // engine flame out of the tail: longer the faster it flies, and it flickers
  const flicker = fly ? (Math.sin(now / 31) * 0.6 + Math.sin(now / 17) * 0.4) * 0.1 * MOTION.pace : 0;
  const tail = r * ((fly ? 0.85 + 0.55 * fly.thrust : 1.05) + flicker);
  const flame = g.createLinearGradient(-r * 0.5, 0, -tail, 0);
  flame.addColorStop(0, "#FFFFFF");
  flame.addColorStop(0.35, lit);
  flame.addColorStop(1, locked ? "rgba(124,242,198,0)" : "rgba(255,107,91,0)");
  g.fillStyle = flame;
  g.beginPath();
  g.moveTo(-r * 0.48, -r * 0.15);
  g.quadraticCurveTo(-r * 0.75 - (tail - r) * 0.3, -r * 0.1, -tail, 0);
  g.quadraticCurveTo(-r * 0.75 - (tail - r) * 0.3, r * 0.1, -r * 0.48, r * 0.15);
  g.closePath();
  g.fill();
  g.shadowColor = locked ? COLORS.mint : "rgba(255,255,255,0.8)";
  g.shadowBlur = locked ? 22 : 10;
  // swept wings
  g.fillStyle = locked ? "#BFF5E4" : "#C9D8F2";
  g.beginPath();
  g.moveTo(r * 0.25, -r * 0.12);
  g.lineTo(-r * 0.42, -r * 0.82);
  g.lineTo(-r * 0.62, -r * 0.78);
  g.lineTo(-r * 0.42, -r * 0.12);
  g.closePath();
  g.moveTo(r * 0.25, r * 0.12);
  g.lineTo(-r * 0.42, r * 0.82);
  g.lineTo(-r * 0.62, r * 0.78);
  g.lineTo(-r * 0.42, r * 0.12);
  g.closePath();
  g.fill();
  // hull, nose first
  const hull = g.createLinearGradient(0, -r * 0.25, 0, r * 0.25);
  hull.addColorStop(0, COLORS.white);
  hull.addColorStop(1, locked ? "#9BE8D0" : "#A9BEE6");
  g.fillStyle = hull;
  g.beginPath();
  g.moveTo(r * 0.98, 0);
  g.quadraticCurveTo(r * 0.55, -r * 0.24, -r * 0.1, -r * 0.24);
  g.lineTo(-r * 0.55, -r * 0.18);
  g.lineTo(-r * 0.55, r * 0.18);
  g.lineTo(-r * 0.1, r * 0.24);
  g.quadraticCurveTo(r * 0.55, r * 0.24, r * 0.98, 0);
  g.fill();
  g.shadowBlur = 0;
  // racing stripe and canopy
  g.fillStyle = lit;
  g.fillRect(-r * 0.5, -r * 0.05, r * 0.5, r * 0.1);
  g.fillStyle = COLORS.inkDeep;
  g.beginPath();
  g.ellipse(r * 0.34, 0, r * 0.24, r * 0.11, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = COLORS.sky;
  g.beginPath();
  g.ellipse(r * 0.38, -r * 0.03, r * 0.13, r * 0.05, 0, 0, Math.PI * 2);
  g.fill();
  // wingtip lights, blinking left then right like navigation strobes while it flies
  g.fillStyle = lit;
  for (const sy of [-1, 1]) {
    const on = !fly || ((now / 700 + (sy > 0 ? 0.5 : 0)) % 1) < 0.22;
    g.globalAlpha = on ? 1 : 0.3;
    if (on && fly) { g.shadowColor = lit; g.shadowBlur = 10; }
    g.beginPath();
    g.arc(-r * 0.55, sy * r * 0.8, r * (on && fly ? 0.09 : 0.07), 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
  }
  g.globalAlpha = 1;
  g.restore();
}

/**
 * A storm drone in the last-hit stage, with its health bar. The bar has a notch where your hit is enough.
 * Once finishable the bar turns gold and a ring closes around the drone (shape and color both change).
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r
 * @param {number} hp 0..1
 * @param {number} notch 0..1, where your hit finishes it
 * @param {boolean} open finishable now
 * @param {number} left 0..1 of the gold window left
 * @param {boolean} early just clicked too early
 * @param {boolean} lost taken by the lane
 * @param {number} [spin] propeller angle in radians
 * @param {number} [barScale] health bar thickness, larger in the stage intro's pictures
 */
export function drawDrone(g, x, y, r, hp, notch, open, left, early, lost, spin = 0, barScale = 1) {
  g.save();
  g.translate(x, y);
  // dark backing so the drone and its bar read the same over clouds and open sky
  if (!lost) {
    const halo = g.createRadialGradient(0, -r * 0.2, r * 0.5, 0, -r * 0.2, r * 1.9);
    halo.addColorStop(0, "rgba(8,13,30,0.7)");
    halo.addColorStop(1, "rgba(8,13,30,0)");
    g.fillStyle = halo;
    g.beginPath();
    g.arc(0, -r * 0.2, r * 1.9, 0, Math.PI * 2);
    g.fill();
  }
  drawQuad(g, r, open, lost, spin);
  if (open) {
    // closing ring: how long the window stays open
    g.strokeStyle = GOLD;
    g.lineWidth = 4;
    g.shadowColor = GOLD;
    g.shadowBlur = 14;
    g.beginPath();
    g.arc(0, 0, r * (1.45 + 0.45 * left), 0, Math.PI * 2);
    g.stroke();
    g.shadowBlur = 0;
  }
  // health bar
  const bw = r * 2.2, bh = Math.max(9, r * 0.28) * barScale, by = -r * 1.55 - (barScale - 1) * bh * 0.5;
  g.fillStyle = "rgba(11,20,40,0.85)";
  g.fillRect(-bw / 2 - 2, by - 2, bw + 4, bh + 4);
  // the empty part of the bar shows faintly, so a short bar reads as health that is almost gone
  g.fillStyle = "rgba(255,255,255,0.14)";
  g.fillRect(-bw / 2, by, bw, bh);
  g.fillStyle = open ? GOLD : early ? COLORS.coral : COLORS.white;
  g.fillRect(-bw / 2, by, bw * Math.max(0, Math.min(1, hp)), bh);
  g.fillStyle = "rgba(11,20,40,0.9)";
  g.fillRect(-bw / 2 + bw * notch - 1.5, by - 3, 3, bh + 6);
  g.restore();
}

/**
 * The quadcopter seen from above, centered in the caller's frame: four arms out to four propellers
 * around a body with a camera eye.
 * @param {CanvasRenderingContext2D} g
 * @param {number} r
 * @param {boolean} open
 * @param {boolean} lost
 * @param {number} spin propeller angle in radians
 */
function drawQuad(g, r, open, lost, spin) {
  const arm = lost ? "rgba(255,255,255,0.3)" : "#6B5BB0";
  const rotors = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => ({ x: sx * r * 0.74, y: sy * r * 0.6 }));
  g.strokeStyle = arm;
  g.lineWidth = r * 0.16;
  g.lineCap = "round";
  g.beginPath();
  for (const p of rotors) { g.moveTo(0, 0); g.lineTo(p.x, p.y); }
  g.stroke();
  rotors.forEach((p, i) => {
    // spinning blades read as a pale disc with two faint blade strokes
    g.fillStyle = lost ? "rgba(255,255,255,0.12)" : "rgba(196,186,255,0.28)";
    g.strokeStyle = lost ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.6)";
    g.lineWidth = Math.max(1.5, r * 0.05);
    g.beginPath();
    g.arc(p.x, p.y, r * 0.42, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // neighbors turn opposite ways, like a real quadcopter
    const dir = i === 0 || i === 3 ? 1 : -1;
    const a = (i * Math.PI) / 3 + 0.4 + dir * spin;
    const blade = (/** @type {number} */ ang, /** @type {string} */ color) => {
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(p.x - Math.cos(ang) * r * 0.38, p.y - Math.sin(ang) * r * 0.38);
      g.lineTo(p.x + Math.cos(ang) * r * 0.38, p.y + Math.sin(ang) * r * 0.38);
      g.stroke();
    };
    g.lineWidth = Math.max(2.5, r * 0.09);
    // a faint blade trailing behind the real one, so the turn shows even in a still frame
    if (spin && !lost) blade(a - dir * 0.45, "rgba(255,255,255,0.28)");
    blade(a, lost ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.92)");
    g.fillStyle = arm;
    g.beginPath();
    g.arc(p.x, p.y, r * 0.1, 0, Math.PI * 2);
    g.fill();
  });
  // body
  g.fillStyle = lost ? "rgba(255,255,255,0.3)" : "#43367A";
  g.strokeStyle = open ? GOLD : "rgba(255,255,255,0.8)";
  g.lineWidth = open ? 4 : 2.5;
  g.beginPath();
  g.roundRect(-r * 0.46, -r * 0.4, r * 0.92, r * 0.8, r * 0.26);
  g.fill();
  g.stroke();
  // camera eye
  g.fillStyle = lost ? "rgba(255,255,255,0.4)" : "#1B1438";
  g.beginPath();
  g.arc(0, r * 0.02, r * 0.26, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = open ? GOLD : COLORS.coralSoft;
  g.beginPath();
  g.arc(0, r * 0.02, r * 0.17, 0, Math.PI * 2);
  g.fill();
}

/**
 * Cover the flick targets peek out from behind.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x left
 * @param {number} y top
 * @param {number} w
 * @param {number} h
 * @param {string} [label] stencilled on the panel: A, B, C
 */
export function drawCover(g, x, y, w, h, label = "") {
  g.save();
  // shadow where the panel meets the floor
  g.fillStyle = "rgba(0,0,0,0.4)";
  g.beginPath();
  g.ellipse(x + w / 2, y + h, w * 0.75, 9, 0, 0, Math.PI * 2);
  g.fill();
  // body: dark metal, lit from the left
  const grad = g.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, "#2A3B66");
  grad.addColorStop(0.18, "#1F2D52");
  grad.addColorStop(1, "#16213F");
  g.fillStyle = grad;
  g.beginPath();
  g.roundRect(x, y, w, h, 8);
  g.fill();
  // the range lights catch the top of the panel
  const top = g.createLinearGradient(0, y, 0, y + h * 0.35);
  top.addColorStop(0, "rgba(255,211,107,0.1)");
  top.addColorStop(1, "rgba(255,211,107,0)");
  g.fillStyle = top;
  g.fillRect(x + 3, y, w - 6, h * 0.35);
  // stenciled letter, worn and faint
  if (label) {
    g.fillStyle = "rgba(142,197,255,0.16)";
    g.font = `700 ${Math.round(w * 0.5)}px ${DISPLAY}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, x + w / 2, y + h * 0.42);
  }
  // edges the targets slide past
  g.fillStyle = "rgba(142,197,255,0.55)";
  g.fillRect(x, y + 6, 3, h - 12);
  g.fillRect(x + w - 3, y + 6, 3, h - 12);
  // hazard cap
  const cap = Math.max(12, w * 0.1);
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, cap, [8, 8, 0, 0]);
  g.clip();
  g.fillStyle = "#0B1428";
  g.fillRect(x, y, w, cap);
  g.fillStyle = "rgba(255,211,107,0.85)";
  for (let sx = x - cap; sx < x + w; sx += cap * 1.4) {
    g.beginPath();
    g.moveTo(sx, y + cap);
    g.lineTo(sx + cap * 0.7, y + cap);
    g.lineTo(sx + cap * 1.4, y);
    g.lineTo(sx + cap * 0.7, y);
    g.closePath();
    g.fill();
  }
  g.restore();
  // panel seams and bolts
  g.strokeStyle = "rgba(142,197,255,0.12)";
  g.lineWidth = 2;
  for (let k = 1; k < 3; k++) {
    const sy = y + cap + ((h - cap) * k) / 3;
    g.beginPath();
    g.moveTo(x + 10, sy);
    g.lineTo(x + w - 10, sy);
    g.stroke();
  }
  g.fillStyle = "rgba(142,197,255,0.3)";
  for (const by of [y + cap + 12, y + h - 12]) {
    for (const bx of [x + 12, x + w - 12]) {
      g.beginPath();
      g.arc(bx, by, 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

/**
 * A shot that hit cover: a quick spark, then a dent that fades out over four seconds.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} age ms since the shot
 * @param {number} tilt radians, so no two sparks look alike
 */
export function drawBulletMark(g, x, y, age, tilt) {
  const fade = Math.max(0, 1 - age / 4000);
  if (fade <= 0) return;
  g.save();
  g.fillStyle = `rgba(5,9,20,${0.7 * fade})`;
  g.beginPath();
  g.arc(x, y, 4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = `rgba(142,197,255,${0.35 * fade})`;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(x, y, 6, 0, Math.PI * 2);
  g.stroke();
  if (age < 180) {
    const k = age / 180;
    g.strokeStyle = `rgba(255,211,107,${1 - k})`;
    g.lineWidth = 2;
    g.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const a = tilt + (i * Math.PI * 2) / 5;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * (4 + 6 * k), y + Math.sin(a) * (4 + 6 * k));
      g.lineTo(x + Math.cos(a) * (10 + 14 * k), y + Math.sin(a) * (10 + 14 * k));
      g.stroke();
    }
  }
  g.restore();
}

export const STAT_LABELS = ["LAST HIT", "FLICK", "TRACK"];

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
  const vals = scores.map((v) => Math.max(0.04, (v / 1000) * grow));
  poly(vals);
  g.fillStyle = "rgba(255,107,91,0.35)";
  g.fill();
  g.strokeStyle = COLORS.coral;
  g.lineWidth = 3;
  g.stroke();
  // today's average goes on top, or the player's fill and outline hide it where they overlap
  if (avg) {
    g.setLineDash([7, 5]);
    g.strokeStyle = COLORS.sky;
    g.lineWidth = 2.5;
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 3;
    poly(avg.map((v) => v / 1000));
    g.stroke();
    g.setLineDash([]);
    g.shadowBlur = 0;
  }
  vals.forEach((v, i) => {
    const [x, y] = pt(i, v);
    g.fillStyle = COLORS.white;
    g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
  });
  g.font = `700 ${Math.round(r * 0.14)}px ${DISPLAY}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  STAT_LABELS.forEach((label, i) => {
    const [x, y] = pt(i, 1.22);
    // the stage's own picture (drone, monster, starship) before its name, as on the tiles below
    const ir = r * 0.075;
    g.save();
    drawStageIcon(g, i, x - g.measureText(label).width / 2 - ir * 1.6, y, ir);
    g.restore();
    g.fillStyle = COLORS.dim;
    g.fillText(label, x, y);
    g.fillStyle = COLORS.white;
    g.fillText(String(Math.round(scores[i] * grow)), x, y + r * 0.16);
  });
  g.restore();
}

/**
 * The player's aim: a scope reticle (ring, crosshairs with a gap, a coral center dot).
 * On a shot it snaps tight and kicks back out with a muzzle flash ring.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} [fire] 1 right after a shot, falling to 0 over the recoil; 0 or omitted when idle
 */
export function drawCrosshair(g, x, y, fire = 0) {
  const R = 20;
  // Recoil: the ring closes in to 65% at the shot and eases back out.
  const ring = R * (1 - 0.35 * fire * fire);
  g.save();
  g.translate(x, y);
  if (fire > 0) {
    // muzzle flash: a ring that grows and fades
    g.strokeStyle = `rgba(255,211,107,${0.85 * fire})`;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, R * (2.1 - 1.1 * fire), 0, Math.PI * 2);
    g.stroke();
  }
  g.shadowColor = "rgba(0,0,0,0.65)";
  g.shadowBlur = 4;
  g.strokeStyle = fire > 0.5 ? GOLD : COLORS.white;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, ring, 0, Math.PI * 2);
  g.stroke();
  // crosshairs: thick posts outside the ring, thin lines inside, a gap at the middle
  const gap = 5;
  g.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    g.moveTo(dx * gap, dy * gap);
    g.lineTo(dx * (ring + 9), dy * (ring + 9));
  }
  g.lineWidth = 1.5;
  g.stroke();
  g.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    g.moveTo(dx * (ring - 4), dy * (ring - 4));
    g.lineTo(dx * (ring + 9), dy * (ring + 9));
  }
  g.lineWidth = 3.5;
  g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = COLORS.coral;
  g.beginPath();
  g.arc(0, 0, 2.2, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/**
 * The player's aim in the track stage: four lock-on corners around the crosshair point, wide enough
 * that the starship stays in plain view inside them. The corners close in and turn mint while on target.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {number} r the starship's radius
 * @param {boolean} locked
 * @param {number} [slip] 1 the moment a lock is lost, fading to 0: the corners flash coral and spring open
 */
export function drawLockReticle(g, x, y, r, locked, slip = 0) {
  const lost = !locked && slip > 0;
  const d = r * (locked ? 1.3 : 1.5 - 0.2 * slip * slip);
  const len = r * 0.45;
  g.save();
  g.translate(x, y);
  g.shadowColor = locked ? COLORS.mint : lost ? COLORS.coral : "rgba(0,0,0,0.65)";
  g.shadowBlur = locked ? 10 : lost ? 12 * slip : 4;
  g.strokeStyle = locked ? COLORS.mint : lost ? COLORS.coral : COLORS.white;
  g.lineWidth = 3;
  g.lineCap = "square";
  g.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.moveTo(sx * d, sy * (d - len));
    g.lineTo(sx * d, sy * d);
    g.lineTo(sx * (d - len), sy * d);
  }
  g.stroke();
  // short ticks at the edges and a dot in the middle mark the exact point
  g.lineWidth = 2;
  g.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    g.moveTo(dx * (d + 3), dy * (d + 3));
    g.lineTo(dx * (d + 11), dy * (d + 11));
  }
  g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = locked ? COLORS.mint : COLORS.coral;
  g.beginPath();
  g.arc(0, 0, 2.5, 0, Math.PI * 2);
  g.fill();
  if (locked) {
    g.font = `700 ${Math.round(Math.max(12, r * 0.38))}px ${DISPLAY}`;
    // under the bottom-right corner, clear of the label the track stage puts above the ship
    g.textAlign = "left";
    g.textBaseline = "top";
    g.fillText("LOCK", d - len, d + 5);
  }
  g.restore();
}

/**
 * The small picture for a stage on the result screen and the phone card: a drone, a monster, a starship.
 * @param {CanvasRenderingContext2D} g
 * @param {number} stage 0 Last Hit, 1 Flick, 2 Track
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
export function drawStageIcon(g, stage, x, y, r) {
  if (stage === 1) {
    drawEnemy(g, x, y, r * 0.85, 0);
    return;
  }
  g.save();
  g.translate(x, y);
  if (stage === 0) {
    drawQuad(g, r * 0.78, false, false, 0);
  } else {
    g.rotate(-0.6);
    g.shadowColor = COLORS.white;
    g.shadowBlur = 8;
    drawShip(g, r * 0.95, false);
  }
  g.restore();
}

/**
 * The leader's ghost in the track stage: a faint dashed ring with their initials.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y
 * @param {string} who initials
 * @param {boolean} [labelLeft] put the initials on the left (the ring is near the right edge)
 */
export function drawGhostCrosshair(g, x, y, who, labelLeft = false) {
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
  g.font = `700 15px ${DISPLAY}`;
  g.textAlign = labelLeft ? "right" : "left";
  g.textBaseline = "middle";
  g.fillText(who, labelLeft ? x - 19 : x + 19, y - 15);
  g.restore();
}
