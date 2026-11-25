/* Pax logo concepts (Phase 2, 1405/09/05). Drawn in the brand's primary colour so every colour direction
   gets a matching logo. Concepts for the owner to choose from; the chosen one is refined into outlined vector
   files (wordmark converted to paths, favicon, app icon) before launch.
     brace  - a structural frame with cross-bracing: the X of "pax" as the thing that keeps a building standing
     blocks - four modules turned 45°, the gaps between them draw the X: modules bought one by one or as a suite
     gantt  - three staggered schedule bars climbing to a finish: planning and progress */
export type LogoConcept = 'brace' | 'blocks' | 'gantt';

interface MarkProps { concept: LogoConcept; size?: number; title?: string; /** Overrides the theme's primary colour. */ color?: string }

export function LogoMark({ concept, size = 36, title = 'Pax', color }: MarkProps) {
  const c = color || 'var(--mantine-primary-color-filled)';
  const soft = color ? '#ffffff' : 'var(--mantine-primary-color-light)';
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={title} style={{ flexShrink: 0, display: 'block' }}>
      <title>{title}</title>
      {concept === 'brace' && (
        <>
          <rect x="2" y="2" width="44" height="44" rx="12" fill={c} />
          <rect x="11" y="11" width="26" height="26" rx="5" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="2.5" />
          <path d="M15 15 L33 33" stroke="#fff" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M33 15 L15 33" stroke="#fff" strokeOpacity=".7" strokeWidth="5.5" strokeLinecap="round" />
        </>
      )}
      {concept === 'blocks' && (
        <g transform="rotate(45 24 24)">
          <rect x="7.5" y="7.5" width="15" height="15" rx="4" fill={c} />
          <rect x="25.5" y="7.5" width="15" height="15" rx="4" fill={c} fillOpacity=".55" />
          <rect x="7.5" y="25.5" width="15" height="15" rx="4" fill={c} fillOpacity=".55" />
          <rect x="25.5" y="25.5" width="15" height="15" rx="4" fill={c} />
        </g>
      )}
      {concept === 'gantt' && (
        <>
          <rect x="2" y="2" width="44" height="44" rx="12" fill={c} />
          <rect x="10" y="12.5" width="15" height="6" rx="3" fill="#fff" fillOpacity=".55" />
          <rect x="16" y="21" width="15" height="6" rx="3" fill="#fff" fillOpacity=".8" />
          <rect x="23" y="29.5" width="15" height="6" rx="3" fill="#fff" />
          <circle cx="38" cy="15.5" r="3" fill={soft} />
        </>
      )}
    </svg>
  );
}

/** Mark + wordmark. The wordmark is set in the brand font for now; the final logo uses outlined paths. */
export function Logo({ concept, name, size = 36, color }: MarkProps & { name: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.28 }}>
      <LogoMark concept={concept} size={size} title={name} color={color} />
      <span style={{ fontWeight: 750, fontSize: size * 0.72, letterSpacing: '-0.035em', lineHeight: 1 }}>{name}</span>
    </span>
  );
}
