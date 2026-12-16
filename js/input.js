// @ts-check
/**
 * Mouse handling for multi-monitor booths. When the leaderboard sits on a second, extended screen,
 * a big flick can carry the normal cursor onto it and the click lands in the wrong window.
 * During a run the game locks the pointer to the canvas (Pointer Lock API) and moves its own crosshair
 * from the raw movement deltas, kept inside the game screen.
 */

/**
 * @param {{ x: number, y: number }} p current crosshair position
 * @param {number} dx movementX
 * @param {number} dy movementY
 * @param {number} w screen width
 * @param {number} h screen height
 * @returns {{ x: number, y: number }}
 */
export function applyMovement(p, dx, dy, w, h) {
  const fx = Number.isFinite(dx) ? dx : 0;
  const fy = Number.isFinite(dy) ? dy : 0;
  return {
    x: Math.min(w - 1, Math.max(0, p.x + fx)),
    y: Math.min(h - 1, Math.max(0, p.y + fy)),
  };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {boolean} wanted
 */
export function pointerLock(canvas, wanted) {
  const locked = () => document.pointerLockElement === canvas;
  return {
    locked,
    /** Must run inside a user gesture (click or key press). */
    request() {
      if (!wanted || locked() || !canvas.requestPointerLock) return;
      try {
        const r = /** @type {any} */ (canvas.requestPointerLock());
        if (r && typeof r.catch === "function") r.catch(() => {});
      } catch {
        // Some browsers refuse outside fullscreen or without a gesture; the game still works unlocked.
      }
    },
    release() {
      if (locked()) document.exitPointerLock();
    },
  };
}
