/* The PAX wordmark, geometry unchanged from packages/ui/src/Logo.tsx (owner's trace, ADR-026), dark version
   (white outline, teal beam #2DD4BF). Animation: the outline is drawn by light, the solid beam rises from its foot
   to its tip. At rest the mark is exactly the brand logo: no gradient, glow or shadow is left on it (brand rule). */
import React from 'react';
import { T } from './theme';

const P = 'M43.3 37H340.5A172 186 0 0 1 512 223A172 186 0 0 1 342.5 409H116V610H34V330H330.5A102.5 108.25 0 0 0 433 221.75A102.5 108.25 0 0 0 330.5 113.5H132.2Z';
const A = 'M451.5 610L739.5 34L927 409H824L739.25 239.5L554 610Z';
const X_UPPER = 'M1071.8 305L898.1 34H1003.6L1124.1 222';
const X_LOWER = 'M1145.5 420L1267.3 610H1372.8L1198.5 338';
const X_SOLID = 'M1268.8 32H1373.8L1002.2 610H898.2Z';
export const LOGO_VB = { x: 16, y: 14, w: 1376, h: 608 };
/** Centre line of the solid beam (viewBox units): foot → tip. */
export const BEAM_FOOT = { x: 950.2, y: 610 };
export const BEAM_TIP = { x: 1321.3, y: 32 };

interface Props {
  width: number;
  draw: number; // outline 0..1
  beam: number; // solid beam rise 0..1
  glow: number; // light on the strokes while drawing (0 at rest)
  ink?: string;
}

export const LogoMark: React.FC<Props> = ({ width, draw, beam, glow, ink = T.logoInk }) => {
  const h = (width * LOGO_VB.h) / LOGO_VB.w;
  // pathLength=1 normalises every path, so `draw` is the true fraction drawn
  const stroke = (d: string, delay: number, _L?: number) => {
    const p = Math.min(1, Math.max(0, (draw - delay) / (1 - delay)));
    return <path d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />;
  };
  // beam rises along its own axis: clip with a polygon perpendicular to the axis
  const t = Math.min(1, Math.max(0, beam));
  const fx = BEAM_FOOT.x, fy = BEAM_FOOT.y, tx = BEAM_TIP.x, ty = BEAM_TIP.y;
  const cx = fx + (tx - fx) * t * 1.08 - (tx - fx) * 0.04;
  const cy = fy + (ty - fy) * t * 1.08 - (ty - fy) * 0.04;
  const nx = -(ty - fy), ny = tx - fx; // perpendicular
  const k = 2;
  const clip = `M${fx - nx * k - (tx - fx)} ${fy - ny * k - (ty - fy)} L${fx + nx * k - (tx - fx)} ${fy + ny * k - (ty - fy)} L${cx + nx * k} ${cy + ny * k} L${cx - nx * k} ${cy - ny * k}Z`;
  return (
    <svg width={width} height={h} viewBox={`${LOGO_VB.x} ${LOGO_VB.y} ${LOGO_VB.w} ${LOGO_VB.h}`} style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <clipPath id="beam-rise"><path d={clip} /></clipPath>
        <filter id="lglow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
      </defs>
      {glow > 0.01 && (
        <g opacity={glow} filter="url(#lglow)">
          <g fill="none" stroke={T.logoBeam} strokeWidth={34}>
            {stroke(P, 0)}{stroke(A, 0.12)}{stroke(X_UPPER, 0.3, 600)}{stroke(X_LOWER, 0.36, 600)}
          </g>
          <path d={X_SOLID} fill={T.logoBeam} clipPath="url(#beam-rise)" />
        </g>
      )}
      <g fill="none" stroke={ink} strokeWidth={26} strokeLinejoin="miter" strokeMiterlimit={8}>
        {stroke(P, 0)}{stroke(A, 0.12)}{stroke(X_UPPER, 0.3, 600)}{stroke(X_LOWER, 0.36, 600)}
      </g>
      <path d={X_SOLID} fill={T.logoBeam} clipPath="url(#beam-rise)" />
    </svg>
  );
};

/** World position of a logo viewBox point, for a logo plane of `width` centred at (cx, cy) in world units. */
export function logoPoint(vx: number, vy: number, width: number, cx = 0, cy = 0) {
  const s = width / LOGO_VB.w;
  return { x: cx + (vx - (LOGO_VB.x + LOGO_VB.w / 2)) * s, y: cy - (vy - (LOGO_VB.y + LOGO_VB.h / 2)) * s };
}
