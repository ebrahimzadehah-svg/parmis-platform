/* The PAX module ecosystem as a quiet, living diagram (design option C): PAX Core in the centre, business modules around
   it, links that carry slow pulses. Pure SVG + CSS (no canvas, no library): the pulses are dashed strokes moving along the
   links. Reduced motion shows the still frame. The modules are the catalogue of the platform (ROADMAP), shown as the
   product's map, not as features available today. */
import { useT } from '@/lib/i18n';

const MODULES: { id: string; name: { fa: string; en: string; fr: string } }[] = [
  { id: 'project-controls', name: { fa: 'کنترل پروژه', en: 'Project Controls', fr: 'Contrôle de projet' } },
  { id: 'site', name: { fa: 'کارگاه', en: 'Site', fr: 'Chantier' } },
  { id: 'hse', name: { fa: 'HSE و کیفیت', en: 'HSE & Quality', fr: 'HSE et qualité' } },
  { id: 'risk', name: { fa: 'ریسک', en: 'Risk', fr: 'Risques' } },
  { id: 'contracts', name: { fa: 'قراردادها', en: 'Contracts', fr: 'Contrats' } },
  { id: 'procurement', name: { fa: 'خرید', en: 'Procurement', fr: 'Achats' } },
  { id: 'finance', name: { fa: 'مالی', en: 'Finance', fr: 'Finance' } },
  { id: 'hr', name: { fa: 'منابع انسانی', en: 'HR', fr: 'RH' } },
  { id: 'equipment', name: { fa: 'تجهیزات', en: 'Equipment', fr: 'Équipements' } },
  { id: 'engineering', name: { fa: 'مهندسی', en: 'Engineering', fr: 'Ingénierie' } },
];

/* A few cross links between modules (work flows across them), besides every module's link to the core */
const CROSS: [number, number][] = [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7], [0, 9], [8, 1], [4, 6]];

export function Ecosystem({ className }: { className?: string }) {
  const { lang } = useT();
  /* geometry is laid out left to right; each label keeps its own text direction (Persian labels mix in Latin) */
  const rtl = lang === 'fa';
  const cx = 300, cy = 300, r = 205;
  const pts = MODULES.map((m, i) => {
    const a = (-90 + (360 / MODULES.length) * i) * (Math.PI / 180);
    return { ...m, x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), i };
  });
  return (
    <svg viewBox="0 0 600 600" className={className} role="img" aria-label="PAX" direction="ltr" style={{ direction: 'ltr' }}>
      <defs>
        <radialGradient id="eco-core" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* orbit rings */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="currentColor" strokeOpacity="0.10" />
      <circle cx={cx} cy={cy} r={r * 0.55} fill="none" stroke="currentColor" strokeOpacity="0.07" strokeDasharray="2 6" className="eco-spin" />
      {/* links to the core */}
      {pts.map((p) => (
        <g key={`c${p.id}`}>
          <line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="currentColor" strokeOpacity="0.14" />
          <line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="#2dd4bf" strokeOpacity="0.9" strokeWidth="1.6" strokeLinecap="round"
            strokeDasharray="6 240" className="eco-pulse" style={{ animationDelay: `${(p.i * 0.83) % 7}s` }} />
        </g>
      ))}
      {/* cross links */}
      {CROSS.map(([a, b], k) => {
        const A = pts[a]!, B = pts[b]!;
        const mx = (A.x + B.x) / 2 + (cx - (A.x + B.x) / 2) * 0.35, my = (A.y + B.y) / 2 + (cy - (A.y + B.y) / 2) * 0.35;
        const d = `M${A.x} ${A.y} Q${mx} ${my} ${B.x} ${B.y}`;
        return (
          <g key={`x${k}`}>
            <path d={d} fill="none" stroke="currentColor" strokeOpacity="0.08" />
            <path d={d} fill="none" stroke="#3ccfb4" strokeOpacity="0.85" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="5 300"
              className="eco-pulse eco-pulse-slow" style={{ animationDelay: `${(k * 1.3) % 9}s` }} />
          </g>
        );
      })}
      {/* core */}
      <circle cx={cx} cy={cy} r="70" fill="url(#eco-core)" className="eco-breathe" />
      <circle cx={cx} cy={cy} r="34" fill="#0f2533" stroke="#2dd4bf" strokeOpacity="0.6" />
      <text x={cx} y={cy + 6} textAnchor="middle" fill="#ffffff" style={{ font: '600 17px "Inter Variable", system-ui, sans-serif', letterSpacing: '0.06em' }}>PAX</text>
      {/* modules */}
      {pts.map((p) => {
        const right = p.x >= cx;
        return (
          <g key={p.id}>
            <circle cx={p.x} cy={p.y} r="5.5" fill="currentColor" fillOpacity="0.9" />
            <circle cx={p.x} cy={p.y} r="11" fill="none" stroke="currentColor" strokeOpacity="0.18" />
            <text x={p.x + (Math.abs(p.x - cx) < 4 ? 0 : right ? 18 : -18)} y={p.y + (p.y < cy - r * 0.9 ? -18 : p.y > cy + r * 0.9 ? 26 : 5)}
              direction={rtl ? 'rtl' : 'ltr'} textAnchor={Math.abs(p.x - cx) < 4 ? 'middle' : right === !rtl ? 'start' : 'end'} fill="currentColor" fillOpacity="0.78"
              style={{ font: `500 13px ${lang === 'fa' ? '"Vazirmatn Variable",' : ''} "Inter Variable", system-ui, sans-serif` }}>{p.name[lang]}</text>
          </g>
        );
      })}
    </svg>
  );
}
