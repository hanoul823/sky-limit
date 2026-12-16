// Run tests/index.html in headless Chrome and fail if any test or soak run fails.
// Uses only Node built-ins (Node 22+).
//
//   node tools/ci-test.mjs [soakRuns]      (default 1000)
//
// Set CHROME_PATH to pick the browser; otherwise common Chrome/Chromium/Edge paths are tried.
import process from "node:process";
import { appendFile } from "node:fs/promises";
import { openHeadless, waitFor } from "./headless.mjs";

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
