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
