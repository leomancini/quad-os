// Sprites and their rigid bodies: ported from the Infinite Pixel Machine's shared/canvas.js
// and src/pile.js. Used by the app and by tools/build-snapshot.mjs (which runs in Node, so
// nothing here but renderSprite touches the DOM, and Matter is passed in).
export const STAGE = 720;      // the world is as wide as the panel; one world unit is one panel px
export const CELL = 5;         // a sprite cell is this many px on screen, as on the original display
export const MAX_SPRITE = 96;  // most cells a sprite may be wide or tall
const TRANSPARENT = '.';

// A raw drawing from the model, made safe to draw: palette checked, rows trimmed to the
// pixels, caption tidied. Null if there is nothing to draw.
export function normalizeItem(raw) {
  if (!raw || !Array.isArray(raw.rows) || !raw.palette) return null;
  const entries = Array.isArray(raw.palette)
    ? raw.palette.map((e) => [e?.char, e?.color])
    : Object.entries(raw.palette);
  const palette = {};
  for (const [char, color] of entries) {
    if (typeof char !== 'string' || typeof color !== 'string') continue;
    const ch = char.trim()[0];
    const hex = color.trim();
    if (!ch || ch === TRANSPARENT || !/^#[0-9a-fA-F]{6}$/.test(hex)) continue;
    palette[ch] = hex.toLowerCase();
  }

  let rows = raw.rows.filter((r) => typeof r === 'string').slice(0, MAX_SPRITE).map((r) => r.slice(0, MAX_SPRITE));
  const opaque = (ch) => !!palette[ch];
  while (rows.length && ![...rows[0]].some(opaque)) rows.shift();
  while (rows.length && ![...rows[rows.length - 1]].some(opaque)) rows.pop();
  if (!rows.length) return null;
  const w0 = Math.max(...rows.map((r) => r.length));
  rows = rows.map((r) => r.padEnd(w0, TRANSPARENT));
  let left = 0;
  while (left < w0 && !rows.some((r) => opaque(r[left]))) left++;
  let right = w0;
  while (right > left && !rows.some((r) => opaque(r[right - 1]))) right--;
  rows = rows.map((r) => r.slice(left, right));
  if (right - left === 0) return null;

  const bg = typeof raw.background === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.background.trim())
    ? raw.background.trim().toLowerCase()
    : '#000000';
  return {
    source: typeof raw.source === 'string' ? raw.source : null,
    background: bg,
    name: String(raw.name || 'something').slice(0, 60),
    note: String(raw.note || '')
      .replace(/[^\x20-\x7E\u00A0-\u024F\u2010-\u2027]+/g, '')   // the display font is Latin only
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim()
      .replace(/^(a|an|the)\s+/i, '')
      .replace(/^[a-z]/, (c) => c.toUpperCase())
      .replace(/[.\s]+$/, '')
      .slice(0, 90),
    w: right - left,
    h: rows.length,
    palette,
    rows,
  };
}

// A sprite as a canvas, one pixel per cell; it is scaled up by CELL when drawn.
export function renderSprite(item) {
  const canvas = document.createElement('canvas');
  canvas.width = item.w;
  canvas.height = item.h;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(item.w, item.h);
  const data = image.data;
  const colors = {};
  for (const ch of Object.keys(item.palette)) {
    const n = parseInt(item.palette[ch].slice(1), 16);
    colors[ch] = [n >> 16, (n >> 8) & 0xff, n & 0xff];
  }
  for (let r = 0; r < item.h && r < item.rows.length; r++) {
    const row = item.rows[r];
    for (let c = 0; c < item.w && c < row.length; c++) {
      const rgb = colors[row[c]];
      if (!rgb) continue;
      const i = (r * item.w + c) * 4;
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Convex hull of the opaque cells, in sprite px. Only the first and last opaque cell of a
// row can touch the hull, so only their corners are fed to it.
function hullOf(M, item) {
  const points = [];
  for (let r = 0; r < item.rows.length; r++) {
    const row = item.rows[r];
    let first = -1;
    let last = -1;
    for (let c = 0; c < row.length; c++) {
      if (!item.palette[row[c]]) continue;
      if (first < 0) first = c;
      last = c;
    }
    if (first < 0) continue;
    const x0 = first * CELL, x1 = (last + 1) * CELL, y0 = r * CELL;
    points.push({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y0 + CELL }, { x: x1, y: y0 + CELL });
  }
  return M.Vertices.hull(points);
}

// The rigid body of a thing. body.plugin carries the thing and `offset`, the sprite's top
// left corner measured from the body's centre of mass.
export function makeBody(M, thing, x, y, { angle = 0, isStatic = false } = {}) {
  const hull = hullOf(M, thing);
  const centre = M.Vertices.centre(hull);
  const body = M.Bodies.fromVertices(x, y, [hull], {
    isStatic,
    angle,
    friction: 0.8,
    frictionStatic: 1,
    restitution: 0.05,
    density: 0.002,
    sleepThreshold: 60,
  });
  body.plugin.thing = thing;
  body.plugin.offset = { x: -centre.x, y: -centre.y };
  if (angle) M.Body.setAngle(body, angle);
  return body;
}

// Draw a sprite where its body is: `pose` is { x, y, a (angle), ox, oy (the offset) }.
// k is world units to canvas px; places snap to whole px so a resting sprite is always
// sampled the same way. Image smoothing must be off.
export function drawSprite(ctx, sprite, pose, k = 1) {
  ctx.save();
  ctx.translate(Math.round(pose.x * k) / k, Math.round(pose.y * k) / k);
  ctx.rotate(pose.a);
  ctx.drawImage(sprite, pose.ox, pose.oy, sprite.width * CELL, sprite.height * CELL);
  ctx.restore();
}
