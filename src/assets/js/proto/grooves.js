// PROTOTYPE, the vinyl direction. Step 1: realistic record grooves (the lab panel). Step 2: the "magic path", where
// content marked data-groove is drawn into a mask (grooves-content.js) and only the grooves under it take its ink.
// One side of a record is cut from a random, music-like signal (grooves-signal.js). Each revolution holds 1.8 s of it;
// the groove swings sideways with the signal and a lathe-style pitch gives loud passages more room, so neighbouring
// grooves can swing hard without touching.
// Rendering: one WebGL2 fragment shader finds the nearest groove to each pixel and shades its V-shaped walls.
import { cutSide, KIND } from "./grooves-signal.js";
import { buildMask } from "./grooves-content.js";

const canvas = document.querySelector("canvas.record");
const status = document.querySelector(".status");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
if (!gl) { status.textContent = "This prototype needs WebGL2."; throw new Error("WebGL2 not available"); }
const MAXT = gl.getParameter(gl.MAX_TEXTURE_SIZE);
const M = MAXT >= 4096 ? 4096 : 2048;   // samples per revolution
const LUT_RES = 0.5;                     // record px per lookup entry
const TW = Math.min(4096, MAXT);         // width of 2D-packed lookup textures

// ---------- Settings ----------
const VIEWS = ["Close", "Macro", "Whole record"];
// How content shows: ink in the grooves, ink on the land between them, the whole area as coloured vinyl, or grooves
// that swell inside the content like an engraving.
const STYLES = ["Groove ink", "Land ink", "Tinted", "Engraved"];
const INKS = [
  { name: "Hot pink", c: "#ff2e88" }, { name: "Cyan", c: "#00a8e8" }, { name: "Cobalt", c: "#2b4fff" },
  { name: "Tomato", c: "#ff4a2e" }, { name: "Violet", c: "#7b2cff" }, { name: "Emerald", c: "#00a676" },
];
const S = { style: 0, ink: 0, widen: 2.4, outside: 0.25, scroll: 0, view: 0, amp: 8, width: 2.4, land: 1.1, stereo: 0.35, pos: 30, dist: 2600, surface: 40, wobble: 1, depth: 1.1, light: 100, elev: 0.8, highlight: 1, wear: 0.35 };
const px1 = (v) => v.toFixed(1) + "px", pct = (v) => Math.round(v * 100) + "%";
const CONTENT_CONTROLS = [
  { key: "widen", label: "Engraved weight", min: 1, max: 5, step: 0.1, fmt: (v) => v.toFixed(1) + "×" },
  { key: "outside", label: "Grooves outside content", min: 0, max: 1, step: 0.05, fmt: pct },
];
const CONTROLS = [
  { key: "amp", label: "Swing (loudest)", min: 0, max: 30, step: 0.5, fmt: (v) => v + "px", relayout: true },
  { key: "width", label: "Groove width", min: 0.8, max: 8, step: 0.1, fmt: px1, relayout: true },
  { key: "land", label: "Gap between grooves", min: 0.2, max: 8, step: 0.1, fmt: px1, relayout: true },
  { key: "stereo", label: "Width wobble (stereo)", min: 0, max: 1, step: 0.05, fmt: pct, relayout: true },
  { key: "pos", label: "Place on the side", min: 0, max: 100, step: 0.5, fmt: (v) => v + "%" },
  { key: "dist", label: "Centre distance", min: 400, max: 8000, step: 50, fmt: (v) => v + "px" },
  { key: "surface", label: "Spin (surface speed)", min: 0, max: 400, step: 5, fmt: (v) => v + "px/s" },
  { key: "wobble", label: "Off-centre wobble", min: 0, max: 6, step: 0.1, fmt: px1 },
  { key: "depth", label: "Wall steepness", min: 0, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "light", label: "Light direction", min: 0, max: 359, step: 1, fmt: (v) => v + "°" },
  { key: "elev", label: "Light height", min: 0.2, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "highlight", label: "Sheen", min: 0, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "wear", label: "Dust and scratches", min: 0, max: 1, step: 0.05, fmt: pct },
];

// ---------- WebGL ----------
const VS = `#version 300 es
in vec2 pos; void main() { gl_Position = vec4(pos, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uCenter;
uniform float uDpr, uZoom, uRot, uRout, uEdge, uLabel, uHole, uAmp, uW, uStereo, uDepth, uLight, uElev, uHi, uWear, uLutRes, uLutMax;
uniform int uN, uM, uK, uLutW, uStyle;
uniform highp sampler2D uSig, uRev, uLut;
uniform sampler2D uMask;
uniform vec2 uMaskSize, uScroll;
uniform float uResY, uWiden, uOutside;
out vec4 outColor;
const float TAU = 6.28318530718;
const vec3 VINYL = vec3(0.955, 0.948, 0.934), BG = vec3(0.885, 0.878, 0.866), LABEL = vec3(0.968, 0.96, 0.944);
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 19.19)); }
// Sample j of revolution k; samples run on into the next or previous revolution, as the groove does.
vec2 sig(int k, int j) {
  if (j < 0) { k -= 1; j += uM; } else if (j >= uM) { k += 1; j -= uM; }
  return texelFetch(uSig, ivec2(j, clamp(k, 0, uN - 1)), 0).rg;
}
float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }

// Dust specks and hairline scratches, fixed to the record so they turn with it.
float wear(vec2 q, float aa, vec2 lxy, out float bright) {
  bright = 0.0;
  if (uWear <= 0.0) return 0.0;
  vec2 c = floor(q / 10.0);
  float dark = 0.0;
  if (hash(c) < 0.008 * uWear) {
    vec2 h = hash2(c * 1.7);
    float rad = 0.35 + 1.1 * h.x * h.x;
    dark = 0.28 * (1.0 - smoothstep(rad - aa, rad + aa, length(q - (c + h) * 10.0)));
  }
  vec2 sc = floor(q / 500.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cell = sc + vec2(i, j);
    if (hash(cell + 7.3) > 0.3 * uWear) continue;
    vec2 h = hash2(cell * 3.1), o = (cell + h) * 500.0;
    float a = hash(cell + 2.2) * TAU, len = 60.0 + 260.0 * hash(cell + 4.4);
    vec2 dir = vec2(cos(a), sin(a)), rel = q - o;
    float along = clamp(dot(rel, dir), -len, len), dd = length(rel - dir * along);
    float line = (1.0 - smoothstep(0.3, 0.3 + aa * 1.5, dd)) * step(0.35, noise(vec2(along / 35.0, h.x * 50.0)));
    dark = max(dark, line * 0.05);
    bright = max(bright, line * 0.08 * max(0.0, dot(vec2(-dir.y, dir.x), lxy)));
  }
  return dark;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  float aa = uZoom / uDpr;                          // record px per device px
  vec2 d = (p - uCenter) * aa;
  float r = length(d);
  vec2 er = d / max(r, 1e-4), et = vec2(-er.y, er.x);
  float cr = cos(uRot), sr = sin(uRot);
  vec2 q = vec2(cr * d.x + sr * d.y, -sr * d.x + cr * d.y);   // record-fixed coordinates
  float phi = fract(atan(q.y, q.x) / TAU);
  float la = radians(uLight);
  vec3 L = normalize(vec3(cos(la), sin(la), uElev)), H = normalize(L + vec3(0.0, 0.0, 1.0));
  // The content mask covers the whole page, so look it up at this pixel's place on the page.
  vec2 muv = (vec2(p.x, uResY - p.y) / uDpr + uScroll) / uMaskSize;
  vec4 mk = all(greaterThanEqual(muv, vec2(0.0))) && all(lessThanEqual(muv, vec2(1.0))) ? texture(uMask, muv) : vec4(0.0);
  float mA = mk.a;
  vec3 ink = mk.rgb / max(mk.a, 1e-4);
  float widen = uStyle == 3 ? mix(1.0, uWiden, mA) : 1.0;

  if (r > uEdge + aa) {                              // off the record: the table, with the record's soft shadow
    outColor = vec4(BG * (1.0 - 0.1 * exp(-(r - uEdge) / max(8.0 * aa, uEdge * 0.01))), 1.0); return;
  }
  if (r < uHole) { outColor = vec4(BG * 0.8, 1.0); return; }
  if (r < uLabel) {                                  // paper label, plain for now
    vec3 c = LABEL * (0.985 + 0.015 * noise(q / 1.5)) * (1.0 - 0.04 * smoothstep(uLabel - 3.0 * aa, uLabel, r));
    outColor = vec4(c, 1.0); return;
  }

  float x = uRout - r;                               // distance inward from the first groove
  float li = clamp(x / uLutRes, 0.0, uLutMax);
  int ii = int(li);
  int L0 = int(texelFetch(uLut, ivec2(ii % uLutW, ii / uLutW), 0).r + 0.5);
  vec2 rev0 = texelFetch(uRev, ivec2(L0, 0), 0).rg;
  float step0 = texelFetch(uRev, ivec2(L0 + 1, 0), 0).r - rev0.r;
  float loud = rev0.g;
  float lod = smoothstep(1.4, 3.0, step0 / aa);      // 1 where single grooves can be drawn, 0 where they blur together

  vec3 col;
  // Far away the grooves blur into a sheen: loud passages scatter it, quiet ones and gaps keep a crisp light bar.
  float THa = dot(vec3(et, 0.0), H);
  vec3 far = VINYL * mix(1.0, 0.91, clamp(uW / step0, 0.0, 1.0) * (0.7 + 0.3 * loud))
    + pow(max(0.0, 1.0 - THa * THa), mix(240.0, 30.0, loud)) * mix(0.14, 0.05, loud) * uHi;
  float wf = clamp(uW * widen / step0, 0.0, 1.0);
  far = mix(far, ink * 0.92, (uStyle == 1 ? 1.0 - wf : uStyle == 2 ? 1.0 : wf) * mA);
  col = far;

  if (lod > 0.0) {
    // The nearest groove among the candidates around the lookup's row.
    int k0 = max(L0 - uK, 0), k1 = min(L0 + uK + 1, uN - 1);
    float s = phi * float(uM);
    int i0 = min(int(s), uM - 1); float fs = s - float(i0);
    float ds = TAU * r / float(uM);
    float best = 1e9, bPerp = 0.0, bSlope = 0.0, bHw = 1.0;
    float pk = texelFetch(uRev, ivec2(k0, 0), 0).r;
    for (int k = k0; k <= k1; k++) {
      float pk1 = texelFetch(uRev, ivec2(k + 1, 0), 0).r;
      float rn = uRout - mix(pk, pk1, phi);
      float reach = uAmp + uW * (1.0 + uStereo) * widen + 2.0 * aa;
      if (abs(r - rn) > reach + (pk1 - pk)) { pk = pk1; continue; }   // too far away to be the nearest
      // Catmull-Rom through four samples: a smooth curve with a continuous slope.
      vec2 p0 = sig(k, i0 - 1), p1 = sig(k, i0), p2 = sig(k, i0 + 1), p3 = sig(k, i0 + 2);
      vec2 c1 = p2 - p0, c2 = 2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3, c3 = -p0 + 3.0 * p1 - 3.0 * p2 + p3;
      vec2 v = p1 + 0.5 * fs * (c1 + fs * (c2 + fs * c3));
      float dv = 0.5 * (c1.x + fs * (2.0 * c2.x + 3.0 * fs * c3.x));
      float slope = uAmp * dv / ds - (pk1 - pk) / (TAU * r);
      float rc = rn + uAmp * v.x;
      float perp = (r - rc) * inversesqrt(1.0 + slope * slope);
      float hw = 0.5 * uW * max(0.35, 1.0 + uStereo * v.y) * widen;
      if (widen > 1.0) hw = min(hw, 0.46 * (pk1 - pk));   // engraved grooves swell but never merge
      float sd = abs(perp) - hw;
      if (sd < best) { best = sd; bPerp = perp; bSlope = slope; bHw = hw; }
      pk = pk1;
    }
    // V-shaped groove: two walls meeting in a slightly rounded bottom, flat polished land between grooves.
    float cov = 1.0 - smoothstep(-aa, aa, best);
    float t = clamp(bPerp / bHw, -1.0, 1.0);
    vec2 N2 = normalize(er - bSlope * et), T2 = vec2(-N2.y, N2.x);
    float wall = sign(t) * smoothstep(0.0, 0.35, abs(t));
    vec3 nrm = normalize(vec3(-wall * uDepth * N2, 1.0));
    float lam = clamp(dot(nrm, L) / L.z, 0.45, 1.35);
    float ao = mix(0.84, 1.0, smoothstep(0.0, 0.9, abs(t)));
    float g = mix(1.0, lam * ao, cov);
    // The light bar: walls reflect along the groove direction, so swinging grooves break it into glints.
    float TH = dot(vec3(T2, 0.0), H);
    float an = pow(max(0.0, 1.0 - TH * TH), 140.0);
    float anLand = pow(max(0.0, 1.0 - THa * THa), 140.0);          // the flat land between grooves follows the circle
    float glint = max(0.0, pow(max(dot(nrm, H), 0.0), 40.0) - pow(H.z, 40.0)) * cov;
    // The magic path: under content, the chosen part of the surface takes the ink, keeping the groove's light and shade.
    float relief = mix(1.0, lam * ao, cov);
    float inkAmt = (uStyle == 1 ? 1.0 - cov : uStyle == 2 ? 1.0 : cov) * mA;
    vec3 inked = ink * clamp(0.2 + 0.8 * relief, 0.0, 1.2);
    vec3 near = mix(VINYL * g, inked, inkAmt) + (mix(anLand * 0.035, an * 0.13, cov) + glint * 0.3) * uHi * (1.0 - 0.5 * inkAmt);
    col = mix(far, near, lod);
  }

  // Outside content the grooves can fade away to plain white vinyl.
  float vis = mix(uOutside, 1.0, mA);
  col = mix(VINYL, col, vis);
  // The pressing isn't perfectly flat: a very soft shading fixed to the record shows it turning.
  col *= 1.0 + (noise(q / 2600.0 + 3.0) - 0.5) * 0.025;
  float bright;
  float dark = wear(q, aa, L.xy, bright);
  col = col * (1.0 - dark * vis) + bright * vis;
  col *= 1.0 - 0.06 * smoothstep(uEdge - 6.0 * aa, uEdge, r);     // rounded rim
  col = mix(BG, col, smoothstep(uEdge + aa, uEdge - aa, r));
  outColor = vec4(col, 1.0);
}`;
function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(prog, "pos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
const U = new Proxy({}, { get: (c, k) => (c[k] ??= gl.getUniformLocation(prog, k)) });
function makeTex(unit, name) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform1i(U[name], unit);
  return (internal, format, w, h, data) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.FLOAT, data); };
}
const upSig = makeTex(0, "uSig"), upRev = makeTex(1, "uRev"), upLut = makeTex(2, "uLut");
const maskTex = gl.createTexture();
gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, maskTex);
for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
gl.uniform1i(U.uMask, 3);
let maskSize = [1, 1], maskBusy = false, maskAgain = false;
// Redraws the content mask (on load, when fonts land, on resize, when the ink changes) and uploads it.
async function refreshMask() {
  if (maskBusy) { maskAgain = true; return; }
  maskBusy = true;
  const m = await buildMask({ dpr, maxSide: Math.min(MAXT, 8192) });
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, maskTex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.canvas);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  maskSize = [m.width, m.height];
  document.documentElement.classList.add("grooved");
  maskBusy = false;
  if (maskAgain) { maskAgain = false; refreshMask(); }
  draw();
}

// ---------- The side and its layout ----------
let side = null, P = null, end = 0;
// Groove pitch per revolution, like a cutting lathe with look-ahead: each step leaves room for the groove width, the
// gap, and however far the next groove swings towards this one. Lead-in, gaps and run-out are cut at a wide pitch.
function layout() {
  const { N, D, V, kind, loud } = side, base = S.width + S.land;
  const req = new Float32Array(N);
  for (let n = 0; n < N; n++) req[n] = base + S.amp * D[n] + S.width * S.stereo * V[n];
  P = new Float32Array(N + 1);
  for (let n = 0; n < N; n++) {
    const wide = kind[n] === KIND.LEADIN ? 7 : kind[n] === KIND.GAP ? 3.5 : kind[n] === KIND.RUNOUT ? 12 : 0;
    P[n + 1] = P[n] + Math.max(req[n], n ? req[n - 1] : 0, base * wide);
  }
  end = P[N];
  if (N + 1 > MAXT) throw new Error("Side too long for this GPU");
  const rev = new Float32Array((N + 1) * 2);
  for (let n = 0; n <= N; n++) { rev[n * 2] = P[n]; rev[n * 2 + 1] = loud[Math.min(n, N - 1)]; }
  upRev(gl.RG32F, gl.RG, N + 1, 1, rev);
  // Lookup: for every half record-px inward, the last groove that starts before it.
  const count = Math.ceil(end / LUT_RES) + 2, h = Math.ceil(count / TW), lut = new Float32Array(TW * h);
  for (let i = 0, n = 0; i < TW * h; i++) { const x = i * LUT_RES; while (n < N - 1 && P[n + 1] <= x) n++; lut[i] = n; }
  upLut(gl.R32F, gl.RED, TW, h, lut);
  gl.uniform1f(U.uLutMax, count - 1); gl.uniform1i(U.uLutW, TW);
  gl.uniform1i(U.uK, Math.min(8, 1 + Math.ceil((S.amp + S.width * S.stereo) / base)));
  updateNow();
}
function newSide(seed) {
  status.textContent = "Cutting a new side…"; status.hidden = false;
  setTimeout(() => {
    side = cutSide(seed, M, MAXT - 1);
    upSig(gl.RG16F, gl.RG, M, side.N, side.sig);
    gl.uniform1i(U.uN, side.N); gl.uniform1i(U.uM, M);
    layout(); renderTracks();
    status.hidden = true;
    const url = new URL(location); url.searchParams.set("seed", seed); history.replaceState(null, "", url);
    draw();
  }, 30);
}

// ---------- Size, geometry, loop ----------
let W = 0, H = 0, dpr = 1, rot = 0.4, geo = {};
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  W = Math.round(innerWidth * dpr); H = Math.round(innerHeight * dpr);
  canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H);
  draw();
}
function geometry() {
  const Wc = W / dpr, Hc = H / dpr;
  if (S.view === 2) {
    // The whole record fits the screen. Its proportions follow a 12" LP: grooves from the edge to about 45% of the
    // radius, then the run-out and the label.
    const Rout = end / 0.55;
    return { Rout, zoom: Rout / (0.46 * Math.min(Wc, Hc)), cx: W / 2, cy: H / 2, omega: (33.333 / 60) * Math.PI * 2 };
  }
  // A close view: the centre sits far below the screen, at "centre distance" from the middle of the screen.
  const zoom = S.view === 1 ? 0.25 : 1, Rout = S.dist + (S.pos / 100) * end;
  return { Rout, zoom, cx: W / 2, cy: H / 2 - (S.dist / zoom) * dpr, omega: S.surface / S.dist };
}
function draw() {
  if (!side || !W) return;
  geo = geometry();
  const { Rout, zoom } = geo, wob = (S.wobble / zoom) * dpr;
  const follow = S.scroll && S.view !== 2 ? scrollY * dpr : 0;   // the record can scroll with the page
  gl.uniform2f(U.uCenter, geo.cx + Math.cos(rot) * wob, geo.cy + follow + Math.sin(rot) * wob);
  gl.uniform2f(U.uMaskSize, maskSize[0], maskSize[1]); gl.uniform2f(U.uScroll, scrollX, scrollY); gl.uniform1f(U.uResY, H);
  gl.uniform1i(U.uStyle, S.style); gl.uniform1f(U.uWiden, S.widen); gl.uniform1f(U.uOutside, S.outside);
  gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uZoom, zoom); gl.uniform1f(U.uRot, rot);
  gl.uniform1f(U.uRout, Rout); gl.uniform1f(U.uEdge, Rout + Math.max(4 * (S.width + S.land), Rout * 0.004));
  const inner = Rout - end;
  gl.uniform1f(U.uLabel, Math.max(0, inner * 0.8)); gl.uniform1f(U.uHole, S.view === 2 ? Rout * 0.024 : 0);
  gl.uniform1f(U.uAmp, S.amp); gl.uniform1f(U.uW, S.width); gl.uniform1f(U.uStereo, S.stereo);
  gl.uniform1f(U.uDepth, S.depth); gl.uniform1f(U.uLight, S.light); gl.uniform1f(U.uElev, S.elev);
  gl.uniform1f(U.uHi, S.highlight); gl.uniform1f(U.uWear, S.wear); gl.uniform1f(U.uLutRes, LUT_RES);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
let last = 0, running = false;
function frame(ts) {
  if (!running) return;
  const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
  rot = (rot - (geo.omega || 0) * dt) % (Math.PI * 2);   // clockwise, like a turntable
  draw();
  requestAnimationFrame(frame);
}
function start() { if (running || reduce) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
function stop() { running = false; }
document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
let rt = 0; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { resize(); setStyle(S.style); refreshMask(); }, 120); });
addEventListener("scroll", () => { if (!running) draw(); }, { passive: true });
let mt = 0; new ResizeObserver(() => { clearTimeout(mt); mt = setTimeout(refreshMask, 150); }).observe(document.body);

// ---------- Picker (views) and panel ----------
const picker = document.querySelector(".proto-picker"), hl = picker.querySelector(".proto-picker-highlight");
const items = [...picker.querySelectorAll(".proto-picker-item")];
function setStyle(i) {
  S.style = i;
  items.forEach((el, j) => { el.toggleAttribute("data-active", j === i); if (j === i) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); });
  hl.style.width = items[i].offsetWidth + "px"; hl.style.transform = `translateX(${items[i].offsetLeft}px)`;
  const url = new URL(location); url.searchParams.set("v", i + 1); history.replaceState(null, "", url);
  draw();
}
items.forEach((el, i) => el.addEventListener("click", () => setStyle(i)));
document.addEventListener("keydown", (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= items.length) setStyle(n - 1);
  else if (e.key === "ArrowRight") setStyle((S.style + 1) % items.length);
  else if (e.key === "ArrowLeft") setStyle((S.style + items.length - 1) % items.length);
});
function setView(i) {
  S.view = i;
  body.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.view === i)));
  draw();
}

const body = document.getElementById("proto-panel-body");
const slider = (c) => `<div class="pp-row"><label for="pp-${c.key}">${c.label}<output id="ppo-${c.key}">${c.fmt(S[c.key])}</output></label><input type="range" id="pp-${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" value="${S[c.key]}"></div>`;
body.innerHTML = `<p class="pp-h">Content</p><div class="pp-grid" style="grid-template-columns:repeat(3,1fr)">${INKS.map((k, i) => `<button type="button" data-ink="${i}"><span class="sw" style="background:${k.c}"></span>${k.name.split(" ").pop()}</button>`).join("")}</div>` +
  CONTENT_CONTROLS.map(slider).join("") +
  `<button type="button" class="pp-btn" id="pp-scroll" aria-pressed="false">Record stays put while scrolling</button>
  <p class="pp-h">View</p><div class="pp-grid" style="grid-template-columns:repeat(3,1fr)">${VIEWS.map((v, i) => `<button type="button" data-view="${i}">${v}</button>`).join("")}</div>
  <p class="pp-h">This side</p><p class="pp-now" id="pp-now"></p><ol class="pp-tracks" id="pp-tracks"></ol>
  <button type="button" class="pp-btn" id="pp-new">Cut a new side</button>` +
  `<p class="pp-h">Grooves</p>` + CONTROLS.map(slider).join("") +
  `<button type="button" class="pp-btn" id="pp-copy">Copy settings</button>`;
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
function renderTracks() {
  document.getElementById("pp-tracks").innerHTML = side.tracks.map((t, i) => `<li><button type="button" data-track="${i}"><b>${t.name}</b> · ${fmtTime(t.seconds)}<span>${t.info}</span></button></li>`).join("");
  body.querySelectorAll("[data-track]").forEach((b) => b.addEventListener("click", () => {
    const t = side.tracks[+b.dataset.track];
    setControl("pos", Math.round(((P[t.row0] + P[t.row1]) / 2 / end) * 2000) / 20);
  }));
  updateNow();
}
// Which track sits under the middle of the screen in the close views.
function updateNow() {
  if (!side || !P) return;
  const x = (S.pos / 100) * end;
  let row = 0; while (row < side.N - 1 && P[row + 1] <= x) row++;
  const i = side.tracks.findIndex((t) => row >= t.row0 && row < t.row1);
  body.querySelectorAll("[data-track]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.track === i)));
  document.getElementById("pp-now").textContent = i >= 0 ? `Middle of the screen: ${side.tracks[i].name}` : "Middle of the screen: between tracks";
}
function setControl(key, v) {
  S[key] = v;
  const el = document.getElementById("pp-" + key); if (el) el.value = v;
  const c = [...CONTENT_CONTROLS, ...CONTROLS].find((c) => c.key === key);
  document.getElementById("ppo-" + key).textContent = c.fmt(v);
  if (c.relayout) layout(); else if (side) updateNow();
  draw();
}
for (const c of [...CONTENT_CONTROLS, ...CONTROLS]) {
  const el = document.getElementById("pp-" + c.key);
  el.addEventListener("input", () => setControl(c.key, parseFloat(el.value)));
}
body.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => setView(+b.dataset.view)));
function setInk(i) {
  S.ink = i;
  body.querySelectorAll("[data-ink]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.ink === i)));
  document.documentElement.style.setProperty("--groove-ink", INKS[i].c);
  refreshMask();
}
body.querySelectorAll("[data-ink]").forEach((b) => b.addEventListener("click", () => setInk(+b.dataset.ink)));
const scrollBtn = document.getElementById("pp-scroll");
scrollBtn.addEventListener("click", () => {
  S.scroll = S.scroll ? 0 : 1;
  scrollBtn.setAttribute("aria-pressed", String(!!S.scroll));
  scrollBtn.textContent = S.scroll ? "Record scrolls with the page" : "Record stays put while scrolling";
  draw();
});
document.getElementById("pp-new").addEventListener("click", () => newSide((Math.random() * 2 ** 31) | 0));
document.getElementById("pp-copy").addEventListener("click", async (e) => {
  const text = `style: ${STYLES[S.style]} · ink: ${INKS[S.ink].name} (${INKS[S.ink].c}) · record ${S.scroll ? "scrolls with page" : "stays put"} · seed: ${side.seed} · view: ${VIEWS[S.view]} · ` + [...CONTENT_CONTROLS, ...CONTROLS].map((c) => `${c.label.toLowerCase()}: ${c.fmt(S[c.key])}`).join(" · ");
  try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; } catch { e.target.textContent = "See console"; console.log(text); }
  setTimeout(() => (e.target.textContent = "Copy settings"), 1500);
});
const toggle = document.querySelector(".proto-panel-toggle");
const setOpen = (open) => { body.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); };
toggle.addEventListener("click", () => setOpen(body.hidden));
if (innerWidth < 640) setOpen(false);

// ---------- Go ----------
const params = new URLSearchParams(location.search);
resize();
setView(0);
setStyle(Math.min(items.length - 1, Math.max(0, (parseInt(params.get("v"), 10) || 1) - 1)));
newSide(parseInt(params.get("seed"), 10) || 20261129);
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute("data-ready", "")));
start();
// Canvas text needs the webfont loaded first (the FontFace API is more reliable for canvas than CSS alone).
try {
  const face = new FontFace("Mona Sans", 'url("/assets/fonts/Mona-Sans.var.woff2") format("woff2")', { weight: "200 900", stretch: "75% 125%" });
  document.fonts.add(await face.load());
} catch {}
await document.fonts.ready;
setInk(0);
document.fonts.addEventListener("loadingdone", () => refreshMask());
