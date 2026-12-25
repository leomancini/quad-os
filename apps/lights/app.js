// Lights Out, from Leo's Puzzles (github.com/leomancini/puzzles, public/js/games/lights.js):
// a square of lights (4 x 4 to begin with; a long press goes on to 5 x 5, then 3 x 3); touching one turns it and its four neighbours over; put them all out.
// The rules, the deal (6 to 10 different lights pressed from all-off on the 4 x 4, and the
// same share of the lights on the others, so it can always be solved) and the timings are the original's. The frame around it is apps/lib/puzzles.js.
import { mountPuzzle, taps, tile } from '../lib/puzzles.js';

function applyToggle(grid, index, GRID) {
  const row = Math.floor(index / GRID);
  const col = index % GRID;
  grid[index] = !grid[index];
  if (row > 0) grid[index - GRID] = !grid[index - GRID];
  if (row < GRID - 1) grid[index + GRID] = !grid[index + GRID];
  if (col > 0) grid[index - 1] = !grid[index - 1];
  if (col < GRID - 1) grid[index + 1] = !grid[index + 1];
}

function generatePuzzle(GRID) {
  const TOTAL = GRID * GRID;
  const MIN_SCRAMBLE_MOVES = Math.round(TOTAL * 0.375), MAX_SCRAMBLE_MOVES = Math.round(TOTAL * 0.625);   // 6 and 10 of 16
  for (;;) {
    const grid = new Array(TOTAL).fill(false);
    const numMoves = MIN_SCRAMBLE_MOVES + Math.floor(Math.random() * (MAX_SCRAMBLE_MOVES - MIN_SCRAMBLE_MOVES + 1));
    const used = new Set();
    while (used.size < numMoves) {
      const cell = Math.floor(Math.random() * TOTAL);
      if (used.has(cell)) continue;
      used.add(cell);
      applyToggle(grid, cell, GRID);
    }
    if (grid.some(Boolean)) return grid;
  }
}

function game(board, api, GRID) {
  const TOTAL = GRID * GRID;
  board.classList.add('lt-board');
  board.style.setProperty('--lt-lit', tile('#d32f2f'));
  board.style.setProperty('--lt-done', tile('#43a047'));
  // A light is a white tile with a red one over it, faded in and out (only opacity moves),
  // and a green one for the flourish at the end.
  board.innerHTML = '<button class="lt-cell"><i class="lt-lit"></i><i class="lt-done"></i></button>'.repeat(TOTAL);
  const cells = [...board.children];
  cells.forEach((cell, i) => { cell.dataset.i = i; });

  let grid = [], moves = 0, firstMoveMade = false, solved = false;

  function draw() {
    cells.forEach((cell, i) => cell.classList.toggle('lit', grid[i]));
  }
  function reset() {
    moves = 0;
    firstMoveMade = false;
    solved = false;
    cells.forEach((cell) => { cell.classList.remove('solved-pop'); cell.style.animationDelay = ''; cell.lastChild.style.animationDelay = ''; });
    draw();
  }

  function toggle(index) {
    if (solved) return;
    if (!firstMoveMade) {
      firstMoveMade = true;
      api.first();
    }
    applyToggle(grid, index, GRID);
    moves++;
    draw();
    if (grid.every((v) => !v)) solved = true;
    api.move(moves);
    if (solved) {
      api.later(() => {
        cells.forEach((cell, i) => {
          cell.classList.add('solved-pop');
          cell.style.animationDelay = cell.lastChild.style.animationDelay = `${i * 25}ms`;
        });
        api.solve(moves);
      }, 200);
    }
  }

  taps(board, '.lt-cell', (cell) => toggle(Number(cell.dataset.i)), { scale: api.scale });

  return {
    fresh() { grid = generatePuzzle(GRID); reset(); },
    load(data) {
      const g = data?.grid;
      if (!Array.isArray(g) || g.length !== TOTAL || !g.some(Boolean)) return false;
      grid = g.map(Boolean);
      reset();
      moves = Math.max(0, data.moves | 0);
      firstMoveMade = !!data.first;
      return true;
    },
    data: () => ({ grid, moves, first: firstMoveMade }),
  };
}

export default {
  id: 'lights',
  name: 'Lights Out',
  color: '#d32f2f',   // the lights
  mount(root, os) {
    return mountPuzzle(root, os, { id: 'lights', name: 'Lights Out', desc: 'Turn off all the lights', game, sizes: [3, 4, 5], start: 1 });
  },
};
