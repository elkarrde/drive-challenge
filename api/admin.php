<?php
// ---------------------------------------------------------------------------
// Game admin: log in with the password whose hash is in data/config.php,
// then see the players and each season's tables, and delete single entries or
// everything from one player. Tabs are links (?tab=players, a season, or
// champ), and its forms post back to the tab they're on. The page runs one
// small script (ADMIN_JS: asks before a delete, places the menus), let through
// by its hash; the Content-Security-Policy stops every other. (Super On-and-Off
// Road's admin, cut down: no switches, notes or recovery here; merges come from
// the Profile page.)
// ?view=latest (since 2.9.3) is only the latest races, for a small window such
// as Vivaldi's Webpage widget: it wears the theme the widget shares (--colorBg,
// --colorFg, --colorHighlightBg, --radius), brings itself up to date (LATEST_JS)
// and stays signed in, for that list and nothing else (latest_key()).
// ---------------------------------------------------------------------------
declare(strict_types=1);
require __DIR__ . '/lib.php';

header('Cache-Control: no-store');
header('X-Frame-Options: DENY');
// A button with data-confirm asks first; a menu (popover) opens under its arrow, and
// closes when the page scrolls away from under it.
const ADMIN_JS = <<<'JS'
document.addEventListener('submit', e => {
  const ask = e.submitter && e.submitter.dataset.confirm;
  if (ask && !confirm(ask)) e.preventDefault();
});
const menus = document.querySelectorAll('.menu');
menus.forEach(m => m.addEventListener('toggle', e => {
  if (e.newState !== 'open') return;
  const b = document.querySelector('[popovertarget="' + m.id + '"]').getBoundingClientRect();
  const below = b.bottom + 4 + m.offsetHeight <= innerHeight;
  m.style.left = Math.max(8, b.right - m.offsetWidth) + 'px';
  m.style.top = (below ? b.bottom + 4 : b.top - 4 - m.offsetHeight) + 'px';
}));
addEventListener('scroll', () => menus.forEach(m => m.matches(':popover-open') && m.hidePopover()), true);
JS;
// The latest races, fetched again every minute while they can be seen; greyed while they can't be had.
const LATEST_JS = <<<'JS'
const list = document.querySelector('main');
const load = async () => {
  if (!list || document.hidden) return;
  try {
    const r = await fetch(location.href, { cache: 'no-store' });
    if (!r.ok) throw r.status;
    const now = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('main');
    if (!now) return location.reload();
    if (now.innerHTML !== list.innerHTML) list.innerHTML = now.innerHTML;
    list.classList.remove('stale');
  } catch { list.classList.add('stale'); }
};
setInterval(load, 60000);
document.addEventListener('visibilitychange', load);
JS;
$latest = ($_GET['view'] ?? '') === 'latest';
$script = $latest ? LATEST_JS : ADMIN_JS;
header("Content-Security-Policy: default-src 'none'; script-src 'sha256-" . base64_encode(hash('sha256', $script, true))
    . "'; " . ($latest ? "connect-src 'self'; " : '') . "style-src 'unsafe-inline'; font-src 'self'; form-action 'self'");

$hash = config()['admin_hash'] ?? '';
if ($hash === '') {
    http_response_code(503);
    exit('Admin is not configured (data/config.php).');
}

// The latest races' own sign-in: a cookie that opens ?view=latest and nothing else,
// so a widget needn't ask for the password every day. Signed with the password's
// hash: a new password ends them all; logging out ends this browser's.
const LATEST_COOKIE = 'dcadminlatest';
const LATEST_DAYS = 90;
function latest_key(int $until, string $hash): string
{
    return $until . '.' . hash_hmac('sha256', 'latest|' . $until, $hash);
}
function latest_until(string $hash): int   // until when this browser's is good; 0: it isn't
{
    $c = $_COOKIE[LATEST_COOKIE] ?? '';
    $until = is_string($c) ? (int)$c : 0;
    return $until > time() && hash_equals(latest_key($until, $hash), $c) ? $until : 0;
}
function latest_cookie(string $value, int $until): void
{
    setcookie(LATEST_COOKIE, $value, ['expires' => $until, 'path' => dirname($_SERVER['SCRIPT_NAME']) . '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
}

// The host's default session directory doesn't keep sessions, so they live
// beside the database, where the web can't reach them.
$sessions = DATA_DIR . '/sessions';
if (!is_dir($sessions)) mkdir($sessions, 0700);
session_save_path($sessions);
session_name('dcadmin');
session_set_cookie_params(['path' => dirname($_SERVER['SCRIPT_NAME']) . '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
session_start();
if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
$csrf = $_SESSION['csrf'];
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$msg = '';
$tab = (string)($_GET['tab'] ?? 'players');
if ($tab !== 'players' && $tab !== 'champ' && !in_array($tab, SEASONS, true)) $tab = 'players';
$self = $latest ? 'admin.php?view=latest' : 'admin.php?tab=' . rawurlencode($tab);

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals($csrf, (string)($_POST['csrf'] ?? ''))) {
        http_response_code(400);
        exit('Bad form token; reload the page.');
    }
    $action = $_POST['action'] ?? '';
    if ($action === 'login') {
        if (password_verify((string)($_POST['password'] ?? ''), $hash)) {
            session_regenerate_id(true);
            $_SESSION['admin'] = true;
            if ($latest) {   // not a page that came from a form: it reloads itself
                header('Location: ' . $self, true, 303);
                exit;
            }
        } else {
            sleep(2);
            $msg = 'Wrong password.';
        }
    } elseif ($action === 'logout') {
        $_SESSION = [];
        session_destroy();
        latest_cookie('', 1);
        header('Location: admin.php');
        exit;
    } elseif (!empty($_SESSION['admin'])) {
        $db = db();
        if ($action === 'delete') {
            // The time goes from the log too (since 2.4.0), so it counts nowhere (weekly bests, the year's records).
            $id = (int)($_POST['id'] ?? 0);
            $db->prepare('DELETE FROM times WHERE id IN (SELECT t.id FROM times t JOIN records r ON r.id = ?
                AND t.version = r.version AND t.kind = r.kind AND t.season = r.season AND t.uuid = r.uuid AND t.value = r.value)')->execute([$id]);
            $db->prepare('DELETE FROM records WHERE id = ?')->execute([$id]);
            $msg = 'Entry deleted.';
        } elseif ($action === 'delete_player') {
            // Everything: their records, every time they sent, their race log and championships.
            $uuid = (string)($_POST['uuid'] ?? '');
            foreach (['records', 'times', 'races', 'unfinished', 'championships', 'duels', 'head_start'] as $t) $db->prepare("DELETE FROM $t WHERE uuid = ?")->execute([$uuid]);
            $msg = 'All entries from that player deleted.';
        }
    }
}

// The newest races of everyone. done: 1 a race finished, 0 one left unfinished,
// 2 a two-player race; mode: the championship or a single race (MODES, since
// 2.6.0). Both rows of a two-player race have the same second, so the order
// goes on to the uuid: it never changes between two looks.
function latest_races(PDO $db, int $n): array
{
    return $db->query("SELECT x.*, COALESCE(p.name, '?') AS name FROM (
            SELECT uuid, season, car, place, time, laps, created, 1 AS done, mode FROM races
            UNION ALL SELECT uuid, season, car, NULL, time, laps, created, 0, mode FROM unfinished
            UNION ALL SELECT uuid, season, car, place, time, laps, created, 2, 'duel' FROM duels
        ) x LEFT JOIN players p ON p.uuid = x.uuid
        ORDER BY x.created DESC, x.done, x.uuid LIMIT $n")->fetchAll();
}

$seen = false;   // may this browser see the latest races?
if ($latest) {
    $until = latest_until($hash);
    $seen = !empty($_SESSION['admin']) || $until > 0;
    if ($seen && $until < time() + (LATEST_DAYS - 1) * 86400) {
        $until = time() + LATEST_DAYS * 86400;
        latest_cookie(latest_key($until, $hash), $until);
    }
}
?><!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title><?= $latest ? 'Drive Challenge races' : 'Drive Challenge Admin' ?></title>
  <style>
    /* Press Start 2P by Cody "CodeMan38" Boisclair, SIL Open Font License 1.1 (fonts/OFL.txt) */
    @font-face { font-family: "Press Start 2P"; src: url("../fonts/press-start-2p.woff2") format("woff2"); font-display: swap; }
    /* Big Shoulders by the Big Shoulders Project Authors, SIL Open Font License 1.1 (fonts/OFL-big-shoulders.txt):
       variable, 100–900, latin and latin-ext. The Wrapped's Drive Challenge slides use it too. */
    @font-face { font-family: "Big Shoulders"; src: url("../fonts/big-shoulders-latin.woff2") format("woff2"); font-weight: 100 900; font-display: swap;
      unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
    @font-face { font-family: "Big Shoulders"; src: url("../fonts/big-shoulders-latin-ext.woff2") format("woff2"); font-weight: 100 900; font-display: swap;
      unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF; }
    /* Noto Emoji, SIL Open Font License 1.1 (fonts/OFL-noto-emoji.txt): only the two symbols
       $how uses; a new one needs the font fetched again (Google Fonts, &text=). */
    @font-face { font-family: "Noto Emoji"; src: url("../fonts/noto-emoji-admin.woff2") format("woff2"); font-weight: 500; font-display: swap; }
    /* The title screen's night: navy, yellow and cyan; a colour per track. */
    :root {
      --bg: #eceff6; --paper: #fbfcff; --ink: #12162a; --muted: #5a6380; --line: #d3d8e6; --soft: #e4e8f2;
      --accent: #ffd21f; --accent-ink: #12162a; --link: #0a7ea6; --good: #1f8a4c; --bad: #c62a2a;
      --autumn: #c2651f; --winter: #2b86c4; --spring: #2f9a5a; --summer: #d23f7a; --ring: #6a7a1c; --champ: #b88a00; --players: #0a8fb8;
      --lotus: #c8102e; --evo: #f0f0ea; --viper: #14704a; --alpine: #1d4fa8; --zx: #b4b9c2; --porsche: #f0c419;
      --ferrari: #d0181c; --scoupe: #2450a8; --p106: #e8e8e2;
      --pixel: "Press Start 2P", "Courier New", monospace;
      --body: "Big Shoulders", system-ui, "Segoe UI", Roboto, sans-serif;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0b0e1a; --paper: #131829; --ink: #e9ecf5; --muted: #8f9ab0; --line: #262e48; --soft: #1b2238;
        --accent: #ffe040; --accent-ink: #0b0e1a; --link: #40e0ff; --good: #60e07a; --bad: #ff6a5a;
        --autumn: #f0944a; --winter: #6cc6ff; --spring: #6ad08a; --summer: #ff6fa8; --ring: #c4d650; --champ: #ffe040; --players: #40e0ff;
        color-scheme: dark;
      }
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.45 var(--body); }
    /* A chequered flag along the top. */
    body::before { content: ""; display: block; height: 8px;
      background: repeating-conic-gradient(var(--ink) 0 25%, var(--bg) 0 50%) 0 0 / 8px 8px; opacity: .85; }
    a { color: var(--link); }
    .wrap { max-width: 1240px; margin: 0 auto; padding: 24px 16px 64px; display: grid; gap: 22px; }
    header { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: end; justify-content: space-between; }
    .eyebrow { font: 10px/1.4 var(--pixel); color: var(--champ); letter-spacing: .04em; }
    h1 { margin: 8px 0 0; font: 800 clamp(26px, 5vw, 36px)/1.05 var(--body); letter-spacing: -.01em; }
    h2 { margin: 0; font: 700 18px/1.2 var(--body); }
    .links { display: flex; gap: 16px; align-items: center; font-weight: 600; }
    .muted { color: var(--muted); }
    time { white-space: nowrap; }
    .how { font: 500 18px/1 "Noto Emoji", sans-serif; vertical-align: -3px; color: var(--ink); cursor: help; }
    .num { font-variant-numeric: tabular-nums; text-align: right; }
    code { font-size: 12px; color: var(--muted); }
    button { font: 600 13px/1 var(--body); cursor: pointer; border-radius: 6px; padding: 7px 11px;
      border: 1px solid var(--line); background: var(--paper); color: var(--ink); }
    button:hover { border-color: var(--ink); }
    button.go { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
    button.go:hover { filter: brightness(1.06); }
    button.danger { color: var(--bad); }
    button.danger:hover { border-color: var(--bad); background: color-mix(in srgb, var(--bad) 10%, var(--paper)); }
    button.quiet { border-color: transparent; background: transparent; color: var(--muted); }
    button.quiet:hover { color: var(--ink); border-color: var(--line); }
    /* Delete, and more under its arrow. */
    .split { display: inline-flex; white-space: nowrap; }
    .split form.inline { display: flex; }
    .split form button { border-radius: 6px 0 0 6px; }
    .split .arrow { border-radius: 0 6px 6px 0; border-left: 0; }
    .menu { position: fixed; inset: auto; margin: 0; padding: 4px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); box-shadow: 0 6px 20px rgb(0 0 0 / .18); }
    td.acts .menu button { font-size: 14px; padding: 8px 12px; }
    form.inline { display: inline; }
    .msg { margin: 0; padding: 10px 14px; border-radius: 8px; background: var(--paper); border-left: 4px solid var(--good); font-weight: 600; }
    .msg.error { border-left-color: var(--bad); }
    /* Tabs: links, the current one underlined in its colour. */
    nav.tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 2px solid var(--line); }
    nav.tabs a { --c: var(--muted); display: flex; gap: 8px; align-items: center; padding: 9px 14px 8px; margin-bottom: -2px;
      text-decoration: none; color: var(--muted); font-weight: 600; border-bottom: 3px solid transparent; border-radius: 8px 8px 0 0; }
    nav.tabs a:hover { color: var(--ink); background: var(--soft); }
    nav.tabs a[aria-current] { color: var(--ink); border-bottom-color: var(--c); background: var(--paper); }
    .dot { width: 9px; height: 9px; border-radius: 2px; background: var(--c); flex: none; }
    @media (max-width: 520px) { nav.tabs a { padding: 8px 9px 7px; gap: 6px; font-size: 14px; } }
    .count { font: 600 12px/1 var(--body); padding: 3px 7px; border-radius: 99px; background: var(--soft); color: var(--muted); }
    /* Cards, facts and tables. */
    .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 480px), 1fr)); gap: 18px; align-items: start; }
    .card { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 16px; display: grid; gap: 12px; min-width: 0; }
    .card.accent { border-top: 4px solid var(--c, var(--accent)); }
    .cardhead { display: flex; justify-content: space-between; align-items: baseline; gap: 6px 12px; flex-wrap: wrap; }
    .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(46%, 170px), 1fr)); gap: 12px; }
    .fact { background: var(--paper); border: 1px solid var(--line); border-left: 4px solid var(--c, var(--players)); border-radius: 8px;
      padding: 12px 14px; display: grid; gap: 8px; align-content: start; }
    .fact b { font: 17px/1.2 var(--pixel); }
    .fact span { color: var(--muted); font-size: 14px; }
    .scroll { overflow-x: auto; }
    table { border-collapse: collapse; width: 100%; }
    th { text-align: left; font: 600 11px/1.2 var(--body); text-transform: uppercase; letter-spacing: .08em; color: var(--muted);
      padding: 0 8px 7px; border-bottom: 1px solid var(--line); white-space: nowrap; }
    td { padding: 7px 8px; border-bottom: 1px solid var(--soft); vertical-align: middle; white-space: nowrap; }
    tr:hover td { background: color-mix(in srgb, var(--soft) 55%, transparent); }
    th.num { text-align: right; }
    td.name { font-weight: 600; width: 100%; }
    td.acts { text-align: right; }
    td.acts button { padding: 5px 8px; font-size: 12px; }
    tr.off td { color: var(--muted); }
    tr.cut td { border-bottom: 2px dashed var(--line); }
    .pos { font: 10px/1 var(--pixel); color: var(--muted); }
    tr.p1 .pos { color: var(--c, var(--accent)); }
    .tag { display: inline-block; font: 600 11px/1 var(--body); letter-spacing: .04em; text-transform: uppercase; padding: 3px 6px; border-radius: 4px;
      background: var(--soft); color: var(--muted); vertical-align: 1px; margin-left: 4px; }
    .tag.dnf { color: var(--bad); background: color-mix(in srgb, var(--bad) 12%, transparent); }
    .tag.win { color: var(--accent-ink); background: var(--accent); }
    .car { display: inline-flex; gap: 6px; align-items: center; }
    .car i { width: 10px; height: 10px; border-radius: 3px; background: var(--c); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 25%, transparent); }
    .season { display: inline-flex; gap: 6px; align-items: center; }
    .bar { height: 6px; border-radius: 3px; background: var(--soft); overflow: hidden; min-width: 60px; }
    .bar i { display: block; height: 100%; background: var(--c, var(--champ)); }
    .empty { color: var(--muted); padding: 6px 0; margin: 0; }
    .login { max-width: 380px; margin: 12vh auto 0; }
    .login input { font: 16px var(--body); padding: 10px 11px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--ink); width: 100%; }
    .login input:focus { outline: 2px solid var(--link); outline-offset: 1px; }
    .login button { padding: 10px 18px; font-size: 15px; }
    .note { margin: 0; font-size: 13px; }
<?php if ($latest): ?>
    /* In the colours Vivaldi shares with a widget, or the page's own without them. */
    :root { --body: system-ui, sans-serif; --page: var(--colorBg, var(--paper)); --text: var(--colorFg, var(--ink)); --dim: color-mix(in srgb, var(--text) 68%, var(--page)); }
    html { scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--text) 30%, var(--page)) transparent; }
    body { background: var(--page); color: var(--text); font: 13px/1.35 system-ui, sans-serif; }
    body::before { content: none; }
    .latest { list-style: none; margin: 0; padding: 4px 6px; container-type: inline-size; }
    .latest li { display: grid; grid-template: "name ago" "stage result" / 1fr auto; gap: 1px 12px; padding: 6px 8px; border-radius: var(--radius, 4px); }
    .latest li:hover { background: color-mix(in srgb, var(--text) 7%, var(--page)); }
    .latest .name { grid-area: name; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .latest .stage { grid-area: stage; color: var(--dim); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .latest .stage::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-right: 6px; border-radius: 50%; background: color-mix(in srgb, var(--c) 80%, var(--text)); }
    .latest .num { grid-area: result; }
    .latest .tag { font-size: 10px; padding: 2px 4px; margin: 0 2px 0 0; background: color-mix(in srgb, var(--text) 12%, var(--page)); color: var(--dim); }
    .latest .tag.dnf { color: color-mix(in srgb, var(--bad) 65%, var(--text)); }
    .latest .tag.win { background: var(--colorHighlightBg, var(--accent)); color: var(--colorHighlightFg, var(--accent-ink)); }
    .latest .ago { grid-area: ago; color: var(--dim); text-align: right; }
    .latest .empty, .small { color: var(--dim); font-weight: 400; }
    @container (min-width: 480px) { .latest li { grid-template: "name stage result ago" / 1fr 1.1fr 12em 8em; } }
    .stale { opacity: .5; }
    .small { margin: 0; padding: 2px 14px 10px; font-size: 12px; }
    .small a { color: inherit; }
    .login { border: 0; background: none; box-shadow: none; margin: 0 auto; }
    .login h1 { font: 600 15px/1.3 system-ui, sans-serif; margin: 0; }
    .login input { background: var(--page); color: var(--text); border-color: var(--dim); }
    .login .muted { color: var(--dim); }
    .login .go { background: var(--colorHighlightBg, var(--accent)); border-color: transparent; color: var(--colorHighlightFg, var(--accent-ink)); }
<?php endif ?>
  </style>
</head>
<body>
<?php
  // Small helpers for the page.
  $hidden = fn(array $f) => implode('', array_map(fn($k) => '<input type="hidden" name="' . $h($k) . '" value="' . $h($f[$k]) . '">', array_keys($f)));
  // $ask: what the browser asks first (confirm()), for what can't be undone.
  $button = fn(string $action, string $label, array $f = [], string $class = '', string $ask = '') =>
      '<form method="post" action="' . $h($self) . '" class="inline">' . $hidden(['csrf' => $csrf] + $f)
      . '<button name="action" value="' . $h($action) . '"' . ($class ? ' class="' . $h($class) . '"' : '') . ($ask !== '' ? ' data-confirm="' . $h($ask) . '"' : '') . '>' . $h($label) . '</button></form>';
  $time = fn($v) => ($v >= 60 ? intdiv((int)$v, 60) . ':' . str_pad(number_format(fmod((float)$v, 60), 2), 5, '0', STR_PAD_LEFT) : number_format((float)$v, 2));
  $short = ['lotus' => 'Lotus', 'evo' => 'Evo', 'viper' => 'Viper', 'alpine' => 'A610', 'zx' => '300ZX', 'porsche' => '968',
      'ferrari' => '348', 'scoupe' => 'Scoupe', 'p106' => '106'];
  $car = fn($id) => '<span class="car" style="--c: var(--' . $h($id) . ')" title="' . $h(CAR_NAMES[$id] ?? $id) . '"><i></i>'
      . $h($short[$id] ?? $id) . '</span>';
  $season = fn($id) => '<span class="season" style="--c: var(--' . $h($id) . ')"><span class="dot"></span>' . $h(SEASON_NAMES[$id] ?? $id) . '</span>';
  // How it was driven, as an icon (Noto Emoji, its two symbols only) that says it in words too.
  $how = fn(bool $touch) => $touch ? '<span class="how" role="img" aria-label="touch screen" title="touch screen">📱</span>'
      : '<span class="how" role="img" aria-label="keyboard or gamepad" title="keyboard or gamepad">⌨</span>';
  // A date as HTML: how long ago within 30 days, by the calendar in LOCAL_TZ, with the full
  // date as a tooltip; older (or in the future) the day. $d: a stored moment (UTC,
  // Y-m-d H:i:s) or a day (Y-m-d).
  $ago = function (?string $d, ?int $now = null) use ($h): string {
      if ($d === null || $d === '') return '–';
      $tz = new DateTimeZone(LOCAL_TZ);
      $isDay = strlen($d) === 10;
      $t = $isDay ? new DateTimeImmutable($d . ' 12:00', $tz) : (new DateTimeImmutable($d, new DateTimeZone('UTC')))->setTimezone($tz);
      $n = (new DateTimeImmutable('@' . ($now ?? time())))->setTimezone($tz);
      $day = $t->format('Y-m-d');
      $full = $isDay ? $day : $t->format('Y-m-d H:i');
      // Whole days apart, whatever the clocks do.
      $days = intdiv(strtotime($n->format('Y-m-d') . ' UTC') - strtotime($day . ' UTC'), 86400);
      $min = max(0, intdiv($n->getTimestamp() - $t->getTimestamp(), 60));
      $many = fn(int $x, string $what) => $x . ' ' . $what . ($x === 1 ? '' : 's') . ' ago';
      $text = match (true) {
          $days < 0 || $days > 30 => $day,
          $days === 1 => 'yesterday',
          $days > 1 => $many($days, 'day'),
          $isDay => 'today',
          $min < 1 => 'just now',
          $min < 60 => $many($min, 'minute'),
          default => $many(intdiv($min, 60), 'hour'),
      };
      return '<time datetime="' . $h($isDay ? $day : gmdate('Y-m-d\TH:i:s\Z', $t->getTimestamp())) . '"'
          . ($full !== $text ? ' title="' . $h($full) . '"' : '') . '>' . $h($text) . '</time>';
  };
  // How a race of latest_races() ended, with its tags; $nth: 5th, where no heading says Place.
  $place = function (array $r, bool $nth = false) use ($h): string {
      $n = (int)$r['place'];
      $text = $nth ? $n . (['st', 'nd', 'rd'][$n % 100 > 10 && $n % 100 < 14 ? 9 : $n % 10 - 1] ?? 'th') : (string)$n;
      if ((int)$r['done'] === 2) {
          return '<span class="tag" title="two players">2P</span> ' . ($r['place'] === null ? '<span class="tag dnf">DNF</span>' : $text);
      }
      return ($r['mode'] === 'race' ? '<span class="tag" title="a single race, not the championship">Single</span> ' : '')
          . (!$r['done'] ? '<span class="tag dnf" title="' . (int)$r['laps'] . ' of ' . LAPS . ' laps">DNF</span>'
              : ($n === 1 ? '<span class="tag win">1st</span>' : $text));
  };
  // Delete, with everything of that player's under the arrow. $what: the result and its table.
  $deletes = fn(array $r, string $what, string $stays) => '<span class="split">'
      . $button('delete', 'Delete', ['id' => (int)$r['id']], 'danger', "Delete {$r['name']}'s $what?\n\n$stays This can't be undone.")
      . '<button type="button" class="danger arrow" popovertarget="more' . (int)$r['id'] . '" aria-label="More for ' . $h($r['name']) . '">▾</button></span>'
      . '<div id="more' . (int)$r['id'] . '" class="menu" popover>'
      . $button('delete_player', "Delete all of {$r['name']}'s records…", ['uuid' => $r['uuid']], 'danger quiet',
          "Delete EVERYTHING {$r['name']} has here?\n\nEvery record and time on every stage, their race log, two-player races and championships, "
          . "and with those the cars they've won. This can't be undone.") . '</div>';
  $hours = fn($s) => $s >= 3600 ? number_format($s / 3600, 1) . ' h' : round($s / 60) . ' min';
?>
<?php if ($seen): $recent = latest_races(db(), 25); ?>
  <main>
    <?php if (!$recent): ?><p class="small empty">No races yet.</p><?php endif ?>
    <ol class="latest">
    <?php foreach ($recent as $r): ?>
      <li style="--c: var(--<?= $h($r['season']) ?>)">
        <span class="name"><?= $h($r['name']) ?></span>
        <span class="stage"><?= $h(SEASON_NAMES[$r['season']] ?? $r['season']) ?> · <span title="<?= $h(CAR_NAMES[$r['car']] ?? $r['car']) ?>"><?= $h($short[$r['car']] ?? $r['car']) ?></span></span>
        <span class="num"><?= $place($r, true) ?> · <?= $h($time($r['time'])) ?></span>
        <span class="ago"><?= $ago($r['created']) ?></span>
      </li>
    <?php endforeach ?>
    </ol>
  </main>
  <p class="small"><a href="admin.php" target="_blank" rel="noopener">Game admin</a></p>
<?php elseif (empty($_SESSION['admin'])): ?>
  <div class="wrap">
    <form method="post" class="card login">
      <?php if (!$latest): ?><div class="eyebrow">DRIVE CHALLENGE</div><?php endif ?>
      <h1><?= $latest ? 'Latest races' : 'Game admin' ?></h1>
      <?php if ($msg): ?><p class="msg error"><?= $h($msg) ?></p><?php endif ?>
      <?= $hidden(['csrf' => $csrf, 'action' => 'login']) ?>
      <label class="muted" for="pw">Password</label>
      <input id="pw" type="password" name="password" autofocus autocomplete="current-password">
      <div><button class="go">Log in</button></div>
    </form>
  </div>
<?php else:
  $db = db();
  $v = RECORDS_VERSION;
  // Everyone, with what they did, from the records and the race log (since 2.4.0).
  $players = [];
  foreach ($db->query('SELECT uuid, name, updated FROM players') as $p) {
      $players[$p['uuid']] = $p + ['recs' => 0, 'races' => 0, 'wins' => 0, 'podiums' => 0, 'place' => null, 'dnf' => 0, 'duels' => 0, 'titles' => 0, 'head' => 0,
          'laps' => 0, 'time' => 0.0, 'touch' => 0, 'last' => $p['updated']];
  }
  $add = function (string $sql) use ($db, &$players) {
      foreach ($db->query($sql) as $r) {
          if (!isset($players[$r['uuid']])) continue;
          $p = &$players[$r['uuid']];
          foreach ($r as $k => $val) {
              if ($k === 'uuid') continue;
              if ($k === 'last') $p['last'] = max((string)$p['last'], (string)$val);
              elseif ($k === 'laps' || $k === 'time') $p[$k] += $val;
              else $p[$k] = $val;
          }
          unset($p);
      }
  };
  $add("SELECT uuid, COUNT(*) AS recs, MAX(created) AS last FROM records WHERE version = $v GROUP BY uuid");
  $add('SELECT uuid, COUNT(*) AS races, SUM(place = 1) AS wins, SUM(place <= 3) AS podiums, AVG(place) AS place,
      SUM(laps) AS laps, SUM(time) AS time, SUM(touch) * 2 > COUNT(*) AS touch, MAX(created) AS last FROM races GROUP BY uuid');
  $add('SELECT uuid, COUNT(*) AS dnf, SUM(laps) AS laps, SUM(time) AS time, MAX(created) AS last FROM unfinished GROUP BY uuid');
  $add('SELECT uuid, COUNT(*) AS duels, SUM(laps) AS laps, SUM(time) AS time, MAX(created) AS last FROM duels GROUP BY uuid');
  $add('SELECT uuid, SUM(place = 1 AND completed = 1) AS titles, MAX(created) AS last FROM championships GROUP BY uuid');
  $add('SELECT uuid, 1 AS head FROM head_start');
  $unlockable = count(CHAMP_CARS) - 3;   // the cars a win opens (js/data.js `unlock`)
  uasort($players, fn($a, $b) => strcmp((string)$b['last'], (string)$a['last']));
  $races = (int)$db->query('SELECT COUNT(*) FROM races')->fetchColumn();
?>
  <div class="wrap">
    <header>
      <div>
        <div class="eyebrow">DRIVE CHALLENGE</div>
        <h1>Game admin</h1>
      </div>
      <div class="links">
        <a href="../">Game</a>
        <a href="../../players/">Profile page</a>
        <?= $button('logout', 'Log out', [], 'quiet') ?>
      </div>
    </header>

    <nav class="tabs" aria-label="Sections">
      <a href="?tab=players" style="--c: var(--players)"<?= $tab === 'players' ? ' aria-current="page"' : '' ?>>
        <span class="dot"></span>Players <span class="count"><?= count($players) ?></span></a>
      <?php foreach (SEASON_NAMES as $id => $name): ?>
        <a href="?tab=<?= $h($id) ?>" style="--c: var(--<?= $h($id) ?>)"<?= $tab === $id ? ' aria-current="page"' : '' ?>><span class="dot"></span><?= $h($name) ?></a>
      <?php endforeach ?>
      <a href="?tab=champ" style="--c: var(--champ)"<?= $tab === 'champ' ? ' aria-current="page"' : '' ?>><span class="dot"></span>Championship</a>
    </nav>

    <?php if ($msg): ?><p class="msg"><?= $h($msg) ?></p><?php endif ?>

<?php if ($tab === 'players'):
  $all = $db->query('SELECT (SELECT COALESCE(SUM(laps), 0) FROM races) + (SELECT COALESCE(SUM(laps), 0) FROM unfinished)
          + (SELECT COALESCE(SUM(laps), 0) FROM duels) AS laps,
      (SELECT COALESCE(SUM(time), 0) FROM races) + (SELECT COALESCE(SUM(time), 0) FROM unfinished) + (SELECT COALESCE(SUM(time), 0) FROM duels) AS time,
      (SELECT COUNT(*) FROM unfinished) AS dnf, (SELECT COUNT(*) FROM duels) AS duels,
      (SELECT COUNT(*) FROM championships WHERE place = 1 AND completed = 1) AS titles')->fetch();
  $recent = latest_races($db, 10);
  $cars = $db->query('SELECT car, COUNT(*) AS n FROM (SELECT car FROM races UNION ALL SELECT car FROM duels) GROUP BY car')->fetchAll(PDO::FETCH_KEY_PAIR);
?>
    <div class="facts">
      <div class="fact" style="--c: var(--players)"><b><?= count($players) ?></b><span>players</span></div>
      <div class="fact" style="--c: var(--champ)"><b><?= (int)$db->query("SELECT COUNT(*) FROM records WHERE version = $v")->fetchColumn() ?></b><span>records (version <?= $v ?>)</span></div>
      <div class="fact" style="--c: var(--spring)"><b><?= $races ?></b><span>races finished</span></div>
      <div class="fact" style="--c: var(--autumn)"><b><?= (int)$all['dnf'] ?></b><span>left unfinished</span></div>
      <div class="fact" style="--c: var(--winter)"><b><?= (int)$all['laps'] ?></b><span>laps driven</span></div>
      <div class="fact" style="--c: var(--summer)"><b><?= number_format($all['time'] / 3600, 1) ?></b><span>hours driving</span></div>
      <div class="fact" style="--c: var(--champ)"><b><?= (int)$all['titles'] ?></b><span>championships won</span></div>
      <div class="fact" style="--c: var(--players)"><b><?= (int)$all['duels'] ?></b><span>two-player races (a row per driver)</span></div>
    </div>
    <div class="grid2">
      <section class="card accent" style="--c: var(--players)">
        <div class="cardhead"><h2>Latest races</h2><span class="muted">finished or not, newest first · <a href="?view=latest">only this list</a>, for a browser widget</span></div>
        <?php if (!$recent): ?><p class="empty">No races yet (the log starts with 2.4.0).</p><?php else: ?>
        <div class="scroll"><table>
          <tr><th>Name</th><th>Stage</th><th>Car</th><th class="num">Place</th><th class="num">Time</th><th>When</th></tr>
          <?php foreach ($recent as $r): ?>
            <tr>
              <td class="name"><?= $h($r['name']) ?></td>
              <td><?= $season($r['season']) ?></td>
              <td><?= $car($r['car']) ?></td>
              <td class="num"><?= $place($r) ?></td>
              <td class="num"><?= $h($time($r['time'])) ?></td>
              <td class="muted"><?= $ago($r['created']) ?></td>
            </tr>
          <?php endforeach ?>
        </table></div>
        <?php endif ?>
      </section>
      <section class="card accent" style="--c: var(--champ)">
        <div class="cardhead"><h2>By stage</h2><span class="muted">races finished · left unfinished · cars</span></div>
        <div class="scroll"><table>
          <tr><th>Stage</th><th class="num">Finished</th><th class="num">Unfinished</th><th class="num">Laps</th><th class="num">Driving</th></tr>
          <?php
            $per = [];
            foreach ($db->query('SELECT season, COUNT(*) AS n, SUM(laps) AS laps, SUM(time) AS time FROM races GROUP BY season') as $r) $per[$r['season']]['done'] = $r;
            foreach ($db->query('SELECT season, COUNT(*) AS n, SUM(laps) AS laps, SUM(time) AS time FROM unfinished GROUP BY season') as $r) $per[$r['season']]['dnf'] = $r;
            foreach (SEASONS as $s): $d = $per[$s]['done'] ?? ['n' => 0, 'laps' => 0, 'time' => 0]; $u = $per[$s]['dnf'] ?? ['n' => 0, 'laps' => 0, 'time' => 0]; ?>
            <tr>
              <td class="name"><?= $season($s) ?></td>
              <td class="num"><?= (int)$d['n'] ?></td>
              <td class="num"><?= (int)$u['n'] ?></td>
              <td class="num"><?= (int)$d['laps'] + (int)$u['laps'] ?></td>
              <td class="num"><?= $h($hours((float)$d['time'] + (float)$u['time'])) ?></td>
            </tr>
          <?php endforeach ?>
        </table></div>
        <?php if ($cars): $max = max($cars); ?>
        <div class="scroll"><table>
          <tr><th>Car</th><th class="num">Races</th><th style="width:50%"></th></tr>
          <?php foreach (CARS as $c): $n = (int)($cars[$c] ?? 0); ?>
            <tr><td><?= $car($c) ?></td><td class="num"><?= $n ?></td>
              <td><div class="bar" style="--c: var(--<?= $h($c) ?>)"><i style="width: <?= $max ? round(100 * $n / $max) : 0 ?>%"></i></div></td></tr>
          <?php endforeach ?>
        </table></div>
        <?php endif ?>
      </section>
    </div>
    <section class="card">
      <div class="cardhead"><h2>Everyone</h2><span class="muted">most recent first · races and driving since 2.4.0</span></div>
      <div class="scroll"><table>
        <tr><th>Name</th><th class="num">Records</th><th class="num">Races</th><th class="num">Wins</th><th class="num">Podiums</th><th class="num">Avg place</th>
          <th class="num">Unfinished</th><th class="num" title="two-player races">2P</th><th class="num" title="championships won (+1: head start)">Titles</th>
          <th class="num" title="cars unlocked">Cars</th><th class="num">Driving</th><th>Input</th><th>Last seen</th><th>Player</th></tr>
        <?php foreach ($players as $uuid => $p): ?>
          <tr>
            <td class="name"><?= $h($p['name']) ?></td>
            <td class="num"><?= (int)$p['recs'] ?: '<span class="muted">–</span>' ?></td>
            <td class="num"><?= (int)$p['races'] ?></td>
            <td class="num"><?= (int)$p['wins'] ?: '<span class="muted">–</span>' ?></td>
            <td class="num"><?= (int)$p['podiums'] ?: '<span class="muted">–</span>' ?></td>
            <td class="num"><?= $p['place'] !== null ? $h(number_format((float)$p['place'], 1)) : '<span class="muted">–</span>' ?></td>
            <td class="num"><?= (int)$p['dnf'] ?: '<span class="muted">–</span>' ?></td>
            <td class="num"><?= (int)$p['duels'] ?: '<span class="muted">–</span>' ?></td>
            <td class="num"><?= (int)$p['titles'] ?: ($p['head'] ? '' : '<span class="muted">–</span>') ?><?= $p['head'] ? '<span class="muted" title="head start">+1</span>' : '' ?></td>
            <td class="num"><?= min($unlockable, (int)$p['titles'] + (int)$p['head']) ?: '<span class="muted">–</span>' ?></td>
            <td class="num"><?= $p['time'] ? $h($hours((float)$p['time'])) : '<span class="muted">–</span>' ?></td>
            <td><?= $p['races'] ? $how((bool)$p['touch']) : '<span class="muted">–</span>' ?></td>
            <td class="muted"><?= $ago($p['last']) ?></td>
            <td><code><?= $h(substr($uuid, 0, 8)) ?></code></td>
          </tr>
        <?php endforeach ?>
      </table></div>
    </section>

<?php elseif ($tab === 'champ'):
  $rows = top($db, 'champ', '', 50);
?>
    <div class="facts" style="--c: var(--champ)">
      <div class="fact"><b><?= $rows ? (int)$rows[0]['value'] : '–' ?></b><span>record<?= $rows ? ' · ' . $h($rows[0]['name']) . ' · ' . $ago($rows[0]['date']) : '' ?></span></div>
      <div class="fact"><b><?= MAX_POINTS ?></b><span>the most there is (four wins)</span></div>
      <div class="fact"><b><?= count($rows) ?></b><span>players on the table</span></div>
    </div>
    <section class="card accent" style="--c: var(--champ)">
      <div class="cardhead"><h2>Championship totals</h2><span class="muted">top <?= TOP ?> show in the game; up to 50 here</span></div>
      <?php if (!$rows): ?><p class="empty">No entries yet.</p><?php else: ?>
      <div class="scroll"><table>
        <tr><th class="num">#</th><th>Name</th><th>Car</th><th class="num">Points</th><th style="width:30%"></th><th>Date</th><th></th></tr>
        <?php foreach ($rows as $i => $r): $cls = trim(($i === 0 ? 'p1 ' : '') . ($i >= TOP ? 'off ' : '') . ($i === TOP - 1 && count($rows) > TOP ? 'cut' : '')); ?>
          <tr<?= $cls ? ' class="' . $cls . '"' : '' ?>>
            <td class="num pos"><?= $i + 1 ?></td>
            <td class="name" title="player <?= $h(substr($r['uuid'], 0, 8)) ?>"><?= $h($r['name']) ?><?= $r['touch'] ? ' ' . $how(true) : '' ?></td>
            <td><?= $car($r['car']) ?></td>
            <td class="num"><?= (int)$r['value'] ?></td>
            <td><div class="bar"><i style="width: <?= round(100 * $r['value'] / MAX_POINTS) ?>%"></i></div></td>
            <td class="muted"><?= $ago($r['date']) ?></td>
            <td class="acts"><?= $deletes($r, (int)$r['value'] . ' points from the championship totals', 'The record goes, and that one total from the log; their other totals stay logged, and the championship and the cars it won stay theirs.') ?></td>
          </tr>
        <?php endforeach ?>
      </table></div>
      <?php endif ?>
    </section>

<?php else:
  $tables = ['lap' => 'Fastest laps', 'race' => 'Race times'];
  $rows = [];
  foreach ($tables as $kind => $_) $rows[$kind] = top($db, $kind, $tab, 50);
  $here = $db->prepare('SELECT (SELECT COUNT(*) FROM races WHERE season = ?) AS done, (SELECT COUNT(*) FROM unfinished WHERE season = ?) AS dnf');
  $here->execute([$tab, $tab]);
  $here = $here->fetch();
?>
    <div class="facts" style="--c: var(--<?= $h($tab) ?>)">
      <?php foreach ($tables as $kind => $title): $r = $rows[$kind][0] ?? null; ?>
        <div class="fact"><b><?= $r ? $h($time($r['value'])) : '–' ?></b>
          <span><?= $kind === 'lap' ? 'lap record' : 'race record' ?><?= $r ? ' · ' . $h($r['name']) . ' · ' . $h($short[$r['car']] ?? $r['car']) : '' ?></span></div>
      <?php endforeach ?>
      <div class="fact"><b><?= (int)$here['done'] ?></b><span>races finished · <?= (int)$here['dnf'] ?> unfinished</span></div>
      <div class="fact"><b><?= MIN_LAP[$tab] ?> / <?= MIN_RACE[$tab] ?></b><span>fastest allowed lap / race (s)</span></div>
    </div>
    <p class="muted note" style="margin-top:-8px"><?= $h(SEASON_ABOUT[$tab]) ?></p>
    <div class="grid2">
      <?php foreach ($tables as $kind => $title): ?>
        <section class="card accent" style="--c: var(--<?= $h($tab) ?>)">
          <div class="cardhead"><h2><?= $h($title) ?></h2><span class="muted">top <?= TOP ?> show in the game; up to 50 here</span></div>
          <?php if (!$rows[$kind]): ?><p class="empty">No entries yet.</p><?php else: ?>
          <div class="scroll"><table>
            <tr><th class="num">#</th><th>Name</th><th>Car</th><th class="num">Time</th><th>Date</th><th></th></tr>
            <?php foreach ($rows[$kind] as $i => $r): $cls = trim(($i === 0 ? 'p1 ' : '') . ($i >= TOP ? 'off ' : '') . ($i === TOP - 1 && count($rows[$kind]) > TOP ? 'cut' : '')); ?>
              <tr<?= $cls ? ' class="' . $cls . '"' : '' ?>>
                <td class="num pos"><?= $i + 1 ?></td>
                <td class="name" title="player <?= $h(substr($r['uuid'], 0, 8)) ?>"><?= $h($r['name']) ?><?= $r['touch'] ? ' ' . $how(true) : '' ?></td>
                <td><?= $car($r['car']) ?></td>
                <td class="num"><?= $h($time($r['value'])) ?></td>
                <td class="muted"><?= $ago($r['date']) ?></td>
                <td class="acts"><?= $deletes($r, $time($r['value']) . ' from ' . SEASON_NAMES[$tab] . ", $title", 'The record goes, and that one time from the log; their slower times stay logged.') ?></td>
              </tr>
            <?php endforeach ?>
          </table></div>
          <?php endif ?>
        </section>
      <?php endforeach ?>
    </div>
<?php endif ?>
  </div>
<?php endif ?>
<script><?= $script ?></script>
</body>
</html>
