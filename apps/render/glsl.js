// Shader text shared by the nodes, and small number helpers.
//
// A picture ("field") is a texture in image space: uv (0,0) is its top-left corner and
// nothing is flipped until it is put on the screen.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// A repeatable number in 0..1 for an index and a seed.
export function hash(i, seed) {
  let n = (i | 0) ^ Math.imul((seed | 0) + 1, 2654435769);
  n ^= n >>> 16;
  n = Math.imul(n, 2146121005);
  n ^= n >>> 15;
  n = Math.imul(n, 2221713035);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

// The one triangle that covers the target.
export const FULL_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Start of every full-target fragment shader.
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;    // size of this field, pixels
uniform vec2 uAspect; // (w, h) / min(w, h)
uniform float uTime;  // seconds
uniform float uPhase; // position in the loop, 0..1
`;

export const NOISE = `
const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// Integer hashing: a seed draws the same picture on any GPU.
uvec2 pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  v.x += v.y * 1664525u;
  v.y += v.x * 1664525u;
  v ^= v >> 16u;
  return v;
}
// Two numbers in 0..1 for a lattice cell.
vec2 hash2(ivec2 c, uint seed) {
  uvec2 h = pcg2d(uvec2(c) + uvec2(seed, seed * 747796405u + 2891336453u));
  return vec2(h >> 8) * (1.0 / 16777216.0);
}
// Gradient noise, roughly -1..1. Every lattice gradient turns once as evolve goes
// 0..1 (half of them the other way), so the noise churns in place and loops.
vec2 ngrad(ivec2 c, uint seed, float evolve) {
  vec2 h = hash2(c, seed);
  float a = TAU * (h.x + (h.y < 0.5 ? evolve : -evolve));
  return vec2(cos(a), sin(a));
}
float gnoise(vec2 p, uint seed, float evolve) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  float a = dot(ngrad(c, seed, evolve), f);
  float b = dot(ngrad(c + ivec2(1, 0), seed, evolve), f - vec2(1.0, 0.0));
  float d = dot(ngrad(c + ivec2(0, 1), seed, evolve), f - vec2(0.0, 1.0));
  float e = dot(ngrad(c + ivec2(1, 1), seed, evolve), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y) * 1.41421356;
}
// Fractal noise, 0..1, centred on 0.5.
float fbm(vec2 p, int octaves, uint seed, float evolve) {
  float sum = 0.0, amp = 0.5, norm = 0.0;
  for (int k = 0; k < 8; k++) {
    if (k >= octaves) break;
    sum += amp * gnoise(p, seed + uint(k) * 101u, evolve * float(k + 1));
    norm += amp;
    p *= 2.0;
    amp *= 0.5;
  }
  return 0.5 + 0.5 * sum / norm;
}
`;

// ---- drawing a set of points, one instance (or one vertex) per point ----
export const POINT_COLS = 256;   // points are stored 256 to a row of a float texture

export const POINTS_VS_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 uRes;    // size of the target, pixels
uniform vec2 uAspect; // (w, h) / min(w, h)
`;

export const POINTS_FS_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 uRes;
uniform vec2 uAspect;
out vec4 o;
`;

export const POINT_AT = `
const int POINT_COLS = ${POINT_COLS};
// x, y in image space; radius in short edges; value.
vec4 pointAt(sampler2D points, int i) {
  return texelFetch(points, ivec2(i % POINT_COLS, i / POINT_COLS), 0);
}
`;

export const CORNER = `
// The corners of a strip of four: (-1,-1) (1,-1) (-1,1) (1,1).
vec2 corner() {
  return vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
}
// Image space to the target.
vec4 place(vec2 uv) {
  return vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
`;

// ---- parameter descriptions ----
// A node's params say what a sketch file may hold and how each reaches a shader.
// Numbers (range) can be driven by a signal; wrap marks the ones that go round.
export const num = (key, min, max, def, wrap = false) => ({ key, type: 'range', min, max, def, wrap });
export const pick = (key, def, options) => ({ key, type: 'enum', def, options });
export const flag = (key, def) => ({ key, type: 'bool', def });
export const optionIndex = (param, value) => Math.max(0, param.options.indexOf(value));
