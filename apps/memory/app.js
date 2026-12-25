// Memory Cards, from Leo's Puzzles (github.com/leomancini/puzzles, public/js/games/memory.js):
// cards face down in pairs (sixteen to begin with; a long press goes on to thirty-six, then
// sixty-four); turn two over at a time, a pair stays up and fades
// away, a move is a pair turned. The sets of pictures, the rules and the timings (300 ms
// flip, 700 ms to look at a miss, 400 ms before a pair fades) are the original's. The
// frame around it is apps/lib/puzzles.js.
import { mountPuzzle, taps } from '../lib/puzzles.js';
import { emojiEl } from '../lib/emoji.js?2';   // ?2: past copies of the old file that browsers kept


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

// A bigger board needs more pictures than one set has: it goes on into the sets after it.
const ALL = EMOJI_SETS.flat();
const pictureOf = (set, card) => ALL[(set * 8 + card) % ALL.length];

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function game(board, api, GRID) {
  const TOTAL = GRID * GRID, PAIRS = TOTAL / 2;
  board.classList.add('mm-board');
  board.innerHTML = '<button class="mm-card"><span class="mm-inner"><span class="mm-front"></span><span class="mm-back"></span></span></button>'.repeat(TOTAL);
  const els = [...board.children];
  els.forEach((el, i) => { el.dataset.i = i; });

  let set = 0, cards = [], flipped = [], matched = new Set();
  let moves = 0, firstMoveMade = false, locked = false, solved = false;

  function deal() {
    flipped = [];
    locked = false;
    solved = matched.size === TOTAL;
    els.forEach((el, i) => {
      el.className = 'mm-card' + (matched.has(i) ? ' flipped matched' : '');
      const back = el.querySelector('.mm-back');
      // The emoji is a picture (apps/lib/emoji.js): the panel's computer has no emoji font.
      // Elsewhere it is the emoji itself.
      const emoji = pictureOf(set, cards[i]);
      if (back.dataset.emoji !== emoji) {
        back.dataset.emoji = emoji;
        back.replaceChildren(emojiEl(emoji));
      }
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
  color: '#d32f2f',   // the game's red
  mount(root, os) {
    return mountPuzzle(root, os, { id: 'memory', name: 'Memory Cards', desc: 'Find matching pairs', game, sizes: [4, 6, 8] });
  },
};
