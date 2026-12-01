<?php
// ---------------------------------------------------------------------------
// Public records endpoint.
//   GET   → every table: {version, laps: {season: [...]}, races: {...}, champs: [...]};
//           a row is {name, car, value, date, touch, mine?}: mine is 1 or 2 on the
//           rows of the players in the X-Player and X-Player-2 headers. UUIDs
//           never go out (since 2.3.0): a UUID is all it takes to post records
//           as that player, and on the site's Profile page to be them.
//           With X-Player, `me` is that player's own {name, named} (the name the
//           server keeps and when it was chosen, ms; the game takes it when it's
//           newer than its own) and, for a UUID the Profile page merged into
//           another, `id`: the player it is now, which the game switches to;
//           since 2.5.0 also `wins`, the championships it won (cars unlocked).
//   POST  → {version, uuid, name, named?, entries: [{kind, season, car, value, touch?}],
//           race?: {season, car, place, time, touch?}, unfinished?: {season, car, time, laps},
//           championship?: {car, place, points, completed, touch?}, mode?} | {version, uuid, name, duel: {...}}
//           records each entry that beats the player's own best (touch: driven
//           on a touch screen, marked in the tables), logs every entry (the
//           times table) and answers {results: [{kind, season, rank, improved}]};
//           rank is the place in the top 10, or null. named: when the name was
//           chosen (ms); the newest choice wins. A retired UUID (below) gets 409
//           {error: 'retired'}. Since 2.4.0 the race log: race, a race the
//           player finished (place 1..20), or unfinished, one left after GO
//           (out of time, quit, retried, the tab closed: the seconds driven and
//           the laps completed); not both. Entries may be empty with either.
//           With no entries, an unfinished race has its own rate limit
//           (UNFINISHED_LIMIT) and takes no name. Since 2.5.0: championship,
//           how a one-player championship ended (with its total; a win
//           unlocks a car, and `wins` in the answer counts them, as `me` does),
//           and duel, a two-player race on its own: {season, car, place (1, 2,
//           null), time, laps}, for the laps and driving time only (no records;
//           the unfinished rate limit). A record taken from another
//           player is told to the Profile page (notify_panel()) after the answer.
//           Since 2.6.0 mode (MODES; 'season' when missing): where the times
//           and the race came from, the championship or a single race. It is
//           kept with them, not shown: the tables mix both. A single race
//           takes any car (the Scoupe too) and carries no championship.
//   POST  → {op: 'adopt', from, to, name?, named?} (since 2.3.0): the game's own player 1 from
//           before the site's player (iso3200.player) moves onto it, or onto a
//           new UUID where the browser has none: everything of `from` goes to
//           `to` and `from` is retired; `to` takes the name (take_name()). Answers
//           {adopted: bool}; safe to repeat.
// ---------------------------------------------------------------------------
declare(strict_types=1);
require __DIR__ . '/lib.php';

try {
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $db = db();
        $mine = [];
        foreach (['HTTP_X_PLAYER' => 1, 'HTTP_X_PLAYER_2' => 2] as $h => $slot) {
            $u = $_SERVER[$h] ?? '';
            if (valid_uuid($u)) $mine[resolve_player($db, $u)] ??= $slot;
        }
        $out = ['version' => RECORDS_VERSION, 'laps' => [], 'races' => [], 'champs' => []];
        foreach (tables() as [$kind, $season]) {
            $rows = array_map(fn($r) => [
                'name' => $r['name'], 'car' => $r['car'],
                'value' => (float)$r['value'], 'date' => $r['date'], 'touch' => (bool)$r['touch'],
            ] + (isset($mine[$r['uuid']]) ? ['mine' => $mine[$r['uuid']]] : []), top($db, $kind, $season));
            if ($kind === 'champ') $out['champs'] = $rows;
            else $out[$kind . 's'][$season] = $rows;
        }
        $asked = $_SERVER['HTTP_X_PLAYER'] ?? '';
        if (valid_uuid($asked) && !retired($db, $asked)) {
            $uuid = resolve_player($db, $asked);
            $q = $db->prepare('SELECT name, named FROM players WHERE uuid = ?');
            $q->execute([$uuid]);
            $p = $q->fetch();
            $out['me'] = ($p ? ['name' => $p['name'], 'named' => $p['named'] === null ? 0 : (int)$p['named']] : [])
                + ($uuid !== $asked ? ['id' => $uuid] : []) + ['wins' => wins($db, $uuid)];
        }
        json_out(200, $out);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        json_out(405, ['error' => 'method not allowed']);
        exit;
    }

    $raw = file_get_contents('php://input', false, null, 0, 4096);
    $in = json_decode((string)$raw, true);
    $now = time();
    $stamp = gmdate('Y-m-d H:i:s', $now);

    if (is_array($in) && ($in['op'] ?? null) === 'adopt') {
        $from = $in['from'] ?? null;
        $to = $in['to'] ?? null;
        if (!valid_uuid($from) || !valid_uuid($to) || $from === $to) {
            json_out(400, ['error' => 'bad request']);
            exit;
        }
        $db = db();
        if (!rate_ok($db, address_hash(), $now)) {
            json_out(429, ['error' => 'too many submissions, try again later']);
            exit;
        }
        // Done already (a retry after a lost answer): fine, if it went to the same place.
        $q = $db->prepare("SELECT new FROM aliases WHERE old = ? AND kind = 'adopt'");
        $q->execute([$from]);
        $done = $q->fetchColumn();
        if ($done !== false) {
            json_out($done === resolve_player($db, $to) ? 200 : 409, $done === resolve_player($db, $to) ? ['adopted' => true] : ['error' => 'retired']);
            exit;
        }
        if (retired($db, $to)) {
            json_out(409, ['error' => 'retired']);
            exit;
        }
        // A player 1 who never set a record has nothing to move.
        $q = $db->prepare('SELECT 1 FROM players WHERE uuid = ?');
        $q->execute([$from]);
        if (!$q->fetchColumn()) {
            json_out(200, ['adopted' => false]);
            exit;
        }
        merge_player($db, $from, $to, 'adopt', $stamp);
        // The site player's name, where the browser has one (the newest choice wins).
        $name = clean_name(is_string($in['name'] ?? null) ? $in['name'] : '');
        if ($name !== '' && !in_array($name, AI_DRIVERS, true)) take_name($db, $to, $name, $in['named'] ?? null, $stamp);
        json_out(200, ['adopted' => true]);
        exit;
    }

    $uuid = is_array($in) ? ($in['uuid'] ?? '') : '';
    $name = clean_name(is_array($in) && is_string($in['name'] ?? null) ? $in['name'] : '');
    $entries = is_array($in) ? ($in['entries'] ?? []) : null;
    $race = is_array($in) && is_array($in['race'] ?? null) ? $in['race'] : null;
    $unfinished = is_array($in) && is_array($in['unfinished'] ?? null) ? $in['unfinished'] : null;
    $championship = is_array($in) && is_array($in['championship'] ?? null) ? $in['championship'] : null;
    $duel = is_array($in) && is_array($in['duel'] ?? null) ? $in['duel'] : null;
    $mode = is_array($in) ? ($in['mode'] ?? 'season') : null;
    if (!valid_uuid($uuid)
        || !in_array($mode, MODES, true) || ($mode !== 'season' && $championship !== null)
        || $name === '' || in_array($name, AI_DRIVERS, true)
        || !is_array($entries) || count($entries) > 3 || ($race !== null && $unfinished !== null)
        || ($duel !== null && ($entries || $race !== null || $unfinished !== null || $championship !== null))
        || (count($entries) < 1 && $race === null && $unfinished === null && $duel === null)) {
        json_out(400, ['error' => 'bad request']);
        exit;
    }
    if (($in['version'] ?? null) !== RECORDS_VERSION) {
        json_out(409, ['error' => 'old version, reload the game']);
        exit;
    }

    $db = db();
    if (retired($db, $uuid)) {
        json_out(409, ['error' => 'retired']);
        exit;
    }
    $uuid = resolve_player($db, $uuid);
    // A race left unfinished, or a two-player race, on its own: counted
    // apart, and nothing else (two players race for no records).
    if ($duel !== null) {
        if (!rate_ok($db, address_hash() . ':u', $now, UNFINISHED_LIMIT)) {
            json_out(429, ['error' => 'too many submissions, try again later']);
            exit;
        }
        $kept = duel_problem($duel) === null;
        if ($kept) add_duel($db, $uuid, $duel, $stamp);
        json_out(200, ['results' => [], 'kept' => $kept]);
        exit;
    }
    if (!$entries && $unfinished !== null) {
        if (!rate_ok($db, address_hash() . ':u', $now, UNFINISHED_LIMIT)) {
            json_out(429, ['error' => 'too many submissions, try again later']);
            exit;
        }
        $kept = unfinished_problem($unfinished, $mode) === null;
        if ($kept) add_unfinished($db, $uuid, $unfinished, $stamp, $mode);
        json_out(200, ['results' => [], 'kept' => $kept]);
        exit;
    }
    if (!rate_ok($db, address_hash(), $now)) {
        json_out(429, ['error' => 'too many submissions, try again later']);
        exit;
    }

    $db->beginTransaction();
    // The newest chosen name wins, so a renamed player's records follow it.
    take_name($db, $uuid, $name, $in['named'] ?? null, $stamp);

    $results = [];
    $taken = [];   // records taken from others, for the Profile page's Telegram messages
    foreach ($entries as $e) {
        if (!is_array($e) || entry_problem($e, $mode) !== null) {
            $results[] = ['kind' => $e['kind'] ?? null, 'season' => $e['season'] ?? '', 'rank' => null, 'improved' => false, 'rejected' => true];
            continue;
        }
        $kind = $e['kind'];
        $season = $e['season'] ?? '';
        $cmp = $kind === 'champ' ? '>' : '<';
        // Who led this table before: told if this takes it from them.
        $lead = top($db, $kind, $season, 1)[0] ?? null;
        $old = $db->prepare('SELECT value FROM records WHERE version = ? AND kind = ? AND season = ? AND uuid = ?');
        $old->execute([RECORDS_VERSION, $kind, $season, $uuid]);
        $prev = $old->fetchColumn();
        $improved = $prev === false || ($cmp === '<' ? $e['value'] < $prev : $e['value'] > $prev);
        if ($improved) {
            $db->prepare('INSERT INTO records (version, kind, season, uuid, car, value, created, touch, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (version, kind, season, uuid) DO UPDATE SET car = excluded.car, value = excluded.value,
                    created = excluded.created, touch = excluded.touch, mode = excluded.mode')
                ->execute([RECORDS_VERSION, $kind, $season, $uuid, $e['car'], $e['value'], $stamp, ($e['touch'] ?? false) === true ? 1 : 0, $mode]);
        }
        $rank = null;
        foreach (top($db, $kind, $season) as $i => $row) {
            if ($row['uuid'] === $uuid) $rank = $i + 1;
        }
        // Every time goes in the log.
        $db->prepare('INSERT INTO times (version, kind, season, uuid, value, touch, created, mode) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([RECORDS_VERSION, $kind, $season, $uuid, $e['value'], ($e['touch'] ?? false) === true ? 1 : 0, $stamp, $mode]);
        if ($improved && $rank === 1 && $lead && $lead['uuid'] !== $uuid) {
            $taken[] = ['type' => 'record', 'uuid' => $lead['uuid'], 'value' => (float)$e['value'], 'old' => (float)$lead['value']]
                + array_diff_key(record_line($kind, $season, $lead), ['name' => 1, 'value' => 1]);
        }
        $results[] = ['kind' => $kind, 'season' => $season, 'rank' => $rank, 'improved' => $improved];
    }
    if ($race !== null && race_problem($race, $mode) === null) add_race($db, $uuid, $race, $stamp, $mode);
    if ($unfinished !== null && unfinished_problem($unfinished, $mode) === null) add_unfinished($db, $uuid, $unfinished, $stamp, $mode);
    if ($championship !== null && championship_problem($championship) === null) add_championship($db, $uuid, $championship, $stamp);
    $db->commit();
    json_out(200, ['results' => $results, 'wins' => wins($db, $uuid)]);
    // Then tell the Profile page whose records were taken, by whom (the name
    // this player has now), after the answer where the host allows.
    if ($taken) {
        finish_response();
        $q = $db->prepare('SELECT name FROM players WHERE uuid = ?');
        $q->execute([$uuid]);
        $by = (string)$q->fetchColumn();
        notify_panel(array_map(fn($t) => $t + ['by' => $by], $taken));
    }
} catch (Throwable $err) {
    error_log('drive-challenge records: ' . $err->getMessage());
    json_out(500, ['error' => 'records unavailable']);
}
