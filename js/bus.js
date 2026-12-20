// @ts-check
/**
 * Tells the leaderboard window about new scores.
 * BroadcastChannel works between windows of the same browser with no network.
 * The "storage" event is a fallback for browsers without BroadcastChannel.
 */
export const CHANNEL = "skylimit";
export const MESSAGE_KEY = "skylimit.bus.v1";

/**
 * @param {(msg: any) => void} onMessage
 * @param {{ setItem(k: string, v: string): void }} [storage]
 * @param {string} [namespace]
 */
export function createBus(onMessage, storage, namespace = "") {
  /** @type {BroadcastChannel | null} */
  let ch = null;
  let sequence = 0;
  const keyPrefix = namespace ? `${namespace}:` : "";
  const messageKey = `${keyPrefix}${MESSAGE_KEY}`;
  if (typeof BroadcastChannel !== "undefined") {
    ch = new BroadcastChannel(namespace ? `${CHANNEL}:${namespace}` : CHANNEL);
    ch.onmessage = (ev) => onMessage(ev.data);
  }
  const onStorage = (/** @type {StorageEvent} */ ev) => {
    if (ev.key === messageKey && ev.newValue) {
      try {
        onMessage(JSON.parse(ev.newValue));
        return;
      } catch {
        // A malformed bus message is ignored; the periodic refresh remains a fallback.
      }
    }
    if (ev.key && ev.key.startsWith(`${keyPrefix}skylimit.`)) onMessage({ type: "refresh" });
  };
  window.addEventListener("storage", onStorage);
  return {
    /** @param {any} msg */
    post(msg) {
      if (ch) ch.postMessage(msg);
      else if (storage) {
        try {
          storage.setItem(MESSAGE_KEY, JSON.stringify({ ...msg, busSeq: ++sequence }));
        } catch {
          // A failed broadcast must not interrupt the game loop.
        }
      }
    },
    /**
     * Frequent, disposable updates (the live track view). Sent only over BroadcastChannel:
     * the storage fallback would write to disk twenty times a second for something nobody keeps.
     * @param {any} msg
     */
    postFast(msg) {
      if (ch) ch.postMessage(msg);
    },
    close() {
      if (ch) ch.close();
      window.removeEventListener("storage", onStorage);
    },
  };
}
