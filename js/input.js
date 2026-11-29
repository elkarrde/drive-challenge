'use strict';

// ---------------------------------------------------------------------------
// Keyboard + gamepad. In a one-player game both keyboard layouts and any
// gamepad drive player 1; in two-player mode each player has their own.
// Codes are physical key positions (KeyboardEvent.code), so the layout works
// the same on non-US keyboards. On a touch screen, taps and swipes work the
// menus and held thumbs drive: a phone without a gamepad (Input.phone) gets
// the phone menus and one player only.
// ---------------------------------------------------------------------------
const KEYMAP = [
  {
    left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
    gearUp: ['ShiftRight', 'Slash'], gearDown: ['Period'], fire: ['Enter', 'NumpadEnter'],
  },
  {
    left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
    gearUp: ['KeyE'], gearDown: ['KeyQ'], fire: ['Space'],
  },
];
const TOUCH_STEER = 0.765;   // a thumb turns this much of a key's full lock
const PAUSE_BAR = 24;        // canvas rows at the top: a tap there pauses, a touch there doesn't steer
const TAP_TIME = 400;        // ms: a touch held longer than this is a thumb, not a tap
const BACK_BOX = [0, 0, 72, 24];   // a tap in the top-left corner goes back
const GAME_KEYS = new Set([...KEYMAP.flatMap(m => Object.values(m).flat()), 'Escape', 'KeyP', 'KeyM', 'KeyN', 'Backspace']);

const Input = {
  held: new Set(),
  hits: new Set(),
  pads: [],
  padPrev: [[], [], [], []],
  padHits: [new Set(), new Set(), new Set(), new Set()],
  typed: [],        // printable characters typed this frame
  typing: false,    // a text field has focus: global hotkeys stand down
  onFirstInput: null,   // browsers only start audio after a key press or touch
  taps: [],         // canvas points tapped this frame
  swipes: new Set(), // 'left', 'right', 'up', 'down' swiped this frame
  touchDevice: false,
  forcePhone: false, // ?phone, for testing on a desktop
  touches: new Map(), // pointer id -> canvas x of each thumb held down to drive
  touchDrive: false, // the last driving input was a touch, not a key
  onTap: null,      // called at once with each tap (a soft keyboard only opens in the gesture)

  get phone() { return (this.touchDevice || this.forcePhone) && !this.pads.length; },

  init() {
    addEventListener('keydown', e => {
      // A text field (the name on a phone) gets its keys.
      if (GAME_KEYS.has(e.code) && e.target.tagName !== 'INPUT') e.preventDefault();
      if (!e.repeat) this.hits.add(e.code);
      if (KEYMAP.some(m => [m.left, m.right, m.up, m.down].some(k => k.includes(e.code)))) this.touchDrive = false;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) this.typed.push(e.key);
      this.held.add(e.code);
      if (this.onFirstInput) this.onFirstInput();
    });
    addEventListener('keyup', e => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
    addEventListener('mousedown', () => this.onFirstInput && this.onFirstInput());
  },

  // A short touch is a tap at a point on the canvas; a drag a swipe; a touch
  // held still for longer is a thumb let go, neither.
  // Every touch below the top bar is also a thumb on the wheel while it is
  // held (the top bar is for pausing).
  initTouch(canvas) {
    this.touchDevice = matchMedia('(pointer: coarse) and (hover: none)').matches;
    const starts = new Map();   // pointer id -> where it went down
    const at = e => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * SCREEN_W / r.width, y: (e.clientY - r.top) * SCREEN_H / r.height };
    };
    canvas.addEventListener('pointerdown', e => {
      // No mouse events after it: their mousedown would take the focus off the
      // name field a tap has just opened.
      e.preventDefault();
      const p = at(e);
      starts.set(e.pointerId, { ...p, t: e.timeStamp });
      // A mouse click on a desktop isn't a thumb (unless testing with ?phone).
      if (e.pointerType !== 'mouse' || this.forcePhone) {
        if (p.y >= PAUSE_BAR) this.touches.set(e.pointerId, p.x);
        this.touchDrive = true;
      }
      if (this.onFirstInput) this.onFirstInput();
    });
    addEventListener('pointermove', e => {
      if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, at(e).x);
    });
    addEventListener('pointerup', e => {
      const start = starts.get(e.pointerId);
      starts.delete(e.pointerId);
      this.touches.delete(e.pointerId);
      if (!start) return;
      const p = at(e), dx = p.x - start.x, dy = p.y - start.y;
      // iOS lets audio start on the end of a touch.
      if (this.onFirstInput) this.onFirstInput();
      if (Math.hypot(dx, dy) < 16) {
        if (e.timeStamp - start.t > TAP_TIME) return;   // a thumb let go
        this.taps.push(p);
        if (this.onTap) this.onTap(p);
      } else {
        this.swipes.add(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      }
    });
    addEventListener('pointercancel', e => { starts.delete(e.pointerId); this.touches.delete(e.pointerId); });
    addEventListener('blur', () => this.touches.clear());
  },

  // Was anything tapped inside this canvas rectangle this frame?
  tapIn(x0, y0, x1, y1) {
    return this.taps.some(t => t.x >= x0 && t.x < x1 && t.y >= y0 && t.y < y1);
  },
  tapped() { return this.taps.length > 0; },
  tapBack() { return this.tapIn(...BACK_BOX); },

  // Call once per frame before reading input.
  poll() {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    this.pads = pads;
    pads.slice(0, 4).forEach((pad, i) => {
      const now = pad.buttons.map(b => b.pressed);
      // D-pad and stick as "buttons" 100..103 for menu navigation.
      now[100] = pad.axes[0] < -0.6; now[101] = pad.axes[0] > 0.6;
      now[102] = pad.axes[1] < -0.6; now[103] = pad.axes[1] > 0.6;
      const prev = this.padPrev[i];
      for (const b of [0, 1, 4, 5, 9, 12, 13, 14, 15, 100, 101, 102, 103]) {
        if (now[b] && !prev[b]) {
          this.padHits[i].add(b);
          if (this.onFirstInput) this.onFirstInput();
        }
      }
      this.padPrev[i] = now;
    });
  },

  // Call once per frame after the frame's logic has run.
  endFrame() {
    this.hits.clear();
    this.typed.length = 0;
    this.taps.length = 0;
    this.swipes.clear();
    for (const s of this.padHits) s.clear();
  },

  isHeld(codes) { return codes.some(c => this.held.has(c)); },
  isHit(codes) { return codes.some(c => this.hits.has(c)); },
  key(code) { return this.hits.has(code); },

  maps(player, solo) { return solo ? KEYMAP : [KEYMAP[player]]; },
  padsFor(player, solo) {
    if (solo) return this.pads.map((p, i) => i);
    return this.pads[player] ? [player] : [];
  },

  // Driving controls for one player.
  drive(player, solo) {
    if (solo && this.touchDrive && !this.pads.length) return this.touchControls();
    let steer = 0, throttle = 0, brake = 0, gearUp = false, gearDown = false;
    for (const m of this.maps(player, solo)) {
      if (this.isHeld(m.left)) steer -= 1;
      if (this.isHeld(m.right)) steer += 1;
      if (this.isHeld(m.up)) throttle = 1;
      if (this.isHeld(m.down)) brake = 1;
      gearUp = gearUp || this.isHit(m.gearUp);
      gearDown = gearDown || this.isHit(m.gearDown);
    }
    for (const i of this.padsFor(player, solo)) {
      const pad = this.pads[i];
      const b = n => (pad.buttons[n] ? pad.buttons[n].value : 0);
      const ax = Math.abs(pad.axes[0]) > 0.15 ? pad.axes[0] : 0;
      steer += ax + (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
      throttle = Math.max(throttle, b(0), b(7));
      brake = Math.max(brake, b(2), b(6));
      gearUp = gearUp || this.padHits[i].has(5);
      gearDown = gearDown || this.padHits[i].has(4);
    }
    return { steer: U.clamp(steer, -1, 1), throttle: U.clamp(throttle, 0, 1), brake: U.clamp(brake, 0, 1), gearUp, gearDown };
  },

  // Thumbs: the car is always flat out (the race screen holds it until the
  // first touch) on automatic gears; a thumb on the left or right half
  // steers, gentler than a key, and both or none go straight on. No brakes:
  // every bend can be taken flat out.
  touchControls() {
    const { left, right } = this.thumbs();
    return { steer: ((right ? 1 : 0) - (left ? 1 : 0)) * TOUCH_STEER, throttle: 1, brake: 0, gearUp: false, gearDown: false };
  },

  // Which halves of the screen have a thumb on them.
  thumbs() {
    let left = false, right = false;
    for (const x of this.touches.values()) {
      if (x < SCREEN_W / 2) left = true;
      else right = true;
    }
    return { left, right };
  },

  // Edge-triggered menu actions for one player (swipes count for player 1).
  menu(player, solo) {
    const out = { left: false, right: false, up: false, down: false, fire: false, back: false };
    for (const m of this.maps(player, solo)) {
      out.left = out.left || this.isHit(m.left);
      out.right = out.right || this.isHit(m.right);
      out.up = out.up || this.isHit(m.up);
      out.down = out.down || this.isHit(m.down);
      out.fire = out.fire || this.isHit(m.fire);
    }
    if (solo) out.fire = out.fire || this.key('Space') || this.key('Enter');
    out.back = this.key('Escape') || this.key('Backspace');
    if (solo || player === 0) for (const d of this.swipes) out[d] = true;
    const pad = this.padMenu(player, solo);
    for (const k in out) out[k] = out[k] || pad[k];
    return out;
  },

  // The gamepad half of menu().
  padMenu(player, solo) {
    const out = { left: false, right: false, up: false, down: false, fire: false, back: false };
    for (const i of this.padsFor(player, solo)) {
      const h = this.padHits[i];
      out.left = out.left || h.has(14) || h.has(100);
      out.right = out.right || h.has(15) || h.has(101);
      out.up = out.up || h.has(12) || h.has(102);
      out.down = out.down || h.has(13) || h.has(103);
      out.fire = out.fire || h.has(0) || h.has(9);
      out.back = out.back || h.has(1);
    }
    return out;
  },

  // Fire, or a tap anywhere.
  anyFire() {
    return this.menu(0, true).fire || this.tapped();
  },
  // A tap on the top bar pauses (and resumes) a race.
  pause() {
    return this.key('Escape') || this.key('KeyP') || this.padHits.some(h => h.has(9)) || this.tapIn(0, 0, SCREEN_W, PAUSE_BAR);
  },
};
