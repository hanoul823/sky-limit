// @ts-check
// Minimal in-browser test runner: no build tools or packages needed.
import { tests } from "./unit.js";
import { soak } from "./soak.js";

const list = /** @type {HTMLElement} */ (document.getElementById("list"));
let passed = 0, failed = 0;
/** @type {{ name: string, ok: boolean, error?: string }[]} */
const report = [];

for (const [name, fn] of tests) {
  const li = document.createElement("li");
  try {
    await fn();
    passed++;
    li.className = "pass";
    li.textContent = `✓ ${name}`;
    report.push({ name, ok: true });
  } catch (e) {
    failed++;
    li.className = "fail";
    li.textContent = `✗ ${name} — ${e instanceof Error ? e.message : e}`;
    report.push({ name, ok: false, error: String(e) });
  }
  list.appendChild(li);
}

const sum = /** @type {HTMLElement} */ (document.getElementById("summary"));
sum.textContent = `${passed} passed, ${failed} failed`;
sum.className = failed ? "fail" : "pass";

const runs = Number(new URLSearchParams(location.search).get("soak") ?? 1000);
const soakResult = runs > 0 ? await soak(runs) : null;
/** @type {HTMLElement} */ (document.getElementById("soak")).textContent =
  soakResult ? JSON.stringify(soakResult, null, 2) : "skipped";

// @ts-ignore  read by automated checks
window.__testReport = { passed, failed, report, soak: soakResult };
