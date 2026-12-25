// Sliding Numbers, from Leo's Puzzles (github.com/leomancini/puzzles,
// public/js/games/numpuz.js): the fifteen puzzle (and, by a long press, the
// twenty-four and the eight). Touch a tile beside the gap to slide it
// in, or swipe anywhere on the board in the direction a tile should go. A number turns
// green when its tile is home. The rules and the timings are the original's, and so is the
// shuffle (any order that can be solved) but for its test of which orders those are; see
// isSolvable. Tiles move by transform rather than by top and left. The frame
// around it is apps/lib/puzzles.js.
import { mountPuzzle, tile, GAP, cellOf } from '../lib/puzzles.js';

const MIN_SWIPE = 20;   // px: less than this is a tap

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}
function isSolved(board) {
  const COUNT = board.length;
  for (let i = 0; i < COUNT - 1; i++) if (board[i] !== i + 1) return false;
  return board[COUNT - 1] === 0;
}
function isSolvable(board, GRID) {
  let inversions = 0;
  const values = board.filter((v) => v !== 0);
  for (let i = 0; i < values.length; i++) {
    for (let j = i + 1; j < values.length; j++) if (values[i] > values[j]) inversions++;
  }
  const emptyRowFromBottom = GRID - Math.floor(board.indexOf(0) / GRID);
  // On a board four wide, sliding a tile sideways changes neither number, and sliding one
  // up or down changes each by an odd amount, so their sum stays odd or stays even for the
  // whole game. In order it is 0 + 1: odd. (The original tests for even here, which deals
  // only the boards that can never be finished; this is the one rule changed.)
  // On a board an odd number wide a slide up or down passes an even number of tiles, so the
  // inversions alone stay even.
  if (GRID % 2) return inversions % 2 === 0;
  return (inversions + emptyRowFromBottom) % 2 === 1;
}
function generateSolvableBoard(GRID) {
  let board;
  do { board = shuffle([...Array(GRID * GRID).keys()]); } while (!isSolvable(board, GRID) || isSolved(board));
  return board;
}

function game(el, api, GRID) {
  const COUNT = GRID * GRID, CELL = cellOf(GRID);
  el.classList.add('np-board');
  el.style.setProperty('--np-raised', tile('#3c3c40'));
  let html = '';
  for (let v = 1; v < COUNT; v++) html += `<div class="np-tile" data-v="${v}"><div class="np-face"><i></i><b>${v}</b><b class="np-ok">${v}</b></div></div>`;
  el.innerHTML = html;
  const tiles = {};
  for (const t of el.children) tiles[t.dataset.v] = t;

  let board = [], moves = 0, firstMoveMade = false, solved = false;

  function place(glide) {
    board.forEach((value, index) => {
      if (value === 0) return;
      const t = tiles[value];
      const row = Math.floor(index / GRID), col = index % GRID;
      t.style.transition = glide ? '' : 'none';
      t.style.transform = `translate(${GAP + col * (CELL + GAP)}px, ${GAP + row * (CELL + GAP)}px)`;
      t.classList.toggle('correct', value === index + 1);
    });
  }
  function reset() {
    moves = 0;
    firstMoveMade = false;
    solved = false;
    for (const t of Object.values(tiles)) { t.classList.remove('solved-pop'); t.firstChild.style.animationDelay = t.firstChild.firstChild.style.animationDelay = ''; }
    place(false);
  }

  function canMove(tileIndex) {
    const emptyIndex = board.indexOf(0);
    const rowDiff = Math.abs(Math.floor(tileIndex / GRID) - Math.floor(emptyIndex / GRID));
    const colDiff = Math.abs(tileIndex % GRID - emptyIndex % GRID);
    return (rowDiff === 1 && colDiff === 0) || (rowDiff === 0 && colDiff === 1);
  }

  function moveTile(value) {
    if (solved) return;
    const tileIndex = board.indexOf(value);
    if (tileIndex === -1) return;
    if (!canMove(tileIndex)) return;

    const emptyIndex = board.indexOf(0);
    [board[tileIndex], board[emptyIndex]] = [board[emptyIndex], board[tileIndex]];
    moves++;
    if (isSolved(board)) solved = true;

    if (!firstMoveMade) {
      firstMoveMade = true;
      api.first();
    }
    api.move(moves);
    place(true);

    if (solved) {
      api.later(() => {
        Object.values(tiles).forEach((t, i) => {
          t.classList.add('solved-pop');
          t.firstChild.style.animationDelay = t.firstChild.firstChild.style.animationDelay = `${i * 30}ms`;
        });
        api.solve(moves);
      }, 180);
    }
  }

  // A swipe moves the tile that would slide into the gap going that way.
  function moveByDirection(dx, dy) {
    if (solved) return;
    const emptyIndex = board.indexOf(0);
    const sourceRow = Math.floor(emptyIndex / GRID) - dy;
    const sourceCol = emptyIndex % GRID - dx;
    if (sourceRow < 0 || sourceRow >= GRID || sourceCol < 0 || sourceCol >= GRID) return;
    const value = board[sourceRow * GRID + sourceCol];
    if (value !== 0) moveTile(value);
  }

  let touch = null;
  el.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || touch) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, value: Number(e.target.closest?.('.np-tile')?.dataset.v) || 0 };
  });
  el.addEventListener('pointerup', (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    const was = touch;
    touch = null;
    const diffX = (e.clientX - was.x) / api.scale(), diffY = (e.clientY - was.y) / api.scale();
    const absX = Math.abs(diffX), absY = Math.abs(diffY);
    if (absX < MIN_SWIPE && absY < MIN_SWIPE) {
      if (was.value) moveTile(was.value);
    } else if (absX > absY) {
      moveByDirection(diffX > 0 ? 1 : -1, 0);
    } else {
      moveByDirection(0, diffY > 0 ? 1 : -1);
    }
  });
  el.addEventListener('pointercancel', (e) => { if (touch && e.pointerId === touch.id) touch = null; });

  return {
    fresh() { board = generateSolvableBoard(GRID); reset(); },
    load(data) {
      const b = data?.board;
      if (!Array.isArray(b) || b.length !== COUNT) return false;
      if ([...b].sort((x, y) => x - y).some((v, i) => v !== i)) return false;
      if (!isSolvable(b, GRID) || isSolved(b)) return false;
      board = b.slice();
      reset();
      moves = Math.max(0, data.moves | 0);
      firstMoveMade = !!data.first;
      return true;
    },
    data: () => ({ board, moves, first: firstMoveMade }),
  };
}

export default {
  id: 'numpuz',
  name: 'Sliding Numbers',
  color: '#2e7d32',   // the green of a number that is home
  mount(root, os) {
    return mountPuzzle(root, os, { id: 'numpuz', name: 'Sliding Numbers', desc: 'Classic sliding puzzle', game, sizes: [3, 4, 5], start: 1 });
  },
};
