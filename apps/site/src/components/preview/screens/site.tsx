import { Check, Clock, CloudSun, PauseCircle, Users } from 'lucide-react';
import { Avatar, Badge, Code, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, num } from '../fmt';

/* Site: one daily report record — date, weather, crew by trade, work done with quantities, stoppages with reasons
   and the approval status (Draft → Submitted → Approved). Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Site', 'Daily reports'],
  fa: ['کارگاه', 'گزارش‌های روزانه'],
  fr: ['Chantier', 'Rapports journaliers'],
};

const DATE = '2026-11-25';
const CREW = [14, 11, 9, 7, 16, 4, 3];
const CREW_SUB = [true, false, true, true, false, false, false];
const WORK: { qty: number; digits: number; unit: number }[] = [
  { qty: 22.5, digits: 1, unit: 0 },
  { qty: 18.5, digits: 1, unit: 1 },
  { qty: 4.2, digits: 1, unit: 0 },
  { qty: 46, digits: 0, unit: 2 },
  { qty: 120, digits: 0, unit: 3 },
];
const STOPS: { from: [number, number]; to: [number, number]; min: number; tone: Tone }[] = [
  { from: [10, 30], to: [12, 0], min: 90, tone: 'info' },
  { from: [13, 10], to: [14, 0], min: 50, tone: 'warning' },
];

const en = {
  title: 'Daily report',
  weekday: 'Wednesday',
  project: 'North Depot Extension (demo)',
  flow: ['Draft', 'Submitted', 'Approved'],
  weather: 'Weather',
  weatherV: 'Cloudy · 8–13 °C',
  weatherSub: 'Wind 18 km/h · rain 2 mm (morning)',
  hours: 'Working hours',
  hoursSub: 'One shift',
  crewTotal: 'Workforce on site',
  crewSub: (own: string, sub: string) => `${own} own · ${sub} subcontractor`,
  by: 'Prepared by',
  byV: 'Daniel K.',
  bySub: 'Site engineer · submitted 17:42',
  work: 'Work done',
  cols: ['Activity', 'Location', 'Quantity'],
  acts: ['Steel erection, zone B', 'Concrete pour, columns', 'Rebar fixing, slab', 'Blockwork', 'Cable tray installation'],
  locs: ['Grid B4–B9', 'Level 2, C4–C9', 'Level 2', 'Ground floor, core A', 'Level 1'],
  units: ['t', 'm³', 'm²', 'm'],
  crew: 'Crew by trade',
  trades: ['Steel erectors', 'Concrete crew', 'Electricians', 'Plumbers', 'General labour', 'Plant operators', 'Supervision and HSE'],
  subc: 'Subc.',
  stops: 'Stoppages',
  stopText: ['Waiting for rebar inspection, slab level 2', 'Tower crane stopped, wind above limit'],
  reasons: ['Inspection', 'Weather'],
  min: (n: string) => `${n} min`,
  approval: 'Waiting for approval · Project manager',
};
type Str = typeof en;

const fa: Str = {
  title: 'گزارش روزانه',
  weekday: 'چهارشنبه',
  project: 'توسعه‌ی انبار شمالی (نمونه)',
  flow: ['پیش‌نویس', 'ارسال‌شده', 'تأییدشده'],
  weather: 'وضعیت هوا',
  weatherV: 'ابری · ۸ تا ۱۳ درجه',
  weatherSub: 'باد ۱۸ کیلومتر بر ساعت · بارش ۲ میلی‌متر (صبح)',
  hours: 'ساعت کار',
  hoursSub: 'یک شیفت',
  crewTotal: 'نیروی حاضر در کارگاه',
  crewSub: (own, sub) => `${own} نفر خودی · ${sub} نفر پیمانکار جزء`,
  by: 'تهیه‌کننده',
  byV: 'دانیال ک.',
  bySub: 'مهندس کارگاه · ارسال ۱۷:۴۲',
  work: 'کارهای انجام‌شده',
  cols: ['فعالیت', 'محل', 'مقدار'],
  acts: ['نصب اسکلت فلزی، زون B', 'بتن‌ریزی ستون‌ها', 'آرماتوربندی دال', 'بلوک‌چینی', 'نصب سینی کابل'],
  locs: ['محور B4 تا B9', 'طبقه‌ی ۲، C4 تا C9', 'طبقه‌ی ۲', 'همکف، هسته‌ی A', 'طبقه‌ی ۱'],
  units: ['تن', 'مترمکعب', 'مترمربع', 'متر'],
  crew: 'نیرو بر اساس تخصص',
  trades: ['نصاب اسکلت فلزی', 'اکیپ بتن', 'برق‌کار', 'لوله‌کش', 'کارگر ساده', 'اپراتور ماشین‌آلات', 'سرپرستی و HSE'],
  subc: 'جزء',
  stops: 'توقف‌ها',
  stopText: ['انتظار برای بازرسی آرماتور دال طبقه‌ی ۲', 'توقف جرثقیل برجی، باد بیش از حد مجاز'],
  reasons: ['بازرسی', 'شرایط جوی'],
  min: (n) => `${n} دقیقه`,
  approval: 'در انتظار تأیید · مدیر پروژه',
};

const fr: Str = {
  title: 'Rapport journalier',
  weekday: 'mercredi',
  project: 'Extension dépôt Nord (démo)',
  flow: ['Brouillon', 'Soumis', 'Approuvé'],
  weather: 'Météo',
  weatherV: 'Nuageux · 8–13 °C',
  weatherSub: 'Vent 18 km/h · pluie 2 mm (matin)',
  hours: 'Horaires',
  hoursSub: 'Un poste',
  crewTotal: 'Effectif sur site',
  crewSub: (own, sub) => `${own} internes · ${sub} sous-traitants`,
  by: 'Établi par',
  byV: 'Daniel K.',
  bySub: 'Ingénieur travaux · soumis à 17:42',
  work: 'Travaux réalisés',
  cols: ['Activité', 'Localisation', 'Quantité'],
  acts: ['Montage charpente, zone B', 'Coulage béton, poteaux', 'Ferraillage, dalle', 'Maçonnerie de blocs', 'Pose de chemins de câbles'],
  locs: ['Files B4–B9', 'Niveau 2, C4–C9', 'Niveau 2', 'Rez-de-chaussée, noyau A', 'Niveau 1'],
  units: ['t', 'm³', 'm²', 'm'],
  crew: 'Effectif par corps de métier',
  trades: ['Monteurs charpente', 'Équipe béton', 'Électriciens', 'Plombiers', 'Manœuvres', 'Conducteurs d’engins', 'Encadrement et HSE'],
  subc: 'S.-t.',
  stops: 'Arrêts',
  stopText: ['Attente de la réception des armatures, dalle niveau 2', 'Grue à tour arrêtée, vent au-delà de la limite'],
  reasons: ['Contrôle', 'Météo'],
  min: (n) => `${n} min`,
  approval: 'En attente d’approbation · Chef de projet',
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const z = lang === 'fa' ? '۰' : '0';
  const hm = ([h, m]: [number, number]) => `${num(h, lang).padStart(2, z)}:${num(m, lang).padStart(2, z)}`;
  const total = CREW.reduce((a, b) => a + b, 0);
  const sub = CREW.reduce((a, b, i) => a + (CREW_SUB[i] ? b : 0), 0);
  const max = Math.max(...CREW);
  const meta = [
    { icon: <CloudSun className="size-4" />, k: s.weather, v: s.weatherV, sub: s.weatherSub },
    { icon: <Clock className="size-4" />, k: s.hours, v: `${hm([7, 0])}–${hm([17, 0])}`, sub: s.hoursSub },
    { icon: <Users className="size-4" />, k: s.crewTotal, v: num(total, lang), sub: s.crewSub(num(total - sub, lang), num(sub, lang)) },
    { icon: <Avatar name={s.byV} size={16} />, k: s.by, v: s.byV, sub: s.bySub },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="site" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <Code className="text-sm text-fg-2">DR-0326</Code>
        <span className="num text-sm text-fg-2">{s.weekday} {day(DATE, lang)}</span>
        <ol className="ms-auto flex items-center gap-1 text-xs">
          {s.flow.map((f, i) => (
            <li key={f} className="flex items-center gap-1">
              {i > 0 && <span className="h-px w-3 bg-line-strong" />}
              <span className={`inline-flex h-5 items-center gap-1 rounded-sm px-1.5 font-medium ${i < 2 ? 'bg-success-soft text-success' : 'border border-dashed border-line text-fg-2'}`}>
                {i < 2 ? <Check className="size-3" strokeWidth={2.5} /> : <Clock className="size-3" />}{f}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
        {meta.map((m, i) => (
          <div key={m.k} className={`min-w-0 bg-surface px-3 py-2 ${i === 3 ? 'hidden sm:block' : ''} ${i === 0 ? 'col-span-2 sm:col-span-1' : ''}`}>
            <p className="flex items-center gap-1.5 text-xs text-fg-2">{m.icon}{m.k}</p>
            <p className="num mt-0.5 truncate text-sm font-semibold">{m.v}</p>
            <p className="truncate text-xs text-fg-2">{m.sub}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <Panel title={s.work} meta={s.project} flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                <th className="px-3 text-start font-medium">{s.cols[0]}</th>
                <th className="hidden px-3 text-start font-medium sm:table-cell">{s.cols[1]}</th>
                <th className="px-3 text-end font-medium">{s.cols[2]}</th>
              </tr>
            </thead>
            <tbody>
              {WORK.map((w, i) => (
                <tr key={i} className="h-9 border-b border-line last:border-0">
                  <td className="max-w-0 truncate px-3 sm:w-[48%]">{s.acts[i]}</td>
                  <td className="hidden max-w-0 truncate px-3 text-fg-2 sm:table-cell">{s.locs[i]}</td>
                  <td className="whitespace-nowrap px-3 text-end"><span className="num font-medium">{num(w.qty, lang, w.digits)}</span> <span className="text-xs text-fg-2">{s.units[w.unit]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title={s.crew} meta={num(total, lang)} className="hidden sm:flex">
            <ul className="flex flex-col gap-1.5">
              {CREW.map((c, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate">{s.trades[i]}</span>
                    {CREW_SUB[i] && <span className="shrink-0 rounded-sm bg-surface-2 px-1 text-2xs text-fg-2">{s.subc}</span>}
                  </span>
                  <span className="h-2 overflow-hidden rounded-e-sm"><span className="block h-full rounded-e-sm bg-chart-1" style={{ width: `${(c / max) * 100}%`, opacity: CREW_SUB[i] ? 0.55 : 1 }} /></span>
                  <span className="num w-5 text-end font-medium">{num(c, lang)}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={s.stops} meta={s.min(num(STOPS.reduce((a, b) => a + b.min, 0), lang))} icon={<PauseCircle />} flush>
            <ul>
              {STOPS.map((st, i) => (
                <li key={i} className="flex items-start gap-2 border-b border-line px-3 py-2 last:border-0">
                  <span className="num shrink-0 pt-px text-xs text-fg-2">{hm(st.from)}–{hm(st.to)}</span>
                  <span className="min-w-0 flex-1 text-[13px]">{s.stopText[i]}</span>
                  <Badge tone={st.tone}>{s.reasons[i]}</Badge>
                </li>
              ))}
            </ul>
            <p className="flex items-center gap-1.5 border-t border-line px-3 py-2 text-xs text-info"><Clock className="size-3.5" />{s.approval}</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
