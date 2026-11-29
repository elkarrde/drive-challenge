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

const SEASONS = ['autumn', 'winter', 'spring', 'summer'];
const SEASON_NAMES = ['autumn' => 'Autumn', 'winter' => 'Winter', 'spring' => 'Spring', 'summer' => 'Summer'];
const SEASON_ABOUT = [
    'autumn' => 'Forest roads in morning mist; dry tarmac.',
    'winter' => 'A mountain pass on snow.',
    'spring' => 'Country lanes in the rain.',
    'summer' => 'A coastal highway: night on the first lap, dawn through the second, day on the last; dry tarmac.',
];
const CAR_NAMES = ['lotus' => 'Lotus Esprit Turbo SE', 'evo' => 'Mitsubishi Lancer Evolution I', 'viper' => 'Dodge Viper RT/10'];
const BOARD_KINDS = ['lap' => 'Best lap', 'race' => 'Race'];
const CARS = ['lotus', 'evo', 'viper'];
const TOP = 10;
const MAX_POINTS = 60;            // four stages × 15
const NAME_MAX = 12;
const RATE_LIMIT = 60;            // submissions per address per hour

// Anything quicker is treated as a cheat. 80% of the autopilot's best with full
// skill (it drives cleanly but not perfectly), and above the flat-out lap time,
// which no lap can beat.
const MIN_LAP = ['autumn' => 35, 'winter' => 34, 'spring' => 37, 'summer' => 39];
const MIN_RACE = ['autumn' => 113, 'winter' => 108, 'spring' => 117, 'summer' => 126];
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

// Why an entry can't be recorded, or null when it can.
function entry_problem(array $e): ?string
{
    $kind = $e['kind'] ?? null;
    $season = $e['season'] ?? '';
    $car = $e['car'] ?? null;
    $value = $e['value'] ?? null;
    if (!in_array($car, CARS, true)) return 'unknown car';
    if (!is_int($value) && !is_float($value)) return 'bad value';
    if ($kind === 'champ') {
        if ($season !== '') return 'bad season';
        if ($value < 0 || $value > MAX_POINTS || floor($value) != $value) return 'impossible points';
        return null;
    }
    if (!in_array($kind, ['lap', 'race'], true)) return 'unknown kind';
    if (!in_array($season, SEASONS, true)) return 'unknown season';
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
function rate_ok(PDO $db, string $ip, int $now): bool
{
    $db->prepare('DELETE FROM hits WHERE t < ?')->execute([$now - 3600]);
    $q = $db->prepare('SELECT COUNT(*) FROM hits WHERE ip = ?');
    $q->execute([$ip]);
    if ((int)$q->fetchColumn() >= RATE_LIMIT) return false;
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
            $db->prepare("INSERT INTO records (version, kind, season, uuid, car, value, created, touch)
                SELECT version, kind, season, ?, car, value, created, touch FROM records f WHERE f.uuid = ? AND f.kind IN $kinds
                ON CONFLICT (version, kind, season, uuid) DO UPDATE SET car = excluded.car, value = excluded.value,
                    created = excluded.created, touch = excluded.touch
                WHERE excluded.value $cmp records.value")->execute([$to, $from]);
        }
        $db->prepare('DELETE FROM records WHERE uuid = ?')->execute([$from]);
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

// What the Profile page shows of a player, or null for one with no records.
// The game keeps personal bests only (no race history yet), so there are no
// totals, achievements or last races: each season's best lap and race, and
// the best championship total.
function player_profile(PDO $db, string $uuid): ?array
{
    $q = $db->prepare('SELECT name, named FROM players WHERE uuid = ?');
    $q->execute([$uuid]);
    $p = $q->fetch();
    if (!$p) return null;
    $q = $db->prepare('SELECT MIN(created) FROM records WHERE uuid = ? AND version = ?');
    $q->execute([$uuid, RECORDS_VERSION]);
    $first = $q->fetchColumn();
    $tracks = [];
    foreach (SEASONS as $s) {
        $row = ['id' => $s, 'name' => SEASON_NAMES[$s]];
        foreach (BOARD_KINDS as $kind => $label) {
            $x = standing(board_rows($db, $kind, $s), $uuid);
            if ($x) $row[$kind] = $x;
        }
        if (count($row) > 2) $tracks[] = $row;
    }
    $champ = standing(board_rows($db, 'champ', ''), $uuid);
    if (!$tracks && !$champ) return null;
    return ['name' => $p['name'], 'named' => $p['named'] === null ? null : (int)$p['named'],
        'first' => $first ? substr($first, 0, 10) : null,
        'tracks_label' => 'Seasons', 'boards' => array_map(fn($k, $n) => ['id' => $k, 'name' => $n], array_keys(BOARD_KINDS), BOARD_KINDS),
        'tracks' => $tracks, 'champ' => $champ];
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

