// Shared by ci-test.mjs and screenshots.mjs: serve the repo and drive headless Chrome
// over the DevTools protocol. Node 22+ built-ins only.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile, mkdtemp, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

/** @typedef {{ type: string, url: string, webSocketDebuggerUrl: string }} DevToolsTarget */
/** @typedef {{ id?: number, result?: any, method?: string, params?: { exceptionDetails?: { text: string, exception?: { description?: string } }, entry?: { level: string, text: string, url?: string } } }} CdpMessage */

export const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
  ".ttf": "font/ttf",
};

/**
 * Open `path` (relative to the repo root, e.g. "tests/index.html?soak=10") in headless Chrome.
 * @param {string} path
 */
export async function openHeadless(path) {
  const server = createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    const file = resolve(ROOT, "." + (p.endsWith("/") ? p + "index.html" : p));
    if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(undefined)));
  const origin = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}`;

  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ];
  let browser = "";
  for (const c of candidates) {
    if (!c) continue;
    try { await access(c); browser = c; break; } catch {}
  }
  if (!browser) { server.close(); throw new Error("No Chrome, Chromium or Edge found. Set CHROME_PATH."); }

  const profile = await mkdtemp(join(tmpdir(), "skylimit-headless-"));
  const url = `${origin}/${path}`;
  const chrome = spawn(browser, [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "--mute-audio",
    // CI runners (Ubuntu 24.04) can block Chrome's sandbox; the pages loaded are this repo's own code.
    ...(process.env.CI ? ["--no-sandbox"] : []),
    url,
  ], { stdio: "ignore" });

  /** @type {WebSocket | null} */
  let ws = null;
  const close = async () => {
    ws?.close();
    chrome.kill();
    server.close();
    await new Promise((ok) => setTimeout(ok, 500));
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  };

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
    }, 30000, "page did not open");

    const socket = new WebSocket(target.webSocketDebuggerUrl);
    ws = socket;
    await new Promise((ok, fail) => { socket.onopen = ok; socket.onerror = fail; });
    /** @type {Map<number, (v: any) => void>} */
    const pending = new Map();
    /** @type {string[]} */
    const pageErrors = [];
    let id = 0;
    socket.onmessage = (ev) => {
      /** @type {CdpMessage} */
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)?.(msg.result); pending.delete(msg.id); }
      const details = msg.params?.exceptionDetails;
      if (msg.method === "Runtime.exceptionThrown" && details) pageErrors.push(details.exception?.description ?? details.text);
      const entry = msg.params?.entry;
      if (msg.method === "Log.entryAdded" && entry?.level === "error") pageErrors.push(`${entry.text} ${entry.url ?? ""}`);
    };
    /** @type {(method: string, params?: object) => Promise<any>} */
    const send = (method, params = {}) =>
      new Promise((ok) => { const n = ++id; pending.set(n, ok); socket.send(JSON.stringify({ id: n, method, params })); });
    await send("Runtime.enable");
    await send("Log.enable");

    /** Evaluate an expression in the page and return its JSON value. @param {string} expression */
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", { expression: `JSON.stringify((${expression}) ?? null)`, returnByValue: true, awaitPromise: true });
      return JSON.parse(r?.result?.value ?? "null");
    };
    return { origin, send, evaluate, pageErrors, close };
  } catch (e) {
    await close();
    throw e;
  }
}

/**
 * @template T
 * @param {() => Promise<T | null>} check
 * @param {number} ms
 * @param {string} what
 * @param {number} [every]
 * @returns {Promise<T>}
 */
export async function waitFor(check, ms, what, every = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await check();
    if (v) return v;
    await new Promise((ok) => setTimeout(ok, every));
  }
  throw new Error(`Timed out: ${what}`);
}
