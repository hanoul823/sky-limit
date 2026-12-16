// @ts-check
/**
 * Offline cache setup. Only the hosted build needs it: a booth that serves the game from its own
 * machine (localhost) has no network to lose, and skipping it there keeps development reloads fresh.
 * Force it on locally with ?sw=1 to test.
 */
export function setupOffline() {
  if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http")) return;
  const local = /^(localhost|127\.0\.0\.1|\[::1])$/.test(location.hostname);
  const forced = new URLSearchParams(location.search).get("sw") === "1";
  if (local && !forced) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    return;
  }
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
