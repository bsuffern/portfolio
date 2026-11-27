// PROTOTYPE: a white record with type made of moving grooves, in two inks.
// Text → canvas mask → signed distance field (exact Euclidean transform) → half-float texture → one fragment shader
// that draws the vinyl's spiral grooves, sheen and dust, and the text as contour grooves.
const canvas = document.querySelector(".hero canvas");
const hero = canvas.parentElement;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Settings ----------
const PAIRS = [
  { name: "Pink · cyan", a: "#ff2e88", b: "#00b8f0" },
  { name: "Tomato · cobalt", a: "#ff4a2e", b: "#2b5cff" },
  { name: "Violet · orange", a: "#7b2cff", b: "#ff8a00" },
  { name: "Pink · teal", a: "#ff3fa4", b: "#00b39f" },
];
const S = { mode: 0, pair: 0, spacing: 6, line: 0.5, speed: 0.33, sheen: 0.35, bg: 0, mis: 0, halo: 6, ripple: 0.6, split: "line", centre: "middle" };
const CONTROLS = [
  { key: "spacing", label: "Groove spacing", min: 3, max: 18, step: 0.5, fmt: (v) => v + "px" },
  { key: "line", label: "Groove width", min: 0.1, max: 0.8, step: 0.02, fmt: (v) => Math.round(v * 100) + "%" },
  { key: "speed", label: "Spin (rev/s)", min: 0, max: 1.2, step: 0.01, fmt: (v) => v.toFixed(2) },
  { key: "sheen", label: "Sheen", min: 0, max: 1, step: 0.05, fmt: (v) => Math.round(v * 100) + "%" },
  { key: "bg", label: "Grooves outside content", min: 0, max: 1, step: 0.05, fmt: (v) => (v ? Math.round(v * 100) + "%" : "invisible") },
  { key: "mis", label: "Off-register", min: 0, max: 8, step: 0.25, fmt: (v) => v + "px" },
  { key: "halo", label: "Rings around type", min: 0, max: 16, step: 1, fmt: (v) => v },
  { key: "ripple", label: "Pointer ripple", min: 0, max: 1.5, step: 0.05, fmt: (v) => v.toFixed(2) },
];

// ---------- WebGL ----------
const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false });
if (!gl) { hero.style.background = "#f4f2ee"; throw new Error("WebGL2 not available"); }
const VS = `#version 300 es
in vec2 pos; void main() { gl_Position = vec4(pos, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uCenter, uMouse; uniform float uTime, uDpr, uMode, uSpacing, uLine, uSpeed, uSheen, uBg, uMis, uHalo, uRipple, uInterleave;
uniform vec3 uA, uB; uniform sampler2D uSdf;
out vec4 outColor;
const vec3 VINYL = vec3(0.957, 0.949, 0.933), GROOVE = vec3(0.83, 0.82, 0.80);
const float TAU = 6.2831853;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 sdf(vec2 p) { return texture(uSdf, vec2(p.x / uRes.x, 1.0 - p.y / uRes.y)).rg; } // r: ink A content, g: ink B content
// Coverage of a groove line, where lines sit at whole numbers of phase.
float groove(float phase, float spacingPx, float halfW) {
  float d = abs(fract(phase + 0.5) - 0.5) * spacingPx, aa = 0.8 * uDpr;
  return 1.0 - smoothstep(halfW - aa, halfW + aa, d);
}
void main() {
  vec2 p = gl_FragCoord.xy;
  float sp = uSpacing * uDpr, hw = max(0.45 * uDpr, sp * uLine * 0.5);
  float spin = uTime * uSpeed;                                   // revolutions so far
  // The record: centre wobbles a touch (off-centre pressing), spiral groove creeps inward as it turns.
  vec2 c = uCenter + vec2(cos(spin * TAU), sin(spin * TAU)) * 1.5 * uDpr;
  vec2 q = p - c; float r = length(q), th = atan(q.y, q.x);
  float md = length(p - uMouse), rip = uRipple * exp(-md * md / pow(150.0 * uDpr, 2.0)) * sin(md / (11.0 * uDpr) - uTime * 5.0) * 0.3;
  float spiral = r / sp + th / TAU + spin + rip;
  float sheen = pow(abs(cos(th - 0.85)), 12.0) * uSheen;         // light stays put while the record turns
  float bg = groove(spiral, sp, hw * 0.75);
  vec3 col = mix(VINYL, GROOVE, bg * (0.5 - sheen * 0.42) * uBg);
  col += sheen * (0.03 + 0.04 * bg * uBg);
  // Dust turning with the record.
  vec2 cell = vec2(floor(r / (7.0 * uDpr)), floor((th - spin * TAU) * r / (7.0 * uDpr)));
  col -= step(0.9975, hash(cell)) * 0.1 * (0.3 + 0.7 * uBg);

  // Type.
  vec2 off = vec2(1.0, -0.6) * uMis * uDpr;
  float Da = sdf(p).r + rip * sp, Db = sdf(p + off).g + rip * sp;
  float phB = uInterleave * 0.5; // with both inks on the same content, B runs in the gaps between A's grooves
  float tsp = sp * 1.15, flow = uTime * uSpeed * 1.2;
  float inA = smoothstep(0.8 * uDpr, -0.8 * uDpr, Da), inB = smoothstep(0.8 * uDpr, -0.8 * uDpr, Db);
  float covA = 0.0, covB = 0.0;
  if (uMode < 0.5) {            // Contour: grooves follow the letter shapes, flowing outward, with rings around.
    float ringA = uHalo > 0.0 ? pow(clamp(1.0 - Da / (uHalo * tsp), 0.0, 1.0), 1.5) * step(0.0, Da) : 0.0;
    float ringB = uHalo > 0.0 ? pow(clamp(1.0 - Db / (uHalo * tsp), 0.0, 1.0), 1.5) * step(0.0, Db) : 0.0;
    covA = groove(Da / tsp - flow, tsp, hw) * max(inA, ringA);
    covB = groove(Db / tsp - flow + phB, tsp, hw) * max(inB, ringB);
    col = mix(col, VINYL, max(max(inA, inB), max(ringA, ringB)) * 0.85);
  } else if (uMode < 1.5) {     // Record grooves: content is lit only where the record's own spiral grooves pass through it.
    covA = groove(spiral, sp, hw) * inA;
    covB = groove(spiral + phB, sp, hw) * inB;
    col = mix(col, VINYL, max(inA, inB) * 0.9);
  } else {                      // Ripple: contours spread from the letters across the whole record.
    float reach = max(uHalo, 1.0) * tsp * 3.0;
    float fa = exp(-max(Da, 0.0) / reach), fb = exp(-max(Db, 0.0) / reach);
    covA = groove(Da / tsp - flow, tsp, hw) * fa;
    covB = groove(Db / tsp - flow + phB, tsp, hw) * fb * 0.9;
    col = mix(col, VINYL, max(fa, fb) * 0.9);
  }
  col *= mix(vec3(1.0), uA, covA);
  col *= mix(vec3(1.0), uB, covB);
  outColor = vec4(col, 1.0);
}`;
function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(prog, "pos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
const U = new Proxy({}, { get: (c, k) => (c[k] ??= gl.getUniformLocation(prog, k)) });
const tex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, tex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.uniform1i(U.uSdf, 0);

// ---------- Signed distance field of the type ----------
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
  const scale = Math.min(1, 1600 / W);                // SDF resolution relative to the canvas
  const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  const cssW = W / dpr, cssH = H / dpr, portrait = cssH > cssW;
  // Size the type to its measured width: as wide as the margins allow, capped by the hero's height.
  const margin = Math.max(24, cssW * 0.07), lines = ["BRODEN", "SUFFERN"];
  g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
  if ("fontStretch" in g) g.fontStretch = "ultra-expanded";
  const setSize = (px) => (g.font = `900 ${px}px "Mona Sans", system-ui, sans-serif`);
  setSize(100);
  const widest = Math.max(...lines.map((l) => g.measureText(l).width));
  const size = Math.min(((cssW - margin * 2) / widest) * 100, cssH * (portrait ? 0.2 : 0.27)) * dpr * scale;
  setSize(size);
  const x = margin * dpr * scale, y1 = h * (portrait ? 0.4 : 0.42), y2 = y1 + size * 0.98;
  // Two channels: content in ink A and content in ink B. "Per line" puts each line in its own ink;
  // "Both inks" puts both lines in both channels (B then runs in the gaps between A's grooves).
  const field = (which) => {
    g.clearRect(0, 0, w, h);
    lines.forEach((l, i) => { if (which === "both" || which === i) g.fillText(l, x, i ? y2 : y1); });
    const img = g.getImageData(0, 0, w, h).data, outer = new Float64Array(w * h), inner = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) { const a = img[i * 4 + 3] / 255; outer[i] = a > 0.5 ? 0 : INF; inner[i] = a > 0.5 ? INF : 0; }
    edt(outer, w, h); edt(inner, w, h);
    return { outer, inner };
  };
  const A = field(S.split === "line" ? 0 : "both"), B = S.split === "line" ? field(1) : A;
  const out = new Float32Array(w * h * 2);
  for (let i = 0; i < w * h; i++) {
    out[i * 2] = (Math.sqrt(A.outer[i]) - Math.sqrt(A.inner[i])) / scale; // in canvas pixels
    out[i * 2 + 1] = (Math.sqrt(B.outer[i]) - Math.sqrt(B.inner[i])) / scale;
  }
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, out);
}

// ---------- Size, pointer, loop ----------
let W = 0, H = 0, dpr = 1;
const mouse = { x: -1e4, y: -1e4 };
async function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  const r = hero.getBoundingClientRect();
  W = Math.round(r.width * dpr); H = Math.round(r.height * dpr);
  canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H);
  buildSdf(W, H, dpr);
  draw(time);
}
hero.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); mouse.x = (e.clientX - r.left) * dpr; mouse.y = (r.bottom - e.clientY) * dpr; });
hero.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1e4; });

function hex(h) { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }
function draw(t) {
  const pair = PAIRS[S.pair];
  gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uTime, t);
  const centre = { middle: [0.5, 0.5], right: [0.82, 0.5], edge: [1.02, 0.46] }[S.centre];
  gl.uniform2f(U.uCenter, W * centre[0], H * centre[1]); gl.uniform2f(U.uMouse, mouse.x, mouse.y);
  gl.uniform1f(U.uBg, S.bg); gl.uniform1f(U.uInterleave, S.split === "both" ? 1 : 0);
  gl.uniform1f(U.uMode, [1, 0, 2][S.mode]); gl.uniform1f(U.uSpacing, S.spacing); gl.uniform1f(U.uLine, S.line); gl.uniform1f(U.uSpeed, S.speed);
  gl.uniform1f(U.uSheen, S.sheen); gl.uniform1f(U.uMis, S.mis); gl.uniform1f(U.uHalo, S.halo); gl.uniform1f(U.uRipple, S.ripple);
  gl.uniform3f(U.uA, ...hex(pair.a)); gl.uniform3f(U.uB, ...hex(pair.b));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
let time = 3, last = 0, running = false;
function frame(ts) { if (!running) return; time += Math.min(0.05, (ts - last) / 1000 || 0); last = ts; draw(time); requestAnimationFrame(frame); }
function start() { if (running || reduce) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
function stop() { running = false; }
new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? start() : stop())).observe(hero);
document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
let rt = 0; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(resize, 120); }).observe(hero);

// ---------- Picker and panel ----------
const picker = document.querySelector(".proto-picker"), hl = picker.querySelector(".proto-picker-highlight");
const items = [...picker.querySelectorAll(".proto-picker-item")];
function setMode(i) {
  S.mode = i;
  items.forEach((el, j) => { el.toggleAttribute("data-active", j === i); if (j === i) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); });
  hl.style.width = items[i].offsetWidth + "px"; hl.style.transform = `translateX(${items[i].offsetLeft}px)`;
  const url = new URL(location); url.searchParams.set("v", i + 1); history.replaceState(null, "", url);
  draw(time);
}
items.forEach((el, i) => el.addEventListener("click", () => setMode(i)));
document.addEventListener("keydown", (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= items.length) setMode(n - 1);
  else if (e.key === "ArrowRight") setMode((S.mode + 1) % items.length);
  else if (e.key === "ArrowLeft") setMode((S.mode + items.length - 1) % items.length);
});
addEventListener("resize", () => setMode(S.mode));

const body = document.getElementById("proto-panel-body");
body.innerHTML = `<p class="pp-h">Content inks</p><div class="pp-grid"><button type="button" data-split="line">Ink per line</button><button type="button" data-split="both">Both inks</button></div>
  <p class="pp-h">Record centre</p><div class="pp-grid" style="grid-template-columns:repeat(3,1fr)"><button type="button" data-centre="middle">Middle</button><button type="button" data-centre="right">Right</button><button type="button" data-centre="edge">Off edge</button></div>
  <p class="pp-h">Ink colours</p><div class="pp-grid">${PAIRS.map((p, i) => `<button type="button" data-pair="${i}"><span class="sw" style="background:${p.a}"></span><span class="sw" style="background:${p.b}"></span>${p.name.split(" · ")[0]}</button>`).join("")}</div>` +
  CONTROLS.map((c) => `<div class="pp-row"><label for="pp-${c.key}">${c.label}<output id="ppo-${c.key}">${c.fmt(S[c.key])}</output></label><input type="range" id="pp-${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" value="${S[c.key]}"></div>`).join("") +
  `<button type="button" class="pp-btn" id="pp-copy">Copy settings</button>`;
function markPair() { body.querySelectorAll("[data-pair]").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.pair === S.pair))); document.documentElement.style.setProperty("--a", PAIRS[S.pair].a); document.documentElement.style.setProperty("--b", PAIRS[S.pair].b); }
body.querySelectorAll("[data-pair]").forEach((b) => b.addEventListener("click", () => { S.pair = +b.dataset.pair; markPair(); draw(time); }));
function markOpts() { body.querySelectorAll("[data-split]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.split === S.split))); body.querySelectorAll("[data-centre]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.centre === S.centre))); }
body.querySelectorAll("[data-split]").forEach((b) => b.addEventListener("click", () => { S.split = b.dataset.split; markOpts(); resize(); }));
body.querySelectorAll("[data-centre]").forEach((b) => b.addEventListener("click", () => { S.centre = b.dataset.centre; markOpts(); draw(time); }));
for (const c of CONTROLS) {
  const el = document.getElementById("pp-" + c.key);
  el.addEventListener("input", () => { S[c.key] = parseFloat(el.value); document.getElementById("ppo-" + c.key).textContent = c.fmt(S[c.key]); draw(time); });
}
document.getElementById("pp-copy").addEventListener("click", async (e) => {
  const text = `style: ${items[S.mode].textContent} · content inks: ${S.split} · centre: ${S.centre} · inks: ${PAIRS[S.pair].name} (${PAIRS[S.pair].a}, ${PAIRS[S.pair].b}) · ` + CONTROLS.map((c) => `${c.label.toLowerCase()}: ${c.fmt(S[c.key])}`).join(" · ");
  try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; } catch { e.target.textContent = "See console"; console.log(text); }
  setTimeout(() => (e.target.textContent = "Copy settings"), 1500);
});
const toggle = document.querySelector(".proto-panel-toggle");
const setOpen = (open) => { body.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); };
toggle.addEventListener("click", () => setOpen(body.hidden));
if (innerWidth < 640) setOpen(false);

// ---------- Go ----------
// Draw the type once the webfont is in (loaded through the FontFace API as well as CSS, which is more reliable for
// canvas text); rebuild if fonts finish loading later.
try {
  const face = new FontFace("Mona Sans", 'url("/assets/fonts/Mona-Sans.var.woff2") format("woff2")', { weight: "200 900", stretch: "75% 125%" });
  document.fonts.add(await face.load());
} catch {}
document.fonts.addEventListener("loadingdone", () => resize());
markPair(); markOpts();
setMode(Math.min(items.length - 1, (parseInt(new URLSearchParams(location.search).get("v"), 10) || 1) - 1));
await resize();
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute("data-ready", "")));
start();
