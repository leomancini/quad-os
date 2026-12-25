// Seals: the great seal of a US state, and nothing else. Tap the right side for a different
// one and the left side to go back through the ones seen: it switches at once, with no fade.
//
// The seals are in seals/<CODE>.webp, 640 px with a clear ground, listed in index.json
// (tools/fetch-seals.py makes both, from https://leomancini.net/us-state-seals-api). Only the
// seal shown is held.

import { sideNav } from '../lib/sides.js';

export default {
  id: 'seals',
  name: 'Seals',
  color: '#e0b04a',   // the gold of a seal's rim

  mount(root, os) {
    const base = new URL('./', import.meta.url);
    root.innerHTML = '<div class="sl"><img class="sl-seal" alt=""><img class="sl-seal" alt=""></div>';
    const el = root.firstChild;
    const imgs = [...el.querySelectorAll('img')];
    let states = [];
    let code = os.store.get('state', 'NY');
    let top = 0;        // which of the two images is the one showing
    let busy = false;   // the next seal is on its way in

    const past = [];    // the seals seen, in order, and where among them the one showing is
    let place = -1;

    const fileOf = (c) => states.find((s) => s.code === c)?.file;

    // Put a seal in an image and resolve once it is decoded, so it never appears half drawn.
    function fill(img, c) {
      img.src = new URL(fileOf(c), base).href;
      const state = states.find((s) => s.code === c);
      img.alt = state?.name ?? '';
      // A seal that is really an oval but comes drawn round is narrowed to its true shape.
      img.style.transform = state?.narrow ? `scaleX(${state.narrow})` : '';
      return img.decode().catch(() => {});
    }

    async function show(c) {
      if (!fileOf(c)) return;
      busy = true;
      const under = imgs[top], over = imgs[1 - top];
      await fill(over, c);
      code = c;
      os.store.set('state', c);
      over.style.opacity = 1;
      under.style.opacity = 0;
      top = 1 - top;
      under.removeAttribute('src');   // let the old one go
      busy = false;
      if (!os.isOpen()) os.picture?.();   // the tile shows the seal that is up
    }

    // Back through the seals seen, or on: through those again, and past the last of them to a
    // different one, any of the others, at random.
    function go(by) {
      if (busy || states.length < 2) return;
      if (by < 0 && place > 0) {
        place--;
      } else if (by < 0) {
        // Nothing before this one yet: a different seal goes in ahead of it, so left always answers.
        let next;
        do next = states[Math.floor(Math.random() * states.length)].code; while (next === code);
        past.unshift(next);
        if (past.length > 100) past.pop();
        place = 0;
      } else if (place < past.length - 1) {
        place++;
      } else {
        let next;
        do next = states[Math.floor(Math.random() * states.length)].code; while (next === code);
        past.push(next);
        if (past.length > 100) past.shift();
        place = past.length - 1;
      }
      show(past[place]);
    }

    // A tap on the left half goes back, on the right half goes on (lib/sides.js).
    sideNav(el, os, { rgb: '255, 255, 255', strength: 0.14, go: (left) => go(left ? -1 : 1) });

    fetch(new URL('index.json', base)).then((r) => r.json()).then((index) => {
      states = index.states ?? [];
      if (!fileOf(code)) code = states[0]?.code;
      past.push(code);
      place = 0;
      show(code);
    }).catch(() => {});

    return {};
  },
};
