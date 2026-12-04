/* The reviewer's bar (not part of the product): switch alternative A/B on the same screen and data, screen, language,
   theme, density. Deliberately styled unlike the product (dashed orange edge) and collapsible. */
import { useState } from 'react';
import { ChevronDown, ChevronUp, Eye } from 'lucide-react';
import { cn } from '@pax/ui';
import { SCREENS, usePrefs, type Screen } from '../lib/prefs';
import { useL } from '../lib/i18n';

export const SCREEN_LABELS: Record<Screen, [string, string, string]> = {
  module: ['۱۳. خانه‌ی ماژول زنده (طراحی ۳)', '13. Living module home (design v3)', '13. Accueil de module vivant (v3)'],
  headings: ['۱۴. سرتیترهای رنگی', '14. Coloured headings', '14. Titres colorés'],
  owner: ['۱. داشبورد مالک پلتفرم', '1. Platform owner dashboard', '1. Tableau de bord propriétaire'],
  companies: ['۲. جدول مدیریت شرکت‌ها', '2. Company management table', '2. Gestion des entreprises'],
  home: ['۳. داشبورد شرکت', '3. Company workspace dashboard', '3. Tableau de bord entreprise'],
  launcher: ['۴. فهرست ماژول‌ها', '4. Module launcher', '4. Lanceur de modules'],
  project: ['۵. فضای کاری پروژه', '5. Project workspace', '5. Espace projet'],
  schedule: ['۶. برنامه‌ی زمانی (کنترل پروژه)', '6. Schedule workspace', '6. Espace planning'],
  grid: ['۷. جدول داده‌ی حرفه‌ای', '7. Professional data grid', '7. Grille de données'],
  record: ['۸. پنل جزئیات رکورد', '8. Record detail panel', '8. Panneau de détail'],
  approvals: ['۹. فضای تأیید', '9. Approval workspace', '9. Espace approbations'],
  hazop: ['۱۰. مطالعه‌ی HAZOP (مفهومی)', '10. HAZOP study (concept)', '10. Étude HAZOP (concept)'],
  roles: ['۱۱. نقش‌ها و دسترسی', '11. Roles and permissions', '11. Rôles et permissions'],
  ask: ['۱۲. پنل Ask PAX', '12. Ask PAX panel', '12. Panneau Ask PAX'],
};

export function ReviewBar() {
  const { alt, lang, theme, density, screen, set } = usePrefs();
  const { t } = useL();
  const [open, setOpen] = useState(() => window.innerWidth >= 768);
  const i = lang === 'fa' ? 0 : lang === 'en' ? 1 : 2;
  const btn = (on: boolean) => cn('h-7 rounded px-2 text-xs font-medium', on ? 'bg-[#f59e0b] text-black' : 'text-white/80 hover:bg-white/10');
  return (
    <div className="fixed bottom-16 start-1/2 z-[70] md:bottom-4 -translate-x-1/2 rtl:translate-x-1/2 " style={{ fontFamily: 'var(--font-latin)' }}>
      <div className="rounded-xl border-2 border-dashed border-[#f59e0b] bg-[#111214]/95 p-1.5 text-white shadow-2xl backdrop-blur">
        <div className="flex items-center gap-1.5">
          <span className="flex items-center gap-1 px-1.5 text-[11px] font-semibold text-[#f59e0b]"><Eye className="size-3.5" /><span className="hidden sm:inline">{t('بازبینی طراحی', 'Design review', 'Revue de design')}</span></span>
          <div className="flex rounded-md bg-white/5 p-0.5">
            <button type="button" className={btn(alt === 'a')} onClick={() => set({ alt: 'a' })}>A<span className="hidden sm:inline"> · {t('روشن ممتاز', 'Premium Light', 'Clair premium')}</span></button>
            <button type="button" className={btn(alt === 'b')} onClick={() => set({ alt: 'b' })}>B<span className="hidden sm:inline"> · {t('ترکیبی ممتاز', 'Premium Hybrid', 'Hybride premium')}</span></button>
          </div>
          <button type="button" onClick={() => setOpen((v) => !v)} className="rounded p-1 text-white/70 hover:bg-white/10" aria-label="toggle">{open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}</button>
        </div>
        {open && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
            <select value={screen} onChange={(e) => set({ screen: e.target.value as Screen, sub: null })} className="h-7 max-w-56 rounded bg-white/10 px-1.5 text-xs text-white">
              {SCREENS.map((s) => <option key={s} value={s} className="text-black">{SCREEN_LABELS[s][i]}</option>)}
            </select>
            <div className="flex rounded-md bg-white/5 p-0.5">{(['fa', 'en', 'fr'] as const).map((l) => <button key={l} type="button" className={btn(lang === l)} onClick={() => set({ lang: l })}>{l.toUpperCase()}</button>)}</div>
            <div className="flex rounded-md bg-white/5 p-0.5">
              <button type="button" className={btn(theme === 'light')} onClick={() => set({ theme: 'light' })}>{t('روشن', 'Light', 'Clair')}</button>
              <button type="button" className={btn(theme === 'dark')} onClick={() => set({ theme: 'dark' })}>{t('تیره', 'Dark', 'Sombre')}</button>
            </div>
            <div className="flex rounded-md bg-white/5 p-0.5">
              <button type="button" className={btn(density === 'comfortable')} onClick={() => set({ density: 'comfortable' })}>{t('راحت', 'Comfortable', 'Confort')}</button>
              <button type="button" className={btn(density === 'compact')} onClick={() => set({ density: 'compact' })}>{t('فشرده', 'Compact', 'Compact')}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
