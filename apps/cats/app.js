// Cats: something small that moves, for a cat to watch and paw at. One thing to a page, each
// moving the way the real one does: a koi that glides and turns, a ladybird and a mouse that
// run and then creep, a laser dot that darts, and a Mac pointer that someone seems to be moving.
// Nothing ever stops dead (a still picture is nothing to a cat): between its runs a thing
// slows right down and keeps going.
// Swipe sideways for the next one. A paw that lands near the thing sends it off in a hurry.
//
// A paw is not a finger: it would step through the pages on every swat at a side, so here a
// tap on a side does nothing unless tapping is the only way to step (Settings > Navigation).
// Everything is drawn on one canvas, and only while the app is open.

import { nav, navMode } from '../lib/nav.js';

const SIZE = 720;
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));   // the short way round
const far = (a, p) => Math.hypot(p.x - a.x, p.y - a.y);

// Somewhere to go: inside the panel, or (now and then, for the ones that can leave) just off it.
function somewhere(off = 0) {
  if (Math.random() < off) {
    const side = Math.floor(rand(0, 4)), along = rand(60, SIZE - 60), out = 110;
    return [{ x: -out, y: along }, { x: SIZE + out, y: along }, { x: along, y: -out }, { x: along, y: SIZE + out }][side];
  }
  return { x: rand(90, SIZE - 90), y: rand(90, SIZE - 90) };
}
// A point well away from p, on the far side of a.
function awayFrom(a, p, dist = 420) {
  const dir = Math.atan2(a.y - p.y, a.x - p.x) + rand(-0.6, 0.6);
  return { x: clamp(a.x + Math.cos(dir) * dist, 70, SIZE - 70), y: clamp(a.y + Math.sin(dir) * dist, 70, SIZE - 70) };
}
// Turn towards the target at no more than `turn` rad/s and move at the speed it has.
function steer(a, dt, turn) {
  a.heading += clamp(turnTo(a.heading, Math.atan2(a.to.y - a.y, a.to.x - a.x)), -turn * dt, turn * dt);
  a.x += Math.cos(a.heading) * a.speed * dt;
  a.y += Math.sin(a.heading) * a.speed * dt;
  a.phase += a.speed * dt;
}
const walker = () => ({ x: rand(200, 520), y: rand(200, 520), heading: rand(0, TAU), speed: 0, phase: 0, to: somewhere(), wait: 0, rush: 0 });

// Something that runs and then creeps (a ladybird, a mouse): `run` px/s for a while towards
// somewhere, then a slow crawl towards a spot nearby for a while. It never stands still.
const CREEP = 0.09;   // of its running speed
function runAndStop(a, dt, { run, turn, runFor, stopFor, off }) {
  a.rush = Math.max(0, a.rush - dt);
  a.wait -= dt;
  if (a.going) {
    const want = a.rush ? run * 1.7 : run;
    a.speed += (want - a.speed) * Math.min(1, dt * 12);
    steer(a, dt, a.rush ? turn * 2 : turn);
    if (far(a, a.to) < 40 || (a.wait <= 0 && !a.rush)) {
      a.going = false;
      a.wait = rand(...stopFor);
      // Having left the panel, it is out of sight a little longer, then comes back in.
      if (a.x < 0 || a.x > SIZE || a.y < 0 || a.y > SIZE) a.wait = rand(0.6, 2.2);
      // Where it crawls to meanwhile: a little way off, and inside the panel.
      a.to = { x: clamp(a.x + rand(-130, 130), 60, SIZE - 60), y: clamp(a.y + rand(-130, 130), 60, SIZE - 60) };
    }
  } else {
    a.speed += (run * CREEP - a.speed) * Math.min(1, dt * 9);   // quick to slow, as it was quick to go
    steer(a, dt, turn * 0.35);
    if (far(a, a.to) < 30) a.to = { x: clamp(a.x + rand(-130, 130), 60, SIZE - 60), y: clamp(a.y + rand(-130, 130), 60, SIZE - 60) };
    if (a.wait <= 0) { a.going = true; a.to = somewhere(off); a.wait = rand(...runFor); }
  }
}
function startle(a, p, within = 260) {
  if (far(a, p) > within) return;
  a.to = awayFrom(a, p);
  a.going = true;
  a.rush = 0.7;
  a.wait = 1;
}

const SCENES = [
  {
    name: 'Koi',
    make: walker,
    step(a, dt) {
      a.rush = Math.max(0, a.rush - dt);
      const want = a.rush ? 520 : 170 + 60 * Math.sin(a.phase / 400);
      a.speed += (want - a.speed) * Math.min(1, dt * (a.rush ? 10 : 2));
      steer(a, dt, a.rush ? 6 : 1.8);
      if (far(a, a.to) < 70) a.to = somewhere();
    },
    flee(a, p) { if (far(a, p) < 280) { a.to = awayFrom(a, p); a.rush = 0.8; } },
    ground(c) {
      const g = c.createRadialGradient(360, 300, 60, 360, 360, 560);
      g.addColorStop(0, '#1b6f8f');
      g.addColorStop(1, '#083247');
      c.fillStyle = g;
      c.fillRect(0, 0, SIZE, SIZE);
    },
    draw(c, a) {
      const wag = Math.sin(a.phase / 14);
      c.translate(a.x, a.y);
      c.rotate(a.heading + wag * 0.06);
      c.scale(1.5, 1.5);
      // tail, swinging from the back of the body
      c.save();
      c.translate(-40, 0);
      c.rotate(wag * 0.55);
      c.fillStyle = '#ffb347';
      c.beginPath(); c.moveTo(6, 0); c.quadraticCurveTo(-22, -6, -46, -24); c.quadraticCurveTo(-34, 0, -46, 24); c.quadraticCurveTo(-22, 6, 6, 0); c.fill();
      c.restore();
      // side fins
      c.fillStyle = '#ffb347';
      for (const s of [-1, 1]) {
        c.beginPath(); c.ellipse(14, s * 20, 15, 7, s * (0.9 + wag * 0.15), 0, TAU); c.fill();
      }
      // body, with its white patches
      c.fillStyle = '#ff7a1a';
      c.beginPath(); c.ellipse(0, 0, 48, 19, 0, 0, TAU); c.fill();
      c.save();
      c.clip();
      c.fillStyle = '#fff6ea';
      c.beginPath(); c.ellipse(-12, -6, 16, 12, 0.4, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(26, 8, 12, 9, -0.3, 0, TAU); c.fill();
      c.restore();
      c.fillStyle = '#10151a';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(36, s * 10, 3.2, 0, TAU); c.fill(); }
    },
  },
  {
    name: 'Ladybird',
    make: walker,
    step: (a, dt) => runAndStop(a, dt, { run: 330, turn: 5, runFor: [0.4, 1.6], stopFor: [0.3, 1.8], off: 0.12 }),
    flee: startle,
    ground(c) { c.fillStyle = '#d6e8a6'; c.fillRect(0, 0, SIZE, SIZE); },
    draw(c, a) {
      c.translate(a.x, a.y);
      c.rotate(a.heading);
      c.scale(1.5, 1.5);
      // six legs, stepping in threes
      c.strokeStyle = '#14110f';
      c.lineWidth = 3.4;
      c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const s = i < 3 ? -1 : 1, k = i % 3, swing = Math.sin(a.phase / 7 + (i % 2 ? Math.PI : 0)) * 6;
        c.beginPath(); c.moveTo(12 - k * 12, s * 14); c.lineTo(18 - k * 14 + swing, s * 32); c.stroke();
      }
      c.fillStyle = '#14110f';
      c.beginPath(); c.arc(22, 0, 13, 0, TAU); c.fill();   // head
      c.lineWidth = 2.4;
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(30, s * 5); c.quadraticCurveTo(42, s * 8, 44, s * 16); c.stroke(); }
      c.fillStyle = '#e02b1d';
      c.beginPath(); c.ellipse(-2, 0, 27, 24, 0, 0, TAU); c.fill();   // wing cases
      c.strokeStyle = '#14110f';
      c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(-29, 0); c.lineTo(24, 0); c.stroke();
      c.fillStyle = '#14110f';
      for (const [x, y, r] of [[8, 11, 5], [8, -11, 5], [-8, 14, 5.5], [-8, -14, 5.5], [-20, 7, 4], [-20, -7, 4]]) {
        c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      }
    },
  },
  {
    name: 'Mouse',
    make: walker,
    step: (a, dt) => runAndStop(a, dt, { run: 470, turn: 4.5, runFor: [0.5, 2.2], stopFor: [0.25, 1.4], off: 0.3 }),
    flee: startle,
    ground(c) { c.fillStyle = '#ead9b8'; c.fillRect(0, 0, SIZE, SIZE); },
    draw(c, a) {
      c.translate(a.x, a.y);
      c.rotate(a.heading);
      c.scale(1.5, 1.5);
      // tail, trailing in a wave that runs faster as it does
      c.strokeStyle = '#d9929c';
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-30, 0);
      for (let i = 1; i <= 12; i++) c.lineTo(-30 - i * 5.5, Math.sin(a.phase / 16 - i * 0.55) * (2 + i * 0.9));
      c.stroke();
      c.fillStyle = '#6b6b70';
      c.beginPath(); c.ellipse(-6, 0, 30, 19, 0, 0, TAU); c.fill();                    // body
      c.beginPath(); c.moveTo(14, -15); c.quadraticCurveTo(44, -6, 50, 0); c.quadraticCurveTo(44, 6, 14, 15); c.fill();   // head
      c.fillStyle = '#8a8a90';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(16, s * 14, 9, 0, TAU); c.fill(); }   // ears
      c.fillStyle = '#d9929c';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(16, s * 14, 5, 0, TAU); c.fill(); }
      c.beginPath(); c.arc(50, 0, 3.4, 0, TAU); c.fill();                              // nose
      c.fillStyle = '#111';
      for (const s of [-1, 1]) { c.beginPath(); c.arc(36, s * 6, 2.4, 0, TAU); c.fill(); }
    },
  },
  {
    name: 'Laser',
    make: () => ({ x: 360, y: 360, to: { x: 360, y: 360 }, wait: 0.5, phase: 0, drift: 0, trail: [] }),
    // It darts to a spot, trembles and slides slowly on from there as a held pointer does,
    // and darts again.
    step(a, dt) {
      a.phase += dt;
      a.wait -= dt;
      if (a.wait <= 0) { a.to = somewhere(0.08); a.wait = rand(0.25, 1.5); a.drift = rand(0, TAU); }
      a.to.x += Math.cos(a.drift) * 34 * dt;
      a.to.y += Math.sin(a.drift) * 34 * dt;
      const k = Math.min(1, dt * 14);
      a.x += (a.to.x + Math.sin(a.phase * 23) * 3 - a.x) * k;
      a.y += (a.to.y + Math.cos(a.phase * 19) * 3 - a.y) * k;
      a.trail.push([a.x, a.y]);
      if (a.trail.length > 9) a.trail.shift();
    },
    flee(a, p) { if (far(a, p) < 220) { a.to = awayFrom(a, p, 460); a.wait = rand(0.3, 0.8); } },
    ground(c) { c.fillStyle = '#060606'; c.fillRect(0, 0, SIZE, SIZE); },
    draw(c, a) {
      a.trail.forEach(([x, y], i) => {
        c.fillStyle = `rgba(255, 40, 30, ${0.05 * (i + 1)})`;
        c.beginPath(); c.arc(x, y, 9, 0, TAU); c.fill();
      });
      const g = c.createRadialGradient(a.x, a.y, 2, a.x, a.y, 46);
      g.addColorStop(0, 'rgba(255, 60, 40, .9)');
      g.addColorStop(0.3, 'rgba(255, 30, 20, .35)');
      g.addColorStop(1, 'rgba(255, 0, 0, 0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(a.x, a.y, 46, 0, TAU); c.fill();
      c.fillStyle = '#fff3ee';
      c.beginPath(); c.arc(a.x, a.y, 6, 0, TAU); c.fill();
    },
  },
  {
    name: 'Pointer',
    make: () => ({ x: 300, y: 300, from: { x: 300, y: 300 }, to: { x: 300, y: 300 }, t: 1, dur: 1, wait: 0.6, drift: 0 }),
    // Moved as a hand moves a mouse: off the mark slowly, quick in the middle, slowing into
    // place; then it only edges along for a while (a hand resting on the mouse), and now and
    // then makes just a small move nearby.
    step(a, dt) {
      if (a.t < 1) {
        a.t = Math.min(1, a.t + dt / a.dur);
        const k = a.t * a.t * a.t * (a.t * (6 * a.t - 15) + 10);
        a.x = a.from.x + (a.to.x - a.from.x) * k;
        a.y = a.from.y + (a.to.y - a.from.y) * k;
        if (a.t === 1) a.drift = rand(0, TAU);
        return;
      }
      a.wait -= dt;
      if (a.wait > 0) {
        // At an edge it turns back in, so it is never held still against one.
        const x = a.x + Math.cos(a.drift) * 22 * dt, y = a.y + Math.sin(a.drift) * 22 * dt;
        if (x < 20 || x > SIZE - 60) a.drift = Math.PI - a.drift;
        else if (y < 20 || y > SIZE - 80) a.drift = -a.drift;
        else { a.x = x; a.y = y; }
        return;
      }
      const near = Math.random() < 0.3;
      const to = near ? { x: clamp(a.x + rand(-90, 90), 20, SIZE - 60), y: clamp(a.y + rand(-90, 90), 20, SIZE - 80) }
        : { x: rand(30, SIZE - 80), y: rand(30, SIZE - 100) };
      this.move(a, to, near ? rand(0.25, 0.5) : rand(0.5, 1.3));
      a.wait = rand(0.3, 1.6);
    },
    move(a, to, dur) { a.from = { x: a.x, y: a.y }; a.to = to; a.t = 0; a.dur = dur; },
    flee(a, p) {
      if (far(a, p) > 240) return;
      const to = awayFrom(a, p, 440);
      this.move(a, { x: clamp(to.x, 30, SIZE - 80), y: clamp(to.y, 30, SIZE - 100) }, 0.22);
      a.wait = rand(0.4, 1);
    },
    ground(c) { c.fillStyle = '#d7d9de'; c.fillRect(0, 0, SIZE, SIZE); },
    draw(c, a) {
      c.translate(a.x, a.y);   // the tip is the point
      c.scale(3.4, 3.4);
      c.beginPath();
      c.moveTo(0, 0); c.lineTo(0, 17); c.lineTo(4.2, 13.2); c.lineTo(7, 19.8); c.lineTo(9.6, 18.7); c.lineTo(6.8, 12.2); c.lineTo(12.2, 12.2);
      c.closePath();
      c.shadowColor = 'rgba(0, 0, 0, .35)';
      c.shadowBlur = 8;
      c.shadowOffsetY = 3;
      c.lineJoin = 'round';
      c.lineWidth = 2.2;
      c.strokeStyle = '#fff';
      c.stroke();
      c.shadowColor = 'transparent';
      c.fillStyle = '#000';
      c.fill();
    },
  },
];

export default {
  id: 'cats',
  name: 'Cat Toy',
  color: '#ff7a1a',   // the koi

  mount(root, os) {
    root.innerHTML = `<div class="ct"><div class="ct-page"><canvas width="${SIZE}" height="${SIZE}"></canvas></div></div>`;
    const el = root.firstChild;
    const c = el.querySelector('canvas').getContext('2d');
    const wrap = (i) => ((i % SCENES.length) + SCENES.length) % SCENES.length;
    let at = wrap(Number(os.store.get('at', 0)) || 0);
    let thing = SCENES[at].make();
    let frame = 0, last = 0;

    function draw() {
      const scene = SCENES[at];
      c.setTransform(1, 0, 0, 1, 0, 0);
      scene.ground(c);
      c.save();
      scene.draw(c, thing);
      c.restore();
    }
    function tick(now) {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000 || 0);   // a stall is not a leap
      last = now;
      SCENES[at].step(thing, dt);
      draw();
    }

    nav(el, os, {
      slide: el.firstChild,   // the page that slides
      // No side taps for a paw, unless tapping is the only way to step.
      side: (p) => (navMode.get() !== 'tap' ? 0 : p.x < SIZE / 4 ? -1 : p.x > SIZE * 3 / 4 ? 1 : 0),
      go(dir) {
        at = wrap(at + dir);
        os.store.set('at', at);
        thing = SCENES[at].make();
        draw();
      },
      // A paw coming down near the thing sends it off; so does a tap.
      down(e, p) { SCENES[at].flee(thing, p); },
    });

    draw();   // something for the home screen's picture before it is first opened
    return {
      show() { last = performance.now(); cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); },
      hide() { cancelAnimationFrame(frame); },
    };
  },
};
