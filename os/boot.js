// Entry point: load the apps listed in apps/apps.js, then start the shell.
import { apps, register, open, home, startShell } from './shell.js';
import { startClock } from './clock.js';
import { startPower } from './power.js';
import layout from '../apps/apps.js';

const appIds = [...new Set(layout.flatMap((entry) => (typeof entry === 'string' ? [entry] : [])))];

// An app is a folder: apps/<id>/app.js (default export: the app) and apps/<id>/app.css.
function loadApp(id) {
  const css = new Promise((done) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `apps/${id}/app.css`;
    link.onload = link.onerror = done;
    document.head.append(link);
  });
  return Promise.all([import(`../apps/${id}/app.js`), css]).then(([mod]) => mod.default);
}

const params = new URLSearchParams(location.search);
if (params.has('kiosk')) document.documentElement.classList.add('kiosk');
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('dragstart', (e) => e.preventDefault());

// After a reboot of the Pi every app starts afresh: what the apps kept (their stores, and the
// stills of their videos) is dropped before any of them is loaded. A reload within the same
// boot, a deploy for one, keeps it all. The tilt is the device's own setting and stays.
try {
  const reply = await fetch('/boot-id', { signal: AbortSignal.timeout(2000) });
  const boot = reply.ok ? (await reply.text()).trim() : '';
  // An answer with nothing in it (or none of the kind at all): this is not the panel but a
  // plain web host, with no backlight, no rotation and no emoji pictures to ask after.
  if (!boot) globalThis.QuadNoPanel = true;
  if (boot && boot !== localStorage.getItem('quad.boot')) {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('quad:') || k.startsWith('quad.shot.'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.setItem('quad.boot', boot);
  }
} catch { /* no answer: carry on with what is kept */ }

// One broken app must not stop the OS from starting.
const loaded = await Promise.allSettled(appIds.map(loadApp));
loaded.forEach((result, i) => {
  if (result.status === 'fulfilled') register(result.value);
  else console.error(`Quad OS: app "${appIds[i]}" failed to load`, result.reason);
});

startShell(layout);
startPower();
startClock({ tapChip: open });

// For the console, and for anything outside the OS that wants to drive it.
window.Quad = { open, home, apps };

// Deep link for testing: #app=timer (apps that take one also get &arg=...)
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('app')) open(hash.get('app'), hash.get('arg'));
