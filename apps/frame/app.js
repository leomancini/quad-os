// Frame: this panel as one more AI Pixel Art Frame.
//
// It speaks the device protocol of the MatrixPortal firmware (ai-pixel-art-frame/firmware):
//   GET <server>/animation?frame=<slug>        header X-Frame-Key: <key>
//       -> "ANM0", uint32 id, uint16 frameCount, uint16 delayMs, then frameCount x 2048 bytes
//          of RGB565 pixels, 32 x 32, row by row (all little-endian)
//   GET <server>/poll?frame=<slug>&id=<N>      header X-Frame-Key: <key>
//       -> held by the server (about 10 s) until the frame's animation id is not N: "ID <n>\n"
// Like the board, it downloads the whole animation once, plays it from memory, and keeps one
// long poll outstanding, but only while the app is open.
//
// A frame does not register itself: the server's admin makes it (Admin > Add a frame) and is
// shown its slug and device key once. They go in config.local.json next to this file (not in
// git; see config.example.json). Until then, and whenever the server cannot be reached, the
// panel plays the animation it last had, or the server's default preset (Plasma), built in.

const W = 32;
const PIXELS = W * W;
const FRAME_BYTES = PIXELS * 2;     // RGB565
const HEADER = 12;
const MAX_FRAMES = 64;              // the firmware's limit, and so the server's
const POLL_TIMEOUT = 30000;         // the server holds about 10 s; past 30 s take it for dead
const FETCH_TIMEOUT = 20000;
const MIN_POLL_GAP = 1000;          // never ask more than once a second, whatever the server does
const RETRY = [2000, 5000, 15000, 30000, 60000];   // after a failure, slower each time
const NOTE_TIME = 6000;
const CONFIG_URL = new URL('./config.local.json', import.meta.url);

// ---- pixels ----

// RGB565 little-endian bytes -> one ImageData per frame.
function toImages(bytes, count) {
  const images = [];
  for (let f = 0; f < count; f++) {
    const img = new ImageData(W, W);
    const out = img.data;
    let p = f * FRAME_BYTES;
    for (let i = 0; i < PIXELS; i++, p += 2) {
      const v = bytes[p] | (bytes[p + 1] << 8);
      const r = v >> 11, g = (v >> 5) & 63, b = v & 31;
      out[i * 4] = (r << 3) | (r >> 2);
      out[i * 4 + 1] = (g << 2) | (g >> 4);
      out[i * 4 + 2] = (b << 3) | (b >> 2);
      out[i * 4 + 3] = 255;
    }
    images.push(img);
  }
  return images;
}

// The server's default preset, as server.js draws it (plasmaFrames), packed the same way.
function plasma(count) {
  const bytes = new Uint8Array(count * FRAME_BYTES);
  let p = 0;
  for (let i = 0; i < count; i++) {
    const ph = (i / 48) * 2 * Math.PI;
    for (let y = 0; y < W; y++) {
      for (let x = 0; x < W; x++) {
        const v = (Math.sin(x / 5 + ph) + Math.sin(y / 4 - 2 * ph) + Math.sin((x + y) / 6 + ph)) * Math.PI;
        const r = Math.floor((Math.sin(v) + 1) * 127.5);
        const g = Math.floor((Math.sin(v + 2) + 1) * 127.5);
        const b = Math.floor((Math.sin(v + 4) + 1) * 127.5);
        const c = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
        bytes[p++] = c & 255;
        bytes[p++] = c >> 8;
      }
    }
  }
  return bytes;
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text) {
  const s = atob(text);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

// ---- the protocol ----

class Refused extends Error {
  constructor(status) { super(`HTTP ${status}`); this.status = status; }
}

// One request as the board sends it. Ends when `signal` aborts or after `timeout` ms.
async function ask(cfg, path, signal, timeout) {
  const own = new AbortController();
  const stop = () => own.abort();
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, timeout);
  try {
    const res = await fetch(cfg.server + path, {
      headers: { 'X-Frame-Key': cfg.key },
      cache: 'no-store',
      signal: own.signal,
    });
    if (!res.ok) throw new Refused(res.status);
    return path.startsWith('/animation') ? new Uint8Array(await res.arrayBuffer()) : await res.text();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

function parseAnimation(buf) {
  if (buf.length < HEADER || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'ANM0') throw new Error('bad magic');
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const id = view.getUint32(4, true);
  const count = view.getUint16(8, true);
  const delay = view.getUint16(10, true);
  if (!count || count > MAX_FRAMES || buf.length < HEADER + count * FRAME_BYTES) throw new Error('bad animation');
  return { id, count, delay: Math.max(16, delay), bytes: buf.subarray(HEADER, HEADER + count * FRAME_BYTES) };
}

const wait = (ms, signal) => new Promise((resolve) => {
  const done = () => { clearTimeout(t); signal.removeEventListener('abort', done); resolve(); };
  const t = setTimeout(done, ms);
  signal.addEventListener('abort', done);
});

// ---- the app ----

export default {
  id: 'frame',
  name: 'AI Pixel Art Frame',
  color: '#ffb000',

  mount(root, os) {
    root.innerHTML =
      `<div class="fr">
         <canvas class="fr-px" width="${W}" height="${W}"></canvas>
         <div class="fr-grid"></div>
         <div class="fr-note"><div class="fr-name"><i></i><span></span></div><div class="fr-state"><b></b><span></span></div></div>
       </div>`;
    const el = root.firstElementChild;
    const canvas = el.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const note = el.querySelector('.fr-note');
    const nameEl = note.querySelector('.fr-name span');
    const headEl = note.querySelector('.fr-state b');
    const lineEl = note.querySelector('.fr-state span');

    let cfg = null;         // { server, slug, key, name } once this panel has an identity
    let anim = null;        // { slug, id, delay, images } being played
    let index = 0;
    let raf = 0;
    let due = 0;
    let net = null;         // AbortController of the running network loop
    let swapTimer = 0;
    let pending = null;     // the animation being faded to
    let noteTimer = 0;
    let state = '';

    // The first frame only, at boot: 1024 pixels from the store, or of the built-in plasma.
    {
      const first = os.store.get('first', null);
      let bytes = null;
      try { if (first) bytes = fromBase64(first); } catch { /* fall through */ }
      if (!bytes || bytes.length !== FRAME_BYTES) bytes = plasma(1);
      ctx.putImageData(toImages(bytes, 1)[0], 0, 0);
    }
    nameEl.textContent = os.store.get('name', 'Quad');

    // -- what is playing --

    function use(next) {
      anim = next;
      index = 0;
      due = 0;
      ctx.putImageData(anim.images[0], 0, 0);
    }

    // The last animation from the server, or failing that the built-in one.
    function restore() {
      const saved = os.store.get('anim', null);
      try {
        if (saved && saved.count > 0 && saved.count <= MAX_FRAMES) {
          const bytes = fromBase64(saved.data);
          if (bytes.length === saved.count * FRAME_BYTES) {
            return use({ slug: saved.slug, id: saved.id, delay: saved.delay, images: toImages(bytes, saved.count) });
          }
        }
      } catch { /* a damaged copy: play the built-in one */ }
      use({ slug: null, id: 0, delay: 60, images: toImages(plasma(48), 48) });
    }

    // A new animation from the server: keep a copy, then fade to it as the board does.
    function take(a) {
      os.store.set('anim', { slug: cfg.slug, id: a.id, delay: a.delay, count: a.count, data: toBase64(a.bytes) });
      os.store.set('first', toBase64(a.bytes.subarray(0, FRAME_BYTES)));
      const next = { slug: cfg.slug, id: a.id, delay: a.delay, images: toImages(a.bytes, a.count) };
      pending = next;
      anim = { ...anim, slug: next.slug, id: next.id };   // the poll asks about the new id at once
      canvas.classList.add('is-out');
      clearTimeout(swapTimer);
      swapTimer = setTimeout(swap, 220);
    }

    function swap() {
      clearTimeout(swapTimer);
      if (pending) use(pending);
      pending = null;
      canvas.classList.remove('is-out');
    }

    function tick(t) {
      raf = requestAnimationFrame(tick);
      if (!anim.images || t < due) return;
      due = Math.max(due + anim.delay, t - anim.delay);
      index = (index + 1) % anim.images.length;
      ctx.putImageData(anim.images[index], 0, 0);
    }

    // -- the plate --

    function say(next, head, line, show) {
      const changed = next !== state;
      state = next;
      note.dataset.state = next;
      headEl.textContent = head;
      lineEl.textContent = line;
      if (show && changed) showNote();
    }

    // The plate is not shown: the panel is only ever the frame's pixels. Its state is still
    // kept on the element (data-state), for anyone looking with the inspector.
    function showNote() {}

    const kept = () => (anim.slug ? 'Showing the last animation' : 'Showing the built-in Plasma');

    // -- the network --

    async function readConfig(signal) {
      try {
        const res = await fetch(CONFIG_URL, { cache: 'no-store', signal });
        if (!res.ok) return null;
        const c = await res.json();
        const slug = String(c.slug ?? '').trim();
        const key = String(c.key ?? '').trim();
        if (!slug || !key) return null;
        const server = String(c.server || 'https://ai-pixel-art-frame.leo.gd').replace(/\/+$/, '');
        return { server, slug, key, name: String(c.name || 'Quad') };
      } catch { return null; }
    }

    async function run(signal) {
      cfg = await readConfig(signal);
      if (signal.aborted) return;
      if (!cfg) {
        say('none', 'Not registered yet', kept(), true);
        return;
      }
      if (cfg.name !== nameEl.textContent) { nameEl.textContent = cfg.name; os.store.set('name', cfg.name); }
      say('wait', 'Connecting', cfg.slug, false);
      let fails = 0;
      while (!signal.aborted) {
        const began = performance.now();
        try {
          // As the board does: download only with nothing of this frame's to show; otherwise
          // poll with the id we hold, and the server answers at once if it has moved on.
          let id = anim.slug === cfg.slug ? anim.id : 0;
          if (id) {
            const m = /^ID (\d+)/.exec(await ask(cfg, `/poll?frame=${encodeURIComponent(cfg.slug)}&id=${id}`, signal, POLL_TIMEOUT));
            if (!m) throw new Error('bad poll');
            id = Number(m[1]) === id ? id : 0;
          }
          if (!id) take(parseAnimation(await ask(cfg, `/animation?frame=${encodeURIComponent(cfg.slug)}`, signal, FETCH_TIMEOUT)));
          fails = 0;
          say('live', 'Live', `${cfg.slug} · animation ${anim.id}`, false);
          const spare = MIN_POLL_GAP - (performance.now() - began);
          if (spare > 0) await wait(spare, signal);
        } catch (err) {
          if (signal.aborted) return;
          if (err instanceof Refused && err.status === 401) say('fail', 'Device key refused', kept(), true);
          else if (err instanceof Refused && err.status === 404) say('fail', `The server has no frame "${cfg.slug}"`, kept(), true);
          else if (navigator.onLine === false) say('fail', 'Offline', kept(), true);
          else say('fail', 'Cannot reach the frame server', kept(), true);
          await wait(RETRY[Math.min(fails++, RETRY.length - 1)], signal);
        }
      }
    }

    return {
      show() {
        if (!anim) restore();
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
        net?.abort();
        net = new AbortController();
        state = '';
        run(net.signal);
      },
      hide() {
        net?.abort();
        net = null;
        cancelAnimationFrame(raf);
        raf = 0;
        swap();
        clearTimeout(noteTimer);
        note.classList.remove('is-on');
      },
    };
  },
};
