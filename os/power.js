// Power: "off" is the screen going dark, with everything still running underneath.
// A black sheet covers the picture and, on the Pi, the backlight is switched off through
// the local server (deploy/serve.py). The next touch anywhere brings it back, and that
// touch does nothing else.
let state = null;          // null (on), 'off' or 'waking'
let sheet, timer;
let line = Promise.resolve();

// Requests go out one after another so "on" can never overtake an earlier "off".
function backlight(on) {
  if (globalThis.QuadNoPanel) return;   // a web host: no backlight to switch (os/boot.js)
  line = line.then(() => fetch(`/screen/${on ? 'on' : 'off'}`, { method: 'POST' }).catch(() => {}));
}

export function sleep() {
  if (state) return;
  state = 'off';
  sheet.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(() => backlight(false), 320);   // once the picture has faded to black
}

function wake() {
  state = 'waking';
  clearTimeout(timer);
  backlight(true);
  sheet.classList.remove('on');
}

export function startPower() {
  sheet = document.createElement('div');
  sheet.id = 'off';
  document.body.append(sheet);
  backlight(true);   // a reload always comes back with the screen lit

  // Registered before anything else listens on the window, so a waking touch is
  // swallowed whole: nothing underneath sees it.
  const swallow = (e) => {
    if (!state) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (state === 'off' && e.type === 'pointerdown') wake();
    if (state === 'waking' && (e.type === 'pointerup' || e.type === 'pointercancel')) {
      clearTimeout(timer);
      timer = setTimeout(() => { state = null; }, 350);   // outlasts the touch's click
    }
  };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click']) {
    addEventListener(type, swallow, true);
  }
}
