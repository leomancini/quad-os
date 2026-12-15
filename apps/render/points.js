// Nodes that make sets of points: Scatter lays them down, Advect carries them along a
// picture, and Grain pack is a pile of sprung discs that also reports the loads on each.
// A set is { count, data } with four numbers a point: x, y (image space, 0..1), radius
// (short edges) and a value (0..1).
import { clamp, hash, num, pick, flag } from './glsl.js';

export const MAX_POINTS = 16384;

// ---- reading a picture input as a grid of brightness ----
function lumaGrid(e, key, across) {
  const version = e.version(key);
  if (version < 0) return null;
  const grids = e.state.grids ?? (e.state.grids = {});
  const w = Math.max(2, Math.round(across * e.aspect[0]));
  const h = Math.max(2, Math.round(across * e.aspect[1]));
  const had = grids[key];
  if (had && had.version === version && had.grid.w === w && had.grid.h === h) return had.grid;
  const rgba = e.sample(key, w, h);
  if (!rgba) return null;
  const v = had && had.grid.v.length === w * h ? had.grid.v : new Float32Array(w * h);
  for (let i = 0, s = 0; i < v.length; i++, s += 4) {
    v[i] = 0.2126 * rgba[s] + 0.7152 * rgba[s + 1] + 0.0722 * rgba[s + 2];
  }
  grids[key] = { version, grid: { w, h, v } };
  return grids[key].grid;
}

function gridAt(grid, x, y) {
  const fx = clamp(x * grid.w - 0.5, 0, grid.w - 1);
  const fy = clamp(y * grid.h - 0.5, 0, grid.h - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, grid.w - 1), y1 = Math.min(y0 + 1, grid.h - 1);
  const tx = fx - x0, ty = fy - y0;
  const a = grid.v[y0 * grid.w + x0], b = grid.v[y0 * grid.w + x1];
  const c = grid.v[y1 * grid.w + x0], d = grid.v[y1 * grid.w + x1];
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

// ---- Scatter ----
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

function layout(kind, asked, jitter, seed, [aw, ah]) {
  const count = clamp(Math.round(asked), 0, MAX_POINTS);
  if (kind === 'grid' || kind === 'hex') {
    const squash = kind === 'hex' ? Math.sqrt(3) / 2 : 1;
    const cols = Math.max(1, Math.round(Math.sqrt(count * aw * squash / ah)));
    const rows = Math.max(1, Math.round(count / cols));
    const at = new Float32Array(cols * rows * 2);
    let o = 0;
    for (let r = 0; r < rows; r++) {
      const shift = kind === 'hex' && r % 2 ? 0.5 : 0;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        let x = (c + 0.5 + shift + (hash(i * 2, seed) - 0.5) * jitter) / cols;
        if (x >= 1) x -= 1;
        at[o++] = x;
        at[o++] = (r + 0.5 + (hash(i * 2 + 1, seed) - 0.5) * jitter) / rows;
      }
    }
    return at;
  }
  if (kind === 'spiral') {
    const reach = 0.5 * Math.hypot(aw, ah);
    const tries = Math.round(count * Math.PI * reach * reach / (aw * ah));
    const at = new Float32Array(count * 2);
    let o = 0;
    for (let i = 0; i < tries && o < at.length; i++) {
      const r = reach * Math.sqrt((i + 0.5) / tries);
      const a = i * GOLDEN + (hash(i, seed) - 0.5) * jitter * 2;
      const x = 0.5 + r * Math.cos(a) / aw, y = 0.5 + r * Math.sin(a) / ah;
      if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
      at[o++] = x;
      at[o++] = y;
    }
    return at.subarray(0, o);
  }
  const at = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    at[i * 2] = hash(i * 2, seed);
    at[i * 2 + 1] = hash(i * 2 + 1, seed);
  }
  return at;
}

const scatter = {
  type: 'scatter',
  inputs: [{ key: 'map', type: 'field' }],
  output: 'points',
  params: [
    num('count', 1, MAX_POINTS, 600),
    pick('layout', 'random', ['random', 'grid', 'hex', 'spiral']),
    num('jitter', 0, 1, 0),
    num('size', 0.5, 200, 6),
    num('vary', 0, 1, 0),
    num('thin', 0, 1, 1),
    num('swell', 0, 1, 0),
    pick('carry', 'random', ['random', 'map', 'order']),
    num('seed', 0, 999, 1),
  ],
  points(e) {
    const p = e.params, seed = p.seed;
    const at = layout(p.layout, p.count, p.jitter, seed, e.aspect);
    const n = at.length / 2;
    const map = lumaGrid(e, 'map', 128);
    const thin = map ? p.thin : 0, swell = map ? p.swell : 0;
    const st = e.state;
    if (!st.data || st.data.length < n * 4) st.data = new Float32Array(Math.max(n * 4, 1024));
    const data = st.data;
    let kept = 0;
    for (let i = 0; i < n; i++) {
      const x = at[i * 2], y = at[i * 2 + 1];
      const light = map ? clamp(gridAt(map, x, y), 0, 1) : 1;
      if (thin > 0 && hash(i * 3, seed + 101) >= 1 - thin * (1 - light)) continue;
      let r = p.size / 1000 * (1 - p.vary * hash(i * 3 + 1, seed + 101));
      r *= 1 - swell * (1 - light);
      const value = p.carry === 'map' ? light
        : p.carry === 'order' ? (n > 1 ? i / (n - 1) : 0)
        : hash(i * 3 + 2, seed + 101);
      const o = kept * 4;
      data[o] = x;
      data[o + 1] = y;
      data[o + 2] = r;
      data[o + 3] = value;
      kept++;
    }
    return { count: kept, data };
  },
};

// ---- Advect ----
// The way to go at each cell of the flow picture.
function flowField(grid, mode, [aw, ah], vx, vy) {
  const { w, h, v } = grid;
  const cw = aw / w, ch = ah / h;
  for (let y = 0; y < h; y++) {
    const up = Math.max(y - 1, 0), down = Math.min(y + 1, h - 1);
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mode === 'direction') {
        const a = v[i] * Math.PI * 2;
        vx[i] = Math.cos(a);
        vy[i] = Math.sin(a);
        continue;
      }
      const left = Math.max(x - 1, 0), right = Math.min(x + 1, w - 1);
      const gx = (v[y * w + right] - v[y * w + left]) / ((right - left) * cw);
      const gy = (v[down * w + x] - v[up * w + x]) / ((down - up) * ch);
      const k = 1 / (Math.hypot(gx, gy) + 0.25);
      if (mode === 'uphill') { vx[i] = gx * k; vy[i] = gy * k; }
      else if (mode === 'downhill') { vx[i] = -gx * k; vy[i] = -gy * k; }
      else { vx[i] = -gy * k; vy[i] = gx * k; }
    }
  }
}

const advect = {
  type: 'advect',
  inputs: [{ key: 'points', type: 'points' }, { key: 'flow', type: 'field' }],
  output: 'points',
  live: true,
  params: [
    pick('mode', 'around', ['around', 'downhill', 'uphill', 'direction']),
    num('speed', -1, 1, 0.15),
    num('life', 0, 30, 4),
    flag('fade', true),
  ],
  points(e) {
    const from = e.points('points');
    if (!from || from.count === 0) return { count: 0, data: new Float32Array(0) };
    const p = e.params, st = e.state;
    const n = Math.min(from.count, MAX_POINTS);
    if (st.n !== n || !st.pos) {
      st.n = n;
      st.pos = new Float32Array(n * 2);
      st.age = new Float32Array(n);
      st.data = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        st.pos[i * 2] = from.data[i * 4];
        st.pos[i * 2 + 1] = from.data[i * 4 + 1];
        st.age[i] = hash(i, 77);
      }
    }
    const { pos, age, data } = st;
    const grid = lumaGrid(e, 'flow', 96);
    if (grid) {
      const version = e.version('flow'), cells = grid.w * grid.h;
      if (st.flowVersion !== version || st.mode !== p.mode || st.gw !== grid.w || st.gh !== grid.h || !st.vx) {
        if (!st.vx || st.vx.length !== cells) {
          st.vx = new Float32Array(cells);
          st.vy = new Float32Array(cells);
        }
        flowField(grid, p.mode, e.aspect, st.vx, st.vy);
        st.flowVersion = version;
        st.mode = p.mode;
        st.gw = grid.w;
        st.gh = grid.h;
      }
    }
    const fx = grid ? { w: grid.w, h: grid.h, v: st.vx } : null;
    const fy = grid ? { w: grid.w, h: grid.h, v: st.vy } : null;
    const [aw, ah] = e.aspect;
    const move = p.speed * e.dt;
    const aged = p.life > 0 ? e.dt / p.life : 0;
    const fade = p.fade && p.life > 0;
    for (let i = 0; i < n; i++) {
      let x = pos[i * 2], y = pos[i * 2 + 1];
      if (e.steps > 0) {
        // With no flow picture the points circle the middle.
        const dx = fx ? gridAt(fx, x, y) : -(y - 0.5) * ah * 2;
        const dy = fy ? gridAt(fy, x, y) : (x - 0.5) * aw * 2;
        x += dx * move / aw;
        y += dy * move / ah;
        age[i] += aged;
        if (age[i] >= 1 || x < 0 || x > 1 || y < 0 || y > 1) {
          x = from.data[i * 4];
          y = from.data[i * 4 + 1];
          age[i] = age[i] >= 1 ? age[i] - Math.floor(age[i]) : 0;
        }
        pos[i * 2] = x;
        pos[i * 2 + 1] = y;
      }
      const o = i * 4;
      data[o] = x;
      data[o + 1] = y;
      data[o + 2] = from.data[o + 2];
      data[o + 3] = fade ? from.data[o + 3] * Math.sin(Math.PI * Math.min(1, age[i])) : from.data[o + 3];
    }
    return { count: n, data };
  },
};

// ---- Grain pack ----
const STIFF = 2e4;        // spring constant of a contact
export const LOADS = 12;  // contacts remembered per disc
const DAMPING = 0.4;
const FRICTION = 0.3;
const DRAG = 0.8;
const TOP_SPEED = 6;
const UNIT_RADIUS = 0.05; // a disc this big has mass 1
const MAX_SUBSTEPS = 40;
const GRID = 96;
const MAX_GRAINS = 1200;

function shuffler(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 1831565813) >>> 0;
    let n = t;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

// Discs in a box w by h, half of them larger, pushing on each other and on the walls.
class Pack {
  constructor(max) {
    this.max = max;
    this.n = 0;
    this.w = 1;
    this.h = 1;
    this.r0 = 0;
    this.ratio = 1.4;
    const f = () => new Float32Array(max);
    this.x = f(); this.y = f(); this.vx = f(); this.vy = f(); this.fx = f(); this.fy = f();
    this.rad = f(); this.mass = f();
    this.big = new Uint8Array(max);
    // The contacts on each disc: where, and the force there.
    this.cN = new Uint8Array(max);
    this.cX = new Float32Array(max * LOADS);
    this.cY = new Float32Array(max * LOADS);
    this.cFx = new Float32Array(max * LOADS);
    this.cFy = new Float32Array(max * LOADS);
    this.cellOf = new Int32Array(max);
    this.cellStart = new Int32Array(GRID * GRID + 1);
    this.cellFill = new Int32Array(GRID * GRID);
    this.cellItems = new Int32Array(max);
    this.gridW = 1;
    this.gridH = 1;
  }

  seed(count, seed, w, h) {
    this.n = clamp(Math.round(count), 0, this.max);
    this.w = w;
    this.h = h;
    const roll = shuffler(seed);
    for (let i = 0; i < this.n; i++) {
      this.x[i] = w * (0.06 + 0.88 * roll());
      this.y[i] = h * (0.06 + 0.88 * roll());
      this.vx[i] = 0;
      this.vy[i] = 0;
      this.big[i] = i & 1;
      this.cN[i] = 0;
    }
    this.r0 = 0;
  }

  // Ease the discs toward the size that covers `packing` of the box.
  setSize(dt, packing, ratio) {
    const n = this.n, big = n >> 1, small = n - big;
    this.ratio += (ratio - this.ratio) * Math.min(1, 4 * dt);
    const k = this.ratio;
    const want = Math.sqrt(packing * this.w * this.h / (Math.PI * (small + big * k * k)));
    if (this.r0 === 0) this.r0 = 0.3 * want;
    this.r0 = clamp(want, this.r0 * (1 - 2 * dt), this.r0 * (1 + 0.5 * dt));
    for (let i = 0; i < n; i++) {
      const r = this.big[i] ? this.r0 * k : this.r0;
      this.rad[i] = r;
      this.mass[i] = (r / UNIT_RADIUS) ** 2;
    }
  }

  advance(dt, env) {
    if (this.n === 0 || this.r0 <= 0 || dt <= 0) return;
    const lightest = (this.r0 / UNIT_RADIUS) ** 2;
    const rate = Math.sqrt(6 * STIFF / lightest);
    const sub = clamp(Math.ceil(dt * rate / 0.5), 1, MAX_SUBSTEPS);
    for (let i = 0; i < sub; i++) this.step(dt / sub, env);
  }

  touch(i, x, y, fx, fy) {
    const k = this.cN[i];
    if (k >= LOADS) return;
    const o = i * LOADS + k;
    this.cX[o] = x;
    this.cY[o] = y;
    this.cFx[o] = fx;
    this.cFy[o] = fy;
    this.cN[i] = k + 1;
  }

  // Sort the discs into a grid of cells no smaller than the largest disc.
  bin() {
    const { n, x, y, cellOf, cellStart, cellFill, cellItems } = this;
    let largest = 0;
    for (let i = 0; i < n; i++) if (this.rad[i] > largest) largest = this.rad[i];
    const size = Math.max(2 * largest, Math.sqrt(this.w * this.h / (4 * n + 1)), 1e-6);
    const gw = clamp(Math.floor(this.w / size), 1, GRID);
    const gh = clamp(Math.floor(this.h / size), 1, GRID);
    this.gridW = gw;
    this.gridH = gh;
    const cells = gw * gh, sx = gw / this.w, sy = gh / this.h;
    for (let c = 0; c <= cells; c++) cellStart[c] = 0;
    for (let i = 0; i < n; i++) {
      const cx = clamp(Math.floor(x[i] * sx), 0, gw - 1);
      const cy = clamp(Math.floor(y[i] * sy), 0, gh - 1);
      const c = cy * gw + cx;
      cellOf[i] = c;
      cellStart[c + 1]++;
    }
    for (let c = 0; c < cells; c++) {
      cellStart[c + 1] += cellStart[c];
      cellFill[c] = cellStart[c];
    }
    for (let i = 0; i < n; i++) cellItems[cellFill[cellOf[i]]++] = i;
  }

  step(dt, env) {
    const { n, x, y, vx, vy, fx, fy, rad, mass, cN, cellOf, cellStart, cellItems } = this;
    const W = this.w, H = this.h;
    for (let i = 0; i < n; i++) {
      fx[i] = mass[i] * env.gx;
      fy[i] = mass[i] * env.gy;
      cN[i] = 0;
    }
    this.bin();
    const gw = this.gridW, gh = this.gridH;

    // Disc against disc.
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], ri = rad[i], mi = mass[i];
      const cell = cellOf[i], cx = cell % gw, cy = (cell - cx) / gw;
      const x0 = cx > 0 ? cx - 1 : 0, x1 = cx < gw - 1 ? cx + 1 : cx;
      const y0 = cy > 0 ? cy - 1 : 0, y1 = cy < gh - 1 ? cy + 1 : cy;
      for (let row = y0; row <= y1; row++) {
        const end = cellStart[row * gw + x1 + 1];
        for (let k = cellStart[row * gw + x0]; k < end; k++) {
          const j = cellItems[k];
          if (j <= i) continue;
          const reach = ri + rad[j], dx = x[j] - xi;
          if (dx >= reach || dx <= -reach) continue;
          const dy = y[j] - yi, d2 = dx * dx + dy * dy;
          if (d2 >= reach * reach) continue;
          const d = Math.sqrt(d2) || 1e-9, nx = dx / d, ny = dy / d;
          const mj = mass[j], damp = 2 * DAMPING * Math.sqrt(STIFF * mi * mj / (mi + mj));
          const rvx = vx[j] - vx[i], rvy = vy[j] - vy[i];
          const push = STIFF * (reach - d) - damp * (rvx * nx + rvy * ny);
          if (push <= 0) continue;
          const rub = clamp(-damp * (rvy * nx - rvx * ny), -FRICTION * push, FRICTION * push);
          const px = push * nx - rub * ny, py = push * ny + rub * nx;
          fx[j] += px; fy[j] += py;
          fx[i] -= px; fy[i] -= py;
          this.touch(i, xi + nx * ri, yi + ny * ri, -px, -py);
          this.touch(j, x[j] - nx * rad[j], y[j] - ny * rad[j], px, py);
        }
      }
    }

    // Disc against the walls, the piston (the top wall) and the probe.
    const top = env.top;
    for (let i = 0; i < n; i++) {
      const r = rad[i], damp = 2 * DAMPING * Math.sqrt(STIFF * mass[i]);
      let f = STIFF * (r - x[i]) - damp * vx[i];
      if (r - x[i] > 0 && f > 0) { fx[i] += f; this.touch(i, x[i] - r, y[i], f, 0); }
      f = STIFF * (x[i] + r - W) + damp * vx[i];
      if (x[i] + r - W > 0 && f > 0) { fx[i] -= f; this.touch(i, x[i] + r, y[i], -f, 0); }
      f = STIFF * (top + r - y[i]) - damp * vy[i];
      if (top + r - y[i] > 0 && f > 0) { fy[i] += f; this.touch(i, x[i], y[i] - r, 0, f); }
      f = STIFF * (y[i] + r - H) + damp * vy[i];
      if (y[i] + r - H > 0 && f > 0) { fy[i] -= f; this.touch(i, x[i], y[i] + r, 0, -f); }
      if (env.probeOn) {
        const dx = x[i] - env.probeX, dy = y[i] - env.probeY, reach = r + env.probeR;
        const d2 = dx * dx + dy * dy;
        if (d2 < reach * reach) {
          const d = Math.sqrt(d2) || 1e-9, nx = dx / d, ny = dy / d;
          f = STIFF * (reach - d) - damp * (vx[i] * nx + vy[i] * ny);
          if (f > 0) {
            fx[i] += f * nx;
            fy[i] += f * ny;
            this.touch(i, x[i] - nx * r, y[i] - ny * r, f * nx, f * ny);
          }
        }
      }
    }

    const keep = 1 - DRAG * dt;
    for (let i = 0; i < n; i++) {
      let ax = (vx[i] + fx[i] / mass[i] * dt) * keep;
      let ay = (vy[i] + fy[i] / mass[i] * dt) * keep;
      const speed2 = ax * ax + ay * ay;
      if (speed2 > TOP_SPEED * TOP_SPEED) {
        const k = TOP_SPEED / Math.sqrt(speed2);
        ax *= k;
        ay *= k;
      }
      vx[i] = ax;
      vy[i] = ay;
      x[i] += ax * dt;
      y[i] += ay * dt;
    }
  }
}

const grains = {
  type: 'grains',
  inputs: [],
  output: 'points',
  live: true,
  params: [
    num('count', 12, MAX_GRAINS, 96),
    num('packing', 0.4, 0.92, 0.8),
    num('ratio', 1, 1.8, 1.4),
    num('gravity', 0, 3, 1),
    num('tilt', -180, 180, 0, true),
    num('piston', 0, 0.45, 0),
    pick('drive', 'off', ['off', 'breathe', 'tumble']),
    pick('probe', 'none', ['none', 'held', 'stir']),
    num('speed', 0.1, 4, 1),
    num('probeSize', 0, 250, 80),
    num('px', 0, 1, 0.5),
    num('py', 0, 1, 0.6),
    num('seed', 0, 999, 1),
  ],
  points(e) {
    const p = e.params, st = e.state, [aw, ah] = e.aspect;
    const count = clamp(Math.round(p.count), 1, MAX_GRAINS);
    const probeR = p.probeSize / 1000;
    const probeOn = p.probe !== 'none' && probeR > 0;

    // A new count, seed or frame shape starts the pack over.
    const key = `${count}|${p.seed}|${aw.toFixed(4)}:${ah.toFixed(4)}`;
    if (!st.pack || st.key !== key) {
      st.pack = st.pack ?? new Pack(MAX_GRAINS);
      st.pack.seed(count, p.seed + 1, aw, ah);
      st.pack.ratio = p.ratio;
      st.pack.setSize(0, p.packing, p.ratio);
      st.key = key;
      st.top = 0;
      st.spin = 0;
      st.phase = 0;
      st.mean = 0;
    }
    const pack = st.pack;
    const env = st.env ?? (st.env = { gx: 0, gy: 1, top: 0, probeX: 0, probeY: 0, probeR: 0, probeOn: false });
    const placeProbe = () => {
      const stir = p.probe === 'stir';
      env.probeOn = probeOn;
      env.probeR = probeR;
      env.probeX = aw * (stir ? 0.5 + 0.33 * Math.sin(st.phase * 0.53) : p.px);
      env.probeY = ah * (stir ? 0.56 + 0.3 * Math.sin(st.phase * 0.81 + 1.3) : p.py);
    };
    placeProbe();

    const dt = e.steps > 0 ? e.dt / e.steps : 0;
    for (let s = 0; s < e.steps; s++) {
      st.phase += dt * p.speed;
      const breathe = p.drive === 'breathe' ? 0.012 * Math.sin(st.phase * 0.9) : 0;
      pack.setSize(dt, p.packing + breathe, p.ratio);
      if (p.drive === 'tumble') st.spin += 0.35 * p.speed * dt;
      const down = p.tilt * Math.PI / 180 + st.spin;
      env.gx = -Math.sin(down) * p.gravity;
      env.gy = Math.cos(down) * p.gravity;
      st.top += clamp(p.piston - st.top, -0.25 * dt, 0.25 * dt);
      env.top = st.top * ah;
      placeProbe();
      pack.advance(dt, env);
    }

    const n = pack.n;
    const data = st.data ?? (st.data = new Float32Array((MAX_GRAINS + 1) * 4));
    const loads = st.loads ?? (st.loads = new Float32Array((MAX_GRAINS + 1) * LOADS * 4));
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const r = pack.rad[i], base = i * LOADS, touching = pack.cN[i];
      let load = 0;
      for (let k = 0; k < LOADS; k++) {
        const o = (base + k) * 4;
        if (k < touching) {
          const fx = pack.cFx[base + k] / STIFF, fy = pack.cFy[base + k] / STIFF;
          loads[o] = pack.cX[base + k] / aw;
          loads[o + 1] = pack.cY[base + k] / ah;
          loads[o + 2] = fx;
          loads[o + 3] = fy;
          load += Math.hypot(fx, fy);
        } else {
          loads[o] = loads[o + 1] = loads[o + 2] = loads[o + 3] = 0;
        }
      }
      load = r > 0 ? load / r : 0;
      sum += load;
      const o = i * 4;
      data[o] = pack.x[i] / aw;
      data[o + 1] = pack.y[i] / ah;
      data[o + 2] = r;
      data[o + 3] = load;
    }
    // Each grain's value is its load against three times the average.
    const mean = n > 0 ? sum / n : 0;
    st.mean = st.mean ? st.mean + (mean - st.mean) * Math.min(1, 2 * e.dt) : mean;
    const gain = 1 / (3 * Math.max(st.mean, 1e-4));
    for (let i = 0; i < n; i++) data[i * 4 + 3] = Math.min(1, data[i * 4 + 3] * gain);

    // The probe goes out as the last point of the set.
    if (probeOn) {
      const o = n * 4;
      data[o] = env.probeX / aw;
      data[o + 1] = env.probeY / ah;
      data[o + 2] = probeR;
      data[o + 3] = 0;
      loads.fill(0, n * LOADS * 4, (n + 1) * LOADS * 4);
    }
    return { count: n + (probeOn ? 1 : 0), data, loads: { per: LOADS, data: loads } };
  },
};

export default [scatter, advect, grains];
