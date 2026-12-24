// Slide: eight numbered tiles and one gap. Tap a tile next to the gap to slide it over.
// Put them in order, 1 to 8, with the gap last.
const SOLVED = [1, 2, 3, 4, 5, 6, 7, 8, 0];
const neighbours = (i) => [i - 3, i + 3, i % 3 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1].filter((n) => n >= 0 && n < 9);
const solved = (t) => t.every((v, i) => v === SOLVED[i]);

// Shuffle by making real moves from the solved board, so it can always be solved.
function shuffled() {
  const t = [...SOLVED];
  let gap = 8, last = -1;
  for (let n = 0; n < 80; n++) {
    const options = neighbours(gap).filter((i) => i !== last);
    const from = options[Math.floor(Math.random() * options.length)];
    [t[gap], t[from]] = [t[from], t[gap]];
    last = gap;
    gap = from;
  }
  return solved(t) ? shuffled() : t;
}

export default {
  id: 'slide',
  name: 'Slide',
  icon: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [0, 2], [1, 2]].map(([x, y]) =>
    `<rect x="${12 + 27 * x}" y="${12 + 27 * y}" width="22" height="22" fill="#f4f4f2"/>`).join('') + '<rect x="66" y="52" width="22" height="22" fill="currentColor"/>',
  color: '#1fb89a',   // the app's own colour: its icon's, and --spot inside it

  mount(root, os) {
    let st = os.store.get('game', null);
    if (!st || st.tiles?.length !== 9) st = { tiles: shuffled(), moves: 0 };
    let best = os.store.get('best', null);

    root.innerHTML =
      `<div class="sl">
         <div class="sl-top">
           <div class="sl-stat"><span>Moves</span><b class="sl-moves"></b></div>
           <div class="sl-stat"><span>Best</span><b class="sl-best"></b></div>
           <button class="sl-new">Shuffle</button>
         </div>
         <div class="sl-board">
           ${SOLVED.slice(0, 8).map((n) => `<button class="sl-tile" data-n="${n}">${n}</button>`).join('')}
         </div>
       </div>`;
    const tiles = [...root.querySelectorAll('.sl-tile')];

    function render() {
      root.querySelector('.sl-moves').textContent = st.moves;
      root.querySelector('.sl-best').textContent = best ?? '–';
      const done = solved(st.tiles);
      for (const tile of tiles) {
        const at = st.tiles.indexOf(Number(tile.dataset.n));
        tile.style.transform = `translate(${(at % 3) * 100}%, ${Math.floor(at / 3) * 100}%)`;
        tile.classList.toggle('home', SOLVED[at] === Number(tile.dataset.n));
      }
      root.firstChild.classList.toggle('done', done);
    }

    root.querySelector('.sl-board').addEventListener('pointerdown', (e) => {
      const tile = e.target.closest('.sl-tile');
      if (!tile || solved(st.tiles)) return;
      const at = st.tiles.indexOf(Number(tile.dataset.n));
      const gap = st.tiles.indexOf(0);
      if (!neighbours(gap).includes(at)) return;
      [st.tiles[gap], st.tiles[at]] = [st.tiles[at], st.tiles[gap]];
      st.moves++;
      if (solved(st.tiles)) {
        if (best == null || st.moves < best) { best = st.moves; os.store.set('best', best); }
        os.beep();
      }
      os.store.set('game', st);
      render();
    });
    root.querySelector('.sl-new').addEventListener('click', () => {
      st = { tiles: shuffled(), moves: 0 };
      os.store.set('game', st);
      render();
    });

    render();
    return {};
  },
};
