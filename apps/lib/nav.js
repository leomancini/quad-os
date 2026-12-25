// One finger, the same in every app. An app that steps from one thing to the next, or that has
// something behind a long press, says what those do and leaves the touches to nav():
//
//   tap a side      the left or right quarter: back (left) or on (right), with a soft shade
//                   in from that edge while the finger is down. The middle half is not a side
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
//     go(dir, instant) step: -1 back, 1 on (a side tap, or a flick). instant: with no glide
//                      (Settings > Navigation is on tapping alone), for an app that makes its own
//     can(dir)         optional. false: nothing that way, so no shade (go is still called for a
//                      tap, and the app decides)
//     side(p)          optional. Which side a point is on: -1, 1, or 0 for neither. The outer
//                      quarters if left out; sides: false for an app with no side taps
//     tap(p, e)        a tap that was not on a side
//     hold(p)          a long press. Return false for "not now": the touch carries on as it was
//     slide            the element that is the app's one page (the size of the panel). Given
//                      it, stepping is a row of pages, as in the video player: the page
//                      follows a sideways drag and, let go far enough or flicked, carries on
//                      out while the next comes in from the other side; a side tap glides the
//                      same way. Pages have round corners and a gap between them, and are
//                      dark at the sides, full in the middle. go(dir) is called as soon as
//                      the row moves and fills the page coming in (a copy of the page as it
//                      was is what goes out); if the finger lets it fall back, go(-dir) undoes it
//     swipe            false: flicks do nothing (default: they call go, unless there is a row)
//     drag             a row that follows the finger: { pages, start(), move(dx), end(dir) }
//                        pages     the row's pages (elements): they are given a page's round
//                                  corners here, as every row's are, so no app sets its own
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
// touch in progress and ends a glide (an app that is being closed).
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
// A row of pages, for every app that has one (and for the ones nav() makes with `slide`):
export const SLIDE_GAP = 36;                  // px between one page and the next
export const PITCH = SIZE + SLIDE_GAP;        // from one page to the next
export const SLIDE_MS = 280;                  // the glide once the finger lifts
export const SLIDE_EASE = 'cubic-bezier(.22, 1, .36, 1)';
export const SLIDE_RADIUS = 'calc(var(--corner) + var(--edge))';   // a page's corners: the window's own, so at rest they do not show

// Every page of every row has those corners, and they come from here: the row nav() makes
// (`slide`) and the rows apps make themselves (`drag.pages`). It is one rule on a class, so an
// app can still say otherwise for a state of its own (Soft's cut-down previews).
const PAGE = 'nav-page';
export function roundPages(els) {
  if (!document.getElementById(PAGE)) {
    const style = document.createElement('style');
    style.id = PAGE;
    style.textContent = `.${PAGE} { border-radius: ${SLIDE_RADIUS}; overflow: hidden; }`;
    document.head.append(style);
  }
  for (const el of els) el.classList.add(PAGE);
}

// How bright a page is, x px from the middle of the row: full there, dark a page away.
export const slideDim = (x) => 1 - 0.7 * Math.min(1, Math.abs(x) / PITCH);

// The row for an app with one page: see `slide` above. The app has only the one page, so the
// row is made of it and a copy: as soon as a drag (or a tap) has a direction, the page as it
// was is copied, the copy stands where the page stood, and the page itself, one place along,
// is filled with what comes next (go). Dragged back, or let go too soon, the page is sent
// back the way it came (go the other way) once the copy has settled in the middle again.
function pages(page, go, can) {
  roundPages([page]);
  let ghost = null, cur = 0, timer = 0, after = null, x = 0;
  const put = (el, at, glide) => {
    el.style.transition = glide ? `translate ${SLIDE_MS}ms ${SLIDE_EASE}, opacity ${SLIDE_MS}ms linear` : 'none';
    el.style.translate = at ? `${at}px 0` : '';
    el.style.opacity = at ? slideDim(at) : '';
  };
  const clear = () => { ghost?.remove(); ghost = null; cur = 0; put(page, 0, false); };
  // A glide still under way is finished at once (a new touch, or the app closing).
  function land() {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    const fn = after;
    after = null;
    fn?.();
  }
  const glide = (fn) => { after = fn; timer = setTimeout(land, SLIDE_MS + 40); };
  // A picture of the page as it is.
  function copy() {
    const el = page.cloneNode(true);
    const from = page.querySelectorAll('canvas');
    el.querySelectorAll('canvas').forEach((c, i) => { try { c.getContext('2d').drawImage(from[i], 0, 0); } catch { /* not a 2d canvas */ } });
    el.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    el.style.pointerEvents = 'none';
    return el;
  }
  // The row comes into being that way: the copy where the page is, the page one along and filling.
  function begin(dir, at) {
    ghost = copy();
    page.after(ghost);
    cur = dir;
    put(ghost, at, false);
    put(page, at + dir * PITCH, false);
    go(dir);
  }
  // And is taken apart again: the page goes back to what it showed, under the copy.
  function undo() {
    const old = ghost, dir = cur;
    ghost = null;
    cur = 0;
    put(page, 0, false);
    if (old) Promise.resolve(go(-dir)).catch(() => {}).finally(() => old.remove());
  }
  function carry() {
    put(ghost, -cur * PITCH, true);
    put(page, 0, true);
    glide(clear);
  }
  return {
    land,
    close() { land(); if (cur) clear(); },
    // On to the next page (dir 1) or the one before (-1), by a tap.
    step(dir) {
      land();
      if (cur) clear();
      begin(dir, 0);
      void page.offsetWidth;
      carry();
    },
    drag: {
      start() { land(); if (cur) clear(); x = 0; },
      move(dx) {
        // Which way is only known once the finger has moved off the spot it took hold at.
        const want = dx < 0 ? 1 : dx > 0 ? -1 : cur;
        if (!want) return;
        if (cur && cur !== want) undo();
        // Nothing that way: it gives a little. (Asked only before the row is made: once the page
        // coming in has been filled, the app is already there, and may well say there is no further.)
        if (!cur && can?.(want) === false) { x = dx / 4; put(page, x, false); return; }
        x = dx;
        if (!cur) begin(want, x);
        put(ghost, x, false);
        put(page, x + cur * PITCH, false);
      },
      end(dir) {
        if (!cur) { put(page, 0, true); return; }
        if (dir === cur) return carry();
        put(ghost, 0, true);
        put(page, cur * PITCH, true);
        glide(undo);
      },
    },
  };
}

// How stepping is done is the device's own setting (Settings > Navigation), the same for every
// app: by swiping, by tapping a side, or both. With tapping off there are no sides, so a tap
// anywhere is the app's own; with swiping off rows do not follow the finger and flicks do nothing.
const MODES = ['both', 'swipe', 'tap'];
export const navMode = {
  get() { const m = localStorage.getItem('quad.nav'); return MODES.includes(m) ? m : 'both'; },
  set(m) { if (MODES.includes(m)) localStorage.setItem('quad.nav', m); },
  next() { const m = MODES[(MODES.indexOf(navMode.get()) + 1) % MODES.length]; navMode.set(m); return m; },
};
const taps = () => navMode.get() !== 'swipe';
const swipes = () => navMode.get() !== 'tap';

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
  const { can, tap, hold, down, stray, up, capture, rgb, strength } = opts;
  const row = opts.slide ? pages(opts.slide, opts.go, can) : null;
  const drag = row ? row.drag : opts.drag;
  if (opts.drag?.pages) roundPages(opts.drag.pages);
  // With a row, a side tap glides to the next page too (unless there is nothing that way: the app decides).
  // Tapping alone (the setting) has no glide at all: the next is simply there, and go is told so.
  const go = (dir) => (!swipes() ? opts.go(dir, true) : row && can?.(dir) !== false ? row.step(dir) : opts.go(dir, !!row));
  const sides = opts.sides === false ? null : tapSides(host, rgb, strength);
  const sideOf = !sides ? () => 0 : opts.side ?? ((p) => (p.x < SIZE / 4 ? -1 : p.x > SIZE * 3 / 4 ? 1 : 0));
  const flicks = opts.swipe !== false && !drag && !!opts.go;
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
    // A row keeps the touch too: what the finger came down on may be replaced as the page is filled.
    if (capture || row) { try { host.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } }
    const mine = t = { id: e.pointerId, p, quiet: how === 'quiet', far: 0, drag: false, from: 0, held: false, trail: [[performance.now(), p.x]] };
    if (t.quiet) return;
    t.side = taps() ? sideOf(p) : 0;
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
    if (!drag || t.held || !swipes()) return;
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
      if (flicks && swipes() && !was.p.low && Math.abs(dx) > FLICK && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? -1 : 1);
      return;
    }
    sides?.release();
    if (was.side && opts.go) go(was.side);
    else tap?.(p, e);
  }
  host.addEventListener('pointerup', (e) => lift(e, false));
  host.addEventListener('pointercancel', (e) => lift(e, true));

  return { sides, cancel() { drop(); row?.close(); } };
}

// What has been seen, in order, with a way back through it, and the next ones fetched ahead
// so that going on has them in hand. Every app that steps through things uses this.
//
//   const seen = trail({
//     next(signal)   fetch another one, whole: a promise of the item (anything; null or a
//                    throw is a failure). The app picks which, e.g. not the one showing
//     ahead          how many are kept ready (1)
//     max            how many are remembered (100)
//   });
//   seen.fill()            fetch ahead now, up to `ahead` (an app does this while it is open)
//   seen.inHand            going on would be at once: there is one after this, or one ready
//   seen.spare             a new one is ready (whichever end it is wanted at)
//   await seen.take(sig)   the next new one: the one fetched ahead, or fetched now. null if it
//                          failed or `sig` aborted. It is not yet in the history:
//   seen.add(item)         put it after the last and make it the one on show
//   seen.prepend(item)     put it before the first, likewise: going back from the first is a
//                          new one too, so every app goes on for ever both ways
//   seen.step(dir)         move to the one before (-1) or after (1) in the history: the item,
//                          or undefined if there is none that way (nothing moves)
//   seen.now, seen.canBack, seen.ready (the items in hand ahead)
//   seen.drop(all)         stop fetching ahead; what is already in hand is kept unless `all`
//   seen.cut()             forget what lies after the one on show
//   seen.clear()           forget everything
export function trail({ next, ahead: want = 1, max = 100 }) {
  const past = [];
  let place = -1;
  let queue = [];   // [{ ready: a promise of the item or null, done, item }]
  let ctl = null;
  function fill() {
    ctl ||= new AbortController();
    while (queue.length < want) {
      const q = { done: false, item: null };
      q.ready = Promise.resolve().then(() => next(ctl.signal)).then((item) => item ?? null, () => null)
        .then((item) => {
          q.done = true;
          q.item = item;
          if (item == null) queue = queue.filter((other) => other !== q);   // a failure holds no place
          return item;
        });
      queue.push(q);
    }
  }
  return {
    fill,
    get now() { return past[place]; },
    get canBack() { return place > 0; },
    get inHand() { return place < past.length - 1 || !!queue[0]?.done; },
    get spare() { return !!queue[0]?.done; },
    get ready() { return queue.filter((q) => q.done).map((q) => q.item); },
    async take(signal) {
      let item = null;
      if (queue.length) {
        const q = queue.shift();
        item = await (signal
          ? Promise.race([q.ready, new Promise((done) => signal.addEventListener('abort', () => done(null), { once: true }))])
          : q.ready);
        if (signal?.aborted) return null;
      }
      if (item == null) {
        try { item = (await next(signal ?? new AbortController().signal)) ?? null; } catch { item = null; }
      }
      return item;
    },
    add(item) {
      past.length = place + 1;
      past.push(item);
      if (past.length > max) past.shift();
      place = past.length - 1;
      return item;
    },
    prepend(item) {
      past.unshift(item);
      if (past.length > max) past.pop();
      place = 0;
      return item;
    },
    step(dir) {
      const to = place + (dir < 0 ? -1 : 1);
      if (to < 0 || to >= past.length) return undefined;
      place = to;
      return past[place];
    },
    drop(all) {
      ctl?.abort();
      ctl = null;
      queue = all ? [] : queue.filter((q) => q.done);
    },
    cut() { past.length = place + 1; },
    clear() { past.length = 0; place = -1; },
  };
}
