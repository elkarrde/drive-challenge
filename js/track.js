'use strict';

// ---------------------------------------------------------------------------
// Course builder. A course is a closed loop of segments, each with a curve
// value (−6..6, positive bends right) and a start/end height. The layout is
// generated from the season's seed, so a season always has the same course.
// ---------------------------------------------------------------------------
const START_SEG = 80;   // index of the start/finish line
const GRID_FRONT = 76;  // segment of the front row of the grid
const GRID_GAP = 7;     // segments between grid rows

// Steel barriers along the road (seg.railL, seg.railR; since 2.11.0): how far
// out they stand (road half-widths), their height (world units), the speed
// scraping along one costs (fraction per second), and how fast one pushes a
// car back that got round its end (half-widths per second).
const RAIL = { X: 1.55, H: 430, SCRAPE: 0.9, PUSH: 4 };

// Letters for the words chalked on the road, five rows from the top, each row
// two segments long.
const CHALK_FONT = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'],
  G: ['###', '#..', '#.#', '#.#', '###'], I: ['#', '#', '#', '#', '#'], L: ['#..', '#..', '#..', '#..', '###'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'], O: ['###', '#.#', '#.#', '#.#', '###'], P: ['###', '#.#', '###', '#..', '#..'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'], S: ['###', '#..', '###', '..#', '###'], T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'], V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#', '##', '.#', '.#', '.#'], 2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'], 6: ['###', '#..', '###', '#.#', '###'], ' ': ['.', '.', '.', '.', '.'],
};

class Track {
  constructor(season) {
    this.season = season;
    this.segments = [];
    this.rng = U.rng(season.seed);
    this.build();
    this.length = this.segments.length * SEG_LEN;
    this.startZ = START_SEG * SEG_LEN;
    this.checkpointSeg = (START_SEG + Math.floor(this.segments.length / 2)) % this.segments.length;
    if (season.layout) this.decorateCircuit();
    else this.decorate();
    if (season.mist) this.mistBanks();
  }

  segAt(z) {
    const n = this.segments.length;
    return this.segments[Math.floor(U.mod(z, this.length) / SEG_LEN) % n];
  }

  heightAt(z) {
    const seg = this.segAt(z);
    const pct = U.mod(z, SEG_LEN) / SEG_LEN;
    return U.lerp(seg.y1, seg.y2, pct);
  }

  // Grid slot 0 is pole position; slot FIELD_SIZE-1 is the back of the grid.
  gridSlot(slot) {
    const row = Math.floor(slot / 2);
    return {
      dist: (GRID_FRONT - row * GRID_GAP) * SEG_LEN,
      x: slot % 2 === 0 ? -0.45 : 0.45,
    };
  }

  // ---- layout -------------------------------------------------------------
  lastY() {
    const s = this.segments;
    return s.length ? s[s.length - 1].y2 : 0;
  }

  addSegment(curve, y) {
    const n = this.segments.length;
    this.segments.push({
      index: n,
      y1: this.lastY(),
      y2: y,
      curve,
      light: Math.floor(n / RUMBLE_LEN) % 2 === 0,
      sprites: [],
      cars: [],
    });
  }

  addRoad(enter, hold, leave, curve, height) {
    enter = Math.round(enter); hold = Math.round(hold); leave = Math.round(leave);
    const startY = this.lastY();
    const endY = startY + height * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      this.addSegment(U.easeIn(0, curve, n / enter), U.easeInOut(startY, endY, (n + 1) / total));
    }
    for (let n = 0; n < hold; n++) {
      this.addSegment(curve, U.easeInOut(startY, endY, (enter + n + 1) / total));
    }
    for (let n = 0; n < leave; n++) {
      this.addSegment(U.easeInOut(curve, 0, n / leave), U.easeInOut(startY, endY, (enter + hold + n + 1) / total));
    }
  }

  // Height change for a piece of `len` segments, kept within a sane band.
  hillFor(len) {
    const S = this.season, r = this.rng;
    if (!r.chance(S.hilly)) return 0;
    const cur = this.lastY() / SEG_LEN;
    let h = r.range(-1, 1) * Math.min(45, len * 0.32);
    if (Math.abs(cur + h) > 70) h = -h;
    return h;
  }

  build() {
    const S = this.season, r = this.rng;
    const target = S.lapSegments;

    this.addRoad(0, START_SEG + 40, 0, 0, 0); // flat start straight with the grid

    if (S.layout) {
      for (const [enter, hold, leave, curve, height, zone] of S.layout) {
        const from = this.segments.length;
        this.addRoad(enter, hold, leave, curve, height);
        for (let i = from; i < this.segments.length; i++) this.segments[i].zone = zone;
      }
    }

    let last = 'straight';
    while (!S.layout && this.segments.length < target - 220) {
      const piece = r.weighted([
        ['straight', S.straights * (last === 'straight' ? 0.4 : 1)],
        ['curve', S.curvy],
        ['scurve', S.curvy * 0.5],
        ['hills', S.hilly * 0.35],
      ]);
      last = piece;
      const dir = r.chance(0.5) ? 1 : -1;
      const strength = () => r.weighted([[2, 1], [3, 1.2], [4, 0.6 + S.curvy], [5, S.curvy], [6, S.curvy * 0.8]]);
      if (piece === 'straight') {
        const len = r.int(30, 70 + S.straights * 140);
        this.addRoad(len * 0.25, len * 0.5, len * 0.25, 0, this.hillFor(len));
      } else if (piece === 'curve') {
        const e = r.int(12, 28), h = r.int(15, 60), l = r.int(12, 28);
        this.addRoad(e, h, l, dir * strength(), this.hillFor(e + h + l));
      } else if (piece === 'scurve') {
        const s1 = strength(), s2 = strength();
        const e = r.int(10, 20), h = r.int(12, 35), l = r.int(10, 20);
        this.addRoad(e, h, l, dir * s1, this.hillFor(e + h + l) / 2);
        this.addRoad(e, h, l, -dir * s2, this.hillFor(e + h + l) / 2);
      } else {
        const bumps = r.int(2, 4);
        for (let i = 0; i < bumps; i++) {
          const up = r.range(4, 12);
          this.addRoad(10, 6, 10, 0, up);
          this.addRoad(10, 6, 10, 0, -up);
        }
      }
    }

    // Bring the road back down to the start height and run into the grid.
    const back = -this.lastY() / SEG_LEN;
    const len = Math.max(90, Math.abs(back) * 3.2);
    this.addRoad(len * 0.3, len * 0.4, len * 0.3, 0, back);
    this.addRoad(0, 40, 0, 0, 0);
  }

  // ---- scenery ------------------------------------------------------------
  addSprite(segIndex, key, offset) {
    const def = SPRITE_DEFS[key];
    const seg = this.segments[U.mod(segIndex, this.segments.length)];
    seg.sprites.push({ key, offset, def });
  }

  // Place a roadside sprite so its near edge clears the verge, or the barrier.
  roadside(segIndex, key, side, extra) {
    const def = SPRITE_DEFS[key], seg = this.segments[U.mod(segIndex, this.segments.length)];
    const half = def.w / ROAD_W / 2;
    const edge = (side < 0 ? seg.railL : seg.railR) ? RAIL.X + 0.1 : 1.2;
    this.addSprite(segIndex, key, side * (edge + half + extra));
  }

  // Fog banks: seg.mist runs 0 (clear) to 1 (thick), from whole-lap sines so
  // the banks join up across the start line. Own RNG, so the layout and
  // scenery stay as they were.
  mistBanks() {
    const segs = this.segments, n = segs.length, r = U.rng(this.season.seed * 13 + 5);
    const waves = [[5, 1], [8, 0.7], [13, 0.45], [21, 0.25]].map(([k, a]) => ({ k, a, ph: r() * Math.PI * 2 }));
    const total = waves.reduce((s, w) => s + w.a, 0);
    for (let i = 0; i < n; i++) {
      const v = waves.reduce((s, w) => s + w.a * Math.sin((w.k * 2 * Math.PI * i) / n + w.ph), 0) / total;
      segs[i].mist = U.clamp((v + 0.1) * 2.2, 0, 1);
    }
  }

  decorate() {
    const S = this.season, r = U.rng(S.seed * 7 + 3);
    const segs = this.segments, n = segs.length;
    const nearBanner = i => {
      const d1 = Math.abs(i - START_SEG), d2 = Math.abs(i - this.checkpointSeg);
      return Math.min(d1, n - d1, d2, n - d2) < 4;
    };

    // Overhead banners.
    this.addSprite(START_SEG, 'banner_start', 0);
    this.addSprite(this.checkpointSeg, 'banner_checkpoint', 0);

    // Spectators around the start/finish line.
    for (let i = START_SEG - 16; i <= START_SEG + 20; i += 4) {
      if (Math.abs(i - START_SEG) < 3) continue;
      this.roadside(i, 'crowd', -1, 0.3 + r() * 0.3);
      this.roadside(i + 2, 'crowd', 1, 0.3 + r() * 0.3);
    }

    // Marker posts.
    for (let i = 0; i < n; i += 10) {
      if (nearBanner(i)) continue;
      this.addSprite(i, 'post', -1.2);
      this.addSprite(i, 'post', 1.2);
    }

    // Chevron boards on the outside of every proper bend.
    for (let i = 0; i < n; i++) {
      const c = segs[i].curve;
      if (Math.abs(c) >= 3 && i % 6 === 0 && !nearBanner(i)) {
        const side = c > 0 ? -1 : 1; // outside of the bend
        this.addSprite(i, c > 0 ? 'chevron_r' : 'chevron_l', side * 1.4);
      }
    }

    // Scenery zones: dense woods, scattered trees, open fields and billboards.
    let i = START_SEG + 24;
    while (i < n + START_SEG - 20) {
      const zone = r.weighted([['dense', 3], ['scattered', 4], ['open', 2], ['billboards', 1]]);
      const len = r.int(60, 180);
      for (let k = 0; k < len && i < n + START_SEG - 20; k++, i++) {
        const idx = i % n;
        if (nearBanner(idx)) continue;
        const seg = segs[idx];
        for (const side of [-1, 1]) {
          if (zone === 'dense' && k % 3 === 0) {
            this.roadside(idx, r.weighted(S.scenery), side, r() * 0.5);
            if (r.chance(0.6)) this.roadside(idx + 1, r.weighted(S.scenery), side, 1.2 + r() * 2.5);
          } else if (zone === 'scattered' && r.chance(0.09)) {
            this.roadside(idx, r.weighted(S.scenery), side, r() * 2.5);
          } else if (zone === 'open' && r.chance(0.025)) {
            this.roadside(idx, r.weighted(S.scenery), side, 0.5 + r() * 3);
          } else if (zone === 'billboards' && k % 45 === 0 && seg.curve === 0) {
            this.roadside(idx, r.pick(['billboard_a', 'billboard_b', 'billboard_c']), side, 0.2);
          } else if (zone === 'billboards' && r.chance(0.04)) {
            this.roadside(idx, r.weighted(S.scenery), side, 0.6 + r() * 2.5);
          }
        }
      }
    }
  }

  // ---- a circuit (EXTRA_TRACKS with a layout) -------------------------------
  // Barriers, woods with tall spruces behind the lighter trees, meadows, sandy
  // banks behind the barrier on the outside of the big bends, and chalked words.
  decorateCircuit() {
    const S = this.season, r = U.rng(S.seed * 7 + 3);
    const segs = this.segments, n = segs.length;
    const from = (i, at) => { const d = Math.abs(i - at); return Math.min(d, n - d); };
    const nearBanner = i => Math.min(from(i, START_SEG), from(i, this.checkpointSeg)) < 4;

    // Barriers: both sides in the woods and at the start, in the open only
    // where a bend throws you out.
    for (const seg of segs) {
      const all = seg.zone !== 'meadow' || from(seg.index, START_SEG) < 40;
      seg.railL = all || seg.curve > 1;
      seg.railR = all || seg.curve < -1;
    }

    // Sandy banks, as wide as the bend is sharp (road half-widths past the barrier).
    for (const seg of segs) {
      const w = seg.zone === 'sand' ? (Math.abs(seg.curve) / CURVE_MAX) * (1.6 + 0.5 * Math.sin(seg.index * 0.35)) : 0;
      if (w > 0.1) seg.sand = { side: seg.curve > 0 ? -1 : 1, w };
    }

    this.addSprite(START_SEG, 'banner_start', 0);
    this.addSprite(this.checkpointSeg, 'banner_checkpoint', 0);

    // Spectators at the start, and behind the barrier at the sandy bends.
    for (let i = START_SEG - 32; i <= START_SEG + 32; i += 4) {
      if (Math.abs(i - START_SEG) < 3) continue;
      this.roadside(i, 'crowd', -1, 0.1 + r() * 0.3);
      this.roadside(i + 2, 'crowd', 1, 0.1 + r() * 0.3);
    }
    for (let i = 0; i < n; i += 5) {
      const s = segs[i].sand;
      if (s && s.w > 1 && !nearBanner(i) && r.chance(0.6)) this.roadside(i, 'crowd', s.side, 0.1 + r() * 0.4);
    }

    for (let i = 0; i < n; i++) {
      const seg = segs[i], c = seg.curve;
      if (nearBanner(i)) continue;
      // Marker posts where there is no barrier; chevrons behind it.
      if (i % 10 === 0) {
        if (!seg.railL) this.addSprite(i, 'post', -1.2);
        if (!seg.railR) this.addSprite(i, 'post', 1.2);
      }
      if (Math.abs(c) >= 3 && i % 8 === 0) this.roadside(i, c > 0 ? 'chevron_r' : 'chevron_l', c > 0 ? -1 : 1, 0.02);
      if (from(i, START_SEG) < 36) continue;
      for (const side of [-1, 1]) {
        const sand = seg.sand && seg.sand.side === side ? seg.sand.w : 0;
        if (seg.zone === 'meadow') {
          if (r.chance(0.05)) this.roadside(i, r.weighted(S.scenery), side, 0.6 + r() * 2.5);
          if (i % 7 === 0) this.roadside(i, 'spruce', side, 5 + r() * 2.5);
        } else {
          // The lighter trees in front, a wall of spruces behind them.
          if ((i + (side > 0 ? 2 : 0)) % 4 === 0 && r.chance(0.8)) this.roadside(i, r.weighted(S.scenery), side, sand + r() * 0.7);
          if ((i + (side > 0 ? 1 : 0)) % 5 === 0) this.roadside(i, 'spruce', side, sand + 1.1 + r() * 1.4);
        }
        if (i % 90 === 45 && c === 0) this.roadside(i, r.pick(['billboard_a', 'billboard_b', 'billboard_c']), side, 0.05);
      }
    }

    // Words on the road, at the slower places and along the back straight.
    const words = S.chalk || [];
    let next = START_SEG + 60, k = 0;
    while (words.length && next < n - 30) {
      if (!nearBanner(next + 5)) this.chalkWord(next, words[k++ % words.length], r);
      next += r.int(70, 150);
    }
  }

  // seg.chalk: [[from, to, colour]] across the road (half-widths), read by the
  // driver coming up to it, so the top row is the furthest away.
  chalkWord(at, word, r) {
    const px = r.range(0.035, 0.055), color = r.weighted([['#e6e8ec', 5], ['#e8d060', 1], ['#e89ab0', 1]]);
    const width = [...word].reduce((w, ch) => w + (CHALK_FONT[ch][0].length + 1) * px, -px);
    let x = r.range(-0.85, 0.85 - width);
    for (const ch of word) {
      const glyph = CHALK_FONT[ch];
      glyph.forEach((row, i) => {
        for (let a = 0; a < row.length; a++) {
          if (row[a] !== '#') continue;
          let b = a;
          while (row[b + 1] === '#') b++;
          for (let s = 0; s < 2; s++) {
            const seg = this.segments[(at + (glyph.length - 1 - i) * 2 + s) % this.segments.length];
            (seg.chalk = seg.chalk || []).push([x + a * px, x + (b + 1) * px, color]);
          }
          a = b;
        }
      });
      x += (glyph[0].length + 1) * px;
    }
  }
}
