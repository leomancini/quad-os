// AI Art Box: a touch version of the physical box (github: ai-art-box-firmware). Three
// 6-position rotary switches pick one of 6 x 6 x 6 generated pictures (scene x style x
// activity); a "screen" shows the picture and a 20 x 4 character LCD shows the mode line and
// the three labels. Left alone it becomes a screensaver that walks through all 216 in order,
// as the firmware does; any touch brings it back.
//
// The pictures are images/A-B-C.webp, 696 x 408 (the screen's own size). Only the one shown
// and its neighbours (one click of any knob away) are loaded; each is fetched and decoded off
// the main thread (createImageBitmap) and drawn to a 2D canvas, so the home-screen picture
// of the app copies across as it is.

const LABELS = [
  ['CROWDED SUBWAY', 'CITY SKYLINE SUNSET', 'BLIMPS OVER DESERT', 'ICE CREAM TRUCK', 'PEOPLE AT A DINER', 'FOGGY LIGHTHOUSE'],
  ['AMERICAN VINTAGE', 'AFRO-FUTURISTIC', 'FRENCH IMPRESSIONIST', 'TRADITIONAL CHINESE', 'SPACE-AGE POSTER', 'FILM NOIR'],
  ['READING A BOOK', 'WASHING DISHES', 'GARDENING', 'PICKING APPLES', 'PETTING A CAT', 'RIDING A BICYCLE'],
];
const NAMES = ['SCENE', 'STYLE', 'ACTIVITY'];
const MODE = { live: '*** INTER-ACTIVE ***', saver: '*** SCREEN-SAVER ***' };

const W = 720, H = 412;          // the screen, and every picture
const MODELS = [['dall-e', 'DALL-E 3'], ['nano-banana', 'NANO BANANA'], ['nano-banana-3', 'NANO BANANA 3']];   // the same 216 pictures, as made by each model
const IDLE_MS = 30000;           // untouched this long: screensaver (the box waits 5 minutes)
const CYCLE_MS = 4000;           // screensaver: one picture every this long, cut to like the box's (which holds 3 s)
const KEEP = 30;                 // decoded pictures kept (about 1.1 MB each)

// A knob: six positions spread evenly round the whole circle, 60 degrees apart, turning to
// the right; position 1 points straight up, and after 6 comes 1 again. What is drawn is the
// simulator's own model of the box's knob, in two pictures (knobs.webp, which
// tools/render-knobs.html makes): the round body, which stays still, and the pointer, which
// is turned over it by a transform, so the turning is the compositor's work and stays smooth
// whatever the page is busy with. An angle is degrees clockwise from up, counted on past 360.
const STEP = 60;
const detent = (n) => n * STEP;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---- the LCD: 20 x 4 cells of 5 x 8 dots, HD44780 style ----
const FONT = {
  A: '0e11111f111111', B: '1e11111e11111e', C: '0e11101010110e', D: '1c12111111121c', E: '1f10101e10101f',
  F: '1f10101e101010', G: '0e11101711110f', H: '1111111f111111', I: '0e04040404040e', J: '0702020202120c',
  K: '11121418141211', L: '1010101010101f', M: '111b1515111111', N: '11111915131111', O: '0e11111111110e',
  P: '1e11111e101010', Q: '0e11111115120d', R: '1e11111e141211', S: '0f10100e01011e', T: '1f040404040404',
  U: '1111111111110e', V: '11111111110a04', W: '1111111515150a', X: '11110a040a1111', Y: '1111110a040404',
  Z: '1f01020408101f', '-': '0000001f000000', '*': '0004150e150400', ':': '000c0c000c0c00',
  0: '0e11131519110e', 1: '040c040404040e', 2: '0e11010204081f', 3: '1f02040201110e', 4: '02060a121f0202',
  5: '1f101e0101110e', 6: '0608101e11110e', 7: '1f010204080808', 8: '0e11110e11110e', 9: '0e11110f01020c',
};
const COLS = 20, ROWS = 4;
const DOT = 3;                          // CSS px from one dot to the next
const CELL_W = 6 * DOT, CELL_H = 9 * DOT;   // 5 x 8 dots and a dot's gap
const LCD_PAD_X = 12, LCD_PAD_Y = 6;
const LCD_W = COLS * CELL_W - DOT + 2 * LCD_PAD_X;   // 381
const LCD_H = ROWS * CELL_H - DOT + 2 * LCD_PAD_Y;   // 117
const LCD_GROUND = '#000', LCD_OFF = '#161618', LCD_ON = '#f4f4f4';
const LCD_RES = 1;                      // solid dots, no gaps and no unlit cells: fine detail shimmers when the window scales

function makeLcd(canvas) {
  canvas.width = LCD_W * LCD_RES;
  canvas.height = LCD_H * LCD_RES;
  const ctx = canvas.getContext('2d', { alpha: false });
  let last = null;   // what it shows: asked for the same again, it is left alone
  const pitch = DOT * LCD_RES, size = pitch;
  const dots = (lines, lit) => {
    ctx.beginPath();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const glyph = lit ? FONT[(lines[r] || '')[c]] : null;
        if (lit && !glyph) continue;
        const x0 = (LCD_PAD_X + c * CELL_W) * LCD_RES, y0 = (LCD_PAD_Y + r * CELL_H) * LCD_RES;
        for (let y = 0; y < (lit ? 7 : 8); y++) {
          const bits = lit ? parseInt(glyph.substr(y * 2, 2), 16) : 31;
          for (let x = 0; x < 5; x++) if (bits & (16 >> x)) ctx.rect(x0 + x * pitch, y0 + y * pitch, size, size);
        }
      }
    }
    ctx.fill();
  };
  return (lines) => {
    const now = lines.join('\n');
    if (now === last) return;
    last = now;
    ctx.fillStyle = LCD_GROUND;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // every cell's own ground, a solid block (5 x 8 dots), whether or not a character is on it
    ctx.fillStyle = LCD_OFF;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        ctx.fillRect((LCD_PAD_X + c * CELL_W) * LCD_RES, (LCD_PAD_Y + r * CELL_H) * LCD_RES, 5 * pitch, 8 * pitch);
      }
    }
    ctx.fillStyle = LCD_ON;
    dots(lines, true);
  };
}

export default {
  id: 'artbox',
  name: 'AI Art Box',
  color: '#1c1c1e',   // the knobs' black

  mount(root, os) {
    const base = new URL('./images/', import.meta.url);
    // Nano Banana 3 unless another has been chosen. (The key was 'model' while DALL-E 3 was
    // the default: a new key, so a box left on the old default starts on the new one.)
    let model = MODELS.some(([id]) => id === os.store.get('engine')) ? os.store.get('engine') : 'nano-banana-3';
    const key = (p) => `${model}/${p.join('-')}`;
    const toIndex = (p) => p[0] * 36 + p[1] * 6 + p[2];
    const fromIndex = (i) => [Math.floor(i / 36) % 6, Math.floor(i / 6) % 6, i % 6];

    const saved = os.store.get('knobs', [0, 0, 0]);
    const pos = [0, 1, 2].map((i) => clamp(Math.round(Number(Array.isArray(saved) ? saved[i] : 0)) || 0, 0, 5));
    let mode = 'live';
    const turn = pos.slice();    // each knob's clicks, counted on round and round: pos is turn mod 6
    let shown = pos.slice();     // what the screen and the LCD show (differs from pos in the screensaver)
    let open = false;
    let timer = 0;

    // ---- DOM ----
    root.innerHTML = `
      <div class="ab">
        <div class="ab-screen">
          <canvas class="ab-pic" width="${W}" height="${H}"></canvas>
        </div>
        <div class="ab-knobs">${NAMES.map((name, k) => `
          <div class="ab-knob" data-k="${k}"><div class="ab-cap"><i></i></div></div>`).join('')}
        </div>
        <canvas class="ab-lcd"></canvas>
      </div>`;
    const $ = (sel) => root.querySelector(sel);
    const knobs = [...root.querySelectorAll('.ab-knob')];
    const caps = knobs.map((el) => el.querySelector('.ab-cap'));
    const drawLcd = makeLcd($('.ab-lcd'));

    // ---- pictures: fetched and decoded off the main thread, a few kept ----
    const cache = new Map();   // key -> { bmp, promise }, oldest first
    function load(p) {
      const k = key(p);
      let e = cache.get(k);
      if (e) { cache.delete(k); cache.set(k, e); return e; }   // used again: now the newest
      e = { bmp: null, promise: null };
      e.promise = fetch(new URL(`${k}.webp`, base))
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then((blob) => createImageBitmap(blob))
        .then((bmp) => {
          if (cache.get(k) === e) e.bmp = bmp; else bmp.close();
          return bmp;
        })
        .catch(() => { if (cache.get(k) === e) cache.delete(k); return null; });
      cache.set(k, e);
      const keep = new Set([key(pos), key(shown)]);
      for (const [old, entry] of cache) {
        if (cache.size <= KEEP) break;
        if (keep.has(old) || !entry.bmp) continue;
        entry.bmp.close();
        cache.delete(old);
      }
      return e;
    }
    // The pictures one click of any knob away from p; with `along`, that knob's whole scale.
    function preload(p, along = -1) {
      for (let k = 0; k < 3; k++) {
        for (let v = 0; v < 6; v++) {
          if (v === p[k] || (k !== along && Math.abs(v - p[k]) > 1)) continue;
          const q = p.slice(); q[k] = v; load(q);
        }
      }
    }

    // ---- the screen: one canvas, opaque, that each picture is drawn straight onto ----
    const picCtx = root.querySelector('.ab-pic').getContext('2d', { alpha: false });
    let wanted = '';
    function paint(bmp) {
      picCtx.drawImage(bmp, 0, 0, W, H);
    }
    let flash = null, flashTimer = 0;   // the model's name, in place of the mode line for a moment
    let woke = false;                   // this touch woke the screensaver: it does nothing else
    function readout() {
      drawLcd([flash ?? MODE[mode], LABELS[0][shown[0]], LABELS[1][shown[1]], LABELS[2][shown[2]]]);
    }
    // Show picture p. The LCD changes at once, as the box's does; the picture as soon as it
    // is decoded (already, if it was a neighbour).
    function show(p, fade = 0) {
      shown = p.slice();
      const k = wanted = key(p);
      readout();
      const e = load(p);
      if (e.bmp) { paint(e.bmp, fade); return Promise.resolve(); }
      // Arriving while the app is closed (at start-up): the home screen's picture of it was
      // taken with an empty screen, so have it taken again.
      return e.promise.then((bmp) => { if (bmp && wanted === k) { paint(bmp, fade); if (!open) os.picture?.(); } });
    }

    // ---- modes ----
    function arm() {
      clearTimeout(timer);
      if (open) timer = setTimeout(mode === 'live' ? sleep : next, mode === 'live' ? IDLE_MS : CYCLE_MS);
    }
    function sleep() {
      mode = 'saver';
      readout();
      load(fromIndex(toIndex(shown) + 1));
      arm();
    }
    function next() {
      const p = fromIndex(toIndex(shown) + 1);
      load(fromIndex(toIndex(p) + 1));   // and have the one after ready
      show(p).then(() => { if (open && mode === 'saver') arm(); });
    }
    function wake() {
      woke = mode === 'saver';
      if (mode === 'saver') {
        mode = 'live';
        show(pos);
      }
      arm();
    }

    // ---- knobs ----
    // Show knob k at an angle: at once, or running there over ms.
    const hands = caps.map((c) => c.firstElementChild);
    function turnCap(k, angle, ms) {
      hands[k].style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.9,.3,1)` : 'none';
      hands[k].style.transform = `rotate(${angle.toFixed(1)}deg)`;
    }
    // Turn knob k one click, to the right (1) or back (-1). Past 6 is 1 again, and before 1 is 6.
    function click1(k, dir) {
      turn[k] += dir;
      pos[k] = ((turn[k] % 6) + 6) % 6;
      os.store.set('knobs', pos);
      show(pos);
      preload(pos, k);
      return true;
    }

    // A tap on a knob turns it on one position. There is no dragging it round: a finger that
    // moves off is doing something else (swiping the app shut, say) and turns nothing.
    knobs.forEach((el, k) => {
      let down = null;
      el.addEventListener('pointerdown', (e) => {
        down = { id: e.pointerId, x: e.clientX, y: e.clientY };
        preload(pos, k);
      });
      el.addEventListener('pointerup', (e) => {
        if (!down || e.pointerId !== down.id) return;
        const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 24 * (os.scale() || 1);
        down = null;
        if (!still) return;
        click1(k, 1);
        turnCap(k, detent(turn[k]), 180);
      });
      el.addEventListener('pointercancel', () => { down = null; });
      turnCap(k, detent(turn[k]), 0);
    });

    // ---- the model: tap the LCD for the next one. Its top line names it for a moment, then
    // goes back to the mode. ----
    const screenEl = $('.ab-lcd');
    let tapAt = null;
    screenEl.addEventListener('pointerdown', (e) => { tapAt = woke ? null : { x: e.clientX, y: e.clientY }; });
    screenEl.addEventListener('pointerup', (e) => {
      const tapped = tapAt && Math.hypot(e.clientX - tapAt.x, e.clientY - tapAt.y) < 30 * (os.scale() || 1);
      tapAt = null;
      if (!tapped) return;
      const at = MODELS.findIndex(([id]) => id === model);
      const [id, label] = MODELS[(at + 1) % MODELS.length];
      model = id;
      os.store.set('engine', model);
      const pad = Math.max(0, Math.floor((20 - label.length) / 2));
      flash = ' '.repeat(pad) + label;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => { flash = null; readout(); }, 1600);
      show(pos);
      preload(pos);
    });

    // Any touch, anywhere, is somebody at the box. (Capture: before a knob acts on it.)
    root.addEventListener('pointerdown', wake, true);

    // The first frame, for the home screen: the LCD, and the one picture the knobs point at.
    picCtx.fillStyle = '#0c0c0c';
    picCtx.fillRect(0, 0, W, H);
    show(pos);

    return {
      show() {
        open = true;
        mode = 'live';
        show(pos);
        preload(pos);
        arm();
      },
      hide() {
        open = false;
        clearTimeout(timer);
        clearTimeout(flashTimer);
        flash = null;
        // Left as the knobs say, so the home-screen picture matches them.
        if (mode !== 'live' || key(shown) !== key(pos)) { mode = 'live'; show(pos); } else readout();
        for (let k = 0; k < 3; k++) turnCap(k, detent(turn[k]), 0);
      },
    };
  },
};
