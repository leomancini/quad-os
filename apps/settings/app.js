// Settings: square the picture up with the enclosure, turn it a quarter at a time, choose how
// apps are stepped through (swiping, tapping a side, or both: lib/nav.js), have Cameras draw
// its scan lines or not, start every app afresh (Reset: the same as after a restart of the
// Pi), quit to the Pi's desktop, and turn the screen off.
import { navMode } from '../lib/nav.js';
import { store, forget } from '../../os/store.js';

const cameras = store('cameras');   // the Cameras app's own keys: it reads `lines` when it opens

const NAV = { both: 'Swipe + tap', swipe: 'Swipe', tap: 'Tap' };

// The buttons' pictures: plain strokes, in the colour of the button's type.
const icon = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICONS = {
  reset: icon('<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>'),        // round again
  quit: icon('<path d="M10 4H5v16h5"/><path d="M14 8l4 4-4 4"/><path d="M18 12H9"/>'),   // out of the door
  off: icon('<path d="M12 3v8"/><path d="M6.34 6.34a8 8 0 1 0 11.32 0"/>'),            // power
  minus: icon('<path d="M6 12h12"/>'),
  plus: icon('<path d="M6 12h12"/><path d="M12 6v12"/>'),
};

export default {
  id: 'settings',
  name: 'Settings',
  color: '#f4f4f2',   // the app's own colour: --spot inside it

  mount(root, os) {
    root.innerHTML =
      `<div class="st">
         <div class="st-row st-tilting">
           <div class="st-label"><b>Screen tilt</b></div>
           <div class="st-step"><button data-d="-1" aria-label="Less">${ICONS.minus}</button><output class="st-tilt"></output><button data-d="1" aria-label="More">${ICONS.plus}</button></div>
         </div>
         <button class="st-row st-turn">
           <div class="st-label"><b>Rotation</b></div>
           <output class="st-rot"></output>
         </button>
         <button class="st-row st-nav">
           <div class="st-label"><b>Navigation</b></div>
           <output class="st-mode"></output>
         </button>
         <button class="st-row st-lines">
           <div class="st-label"><b>Camera scan lines</b></div>
           <output class="st-mode st-scan"></output>
         </button>
         <div class="st-acts">
           <button class="st-btn st-reset">${ICONS.reset}<span>Reset</span></button>
           <button class="st-btn st-off">${ICONS.off}<span>Turn off screen</span></button>
           <button class="st-btn st-quit">${ICONS.quit}<span>Quit Quad OS</span></button>
         </div>
       </div>`;
    const tilt = root.querySelector('.st-tilt'), rot = root.querySelector('.st-rot'), mode = root.querySelector('.st-nav .st-mode'), scan = root.querySelector('.st-scan');
    const show = () => {
      tilt.textContent = `${os.tilt.get().toFixed(1)}°`;
      rot.textContent = `${os.rotation.get()}°`;
      mode.textContent = NAV[navMode.get()];
      scan.textContent = cameras.get('lines', true) === false ? 'Off' : 'On';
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
    root.querySelector('.st-lines').addEventListener('click', () => { cameras.set('lines', cameras.get('lines', true) === false); show(); });
    // Closes the browser, leaving the Pi's desktop; the Quad OS icon there starts it again.
    root.querySelector('.st-quit').addEventListener('click', () => { fetch('/kiosk/quit', { method: 'POST' }).catch(() => {}); });
    root.querySelector('.st-off').addEventListener('click', () => os.sleep());
    // Reset: every app forgets what it kept and the OS loads again, as after a restart of the
    // Pi. It asks once (a second tap within a few seconds), since there is no way back.
    const reset = root.querySelector('.st-reset');
    let sure = 0;
    const resetLabel = reset.querySelector('span');
    const unsure = () => { clearTimeout(sure); sure = 0; resetLabel.textContent = 'Reset'; reset.classList.remove('sure'); };
    reset.addEventListener('click', () => {
      if (!sure) {
        resetLabel.textContent = 'Tap again';
        reset.classList.add('sure');
        sure = setTimeout(unsure, 4000);
        return;
      }
      forget();
      location.hash = '';   // not straight back into an app a link opened
      location.reload();
    });
    show();
    return { show, hide: unsure };
  },
};
