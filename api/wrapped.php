<?php
// ---------------------------------------------------------------------------
// A player's year in review (since 2.4.0), for the Profile page's year-end
// "Wrapped" (players.php, op `year`), in the shape Super On-and-Off Road
// gives (its api/wrapped.php, which this follows). Worked out from the race
// log: races finished (`races`), races left unfinished (`unfinished`), every
// time sent (`times`, which starts with the personal bests kept before
// 2.4.0) and each season's lap length (SEASON_LAP_M). Days and the year are
// LOCAL_TZ's. This game has no Time Attack (attacks: 0) and no achievements
// (feats: []), and the records here are the timed tables only: the
// championship total is points, which the Wrapped doesn't show.
//
// Public things or the player's own only. Others appear as names the tables
// show (the rival) and as positions (rankings), never with their own counts.
// ---------------------------------------------------------------------------
declare(strict_types=1);

// Each track's colour on the Wrapped's slides (its sky and road, brightened).
const SEASON_COLOURS = ['autumn' => '#e0904a', 'winter' => '#9cc8f0', 'spring' => '#8cc860', 'summer' => '#f0c850', 'ring' => '#58b078'];
// The Christmas days (from the 24th, four days). Any racing in them makes a
// Christmas special, as in Super On-and-Off Road.
const XMAS_FROM = '12-24';
const XMAS_DAYS = 4;
const SESSION_GAP = 1800;         // races closer than this (s): one session
// Rankings: a place in the top half, or "more than N% of drivers" from this share.
const RANK_SHARE = 20;
const RANK_METRICS = ['km', 'hours', 'races', 'wins', 'records'];
const TIMED = ['lap', 'race'];    // the tables the Wrapped tells of

// [start, end, final] of $year as of $now: from 1 January (LOCAL_TZ) to
// $now, or to the year's end once it's over (final).
function year_span(int $year, int $now): array
{
    $a = new DateTimeImmutable($year . '-01-01 00:00', new DateTimeZone(LOCAL_TZ));
    $end = $a->modify('+1 year')->getTimestamp();
    return [$a->getTimestamp(), min($now, $end), $now >= $end];
}

// Everyone's driving between $since and $until (UTC strings): uuid =>
// [races, wins, podiums, laps, driven, km, tracks => [season => [laps, races, driven, km]]].
function year_totals(PDO $db, string $since, string $until): array
{
    $out = [];
    $add = function (string $uuid, string $season, int $laps, float $time) use (&$out) {
        $p = &$out[$uuid];
        $p ??= ['races' => 0, 'wins' => 0, 'podiums' => 0, 'attacks' => 0, 'laps' => 0, 'driven' => 0.0, 'km' => 0.0, 'tracks' => []];
        $km = $laps * SEASON_LAP_M[$season] / 1000;
        $p['laps'] += $laps;
        $p['driven'] += $time;
        $p['km'] += $km;
        $t = &$p['tracks'][$season];
        $t ??= ['laps' => 0, 'races' => 0, 'driven' => 0.0, 'km' => 0.0];
        $t['laps'] += $laps;
        $t['driven'] += $time;
        $t['km'] += $km;
    };
    $q = $db->prepare('SELECT uuid, season, COUNT(*) AS n, SUM(place = 1) AS wins, SUM(place <= 3) AS podiums,
        COALESCE(SUM(laps), 0) AS laps, SUM(time) AS time FROM races WHERE created >= ? AND created < ? GROUP BY uuid, season');
    $q->execute([$since, $until]);
    foreach ($q->fetchAll() as $r) {
        if (!isset(SEASON_LAP_M[$r['season']])) continue;
        $add($r['uuid'], $r['season'], (int)$r['laps'], (float)$r['time']);
        $p = &$out[$r['uuid']];
        $p['races'] += (int)$r['n'];
        $p['wins'] += (int)$r['wins'];
        $p['podiums'] += (int)$r['podiums'];
        $p['tracks'][$r['season']]['races'] += (int)$r['n'];
        unset($p);
    }
    // Races left unfinished and two-player races (since 2.5.0): laps and time only.
    foreach (['unfinished', 'duels'] as $table) {
        $q = $db->prepare("SELECT uuid, season, COALESCE(SUM(laps), 0) AS laps, SUM(time) AS time FROM $table WHERE created >= ? AND created < ? GROUP BY uuid, season");
        $q->execute([$since, $until]);
        foreach ($q->fetchAll() as $r) if (isset(SEASON_LAP_M[$r['season']])) $add($r['uuid'], $r['season'], (int)$r['laps'], (float)$r['time']);
    }
    return $out;
}

// The timed tables' leaders over time, from every time sent under the
// current records version: [takes, spells]. takes: [{kind, season, by, from
// (uuid, or null for a table's first leader), ts, value, old}]; spells:
// [{kind, season, uuid, from ts, to ts (null: still holds)}]. A tie keeps the
// earlier time ahead, as the tables do.
function record_history(PDO $db): array
{
    $q = $db->prepare("SELECT kind, season, uuid, value, created FROM times WHERE version = ? AND kind IN ('lap', 'race') ORDER BY id");
    $q->execute([RECORDS_VERSION]);
    $lead = [];      // table => [uuid, value, spell index]
    $takes = [];
    $spells = [];
    foreach ($q->fetchAll() as $r) {
        if (!isset(SEASON_NAMES[$r['season']])) continue;
        $board = $r['kind'] . ' ' . $r['season'];
        $v = (float)$r['value'];
        $ts = strtotime($r['created'] . ' UTC');
        $l = $lead[$board] ?? null;
        if ($l !== null && $v >= $l[1]) continue;
        if ($l !== null && $l[0] === $r['uuid']) { $lead[$board][1] = $v; continue; }
        if ($l !== null) $spells[$l[2]]['to'] = $ts;
        $takes[] = ['kind' => $r['kind'], 'season' => $r['season'], 'by' => $r['uuid'], 'from' => $l[0] ?? null, 'ts' => $ts,
            'value' => $v, 'old' => $l[1] ?? null];
        $spells[] = ['kind' => $r['kind'], 'season' => $r['season'], 'uuid' => $r['uuid'], 'from' => $ts, 'to' => null];
        $lead[$board] = [$r['uuid'], $v, count($spells) - 1];
    }
    return [$takes, $spells];
}

// Positions among $values (uuid => number) for $me: [place, of, more_than %]
// when it's worth saying (a place in the top half, or more than RANK_SHARE% of
// drivers), else null; never for nothing.
function rank_of(array $values, string $me): ?array
{
    $mine = $values[$me] ?? 0;
    $n = count($values);
    if ($mine <= 0 || $n < 2) return null;
    $above = count(array_filter($values, fn($v) => $v > $mine));
    $below = count(array_filter($values, fn($v) => $v < $mine));
    $place = $above + 1;
    $pct = (int)floor(100 * $below / ($n - 1));
    if ($place > (int)ceil($n / 2) && $pct < RANK_SHARE) return null;
    return ['place' => $place, 'of' => $n, 'more_than' => $pct];
}

// $uuid's year (or what there is of it by $now): null when they didn't race
// or send a time in it.
function player_year(PDO $db, string $uuid, int $year, int $now): ?array
{
    [$a, $b, $final] = year_span($year, $now);
    $since = utc($a);
    $until = utc($b);
    $all = year_totals($db, $since, $until);
    // In the year: a race logged, or a time sent (races before 2.4.0 weren't kept, their times were).
    $q = $db->prepare('SELECT COUNT(*) FROM times WHERE uuid = ? AND created >= ? AND created < ?');
    $q->execute([$uuid, $since, $until]);
    $timed = (int)$q->fetchColumn() > 0;
    $me = $all[$uuid] ?? null;
    if (($me === null || $me['laps'] + $me['races'] === 0) && !$timed) return null;
    $me ??= ['races' => 0, 'wins' => 0, 'podiums' => 0, 'attacks' => 0, 'laps' => 0, 'driven' => 0.0, 'km' => 0.0, 'tracks' => []];
    $names = array_column($db->query('SELECT uuid, name FROM players')->fetchAll(), 'name', 'uuid');
    if (!isset($names[$uuid])) return null;
    $all = array_intersect_key($all, $names);      // drivers known by name only
    $who = fn(string $u) => $names[$u] ?? '?';
    $hours = fn(float $s) => round($s / 3600, 2);
    $name = fn(string $s) => SEASON_NAMES[$s];
    $colour = fn(string $s) => SEASON_COLOURS[$s] ?? null;

    // Where: the seasons, the favourite first (most laps).
    $tracks = [];
    foreach ($me['tracks'] as $s => $x) {
        $tracks[] = ['id' => $s, 'name' => $name($s), 'colour' => $colour($s), 'laps' => $x['laps'], 'races' => $x['races'],
            'km' => round($x['km'], 1), 'hours' => $hours($x['driven']), 'share' => $me['laps'] ? round(100 * $x['laps'] / $me['laps']) : 0];
    }
    usort($tracks, fn($x, $y) => [$y['laps'], $y['hours']] <=> [$x['laps'], $x['hours']]);

    // When: finished races by local day, hour and weekday; the longest session.
    $q = $db->prepare('SELECT created, time FROM races WHERE uuid = ? AND created >= ? AND created < ? ORDER BY created');
    $q->execute([$uuid, $since, $until]);
    $days = [];
    $parts = ['morning' => 0, 'afternoon' => 0, 'evening' => 0, 'night' => 0];
    $weekdays = [];
    $sessions = [];
    $prev = null;
    foreach ($q->fetchAll() as $r) {
        $t = local_time($r['created']);
        $days[$t->format('Y-m-d')] = ($days[$t->format('Y-m-d')] ?? 0) + 1;
        $h = (int)$t->format('G');
        $parts[$h >= 5 && $h < 12 ? 'morning' : ($h >= 12 && $h < 17 ? 'afternoon' : ($h >= 17 && $h < 22 ? 'evening' : 'night'))]++;
        $weekdays[$t->format('l')] = ($weekdays[$t->format('l')] ?? 0) + 1;
        $ts = $t->getTimestamp();
        // A race is logged when it ends: it began `time` before.
        if ($prev === null || $ts - (float)$r['time'] - $prev > SESSION_GAP) $sessions[] = ['start' => $ts - (float)$r['time'], 'end' => $ts, 'races' => 0];
        $sessions[count($sessions) - 1]['end'] = $ts;
        $sessions[count($sessions) - 1]['races']++;
        $prev = $ts;
    }
    arsort($days);
    arsort($parts);
    arsort($weekdays);
    usort($sessions, fn($x, $y) => [$y['end'] - $y['start'], $y['races']] <=> [$x['end'] - $x['start'], $x['races']]);
    $long = $sessions[0] ?? null;

    // Getting faster: personal bests in the year, and the biggest improvement
    // on a table (the best before the year, or its first time in it, to the best now).
    $q = $db->prepare("SELECT kind, season, value, created FROM times WHERE uuid = ? AND version = ? AND kind IN ('lap', 'race') AND created < ? ORDER BY id");
    $q->execute([$uuid, RECORDS_VERSION, $until]);
    $best = [];
    $start = [];
    $pbs = 0;
    $pbList = [];
    foreach ($q->fetchAll() as $r) {
        if (!isset(SEASON_NAMES[$r['season']])) continue;
        $k = $r['kind'] . ' ' . $r['season'];
        $v = (float)$r['value'];
        $in = $r['created'] >= $since;
        if ($in && !isset($start[$k])) $start[$k] = $best[$k] ?? $v;
        if (!isset($best[$k]) || $v < $best[$k]) {
            if ($in && isset($best[$k])) { $pbs++; $pbList[] = ['kind' => $r['kind'], 'season' => $r['season'], 'value' => $v, 'old' => $best[$k], 'ts' => strtotime($r['created'] . ' UTC')]; }
            $best[$k] = $v;
        }
    }
    $faster = null;
    foreach ($start as $k => $from) {
        $to = $best[$k];
        if ($to >= $from) continue;
        [$kind, $s] = explode(' ', $k, 2);
        $pct = 100 * ($from - $to) / $from;
        if ($faster === null || $pct > $faster['pct']) {
            $faster = ['track' => $name($s), 'colour' => $colour($s), 'board' => BOARD_KINDS[$kind],
                'from' => $from, 'to' => $to, 'seconds' => round($from - $to, 2), 'pct' => round($pct, 1)];
        }
    }

    // Records: taken, lost, held now, the longest spell, the rival.
    [$takes, $spells] = record_history($db);
    $taken = $lost = [];
    $trades = [];      // other uuid => [count, last ts]
    $takenBy = [];     // uuid => records taken in the year (rankings)
    foreach ($takes as $t) {
        if ($t['ts'] < $a || $t['ts'] >= $b) continue;
        $takenBy[$t['by']] = ($takenBy[$t['by']] ?? 0) + ($t['from'] !== null ? 1 : 0);
        if ($t['by'] === $uuid && $t['from'] !== null) $taken[] = $t;
        if ($t['from'] === $uuid) $lost[] = $t;
        $other = $t['by'] === $uuid ? $t['from'] : ($t['from'] === $uuid ? $t['by'] : null);
        if ($other !== null && isset($names[$other])) $trades[$other] = [($trades[$other][0] ?? 0) + 1, $t['ts']];
    }
    $rival = null;
    if ($trades) {
        uasort($trades, fn($x, $y) => [$y[0], $y[1]] <=> [$x[0], $x[1]]);
        $o = array_key_first($trades);
        $count = fn($list, $field) => count(array_filter($list, fn($t) => $t[$field] === $o));
        $rival = ['name' => $who((string)$o), 'trades' => $trades[$o][0], 'you_took' => $count($taken, 'from'), 'they_took' => $count($lost, 'by')];
    }
    $held = [];
    foreach (tables() as [$kind, $s]) {
        if (!in_array($kind, TIMED, true)) continue;
        if ((top($db, $kind, $s, 1)[0]['uuid'] ?? null) === $uuid) $held[] = ['track' => $name($s), 'board' => BOARD_KINDS[$kind]];
    }
    $longest = null;
    foreach ($spells as $sp) {
        if ($sp['uuid'] !== $uuid) continue;
        $d = min($sp['to'] ?? $b, $b) - max($sp['from'], $a);
        if ($d > 0 && ($longest === null || $d > $longest['seconds'])) {
            $longest = ['seconds' => $d, 'track' => $name($sp['season']), 'colour' => $colour($sp['season']),
                'board' => BOARD_KINDS[$sp['kind']], 'days' => (int)round($d / 86400), 'holds' => $sp['to'] === null];
        }
    }
    if ($longest) unset($longest['seconds']);
    $fmtTake = fn($t) => ['track' => $name($t['season']), 'colour' => $colour($t['season']), 'board' => BOARD_KINDS[$t['kind']],
        'value' => $t['value'], 'old' => $t['old'], 'from' => $t['from'] !== null ? $who($t['from']) : null, 'date' => local_date($t['ts'])];

    // The best moment: the record taken by the widest margin, or the biggest personal best.
    $moment = null;
    foreach ($taken as $t) {
        $m = ($t['old'] - $t['value']) / $t['old'];
        if ($moment === null || $m > $moment[0]) $moment = [$m, ['what' => 'record'] + $fmtTake($t)];
    }
    if ($moment === null) {
        foreach ($pbList as $p) {
            $m = ($p['old'] - $p['value']) / $p['old'];
            if ($moment === null || $m > $moment[0]) {
                $moment = [$m, ['what' => 'best', 'track' => $name($p['season']), 'colour' => $colour($p['season']),
                    'board' => BOARD_KINDS[$p['kind']], 'value' => $p['value'], 'old' => $p['old'], 'date' => local_date($p['ts'])]];
            }
        }
    }

    // Rankings among this year's drivers.
    $uuids = array_keys($all);
    $metric = [
        'km' => array_map(fn($p) => $p['km'], $all), 'hours' => array_map(fn($p) => $p['driven'], $all),
        'races' => array_map(fn($p) => $p['races'], $all), 'wins' => array_map(fn($p) => $p['wins'], $all),
        'records' => $uuids ? array_combine($uuids, array_map(fn($u) => $takenBy[$u] ?? 0, $uuids)) : [],
    ];
    $rankings = [];
    foreach (RANK_METRICS as $m) { $r = rank_of($metric[$m], $uuid); if ($r) $rankings[$m] = $r; }

    $site = ['drivers' => count($all), 'km' => round(array_sum($metric['km']), 1), 'hours' => $hours(array_sum($metric['hours'])),
        'laps' => array_sum(array_map(fn($p) => $p['laps'], $all)), 'races' => array_sum($metric['races'])];

    $q = $db->prepare('SELECT MIN(c) FROM (SELECT MIN(created) AS c FROM times WHERE uuid = ? UNION ALL SELECT MIN(created) FROM races WHERE uuid = ?)');
    $q->execute([$uuid, $uuid]);
    $first = $q->fetchColumn();
    $racesFrom = $db->query('SELECT MIN(c) FROM (SELECT MIN(created) AS c FROM races UNION ALL SELECT MIN(created) FROM unfinished)')->fetchColumn();

    $out = [
        'year' => $year, 'final' => $final, 'until' => local_date($b - 1), 'name' => $who($uuid),
        'racing_since' => $first ? substr((string)$first, 0, 10) : null,
        // Races (and so laps and time) are logged from this day (2.4.0); earlier ones aren't counted.
        'races_from' => $racesFrom && $racesFrom > $since ? local_date(strtotime($racesFrom . ' UTC')) : null,
        'km' => round($me['km'], 1), 'laps' => $me['laps'], 'hours' => $hours($me['driven']),
        'races' => $me['races'], 'wins' => $me['wins'], 'podiums' => $me['podiums'], 'attacks' => 0,
        'tracks' => $tracks,
        'busiest_day' => $days ? ['date' => array_key_first($days), 'races' => reset($days)] : null,
        'longest_session' => $long ? ['date' => local_date((int)$long['start']), 'races' => $long['races'],
            'minutes' => (int)round(($long['end'] - $long['start']) / 60)] : null,
        'time_of_day' => $days ? array_key_first($parts) : null, 'time_of_day_races' => $parts,
        'weekday' => $weekdays ? array_key_first($weekdays) : null,
        'personal_bests' => $pbs, 'faster' => $faster,
        'records_taken' => array_map($fmtTake, $taken), 'records_lost' => count($lost), 'records_held' => $held,
        'longest_hold' => $longest, 'rival' => $rival, 'moment' => $moment[1] ?? null,
        'feats' => [], 'feats_total' => 0, 'rarest' => null,
        'rankings' => $rankings, 'site' => $site,
    ];
    $xmas = christmas($db, $uuid, $year, $a, $b, $names, $takes);
    if ($xmas !== null) $out['christmas'] = $xmas;
    return $out;
}

// The Christmas days of $year (XMAS_FROM, XMAS_DAYS) once they've begun: the
// player's races, laps, km and time in them, records taken and the favourite
// season, against their usual weekend day this year (finished races on a
// Saturday or Sunday, from their first race of the year), and whether
// there's a special (`qualifies`: any race or lap in those days). `complete`
// once the days are over. Site: how many raced then.
function christmas(PDO $db, string $uuid, int $year, int $a, int $b, array $names, array $takes): ?array
{
    $tz = new DateTimeZone(LOCAL_TZ);
    $x0 = new DateTimeImmutable($year . '-' . XMAS_FROM . ' 00:00', $tz);
    $x1 = $x0->modify('+' . XMAS_DAYS . ' days');
    if ($b <= $x0->getTimestamp()) return null;
    $end = min($b, $x1->getTimestamp());
    $all = array_intersect_key(year_totals($db, utc($x0->getTimestamp()), utc($end)), $names);
    $me = $all[$uuid] ?? ['races' => 0, 'laps' => 0, 'km' => 0.0, 'driven' => 0.0, 'tracks' => []];
    $q = $db->prepare('SELECT created FROM races WHERE uuid = ? AND created >= ? AND created < ? ORDER BY created');
    $q->execute([$uuid, utc($a), utc($x0->getTimestamp())]);
    $weekend = 0;
    $firstDay = null;
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $c) {
        $t = local_time($c);
        $firstDay ??= $t->setTime(0, 0);
        if ((int)$t->format('N') >= 6) $weekend++;
    }
    $days = 0;
    if ($firstDay) {
        for ($d = $firstDay; $d < $x0; $d = $d->modify('+1 day')) if ((int)$d->format('N') >= 6) $days++;
    }
    $usual = $days ? $weekend / $days : 0.0;
    $races = $me['races'];
    $taken = 0;
    foreach ($takes as $t) if ($t['by'] === $uuid && $t['from'] !== null && $t['ts'] >= $x0->getTimestamp() && $t['ts'] < $end) $taken++;
    $fav = null;
    foreach ($me['tracks'] as $s => $x) if ($fav === null || $x['laps'] > $me['tracks'][$fav]['laps']) $fav = $s;
    return [
        'from' => $x0->format('Y-m-d'), 'to' => $x1->modify('-1 day')->format('Y-m-d'), 'complete' => $b >= $x1->getTimestamp(),
        'races' => $races, 'laps' => $me['laps'], 'km' => round($me['km'], 1), 'hours' => round($me['driven'] / 3600, 2),
        'records_taken' => $taken,
        'track' => $fav ? ['name' => SEASON_NAMES[$fav], 'colour' => SEASON_COLOURS[$fav] ?? null, 'laps' => $me['tracks'][$fav]['laps']] : null,
        // How many times a usual weekend day's races (null: no weekend raced before).
        'times_usual' => $usual > 0 ? round($races / XMAS_DAYS / $usual, 1) : null,
        'qualifies' => $races > 0 || $me['laps'] > 0,
        'site' => ['drivers' => count(array_filter($all, fn($p) => $p['laps'] > 0 || $p['races'] > 0)),
            'km' => round(array_sum(array_map(fn($p) => $p['km'], $all)), 1)],
    ];
}
