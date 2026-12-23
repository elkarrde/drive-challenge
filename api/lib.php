<?php
// ---------------------------------------------------------------------------
// Shared by records.php and admin.php: storage, the rules a record must pass,
// and the tables the game shows. Records are personal bests: one row per
// player (profile UUID) per table, replaced only by a better result.
// ---------------------------------------------------------------------------
declare(strict_types=1);

// Bump together with RECORDS_VERSION in js/data.js when a physics or timing
// change makes old times unfair; older tables stay in the file but are hidden.
const RECORDS_VERSION = 2;

// The championship's four stages, and every track there is: since 2.11.0 also
// The Ring, for single races and two players only (EXTRA_TRACKS in
// js/data.js). A track's id is the `season` of the tables and the POST.
const CHAMP_SEASONS = ['autumn', 'winter', 'spring', 'summer'];
const SEASONS = ['autumn', 'winter', 'spring', 'summer', 'ring'];
const SEASON_NAMES = ['autumn' => 'Autumn', 'winter' => 'Winter', 'spring' => 'Spring', 'summer' => 'Summer', 'ring' => 'The Ring'];
const SEASON_ABOUT = [
    'autumn' => 'Forest roads in morning mist; dry tarmac.',
    'winter' => 'A mountain pass on snow.',
    'spring' => 'Country lanes in the rain.',
    'summer' => 'A coastal highway: night on the first lap, dawn through the second, day on the last; dry tarmac.',
    'ring' => 'A forest circuit with barriers, long bends and a long straight, on a sunny day; dry tarmac. Single races and two players only, not in the championship.',
];
const CAR_NAMES = ['lotus' => 'Lotus Esprit Turbo SE', 'evo' => 'Mitsubishi Lancer Evolution I', 'viper' => 'Dodge Viper RT/10',
    'alpine' => 'Renault Alpine A610 Turbo', 'zx' => 'Nissan 300ZX Twin Turbo', 'porsche' => 'Porsche 968 Turbo S',
    'ferrari' => 'Ferrari 348 tb', 'scoupe' => 'Hyundai Scoupe Turbo', 'p106' => 'Peugeot 106 Rallye'];
const BOARD_KINDS = ['lap' => 'Best lap', 'race' => 'Race'];
const CARS = ['lotus', 'evo', 'viper', 'alpine', 'zx', 'porsche', 'ferrari', 'scoupe', 'p106'];
// The cars of the championship (and so of its totals): all but the Scoupe
// and the 106 (since 2.7.0), which race two players and single races only (since 2.5.0; `champ: false`
// in js/data.js). Lap and race times take every car (single races, 2.6.0).
const CHAMP_CARS = ['lotus', 'evo', 'viper', 'alpine', 'zx', 'porsche', 'ferrari'];
// Where a time came from (since 2.6.0): the championship (`season`) or a
// single race (`race`); Time Attack is to be a third. Kept with every time,
// best and race in the log, and never shown apart: the tables mix them.
const MODES = ['season', 'race'];
const TOP = 10;
const MAX_POINTS = 60;            // four stages × 15
const NAME_MAX = 12;
const RATE_LIMIT = 60;            // submissions per address per hour
const FIELD_SIZE = 20;            // cars in a race (js/data.js)
const LAPS = 3;                   // laps in a race (js/data.js)
// Races left unfinished (since 2.4.0): reports per address per hour, apart
// from RATE_LIMIT, so a run of retries never costs a finished race its times.
const UNFINISHED_LIMIT = 120;
// Each season's lap in metres (Track.length / (3.6 × KMH) in js/), for the
// distance driven in the year in review (wrapped.php). Change with the tracks.
const SEASON_LAP_M = ['autumn' => 2799, 'winter' => 2607, 'spring' => 2875, 'summer' => 3271, 'ring' => 3711];
// Days and weeks (from Monday) as the players live them.
const LOCAL_TZ = 'Europe/Zagreb';
// The tables as the Profile page's messages name them.
const BOARD_NAMES = ['lap' => 'lap record', 'race' => 'race record', 'champ' => 'championship record'];

// Anything quicker is treated as a cheat. 80% of the autopilot's best with full
// skill (it drives cleanly but not perfectly), and above the flat-out lap time,
// which no lap can beat.
const MIN_LAP = ['autumn' => 35, 'winter' => 34, 'spring' => 37, 'summer' => 39, 'ring' => 49];
const MIN_RACE = ['autumn' => 113, 'winter' => 108, 'spring' => 117, 'summer' => 126, 'ring' => 151];
const MAX_TIME = 1800;

// Computer drivers' names can't be used by players (as in js/data.js).
const AI_DRIVERS = [
    'N. HAWKES', 'A. MORETTI', 'K. TANAKA', 'S. LINDQVIST', 'P. DUVAL',
    'M. KOVAC', 'J. REYES', 'T. BRANDT', 'L. ESPOSITO', 'E. VIRTANEN',
    'C. BLAKE', 'D. NOVAK', 'F. ALMEIDA', 'G. HARTMANN', 'I. SATO',
    'O. JANSSEN', 'V. PETROV', 'Y. MARCHAND', 'B. OKAFOR',
];

const DATA_DIR = __DIR__ . '/data';

// data/config.php (not in git) returns ['admin_hash' => …, 'salt' => …].
function config(): array
{
    $file = DATA_DIR . '/config.php';
    return is_file($file) ? (require $file) : [];
}

function db(): PDO
{
    $db = new PDO('sqlite:' . DATA_DIR . '/records.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $db->exec('PRAGMA busy_timeout = 3000');
    // named: when the player chose the name (ms; null: never said), so the
    // newest choice wins across devices and games (take_name).
    $db->exec('CREATE TABLE IF NOT EXISTS players (uuid TEXT PRIMARY KEY, name TEXT NOT NULL, updated TEXT NOT NULL, named INTEGER)');
    // A player merged into another (kind merge: by the Profile page; the old
    // UUID answers as the new one) or retired (kind adopt: the game's own
    // player 1 from before 2.3.0, moved onto the site's player; it was shown in
    // the public tables then, so it is good for nothing now).
    $db->exec('CREATE TABLE IF NOT EXISTS aliases (old TEXT PRIMARY KEY, new TEXT NOT NULL, kind TEXT NOT NULL, created TEXT NOT NULL)');
    $db->exec('CREATE TABLE IF NOT EXISTS records (
        id INTEGER PRIMARY KEY,
        version INTEGER NOT NULL,
        kind TEXT NOT NULL,            -- lap | race | champ
        season TEXT NOT NULL,          -- empty for champ
        uuid TEXT NOT NULL,
        car TEXT NOT NULL,
        value REAL NOT NULL,           -- seconds, or points for champ
        created TEXT NOT NULL,
        touch INTEGER NOT NULL DEFAULT 0, -- driven on a touch screen
        UNIQUE (version, kind, season, uuid))');
    // Tables from before 2.2.0 get the touch column.
    $cols = array_column($db->query('PRAGMA table_info(records)')->fetchAll(), 'name');
    if (!in_array('touch', $cols, true)) $db->exec('ALTER TABLE records ADD COLUMN touch INTEGER NOT NULL DEFAULT 0');
    $db->exec('CREATE TABLE IF NOT EXISTS hits (ip TEXT NOT NULL, t INTEGER NOT NULL)');
    // Tables from before 2.3.0 get the named column.
    $cols = array_column($db->query('PRAGMA table_info(players)')->fetchAll(), 'name');
    if (!in_array('named', $cols, true)) $db->exec('ALTER TABLE players ADD COLUMN named INTEGER');
    // The race log (since 2.4.0), for the Profile page's race counts, last
    // races, Monday summary, activity and year in review. One row per race a
    // player finished (crossed the line: place 1..20, whatever it scored),
    // and one per race left unfinished after GO (out of time, quit, retried,
    // the tab closed): how long they drove and the laps they completed.
    $db->exec('CREATE TABLE IF NOT EXISTS races (
        id INTEGER PRIMARY KEY,
        uuid TEXT NOT NULL,
        season TEXT NOT NULL,
        car TEXT NOT NULL,
        place INTEGER NOT NULL,        -- 1..FIELD_SIZE
        time REAL NOT NULL,            -- seconds, GO to the line
        laps INTEGER NOT NULL,
        touch INTEGER NOT NULL,        -- driven on a touch screen
        created TEXT NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS races_uuid ON races (uuid, id)');
    $db->exec('CREATE TABLE IF NOT EXISTS unfinished (
        id INTEGER PRIMARY KEY,
        uuid TEXT NOT NULL,
        season TEXT NOT NULL,
        car TEXT NOT NULL,
        time REAL NOT NULL,            -- seconds driven since GO
        laps INTEGER NOT NULL,         -- laps completed
        created TEXT NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS unfinished_uuid ON unfinished (uuid)');
    // Every time sent (since 2.4.0), not only each player's best: personal
    // bests in a week, who held which record when. It starts with the
    // personal bests the records table holds.
    $fresh = !$db->query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'times'")->fetchColumn();
    $db->exec('CREATE TABLE IF NOT EXISTS times (
        id INTEGER PRIMARY KEY,
        version INTEGER NOT NULL,
        kind TEXT NOT NULL,            -- lap | race | champ
        season TEXT NOT NULL,          -- empty for champ
        uuid TEXT NOT NULL,
        value REAL NOT NULL,           -- seconds, or points for champ
        touch INTEGER NOT NULL,
        created TEXT NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS times_board ON times (version, kind, season, created)');
    $db->exec('CREATE INDEX IF NOT EXISTS times_uuid ON times (uuid)');
    if ($fresh) {
        $db->exec('INSERT INTO times (version, kind, season, uuid, value, touch, created)
            SELECT version, kind, season, uuid, value, touch, created FROM records ORDER BY created, id');
    }
    // Since 2.5.0: every one-player championship that ended (completed: all
    // four stages raced; else knocked out), whose wins unlock cars (wins()).
    $db->exec('CREATE TABLE IF NOT EXISTS championships (
        id INTEGER PRIMARY KEY,
        uuid TEXT NOT NULL,
        car TEXT NOT NULL,
        place INTEGER NOT NULL,        -- 1..FIELD_SIZE in the final standings
        points INTEGER NOT NULL,
        completed INTEGER NOT NULL,
        touch INTEGER NOT NULL,
        created TEXT NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS championships_uuid ON championships (uuid)');
    // Two-player races (since 2.5.0, no computer cars, no records): kept for
    // the laps and driving time only. place: 1 or 2, or null when not finished.
    $db->exec('CREATE TABLE IF NOT EXISTS duels (
        id INTEGER PRIMARY KEY,
        uuid TEXT NOT NULL,
        season TEXT NOT NULL,
        car TEXT NOT NULL,
        place INTEGER,
        time REAL NOT NULL,            -- seconds driven since GO
        laps INTEGER NOT NULL,         -- laps completed
        touch INTEGER NOT NULL,
        created TEXT NOT NULL)');
    $db->exec('CREATE INDEX IF NOT EXISTS duels_uuid ON duels (uuid)');
    // Everyone on a championship table before 2.5.0 starts with one win's car
    // unlocked; filled once, when the table is made (that is, at the deploy).
    $fresh = !$db->query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'head_start'")->fetchColumn();
    $db->exec('CREATE TABLE IF NOT EXISTS head_start (uuid TEXT PRIMARY KEY, created TEXT NOT NULL)');
    if ($fresh) {
        $db->exec("INSERT OR IGNORE INTO head_start (uuid, created) SELECT uuid, MIN(created) FROM times WHERE kind = 'champ' GROUP BY uuid");
    }
    // Since 2.6.0 each time, best and race says where it came from (MODES);
    // everything before was the championship.
    foreach (['records', 'times', 'races', 'unfinished'] as $t) {
        $cols = array_column($db->query("PRAGMA table_info($t)")->fetchAll(), 'name');
        if (!in_array('mode', $cols, true)) $db->exec("ALTER TABLE $t ADD COLUMN mode TEXT NOT NULL DEFAULT 'season'");
    }
    return $db;
}

// Lower is better for times, higher for championship points.
function better(string $kind): string
{
    return $kind === 'champ' ? 'DESC' : 'ASC';
}

// Every table the game shows: [kind, season] pairs.
function tables(): array
{
    $out = [];
    foreach (SEASONS as $s) {
        $out[] = ['lap', $s];
        $out[] = ['race', $s];
    }
    $out[] = ['champ', ''];
    return $out;
}

function top(PDO $db, string $kind, string $season, int $limit = TOP): array
{
    $q = $db->prepare('SELECT r.id, r.uuid, p.name, r.car, r.value, r.touch, substr(r.created, 1, 10) AS date
        FROM records r JOIN players p ON p.uuid = r.uuid
        WHERE r.version = ? AND r.kind = ? AND r.season = ?
        ORDER BY r.value ' . better($kind) . ', r.created ASC LIMIT ' . $limit);
    $q->execute([RECORDS_VERSION, $kind, $season]);
    return $q->fetchAll();
}

// Upper-case, allowed characters only, single spaces, trimmed, clipped
// (the same rules as Profiles.clean in js/profiles.js).
function clean_name(string $name): string
{
    $up = strtoupper($name);
    $up = preg_replace("/[^A-Z0-9 .'\\-]/", '', $up);
    return substr(trim(preg_replace('/ +/', ' ', $up)), 0, NAME_MAX);
}

// Why an entry can't be recorded, or null when it can. mode: where it came
// from (MODES); the championship takes its cars and stages only, and its
// totals come from nowhere else.
function entry_problem(array $e, string $mode = 'season'): ?string
{
    $kind = $e['kind'] ?? null;
    $season = $e['season'] ?? '';
    $car = $e['car'] ?? null;
    $value = $e['value'] ?? null;
    if (!in_array($car, $mode === 'season' ? CHAMP_CARS : CARS, true)) return 'unknown car';
    if ($kind === 'champ' && $mode !== 'season') return 'not a championship';
    if (!is_int($value) && !is_float($value)) return 'bad value';
    if ($kind === 'champ') {
        if ($season !== '') return 'bad season';
        if ($value < 0 || $value > MAX_POINTS || floor($value) != $value) return 'impossible points';
        return null;
    }
    if (!in_array($kind, ['lap', 'race'], true)) return 'unknown kind';
    if (!in_array($season, $mode === 'season' ? CHAMP_SEASONS : SEASONS, true)) return 'unknown season';
    $min = $kind === 'lap' ? MIN_LAP[$season] : MIN_RACE[$season];
    if ($value < $min || $value > MAX_TIME) return 'impossible time';
    return null;
}

function json_out(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
}

function valid_uuid($s): bool
{
    return is_string($s) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $s) === 1;
}

// A rough per-address rate limit (hits): true when $ip may go on, and counts it.
function rate_ok(PDO $db, string $ip, int $now, int $limit = RATE_LIMIT): bool
{
    $db->prepare('DELETE FROM hits WHERE t < ?')->execute([$now - 3600]);
    $q = $db->prepare('SELECT COUNT(*) FROM hits WHERE ip = ?');
    $q->execute([$ip]);
    if ((int)$q->fetchColumn() >= $limit) return false;
    $db->prepare('INSERT INTO hits (ip, t) VALUES (?, ?)')->execute([$ip, $now]);
    return true;
}

function address_hash(): string
{
    return hash('sha256', (config()['salt'] ?? 'drive-challenge') . ($_SERVER['REMOTE_ADDR'] ?? ''));
}

// ---- players across the site (the Profile page, iso3200.net/players/) -------

// The player a UUID is now: itself, or the one the Profile page merged it into.
function resolve_player(PDO $db, string $uuid): string
{
    $q = $db->prepare("SELECT new FROM aliases WHERE old = ? AND kind = 'merge'");
    $q->execute([$uuid]);
    return $q->fetchColumn() ?: $uuid;
}

// A pre-2.3.0 player 1 moved onto the site's player: it takes no more records.
function retired(PDO $db, string $uuid): bool
{
    $q = $db->prepare("SELECT 1 FROM aliases WHERE old = ? AND kind = 'adopt'");
    $q->execute([$uuid]);
    return (bool)$q->fetchColumn();
}

// Keep the name a game sent, or the one chosen later elsewhere. `named` is
// when the player chose it (ms; 0 or null: never, or a game from before
// 2.3.0, whose name counts only while nobody has chosen one), never later
// than now. (As take_name() in Super On-and-Off Road.)
function take_name(PDO $db, string $uuid, string $name, $named, string $stamp): void
{
    $named = is_int($named) && $named > 0 ? min($named, (int)(microtime(true) * 1000)) : null;
    $db->prepare('INSERT INTO players (uuid, name, updated, named) VALUES (?, ?, ?, ?)
        ON CONFLICT (uuid) DO UPDATE SET updated = excluded.updated,
            name = CASE WHEN (excluded.named IS NOT NULL AND (players.named IS NULL OR excluded.named > players.named))
                OR (excluded.named IS NULL AND players.named IS NULL) THEN excluded.name ELSE players.name END,
            named = CASE WHEN excluded.named IS NOT NULL AND (players.named IS NULL OR excluded.named > players.named)
                THEN excluded.named ELSE players.named END')
        ->execute([$uuid, $name, $stamp, $named]);
}

// Move everything of player $from onto player $to: the better personal best
// per table; the name stays $to's (or $from's, if $to has none). $from becomes
// an alias of $to: kind merge (the Profile page: it answers as $to) or adopt
// (the game's own player 1 moving onto the site's: retired). Safe to repeat.
function merge_player(PDO $db, string $from, string $to, string $kind, string $stamp): void
{
    $from = resolve_player($db, $from);
    $to = resolve_player($db, $to);
    if ($from === $to) return;
    $db->beginTransaction();
    try {
        // Whatever pointed at $from points at $to now.
        $db->prepare('UPDATE aliases SET new = ? WHERE new = ?')->execute([$to, $from]);
        $db->prepare('INSERT INTO aliases (old, new, kind, created) VALUES (?, ?, ?, ?)
            ON CONFLICT (old) DO UPDATE SET new = excluded.new, kind = excluded.kind')->execute([$from, $to, $kind, $stamp]);
        $db->prepare("DELETE FROM aliases WHERE old = ? AND kind = 'merge'")->execute([$to]);
        // Personal bests: $from's where it's better (or $to has none), then drop $from's.
        foreach (['ASC' => '<', 'DESC' => '>'] as $order => $cmp) {
            $kinds = $order === 'ASC' ? "('lap', 'race')" : "('champ')";
            $db->prepare("INSERT INTO records (version, kind, season, uuid, car, value, created, touch, mode)
                SELECT version, kind, season, ?, car, value, created, touch, mode FROM records f WHERE f.uuid = ? AND f.kind IN $kinds
                ON CONFLICT (version, kind, season, uuid) DO UPDATE SET car = excluded.car, value = excluded.value,
                    created = excluded.created, touch = excluded.touch, mode = excluded.mode
                WHERE excluded.value $cmp records.value")->execute([$to, $from]);
        }
        $db->prepare('DELETE FROM records WHERE uuid = ?')->execute([$from]);
        // The race log goes along whole, and the championships with it.
        foreach (['races', 'unfinished', 'times', 'championships', 'duels'] as $t) $db->prepare("UPDATE $t SET uuid = ? WHERE uuid = ?")->execute([$to, $from]);
        $db->prepare('INSERT OR IGNORE INTO head_start (uuid, created) SELECT ?, created FROM head_start WHERE uuid = ?')->execute([$to, $from]);
        $db->prepare('DELETE FROM head_start WHERE uuid = ?')->execute([$from]);
        // The name: $to's, or $from's for a $to new here.
        $q = $db->prepare('SELECT * FROM players WHERE uuid = ?');
        $q->execute([$from]);
        $p = $q->fetch();
        if ($p) {
            $db->prepare('INSERT INTO players (uuid, name, updated, named) VALUES (?, ?, ?, ?) ON CONFLICT (uuid) DO NOTHING')
                ->execute([$to, $p['name'], $stamp, $p['named']]);
            $db->prepare('DELETE FROM players WHERE uuid = ?')->execute([$from]);
        }
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        throw $e;
    }
}

// Every row of a table with its place (1-based), best first.
function board_rows(PDO $db, string $kind, string $season): array
{
    return top($db, $kind, $season, 100000);
}

// One place on a table as the Profile page shows it: value, date, place, of,
// leader (null when it's the record), car, touch.
function standing(array $rows, string $uuid): ?array
{
    foreach ($rows as $i => $r) {
        if ($r['uuid'] !== $uuid) continue;
        return ['value' => (float)$r['value'], 'date' => $r['date'], 'place' => $i + 1, 'of' => count($rows),
            'leader' => $i === 0 ? null : ['name' => $rows[0]['name'], 'value' => (float)$rows[0]['value']],
            'car' => CAR_NAMES[$r['car']] ?? $r['car'], 'touch' => (bool)$r['touch']];
    }
    return null;
}

// What the Profile page shows of a player, or null for one who never set a
// time or raced here: totals (races finished, wins, podiums, laps and
// driving time, races left unfinished included), each season's counts and
// best lap and race, the best championship total, and the last $recentN races.
// Race counts start with 2.4.0 (counting_since in activity()).
function player_profile(PDO $db, string $uuid, int $recentN = 10): ?array
{
    $q = $db->prepare('SELECT name, named FROM players WHERE uuid = ?');
    $q->execute([$uuid]);
    $p = $q->fetch();
    if (!$p) return null;
    $q = $db->prepare('SELECT MIN(c) FROM (SELECT MIN(created) AS c FROM times WHERE uuid = ?
        UNION ALL SELECT MIN(created) FROM races WHERE uuid = ? UNION ALL SELECT MIN(created) FROM unfinished WHERE uuid = ?)');
    $q->execute([$uuid, $uuid, $uuid]);
    $first = $q->fetchColumn();
    $q = $db->prepare('SELECT season, COUNT(*) AS n, SUM(place = 1) AS wins, SUM(place <= 3) AS podiums, MAX(created) AS last
        FROM races WHERE uuid = ? GROUP BY season');
    $q->execute([$uuid]);
    $raced = array_column($q->fetchAll(), null, 'season');
    $q = $db->prepare('SELECT season, MAX(created) AS last FROM (SELECT season, created FROM unfinished WHERE uuid = ?
        UNION ALL SELECT season, created FROM duels WHERE uuid = ?) GROUP BY season');
    $q->execute([$uuid, $uuid]);
    $tried = array_column($q->fetchAll(), 'last', 'season');
    $driven = driving($db, $uuid);
    $tracks = [];
    $totals = ['races' => 0, 'wins' => 0, 'podiums' => 0, 'laps' => 0, 'driven' => 0.0];
    foreach (SEASONS as $s) {
        $r = $raced[$s] ?? null;
        $last = max($r['last'] ?? '', $tried[$s] ?? '');
        $row = ['id' => $s, 'name' => SEASON_NAMES[$s], 'races' => (int)($r['n'] ?? 0), 'wins' => (int)($r['wins'] ?? 0),
            'podiums' => (int)($r['podiums'] ?? 0), 'laps' => $driven[$s]['laps'] ?? 0, 'driven' => $driven[$s]['time'] ?? 0.0,
            'last' => $last === '' ? null : str_replace(' ', 'T', $last) . 'Z'];
        foreach (BOARD_KINDS as $kind => $label) {
            $x = standing(board_rows($db, $kind, $s), $uuid);
            if ($x) $row[$kind] = $x;
        }
        foreach (['races', 'wins', 'podiums', 'laps', 'driven'] as $k) $totals[$k] += $row[$k];
        if ($row['races'] || $row['driven'] || isset($row['lap']) || isset($row['race'])) $tracks[] = $row;
    }
    $totals['driven'] = round($totals['driven'], 2);
    $champ = standing(board_rows($db, 'champ', ''), $uuid);
    if (!$tracks && !$champ) return null;
    $q = $db->prepare('SELECT season, car, time, place, touch, created FROM races WHERE uuid = ? ORDER BY id DESC LIMIT ' . max(1, min(50, $recentN)));
    $q->execute([$uuid]);
    $recent = array_map(fn($r) => ['track' => $r['season'], 'mode' => 'race', 'time' => (float)$r['time'], 'place' => (int)$r['place'],
        'car' => CAR_NAMES[$r['car']] ?? $r['car'], 'touch' => (bool)$r['touch'], 'date' => str_replace(' ', 'T', $r['created']) . 'Z'], $q->fetchAll());
    return ['name' => $p['name'], 'named' => $p['named'] === null ? null : (int)$p['named'],
        'first' => $first ? substr($first, 0, 10) : null,
        'tracks_label' => 'Tracks', 'boards' => array_map(fn($k, $n) => ['id' => $k, 'name' => $n], array_keys(BOARD_KINDS), BOARD_KINDS),
        'modes' => ['race' => 'Race'], 'of_field' => FIELD_SIZE,
        'totals' => $totals, 'tracks' => $tracks, 'champ' => $champ, 'recent' => $recent];
}

// A table as the game shows it: place, name, car, time, date, touch; `you` marks $me's row.
function public_board(PDO $db, string $kind, string $season, int $limit, ?string $me): array
{
    $all = board_rows($db, $kind, $season);
    $rows = [];
    foreach (array_slice($all, 0, $limit) as $i => $r) {
        $row = ['place' => $i + 1, 'name' => $r['name'], 'car' => CAR_NAMES[$r['car']] ?? $r['car'],
            $kind === 'champ' ? 'points' : 'time' => $kind === 'champ' ? (int)$r['value'] : (float)$r['value'],
            'date' => $r['date'], 'touch' => (bool)$r['touch']];
        if ($me !== null && $r['uuid'] === $me) $row['you'] = true;
        $rows[] = $row;
    }
    return ['track' => $kind === 'champ' ? 'Championship' : SEASON_NAMES[$season], 'board' => $kind === 'champ' ? 'Championship points' : BOARD_KINDS[$kind],
        'drivers' => count($all), 'rows' => $rows];
}


// ---- the race log (since 2.4.0) ---------------------------------------------

function utc(int $ts): string
{
    return gmdate('Y-m-d H:i:s', $ts);
}

function local_date(int $ts): string
{
    return (new DateTimeImmutable('@' . $ts))->setTimezone(new DateTimeZone(LOCAL_TZ))->format('Y-m-d');
}

function local_time(string $created): DateTimeImmutable
{
    return (new DateTimeImmutable($created, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone(LOCAL_TZ));
}

// [start, end) of the week (Monday, LOCAL_TZ) holding $ts.
function week_of(int $ts): array
{
    $d = (new DateTimeImmutable('@' . $ts))->setTimezone(new DateTimeZone(LOCAL_TZ))->modify('monday this week')->setTime(0, 0);
    return [$d->getTimestamp(), $d->modify('+1 week')->getTimestamp()];
}

// Why a finished race can't be logged, or null when it can.
function race_problem($r, string $mode = 'season'): ?string
{
    if (!is_array($r)) return 'not a race';
    $season = $r['season'] ?? null;
    $time = $r['time'] ?? null;
    if (!is_string($season) || !in_array($season, $mode === 'season' ? CHAMP_SEASONS : SEASONS, true)) return 'unknown season';
    if (!in_array($r['car'] ?? null, $mode === 'season' ? CHAMP_CARS : CARS, true)) return 'unknown car';
    if (!is_int($time) && !is_float($time)) return 'bad time';
    if ($time < MIN_RACE[$season] || $time > MAX_TIME) return 'impossible time';
    if (!is_int($r['place'] ?? null) || $r['place'] < 1 || $r['place'] > FIELD_SIZE) return 'bad place';
    return null;
}

// Why a race left unfinished can't be logged, or null when it can: fewer
// laps than a race has, and none quicker than MIN_LAP.
function unfinished_problem($u, string $mode = 'season'): ?string
{
    if (!is_array($u)) return 'not a race';
    $season = $u['season'] ?? null;
    $time = $u['time'] ?? null;
    $laps = $u['laps'] ?? null;
    if (!is_string($season) || !in_array($season, $mode === 'season' ? CHAMP_SEASONS : SEASONS, true)) return 'unknown season';
    if (!in_array($u['car'] ?? null, $mode === 'season' ? CHAMP_CARS : CARS, true)) return 'unknown car';
    if ((!is_int($time) && !is_float($time)) || $time <= 0 || $time > MAX_TIME) return 'bad time';
    if (!is_int($laps) || $laps < 0 || $laps >= LAPS) return 'bad laps';
    if ($time < $laps * MIN_LAP[$season]) return 'impossible time';
    return null;
}

function add_race(PDO $db, string $uuid, array $r, string $stamp, string $mode = 'season'): void
{
    $db->prepare('INSERT INTO races (uuid, season, car, place, time, laps, touch, created, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$uuid, $r['season'], $r['car'], $r['place'], round((float)$r['time'], 2), LAPS, ($r['touch'] ?? false) === true ? 1 : 0, $stamp, $mode]);
}

function add_unfinished(PDO $db, string $uuid, array $u, string $stamp, string $mode = 'season'): void
{
    $db->prepare('INSERT INTO unfinished (uuid, season, car, time, laps, created, mode) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$uuid, $u['season'], $u['car'], round((float)$u['time'], 2), $u['laps'], $stamp, $mode]);
}

// Why a championship's end can't be logged, or null when it can (since
// 2.5.0): {car, place, points, completed, touch?}, one player's.
function championship_problem($c): ?string
{
    if (!is_array($c)) return 'not a championship';
    $place = $c['place'] ?? null;
    $points = $c['points'] ?? null;
    if (!in_array($c['car'] ?? null, CHAMP_CARS, true)) return 'unknown car';
    if (!is_int($place) || $place < 1 || $place > FIELD_SIZE) return 'bad place';
    if (!is_int($points) || $points < 0 || $points > MAX_POINTS) return 'bad points';
    if (!is_bool($c['completed'] ?? null)) return 'bad completed';
    // Winning takes all four stages, and at least a race win's worth.
    if ($place === 1 && (!$c['completed'] || $points < 15)) return 'impossible win';
    return null;
}

function add_championship(PDO $db, string $uuid, array $c, string $stamp): void
{
    $db->prepare('INSERT INTO championships (uuid, car, place, points, completed, touch, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$uuid, $c['car'], $c['place'], $c['points'], $c['completed'] ? 1 : 0, ($c['touch'] ?? false) === true ? 1 : 0, $stamp]);
}

// Championships a player won (one-player, all four stages), plus one for a
// head start: how many cars they have unlocked (js/data.js `unlock`).
function wins(PDO $db, string $uuid): int
{
    $q = $db->prepare('SELECT (SELECT COUNT(*) FROM championships WHERE uuid = ? AND place = 1 AND completed = 1)
        + (SELECT COUNT(*) FROM head_start WHERE uuid = ?)');
    $q->execute([$uuid, $uuid]);
    return (int)$q->fetchColumn();
}

// Why a two-player race can't be logged, or null when it can (since 2.5.0):
// {season, car, place (1, 2 or null: not finished), time, laps, touch?}.
function duel_problem($d): ?string
{
    if (!is_array($d)) return 'not a race';
    $season = $d['season'] ?? null;
    $time = $d['time'] ?? null;
    $laps = $d['laps'] ?? null;
    $place = $d['place'] ?? null;
    if (!is_string($season) || !in_array($season, SEASONS, true)) return 'unknown season';
    if (!in_array($d['car'] ?? null, CARS, true)) return 'unknown car';
    if ((!is_int($time) && !is_float($time)) || $time <= 0 || $time > MAX_TIME) return 'bad time';
    if (!is_int($laps) || $laps < 0 || $laps > LAPS) return 'bad laps';
    if ($place !== null && (!in_array($place, [1, 2], true) || $laps !== LAPS)) return 'bad place';
    if ($time < $laps * MIN_LAP[$season]) return 'impossible time';
    return null;
}

function add_duel(PDO $db, string $uuid, array $d, string $stamp): void
{
    $db->prepare('INSERT INTO duels (uuid, season, car, place, time, laps, touch, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$uuid, $d['season'], $d['car'], $d['place'], round((float)$d['time'], 2), $d['laps'], ($d['touch'] ?? false) === true ? 1 : 0, $stamp]);
}

// A player's laps and driving time per season, races finished or not, and
// with $since and $until (UTC 'Y-m-d H:i:s') only those between them.
// [season => ['laps' => int, 'time' => seconds]].
function driving(PDO $db, string $uuid, ?string $since = null, ?string $until = null): array
{
    $out = [];
    foreach (['races', 'unfinished', 'duels'] as $table) {
        $q = $db->prepare("SELECT season, COALESCE(SUM(laps), 0) AS laps, COALESCE(SUM(time), 0) AS time FROM $table WHERE uuid = ?"
            . ($since === null ? '' : ' AND created >= ? AND created < ?') . ' GROUP BY season');
        $q->execute($since === null ? [$uuid] : [$uuid, $since, $until]);
        foreach ($q->fetchAll() as $r) {
            $out[$r['season']]['laps'] = ($out[$r['season']]['laps'] ?? 0) + (int)$r['laps'];
            $out[$r['season']]['time'] = round(($out[$r['season']]['time'] ?? 0.0) + (float)$r['time'], 2);
        }
    }
    return $out;
}

// A table's record as the messages tell it: {track, board, name, value, unit?}.
function record_line(string $kind, string $season, array $r): array
{
    return ['track' => $kind === 'champ' ? '' : SEASON_NAMES[$season], 'board' => BOARD_NAMES[$kind], 'name' => $r['name'],
        'value' => (float)$r['value']] + ($kind === 'champ' ? ['unit' => 'points'] : []);
}

// The records set between $from and $to (UTC) that still stand.
function records_set(PDO $db, string $from, string $to): array
{
    $out = [];
    foreach (tables() as [$kind, $season]) {
        $r = top($db, $kind, $season, 1)[0] ?? null;
        if (!$r) continue;
        $q = $db->prepare('SELECT created FROM records WHERE id = ?');
        $q->execute([$r['id']]);
        $made = $q->fetchColumn();
        if ($made >= $from && $made < $to) $out[] = record_line($kind, $season, $r);
    }
    return $out;
}

// The week before the one holding $now, for the Profile page's Monday
// summary: the records set in it that still stand, and per player their
// races, wins, new personal bests, records held, laps and driving time.
// No driver of the week: this game has no achievements. Public things only.
function weekly(PDO $db, int $now, array $uuids): array
{
    [$since, $until] = week_of($now - 7 * 86400);
    $from = utc($since);
    $to = utc($until);
    $names = array_column($db->query('SELECT uuid, name FROM players')->fetchAll(), 'name', 'uuid');
    $leaders = [];
    foreach (tables() as [$kind, $season]) $leaders[] = top($db, $kind, $season, 1)[0]['uuid'] ?? null;
    $players = [];
    foreach ($uuids as $u) {
        if (!valid_uuid($u)) continue;
        $uuid = resolve_player($db, $u);
        $q = $db->prepare('SELECT COUNT(*) AS races, COALESCE(SUM(place = 1), 0) AS wins FROM races WHERE uuid = ? AND created >= ? AND created < ?');
        $q->execute([$uuid, $from, $to]);
        $r = $q->fetch();
        // A time better than every one of theirs before it, on its table.
        $q = $db->prepare("SELECT COUNT(*) FROM times t WHERE t.uuid = ? AND t.version = ? AND t.created >= ? AND t.created < ?
            AND CASE WHEN t.kind = 'champ'
                THEN t.value > COALESCE((SELECT MAX(p.value) FROM times p WHERE p.uuid = t.uuid AND p.version = t.version
                    AND p.kind = t.kind AND p.season = t.season AND p.id < t.id), -1)
                ELSE t.value < COALESCE((SELECT MIN(p.value) FROM times p WHERE p.uuid = t.uuid AND p.version = t.version
                    AND p.kind = t.kind AND p.season = t.season AND p.id < t.id), 1e9) END");
        $q->execute([$uuid, RECORDS_VERSION, $from, $to]);
        $week = driving($db, $uuid, $from, $to);
        $players[$u] = ['name' => $names[$uuid] ?? null, 'races' => (int)$r['races'], 'wins' => (int)$r['wins'],
            'bests' => (int)$q->fetchColumn(), 'held' => count(array_keys($leaders, $uuid, true)),
            'laps' => array_sum(array_column($week, 'laps')), 'driven' => round(array_sum(array_column($week, 'time')), 2)];
    }
    return ['week' => [local_date($since), local_date($until - 1)], 'records' => records_set($db, $from, $to), 'drivers' => [], 'players' => $players];
}

// How much the game is played: drivers, races finished, races left
// unfinished, laps and hours, today, this week (from Monday), the last 7
// days, since $since (a local day, YYYY-MM-DD) and in all (LOCAL_TZ), for
// the whole game and each season, or for one. Drivers: players who raced,
// finished or not, or sent a time. counting_since: the first day each log
// holds (the times start with the personal bests kept before 2.4.0; races
// with 2.4.0). Counts only, no names.
function activity(PDO $db, int $now, ?string $season = null, ?string $since = null): array
{
    $tz = new DateTimeZone(LOCAL_TZ);
    $local = (new DateTimeImmutable('@' . $now))->setTimezone($tz);
    $starts = ['today' => $local->setTime(0, 0), 'this_week' => $local->modify('monday this week')->setTime(0, 0),
        'last_7_days' => $local->modify('-7 days')];
    if ($since !== null) $starts['since'] = new DateTimeImmutable($since . ' 00:00', $tz);
    $starts['total'] = null;
    $until = utc($now);
    $only = $season === null ? '' : ' AND season = ?';
    $blank = ['drivers' => 0, 'races' => 0, 'unfinished' => 0, 'laps' => 0];
    $periods = [];
    $per_season = [];
    foreach ($starts as $key => $start) {
        $from = $start === null ? '0000' : utc($start->getTimestamp());
        $args = $season === null ? [$from, $until] : [$from, $until, $season];
        $per = [];
        $q = $db->prepare("SELECT season, COUNT(*) AS n, COALESCE(SUM(laps), 0) AS laps, SUM(time) AS time FROM races
            WHERE created >= ? AND created <= ?$only GROUP BY season");
        $q->execute($args);
        foreach ($q->fetchAll() as $r) $per[$r['season']] = ['races' => (int)$r['n'], 'laps' => (int)$r['laps'], 'time' => (float)$r['time']];
        $q = $db->prepare("SELECT season, COUNT(*) AS n, COALESCE(SUM(laps), 0) AS laps, SUM(time) AS time FROM unfinished
            WHERE created >= ? AND created <= ?$only GROUP BY season");
        $q->execute($args);
        foreach ($q->fetchAll() as $r) {
            $per[$r['season']]['unfinished'] = (int)$r['n'];
            $per[$r['season']]['laps'] = ($per[$r['season']]['laps'] ?? 0) + (int)$r['laps'];
            $per[$r['season']]['time'] = ($per[$r['season']]['time'] ?? 0.0) + (float)$r['time'];
        }
        // Two-player races (since 2.5.0): laps and driving time only.
        $q = $db->prepare("SELECT season, COALESCE(SUM(laps), 0) AS laps, SUM(time) AS time FROM duels
            WHERE created >= ? AND created <= ?$only GROUP BY season");
        $q->execute($args);
        foreach ($q->fetchAll() as $r) {
            $per[$r['season']]['laps'] = ($per[$r['season']]['laps'] ?? 0) + (int)$r['laps'];
            $per[$r['season']]['time'] = ($per[$r['season']]['time'] ?? 0.0) + (float)$r['time'];
        }
        // Drivers per season, and over the whole game (one driver on two seasons is one).
        $who = "SELECT season, uuid FROM races WHERE created >= ? AND created <= ?$only
            UNION SELECT season, uuid FROM unfinished WHERE created >= ? AND created <= ?$only
            UNION SELECT season, uuid FROM duels WHERE created >= ? AND created <= ?$only
            UNION SELECT season, uuid FROM times WHERE kind <> 'champ' AND created >= ? AND created <= ?$only";
        $q = $db->prepare("SELECT season, COUNT(DISTINCT uuid) AS n FROM ($who) GROUP BY season");
        $q->execute(array_merge($args, $args, $args, $args));
        foreach ($q->fetchAll() as $r) $per[$r['season']]['drivers'] = (int)$r['n'];
        $q = $db->prepare("SELECT COUNT(DISTINCT uuid) FROM ($who)");
        $q->execute(array_merge($args, $args, $args, $args));
        $all = ['drivers' => (int)$q->fetchColumn()] + $blank + ['hours' => 0.0];
        $all['from'] = $start === null ? null : $start->format($key === 'last_7_days' ? 'Y-m-d H:i' : 'Y-m-d');
        $time = 0.0;
        foreach (SEASONS as $s) {
            if ($season !== null && $s !== $season) continue;
            $row = ($per[$s] ?? []) + $blank + ['time' => 0.0];
            foreach (['races', 'unfinished', 'laps'] as $k) $all[$k] += $row[$k];
            $time += $row['time'];
            $per_season[$s][$key] = ['drivers' => $row['drivers'], 'races' => $row['races'], 'unfinished' => $row['unfinished'],
                'laps' => $row['laps'], 'hours' => round($row['time'] / 3600, 1)];
        }
        $all['hours'] = round($time / 3600, 1);
        $periods[$key] = $all;
    }
    $first = fn(string $table) => ($d = $db->query("SELECT MIN(created) FROM $table")->fetchColumn())
        ? local_date((new DateTimeImmutable($d, new DateTimeZone('UTC')))->getTimestamp()) : null;
    $out = ['now' => $local->format('Y-m-d H:i'), 'timezone' => LOCAL_TZ,
        'counting_since' => ['races' => $first('races'), 'times' => $first('times'), 'unfinished' => $first('unfinished')],
        'periods' => $periods];
    if ($season !== null) return ['track' => ['id' => $season, 'name' => SEASON_NAMES[$season]]] + $out;
    $out['tracks'] = [];
    foreach ($per_season as $s => $p) $out['tracks'][] = ['id' => $s, 'name' => SEASON_NAMES[$s]] + $p;
    return $out;
}

// Tell the Profile page (players_notify in data/config.php, with the shared
// key) of records taken from someone, for its Telegram messages. A failure
// is only logged; it never costs anything else.
function notify_panel(array $events): void
{
    $c = config();
    $url = $c['players_notify'] ?? '';
    $key = $c['players_secret'] ?? '';
    if (!$events || !is_string($url) || $url === '' || !is_string($key) || $key === '') return;
    $json = json_encode(['game' => 'drive-challenge', 'events' => $events]);
    $headers = ['Content-Type: application/json', 'X-Players-Key: ' . $key];
    try {
        if (function_exists('curl_init')) {
            $h = curl_init($url);
            curl_setopt_array($h, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $json, CURLOPT_HTTPHEADER => $headers,
                CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 4, CURLOPT_CONNECTTIMEOUT => 2]);
            $ok = curl_exec($h) !== false && curl_getinfo($h, CURLINFO_HTTP_CODE) === 200;
            curl_close($h);
        } else {
            $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => implode("\r\n", $headers),
                'content' => $json, 'timeout' => 4, 'ignore_errors' => true]]);
            $ok = @file_get_contents($url, false, $ctx) !== false;
        }
        if (!$ok) error_log('drive-challenge notify: the panel did not take ' . count($events) . ' event(s)');
    } catch (Throwable $err) {
        error_log('drive-challenge notify: ' . $err->getMessage());
    }
}

// Answer now, and keep working after (on FastCGI hosts; elsewhere the client
// waits for the rest).
function finish_response(): void
{
    if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
}
