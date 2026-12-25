// Cameras: Live World Cameras (live-world-cameras.leo.gd) for the square. One camera fills
// the panel, with nothing written over it; drag sideways for the next one, tap for the grid
// of views.
//
// Where the pictures come from (the same places the site gets them; there is no server of
// its own in between, and nothing needs a key):
//   the list     src/configs/*.json of github.com/leomancini/live-world-cameras, which a
//                nightly check keeps free of dead cameras. A copy ships as list.js; while the
//                app is open it asks GitHub a few times a day which files changed.
//   YouTube      most cameras are YouTube live streams, which YouTube only hands out through
//                its embedded player. The still YouTube keeps for a stream
//                (i.ytimg.com/vi/<id>/maxresdefault_live.jpg, good for five minutes) shows at
//                once; the player is only started for the one camera being looked at, once it
//                has been looked at for a moment, and is thrown away on leaving it.
//   NYC DOT      webcams.nyctmc.org/api/cameras/<id>/image: a 352x240 JPEG that changes about
//                every two seconds. Fetched at that pace, decoded, then swapped in.
//   NYSDOT       HLS video (352x240 H.264) from *.nysdot.skyvdn.com, played by the browser.
// So at most one stream is ever decoding, neighbours are stills, and nothing at all is
// loaded, polled or played while the app is closed.
import SNAPSHOT from './list.js';
import { ORDER, NAMES, EMOJI, zoneOf } from './places.js';
import { emojiUrl } from '../lib/emoji.js';

const SIZE = 720;
const SLIDE_MS = 280;
const SETTLE_MS = 700;       // a camera is looked at this long before anything live is asked of it
const STILL_MS = 2000;       // NYC DOT stills change about every 2 s (the site polls at 2 s too)
const POSTER_MS = 300000;    // YouTube serves a stream's still with max-age=300
const RETRY_MS = 20000;      // a camera that did not answer is asked again after this
const PLAYER_CHROME_MS = 9000;   // how long after it starts playing a YouTube player still shows its own controls
const HOLD_MS = 600;          // a finger held still this long is a long press
const START_MS = 25000;      // a player that has not started by now is given up on, for a while
const REST_MS = 60000;       // ...this long
const RENEW_MS = 3 * 3600e3; // a player left running is started afresh this often
const LIST_MS = 6 * 3600e3;  // how often to ask whether the list changed
const LIST_API = 'https://api.github.com/repos/leomancini/live-world-cameras/contents/src/configs';
// The YouTube player chooses its video by its own size. At 640x360, scaled up to the panel
// by the compositor, it settles on 480p; at 854x480 or more it takes 720p, which is more
// than a Pi should be asked to decode for a 72 mm screen.
const PLAYER_W = 640, PLAYER_H = 360;

const YT = /^[\w-]{6,20}$/;
const TYPES = {
  YouTubeLiveVideo: { ok: YT, kind: 'youtube' },
  YouTubeLoopingVideo: { ok: YT, kind: 'youtube', film: true },
  NYCTrafficImage: { ok: /^[0-9a-f-]{36}$/i, kind: 'stills' },
  NYCTrafficVideo: { ok: /^https:\/\/[\w.-]+(:\d+)?\/[\w/.-]+\.m3u8$/, kind: 'hls' },
};

// A view as the app keeps it, from a config file of the project; null if it is not one.
function tidy(sha, data) {
  if (!data || !Array.isArray(data.cameras)) return null;
  const cameras = data.cameras
    .filter((c) => c && TYPES[c.type]?.ok.test(String(c.source)))
    .map((c) => {
      const o = { type: c.type, source: String(c.source), label: String(c.label ?? '').slice(0, 60) };
      if (c.location && c.location !== c.label) o.location = String(c.location).slice(0, 80);
      if (Number(c.startTime) > 0) o.startTime = Math.floor(Number(c.startTime));
      return o;
    });
  return cameras.length ? { sha: String(sha), name: String(data.metadata?.name ?? '').slice(0, 40), cameras } : null;
}

// Every camera in one row, view after view.
function flatten(views) {
  const ids = [...ORDER.filter((id) => views[id]), ...Object.keys(views).filter((id) => !ORDER.includes(id)).sort()];
  const cams = [], heads = [];
  for (const id of ids) {
    const view = tidy(views[id].sha, views[id]);
    if (!view) continue;
    const name = NAMES[id] || view.name || id.replace(/_/g, ' ');
    heads.push({ id, name, first: cams.length, count: view.cameras.length });
    view.cameras.forEach((c, n) => cams.push({ ...c, view: id, viewName: name, n, of: view.cameras.length, zone: zoneOf(id, c.label), key: `${id}/${c.label}` }));
  }
  return { cams, heads };
}

// The time somewhere, as { time: '6:24', half: 'AM', note: 'Fri GMT+9' }.
const formats = new Map();
function timeIn(zone) {
  if (!zone) return null;
  if (!formats.has(zone)) {
    let f = null;
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true, weekday: 'short', timeZoneName: 'short' }); } catch { /* a zone this browser does not know */ }
    formats.set(zone, f);
  }
  const f = formats.get(zone);
  if (!f) return null;
  const p = {};
  for (const part of f.formatToParts(new Date())) p[part.type] = part.value;
  return { time: `${p.hour}:${p.minute}`, half: p.dayPeriod ?? '', note: `${p.weekday} ${p.timeZoneName}` };
}

const posters = (cam) => {
  const kind = TYPES[cam.type];
  if (kind.kind === 'stills') return [`https://webcams.nyctmc.org/api/cameras/${cam.source}/image?t=${Date.now()}`];
  if (kind.kind !== 'youtube') return [];
  // A new address every five minutes, which is as often as YouTube makes a new still. The
  // big one is missing for some streams (YouTube then answers with a 120 px grey card).
  const turn = kind.film ? '' : `?b=${Math.floor(Date.now() / POSTER_MS)}`;
  const live = kind.film ? '' : '_live';
  return [`https://i.ytimg.com/vi/${cam.source}/maxresdefault${live}.jpg${turn}`, `https://i.ytimg.com/vi/${cam.source}/mqdefault${live}.jpg${turn}`];
};

export default {
  id: 'cameras',
  name: 'Cameras',
  color: '#ffb400',   // the amber of a camera's on-screen text; --spot inside the app

  mount(root, os) {
    root.classList.add('cm');
    const card = () =>
      `<div class="cm-card">
         <img class="cm-pic" alt="" decoding="async"><img class="cm-pic" alt="" decoding="async">
         <canvas class="cm-frame" width="352" height="240"></canvas>
         <div class="cm-live"></div>
         <div class="cm-scan"></div>
         <div class="cm-note"><b></b><span></span></div>
         <div class="cm-load"><b></b><i></i></div>
       </div>`;
    root.innerHTML = `${card()}${card()}${card()}<div class="cm-index"></div>`;
    const index = root.querySelector('.cm-index');
    // Three cards side by side: the camera before, the one showing, the one after.
    let cards = [...root.querySelectorAll('.cm-card')].map((el) => ({
      el,
      pics: [...el.querySelectorAll('.cm-pic')],
      front: 0,          // which of the two pictures is showing
      turn: 0,           // counts pictures asked for, so a late one cannot replace a newer one
      frame: el.querySelector('.cm-frame'),
      live: el.querySelector('.cm-live'),
      $: (name) => el.querySelector(`.cm-${name}`),
      cam: null,
      hasPic: false,
      posterAt: 0,
    }));

    let views = os.store.get('views', null) || SNAPSHOT.views;
    let { cams, heads } = flatten(views);
    if (!cams.length) ({ cams, heads } = flatten(views = SNAPSHOT.views));
    let incoming = null;   // a newer list, waiting for the app to be opened next
    // Where it was left: that camera, or the start of its view if the camera has gone.
    const left = String(os.store.get('at', ''));
    let at = cams.findIndex((c) => c.key === left);
    if (at < 0) at = Math.max(0, cams.findIndex((c) => c.view === left.split('/')[0]));
    let open = false;
    let offset = 0;        // how far the row is dragged, px
    let sliding = null;
    let session = null;    // what is live in the middle card: { card, cam, media, timer }
    let settleTimer = 0, listStop = null;

    // Round and round within the view being looked at: after its last camera comes its first.
    const wrap = (i) => {
      const c = cams[at];
      if (!c) return 0;
      const first = at - c.n;
      return first + (((i - first) % c.of) + c.of) % c.of;
    };

    function place(glide) {
      cards.forEach((c, k) => {
        c.el.style.transition = glide ? `transform ${SLIDE_MS}ms cubic-bezier(.22, 1, .36, 1)` : 'none';
        c.el.style.transform = `translate3d(${(k - 1) * SIZE + offset}px, 0, 0)`;
      });
    }

    // ---- what a card says ----
    function say(c, title = '', text = '') {
      const note = c.$('note');
      note.firstChild.textContent = title;
      note.lastChild.textContent = text;
      note.classList.toggle('on', !!title);
    }
    // Until a camera is live its name and a spinner sit over its still. They go when it is
    // (lit), and also when it has settled for a still or cannot be reached: nothing more is
    // coming then. A card told nothing ('') is waiting again.
    function state(c, text = '') {
      c.$('load').classList.toggle('on', !text);
      c.el.classList.toggle('waiting', !text);
    }

    // ---- pictures ----
    // Show a picture on a card: fetched and decoded out of sight, then swapped with the one
    // showing, so there is never a half-drawn or empty moment. Resolves to whether it took.
    function picture(c, url) {
      const cam = c.cam, turn = ++c.turn;
      const img = c.pics[c.front ^ 1];
      img.src = url;
      return img.decode().then(() => {
        if (c.cam !== cam || c.turn !== turn) return false;
        if (img.naturalWidth <= 120 && TYPES[cam.type].kind === 'youtube') return false;   // YouTube's "no such picture" card
        c.pics[c.front].classList.remove('on');
        img.classList.add('on');
        c.front ^= 1;
        c.hasPic = true;
        c.posterAt = Date.now();
        return true;
      }, () => false);
    }
    // A card's still: the first of its addresses that gives a picture.
    async function poster(c) {
      const cam = c.cam;
      if (!open || !cam || navigator.onLine === false) return false;
      for (const url of posters(cam)) {
        if (await picture(c, url)) return true;
        if (c.cam !== cam || !open) return false;
      }
      return false;
    }
    const stale = (c) => !c.hasPic || Date.now() - c.posterAt > POSTER_MS;

    // Put camera i on a card (its caption at once; its picture only while the app is open).
    function fill(c, i) {
      const cam = cams[wrap(i)];
      if (c.cam === cam) return;
      c.cam = cam;
      c.turn++;
      c.hasPic = false;
      c.posterAt = 0;
      for (const img of c.pics) { img.classList.remove('on'); img.removeAttribute('src'); }
      c.frame.classList.remove('on');
      say(c);
      state(c);
      c.$('load').firstChild.textContent = cam.label;
      // A YouTube camera's still is fetched as before (it is what is shown if the stream
      // never comes) but kept out of sight while the stream is awaited: cameras.css.
      c.el.classList.toggle('yt', TYPES[cam.type].kind === 'youtube');
    }
    function refill() {
      fill(cards[1], at);
      fill(cards[0], at - 1);
      fill(cards[2], at + 1);
      os.store.set('at', cams[at].key);
    }

    // ---- the live camera ----
    // Only ever the middle card, and only once it has been looked at for a moment (attend).
    function stopLive() {
      clearTimeout(settleTimer);
      const s = session;
      session = null;
      if (!s) return;
      clearTimeout(s.timer);
      clearTimeout(s.renew);
      drop(s);
      state(s.card);
    }
    // Take a session's player away. A video leaves its last frame behind as a still.
    function drop(s) {
      const m = s.media;
      s.media = null;
      s.playing = false;
      s.card.live.classList.remove('on');
      if (!m) return;
      if (m.tagName === 'VIDEO') {
        if (m.readyState >= 2 && m.videoWidth) {
          try {
            s.card.frame.width = m.videoWidth;
            s.card.frame.height = m.videoHeight;
            s.card.frame.getContext('2d').drawImage(m, 0, 0);
            s.card.frame.classList.add('on');
          } catch { /* no frame to keep */ }
        }
        m.pause();
        m.removeAttribute('src');
        m.load();
      }
      m.remove();
    }
    // The camera did not answer: say so if there is nothing to look at, and ask again later.
    function failed(s, again, ms = RETRY_MS) {
      if (session !== s) return;
      clearTimeout(s.timer);
      clearTimeout(s.renew);
      drop(s);
      const blank = !s.card.hasPic && !s.card.frame.classList.contains('on');
      if (navigator.onLine === false) return offline(s.card);
      if (blank) say(s.card, 'No picture from this camera', 'Trying again shortly.');
      state(s.card, blank ? '' : 'Still');
      s.timer = setTimeout(() => { if (session === s) again(s); }, ms);
    }
    function offline(c) {
      say(c, 'No connection', 'The cameras will be back when the network is.');
      state(c, 'Offline');
    }

    async function stills(s) {
      const ok = await picture(s.card, posters(s.cam)[0]);
      if (session !== s) return;
      if (!ok) return failed(s, stills);
      say(s.card);
      state(s.card, 'Live stills', true);
      s.timer = setTimeout(() => stills(s), STILL_MS);
    }

    function hls(s) {
      const v = document.createElement('video');
      if (!v.canPlayType('application/vnd.apple.mpegurl')) {
        say(s.card, 'This camera cannot play here', 'It is a video stream this browser does not read.');
        return;
      }
      v.muted = true;
      v.playsInline = true;
      v.disableRemotePlayback = true;
      v.addEventListener('playing', () => {
        if (session !== s || s.media !== v) return;
        clearTimeout(s.timer);
        s.card.live.classList.add('on');
        say(s.card);
        state(s.card, 'Live', true);
      });
      for (const over of ['error', 'ended']) v.addEventListener(over, () => { if (s.media === v) failed(s, hls); });
      v.src = s.cam.source;
      s.media = v;
      s.card.live.append(v);
      s.timer = setTimeout(() => failed(s, hls), START_MS);
      v.play().catch(() => {});
    }

    const tell = (frame, message) => { try { frame.contentWindow?.postMessage(JSON.stringify(message), 'https://www.youtube-nocookie.com'); } catch { /* gone */ } };
    async function youtube(s) {
      // The still first: it is something to look at meanwhile, and getting it shows the
      // network is there, so the player's frame never holds a browser error page.
      if (stale(s.card)) {
        const ok = await poster(s.card);
        if (session !== s) return;
        if (!ok && !s.card.hasPic) return failed(s, youtube);
        say(s.card);
      }
      const film = TYPES[s.cam.type].film;
      const q = new URLSearchParams({ autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, enablejsapi: 1, origin: location.origin });
      if (film) { q.set('loop', 1); q.set('playlist', s.cam.source); if (s.cam.startTime) q.set('start', s.cam.startTime); }
      const f = document.createElement('iframe');
      f.className = 'cm-player';
      f.allow = 'autoplay; encrypted-media';
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      f.tabIndex = -1;
      f.style.cssText = `left:${(SIZE - PLAYER_W) / 2}px;top:${(SIZE - PLAYER_H) / 2}px;width:${PLAYER_W}px;height:${PLAYER_H}px;transform:scale(${SIZE / PLAYER_H})`;
      // The player reports what it is doing once it has been spoken to.
      f.addEventListener('load', () => {
        const hello = () => {
          if (s.media !== f) return;
          tell(f, { event: 'listening', id: 1, channel: 'widget' });
          tell(f, { event: 'command', func: 'addEventListener', args: ['onError'], id: 1, channel: 'widget' });
        };
        hello();
        setTimeout(hello, 600);
        setTimeout(hello, 2000);
      });
      f.src = `https://www.youtube-nocookie.com/embed/${s.cam.source}?${q}`;
      s.media = f;
      s.card.live.append(f);
      // The player is on show from the start, under the card's black cover (the spinner and
      // name): it loads and plays as a visible player does, and the cover comes off once its
      // own controls have gone.
      s.card.live.classList.add('on');
      s.timer = setTimeout(() => failed(s, youtube, REST_MS), START_MS);
    }
    function heard(e) {
      const s = session;
      if (!s?.media || e.source !== s.media.contentWindow || typeof e.data !== 'string') return;
      let d;
      try { d = JSON.parse(e.data); } catch { return; }
      if (d.event === 'onError') return failed(s, youtube, REST_MS);
      const playing = d.info?.playerState;
      const film = TYPES[s.cam.type].film;
      if (playing === 1 && !s.playing) {
        s.playing = true;
        clearTimeout(s.timer);
        // Left on one camera for days, the player is replaced now and then rather than trusted.
        s.renew = setTimeout(() => { if (session === s) attend(); }, RENEW_MS);
        // The player opens with its own title, pause button and "more videos" over the
        // picture, and takes them away a few seconds on. The spinner stays up until then.
        s.timer = setTimeout(() => {
          if (session !== s) return;
          state(s.card, film ? 'Film' : 'Live', true);
        }, PLAYER_CHROME_MS);
      }
      if (playing !== 0) return;
      // An old film starts over where the site starts it; a live stream that ends has gone
      // off the air, and its still is better than the player's end card.
      if (!film) return failed(s, youtube, REST_MS);
      tell(s.media, { event: 'command', func: 'seekTo', args: [s.cam.startTime ?? 0, true] });
      tell(s.media, { event: 'command', func: 'playVideo', args: [] });
    }

    function attend() {
      stopLive();
      if (!open || !cams.length) return;
      const c = cards[1], cam = c.cam;
      if (navigator.onLine === false) { if (!c.hasPic) offline(c); else state(c, 'Offline'); return; }
      say(c);
      session = { card: c, cam, media: null, timer: 0, renew: 0, playing: false };
      ({ stills, hls, youtube })[TYPES[cam.type].kind](session);
      // The neighbours' stills, so a drag has something to bring in.
      for (const n of [cards[0], cards[2]]) if (stale(n) && n.cam !== cam) poster(n);
    }
    // The middle card has just become the one showing.
    function arrive() {
      stopLive();
      if (!open) return;
      const c = cards[1];
      for (const n of [cards[0], cards[2]]) { say(n); state(n); }   // only the one showing has anything to say
      if (navigator.onLine === false) offline(c);
      else if (stale(c)) poster(c);
      settleTimer = setTimeout(attend, SETTLE_MS);
    }

    // ---- moving along the row ----
    // Glide to the next camera (dir 1), the one before (-1), or back where it was (0).
    function slide(dir) {
      offset = -dir * SIZE;
      place(true);
      if (dir) sliding = { dir, timer: setTimeout(land, SLIDE_MS + 20) };
    }
    function land() {
      if (!sliding) return;
      clearTimeout(sliding.timer);
      const { dir } = sliding;
      sliding = null;
      step(dir);
    }
    function step(dir) {
      stopLive();
      cards = dir > 0 ? [cards[1], cards[2], cards[0]] : [cards[2], cards[0], cards[1]];
      at = wrap(at + dir);
      offset = 0;
      place(false);
      refill();
      arrive();
    }
    function jump(i) {
      stopLive();
      at = Math.max(0, Math.min(cams.length - 1, i));
      offset = 0;
      place(false);
      refill();
      arrive();
    }

    // ---- the list of views ----
    // A tap brings up every view as a grid over the whole square; a tap on one goes there.
    let lines = os.store.get('lines', true) !== false;   // the scan lines, which a long press turns off and on
    root.classList.toggle('cm-plain', !lines);
    let cols = 4;
    let resting = false;   // opened on the grid, with nothing started behind it
    function drawIndex() {
      cols = Math.max(2, Math.ceil(Math.sqrt(heads.length)));
      index.style.setProperty('--cols', cols);
      index.style.setProperty('--rows', Math.ceil(heads.length / cols));
      // A view is its emoji (a picture: apps/lib/emoji.js), or its name where it has none.
      index.innerHTML = heads.map((h) => `<div class="cm-cell" data-view="${h.id}"><b></b></div>`).join('');
      [...index.children].forEach((el, i) => {
        const h = heads[i];
        if (!EMOJI[h.id]) { el.firstChild.textContent = h.name; return; }
        const img = new Image();
        img.alt = h.name;
        img.onerror = () => { el.lastChild.textContent = h.name; img.remove(); };
        img.src = emojiUrl(EMOJI[h.id]);
        el.prepend(img);
      });
    }
    // `from`: come back to the grid from a camera, whose view is then marked. Opened afresh
    // (or as the tile's picture) nothing on it is marked.
    function showIndex(on, from = false) {
      if (on) for (const el of index.children) el.classList.toggle('on', from && el.dataset.view === cams[at].view);
      index.classList.toggle('on', on);
    }
    const cellAt = (x, y) => {
      const rows = Math.ceil(heads.length / cols);
      return Math.floor(y / (SIZE / rows)) * cols + Math.floor(x / (SIZE / cols));
    };
    // The view under a finger on the grid takes the selected look while it is pressed.
    function press(k) {
      for (const el of index.children) el.classList.remove('press');
      index.classList.toggle('pressing', k >= 0 && !!index.children[k]);
      index.children[k]?.classList.add('press');
    }
    function tapIndex(x, y) {
      const head = heads[cellAt(x, y)];
      showIndex(false);
      const rested = resting;
      resting = false;
      if (head && head.id !== cams[at].view) jump(head.first);
      else if (rested) arrive();   // the view it was left on: start it now
    }

    // ---- the finger ----
    // The row follows a sideways drag; let go past a fifth of the way, or with a flick, and
    // it carries on to the next camera.
    let touch = null;
    const point = (e) => {
      const box = root.getBoundingClientRect();
      const k = SIZE / (box.width || SIZE);
      return { x: (e.clientX - box.left) * k, y: (e.clientY - box.top) * k };
    };
    root.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || touch) return;
      land();   // a touch during a glide finishes it at once
      try { root.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      const p = point(e);
      touch = { id: e.pointerId, x: p.x, y: p.y, drag: false, far: 0, trail: [[performance.now(), p.x]] };
      if (index.classList.contains('on')) press(cellAt(p.x, p.y));
      // Held still on a camera: the scan lines go off, or come back.
      else touch.hold = setTimeout(() => {
        if (!touch || touch.drag || touch.far > 14) return;
        touch.held = true;
        lines = !lines;
        os.store.set('lines', lines);
        root.classList.toggle('cm-plain', !lines);
      }, HOLD_MS);
    });
    root.addEventListener('pointermove', (e) => {
      if (!touch || e.pointerId !== touch.id) return;
      const p = point(e), dx = p.x - touch.x, dy = p.y - touch.y;
      touch.far = Math.max(touch.far, Math.hypot(dx, dy));
      if (touch.far > 14) press(-1);   // no longer a tap
      if (!touch.drag) {
        if (index.classList.contains('on') || !(cams[at]?.of > 1) || Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy)) return;
        touch.drag = true;
        touch.from = dx;   // it moves from where the finger is now, so it does not jump to catch up
      }
      touch.trail.push([performance.now(), p.x]);
      if (touch.trail.length > 6) touch.trail.shift();
      offset = Math.max(-SIZE, Math.min(SIZE, dx - touch.from));
      place(false);
    });
    function release(e, cancelled) {
      if (!touch || e.pointerId !== touch.id) return;
      const was = touch, p = point(e);
      touch = null;
      clearTimeout(was.hold);
      press(-1);
      if (!was.drag) {
        if (cancelled || was.held || was.far > 14 || !cams.length) return;
        if (index.classList.contains('on')) tapIndex(p.x, p.y); else showIndex(true, true);
        return;
      }
      const [t0, x0] = was.trail[0];
      const dt = performance.now() - t0;
      const speed = dt > 0 ? (p.x - x0) / dt : 0;   // px per ms, rightward
      let dir = 0;
      if (!cancelled) {
        if (Math.abs(offset) > SIZE / 5) dir = offset < 0 ? 1 : -1;
        else if (Math.abs(speed) > 0.3 && Math.abs(offset) > 24 && Math.sign(speed) === Math.sign(offset)) dir = offset < 0 ? 1 : -1;
      }
      slide(dir);
    }
    root.addEventListener('pointerup', (e) => release(e, false));
    root.addEventListener('pointercancel', (e) => release(e, true));

    // ---- keeping the list current ----
    // GitHub lists the config files with an id for each one's contents; only files whose id
    // changed are fetched. What comes back is kept for next time and used from the next
    // opening on, so the row never changes under a finger.
    async function freshen() {
      if (Date.now() - os.store.get('checked', 0) < LIST_MS || navigator.onLine === false) return;
      const stop = listStop = new AbortController();
      try {
        const files = await (await fetch(LIST_API, { signal: stop.signal, headers: { accept: 'application/vnd.github+json' } })).json();
        if (!Array.isArray(files)) return;
        const next = {};
        let changed = false;
        for (const f of files) {
          if (!/^[A-Z0-9_]+\.json$/.test(f.name) || !String(f.download_url).startsWith('https://raw.githubusercontent.com/')) continue;
          const id = f.name.slice(0, -5);
          if (views[id]?.sha === f.sha) { next[id] = views[id]; continue; }
          const view = tidy(f.sha, await (await fetch(f.download_url, { signal: stop.signal })).json());
          if (view) { next[id] = view; changed = true; } else if (views[id]) next[id] = views[id];
        }
        if (!Object.keys(next).length) return;
        if (Object.keys(next).length !== Object.keys(views).length) changed = true;
        os.store.set('checked', Date.now());
        if (changed) { os.store.set('views', next); incoming = next; }
      } catch { /* offline, or stopped by hide(): ask again another time */ }
    }
    function adopt(next) {
      const fresh = flatten(next);
      if (!fresh.cams.length) return;
      const was = cams[at];
      views = next;
      ({ cams, heads } = fresh);
      // The same camera if it is still there, or else the start of its view.
      at = cams.findIndex((c) => c.key === was?.key);
      if (at < 0) at = Math.max(0, cams.findIndex((c) => c.view === was?.view));
      for (const c of cards) c.cam = null;   // the same place may be a different camera now
      drawIndex();
      refill();
    }

    const online = () => { if (open && !resting) arrive(); };
    const gone = () => { if (!open) return; stopLive(); const c = cards[1]; if (c.hasPic) state(c, 'Offline'); else offline(c); };

    // The first frame, drawn with the app closed: the captions on black. No picture is
    // fetched until the app is opened.
    drawIndex();
    showIndex(true);
    place(false);
    if (cams.length) refill();

    return {
      show() {
        open = true;
        if (incoming) { adopt(incoming); incoming = null; }
        addEventListener('message', heard);
        addEventListener('online', online);
        addEventListener('offline', gone);
        // It opens on the grid, and no camera is asked for anything until one is chosen.
        resting = true;
        showIndex(true);
        freshen();
      },
      hide() {
        open = false;
        if (sliding) land();   // finish a glide where it was going, with nothing started there
        stopLive();
        listStop?.abort();
        removeEventListener('message', heard);
        removeEventListener('online', online);
        removeEventListener('offline', gone);
        showIndex(true);   // closed on the grid, so its picture on the home screen is the grid
        // A picture still on its way is let go of rather than swapped in while closed.
        for (const c of cards) c.turn++;
      },
    };
  },
};
