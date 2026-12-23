# Drive Challenge

A pseudo-3D arcade racer in the spirit of *Lotus III: The Ultimate Challenge*. Pick an
early-'90s car and race a four-stage championship through the seasons against 19 computer
drivers, winning a new car with each championship, or race a friend head to head on a
split screen.

Plain HTML5 canvas and JavaScript — no build step, no dependencies, no image or sound
files (just one bundled font). All art is drawn in code and all sound is synthesised with Web Audio, including a chiptune
soundtrack with its own tune for each track.

## Play

Open `index.html` in a browser. It also works straight from disk (`file://`), but
serving it is nicer:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

The pixel font, Press Start 2P, is bundled in `fonts/` (SIL Open Font License, see
`fonts/OFL.txt`), so the game makes no requests to other sites.

## Deploy

Copy `index.html`, `css/`, `js/` and `fonts/` to any static web host. Asset links carry a
content hash (`js/race.js?v=fe4a4b3f`) so browsers fetch only the files that changed.
After editing anything in `js/`, `css/` or `fonts/`, refresh the hashes before deploying:

```sh
./stamp.sh          # rewrite the ?v= hashes in index.html and css/style.css
./stamp.sh --check  # exit 1 if any hash is stale
```

The live copy at https://iso3200.net/drive-challenge/ is published with `./deploy.sh`
(`--dry-run` to preview), which runs `isonet-deploy`, a small uploader shared by the projects
on that site, with the settings in `deploy.toml`. It refuses to run with stale hashes, mirrors
the game files and the records API over FTPS, and compares the live files with the local ones.
It never touches the records in `api/data/`, which only the server has.

## Online records

Each race sends the players' best lap and race time to `api/records.php`, and the end of a
championship sends the points total. The server keeps every player's personal best and the
game shows the top 10 of each table under **RECORDS** on the title screen: fastest laps and
race times per track, and championship totals. Records follow the player profile (a UUID
saved in the browser), so a renamed player keeps them. The tables never show the UUIDs.

Player 1 is also the player of the site's Profile page (https://iso3200.net/players/,
shared with Super On-and-Off Road): one name across the games, best times and places per
track and the championship there, devices linked into one profile, and the Telegram bot
and AI apps (MCP) can read them. The first time a browser runs 2.3.0, player 1's records
move onto the site's player (or a new one) and the old UUID retires. Player 2 stays the
game's own. Since 2.4.0 the server also logs the races (finished, or left after GO: the time
driven and laps completed) and every time sent, so the Profile page shows race counts, laps,
driving time and the last races, and the game is in its Monday summary, record-taken
messages and year-end Wrapped.

The endpoint needs PHP 8 with `pdo_sqlite`. It stores everything in `api/data/records.sqlite`,
which `api/data/.htaccess` keeps off the web. Impossible results (faster than the cars can
go, more points than a championship gives) are rejected, and each address can submit 60
times an hour. Bad entries can be removed at `api/admin.php`, whose password hash lives in
`api/data/config.php` on the server (not in git):

```php
<?php return ['admin_hash' => '<password_hash() output>', 'salt' => '<random string>',
    'players_secret' => '<random string, the same as this game\'s key in the Profile page\'s config>',
    'players_notify' => 'https://iso3200.net/players/api/notify.php'];
```

`api/admin.php?view=latest` shows only the latest races, for a browser widget such as
Vivaldi's Webpage widget: it takes the widget's colours, refreshes every minute and stays
signed in for 90 days.

Without `players_secret`, `api/players.php` (the Profile page's side) is switched off; without
`players_notify`, nobody hears on Telegram that their record was taken.

Run as a static site (or from `file://`), the game works without records.

## The cars

| | Top speed | Cornering (dry) | Cornering (wet / snow) | Accel (dry) | Accel (wet / snow) |
|:--|:--:|:--:|:--:|:--:|:--:|
| Lotus Esprit Turbo SE | 4 | 3½ | 3½ | 4 | 3 |
| Mitsubishi Lancer Evolution I | 2 | 5 | 5 | 4 | 5 |
| Dodge Viper RT/10 | 5 | 2 | 3½ | 5 | 1 |
| Renault Alpine A610 Turbo¹ | 4 | 3½ | 3 | 4 | 3½ |
| Nissan 300ZX Twin Turbo² | 4 | 3 | 3 | 4½ | 3½ |
| Porsche 968 Turbo S³ | 3½ | 4 | 4 | 4 | 3 |
| Ferrari 348 tb⁴ | 4½ | 3½ | 3½ | 3½ | 2½ |
| Hyundai Scoupe Turbo⁵ | 1 | 3½ | 4 | 2½ | 1 |
| Peugeot 106 Rallye⁵ | ½ | 4½ | 4½ | 2½ | 1½ |

¹–⁴ Won: each championship you win unlocks the next one (in this order). The server counts
the wins, so the cars follow you to every device you link on the Profile page; anyone with a
championship total from before 2.5.0 starts with the A610. Locked cars show as silhouettes.
Until then the computer drivers race them anyway.
⁵ Single races and two players only. The Scoupe is the slowest car there is, but nimble in
the wet; the 106 is a touch slower still at the top, but handles better than anything bar
the Evo. Their lap and race times go on the records; they never enter the championship.

Cornering decides how much speed a car loses — and how far it drifts wide — whenever it
isn't driving straight. Each car can run an automatic or a manual gearbox; manual shifts
are near-instant, automatic shifts cost a moment of drive; with manual gears a SHIFT light
by the rev counter says when to change up (every gear pulls hardest right up to the limiter).

## The championship

| Stage | Season | Surface | Conditions |
|:--|:--|:--|:--|
| 1 | Autumn — forest roads | dry | morning mist |
| 2 | Winter — mountain pass | snow | |
| 3 | Spring — country lanes | rain | |
| 4 | Summer — coastal highway | dry | night, then dawn |

The dry stages have their own handicap: you can't see far. Autumn's mist comes in banks,
thick enough to hide the next bend, with clearer air between them; Summer starts at night,
by headlights, where the kerbs and the other cars' tail lights show further than the road;
it gets light through the second lap, and the last lap is in daylight.
The computer drivers are a little more careful there too, and the clock allows for it.

Each race is three laps from the back of a 20-car grid. A checkpoint every half lap adds
time to the clock; run out and you're out of the race, but you can retry it (as often as
you like) or give up. Finish in the top 10 to score
points (15-12-10-8-6-5-4-3-2-1) and go through to the next stage.

## The Ring

A track of its own (since 2.11.0), for a single race or two players, not in the
championship: a 3.7 km forest circuit on a sunny day, after the Nürburgring's old
Südschleife. A hairpin behind the start, a long back straight, downhill sweepers and a
twisty climb home, between steel barriers. A barrier won't wreck the car as a tree does,
but it costs you speed. It suits the 968, the 348, the Esprit and the A610; an Evo driven
hard keeps up with them. It has its own high scores.

## The slipstream

Close behind another car and in line with it (up to about 0.8 s), you accelerate harder and
go up to 3% faster: SLIPSTREAM shows at the top. It lasts a moment after you pull out to
pass. It's there for the fun of it, so the computer drivers don't get one. Two players HEAD
TO HEAD have a stronger one, below.

## A single race

On the title screen, left and right turn 1 PLAYER from SEASON (the championship) to RACE. A
single race is one race on the track of your choice (left and right on the stage card),
a season's championship track or The Ring, from the back of 20 cars, for the same records. The
computer drivers' cars are matched to yours on that track: about a third of the field
drives your own model, and the rest cars of a similar pace there, so whatever you pick,
there's close company (a Viper meets fast cars, an Evo more Evos, a small car the small
cars). There are no points. Race it again, or choose another track, as often as you
like. Any car you have can race it, the Scoupe and the 106 too.

## Two players

Two players race on a split screen, one race on the track of your choice (left and right
on the stage card). Left and right on the title's 2 PLAYERS choose how: HEAD TO HEAD, just
the two of you, or RACE, with a full grid of computer cars matched to both of yours (two
small cars get Scoupes and 106s, now and then an Evo). HEAD TO HEAD has a stronger slipstream: stay
close behind the other car and you gain on it, then pull out to pass. There are no records. Then a
rematch, or another track; whoever of you two is ahead wins, and the wins are counted as
you go.

## Controls

| | Player 1 | Player 2 |
|:--|:--|:--|
| Steer | ← → | A D |
| Accelerate | ↑ | W |
| Brake | ↓ | S |
| Gear up | Right Shift or / | E |
| Gear down | . | Q |
| Select | Enter | Space |

In a one-player game either set of keys works. Esc or P pauses. M steps the music and
N the sound effects through high, off, low and mid; the game remembers both.
Gamepads work too: stick or D-pad steers, A / RT accelerates, X / LT brakes, RB / LB
change gear, Start pauses.

On a phone (a touch screen without a gamepad) the car is always flat out on automatic
gears: hold the left or right half of the screen to steer, tap the top to pause. The menus
work with taps and swipes; tap the name on the car-select screen to rename, and SOUND and
MUSIC on the title step the levels. Phones play one player, and records driven by touch
get a little phone after the name. Add `?phone` to the address to try it on a desktop, with the mouse as a thumb.

To rename a player, move up to the name at the top of the car-select panel and press fire.
Type the new name, or pick it a letter at a time: up/down changes a letter, right adds one, left
deletes one. Enter / A saves, Esc / B cancels. A name can be up to 12 characters, and it can't
match a computer driver or the other player. Names are saved in the browser (`localStorage`).

## Licence

MIT (see `LICENSE`). The bundled font is under its own SIL Open Font License (`fonts/OFL.txt`).
