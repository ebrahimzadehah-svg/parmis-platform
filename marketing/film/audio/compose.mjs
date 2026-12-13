/* Temp score and sound design for the proof of concept, written on the picture's grid (src/engine/timeline.ts).
   ORIGINAL, synthesised from scratch here: no samples, no third-party audio, so it is free to use; it is a placeholder
   that shows the timing and the energy curve. The release film gets a licensed or commissioned track (see
   docs/AUDIO_LICENSING.md); the cue sheet stays the same.
   Output: public/audio/poc-music.wav, poc-sfx.wav, poc-mix.wav (48 kHz, 16-bit, stereo). Run: node audio/compose.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Bus, SR, adsr, duck, expDecay, fade, gain, master, midi, mul, noise, NOTE, osc, pingPong, reverb, sat, sum, svf, wav,
} from './dsp.mjs';
import { POC, BPM } from '../src/engine/timeline.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const B = 60 / BPM; // seconds per beat
const t = (beats) => beats * B;
const LEN = POC.durationInFrames / 30;

const music = new Bus(LEN);
const sfx = new Bus(LEN);
const verbSend = new Bus(LEN); // shared hall for music
const sfxVerb = new Bus(LEN);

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

/* ---------------- arrangement ---------------- */
const Dm9 = ['D3', 'A3', 'C4', 'E4', 'F4'].map(NOTE);
const Bbmaj7 = ['Bb2', 'F3', 'A3', 'D4', 'F4'].map(NOTE);
const Fadd9 = ['F2', 'C3', 'G3', 'A3', 'C4'].map(NOTE);
const Csus = ['C3', 'G3', 'D4', 'E4', 'G4'].map(NOTE);
const DmEnd = ['D2', 'A2', 'D3', 'F3', 'A3', 'E4', 'A4'].map(NOTE);

// 0–12: atmosphere
pad(Dm9, t(0), t(12), { cutoff: 380, level: 0.11, attack: 2.5, open: 3.2 });
sub(NOTE('D1'), t(0.5), t(4.5), 0.18);
sub(NOTE('D1'), t(5), t(7), 0.22);
// shimmer texture (high filtered noise, slow)
{
  const s = mul(svf(noise(t(12), 91), 'bp', (x) => 6000 + 2500 * Math.sin(x * 0.9), 4), adsr(Math.round(t(12) * SR), { a: 3, d: 1, s: 1, r: 1, gate: t(11) }));
  music.add(s, 0, 0.035, -0.3);
  verbSend.add(s, 0, 0.05, 0.3);
}
// arp enters after the logo hit, filtered, opening toward the drop
const arpChords = [
  { from: 7, to: 12, notes: ['D4', 'F4', 'A4', 'C5', 'E5', 'A4', 'F4', 'C5'] },
  { from: 12, to: 16, notes: ['D4', 'F4', 'A4', 'C5', 'E5', 'A4', 'F4', 'C5'] },
  { from: 16, to: 20, notes: ['Bb3', 'D4', 'F4', 'A4', 'C5', 'F4', 'D4', 'A4'] },
  { from: 20, to: 24, notes: ['F3', 'A3', 'C4', 'G4', 'A4', 'C4', 'A3', 'G4'] },
  { from: 24, to: 26, notes: ['C4', 'E4', 'G4', 'D5', 'E5', 'G4', 'E4', 'D5'] },
];
for (const c of arpChords) {
  for (let b = c.from, k = 0; b < c.to; b += 0.25, k++) {
    const pre = b < 12;
    const bright = pre ? 400 + 1800 * ((b - 7) / 5) : b >= 20 && b < 22 ? 900 : 3600;
    const lvl = pre ? 0.022 + 0.02 * ((b - 7) / 5) : 0.042;
    arpNote(NOTE(c.notes[k % c.notes.length]) + (b >= 16 && b < 20 && k % 8 === 4 ? 12 : 0), t(b), lvl, bright);
  }
}

// 12–26: groove
const kicks = [];
const chords = [
  { at: 12, len: 4, pad: Dm9, root: 'D1' },
  { at: 16, len: 4, pad: Bbmaj7, root: 'Bb0' },
  { at: 20, len: 4, pad: Fadd9, root: 'F1' },
  { at: 24, len: 2, pad: Csus, root: 'C1' },
];
for (const c of chords) {
  pad(c.pad.map((m) => m + 12), t(c.at), t(c.len), { cutoff: c.at === 20 ? 900 : 2200, level: 0.075, attack: 0.08, release: 0.6 });
  sub(NOTE(c.root) + 12, t(c.at), t(c.len) - 0.02, 0.3);
  for (let b = 0; b < c.len; b += 0.5) if (!(c.at === 20 && b < 2)) bassPluck(NOTE(c.root) + 24 + (b % 2 === 1.5 ? 12 : 0), t(c.at + b + 0.25), 0.06);
}
for (let bar = 12; bar < 26; bar += 4) {
  const breakdown = bar === 20; // desktop → phone: drums thin out for two beats
  const pattern = [0, 1.75, 2.5];
  for (const p of pattern) {
    const b = bar + p;
    if (b >= 26) continue;
    if (breakdown && p < 2) continue;
    kick(t(b), p === 1.75 ? 0.55 : 0.9);
    kicks.push(t(b));
  }
  for (const p of [1, 3]) {
    const b = bar + p;
    if (b >= 26) continue;
    if (breakdown && p === 1) continue;
    clap(t(b), 0.3);
  }
  for (let s = 0; s < 4; s += 0.25) {
    const b = bar + s;
    if (b >= 26) continue;
    const acc = (s * 4) % 2 === 1 ? 1 : 0.55;
    hat(t(b), (breakdown && s < 2 ? 0.025 : 0.045) * acc, s === 3.5);
  }
}
// build into the end: snare roll on beats 24–26
for (let b = 24; b < 26; b += 0.125) clap(t(b), 0.06 + 0.16 * ((b - 24) / 2));

// 26: end chord, rings to the end
pad(DmEnd, t(26), t(3.2), { cutoff: 2600, level: 0.12, attack: 0.01, release: 1.4 });
sub(NOTE('D1'), t(26), t(3.4), 0.34);
kick(t(26), 1);
kicks.push(t(26));

/* ---------------- sound design on picture cues ---------------- */
riser(t(POC.beamRise), t(POC.logoHit - POC.beamRise), 0.26);
reverseSwell(t(POC.logoHit), 1.6, 0.9);
boom(t(POC.logoHit), 0.85);
shimmerHit(t(POC.logoHit), ['D5', 'A5', 'E6', 'F6'].map(NOTE), 0.06);
[7, 7.5].forEach((b, i) => uiClick(t(b), 0.07, 3200 + i * 300));
pop(t(POC.typeTwo), 0.09);
boom(t(POC.typeTwo), 0.25, false);
whoosh(t(POC.dive), t(1.5), 0.42, -0.9, 0.9);
riser(t(10), t(2), 0.16);
boom(t(POC.drop), 0.7);
shimmerHit(t(POC.drop), ['A5', 'D6', 'E6'].map(NOTE), 0.035);
[13.25, 13.75, 14.25, 14.75].forEach((b, i) => pop(t(b), 0.07, i % 2 ? 0.4 : -0.4));
uiClick(t(POC.update - 0.5), 0.13, 2400);
dataBlips(t(POC.update), 10, B / 5, 0.045);
confirmChime(t(POC.update + 0.75), 0.075);
whoosh(t(POC.toMobile - 0.25), t(1.25), 0.36, 0.8, -0.6);
thud(t(POC.toMobile + 0.9), 0.32);
[21.5, 22, 22.25, 22.5].forEach((b) => uiClick(t(b), 0.09, 3000, 0.2));
uiClick(t(POC.submit), 0.15, 2000, 0.2);
whoosh(t(POC.flowBack), t(1), 0.3, 0.6, -0.6);
dataBlips(t(POC.flowBack + 0.6), 6, B / 6, 0.035);
confirmChime(t(POC.flowBack + 1.1), 0.06);
riser(t(24), t(2), 0.2);
reverseSwell(t(POC.endHit), 1.2, 0.7);
boom(t(POC.endHit), 0.95);
shimmerHit(t(POC.endHit), ['D5', 'A5', 'D6', 'E6', 'A6'].map(NOTE), 0.07);

/* ---------------- mix ---------------- */
duck(music, kicks, { depth: 0.38, release: 0.3 });
const [vl, vr] = reverb(verbSend.L.map((v, i) => (v + verbSend.R[i]) / 2), { room: 0.88, damp: 0.4, tail: 0.1, preDelay: 0.03 });
music.addStereo(vl.slice(0, music.n), vr.slice(0, music.n), 0, 0.9);
const [sl, sr] = reverb(sfxVerb.L.map((v, i) => (v + sfxVerb.R[i]) / 2), { room: 0.9, damp: 0.3, tail: 0.1, preDelay: 0.015 });
sfx.addStereo(sl.slice(0, sfx.n), sr.slice(0, sfx.n), 0, 0.8);
// gentle low cut on music < 28 Hz, keep sub clean
for (const ch of ['L', 'R']) music[ch] = svf(music[ch], 'hp', 28, 0.7);

fade(music, 0.05, 1.2);
fade(sfx, 0.01, 1.0);

const outDir = path.join(here, '..', 'public', 'audio');
fs.mkdirSync(outDir, { recursive: true });
const mix = new Bus(LEN);
mix.mix(music, 1);
mix.mix(sfx, 0.95);
master(mix, { ceiling: 0.89, drive: 1.3 });
// stems normalized independently for editing
const m2 = new Bus(LEN); m2.mix(music); master(m2, { ceiling: 0.89, drive: 1.1 });
const s2 = new Bus(LEN); s2.mix(sfx); master(s2, { ceiling: 0.89, drive: 1.1 });
fs.writeFileSync(path.join(outDir, 'poc-mix.wav'), wav(mix));
fs.writeFileSync(path.join(outDir, 'poc-music.wav'), wav(m2));
fs.writeFileSync(path.join(outDir, 'poc-sfx.wav'), wav(s2));
let rms = 0;
for (let i = 0; i < mix.n; i++) rms += mix.L[i] ** 2 + mix.R[i] ** 2;
console.log(`written ${LEN}s, mix RMS ${(10 * Math.log10(rms / (2 * mix.n))).toFixed(1)} dBFS`);
