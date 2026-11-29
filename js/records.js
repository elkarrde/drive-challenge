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
      })
      .catch(() => { this.state = 'failed'; });
  },

  // entries: [{kind: 'lap'|'race'|'champ', season, car, value, touch}]. `done` gets
  // the server's results ([{kind, season, rank, improved}]) and is not called
  // when the submission fails.
  submit(player, entries, done) {
    if (!entries.length || location.protocol === 'file:') return;
    // Player 1's name says when it was chosen, so the newest choice wins across devices.
    const one = Profiles.get(0), named = player.id === one.id && one.site ? one.named || 0 : undefined;
    fetch(this.URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: RECORDS_VERSION, uuid: player.id, name: player.name, named, entries }),
    })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(d => {
        this.data = null;           // tables changed; reload on the next visit
        this.state = 'idle';
        if (done) done(d.results || []);
      })
      .catch(() => {});
  },
};
