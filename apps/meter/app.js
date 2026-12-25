// Meter: the Somethin Meter. A panel meter for the chance of something happening.
//
// The reading comes from https://somethin-meter-proxy.noshado.ws/ , which hands back one
// prediction market at random from the most traded on Polymarket (the list behind it is
// rebuilt hourly): { title, question, prediction, probability, volume }. probability is
// the price of a Yes share, 0-1, which is the market's own estimate of the chance; the
// proxy only gives out markets between 15% and 95%, and never one within ten points of the
// last, so every reading swings the needle.
//
// As in the original (FCC Studio's Rolodex OS) a reading is taken when the app is opened
// and another when it is pressed: here, a tap anywhere. Left open, it takes a new one every
// EVERY ms. Nothing is fetched while the app is closed. The last reading is kept in
// os.store, so there is one to show at once, and when the meter cannot be reached: then
// the needle goes grey and still.
// Asked for through Quad's own server (deploy/serve.py, deploy/proxy.json): the service does
// not let a page from this origin read it directly.
const URL_ = '/proxy/meter/random';
const EVERY = 60000;     // ms between readings while open (the original's own timer, unused there, was 30 s)
const AGAIN = 200;       // ms a tap must wait after the last one (only to drop a double report of one touch)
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
       </div>`;
    const el = root.firstElementChild;
    const $ = (s) => el.querySelector(s);
    const needle = $('.mt-needle'), tremble = $('.mt-needle i');
    const num = $('.mt-read'), title = $('.mt-title span');

    let now = os.store.get('reading', null);   // the reading on show
    let failed = false;                        // the last attempt to take one did not work
    let busy = null;                           // the request under way (an AbortController)
    let next = 0, shake = 0, asked = 0;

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

    async function take(again) {
      if (!os.isOpen()) return;
      if (busy) { if (again !== true) return; busy.abort(); busy = null; }   // a tap: drop the one under way, ask afresh
      const ctl = busy = new AbortController();
      const giveUp = setTimeout(() => ctl.abort(), TIMEOUT);
      // Waiting: the needle falls back to nothing and the words say so.
      el.classList.add('mt-busy');
      needle.style.transform = `rotate(${angle(0)}deg)`;
      title.textContent = 'Loading';
      title.dataset.long = '';
      let got = null;
      try {
        const res = await fetch(URL_, { signal: ctl.signal, cache: 'no-store' });
        if (res.ok) got = reading(await res.json());
      } catch { /* no network, or the proxy will not answer this page: handled below */ }
      clearTimeout(giveUp);
      if (busy !== ctl) return;   // closed meanwhile
      busy = null;
      el.classList.remove('mt-busy');
      failed = !got;
      if (got) { now = got; os.store.set('reading', got); }
      draw();
      clearTimeout(next);
      next = setTimeout(take, EVERY);
    }

    // The needle is never quite still while the meter is live, as on the original.
    function quiver() {
      tremble.style.transform = failed || !now ? '' : `rotate(${(Math.random() - 0.5).toFixed(2)}deg)`;
      shake = setTimeout(quiver, 120 + Math.random() * 220);
    }

    // A tap anywhere takes another reading.
    let down = null;
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointercancel', () => { down = null; });
    el.addEventListener('pointerup', (e) => {
      const tap = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 24 * os.scale();
      down = null;
      if (!tap || performance.now() - asked < AGAIN) return;
      asked = performance.now();
      take(true);
    });

    draw();
    return {
      show() {
        asked = performance.now();
        take();
        quiver();
      },
      hide() {
        clearTimeout(next);
        clearTimeout(shake);
        busy?.abort();
        busy = null;
        el.classList.remove('mt-busy');
        tremble.style.transform = '';
      },
    };
  },
};
