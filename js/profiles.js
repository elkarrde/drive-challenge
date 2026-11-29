'use strict';

// ---------------------------------------------------------------------------
// Player profiles: one per controller slot, kept in localStorage. A profile's
// UUID is its identity (championship points are keyed by it); the name is
// only a label and can be changed. Names must be unique among the profiles
// and must not clash with a computer driver.
//
// Since 2.3.0 player 1 is the site's player (`iso3200.player`, which every game
// on iso3200.net reads first, and which the Profile page at ../players/ links
// across devices and renames): {id, name, named}, named being when the name was
// chosen (ms; 0: never), so the newest choice wins. The game also keeps it under
// its own `drive-challenge.player` for the Profile page. Player 2 stays the
// game's own. `iso3200.device` is the browser's own id, which never changes.
//
// Player 1 from before 2.3.0 had its UUID shown in the public tables, so it is
// never used as the site's player: the first time, the game moves its records
// onto the site's player (or onto a new UUID, if the browser has none) and the
// server retires the old UUID (adopt in api/records.php). Until the server
// answers, player 1 stays as it was; the next load tries again.
// ---------------------------------------------------------------------------
const NAME_MAX = 12;
const NAME_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-\'';

const Profiles = {
  KEY: 'drive-challenge.players',
  ONE_KEY: 'drive-challenge.player',
  SITE_KEY: 'iso3200.player',
  DEVICE_KEY: 'iso3200.device',
  list: null,
  adopting: false,

  uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    // randomUUID needs a secure context; plain http on a LAN address is not one.
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  },

  // A {id, name, named} player under a localStorage key, or null.
  read(key) {
    try {
      const p = JSON.parse(localStorage.getItem(key));
      return p && typeof p.id === 'string' && /^[0-9a-f-]{36}$/.test(p.id) && typeof p.name === 'string' ? p : null;
    } catch (e) { return null; }   // storage blocked or corrupt
  },

  load() {
    let saved = [];
    try { saved = JSON.parse(localStorage.getItem(this.KEY)) || []; } catch (e) { /* storage blocked or corrupt */ }
    if (!Array.isArray(saved)) saved = [];
    this.list = [];
    for (let i = 0; i < 2; i++) {
      const p = saved[i];
      const ok = p && typeof p.id === 'string' && /^[0-9a-f-]{36}$/.test(p.id) && typeof p.name === 'string';
      const name = ok ? this.clean(p.name) : '';
      const row = { id: ok ? p.id : this.uuid(), name: name || 'PLAYER ' + (i + 1) };
      if (i === 0) Object.assign(row, { named: ok && Number.isFinite(p.named) ? p.named : 0, site: !!(ok && p.site),
        fresh: !ok, pending: ok && typeof p.pending === 'string' && /^[0-9a-f-]{36}$/.test(p.pending) ? p.pending : null });
      this.list.push(row);
    }
    const me = this.list[0];
    const site = this.read(this.SITE_KEY) || (me.site ? this.read(this.ONE_KEY) : null);
    if (me.site || me.fresh) {
      // Following the site's player (or new here, with nothing to move).
      if (site) this.follow(site);
      me.site = true;
    }
    // A hand-edited store could hold a clash; fall back to the default label.
    this.list.forEach((p, i) => { if (this.problem(p.name, i)) p.name = 'PLAYER ' + (i + 1); });
    try { if (!localStorage.getItem(this.DEVICE_KEY)) localStorage.setItem(this.DEVICE_KEY, me.site ? me.id : this.uuid()); } catch (e) { /* ignore */ }
    this.save();
  },

  // Player 1 becomes the site's player: its id, and its name where this game allows it.
  follow(site) {
    const me = this.list[0];
    me.id = site.id;
    const named = Number.isFinite(site.named) ? site.named : 0;
    const n = this.clean(site.name);
    if (n && !AI_DRIVERS.includes(n)) {
      me.name = n;
      me.named = named;
      // Player 2 gives way to player 1's name.
      if (this.list[1].name === n) this.list[1].name = n === 'PLAYER 2' ? 'PLAYER 3' : 'PLAYER 2';
    }
  },

  // The first time after 2.3.0, move player 1's records onto the site's player
  // (or a new UUID) on the server; then player 1 follows the site. `done` is
  // called when player 1 changed.
  adopt(done) {
    const me = this.get(0);
    if (me.site || this.adopting) return;
    if (location.protocol === 'file:') return;   // no server: stay as before
    const site = this.read(this.SITE_KEY);
    const to = site ? site.id : (me.pending || (me.pending = this.uuid()));
    this.save();
    this.adopting = true;
    fetch(Records.URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'adopt', from: me.id, to, name: site ? site.name : me.name, named: site ? site.named || 0 : me.named || 0 }),
    })
      // 409: the old UUID was retired already (a restored backup of this store,
      // say): its records went on then, so there is nothing left to move.
      .then(r => (r.ok || r.status === 409 ? null : Promise.reject(r.status)))
      .then(() => {
        // Where the records went is player 1 now (and the site's player, should
        // another tab have made a new one meanwhile).
        const now = this.read(this.SITE_KEY);
        if (now && now.id === to) this.follow(now);
        else me.id = to;
        me.site = true;
        me.pending = null;
        this.save();
        if (done) done();
      })
      .catch(() => {})
      .then(() => { this.adopting = false; });
  },

  // Follow the Profile page (or another game) when it links or renames this
  // browser in another tab. `done` is called when player 1 changed.
  watch(done) {
    addEventListener('storage', e => {
      if (e.key !== this.SITE_KEY && e.key !== this.ONE_KEY) return;
      const me = this.get(0), site = this.read(this.SITE_KEY);
      if (!me.site || !site) return;
      const before = me.id + '|' + me.name;
      this.follow(site);
      this.save();
      if (done && me.id + '|' + me.name !== before) done();
    });
  },

  // What the server says of player 1 (records.php's `me`): a newer name, or
  // (merged by the Profile page) the player it is now.
  fromServer(me) {
    const p = this.get(0);
    if (!me || !p.site) return;
    let changed = false;
    if (typeof me.id === 'string' && /^[0-9a-f-]{36}$/.test(me.id) && me.id !== p.id) { p.id = me.id; changed = true; }
    if (typeof me.name === 'string' && Number.isFinite(me.named) && me.named > p.named && !this.problem(me.name, 0)) {
      p.name = this.clean(me.name);
      p.named = me.named;
      changed = true;
    }
    if (changed) this.save();
  },

  save() {
    const me = this.list[0];
    try {
      localStorage.setItem(this.KEY, JSON.stringify(this.list.map(({ fresh, ...p }) => p)));
      if (me.site) {
        const p = JSON.stringify({ id: me.id, name: me.name, named: me.named || 0 });
        localStorage.setItem(this.ONE_KEY, p);
        localStorage.setItem(this.SITE_KEY, p);
      }
    } catch (e) { /* ignore */ }
    me.fresh = false;
  },

  get(slot) {
    if (!this.list) this.load();
    return this.list[slot];
  },

  // Upper-case, allowed characters only, single spaces, trimmed, clipped.
  clean(name) {
    const up = String(name).toUpperCase().split('').filter(c => NAME_CHARS.includes(c)).join('');
    return up.replace(/ +/g, ' ').trim().slice(0, NAME_MAX);
  },

  // Why `name` cannot be used by `slot`, or null when it can.
  problem(name, slot) {
    const n = this.clean(name);
    if (!n) return 'NAME IS EMPTY';
    if (AI_DRIVERS.includes(n)) return 'NAME TAKEN';
    if (!this.list) this.load();
    if (this.list.some((p, i) => i !== slot && p.name === n)) return 'NAME TAKEN';
    return null;
  },

  rename(slot, name) {
    if (this.problem(name, slot)) return false;
    const p = this.get(slot), n = this.clean(name);
    if (n === p.name) return true;
    p.name = n;
    if (slot === 0) p.named = Date.now();
    this.save();
    return true;
  },
};
