// The clock tile on the home screen: the time, the date, and app chips. There is no status
// bar: the whole square belongs to the home screen or to the app that is open.
import { $ } from './dom.js';

const chips = new Map();
let onChip = () => {};

const clock12 = (min) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')}`;

// A chip is a small live status on the clock tile (e.g. a running timer). null removes it.
export function setChip(id, text) {
  if (text == null) chips.delete(id); else chips.set(id, text);
}

export function renderChips() {
  const box = $('#clock-chips');
  if (!box) return;
  // Update in place so a ticking chip doesn't rebuild the DOM every frame.
  [...box.children].forEach((el) => { if (!chips.has(el.dataset.app)) el.remove(); });
  for (const [id, text] of chips) {
    let el = $(`.chip[data-app="${id}"]`, box);
    if (!el) {
      el = document.createElement('button');
      el.className = 'chip';
      el.dataset.app = id;
      el.innerHTML = '<i></i><span></span>';
      el.addEventListener('click', () => onChip(id));
      box.append(el);
    }
    const span = el.lastChild;
    if (span.textContent !== text) span.textContent = text;
  }
}

// Starts the clock. tapChip(id) is called when a chip is tapped.
export function startClock({ tapChip }) {
  onChip = tapChip;
  (function tick() {
    const d = new Date();
    const time = clock12(d.getHours() * 60 + d.getMinutes());
    const face = $('#clock-time');
    if (face && face.textContent !== time) {
      face.textContent = time;
      $('#clock-date').textContent = `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}`;
    }
    setTimeout(tick, 1000 - d.getMilliseconds() + 5);
  })();
}
