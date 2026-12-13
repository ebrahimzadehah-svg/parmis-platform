/* Finishing layer: vignette, fine animated grain (keeps gradients from banding in the encode), light flashes on hits,
   and the honesty label shown whenever product screens are on screen. */
import React from 'react';
import { AbsoluteFill } from '../engine/frame';
import { FONT } from './theme';

export const Grade: React.FC<{ frame: number; flash?: number; label?: string; dir?: 'ltr' | 'rtl' }> = ({ frame, flash = 0, label, dir = 'ltr' }) => (
  <AbsoluteFill style={{ pointerEvents: 'none' }}>
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 55%, rgba(0,0,0,.55) 100%)' }} />
    <AbsoluteFill style={{ opacity: 0.07, mixBlendMode: 'overlay' }}>
      <svg width="100%" height="100%">
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={frame % 97} stitchTiles="stitch" /><feColorMatrix type="saturate" values="0" /></filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
    {flash > 0.002 && <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 50%, rgba(220,255,250,1), rgba(45,212,191,.35) 45%, rgba(0,0,0,0) 80%)', opacity: Math.min(1, flash), mixBlendMode: 'screen' }} />}
    {label && (
      <div dir={dir} style={{ position: 'absolute', insetInlineStart: 48, bottom: 40, fontFamily: FONT, fontSize: 15, color: 'rgba(250,250,250,.45)', letterSpacing: '0.02em' }}>{label}</div>
    )}
  </AbsoluteFill>
);
