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
const HOLD = 30000;        // ms each one is held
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

let measure = null;
function widthOf(text, font, spacing = 0) {
  measure ??= document.createElement('canvas').getContext('2d');
  measure.font = font;
  return measure.measureText(text).width + spacing * 100 * text.length;
}
// The largest size up to `max` at which `text` fits `room` px on one line.
const fit = (text, font, room, max, spacing) => Math.min(max, Math.floor((100 * room) / Math.max(1, widthOf(text, font, spacing))));

function makeCard() {
  const card = el('div', 'pk-card');
  const no = el('div', 'pk-no');
  const hash = el('span', 'pk-hash', '#');
  const digits = el('span');
  no.append(hash, digits);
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
  c.types.replaceChildren(...e.types.map((t) => {
    const chip = el('span', 'pk-type', t);
    chip.style.backgroundColor = typeColor(t);
    return chip;
  }));
  c.card.style.setProperty('--type', typeColor(e.types[0]));
  c.name.textContent = e.name;
  c.height.textContent = `${(e.height / 10).toFixed(1)} m`;
  c.weight.textContent = `${(e.weight / 10).toFixed(1)} kg`;
  c.abilities.textContent = e.abilities.map((a) => a.replace(/-/g, ' ')).join(', ') || 'None';
  size(c);
}
// Set the name as large as its length allows and the abilities small enough to fit.
// Measured on a canvas, not in the page: a closed app's window is not laid out.
function size(c) {
  if (!c.entry) return;
  c.name.style.fontSize = `${fit(c.entry.name.toUpperCase(), NAME_FONT, 648, 60, 0.01)}px`;
  c.abilities.style.fontSize = `${Math.max(17, fit(c.abilities.textContent.toUpperCase(), FACT_FONT, 400, 30, 0.02))}px`;
}
function setArt(c, img, pixel) {
  if (!img) { c.art.replaceChildren(); return; }
  img.className = pixel ? 'pk-img pk-pixel' : 'pk-img';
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

    // The next entry (by = 1: a new random one once past the last seen) or the one before
    // (by = -1): one JSON request, then its one image, decoded before the swap.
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
        if (fresh) do { id = 1 + Math.floor(Math.random() * COUNT); } while (id === showing()?.id);
        const entry = slim(await (await get(API + id, signal)).json());
        const src = entry.art || entry.sprite;
        let img = null;
        let blob = null;
        if (src) {
          blob = await (await get(src, signal)).blob();
          img = await picture(blob);
        }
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
          if (open) schedule(HOLD);
        }
      }
    }

    // ---- one finger: a tap on either half, or a sideways swipe ----
    let down = null;
    root.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    root.addEventListener('pointerup', (e) => {
      if (!down || e.pointerId !== down.id) return;
      const k = os.scale() || 1;
      const dx = (e.clientX - down.x) / k;
      const dy = (e.clientY - down.y) / k;
      down = null;
      const tap = Math.abs(dx) < 14 && Math.abs(dy) < 14;
      const swipe = Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5;
      // A tap on the left half goes back, on the right half goes on; a swipe likewise
      // (to the right is back, as if pulling the last one into view).
      const box = root.getBoundingClientRect();
      const left = (e.clientX - box.left) < box.width / 2;
      if (tap) advance(left && showing() ? -1 : 1);
      else if (swipe) advance(dx > 0 ? -1 : 1);
    });
    root.addEventListener('pointercancel', () => { down = null; });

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
    }
    // The kept picture comes off the shelf, and Barlow may not be in yet (the sizes above
    // were then measured with a stand-in). Both land after the shell has taken the tile's
    // picture, so when they have, ask for a new one (clearing a chip is how an app says
    // it has changed while closed).
    const src = kept && (kept.art || kept.sprite);
    const art = !src ? Promise.resolve() : keptImage(src).then((blob) => blob && picture(blob)).then((img) => {
      if (!img) return;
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
        // Reopened within its 30 s, the entry showing just finishes its turn: no request.
        if (showing() && age >= 0 && age < HOLD) schedule(HOLD - age);
        else advance();
      },
      hide() {
        open = false;
        run++;                 // disown anything in flight
        ctl?.abort();
        ctl = null;
        busy = false;
        down = null;
        stop();
        root.classList.remove('busy');
        if (!showing()) setBlank('Pok\u00e9mon');
      },
    };
  },
};
