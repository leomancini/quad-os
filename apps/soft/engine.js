// The Soft visualizations, ported from the firmware (soft-electronics-002/soft/soft.ino) and
// its Swift copy (app/Soft/SoftEngine.swift): every draw function, hsv(), buildLut() and the
// colour stops, with the same integer math.
//
// The board's screen is 135x240 and its pictures are made of whole pixels. Here the same
// pictures are worked out finer: the field is N x N = 360x360, covering what a 180x180
// piece of the board's field would (the same number of board pixels, 32,400, square), at R = 2
// samples to a board pixel each way. So features are the size they were, and the integer
// steps the firmware takes in position, angle and sine (which at this size would show as
// blocks) are taken in fractions instead: coordinates are board pixels as floats, and the
// sine table has 16 entries to each of the firmware's. The colours are still the firmware's
// 256-entry tables. What the firmware pins to the screen's size is pinned to the square:
//   - centres (Lava, Ripples, Tunnel, Kaleido, Bloom, Swirl) sit at the square's centre;
//   - Lava's and Ripples' wandering ranges keep their share of each half-side;
//   - Aurora's edge height, sway and upward fade are scaled by 180/240;
//   - Cells' point grid is 14x14 (12x19 on the board) to cover the square at every zoom.
//
// Everything is typed arrays allocated once here; drawing allocates nothing.

export const N = 360;
const R = N / 180;                // samples to a board pixel
export const PHASE_WRAP = 4096;   // every time term repeats within this
const C = N >> 1;                 // first sample right of / below the centre
const NN = N * N;

export const NAMES = ['Plasma', 'Silk', 'Lava', 'Ripples', 'Aurora', 'Tunnel', 'Kaleido', 'Topo',
  'Bloom', 'Groovy', 'Swirl', 'Weave', 'Cells', 'Fog', 'Wobble', 'Dots'];

// Colour stops: [position in the 256-entry table, hue offset, saturation, value].
export const STOPS = [
  [[0, 0, 150, 255], [51, 21, 110, 255], [102, 43, 60, 255], [153, -21, 140, 255], [204, -43, 170, 245], [255, 0, 150, 255]],
  [[0, 0, 240, 60], [100, 0, 200, 200], [140, 8, 50, 255], [170, 0, 170, 230], [255, -10, 240, 60]],
  [[0, 128, 180, 22], [96, 128, 160, 45], [116, 0, 255, 150], [128, 0, 240, 255], [180, 16, 150, 255], [255, 28, 50, 255]],
  [[0, 0, 255, 40], [90, 0, 240, 150], [170, 12, 170, 240], [230, 24, 60, 255], [255, 24, 20, 255]],
  [[0, 150, 200, 10], [90, 0, 255, 110], [170, 24, 200, 230], [230, 48, 120, 255], [255, 56, 40, 255]],
  [[0, 0, 255, 20], [64, 0, 220, 220], [110, 10, 60, 255], [150, 128, 160, 200], [200, 128, 230, 70], [255, 0, 255, 20]],
  [[0, 0, 230, 250], [60, 40, 140, 255], [110, 85, 230, 190], [160, 85, 255, 40], [210, -30, 220, 200], [255, 0, 230, 250]],
  null,   // Topo: terraces and contour lines, built in buildLut()
  [[0, 0, 255, 30], [80, -12, 230, 160], [160, 10, 130, 250], [220, 30, 40, 255], [255, 0, 255, 30]],
  [[0, 0, 230, 250], [58, 0, 230, 250], [64, 40, 170, 255], [122, 40, 170, 255], [128, -40, 255, 150], [186, -40, 255, 150], [192, 20, 90, 255], [255, 20, 90, 255]],
  [[0, 0, 255, 40], [40, 0, 240, 230], [80, 20, 120, 255], [120, 0, 240, 230], [160, 0, 255, 40], [200, -30, 220, 160], [255, 0, 255, 40]],
  [[0, 0, 255, 10], [40, 0, 240, 90], [140, 0, 150, 240], [150, 22, 230, 70], [255, 22, 110, 225]],
  [[0, 0, 250, 20], [120, 10, 230, 110], [200, 24, 140, 230], [255, 40, 30, 255]],
  [[0, 0, 180, 40], [110, 10, 110, 150], [200, 24, 50, 235], [255, 30, 15, 255]],
  [[0, 0, 200, 255], [127, 24, 140, 255], [128, 70, 255, 70], [255, 100, 230, 200]],
  [[0, 0, 220, 18], [100, -20, 230, 170], [180, 0, 180, 250], [255, 24, 60, 255]],
];

// ---- colour ----

// Integer HSV -> RGB (h wraps at 256), into rgb[0..2].
const rgb = new Int32Array(3);
export function hsv(h, s, v) {
  h &= 255;
  const region = (h / 43) | 0, rem = (h - region * 43) * 6;
  const p = (v * (255 - s)) >> 8;
  const q = (v * (255 - ((s * rem) >> 8))) >> 8;
  const t = (v * (255 - ((s * (255 - rem)) >> 8))) >> 8;
  switch (region) {
    case 0: rgb[0] = v; rgb[1] = t; rgb[2] = p; break;
    case 1: rgb[0] = q; rgb[1] = v; rgb[2] = p; break;
    case 2: rgb[0] = p; rgb[1] = v; rgb[2] = t; break;
    case 3: rgb[0] = p; rgb[1] = q; rgb[2] = v; break;
    case 4: rgb[0] = t; rgb[1] = p; rgb[2] = v; break;
    default: rgb[0] = v; rgb[1] = p; rgb[2] = q;
  }
  return rgb;
}

// A colour times `gain` (the backlight), as one little-endian RGBA pixel. (In full 8 bits a
// channel: the board's panel shows 5 or 6, which at this size reads as bands.)
function pixel(r, g, b, gain) {
  if (gain < 1) { r = Math.round(r * gain); g = Math.round(g * gain); b = Math.round(b * gain); }
  return (0xFF000000 | b << 16 | g << 8 | r) >>> 0;
}

// The 256-entry colour table for a visualization in the given hue, into `lut` (Uint32Array).
const stopRGB = new Int32Array(8 * 3);
export function buildLut(viz, hue, lut, gain = 1) {
  const stops = STOPS[viz];
  if (!stops) {
    // 8 terraces getting lighter and less saturated, with a bright contour line at each step
    for (let i = 0; i < 256; i++) {
      const band = i >> 5, w = i & 31;
      const c = w < 2 ? hsv(hue + 16, 50, 255) : hsv(hue + band * 5, 230 - band * 20, 40 + band * 26);
      lut[i] = pixel(c[0], c[1], c[2], gain);
    }
    return lut;
  }
  const n = stops.length;
  for (let j = 0; j < n; j++) {
    const c = hsv(hue + stops[j][1], stops[j][2], stops[j][3]);
    stopRGB[j * 3] = c[0]; stopRGB[j * 3 + 1] = c[1]; stopRGB[j * 3 + 2] = c[2];
  }
  let j = 0;
  for (let i = 0; i < 256; i++) {
    while (j < n - 2 && i > stops[j + 1][0]) j++;
    const span = stops[j + 1][0] - stops[j][0], f = i - stops[j][0], a = j * 3, b = a + 3;
    lut[i] = pixel(
      stopRGB[a] + (((stopRGB[b] - stopRGB[a]) * f / span) | 0),
      stopRGB[a + 1] + (((stopRGB[b + 1] - stopRGB[a + 1]) * f / span) | 0),
      stopRGB[a + 2] + (((stopRGB[b + 2] - stopRGB[a + 2]) * f / span) | 0), gain);
  }
  return lut;
}

// ---- tables, built once ----

// 127 * sin, 4096 entries to the turn: the firmware's isin(a), a = 256 to the turn, is
// SF[(a * 16) & 4095], for any a, whole or not.
const SF = new Float32Array(4096);
for (let i = 0; i < 4096; i++) SF[i] = 127 * Math.sin(i * 2 * Math.PI / 4096);

// Distance from the centre (in half board pixels) and angle (256 to a turn), for every sample.
const polD = new Float32Array(NN), polA = new Float32Array(NN);
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const dx = 2 * (x - C) + 1, dy = 2 * (y - C) + 1;
    polD[y * N + x] = Math.sqrt(dx * dx + dy * dy) / R;
    polA[y * N + x] = (Math.atan2(dy, dx) * 128 / Math.PI + 256) % 256;
  }
}

const noiseT = new Uint8Array(256);
for (let i = 0, r = 12345; i < 256; i++) { r = (Math.imul(r, 1103515245) + 12345) >>> 0; noiseT[i] = (r >>> 16) & 255; }

const CELL = 40, CG = 14;
const threadProf = new Uint8Array([60, 140, 195, 230, 250, 255, 255, 250, 230, 195, 140, 60]);
// A thread's colour index across its 12 px (of the 16 px repeat; the rest is the gap), with
// a last entry repeated so a place between two can be read off
const threadH = new Float32Array(13), threadV = new Float32Array(13);
for (let i = 0; i < 13; i++) { const p = threadProf[i < 12 ? i : 11]; threadH[i] = 40 + p * 100 / 256; threadV[i] = 150 + p * 100 / 256; }

// scratch rows
const colT = new Float32Array(N), rowT = new Float32Array(N), diagT = new Float32Array(2 * N);
const topT = new Float32Array(N), ampT = new Float32Array(N);
const NBALL = 5;
const ballX = new Float32Array(NBALL), ballY = new Float32Array(NBALL), ballR = new Float32Array(NBALL), ballDy = new Float32Array(NBALL);
const cellX = new Float32Array(CG * CG), cellY = new Float32Array(CG * CG);
const pairA = new Int32Array(N / 2 + 1), pairB = new Int32Array(N / 2 + 1);
const fogCol = new Float32Array(17), fogA = new Float32Array(N), fogB = new Float32Array(N);

// ---- visualizations ----
// Each fills out[] (Uint8Array, N*N) with a colour-table index per sample (a value stored
// wraps at 256, as the firmware's bytes do). t = whole phase units; kq = 256 / zoom; kf turns
// a sample's place into board pixels scaled by the zoom, so features grow as zoom goes up.

function plasma(out, t, kq, zoom) {
  const k = 1 / (zoom * R), t2 = t >> 1;
  for (let x = 0; x < N; x++) colT[x] = SF[((x * 3 * k + t) * 16) & 4095];
  for (let y = 0; y < N; y++) rowT[y] = SF[((y * 2 * k - t) * 16) & 4095] + SF[((y * k / 2 + t2) * 16) & 4095];
  for (let i = 0; i < 2 * N; i++) diagT[i] = SF[((i * 2 * k + t2) * 16) & 4095];
  let o = 0;
  for (let y = 0; y < N; y++) {
    const r = rowT[y];
    for (let x = 0; x < N; x++) out[o++] = (colT[x] + r + diagT[x + y]) * 0.25 + t;
  }
}

// Glossy folds: one sine band, its coordinate warped by slower sines.
function silk(out, t, kq) {
  const kf = kq / (256 * R), th = t >> 1, tq = t >> 2;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const sy = y * kf, wy = SF[((sy * 2 - t) * 16) & 4095] * 0.5;
    for (let x = 0; x < N; x++) {
      const sx = x * kf;
      const a = sx * 2 + sy * 3 - t + wy + SF[((sx * 3 + th) * 16) & 4095] * 0.5 + SF[(((sx + sy) * 0.5 + tq) * 16) & 4095];
      out[o++] = SF[(a * 16) & 4095] + 128;
    }
  }
}

// Lava lamp: metaballs drifting on slow Lissajous paths.
function lava(out, t, kq) {
  for (let i = 0; i < NBALL; i++) {
    ballX[i] = C + SF[(((t >> 2) * (1 + i % 3) + i * 51) * 16) & 4095] * 68 / 128 * R;
    ballY[i] = C + SF[(((t >> 3) * (1 + i % 2) + i * 97 + 64) * 16) & 4095] * 72 / 128 * R;
    const r = (16 + i * 3) * 256 / kq * R;
    ballR[i] = r * r * 64;
  }
  let o = 0;
  for (let y = 0; y < N; y++) {
    for (let i = 0; i < NBALL; i++) ballDy[i] = (y - ballY[i]) * (y - ballY[i]) + R * R;
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let i = 0; i < NBALL; i++) { const dx = x - ballX[i]; s += ballR[i] / (dx * dx + ballDy[i]); }
      out[o++] = s > 127 ? 255 : s * 2;
    }
  }
}

// Two wandering sources sending out rings that interfere.
function ripples(out, t, kq) {
  const ax = C + SF[(((t >> 2) + 10) * 16) & 4095] * 60 / 128 * R, ay = C + SF[(((t >> 3) + 64) * 16) & 4095] * 64 / 128 * R;
  const bx = C + SF[(((t >> 2) * 2 + 140) * 16) & 4095] * 67 / 128 * R, by = C + SF[(((t >> 3) * 3 + 200) * 16) & 4095] * 68 / 128 * R;
  const m = kq * 10 / (256 * R) * 16, t2 = t * 2 * 16;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const day = (y - ay) * (y - ay), dby = (y - by) * (y - by);
    for (let x = 0; x < N; x++) {
      const d0 = Math.sqrt((x - ax) * (x - ax) + day), d1 = Math.sqrt((x - bx) * (x - bx) + dby);
      out[o++] = (SF[(d0 * m - t2) & 4095] + SF[(d1 * m - t2) & 4095]) * 0.5 + 128;
    }
  }
}

// Curtains rising from a bright, wavy lower edge and fading upward, with vertical rays.
function aurora(out, t, kq) {
  const kf = kq / (256 * R);
  for (let x = 0; x < N; x++) {
    const s = x * kf;
    topT[x] = 131 + SF[((s * 2 + (t >> 1)) * 16) & 4095] * 22 / 128 + SF[((s * 5 - t) * 16) & 4095] * 8 / 128;
    const a = 150 + SF[((s * 7 + t) * 16) & 4095] * 50 / 128 + SF[((s * 3 - (t >> 1) + 40) * 16) & 4095] * 50 / 128 + SF[((s * 19 + (t >> 2)) * 16) & 4095] * 25 / 128;
    ampT[x] = a < 0 ? 0 : a > 255 ? 255 : a;
  }
  let o = 0;
  for (let y = 0; y < N; y++) {
    const by = y / R;
    for (let x = 0; x < N; x++) {
      const dy = topT[x] - by;   // height above the curtain's lower edge, in board pixels
      const g = dy >= 0 ? 255 - dy * 2 : 255 + dy * 26;
      out[o++] = g > 0 ? ampT[x] * g * g / 65536 : 0;
    }
  }
}

// Flying down a twisting tube.
function tunnel(out, t, kq) {
  const k48 = kq * 48, t2 = t * 2;
  for (let o = 0; o < NN; o++) {
    const d = polD[o], ang = polA[o];
    out[o] = d >= 16 ? k48 / (d + 6) + t2 + ang + SF[((ang * 3 + t) * 16) & 4095] / 8 : 0;
  }
}

// Mirrored eight ways around the centre, like a kaleidoscope.
function kaleido(out, t, kq) {
  const kf = kq / (256 * R), th = t >> 1;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const ay = y >= C ? y - C : C - 1 - y;
    for (let x = 0; x < N; x++) {
      let fx = x >= C ? x - C : C - 1 - x, fy = ay;
      if (fx > fy) { const s = fx; fx = fy; fy = s; }
      const u = fx * kf, w = fy * kf;
      const v = SF[((u * 3 + t) * 16) & 4095] + SF[((w * 2 - t + SF[((u * 2 + th) * 16) & 4095] / 4) * 16) & 4095] + SF[((u * w / 16 + th) * 16) & 4095];
      out[o++] = v * 0.5 + t;
    }
  }
}

// A slow plasma read as a height map: terraces and contour lines.
function topo(out, t, kq) {
  const kf = kq / (256 * R), tq = t >> 2, te = t >> 3;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const sy = y * kf, ry = SF[((sy * 1.5 - tq) * 16) & 4095];
    for (let x = 0; x < N; x++) {
      const sx = x * kf;
      const v = SF[((sx * 2 + tq) * 16) & 4095] + ry + SF[((sx + sy + te) * 16) & 4095] + SF[(((sx - sy) * 1.5 + tq + 100) * 16) & 4095];
      out[o++] = v * 0.25 + 128;
    }
  }
}

// Petals: rings flowing out from the centre, bent by a slowly turning six-petal wave.
function bloom(out, t, kq) {
  const t2 = t * 2, tq = t >> 2, kd = kq / 64;
  for (let o = 0; o < NN; o++) {
    const petal = SF[((polA[o] * 6 + tq) * 16) & 4095] * 0.5;
    const ring = SF[((polD[o] * kd - t2 + petal) * 16) & 4095];
    out[o] = (ring + petal) * 170 / 256 + 128;
  }
}

// 70s stripes, melting and wobbling, in hard colour bands.
function groovy(out, t, kq) {
  const kf = kq / (256 * R), th = t >> 1;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const sy = y * kf, wy = SF[((sy * 2 + t) * 16) & 4095] * 0.5;
    for (let x = 0; x < N; x++) {
      const sx = x * kf;
      const w = sy * 2 + SF[((sx * 2 + wy - t) * 16) & 4095] * 0.5 + SF[((sx + sy + SF[((sx * 3 - th) * 16) & 4095] / 4 + th) * 16) & 4095] * 0.5;
      out[o++] = w - t * 2;
    }
  }
}

// A three-arm spiral that twists as it turns.
function swirl(out, t, kq) {
  const t3 = t * 3, kd = kq / 256;
  for (let o = 0; o < NN; o++) {
    const s = polD[o] * kd, twist = SF[((s / 2 - t) * 16) & 4095] / 4;
    out[o] = polA[o] * 3 + s * 2 + twist - t3;
  }
}

// Woven threads, over and under, swaying gently.
function weave(out, t, kq) {
  const kf = kq / (256 * R), te = t >> 3;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const sy = y * kf, wx = SF[((sy * 2 - t + 64) * 16) & 4095] / 16;
    for (let x = 0; x < N; x++) {
      const sx = x * kf;
      const yy = sy + SF[((sx * 2 + t) * 16) & 4095] / 16 + te, xx = sx + wx;
      const cy = Math.floor(yy / 16), cx = Math.floor(xx / 16);
      const hy = yy - cy * 16, vx = xx - cx * 16;
      const inH = hy < 12, inV = vx < 12;
      let idx = 8;
      if (inH && (!inV || ((cy + cx) & 1) === 0)) { const i = hy | 0; idx = threadH[i] + (threadH[i + 1] - threadH[i]) * (hy - i); }
      else if (inV) { const i = vx | 0; idx = threadV[i] + (threadV[i + 1] - threadV[i]) * (vx - i); }
      out[o++] = idx;
    }
  }
}

// A glowing web between points jittering on a grid.
function cells(out, t, kq) {
  const kf = kq / (256 * R);
  for (let j = 0; j < CG; j++) {
    for (let i = 0; i < CG; i++) {
      const h = (i * 73 + j * 151) & 255;
      cellX[j * CG + i] = (i - 1) * CELL + CELL / 2 + SF[(((t >> 2) + h) * 16) & 4095] * 14 / 128;
      cellY[j * CG + i] = (j - 1) * CELL + CELL / 2 + SF[(((t >> 2) * 2 + h * 3 + 64) * 16) & 4095] * 14 / 128;
    }
  }
  // The nearest-two search runs once per 2x2 block; each sample then measures its own
  // distance to those two points.
  let o = 0;
  for (let y = 0; y < N; y++) {
    const sy = y * kf;
    if ((y & 1) === 0) {
      const cj = ((sy / CELL) | 0) + 1;
      for (let x = 0; x < N; x += 2) {
        const sx = x * kf, ci = ((sx / CELL) | 0) + 1;
        let d1 = 1e30, d2 = 1e30, n1 = 0, n2 = 0;
        for (let r = 0; r < 3; r++) {   // own row first, then above and below
          let n = (cj + (r === 0 ? 0 : r === 1 ? -1 : 1)) * CG + ci - 1;
          for (const e = n + 3; n < e; n++) {
            const dx = sx - cellX[n], dy = sy - cellY[n], d = dx * dx + dy * dy;
            if (d < d1) { d2 = d1; n2 = n1; d1 = d; n1 = n; } else if (d < d2) { d2 = d; n2 = n; }
          }
        }
        pairA[x >> 1] = n1; pairB[x >> 1] = n2;
      }
    }
    for (let x = 0; x < N; x++) {
      const sx = x * kf, a = pairA[x >> 1], b = pairB[x >> 1];
      const ax = sx - cellX[a], ay = sy - cellY[a], bx = sx - cellX[b], by = sy - cellY[b];
      const da = ax * ax + ay * ay, db = bx * bx + by * by;
      const d1 = da < db ? da : db, d2 = da < db ? db : da;
      // distance to the edge between them, (d2 - d1) / (2 * spacing), in 1/8 px
      const px = cellX[a] - cellX[b], py = cellY[a] - cellY[b];
      const edge = (d2 - d1) * 8 / (2 * Math.sqrt(px * px + py * py) + 1);
      let inside = 20 + d1 / 8;
      if (inside > 130) inside = 130;
      const web = 255 - edge * 3;
      out[o++] = web > inside ? web : inside;
    }
  }
}

// One row of value noise on a 16x16 lattice with cells `cell` wide: blended down the
// lattice columns once for the row, then across for each sample.
function fogRow(row, y, x0, kf, cell) {
  const gy = y / cell, iy = Math.floor(gy), f = gy - iy, fy = f * f * (3 - 2 * f);
  const r0 = (iy & 15) * 16, r1 = ((iy + 1) & 15) * 16;
  for (let c = 0; c < 16; c++) fogCol[c] = noiseT[r0 + c] + (noiseT[r1 + c] - noiseT[r0 + c]) * fy;
  fogCol[16] = fogCol[0];
  for (let x = 0; x < N; x++) {
    const gx = (x * kf + x0) / cell, ix = Math.floor(gx), g = gx - ix, cx = ix & 15;
    row[x] = fogCol[cx] + (fogCol[cx + 1] - fogCol[cx]) * g * g * (3 - 2 * g);
  }
}

// Two layers of smooth noise drifting past each other.
function fog(out, t, kq) {
  const kf = kq / (256 * R);
  let o = 0;
  for (let y = 0; y < N; y++) {
    const sy = y * kf;
    fogRow(fogA, sy + (t >> 2), t >> 2, kf, 64);
    fogRow(fogB, sy + (t >> 3) + 100, -(t >> 1), kf, 32);
    for (let x = 0; x < N; x++) out[o++] = (fogA[x] * 2 + fogB[x]) / 3;
  }
}

// An op-art checkerboard, bulging and sliding, each square lit at one corner.
function wobble(out, t, kq) {
  const kf = kq / (256 * R), th = t >> 1;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const sy = y * kf, wu = SF[((sy * 2 + t) * 16) & 4095] / 8 + (t >> 2);
    for (let x = 0; x < N; x++) {
      const sx = x * kf;
      const u = sx + wu + SF[((sx + sy - th) * 16) & 4095] / 16;
      const v = sy + SF[((sx * 3 - t) * 16) & 4095] / 8 + SF[((sy - sx + th) * 16) & 4095] / 16 - (t >> 3);
      const cu = Math.floor(u / 32), cv = Math.floor(v / 32);
      const shade = (u - cu * 32 + v - cv * 32) * 2;
      out[o++] = (cu ^ cv) & 1 ? 128 + shade : 127 - shade;
    }
  }
}

// Halftone: a hex grid of dots, each sized by a slow plasma under it.
function dots(out, t, kq) {
  const SS = 11 * 256, half = SS / 2, rmax = half * 15 / 16, ks = kq / R, th = t >> 1;
  let o = 0;
  for (let y = 0; y < N; y++) {
    const Y = y * ks, row = (Y / SS) | 0, ly = Y - row * SS - half, ly2 = ly * ly;
    const shift = row & 1 ? half : 0, rowS = SF[((row * 7 - t) * 16) & 4095];
    for (let x = 0; x < N; x++) {
      const X = x * ks + shift, col = (X / SS) | 0, lx = X - col * SS - half;
      const f = 128 + (SF[((col * 9 + t) * 16) & 4095] + rowS + SF[(((col + row) * 5 + th) * 16) & 4095]) / 3;
      const rr = f * rmax / 256, d = lx * lx + ly2;
      let cov = (rr * rr - d) / (2 * rr + 1) / ks + 0.5;   // a soft edge one sample wide
      cov = cov < 0 ? 0 : cov > 1 ? 1 : cov;
      const fg = 70 + f * 185 / 256;
      out[o++] = 12 + cov * (fg - 12);
    }
  }
}

const DRAW = [plasma, silk, lava, ripples, aurora, tunnel, kaleido, topo, bloom, groovy, swirl, weave, cells, fog, wobble, dots];

// One frame of visualization `viz` into out (Uint8Array, N*N colour-table indices).
// phase: 0..4096; zoom: 0.4..3 (> 1 = bigger shapes).
export function draw(viz, out, phase, zoom) {
  DRAW[viz](out, phase | 0, Math.fround(256 / Math.fround(zoom)) | 0, zoom);
}
