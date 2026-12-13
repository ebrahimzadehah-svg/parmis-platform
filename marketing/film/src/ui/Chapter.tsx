/* Chapter title in screen space (lower left): a small module label, then two kinetic lines. Drifts a few pixels with
   the shot so it sits in the scene rather than on top of it. */
import React from 'react';
import { AbsoluteFill } from '../engine/frame';
import { KineticLine } from './Type';
import { clamp01, easeOutExpo } from '../engine/camera';
import { FONT, T } from './theme';

export const Chapter: React.FC<{ frame: number; start: number; end: number; label: string; a: string; c: string; size?: number; top?: boolean }> = ({ frame, start, end, label, a, c, size = 84, top = false }) => {
  if (frame < start - 2 || frame > end + 30) return null;
  const out = clamp01((frame - end) / 24);
  const drift = ((frame - start) / Math.max(1, end - start)) * -24;
  const l = easeOutExpo(clamp01((frame - start + 4) / 16));
  return (
    <>
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: l * (1 - out), background: `radial-gradient(ellipse 60% 55% at 0% ${top ? '0%' : '100%'}, rgba(3,6,8,.82) 0%, rgba(3,6,8,.45) 45%, rgba(3,6,8,0) 75%)` }} />
    <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', justifyContent: top ? 'flex-start' : 'flex-end', padding: top ? '110px 120px 0' : '0 120px 120px', pointerEvents: 'none', transform: `translateX(${drift}px)` }}>
      <div style={{ fontFamily: FONT, fontSize: 18, fontWeight: 600, letterSpacing: '0.16em', textTransform: 'uppercase', color: T.logoBeam, marginBottom: 18, opacity: l * (1 - out), transform: `translateY(${(1 - l) * 12}px)` }}>{label}</div>
      <KineticLine text={a} frame={frame} start={start} size={size} align="left" out={out} />
      <KineticLine text={c} frame={frame} start={start + 7} size={size} align="left" color={T.logoBeam} out={out} />
    </AbsoluteFill>
    </>
  );
};
