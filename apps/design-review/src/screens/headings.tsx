/* Design review 14 — coloured heading icons (the owner, 1405/09/14: "the headings are not distinct on these surfaces; in
   the reference site each heading's icon had its own colour; give each heading icon a colour, from that site's
   colours"). The colour says what a section is about, the same everywhere in PAX, never decoration: work and
   projects indigo, documents and forms blue, money green, time and deadlines yellow, safety and alerts orange,
   people violet, quality and approvals teal, the system grey. Red stays for what is urgent. Two ways to show it,
   for the owner to choose: the coloured icon alone, or the coloured icon on a faint tile of its colour. */
import { useState } from 'react';
import {
  Bell, CalendarClock, CheckCheck, ClipboardList, FileText, FolderKanban, LayoutGrid, ListChecks, Landmark, Settings2, ShieldAlert, Users, Wallet, BadgeCheck,
} from 'lucide-react';
import { cn } from '@pax/ui';
import { Shell } from '../shell/shell';
import { useL, tri, type Tri } from '../lib/i18n';

type Kind = 'work' | 'docs' | 'money' | 'time' | 'safety' | 'people' | 'quality' | 'system';
/* light / dark tones, from the family the owner liked (indigo, yellow, teal, green, orange, violet, blue, grey) */
const TONE: Record<Kind, { light: string; dark: string; name: Tri }> = {
  work: { light: '#5E6AD2', dark: '#8C92F5', name: tri('کار و پروژه', 'Work and projects', 'Travail et projets') },
  docs: { light: '#2F7FD6', dark: '#4EA7FC', name: tri('اسناد و فرم‌ها', 'Documents and forms', 'Documents et formulaires') },
  money: { light: '#1F8A3A', dark: '#4CB782', name: tri('مالی', 'Money', 'Finance') },
  time: { light: '#A67C00', dark: '#F0BF00', name: tri('زمان و مهلت', 'Time and deadlines', 'Temps et échéances') },
  safety: { light: '#D9622B', dark: '#FC7840', name: tri('ایمنی و هشدار', 'Safety and alerts', 'Sécurité et alertes') },
  people: { light: '#8B5CD6', dark: '#B78CF0', name: tri('افراد', 'People', 'Personnes') },
  quality: { light: '#0A8494', dark: '#4FC9D9', name: tri('کیفیت و تأیید', 'Quality and approvals', 'Qualité et validations') },
  system: { light: '#6B6F78', dark: '#8A8F98', name: tri('سیستم و تنظیمات', 'System and settings', 'Système et réglages') },
};

const PANELS: { kind: Kind; icon: typeof Bell; title: Tri; rows: Tri[] }[] = [
  { kind: 'work', icon: ListChecks, title: tri('کارهای من', 'My tasks', 'Mes tâches'), rows: [tri('بررسی مقدماتی حادثه', 'Preliminary investigation', 'Enquête préliminaire'), tri('تأیید سند ۱۲۴', 'Approve voucher 124', 'Valider l\'écriture 124')] },
  { kind: 'quality', icon: CheckCheck, title: tri('تأییدها', 'Approvals', 'Validations'), rows: [tri('درخواست پرداخت ۹', 'Payment request 9', 'Demande de paiement 9'), tri('مرخصی ۳ روزه', '3-day leave', 'Congé de 3 jours')] },
  { kind: 'system', icon: LayoutGrid, title: tri('ماژول‌های اشتراک شما', 'Your modules', 'Vos modules'), rows: [tri('مالی، ایمنی، کیفیت، منابع انسانی', 'Finance, HSE, quality, HR', 'Finance, HSE, qualité, RH')] },
  { kind: 'work', icon: FolderKanban, title: tri('پروژه‌ها', 'Projects', 'Projets'), rows: [tri('برج مسکونی الف', 'Residential tower A', 'Tour résidentielle A'), tri('پالایشگاه فاز ۲', 'Refinery phase 2', 'Raffinerie phase 2')] },
  { kind: 'safety', icon: Bell, title: tri('اعلان‌ها', 'Notifications', 'Notifications'), rows: [tri('شبه‌حادثه در کارگاه A', 'Near miss on site A', 'Presque-accident sur le site A')] },
  { kind: 'docs', icon: FileText, title: tri('مدارک تازه', 'New documents', 'Nouveaux documents'), rows: [tri('نقشه‌ی سازه رویزیون C', 'Structural drawing rev. C', 'Plan de structure rév. C')] },
  { kind: 'money', icon: Wallet, title: tri('تنخواه', 'Petty cash', 'Caisse'), rows: [tri('۳ صورت‌هزینه برای رسیدگی', '3 claims to review', '3 notes à examiner')] },
  { kind: 'time', icon: CalendarClock, title: tri('مهلت‌های این هفته', 'Due this week', 'Échéances de la semaine'), rows: [tri('بستن دوره‌ی آبان', 'Close the Aban period', 'Clôturer la période')] },
  { kind: 'people', icon: Users, title: tri('اعضای شرکت', 'Members', 'Membres'), rows: [tri('۱۴۸ نفر، ۳ دعوت باز', '148 people, 3 open invitations', '148 personnes, 3 invitations')] },
  { kind: 'safety', icon: ShieldAlert, title: tri('ایمنی', 'Safety', 'Sécurité'), rows: [tri('۴۲ روز بدون حادثه', '42 days without injury', '42 jours sans accident')] },
  { kind: 'quality', icon: BadgeCheck, title: tri('کیفیت', 'Quality', 'Qualité'), rows: [tri('۲ عدم‌انطباق منتظر تصمیم', '2 NCRs to decide', '2 NC à décider')] },
  { kind: 'docs', icon: ClipboardList, title: tri('فرم‌ها', 'Forms', 'Formulaires'), rows: [tri('گزارش روزانه‌ی کارگاه', 'Daily site report', 'Rapport journalier')] },
  { kind: 'money', icon: Landmark, title: tri('مالی', 'Finance', 'Finance'), rows: [tri('۴ سند برای قطعی کردن', '4 vouchers to post', '4 écritures à valider')] },
  { kind: 'system', icon: Settings2, title: tri('تنظیمات شرکت', 'Company settings', 'Réglages'), rows: [tri('تقویم کاری و نقش‌ها', 'Work calendar and roles', 'Calendrier et rôles')] },
];

type Variant = 'glyph' | 'tile' | 'current';

function Heading({ kind, icon: Icon, title, variant }: { kind: Kind; icon: typeof Bell; title: string; variant: Variant }) {
  const c = `var(--head-${kind})`;
  return (
    <header className="flex min-h-12 items-center gap-2.5 border-b border-line px-4 py-2">
      {variant === 'current' && <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text"><Icon className="size-4" /></span>}
      {variant === 'glyph' && <Icon className="size-4 shrink-0" style={{ color: c }} />}
      {variant === 'tile' && <span className="grid size-7 shrink-0 place-items-center rounded-lg" style={{ color: c, background: `color-mix(in oklab, ${c} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 22%, transparent)` }}><Icon className="size-4" /></span>}
      <h2 className="truncate text-[15px] font-bold tracking-[-0.01em] text-fg">{title}</h2>
    </header>
  );
}

export function HeadingsScreen() {
  const { L, t } = useL();
  const [variant, setVariant] = useState<Variant>('glyph');
  const vars = Object.fromEntries((Object.keys(TONE) as Kind[]).map((k) => [`--head-${k}`, `var(--head-${k}-v)`]));
  return (
    <Shell crumbs={[{ label: t('سرتیترهای رنگی', 'Coloured headings', 'Titres colorés') }]}>
      <style>{`:root{${(Object.keys(TONE) as Kind[]).map((k) => `--head-${k}-v:${TONE[k].light};`).join('')}} [data-theme="dark"]{${(Object.keys(TONE) as Kind[]).map((k) => `--head-${k}-v:${TONE[k].dark};`).join('')}}`}</style>
      <div className="mx-auto flex max-w-[1600px] flex-col gap-5 p-[var(--page-pad)]" style={vars} data-headings>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{t('سرتیترها با آیکون رنگی', 'Headings with a coloured icon', 'Titres avec une icône colorée')}</h1>
            <p className="mt-1 text-sm text-fg-2">{t('رنگ می‌گوید بخش درباره‌ی چیست، و در همه‌ی PAX همان است. سه شکل را مقایسه کنید.', 'The colour says what a section is about, the same everywhere in PAX. Compare the three.', 'La couleur dit le sujet de la section, partout pareil dans PAX. Comparez les trois.')}</p>
          </div>
          <div role="radiogroup" aria-label={t('شکل', 'Variant', 'Variante')} className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-sm">
            {([['glyph', t('الف: فقط آیکون رنگی', 'A: coloured icon', 'A : icône colorée')], ['tile', t('ب: آیکون روی کاشی کم‌رنگ', 'B: icon on a faint tile', 'B : icône sur pastille')], ['current', t('فعلی', 'Current', 'Actuel')]] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={variant === v} onClick={() => setVariant(v)} className={cn('rounded-md px-3 py-1.5', variant === v ? 'bg-surface-3 font-medium text-fg' : 'text-fg-2 hover:text-fg')}>{label}</button>
            ))}
          </div>
        </div>

        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3" data-variant={variant}>
          {PANELS.map((p) => (
            <section key={p.title.en} className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface">
              <Heading kind={p.kind} icon={p.icon} title={L(p.title)} variant={variant} />
              <ul className="divide-y divide-line px-4 text-sm">{p.rows.map((r) => <li key={r.en} className="py-2.5 text-fg-2">{L(r)}</li>)}</ul>
            </section>
          ))}
        </div>

        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-3 text-[13px] font-[510] text-fg">{t('معنای رنگ‌ها', 'What the colours mean', 'Sens des couleurs')}</h2>
          <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(TONE) as Kind[]).map((k) => (
              <li key={k} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: `var(--head-${k})` }} />{L(TONE[k].name)}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-fg-3">{t('قرمز فقط برای چیزهای فوری می‌ماند، نه برای سرتیتر.', 'Red stays for what is urgent, never for a heading.', 'Le rouge reste réservé à l\'urgent.')}</p>
        </section>
      </div>
    </Shell>
  );
}
