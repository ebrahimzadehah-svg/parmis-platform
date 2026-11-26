/* Option C's brand visual (after the owner's reference, 1405/09/05): the PAX core in the middle, six module cards around
   it, joined by lines that carry slow pulses outwards, a dashed orbit behind. HTML cards over one SVG, so the names
   render with the app's fonts in every language. The modules are the product map (ROADMAP), not features available today.
   Motion: pulses and a gentle drift of the cards; none under prefers-reduced-motion. */
import { useT } from '@/lib/i18n';

const CARDS: { id: string; x: number; y: number; name: { fa: string; en: string; fr: string } }[] = [
  { id: 'projects', x: 50, y: 9, name: { fa: 'پروژه‌ها', en: 'Projects', fr: 'Projets' } },
  { id: 'finance', x: 84, y: 31, name: { fa: 'مالی', en: 'Finance', fr: 'Finance' } },
  { id: 'people', x: 84, y: 69, name: { fa: 'کارکنان', en: 'People', fr: 'Personnes' } },
  { id: 'hse', x: 50, y: 91, name: { fa: 'HSE', en: 'HSE', fr: 'HSE' } },
  { id: 'risk', x: 16, y: 69, name: { fa: 'ریسک', en: 'Risk', fr: 'Risques' } },
  { id: 'procurement', x: 16, y: 31, name: { fa: 'خرید', en: 'Procurement', fr: 'Achats' } },
];

export function ModuleHub({ className }: { className?: string }) {
  const { lang } = useT();
  return (
    /* geometry is fixed left to right; each card keeps the text direction of its language */
    <div aria-hidden dir="ltr" className={`relative aspect-square w-full ${className ?? ''}`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full overflow-visible">
        <circle cx="50" cy="50" r="38" fill="none" stroke="rgba(127,216,198,0.28)" strokeWidth="0.35" strokeDasharray="1.4 1.8" className="hub-orbit" />
        {CARDS.map((c, i) => (
          <g key={c.id}>
            <line x1="50" y1="50" x2={c.x} y2={c.y} stroke="rgba(127,216,198,0.35)" strokeWidth="0.35" />
            <line x1="50" y1="50" x2={c.x} y2={c.y} stroke="#7fd8c6" strokeWidth="0.7" strokeLinecap="round" strokeDasharray="2.5 60"
              className="hub-pulse" style={{ animationDelay: `${i * 0.9}s` }} />
          </g>
        ))}
      </svg>
      {/* glow and core */}
      <div className="absolute left-1/2 top-1/2 size-[46%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(60,207,180,0.22),transparent)] hub-breathe" />
      <div className="absolute left-1/2 top-1/2 flex size-[26%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#5fd0b9] bg-[#173a3c] shadow-[0_0_40px_-6px_rgba(95,208,185,0.55),inset_0_0_24px_rgba(0,0,0,0.35)]">
        <span className="text-[clamp(20px,3.2vw,40px)] font-bold tracking-[0.02em] text-white" style={{ fontFamily: '"Inter Variable", system-ui, sans-serif' }}>PAX</span>
      </div>
      {CARDS.map((c, i) => (
        <div key={c.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${c.x}%`, top: `${c.y}%`, width: '30%' }}>
          <div className="hub-card flex h-[clamp(40px,4.6vw,58px)] items-center justify-center rounded-xl border border-white/[0.14] bg-[#1b2a33]/90 px-3 text-center text-[clamp(13px,1.15vw,16px)] font-medium text-white/90 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] backdrop-blur-sm"
            style={{ animationDelay: `${i * 0.7}s` }} dir={lang === 'fa' ? 'rtl' : 'ltr'}>
            {c.name[lang]}
          </div>
        </div>
      ))}
    </div>
  );
}
