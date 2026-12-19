// @ts-check
/**
 * Public address of the take-home card page. The booth itself runs offline from localhost;
 * only the visitor's phone opens this link.
 * - A hosted copy (any https site, such as a fork's GitHub Pages) uses its own card.html.
 * - Override for a single machine with ?card=https://example.com/card.html
 */
export const PUBLIC_CARD_URL = "https://hanoul823.github.io/sky-limit/card.html";

/** @returns {string} */
export function cardBase() {
  const override = new URLSearchParams(location.search).get("card");
  if (override && /^https:\/\//.test(override)) return override;
  if (location.protocol === "https:") return new URL("card.html", location.href).href;
  return PUBLIC_CARD_URL;
}

/**
 * How big the targets are drawn and how far the crosshair moves for the mouse, from the size of the play
 * window. It follows the window's diagonal, so the gap between targets and their size grow together: a
 * maximized window and a small one give the same course. 1.2 on a full 1920 x 1080 screen, the booth.
 * Fingers keep a floor of 0.7, so a phone target stays bigger than a fingertip.
 * @param {number} w
 * @param {number} h
 * @param {boolean} [touch]
 */
export function fieldScale(w, h, touch = false) {
  const s = (1.2 * Math.hypot(w, h)) / Math.hypot(1920, 1080);
  return Math.max(touch ? 0.7 : 0.4, s);
}
