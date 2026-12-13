/* Instruments and sound design shared by every score (PoC, film, cutdowns). makeKit(buses) returns the players. */
import { SR, adsr, expDecay, gain, midi, mul, noise, NOTE, osc, pingPong, reverb, sat, sum, svf } from './dsp.mjs';

export function makeKit({ music, sfx, verbSend, sfxVerb, B }) {
/* ---------------- instruments ---------------- */
function pad(notes, at, dur, { cutoff = 1600, level = 0.08, attack = 1.2, release = 1.6, open = 1 } = {}) {
  notes.forEach((m, k) => {
    const voices = [-11, -4, 0, 5, 12];
    voices.forEach((cents, v) => {
      const f = midi(m) * Math.pow(2, cents / 1200);
      let s = osc('saw', f, dur + release, { phase: (k * 0.37 + v * 0.21) % 1 });
      s = svf(s, 'lp', (x) => cutoff * (1 + (open - 1) * Math.min(1, x / dur)) * (1 + 0.15 * Math.sin(x * 0.7 + v)), 0.8);
      s = mul(s, adsr(s.length, { a: attack, d: 0.5, s: 0.85, r: release, gate: dur }));
      const pan = ((v / (voices.length - 1)) * 2 - 1) * 0.8;
      music.add(s, at, level / voices.length, pan);
      verbSend.add(s, at, (level / voices.length) * 0.6, pan);
    });
  });
}

function sub(m, at, dur, level = 0.32) {
  const f = midi(m);
  let s = sum(osc('sine', f, dur + 0.15), gain(osc('sine', f * 2, dur + 0.15), 0.18));
  s = sat(s, 1.6);
  s = mul(s, adsr(s.length, { a: 0.01, d: 0.2, s: 0.9, r: 0.12, gate: dur }));
  music.add(s, at, level, 0);
}

function bassPluck(m, at, level = 0.12) {
  let s = sum(osc('saw', midi(m), 0.4), gain(osc('square', midi(m) * 0.5, 0.4), 0.4));
  s = svf(s, 'lp', (x) => 180 + 2400 * Math.exp(-x * 18), 1.2);
  s = mul(s, adsr(s.length, { a: 0.002, d: 0.15, s: 0.3, r: 0.08, gate: 0.18 }));
  music.add(sat(s, 1.4), at, level, 0);
}

function kick(at, level = 0.9) {
  const dur = 0.55;
  let body = osc('sine', (x) => 44 + 120 * Math.exp(-x * 28), dur);
  body = mul(body, expDecay(body.length, 0.2, 0.001));
  let click = svf(noise(0.012, 11), 'hp', 2500);
  click = mul(click, expDecay(click.length, 0.003));
  const s = sat(sum(body, gain(click, 0.35)), 1.8);
  music.add(s, at, level, 0);
}

function clap(at, level = 0.32) {
  const n = noise(0.5, 21);
  const env = new Float32Array(n.length);
  [0, 0.011, 0.022].forEach((o) => {
    const oi = Math.round(o * SR);
    for (let i = 0; i < SR * 0.012; i++) env[oi + i] = Math.max(env[oi + i], Math.exp(-i / (SR * 0.004)));
  });
  for (let i = Math.round(0.03 * SR); i < env.length; i++) env[i] = Math.max(env[i], Math.exp(-(i / SR - 0.03) / 0.09));
  let s = svf(mul(n, env), 'bp', 1300, 1.1);
  s = sum(s, gain(mul(osc('sine', 185, 0.12), expDecay(Math.round(0.12 * SR), 0.03)), 0.35));
  music.add(s, at, level, 0.05);
  verbSend.add(s, at, level * 1.4, 0);
}

function hat(at, level = 0.05, open = false) {
  const len = open ? 0.35 : 0.06;
  const ratios = [2, 3, 4.16, 5.43, 6.79, 8.21];
  let metal = sum(...ratios.map((r) => osc('square', 40 * r * 4.1, len)));
  metal = svf(svf(metal, 'bp', 10000, 1.5), 'hp', 7000);
  const s = mul(sum(gain(metal, 0.5), svf(noise(len, 31 + Math.round(at * 100)), 'hp', 8000)), expDecay(Math.round(len * SR), open ? 0.11 : 0.018));
  music.add(s, at, level, 0.25);
}

function arpNote(m, at, level, bright) {
  let s = sum(osc('saw', midi(m), 0.5), gain(osc('square', midi(m) * 1.002, 0.5), 0.5));
  s = svf(s, 'lp', (x) => 400 + bright * Math.exp(-x * 14), 1.4);
  s = mul(s, adsr(s.length, { a: 0.002, d: 0.12, s: 0.0, r: 0.1, gate: 0.14 }));
  music.add(s, at, level, 0);
  const [dl, dr] = pingPong(s, B * 0.75, 0.38, 5, 3500);
  music.addStereo(dl, dr, at, level * 0.55);
  verbSend.add(s, at, level * 0.5, 0);
}

function bell(m, at, level = 0.1, decay = 1.8, pan = 0) {
  const f = midi(m);
  const n = Math.round((decay * 2) * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    const idx = 3.2 * Math.exp(-x * 3);
    out[i] = Math.sin(2 * Math.PI * f * x + idx * Math.sin(2 * Math.PI * f * 3.5 * x)) * Math.exp(-x / decay * 2.2);
  }
  return { sig: out, at, level, pan };
}

/* ---------------- sound design ---------------- */
function riser(at, dur, level = 0.22, bus = sfx) {
  const n = noise(dur, 41);
  let s = svf(n, 'bp', (x) => 250 * Math.pow(9000 / 250, Math.pow(x / dur, 1.6)), 2.2);
  const tone = sum(...[0, 7, 12].map((iv) => osc('saw', (x) => midi(NOTE('D3') + iv) * Math.pow(2, (x / dur) * 1.0), dur)));
  const toneF = svf(tone, 'lp', (x) => 300 + 5000 * Math.pow(x / dur, 2));
  const env = new Float32Array(Math.round(dur * SR)).map((_, i) => Math.pow(i / (dur * SR), 2.2));
  s = mul(sum(s, gain(toneF, 0.06)), env);
  bus.add(s, at, level, 0);
  sfxVerb.add(s, at, level * 0.6, 0);
}

function reverseSwell(endAt, dur = 1.4, level = 0.5) {
  // a hit's reverb, reversed, ending on the hit
  const hit = sum(mul(noise(0.08, 51), expDecay(Math.round(0.08 * SR), 0.02)), mul(osc('sine', 220, 0.1), expDecay(Math.round(0.1 * SR), 0.03)));
  const [l, r] = reverb(hit, { room: 0.9, damp: 0.25, tail: dur });
  const L = l.slice(0, Math.round(dur * SR)).reverse();
  const R = r.slice(0, Math.round(dur * SR)).reverse();
  sfx.addStereo(L, R, endAt - dur, level);
}

function boom(at, level = 0.8, deep = true) {
  const dur = deep ? 3.2 : 1.6;
  let s = osc('sine', (x) => 30 + 70 * Math.exp(-x * 6), dur);
  s = mul(s, expDecay(s.length, deep ? 0.9 : 0.4, 0.002));
  let crack = svf(noise(0.25, 61), 'bp', 1800, 0.8);
  crack = mul(crack, expDecay(crack.length, 0.05));
  const out = sat(sum(s, gain(crack, 0.5)), 2);
  sfx.add(out, at, level, 0);
  sfxVerb.add(gain(crack, 1), at, level * 0.8, 0);
}

function shimmerHit(at, notes, level = 0.08) {
  notes.forEach((m, i) => {
    const b = bell(m, at, level, 2.6, (i % 2 ? 1 : -1) * 0.4);
    sfx.add(b.sig, at + i * 0.004, b.level, b.pan);
    sfxVerb.add(b.sig, at, b.level * 1.2, b.pan);
  });
}

function whoosh(at, dur, level = 0.3, panFrom = -0.8, panTo = 0.8) {
  const n = noise(dur, 71 + Math.round(at * 10));
  const s = svf(n, 'bp', (x) => {
    const p = x / dur;
    return 300 + 4200 * Math.sin(Math.PI * Math.min(1, p * 1.1));
  }, 1.6);
  const env = new Float32Array(Math.round(dur * SR)).map((_, i) => {
    const p = i / (dur * SR);
    return Math.pow(Math.sin(Math.PI * p), 1.5);
  });
  const w = mul(s, env);
  // pan sweep in 8 slices
  const slices = 8;
  const len = Math.floor(w.length / slices);
  for (let k = 0; k < slices; k++) {
    const pan = panFrom + ((panTo - panFrom) * (k + 0.5)) / slices;
    sfx.add(w.slice(k * len, (k + 1) * len + 200), at + (k * len) / SR, level, pan);
  }
  sfxVerb.add(w, at, level * 0.4, 0);
}

function uiClick(at, level = 0.12, pitch = 2600, pan = 0) {
  const s = sum(
    mul(osc('sine', (x) => pitch * (1 + 0.6 * Math.exp(-x * 400)), 0.03), expDecay(Math.round(0.03 * SR), 0.006)),
    gain(mul(svf(noise(0.01, 81), 'hp', 4000), expDecay(Math.round(0.01 * SR), 0.0015)), 0.4),
  );
  sfx.add(s, at, level, pan);
  sfxVerb.add(s, at, level * 0.15, pan);
}

function pop(at, level = 0.1, pan = 0) {
  const s = mul(osc('sine', (x) => 520 + 900 * Math.exp(-x * 60), 0.12), expDecay(Math.round(0.12 * SR), 0.035));
  sfx.add(s, at, level, pan);
  sfxVerb.add(s, at, level * 0.3, pan);
}

function dataBlips(at, count, step, level = 0.05) {
  const scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
  for (let i = 0; i < count; i++) {
    const m = NOTE('D6') + scale[i % scale.length];
    const s = mul(osc('sine', midi(m), 0.08), expDecay(Math.round(0.08 * SR), 0.02));
    sfx.add(s, at + i * step, level * (0.6 + 0.4 * (i / count)), ((i / count) * 2 - 1) * 0.5);
    sfxVerb.add(s, at + i * step, level * 0.5, 0);
  }
}

function confirmChime(at, level = 0.09) {
  [NOTE('A5'), NOTE('D6'), NOTE('E6')].forEach((m, i) => {
    const b = bell(m, at + i * 0.06, level, 1.2, (i - 1) * 0.3);
    sfx.add(b.sig, b.at, b.level, b.pan);
    sfxVerb.add(b.sig, b.at, b.level, b.pan);
  });
}

function thud(at, level = 0.3) {
  const s = mul(osc('sine', (x) => 50 + 60 * Math.exp(-x * 25), 0.4), expDecay(Math.round(0.4 * SR), 0.09));
  sfx.add(sat(s, 1.5), at, level, 0);
}


  return { pad, sub, bassPluck, kick, clap, hat, arpNote, bell, riser, reverseSwell, boom, shimmerHit, whoosh, uiClick, pop, dataBlips, confirmChime, thud };
}
