// @ts-check
/**
 * Public address of the take-home card page. The booth itself runs offline;
 * only the visitor's phone opens this link. Set it to the deployed site before the event.
 * Override for a single machine with ?card=https://example.com/card.html
 */
export const PUBLIC_CARD_URL = "https://sky-limit.pages.dev/card.html";

/** @returns {string} */
export function cardBase() {
  const override = new URLSearchParams(location.search).get("card");
  return override && /^https:\/\//.test(override) ? override : PUBLIC_CARD_URL;
}
