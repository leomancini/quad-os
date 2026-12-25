// A full-panel player for a folder of looping videos, shared by the apps that are nothing
// but that (Render, Studies). The folder holds the videos and an index.json listing them:
// [{ file, name, note }].
//
// It opens as a screensaver: each video for a while, a fade through black to the next. A
// touch takes over: drag sideways for the next video (it follows the finger), or tap the
// right or left half for the next or the one before. Left alone
// for thirty seconds it is a screensaver again. Nothing is drawn over the video.
const SIZE = 720;
const SLIDE_MS = 280;
const SAVER_FADE_MS = 800;     // screensaver: how long it takes to fade to black and back
const IDLE_MS = 30000;         // untouched this long, the screensaver takes over again

const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('./loops.css', import.meta.url).href;
document.head.append(sheet);

// base: URL of the folder of videos (ending in "/"). showMs: how long the screensaver stays
// on each video. empty: what to say when there are none. Returns the app's { show, hide }.
import { tapSides } from './sides.js';

export function mountLoops(root, os, { base, showMs = 10000, empty = 'No videos yet.' }) {
  const app = root.closest('.app');
  app?.classList.add('lp-app');   // loops.css: black, and the whole panel, under the status bar
  const tag = '<video class="lp-video" loop muted playsinline preload="auto"></video>';
  root.innerHTML =
    `<div class="lp-track">${tag}${tag}${tag}</div>
     <canvas class="lp-still" width="${SIZE}" height="${SIZE}"></canvas>
     <div class="lp-shade"></div>
     <div class="lp-spin"></div>
     <div class="lp-note"></div>`;
  const note = root.querySelector('.lp-note');
  const shade = root.querySelector('.lp-shade');
  const stillEl = root.querySelector('.lp-still');
  const say = (text) => { note.textContent = text; note.classList.toggle('on', !!text); };
  const sides = tapSides(root);
  // A spinner while the video on show has nothing to play yet (it only appears after a
  // moment, in loops.css, so a video that is ready at once never flashes it).
  const spin = root.querySelector('.lp-spin');
  const waitCheck = () => spin.classList.toggle('on', open && !!slots[1]?.dataset.file && slots[1].readyState < 3 && !note.classList.contains('on'));

  // Three videos side by side: the one before, the one showing, the one after. Only
  // the middle one plays; the others wait on their first frame, ready to be dragged in.
  let slots = [...root.querySelectorAll('video')];
  let videos = [];   // { file, name, note }
  let at = 0;
  let open = false;
  let offset = 0;    // how far the row is dragged, px
  let sliding = null;

  const wrap = (i) => (i % videos.length + videos.length) % videos.length;
  const play = () => { if (open && slots[1].src) slots[1].play().catch(() => {}); };

  function place(glide) {
    slots.forEach((el, k) => {
      el.style.transition = glide ? `transform ${SLIDE_MS}ms cubic-bezier(.22, 1, .36, 1)` : 'none';
      el.style.transform = `translateX(${(k - 1) * SIZE + offset}px)`;
    });
  }

  // A video is fetched whole and played from memory. Looping means seeking back to the
  // start, and the plain file servers this runs on cannot serve part of a file.
  const urls = new Map();   // file -> promise of an object URL
  function source(file) {
    if (!urls.has(file)) {
      urls.set(file, fetch(new URL(file, base))
        .then((reply) => { if (!reply.ok) throw new Error(reply.status); return reply.blob(); })
        .then((blob) => URL.createObjectURL(blob)));
    }
    return urls.get(file);
  }
  async function fill(el, i) {
    const { file } = videos[wrap(i)];
    if (el.dataset.file === file) return;
    el.dataset.file = file;
    el.removeAttribute('src');
    el.load();   // drop the old picture rather than show it in the wrong place
    try {
      const url = await source(file);
      if (el.dataset.file !== file) return;   // moved on meanwhile
      el.src = url;
      if (el === slots[1]) play();
    } catch {
      urls.delete(file);
      if (el === slots[1] && el.dataset.file === file) say(`Cannot load ${file}.`);
    }
  }
  function refresh() {
    say('');
    fill(slots[1], at);
    if (videos.length > 1) {
      fill(slots[0], at - 1);
      fill(slots[2], at + 1);
    }
    // The two beyond those are fetched too (not yet put in a video), so that after a swipe
    // the next neighbour is already in hand.
    const beyond = videos.length > 3 ? [videos[wrap(at - 2)].file, videos[wrap(at + 2)].file] : [];
    for (const file of beyond) source(file).catch(() => urls.delete(file));
    // Let go of videos no longer near the one showing.
    const keep = new Set([...slots.map((el) => el.dataset.file), ...beyond]);
    for (const [file, url] of urls) {
      if (keep.has(file)) continue;
      urls.delete(file);
      url.then((u) => URL.revokeObjectURL(u), () => {});
    }
    os.store.set('at', at);
    waitCheck();
  }
  for (const el of slots) {
    el.addEventListener('error', () => { if (el === slots[1] && el.src) say(`Cannot play ${el.dataset.file}.`); });
  }

  // Glide to the next video (dir 1), the one before (-1), or back where it was (0).
  function slide(dir) {
    offset = -dir * SIZE;
    place(true);
    if (dir) sliding = { dir, timer: setTimeout(land, SLIDE_MS + 20) };
  }
  // The glide is over (or cut short by a new touch): the neighbour becomes the one showing.
  function land() {
    if (!sliding) return;
    clearTimeout(sliding.timer);
    const { dir } = sliding;
    sliding = null;
    step(dir);
  }
  // Change video at once, with no glide.
  function step(dir) {
    const was = slots[1];
    slots = dir > 0 ? [slots[1], slots[2], slots[0]] : [slots[2], slots[0], slots[1]];
    at = wrap(at + dir);
    offset = 0;
    place(false);
    was.pause();
    if (was.readyState) was.currentTime = 0;   // back on its first frame for when it is next dragged in
    refresh();
    play();
    waitCheck();
  }

  // ---- screensaver ----
  let saver = false, saverTimer = 0, idleTimer = 0;
  function saverTurn() {
    shade.classList.add('on');
    saverTimer = setTimeout(() => {
      step(1);   // behind the black
      saverTimer = setTimeout(() => {
        shade.classList.remove('on');
        saverTimer = setTimeout(saverTurn, SAVER_FADE_MS + showMs);
      }, 300);
    }, SAVER_FADE_MS);
  }
  function startSaver() {
    clearTimeout(saverTimer);
    clearTimeout(idleTimer);
    if (!open) return;
    land();
    saver = true;
    root.classList.add('saver');
    if (videos.length > 1) saverTimer = setTimeout(saverTurn, showMs);
  }
  function stopSaver() {
    clearTimeout(saverTimer);
    saver = false;
    root.classList.remove('saver');
    shade.classList.remove('on');
  }
  // Any touch puts off the screensaver's return.
  function touched() {
    clearTimeout(idleTimer);
    if (open) idleTimer = setTimeout(startSaver, IDLE_MS);
  }

  // The finger. The row follows a sideways drag; let go past a fifth of the way, or
  // with a flick, and it carries on to the next video.
  let touch = null;
  const scaled = (e) => ({ x: e.clientX / os.scale(), y: e.clientY / os.scale() });
  root.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || touch) return;
    const woke = saver;   // a touch on the screensaver only wakes it; it is not also a tap
    stopSaver();
    touched();
    land();   // a touch during a glide finishes it at once
    // Keep the touch even if the finger strays over the status bar.
    try { root.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const p = scaled(e);
    touch = { id: e.pointerId, woke, x: p.x, y: p.y, drag: false, far: 0, trail: [[performance.now(), p.x]] };
    // Which half it landed on (not for the touch that woke the screensaver, nor in the
    // bottom strip, where a swipe up to close the app begins).
    const box = root.getBoundingClientRect();
    touch.left = e.clientX - box.left < box.width / 2;
    if (!woke && videos.length > 1) sides.press(touch.left, e);
  });
  root.addEventListener('pointermove', (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    touched();
    const p = scaled(e), dx = p.x - touch.x, dy = p.y - touch.y;
    touch.far = Math.max(touch.far, Math.hypot(dx, dy));
    if (touch.far > 14) sides.cancel();   // a finger that moves is not tapping
    if (!touch.drag) {
      if (videos.length < 2 || Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy)) return;
      touch.drag = true;
    }
    touch.trail.push([performance.now(), p.x]);
    if (touch.trail.length > 6) touch.trail.shift();
    offset = Math.max(-SIZE, Math.min(SIZE, dx));
    place(false);
  });
  function release(e, cancelled) {
    if (!touch || e.pointerId !== touch.id) return;
    const was = touch;
    touch = null;
    touched();
    sides.release();
    if (!was.drag) {
      // A tap: the right half goes on to the next video, the left half back to the one before.
      // (Measured to where the finger lifted: when the shell takes a swipe up to close the
      // app, the moves stop reaching here, but the release still does.)
      const end = scaled(e);
      const moved = Math.max(was.far, Math.hypot(end.x - was.x, end.y - was.y));
      if (!cancelled && !was.woke && moved < 14 && videos.length > 1) slide(was.left ? -1 : 1);
      return;
    }
    const dx = offset;
    const [t0, x0] = was.trail[0];
    const dt = performance.now() - t0;
    const speed = dt > 0 ? (scaled(e).x - x0) / dt : 0;   // px per ms, rightward
    let dir = 0;
    if (!cancelled) {
      if (Math.abs(dx) > SIZE / 5) dir = dx < 0 ? 1 : -1;
      else if (Math.abs(speed) > 0.3 && Math.abs(dx) > 24 && Math.sign(speed) === Math.sign(dx)) dir = dx < 0 ? 1 : -1;
    }
    slide(dir);
  }
  root.addEventListener('pointerup', (e) => release(e, false));
  root.addEventListener('pointercancel', (e) => release(e, true));

  fetch(new URL('index.json', base)).then((r) => r.json()).catch(() => []).then((list) => {
    videos = Array.isArray(list) ? list : [];
    if (!videos.length) return say(empty);
    at = wrap(Number(os.store.get('at', 0)) || 0);
    place(false);
    refresh();
    if (open) startSaver();
  });

  // ---- parked ----
  // The Pi can decode two videos at a time in hardware, and every video element that holds
  // a frame holds a decoder. So a closed app keeps none: once it has been shut a moment (or,
  // at start-up, once its first frame is in) it draws the frame it was on into a still,
  // which stands in for the video on the home screen and as the app opens again, and lets
  // its videos go. Opening it loads them afresh; the still goes when the video is playing.
  let parkTimer = 0, parked = false;
  function park() {
    if (open || parked) return;
    const v = slots[1];
    if (v.readyState >= 2 && v.videoWidth) {
      const k = Math.max(SIZE / v.videoWidth, SIZE / v.videoHeight);   // cover, as the video is shown
      try {
        stillEl.getContext('2d').drawImage(v, (SIZE - v.videoWidth * k) / 2, (SIZE - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k);
        stillEl.classList.add('on');
      } catch { /* the frame cannot be read: no still */ }
    }
    parked = true;
    for (const el of slots) {
      delete el.dataset.file;
      el.removeAttribute('src');
      el.load();
    }
    for (const url of urls.values()) url.then((u) => URL.revokeObjectURL(u), () => {});
    urls.clear();
  }
  function unpark() {
    clearTimeout(parkTimer);
    if (!parked) return;
    parked = false;
    if (videos.length) refresh();
  }
  const parkSoon = (ms) => { clearTimeout(parkTimer); parkTimer = setTimeout(park, ms); };
  for (const el of slots) {
    el.addEventListener('playing', () => { if (el === slots[1]) stillEl.classList.remove('on'); });
    for (const type of ['loadstart', 'waiting', 'stalled', 'canplay', 'playing', 'emptied', 'error']) el.addEventListener(type, waitCheck);
    // The first frame at start-up, with the app closed: the shell takes its picture of it
    // (it listens for the same event), and then the videos can go.
    el.addEventListener('loadeddata', () => { if (!open && el === slots[1]) parkSoon(1500); });
  }

  // Only play while the app is open. It always opens as a screensaver.
  return {
    show() { open = true; unpark(); play(); startSaver(); waitCheck(); },
    hide() {
      open = false;
      waitCheck();
      slots[1].pause();
      // The screensaver's fade to black goes at once, not over its usual time: the window is
      // on its way to the home screen, and must not land there dimmed.
      shade.style.transition = 'none';
      stopSaver();
      void shade.offsetWidth;
      shade.style.transition = '';
      clearTimeout(idleTimer);
      parkSoon(1500);   // after the shell has taken its picture of the last frame
    },
  };
}
