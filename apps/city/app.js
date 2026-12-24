// Pixel City 3 (github.com/leomancini/pixel-city-3): a choose-your-own-adventure through a
// pixel-art city. Fifteen characters, six districts each; every level is a picture, a line
// of text and three things to do, and the story never ends: the last step in a district is
// a ride to another one. All of it was written and drawn ahead of time, so this is only a
// player: it reads story/c<N>.json and pix/<id>.webp (tools/build-assets.mjs makes both
// from the original's levels/ folder) and needs no network and no key.
//
// What is different from the phone version: there is no cursor and no Go button. The three
// options are three buttons beside the picture and a tap takes one. BACK undoes a step,
// NEW starts again as somebody else, and the place you were is kept between runs.

const PIX = new URL('./pix/', import.meta.url);
const STORY = new URL('./story/', import.meta.url);

// The card holds four lines of 37 letters; an option button four lines of 13.
const SCENE_COLS = 37, SCENE_LINES = 4, OPT_COLS = 13, OPT_LINES = 4;
const TYPE_MS = 28;         // a letter
const TICK_MS = 230;        // a character of a ride's countdown
const FADE_STEPS = 8, FADE_STEP_MS = 45, FADE_NOISE = 0.55;
const GLOW_PERIOD = 1800, GLOW_STEP_MS = 60;
const CELLS = 128;          // the dither's grid: 4 px cells over the 512 px picture
const KEEP_PICTURES = 10, KEEP_HISTORY = 60;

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
      <div class="pc-side">
        <button class="pc-opt wait" type="button"></button>
        <button class="pc-opt wait" type="button"></button>
        <button class="pc-opt wait" type="button"></button>
        <div class="pc-row">
          <button class="pc-back none" type="button">Back</button>
          <button class="pc-new" type="button">New</button>
        </div>
      </div>
      <div class="pc-card"><p class="pc-scene"></p></div>`;
    const pic = root.querySelector('.pc-pic').getContext('2d', { alpha: false });
    const fade = root.querySelector('.pc-fade').getContext('2d');
    const sceneEl = root.querySelector('.pc-scene');
    const optEls = [...root.querySelectorAll('.pc-opt')];
    const backEl = root.querySelector('.pc-back');
    const newEl = root.querySelector('.pc-new');
    pic.fillStyle = '#0d1330';
    pic.fillRect(0, 0, 512, 512);

    // ---- where the player is (kept between runs) ----
    // id: the level; n: how many levels into this story; slots: this story's quest, friend
    // and tune; hist: the levels before this one; v: which wording was shown; greet: it was
    // the welcome; text: what the card and buttons said, so the app can be drawn at boot
    // without reading the story; seen: the level has been presented once.
    let state = os.store.get('state', null);
    if (!state || typeof state.id !== 'string' || !/^c\d+-d\d+((-[0-2]){0,2}|-t\d+)$/.test(state.id)) state = null;
    const save = () => os.store.set('state', state);

    let index = null;         // story/index.json
    let interiors = new Set();
    let open = false;
    let busy = false;
    let gen = 0;              // goes up whenever what is on screen is abandoned
    let shown = null;         // id of the picture on the canvas
    let actions = [];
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
    // re-wrap; then the scene and each option type themselves out ----
    let typing = 0;
    let untyped = [];
    function finishTyping() {
      if (!typing) return false;
      clearInterval(typing);
      typing = 0;
      untyped = [];
      // A ride's countdown keeps its own time (the letters marked "tick").
      for (const el of root.querySelectorAll('.h:not(.tick)')) el.classList.remove('h');
      for (const el of optEls) if (el.firstChild) el.classList.remove('wait');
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
    function reveal(el) {
      if (el.tagName === 'BUTTON') el.classList.remove('wait');
      else el.classList.remove('h');
    }
    function setScene(text, typed, loading = false) {
      finishTyping();
      sceneEl.classList.toggle('blink', loading);
      if (!typed) { sceneEl.textContent = text; return; }
      typeInto(sceneEl, text);
      typing = setInterval(() => {
        // Spaces take no time of their own.
        do { const next = untyped.shift(); if (next) reveal(next); } while (untyped[0]?.textContent === ' ');
        if (!untyped.length) finishTyping();
      }, TYPE_MS);
    }
    function showOptions(items) {
      actions = items.map((item) => item.action);
      optEls.forEach((el, i) => {
        const item = items[i];
        el.classList.remove('chosen', 'pressed');
        el.classList.toggle('off', !item && items.length > 0);
        el.classList.toggle('wait', !item || !!typing);
        if (!item) el.textContent = '';
        else if (typing) { untyped.push(el); typeInto(el, item.label); }
        else el.textContent = item.label;
      });
    }
    // The card and buttons as plain text, nothing typing: what a closed app shows.
    function still() {
      finishTyping();
      setScene(state?.text?.scene || '', false);
      const labels = state?.text?.options || [];
      actions = [];
      optEls.forEach((el, i) => {
        el.classList.remove('chosen', 'pressed', 'off');
        el.classList.toggle('wait', labels[i] == null);
        el.textContent = labels[i] ?? '';
      });
      backEl.classList.toggle('none', !state?.hist?.length);
    }

    // ---- wording ----
    const fill = (text) => String(text).replace(/\{(\w+)\}/g, (all, name) => state.slots?.[name] ?? all);
    const hasSlot = (text) => /\{\w+\}/.test(text);
    // Each level has its own wording and up to three more written for the same picture.
    // Pick one that fits the card and the buttons, mentioning a slot only every few levels;
    // `v` asks for the one shown before.
    function wording(data, v) {
      const all = [data, ...(data.variants || [])].map((w) => ({
        scene: w.scene,
        options: w.options,
        beats: w.beats || data.beats,
        rideOn: w.ride_on || data.after?.[1]?.beat,
      }));
      let pick = all[v];
      if (!pick) {
        const quiet = all.filter((w) => !hasSlot(w.scene));
        const wanted = sinceSlot < 3 && quiet.length ? quiet : all;
        const fits = (list) => list.filter((w) => linesOf(fill(w.scene), SCENE_COLS) <= SCENE_LINES
          && w.options.every((o) => linesOf(fill(o), OPT_COLS) <= OPT_LINES));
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
      if (g === gen) go(data.next[0], { ride: true });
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
      backEl.classList.toggle('none', !state.hist.length);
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
    // then its text types. how.back: undoing a step; how.fresh: a new story; how.ride: off a
    // ride that had no choices (which is not a step to come back to).
    async function go(id, how = {}) {
      if (busy || !open) return;
      busy = true;
      const g = ++gen;
      finishTyping();
      setScene('', false);
      actions = [];
      for (const el of optEls) {
        el.classList.remove('off');
        if (!el.classList.contains('chosen')) { el.classList.add('wait'); el.textContent = ''; }
      }
      let got = null, failed = null;
      const want = Promise.all([levelData(id), picture(id)]).then((r) => { got = r; }, (err) => { failed = err; });
      try {
        await ditherTo(true, g);
        if (g !== gen) return;
        if (!got && !failed) {
          // Stay black, and let the loading glow play across it.
          setGlow(true);
          setScene(`Level ${(how.fresh ? 0 : state.n) + (how.back ? 0 : 1)} loading`, false, true);
          await want;
          if (g !== gen) return;
          setGlow(false);
          setScene('', false);
        }
        if (failed) throw failed;
        const [data, bitmap] = got;
        draw(id, bitmap);
        const from = state.id, wasRide = how.ride;
        const hist = state.hist;
        if (how.back) hist.pop();
        else if (!wasRide) { hist.push(from); if (hist.length > KEEP_HISTORY) hist.shift(); }
        state = {
          id, hist,
          n: how.fresh ? 1 : Math.max(1, state.n + (how.back ? -1 : 1)),
          slots: how.fresh ? newSlots() : state.slots,
          greet: !!how.fresh, seen: false, v: null, text: { scene: '', options: [] },
        };
        save();
        for (const el of optEls) { el.classList.remove('chosen'); el.classList.add('wait'); el.textContent = ''; }
        await ditherTo(false, g);
        if (g !== gen) return;
        busy = false;
        present(id, data, true);
      } catch (err) {
        if (g !== gen) return;
        setGlow(false);
        busy = false;
        setScene('Something went wrong: ' + (err?.message || 'no file'), false);
        showOptions([{ label: 'Try again', action: () => go(id, how) }]);
      }
    }

    const newSlots = () => Object.fromEntries(Object.entries(index?.slots || {}).map(([name, list]) => [name, any(list)]));
    // Somewhere else, as somebody else: never the character just played.
    function newStart() {
      const starts = index.starts;
      const others = starts.filter((id) => characterOf(id) !== characterOf(state?.id || ''));
      return any(others.length ? others : starts);
    }

    // ---- touch ----
    // A touch while the text is still typing shows the rest at once, and is not a choice.
    let swallow = false;
    root.addEventListener('pointerdown', (e) => {
      swallow = finishTyping();
      const button = e.target.closest?.('button');
      if (button && !swallow && !button.classList.contains('wait')) button.classList.add('pressed');
    });
    const release = () => { for (const el of root.querySelectorAll('button.pressed')) el.classList.remove('pressed'); };
    root.addEventListener('pointerup', release);
    root.addEventListener('pointercancel', release);
    root.addEventListener('pointerleave', release);
    optEls.forEach((el, i) => el.addEventListener('click', () => {
      if (swallow || busy || !open || !actions[i] || el.classList.contains('wait')) return;
      const act = actions[i];
      el.classList.add('chosen');
      act();
      // A choice that only changed the text (a ride's beat) leaves no key held down.
      if (!busy) el.classList.remove('chosen');
    }));
    backEl.addEventListener('click', () => {
      if (swallow || busy || !open || !state?.hist.length) return;
      go(state.hist[state.hist.length - 1], { back: true });
    });
    newEl.addEventListener('click', () => {
      if (swallow || busy || !open || !index) return;
      go(newStart(), { fresh: true });
    });

    // ---- start-up: one small file and one picture, then nothing until the app is opened ----
    const ready = loadIndex().then(() => {
      if (!state) state = { id: newStart(), n: 1, hist: [], slots: newSlots(), greet: true, seen: false, v: null, text: { scene: 'Welcome to Pixel City!', options: [] } };
      if (!Array.isArray(state.hist)) state.hist = [];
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
