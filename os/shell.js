// The shell: which apps exist, which one is open, and the home screen's pages, tiles and
// folders.
//
// An app is a module in apps/<id>/app.js whose default export is { id, name, icon, color, mount }.
//   color            the app's own colour: the accent in its icon, and --spot inside its window.
//   mount(root, os)  called once, at boot. May return { show(), hide(), deeplink(arg) }.
// Every app stays mounted and keeps running. Closed, its window is put away and its tile
// on the home screen shows a picture of it as it was left (snap(), below). There are no
// icons: an app looks like itself.
// `os` is the context() object below.
import { $, SIZE, clamp } from './dom.js';
import { store } from './store.js';
import { notify, beep } from './notify.js';
import { setChip, renderChips } from './clock.js';
import { sleep } from './power.js';

export const apps = new Map();   // id -> { def, el, api }
export let current = null;       // id of the open app, or null on the home screen
export let recent = [];          // app ids, most recently opened first
export let fit = 1;              // 1 on the real panel; smaller or larger on a dev screen
export let screen;

// The app switcher registers a function here that puts its cards away.
let closeSwitcher = null;
export function setSwitcherCloser(fn) { closeSwitcher = fn; }

export function register(def) { apps.set(def.id, { def, el: null, api: {} }); }

// The home screen: app ids, folders ({ folder, name, apps }) and widgets ({ widget }), as
// apps/apps.js lists them.
let layout = [];
let folder = null;               // id of the folder that is showing, or null
const PER_PAGE = 9;              // three by three at most
// A page is a square grid that fits what is on it: this many tiles a side.
const side = (count) => (count <= 1 ? 1 : count <= 4 ? 2 : 3);

const tile = (id) => $(`.tile[data-app="${id}"]`);
const face = (id) => $(`.tile[data-app="${id}"] .face`);
const folderOf = (id) => layout.find((entry) => entry.apps?.includes(id)) ?? null;

// Where an element sits, in layout px from the top left of `stop`: where it would be drawn
// with nothing animating, less however far the pages it is on have been scrolled.
function place(el, stop) {
  let x = 0, y = 0;
  for (let n = el; n && n !== stop; n = n.offsetParent) {
    x += n.offsetLeft;
    y += n.offsetTop;
    if (n !== el) { x -= n.scrollLeft; y -= n.scrollTop; }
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
    scale: () => fit,
    home,
    beep,
    sleep,
    tilt: { get: getTilt, set: setTilt },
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
const WINDOW_STATES = ['open', 'away', 'card', 'tracking', 'side', 'in'];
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
// Take an app's picture afresh, for every slot that shows it (its own tile, and its place in
// a folder's tile). keep: also keep its video frames for next time.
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
// The same for any window (an app's, or a folder's) and the slot it rests on.
function restOn(el, slot) {
  if (!slot || !slot.offsetWidth) return;
  const { x, y } = place(slot, screen);   // layout px on the panel, unaffected by home's own animation
  // A slot that is pressed in (or springing back) is drawn smaller about its centre; the
  // window starts from the size it is seen at, so nothing jumps as it takes over.
  const style = getComputedStyle(slot);
  const pressed = style.transform === 'none' ? 1 : new DOMMatrix(style.transform).a || 1;
  const scale = slot.offsetWidth / SIZE * pressed;
  const to = { x: x + slot.offsetWidth / 2 - SIZE / 2, y: y + slot.offsetHeight - SIZE - slot.offsetHeight * (1 - pressed) / 2, scale, radius: parseFloat(style.borderRadius) * pressed / scale };
  el.resting = to;   // the same in numbers, for a window that is moved by hand (folderGestures)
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
  app.api = app.def.mount(el.firstChild, context(app.def.id)) || {};
  // A video that has just got its first frame is worth a new picture (media events don't
  // bubble, hence the capture).
  el.addEventListener('loadeddata', () => { if (current !== app.def.id) snap(app.def.id, true); }, true);
  rest(app);
}

export function open(id, arg) {
  const app = apps.get(id);
  if (!app) return;
  closeSwitcher?.();
  if (current && current !== id) home();
  mount(app);
  recent = [id, ...recent.filter((x) => x !== id)];
  if (current !== id) {
    reveal(id);  // its icon may be on another page, or in a folder that is shut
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
  closeSwitcher?.();
  const app = apps.get(current);
  app.api.hide?.();
  app.stale = true;   // its tile needs a new picture, taken once the window has landed (stow)
  rest(app);
  app.el.classList.remove('open');
  current = null;
  // Once it has shrunk into its icon, put the window away.
  clearTimeout(app.stowing);
  app.stowing = setTimeout(() => { if (!app.el.classList.contains('card')) stow(app); }, 680);
  screen.classList.remove('in-app');
  renderChips(current);
}

// ---- pages and folders ----
// The home screen is a row of pages, swiped sideways a page at a time; a page is a square
// grid of square tiles. A folder is a tile that holds apps, drawn as its own page in
// miniature: tapping it opens a window of its pages, the way an app opens. Swipe up (it
// shrinks to its tile as the finger goes), or tap between the tiles, to shut it. An app
// opened from a folder comes back to the folder when it is closed.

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

// A folder's tile: its first page in miniature.
function folderTile(entry, defs) {
  const el = document.createElement('button');
  el.className = 'tile';
  el.dataset.folder = entry.folder;
  el.setAttribute('aria-label', entry.name);
  const shown = defs.slice(0, PER_PAGE);
  el.innerHTML = `<span class="face"><span class="mini" style="--n:${side(shown.length)}">${shown.map((def) => `<i>${shot(def.id)}</i>`).join('')}</span></span>`;
  onTap(el, () => showFolder(entry.folder));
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

// Lay tiles out on pages inside el, with a dot per page when there is more than one.
function paginate(el, tiles) {
  const pages = document.createElement('div');
  pages.className = 'pages';
  for (let i = 0; i < tiles.length; i += PER_PAGE) {
    const page = document.createElement('div');
    page.className = 'page';
    page.style.setProperty('--n', side(Math.min(tiles.length, PER_PAGE)));
    page.append(...tiles.slice(i, i + PER_PAGE));
    pages.append(page);
  }
  const dots = document.createElement('div');
  dots.className = 'dots';
  if (pages.children.length > 1) for (const _ of pages.children) dots.append(document.createElement('i'));
  const mark = () => {
    const at = Math.round(pages.scrollLeft / (pages.clientWidth || SIZE));
    [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i === at));
  };
  pages.addEventListener('scroll', mark, { passive: true });
  mark();
  el.append(pages, dots);
}

// A folder opens and shuts the way an app does: its window (the folder's pages) grows out
// of its tile to fill the panel, and shrinks back onto the tile to shut. The tile is the
// same page in miniature, so nothing needs to cover the join. null: back to the home screen.
const folderEl = (id) => $(`#folders .folder[data-folder="${id}"]`);
const folderTileEl = (id) => $(`.tile[data-folder="${id}"]`);
export function showFolder(id) {
  if (folder === id) return;
  if (folder) {
    const el = folderEl(folder), slot = folderTileEl(folder);
    restOn(el, $('.face', slot));
    el.classList.remove('open');
    // Once it has shrunk into its tile, put the window away.
    clearTimeout(el.stowing);
    el.stowing = setTimeout(() => { el.classList.add('away'); slot.classList.remove('out'); }, 680);
  }
  folder = id;
  if (id) {
    const el = folderEl(id), slot = folderTileEl(id);
    clearTimeout(el.stowing);
    el.classList.remove('away');
    restOn(el, $('.face', slot));
    slot.classList.add('out');        // the window is the tile from here on
    el.getBoundingClientRect();       // commit where it is so the transition runs
    el.classList.add('open');
  }
  screen.classList.toggle('in-folder', !!id);
}

// Bring an app's tile on show: its folder (or the home screen), turned to its page.
function reveal(id) {
  const el = tile(id);
  if (!el) return;
  showFolder(folderOf(id)?.folder ?? null);
  const page = el.closest('.page'), pages = el.closest('.pages');
  if (Math.abs(pages.scrollLeft - page.offsetLeft) > 1) pages.scrollTo({ left: page.offsetLeft, behavior: 'instant' });
}

// Shutting a folder by hand: swipe up and its window shrinks toward its tile as the finger
// travels, the home screen coming forward behind it; there is no card to hold part way, as
// there is for an app. Let go far enough up (or flick) and it finishes shutting, otherwise
// it opens out again. The swipe can start anywhere in the folder, since nothing in it
// scrolls up and down. A tap that lands between the icons shuts it too.
const SWIPE_SLOP = 32;     // px of upward travel before the window starts to move (a tile's own tap allows 30)
const SWIPE_FULL = 340;    // px of travel that brings the window all the way to its tile
const SWIPE_SHUT = 0.3;    // how far along it must be for letting go to shut it
const SWIPE_FLICK = 0.5;   // px per ms upward that shuts it regardless of travel
function folderGestures(el) {
  let g = null;
  const home = $('#home');
  // Hand the window back to CSS, which glides it on from wherever it has got to.
  const release = () => {
    el.classList.remove('dragging');
    screen.classList.remove('folder-dragging');
    el.style.transform = home.style.opacity = home.style.transform = '';
  };
  el.addEventListener('pointerdown', (e) => {
    if (g || current) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, at: 0, swipe: false, tile: !!e.target.closest('.tile'), trail: [[performance.now(), e.clientY]] };
  });
  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = (e.clientX - g.x) / fit;
    const dy = Math.max(0, (g.y - e.clientY) / fit);
    g.trail.push([performance.now(), e.clientY]);
    if (g.trail.length > 6) g.trail.shift();
    if (!g.swipe) {
      if (dy < SWIPE_SLOP || dy < Math.abs(dx)) return;
      g.swipe = true;
      restOn(el, $('.face', folderTileEl(el.dataset.folder)));
      el.classList.add('dragging');
      screen.classList.add('folder-dragging');
    }
    // Part way between full size and resting on the tile, by how far the finger has gone.
    const at = g.at = clamp((dy - SWIPE_SLOP) / (SWIPE_FULL - SWIPE_SLOP));
    const to = el.resting;
    const scale = 1 + (to.scale - 1) * at;
    el.style.transform = `translate(${to.x * at}px, ${to.y * at}px) scale(${scale})`;
    home.style.opacity = clamp((at - 0.1) / 0.6);
    home.style.transform = `scale(${0.86 + 0.14 * at})`;
  });
  const finish = (e, cancelled) => {
    if (!g || e.pointerId !== g.id) return;
    const was = g;
    g = null;
    if (!was.swipe) {
      if (!cancelled && !was.tile && Math.hypot(e.clientX - was.x, e.clientY - was.y) < 30 * fit) showFolder(null);
      return;
    }
    const [t0, y0] = was.trail[0];
    const dt = performance.now() - t0;
    const speed = dt > 0 ? (y0 - e.clientY) / fit / dt : 0;   // px per ms, upward
    release();
    if (!cancelled && (was.at > SWIPE_SHUT || speed > SWIPE_FLICK)) showFolder(null);
  };
  addEventListener('pointerup', (e) => finish(e, false));
  addEventListener('pointercancel', (e) => finish(e, true));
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

// On the real panel fit is 1; on a bigger dev screen the 720 px square is scaled to fit.
function fitScreen() {
  fit = Math.min(innerWidth, innerHeight) / SIZE;
  screen.style.setProperty('--fit', fit);
}

// Called once, after every app has been registered, with the home screen from apps/apps.js.
export function startShell(entries = [...apps.keys()]) {
  screen = $('#screen');
  fitScreen();
  const asked = new URLSearchParams(location.search).get('tilt');
  setTilt(asked != null ? asked : getTilt());
  addEventListener('resize', fitScreen);

  // The home screen's tiles, and a set of pages for each folder. Apps that failed to load
  // are left out, and so is a folder with nothing in it.
  const loaded = (ids) => ids.filter((id) => apps.has(id)).map((id) => apps.get(id).def);
  layout = entries
    .map((entry) => (entry.folder ? { ...entry, apps: loaded(entry.apps).map((def) => def.id) } : entry))
    .filter((entry) => (typeof entry === 'string' ? apps.has(entry) : entry.folder ? entry.apps.length : entry.widget === 'clock'));
  const tiles = [];
  for (const entry of layout) {
    if (typeof entry === 'string') { tiles.push(appTile(apps.get(entry).def)); continue; }
    if (entry.widget) { tiles.push(clockTile()); continue; }
    const defs = loaded(entry.apps);
    tiles.push(folderTile(entry, defs));
    // The folder's window: a window like an app's, with pages of tiles for content.
    const el = document.createElement('section');
    el.className = 'app folder';
    el.dataset.folder = entry.folder;
    paginate(el, defs.map(appTile));
    folderGestures(el);
    $('#folders').append(el);
  }
  paginate($('#tiles'), tiles);

  // Every app is mounted straight away, without animation: nothing should glide or change
  // shape while the page is loading. Once the fonts are in and layout is final, each has
  // its picture taken for the home screen and is put away, and animations switch on.
  screen.classList.add('booting');
  for (const app of apps.values()) mount(app);
  const settled = () => {
    fitShots();
    for (const app of apps.values()) { rest(app); snap(app.def.id); stow(app); }
    for (const el of document.querySelectorAll('#folders .folder')) {
      restOn(el, $('.face', folderTileEl(el.dataset.folder)));
      el.classList.add('away');
    }
    screen.getBoundingClientRect();
    requestAnimationFrame(() => screen.classList.remove('booting'));
  };
  Promise.race([document.fonts?.ready, new Promise((done) => setTimeout(done, 1500))]).then(settled);
}
