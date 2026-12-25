// Seals: the great seal of a US state, and nothing else. Tap the right side for a different
// one and the left side to go back through the ones seen (or swipe): it switches at once, with
// no fade.
//
// The seals are in seals/<CODE>.webp, 640 px with a clear ground, listed in index.json
// (tools/fetch-seals.py makes both, from https://leomancini.net/us-state-seals-api). Only the
// seal shown is held, and the next one fetched ahead.

import { nav, trail } from '../lib/nav.js';

export default {
  id: 'seals',
  name: 'US State Seals',
  color: '#e0b04a',   // the gold of a seal's rim

  mount(root, os) {
    const base = new URL('./', import.meta.url);
    root.innerHTML = '<div class="sl"><div class="sl-page"><img class="sl-seal" alt=""><img class="sl-seal" alt=""></div></div>';
    const el = root.firstChild;
    const imgs = [...el.querySelectorAll('img')];
    let states = [];
    let code = os.store.get('state', 'NY');
    let top = 0;        // which of the two images is the one showing
    let busy = false;   // the next seal is on its way in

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

    // The seals seen and the way back through them; past either end, a different one, any of
    // the others, at random. The next is fetched ahead of the tap (lib/nav.js).
    const seen = trail({
      async next() {
        if (states.length < 2) return null;
        let c;
        do c = states[Math.floor(Math.random() * states.length)].code; while (c === seen.now);
        const img = new Image();
        img.src = new URL(fileOf(c), base).href;
        await img.decode().catch(() => {});
        return c;
      },
    });
    // A tap on the left quarter or a swipe to the right goes back, the other way goes on.
    nav(el, os, {
      rgb: '255, 255, 255',
      strength: 0.14,
      slide: el.firstChild,   // the page that slides
      async go(dir) {
        if (busy || states.length < 2) return;
        busy = true;
        imgs[top].style.opacity = 0;   // the page coming in is empty until its seal is in hand
        let c = seen.step(dir);
        if (c == null) {
          c = await seen.take();
          if (c != null) { if (dir < 0) seen.prepend(c); else seen.add(c); }
        }
        if (c == null) { imgs[top].style.opacity = 1; busy = false; return; }
        await show(c);
        seen.fill();
      },
    });

    fetch(new URL('index.json', base)).then((r) => r.json()).then((index) => {
      states = index.states ?? [];
      if (!fileOf(code)) code = states[0]?.code;
      seen.add(code);
      show(code).then(() => seen.fill());
    }).catch(() => {});

    return {};
  },
};
