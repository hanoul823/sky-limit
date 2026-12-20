// @ts-check
import { Bot } from "./bot.js";
import { daySeed } from "./course.js";
import { defaultEvent, saveEvent } from "./event.js";
import { GhostRecorder, GhostStore, PRO_GHOST_KEY } from "./ghost.js";
import { compareEntries, dayOf, Leaderboard } from "./leaderboard.js";
import { mulberry32 } from "./rng.js";
import { Session } from "./session.js";
import { TrackStage } from "./stages/track.js";

const SAMPLE_SEED = 0x51a7;
const WIDTH = 1280;
const HEIGHT = 800;
const STEP_MS = 16;

/** @type {{ initials: string, skill: number, team?: number, pro?: boolean }[]} */
const RUNS = [
  { initials: "JAY", skill: 0.53, team: 0 },
  { initials: "MIA", skill: 0.72, team: 1 },
  { initials: "KAI", skill: 0.61, team: 0 },
  { initials: "LEO", skill: 0.79, team: 1 },
  { initials: "RYU", skill: 0.67, team: 0 },
  { initials: "ELI", skill: 0.56, team: 1 },
  { initials: "ZOE", skill: 0.84, team: 0 },
  { initials: "MAX", skill: 0.64, team: 1 },
  { initials: "NOA", skill: 0.75, team: 0 },
  { initials: "IVY", skill: 0.58, team: 1 },
  { initials: "LUX", skill: 0.81, team: 0 },
  { initials: "NIX", skill: 0.69, team: 1 },
  { initials: "REX", skill: 0.87, team: 0 },
  { initials: "ANA", skill: 0.62, team: 1 },
  { initials: "FIN", skill: 0.77, team: 0 },
  { initials: "SAM", skill: 0.55, team: 1 },
  { initials: "JIN", skill: 0.83, team: 0 },
  { initials: "TAZ", skill: 0.71, team: 1 },
  { initials: "VEX", skill: 0.89, team: 0 },
  // The guest pro sits mid-board (about 2,660), so a judge can feel what beating the pro looks like.
  { initials: "ACE", skill: 0.74, pro: true },
];

/**
 * Seed today's sample leaderboard once. Existing sample entries, including a judge's run, are preserved.
 * @param {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} storage
 * @param {number} [now]
 */
export function ensureSampleDay(storage, now = Date.now()) {
  const day = dayOf(now);
  const board = new Leaderboard(storage, () => now);
  if (board.all().some((entry) => entry.day === day)) return false;

  const dayStart = new Date(now);
  dayStart.setHours(9, 0, 0, 0);
  const course = daySeed(day);
  const generated = RUNS.map((run, index) => simulateRun(run, index, day, course, dayStart.getTime() + index * 8 * 60 * 1000));
  board.save([...board.all(), ...generated.map((run) => run.entry)]);

  const event = defaultEvent();
  event.teamsOn = true;
  event.teams = ["SKY", "STORM"];
  saveEvent(storage, event);

  const leader = [...generated].sort((a, b) => compareEntries(a.entry, b.entry))[0];
  const pro = generated.find((run) => run.entry.pro === true);
  if (leader) new GhostStore(storage).save(leader.ghost);
  if (pro) new GhostStore(storage, PRO_GHOST_KEY).save(pro.ghost);
  return true;
}

/**
 * Play one run with the simulated player on today's course and record its ghost.
 * @param {{ initials: string, skill: number, team?: number, pro?: boolean }} run
 * @param {number} index
 * @param {string} day
 * @param {number} course
 * @param {number} ts
 */
function simulateRun(run, index, day, course, ts) {
  const session = new Session({ now: 0, w: WIDTH, h: HEIGHT, seed: course, daily: true });
  const bot = new Bot(mulberry32(SAMPLE_SEED + index * 0x9e3779b9), run.skill);
  const recorder = new GhostRecorder();
  let now = 0;
  while (session.phase !== "finished" && now < 120000) {
    now += STEP_MS;
    bot.step(session, now, STEP_MS);
    session.update(now);
    if (session.phase === "play" && session.stage instanceof TrackStage) {
      recorder.sample(now - session.stage.start, bot.x, bot.y, WIDTH, HEIGHT);
    }
  }
  const summary = session.summary();
  const entry = {
    id: `sample-${day}-${index + 1}`,
    initials: run.initials,
    total: summary.total,
    rank: summary.rank,
    scores: summary.scores,
    reactionMs: summary.reactionMs,
    accuracy: summary.accuracy,
    trackRatio: summary.trackRatio,
    ts,
    day,
    hard: false,
    daily: true,
    ...(run.pro ? { pro: true } : {}),
    ...(run.team === undefined ? {} : { team: run.team }),
  };
  const ghost = {
    day,
    seed: course,
    hard: false,
    id: entry.id,
    initials: entry.initials,
    total: entry.total,
    lastHits: summary.lasthit?.hitAt ?? [],
    flickHits: summary.flick?.hitAt ?? [],
    track: recorder.track,
    ...(run.pro ? { pro: true } : {}),
    trackWidth: WIDTH,
    trackHeight: HEIGHT,
    trackDurationMs: 25000,
  };
  return { entry, ghost };
}