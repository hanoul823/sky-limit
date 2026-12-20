// @ts-check
import { mulberry32 } from "../js/rng.js";
import {
  median, lastHitScore, flickScore, trackScore, rankFor, percentBeaten, nextRankText, RANKS,
  STAGE_MAX, LAST_HIT_BEST_MS, LAST_HIT_WORST_MS, LAST_HIT_DAMAGE,
} from "../js/scoring.js";
import { normalizeInitials, isBlocked, publicInitials } from "../js/initials.js";
import { Leaderboard, MemoryKV, SafeStorage, dayOf, MAX_ENTRIES, KEEP_BEST, STORAGE_KEY, namespacedStorage, SAMPLE_STORAGE_PREFIX } from "../js/leaderboard.js";
import { LastHitStage, lastHitLabel, LAST_HIT_GAP_MS } from "../js/stages/lasthit.js";
import { FlickStage, HIT_REACH } from "../js/stages/flick.js";
import { TrackStage } from "../js/stages/track.js";
import { Session, INTRO_MS, CLEAR_MS } from "../js/session.js";
import { ensureSampleDay } from "../js/sample.js";

/**
 * @param {any} cond
 * @param {string} msg
 */
function ok(cond, msg) {
  if (!cond) throw new Error(msg);
}
/**
 * @param {any} a
 * @param {any} b
 * @param {string} [msg]
 */
function eq(a, b, msg = "") {
  if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

/** @type {[string, () => void | Promise<void>][]} */
export const tests = [
  ["rng is deterministic for a seed", () => {
    const a = mulberry32(5), b = mulberry32(5);
    for (let i = 0; i < 50; i++) eq(a(), b());
  }],

  ["median handles odd, even and empty", () => {
    eq(median([3, 1, 2]), 2);
    eq(median([4, 1, 2, 3]), 2.5);
    ok(Number.isNaN(median([])), "empty median should be NaN");
  }],

  ["last-hit score: every window taken fast is max, slow and missed ones cost, early clicks cost", () => {
    eq(lastHitScore({ times: [LAST_HIT_BEST_MS, LAST_HIT_BEST_MS], falseStarts: 0, lost: 0 }).score, STAGE_MAX);
    eq(lastHitScore({ times: [LAST_HIT_WORST_MS], falseStarts: 0, lost: 0 }).score, Math.round(STAGE_MAX * 0.6), "slow but taken still counts");
    const clean = lastHitScore({ times: [250, 260, 270], falseStarts: 0, lost: 1 }).score;
    ok(lastHitScore({ times: [250, 260, 270], falseStarts: 2, lost: 1 }).score < clean, "early clicks must lower the score");
    ok(lastHitScore({ times: [250, 260, 270], falseStarts: 0, lost: 5 }).score < clean, "drones lost to the lane must lower the score");
    eq(lastHitScore({ times: [], falseStarts: 0, lost: 4 }).score, 0);
    ok(Number.isNaN(lastHitScore({ times: [], falseStarts: 0, lost: 0 }).medianMs), "no hits has no median");
  }],

  ["flick score rewards hits and punishes ally hits", () => {
    const perfect = flickScore({ hits: 20, misses: 0, allyHits: 0, spawned: 20 });
    eq(perfect.score, STAGE_MAX);
    const ally = flickScore({ hits: 20, misses: 0, allyHits: 2, spawned: 20 });
    ok(ally.score < perfect.score, "ally hits must cost points");
    const spam = flickScore({ hits: 10, misses: 40, allyHits: 0, spawned: 20 });
    ok(spam.score < 500, "spam clicking should not pay");
    eq(flickScore({ hits: 0, misses: 0, allyHits: 9, spawned: 5 }).score, 0, "never negative");
  }],

  ["track score is time-on-target share", () => {
    eq(trackScore({ onMs: 500, totalMs: 1000 }).score, 500);
    eq(trackScore({ onMs: 0, totalMs: 0 }).score, 0);
    eq(trackScore({ onMs: 2000, totalMs: 1000 }).score, STAGE_MAX, "clamped");
  }],

  ["ranks cover the whole range", () => {
    eq(rankFor(0).name, "CUMULUS");
    eq(rankFor(3000).name, "ORBIT");
    eq(rankFor(1999).name, "JETSTREAM");
  }],

  ["percent beaten ignores ties", () => {
    eq(percentBeaten(100, [50, 100, 150, 200]), 25);
    eq(percentBeaten(100, []), 100);
  }],

  ["initials are normalized and filtered", () => {
    eq(normalizeInitials("ab"), "AB-");
    eq(normalizeInitials("a!b@c#d"), "ABC");
    ok(isBlocked("ass"), "blocked word");
    eq(publicInitials("fuk"), "???");
    eq(publicInitials("C9X"), "C9X");
  }],

  ["leaderboard sorts, ranks today and exports CSV", () => {
    let t = new Date(2027, 0, 5, 12).getTime();
    const lb = new Leaderboard(new MemoryKV(), () => t);
    const base = { rank: "NIMBUS", reactionMs: 250, accuracy: 0.8, trackRatio: 0.5 };
    const a = lb.add({ ...base, initials: "AAA", total: 1200 });
    const b = lb.add({ ...base, initials: "BBB", total: 1800 });
    t += 1000;
    const c = lb.add({ ...base, initials: "CCC", total: 1800 }); // tie: earlier run wins
    eq(lb.topToday(3).map((e) => e.initials).join(","), "BBB,CCC,AAA");
    eq(lb.placeToday(c.id), 2);
    eq(lb.placeToday(a.id), 3);
    ok(lb.toCSV().split("\n").length === 4, "csv has header + 3 rows");
    ok(b.day === dayOf(t), "day key");
  }],

  ["sample saves use their namespace and preserve booth keys", () => {
    const raw = new MemoryKV();
    raw.setItem(STORAGE_KEY, "real booth scores");
    const accessed = [];
    /** @type {{ getItem(k: string): string | null, setItem(k: string, v: string): void, removeItem(k: string): void }} */
    const watched = {
      getItem(key) { accessed.push(key); return raw.getItem(key); },
      setItem(key, value) { accessed.push(key); raw.setItem(key, value); },
      removeItem(key) { accessed.push(key); raw.removeItem(key); },
    };
    const sample = namespacedStorage(watched, SAMPLE_STORAGE_PREFIX);
    const now = new Date(2027, 0, 5, 12).getTime();
    ok(ensureSampleDay(sample, now), "first sample load seeds the event day");
    const board = new Leaderboard(sample, () => now);
    board.add({ initials: "JDG", total: 1700, rank: "NIMBUS", reactionMs: 250, accuracy: 0.8, trackRatio: 0.5 });
    ok(accessed.length > 0 && accessed.every((key) => key.startsWith(SAMPLE_STORAGE_PREFIX)), "every physical access is namespaced");
    eq(raw.getItem(STORAGE_KEY), "real booth scores", "real leaderboard value is unchanged");
    ok([...raw.map.keys()].some((key) => key === `${SAMPLE_STORAGE_PREFIX}${STORAGE_KEY}`), "sample leaderboard was saved separately");
    ok(!ensureSampleDay(sample, now), "reload does not replace a judge's sample-day run");
    ok(board.all().some((entry) => entry.initials === "JDG"), "judge's run remains saved");
  }],

  ["sample event day is deterministic across loads and arms both event modes", () => {
    const now = new Date(2027, 0, 5, 12).getTime();
    const loadSample = () => {
      const sample = namespacedStorage(new MemoryKV(), SAMPLE_STORAGE_PREFIX);
      ok(ensureSampleDay(sample, now), "fresh sample namespace is seeded");
      const board = new Leaderboard(sample, () => now);
      const settings = { hard: false, daily: true };
      const day = dayOf(now);
      return {
        entries: board.today(settings),
        event: loadEvent(sample),
        proGhost: new GhostStore(sample, PRO_GHOST_KEY).load(day, daySeed(day), false),
        leaderGhost: new GhostStore(sample).load(day, daySeed(day), false),
      };
    };
    const first = loadSample();
    const second = loadSample();
    eq(JSON.stringify(first), JSON.stringify(second), "fresh loads have identical seeded data");
    eq(first.entries.length, 20);
    ok(first.entries.some((entry) => entry.pro === true), "one guest pro entry is marked");
    ok(first.entries.some((entry) => entry.team === 0) && first.entries.some((entry) => entry.team === 1), "both teams have runs");
    eq(first.event.teamsOn, true);
    eq(first.event.teams.join(","), "SKY,STORM");
    const proEntry = first.entries.find((entry) => entry.pro === true);
    ok(proEntry && first.proGhost?.pro === true && first.proGhost.id === proEntry.id, "pro run has its matching ghost");
    const leader = [...first.entries].sort((a, b) => b.total - a.total || a.ts - b.ts)[0];
    ok(first.leaderGhost && first.leaderGhost.id === leader.id, "leader run has its matching ghost");
  }],

  ["leaderboard keeps yesterday out of today, and clearToday only clears today", () => {
    let t = new Date(2027, 0, 5, 23, 59).getTime();
    const lb = new Leaderboard(new MemoryKV(), () => t);
    const base = { rank: "NIMBUS", reactionMs: 250, accuracy: 0.8, trackRatio: 0.5 };
    lb.add({ ...base, initials: "OLD", total: 2900 });
    t += 2 * 60 * 1000; // past midnight
    lb.add({ ...base, initials: "NEW", total: 100 });
    eq(lb.topToday(5).length, 1);
    eq(lb.topAll(5)[0].initials, "OLD");
    lb.clearToday();
    eq(lb.all().length, 1);
  }],

  ["leaderboard survives corrupted storage and caps its size", () => {
    const kv = new MemoryKV();
    kv.setItem(STORAGE_KEY, "{not json");
    const lb = new Leaderboard(kv);
    eq(lb.all().length, 0);
    const big = Array.from({ length: MAX_ENTRIES + 10 }, (_, i) => ({ id: String(i), total: i, ts: i, day: "x" }));
    lb.save(/** @type {any} */ (big));
    eq(lb.all().length, MAX_ENTRIES);
  }],

  ["flick stage: a shot into cover clanks and leaves a dent that stays on the panel", () => {
    const st = new FlickStage({ rng: mulberry32(2), now: 0, w: 1280, h: 800 });
    const c = st.covers()[1];
    eq(st.pointerDown(c.x + c.w / 2, c.y + c.h / 2, 10), "miss", "cover is still a miss for the score");
    ok(st.clanked, "the click knows it hit cover");
    eq(st.marks.length, 1);
    eq(st.pointerDown(5, 5, 20), "miss");
    ok(!st.clanked, "open air does not clank");
    for (let i = 0; i < 12; i++) st.pointerDown(c.x + 5, c.y + 5 + i, 30 + i);
    eq(st.marks.length, 8, "dents are capped");
    st.resize(1920, 1080);
    const m = st.marks[7], c2 = st.covers()[m.c];
    ok(m.fx >= 0 && m.fx <= 1 && m.fy >= 0 && m.fy <= 1 && c2.w > c.w, "dent is stored on the panel, so it moves with it");
  }],

  ["last-hit stage: early click, then a last hit timed from the gold frame", () => {
    const st = new LastHitStage({ rng: mulberry32(1), now: 0, w: 1280, h: 800, durationMs: 20000 });
    const d = st.drones[0];
    let now = d.spawnAt + 100; st.update(now);
    const p = st.pos(d);
    eq(st.pointerDown(p.x, p.y, now), "miss", "bar is not gold yet");
    eq(st.falseStarts, 1);
    eq(st.pointerDown(-500, -500, now), "none", "empty sky is not a mistake");
    now = d.openAt + 40; st.update(now); // first frame with the gold bar
    eq(d.shownAt, now);
    ok(st.hp(d, now - st.start) <= LAST_HIT_DAMAGE, "gold means low enough for your hit");
    eq(st.pointerDown(p.x, p.y, now + 230), "hit");
    eq(st.result().times[0], 230);
    eq(st.cs, 1);
  }],

  ["last-hit stage: a drone left alone is taken by the lane, and the stage ends on time", () => {
    const st = new LastHitStage({ rng: mulberry32(2), now: 0, w: 1280, h: 800, durationMs: 20000 });
    let now = 0;
    while (!st.done && now < 30000) { now += 16; st.update(now); }
    ok(st.done && now >= 20000 && now < 20100, "ends after 20 s");
    eq(st.lost, st.drones.length, "every untouched drone is lost");
    eq(st.result().score, 0);
    ok(st.drones.every((d) => d.closeAt <= 20000), "every window closes before the stage ends");
    ok(st.drones.length >= 12, "enough drones to make a score");
  }],

  ["last-hit stage: health only goes down and windows get shorter", () => {
    const st = new LastHitStage({ rng: mulberry32(3), now: 0, w: 1280, h: 800 });
    for (const d of st.drones) {
      let prev = 100;
      for (const tick of d.ticks) { ok(tick.hp <= prev, "health never goes up"); prev = tick.hp; }
      ok(d.ticks.slice(0, -1).every((t) => t.hp > LAST_HIT_DAMAGE), "not finishable before its window");
    }
    const first = st.drones[0], last = st.drones[st.drones.length - 1];
    ok(last.closeAt - last.openAt < first.closeAt - first.openAt, "late windows are shorter");
    eq(lastHitLabel(200), "LIGHTNING!");
    eq(lastHitLabel(500), "JUST IN TIME");
  }],

  ["last-hit stage: no two bars turn gold at once, so every drone can be taken", () => {
    for (let seed = 1; seed <= 300; seed++) {
      for (const hard of [false, true]) {
        for (const durationMs of [20000, 8000, 6000]) {
          const st = new LastHitStage({ rng: mulberry32(seed), now: 0, w: 1280, h: 800, durationMs, hard });
          const opens = st.drones.map((d) => d.openAt).sort((a, b) => a - b);
          for (let i = 1; i < opens.length; i++) ok(opens[i] - opens[i - 1] >= LAST_HIT_GAP_MS - 1e-6, `seed ${seed}: two drones turn gold ${Math.round(opens[i] - opens[i - 1])} ms apart`);
          ok(st.drones.every((d) => d.closeAt <= durationMs), "every window closes before the stage ends");
          for (const d of st.drones) {
            ok(d.openAt - d.spawnAt >= 1300 && d.openAt - d.spawnAt <= 3700, "turns gold 1.3 to 3.7 s after it appears");
            for (let j = 1; j < d.ticks.length; j++) ok(d.ticks[j].at > d.ticks[j - 1].at, "health drops in order");
          }
        }
      }
    }
  }],

  ["flick stage: enemy hit, ally hit, empty click", () => {
    const st = new FlickStage({ rng: mulberry32(3), now: 0, w: 1280, h: 800, durationMs: 60000 });
    let now = 0;
    let sawEnemy = false, sawAlly = false;
    for (let i = 0; i < 4000 && !(sawEnemy && sawAlly); i++) {
      now += 16; st.update(now);
      const t = st.target;
      if (!t) continue;
      if (t.kind === "enemy" && !sawEnemy) { eq(st.pointerDown(t.x, t.y, now), "hit"); sawEnemy = true; }
      else if (t.kind === "ally" && !sawAlly) { eq(st.pointerDown(t.x, t.y, now), "ally"); sawAlly = true; }
    }
    ok(sawEnemy && sawAlly, "both kinds should appear");
    eq(st.pointerDown(-500, -500, now), "miss");
    eq(st.hits, 1); eq(st.allyHits, 1); eq(st.misses, 1);
    // the hit area reaches the ring around the monster, not only its body
    /** @type {string[]} */
    const edge = [];
    for (let i = 0; i < 4000 && edge.length < 2; i++) {
      now += 16; st.update(now);
      const t = st.target;
      if (t && t.kind === "enemy") edge.push(st.pointerDown(t.x + t.r * (edge.length ? HIT_REACH + 0.1 : HIT_REACH - 0.05), t.y, now));
    }
    eq(edge.join(","), "hit,miss", "a shot on the edge ring counts, a shot past it does not");
  }],

  ["flick stage: targets stay on screen and clear of the HUD", () => {
    const w = 1024, h = 640;
    const st = new FlickStage({ rng: mulberry32(4), now: 0, w, h, durationMs: 30000 });
    for (let now = 0; now < 30000; now += 16) {
      st.update(now);
      const t = st.target;
      if (t) ok(t.x - t.r >= 0 && t.x + t.r <= w && t.y - t.r >= 100 && t.y + t.r <= h, `target out of bounds ${JSON.stringify(t)}`);
    }
  }],

  ["flick stage: targets peek out from behind cover and slide back", () => {
    const st = new FlickStage({ rng: mulberry32(8), now: 0, w: 1280, h: 800, durationMs: 30000 });
    let checked = 0;
    for (let now = 0; now < 30000 && checked < 10; now += 16) {
      st.update(now);
      const t = st.target;
      if (!t || now - t.born > 0) continue;
      const c = st.covers()[t.cover];
      const edge = t.side < 0 ? c.x : c.x + c.w;
      const hidden = st.targetPos(t, t.born);
      ok(t.side < 0 ? hidden.x > edge : hidden.x < edge, "starts behind the cover");
      const out = st.targetPos(t, t.born + 300);
      ok(t.side < 0 ? out.x < edge : out.x > edge, "is out in the open while it holds");
      const back = st.targetPos(t, t.born + t.life);
      ok(Math.abs(back.x - hidden.x) < 1, "slides back in at the end");
      checked++;
    }
    ok(checked >= 10, "saw enough targets");
  }],

  ["track stage: perfect follower scores near max, idle mouse scores low", () => {
    const run = (/** @type {boolean} */ follow) => {
      const st = new TrackStage({ rng: mulberry32(5), now: 0, w: 1280, h: 800, durationMs: 10000 });
      for (let now = 0; !st.done; now += 16) {
        if (follow) { const p = st.pos(now); st.pointerMove(p.x, p.y); }
        st.update(now);
      }
      return st.result().score;
    };
    ok(run(true) > 950, "follower should score > 950");
    ok(run(false) < 100, "idle mouse should score < 100");
  }],

  ["track stage: glider never leaves the screen", () => {
    const w = 1024, h = 640;
    const st = new TrackStage({ rng: mulberry32(6), now: 0, w, h, durationMs: 25000 });
    for (let now = 0; now < 25000; now += 50) {
      const p = st.pos(now);
      ok(p.x > 0 && p.x < w && p.y > 80 && p.y < h, `glider out of bounds at ${now}: ${p.x},${p.y}`);
    }
  }],

  ["session runs all three stages in order and sums the score", () => {
    const s = new Session({ now: 0, w: 1280, h: 800, seed: 11, durations: { lasthit: 6000, flick: 3000, track: 3000 } });
    let now = 0;
    /** @type {string[]} */
    const seen = [];
    while (s.phase !== "finished" && now < 120000) {
      now += 16;
      s.update(now);
      if (s.phase === "play") {
        const name = /** @type {any} */ (s.stage).constructor.title;
        if (seen[seen.length - 1] !== name) seen.push(name);
        const st = s.stage;
        if (st instanceof LastHitStage) for (const d of st.alive(now)) if (d.shownAt !== null && now - d.shownAt >= 250) { const p = st.pos(d); s.pointerDown(p.x, p.y, now); }
      }
    }
    eq(seen.join(","), "LAST HIT,FLICK,TRACK");
    const sum = s.summary();
    eq(sum.total, sum.lasthit.score + sum.flick.score + sum.track.score);
    ok(sum.cs > 0 && sum.reactionMs > 0, "last hits and their timing are in the summary");
    ok(now >= INTRO_MS * 3 + CLEAR_MS * 2, "intros were shown, with a score beat before the second and third");
    eq(new Session({ now: 0, w: 1280, h: 800, seed: 11 }).introMs(), INTRO_MS, "the first intro has no stage to score yet");
  }],
];

// ---------- polish features (A/B/C) ----------
import { gfMul, rsDivisor, rsRemainder, formatBits, versionBits, encodeQR, decodeQR, dataCodewords, alignmentPositions } from "../js/qr.js";
import { playerType, statTopPct, statText, crowdAverage, paceRank, cardUrl, parseCard, PLAYER_TYPES, placeAmong, placeText, MAKER_RUN, makerLine } from "../js/profile.js";
import { applyMovement } from "../js/input.js";
import { fieldScale } from "../js/config.js";
import { Fx, MAX_PARTICLES } from "../js/fx.js";

tests.push(
  ["qr: Reed-Solomon matches the published HELLO WORLD 1-Q example", () => {
    // Data and EC codewords from the widely used thonky.com QR tutorial (version 1, level Q).
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236];
    const ec = rsRemainder(data, rsDivisor(13));
    eq(ec.join(","), "168,72,22,82,217,54,156,0,46,15,180,122,16");
  }],

  ["qr: GF(256) multiply basics", () => {
    eq(gfMul(0, 77), 0);
    eq(gfMul(1, 77), 77);
    eq(gfMul(2, 0x80), 0x1d); // overflow reduces by 0x11D
  }],

  ["qr: format and version words match the standard tables", () => {
    eq(formatBits("L", 0).toString(2).padStart(15, "0"), "111011111000100");
    eq(formatBits("M", 0).toString(2).padStart(15, "0"), "101010000010010");
    eq(formatBits("M", 5).toString(2).padStart(15, "0"), "100000011001110");
    eq(versionBits(7).toString(2).padStart(18, "0"), "000111110010010100");
  }],

  ["qr: capacity and alignment tables", () => {
    eq(dataCodewords(1, "L"), 19);
    eq(dataCodewords(1, "M"), 16);
    eq(dataCodewords(5, "M"), 86);
    eq(dataCodewords(7, "M"), 124);
    eq(alignmentPositions(7).join(","), "6,22,38");
  }],

  ["qr: encode → decode round trip, every mask, L and M, versions 1-10", () => {
    const seen = new Set();
    for (const ecc of /** @type {("L"|"M")[]} */ (["L", "M"])) {
      for (const len of [5, 20, 40, 70, 95, 120, 150, 200]) {
        const text = Array.from({ length: len }, (_, i) => "SKY-limit/0123456789#?=&"[i % 24]).join("");
        let qr;
        try { qr = encodeQR(text, ecc); } catch { continue; } // longer than version 10 holds
        seen.add(qr.version);
        for (let mask = 0; mask < 8; mask++) {
          const one = encodeQR(text, ecc, mask);
          const back = decodeQR(one.modules);
          eq(back.text, text, `v${one.version}-${ecc} mask ${mask}`);
          eq(back.mask, mask);
        }
      }
    }
    ok(seen.has(1) && seen.has(7) && seen.has(10), `versions seen: ${[...seen]}`);
  }],

  ["qr: finder patterns and timing line are in place", () => {
    const { modules, size } = encodeQR("SKY LIMIT", "M");
    const finder = "1111111,1000001,1011101,1011101,1011101,1000001,1111111";
    const read = (/** @type {number} */ x0, /** @type {number} */ y0) => Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => (modules[y0 + y][x0 + x] ? 1 : 0)).join("")).join(",");
    eq(read(0, 0), finder); eq(read(size - 7, 0), finder); eq(read(0, size - 7), finder);
    for (let i = 8; i < size - 8; i++) eq(modules[6][i], i % 2 === 0, `timing at ${i}`);
    eq(modules[size - 8][8], true, "dark module");
  }],

  ["qr: a real card link fits and decodes", () => {
    const url = cardUrl("https://sky-limit.pages.dev/card.html", { initials: "C9X", total: 2676, scores: [812, 904, 960], place: 12, of: 340, statPct: [30, 15, 1], day: "2027-01-05" });
    const qr = encodeQR(url, "M");
    ok(qr.version <= 7, `card QR should stay small, got v${qr.version}`);
    eq(decodeQR(qr.modules).text, url);
  }],

  ["profile: player types", () => {
    eq(playerType([900, 500, 500]).name, PLAYER_TYPES.LIGHTNING.name);
    eq(playerType([500, 900, 500]).name, PLAYER_TYPES.SHARPSHOOTER.name);
    eq(playerType([500, 500, 900]).name, PLAYER_TYPES.SKYHAWK.name);
    eq(playerType([700, 750, 720]).name, PLAYER_TYPES.ALLROUNDER.name);
  }],

  ["profile: per-stat percentiles and crowd average", () => {
    const today = [{ scores: [100, 100, 100] }, { scores: [500, 500, 500] }, { scores: [900, 900, 900] }, {}];
    // 3 runs with scores + you = 4 places
    eq(statTopPct([600, 50, 950], today).join(","), "50,100,0", "nobody higher today: 0, the best");
    eq(statTopPct([900, 900, 900], today).join(","), "0,0,0", "tie with the best counts as the best");
    eq(statText(0), "Best", "first of the day reads as the best, not 'Top 25%'");
    eq(statText(25), "Top 25%");
    eq(statText(50), "Top 50%");
    eq(statText(64), "Beat 36%", "the bottom half sees who they beat");
    eq(statText(100), "Room to climb", "never 'Top 100%'");
    eq(/** @type {number[]} */ (crowdAverage(today)).join(","), "500,500,500");
    eq(crowdAverage([]), null);
    eq(statTopPct([1, 2, 3], []).join(","), "100,100,100");
  }],

  ["profile: pace rank", () => {
    eq(paceRank([], [1000]), null);
    const p = /** @type {{ projected: number, rank: number }} */ (paceRank([800], [3000, 2500, 2000, 1000]));
    eq(p.projected, 2400);
    eq(p.rank, 3);
  }],

  ["result: points to the next rank, the top rank's line at the top", () => {
    eq(nextRankText(2382), "118 more to ORBIT");
    eq(nextRankText(0), "900 more to NIMBUS");
    eq(nextRankText(2999), RANKS[0].blurb);
  }],

  ["profile: card link round trip and rejects junk", () => {
    const d = { initials: "ZEN", total: 2657, scores: [812, 904, 941], place: 3, of: 41, statPct: [70, 85, 99], day: "2027-01-05" };
    const url = cardUrl("https://x.test/card.html", d);
    ok(!url.split("#")[0].includes("ZEN"), "data must stay after # (not sent to the server)");
    const back = parseCard(url.split("#")[1]);
    ok(back !== null, "parse");
    eq(JSON.stringify(back), JSON.stringify({ initials: "ZEN", total: 2657, scores: [812, 904, 941], statPct: [70, 85, 99], place: 3, of: 41, tip: null, moment: null, pro: "", day: "2027-01-05", team: null, touch: false }));
    const withTeam = parseCard(cardUrl("https://x.test/card.html", { ...d, team: { i: 1, name: "STORM" } }).split("#")[1]);
    eq(JSON.stringify(withTeam?.team), JSON.stringify({ i: 1, name: "STORM" }), "the picked side rides in the link");
    eq(parseCard(url.split("#")[1] + "&k=2X")?.team, null, "only team 0 or 1");
    eq(back?.touch, false, "a mouse run carries no touch mark");
    eq(parseCard(cardUrl("https://x.test/card.html", { ...d, touch: true }).split("#")[1])?.touch, true, "a finger run is marked TOUCH on its card");
    eq(parseCard(url.split("#")[1] + "&k=0%3Cb%3E")?.team, null, "no markup in a team name");
    eq(parseCard("#i=AAA&t=99999&s=1-2-3&q=1-2-3&r=1&n=1&d=20270105"), null);
    eq(parseCard("#i=AAA&t=10&s=1-2-3&q=1-2-3&r=5&n=4&d=20270105"), null, "place cannot exceed player count");
    eq(parseCard("#i=AAA&t=10&s=1-2-3&q=-1-2-3&r=1&n=1&d=20270105"), null);
    eq(parseCard("#i=AAA&t=10&s=1-2-3&q=0-2-101&r=1&n=1&d=20270105"), null);
    eq(parseCard("#i=AAA&t=10&s=1-2-3&q=0-2-3&r=1&n=1&d=20270105")?.statPct.join(","), "0,2,3", "0 is the day's best");
    eq(parseCard("#i=a%3Cb%3Ec&t=10&s=1-2-3&q=1-2-3&r=1&n=2&d=20270105")?.initials, "ABC", "markup characters are dropped");
    eq(parseCard(""), null);
  }],

  ["fx: particle pool never grows", () => {
    const fx = new Fx();
    for (let i = 0; i < 200; i++) { fx.burst(10, 10, "#fff", 20); fx.confetti(800, 30, ["#fff"]); fx.text(0, 0, "x", "#fff"); }
    eq(fx.p.length, MAX_PARTICLES);
    ok(fx.liveCount() <= MAX_PARTICLES, "live count within pool");
    for (let i = 0; i < 400; i++) fx.update(16);
    eq(fx.liveCount(), 0, "all particles expire");
  }],

  ["flick: streak counts consecutive hits and resets on a miss", () => {
    const st = new FlickStage({ rng: mulberry32(9), now: 0, w: 1280, h: 800, durationMs: 60000 });
    let now = 0, hits = 0;
    while (hits < 4 && now < 60000) {
      now += 16; st.update(now);
      const t = st.target;
      if (t && t.kind === "enemy") { st.pointerDown(t.x, t.y, now); hits++; }
    }
    eq(st.streak, 4);
    st.pointerDown(-999, -999, now);
    eq(st.streak, 0);
    eq(st.bestStreak, 4);
  }],

  ["leaderboard stores stage scores and exports them", () => {
    const lb = new Leaderboard(new MemoryKV());
    lb.add({ initials: "AAA", total: 1500, rank: "JETSTREAM", scores: [400, 500, 600], reactionMs: 300, accuracy: 0.8, trackRatio: 0.6 });
    eq(/** @type {number[]} */ (lb.all()[0].scores).join(","), "400,500,600");
    ok(lb.toCSV().split("\n")[1].endsWith(",400,500,600"), "csv has stage scores");
  }],

  ["place wording never says 'beat 0%' or 'beat 100%' alone", () => {
    eq(JSON.stringify(placeAmong(2000, [])), JSON.stringify({ place: 1, of: 1 }));
    eq(JSON.stringify(placeAmong(1500, [2000, 1800, 1500, 900])), JSON.stringify({ place: 3, of: 5 }), "ties share the better place");
    eq(placeText(1, 1, "today"), "First player today");
    eq(placeText(4, 4, "today"), "#4 of 4 players today");
    eq(makerLine(MAKER_RUN.total + 1), `You beat the maker's ${MAKER_RUN.total}!`, "a score over the maker's run beats it");
    eq(makerLine(MAKER_RUN.total), `0 short of the maker's ${MAKER_RUN.total}.`, "a tie does not beat it");
    eq(makerLine(2000, { initials: "ABC", total: 2377 }), "377 short of the maker's 2377.");
  }],

  ["window size does not change the difficulty", () => {
    // a friend found a maximized window harder than a small one: targets followed the height, gaps the width
    const sizes = [[1920, 1080], [1920, 945], [1366, 657], [1000, 650], [800, 600]];
    const ratios = sizes.map(([w, h]) => {
      const s = new LastHitStage({ rng: mulberry32(1), now: 0, w, h });
      return Math.hypot(w, h) / s.radius();
    });
    ok(Math.max(...ratios) / Math.min(...ratios) < 1.01, `gap to size stays the same: ${ratios.map((r) => r.toFixed(1))}`);
    const hand = sizes.map(([w, h]) => w / (fieldScale(w, h) / 1.2));
    ok(Math.max(...hand) / Math.min(...hand) < 1.25, `the hand crosses the field with the same movement: ${hand.map((r) => r.toFixed(0))}`);
    eq(fieldScale(1920, 1080).toFixed(2), "1.20", "the booth's full screen keeps its sizes");
    eq(new TrackStage({ rng: mulberry32(1), now: 0, w: 390, h: 844, touch: true }).radius().toFixed(1), "25.2", "a phone keeps a fingertip-sized ship");
    eq(new TrackStage({ rng: mulberry32(1), now: 0, w: 390, h: 844, touch: true }).aimScale(), 1.6, "by finger the lock reaches as far as the reticle is drawn");
    eq(new TrackStage({ rng: mulberry32(1), now: 0, w: 1920, h: 1080 }).aimScale(), 1, "a mouse keeps the tight lock");
  }],

  ["pointer lock movement stays inside the game screen", () => {
    let p = { x: 100, y: 100 };
    p = applyMovement(p, 50, -20, 800, 600);
    eq(`${p.x},${p.y}`, "150,80");
    p = applyMovement(p, 5000, 5000, 800, 600);
    eq(`${p.x},${p.y}`, "799,599", "a big flick toward the second monitor stops at the edge");
    p = applyMovement(p, -9999, NaN, 800, 600);
    eq(`${p.x},${p.y}`, "0,599");
  }],

);

// ---------- today's course, ghost race, coaching, booth health, color vision ----------
import { daySeed, stageSeed } from "../js/course.js";
import { GhostRecorder, GhostStore, ghostPos, ghostHitsBy, matchesTrackDuration, selectReplayGhost, GHOST_KEY, PRO_GHOST_KEY } from "../js/ghost.js";
import { loadEvent, saveEvent, cleanTeamName, proStats, shouldReplaceProGhost, teamStats, teamLeader, teamSplit, proName, EVENT_KEY } from "../js/event.js";
import { coachTip, tipText, parseTip, TIPS } from "../js/coach.js";
import { Health, healthLine } from "../js/health.js";
import { closeOperatorOnTitle, gameKeyboardBlocked } from "../js/operator.js";
import { COLORS } from "../js/draw.js";
import { Bot } from "../js/bot.js";
import { FOLLOW_MAX_DEV, followPoint, followWeight } from "../js/stages/track.js";
import { beatMoment, momentText, encodeMoment, parseMoment } from "../js/moment.js";

/** Machado et al. (2009) full-severity color vision deficiency matrices, linear RGB. */
const CVD = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const toLinear = (/** @type {string} */ hex) => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const simulate = (/** @type {number[]} */ l, /** @type {number[][]} */ m) =>
  m.map((row) => Math.min(1, Math.max(0, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])));
const luminance = (/** @type {number[]} */ l) => 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
const contrast = (/** @type {number[]} */ a, /** @type {number[]} */ b) => {
  const x = luminance(a) + 0.05, y = luminance(b) + 0.05;
  return Math.max(x, y) / Math.min(x, y);
};
const lab = (/** @type {number[]} */ l) => {
  const X = (0.4124 * l[0] + 0.3576 * l[1] + 0.1805 * l[2]) / 0.95047;
  const Y = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  const Z = (0.0193 * l[0] + 0.1192 * l[1] + 0.9505 * l[2]) / 1.08883;
  const f = (/** @type {number} */ t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
};
const deltaE = (/** @type {number[]} */ a, /** @type {number[]} */ b) => {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

/** A full run played by the simulated player, optionally recording the track path. */
function botRun(/** @type {number} */ seed, /** @type {number} */ botSeed, /** @type {number} */ skill,
  /** @type {{ track: number[], who: string } | null} */ follow = null) {
  const s = new Session({ now: 0, w: 1280, h: 800, seed, daily: true, follow });
  const b = new Bot(mulberry32(botSeed), skill);
  const rec = new GhostRecorder();
  for (let t = 0; s.phase !== "finished" && t < 300000; t += 16) {
    b.step(s, t, 16);
    s.update(t);
    if (s.phase === "play" && s.stage instanceof TrackStage) rec.sample(t - s.stage.start, b.x, b.y, 1280, 800);
  }
  return { sum: s.summary(), track: rec.track };
}

tests.push(
  ["course: same day, same seed; stages seeded apart", () => {
    eq(daySeed("2027-01-05"), daySeed("2027-01-05"));
    ok(daySeed("2027-01-05") !== daySeed("2027-01-06"), "next day is a new course");
    ok(stageSeed(5, 0) !== stageSeed(5, 1), "each stage has its own seed");
  }],

  ["course: two different players see the same drones, flick targets and glider path", () => {
    const seed = daySeed("2027-01-05");
    /** @param {boolean} clicky */
    const targets = (clicky) => {
      const s = new Session({ now: 0, w: 1280, h: 800, seed, daily: true, durations: { lasthit: 6000, flick: 20000, track: 2000 } });
      const seen = [];
      let drones = "";
      let t = 0, early = 0;
      for (; s.phase !== "finished" && t < 120000 && seen.length < 8; t += 16) {
        s.update(t);
        const st = s.stage;
        if (st instanceof LastHitStage) {
          if (!drones) drones = st.drones.map((d) => `${d.fx.toFixed(3)},${d.fy.toFixed(3)},${Math.round(d.openAt)}`).join(" ");
          for (const d of st.alive(t)) {
            const p = st.pos(d);
            if (clicky && d.shownAt === null && early < 2) { early++; s.pointerDown(p.x, p.y, t); } // two early clicks
            if (clicky && d.shownAt !== null && t - d.shownAt >= 250) s.pointerDown(p.x, p.y, t);
          }
        }
        if (st instanceof FlickStage && st.target && seen.at(-1) !== st.target) {
          seen.push(st.target);
          if (clicky) s.pointerDown(st.target.x, st.target.y, t); // one player hits everything
        }
      }
      // where each target peeks from (its on-screen spot also depends on when you look mid-slide)
      return drones + " | " + seen.map((x) => `${x.kind}:${x.cover},${x.side},${x.fy.toFixed(3)}`).join(" ");
    };
    eq(targets(true), targets(false), "the nth target is the same whatever the player did before");
    const a = new TrackStage({ rng: mulberry32(stageSeed(seed, 2)), now: 0, w: 1280, h: 800 });
    const b = new TrackStage({ rng: mulberry32(stageSeed(seed, 2)), now: 5000, w: 1280, h: 800 });
    eq(JSON.stringify(a.pos(3000)), JSON.stringify(b.pos(8000)), "glider path depends only on stage time");
  }],

  ["ghost: recorder samples at a fixed rate and playback interpolates", () => {
    const r = new GhostRecorder();
    for (let t = 0; t <= 1000; t += 1) r.sample(t, t, 400, 1000, 800);
    const n = r.track.length / 3;
    ok(n >= 29 && n <= 32, `about 30 samples per second, got ${n}`);
    const p = ghostPos(r.track, 500, 1000, 800);
    ok(p !== null && Math.abs(p.x - 500) <= 2 && Math.abs(p.y - 400) <= 1, `midpoint ${JSON.stringify(p)}`);
    eq(ghostPos(r.track, 5000, 1000, 800), null, "no ghost after its path ends");
    eq(ghostHitsBy([100, 900, 1500], 1000), 2);
    eq(ghostHitsBy([], 1000), 0);
  }],

  ["ghost: store keeps one ghost per day, course and difficulty", () => {
    const kv = new MemoryKV();
    const store = new GhostStore(kv);
    const g = { day: "2027-01-05", seed: 7, hard: false, id: "x", initials: "ACE", total: 2400, lastHits: [2000], flickHits: [500], track: [0, 1, 2] };
    store.save(g);
    eq(store.load("2027-01-05", 7, false)?.initials, "ACE");
    eq(store.load("2027-01-06", 7, false), null, "yesterday's ghost is not raced today");
    eq(store.load("2027-01-05", 7, true), null, "hard mode has its own ghost");
    const pro = new GhostStore(kv, PRO_GHOST_KEY);
    eq(pro.load("2027-01-05", 7, false), null, "the pro's ghost is stored apart");
    pro.save({ ...g, initials: "PRO", pro: true });
    eq(store.load("2027-01-05", 7, false)?.initials, "ACE", "saving the pro keeps the leader");
    eq(pro.load("2027-01-05", 7, false)?.initials, "PRO");
    kv.setItem(GHOST_KEY, "{broken");
    eq(store.load("2027-01-05", 7, false), null, "corrupted storage is ignored");
    kv.setItem(GHOST_KEY, JSON.stringify({ ...g, lastHits: undefined, reaction: [200] }));
    eq(store.load("2027-01-05", 7, false), null, "a ghost from the old reaction stage is not raced");
    store.clear();
    eq(store.load("2027-01-05", 7, false), null);
  }],

  ["ghost: a leader's recorded track run scores the same when replayed on the same course", () => {
    const seed = daySeed("2027-01-05");
    const { sum, track } = botRun(seed, 99, 0.9);
    const st = new TrackStage({ rng: mulberry32(stageSeed(seed, 2)), now: 0, w: 1280, h: 800 });
    let on = 0, total = 0;
    for (let t = 0; t < st.duration; t += 16) {
      const p = ghostPos(track, t, 1280, 800);
      if (!p || t <= st.grace) continue;
      total += 16;
      const gl = st.pos(t);
      if (Math.hypot(p.x - gl.x, p.y - gl.y) <= st.radius() * 1.1) on += 16;
    }
    const replay = on / total;
    ok(Math.abs(replay - sum.trackRatio) < 0.08, `replayed ${replay.toFixed(2)} vs played ${sum.trackRatio.toFixed(2)}`);
  }],

  ["stages record what coaching needs", () => {
    const f = new FlickStage({ rng: mulberry32(4), now: 0, w: 1280, h: 800, durationMs: 60000 });
    let t = 0;
    while (!f.target || t - f.target.born < 200) { t += 16; f.update(t); } // fully out from cover
    const tg = /** @type {any} */ (f.target);
    f.pointerDown(tg.x + tg.r * 2, tg.y, t); // miss to the right
    eq(f.missOffsets.length, 1);
    ok(f.missOffsets[0][0] > 1.9 && Math.abs(f.missOffsets[0][1]) < 0.01, "miss offset is two radii to the right");
    f.pointerDown(tg.x, tg.y, t + 50);
    if (tg.kind === "enemy") eq(f.hitAt[0], Math.round(t + 50));
    const tr = new TrackStage({ rng: mulberry32(4), now: 0, w: 1280, h: 800 });
    for (let k = 0; k < 400; k++) {
      const now = k * 16;
      const a = tr.pos(now), b = tr.pos(now + 16);
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      tr.pointerMove(a.x - ((b.x - a.x) / len) * tr.radius() * 2, a.y - ((b.y - a.y) / len) * tr.radius() * 2); // two radii behind
      tr.update(now);
    }
    ok(tr.behindMs > tr.totalMs * 0.8, `behind ${tr.behindMs} of ${tr.totalMs}`);
    eq(tr.aheadMs, 0);
  }],

  ["coach: picks a specific tip for the weakest stage", () => {
    const base = { lasthit: { falseStarts: 0, times: [220, 230, 240], medianMs: 230, cs: 3, lost: 0 }, flick: { allyHits: 0, missOffsets: [], spawned: 30, hits: 28 },
      track: { totalMs: 20000, behindMs: 0, aheadMs: 0 } };
    eq(coachTip({ ...base, scores: [900, 900, 900] }).code, "clean");
    eq(coachTip({ ...base, scores: [400, 900, 900], lasthit: { falseStarts: 3, times: [250], medianMs: 250, cs: 1, lost: 0 } }).code, "early");
    eq(coachTip({ ...base, scores: [400, 900, 900], lasthit: { falseStarts: 0, times: [250], medianMs: 250, cs: 1, lost: 6 } }).code, "lost");
    eq(coachTip({ ...base, scores: [400, 900, 900], lasthit: { falseStarts: 0, times: [450, 460], medianMs: 455, cs: 2, lost: 0 } }).code, "slow");
    eq(coachTip({ ...base, scores: [900, 400, 900], flick: { ...base.flick, allyHits: 2 } }).code, "ally");
    eq(coachTip({ ...base, scores: [900, 400, 900], flick: { ...base.flick, missOffsets: [[1, 0.1], [0.8, 0], [1.2, -0.2]] } }).code, "right");
    eq(coachTip({ ...base, scores: [900, 400, 900], flick: { ...base.flick, missOffsets: [[0, -1], [0.1, -0.9], [0, -1.3]] } }).code, "high");
    eq(coachTip({ ...base, scores: [900, 900, 300], track: { totalMs: 20000, behindMs: 8000, aheadMs: 1000 } }).code, "trail");
    eq(coachTip({ ...base, scores: [900, 900, 300], track: { totalMs: 20000, behindMs: 1000, aheadMs: 5000 } }).code, "over");
    // weakest stage has nothing specific to say: fall through to the next one
    eq(coachTip({ ...base, scores: [300, 400, 900], flick: { ...base.flick, allyHits: 3 } }).code, "ally");
  }],

  ["coach: every tip has wording, and links carry it safely", () => {
    for (const code of Object.keys(TIPS)) ok(tipText({ code, n: 3 }).length > 20, code);
    eq(tipText(null), "");
    eq(JSON.stringify(parseTip("trail-34")), JSON.stringify({ code: "trail", n: 34 }));
    eq(parseTip("constructor-1"), null, "only known codes");
    eq(parseTip("trail-<b>"), null);
    const url = cardUrl("https://x/card.html", { initials: "ACE", total: 2000, scores: [600, 700, 700], place: 2, of: 9, statPct: [20, 30, 40], day: "2027-01-05", tip: { code: "left", n: 4 } });
    eq(parseCard(url.split("#")[1])?.tip?.code, "left");
    eq(parseCard("#i=AAA&t=10&s=1-2-3&q=1-2-3&r=1&n=1&d=20270105")?.tip, null, "old links without a tip still work");
  }],

  ["booth health: frame rate, slow frames, uptime", () => {
    const h = new Health(0);
    for (let i = 0; i < 600; i++) h.frame(16.7);
    h.frame(120);
    h.runs = 12;
    const s = h.snapshot(3 * 3600000 + 5 * 60000);
    ok(s.fps >= 55 && s.fps <= 61, `fps ${s.fps}`);
    eq(s.worstMs, 120);
    eq(s.slowFrames, 1);
    eq(s.uptimeMin, 185);
    ok(healthLine(s).includes("up 3 h 5 min") && healthLine(s).includes("12 runs"), healthLine(s));
  }],

  ["color vision: targets stay distinct for protanopia, deuteranopia and tritanopia", () => {
    for (const [name, m] of Object.entries(CVD)) {
      const enemy = simulate(toLinear(COLORS.coral), m);
      const ally = simulate(toLinear(COLORS.sky), m);
      const bg = simulate(toLinear(COLORS.ink), m);
      ok(deltaE(enemy, ally) >= 40, `${name}: enemy vs ally ΔE ${deltaE(enemy, ally).toFixed(1)}`);
      ok(contrast(enemy, bg) >= 3, `${name}: enemy vs background ${contrast(enemy, bg).toFixed(2)}:1`);
      ok(contrast(ally, bg) >= 3, `${name}: ally vs background ${contrast(ally, bg).toFixed(2)}:1`);
    }
  }],

  ["reduced motion: no shake, fewer particles", () => {
    const fx = new Fx();
    fx.calm = true;
    fx.shake(12);
    eq(fx.shakeAmp, 0);
    fx.burst(0, 0, "#fff", 30);
    fx.confetti(800, 100, ["#fff"]);
    eq(fx.liveCount(), 10 + 20);
  }],

  ["event: settings survive a reload and team names are cleaned for a public screen", () => {
    const kv = new MemoryKV();
    eq(JSON.stringify(loadEvent(kv)), JSON.stringify({ proArmed: false, teamsOn: false, teams: ["SKY", "STORM"] }));
    saveEvent(kv, { proArmed: true, teamsOn: true, teams: ["C9", "TSM"] });
    eq(loadEvent(kv).teams.join(","), "C9,TSM");
    ok(loadEvent(kv).proArmed && loadEvent(kv).teamsOn, "both modes kept");
    eq(cleanTeamName("<b>Team Liquid!!</b>", "A"), "BTEAM LIQUID");
    eq(cleanTeamName("   ", "SKY"), "SKY");
    kv.setItem(EVENT_KEY, "{broken");
    eq(loadEvent(kv).teamsOn, false, "corrupted settings fall back to off");
  }],

  ["event: pro stats count only fans, and team averages leave out the pro and the undecided", () => {
    const e = (/** @type {number} */ total, /** @type {any} */ extra = {}) => ({ id: String(total), initials: "AAA", total, ts: total, ...extra });
    eq(proStats([e(1000), e(1200)]), null, "no pro yet");
    const today = [e(2000, { pro: true }), e(1500, { team: 0 }), e(2100, { team: 0 }), e(2500, { team: 1 }), e(900)];
    const ps = /** @type {any} */ (proStats(today));
    eq(ps.pro.total, 2000);
    eq(ps.fans, 4);
    eq(ps.beaten, 2);
    const ts = teamStats(today);
    eq(JSON.stringify(ts), JSON.stringify([{ count: 2, avg: 1800, best: 2100 }, { count: 1, avg: 2500, best: 2500 }]));
    eq(teamLeader(ts), null, "no leader until 3 a side");
    eq(teamLeader([{ count: 3, avg: 1800 }, { count: 4, avg: 1700 }]), 0);
  }],

  ["leaderboard keeps the pro flag and team pick", () => {
    const lb = new Leaderboard(new MemoryKV());
    lb.add({ initials: "PRO", total: 2600, rank: "ORBIT", reactionMs: 200, accuracy: 0.9, trackRatio: 0.8, pro: true });
    lb.add({ initials: "FAN", total: 1800, rank: "NIMBUS", reactionMs: 300, accuracy: 0.7, trackRatio: 0.5, team: 1 });
    eq(lb.today()[0].pro, true);
    eq(lb.today()[1].team, 1);
  }],

  ["event: the tug-of-war bar shows small gaps, and the pro is never named twice", () => {
    eq(teamSplit([{ count: 0, avg: 0 }, { count: 3, avg: 2000 }]), 50, "even until both sides have played");
    eq(teamSplit([{ count: 3, avg: 2490 }, { count: 3, avg: 2465 }]), 53, "a 25-point lead still moves the bar");
    eq(teamSplit([{ count: 3, avg: 1000 }, { count: 3, avg: 2900 }]), 10, "never fully off the bar");
    eq(proName("PRO"), "PRO");
    eq(proName("ACE"), "PRO ACE");
  }],

  ["hard mode: smaller drones and shorter windows, and a full hard run still finishes in under 3 minutes", () => {
    const normal = new LastHitStage({ rng: mulberry32(9), now: 0, w: 1280, h: 800 });
    const hard = new LastHitStage({ rng: mulberry32(9), now: 0, w: 1280, h: 800, hard: true });
    ok(hard.radius() < normal.radius(), "smaller drones");
    const win = (/** @type {LastHitStage} */ st) => st.drones.reduce((a, d) => a + d.closeAt - d.openAt, 0) / st.drones.length;
    ok(win(hard) < win(normal), "shorter gold windows");
    const s = new Session({ now: 0, w: 1280, h: 800, seed: 5, hard: true });
    const b = new Bot(mulberry32(3), 0.6);
    let t = 0;
    for (; s.phase !== "finished" && t < 300000; t += 16) { b.step(s, t, 16); s.update(t); }
    eq(s.phase, "finished");
    ok(t < 180000, `run took ${t} ms`);
    const sum = s.summary();
    ok(sum.total > 0 && sum.total <= 3000 && sum.cs > 0, `hard total ${sum.total}, ${sum.cs} CS`);
  }],
);

tests.push(
  ["leaderboard: today's rankings isolate hard and daily settings, with legacy defaults", () => {
    const t = new Date(2027, 0, 5, 12).getTime();
    const day = dayOf(t);
    const entries = [
      { id: "legacy", total: 1000 },
      { id: "normal-daily", total: 900, hard: false, daily: true },
      { id: "hard-daily", total: 800, hard: true, daily: true },
      { id: "normal-random", total: 700, hard: false, daily: false },
      { id: "hard-random", total: 600, hard: true, daily: false },
    ].map((e) => ({ initials: e.id, reactionMs: 0, accuracy: 0, trackRatio: 0, rank: "NIMBUS", ts: t, day, ...e }));
    const kv = new MemoryKV();
    kv.setItem(STORAGE_KEY, JSON.stringify(entries));
    const lb = new Leaderboard(kv, () => t);
    const todayFor = (/** @type {boolean} */ hard, /** @type {boolean} */ daily) =>
      /** @type {any} */ (lb).today({ hard, daily }).map((/** @type {any} */ e) => e.id).join(",");
    eq(todayFor(false, true), "legacy,normal-daily");
    eq(todayFor(true, true), "hard-daily");
    eq(todayFor(false, false), "normal-random");
    eq(todayFor(true, false), "hard-random");
    const added = lb.add({ initials: "NEW", total: 500, rank: "NIMBUS", reactionMs: 0, accuracy: 0, trackRatio: 0, hard: true, daily: false });
    eq(`${added.hard},${added.daily}`, "true,false", "new entries persist both settings");
  }],

  ["storage: failed score, ghost and event writes stay readable in memory and flag booth health", () => {
    const unavailable = {
      getItem() { throw new Error("unavailable"); },
      setItem() { throw new Error("full"); },
      removeItem() { throw new Error("unavailable"); },
    };
    const storage = new SafeStorage(unavailable);
    const lb = new Leaderboard(storage, () => new Date(2027, 0, 5, 12).getTime());
    const entry = lb.add({ initials: "ACE", total: 1200, rank: "NIMBUS", reactionMs: 250, accuracy: 0.8, trackRatio: 0.5, hard: false, daily: true });
    eq(lb.all()[0].id, entry.id, "failed score remains in memory");
    const ghost = { day: entry.day, seed: 7, hard: false, id: entry.id, initials: "ACE", total: 1200, lastHits: [200], flickHits: [300], track: [0, 1, 2] };
    const ghosts = new GhostStore(storage);
    ghosts.save(ghost);
    eq(ghosts.load(entry.day, 7, false)?.id, entry.id, "failed ghost write remains readable");
    const proGhosts = new GhostStore(storage, PRO_GHOST_KEY);
    proGhosts.save({ ...ghost, id: "pro", initials: "PRO", pro: true });
    eq(proGhosts.load(entry.day, 7, false)?.id, "pro", "failed pro ghost write remains readable");
    saveEvent(storage, { proArmed: true, teamsOn: true, teams: ["C9", "TSM"] });
    ok(loadEvent(storage).proArmed && loadEvent(storage).teamsOn, "failed event settings write remains readable");
    ok(storage.failed, "storage failure is visible");
    const line = healthLine(new Health(0).snapshot(0), storage.failed);
    ok(line.startsWith("Storage full: tell staff"), line);
  }],

  ["operator: dialog blocks game shortcuts and closes when returning to title", () => {
    let closed = false;
    const dialog = { open: true, close() { this.open = false; closed = true; } };
    ok(gameKeyboardBlocked(dialog.open), "Enter and other game keys are ignored while the dialog is open");
    ok(!gameKeyboardBlocked(false), "game keys resume after closing the dialog");
    closeOperatorOnTitle(dialog, "play");
    ok(dialog.open, "leaving other screens does not dismiss the menu");
    closeOperatorOnTitle(dialog, "title");
    ok(closed && !dialog.open, "title reset closes an open dialog");
  }],

  ["pro ghost: only a strictly higher run replaces today's best pro recording", () => {
    const best = { id: "best", initials: "PRO", total: 2400, ts: 1, pro: true };
    const lower = { id: "lower", initials: "PRO", total: 2300, ts: 2, pro: true };
    eq(proStats([best, lower])?.pro.id, "best", "stats keep the higher pro run");
    ok(!shouldReplaceProGhost(lower.total, best.total), "a lower score keeps the matching ghost");
    ok(!shouldReplaceProGhost(best.total, best.total), "a tie keeps the earlier ghost");
    ok(shouldReplaceProGhost(2500, best.total), "a new best replaces the old ghost");
    ok(shouldReplaceProGhost(1000, null), "the first pro ghost is saved");
  }],

  ["highlight replay: select today's leader or the pro and reject stale or incompatible ghosts", () => {
    const day = "2027-01-05";
    const seed = daySeed(day);
    const leader = { id: "leader", total: 2600, day, hard: false, daily: true };
    const pro = { id: "pro", total: 2400, day, hard: false, daily: true, pro: true };
    const recording = (/** @type {string} */ id, /** @type {number} */ total, /** @type {boolean} */ isPro = false) => ({
      day, seed, hard: false, id, initials: id.toUpperCase(), total, lastHits: [], flickHits: [],
      track: [0, 100, 500, 33, 900, 500], ...(isPro ? { pro: true } : {}),
    });
    const leaderGhost = recording("leader", leader.total);
    const proGhost = recording("pro", pro.total, true);
    const base = { leader, pro, proDay: false, leaderGhost, proGhost, day, seed, hard: false, daily: true };
    eq(selectReplayGhost(base)?.id, "leader", "ordinary days replay the top run");
    eq(selectReplayGhost({ ...base, proDay: true })?.id, "pro", "Beat the Pro days prefer the pro recording");
    eq(selectReplayGhost({ ...base, proDay: true, proGhost: null }), null, "never fall back to the regular leader on a pro day");
    eq(selectReplayGhost({ ...base, leaderGhost: recording("old", 2500) }), null, "reject an obsolete ghost even if its score is higher");
    eq(selectReplayGhost({ ...base, leaderGhost: { ...leaderGhost, seed: seed + 1 } }), null, "reject a ghost from another course");
    eq(selectReplayGhost({ ...base, leaderGhost: { ...leaderGhost, track: [0, 100, 500, 33, NaN, 500] } }), null, "reject malformed path samples");
    eq(selectReplayGhost({ ...base, hard: true }), null, "reject the wrong difficulty");
    eq(selectReplayGhost({ ...base, daily: false }), null, "random courses have no replayable daily ghost");
    eq(selectReplayGhost({ ...base, leader: { ...leader, hard: undefined, daily: undefined } })?.id, "leader", "legacy entries default to normal daily settings");
  }],

  ["pro's line: the glider replays the pro's hand, held near the day's path", () => {
    const seed = daySeed("2027-01-05");
    const { track } = botRun(seed, 7, 0.8);
    // A pro who wobbles: push every sample off the day's path so the cap has work to do.
    const wobbly = track.map((v, i) => (i % 3 === 1 ? Math.min(1000, Math.max(0, v + (i % 6 === 1 ? 60 : -60))) : v));
    const st = new TrackStage({ rng: mulberry32(stageSeed(seed, 2)), now: 0, w: 1280, h: 800, follow: { track: wobbly, who: "PRO X" } });
    const cap = st.radius() * FOLLOW_MAX_DEV + 1e-6;
    let moved = 0;
    for (let t = 0; t < st.duration; t += 50) {
      const p = st.pos(t), base = st.basePos(t);
      const d = Math.hypot(p.x - base.x, p.y - base.y);
      ok(d <= cap, `pro's line strayed ${d.toFixed(1)} px from the day's path at ${t} ms`);
      if (d > st.radius() * 0.5) moved++;
    }
    ok(moved > 50, "the glider really follows the pro, not the day's path");
    eq(JSON.stringify(st.pos(0)), JSON.stringify(st.basePos(0)), "starts on the day's path while the pro was finding it");
    eq(followWeight(0), 0);
    eq(followWeight(5000), 1);
    eq(JSON.stringify(followPoint({ x: 0, y: 0 }, { x: 30, y: 40 }, 50, 1)), JSON.stringify({ x: 30, y: 40 }), "full pull within the allowed deviation");
    eq(JSON.stringify(followPoint({ x: 1, y: 2 }, null, 10, 1)), JSON.stringify({ x: 1, y: 2 }), "past the recording, back to the day's path");
    eq(new TrackStage({ rng: mulberry32(1), now: 0, w: 1280, h: 800, follow: { track: [0, 1, 1], who: "P" } }).follow, null, "too short to follow");
    const plain = new Session({ now: 0, w: 1280, h: 800, seed });
    eq(plain.follow, null, "no pro, no pro's line");
  }],

  ["pro's line fades beyond the path and only counts a hand streak when it stays on the hand", () => {
    const base = { x: 100, y: 100 };
    eq(JSON.stringify(followPoint(base, { x: 110, y: 100 }, 10, 1)), JSON.stringify({ x: 110, y: 100 }), "full pull at FOLLOW_MAX_DEV");
    eq(JSON.stringify(followPoint(base, { x: 115, y: 100 }, 10, 1)), JSON.stringify({ x: 105, y: 100 }), "half pull halfway through the fade");
    eq(JSON.stringify(followPoint(base, { x: 120, y: 100 }, 10, 1)), JSON.stringify(base), "no pull at twice FOLLOW_MAX_DEV");

    const seed = daySeed("2027-01-05");
    const far = new TrackStage({ rng: mulberry32(stageSeed(seed, 2)), now: 0, w: 1280, h: 800, durationMs: 6000,
      follow: { track: [0, 1000, 0, 6000, 1000, 0], who: "PRO X" } });
    for (let now = 0; now < far.duration; now += 50) {
      const p = far.pos(now);
      far.pointerMove(p.x, p.y);
      far.update(now);
      if (now > far.grace) ok(far.locked, "the fan can stay on the glider");
      ok(!far.onHand, "the far-away recorded hand is not labelled as the glider's position");
    }
    eq(far.result().bestStreakMs, 0, "staying on a glider away from the pro's hand is no hand streak");

    const path = new TrackStage({ rng: mulberry32(stageSeed(seed, 2)), now: 0, w: 1280, h: 800, durationMs: 6000 });
    const track = [];
    for (let ms = 0; ms <= 6000; ms += 100) {
      const p = path.basePos(ms);
      track.push(ms, Math.round(p.x / 1280 * 1000), Math.round(p.y / 800 * 1000));
    }
    const near = new TrackStage({ rng: mulberry32(stageSeed(seed, 2)), now: 0, w: 1280, h: 800, durationMs: 6000,
      follow: { track, who: "PRO X" } });
    for (let now = 0; now < 2000; now += 50) {
      const p = near.pos(now);
      near.pointerMove(p.x, p.y);
      near.update(now);
    }
    ok(near.onHand, "the glider is labelled when it follows the recorded hand");
    ok(near.result().bestStreakMs > 0, "a real lock on the pro's hand can count toward the moment");
  }],

  ["ghosts race only when their Track duration matches, with legacy ghosts defaulting to 25 seconds", () => {
    const legacy = { day: "2027-01-05", seed: 1, hard: false, id: "old", initials: "OLD", total: 1, lastHits: [], flickHits: [], track: [] };
    eq(matchesTrackDuration(legacy, 25000), true, "missing duration means 25 seconds");
    eq(matchesTrackDuration(legacy, 6000), false, "legacy ghosts do not race quick Tracks");
    eq(matchesTrackDuration({ ...legacy, trackDurationMs: 6000 }, 6000), true, "equal explicit duration is compatible");
    eq(matchesTrackDuration({ ...legacy, trackDurationMs: 25000 }, 6000), false, "a full-length ghost does not race a short Track");
    eq(matchesTrackDuration(/** @type {any} */ ({ ...legacy, trackDurationMs: null }), 25000), false, "null is not a missing legacy duration");
    eq(matchesTrackDuration(null, 25000), false, "a missing ghost is never compatible");
  }],

  ["pro's line: shadowing the pro is as hard as the day's path, so the leaderboard stays fair", () => {
    const seed = daySeed("2027-01-06");
    const pro = botRun(seed, 7, 0.9);
    let base = 0, follow = 0;
    for (let k = 0; k < 8; k++) {
      const skill = 0.55 + k * 0.05;
      base += botRun(seed, 200 + k, skill).sum.trackRatio;
      follow += botRun(seed, 200 + k, skill, { track: pro.track, who: "PRO X" }).sum.trackRatio;
    }
    ok(Math.abs(base - follow) / 8 < 0.03, `day's path ${(base / 8).toFixed(3)} vs pro's line ${(follow / 8).toFixed(3)}`);
  }],

  ["track stage records the longest unbroken lock", () => {
    const st = new TrackStage({ rng: mulberry32(5), now: 0, w: 1280, h: 800, durationMs: 6000 });
    for (let now = 0; !st.done; now += 16) {
      const p = st.pos(now);
      if (now < 3000 || now > 3500) st.pointerMove(p.x, p.y); else st.pointerMove(-500, -500);
      st.update(now);
    }
    const r = st.result();
    ok(r.bestStreakMs > 2000 && r.bestStreakMs < 2600, `best streak ${r.bestStreakMs}`);
  }],

  ["beat moment: a stage won first, then a lead in hits, then a lock on the pro's hand", () => {
    const pro = { scores: [800, 700, 900], lastHits: [1000, 2000, 3000, 4000], flickHits: [1000, 2000] };
    const fan = { scores: [600, 720, 500], lastHits: [900, 1500, 2500], flickHits: [500], streakMs: 4200 };
    eq(JSON.stringify(beatMoment(fan, pro)), JSON.stringify({ code: "stage", a: 1, b: 720, c: 700 }), "won Flick");
    eq(momentText(beatMoment(fan, pro), "PRO X"), "You beat PRO X at Flick: 720 to 700.");
    const lost = { ...fan, scores: [600, 600, 500] };
    const lead = beatMoment({ ...lost, lastHits: [500, 600, 700] }, pro);
    eq(JSON.stringify(lead), JSON.stringify({ code: "lead", a: 0, b: 3, c: 1 }), "3 CS ahead at 0.7 s");
    eq(momentText(lead, "PRO X"), "1 s into Last Hit you were 3 CS ahead of PRO X.");
    eq(beatMoment({ ...lost, lastHits: [5000], flickHits: [] }, pro)?.code, "streak", "a long lock beats a one-hit lead");
    eq(momentText(beatMoment({ ...lost, lastHits: [], flickHits: [] }, pro), "PRO X"), "You stayed on PRO X's hand for 4.2 s straight.");
    eq(beatMoment({ ...lost, lastHits: [], flickHits: [], streakMs: 900 }, pro), null, "nothing to brag about");
    eq(beatMoment({ ...lost, lastHits: [500], flickHits: [], streakMs: 900 }, pro)?.code, "lead", "a one-hit lead when that is all there is");
  }],

  ["beat moment travels with the phone card and junk is rejected", () => {
    const m = /** @type {import("../js/moment.js").Moment} */ ({ code: "lead", a: 1, b: 2, c: 14 });
    const url = cardUrl("https://example.test/card.html", {
      initials: "ABC", total: 1800, scores: [600, 600, 600], place: 3, of: 10, statPct: [20, 30, 40], day: "2027-01-05",
      tip: null, moment: m, pro: "ZED",
    });
    const d = parseCard(url.split("#")[1]);
    eq(JSON.stringify(d?.moment), JSON.stringify(m));
    eq(d?.pro, "ZED");
    eq(parseMoment(encodeMoment(m))?.c, 14);
    eq(momentText(m, "PRO ZED"), "14 s into Flick you were 2 hits ahead of PRO ZED.");
    eq(momentText({ code: "stage", a: 2, b: 800, c: 700 }, "PRO ZED"), "You beat PRO ZED at Track: 800 to 700.",
      "the card says which stage was won, so a fan who lost overall doesn't read as the winner");
    for (const bad of ["", "lead-1-2", "lead-5-2-14", "stage-1-2000-5", "streak-0-0-0", "boom-1-1-1", "lead-1-x-3"]) eq(parseMoment(bad), null, bad);
    const plain = parseCard(cardUrl("https://example.test/card.html", {
      initials: "ABC", total: 1800, scores: [600, 600, 600], place: 3, of: 10, statPct: [20, 30, 40], day: "2027-01-05" }).split("#")[1]);
    eq(plain?.moment, null, "cards without a pro have no moment");
  }],

  ["leaderboard cap drops the oldest runs but keeps the all-time best", () => {
    const lb = new Leaderboard(new MemoryKV(), () => 0);
    const e = (/** @type {number} */ i, /** @type {number} */ total) => ({ id: `e${i}`, initials: "AAA", total, reactionMs: 0, accuracy: 0, trackRatio: 0, rank: "", ts: i, day: "2027-01-05" });
    const list = [e(0, 2990), e(1, 2980)];
    for (let i = 2; i < MAX_ENTRIES + 50; i++) list.push(e(i, 1000 + (i % 500)));
    lb.save(list);
    const kept = lb.all();
    eq(kept.length, MAX_ENTRIES);
    eq(lb.topAll(2).map((x) => x.id).join(","), "e0,e1", "the oldest runs are the all-time best and stay");
    eq(kept[kept.length - 1].id, `e${MAX_ENTRIES + 49}`, "the newest run is kept");
    ok(!kept.some((x) => x.id === "e2"), "an ordinary old run is dropped");
    ok(KEEP_BEST >= 5, "keeps at least the all-time top 5 the board shows");
    const small = new Leaderboard(new MemoryKV(), () => 0);
    small.save([e(1, 5), e(2, 6)]);
    eq(small.all().map((x) => x.id).join(","), "e1,e2", "under the cap nothing changes");
  }],
);
