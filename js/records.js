'use strict';

// ---------------------------------------------------------------------------
// Online records: fastest laps and race times per season, and championship
// totals, kept by api/records.php. Every call fails quietly: from file://,
// on a static server or offline, the game simply has no records to show.
// The tables carry no UUIDs: the players' own rows come back marked (`mine`:
// 1 or 2), and `me` is what the server keeps of player 1 (a newer name, or
// the player a merged UUID is now; Profiles.fromServer).
// ---------------------------------------------------------------------------
const Records = {
  URL: 'api/records.php',
  data: null,
  state: 'idle',     // idle | loading | ready | failed

  load() {
    this.state = 'loading';
    fetch(this.URL, { cache: 'no-store', headers: { 'X-Player': Profiles.get(0).id, 'X-Player-2': Profiles.get(1).id } })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => {
        if (d.version !== RECORDS_VERSION) throw new Error('records version ' + d.version);
        this.data = d;
        this.state = 'ready';
        Profiles.fromServer(d.me);
        if (d.me) Unlocks.fromServer(Profiles.get(0).id, d.me.wins);
      })
      .catch(() => { this.state = 'failed'; });
  },

  // entries: [{kind: 'lap'|'race'|'champ', season, car, value, touch}]. `done` gets
  // the server's results ([{kind, season, rank, improved}]) and is not called
  // when the submission fails. `log` is the race log's part (since 2.4.0):
  // {race: {season, car, place, time, touch}} for a race finished, or
  // {unfinished: {season, car, time, laps}} for one left after GO; since
  // 2.5.0 also {championship: {car, place, points, completed, touch}} with the
  // total, and {duel: {season, car, place, time, laps, touch}} on its own for
  // a two-player race (no records); since 2.6.0 `mode` with the times and
  // the race, where they came from ('season', the championship, or 'race', a
  // single race; api/lib.php MODES). `beacon`:
  // the page is going away, so hand it to the browser (no answer).
  submit(player, entries, done, log, beacon) {
    if ((!entries.length && !log) || location.protocol === 'file:') return;
    // Player 1's name says when it was chosen, so the newest choice wins across devices.
    const one = Profiles.get(0), named = player.id === one.id && one.site ? one.named || 0 : undefined;
    const body = JSON.stringify({ version: RECORDS_VERSION, uuid: player.id, name: player.name, named, entries, ...log });
    if (beacon) {
      try { navigator.sendBeacon(this.URL, new Blob([body], { type: 'application/json' })); } catch (e) { /* ignore */ }
      return;
    }
    fetch(this.URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => {
        this.data = null;           // tables changed; reload on the next visit
        this.state = 'idle';
        Unlocks.fromServer(player.id, d.wins);
        if (done) done(d.results || []);
      })
      .catch(() => {});
  },
};

// ---------------------------------------------------------------------------
// Cars won (since 2.5.0): each one-player championship won opens the next car
// with an `unlock` (js/data.js). The server counts the wins (`me.wins`, and
// `wins` after a championship), so they follow a player onto every device the
// Profile page links; this browser keeps the most it has heard of per player,
// so a win it couldn't send, or a day offline, still counts here. Two
// players share player 1's cars: it is player 1's device.
// ---------------------------------------------------------------------------
const Unlocks = {
  KEY: 'drive-challenge.wins',

  all() {
    try {
      const m = JSON.parse(localStorage.getItem(this.KEY));
      return m && typeof m === 'object' ? m : {};
    } catch (e) { return {}; }
  },

  wins(id = Profiles.get(0).id) {
    const n = this.all()[id];
    return Number.isInteger(n) && n > 0 ? n : 0;
  },

  set(id, n) {
    const m = this.all();
    m[id] = n;
    try { localStorage.setItem(this.KEY, JSON.stringify(m)); } catch (e) { /* storage blocked */ }
  },

  fromServer(id, n) {
    if (Number.isInteger(n) && n > this.wins(id)) this.set(id, n);
  },

  // Whether player 1 may drive a car (always, without an `unlock`).
  open(def) {
    return !def.unlock || def.unlock <= this.wins();
  },

  // How many more wins a car takes.
  need(def) {
    return Math.max(0, (def.unlock || 0) - this.wins());
  },

  // A championship won: count it, and return the car it opened, if any.
  win(id) {
    const n = this.wins(id) + 1;
    this.set(id, n);
    return CARS.find(c => c.unlock === n) || null;
  },
};
