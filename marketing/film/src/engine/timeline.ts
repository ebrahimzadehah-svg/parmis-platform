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
