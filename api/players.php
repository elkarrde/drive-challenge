<?php
// ---------------------------------------------------------------------------
// The game's side of the Profile page (iso3200.net/players/, its own repo),
// since 2.3.0: the site's player panel reads and links this game's players
// here. Only the panel's server calls it, with the shared key in an
// X-Players-Key header (`players_secret` in data/config.php; without it this
// is switched off). The contract is the one Super On-and-Off Road answers;
// this game has no achievements, so `feats` says 501. The race log (races,
// laps, driving time, last races, the week, activity, the year) starts with
// 2.4.0; before it there are the personal bests only.
//
//   POST {op: 'profile', uuid, recent?}    → {profile: {...} | null} (player_profile() in
//                                             lib.php: totals, each season's races and best
//                                             lap and race, the best championship total,
//                                             the last `recent` (≤ 50, 10) races; null: never
//                                             raced here; a merged player's old UUID answers
//                                             as the player it is now, with `id`)
//   POST {op: 'merge', from, to}           → {merged: true}: the better best per table
//                                             moves onto `to` (merge_player(); safe to repeat)
//   POST {op: 'rename', uuid, name, named, dry?} → {name}: the name kept (take_name(): a
//                                             newer choice wins) or 400 {error: 'taken' |
//                                             'empty'}; dry: only say whether it can be used
//   POST {op: 'year', uuid, year, now?}    → {year: {...} | null}: the player's year in review
//                                             (player_year() in wrapped.php), for the Wrapped;
//                                             null: no race or time that year
//   POST {op: 'weekly', uuids, now?}       → last week's (LOCAL_TZ, Monday to Monday, before the
//                                             one holding `now`): {week, records, drivers: [],
//                                             players: {uuid: {name, races, wins, bests, held,
//                                             laps, driven}}} (weekly() in lib.php)
//   POST {op: 'week', weeks_ago?}          → {week, so_far, records, drivers: []}: this week so
//                                             far (0) or last week (1): records set then that
//                                             still stand
//   POST {op: 'activity', track?, since?, now?} → drivers, races, races left unfinished, laps,
//                                             hours: today, this week, the last 7 days, since a
//                                             day and in all (activity() in lib.php)
//   POST {op: 'tracks'}                    → {tracks, boards, units, activity}: the four seasons
//                                             (`stage` 1–4) and The Ring (no `stage`),
//                                             the boards (lap, race, champ), and how far back
//                                             the play is counted, the last 7 days and in all
//   POST {op: 'board', track, board, limit?, uuid?} → {track, board, drivers, rows}: a table
//                                             (lap | race | champ, whose track is ignored) as
//                                             the game shows it, top `limit` (≤ 50, 10)
//   POST {op: 'records', uuid?}            → {records: [{track, lap, race}], championship}
//   POST {op: 'feats'}                     → 501 {error: 'not kept'}: no achievements
//
// Public things only: never UUIDs (other than the player's own merged id).
// ---------------------------------------------------------------------------
declare(strict_types=1);
require __DIR__ . '/lib.php';
require __DIR__ . '/wrapped.php';

try {
    $key = config()['players_secret'] ?? '';
    if (!is_string($key) || strlen($key) < 16) {
        json_out(404, ['error' => 'off']);
        exit;
    }
    if (!hash_equals($key, (string)($_SERVER['HTTP_X_PLAYERS_KEY'] ?? ''))) {
        json_out(401, ['error' => 'unauthorised']);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        json_out(405, ['error' => 'method not allowed']);
        exit;
    }
    $in = json_decode((string)file_get_contents('php://input', false, null, 0, 65536), true);
    $op = is_array($in) ? ($in['op'] ?? '') : '';
    $db = db();
    $stamp = gmdate('Y-m-d H:i:s');
    // The player a UUID is here: a retired one is nobody.
    $who = fn($u) => valid_uuid($u) && !retired($db, $u) ? resolve_player($db, $u) : null;

    if ($op === 'profile' && valid_uuid($in['uuid'] ?? null)) {
        $uuid = $who($in['uuid']);
        $profile = $uuid ? player_profile($db, $uuid, is_int($in['recent'] ?? null) ? $in['recent'] : 10) : null;
        if ($profile !== null && $uuid !== $in['uuid']) $profile['id'] = $uuid;
        json_out(200, ['profile' => $profile]);
    } elseif ($op === 'merge' && valid_uuid($in['from'] ?? null) && valid_uuid($in['to'] ?? null)) {
        if (retired($db, $in['to'])) { json_out(409, ['error' => 'retired']); exit; }
        if (!retired($db, $in['from'])) merge_player($db, $in['from'], $in['to'], 'merge', $stamp);
        json_out(200, ['merged' => true]);
    } elseif ($op === 'rename' && valid_uuid($in['uuid'] ?? null) && is_string($in['name'] ?? null)) {
        $uuid = $who($in['uuid']);
        $name = clean_name($in['name']);
        if ($name === '') { json_out(400, ['error' => 'empty']); exit; }
        if (in_array($name, AI_DRIVERS, true)) { json_out(400, ['error' => 'taken']); exit; }
        if (($in['dry'] ?? false) === true || !$uuid) { json_out(200, ['name' => $name]); exit; }
        // Only a player with records has a row; the game sends the name with its first record otherwise.
        $q = $db->prepare('SELECT 1 FROM players WHERE uuid = ?');
        $q->execute([$uuid]);
        if ($q->fetchColumn()) take_name($db, $uuid, $name, $in['named'] ?? null, $stamp);
        $q = $db->prepare('SELECT name FROM players WHERE uuid = ?');
        $q->execute([$uuid]);
        json_out(200, ['name' => $q->fetchColumn() ?: $name]);
    } elseif ($op === 'year' && valid_uuid($in['uuid'] ?? null) && is_int($in['year'] ?? null) && $in['year'] >= 2026 && $in['year'] <= 2100) {
        $uuid = $who($in['uuid']);
        json_out(200, ['year' => $uuid ? player_year($db, $uuid, $in['year'], is_int($in['now'] ?? null) ? $in['now'] : time()) : null]);
    } elseif ($op === 'weekly' && is_array($in['uuids'] ?? null) && count($in['uuids']) <= 1000) {
        $now = is_int($in['now'] ?? null) ? $in['now'] : time();
        json_out(200, weekly($db, $now, array_values(array_filter($in['uuids'], fn($u) => is_string($u) && !retired($db, $u)))));
    } elseif ($op === 'week') {
        // This week so far (0), or last week (1): weekly() tells of the week before its `now`.
        $ago = ($in['weeks_ago'] ?? 0) === 1 ? 1 : 0;
        $w = weekly($db, time() + (1 - $ago) * 7 * 86400, []);
        json_out(200, ['week' => $w['week'], 'so_far' => $ago === 0, 'records' => $w['records'], 'drivers' => []]);
    } elseif ($op === 'activity') {
        $season = $in['track'] ?? null;
        $since = $in['since'] ?? null;
        $day = is_string($since) && preg_match('/^(\d{4})-(\d\d)-(\d\d)$/', $since, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
        if (($season !== null && (!is_string($season) || !in_array($season, SEASONS, true))) || ($since !== null && !$day)) {
            json_out(400, ['error' => 'bad request']);
            exit;
        }
        json_out(200, activity($db, is_int($in['now'] ?? null) ? $in['now'] : time(), $season, $since));
    } elseif ($op === 'tracks') {
        $tracks = [];
        foreach (SEASONS as $s) {
            $q = $db->prepare("SELECT COUNT(DISTINCT uuid) FROM records WHERE version = ? AND season = ?");
            $q->execute([RECORDS_VERSION, $s]);
            $stage = array_search($s, CHAMP_SEASONS, true);
            $tracks[] = ['id' => $s, 'name' => SEASON_NAMES[$s]] + ($stage === false ? [] : ['stage' => $stage + 1])
                + ['about' => SEASON_ABOUT[$s], 'laps' => 3, 'drivers' => (int)$q->fetchColumn()];
        }
        $a = activity($db, time());
        json_out(200, ['tracks' => $tracks,
            'boards' => array_map(fn($k, $n) => ['id' => $k, 'name' => $n], array_keys(BOARD_KINDS), BOARD_KINDS)
                + [2 => ['id' => 'champ', 'name' => 'Championship points']],
            'cars' => array_values(CAR_NAMES),
            'units' => 'A four-stage championship, one stage per season, raced in this order; 3 laps each against 19 computer drivers. '
                . 'The Ring is not a season and not in the championship: single races and two players only. '
                . 'Each track has two tables, lap (best lap) and race (whole race), and there is one table of championship totals in points '
                . '(board champ, higher is better). Places in a race are out of 20; the first 10 go on to the next stage. '
                . 'No achievements. Races are counted since ' . ($a['counting_since']['races'] ?? 'the next one') . '.',
            'activity' => ['counting_since' => $a['counting_since'], 'last_7_days' => $a['periods']['last_7_days'], 'total' => $a['periods']['total']]]);
    } elseif ($op === 'board') {
        $kind = $in['board'] ?? null;
        $season = $in['track'] ?? null;
        if ($kind !== 'champ' && (!is_string($kind) || !isset(BOARD_KINDS[$kind]) || !is_string($season) || !in_array($season, SEASONS, true))) {
            json_out(400, ['error' => 'bad request']);
            exit;
        }
        $limit = is_int($in['limit'] ?? null) ? max(1, min(50, $in['limit'])) : 10;
        json_out(200, public_board($db, $kind, $kind === 'champ' ? '' : $season, $limit, $who($in['uuid'] ?? null)));
    } elseif ($op === 'records') {
        $me = $who($in['uuid'] ?? null);
        $out = [];
        foreach (SEASONS as $s) {
            $row = ['track' => SEASON_NAMES[$s]];
            foreach (BOARD_KINDS as $kind => $label) $row[$kind] = public_board($db, $kind, $s, 1, $me)['rows'][0] ?? null;
            $out[] = $row;
        }
        json_out(200, ['records' => $out, 'championship' => public_board($db, 'champ', '', 1, $me)['rows'][0] ?? null]);
    } elseif ($op === 'feats') {
        json_out(501, ['error' => 'not kept']);
    } else {
        json_out(400, ['error' => 'bad request']);
    }
} catch (Throwable $err) {
    error_log('drive-challenge players: ' . $err->getMessage());
    json_out(500, ['error' => 'unavailable']);
}
