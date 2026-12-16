// @ts-check
/**
 * Tells the leaderboard window about new scores.
 * BroadcastChannel works between windows of the same browser with no network.
 * The "storage" event is a fallback for browsers without BroadcastChannel.
 */
export const CHANNEL = "skylimit";

/** @param {(msg: any) => void} onMessage */
export function createBus(onMessage) {
  /** @type {BroadcastChannel | null} */
  let ch = null;
  if (typeof BroadcastChannel !== "undefined") {
    ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (ev) => onMessage(ev.data);
  }
  const onStorage = (/** @type {StorageEvent} */ ev) => {
    if (ev.key && ev.key.startsWith("skylimit.")) onMessage({ type: "refresh" });
  };
  window.addEventListener("storage", onStorage);
  return {
    /** @param {any} msg */
    post(msg) {
      if (ch) ch.postMessage(msg);
    },
    close() {
      if (ch) ch.close();
      window.removeEventListener("storage", onStorage);
    },
  };
}
