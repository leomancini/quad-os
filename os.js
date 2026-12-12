// Quad OS shell: home screen, app lifecycle, status bar, notifications, gestures.
//
// An app registers itself with Quad.register({ id, name, mount, tile, background }).
//   mount(root, os)  called once — when the app is first opened, or just after boot,
//                    whichever comes first (every app is mounted so the app switcher has
//                    a card for it). May return { show(), hide(), deeplink(arg) }.
//   tile(face, os)   draws the app's live tile on the home screen (called at boot and
//                    each time the app is closed).
// Apps stay mounted in the background once opened.
const Quad = (() => {
  const SIZE = 720;
  const $ = (sel, root = document) => root.querySelector(sel);
  const apps = new Map();
  const chips = new Map();
  let current = null;
  let recent = [];          // app ids, most recently opened first
  let closeSwitcher = null; // set while the app switcher is showing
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
    el.dataset.name = app.def.name;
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
    closeSwitcher?.();
    if (current && current !== id) home();
    mount(app);
    recent = [id, ...recent.filter((x) => x !== id)];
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
    closeSwitcher?.();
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

  // Swipe up from the bottom edge of an app. The app follows the finger and shrinks to a
  // card, with the other apps as cards in a row beside it (most recent nearest).
  //   flick up, or drag most of the way up  -> home
  //   let go part way                        -> app switcher: drag sideways to browse,
  //                                             tap a card to open it, tap elsewhere for home
  //   barely move                            -> back to the app
  const EDGE_ZONE = 72;      // px from the bottom where the gesture can start
  const EDGE_SLOP = 10;      // px of upward travel before the app starts to move
  const EDGE_SWITCH = 70;    // px of travel that opens the switcher on release
  const EDGE_HOME = 400;     // px of travel that goes home on release
  const EDGE_FLICK = 0.5;    // px per ms upward that goes home regardless of travel
  const CARD_SCALE = 0.6;    // card size in the switcher
  const CARD_GAP = 36;       // px between cards
  function edgeGesture() {
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
    const pitch = (scale) => SIZE * scale + CARD_GAP;
    let g = null;         // the pointer being tracked
    let cards = null;     // app ids in card order while swiping or in the switcher
    let scroll = 0;       // switcher scroll, px (0 = first card centred)

    function order() {
      const rest = recent.filter((id) => id !== current);
      const others = [...apps.keys()].filter((id) => id !== current && !rest.includes(id));
      return [current, ...rest, ...others];
    }

    function begin() {
      cards = order();
      for (const id of cards) {
        const app = apps.get(id);
        mount(app);
        app.el.dataset.clock = $('#bar-clock').textContent;   // each card draws its own status bar
        app.el.classList.add('card', 'tracking');
      }
      screen.classList.add('swiping', 'tracking');
    }

    function layout(scale, lift, shift) {
      cards.forEach((id, k) => {
        apps.get(id).el.style.transform = `translate(${shift - k * pitch(scale)}px, ${-lift}px) scale(${scale})`;
      });
    }

    function tracking(on) {
      for (const id of cards) apps.get(id).el.classList.toggle('tracking', on);
      screen.classList.toggle('tracking', on);
    }

    function settle() {
      tracking(false);
      layout(CARD_SCALE, SIZE * (1 - CARD_SCALE) / 2, scroll);
    }

    // Put every card away. keep = the app that stays (or becomes) full screen.
    function end(keep) {
      const ids = cards;
      cards = null;
      g = null;
      closeSwitcher = null;
      screen.classList.remove('swiping', 'switcher', 'tracking');
      screen.style.removeProperty('--peek');
      for (const id of ids) {
        const { el } = apps.get(id);
        el.classList.remove('card', 'tracking');
        if (id === keep) el.style.transform = '';
        else setTimeout(() => { if (!cards) el.style.transform = ''; }, 260);   // after it has faded
      }
    }

    function goHome(flyFrom) {
      const id = current;
      const { el } = apps.get(id);
      end(null);
      if (flyFrom != null) el.style.transform = `translate(0, ${-(flyFrom + 200)}px) scale(.3)`;
      home();
    }

    function pick(id) {
      if (id === current) { end(id); return; }
      const ids = cards;
      end(id);                              // clears closeSwitcher, so open() below won't recurse
      const { el } = apps.get(id);
      el.style.transform = `translate(${scroll - ids.indexOf(id) * pitch(CARD_SCALE)}px, ${-SIZE * (1 - CARD_SCALE) / 2}px) scale(${CARD_SCALE})`;
      open(id);
      el.getBoundingClientRect();
      el.style.transform = '';              // grow from the card to full screen
    }

    function enterSwitcher() {
      scroll = 0;
      screen.classList.add('switcher');
      screen.style.setProperty('--peek', 0.25);
      closeSwitcher = () => end(null);
      settle();
    }

    addEventListener('pointerdown', (e) => {
      if (g) return;
      const s = screen.getBoundingClientRect();
      const y = (e.clientY - s.top) / fit;
      if (cards) {   // switcher is showing: every touch belongs to it
        e.stopPropagation();
        g = { id: e.pointerId, x: e.clientX, y: e.clientY, scroll, pan: false, card: e.target.closest?.('.app.card')?.dataset.app };
        return;
      }
      if (!current || y < SIZE - EDGE_ZONE || y > SIZE) return;
      // Flash the handle again as a reminder that this edge is the way out.
      const handle = $('#edge');
      handle.style.animation = 'none';
      handle.getBoundingClientRect();
      handle.style.animation = '';
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, dy: 0, swipe: false, trail: [[performance.now(), e.clientY]] };
    }, true);

    addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return;
      const dx = (e.clientX - g.x) / fit;
      if ('pan' in g) {
        e.stopPropagation();
        if (!g.pan && Math.abs(dx) < 8) return;
        if (!g.pan) { g.pan = true; tracking(true); }
        const max = (cards.length - 1) * pitch(CARD_SCALE);
        let to = g.scroll + dx;
        if (to < 0) to /= 3;                         // rubber band past either end
        if (to > max) to = max + (to - max) / 3;
        scroll = to;
        layout(CARD_SCALE, SIZE * (1 - CARD_SCALE) / 2, scroll);
        return;
      }
      const dy = Math.max(0, (g.y - e.clientY) / fit);
      g.dy = dy;
      g.trail.push([performance.now(), e.clientY]);
      if (g.trail.length > 6) g.trail.shift();
      if (!g.swipe) {
        if (dy < EDGE_SLOP) return;
        g.swipe = true;
        begin();
      }
      e.stopPropagation();   // past the slop the gesture belongs to the shell, not the app
      layout(1 - (1 - CARD_SCALE) * clamp(dy / 420), dy, dx * 0.5);
      // --peek runs 0 (home far back and blurred) to 1 (home in place): tied to the finger.
      screen.style.setProperty('--peek', clamp(dy / EDGE_HOME));
    }, true);

    addEventListener('pointerup', (e) => {
      if (!g || e.pointerId !== g.id) return;
      if ('pan' in g) {
        e.stopPropagation();
        const was = g;
        g = null;
        if (was.pan) {
          const step = pitch(CARD_SCALE);
          scroll = clamp(Math.round(scroll / step), 0, cards.length - 1) * step;
          settle();
        } else if (was.card) pick(was.card);
        else goHome(null);
        return;
      }
      const was = g;
      g = null;
      if (!was.swipe) return;
      const [t0, y0] = was.trail[0];
      const dt = performance.now() - t0;
      const speed = dt > 0 ? (y0 - e.clientY) / fit / dt : 0;   // px per ms, upward
      if (was.dy > EDGE_HOME || (speed > EDGE_FLICK && was.dy > 40)) goHome(was.dy);
      else if (was.dy > EDGE_SWITCH) enterSwitcher();
      else end(current);
    }, true);

    addEventListener('pointercancel', (e) => {
      if (!g || e.pointerId !== g.id) return;
      const was = g;
      g = null;
      if ('pan' in was) settle();
      else if (was.swipe) end(current);
    }, true);
  }

  function boot() {
    screen = $('#screen');
    const params = new URLSearchParams(location.search);
    if (params.has('kiosk')) document.documentElement.classList.add('kiosk');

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

    // Apps marked background: true start with the OS; the rest are mounted a moment later,
    // so the app switcher has a card for each of them.
    for (const app of apps.values()) if (app.def.background) mount(app);
    setTimeout(() => { for (const app of apps.values()) mount(app); }, 400);

    edgeGesture();
    tickClock();

    // Deep link for testing: #app=timer or #app=gallery&arg=2
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.get('app')) open(hash.get('app'), hash.get('arg'));
  }

  return { register, boot, open, home, apps };
})();
