/* Minimal offline DSP for the temp score and sound design (no dependencies, deterministic).
   Everything renders into Float32Array stereo buffers at 48 kHz. */

export const SR = 48000;

export class Bus {
  constructor(seconds) {
    this.n = Math.ceil(seconds * SR);
    this.L = new Float32Array(this.n);
    this.R = new Float32Array(this.n);
  }
  /** Add a mono signal at time t (s) with gain and pan (-1..1, equal power). */
  add(sig, t, gain = 1, pan = 0) {
    const o = Math.round(t * SR);
    const a = ((pan + 1) * Math.PI) / 4;
    const gl = Math.cos(a) * gain * Math.SQRT2;
    const gr = Math.sin(a) * gain * Math.SQRT2;
    for (let i = 0; i < sig.length; i++) {
      const j = o + i;
      if (j < 0 || j >= this.n) continue;
      this.L[j] += sig[i] * gl;
      this.R[j] += sig[i] * gr;
    }
  }
  addStereo(l, r, t, gain = 1) {
    const o = Math.round(t * SR);
    for (let i = 0; i < l.length; i++) {
      const j = o + i;
      if (j < 0 || j >= this.n) continue;
      this.L[j] += l[i] * gain;
      this.R[j] += r[i] * gain;
    }
  }
  mix(other, gain = 1) {
    for (let i = 0; i < this.n; i++) {
      this.L[i] += other.L[i] * gain;
      this.R[i] += other.R[i] * gain;
    }
  }
}

/* deterministic noise */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return (s / 4294967296) * 2 - 1;
  };
}

/* PolyBLEP oscillators */
function blep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}
/** freq can be a number or a function of time (s). */
export function osc(type, freq, dur, { phase = 0 } = {}) {
  const n = Math.ceil(dur * SR);
  const out = new Float32Array(n);
  let ph = phase;
  const f = typeof freq === 'function' ? freq : () => freq;
  for (let i = 0; i < n; i++) {
    const fr = f(i / SR);
    const dt = fr / SR;
    let v;
    switch (type) {
      case 'sine': v = Math.sin(2 * Math.PI * ph); break;
      case 'tri': v = 1 - 4 * Math.abs(Math.round(ph - 0.25) - (ph - 0.25)); break;
      case 'square': v = (ph < 0.5 ? 1 : -1) + blep(ph, dt) - blep((ph + 0.5) % 1, dt); break;
      default: v = 2 * ph - 1 - blep(ph, dt); // saw
    }
    out[i] = v;
    ph += dt;
    if (ph >= 1) ph -= 1;
  }
  return out;
}

export function noise(dur, seed = 3) {
  const r = rng(seed);
  const n = Math.ceil(dur * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = r();
  return out;
}

/** Envelope: ADSR with gate length (s); curve exponents for natural decays. */
export function adsr(n, { a = 0.005, d = 0.1, s = 0.7, r = 0.2, gate } = {}) {
  const out = new Float32Array(n);
  const g = gate ?? n / SR - r;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let v;
    if (t < a) v = t / a;
    else if (t < a + d) v = 1 - (1 - s) * (1 - Math.exp((-(t - a) / d) * 4)) / (1 - Math.exp(-4));
    else v = s;
    if (t > g) {
      const lv = g < a ? g / a : g < a + d ? 1 - (1 - s) * ((g - a) / d) : s;
      v = lv * Math.exp((-(t - g) / r) * 5);
    }
    out[i] = v;
  }
  return out;
}
export function expDecay(n, tau, attack = 0.001) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i] = (t < attack ? t / attack : 1) * Math.exp(-(t - Math.min(t, attack)) / tau);
  }
  return out;
}
export function mul(a, b) {
  const n = Math.min(a.length, b.length);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = a[i] * b[i];
  return out;
}
export function gain(a, g) {
  for (let i = 0; i < a.length; i++) a[i] *= g;
  return a;
}
export function sum(...sigs) {
  const n = Math.max(...sigs.map((s) => s.length));
  const out = new Float32Array(n);
  for (const s of sigs) for (let i = 0; i < s.length; i++) out[i] += s[i];
  return out;
}

/** State-variable filter (Chamberlin, 2x oversampled). cutoff number or fn(t). type lp|hp|bp. */
export function svf(input, type, cutoff, q = 0.7) {
  const out = new Float32Array(input.length);
  const fc = typeof cutoff === 'function' ? cutoff : () => cutoff;
  let low = 0, band = 0;
  const damp = 1 / q;
  for (let i = 0; i < input.length; i++) {
    const c = Math.min(fc(i / SR), SR * 0.22);
    const f = 2 * Math.sin((Math.PI * c) / (SR * 2));
    let hp = 0;
    for (let k = 0; k < 2; k++) {
      low += f * band;
      hp = input[i] - low - damp * band;
      band += f * hp;
    }
    out[i] = type === 'lp' ? low : type === 'hp' ? hp : band;
  }
  return out;
}

export function sat(input, drive = 1.5) {
  const out = new Float32Array(input.length);
  const k = Math.tanh(drive);
  for (let i = 0; i < input.length; i++) out[i] = Math.tanh(input[i] * drive) / k;
  return out;
}

/** Freeverb-style stereo reverb. Returns [L, R] wet signals (length + tail). */
export function reverb(input, { room = 0.86, damp = 0.35, tail = 3, width = 1, preDelay = 0.02 } = {}) {
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const aps = [556, 441, 341, 225];
  const scale = SR / 44100;
  const n = input.length + Math.ceil(tail * SR);
  const pd = Math.round(preDelay * SR);
  const make = (spread) => {
    const out = new Float32Array(n);
    const cb = combs.map((c) => ({ buf: new Float32Array(Math.round((c + spread) * scale)), i: 0, f: 0 }));
    const ab = aps.map((c) => ({ buf: new Float32Array(Math.round((c + spread) * scale)), i: 0 }));
    for (let s = 0; s < n; s++) {
      const x = (s - pd >= 0 && s - pd < input.length ? input[s - pd] : 0) * 0.015;
      let y = 0;
      for (const c of cb) {
        const o = c.buf[c.i];
        c.f = o * (1 - damp) + c.f * damp;
        c.buf[c.i] = x + c.f * room;
        c.i = (c.i + 1) % c.buf.length;
        y += o;
      }
      for (const a of ab) {
        const b = a.buf[a.i];
        const v = -y + b;
        a.buf[a.i] = y + b * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        y = v;
      }
      out[s] = y;
    }
    return out;
  };
  const L = make(0);
  const R = make(23);
  if (width < 1) for (let i = 0; i < n; i++) { const m = (L[i] + R[i]) / 2; L[i] = m + (L[i] - m) * width; R[i] = m + (R[i] - m) * width; }
  return [L, R];
}

/** Ping-pong delay, returns [L, R]. */
export function pingPong(input, time, fb = 0.4, repeats = 6, lp = 5000) {
  const d = Math.round(time * SR);
  const n = input.length + d * repeats;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  let g = 1;
  let src = svf(input, 'lp', lp);
  for (let k = 1; k <= repeats; k++) {
    g *= fb;
    const tgt = k % 2 ? L : R;
    for (let i = 0; i < src.length; i++) if (i + d * k < n) tgt[i + d * k] += src[i] * g;
    src = svf(src, 'lp', lp * 0.85);
  }
  return [L, R];
}

export const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const NOTE = (name) => {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
  return 12 * (parseInt(m[3], 10) + 1) + base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};

/** Bus compressor with sidechain key (optional), soft knee; returns new buffers. */
export function duck(bus, keyTimes, { depth = 0.6, attack = 0.004, release = 0.28 } = {}) {
  const env = new Float32Array(bus.n);
  for (const t of keyTimes) {
    const o = Math.round(t * SR);
    for (let i = 0; i < SR * 0.7; i++) {
      const j = o + i;
      if (j >= bus.n) break;
      const tt = i / SR;
      const v = tt < attack ? tt / attack : Math.exp(-(tt - attack) / release * 2.5);
      env[j] = Math.max(env[j], v);
    }
  }
  for (let i = 0; i < bus.n; i++) {
    const g = 1 - depth * env[i];
    bus.L[i] *= g;
    bus.R[i] *= g;
  }
}

export function master(bus, { ceiling = 0.89, drive = 1.25 } = {}) {
  // gentle glue: soft clip with drive, then normalize to ceiling
  let peak = 0;
  for (let i = 0; i < bus.n; i++) {
    bus.L[i] = Math.tanh(bus.L[i] * drive) / Math.tanh(drive);
    bus.R[i] = Math.tanh(bus.R[i] * drive) / Math.tanh(drive);
    peak = Math.max(peak, Math.abs(bus.L[i]), Math.abs(bus.R[i]));
  }
  const g = peak > 0 ? ceiling / peak : 1;
  for (let i = 0; i < bus.n; i++) { bus.L[i] *= g; bus.R[i] *= g; }
}

export function fade(bus, inS, outS) {
  const ni = Math.round(inS * SR), no = Math.round(outS * SR);
  for (let i = 0; i < ni; i++) { const g = i / ni; bus.L[i] *= g; bus.R[i] *= g; }
  for (let i = 0; i < no; i++) { const g = i / no; const j = bus.n - 1 - i; bus.L[j] *= g; bus.R[j] *= g; }
}

export function wav(bus) {
  const n = bus.n;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  const r = rng(99);
  for (let i = 0; i < n; i++) {
    const d = (r() + r()) * 0.5 / 32768; // TPDF dither
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((bus.L[i] + d) * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((bus.R[i] + d) * 32767))), 46 + i * 4);
  }
  return buf;
}
