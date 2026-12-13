// The shell: which apps exist, which one is open, and the home screen's tiles.
//
// An app is a module in apps/<id>/app.js whose default export is { id, name, icon, mount }.
//   mount(root, os)  called once, at boot. May return { show(), hide(), deeplink(arg) }.
// Every app stays mounted and keeps running. Closed, its window is put away and the home
// screen shows its icon (def.icon: SVG markup drawn on a 100x100 square).
// `os` is the context() object below.
import { $, SIZE } from './dom.js';
import { store } from './store.js';
import { notify, beep } from './notify.js';
import { setTitle, setChip, renderChips } from './bar.js';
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

const tile = (id) => $(`.tile[data-app="${id}"]`);
const face = (id) => $(`.tile[data-app="${id}"] .face`);
const title = () => setTitle();

// What an app is handed as `os`.
function context(id) {
  return {
    store: store(id),
    notify: (o) => notify({ ...o, onTap: () => open(id) }),
    chip: (text) => { setChip(id, text); renderChips(current); },
    isOpen: () => current === id,
    scale: () => fit,
    home,
    beep,
    sleep,
    tilt: { get: getTilt, set: setTilt },
  };
}

// ---- home-screen previews ----
// Each slot on the home screen holds its app's icon. A closed app's window carries the
// same icon over its content and rests exactly on the slot, so opening an app is the icon
// itself growing to full screen and thinning out to show the app; closing is the reverse,
// after which the window is put away and the slot's own icon shows again. CSS does the
// gliding (windows.css); this works out where each window rests.
function rest(app) {
  const slot = face(app.def.id);
  if (!slot || !app.el) return;
  let x = 0, y = -$('#tiles').scrollTop;   // layout px on the panel, unaffected by home's own animation
  for (let n = slot; n && n !== screen; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  const scale = slot.offsetWidth / SIZE;
  app.el.style.setProperty('--rest',
    `translate(${x + slot.offsetWidth / 2 - SIZE / 2}px, ${y + slot.offsetHeight - SIZE}px) scale(${scale})`);
  app.el.style.setProperty('--rest-radius', `${parseFloat(getComputedStyle(slot).borderRadius) / scale}px`);
}

// Put a closed app's window away (it keeps running, it just isn't drawn).
export function stow(app) {
  clearTimeout(app.stowing);
  if (!app.el || app.def.id === current) return;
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
  el.innerHTML = `<div class="app-body"></div><div class="app-icon"><svg viewBox="0 0 100 100">${app.def.icon || ''}</svg></div>`;
  $('#apps').append(el);
  app.el = el;
  app.api = app.def.mount(el.firstChild, context(app.def.id)) || {};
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
    rest(app);   // the home screen may have been scrolled since
    unstow(app);
    tile(id)?.classList.add('out');   // the window is the icon from here on
    app.el.getBoundingClientRect(); // commit where it is so the transition runs
    app.el.classList.add('open');
    current = id;
    screen.classList.add('in-app');
    title();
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
  rest(app);
  app.el.classList.remove('open');
  current = null;
  // Once it has shrunk into its icon, put the window away.
  clearTimeout(app.stowing);
  app.stowing = setTimeout(() => { if (!app.el.classList.contains('card')) stow(app); }, 520);
  screen.classList.remove('in-app');
  title();
  renderChips(current);
}

export { title as refreshTitle };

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

// Called once, after every app has been registered.
export function startShell() {
  screen = $('#screen');
  fitScreen();
  const asked = new URLSearchParams(location.search).get('tilt');
  setTilt(asked != null ? asked : getTilt());
  addEventListener('resize', fitScreen);

  const tiles = $('#tiles');
  for (const { def } of apps.values()) {
    const el = document.createElement('button');
    el.className = 'tile';
    el.dataset.app = def.id;
    el.innerHTML = `<span class="face"><svg viewBox="0 0 100 100">${def.icon || ''}</svg></span><span class="name"></span>`;
    $('.name', el).textContent = def.name;
    // Opened on release rather than on click: for a moment after a swipe the browser
    // delivers touches but holds back their clicks, which made a quick re-open do nothing.
    let down = null;
    el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 30 * fit) open(def.id);
      down = null;
    });
    el.addEventListener('pointercancel', () => { down = null; });
    el.addEventListener('click', (e) => { if (!e.pointerType) open(def.id); });   // keyboard
    tiles.append(el);
  }

  // Every app is mounted straight away, without animation: nothing should glide or change
  // shape while the page is loading. Once the fonts are in and layout is final, each has
  // its picture taken for the home screen and is put away, and animations switch on.
  screen.classList.add('booting');
  for (const app of apps.values()) mount(app);
  const settled = () => {
    for (const app of apps.values()) { rest(app); stow(app); }
    screen.getBoundingClientRect();
    requestAnimationFrame(() => screen.classList.remove('booting'));
  };
  Promise.race([document.fonts?.ready, new Promise((done) => setTimeout(done, 1500))]).then(settled);
}
