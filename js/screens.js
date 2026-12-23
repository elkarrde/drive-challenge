'use strict';

// ---------------------------------------------------------------------------
// Screens: title (with a demo race behind it), car setup, stage intro, the
// race itself, results, championship standings and the final screens.
// Each screen has update(dt) and draw(ctx); Game.go() switches with a fade.
// ---------------------------------------------------------------------------
const COL = {
  title: '#ffe040',
  text: '#ffffff',
  dim: '#9aa4b4',
  hi: '#40e0ff',
  p: ['#ffe040', '#40e0ff'],
  good: '#60f060',
  bad: '#ff5040',
  panel: 'rgba(8,10,24,0.78)',
};

const Game = {
  screen: null,
  next: null,
  fade: 0,          // 0 = clear, 1 = black
  fadeDir: 0,
  time: 0,
  attractSeason: 0,
  pickStage: 0,      // the season last chosen for a single race or two players
  soloMode: 0,       // what 1 PLAYER plays (SOLO_MODES)
  duoMode: 0,        // what 2 PLAYERS play (DUO_MODES)

  go(screen) {
    this.next = screen;
    this.fadeDir = 1;
  },

  update(dt) {
    this.time += dt;
    if (this.fadeDir) {
      this.fade = U.clamp(this.fade + this.fadeDir * dt * 4, 0, 1);
      if (this.fadeDir > 0 && this.fade >= 1) {
        if (this.screen && this.screen.leave) this.screen.leave();
        this.screen = this.next;
        this.next = null;
        if (this.screen.enter) this.screen.enter();
        this.fadeDir = -1;
      } else if (this.fadeDir < 0 && this.fade <= 0) {
        this.fadeDir = 0;
      }
      if (this.fadeDir > 0) return; // no input while fading out
    }
    this.screen.update(dt);
  },

  draw(ctx) {
    this.screen.draw(ctx);
    if (this.fade > 0) {
      ctx.fillStyle = 'rgba(0,0,0,' + this.fade + ')';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
  },
};

// What one player can play, left/right on the title menu (since 2.6.0): the
// championship of the four seasons, or a single race. Time Attack goes here
// one day.
const SOLO_MODES = ['SEASON', 'RACE'];
// What two players can play (since 2.8.0): head to head, just the two of them,
// or a race with a full grid of computer cars matched to theirs.
const DUO_MODES = ['HEAD TO HEAD', 'RACE'];

// ---- shared drawing helpers -------------------------------------------------
const UI = {
  text(ctx, str, x, y, size, color, align) {
    Render.text(ctx, str, x, y, size, color, align);
  },

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = COL.panel;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
  },

  logo(ctx, x, y) {
    const t = Game.time;
    for (const [i, word] of ['DRIVE', 'CHALLENGE'].entries()) {
      const size = i ? 24 : 32, yy = y + i * 38;
      Px.text(ctx, word, x + 3, yy + 3, size, '#000000');
      Px.text(ctx, word, x, yy + 1, size, '#a01818');
      Px.text(ctx, word, x, yy, size, i ? '#ffffff' : '#ffd030');
    }
    const sub = 'THE FOUR SEASONS CHAMPIONSHIP';
    UI.text(ctx, sub, x, y + 70, 8, Math.floor(t * 2) % 2 ? '#ffffff' : '#ffe8a0');
  },

  blink(on) {
    return on && Math.floor(Game.time * 3) % 2 === 0;
  },

  // A 1..5 rating as a row of blocks.
  bar(ctx, label, value, x, y, w, color) {
    UI.text(ctx, label, x, y, 8, COL.dim, 'left');
    const bx = x + w - 5 * 10;
    for (let i = 0; i < 5; i++) {
      // A half rating fills half a block.
      const fill = U.clamp(value - i, 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(bx + i * 10, y, 8, 7);
      ctx.fillStyle = color;
      if (fill > 0) ctx.fillRect(bx + i * 10, y, Math.round(8 * fill), 7);
    }
  },

  // dark: a silhouette (a car still to be won).
  carImage(ctx, def, paint, cx, bottom, scale, pose, dark) {
    let img = Sprites.car(def, paint, pose || 0, false);
    if (dark) img = Sprites.tint(img, '#1c2234');
    const w = img.width * scale, h = img.height * scale;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(Math.round(cx - w * 0.48), Math.round(bottom - 3), Math.round(w * 0.96), 5);
    ctx.drawImage(img, Math.round(cx - w / 2), Math.round(bottom - h), Math.round(w), Math.round(h));
  },

  // A big framed button for the phone menus; `value` is a line under the label.
  button(ctx, x, y, w, h, label, value, on) {
    ctx.fillStyle = on ? 'rgba(60,52,8,0.85)' : 'rgba(8,10,24,0.82)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = on ? COL.title : 'rgba(255,255,255,0.35)';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
    const ly = value ? y + 6 : y + Math.floor((h - 16) / 2);
    UI.text(ctx, label, x + w / 2, ly, 16, on ? COL.title : COL.text);
    if (value) UI.text(ctx, value, x + w / 2, y + h - 13, 8, COL.good);
  },

  // On a phone, the top-left corner that a tap goes back from (Input.tapBack).
  back(ctx) {
    if (Input.phone) UI.text(ctx, '◄ BACK', 6, 8, 8, COL.dim, 'left');
  },

  // "PRESS FIRE", or what to tap on a phone.
  fire(what) {
    return Input.phone ? 'TAP ' + (what || 'TO GO ON') : 'PRESS FIRE' + (what ? ' ' + what : '');
  },

  // Vertical list menu; returns nothing, draws a cursor on `sel`.
  menu(ctx, items, sel, x, y, gap) {
    items.forEach((label, i) => {
      const on = i === sel;
      UI.text(ctx, (on ? '> ' : '  ') + label + (on ? ' <' : '  '), x, y + i * gap, 8, on ? COL.title : COL.text);
    });
  },
};

// A full-screen view shared by every screen that shows a race in the back.
const FULL_VIEW = () => Render.makeView(0, 0, SCREEN_W, SCREEN_H, false);

// The year-end Wrapped (the Profile page's wrapped/, ../players/wrapped/, as
// in Super On-and-Off Road): from 7 December to the end of January the title
// menu has YOUR <year>!, which opens it in a new tab when the browser allows
// one (after a key or a tap), otherwise in this tab. It links back.
const WRAPPED_URL = '../players/wrapped/';
function yearHint(d = new Date()) {
  if (d.getMonth() === 11 && d.getDate() >= 7) return 'YOUR ' + d.getFullYear() + '!';
  if (d.getMonth() === 0) return 'YOUR ' + (d.getFullYear() - 1) + '!';
  return null;
}
function openPage(url) {
  if (!window.open(url, '_blank')) location.href = url;
}

// The hidden text field a phone types its name into.
function nameField() {
  let f = document.getElementById('name');
  if (f) return f;
  f = document.createElement('input');
  Object.assign(f, { id: 'name', type: 'text', maxLength: NAME_MAX, autocomplete: 'off', spellcheck: false });
  f.setAttribute('autocapitalize', 'characters');
  f.setAttribute('enterkeyhint', 'done');
  document.body.appendChild(f);
  return f;
}

// Full screen and landscape where the browser allows it (Android); iPhones
// keep the address bar.
function goFullscreen() {
  try {
    const el = document.documentElement;
    if (!el.requestFullscreen || document.fullscreenElement) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'))
      .catch(() => {});
  } catch (e) { /* not allowed */ }
}

// ---- title -----------------------------------------------------------------
class TitleScreen {
  constructor() {
    this.sel = 0;
    this.showControls = false;
    this.view = FULL_VIEW();
    this.newDemo();
  }

  enter() { Music.play('title'); }

  newDemo() {
    const season = ALL_TRACKS[Game.attractSeason++ % ALL_TRACKS.length];
    this.demo = new Race({ season, roster: makeRoster(U.rng(7 + Game.attractSeason)), attract: true });
    this.demoTime = 0;
    this.pickCar();
    // Let the field spread out a little before we show it.
    for (let i = 0; i < 240; i++) this.demo.update(1 / 60, []);
  }

  pickCar() {
    const pool = this.demo.cars;
    this.follow = pool[Math.floor(Math.random() * pool.length)];
    this.followTime = 0;
  }

  update(dt) {
    this.demo.update(dt, []);
    this.demoTime += dt;
    if ((this.followTime += dt) > 9) this.pickCar();
    if (this.demoTime > 50) this.newDemo();

    const m = Input.menu(0, true);
    if (this.showControls) {
      if (m.fire || m.back || Input.tapped()) { this.showControls = false; Sfx.blip(); }
      return;
    }
    const items = this.items;
    this.sel = Math.min(this.sel, items.length - 1);
    let dir = 0;
    items.forEach((s, i) => {
      const [x0, y0, x1, y1] = this.box(i);
      if (!Input.tapIn(x0, y0, x1, y1)) return;
      this.sel = i;
      // The ends of the phone's big button turn the mode over.
      if (i === 0 && Input.phone && Input.tapIn(x0, y0, x0 + 56, y1)) dir = -1;
      else if (i === 0 && Input.phone && Input.tapIn(x1 - 56, y0, x1, y1)) dir = 1;
      else m.fire = true;
    });
    if (m.up) { this.sel = U.mod(this.sel - 1, items.length); Sfx.blip(); }
    if (m.down) { this.sel = U.mod(this.sel + 1, items.length); Sfx.blip(); }
    if (this.sel < 2 && !dir) dir = (m.right ? 1 : 0) - (m.left ? 1 : 0);
    if (dir && items[this.sel] === '1 PLAYER') { Game.soloMode = U.mod(Game.soloMode + dir, SOLO_MODES.length); Sfx.blip(); }
    if (dir && items[this.sel] === '2 PLAYERS') { Game.duoMode = U.mod(Game.duoMode + dir, DUO_MODES.length); Sfx.blip(); }
    if (m.fire) {
      Sfx.select();
      const item = items[this.sel];
      if (item === 'CONTROLS') this.showControls = true;
      else if (item === 'SOUND') Sfx.cycle();
      else if (item === 'MUSIC') Music.cycle();
      else if (item === 'HIGH SCORES') Game.go(new RecordsScreen());
      else if (item === yearHint()) openPage(WRAPPED_URL);
      else {
        if (Input.phone) goFullscreen();
        Game.go(new SetupScreen(item === '2 PLAYERS' ? 2 : 1));
      }
    }
  }

  // A phone has one player, big buttons, and buttons for the sound and music
  // levels (M and N on a keyboard). Around the new year, the Wrapped last.
  get items() {
    const items = Input.phone ? ['1 PLAYER', 'HIGH SCORES', 'CONTROLS', 'SOUND', 'MUSIC'] : ['1 PLAYER', '2 PLAYERS', 'HIGH SCORES', 'CONTROLS'];
    const year = yearHint();
    return year ? [...items, year] : items;
  }

  // The tap target of a menu item, in canvas pixels. On a phone 1 PLAYER is a
  // wide button (its mode on it, ◄ ► at the ends) and the rest go in pairs below
  // it; the Wrapped, sixth, is a slim wide one under them.
  box(i) {
    if (Input.phone) {
      if (i === 0) return [40, 110, 440, 146];
      if (i === 5) return [40, 236, 440, 260];
      const x = (i % 2) ? 40 : 244, y = 152 + ((i - 1) >> 1) * 42;
      return [x, y, x + 196, y + 36];
    }
    return [SCREEN_W / 2 - 140, 130 + i * 17, SCREEN_W / 2 + 140, 147 + i * 17];
  }

  draw(ctx) {
    Render.world(ctx, this.view, this.demo, this.follow, Game.time);
    Render.weather(ctx, this.view, this.demo, this.follow, 1 / 60);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    if (this.showControls) return this.drawControls(ctx);

    UI.logo(ctx, SCREEN_W / 2, 26);
    const demoLine = this.demo.season.name + ' · ' + this.follow.name + ' · ' + this.follow.def.short;
    if (Input.phone) {
      const values = { SOUND: VOLUME_STEPS[Sfx.vol][0], MUSIC: VOLUME_STEPS[Music.vol][0] };
      this.items.forEach((s, i) => {
        const [x0, y0, x1, y1] = this.box(i), on = i === this.sel;
        if (i === 5) {   // the Wrapped: slim, its name in green
          UI.button(ctx, x0, y0, x1 - x0, y1 - y0, '', null, on);
          UI.text(ctx, s, (x0 + x1) / 2, y0 + 4, 16, on ? COL.title : COL.good);
        } else UI.button(ctx, x0, y0, x1 - x0, y1 - y0, i ? s : SOLO_MODES[Game.soloMode], values[s], on);
      });
      const [x0, y0, x1] = this.box(0), c = this.sel === 0 ? COL.title : COL.text;
      UI.text(ctx, '◄', x0 + 12, y0 + 10, 16, c, 'left');
      UI.text(ctx, '►', x1 - 12, y0 + 10, 16, c, 'right');
      if (this.items.length > 5) UI.text(ctx, demoLine, SCREEN_W / 2, 272, 8, COL.dim);
      else {
        UI.text(ctx, demoLine, SCREEN_W / 2, 248, 8, COL.dim);
        UI.text(ctx, CARS.length + ' CARS · ' + ALL_TRACKS.length + ' TRACKS · 20 DRIVERS', SCREEN_W / 2, 268, 8, COL.text);
      }
    } else {
      const items = this.items, extra = (items.length - 4) * 17;
      UI.panel(ctx, SCREEN_W / 2 - 140, 126, 280, 80 + extra);
      const modes = { '1 PLAYER': SOLO_MODES[Game.soloMode], '2 PLAYERS': DUO_MODES[Game.duoMode] };
      UI.menu(ctx, items.map(s => modes[s] ? s + ': ' + modes[s] : s), this.sel, SCREEN_W / 2, 134, 17);
      // The Wrapped in green while it isn't chosen.
      if (items[4] && this.sel !== 4) UI.text(ctx, '  ' + items[4] + '  ', SCREEN_W / 2, 134 + 4 * 17, 8, COL.good);
      if (this.sel < 2) {
        UI.text(ctx, '◄', SCREEN_W / 2 - 132, 134 + this.sel * 17, 8, COL.title, 'left');
        UI.text(ctx, '►', SCREEN_W / 2 + 132, 134 + this.sel * 17, 8, COL.title, 'right');
      }
      UI.text(ctx, demoLine, SCREEN_W / 2, 214 + extra, 8, COL.dim);
      UI.text(ctx, CARS.length + ' CARS · ' + ALL_TRACKS.length + ' TRACKS · 20 DRIVERS', SCREEN_W / 2, 262, 8, COL.text);
      UI.text(ctx, 'M: MUSIC   N: SOUND   ESC: BACK / PAUSE', SCREEN_W / 2, 278, 8, COL.dim);
    }
    UI.text(ctx, 'V' + VERSION, 4, SCREEN_H - 10, 8, COL.dim, 'left');
  }

  drawControls(ctx) {
    UI.panel(ctx, 16, 14, SCREEN_W - 32, SCREEN_H - 28);
    if (Input.phone) return this.drawPhoneControls(ctx);
    UI.text(ctx, 'CONTROLS', SCREEN_W / 2, 24, 16, COL.title);
    const rows = [
      ['', 'PLAYER 1', 'PLAYER 2'],
      ['STEER', 'LEFT RIGHT', 'A D'],
      ['ACCELERATE', 'UP', 'W'],
      ['BRAKE', 'DOWN', 'S'],
      ['GEAR UP', 'R.SHIFT /', 'E'],
      ['GEAR DOWN', '.', 'Q'],
      ['SELECT', 'ENTER', 'SPACE'],
      ['PAUSE', 'ESC / P', 'ESC / P'],
      ['MUSIC / SOUND', 'M / N', 'M / N'],
    ];
    rows.forEach((r, i) => {
      const y = 50 + i * 14, c = i ? COL.text : COL.title;
      UI.text(ctx, r[0], 36, y, 8, COL.dim, 'left');
      UI.text(ctx, r[1], 250, y, 8, c);
      UI.text(ctx, r[2], 380, y, 8, c);
    });
    const notes = [
      'ONE PLAYER: EITHER SET OF KEYS WORKS.',
      'GAMEPAD: STICK STEERS, A/RT GAS, X/LT BRAKE,',
      'RB/LB CHANGE GEAR, START PAUSES.',
      'MANUAL GEARS SHIFT FASTER THAN AUTOMATIC.',
      'REACH EACH CHECKPOINT BEFORE TIME RUNS OUT.',
      'FINISH IN THE TOP 10 TO REACH THE NEXT STAGE.',
    ];
    notes.forEach((n, i) => UI.text(ctx, n, SCREEN_W / 2, 188 + i * 12, 8, i < 3 ? COL.dim : COL.text));
    if (UI.blink(true)) UI.text(ctx, 'PRESS FIRE', SCREEN_W / 2, 266, 8, COL.title);
  }

  drawPhoneControls(ctx) {
    UI.text(ctx, 'CONTROLS', SCREEN_W / 2, 24, 16, COL.title);
    const lines = [
      ['THE CAR IS ALWAYS FLAT OUT,', COL.text],
      ['ON AUTOMATIC GEARS.', COL.text],
      ['', null],
      ['HOLD THE LEFT OR RIGHT HALF', COL.text],
      ['OF THE SCREEN TO STEER.', COL.text],
      ['', null],
      ['TAP THE TOP TO PAUSE.', COL.text],
      ['TAP ◄ BACK, TOP LEFT, TO GO BACK.', COL.text],
      ['', null],
      ['REACH EACH CHECKPOINT BEFORE TIME RUNS OUT.', COL.dim],
      ['FINISH IN THE TOP 10 TO REACH THE NEXT STAGE.', COL.dim],
      ['A GAMEPAD WORKS TOO.', COL.dim],
    ];
    lines.forEach(([t, c], i) => t && UI.text(ctx, t, SCREEN_W / 2, 56 + i * 14, 8, c));
    if (UI.blink(true)) UI.text(ctx, 'TAP TO GO BACK', SCREEN_W / 2, 266, 8, COL.title);
  }
}

// ---- car setup ---------------------------------------------------------------
class SetupScreen {
  constructor(players) {
    this.players = players;
    this.solo = players === 1;
    this.single = this.solo && SOLO_MODES[Game.soloMode] === 'RACE';
    this.slots = [];
    // Rows: 0 name, 1 car, 2 gears, 3 start. `edit` is set while renaming.
    for (let i = 0; i < players; i++) this.slots.push({ car: i === 1 ? 2 : 0, manual: false, row: 1, ready: false, edit: null });
    this.bg = Backgrounds.get(SEASONS[3]);
  }

  // Phone tap targets (one player): the name plate, either side of the car, START.
  get boxes() {
    const cx = SCREEN_W / 2;
    return { name: [40, 28, SCREEN_W - 40, 50], prev: [6, 50, cx - 70, 196], next: [cx + 70, 50, SCREEN_W - 6, 196],
      start: [cx - 80, 254, cx + 80, 280] };
  }

  enter() {
    // The soft keyboard only opens from inside the tap itself: a tap on the
    // name opens it; a tap anywhere else closes it.
    Input.onTap = p => {
      if (!Input.phone) return;
      const s = this.slots[0], [x0, y0, x1, y1] = this.boxes.name;
      const onName = p.x >= x0 && p.x < x1 && p.y >= y0 && p.y < y1;
      if (s.edit && s.edit.field) { if (!onName) s.edit.field.blur(); }
      else if (onName && !s.edit && !s.ready) this.startField(s);
    };
  }

  leave() {
    Input.onTap = null;
    const s = this.slots[0];
    if (s.edit && s.edit.field) { const f = s.edit.field; s.edit = null; f.blur(); }
    Input.typing = false;
  }

  // Rename on a phone: the name goes into the hidden text field (the soft
  // keyboard types there); leaving the field keeps the name if it's good.
  startField(s) {
    const f = nameField(), e = s.edit = { text: Profiles.get(0).name, error: null, field: f };
    Input.typing = true;
    f.value = e.text;
    f.onblur = () => {
      if (s.edit !== e) return;
      if (!Profiles.problem(e.text, 0)) { Profiles.rename(0, e.text); Sfx.select(); }
      s.edit = null;
      Input.typing = false;
    };
    f.focus();
    f.setSelectionRange(f.value.length, f.value.length);
    Sfx.select();
  }

  // The phone's taps and swipes for the one player: they change the car,
  // and START gets going.
  phoneTaps(s, m) {
    const b = this.boxes, hit = k => Input.tapIn(...b[k]);
    if (s.ready) return;
    s.row = 1;
    if (hit('prev')) m.left = true;
    if (hit('next')) m.right = true;
    if (hit('start')) { s.row = 3; m.fire = true; }
    m.up = m.down = false;
  }

  // Whether slot i may race the car it shows: a car still to be won can't
  // (Unlocks), nor the Scoupe in the championship (single races and two players).
  available(i) {
    const def = CARS[this.slots[i].car];
    return def.champ === false ? !this.solo || this.single : Unlocks.open(def);
  }

  // Why not, in the room a panel has.
  lockText(def, wide) {
    if (def.champ === false) return 'SINGLE RACE OR TWO PLAYERS ONLY';
    const need = Unlocks.need(def), s = need > 1 ? 'S' : '';
    if (!wide) return 'LOCKED: ' + need + ' MORE WIN' + s;
    return Unlocks.wins() ? 'WIN ' + need + ' MORE CHAMPIONSHIP' + s + ' TO UNLOCK'
      : need > 1 ? 'WIN ' + need + ' CHAMPIONSHIPS TO UNLOCK' : 'WIN A CHAMPIONSHIP TO UNLOCK';
  }

  paintFor(i) {
    const def = CARS[this.slots[i].car];
    if (i === 1 && this.slots[0].car === this.slots[1].car) return def.altPaint;
    return def.paint;
  }

  update(dt) {
    // Renaming is modal: the keyboard belongs to whoever is typing.
    const editing = this.slots.findIndex(s => s.edit);
    if (editing >= 0) return this.updateEdit(this.slots[editing], editing);

    let back = false;
    this.slots.forEach((s, i) => {
      const m = Input.menu(i, this.solo);
      if (Input.phone && this.solo) {
        this.phoneTaps(s, m);
        m.back = m.back || Input.tapBack();
      }
      back = back || m.back;
      if (s.ready) {
        if (m.fire || m.left || m.right || m.up) { s.ready = false; Sfx.blip(); }
        return;
      }
      if (m.up) { s.row = U.mod(s.row - 1, 4); Sfx.blip(); }
      if (m.down) { s.row = U.mod(s.row + 1, 4); Sfx.blip(); }
      const dir = (m.right ? 1 : 0) - (m.left ? 1 : 0);
      if (dir && s.row === 1) { s.car = U.mod(s.car + dir, CARS.length); Sfx.blip(); }
      if (dir && s.row === 2) { s.manual = !s.manual; Sfx.blip(); }
      if (m.fire) {
        if (s.row === 0) { s.edit = { text: Profiles.get(i).name, error: null }; Sfx.select(); }
        else if (s.row < 3) { s.row++; Sfx.blip(); } else if (!this.available(i)) Sfx.beep(150, 0.25);
        else { s.ready = true; Sfx.select(); }
      }
    });
    Input.typing = this.slots.some(s => s.edit);
    if (back) { Sfx.blip(); Game.go(new TitleScreen()); return; }
    if (this.slots.every(s => s.ready)) {
      const humans = this.slots.map((s, i) => ({
        slot: i,
        def: CARS[s.car],
        manual: s.manual && !Input.phone,   // a phone has no gear buttons
        paint: this.paintFor(i),
        id: Profiles.get(i).id,
        name: Profiles.get(i).name,
      }));
      const what = !this.solo ? new Duel(humans, DUO_MODES[Game.duoMode] === 'RACE') : this.single ? new SingleRace(humans) : new Championship(humans);
      Game.go(new StageScreen(what, what.pick ? Game.pickStage : 0));
    }
  }

  // Type on the keyboard, or build the name a letter at a time with the
  // arrows / d-pad: up and down change the last letter, right adds one,
  // left deletes one.
  updateEdit(s, i) {
    const e = s.edit, pad = Input.padMenu(i, this.solo);
    if (e.field) return this.updateField(s);
    let text = e.text;
    for (const c of Input.typed) {
      const ch = c.toUpperCase();
      if (NAME_CHARS.includes(ch) && text.length < NAME_MAX) text += ch;
    }
    if (Input.key('Backspace') || Input.key('ArrowLeft') || pad.left) text = text.slice(0, -1);
    if ((Input.key('ArrowRight') || pad.right) && text.length < NAME_MAX) text += 'A';
    const step = (Input.key('ArrowUp') || pad.up ? 1 : 0) - (Input.key('ArrowDown') || pad.down ? 1 : 0);
    if (step) {
      if (!text) text = step > 0 ? ' ' : 'A';
      const k = NAME_CHARS.indexOf(text[text.length - 1]);
      text = text.slice(0, -1) + NAME_CHARS[U.mod(k + step, NAME_CHARS.length)];
    }
    if (text !== e.text) { e.text = text; e.error = null; Sfx.blip(); }

    if (Input.key('Escape') || pad.back) {
      s.edit = null;
      Sfx.blip();
    } else if (Input.key('Enter') || Input.key('NumpadEnter') || pad.fire) {
      e.error = Profiles.problem(text, i);
      if (e.error) Sfx.beep(150, 0.25);
      else { Profiles.rename(i, text); s.edit = null; Sfx.select(); }
    }
    Input.typing = !!s.edit;
  }

  // The phone's name field: the text is whatever the field holds, in the
  // characters a name may have. Done (Enter) checks it; leaving the field
  // (a tap anywhere) keeps it if it's good.
  updateField(s) {
    const e = s.edit, f = e.field;
    const text = f.value.toUpperCase().split('').filter(c => NAME_CHARS.includes(c)).join('').slice(0, NAME_MAX);
    if (f.value !== text) f.value = text;
    if (text !== e.text) { e.text = text; e.error = null; Sfx.blip(); }
    if (Input.key('Escape')) {
      s.edit = null;
      f.blur();
    } else if (Input.key('Enter') || Input.key('NumpadEnter')) {
      e.error = Profiles.problem(text, 0);
      if (e.error) Sfx.beep(150, 0.25);
      else f.blur();
    }
    Input.typing = !!s.edit;
  }

  draw(ctx) {
    // Summer sky and hills as a backdrop.
    const C = SEASONS[3].colors, g = ctx.createLinearGradient(0, 0, 0, SCREEN_H);
    g.addColorStop(0, C.skyTop); g.addColorStop(0.6, C.skyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const off = Game.time * 0.01, hz = SCREEN_H - 110;
    Render.layer(ctx, this.bg.clouds, SCREEN_W, off * 0.5, hz - this.bg.clouds.height - 40, 1);
    Render.layer(ctx, this.bg.far, SCREEN_W, off, hz - this.bg.far.height + 2, 1);
    Render.layer(ctx, this.bg.near, SCREEN_W, off * 2, hz - this.bg.near.height + 2, 1);
    ctx.fillStyle = C.grass[1];
    ctx.fillRect(0, hz, SCREEN_W, SCREEN_H - hz);

    UI.text(ctx, 'CHOOSE YOUR CAR', SCREEN_W / 2, 6, 16, COL.title);
    // Two players sit as their keys do: player 2 (WASD) on the left, player 1
    // (the arrows) on the right.
    const pw = SCREEN_W / this.players;
    this.slots.forEach((s, i) => this.drawSlot(ctx, s, i, (this.players - 1 - i) * pw, pw));
    UI.back(ctx);
    const phone = Input.phone && this.solo;
    const help = phone ? (this.slots[0].edit ? 'TYPE YOUR NAME, THEN DONE' : 'TAP THE NAME TO RENAME · ◄ ► ANOTHER CAR')
      : this.slots.some(s => s.edit) ? 'TYPE A NAME, OR UP/DOWN · RIGHT ADD · LEFT DEL'
      : this.slots.some(s => s.row === 0 && !s.ready) ? 'FIRE RENAME · UP/DOWN SELECT · ESC BACK'
      : 'UP/DOWN SELECT · LEFT/RIGHT CHANGE · ESC BACK';
    UI.text(ctx, help, SCREEN_W / 2, SCREEN_H - 11, 8, COL.text);
  }

  drawSlot(ctx, s, i, x0, pw) {
    const def = CARS[s.car], cx = x0 + pw / 2, wide = this.players === 1, phone = Input.phone && wide;
    const open = this.available(i), locked = !Unlocks.open(def);
    UI.panel(ctx, x0 + 6, 28, pw - 12, SCREEN_H - 44);
    UI.carImage(ctx, def, this.paintFor(i), cx, wide ? 150 : 140, 2, Math.sin(Game.time * 1.5) > 0.85 && !locked ? 1 : 0, locked);
    const live = !s.ready && !s.edit;
    const name = s.edit ? s.edit.text + (UI.blink(true) ? '_' : ' ') : live && s.row === 0 ? '> ' + Profiles.get(i).name + ' <' : Profiles.get(i).name;
    // A plate keeps the name readable over the taller cars.
    ctx.fillStyle = COL.panel;
    ctx.fillRect(Math.round(cx - name.length * 4 - 6), 31, name.length * 8 + 12, 14);
    UI.text(ctx, name, cx, 34, 8, COL.p[i]);
    const arrows = s.row === 1 && live;
    if (phone && live) {
      UI.text(ctx, '◄', x0 + 40, 92, 16, COL.title, 'left');
      UI.text(ctx, '►', x0 + pw - 40, 92, 16, COL.title, 'right');
    } else if (arrows) {
      UI.text(ctx, '◄', x0 + 18, 100, 8, COL.title, 'left');
      UI.text(ctx, '►', x0 + pw - 18, 100, 8, COL.title, 'right');
    }
    UI.text(ctx, def.maker, cx, wide ? 160 : 148, 8, COL.dim);
    UI.text(ctx, def.model, cx, wide ? 172 : 159, 8, s.row === 1 && live ? COL.title : COL.text);
    if (wide) UI.text(ctx, def.year + ' · ' + def.spec, cx, 184, 8, COL.dim);

    const bw = wide ? 300 : 196, bx = cx - bw / 2;
    let y = wide ? 200 : 174;
    const st = def.stats;
    const bars = [['TOP SPEED', st.speed], ['CORNER DRY', st.corner], ['CORNER WET', st.cornerWet ?? st.corner],
      ['ACCEL DRY', st.accelDry], ['ACCEL WET', st.accelWet]];
    for (const [label, v] of bars) {
      UI.bar(ctx, label, v, bx, y, bw, label.endsWith('WET') ? '#60b0ff' : '#ff9030');
      y += 10;
    }
    y += 6;
    if (phone) {
      const [bx0, by0, bx1, by1] = this.boxes.start;
      if (s.edit) UI.text(ctx, s.edit.error || 'AUTOMATIC GEARS', cx, by0 + 9, 8, s.edit.error ? COL.bad : COL.dim);
      else if (!open) UI.text(ctx, this.lockText(def, true), cx, by0 + 9, 8, COL.dim);
      else UI.button(ctx, bx0, by0, bx1 - bx0, by1 - by0, s.ready ? 'READY!' : 'START', null, true);
      return;
    }
    const gear = (s.manual ? 'MANUAL' : 'AUTOMATIC');
    UI.text(ctx, 'GEARS', bx, y, 8, COL.dim, 'left');
    UI.text(ctx, (s.row === 2 && live ? '◄ ' + gear + ' ►' : gear), bx + bw, y, 8, s.row === 2 && live ? COL.title : COL.text, 'right');
    y += 16;
    const label = s.ready ? 'READY!' : 'START';
    const on = s.row === 3 || s.ready;
    if (s.edit) {
      UI.text(ctx, s.edit.error || 'ENTER/A OK · ESC/B BACK', cx, y, 8, s.edit.error ? COL.bad : COL.dim);
    } else if (!open) {
      UI.text(ctx, this.lockText(def, wide), cx, y, 8, on && UI.blink(true) ? COL.bad : COL.dim);
    } else if (!s.ready || UI.blink(true) || this.players === 1) {
      UI.text(ctx, s.ready ? label : on ? '> ' + label + ' <' : label, cx, y, 8, s.ready ? COL.good : on ? COL.title : COL.text);
    }
    if (s.ready && this.players > 1 && !this.slots.every(o => o.ready)) {
      UI.text(ctx, 'WAITING...', cx, y + 12, 8, COL.dim);
    }
  }
}

// ---- championship state -------------------------------------------------------
class Championship {
  // humans: [{slot, id, def, manual, paint, name}]
  // Points are keyed by id (profile UUID or roster id), never by name.
  constructor(humans) {
    this.humans = humans.map(h => ({ ...h, points: 0, alive: true }));
    this.roster = makeRoster(U.rng(Math.floor(Math.random() * 1e9)));
    this.mode = 'season';
    this.points = new Map(this.roster.map(r => [r.id, 0]));
    for (const h of this.humans) this.points.set(h.id, 0);
    this.stage = 0;
    this.history = [];
  }

  get twoPlayer() { return this.humans.length > 1; }
  alive() { return this.humans.filter(h => h.alive); }

  // Feed one race's result rows in; marks humans that failed to qualify.
  record(rows, raceHumans) {
    for (const r of rows) {
      const id = r.human >= 0 ? raceHumans[r.human].id : r.id;
      this.points.set(id, (this.points.get(id) || 0) + r.points);
      if (r.human >= 0) {
        const h = raceHumans[r.human];
        h.points += r.points;
        h.lastPos = r.dnf ? null : r.pos;
        if (!r.qualified) h.alive = false;
      }
    }
    this.history.push(rows);
  }

  standings() {
    const rows = [];
    for (const [id, pts] of this.points) {
      const human = this.humans.find(h => h.id === id) || null;
      const who = human || this.roster.find(r => r.id === id);
      rows.push({ id, name: who.name, pts, human, def: who.def });
    }
    rows.sort((a, b) => b.pts - a.pts || (a.human ? -1 : 1));
    rows.forEach((r, i) => { r.pos = i > 0 && rows[i - 1].pts === r.pts ? rows[i - 1].pos : i + 1; });
    return rows;
  }
}

// ---- two players (since 2.5.0) --------------------------------------------------
// One race on a season of their choosing: just the two of them (head to head),
// or since 2.8.0 with a full grid matched to their cars (field). No records
// (the race log keeps the laps and driving time), and as many rematches as
// they like, with the wins over each other counted on the way.
class Duel {
  constructor(humans, field) {
    this.humans = humans.map(h => ({ ...h, points: 0, alive: true, won: 0 }));
    this.roster = [];
    this.field = !!field;
    this.seed = Math.floor(Math.random() * 1e9);
    this.duel = true;
    this.pick = true;                 // the players choose the season
    this.history = [];
  }

  get twoPlayer() { return true; }
  alive() { return this.humans; }

  // The better placed of the two wins, if they finished.
  record(rows, raceHumans) {
    let first = null;
    for (const r of rows) {
      if (r.human < 0) continue;
      const h = raceHumans[r.human];
      h.lastPos = r.dnf ? null : r.pos;
      if (!r.dnf && !first) first = h;
    }
    if (first) first.won++;
    this.history.push(rows);
  }

  // "P1 2 - 1 P2", once anybody has won.
  score() {
    const [a, b] = this.humans;
    return a.won || b.won ? 'P1 ' + a.won + ' - ' + b.won + ' P2' : '';
  }
}

// ---- a single race (since 2.6.0) ------------------------------------------------
// One player on a season of their choosing, on that season's championship
// track, from the back of the grid, for the same records. No points, and any
// car they have, the Scoupe and the 106 too. The field's cars are matched to
// the player's car on the season's track (matchField, since 2.8.0). As many
// rematches as they like, against the same drivers in the same cars.
class SingleRace {
  constructor(humans) {
    this.humans = humans.map(h => ({ ...h, points: 0, alive: true }));
    this.seed = Math.floor(Math.random() * 1e9);
    this.field = true;
    this.single = true;
    this.mode = 'race';
    this.pick = true;
    this.history = [];
  }

  get twoPlayer() { return false; }
  alive() { return this.humans; }

  record(rows, raceHumans) {
    for (const r of rows) if (r.human >= 0) raceHumans[r.human].lastPos = r.dnf ? null : r.pos;
    this.history.push(rows);
  }
}

// ---- stage intro ----------------------------------------------------------------
class StageScreen {
  constructor(champ, stage) {
    this.champ = champ;
    this.humans = champ.alive();
    this.view = FULL_VIEW();
    this.t = 0;
    this.setStage(stage);
  }

  // A single race and two players choose the track here (left/right): a season's
  // or one of the others; a championship has its order.
  setStage(stage) {
    this.stage = stage;
    this.season = ALL_TRACKS[stage];
    this.race = new Race({ season: this.season, stage, humans: this.humans, roster: this.champ.field ? fieldRoster(this.champ.seed, this.champ.humans, this.season) : this.champ.roster, duel: !!this.champ.duel, mode: this.champ.mode });
    if (this.champ.pick) Game.pickStage = stage;
  }

  enter() { Music.play(this.season.id); }

  update(dt) {
    this.t += dt;
    let fire = false, back = false, dir = 0;
    for (let i = 0; i < this.champ.humans.length; i++) {
      const m = Input.menu(i, true);
      fire = fire || m.fire;
      back = back || m.back;
      dir = dir || (m.right ? 1 : 0) - (m.left ? 1 : 0);
    }
    // A phone taps the arrows for another season, the corner to go back.
    if (this.champ.pick && Input.phone) {
      if (Input.tapIn(40, 40, 120, 110)) dir = -1;
      else if (Input.tapIn(SCREEN_W - 120, 40, SCREEN_W - 40, 110)) dir = 1;
      else if (Input.tapBack()) back = true;
    }
    fire = fire || (Input.tapped() && !dir && !back);
    if (this.champ.pick && dir) {
      this.setStage(U.mod(this.stage + dir, ALL_TRACKS.length));
      Music.play(this.season.id);
      Sfx.blip();
    } else if (this.t > 0.6 && fire) {
      Sfx.select();
      Game.go(new RaceScreen(this.champ, this.race, this.humans));
    } else if (back) {
      Sfx.blip();
      Game.go(this.champ.pick ? new SetupScreen(this.champ.humans.length) : new TitleScreen());
    }
  }

  draw(ctx) {
    const car = this.race.humans[0];
    Render.world(ctx, this.view, this.race, car, Game.time);
    const S = this.season, surf = SURFACES[S.surface];
    const duel = !!this.champ.duel, pick = !!this.champ.pick;
    UI.panel(ctx, 40, 40, SCREEN_W - 80, pick ? 184 : 170);
    const top = duel ? 'TWO PLAYERS' + (this.champ.score() ? '  ·  ' + this.champ.score() : '')
      : pick ? 'SINGLE RACE' : 'STAGE ' + (this.stage + 1) + ' OF ' + SEASONS.length;
    UI.text(ctx, top, SCREEN_W / 2, 52, 8, COL.dim);
    UI.text(ctx, S.name, SCREEN_W / 2, 66, 32, COL.title);
    if (pick) {
      UI.text(ctx, '◄', 64, 74, 16, COL.title, 'left');
      UI.text(ctx, '►', SCREEN_W - 64, 74, 16, COL.title, 'right');
    }
    UI.text(ctx, S.blurb, SCREEN_W / 2, 106, 8, COL.text);
    UI.text(ctx, 'SURFACE: ' + surf.name + (surf.wet ? '  ·  LOW GRIP' : ''), SCREEN_W / 2, 126, 8, surf.wet ? COL.hi : COL.text);
    const rules = duel ? (this.champ.field ? FIELD_SIZE + ' CARS' : 'HEAD TO HEAD') + '  ·  NO HIGH SCORES' : pick ? FIELD_SIZE + ' CARS  ·  ONE RACE' : FIELD_SIZE + ' CARS  ·  TOP ' + QUALIFY_POS + ' QUALIFY';
    UI.text(ctx, LAPS + ' LAPS  ·  ' + rules, SCREEN_W / 2, 142, 8, COL.text);
    this.humans.forEach((h, i) => {
      const accel = surf.wet ? h.def.stats.accelWet : h.def.stats.accelDry;
      const line = (this.humans.length > 1 ? 'P' + (h.slot + 1) + ' ' : '') + h.def.short + '  ACCEL ' + accel + '/5' + (h.points ? '  ' + h.points + ' PTS' : '');
      UI.text(ctx, line, SCREEN_W / 2, 162 + i * 12, 8, COL.p[h.slot]);
    });
    if (UI.blink(this.t > 0.6)) UI.text(ctx, UI.fire('TO START'), SCREEN_W / 2, 190, 8, COL.title);
    if (pick) UI.text(ctx, Input.phone ? 'TAP ◄ ► FOR ANOTHER TRACK' : 'LEFT/RIGHT: ANOTHER TRACK  ·  ESC: CARS', SCREEN_W / 2, 208, 8, COL.dim);
    if (pick) UI.back(ctx);
  }
}

// ---- the race ---------------------------------------------------------------------
const RETRY_DELAY = 1.5; // seconds of OUT OF TIME before the retry panel

// A touch control in a bottom corner: a white arrow on a faint black disc,
// a quarter of the screen high; a little stronger while held.
function touchArrow(ctx, x, y, dir, held) {
  const r = 37;
  ctx.save();
  ctx.fillStyle = held ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.15)';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = held ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  const pts = [[-19, 0], [-2, -16], [-2, -7], [17, -7], [17, 7], [-2, 7], [-2, 16]];
  pts.forEach(([px, py], i) => ctx[i ? 'lineTo' : 'moveTo'](x + px * -dir, y + py));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// The two-item panels over a race (pause, out of time): their tap targets on a phone.
function panelBox(i) {
  return [SCREEN_W / 2 - 80, 136 + i * 34, SCREEN_W / 2 + 80, 164 + i * 34];
}
function panelTap() {
  for (let i = 0; i < 2; i++) if (Input.tapIn(...panelBox(i))) return i;
  return -1;
}
function drawPanel(ctx, title, color, items, sel) {
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  if (Input.phone) {
    UI.panel(ctx, SCREEN_W / 2 - 100, 96, 200, 116);
    UI.text(ctx, title, SCREEN_W / 2, 108, 16, color);
    items.forEach((s, i) => {
      const [x0, y0, x1, y1] = panelBox(i);
      UI.button(ctx, x0, y0, x1 - x0, y1 - y0, s, null, i === sel);
    });
    return;
  }
  UI.panel(ctx, SCREEN_W / 2 - 100, 100, 200, 90);
  UI.text(ctx, title, SCREEN_W / 2, 112, 16, color);
  UI.menu(ctx, items, sel, SCREEN_W / 2, 144, 18);
}

class RaceScreen {
  constructor(champ, race, humans) {
    this.champ = champ;
    this.race = race;
    this.humans = humans;           // championship entries, in race.humans order
    this.solo = humans.length === 1;
    if (this.solo) {
      this.views = [FULL_VIEW()];
    } else {
      const h = (SCREEN_H - 4) / 2;
      this.views = [Render.makeView(0, 0, SCREEN_W, h, true), Render.makeView(0, h + 4, SCREEN_W, h, true)];
    }
    this.paused = false;
    this.pauseSel = 0;
    this.outT = 0;                  // time since every human ran out of time
    this.retrySel = 0;
    this.gaveUp = false;
    this.engines = [];
    this.ambience = null;
    this.rolling = false;           // a phone's car has been touched off after GO
    this.logged = false;            // the race log has heard how this race went
  }

  // Thumbs drive the one player's car.
  get thumbs() { return this.solo && Input.touchDrive && !Input.pads.length; }

  // Everyone in the race is out of time: offer the race again rather than end
  // the championship. (With a player still racing, it carries on as usual.)
  get retryOffered() {
    return !this.gaveUp && this.race.humans.every(h => h.out);
  }

  enter() {
    this.startSound();
    Music.play(this.race.season.id);
    Music.level(0.7);
    // Out of focus (another window, tab or app): the race pauses, as in Super
    // On-and-Off Road. Not over the out-of-time panel, which waits anyway.
    this.onBlur = () => { if (!this.paused && this.race.state !== 'over' && !this.retryOffered) this.pause(true); };
    addEventListener('blur', this.onBlur);
  }
  leave() {
    removeEventListener('blur', this.onBlur);
    this.stopSound();
    Music.pause(false);
    Music.level(1);
  }

  // quiet: paused by losing the focus, so no blip (it would sound on the way back).
  pause(quiet) {
    this.paused = true;
    this.pauseSel = 0;
    this.stopSound();
    Music.pause(true);
    if (!quiet) Sfx.blip();
  }

  // Left before the results (quit, or the tab closed): the race log hears how
  // far each human got, and one who had finished keeps the race and its times.
  abandon(beacon) {
    if (this.logged) return;
    this.logged = true;
    submitRecords(this.race, this.humans, null, { times: false, beacon });
  }
  pagehide() { this.abandon(true); }

  startSound() {
    const vol = this.solo ? 1 : 0.65;
    this.engines = this.race.humans.map(car => Sfx.engine(car.def, vol));
    this.ambience = Sfx.ambience(this.race.season.weather);
  }

  stopSound() {
    for (const e of this.engines) if (e) e.stop();
    this.engines = [];
    if (this.ambience) this.ambience.stop();
    this.ambience = null;
  }

  controls() {
    const ctl = this.humans.map(h => Input.drive(this.solo ? 0 : h.slot, this.solo));
    // On a phone the car revs on the grid while a thumb is down, waits at GO
    // for the first touch, and is flat out from then on.
    if (this.thumbs && !this.rolling) {
      const held = Input.touches.size > 0;
      if (this.race.state === 'running' && held) this.rolling = true;
      else ctl[0] = { ...ctl[0], throttle: held && this.race.state === 'countdown' ? 1 : 0 };
    }
    return ctl;
  }

  update(dt) {
    if (this.paused) return this.updatePause();
    if (this.retryOffered) return this.updateRetry(dt);
    if (Input.pause()) return this.pause();
    this.step(dt);
    if (this.race.state === 'over') {
      this.logged = true;          // the results screen sends it
      Game.go(new ResultsScreen(this.champ, this.race, this.humans));
    }
  }

  step(dt) {
    this.race.update(dt, this.controls());
    // Any of the race driven by touch marks its records.
    const me = this.race.humans[0];
    if (this.thumbs && Input.touches.size && this.race.state === 'running' && !me.finished && !me.out) me.touch = true;
    this.race.humans.forEach((car, i) => {
      const e = this.engines[i];
      if (e) e.update(car.rpm, car.out || car.finished ? 0.3 : car.throttle, car.skid, car.offroad && car.speed > 5 * KMH);
    });
  }

  // The field races on behind the RETRY RACE / GIVE UP panel.
  updateRetry(dt) {
    this.step(dt);
    this.outT += dt;
    if (this.outT < RETRY_DELAY) return;
    for (const car of this.race.humans) car.msg = null;
    const m = Input.menu(0, true), tap = panelTap();
    if (tap >= 0) { this.retrySel = tap; m.fire = true; }
    if (m.up || m.down) { this.retrySel = 1 - this.retrySel; Sfx.blip(); }
    if (!m.fire) return;
    Sfx.select();
    if (this.retrySel === 1) { this.gaveUp = true; return; }
    // A good lap before the clock ran out still counts for the records.
    this.logged = true;
    submitRecords(this.race, this.humans);
    Game.go(new StageScreen(this.champ, this.race.stage));
  }

  updatePause() {
    const m = Input.menu(0, true), tap = panelTap();
    if (tap >= 0) { this.pauseSel = tap; m.fire = true; }
    if (m.up || m.down) { this.pauseSel = 1 - this.pauseSel; Sfx.blip(); }
    if (Input.pause() || m.back || (m.fire && this.pauseSel === 0)) {
      this.paused = false;
      this.startSound();
      Music.pause(false);
      Sfx.blip();
    } else if (m.fire) {
      Sfx.select();
      this.abandon(false);
      Game.go(new TitleScreen());
    }
  }

  draw(ctx) {
    this.race.humans.forEach((car, i) => {
      const v = this.views[i];
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.beginPath();
      ctx.rect(0, 0, v.w, v.h);
      ctx.clip();
      Render.world(ctx, v, this.race, car, Game.time);
      Render.weather(ctx, v, this.race, car, this.paused ? 0 : 1 / 60);
      Render.hud(ctx, v, this.race, car, Game.time);
      ctx.restore();
    });
    if (!this.solo) {
      ctx.fillStyle = '#101010';
      ctx.fillRect(0, this.views[0].h, SCREEN_W, 4);
      ctx.fillStyle = '#505050';
      ctx.fillRect(0, this.views[0].h + 1, SCREEN_W, 1);
    }
    const panel = this.paused || (this.retryOffered && this.outT >= RETRY_DELAY);
    const me = this.race.humans[0];
    if (this.thumbs && !panel && !me.finished && !me.out) {
      const { left, right } = Input.thumbs();
      touchArrow(ctx, 44, SCREEN_H - 44, -1, left);
      touchArrow(ctx, SCREEN_W - 44, SCREEN_H - 44, 1, right);
      if (!this.rolling && !this.paused) {
        UI.panel(ctx, 110, 92, 260, 58);
        UI.text(ctx, 'TOUCH TO GO!', SCREEN_W / 2, 98, 16, COL.title);
        UI.text(ctx, 'HOLD LEFT/RIGHT TO STEER', SCREEN_W / 2, 120, 8, COL.text);
        UI.text(ctx, 'TAP THE TOP TO PAUSE', SCREEN_W / 2, 134, 8, COL.dim);
      }
    }
    if (this.paused) drawPanel(ctx, 'PAUSED', COL.title, ['RESUME', 'QUIT RACE'], this.pauseSel);
    else if (panel) drawPanel(ctx, 'OUT OF TIME', COL.bad, ['RETRY RACE', 'GIVE UP'], this.retrySel);
  }
}

// ---- results ----------------------------------------------------------------------
// What the race log keeps of a human's race (since 2.4.0): a race finished
// (its place among the 20, its time) or one left unfinished after GO (the
// seconds driven, the laps completed); null before GO.
function raceLog(race, car, h, place) {
  const season = race.season.id;
  if (race.duel) {
    // Two players: one part for the laps and the driving time (no records);
    // the place is between the two of them, with a full grid too.
    const time = car.finished ? car.finishTime : car.out ? car.outTime : race.time;
    if (!(time > 0)) return null;
    const laps = car.finished ? LAPS : Math.min(LAPS - 1, Math.floor(car.nextCp / 2));
    const pair = 1 + race.humans.filter(o => o !== car && o.finished && o.finishTime < car.finishTime).length;
    return { duel: { season, car: h.def.id, place: car.finished ? pair : null, time: +time.toFixed(2), laps, touch: !!car.touch } };
  }
  if (car.finished) return { race: { season, car: h.def.id, place, time: +car.finishTime.toFixed(2), touch: !!car.touch } };
  const time = car.out ? car.outTime : race.time;
  if (!(time > 0)) return null;
  return { unfinished: { season, car: h.def.id, time: +time.toFixed(2), laps: Math.min(LAPS - 1, Math.floor(car.nextCp / 2)) } };
}

// Send each human's best lap (and race time, if they finished) to the records,
// with how the race went for the race log. times: false (a race abandoned)
// sends the times of those who finished only.
function submitRecords(race, humans, done, { times = true, beacon = false } = {}) {
  const rows = race.results();
  humans.forEach((h, i) => {
    const car = race.humans[i], season = race.season.id, entries = [], touch = !!car.touch;
    if (touch) h.touch = true;   // any stage driven by touch marks the championship total
    if ((times || car.finished) && !race.duel) {
      if (isFinite(car.bestLap)) entries.push({ kind: 'lap', season, car: h.def.id, value: +car.bestLap.toFixed(2), touch });
      if (car.finished) entries.push({ kind: 'race', season, car: h.def.id, value: +car.finishTime.toFixed(2), touch });
    }
    const row = rows.find(r => r.car === car), part = raceLog(race, car, h, row && row.pos);
    // Where the times came from (the championship or a single race) goes along; a duel keeps none.
    const log = race.duel ? part : part || entries.length ? { ...part, mode: race.mode } : null;
    Records.submit(h, entries, done && (res => done(h, res)), log, beacon);
  });
}

class ResultsScreen {
  constructor(champ, race, humans) {
    this.champ = champ;
    this.race = race;
    this.rows = race.results();
    this.humans = humans;
    champ.record(this.rows, humans);
    this.t = 0;
    this.records = {};
    submitRecords(race, humans, (h, res) => { this.records[h.slot] = res; });
    Music.stop();
    // A single race cheers a top-10 finish, as the championship cheers qualifying.
    const good = champ.single ? humans.some(h => h.lastPos && h.lastPos <= QUALIFY_POS) : humans.some(h => h.alive);
    Sfx.fanfare(good);
  }

  update(dt) {
    this.t += dt;
    if (this.t > 0.8 && Input.anyFire()) {
      Sfx.select();
      // A single race and two players go back to the start for a rematch (or another season).
      Game.go(this.champ.pick ? new StageScreen(this.champ, this.race.stage) : new StandingsScreen(this.champ, this.race.stage));
    }
  }

  draw(ctx) {
    drawBackdrop(ctx, this.race.season);
    UI.text(ctx, this.race.season.name + ' · RESULT', SCREEN_W / 2, 6, 16, COL.title);
    const top = 30, rowH = 11;
    UI.text(ctx, 'POS', 22, top, 8, COL.dim, 'left');
    UI.text(ctx, 'DRIVER', 62, top, 8, COL.dim, 'left');
    UI.text(ctx, 'CAR', 222, top, 8, COL.dim, 'left');
    const duel = !!this.champ.duel, pts = !this.champ.pick;
    UI.text(ctx, 'TIME', 392, top, 8, COL.dim, 'right');
    if (pts) UI.text(ctx, 'PTS', 458, top, 8, COL.dim, 'right');
    const shown = Math.min(this.rows.length, Math.floor(this.t * 30) + 1);
    for (let i = 0; i < shown; i++) {
      const r = this.rows[i], y = top + 12 + i * rowH;
      const h = r.human >= 0 ? this.humans[r.human] : null;
      const c = h ? COL.p[h.slot] : i < QUALIFY_POS ? COL.text : COL.dim;
      if (h) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(16, y - 2, SCREEN_W - 32, rowH); }
      UI.text(ctx, String(r.pos), 42, y, 8, c, 'right');
      UI.text(ctx, h ? h.name : r.name, 62, y, 8, c, 'left');
      UI.text(ctx, r.def.short, 222, y, 8, c, 'left');
      UI.text(ctx, r.dnf ? 'OUT' : U.formatTime(r.time), 392, y, 8, r.dnf ? COL.bad : c, 'right');
      if (pts) UI.text(ctx, r.points ? String(r.points) : '-', 458, y, 8, c, 'right');
      if (pts && i === QUALIFY_POS - 1) { ctx.fillStyle = COL.title; ctx.fillRect(16, y + rowH - 2, SCREEN_W - 32, 1); }
    }
    if (shown < this.rows.length) return;
    const y = SCREEN_H - 24;
    if (duel) {
      // The better placed of the two; with a full grid, where both finished.
      const mine = this.rows.filter(r => r.human >= 0), first = mine.find(r => !r.dnf);
      const h = first ? this.humans[first.human] : null;
      const won = h && (first.pos === 1 || !this.champ.field) ? ' WINS!' : ' BEATS P' + (2 - (h && h.slot));
      const text = h ? 'P' + (h.slot + 1) + ' ' + h.name + won : 'NOBODY FINISHED', c = h ? COL.p[h.slot] : COL.bad;
      if (!this.champ.field) {
        UI.text(ctx, text, SCREEN_W / 2, y - 24, 16, c);
        UI.text(ctx, this.champ.score(), SCREEN_W / 2, y + 2, 8, COL.text);
        return;
      }
      // A full grid fills the screen: two small lines under it.
      const places = mine.map(r => 'P' + (this.humans[r.human].slot + 1) + ' ' + (r.dnf ? 'OUT' : U.ordinal(r.pos))).join(' · ');
      UI.text(ctx, text, SCREEN_W / 2, y - 8, 8, c);
      UI.text(ctx, places + '    ' + this.champ.score(), SCREEN_W / 2, y + 4, 8, COL.text);
      return;
    }
    const lines = this.humans.map(h => {
      const car = this.race.humans[this.humans.indexOf(h)];
      const tag = this.humans.length > 1 ? 'P' + (h.slot + 1) + ' ' : '';
      // Alternate with the player's new top-10 places, if any.
      const ranked = (this.records[h.slot] || []).filter(r => r.rank && r.improved);
      if (ranked.length && Math.floor(this.t / 2) % 2) {
        const what = ranked.map(r => (r.kind === 'lap' ? 'LAP ' : 'RACE ') + U.ordinal(r.rank)).join(' · ');
        return { text: tag + 'NEW RECORD! ' + what, c: COL.title };
      }
      const best = isFinite(car.bestLap) ? '  BEST LAP ' + U.formatTime(car.bestLap) : '';
      if (this.champ.single) {
        const top = h.lastPos && h.lastPos <= QUALIFY_POS;
        return { text: tag + (h.lastPos ? 'FINISHED ' + U.ordinal(h.lastPos) : 'DID NOT FINISH') + best, c: top ? COL.good : h.lastPos ? COL.text : COL.bad };
      }
      return { text: tag + (h.alive ? 'QUALIFIED' : 'NOT QUALIFIED') + best, c: h.alive ? COL.good : COL.bad };
    });
    lines.forEach((l, i) => UI.text(ctx, l.text, SCREEN_W / 2, y - (lines.length - 1 - i) * 10, 8, l.c));
  }
}

function drawBackdrop(ctx, season) {
  const C = season.colors, g = ctx.createLinearGradient(0, 0, 0, SCREEN_H);
  g.addColorStop(0, U.shade(C.skyTop, 0.35));
  g.addColorStop(1, U.shade(C.grass[1], 0.3));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
}

// ---- standings ----------------------------------------------------------------------
class StandingsScreen {
  constructor(champ, stage) {
    this.champ = champ;
    this.stage = stage;
    this.rows = champ.standings();
    this.t = 0;
    this.last = stage === SEASONS.length - 1;
    this.over = champ.alive().length === 0;
  }

  enter() { Music.play('title'); }

  update(dt) {
    this.t += dt;
    if (this.t > 0.8 && Input.anyFire()) {
      Sfx.select();
      if (this.over) Game.go(new EndScreen(this.champ, false));
      else if (this.last) Game.go(new EndScreen(this.champ, true));
      else Game.go(new StageScreen(this.champ, this.stage + 1));
    }
  }

  draw(ctx) {
    drawBackdrop(ctx, SEASONS[this.stage]);
    UI.text(ctx, 'CHAMPIONSHIP · AFTER ' + (this.stage + 1) + ' OF ' + SEASONS.length, SCREEN_W / 2, 6, 8, COL.dim);
    UI.text(ctx, 'STANDINGS', SCREEN_W / 2, 18, 16, COL.title);
    const per = 11, top = 42, rowH = 11;
    this.rows.forEach((r, i) => {
      const col = Math.floor(i / per), y = top + (i % per) * rowH;
      const x = col ? 248 : 16;
      const c = r.human ? COL.p[r.human.slot] : COL.text;
      if (r.human) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y - 2, 216, rowH); }
      UI.text(ctx, String(r.pos), x + 22, y, 8, c, 'right');
      UI.text(ctx, r.name, x + 30, y, 8, c, 'left');
      UI.text(ctx, String(r.pts), x + 212, y, 8, c, 'right');
    });
    const msg = this.over ? 'NO DRIVER QUALIFIED' : this.last ? 'FINAL STANDINGS' : 'NEXT: ' + SEASONS[this.stage + 1].name;
    UI.text(ctx, msg, SCREEN_W / 2, SCREEN_H - 40, 8, this.over ? COL.bad : COL.title);
    if (UI.blink(this.t > 0.8)) UI.text(ctx, UI.fire(), SCREEN_W / 2, SCREEN_H - 20, 8, COL.text);
  }
}

// ---- end of the championship ----------------------------------------------------------
class EndScreen {
  constructor(champ, completed) {
    this.champ = champ;
    this.completed = completed;
    this.rows = champ.standings();
    this.t = 0;
    const champRow = this.rows[0];
    this.won = completed && !!champRow.human;
    this.view = FULL_VIEW();
    const season = SEASONS[completed ? SEASONS.length - 1 : champ.history.length - 1];
    this.demo = new Race({ season, roster: champ.roster, attract: true });
    this.follow = this.demo.cars[0];
    this.records = {};
    for (const h of champ.humans) {
      const row = this.rows.find(r => r.human === h), touch = !!h.touch;
      Records.submit(h, [{ kind: 'champ', season: '', car: h.def.id, value: h.points, touch }], res => { this.records[h.slot] = res[0]; },
        { championship: { car: h.def.id, place: row.pos, points: h.points, completed, touch }, mode: 'season' });
    }
    // A win opens the next car (since 2.5.0).
    this.newCar = this.won ? Unlocks.win(champRow.human.id) : null;
  }

  enter() { Sfx.fanfare(this.won); Music.play('title'); }

  update(dt) {
    this.t += dt;
    this.demo.update(dt, []);
    if (this.t > 1.5 && Input.anyFire()) {
      Sfx.select();
      Game.go(new TitleScreen());
    }
  }

  draw(ctx) {
    Render.world(ctx, this.view, this.demo, this.follow, Game.time);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    UI.panel(ctx, 0, 36, SCREEN_W, 210);
    const cx = SCREEN_W / 2;
    if (!this.completed) {
      UI.text(ctx, 'GAME OVER', cx, 70, 32, COL.bad);
      UI.text(ctx, 'NOBODY FINISHED IN THE TOP ' + QUALIFY_POS, cx, 120, 8, COL.text);
      UI.text(ctx, 'STAGES COMPLETED: ' + (this.champ.history.length - 1) + ' OF ' + SEASONS.length, cx, 136, 8, COL.dim);
    } else if (this.won) {
      UI.text(ctx, 'CHAMPION!', cx, 50, 32, COL.title);
      const h = this.rows[0].human;
      UI.text(ctx, h.name + ' · ' + h.def.maker + ' ' + h.def.model, cx, 96, 8, COL.p[h.slot]);
      UI.carImage(ctx, h.def, h.paint, cx, 196, 1.5, Math.sin(Game.time * 2) > 0 ? 1 : -1);
      if (this.newCar && UI.blink(true)) UI.text(ctx, 'NEW CAR: ' + this.newCar.maker + ' ' + this.newCar.model, cx, 110, 8, COL.good);
    } else {
      UI.text(ctx, 'SEASON OVER', cx, 50, 32, COL.title);
      UI.text(ctx, 'CHAMPION: ' + this.rows[0].name + ' · ' + this.rows[0].def.short, cx, 96, 8, COL.text);
    }
    this.champ.humans.forEach((h, i) => {
      const row = this.rows.find(r => r.human === h);
      const rec = this.records[h.slot];
      const line = h.name + ': ' + U.ordinal(row.pos) + ' WITH ' + row.pts + ' PTS' + (rec && rec.rank ? ' · ALL-TIME ' + U.ordinal(rec.rank) : '');
      UI.text(ctx, line, cx, 214 + i * 12, 8, COL.p[h.slot]);
    });
    if (UI.blink(this.t > 1.5)) UI.text(ctx, UI.fire(), cx, SCREEN_H - 24, 8, COL.text);
  }
}

// ---- online records -----------------------------------------------------------------
// A little phone after the name: the time was driven on a touch screen.
function phoneMark(ctx, x, y, col) {
  ctx.fillStyle = col;
  ctx.fillRect(x, y - 1, 5, 9);
  ctx.fillStyle = '#0c0e1a';
  ctx.fillRect(x + 1, y, 3, 6);
}

// One page per track (fastest laps and race times) and one for championship
// totals; left/right turns the page.
class RecordsScreen {
  constructor() {
    this.page = 0;
    this.pages = ALL_TRACKS.length + 1;
    if (Records.state !== 'ready') Records.load();
  }

  enter() { Music.play('title'); }

  update() {
    const m = Input.menu(0, true);
    // A phone: a tap on the left or right third turns the page, ◄ BACK goes back.
    if (Input.tapIn(0, PAUSE_BAR, SCREEN_W / 3, SCREEN_H)) m.left = true;
    if (Input.tapIn(SCREEN_W * 2 / 3, PAUSE_BAR, SCREEN_W, SCREEN_H)) m.right = true;
    m.back = m.back || Input.tapBack();
    if (m.left) { this.page = U.mod(this.page - 1, this.pages); Sfx.blip(); }
    if (m.right) { this.page = U.mod(this.page + 1, this.pages); Sfx.blip(); }
    if (m.fire || m.back) { Sfx.select(); Game.go(new TitleScreen()); }
  }

  draw(ctx) {
    const season = ALL_TRACKS[Math.min(this.page, ALL_TRACKS.length - 1)];
    drawBackdrop(ctx, season);
    const champ = this.page === ALL_TRACKS.length;
    UI.text(ctx, 'HIGH SCORES · ' + (champ ? 'CHAMPIONSHIP' : season.name), SCREEN_W / 2, 6, 16, COL.title);
    UI.back(ctx);
    const page = 'PAGE ' + (this.page + 1) + ' OF ' + this.pages;
    UI.text(ctx, Input.phone ? '◄ TAP A SIDE: ' + page + ' ►' : '◄ ► ' + page + '  ·  FIRE: BACK', SCREEN_W / 2, SCREEN_H - 14, 8, COL.dim);
    if (Records.state !== 'ready') {
      const msg = Records.state === 'failed' ? 'HIGH SCORES ARE ONLY AVAILABLE ONLINE' : 'LOADING...';
      UI.text(ctx, msg, SCREEN_W / 2, 140, 8, COL.text);
      return;
    }
    const D = Records.data;
    const shown = champ ? [D.champs] : [D.laps[season.id], D.races[season.id]];
    if (shown.some(rows => rows && rows.some(r => r.touch))) {
      phoneMark(ctx, SCREEN_W - 52, 10, COL.dim);
      UI.text(ctx, 'PHONE', SCREEN_W - 6, 10, 8, COL.dim, 'right');
    }
    if (champ) {
      this.table(ctx, 'BEST CHAMPIONSHIP TOTALS', D.champs, 34, 14, r => r.value + ' PTS');
    } else {
      this.table(ctx, 'FASTEST LAPS', D.laps[season.id], 30, 11, r => U.formatTime(r.value));
      this.table(ctx, 'BEST RACE TIMES', D.races[season.id], 156, 11, r => U.formatTime(r.value));
    }
  }

  table(ctx, title, rows, y, rowH, fmt) {
    UI.text(ctx, title, SCREEN_W / 2, y, 8, COL.hi);
    if (!rows || !rows.length) {
      UI.text(ctx, 'NO SCORES YET', SCREEN_W / 2, y + 16, 8, COL.dim);
      return;
    }
    rows.forEach((r, i) => {
      const yy = y + 13 + i * rowH, slot = r.mine ? r.mine - 1 : -1;
      const c = slot >= 0 ? COL.p[slot] : COL.text;
      if (slot >= 0) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(16, yy - 2, SCREEN_W - 32, rowH); }
      UI.text(ctx, String(i + 1), 34, yy, 8, c, 'right');
      UI.text(ctx, r.name, 44, yy, 8, c, 'left');
      if (r.touch) phoneMark(ctx, 44 + r.name.length * 8 + 2, yy, c);
      UI.text(ctx, (CAR_BY_ID[r.car] || {}).short || r.car, 150, yy, 8, c, 'left');
      UI.text(ctx, fmt(r), 342, yy, 8, c, 'right');
      UI.text(ctx, r.date, 460, yy, 8, COL.dim, 'right');
    });
  }
}
