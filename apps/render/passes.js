// Nodes that take more than one shader pass, or draw points: Blur, Feedback,
// Reaction-diffusion, Matrix, and the looks for point sets (Dots, Cells, Chains,
// Polariscope). Each has render(e); `e` is the context the engine hands it.
import { clamp, num, pick, optionIndex, HEAD, NOISE, POINTS_VS_HEAD, POINTS_FS_HEAD, POINT_AT, CORNER } from './glsl.js';

const SRC = { key: 'src', type: 'field' };
const MAP = { key: 'map', type: 'field' };
const POINTS = { key: 'points', type: 'points' };
const index = (def, key, params) => optionIndex(def.params.find((p) => p.key === key), params[key]);

// ---- Blur ----
const HALVE = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uTexel; // one source pixel, in uv
void main() {
  // Four bilinear taps: a 4x4 box, which keeps fine detail from aliasing.
  vec4 c = texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0))
         + texture(uSrc, vUv + uTexel * vec2( 1.0, -1.0))
         + texture(uSrc, vUv + uTexel * vec2(-1.0,  1.0))
         + texture(uSrc, vUv + uTexel * vec2( 1.0,  1.0));
  o = c * 0.25;
}`;
const GAUSS = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uDir;    // one pixel along the blur axis, in uv
uniform float uSigma; // in pixels
void main() {
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  float k = -0.5 / (uSigma * uSigma);
  for (int i = -12; i <= 12; i++) {
    float x = float(i);
    float w = exp(k * x * x);
    acc += texture(uSrc, vUv + uDir * x) * w;
    wsum += w;
  }
  o = acc / wsum;
}`;
const BLUR_BLEND = `${HEAD}
uniform sampler2D uSrc, uBlur, uMap;
uniform bool uHasMap;
void main() {
  vec3 a = texture(uSrc, vUv).rgb;
  vec3 b = texture(uBlur, vUv).rgb;
  float k = uHasMap ? dot(texture(uMap, vUv).rgb, vec3(0.2126, 0.7152, 0.0722)) : 1.0;
  o = vec4(mix(a, b, clamp(k, 0.0, 1.0)), 1.0);
}`;

const blur = {
  type: 'blur',
  inputs: [SRC, MAP],
  output: 'field',
  params: [num('radius', 0.5, 250, 12)],   // thousandths of the short edge
  render(e) {
    const src = e.input('src');
    if (!src) return e.clear(e.out, 0, 0, 0, 1);
    // A wide blur is done on a picture halved a few times first.
    const sigma = e.params.radius / 1000 * Math.min(e.width, e.height);
    const halvings = clamp(Math.ceil(Math.log2(Math.max(sigma, 0.001) / 5)), 0, 7);
    let tex = src, w = e.width, h = e.height;
    const halve = e.program('halve', HALVE);
    for (let i = 0; i < halvings; i++) {
      const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
      const half = e.temp(`half${i}`, hw, hh);
      halve.use().tex('uSrc', 0, tex).v2('uTexel', 0.5 / w, 0.5 / h);
      e.draw(half);
      tex = half.tex;
      w = hw;
      h = hh;
    }
    const s = Math.max(sigma / 2 ** halvings, 0.35);
    const gauss = e.program('gauss', GAUSS);
    const a = e.temp('blurA', w, h), b = e.temp('blurB', w, h);
    gauss.use().tex('uSrc', 0, tex).v2('uDir', 1 / w, 0).f('uSigma', s);
    e.draw(a);
    gauss.use().tex('uSrc', 0, a.tex).v2('uDir', 0, 1 / h).f('uSigma', s);
    e.draw(b);
    const map = e.input('map');
    e.program('blend', BLUR_BLEND).use()
      .tex('uSrc', 0, src).tex('uBlur', 1, b.tex).tex('uMap', 2, map ?? src).b('uHasMap', !!map);
    e.draw(e.out);
  },
};

// ---- Dots ----
const DOTS_VS = `${POINTS_VS_HEAD}${POINT_AT}${CORNER}
uniform sampler2D uPoints;
uniform float uSize, uGrow;
out vec2 vAt;     // pixels from the dot's centre
out float vPx;    // its radius, pixels
out float vValue;
void main() {
  vec4 p = pointAt(uPoints, gl_InstanceID);
  vValue = clamp(p.w, 0.0, 1.0);
  vPx = p.z * uSize * mix(1.0, vValue, uGrow) * min(uRes.x, uRes.y);
  vec2 c = corner() * (vPx + 1.5);
  vAt = c;
  gl_Position = place(p.xy + c / uRes);
}`;
const DOTS_FS = `${POINTS_FS_HEAD}
uniform int uShape;
uniform float uSoft, uShade;
in vec2 vAt;
in float vPx;
in float vValue;
// 1 inside a shape of radius r, 0 outside, with an edge w pixels wide.
float inside(float d, float r, float w) {
  float t = clamp((r + 0.5 - d) / w, 0.0, 1.0);
  return uSoft > 0.0 ? t * t * (3.0 - 2.0 * t) : t;
}
void main() {
  vec2 a = abs(vAt);
  float d = uShape == 2 ? max(a.x, a.y) : uShape == 3 ? a.x + a.y : length(vAt);
  float w = max(vPx * uSoft, 1.0);
  float cover = inside(d, vPx, w);
  if (uShape == 1) {
    // A ring: the disc with its middle taken out.
    float inner = max(vPx - max(vPx * 0.18, 1.5), 0.0);
    cover *= 1.0 - inside(d, inner, w);
  }
  // A dot smaller than a pixel still lights its pixel, by as much of it as it covers.
  cover *= min(1.0, vPx * vPx * 4.0);
  o = vec4(vec3(cover * mix(1.0, vValue, uShade)), 1.0);
}`;

const dots = {
  type: 'dots',
  inputs: [POINTS],
  output: 'field',
  params: [
    num('size', 0.05, 20, 1),
    pick('shape', 'disc', ['disc', 'ring', 'square', 'diamond']),
    num('soft', 0, 1, 0),
    num('grow', 0, 1, 0),
    num('shade', 0, 1, 0),
    pick('blend', 'lighten', ['lighten', 'add']),
  ],
  render(e) {
    const p = e.params, out = e.out;
    e.clear(out);
    const pts = e.pointsTexture('points');
    if (!pts || pts.count === 0) return;
    e.program('dots', DOTS_FS, DOTS_VS).use()
      .v2('uRes', out.w, out.h).v2('uAspect', e.aspect[0], e.aspect[1])
      .tex('uPoints', 0, pts.tex)
      .f('uSize', p.size).f('uGrow', p.grow).f('uShade', p.shade).f('uSoft', p.soft)
      .i('uShape', index(this, 'shape', p));
    e.blend(p.blend === 'add' ? 'add' : 'lighten');
    e.drawQuads(out, pts.count);
    e.blend('none');
  },
};

// ---- Cells: Voronoi cells of a point set, by jump flooding ----
const SEED_VS = `${POINTS_VS_HEAD}${POINT_AT}
uniform sampler2D uPoints;
out vec4 vSeed;
void main() {
  vec4 p = pointAt(uPoints, gl_VertexID);
  vSeed = vec4(p.xy, p.w, 1.0);
  // Aim at the middle of the grid cell the point is in, so the one pixel drawn is that cell.
  vec2 cell = (floor(p.xy * uRes) + 0.5) / uRes;
  bool inside = p.x >= 0.0 && p.x < 1.0 && p.y >= 0.0 && p.y < 1.0;
  gl_Position = inside ? vec4(cell * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
}`;
const SEED_FS = `${POINTS_FS_HEAD}
in vec4 vSeed;
void main() { o = vSeed; }`;
const FLOOD = `${POINTS_FS_HEAD}
uniform sampler2D uGrid;
uniform int uStep;
void main() {
  ivec2 me = ivec2(gl_FragCoord.xy);
  ivec2 size = ivec2(uRes);
  vec2 here = (vec2(me) + 0.5) / uRes;
  vec4 best = vec4(0.0);
  float bd = 1e20;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      ivec2 q = me + ivec2(i, j) * uStep;
      if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
      vec4 s = texelFetch(uGrid, q, 0);
      if (s.a < 0.5) continue;
      vec2 d = (s.xy - here) * uAspect;
      float dd = dot(d, d);
      if (dd < bd) { bd = dd; best = s; }
    }
  }
  o = best;
}`;
const CELLS_LOOK = `${HEAD}
uniform sampler2D uSeeds;
uniform vec2 uGridSize;
uniform int uShow;
uniform float uWidth, uReach; // short edges
vec4 seedAt(vec2 uv) {
  ivec2 q = clamp(ivec2(floor(uv * uGridSize)), ivec2(0), ivec2(uGridSize) - 1);
  return texelFetch(uSeeds, q, 0);
}
void main() {
  vec2 x = vUv * uAspect;
  // The grid knows the nearest point to within a cell: settle it among the neighbours.
  vec4 s1 = vec4(0.0);
  float d1 = 1e20;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec4 s = seedAt(vUv + vec2(float(i), float(j)) / uGridSize);
      if (s.a < 0.5) continue;
      vec2 d = s.xy * uAspect - x;
      float dd = dot(d, d);
      if (dd < d1) { d1 = dd; s1 = s; }
    }
  }
  if (s1.a < 0.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }

  float px = 1.0 / min(uRes.x, uRes.y);
  float v;
  if (uShow == 3) {
    v = 1.0 - clamp(sqrt(d1) / uReach, 0.0, 1.0);
  } else {
    // Distance to the nearest border: the closest line midway between this cell's
    // point and another's. Other points are found by looking around, as far out as
    // a border could matter.
    vec2 a = s1.xy * uAspect;
    float far = uShow == 2 ? uReach : uWidth * 0.5 + px;
    float bd = 1e20;
    for (int ring = 0; ring < 3; ring++) {
      float r = ring == 0 ? 0.0 : (ring == 1 ? 0.5 : 1.0) * far;
      for (int k = 0; k < 8; k++) {
        float ang = (float(k) + (ring == 1 ? 0.5 : 0.0)) * 0.78539816;
        vec2 dir = vec2(cos(ang), sin(ang));
        // The innermost ring is the eight grid cells around this one.
        vec2 off = ring == 0 ? sign(dir) * step(0.3, abs(dir)) / uGridSize : dir * r / uAspect;
        vec4 s = seedAt(vUv + off);
        if (s.a < 0.5) continue;
        vec2 ab = s.xy * uAspect - a;
        float l = dot(ab, ab);
        if (l < 1e-10) continue;
        bd = min(bd, dot(0.5 * ab + a - x, ab) / sqrt(l));
      }
    }
    bd = max(bd, 0.0);
    float line = 1.0 - smoothstep(uWidth * 0.5 - px, uWidth * 0.5 + px, bd);
    if (uShow == 0) v = clamp(s1.z, 0.0, 1.0) * (uWidth > 0.0 ? 1.0 - line : 1.0);
    else if (uShow == 1) v = uWidth > 0.0 ? line : 0.0;
    else v = clamp(bd / uReach, 0.0, 1.0);
  }
  o = vec4(vec3(v), 1.0);
}`;

const cells = {
  type: 'cells',
  inputs: [POINTS],
  output: 'field',
  params: [
    pick('show', 'cells', ['cells', 'edges', 'pillow', 'distance']),
    num('width', 0, 60, 4),
    num('reach', 5, 500, 60),
  ],
  render(e) {
    const p = e.params, out = e.out;
    const pts = e.pointsTexture('points');
    if (!pts || pts.count === 0) return e.clear(out);
    // A grid with about a thousand cells for every point, no finer than the picture.
    const want = Math.sqrt(pts.count * 1024 / (out.w * out.h));
    const scale = Math.min([0.25, 0.3536, 0.5, 0.7071, 1].find((s) => s >= want) ?? 1, 2048 / Math.max(out.w, out.h));
    const gw = Math.max(2, Math.round(out.w * scale)), gh = Math.max(2, Math.round(out.h * scale));
    let a = e.temp('a', gw, gh, 'float'), b = e.temp('b', gw, gh, 'float');
    e.clear(a, 0, 0, 0, 0);
    e.program('seed', SEED_FS, SEED_VS).use().v2('uRes', gw, gh).tex('uPoints', 0, pts.tex);
    e.drawDots(a, pts.count);
    const flood = e.program('flood', FLOOD).use();
    flood.v2('uRes', gw, gh).v2('uAspect', e.aspect[0], e.aspect[1]);
    const jumps = [1];
    for (let s = 2 ** Math.ceil(Math.log2(Math.max(gw, gh)) - 1); s >= 1; s /= 2) jumps.push(s);
    for (const s of jumps) {
      flood.tex('uGrid', 0, a.tex).i('uStep', s);
      e.draw(b);
      [a, b] = [b, a];
    }
    e.program('look', CELLS_LOOK).use()
      .v2('uRes', out.w, out.h).v2('uAspect', e.aspect[0], e.aspect[1])
      .tex('uSeeds', 0, a.tex).v2('uGridSize', gw, gh)
      .i('uShow', index(this, 'show', p)).f('uWidth', p.width / 1000).f('uReach', p.reach / 1000);
    e.draw(out);
  },
};

// ---- Chains: the loads on each point as lines through its contacts ----
const CHAINS_VS = `${POINTS_VS_HEAD}${POINT_AT}${CORNER}
uniform sampler2D uPoints, uLoads;
uniform int uPer;
uniform float uScale;  // 1 / the load that counts as heavy
uniform float uWidth;  // of a heavy line, short edges
uniform float uEven;
out vec2 vAt;      // along and across the line, pixels, from its start
out float vLen;    // its length, pixels
out float vHalf;   // half its width, pixels
out float vForce;  // 0..1
void main() {
  int id = gl_InstanceID / uPer;
  vec4 p = pointAt(uPoints, id);
  vec4 load = texelFetch(uLoads, ivec2(gl_InstanceID % uPer, id), 0);
  float force = clamp(length(load.zw) * uScale, 0.0, 1.0);
  float unit = min(uRes.x, uRes.y);
  vec2 from = p.xy * uAspect * unit;
  vec2 to = load.xy * uAspect * unit;
  float len = distance(from, to);
  float half_ = 0.5 * uWidth * unit * mix(force, 1.0, uEven);
  if (force <= 0.0 || len <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 along = (to - from) / len;
  vec2 across = vec2(-along.y, along.x);
  // A box round the line with room for its rounded ends.
  vec2 c = corner();
  float pad = half_ + 1.5;
  vec2 local = vec2(mix(-pad, len + pad, c.x * 0.5 + 0.5), c.y * pad);
  vAt = local;
  vLen = len;
  vHalf = half_;
  vForce = force;
  vec2 px = from + along * local.x + across * local.y;
  gl_Position = place(px / unit / uAspect);
}`;
const CHAINS_FS = `${POINTS_FS_HEAD}
uniform float uShade;
in vec2 vAt;
in float vLen;
in float vHalf;
in float vForce;
void main() {
  // Distance to the line, ends included.
  float d = length(vec2(vAt.x - clamp(vAt.x, 0.0, vLen), vAt.y));
  float cover = clamp(vHalf - d + 0.5, 0.0, 1.0);
  // A line thinner than a pixel still shows, by as much of the pixel as it fills.
  cover *= min(1.0, vHalf * 2.0 + 0.15);
  o = vec4(vec3(cover * mix(1.0, vForce, uShade)), 1.0);
}`;

const chains = {
  type: 'chains',
  inputs: [POINTS],
  output: 'field',
  params: [num('width', 0.5, 80, 12), num('heavy', 0.5, 12, 3), num('even', 0, 1, 0), num('shade', 0, 1, 0)],
  render(e) {
    const p = e.params, out = e.out;
    e.clear(out);
    const pts = e.pointsTexture('points'), set = e.points('points');
    if (!pts || !pts.loads || !set?.loads || pts.count === 0) return;
    const { per, data } = set.loads;
    let sum = 0, n = 0;
    for (let i = 0, end = pts.count * per * 4; i < end; i += 4) {
      const f = Math.hypot(data[i + 2], data[i + 3]);
      if (f > 0) { sum += f; n++; }
    }
    if (n === 0) return;
    const st = e.state, mean = sum / n;
    st.mean = st.mean ? st.mean + (mean - st.mean) * 0.1 : mean;
    e.program('lines', CHAINS_FS, CHAINS_VS).use()
      .v2('uRes', out.w, out.h).v2('uAspect', e.aspect[0], e.aspect[1])
      .tex('uPoints', 0, pts.tex).tex('uLoads', 1, pts.loads).i('uPer', pts.per)
      .f('uScale', 1 / (p.heavy * Math.max(st.mean, 1e-9)))
      .f('uWidth', p.width / 1000).f('uEven', p.even).f('uShade', p.shade);
    e.blend('lighten');
    e.drawQuads(out, pts.count * pts.per);
    e.blend('none');
  },
};

// ---- Polariscope: points as glass discs between polarisers ----
const LUT = 2048;       // entries in the fringe colour table
const ORDERS = 12;      // fringe orders the table spans
const SOFTEN = 0.1;     // keeps the stress finite right at a contact
const WHITE = [[610, 30], [545, 30], [455, 25]];   // red, green, blue: centre and spread, nm
const LIGHTS = {
  green: { nm: 532, rgb: [0.12, 1, 0.28] },
  amber: { nm: 589, rgb: [1, 0.58, 0.04] },
  red: { nm: 633, rgb: [1, 0.07, 0.03] },
  blue: { nm: 465, rgb: [0.07, 0.3, 1] },
};

// What comes through the analyser for each retardation, from none up to ORDERS fringes.
function fringeTable(light, lightField) {
  const table = new Float32Array(LUT * 4);
  const one = LIGHTS[light];
  for (let i = 0; i < LUT; i++) {
    const retard = i / (LUT - 1) * ORDERS * 550;   // nm
    for (let c = 0; c < 3; c++) {
      let through;
      if (one) {
        through = Math.sin(Math.PI * retard / one.nm) ** 2;
      } else {
        const [centre, spread] = WHITE[c];
        let sum = 0, weight = 0;
        for (let k = -4; k <= 4; k++) {
          const w = Math.exp(-0.5 * (k / 2) ** 2);
          sum += w * Math.sin(Math.PI * retard / (centre + spread * k / 2)) ** 2;
          weight += w;
        }
        through = sum / weight;
      }
      if (lightField) through = 1 - through;
      table[i * 4 + c] = one ? through * one.rgb[c] : through;
    }
    table[i * 4 + 3] = 1;
  }
  return table;
}

const DISCS_VS = `${POINTS_VS_HEAD}${POINT_AT}${CORNER}
uniform sampler2D uPoints;
out vec2 vAt;        // from the disc's middle, short edges
flat out int vId;
flat out vec3 vDisc; // its middle (short edges) and radius
void main() {
  vec4 p = pointAt(uPoints, gl_InstanceID);
  vec2 c = corner() * (p.z + 1.5 / min(uRes.x, uRes.y));
  vAt = c;
  vId = gl_InstanceID;
  vDisc = vec3(p.xy * uAspect, p.z);
  gl_Position = place(p.xy + c / uAspect);
}`;
const DISCS_FS = `${POINTS_FS_HEAD}
uniform sampler2D uLoads, uLut;
uniform int uPer;        // loads per disc; 0 when the points carry none
uniform float uGain;     // table entries per unit of stress
uniform float uAmbient;
uniform bool uPlane;
uniform vec2 uAnalyser;  // cos and sin of twice its angle
uniform vec3 uTint;
in vec2 vAt;
flat in int vId;
flat in vec3 vDisc;
const int LUT_LAST = ${LUT - 1};
void main() {
  float r = vDisc.z;
  float dc2 = dot(vAt, vAt);
  float cover = clamp((r - sqrt(dc2)) * min(uRes.x, uRes.y) + 0.5, 0.0, 1.0);
  if (cover <= 0.0) discard;

  // a = sxx - syy, b = 2 sxy: the deviatoric stress as a 2-vector.
  vec2 x = vDisc.xy + vAt;
  float eps2 = ${(SOFTEN * SOFTEN).toFixed(4)} * r * r;
  float a = 0.0;
  float b = 0.0;
  for (int k = 0; k < 16; k++) {
    if (k >= uPer) break;
    vec4 load = texelFetch(uLoads, ivec2(k, vId), 0);
    vec2 d = x - load.xy * uAspect;
    float d2 = dot(d, d) + eps2;
    float w = dot(load.zw, d) / (d2 * d2);
    a += w * (d.x * d.x - d.y * d.y);
    b += w * 2.0 * d.x * d.y;
  }
  float mag = length(vec2(a, b));

  float at = min(mag * uGain, float(LUT_LAST));
  int i0 = int(at);
  int i1 = min(i0 + 1, LUT_LAST);
  vec3 fringe = mix(texelFetch(uLut, ivec2(i0, 0), 0).rgb, texelFetch(uLut, ivec2(i1, 0), 0).rgb, at - float(i0));

  float through = 1.0 - uAmbient;
  if (uPlane && mag > 0.0) {
    // Isoclinics: dark where a principal axis lines up with the polariser.
    float q = (b * uAnalyser.x - a * uAnalyser.y) / mag;
    through *= q * q;
  }
  float body = uAmbient * (1.0 - 0.60 * dc2 / max(r * r, 1e-12));
  vec3 lin = fringe * through + body * uTint;
  o = vec4(pow(max(lin, 0.0), vec3(1.0 / 2.2)), cover);
}`;

const polariscope = {
  type: 'polariscope',
  inputs: [POINTS],
  output: 'field',
  params: [
    num('gain', 0.5, 600, 30),
    pick('light', 'white', ['white', 'green', 'amber', 'red', 'blue']),
    pick('polariscope', 'dark', ['dark', 'light', 'plane']),
    num('analyser', 0, 90, 0, true),
    num('ambient', 0, 0.5, 0.05),
  ],
  render(e) {
    const p = e.params, out = e.out;
    const lightField = p.polariscope === 'light';
    const tint = LIGHTS[p.light]?.rgb ?? [1, 1, 1];
    const back = lightField ? tint.map((c) => c ** (1 / 2.2)) : [0, 0, 0];
    e.clear(out, back[0], back[1], back[2], 1);
    const pts = e.pointsTexture('points');
    if (!pts || pts.count === 0) return;
    const st = e.state, key = `${p.light}|${lightField}`;
    const lut = e.data('lut', LUT, 1, st.lut === key ? null : fringeTable(p.light, lightField));
    st.lut = key;
    const turn = p.analyser * Math.PI / 90;
    e.program('discs', DISCS_FS, DISCS_VS).use()
      .v2('uRes', out.w, out.h).v2('uAspect', e.aspect[0], e.aspect[1])
      .tex('uPoints', 0, pts.tex).tex('uLut', 1, lut).tex('uLoads', 2, pts.loads ?? lut)
      .i('uPer', pts.loads ? Math.min(pts.per, 16) : 0)
      .f('uGain', 2 / Math.PI * p.gain * (LUT - 1) / ORDERS).f('uAmbient', p.ambient)
      .b('uPlane', p.polariscope === 'plane').v2('uAnalyser', Math.cos(turn), Math.sin(turn))
      .v3('uTint', tint[0], tint[1], tint[2]);
    e.blend('over');
    e.drawQuads(out, pts.count);
    e.blend('none');
  },
};

// ---- Reaction-diffusion (Gray-Scott) ----
const RD_SEED = `${HEAD}${NOISE}
uniform sampler2D uStart;
uniform bool uHasStart;
uniform float uSeed;
uniform vec2 uGrid; // size of the grid, cells
void main() {
  float b = 0.0;
  if (uHasStart) {
    b = clamp(luma(texture(uStart, vUv).rgb), 0.0, 1.0);
  } else {
    // A sprinkle of specks: about one patch in seven of a coarse lattice gets one.
    const float PATCH = 18.0;
    vec2 p = vUv * uGrid / PATCH;
    ivec2 cell = ivec2(floor(p));
    uint seed = uint(uSeed);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        ivec2 g = cell + ivec2(i, j);
        vec2 at = hash2(g, seed);
        vec2 dice = hash2(g, seed + 91u);
        if (dice.x < 0.15) {
          float d = length((vec2(g) + at - p) * PATCH);
          b = max(b, 1.0 - smoothstep(2.0, 4.0 + 3.0 * dice.y, d));
        }
      }
    }
  }
  // A little grain, so that broad seeded areas break up instead of sitting still.
  float grain = hash2(ivec2(gl_FragCoord.xy), uint(uSeed) + 7u).x;
  o = vec4(1.0 - 0.5 * b, 0.25 * b * (0.9 + 0.2 * grain), 0.0, 1.0);
}`;
const RD_STEP = `${HEAD}
uniform sampler2D uState, uFeed, uKill, uStart;
uniform bool uHasFeed, uHasKill, uHasStart;
uniform vec2 uTexel; // one grid cell, in uv
uniform float uF, uK, uDepth, uAdd;
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 c = texture(uState, vUv).rg;
  // A nine-point Laplacian, which spreads evenly in every direction.
  vec2 lap = -c
    + 0.2 * (texture(uState, vUv + vec2(uTexel.x, 0.0)).rg + texture(uState, vUv - vec2(uTexel.x, 0.0)).rg
           + texture(uState, vUv + vec2(0.0, uTexel.y)).rg + texture(uState, vUv - vec2(0.0, uTexel.y)).rg)
    + 0.05 * (texture(uState, vUv + uTexel).rg + texture(uState, vUv - uTexel).rg
            + texture(uState, vUv + vec2(uTexel.x, -uTexel.y)).rg + texture(uState, vUv + vec2(-uTexel.x, uTexel.y)).rg);
  float f = uF;
  float k = uK;
  if (uHasFeed) f += (lum(texture(uFeed, vUv).rgb) - 0.5) * uDepth * 0.06;
  if (uHasKill) k += (lum(texture(uKill, vUv).rgb) - 0.5) * uDepth * 0.02;
  f = clamp(f, 0.0, 0.12);
  k = clamp(k, 0.0, 0.08);
  float a = c.r;
  float b = c.g;
  if (uAdd > 0.0 && uHasStart) b = min(1.0, b + uAdd * clamp(lum(texture(uStart, vUv).rgb), 0.0, 1.0));
  float r = a * b * b;
  a += lap.r - r + f * (1.0 - a);
  b += 0.5 * lap.g + r - (k + f) * b;
  o = vec4(clamp(a, 0.0, 1.0), clamp(b, 0.0, 1.0), 0.0, 1.0);
}`;
// The state on a grid of another size, bilinear by hand (state textures are not filtered).
const RD_RESIZE = `${HEAD}
uniform sampler2D uState;
uniform vec2 uSize; // size of the old grid, cells
void main() {
  vec2 p = vUv * uSize - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec4 a = texture(uState, (i + vec2(0.5, 0.5)) / uSize);
  vec4 b = texture(uState, (i + vec2(1.5, 0.5)) / uSize);
  vec4 c = texture(uState, (i + vec2(0.5, 1.5)) / uSize);
  vec4 d = texture(uState, (i + vec2(1.5, 1.5)) / uSize);
  o = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;
const RD_LOOK = `${HEAD}
uniform sampler2D uState;
uniform int uShow;
void main() {
  vec2 c = texture(uState, vUv).rg;
  float v = uShow == 0 ? c.g * 3.0 : uShow == 1 ? c.r : 1.0 - (c.r - c.g);
  o = vec4(vec3(clamp(v, 0.0, 1.0)), 1.0);
}`;
// The small grid drawn large through a cubic B-spline, so its cells do not show.
const RD_SMOOTH = `${HEAD}
uniform sampler2D uTex;
uniform vec2 uSize; // size of the grid, cells
void main() {
  vec2 p = vUv * uSize - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / uSize;
  vec2 h1 = (i + 1.5 + w3 / g1) / uSize;
  vec3 c = g0.y * (g0.x * texture(uTex, vec2(h0.x, h0.y)).rgb + g1.x * texture(uTex, vec2(h1.x, h0.y)).rgb)
         + g1.y * (g0.x * texture(uTex, vec2(h0.x, h1.y)).rgb + g1.x * texture(uTex, vec2(h1.x, h1.y)).rgb);
  o = vec4(c, 1.0);
}`;

const reaction = {
  type: 'reaction',
  inputs: [{ key: 'start', type: 'field' }, { key: 'feed', type: 'field' }, { key: 'kill', type: 'field' }],
  output: 'field',
  live: true,
  params: [
    num('feed', 0.005, 0.11, 0.0545),
    num('kill', 0.03, 0.075, 0.062),
    num('scale', 0.25, 8, 1),
    num('speed', 1, 60, 14),
    num('add', 0, 1, 0),
    num('depth', 0, 1, 0.5),
    pick('show', 'b', ['b', 'a', 'both']),
    num('seed', 0, 999, 1),
  ],
  render(e) {
    const p = e.params, st = e.state;
    const short = clamp(Math.round(256 / p.scale), 24, 1024);
    const w = Math.max(8, Math.round(short * e.aspect[0])), h = Math.max(8, Math.round(short * e.aspect[1]));
    const start = e.input('start');
    const origin = start ? 'picture' : `specks ${p.seed}`;
    // Two grids to step between; a second pair ("slot") for when the grid changes size.
    const pair = (slot, pw, ph) => [e.temp(`a${slot}`, pw, ph, 'float'), e.temp(`b${slot}`, pw, ph, 'float')];
    let grids;
    if (st.slot === undefined || st.origin !== origin) {
      st.slot = st.slot ?? 0;
      grids = pair(st.slot, w, h);
      e.program('seed', RD_SEED).use()
        .tex('uStart', 0, start ?? grids[1].tex).b('uHasStart', !!start).f('uSeed', p.seed).v2('uGrid', w, h);
      e.draw(grids[0]);
      st.cur = 0;
      st.origin = origin;
    } else if (st.w !== w || st.h !== h) {
      const old = pair(st.slot, st.w, st.h), slot = 1 - st.slot;
      grids = pair(slot, w, h);
      e.program('resize', RD_RESIZE).use().tex('uState', 0, old[st.cur].tex).v2('uSize', st.w, st.h);
      e.draw(grids[0]);
      pair(st.slot, 1, 1);   // let the old grids go
      st.slot = slot;
      st.cur = 0;
    } else {
      grids = pair(st.slot, w, h);
    }
    st.w = w;
    st.h = h;

    const rounds = e.steps * Math.max(1, Math.round(p.speed));
    if (rounds > 0) {
      const feed = e.input('feed'), kill = e.input('kill');
      const step = e.program('step', RD_STEP).use();
      step.v2('uTexel', 1 / w, 1 / h).f('uF', p.feed).f('uK', p.kill).f('uDepth', p.depth)
        .b('uHasFeed', !!feed).b('uHasKill', !!kill).b('uHasStart', !!start);
      let cur = st.cur;
      for (let i = 0; i < rounds; i++) {
        const from = grids[cur], to = grids[1 - cur];
        step.tex('uState', 0, from.tex).tex('uFeed', 1, feed ?? from.tex).tex('uKill', 2, kill ?? from.tex)
          .tex('uStart', 3, start ?? from.tex).f('uAdd', i === 0 ? p.add * e.steps : 0);
        e.draw(to);
        cur = 1 - cur;
      }
      st.cur = cur;
    }
    const look = e.temp('look', w, h);
    e.program('look', RD_LOOK).use().tex('uState', 0, grids[st.cur].tex).i('uShow', index(this, 'show', p));
    e.draw(look);
    e.program('smooth', RD_SMOOTH).use().tex('uTex', 0, look.tex).v2('uSize', w, h);
    e.draw(e.out);
  },
};

// ---- Feedback: the last frame laid under this one ----
const COPY = `${HEAD}
uniform sampler2D uTex;
void main() { o = texture(uTex, vUv); }`;
const FEEDBACK = `${HEAD}
uniform sampler2D uSrc, uHeld;
uniform bool uHasSrc;
uniform int uMode;
uniform float uKeep, uZoom, uTurn;
uniform vec2 uShift; // short edges
void main() {
  // Where this pixel's echo was a step ago: undo the zoom, the turn and the drift.
  vec2 p = (vUv - 0.5) * uAspect;
  float c = cos(uTurn);
  float s = sin(uTurn);
  p = mat2(c, -s, s, c) * (p - uShift) / uZoom;
  vec2 q = p / uAspect + 0.5;
  vec3 was = vec3(0.0);
  if (q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0) was = texture(uHeld, q).rgb;
  vec3 now = uHasSrc ? texture(uSrc, vUv).rgb : vec3(0.0);
  vec3 col;
  if (uMode == 0) col = max(now, was * uKeep);
  else if (uMode == 1) col = 1.0 - (1.0 - clamp(now, 0.0, 1.0)) * (1.0 - clamp(was * uKeep, 0.0, 1.0));
  else if (uMode == 2) col = mix(now, was, uKeep);
  else col = abs(now - was * uKeep);
  // One bad pixel would otherwise go round for ever.
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  o = vec4(clamp(col, 0.0, 8.0), 1.0);
}`;

const feedback = {
  type: 'feedback',
  inputs: [SRC, { key: 'loop', type: 'field' }],
  output: 'field',
  live: true,
  delay: 'loop',   // this input may come from downstream: it is read a frame late
  params: [
    pick('mode', 'lighten', ['lighten', 'screen', 'mix', 'difference']),
    num('trail', 0.02, 60, 0.6),
    num('zoom', 0.5, 2, 1),
    num('turn', -180, 180, 0),
    num('drift', 0, 1, 0),
    num('heading', -180, 180, -90, true),
  ],
  render(e) {
    const p = e.params, st = e.state, out = e.out;
    const held = e.temp('held', out.w, out.h);
    if (st.w !== out.w || st.h !== out.h) {
      e.clear(held);
      st.w = out.w;
      st.h = out.h;
    } else if (e.steps > 0) {
      e.program('copy', COPY).use().tex('uTex', 0, e.input('loop') ?? out.tex);
      e.draw(held);
    }
    if (e.steps > 0) st.dt = e.dt;
    const dt = st.dt ?? 1 / 60;
    const src = e.input('src');
    const heading = p.heading * Math.PI / 180, drift = p.drift * dt;
    e.program('feedback', FEEDBACK).use()
      .v2('uAspect', e.aspect[0], e.aspect[1])
      .tex('uSrc', 0, src ?? held.tex).tex('uHeld', 1, held.tex).b('uHasSrc', !!src)
      .i('uMode', index(this, 'mode', p))
      .f('uKeep', Math.exp(-dt / p.trail)).f('uZoom', p.zoom ** dt).f('uTurn', p.turn * Math.PI / 180 * dt)
      .v2('uShift', Math.cos(heading) * drift, Math.sin(heading) * drift);
    e.draw(out);
  },
};

// ---- Matrix: the picture as an LED panel would show it ----
const MAX_TAPS = 16;
const MATRIX_GRID = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uScale; // how much of the picture the panel takes in
uniform vec2 uFoot;  // one LED's patch of the picture, in uv
uniform int uTaps;   // samples across that patch
void main() {
  vec2 centre = 0.5 + (vUv - 0.5) * uScale;
  float n = float(uTaps);
  vec3 sum = vec3(0.0);
  for (int j = 0; j < ${MAX_TAPS}; j++) {
    if (j >= uTaps) break;
    for (int i = 0; i < ${MAX_TAPS}; i++) {
      if (i >= uTaps) break;
      vec2 uv = centre + ((vec2(float(i), float(j)) + 0.5) / n - 0.5) * uFoot;
      // Past the edge of the picture there is nothing to show.
      vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
      vec3 c = clamp(texture(uSrc, uv).rgb, 0.0, 1.0);
      sum += pow(c, vec3(2.2)) * inside.x * inside.y;
    }
  }
  o = vec4(pow(sum / (n * n), vec3(1.0 / 2.2)), 1.0);
}`;
const MATRIX_LOOK = `${HEAD}
uniform sampler2D uGrid;
uniform vec2 uSize;    // LEDs across and down
uniform vec2 uOrigin;  // the panel's top-left corner, in pixels
uniform float uPitch;  // pixels from one LED to the next
uniform float uBright;
uniform float uGamma;
uniform float uLevels; // the brightest level an LED has
uniform float uDot;    // how much of its square an LED fills
uniform int uShape;    // 0 round, 1 square
uniform float uGlow;

// What an LED gives off for the value it is sent, as a screen has to show it.
vec3 shine(vec3 sent) {
  vec3 duty = pow(clamp(sent * uBright, 0.0, 1.0), vec3(uGamma));
  duty = floor(duty * uLevels + 0.5) / uLevels;
  return pow(duty, vec3(1.0 / 2.2));
}

void main() {
  vec2 cell = (vUv * uRes - uOrigin) / uPitch;
  if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= uSize.x || cell.y >= uSize.y) {
    o = vec4(vec3(0.03), 1.0);
    return;
  }
  vec2 q = fract(cell) - 0.5;
  vec3 led = shine(texelFetch(uGrid, ivec2(cell), 0).rgb);

  // The light between LEDs: their neighbours run together, as behind a diffuser.
  vec2 guv = cell / uSize;
  vec2 g = 1.0 / uSize;
  vec3 soft = texture(uGrid, guv).rgb * 0.4
    + (texture(uGrid, guv + vec2(g.x, 0.0)).rgb + texture(uGrid, guv - vec2(g.x, 0.0)).rgb
     + texture(uGrid, guv + vec2(0.0, g.y)).rgb + texture(uGrid, guv - vec2(0.0, g.y)).rgb) * 0.15;
  soft = shine(soft);

  float r = 0.5 * uDot;
  float d = uShape == 1 ? max(abs(q.x), abs(q.y)) : length(q);
  float aa = 0.75 / uPitch;
  // A lit middle with a soft shoulder, as a lens has.
  float mask = 1.0 - smoothstep(r * 0.7 - aa, r + aa, d);
  // With too few pixels to draw an LED in, each one is its square, as bright as it would be on average.
  float m = 0.85 * uDot;
  float cover = uShape == 1 ? m * m : 0.7854 * m * m;
  mask = mix(cover, mask, smoothstep(2.0, 4.0, uPitch));

  vec3 c = mix(soft * uGlow, led, mask);
  // An LED that is off is still there to be seen.
  c += 0.012 * mask * (1.0 - uGlow);
  o = vec4(c, 1.0);
}`;

// How much of a picture a frame of another shape takes in.
function fitScale(fit, w, h, pictureRatio) {
  if (fit === 'stretch') return [1, 1];
  const k = w / h / pictureRatio;
  if (fit === 'fill') return k > 1 ? [1, 1 / k] : [k, 1];
  return k > 1 ? [k, 1] : [1, 1 / k];
}

const matrix = {
  type: 'matrix',
  inputs: [SRC],
  output: 'field',
  params: [
    num('cols', 1, 512, 64),
    num('rows', 1, 512, 64),
    pick('fit', 'fill', ['fill', 'fit', 'stretch']),
    num('brightness', 0.05, 1, 1),
    num('gamma', 1, 3, 2.2),
    num('bits', 1, 12, 11),
    num('dot', 0.2, 1, 0.8),
    pick('shape', 'round', ['round', 'square']),
    num('glow', 0, 1, 0.2),
  ],
  render(e) {
    const p = e.params, out = e.out;
    const cols = clamp(Math.round(p.cols), 1, 512), rows = clamp(Math.round(p.rows), 1, 512);
    const grid = e.temp('grid', cols, rows, 'rgba8');
    const src = e.input('src');
    if (src) {
      const scale = fitScale(p.fit, cols, rows, out.w / out.h);
      const foot = [scale[0] / cols, scale[1] / rows];
      e.program('grid', MATRIX_GRID).use()
        .tex('uSrc', 0, src).v2('uScale', scale[0], scale[1]).v2('uFoot', foot[0], foot[1])
        .i('uTaps', clamp(Math.ceil(Math.max(foot[0] * out.w, foot[1] * out.h) / 2), 1, MAX_TAPS));
      e.draw(grid);
    } else {
      e.clear(grid);
    }
    // Whole pixels per LED when there is room for at least three.
    let pitch = Math.min(out.w / cols, out.h / rows);
    let x = (out.w - cols * pitch) / 2, y = (out.h - rows * pitch) / 2;
    if (pitch >= 3) {
      pitch = Math.floor(pitch);
      x = Math.round((out.w - cols * pitch) / 2);
      y = Math.round((out.h - rows * pitch) / 2);
    }
    e.program('look', MATRIX_LOOK).use()
      .v2('uRes', out.w, out.h).tex('uGrid', 0, grid.tex).v2('uSize', cols, rows).v2('uOrigin', x, y)
      .f('uPitch', pitch).f('uBright', p.brightness).f('uGamma', p.gamma).f('uLevels', 2 ** Math.round(p.bits) - 1)
      .f('uDot', p.dot).i('uShape', p.shape === 'square' ? 1 : 0).f('uGlow', p.glow);
    e.draw(out);
  },
};

export default [blur, dots, cells, chains, polariscope, reaction, feedback, matrix];
