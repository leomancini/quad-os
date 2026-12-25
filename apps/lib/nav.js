// One finger, the same in every app. An app that steps from one thing to the next, or that has
// something behind a long press, says what those do and leaves the touches to nav():
//
//   tap a side      back (left) or on (right), with a soft shade in from that edge while the
//                   finger is down
//   swipe           sideways, the same: to the left is on, to the right is back. Either a flick
//                   that steps once it lifts, or (drag) a row that follows the finger
//   long press      the app's settings: whatever it has one of (another set, another size...)
//   tap elsewhere   the app's own
//
// and these hold for all of them:
//
//   - a touch that starts in the strip along the bottom belongs to the shell (a swipe up closes
//     the app): no shade, no long press. A tap there still counts;
//   - a finger that moves more than TAP_SLOP is not tapping or holding;
//   - a finger held HOLD_MS is a long press, and is nothing else when it lifts;
//   - whether it was a tap is measured to where the finger lifted too: once the shell takes a
//     swipe up, the moves stop reaching the app, but the release still does.
//
//   nav(host, os, {
//     go(dir)          step: -1 back, 1 on (a side tap, or a flick)
//     can(dir)         optional. false: nothing that way, so no shade (go is still called for a
//                      tap, and the app decides)
//     side(p)          optional. Which side a point is on: -1, 1, or 0 for neither. Halves if
//                      left out; sides: false for an app with no side taps
//     tap(p, e)        a tap that was not on a side
//     hold(p)          a long press. Return false for "not now": the touch carries on as it was
//     swipe            false: flicks do nothing (default: they call go, unless drag is given)
//     drag             a row that follows the finger: { start(), move(dx), end(dir) }
//                        start()   optional; false refuses the drag
//                        move(dx)  px (of the 720) since the drag began
//                        end(dir)  let go: carry on to -1 / 1, or 0 to settle back where it was
//     down(e, p)       every touch, first. Return 'ignore' to have nothing to do with it, or
//                      'quiet' for a touch that may drag but is no tap or long press (one that
//                      woke a screensaver)
//     stray()          the finger moved: it is no longer a tap
//     up()             the finger lifted, whatever it was
//     capture          keep the touch if the finger leaves the host
//     rgb, strength    the shade: black by default; white, and weaker, for a dark app
//   })
//
// p is { x, y } in the panel's own 720 px. It returns { sides, cancel() }: cancel drops a
// touch in progress (an app that is being closed).
//
// trail(), below, is the other half of stepping: what has been seen, the way back through it,
// and the next one fetched ahead so that a tap has it in hand.

const SIZE = 720;
export const TAP_SLOP = 14;     // px (of the 720) a finger may wander and still be tapping
export const HOLD_MS = 600;     // held still this long: a long press
const SHOWN_MS = 140;           // the shade is up at least this long, so a quick tap shows
const HELD_MS = 220;            // a finger down longer than this is holding, not tapping: the shade goes
const STRIP = 0.9;              // touches below this much of the height begin a swipe to close
const DRAG_START = 12;          // px sideways before a row has hold of the finger
const FLICK = 40;               // px sideways (and mostly sideways) for a flick to step

// Only the shade, for an app that must read its own touches.
//   const sides = tapSides(host);   sides.press(left, e) / sides.release() / sides.cancel()
export function tapSides(host, rgb = '0, 0, 0', strength = 0.22) {
  const make = (left) => {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute;top:0;${left ? 'left' : 'right'}:0;width:150px;height:100%;opacity:0;pointer-events:none;z-index:5;`
      + `background:linear-gradient(to ${left ? 'right' : 'left'}, rgba(${rgb}, ${strength}), transparent)`;
    host.append(el);
    return el;
  };
  const els = [make(true), make(false)];
  let on = null, at = 0, timer = 0, held = 0;
  const off = (el) => { el.style.opacity = 0; };
  return {
    press(left, e) {
      if (e) {
        const box = host.getBoundingClientRect();
        if (e.clientY - box.top > box.height * STRIP) return;
      }
      clearTimeout(timer);
      clearTimeout(held);
      if (on) off(on);
      on = els[left ? 0 : 1];
      at = performance.now();
      on.style.opacity = 1;
      held = setTimeout(() => { if (on) off(on); on = null; }, HELD_MS);
    },
    release() {
      clearTimeout(held);
      const el = on;
      if (!el) return;
      on = null;
      timer = setTimeout(off, Math.max(0, SHOWN_MS - (performance.now() - at)), el);
    },
    cancel() {
      clearTimeout(timer);
      clearTimeout(held);
      if (on) off(on);
      on = null;
    },
  };
}

export function nav(host, os, opts = {}) {
  const { go, can, tap, hold, drag, down, stray, up, capture, rgb, strength } = opts;
  const sides = opts.sides === false ? null : tapSides(host, rgb, strength);
  const sideOf = !sides ? () => 0 : opts.side ?? ((p) => (p.x < SIZE / 2 ? -1 : 1));
  const flicks = opts.swipe !== false && !drag && !!go;
  const point = (e) => {
    const box = host.getBoundingClientRect();
    const k = SIZE / (box.width || SIZE);
    return { x: (e.clientX - box.left) * k, y: (e.clientY - box.top) * k, low: e.clientY - box.top > box.height * STRIP };
  };
  let t = null;   // the touch in hand
  const drop = () => { clearTimeout(t?.timer); t = null; sides?.cancel(); };

  host.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || t) return;
    const p = point(e);
    const how = down?.(e, p);
    if (how === 'ignore') return;
    if (capture) { try { host.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } }
    const mine = t = { id: e.pointerId, p, quiet: how === 'quiet', far: 0, drag: false, from: 0, held: false, trail: [[performance.now(), p.x]] };
    if (t.quiet) return;
    t.side = sideOf(p);
    if (t.side && !p.low && can?.(t.side) !== false) sides.press(t.side < 0);
    if (hold && !p.low) t.timer = setTimeout(() => {
      if (t !== mine || mine.drag || mine.far > TAP_SLOP) return;
      if (hold(mine.p) === false) return;
      mine.held = true;
      sides?.cancel();
    }, HOLD_MS);
  });

  host.addEventListener('pointermove', (e) => {
    if (!t || e.pointerId !== t.id) return;
    const p = point(e), dx = p.x - t.p.x, dy = p.y - t.p.y;
    if (t.far <= TAP_SLOP && Math.hypot(dx, dy) > TAP_SLOP) { clearTimeout(t.timer); sides?.cancel(); stray?.(); }
    t.far = Math.max(t.far, Math.hypot(dx, dy));
    if (!drag || t.held) return;
    if (!t.drag) {
      if (Math.abs(dx) < DRAG_START || Math.abs(dx) < Math.abs(dy) || drag.start?.() === false) return;
      t.drag = true;
      t.from = dx;   // it moves from where the finger is now, so the row does not jump to catch up
    }
    t.trail.push([performance.now(), p.x]);
    if (t.trail.length > 6) t.trail.shift();
    t.dx = Math.max(-SIZE, Math.min(SIZE, dx - t.from));
    drag.move(t.dx);
  });

  function lift(e, cancelled) {
    if (!t || e.pointerId !== t.id) return;
    const was = t, p = point(e);
    t = null;
    clearTimeout(was.timer);
    const dx = p.x - was.p.x, dy = p.y - was.p.y;
    const far = Math.max(was.far, Math.hypot(dx, dy));
    up?.();
    if (was.drag) {
      // Let go past a fifth of the way, or with a flick, and the row carries on.
      sides?.cancel();
      const [t0, x0] = was.trail[0];
      const dt = performance.now() - t0;
      const speed = dt > 0 ? (p.x - x0) / dt : 0;   // px per ms, rightward
      const off = was.dx ?? 0;
      let dir = 0;
      if (!cancelled) {
        if (Math.abs(off) > SIZE / 5) dir = off < 0 ? 1 : -1;
        else if (Math.abs(speed) > 0.3 && Math.abs(off) > 24 && Math.sign(speed) === Math.sign(off)) dir = off < 0 ? 1 : -1;
      }
      drag.end(dir);
      return;
    }
    if (cancelled || was.held || was.quiet) { sides?.cancel(); return; }
    if (far > TAP_SLOP) {
      sides?.cancel();
      // A flick. Not one that began in the bottom strip: that is the shell's.
      if (flicks && !was.p.low && Math.abs(dx) > FLICK && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? -1 : 1);
      return;
    }
    sides?.release();
    if (was.side && go) go(was.side);
    else tap?.(p, e);
  }
  host.addEventListener('pointerup', (e) => lift(e, false));
  host.addEventListener('pointercancel', (e) => lift(e, true));

  return { sides, cancel: drop };
}

// What has been seen, in order, with a way back through it and the next one made ready ahead.
//
//   const seen = trail({
//     pick(now)    the key of another one to go on to (not `now`)
//     load(key)    optional: fetch what it needs. May return a promise; the one ahead is loaded
//                  as soon as the one before it is on show
//     max          how many are remembered (100)
//   });
//   seen.start(key)   the one on show to begin with
//   seen.step(dir)    -> the key now on show. On from the last is the one made ready; back from
//                     the first is a new one put in ahead of it, so back always answers
//   seen.now / seen.canBack
//   await seen.ready(key)   what load(key) gave, loading it now if it was not ahead
export function trail({ pick, load, max = 100 }) {
  const past = [];
  let place = -1, ahead = null;        // ahead: { key, got } for the next one on
  const loads = new Map();             // key -> what load gave, for those still near
  const fetchFor = (key) => {
    if (!loads.has(key)) {
      loads.set(key, Promise.resolve().then(() => load?.(key)));
      loads.get(key).catch(() => loads.delete(key));
      if (loads.size > 6) loads.delete(loads.keys().next().value);
    }
    return loads.get(key);
  };
  function prepare() {
    if (place < past.length - 1) { fetchFor(past[place + 1]).catch(() => {}); return; }
    if (!ahead) {
      const key = pick(past[place]);
      if (key == null) return;
      ahead = key;
      fetchFor(key).catch(() => {});
    }
  }
  return {
    get now() { return past[place]; },
    get canBack() { return place > 0; },
    start(key) { past.length = 0; past.push(key); place = 0; ahead = null; prepare(); },
    step(dir) {
      if (dir < 0 && place > 0) place--;
      else if (dir < 0) {
        const key = pick(past[place]);
        if (key == null) return past[place];
        past.unshift(key);
        if (past.length > max) past.pop();
        place = 0;
      } else if (place < past.length - 1) place++;
      else {
        const key = ahead ?? pick(past[place]);
        ahead = null;
        if (key == null) return past[place];
        past.push(key);
        if (past.length > max) past.shift();
        place = past.length - 1;
      }
      return past[place];
    },
    // Call once the one stepped to is on show: the next is made ready.
    prepare,
    ready: (key) => fetchFor(key),
  };
}
