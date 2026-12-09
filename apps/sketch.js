// Sketch: finger drawing. Strokes are stored as vectors so undo and reload are exact.
// Works with several fingers at once when the panel reports real touch points.
(() => {
  const W = 720, H = 552;
  const COLORS = ['#f4f4f2', '#ff4a1c', '#ffd23f', '#19b394', '#6f7bff'];
  const SIZES = [6, 14, 28];

  // Demo content: a small boat scene shown on first run.
  function demo() {
    const out = [];
    const line = (c, w, ...p) => out.push({ c, w, e: 0, p });
    const sun = [];
    for (let a = 0; a <= 6.4; a += 0.2) sun.push(560 + Math.cos(a) * 56, 120 + Math.sin(a) * 56);
    line(COLORS[2], 14, ...sun);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      line(COLORS[2], 6, 560 + Math.cos(a) * 80, 120 + Math.sin(a) * 80, 560 + Math.cos(a) * 104, 120 + Math.sin(a) * 104);
    }
    line(COLORS[0], 14, 330, 190, 330, 350);
    line(COLORS[0], 6, 346, 200, 430, 330, 346, 330, 346, 200);
    line(COLORS[1], 14, 220, 360, 262, 404, 400, 404, 448, 360, 220, 360);
    [430, 474, 518].forEach((y, row) => {
      const p = [];
      for (let x = 40 + row * 30; x <= 680 - row * 30; x += 20) p.push(x, y + Math.sin(x / 34 + row) * 11);
      line(COLORS[3], 14, ...p);
    });
    return out.map((s) => ({ ...s, p: s.p.map((v) => Math.round(v * 10) / 10) }));
  }

  function setStyle(ctx, s) {
    ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = s.c;
    ctx.lineWidth = s.w;
    ctx.lineCap = ctx.lineJoin = 'round';
  }
  function drawDot(ctx, s, x, y) {
    ctx.beginPath();
    ctx.arc(x, y, s.w / 2, 0, 7);
    ctx.fill();
  }
  function drawStroke(ctx, s) {
    if (s.clear) { ctx.clearRect(0, 0, W, H); return; }
    const p = s.p;
    setStyle(ctx, s);
    if (p.length <= 2) { drawDot(ctx, s, p[0], p[1]); return; }
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length - 2; i += 2) {
      ctx.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]);
    ctx.stroke();
  }

  const ICONS = {
    eraser: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M13 26 5 18a2.5 2.5 0 0 1 0-3.5L16.5 3a2.5 2.5 0 0 1 3.5 0l7 7a2.5 2.5 0 0 1 0 3.5L14.5 26zM10 9.5 20.5 20M13 26h14"/></svg>',
    undo: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 7 5 13l6 6"/><path d="M5 13h13a8 8 0 0 1 0 16h-6"/></svg>',
    clear: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h22M12 8V4.5h8V8M8 8l1.5 19.5h13L24 8"/></svg>',
  };

  Quad.register({
    id: 'sketch',
    name: 'Sketch',

    // Home-screen tile: a small copy of the current drawing.
    tile(face, os) {
      const c = document.createElement('canvas');
      c.width = 240;
      c.height = 200;
      c.className = 'sk-paper';
      const ctx = c.getContext('2d');
      const k = Math.max(c.width / W, c.height / H);
      ctx.translate((c.width - W * k) / 2, (c.height - H * k) / 2);
      ctx.scale(k, k);
      (os.store.get('strokes', null) || demo()).forEach((s) => drawStroke(ctx, s));
      face.replaceChildren(c);
    },

    mount(root, os) {
      let strokes = os.store.get('strokes', null) || demo();
      let color = COLORS[1], sizeIdx = 1, erasing = false, saveTimer = 0;
      const live = new Map();

      root.innerHTML =
        `<canvas class="sk-canvas sk-paper" width="${W}" height="${H}"></canvas>
         <div class="sk-hint">Draw with your finger</div>
         <div class="sk-bar">
           ${COLORS.map((c) => `<button class="sk-swatch" data-c="${c}" style="--c:${c}" aria-label="Colour"></button>`).join('')}
           <span class="sk-gap"></span>
           <button class="sk-tool sk-size" aria-label="Brush size"><i></i></button>
           <button class="sk-tool sk-eraser" aria-label="Eraser">${ICONS.eraser}</button>
           <button class="sk-tool sk-undo" aria-label="Undo">${ICONS.undo}</button>
           <button class="sk-tool sk-clear" aria-label="Clear">${ICONS.clear}</button>
         </div>`;
      const canvas = root.querySelector('canvas');
      const ctx = canvas.getContext('2d');
      const hint = root.querySelector('.sk-hint');

      function redraw() {
        ctx.clearRect(0, 0, W, H);
        strokes.forEach((s) => drawStroke(ctx, s));
        syncUI();
      }

      function syncUI() {
        const empty = !strokes.length || !!strokes[strokes.length - 1].clear;
        hint.classList.toggle('on', empty && !live.size);
        root.querySelectorAll('.sk-swatch').forEach((b) =>
          b.classList.toggle('on', !erasing && b.dataset.c === color));
        root.querySelector('.sk-eraser').classList.toggle('on', erasing);
        const d = root.querySelector('.sk-size i');
        d.style.width = d.style.height = `${SIZES[sizeIdx] + 6}px`;
      }

      function persist() {
        clearTimeout(saveTimer);
        saveTimer = 0;
        // Keep the saved drawing bounded: drop the oldest strokes first.
        while (strokes.length > 1 && JSON.stringify(strokes).length > 1.5e6) {
          strokes.splice(0, Math.ceil(strokes.length / 4));
        }
        os.store.set('strokes', strokes);
      }
      function save() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(persist, 400);
      }

      const pos = (e) => {
        const r = canvas.getBoundingClientRect();
        return [
          Math.round(((e.clientX - r.left) / r.width) * W * 10) / 10,
          Math.round(((e.clientY - r.top) / r.height) * H * 10) / 10,
        ];
      };

      canvas.addEventListener('pointerdown', (e) => {
        try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
        const [x, y] = pos(e);
        const s = { c: color, w: erasing ? SIZES[sizeIdx] * 2.2 : SIZES[sizeIdx], e: erasing ? 1 : 0, p: [x, y] };
        strokes.push(s);
        live.set(e.pointerId, { s, mx: x, my: y });
        setStyle(ctx, s);
        drawDot(ctx, s, x, y);
        syncUI();
      });

      canvas.addEventListener('pointermove', (e) => {
        const l = live.get(e.pointerId);
        if (!l) return;
        const batch = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        for (const ev of batch.length ? batch : [e]) {
          const [x, y] = pos(ev);
          const p = l.s.p;
          const px = p[p.length - 2], py = p[p.length - 1];
          if (Math.hypot(x - px, y - py) < 2) continue;
          const mx = (px + x) / 2, my = (py + y) / 2;
          setStyle(ctx, l.s);
          ctx.beginPath();
          ctx.moveTo(l.mx, l.my);
          ctx.quadraticCurveTo(px, py, mx, my);
          ctx.stroke();
          l.mx = mx;
          l.my = my;
          p.push(x, y);
        }
      });

      const end = (e) => {
        const l = live.get(e.pointerId);
        if (!l) return;
        const p = l.s.p;
        setStyle(ctx, l.s);
        ctx.beginPath();
        ctx.moveTo(l.mx, l.my);
        ctx.lineTo(p[p.length - 2], p[p.length - 1]);
        ctx.stroke();
        live.delete(e.pointerId);
        save();
      };
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);

      root.querySelectorAll('.sk-swatch').forEach((b) => b.addEventListener('click', () => {
        color = b.dataset.c;
        erasing = false;
        syncUI();
      }));
      root.querySelector('.sk-size').addEventListener('click', () => {
        sizeIdx = (sizeIdx + 1) % SIZES.length;
        syncUI();
      });
      root.querySelector('.sk-eraser').addEventListener('click', () => {
        erasing = !erasing;
        syncUI();
      });
      root.querySelector('.sk-undo').addEventListener('click', () => {
        if (live.size || !strokes.length) return;
        strokes.pop();
        redraw();
        save();
      });
      // Clear is itself undoable: it is stored as a marker, not a deletion.
      root.querySelector('.sk-clear').addEventListener('click', () => {
        if (live.size || !strokes.length || strokes[strokes.length - 1].clear) return;
        strokes.push({ clear: 1 });
        redraw();
        save();
      });

      redraw();
      // Write any pending change before the OS redraws the home tile.
      return { hide: () => { if (saveTimer) persist(); } };
    },
  });
})();
