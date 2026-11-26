import type { JSX } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';
import { Bell, Building2, ChevronRight, Home, Inbox, ListTodo, Search } from 'lucide-react';
import { Kbd, NavItem, PaxMonogram } from '@pax/ui';
import type { Lang } from '../../content/types';
import { Glyph } from '../Glyph';
import * as overview from './screens/overview';
import * as approvals from './screens/approvals';
import * as finance from './screens/finance';
import * as hr from './screens/hr';
import * as companyManagement from './screens/company-management';
import * as projectControls from './screens/project-controls';
import * as site from './screens/site';
import * as engineering from './screens/engineering';
import * as procurement from './screens/procurement';
import * as contracts from './screens/contracts';
import * as subcontracts from './screens/subcontracts';
import * as equipment from './screens/equipment';
import * as hseQuality from './screens/hse-quality';
import * as correspondence from './screens/correspondence';

/* Synthetic product preview (docs/website/COMPONENT_LIBRARY.md §Product preview): the application shell of
   @pax/ui (sidebar + top bar) around one screen per module. Static HTML (rendered at build, no hydration); the
   caller wraps it in an inert, labelled "Concept preview" frame. */

type ScreenModule = { crumb: Record<Lang, [string, string]>; default: (p: { lang: Lang }) => JSX.Element };
export const SCREENS: Record<string, ScreenModule> = {
  overview, approvals, finance, hr, 'company-management': companyManagement, 'project-controls': projectControls, site, engineering,
  procurement, contracts, subcontracts, equipment, 'hse-quality': hseQuality, correspondence,
};
export type Screen = keyof typeof SCREENS;

const S: Record<Lang, { company: string; search: string; home: string; tasks: string; approvals: string; notifications: string; modules: string; projects: string; noProject: string; companyWide: string; mods: Record<string, string> }> = {
  en: { company: 'Demo Holding', search: 'Search', home: 'Home', tasks: 'My tasks', approvals: 'Approvals', notifications: 'Notifications', modules: 'Modules', projects: 'Projects (optional)', noProject: 'No project · company-wide', companyWide: 'Company-wide', mods: { finance: 'Finance', procurement: 'Procurement', hr: 'HR', 'hse-quality': 'HSEQ' } },
  fr: { company: 'Demo Holding', search: 'Rechercher', home: 'Accueil', tasks: 'Mes tâches', approvals: 'Validations', notifications: 'Notifications', modules: 'Modules', projects: 'Projets (facultatif)', noProject: 'Aucun projet · toute l’entreprise', companyWide: 'Toute l’entreprise', mods: { finance: 'Finance', procurement: 'Achats', hr: 'RH', 'hse-quality': 'QHSE' } },
  fa: { company: 'هلدینگ نمونه', search: 'جست‌وجو', home: 'خانه', tasks: 'کارهای من', approvals: 'تأییدها', notifications: 'اعلان‌ها', modules: 'ماژول‌ها', projects: 'پروژه‌ها (اختیاری)', noProject: 'بدون پروژه · سطح شرکت', companyWide: 'سطح شرکت', mods: { finance: 'مالی', procurement: 'خرید', hr: 'منابع انسانی', 'hse-quality': 'HSE و کیفیت' } },
};

/** The four pinned modules of the demo sidebar, plus the module being shown if it is not one of them. */
const PINNED = ['finance', 'procurement', 'hr', 'hse-quality'];

export function ProductPreview({ lang, screen = 'overview', label }: { lang: Lang; screen?: Screen; label?: Record<string, string> }) {
  const s = S[lang];
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const mod = SCREENS[screen] ?? SCREENS.overview;
  const Body = mod.default;
  const [a, b] = mod.crumb[lang];
  const pinned = PINNED.includes(screen) || screen === 'overview' || screen === 'approvals' ? PINNED : [...PINNED.slice(0, 3), screen];
  return (
    <DirectionProvider dir={dir}>
      <div dir={dir} className="flex min-h-[420px] bg-canvas text-start text-fg" style={{ fontSize: 14, lineHeight: 1.45 }}>
        <div className="hidden w-52 shrink-0 flex-col gap-0.5 border-e border-line bg-sidebar p-2 lg:flex">
          <div className="mb-1 flex h-8 items-center gap-2 px-1.5"><PaxMonogram size={20} /><span className="truncate text-sm font-semibold">{s.company}</span></div>
          <div className="mb-2 flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-fg-2"><Search className="size-4" /><span className="flex-1">{s.search}</span><Kbd>⌘K</Kbd></div>
          <NavItem icon={<Home />} label={s.home} active={screen === 'overview'} />
          <NavItem icon={<ListTodo />} label={s.tasks} count={lang === 'fa' ? '۴' : '4'} />
          <NavItem icon={<Inbox />} label={s.approvals} count={lang === 'fa' ? '۶' : '6'} countTone="accent" active={screen === 'approvals'} />
          <NavItem icon={<Bell />} label={s.notifications} count={lang === 'fa' ? '۳' : '3'} />
          <p className="mt-3 px-2 text-2xs font-medium text-fg-2s">{s.modules}</p>
          {pinned.map((m) => (
            <NavItem key={m} icon={<Glyph slug={m} />} label={s.mods[m] ?? label?.[m] ?? SCREENS[m].crumb[lang][0]} active={screen === m} />
          ))}
          <p className="mt-3 px-2 text-2xs font-medium text-fg-2s">{s.projects}</p>
          <div className="flex h-8 items-center gap-2 px-2 text-sm text-fg-2s"><Building2 className="size-4" /><span className="truncate">{s.noProject}</span></div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-3 text-sm">
            <span className="truncate text-fg-2">{a}</span><ChevronRight className="flip-rtl size-3.5 shrink-0 text-fg-3" /><span className="truncate font-medium">{b}</span>
            <span className="ms-auto hidden h-6 shrink-0 items-center gap-1.5 rounded-md border border-line px-2 text-xs text-fg-2 sm:inline-flex"><Building2 className="size-3.5" />{s.companyWide}</span>
          </div>
          <div className="min-w-0 flex-1 p-3 sm:p-4"><Body lang={lang} /></div>
        </div>
      </div>
    </DirectionProvider>
  );
}
