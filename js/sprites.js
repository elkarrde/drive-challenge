'use strict';

// ---------------------------------------------------------------------------
// All artwork is drawn procedurally into small off-screen canvases at a low
// pixel resolution and scaled up with nearest-neighbour sampling, which gives
// the chunky 16-bit look without shipping any image files.
// ---------------------------------------------------------------------------

// World size (units), source pixel size, and collision data per sprite key.
// `hit` is the collision width in road half-widths (only for solid sprites).
const SPRITE_DEFS = {
  oak_orange:   { w: 1900, h: 2500, px: [36, 48], solid: true, hit: 0.3 },
  oak_red:      { w: 1900, h: 2500, px: [36, 48], solid: true, hit: 0.3 },
  birch:        { w: 1100, h: 2700, px: [22, 54], solid: true, hit: 0.2 },
  bush_autumn:  { w: 1200, h: 650,  px: [30, 16], solid: false },
  haybale:      { w: 850,  h: 650,  px: [22, 17], solid: true, hit: 0.45 },
  pine_snow:    { w: 1500, h: 3200, px: [30, 64], solid: true, hit: 0.25 },
  pine_small:   { w: 950,  h: 1800, px: [20, 38], solid: true, hit: 0.2 },
  bare_tree:    { w: 1700, h: 2600, px: [34, 52], solid: true, hit: 0.2 },
  rock_snow:    { w: 1100, h: 650,  px: [28, 16], solid: true, hit: 0.5 },
  snowman:      { w: 650,  h: 1050, px: [16, 26], solid: true, hit: 0.3 },
  blossom:      { w: 1900, h: 2400, px: [36, 46], solid: true, hit: 0.3 },
  tree_green:   { w: 1900, h: 2500, px: [36, 48], solid: true, hit: 0.3 },
  bush_green:   { w: 1200, h: 650,  px: [30, 16], solid: false },
  tulips:       { w: 1400, h: 380,  px: [34, 9],  solid: false },
  cottage:      { w: 3000, h: 2300, px: [50, 38], solid: true, hit: 1.5 },
  tree_summer:  { w: 2000, h: 2600, px: [38, 50], solid: true, hit: 0.3 },
  cypress:      { w: 700,  h: 3000, px: [14, 60], solid: true, hit: 0.25 },
  sunflowers:   { w: 1500, h: 800,  px: [34, 18], solid: false },
  rock:         { w: 1100, h: 700,  px: [28, 18], solid: true, hit: 0.5 },
  post:         { w: 90,   h: 430,  px: [3, 14],  solid: false },
  chevron_r:    { w: 800,  h: 950,  px: [20, 24], solid: true, hit: 0.35 },
  chevron_l:    { w: 800,  h: 950,  px: [20, 24], solid: true, hit: 0.35 },
  billboard_a:  { w: 2800, h: 1800, px: [60, 38], solid: true, hit: 1.6 },
  billboard_b:  { w: 2800, h: 1800, px: [60, 38], solid: true, hit: 1.6 },
  billboard_c:  { w: 2800, h: 1800, px: [60, 38], solid: true, hit: 1.6 },
  crowd:        { w: 1700, h: 760,  px: [40, 18], solid: true, hit: 1.0 },
  banner_start:      { w: ROAD_W * 2.7, h: 2100, px: [124, 60], solid: false, overhead: true },
  banner_checkpoint: { w: ROAD_W * 2.7, h: 2100, px: [124, 60], solid: false, overhead: true },
  // New ones go last: each sprite's speckles come from its place in the list.
  spruce:       { w: 1700, h: 4300, px: [34, 82], solid: true, hit: 0.25 },
  tree_light:   { w: 2000, h: 2400, px: [38, 46], solid: true, hit: 0.3 },
};

const PIXEL_FONT = '"Press Start 2P", "Courier New", monospace';

// ---- pixel primitives ------------------------------------------------------
const Px = {
  rect(ctx, x, y, w, h, c) {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  },
  // Filled pixel circle drawn row by row so it stays crisp.
  disc(ctx, cx, cy, r, c) {
    ctx.fillStyle = c;
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      ctx.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
    }
  },
  ellipse(ctx, cx, cy, rx, ry, c) {
    ctx.fillStyle = c;
    for (let dy = -ry; dy <= ry; dy++) {
      const half = Math.floor(rx * Math.sqrt(1 - (dy * dy) / (ry * ry)));
      ctx.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1);
    }
  },
  // Isosceles triangle, apex at the top.
  tri(ctx, cx, top, bottom, halfW, c) {
    ctx.fillStyle = c;
    const h = bottom - top;
    for (let y = 0; y <= h; y++) {
      const half = Math.round((y / h) * halfW);
      ctx.fillRect(Math.round(cx - half), top + y, half * 2 + 1, 1);
    }
  },
  // Trapezoid between two horizontal spans.
  trap(ctx, y1, x1a, x1b, y2, x2a, x2b, c) {
    ctx.fillStyle = c;
    const h = y2 - y1;
    for (let y = 0; y < h; y++) {
      const t = h <= 1 ? 0 : y / (h - 1);
      const a = Math.round(U.lerp(x1a, x2a, t));
      const b = Math.round(U.lerp(x1b, x2b, t));
      ctx.fillRect(a, y1 + y, b - a, 1);
    }
  },
  speckle(ctx, r, x, y, w, h, n, colors) {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = colors[Math.floor(r() * colors.length)];
      ctx.fillRect(Math.floor(x + r() * w), Math.floor(y + r() * h), 1, 1);
    }
  },
  text(ctx, str, x, y, size, color, align) {
    ctx.font = size + 'px ' + PIXEL_FONT;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    ctx.fillText(str, Math.round(x), Math.round(y));
  },
};

// ---- scenery painters ------------------------------------------------------
function paintLeafTree(ctx, w, h, r, trunk, leaves) {
  const [dark, mid, light] = leaves;
  Px.rect(ctx, w / 2 - 3, h * 0.55, 6, h * 0.45, trunk);
  Px.rect(ctx, w / 2 - 3, h * 0.55, 2, h * 0.45, U.shade(trunk, -0.3));
  const blobs = [[0.5, 0.36, 0.34], [0.3, 0.46, 0.24], [0.7, 0.46, 0.24], [0.5, 0.2, 0.26], [0.36, 0.28, 0.2], [0.64, 0.3, 0.2]];
  for (const [bx, by, br] of blobs) Px.disc(ctx, bx * w, by * h, Math.round(br * w), dark);
  for (const [bx, by, br] of blobs) Px.disc(ctx, bx * w - 2, by * h - 2, Math.round(br * w * 0.75), mid);
  for (const [bx, by, br] of blobs.slice(3)) Px.disc(ctx, bx * w - 3, by * h - 3, Math.round(br * w * 0.45), light);
  Px.speckle(ctx, r, w * 0.15, h * 0.05, w * 0.7, h * 0.5, 50, [dark, light]);
}

// A tall dark spruce: many ragged tiers.
function paintSpruce(ctx, w, h, r) {
  Px.rect(ctx, w / 2 - 2, h * 0.9, 4, h * 0.1, '#3a281c');
  const tiers = 8;
  for (let i = 0; i < tiers; i++) {
    const top = Math.round(h * (0.01 + i * 0.105)), bottom = Math.round(h * (0.17 + i * 0.112));
    const half = (w / 2 - 1) * (0.28 + i * 0.1);
    Px.tri(ctx, w / 2, top, bottom, half, i % 2 ? '#15301f' : '#1a3824');
    Px.tri(ctx, w / 2 - 2, top + 3, bottom - 2, half * 0.55, '#23482d');
  }
  Px.speckle(ctx, r, w * 0.25, h * 0.2, w * 0.5, h * 0.7, 40, ['#0f2417', '#2f5a38']);
}

function paintPine(ctx, w, h, snow) {
  const trunk = '#4a3020';
  Px.rect(ctx, w / 2 - 2, h * 0.84, 4, h * 0.16, trunk);
  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const top = Math.round(h * (0.02 + i * 0.19));
    const bottom = Math.round(h * (0.3 + i * 0.19));
    const half = (w / 2 - 1) * (0.45 + i * 0.18);
    Px.tri(ctx, w / 2, top, bottom, half, '#1f4a32');
    Px.tri(ctx, w / 2 - 1, top + 2, bottom - 1, half * 0.7, '#2b5e40');
    if (snow) {
      Px.tri(ctx, w / 2, top, Math.round(top + (bottom - top) * 0.45), half * 0.45, '#f4f8fb');
      ctx.fillStyle = '#e8eff5';
      for (let x = -half; x <= half; x += 3) ctx.fillRect(Math.round(w / 2 + x), bottom - 1, 2, 2);
    }
  }
}

function paintBush(ctx, w, h, r, colors) {
  const [dark, mid, light] = colors;
  Px.ellipse(ctx, w * 0.3, h * 0.6, w * 0.28, h * 0.4, dark);
  Px.ellipse(ctx, w * 0.68, h * 0.62, w * 0.3, h * 0.38, dark);
  Px.ellipse(ctx, w * 0.5, h * 0.45, w * 0.3, h * 0.4, mid);
  Px.ellipse(ctx, w * 0.42, h * 0.38, w * 0.15, h * 0.2, light);
  Px.speckle(ctx, r, 2, 2, w - 4, h - 4, 25, [dark, light]);
}

const SceneryPainters = {
  oak_orange: (c, w, h, r) => paintLeafTree(c, w, h, r, '#5a3a22', ['#9a4a12', '#d8781e', '#f2b04a']),
  oak_red: (c, w, h, r) => paintLeafTree(c, w, h, r, '#4e3220', ['#7a1e14', '#b8361c', '#e2703a']),
  birch(c, w, h, r) {
    Px.rect(c, w / 2 - 2, h * 0.3, 4, h * 0.7, '#ece8de');
    for (let y = h * 0.35; y < h; y += 5) Px.rect(c, w / 2 - 2, y, 2 + (y % 3), 1, '#2a2a2a');
    for (const [bx, by, br] of [[0.5, 0.22, 0.42], [0.35, 0.38, 0.3], [0.66, 0.36, 0.3]]) Px.disc(c, bx * w, by * h, Math.round(br * w), '#c99a1c');
    Px.disc(c, w * 0.42, h * 0.18, Math.round(w * 0.22), '#f0d050');
    Px.speckle(c, r, 2, 2, w - 4, h * 0.5, 30, ['#8a6a10', '#ffe890']);
  },
  bush_autumn: (c, w, h, r) => paintBush(c, w, h, r, ['#6e3a14', '#a85a1e', '#d8903a']),
  bush_green: (c, w, h, r) => paintBush(c, w, h, r, ['#2a5a22', '#3e8030', '#6aae48']),
  haybale(c, w, h, r) {
    Px.ellipse(c, w / 2, h / 2 + 1, w / 2 - 1, h / 2 - 1, '#b8902e');
    Px.ellipse(c, w / 2, h / 2 + 1, w / 2 - 4, h / 2 - 4, '#d8b048');
    Px.ellipse(c, w / 2, h / 2 + 1, w / 2 - 8, h / 2 - 7, '#c49a38');
    Px.speckle(c, r, 3, 3, w - 6, h - 6, 30, ['#f0d070', '#9a7424']);
  },
  pine_snow: (c, w, h) => paintPine(c, w, h, true),
  pine_small: (c, w, h) => paintPine(c, w, h, true),
  bare_tree(c, w, h) {
    const col = '#3e3230';
    Px.rect(c, w / 2 - 2, h * 0.35, 4, h * 0.65, col);
    const branch = (x, y, dx, len) => {
      for (let i = 0; i < len; i++) c.fillRect(Math.round(x + dx * i), Math.round(y - i), 2, 2);
    };
    c.fillStyle = col;
    branch(w / 2, h * 0.5, -0.8, 14); branch(w / 2, h * 0.45, 0.9, 13);
    branch(w / 2, h * 0.36, -0.3, 16); branch(w / 2, h * 0.36, 0.4, 15);
    branch(w / 2 - 9, h * 0.3, -0.6, 7); branch(w / 2 + 10, h * 0.32, 0.7, 7);
    c.fillStyle = '#f2f6f9';
    for (let i = 0; i < 26; i++) c.fillRect(4 + ((i * 37) % (w - 8)), 4 + ((i * 53) % Math.round(h * 0.45)), 2, 1);
  },
  rock_snow(c, w, h, r) {
    Px.ellipse(c, w / 2, h * 0.62, w / 2 - 1, h * 0.38, '#6c7078');
    Px.ellipse(c, w * 0.45, h * 0.55, w * 0.36, h * 0.3, '#868b94');
    Px.ellipse(c, w * 0.45, h * 0.32, w * 0.34, h * 0.2, '#f4f8fb');
    Px.speckle(c, r, 2, h * 0.5, w - 4, h * 0.4, 14, ['#555a62']);
  },
  snowman(c, w, h) {
    Px.disc(c, w / 2, h * 0.74, Math.round(w * 0.42), '#f4f8fb');
    Px.disc(c, w / 2, h * 0.42, Math.round(w * 0.3), '#eef3f8');
    Px.disc(c, w / 2, h * 0.2, Math.round(w * 0.22), '#f8fbfd');
    Px.rect(c, w / 2 - 4, 0, 8, 3, '#202020');
    Px.rect(c, w / 2 - 5, 3, 10, 1, '#202020');
    Px.rect(c, w / 2 - 2, h * 0.18, 1, 1, '#000');
    Px.rect(c, w / 2 + 1, h * 0.18, 1, 1, '#000');
    Px.rect(c, w / 2, h * 0.22, 3, 1, '#e8701a');
    Px.rect(c, w / 2 - 5, h * 0.3, 10, 2, '#c01818');
  },
  blossom: (c, w, h, r) => {
    paintLeafTree(c, w, h, r, '#4a3228', ['#c86a92', '#f0a0c0', '#ffe0ee']);
    Px.speckle(c, r, 4, 4, w - 8, h * 0.5, 40, ['#ffffff', '#e05888']);
  },
  tree_green: (c, w, h, r) => paintLeafTree(c, w, h, r, '#4a3424', ['#245a1e', '#3a8a2a', '#72c050']),
  tree_summer: (c, w, h, r) => paintLeafTree(c, w, h, r, '#5a4028', ['#2e6a1a', '#4a9a28', '#94d050']),
  tulips(c, w, h, r) {
    Px.rect(c, 0, h - 3, w, 3, '#2e6a22');
    for (let x = 1; x < w - 1; x += 2) {
      const col = ['#e82828', '#f0d020', '#f070b0', '#ffffff'][Math.floor(r() * 4)];
      const top = Math.floor(r() * 3);
      Px.rect(c, x, top + 2, 1, h - top - 2, '#3e8a2a');
      Px.rect(c, x, top, 2, 2, col);
    }
  },
  cottage(c, w, h) {
    Px.rect(c, 6, h * 0.42, w - 12, h * 0.58, '#ece0c8');
    Px.trap(c, 2, w / 2 - 4, w / 2 + 4, Math.round(h * 0.45), 1, w - 1, '#8a2e22');
    Px.rect(c, 1, h * 0.43, w - 2, 2, '#5e1e16');
    Px.rect(c, w * 0.7, 2, 5, 10, '#6a5a50');
    Px.rect(c, w / 2 - 4, h * 0.66, 8, h * 0.34, '#5a3a22');
    for (const wx of [0.2, 0.72]) {
      Px.rect(c, w * wx, h * 0.56, 8, 7, '#3a5a80');
      Px.rect(c, w * wx + 3, h * 0.56, 1, 7, '#ece0c8');
    }
  },
  cypress(c, w, h) {
    Px.rect(c, w / 2 - 1, h * 0.9, 3, h * 0.1, '#4a3020');
    Px.ellipse(c, w / 2, h * 0.47, w / 2 - 1, h * 0.45, '#1f4a1e');
    Px.ellipse(c, w / 2 - 1, h * 0.45, w / 2 - 4, h * 0.4, '#2f6a28');
    for (let y = 6; y < h * 0.85; y += 5) Px.rect(c, w / 2 - 3, y, 2, 2, '#4a8a3a');
  },
  sunflowers(c, w, h, r) {
    Px.rect(c, 0, h - 4, w, 4, '#4a7a22');
    for (let x = 2; x < w - 2; x += 4) {
      const top = 1 + Math.floor(r() * 4);
      Px.rect(c, x + 1, top + 3, 1, h - top - 3, '#3a6a1a');
      Px.disc(c, x + 1, top + 2, 2, '#f8c818');
      Px.rect(c, x + 1, top + 2, 1, 1, '#5a3010');
    }
  },
  rock(c, w, h, r) {
    Px.ellipse(c, w / 2, h * 0.6, w / 2 - 1, h * 0.4, '#6e665c');
    Px.ellipse(c, w * 0.42, h * 0.5, w * 0.32, h * 0.3, '#948a7c');
    Px.speckle(c, r, 3, 3, w - 6, h - 6, 18, ['#5a5248', '#b0a696']);
  },
  post(c, w, h) {
    Px.rect(c, 0, 0, w, h, '#f2f2f2');
    Px.rect(c, 0, 2, w, 3, '#1a1a1a');
    Px.rect(c, 1, 3, 1, 1, '#ff3020');
  },
  chevron_r: (c, w, h) => paintChevron(c, w, h, 1),
  chevron_l: (c, w, h) => paintChevron(c, w, h, -1),
  billboard_a: (c, w, h) => paintBillboard(c, w, h, '#f2c418', '#1a1a1a', 'ISO', '3200'),
  billboard_b: (c, w, h) => paintBillboard(c, w, h, '#1f4fbf', '#ffffff', 'TURBO', 'OIL'),
  billboard_c: (c, w, h) => paintBillboard(c, w, h, '#c8102e', '#ffffff', 'GRAND', 'PRIX'),
  crowd(c, w, h, r) {
    Px.rect(c, 0, h - 5, w, 5, '#5a5a5a');
    Px.rect(c, 0, h - 5, w, 1, '#8a8a8a');
    for (let row = 0; row < 2; row++) {
      for (let x = 1 + row * 2; x < w - 1; x += 4) {
        const y = h - 13 + row * 4 - Math.floor(r() * 2);
        const shirt = ['#e02020', '#2050d0', '#f0d020', '#ffffff', '#20a040', '#f08020'][Math.floor(r() * 6)];
        Px.rect(c, x, y + 3, 3, 4, shirt);
        Px.rect(c, x, y, 3, 3, ['#f0c8a0', '#c08a60', '#7a5030'][Math.floor(r() * 3)]);
        if (r() < 0.3) Px.rect(c, x - 1, y - 2, 1, 4, shirt); // waving arm
      }
    }
  },
  banner_start: (c, w, h) => paintBanner(c, w, h, 'FINISH', '#ffffff', '#101010', true),
  banner_checkpoint: (c, w, h) => paintBanner(c, w, h, 'CHECKPOINT', '#f2c418', '#101010', false),
  spruce: (c, w, h, r) => paintSpruce(c, w, h, r),
  tree_light: (c, w, h, r) => paintLeafTree(c, w, h, r, '#5a4630', ['#55801f', '#86ac34', '#bcd460']),
};

function paintChevron(c, w, h, dir) {
  Px.rect(c, w / 2 - 1, h * 0.55, 3, h * 0.45, '#5a5a5a');
  Px.rect(c, 0, 0, w, h * 0.6, '#ffffff');
  Px.rect(c, 1, 1, w - 2, h * 0.6 - 2, '#d81010');
  c.fillStyle = '#ffffff';
  const bh = Math.round(h * 0.6);
  for (let k = 0; k < 2; k++) {
    const ox = 3 + k * 8;
    for (let y = 2; y < bh - 2; y++) {
      const t = Math.abs(y - bh / 2) / (bh / 2);
      const x = dir > 0 ? ox + Math.round((1 - t) * 4) : w - ox - 3 - Math.round((1 - t) * 4);
      c.fillRect(x, y, 3, 1);
    }
  }
}

function paintBillboard(c, w, h, bg, fg, line1, line2) {
  Px.rect(c, 8, h * 0.6, 3, h * 0.4, '#4a4a4a');
  Px.rect(c, w - 11, h * 0.6, 3, h * 0.4, '#4a4a4a');
  Px.rect(c, 0, 0, w, h * 0.68, '#e8e8e8');
  Px.rect(c, 2, 2, w - 4, h * 0.68 - 4, bg);
  Px.text(c, line1, w / 2, 4, 8, fg);
  Px.text(c, line2, w / 2, 14, 8, fg);
}

function paintBanner(c, w, h, label, bg, fg, checkered) {
  const post = '#7a7a82';
  Px.rect(c, 2, 0, 5, h, post);
  Px.rect(c, w - 7, 0, 5, h, post);
  Px.rect(c, 2, 0, 1, h, '#a8a8b0');
  Px.rect(c, w - 7, 0, 1, h, '#a8a8b0');
  Px.rect(c, 7, 2, w - 14, 26, bg);
  if (checkered) {
    // Two checker rows above and below the lettering.
    for (let x = 7, i = 0; x < w - 7; x += 3, i++) {
      for (const y of [2, 22]) Px.rect(c, x, y + (i % 2 ? 0 : 3), 3, 3, '#101010');
    }
  } else {
    Px.rect(c, 7, 2, w - 14, 3, '#101010');
    Px.rect(c, 7, 25, w - 14, 3, '#101010');
  }
  Px.text(c, label, w / 2, 11, 8, fg);
}

// ---- cars ------------------------------------------------------------------
// Rear-view car sprites, with a slight yaw for steering (pose −1/0/1) and lit
// brake lights. Each model has its own silhouette.
const CAR_ART = {
  lotus: { px: [96, 50] },
  evo: { px: [88, 58] },
  viper: { px: [100, 48] },
  alpine: { px: [94, 50] },
  zx: { px: [100, 48] },
  porsche: { px: [92, 52] },
  ferrari: { px: [96, 46] },
  scoupe: { px: [82, 54] },
  p106: { px: [80, 54] },
};

// Rear light boxes [x, y, w, h] for a sprite of width w; also drawn on their
// own at night (Sprites.carLights), on top of the darkened car.
const CAR_LIGHTS = {
  lotus: w => [[9, 25, 19, 5], [w - 28, 25, 19, 5]],
  evo: w => [[4, 32, 24, 6], [w - 28, 32, 24, 6]],
  viper: w => [[6, 27, 26, 4], [w - 32, 27, 26, 4]],
  alpine: w => [[9, 26, 20, 7], [w - 29, 26, 20, 7]],
  zx: w => [[7, 24, 26, 4], [w - 33, 24, 26, 4]],
  porsche: w => [[8, 28, 22, 6], [w - 30, 28, 22, 6]],
  ferrari: w => [[8, 22, 26, 7], [w - 34, 22, 26, 7]],
  scoupe: w => [[4, 30, 21, 6], [w - 25, 30, 21, 6]],
  p106: w => [[3, 27, 17, 7], [w - 20, 27, 17, 7]],
};
const OVAL_LIGHTS = { viper: true };

const AMBER = '#e88a1a', GLASS = '#1a222c', PLATE = '#f0ece0', PIPE = '#5e5e5e', BLACK = '#141414';

const CarPainters = {
  // Esprit Turbo SE: the wing on struts across the rear window, a full-width band of lamps
  // (amber outside) around a black panel with the plate, one pipe on the right.
  lotus(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.3), p = pose * 3;
    paintWheels(c, w, h, 16, 12, 4);
    Px.rect(c, 2, 30, w - 4, 13, dark);                       // lower body
    Px.trap(c, 20, 6, w - 6, 34, 3, w - 3, paint);             // main body
    Px.trap(c, 8, 30 + p, w - 30 + p, 20, 18 + p * 0.6, w - 18 + p * 0.6, paint); // cabin
    Px.trap(c, 10, 33 + p, w - 33 + p, 19, 22 + p * 0.6, w - 22 + p * 0.6, GLASS);
    Px.rect(c, 5 + p * 0.3, 20, w - 10, 1, light);            // deck edge
    // The wing crosses the rear window a quarter of the way down from the roof.
    Px.rect(c, 18 + p * 0.6, 13, 2, 8, dark);                 // wing struts
    Px.rect(c, w - 20 + p * 0.6, 13, 2, 8, dark);
    Px.rect(c, 13 + p * 0.6, 10, w - 26, 3, paint);           // the wing
    Px.rect(c, 13 + p * 0.6, 10, w - 26, 1, light);
    Px.rect(c, 13 + p * 0.6, 12, w - 26, 1, dark);
    Px.rect(c, 4, 24, w - 8, 7, BLACK);                       // the band
    Px.rect(c, 4, 25, 5, 5, AMBER);
    Px.rect(c, w - 9, 25, 5, 5, AMBER);
    paintLights(c, CAR_LIGHTS.lotus(w), brake);
    Px.rect(c, w / 2 - 10, 25, 20, 5, PLATE);
    Px.rect(c, w / 2 - 4, 22, 8, 1, '#d8d8d8');                // LOTUS
    Px.rect(c, 10, 38, w - 20, 5, '#161616');                 // diffuser
    Px.rect(c, w - 27, 40, 5, 3, PIPE);
  },
  // Lancer Evolution I: a saloon's boot, the big wing on uprights, wide red
  // lamps either side of a dark panel with the plate, twin pipes on the left.
  evo(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.3), p = pose * 3;
    paintWheels(c, w, h, 14, 13, 4);
    Px.rect(c, 2, 30, w - 4, 18, paint);                      // body
    Px.rect(c, 2, 42, w - 4, 6, dark);                        // bumper
    Px.rect(c, 6, 47, w - 12, 2, '#151515');
    Px.trap(c, 4, 22 + p, w - 22 + p, 29, 9 + p * 0.5, w - 9 + p * 0.5, paint);   // cabin
    Px.trap(c, 7, 25 + p, w - 25 + p, 27, 14 + p * 0.5, w - 14 + p * 0.5, GLASS);
    Px.rect(c, 26 + p, 9, w - 52, 1, '#5a7088');
    Px.rect(c, 4, 27, w - 8, 3, light);                       // boot lid
    Px.rect(c, 16 + p * 0.4, 19, 3, 9, dark);                 // wing uprights
    Px.rect(c, w - 19 + p * 0.4, 19, 3, 9, dark);
    Px.rect(c, 3 + p * 0.4, 15, w - 6, 4, paint);             // big rear wing
    Px.rect(c, 3 + p * 0.4, 18, w - 6, 1, dark);
    Px.rect(c, 3 + p * 0.4, 15, w - 6, 1, light);
    Px.rect(c, 28, 32, w - 56, 7, '#2a2a2a');                 // panel between the lamps
    paintLights(c, CAR_LIGHTS.evo(w), brake);
    Px.rect(c, w / 2 - 8, 33, 16, 5, PLATE);
    Px.rect(c, w - 22, 30, 12, 1, '#9a9a9a');                 // LANCER GSR
    Px.rect(c, 21, 47, 4, 3, PIPE);                           // twin pipes
    Px.rect(c, 26, 47, 4, 3, PIPE);
  },
  // Viper RT/10: a roadster (no roof), the big rear haunches, oval lamps
  // over small amber ones.
  viper(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.28), p = pose * 3;
    paintWheels(c, w, h, 20, 12, 3);
    Px.trap(c, 4, 30 + p, w - 30 + p, 20, 24 + p * 0.6, w - 24 + p * 0.6, '#2a2a2a'); // windscreen frame
    Px.trap(c, 5, 32 + p, w - 32 + p, 19, 26 + p * 0.6, w - 26 + p * 0.6, '#9cc0d8');
    Px.disc(c, 40 + p * 0.7, 14, 4, '#3a2618');               // driver
    Px.rect(c, 36 + p * 0.7, 18, 9, 3, '#1a1a1a');
    Px.rect(c, w - 44 + p * 0.7, 13, 7, 7, '#2a2a2a');         // passenger headrest
    Px.trap(c, 16, 26 + p * 0.5, w - 26 + p * 0.5, 20, 22 + p * 0.5, w - 22 + p * 0.5, '#2e2e2e'); // sports bar
    Px.rect(c, 1, 24, w - 2, 18, paint);
    Px.ellipse(c, 18, 24, 17, 6, paint);
    Px.ellipse(c, w - 18, 24, 17, 6, paint);
    Px.rect(c, 30, 21, w - 60, 3, dark);                      // tonneau / deck
    Px.ellipse(c, 16, 21, 9, 2, light);
    Px.ellipse(c, w - 16, 21, 9, 2, light);
    Px.rect(c, 1, 37, w - 2, 5, dark);
    paintLights(c, CAR_LIGHTS.viper(w), brake, true);
    Px.rect(c, 9, 33, 20, 2, AMBER);
    Px.rect(c, w - 29, 33, 20, 2, AMBER);
    Px.rect(c, w / 2 - 8, 30, 16, 5, PLATE);
    Px.rect(c, 10, 39, w - 20, 4, '#141414');                  // diffuser
  },
  // A610: a tall glass hatch under a lip spoiler, lamps either side of a
  // black slatted panel with ALPINE on it, a pipe each side.
  alpine(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.3), p = pose * 3;
    paintWheels(c, w, h, 15, 12, 4);
    Px.trap(c, 3, 26 + p, w - 26 + p, 6, 24 + p, w - 24 + p, paint);   // roof edge
    Px.trap(c, 6, 24 + p, w - 24 + p, 20, 10 + p * 0.6, w - 10 + p * 0.6, GLASS); // glass hatch
    Px.rect(c, 30 + p * 0.8, 9, w - 60, 1, '#5a7088');
    Px.rect(c, 3, 22, w - 6, 21, paint);                      // body
    Px.rect(c, 5 + p * 0.4, 18, w - 10, 4, paint);            // lip spoiler
    Px.rect(c, 5 + p * 0.4, 18, w - 10, 1, light);
    Px.rect(c, 5 + p * 0.4, 21, w - 10, 1, dark);
    Px.rect(c, 4, 26, 5, 7, AMBER);
    Px.rect(c, w - 9, 26, 5, 7, AMBER);
    paintLights(c, CAR_LIGHTS.alpine(w), brake);
    Px.rect(c, 29, 26, w - 58, 7, BLACK);                     // the slatted panel
    for (let y = 27; y < 33; y += 2) Px.rect(c, 30, y, w - 60, 1, '#3a3a3a');
    Px.rect(c, w / 2 - 7, 29, 14, 1, '#e8e8e8');               // ALPINE
    Px.rect(c, w / 2 - 10, 35, 20, 5, PLATE);
    Px.rect(c, 3, 40, w - 6, 3, dark);
    Px.rect(c, 18, 42, 5, 3, PIPE);
    Px.rect(c, w - 23, 42, 5, 3, PIPE);
  },
  // 300ZX: wide and flat, a glass hatch with a small brake lamp, a full-width
  // black bar with red lamps over amber, 300ZX in the middle, four pipes.
  zx(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.25), p = pose * 3;
    paintWheels(c, w, h, 17, 11, 5);
    Px.trap(c, 3, 30 + p, w - 30 + p, 6, 28 + p, w - 28 + p, paint);   // roof edge
    Px.trap(c, 6, 28 + p, w - 28 + p, 17, 14 + p * 0.6, w - 14 + p * 0.6, GLASS);
    Px.rect(c, w / 2 - 6 + p, 7, 12, 1, brake ? '#ff5a40' : '#a01010');   // high brake lamp
    Px.trap(c, 17, 6, w - 6, 23, 2, w - 2, paint);             // shoulders
    Px.rect(c, 6 + p * 0.4, 17, w - 12, 1, light);            // spoiler edge
    Px.rect(c, 2, 23, w - 4, 17, paint);                      // body
    Px.rect(c, 4, 23, w - 8, 8, BLACK);                       // the bar
    paintLights(c, CAR_LIGHTS.zx(w), brake);
    Px.rect(c, 7, 28, 26, 2, AMBER);
    Px.rect(c, w - 33, 28, 26, 2, AMBER);
    Px.rect(c, 36, 25, 5, 4, '#4a4a4a');
    Px.rect(c, w - 41, 25, 5, 4, '#4a4a4a');
    Px.rect(c, w / 2 - 6, 26, 12, 1, '#b8b8b8');               // 300ZX
    Px.rect(c, w / 2 - 9, 33, 18, 5, PLATE);
    Px.rect(c, 2, 38, w - 4, 2, dark);
    for (const x of [15, 20, w - 24, w - 19]) Px.rect(c, x, 39, 4, 3, PIPE);
  },
  // 968 Turbo S: a round glass hatch with the wing across it, two separate
  // lamps with PORSCHE between them on the body, twin pipes on the left.
  porsche(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.3), p = pose * 3;
    paintWheels(c, w, h, 15, 12, 4);
    Px.trap(c, 4, 28 + p, w - 28 + p, 7, 25 + p, w - 25 + p, paint);   // roof edge
    Px.trap(c, 7, 25 + p, w - 25 + p, 24, 12 + p * 0.6, w - 12 + p * 0.6, GLASS); // glass hatch
    Px.rect(c, 34 + p * 0.8, 11, w - 68, 1, '#5a7088');
    Px.rect(c, 3, 20, 4, 3, paint);                           // mirrors
    Px.rect(c, w - 7, 20, 4, 3, paint);
    Px.trap(c, 22, 8, w - 8, 28, 2, w - 2, paint);             // shoulders
    Px.rect(c, 12 + p * 0.6, 17, w - 24, 3, paint);           // the wing on the glass
    Px.rect(c, 12 + p * 0.6, 17, w - 24, 1, light);
    Px.rect(c, 12 + p * 0.6, 19, w - 24, 1, dark);
    Px.rect(c, 2, 28, w - 4, 14, paint);                      // body
    Px.rect(c, 8, 22, w - 16, 1, light);
    paintLights(c, CAR_LIGHTS.porsche(w), brake);
    Px.rect(c, 9, 32, 20, 1, AMBER);
    Px.rect(c, w - 29, 32, 20, 1, AMBER);
    for (let x = 33; x < w - 34; x += 3) Px.rect(c, x, 30, 2, 2, dark);   // PORSCHE
    Px.rect(c, w / 2 - 4, 25, 8, 1, dark);                     // turbo S
    Px.rect(c, w / 2 - 10, 35, 20, 5, PLATE);
    Px.rect(c, 2, 41, w - 4, 3, dark);
    Px.rect(c, 13, 43, 4, 3, PIPE);
    Px.rect(c, 18, 43, 4, 3, PIPE);
  },
  // 348 tb: low and wide, a small upright rear window between the buttresses,
  // the lamps behind full-width black slats, the horse in the middle, two
  // double pipes.
  ferrari(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.3), p = pose * 3;
    paintWheels(c, w, h, 16, 11, 4);
    Px.trap(c, 3, 32 + p, w - 32 + p, 13, 24 + p * 0.7, w - 24 + p * 0.7, paint); // roof and buttresses
    Px.trap(c, 5, 35 + p, w - 35 + p, 11, 31 + p * 0.7, w - 31 + p * 0.7, GLASS); // rear window
    Px.trap(c, 12, 12, w - 12, 20, 4, w - 4, paint);           // engine deck
    Px.rect(c, 30 + p * 0.7, 13, w - 60, 4, dark);            // the deck between the buttresses
    Px.rect(c, 3, 20, w - 6, 18, paint);                      // body
    Px.rect(c, 6, 20, w - 12, 1, light);
    Px.rect(c, 5, 21, w - 10, 9, BLACK);
    paintLights(c, CAR_LIGHTS.ferrari(w), brake);
    Px.rect(c, w / 2 - 14, 23, 5, 5, '#8a8a8a');               // reversing lamps
    Px.rect(c, w / 2 + 9, 23, 5, 5, '#8a8a8a');
    for (let y = 22; y < 30; y += 2) Px.rect(c, 5, y, w - 10, 1, BLACK);   // the slats
    Px.rect(c, w / 2 - 1, 23, 3, 5, '#c8c8c8');                // the horse
    Px.rect(c, w - 22, 18, 7, 1, '#c8c8c8');                   // 348 tb
    Px.rect(c, w / 2 - 9, 31, 18, 5, PLATE);
    Px.rect(c, 3, 35, w - 6, 3, dark);
    Px.rect(c, 28, 37, w - 56, 3, '#4a4a4a');                  // diffuser
    for (const x of [13, 18, w - 22, w - 17]) Px.rect(c, x, 37, 4, 3, PIPE);
  },
  // Scoupe: small and narrow, a boot with a spoiler, lamps either side of a
  // recessed plate, twin pipes on the left.
  scoupe(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.35), light = U.shade(paint, 0.3), p = pose * 3;
    paintWheels(c, w, h, 13, 12, 4);
    Px.trap(c, 4, 22 + p, w - 22 + p, 22, 9 + p * 0.5, w - 9 + p * 0.5, paint);   // cabin
    Px.trap(c, 6, 24 + p, w - 24 + p, 20, 12 + p * 0.5, w - 12 + p * 0.5, GLASS);
    Px.rect(c, 26 + p, 9, w - 52, 1, '#5a7088');
    Px.rect(c, 2, 22, w - 4, 24, paint);                      // body
    Px.rect(c, 3, 22, w - 6, 1, light);                       // boot lid
    Px.rect(c, 7 + p * 0.4, 20, w - 14, 3, paint);            // spoiler
    Px.rect(c, 7 + p * 0.4, 20, w - 14, 1, light);
    Px.rect(c, 7 + p * 0.4, 22, w - 14, 1, dark);
    Px.rect(c, 25, 29, w - 50, 9, dark);                      // the plate's recess
    paintLights(c, CAR_LIGHTS.scoupe(w), brake);
    Px.rect(c, 18, 31, 6, 4, '#4a3a3a');                      // smoked inner lamps
    Px.rect(c, w - 24, 31, 6, 4, '#4a3a3a');
    Px.rect(c, w / 2 - 9, 31, 18, 5, PLATE);
    Px.rect(c, w - 22, 26, 10, 1, '#c8c8c8');                  // Scoupe
    Px.rect(c, 2, 40, w - 4, 6, U.shade(paint, -0.2));        // bumper
    Px.rect(c, 2, 40, w - 4, 1, dark);
    Px.rect(c, 12, 45, 4, 3, PIPE);
    Px.rect(c, 17, 45, 4, 3, PIPE);
  },
  // 106 Rallye (phase 1): a small hatch with a big rear window, black
  // mirrors, lamps in the corners (smoked low and inboard), the red, blue and
  // yellow stripe by the badge, and a red line along a deep bumper.
  p106(c, w, h, paint, pose, brake) {
    const dark = U.shade(paint, -0.3), light = U.shade(paint, 0.3), p = pose * 3;
    paintWheels(c, w, h, 12, 12, 5);
    Px.rect(c, w / 2 + p * 0.6, 0, 1, 3, BLACK);                 // aerial
    Px.trap(c, 3, 14 + p, w - 14 + p, 25, 5 + p * 0.4, w - 5 + p * 0.4, paint);   // the hatch
    Px.trap(c, 5, 17 + p, w - 17 + p, 22, 9 + p * 0.4, w - 9 + p * 0.4, GLASS);
    Px.rect(c, 20 + p, 6, w - 40, 1, '#5a7088');
    Px.rect(c, 14 + p, 3, w - 28, 1, light);                    // roof lip
    Px.rect(c, 2, 19, 5, 4, BLACK);                             // mirrors
    Px.rect(c, w - 7, 19, 5, 4, BLACK);
    Px.rect(c, 2, 24, w - 4, 14, paint);                        // body
    Px.rect(c, 3, 24, w - 6, 1, light);
    paintLights(c, CAR_LIGHTS.p106(w), brake);
    Px.rect(c, 12, 31, 8, 3, '#4a3434');                        // smoked lower lamps
    Px.rect(c, w - 20, 31, 8, 3, '#4a3434');
    Px.rect(c, 14, 27, 6, 1, paint);                            // the lamps' slanted tops
    Px.rect(c, w - 20, 27, 6, 1, paint);
    Px.rect(c, 9, 25, 9, 1, '#9aa0a8');                         // PEUGEOT
    Px.rect(c, w - 19, 25, 10, 1, '#c8141e');                   // 106 RALLYE
    Px.rect(c, w - 30, 26, 4, 1, '#c8141e');                    // the stripe
    Px.rect(c, w - 26, 26, 3, 1, '#1d3fa0');
    Px.rect(c, w - 23, 26, 3, 1, '#e8c020');
    Px.rect(c, w / 2 - 2, 29, 4, 2, '#2a2a2a');                 // lock
    Px.rect(c, 2, 37, w - 4, 1, dark);
    Px.rect(c, 2, 38, w - 4, 9, U.shade(paint, -0.06));         // bumper
    Px.rect(c, 2, 39, w - 4, 1, '#c8141e');                     // red line
    Px.rect(c, w / 2 - 11, 40, 22, 6, '#2a2a2a');
    Px.rect(c, w / 2 - 10, 41, 20, 4, PLATE);
    Px.rect(c, 2, 46, w - 4, 1, dark);
    Px.rect(c, 13, 46, 4, 2, PIPE);
  },
};

function paintWheels(c, w, h, tw, th, inset) {
  Px.rect(c, 0, h - 3, w, 3, 'rgba(0,0,0,0.45)');            // shadow
  Px.rect(c, inset, h - th - 1, tw, th, '#121212');
  Px.rect(c, w - inset - tw, h - th - 1, tw, th, '#121212');
  for (let y = h - th + 1; y < h - 1; y += 3) {
    Px.rect(c, inset + 2, y, tw - 4, 1, '#2a2a2a');
    Px.rect(c, w - inset - tw + 2, y, tw - 4, 1, '#2a2a2a');
  }
}

function paintLights(c, boxes, brake, oval) {
  for (const [x, y, w, h] of boxes) {
    if (brake) {
      c.fillStyle = 'rgba(255,60,40,0.35)';
      c.fillRect(x - 2, y - 2, w + 4, h + 4);
    }
    if (oval) {
      Px.ellipse(c, x + w / 2, y + h / 2, w / 2, h / 2, '#5a0808');
      Px.ellipse(c, x + w / 2, y + h / 2, w / 2 - 1, h / 2 - 1, brake ? '#ff5a40' : '#c81414');
    } else {
      Px.rect(c, x, y, w, h, '#5a0808');
      Px.rect(c, x + 1, y + 1, w - 2, h - 2, brake ? '#ff5a40' : '#c81414');
      Px.rect(c, x + 1, y + 1, w - 2, 1, brake ? '#ffc0a0' : '#e85050');
    }
  }
}

// ---- cache -----------------------------------------------------------------
const Sprites = {
  scenery: {},
  cars: new Map(),

  init() {
    let seed = 11;
    for (const [key, def] of Object.entries(SPRITE_DEFS)) {
      const [c, ctx] = U.canvas(def.px[0], def.px[1]);
      SceneryPainters[key](ctx, def.px[0], def.px[1], U.rng(seed++));
      this.scenery[key] = c;
    }
  },

  car(def, paint, pose, brake) {
    const key = def.id + paint + pose + (brake ? 'b' : '');
    let c = this.cars.get(key);
    if (!c) {
      const [w, h] = CAR_ART[def.id].px;
      let ctx;
      [c, ctx] = U.canvas(w, h);
      CarPainters[def.id](ctx, w, h, paint, pose, brake);
      this.cars.set(key, c);
    }
    return c;
  },

  // Just the rear lights of a car, the size of its sprite.
  carLights(def, brake) {
    const key = 'lights' + def.id + (brake ? 'b' : '');
    let c = this.cars.get(key);
    if (!c) {
      const [w, h] = CAR_ART[def.id].px;
      let ctx;
      [c, ctx] = U.canvas(w, h);
      paintLights(ctx, CAR_LIGHTS[def.id](w), brake, OVAL_LIGHTS[def.id]);
      this.cars.set(key, c);
    }
    return c;
  },

  // A sprite's silhouette in one colour, for darkening it at night.
  tints: new WeakMap(),
  tint(img, color) {
    let byColor = this.tints.get(img);
    if (!byColor) this.tints.set(img, byColor = new Map());
    let c = byColor.get(color);
    if (!c) {
      let ctx;
      [c, ctx] = U.canvas(img.width, img.height);
      ctx.drawImage(img, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, img.width, img.height);
      byColor.set(color, c);
    }
    return c;
  },

  carWorldH(def) {
    const [w, h] = CAR_ART[def.id].px;
    return (def.worldW * h) / w;
  },
};

// ---- backgrounds -----------------------------------------------------------
// Tileable parallax layers built from sums of whole-period sines.
const Backgrounds = {
  cache: new Map(),

  // `night` builds the dark version (same shapes, so the two can be crossfaded).
  get(season, night) {
    const key = season.id + (night ? '-night' : '');
    let bg = this.cache.get(key);
    if (!bg) {
      bg = this.build(season, night);
      this.cache.set(key, bg);
    }
    return bg;
  },

  ridge(r, w, terms) {
    const parts = terms.map(([k, a]) => ({ k, a, ph: r() * Math.PI * 2 }));
    return x => parts.reduce((s, p) => s + p.a * Math.sin((p.k * 2 * Math.PI * x) / w + p.ph), 0);
  },

  build(season, night) {
    const C = night ? { ...season.colors, ...season.colors.night } : season.colors, r = U.rng(season.seed + 99);
    const W = SCREEN_W * 2;

    // Far mountains.
    const farH = 80;
    const [far, fctx] = U.canvas(W, farH);
    const fh = this.ridge(r, W, [[2, 14], [3, 9], [5, 6], [9, 3], [17, 1.5]]);
    for (let x = 0; x < W; x++) {
      const top = Math.round(farH * 0.5 - fh(x) - (season.id === 'winter' ? 10 : 0));
      fctx.fillStyle = C.far;
      fctx.fillRect(x, top, 1, farH - top);
      if (C.farCap && top < farH * 0.42) {
        fctx.fillStyle = C.farCap;
        fctx.fillRect(x, top, 1, Math.round(farH * 0.42 - top) + ((x * 7) % 3));
      }
      fctx.fillStyle = U.shade(C.far, 0.12);
      if (x % 3 === 0) fctx.fillRect(x, top + 1, 1, 1);
    }

    // Near hills with a tree line.
    const nearH = 50;
    const [near, nctx] = U.canvas(W, nearH);
    const nh = this.ridge(r, W, [[3, 6], [4, 4], [7, 3], [13, 1.2]]);
    for (let x = 0; x < W; x++) {
      // Spruces (8 pixels each, so they tile), a rough tree line, or bare hills.
      const tree = x >> 3, spruce = season.forest ? 4 + (tree * 7) % 5 + (4 - Math.abs((x & 7) - 3.5)) * 1.6 : 0;
      const bump = season.forest ? spruce : season.id === 'summer' ? 0 : ((x * 13) % 7 < 3 ? 2 : 0) + ((x * 5) % 11 < 2 ? 2 : 0);
      const top = Math.round(nearH * 0.55 - nh(x) - bump);
      nctx.fillStyle = C.near;
      nctx.fillRect(x, top, 1, nearH - top);
      nctx.fillStyle = C.nearTop;
      nctx.fillRect(x, top, 1, 2);
      if (C.leaf) {
        // Lighter trees in front of the forest.
        const y = Math.round(nearH * 0.55 - nh(x) * 0.6 + 9 - 3 * Math.abs(Math.sin((x * Math.PI) / 12)) - (((x / 12 | 0) * 5) % 4));
        nctx.fillStyle = C.leaf[0];
        nctx.fillRect(x, y, 1, nearH - y);
        nctx.fillStyle = C.leaf[1];
        nctx.fillRect(x, y, 1, 2);
      }
    }

    // Clouds.
    const cloudH = 70;
    const [clouds, cctx] = U.canvas(W, cloudH);
    const overcast = season.weather === 'rain' || season.weather === 'snow';
    const count = overcast ? 26 : season.sunny ? 6 : 12;
    for (let i = 0; i < count; i++) {
      const cx = r() * W, cy = 8 + r() * (cloudH - 26), size = 6 + r() * (overcast ? 14 : 9);
      const base = night ? '#1b2238' : overcast ? (season.id === 'winter' ? '#c8d2dc' : '#7e8892') : '#ffffff';
      const shadow = night ? '#141a2c' : overcast ? U.shade(base, -0.15) : '#dfe8f2';
      for (let k = 0; k < 5; k++) {
        const bx = cx + (k - 2) * size * 0.7, by = cy + (k % 2) * 2;
        for (const dx of [-W, 0, W]) {
          Px.ellipse(cctx, bx + dx, by + 2, Math.round(size * 0.9), Math.round(size * 0.45), shadow);
          Px.ellipse(cctx, bx + dx, by, Math.round(size * 0.8), Math.round(size * 0.4), base);
        }
      }
    }

    // Stars (night): x across the tile, y as a fraction of the sky's height.
    const stars = [];
    if (night) for (let i = 0; i < 110; i++) stars.push({ x: r() * W, y: r() * r(), bright: r() < 0.25 });

    return { far, near, clouds, stars, W };
  },
};
