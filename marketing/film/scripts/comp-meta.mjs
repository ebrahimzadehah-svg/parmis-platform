/* Lengths and audio of each composition for the renderer (mirrors src/compositions.ts; reads the shared timeline). */
import { FILM, POC } from '../src/engine/timeline.ts';
export const COMPOSITIONS = {
  Film: { frames: FILM.durationInFrames, audio: 'public/audio/film-mix.wav' },
  PoC: { frames: POC.durationInFrames, audio: 'public/audio/poc-mix.wav' },
};
