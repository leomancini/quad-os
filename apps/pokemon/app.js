// Pokémon: a random entry from the public PokéAPI (pokeapi.co), after the app of the same
// name in FCC Studio's Rolodex OS. It shows what that one shows: the official artwork, the
// name, the types, and number, height, weight and abilities. A tap anywhere (or a sideways
// swipe) stands in for the encoder press and brings another; left alone it moves on every
// 30 seconds. It is a viewer, nothing more.
//
// Network: one JSON request and one image request per advance, only while the app is open.
// The last entry is kept (its JSON in os.store, its image in the Cache API, since the
// image host only lets the browser's own cache keep it for five minutes), so the app has
// something to show at once, on its tile, and with no network.

const API = 'https://pokeapi.co/api/v2/pokemon/';
const COUNT = 1025;        // ids 1 to 1025, as the original draws them
const FIRST = 151;         // the original set: ids 1 to 151
const HOLD_MS = 600;       // a press this long swaps between the original set and all of them
const HOLD = 10000;        // ms each one is held
const TIMEOUT = 12000;     // ms before a request is given up
const FADE = 450;          // ms, matches app.css
const SHELF = 'quad-pokemon';   // Cache API cache holding the one kept image
const NAME_FONT = '600 100px "Barlow Condensed"';
const FACT_FONT = '600 100px "Barlow Semi Condensed"';

// The original's badge colours.
const TYPE = {
  normal: '#A8A878', fire: '#F08030', water: '#6890F0', electric: '#F8D030', grass: '#78C850',
  ice: '#98D8D8', fighting: '#C03028', poison: '#A040A0', ground: '#E0C068', flying: '#A890F0',
  psychic: '#F85888', bug: '#A8B820', rock: '#B8A038', ghost: '#705898', dragon: '#7038F8',
  dark: '#705848', steel: '#B8B8D0', fairy: '#EE99AC',
};
const typeColor = (t) => TYPE[t] || '#68A090';
// The card is filled with its type's colour, so the ink is whichever of near-black and white
// reads better on it.
const inkOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.24 ? '#111' : '#fff';
};

let measure = null;
function widthOf(text, font, spacing = 0) {
  measure ??= document.createElement('canvas').getContext('2d');
  measure.font = font;
  return measure.measureText(text).width + spacing * 100 * text.length;
}
// The largest size up to `max` at which `text` fits `room` px on one line.
const fit = (text, font, room, max, spacing) => Math.min(max, Math.floor((100 * room) / Math.max(1, widthOf(text, font, spacing))));

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// Keep only what is shown: the full answer is some 370 kB of JSON.
function slim(d) {
  return {
    id: d.id,
    name: String(d.name),
    height: d.height,
    weight: d.weight,
    types: (d.types || []).map((t) => t.type.name),
    abilities: (d.abilities || []).map((a) => a.ability.name),
    art: d.sprites?.other?.['official-artwork']?.front_default || null,
    sprite: d.sprites?.front_default || null,
  };
}


function makeCard() {
  const card = el('div', 'pk-card');
  const no = el('div', 'pk-no');
  const digits = el('span');
  no.append(digits);
  const types = el('div', 'pk-types');
  const art = el('div', 'pk-art');
  const name = el('div', 'pk-name');
  const facts = el('div', 'pk-facts');
  const fact = (label, cls) => {
    const box = el('div', `pk-fact ${cls}`);
    const value = el('div', 'pk-value');
    box.append(el('div', 'pk-label', label), value);
    facts.append(box);
    return value;
  };
  const height = fact('Height', 'pk-h');
  const weight = fact('Weight', 'pk-w');
  const abilities = fact('Abilities', 'pk-a');
  card.append(art, no, types, name, facts);
  return { card, digits, types, art, name, height, weight, abilities, entry: null };
}

function fill(c, e) {
  c.entry = e;
  c.digits.textContent = String(e.id).padStart(4, '0');
  c.types.replaceChildren(...e.types.map((t) => el('span', 'pk-type', t)));
  c.card.style.setProperty('--type', typeColor(e.types[0]));
  c.card.style.setProperty('--ink', inkOn(typeColor(e.types[0])));
  c.name.textContent = e.name;
  c.height.textContent = `${(e.height / 10).toFixed(1)} m`;
  c.weight.textContent = `${(e.weight / 10).toFixed(1)} kg`;
  c.abilities.textContent = e.abilities.map((a) => a.replace(/-/g, ' ')).join(', ') || 'None';
  size(c);
}
// Set the name as large as its length allows. The abilities keep their size and are cut
// short with an ellipsis when they run out of room.
// Measured on a canvas, not in the page: a closed app's window is not laid out.
function size(c) {
  if (!c.entry) return;
  c.name.style.fontSize = `${fit(c.entry.name.toUpperCase(), NAME_FONT, 648, 60, 0.01)}px`;
}
// Where the drawing itself lies in its picture: the pictures come with uneven empty margins,
// so one centred by its frame looks off. Fractions of the picture: the box around everything
// that is not clear, and the middle of its weight across. Null if it cannot be read.
function inked(img) {
  try {
    const N = 96;
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    g.canvas.width = g.canvas.height = N;
    g.drawImage(img, 0, 0, N, N);
    const a = g.getImageData(0, 0, N, N).data;
    let x0 = N, y0 = N, x1 = -1, y1 = -1, sum = 0, sx = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const v = a[(y * N + x) * 4 + 3];
      if (v < 24) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      sum += v; sx += v * (x + 0.5);
    }
    if (x1 < 0) return null;
    return { x0: x0 / N, y0: y0 / N, x1: (x1 + 1) / N, y1: (y1 + 1) / N, mx: sx / sum / N };
  } catch { return null; }
}
// Set the drawing in the room it has (ROOM, the art's box in app.css): as large as fits, its
// height centred, and across centred half way between its box's middle and its weight's (a
// long tail or an outstretched arm then no longer pushes the body off to one side).
const ROOM_W = 560, ROOM_H = 428;
function place(img, pixel) {
  const box = inked(img);
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!box || !w || !h) { img.style.cssText = 'left:0;top:0;width:100%;height:100%;object-fit:contain'; return; }
  const bw = (box.x1 - box.x0) * w, bh = (box.y1 - box.y0) * h;
  let k = Math.min(ROOM_W / bw, ROOM_H / bh);
  if (pixel && k > 1) k = Math.floor(k);   // sprites keep whole pixels
  const cx = ((box.x0 + box.x1) / 2 + box.mx) / 2;
  let left = ROOM_W / 2 - cx * w * k;
  left = Math.min(-box.x0 * w * k + (ROOM_W - bw * k), Math.max(-box.x0 * w * k, left));   // all of it stays in the room
  const top = ROOM_H / 2 - ((box.y0 + box.y1) / 2) * h * k;
  img.style.cssText = `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${(w * k).toFixed(1)}px;height:${(h * k).toFixed(1)}px`;
}
function setArt(c, img, pixel) {
  if (!img) { c.art.replaceChildren(); return; }
  img.className = pixel ? 'pk-img pk-pixel' : 'pk-img';
  place(img, pixel);
  img.alt = '';
  img.draggable = false;
  c.art.replaceChildren(img);
}

// ---- the kept image ----
const shelf = () => (globalThis.caches ? caches.open(SHELF) : Promise.reject(new Error('no Cache API')));
async function keepImage(url, blob) {
  try {
    const cache = await shelf();
    for (const req of await cache.keys()) if (req.url !== url) await cache.delete(req);
    await cache.put(url, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/png' } }));
  } catch { /* nowhere to keep it: the next start shows the entry without its picture until opened */ }
}
async function keptImage(url) {
  try {
    const hit = await (await shelf()).match(url);
    return hit ? await hit.blob() : null;
  } catch { return null; }
}
// A decoded <img> of a blob, ready to be put on screen without a flash.
async function picture(blob) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try { await img.decode(); } catch (err) { URL.revokeObjectURL(url); throw err; }
  return img;
}

import { tapSides, TAP_SLOP } from '../lib/sides.js';

export default {
  id: 'pokemon',
  name: 'Pokémon',
  color: '#F8D030',

  mount(root, os) {
    root.classList.add('pk');
    const cards = [makeCard(), makeCard()];
    let front = 0;                       // which card is showing
    const note = el('div', 'pk-note');   // a calm line when the network is not there
    const blank = el('div', 'pk-blank'); // shown only when there is nothing at all to show
    const track = el('div', 'pk-bar');   // a rounded track at the very bottom...
    const bar = el('i');                 // ...filled over the 30 s an entry is held
    track.append(bar);
    root.append(cards[0].card, cards[1].card, track, note, blank);
    const shade = tapSides(root);   // which side a tap landed on (lib/sides.js)
    // Which ones are drawn from: the original 151, or all of them. A long press swaps.
    let set = os.store.get('set', 'all') === 'first' ? 'first' : 'all';
    const anyId = () => 1 + Math.floor(Math.random() * (set === 'first' ? FIRST : COUNT));
    const badge = el('div', 'pk-set');
    root.append(badge);
    let badgeOff = 0;

    let open = false;
    let busy = false;
    let run = 0;            // bumped to disown a request in flight
    let ctl = null;         // its AbortController
    let timer = 0;          // the 30 s advance
    let progress = null;    // the bar's animation
    let shownAt = 0;        // when the showing entry came up (wall clock, kept with it)
    let stale = [];         // blob URLs no longer on screen, revoked one advance later

    const showing = () => cards[front].entry;
    const say = (text) => { note.textContent = text || ''; note.classList.toggle('on', !!text); };
    const setBlank = (text) => { blank.textContent = text || ''; blank.classList.toggle('on', !!text); root.classList.toggle('empty', !!text); };

    function schedule(ms) {
      clearTimeout(timer);
      progress?.cancel();
      progress = bar.animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(0)' }], { duration: HOLD, fill: 'forwards' });
      progress.currentTime = Math.max(0, HOLD - ms);
      timer = setTimeout(advance, ms);
    }
    function stop() {
      clearTimeout(timer);
      timer = 0;
      progress?.cancel();
      progress = null;
    }

    // Bring `entry` up on the back card and cross-fade to it.
    function swap(entry, img, pixel) {
      const next = cards[1 - front];
      const prev = cards[front];
      fill(next, entry);
      setArt(next, img, pixel);
      next.card.classList.add('on');
      prev.card.classList.remove('on');
      front = 1 - front;
      // The old picture's blob is let go one advance later, well after it has faded out.
      for (const url of stale) URL.revokeObjectURL(url);
      stale = [];
      const old = prev.art.querySelector('img');
      if (old?.src.startsWith('blob:')) stale.push(old.src);
      setTimeout(() => { if (cards[front] !== prev) { prev.art.replaceChildren(); } }, FADE + 50);
    }

    async function get(url, signal) {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
      return res;
    }

    // The entries seen, in order, and which of them is showing: a tap on the left goes back
    // through them, a tap on the right comes forward again and then on to new ones.
    const seen = [];
    let place = -1;

    // One entry and its picture, fetched: { entry, src, blob }.
    async function fetchOne(id, signal) {
      const entry = slim(await (await get(API + id, signal)).json());
      const src = entry.art || entry.sprite;
      const blob = src ? await (await get(src, signal)).blob() : null;
      return { entry, src, blob };
    }

    // The next two new ones are fetched ahead while one is showing, so going on is at once.
    // Only while the app is open; what was not finished when it closes is dropped.
    const AHEAD = 2;
    let ahead = [];          // [{ id, ready: a promise of fetchOne's answer, or of null if it failed }]
    let aheadCtl = null;
    function fillAhead() {
      if (!open) return;
      aheadCtl ||= new AbortController();
      while (ahead.length < AHEAD) {
        let id;
        do { id = anyId(); } while (id === showing()?.id || ahead.some((a) => a.id === id));
        const item = { id, done: false, ready: null };
        item.ready = fetchOne(id, aheadCtl.signal).then((got) => { item.done = true; return got; }, () => null);
        ahead.push(item);
      }
    }
    function dropAhead() {
      aheadCtl?.abort();
      aheadCtl = null;
      ahead = ahead.filter((a) => a.done);   // keep what is already in hand
    }

    // The next entry (by = 1: a new random one once past the last seen) or the one before
    // (by = -1): one JSON request and its one image (already in hand if it was fetched
    // ahead), decoded before the swap.
    async function advance(by = 1) {
      if (typeof by !== 'number') by = 1;   // called by the timer
      if (busy || !open) return;
      if (by < 0 && place < 1) return;      // nothing before the first
      busy = true;
      const mine = ++run;
      stop();
      root.classList.add('busy');
      if (!showing()) setBlank('Finding one');
      ctl = new AbortController();
      const { signal } = ctl;
      const giveUp = setTimeout(() => ctl?.abort(), TIMEOUT);
      try {
        let id = seen[place + by];
        const fresh = id == null;
        let got = null;
        if (fresh && ahead.length) {
          // one fetched ahead (or still on its way: wait for it, but no longer than a request may take)
          const item = ahead.shift();
          got = await Promise.race([item.ready, new Promise((done) => signal.addEventListener('abort', () => done(null)))]);
          if (got) id = item.id;
        }
        if (!got) {
          if (fresh) do { id = anyId(); } while (id === showing()?.id);
          got = await fetchOne(id, signal);
        }
        const { entry, src, blob } = got;
        const img = blob ? await picture(blob) : null;
        if (mine !== run || !open) { if (img) URL.revokeObjectURL(img.src); return; }
        swap(entry, img, !entry.art);
        if (fresh) { seen.length = place + 1; seen.push(id); if (seen.length > 200) seen.shift(); place = seen.length - 1; }
        else place += by;
        shownAt = Date.now();
        os.store.set('entry', { ...entry, at: shownAt });
        if (blob) keepImage(src, blob);
        say('');
        setBlank('');
      } catch (err) {
        if (mine !== run || !open) return;   // closed meanwhile: not a failure
        if (showing()) say('Offline \u00b7 showing the last one');
        else setBlank('Can\u2019t reach Pok\u00e9API.\nTap to try again.');
      } finally {
        clearTimeout(giveUp);
        if (mine === run) {
          busy = false;
          ctl = null;
          root.classList.remove('busy');
          if (open) { schedule(HOLD); fillAhead(); }
        }
      }
    }

    // ---- one finger: a tap on either half, or a sideways swipe ----
    let down = null;
    root.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      // A soft shade at the side being pressed (lib/sides.js; none on the left when there is
      // nothing before).
      const box = root.getBoundingClientRect();
      const left = (e.clientX - box.left) < box.width / 2;
      if (showing() && (!left || place > 0)) shade.press(left, e);
      // Held still (and not in the bottom strip, where a swipe up to close begins): the other set.
      const touch = down;
      if (e.clientY - box.top < box.height * 0.9) touch.hold = setTimeout(() => { if (down === touch) { touch.spent = true; shade.cancel(); swapSet(); } }, HOLD_MS);
    });
    function swapSet() {
      set = set === 'first' ? 'all' : 'first';
      os.store.set('set', set);
      badge.textContent = set === 'first' ? 'Original 151' : `All ${COUNT}`;
      badge.classList.add('on');
      clearTimeout(badgeOff);
      badgeOff = setTimeout(() => badge.classList.remove('on'), 1400);
      // What was fetched ahead and what lay ahead in the history belong to the other set.
      aheadCtl?.abort();
      aheadCtl = null;
      ahead = [];
      seen.length = Math.max(0, place + 1);
      advance(1);
    }
    // A finger that moves is not tapping: the shade goes at once.
    root.addEventListener('pointermove', (e) => {
      if (!down || e.pointerId !== down.id) return;
      const k = os.scale() || 1;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) / k > TAP_SLOP) { shade.cancel(); clearTimeout(down.hold); }
    });
    root.addEventListener('pointerup', (e) => {
      if (!down || e.pointerId !== down.id) return;
      const k = os.scale() || 1;
      const dx = (e.clientX - down.x) / k;
      const dy = (e.clientY - down.y) / k;
      clearTimeout(down.hold);
      const spent = down.spent;
      down = null;
      if (spent) return;   // it was a long press
      const tap = Math.abs(dx) < 14 && Math.abs(dy) < 14;
      const swipe = Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5;
      if (tap) shade.release(); else shade.cancel();
      // A tap on the left half goes back, on the right half goes on; a swipe likewise
      // (to the right is back, as if pulling the last one into view).
      const box = root.getBoundingClientRect();
      const left = (e.clientX - box.left) < box.width / 2;
      if (tap) {
        const back = left && showing();
        advance(back ? -1 : 1);
      }
      else if (swipe) advance(dx > 0 ? -1 : 1);
    });
    root.addEventListener('pointercancel', () => { clearTimeout(down?.hold); down = null; shade.cancel(); });

    // Fetch one while closed, so the tile on the home screen has something to show.
    // Tried again every quarter of a minute: just after a start the network may not be up yet.
    async function firstOne() {
      for (let tries = 0; tries < 40 && !showing(); tries++) {
        if (tries) await new Promise((done) => setTimeout(done, 15000));
        if (showing()) return;
        if (open) continue;   // open: the app is fetching for itself; look again once it is closed
        try {
          const id = anyId();
          const { entry, src, blob } = await fetchOne(id, AbortSignal.timeout(TIMEOUT));
          const img = blob ? await picture(blob) : null;
          if (showing() || open) { if (img) URL.revokeObjectURL(img.src); return; }
          swap(entry, img, !entry.art);
          seen.push(id);
          place = seen.length - 1;
          shownAt = Date.now();
          os.store.set('entry', { ...entry, at: shownAt });
          if (blob) keepImage(src, blob);
          setBlank('');
          os.picture?.();
        } catch { /* not reachable yet */ }
      }
    }

    // ---- the first frame: the entry kept from last time, without touching the network ----
    const saved = os.store.get('entry', null);
    const kept = saved && saved.id && saved.name && Array.isArray(saved.types) && Array.isArray(saved.abilities) ? saved : null;
    if (kept) {
      shownAt = kept.at || 0;
      fill(cards[0], kept);
      cards[0].card.classList.add('on');
      seen.push(kept.id);
      place = 0;
    } else {
      setBlank('Pok\u00e9mon');
      // Nothing kept (a first start, or the first after a reboot): fetch one now, closed, so
      // the tile on the home screen has something to show.
      firstOne();
    }
    // The kept picture comes off the shelf, and Barlow may not be in yet (the sizes above
    // were then measured with a stand-in). Both land after the shell has taken the tile's
    // picture, so when they have, ask for a new one (clearing a chip is how an app says
    // it has changed while closed).
    const src = kept && (kept.art || kept.sprite);
    const art = !src ? Promise.resolve() : keptImage(src).then((blob) => blob && picture(blob)).catch(() => null).then((img) => {
      if (!img) {
        // The kept entry's picture is not on the shelf (the browser was stopped between the
        // two being written): a card without its picture is no start, so begin afresh.
        if (open || cards[front] !== cards[0] || cards[0].entry !== kept) return;
        cards[0].entry = null;
        cards[0].card.classList.remove('on');
        seen.length = 0;
        place = -1;
        setBlank('Pok\u00e9mon');
        return firstOne();
      }
      if (cards[front] === cards[0] && cards[0].entry === kept && !cards[0].art.firstChild) setArt(cards[0], img, !kept.art);
      else URL.revokeObjectURL(img.src);
    });
    const type = document.fonts.check(NAME_FONT) && document.fonts.check(FACT_FONT) ? Promise.resolve()
      : Promise.all([document.fonts.load(NAME_FONT), document.fonts.load(FACT_FONT)]).then(() => cards.forEach(size));
    Promise.allSettled([art, type]).then(() => { if (!open) os.picture?.(); });

    return {
      show() {
        open = true;
        const age = Date.now() - shownAt;
        // The app opens to the entry its tile was showing. Reopened within its 30 s that one
        // just finishes its turn; an older one is given a whole new turn. No request either way.
        // (One whose picture never arrived is not worth a turn: go on to a new one.)
        const e = showing();
        const whole = e && (!(e.art || e.sprite) || cards[front].art.firstChild);
        if (whole) {
          const left = age >= 0 && age < HOLD ? HOLD - age : HOLD;
          if (left === HOLD) shownAt = Date.now();
          schedule(left);
          fillAhead();
        } else advance();
      },
      hide() {
        open = false;
        run++;                 // disown anything in flight
        ctl?.abort();
        ctl = null;
        dropAhead();
        busy = false;
        down = null;
        stop();
        root.classList.remove('busy');
        if (!showing()) setBlank('Pok\u00e9mon');
      },
    };
  },
};
