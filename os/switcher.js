// The swipe-up gesture and the app switcher.
import { $, SIZE, BAR, clamp } from './dom.js';
import { apps, current, recent, fit, screen, mount, open, home, setSwitcherCloser } from './shell.js';

// Swipe up from the bottom edge of an app. The app follows the finger and shrinks to a
// card; the home screen waits behind, back and blurred, until the app is closed.
//   swipe up and let go          -> home (the card shrinks into its icon)
//   pause part way, then let go  -> app switcher: the other apps slide in as cards beside
//                                   it (most recent nearest); drag sideways to browse, tap
//                                   a card to open it, tap elsewhere for home
//   barely move                  -> back to the app
const EDGE_ZONE = 72;      // px from the bottom where the gesture can start
const EDGE_SLOP = 10;      // px of upward travel before the app starts to move
const EDGE_SWITCH = 140;   // px of travel (card about three-quarters size) before a pause or a release counts
const EDGE_HOME = 400;     // px of travel past which it always goes home
const EDGE_FLICK = 0.5;    // px per ms upward that goes home regardless of travel
const PAUSE_MS = 160;      // how long the finger must hold still to call up the switcher
const CARD_SCALE = 0.6;    // card size in the switcher
const CARD_GAP = 36;       // px between cards
const CARD_LIFT = 144;     // px a card is raised so it sits mid-way between the status bar and the bottom
export function startSwitcher() {
  const pitch = (scale) => SIZE * scale + CARD_GAP;
  let g = null;         // the pointer being tracked
  let cards = null;     // app ids in card order while swiping or in the switcher
  let pause = 0;        // timer that notices the finger holding still
  let scroll = 0;       // switcher scroll, px (0 = first card centred)

  function order() {
    const rest = recent.filter((id) => id !== current);
    const others = [...apps.keys()].filter((id) => id !== current && !rest.includes(id));
    return [current, ...rest, ...others];
  }

  function begin() {
    cards = order();
    for (const id of cards) {
      const app = apps.get(id);
      mount(app);
      app.el.classList.remove('leaving');
      app.el.classList.add('card', 'tracking');
      app.el.classList.toggle('side', id !== current);
    }
    screen.classList.add('swiping');
  }

  function layout(scale, lift, shift) {
    cards.forEach((id, k) => {
      apps.get(id).el.style.transform = `translate(${shift - k * pitch(scale)}px, ${-lift}px) scale(${scale})`;
    });
  }

  function tracking(on) {
    for (const id of cards) apps.get(id).el.classList.toggle('tracking', on);
  }

  // The other apps' cards pop in (or back out); CSS does the spring.
  function popIn(on) {
    for (const id of cards) if (id !== current) apps.get(id).el.classList.toggle('in', on);
  }

  function settle() {
    tracking(false);
    layout(CARD_SCALE, CARD_LIFT, scroll);
  }

  // Put every card away. keep = the app that stays (or becomes) full screen.
  function end(keep) {
    const ids = cards;
    cards = null;
    g = null;
    setSwitcherCloser(null);
    screen.classList.remove('swiping', 'switcher');
    for (const id of ids) {
      const { el } = apps.get(id);
      el.classList.remove('tracking', 'side', 'in');
      if (id === keep) {
        // Glide back to full screen as a card, then become an ordinary app again.
        el.style.transform = '';
        setTimeout(() => { if (!cards) el.classList.remove('card'); }, 280);
      } else {
        el.classList.remove('card');
        setTimeout(() => {   // after it has faded
          if (!cards && !el.classList.contains('leaving')) el.style.transform = '';
        }, 260);
      }
    }
  }

  // Close the app: its card shrinks into its icon on the home screen as home comes forward.
  function goHome(animate) {
    const id = current;
    const { el } = apps.get(id);
    end(null);
    const icon = animate && $(`.tile[data-app="${id}"] .face`);
    if (icon) {
      // Where the icon sits on the panel, in layout px (unaffected by home's own animation).
      let x = 0, y = 0;
      for (let n = icon; n && n !== screen; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
      const scale = icon.offsetWidth / SIZE;
      el.classList.add('leaving');
      // Round the corners as it shrinks so it lands with the icon's own shape.
      el.style.borderRadius = `${parseFloat(getComputedStyle(icon).borderRadius) / scale}px`;
      el.style.transform = `translate(${x + icon.offsetWidth / 2 - SIZE / 2}px, ${y + icon.offsetHeight - SIZE}px) scale(${scale})`;
      setTimeout(() => {
        el.style.transition = 'none';     // put it away without animating back across the screen
        el.classList.remove('leaving');
        el.style.borderRadius = '';
        if (!cards) el.style.transform = '';
        el.getBoundingClientRect();
        el.style.transition = '';
      }, 340);
    }
    home();
  }

  function pick(id) {
    if (id === current) { end(id); return; }
    const ids = cards;
    end(id);                              // clears the closer, so open() below won't recurse
    const { el } = apps.get(id);
    el.style.transform = `translate(${scroll - ids.indexOf(id) * pitch(CARD_SCALE)}px, ${-CARD_LIFT}px) scale(${CARD_SCALE})`;
    open(id);
    el.getBoundingClientRect();
    el.style.transform = '';              // grow from the card to full screen
  }

  function enterSwitcher() {
    scroll = 0;
    screen.classList.add('switcher');
    popIn(true);
    setSwitcherCloser(() => end(null));
    settle();
  }

  addEventListener('pointerdown', (e) => {
    if (g) return;
    const s = screen.getBoundingClientRect();
    const y = (e.clientY - s.top) / fit;
    if (cards) {   // switcher is showing: every touch belongs to it
      e.stopPropagation();
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, scroll, pan: false, card: e.target.closest?.('.app.card')?.dataset.app };
      return;
    }
    if (!current || y < SIZE - EDGE_ZONE || y > SIZE) return;
    // Flash the handle again as a reminder that this edge is the way out.
    const handle = $('#edge');
    handle.style.animation = 'none';
    handle.getBoundingClientRect();
    handle.style.animation = '';
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, dy: 0, swipe: false, trail: [[performance.now(), e.clientY]] };
  }, true);

  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = (e.clientX - g.x) / fit;
    if ('pan' in g) {
      e.stopPropagation();
      if (!g.pan && Math.abs(dx) < 8) return;
      if (!g.pan) { g.pan = true; tracking(true); }
      const max = (cards.length - 1) * pitch(CARD_SCALE);
      let to = g.scroll + dx;
      if (to < 0) to /= 3;                         // rubber band past either end
      if (to > max) to = max + (to - max) / 3;
      scroll = to;
      layout(CARD_SCALE, CARD_LIFT, scroll);
      return;
    }
    const dy = Math.max(0, (g.y - e.clientY) / fit);
    g.dy = dy;
    g.trail.push([performance.now(), e.clientY]);
    if (g.trail.length > 6) g.trail.shift();
    if (!g.swipe) {
      if (dy < EDGE_SLOP) return;
      g.swipe = true;
      begin();
    }
    e.stopPropagation();   // past the slop the gesture belongs to the shell, not the app
    // The card follows the finger and shrinks, and stops rising just under the status bar.
    const far = clamp(dy / 220);
    const scale = 1 - (1 - CARD_SCALE) * far;
    layout(scale, Math.min(dy, SIZE * (1 - scale) - (BAR + 8) * far), dx * 0.5);
    // The other cards only come in when the finger pauses part way up; carrying on to
    // the top sends them away again.
    clearTimeout(pause);
    if (dy > EDGE_HOME) { g.paused = false; popIn(false); }
    else if (!g.paused && dy > EDGE_SWITCH) {
      const held = g;
      pause = setTimeout(() => { if (g === held && cards) { held.paused = true; popIn(true); } }, PAUSE_MS);
    }
  }, true);

  addEventListener('pointerup', (e) => {
    if (!g || e.pointerId !== g.id) return;
    if ('pan' in g) {
      e.stopPropagation();
      const was = g;
      g = null;
      if (was.pan) {
        const step = pitch(CARD_SCALE);
        scroll = clamp(Math.round(scroll / step), 0, cards.length - 1) * step;
        settle();
      } else if (was.card) pick(was.card);
      else goHome(true);
      return;
    }
    const was = g;
    g = null;
    if (!was.swipe) return;
    const [t0, y0] = was.trail[0];
    const dt = performance.now() - t0;
    const speed = dt > 0 ? (y0 - e.clientY) / fit / dt : 0;   // px per ms, upward
    clearTimeout(pause);
    if (was.dy > EDGE_HOME || (speed > EDGE_FLICK && was.dy > 40)) goHome(true);
    else if (was.paused) enterSwitcher();
    else if (was.dy > EDGE_SWITCH) goHome(true);   // swiped up and let go without pausing
    else end(current);
  }, true);

  addEventListener('pointercancel', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const was = g;
    g = null;
    clearTimeout(pause);
    if ('pan' in was) settle();
    else if (was.swipe) end(current);
  }, true);
}
