// Settings: square the picture up with the enclosure, turn it a quarter at a time, choose how
// apps are stepped through (swiping, tapping a side, or both: lib/nav.js), quit to the Pi's
// desktop, and turn the screen off.
import { navMode } from '../lib/nav.js';

const NAV = { both: 'Swipe + tap', swipe: 'Swipe', tap: 'Tap' };

export default {
  id: 'settings',
  name: 'Settings',
  color: '#f4f4f2',   // the app's own colour: --spot inside it

  mount(root, os) {
    root.innerHTML =
      `<div class="st">
         <div class="st-row">
           <div class="st-label"><b>Screen tilt</b></div>
           <div class="st-step"><button data-d="-1">−</button><output class="st-tilt"></output><button data-d="1">+</button></div>
         </div>
         <button class="st-row st-turn">
           <div class="st-label"><b>Rotation</b></div>
           <output class="st-rot"></output>
         </button>
         <button class="st-row st-nav">
           <div class="st-label"><b>Navigation</b></div>
           <output class="st-mode"></output>
         </button>
         <button class="st-row st-quit">
           <div class="st-label"><b>Quit to desktop</b></div>
         </button>
         <button class="st-row st-off">
           <div class="st-label"><b>Power off</b></div>
         </button>
       </div>`;
    const tilt = root.querySelector('.st-tilt'), rot = root.querySelector('.st-rot'), mode = root.querySelector('.st-mode');
    const show = () => {
      tilt.textContent = `${os.tilt.get().toFixed(1)}°`;
      rot.textContent = `${os.rotation.get()}°`;
      mode.textContent = NAV[navMode.get()];
    };
    root.querySelectorAll('.st-step button').forEach((b) => b.addEventListener('click', () => {
      os.tilt.set(Math.round((os.tilt.get() + Number(b.dataset.d) * 0.1) * 10) / 10);
      show();
    }));
    // A tap turns the picture a quarter on, round to where it began.
    let turning = false;
    root.querySelector('.st-turn').addEventListener('click', async () => {
      if (turning) return;
      turning = true;
      await os.rotation.set((os.rotation.get() + 90) % 360);
      turning = false;
      show();
    });
    // A tap goes on to the next way of stepping through an app's things.
    root.querySelector('.st-nav').addEventListener('click', () => { navMode.next(); show(); });
    // Closes the browser, leaving the Pi's desktop; the Quad OS icon there starts it again.
    root.querySelector('.st-quit').addEventListener('click', () => { fetch('/kiosk/quit', { method: 'POST' }).catch(() => {}); });
    root.querySelector('.st-off').addEventListener('click', () => os.sleep());
    show();
    return { show };
  },
};
