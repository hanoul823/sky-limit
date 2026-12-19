// @ts-check
/**
 * Stage backdrops drawn over the sky: a lane for Last Hit, a firing range for Flick.
 * They stay dark and low-contrast so every target keeps its contrast against the background.
 */

import { DISPLAY } from "./draw.js";

/** The time the tower's beacon last took back an escaped drone, on the performance.now() clock. */
export const TOWER = { alarmAt: -Infinity };

/**
 * Where an escaped drone flies back to: the tower's beacon.
 * @param {number} w
 * @param {number} h
 */
export function towerPoint(w, h) {
  const { th, tw, bh } = towerSize(w, h);
  return { x: w / 2, y: h * 0.36 - th - bh - tw * 0.75 };
}

/**
 * The tower's body height, half width and battlement height.
 * @param {number} w
 * @param {number} h
 */
function towerSize(w, h) {
  const tw = Math.min(w * 0.03, h * 0.06);
  return { th: h * 0.13, tw, bh: tw * 0.32 };
}

/**
 * Last Hit: a lane running from a tower on the horizon toward the player.
 * @param {CanvasRenderingContext2D} g
 * @param {number} w
 * @param {number} h
 * @param {number} now
 */
export function drawLane(g, w, h, now) {
  const hy = h * 0.36; // horizon
  const vx = w / 2;
  const farHalf = w * 0.07, nearHalf = w * 0.75;
  const edge = (/** @type {number} */ z) => farHalf + (nearHalf - farHalf) * z; // half width at depth z (0 far, 1 near)
  const yAt = (/** @type {number} */ z) => hy + (h - hy) * z;

  g.save();
  // floor
  const floor = g.createLinearGradient(0, hy, 0, h);
  floor.addColorStop(0, "rgba(9,14,32,0.6)");
  floor.addColorStop(1, "rgba(9,14,32,0.94)");
  g.fillStyle = floor;
  g.beginPath();
  g.moveTo(vx - farHalf, hy);
  g.lineTo(vx + farHalf, hy);
  g.lineTo(vx + nearHalf, h);
  g.lineTo(vx - nearHalf, h);
  g.closePath();
  g.fill();

  // cross lines scroll toward the player: the lane is moving
  const t = (now / 1000) * 0.35;
  for (let k = 0; k < 9; k++) {
    const z = Math.pow((k + (t % 1)) / 9, 2);
    g.strokeStyle = `rgba(142,197,255,${0.05 + 0.13 * z})`;
    g.lineWidth = 1 + 2 * z;
    g.beginPath();
    g.moveTo(vx - edge(z), yAt(z));
    g.lineTo(vx + edge(z), yAt(z));
    g.stroke();
  }
  // lane edges with a soft glow
  g.shadowColor = "rgba(142,197,255,0.6)";
  g.shadowBlur = 10;
  g.strokeStyle = "rgba(142,197,255,0.4)";
  g.lineWidth = 3;
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(vx + side * farHalf, hy);
    g.lineTo(vx + side * nearHalf, h);
    g.stroke();
  }
  g.shadowBlur = 0;

  // runway lights just outside both edges, riding toward you with the cross lines
  for (let k = 0; k < 9; k++) {
    const z = Math.pow((k + 0.5 + (t % 1)) / 9, 2);
    if (z > 1) continue;
    const size = 2 + 5 * z;
    g.fillStyle = k % 2 ? `rgba(142,197,255,${0.25 + 0.6 * z})` : `rgba(255,211,107,${0.25 + 0.6 * z})`;
    g.shadowColor = k % 2 ? "#8EC5FF" : "#FFD36B";
    g.shadowBlur = 4 + 10 * z;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.arc(vx + side * (edge(z) + 6 + 18 * z), yAt(z), size, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.shadowBlur = 0;

  // Enemy tower on the horizon, with battlements, a lit window and a beacon. The drones come
  // from it; one that gets away flies back in and sets the beacon flashing.
  const { th, tw, bh } = towerSize(w, h);
  const alarm = now < TOWER.alarmAt ? 0 : Math.max(0, 1 - (now - TOWER.alarmAt) / 700);
  // a red haze around its foot, so it reads as lit from inside against the dark horizon
  const haze = g.createRadialGradient(vx, hy, 0, vx, hy, tw * 4);
  haze.addColorStop(0, `rgba(255,107,91,${0.18 + 0.25 * alarm})`);
  haze.addColorStop(1, "rgba(255,107,91,0)");
  g.fillStyle = haze;
  g.fillRect(vx - tw * 4, hy - tw * 4, tw * 8, tw * 4);
  const body = g.createLinearGradient(vx - tw, 0, vx + tw, 0);
  body.addColorStop(0, "#2B2052");
  body.addColorStop(0.45, "#1E1740");
  body.addColorStop(1, "#140F2C");
  g.fillStyle = body;
  g.strokeStyle = `rgba(255,107,91,${0.35 + 0.55 * alarm})`;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(vx - tw, hy);
  g.lineTo(vx - tw * 0.6, hy - th);
  g.lineTo(vx - tw * 0.6, hy - th - bh);
  g.lineTo(vx - tw * 0.2, hy - th - bh);
  g.lineTo(vx - tw * 0.2, hy - th);
  g.lineTo(vx + tw * 0.2, hy - th);
  g.lineTo(vx + tw * 0.2, hy - th - bh);
  g.lineTo(vx + tw * 0.6, hy - th - bh);
  g.lineTo(vx + tw * 0.6, hy - th);
  g.lineTo(vx + tw, hy);
  g.closePath();
  g.fill();
  g.stroke();
  // a column of slit windows, the lowest flickering like something moving inside
  for (let k = 0; k < 3; k++) {
    const flick = k === 2 ? 0.75 + 0.25 * Math.sin(now / 90) * Math.sin(now / 37) : 1;
    g.fillStyle = `rgba(255,${k ? 150 : 107},${k ? 110 : 91},${(0.45 + 0.5 * alarm) * flick})`;
    g.fillRect(vx - tw * 0.1, hy - th * (0.82 - k * 0.27), tw * 0.2, th * 0.15);
  }
  // rim light down its left edge from the sky
  g.strokeStyle = "rgba(142,197,255,0.35)";
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(vx - tw + 2, hy - 1);
  g.lineTo(vx - tw * 0.6 + 2, hy - th);
  g.stroke();
  const pulse = 0.6 + 0.4 * Math.sin(now / 400);
  const by = hy - th - bh - tw * 0.75, gem = tw * (0.6 + 0.35 * alarm);
  g.fillStyle = `rgba(255,107,91,${Math.min(1, 0.55 + 0.35 * pulse + alarm)})`;
  g.shadowColor = "#FF6B5B";
  g.shadowBlur = 18 * pulse + 30 * alarm;
  g.beginPath();
  g.moveTo(vx, by - gem);
  g.lineTo(vx + gem * 0.6, by);
  g.lineTo(vx, by + gem);
  g.lineTo(vx - gem * 0.6, by);
  g.closePath();
  g.fill();
  g.shadowBlur = 0;
  if (alarm > 0) {
    g.strokeStyle = `rgba(255,107,91,${alarm})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(vx, by, tw * (1 + 3 * (1 - alarm)), 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

/**
 * Soft shadow on the lane under a drone, so it reads as hovering over the floor.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x
 * @param {number} y drone centre
 * @param {number} r drone radius
 * @param {number} alpha
 */
export function drawHoverShadow(g, x, y, r, alpha) {
  g.save();
  g.fillStyle = `rgba(0,0,0,${0.35 * alpha})`;
  g.beginPath();
  g.ellipse(x, y + r * 1.9, r * 0.95, r * 0.24, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/**
 * Flick: a firing range with a back wall, range lights and a floor grid.
 * @param {CanvasRenderingContext2D} g
 * @param {number} w
 * @param {number} h
 * @param {number} floorY where the covers stand
 */
export function drawRange(g, w, h, floorY) {
  const wallTop = h * 0.2, wallBottom = h * 0.5;
  g.save();
  // back wall
  const wall = g.createLinearGradient(0, wallTop, 0, wallBottom);
  wall.addColorStop(0, "rgba(13,20,42,0.55)");
  wall.addColorStop(1, "rgba(13,20,42,0.88)");
  g.fillStyle = wall;
  g.fillRect(0, wallTop, w, wallBottom - wallTop);
  // Lamps along the top of the wall, each throwing a cone of warm light down it, and between them
  // the paper targets of the range, faint and numbered. Kept dim: the monsters and allies have to win.
  const lamp = Math.max(14, w * 0.012);
  for (let i = 0, x = w / 16; x < w; i++, x += w / 8) {
    const cone = g.createLinearGradient(0, wallTop, 0, wallBottom);
    cone.addColorStop(0, "rgba(255,211,107,0.08)");
    cone.addColorStop(1, "rgba(255,211,107,0)");
    g.fillStyle = cone;
    g.beginPath();
    g.moveTo(x - lamp * 0.8, wallTop + 2);
    g.lineTo(x + lamp * 0.8, wallTop + 2);
    g.lineTo(x + w / 30, wallBottom);
    g.lineTo(x - w / 30, wallBottom);
    g.closePath();
    g.fill();
    // hood and bulb
    g.fillStyle = "#0B1226";
    g.beginPath();
    g.moveTo(x - lamp, wallTop + 3);
    g.lineTo(x - lamp * 0.55, wallTop - 6);
    g.lineTo(x + lamp * 0.55, wallTop - 6);
    g.lineTo(x + lamp, wallTop + 3);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(255,211,107,0.9)";
    g.shadowColor = "#FFD36B";
    g.shadowBlur = 14;
    g.fillRect(x - lamp * 0.7, wallTop + 1, lamp * 1.4, 3);
    g.shadowBlur = 0;
    // paper target between this lamp and the next
    if (x + w / 16 < w) {
      const tx = x + w / 16, ty = wallTop + (wallBottom - wallTop) * 0.5, tr = Math.min((wallBottom - wallTop) * 0.2, w * 0.05);
      // (capped by the width too, so on a tall narrow screen the targets don't run into each other)
      g.strokeStyle = "rgba(142,197,255,0.09)";
      g.lineWidth = 2;
      for (const k of [1, 0.62, 0.25]) {
        g.beginPath();
        g.arc(tx, ty, tr * k, 0, Math.PI * 2);
        g.stroke();
      }
      g.fillStyle = "rgba(142,197,255,0.16)";
      g.font = `600 ${Math.round(tr * 0.42)}px ${DISPLAY}`;
      g.textAlign = "center";
      g.fillText(String(i + 1).padStart(2, "0"), tx, ty + tr * 1.65);
    }
  }

  // floor with a grid running to a point far behind the wall
  const floor = g.createLinearGradient(0, wallBottom, 0, h);
  floor.addColorStop(0, "rgba(9,14,32,0.92)");
  floor.addColorStop(1, "rgba(9,14,32,0.8)");
  g.fillStyle = floor;
  g.fillRect(0, wallBottom, w, h - wallBottom);
  g.strokeStyle = "rgba(142,197,255,0.09)";
  g.lineWidth = 1.5;
  const vx = w / 2, vy = wallBottom - h * 0.25;
  for (let k = -10; k <= 10; k++) {
    const bx = vx + k * w * 0.12;
    const tx = vx + (bx - vx) * ((wallBottom - vy) / (h - vy));
    g.beginPath();
    g.moveTo(tx, wallBottom);
    g.lineTo(bx, h);
    g.stroke();
  }
  for (let k = 1; k <= 6; k++) {
    const y = wallBottom + (h - wallBottom) * Math.pow(k / 6, 1.6);
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  // the line the covers stand on
  g.strokeStyle = "rgba(142,197,255,0.25)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, floorY);
  g.lineTo(w, floorY);
  g.stroke();
  g.restore();
}
