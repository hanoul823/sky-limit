// Run tests/index.html in headless Chrome and fail if any test or soak run fails.
// Uses only Node built-ins (Node 22+).
//
//   node tools/ci-test.mjs [soakRuns]      (default 1000)
//
// Set CHROME_PATH to pick the browser; otherwise common Chrome/Chromium/Edge paths are tried.
import process from "node:process";
import { appendFile, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { openHeadless, waitFor, ROOT } from "./headless.mjs";

// The booth must run offline: every game module has to be in the service worker's cache list.
const sw = await readFile(join(ROOT, "sw.js"), "utf8");
const modules = [
  ...(await readdir(join(ROOT, "js"))).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`),
  ...(await readdir(join(ROOT, "js", "stages"))).filter((f) => f.endsWith(".js")).map((f) => `js/stages/${f}`),
];
const uncached = modules.filter((m) => !sw.includes(`"${m}"`));
if (uncached.length) {
  console.log(`FAIL  offline cache: sw.js does not list ${uncached.join(", ")}`);
  process.exit(1);
}
console.log(`PASS  offline cache lists all ${modules.length} game modules`);

// The game page itself must start: the tests import modules one by one and miss a crash in main.js.
{
  const game = await openHeadless("index.html");
  let problem = "";
  try {
    const started = await waitFor(async () => game.pageErrors.length > 0 || (await game.evaluate("!!window.__skylimit")), 15000, "game did not start");
    if (started) await new Promise((r) => setTimeout(r, 1500)); // let the title screen draw for a while
    problem = game.pageErrors.join("\n");
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e);
  } finally {
    await game.close();
  }
  if (problem) {
    console.log(`FAIL  game page: ${problem}`);
    process.exit(1);
  }
  console.log("PASS  game page starts and draws without errors");
}

const SOAK = Number(process.argv[2] ?? 1000);
const TIMEOUT_MS = 10 * 60 * 1000;

const page = await openHeadless(`tests/index.html?soak=${SOAK}`);
let exitCode = 1;
try {
  const started = Date.now();
  const report = await waitFor(async () => {
    const value = await page.evaluate("window.__testReport");
    if (!value && page.pageErrors.length) throw new Error("page error before tests finished:\n" + page.pageErrors.join("\n"));
    return value;
  }, TIMEOUT_MS, "tests did not finish in time", 1000);

  for (const t of report.report) console.log(`${t.ok ? "PASS" : "FAIL"}  ${t.name}${t.ok ? "" : "  — " + t.error}`);
  console.log(`\n${report.passed} passed, ${report.failed} failed (${((Date.now() - started) / 1000).toFixed(0)} s)`);
  if (report.soak) console.log("soak:", JSON.stringify(report.soak));
  const soakOk = !report.soak || report.soak.failures === 0;
  exitCode = report.failed === 0 && report.passed > 0 && soakOk ? 0 : 1;

  if (process.env.GITHUB_STEP_SUMMARY) {
    const s = report.soak;
    await appendFile(process.env.GITHUB_STEP_SUMMARY,
      `### Tests\n${report.passed} passed, ${report.failed} failed\n\n` +
      (s ? `### Soak (${s.runs} full runs)\nfailures ${s.failures} · score ${s.score.min}–${s.score.max} · play ${s.playSeconds.min}–${s.playSeconds.max} s · cost ${s.simCostMsPerRun.first10pct} → ${s.simCostMsPerRun.last10pct} ms/run\n` : ""));
  }
} finally {
  await page.close();
}
process.exitCode = exitCode;
