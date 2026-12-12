// The shell: which apps exist, which one is open, and the home screen's tiles.
//
// An app is a module in apps/<id>/app.js whose default export is
//   { id, name, mount, tile, background }
//   mount(root, os)  called once — when the app is first opened, or just after boot,
//                    whichever comes first (every app is mounted so the app switcher has
//                    a card for it). May return { show(), hide(), deeplink(arg) }.
//   tile(face, os)   draws the app's live tile on the home screen (called at boot and
//                    each time the app is closed).
// Apps stay mounted in the background. `os` is the context() object below.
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

// Where an app's window sits when it is shrunk onto its home-screen icon: the transform
// and corner radius that make the 720 px window cover the icon exactly. Apps open from
// this and close back to it.
export function iconBox(id) {
  const icon = face(id);
  if (!icon) return null;
  let x = 0, y = 0;   // layout px on the panel, unaffected by home's own animation
  for (let n = icon; n && n !== screen; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  const scale = icon.offsetWidth / SIZE;
  return {
    transform: `translate(${x + icon.offsetWidth / 2 - SIZE / 2}px, ${y + icon.offsetHeight - SIZE}px) scale(${scale})`,
    radius: `${parseFloat(getComputedStyle(icon).borderRadius) / scale}px`,
  };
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
}

export function open(id, arg) {
  const app = apps.get(id);
  if (!app) return;
  closeSwitcher?.();
  if (current && current !== id) home();
  mount(app);
  recent = [id, ...recent.filter((x) => x !== id)];
  if (current !== id) {
    const el = app.el;
    // Grow out of the icon, unless something (the app switcher) has already placed it.
    const from = !current && !el.style.transform && iconBox(id);
    if (from) {
      el.style.transition = 'none';
      el.style.transform = from.transform;
      el.style.borderRadius = from.radius;
    }
    el.getBoundingClientRect(); // commit the starting state so the transition runs
    if (from) {
      el.style.transition = el.style.transform = el.style.borderRadius = '';
      el.classList.add('opening');
      setTimeout(() => el.classList.remove('opening'), 340);
    }
    el.classList.add('open');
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
  app.def.tile?.(face(current), context(current));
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
    def.tile?.(el.firstChild, context(def.id));
  }

  // Apps marked background: true start with the OS; the rest are mounted a moment later,
  // so the app switcher has a card for each of them.
  for (const app of apps.values()) if (app.def.background) mount(app);
  setTimeout(() => { for (const app of apps.values()) mount(app); }, 400);
}
