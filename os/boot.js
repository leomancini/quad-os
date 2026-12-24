// Entry point: load the apps listed in apps/apps.js (on the home screen or in its folders),
// then start the shell.
import { apps, register, open, home, startShell } from './shell.js';
import { startClock } from './clock.js';
import { startSwitcher } from './switcher.js';
import { startPower } from './power.js';
import layout from '../apps/apps.js';

const appIds = [...new Set(layout.flatMap((entry) => (typeof entry === 'string' ? [entry] : entry.apps ?? [])))];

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

// One broken app must not stop the OS from starting.
const loaded = await Promise.allSettled(appIds.map(loadApp));
loaded.forEach((result, i) => {
  if (result.status === 'fulfilled') register(result.value);
  else console.error(`Quad OS: app "${appIds[i]}" failed to load`, result.reason);
});

startShell(layout);
startPower();   // before the switcher, so a touch that wakes the screen stops here
startClock({ tapChip: open });
startSwitcher();

// For the console, and for anything outside the OS that wants to drive it.
window.Quad = { open, home, apps };

// Deep link for testing: #app=timer (apps that take one also get &arg=...)
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get('app')) open(hash.get('app'), hash.get('arg'));
