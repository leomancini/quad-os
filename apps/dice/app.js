// Dice: one to four dice. Tap the dice or Roll to throw them.
const PIPS = {   // which of the nine positions (3x3, row by row) are filled
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
const face = (n) => Array.from({ length: 9 }, (_, i) => `<i${PIPS[n].includes(i) ? ' class="on"' : ''}></i>`).join('');
const roll = () => 1 + Math.floor(Math.random() * 6);

export default {
  id: 'dice',
  name: 'Dice',
  icon: '<rect x="22" y="22" width="56" height="56" fill="#f4f4f2"/><circle cx="35" cy="35" r="5.5" fill="#000"/><circle cx="65" cy="35" r="5.5" fill="#000"/><circle cx="50" cy="50" r="5.5" fill="#000"/><circle cx="35" cy="65" r="5.5" fill="#000"/><circle cx="65" cy="65" r="5.5" fill="#000"/>',

  mount(root, os) {
    const st = { count: 2, values: [3, 4], ...os.store.get('state', {}) };
    let rolling = 0;

    root.innerHTML =
      `<div class="dc">
         <div class="dc-top"><span>Total</span><b></b></div>
         <button class="dc-table"></button>
         <div class="dc-bar">
           ${[1, 2, 3, 4].map((n) => `<button data-n="${n}">${n}</button>`).join('')}
           <button class="dc-roll">Roll</button>
         </div>
       </div>`;
    const table = root.querySelector('.dc-table');
    const total = root.querySelector('.dc-top b');

    function render(tumbling) {
      table.dataset.count = st.count;
      table.innerHTML = st.values.map((v, i) =>
        `<span class="dc-die${tumbling ? ' tumble' : ''}" data-v="${v}" style="--turn:${tumbling ? (i % 2 ? -1 : 1) * (8 + 6 * Math.random()) : 0}deg">${face(v)}</span>`).join('');
      total.textContent = tumbling ? '…' : st.values.reduce((a, b) => a + b, 0);
      root.querySelectorAll('.dc-bar [data-n]').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === st.count));
    }

    function shake() {
      st.values = Array.from({ length: st.count }, roll);
    }

    function go() {
      if (rolling) return;
      let n = 0;
      rolling = setInterval(() => {
        shake();
        if (++n < 7) { render(true); return; }
        clearInterval(rolling);
        rolling = 0;
        os.store.set('state', st);
        render(false);
      }, 70);
      shake();
      render(true);
    }

    table.addEventListener('click', go);
    root.querySelector('.dc-roll').addEventListener('click', go);
    root.querySelectorAll('.dc-bar [data-n]').forEach((b) => b.addEventListener('click', () => {
      if (rolling) return;
      st.count = Number(b.dataset.n);
      go();
    }));

    if (st.values.length !== st.count) shake();
    render(false);
    return {};
  },
};
