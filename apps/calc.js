// Calc: a four-function calculator with big keys.
(() => {
  const KEYS = [
    ['C', 'clear'], ['±', 'sign'], ['%', 'pct'], ['÷', '/'],
    ['7'], ['8'], ['9'], ['×', '*'],
    ['4'], ['5'], ['6'], ['−', '-'],
    ['1'], ['2'], ['3'], ['+', '+'],
    ['0'], ['.'], ['⌫', 'back'], ['=', '='],
  ];
  const SYM = { '/': '÷', '*': '×', '-': '−', '+': '+' };
  // cur: the number on screen (as typed). fresh: the next digit replaces it.
  // entered: the user has given a second operand since choosing op.
  const DEFAULT = { cur: '0', acc: null, op: null, fresh: true, entered: false, expr: '' };

  const fmt = (n) => {
    if (!Number.isFinite(n)) return 'Error';
    let s = String(parseFloat(n.toPrecision(12)));
    if (s.includes('e') || s.replace(/[-.]/g, '').length > 12) s = n.toExponential(6).replace(/\.?0+e/, 'e');
    return s;
  };
  const pretty = (s) => {
    if (s === 'Error' || s.includes('e')) return s;
    const [int, frac] = s.split('.');
    return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac !== undefined ? `.${frac}` : '');
  };
  const calc = (a, b, op) =>
    op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b === 0 ? NaN : a / b;

  function press(st, k) {
    if (st.cur === 'Error') Object.assign(st, DEFAULT);
    if (/^\d$/.test(k) || k === '.') {
      if (st.fresh) {
        st.cur = k === '.' ? '0.' : k;
        st.fresh = false;
        if (!st.op) st.expr = '';
      } else if (k === '.') {
        if (!st.cur.includes('.')) st.cur += '.';
      } else if (st.cur.replace(/[-.]/g, '').length < 12) {
        st.cur = st.cur === '0' ? k : st.cur === '-0' ? `-${k}` : st.cur + k;
      }
      st.entered = true;
    } else if (k === 'clear') {
      Object.assign(st, DEFAULT);
    } else if (k === 'sign') {
      if (parseFloat(st.cur) !== 0) st.cur = st.cur.startsWith('-') ? st.cur.slice(1) : `-${st.cur}`;
      st.entered = true;
    } else if (k === 'pct') {
      st.cur = fmt(parseFloat(st.cur) / 100);
      st.fresh = true;
      st.entered = true;
    } else if (k === 'back') {
      if (!st.fresh) {
        st.cur = st.cur.slice(0, -1);
        if (st.cur === '' || st.cur === '-') st.cur = '0';
      }
    } else if (k === '=') {
      if (!st.op) { st.fresh = true; return; }
      const v = parseFloat(st.cur);
      const expr = `${pretty(fmt(st.acc))} ${SYM[st.op]} ${pretty(fmt(v))} =`;
      Object.assign(st, DEFAULT, { cur: fmt(calc(st.acc, v, st.op)), expr });
    } else {
      const v = parseFloat(st.cur);
      const acc = st.op && st.entered ? calc(st.acc, v, st.op) : v;
      if (!Number.isFinite(acc)) { Object.assign(st, DEFAULT, { cur: 'Error' }); return; }
      Object.assign(st, { acc, op: k, cur: fmt(acc), expr: `${pretty(fmt(acc))} ${SYM[k]}`, fresh: true, entered: false });
    }
  }

  function drawTile(face, cur) {
    const text = pretty(cur);
    face.innerHTML = '<b class="ca-tile"></b>';
    face.firstChild.textContent = text;
    face.firstChild.style.fontSize = `${Math.min(92, Math.floor(430 / text.length))}px`;
  }

  Quad.register({
    id: 'calc',
    name: 'Calc',

    tile(face, os) { drawTile(face, os.store.get('state', DEFAULT).cur); },

    mount(root, os) {
      const st = { ...DEFAULT, ...os.store.get('state', {}) };
      root.innerHTML =
        `<div class="ca">
           <div class="ca-screen"><span></span><b></b></div>
           <div class="ca-keys">
             ${KEYS.map(([label, k = label]) =>
               `<button data-k="${k}" class="${SYM[k] ? 'op' : k === '=' ? 'eq' : /^[\d.]$/.test(k) ? '' : 'fn'}">${label}</button>`).join('')}
           </div>
         </div>`;
      const out = root.querySelector('.ca-screen b');

      function render() {
        const text = pretty(st.cur);
        out.textContent = text;
        out.style.fontSize = `${text.length <= 9 ? 128 : Math.max(60, Math.floor((128 * 9) / text.length))}px`;
        root.querySelector('.ca-screen span').textContent = st.expr;
        root.querySelectorAll('.op').forEach((b) =>
          b.classList.toggle('on', st.op === b.dataset.k && !st.entered));
      }

      root.querySelector('.ca-keys').addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        press(st, b.dataset.k);
        os.store.set('state', st);
        render();
      });

      render();
      return {};
    },
  });
})();
