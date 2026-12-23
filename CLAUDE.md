# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running / building

No build step. Serve the folder and open it:

```sh
python3 -m http.server 8000
```

There is no test suite. Logic can be exercised headlessly in the page console, e.g. by
constructing a `Race` and stepping `race.update(1/60, [race.aiControl(car)])` to run a
human car on autopilot (see "Balance" below). When testing in a browser, disable the
cache — stale `js/*.js` files are easy to mistake for bugs.

Asset links in `index.html` (and the font URL in `css/style.css`) carry `?v=<content
hash>`. Run `./stamp.sh` after changing any file under `js/`, `css/`, `fonts/` or `icons/`, and
before committing; `./stamp.sh --check` verifies. New script tags get a hash on the next run.

Deploy with `./deploy.sh`, which runs `isonet-deploy` (`~/Code/iso3200/isonet-deploy`; settings
in `deploy.toml`); ask before deploying. A new file or folder the game needs must match `files`
there. The remote behind it, `ftp_iso3200.net`, is rooted at the whole site's web root: never run
rclone against it by hand.
The folder's `.htaccess` (deployed too) sends the game on iso3200.org, a different website
that serves this folder too, to iso3200.net (302; not `api/`): each domain has its own
`localStorage`, so its own player.

## Architecture

Classic `<script>` files (not ES modules, so `file://` works) that share top-level
`const`s. Load order matters and is set in `index.html`:

| File | Role |
|:--|:--|
| `js/util.js` | `U`: math, seeded RNG (mulberry32), colour helpers, formatting |
| `js/data.js` | Constants, `SURFACES`, `CARS` (ratings, paint, gearing, engine voice), `SEASONS`, `EXTRA_TRACKS`, AI names |
| `js/profiles.js` | `Profiles`: one player profile per slot (UUID + name) in `localStorage`; name rules. Player 1 is the site's player (`iso3200.player`, shared with the Profile page and Super On-and-Off Road); a pre-2.3.0 player 1 is moved onto it once (`adopt`) |
| `js/physics.js` | `Physics.derive` maps the 1–5 ratings to numbers; `stepCar` is shared by humans and AI |
| `js/sprites.js` | Procedural pixel art: scenery, three car rear views (steer poses, brake lights), parallax backgrounds |
| `js/track.js` | `Track`: seeded segment course per season, closed loop, scenery placement |
| `js/race.js` | `Race`: grid, countdown, AI driver, collisions, checkpoint timing, results |
| `js/render.js` | Segment-based pseudo-3D renderer (Jake Gordon style), weather, HUD; one `view` per screen half |
| `js/audio.js` | `Sfx`: synthesised engines, tyre squeal, effects, rain |
| `js/music.js` | `Music`: step-sequenced chiptune, one song per season plus title; `SONGS` data at the top |
| `js/records.js` | `Records`: loads and submits online records (`api/records.php`); fails quietly offline. The tables carry no UUIDs, only `mine` (1 or 2) |
| `js/input.js` | Keyboard (`e.code`) + Gamepad API; per-player `drive()` / `menu()` |
| `js/screens.js` | `Game` state machine and screens: title (attract race), setup, stage card, race, results, standings, end |
| `js/main.js` | Canvas scaling, font wait, fixed 60 Hz loop |

The records server is `api/`: `lib.php` (rules, storage, validation, merging players, the
race log), `records.php` (public GET/POST, and the one-time `adopt`), `players.php` (the
Profile page's contract, since 2.3.0; see below), `wrapped.php` (a player's year in review,
since 2.4.0, for the Profile page's `../players/wrapped/`, which the title menu links as
YOUR <year>! from 7 December to the end of January since 2.9.0: `yearHint()` in
`js/screens.js`; the Wrapped's look for this game is in the Profile repo, and its card has
the red Lotus of `icons/`) and `admin.php` (password-protected deletes; `?view=latest`, since 2.9.3, is only the latest races,
for a browser widget, with its own 90-day sign-in cookie; its one script per view is let through by hash). Since 2.4.0 a POST may carry the
race log's part: `race` (a race finished: season, car, place, time) or `unfinished` (left
after GO: out of time, quit, retried, the tab closed; seconds driven, laps completed), sent by
`submitRecords()` in `js/screens.js` (`raceLog()`; a closed tab through `sendBeacon` from
`RaceScreen.pagehide`). The server keeps them in `races` and `unfinished`, and every time
sent in `times` (it starts with the records table's personal bests). It uses SQLite in `api/data/`, which
is git-ignored except its `.htaccess`, and which the deploy never touches. To test it, serve
the repo with PHP (the local PHP has no SQLite; use the official image):
`docker run --rm -u $(id -u):$(id -g) -v $PWD:/app -p 8099:8099 php:8.3-cli php -S 0.0.0.0:8099 -t /app`.

The icons (`icons/`: the favicons, 32 and 64, and the apple-touch-icon, 208, also the Wrapped
card's `../players/icons/drive-challenge.png`) are the red Lotus on the road at dusk, drawn
from the game's own sprite by `tools/icon.html` (not deployed; its comment has the commands). `fonts/big-shoulders-*.woff2`
(OFL) is the admin's text font, and the Wrapped's for this game; `fonts/noto-emoji-admin.woff2`
(OFL) has only the admin's two symbols, 📱 and ⌨; the game itself uses only
Press Start 2P.

Rendering is at 480×300 and scaled up with `image-rendering: pixelated`. `Render.world()`
draws in view-local coordinates — the caller translates and clips (see `RaceScreen.draw`).

## Conventions

- The cars differ **only** through `stats` (speed, corner, cornerWet, accelDry, accelWet;
  cornerWet is optional and defaults to corner).
  Change handling by changing `Physics.derive`, not by special-casing car ids. Each car has a
  painter in `CarPainters` (`js/sprites.js`) with its size in `CAR_ART` and its lamps in
  `CAR_LIGHTS`, and is named in `CARS`/`CAR_NAMES` in `api/lib.php` (`CHAMP_CARS`: all but
  the Scoupe and the 106, for championships and their totals; lap and race times take any car). Since 2.5.0 four cars are won: `unlock` n opens with player 1's nth
  one-player championship win (`Unlocks` in `js/records.js`, counted by the server:
  `championships` and `head_start`, `wins()`, `me.wins`), and `champ: false` (the Scoupe,
  the 106) means single races and two players only; the computer drivers take every championship car, won or not.
  In a single race and a two-player RACE (since 2.8.0) their cars are matched to the players' cars on that track
  (`matchField` in `js/race.js`): `FIELD_MATCH.OWN` of the 19 drive the players' models, the
  rest are shared by every car by how close its pace there is to a player's (`PACE` in
  `js/data.js`, a Gaussian weight over the difference, `FIELD_MATCH.SPREAD`; under
  `FIELD_MATCH.MIN` of a place, none), whole places first, the rest drawn at random. Re-measure `PACE` with `measurePace()` in the page
  console after a physics change, a new car or a new track.
- One player has modes (`SOLO_MODES`, `Game.soloMode`; left/right on 1 PLAYER): SEASON, the
  championship, and RACE (since 2.6.0), a single race (`SingleRace` in `js/screens.js`): one
  track of their choice against the championship stage's field, the same records, no
  points. `pick` on a single race or a duel lets the stage card choose the season
  (`Game.pickStage`). Time Attack is to be a third mode. The POST carries the mode
  (`Race.mode`; `MODES` in `api/lib.php`: `season`, `race`), and the server keeps it in a
  `mode` column of `records`, `times`, `races` and `unfinished`. It is never shown apart in
  the high scores (the player-facing name of the records); the admin tags single races.
- Two players (since 2.5.0) race one track of their choice (`Duel` in `js/screens.js`,
  `Race` with `duel`), with modes since 2.8.0 (`DUO_MODES`, `Game.duoMode`; left/right on
  2 PLAYERS): HEAD TO HEAD, just the two of them, or RACE, a full grid matched to both cars
  (`Duel.field`, `fieldRoster`, as a single race's). No records, and the race log keeps only
  laps and driving time (`duels` table, `place` 1 or 2 between the two of them, full grid or
  not; `driving()`, `activity()` and the Wrapped count them).
- The slipstream (`Race.slipstream`, `DRAFT` in `js/physics.js`; `car.draft`): full strength HEAD
  TO HEAD (since 2.10.0; `Race.headToHead`), and since 2.11.0 a gentle one (`DRAFT.FIELD`) for
  the players, never the computer drivers, in every other race: fun over realism, the user's
  choice. It made races 1–4 s quicker; the user chose to keep the records (no
  `RECORDS_VERSION` bump). Making it stronger needs that question again.
- Tracks outside the championship (since 2.11.0) are in `EXTRA_TRACKS` (`js/data.js`; The Ring,
  `ring`): single races and two players only. `SEASONS` stays the championship's four stages;
  use `ALL_TRACKS` for what covers every track (the stage card's picker, high scores, `PACE`,
  the title demo). In code a track is still a `season`. A `layout` lays the course by hand,
  and `Track.decorateCircuit` dresses it: barriers (`RAIL`, `seg.railL`/`railR`,
  `Race.railCollision`), sandy banks, chalked words. New sprites go at the end of
  `SPRITE_DEFS`. On the server `CHAMP_SEASONS` are the four stages and `SEASONS` every track;
  a new one also needs its name, about, `SEASON_LAP_M`, `MIN_LAP`, `MIN_RACE`, a colour in
  `wrapped.php` and `admin.php`, a song in `js/music.js`, and the MCP text in `../players`.
- Tracks are deterministic per season (`season.seed`); AI behaviour uses `Math.random`.
- Visibility is per season, not random, so records stay comparable: `mist` (fog banks from
  `seg.mist`, built in `Track.mistBanks`), `night` (headlights; `NIGHT` in `render.js`), `dawn`
  (`Race.darkAt`: night on lap 1, light through lap 2, by each driver's own progress) and
  `sight`, which slows the computer drivers and the time allowance to match while it applies.
- Keys are physical codes; never bind Ctrl (Ctrl+W closes the tab).
- **The Profile page** (`../players`, https://iso3200.net/players/) reads this game through
  `api/players.php` (POST JSON, header `X-Players-Key` = `players_secret` in
  `api/data/config.php`; the panel's config holds the same as this game's `key`). It answers
  `profile`, `merge`, `rename`, `year`, `weekly` (the Monday summary), and `tracks`, `board`,
  `records`, `week`, `activity` for the MCP server, in the shapes Super On-and-Off Road gives;
  `feats` gets 501 (no achievements). Records taken from someone go to the panel's
  `notify.php` (`players_notify` in the config; championship totals with `unit: 'points'`). A merged
  UUID answers as its new player (`aliases`, kind `merge`); a pre-2.3.0 player 1 moved by
  `adopt` is retired (kind `adopt`: it was public in the old tables), and its records are refused.
- **UUIDs never go out** of the public endpoint: a UUID is a player's only credential, here
  and on the Profile page.
- Championship points are keyed by id (profile UUID for humans, `ai-<n>` for the roster),
  never by name. Names are display labels only.
- While a text field has focus, `Input.typing` is set and global hotkeys (M, N) stand down.
- Bump `RECORDS_VERSION` in `js/data.js` **and** `api/lib.php` together when a physics or
  timing change makes old records unfair. The fastest plausible times in `api/lib.php`
  (`MIN_LAP`, `MIN_RACE`) are 80% of the autopilot's best; re-measure them after such a change.

## Balance

Autopilot finishing positions (human car on `aiControl`, from the back of the grid) are
the quick sanity check after any physics or timing change: the Lotus should qualify on
every stage, the Evo should struggle on dry stages and the Viper on wet ones, and nobody
should run out of time. The won cars (2.5.0) all qualify everywhere at 85%: the A610 about
the Lotus, the 300ZX a little behind, the 968 best on snow, the 348 the strongest. The
Scoupe and the 106 (2.7.0) aren't in the championship; alone at 85% each should reach every
checkpoint with a few seconds to spare (6.5–11 s in 2.7.0), and they're about even over a
race. In a single race (since 2.8.0 a field matched to the car) every car at 85% finishes
about 4th–11th (the Viper 9th–11th on Winter and Spring, the Evo 10th–12th on Spring, their
weak stages), and at 100% mostly on the podium. In a two-player RACE with two different
cars the field is mixed, so the slower car finishes further back (Viper and Scoupe at 85%:
2nd–10th and 13th–18th). Time allowances come from `RACE.PACE_KMH` × `surface.pace`.

## Versions

`VERSION` in `js/data.js` (major.minor.build; the title screen shows it). Major: something
players had no longer carries over (e.g. a `RECORDS_VERSION` bump). Minor: new features.
Build: fixes and balance tweaks. Bump it with every deploy, add a `CHANGELOG.md` entry, and
tag the commit `vX.Y.Z`.

## Housekeeping

Update `STATUS.md` (and tick `TODO.md`) as part of any change that alters
build, test, version, or deploy state.
