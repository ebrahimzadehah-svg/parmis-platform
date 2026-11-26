/* Pax logo: vector trace of the owner's original logo file (1405/09/05, docs/phase2/assets/pax-logo-reference.png,
   1408 x 800 px). Coordinates are in that file's pixel space, measured from the image (stroke centre lines):
     outline 12 px, colour #0F2533 (dark navy); solid beam #5DAEF4 (sky blue) in the original file.
   Owner revision (1405/09/05, ADR-026): beam in the website's teal (#0D9488 on light, #2DD4BF on dark) instead of sky blue,
   and a stronger outline (26 px instead of 12) for presence at small sizes; geometry unchanged.
   P  - one closed outline with a slanted cut at the top-left; outer bowl ellipse rx 172 ry 186, inner rx 102.5 ry 108.25
   A  - no crossbar: outer apex (739.5,34), inner apex (739.25,239.5), the right leg stops at y 409 with a foot
   X  - the descending beam is an outline broken around the solid blue rising beam
   Checked against the original by pixel overlap in the browser (see VISUAL_IDENTITY).
   Tagline (optional): "Platform for Administration & eXecution" (owner, 1405/09/05). */

export type LogoConcept = 'pax';

/** Logo colours (owner, ADR-026): navy outline and the website's teal beam; separate from the UI accent tokens (ADR-017). */

export const LOGO_COLORS = {
  light: { ink: '#0f2533', accent: '#0d9488' },
  dark: { ink: '#ffffff', accent: '#2dd4bf' },
} as const;

export const LOGO_TAGLINE = 'Platform for Administration & eXecution';

const P = 'M43.3 37H340.5A172 186 0 0 1 512 223A172 186 0 0 1 342.5 409H116V610H34V330H330.5A102.5 108.25 0 0 0 433 221.75A102.5 108.25 0 0 0 330.5 113.5H132.2Z';
const A = 'M451.5 610L739.5 34L927 409H824L739.25 239.5L554 610Z';
const X_UPPER = 'M1071.8 305L898.1 34H1003.6L1124.1 222';
const X_LOWER = 'M1145.5 420L1267.3 610H1372.8L1198.5 338';
export const LOGO_STROKE = 26;
const X_SOLID = 'M1268.8 32H1373.8L1002.2 610H898.2Z';

interface WordmarkProps {
  /** Height in pixels of the letters (the tagline adds about 27%). */
  height?: number;
  /** Background the logo sits on. */
  on?: 'light' | 'dark';
  /** Single-colour version (print, photos). */
  mono?: string;
  tagline?: boolean;
  title?: string;
}

export function PaxWordmark({ height = 28, on = 'light', mono, tagline = false, title = 'Pax' }: WordmarkProps) {
  const { ink, accent } = LOGO_COLORS[on];
  const vbH = tagline ? 772 : 608;
  return (
    <svg height={height * (vbH / 608)} width={height * (1376 / 608)} viewBox={`16 14 1376 ${vbH}`} role="img"
      aria-label={tagline ? `${title}: ${LOGO_TAGLINE}` : title} style={{ display: 'block', flexShrink: 0 }}>
      <title>{title}</title>
      <g fill="none" stroke={mono || ink} strokeWidth={LOGO_STROKE} strokeLinejoin="miter" strokeMiterlimit="8">
        <path d={P} /><path d={A} /><path d={X_UPPER} /><path d={X_LOWER} />
      </g>
      <path d={X_SOLID} fill={mono || accent} />
      {tagline && (
        <text x="34" y="764" textLength="1342" lengthAdjust="spacing" fill={mono || accent}
          style={{ font: '400 54px "Geist Variable", "Inter Variable", system-ui, sans-serif' }}>{LOGO_TAGLINE}</text>
      )}
    </svg>
  );
}

/** The P alone on a rounded tile: favicon, app icon, avatar. */
export function PaxMonogram({ size = 32, tile = '#0f2533' }: { size?: number; tile?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Pax" style={{ display: 'block', flexShrink: 0 }}>
      <title>Pax</title>
      <rect width="48" height="48" rx="11" fill={tile} />
      <g transform="translate(8.6 5.8) scale(0.0565)">
        <path d={P} fill="none" stroke="#ffffff" strokeWidth={size < 24 ? 46 : 30} strokeLinejoin="miter" />
      </g>
    </svg>
  );
}

/** Logo as used in app headers: picks the colour pair from the colour scheme. */
export function Logo({ height = 24, scheme = 'light', name = 'Pax' }: { height?: number; scheme?: 'light' | 'dark'; name?: string }) {
  return <PaxWordmark height={height} on={scheme} title={name} />;
}
