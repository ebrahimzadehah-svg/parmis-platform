/* Every renderable piece: id → component and length. The renderer and the scrub page read this list. */
import type React from 'react';
import { PoC } from './scenes/PoC';
import { Film } from './scenes/Film';
import { FILM, POC } from './engine/timeline';

export interface Comp { component: React.FC; durationInFrames: number; audio?: string }
export const COMPOSITIONS: Record<string, Comp> = {
  Film: { component: Film, durationInFrames: FILM.durationInFrames, audio: 'public/audio/film-mix.wav' },
  PoC: { component: PoC as React.FC, durationInFrames: POC.durationInFrames, audio: 'public/audio/poc-mix.wav' },
};
