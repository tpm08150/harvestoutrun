# Harvest Out Run

One season of real Harvest shows, eight runs to get each one open on time, in
the things we actually drive. ⚠️ The page is public: only name shows the public
already knows about. A story mode and a time trial.
Rebuilt in 3D in December 2026; the first game (one lap of the yard, one file)
is in the git history before that.

## Deploy

GitHub repo, Netlify building from it. **Git, not drag-and-drop**: the function
imports `@netlify/blobs`, and a dropped folder never runs `npm install`, so the
board silently falls back to browser-only.

There is no build step. The page loads the files as they are, three.js included
(`vendor/`, version 0.170). ⚠️ They are ES modules, so opening `index.html` by
double-clicking it doesn't work. To run it here:

    python3 -m http.server 5193

After deploying, open `/api/times?board=2`. `[]` means it works and nobody has
set a time. A 404 means the function didn't deploy. In the game, Time trial
says "Shared with everyone" or "Saved in this browser only".

## Tests

    npm test

A bot drives every stage: each story run can be won, every rig can finish every
trial, and the same drive always gives the same time. **Run it after changing a
stage, a rig or the physics.** `node test/report.mjs` prints how long the bot
takes, which is where the par times came from.

## Where things are

| File | What |
| --- | --- |
| `js/stages.js` | **The file to edit for content**: the eight stages, their roads, traffic, dialogue, par times |
| `js/rigs.js` | The six rigs' numbers |
| `js/physics.js` | How a rig drives: tyres, drift, boost, jumps, walls |
| `js/sim.js` | Everything else that happens in a run, plus the bot. No drawing |
| `js/track.js` | Turns a stage's road sections into a road |
| `js/world.js`, `models.js`, `kit.js` | Scenery and vehicles, all built in code |
| `js/venues.js` | The show at the end of each run. The road runs on `RUNOUT` metres (`track.js`) past the last gate to reach it; that stretch is never timed |
| `js/gfx.js`, `fx.js` | The picture: bloom, quality levels, smoke, rain, tornado |
| `js/audio.js` | Five synth tracks and every sound, no audio files |
| `js/board.js` | Progress, ghosts and best times |
| `js/main.js` | Input, camera, menus, and drawing what the sim says |
| `netlify/functions/times.mjs` | The shared board |

## Worth knowing

- **The driving runs in fixed steps, 120 a second**, whatever the screen does.
  The first game's physics ran per frame, so a faster monitor drove differently.
  Never put anything random or frame-timed in `physics.js` or `sim.js`: a time
  trial has to be the same road and traffic for everybody.
- **Changing a road or a rig makes old times unfair.** Move the board on by
  changing `times-v2` in `times.mjs`, and `v2` in the keys in `js/board.js`.
- The board keeps ten times per stage per rig. The first game's times are still
  at `/api/times`, untouched.
- Graphics step down by themselves when a machine can't keep up. A
  player's own choice in the menu switches that off.
- ⚠️ The engine and tyre sounds are each one voice, made once and adjusted.
  Never create a sound per frame.
- ⚠️ When the page is hidden the sound is suspended outright, because the Arcade
  frame can sit unseen and an oscillator never stops by itself.
- `?debug` puts `outrun` in the console. `outrun.bot = 0.95` drives for you.

## Cheating

A time is a number in a POST. The function refuses nonsense and
impossible times, but can't tell a real 61 seconds from an invented one.
