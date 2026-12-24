# Harvest Out Run 2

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

    npm start        # http://localhost:5194, with a pretend shared board

After deploying, open `/api/times?board=3`. `[]` means it works and nobody has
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
| `js/audio.js` | Six synth tracks and every sound, no audio files |
| `js/race.js` | Racing other people's runs: who you're put up against, and playing a run back |
| `js/live.js` | Live races: how browsers find each other and what they say. `Room` has no network in it, so the tests run whole races |
| `js/board.js` | Progress, best times, and fetching runs |
| `js/main.js` | Input, camera, menus, and drawing what the sim says |
| `netlify/functions/times.mjs` | The shared board, and the run behind each time on it |
| `netlify/functions/race.mjs` | Where live races meet: a four-letter code and a pair of mailboxes per guest |
| `test/serve.mjs`, `blobs.mjs` | `npm start`: the game and its function on this computer. The live board is never touched |

## Worth knowing

- **The driving runs in fixed steps, 120 a second**, whatever the screen does.
  The first game's physics ran per frame, so a faster monitor drove differently.
  Never put anything random or frame-timed in `physics.js` or `sim.js`: a time
  trial has to be the same road and traffic for everybody.
- **Changing a road, a rig or the driving makes old times unfair.** Move the board
  on: a new key in `BOARDS` in `times.mjs`, the same number in `API` and the
  board and ghost keys in `js/board.js`, and `save.times` there, which clears
  personal bests and leaves the story's stars. Board 3 began when holding boost
  stopped being endless; 2 is from the hours before that.
- **Ghosts are recordings, not live players.** A time that makes the board brings
  its run with it (10 positions a second, about 15 KB, in its own blob
  `ghost/<id>`), and a run is deleted when its time drops off. ⚠️ They only make
  sense on the road they were driven on, so moving the board on (above) is what
  keeps old runs from driving through scenery.
- **Live races run browser to browser** (WebRTC), up to six, with whoever opened
  the race passing the news round. The function only introduces them, so a race
  costs next to nothing. If a network blocks direct connections, the same
  mailboxes carry the race about a second behind; add `&relay` to the address to
  force that when testing.
- Everyone drives their own simulation and the order is by their own clock, so a
  slow connection can't cost anybody a race. Rigs pass through each other. ⚠️ A
  live race never pauses: the simulation follows the clock on the wall.
- ⚠️ Change what the messages mean and `VERSION` in `js/live.js` goes up, or a page
  left open from before joins and gets it wrong.
- One browser holds one place per stage and rig. It is known by a random id it
  made up; the board only shows a hash of that, never the id.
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
