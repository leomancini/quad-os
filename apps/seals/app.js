// Seals: the great seal of a US state, and nothing else. Tap for a different one: it
// switches at once, with no fade.
//
// The seals are in seals/<CODE>.webp, 640 px with a clear ground, listed in index.json
// (tools/fetch-seals.py makes both, from https://leomancini.net/us-state-seals-api). Only the
// seal shown is held.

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

    const fileOf = (c) => states.find((s) => s.code === c)?.file;

    // Put a seal in an image and resolve once it is decoded, so it never appears half drawn.
    function fill(img, c) {
      img.src = new URL(fileOf(c), base).href;
      img.alt = states.find((s) => s.code === c)?.name ?? '';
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

    // A different seal: any of the others, at random.
    function another() {
      if (busy || states.length < 2) return;
      let next;
      do next = states[Math.floor(Math.random() * states.length)].code; while (next === code);
      show(next);
    }

    let down = null;
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', (e) => {
      const tapped = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 30 * (os.scale() || 1);
      down = null;
      if (tapped) another();
    });
    el.addEventListener('pointercancel', () => { down = null; });

    fetch(new URL('index.json', base)).then((r) => r.json()).then((index) => {
      states = index.states ?? [];
      if (!fileOf(code)) code = states[0]?.code;
      show(code);
    }).catch(() => {});

    return {};
  },
};
