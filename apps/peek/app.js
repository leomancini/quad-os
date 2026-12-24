// Peek: creatures pop out of nine holes. Tap each one before it ducks back down.
// Thirty seconds a round; they get quicker as you go.
import { CREATURES } from '../lib/creatures.js';

const ROUND = 30;   // seconds
const LINES = ['They barely noticed you.', 'A respectable haul.', 'They are starting to worry.', 'Quick hands.', 'The creatures demand a rematch.', 'Nothing gets past you.'];

export default {
  id: 'peek',
  name: 'Peek',
  // one eye looking over the edge of its hole
  icon: '<rect y="64" width="100" height="36" fill="#f4f4f2"/><ellipse cx="50" cy="66" rx="36" ry="9"/><path d="M24 66V46A26 26 0 0 1 76 46V66A26 6.5 0 0 1 24 66Z" fill="currentColor"/><circle cx="40" cy="42" r="7.5" fill="#fff"/><circle cx="60" cy="42" r="7.5" fill="#fff"/><circle cx="41.5" cy="43" r="3.6"/><circle cx="61.5" cy="43" r="3.6"/>',
  color: '#ffd23f',   // the app's own colour: its icon's, and --spot inside it

  mount(root, os) {
    let best = os.store.get('best', 0);
    let score = 0, left = ROUND, running = false, tick = 0, nextSpawn = 0;
    const holes = Array.from({ length: 9 }, () => ({ who: null, until: 0 }));

    root.innerHTML =
      `<div class="pk">
         <div class="pk-top">
           <div class="pk-stat"><span>Caught</span><b class="pk-score">0</b></div>
           <div class="pk-stat"><span>Time</span><b class="pk-time">${ROUND}</b></div>
           <div class="pk-stat"><span>Best</span><b class="pk-best"></b></div>
         </div>
         <div class="pk-board">
           ${holes.map((_, i) => `<button class="pk-hole" data-i="${i}"><svg viewBox="0 0 100 100"></svg></button>`).join('')}
         </div>
         <div class="pk-over"><b>Peek</b><span>Tap them before they hide.</span><button class="pk-go">Start</button></div>
       </div>`;
    const cells = [...root.querySelectorAll('.pk-hole')];
    const over = root.querySelector('.pk-over');
    const text = (sel, v) => { root.querySelector(sel).textContent = v; };

    function stats() {
      text('.pk-score', score);
      text('.pk-time', Math.ceil(left));
      text('.pk-best', best || '–');
    }

    function show(i, who) {
      holes[i].who = who;
      cells[i].firstChild.innerHTML = who == null ? cells[i].firstChild.innerHTML : CREATURES[who];
      cells[i].classList.toggle('up', who != null);
    }

    function stop(finished) {
      running = false;
      clearInterval(tick);
      holes.forEach((_, i) => show(i, null));
      if (finished) {
        if (score > best) { best = score; os.store.set('best', best); }
        over.querySelector('b').textContent = `${score} caught`;
        over.querySelector('span').textContent = LINES[Math.min(LINES.length - 1, Math.floor(score / 8))];
        over.querySelector('button').textContent = 'Again';
        os.beep();
      }
      over.hidden = false;
      stats();
    }

    function step() {
      const now = performance.now();
      left -= 0.1;
      if (left <= 0) { left = 0; stop(true); return; }
      holes.forEach((h, i) => { if (h.who != null && now > h.until) show(i, null); });
      if (now >= nextSpawn) {
        const free = holes.map((h, i) => (h.who == null ? i : -1)).filter((i) => i >= 0);
        if (free.length) {
          const i = free[Math.floor(Math.random() * free.length)];
          const pace = left / ROUND;   // 1 at the start, 0 at the end
          show(i, Math.floor(Math.random() * CREATURES.length));
          holes[i].until = now + 650 + 700 * pace;
          nextSpawn = now + 280 + 420 * pace;
        }
      }
      stats();
    }

    function start() {
      score = 0;
      left = ROUND;
      running = true;
      nextSpawn = 0;
      over.hidden = true;
      stats();
      clearInterval(tick);
      tick = setInterval(step, 100);
    }

    root.querySelector('.pk-board').addEventListener('pointerdown', (e) => {
      const cell = e.target.closest('.pk-hole');
      if (!cell || !running) return;
      const i = Number(cell.dataset.i);
      if (holes[i].who == null) return;
      score++;
      holes[i].who = null;
      cell.classList.remove('up');
      cell.classList.add('got');
      setTimeout(() => cell.classList.remove('got'), 260);
      stats();
    });
    root.querySelector('.pk-go').addEventListener('click', start);

    stats();
    // Leaving the app in the middle of a round ends it.
    return { hide() { if (running) stop(false); } };
  },
};
