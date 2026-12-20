# How SKY LIMIT was built with AI and JetBrains tools

SKY LIMIT is an aim test for esports booths that takes under 90 seconds. I built it alone, directing two AI coding agents: Claude Code (Anthropic) wrote the first version, and JetBrains Junie reviewed it, fixed four problems and added a feature. Later, Junie reviewed the features Claude Code added after that and fixed what it found. WebStorm checked the code of both.

This page shows what each one did, including the prompts, what Junie found, and what had to be corrected afterward.

## Who did what

| | Role |
|---|---|
| **Me** | Set the direction, sent Junie its prompts in Air, and decide what gets published |
| **Claude Code** | Wrote the first version, the tests and the docs. Drafted the Junie prompts, then reviewed, corrected, tested and committed Junie's changes. It also did part of the WebStorm setup on my PC and approved two of Junie's read-only commands |
| **Junie**, in JetBrains Air inside WebStorm 2026.3.1 | Reviewed the whole game, fixed four problems and built the highlight replay. In round 4 it reviewed Claude Code's newer features and fixed five problems in them. In round 5 it built the sample event day for judges. It ran on GPT-6.1 Terra |
| **WebStorm inspections** | Checked the code before each round was committed, with the profile in [`.idea/inspectionProfiles`](.idea/inspectionProfiles/Project_Default.xml) |

## WebStorm: from 157 problems to 0

The game is plain JavaScript with JSDoc types, `// @ts-check` and strict settings in `jsconfig.json`, so WebStorm can type-check it without a build step. [`tools/inspect.sh`](tools/inspect.sh) runs the same inspections from a terminal.

The first run reported 157 problems. Fixing them took it to 0, and the count has to be back at 0 before a round is committed. A few inspections are turned off or limited in the profile, each with the reason written next to it.

## Round 1: Junie reviews the game

The first prompt asked for a review and no code changes:

```text
You are reviewing SKY LIMIT, a browser mini game for esports event booths (plain ES modules, no build step, JSDoc with // @ts-check). Read README.md first, then js/.
List the 5 most important problems you find, ranked: bugs, things that could break during a full day at a booth (memory, timers, storage, two monitors), and accessibility. For each, give the file and line, what goes wrong, and a one-line fix. Do not change any code yet.
```

Junie split the work between two subagents, `storage-reviewer` and `kiosk-reviewer`. They came back with 16 findings, and Junie ranked its top five from those and its own reading. The whole review took about five minutes.

At that point the game had 52 passing tests, 1,000 simulated runs without a failure and 0 inspection problems. Junie still found real bugs, because none of those checks filled up the browser's storage or opened the operator menu in the middle of a run.

Claude Code then checked the main findings against the code:

| Junie's finding | Checked in the code | Decision |
|---|---|---|
| If browser storage is full, saving a score throws an error before the next frame is scheduled, and the booth freezes on the result screen | Confirmed | Fix |
| The operator menu stays open after an idle run resets, and pressing Enter in it can save a player's result | Confirmed | Fix |
| A second, lower pro run replaces the pro's ghost, so fans race one run and are judged against another | Confirmed | Fix |
| Hard mode and random-course runs share a leaderboard with normal runs | Confirmed | Fix |
| Play continues if the browser refuses to lock the mouse | True, and intended: the game should stay playable without the lock | Keep |
| The game can't be played without a mouse or sight | True. Keyboard and non-visual play would need a different game | Out of scope |

The ghost bug came from a subagent report and wasn't in Junie's final five. Reading the full session was worth it.

## Round 2: Junie fixes four problems

The second prompt listed those four fixes, said what to leave alone, and asked for a unit test for each. Junie changed nine files and added four tests. Commit: [`8e94288`](https://github.com/hanoul823/sky-limit/commit/8e94288).

<details>
<summary>The full second prompt</summary>

```text
Thanks. Please fix these four, and only these:
1. Storage failures: make every localStorage write (leaderboard save, ghost and pro ghost save, event settings) fail safely. A failed save must never stop the frame loop. Keep the run in memory and show "Storage full: tell staff" in the operator menu health line.
2. Operator dialog: while it is open, ignore the game's keyboard shortcuts (Enter must not save a result). When a run is aborted or the booth resets to the title, close the dialog if it is open.
3. Pro ghost: only replace the stored pro ghost when the new pro run scores higher than today's best pro run, so the ghost always matches the score proStats shows.
4. Mixed settings: store hard and daily (true/false) with each leaderboard entry, and rank today's board only against entries with the same settings as the current run. Old entries without these fields count as normal difficulty and daily course.
Leave pointer lock and accessibility as they are for now.
Keep the code style: JSDoc types, // @ts-check, no new dependencies, no build step. Add a unit test in tests/unit.js for each fix, run node tools/ci-test.mjs 200, and tell me which files you changed and the test counts. Do not commit.
```

</details>

- **Storage.** When a write fails, a new `SafeStorage` class keeps the data in memory. The game carries on, and the operator menu shows "Storage full: tell staff".
- **Operator menu.** Game keys are ignored while it is open, and it closes when the booth returns to the title.
- **Pro ghost.** Only a higher pro run replaces it.
- **Leaderboard.** Each score records its difficulty and course, and today's ranking compares runs with the same settings.

Junie couldn't run the tests because Node.js wasn't on this PC's PATH, and its report said so. Claude Code ran them with another runtime, reviewed the patch and found two things to correct:

- **A side effect of the menu fix.** Keys pressed in the open menu no longer counted as activity. A staff member typing a team name could have had the run time out and the menu close on them. The idle timer now stays fresh while the menu is open.
- **Eight new WebStorm problems.** Six were JSDoc blocks with two parameters on one line, which WebStorm reads as one. Splitting them cleared all eight.

## Round 3: Junie builds the highlight replay

The third prompt asked for a new feature:

```text
Add a highlight replay to the second-screen leaderboard (board.html). When nobody is playing for 20 seconds, show today's #1 run replayed: draw the glider path from the Track stage and the leader's crosshair ring following it, using the ghost data that js/ghost.js already stores (GhostStore, the "skylimit.ghost.v2" and "skylimit.proghost.v1" keys). On a Beat the Pro day, replay the pro's run instead. Stop the replay the moment a new live run starts. Reuse the drawing code in js/draw.js and js/arena.js where you can, respect reduced motion (the ?motion=low setting and prefers-reduced-motion, as js/main.js does with settings.calm), and add unit tests for the part that picks which run to replay.
```

![The second screen replaying the pro's Track run next to the top 10](docs/screenshots/replay.png)

*The finished replay on a Beat the Pro day, after the corrections below. The names and scores come from the game's simulated player.*

Junie finished in about 14 minutes. The replay rebuilds the glider's path from the day's course seed, so the recording only has to hold the crosshair. It also refuses to play a ghost whose score, day, course or difficulty doesn't match the leaderboard, which the prompt hadn't asked for. Commit: [`6e4692a`](https://github.com/hanoul823/sky-limit/commit/6e4692a).

Two things were corrected after that:

- **An empty screen before the pro plays.** On a Beat the Pro day, nothing was replayed until the pro had played. The screen now shows today's leader until then.
- **The replay hid half the leaderboard.** Junie placed it above the top 10. The first browser check had a single score on the board and missed the problem. Taking the screenshot for this page with ten scores showed the lower rows pushed off the bottom at 1366×768, 1600×900 and 1920×1080. The replay now sits beside the top 10, zooms in on the glider's path, and uses the game's own sky as its background. All ten rows stay visible at those three sizes. Commit: [`01446ba`](https://github.com/hanoul823/sky-limit/commit/01446ba).

## After Junie: the pro's line

A review of the game as a judge would see it found it well-built for a booth but close to the aim trainers the brief lists as examples. Claude Code then made Beat the Pro days play differently: in the track stage the glider replays the pro's own recorded mouse path, so fans follow the pro's hand. The result screen and phone card also show the one moment each fan beat the pro. To keep the leaderboard fair, the pro's path stays within 1.2 glider widths of the day's path. A unit test plays both paths with the simulated player and fails if their scores drift more than 3% apart.

The same pass found a problem left over from round 2. Junie had moved the operator menu rules into a new file, `js/operator.js`, but the offline cache list in `sw.js` didn't include it, so a booth PC without Wi-Fi could have failed to load the game. The file is now listed, and `tools/ci-test.mjs` fails if any game module is missing from that list.

## Round 4: Junie reviews Claude Code's new features

The pro's line, the beat-the-pro moment and the live chase on the second screen were written by Claude Code alone, so they went back to Junie the same way as round 1: a review first, with no code changed, then a second prompt with only the fixes that held up.

<details>
<summary>The review prompt</summary>

```text
You are reviewing two new commits in SKY LIMIT, a browser aim test for esports event booths (plain ES modules, no build step, JSDoc with // @ts-check). Another AI agent, Claude Code, wrote them; I want an independent review before the submission. Read README.md (the "Event modes" part) first, then run: git diff 6b72c0c..cc56cec -- js board.html card.html
[... a short description of each feature ...]
Check these questions in particular:
1. Fairness: can the pro's line be much harder or easier than the normal path for some pro runs (short, jittery, or idle pro runs, or a pro run from a different screen size)?
2. Is the moment ever wrong or misleading: credited when the fan did not really beat the pro at that point, or picked in the wrong priority?
3. Booth day: can the live chase flood or stall the second screen, leak memory, or leave the panel stuck on screen if the game window closes mid-run?
4. Anything that breaks the existing modes (normal day, team battle, calm/reduced motion, hard mode, two game windows).
List up to 6 real problems, ranked. [...] Do not change any code yet.
```

</details>

Junie split the work across three subagents. The live-chase one finished. The other two stopped making progress on a `git show` call and sat for 45 minutes until I stopped them. A follow-up prompt asked Junie to read the files directly without subagents, and it then returned a ranked list of six problems.

The top three were in the pro's line, and they were real:

- **The line followed the pro even when the pro had lost the glider.** The pull toward the pro's hand was capped at 1.2 glider widths, so where the pro's crosshair was far off, fans chased a point that was neither the pro's hand nor the day's path.
- **A 6-second test run could become the pro's line.** A pro run saved from the short `?quick=1` mode was followed in full-length runs, and the "PRO'S HAND" label stayed on after the recording ended.
- **"You stayed on the pro's hand for 4 s" could be untrue.** The streak counted time on the glider, not on the hand.

Claude Code checked each finding against the code and kept five, plus Junie's note that a closed game window left "NOW PLAYING" up for 20 seconds. The one left as it is: the chase needs `BroadcastChannel`, which every browser a booth would use has.

<details>
<summary>The fix prompt</summary>

```text
Thanks. I checked each finding against the code. Please fix these, and only these:
1. Pro's line (findings 1 and 3): in js/stages/track.js, follow the pro's hand only while it was near the day's path. Up to FOLLOW_MAX_DEV radii away keep the current behaviour; beyond that, fade the pull back to the day's path, reaching zero at twice FOLLOW_MAX_DEV. Show the "<WHO>'S HAND" label only while the glider is actually on the pro's hand. Count the streak used by beatMoment (bestStreakMs) only while the glider is on the pro's hand, so "You stayed on PRO X's hand" is always true.
2. Short recordings (finding 2): in js/main.js pickRival, race or follow a ghost (pro or leader) only if its trackDurationMs (missing means 25000) equals the current session's Track duration.
3. Two game windows (finding 4): give each game window a random id and send it with live, chase and live-end messages. board.html follows one window at a time: it ignores chase frames and live-end from other windows while the current one is still sending, and takes over after 700 ms of silence. Also post live-end on pagehide so a closed game window clears NOW PLAYING at once.
4. Reduced motion (finding 5): in board.html the board's own preference (?motion=low or prefers-reduced-motion) always wins; a message from the game can turn calm on but never off. In calm mode draw the chase as a still frame at most once a second, without the trail.
Leave the BroadcastChannel fallback (finding 6) as it is; add one sentence to README.md saying the live chase needs BroadcastChannel, which every supported browser has.
Keep the code style: JSDoc types, // @ts-check, no new dependencies, no build step. Add a unit test in tests/unit.js for 1 and 2, run node tools/ci-test.mjs 200, and tell me which files you changed and the test counts. Do not commit.
```

</details>

Junie changed six files and added two tests. Node.js still wasn't on its PATH, so it couldn't run them and said so. Claude Code reviewed the patch and ran the checks: 65 of 65 tests pass, 1,000 simulated runs fail 0 times, and WebStorm reports 0 problems. A browser check fed the second screen from two fake game windows at once. It followed only the first, ignored the other's live-end, and switched to the second 700 ms after the first went quiet. With `?motion=low` the chase redrew about once a second. This round needed no corrections to Junie's code.

## Round 5: Junie builds a sample event day for judges

Judges usually try the game alone, on an empty board, so they never see Beat the Pro, the pro's ghost, team battle or the live second screen. Round 5 asked Junie for a mode that shows a whole event day at once.

<details>
<summary>The prompt</summary>

```text
New feature for SKY LIMIT (plain ES modules, no build step, JSDoc with // @ts-check). Read README.md first, then js/main.js, js/leaderboard.js and board.html.

Why: judges usually test alone on an empty leaderboard, so they never see the event features (Beat the Pro, the pro's ghost, team battle, the live second screen). Add a "sample event day" mode, opened with ?sample=1 on index.html and on board.html. The existing ?demo=1 (the attract-mode bot) is a different feature: leave it as it is.

Requirements:
1. With ?sample=1, the game and the board use a separate storage namespace, so the real booth data (every skylimit.* key) is never read or written. Opening the normal URL afterwards must show the real data unchanged.
2. On first load in sample mode, fill today's board with about 20 plausible runs from the built-in simulated player, with varied initials, a team battle between SKY and STORM, and one guest pro run marked as the pro run, so Beat the Pro and the pro's ghost are armed. Use a fixed seed so every judge sees the same day.
3. Show a small, always-visible label "SAMPLE EVENT DAY · demo data" on the title screen and on the board, with a link back to the normal game. On the title screen in sample mode, add a link "Open the second screen" that opens board.html?sample=1 in a new window.
4. A judge's own run in sample mode is ranked against the sample day and saved only in the sample namespace.
5. Add unit tests in tests/unit.js: a sample-mode save never touches the real keys, and the seeded day is identical on two loads.
6. Add one line to README.md with the other URL options: "?sample=1 opens a sample event day with demo data, for judges testing alone."

Do not change gameplay, scoring, timings or the normal mode. Do not commit. When you finish, list the files you changed and how you tested them.
```

</details>

Junie added `js/sample.js`, which plays 20 runs with the simulated player on today's course from a fixed seed: 19 fans split between SKY and STORM, and a guest pro. With `?sample=1` the game and the second screen read and write only keys that start with `sample:`, so a booth's real scores are never touched. Junie found that the operator's storage-health display depends on a `failed` flag and passed it through the sample storage too. It also found a runtime on this PC that could run the unit tests, and it ran them and a browser check of both pages: 71 passed.

Claude Code reviewed the patch and ran the usual checks. All 71 tests pass, 1,000 simulated runs fail 0 times, and the real board stays empty after a sample visit. WebStorm found 7 problems in the new code: missing JSDoc parameters, a type cast and two casts written in a form WebStorm can't follow. Claude Code fixed those to get back to 0 and renamed one sample player whose initials, SKY, read like a team name.

## Following up every subagent finding

Junie's two subagents reported 16 findings in round 1, and Junie passed on the top five. Each of the 16 has since been checked against the code:

| Finding | Where it stands |
|---|---|
| A full storage freezes the result screen (reported by both subagents) | Fixed by Junie in round 2 |
| Operator menu: Enter saves a player's result, and the menu outlives a reset (2 findings) | Fixed by Junie in round 2 |
| A lower pro run replaces the pro's ghost | Fixed by Junie in round 2 |
| Hard and random-course runs share a leaderboard | Fixed by Junie in round 2 |
| Without BroadcastChannel the second screen gets no live updates | Fixed by Junie in round 2, along with the storage fix, though the prompt didn't ask for it |
| Full storage at startup hides the saved scores | Gone after round 2: the new storage adapter reads first and only falls back when a write fails |
| A failed ghost write leaves an old ghost to race | Fixed: a ghost is raced only while it belongs to today's leader or the pro shown on screen |
| Event settings drift apart in two game windows | Fixed: a window reloads the settings when another one changes them |
| The 5,000-entry cap can drop the all-time record | Fixed: the cap keeps the all-time top 10 |
| A window left in the background can finish an abandoned run | Fixed: the idle check runs before the run advances |
| A new track stage ignores the pointer until it moves, and a touch that lands without moving doesn't move the crosshair | Fixed |
| Pointer lock can fail and play goes on | Kept: the game should stay playable without the lock, and a click re-locks it |
| Two game windows saving at the same moment can lose a score | Not fixed: a booth runs one game window, and the leaderboard window never writes scores |
| Flick hits are compared at the same moment, but a faster player sees the next target sooner | Kept: the chip races who has more hits at each moment, which is the race we want |
| No keyboard or non-visual play (Junie's own finding) | Out of scope for this game |

## Playing it myself

After round 4 every test passed, 1,000 simulated runs had no failures and WebStorm found nothing. Then I played it and showed it to friends, and found problems none of that had caught. I described each one to Claude Code, which fixed it and showed me a picture before committing.

- **Two drones could turn gold at the same moment, so one of them couldn't be taken.** Each drone's gold moment was drawn on its own. Over 4,000 simulated stages, two moments landed within 250 ms of each other about four times a run, once only 7 ms apart. Gold moments are now at least 350 ms apart and still random, and a new test checks 300 seeds at three stage lengths. Commit: [`7c0f20e`](https://github.com/hanoul823/sky-limit/commit/7c0f20e).
- **The targets didn't look like what the game called them.** The "drones" were purple discs, the Flick enemies were diamonds and the Track target was a paper dart. The drones are now quadcopters with spinning propellers. The Flick enemies are one-eyed space monsters, and allies are a person with both hands up, the "don't shoot" figure of a shooting range. Track follows a starship. I picked between drafts; for example, the monster lost its angry brow. Commits: [`7c0f20e`](https://github.com/hanoul823/sky-limit/commit/7c0f20e), [`fc90268`](https://github.com/hanoul823/sky-limit/commit/fc90268), [`2b7f97e`](https://github.com/hanoul823/sky-limit/commit/2b7f97e).
- **Flick was too easy.** Targets are a little smaller, stay out about 15% less long, and allies now make up a quarter of the targets instead of a fifth. The simulated player's scores didn't move, which shows it can't judge difficulty the way a person does. Commit: [`fc90268`](https://github.com/hanoul823/sky-limit/commit/fc90268).
- **Hits didn't feel like anything.** The aim became a scope that kicks on each shot, and in Track it becomes lock-on corners that leave the ship in view. A taken drone throws its propellers, a monster pops, and shooting one of your own side turns the screen edges red. Each has its own sound. Each stage intro now shows what to click and what to leave, with pictures as well as words. Commits: [`fc90268`](https://github.com/hanoul823/sky-limit/commit/fc90268), [`a17c52d`](https://github.com/hanoul823/sky-limit/commit/a17c52d).

When I said these ideas should have come from Claude Code at the start, it reviewed every screen again as a first-time player. That review is where the intro pictures came from.

## Results

| | Before Junie | After round 2 | After round 3 | After the pro's line | After round 4 | After playing it | After round 5 |
|---|---|---|---|---|---|---|---|
| Unit tests passing | 52 | 56 | 57 | 63 | 65 | 66 | 71 |
| Failures in 1,000 simulated runs | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| WebStorm inspection problems | 0 | 0 (8 before the review) | 0 | 0 | 0 | 0 | 0 (7 before the review) |

The replay was also checked in a browser: it starts after 20 seconds without a player and stops when a run starts.

## What I'd tell another solo builder

- **Have a second agent review the first one's work.** Claude Code's tests covered the cases it had thought of. Junie started from the question "what breaks during a full day at a booth?" and found others.
- **Ask for the review and the fixes separately.** With no code changed in round 1, each finding could be checked and two of them turned down.
- **Review the fixes too, and look at the real screen.** Both of Junie's patches needed corrections that no unit test caught. The worst one showed up only in a full-size screenshot with realistic data.
- **Send new features back for review.** Claude Code's own tests for the pro's line passed, including a fairness test. Junie still found three ways the feature could mislead a fan.
- **Play it before you call it done.** Tests, inspections and a simulated player all passed while two drones could turn gold at once and the drones didn't look like drones. Playing it found both in a few minutes.
- **Put the test runtime on the PATH first.** Junie could have caught some of this itself with Node.js available.

## Still open

- The difficulty was tuned with a simulated player and then by my own play. Playtests with friends, each on their own PC, are under way.

## Check it yourself

- The commits above name what Junie wrote and what was changed in review.
- Run the tests with `node tools/ci-test.mjs` (Node 22 or later), or open `tests/` in a browser.
- Run the inspections with `WEBSTORM_HOME=/path/to/WebStorm ./tools/inspect.sh`.
- Junie kept its session log outside the project folder, and the log contains local file paths. All three prompts are quoted here in full instead.
