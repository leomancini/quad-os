// Pairs: a memory game. Sixteen cards hide eight creatures, two of each. Turn over two
// at a time; a matching pair stays up. Fewest moves wins.

import { CREATURES } from '../lib/creatures.js';

const CHEERS = [
  'They are all very pleased to see each other.',
  'Everyone has found their twin.',
  'Eight happy reunions.',
  'The ghost says thank you.',
  'Nobody is lonely any more.',
];

function shuffled() {
  const deck = [...CREATURES.keys(), ...CREATURES.keys()];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
const fresh = () => ({ deck: shuffled(), found: [], up: [], moves: 0 });

export default {
  id: 'pairs',
  name: 'Pairs',
  // two of the same creature, side by side
  icon: '<rect x="12" y="12" width="36" height="36" fill="currentColor"/><rect x="52" y="12" width="36" height="36" fill="#3a3a3a"/><rect x="12" y="52" width="36" height="36" fill="#3a3a3a"/><rect x="52" y="52" width="36" height="36" fill="currentColor"/><circle cx="30" cy="30" r="9"/><circle cx="70" cy="70" r="9"/>',
  color: '#b07cff',   // the app's own colour: its icon's, and --spot inside it

  mount(root, os) {
    let st = os.store.get('game', null);
    if (!st || st.deck?.length !== 16) st = fresh();
    st.up = [];   // a half-finished turn is not kept between visits
    let best = os.store.get('best', null);
    let busy = false;   // true while a wrong pair is on show

    root.innerHTML =
      `<div class="pr">
         <div class="pr-top">
           <div class="pr-stat"><span>Moves</span><b class="pr-moves"></b></div>
           <div class="pr-stat"><span>Best</span><b class="pr-best"></b></div>
           <button class="pr-new">New game</button>
         </div>
         <div class="pr-board">
           ${st.deck.map((_, i) => `<button class="pr-card" data-i="${i}"><svg viewBox="0 0 100 100"></svg></button>`).join('')}
         </div>
         <div class="pr-won" hidden><b></b><span></span><button class="pr-again">Play again</button></div>
       </div>`;
    const cards = [...root.querySelectorAll('.pr-card')];
    const won = root.querySelector('.pr-won');

    const save = () => os.store.set('game', st);

    function render() {
      root.querySelector('.pr-moves').textContent = st.moves;
      root.querySelector('.pr-best').textContent = best ?? '–';
      cards.forEach((card, i) => {
        const found = st.found.includes(st.deck[i]);
        const up = found || st.up.includes(i);
        card.classList.toggle('up', up);
        card.classList.toggle('found', found);
        if (up && !card.firstChild.childElementCount) card.firstChild.innerHTML = CREATURES[st.deck[i]];
      });
      const done = st.found.length === CREATURES.length;
      if (done && won.hidden) {
        won.querySelector('b').textContent = `${st.moves} moves`;
        won.querySelector('span').textContent =
          (best === st.moves ? 'A new best. ' : '') + CHEERS[st.moves % CHEERS.length];
      }
      won.hidden = !done;
    }

    function restart() {
      st = fresh();
      busy = false;
      cards.forEach((card) => { card.className = 'pr-card'; card.firstChild.innerHTML = ''; });
      save();
      render();
    }

    function turn(i) {
      if (busy || st.up.includes(i) || st.found.includes(st.deck[i])) return;
      st.up.push(i);
      if (st.up.length === 2) {
        st.moves++;
        const [a, b] = st.up;
        if (st.deck[a] === st.deck[b]) {
          st.found.push(st.deck[a]);
          st.up = [];
          cards[a].classList.add('hop');
          cards[b].classList.add('hop');
          if (st.found.length === CREATURES.length) {
            if (best == null || st.moves < best) { best = st.moves; os.store.set('best', best); }
            os.beep();
          }
        } else {
          busy = true;
          setTimeout(() => { st.up = []; busy = false; render(); }, 800);
        }
      }
      save();
      render();
    }

    root.querySelector('.pr-board').addEventListener('click', (e) => {
      const card = e.target.closest('.pr-card');
      if (card) turn(Number(card.dataset.i));
    });
    root.querySelector('.pr-new').addEventListener('click', restart);
    root.querySelector('.pr-again').addEventListener('click', restart);

    render();
    return {};
  },
};
