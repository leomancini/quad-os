// Stopwatch: start, stop, laps. Keeps running in the background, with a chip in
// the status bar and the running time on its home tile.
(() => {
  const DEFAULT = { running: false, startAt: 0, elapsed: 0, laps: [] };
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (ms, hundredths = true) =>
    `${Math.floor(ms / 60000)}:${pad(Math.floor(ms / 1000) % 60)}${hundredths ? `.${pad(Math.floor(ms / 10) % 100)}` : ''}`;
  const total = (st) => st.elapsed + (st.running ? Date.now() - st.startAt : 0);

  Quad.register({
    id: 'stopwatch',
    name: 'Stopwatch',
    background: true, // mounted at boot so a running stopwatch survives a reload

    tile(face, os) {
      face.innerHTML = '<b class="sw-tile"></b>';
      face.firstChild.textContent = fmt(total(os.store.get('state', DEFAULT)), false);
    },

    mount(root, os) {
      const st = { ...DEFAULT, ...os.store.get('state', {}) };
      root.innerHTML =
        `<div class="sw">
           <div class="sw-read"><b></b></div>
           <div class="sw-laps"></div>
           <div class="sw-actions">
             <button class="sw-lap"></button>
             <button class="sw-go"></button>
           </div>
         </div>`;
      const read = root.querySelector('.sw-read b');
      const laps = root.querySelector('.sw-laps');
      const lap = root.querySelector('.sw-lap');
      const go = root.querySelector('.sw-go');
      const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
      const save = () => os.store.set('state', st);

      function render() {
        const t = total(st);
        const short = fmt(t, false);
        setText(read, fmt(t));
        setText(go, st.running ? 'Stop' : t > 0 ? 'Resume' : 'Start');
        setText(lap, st.running ? 'Lap' : 'Reset');
        lap.disabled = !st.running && t === 0;
        root.firstChild.classList.toggle('running', st.running);
        os.chip(st.running ? short : null);
        setText(os.face()?.firstChild, short);
      }

      function renderLaps() {
        laps.innerHTML = st.laps.map((at, i) =>
          `<div><span>Lap ${i + 1}</span><time>${fmt(at - (st.laps[i - 1] || 0))}</time><small>${fmt(at)}</small></div>`)
          .reverse().join('');
        laps.scrollTop = 0;
      }

      go.addEventListener('click', () => {
        if (st.running) {
          st.elapsed = total(st);
          st.running = false;
        } else {
          st.startAt = Date.now();
          st.running = true;
        }
        save();
        render();
      });

      lap.addEventListener('click', () => {
        if (st.running) st.laps.push(total(st));
        else Object.assign(st, DEFAULT, { laps: [] });
        save();
        renderLaps();
        render();
      });

      setInterval(() => { if (st.running) render(); }, 50);
      renderLaps();
      render();
      return {};
    },
  });
})();
