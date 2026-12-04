/* The sky of the moment (the owner, 1405/09/14: "a real moon showing its phase, and a real sun"): by day a small sun,
   at dusk a setting sun, at night the moon as it is tonight. The phase comes from the mean synodic month counted from a
   known new moon (2000-01-06 18:14 UTC); it is within about a day of the true phase, enough to draw it (tested). No
   network, no service. Drawn in SVG; nothing moves under "reduce motion". */
import { useId } from 'react';

const SYNODIC = 29.530588853;
const NEW_MOON_2000 = Date.UTC(2000, 0, 6, 18, 14);

export type MoonPhaseName = 'new' | 'waxing-crescent' | 'first-quarter' | 'waxing-gibbous' | 'full' | 'waning-gibbous' | 'last-quarter' | 'waning-crescent';
export interface MoonPhase { age: number; fraction: number; illumination: number; waxing: boolean; name: MoonPhaseName }

/** the moon's phase at a moment: its age in days, the fraction of the cycle, the lit part of its face (0 to 1) */
export function moonPhase(at: Date): MoonPhase {
  const days = (at.getTime() - NEW_MOON_2000) / 86_400_000;
  const age = ((days % SYNODIC) + SYNODIC) % SYNODIC;
  const fraction = age / SYNODIC;
  const illumination = (1 - Math.cos(2 * Math.PI * fraction)) / 2;
  const i = Math.floor(fraction * 8 + 0.5) % 8;
  const name = (['new', 'waxing-crescent', 'first-quarter', 'waxing-gibbous', 'full', 'waning-gibbous', 'last-quarter', 'waning-crescent'] as const)[i]!;
  return { age, fraction, illumination, waxing: fraction < 0.5, name };
}

/** the lit part of a moon of radius r at (cx, cy): the bright half's edge and the terminator, an ellipse (tested) */
export function moonLitPath(fraction: number, cx: number, cy: number, r: number): string {
  const f = ((fraction % 1) + 1) % 1;
  const waxing = f < 0.5;
  const rx = Math.abs(Math.cos(2 * Math.PI * f)) * r;
  const lit = (1 - Math.cos(2 * Math.PI * f)) / 2;
  const top = `${cx.toFixed(2)},${(cy - r).toFixed(2)}`; const bottom = `${cx.toFixed(2)},${(cy + r).toFixed(2)}`;
  /* waxing (seen from the northern hemisphere): the right side is lit; waning: the left */
  const edge = waxing ? 1 : 0;
  /* a crescent's terminator bows toward the lit edge, a gibbous moon's away from it */
  const term = (lit < 0.5) === waxing ? 0 : 1;
  return `M${top}A${r.toFixed(2)},${r.toFixed(2)} 0 0 ${edge} ${bottom}A${rx.toFixed(2)},${r.toFixed(2)} 0 0 ${term} ${top}Z`;
}

/* a few faint maria, placed as on the near side of the moon */
const MARIA: [number, number, number][] = [[-0.28, -0.3, 0.2], [0.12, -0.38, 0.14], [0.3, -0.05, 0.17], [-0.05, 0.08, 0.12], [-0.35, 0.22, 0.16], [0.18, 0.38, 0.1]];

export function MoonGlyph({ at, size = 28, label }: { at: Date; size?: number; label: string }) {
  const id = useId().replace(/:/g, '');
  const p = moonPhase(at);
  const c = size / 2; const r = size / 2 - 1.5;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} data-moon={p.name} className="shrink-0">
      <defs>
        <radialGradient id={`ml-${id}`} cx="40%" cy="35%" r="70%"><stop offset="0%" stopColor="#FBF8EE" /><stop offset="70%" stopColor="#E4DFCD" /><stop offset="100%" stopColor="#BDB6A0" /></radialGradient>
        <clipPath id={`mc-${id}`}><path d={moonLitPath(p.fraction, c, c, r)} /></clipPath>
      </defs>
      {/* the dark face, faintly lit by the earth */}
      <circle cx={c} cy={c} r={r} fill="#24262C" />
      <circle cx={c} cy={c} r={r} fill="none" stroke="#FFFFFF" strokeOpacity={0.08} />
      <g clipPath={`url(#mc-${id})`}>
        <circle cx={c} cy={c} r={r} fill={`url(#ml-${id})`} />
        {MARIA.map(([x, y, s], i) => <circle key={i} cx={c + x * r} cy={c + y * r} r={s * r} fill="#8E8775" opacity={0.17} />)}
      </g>
    </svg>
  );
}

export function SunGlyph({ size = 28, setting = false, label }: { size?: number; setting?: boolean; label: string }) {
  const id = useId().replace(/:/g, '');
  const c = size / 2; const r = size * 0.24;
  const cy = setting ? size * 0.62 : c;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} data-sun={setting ? 'setting' : 'day'} className="shrink-0">
      <defs>
        <radialGradient id={`sg-${id}`} cx="45%" cy="40%" r="65%">
          <stop offset="0%" stopColor={setting ? '#FFE0A3' : '#FFF4C2'} /><stop offset="55%" stopColor={setting ? '#FF9A3D' : '#FFC531'} /><stop offset="100%" stopColor={setting ? '#E5542B' : '#F29A0E'} />
        </radialGradient>
        <radialGradient id={`sh-${id}`}><stop offset="40%" stopColor={setting ? '#FF8A3D' : '#FFC531'} stopOpacity={0.35} /><stop offset="100%" stopColor={setting ? '#FF8A3D' : '#FFC531'} stopOpacity={0} /></radialGradient>
        <clipPath id={`sk-${id}`}><rect x="0" y="0" width={size} height={setting ? size * 0.7 : size} /></clipPath>
      </defs>
      <g clipPath={`url(#sk-${id})`}>
        <circle cx={c} cy={cy} r={r * 1.9} fill={`url(#sh-${id})`} />
        {!setting && (
          <g className="motion-safe:animate-[spin_60s_linear_infinite]" style={{ transformOrigin: `${c}px ${cy}px` }} stroke="#FFC531" strokeOpacity={0.7} strokeWidth={1.1} strokeLinecap="round">
            {Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <line key={i} x1={c + Math.cos(a) * r * 1.45} y1={cy + Math.sin(a) * r * 1.45} x2={c + Math.cos(a) * r * 1.85} y2={cy + Math.sin(a) * r * 1.85} />; })}
          </g>
        )}
        <circle cx={c} cy={cy} r={r} fill={`url(#sg-${id})`} />
      </g>
      {setting && <line x1={size * 0.12} x2={size * 0.88} y1={size * 0.7} y2={size * 0.7} stroke="#FF9A3D" strokeOpacity={0.6} strokeWidth={1} strokeLinecap="round" />}
    </svg>
  );
}
