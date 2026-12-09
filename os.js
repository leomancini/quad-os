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

  // Demo content for the home screen. Not live data. Times are minutes after midnight.
  const AGENDA = [
    { from: 600, to: 630, title: 'Studio standup' },
    { from: 780, to: 840, title: 'Lunch with Sam' },
    { from: 930, to: 975, title: 'Print queue check' },
    { from: 1080, to: 1200, title: 'Open studio night' },
  ];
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

  function renderAgenda(now) {
    const box = $('#agenda');
    const nextIdx = AGENDA.findIndex((ev) => ev.to > now);
    box.innerHTML = '';
    AGENDA.forEach((ev, i) => {
      const el = document.createElement('div');
      el.className = `ev${ev.to <= now ? ' past' : ''}${i === nextIdx ? ' next' : ''}`;
      el.innerHTML = '<time></time><span></span><small></small>';
      $('time', el).textContent = clock12(ev.from);
      $('span', el).textContent = ev.title;
      $('small', el).textContent = `${ev.to - ev.from} min`;
      box.append(el);
    });
  }

  function tickClock() {
    const d = new Date();
    const time = clock12(d.getHours() * 60 + d.getMinutes());
    if ($('#bar-clock').textContent !== time) {
      $('#bar-clock').textContent = time;
      $('#h-time').innerHTML = `${time}<small>${d.getHours() < 12 ? 'AM' : 'PM'}</small>`;
      today = `${d.toLocaleDateString('en-US', { weekday: 'long' })} ${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'long' })}`;
      setTitle();
      renderAgenda(d.getHours() * 60 + d.getMinutes());
    }
    setTimeout(tickClock, 1000 - d.getMilliseconds() + 5);
  }

  // On the real panel fit is 1; on a bigger dev screen the 720 px square is scaled to fit.
  function fitScreen() {
    fit = Math.min(innerWidth, innerHeight) / SIZE;
    screen.style.setProperty('--fit', fit);
  }

  // Swipe up from the bottom edge of any app to go home.
  function edgeGesture() {
    let g = null;
    addEventListener('pointerdown', (e) => {
      const s = screen.getBoundingClientRect();
      const y = (e.clientY - s.top) / fit;
      g = current && y > SIZE - 40 ? { id: e.pointerId, y: e.clientY, t: performance.now() } : null;
    }, true);
    addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return;
      if ((g.y - e.clientY) / fit > 70 && performance.now() - g.t < 600) {
        g = null;
        home();
      }
    }, true);
    const end = () => { g = null; };
    addEventListener('pointerup', end, true);
    addEventListener('pointercancel', end, true);
  }

  // Touch scrolls natively; this adds drag-to-scroll for mouse-style input.
  function dragScroll(el) {
    let d = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      d = { id: e.pointerId, y: e.clientY, top: el.scrollTop };
      try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (d && e.pointerId === d.id) el.scrollTop = d.top - (e.clientY - d.y) / fit;
    });
    const end = () => { d = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  function boot() {
    screen = $('#screen');
    const params = new URLSearchParams(location.search);
    if (params.has('kiosk')) document.documentElement.classList.add('kiosk');

    fitScreen();
    addEventListener('resize', fitScreen);
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('dragstart', (e) => e.preventDefault());

    dragScroll($('#agenda'));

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
