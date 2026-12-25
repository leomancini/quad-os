// Stepping back and forth by a tap on the left or right side of an app, with the mark of the
// tap: a soft shade in from that edge, there the moment the finger lands and gone when it lifts
// (but never so soon that a quick tap shows nothing). No fades. Every app that steps this way
// uses this, so they all behave alike:
//
//   - a touch that starts in the strip along the bottom, where a swipe up to close the app
//     begins, shows no shade;
//   - a finger that moves is not tapping: the shade goes at once, and nothing is stepped;
//   - a finger that stays down is not tapping either (it may be a long press, which some apps
//     use for something else): the shade goes after a moment, without waiting for the lift.
//
// The whole thing, for an app with no other gestures:
//
//   sideNav(host, os, { go(left) {...}, can: (left) => true, rgb: '255, 255, 255', strength: 0.14 })
//
//     host      a positioned element the size of the app
//     go(left)  a tap landed on the left (true) or right half
//     can(left) optional: false when that side has nowhere to go (no shade; go is still called,
//               so the app decides what such a tap does)
//
// Or only the shade, for an app that reads its own touches (swipes, a wake touch):
//
//   const sides = tapSides(host);        black by default; give rgb and strength for a dark app
//   sides.press(left, e)                 on pointerdown (e: the event, for the bottom strip rule)
//   sides.release()                      on pointerup
//   sides.cancel()                       the finger moved: it is not a tap after all
const SHOWN_MS = 140;
const HELD_MS = 220;            // a finger down longer than this is holding, not tapping
export const TAP_SLOP = 14;     // px (of the 720) a finger may wander and still be tapping
const STRIP = 0.9;              // touches below this much of the height begin a swipe to close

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

export function sideNav(host, os, { go, can, rgb, strength } = {}) {
  const sides = tapSides(host, rgb, strength);
  const slop = () => TAP_SLOP * (os?.scale?.() || 1);
  let down = null;
  host.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return;
    const box = host.getBoundingClientRect();
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, left: e.clientX - box.left < box.width / 2, far: false };
    if (!can || can(down.left) !== false) sides.press(down.left, e);
  });
  host.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id || down.far) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > slop()) { down.far = true; sides.cancel(); }
  });
  host.addEventListener('pointerup', (e) => {
    const was = down;
    if (!was || e.pointerId !== was.id) return;
    down = null;
    // Measured to where the finger lifted too: once the shell takes a swipe up to close the
    // app, the moves stop reaching here, but the release still does.
    if (was.far || Math.hypot(e.clientX - was.x, e.clientY - was.y) > slop()) { sides.cancel(); return; }
    sides.release();
    go?.(was.left);
  });
  host.addEventListener('pointercancel', () => { down = null; sides.cancel(); });
  return sides;
}
