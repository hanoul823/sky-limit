// @ts-check
import { nextRankText } from "./scoring.js";
import { Session, STAGES, INTRO_MS, CLEAR_MS } from "./session.js";
import { Leaderboard, defaultStorage, dayOf, namespacedStorage, SAMPLE_NAMESPACE, SAMPLE_STORAGE_PREFIX } from "./leaderboard.js";
import { createBus } from "./bus.js";
import { ALPHABET, publicInitials } from "./initials.js";
import { Sky } from "./sky.js";
import { Sfx } from "./audio.js";
import { Music } from "./music.js";
import { Fx } from "./fx.js";
import { Bot } from "./bot.js";
import { mulberry32, range } from "./rng.js";
import { AIM, COLORS, GOLD, MOTION, DISPLAY, drawCenteredText, drawCrosshair, drawLockReticle, drawStageIcon, drawEnemy, drawAlly, drawDrone, drawGlider, drawRadar, drawGhostCrosshair } from "./draw.js";
import { playerType, statTopPct, statText, crowdAverage, paceRank, cardUrl, placeAmong, placeText, MAKER_RUN, makerLine } from "./profile.js";
import { applyMovement, pointerLock } from "./input.js";
import { setupOffline } from "./offline.js";
import { daySeed } from "./course.js";
import { GhostRecorder, GhostStore, ghostPos, ghostHitsBy, matchesTrackDuration, PRO_GHOST_KEY } from "./ghost.js";
import { loadEvent, saveEvent, proStats, teamStats, cleanTeamName, proName, shouldReplaceProGhost } from "./event.js";
import { coachTip, tipText } from "./coach.js";
import { beatMoment, momentText } from "./moment.js";
import { Health, healthLine } from "./health.js";
import { gameKeyboardBlocked, closeOperatorOnTitle } from "./operator.js";
import { cardBase, fieldScale } from "./config.js";
import { encodeQR, drawQR } from "./qr.js";
import { LastHitStage } from "./stages/lasthit.js";
import { FlickStage } from "./stages/flick.js";
import { TrackStage } from "./stages/track.js";
import { ensureSampleDay } from "./sample.js";

/** Booth timing rules (ms). */
const IDLE_ABORT_MS = 15000;   // nobody touching the mouse mid-run → back to title
const RESULT_IDLE_MS = 25000;  // left on the score screen → auto-save and reset
const SAVED_RETURN_MS = 15000; // after saving → back to title (time to scan the QR)
const COUNT_UP_MS = 1400;      // score count-up on the result screen
const QR_CELL_PX = 8;          // whole pixels per QR module, so every module is the same size
const LIVE_EVERY_MS = 250;     // how often the leaderboard window hears about the run in progress
const CHASE_EVERY_MS = 50;     // the track stage is mirrored on the leaderboard window at 20 Hz
const RECOIL_MS = 180;         // the scope snaps tight on a shot and opens back up over this long
const CONFETTI = [COLORS.coral, COLORS.sky, COLORS.mint, "#FFD36B", COLORS.white];

const params = new URLSearchParams(location.search);
const sampleMode = params.get("sample") === "1";
const gameId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const el = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

if (sampleMode) {
  el("sample-banner").classList.remove("hidden");
  const sampleBoardLink = /** @type {HTMLAnchorElement} */ (el("sample-board-link"));
  sampleBoardLink.classList.remove("hidden");
  sampleBoardLink.href = "board.html?sample=1";
  const fullBoardLink = /** @type {HTMLAnchorElement} */ (el("full-board"));
  fullBoardLink.href = "board.html?sample=1";
}

const canvas = /** @type {HTMLCanvasElement} */ (el("game"));
const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
const radarCanvas = /** @type {HTMLCanvasElement} */ (el("res-radar"));
const qrCanvas = /** @type {HTMLCanvasElement} */ (el("res-qr"));
const storage = sampleMode ? namespacedStorage(defaultStorage(), SAMPLE_STORAGE_PREFIX) : defaultStorage();
if (sampleMode) ensureSampleDay(storage);
const board = new Leaderboard(storage);
const bus = createBus((msg) => {
  // Another game window changed the event settings: pick them up so this one never saves stale ones.
  if (msg?.type === "refresh") {
    eventCfg = loadEvent(storage);
    refreshOperator();
  }
  if (msg?.type === "refresh" || msg?.type === "score" || msg?.type === "settings") renderTitleBoard();
}, storage, sampleMode ? SAMPLE_NAMESPACE : "");
const sky = new Sky(7);
// Canvas text only uses a web font once it is loaded, so ask for both weights up front.
void document.fonts?.load('700 40px "Chakra Petch"').catch(() => {});
void document.fonts?.load('600 20px "Chakra Petch"').catch(() => {});
const sfx = new Sfx();
const music = new Music(() => sfx.ctx);
const fx = new Fx();
const lock = pointerLock(canvas, params.get("lock") !== "0");
// A finger has no "movement" to lock: on a touch screen that also offers pointer lock (a touch laptop,
// a tablet browser) a locked pointer sends every tap to the hidden mouse position instead of the finger.
let lastPointerType = "mouse";
window.addEventListener("pointerdown", (ev) => { lastPointerType = ev.pointerType; }, true);
const COARSE = window.matchMedia("(pointer: coarse)");
const fingerInput = () => lastPointerType === "touch" || lastPointerType === "pen" || COARSE.matches;
/** @param {string} t a line for the player: a finger taps rather than clicks */
const forFinger = (t) => (fingerInput() ? t.replace(/\bClick/g, "Tap").replace(/\bclicked/g, "tapped").replace(/\bclick\b/g, "tap") : t);

// The screen stays on through a run: a phone set to dim after 30 s would darken in the middle of Track.
/** @type {any} */
let wakeLock = null;
/** @param {boolean} on */
function keepScreenOn(on) {
  const api = /** @type {any} */ (navigator).wakeLock;
  if (on && !wakeLock && api) {
    api.request("screen").then((/** @type {any} */ l) => { wakeLock = l; }).catch(() => {});
  } else if (!on && wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}
const resultCard = /** @type {HTMLElement} */ (document.querySelector("#result .card"));

const settings = {
  hard: params.get("hard") === "1",
  demo: params.get("demo") === "1",
  /** Everyone plays the same course today (?course=random turns it off). */
  daily: params.get("course") !== "random",
  /** Reduced motion: no shake, fewer particles, no pulsing. */
  calm: params.get("motion") === "low" || matchMedia("(prefers-reduced-motion: reduce)").matches,
};
const ghostStore = new GhostStore(storage);
const proStore = new GhostStore(storage, PRO_GHOST_KEY);
/** Beat the Pro and team battle settings (operator menu). */
let eventCfg = loadEvent(storage);
/** This run is the guest pro's: fans race it afterward. */
let proRun = false;
/** The ghost being raced is the guest pro's, not today's leader. */
let racingPro = false;
/** Side picked on the result screen in a team battle, or null. */
/** @type {number | null} */
let teamChoice = null;
const health = new Health(performance.now());
/** @type {import("./ghost.js").Ghost | null} */
let ghost = null;
let recorder = new GhostRecorder();
/** @type {number[]} track path of the run that just finished */
let lastRecording = [];
let lastCourse = { seed: 0, daily: false, hard: false, touch: false, trackWidth: 1280, trackHeight: 800, trackDurationMs: 25000 };
let ghostTrack = { on: 0, total: 0 };
let lastLiveAt = 0;
let lastHudBest = "";
let boardOpened = false;

/** @typedef {"title" | "play" | "result" | "saved"} Mode */
/** @typedef {import("./session.js").Summary} Summary */
/** @type {Mode} */
let mode = "title";
/** @type {Session | null} */
let session = null;
window.addEventListener("pagehide", () => {
  if (session) bus.post({ type: "live-end", gameId, aborted: true });
});
/** @type {Bot | null} */
let bot = null;
/** When the last shot was fired, for the scope's recoil. */
let shotAt = -Infinity;
/** @type {Summary | null} */
let lastSummary = null;
/** Profile numbers worked out when the result screen opens. */
let lastProfile = { statPct: [0, 0, 0], avg: /** @type {number[] | null} */ (null), tip: /** @type {import("./coach.js").Tip | null} */ (null),
  /** Beat the Pro: the moment this fan was better than the pro, and the pro's initials. */
  moment: /** @type {import("./moment.js").Moment | null} */ (null), pro: "" };
let lastInputAt = performance.now();
let modeAt = performance.now();
let pointer = { x: -100, y: -100 };
let W = 0, H = 0;
let initials = [0, 0, 0];
let activeSlot = 0;
let lastFrame = performance.now();
let demoResult = false;
/** Snapshot of today's board taken when a run starts (for the HUD and pace). */
let today = { totals: /** @type {number[]} */ ([]), best: /** @type {import("./leaderboard.js").Entry | null} */ (null) };
let lastIntroSecond = -1;
let wasLocked = false;
/** When the current lock on the track stage started, and when it last slipped (for the coral flash). */
let lockedAt = 0;
let slipAt = -Infinity;
/** The last three seconds of a stage blink and tick; the second last ticked. */
const ENDING_MS = 3000;
const SLIP_MS = 320;
let endTick = 0;
/** @type {HTMLElement[]} */
const hudSegs = Array.from(document.querySelectorAll(".hud-seg"));
let lastMoteAt = 0;
let lastCountTick = 0;

// ---------- layout ----------
/** Where the canvas sits, read once per resize: reading it on every move forced a layout each time (the HUD changes every frame). */
let canvasRect = { left: 0, top: 0, width: 0, height: 0 };
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  // Drawn at exactly the visible size: on a phone 100vh is the height with the address bar hidden, so
  // the picture was stretched down and a tap landed above its crosshair.
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  canvasRect = canvas.getBoundingClientRect();
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (session) session.resize(W, H);
  fitCard();
  fitTitle();
}
window.addEventListener("resize", resize);
resize();

// ---------- screens ----------
/** @param {Mode} m */
function setMode(m) {
  mode = m;
  if (m !== "play") keepScreenOn(false);
  modeAt = performance.now();
  if (m === "title") closeOperatorOnTitle(op, m);
  el("title").classList.toggle("hidden", m !== "title");
  el("result").classList.toggle("hidden", m !== "result" && m !== "saved");
  el("hud").classList.toggle("hidden", m !== "play");
  el("hud-best").classList.toggle("hidden", m !== "play");
  el("initials-box").classList.toggle("hidden", m !== "result" || demoResult);
  el("saved-box").classList.toggle("hidden", m !== "saved");
  canvas.style.cursor = m === "play" ? "none" : "default";
  resultCard.classList.toggle("is-saved", m === "saved");
  if (m === "result" || m === "saved") fitCard();
  if (m === "title") {
    renderTitleBoard();
    fx.clear();
  }
  postBoardSettings();
}

function boardRunSettings() {
  if (session) return { hard: session.hard, daily: session.daily };
  if (mode === "result" || mode === "saved") return { hard: lastCourse.hard, daily: lastCourse.daily };
  return { hard: settings.hard, daily: settings.daily };
}

/**
 * @param {HTMLElement} ol
 * @param {import("./leaderboard.js").Entry[]} list
 * @param {string} [meId]
 * @param {{ entry: import("./leaderboard.js").Entry, place: number } | null} [me] your own run, added under the
 *   list with its place when it did not make the list, so you always see yourself
 */
function fillBoard(ol, list, meId, me = null) {
  ol.className = "board";
  ol.innerHTML = "";
  if (list.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No runs yet. Be the first!";
    ol.appendChild(li);
    return;
  }
  for (const e of list) {
    const li = document.createElement("li");
    if (e.id === meId) li.classList.add("me");
    const ini = document.createElement("span");
    ini.className = "ini";
    ini.append(e.initials, ...boardTags(e));
    const pts = document.createElement("span");
    pts.className = "pts";
    pts.textContent = String(e.total);
    li.append(ini, pts);
    ol.appendChild(li);
  }
  if (me && !list.some((e) => e.id === me.entry.id)) {
    const li = document.createElement("li");
    li.className = "me below";
    li.style.setProperty("counter-set", `n ${me.place}`);
    const ini = Object.assign(document.createElement("span"), { className: "ini" });
    ini.append(me.entry.initials, ...boardTags(me.entry));
    const pts = Object.assign(document.createElement("span"), { className: "pts", textContent: String(me.entry.total) });
    li.append(ini, pts);
    ol.appendChild(li);
  }
}

/**
 * Marks after a name on the board: PRO for the guest pro's run, a dot in the team's color for a fan
 * who picked a side.
 * @param {import("./leaderboard.js").Entry} e
 * @returns {HTMLElement[]}
 */
function boardTags(e) {
  /** @type {HTMLElement[]} */
  const tags = [];
  if (e.pro) tags.push(Object.assign(document.createElement("span"), { className: "tag", textContent: "PRO" }));
  // a finger taps the target directly, which is easier than moving a mouse to it
  if (e.touch) tags.push(Object.assign(document.createElement("span"), { className: "tag touch", textContent: "TOUCH" }));
  if (e.team === 0 || e.team === 1) {
    tags.push(Object.assign(document.createElement("span"), { className: `dot t${e.team}`, title: eventCfg.teams[e.team] }));
  }
  return tags;
}

function renderTitleBoard() {
  const runSettings = boardRunSettings();
  fillBoard(el("title-top"), board.topToday(5, runSettings));
  const empty = el("title-top").querySelector("li.empty");
  if (empty && !settings.hard) empty.textContent = `No runs yet. Beat the maker's ${MAKER_RUN.total}!`;
  const today = board.today(runSettings);
  /** @type {[string, string, string][]} label, detail, style */
  const chips = [];
  const ps = proStats(today);
  if (ps) chips.push(["BEAT THE PRO", `${ps.pro.initials} · ${ps.pro.total} · beaten by ${ps.beaten} of ${ps.fans}`, "pro"]);
  el("course-note").textContent = `Same course for everyone today. Race the ${ps ? "pro's" : "leader's"} ghost.`;
  if (eventCfg.teamsOn) {
    const ts = teamStats(today);
    chips.push(["TEAM BATTLE", `${eventCfg.teams[0]} ${ts[0].avg || "–"}  vs  ${eventCfg.teams[1]} ${ts[1].avg || "–"}`, "team"]);
  }
  const box = el("title-event");
  box.replaceChildren(...chips.map(([label, detail, style]) => {
    const chip = document.createElement("span");
    chip.className = `chip ${style}`;
    const b = document.createElement("b");
    b.textContent = label;
    chip.append(b, detail);
    return chip;
  }));
  box.classList.toggle("hidden", chips.length === 0);
  fitTitle();
}

// ---------- run lifecycle ----------
function startRun(withBot = false) {
  sfx.unlock();
  // A run on a computer plays full screen. Shrinking the browser window made the course look easier, and
  // where a browser refuses the pointer lock nothing else evens that out. One screen size per monitor
  // also gives the lock its best chance. A finger stays put: a phone already fills its screen.
  if (!document.fullscreenElement && (params.get("kiosk") === "1" || (!withBot && !fingerInput() && params.get("fs") !== "0"))) {
    // the lock goes first: entering full screen uses up the click, and the lock needs one too
    if (!withBot && !fingerInput()) lock.request();
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
  if (params.get("board") === "2" && !boardOpened && !withBot) void openBoard(true);
  const quick = params.get("quick") === "1"; // short run for testing and video takes
  const day = dayOf(Date.now());
  session = new Session({
    now: performance.now(), w: W, h: H, hard: settings.hard, touch: !withBot && fingerInput(),
    seed: settings.daily ? daySeed(day) : undefined, daily: settings.daily,
    durations: quick ? { lasthit: 8000, flick: 8000, track: 6000 } : undefined,
  });
  bot = withBot ? new Bot(mulberry32(Math.floor(Math.random() * 2 ** 31)), 0.55 + Math.random() * 0.35) : null;
  const todays = board.today(settings);
  today = { totals: todays.map((e) => e.total), best: board.topToday(1, settings)[0] ?? null };
  proRun = !withBot && eventCfg.proArmed;
  pickRival(session, day, settings.daily && !quick);
  recorder = new GhostRecorder();
  ghostTrack = { on: 0, total: 0 };
  lastHudBest = "";
  setHudBest(proRun ? "PRO RUN · FANS WILL RACE THIS ONE"
    : ghost ? `${racingPro ? "BEAT THE PRO" : "RACING"} ${ghost.initials} · ${ghost.total}`
    : today.best ? `TODAY'S BEST  ${today.best.initials} · ${today.best.total}`
    : settings.hard ? "NO SCORE YET TODAY · SET THE BAR" : `MAKER'S RUN  ${MAKER_RUN.initials} · ${MAKER_RUN.total}`);
  if (!bot) health.runs++;
  fx.clear();
  lastIntroSecond = -1;
  wasLocked = false;
  slipAt = -Infinity;
  endTick = 0;
  lastInputAt = performance.now();
  demoResult = false;
  setMode("play");
  bus.post({ type: "live-start", gameId });
  if (!bot) {
    music.start();
    if (!fingerInput()) lock.request();
    keepScreenOn(true);
  }
}

/**
 * Choose whose ghost this run races: the guest pro's on a Beat the Pro day, else today's leader.
 * Racing the pro also makes the track-stage glider fly the pro's own line.
 * @param {Session} s
 * @param {string} day
 * @param {boolean} raceable
 */
function pickRival(s, day, raceable) {
  const todays = board.today(settings);
  // A ghost is raced only while it still belongs to the score it stands for. If a newer record's
  // ghost could not be saved (storage full) or a score was cleared, there is no ghost rather than a wrong one.
  const leaderId = board.topToday(1, settings)[0]?.id;
  const proId = proStats(todays)?.pro.id;
  const duration = s.durations.track ?? 25000;
  const match = (/** @type {import("./ghost.js").Ghost | null} */ g, /** @type {string | undefined} */ id) =>
    (g && g.id === id && matchesTrackDuration(g, duration) ? g : null);
  const pro = raceable && !proRun ? match(proStore.load(day, s.seed, settings.hard), proId) : null;
  ghost = pro ?? (raceable ? match(ghostStore.load(day, s.seed, settings.hard), leaderId) : null);
  racingPro = !!pro;
  s.follow = pro ? { track: pro.track, who: proName(pro.initials) } : null;
}

function abortRun() {
  lock.release();
  bus.post({ type: "live-end", gameId, aborted: true });
  session = null;
  bot = null;
  music.stop();
  setMode("title");
}

function finishRun() {
  if (!session) return;
  const sum = session.summary();
  lastSummary = sum;
  lastRecording = recorder.track;
  lastCourse = {
    seed: session.seed, daily: session.daily, hard: session.hard, touch: session.touch,
    trackWidth: W, trackHeight: H, trackDurationMs: session.durations.track ?? 25000,
  };
  bus.post({ type: "live-end", gameId, demo: !!bot, total: sum.total, rank: sum.rank });
  session = null;
  lock.release();
  music.stop();
  sfx.finish();
  const isDemo = !!bot;
  bot = null; // demo runs are never saved
  showResult(sum, isDemo);
}

/**
 * @param {Summary} sum
 * @param {boolean} isDemo
 */
function showResult(sum, isDemo) {
  const runSettings = { hard: lastCourse.hard, daily: lastCourse.daily };
  const todays = board.today(runSettings);
  const others = todays.map((e) => e.total);
  const type = playerType(sum.scores);
  lastProfile = {
    statPct: statTopPct(sum.scores, todays),
    avg: crowdAverage(todays),
    tip: coachTip(sum),
    moment: null,
    pro: "",
  };
  el("res-coach-t").textContent = forFinger(tipText(lastProfile.tip));
  demoResult = isDemo;
  el("res-rank").textContent = sum.rank;
  el("res-touch").classList.toggle("hidden", !lastCourse.touch || isDemo);
  el("res-total").textContent = "0";
  el("res-next").textContent = nextRankText(sum.total);
  el("res-type").textContent = type.name;
  el("res-type-line").textContent = type.line;
  el("res-react").textContent = sum.cs ? `${sum.cs} CS` : "0 CS";
  el("res-react-ms").textContent = sum.reactionMs ? `· ${sum.reactionMs} ms` : "";
  el("res-acc").textContent = `${Math.round(sum.accuracy * 100)}%`;
  el("res-track").textContent = `${Math.round(sum.trackRatio * 100)}%`;
  const crowd = lastProfile.avg !== null;
  el("legend-crowd").classList.toggle("hidden", !crowd); // no dotted shape on the chart yet, so no key for it
  ["res-react-p", "res-acc-p", "res-track-p"].forEach((id, i) => {
    // "Room to climb" already reads as today's place, and with "today" it wraps in the tile
    const t = statText(lastProfile.statPct[i]);
    el(id).textContent = !crowd ? "" : t.includes("%") || t === "Best" ? `${t} today` : t;
  });
  const pl = placeAmong(sum.total, others);
  const ps = proStats(todays);
  const proLine = !ps || proRun ? "" : sum.total > ps.pro.total ? ` · You beat ${proName(ps.pro.initials)}!` : ` · ${ps.pro.total - sum.total} short of ${proName(ps.pro.initials)}`;
  // Lost to the pro? Find the moment you were better, on the same course at the same time.
  if (ps && !proRun && !isDemo && racingPro && ghost && ghost.id === ps.pro.id && sum.total <= ps.pro.total && Array.isArray(ps.pro.scores)) {
    lastProfile.moment = beatMoment(
      { scores: sum.scores, lastHits: sum.lasthit?.hitAt ?? [], flickHits: sum.flick?.hitAt ?? [], streakMs: sum.track?.bestStreakMs ?? 0 },
      { scores: ps.pro.scores, lastHits: ghost.lastHits, flickHits: ghost.flickHits });
    lastProfile.pro = ps.pro.initials;
  }
  const moment = momentText(lastProfile.moment, proName(lastProfile.pro));
  el("res-beat").textContent = isDemo
    ? `DEMO RUN · ${TOUCH.matches ? "Tap" : "Click"} to play`
    : (pl.of > 1 ? placeText(pl.place, pl.of, "today") : "First run of the day.")
      + (proLine ? `\n${proLine.slice(3)}` : settings.hard ? "" : `\n${makerLine(sum.total)}`);
  const momentEl = el("res-moment");
  const tag = document.createElement("b");
  tag.textContent = "YOUR MOMENT";
  momentEl.replaceChildren(...(moment ? [tag, moment] : []));
  momentEl.classList.toggle("hidden", !moment);
  teamChoice = null;
  el("team-pick").classList.toggle("hidden", !eventCfg.teamsOn || isDemo || proRun);
  renderTeams();
  initials = [0, 0, 0];
  iniType.value = "";
  activeSlot = 0;
  renderInitials();
  setMode("result");
  drawResultRadar(0);
}

/** @param {number} grow 0..1 */
function drawResultRadar(grow) {
  if (!lastSummary) return;
  const rg = /** @type {CanvasRenderingContext2D} */ (radarCanvas.getContext("2d"));
  rg.clearRect(0, 0, radarCanvas.width, radarCanvas.height);
  const r = radarCanvas.width * 0.3;
  drawRadar(rg, radarCanvas.width / 2, radarCanvas.height * 0.53, r, lastSummary.scores, lastProfile.avg, grow);
}

/**
 * The three result tiles, counted up with the total so the numbers land together.
 * @param {number} k 0..1
 */
function setTiles(k) {
  if (!lastSummary) return;
  el("res-react").textContent = `${Math.round(lastSummary.cs * k)} CS`;
  el("res-acc").textContent = `${Math.round(lastSummary.accuracy * 100 * k)}%`;
  el("res-track").textContent = `${Math.round(lastSummary.trackRatio * 100 * k)}%`;
}

/** Show the final score at once (the player saved before the count-up finished). */
function finishCountUp() {
  if (!lastSummary) return;
  el("res-total").textContent = String(lastSummary.total);
  setTiles(1);
  drawResultRadar(1);
}

/** Shrink the title screen on a short window (a laptop browser, a phone on its side) instead of cutting off the logo. */
function fitTitle() {
  const t = el("title");
  if (t.classList.contains("hidden")) return;
  const parts = /** @type {HTMLElement[]} */ ([...t.children]);
  for (const c of parts) c.style.zoom = "";
  let top = Infinity, bottom = -Infinity;
  for (const c of parts) {
    const r = c.getBoundingClientRect();
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  }
  const s = Math.min(1, (H * 0.94) / (bottom - top));
  if (s < 1) for (const c of parts) c.style.zoom = s.toFixed(3);
}

/** Same test as the CSS that stacks the result card into one column. */
const PHONE_UPRIGHT = window.matchMedia("(max-width: 600px) and (orientation: portrait)");
/** A phone on its side: fitting the whole card in 390 px would shrink the buttons below a fingertip. */
const PHONE_SIDEWAYS = window.matchMedia("(max-height: 500px) and (pointer: coarse)");
/** Scale the result card to fill the screen: readable on a booth TV, never cut off on a laptop. */
function fitCard() {
  if (!resultCard || el("result").classList.contains("hidden")) return;
  resultCard.style.transform = "none";
  resultCard.style.zoom = "";
  const w = resultCard.offsetWidth, h = resultCard.offsetHeight;
  if (!w || !h) return;
  if (PHONE_UPRIGHT.matches || PHONE_SIDEWAYS.matches) {
    // one column that fits the width and scrolls; zoom (not a transform) so the scroll height is right
    resultCard.style.zoom = Math.min(1, (W * 0.96) / w).toFixed(3);
    return;
  }
  const s = Math.min((W * 0.94) / w, (H * 0.94) / h, 1.8);
  resultCard.style.transform = `scale(${s.toFixed(3)})`;
}

function renderInitials() {
  const box = el("initials");
  box.innerHTML = "";
  initials.forEach((idx, i) => {
    const slot = document.createElement("div");
    slot.className = "slot" + (i === activeSlot ? " active" : "");
    const up = document.createElement("button");
    up.textContent = "▲";
    up.setAttribute("aria-label", `Next letter for slot ${i + 1}`);
    up.onclick = () => { activeSlot = i; cycle(i, 1); };
    const ch = document.createElement("div");
    ch.className = "ch";
    ch.textContent = ALPHABET[idx];
    ch.onclick = () => {
      activeSlot = i;
      renderInitials();
      // a phone has no keyboard until a text field has the focus: tapping a letter brings it up
      if (TOUCH.matches) { iniType.value = ""; activeSlot = 0; renderInitials(); iniType.focus(); }
    };
    const down = document.createElement("button");
    down.textContent = "▼";
    down.setAttribute("aria-label", `Previous letter for slot ${i + 1}`);
    down.onclick = () => { activeSlot = i; cycle(i, -1); };
    slot.append(up, ch, down);
    box.appendChild(slot);
  });
}

/**
 * @param {number} i
 * @param {number} d
 */
function cycle(i, d) {
  initials[i] = (initials[i] + d + ALPHABET.length) % ALPHABET.length;
  renderInitials();
}

/** @param {string} raw */
function saveScore(raw) {
  if (!lastSummary || mode !== "result" || demoResult) return;
  finishCountUp();
  const s = lastSummary;
  const runSettings = { hard: lastCourse.hard, daily: lastCourse.daily };
  const todayBefore = board.today(runSettings);
  const before = todayBefore.length;
  const proBefore = proStats(todayBefore);
  const wasPro = proRun;
  const team = eventCfg.teamsOn && teamChoice !== null && !wasPro ? { team: teamChoice } : {};
  const entry = board.add({
    initials: publicInitials(raw), total: s.total, rank: s.rank, scores: s.scores,
    reactionMs: s.reactionMs, accuracy: s.accuracy, trackRatio: s.trackRatio,
    ...runSettings,
    ...(wasPro ? { pro: true } : {}), ...team, ...(lastCourse.touch ? { touch: true } : {}),
  });
  const beatPro = !wasPro && !!proBefore && s.total > proBefore.pro.total;
  const place = board.placeToday(entry.id, runSettings);
  const of = before + 1;
  const record = place === 1 && before > 0;
  bus.post({ type: "score", id: entry.id, record });
  el("saved-place").textContent = `${placeText(place, of, "today")} · ${entry.initials}`;
  // rank in coral and type in mint, as on the result screen
  const part = (/** @type {string} */ t, /** @type {string} */ cls) => Object.assign(document.createElement("span"), { textContent: t, className: cls });
  el("saved-summary").replaceChildren(part(s.rank, "s-rank"), part(" · ", "s-dot"), part(String(s.total), "s-total"), part(" · ", "s-dot"),
    part(playerType(s.scores).name, "s-type"));
  fillBoard(el("saved-top"), board.topToday(5, runSettings), entry.id, { entry, place });
  const banner = el("record-banner");
  let bannerText = place === 1 ? (record ? "NEW DAILY RECORD!" : "FIRST ON TODAY'S BOARD") : "";
  if (wasPro) bannerText = "PRO RUN SAVED · FANS RACE IT NOW";
  else if (beatPro) bannerText = record ? "NEW RECORD · YOU BEAT THE PRO!" : "YOU BEAT THE PRO!";
  banner.classList.toggle("hidden", !bannerText);
  banner.textContent = bannerText;
  if (place === 1 || beatPro) {
    fx.confetti(W, record || beatPro ? 160 : 70, CONFETTI);
    if (record || beatPro) sfx.record(); else sfx.milestone();
  }
  if (wasPro && shouldReplaceProGhost(s.total, proBefore?.pro.total ?? null) && lastCourse.daily && lastRecording.length) {
    proStore.save({
      day: dayOf(entry.ts), seed: lastCourse.seed, hard: lastCourse.hard, id: entry.id, initials: entry.initials, pro: true,
      total: entry.total, lastHits: s.lasthit?.hitAt ?? [], flickHits: s.flick?.hitAt ?? [], track: lastRecording,
      trackWidth: lastCourse.trackWidth, trackHeight: lastCourse.trackHeight, trackDurationMs: lastCourse.trackDurationMs,
    });
  }
  if (wasPro) {
    eventCfg = { ...eventCfg, proArmed: false };
    saveEvent(storage, eventCfg);
    proRun = false;
  }
  if (place === 1 && lastCourse.daily && lastRecording.length) {
    ghostStore.save({
      day: dayOf(entry.ts), seed: lastCourse.seed, hard: lastCourse.hard, id: entry.id, initials: entry.initials,
      total: entry.total, lastHits: s.lasthit?.hitAt ?? [], flickHits: s.flick?.hitAt ?? [], track: lastRecording,
      trackWidth: lastCourse.trackWidth, trackHeight: lastCourse.trackHeight, trackDurationMs: lastCourse.trackDurationMs,
    });
  }
  drawCardQR(entry, place, of);
  setMode("saved");
}

/**
 * @param {import("./leaderboard.js").Entry} entry
 * @param {number} place
 * @param {number} of
 */
function drawCardQR(entry, place, of) {
  const qg = /** @type {CanvasRenderingContext2D} */ (qrCanvas.getContext("2d"));
  qg.clearRect(0, 0, qrCanvas.width, qrCanvas.height);
  try {
    const url = cardUrl(cardBase(), {
      initials: entry.initials, total: entry.total, scores: /** @type {number[]} */ (entry.scores),
      place, of, statPct: lastProfile.statPct, day: dayOf(entry.ts), tip: lastProfile.tip,
      moment: lastProfile.moment, pro: lastProfile.pro, touch: !!entry.touch,
      team: entry.team === 0 || entry.team === 1 ? { i: entry.team, name: eventCfg.teams[entry.team] } : null,
    });
    const qr = encodeQR(url, "M");
    const px = (qr.size + 8) * QR_CELL_PX; // 4-module quiet zone on each side
    qrCanvas.width = px;
    qrCanvas.height = px;
    drawQR(qg, qr.modules, 0, 0, px);
    qrCanvas.dataset.url = url;
  } catch {
    qrCanvas.dataset.url = "";
  }
}

// ---------- input ----------
/** @param {PointerEvent} ev */
function toLocal(ev) {
  const r = canvasRect;
  // in the canvas's own units, even if the page has stretched it
  return { x: (ev.clientX - r.left) * (r.width ? W / r.width : 1), y: (ev.clientY - r.top) * (r.height ? H / r.height : 1) };
}

/**
 * In Track a finger holds below the starship so as not to cover it: two phone recordings showed the
 * finger about two ship radii under the ship, the whole run. By finger the crosshair floats that far
 * above the fingertip, where the player is looking.
 * @param {{ x: number, y: number }} p
 * @param {string} type pointerType
 */
function aimAboveFinger(p, type) {
  const st = session?.stage;
  if (type === "mouse" || mode !== "play" || bot || !(st instanceof TrackStage)) return p;
  return { x: p.x, y: Math.max(0, p.y - st.radius() * 1.8) };
}

window.addEventListener("pointermove", (ev) => {
  lastInputAt = performance.now();
  // Locked, the crosshair moves by the field's scale (1 on a full 1080p screen): the same hand movement
  // crosses the same share of the field in a small window or a big one, like sensitivity in degrees in a shooter.
  const gain = fieldScale(W, H) / 1.2;
  // A finger's events reach the page a frame or two after the finger moved, so in Track the crosshair
  // trailed a fast drag. The browser's predicted point (where the finger is by now) closes that gap.
  const predicted = ev.pointerType === "mouse" ? [] : (ev.getPredictedEvents?.() ?? []);
  const at = predicted.length ? predicted[predicted.length - 1] : ev;
  pointer = lock.locked() ? applyMovement(pointer, ev.movementX * gain, ev.movementY * gain, W, H) : aimAboveFinger(toLocal(at), ev.pointerType);
  if (mode === "play" && session && !bot) session.pointerMove(pointer.x, pointer.y);
});

canvas.addEventListener("pointerdown", (ev) => {
  lastInputAt = performance.now();
  if (mode !== "play" || !session) return;
  if (bot) { // a real person grabbed the mouse during the demo: start a real run
    startRun(false);
    return;
  }
  if (ev.pointerType !== "mouse") lock.release(); // a finger aims where it lands
  else if (!lock.locked()) lock.request(); // re-lock after Esc
  const p = lock.locked() ? pointer : aimAboveFinger(toLocal(ev), ev.pointerType);
  pointer = p; // a touch that lands without moving still moves the crosshair
  // ev.timeStamp uses the same clock as performance.now(), and is closer to the real click.
  const outcome = session.pointerDown(p.x, p.y, ev.timeStamp || performance.now());
  feedback(outcome, p.x, p.y);
});

/**
 * Sound, sparks and shake for one click.
 * @param {string} outcome
 * @param {number} x
 * @param {number} y
 */
function feedback(outcome, x, y) {
  shotAt = performance.now();
  // a short buzz under the finger on a hit (Android; other phones ignore it)
  if (outcome === "hit" && lastPointerType === "touch") navigator.vibrate?.(12);
  const st = session?.stage;
  if (outcome === "hit") {
    if (st instanceof FlickStage) {
      sfx.monsterPop(st.streak);
      // the monster pops: a coral ring, goo and a yellow fleck of its eye
      fx.ring(x, y, COLORS.coral, 56);
      fx.burst(x, y, COLORS.coral, 16, 420);
      fx.burst(x, y, "#FFE27A", 6, 260);
      fx.shake(2.5);
      if (st.streak > 0 && st.streak % 5 === 0) {
        // every five in a row: said in words by the crosshair, with a chime that climbs each time
        const level = st.streak / 5;
        fx.text(x, y - 46, `${st.streak} IN A ROW`, level >= 2 ? GOLD : COLORS.mint, level >= 2 ? 34 : 30);
        if (level >= 2) fx.ring(x, y, GOLD, 90);
        sfx.milestone(level);
      }
    } else if (st instanceof LastHitStage) {
      sfx.droneBreak();
      // the drone breaks up: its four propellers tumble away
      fx.ring(x, y, GOLD, 70);
      fx.debris(x, y, "#C4BAFF", 4, 16);
      fx.burst(x, y, GOLD, 14, 380);
      fx.shake(2);
    } else {
      sfx.hit();
      fx.burst(x, y, COLORS.mint, 18, 360);
    }
  } else if (outcome === "miss") {
    sfx.miss();
    if (st instanceof FlickStage && st.clanked) sfx.clank();
    fx.burst(x, y, "rgba(255,255,255,0.6)", 6, 160);
    if (st instanceof LastHitStage) { fx.shake(6); fx.text(x, y - 40, "TOO EARLY  −30", COLORS.coral, 26); }
    else { fx.shake(3); fx.text(x, y - 30, "MISS", COLORS.coral, 22); }
  } else if (outcome === "ally") {
    sfx.ally();
    fx.burst(x, y, COLORS.sky, 22, 300);
    fx.flash("rgb(255,59,59)");
    fx.shake(12);
    fx.text(x, y - 40, "ALLY HIT  −60", COLORS.coral, 30);
  }
}

function renderTeams() {
  [0, 1].forEach((i) => {
    const b = el(`team-${i}`);
    b.textContent = eventCfg.teams[i];
    b.classList.toggle("on", teamChoice === i);
    b.setAttribute("aria-pressed", String(teamChoice === i));
  });
}
/** @param {number} i */
function pickTeam(i) {
  teamChoice = teamChoice === i ? null : i;
  renderTeams();
}
el("team-0").addEventListener("click", () => pickTeam(0));
el("team-1").addEventListener("click", () => pickTeam(1));

// Initials typed on a phone's keyboard, through a hidden text field (the letters above stay the display).
const TOUCH = window.matchMedia("(pointer: coarse)");
const iniType = /** @type {HTMLInputElement} */ (el("ini-type"));
iniType.addEventListener("input", () => {
  const chars = [...iniType.value.toUpperCase()].filter((c) => ALPHABET.includes(c)).slice(0, 3);
  iniType.value = chars.join("");
  chars.forEach((c, i) => { initials[i] = ALPHABET.indexOf(c); });
  activeSlot = Math.min(2, chars.length);
  lastInputAt = performance.now();
  renderInitials();
});
iniType.addEventListener("keydown", (ev) => {
  ev.stopPropagation(); // the letters arrive through "input"; the game's own key handler would count them twice
  if (ev.key === "Enter") {
    iniType.blur();
    saveScore(initials.map((i) => ALPHABET[i]).join(""));
  }
});
// Leaderboard windows and fullscreen do nothing on a phone, so the menu leaves them out there.
if (!document.fullscreenEnabled) el("op-full").style.display = "none";

// Staff at a phone or tablet booth have no keyboard: holding the logo for 2 s opens the operator menu.
const logo = /** @type {HTMLElement} */ (document.querySelector("#title .logo"));
let logoHold = 0, logoHeld = false;
let logoTick = 0;
function endLogoHold() {
  clearTimeout(logoHold);
  clearInterval(logoTick);
  logo.classList.remove("holding");
  logo.style.removeProperty("--hold");
}
logo.addEventListener("pointerdown", () => {
  endLogoHold();
  const start = performance.now();
  // after a quarter second a bar fills under the logo, so staff can see the hold is counting
  logoTick = window.setInterval(() => {
    const k = (performance.now() - start - 250) / 1750;
    if (k > 0) { logo.classList.add("holding"); logo.style.setProperty("--hold", Math.min(1, k).toFixed(3)); }
  }, 40);
  logoHold = window.setTimeout(() => { endLogoHold(); logoHeld = true; openOperator(); }, 2000);
});
for (const type of ["pointerup", "pointercancel", "pointerleave"]) logo.addEventListener(type, endLogoHold);
logo.addEventListener("contextmenu", (ev) => ev.preventDefault());
el("full-board").addEventListener("click", (ev) => ev.stopPropagation()); // a link, not a tap to start
el("sample-banner").addEventListener("click", (ev) => ev.stopPropagation());
el("sample-board-link").addEventListener("click", (ev) => ev.stopPropagation());
el("title").addEventListener("click", () => {
  if (logoHeld) { logoHeld = false; return; } // the release after the hold is not a tap to start
  startRun(false);
});
el("start-btn").addEventListener("click", (ev) => { ev.stopPropagation(); startRun(false); });
el("save-btn").addEventListener("click", () => saveScore(initials.map((i) => ALPHABET[i]).join("")));
el("skip-btn").addEventListener("click", () => setMode("title"));
el("again-btn").addEventListener("click", () => startRun(false));
el("result").addEventListener("click", (ev) => {
  lastInputAt = performance.now();
  if (demoResult && mode === "result") startRun(false);
  ev.stopPropagation();
});

window.addEventListener("keydown", (ev) => {
  if (gameKeyboardBlocked(op.open)) return;
  lastInputAt = performance.now();
  if (ev.ctrlKey && ev.shiftKey && ev.key.toLowerCase() === "o") {
    ev.preventDefault();
    openOperator();
    return;
  }
  if (mode === "result" && !demoResult) {
    if ((ev.key === "ArrowLeft" || ev.key === "ArrowRight") && !el("team-pick").classList.contains("hidden")) {
      pickTeam(ev.key === "ArrowLeft" ? 0 : 1);
      return;
    }
    const k = ev.key.toUpperCase();
    if (k.length === 1 && ALPHABET.includes(k)) {
      initials[activeSlot] = ALPHABET.indexOf(k);
      activeSlot = Math.min(2, activeSlot + 1);
      renderInitials();
    } else if (ev.key === "Backspace") {
      activeSlot = Math.max(0, activeSlot - 1);
      renderInitials();
    } else if (ev.key === "Enter") {
      saveScore(initials.map((i) => ALPHABET[i]).join(""));
    }
    return;
  }
  if (ev.key.toLowerCase() === "m") {
    sfx.enabled = !sfx.enabled;
    music.enabled = sfx.enabled;
    if (!music.enabled) music.stop();
  } else if (mode === "title" && (ev.key === "Enter" || ev.key === " ")) {
    startRun(false);
  }
});

// ---------- operator menu ----------
const op = /** @type {HTMLDialogElement} */ (el("operator"));
function openOperator() {
  lock.release(); // staff need a normal cursor in the menu
  refreshOperator();
  if (!op.open) op.showModal();
  op.scrollTop = 0; // Close has the focus, but a short screen should open on the first group, not the last
}
/** The health line in the menu, coral when the booth needs a look (slow frames, full storage). */
function showOpHealth() {
  const snap = health.snapshot(performance.now());
  const line = el("op-health");
  line.textContent = healthLine(snap, storage.failed);
  line.classList.toggle("warn", storage.failed || (snap.fps > 0 && snap.fps < 50));
}
function refreshOperator() {
  el("op-sound").textContent = `Sound: ${sfx.enabled ? "on" : "off"}`;
  el("op-music").textContent = `Music: ${music.enabled ? "on" : "off"}`;
  el("op-diff").textContent = `Difficulty: ${settings.hard ? "hard" : "normal"}`;
  el("op-demo").textContent = `Demo mode: ${settings.demo ? "on" : "off"}`;
  el("op-course").textContent = `Course: ${settings.daily ? "same for all today" : "random each run"}`;
  el("op-motion").textContent = `Motion: ${settings.calm ? "reduced" : "full"}`;
  el("op-pro").textContent = `Pro run: ${eventCfg.proArmed ? "the next run is the pro's" : "off"}`;
  el("op-teams").textContent = `Team battle: ${eventCfg.teamsOn ? "on" : "off"}`;
  [0, 1].forEach((i) => {
    const input = /** @type {HTMLInputElement} */ (el(`op-team-${i}`));
    input.value = eventCfg.teams[i];
  });
  // switches that are on get a mint mark, so the menu reads at a glance
  for (const [id, on] of /** @type {[string, boolean][]} */ ([["op-sound", sfx.enabled], ["op-music", music.enabled],
    ["op-demo", settings.demo], ["op-pro", eventCfg.proArmed], ["op-teams", eventCfg.teamsOn]])) el(id).classList.toggle("on", on);
  showOpHealth();
  el("op-stats").textContent = `Runs today: ${board.today(boardRunSettings()).length} · all time: ${board.all().length} · card link: ${cardBase()}`;
}
el("op-close").onclick = () => op.close();
el("op-board").onclick = () => { void openBoard(); };
el("op-course").onclick = () => { settings.daily = !settings.daily; postBoardSettings(); refreshOperator(); renderTitleBoard(); };
el("op-motion").onclick = () => { settings.calm = !settings.calm; applyMotion(); postBoardSettings(); refreshOperator(); };
el("op-full").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
};
el("op-sound").onclick = () => { sfx.enabled = !sfx.enabled; refreshOperator(); };
el("op-music").onclick = () => { music.enabled = !music.enabled; if (!music.enabled) music.stop(); refreshOperator(); };
el("op-diff").onclick = () => { settings.hard = !settings.hard; postBoardSettings(); refreshOperator(); renderTitleBoard(); };
el("op-demo").onclick = () => { settings.demo = !settings.demo; refreshOperator(); };
/** @param {Partial<import("./event.js").EventSettings>} patch */
function updateEvent(patch) {
  eventCfg = { ...eventCfg, ...patch };
  saveEvent(storage, eventCfg);
  bus.post({ type: "refresh" });
  refreshOperator();
  renderTitleBoard();
}
function postBoardSettings() {
  bus.post({ type: "settings", ...boardRunSettings(), calm: settings.calm });
}
el("op-pro").onclick = () => updateEvent({ proArmed: !eventCfg.proArmed });
el("op-teams").onclick = () => updateEvent({ teamsOn: !eventCfg.teamsOn });
/** Team name fields: cleaned to what the public screen allows when staff leave the field. */
[0, 1].forEach((i) => {
  const input = /** @type {HTMLInputElement} */ (el(`op-team-${i}`));
  input.addEventListener("change", () => {
    const teams = /** @type {[string, string]} */ ([...eventCfg.teams]);
    teams[i] = cleanTeamName(input.value, eventCfg.teams[i]);
    updateEvent({ teams });
  });
  input.addEventListener("keydown", (ev) => ev.stopPropagation()); // typing a name is not a game key
});
el("op-csv").onclick = () => {
  const blob = new Blob([board.toCSV()], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `skylimit-scores-${dayOf(Date.now())}.csv`; // the booth's own date, not UTC's
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
el("op-clear").onclick = () => {
  if (confirm("Clear all of today's scores? This cannot be undone.")) {
    board.clearToday();
    ghostStore.clear();
    proStore.clear();
    bus.post({ type: "refresh" });
    refreshOperator();
    renderTitleBoard();
  }
};

// ---------- drawing ----------
const ghostRng = mulberry32(42);
/** @type {{ x: number, y: number, r: number, at: number, kind: string }[]} */
const ghosts = [];
const GHOST_KINDS = ["drone", "enemy", "enemy", "ally", "ship"];

/**
 * Decorative targets popping on the title screen so the booth screen never looks frozen.
 * @param {number} now
 */
function drawGhosts(now) {
  if (ghosts.length < 3 && ghostRng() < 0.03) {
    // Only in the band under the title block, so they never sit on the logo, buttons or text.
    ghosts.push({ x: range(ghostRng, 0.05, 0.95) * W, y: range(ghostRng, 0.84, 0.95) * H, r: range(ghostRng, 18, 30), at: now, kind: GHOST_KINDS[Math.floor(ghostRng() * GHOST_KINDS.length)] });
  }
  for (let i = ghosts.length - 1; i >= 0; i--) {
    const gh = ghosts[i];
    const age = (now - gh.at) / 1400;
    if (age >= 1) { ghosts.splice(i, 1); continue; }
    g.globalAlpha = 0.35 * Math.sin(age * Math.PI);
    if (gh.kind === "enemy") drawEnemy(g, gh.x, gh.y, gh.r, 1 - age, now - gh.at);
    else if (gh.kind === "ally") drawAlly(g, gh.x, gh.y, gh.r, Math.sin((now - gh.at) / 70));
    else if (gh.kind === "drone") drawDrone(g, gh.x, gh.y, gh.r * 0.8, 0.6, 0.2, false, 0, false, false, now * 0.018 * MOTION.pace);
    else drawGlider(g, gh.x + (MOTION.calm ? 0 : (age - 0.5) * 160), gh.y, gh.r * 0.9, 0, false, { now, thrust: 0.5, bank: 0 });
    g.globalAlpha = 1;
  }
}

/**
 * @param {Session} s
 * @param {number} now
 */
function drawIntro(s, now) {
  const C = STAGES[s.index];
  const clear = s.introMs() - INTRO_MS;
  if (now - s.phaseAt < clear) {
    drawStageClear(s, now - s.phaseAt);
    return;
  }
  const elapsed = now - s.phaseAt - clear;
  const left = Math.max(0, INTRO_MS - elapsed);
  const slide = Math.min(1, elapsed / 260);
  const ease = 1 - Math.pow(1 - slide, 3);
  g.fillStyle = "rgba(11,20,40,0.45)";
  g.fillRect(0, 0, W, H);
  // The whole card shrinks on a small or short window (a laptop browser, a phone on its side) and
  // never starts above the HUD and its banner, which end about 120 px down.
  // A phone held upright has height to spare but no width: the pictures go under the title, not beside it.
  const upright = W < 640 && H > W * 1.2;
  const k = upright ? Math.min(1, W / 430) : Math.max(0.45, Math.min(1, W / 1150, (H - 134) / 440));
  const top = Math.max(126, H / 2 - (upright ? 250 : 190) * k), bandH = (upright ? 380 : 250) * k;
  // a band across the screen that slides in, with coral rules top and bottom
  g.save();
  g.translate((1 - ease) * -W, 0);
  const band = g.createLinearGradient(0, 0, W, 0);
  band.addColorStop(0, "rgba(11,20,40,0)");
  band.addColorStop(0.2, "rgba(11,20,40,0.92)");
  band.addColorStop(0.8, "rgba(11,20,40,0.92)");
  band.addColorStop(1, "rgba(11,20,40,0)");
  g.fillStyle = band;
  g.fillRect(0, top, W, bandH);
  g.fillStyle = COLORS.coral;
  g.fillRect(W * 0.2, top, W * 0.6, 3);
  g.fillRect(W * 0.2, top + bandH - 3, W * 0.6, 3);
  g.restore();
  g.save();
  g.translate((1 - ease) * W * 0.15, 0);
  g.globalAlpha = ease;
  drawCenteredText(g, `STAGE ${s.index + 1} OF ${STAGES.length}`, W / 2, top + 42 * k, (upright ? 21 : 26) * k, COLORS.sky);
  let hint = C === TrackStage && s.follow ? `The starship flies ${s.follow.who}'s line. Shadow their hand.` : C.hint;
  if (TOUCH.matches) hint = hint.replace(/^Click/, "Tap"); // a finger, not a mouse
  if (TOUCH.matches && C === TrackStage && !s.follow) hint = "Drag below the starship. Your crosshair rides above your finger.";
  if (upright) {
    g.font = `700 ${72 * k}px ${DISPLAY}`;
    drawCenteredText(g, C.title, W / 2, top + 100 * k, 72 * k * Math.min(1, (W * 0.86) / g.measureText(C.title).width), COLORS.white);
    // the hint wraps onto two lines at a readable size instead of shrinking to fit one
    const size = 21 * k;
    g.font = `700 ${size}px ${DISPLAY}`;
    const lines = [""];
    for (const word of hint.split(" ")) {
      const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (g.measureText(next).width > W * 0.86 && lines[lines.length - 1]) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    lines.forEach((l, i) => drawCenteredText(g, l, W / 2, top + (162 + i * 28) * k, size, "rgba(255,255,255,0.85)"));
    drawIntroLegend(C, W / 2, top + 268 * k, now, k * 0.9, W * 0.24, elapsed);
  } else {
    drawCenteredText(g, C.title, W / 2, top + 118 * k, 104 * k, COLORS.white);
    // the hint is the one long line: keep it inside the coral rules, smaller if it has to be
    g.font = `700 ${30 * k}px ${DISPLAY}`;
    const hintSize = 30 * k * Math.min(1, (W * 0.64) / g.measureText(hint).width);
    drawCenteredText(g, hint, W / 2, top + 200 * k, hintSize, "rgba(255,255,255,0.85)");
    drawIntroLegend(C, W / 2, top + 102 * k, now, k, undefined, elapsed);
  }
  g.restore();
  // countdown inside a ring that empties
  const step = INTRO_MS / 3;
  const sec = Math.ceil(left / step);
  const cy = top + bandH + 80 * k;
  g.save();
  g.strokeStyle = "rgba(255,255,255,0.15)";
  g.lineWidth = 6 * k;
  g.beginPath();
  g.arc(W / 2, cy, 46 * k, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = COLORS.coral;
  g.lineCap = "round";
  g.beginPath();
  g.arc(W / 2, cy, 46 * k, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ((left % step) / step || 1));
  g.stroke();
  g.restore();
  // 3, 2, then GO! in coral that pops in, so the start of play is a moment you see coming
  if (sec <= 1) {
    const pop = Math.min(1, (step - left) / 160);
    drawCenteredText(g, "GO!", W / 2, cy + 2 * k, 40 * k * (0.7 + 0.3 * pop), COLORS.coral);
  } else {
    drawCenteredText(g, String(sec), W / 2, cy + 2 * k, 52 * k, COLORS.white);
  }
  if (sec !== lastIntroSecond && sec > 0) {
    lastIntroSecond = sec;
    if (bot) { /* the demo plays silent */ } else if (sec <= 1) sfx.go(); else sfx.tick();
  }
  // C: running total and where that pace would land today
  const done = s.results.map((r) => r.score);
  const pace = paceRank(done, today.totals, STAGES.length);
  if (pace) {
    const tail = today.totals.length ? ` · ON PACE FOR #${pace.rank} TODAY` : "";
    drawCenteredText(g, `RUNNING TOTAL ${done.reduce((a, b) => a + b, 0)}${tail}`, W / 2, cy + 90 * k, 26 * k, COLORS.mint);
  }
}

/**
 * The beat between stages: the stage just played, CLEAR, and its score counting up out of 1000.
 * @param {Session} s
 * @param {number} t ms since the stage ended
 */
function drawStageClear(s, t) {
  const last = s.results[s.results.length - 1];
  const Prev = STAGES[s.index - 1];
  if (!last || !Prev) return;
  const k = Math.max(0.45, Math.min(1, W / 1150, (H - 134) / 440));
  const pop = 1 - Math.pow(1 - Math.min(1, t / 220), 3);
  // counts up fast, then the full score holds for over a second before it fades
  const fade = Math.min(1, (CLEAR_MS - t) / 200);
  const shown = Math.round(last.score * Math.min(1, t / 400));
  g.save();
  g.globalAlpha = Math.max(0, fade);
  g.fillStyle = "rgba(11,20,40,0.55)";
  g.fillRect(0, 0, W, H);
  const cy = H / 2;
  drawCenteredText(g, `${Prev.title} CLEAR`, W / 2, cy - 78 * k, 30 * k, COLORS.sky);
  drawCenteredText(g, String(shown), W / 2, cy + 6 * k, 110 * k * (0.85 + 0.15 * pop), last.score >= 900 ? GOLD : COLORS.white);
  drawCenteredText(g, "/ 1000", W / 2, cy + 74 * k, 24 * k, "rgba(255,255,255,0.6)");
  g.restore();
}

/**
 * Two pictures flanking the stage title, so the first look shows what to click and what to leave:
 * a gray drone (WAIT) and a gold one (HIT), a monster (SHOOT) and an ally (DON'T), a starship (FOLLOW)
 * and the same ship on target (LOCK).
 * @param {typeof STAGES[number]} C
 * @param {number} cx
 * @param {number} cy
 * @param {number} now
 * @param {number} k size, 1 on a full-size screen
 * @param {number} [dx] how far each picture sits from the middle
 * @param {number} [t] ms since the intro card came in
 */
function drawIntroLegend(C, cx, cy, now, k, dx = Math.min(360, W * 0.3), t = 0) {
  const spin = now * 0.018 * MOTION.pace;
  /** @type {[string, string][]} */
  let labels;
  if (C === LastHitStage) {
    // Three of four playtesters didn't know what to do in stage 1 from the words alone, so the left picture
    // acts it out twice: the bar drains while the crosshair waits, turns gold, and the crosshair clicks.
    const demo = drawLastHitDemo(cx - dx, cy + 6 * k, k, t, spin);
    // the bars are the rule, so they are drawn bigger than in play: short and gold is the one to hit
    drawDrone(g, cx + dx, cy + 6 * k, 30 * k, 0.22, 0.25, true, 1, false, false, spin * 1.6, 1.5);
    labels = [demo, ["HIT", GOLD]];
  } else if (C === FlickStage) {
    drawEnemy(g, cx - dx, cy, 34 * k, 0, now, pointer);
    drawAlly(g, cx + dx, cy, 34 * k, Math.sin(now / 70));
    labels = [["SHOOT", COLORS.coral], ["DON'T", COLORS.sky]];
  } else {
    drawGlider(g, cx - dx, cy, 30 * k, -0.3, false, { now, thrust: 0.4, bank: 0 });
    drawGlider(g, cx + dx, cy, 30 * k, -0.3, true, { now, thrust: 0.4, bank: 0 });
    labels = [["FOLLOW", "rgba(255,255,255,0.75)"], ["LOCK", COLORS.mint]];
  }
  // labels sit under the pictures with a clear gap above the hint line
  labels.forEach(([t, color], i) => drawCenteredText(g, t, cx + (i ? dx : -dx), cy + 52 * k, 20 * k, color));
}

/** One pass of the Last Hit lesson, in ms: two fit in the intro. */
const DEMO_MS = 1100;

/**
 * The Last Hit rule acted out: a drone's bar drains while the crosshair waits beside it, the bar turns
 * gold, the crosshair moves onto the drone and clicks, and the drone is gone. Returns the label to show under it.
 * @param {number} x
 * @param {number} y
 * @param {number} k size
 * @param {number} t ms since the intro card came in
 * @param {number} spin
 * @returns {[string, string]}
 */
function drawLastHitDemo(x, y, k, t, spin) {
  const p = t % DEMO_MS;
  const GOLD_AT = 620, CLICK_AT = 760;
  const hp = p < GOLD_AT ? 0.85 - 0.6 * (p / GOLD_AT) : 0.22; // under 0.2 the gold sliver is too thin to see
  const gold = p >= GOLD_AT;
  const clicked = p >= CLICK_AT;
  g.save();
  if (clicked) g.globalAlpha = Math.max(0, 1 - (p - CLICK_AT) / 220);
  drawDrone(g, x, y, 30 * k, clicked ? 0 : hp, 0.25, gold, 1, false, false, spin, 1.5);
  g.restore();
  if (clicked) { // a gold ring bursts where the shot landed
    const q = Math.min(1, (p - CLICK_AT) / 260);
    g.save();
    g.globalAlpha = 1 - q;
    g.strokeStyle = GOLD;
    g.lineWidth = 4 * k;
    g.beginPath();
    g.arc(x, y, (20 + 34 * q) * k, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  // the crosshair glides in and waits beside the drone, then steps onto it once the bar is gold
  const glide = 1 - Math.pow(1 - Math.min(1, p / 380), 3);
  const step = gold ? 1 - Math.pow(1 - Math.min(1, (p - GOLD_AT) / (CLICK_AT - GOLD_AT - 20)), 2) : 0;
  const off = (1 - step) * (0.55 + 0.45 * (1 - glide));
  const fire = clicked ? Math.max(0, 1 - (p - CLICK_AT) / 180) : 0;
  g.save();
  g.translate(x + off * 70 * k, y + off * 56 * k);
  g.scale(k * 0.9, k * 0.9);
  drawCrosshair(g, 0, 0, fire);
  g.restore();
  if (!gold) return ["WAIT", "rgba(255,255,255,0.75)"];
  return [TOUCH.matches ? "TAP!" : "CLICK!", GOLD];
}

function updateHud() {
  if (!session) return;
  const C = STAGES[Math.min(session.index, STAGES.length - 1)];
  el("hud-stage").textContent = C.title;
  el("hud-step").textContent = `${Math.min(session.index + 1, STAGES.length)}/${STAGES.length}`;
  const now = performance.now();
  const st = session.stage;
  const left = session.phase === "play" ? st.duration - (now - st.start) : Infinity;
  const ending = left <= ENDING_MS;
  hudSegs.forEach((seg, i) => {
    const done = i < session.index || session.phase === "finished";
    const here = i === session.index && session.phase !== "finished";
    seg.classList.toggle("done", done);
    seg.classList.toggle("now", here);
    seg.classList.toggle("ending", here && ending);
    const fill = done ? 1 : here && session.phase === "play" ? st.progress(now) : 0;
    const bar = /** @type {HTMLElement} */ (seg.querySelector(".seg-fill"));
    bar.style.width = `${Math.round(fill * 100)}%`;
  });
  // a soft tick on each of the last three seconds, so the stage never ends out of nowhere
  const sec = ending ? Math.ceil(left / 1000) : 0;
  if (sec > 0 && sec !== endTick && !bot) sfx.endTick(sec);
  endTick = sec;
  el("hud-info").textContent = session.phase === "play" ? st.hud() : "";
}

/** Things a stage did on its own this frame: a drone the lane took. */
function stageEvents() {
  const st = session?.stage;
  if (!(st instanceof LastHitStage)) return;
  for (const e of st.drainEvents()) {
    // the drone you didn't finish gets away to its tower: say so, in words and sound
    fx.burst(e.x, e.y, "rgba(255,255,255,0.5)", 8, 200);
    fx.text(e.x, e.y - 50, "ESCAPED", COLORS.coralSoft, 24);
    sfx.escape();
  }
}

/**
 * Track stage: trail while locked, a soft blip when the lock starts.
 * @param {number} now
 */
function trackEffects(now) {
  const st = session?.stage;
  if (!(st instanceof TrackStage)) { wasLocked = false; return; }
  if (st.locked && !wasLocked) {
    lockedAt = now;
    if (!bot) sfx.lock();
  } else if (!st.locked && wasLocked && now - lockedAt > 250 && now - slipAt > 500) {
    // a lock that held a moment and then slipped: the reticle flashes coral with a low note
    slipAt = now;
    if (!bot) sfx.slip();
  }
  wasLocked = st.locked;
  if (st.locked && now - lastMoteAt > 40) {
    lastMoteAt = now;
    const p = st.pos(now);
    fx.mote(p.x, p.y, COLORS.mint);
  }
}

// ---------- race today's leader ----------
/**
 * The banner under the HUD. When racing someone, `you` is your side of it, colored by who leads.
 * @param {string} text
 * @param {{ you: string, mine: number, theirs: number }} [race]
 */
function setHudBest(text, race) {
  const key = race ? `${text}|${race.you}|${Math.sign(race.mine - race.theirs)}` : text;
  if (key === lastHudBest) return;
  lastHudBest = key;
  const box = el("hud-best");
  box.textContent = text;
  if (!race) return;
  const you = document.createElement("span");
  you.className = race.mine > race.theirs ? "you ahead" : race.mine < race.theirs ? "you behind" : "you";
  you.textContent = race.you;
  box.append(you);
}

/**
 * "WHO 8 CS  ·  YOU 7": their score, then yours in its own color.
 * @param {string} head
 * @param {number} theirs
 * @param {number} mine
 * @param {string} [unit]
 */
function raceLine(head, theirs, mine, unit = "") {
  setHudBest(`${head}  ·  `, { you: `YOU ${mine}${unit}`, mine, theirs });
}

/**
 * Record this run's track path, and draw the leader's ghost racing alongside.
 * @param {number} now
 * @param {number} dt
 */
function raceGhost(now, dt) {
  const st = session?.stage;
  if (!st) return;
  if (st instanceof TrackStage) {
    if (bot) recorder.sample(now - st.start, bot.x, bot.y, W, H);
    else recorder.sample(now - st.start, pointer.x, pointer.y, W, H);
  }
  if (!ghost) return;
  const who = racingPro ? proName(ghost.initials) : ghost.initials;
  if (st instanceof LastHitStage) {
    const theirs = ghostHitsBy(ghost.lastHits, now - st.start);
    raceLine(`${who} ${theirs} CS`, theirs, st.cs);
  } else if (st instanceof FlickStage) {
    const theirs = ghostHitsBy(ghost.flickHits, now - st.start);
    raceLine(`${who} ${theirs} HITS`, theirs, st.hits);
  } else if (st instanceof TrackStage && st.follow) {
    // The glider is the pro's hand, so their ring would sit on it: show how well you shadow them instead.
    const mine = st.totalMs ? Math.round((100 * st.onMs) / st.totalMs) : 0;
    setHudBest(st.onHand ? `ON ${who}'S HAND  ${mine}%` : `TRACK  ·  YOU ${mine}%`);
  } else if (st instanceof TrackStage) {
    const t = now - st.start;
    const p = ghostPos(ghost.track, t, W, H);
    if (p) {
      drawGhostCrosshair(g, p.x, p.y, who, p.x > W - 80);
      if (t > st.grace) {
        const glider = st.pos(now);
        ghostTrack.total += dt;
        if (Math.hypot(p.x - glider.x, p.y - glider.y) <= st.radius() * 1.1) ghostTrack.on += dt;
      }
    }
    const theirs = ghostTrack.total ? Math.round((100 * ghostTrack.on) / ghostTrack.total) : 0;
    const mine = st.totalMs ? Math.round((100 * st.onMs) / st.totalMs) : 0;
    raceLine(`${who} ${theirs}%`, theirs, mine, "%");
  }
}

// ---------- live view on the leaderboard screen ----------
let lastChaseAt = -Infinity;
/**
 * Mirror the track stage on the leaderboard window: the glider (on a Beat the Pro day, the pro's hand)
 * and the player's crosshair, so the line can watch the chase.
 * @param {number} now
 */
function postChase(now) {
  const st = session?.stage;
  if (!(st instanceof TrackStage) || now - lastChaseAt < CHASE_EVERY_MS) return;
  lastChaseAt = now;
  const gl = st.pos(now);
  const px = bot ? bot.x : pointer.x, py = bot ? bot.y : pointer.y;
  bus.postFast({
    type: "chase", gameId, w: W, h: H, r: Math.round(st.radius()),
    gx: Math.round(gl.x), gy: Math.round(gl.y), px: Math.round(px), py: Math.round(py),
    locked: st.locked, pct: st.totalMs ? Math.round((100 * st.onMs) / st.totalMs) : 0,
    who: st.follow ? st.follow.who : null, onHand: st.onHand, demo: !!bot,
  });
}

/** @param {number} now */
function postLive(now) {
  if (!session || now - lastLiveAt < LIVE_EVERY_MS) return;
  lastLiveAt = now;
  const done = session.results.map((r) => r.score);
  const partial = session.phase === "play" ? session.stage.result().score : 0;
  const pace = today.totals.length ? paceRank(done, today.totals, STAGES.length) : null;
  const C = STAGES[Math.min(session.index, STAGES.length - 1)];
  bus.post({
    type: "live", gameId, demo: !!bot, stage: C.title, step: Math.min(session.index + 1, STAGES.length), of: STAGES.length,
    progress: session.progress(), running: Math.round(done.reduce((a, b) => a + b, 0) + partial),
    pace: pace ? pace.rank : null, players: today.totals.length,
    racing: ghost ? `${racingPro ? proName(ghost.initials) : ghost.initials} · ${ghost.total}` : null,
    pro: proRun,
  });
}

/**
 * Open the leaderboard window, on the second screen when the browser can tell where it is.
 * @param {boolean} [auto] opened by the launcher on the first click: only when a second screen exists,
 *   so a one-monitor booth never gets a window on top of the game.
 */
async function openBoard(auto = false) {
  if (auto && Reflect.get(screen, "isExtended") !== true) return;
  let features = "popup,width=900,height=1000";
  try {
    const getScreens = Reflect.get(window, "getScreenDetails");
    if (typeof getScreens === "function") {
      const sd = await getScreens.call(window);
      const other = sd.screens.find((/** @type {any} */ s) => s !== sd.currentScreen);
      if (other) features = `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
      else if (auto) return;
    }
  } catch {
    // Permission refused or API missing: open a normal window that staff can drag across.
  }
  const boardUrl = new URL("board.html", location.href);
  boardUrl.searchParams.set("hard", settings.hard ? "1" : "0");
  boardUrl.searchParams.set("course", settings.daily ? "daily" : "random");
  if (settings.calm) boardUrl.searchParams.set("motion", "low");
  if (sampleMode) boardUrl.searchParams.set("sample", "1");
  const w = window.open(boardUrl.href, "skylimit-board", features);
  boardOpened = !!w;
  if (!w) el("op-stats").textContent = "The browser blocked the leaderboard window. Allow pop-ups for this page, then try again.";
}

// On a touch screen (someone who opened the game from a phone card) say tap, and that a mouse plays best.
if (window.matchMedia("(pointer: coarse)").matches) {
  el("start-btn").textContent = "Tap to start";
  el("pill-input").textContent = "Touch works · mouse is best"; // a phone visitor shouldn't read "not for you"
  el("start-note").textContent = "Your score is ranked against everyone who played on this device today.";
}

// The stage pictures on the title pills and the result tiles: a drone, a monster, a starship.
document.querySelectorAll(".pill-icon").forEach((c, i) => {
  const cv = /** @type {HTMLCanvasElement} */ (c);
  const ig = cv.getContext("2d");
  if (ig) drawStageIcon(ig, i, 22, 22, 17);
});
document.querySelectorAll(".seg-icon").forEach((c, i) => {
  const cv = /** @type {HTMLCanvasElement} */ (c);
  const ig = cv.getContext("2d");
  if (ig) drawStageIcon(ig, i, 20, 20, 16);
});
document.querySelectorAll(".tile-icon").forEach((c, i) => {
  const cv = /** @type {HTMLCanvasElement} */ (c);
  const ig = cv.getContext("2d");
  if (ig) drawStageIcon(ig, i, 44, 44, 34);
});

function applyMotion() {
  fx.calm = settings.calm;
  MOTION.calm = settings.calm;
  document.body.classList.toggle("calm", settings.calm);
}
applyMotion();

// ---------- main loop ----------
function frame() {
  const now = performance.now();
  const dt = Math.min(100, now - lastFrame);
  lastFrame = now;
  // Staff are in the operator menu: no idle abort, demo start, auto-save or auto-return behind it.
  if (op.open) lastInputAt = now;
  health.frame(dt);
  fx.update(dt);

  // the sky climbs with the run: ground at dusk, night, then above the clouds at dawn
  sky.climb = mode === "play" && session ? Math.min(session.index, STAGES.length - 1) : 0;
  sky.render(g, W, H, now);
  if (mode === "play" && session) {
    const C = STAGES[Math.min(session.index, STAGES.length - 1)];
    if ("backdrop" in C) C.backdrop(g, W, H, now);
  }

  if (mode === "title") {
    drawGhosts(now);
    if (settings.demo && now - lastInputAt > 20000 && now - modeAt > 20000) startRun(true);
  } else if (mode === "play" && session && !bot && now - lastInputAt > IDLE_ABORT_MS) {
    // Checked before the run advances: a window left in the background must not finish an abandoned run.
    abortRun();
  } else if (mode === "play" && session) {
    if (bot) {
      for (const o of bot.step(session, now, dt)) feedback(o, bot.x, bot.y);
    } else if (session.phase === "play") {
      // A new stage starts with the crosshair where it already is, even before the next mouse move.
      session.pointerMove(pointer.x, pointer.y);
    }
    session.update(now);
    music.intensity = session.progress();
    g.save();
    g.translate(fx.shakeX, fx.shakeY);
    if (session.phase === "intro") drawIntro(session, now);
    else if (session.phase === "play") {
      const eyeOn = bot ?? pointer;
      AIM.x = eyeOn.x;
      AIM.y = eyeOn.y;
      session.stage.render(g, W, H, now);
      stageEvents();
      trackEffects(now);
      raceGhost(now, dt);
    }
    fx.render(g);
    g.restore();
    updateHud();
    postLive(now);
    postChase(now);
    // the kick is small and answers your own click, so reduced motion only halves it
    const fire = Math.max(0, 1 - (now - shotAt) / RECOIL_MS) * MOTION.pace;
    const aim = bot ?? pointer;
    const st = session.stage;
    if (session.phase === "play" && st instanceof TrackStage) drawLockReticle(g, aim.x, aim.y, st.radius() * st.aimScale(), st.locked, Math.max(0, 1 - (now - slipAt) / SLIP_MS));
    // a finger's last tap leaves no crosshair over the stage intro: the finger is off the glass
    else if (!(session.phase === "intro" && !bot && fingerInput())) drawCrosshair(g, aim.x, aim.y, fire);
    fx.renderFlash(g);
    if (session.phase === "finished") finishRun();
  } else if (mode === "result" || mode === "saved") {
    fx.render(g);
    if (mode === "result" && lastSummary) {
      const k = Math.min(1, (now - modeAt) / COUNT_UP_MS);
      const eased = 1 - Math.pow(1 - k, 3);
      if (k < 1 || el("res-total").textContent !== String(lastSummary.total)) {
        el("res-total").textContent = String(Math.round(lastSummary.total * eased));
        setTiles(eased);
        drawResultRadar(eased);
        if (k < 1 && now - lastCountTick > 45) { lastCountTick = now; if (!demoResult) sfx.count(); }
      }
      const limit = demoResult ? 6000 : RESULT_IDLE_MS;
      if (now - lastInputAt > limit && now - modeAt > limit) {
        if (demoResult) setMode("title");
        else saveScore(""); // nobody typed initials: saved as "---"
      }
    } else if (mode === "saved") {
      const left = Math.ceil((SAVED_RETURN_MS - (now - Math.max(modeAt, lastInputAt))) / 1000);
      el("auto-return").textContent = `Next player in ${Math.max(0, left)} s`;
      if (left <= 0) setMode("title");
    }
  }
  requestAnimationFrame(frame);
}

setMode("title");
requestAnimationFrame(frame);

// Booth health: live in the operator menu, or always on screen with ?health=1.
const showHealth = params.get("health") === "1";
el("health-line").classList.toggle("hidden", !showHealth);
setInterval(() => {
  const line = healthLine(health.snapshot(performance.now()), storage.failed);
  if (op.open) showOpHealth();
  if (showHealth) el("health-line").textContent = line;
}, 1000);

// Offline support: cache the game after the first load.
setupOffline();

// Expose a tiny handle for automated checks (soak test, video capture).
// @ts-ignore
window.__skylimit = {
  /** the crosshair position, in canvas units (tests) */
  pointer: () => ({ ...pointer }),
  board, startRun, fx,
  get mode() { return mode; },
  get session() { return session; },
  /** Play one full run instantly with the simulated player and open the real result screen. */
  simulateRun(skill = 0.7) {
    const day = dayOf(Date.now());
    const s = new Session({ now: 0, w: W, h: H, seed: settings.daily ? daySeed(day) : undefined, daily: settings.daily });
    proRun = eventCfg.proArmed; // same rule as a real run
    pickRival(s, day, settings.daily);
    const b = new Bot(mulberry32(Math.floor(Math.random() * 2 ** 31)), skill);
    const rec = new GhostRecorder();
    for (let t = 0; s.phase !== "finished" && t < 300000; t += 16) {
      b.step(s, t, 16);
      s.update(t);
      if (s.phase === "play" && s.stage instanceof TrackStage) rec.sample(t - s.stage.start, b.x, b.y, W, H);
    }
    lastSummary = s.summary();
    lastRecording = rec.track;
    lastCourse = { seed: s.seed, daily: s.daily, hard: s.hard, trackWidth: W, trackHeight: H, trackDurationMs: 25000 };
    showResult(lastSummary, false);
    return lastSummary.total;
  },
  qrUrl() { return qrCanvas.dataset.url; },
  health() { return health.snapshot(performance.now()); },
  get ghost() { return ghost; },
  /** @param {Partial<import("./event.js").EventSettings>} patch */
  setEvent(patch) { updateEvent(patch); return eventCfg; },
  pickTeam,
  ghostStore,
};
