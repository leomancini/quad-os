// Infinite: the display of the Infinite Pixel Machine (github.com/leomancini/infinite-pixel-machine),
// made for this panel. The machine has a model draw a small pixel thing every few minutes,
// prompted by the day (a holiday, an anniversary, the sky, a plant in bloom, a creature
// from the Classic of Mountains and Seas); each one falls onto a heap that never stops
// growing, while its caption is typed out and the ground takes its colour.
//
// Here nothing is generated: the things are the saved drawings of the original's
// ?key=DEMO mode (data/things.json, made from them by tools/build-snapshot.mjs) and fall
// in a shuffled, endless loop, as they do there. They were each drawn for one day but are
// played on any other, so that set holds only the ones whose captions still make sense
// whatever the date: creatures and pieces of history, with no holiday, hour or news (the
// rule lives in the original project, scripts/evergreen.mjs, and is not repeated here).
// The rendering and the physics are ported from
// its src/App.jsx and src/pile.js: resting sprites are baked into one layer, frames are
// only drawn when something changed, and the engine is not stepped while everything sleeps.
//
// One finger: drag a thing to pick it up and throw it, tap a thing to read its caption,
// tap the open air to make the next one fall now.
import { STAGE, CELL, renderSprite, makeBody, drawSprite } from './lib/pile.js';

const DROP_S = 20;                   // seconds between drops
const HEAP_LINE = 0.4 * STAGE;       // the heap's top is kept this far down the panel
const CAMERA_MIN_SPEED = 1;          // px a second: the least the view drifts up once the heap is at the line
const CAMERA_START_ZONE = 160;       // px below the line where that drift ramps up from nothing
const CAMERA_MAX_SPEED = 6;          // px a second at most, catching up with a tall heap
const CAMERA_GAIN = 0.05;            // share of the remaining distance closed each second
const FREEZE_BELOW = 150;            // px under the bottom edge where a resting body is frozen for good
const REMOVE_BELOW = 420;            // px under the bottom edge where a body is dropped from the world
const LAYER_MARGIN = 256;            // world px above and below the view kept in the baked layer
const SETTLED_SPEED = 0.35;
const SETTLE_AGE_MS = 1500;
const FRAME_MS = 1000 / 30;          // physics and drawing run at 30 fps (two 60 Hz physics steps a frame)
const BG_FADE_RATE = 0.6;            // share of the colour difference closed each second
const WALL = 200;
const TAP_GAP_MS = 500;              // taps cannot make things fall faster than this
const TYPE_FRACTION = 0.3;           // a caption is typed over this much of the wait for the next drop,
const UNTYPE_FROM = 0.68;            // and untyped from here on, to be gone a second before it
const DRAG_START = 12;               // px a finger moves before it has hold of a thing
const SWIPE_STRIP = STAGE - 72;      // drags that start below this belong to the OS (swipe up to close)

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default {
  id: 'infinite',
  name: 'Infinite Pixel Visualization',
  color: '#ffd84a',

  mount(root, os) {
    root.classList.add('inf');
    root.innerHTML =
      `<canvas class="inf-px" width="${STAGE}" height="${STAGE}"></canvas>
       <div class="inf-clock"></div>
       <div class="inf-cap inf-ghost" aria-hidden="true"></div>
       <div class="inf-cap"></div>
       <div class="inf-note"></div>`;
    const canvas = root.querySelector('.inf-px');
    const clockEl = root.querySelector('.inf-clock');
    const ghost = root.querySelector('.inf-ghost');
    const capEl = root.querySelector('.inf-cap:not(.inf-ghost)');
    const noteEl = root.querySelector('.inf-note');
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, STAGE, STAGE);

    let things = new Map();   // id -> thing
    let data = null;          // the snapshot, once read
    let open = false;
    let M = null;             // matter-js, loaded the first time the app is opened
    let world = null;         // the running heap (start()), or null until then

    const sprites = new Map();   // thing id -> its canvas, one px a cell
    const spriteOf = (thing) => {
      let s = sprites.get(thing.id);
      if (!s) sprites.set(thing.id, s = renderSprite(thing));
      return s;
    };

    // What the heap looked like when the app was last closed, or the snapshot's opening
    // heap: { floor, bg, bodies: [{ id, x, y, a, ox, oy, s (frozen), r (resting) }] } with
    // the top of the view at y = 0.
    function savedHeap() {
      const saved = os.store.get('heap', null);
      // A heap saved from an older snapshot may hold things that are no longer played:
      // taking them out would leave the rest resting on nothing, so it starts afresh.
      if (saved?.bodies?.length >= 4 && saved.bodies.every((b) => things.has(b.id))) return saved;
      const last = data.pile[data.pile.length - 1];
      return {
        floor: STAGE,
        bg: things.get(last?.id)?.background || '#000000',
        bodies: data.pile.filter((b) => things.has(b.id)).map((b) => ({ ...b, r: 1 })),
      };
    }

    // The picture of a heap with nothing running: what the home screen shows from boot.
    function paintStill(heap) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = heap.bg;
      ctx.fillRect(0, 0, STAGE, STAGE);
      ctx.imageSmoothingEnabled = false;
      for (const b of heap.bodies) {
        if (b.y > STAGE + 200) continue;
        drawSprite(ctx, spriteOf(things.get(b.id)), b);
      }
    }

    const ready = fetch(new URL('./data/things.json', import.meta.url))
      .then((reply) => { if (!reply.ok) throw new Error(reply.status); return reply.json(); })
      .then((json) => {
        data = json;
        things = new Map(json.things.map((t) => [t.id, t]));
        if (!things.size) throw new Error('empty');
        if (!world) { paintStill(savedHeap()); if (!os.isOpen()) os.picture?.(); }
        return true;
      })
      .catch(() => {
        noteEl.textContent = 'Nothing to drop yet. Run apps/infinite/tools/build-snapshot.mjs.';
        return false;
      });

    // ---- the running heap ----
    function start() {
      const { Engine, Composite, Bodies, Body, Sleeping, Constraint, Query } = M;
      const engine = Engine.create({ enableSleeping: true });
      engine.gravity.y = 1;
      const heap = savedHeap();
      const tall = 400000;
      const floor = Bodies.rectangle(STAGE / 2, heap.floor + WALL / 2, STAGE * 3, WALL, { isStatic: true, friction: 1 });
      const leftWall = Bodies.rectangle(-WALL / 2, 0, WALL, tall, { isStatic: true });
      const rightWall = Bodies.rectangle(STAGE + WALL / 2, 0, WALL, tall, { isStatic: true });
      Composite.add(engine.world, [floor, leftWall, rightWall]);

      let cameraY = 0;              // world y at the top of the panel; it only ever goes up
      let bg = hexToRgb(heap.bg);   // the ground's colour now, eased toward targetBg
      let targetBg = bg.slice();
      const pieces = new Set();     // the bodies in the world
      const rand = (a, b) => a + Math.random() * (b - a);

      function addPiece(thing, x, y, opts) {
        let body;
        try { body = makeBody(M, thing, x, y, opts); } catch { return null; }
        body.plugin.sprite = spriteOf(thing);
        body.plugin.bornAt = performance.now();
        pieces.add(body);
        Composite.add(engine.world, body);
        return body;
      }
      for (const b of heap.bodies) {
        const body = addPiece(things.get(b.id), b.x, b.y, { angle: b.a, isStatic: !!b.s });
        // It was at rest when it was saved: it stays exactly there until something hits it.
        if (body && b.r && !b.s) Sleeping.set(body, true);
      }

      const followWalls = () => {
        const y = cameraY + STAGE / 2;
        if (Math.abs(leftWall.position.y - y) < 10000) return;
        Body.setPosition(leftWall, { x: leftWall.position.x, y });
        Body.setPosition(rightWall, { x: rightWall.position.x, y });
      };
      const settled = (body) => body.isStatic || body.isSleeping ||
        (body.speed < SETTLED_SPEED && performance.now() - body.plugin.bornAt > SETTLE_AGE_MS);
      const pileTop = () => {
        let top = floor.bounds.min.y;
        for (const body of pieces) if (body !== grabbed && settled(body) && body.bounds.min.y < top) top = body.bounds.min.y;
        return top;
      };

      // ---- what falls next: every thing once, shuffled, then again ----
      let queue = [];
      let lastDropped = null;
      function nextThing() {
        if (!queue.length) {
          queue = [...things.values()];
          for (let i = queue.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [queue[i], queue[j]] = [queue[j], queue[i]];
          }
          if (queue.length > 1 && queue[queue.length - 1] === lastDropped) queue.reverse();
        }
        return lastDropped = queue.pop();
      }

      // ---- caption: typed out, held, untyped ----
      let cap = null;   // { text, from, typeMs, untypeAt, goneAt }
      let capShown = '';
      function wrapToLines(text) {
        // Break the text where the caption box will, so typing fills fixed lines.
        ghost.replaceChildren(...text.split(/\s+/).filter(Boolean).flatMap((word, i) => {
          const span = document.createElement('span');
          span.textContent = word;
          return i === 0 ? [span] : [document.createTextNode(' '), span];
        }));
        const lines = [];
        let current = [];
        let lastTop = null;
        for (const span of ghost.children) {
          if (lastTop !== null && span.offsetTop > lastTop) { lines.push(current.join(' ')); current = []; }
          current.push(span.textContent);
          lastTop = span.offsetTop;
        }
        if (current.length) lines.push(current.join(' '));
        return lines.join('\n');
      }
      function say(text, now, typeMs, untypeAt, goneAt) {
        cap = text ? { text: wrapToLines(text), from: now, typeMs, untypeAt, goneAt } : null;
      }
      function captionAt(now) {
        if (!cap) return '';
        const n = cap.text.length;
        if (now >= cap.goneAt) return '';
        if (now >= cap.untypeAt) return cap.text.slice(0, Math.ceil((1 - (now - cap.untypeAt) / (cap.goneAt - cap.untypeAt)) * n));
        return cap.text.slice(0, Math.min(n, Math.floor(((now - cap.from) / cap.typeMs) * n)));
      }

      // ---- drops ----
      const intervalMs = DROP_S * 1000;
      let nextDropAt = 0;
      let lastTapDrop = 0;
      let dropped = false;   // whether anything has fallen since the app was opened: until then there is no clock
      function drop(now) {
        const thing = nextThing();
        const w = thing.w * CELL, h = thing.h * CELL;
        const margin = Math.min(STAGE / 2 - 10, w / 2 + 24);
        const body = addPiece(thing, rand(margin, STAGE - margin), cameraY - h - 40, { angle: rand(-0.4, 0.4) });
        if (body) Body.setAngularVelocity(body, rand(-0.04, 0.04));
        nextDropAt = now + intervalMs;
        dropped = true;
        targetBg = hexToRgb(thing.background);
        say(thing.note, now, TYPE_FRACTION * intervalMs,
          now + UNTYPE_FROM * intervalMs, now + Math.max(intervalMs - 1000, intervalMs * 0.7));
      }

      // ---- drawing ----
      // Resting sprites are baked once into a layer that covers the view and a margin, so a
      // frame is that one picture plus whatever is still moving.
      const layer = document.createElement('canvas');
      layer.width = STAGE;
      layer.height = STAGE + LAYER_MARGIN * 2;
      const layerCtx = layer.getContext('2d');
      let layerTop = 0;
      let layerValid = false;
      const baked = new Map();   // body -> the pose it was baked in
      const pose = { x: 0, y: 0, a: 0, ox: 0, oy: 0 };
      const poseOf = (body) => {
        pose.x = body.position.x; pose.y = body.position.y; pose.a = body.angle;
        pose.ox = body.plugin.offset.x; pose.oy = body.plugin.offset.y;
        return pose;
      };
      const atRest = (body) => body.isStatic || body.isSleeping;
      const bake = (body) => {
        drawSprite(layerCtx, body.plugin.sprite, poseOf(body));
        baked.set(body, { x: body.position.x, y: body.position.y, a: body.angle });
      };
      function rebuildLayer() {
        layerTop = Math.round(cameraY) - LAYER_MARGIN;
        layerCtx.setTransform(1, 0, 0, 1, 0, 0);
        layerCtx.clearRect(0, 0, layer.width, layer.height);
        layerCtx.imageSmoothingEnabled = false;
        layerCtx.setTransform(1, 0, 0, 1, 0, -layerTop);
        baked.clear();
        for (const body of pieces) {
          if (atRest(body) && body.bounds.max.y >= layerTop && body.bounds.min.y <= layerTop + layer.height) bake(body);
        }
        layerValid = true;
      }

      let drawnCam = null;
      let drawnBg = '';
      const live = [];
      function render(force) {
        // The view drifts slowly: on whole pixels it would step a pixel every so often, which
        // reads as a stutter. So it moves in quarter pixels, the resting layer drawn smoothed
        // while it is between pixels (and hard-edged again whenever it lands on one).
        const cam = Math.round(cameraY * 4) / 4;
        if (!layerValid || cam < layerTop + 32 || cam + STAGE > layerTop + layer.height - 32) rebuildLayer();
        let changed = false;
        for (const body of pieces) {
          const was = baked.get(body);
          if (was) {
            if (!atRest(body) && (Math.abs(body.position.x - was.x) > 0.25 || Math.abs(body.position.y - was.y) > 0.25 || Math.abs(body.angle - was.a) > 0.005)) {
              rebuildLayer();   // a resting thing was knocked: it is drawn live again
              changed = true;
              break;
            }
          } else if (atRest(body) && body.bounds.max.y >= layerTop) {
            layerCtx.setTransform(1, 0, 0, 1, 0, -layerTop);
            bake(body);
            changed = true;
          }
        }
        live.length = 0;
        for (const body of pieces) {
          if (baked.has(body)) continue;
          if (body.bounds.max.y < cam - 50 || body.bounds.min.y > cam + STAGE + 50) continue;
          live.push(body);
        }
        const colour = `rgb(${Math.round(bg[0])},${Math.round(bg[1])},${Math.round(bg[2])})`;
        if (!force && !changed && !live.length && cam === drawnCam && colour === drawnBg) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = colour;
        ctx.fillRect(0, 0, STAGE, STAGE);
        ctx.imageSmoothingEnabled = cam % 1 !== 0;
        ctx.drawImage(layer, 0, layerTop - cam);
        ctx.imageSmoothingEnabled = false;
        ctx.setTransform(1, 0, 0, 1, 0, -cam);
        for (const body of live) drawSprite(ctx, body.plugin.sprite, poseOf(body));
        drawnCam = cam;
        drawnBg = colour;
      }

      // ---- the finger ----
      let touch = null;      // { id, x, y, at, body, moved }
      let grabbed = null;    // the body in hand
      let hold = null;       // the constraint that carries it
      const point = (e) => {
        const box = root.getBoundingClientRect();
        return { x: ((e.clientX - box.left) / box.width) * STAGE, y: ((e.clientY - box.top) / box.height) * STAGE };
      };
      // The thing under a finger: the one it is on, or failing that the nearest within reach.
      function bodyAt(p) {
        const at = { x: p.x, y: p.y + cameraY };
        const hit = Query.point([...pieces], at);
        if (hit.length) return hit[hit.length - 1];
        let best = null, bestD = 28;
        for (const body of pieces) {
          const b = body.bounds;
          const dx = Math.max(b.min.x - at.x, 0, at.x - b.max.x);
          const dy = Math.max(b.min.y - at.y, 0, at.y - b.max.y);
          const d = Math.hypot(dx, dy);
          if (d < bestD) { best = body; bestD = d; }
        }
        return best;
      }
      const reach = (p) => ({
        x: Math.max(10, Math.min(STAGE - 10, p.x)),
        y: Math.max(-60, Math.min(STAGE - 10, p.y)) + cameraY,
      });
      function letGo() {
        if (hold) Composite.remove(engine.world, hold);
        if (grabbed) {
          const v = grabbed.velocity, speed = Math.hypot(v.x, v.y);
          if (speed > 28) Body.setVelocity(grabbed, { x: (v.x / speed) * 28, y: (v.y / speed) * 28 });   // never through a wall
          grabbed.plugin.bornAt = performance.now();
        }
        hold = grabbed = null;
      }
      function down(e) {
        if (!e.isPrimary || touch) return;
        try { root.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
        const p = point(e);
        touch = { id: e.pointerId, x: p.x, y: p.y, at: performance.now(), body: bodyAt(p), moved: false };
      }
      function move(e) {
        if (!touch || e.pointerId !== touch.id) return;
        const p = point(e);
        if (!touch.moved && Math.hypot(p.x - touch.x, p.y - touch.y) > DRAG_START) {
          touch.moved = true;
          const body = touch.body;
          if (body && !body.isStatic && touch.y < SWIPE_STRIP) {
            const at = reach({ x: touch.x, y: touch.y });
            Sleeping.set(body, false);
            grabbed = body;
            hold = Constraint.create({
              pointA: at,
              bodyB: body,
              pointB: { x: at.x - body.position.x, y: at.y - body.position.y },
              length: 0.01,
              stiffness: 0.12,
              damping: 0.05,
            });
            hold.angleB = body.angle;
            Composite.add(engine.world, hold);
          }
        }
        if (hold) hold.pointA = reach(p);
      }
      function up(e, cancelled) {
        if (!touch || e.pointerId !== touch.id) return;
        const was = touch;
        touch = null;
        letGo();
        const now = performance.now();
        if (cancelled || was.moved || now - was.at > 600) return;
        // A tap anywhere, on a thing or on the open air: the next thing falls now.
        if (now - lastTapDrop > TAP_GAP_MS) {
          lastTapDrop = now;
          drop(now);
        }
      }
      const onUp = (e) => up(e, false);
      const onCancel = (e) => up(e, true);
      root.addEventListener('pointerdown', down);
      root.addEventListener('pointermove', move);
      root.addEventListener('pointerup', onUp);
      root.addEventListener('pointercancel', onCancel);

      // ---- the frame ----
      let raf = 0;
      let lastTick = 0;
      let lastFrame = 0;
      let clockShown = '';
      function frame(now) {
        raf = requestAnimationFrame(frame);
        if (now - lastTick < FRAME_MS - 1) return;
        const dt = Math.min(0.1, (now - lastFrame) / 1000);
        lastFrame = lastTick = now;

        if (now >= nextDropAt) drop(now);

        // With every thing asleep or frozen nothing can move until the next drop.
        let awake = !!grabbed;
        if (!awake) for (const body of pieces) if (!body.isStatic && !body.isSleeping) { awake = true; break; }
        if (awake) {
          if (grabbed) Sleeping.set(grabbed, false);
          Engine.update(engine, 1000 / 60);
          Engine.update(engine, 1000 / 60);
        }

        const k = 1 - Math.exp(-BG_FADE_RATE * dt);
        for (let i = 0; i < 3; i++) bg[i] += (targetBg[i] - bg[i]) * k;

        // The view holds still while the heap is low, then drifts up to keep its top at the line.
        const top = pileTop();
        const rise = Math.min(1, Math.max(0, (HEAP_LINE + CAMERA_START_ZONE - (top - cameraY)) / CAMERA_START_ZONE));
        const gap = Math.max(0, cameraY - (top - HEAP_LINE));
        cameraY -= Math.max(CAMERA_MIN_SPEED * rise, Math.min(CAMERA_MAX_SPEED, gap * CAMERA_GAIN)) * dt;
        followWalls();

        // Freeze resting things that have gone off the bottom; forget those far below.
        const bottom = cameraY + STAGE;
        for (const body of pieces) {
          if (body.bounds.min.y > bottom + REMOVE_BELOW) {
            Composite.remove(engine.world, body);
            pieces.delete(body);
            baked.delete(body);
          } else if (!body.isStatic && body !== grabbed && body.bounds.min.y > bottom + FREEZE_BELOW && settled(body)) {
            Body.setStatic(body, true);
          }
        }

        render(false);

        const text = dropped ? clock(Math.ceil(Math.max(0, nextDropAt - now) / 1000)) : '';
        // Each character in a cell of its own width class (Silkscreen's 1 is narrower than its
        // other digits), so the clock does not shift as it counts.
        if (text !== clockShown) {
          clockShown = text;
          clockEl.innerHTML = [...text].map((ch) => `<span${ch === ':' ? ' class="c"' : ''}>${ch}</span>`).join('');
        }
        const caption = captionAt(now);
        if (caption !== capShown) capEl.textContent = capShown = caption;
      }

      // The heap as it is, for the next time the app is opened (and across restarts).
      function save() {
        const round = (n, to) => Math.round(n * to) / to;
        const bodies = [];
        for (const body of pieces) {
          bodies.push({
            id: body.plugin.thing.id,
            x: round(body.position.x, 10),
            y: round(body.position.y - cameraY, 10),
            a: round(body.angle, 1000),
            ox: round(body.plugin.offset.x, 100),
            oy: round(body.plugin.offset.y, 100),
            s: body.isStatic ? 1 : 0,
            r: atRest(body) ? 1 : 0,
          });
        }
        os.store.set('heap', {
          floor: round(floor.bounds.min.y - cameraY, 10),
          bg: `#${targetBg.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`,
          bodies,
        });
      }

      return {
        run() {
          const now = performance.now();
          lastFrame = now;
          lastTick = 0;
          nextDropAt = now + 1200;   // the first thing falls as the window lands
          cap = null;
          dropped = false;
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(frame);
        },
        stop() {
          cancelAnimationFrame(raf);
          raf = 0;
          touch = null;
          letGo();
          save();
          // Left as it is for the home screen's picture, without a half-typed caption.
          capEl.textContent = capShown = '';
          clockEl.textContent = clockShown = '';
          render(true);
        },
      };
    }

    return {
      async show() {
        open = true;
        if (!world) {
          const [ok, matter] = await Promise.all([
            ready,
            M || import('./lib/matter.js').then((m) => m.default).catch(() => null),
            document.fonts.load('32px Silkscreen').catch(() => null),
          ]);
          if (world) { if (open) world.run(); return; }   // opened twice while loading
          if (!ok) return;
          if (!matter) { noteEl.textContent = 'The heap could not be loaded.'; return; }
          M = matter;
          world = start();
        }
        if (open) world.run();
      },
      hide() {
        open = false;
        world?.stop();
      },
    };
  },
};
