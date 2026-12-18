// @ts-check
/**
 * Stage backdrops drawn over the sky: a lane for Last Hit, a firing range for Flick.
 * They stay dark and low-contrast so every target keeps its contrast against the background.
 */

/** The time the tower's beacon last took back an escaped drone, on the performance.now() clock. */
export const TOWER = { alarmAt: -Infinity };

/**
 * Where an escaped drone flies back to: the tower's beacon.
 * @param {number} w
 * @param {number} h
 */
export function towerPoint(w, h) {
  return { x: w / 2, y: h * 0.36 - h * 0.1 - w * 0.022 * 1.07 };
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

  // Enemy tower on the horizon, with battlements, a lit window and a beacon. The drones come
  // from it; one that gets away flies back in and sets the beacon flashing.
  const th = h * 0.1, tw = w * 0.022, bh = tw * 0.32;
  const alarm = now < TOWER.alarmAt ? 0 : Math.max(0, 1 - (now - TOWER.alarmAt) / 700);
  g.fillStyle = "#1A1436";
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
  g.fillStyle = `rgba(255,107,91,${0.35 + 0.55 * alarm})`;
  g.fillRect(vx - tw * 0.12, hy - th * 0.62, tw * 0.24, th * 0.26);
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
  g.strokeStyle = "rgba(142,197,255,0.07)";
  g.lineWidth = 2;
  for (let x = w / 16; x < w; x += w / 8) {
    g.beginPath();
    g.moveTo(x, wallTop);
    g.lineTo(x, wallBottom);
    g.stroke();
  }
  // range lights along the top of the wall
  g.fillStyle = "rgba(255,211,107,0.35)";
  g.shadowColor = "#FFD36B";
  g.shadowBlur = 12;
  for (let x = w / 16; x < w; x += w / 8) g.fillRect(x - 18, wallTop - 3, 36, 4);
  g.shadowBlur = 0;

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
