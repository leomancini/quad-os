// Pixel: a 16x16 pixel-art editor. Drag to paint, with erase, flood fill and undo.
const N = 16, CELL = 35, SIZE = N * CELL;
const PAL = ['#f4f4f2', '#8a8a86', '#3a3a3a', '#000000', '#ff4a1c', '#ffd23f',
  '#8fd14f', '#19b394', '#2a6fdb', '#6f7bff', '#ff7ab8', '#7b4b2a'];
const blank = () => new Array(N * N).fill(-1);
const load = (os) => {
  const px = os.store.get('pixels', null);
  return Array.isArray(px) && px.length === N * N ? px : blank();
};

function paint(ctx, px, cell, grid) {
  ctx.clearRect(0, 0, N * cell, N * cell);
  for (let i = 0; i < px.length; i++) {
    if (px[i] < 0) continue;
    ctx.fillStyle = PAL[px[i]];
    ctx.fillRect((i % N) * cell, Math.floor(i / N) * cell, cell, cell);
  }
  if (!grid) return;
  ctx.fillStyle = '#2a2a2a';
  for (let k = 1; k < N; k++) {
    ctx.fillRect(k * cell - 1, 0, 1, N * cell);
    ctx.fillRect(0, k * cell - 1, N * cell, 1);
  }
}

export default {
  id: 'pixel',
  name: 'Pixel',
  icon: '<rect x="23" y="23" width="18" height="18" fill="#ff4a1c"/><rect x="41" y="23" width="18" height="18" fill="#ffd23f"/><rect x="59" y="23" width="18" height="18" fill="#1fb89a"/><rect x="23" y="41" width="18" height="18" fill="#ffd23f"/><rect x="41" y="41" width="18" height="18" fill="#f4f4f2"/><rect x="59" y="41" width="18" height="18" fill="#6f7dff"/><rect x="23" y="59" width="18" height="18" fill="#1fb89a"/><rect x="41" y="59" width="18" height="18" fill="#6f7dff"/><rect x="59" y="59" width="18" height="18" fill="#ff8ac4"/>',

  // Home-screen tile: the artwork itself, one canvas pixel per cell.
  tile(face, os) {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    c.className = 'px-tile';
    paint(c.getContext('2d'), load(os), 1, false);
    face.replaceChildren(c);
  },

  mount(root, os) {
    let px = load(os);
    let color = 4, mode = 'draw';
    const undo = [];
    const last = new Map();

    root.innerHTML =
      `<canvas class="px-canvas" width="${SIZE}" height="${SIZE}"></canvas>
       <div class="px-pal">
         ${PAL.map((c, i) => `<button data-i="${i}" style="--c:${c}" aria-label="Colour"></button>`).join('')}
       </div>
       <div class="px-bar">
         <button data-mode="erase">Erase</button>
         <button data-mode="fill">Fill</button>
         <button class="px-undo">Undo</button>
         <button class="px-clear">Clear</button>
       </div>`;
    const canvas = root.querySelector('canvas');
    const ctx = canvas.getContext('2d');

    function render() {
      paint(ctx, px, CELL, true);
      root.querySelectorAll('.px-pal button').forEach((b) =>
        b.classList.toggle('on', mode !== 'erase' && Number(b.dataset.i) === color));
      root.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    }
    const save = () => os.store.set('pixels', px);
    const snapshot = () => { undo.push(px.slice()); if (undo.length > 40) undo.shift(); };

    const cellAt = (e) => {
      const r = canvas.getBoundingClientRect();
      const x = Math.floor(((e.clientX - r.left) / r.width) * N);
      const y = Math.floor(((e.clientY - r.top) / r.height) * N);
      return [Math.min(N - 1, Math.max(0, x)), Math.min(N - 1, Math.max(0, y))];
    };

    function flood(x, y, value) {
      const target = px[y * N + x];
      if (target === value) return;
      const todo = [[x, y]];
      while (todo.length) {
        const [cx, cy] = todo.pop();
        if (cx < 0 || cy < 0 || cx >= N || cy >= N || px[cy * N + cx] !== target) continue;
        px[cy * N + cx] = value;
        todo.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
      }
    }

    // Fill every cell between two points so fast drags leave no gaps.
    function line(x0, y0, x1, y1, value) {
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (;;) {
        px[y0 * N + x0] = value;
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }

    canvas.addEventListener('pointerdown', (e) => {
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      const [x, y] = cellAt(e);
      snapshot();
      if (mode === 'fill') {
        flood(x, y, color);
      } else {
        px[y * N + x] = mode === 'erase' ? -1 : color;
        last.set(e.pointerId, [x, y]);
      }
      render();
    });
    canvas.addEventListener('pointermove', (e) => {
      const from = last.get(e.pointerId);
      if (!from) return;
      const [x, y] = cellAt(e);
      if (x === from[0] && y === from[1]) return;
      line(from[0], from[1], x, y, mode === 'erase' ? -1 : color);
      last.set(e.pointerId, [x, y]);
      render();
    });
    const end = (e) => { last.delete(e.pointerId); save(); };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    root.querySelector('.px-pal').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      color = Number(b.dataset.i);
      if (mode === 'erase') mode = 'draw';
      render();
    });
    root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
      mode = mode === b.dataset.mode ? 'draw' : b.dataset.mode;
      render();
    }));
    root.querySelector('.px-undo').addEventListener('click', () => {
      if (!undo.length || last.size) return;
      px = undo.pop();
      save();
      render();
    });
    root.querySelector('.px-clear').addEventListener('click', () => {
      if (px.every((v) => v < 0)) return;
      snapshot();
      px = blank();
      save();
      render();
    });

    render();
    return {};
  },
};
