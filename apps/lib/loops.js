// A full-panel player for a folder of looping videos, shared by the apps that are nothing
// but that (Render, Studies). The folder holds the videos and an index.json listing them:
// [{ file, name, note }].
//
// It opens as a screensaver: each video for a while, a fade through black to the next, no
// names. A touch takes over: drag sideways for the next video (it follows the finger), tap
// to show or hide the name. Left alone for thirty seconds it is a screensaver again.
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
export function mountLoops(root, os, { base, showMs = 10000, empty = 'No videos yet.' }) {
  const app = root.closest('.app');
  app?.classList.add('lp-app');   // loops.css: black, and the whole panel, under the status bar
  const tag = '<video class="lp-video" loop muted playsinline preload="auto"></video>';
  root.innerHTML =
    `<div class="lp-track">${tag}${tag}${tag}</div>
     <div class="lp-shade"></div>
     <div class="lp-caption"><b></b><span></span></div>
     <div class="lp-note"></div>`;
  const caption = root.querySelector('.lp-caption');
  const note = root.querySelector('.lp-note');
  const shade = root.querySelector('.lp-shade');
  const say = (text) => { note.textContent = text; note.classList.toggle('on', !!text); };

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
    // Let go of videos no longer beside the one showing.
    const keep = new Set(slots.map((el) => el.dataset.file));
    for (const [file, url] of urls) {
      if (keep.has(file)) continue;
      urls.delete(file);
      url.then((u) => URL.revokeObjectURL(u), () => {});
    }
    caption.firstChild.textContent = videos[at].name;
    caption.lastChild.textContent = videos[at].note;
    os.store.set('at', at);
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
    root.classList.add('saver');   // hides the name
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

  // A tap shows or hides the name (and the shade behind it); it stays as it was left.
  caption.classList.toggle('on', os.store.get('caption', false));
  function toggleCaption() {
    os.store.set('caption', caption.classList.toggle('on'));
  }

  // The finger. The row follows a sideways drag; let go past a fifth of the way, or
  // with a flick, and it carries on to the next video. A tap shows or hides the name.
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
  });
  root.addEventListener('pointermove', (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    touched();
    const p = scaled(e), dx = p.x - touch.x, dy = p.y - touch.y;
    touch.far = Math.max(touch.far, Math.hypot(dx, dy));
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
    if (!was.drag) {
      if (!cancelled && !was.woke && was.far < 20) toggleCaption();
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

  // Only play while the app is open. It always opens as a screensaver.
  return {
    show() { open = true; play(); startSaver(); },
    hide() {
      open = false;
      slots[1].pause();
      stopSaver();
      clearTimeout(idleTimer);
    },
  };
}
