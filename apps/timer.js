// Timer: drag the ring to set up to 60 minutes, or tap a preset.
// Keeps counting in the background, shows a chip in the status bar and on its
// home tile, and raises a notification when it finishes.
(() => {
  const PRESETS = [
    { n: 'Stretch', s: 60 },
    { n: 'Tea', s: 180 },
    { n: 'Eggs', s: 420 },
    { n: 'Focus', s: 1500 },
  ];
  const DEFAULT = { dur: 180, left: 180, label: 'Tea', running: false, endAt: 0, done: false };
  const R = 170;
  const C = 2 * Math.PI * R;
  const fmt = (sec) => {
    const s = Math.ceil(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const TICKS = Array.from({ length: 12 }, (_, i) =>
    `<line x1="200" y1="2" x2="200" y2="10" transform="rotate(${i * 30} 200 200)"/>`).join('');

  Quad.register({
    id: 'timer',
    name: 'Timer',
    background: true, // mounted at boot so a running timer survives a reload

    // Home-screen tile: the time left. Kept current by render() below.
    tile(face, os) {
      const st = os.store.get('state', DEFAULT);
      const left = st.running ? Math.max(0, (st.endAt - Date.now()) / 1000) : st.left;
      face.innerHTML = '<b class="tm-tile"></b>';
      face.firstChild.textContent = fmt(left);
    },

    mount(root, os) {
      const st = os.store.get('state', { ...DEFAULT });
      let dragging = false;

      root.innerHTML =
        `<div class="tm">
           <div class="tm-dial">
             <svg viewBox="0 0 400 400">
               <g class="tm-ticks">${TICKS}</g>
               <circle class="tm-track" cx="200" cy="200" r="${R}"/>
               <circle class="tm-arc" cx="200" cy="200" r="${R}" transform="rotate(-90 200 200)"/>
               <line class="tm-hand" x1="200" y1="12" x2="200" y2="48"/>
             </svg>
             <div class="tm-read"><b></b><span></span></div>
           </div>
           <div class="tm-presets">
             ${PRESETS.map((p, i) => `<button data-i="${i}"><b>${p.n}</b><span>${fmt(p.s)}</span></button>`).join('')}
           </div>
           <div class="tm-actions">
             <button class="tm-reset">Reset</button>
             <button class="tm-go"></button>
           </div>
         </div>`;
      const el = root.firstChild;
      const dial = el.querySelector('.tm-dial');
      const arc = el.querySelector('.tm-arc');
      const hand = el.querySelector('.tm-hand');
      const go = el.querySelector('.tm-go');

      const save = () => os.store.set('state', st);
      const left = () => (st.running ? Math.max(0, (st.endAt - Date.now()) / 1000) : st.left);

      function render() {
        const l = left();
        const frac = Math.min(1, l / 3600);
        const text = fmt(l);
        el.querySelector('.tm-read b').textContent = text;
        el.querySelector('.tm-read span').textContent =
          st.done ? 'Done' : st.dur === 0 ? 'Drag the ring' : st.label;
        arc.style.strokeDasharray = `${frac * C} ${C}`;
        hand.setAttribute('transform', `rotate(${frac * 360} 200 200)`);
        el.classList.toggle('running', st.running);
        el.classList.toggle('done', st.done);
        go.textContent = st.running ? 'Pause' : st.done ? 'OK' : st.left < st.dur ? 'Resume' : 'Start';
        go.disabled = !st.running && !st.done && st.left <= 0;
        el.querySelectorAll('.tm-presets button').forEach((b) => {
          const p = PRESETS[b.dataset.i];
          b.classList.toggle('on', p.n === st.label && p.s === st.dur);
        });
        os.chip(st.running ? text : null);
        const tile = os.face()?.firstChild;
        if (tile && tile.textContent !== text) tile.textContent = text;
      }

      function set(dur, label) {
        Object.assign(st, { dur, left: dur, label, running: false, done: false });
      }

      function finish() {
        Object.assign(st, { running: false, left: 0, done: true });
        save();
        os.notify({ title: `${st.label} timer finished`, body: `${fmt(st.dur)} is up` });
        os.beep();
      }

      go.addEventListener('click', () => {
        if (st.done) {
          set(st.dur, st.label);
        } else if (st.running) {
          st.left = left();
          st.running = false;
        } else if (st.left > 0) {
          st.endAt = Date.now() + st.left * 1000;
          st.running = true;
        }
        save();
        render();
      });

      el.querySelector('.tm-reset').addEventListener('click', () => {
        set(st.dur, st.label);
        save();
        render();
      });

      el.querySelectorAll('.tm-presets button').forEach((b) => b.addEventListener('click', () => {
        const p = PRESETS[b.dataset.i];
        set(p.s, p.n);
        save();
        render();
      }));

      // Drag around the ring: one full turn is 60 minutes, snapping to whole minutes.
      function setFromPointer(e, first) {
        const r = dial.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        if (first && Math.hypot(dx, dy) / (r.width / 400) < 110) return false; // centre is not the ring
        let m = Math.round((((Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * 60);
        const prev = st.dur / 60;
        if (!first) {
          // Don't wrap past the top: stop at 60 going clockwise, 0 going back.
          if (prev >= 45 && m <= 15) m = 60;
          else if (prev <= 15 && m >= 45) m = 0;
        }
        set(m * 60, 'Custom');
        render();
        return true;
      }
      dial.addEventListener('pointerdown', (e) => {
        if (st.running) return;
        if (!setFromPointer(e, true)) return;
        dragging = true;
        try { dial.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      });
      dial.addEventListener('pointermove', (e) => { if (dragging) setFromPointer(e, false); });
      const end = () => { if (dragging) { dragging = false; save(); } };
      dial.addEventListener('pointerup', end);
      dial.addEventListener('pointercancel', end);

      setInterval(() => {
        if (!st.running) return;
        if (left() <= 0) finish();
        render();
      }, 200);

      if (st.running && left() <= 0) finish();
      render();

      return {
        deeplink(arg) {
          if (arg === 'run' && !st.running && st.left > 0) go.click();
          if (arg === 'reset') el.querySelector('.tm-reset').click();
        },
      };
    },
  });
})();
