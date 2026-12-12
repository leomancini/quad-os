// The shell: which apps exist, which one is open, and the home screen's tiles.
//
// An app is a module in apps/<id>/app.js whose default export is { id, name, mount }.
//   mount(root, os)  called once, at boot. May return { show(), hide(), deeplink(arg) }.
// Every app stays mounted: closed, its window is its live preview on the home screen.
// `os` is the context() object below.
import { $, SIZE } from './dom.js';
import { store } from './store.js';
import { notify, beep } from './notify.js';
import { setTitle, setChip, renderChips } from './bar.js';

export const apps = new Map();   // id -> { def, el, api }
export let current = null;       // id of the open app, or null on the home screen
export let recent = [];          // app ids, most recently opened first
export let fit = 1;              // 1 on the real panel; smaller or larger on a dev screen
export let screen;

// The app switcher registers a function here that puts its cards away.
let closeSwitcher = null;
export function setSwitcherCloser(fn) { closeSwitcher = fn; }

export function register(def) { apps.set(def.id, { def, el: null, api: {} }); }

const face = (id) => $(`.tile[data-app="${id}"] .face`);
const title = () => setTitle();

// What an app is handed as `os`.
function context(id) {
  return {
    store: store(id),
    notify: (o) => notify({ ...o, onTap: () => open(id) }),
    chip: (text) => { setChip(id, text); renderChips(current); },
    face: () => face(id),
    isOpen: () => current === id,
    scale: () => fit,
    home,
    beep,
  };
}

// ---- home-screen previews ----
// A closed app is not hidden. Its real window rests, scaled down, in its slot on the home
// screen, so the home screen is a grid of live miniatures. Opening an app is that window
// growing to full screen; closing is it shrinking back. CSS does the gliding (windows.css);
// this works out where each window rests.
function rest(app) {
  const slot = face(app.def.id);
  if (!slot || !app.el) return;
  let x = 0, y = 0;   // layout px on the panel, unaffected by home's own animation
  for (let n = slot; n && n !== screen; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  const scale = slot.offsetWidth / SIZE;
  app.el.style.setProperty('--rest',
    `translate(${x + slot.offsetWidth / 2 - SIZE / 2}px, ${y + slot.offsetHeight - SIZE}px) scale(${scale})`);
  app.el.style.setProperty('--rest-radius', `${parseFloat(getComputedStyle(slot).borderRadius) / scale}px`);
}

export function mount(app) {
  if (app.el) return;
  const el = document.createElement('section');
  el.className = 'app';
  el.dataset.app = app.def.id;
  el.dataset.name = app.def.name;
  el.innerHTML = '<div class="app-body"></div>';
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
  app.el.classList.remove('open');
  current = null;
  screen.classList.remove('in-app');
  title();
  renderChips(current);
}

export { title as refreshTitle };

// On the real panel fit is 1; on a bigger dev screen the 720 px square is scaled to fit.
function fitScreen() {
  fit = Math.min(innerWidth, innerHeight) / SIZE;
  screen.style.setProperty('--fit', fit);
}

// Called once, after every app has been registered.
export function startShell() {
  screen = $('#screen');
  fitScreen();
  addEventListener('resize', fitScreen);

  const tiles = $('#tiles');
  for (const { def } of apps.values()) {
    const el = document.createElement('button');
    el.className = 'tile';
    el.dataset.app = def.id;
    el.innerHTML = '<span class="face"></span><span class="name"></span>';
    $('.name', el).textContent = def.name;
    el.addEventListener('click', () => open(def.id));
    tiles.append(el);
  }

  // Every app is mounted straight away: its window is its own preview on the home screen.
  // They are put in place without animation: nothing should glide or change shape while
  // the page is loading. Animations switch on once the fonts are in and layout is final.
  screen.classList.add('booting');
  for (const app of apps.values()) mount(app);
  const settled = () => {
    for (const app of apps.values()) rest(app);
    screen.getBoundingClientRect();
    requestAnimationFrame(() => screen.classList.remove('booting'));
  };
  Promise.race([document.fonts?.ready, new Promise((done) => setTimeout(done, 1500))]).then(settled);
}
