# SKY LIMIT — Reflex Lab

An aim and reflex test for esports event booths that takes about 80 seconds. You play three short stages with one mouse and get a ranked result card that compares you with everyone who played that day.

**Play it in the browser:** https://hanoul823.github.io/sky-limit/ (a mouse works best; touch also works). The live leaderboard is at https://hanoul823.github.io/sky-limit/board.html. Open it in a second window to see it update as you play.

![Title screen with today's top 5](docs/screenshots/title.png)

| Flick stage, racing today's leader | Result screen with a coaching tip | Second-screen leaderboard |
|---|---|---|
| ![Flick stage](docs/screenshots/flick.png) | ![Result screen](docs/screenshots/result.png) | ![Leaderboard](docs/screenshots/board.png) |

| Track stage with the leader's ghost ring | Saved, with the QR code | Phone card |
|---|---|---|
| ![Track stage](docs/screenshots/track.png) | ![Saved screen](docs/screenshots/saved.png) | ![Phone card](docs/screenshots/card.png) |

The names and scores in these screenshots come from the simulated player. `tools/screenshots.mjs` plays them in and takes the shots.

## Made for the booth brief

Built for Category 3 (Event Mini Game) of the Cloud9 x JetBrains "Sky's The Limit" hackathon. How each part of the brief is covered:

| The brief asks for | SKY LIMIT |
|---|---|
| A session under 3 minutes | 71–80 s of play in 1,000 simulated runs |
| Simple controls, no tutorial | Mouse only. Each stage opens with a one-line instruction |
| Resets cleanly between players | Idle runs return to the title after 15 s, unsaved results save themselves after 25 s, and the next player starts from a clean screen |
| Stays responsive during sustained use | 1,000 back-to-back runs with 0 failures, no growth in memory, and a frame-rate readout in the operator menu |
| A useful gamer skill | Reaction time, flick accuracy and tracking, each scored 0–1000, plus one coaching tip per run |
| A local live leaderboard on a separate monitor, without Wi-Fi | `board.html` on the second screen updates the moment a score is saved, shows the run in progress, and stores everything on the booth PC |
| Something to beat | Everyone plays today's course and races the day's leader's ghost |

## The run

1. **Reaction** (5 trials). Wait for the screen to flash coral, then click. Clicking early adds a 40 ms penalty.
2. **Flick** (30 s). Targets pop out of the sky. Hit the coral diamonds and leave the round blue allies alone. Targets shrink and expire faster as the stage goes on.
3. **Track** (25 s). Keep the crosshair on a glider that speeds up and changes direction.

Each stage scores 0–1000. The total maps to a Sky Rank: Cumulus, Nimbus, Jetstream, Stratosphere, Orbit.

## Today's course and the leader's ghost

Everyone who plays on the same day gets the same course: the same flick targets in the same order and spots, and the same glider path. Each stage has its own seed, so a false start in stage 1 can't change what you see in stage 2. That makes the daily leaderboard a fair comparison.

The run holding today's #1 spot is kept as a ghost. While you play, a chip at the top of the screen races you against it: their reaction time against yours, their hit count against yours at the same moment of the flick stage, and in the track stage their crosshair rides along as a dashed ring with their initials. `?course=random` gives every run its own course.

## Coaching

After each run the result screen gives one tip, read from what you did. The tip comes from your weakest stage that has something specific to say. For example: "3 of your misses landed to the right of the diamond. Stop the flick a little sooner." or "You trailed the glider 47% of the time. Aim where it is going, not where it is." The tip also travels with the phone card.

## Skill card

The result screen draws a three-axis radar of your stage scores over today's average and names your player type: Lightning (reaction), Sharpshooter (flick), Skyhawk (tracking) or All-Rounder. Each stat shows where it places today ("Top 14% today"), and the total shows your place among today's players ("#3 of 41 players today").

After you save, a QR code links to `card.html`, which redraws the card on your phone so you can save or share it. The scores travel in the part of the link after `#`, which browsers never send to a server, so the booth stores nothing about visitors online. The QR encoder is written in this repo and checked against the published Reed-Solomon example and the standard's format and version tables.

## Booth features

- **Live view on the second screen.** While someone plays, the leaderboard screen shows their stage, progress, running score, where that pace would place them today and whose ghost they are racing, so the queue has something to watch.
- **One-click start.** Double-click `booth/launch-booth.bat`. It serves the game from the booth PC itself with the PowerShell that ships with Windows, needs no admin rights, and opens the game full screen in Edge or Chrome. On the first click the leaderboard opens on the second screen, placed there with the browser's window management permission when it is granted. With one screen it stays closed, and staff can open it from the operator menu as a normal window. The server only answers requests from that PC and only serves files inside the game folder.
- **Booth health.** The operator menu shows frame rate, the slowest recent frame, slow-frame count, uptime, runs since launch and memory. `?health=1` keeps that line on screen.
- **Color vision and motion.** Enemies and allies differ by shape (diamond vs. round) as well as color, and the tests check that the colors stay distinct under simulated protanopia, deuteranopia and tritanopia. `?motion=low`, the operator menu or the system's reduce-motion setting stops the screen shake and pulsing and cuts particles and confetti.
- **Works offline.** Scores live in the booth PC's browser storage. The hosted build caches every file on first load and plays from that cache while it refreshes in the background, so a dropped venue Wi-Fi does not stop the line. A file is only replaced by a response of the right type, so a Wi-Fi login page can never overwrite the game. Served from localhost, the service worker stays off (`?sw=1` turns it on for testing).
- **Safe on two monitors.** During a run the game locks the mouse to its own window and moves the crosshair from raw mouse movement. A wide flick can't carry the cursor onto the leaderboard screen and click it. `?lock=0` turns this off.
- **Fair reaction timing.** Reaction time counts from the frame that first shows the flash, so a slower PC or a 30 Hz screen adds no time to your result.
- **Second-screen leaderboard.** Open `board.html` in another window (or press Ctrl+Shift+O → *Open leaderboard window*). It updates the moment a score is saved, with no server, and plays a full-screen celebration when someone takes the day's top spot.
- **Something to chase.** During a run the HUD shows today's best score, and each stage break shows your running total and where that pace would place you today.
- **Resets itself.** A run left idle for 15 s returns to the title. An unsaved result is saved after 25 s with blank initials, and the saved screen returns to the title after 15 s, enough time to scan the QR code.
- **Public-screen safe initials.** Three characters, A–Z and 0–9, with a blocklist for offensive combos.
- **Operator menu** (Ctrl+Shift+O): sound, music, normal/hard difficulty, attract-mode demo, CSV export, clear today's scores.
- **Feedback you can feel.** Hit sparks, screen shake on mistakes, a hit sound that climbs with your streak, and a synthesized background track.
- **Attract mode.** With demo mode on, a simulated player runs the game after 20 s of no input. Touching the mouse starts a real run.

URL options:

- `?kiosk=1` goes full screen on the first click.
- `?board=2` opens the leaderboard on the second screen at the first click.
- `?hard=1` starts in hard mode.
- `?demo=1` turns on attract mode.
- `?course=random` turns off today's course.
- `?motion=low` reduces motion.
- `?health=1` shows booth health.
- `?lock=0` turns off the mouse lock.
- `?quick=1` shortens the stages for testing.

## Running it

There is no build step. Serve the folder with any static server and open `index.html`:

```
python -m http.server 8766
```

Then open http://localhost:8766 for the game and http://localhost:8766/board.html for the leaderboard.

On a Windows booth PC, double-click `booth/launch-booth.bat` instead. It needs no Python and opens the game full screen.

## Tests

Open http://localhost:8766/tests/ in a browser. It runs 47 unit tests and a soak test that plays 1,000 complete runs with a simulated player. The unit tests cover scoring, initials, the leaderboard, each stage, the full session, QR encoding, the skill profile, the effects pool, pointer lock, reaction timing, today's course, ghost record and replay, coaching, booth health, color vision and reduced motion.

From a terminal, `node tools/ci-test.mjs` (Node 22 or later) runs the same page in headless Chrome and exits with an error if any test or soak run fails. GitHub Actions runs it on every push (`.github/workflows/tests.yml`) and posts the counts in the run summary. It needs no npm packages.

Latest soak result: 1,000 runs, 0 failures, every run between 71 and 80 seconds of play. Cost per run went from 0.45 ms to 0.8 ms over the 1,000 runs because each save rewrites the stored list; the list is capped at 5,000 entries, which keeps that cost bounded.

## Code checks in WebStorm

The JavaScript is plain ES modules with JSDoc types and `// @ts-check`, and `jsconfig.json` turns on strict checking, so WebStorm type-checks the whole project with no build step. `tools/inspect.sh` runs WebStorm's inspections headless with the project profile in `.idea/inspectionProfiles`:

```
WEBSTORM_HOME=/path/to/WebStorm ./tools/inspect.sh
```

The first run on this code reported 157 problems. Fixing them took it to 0. Three inspections are off in the project profile, each with the reason written next to it: unused CSS classes (they are added from JavaScript), unused globals (the test pages use them) and GitHub Actions inputs (the IDE can't look them up offline).

## Code layout

```
js/session.js       run state: intro → stage → … → finished (no DOM, testable)
js/stages/*.js      reaction, flick, track
js/scoring.js       pure scoring rules and ranks
js/leaderboard.js   offline storage, daily ranking, CSV export
js/bus.js           live updates to the leaderboard window
js/bot.js           simulated player for attract mode and the soak test
js/profile.js       player type, per-stat ranking, pace, card link
js/qr.js            QR encoder (plus a small decoder used by the tests)
js/fx.js            pooled particles, floating text, screen shake
js/music.js         synthesized background loop
js/config.js        public address of card.html
js/course.js        today's course seeds
js/ghost.js         record and replay today's leader
js/coach.js         one tip per run from what the player did
js/health.js        frame rate, slow frames, uptime for the operator menu
js/input.js         pointer lock for two-monitor booths
js/offline.js       turns the offline cache on for the hosted build
js/main.js          screens, input, booth timers, operator menu
booth/              one-click launcher and local server for the booth PC
tools/ci-test.mjs   runs the browser tests headless for CI
tools/screenshots.mjs  plays a demo leaderboard in and captures docs/screenshots
tools/inspect.sh    runs WebStorm inspections without opening the IDE
```

All art and sound are generated in code. The game contains no third-party assets, logos or music.

## How it was built

One person built SKY LIMIT with an AI coding agent. Claude Code (Anthropic) wrote the code, the tests and this README. I chose which features to build and approved each round of changes. WebStorm checked every round: its inspections run headless with the profile committed in `.idea/` (see *Code checks in WebStorm* above). Commits the agent helped write carry a `Co-Authored-By` line.

## License

MIT
