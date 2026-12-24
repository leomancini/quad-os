// The swipe-up gesture and the app switcher.
import { $, SIZE, clamp } from './dom.js';
import { apps, current, recent, fit, screen, mount, open, home, stow, unstow, setSwitcherCloser } from './shell.js';

// Swipe up from the bottom edge of an app. The app follows the finger and shrinks to a
// card; the home screen waits behind, back and blurred, until the app is closed.
//   swipe up and let go          -> home (the card shrinks back to its place there)
//   pause part way, then let go  -> app switcher: the other apps slide in as cards beside
//                                   it (most recent nearest); drag sideways to browse, tap
//                                   a card to open it, tap elsewhere for home
//   barely move                  -> back to the app
const EDGE_ZONE = 72;      // px from the bottom where the gesture can start
const EDGE_SLOP = 24;      // px of upward travel before the app starts to move (less is a tap that slipped)
const EDGE_SWITCH = 140;   // px of travel (card about three-quarters size) before a pause or a release counts
const EDGE_HOME = 400;     // px of travel past which it always goes home
const EDGE_FLICK = 0.5;    // px per ms upward that goes home regardless of travel
const PAUSE_MS = 160;      // how long the finger must hold still to call up the switcher
const CARD_SCALE = 0.6;    // card size in the switcher
const CARD_GAP = 36;       // px between cards
const SWITCH_NUDGE = 40;   // px of sideways drag in the switcher that moves on to the next card
const SWITCH_GLIDE_MS = 220;   // how far ahead a flick in the switcher is carried, as time at its speed
const CARD_LIFT = 144;     // px a card is raised so it sits in the middle of the panel
const CARD_TOP = 40;       // px a card being dragged stays clear of the top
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
      clearTimeout(app.stowing);
      app.el.style.opacity = '';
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

  // The other apps' cards slide in (or back out); CSS does the spring. Their windows are
  // only brought out when they are first needed.
  function popIn(on) {
    for (const id of cards) {
      if (id === current) continue;
      const app = apps.get(id);
      if (on && app.el.classList.contains('away')) { unstow(app); app.el.getBoundingClientRect(); }
      app.el.classList.toggle('in', on);
    }
  }

  function settle() {
    tracking(false);
    layout(CARD_SCALE, CARD_LIFT, scroll);
  }

  // Put every card away. keep = the app that stays (or becomes) full screen. fade = the
  // app being closed fades out where it is, like the other cards, instead of gliding to
  // its slot (leaving the switcher for the home screen).
  function end(keep, fade) {
    const ids = cards;
    cards = null;
    g = null;
    setSwitcherCloser(null);
    screen.classList.remove('swiping', 'switcher');
    for (const id of ids) {
      const app = apps.get(id), { el } = app;
      const shown = el.classList.contains('in');
      const wasOpen = id === current;
      el.classList.remove('tracking', 'side', 'in');
      // Leave being a card: back to the slot, and (unless it is the app closing) away.
      const drop = () => {
        el.classList.remove('card');
        el.style.transform = '';
        el.style.opacity = '';
      };
      if (id === keep) {
        // Glide back to full screen as a card, then become an ordinary app again.
        el.style.transform = '';
        setTimeout(() => { if (!cards) el.classList.remove('card'); }, 280);
      } else if (id === current && !keep && fade) {
        // Its icon is back on the home screen straight away, coming up underneath.
        $(`.tile[data-app="${id}"]`)?.classList.remove('out');
        el.style.opacity = '0';
        setTimeout(() => { if (!cards) { stow(app); drop(); } }, 200);
      } else if (id === current && !keep) {
        drop();   // the app being closed glides to its slot; home() puts it away after
      } else if (shown || id === current) {
        // A card on show fades out where it is, then is put away.
        el.style.opacity = '0';
        setTimeout(() => { if (!cards) { stow(app); drop(); } }, 200);
      } else {
        stow(app);
        drop();
      }
    }
  }

  // Close the app: its card glides back to its place on the home screen, or, from the
  // switcher (fade), all the cards simply fade away.
  function goHome(fade) {
    end(null, fade);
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
    setSwitcherCloser(() => end(null, true));
    settle();
  }

  addEventListener('pointerdown', (e) => {
    if (g) return;
    const s = screen.getBoundingClientRect();
    const y = (e.clientY - s.top) / fit;
    if (cards) {   // switcher is showing: every touch belongs to it
      e.stopPropagation();
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, scroll, pan: false, trail: [[performance.now(), e.clientX]], card: e.target.closest?.('.app.card')?.dataset.app };
      return;
    }
    if (!current || y < SIZE - EDGE_ZONE || y > SIZE) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, dy: 0, swipe: false, trail: [[performance.now(), e.clientY]] };
  }, true);

  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = (e.clientX - g.x) / fit;
    if ('pan' in g) {
      e.stopPropagation();
      if (!g.pan && Math.abs(dx) < 8) return;
      if (!g.pan) { g.pan = true; tracking(true); }
      g.trail.push([performance.now(), e.clientX]);
      if (g.trail.length > 6) g.trail.shift();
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
    // The card follows the finger and shrinks, and stops rising just short of the top.
    const far = clamp(dy / 220);
    const scale = 1 - (1 - CARD_SCALE) * far;
    layout(scale, Math.min(dy, SIZE * (1 - scale) - CARD_TOP * far), dx * 0.5);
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
        // Land on a card. A short drag or a flick is enough to move on to the next one
        // (a fast flick carries further); it does not have to be dragged half way.
        const step = pitch(CARD_SCALE);
        const from = Math.round(was.scroll / step);
        const dx = (e.clientX - was.x) / fit;
        const [t0, x0] = was.trail[0];
        const dt = performance.now() - t0;
        const speed = dt > 0 ? (e.clientX - x0) / fit / dt : 0;   // px per ms, rightward
        let to = Math.round((scroll + speed * SWITCH_GLIDE_MS) / step);
        if (to === from && Math.abs(dx) > SWITCH_NUDGE) to = from + Math.sign(dx);
        scroll = clamp(to, 0, cards.length - 1) * step;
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
    if (was.dy > EDGE_HOME || (speed > EDGE_FLICK && was.dy > 40)) goHome();
    else if (was.paused) enterSwitcher();
    else if (was.dy > EDGE_SWITCH) goHome();   // swiped up and let go without pausing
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
