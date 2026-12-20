# SKY LIMIT — Reflex Lab

An aim and reflex test for esports event booths that takes under 90 seconds. You play three short stages with one mouse: last-hitting drones the moment their health bar turns gold, flicking to targets that peek out from cover, and tracking a starship. At the end you get a ranked result card that compares you with everyone who played that day. For event days there are two extra modes: a guest pro plays first and fans spend the day chasing that run, down to following the pro's own mouse path, and the crowd can split into two teams.

**Play it in the browser:** https://hanoul823.github.io/sky-limit/ (a mouse works best; touch also works). The live leaderboard is at https://hanoul823.github.io/sky-limit/board.html. Open it in a second window to see it update as you play.

![Title screen with today's top 5](docs/screenshots/title.png)

| Last Hit: click when the bar turns gold | Flick: targets peek out from cover | Track on a Beat the Pro day: the starship flies the pro's line |
|---|---|---|
| ![Last Hit stage](docs/screenshots/lasthit.png) | ![Flick stage](docs/screenshots/flick.png) | ![Track stage](docs/screenshots/track.png) |

| Result with a coaching tip, your moment against the pro and the team pick | Second screen on a Beat the Pro and team battle day | Phone card from the QR code |
|---|---|---|
| ![Result screen](docs/screenshots/result.png) | ![Leaderboard](docs/screenshots/board.png) | ![Phone card](docs/screenshots/card.png) |

The names and scores in these screenshots come from the simulated player on a demo event day. `tools/screenshots.mjs` plays them in and takes the shots.

## Made for the booth brief

Built for Category 3 (Event Mini Game) of the Cloud9 x JetBrains "Sky's The Limit" hackathon. How each part of the brief is covered:

| The brief asks for | SKY LIMIT |
|---|---|
| A session under 3 minutes | 85 s from the first click to the result, in each of 1,000 simulated runs |
| Simple controls, no tutorial | Mouse only. Each stage opens with a one-line instruction, and Last Hit's intro acts its rule out. After a stage its score holds for under two seconds before the next one |
| Resets cleanly between players | Idle runs return to the title after 15 s, unsaved results save themselves after 25 s, and the next player starts from a clean screen |
| Stays responsive during sustained use | 1,000 back-to-back runs with 0 failures, no growth in memory, and a frame-rate readout in the operator menu |
| A useful gamer skill | Last-hit timing, flick accuracy and tracking, each scored 0–1000, plus one coaching tip per run |
| A local live leaderboard on a separate monitor, without Wi-Fi | `board.html` on the second screen updates the moment a score is saved, shows the run in progress, and stores everything on the booth PC |
| Something to beat | Everyone plays today's course and races the day's leader's ghost. On a Beat the Pro day fans race the guest pro, follow the pro's recorded mouse path in the track stage, and leave with the moment they beat the pro |

## The run

1. **Last Hit** (20 s). Waves of four drones lose health on their own. When a drone's bar turns gold it is low enough for your hit: click it before the window closes or the lane takes it. Clicking a drone before its bar turns gold costs 30 points. The score counts how many drones you took and how fast you clicked after the gold appeared, and the windows get shorter with each wave. It still measures reaction time, with a cue that MOBA players already know. Three of four playtesters didn't know what to do here at first, so the stage intro acts the rule out: a crosshair waits beside a draining bar, then clicks the moment it turns gold.
2. **Flick** (30 s). Targets peek out from behind three cover panels and slide back after a moment. Hit the spiky one-eyed space monsters and leave the blue allies alone: a person with both hands up, the "don't shoot" figure of a shooting range. Targets shrink and expire faster as the stage goes on. A click counts out to the ring around a target (1.35 target radii), after a playtester found the edge of the monster too easy to miss.
3. **Track** (25 s). Keep the crosshair on a starship that speeds up and changes direction. On a Beat the Pro day the starship flies the pro's line instead (see below).

Each stage scores 0–1000. The total maps to a Sky Rank: Cumulus, Nimbus, Jetstream, Stratosphere, Orbit.

## Today's course and the leader's ghost

Everyone who plays on the same day gets the same course: the same drones with the same health bars, the same flick targets from the same covers, and the same starship path. Each stage has its own seed, so an early click in stage 1 can't change what you see in stage 2. That makes the daily leaderboard a fair comparison.

The run holding today's #1 spot is kept as a ghost. While you play, a chip at the top of the screen races you against it: their last hits against yours and their flick hits against yours at the same moment of the stage, and in the track stage their crosshair rides along as a dashed ring with their initials. On a Beat the Pro day the track stage changes, as described under *Event modes*. `?course=random` gives every run its own course.

## Event modes

Both are switched on from the operator menu (Ctrl+Shift+O) and stay on until staff switch them off.

- **Beat the Pro.** Staff press *Pro run* before a guest pro, a caster or a staff member plays. That one run is saved with a PRO badge, and every fan after it races the pro's ghost instead of the day's leader. The result screen says how far you were from the pro or that you beat them, beating the pro sets off the confetti, and the second screen counts how many fans have beaten the pro today.
  - **The pro's line.** In the track stage the starship replays the pro's own crosshair from their run, labeled with their initials, so fans shadow the pro's hand instead of a computer path. The pro's path is smoothed and kept within 1.2 ship widths of the day's path, so the stage is no harder than usual and today's leaderboard stays fair. With the simulated player the two paths score within 3% of each other (a unit test checks this).
  - **Your moment.** Most fans lose to the pro overall, so the result screen also finds the one moment you were better: a stage you won ("You beat PRO ACE at Flick: 1000 to 973."), a point where you were ahead on the same course ("12 s into Last Hit you were 2 CS ahead of PRO ACE.") or a long stretch on the pro's hand. The moment replaces the coaching tip on the phone card, so the thing fans share is the time they beat the pro.
- **Team battle.** Two buttons under the initials let each player pick a side (staff type the team names in the operator menu, up to 12 letters). The second screen shows a tug-of-war bar between the two team averages, which moves visibly even when they are only a few dozen points apart, and names the leading team once both sides have at least three players. Players who skip the pick still go on the leaderboard.

## Coaching

After each run the result screen gives one tip, read from what you did. The tip comes from your weakest stage that has something specific to say. For example: "You clicked 3 drones before their bar turned gold (−30 each). Wait for the gold." or "3 of your misses landed to the right of the monster. Stop the flick a little sooner." The tip also travels with the phone card.

## Skill card

The result screen draws a three-axis radar of your stage scores over today's average and names your player type: Lightning (last hit), Sharpshooter (flick), Skyhawk (tracking) or All-Rounder. Each stat counts up with the total and shows where it places today: "Best today" when nobody did better, "Top 14% today" in the top half, "Beat 36% today" below it. The total shows your place among today's players ("#3 of 41 players today"). Under the score it says how far the next rank is ("118 more to ORBIT"). After you save, the board shows you even when you are outside the top 5, on its own row with your place. On a phone held upright the result stacks into one scrolling column, with *Save score* pinned to the bottom of the screen. On a phone on its side the card keeps a readable size and scrolls the same way, and on touch screens the initials arrows and team buttons are a fingertip tall. Tapping a letter opens the phone keyboard, so a player can type all three initials at once. The phone card has a *Try to beat it* link back to the game. On a phone on its side the card fits the screen height with its buttons beside it. A broken card link offers a way into the game. Tapping the card opens it larger than the screen to read the small print. On a phone, *Save or share* opens the share sheet, where the image can go to the photo library, and the shared text carries the score and a challenge. A link to the card or the game shows a sample card as its preview in messengers.

After you save, a QR code links to `card.html`, which redraws the card on your phone so you can save or share it. It is drawn on the game's own sky, carries a badge for the team you picked, and ends with the address to play, so a shared card leads back to the game. The scores travel in the part of the link after `#`, which browsers never send to a server, so the booth stores nothing about visitors online. The QR encoder is written in this repo and checked against the published Reed-Solomon example and the standard's format and version tables.

## Booth features

- **Live view on the second screen.** While someone plays, the leaderboard screen shows their stage, progress, running score, where that pace would place them today and whose ghost they are racing, so the queue has something to watch. Between runs, it invites the next player (under 90 seconds, mouse only, one try, plus the address to practice at home) and lists the three newest runs with team dots and how long ago they were. During the track stage the panel mirrors the chase itself at 20 updates a second: the starship, the player's crosshair and their share on target. On a Beat the Pro day it reads "LIVE · ON PRO ACE'S HAND · 72%". The live chase needs `BroadcastChannel`, which every supported browser has.
- **Highlight replay.** When nobody has played for 20 seconds, the leaderboard screen replays the Track stage of today's #1 run, or the pro's run once a pro has played. It stops the moment someone starts. The whole path stays faint with the last 3 seconds drawn bright, a bar shows how far into the 25 s stage it is, and a line under it says what the dashed ring is. With reduced motion it plays at half speed over a still sky. On a narrow or upright screen it takes the side column's place and swaps with it every loop.
- **One-click start.** Double-click `booth/launch-booth.bat`. It serves the game from the booth PC itself with the PowerShell that ships with Windows, needs no admin rights, and opens the game full screen in Edge or Chrome. On the first click the leaderboard opens on the second screen, placed there with the browser's window management permission when it is granted. With one screen it stays closed, and staff can open it from the operator menu as a normal window. The server only answers requests from that PC and only serves files inside the game folder.
- **Booth health.** The operator menu shows frame rate, the slowest recent frame, slow-frame count, uptime, runs since launch and memory, and the line turns coral when the frame rate drops under 50 or storage is full. `?health=1` keeps that line on screen. The menu groups its switches into Event, Booth and Scores, and marks the ones that are on in mint.
- **Color vision and motion.** Enemies and allies differ by shape (spiky vs. round) as well as color, and the tests check that the colors stay distinct under simulated protanopia, deuteranopia and tritanopia. `?motion=low`, the operator menu or the system's reduce-motion setting stops the screen shake and pulsing and cuts particles and confetti.
- **Works offline.** Scores live in the booth PC's browser storage. The hosted build caches every file on first load and plays from that cache while it refreshes in the background, so a dropped venue Wi-Fi does not stop the line. A file is only replaced by a response of the right type, so a Wi-Fi login page can never overwrite the game. Served from localhost, the service worker stays off (`?sw=1` turns it on for testing).
- **Safe on two monitors.** During a run the game locks the mouse to its own window and moves the crosshair from raw mouse movement. A wide flick can't carry the cursor onto the leaderboard screen and click it. `?lock=0` turns this off.
- **Fair reaction timing.** Last-hit time counts from the frame that first shows the gold bar, so a slower PC or a 30 Hz screen adds no time to your result.
- **Second-screen leaderboard.** Open `board.html` in another window (or press Ctrl+Shift+O → *Open leaderboard window*). It updates the moment a score is saved, with no server, and plays a full-screen celebration when someone takes the day's top spot. On a phone it becomes one scrolling column with every panel and the replay shown, and the title screen links to it (*Full board*). Scrolled down, a slim bar keeps today's #1 and the run in progress in sight. Tapping the replay pauses it, and tapping the new-record splash closes it (an Android phone also buzzes).
- **Something to chase.** During a run the HUD shows today's best score, and each stage break shows your running total and where that pace would place you today. When you race the leader or the pro, your number turns mint while you lead and coral while you trail.
- **Always know where you are.** The top bar has one segment per stage, each with its picture, and the current one blinks with soft ticks in its last three seconds.
- **Resets itself.** A run left idle for 15 s returns to the title. An unsaved result is saved after 25 s with blank initials, and the saved screen returns to the title after 15 s, enough time to scan the QR code.
- **Public-screen safe initials.** Three characters, A–Z and 0–9, with a blocklist for offensive combos.
- **A score to beat on day one.** Someone trying the game at home finds an empty board. Until the first run is saved, the title, the bar above the game and the result screen show the maker's own first run (KHW · 2377) as the score to beat.
- **Any window size plays the same.** A playtester found a maximized browser harder than a small window: targets followed the screen's height and the gaps its width. Targets now follow the window's diagonal, and with the mouse locked the crosshair moves by the same scale, so the same hand movement crosses the field in any window. The booth's full 1080p screen keeps its sizes. The same playtester still found the small window easier, so a run with the mouse now starts full screen. On one monitor everyone plays the same size. Full screen also gives the mouse lock its best chance in browsers that refuse it in a window. Phones stay as they are.
- **Phones and touch screens.** A finger aims where it lands: the pointer lock a two-monitor booth needs for the mouse is skipped for touch. On a phone held upright the stage intros stack the pictures under the title, and the Last Hit drones sit lower near the thumbs. On its side, the title and today's top 5 sit side by side. The hints and coach say *Tap*. Added to the home screen, the game opens full screen with its own icon. In Track the crosshair rides a little above the finger, so the starship stays in view, and the lock reaches as far as the larger reticle is drawn. A hit gives a short buzz on Android, and the screen stays on through a run.
- **Operator menu** (Ctrl+Shift+O, or hold the title logo for 2 seconds on a touch screen, while a bar fills under it): sound, music, normal/hard difficulty, attract-mode demo, pro run, team battle and team names, CSV export, clear today's scores.
- **Feedback you can feel.** Hit sparks, screen shake on mistakes, a hit sound that climbs with your streak, a "5 IN A ROW" call with a rising chime every five, a coral flash when a track lock slips, and a synthesized background track.
- **Attract mode.** With demo mode on, a simulated player runs the game after 20 s of no input. Touching the mouse starts a real run.

URL options:

- `?kiosk=1` goes full screen on the first click, even for the demo. `?fs=0` keeps a mouse run in the window.
- `?board=2` opens the leaderboard on the second screen at the first click.
- `?hard=1` starts in hard mode.
- `?demo=1` turns on attract mode.
- `?sample=1` opens a sample event day with demo data, for judges testing alone.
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

Open http://localhost:8766/tests/ in a browser. It runs 71 unit tests and a soak test that plays 1,000 complete runs with a simulated player. The unit tests cover scoring, initials, the leaderboard, each stage, the full session and QR encoding. They also cover the skill profile, the effects pool, pointer lock, last-hit timing, today's course and the event modes. Others check the ghost record and replay, the pro's line, beat-the-pro moments, coaching and booth health. The rest cover color vision, reduced motion, storage failures, the operator menu, per-setting rankings and the leaderboard cap.

From a terminal, `node tools/ci-test.mjs` (Node 22 or later) runs the same page in headless Chrome and exits with an error if any test or soak run fails. Before that it checks that every game module is listed in the offline cache (`sw.js`), so the booth never finds a file missing without Wi-Fi. GitHub Actions runs it on every push (`.github/workflows/tests.yml`) and posts the counts in the run summary. It needs no npm packages.

Latest soak result: 1,000 runs, 0 failures, every run 85 seconds from the first click to the result. Cost per run went from 0.73 ms to 0.94 ms over the 1,000 runs because each save rewrites the stored list; the list is capped at 5,000 entries, which keeps that cost bounded. The cap drops the oldest runs first but always keeps the all-time top 10.

## Code checks in WebStorm

The JavaScript is plain ES modules with JSDoc types and `// @ts-check`, and `jsconfig.json` turns on strict checking, so WebStorm type-checks the whole project with no build step. `tools/inspect.sh` runs WebStorm's inspections headless with the project profile in `.idea/inspectionProfiles`:

```
WEBSTORM_HOME=/path/to/WebStorm ./tools/inspect.sh
```

The first run on this code reported 157 problems. Fixing them took it to 0. Three inspections are off in the project profile, each with the reason written next to it: unused CSS classes (they are added from JavaScript), unused globals (the test pages use them) and GitHub Actions inputs (the IDE can't look them up offline).

## Code layout

```
js/session.js       run state: intro → stage → … → finished (no DOM, testable)
js/stages/*.js      last hit, flick (peek from cover), track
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
js/arena.js         stage backdrops: the lane and the firing range
js/sky.js           sky, clouds and ridges behind every screen
js/ghost.js         record and replay today's leader or the guest pro
js/event.js         Beat the Pro and team battle settings and standings
js/moment.js        the moment a fan beat the pro, for the result and the card
js/coach.js         one tip per run from what the player did
js/operator.js      keyboard and reset rules for the operator menu
js/health.js        frame rate, slow frames, uptime for the operator menu
js/input.js         pointer lock for two-monitor booths
js/offline.js       turns the offline cache on for the hosted build
js/main.js          screens, input, booth timers, operator menu
booth/              one-click launcher and local server for the booth PC
tools/ci-test.mjs   runs the browser tests headless for CI
tools/screenshots.mjs  plays a demo leaderboard in and captures docs/screenshots
tools/inspect.sh    runs WebStorm inspections without opening the IDE
```

All art and sound are generated in code, and the game contains no third-party logos or music. The one third-party asset is the Chakra Petch typeface used for the logo, titles and scores, by The Chakra Petch Project Authors, from Google Fonts. It is bundled in `assets/fonts/` under the SIL Open Font License 1.1 (`assets/fonts/OFL.txt`), so the booth needs no internet connection to show it.

## How it was built

One person built SKY LIMIT with two AI coding agents. Claude Code (Anthropic) wrote the first version, the pro's line, the tests and this README. JetBrains Junie, running in JetBrains Air inside WebStorm, then reviewed the game, fixed four problems, built the highlight replay, reviewed the pro's line and built the sample event day for judges (`?sample=1`). I set the direction and decide what gets published. WebStorm checked every round: its inspections run headless with the profile committed in `.idea/` (see *Code checks in WebStorm* above). Commit messages name what Junie wrote, and commits Claude Code helped write carry a `Co-Authored-By` line.

[AI_SHOWCASE.md](AI_SHOWCASE.md) tells the full story, with the prompts, what Junie found and what had to be corrected.

## License

MIT
