/* Kinetic typography: each word rises out of its own mask, de-blurs and settles its tracking. Works in RTL (Persian):
   the browser lays out the words, the motion is per word. */
import React from 'react';
import { clamp01, easeOutExpo } from '../engine/camera';
import { FONT } from './theme';

interface Props {
  text: string;
  frame: number;
  start: number; // frame the first word starts
  stagger?: number; // frames between words
  dur?: number; // frames per word
  size: number;
  weight?: number;
  color?: string;
  accentLast?: string; // colour of the final punctuation (brand teal)
  dir?: 'ltr' | 'rtl';
  out?: number; // 0..1 exit
  align?: 'center' | 'start' | 'left'; // 'left' = physical left in both directions
  tracking?: number; // em at rest
}

export const KineticLine: React.FC<Props> = ({
  text, frame, start, stagger = 4, dur = 18, size, weight = 600, color = '#F4F6F7', accentLast, dir = 'ltr', out = 0, align = 'center', tracking = -0.035,
}) => {
  const words = text.split(' ');
  return (
    <div dir={dir} style={{
      display: 'flex', flexWrap: 'nowrap', justifyContent: align === 'center' ? 'center' : align === 'left' && dir === 'rtl' ? 'flex-end' : 'flex-start', gap: `0 ${size * 0.26}px`,
      fontFamily: FONT, fontSize: size, fontWeight: weight, lineHeight: 1.08, color, whiteSpace: 'nowrap', fontFeatureSettings: '"cv11", "ss01"',
    }}>
      {words.map((w, i) => {
        const p = easeOutExpo(clamp01((frame - start - i * stagger) / dur));
        const o = clamp01(out * 1.6 - i * 0.12);
        const last = i === words.length - 1;
        const punct = accentLast && last && /[.。]$/.test(w);
        return (
          <span key={i} style={{ display: 'inline-block', overflow: 'hidden', paddingBottom: size * 0.12, marginBottom: -size * 0.12 }}>
            <span style={{
              display: 'inline-block', transform: `translateY(${(1 - p) * 105 + o * -105}%)`, opacity: Math.min(p * 1.5, 1 - o),
              filter: p < 0.98 ? `blur(${(1 - p) * 10}px)` : undefined, letterSpacing: `${tracking + (1 - p) * 0.08}em`,
            }}>
              {punct ? <>{w.slice(0, -1)}<span style={{ color: accentLast }}>{w.slice(-1)}</span></> : w}
            </span>
          </span>
        );
      })}
    </div>
  );
};
