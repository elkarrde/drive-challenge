# Changelog

Versions are `major.minor.build`: major for breaking changes (something players had no
longer carries over, such as a records reset), minor for new features, build for fixes and
balance tweaks. The version is `VERSION` in `js/data.js` and shows on the title screen.

## 2.11.0 — 2026-12-23

- A new track, THE RING, for single races and two players (both ways), not in the
  championship: a forest circuit on a sunny day, inspired by the Nürburgring's Südschleife.
  3.7 km, 13% longer than Summer: a hairpin, a long straight, fast bends downhill and a
  twisty climb home, with kerbs in the bends, sandy banks and chalked words on the road.
- Steel barriers along it: they stop you without a crash, but scraping along one costs speed.
- The Ring has its own tune and its own high scores, and shows up on the title screen.
- A slipstream behind the computer drivers: in single races, the championship and the
  two-player RACE, close behind another car (up to about 0.8 s) you accelerate a little
  harder and go up to 3% faster. Only the players get it: it's there for the fun of it. HEAD
  TO HEAD's own, stronger slipstream is the same as before.
- The four seasons' courses are the same as before. High scores are kept; with the
  slipstream the old times are a little easier to beat.

## 2.10.0 — 2026-12-22

- HEAD TO HEAD has a slipstream: up to about two and a half seconds behind the other car,
  and in line with it, you accelerate harder and go up to 9% faster (SLIPSTREAM shows at
  the top). It fades slowly when you pull out, enough to pass; the leader can move over to
  break it. Before, two players in the same car had nothing to catch up with, and whoever
  led after the first seconds stayed there.
- In HEAD TO HEAD, running into the car ahead no longer pushes it forward.
- Two players rubbing side by side both lose speed. Only player 1 did, in both two-player
  modes.
- One player's races are the same as before. Records are kept.

## 2.9.3 — 2026-12-14

- The admin has a page with only the latest races (`api/admin.php?view=latest`), for a
  browser widget such as Vivaldi's: in the widget's colours, up to date every minute, and
  signed in for 90 days, for that list only.
- The admin's dates say how long ago ("3 hours ago", "yesterday", "12 days ago"), up to 30 days.
- Deletes in the admin ask first and say exactly what goes; deleting everything of a player's
  is in a menu beside Delete. Touch and keys are icons.
- Nothing changes in the game. Records are kept.

## 2.9.2 — 2026-12-11

- The admin's text is in Big Shoulders, as are Drive Challenge's slides in the Wrapped (whose
  big titles are back in the game's pixel font).
- Records are kept.

## 2.9.1 — 2026-12-11

- Two players choose their cars on the side they sit: player 2 (WASD) on the left, player 1
  (the arrows) on the right. They were the other way round.
- The game has an icon, for the browser tab and a phone's home screen: the red Lotus, from
  behind, on the road at dusk. The same is on the Drive Challenge card of the Wrapped.
- Records are kept.

## 2.9.0 — 2026-12-10

- From 7 December to the end of January the title menu has YOUR 2026! (the year just
  played), in green, which opens your year in review, the Wrapped on the Profile page, as in
  Super On-and-Off Road. On a phone it is a slim button under SOUND and MUSIC.
- Records are kept.

## 2.8.1 — 2026-12-10

- The game opened on iso3200.org now goes to iso3200.net. Each domain kept its own player,
  so times set on .org went to a second, unlinked driver (link the two on the Profile page
  to bring them together). The records server answers on both, so a tab left open on .org
  still saves its times.
- Records are kept.

## 2.8.0 — 2026-12-03

- A single race's computer drivers now drive cars matched to yours on that track: about a
  third of the field drives your own model, and the rest the cars whose pace there is close
  to yours. A Viper meets fast cars, a small car the Scoupes and 106s (now and then an Evo on
  a dry stage), and an Evo on Summer, where nothing else is like it, mostly Evos. On
  autopilot every car now finishes about 4th–11th; before, the Lotus made the podium and
  the small cars finished 11th–13th.
- Two players choose how to race: left and right on the title's 2 PLAYERS turn it from
  HEAD TO HEAD (just the two of you, as before) to RACE, a full grid of computer cars
  matched to both your cars. Whoever of you is ahead wins the round; there are still no
  high scores, and the laps and driving time count as before.
- Records are kept.

## 2.7.0 — 2026-12-01

- A new car for single races and two players: the Peugeot 106 Rallye (1993, 1.3 L, 101 HP),
  a touch slower than the Scoupe at the top but the best handling there is after the Evo,
  wet or dry. Over a race the two are about even.
- In a single race, half the computer drivers now race the small cars, the Scoupe and the
  106, spread through the field. A small car has others of its kind to race; the
  championship's field is as it was.
- Records are kept.

## 2.6.0 — 2026-12-01

- A single race for one player: on the title screen, left and right turn 1 PLAYER from
  SEASON (the championship) to RACE (on a phone, the arrows on the big button). Choose the
  season on the stage card, then race it as in the championship: the same track, 19 computer
  cars and the start from the back. There are no points, and you can race again or pick
  another season as often as you like.
- Any car you have can race a single race, the Scoupe too. Its lap and race times go on the
  season's records with everyone else's; it still can't enter the championship. Cars still to
  be won stay locked, and only a championship win opens them.
- The server notes where each time and race came from, the championship or a single race
  (`mode` in `records`, `times`, `races` and `unfinished`; everything before was the
  championship). The high scores mix them as before; the admin tags single races.
- RECORDS on the title menu is now HIGH SCORES (and so is the screen's heading); the phone's
  menu buttons are wider to fit it.
- The admin is "Game admin" now (it was "Records admin").
- A shift light for manual gears: SHIFT blinks by the rev counter a moment before it's
  time to change up, amber at first and red once it's time (where the automatic would
  change up; every gear pulls hardest right up to the limiter, where it stops).
- The cars' power is all in HP (the Evo, the A610, the 300ZX, the 968 and the Scoupe said PS,
  the 348 CV).
- Summer's dawn: the moon sets behind the hills through the second lap as the sun rises,
  instead of hanging in the morning sky.
- Records are kept.

## 2.5.0 — 2026-12-01

- Five more cars, drawn from photos of the real ones: the Renault Alpine A610 Turbo, the
  Nissan 300ZX Twin Turbo, the Porsche 968 Turbo S and the Ferrari 348 tb are won, one with
  each championship you win (in that order), and the Hyundai Scoupe Turbo, the slowest car
  there is but nimble in the wet, is for two players. Locked cars show as silhouettes on the
  car select, with how many wins they take; the computer drivers race them all along.
- The wins are counted on the server, so the cars follow you to every device you link on
  the Profile page. Anyone with a championship total from before this version starts with
  the A610.
- Two players now race head to head: one race on the season of your choice (left and right
  on the stage card), just the two of you, no computer cars and no records; then a rematch
  or another season, with the wins counted. Their laps and driving time count on the
  Profile page.
- The Lotus, the Evo and the Viper, redrawn a little from photos: the Lotus's tall wing and
  amber lamps, the Evo without the rally mud flaps, the Viper's amber lamps.
- The admin shows championships won, cars unlocked and the two-player races.
- Records are kept.

## 2.4.2 — 2026-12-01

- A new look for the records admin (`api/admin.php`), in the title screen's colours with a
  colour per season, light or dark with the system. Tabs: Players (totals, the latest races
  finished or not, races per stage and car, everyone's races, wins, podiums and driving
  time), one per season (lap and race tables side by side, with the top-10 cut), and the
  Championship. The deletes are as before and return to the tab they were made on.
- Nothing changes in the game; records are kept.

## 2.4.1 — 2026-11-29

- A race pauses itself when the window loses focus (another window, tab or app), as in Super
  On-and-Off Road; RESUME, Esc or P carries on.
- No sound while the window is out of focus or the tab hidden, on every screen; it picks up
  where it was once the window is back (as in Super On-and-Off Road).

## 2.4.0 — 2026-11-29

- The server keeps a log of the races: each race a player finishes (its season, car, place
  and time), and each race left after GO (out of time, quit, retried, or the tab closed),
  with the seconds driven and the laps completed. Every time sent is logged too, not only
  each player's best.
- On the Profile page: races, wins, podiums, laps and driving time, per season and in all,
  and the last races (with the car and the place out of 20). The Telegram bot's Monday
  summary now has Drive Challenge's week (new records, your races, wins and personal bests),
  a record or the championship total taken from you is told on Telegram, the year-end
  Wrapped includes the game, and the AI apps (MCP) can read races, activity and the week.
- Races are counted from this version on; best times go back further. No achievements.
- The admin's deletes take the times out of the log too.
- Records are kept.

## 2.3.0 — 2026-11-29

- The game joins the site's Profile page (https://iso3200.net/players/), beside Super
  On-and-Off Road. Player 1 is the site's player: one name across the games (renaming in
  either place reaches both), best laps, race times and places per season and the best
  championship total on the Profile page, devices linked into one profile, and the
  Telegram bot's /me and /records and the AI apps (MCP) can read them. Player 2 stays the
  game's own.
- The first time a browser runs 2.3.0, player 1's records move onto the site's player (or a
  new UUID where the browser has none), and the old UUID is retired.
- The public records no longer carry the players' UUIDs (a UUID is all it takes to post as
  that player, and now to be them on the Profile page); the game's own rows come back marked.
- Names keep when they were chosen, so the newest choice wins across devices and games.
- Records are kept.

## 2.2.0 — 2026-11-29

- Phones: touch controls, as in Super Road Race. The car is always flat out on automatic
  gears; hold the left or right half of the screen to steer (a little gentler than a key),
  with an arrow in each bottom corner that lights up while held. On the grid a thumb revs
  the engine; after GO the car waits for the first touch. Tap the top of the screen to pause.
- Phone menus: big RACE / RECORDS / CONTROLS buttons on the title (one player only), taps
  and swipes on the car select (tap the name to rename it with the phone's keyboard), a
  START button, tap to go on, ◄ BACK in the top-left corner, big buttons on the pause and
  out-of-time panels, and a TURN YOUR PHONE SIDEWAYS notice held upright. Android goes
  full screen when a race starts. `?phone` tries it on a desktop, with the mouse as a thumb.
- Phone title: SOUND and MUSIC buttons step through the levels, as N and M do on a keyboard.
- Records driven on a touch screen get a little phone after the name (and a PHONE key on
  pages that have any); a championship total counts as touch if any of its stages was. The
  server keeps the flag (a new `touch` column, added to the existing table on first use);
  existing records stay as they were.
- A mouse click picks title menu items and moves past the results on a desktop too.

## 2.1.0 — 2026-10-20

- Out of time? A panel offers RETRY RACE (back to the stage card, same stage, points
  untouched) or GIVE UP (results, as before). It's offered when every human in the race has
  run out of time; in a two-player game with the other player still going, the championship
  carries on with them. A best lap set before the clock ran out still goes to the records.

## 2.0.1 — 2026-10-20

- Summer: the night now ends. The first lap is at night; through the second lap the sky
  turns pink and orange, the sun rises over the hills and the stars fade; the last lap is
  in daylight. Each driver's sky follows their own lap.
- The computer drivers' and the clock's 5% allowance on Summer now fades out with the dark.
- The car-select screen's hills are daylight again (2.0.0 drew them dark).

## 2.0.0 — 2026-10-19

- Autumn is raced in morning mist: fog banks thick enough to hide the next bend, with
  clearer air between them. Cars ahead fade to grey, with their tail lights showing first.
- Summer is raced at night: stars and a moon, headlights that light the road just ahead,
  kerbs and lane lines that catch the light further out, and the field's tail lights.
- On both, the computer drivers aim 5% slower and the clock allows 5% more time.
- Online records start again (records version 2): Autumn and Summer times were set in
  daylight.

## 1.3.3 — 2026-10-19

- Lotus: cornering 3½ (was 3), dry and wet. Since 1.3.0 the Viper cornered as well as the
  Lotus in rain and snow. On autopilot the Lotus is now about 4 s quicker than the Viper in
  the wet and level with it on Autumn; the Viper is still quicker on Summer.
- The records server's fastest plausible times were re-measured for the quicker Lotus.
  Existing records stay.

## 1.3.2 — 2026-10-19

- M now steps the music and N the sound effects (they were the other way round).
- Fixed: changing the music level while a song played stopped the game (the level shared its
  name with the song's beat counter).
- Fixed: "phantom" cars, standing still on the track and passing through you. They were left
  behind by a race that ended early, such as the demo behind the title screen.

## 1.3.1 — 2026-10-19

- Sound levels: M steps the sound effects (engines and effects) and N the music through
  high, off, low and mid, each on its own (high is the old full volume). M no longer silences
  the music. The levels are remembered; a saved "music off" carries over.

## 1.3.0 — 2026-10-19

- Cars can corner differently on rain and snow (`cornerWet`). The Viper's wet cornering is now
  3½ (was 2, as in the dry): it used to drop out of the top 10 in the first bends and never
  qualified in the wet.
- The car-select screen shows five ratings: top speed, cornering dry and wet, acceleration dry
  and wet. Half ratings show as half blocks.
- The version is shown on the title screen.

## 1.2.1 — 2026-10-19

- Records admin: sessions are kept in `api/data/sessions`, as the host's default session
  directory didn't keep them and the login never worked.

## 1.2.0 — 2026-10-19

- Online records: fastest laps and race times per season, and championship totals, kept as
  personal bests on the server (PHP + SQLite). RECORDS on the title screen; new top-10 places
  flash on the results screen; admin page for deletes.
- MIT licence.

## 1.1.2 — 2026-10-19

- Fix: checking a player name before the profiles were loaded could throw.

## 1.1.1 — 2026-10-19

- Controls screen: the last row no longer overlaps the notes below it.

## 1.1.0 — 2026-10-19

- Players can be renamed (keyboard or letter picker); names are saved in the browser.
  Championship points are kept by profile UUID.

## 1.0.0 — 2026-10-17

- First release: pseudo-3D renderer, three cars, four seasons, 20-car field, checkpoint
  timing, championship, two-player split screen, chiptune music, bundled font, versioned
  asset links, `deploy.sh`.
