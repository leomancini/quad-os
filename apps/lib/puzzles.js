// The frame shared by the three games from Leo's Puzzles (github.com/leomancini/puzzles,
// puzzles.noshado.ws): Lights Out, Memory Cards and Sliding Numbers. Each is its own app;
// this is what they have in common, re-laid for the square:
//
//   the board is the whole screen: a square of plain rounded tiles (4 x 4 of 165 px to begin with)
//   a long press anywhere goes on to the next size of board, harder each time and round
//   again to the first, and deals a new game on it
//   "Solved!" over everything when a game is won, with the time, the moves and the best,
//   and "play again", which is how a new game starts
//
// The clock starts on the first move, as in the original, and only runs while the app is
// open. The game in progress and the best score are kept in os.store. The original ranks
// scores on a server (fewest moves, then least time); here the same order picks the best
// kept on the device.
const sheet = document.createElement('link');
sheet.rel = 'stylesheet';
sheet.href = new URL('./puzzles.css', import.meta.url).href;
document.head.append(sheet);

export const BOARD = 720;
export const GAP = 12;
// The side of a tile on a board n tiles wide: 165 px at 4.
export const cellOf = (n) => (BOARD - GAP * (n + 1)) / n;
const HOLD_MS = 600;   // a press this long, without moving, is a long press
// A tile of the given colour, as a CSS background value (its shape is puzzles.css's).
export const tile = (fill) => fill;

export function clock(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Taps on the things matching `selector` inside `el`: pressed in while the finger is down
// (.pz-press), and fn(thing) if it lifts on the same one without having gone far.
export function taps(el, selector, fn, os, slop = 40) {
  let down = null;
  const lift = () => { down?.on.classList.remove('pz-press'); down = null; };
  el.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return;
    lift();
    const on = e.target.closest?.(selector);
    if (!on || !el.contains(on)) return;
    down = { on, id: e.pointerId, x: e.clientX, y: e.clientY };
    on.classList.add('pz-press');
  });
  el.addEventListener('pointerup', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const { on, x, y } = down;
    lift();
    if (Math.hypot(e.clientX - x, e.clientY - y) / os.scale() > slop) return;
    if (document.elementFromPoint(e.clientX, e.clientY)?.closest?.(selector) === on) fn(on);
  });
  el.addEventListener('pointercancel', lift);
}

// name, desc: as the original's menu names and describes the game.
// sizes: the board widths the game can be played at, easiest first; start: which it begins on.
// game(board, api, n) builds the game n tiles wide in `board` and returns
//   { fresh(), load(data) -> true if it took it, data() -> what load() wants back }.
// api: first() on the first move (starts the clock), move(n) with the count after each
// move, solve(n) when it is won, later(fn, ms) for the game's own short delays (they are
// brought forward when the app is closed, and dropped when a new game starts), scale().
export function mountPuzzle(root, os, { id, name, desc, game, sizes = [4], start = 0 }) {
  root.innerHTML =
    `<div class="pz pz-${id}">
       <div class="pz-board"></div>
       <div class="pz-win">
         <h2>Solved</h2>
         <p class="pz-win-stats"></p>
       </div>
       <div class="pz-size"></div>
     </div>`;
  const $ = (q) => root.querySelector(q);
  const frame = $('.pz');
  frame.style.setProperty('--pz-tile', tile('#242426'));
  const win = $('.pz-win'), sizeNote = $('.pz-size');

  let level = os.store.get('level', start) | 0;
  if (!(level >= 0 && level < sizes.length)) level = start;

  let open = false;
  let moves = 0;
  let started = false, solved = false;
  const bestKey = () => `best${sizes[level]}`;   // a best for each size of board
  const bestOf = () => {
    const b = os.store.get(bestKey(), null);
    return b && b.moves > 0 && b.ms >= 0 ? b : null;
  };

  // ---- the clock ----
  let elapsed = 0, since = 0, ticking = 0;
  const now = () => (ticking ? elapsed + Date.now() - since : elapsed);
  // While it runs, the time is also put by every few seconds, so that a game picked up
  // after the power went has lost no more than that.
  let keptAt = 0;
  function tick() {
    if (now() - keptAt >= 5000) keep();
  }
  function run() {
    if (ticking || !open || !started || solved) return;
    since = Date.now();
    ticking = setInterval(tick, 1000);
  }
  function pause() {
    if (!ticking) return;
    elapsed = now();
    clearInterval(ticking);
    ticking = 0;
  }

  // ---- the game's own delays ----
  const waiting = new Set();
  function later(fn, ms) {
    const w = { fn, timer: setTimeout(() => { waiting.delete(w); fn(); }, ms) };
    waiting.add(w);
  }
  function settle(call) {
    while (waiting.size) {
      const [w] = waiting;
      waiting.delete(w);
      clearTimeout(w.timer);
      if (call) w.fn();
    }
  }

  function keep() {
    keptAt = now();
    os.store.set('game', solved ? null : { level, moves, ms: Math.round(keptAt), started, data: play.data() });
  }

  const api = {
    later,
    scale: () => os.scale(),
    first() { started = true; run(); keep(); },
    move(n) { moves = n; keep(); },
    solve(n) {
      pause();
      solved = true;
      moves = n;
      const ms = Math.round(elapsed);
      const was = bestOf();
      const better = !was || n < was.moves || (n === was.moves && ms < was.ms);
      if (better) os.store.set(bestKey(), { moves: n, ms });
      keep();
      // Just the word and one line; a tap anywhere deals the next game.
      $('.pz-win-stats').textContent = `${n} ${n === 1 ? 'move' : 'moves'} \u00b7 ${clock(ms)}`;
      win.classList.add('on');
    },
  };
  // The game is built anew, in a new board, for each size (the old board's listeners go with it).
  let play = null;
  function build() {
    const n = sizes[level];
    const board = document.createElement('div');
    board.className = 'pz-board';
    $('.pz-board').replaceWith(board);
    frame.style.setProperty('--pz-n', n);
    frame.style.setProperty('--pz-cell', `${cellOf(n)}px`);
    play = game(board, api, n);
  }
  build();

  function fresh() {
    settle(false);
    pause();
    elapsed = 0;
    moves = 0;
    started = solved = false;
    win.classList.remove('on');
    play.fresh();
    keep();
  }

  // Pick up the game that was being played, or deal a new one.
  const kept = os.store.get('game', null);
  let took = false;
  try { took = !!kept && (kept.level ?? start) === level && play.load(kept.data) === true; } catch { took = false; }
  if (took) {
    moves = Math.max(0, kept.moves | 0);
    elapsed = keptAt = Math.max(0, Number(kept.ms) || 0);
    started = !!kept.started;
  } else {
    play.fresh();
  }

  taps(win, '.pz-win', fresh, os);

  // ---- a long press anywhere: the next size of board, and a new game on it ----
  let hold = null, noteTimer = 0;
  const letGo = () => { if (hold) clearTimeout(hold.timer); hold = null; };
  function nextSize() {
    level = (level + 1) % sizes.length;
    os.store.set('level', level);
    settle(false);
    pause();
    elapsed = 0;
    moves = 0;
    started = solved = false;
    win.classList.remove('on');
    build();
    play.fresh();
    keep();
    sizeNote.textContent = `${sizes[level]} \u00d7 ${sizes[level]}`;
    sizeNote.classList.add('on');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => sizeNote.classList.remove('on'), 1100);
  }
  if (sizes.length > 1) {
    frame.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return;
      letGo();
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: setTimeout(() => { hold = null; nextSize(); }, HOLD_MS) };
    });
    frame.addEventListener('pointermove', (e) => {
      if (hold && e.pointerId === hold.id && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) / os.scale() > 14) letGo();
    });
    frame.addEventListener('pointerup', letGo);
    frame.addEventListener('pointercancel', letGo);
  }

  return {
    show() { open = true; run(); },
    hide() {
      open = false;
      letGo();
      clearTimeout(noteTimer);
      sizeNote.classList.remove('on');
      settle(true);
      pause();
      keep();
    },
  };
}
