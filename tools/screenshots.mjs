// Capture the README screenshots in headless Chrome: a demo leaderboard is played in by the
// simulated player, then each screen is shot at 1600×900 (the phone card at 430×932).
//
//   node tools/screenshots.mjs            → docs/screenshots/*.png
import { mkdir, writeFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import { join } from "node:path";
import { openHeadless, waitFor, ROOT } from "./headless.mjs";

const OUT = join(ROOT, "docs", "screenshots");
// A demo event day: ACE plays the pro run, then fans pick a side (0 or 1) and save.
const PRO = ["ACE", 0.9];
const PLAYERS = [["ZEN", 0.95, 0], ["KAI", 0.85, 1], ["MOX", 0.8, 0], ["RIO", 0.7, 1], ["JAX", 0.65, 0], ["LUX", 0.55, 1], ["ORB", 0.45, 0], ["SKY", 0.35, 1]];

await mkdir(OUT, { recursive: true });
const page = await openHeadless("index.html");
const { send, evaluate } = page;
const sleep = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));
const ready = () => waitFor(() => evaluate("!!window.__skylimit"), 15000, "game did not load");

/**
 * @param {number} width
 * @param {number} height
 */
async function viewport(width, height) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
}
/** @param {string} name */
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(join(OUT, name), Buffer.from(r.data, "base64"));
  console.log("saved", name);
}
/** Type initials on the result screen and press Enter. @param {string} ini */
async function save(ini) {
  await evaluate(`(() => { for (const key of [...${JSON.stringify(ini)}, "Enter"]) window.dispatchEvent(new KeyboardEvent("keydown", { key })); return true; })()`);
}
/** @param {string} name */
const stageIs = (name) => waitFor(() => evaluate(`window.__skylimit.session?.stage?.constructor?.name === ${JSON.stringify(name)}`), 120000, `${name} did not start`);

try {
  await send("Page.enable");
  await viewport(1600, 900);
  await send("Page.reload");
  await sleep(500);
  await ready();
  await evaluate("(localStorage.clear(), true)");
  await send("Page.reload");
  await sleep(500);
  await ready();

  await evaluate("(window.__skylimit.setEvent({ proArmed: true, teamsOn: true, teams: ['SKY', 'STORM'] }), true)");
  await evaluate(`window.__skylimit.simulateRun(${PRO[1]})`);
  await save(String(PRO[0]));
  await sleep(150);
  for (const [ini, skill, team] of PLAYERS) {
    await evaluate(`window.__skylimit.simulateRun(${skill})`);
    await evaluate(`(window.__skylimit.pickTeam(${team}), true)`);
    await save(String(ini));
    await sleep(150);
  }

  await send("Page.reload");
  await sleep(500);
  await ready();
  await sleep(800);
  await shot("title.png");

  // A demo run races the pro's ghost.
  await evaluate("(window.__skylimit.startRun(true), true)");
  await stageIs("LastHitStage");
  // Catch a gold bar while the stage still teaches its rule before the first hit (WAIT over the others, CLICK! over the gold one).
  await waitFor(() => evaluate(`(() => { const st = window.__skylimit.session?.stage;
    return st?.constructor?.name === "LastHitStage" && st.times.length === 0 && st.alive(performance.now()).some((d) => d.shownAt !== null); })()`), 20000, "no gold bar", 16);
  await shot("lasthit.png");
  await stageIs("FlickStage");
  await sleep(6000);
  // Catch a diamond just after it appears, before the simulated player reaches it.
  await waitFor(() => evaluate(`(() => { const t = window.__skylimit.session?.stage?.target;
    return !!t && t.kind === "enemy" && performance.now() - t.born > 160; })()`), 20000, "no target on screen", 16);
  await shot("flick.png");
  await stageIs("TrackStage");
  await sleep(9000);
  await shot("track.png");

  await send("Page.reload");
  await sleep(500);
  await ready();
  await evaluate("window.__skylimit.simulateRun(0.72)");
  await evaluate("(window.__skylimit.pickTeam(0), true)");
  await sleep(2000);
  await shot("result.png");
  await save("YOU");
  await sleep(1200);
  await shot("saved.png");
  const cardLink = await evaluate("window.__skylimit.qrUrl()");

  await send("Page.navigate", { url: `${page.origin}/board.html` });
  await sleep(2000);
  await shot("board.png");
  // With nobody playing for 20 seconds, the board replays the pro's Track run.
  await waitFor(() => evaluate("document.body.classList.contains('replaying')"), 30000, "no replay");
  await sleep(6000);
  await shot("replay.png");

  await viewport(430, 932);
  await send("Page.navigate", { url: `${page.origin}/card.html#${String(cardLink).split("#")[1]}` });
  await sleep(1500);
  await shot("card.png");

  if (page.pageErrors.length) throw new Error("page errors:\n" + page.pageErrors.join("\n"));
} finally {
  await page.close();
}
