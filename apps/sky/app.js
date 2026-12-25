// Sky: the colour of the New York sky, now and before.
//
// After the NYC Sky Colors app in FCC Studio's Rolodex OS. The data is FCC's own service,
// https://nyc-sky-colors.fcc.lol : every 15 minutes it takes a frame from a camera on top of
// One Vanderbilt and averages four patches of sky, looking west, north-west, north-east and
// east. GET /api?date=YYYY-MM-DD gives a New York day's samples; /api/available-dates says
// which days were recorded (back to September 2025). No key is needed.
//
// The panel is the panorama: four flat bands, west to east. The strip along the bottom is
// the whole day being looked at, midnight to midnight, with a mark at the sample showing.
// Drag sideways anywhere and the mark follows the finger: the width of the panel is a day,
// and going off either end carries on into the day before or after. A flick coasts. A tap
// on the strip goes to that time of day; a tap anywhere else comes back to now.
//
// The last three days are kept in os.store, so it opens on a colour at once and still has
// something to show with no network. It asks the service only while open, once just after
// each quarter-hour, which is as often as the service has anything new.

const API = 'https://nyc-sky-colors.fcc.lol/api';
const DIRS = ['west', 'north-west', 'north-east', 'east'];
const SLOT = 7.5;              // px for a quarter of an hour: 96 of them across the panel
const STRIP_TOP = 588;         // the day strip is 108 px tall (two thirds of a colour's width), 24 px above the bottom edge
const QUARTER = 15 * 60 * 1000;
const KEEP_DAYS = 3;           // days kept in os.store
const DATES_FRESH = 12 * 3600 * 1000;
const FIRST_DAY = '2025-09-29';

const nyDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const today = () => nyDay.format(new Date());
// The calendar day `by` days from a YYYY-MM-DD one.
function shift(date, by) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
}
const HEX = /^#[0-9a-f]{6}$/i;

// A sample is { d: '2026-12-24', t: '16:15', m: 975 (minutes into the day), c: [w, nw, ne, e] }.
// Kept in os.store as 'HH:MM' followed by the four colours, six hex digits each.
const pack = (s) => s.t + s.c.map((c) => c.slice(1)).join('');
function unpack(d, str) {
  const t = str.slice(0, 5);
  const c = [0, 1, 2, 3].map((i) => `#${str.slice(5 + i * 6, 11 + i * 6)}`);
  return sample(d, t, c);
}
function sample(d, t, c) {
  if (!/^\d\d:\d\d$/.test(t) || c.length !== 4 || !c.every((x) => HEX.test(x))) return null;
  return { d, t, m: Number(t.slice(0, 2)) * 60 + Number(t.slice(3)), c: c.map((x) => x.toLowerCase()) };
}

// 0 (black) to 1 (white): how light the four colours are together, as the eye has it.
function lightness(colors) {
  let sum = 0;
  for (const hex of colors) {
    const n = parseInt(hex.slice(1), 16);
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    sum += 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  }
  return sum / colors.length;
}

function clock(t) {
  const h = Number(t.slice(0, 2));
  // always five characters, so the line does not shift as the hour gains a digit
  return [`${h % 12 || 12}:${t.slice(3)}`.padStart(5, '\u2007'), h < 12 ? 'AM' : 'PM'];
}
// A day as "December 23, 2026". It is at the left of its row and the time at the right, so
// its changing length moves nothing else.
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function dayName(d) {
  const [y, m, day] = d.split('-').map(Number);
  return `${MONTH_NAMES[m - 1].toUpperCase()} ${day}, ${y}`;
}

export default {
  id: 'sky',
  name: 'NYC Sky Colors',
  color: '#8fb8e8',

  mount(root, os) {
    const band = DIRS.map(() => '<i></i>').join('');
    // Everything written on the sky is there twice, once in black and once in white; which
    // one shows depends on how light the sky is, and the change is a cross-fade.
    const words =
      `<div class="sky-dirs">${['W', 'NW', 'NE', 'E'].map((d) => `<span>${d}</span>`).join('')}</div>
       <div class="sky-mid">
         <div class="sky-time"><b data-k="time"></b><small data-k="half"></small></div>
         <div class="sky-day" data-k="day"></div>
         <div class="sky-note" data-k="note"></div>
       </div>
       <div class="sky-hex">${DIRS.map((_, i) => `<span data-k="hex${i}"></span>`).join('')}</div>`;
    root.innerHTML =
      `<div class="sky">
         <div class="sky-bands sky-back">${band}</div>
         <div class="sky-bands sky-front">${band}</div>
         <canvas class="sky-strip" width="97" height="4"></canvas>
         <div class="sky-ink sky-dark">${words}</div>
         <div class="sky-ink sky-light">${words}</div>
         <div class="sky-cur"></div>
         <div class="sky-empty"><b>NEW YORK SKY</b><span></span></div>
       </div>`;
    const el = root.firstElementChild;
    const back = [...el.querySelectorAll('.sky-back i')];
    const frontEl = el.querySelector('.sky-front');
    const front = [...frontEl.children];
    const strip = el.querySelector('.sky-strip');
    const pen = strip.getContext('2d');
    const emptyNote = el.querySelector('.sky-empty span');
    const slots = {};   // key -> the two elements (black and white) that say it
    for (const node of el.querySelectorAll('[data-k]')) (slots[node.dataset.k] ??= []).push(node);
    const said = {};
    const say = (key, text) => {
      if (said[key] === text) return;
      said[key] = text;
      for (const node of slots[key]) node.textContent = text;
    };

    // ---- what is known ----
    const days = new Map();    // date -> samples in order, for every day loaded
    const none = new Set();    // days the service has nothing for
    let dates = null;          // every recorded day, oldest first, when known
    let datesAt = 0;
    let line = [];             // the loaded days end to end, oldest first: what is scrubbed
    let at = -1;               // index in line of the sample showing
    let live = true;           // showing the newest, and following it
    let open = false;
    let offline = false;
    let shown = null;          // the colours on screen
    let stripDay = null;

    {
      const kept = os.store.get('cache', null);
      if (kept?.days) {
        for (const [d, list] of Object.entries(kept.days)) {
          const got = list.map((str) => unpack(d, str)).filter(Boolean);
          if (got.length) days.set(d, got);
        }
      }
      if (Array.isArray(kept?.dates)) { dates = kept.dates; datesAt = kept.datesAt || 0; }
    }
    function keep() {
      const out = {};
      for (const d of [...days.keys()].sort().slice(-KEEP_DAYS)) out[d] = days.get(d).map(pack);
      os.store.set('cache', { days: out, dates, datesAt });
    }

    // The loaded days as one line. Only an unbroken run back from the newest counts, so a
    // day loaded out of turn cannot open a hole in it.
    function relink() {
      const here = line[at];
      const order = [...days.keys()].sort();
      line = order.flatMap((d) => days.get(d));
      if (!line.length) { at = -1; return; }
      if (live || !here) { at = line.length - 1; return; }
      let i = line.findIndex((s) => s.d === here.d && s.m >= here.m);
      if (i < 0) i = line.findIndex((s) => s.d > here.d) - 1;
      at = i < 0 ? line.length - 1 : i;
    }

    // ---- drawing ----
    let fade = null;
    function colour(colors, ms) {
      if (shown && colors.every((c, i) => c === shown[i])) return;
      fade?.cancel();
      fade = null;
      if (shown && ms > 0 && open) {
        back.forEach((b, i) => { b.style.backgroundColor = shown[i]; });
        front.forEach((f, i) => { f.style.backgroundColor = colors[i]; });
        fade = frontEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease-out' });
      } else {
        front.forEach((f, i) => { f.style.backgroundColor = colors[i]; });
      }
      shown = colors;
      // Black words on a light sky, white on a dark one; a little slack so it does not
      // flicker between the two at dusk.
      const l = lightness(colors);
      const dark = el.classList.contains('on-light') ? l > 0.16 : l > 0.2;
      el.classList.toggle('on-light', dark);
    }
    // The strip: the line of samples with the one showing in the middle, under a mark that
    // stays put: 48 quarter-hours back to its left and 48 on to its right (black past the
    // newest). It is 97 slots, so the middle one is centred on the panel.
    function drawStrip() {
      const now = `${at}/${line.length}/${line[0]?.d}`;
      if (stripDay === now) return;
      stripDay = now;
      pen.fillStyle = '#000';
      pen.fillRect(0, 0, 97, 4);
      for (let x = 0; x < 97; x++) {
        const s = line[at - 48 + x];
        if (s) s.c.forEach((c, row) => { pen.fillStyle = c; pen.fillRect(x, row, 1, 1); });
      }
    }
    function draw(ms = 0) {
      const s = line[at];
      el.classList.toggle('none', !s);
      if (!s) {
        emptyNote.textContent = offline ? 'Can\u2019t reach the sky just now.' : '';
        return;
      }
      colour(s.c, ms);
      const [time, half] = clock(s.t);
      say('time', time);
      say('half', half);
      say('day', dayName(s.d));
      say('note', live && offline ? 'OFFLINE' : '');
      s.c.forEach((c, i) => say(`hex${i}`, c.toUpperCase()));
      drawStrip();
    }

    // ---- the service ----
    let stop = null;   // aborts whatever is being fetched
    async function ask(path) {
      const reply = await fetch(API + path, { signal: stop.signal, cache: 'no-store' });
      // 400 is how it says "nothing recorded for that day".
      if (reply.status === 400) return null;
      if (!reply.ok) throw new Error(`sky: ${reply.status}`);
      return reply.json();
    }
    const loading = new Map();   // date -> promise, so a day is asked for once at a time
    function loadDay(d) {
      if (!loading.has(d)) {
        loading.set(d, ask(`?date=${d}`).then((data) => {
          const got = (data?.intervals || []).map((n) => sample(d, n.time, DIRS.map((k) => n.colors?.[k] || ''))).filter(Boolean)
            .sort((a, b) => a.m - b.m);
          if (!got.length) { if (d !== today()) none.add(d); return false; }
          const had = days.get(d);
          const fresh = !had || had.length !== got.length || pack(had[had.length - 1]) !== pack(got[got.length - 1]);
          days.set(d, got);
          return fresh;
        }).finally(() => loading.delete(d)));
      }
      return loading.get(d);
    }
    async function loadDates() {
      if (dates && Date.now() - datesAt < DATES_FRESH) return;
      const data = await ask('/available-dates');
      const got = (data?.availableDates || []).map((n) => n.date).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort();
      if (got.length) { dates = got; datesAt = Date.now(); keep(); }
    }
    // The recorded day before this one, or null at the beginning.
    function before(d) {
      if (dates) {
        let i = dates.length - 1;
        while (i >= 0 && dates[i] >= d) i--;
        let best = i >= 0 ? dates[i] : null;
        // The list can be half a day old: a day already in hand counts too.
        for (const k of days.keys()) if (k < d && (!best || k > best)) best = k;
        return best;
      }
      let p = shift(d, -1);
      while (none.has(p)) p = shift(p, -1);
      return p >= FIRST_DAY ? p : null;
    }

    // Make the line whole from the newest day back to `d`'s neighbour, then draw.
    let reaching = false;
    async function reachBack() {
      if (reaching || !open || !line.length) return;
      reaching = true;
      try {
        for (let tries = 0; tries < 6 && open && at >= 0 && at < 192; tries++) {
          const d = before(line[0].d);
          if (!d) break;
          await loadDay(d);
          if (days.has(d)) { relink(); draw(); }
        }
      } catch { /* no network: the line simply ends here for now */ }
      reaching = false;
    }

    // Today's samples (and, new to it or just past midnight, the days before).
    async function refresh() {
      const now = today();
      try {
        const want = [now];
        // Days in the store older than the newest two would leave a gap: drop them from the
        // line unless they join up.
        const y = before(now) || shift(now, -1);
        if (!days.has(y)) want.push(y);
        const got = await Promise.all(want.map(loadDay));
        if (!open) return false;
        offline = false;
        // Forget stored days that no longer join on to the newest ones.
        const joined = new Set();
        for (let d = [...days.keys()].sort().pop(); d && days.has(d); d = before(d)) joined.add(d);
        for (const d of [...days.keys()]) if (!joined.has(d)) days.delete(d);
        relink();
        draw(live ? 2400 : 0);
        keep();
        loadDates().catch(() => {});
        return got[0];
      } catch (err) {
        if (err?.name === 'AbortError' || !open) return false;
        offline = true;
        draw();
        return false;
      }
    }

    // Once just after each quarter-hour (the service takes a little while to have the new
    // sample), and once more two minutes on if it was not there yet.
    let timer = 0;
    function schedule(again = false) {
      clearTimeout(timer);
      if (!open) return;
      const now = Date.now();
      const wait = again ? 120000 : QUARTER - (now % QUARTER) + 50000;
      timer = setTimeout(async () => {
        const fresh = await refresh();
        schedule(!fresh && !again && !offline);
      }, wait);
    }

    // ---- the finger ----
    let drag = null;     // { id, x, from, moved, trail }
    let coast = 0;       // the animation frame of a flick still running
    function go(i, ms) {
      i = Math.max(0, Math.min(line.length - 1, i));
      if (i === at) return false;
      at = i;
      live = at === line.length - 1;
      draw(ms);
      if (at < 192) reachBack();
      return true;
    }
    function halt() { cancelAnimationFrame(coast); coast = 0; }
    const px = (e) => (e.clientX - el.getBoundingClientRect().left) / os.scale();
    const py = (e) => (e.clientY - el.getBoundingClientRect().top) / os.scale();

    el.addEventListener('pointerdown', (e) => {
      if (drag || !line.length) return;
      halt();
      // `from` is where the line was when the finger came down, less what it has grown by
      // at the old end since (days loaded while dragging shift every index).
      drag = { id: e.pointerId, x: px(e), y: py(e), from: at, size: line.length, moved: false, trail: [[performance.now(), px(e)]] };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const x = px(e);
      const dx = x - drag.x;
      if (!drag.moved && Math.abs(dx) < 10) return;
      drag.moved = true;
      drag.trail.push([performance.now(), x]);
      if (drag.trail.length > 5) drag.trail.shift();
      const grown = line.length - drag.size;
      go(drag.from + grown - Math.round(dx / SLOT), 120);   // the strip goes with the finger, under the mark
    });
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      if (!d.moved) {
        if (e.type !== 'pointerup') return;
        if (d.y >= STRIP_TOP) {
          // A tap on the strip: the time under the finger comes to the middle.
          go(at + Math.round((d.x - 360) / SLOT), 500);
        } else if (!live) {
          go(line.length - 1, 700);
        }
        return;
      }
      // A flick carries on, slowing.
      const [t0, x0] = d.trail[0];
      const [t1, x1] = d.trail[d.trail.length - 1];
      let v = t1 - t0 > 8 && performance.now() - t1 < 80 ? (x1 - x0) / (t1 - t0) : 0;   // px per ms
      if (Math.abs(v) < 0.8) return;
      v = -Math.max(-6, Math.min(6, v));   // the line runs the other way to the finger
      let pos = at * SLOT;
      let size = line.length;
      let last = performance.now();
      const step = (now) => {
        coast = 0;
        if (!open) return;
        const dt = Math.min(50, now - last);
        last = now;
        pos += (line.length - size) * SLOT;   // days were added at the old end
        size = line.length;
        pos += v * dt;
        v *= Math.exp(-dt / 420);
        go(Math.round(pos / SLOT), 120);
        if (Math.abs(v) < 0.03 || pos <= 0 || pos >= (line.length - 1) * SLOT) return;
        coast = requestAnimationFrame(step);
      };
      coast = requestAnimationFrame(step);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);

    // The first frame, and the picture on the home screen: the last sky seen.
    relink();
    draw();
    // Nothing kept (a first start, or the first after a reboot): fetch today's sky now, closed,
    // so the tile on the home screen has something to show.
    // Tried a few times, a quarter of a minute apart: just after a start the network may not be up yet.
    if (!line.length) (async () => {
      for (let tries = 0; tries < 8 && !line.length; tries++) {
        if (tries) await new Promise((done) => setTimeout(done, 15000));
        if (line.length || open) return;   // opened meanwhile: the app is fetching for itself
        try {
          stop = new AbortController();
          const now = today();
          await Promise.all([now, shift(now, -1)].map(loadDay));
          if (open) return;
          relink();
          if (!line.length) continue;
          draw();
          keep();
          os.picture?.();
        } catch { /* not reachable yet */ }
      }
    })();

    return {
      show() {
        open = true;
        stop = new AbortController();
        live = true;
        relink();
        draw();
        refresh().then(() => schedule());
      },
      hide() {
        open = false;
        clearTimeout(timer);
        halt();
        stop?.abort();
        drag = null;
        fade?.cancel();
        fade = null;
        // Back to now, so the tile on the home screen is the latest sky.
        live = true;
        relink();
        draw();
      },
    };
  },
};
