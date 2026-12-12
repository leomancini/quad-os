// Quad OS shell: home screen, app lifecycle, status bar, notifications, gestures.
//
// An app registers itself with Quad.register({ id, name, mount, tile, background }).
//   mount(root, os)  called once — the first time the app is opened, or at boot when
//                    background is true. May return { show(), hide(), deeplink(arg) }.
//   tile(face, os)   draws the app's live tile on the home screen (called at boot and
//                    each time the app is closed).
// Apps stay mounted in the background once opened.
const Quad = (() => {
  const SIZE = 720;
  const $ = (sel, root = document) => root.querySelector(sel);
  const apps = new Map();
  const chips = new Map();
  let current = null;
  let fit = 1;
  let screen;
  let audio;
  let today = '';

  const clock12 = (min) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')}`;

  function store(ns) {
    const key = (k) => `quad:${ns}:${k}`;
    return {
      get(k, fallback) {
        try {
          const v = localStorage.getItem(key(k));
          return v == null ? fallback : JSON.parse(v);
        } catch { return fallback; }
      },
      set(k, v) {
        try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { /* storage full or blocked */ }
      },
    };
  }

  function register(def) { apps.set(def.id, { def, el: null, api: {} }); }

  const face = (id) => $(`.tile[data-app="${id}"] .face`);

  function context(id) {
    return {
      store: store(id),
      notify: (o) => notify({ ...o, appId: id }),
      chip: (text) => setChip(id, text),
      face: () => face(id),
      immersive: (on) => screen.classList.toggle('immersive', !!on),
      isOpen: () => current === id,
      scale: () => fit,
      home,
      beep,
    };
  }

  function mount(app) {
    if (app.el) return;
    const el = document.createElement('section');
    el.className = 'app';
    el.dataset.app = app.def.id;
    el.innerHTML = '<div class="app-body"></div>';
    $('#apps').append(el);
    app.el = el;
    app.api = app.def.mount(el.firstChild, context(app.def.id)) || {};
  }

  function setTitle() {
    $('#bar-title').textContent = current ? apps.get(current).def.name : today;
  }

  function open(id, arg) {
    const app = apps.get(id);
    if (!app) return;
    if (current && current !== id) home();
    mount(app);
    if (current !== id) {
      app.el.getBoundingClientRect(); // commit the closed state so the transition runs
      app.el.classList.add('open');
      current = id;
      screen.classList.add('in-app');
      setTitle();
      renderChips();
      app.api.show?.();
    }
    if (arg != null) app.api.deeplink?.(arg);
  }

  function home() {
    if (!current) return;
    const app = apps.get(current);
    app.api.hide?.();
    app.el.classList.remove('open');
    app.def.tile?.(face(current), context(current));
    current = null;
    screen.classList.remove('in-app', 'immersive');
    setTitle();
    renderChips();
  }

  // A chip is a small live status in the bar (e.g. a running timer). null removes it.
  function setChip(id, text) {
    if (text == null) chips.delete(id); else chips.set(id, text);
    renderChips();
  }

  function renderChips() {
    const box = $('#bar-chips');
    const wanted = [...chips].filter(([id]) => id !== current);
    // Update in place so a ticking chip doesn't rebuild the DOM every frame.
    [...box.children].forEach((el) => {
      if (!wanted.some(([id]) => id === el.dataset.app)) el.remove();
    });
    for (const [id, text] of wanted) {
      let el = $(`.chip[data-app="${id}"]`, box);
      if (!el) {
        el = document.createElement('button');
        el.className = 'chip';
        el.dataset.app = id;
        el.innerHTML = '<i></i><span></span>';
        el.addEventListener('click', () => open(id));
        box.append(el);
      }
      const span = el.lastChild;
      if (span.textContent !== text) span.textContent = text;
    }
  }

  function notify({ title, body = '', appId }) {
    const el = document.createElement('button');
    el.className = 'toast';
    el.innerHTML = '<b></b><span></span>';
    $('b', el).textContent = title;
    $('span', el).textContent = body;
    const dismiss = () => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 220);
    };
    el.addEventListener('click', () => { dismiss(); if (appId) open(appId); });
    $('#toasts').append(el);
    setTimeout(dismiss, 8000);
  }

  function beep(times = 3) {
    try {
      audio = audio || new AudioContext();
      audio.resume();
      for (let i = 0; i < times; i++) {
        const t = audio.currentTime + i * 0.32;
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        osc.connect(gain).connect(audio.destination);
        osc.start(t);
        osc.stop(t + 0.25);
      }
    } catch { /* no audio device */ }
  }

  function tickClock() {
    const d = new Date();
    const time = clock12(d.getHours() * 60 + d.getMinutes());
    if ($('#bar-clock').textContent !== time) {
      $('#bar-clock').textContent = time;
      $('#h-time').innerHTML = `${time}<small>${d.getHours() < 12 ? 'AM' : 'PM'}</small>`;
      today = `${d.toLocaleDateString('en-US', { weekday: 'long' })} ${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'long' })}`;
      setTitle();
    }
    setTimeout(tickClock, 1000 - d.getMilliseconds() + 5);
  }

  // On the real panel fit is 1; on a bigger dev screen the 720 px square is scaled to fit.
  function fitScreen() {
    fit = Math.min(innerWidth, innerHeight) / SIZE;
    screen.style.setProperty('--fit', fit);
  }

  // Swipe up from the bottom edge of any app to go home. The app follows the finger and
  // shrinks like a card, with the home screen showing through behind it; let go past the
  // threshold (or flick) and it goes home, otherwise it settles back.
  const EDGE_ZONE = 72;     // px from the bottom where the gesture can start
  const EDGE_SLOP = 10;     // px of upward travel before the app starts to move
  const EDGE_COMMIT = 170;  // px of travel that sends the app home on release
  const EDGE_FLICK = 0.45;  // px per ms upward that sends it home regardless of travel
  function edgeGesture() {
    let g = null;
    const clamp = (v) => Math.max(0, Math.min(1, v));

    function finish(goHome) {
      const { el } = g;
      const dy = g.dy;
      g = null;
      if (!el) return;
      el.classList.remove('dragging');
      screen.classList.remove('swiping');
      screen.style.removeProperty('--peek');
      if (goHome) {
        // Fly the card on up and out; home() hides it once the transition has run.
        el.style.transform = `translate(0, ${-(dy + 160)}px) scale(.3)`;
        home();
        setTimeout(() => { el.style.transform = ''; }, 260);
      } else {
        el.style.transform = '';
      }
    }

    addEventListener('pointerdown', (e) => {
      if (g) return;
      const s = screen.getBoundingClientRect();
      const y = (e.clientY - s.top) / fit;
      if (!current || y < SIZE - EDGE_ZONE || y > SIZE) return;
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, dy: 0, el: null, trail: [[performance.now(), e.clientY]] };
    }, true);

    addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return;
      const dy = Math.max(0, (g.y - e.clientY) / fit);
      const dx = (e.clientX - g.x) / fit;
      g.dy = dy;
      g.trail.push([performance.now(), e.clientY]);
      if (g.trail.length > 6) g.trail.shift();
      if (!g.el) {
        if (dy < EDGE_SLOP) return;
        g.el = apps.get(current).el;
        g.el.classList.add('dragging');
        screen.classList.add('swiping');
      }
      // Past the slop the gesture belongs to the shell, not the app underneath.
      e.stopPropagation();
      const scale = 1 - 0.6 * clamp(dy / 560);
      g.el.style.transform = `translate(${dx * 0.4}px, ${-dy}px) scale(${scale})`;
      screen.style.setProperty('--peek', clamp(dy / 260));
    }, true);

    addEventListener('pointerup', (e) => {
      if (!g || e.pointerId !== g.id) return;
      const [t0, y0] = g.trail[0];
      const dt = performance.now() - t0;
      const speed = dt > 0 ? (y0 - e.clientY) / fit / dt : 0;   // px per ms, upward
      finish(!!g.el && (g.dy > EDGE_COMMIT || (speed > EDGE_FLICK && g.dy > 40)));
    }, true);
    addEventListener('pointercancel', (e) => {
      if (g && e.pointerId === g.id) finish(false);
    }, true);
  }

  function boot() {
    screen = $('#screen');
    const params = new URLSearchParams(location.search);
    if (params.has('kiosk')) document.documentElement.classList.add('kiosk');
    if (params.has('bezel')) document.documentElement.classList.add('bezel');

    fitScreen();
    addEventListener('resize', fitScreen);
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('dragstart', (e) => e.preventDefault());

    const tiles = $('#tiles');
    for (const { def } of apps.values()) {
      const el = document.createElement('button');
      el.className = 'tile';
      el.dataset.app = def.id;
      el.innerHTML = '<span class="face"></span><span class="name"></span>';
      $('.name', el).textContent = def.name;
      el.addEventListener('click', () => open(def.id));
      tiles.append(el);
      def.tile?.(el.firstChild, context(def.id));
    }

    // Apps marked background: true start with the OS instead of on first open.
    for (const app of apps.values()) if (app.def.background) mount(app);

    $('#home-btn').addEventListener('click', home);
    edgeGesture();
    tickClock();

    // Deep link for testing: #app=timer or #app=gallery&arg=2
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.get('app')) open(hash.get('app'), hash.get('arg'));
  }

  return { register, boot, open, home, apps };
})();
