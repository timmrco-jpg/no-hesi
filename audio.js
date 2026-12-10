/* ============================================================================
   NO HESI — audio.js
   Complete audio engine (drift / phonk universe). Everything is synthesized with
   the Web Audio API: no samples, no AudioWorklet, no ScriptProcessor.

   Sections
     0. Utilities (rng, smooth param setter, node helpers)
     1. Core / mix (master -> limiter, buses, shared reverb, ducking)
     2. Offline DSP in plain JS (biquads, polyBLEP) + pre-rendered instruments
        (808 cowbell, kick, clap, rim, 808 hats/crash, reverse cymbal, sub, hiss,
        reverb IR, tyre squeal, wind, intake, pops, metal, glass, scrape...)
     3. One-shot helpers (sample hits, filtered-noise sweeps, tones, swells)
     4. Music: generative phonk players (sections, fills, seeded variation,
        lookahead scheduler, crossfades, intensity layers)
     5. Engine: pre-rendered combustion pulse-train loops per car (5 rpm layers x
        2 load states), equal-power crossfades, limiter, lift-off burble/pops
     6. Turbo, blow-off, tyres, wind, shifts
     7. Sound effects (UI + gameplay), all in the same phonk palette
     8. Public API (+ AU._demo)

   Usage
     - AU.init() from every pointerdown/keydown (idempotent). Everything else is a
       safe no-op before it; AU.music()/setVolumes()/setEngine()/musicIntensity()
       called earlier are remembered and applied at init.
     - Heavy rendering is spread over background ticks: the requested music starts
       ~0.1-0.3 s after the first init, a new engine fills in over ~10 frames.
     - Per-frame (race): engineUpdate, turbo, tires, wind, musicIntensity. If those
       calls stop, a watchdog silences and frees the voices after ~1 s.
     - The AudioContext is suspended while the page is hidden.
   ============================================================================ */
var AU = (function () {
  'use strict';

  /* ------------------------------------------------------------------ 0. utils */
  let ctx = null, SR = 48000;
  const V = { master: 0.8, music: 0.6, sfx: 0.8 };
  let muted = false, wantTrack = 'none', Itarget = 0;
  const N = {};            // permanent nodes (buses)
  const B = {};            // pre-rendered AudioBuffers
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const num = (x, d) => (typeof x === 'number' && isFinite(x) ? x : d);
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const rr = (a, b) => a + (b - a) * Math.random();
  const TAU = Math.PI * 2;

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  // Smooth AudioParam update, skipped when the change is negligible (called every frame).
  function setP(p, v, tc, eps) {
    const e = eps == null ? 0.004 : eps;
    if (p._v !== undefined && Math.abs(p._v - v) <= Math.abs(v) * e + 1e-5) return;
    p._v = v;
    p.setTargetAtTime(v, ctx.currentTime, tc);
  }
  function G(v, dest) { const g = ctx.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; }
  function F(type, f, q, dest) {
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f;
    if (q != null) b.Q.value = q;
    if (dest) b.connect(dest);
    return b;
  }
  function PAN(p, dest) {
    if (!ctx.createStereoPanner) return null;
    const n = ctx.createStereoPanner(); n.pan.value = p; if (dest) n.connect(dest); return n;
  }
  function toBuf(chs) {
    const b = ctx.createBuffer(chs.length, chs[0].length, SR);
    for (let c = 0; c < chs.length; c++) b.getChannelData(c).set(chs[c]);
    return b;
  }
  function satCurve(k) {
    const n = 2048, c = new Float32Array(n), d = Math.tanh(k);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / d; }
    return c;
  }
  function safeDisc(list) { for (const n of list) { try { n.disconnect(); } catch (e) { /* already */ } } }

  /* ------------------------------------------------------------ 1. core / mix */
  function buildCore() {
    N.comp = ctx.createDynamicsCompressor();
    N.comp.threshold.value = -10; N.comp.knee.value = 6; N.comp.ratio.value = 8;
    N.comp.attack.value = 0.003; N.comp.release.value = 0.25;
    N.out = G(1); N.comp.connect(N.out); N.out.connect(ctx.destination);
    N.master = G(0, N.comp);
    N.duck = G(1, N.master);                       // music ducking (-3 dB on big sfx)
    N.music = G(0, N.duck);
    N.sfx = G(0, N.master);
    N.sfxBig = G(0.55, N.sfx);                     // big stingers / impacts sit a little lower
    N.eng = G(0, N.master);                        // engine + tyres + wind + turbo
    N.conv = ctx.createConvolver(); N.conv.buffer = toBuf(rIR()); N.conv.connect(N.master);
    N.musicRev = G(0, N.conv);                     // reverb sends follow their bus volume
    N.sfxRev = G(0, N.conv);
    applyVol(true);
  }
  function applyVol(now) {
    if (!ctx) return;
    const t = ctx.currentTime, tc = now ? 0.01 : 0.06;
    N.master.gain.setTargetAtTime(muted ? 0 : V.master, t, tc);
    N.music.gain.setTargetAtTime(V.music * 0.85, t, tc);
    N.musicRev.gain.setTargetAtTime(V.music, t, tc);
    N.sfx.gain.setTargetAtTime(V.sfx, t, tc);
    N.sfxRev.gain.setTargetAtTime(V.sfx, t, tc);
    N.eng.gain.setTargetAtTime(V.sfx * 0.95, t, tc);
  }
  function duck(hold) {
    if (!ctx) return;
    const g = N.duck.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.708, t, 0.06);           // -3 dB
    g.setTargetAtTime(1, t + hold, 0.45);
  }

  /* --------------------------------------------- 2. offline DSP + instruments */
  function BQ(type, f, q, db) { const o = { x1: 0, x2: 0, y1: 0, y2: 0 }; bqSet(o, type, f, q, db); return o; }
  function bqSet(o, type, f, q, db) {
    const w = TAU * clamp(f, 10, SR * 0.45) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, (db || 0) / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; } // peaking
    o.b0 = b0 / a0; o.b1 = b1 / a0; o.b2 = b2 / a0; o.a1 = a1 / a0; o.a2 = a2 / a0;
  }
  function bq(o, x) {
    const y = o.b0 * x + o.b1 * o.x1 + o.b2 * o.x2 - o.a1 * o.y1 - o.a2 * o.y2;
    o.x2 = o.x1; o.x1 = x; o.y2 = o.y1; o.y1 = y; return y;
  }
  function peakNorm(a, pk) {
    let m = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > m) m = v; }
    if (m > 0) { const k = pk / m; for (let i = 0; i < a.length; i++) a[i] *= k; }
    return a;
  }
  function rmsOf(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length) || 1e-9; }
  function white(n, r) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = r() * 2 - 1; return a; }
  // a has length L+F: returns a seamless loop of length L (tail cross-faded into head, equal power)
  function loopXfade(a, F) {
    const L = a.length - F, o = a.slice(0, L);
    for (let i = 0; i < F; i++) { const x = i / F; o[i] = a[i] * Math.sin(x * Math.PI / 2) + a[L + i] * Math.cos(x * Math.PI / 2); }
    return o;
  }
  function fadeEnd(a, sec) { const n = Math.min(a.length, (sec * SR) | 0); for (let i = 0; i < n; i++) a[a.length - 1 - i] *= i / n; return a; }
  // band-limited square (polyBLEP)
  function blep(t, dt) { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; }
  function sqr(ph, dt) { let v = ph < 0.5 ? 1 : -1; v += blep(ph, dt); let p2 = ph + 0.5; if (p2 >= 1) p2 -= 1; v -= blep(p2, dt); return v; }

  // TR-808 style cowbell (two squares 1 : 1.48), reference pitch = midi 72 (f1 = 523 Hz).
  function rCow() {
    const f1 = 523.25, f2 = f1 * 1.4815, n = (0.75 * SR) | 0, a = new Float32Array(n);
    const d1 = f1 / SR, d2 = f2 / SR; let p1 = 0, p2 = 0;
    const bp = BQ('bp', 2550, 1.3), hp = BQ('hp', 380, 0.7), lp = BQ('lp', 7000, 0.7);
    for (let i = 0; i < n; i++) {
      const x = 0.55 * sqr(p1, d1) + 0.45 * sqr(p2, d2);
      p1 += d1; if (p1 >= 1) p1 -= 1; p2 += d2; if (p2 >= 1) p2 -= 1;
      let y = bq(bp, x) * 1.6 + 0.3 * x; y = bq(lp, bq(hp, y));
      const t = i / SR;
      const env = Math.min(1, t / 0.002) * (0.62 * Math.exp(-t / 0.014) + 0.38 * Math.exp(-t / 0.16));
      a[i] = Math.tanh(1.6 * y * env);
    }
    return peakNorm(fadeEnd(a, 0.05), 0.9);
  }
  function rKick() {
    const n = (0.5 * SR) | 0, a = new Float32Array(n), r = mulberry(7); let ph = 0;
    const lp = BQ('lp', 4000, 0.7);
    for (let i = 0; i < n; i++) {
      const t = i / SR, f = 46 + 125 * Math.exp(-t / 0.032) + 30 * Math.exp(-t / 0.004);
      ph += TAU * f / SR;
      const at = Math.min(1, t / 0.002), env = at * Math.exp(-t / 0.26);
      let x = Math.sin(ph) * env + 0.25 * Math.sin(ph * 2) * Math.exp(-t / 0.02) * at;
      x += bq(lp, r() * 2 - 1) * Math.exp(-t / 0.003) * 0.35 * at;
      a[i] = Math.tanh(2 * x);
    }
    return peakNorm(fadeEnd(a, 0.05), 0.95);
  }
  function rClap() {
    const n = (0.42 * SR) | 0, a = new Float32Array(n), r = mulberry(11);
    const bp = BQ('bp', 1150, 0.9), hp = BQ('hp', 5000, 0.7), hp2 = BQ('hp', 300, 0.7);
    const bursts = [0, 0.0085, 0.017];
    for (let i = 0; i < n; i++) {
      const t = i / SR, w = r() * 2 - 1, w2 = r() * 2 - 1;
      let e = 0; for (const b of bursts) if (t >= b) e += Math.min(1, (t - b) / (b ? 0.0004 : 0.002)) * Math.exp(-(t - b) / 0.0035);
      if (t >= 0.026) e += 0.9 * Math.min(1, (t - 0.026) / 0.001) * Math.exp(-(t - 0.026) / 0.085);
      const body = Math.sin(TAU * 185 * t) * Math.exp(-t / 0.05) * 0.35 * Math.min(1, t / 0.002);
      const x = bq(hp2, bq(bp, w)) * e * 1.8 + bq(hp, w2) * Math.exp(-t / 0.05) * 0.18 * Math.min(1, t / 0.002) + body;
      a[i] = Math.tanh(1.4 * x);
    }
    return peakNorm(fadeEnd(a, 0.03), 0.9);
  }
  function rRim() {
    const n = (0.09 * SR) | 0, a = new Float32Array(n), r = mulberry(13), bp = BQ('bp', 2500, 1.5);
    for (let i = 0; i < n; i++) {
      const t = i / SR, at = Math.min(1, t / 0.002);
      const x = (Math.sin(TAU * 1750 * t) * Math.exp(-t / 0.007) * 0.6 + Math.sin(TAU * 820 * t) * Math.exp(-t / 0.016) * 0.5) * at
        + bq(bp, r() * 2 - 1) * Math.exp(-t / 0.003) * 0.8 * at;
      a[i] = Math.tanh(1.2 * x);
    }
    return peakNorm(fadeEnd(a, 0.01), 0.85);
  }
  // 808 sub thump, reference 55 Hz (pitched via playbackRate)
  function rSub() {
    const n = (0.9 * SR) | 0, a = new Float32Array(n); let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, f = 55 + 90 * Math.exp(-t / 0.022);
      ph += TAU * f / SR;
      const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.32);
      a[i] = Math.tanh(2.4 * Math.sin(ph) * env);
    }
    return peakNorm(fadeEnd(a, 0.05), 0.95);
  }
  // 808 metallic hats + crash + reverse cymbal (six squares through band/high-pass)
  function rCymbals() {
    const fr = [205.3, 304.4, 369.6, 522.7, 540, 800], n = (1.7 * SR) | 0, m = new Float32Array(n);
    const ph = new Float64Array(6), dt = fr.map(f => f / SR);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < 6; k++) { s += sqr(ph[k], dt[k]); ph[k] += dt[k]; if (ph[k] >= 1) ph[k] -= 1; }
      m[i] = s / 6;
    }
    const r = mulberry(5), wn = white(n, r);
    const mk = (len, tau, bpF, hpF, nz) => {
      const L = (len * SR) | 0, o = new Float32Array(L), b1 = BQ('bp', bpF, 1.1), h1 = BQ('hp', hpF, 0.7), h2 = BQ('hp', hpF + 800, 0.7);
      for (let i = 0; i < L; i++) {
        const t = i / SR, e = Math.min(1, t / 0.002) * Math.exp(-t / tau);
        o[i] = (bq(h1, bq(b1, m[i])) + bq(h2, wn[i]) * nz) * e;
      }
      return peakNorm(fadeEnd(o, Math.min(0.2, len * 0.15)), 0.9);
    };
    B.hatC = toBuf([mk(0.16, 0.032, 10000, 7500, 0.3)]);
    B.hatO = toBuf([mk(0.75, 0.2, 9500, 7000, 0.35)]);
    const c = new Float32Array(n), h1 = BQ('hp', 3500, 0.7), h2 = BQ('hp', 5000, 0.7), b2 = BQ('bp', 7500, 0.8);
    for (let i = 0; i < n; i++) {
      const t = i / SR, e = Math.min(1, t / 0.002) * (0.35 * Math.exp(-t / 0.03) + 0.65 * Math.exp(-t / 0.6));
      c[i] = (bq(h1, m[i]) * 0.7 + bq(b2, bq(h2, wn[i])) * 0.9) * e;
    }
    peakNorm(fadeEnd(c, 0.3), 0.9);
    B.crash = toBuf([c]);
    const nr = (1.6 * SR) | 0, rv = new Float32Array(nr);
    for (let i = 0; i < nr; i++) rv[i] = c[nr - 1 - i] * Math.min(1, i / (0.3 * SR));
    B.rev = toBuf([peakNorm(rv, 0.85)]);
  }
  // vinyl crackle + tape hiss (stereo loop)
  function rHiss() {
    const n = (3 * SR) | 0, Fx = (0.1 * SR) | 0, chs = [];
    for (let c = 0; c < 2; c++) {
      const r = mulberry(55 + c), a = new Float32Array(n + Fx);
      let b0 = 0, b1 = 0, b2 = 0, cr = 0; const kd = Math.exp(-1 / (0.0004 * SR));
      const hp = BQ('hp', 300, 0.7), lp = BQ('lp', 7000, 0.7), chp = BQ('hp', 1200, 0.7);
      for (let i = 0; i < n + Fx; i++) {
        const w = r() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
        const pink = (b0 + b1 + b2 + w * 0.1848) * 0.12;
        let imp = 0;
        if (r() < 9 / SR) { const mm = r(); imp = (r() < 0.5 ? -1 : 1) * (mm * mm * mm * 0.9 + 0.05); }
        cr = cr * kd + imp;
        a[i] = bq(lp, bq(hp, pink)) * 0.5 + bq(chp, cr);
      }
      chs.push(loopXfade(a, Fx));
    }
    let m = 0; for (const a of chs) for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
    for (const a of chs) for (let i = 0; i < a.length; i++) a[i] *= 0.7 / m;
    return chs;
  }
  // reverb impulse response: dark decaying noise, 1.7 s, stereo
  function rIR() {
    const len = (1.5 * SR) | 0, pre = (0.012 * SR) | 0, chs = [];
    for (let c = 0; c < 2; c++) {
      const r = mulberry(901 + c * 17), a = new Float32Array(len); let s = 0;
      for (let i = pre; i < len; i++) {
        const t = (i - pre) / SR, fc = 1800 + 8000 * Math.exp(-t / 0.35), k = 1 - Math.exp(-TAU * fc / SR);
        s += k * ((r() * 2 - 1) - s);
        a[i] = s * Math.exp(-t * 6.9 / 1.6) * Math.min(1, t / 0.004);
      }
      for (let e = 0; e < 6; e++) { const i = pre + (((0.004 + r() * 0.05) * SR) | 0); a[i] += (r() < 0.5 ? -1 : 1) * (0.5 - e * 0.06); }
      chs.push(a);
    }
    return chs;
  }
  // --- lazily rendered buffers (warmed in background after init) ---
  function rTire() {     // rubber squeal: noise through narrow wobbling formants
    const n = (2 * SR) | 0, Fx = (0.15 * SR) | 0, r = mulberry(31), a = new Float32Array(n + Fx);
    const b1 = BQ('bp', 980, 22), b2 = BQ('bp', 1960, 26), b3 = BQ('bp', 1520, 14), sc = BQ('lp', 1800, 0.7);
    const kk = f => 1 - Math.exp(-TAU * f / SR), sd = k => Math.sqrt(k / (2 - k)) * 0.577;
    const k1 = kk(2.5), k2 = kk(11), k3 = kk(25), q1 = sd(k1), q2 = sd(k2), q3 = sd(k3);
    let s1 = 0, s2 = 0, s3 = 0;
    for (let i = 0; i < n + Fx; i++) {
      const x = r() * 2 - 1;
      s1 += k1 * ((r() * 2 - 1) - s1); s2 += k2 * ((r() * 2 - 1) - s2); s3 += k3 * ((r() * 2 - 1) - s3);
      if ((i & 31) === 0) {
        const fm = 1 + 0.07 * clamp(s1 / q1, -2, 2) + 0.02 * clamp(s2 / q2, -2, 2);
        bqSet(b1, 'bp', 980 * fm, 22); bqSet(b2, 'bp', 1960 * fm, 26); bqSet(b3, 'bp', 1520 * (1 + 0.05 * clamp(s2 / q2, -2, 2)), 14);
      }
      const am = 0.7 + 0.3 * clamp(s3 / q3, -1, 1);
      a[i] = (bq(b1, x) + bq(b2, x) * 0.55 + bq(b3, x) * 0.35) * am * 6 + bq(sc, x) * 0.4;
    }
    const k = 0.3 / rmsOf(a); for (let i = 0; i < a.length; i++) a[i] = Math.tanh(1.3 * a[i] * k);
    return toBuf([peakNorm(loopXfade(a, Fx), 0.9)]);
  }
  function rWind() {
    const n = (2.5 * SR) | 0, Fx = (0.2 * SR) | 0, r = mulberry(41), a = new Float32Array(n + Fx); let s = 0;
    for (let i = 0; i < n + Fx; i++) {
      const w = r() * 2 - 1; s = 0.995 * s + 0.05 * w;
      a[i] = (s + w * 0.05) * (0.8 + 0.2 * Math.sin(TAU * 0.33 * i / SR));
    }
    const k = 0.3 / rmsOf(a); for (let i = 0; i < a.length; i++) a[i] *= k;
    return toBuf([peakNorm(loopXfade(a, Fx), 0.9)]);
  }
  function rIntake() {
    const n = (2 * SR) | 0, Fx = (0.1 * SR) | 0, r = mulberry(43), a = new Float32Array(n + Fx), b1 = BQ('bp', 1700, 0.8), b2 = BQ('bp', 650, 1.6);
    for (let i = 0; i < n + Fx; i++) { const w = r() * 2 - 1; a[i] = bq(b1, w) + bq(b2, w) * 0.6; }
    return toBuf([peakNorm(loopXfade(a, Fx), 0.9)]);
  }
  function rPops() {     // exhaust pops / crackles (6 variants)
    const out = [];
    for (let v = 0; v < 6; v++) {
      const r = mulberry(100 + v), n = (0.16 * SR) | 0, a = new Float32Array(n);
      const bp = BQ('bp', 700 + r() * 1800, 0.9), hp = BQ('hp', 2500, 0.7);
      const dec = 0.006 + r() * 0.02, tf = 60 + r() * 60;
      const extra = []; if (v >= 3) { const k = 3 + ((r() * 3) | 0); for (let j = 0; j < k; j++) extra.push(0.01 + r() * 0.08); }
      for (let i = 0; i < n; i++) {
        const t = i / SR, w = r() * 2 - 1, at = Math.min(1, t / 0.002);
        let e = at * Math.exp(-t / dec);
        for (const x of extra) if (t >= x) e += 0.5 * Math.min(1, (t - x) / 0.0005) * Math.exp(-(t - x) / 0.002);
        const x = bq(bp, w) * e * 2.5 + bq(hp, w) * Math.exp(-t / 0.002) * 0.8 * at + Math.sin(TAU * tf * t) * Math.exp(-t / 0.03) * 0.6 * at;
        a[i] = Math.tanh(2.5 * x);
      }
      out.push(toBuf([peakNorm(fadeEnd(a, 0.01), 0.9)]));
    }
    return out;
  }
  function rClunk() {    // gear shift clunk
    const n = (0.15 * SR) | 0, a = new Float32Array(n), r = mulberry(61), b1 = BQ('bp', 1800, 2), b2 = BQ('bp', 3600, 4);
    for (let i = 0; i < n; i++) {
      const t = i / SR, w = r() * 2 - 1, v1 = bq(b1, w), v2 = bq(b2, w);
      const at = Math.min(1, t / 0.002), x = Math.sin(TAU * 95 * t) * Math.exp(-t / 0.03) * 0.8 * at + v1 * Math.exp(-t / 0.006) * 1.2 * at
        + (t > 0.035 ? v2 * Math.min(1, (t - 0.035) / 0.0005) * Math.exp(-(t - 0.035) / 0.004) * 0.7 : 0);
      a[i] = Math.tanh(1.5 * x);
    }
    return toBuf([peakNorm(fadeEnd(a, 0.01), 0.9)]);
  }
  // sum of decaying sinusoids via recursive rotation (cheap): parts = [{f, a, tau, t0}]
  function addPartials(a, parts) {
    for (const p of parts) {
      const w = TAU * p.f / SR, cr = Math.cos(w), ci = Math.sin(w), dk = Math.exp(-1 / (p.tau * SR));
      const i0 = ((p.t0 || 0) * SR) | 0, n = Math.min(a.length - i0, (p.tau * 7 * SR) | 0);
      let re = 1, im = 0, amp = p.a;
      for (let i = 0; i < n; i++) {
        const x = re * cr - im * ci; im = re * ci + im * cr; re = x; amp *= dk;
        a[i0 + i] += im * amp * Math.min(1, i / (0.002 * SR));
      }
    }
  }
  function rMetalHit() {
    const n = (1.2 * SR) | 0, a = new Float32Array(n), r = mulberry(77), parts = [];
    for (let k = 0; k < 12; k++) { const f = 180 * Math.pow(2, r() * 4.8); parts.push({ f, a: (0.5 + r() * 0.5) / (1 + k * 0.25), tau: 0.08 + 0.7 * r() * Math.max(0.15, 1 - f / 6000) }); }
    parts.push({ f: 70, a: 0.5, tau: 0.15 });
    addPartials(a, parts);
    const bp = BQ('bp', 2500, 0.7);
    for (let i = 0; i < n; i++) { const t = i / SR; a[i] += bq(bp, r() * 2 - 1) * Math.exp(-t / 0.015) * 1.2 * Math.min(1, t / 0.002); a[i] = Math.tanh(1.3 * a[i]); }
    return toBuf([peakNorm(fadeEnd(a, 0.1), 0.9)]);
  }
  function rGlass() {
    const n = (1.3 * SR) | 0, a = new Float32Array(n), r = mulberry(83), parts = [];
    for (let k = 0; k < 50; k++) { const t0 = 0.02 + 0.9 * r() * r(); parts.push({ f: 2500 + 5500 * r(), a: (0.3 + 0.7 * r()) * Math.exp(-t0 / 0.5) * 0.5, tau: 0.004 + 0.02 * r(), t0 }); }
    addPartials(a, parts);
    const hp = BQ('hp', 3000, 0.7);
    for (let i = 0; i < n; i++) { const t = i / SR; a[i] += bq(hp, r() * 2 - 1) * Math.exp(-t / 0.04) * Math.min(1, t / 0.002); }
    return toBuf([peakNorm(fadeEnd(a, 0.1), 0.85)]);
  }
  function rScrape() {
    const n = (0.9 * SR) | 0, a = new Float32Array(n), r = mulberry(91), b1 = BQ('bp', 1500, 1.2), b2 = BQ('bp', 3200, 2.5);
    const kg = 1 - Math.exp(-TAU * 60 / SR), sq = Math.sqrt(kg / (2 - kg)) * 0.289; let gl = 0.5;
    const parts = [430, 1130, 2410].map((f, i) => ({ f, a: 0.4, tau: 5 + i }));
    const tone = new Float32Array(n); addPartials(tone, parts);
    for (let i = 0; i < n; i++) {
      gl += kg * (Math.abs(r() * 2 - 1) - gl);
      const grit = clamp(0.5 + 0.35 * (gl - 0.5) / sq, 0, 1.5);
      a[i] = (bq(b1, r() * 2 - 1) + bq(b2, r() * 2 - 1) * 0.6) * (0.3 + 1.6 * grit) + tone[i] * 0.12 * (0.5 + grit);
    }
    const k = 0.3 / rmsOf(a); for (let i = 0; i < n; i++) a[i] = Math.tanh(1.5 * a[i] * k);
    return toBuf([peakNorm(a, 0.8)]);
  }
  const LAZY = { pops: rPops, clunk: rClunk, intake: rIntake, wind: rWind, tire: rTire, metal: rMetalHit, glass: rGlass, scrape: rScrape };
  function bf(k) { return B[k] || (B[k] = LAZY[k]()); }
  // Background job queue: heavy renders are spread over several ticks so the
  // first user gesture (and car swaps) never stall the game for long.
  const jobs = [];
  let jobTimer = null, coreReady = false;
  function runJobs() {
    jobTimer = null;
    const j = jobs.shift();
    if (j) { try { j(); } catch (e) { /* keep going */ } }
    if (jobs.length) jobTimer = setTimeout(runJobs, 12);
  }
  function addJob(f, urgent) { if (urgent) jobs.unshift(f); else jobs.push(f); if (!jobTimer) jobTimer = setTimeout(runJobs, 0); }
  function renderCore() {      // synchronous part: only what a UI click needs
    B.cow = toBuf([rCow()]); B.rim = toBuf([rRim()]); B.sub = toBuf([rSub()]);
    B.noise = toBuf([white((2 * SR) | 0, mulberry(3))]);
    addJob(() => { B.kick = toBuf([rKick()]); B.clap = toBuf([rClap()]); });
    addJob(rCymbals);
    addJob(() => { B.hiss = toBuf(rHiss()); });
    addJob(() => { N.conv.buffer = toBuf(rIR()); });
    addJob(() => {
      coreReady = true;
      if (wantTrack !== 'none') startMusic(wantTrack);
      for (const k of Object.keys(LAZY)) addJob(() => bf(k));
    });
  }

  /* --------------------------------------------------- 3. one-shot helpers */
  let DEST = null;     // default output of one-shots (N.sfx, or N.sfxBig for big stingers)
  // Play a buffer. o: rate, gain, dest, dest2, rev, pan, panTo, panT, cut, ct, atk, off, bend, bendT
  function hit(buf, t, o) {
    o = o || {};
    const gv = o.gain == null ? 1 : o.gain;
    if (!buf || !(gv > 0)) return null;
    const s = ctx.createBufferSource(); s.buffer = buf;
    const rate = o.rate || 1; s.playbackRate.setValueAtTime(rate, t);
    let minRate = rate;
    if (o.bend) { s.playbackRate.exponentialRampToValueAtTime(rate * o.bend, t + (o.bendT || 0.3)); minRate = Math.min(rate, rate * o.bend); }
    const g = ctx.createGain(), nodes = [s, g];
    const off = o.off || 0, atk = off > 0 ? Math.max(o.atk || 0, 0.004) : (o.atk || 0);
    if (atk) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gv, t + atk); } else g.gain.setValueAtTime(gv, t);
    let end = t + (buf.duration - off) / minRate + 0.02;
    if (o.cut) { const ct = o.ct || 0.02; g.gain.setTargetAtTime(0, t + o.cut, ct); end = Math.min(end, t + o.cut + ct * 8); }
    s.connect(g);
    let out = g;
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.setValueAtTime(clamp(o.pan, -1, 1), t);
      if (o.panTo != null) p.pan.linearRampToValueAtTime(clamp(o.panTo, -1, 1), t + (o.panT || 0.3));
      g.connect(p); out = p; nodes.push(p);
    }
    out.connect(o.dest || DEST);
    if (o.dest2) out.connect(o.dest2);
    if (o.rev) { const rg = G(o.rev, o.revDest || N.sfxRev); out.connect(rg); nodes.push(rg); }
    s.start(t, off); s.stop(Math.max(end, t + 0.01));
    s.onended = () => safeDisc(nodes);
    return s;
  }
  // Filtered noise one-shot. o: type, f0, f1, ft, q, gain, a, hold, d, pan, panTo, panT, dest, rev
  function nz(t, o) {
    const s = ctx.createBufferSource(); s.buffer = B.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f0, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + (o.ft || 0.2));
    const g = ctx.createGain(), a = o.a || 0.005, h = o.hold || 0, d = o.d || 0.08;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain, t + a); g.gain.setTargetAtTime(0, t + a + h, d);
    const end = t + a + h + d * 8, nodes = [s, f, g];
    s.connect(f); f.connect(g);
    let out = g;
    if (o.pan != null && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.setValueAtTime(clamp(o.pan, -1, 1), t);
      if (o.panTo != null) p.pan.linearRampToValueAtTime(clamp(o.panTo, -1, 1), t + (o.panT || 0.3));
      g.connect(p); out = p; nodes.push(p);
    }
    out.connect(o.dest || DEST);
    if (o.rev) { const rg = G(o.rev, N.sfxRev); out.connect(rg); nodes.push(rg); }
    s.start(t, Math.random() * 1.5); s.stop(end);
    s.onended = () => safeDisc(nodes);
  }
  // Oscillator one-shot. o: type, f, f1, ft, det, gain, a, hold, d, lp, dest
  function tone(t, o) {
    const os = ctx.createOscillator(); os.type = o.type || 'sine';
    os.frequency.setValueAtTime(o.f, t);
    if (o.f1) os.frequency.exponentialRampToValueAtTime(o.f1, t + (o.ft || 0.1));
    if (o.det) os.detune.value = o.det;
    const g = ctx.createGain(), a = o.a || 0.005, h = o.hold || 0, d = o.d || 0.05;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.gain, t + a); g.gain.setTargetAtTime(0, t + a + h, d);
    const nodes = [os, g]; os.connect(g);
    let out = g;
    if (o.lp) { const f = F('lowpass', o.lp, 0.7); g.connect(f); out = f; nodes.push(f); }
    out.connect(o.dest || DEST);
    os.start(t); os.stop(t + a + h + d * 8);
    os.onended = () => safeDisc(nodes);
  }
  // Saw-pad swell (stingers): notes = midi list
  function swell(t, notes, dur, lvl) {
    const f = F('lowpass', 350, 2), g = ctx.createGain(), rg = G(0.35, N.sfxRev);
    f.frequency.setValueAtTime(350, t); f.frequency.setTargetAtTime(3800, t, dur * 0.25);
    g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(lvl, t, 0.12); g.gain.setTargetAtTime(0, t + dur * 0.6, dur * 0.18);
    f.connect(g); g.connect(DEST); g.connect(rg);
    const end = t + dur * 0.6 + dur * 0.18 * 7, os = [];
    for (const m of notes) for (const dt of [-8, 8]) {
      const x = ctx.createOscillator(); x.type = 'sawtooth'; x.frequency.value = mtof(m); x.detune.value = dt;
      x.connect(f); x.start(t); x.stop(end); os.push(x);
    }
    os[0].onended = () => safeDisc(os.concat([f, g, rg]));
  }
  const cb = (t, m, g, o) => hit(B.cow, t, Object.assign({ rate: Math.pow(2, (m - 72) / 12), gain: g }, o || {}));
  const sub = (t, f, g, o) => hit(B.sub, t, Object.assign({ rate: f / 55, gain: g }, o || {}));

  /* ------------------------------------------------------------- 4. music */
  const PHR = [0, 1, 3, 5, 7, 8, 10], MIN = [0, 2, 3, 5, 7, 8, 10], DOR = [0, 2, 3, 5, 7, 9, 10];
  function deg2m(base, sc, d) { const o = Math.floor(d / 7), i = ((d % 7) + 7) % 7; return base + 12 * o + sc[i]; }
  function parseBar(s) { const a = []; for (let i = 0; i < 16; i++) { const c = s[i]; if (c && c !== '.') { const v = parseInt(c, 36); if (!isNaN(v)) a.push({ s: i, d: v }); } } return a; }

  /* Track data. Riffs: 2 bars x 16 steps, chars = scale degree (base36) from `lead`.
     Bass notes: [step, degree offset from the bar's chord root, length in steps, glide].
     Drums: x/X/o hits, O open hat, t = 16th-triplet roll over 2 steps, r = 32nd double.
     All keys are related: race F# phrygian, menu B phrygian, garage E dorian, results C# minor. */
  const TR = {
    race: {
      bpm: 144, swing: 0, sc: PHR, root: 30, lead: 66, padBase: 54, padWave: 'sawtooth', padVoices: [0], padLP: 1100,
      drive: 3.4, bassLP: 1500, vol: 0.45, rev: 0.22, delay: 0.2, dfb: 0.3, leadLP: 6500, outLP: 3200, intensity: true, hiss: 0,
      lv: { kick: 0.58, clap: 0.34, hat: 0.12, lead: 0.2, lead2: 0.1, bass: 0.14, pad: 0.045, crash: 0.12, riser: 0.1 },
      riffs: {
        R1: ['7..7..7.4..5..4.', '8..8..7.5..4..2.'],
        R2: ['7.47.47.8.7.5.4.', '7.47.47.b.a.8.7.'],
        R3: ['..b...b...a...9.', '..b...b...c...b.'],
        RB: ['7.......4.......', '5.......4...2...']
      },
      bass: {
        BA: [[[0, 0, 10], [10, 0, 6]], [[0, 0, 7], [7, 5, 3, 1], [10, 4, 6, 1]]],
        BB: [[[0, 0, 6], [6, 7, 4, 1], [10, 0, 6, 1]], [[0, 0, 10], [10, -1, 3], [13, 0, 3, 1]]],
        BH: [[[0, 0, 32]], []]
      },
      drums: {
        KA: ['x.........x.....', 'x......x..x.....'], KB: ['x.........x...x.', 'x.....x...x.....'],
        CL: ['........x.......', '........x.......'],
        H8: ['X.x.X.x.X.x.X.x.', 'X.x.X.x.X.x.X.t.'], H4: ['X...X...X...X...', 'X...X...X...t...']
      },
      prog: { A: [0, 0, 0, 1], B: [0, 0, 5, 1], K: [0, 1] },
      intro: [{ bars: 4, lead: 'R1', lpf: 900, lpTo: 4000, pad: 1, padLv: 1.8, hats: 'H4', hatsFrom: 2, riser: 1, fill: 'none', prog: 'K' }],
      cycle: [
        { bars: 8, lead: 'R1', bass: 'BA', kick: 'KA', clap: 'CL', hats: 'H8', prog: 'A', crash: 1 },
        { bars: 8, lead: 'R2', lead2: 'R3', bass: 'BB', kick: 'KB', clap: 'CL', hats: 'H8', prog: 'B', crash: 1 },
        { bars: 8, lead: 'R1', lead2: 'R3', mut: 0.25, bass: 'BA', kick: 'KA', clap: 'CL', hats: 'H8', prog: 'A' },
        { bars: 4, lead: 'RB', bass: 'BH', hats: 'H4', pad: 1, padLv: 1.6, prog: 'K', lpf: 1800, riser: 1, fill: 'none' },
        { bars: 8, lead: 'R2', lead2: 'R3', l2thr: 0.01, mut: 0.2, bass: 'BB', kick: 'KB', clap: 'CL', hats: 'H8', prog: 'B', crash: 1, endFill: 'stop' }
      ]
    },
    menu: {
      bpm: 126, swing: 0.04, sc: PHR, root: 35, lead: 59, padBase: 47, padWave: 'sawtooth', padVoices: [-9, 9], pad: 'choir',
      drive: 2.6, bassLP: 1200, vol: 0.9, rev: 0.38, delay: 0.3, dfb: 0.4, leadLP: 5000, outLP: 16000, hiss: 0.06, I: 0.2,
      lv: { kick: 0.5, clap: 0.26, hat: 0.075, lead: 0.2, lead2: 0.1, bass: 0.14, pad: 0.03, crash: 0.09, riser: 0.08 },
      riffs: {
        M1: ['7...4...5.4.2...', '7...4...8...7...'],
        M2: ['7.7.4.7.8.7.5.4.', '2...1...0.......'],
        M3: ['7...9...8.7.5...', '4...5...4...2...']
      },
      bass: {
        BM1: [[[0, 0, 14], [14, 0, 2]], [[0, 5, 8, 1], [8, 4, 8, 1]]],
        BM2: [[[0, 0, 6], [6, 7, 4, 1], [10, 0, 6, 1]], [[0, 1, 16]]],
        BH: [[[0, 0, 32]], []]
      },
      drums: {
        KM: ['x.........x.....', 'x.........x.....'], KM2: ['x.........x.....', 'x......x..x.....'],
        CL: ['........x.......', '........x.......'],
        HM: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.t.'], HS: ['....x.......x...', '....x.......x...']
      },
      prog: { A: [0, 0, 5, 1], K: [0, 5] },
      intro: [
        { bars: 4, lead: 'M1', lpf: 1200, lpTo: 4000, pad: 1, padLv: 1.8, fill: 'none' },
        { bars: 4, lead: 'M1', pad: 1, padLv: 1.4, bass: 'BH', hats: 'HS', riser: 1, fill: 'none', prog: 'K' }
      ],
      cycle: [
        { bars: 8, lead: 'M1', bass: 'BM1', kick: 'KM', clap: 'CL', hats: 'HM', pad: 1, prog: 'A', crash: 1 },
        { bars: 8, lead: 'M2', bass: 'BM2', kick: 'KM2', clap: 'CL', hats: 'HM', pad: 1, prog: 'A', crash: 1 },
        { bars: 4, lead: 'M3', bass: 'BH', hats: 'HS', pad: 1, prog: 'K', riser: 1, fill: 'none', lpf: 2000 },
        { bars: 8, lead: 'M3', mut: 0.2, bass: 'BM1', kick: 'KM2', clap: 'CL', hats: 'HM', pad: 1, prog: 'A', crash: 1 }
      ]
    },
    garage: {
      bpm: 88, swing: 0.16, sc: DOR, root: 40, lead: 64, padBase: 52, padWave: 'triangle', padVoices: [-6, 6], pad7: 1, padLP: 1500,
      drive: 1.6, bassLP: 900, vol: 0.85, rev: 0.3, delay: 0.25, dfb: 0.35, leadLP: 2600, outLP: 2600, hiss: 0.085, I: 0.15, wow: 0.012,
      lv: { kick: 0.45, clap: 0.16, hat: 0.07, lead: 0.17, lead2: 0.08, bass: 0.15, pad: 0.035, crash: 0, riser: 0.05 },
      riffs: {
        G1: ['9...7.....8.7...', '4.....5.4.2.....'],
        G2: ['b...9.a.9.7.....', '8...7...4.......']
      },
      bass: {
        BG: [[[0, 0, 10], [10, 0, 6]], [[0, 0, 8], [11, 4, 5, 1]]],
        BH: [[[0, 0, 32]], []]
      },
      drums: {
        KG: ['x.........x.....', 'x......x.x......'], RM: ['........x.......', '........x.......'],
        HG: ['x.o.x.o.x.o.x.o.', 'x.o.x.o.x.o.x.xo']
      },
      prog: { A: [0, 3, 0, 4], K: [0, 3] },
      intro: [{ bars: 2, lead: 'G1', pad: 1, padLv: 1.5, fill: 'none', lpf: 1400, lpTo: 2600 }],
      cycle: [
        { bars: 8, lead: 'G1', bass: 'BG', kick: 'KG', clap: 'RM', hats: 'HG', pad: 1, prog: 'A', rim: 1 },
        { bars: 8, lead: 'G2', bass: 'BG', kick: 'KG', clap: 'RM', hats: 'HG', pad: 1, prog: 'A', rim: 1, mut: 0.15 },
        { bars: 4, lead: 'G1', bass: 'BH', pad: 1, prog: 'K', hats: 'HG', fill: 'none', riser: 1 }
      ]
    },
    results: {
      bpm: 120, swing: 0.05, sc: MIN, root: 37, lead: 61, padBase: 49, padWave: 'sawtooth', padVoices: [-7, 7], padLP: 1300,
      drive: 2.4, bassLP: 1300, vol: 0.85, rev: 0.32, delay: 0.25, dfb: 0.35, leadLP: 5500, outLP: 14000, hiss: 0.035, I: 0.4,
      lv: { kick: 0.5, clap: 0.28, hat: 0.09, lead: 0.19, lead2: 0.1, bass: 0.14, pad: 0.04, crash: 0.1, riser: 0.08 },
      riffs: {
        O1: ['7..7..9.a..9..7.', '5..5..4.2.......'],
        O2: ['7.9.a.9.7.5.4.2.', '4.......0.......']
      },
      bass: {
        BO: [[[0, 0, 10], [10, 0, 6]], [[0, 0, 8], [8, 4, 8, 1]]],
        BH: [[[0, 0, 32]], []]
      },
      drums: {
        KO: ['x.........x.....', 'x.........x.....'], CL: ['........x.......', '........x.......'],
        HO: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.t...']
      },
      prog: { A: [0, 5, 3, 4], K: [0, 5] },
      intro: [{ bars: 2, lead: 'O1', pad: 1, padLv: 1.6, lpf: 1500, lpTo: 5000, riser: 1, fill: 'none', prog: 'K' }],
      cycle: [
        { bars: 8, lead: 'O1', bass: 'BO', kick: 'KO', clap: 'CL', hats: 'HO', pad: 1, prog: 'A', crash: 1 },
        { bars: 8, lead: 'O2', bass: 'BO', kick: 'KO', clap: 'CL', hats: 'HO', pad: 1, prog: 'A', mut: 0.15 },
        { bars: 4, lead: 'O1', bass: 'BH', pad: 1, prog: 'K', hats: 'HO', riser: 1, fill: 'none', lpf: 1800 }
      ]
    }
  };
  for (const k in TR) { const d = TR[k]; for (const rk in d.riffs) d.riffs[rk] = d.riffs[rk].map(parseBar); }

  // Seeded riff variation: neighbour-note swaps, 16th stutters, octave lifts of the 2nd half.
  function mutate(rf, amt, r) {
    return rf.map(bar => {
      const out = [], used = {};
      bar.forEach((n, i) => {
        let dd = n.d;
        if (amt && r() < amt) dd = clamp(dd + [-2, -1, 1, 2][(r() * 4) | 0], 0, 13);
        const prev = i ? bar[i - 1].s : -9;
        out.push({ s: n.s, d: dd, v: (n.s - prev >= 2 ? 1 : 0.82) * (0.92 + r() * 0.08) });
        used[n.s] = 1;
      });
      if (amt && out.length && r() < amt * 0.6) { const p = out[(r() * out.length) | 0]; if (p.s < 15 && !used[p.s + 1]) out.push({ s: p.s + 1, d: p.d, v: 0.6 }); }
      if (amt && r() < amt * 0.35) out.forEach(n => { if (n.s >= 8 && n.d + 7 <= 14) n.d += 7; });
      out.sort((a, b) => a.s - b.s);
      return out;
    });
  }

  const LOOK = 0.12;
  let players = [], cur = null, timer = null;

  function Player(name) {
    const d = TR[name], t = ctx.currentTime;
    this.name = name; this.d = d; this.r = mulberry((Math.random() * 4294967296) >>> 0);
    this.beat = 60 / d.bpm; this.barLen = this.beat * 4; this.st = this.barLen / 16;
    this.I = d.intensity ? Itarget : d.I; this.lastT = t;
    const nodes = this.nodes = [], keep = n => { nodes.push(n); return n; };
    this.out = keep(G(0)); this.lp = keep(F('lowpass', d.outLP, 0.6)); this.out.connect(this.lp); this.lp.connect(N.music);
    this.rev = keep(G(0)); this.rev.connect(N.musicRev);
    this.drum = keep(G(1, this.out));
    const hp = PAN(0.15, this.drum); this.hat = hp ? keep(hp) : this.drum;
    // cowbell lead: filter -> out, reverb, tempo delay (dotted 8th)
    this.lead = keep(G(1)); this.leadLP = keep(F('lowpass', d.leadLP, 0.7));
    this.lead.connect(this.leadLP); this.leadLP.connect(this.out); this.leadLP.connect(this.rev);
    this.dsend = keep(G(d.delay)); this.dly = keep(ctx.createDelay(2)); this.dly.delayTime.value = this.beat * 0.75;
    this.dlp = keep(F('lowpass', 2600, 0.5)); this.dfb = keep(G(d.dfb));
    this.leadLP.connect(this.dsend); this.dsend.connect(this.dly); this.dly.connect(this.dlp);
    this.dlp.connect(this.dfb); this.dfb.connect(this.dly); this.dlp.connect(this.out);
    // distorted 808
    this.bassIn = keep(G(1)); this.sh = keep(ctx.createWaveShaper()); this.sh.curve = satCurve(d.drive);
    this.bassLP = keep(F('lowpass', d.bassLP, 0.7)); this.bassOut = keep(G(d.lv.bass, this.out));
    this.bassIn.connect(this.sh); this.sh.connect(this.bassLP); this.bassLP.connect(this.bassOut);
    // pad (side-chained by the kick)
    this.padIn = keep(G(1)); this.padDuck = keep(G(1, this.out)); this.padDuck.connect(this.rev);
    if (d.pad === 'choir') {      // dark "Memphis choir": saws through vowel formants
      const f1 = keep(F('lowpass', 3200, 0.7)), f2 = keep(F('peaking', 700, 4)), f3 = keep(F('peaking', 1150, 5)), f4 = keep(F('peaking', 2600, 6));
      f2.gain.value = 9; f3.gain.value = 8; f4.gain.value = 6;
      this.padIn.connect(f1); f1.connect(f2); f2.connect(f3); f3.connect(f4); f4.connect(this.padDuck);
    } else { const f = keep(F('lowpass', d.padLP, 0.9)); this.padIn.connect(f); f.connect(this.padDuck); }
    if (d.hiss > 0) {
      const s = ctx.createBufferSource(); s.buffer = B.hiss; s.loop = true;
      const g = keep(G(d.hiss, this.out)); s.connect(g); s.start(t, Math.random() * 2.5); this.hissSrc = s; nodes.push(s);
    }
    this.out.gain.setValueAtTime(0, t); this.out.gain.setTargetAtTime(d.vol, t, 0.3);
    this.rev.gain.setValueAtTime(0, t); this.rev.gain.setTargetAtTime(d.rev, t, 0.3);
    this.q = []; this.plan = d.intro.slice(); this.sec = null; this.secBar = 0; this.cyc = 0; this.riffs = {};
    this.nextBar = t + 0.1; this.lastBassF = 0; this.padV = null; this.padRoot = null; this.stopAt = 0; this.killAt = 0;
  }
  Player.prototype.stop = function () {
    if (this.stopAt) return;
    const t = ctx.currentTime; this.stopAt = t + 1.3; this.killAt = t + 4.5;
    for (const g of [this.out.gain, this.rev.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.32); }
  };
  Player.prototype.dispose = function () {
    if (this.padV) { const v = this.padV; this.padV = null; for (const o of v.oscs) { try { o.stop(); } catch (e) { /* */ } } safeDisc(v.oscs.concat([v.g])); }
    if (this.hissSrc) { try { this.hissSrc.stop(); } catch (e) { /* */ } }
    safeDisc(this.nodes); this.q.length = 0;
  };
  Player.prototype.tick = function (t) {
    if (this.killAt && t >= this.killAt) { this.dispose(); return false; }
    const dt = Math.min(0.2, Math.max(0, t - this.lastT)); this.lastT = t;
    if (this.d.intensity) {   // race: smooth intensity -> open filter, more 808 drive (+ gated layers)
      this.I += (Itarget - this.I) * (1 - Math.exp(-dt / 0.6));
      setP(this.lp.frequency, 3000 * Math.pow(6, this.I), 0.15, 0.01);
      setP(this.bassIn.gain, 1 + 1.3 * this.I, 0.15, 0.01);
    }
    const hz = t + LOOK;
    if (!this.stopAt) {
      if (this.nextBar < t - 0.25) this.nextBar = t + 0.05;   // after a stall
      while (this.nextBar < hz + 0.05) { this.genBar(this.nextBar); this.nextBar += this.barLen; }
    }
    while (this.q.length && this.q[0].t < hz) {
      const e = this.q.shift();
      if (this.stopAt && e.t > this.stopAt) continue;
      if (e.t < t - 0.05) continue;
      if (e.thr && this.I < e.thr) continue;
      try { e.f(Math.max(e.t, t)); } catch (err) { /* keep the music running */ }
    }
    return true;
  };
  Player.prototype.nextSection = function () {
    if (!this.plan.length) { this.plan = this.d.cycle.slice(); this.cyc++; }
    const S = this.sec = this.plan.shift(); this.secBar = 0;
    const amt = (S.mut || 0) + Math.min(0.25, this.cyc * 0.07);
    this.riffs = {};
    for (const k of [S.lead, S.lead2]) if (k) this.riffs[k] = mutate(this.d.riffs[k], amt, this.r);
  };
  Player.prototype.genBar = function (t0) {
    const d = this.d, r = this.r, st = this.st;
    if (!this.sec || this.secBar >= this.sec.bars) this.nextSection();
    const S = this.sec, b = this.secBar++, bi = b & 1, last = b === S.bars - 1;
    const nx = last ? (this.plan.length ? this.plan[0] : d.cycle[0]) : null;
    let fill = null;
    if (S.kick && last && S.fill !== 'none') fill = S.endFill || ['clap', 'hat', 'clap', 'stop', 'hat'][(r() * 5) | 0];
    else if (S.kick && (b & 3) === 3) fill = 'mini';
    const cut = fill === 'clap' || fill === 'hat' || fill === 'stop';
    const T = s => t0 + s * st + ((s & 1) ? d.swing * st : 0);
    const ev = (time, f, thr) => this.q.push({ t: time, f, thr: thr || 0 });
    const prog = d.prog[S.prog || 'A'], root = prog[b % prog.length];

    if (b === 0) {
      const lf = S.lpf || d.leadLP, to = S.lpTo, span = S.bars * this.barLen;
      ev(t0, tt => { const f = this.leadLP.frequency; f.cancelScheduledValues(tt); f.setTargetAtTime(lf, tt, 0.05); if (to) f.setTargetAtTime(to, tt + 0.1, span / 3); });
      if (S.crash && d.lv.crash) ev(t0, tt => hit(B.crash, tt, { gain: d.lv.crash, dest: this.drum, dest2: this.rev }));
    }
    // kick
    if (S.kick) {
      const pat = d.drums[S.kick][bi], has = {};
      for (let s = 0; s < 16; s++) if (pat[s] === 'x') { if (cut && s >= 12) continue; has[s] = 1; ev(T(s), tt => this.kick(tt, 1)); }
      if (!fill && r() < 0.22) { const g = [7, 14, 13][(r() * 3) | 0]; if (!has[g]) ev(T(g), tt => this.kick(tt, 0.7)); }
    }
    // clap / rim
    if (S.clap) {
      const pat = d.drums[S.clap][bi];
      for (let s = 0; s < 16; s++) { const c = pat[s]; if (!c || c === '.') continue; if (cut && s >= 12) continue; ev(T(s), tt => this.clap(tt, c === 'o' ? 0.5 : 1, S.rim)); }
      if (fill === 'clap') {
        [12, 13, 14, 15].forEach((s, i) => ev(T(s), tt => this.clap(tt, 0.35 + i * 0.2, S.rim)));
        ev(T(14) + st / 2, tt => this.clap(tt, 0.6, S.rim)); ev(T(15) + st / 2, tt => this.clap(tt, 0.85, S.rim));
      }
      if (fill === 'mini' && r() < 0.4) ev(T(15), tt => this.clap(tt, 0.35, S.rim));
    }
    // hats (+ intensity layers on the race track)
    if (S.hats && !(S.hatsFrom && b < S.hatsFrom)) {
      const pat = d.drums[S.hats][bi];
      for (let s = 0; s < 16; s++) {
        const c = pat[s];
        if ((fill === 'hat' || fill === 'stop') && s >= 12) break;
        if (c === 'X' || c === 'x' || c === 'o') { const v = c === 'X' ? 1 : c === 'x' ? 0.7 : 0.42; ev(T(s), tt => this.hat(tt, v)); }
        else if (c === 'O') ev(T(s), tt => this.hat(tt, 0.8, true));
        else if (c === 't') for (let k = 0; k < 3; k++) ev(T(s) + k * st * 2 / 3, tt => this.hat(tt, 0.5 + k * 0.17));
        else if (c === 'r') for (let k = 0; k < 2; k++) ev(T(s) + k * st / 2, tt => this.hat(tt, 0.55 + k * 0.2));
        else if (d.intensity && (s & 1)) ev(T(s), tt => this.hat(tt, 0.36), 0.35);      // 16ths layer
      }
      if (fill === 'hat') for (let k = 0; k < 8; k++) ev(T(12) + k * st / 2, tt => this.hat(tt, 0.35 + k * 0.08));
      if (fill === 'mini') for (let k = 1; k < 3; k++) ev(T(14) + k * st * 2 / 3, tt => this.hat(tt, 0.5 + k * 0.15));
      if (d.intensity) {
        if (bi === 0) for (let k = 1; k < 3; k++) ev(T(6) + k * st * 2 / 3, tt => this.hat(tt, 0.45 + k * 0.15), 0.55);   // triplet rolls
        if (bi === 1) ev(T(10), tt => this.hat(tt, 0.7, true), 0.75);                                                 // open hat
        if (bi === 1 && !cut) for (let k = 0; k < 8; k++) ev(T(12) + k * st / 2, tt => this.hat(tt, 0.3 + k * 0.07), 0.85); // 32nd roll
      }
    }
    // 808 bass
    if (S.bass) {
      const pat = d.bass[S.bass][bi] || [];
      for (const n of pat) {
        const s = n[0]; if (cut && s >= 12) continue;
        let len = n[2]; if (cut) len = Math.min(len, 12 - s);
        const f = mtof(deg2m(d.root, d.sc, root + n[1])), gl = !!n[3], dur = len * st - 0.004;
        ev(T(s), tt => this.bass(tt, f, dur, gl));
      }
    }
    // cowbell lines
    const line = (key, lv, thr) => {
      const rf = this.riffs[key]; if (!rf) return;
      for (const n of rf[bi]) {
        if (fill === 'stop' && n.s >= 12) continue;
        const m = deg2m(d.lead, d.sc, n.d), v = n.v * lv;
        ev(T(n.s), tt => this.cow(tt, m, v), thr);
      }
    };
    if (S.lead) line(S.lead, d.lv.lead, 0);
    if (S.lead2) line(S.lead2, d.lv.lead2, S.l2thr != null ? S.l2thr : (d.intensity ? 0.6 : 0));
    // pad
    if (S.pad) { if (b === 0 || root !== this.padRoot) { this.padRoot = root; const pl = S.padLv || 1; ev(t0, tt => this.padChord(tt, root, pl)); } }
    else if (b === 0 && this.padRoot !== null) { this.padRoot = null; ev(t0, tt => this.padRelease(tt)); }
    // reverse cymbal into the next section
    if (last && (S.riser || fill === 'stop' || (nx && nx.crash && fill))) {
      const tEnd = t0 + this.barLen;
      ev(Math.max(t0, tEnd - B.rev.duration), tt => this.riser(tt, tEnd));
    }
    this.q.sort((a, b2) => a.t - b2.t);
  };
  Player.prototype.kick = function (t, v) {
    hit(B.kick, t, { gain: v * this.d.lv.kick, dest: this.drum });
    const g = this.padDuck.gain; g.setTargetAtTime(0.4, t, 0.006); g.setTargetAtTime(1, t + 0.07, 0.1);
  };
  Player.prototype.clap = function (t, v, rim) {
    const lv = this.d.lv.clap;
    if (rim) {
      hit(B.rim, t, { gain: v * lv * 1.4, rate: 0.95, dest: this.drum, dest2: this.rev });
      hit(B.clap, t, { gain: v * lv * 0.45, rate: 1.1, dest: this.drum, dest2: this.rev });
    } else hit(B.clap, t, { gain: v * lv, dest: this.drum, dest2: this.rev });
  };
  Player.prototype.hat = function (t, v, open) {
    hit(open ? B.hatO : B.hatC, t, { gain: v * this.d.lv.hat, rate: 1 + (Math.random() - 0.5) * 0.05, dest: this.hat });
  };
  Player.prototype.cow = function (t, m, v) {
    const w = this.d.wow ? 1 + (Math.random() - 0.5) * this.d.wow : 1;
    hit(B.cow, t, { rate: Math.pow(2, (m - 72) / 12) * w, gain: v, dest: this.lead });
  };
  // 808: sine, pitch knock or glide from the previous note, saturated by the player's shaper
  Player.prototype.bass = function (t, f, dur, glide) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.connect(g); g.connect(this.bassIn);
    const pf = this.lastBassF; this.lastBassF = f;
    if (glide && pf) { o.frequency.setValueAtTime(pf, t); o.frequency.exponentialRampToValueAtTime(f, t + Math.min(0.11, dur * 0.5)); }
    else { o.frequency.setValueAtTime(f * 2.1, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03); }
    dur = Math.max(0.06, dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.004);
    if (dur > 0.12) g.gain.setTargetAtTime(0.22, t + 0.06, Math.max(0.2, dur * 0.6));   // decays under the shaper
    const te = t + dur; g.gain.setTargetAtTime(0, te - 0.012, 0.008);
    o.start(t); o.stop(te + 0.07);
    o.onended = () => safeDisc([o, g]);
  };
  Player.prototype.padChord = function (t, root, lv) {
    this.padRelease(t);
    const d = this.d, degs = d.pad7 ? [0, 2, 4, 6] : [0, 2, 4];
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(d.lv.pad * (lv || 1), t, 0.18); g.connect(this.padIn);
    const oscs = [];
    for (const k of degs) {
      const f = mtof(deg2m(d.padBase, d.sc, root + k));
      for (const dt of d.padVoices) {
        const o = ctx.createOscillator(); o.type = d.padWave; o.frequency.value = f; o.detune.value = dt + (Math.random() - 0.5) * 4;
        o.connect(g); o.start(t); oscs.push(o);
      }
    }
    this.padV = { g, oscs };
  };
  Player.prototype.padRelease = function (t) {
    const v = this.padV; if (!v) return; this.padV = null;
    v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.25);
    for (const o of v.oscs) o.stop(t + 1.6);
    v.oscs[0].onended = () => safeDisc(v.oscs.concat([v.g]));
  };
  Player.prototype.riser = function (t, tEnd) {
    const s = tEnd - B.rev.duration, off = Math.max(0, t - s);
    hit(B.rev, t, { off, gain: this.d.lv.riser, dest: this.out, dest2: this.rev, atk: off > 0 ? 0.01 : 0 });
  };

  function pump() {
    timer = null; if (!ctx) return;
    const t = ctx.currentTime;
    players = players.filter(p => p.tick(t));
    if (players.length) timer = setTimeout(pump, 25);
  }
  function wake() { if (!timer) timer = setTimeout(pump, 0); }
  function startMusic(track) {
    if (cur && cur.name === track && !cur.stopAt) return;
    if (cur) { cur.stop(); cur = null; }
    if (track !== 'none' && TR[track]) { cur = new Player(track); players.push(cur); }
    wake();
  }

  /* ------------------------------------------------------------- 5. engine */
  /* Per-architecture combustion model. n firings per cycle (cycle = 2 revs, rotary 1 rev),
     offs = timing offset per firing (fraction of the nominal interval), amps, banks (-> exhaust pipe),
     rise/dec = pulse shape (fraction of interval), noise = turbulence share, odd = [harmonic, amp],
     combs = [ms, feedback, damping] exhaust pipes, peaks = [Hz, Q, dB] resonances. */
  function engProfile(kind, cyl) {
    const P = { n: cyl, revs: 2, offs: null, amps: null, banks: null, jitA: 0.1, jitT: 0.012, rise: 0.035, dec: 0.16, noise: 0.25,
      nLP: 3500, odd: [[3, 0.12]], combs: [[2.2, 0.58, 0.5]], peaks: [[300, 3, 6], [1000, 3, 4], [2500, 3, 3]], lp: 4500, drive: 1.9, idle: 850, tilt: 1.3 };
    const set = o => Object.assign(P, o);
    const alt = (a, b) => Array.from({ length: P.n }, (_, i) => (i & 1 ? b : a));
    if (kind === 'rotary') {        // high, brappy, very even buzz
      set({ n: 2, revs: 1, amps: [1, 0.97], jitA: 0.04, jitT: 0.006, rise: 0.012, dec: 0.07, noise: 0.32, nLP: 6500,
        odd: [[2, 0.06], [3, 0.08]], combs: [[1.1, 0.5, 0.7]], peaks: [[650, 2, 6], [1900, 2.5, 6], [3800, 3, 4]], lp: 7500, drive: 2.4, idle: 1000, tilt: 1.7 });
    } else if (kind === 'boxer') {  // unequal-length headers: alternating intervals -> rumble
      if (cyl === 4) set({ offs: [0, 0.14, 0, 0.14], offLo: 1.4, offHi: 0.5, amps: [1, 0.82, 0.96, 0.78], tilt: 1.1, banks: [0, 1, 0, 1], rise: 0.04, dec: 0.19, noise: 0.26, nLP: 2600,
        odd: [[2, 0.12]], combs: [[2.7, 0.6, 0.45], [3.1, 0.6, 0.45]], peaks: [[200, 2.5, 7], [620, 3, 5], [1700, 3, 3]], lp: 3600, drive: 2.0, idle: 800 });
      else set({ offs: alt(0, 0.07), amps: alt(1, 0.9), banks: alt(0, 1), dec: 0.2, noise: 0.2,
        combs: [[2.4, 0.6, 0.45], [2.9, 0.6, 0.45]], peaks: [[230, 2.5, 6], [760, 3, 5], [2000, 3, 3]], lp: 3800, drive: 1.8, idle: 800 });
    } else if (kind === 'v' && cyl === 8) {   // cross-plane V8: uneven per-bank pulses -> lumpy burble
      set({ banks: [0, 1, 1, 0, 1, 0, 0, 1], amps: [1, 0.84, 0.9, 0.8, 0.96, 0.85, 0.95, 0.82], offs: [0, 0.03, -0.02, 0.04, 0, -0.03, 0.02, 0.01],
        jitA: 0.14, rise: 0.04, dec: 0.24, noise: 0.2, nLP: 2500, odd: [[2, 0.1], [3, 0.08]], tilt: 0.8,
        combs: [[3.6, 0.62, 0.4], [2.9, 0.62, 0.4]], peaks: [[140, 2, 7], [480, 3, 5], [1300, 2.5, 3]], lp: 3200, drive: 2.1, idle: 750 });
    } else if (kind === 'v' && cyl % 2 === 0) {
      set({ banks: alt(0, 1), amps: alt(1, 0.9), dec: 0.18, noise: 0.25, combs: [[2.2, 0.58, 0.5], [2.6, 0.58, 0.5]],
        peaks: [[260, 3, 5], [1000, 3, 5], [2600, 3, 3]], lp: 4500, drive: 2.0, idle: 800 });
    } else if (cyl === 3) {         // thrummy triple
      set({ amps: [1, 0.84, 0.93], offs: [0, 0.02, -0.02], rise: 0.04, dec: 0.17, noise: 0.26, nLP: 3000, odd: [[2, 0.14], [3, 0.08]],
        combs: [[2.0, 0.6, 0.5]], peaks: [[180, 2, 7], [560, 3, 5], [1600, 2.5, 3]], lp: 4000, drive: 2.0 });
    } else if (cyl === 4) {         // raspy buzzy four
      set({ amps: [1, 0.86, 0.95, 0.82], offs: [0, 0.02, -0.01, 0.015], jitA: 0.12, jitT: 0.015, rise: 0.03, dec: 0.13, noise: 0.38, nLP: 4500,
        odd: [[3, 0.18], [5, 0.1]], combs: [[1.6, 0.55, 0.6]], peaks: [[420, 2.5, 6], [1500, 2, 5], [3200, 3, 3]], lp: 6500, drive: 2.2, idle: 900, tilt: 1.7 });
    } else if (cyl === 5) {         // warbly five
      set({ amps: [1, 0.9, 0.97, 0.86, 0.94], offs: [0, 0.015, -0.01, 0.02, 0], rise: 0.035, dec: 0.17, noise: 0.25, nLP: 3500, odd: [[2, 0.1], [3, 0.12]],
        combs: [[2.1, 0.6, 0.5]], peaks: [[330, 3, 6], [1100, 3, 5], [2600, 3, 3]], lp: 5000, drive: 2.0 });
    } else if (cyl === 2) {
      set({ amps: [1, 0.85], offs: [0, 0.03], dec: 0.2, noise: 0.3, odd: [[2, 0.15], [3, 0.1]],
        combs: [[2.6, 0.6, 0.45]], peaks: [[160, 2, 7], [500, 3, 5], [1400, 3, 3]], lp: 3500, drive: 2.2 });
    } else {                        // inline 6 (and 7/8): smooth silky howl
      set({ amps: [1, 0.97, 0.99, 0.96, 1, 0.98, 0.97, 0.99].slice(0, cyl), jitA: 0.06, jitT: 0.008, rise: 0.05, dec: 0.22, noise: 0.14, nLP: 3000,
        odd: [[2, 0.15], [3, 0.12]], combs: [[2.4, 0.62, 0.45]], peaks: [[300, 3, 6], [880, 4, 7], [2100, 3, 3]], lp: 4200, drive: 1.6, idle: 800, tilt: 1.1 });
    }
    const n = P.n;
    if (!P.offs) P.offs = new Array(n).fill(0);
    if (!P.amps) P.amps = new Array(n).fill(1);
    if (!P.banks) P.banks = new Array(n).fill(0);
    return P;
  }
  // Renders one seamless loop (integer number of engine cycles) at ~targetRpm, load on/off.
  function renderEngineLayer(P, target, on, seed, pos) {
    const r = mulberry(seed);
    const cycLen = Math.max(16, Math.round(SR * 60 * P.revs / target));
    const ref = SR * 60 * P.revs / cycLen;
    const nCyc = Math.max(4, Math.ceil(0.5 * SR / cycLen)), L = nCyc * cycLen;
    const nb = P.combs.length, X = [];
    for (let b = 0; b < nb; b++) X.push(new Float32Array(L));
    const I = cycLen / P.n;
    const rise = Math.max(1, P.rise * I * (on ? 1 : 1.5)), dec = Math.max(2, P.dec * I * (on ? 1 : 1.45));
    const nzS = P.noise * (on ? 1 : 0.55), jitA = P.jitA * (on ? 1 : 2.6), jitT = P.jitT * (on ? 1 : 1.8);
    const pl = Math.min(L, Math.ceil(Math.max(dec * 7, I * 3.2)));
    const envT = new Float32Array(pl), oddT = new Float32Array(pl);
    for (let j = 0; j < pl; j++) {
      const at = 1 - Math.exp(-j / rise);
      envT[j] = at * Math.exp(-j / dec);
      let o = 0; for (const h of P.odd) o += h[1] * Math.sin(TAU * h[0] * j / I);
      oddT[j] = o * at * Math.exp(-j / (0.6 * I)) * (on ? 1 : 0.5);
    }
    // turbulence noise (low-passed, unit rms)
    const nzA = white(L, r), kn = 1 - Math.exp(-TAU * P.nLP * (on ? 1 : 0.6) / SR); let s0 = 0;
    for (let i = 0; i < L; i++) { s0 += kn * (nzA[i] - s0); nzA[i] = s0; }
    const nr = 1 / rmsOf(nzA), oS = (P.offLo || 1) + ((P.offHi || 1) - (P.offLo || 1)) * (pos || 0);   // boxer: lope strongest low down
    for (let c = 0; c < nCyc; c++) for (let k = 0; k < P.n; k++) {
      const amp = P.amps[k] * (1 + jitA * (r() * 2 - 1)) * (!on && r() < 0.12 ? 1.3 : 1);
      const t0 = (c * P.n + k + P.offs[k] * oS + jitT * (r() * 2 - 1)) * I;
      const i0 = ((Math.round(t0) % L) + L) % L, xb = X[P.banks[k] % nb], a0 = 1 - nzS, a1 = nzS * 2 * nr;
      for (let j = 0, idx = i0; j < pl; j++, idx++) {
        if (idx >= L) idx -= L;
        xb[idx] += amp * (envT[j] * (a0 + a1 * nzA[idx]) + oddT[j]);
      }
    }
    // exhaust: comb pipes per bank -> resonances -> 24 dB low-pass -> DC block.
    // The excitation is periodic, so after a short warm-up (end of the period) the output loops seamlessly.
    const cbs = P.combs.map(c => ({ d: Math.max(8, Math.round(c[0] * SR / 1000)), fb: c[1] * (on ? 1 : 0.85), damp: c[2], i: 0, s: 0 }));
    for (const c of cbs) c.buf = new Float32Array(c.d);
    const pk = P.peaks.map(p => BQ('pk', p[0], p[1], p[2] * (on ? 1 : 0.7)));
    const lp1 = BQ('lp', P.lp * (on ? 1 : 0.42), 0.707), lp2 = BQ('lp', P.lp * (on ? 1.15 : 0.5), 0.707);
    const out = new Float32Array(L), dcR = 1 - TAU * 22 / SR; let dx = 0, dy = 0, hx = 0, hy = 0;
    const ha = 1 / (1 + TAU * 250 / SR), tilt = (P.tilt || 1.2) * (on ? 1 : 0.6);
    const W = Math.min(L, (0.15 * SR) | 0);
    for (let p = L - W; p < 2 * L; p++) {
      const i = p < L ? p : p - L; let s = 0;
      for (let b = 0; b < nb; b++) {
        const c = cbs[b], dl = c.buf[c.i]; c.s += c.damp * (dl - c.s);
        const y = X[b][i] + c.fb * c.s; c.buf[c.i] = y; c.i++; if (c.i >= c.d) c.i = 0; s += y;
      }
      for (const f of pk) s = bq(f, s);
      s = bq(lp2, bq(lp1, s));
      const y = s - dx + dcR * dy; dx = s; dy = y;
      hy = ha * (hy + y - hx); hx = y;                 // presence: radiated sound ~ derivative of the flow
      if (p >= L) out[p - L] = y + tilt * hy;
    }
    // saturation + loudness normalisation (equal rms across rpm layers)
    const drive = P.drive * (on ? 1 : 0.65), k = 0.28 / rmsOf(out);
    for (let i = 0; i < L; i++) out[i] = Math.tanh(drive * k * out[i]);
    const kr = (on ? 0.2 : 0.12) / rmsOf(out); let m = 0;
    for (let i = 0; i < L; i++) { out[i] *= kr; m = Math.max(m, Math.abs(out[i])); }
    if (m > 0.95) for (let i = 0; i < L; i++) out[i] *= 0.95 / m;
    return { ref, data: out };
  }
  // 5 rpm layers from idle to redline; each (on, off) buffer is rendered as its own background
  // job, idle first, so setEngine() returns at once and the sound fills in within a few frames.
  function engineSet(c) {
    const P = engProfile(c.kind, c.cyl), idle = P.idle, red = Math.max(c.redline, idle * 2.5);
    const set = { P, targets: [], refs: [], on: [null, null, null, null, null], off: [null, null, null, null, null] };
    const seed = hashStr(c.kind + c.cyl);
    for (let k = 0; k < 5; k++) {
      const target = idle * Math.pow(red / idle, k / 4), cyc = Math.max(16, Math.round(SR * 60 * P.revs / target));
      set.targets.push(target); set.refs.push(SR * 60 * P.revs / cyc);
    }
    set.pend = [];
    for (let k = 0; k < 5; k++) for (const ld of ['on', 'off']) {
      set.pend.push(() => { set[ld][k] = toBuf([renderEngineLayer(P, set.targets[k], ld === 'on', seed + k * 7 + (ld === 'on' ? 0 : 3), k / 4).data]); });
    }
    return set;
  }
  let engQueued = false;
  function engJob() {           // renders one pending layer, current car first
    engQueued = false;
    let s = E.set && E.set.pend.length ? E.set : null;
    if (!s) for (const v of ECache.values()) if (v.pend.length) { s = v; break; }
    if (!s) return;
    s.pend.shift()();
    queueEng();
  }
  function queueEng() {
    let any = false; for (const v of ECache.values()) if (v.pend.length) any = true;
    if (any && !engQueued) { engQueued = true; addJob(engJob, true); }
  }

  const E = { cfg: null, set: null, P: null, layers: [], gain: null, chop: null, inS: null, inG: null, w: [0, 0, 0, 0, 0], rd: [],
    load: 0, rpm: 900, vol: 0, lastT: 0, quiet: 0, thrHi: -9, bStart: 0, bEnd: 0, lim: false, limNext: 0, boost: 0, spool: 0 };
  const ECache = new Map();
  function buildEngine() {
    if (!ctx || !E.cfg) return;
    const c = E.cfg, key = c.kind + c.cyl + '_' + c.redline;
    for (let i = 0; i < E.layers.length; i++) layerStop(i);
    let set = ECache.get(key);
    if (!set) { set = engineSet(c); ECache.set(key, set); if (ECache.size > 4) ECache.delete(ECache.keys().next().value); }
    E.set = set; E.P = set.P; E.layers = set.refs.map(() => ({ on: null, off: null, z: 0 }));
    queueEng();
    if (!c.turbo) turboSleep();
  }
  function layerStart(i) {
    const L = E.layers[i], t = ctx.currentTime;
    for (const k of ['on', 'off']) {
      const buf = E.set[k][i], s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
      s.playbackRate.value = clamp(E.rpm / E.set.refs[i], 0.25, 4);
      const g = ctx.createGain(); g.gain.value = 0; s.connect(g); g.connect(E.gain);
      s.start(t, Math.random() * buf.duration * 0.9);
      L[k] = { s, g };
    }
  }
  function layerStop(i) {
    const L = E.layers[i]; if (!L || !L.on) return;
    const t = ctx.currentTime;
    for (const k of ['on', 'off']) {
      const v = L[k]; v.g.gain.setTargetAtTime(0, t, 0.01); v.s.stop(t + 0.08);
      v.s.onended = () => safeDisc([v.s, v.g]); L[k] = null;
    }
  }
  function intakeStart() {
    const s = ctx.createBufferSource(); s.buffer = bf('intake'); s.loop = true;
    E.inG = G(0, E.chop); s.connect(E.inG); s.start(ctx.currentTime, Math.random()); E.inS = s;
  }
  function engineSleep() {
    for (let i = 0; i < E.layers.length; i++) layerStop(i);
    if (E.inS) { const s = E.inS, g = E.inG; s.stop(ctx.currentTime + 0.1); s.onended = () => safeDisc([s, g]); E.inS = E.inG = null; }
  }
  function pop(t, g) {
    const p = bf('pops');
    hit(p[(Math.random() * p.length) | 0], t, { rate: rr(0.8, 1.25), gain: clamp(g, 0, 0.25), dest: N.eng });
  }
  function engineUpdate(rpm, throttle, vol) {
    if (!ctx || !E.set) return;
    const t = ctx.currentTime; let dt = t - E.lastT; E.lastT = t; if (!(dt > 0) || dt > 0.25) dt = 1 / 60;
    const red = E.cfg.redline;
    rpm = clamp(num(rpm, 900), 300, red * 1.1);
    const thr = clamp(num(throttle, 0), 0, 1); vol = clamp(num(vol, 0), 0, 1);
    E.rpm = rpm; E.vol = vol;
    if (vol < 0.002) {
      setP(E.gain.gain, 0, 0.04); if (E.inG) setP(E.inG.gain, 0, 0.04);
      if (!E.quiet) E.quiet = t; else if (t - E.quiet > 0.6) engineSleep();
      return;
    }
    E.quiet = 0;
    // load (throttle) smoothing; idle counts as part load
    const idl = clamp(1 - (rpm - E.P.idle) / 900, 0, 1), lt = Math.max(thr, 0.4 * idl);
    E.load += (lt - E.load) * (1 - Math.exp(-dt / (lt > E.load ? 0.035 : 0.09)));
    const wOn = Math.sin(E.load * Math.PI / 2), wOff = Math.cos(E.load * Math.PI / 2);
    // equal-power crossfade between the two neighbouring rpm layers
    const set = E.set, refs = set.refs, n = refs.length, w = E.w, rd = E.rd;
    rd.length = 0;
    for (let i = 0; i < n; i++) { w[i] = 0; if (set.on[i] && set.off[i]) rd.push(i); }   // layers rendered so far
    const m = rd.length;
    if (m) {
      if (rpm <= refs[rd[0]]) w[rd[0]] = 1;
      else if (rpm >= refs[rd[m - 1]]) w[rd[m - 1]] = 1;
      else for (let j = 0; j < m - 1; j++) {
        const a = rd[j], b = rd[j + 1];
        if (rpm < refs[b]) { const x = Math.log(rpm / refs[a]) / Math.log(refs[b] / refs[a]); w[a] = Math.cos(x * Math.PI / 2); w[b] = Math.sin(x * Math.PI / 2); break; }
      }
    }
    for (let i = 0; i < n; i++) {
      const L = E.layers[i];
      if (w[i] > 0.001) {
        if (!L.on) layerStart(i);
        L.z = 0;
        const rate = clamp(rpm / refs[i], 0.25, 4);
        setP(L.on.g.gain, w[i] * wOn, 0.03); setP(L.off.g.gain, w[i] * wOff, 0.03);
        setP(L.on.s.playbackRate, rate, 0.02, 0.0015); setP(L.off.s.playbackRate, rate, 0.02, 0.0015);
      } else if (L.on) {
        setP(L.on.g.gain, 0, 0.03); setP(L.off.g.gain, 0, 0.03);
        L.z += dt; if (L.z > 0.35) layerStop(i);
      }
    }
    const rn = clamp(rpm / red, 0, 1.1);
    setP(E.gain.gain, vol * 0.75 * (0.5 + 0.5 * rn) * (0.72 + 0.28 * E.load), 0.03);
    // induction noise
    if (!E.inS) intakeStart();
    setP(E.inG.gain, vol * 0.1 * Math.pow(E.load, 1.5) * Math.pow(rn, 1.6), 0.05);
    setP(E.inS.playbackRate, 0.55 + 0.75 * rn, 0.05, 0.004);
    // bouncing rev limiter (~20-29 Hz ignition cut), scheduled a little ahead
    const c = E.chop.gain;
    if (rpm >= red - 50 && thr > 0.3) {
      if (!E.lim) { E.lim = true; E.limNext = Math.max(t, E.limNext); }
      if (E.limNext < t) E.limNext = t;
      while (E.limNext < t + 0.1) {
        const tt = E.limNext, per = 1 / rr(20, 29);
        c.setTargetAtTime(0.18, tt, 0.003); c.setTargetAtTime(1, tt + per * 0.5, 0.004);
        if (Math.random() < 0.16) pop(tt + per * 0.3, 0.16 * vol);
        E.limNext = tt + per;
      }
    } else if (E.lim) { E.lim = false; c.cancelScheduledValues(t); c.setTargetAtTime(1, t, 0.01); }
    // lift-off burble / anti-lag pops
    if (thr > 0.6) E.thrHi = t;
    if (thr <= 0.3 && t - E.thrHi < 0.35 && rpm > 4000 && t > E.bEnd) {
      E.bStart = t; E.bEnd = t + 0.4 + 0.8 * Math.random() * clamp((rpm - 4000) / Math.max(500, red - 4000), 0.25, 1); E.thrHi = -9;
      pop(t + 0.02, vol * 0.24);
    }
    if (t < E.bEnd && thr <= 0.35) {
      const life = (E.bEnd - t) / (E.bEnd - E.bStart), rate = 6 + 14 * life;
      if (Math.random() < rate * dt) pop(t + Math.random() * dt, vol * (0.1 + 0.15 * Math.random()) * (0.5 + 0.5 * life));
    }
  }

  /* ------------------------------------------- 6. turbo, tyres, wind, shift */
  const T = { on: false, o: null, og: null, ns: null, bp: null, g: null, quiet: 0, last: 0 };
  function turboWake() {
    if (T.on) return;
    const t = ctx.currentTime;
    T.g = G(0, N.eng);
    T.o = ctx.createOscillator(); T.o.type = 'sine'; T.o.frequency.value = 1500; T.og = G(0.6, T.g); T.o.connect(T.og);
    T.ns = ctx.createBufferSource(); T.ns.buffer = B.noise; T.ns.loop = true; T.bp = F('bandpass', 1700, 9, T.g); T.ns.connect(T.bp);
    T.o.start(t); T.ns.start(t, Math.random()); T.on = true; T.quiet = 0;
  }
  function turboSleep() {
    if (!T.on) return;
    const t = ctx.currentTime, o = T.o, ns = T.ns, nodes = [T.o, T.og, T.ns, T.bp, T.g];
    T.g.gain.setTargetAtTime(0, t, 0.02); o.stop(t + 0.15); ns.stop(t + 0.15);
    o.onended = () => safeDisc(nodes);
    T.on = false;
  }
  function turbo(spool, boost) {
    if (!ctx || !E.cfg || !E.cfg.turbo) return;
    const s = clamp(num(spool, 0), 0, 1), b = clamp(num(boost, 0), 0, 2.5); E.boost = b; E.spool = s; T.last = ctx.currentTime;
    const g = E.vol * s * s * (0.3 + 0.7 * Math.min(1, b / 1.3)) * 0.05;
    const t = ctx.currentTime;
    if (g > 0.0008) { turboWake(); T.quiet = 0; }
    else { if (!T.on) return; if (!T.quiet) T.quiet = t; else if (t - T.quiet > 1) { turboSleep(); return; } }
    const f = 1500 + 4300 * s;
    setP(T.o.frequency, f * (1 + (Math.random() - 0.5) * 0.004), 0.04, 0.002); setP(T.bp.frequency, f * 1.15, 0.04, 0.002);
    setP(T.g.gain, g, 0.05);
  }
  function blowoff() {
    if (!ctx) return;
    const t = ctx.currentTime, b = E.boost || 1, s = clamp(b / 1.5, 0.45, 1);
    nz(t, { type: 'bandpass', f0: 4200, f1: 700, ft: 0.38, q: 1.1, gain: 0.55 * s, a: 0.004, hold: 0.04, d: 0.11, dest: N.eng });
    nz(t, { type: 'highpass', f0: 5000, q: 0.7, gain: 0.15 * s, a: 0.003, d: 0.05, dest: N.eng });
    if (b > 0.9) {               // compressor surge flutter "stu-tu-tu"
      const src = ctx.createBufferSource(); src.buffer = B.noise; src.loop = true;
      const f = F('bandpass', 900, 1.4), g = ctx.createGain(); src.connect(f); f.connect(g); g.connect(N.eng);
      const t0 = t + 0.05, rate = rr(18, 24), nP = 7 + ((Math.random() * 4) | 0), pk = 0.45 * s, end = t0 + nP / rate + 0.1;
      g.gain.setValueAtTime(0, t);
      for (let k = 0; k < nP; k++) { const tk = t0 + k / rate, a = pk * Math.pow(0.8, k); g.gain.setTargetAtTime(a, tk, 0.003); g.gain.setTargetAtTime(a * 0.08, tk + 0.45 / rate, 0.005); }
      g.gain.setTargetAtTime(0, end - 0.08, 0.01);
      f.frequency.setValueAtTime(900, t0); f.frequency.exponentialRampToValueAtTime(450, end);
      src.start(t, Math.random()); src.stop(end + 0.05);
      src.onended = () => safeDisc([src, f, g]);
    }
  }
  const Ti = { on: false, s: null, g: null, gv: 0, w: 0, quiet: 0, last: 0 };
  function tires(slip, kmh, force) {
    if (!ctx) return;
    if (!force) Ti.last = ctx.currentTime;
    slip = clamp(num(slip, 0), 0, 1); kmh = Math.max(0, num(kmh, 0));
    const x = clamp((slip - 0.1) / 0.55, 0, 1), sm = x * x * (3 - 2 * x);
    const spd = kmh > 4 ? Math.min(1, 0.45 + kmh / 90) : (slip > 0.6 ? 0.4 : 0);
    const g = sm * spd * 0.2, t = ctx.currentTime;
    if (g > 0.001) {
      Ti.quiet = 0;
      if (!Ti.on) { Ti.s = ctx.createBufferSource(); Ti.s.buffer = bf('tire'); Ti.s.loop = true; Ti.g = G(0, N.eng); Ti.s.connect(Ti.g); Ti.s.start(t, Math.random() * 1.5); Ti.on = true; Ti.gv = 0; }
    } else {
      if (!Ti.on) return;
      if (!Ti.quiet && !force) Ti.quiet = t;
      else if (force || t - Ti.quiet > 1) { const s = Ti.s, gg = Ti.g; gg.gain.setTargetAtTime(0, t, 0.015); s.stop(t + 0.12); s.onended = () => safeDisc([s, gg]); Ti.on = false; return; }
    }
    setP(Ti.g.gain, g, g > Ti.gv ? 0.05 : 0.14); Ti.gv = g;
    Ti.w = (Ti.w + (Math.random() - 0.5) * 0.02) * 0.97;
    setP(Ti.s.playbackRate, clamp(0.86 + 0.22 * slip + 0.0011 * kmh + Ti.w, 0.6, 1.6), 0.06, 0.002);
  }
  const W = { on: false, s: null, f: null, g: null, quiet: 0, last: 0 };
  function wind(kmh, force) {
    if (!ctx) return;
    if (!force) W.last = ctx.currentTime;
    const x = clamp(num(kmh, 0) / 260, 0, 1.2), g = 0.12 * Math.pow(x, 1.7), t = ctx.currentTime;
    if (g > 0.0008) {
      W.quiet = 0;
      if (!W.on) { W.s = ctx.createBufferSource(); W.s.buffer = bf('wind'); W.s.loop = true; W.f = F('lowpass', 300, 0.5); W.g = G(0, N.eng); W.s.connect(W.f); W.f.connect(W.g); W.s.start(t, Math.random() * 2); W.on = true; }
    } else {
      if (!W.on) return;
      if (!W.quiet && !force) W.quiet = t;
      else if (force || t - W.quiet > 1.2) { const n = [W.s, W.f, W.g]; W.g.gain.setTargetAtTime(0, t, 0.03); W.s.stop(t + 0.2); W.s.onended = () => safeDisc(n); W.on = false; return; }
    }
    setP(W.g.gain, g, 0.15); setP(W.f.frequency, 220 + 2600 * x, 0.2, 0.01);
  }
  function shift(up) {
    if (!ctx) return;
    const t = ctx.currentTime;
    hit(bf('clunk'), t, { gain: 0.2, rate: up === false ? 0.85 : 1, dest: N.eng });
    if (E.set && E.chop) {
      const c = E.chop.gain; c.cancelScheduledValues(t);
      c.setTargetAtTime(0.15, t, 0.008); c.setTargetAtTime(1, t + 0.08, 0.025);
      E.limNext = t + 0.12;
      if (up !== false && E.rpm > 5000 && E.vol > 0.05 && Math.random() < 0.4) pop(t + 0.03, 0.18 * E.vol);
    }
  }

  // If the game stops calling the per-frame updates (screen change, pause), silence and free the voices.
  function watchdog() {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (E.set && t - E.lastT > 0.8 && (E.inS || E.layers.some(l => l.on))) { setP(E.gain.gain, 0, 0.03); engineSleep(); }
    if (Ti.on && t - Ti.last > 0.8) tires(0, 0, true);
    if (W.on && t - W.last > 0.8) wind(0, true);
    if (T.on && t - T.last > 0.8) turboSleep();
  }

  /* ------------------------------------------------------------- 7. sfx */
  // UI palette = F# phrygian dominant cowbells (78 F#, 82 A#, 85 C#, 90 F#'), 808 subs, claps, rims.
  const SFX = {
    click() { const t = ctx.currentTime; cb(t, 85, 0.12, { cut: 0.05, ct: 0.015 }); hit(B.rim, t, { gain: 0.08, rate: 1.1 }); sub(t, 110, 0.14, { cut: 0.04, ct: 0.012 }); },
    hover() { const t = ctx.currentTime; hit(B.hatC, t, { gain: 0.028, rate: 1.3 }); cb(t, 90, 0.012, { cut: 0.02, ct: 0.01 }); },
    tab() { const t = ctx.currentTime; cb(t, 78, 0.095, { cut: 0.06 }); cb(t + 0.05, 85, 0.1, { cut: 0.1, rev: 0.08 }); hit(B.hatC, t + 0.05, { gain: 0.045 }); },
    back() { const t = ctx.currentTime; cb(t, 85, 0.09, { cut: 0.05 }); cb(t + 0.055, 78, 0.1, { cut: 0.14, bend: 0.8, bendT: 0.12 }); sub(t + 0.055, 92.5, 0.12, { cut: 0.08 }); },
    toggle(o) { const t = ctx.currentTime, a = o.on === false ? [88, 81] : [81, 88]; cb(t, a[0], 0.075, { cut: 0.04 }); cb(t + 0.04, a[1], 0.09, { cut: 0.08 }); hit(B.rim, t, { gain: 0.06 }); },
    slider(o) { const t = ctx.currentTime, v = clamp(num(o.v, num(o.value, 0.5)), 0, 1); hit(B.rim, t, { gain: 0.032, rate: 0.9 + v * 0.6, cut: 0.03, ct: 0.01 }); },
    buy() {
      const t = ctx.currentTime, t2 = t + 0.085;
      sub(t, 92.5, 0.22, { cut: 0.28, ct: 0.05 }); hit(B.clap, t, { gain: 0.05, rev: 0.06 });
      cb(t, 78, 0.07, { cut: 0.12 }); cb(t, 85, 0.06, { cut: 0.12 });
      cb(t2, 90, 0.07, { cut: 0.35, rev: 0.12 }); cb(t2, 94, 0.055, { cut: 0.35, rev: 0.12 }); cb(t2, 97, 0.03, { cut: 0.25 });
      hit(B.hatO, t2, { gain: 0.05, cut: 0.3 });
    },
    error() {
      const t = ctx.currentTime;
      for (const d of [0, 0.12]) { cb(t + d, 54, 0.08, { cut: 0.09 + d * 0.25 }); cb(t + d, 55, 0.07, { cut: 0.09 + d * 0.25 }); }
      tone(t, { type: 'sawtooth', f: 92.5, gain: 0.035, a: 0.006, hold: 0.17, d: 0.03, lp: 700 });
      tone(t, { type: 'sawtooth', f: 98, gain: 0.03, a: 0.006, hold: 0.17, d: 0.03, lp: 700 });
    },
    equip() { const t = ctx.currentTime; sub(t, 92.5, 0.2, { cut: 0.2 }); cb(t, 78, 0.07, { cut: 0.08 }); cb(t + 0.06, 85, 0.07, { cut: 0.2, rev: 0.1 }); hit(B.clap, t + 0.06, { gain: 0.05, rev: 0.1 }); hit(B.hatC, t, { gain: 0.04 }); },
    upgrade(o) {
      const t = ctx.currentTime, L = clamp(Math.round(num(o.level, 1)), 1, 5), tr = (L - 1) * 2;
      [78, 85, 90].forEach((m, i) => cb(t + i * 0.055, m + tr, 0.07 + 0.01 * i, { cut: 0.25, rev: 0.12 }));
      sub(t + 0.11, 92.5 * Math.pow(2, tr / 12), 0.2, { cut: 0.3 }); hit(B.clap, t + 0.11, { gain: 0.07, rev: 0.15 });
      if (L >= 4) hit(B.hatO, t + 0.11, { gain: 0.05 });
      if (L === 5) cb(t + 0.165, 97, 0.05, { cut: 0.3, rev: 0.2 });
    },
    nearmiss(o) {
      const t = ctx.currentTime, tier = clamp(Math.round(num(o.tier, 0)), 0, 2), pan = clamp(num(o.pan, 0), -1, 1);
      nz(t, { type: 'bandpass', f0: 2400, f1: 450, ft: 0.3, q: 1.3, gain: 0.16 + 0.05 * tier, a: 0.05, hold: 0.03, d: 0.08, pan, panTo: -pan * 0.4, panT: 0.3 });
      if (tier === 0) hit(B.rim, t + 0.04, { gain: 0.03, pan: pan * 0.5 });
      if (tier >= 1) cb(t + 0.04, 85 + (tier - 1) * 5, 0.06, { cut: 0.12, pan: pan * 0.5 });
      if (tier >= 2) { hit(B.clap, t + 0.04, { gain: 0.07, rev: 0.1 }); sub(t + 0.04, 92.5, 0.15, { cut: 0.15 }); }
    },
    split() {
      const t = ctx.currentTime, t2 = t + 0.03;
      nz(t, { type: 'bandpass', f0: 3000, f1: 380, ft: 0.38, q: 1.1, gain: 0.17, a: 0.04, d: 0.1, pan: -0.85, panTo: -0.4 });
      nz(t + 0.015, { type: 'bandpass', f0: 3000, f1: 380, ft: 0.38, q: 1.1, gain: 0.17, a: 0.04, d: 0.1, pan: 0.85, panTo: 0.4 });
      cb(t2, 85, 0.09, { cut: 0.2, rev: 0.12 }); cb(t2, 90, 0.07, { cut: 0.2, rev: 0.12 });
      sub(t2, 92.5, 0.22, { cut: 0.25 }); hit(B.clap, t2, { gain: 0.08, rev: 0.15 });
    },
    combo(o) {
      const t = ctx.currentTime, n = Math.max(0, num(o.n, 5)), k = Math.min(6, Math.floor(n / 5)), tr = [0, 1, 3, 5, 7, 8, 12][k], t2 = t + 0.09;
      [78, 82, 85].forEach((m, i) => cb(t + i * 0.045, m + tr, 0.07, { cut: 0.2, rev: 0.1 }));
      for (let i = 0; i < 3; i++) hit(B.hatC, t2 + i * 0.03, { gain: 0.03 + i * 0.01 });
      hit(B.clap, t2, { gain: 0.07, rev: 0.12 }); sub(t2, 92.5, 0.16, { cut: 0.2 });
    },
    comboLost() {      // tape stop
      const t = ctx.currentTime;
      cb(t, 85, 0.08, { bend: 0.3, bendT: 0.45, cut: 0.4, ct: 0.06 });
      sub(t, 110, 0.18, { bend: 0.35, bendT: 0.5, cut: 0.45, ct: 0.05 });
      hit(B.rim, t, { gain: 0.03, rate: 0.8 });
    },
    driftStart() { const t = ctx.currentTime; nz(t, { type: 'bandpass', f0: 600, f1: 2000, ft: 0.18, q: 2, gain: 0.05, a: 0.08, d: 0.05 }); cb(t + 0.08, 73, 0.035, { cut: 0.1 }); },
    driftScore(o) {
      const t = ctx.currentTime, tier = clamp(Math.round(num(o.tier, 0)), 0, 3), tr = [0, 3, 5, 7][tier];
      cb(t, 78 + tr, 0.07 + 0.01 * tier, { cut: 0.2, rev: 0.1 }); cb(t, 85 + tr, 0.06 + 0.01 * tier, { cut: 0.2, rev: 0.1 });
      sub(t, 92.5, 0.14 + 0.04 * tier, { cut: 0.2 + 0.05 * tier });
      if (tier >= 1) hit(B.clap, t, { gain: 0.06 + 0.02 * tier, rev: 0.12 });
      if (tier >= 2) { cb(t + 0.07, 90 + tr, 0.06, { cut: 0.3, rev: 0.15 }); for (let i = 0; i < 3; i++) hit(B.hatC, t + 0.07 + i * 0.035, { gain: 0.035 }); }
      if (tier >= 3) { hit(B.crash, t, { gain: 0.07, rev: 0.1 }); cb(t + 0.14, 97, 0.05, { cut: 0.4, rev: 0.2 }); }
    },
    crash() {
      const t = ctx.currentTime; duck(1.6);
      sub(t, 38, 0.45); hit(B.kick, t, { gain: 0.42, rate: 0.75 });
      hit(bf('metal'), t, { gain: 0.36, rate: rr(0.85, 1.05), rev: 0.18 });
      hit(bf('glass'), t + 0.025, { gain: 0.24, pan: rr(-0.4, 0.4), rev: 0.15 });
      nz(t, { type: 'lowpass', f0: 4000, f1: 300, ft: 0.5, q: 0.5, gain: 0.25, a: 0.003, d: 0.14 });
    },
    scrape(o) {
      const a = clamp(num(o.amount, num(o.a, 0.6)), 0, 1); if (a < 0.02) return;
      const t = ctx.currentTime, b = bf('scrape');
      hit(b, t, { off: Math.random() * (b.duration - 0.4), gain: 0.22 * a, atk: 0.015, cut: 0.22, ct: 0.04, rate: rr(0.9, 1.1) });
    },
    countdown(o) {
      const t = ctx.currentTime, n = Math.round(num(o.n, 3));
      cb(t, 78, 0.11, { cut: 0.22, rev: 0.1 }); if (n === 1) cb(t, 85, 0.06, { cut: 0.22 });
      sub(t, 92.5, 0.22, { cut: 0.22 }); hit(B.rim, t, { gain: 0.05 });
    },
    go() {
      const t = ctx.currentTime;
      cb(t, 90, 0.1, { rev: 0.18, cut: 0.6 }); cb(t, 85, 0.08, { rev: 0.18, cut: 0.6 }); cb(t, 82, 0.07, { cut: 0.6 });
      sub(t, 92.5, 0.34, { cut: 0.7, ct: 0.1 }); hit(B.kick, t, { gain: 0.32 }); hit(B.clap, t, { gain: 0.1, rev: 0.2 }); hit(B.crash, t, { gain: 0.12, rev: 0.15 });
    },
    levelup() {
      const t = ctx.currentTime, t2 = t + 0.45;
      [66, 73, 78, 82, 85, 90].forEach((m, i) => cb(t + i * 0.07, m, 0.06 + 0.006 * i, { cut: 0.3, rev: 0.12 }));
      [85, 90, 94].forEach(m => cb(t2, m, 0.07, { cut: 0.9, ct: 0.1, rev: 0.25 }));
      sub(t2, 92.5, 0.3, { cut: 0.7 }); hit(B.clap, t2, { gain: 0.1, rev: 0.2 }); hit(B.crash, t2, { gain: 0.12, rev: 0.2 }); hit(B.kick, t2, { gain: 0.25 });
    },
    mission() {
      const t = ctx.currentTime, t2 = t + 0.14;
      [78, 85, 90].forEach((m, i) => cb(t + i * 0.07, m, 0.07, { cut: 0.25, rev: 0.12 }));
      hit(B.clap, t2, { gain: 0.07, rev: 0.15 }); sub(t2, 92.5, 0.18, { cut: 0.25 });
    },
    caseTap(o) {
      const t = ctx.currentTime, n = clamp(Math.round(num(o.n, 1)), 1, 3);
      hit(B.kick, t, { gain: 0.26 + 0.08 * n, rate: 1.05 - 0.07 * n });
      hit(bf('metal'), t, { gain: 0.08 + 0.05 * n, rate: 1.35 - 0.15 * n, cut: 0.18 + 0.1 * n, ct: 0.05, rev: 0.1 + 0.05 * n });
      hit(B.rim, t, { gain: 0.08, rate: 0.6 });
      sub(t, 46 + n * 4, 0.15 + 0.06 * n, { cut: 0.25 });
      cb(t, 61 + n * 5, 0.03 + 0.015 * n, { cut: 0.15 });
    },
    rarityUp(o) {
      const t = ctx.currentTime, tier = clamp(Math.round(num(o.tier, 0)), 0, 4), b = 78 + tier * 3;
      cb(t, b, 0.08, { cut: 0.25, rev: 0.15 }); cb(t, b + 7, 0.065, { cut: 0.25, rev: 0.15 });
      if (tier >= 2) cb(t, b + 12, 0.05 + 0.01 * tier, { cut: 0.3, rev: 0.2 });
      if (tier >= 1) hit(B.hatO, t, { gain: 0.025 + 0.012 * tier, cut: 0.35 });
      if (tier >= 3) sub(t, 92.5, 0.2, { cut: 0.3 });
      hit(B.clap, t, { gain: 0.04 + 0.015 * tier, rev: 0.15 });
    },
    caseBurst() {
      const t = ctx.currentTime, rd = 0.26, t2 = t + rd; duck(1.0);
      hit(B.rev, t, { off: B.rev.duration - rd, gain: 0.1, atk: 0.01 });
      sub(t2, 41, 0.42); hit(B.kick, t2, { gain: 0.38, rate: 0.85 });
      nz(t2, { type: 'lowpass', f0: 7000, f1: 250, ft: 0.6, q: 0.6, gain: 0.3, a: 0.003, d: 0.16 });
      hit(B.crash, t2, { gain: 0.16, rev: 0.25 }); hit(B.clap, t2, { gain: 0.1, rev: 0.3 });
    },
    reveal(o) {
      const t = ctx.currentTime, rar = clamp(Math.round(num(o.rarity, 0)), 0, 4), up = [0, 2, 3, 5, 7][rar];
      if (rar <= 1) {
        cb(t, 78 + up, 0.08, { cut: 0.4, rev: 0.15 }); cb(t, 85 + up, 0.07, { cut: 0.4, rev: 0.15 });
        if (rar) { cb(t + 0.06, 90 + up, 0.06, { cut: 0.45, rev: 0.2 }); hit(B.hatO, t, { gain: 0.04 }); }
        sub(t, 92.5, 0.2, { cut: 0.35 }); hit(B.clap, t, { gain: 0.07, rev: 0.15 });
        return;
      }
      if (rar === 2) {
        duck(1.2);
        [73, 78, 85, 90].forEach((m, i) => cb(t + i * 0.05, m, 0.065, { cut: 0.3, rev: 0.15 }));
        const t2 = t + 0.2;
        [85, 90, 94].forEach(m => cb(t2, m, 0.06, { cut: 0.7, ct: 0.08, rev: 0.22 }));
        sub(t2, 92.5, 0.28, { cut: 0.5 }); hit(B.clap, t2, { gain: 0.09, rev: 0.2 }); hit(B.crash, t2, { gain: 0.1, rev: 0.2 });
        swell(t2, [54, 61, 66, 70], 1.4, 0.035);
        return;
      }
      // legendary (3) / mythic (4): long epic stinger
      const ep = rar === 4; duck(ep ? 3.6 : 2.6);
      const arp = ep ? [66, 70, 73, 78, 82, 85, 90, 94, 97] : [66, 70, 73, 78, 82, 85, 90], sp = 0.055, th = t + arp.length * sp;
      arp.forEach((m, i) => cb(t + i * sp, m, 0.05 + 0.004 * i, { cut: 0.3, rev: 0.15 }));
      hit(B.rev, t, { off: Math.max(0, B.rev.duration - arp.length * sp), gain: ep ? 0.11 : 0.08, atk: 0.02 });
      sub(th, ep ? 36 : 46, 0.4); hit(B.kick, th, { gain: 0.36 }); hit(B.clap, th, { gain: 0.12, rev: 0.3 }); hit(B.crash, th, { gain: 0.16, rev: 0.3 });
      (ep ? [82, 85, 90, 94, 97, 102] : [82, 85, 90, 94]).forEach(m => cb(th, m, 0.06, { cut: 0.9, ct: 0.12, rev: 0.3 }));
      swell(th, ep ? [54, 58, 61, 66, 70] : [54, 61, 66, 70], ep ? 3.2 : 2.4, 0.035);
      const ns = ep ? 16 : 10;
      for (let i = 0; i < ns; i++) hit(B.hatC, th + 0.1 + i * 0.06, { gain: 0.04 * (1 - i / ns) + 0.005, pan: (i & 1 ? 0.4 : -0.4) });
      if (ep) { const t3 = th + 1.2; [90, 94, 97].forEach(m => cb(t3, m, 0.05, { cut: 0.8, ct: 0.15, rev: 0.35 })); sub(t3, 46, 0.2, { cut: 0.5 }); }
    },
    land() {
      const t = ctx.currentTime;
      hit(B.kick, t, { gain: 0.34, rate: 0.7 }); sub(t, 50, 0.26, { cut: 0.3 }); hit(bf('clunk'), t + 0.01, { gain: 0.16, rate: 0.8 });
      hit(B.kick, t + 0.14, { gain: 0.1, rate: 0.9 }); hit(bf('clunk'), t + 0.15, { gain: 0.06, rate: 1.1 }); hit(B.kick, t + 0.26, { gain: 0.04, rate: 0.95 });
      nz(t + 0.05, { type: 'bandpass', f0: 700, f1: 520, ft: 0.25, q: 5, gain: 0.02, a: 0.03, d: 0.08 });
    },
    xpTick(o) { const t = ctx.currentTime, p = clamp(num(o.p, num(o.v, 0)), 0, 1); cb(t, 85 + Math.round(p * 12), 0.045, { cut: 0.035, ct: 0.012 }); }
  };
  const BIG = { crash: 1, caseTap: 1, caseBurst: 1, reveal: 1, land: 1, go: 1, levelup: 1 };
  const RL = { hover: 0.045, slider: 0.035, xpTick: 0.028, scrape: 0.07, click: 0.03, tab: 0.03, nearmiss: 0.05, toggle: 0.03 };
  const lastSfx = {};

  /* ------------------------------------------------------------- 8. public API */
  function init() {
    if (ctx) { if (ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {}); return; }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { ctx = null; return; } }
    SR = ctx.sampleRate;
    try {   // iOS unlock: play a silent buffer inside the gesture
      const b = ctx.createBuffer(1, 1, SR), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) { /* */ }
    if (ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {});
    renderCore();
    buildCore();
    DEST = N.sfx;
    E.gain = G(0); E.chop = G(1, N.eng); E.gain.connect(E.chop);
    if (E.cfg) buildEngine();          // music starts once the core instruments are rendered (a few frames)
    setInterval(watchdog, 500);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (!ctx) return;
        try { const p = document.hidden ? ctx.suspend() : ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ }
      });
    }
  }
  const api = {
    init,
    setVolumes(o) {
      o = o || {};
      for (const k of ['master', 'music', 'sfx']) if (typeof o[k] === 'number' && isFinite(o[k])) V[k] = clamp(o[k], 0, 1);
      applyVol();
    },
    mute(b) { muted = !!b; applyVol(); },
    music(track) {
      track = TR[track] ? track : 'none';
      wantTrack = track;
      if (!ctx || !coreReady) return;
      startMusic(track);
    },
    musicIntensity(x) { Itarget = clamp(num(x, 0), 0, 1); },
    setEngine(c) {
      c = c || {};
      const kind = ['inline', 'v', 'boxer', 'rotary'].indexOf(c.kind) >= 0 ? c.kind : 'inline';
      const cyl = clamp(Math.round(num(c.cyl, 4)), 2, 8);
      const redline = clamp(Math.round(num(c.redline, kind === 'rotary' ? 9000 : 7500)), 3000, 12000);
      E.cfg = { kind, cyl, redline, turbo: !!c.turbo };
      if (ctx) buildEngine();
    },
    engineUpdate(rpm, throttle, vol) { engineUpdate(rpm, throttle, vol); },
    turbo(spool, boost) { turbo(spool, boost); },
    blowoff() { blowoff(); },
    tires(slip, kmh) { tires(slip, kmh); },
    wind(kmh) { wind(kmh); },
    shift(up) { shift(up); },
    sfx(name, opt) {
      if (!ctx || !Object.prototype.hasOwnProperty.call(SFX, name)) return;
      const t = ctx.currentTime;
      if (RL[name] && lastSfx[name] != null && t - lastSfx[name] < RL[name]) return;
      lastSfx[name] = t;
      DEST = BIG[name] ? N.sfxBig : N.sfx;
      try { SFX[name](opt || {}); } catch (e) { /* never break the game for a sound */ }
      DEST = N.sfx;
    },
    isReady() { return !!ctx && ctx.state === 'running'; },
    _ctx() { return ctx; }, _bus() { return N; },   // utilisés par sound.js (échantillons enregistrés)
    // Debug helper: AU._demo('crash'), AU._demo('race'), AU._demo('engine'), AU._demo() lists names.
    _demo(name, opt) {
      api.init(); if (!ctx) return;
      if (name == null) return Object.keys(SFX).concat(Object.keys(TR), ['none', 'engine', 'tires', 'blowoff']);
      if (SFX[name]) return api.sfx(name, Object.assign({ tier: 2, n: 10, level: 3, rarity: 4, amount: 0.8, pan: 0.6, on: true, v: 0.5, p: 0.5 }, opt || {}));
      if (TR[name] || name === 'none') return api.music(name);
      if (name === 'blowoff') { E.boost = 2; return blowoff(); }
      if (name === 'engine' || name === 'tires') {
        if (!E.cfg) api.setEngine(Object.assign({ cyl: 4, kind: 'inline', redline: 7500, turbo: true }, opt || {}));
        else if (opt) api.setEngine(opt);
        if (!E.set) buildEngine();
        const red = E.cfg.redline, t0 = Date.now();
        let blown = false;
        const id = setInterval(() => {
          const s = (Date.now() - t0) / 1000; let rpm, th;
          if (s < 1) { rpm = 900; th = 0; }
          else if (s < 3) { rpm = 900 + (red - 900) * (s - 1) / 2; th = 1; }
          else if (s < 3.8) { rpm = red; th = 1; }
          else { rpm = Math.max(900, red - (s - 3.8) * 2500); th = 0; }
          if (s >= 3.8 && !blown) { blown = true; blowoff(); }
          engineUpdate(rpm, th, 1); turbo(th ? Math.min(1, (s - 1) / 1.5) : 0, th ? 1.6 : 0);
          if (name === 'tires') { tires(s > 1 && s < 4.5 ? 0.8 : 0, 60); wind(80); }
          if (s > 7) { clearInterval(id); engineUpdate(900, 0, 0); tires(0, 0); wind(0); turbo(0, 0); }
        }, 16);
      }
    }
  };
  return api;
})();
