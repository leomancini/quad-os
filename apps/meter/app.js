// Meter: the Somethin Meter. A panel meter for the chance of something happening.
//
// The reading comes from https://somethin-meter-proxy.noshado.ws/ , which hands back one
// prediction market at random from the most traded on Polymarket (the list behind it is
// rebuilt hourly): { title, question, prediction, probability, volume }. probability is
// the price of a Yes share, 0-1, which is the market's own estimate of the chance; the
// proxy only gives out markets between 15% and 95%, and never one within ten points of the
// last, so every reading swings the needle.
//
// A tap on the right half goes on to another reading, a tap on the left half back to the one
// before. Left open, it goes on by itself every EVERY ms. The next reading is fetched ahead
// while the app is open, so going on is immediate. The last reading is kept in
// os.store, so there is one to show at once, and when the meter cannot be reached: then
// the needle goes grey and still.
// Asked for through Quad's own server (deploy/serve.py, deploy/proxy.json): the service does
// not let a page from this origin read it directly.
const URL_ = '/proxy/meter/random';
const EVERY = 60000;     // ms between readings while open (the original's own timer, unused there, was 30 s)
const AGAIN = 200;       // ms a tap must wait after the last one (only to drop a double report of one touch)
const SETTLE = 450;      // ms the waiting state lasts at least (its fades take 300)
const TIMEOUT = 9000;    // ms before a request is given up on
const PIVOT = { x: 360, y: 536 };
const R = 296;           // the dial: a half circle over the pivot
const ROOM = 180;        // px of height the question may take (four lines at the largest size)

// The needle's turn from straight up: 0% lies flat to the left, 100% flat to the right.
const angle = (p) => p * 180 - 90;

// The dial, as on the Rolodex: a half-circle rim, a tick every 5% inside it, and 0%, 50%
// and 100% named. Drawn once.
function scale() {
  const at = (r, deg) => {
    const a = (deg - 180) * Math.PI / 180;   // 0 = flat left, 180 = flat right
    return [(PIVOT.x + r * Math.cos(a)).toFixed(1), (PIVOT.y + r * Math.sin(a)).toFixed(1)];
  };
  let ticks = '';
  for (let i = 0; i <= 20; i++) {
    const [ax, ay] = at(R, i * 9), [bx, by] = at(R - 24, i * 9);
    ticks += `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"/>`;
  }
  const label = (deg, text, anchor) => { const [x, y] = at(R - 50, deg); return `<text x="${x}" y="${y}" text-anchor="${anchor}">${text}</text>`; };
  return `<svg class="mt-scale" viewBox="0 0 720 720" width="720" height="720" aria-hidden="true">
    <path d="M${PIVOT.x - R} ${PIVOT.y} A${R} ${R} 0 0 1 ${PIVOT.x + R} ${PIVOT.y}"/>${ticks}
    ${label(4, '0%', 'start')}${label(90, '50%', 'middle')}${label(176, '100%', 'end')}</svg>`;
}

// What the proxy sent, if it is a reading at all.
function reading(data) {
  const p = Number(data?.probability);
  if (!Number.isFinite(p) || p < 0 || p > 1) return null;
  const title = String(data.title || [data.question, data.prediction].filter(Boolean).join(': ') || '').trim();
  if (!title) return null;
  return { title: title.slice(0, 160), p, volume: Number(data.volume) || 0, at: Date.now() };
}

export default {
  id: 'meter',
  name: 'Meter',
  color: '#ff4444',   // the needle

  mount(root, os) {
    root.innerHTML =
      `<div class="mt">
         ${scale()}
         <div class="mt-read"></div>
         <div class="mt-needle"><i></i></div>
         <div class="mt-hub"></div>
         <div class="mt-title"><span></span></div>
         <div class="mt-side mt-left"></div>
         <div class="mt-side mt-right"></div>
       </div>`;
    const el = root.firstElementChild;
    const $ = (s) => el.querySelector(s);
    const needle = $('.mt-needle'), tremble = $('.mt-needle i');
    const num = $('.mt-read'), title = $('.mt-title span');

    let now = os.store.get('reading', null);   // the reading on show
    let failed = false;                        // the last attempt to take one did not work
    let next = 0, shake = 0, asked = 0, asks = 0;

    function draw() {
      el.classList.toggle('mt-stale', failed);
      if (!now) {
        needle.style.transform = `rotate(${angle(0)}deg)`;
        num.textContent = '';
        title.textContent = failed ? 'Failed to load data' : 'Loading';
        return;
      }
      needle.style.transform = `rotate(${angle(now.p).toFixed(2)}deg)`;
      // one decimal, unless it is a nought
      num.textContent = `${(now.p * 100).toFixed(1).replace(/\.0$/, '')}%`;
      title.textContent = now.title;
      // The largest of the three sizes at which the question fits above the bottom edge.
      for (const size of ['', 1, 2]) {
        title.dataset.long = size;
        if (title.offsetHeight <= ROOM) break;
      }
    }

    // The readings seen since the start, in order, and which of them is on show: a tap on
    // the left half steps back through them, one on the right half steps on.
    const past = now ? [now] : [];
    let place = past.length - 1;
    function put(r) {
      now = r;
      failed = false;
      os.store.set('reading', r);
      draw();
    }
    function add(r) {
      past.push(r);
      if (past.length > 100) past.shift();
      place = past.length - 1;
      put(r);
    }
    function rearm() {
      clearTimeout(next);
      next = setTimeout(go, EVERY, 1);
    }

    // The next reading is fetched ahead, as soon as one is on show, so that a tap (or the
    // minute's turn) has it in hand already. { ctl, ready, got }
    let spare = null;
    function fillSpare() {
      if (spare || !os.isOpen()) return;
      const ctl = new AbortController();
      const item = spare = { ctl, got: undefined };
      const giveUp = setTimeout(() => ctl.abort(), TIMEOUT);
      item.ready = fetch(URL_, { signal: ctl.signal, cache: 'no-store' })
        .then((res) => (res.ok ? res.json().then(reading) : null))
        .catch(() => null)   // no network, or the proxy will not answer this page
        .then((got) => {
          clearTimeout(giveUp);
          item.got = got;
          if (!got && spare === item) spare = null;
          return got;
        });
    }

    let waiting = 0;   // the wait under way for a reading not yet in hand (0: none)
    function settle() {
      waiting = 0;
      el.classList.remove('mt-busy');
    }
    // One reading on (by = 1) or back (by = -1).
    async function go(by = 1) {
      if (!os.isOpen()) return;
      if (by < 0) {
        if (place < 1) return;
        settle();
        place--;
        put(past[place]);
        return rearm();
      }
      if (place < past.length - 1) {   // on through ones already seen
        settle();
        place++;
        put(past[place]);
        return rearm();
      }
      if (spare?.got) {                // the one fetched ahead: at once
        const got = spare.got;
        spare = null;
        settle();
        add(got);
        fillSpare();
        return rearm();
      }
      if (waiting) return;             // already waiting for it
      // Not in hand yet: the needle falls back to nothing and the words say so.
      const mine = waiting = ++asks;
      clearTimeout(next);
      el.classList.add('mt-busy');
      needle.style.transform = `rotate(${angle(0)}deg)`;
      title.textContent = 'Loading';
      title.dataset.long = '';
      const began = performance.now();
      fillSpare();
      const item = spare;
      const got = item ? await item.ready : null;
      // A quick answer waits until the old number has faded out and the needle has fallen:
      // changed half way through, they flicker.
      const early = SETTLE - (performance.now() - began);
      if (early > 0) await new Promise((done) => setTimeout(done, early));
      if (waiting !== mine) return;    // closed, or stepped back, meanwhile
      if (spare === item) spare = null;
      settle();
      if (got) add(got);
      else { failed = true; draw(); }
      fillSpare();
      rearm();
    }

    // The needle is never quite still while the meter is live, as on the original.
    function quiver() {
      tremble.style.transform = failed || !now ? '' : `rotate(${(Math.random() - 0.5).toFixed(2)}deg)`;
      shake = setTimeout(quiver, 120 + Math.random() * 220);
    }

    // A tap on the right half goes on to another reading, one on the left half back to the last.
    let down = null;
    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY };
      // A soft glow at the side being pressed, there the moment the finger lands (none on
      // the left when there is nothing to go back to).
      const box = el.getBoundingClientRect();
      const left = e.clientX - box.left < box.width / 2;
      if (!left || place > 0) press(el.querySelector(left ? '.mt-left' : '.mt-right'));
    });
    let pressed = null, pressedAt = 0, lift = 0;
    function press(side) {
      clearTimeout(lift);
      pressed?.classList.remove('on');
      pressed = side;
      pressedAt = performance.now();
      side.classList.add('on');
    }
    // Off when the finger lifts, but never so soon that a quick tap shows nothing.
    function release() {
      const side = pressed;
      if (!side) return;
      pressed = null;
      lift = setTimeout(() => side.classList.remove('on'), Math.max(0, 140 - (performance.now() - pressedAt)));
    }
    el.addEventListener('pointercancel', () => { down = null; release(); });
    el.addEventListener('pointerup', (e) => {
      const tap = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 24 * os.scale();
      down = null;
      release();
      if (!tap || performance.now() - asked < AGAIN) return;
      asked = performance.now();
      const box = el.getBoundingClientRect();
      const left = e.clientX - box.left < box.width / 2;
      go(left && place > 0 ? -1 : 1);
    });

    draw();
    // Nothing kept (a first start, or the first after a reboot): take one reading now, closed,
    // so the tile on the home screen has something to show.
    // Tried a few times, a quarter of a minute apart: just after a start the network may not be up yet.
    if (!now) (async () => {
      for (let tries = 0; tries < 8 && !now; tries++) {
        if (tries) await new Promise((done) => setTimeout(done, 15000));
        if (now || os.isOpen()) return;   // opened meanwhile: the app is asking for itself
        try {
          const res = await fetch(URL_, { signal: AbortSignal.timeout(TIMEOUT), cache: 'no-store' });
          const got = res.ok ? reading(await res.json()) : null;
          if (!got || now || os.isOpen()) continue;
          add(got);
          os.picture?.();
        } catch { /* not reachable yet */ }
      }
    })();
    return {
      show() {
        asked = performance.now();
        // The app opens to the reading its tile was showing; the next is taken a minute on
        // (or at a tap). With none in hand, one is taken now.
        if (now) { draw(); rearm(); fillSpare(); }
        else go(1);
        quiver();
      },
      hide() {
        clearTimeout(next);
        clearTimeout(shake);
        settle();
        if (spare && !spare.got) { spare.ctl.abort(); spare = null; }   // one already in hand is kept
        if (now) draw();   // not left saying Loading
        tremble.style.transform = '';
      },
    };
  },
};
