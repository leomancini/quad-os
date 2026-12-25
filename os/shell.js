// The shell: which apps exist, which one is open, and the home screen's pages of tiles.
//
// An app is a module in apps/<id>/app.js whose default export is { id, name, color, mount }.
//   color            the app's own colour: --spot inside its window.
//   mount(root, os)  called once, at boot. May return { show(), hide(), deeplink(arg) }.
// Every app stays mounted and keeps running. Closed, its window is put away and its tile
// on the home screen shows a picture of it as it was left (snap(), below). There are no
// icons: an app looks like itself.
// `os` is the context() object below.
import { $, SIZE, clamp } from './dom.js';
import { store } from './store.js';
import { notify } from './notify.js';
import { setChip, renderChips } from './clock.js';
import { sleep } from './power.js';

export const apps = new Map();   // id -> { def, el, api }
export let current = null;       // id of the open app, or null on the home screen
export let fit = 1;              // 1 on the real panel; smaller or larger on a dev screen
export let screen;

export function register(def) { apps.set(def.id, { def, el: null, api: {} }); }

// The home screen: app ids and widgets ({ widget }), as apps/apps.js lists them.
let layout = [];
const SIDE = 3;                  // a page is three tiles by three
const PER_PAGE = SIDE * SIDE;

const tile = (id) => $(`.tile[data-app="${id}"]`);
const face = (id) => $(`.tile[data-app="${id}"] .face`);

// Where an element sits, in layout px from the top left of `stop`: where it would be drawn
// with nothing animating, less however far the pages it is on have been scrolled.
function place(el, stop) {
  let x = 0, y = 0;
  for (let n = el; n && n !== stop; n = n.offsetParent) {
    x += n.offsetLeft;
    y += n.offsetTop;
    if (n !== el) { x -= n.scrollLeft + (n.turned ?? 0); y -= n.scrollTop; }
  }
  return { x, y };
}

// What an app is handed as `os`.
function context(id) {
  return {
    store: store(id),
    notify: (o) => notify({ ...o, onTap: () => open(id) }),
    chip: (text) => { setChip(id, text); renderChips(current); snapSoon(id); },
    isOpen: () => current === id,
    // Retake the app's home-screen picture: for an app whose look changes while it is closed
    // (something it was waiting for has loaded).
    picture: () => { if (current !== id) snap(id); },
    scale: () => fit,
    home,
    sleep,
    tilt: { get: getTilt, set: setTilt },
    rotation: { get: getRotation, set: setRotation },
  };
}

// ---- home-screen pictures ----
// Each slot on the home screen holds a picture of its app: a copy of the app's own window
// as it last looked, drawn slot-sized. A closed app's window rests exactly on the slot, so
// opening an app is that picture growing to full screen and coming to life; closing is the
// reverse, after which the window is put away and the slot shows a fresh picture. CSS does
// the gliding (windows.css); rest() works out where each window rests.
//
// A picture is not an image: it is a copy of the window's elements, scaled down, with
// nothing in it moving or listening. What a copy cannot carry over is drawn in: a canvas's
// pixels, and a video's current frame (kept, small, from one run to the next, since at
// start-up a video has no frame to show yet).
const shot = (id) => `<span class="shot" data-shot="${id}"></span>`;
const WINDOW_STATES = ['open', 'away', 'dragging'];
const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 200));
function still(video, key, keep) {
  let el = null;
  if (video.readyState >= 2 && video.videoWidth) {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 360;
      const k = Math.max(360 / video.videoWidth, 360 / video.videoHeight);   // cover
      c.getContext('2d').drawImage(video, (360 - video.videoWidth * k) / 2, (360 - video.videoHeight * k) / 2, video.videoWidth * k, video.videoHeight * k);
      el = c;
      // Turning it into something that can be kept is slow; that waits for a quiet moment.
      if (keep) idle(() => { try { localStorage.setItem(key, c.toDataURL('image/jpeg', 0.8)); } catch { /* storage full */ } });
    } catch { /* the frame cannot be read */ }
  }
  if (!el) {
    const kept = localStorage.getItem(key);
    el = document.createElement(kept ? 'img' : 'span');
    if (kept) el.src = kept;
  }
  el.className = video.className;
  el.style.cssText = video.style.cssText;
  return el;
}
function copyOf(app, keep) {
  const copy = app.el.cloneNode(true);
  copy.className = [...app.el.classList].filter((name) => !WINDOW_STATES.includes(name)).join(' ');
  copy.removeAttribute('style');
  if (app.def.color) copy.style.setProperty('--spot', app.def.color);
  copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  const canvases = app.el.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((c, i) => { try { c.getContext('2d').drawImage(canvases[i], 0, 0); } catch { /* not a 2d canvas */ } });
  const videos = app.el.querySelectorAll('video');
  copy.querySelectorAll('video').forEach((v, i) => v.replaceWith(still(videos[i], `quad.shot.${app.def.id}.${i}`, keep)));
  return copy;
}
// Take an app's picture afresh, for its tile. keep: also keep its video frames for next time.
export function snap(id, keep = false) {
  const app = apps.get(id);
  if (!app?.el) return;
  for (const slot of document.querySelectorAll(`.shot[data-shot="${id}"]`)) slot.replaceChildren(copyOf(app, keep));
}
// The same, but at most every few seconds: for an app that changes while it is closed (a
// running timer says so through its chip).
const snapped = new Map();
function snapSoon(id) {
  if (current === id || performance.now() - (snapped.get(id) ?? -1e9) < 5000) return;
  snapped.set(id, performance.now());
  snap(id);
}
// Pictures are drawn 720 px square and scaled to their slots.
function fitShots() {
  for (const el of document.querySelectorAll('.shot')) {
    // A hair over the slot on every side, so no sliver of the slot shows at an edge when
    // the page is drawn at an in-between size.
    const width = el.parentElement.offsetWidth;
    if (width) el.style.transform = `translate(-0.5px, -0.5px) scale(${(width + 1) / SIZE})`;
  }
}
function rest(app) {
  if (app.el) restOn(app.el, face(app.def.id));
}
function restOn(el, slot) {
  if (!slot || !slot.offsetWidth) return;
  const { x, y } = place(slot, screen);   // layout px on the panel, unaffected by home's own animation
  // A slot that is pressed in (or springing back) is drawn smaller about its centre; the
  // window starts from the size it is seen at, so nothing jumps as it takes over.
  const style = getComputedStyle(slot);
  const pressed = style.transform === 'none' ? 1 : new DOMMatrix(style.transform).a || 1;
  const scale = slot.offsetWidth / SIZE * pressed;
  const to = { x: x + slot.offsetWidth / 2 - SIZE / 2, y: y + slot.offsetHeight - SIZE - slot.offsetHeight * (1 - pressed) / 2, scale, radius: parseFloat(style.borderRadius) * pressed / scale };
  el.resting = to;   // the same in numbers, for a window that is moved by hand (swipeUp)
  el.style.setProperty('--rest', `translate(${to.x}px, ${to.y}px) scale(${to.scale})`);
  el.style.setProperty('--rest-radius', `${to.radius}px`);
}

// Put a closed app's window away (it keeps running, it just isn't drawn).
export function stow(app) {
  clearTimeout(app.stowing);
  if (!app.el || app.def.id === current) return;
  // Its slot is about to show again: this is the moment for a new picture, not while the
  // window was still gliding (taking one holds everything up for a frame or two).
  if (app.stale) { app.stale = false; snap(app.def.id, true); }
  app.el.classList.add('away');
  tile(app.def.id)?.classList.remove('out');
}
// Bring a window back so it can be shown, starting from its slot.
export function unstow(app) {
  clearTimeout(app.stowing);
  app.el?.classList.remove('away');
}

export function mount(app) {
  if (app.el) return;
  const el = document.createElement('section');
  el.className = 'app';
  el.dataset.app = app.def.id;
  el.dataset.name = app.def.name;
  el.innerHTML = '<div class="app-body"></div>';
  if (app.def.color) el.style.setProperty('--spot', app.def.color);
  $('#apps').append(el);
  app.el = el;
  // One app that throws as it starts must not stop the rest.
  try { app.api = app.def.mount(el.firstChild, context(app.def.id)) || {}; } catch (err) { console.error(`Quad OS: app "${app.def.id}" failed to start`, err); }
  // A video that has just got its first frame is worth a new picture (media events don't
  // bubble, hence the capture).
  el.addEventListener('loadeddata', () => { if (current !== app.def.id) snap(app.def.id, true); }, true);
  rest(app);
}

export function open(id, arg) {
  const app = apps.get(id);
  if (!app) return;
  if (current && current !== id) home();
  mount(app);
  if (current !== id) {
    reveal(id);  // its tile may be on another page
    rest(app);   // the home screen may have been scrolled since
    unstow(app);
    tile(id)?.classList.add('out');   // the window is the icon from here on
    app.el.getBoundingClientRect(); // commit where it is so the transition runs
    app.el.classList.add('open');
    current = id;
    screen.classList.add('in-app');
    renderChips(current);
    app.api.show?.();
  }
  if (arg != null) app.api.deeplink?.(arg);
}

export function home() {
  if (!current) return;
  const app = apps.get(current);
  app.api.hide?.();
  app.stale = true;   // its tile needs a new picture, taken once the window has landed (stow)
  rest(app);
  app.el.classList.remove('open');
  current = null;
  // Once it has shrunk into its icon, put the window away.
  clearTimeout(app.stowing);
  app.stowing = setTimeout(() => stow(app), 420);
  screen.classList.remove('in-app');
  renderChips(current);
}

// ---- pages ----
// The home screen is a row of pages, swiped sideways a page at a time; a page is a square
// grid of square tiles, three by three. There are no folders and nothing marks which page
// is on.

// Calls fn when el is tapped. On release rather than on click: for a moment after a swipe
// the browser delivers touches but holds back their clicks, which made a quick re-open do
// nothing.
// While a finger is on it the tile is pressed in a little (.pressed in home.css); it lets go
// as soon as the touch turns into a swipe.
function onTap(el, fn) {
  let down = null;
  const near = (e) => Math.hypot(e.clientX - down.x, e.clientY - down.y) < 30 * fit;
  const lift = () => { down = null; el.classList.remove('pressed'); };
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; el.classList.add('pressed'); });
  el.addEventListener('pointermove', (e) => { if (down && !near(e)) el.classList.remove('pressed'); });
  el.addEventListener('pointerup', (e) => {
    const tapped = down && near(e);
    lift();
    if (tapped) fn();
  });
  el.addEventListener('pointercancel', lift);
  el.addEventListener('pointerleave', lift);
  el.addEventListener('click', (e) => { if (!e.pointerType) fn(); });   // keyboard
}

function appTile(def) {
  const el = document.createElement('button');
  el.className = 'tile';
  el.dataset.app = def.id;
  el.setAttribute('aria-label', def.name);
  el.innerHTML = `<span class="face">${shot(def.id)}</span>`;
  onTap(el, () => open(def.id));
  return el;
}

// The clock tile (clock.js keeps it up to date).
function clockTile() {
  const el = document.createElement('div');
  el.className = 'tile';
  el.dataset.widget = 'clock';
  el.innerHTML = '<span class="face"><span class="clock"><b id="clock-time"></b><span id="clock-date"></span><span id="clock-chips"></span></span></span>';
  return el;
}

// Lay tiles out on pages inside el.
function paginate(el, tiles) {
  const pages = document.createElement('div');
  pages.className = 'pages';
  for (let i = 0; i < tiles.length; i += PER_PAGE) {
    const page = document.createElement('div');
    page.className = 'page';
    page.style.setProperty('--n', SIDE);
    page.append(...tiles.slice(i, i + PER_PAGE));
    pages.append(page);
  }
  el.append(pages);
  paging(pages);
}

// Turning pages by hand. The row follows the finger, and on letting go it runs to the next
// page (if it was dragged a fifth of the way, or flicked) or back, quickly, at a pace set
// by the flick. The browser's own snapping scroll is not used: it takes its time settling.
const PAGE_SLOP = 10;      // px sideways before the row starts to move
const PAGE_TURN = 0.2;     // how far across a drag must be for letting go to turn the page
const PAGE_FLICK = 0.25;   // px per ms that turns it regardless
function paging(pages) {
  let g = null, run = 0, x = 0;
  const last = () => (pages.children.length - 1) * SIZE;
  // The row is moved as one layer (a transform), which costs the Pi nothing to redraw; a
  // scrolling box would repaint every tile on the way. pages.turned: how far, for place().
  const set = (left) => {
    x = left;
    pages.turned = Math.round(left);
    pages.style.transform = `translate3d(${-left}px, 0, 0)`;
  };
  const to = (left, speed = 0) => {
    cancelAnimationFrame(run);
    const from = x, far = left - from;
    if (!far) return;
    // Faster for a harder flick; never long enough to wait for.
    const ms = Math.max(160, Math.min(300, speed > 0 ? Math.abs(far) / speed * 2.2 : 300));
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      set(from + far * (1 - (1 - t) ** 3));
      if (t < 1) run = requestAnimationFrame(step);
    };
    run = requestAnimationFrame(step);
  };
  pages.turn = (left) => { cancelAnimationFrame(run); set(left); };   // at once (reveal)
  pages.addEventListener('pointerdown', (e) => {
    if (g || current) return;
    cancelAnimationFrame(run);
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, from: x, drag: false, trail: [[performance.now(), e.clientX]] };
  });
  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = (e.clientX - g.x) / fit, dy = (e.clientY - g.y) / fit;
    g.trail.push([performance.now(), e.clientX]);
    if (g.trail.length > 6) g.trail.shift();
    if (!g.drag) {
      if (Math.abs(dx) < PAGE_SLOP || Math.abs(dx) < Math.abs(dy)) return;
      g.drag = true;
      g.ox = dx;   // it moves from where the finger is now, so it does not jump to catch up
    }
    // Past the first or last page it follows at a third of the pace, and springs back.
    let left = g.from - (dx - g.ox);
    if (left < 0) left /= 3;
    if (left > last()) left = last() + (left - last()) / 3;
    set(left);
  });
  const finish = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const was = g;
    g = null;
    const [t0, x0] = was.trail[0];
    const dt = performance.now() - t0;
    const speed = dt > 0 ? (x0 - e.clientX) / fit / dt : 0;   // px per ms, leftward (to the next page)
    const at = x / SIZE, start = Math.round(was.from / SIZE);
    let page = start;
    if (was.drag) {
      if (speed > PAGE_FLICK || at - start > PAGE_TURN) page = start + 1;
      if (speed < -PAGE_FLICK || start - at > PAGE_TURN) page = start - 1;
    }
    to(Math.max(0, Math.min(last(), page * SIZE)), Math.abs(speed));
  };
  addEventListener('pointerup', finish);
  addEventListener('pointercancel', finish);
  // A trackpad or mouse wheel, on a desk: one page a gesture.
  let wheeled = 0;
  pages.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(d) < 12 || performance.now() - wheeled < 500) return;
    wheeled = performance.now();
    to(Math.max(0, Math.min(last(), (Math.round(x / SIZE) + Math.sign(d)) * SIZE)));
  }, { passive: true });
}

// Bring an app's tile on show: the home screen turned to its page.
function reveal(id) {
  const el = tile(id);
  if (!el) return;
  const page = el.closest('.page'), pages = el.closest('.pages');
  pages.turn(page.offsetLeft);
}

// Closing an app by hand: swipe up from the bottom edge and its window comes away under
// the finger, following it and getting smaller the further up it goes, while the home
// screen comes forward behind. Drop it far enough up (or flick it) and it flies to its
// tile; drop it sooner and it goes back to full size. There is nothing to hold part way,
// and no app switcher.
const SWIPE_EDGE = 72;     // px from the bottom where the swipe can start in an app
const SWIPE_SLOP = 14;     // px of upward travel before the window comes away (a tile's own tap allows 30)
const SWIPE_FAR = 430;     // px of travel by which the window is as small as its tile
const SWIPE_SHUT = 180;    // px of travel past which dropping it closes it
const SWIPE_FLICK = 0.5;   // px per ms upward that closes it regardless of travel
// start(e): { el, back, ready } if this touch may begin a swipe (el: the window, back: what
// is behind it, ready(): called as it comes away), else null. shut(): close it.
// tap(e, onTile): the touch ended without becoming a swipe. capture: take the touches
// before the app sees them, and keep them once the swipe is under way.
function swipeUp({ on, capture = false, start, shut, tap }) {
  let g = null;
  const home = $('#home');
  on.addEventListener('pointerdown', (e) => {
    if (g) return;
    const what = start(e);
    if (!what) return;
    const box = screen.getBoundingClientRect();
    g = { ...what, id: e.pointerId, x: e.clientX, y: e.clientY, px: (e.clientX - box.left) / fit, py: (e.clientY - box.top) / fit,
      dy: 0, swipe: false, tile: !!e.target.closest?.('.tile'), trail: [[performance.now(), e.clientY]] };
  }, capture);
  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = (e.clientX - g.x) / fit;
    const dy = g.dy = Math.max(0, (g.y - e.clientY) / fit);
    g.trail.push([performance.now(), e.clientY]);
    if (g.trail.length > 6) g.trail.shift();
    if (!g.swipe) {
      if (dy < SWIPE_SLOP || dy < Math.abs(dx) * 1.5) return;   // clearly upward: a sideways drag is the app's own
      g.swipe = true;
      g.ox = dx;   // where the finger had got to when the window came away: it moves from
      g.oy = dy;   // there, not from where the touch began, so it does not jump to catch up
      g.ready();
      g.el.classList.add('dragging');
      screen.classList.add('dragging');
    }
    if (capture) e.stopPropagation();   // past the slop the gesture belongs to the shell, not the app
    // The window shrinks toward its tile's size as it rises, about the point the finger
    // took hold of, so that point stays under the finger (windows scale about the middle
    // of their bottom edge).
    // It only rises: it never follows the finger sideways.
    const mx = 0, my = Math.max(0, dy - g.oy);
    const far = clamp(my / (SWIPE_FAR - SWIPE_SLOP));
    const scale = 1 + (g.el.resting.scale - 1) * far;
    g.el.style.transform = `translate(${mx + (1 - scale) * (g.px - SIZE / 2)}px, ${-my + (1 - scale) * (g.py - SIZE)}px) scale(${scale})`;
    g.back.style.opacity = clamp(far / 0.5);
    if (g.back === home) home.style.transform = `scale(${0.86 + 0.14 * far})`;
  }, capture);
  const finish = (e, cancelled) => {
    if (!g || e.pointerId !== g.id) return;
    const was = g;
    g = null;
    if (!was.swipe) {
      if (!cancelled) tap?.(e, was);
      return;
    }
    // The release itself always reaches the app: it saw the touch begin, and must see it end
    // (a video player that never hears the finger lift ignores every swipe after it).
    const [t0, y0] = was.trail[0];
    const dt = performance.now() - t0;
    const speed = dt > 0 ? (y0 - e.clientY) / fit / dt : 0;   // px per ms, upward
    // Hand the window back to CSS, which glides it on from wherever it has got to: to its
    // tile if it is being closed, back to full size if not.
    was.el.classList.remove('dragging');
    screen.classList.remove('dragging');
    was.el.style.transform = was.back.style.opacity = was.back.style.transform = '';
    if (!cancelled && (was.dy > SWIPE_SHUT || speed > SWIPE_FLICK)) shut();
  };
  addEventListener('pointerup', (e) => finish(e, false), capture);
  addEventListener('pointercancel', (e) => finish(e, true), capture);
}

// An app: swipe up from the bottom edge to close it.
function appGestures() {
  swipeUp({
    on: window,
    capture: true,
    start: (e) => {
      if (!current) return null;
      const box = screen.getBoundingClientRect();
      const y = (e.clientY - box.top) / fit;
      if (y < SIZE - SWIPE_EDGE || y > SIZE) return null;
      const app = apps.get(current);
      return { el: app.el, back: $('#home'), ready: () => rest(app) };
    },
    shut: home,
  });
}

const clampTilt = (v) => Math.max(-5, Math.min(5, parseFloat(v) || 0));
// Tilt: degrees clockwise to turn the whole picture, for a panel that sits a little
// crooked in its enclosure. Set in Settings (or with ?tilt=1); remembered on the device.
export function getTilt() { return clampTilt(localStorage.getItem('quad.tilt')); }
export function setTilt(v) {
  const tilt = clampTilt(v);
  localStorage.setItem('quad.tilt', tilt);
  screen.style.setProperty('--tilt', `${tilt}deg`);
}

// Rotation: the quarter turn of the whole picture (0, 90, 180, 270), for a case stood on
// another side. The Pi's server turns the display itself, touches and all (deploy/serve.py),
// and remembers it; here it only matters to the nudge that centres the picture in the
// enclosure's window, which is a move on the glass and so points another way in the page.
let rotation = 0;
function showRotation() {
  const [x, y] = { 0: [0, 4], 90: [4, 0], 180: [0, -4], 270: [-4, 0] }[rotation];
  screen?.style.setProperty('--nudge-x', `${x}px`);
  screen?.style.setProperty('--nudge-y', `${y}px`);
}
export function getRotation() { return rotation; }
export async function setRotation(turn) {
  try {
    const reply = await fetch(`/rotation/${turn}`, { method: 'POST' });
    rotation = Number(await reply.text()) || 0;   // what it is now, whether or not it took
  } catch { /* no server to turn it */ }
  showRotation();
  return rotation;
}
export async function loadRotation() {
  if (globalThis.QuadNoPanel) return showRotation();   // a web host: nothing turns (os/boot.js)
  try {
    const reply = await fetch('/rotation');
    if (reply.ok) rotation = Number(await reply.text()) || 0;
  } catch { /* stays as it is */ }
  showRotation();
}

// On the real panel fit is 1; on a bigger dev screen the 720 px square is scaled to fit.
function fitScreen() {
  fit = Math.min(innerWidth, innerHeight) / SIZE;
  screen.style.setProperty('--fit', fit);
}

// Called once, after every app has been registered, with the home screen from apps/apps.js.
export function startShell(entries = [...apps.keys()]) {
  screen = $('#screen');
  loadRotation();
  fitScreen();
  const asked = new URLSearchParams(location.search).get('tilt');
  setTilt(asked != null ? asked : getTilt());
  addEventListener('resize', fitScreen);

  // The home screen's tiles. Apps that failed to load are left out.
  layout = entries.filter((entry) => (typeof entry === 'string' ? apps.has(entry) : entry.widget === 'clock'));
  const tiles = layout.map((entry) => (typeof entry === 'string' ? appTile(apps.get(entry).def) : clockTile()));
  paginate($('#tiles'), tiles);
  appGestures();
  // With a keyboard plugged in, Esc closes the open app too.
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) { e.preventDefault(); home(); } });

  // Every app is mounted straight away, without animation: nothing should glide or change
  // shape while the page is loading. Once the fonts are in and layout is final, each has
  // its picture taken for the home screen and is put away, and animations switch on.
  screen.classList.add('booting');
  for (const app of apps.values()) mount(app);
  const settled = () => {
    fitShots();
    for (const app of apps.values()) { rest(app); snap(app.def.id); stow(app); }
    screen.getBoundingClientRect();
    requestAnimationFrame(() => screen.classList.remove('booting'));
  };
  Promise.race([document.fonts?.ready, new Promise((done) => setTimeout(done, 1500))]).then(settled);
}
