/* One clock for picture and sound. The score is written at a fixed tempo, so every visual cue is expressed in beats
   and converted to frames here; audio/compose.mjs reads the same cue list (exported as JSON by scripts/cues.mjs). */

export const FPS = 30;
export const BPM = 120;
export const FRAMES_PER_BEAT = (FPS * 60) / BPM; // 15

export const beat = (b: number) => Math.round(b * FRAMES_PER_BEAT);
export const sec = (s: number) => Math.round(s * FPS);

/** Proof of concept: 15 s = 30 beats = 7.5 bars of 4/4. */
export const POC = {
  durationInFrames: sec(15),
  /* Cue points in beats (120 BPM: one beat = 0.5 s). The score in audio/compose.mjs is written on the same grid. */
  logoIn: 0,
  beamRise: 1, // the teal beam starts its rise (riser starts)
  logoHit: 5, // logo resolves (impact)
  typeIn: 7, // "Complex projects."
  typeTwo: 9, // "One platform."
  dive: 10.5, // camera passes through the X
  drop: 12, // workspace revealed, full groove (bars: 12 Dm, 16 Bb, 20 F, 24 C)
  update: 16.5, // a progress proposal is approved: schedule and indicators move
  toMobile: 20, // desktop gives way to the phone
  fieldType: 21, // "From the field to the boardroom."
  submit: 23, // field engineer submits the daily report
  flowBack: 23.5, // data travels back to the workspace
  endHit: 26, // final lockup
  end: 30,
} as const;

/** Full film. Cues below are on the 48 s choreography grid ("old" beats); WARP stretches sections to the 60 s cut. 96 → 120 beats. Chords cycle every 16 beats from the drop (Dm, Bb, F, C). Sections land on bars. */
export const FILM = {
  durationInFrames: sec(68),
  // intro (same as the approved proof of concept)
  beamRise: 1, logoHit: 5, typeIn: 7, typeTwo: 9, dive: 10.5,
  // engineering
  eng: 12, engType: 13, compare: 16, markup: 18, transmittal: 20, stamp: 21.5, mdrApproved: 22, toProc: 25.5,
  // procurement
  proc: 28, procType: 28.5, fields: 29, dropdown: 30.4, select: 30.9, submitPr: 31.5, route: 32, poApproved: 34.5, receipt: 35.5, toPc: 38,
  // project controls (the approved PoC choreography, shifted by +28 beats)
  pc: 40, pcShift: 28, pcType: 40.6,
  // field
  toMobile: 48, fieldType: 49, submit: 51, flowBack: 51.5,
  // finance
  toFin: 52.6, equip: 53.6, finType: 54.2, hireRun: 55.6, post: 57.6, voucher: 58, checked: 59, posted: 60, cert: 61, pnl: 62, toGraph: 66,
  // integrated platform
  graph: 68, graphType: 69, events: 69.5, rise: 82, endHit: 84, end: 96,
} as const;

/* 68 s cut (owner 1405/09/22: 60 s, then "a little slower so the features can be seen"): every section gets more room by a continuous time stretch, so motion stays fluid.
   Knots map film beats (new) → choreography beats (old). Section starts land on bars where the music needs them. */
export const WARP: [number, number][] = [
  [0, 0], [12, 12], [33, 24.6], [35, 26.4], [54.4, 38.7], [56, 40], [76, 52.6], [98, 66], [100, 68], [122, 82], [124, 84], [136, 96],
];
function interp(x: number, from: 0 | 1, to: 0 | 1) {
  const k = WARP;
  if (x <= k[0][from]) return k[0][to];
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][from]) {
      const a = k[i - 1], c = k[i];
      return a[to] + ((x - a[from]) / (c[from] - a[from])) * (c[to] - a[to]);
    }
  }
  return k[k.length - 1][to];
}
/** Film beat → choreography beat. */
export const toOld = (newBeat: number) => interp(newBeat, 0, 1);
/** Choreography beat → film beat. */
export const toNew = (oldBeat: number) => interp(oldBeat, 1, 0);
