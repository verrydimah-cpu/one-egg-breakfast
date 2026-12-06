// One Egg, One Legendary Breakfast — make.fun program/v1 entry.
// Draws one overhead "photograph" of a legendary one-egg breakfast and
// writes it as a 1024x1024 PNG (<= 1 MiB) to $MAKEFUN_OUTPUT_DIR/entry.png.
//
// The idea: ONE egg, stretched like a legend — a crispy-edged sunny egg
// with a glossy runny yolk sits crowned on a mound of golden turmeric
// rice, ringed by everything a plain kitchen already holds: buttered
// toast, avocado fan, cherry tomatoes, cucumber, fiery sambal and
// crispy shallots. A little card on the table says it plainly:
// ONE EGG / ONE LEGEND.
//
// Pure Node, no dependencies: the picture is rasterised pixel by pixel
// and encoded as PNG with node:zlib.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

type RGB = [number, number, number];

const px = new Uint8ClampedArray(W * H * 4);

// ---------- tiny deterministic rng (so both grader runs are identical) --
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261206);

// ---------- colour helpers ----------------------------------------------
function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}
function shade(c: RGB, f: number): RGB {
  return [c[0] * f, c[1] * f, c[2] * f];
}

function blend(x: number, y: number, c: RGB, alpha: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || alpha <= 0) return;
  const i = (y * W + x) * 4;
  const a = Math.min(1, alpha);
  px[i] = px[i] * (1 - a) + c[0] * a;
  px[i + 1] = px[i + 1] * (1 - a) + c[1] * a;
  px[i + 2] = px[i + 2] * (1 - a) + c[2] * a;
  px[i + 3] = 255;
}

// ---------- shape helpers -------------------------------------------------
function fillEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  c: RGB,
  alpha = 1,
  rot = 0,
): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const ext = Math.max(rx, ry) + 2;
  const x0 = Math.max(0, Math.floor(cx - ext));
  const x1 = Math.min(W - 1, Math.ceil(cx + ext));
  const y0 = Math.max(0, Math.floor(cy - ext));
  const y1 = Math.min(H - 1, Math.ceil(cy + ext));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const d = (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry);
      if (d <= 1) {
        // soft edge: fade the last sliver so shapes look photographed
        blend(x, y, c, alpha * Math.min(1, (1 - d) * 14 + 0.12));
      }
    }
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  fillEllipse(cx, cy, r, r, c, a);
}

function fillPoly(points: Array<[number, number]>, c: RGB, alpha = 1): void {
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, maxY); y++) {
    for (let x = Math.max(0, Math.floor(minX)); x <= Math.min(W - 1, maxX); x++) {
      // even-odd point in polygon
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i] as [number, number];
        const [xj, yj] = points[j] as [number, number];
        if (
          yi > y !== yj > y &&
          x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
        ) {
          inside = !inside;
        }
      }
      if (inside) blend(x, y, c, alpha);
    }
  }
}

function fillRect(
  x0: number,
  y0: number,
  w: number,
  h: number,
  c: RGB,
  alpha = 1,
): void {
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) {
    for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
      blend(x, y, c, alpha);
    }
  }
}

function softShadow(cx: number, cy: number, rx: number, ry: number): void {
  for (let layer = 10; layer >= 1; layer--) {
    const t = layer / 10;
    fillEllipse(cx, cy, rx * (1 + t * 0.16), ry * (1 + t * 0.16), [20, 10, 4], 0.05);
  }
}

// ---------- 5x7 bitmap font (for the little table card) -------------------
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function drawText(
  text: string,
  x: number,
  y: number,
  scale: number,
  c: RGB,
): void {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    const glyph = FONT[ch] ?? FONT[" "];
    if (!glyph) continue;
    for (let row = 0; row < 7; row++) {
      const line = glyph[row] as string;
      for (let col = 0; col < 5; col++) {
        if (line[col] === "1") {
          fillRect(cx + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}

// ---------- the scene -------------------------------------------------------
// 1) Warm wooden table, plank by plank, with a soft window-light gradient.
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const plank = Math.floor(y / 128);
    const base: RGB = plank % 2 === 0 ? [104, 62, 32] : [96, 56, 28];
    const light = 1 - 0.22 * (x / W) + 0.13 * (1 - y / H);
    const grain = 0.94 + 0.06 * Math.sin((x + plank * 37) * 0.021 + y * 0.004);
    const seam = y % 128 < 3 ? 0.55 : 1;
    const i = (y * W + x) * 4;
    px[i] = base[0] * light * grain * seam;
    px[i + 1] = base[1] * light * grain * seam;
    px[i + 2] = base[2] * light * grain * seam;
    px[i + 3] = 255;
  }
}

// 2) Woven round placemat under the plate.
softShadow(512, 516, 420, 420);
for (let r = 414; r > 388; r -= 7) {
  fillCircle(512, 508, r, r % 21 < 10 ? [186, 138, 84] : [172, 124, 70]);
}
fillCircle(512, 508, 390, [178, 130, 76]);

// 3) A checked napkin peeking out at bottom-left, and a coffee cup top-left.
fillPoly(
  [
    [64, 800],
    [300, 742],
    [352, 958],
    [116, 1016],
  ],
  [43, 84, 128],
);
fillPoly(
  [
    [92, 806],
    [310, 756],
    [322, 800],
    [104, 850],
  ],
  [238, 240, 244],
  0.8,
);
fillPoly(
  [
    [128, 968],
    [338, 912],
    [348, 950],
    [138, 1006],
  ],
  [238, 240, 244],
  0.8,
);
softShadow(138, 146, 104, 104);
fillCircle(132, 138, 98, [226, 220, 208]);
fillCircle(132, 138, 80, [250, 248, 242]);
fillCircle(132, 138, 58, [74, 42, 20]);
fillCircle(124, 130, 44, [96, 56, 26]);
fillEllipse(112, 118, 20, 10, [168, 108, 54], 0.8, -0.6);
fillEllipse(206, 138, 20, 30, [250, 248, 242]);
fillEllipse(206, 138, 11, 19, [104, 62, 32]);

// 4) The plate.
softShadow(512, 522, 366, 366);
fillCircle(512, 502, 356, [232, 224, 208]);
fillCircle(512, 502, 344, [250, 247, 240]);
fillCircle(512, 502, 292, [238, 232, 218]);
fillCircle(512, 502, 282, [255, 253, 247]);

// 5) Buttered toast slice, tucked at the left of the plate — moved out
// from under the rice in revision so a generous crust clearly shows.
fillEllipse(248, 630, 108, 86, [166, 94, 34], 1, -0.5);
fillEllipse(248, 630, 90, 70, [246, 205, 128], 1, -0.5);
fillEllipse(232, 614, 54, 32, [250, 222, 158], 0.85, -0.5);
for (let s = -1; s <= 1; s++) {
  fillEllipse(248 + s * 26, 630 + s * 14, 36, 5, [196, 128, 52], 0.55, -0.5);
}

// 6) Golden turmeric rice mound — the egg's throne.
fillEllipse(520, 548, 252, 196, [214, 138, 22]);
fillEllipse(520, 540, 240, 184, [240, 168, 44]);
fillEllipse(506, 522, 196, 140, [248, 186, 62]);
// individual grains, so it reads as rice and not as a yellow disc
for (let g = 0; g < 1500; g++) {
  const ang = rng() * Math.PI * 2;
  const rr = Math.sqrt(rng());
  const gx = 520 + Math.cos(ang) * rr * 228;
  const gy = 540 + Math.sin(ang) * rr * 172;
  const tone = rng();
  const grainColor: RGB =
    tone < 0.55
      ? [250, 196, 74]
      : tone < 0.8
        ? [238, 158, 34]
        : [255, 226, 150];
  fillEllipse(gx, gy, 7, 2.6, grainColor, 0.9, ang);
}

// 7) Cucumber slices, top-left of the plate.
for (const [cx, cy] of [
  [330, 330],
  [382, 302],
  [292, 386],
] as Array<[number, number]>) {
  fillCircle(cx, cy, 30, [34, 110, 44]);
  fillCircle(cx, cy, 25, [168, 216, 130]);
  fillCircle(cx, cy, 15, [196, 230, 160]);
  fillCircle(cx - 6, cy - 6, 3, [232, 246, 200]);
  fillCircle(cx + 7, cy + 5, 3, [232, 246, 200]);
}

// 8) Cherry tomatoes, top-right — halved, glossy, seeded.
for (const [cx, cy, r] of [
  [690, 318, 36],
  [748, 356, 30],
  [652, 366, 26],
] as Array<[number, number, number]>) {
  fillCircle(cx, cy, r, [188, 34, 22]);
  fillCircle(cx, cy, r - 5, [226, 52, 34]);
  fillEllipse(cx - r * 0.3, cy - r * 0.32, r * 0.34, r * 0.2, [255, 120, 96], 0.8, -0.5);
  fillEllipse(cx - r * 0.36, cy - r * 0.4, r * 0.16, r * 0.09, [255, 235, 225], 0.95, -0.5);
  fillCircle(cx + r * 0.28, cy + r * 0.2, r * 0.12, [250, 170, 120], 0.8);
  fillEllipse(cx, cy - r + 4, 9, 4, [46, 122, 50]);
}

// 9) Avocado fan, right side — one egg needs rich friends.
for (let s = 0; s < 5; s++) {
  const cx = 676 + s * 26;
  const cy = 622 - s * 10;
  fillEllipse(cx, cy, 26, 58, [30, 92, 38], 1, 0.62);
  fillEllipse(cx, cy, 20, 50, [126, 196, 92], 1, 0.62);
  fillEllipse(cx - 2, cy + 4, 12, 34, [196, 230, 140], 0.9, 0.62);
}

// 10) Sambal dollop, bottom-right of the rice — the fiery exclamation mark.
fillEllipse(664, 706, 58, 40, [128, 18, 12]);
fillEllipse(656, 698, 46, 30, [172, 30, 18]);
fillEllipse(646, 690, 22, 12, [216, 64, 36], 0.9, -0.4);
for (let s = 0; s < 26; s++) {
  const ang = rng() * Math.PI * 2;
  const rr = Math.sqrt(rng());
  fillCircle(660 + Math.cos(ang) * rr * 42, 700 + Math.sin(ang) * rr * 26, 2.4, [250, 196, 92], 0.95);
}

// 11) THE egg — crispy lacy edge first, then the white, then the yolk.
const eggCx = 512;
const eggCy = 452;
// crispy golden-brown lace
for (let lobe = 0; lobe < 14; lobe++) {
  const ang = (lobe / 14) * Math.PI * 2;
  fillEllipse(
    eggCx + Math.cos(ang) * 148,
    eggCy + Math.sin(ang) * 106,
    44,
    30,
    [206, 116, 30],
    0.95,
    ang,
  );
}
fillEllipse(eggCx, eggCy, 172, 126, [216, 128, 36]);
// the white: overlapping soft lobes, slightly warm, never flat
fillEllipse(eggCx, eggCy, 160, 114, [252, 248, 238]);
fillEllipse(eggCx - 62, eggCy - 30, 96, 66, [255, 253, 247]);
fillEllipse(eggCx + 70, eggCy + 26, 92, 60, [250, 244, 230]);
fillEllipse(eggCx + 10, eggCy + 52, 96, 52, [252, 248, 238]);
fillEllipse(eggCx - 30, eggCy - 6, 120, 84, [255, 254, 250], 0.9);
// browned crispy speckles around the white's edge
for (let s = 0; s < 90; s++) {
  const ang = rng() * Math.PI * 2;
  const ex = eggCx + Math.cos(ang) * (146 + rng() * 16);
  const ey = eggCy + Math.sin(ang) * (102 + rng() * 12);
  fillCircle(ex, ey, 2 + rng() * 3, rng() < 0.5 ? [176, 92, 22] : [140, 66, 14], 0.85);
}
// the yolk: domed, glossy, just-set at the rim and runny at heart
fillCircle(eggCx, eggCy - 6, 82, [232, 128, 8]);
fillCircle(eggCx, eggCy - 8, 74, [246, 156, 16]);
fillCircle(eggCx - 6, eggCy - 14, 60, [252, 178, 28]);
fillCircle(eggCx - 12, eggCy - 20, 42, [255, 198, 44]);
// a runny yolk drip escaping over the white
fillEllipse(eggCx + 44, eggCy + 52, 26, 12, [248, 164, 20], 0.95, 0.7);
fillEllipse(eggCx + 58, eggCy + 66, 13, 6, [252, 182, 32], 0.95, 0.7);
// gloss highlights — this is what makes a yolk look delicious
fillEllipse(eggCx - 30, eggCy - 44, 24, 12, [255, 244, 200], 0.95, -0.5);
fillEllipse(eggCx - 36, eggCy - 50, 10, 5, [255, 255, 246], 1, -0.5);
fillEllipse(eggCx + 30, eggCy + 18, 12, 6, [255, 214, 92], 0.7, 0.4);

// 12) Crispy shallots and herbs scattered over rice and white.
for (let s = 0; s < 70; s++) {
  const ang = rng() * Math.PI * 2;
  const rr = 0.35 + Math.sqrt(rng()) * 0.62;
  const sx = 520 + Math.cos(ang) * rr * 228;
  const sy = 540 + Math.sin(ang) * rr * 168;
  fillEllipse(sx, sy, 8, 2.4, rng() < 0.5 ? [178, 104, 26] : [140, 76, 16], 0.9, ang);
}
for (let s = 0; s < 46; s++) {
  const ang = rng() * Math.PI * 2;
  const rr = Math.sqrt(rng());
  const hx = 520 + Math.cos(ang) * rr * 236;
  const hy = 536 + Math.sin(ang) * rr * 176;
  fillEllipse(hx, hy, 6, 3.4, [38, 128, 52], 0.9, ang);
  fillEllipse(hx + 4, hy - 3, 5, 3, [52, 152, 66], 0.85, ang + 0.8);
}
// cracked black pepper on the yolk
for (let s = 0; s < 22; s++) {
  const ang = rng() * Math.PI * 2;
  const rr = Math.sqrt(rng());
  fillCircle(eggCx + Math.cos(ang) * rr * 62, eggCy - 8 + Math.sin(ang) * rr * 62, 1.8, [38, 26, 16], 0.9);
}

// 13) A fork resting on the table, right of the plate.
fillPoly(
  [
    [884, 430],
    [908, 430],
    [916, 760],
    [892, 760],
  ],
  [168, 172, 178],
);
fillPoly(
  [
    [888, 430],
    [896, 430],
    [900, 760],
    [894, 760],
  ],
  [206, 210, 216],
);
for (let tine = 0; tine < 4; tine++) {
  fillRect(876 + tine * 10, 356, 5, 76, [178, 182, 188]);
}
fillRect(874, 424, 44, 12, [178, 182, 188]);

// 14) Gentle steam curling off the yolk — breakfast is served HOT.
for (const [sx, sway] of [
  [462, -14],
  [516, 10],
  [566, -8],
] as Array<[number, number]>) {
  for (let t = 0; t < 5; t++) {
    fillEllipse(
      sx + Math.sin(t * 1.4) * 10 + sway * (t / 5),
      318 - t * 26,
      15 - t * 1.6,
      26 - t * 2.4,
      [255, 255, 255],
      0.1 - t * 0.014,
    );
  }
}

// 15) Vignette, to pull the eye to the plate.
for (let y = 0; y < H; y += 2) {
  for (let x = 0; x < W; x += 2) {
    const dx = (x - 512) / 512;
    const dy = (y - 512) / 512;
    const d = Math.sqrt(dx * dx + dy * dy);
    const f = d > 0.78 ? Math.max(0.72, 1 - (d - 0.78) * 0.55) : 1;
    if (f < 1) {
      for (let yy = y; yy < Math.min(H, y + 2); yy++) {
        for (let xx = x; xx < Math.min(W, x + 2); xx++) {
          const i = (yy * W + xx) * 4;
          px[i] = (px[i] as number) * f;
          px[i + 1] = (px[i + 1] as number) * f;
          px[i + 2] = (px[i + 2] as number) * f;
        }
      }
    }
  }
}

// 16) The little table card: the whole legend in six words.
softShadow(838, 934, 150, 58);
fillRect(700, 884, 276, 96, [250, 242, 222]);
fillRect(700, 884, 276, 8, [196, 52, 34]);
drawText("ONE EGG", 722, 902, 3, [62, 36, 18]);
drawText("ONE LEGEND", 722, 934, 3, [150, 32, 20]);

// ---------- PNG encoding ----------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ (buf[i] as number)) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(): Buffer {
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) {
    const rowStart = y * (W * 4 + 1);
    raw[rowStart] = 0; // filter: none
    Buffer.from(px.buffer, y * W * 4, W * 4).copy(raw, rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- write it ---------------------------------------------------------
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "./output";
mkdirSync(outDir, { recursive: true });
const png = encodePng();
writeFileSync(join(outDir, "entry.png"), png);
console.log(`entry.png written: ${png.length} bytes, ${W}x${H}`);
