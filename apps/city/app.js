// Pixel City 3 (github.com/leomancini/pixel-city-3): a choose-your-own-adventure through a
// pixel-art city. Fifteen characters, six districts each; every level is a picture, a line
// of text and three things to do, and the story never ends: the last step in a district is
// a ride to another one. All of it was written and drawn ahead of time, so this is only a
// player: it reads story/c<N>.json and pix/<id>.webp (tools/build-assets.mjs makes both
// from the original's levels/ folder) and needs no network and no key.
//
// As on the phone, a white card under the picture holds the scene and what to do; but one
// thing at a time, in big letters. The arrows either side of the card step through them
// (round and round; they are dim when there is only one) and a tap on the card takes the
// one showing. The place you were is kept between runs.

const PIX = new URL('./pix/', import.meta.url);
const STORY = new URL('./story/', import.meta.url);

// The card holds five lines of 25 letters: four of scene and, set apart at the bottom, the
// option. At this width every level has a wording that fits whatever fills its slots (one
// in ten, the five-line ones, are passed over), no ride or welcome line is longer, and the
// longest option is 23 letters.
const SCENE_COLS = 35, SCENE_LINES = 3, OPT_COLS = 20;   // the card is the full width: 35 letters by 3 lines
const HOLD_MS = 700;         // a press this long starts over as another character
const TAP_SLOP = 14;        // px a finger may travel and still be a tap (the shell's swipe takes over past it)
const PRESS_MIN_MS = 120;   // a key stays down at least this long, so a quick tap shows
const TYPE_MS = 28;         // a letter
const TICK_MS = 230;        // a character of a ride's countdown
const FADE_STEPS = 8, FADE_STEP_MS = 45, FADE_NOISE = 0.55;
const GLOW_PERIOD = 1800, GLOW_STEP_MS = 60;
const CELLS = 128;          // the dither's grid: 4 px cells over the 512 px picture
const KEEP_PICTURES = 10;

const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
function hash(x, y, seed) {
  let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const any = (list) => list[Math.floor(Math.random() * list.length)];
const characterOf = (id) => id.split('-')[0];
function linesOf(text, cols) {
  let lines = 1, used = 0;
  for (const word of text.split(' ')) {
    if (word.length > cols) return 99;
    if (used && used + 1 + word.length > cols) { lines += 1; used = word.length; }
    else used += (used ? 1 : 0) + word.length;
  }
  return lines;
}

export default {
  id: 'city',
  name: 'Pixel City',
  color: '#ffd23c',

  mount(root, os) {
    root.classList.add('city');
    root.innerHTML = `
      <div class="pc-frame">
        <canvas class="pc-pic" width="512" height="512"></canvas>
        <canvas class="pc-fade" width="${CELLS}" height="${CELLS}"></canvas>
      </div>
      <button class="pc-key pc-prev" type="button" aria-label="Previous option">
        <svg width="14" height="26" viewBox="0 0 7 13" aria-hidden="true">
          <rect x="0" y="6" width="1" height="1"/><rect x="1" y="5" width="1" height="3"/><rect x="2" y="4" width="1" height="5"/>
          <rect x="3" y="3" width="1" height="7"/><rect x="4" y="2" width="1" height="9"/><rect x="5" y="1" width="1" height="11"/>
          <rect x="6" y="0" width="1" height="13"/>
        </svg>
      </button>
      <button class="pc-key pc-next" type="button" aria-label="Next option">
        <svg width="14" height="26" viewBox="0 0 7 13" aria-hidden="true">
          <rect x="0" y="0" width="1" height="13"/><rect x="1" y="1" width="1" height="11"/><rect x="2" y="2" width="1" height="9"/>
          <rect x="3" y="3" width="1" height="7"/><rect x="4" y="4" width="1" height="5"/><rect x="5" y="5" width="1" height="3"/>
          <rect x="6" y="6" width="1" height="1"/>
        </svg>
      </button>
      <button class="pc-key pc-go none" type="button" aria-label="Go">Go</button>
      <div class="pc-card">
        <p class="pc-scene"></p>
      </div>
      <div class="pc-option empty"><span class="pc-label"></span></div>`;
    const pic = root.querySelector('.pc-pic').getContext('2d', { alpha: false });
    const fade = root.querySelector('.pc-fade').getContext('2d');
    const sceneEl = root.querySelector('.pc-scene');
    const cardEl = root.querySelector('.pc-card');
    const optionEl = root.querySelector('.pc-option');
    const labelEl = root.querySelector('.pc-label');
    const prevEl = root.querySelector('.pc-prev');
    const nextEl = root.querySelector('.pc-next');
    const goEl = root.querySelector('.pc-go');   // takes the option showing, as a tap on the card does
    pic.fillStyle = '#0d1330';
    pic.fillRect(0, 0, 512, 512);

    // ---- where the player is (kept between runs) ----
    // id: the level; n: how many levels into this story; slots: this story's quest, friend
    // and tune; v: which wording was shown; greet: it was the welcome; text: what the card
    // said, so the app can be drawn at boot without reading the story; seen: the level has
    // been presented once.
    let state = os.store.get('state', null);
    if (!state || typeof state.id !== 'string' || !/^c\d+-d\d+((-[0-2]){0,2}|-t\d+)$/.test(state.id)) state = null;
    if (state) delete state.hist;   // from when there was a BACK button
    const save = () => os.store.set('state', state);

    let index = null;         // story/index.json
    let interiors = new Set();
    let open = false;
    let busy = false;
    let gen = 0;              // goes up whenever what is on screen is abandoned
    let shown = null;         // id of the picture on the canvas
    let actions = [];
    let labels = [];          // what the options say
    let selected = 0;         // the one showing
    let sinceSlot = 9;

    // ---- timers: every one is tracked, and hide() clears them all ----
    const timers = new Set();
    const sleep = (ms) => new Promise((done) => {
      const t = setTimeout(() => { timers.delete(t); done(); }, ms);
      timers.add(t);
    });

    // ---- files ----
    const json = async (name) => {
      const res = await fetch(new URL(name, STORY));
      if (!res.ok) throw new Error('No story');
      return res.json();
    };
    const loadIndex = () => (index ? Promise.resolve(index) : json('index.json').then((data) => {
      index = data;
      interiors = new Set(data.interiors || []);
      return data;
    }));
    // One character's levels at a time (about 40 KB); the last two are kept.
    const books = new Map();
    function levelData(id) {
      const c = characterOf(id);
      if (!books.has(c)) {
        const book = json(c + '.json');
        book.catch(() => books.delete(c));
        books.set(c, book);
        for (const old of books.keys()) { if (books.size <= 2) break; if (old !== c) books.delete(old); }
      }
      return books.get(c).then((levels) => {
        if (!levels[id]) throw new Error('No such level');
        return levels[id];
      });
    }
    // Pictures: fetched and decoded off the main thread, a few kept, the oldest closed.
    const pictures = new Map();   // id -> { promise, bitmap }
    function picture(id) {
      let entry = pictures.get(id);
      if (entry) { pictures.delete(id); pictures.set(id, entry); return entry.promise; }
      entry = { bitmap: null };
      entry.promise = fetch(new URL(`${id}.webp?v=${index?.version || 0}`, PIX))
        .then((res) => { if (!res.ok) throw new Error('No picture'); return res.blob(); })
        .then((blob) => createImageBitmap(blob))
        .then((bitmap) => { entry.bitmap = bitmap; return bitmap; });
      entry.promise.catch(() => { if (pictures.get(id) === entry) pictures.delete(id); });
      pictures.set(id, entry);
      for (const [old, e] of pictures) {
        if (pictures.size <= KEEP_PICTURES) break;
        if (old === id) continue;
        pictures.delete(old);
        e.promise.then((bitmap) => bitmap.close(), () => {});
      }
      return entry.promise;
    }
    const prefetch = (ids) => { for (const id of new Set(ids)) picture(id).catch(() => {}); };
    function draw(id, bitmap) {
      pic.imageSmoothingEnabled = false;
      pic.drawImage(bitmap, 0, 0, 512, 512);
      shown = id;
    }

    // ---- the dither between pictures: 4 px cells, switched on in an ordered pattern
    // roughened with grain, on a 128 px canvas the compositor scales up ----
    const cells = fade.createImageData(CELLS, CELLS);
    const cover = new Uint32Array(cells.data.buffer);
    const BLACK = 0xff000000, DIM = 0xff3c3c3c, LIT = 0xff8c8c8c;
    let covered = 0;          // 0: picture clear; FADE_STEPS: all black
    let fadeSeed = 1;
    let glowing = false, glowTimer = 0;
    function drawFade() {
      if (!covered) { fade.clearRect(0, 0, CELLS, CELLS); return; }
      if (covered >= FADE_STEPS && !glowing) { cover.fill(BLACK); fade.putImageData(cells, 0, 0); return; }
      const limit = covered / FADE_STEPS;
      // While a picture is still loading, a band of grey grain sweeps across the black.
      const slant = 0.3, band = CELLS * 0.5;
      const phase = (Math.floor(performance.now() / GLOW_STEP_MS) * GLOW_STEP_MS % GLOW_PERIOD) / GLOW_PERIOD;
      const centre = phase * (CELLS + CELLS * slant + band * 2) - band;
      for (let y = 0, i = 0; y < CELLS; y++) {
        for (let x = 0; x < CELLS; x++, i++) {
          const ordered = (BAYER[(y & 7) * 8 + (x & 7)] + 0.5) / 64;
          const level = ordered * (1 - FADE_NOISE) + hash(x, y, fadeSeed) * FADE_NOISE;
          if (level >= limit) { cover[i] = 0; continue; }
          let colour = BLACK;
          if (glowing) {
            const near = Math.max(0, 1 - Math.abs(x + (CELLS - y) * slant - centre) / band) ** 1.5;
            const grain = hash(x, y, 7);
            if (grain < 0.04 + near * 0.55) colour = grain < near * 0.2 ? LIT : DIM;
          }
          cover[i] = colour;
        }
      }
      fade.putImageData(cells, 0, 0);
    }
    function setGlow(on) {
      glowing = on;
      clearInterval(glowTimer);
      glowTimer = on ? setInterval(drawFade, GLOW_STEP_MS) : 0;
      drawFade();
    }
    async function ditherTo(black, g) {
      fadeSeed += 1;
      const target = black ? FADE_STEPS : 0;
      while (covered !== target && g === gen) {
        covered += black ? 1 : -1;
        drawFade();
        await sleep(FADE_STEP_MS);
      }
    }

    // ---- text: every letter is in the page from the start, only hidden, so lines never
    // re-wrap; then the scene and the first option (a letter at a time) type themselves out ----
    let typing = 0;
    let untyped = [];
    function finishTyping() {
      if (!typing) return false;
      clearInterval(typing);
      typing = 0;
      untyped = [];
      // A ride's countdown keeps its own time (the letters marked "tick").
      for (const el of root.querySelectorAll('.h:not(.tick)')) el.classList.remove('h');
      return true;
    }
    function typeInto(el, text) {
      const letters = [...text].map((char) => {
        const span = document.createElement('span');
        span.textContent = char;
        span.className = 'h';
        return span;
      });
      el.replaceChildren(...letters);
      untyped.push(...letters);
    }
    function setScene(text, typed, loading = false) {
      finishTyping();
      sceneEl.classList.toggle('blink', loading);
      if (!typed) { sceneEl.textContent = text; return; }
      typeInto(sceneEl, text);
      typing = setInterval(() => {
        // Spaces take no time of their own.
        do { untyped.shift()?.classList.remove('h'); } while (untyped[0]?.textContent === ' ');
        if (!untyped.length) finishTyping();
      }, TYPE_MS);
    }
    // Show option i (of however many: it wraps), as plain text.
    function select(i) {
      if (!labels.length) return;
      selected = (i + labels.length) % labels.length;
      labelEl.textContent = labels[selected];
    }
    // The card's option line, on its first option; `items` null: just these labels,
    // nothing to take.
    function listOptions(list, items) {
      labels = list;
      actions = items ? items.map((item) => item.action) : [];
      selected = 0;
      optionEl.classList.toggle('empty', !list.length);
      // (wordings are picked to fit the block; where none does, the set is shown in the small size)
      optionEl.classList.toggle('small', list.some((label) => label.length > OPT_COLS));
      optionEl.classList.toggle('h', !!list.length && !!typing);
      if (!list.length) labelEl.textContent = '';
      else if (typing) { untyped.push(optionEl); typeInto(labelEl, list[0]); }
      else labelEl.textContent = list[0];
      // The arrows are dim with nothing to step to.
      prevEl.classList.toggle('none', list.length < 2);
      nextEl.classList.toggle('none', list.length < 2);
      goEl.classList.toggle('none', !list.length);
    }
    const showOptions = (items) => listOptions(items.map((item) => item.label), items);
    // The card as plain text, nothing typing: what a closed app shows.
    function still() {
      finishTyping();
      setScene(state?.text?.scene || '', false);
      listOptions(state?.text?.options || [], null);
    }

    // ---- wording ----
    const fill = (text) => String(text).replace(/\{(\w+)\}/g, (all, name) => state.slots?.[name] ?? all);
    const hasSlot = (text) => /\{\w+\}/.test(text);
    // Each level has its own wording and up to three more written for the same picture.
    // Pick one that fits the card, mentioning a slot only every few levels;
    // `v` asks for the one shown before.
    function wording(data, v) {
      const all = [data, ...(data.variants || [])].map((w) => ({
        scene: w.scene,
        options: w.options,
        beats: w.beats || data.beats,
        rideOn: w.ride_on || data.after?.[1]?.beat,
      }));
      // A ride with nothing to choose shows its scene with the countdown on the end.
      const lines = (text) => linesOf(fill(text), SCENE_COLS);
      const fits = (list) => list.filter((w) => lines(data.arrive ? `${w.scene} Arriving at ${data.arrive} in 3... 2... 1...` : w.scene) <= SCENE_LINES
        && w.options.every((o) => fill(o).length <= OPT_COLS)
        && (w.beats || []).every((beat) => lines(beat) <= SCENE_LINES)
        && (!w.rideOn || lines(w.rideOn) <= SCENE_LINES));
      // (A wording remembered from a card of another size may not fit this one.)
      let pick = all[v] && fits([all[v]])[0];
      if (!pick) {
        const quiet = all.filter((w) => !hasSlot(w.scene));
        const wanted = sinceSlot < 3 && quiet.length ? quiet : all;
        pick = any([fits(wanted), fits(all), wanted].find((list) => list.length));
        sinceSlot = hasSlot(pick.scene) ? 0 : sinceSlot + 1;
      }
      return { v: all.indexOf(pick), scene: fill(pick.scene), options: pick.options.map(fill), beats: pick.beats?.map(fill), rideOn: pick.rideOn && fill(pick.rideOn) };
    }
    // A district reached from another one is entered by its ride, when that ride has a
    // picture of its own: c3-d2-t2 is the ride into c3-d2.
    const viaRide = (from, to) => {
      const district = /^c\d+-d(\d+)$/.exec(to);
      const ride = district && `${to}-t${district[1]}`;
      return ride && interiors.has(ride) && /^c\d+-d\d+-\d-\d$/.test(from) ? ride : to;
    };

    // ---- a level on screen ----
    // On a ride with nothing to choose: its line, a countdown to the stop, then the district.
    async function countDown(data, text, g) {
      const count = ' 3... 2... 1...';
      setScene(`${text} Arriving at ${data.arrive} in${count}`, true);
      showOptions([]);
      const ticks = untyped.splice(-[...count].length);
      for (const letter of ticks) letter.classList.add('tick');
      while (typing && untyped.length && g === gen) await sleep(40);
      if (g !== gen) return;
      finishTyping();
      for (const letter of ticks) {
        if (letter.textContent !== ' ') await sleep(TICK_MS);
        if (g !== gen) return;
        letter.classList.remove('h');
      }
      await sleep(TICK_MS * 3);
      if (g === gen) go(data.next[0]);
    }
    // Put the level's text up and wire its options. `typed`: type it out (a fresh arrival)
    // or just show it (coming back to the app).
    function present(id, data, typed) {
      const g = gen;
      const words = wording(data, state.seen ? state.v : null);
      const welcome = 'Welcome to Pixel City!' + (state.slots?.quest ? ` You're here looking for ${state.slots.quest}.` : '');
      const scene = state.greet ? welcome : words.scene;
      if (state.greet) sinceSlot = 0;
      state.v = words.v;
      state.seen = true;
      state.text = { scene: data.arrive ? `${scene} Arriving at ${data.arrive}...` : scene, options: data.arrive ? [] : words.options };
      save();
      const nextIds = data.next.map((to) => viaRide(id, to));
      prefetch(nextIds);
      if (data.arrive) { countDown(data, words.scene, g); return; }
      setScene(scene, typed);
      // On a ride with choices, a choice first plays out as a line of text under the same
      // picture; then step off where it stops, or stay on to a different district.
      const stops = () => {
        if (!data.after) return [{ label: 'Continue', action: () => go(data.next[0]) }];
        prefetch(data.after.map((stop) => stop.next));
        return data.after.map((stop, k) => ({
          label: stop.label,
          action: stop.beat
            ? () => { setScene(k === 1 && words.rideOn ? words.rideOn : stop.beat, true); showOptions([{ label: stop.then, action: () => go(stop.next) }]); }
            : () => go(stop.next),
        }));
      };
      showOptions(words.options.map((label, i) => ({
        label,
        action: words.beats?.[i]
          ? () => { setScene(words.beats[i], true); showOptions(stops()); }
          : () => go(nextIds[i]),
      })));
    }

    // Leave this level for another: the picture dithers to black, the next one dithers in,
    // then its text types.
    // (fresh: not the next level of this story but the first of a new one)
    async function go(id, fresh = false) {
      if (busy || !open) return;
      busy = true;
      const g = ++gen;
      finishTyping();
      setScene('', false);
      showOptions([]);
      let got = null, failed = null;
      const want = Promise.all([levelData(id), picture(id)]).then((r) => { got = r; }, (err) => { failed = err; });
      try {
        await ditherTo(true, g);
        if (g !== gen) return;
        if (!got && !failed) {
          // Stay black, and let the loading glow play across it.
          setGlow(true);
          setScene(`Level ${fresh ? 1 : state.n + 1} loading`, false, true);
          await want;
          if (g !== gen) return;
          setGlow(false);
          setScene('', false);
        }
        if (failed) throw failed;
        const [data, bitmap] = got;
        draw(id, bitmap);
        state = fresh
          ? { id, n: 1, slots: newSlots(), greet: true, seen: false, v: null, text: { scene: 'Welcome to Pixel City!', options: [] } }
          : { id, n: state.n + 1, slots: state.slots, greet: false, seen: false, v: null, text: { scene: '', options: [] } };
        save();
        await ditherTo(false, g);
        if (g !== gen) return;
        busy = false;
        present(id, data, true);
      } catch (err) {
        if (g !== gen) return;
        setGlow(false);
        busy = false;
        setScene('Something went wrong: ' + (err?.message || 'no file'), false);
        showOptions([{ label: 'Try again', action: () => go(id) }]);
      }
    }

    // A new story: somebody, somewhere, looking for something.
    const newSlots = () => Object.fromEntries(Object.entries(index?.slots || {}).map(([name, list]) => [name, any(list)]));

    // ---- touch ----
    // A touch while the text is still typing shows the rest at once, and is nothing more.
    // Otherwise the arrows step to the option before and the one after, and a tap on the
    // card or the picture takes the one showing. All three reach into the strip where a swipe up closes
    // the app, so they go by where the finger came down and lifted, not by a click: a
    // swipe that starts on one does nothing here.
    let swallow = false;
    let touch = null;         // { el, x, y }: a finger down on an arrow or the card
    let pressTimer = 0, pressedAt = 0;
    // A long press anywhere starts over as a different character, picked at random.
    let hold = null;          // { id, x, y, timer }
    const dropHold = () => { clearTimeout(hold?.timer); hold = null; };
    function startOver() {
      if (busy || !open || !index?.starts?.length) return;
      const now = state && characterOf(state.id);
      const others = index.starts.filter((id) => characterOf(id) !== now);
      touch = null;   // the finger that asked is not also a tap
      release();
      go(any(others.length ? others : index.starts), true);
    }
    root.addEventListener('pointermove', (e) => {
      if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > TAP_SLOP) dropHold();
    });
    root.addEventListener('pointerdown', (e) => {
      dropHold();
      const mine = hold = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(() => { if (hold === mine) { hold = null; startOver(); } }, HOLD_MS) };
      swallow = finishTyping();
      touch = null;
      if (swallow) return;
      // the picture counts as the card: a tap on either takes the option showing
      const key = e.target.closest?.('.pc-key');
      const el = key || (!busy && actions.length && e.target.closest?.('.pc-card, .pc-frame, .pc-option') && cardEl);
      // A key with nothing to step to takes no notice of a finger.
      if (!el || key?.classList.contains('none') || (key === goEl && busy)) return;
      clearTimeout(pressTimer);
      release();
      pressedAt = performance.now();
      el.classList.add('pressed');
      touch = { el, x: e.clientX, y: e.clientY };
    });
    function release() { for (const el of root.querySelectorAll('.pressed')) el.classList.remove('pressed'); }
    const lift = () => {
      clearTimeout(pressTimer);
      pressTimer = setTimeout(release, Math.max(0, PRESS_MIN_MS - (performance.now() - pressedAt)));
    };
    root.addEventListener('pointerup', (e) => {
      dropHold();
      lift();
      const t = touch;
      touch = null;
      if (!t || Math.hypot(e.clientX - t.x, e.clientY - t.y) > TAP_SLOP) return;
      if (t.el === prevEl) select(selected - 1);
      else if (t.el === nextEl) select(selected + 1);
      else if (!busy && open && actions[selected]) actions[selected]();
    });
    root.addEventListener('pointercancel', () => { dropHold(); touch = null; lift(); });
    root.addEventListener('pointerleave', lift);

    // ---- start-up: one small file and one picture, then nothing until the app is opened ----
    const ready = loadIndex().then(() => {
      if (!state) state = { id: any(index.starts), n: 1, slots: newSlots(), greet: true, seen: false, v: null, text: { scene: 'Welcome to Pixel City!', options: [] } };
      still();
      return picture(state.id).then((bitmap) => {
        if (shown === state.id || busy) return;
        draw(state.id, bitmap);
        // The home screen took its picture of this app before the level's picture was
        // in: say that it has changed (a chip of nothing), which has it taken again.
        if (!open) os.picture?.();
      });
    });
    ready.catch(() => { if (!open) setScene('The story is not here. Run apps/city/tools/build-assets.mjs.', false); });

    // Back in the app: wire up the level that is showing. Its text is only typed out the
    // first time it is seen (or again on a ride, whose countdown has to run).
    async function resume() {
      const g = ++gen;
      try {
        await loadIndex();
        if (!state) await ready;
        const [data, bitmap] = await Promise.all([levelData(state.id), picture(state.id)]);
        if (g !== gen || !open) return;
        if (shown !== state.id) draw(state.id, bitmap);
        present(state.id, data, !state.seen);
      } catch (err) {
        if (g !== gen || !open) return;
        setScene('Something went wrong: ' + (err?.message || 'no file'), false);
        showOptions([{ label: 'Try again', action: () => resume() }]);
      }
    }

    return {
      show() {
        open = true;
        busy = false;
        resume();
      },
      // Closed: stop everything, and leave the level as a still for the home screen.
      hide() {
        open = false;
        gen += 1;
        busy = false;
        for (const t of timers) clearTimeout(t);
        timers.clear();
        clearInterval(glowTimer);
        clearTimeout(pressTimer);
        dropHold();
        release();
        touch = null;
        glowTimer = 0;
        glowing = false;
        covered = 0;
        drawFade();
        // Left in the middle of a change, the canvas may hold the next picture already
        // or (rarely) not the current one: put the right one back if it is in memory.
        const kept = state && pictures.get(state.id)?.bitmap;
        if (kept && shown !== state.id) draw(state.id, kept);
        if (state) still();
      },
    };
  },
};
