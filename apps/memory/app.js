// Memory Cards, from Leo's Puzzles (github.com/leomancini/puzzles, public/js/games/memory.js):
// sixteen cards face down, eight pairs; turn two over at a time, a pair stays up and fades
// away, a move is a pair turned. The sets of pictures, the rules and the timings (300 ms
// flip, 700 ms to look at a miss, 400 ms before a pair fades) are the original's. The
// frame around it is apps/lib/puzzles.js.
import { mountPuzzle, taps, GRID } from '../lib/puzzles.js';

const TOTAL = GRID * GRID;
const PAIRS = TOTAL / 2;

const EMOJI_SETS = [
  ['🐶', '🐱', '🐸', '🦊', '🐻', '🐼', '🐨', '🐯'],
  ['🍎', '🍊', '🍋', '🍇', '🍓', '🍒', '🍑', '🥝'],
  ['⚽', '🏀', '🎾', '🏐', '🎱', '🏓', '🥊', '🎯'],
  ['🚀', '✈️', '🚁', '⛵', '🚂', '🏎️', '🚲', '🛸'],
  ['🌸', '🌻', '🌺', '🌷', '🌹', '🍀', '🌵', '🌴'],
  ['🎸', '🎹', '🥁', '🎺', '🎻', '🪗', '🎤', '🎧'],
  ['🦋', '🐝', '🐞', '🐢', '🐙', '🦀', '🐠', '🦜'],
  ['🍕', '🍔', '🌮', '🍣', '🍩', '🧁', '🍦', '🥐'],
];

// The original's cards are emoji, which need an emoji font. A device without one draws
// every emoji as the same empty box, and the game cannot be played; there the cards carry
// eight plain shapes in the game's red instead.
const SHAPES = [
  '<circle cx="24" cy="24" r="17"/>',
  '<rect x="8" y="8" width="32" height="32" rx="5"/>',
  '<path d="M24 6 43 40H5Z"/>',
  '<path d="M24 4 44 24 24 44 4 24Z"/>',
  '<path d="M24 4l5.9 12.6 13.6 1.7-10 9.5 2.6 13.6L24 34.7 11.9 41.4l2.6-13.6-10-9.5 13.6-1.7Z"/>',
  '<path d="M24 42C9 31 5 24 5 17a9.5 9.5 0 0 1 19-3 9.5 9.5 0 0 1 19 3c0 7-4 14-19 25Z"/>',
  '<path d="M17 5h14v12h12v14H31v12H17V31H5V17h12Z"/>',
  '<path fill-rule="evenodd" d="M24 5a19 19 0 1 0 0 38 19 19 0 0 0 0-38Zm0 11a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z"/>',
];
let emojiOk = null;
function hasEmoji() {
  if (emojiOk != null) return emojiOk;
  try {
    const ink = (ch) => {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.font = '18px sans-serif';
      g.textBaseline = 'top';
      g.fillText(ch, 2, 2);
      return g.getImageData(0, 0, 24, 24).data;
    };
    const a = ink('🐶'), b = ink('🍕');
    let any = false, differ = false;
    for (let i = 3; i < a.length; i += 4) {
      if (a[i]) any = true;
      if (a[i] !== b[i] || a[i - 1] !== b[i - 1] || a[i - 2] !== b[i - 2] || a[i - 3] !== b[i - 3]) differ = true;
    }
    emojiOk = any && differ;
  } catch { emojiOk = true; }
  return emojiOk;
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function game(board, api) {
  board.classList.add('mm-board');
  board.innerHTML = '<button class="mm-card"><span class="mm-inner"><span class="mm-front"></span><span class="mm-back"></span></span></button>'.repeat(TOTAL);
  const els = [...board.children];
  els.forEach((el, i) => { el.dataset.i = i; });
  const emoji = hasEmoji();

  let set = 0, cards = [], flipped = [], matched = new Set();
  let moves = 0, firstMoveMade = false, locked = false, solved = false;

  function deal() {
    flipped = [];
    locked = false;
    solved = matched.size === TOTAL;
    els.forEach((el, i) => {
      el.className = 'mm-card' + (matched.has(i) ? ' flipped matched' : '');
      const back = el.querySelector('.mm-back');
      if (emoji) back.textContent = EMOJI_SETS[set][cards[i]];
      else back.innerHTML = `<svg viewBox="0 0 48 48" width="96" height="96" fill="currentColor">${SHAPES[cards[i]]}</svg>`;
    });
  }

  function flipCard(index) {
    if (locked || solved) return;
    if (flipped.includes(index)) return;
    if (matched.has(index)) return;

    if (!firstMoveMade) {
      firstMoveMade = true;
      api.first();
    }

    flipped.push(index);
    els[index].classList.add('flipped');

    if (flipped.length === 2) {
      moves++;
      checkMatch();
      api.move(moves);
    }
  }

  function checkMatch() {
    const [a, b] = flipped;
    if (cards[a] === cards[b]) {
      matched.add(a);
      matched.add(b);
      flipped = [];
      // Wait for the flip to finish, then fade the pair out.
      api.later(() => {
        els[a].classList.add('matched');
        els[b].classList.add('matched');
        if (matched.size === TOTAL) {
          solved = true;
          api.later(() => api.solve(moves), 600);
        }
      }, 400);
    } else {
      locked = true;
      api.later(() => {
        els[a].classList.remove('flipped');
        els[b].classList.remove('flipped');
        flipped = [];
        locked = false;
      }, 700);
    }
  }

  taps(board, '.mm-card', (el) => flipCard(Number(el.dataset.i)), { scale: api.scale });

  return {
    fresh() {
      set = Math.floor(Math.random() * EMOJI_SETS.length);
      cards = shuffle(Array.from({ length: TOTAL }, (_, i) => i >> 1));
      matched = new Set();
      moves = 0;
      firstMoveMade = false;
      deal();
    },
    load(data) {
      const c = data?.cards;
      if (!Array.isArray(c) || c.length !== TOTAL || !EMOJI_SETS[data.set]) return false;
      const count = new Array(PAIRS).fill(0);
      for (const v of c) { if (!(v >= 0 && v < PAIRS && Number.isInteger(v))) return false; count[v]++; }
      if (count.some((n) => n !== 2)) return false;
      const m = new Set((Array.isArray(data.matched) ? data.matched : []).filter((i) => Number.isInteger(i) && i >= 0 && i < TOTAL));
      if (m.size >= TOTAL) return false;   // it was won: deal again
      set = data.set;
      cards = c.slice();
      matched = m;
      moves = Math.max(0, data.moves | 0);
      firstMoveMade = !!data.first;
      deal();
      return true;
    },
    // A card turned up on its own is not kept: it is face down again when the game is picked up.
    data: () => ({ set, cards, matched: [...matched], moves, first: firstMoveMade }),
  };
}

export default {
  id: 'memory',
  name: 'Memory Cards',
  color: '#d32f2f',   // the game's red (the shapes on the cards where there is no emoji font)
  mount(root, os) {
    return mountPuzzle(root, os, { id: 'memory', name: 'Memory Cards', desc: 'Find matching pairs', game });
  },
};
