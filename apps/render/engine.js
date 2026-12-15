// The engine: reads a Node Machine sketch (format "node-machine/1") and draws the picture
// its Output node shows, with WebGL2. There is no editor here; the graph is only walked.
// The app itself does not run this: tools/make-videos.py uses it to turn each sketch into
// a looping video, and the app plays those.
//
// A sketch is nodes and edges. Every node makes a picture ("field"), a set of points, or
// a number ("signal"); an edge carries one into another node's input, or a signal onto
// one of its numeric params. Each frame the nodes the output depends on are worked out in
// order, and a node whose params and inputs have not changed is not drawn again.
import { clamp, FULL_VS, HEAD, NOISE, POINT_COLS, POINTS_VS_HEAD, POINTS_FS_HEAD, POINT_AT, CORNER, optionIndex } from './glsl.js';
import shaderNodes from './nodes.js';
import pointNodes, { MAX_POINTS } from './points.js';
import passNodes from './passes.js';

export const FORMAT = 'node-machine/1';
const DEFS = new Map([...shaderNodes, ...pointNodes, ...passNodes].map((d) => [d.type, d]));
const ASPECTS = { '3:4': [3, 4], '1:1': [1, 1], '4:3': [4, 3], '16:9': [16, 9], '9:16': [9, 16] };
const STEP = 1 / 60;          // simulations move in sixtieths of a second
const MAX_STEPS = 4;          // at most this many a frame
const STEP_BUDGET_MS = 10;
const EMPTY = [0.085, 0.082, 0.075];   // shown when there is no picture

const isNumber = (param) => param.type === 'range';
const finite = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// ---- reading a sketch file ----
function cleanParam(param, v) {
  if (param.type === 'bool') return typeof v === 'boolean' ? v : param.def;
  if (param.type === 'enum') return param.options.includes(v) ? v : param.def;
  if (param.type === 'gradient') {
    if (!Array.isArray(v) || v.length < 2) return param.def;
    const stops = v.filter((s) => s && typeof s.t === 'number' && typeof s.color === 'string')
      .map((s) => ({ t: clamp(s.t, 0, 1), color: s.color })).sort((a, b) => a.t - b.t);
    return stops.length >= 2 ? stops : param.def;
  }
  return typeof v !== 'number' || Number.isNaN(v) ? param.def : clamp(v, param.min, param.max);
}

// What kind of thing an edge must carry to land where it says.
function wanted(def, edge) {
  if (edge.in !== undefined) return def.inputs.find((i) => i.key === edge.in)?.type ?? null;
  const param = def.params.find((p) => p.key === edge.param);
  return param && isNumber(param) ? 'signal' : null;
}

function reaches(edges, from, to) {
  if (from === to) return true;
  const seen = new Set([from]), todo = [from];
  while (todo.length) {
    const at = todo.pop();
    for (const e of edges) {
      if (e.from !== at) continue;
      if (e.to === to) return true;
      if (!seen.has(e.to)) { seen.add(e.to); todo.push(e.to); }
    }
  }
  return false;
}

// Turn the JSON of a sketch file into { settings, nodes, order }, dropping whatever is
// not understood: unknown node types, edges of the wrong kind, loops (except through a
// Feedback node's "loop" input, which is read a frame late).
export function readSketch(raw) {
  if (!raw || typeof raw !== 'object' || raw.format !== FORMAT) throw new Error('That is not a Node Machine sketch.');
  const nodes = new Map();
  const listed = [];
  for (const n of Array.isArray(raw.nodes) ? raw.nodes : []) {
    if (!n || typeof n.id !== 'string' || !n.id || nodes.has(n.id)) continue;
    const def = DEFS.get(n.type);
    if (!def) continue;
    const given = n.params && typeof n.params === 'object' ? n.params : {};
    const params = Object.fromEntries(def.params.map((p) => [p.key, cleanParam(p, given[p.key])]));
    nodes.set(n.id, { id: n.id, def, params, inputs: {}, drives: {}, back: undefined });
    listed.push(n.id);
  }

  // One edge per input or param: the last one in the file wins.
  const byTarget = new Map();
  for (const e of Array.isArray(raw.edges) ? raw.edges : []) {
    if (!e || typeof e.from !== 'string' || typeof e.to !== 'string' || e.from === e.to) continue;
    const from = nodes.get(e.from), to = nodes.get(e.to);
    if (!from || !to || !from.def.output) continue;
    const edge = { from: e.from, to: e.to };
    if (typeof e.in === 'string') edge.in = e.in;
    else if (typeof e.param === 'string') edge.param = e.param;
    else continue;
    if (wanted(to.def, edge) !== from.def.output) continue;
    if (edge.param !== undefined) {
      const param = to.def.params.find((p) => p.key === edge.param);
      const map = Array.isArray(e.map) ? e.map : [];
      let lo = finite(map[0], param.min), hi = finite(map[1], param.max);
      if (!param.wrap) { lo = clamp(lo, param.min, param.max); hi = clamp(hi, param.min, param.max); }
      edge.map = [lo, hi];
    }
    byTarget.set(`${edge.to}/${edge.in !== undefined ? `in:${edge.in}` : `p:${edge.param}`}`, edge);
  }
  const forward = [], kept = [];
  for (const edge of byTarget.values()) {
    const to = nodes.get(edge.to);
    const delayed = to.def.delay !== undefined && edge.in === to.def.delay;
    if (!delayed) {
      if (reaches(forward, edge.to, edge.from)) continue;   // would close a loop
      forward.push(edge);
    }
    kept.push(edge);
    if (edge.in !== undefined) to.inputs[edge.in] = edge.from;
    else to.drives[edge.param] = { source: edge.from, from: edge.map[0], to: edge.map[1] };
  }
  // A delayed input is a back edge only when its source really is downstream.
  for (const node of nodes.values()) {
    const source = node.def.delay === undefined ? undefined : node.inputs[node.def.delay];
    if (source !== undefined && reaches(kept.filter((e) => !(e.to === node.id && e.in === node.def.delay)), node.id, source)) {
      node.back = node.def.delay;
    }
  }

  // Sources before the nodes that use them.
  const order = [], seen = new Set();
  const visit = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const node = nodes.get(id);
    for (const source of sourcesOf(node, false)) visit(source);
    order.push(id);
  };
  for (const id of listed) visit(id);

  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const settings = {
    name: typeof s.name === 'string' ? s.name.slice(0, 120) : 'Untitled',
    note: typeof s.note === 'string' ? s.note.slice(0, 400) : '',
    aspect: Object.hasOwn(ASPECTS, s.aspect) ? s.aspect : '3:4',
    res: clamp(Math.round(finite(s.res, 768)), 64, 4096),
    loop: clamp(finite(s.loop, 6), 0.5, 600),
    view: typeof s.view === 'string' && nodes.has(s.view) ? s.view : null,
  };
  return { settings, nodes, order, listed };
}

function sourcesOf(node, withBack = true) {
  const ids = [];
  for (const key in node.inputs) if (withBack || key !== node.back) ids.push(node.inputs[key]);
  for (const key in node.drives) ids.push(node.drives[key].source);
  return ids;
}

// ---- colour ----
function hex(color) {
  let h = color.trim().replace(/^#/, '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return [0, 0, 0];
  const n = parseInt(h, 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function toOklab([r, g, b]) {
  r = toLinear(r); g = toLinear(g); b = toLinear(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [toSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
// A gradient as 256 pixels, its stops blended in Oklab.
function gradientPixels(stops) {
  const px = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let c;
    if (t <= stops[0].t) c = hex(stops[0].color);
    else if (t >= stops[stops.length - 1].t) c = hex(stops[stops.length - 1].color);
    else {
      let k = 1;
      while (stops[k].t < t) k++;
      const a = stops[k - 1], b = stops[k];
      const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
      const la = toOklab(hex(a.color)), lb = toOklab(hex(b.color));
      c = fromOklab([la[0] + (lb[0] - la[0]) * f, la[1] + (lb[1] - la[1]) * f, la[2] + (lb[2] - la[2]) * f]);
    }
    for (let ch = 0; ch < 3; ch++) px[i * 4 + ch] = Math.round(clamp(c[ch], 0, 1) * 255);
    px[i * 4 + 3] = 255;
  }
  return px;
}

// ---- shaders ----
function compile(gl, kind, source, label) {
  const shader = gl.createShader(kind);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader "${label}" failed to compile:\n${log}`);
  }
  return shader;
}

class Program {
  constructor(gl, fragment, label, vertex = FULL_VS) {
    this.gl = gl;
    this.locs = new Map();
    const vs = compile(gl, gl.VERTEX_SHADER, vertex, `${label} (vertex)`);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragment, label);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`Program "${label}" failed to link:\n${gl.getProgramInfoLog(prog)}`);
    this.prog = prog;
  }
  use() { this.gl.useProgram(this.prog); return this; }
  loc(name) {
    let l = this.locs.get(name);
    if (l === undefined) this.locs.set(name, l = this.gl.getUniformLocation(this.prog, name));
    return l;
  }
  f(name, v) { this.gl.uniform1f(this.loc(name), v); return this; }
  i(name, v) { this.gl.uniform1i(this.loc(name), v); return this; }
  b(name, v) { this.gl.uniform1i(this.loc(name), v ? 1 : 0); return this; }
  v2(name, x, y) { this.gl.uniform2f(this.loc(name), x, y); return this; }
  v3(name, x, y, z) { this.gl.uniform3f(this.loc(name), x, y, z); return this; }
  tex(name, unit, texture) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.loc(name), unit);
    return this;
  }
}

// The shader of a node that is all `glsl`: its params and inputs become uniforms.
function nodeShader(def) {
  const uniforms = [];
  for (const p of def.params) {
    if (isNumber(p)) uniforms.push(`uniform float u_${p.key};`);
    else if (p.type === 'enum') uniforms.push(`uniform int u_${p.key};`);
    else if (p.type === 'bool') uniforms.push(`uniform bool u_${p.key};`);
    else if (p.type === 'gradient') uniforms.push(`uniform sampler2D u_${p.key};`);
  }
  for (const input of def.inputs) {
    if (input.type === 'field') uniforms.push(`uniform sampler2D i_${input.key};`, `uniform bool has_${input.key};`);
  }
  return `${HEAD}${uniforms.join('\n')}\n${NOISE}\n${def.glsl}\nvoid main() { o = node(vUv); }\n`;
}

const PRESENT = `${HEAD}
uniform sampler2D uTex;
void main() {
  // Pictures are kept top row first; the screen wants the bottom row first.
  o = vec4(clamp(texture(uTex, vec2(vUv.x, 1.0 - vUv.y)).rgb, 0.0, 1.0), 1.0);
}`;
const FLATTEN = `${HEAD}
uniform sampler2D uTex;
void main() { o = vec4(clamp(texture(uTex, vUv).rgb, 0.0, 1.0), 1.0); }`;
const SHRINK = `${HEAD}
uniform sampler2D uTex;
uniform vec2 uFoot; // one output pixel, in uv
void main() {
  vec4 c = vec4(0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      c += texture(uTex, vUv + ((vec2(float(i), float(j)) + 0.5) * 0.25 - 0.5) * uFoot);
    }
  }
  o = c * 0.0625;
}`;
// A set of points on its own, when it is what the sketch shows: plain discs.
const SKETCH_VS = `${POINTS_VS_HEAD}${POINT_AT}${CORNER}
uniform sampler2D uPoints;
out vec2 vAt;
out float vPx;
out float vValue;
void main() {
  vec4 p = pointAt(uPoints, gl_InstanceID);
  vPx = max(p.z * min(uRes.x, uRes.y), 1.25);
  vValue = p.w;
  vec2 c = corner() * (vPx + 1.0);
  vAt = c;
  gl_Position = place(p.xy + c / uRes);
}`;
const SKETCH_FS = `${POINTS_FS_HEAD}
in vec2 vAt;
in float vPx;
in float vValue;
void main() {
  float cover = clamp(vPx - length(vAt) + 0.5, 0.0, 1.0);
  o = vec4(vec3(cover * mix(0.42, 1.0, clamp(vValue, 0.0, 1.0))), 1.0);
}`;

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.clock = { time: 0, dt: 0, loop: 6, phase: 0 };
    this.pointer = { x: 0.5, y: 0.5, down: false };   // a finger on the picture, for Pointer nodes
    this.sketch = null;
    this.width = 0;
    this.height = 0;
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; });
    this.init();
  }

  init() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false,
    });
    if (!gl) throw new Error('This browser has no WebGL2.');
    this.gl = gl;
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    this.targets = new Map();    // name -> render target
    this.datas = new Map();      // name -> float data texture
    this.programs = new Map();
    this.failures = new Map();
    this.gradients = new Map();
    this.uploads = new Map();
    this.samples = new Map();
    this.rt = new Map();         // node id -> what it last made
    // Pictures are half-float where the GPU can draw to that, so tones past white
    // survive from node to node; simulations want full floats, or the best there is.
    this.fmt = this.drawable('rgba16f') ? 'rgba16f' : 'rgba8';
    this.floatFmt = this.drawable('rgba32f') ? 'rgba32f' : this.fmt === 'rgba16f' ? 'rgba16f' : null;
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.owed = 0;
    this.stepN = 0;
    this.stepCount = 0;
    this.stepMs = 0;
    this.passed = 0;
    this.shown = { target: null, version: -1 };
    gl.bindVertexArray(gl.createVertexArray());
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    this.black = this.texture(1, 1, 'rgba8', { data: new Uint8Array([0, 0, 0, 255]) });
  }

  // ---- textures and targets ----
  texture(w, h, fmt, { data, nearest = false } = {}) {
    const gl = this.gl;
    const [internal, type] = fmt === 'rgba8' ? [gl.RGBA8, gl.UNSIGNED_BYTE]
      : fmt === 'rgba16f' ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA32F, gl.FLOAT];
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
    if (data) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, type, data);
    }
    const wrap = data ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const filter = nearest || fmt === 'rgba32f' ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    return tex;
  }

  makeTarget(w, h, fmt, nearest) {
    const gl = this.gl;
    const tex = this.texture(w, h, fmt, { nearest });
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return null;
    }
    return { tex, fbo, w, h, fmt };
  }

  drawable(fmt) {
    const t = this.makeTarget(4, 4, fmt, false);
    if (t) this.drop(t);
    return !!t;
  }

  drop(t) {
    this.gl.deleteFramebuffer(t.fbo);
    this.gl.deleteTexture(t.tex);
  }

  // A named render target, made again only when its size or kind changes. The kind
  // 'float' is for simulation state: unfiltered, as precise as the GPU can draw to.
  target(name, w, h, kind) {
    const had = this.targets.get(name);
    if (had && had.w === w && had.h === h && had.kind === kind) return had;
    if (had) this.drop(had);
    if (kind === 'float' && !this.floatFmt) throw new Error('This node needs a GPU that can draw to float textures.');
    const t = this.makeTarget(w, h, kind === 'float' ? this.floatFmt : kind, kind === 'float');
    if (!t) throw new Error(`Could not make a ${w} x ${h} ${kind} render target.`);
    t.kind = kind;
    this.targets.set(name, t);
    return t;
  }

  // A named float texture holding numbers from JavaScript (pass null to leave it as it is).
  dataTexture(name, w, h, numbers) {
    const gl = this.gl;
    let item = this.datas.get(name);
    if (!item || item.w !== w || item.h !== h) {
      if (item) gl.deleteTexture(item.tex);
      item = { tex: this.texture(w, h, 'rgba32f', { nearest: true }), w, h };
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.datas.set(name, item);
    }
    if (numbers) {
      gl.bindTexture(gl.TEXTURE_2D, item.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, numbers, 0);
    }
    return item.tex;
  }

  release() {
    const gl = this.gl;
    for (const t of this.targets.values()) this.drop(t);
    for (const d of this.datas.values()) gl.deleteTexture(d.tex);
    for (const g of this.gradients.values()) gl.deleteTexture(g.tex);
    this.targets.clear();
    this.datas.clear();
    this.gradients.clear();
    this.uploads.clear();
    this.samples.clear();
    this.rt.clear();
    this.shown = { target: null, version: -1 };
  }

  program(name, fragment, vertex) {
    const had = this.programs.get(name);
    if (had) return had;
    const failed = this.failures.get(name);
    if (failed) throw new Error(failed);
    try {
      const p = new Program(this.gl, typeof fragment === 'function' ? fragment() : fragment, name, vertex);
      this.programs.set(name, p);
      return p;
    } catch (err) {
      this.failures.set(name, err.message);
      throw err;
    }
  }

  gradientTexture(name, stops) {
    const gl = this.gl, key = JSON.stringify(stops);
    let g = this.gradients.get(name);
    if (g && g.key === key) return g.tex;
    if (g) gl.deleteTexture(g.tex);
    g = { key, tex: this.texture(256, 1, 'rgba8', { data: gradientPixels(stops) }) };
    this.gradients.set(name, g);
    return g.tex;
  }

  // ---- drawing ----
  pass(target) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    if (target) gl.viewport(0, 0, target.w, target.h);
    else gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  quads(target, count) {
    if (count <= 0) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  wipe(target, r = 0, g = 0, b = 0, a = 1) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.w, target.h);
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  blend(mode) {
    const gl = this.gl;
    if (mode === 'none') return gl.disable(gl.BLEND);
    gl.enable(gl.BLEND);
    if (mode === 'lighten') {
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else if (mode === 'add') {
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else {
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  common(program, w, h) {
    const short = Math.min(w, h);
    program.v2('uRes', w, h).v2('uAspect', w / short, h / short).f('uTime', this.clock.time).f('uPhase', this.clock.phase);
  }

  // ---- the sketch ----
  // Show a sketch (from readSketch), drawn to fit a box of boxW by boxH pixels.
  setSketch(sketch, boxW, boxH) {
    this.release();
    this.sketch = sketch;
    this.clock = { time: 0, dt: 0, loop: sketch.settings.loop, phase: 0 };
    this.owed = 0;
    // Sizes in a sketch are in parts of the frame, so it is the same picture at any
    // resolution: draw it at the size it will be seen, or smaller if it asks for less.
    const [aw, ah] = ASPECTS[sketch.settings.aspect];
    const short = Math.min(sketch.settings.res, Math.floor(Math.min(boxW / aw, boxH / ah) * Math.min(aw, ah)));
    this.width = Math.min(this.maxSize, Math.round(short * aw / Math.min(aw, ah)));
    this.height = Math.min(this.maxSize, Math.round(short * ah / Math.min(aw, ah)));
    this.canvas.width = this.width;
    this.canvas.height = this.height;

    // What is shown: the node the sketch says to view, or else its Output.
    const view = sketch.settings.view;
    this.viewId = view && sketch.nodes.get(view).def.output !== 'signal' ? view
      : sketch.listed.find((id) => sketch.nodes.get(id).def.passthrough) ?? null;
    // Only the nodes the view depends on are ever worked out.
    this.needed = new Set();
    const todo = this.viewId ? [this.viewId] : [];
    while (todo.length) {
      const id = todo.pop();
      if (this.needed.has(id)) continue;
      this.needed.add(id);
      todo.push(...sourcesOf(sketch.nodes.get(id)));
    }
  }

  // Start the loop and every simulation over.
  restart() {
    for (const r of this.rt.values()) { r.state = {}; r.sig = ''; }
    this.clock.time = 0;
    this.clock.phase = 0;
    this.owed = 0;
  }

  // Errors from nodes that could not be drawn, by node id.
  errors() {
    const out = [];
    for (const [id, r] of this.rt) if (r.error) out.push(`${id}: ${r.error}`);
    return out;
  }

  // How many simulation steps this frame owes, given how long the last ones took.
  takeSteps(dt) {
    this.stepN = 0;
    if (dt <= 0) return;
    this.owed += dt;
    const afford = clamp(Math.floor(STEP_BUDGET_MS / Math.max(this.stepMs, 0.01)), 1, MAX_STEPS);
    const n = clamp(Math.floor(this.owed / STEP + 0.25), 0, afford);
    this.owed -= n * STEP;
    if (this.owed > STEP) this.owed = 0;
    this.stepN = n;
    if (n > 0) this.stepCount++;
  }

  // Move the clock on by dt seconds and draw.
  frame(dt) {
    if (this.lost || !this.sketch) return;
    const clock = this.clock;
    this.passed = Math.max(0, dt);
    clock.dt = this.passed;
    clock.time += clock.dt;
    clock.phase = clock.time % clock.loop / clock.loop;
    this.takeSteps(clock.dt);
    const began = performance.now();
    this.evaluate();
    if (this.stepN > 0) this.stepMs += ((performance.now() - began) / this.stepN - this.stepMs) * 0.1;
    this.stepN = 0;
    this.present();
  }

  // For making a video: draw the frame at `time` seconds, moving simulations on by a
  // fixed number of steps, however long the drawing really takes.
  renderFrame(time, steps) {
    const clock = this.clock;
    clock.time = Math.max(0, time);
    clock.dt = steps * STEP;
    clock.phase = clock.time % clock.loop / clock.loop;
    this.passed = clock.dt;
    this.stepN = steps;
    if (steps > 0) this.stepCount++;
    this.evaluate();
    this.stepN = 0;
  }

  // The picture now showing as bytes: r, g, b, a for each pixel, top row first.
  // Returns false when there is no picture.
  readFrame(bytes) {
    const gl = this.gl;
    const target = this.viewId ? this.rt.get(this.viewId)?.target : null;
    if (!target) return false;
    const flat = this.target('x:frame', this.width, this.height, 'rgba8');
    this.program('flatten', FLATTEN).use().tex('uTex', 0, target.tex);
    this.pass(flat);
    gl.bindFramebuffer(gl.FRAMEBUFFER, flat.fbo);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.readPixels(0, 0, flat.w, flat.h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  // Whether the picture depends on a simulation, which never quite repeats.
  hasMemory() {
    for (const id of this.needed) if (this.sketch.nodes.get(id).def.live) return true;
    return false;
  }

  runtime(id) {
    let r = this.rt.get(id);
    if (!r) this.rt.set(id, r = { target: null, points: null, sketched: '', state: {}, version: 0, sig: '', value: 0, error: null });
    return r;
  }

  // A node's params this frame, with signals laid over the ones they drive.
  resolve(node) {
    let params = node.params;
    for (const key in node.drives) {
      const drive = node.drives[key], source = this.rt.get(drive.source);
      const param = node.def.params.find((p) => p.key === key);
      if (!source) continue;
      if (params === node.params) params = { ...params };
      const v = drive.from + (drive.to - drive.from) * source.value;
      params[key] = param.wrap ? v : clamp(v, param.min, param.max);
    }
    return params;
  }

  evaluate() {
    const { sketch, clock, width, height } = this;
    const short = Math.min(width, height);
    const shape = `${width / short}:${height / short}`;
    for (const id of sketch.order) {
      if (!this.needed.has(id)) continue;
      const node = sketch.nodes.get(id), def = node.def, r = this.runtime(id);
      const params = this.resolve(node);

      if (def.signal) {
        const inputs = {};
        for (const input of def.inputs) inputs[input.key] = this.rt.get(node.inputs[input.key])?.value;
        r.value = def.signal({ params, inputs, clock, state: r.state, passed: this.passed, pointer: this.pointer });
        continue;
      }
      if (def.passthrough) {
        const source = this.rt.get(node.inputs[def.passthrough]);
        r.target = source?.target ?? null;
        r.version = source?.version ?? 0;
        continue;
      }

      // Everything the result depends on, as text: the same text, the same result.
      let sig = def.output === 'points' ? shape : `${width}x${height}`;
      for (const p of def.params) sig += `|${typeof params[p.key] === 'object' ? JSON.stringify(params[p.key]) : params[p.key]}`;
      for (const input of def.inputs) {
        if (input.type === 'signal' || input.key === node.back) continue;
        const source = this.rt.get(node.inputs[input.key]);
        const has = input.type === 'points' ? source?.points : source?.target;
        sig += `|${node.inputs[input.key] ?? '-'}:${has ? source.version : 'x'}`;
      }
      if (def.glsl && /\bu(Time|Phase)\b/.test(def.glsl)) sig += `|t${clock.time}`;
      if (def.live) sig += `|s${this.stepCount}`;

      if (sig !== r.sig || !(r.target || r.points || r.error)) {
        try {
          if (def.points) {
            r.points = def.points(this.context(node, params, r, null));
          } else {
            const out = this.target(`n:${id}/out`, width, height, this.fmt);
            if (def.render) def.render(this.context(node, params, r, out));
            else this.drawNode(node, params, out);
            r.target = out;
          }
          r.error = null;
        } catch (err) {
          r.target = null;
          r.points = null;
          if (r.error !== err.message) console.error(`Render: node "${id}" (${def.type})`, err);
          r.error = err.message;
        } finally {
          this.gl.disable(this.gl.BLEND);
        }
        r.sig = sig;
        r.version++;
      }
      if (def.points && id === this.viewId) this.sketchPoints(id, r);
    }
  }

  // A node that is one shader.
  drawNode(node, params, out) {
    const def = node.def;
    const program = this.program(`node:${def.type}`, () => nodeShader(def)).use();
    this.common(program, out.w, out.h);
    let unit = 0;
    for (const p of def.params) {
      const v = params[p.key], name = `u_${p.key}`;
      if (isNumber(p)) program.f(name, v);
      else if (p.type === 'enum') program.i(name, optionIndex(p, v));
      else if (p.type === 'bool') program.b(name, v);
      else if (p.type === 'gradient') program.tex(name, unit++, this.gradientTexture(`n:${node.id}/${p.key}`, v));
    }
    for (const input of def.inputs) {
      if (input.type !== 'field') continue;
      const tex = this.inputTexture(node, input.key);
      program.tex(`i_${input.key}`, unit++, tex ?? this.black).b(`has_${input.key}`, !!tex);
    }
    this.pass(out);
  }

  inputTexture(node, key) {
    return this.rt.get(node.inputs[key])?.target?.tex ?? null;
  }

  // The points a node made, as textures: the points themselves, and the loads on each
  // when they carry any (a row of them per point).
  upload(id) {
    const r = this.rt.get(id), set = r?.points;
    if (!set) return null;
    const name = `n:${id}/pts`, had = this.uploads.get(name);
    if (had && had.version === r.version && had.set === set) return had.out;
    const count = clamp(Math.min(set.count, Math.floor(set.data.length / 4)), 0, MAX_POINTS);
    const rows = Math.max(1, Math.ceil(count / POINT_COLS)), size = rows * POINT_COLS * 4;
    const padded = had && had.padded.length === size ? had.padded : new Float32Array(size);
    padded.set(set.data.subarray(0, count * 4));
    padded.fill(0, count * 4);
    const out = { tex: this.dataTexture(name, POINT_COLS, rows, padded), count, loads: null, per: 0 };
    const loads = set.loads;
    if (loads && loads.per > 0 && count > 0 && count <= this.maxSize && loads.data.length >= loads.per * count * 4) {
      out.per = loads.per;
      out.loads = this.dataTexture(`${name}/loads`, loads.per, count, loads.data);
    }
    this.uploads.set(name, { version: r.version, set, padded, out });
    return out;
  }

  // A picture input shrunk to w by h and read back as numbers (r, g, b, a for each pixel).
  sampleField(node, key, w, h) {
    const tex = this.inputTexture(node, key);
    if (!tex) return null;
    const gl = this.gl;
    w = clamp(Math.round(w), 1, 1024);
    h = clamp(Math.round(h), 1, 1024);
    const name = `n:${node.id}/s:${key}`;
    const small = this.target(name, w, h, this.fmt);
    this.program('shrink', SHRINK).use().tex('uTex', 0, tex).v2('uFoot', 1 / w, 1 / h);
    this.pass(small);
    let out = this.samples.get(name);
    if (!out || out.length !== w * h * 4) this.samples.set(name, out = new Float32Array(w * h * 4));
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.fbo);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    if (this.fmt === 'rgba8') {
      const bytes = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] / 255;
    } else {
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, out);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return out;
  }

  // What a node's points() or render() is handed.
  context(node, params, r, out) {
    const short = Math.min(this.width, this.height);
    const steps = node.def.live ? this.stepN : 0;
    const prefix = `n:${node.id}/`;
    const source = (key) => this.rt.get(node.inputs[key]);
    return {
      id: node.id,
      width: this.width,
      height: this.height,
      aspect: [this.width / short, this.height / short],
      clock: this.clock,
      params,
      steps,                 // simulation steps to take this frame
      dt: steps * STEP,      // and the time they cover
      state: r.state,        // the node's own memory, kept between frames
      out,
      gl: this.gl,
      points: (key) => source(key)?.points ?? null,
      version: (key) => { const s = source(key); return s && (s.points || s.target) ? s.version : -1; },
      sample: (key, w, h) => this.sampleField(node, key, w, h),
      input: (key) => this.inputTexture(node, key),
      pointsTexture: (key) => this.upload(node.inputs[key]),
      temp: (name, w, h, kind) => this.target(`${prefix}t:${name}`, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), kind ?? this.fmt),
      data: (name, w, h, numbers) => this.dataTexture(`${prefix}d:${name}`, w, h, numbers),
      program: (name, fragment, vertex) => this.program(`${node.def.type}:${name}`, fragment, vertex),
      draw: (target) => this.pass(target),
      drawQuads: (target, count) => this.quads(target, count),
      drawDots: (target, count) => {
        if (count <= 0) return;
        const gl = this.gl;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.viewport(0, 0, target.w, target.h);
        gl.drawArrays(gl.POINTS, 0, count);
      },
      clear: (target, red, green, blue, alpha) => this.wipe(target, red, green, blue, alpha),
      blend: (mode) => this.blend(mode),
    };
  }

  // When the view is a points node, draw its points as discs so there is something to see.
  sketchPoints(id, r) {
    if (!r.points) { r.target = null; return; }
    if (r.target && r.sketched === r.version) return;
    try {
      const out = this.target(`n:${id}/out`, this.width, this.height, this.fmt);
      const pts = this.upload(id);
      this.wipe(out);
      if (pts.count > 0) {
        const program = this.program('sketch', SKETCH_FS, SKETCH_VS).use();
        this.common(program, out.w, out.h);
        program.tex('uPoints', 0, pts.tex);
        this.blend('lighten');
        this.quads(out, pts.count);
        this.blend('none');
      }
      r.target = out;
      r.sketched = r.version;
    } catch {
      r.target = null;
    }
  }

  present() {
    const gl = this.gl;
    const r = this.viewId ? this.rt.get(this.viewId) : null;
    const target = r?.target ?? null, version = r?.version ?? 0;
    if (this.shown.target === target && this.shown.version === version) return;   // nothing new to show
    if (target) {
      this.program('present', PRESENT).use().tex('uTex', 0, target.tex);
      this.pass(null);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(EMPTY[0], EMPTY[1], EMPTY[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    this.shown = { target, version };
  }
}
