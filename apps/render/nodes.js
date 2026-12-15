// Nodes that are one fragment shader each (sources, effects, mix, colorize), the signal
// nodes, and the output. A shader node's `glsl` defines `vec4 node(vec2 uv)`; its params
// arrive as u_<key> and its picture inputs as i_<key> with has_<key>.
import { clamp, hash, num, pick, flag } from './glsl.js';

const SRC = { key: 'src', type: 'field' };
const MAP = { key: 'map', type: 'field' };

const pattern = {
  type: 'pattern',
  inputs: [],
  output: 'field',
  params: [
    pick('kind', 'ridge', ['linear', 'ridge', 'radial', 'rings', 'conic', 'stripes', 'checker', 'dots']),
    num('angle', -180, 180, -90, true),
    num('repeat', 1, 32, 1),
    num('offset', 0, 1, 0, true),
    num('soft', 0, 1, 0),
  ],
  glsl: `
// A square wave, 0 or 1, with period 1 and an antialiased edge.
float square(float x, float soft) {
  float s = sin(TAU * x);
  float e = max(fwidth(s) * 0.75, soft) + 1e-5;
  return smoothstep(-e, e, s);
}
vec4 node(vec2 uv) {
  vec2 p = (uv - 0.5) * uAspect;
  float a = radians(u_angle);
  vec2 dir = vec2(cos(a), sin(a));
  // 0..1 spans the frame along the direction, corner to corner.
  float extent = abs(dir.x) * uAspect.x + abs(dir.y) * uAspect.y;
  float t = dot(p, dir) / extent + 0.5;
  float t2 = dot(p, vec2(-dir.y, dir.x)) / extent + 0.5;
  float s = t * u_repeat + u_offset;
  float s2 = t2 * u_repeat;
  float r = length(p) * 2.0;
  bool plain = u_repeat <= 1.0 && u_offset == 0.0;
  float v;
  if (u_kind == 0) {
    v = plain ? clamp(t, 0.0, 1.0) : fract(s);
  } else if (u_kind == 1) {
    v = 1.0 - abs(2.0 * fract(s) - 1.0);
  } else if (u_kind == 2) {
    v = plain ? 1.0 - clamp(r, 0.0, 1.0) : 1.0 - abs(2.0 * fract(0.5 * r * u_repeat - u_offset + 0.5) - 1.0);
  } else if (u_kind == 3) {
    v = 0.5 + 0.5 * cos(TAU * (r * u_repeat - u_offset));
  } else if (u_kind == 4) {
    v = fract((atan(p.y, p.x) - a) / TAU * u_repeat + u_offset);
  } else if (u_kind == 5) {
    v = square(s, u_soft);
  } else if (u_kind == 6) {
    float x = square(s * 0.5, u_soft);
    float y = square(s2 * 0.5, u_soft);
    v = x + y - 2.0 * x * y;
  } else {
    float d = length(fract(vec2(s, s2)) - 0.5);
    float e = fwidth(d) * 0.75 + u_soft * 0.2 + 1e-5;
    v = 1.0 - smoothstep(0.3 - e, 0.3 + e, d);
  }
  return vec4(vec3(v), 1.0);
}`,
};

const noise = {
  type: 'noise',
  inputs: [],
  output: 'field',
  params: [
    pick('kind', 'soft', ['soft', 'ridged', 'billow']),
    num('scale', 0.5, 64, 3),
    num('detail', 1, 6, 4),
    num('warp', 0, 2, 0),
    num('contrast', 0.5, 6, 1.6),
    num('evolve', 0, 1, 0, true),
    num('seed', 0, 999, 1),
  ],
  glsl: `
vec4 node(vec2 uv) {
  vec2 p = (uv - 0.5) * uAspect * u_scale;
  uint seed = uint(u_seed);
  if (u_warp > 0.0) {
    vec2 w = vec2(
      fbm(p + vec2(3.1, 7.7), 2, seed + 17u, u_evolve),
      fbm(p + vec2(8.3, 2.8), 2, seed + 31u, u_evolve)) - 0.5;
    p += w * u_warp * 2.0;
  }
  float v = fbm(p, int(u_detail), seed, u_evolve);
  if (u_kind == 1) v = 1.0 - abs(2.0 * v - 1.0) * 1.6;
  else if (u_kind == 2) v = abs(2.0 * v - 1.0) * 1.6;
  v = clamp(0.5 + (v - 0.5) * u_contrast, 0.0, 1.0);
  return vec4(vec3(v), 1.0);
}`,
};

const chladni = {
  type: 'chladni',
  inputs: [],
  output: 'field',
  params: [
    num('m', 1, 16, 3),
    num('n', 1, 16, 5),
    num('blend', -1, 1, 1),
    pick('show', 'lines', ['lines', 'field', 'abs']),
    num('width', 0.01, 1, 0.16),
    num('zoom', 0.25, 4, 1),
  ],
  glsl: `
vec4 node(vec2 uv) {
  // The plate spans the short edge at zoom 1.
  vec2 q = (uv - 0.5) * uAspect / u_zoom + 0.5;
  float a = cos(u_n * PI * q.x) * cos(u_m * PI * q.y);
  float b = cos(u_m * PI * q.x) * cos(u_n * PI * q.y);
  float f = a - u_blend * b;
  float v;
  if (u_show == 0) v = 1.0 - smoothstep(0.0, u_width, abs(f));
  else if (u_show == 1) v = 0.5 + 0.25 * f;
  else v = abs(f) * 0.5;
  return vec4(vec3(v), 1.0);
}`,
};

const voronoi = {
  type: 'voronoi',
  inputs: [],
  output: 'field',
  params: [
    pick('show', 'edges', ['cells', 'edges', 'distance', 'pillow']),
    num('scale', 1, 64, 5),
    num('jitter', 0, 1, 1),
    num('width', 0.005, 0.5, 0.05),
    num('evolve', 0, 1, 0, true),
    num('seed', 0, 999, 1),
  ],
  glsl: `
// Where the seed of a lattice cell sits, 0..1 within the cell.
vec2 site(ivec2 cell, uint seed) {
  vec2 home = hash2(cell, seed) - 0.5;
  vec2 ph = hash2(cell, seed + 7u);
  vec2 orbit = vec2(cos(TAU * (u_evolve + ph.x)), sin(TAU * (u_evolve + ph.y)));
  return 0.5 + u_jitter * (home * 0.7 + orbit * 0.15);
}
vec4 node(vec2 uv) {
  vec2 p = (uv - 0.5) * uAspect * u_scale;
  ivec2 ip = ivec2(floor(p));
  vec2 fp = p - floor(p);
  uint seed = uint(u_seed);

  // Nearest seed.
  float md = 8.0;
  vec2 mr = vec2(0.0);
  ivec2 mg = ivec2(0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      ivec2 g = ivec2(i, j);
      vec2 r = vec2(g) + site(ip + g, seed) - fp;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  // Distance to the nearest border: the closest bisector between that seed and a neighbour.
  float bd = 8.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      ivec2 g = mg + ivec2(i, j);
      vec2 r = vec2(g) + site(ip + g, seed) - fp;
      vec2 d = r - mr;
      if (dot(d, d) > 1e-5) bd = min(bd, dot(0.5 * (mr + r), normalize(d)));
    }
  }

  float v;
  if (u_show == 0) {
    v = hash2(ip + mg, seed + 3u).x;
  } else if (u_show == 1) {
    float e = fwidth(bd) * 0.75 + 1e-5;
    v = 1.0 - smoothstep(u_width * 0.5 - e, u_width * 0.5 + e, bd);
  } else if (u_show == 2) {
    v = 1.0 - clamp(sqrt(md), 0.0, 1.0);
  } else {
    v = clamp(bd * 2.0, 0.0, 1.0);
  }
  return vec4(vec3(v), 1.0);
}`,
};

const ripple = {
  type: 'ripple',
  inputs: [SRC, MAP],
  output: 'field',
  params: [
    num('x', -0.5, 1.5, 0.5),
    num('y', -0.5, 1.5, 0.5),
    num('rings', 0.5, 80, 8),
    num('amount', 0, 0.5, 0.04),
    num('decay', 0, 8, 0),
    num('phase', 0, 1, 0, true),
  ],
  glsl: `
vec4 node(vec2 uv) {
  vec2 q = (uv - vec2(u_x, u_y)) * uAspect;
  float d = length(q);
  float wave = sin(TAU * (d * u_rings - u_phase)) * exp(-u_decay * d);
  // With nothing to bend, show the waves themselves.
  if (!has_src) return vec4(vec3(0.5 + 0.5 * wave), 1.0);
  float amount = u_amount * (has_map ? luma(texture(i_map, uv).rgb) : 1.0);
  vec2 dir = d > 1e-5 ? q / d : vec2(0.0);
  return vec4(texture(i_src, uv + dir * wave * amount / uAspect).rgb, 1.0);
}`,
};

const warp = {
  type: 'warp',
  inputs: [SRC, { key: 'by', type: 'field' }, MAP],
  output: 'field',
  params: [
    pick('mode', 'slope', ['slope', 'push', 'direction']),
    num('amount', 0, 0.5, 0.08),
    num('scale', 0.5, 32, 2.5),
    num('evolve', 0, 1, 0, true),
    num('seed', 0, 999, 7),
  ],
  glsl: `
float heightAt(vec2 uv) {
  if (has_by) return luma(texture(i_by, uv).rgb);
  return fbm((uv - 0.5) * uAspect * u_scale, 3, uint(u_seed), u_evolve);
}
vec4 node(vec2 uv) {
  float h = heightAt(uv);
  if (!has_src) return vec4(vec3(h), 1.0);
  vec2 off;
  if (u_mode == 2) {
    float a = h * TAU;
    off = vec2(cos(a), sin(a));
  } else {
    vec2 e = 1.5 / uRes;
    vec2 g = vec2(
      heightAt(uv + vec2(e.x, 0.0)) - heightAt(uv - vec2(e.x, 0.0)),
      heightAt(uv + vec2(0.0, e.y)) - heightAt(uv - vec2(0.0, e.y))) / (2.0 * e * uAspect);
    if (u_mode == 0) off = -g * 0.25;
    else off = (h * 2.0 - 1.0) * g / (length(g) + 1e-4);
  }
  float amount = u_amount * (has_map ? luma(texture(i_map, uv).rgb) : 1.0);
  return vec4(texture(i_src, uv + off * amount / uAspect).rgb, 1.0);
}`,
};

const threshold = {
  type: 'threshold',
  inputs: [SRC, MAP],
  output: 'field',
  params: [num('level', 0, 1, 0.5), num('soft', 0, 0.5, 0), num('depth', 0, 2, 1), flag('invert', false)],
  glsl: `
vec4 node(vec2 uv) {
  float v = luma(texture(i_src, uv).rgb);
  float level = u_level;
  if (has_map) level += (luma(texture(i_map, uv).rgb) - 0.5) * u_depth;
  float e = max(fwidth(v) * 0.75, u_soft) + 1e-5;
  float t = smoothstep(level - e, level + e, v);
  return vec4(vec3(u_invert ? 1.0 - t : t), 1.0);
}`,
};

const levels = {
  type: 'levels',
  inputs: [SRC, MAP],
  output: 'field',
  params: [num('black', 0, 1, 0), num('white', 0, 1, 1), num('gamma', 0.2, 5, 1), flag('invert', false)],
  glsl: `
vec4 node(vec2 uv) {
  vec3 src = texture(i_src, uv).rgb;
  float span = u_white - u_black;
  span = abs(span) < 1e-4 ? 1e-4 : span;
  vec3 c = clamp((src - u_black) / span, 0.0, 1.0);
  c = pow(c, vec3(1.0 / u_gamma));
  if (u_invert) c = 1.0 - c;
  if (has_map) c = mix(src, c, clamp(luma(texture(i_map, uv).rgb), 0.0, 1.0));
  return vec4(c, 1.0);
}`,
};

const mix = {
  type: 'mix',
  inputs: [{ key: 'a', type: 'field' }, { key: 'b', type: 'field' }, { key: 'mask', type: 'field' }],
  output: 'field',
  params: [
    pick('mode', 'difference',
      ['normal', 'add', 'subtract', 'multiply', 'screen', 'overlay', 'difference', 'darken', 'lighten']),
    num('amount', 0, 1, 1),
  ],
  glsl: `
vec3 blend(vec3 a, vec3 b) {
  if (u_mode == 1) return a + b;
  if (u_mode == 2) return a - b;
  if (u_mode == 3) return a * b;
  if (u_mode == 4) return 1.0 - (1.0 - a) * (1.0 - b);
  if (u_mode == 5) return mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a));
  if (u_mode == 6) return abs(a - b);
  if (u_mode == 7) return min(a, b);
  if (u_mode == 8) return max(a, b);
  return b;
}
vec4 node(vec2 uv) {
  vec3 a = has_a ? texture(i_a, uv).rgb : vec3(0.0);
  vec3 b = has_b ? texture(i_b, uv).rgb : vec3(0.0);
  float k = u_amount * (has_mask ? clamp(luma(texture(i_mask, uv).rgb), 0.0, 1.0) : 1.0);
  return vec4(mix(a, blend(a, b), k), 1.0);
}`,
};

const stops = (...colors) => colors.map((color, i) => ({ t: i / (colors.length - 1), color }));

const colorize = {
  type: 'colorize',
  inputs: [SRC],
  output: 'field',
  params: [
    { key: 'gradient', type: 'gradient', def: stops('#0d0a09', '#5a1408', '#c8401a', '#f2a23a', '#fbeec2') },
    pick('wrap', 'clamp', ['clamp', 'repeat', 'mirror']),
    num('repeat', 1, 12, 1),
    num('cycle', 0, 1, 0, true),
    num('amount', 0, 1, 1),
  ],
  glsl: `
vec4 node(vec2 uv) {
  // With nothing wired in, show the gradient itself.
  vec3 c = has_src ? texture(i_src, uv).rgb : vec3(uv.x);
  float x = luma(c) * u_repeat;
  if (u_wrap == 0) x = clamp(x + u_cycle, 0.0, 1.0);
  else if (u_wrap == 1) x = fract(x + u_cycle);
  else x = 1.0 - abs(2.0 * fract(0.5 * x + u_cycle) - 1.0);
  vec3 g = texture(u_gradient, vec2(x * (255.0 / 256.0) + 0.5 / 256.0, 0.5)).rgb;
  return vec4(mix(c, g, u_amount), 1.0);
}`,
};

const output = { type: 'output', inputs: [{ key: 'in', type: 'field' }], output: null, params: [], passthrough: 'in' };

// ---- live inputs this device does not have ----
// A sketch that uses them still loads: the microphone hears silence and the camera
// and video show black.
const GAIN = num('gain', 0.1, 16, 1);
const FLOOR = num('floor', 0, 0.9, 0.2);
const FIT = pick('fit', 'fill', ['fill', 'fit', 'stretch']);
const black = (e) => e.clear(e.out, 0, 0, 0, 1);

const spectrum = {
  type: 'spectrum',
  inputs: [],
  output: 'field',
  params: [pick('show', 'bars', ['bars', 'strip', 'wave']), num('bands', 2, 64, 32), GAIN, FLOOR, num('gap', 0, 0.9, 0.25)],
  glsl: `
vec4 node(vec2 uv) {
  if (u_show != 2) return vec4(0.0, 0.0, 0.0, 1.0);
  // Silence as a wave: a level line along the middle.
  float thick = 1.5 / uRes.y;
  return vec4(vec3(1.0 - smoothstep(thick, thick + 1.5 / uRes.y, abs(uv.y - 0.5))), 1.0);
}`,
};
const camera = { type: 'camera', inputs: [], output: 'field', params: [FIT, flag('mirror', true)], render: black };
const video = { type: 'video', inputs: [], output: 'field', params: [FIT, num('speed', 0.1, 4, 1)], render: black };

// ---- signals: one number each, 0..1 ----
const fract = (x) => x - Math.floor(x);

function wave(shape, at, steps, seed) {
  const t = fract(at);
  const n = Math.max(1, Math.round(steps));
  switch (shape) {
    case 'ramp': return t;
    case 'triangle': return 1 - Math.abs(2 * t - 1);
    case 'square': return t < 0.5 ? 1 : 0;
    case 'random': return hash(Math.floor(t * n) % n, seed);
    case 'drift': {
      const x = t * n, i = Math.floor(x), f = x - i;
      const a = hash(i % n, seed), b = hash((i + 1) % n, seed);
      return a + (b - a) * f * f * (3 - 2 * f);
    }
    default: return 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
  }
}

// An oscillator locked to the loop: a whole number of cycles each time round.
const lfo = {
  type: 'lfo',
  inputs: [],
  output: 'signal',
  params: [
    pick('shape', 'sine', ['sine', 'triangle', 'ramp', 'square', 'random', 'drift']),
    num('rate', 1, 32, 1),
    num('phase', 0, 1, 0, true),
    num('steps', 2, 32, 8),
    num('seed', 0, 999, 1),
  ],
  signal({ params: p, clock }) {
    return wave(p.shape, fract(clock.phase * p.rate + p.phase), p.steps, p.seed);
  },
};

function ease(shape, x) {
  const t = clamp(x, 0, 1);
  switch (shape) {
    case 'in': return t * t * t;
    case 'out': return 1 - (1 - t) ** 3;
    case 'inout': return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case 'expo':
      return t === 0 || t === 1 ? t : t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2;
    case 'overshoot': return 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
    case 'bounce':
      if (t < 1 / 2.75) return 7.5625 * t * t;
      if (t < 2 / 2.75) return 7.5625 * (t - 1.5 / 2.75) ** 2 + 0.75;
      if (t < 2.5 / 2.75) return 7.5625 * (t - 2.25 / 2.75) ** 2 + 0.9375;
      return 7.5625 * (t - 2.625 / 2.75) ** 2 + 0.984375;
    case 'elastic':
      return t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1;
    default: return t;
  }
}

// Reshapes a signal, or the loop itself when nothing is wired in.
const curve = {
  type: 'curve',
  inputs: [{ key: 'in', type: 'signal' }],
  output: 'signal',
  params: [
    pick('shape', 'inout', ['linear', 'in', 'out', 'inout', 'expo', 'overshoot', 'bounce', 'elastic']),
    flag('mirror', false),
    num('steps', 0, 24, 0),
    flag('invert', false),
  ],
  signal({ params: p, inputs, clock }) {
    let t = clamp(inputs.in ?? clock.phase, 0, 1);
    if (p.mirror) t = 1 - Math.abs(2 * t - 1);
    let v = ease(p.shape, t);
    if (p.steps >= 2) v = Math.min(p.steps - 1, Math.floor(v * p.steps)) / (p.steps - 1);
    return p.invert ? 1 - v : v;
  },
};

// Follow a target, taking about `rise` or `fall` seconds to catch up with it.
function glide(e, target, rise, fall = rise) {
  const s = e.state;
  if (s.at === undefined) return (s.at = target);
  const tau = target > s.at ? rise : fall;
  if (tau <= 0) s.at = target;
  else if (e.passed > 0) s.at = target + (s.at - target) * Math.exp(-e.passed / tau);
  return s.at;
}

// A finger on the picture: where it is, or whether it is down.
const pointer = {
  type: 'pointer',
  inputs: [],
  output: 'signal',
  params: [pick('read', 'x', ['x', 'y', 'down']), num('glide', 0, 2, 0.12)],
  signal(e) {
    const at = e.pointer, read = e.params.read;
    return glide(e, read === 'y' ? at.y : read === 'down' ? (at.down ? 1 : 0) : at.x, e.params.glide);
  },
};

const midi = {
  type: 'midi',
  inputs: [],
  output: 'signal',
  params: [pick('kind', 'knob', ['knob', 'key']), num('number', 0, 127, 1), num('channel', 0, 16, 0), num('rest', 0, 1, 0), num('glide', 0, 2, 0.05)],
  signal: (e) => (e.params.kind === 'key' ? 0 : e.params.rest),
};

const mic = {
  type: 'mic',
  inputs: [],
  output: 'signal',
  params: [pick('read', 'level', ['level', 'bass', 'mid', 'treble']), GAIN, FLOOR, num('fall', 0.02, 4, 0.25)],
  signal: () => 0,
};

export default [pattern, noise, chladni, voronoi, ripple, warp, threshold, levels, mix, colorize, output,
  spectrum, camera, video, lfo, curve, pointer, midi, mic];
