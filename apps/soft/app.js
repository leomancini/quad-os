// Soft: the Soft board's sixteen visualizations (github: soft-electronics-002), with its
// controller app's controls, made for the square. The panel is the board's screen here:
// the visualization fills it. Touch it and it steps back into a corner, and the controls
// take the other three: every style at once, colour, speed, scale, brightness, power.
//
// engine.js is the firmware's drawing code worked out finer, on a 360x360 field
// (twice the board's detail each way), scaled up twice by the compositor. One frame
// is one pass over 129,600 samples into an ImageData, capped at ~30 a second, and nothing is
// drawn while the app is closed, the screen is "off", or the speed is 0.
import { N, NAMES, PHASE_WRAP, buildLut, draw, hsv } from './engine.js';

const NVIZ = NAMES.length;
const HUE_TOP = 232;        // hue wraps at 256 (back to red); the slider stops at pink
const FRAME_MS = 33;        // the board's frame time: phase advances 2 * speed per 33 ms
const IDLE_MS = 30000;      // controls left alone this long step aside again
const THUMB = 90;           // a style's picture in the grid, in canvas pixels
const TRACK = 328;          // a slider's length, px (app.css)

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
  name: 'Soft',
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
    let on = true;   // like the board's screen: not remembered, on again after a restart
    const save = () => os.store.set('cfg', cfg);

    // ---- DOM ----
    const spectrum = [];
    for (let h = 0; h <= HUE_TOP; h += 8) spectrum.push(`${css(hsv(h, 255, 255))} ${(h / HUE_TOP * 100).toFixed(1)}%`);
    root.innerHTML = `
      <div class="sf">
        <div class="sf-ctl">
          <div class="sf-well"></div>
          <div class="sf-grid">${NAMES.map((name, i) => `<button class="sf-th" data-viz="${i}" aria-label="${name}"><canvas width="${THUMB}" height="${THUMB}"></canvas></button>`).join('')}</div>
          <div class="sf-bar">
            <b class="sf-name"></b>
            <span class="sf-count"></span>
            <button class="sf-power" aria-label="Screen">
              <svg viewBox="0 0 32 32" width="32" height="32"><path d="M16 4v11M9.2 8.6a10 10 0 1 0 13.6 0" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>
            </button>
          </div>
          <div class="sf-sliders">${SLIDERS.map((s) => `
            <div class="sf-s" data-key="${s.key}">
              <span class="sf-label">${s.label}</span><output></output>
              <div class="sf-track"${s.key === 'hue' ? ` style="background:linear-gradient(90deg,${spectrum.join(',')})"` : ''}><i class="sf-fill"></i><i class="sf-knob"></i></div>
            </div>`).join('')}
          </div>
        </div>
        <canvas class="sf-view" width="${N}" height="${N}"></canvas>
        <div class="sf-toast"></div>
      </div>`;
    const el = root.firstElementChild;
    const view = el.querySelector('.sf-view');
    const nameEl = el.querySelector('.sf-name'), countEl = el.querySelector('.sf-count'), toast = el.querySelector('.sf-toast');
    const thumbs = [...el.querySelectorAll('.sf-th')];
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

    // The grid's pictures: one still per style in the current colour and scale. They are
    // drawn one at a time, on the display frames the visualization skips, when the controls
    // first come up and after the colour or scale changes.
    let scratch = null, thumbLeft = 0, thumbAt = 0, thumbsDrawn = false;
    function thumbFrame() {
      if (!scratch) {
        const c = document.createElement('canvas');
        c.width = c.height = N;
        const sctx = c.getContext('2d', { alpha: false }), img = sctx.createImageData(N, N);
        scratch = { c, sctx, img, px: new Uint32Array(img.data.buffer), lut: new Uint32Array(256), ctxs: thumbs.map((t) => t.firstChild.getContext('2d', { alpha: false })) };
      }
      const viz = thumbAt;
      thumbAt = (thumbAt + 1) % NVIZ;
      thumbLeft--;
      paint(viz, buildLut(viz, cfg.hue, scratch.lut), scratch.px);
      scratch.sctx.putImageData(scratch.img, 0, 0);
      scratch.ctxs[viz].drawImage(scratch.c, 0, 0, THUMB, THUMB);
    }
    function refreshThumbs() {
      if (!thumbsDrawn) return;   // not until the controls have been seen once
      thumbLeft = NVIZ;
      kick();
    }

    // ---- the loop: runs only while there is something to draw ----
    let raf = 0, last = 0, dirty = true, shown = false;
    const moving = () => on && (cfg.speed > 0 || dirty);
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
      if (!drew && thumbLeft > 0) thumbFrame();
      if (moving() || thumbLeft > 0) raf = requestAnimationFrame(tick);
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
      cell.querySelector('.sf-fill').style.transform = `scaleX(${f})`;
      cell.querySelector('.sf-knob').style.transform = `translateX(${f * TRACK}px)`;
      cell.querySelector('output').textContent = s.text(cfg[s.key]);
    }
    function showHue() { el.style.setProperty('--hue', css(hsv(cfg.hue, 255, 255))); }
    function showViz() {
      nameEl.textContent = NAMES[cfg.viz];
      countEl.textContent = `${cfg.viz + 1} / ${NVIZ}`;
      thumbs.forEach((t, i) => t.classList.toggle('sel', i === cfg.viz));
    }
    function showPower() { el.classList.toggle('off', !on); }

    // ---- display and controls ----
    let idle = 0, toastTimer = 0;
    const controlsUp = () => el.classList.contains('ctl');
    function rest() {   // (re)start the count to stepping aside; never while the screen is off
      clearTimeout(idle);
      if (shown && controlsUp() && on) idle = setTimeout(() => setControls(false), IDLE_MS);
    }
    function setControls(up) {
      el.classList.toggle('ctl', up);
      if (up) {
        toast.classList.remove('up');
        if (!thumbsDrawn) { thumbsDrawn = true; refreshThumbs(); }
      }
      rest();
    }
    function setViz(v, announce) {
      cfg.viz = ((v % NVIZ) + NVIZ) % NVIZ;
      showViz();
      redraw();
      save();
      if (announce && !controlsUp()) {
        toast.textContent = NAMES[cfg.viz];
        toast.classList.add('up');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('up'), 1400);
      }
    }
    function setPower(v) {
      on = v;
      showPower();
      if (on) redraw();
      else if (!controlsUp()) setControls(true);   // a dark screen with no controls is a dead end
      rest();
    }

    // The visualization itself: a tap brings the controls up (or puts them away), a sideways
    // swipe is the next or the previous style, as in the controller app's carousel.
    let press = null;
    view.addEventListener('pointerdown', (e) => {
      press = { id: e.pointerId, x: e.clientX, y: e.clientY };
      view.setPointerCapture(e.pointerId);
    });
    view.addEventListener('pointerup', (e) => {
      if (!press || press.id !== e.pointerId) return;
      const k = os.scale() || 1, dx = (e.clientX - press.x) / k, dy = (e.clientY - press.y) / k;
      press = null;
      const far = controlsUp() ? 28 : 56;
      if (Math.abs(dx) > far && Math.abs(dx) > Math.abs(dy) * 1.5) { if (on) setViz(cfg.viz + (dx < 0 ? 1 : -1), true); rest(); }
      else if (Math.abs(dx) < 14 && Math.abs(dy) < 14) setControls(!controlsUp() || !on);
    });
    view.addEventListener('pointercancel', () => { press = null; });

    el.querySelector('.sf-grid').addEventListener('pointerdown', (e) => {
      const t = e.target.closest('.sf-th');
      if (t) { setViz(+t.dataset.viz); rest(); }
    });
    el.querySelector('.sf-power').addEventListener('pointerdown', () => setPower(!on));

    // Sliders: the value goes where the finger is, from the first touch.
    for (const s of SLIDERS) {
      const cell = sliderEls.get(s.key), track = cell.querySelector('.sf-track');
      let held = null;
      const at = (e) => {
        const r = track.getBoundingClientRect();
        const raw = s.min + clamp((e.clientX - r.left) / r.width, 0, 1) * (s.max - s.min);
        const v = clamp(Math.round(raw / s.step) * s.step, s.min, s.max);
        const value = s.step < 1 ? Math.round(v * 100) / 100 : v;
        if (value === cfg[s.key]) return;
        cfg[s.key] = value;
        showSlider(s);
        if (s.key === 'hue') showHue();
        if (s.key === 'hue' || s.key === 'zoom') refreshThumbs();
        redraw();
      };
      cell.addEventListener('pointerdown', (e) => {
        if (s.key === 'brightness' && !on) return;   // the screen is off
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
    showPower();
    render();
    dirty = false;

    return {
      show() {
        shown = true;
        if (!on) setControls(true);
        rest();
        kick();
      },
      hide() {
        shown = false;
        cancelAnimationFrame(raf);
        raf = 0;
        clearTimeout(idle);
        clearTimeout(toastTimer);
        toast.classList.remove('up');
        press = null;
        el.classList.remove('ctl');   // the tile is a picture of the display, not of its controls
        save();
      },
    };
  },
};
