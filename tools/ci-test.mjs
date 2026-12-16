// Run tests/index.html in headless Chrome and fail if any test or soak run fails.
// Uses only Node built-ins (Node 22+): a small static server and the DevTools protocol.
//
//   node tools/ci-test.mjs [soakRuns]      (default 1000)
//
// Set CHROME_PATH to pick the browser; otherwise common Chrome/Chromium/Edge paths are tried.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile, mkdtemp, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

/** @typedef {{ type: string, url: string, webSocketDebuggerUrl: string }} DevToolsTarget */
/** @typedef {{ id?: number, result?: any, method?: string, params?: { exceptionDetails?: { text: string, exception?: { description?: string } }, entry?: { level: string, text: string, url?: string } } }} CdpMessage */

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SOAK = Number(process.argv[2] ?? 1000);
const TIMEOUT_MS = 10 * 60 * 1000;
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
};

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  const file = resolve(ROOT, "." + (path.endsWith("/") ? path + "index.html" : path));
  if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(undefined)));
const port = /** @type {import("node:net").AddressInfo} */ (server.address()).port;

const candidates = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);
let browser = "";
for (const c of candidates) {
  try { await access(/** @type {string} */ (c)); browser = /** @type {string} */ (c); break; } catch {}
}
if (!browser) throw new Error("No Chrome, Chromium or Edge found. Set CHROME_PATH.");

const profile = await mkdtemp(join(tmpdir(), "skylimit-ci-"));
const url = `http://127.0.0.1:${port}/tests/index.html?soak=${SOAK}`;
const chrome = spawn(browser, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--disable-gpu", url,
], { stdio: "ignore" });

let exitCode = 1;
try {
  const devPort = await waitFor(async () => {
    const text = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
    return text.split("\n")[0].trim() || null;
  }, 30000, "browser did not start");
  /** @type {DevToolsTarget} */
  const target = await waitFor(async () => {
    const res = await fetch(`http://127.0.0.1:${devPort}/json/list`).catch(() => null);
    const list = res ? /** @type {DevToolsTarget[]} */ (await res.json()) : [];
    const page = url.split("?")[0];
    for (const t of list) if (t.type === "page" && t.url.startsWith(page)) return t;
    return null;
  }, 30000, "test page did not open");

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  /** @type {Map<number, (v: any) => void>} */
  const pending = new Map();
  /** @type {string[]} */
  const pageErrors = [];
  let id = 0;
  ws.onmessage = (ev) => {
    /** @type {CdpMessage} */
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)?.(msg.result); pending.delete(msg.id); }
    const details = msg.params?.exceptionDetails;
    if (msg.method === "Runtime.exceptionThrown" && details) pageErrors.push(details.exception?.description ?? details.text);
    const entry = msg.params?.entry;
    if (msg.method === "Log.entryAdded" && entry?.level === "error") pageErrors.push(`${entry.text} ${entry.url ?? ""}`);
  };
  const send = (/** @type {string} */ method, params = {}) =>
    new Promise((ok) => { const n = ++id; pending.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
  await send("Runtime.enable");
  await send("Log.enable");

  const started = Date.now();
  const report = await waitFor(async () => {
    const r = await send("Runtime.evaluate", { expression: "JSON.stringify(window.__testReport ?? null)", returnByValue: true });
    const value = JSON.parse(r?.result?.value ?? "null");
    if (!value && pageErrors.length) throw new Error("page error before tests finished:\n" + pageErrors.join("\n"));
    return value;
  }, TIMEOUT_MS, "tests did not finish in time", 1000);
  ws.close();

  for (const t of report.report) console.log(`${t.ok ? "PASS" : "FAIL"}  ${t.name}${t.ok ? "" : "  — " + t.error}`);
  console.log(`\n${report.passed} passed, ${report.failed} failed (${((Date.now() - started) / 1000).toFixed(0)} s)`);
  if (report.soak) console.log("soak:", JSON.stringify(report.soak));
  const soakOk = !report.soak || report.soak.failures === 0;
  exitCode = report.failed === 0 && report.passed > 0 && soakOk ? 0 : 1;

  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFile } = await import("node:fs/promises");
    const s = report.soak;
    await appendFile(process.env.GITHUB_STEP_SUMMARY,
      `### Tests\n${report.passed} passed, ${report.failed} failed\n\n` +
      (s ? `### Soak (${s.runs} full runs)\nfailures ${s.failures} · score ${s.score.min}–${s.score.max} · play ${s.playSeconds.min}–${s.playSeconds.max} s · cost ${s.simCostMsPerRun.first10pct} → ${s.simCostMsPerRun.last10pct} ms/run\n` : ""));
  }
} finally {
  chrome.kill();
  server.close();
  await new Promise((ok) => setTimeout(ok, 500));
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
process.exitCode = exitCode;

/**
 * @template T
 * @param {() => Promise<T | null>} check
 * @param {number} ms
 * @param {string} what
 * @param {number} [every]
 * @returns {Promise<T>}
 */
async function waitFor(check, ms, what, every = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await check();
    if (v) return v;
    await new Promise((ok) => setTimeout(ok, every));
  }
  throw new Error(`Timed out: ${what}`);
}
