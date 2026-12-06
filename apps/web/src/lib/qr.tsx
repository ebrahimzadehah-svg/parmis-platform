/* A QR code drawn as SVG from PAX's own encoder (@pax/domain qr, E-2h): dark modules on white with the standard quiet
   zone of four modules, so it prints sharp at any size and scans in dark mode too. */
import { useMemo } from 'react';
import { qrMatrix } from '@pax/domain';

export function QrCode({ value, size = 160, label }: { value: string; size?: number; label: string }) {
  const m = useMemo(() => qrMatrix(value), [value]);
  const n = m.length + 8;
  const path = useMemo(() => m.flatMap((row, y) => row.map((d, x) => (d ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join(''), [m]);
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" data-qr={value}>
      <rect width={n} height={n} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
/* the address the code holds: this app, the check page of a revision */
export const checkUrl = (revisionId: string) => `${window.location.origin}${window.location.pathname}#/eng/check/${revisionId}`;
