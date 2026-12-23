# Status

*Last updated: 2026-12-23*

| Field | Value |
|:--|:--|
| Phase | building |
| Version | v2.11.0 |
| Build | n/a |
| Tests | none |
| Deployed | https://iso3200.net/drive-challenge/ (`./deploy.sh`, v2.11.0 on 2026-12-23; records API since 2026-10-19) |
| Blocker | none |

## Notes

Fully playable end to end, with chiptune music per season (1P and 2P, all four stages, championship flow), checked in
headless Chrome. Hand play-tested all three cars: the AI was too hard to beat, so it was slowed
(lower skill, slower in bends), the Evo got more top speed and the Viper more
acceleration in rain and snow. Needs another hand play-test; gamepad untested.

Online records (personal bests, top 10 per table) are kept by `api/records.php` in SQLite
on the server, with an admin page for deletes. Tested against PHP 8.3 in Docker: the API
cases (validation, personal bests, renames, rate limit) and a full championship in the
browser that records every table. The live server needs `pdo_sqlite` enabled in cPanel.
Hand play-tested the Lotus and the Lancer Evo: both well balanced. The Viper was
hopeless in the wet (dropped to 12th+ in the first bends), so cars now have an optional wet
cornering rating and the Viper's is 3½. On autopilot it went from never qualifying in rain
or snow (11th–15th) to 5th–9th; the dry stages are unchanged. Re-tested by hand: good.
That left the Viper cornering as well as the Lotus in the wet, so the Lotus's cornering went
from 3 to 3½ (1.3.3). On autopilot it now beats the Viper by about 4 s in rain and snow and
matches it on Autumn; the Viper is still quicker on Summer.
2.0.0 adds morning mist to Autumn and night to Summer (from 2.0.1 a night that turns to day
over the second lap) (visibility only; the computer
drivers and the clock allow 5% for it) and starts the online records again. On autopilot
nobody runs out of time and the 85%-skill finishes are as before; needs hand play-testing.
MIT licensed.

Players can be renamed on the car-select screen. Each profile is a UUID plus a name, kept in
`localStorage`, and championship points are keyed by the UUID. The rename flow (typing, the
letter picker, the name rules, persistence) and id-keyed standings were checked headlessly;
the gamepad letter picker hasn't been tried on real hardware.

2.2.0 brings Super Road Race's phone controls: always flat out, a thumb on either half
steers at 0.765 of full lock, automatic gears, tap menus. A headless sim (autopilot's line,
throttle pinned, no brakes, steering only left/straight/right) runs every stage and car with
no time off the road and laps about 1% quicker than the autopilot, so no bend needs braking
and the record minimums stay safe. The whole phone flow (title, controls, car select, name
via the hidden field, stage card, grid, steering, pause, out of time, records) was checked in
headless Chrome with `?phone`; played on a real Android phone (Motorola moto e13, 2026-11-29: menu buttons big enough, steering at 0.765 feels right, the turn-sideways overlay shows; a full evening of championship races on it, competitive with the desktop); iOS not yet tried. Phone title has SOUND and
MUSIC buttons; touch-driven records carry a phone mark (`touch` column, migrated in place
on an existing database; tested against PHP 8.3 in Docker with a pre-2.2.0 database).

2.3.0 joins the site's Profile page (`../players`): player 1 is the site's player
(`iso3200.player`), `api/players.php` answers the panel (profile, merge, rename, year, and the
MCP reads), and the public records stopped carrying UUIDs. Tested on a local copy of the whole
site (panel, Super On-and-Off Road, this game, with the 24 Oct records backup) in PHP 8.3 Docker
and headless Chrome: the one-time adopt with and without a site player and in a new browser,
retired UUIDs refused, panel merges keeping the better time per table, renames both ways, a
link-code join across both games, the Profile page, Telegram /me and /records (mock bot), and
every MCP tool for this game. The live database was backed up first to
`api/data/backups/records-2026-11-29-pre-v2.3.0.sqlite` and Filen (`drive-challenge/backups/`).

2.4.0 adds the race log (`races`, `unfinished`, `times`; step 2 of the Profile page): race
counts, laps, driving time and last races on the Profile page, the Monday summary, Telegram
record-taken messages, activity, the week and the year-end Wrapped. Tested on a local copy of
this game and the panel (PHP 8.3 Docker, a copy of the live database migrated in place, a
mock Telegram): 43 API cases (logging, validation, retired UUIDs, notices in time and points,
profile, weekly, week, activity, year, merge), the Monday summary and the Wrapped's bot lines,
every MCP tool, the Profile page and the Wrapped's slides in headless Chrome, and the game
itself sending a finished race, a quit, an out-of-time retry, a closed tab (beacon) and a quit
on the grid (nothing).

2.4.2 redesigns the records admin (tabs for Players, each season and the Championship; the
game's colours, light and dark). Checked in PHP 8.3 Docker and headless Chrome on copies of
the 29 Nov backup (with made-up races) and the live database (backed up first to
`api/data/backups/records-2026-12-01-pre-v2.4.2.sqlite` and Filen): every tab, login, both
deletes, desktop and phone widths.

2.5.0 adds five cars (four won with championship wins, counted on the server with a head
start for earlier champions; the Scoupe for two players) and makes two-player a head-to-head
race with no computer cars or records. Balance on autopilot (85%, from the back): every won
car qualifies on every stage (A610 ≈ Lotus, 300ZX a little behind, 968 best on snow, 348
strongest); none beats the fastest existing lap or race, so `MIN_LAP`/`MIN_RACE` stand. The
Scoupe's dry acceleration went to 2½ (with 1 it reached Autumn's first checkpoint with 0.1 s
left). Tested in PHP 8.3 Docker on a copy of the live database (the head-start migration:
6 of 8 players) and headless Chrome: the API cases (wins, refused wins, the Scoupe kept off the
tables, two-player races, merges carrying wins), the Profile totals, activity and the Wrapped
counting two-player laps, the car select (locked, two players only), the two-player stage
card, race and results, the championship's end with a new car, and the admin. Needs a hand
play-test.

2.6.0 adds a single race for one player (SEASON / RACE on the title menu; the stage card
picks the season). It is the championship stage's race without points, so its times go on
the same records, from any car the player has, the Scoupe too (the server now takes the
Scoupe's laps, races and race log; championship totals still only the championship cars).
Checked in headless Chrome: the title slider (desktop and phone), the car select (Scoupe open
in RACE, locked in SEASON), the season picker, a Scoupe race on autopilot to the results
(18th; lap, race and race log sent, with `mode: race`) and back for a rematch; the HIGH
SCORES menu (desktop and phone). In PHP 8.3 Docker on a copy of the live database (the
1 Dec pre-2.5.0 backup): the `mode` columns added (old rows: `season`), single-race and
championship times stored with their mode, a Scoupe time refused from the championship, a
championship or an unknown mode in a single race refused (400), the high scores unchanged
(no mode in the rows), a merge keeping the mode, and the admin (Game admin, Single tags). Also in 2.6.0: a blinking SHIFT
light for manual gears (90% of the revs, red at 97%), the moon setting at Summer's dawn,
power in HP for every car. Live database backed up first
(`api/data/backups/records-2026-12-01-pre-v2.6.0.sqlite` and Filen); the `mode` migration
dry-run on it was clean. Needs a hand play-test (a single race, the shift light).

2.7.0 adds the Peugeot 106 Rallye (single races and two players, like the Scoupe) and gives
half a single race's computer drivers the small cars. Balance on autopilot: alone at 85% the
106 reaches every checkpoint with 7–11 s to spare (the Scoupe 6.5–10.4 s), about even with
the Scoupe over a race; in a single race the small cars finish 11th–13th at 85% (8th–11th at
100%), the Lotus 2nd–4th. Checked in headless Chrome: the sprite (poses, brake lights,
paints), the car select, and the rosters (the championship's unchanged). Live database backed up first (`api/data/backups/records-2026-12-01-pre-v2.7.0.sqlite` and Filen). Needs a hand play-test.

2.8.0 matches a single race's field to the player's car on the track (`matchField`, `PACE`:
each car's solo race time per season at 85%, re-measured with `measurePace()`) and adds a
two-player RACE with a full grid matched to both cars beside HEAD TO HEAD. No server change
(a two-player race logs as a duel, with the place between the two of them). Balance on
autopilot (headless Node, 5 fields per car and season): at 85% every car finishes about
4th–11th, at 100% mostly on the podium, nobody out of time; two players in a Scoupe and a
106 finish 4th–11th, a Viper and a Scoupe together 2nd–10th and 13th–18th. Checked in
headless Chrome: the title (both modes), the stage card, a two-player full-grid race to the
results and the score. Needs a hand play-test.

2.9.0–2.9.2 (2026-12-10/11): YOUR 2026! on the title menu (7 December to the end of January)
opens the Profile page's Wrapped; two players choose their cars on the side they sit (WASD
left, arrows right); the red Lotus icon (favicons, home screen; `tools/icon.html`); the admin's
text in Big Shoulders. The Wrapped's Drive Challenge look (wash from the bottom, Big Shoulders,
the Lotus on the card) is in the Profile repo. All hand-tested by the user on the live site,
with a two-player HEAD TO HEAD race. 2.8.0 hand-tested too (2026-12-11): single races and the
championship work, every car in the championship, the Scoupe and the 106 in single races. Still
untested by hand: a two-player RACE (full grid), and the Scoupe and the 106 in two-player.

2.9.3 (admin only): the latest races as a browser widget, relative dates, deletes that ask first.
Tested on a copy in PHP 8.3 Docker and headless Chrome: the widget at 330 and 620 px with and
without Vivaldi's colours, its refresh and sign-in (a changed cookie opens nothing, logging out
ends it), dates across midnight and both clock changes, and every delete, cancelled and confirmed.
Live database backed up first (`api/data/backups/records-2026-12-14-pre-v2.9.3.sqlite` and Filen).
The widget works in Vivaldi (2026-12-14).

Two-player play-test by hand (2026-12-22): a RACE (Lotus and Porsche) is good fun; HEAD TO HEAD
(two Evos) was mostly luck in the first seconds. 2.10.0 answers that: a slipstream in HEAD TO
HEAD only, no shove for the car ahead there, and rubbing slows both players (it slowed only
player 1, in both modes). On autopilot (headless Node, two equal cars, the second put 0.5, 1.5 or
2.5 s behind; Evo and Lotus, every season) the one behind got past in 22 of 24 races, before in
none; at 95% skill from 1 s behind in 2 of 4, at 90% in none, so driving still decides.
One-player races with a full grid come out identical to 2.9.3 on every season. HUD label
checked in headless Chrome. Needs a hand play-test by two players.

2.11.0: The Ring, a hand-laid track outside the championship. Alone on
autopilot at 85% a race takes 194–201 s in the championship cars (968, 348, Esprit, A610, Viper,
300ZX, Evo in that order), 227 s in the 106 and 232 s in the Scoupe, which reach every checkpoint
with 6.6 s or more to spare. With a full matched grid (4 races a car) they finish 5th–12th at 85%
and 2nd–9th at 100% (the Viper 8th–12th). The four seasons' courses and races come out identical
to 2.10.0. The API, admin and Wrapped were tested on a copy in PHP 8.3 Docker, the screens in
headless Chrome. It takes about 40% longer to draw than Spring in software rendering: try it on
the phone. The Profile page's MCP text for it (`../players`, branch `drive-challenge-ring`) isn't deployed yet: it waits for that repo's TelegramKit change. Also a gentle
slipstream for the players behind any car (`DRAFT.FIELD`; HEAD TO HEAD drives exactly as in
2.10.0). On autopilot in the Lotus (one race a track) it gains 1–4 places at 85% and 1.3–4.1 s a
race; twice as strong mostly won outright, so the gentle one it is. The user drove a Scoupe
race on The Ring with it (2026-12-23): good. The high scores are kept, by the user's choice. Live database backed up first
(`api/data/backups/records-2026-12-23-pre-v2.11.0.sqlite` and Filen).
