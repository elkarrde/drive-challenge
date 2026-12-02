# Future Planning

Ideas and directions for future development. Not committed to, not prioritised —
just captured so they aren't forgotten.

## More small cars (noted 2026-12-01)

More low-end company for the Scoupe and the 106 (`champ: false`: single races and two
players, half a single race's field): a Škoda Favorit, and a Lada Samara or a Moskvitch
Aleko, or both. That's the car list settled for now: no further car ideas until these are
in. After 2.7.0 the user finished 7th in the 106 and 8th in the Scoupe in single races.

## More tracks (noted 2026-12-02)

The next big thing after the small cars. The championship stays as it is.

**Sooner:** a few tracks for single races and two players only, outside the championship.
They would work the way the small cars do: a `champ: false` entry next to `SEASONS`, which
the stage card's season picker also offers. Ideas:

1. **The Ring.** Inspired by the Nürburgring Nordschleife: forest scenery, a long lap, and a
   balance of bends and straights, with crests. It should suit the middle of the field:
   the A610, 968, 300ZX and Lotus at the front, the Viper losing time in the bends and the
   Evo on the straights.
2. **A rally loop.** WRC-style, but closed, tight and twisty, with no straight long enough
   for top speed to count. Perhaps a loose surface (gravel, a new `SURFACES` entry with its
   own grip and pace). Cornering wins here: the Evo, and the 106 and the Scoupe could really
   race on it.
3. **A fast track.** Long straights and fast sweepers. The Viper should be best, with the
   348, Lotus, A610 and 300ZX pushing it hard.

The generator's `curvy` / `hilly` / `straights` knobs and a seed give each track its
character. Autopilot runs on every car and track check that the right cars come out on top,
as in the Balance section of CLAUDE.md.

**What it touches:**
- The server: `SEASONS`, `SEASON_NAMES` and the blurbs, `SEASON_LAP_M`, and `MIN_LAP` /
  `MIN_RACE` in `api/lib.php`. The minimums are measured on autopilot (80% of the best).
  The championship cars need a rule saying these tracks are never in a championship.
- Each track gets its own lap and race boards in the high scores.
- The Profile page and MCP (`tracks`, `board`, `records`, the Wrapped) describe the game as
  four seasons, so `../players` needs a look too.
- The field's cars (agreed 2026-12-02): in a single race the mix should depend on the
  track, so the small cars aren't just in the way on the fast track. Above all, it should
  depend on the car the player chose. Someone in the Ferrari would face similarly fast
  cars, and someone in the Lancer Evo more Evos, so there is close company whatever the
  pick. (Today `makeRoster(rng, true)` gives every other computer driver a small car,
  whatever the track or the player's car.)

**Later:** rename the championship to "4 Seasons Championship" to make room for others,
built from the new tracks. That would mean championship totals per championship (the
`championship` board keyed by an id), and a decision on whether wins in any championship
count towards the cars.

Time Attack (the planned third 1 PLAYER mode) would use the new tracks too.

## Course editor / RECS

Lotus III's "RECS" let players generate courses from a few sliders. `Track` is already
driven by `curvy` / `hilly` / `straights` and a seed, so a setup screen exposing those
would get most of the way there.

## More weather

Wind gusts that push the car, a wet-to-dry track. (Mist and night are in since 2.0.0.)
