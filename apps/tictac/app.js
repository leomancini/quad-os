// Tic Tac: noughts and crosses against the ghost. You are the cross. The ghost is good
// but not perfect, and it takes turns going first.
import { CREATURES, GHOST } from '../lib/creatures.js';

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const CROSS = '<path d="M24 24 L76 76 M76 24 L24 76" fill="none" style="stroke:var(--spot)" stroke-width="13" stroke-linecap="square"/>';
const winner = (b) => LINES.find(([x, y, z]) => b[x] && b[x] === b[y] && b[x] === b[z]) || null;
const SAY = {
  you: ['Your turn.', 'Go on then.', 'Your move.'],
  ghost: ['Hmm…', 'Let me think…', 'Ooooh…'],
  won: ['You win. The ghost is sulking.', 'You win! Boo.', 'Beaten by the living. Again.'],
  lost: ['The ghost wins. It is very smug.', 'Boo! The ghost wins.', 'Outplayed by a bedsheet.'],
  draw: ['A draw. Nobody is haunted.', 'A draw. Spooky.', 'Nobody wins. Classic.'],
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export default {
  id: 'tictac',
  name: 'Tic Tac',
  icon: '<path d="M50 0V100M0 50H100" stroke="#3a3a3a" stroke-width="4"/><path d="M16 16L36 36M36 16L16 36M64 64L84 84M84 64L64 84" stroke="currentColor" stroke-width="9" stroke-linecap="square"/><circle cx="74" cy="26" r="12" fill="none" stroke="#f4f4f2" stroke-width="8"/><circle cx="26" cy="74" r="12" fill="none" stroke="#f4f4f2" stroke-width="8"/>',
  color: '#6f7dff',   // the app's own colour: its icon's, and --spot inside it

  mount(root, os) {
    const score = { you: 0, ghost: 0, draw: 0, ...os.store.get('score', {}) };
    let board, turn, over, first = 'ghost', thinking = 0;

    root.innerHTML =
      `<div class="tt">
         <div class="tt-top">
           <div class="tt-stat"><span>You</span><b class="tt-you"></b></div>
           <div class="tt-stat"><span>Ghost</span><b class="tt-ghost"></b></div>
           <div class="tt-stat"><span>Draws</span><b class="tt-draw"></b></div>
         </div>
         <div class="tt-board">
           ${Array.from({ length: 9 }, (_, i) => `<button class="tt-cell" data-i="${i}"><svg viewBox="0 0 100 100"></svg></button>`).join('')}
         </div>
         <button class="tt-say"></button>
       </div>`;
    const cells = [...root.querySelectorAll('.tt-cell')];
    const say = root.querySelector('.tt-say');

    function render(line) {
      root.querySelector('.tt-you').textContent = score.you;
      root.querySelector('.tt-ghost').textContent = score.ghost;
      root.querySelector('.tt-draw').textContent = score.draw;
      cells.forEach((cell, i) => {
        const mark = board[i];
        if (cell.dataset.mark !== (mark || '')) {
          cell.dataset.mark = mark || '';
          cell.firstChild.innerHTML = mark === 'you' ? CROSS : mark === 'ghost' ? CREATURES[GHOST] : '';
        }
        cell.classList.toggle('win', !!line && line.includes(i));
        cell.classList.toggle('dim', !!line && !line.includes(i));
      });
    }

    function finish() {
      const line = winner(board);
      if (!line && board.includes(null)) return false;
      over = true;
      const who = line ? board[line[0]] : 'draw';
      score[who]++;
      os.store.set('score', score);
      say.textContent = `${pick(who === 'you' ? SAY.won : who === 'ghost' ? SAY.lost : SAY.draw)} Tap to play again.`;
      say.classList.add('over');
      render(line);
      return true;
    }

    // The ghost: take a win, usually block a loss, otherwise like the centre and corners.
    function ghostMove() {
      const free = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
      const completes = (who) => free.find((i) => { const b = [...board]; b[i] = who; return winner(b); });
      let move = completes('ghost');
      if (move === undefined && Math.random() < 0.85) move = completes('you');
      if (move === undefined && free.includes(4) && Math.random() < 0.7) move = 4;
      if (move === undefined) {
        const corners = free.filter((i) => [0, 2, 6, 8].includes(i));
        move = pick(corners.length && Math.random() < 0.6 ? corners : free);
      }
      board[move] = 'ghost';
      render();
      if (!finish()) { turn = 'you'; say.textContent = pick(SAY.you); }
    }

    function ghostTurn() {
      turn = 'ghost';
      say.textContent = pick(SAY.ghost);
      clearTimeout(thinking);
      thinking = setTimeout(ghostMove, 550);
    }

    function start() {
      clearTimeout(thinking);
      board = Array(9).fill(null);
      over = false;
      first = first === 'you' ? 'ghost' : 'you';
      say.classList.remove('over');
      render();
      if (first === 'ghost') ghostTurn();
      else { turn = 'you'; say.textContent = 'You start.'; }
    }

    root.querySelector('.tt-board').addEventListener('click', (e) => {
      const cell = e.target.closest('.tt-cell');
      if (!cell) return;
      if (over) { start(); return; }
      const i = Number(cell.dataset.i);
      if (turn !== 'you' || board[i]) return;
      board[i] = 'you';
      render();
      if (!finish()) ghostTurn();
    });
    say.addEventListener('click', () => { if (over) start(); });

    start();
    return {};
  },
};
