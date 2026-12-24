// Status bar: the date on the left, app chips and the clock on the right. The clock is
// hidden while an app is open (bar.css).
import { $ } from './dom.js';

const chips = new Map();
let onChip = () => {};
let today = '';

const clock12 = (min) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')}`;

// The left of the bar always shows the date.
export function setTitle() {
  $('#bar-title').textContent = today;
}

// A chip is a small live status in the bar (e.g. a running timer). null removes it.
// The open app's own chip is not shown; pass its id to renderChips.
export function setChip(id, text) {
  if (text == null) chips.delete(id); else chips.set(id, text);
}

export function renderChips(currentId) {
  const box = $('#bar-chips');
  const wanted = [...chips].filter(([id]) => id !== currentId);
  // Update in place so a ticking chip doesn't rebuild the DOM every frame.
  [...box.children].forEach((el) => {
    if (!wanted.some(([id]) => id === el.dataset.app)) el.remove();
  });
  for (const [id, text] of wanted) {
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

// Starts the clock. tapChip(id) is called when a chip is tapped; dateChanged() when the
// date in the title needs redrawing.
export function startBar({ tapChip, dateChanged }) {
  onChip = tapChip;
  (function tick() {
    const d = new Date();
    const time = clock12(d.getHours() * 60 + d.getMinutes());
    if ($('#bar-clock').textContent !== time) {
      $('#bar-clock').textContent = time;
      today = `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}`;
      dateChanged();
    }
    setTimeout(tick, 1000 - d.getMilliseconds() + 5);
  })();
}
