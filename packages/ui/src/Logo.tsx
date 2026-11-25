/* Pax logo: a wordmark only. Letters drawn as vector paths on a 100-unit grid (not typed in a font: unique and
   licence-free). Two styles, owner's references of 1405/09/05:
     outline (default) - P and A as outlined letters (both contours traced, a double-line look); the X is one outlined
                         beam crossed by a solid accent beam
     solid             - all letters filled with a vertical teal-to-blue gradient
   PaxMonogram is the "P" alone on a rounded tile: favicon, app icon, avatar. */
import { useId } from 'react';

export type LogoConcept = 'outline' | 'solid';

export const LOGO_COLORS = {
  /** ink = outline colour, accent = the solid X beam */
  outline: { dark: { ink: '#ffffff', accent: '#5a8dfa' }, light: { ink: '#16132b', accent: '#2563eb' } },
  /** gradient stops top -> bottom */
  solid: { dark: ['#3aa89e', '#4d6fcc'], light: ['#23847d', '#2f4c9c'] },
} as const;

/* Glyph outlines (100 units tall, letter body 16 units: slim, as in the owner's reference).
   P and A carry their counters as sub-paths. */
const P = 'M0 100V24Q0 0 24 0H56Q82 0 82 26V38Q82 64 56 64H16V100ZM16 48H54Q66 48 66 36V28Q66 16 54 16H28Q16 16 16 28Z';
const A = 'M92 100L123 0H141L172 100H155L148 77H116L109 100ZM121 61H143L132 25Z';
const X_BACK = 'M184 0H203L264 100H245Z';
const X_FRONT = 'M245 0H264L203 100H184Z';

interface WordmarkProps {
  /** Height in pixels; width follows. */
  height?: number;
  variant?: LogoConcept;
  /** Background the logo sits on. */
  on?: 'light' | 'dark';
  /** Single-colour override (prints, photos): every part in this colour. */
  mono?: string;
  title?: string;
}

export function PaxWordmark({ height = 28, variant = 'outline', on = 'light', mono, title = 'Pax' }: WordmarkProps) {
  const id = useId().replace(/:/g, '');
  const w = height * (278 / 110);
  if (variant === 'solid') {
    const [from, to] = LOGO_COLORS.solid[on];
    const paint = mono || `url(#g${id})`;
    return (
      <svg height={height} width={w} viewBox="-7 -5 278 110" role="img" aria-label={title} style={{ display: 'block', flexShrink: 0 }}>
        <title>{title}</title>
        {!mono && <defs><linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient></defs>}
        <path d={`${P}${A}`} fill={paint} fillRule="evenodd" />
        {/* X with nonzero fill: with evenodd the crossing of the two beams would be cut out */}
        <path d={`${X_BACK}${X_FRONT}`} fill={paint} fillRule="nonzero" />
      </svg>
    );
  }
  const { ink, accent } = LOGO_COLORS.outline[on];
  return (
    <svg height={height} width={w} viewBox="-7 -5 278 110" role="img" aria-label={title} style={{ display: 'block', flexShrink: 0 }}>
      <title>{title}</title>
      <g fill="none" stroke={mono || ink} strokeWidth="6" strokeLinejoin="round">
        <path d={P} /><path d={A} /><path d={X_BACK} />
      </g>
      <path d={X_FRONT} fill={mono || accent} />
    </svg>
  );
}

export function PaxMonogram({ size = 32, tile = '#2b0c4e' }: { size?: number; tile?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Pax" style={{ display: 'block', flexShrink: 0 }}>
      <title>Pax</title>
      <rect width="48" height="48" rx="11" fill={tile} />
      <g transform="translate(13.4 10) scale(0.28)">
        <path d={P} fill="none" stroke="#ffffff" strokeWidth={size < 24 ? 8 : 5.5} strokeLinejoin="round" />
        <path d="M60 70L84 100H70L52 78Z" fill={LOGO_COLORS.outline.dark.accent} />
      </g>
    </svg>
  );
}

/** Logo as used in app headers: picks the colour pair from the colour scheme. */
export function Logo({ height = 26, scheme = 'light', name = 'Pax', variant = 'outline' }: { height?: number; scheme?: 'light' | 'dark'; name?: string; variant?: LogoConcept }) {
  return <PaxWordmark height={height} on={scheme} title={name} variant={variant} />;
}
