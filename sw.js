// Offline cache for the hosted build.
// Cache first, refresh in the background: the booth never waits on the network, and a venue
// Wi-Fi login page (which answers every request with its own HTML) can never replace a game file.
const CACHE = "skylimit-v12";
const FILES = [
  "./", "index.html", "board.html", "card.html", "css/style.css", "manifest.webmanifest", "assets/icon-48.png", "assets/icon-192.png", "assets/icon-512.png", "assets/icon-maskable-512.png", "assets/apple-touch-icon.png", "assets/fonts/ChakraPetch-Bold.ttf", "assets/fonts/ChakraPetch-SemiBold.ttf",
  "js/main.js", "js/session.js", "js/scoring.js", "js/leaderboard.js", "js/bus.js", "js/initials.js",
  "js/sky.js", "js/audio.js", "js/music.js", "js/fx.js", "js/bot.js", "js/rng.js", "js/draw.js",
  "js/profile.js", "js/config.js", "js/qr.js", "js/input.js", "js/offline.js", "js/course.js", "js/ghost.js", "js/coach.js", "js/health.js",
  "js/event.js", "js/arena.js", "js/operator.js", "js/moment.js", "js/sample.js", "js/stages/lasthit.js", "js/stages/flick.js", "js/stages/track.js",
];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Only keep responses that really are the file we asked for. */
function trustworthy(req, res) {
  if (!res || !res.ok || res.type !== "basic" || res.redirected) return false;
  const type = res.headers.get("content-type") || "";
  const path = new URL(req.url).pathname;
  if (path.endsWith(".js")) return type.includes("javascript");
  if (path.endsWith(".css")) return type.includes("css");
  if (path.endsWith(".svg")) return type.includes("svg");
  if (path.endsWith(".png")) return type.includes("image/png");
  if (path.endsWith(".ttf")) return type.includes("font") || type.includes("octet-stream");
  if (path.endsWith(".webmanifest") || path.endsWith(".json")) return type.includes("json") || type.includes("manifest");
  return type.includes("text/html");
}

function fetchWithTimeout(req) {
  return Promise.race([
    fetch(req),
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NETWORK_TIMEOUT_MS)),
  ]);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req, { ignoreSearch: true });
    const refresh = fetchWithTimeout(req).then((res) => {
      if (trustworthy(req, res)) cache.put(req, res.clone());
      return res;
    });
    if (cached) {
      e.waitUntil(refresh.catch(() => {}));
      return cached;
    }
    try {
      return await refresh;
    } catch {
      return new Response("Offline and not cached yet.", { status: 503, headers: { "content-type": "text/plain" } });
    }
  })());
});
