/* Score and sound design for the full film (68 s), on the picture's cue sheet (FILM in src/engine/timeline.ts).
   Same instruments and character as the approved proof of concept (audio/kit.mjs). Original, synthesised here.
   Output: public/audio/film-mix.wav, film-music.wav, film-sfx.wav. Run: node audio/compose-film.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bus, SR, adsr, duck, fade, master, mul, noise, NOTE, reverb, svf, wav } from './dsp.mjs';
import { makeKit } from './kit.mjs';
import { FILM as F, BPM, toNew } from '../src/engine/timeline.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const B = 60 / BPM;
const t = (beats) => beats * B; // film beats (music grid)
const T = (oldBeat) => toNew(oldBeat) * B; // picture cues are written on the choreography grid
const LEN = F.durationInFrames / 30;

const music = new Bus(LEN);
const sfx = new Bus(LEN);
const verbSend = new Bus(LEN);
const sfxVerb = new Bus(LEN);
const K = makeKit({ music, sfx, verbSend, sfxVerb, B });

const Dm9 = ['D3', 'A3', 'C4', 'E4', 'F4'].map(NOTE);
const Bbmaj7 = ['Bb2', 'F3', 'A3', 'D4', 'F4'].map(NOTE);
const Fadd9 = ['F2', 'C3', 'G3', 'A3', 'C4'].map(NOTE);
const Csus = ['C3', 'G3', 'D4', 'E4', 'G4'].map(NOTE);
const DmEnd = ['D2', 'A2', 'D3', 'F3', 'A3', 'E4', 'A4'].map(NOTE);
const CYCLE = [
  { pad: Dm9, root: 'D1', arp: ['D4', 'F4', 'A4', 'C5', 'E5', 'A4', 'F4', 'C5'] },
  { pad: Bbmaj7, root: 'Bb0', arp: ['Bb3', 'D4', 'F4', 'A4', 'C5', 'F4', 'D4', 'A4'] },
  { pad: Fadd9, root: 'F1', arp: ['F3', 'A3', 'C4', 'G4', 'A4', 'C4', 'A3', 'G4'] },
  { pad: Csus, root: 'C1', arp: ['C4', 'E4', 'G4', 'D5', 'E5', 'G4', 'E4', 'D5'] },
];
const chordAt = (bar) => (bar >= 120 ? CYCLE[3] : CYCLE[((bar - 12) / 4) % 4]);

/* ---------------- 0–12: intro (as approved) ---------------- */
K.pad(Dm9, t(0), t(12), { cutoff: 380, level: 0.11, attack: 2.5, open: 3.2 });
K.sub(NOTE('D1'), t(0.5), t(4.5), 0.18);
K.sub(NOTE('D1'), t(5), t(7), 0.22);
{
  const s = mul(svf(noise(t(12), 91), 'bp', (x) => 6000 + 2500 * Math.sin(x * 0.9), 4), adsr(Math.round(t(12) * SR), { a: 3, d: 1, s: 1, r: 1, gate: t(11) }));
  music.add(s, 0, 0.035, -0.3);
  verbSend.add(s, 0, 0.05, 0.3);
}
for (let x = 7, k = 0; x < 12; x += 0.25, k++) K.arpNote(NOTE(CYCLE[0].arp[k % 8]), t(x), 0.022 + 0.02 * ((x - 7) / 5), 400 + 1800 * ((x - 7) / 5));

/* ---------------- 12–84: the body, bar by bar ---------------- */
const kicks = [];
const section = (bar) => {
  if (bar < 32) return { drums: 0.75, clap: bar >= 20, arpBright: 2400, arpLvl: 0.036, padCut: 1800 }; // engineering
  if (bar < 56) return { drums: 1, clap: true, arpBright: 3400, arpLvl: 0.04, padCut: 2200 }; // procurement
  if (bar < 68) return { drums: 1.1, clap: true, arpBright: 4200, arpLvl: 0.044, padCut: 2600, lead: true }; // project controls
  if (bar < 76) return { drums: 0.35, clap: false, arpBright: 900, arpLvl: 0.034, padCut: 900, breakdown: true }; // field
  if (bar < 96) return { drums: 1, clap: true, arpBright: 3600, arpLvl: 0.04, padCut: 2300 }; // finance
  if (bar < 100) return { drums: 0.25, clap: false, arpBright: 1200, arpLvl: 0.03, padCut: 1000, breakdown: true }; // lift
  if (bar < 120) return { drums: 1.15, clap: true, arpBright: 4600, arpLvl: 0.046, padCut: 3000, lead: true, wide: true }; // platform
  return { drums: 0.9, clap: true, arpBright: 3800, arpLvl: 0.04, padCut: 2600 }; // build
};
for (let bar = 12; bar < 124; bar += 4) {
  const s = section(bar);
  const ch = chordAt(bar);
  K.pad(ch.pad.map((m) => m + 12), t(bar), t(4), { cutoff: s.padCut, level: s.wide ? 0.09 : 0.075, attack: 0.08, release: 0.6 });
  if (s.wide) K.pad(ch.pad.map((m) => m + 24), t(bar), t(4), { cutoff: 3600, level: 0.035, attack: 0.3, release: 0.8 });
  K.sub(NOTE(ch.root) + 12, t(bar), t(4) - 0.02, 0.3);
  for (let x = 0; x < 4; x += 0.5) if (!(s.breakdown && x < 2)) K.bassPluck(NOTE(ch.root) + 24, t(bar + x + 0.25), 0.06 * Math.min(1, s.drums + 0.2));
  // arpeggio
  for (let x = 0, k = 0; x < 4; x += 0.25, k++) {
    const up = s.lead && k % 8 === 4 ? 12 : 0;
    K.arpNote(NOTE(ch.arp[k % 8]) + up, t(bar + x), s.arpLvl, s.arpBright);
  }
  // drums
  for (const p of [0, 1.75, 2.5]) {
    if (s.breakdown && p < 2) continue;
    K.kick(t(bar + p), (p === 1.75 ? 0.55 : 0.9) * Math.min(1, s.drums));
    kicks.push(t(bar + p));
  }
  if (s.clap) for (const p of [1, 3]) K.clap(t(bar + p), 0.3 * Math.min(1.1, s.drums));
  for (let x = 0; x < 4; x += 0.25) {
    const acc = (x * 4) % 2 === 1 ? 1 : 0.55;
    K.hat(t(bar + x), (s.breakdown && x < 2 ? 0.022 : 0.045) * acc * Math.min(1.1, s.drums), x === 3.5);
  }
  // lead motif (bells) on the two big sections
  if (s.lead) {
    const motif = [[0, 'A5'], [0.75, 'C6'], [1.5, 'D6'], [2.5, 'E6'], [3, 'D6']];
    for (const [o, n] of motif) {
      const bl = K.bell(NOTE(n) + (bar % 8 === 4 ? -2 : 0), t(bar + o), 0.032, 1.1, 0.25);
      music.add(bl.sig, bl.at, bl.level, bl.pan);
      verbSend.add(bl.sig, bl.at, bl.level * 1.2, -0.2);
    }
  }
}
// build into the end
for (let x = 122; x < 124; x += 0.125) K.clap(t(x), 0.06 + 0.16 * ((x - 122) / 2));
// end chord
K.pad(DmEnd, T(F.endHit), t(5), { cutoff: 2600, level: 0.12, attack: 0.01, release: 2.2 });
K.sub(NOTE('D1'), T(F.endHit), t(5.4), 0.34);
K.kick(T(F.endHit), 1);
kicks.push(T(F.endHit));

/* ---------------- sound design on picture cues ---------------- */
// intro
K.riser(T(F.beamRise), t(F.logoHit - F.beamRise), 0.26);
K.reverseSwell(T(F.logoHit), 1.6, 0.9);
K.boom(T(F.logoHit), 0.85);
K.shimmerHit(T(F.logoHit), ['D5', 'A5', 'E6', 'F6'].map(NOTE), 0.06);
[7, 7.5].forEach((x, i) => K.uiClick(T(x), 0.07, 3200 + i * 300));
K.pop(T(F.typeTwo), 0.09);
K.boom(T(F.typeTwo), 0.25, false);
K.whoosh(T(F.dive), t(1.5), 0.42, -0.9, 0.9);
K.riser(t(10), t(2), 0.16);
K.boom(T(F.eng), 0.7);
K.shimmerHit(T(F.eng), ['A5', 'D6', 'E6'].map(NOTE), 0.035);
// engineering
K.whoosh(T(F.compare - 0.6), t(0.8), 0.18, 0.4, -0.4); // rack focus
K.dataBlips(T(F.compare), 6, B / 6, 0.035); // overlay on
K.pop(T(F.markup), 0.08, 0.3);
K.pop(T(F.transmittal - 0.6), 0.07, -0.4);
K.thud(T(F.stamp), 0.34); // the client's stamp lands
K.confirmChime(T(F.stamp + 0.1), 0.075);
K.uiClick(T(F.mdrApproved), 0.08, 2600, -0.3);
K.whoosh(T(24.5), t(2.2), 0.46, -0.9, 0.9); // whip to procurement
// procurement
for (let x = F.fields; x < F.fields + 0.9; x += 0.125) K.uiClick(T(x), 0.035, 3400, 0.1); // typing
K.uiClick(T(F.fields + 1), 0.06, 3000);
K.uiClick(T(F.fields + 1.25), 0.06, 3000);
K.uiClick(T(F.dropdown), 0.08, 2400);
K.pop(T(F.select), 0.07);
K.uiClick(T(F.submitPr), 0.14, 2000);
[0, 1, 2, 3].forEach((i) => K.pop(T(F.route + i * 0.6 + 0.25), 0.075, -0.6 + i * 0.4)); // route stages
K.confirmChime(T(F.poApproved), 0.08);
K.dataBlips(T(F.receipt), 8, B / 5, 0.035);
K.riser(t(54), t(2), 0.22);
K.reverseSwell(T(F.pc), 1.2, 0.6);
K.boom(T(F.pc), 0.8);
K.shimmerHit(T(F.pc), ['A5', 'D6', 'E6'].map(NOTE), 0.04);
// project controls + field (PoC cues + 28 beats)
const S = F.pcShift;
[13.25, 13.75, 14.25, 14.75].forEach((x, i) => K.pop(T(x + S), 0.07, i % 2 ? 0.4 : -0.4));
K.uiClick(T(16 + S), 0.13, 2400);
K.dataBlips(T(16.5 + S), 10, B / 5, 0.045);
K.confirmChime(T(17.25 + S), 0.075);
K.whoosh(T(F.toMobile - 0.25), t(1.25), 0.36, 0.8, -0.6);
K.thud(T(F.toMobile + 0.9), 0.32);
[21.5, 22, 22.25, 22.5].forEach((x) => K.uiClick(T(x + S), 0.09, 3000, 0.2));
K.uiClick(T(F.submit), 0.15, 2000, 0.2);
K.whoosh(T(F.flowBack), t(1), 0.3, 0.6, -0.6);
K.dataBlips(T(F.flowBack + 0.6), 6, B / 6, 0.035);
// finance
K.whoosh(T(F.toFin), t(1.1), 0.3, 0.2, -0.8);
K.confirmChime(T(F.equip), 0.065);
K.dataBlips(T(F.hireRun), 12, B / 8, 0.035); // rows populate
K.uiClick(T(F.post), 0.14, 2200);
K.whoosh(T(F.post + 0.1), t(0.7), 0.2, -0.2, 0.4);
K.pop(T(F.checked), 0.08, 0.2);
K.confirmChime(T(F.posted), 0.085);
K.pop(T(61.2), 0.07, -0.3);
K.dataBlips(T(63), 8, B / 6, 0.035);
// lift to the platform
K.riser(t(96.5), t(3.5), 0.24);
K.reverseSwell(T(F.graph), 1.6, 0.7);
K.boom(T(F.graph), 0.85);
K.shimmerHit(T(F.graph), ['D5', 'A5', 'D6', 'E6'].map(NOTE), 0.05);
// the core lights each module (a soft tick), then each real event (a rising bell)
for (let i = 0; i < 12; i++) K.uiClick(T(68.7 + i * 0.22 + 0.7), 0.05, 2600 + i * 120, ((i % 6) - 2.5) * 0.25);
const evNotes = ['D5', 'E5', 'F5', 'A5', 'C6', 'D6', 'E6', 'F6', 'A6', 'C7'].map(NOTE);
[71.8, 72.4, 73, 73.6, 74.2, 74.8, 75.4, 76, 76.6, 77.2].forEach((x, i) => {
  const bl = K.bell(evNotes[i], T(x + 0.8), 0.045, 0.9, ((i % 5) - 2) * 0.3);
  sfx.add(bl.sig, bl.at, bl.level, bl.pan);
  sfxVerb.add(bl.sig, bl.at, bl.level * 1.2, 0);
});
// end
K.riser(t(120), t(4), 0.22);
K.reverseSwell(T(F.endHit), 1.3, 0.75);
K.boom(T(F.endHit), 0.95);
K.shimmerHit(T(F.endHit), ['D5', 'A5', 'D6', 'E6', 'A6'].map(NOTE), 0.07);

/* ---------------- mix ---------------- */
duck(music, kicks, { depth: 0.38, release: 0.3 });
const [vl, vr] = reverb(verbSend.L.map((v, i) => (v + verbSend.R[i]) / 2), { room: 0.88, damp: 0.4, tail: 0.1, preDelay: 0.03 });
music.addStereo(vl.slice(0, music.n), vr.slice(0, music.n), 0, 0.9);
const [sl, sr] = reverb(sfxVerb.L.map((v, i) => (v + sfxVerb.R[i]) / 2), { room: 0.9, damp: 0.3, tail: 0.1, preDelay: 0.015 });
sfx.addStereo(sl.slice(0, sfx.n), sr.slice(0, sfx.n), 0, 0.8);
for (const ch of ['L', 'R']) music[ch] = svf(music[ch], 'hp', 28, 0.7);
fade(music, 0.05, 2.5);
fade(sfx, 0.01, 2.0);

const outDir = path.join(here, '..', 'public', 'audio');
fs.mkdirSync(outDir, { recursive: true });
const mix = new Bus(LEN);
mix.mix(music, 1);
mix.mix(sfx, 0.95);
master(mix, { ceiling: 0.89, drive: 1.3 });
const m2 = new Bus(LEN); m2.mix(music); master(m2, { ceiling: 0.89, drive: 1.1 });
const s2 = new Bus(LEN); s2.mix(sfx); master(s2, { ceiling: 0.89, drive: 1.1 });
fs.writeFileSync(path.join(outDir, 'film-mix.wav'), wav(mix));
fs.writeFileSync(path.join(outDir, 'film-music.wav'), wav(m2));
fs.writeFileSync(path.join(outDir, 'film-sfx.wav'), wav(s2));
console.log(`written ${LEN}s`);
