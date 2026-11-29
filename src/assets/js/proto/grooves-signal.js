// PROTOTYPE: "cuts" one side of a record from a random, music-like signal (no real music).
//
// A record turns once every 1.8 s (33⅓ rpm), so one revolution of groove holds 1.8 s of "sound". Each revolution is
// stored as M samples of how far the stylus is pushed sideways (lateral) and up and down (vertical, which changes the
// groove's width). Each song gets its own random character: how loud it is, how big and how long its swings are, how
// much fine wiggle and fizz rides on top, random hits, and sections that rise and fall. Every curve is filtered noise
// whose frequencies keep drifting, so no two stretches of groove repeat.

export const TREV = 1.8;
export const KIND = { MUSIC: 0, LEADIN: 1, GAP: 2, RUNOUT: 3 };
const TAU = Math.PI * 2;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const logRange = (r, lo, hi) => lo * (hi / lo) ** r();

// Band-pass filtered noise whose centre frequency wanders. The wandering is what makes the curves irregular: the
// swings stretch and squash, bunch up and spread out, instead of settling into one wavelength.
function band(r, n, sr, { f, spread, q, wander }) {
  const out = new Float32Array(n);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b2 = 0, a1 = 0, a2 = 0;
  let drift = 0, target = 0;
  const BLOCK = 64;
  for (let i = 0; i < n; i++) {
    if (i % BLOCK === 0) {
      // A slow random walk in log-frequency, pulled back towards the song's centre, with occasional jumps.
      if (r() < wander * 0.004) target = (r() * 2 - 1) * spread;
      drift += (target - drift) * 0.02 + (r() - 0.5) * wander * 0.05;
      const fc = Math.min(sr * 0.42, f * Math.exp(drift));
      const w = (TAU * fc) / sr, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
      b0 = alpha / a0; b2 = -alpha / a0; a1 = (-2 * Math.cos(w)) / a0; a2 = (1 - alpha) / a0;
    }
    const x0 = r() * 2 - 1;
    const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    out[i] = y0;
  }
  return normalise(out);
}
function normalise(a) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  const g = 1 / Math.sqrt(s / a.length || 1);
  for (let i = 0; i < a.length; i++) a[i] *= g;
  return a;
}

// A smooth envelope from random sections: each holds a level for a while, with eased changes between them.
function sections(r, n, sr, { minS, maxS, lo, hi }) {
  const env = new Float32Array(n);
  let i = 0, prev = lerp(lo, hi, r());
  while (i < n) {
    const len = Math.round(lerp(minS, maxS, r()) * sr), next = lerp(lo, hi, r() ** 0.7);
    const ramp = Math.min(len, Math.round(lerp(0.3, 4, r()) * sr));
    for (let j = 0; j < len && i < n; j++, i++) {
      const t = Math.min(1, j / ramp);
      env[i] = lerp(prev, next, t * t * (3 - 2 * t));
    }
    prev = next;
  }
  return env;
}

// Random hits: short, decaying, downward-sweeping swings (think kick drums), either on a loose pulse or scattered.
function hits(r, n, sr, { rate, regular, f0, decay }) {
  const out = new Float32Array(n);
  if (rate <= 0) return out;
  const period = 1 / rate;
  let t = r() * period;
  const dur = n / sr;
  while (t < dur) {
    const i0 = Math.round(t * sr), len = Math.round((4 / decay) * sr), amp = lerp(0.4, 1, r()), f = f0 * lerp(0.8, 1.25, r());
    let ph = r() * TAU;
    for (let j = 0; j < len && i0 + j < n; j++) {
      const s = j / sr;
      ph += (TAU * f * (1 + 1.5 * Math.exp(-s * 30))) / sr;
      out[i0 + j] += Math.sin(ph) * Math.exp(-s * decay) * amp;
    }
    t += regular ? period * (r() < 0.12 ? 0.5 : 1) * lerp(0.97, 1.03, r()) : -Math.log(1 - r()) * period;
  }
  return out;
}

// One song's character, all random. Loud songs are compressed (dense and busy); quiet ones keep their range.
function character(r) {
  const loud = r() ** 0.8;
  return {
    seconds: lerp(130, 330, r()),
    level: lerp(0.22, 1, loud),
    drive: lerp(0.6, 3.2, loud * r()),
    swing: { amp: lerp(0.35, 1, r()), f: logRange(r, 24, 95), spread: lerp(0.15, 0.8, r()), q: lerp(0.5, 2.6, r()), wander: lerp(0.3, 1.6, r()) },
    wiggle: { amp: lerp(0.05, 0.45, r() ** 1.5), f: logRange(r, 140, 520), spread: lerp(0.2, 0.9, r()), q: lerp(0.6, 3, r()), wander: lerp(0.5, 2, r()) },
    fizz: { amp: lerp(0, 0.16, r() ** 2), f: logRange(r, 700, 1050), spread: 0.25, q: 0.8, wander: 1 },
    hits: { amp: r() < 0.7 ? lerp(0.2, 1.1, r()) : 0, rate: lerp(0.9, 2.6, r()), regular: r() < 0.75, f0: logRange(r, 38, 90), decay: lerp(5, 16, r()) },
    stereo: lerp(0.05, 0.45, r()),
    dyn: { minS: lerp(6, 14, r()), maxS: lerp(16, 45, r()), lo: lerp(0.15, 0.6, r()), hi: 1 },
    fadeIn: r() < 0.3 ? lerp(2, 10, r()) : 0.05,
    fadeOut: r() < 0.55 ? lerp(5, 18, r()) : lerp(0.3, 1.5, r()),
  };
}

function describe(c) {
  const loud = c.level > 0.75 ? "loud" : c.level > 0.45 ? "medium" : "quiet";
  const swing = c.swing.f < 40 ? "long swings" : c.swing.f < 65 ? "medium swings" : "short swings";
  const extra = [c.wiggle.amp > 0.25 && "lots of wiggle", c.hits.amp > 0.6 && (c.hits.regular ? "steady hits" : "scattered hits"), c.fizz.amp > 0.08 && "fizzy", c.dyn.lo < 0.3 && "big dynamics"].filter(Boolean);
  return [loud, swing, ...extra].join(", ");
}

function song(r, sr) {
  const c = character(r);
  const n = Math.round(c.seconds * sr);
  const swing = band(r, n, sr, c.swing), wiggle = band(r, n, sr, c.wiggle), fizz = band(r, n, sr, c.fizz);
  const hit = hits(r, n, sr, c.hits);
  // Side channel (L − R) for the vertical cut: its own noise, so groove width wobbles independently of the swing.
  const side = band(r, n, sr, { f: c.swing.f * 2.2, spread: 0.6, q: 0.7, wander: 1.2 });
  const dyn = sections(r, n, sr, c.dyn);
  // Each band also breathes on its own, so the mix keeps changing inside a section.
  const wigEnv = sections(r, n, sr, { minS: 2, maxS: 10, lo: 0.2, hi: 1 });
  const hitEnv = sections(r, n, sr, { minS: 4, maxS: 20, lo: 0, hi: 1 });
  const lat = new Float32Array(n), vert = new Float32Array(n);
  const fi = c.fadeIn * sr, fo = c.fadeOut * sr, td = Math.tanh(c.drive);
  for (let i = 0; i < n; i++) {
    let fade = Math.min(1, i / fi, (n - i) / fo);
    fade *= fade;
    const s = swing[i] * c.swing.amp * 0.32 + wiggle[i] * c.wiggle.amp * wigEnv[i] * 0.3 + fizz[i] * c.fizz.amp * 0.3 + hit[i] * c.hits.amp * hitEnv[i] * 0.55;
    lat[i] = (Math.tanh(s * dyn[i] * c.drive) / td) * c.level * fade;
    vert[i] = side[i] * c.stereo * 0.3 * dyn[i] * c.level * fade;
  }
  return { lat, vert, seconds: c.seconds, info: describe(c) };
}

// A whole side: a wide lead-in, songs separated by short silent gaps, and a wide run-out spiral at the end.
// Also per revolution: how much room the next groove needs (D, V) and how loud it is (for the far-away look).
export function cutSide(seed, M, maxRows) {
  const r = rng(seed), sr = M / TREV;
  const songs = [];
  let total = 0;
  const target = lerp(15, 21, r()) * 60;
  while (total < target && songs.length < 7) { const s = song(r, sr); songs.push(s); total += s.seconds; }

  const plan = [{ kind: KIND.LEADIN, rows: 2 }];
  songs.forEach((s, i) => { if (i) plan.push({ kind: KIND.GAP, rows: 2 }); plan.push({ kind: KIND.MUSIC, rows: Math.ceil(s.lat.length / M), song: s }); });
  plan.push({ kind: KIND.MUSIC, rows: 1 }, { kind: KIND.RUNOUT, rows: 3 });
  let N = plan.reduce((a, p) => a + p.rows, 0);
  N = Math.min(N, maxRows);

  const sig = new Float32Array(N * M * 2), kind = new Uint8Array(N), tracks = [];
  let row = 0;
  for (const p of plan) {
    const start = row;
    for (let k = 0; k < p.rows && row < N; k++, row++) {
      kind[row] = p.kind;
      if (!p.song) continue;
      const off = k * M, o = row * M * 2;
      for (let j = 0; j < M && off + j < p.song.lat.length; j++) { sig[o + j * 2] = p.song.lat[off + j]; sig[o + j * 2 + 1] = p.song.vert[off + j]; }
    }
    if (p.song) tracks.push({ name: `Track ${tracks.length + 1}`, info: p.song.info, seconds: p.song.seconds, row0: start, row1: row });
  }

  // Normalise the side so the biggest swing is 1. Songs keep their loudness relative to each other.
  let peak = 1e-6;
  for (let i = 0; i < sig.length; i += 2) peak = Math.max(peak, Math.abs(sig[i]));
  for (let i = 0; i < sig.length; i++) sig[i] /= peak;

  const D = new Float32Array(N), V = new Float32Array(N), loud = new Float32Array(N);
  for (let n = 0; n < N; n++) {
    const a = n * M * 2, b = Math.min(n + 1, N - 1) * M * 2;
    let d = 0, v = 0, e = 0;
    for (let j = 0; j < M; j++) {
      const la = sig[a + j * 2], lb = sig[b + j * 2];
      d = Math.max(d, lb - la);   // how far the inner groove swings towards the outer one
      v = Math.max(v, Math.abs(sig[a + j * 2 + 1]), Math.abs(sig[b + j * 2 + 1]));
      e += la * la;
    }
    D[n] = n < N - 1 ? d : 0; V[n] = v; loud[n] = Math.min(1, Math.sqrt(e / M) * 2.2);
  }
  return { seed, M, N, sig, kind, tracks, D, V, loud };
}
