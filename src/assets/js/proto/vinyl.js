// PROTOTYPE: a spinning white record whose grooves are invisible except where they pass through content, which
// lights them in a single ink (duotone: vinyl white + one colour).
// Content → canvas mask → signed distance field → half-float texture → one fragment shader.
const canvas = document.querySelector(".hero canvas");
const hero = canvas.parentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Settings ----------
const INKS = [
  { name: "Hot pink", c: "#ff2e88" }, { name: "Cyan", c: "#00a8e8" }, { name: "Cobalt", c: "#2b4fff" },
  { name: "Tomato", c: "#ff4a2e" }, { name: "Violet", c: "#7b2cff" }, { name: "Emerald", c: "#00a676" },
];
const S = { algo: 0, ink: 0, spacing: 6, line: 1.3, surface: 40, wobble: 1.0, dist: 1.8, angle: 270, amp: 0.55, scale: 560, emboss: 2.5, band: 13, bgAmp: 0.12, depth: 0.6, highlight: 1, light: 125, relief: 0.8, ripple: 0.4, mark: 0 };
const ALGOS = ["Topographic", "Polynomial", "Interference"];
const CONTROLS = [
  { key: "spacing", label: "Line spacing", min: 3, max: 20, step: 0.5, fmt: (v) => v + "px" },
  { key: "line", label: "Line width", min: 0.6, max: 4, step: 0.1, fmt: (v) => v.toFixed(1) + "px" },
  { key: "amp", label: "Field strength", min: 0, max: 3, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "emboss", label: "Edge lines (emboss)", min: 0, max: 8, step: 0.5, fmt: (v) => v },
  { key: "band", label: "Edge band", min: 2, max: 30, step: 1, fmt: (v) => v + "px" },
  { key: "scale", label: "Feature size", min: 120, max: 1200, step: 20, fmt: (v) => v + "px" },
  { key: "surface", label: "Spin (surface speed)", min: 0, max: 300, step: 5, fmt: (v) => v + "px/s" },
  { key: "wobble", label: "Wobble", min: 0, max: 5, step: 0.1, fmt: (v) => v.toFixed(1) + "px" },
  { key: "dist", label: "Centre distance (× width)", min: 0.3, max: 5, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "angle", label: "Centre direction", min: 0, max: 359, step: 1, fmt: (v) => ({ 0: "right", 90: "above", 180: "left", 270: "below" }[v] ?? v + "°") },
  { key: "bgAmp", label: "Topography away from content", min: 0, max: 1, step: 0.02, fmt: (v) => Math.round(v * 100) + "%" },
  { key: "relief", label: "Vinyl relief visible", min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + "%" },
  { key: "depth", label: "Groove depth", min: 0, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "highlight", label: "Vinyl highlight", min: 0, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) },
  { key: "light", label: "Light direction", min: 0, max: 359, step: 1, fmt: (v) => v + "°" },
  { key: "ripple", label: "Pointer ripple", min: 0, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2) },
];

// Wordmarks: each is drawn into the mask. Sizes are fractions of the hero width (capped by height).
const MARKS = [
  { name: "Condensed", lines: ["BRODEN", "SUFFERN"], weight: 900, stretch: "condensed", tracking: -0.01, leading: 0.86, width: 0.42, maxH: 0.44 },
  { name: "Lowercase", lines: ["broden suffern"], weight: 820, stretch: "normal", tracking: -0.045, leading: 1, width: 0.6, maxH: 0.24 },
  { name: "Spaced", lines: ["BRODEN SUFFERN"], weight: 760, stretch: "expanded", tracking: 0.08, leading: 1, width: 0.62, maxH: 0.14 },
];

// ---------- WebGL ----------
const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false });
if (!gl) { hero.style.background = "#f4f2ee"; throw new Error("WebGL2 not available"); }
const VS = `#version 300 es
in vec2 pos; void main() { gl_Position = vec4(pos, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uCenter, uMouse;
uniform float uTime, uDpr, uSpacing, uLine, uRot, uWobble, uAmp, uScale, uRipple, uAlgo, uR0, uEmboss, uBand, uBgAmp, uDepth, uHighlight, uLight, uRelief;
uniform vec3 uInk; uniform sampler2D uSdf;
out vec4 outColor;
const vec3 VINYL = vec3(0.957, 0.949, 0.933), GROOVE = vec3(0.80, 0.79, 0.77);
const float TAU = 6.2831853;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(17.1, 9.2); a *= 0.5; } return v; }
float sdf(vec2 p) { return texture(uSdf, vec2(p.x / uRes.x, 1.0 - p.y / uRes.y)).r; }

// The shaped surface on the record, in record-fixed coordinates q. Its contour lines are the grooves.
float field(vec2 q) {
  float L = uScale * uDpr, sp = uSpacing * uDpr;
  if (uAlgo < 0.5) {
    // Topographic: domain-warped noise (noise fed through noise) for marbled, flowing shapes with islands.
    vec2 x = q / L;
    vec2 w = vec2(fbm(x + vec2(1.7, 9.2)), fbm(x + vec2(8.3, 2.8)));
    vec2 w2 = vec2(fbm(x + 3.0 * w + vec2(4.1, 1.3)), fbm(x + 3.0 * w + vec2(6.2, 7.9)));
    return (fbm(x + 3.0 * w2) - 0.5) * uAmp * sp * 26.0;
  }
  // Sites fixed to the record, spaced around the ring that passes the screen; only nearby ones are summed.
  float N = max(6.0, floor(TAU * uR0 / (L * 1.4))), dA = TAU / N;
  float phi = atan(q.y, q.x), k0 = floor(phi / dA);
  float sum = 0.0;
  for (int j = -2; j <= 2; j++) {
    float k = mod(k0 + float(j), N);
    float a = (k + 0.2 + 0.6 * h1(k)) * dA, rad = uR0 + (h1(k + 13.0) - 0.5) * L * 2.2;
    vec2 s = rad * vec2(cos(a), sin(a)), d = q - s;
    if (uAlgo < 1.5) {
      // Polynomial: a cubic surface per site (saddles, lobes, ridges), each with its own coefficients, blended by a window.
      float t = h1(k + 5.0) * TAU; vec2 u = mat2(cos(t), sin(t), -sin(t), cos(t)) * d / L;
      vec4 c = vec4(h1(k + 1.0), h1(k + 2.0), h1(k + 3.0), h1(k + 4.0)) * 2.0 - 1.0;
      float P = c.x * u.x * u.x * u.x + c.y * u.y * u.y * u.y + c.z * u.x * u.y * 2.0 + c.w * (u.x * u.x - u.y * u.y) * 1.5 + (u.x * u.x + u.y * u.y) * 0.4;
      sum += P * exp(-dot(u, u) * 0.9);
    } else {
      // Interference: circular waves from each site, fading with distance.
      float r = length(d) / L;
      sum += sin(r * (5.0 + 4.0 * h1(k + 7.0)) + h1(k + 8.0) * TAU) * exp(-r * r * 0.35) * 0.6;
    }
  }
  return sum * uAmp * sp * 9.0;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  float sp = uSpacing * uDpr;
  vec2 c = uCenter + vec2(cos(uRot), sin(uRot)) * uWobble * uDpr;   // off-centre pressing
  vec2 d = p - c;
  float r = length(d);
  float cr = cos(-uRot), sr = sin(-uRot);
  vec2 q = vec2(cr * d.x - sr * d.y, sr * d.x + cr * d.y);           // fixed to the record
  float md = length(p - uMouse), rip = uRipple * exp(-md * md / pow(150.0 * uDpr, 2.0)) * sin(md / (11.0 * uDpr) - uTime * 5.0) * 0.6 * sp;
  // Content raises the surface (lines pack along its edges); the grooves turn topographic only as they near it.
  float D = sdf(p);
  float near = 1.0 - smoothstep(0.0, uBand * uDpr * 5.0, D);
  float emb = uEmboss * sp * (1.0 - smoothstep(-uBand * uDpr, 0.0, D));
  float f = (r + field(q) * mix(uBgAmp, 1.0, near) + rip + emb) / sp + atan(q.y, q.x) / TAU;   // one spiral groove

  // Groove relief: a V-shaped profile across each groove; its slope gives a surface normal per pixel.
  vec2 gf = vec2(dFdx(f), dFdy(f));
  float fw = max(length(gf), 1e-5), fr = fract(f) - 0.5;
  float detail = smoothstep(0.5, 0.22, fw);                          // fade relief where grooves get too dense to draw
  vec3 n = normalize(vec3(-sign(fr) * gf * uDepth * sp * detail, 1.0));
  float la = radians(uLight);
  vec3 L = normalize(vec3(cos(la), sin(la), 0.85)), H = normalize(L + vec3(0.0, 0.0, 1.0));
  float shade = clamp(0.9 + 0.1 * dot(n, L) / L.z, 0.72, 1.08);      // 1.0 on flat vinyl; walls lit or shadowed
  float ao = mix(0.93, 1.0, smoothstep(0.0, 0.28, abs(fr)));         // groove bottoms see less light
  ao = mix(1.0, ao, detail);
  // Vinyl's streak: anisotropic reflection along the groove direction, which stays put while the record turns.
  vec3 T = vec3(normalize(vec2(-gf.y, gf.x)), 0.0);
  float TH = dot(T, H), aniso = pow(sqrt(max(0.0, 1.0 - TH * TH)), 90.0);
  float glint = pow(max(dot(n, H), 0.0), 60.0) * detail;
  // The pressing isn't perfectly flat: very soft shading fixed to the record shows it turning.
  float warpLight = (fbm(q / (900.0 * uDpr) + 3.0) - 0.5) * 0.06;
  vec3 vinyl = VINYL * (shade * ao + warpLight) + vec3(1.0) * (aniso * 0.07 + glint * 0.05) * uHighlight;
  vec2 cell = vec2(floor(r / (7.0 * uDpr)), floor(atan(q.y, q.x) * r / (7.0 * uDpr)));
  vinyl -= step(0.9978, hash(cell)) * 0.08;                          // dust turning with the record
  vec3 col = mix(VINYL, vinyl, uRelief);
  // Inside content the groove bottom shows the ink.
  float dpx = abs(fr) / fw;
  float line = (1.0 - smoothstep(uLine * uDpr * 0.5 - 0.6, uLine * uDpr * 0.5 + 0.6, dpx)) * smoothstep(0.55, 0.3, fw);
  float inside = smoothstep(0.8 * uDpr, -0.8 * uDpr, D);
  col = mix(col, uInk * mix(1.0, shade, 0.5), line * inside);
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
const tex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.uniform1i(U.uSdf, 0);

// ---------- Signed distance field of the content ----------
// Exact Euclidean distance transform (Felzenszwalb & Huttenlocher), as used in Mapbox's tiny-sdf.
const INF = 1e20;
function edt1d(grid, offset, stride, length, f, v, z) {
  v[0] = 0; z[0] = -INF; z[1] = INF; f[0] = grid[offset];
  for (let q = 1, k = 0, s = 0; q < length; q++) {
    f[q] = grid[offset + q * stride];
    const q2 = q * q;
    do { const r = v[k]; s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < length; q++) { while (z[k + 1] < q) k++; const r = v[k], qr = q - r; grid[offset + q * stride] = f[r] + qr * qr; }
}
function edt(grid, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
}
function buildSdf(W, H, dpr) {
  const scale = Math.min(1, 1600 / W);
  const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const cssW = W / dpr, cssH = H / dpr, portrait = cssH > cssW, M = MARKS[S.mark];
  const margin = Math.max(24, cssW * 0.07);
  g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
  // Width goes in the font shorthand: setting ctx.font resets ctx.fontStretch.
  const setSize = (px) => { g.font = `${M.weight} ${M.stretch} ${px}px "Mona Sans", system-ui, sans-serif`; if ("letterSpacing" in g) g.letterSpacing = `${M.tracking * px}px`; };
  setSize(100);
  const widest = Math.max(...M.lines.map((l) => g.measureText(l).width));
  const targetW = portrait ? cssW - margin * 2 : Math.max(cssW * M.width, 280);
  const size = Math.min((targetW / widest) * 100, cssH * M.maxH / M.lines.length) * dpr * scale;
  setSize(size);
  const x = margin * dpr * scale, top = h * (portrait ? 0.34 : 0.38);
  M.lines.forEach((l, i) => g.fillText(l, x, top + size * 0.72 + i * size * M.leading));
  const img = g.getImageData(0, 0, w, h).data, outer = new Float64Array(w * h), inner = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) { const a = img[i * 4 + 3] / 255; outer[i] = a > 0.5 ? 0 : INF; inner[i] = a > 0.5 ? INF : 0; }
  edt(outer, w, h); edt(inner, w, h);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = (Math.sqrt(outer[i]) - Math.sqrt(inner[i])) / scale;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, out);
}

// ---------- Size, pointer, loop ----------
let W = 0, H = 0, dpr = 1;
const mouse = { x: -1e4, y: -1e4 };
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  const r = hero.getBoundingClientRect();
  W = Math.round(r.width * dpr); H = Math.round(r.height * dpr);
  canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H);
  buildSdf(W, H, dpr);
  draw();
}
hero.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); mouse.x = (e.clientX - r.left) * dpr; mouse.y = (r.bottom - e.clientY) * dpr; });
hero.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1e4; });

const hex = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
let time = 0, rot = 0.7;
function draw() {
  const a = (S.angle * Math.PI) / 180;
  gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uTime, time); gl.uniform1f(U.uRot, rot);
  gl.uniform2f(U.uCenter, W * 0.5 + Math.cos(a) * S.dist * W, H * 0.5 + Math.sin(a) * S.dist * W);
  gl.uniform2f(U.uMouse, mouse.x, mouse.y);
  for (const k of ["spacing", "line", "wobble", "amp", "scale", "ripple", "emboss", "band", "bgAmp", "depth", "highlight", "light", "relief"]) gl.uniform1f(U["u" + k[0].toUpperCase() + k.slice(1)], S[k]);
  gl.uniform1f(U.uAlgo, S.algo); gl.uniform1f(U.uR0, S.dist * W);
  gl.uniform3f(U.uInk, ...hex(INKS[S.ink].c));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
let last = 0, running = false;
function frame(ts) {
  if (!running) return;
  const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts; time += dt;
  // Surface speed (css px/s) at the middle of the screen → angular speed of the record.
  rot = (rot + (S.surface / Math.max(1, S.dist * (W / dpr))) * dt) % (Math.PI * 2);
  draw();
  requestAnimationFrame(frame);
}
function start() { if (running || reduce) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
function stop() { running = false; }
new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? start() : stop())).observe(hero);
document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
let rt = 0; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(resize, 120); }).observe(hero);

// ---------- Picker (field algorithms) and panel ----------
const picker = document.querySelector(".proto-picker"), hl = picker.querySelector(".proto-picker-highlight");
const items = [...picker.querySelectorAll(".proto-picker-item")];
function setAlgo(i) {
  S.algo = i;
  items.forEach((el, j) => { el.toggleAttribute("data-active", j === i); if (j === i) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); });
  hl.style.width = items[i].offsetWidth + "px"; hl.style.transform = `translateX(${items[i].offsetLeft}px)`;
  const url = new URL(location); url.searchParams.set("v", i + 1); history.replaceState(null, "", url);
  if (W) draw();
}
items.forEach((el, i) => el.addEventListener("click", () => setAlgo(i)));
document.addEventListener("keydown", (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= items.length) setAlgo(n - 1);
  else if (e.key === "ArrowRight") setAlgo((S.algo + 1) % items.length);
  else if (e.key === "ArrowLeft") setAlgo((S.algo + items.length - 1) % items.length);
});
addEventListener("resize", () => setAlgo(S.algo));

const body = document.getElementById("proto-panel-body");
body.innerHTML = `<p class="pp-h">Wordmark</p><div class="pp-grid" style="grid-template-columns:repeat(3,1fr)">${MARKS.map((m, i) => `<button type="button" data-mark="${i}">${m.name}</button>`).join("")}</div><p class="pp-h">Ink</p><div class="pp-grid" style="grid-template-columns:repeat(3,1fr)">${INKS.map((k, i) => `<button type="button" data-ink="${i}"><span class="sw" style="background:${k.c}"></span>${k.name.split(" ").pop()}</button>`).join("")}</div>` +
  CONTROLS.map((c) => `<div class="pp-row"><label for="pp-${c.key}">${c.label}<output id="ppo-${c.key}">${c.fmt(S[c.key])}</output></label><input type="range" id="pp-${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" value="${S[c.key]}"></div>`).join("") +
  `<button type="button" class="pp-btn" id="pp-copy">Copy settings</button>`;
function markInk() {
  body.querySelectorAll("[data-ink]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.ink === S.ink)));
  document.documentElement.style.setProperty("--a", INKS[S.ink].c);
}
body.querySelectorAll("[data-ink]").forEach((b) => b.addEventListener("click", () => { S.ink = +b.dataset.ink; markInk(); draw(); }));
function markMark() { body.querySelectorAll("[data-mark]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.mark === S.mark))); }
body.querySelectorAll("[data-mark]").forEach((b) => b.addEventListener("click", () => { S.mark = +b.dataset.mark; markMark(); resize(); }));
for (const c of CONTROLS) {
  const el = document.getElementById("pp-" + c.key);
  el.addEventListener("input", () => { S[c.key] = parseFloat(el.value); document.getElementById("ppo-" + c.key).textContent = c.fmt(S[c.key]); draw(); });
}
document.getElementById("pp-copy").addEventListener("click", async (e) => {
  const text = `field: ${ALGOS[S.algo]} · wordmark: ${MARKS[S.mark].name} · ink: ${INKS[S.ink].name} (${INKS[S.ink].c}) · ` + CONTROLS.map((c) => `${c.label.toLowerCase()}: ${c.fmt(S[c.key])}`).join(" · ");
  try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; } catch { e.target.textContent = "See console"; console.log(text); }
  setTimeout(() => (e.target.textContent = "Copy settings"), 1500);
});
const toggle = document.querySelector(".proto-panel-toggle");
const setOpen = (open) => { body.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); };
toggle.addEventListener("click", () => setOpen(body.hidden));
if (innerWidth < 640) setOpen(false);

// ---------- Go ----------
// Load the webfont through the FontFace API too (more reliable for canvas text); rebuild if fonts land later.
try {
  const face = new FontFace("Mona Sans", 'url("/assets/fonts/Mona-Sans.var.woff2") format("woff2")', { weight: "200 900", stretch: "75% 125%" });
  document.fonts.add(await face.load());
} catch {}
document.fonts.addEventListener("loadingdone", () => resize());
markInk(); markMark();
setAlgo(Math.min(items.length - 1, (parseInt(new URLSearchParams(location.search).get("v"), 10) || 1) - 1));
resize();
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute("data-ready", "")));
start();
