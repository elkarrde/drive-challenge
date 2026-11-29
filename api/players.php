<?php
// ---------------------------------------------------------------------------
// The game's side of the Profile page (iso3200.net/players/, its own repo),
// since 2.3.0: the site's player panel reads and links this game's players
// here. Only the panel's server calls it, with the shared key in an
// X-Players-Key header (`players_secret` in data/config.php; without it this
// is switched off). The contract is the one Super On-and-Off Road answers;
// this game keeps personal bests only (no race history yet), so it answers
// what it can and says 501 to the rest.
//
//   POST {op: 'profile', uuid}             → {profile: {...} | null} (player_profile() in
//                                             lib.php: each season's best lap and race and
//                                             the best championship total, with places;
//                                             null: no records here; a merged player's old
//                                             UUID answers as the player it is now, with `id`)
//   POST {op: 'merge', from, to}           → {merged: true}: the better best per table
//                                             moves onto `to` (merge_player(); safe to repeat)
//   POST {op: 'rename', uuid, name, named, dry?} → {name}: the name kept (take_name(): a
//                                             newer choice wins) or 400 {error: 'taken' |
//                                             'empty'}; dry: only say whether it can be used
//   POST {op: 'year', uuid, year}          → {year: null}: no race history, so no Wrapped yet
//   POST {op: 'tracks'}                    → {tracks, boards, units}: the four seasons, and the
//                                             boards (lap, race, champ)
//   POST {op: 'board', track, board, limit?, uuid?} → {track, board, drivers, rows}: a table
//                                             (lap | race | champ, whose track is ignored) as
//                                             the game shows it, top `limit` (≤ 50, 10)
//   POST {op: 'records', uuid?}            → {records: [{track, lap, race}], championship}
//   POST {op: 'feats' | 'week' | 'activity' | 'weekly'} → 501 {error: 'not kept'}
//
// Public things only: never UUIDs (other than the player's own merged id).
// ---------------------------------------------------------------------------
declare(strict_types=1);
require __DIR__ . '/lib.php';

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
        $profile = $uuid ? player_profile($db, $uuid) : null;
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
    } elseif ($op === 'year') {
        json_out(200, ['year' => null]);
    } elseif ($op === 'tracks') {
        $tracks = [];
        foreach (SEASONS as $i => $s) {
            $q = $db->prepare("SELECT COUNT(DISTINCT uuid) FROM records WHERE version = ? AND season = ?");
            $q->execute([RECORDS_VERSION, $s]);
            $tracks[] = ['id' => $s, 'name' => SEASON_NAMES[$s], 'stage' => $i + 1, 'about' => SEASON_ABOUT[$s], 'laps' => 3,
                'drivers' => (int)$q->fetchColumn()];
        }
        json_out(200, ['tracks' => $tracks,
            'boards' => array_map(fn($k, $n) => ['id' => $k, 'name' => $n], array_keys(BOARD_KINDS), BOARD_KINDS)
                + [2 => ['id' => 'champ', 'name' => 'Championship points']],
            'cars' => array_values(CAR_NAMES),
            'units' => 'A four-stage championship, one stage per season, raced in this order; 3 laps each against 19 computer drivers. '
                . 'Each season has two tables, lap (best lap) and race (whole race), and there is one table of championship totals in points '
                . '(board champ, higher is better). The game keeps personal bests only, no race history.']);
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
    } elseif (in_array($op, ['feats', 'week', 'activity', 'weekly'], true)) {
        json_out(501, ['error' => 'not kept']);
    } else {
        json_out(400, ['error' => 'bad request']);
    }
} catch (Throwable $err) {
    error_log('drive-challenge players: ' . $err->getMessage());
    json_out(500, ['error' => 'unavailable']);
}
