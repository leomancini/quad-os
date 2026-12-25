// Soft: the Soft board's sixteen visualizations (github: soft-electronics-002), with its
// controller app's controls, made for the square. One pattern at a time, filling the square; a sideways swipe slides to the next or the one before, as in the
// controller app's carousel, round and round, and so does a tap on its left or right quarter.
// A tap on the middle brings up the controls
// under it: the row of cards steps back to square previews, the live one in the middle with
// its neighbours showing at either side, still swiped the same way, over the name and the
// colour, speed, scale and brightness. Another tap, or half a minute left alone, puts them away.
//
// engine.js is the firmware's drawing code worked out finer, on a 360x360 field
// (twice the board's detail each way), scaled up by the compositor. One frame
// is one pass over 129,600 samples into an ImageData, capped at ~30 a second, and nothing is
// drawn while the app is closed or the speed is 0. The middle card is live; with the controls
// up the one on each side of it moves too, drawn by turns on the frames between; the ones
// beyond are stills of their patterns, painted one a frame when they are needed.
import { N, NAMES, PHASE_WRAP, buildLut, draw, hsv } from './engine.js';
import { nav } from '../lib/nav.js';

const NVIZ = NAMES.length;
const HUE_TOP = 232;        // hue wraps at 256 (back to red); the range stops at pink
const FRAME_MS = 33;        // the board's frame time: phase advances 2 * speed per 33 ms
const PITCH = 756;          // px from one card to the next: its 720 and the 36 between (app.css)
const SLIDE_MS = 280;       // the slide to the next card, or back, once the finger lifts
const IDLE_MS = 30000;      // controls left alone this long step aside again
const SMALL = 418 / 720;     // the row's scale with the controls up (app.css)
const TRACK = 337;          // a slider's length, px (app.css)
const KNOB = 36;            // its round handle's width, px (app.css)

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const DEFAULTS = { viz: 0, hue: 190, speed: 1, zoom: 1, brightness: 255 };

// The four sliders, in the controller app's order. `step` is what a value snaps to.
const SLIDERS = [
  { key: 'hue', label: 'Colour', min: 0, max: HUE_TOP, step: 1, text: (v) => `${Math.round(v * 360 / 256)}°` },
  { key: 'speed', label: 'Speed', min: 0, max: 4, step: 0.05, text: (v) => (v === 0 ? 'Paused' : `${v.toFixed(2)}×`) },
  { key: 'zoom', label: 'Scale', min: 0.4, max: 3, step: 0.05, text: (v) => `${v.toFixed(2)}×` },
  { key: 'brightness', label: 'Brightness', min: 5, max: 255, step: 1, text: (v) => `${Math.round(v / 255 * 100)}%` },
];

const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

export default {
  id: 'soft',
  name: 'Soft Electronics',
  color: '#6c00ff',   // the board's default hue (190)

  mount(root, os) {
    const saved = os.store.get('cfg', {}) || {};
    const cfg = {
      viz: clamp(saved.viz | 0, 0, NVIZ - 1),
      hue: clamp(Number.isFinite(saved.hue) ? saved.hue | 0 : DEFAULTS.hue, 0, HUE_TOP),
      speed: clamp(Number.isFinite(saved.speed) ? saved.speed : DEFAULTS.speed, 0, 4),
      zoom: clamp(Number.isFinite(saved.zoom) ? saved.zoom : DEFAULTS.zoom, 0.4, 3),
      brightness: clamp(Number.isFinite(saved.brightness) ? saved.brightness | 0 : DEFAULTS.brightness, 5, 255),
    };
    const save = () => os.store.set('cfg', cfg);

    // ---- DOM ----
    const spectrum = [];
    for (let h = 0; h <= HUE_TOP; h += 8) spectrum.push(`${css(hsv(h, 255, 255))} ${(h / HUE_TOP * 100).toFixed(1)}%`);
    root.innerHTML = `
      <div class="sf">
        <div class="sf-ctl">
          <b class="sf-name"></b>
          <div class="sf-sliders">${SLIDERS.map((s) => `
            <div class="sf-s" data-key="${s.key}">
              <span class="sf-label">${s.label}</span><output></output>
              <div class="sf-bar"${s.key === 'hue' ? ` style="background:linear-gradient(90deg,${spectrum.join(',')})"` : ''}><i class="sf-fill"></i><i class="sf-knob"></i></div>
            </div>`).join('')}
          </div>
        </div>
        <div class="sf-stage"><div class="sf-track">
          <canvas class="sf-view" width="${N}" height="${N}"></canvas>
          ${[-2, -1, 1, 2].map((n) => `<canvas class="sf-side" data-at="${n}" width="${N}" height="${N}"></canvas>`).join('')}
        </div></div>
      </div>`;
    const el = root.firstElementChild;
    const track = el.querySelector('.sf-track');
    const view = el.querySelector('.sf-view');
    const sides = new Map([...el.querySelectorAll('.sf-side')].map((c) => [+c.dataset.at, c.getContext('2d', { alpha: false })]));
    const wrap = (v) => ((v % NVIZ) + NVIZ) % NVIZ;
    const nameEl = el.querySelector('.sf-name');
    const sliderEls = new Map(SLIDERS.map((s) => [s.key, el.querySelector(`.sf-s[data-key="${s.key}"]`)]));

    // ---- drawing ----
    const ctx = view.getContext('2d', { alpha: false });
    const image = ctx.createImageData(N, N);
    const px = new Uint32Array(image.data.buffer);
    const idx = new Uint8Array(N * N);
    const lut = new Uint32Array(256);
    let lutViz = -1, lutHue = -1, lutBright = -1;
    let phase = 0;

    // One frame of `viz` at the current phase into `target`'s pixels, through `table`.
    function paint(viz, table, target) {
      draw(viz, idx, phase, cfg.zoom);
      for (let i = 0; i < px.length; i++) target[i] = table[idx[i]];
    }
    function render() {
      if (lutViz !== cfg.viz || lutHue !== cfg.hue || lutBright !== cfg.brightness) {
        // The backlight, as the controller app previews it: far brighter at low PWM than a
        // linear scale suggests, so a perceptual (gamma) curve. Folded into the colour table.
        buildLut(cfg.viz, cfg.hue, lut, Math.pow(cfg.brightness / 255, 0.45));
        lutViz = cfg.viz; lutHue = cfg.hue; lutBright = cfg.brightness;
      }
      paint(cfg.viz, lut, px);
      ctx.putImageData(image, 0, 0);
    }

    // The cards beside the live one (n places along: -2, -1, 1, 2): one still each of its
    // pattern, at this moment's phase. `todo` is those waiting to be painted, one a frame.
    let sideBits = null, todo = [];
    function paintSide(n) {
      if (!sideBits) {
        const img = ctx.createImageData(N, N);
        sideBits = { img, px: new Uint32Array(img.data.buffer), lut: new Uint32Array(256) };
      }
      const viz = wrap(cfg.viz + n);
      buildLut(viz, cfg.hue, sideBits.lut, Math.pow(cfg.brightness / 255, 0.45));
      paint(viz, sideBits.lut, sideBits.px);
      sides.get(n).putImageData(sideBits.img, 0, 0);
    }
    function queue(...ns) {
      for (const n of ns) if (!todo.includes(n)) todo.push(n);
      kick();
    }

    // ---- the loop: runs only while there is something to draw ----
    let raf = 0, last = 0, dirty = true, shown = false, flank = 0;
    const FLANKS = [-1, 1, -2, -1, 1, 2];   // the nearer two twice as often as the two beyond them
    const moving = () => cfg.speed > 0 || dirty;
    function tick(now) {
      raf = 0;
      if (!shown) return;
      let drew = false;
      if (moving()) {
        const dt = now - last;
        if (dt >= FRAME_MS - 5) {   // every other frame of a 60 Hz display
          phase = (phase + 2 * cfg.speed * Math.min(dt, 100) / FRAME_MS) % PHASE_WRAP;
          last = now;
          render();
          dirty = false;
          drew = true;
        }
      }
      // On the display frames the pattern skips: a still that is waiting, or, with the
      // controls up, the two cards either side of the middle one by turns, so they move too
      // (more slowly), and a card sliding in is already alive.
      if (!drew) {
        if (todo.length) paintSide(todo.shift());
        else if (controlsUp() && cfg.speed > 0) paintSide(FLANKS[flank = (flank + 1) % FLANKS.length]);
      }
      if (moving() || todo.length) raf = requestAnimationFrame(tick);
    }
    function kick() {
      if (!shown || raf) return;
      if (performance.now() - last > 100) last = performance.now() - FRAME_MS;   // no jump after a rest
      raf = requestAnimationFrame(tick);
    }

    const redraw = () => { dirty = true; kick(); };

    // ---- state -> DOM ----
    function showSlider(s) {
      const cell = sliderEls.get(s.key), f = (cfg[s.key] - s.min) / (s.max - s.min);
      const x = f * (TRACK - KNOB);   // the handle stays within the bar's ends
      cell.querySelector('.sf-fill').style.transform = `scaleX(${(x + KNOB / 2) / TRACK})`;
      cell.querySelector('.sf-knob').style.transform = `translateX(${x}px)`;
      cell.querySelector('output').textContent = s.text(cfg[s.key]);
    }
    function showHue() { el.style.setProperty('--hue', css(hsv(cfg.hue, 255, 255))); }
    function showViz() { nameEl.textContent = NAMES[cfg.viz]; }

    // ---- the controls ----
    let idle = 0;
    const controlsUp = () => el.classList.contains('ctl');
    function rest() {   // (re)start the count to stepping aside
      clearTimeout(idle);
      if (shown && controlsUp()) idle = setTimeout(() => setControls(false), IDLE_MS);
    }
    function setControls(up) {
      // The side cards are dark at once as the controls come up (app.css), not faded down.
      if (up && !controlsUp()) {
        el.classList.add('dark-now');
        setTimeout(() => el.classList.remove('dark-now'), 80);
      }
      el.classList.toggle('ctl', up);
      if (up) queue(-1, 1, -2, 2);
      rest();
    }

    // ---- the carousel ----
    const put = (x, ms) => {
      track.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2, .8, .2, 1)` : 'none';
      track.style.transform = x ? `translateX(${x}px)` : '';
    };
    let press = { dir: 0 };   // the touch in hand: which neighbour it has brought into being
    let settling = 0;     // the timer of a slide still running
    function beside(dir) {   // bring the neighbour on that side into being
      if (press.dir === dir) return;
      press.dir = dir;
      if (!controlsUp()) paintSide(dir);   // with the controls up they are all there already
    }
    function finish(dir) {   // the slide is over: the neighbour is now the live card
      settling = 0;
      if (dir) {
        // Every card is now one place along: the stills are handed down the row, the far
        // one on the side come from is painted anew, and the live canvas takes the pattern.
        const pic = (n) => (n ? sides.get(n).canvas : view);
        if (controlsUp()) {
          sides.get(-2 * dir).drawImage(pic(-dir), 0, 0);
          sides.get(-dir).drawImage(pic(0), 0, 0);
          sides.get(dir).drawImage(pic(2 * dir), 0, 0);
        }
        cfg.viz = wrap(cfg.viz + dir);
        render();   // the live canvas takes the new pattern before it is moved back under the eye
        if (controlsUp()) { todo = todo.filter((n) => n !== 2 * dir); queue(2 * dir); }
        showViz();
        save();
      }
      // The lights go back to how they rest (middle bright, the others dim) without a fade:
      // the cards have just changed places under them.
      el.classList.add('snap');
      view.style.opacity = '';
      for (const c of sides.values()) c.canvas.style.opacity = '';
      put(0, 0);
      void el.offsetWidth;
      el.classList.remove('snap');
      dirty = true;
      kick();
    }
    // The finger (lib/nav.js). Full screen, a tap on the left or right quarter steps to the
    // pattern that way and the middle half brings up the controls; with the controls up, a
    // tap on the card showing at either side slides to it and one on the middle card puts
    // them away. A sideways drag takes the row with it either way.
    const touches = nav(el, os, {
      down(e) {
        if (settling || !e.target.closest('.sf-stage')) return 'ignore';   // the controls look after themselves
        press = { dir: 0 };
      },
      up: rest,
      side: (p) => (controlsUp() ? (p.x < 145 ? -1 : p.x > 575 ? 1 : 0) : p.x < 180 ? -1 : p.x > 540 ? 1 : 0),
      can: () => !controlsUp(),   // the shade is for the full-screen picture only
      go(dir, instant) {
        if (settling) return;
        if (!controlsUp()) paintSide(dir);
        if (instant) finish(dir); else slide(dir);
      },
      tap() { if (!settling) setControls(!controlsUp()); },
      drag: {
        pages: [view, ...el.querySelectorAll('.sf-side')],   // round corners while the row moves
        start: () => !settling,
        move(dx) {
          beside(dx < 0 ? 1 : -1);
          const sc = controlsUp() ? SMALL : 1;   // the finger keeps hold of the card under it
          put(Math.max(-PITCH, Math.min(PITCH, dx / sc)), 0);
        },
        end(dir) { if (dir) beside(dir); slide(dir); },
      },
    });
    // Glide the row on to the next card that way (or, 0, back to where it was).
    function slide(dir) {
      // With the controls up the card coming to the middle brightens as it arrives, and the
      // one leaving dims.
      if (dir && controlsUp()) { sides.get(dir).canvas.style.opacity = 1; view.style.opacity = 0.3; }
      put(-dir * PITCH, SLIDE_MS);
      settling = setTimeout(finish, SLIDE_MS + 20, dir);
    }

    // Sliders: the value goes where the finger is, from the first touch.
    for (const s of SLIDERS) {
      const cell = sliderEls.get(s.key), bar = cell.querySelector('.sf-bar');
      let held = null;
      const at = (e) => {
        const r = bar.getBoundingClientRect();
        const half = KNOB / 2 * r.width / TRACK;   // the handle's middle goes under the finger
        const raw = s.min + clamp((e.clientX - r.left - half) / (r.width - 2 * half), 0, 1) * (s.max - s.min);
        const v = clamp(Math.round(raw / s.step) * s.step, s.min, s.max);
        const value = s.step < 1 ? Math.round(v * 100) / 100 : v;
        if (value === cfg[s.key]) return;
        cfg[s.key] = value;
        showSlider(s);
        if (s.key === 'hue') showHue();
        redraw();
      };
      cell.addEventListener('pointerdown', (e) => {
        held = e.pointerId;
        cell.setPointerCapture(held);
        cell.classList.add('held');
        clearTimeout(idle);
        at(e);
      });
      cell.addEventListener('pointermove', (e) => { if (e.pointerId === held) at(e); });
      const drop = (e) => {
        if (e.pointerId !== held) return;
        held = null;
        cell.classList.remove('held');
        if (s.key !== 'speed') queue(-1, 1, -2, 2);   // the previews take the new look
        save();
        rest();
      };
      cell.addEventListener('pointerup', drop);
      cell.addEventListener('pointercancel', drop);
    }

    // ---- first frame (the tile's picture until the app is opened) ----
    SLIDERS.forEach(showSlider);
    showHue();
    showViz();
    render();
    dirty = false;

    return {
      show() {
        shown = true;
        rest();
        kick();
      },
      hide() {
        shown = false;
        cancelAnimationFrame(raf);
        raf = 0;
        clearTimeout(idle);
        el.classList.remove('ctl');   // the tile is a picture of the pattern, not of its controls
        if (settling) { clearTimeout(settling); finish(0); }
        else put(0, 0);
        touches.cancel();
        todo = [];
        press = { dir: 0 };
        save();
      },
    };
  },
};
