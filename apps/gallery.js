// Gallery: nine generated artworks (demo content, drawn as SVG — no image files).
// Contact-sheet grid; tap one for a full-screen viewer. Swipe sideways to browse,
// swipe down to close, tap to show or hide the controls.
(() => {
  const rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (r, list) => list[Math.floor(r() * list.length)];
  const n = (v) => v.toFixed(1);
  const bg = (c) => `<rect width="720" height="720" fill="${c}"/>`;

  const KINDS = {
    waves(r, p) {
      let s = bg(p[0]);
      s += `<circle cx="${n(200 + r() * 320)}" cy="${n(140 + r() * 100)}" r="${n(60 + r() * 40)}" fill="${p[p.length - 1]}"/>`;
      const layers = p.length - 2;
      for (let i = 0; i < layers; i++) {
        const base = 270 + i * (400 / layers);
        const amp = 18 + r() * 40, freq = 1 + r() * 2, phase = r() * 6.28;
        let d = `M0 720L0 ${n(base)}`;
        for (let x = 0; x <= 720; x += 24) {
          d += `L${x} ${n(base + Math.sin((x / 720) * 6.28 * freq + phase) * amp)}`;
        }
        s += `<path d="${d}L720 720Z" fill="${p[i + 1]}"/>`;
      }
      return s;
    },
    truchet(r, p) {
      let s = '';
      for (let i = 0; i < 36; i++) {
        const x = (i % 6) * 120, y = Math.floor(i / 6) * 120;
        const k = Math.floor(r() * 4);
        const cx = (k % 2) * 120, cy = (k >> 1) * 120;
        const a = pick(r, p), b = pick(r, p.filter((c) => c !== a));
        s += `<svg x="${x}" y="${y}" width="120" height="120"><rect width="120" height="120" fill="${a}"/>` +
          `<circle cx="${cx}" cy="${cy}" r="120" fill="${b}"/><circle cx="${cx}" cy="${cy}" r="60" fill="${a}"/></svg>`;
      }
      return s;
    },
    orbit(r, p) {
      let s = bg(p[0]);
      for (let i = 0; i < 70; i++) {
        s += `<circle cx="${n(r() * 720)}" cy="${n(r() * 720)}" r="${n(1 + r() * 2)}" fill="#fff" opacity="${n(0.2 + r() * 0.6)}"/>`;
      }
      for (let i = 1; i <= 7; i++) {
        const R = i * 46, a = r() * 6.283;
        s += `<circle cx="360" cy="360" r="${R}" fill="none" stroke="${p[1]}" stroke-width="2" opacity=".45"/>`;
        s += `<circle cx="${n(360 + Math.cos(a) * R)}" cy="${n(360 + Math.sin(a) * R)}" r="${n(8 + r() * 18)}" fill="${p[2 + (i % 3)]}"/>`;
      }
      return s + `<circle cx="360" cy="360" r="30" fill="${p[2]}"/>`;
    },
    bloom(r, p) {
      let s = bg(p[0]);
      [[310, 16], [230, 12], [156, 9], [90, 7]].forEach(([R, count], i) => {
        const off = r() * 360;
        for (let k = 0; k < count; k++) {
          s += `<ellipse cx="360" cy="${n(360 - R * 0.55)}" rx="${n(R * 0.2)}" ry="${n(R * 0.5)}" fill="${p[i + 1]}" opacity=".86" transform="rotate(${n(off + (k * 360) / count)} 360 360)"/>`;
        }
      });
      return s + `<circle cx="360" cy="360" r="30" fill="${p[0]}"/>`;
    },
    bands(r, p) {
      let s = '', y = 0, i = 0;
      while (y < 720) {
        const h = 40 + r() * 130;
        s += `<rect y="${n(y)}" width="720" height="${n(h + 1)}" fill="${p[i % 5]}"/>`;
        y += h;
        i += 1 + Math.floor(r() * 3);
      }
      return s + `<circle cx="${n(240 + r() * 240)}" cy="${n(240 + r() * 240)}" r="170" fill="${p[5]}"/>`;
    },
    confetti(r, p) {
      let s = bg(p[0]);
      for (let i = 0; i < 70; i++) {
        const w = 30 + r() * 90, h = 14 + r() * 26, x = r() * 720, y = r() * 720;
        s += `<rect x="${n(x - w / 2)}" y="${n(y - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${n(h / 2)}" fill="${pick(r, p.slice(1))}" transform="rotate(${n(r() * 180)} ${n(x)} ${n(y)})"/>`;
      }
      return s;
    },
    moons(r, p) {
      let s = bg(p[0]);
      for (let i = 0; i < 16; i++) {
        const x = (i % 4) * 180, y = (i >> 2) * 180;
        s += `<svg x="${x}" y="${y}" width="180" height="180"><circle cx="90" cy="90" r="62" fill="${i % 5 === 0 ? p[2] : p[1]}"/>` +
          `<circle cx="${n(90 + (i / 15) * 150)}" cy="90" r="64" fill="${p[0]}"/></svg>`;
      }
      return s;
    },
  };

  const ART = [
    { title: 'Dunes', kind: 'waves', seed: 7, pal: ['#ffd9a0', '#ff9e5e', '#e8663d', '#b8432f', '#7a2a2a', '#fff3d6'] },
    { title: 'Quarter Turns', kind: 'truchet', seed: 3, pal: ['#14110e', '#ff7a3d', '#f5f1e8', '#2ec4a6'] },
    { title: 'Orbit', kind: 'orbit', seed: 11, pal: ['#12122a', '#8f8cff', '#ffcf5c', '#ff7a9a', '#5ce0d0'] },
    { title: 'Tide', kind: 'waves', seed: 21, pal: ['#cfeff5', '#7fd3e0', '#3aa6c9', '#1f6fa8', '#143d73', '#ffffff'] },
    { title: 'Bloom', kind: 'bloom', seed: 5, pal: ['#fff1e0', '#ff7a9a', '#ffb020', '#ff7a3d', '#7c5cff'] },
    { title: 'Color Field', kind: 'bands', seed: 9, pal: ['#ff7a3d', '#ffb020', '#2ec4a6', '#7c5cff', '#f5f1e8', '#14110e'] },
    { title: 'Confetti', kind: 'confetti', seed: 14, pal: ['#f5f1e8', '#ff7a3d', '#ffb020', '#2ec4a6', '#7c5cff', '#ff7a9a'] },
    { title: 'Phases', kind: 'moons', seed: 2, pal: ['#101426', '#f5f1e8', '#ffcf5c'] },
    { title: 'Night Garden', kind: 'bloom', seed: 31, pal: ['#0f1a1a', '#2ec4a6', '#5ce0d0', '#ffcf5c', '#ff7a9a'] },
  ];

  const svg = (a) =>
    `<svg viewBox="0 0 720 720" preserveAspectRatio="xMidYMid slice">${KINDS[a.kind](rng(a.seed), a.pal)}</svg>`;

  const DEFAULT_FAVS = [1, 4];
  const HEART = '<svg viewBox="0 0 32 32"><path d="M16 27.5 4.9 16.6a7 7 0 0 1 9.9-9.9L16 7.9l1.2-1.2a7 7 0 0 1 9.9 9.9z"/></svg>';
  const CLOSE = '<svg viewBox="0 0 32 32"><path d="M8 8l16 16M24 8 8 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>';

  Quad.register({
    id: 'gallery',
    name: 'Gallery',

    // Home-screen tile: the most recently favourited artwork.
    tile(face, os) {
      const favs = os.store.get('favs', DEFAULT_FAVS);
      face.innerHTML = svg(ART[favs.length ? favs[favs.length - 1] : 0]);
    },

    mount(root, os) {
      const favs = new Set(os.store.get('favs', DEFAULT_FAVS));
      let idx = 0, built = false, gesture = null;

      root.innerHTML = '<div class="g-grid"></div>';
      const grid = root.firstChild;
      ART.forEach((a, i) => {
        const b = document.createElement('button');
        b.className = 'g-thumb';
        b.innerHTML = svg(a);
        b.classList.toggle('fav', favs.has(i));
        b.addEventListener('click', () => openViewer(i));
        grid.append(b);
      });

      // The viewer covers the whole screen, status bar included.
      const view = document.createElement('div');
      view.className = 'g-view';
      view.hidden = true;
      view.innerHTML =
        `<div class="g-track"></div>
         <button class="g-btn g-close" aria-label="Close">${CLOSE}</button>
         <div class="g-cap"><div><b></b><span></span></div><button class="g-btn g-fav" aria-label="Favourite">${HEART}</button></div>`;
      root.parentElement.append(view);
      const track = view.querySelector('.g-track');

      function setX(dx, animate, dy = 0) {
        track.style.transition = animate ? 'transform .3s cubic-bezier(.2,.8,.2,1)' : 'none';
        track.style.transform = `translate3d(${-idx * 720 + dx}px,${dy}px,0)`;
      }

      function update() {
        view.querySelector('.g-cap b').textContent = ART[idx].title;
        view.querySelector('.g-cap span').textContent = `${idx + 1} of ${ART.length}`;
        view.querySelector('.g-fav').classList.toggle('on', favs.has(idx));
      }

      function openViewer(i) {
        if (!built) {
          track.innerHTML = ART.map((a) => `<div class="g-pane">${svg(a)}</div>`).join('');
          built = true;
        }
        idx = i;
        setX(0, false);
        update();
        view.hidden = false;
        view.style.background = '';
        view.classList.remove('bare');
        view.getBoundingClientRect();
        view.classList.add('on');
        os.immersive(true);
      }

      function closeViewer() {
        if (view.hidden) return;
        view.classList.remove('on');
        os.immersive(false);
        setTimeout(() => { view.hidden = true; }, 220);
      }

      view.querySelector('.g-close').addEventListener('click', closeViewer);
      view.querySelector('.g-fav').addEventListener('click', () => {
        if (favs.has(idx)) favs.delete(idx); else favs.add(idx);
        os.store.set('favs', [...favs]);
        grid.children[idx].classList.toggle('fav', favs.has(idx));
        update();
      });

      view.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), axis: null, dx: 0, dy: 0 };
        try { view.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      });
      view.addEventListener('pointermove', (e) => {
        const g = gesture;
        if (!g || e.pointerId !== g.id) return;
        g.dx = (e.clientX - g.x) / os.scale();
        g.dy = (e.clientY - g.y) / os.scale();
        if (!g.axis && Math.hypot(g.dx, g.dy) > 12) g.axis = Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
        if (g.axis === 'x') {
          const atEnd = (idx === 0 && g.dx > 0) || (idx === ART.length - 1 && g.dx < 0);
          setX(atEnd ? g.dx / 3 : g.dx, false);
        } else if (g.axis === 'y' && g.dy > 0) {
          setX(0, false, g.dy);
          view.style.background = `rgba(0,0,0,${Math.max(0, 1 - g.dy / 400)})`;
        }
      });
      const end = (e) => {
        const g = gesture;
        if (!g || e.pointerId !== g.id) return;
        gesture = null;
        const dt = performance.now() - g.t;
        if (!g.axis) {
          if (dt < 350) view.classList.toggle('bare');
          return;
        }
        if (g.axis === 'x') {
          const flick = dt < 300 && Math.abs(g.dx) > 40;
          if ((g.dx < -140 || (flick && g.dx < 0)) && idx < ART.length - 1) idx++;
          else if ((g.dx > 140 || (flick && g.dx > 0)) && idx > 0) idx--;
          update();
        } else if (g.dy > 140) {
          closeViewer();
        } else {
          view.style.background = '';
        }
        setX(0, true);
      };
      view.addEventListener('pointerup', end);
      view.addEventListener('pointercancel', end);

      return {
        hide: closeViewer,
        deeplink: (arg) => openViewer(Math.min(ART.length - 1, Math.max(0, parseInt(arg, 10) || 0))),
      };
    },
  });
})();
