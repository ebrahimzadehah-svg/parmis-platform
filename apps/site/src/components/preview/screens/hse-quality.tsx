import { CircleCheck, CircleDashed, TriangleAlert } from 'lucide-react';
import { Avatar, Badge, Code, KpiTile, Panel, type Tone } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, num, pct } from '../fmt';

/* HSE & quality: safety KPIs, the inspection log across company locations and a project, and non-conformity
   reports with severity and corrective-action due dates. Synthetic data, reference date 2026-11-26. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['HSE & quality', 'Dashboard'],
  fa: ['HSE و کیفیت', 'داشبورد'],
  fr: ['HSE et qualité', 'Tableau de bord'],
};

const TODAY = '2026-11-26';
type Sev = 'major' | 'minor' | 'obs';
type NcrSt = 'open' | 'action' | 'investigation' | 'verification' | 'closed';
const SEV_TONE: Record<Sev, Tone> = { major: 'danger', minor: 'warning', obs: 'neutral' };
const ST_TONE: Record<NcrSt, Tone> = { open: 'danger', action: 'info', investigation: 'purple', verification: 'accent', closed: 'success' };

const NCRS: { no: string; sev: Sev; owner: string; due: string; st: NcrSt }[] = [
  { no: 'NCR-034', sev: 'major', owner: 'Paul D.', due: '2026-11-24', st: 'open' },
  { no: 'NCR-033', sev: 'minor', owner: 'Mina H.', due: '2026-12-03', st: 'action' },
  { no: 'NCR-032', sev: 'major', owner: 'Karim S.', due: '2026-12-08', st: 'investigation' },
  { no: 'NCR-031', sev: 'minor', owner: 'Julie R.', due: '2026-11-28', st: 'verification' },
  { no: 'NCR-029', sev: 'obs', owner: 'Paul D.', due: '2026-11-19', st: 'closed' },
];
const INSP: { date: string; findings: number | null }[] = [
  { date: '2026-11-26', findings: 0 },
  { date: '2026-11-26', findings: 1 },
  { date: '2026-11-25', findings: 0 },
  { date: '2026-11-25', findings: 2 },
  { date: '2026-11-28', findings: null },
];

const en = {
  title: 'HSE & quality',
  period: 'November',
  kObs: 'Observations (month)',
  kObsSub: (a: string, b: string) => `${a} positive · ${b} at-risk`,
  kAct: 'Open actions',
  kActSub: (n: string) => `${n} overdue`,
  kDays: 'Days since last recordable incident',
  kDaysSub: 'All locations',
  kInsp: 'Inspections completed',
  kInspSub: (p: string) => `${p} of plan`,
  ncr: 'Non-conformities',
  cols: ['No.', 'Description', 'Severity', 'Owner', 'Action due', 'Status'],
  ncrText: [
    'Torque wrench calibration certificates expired',
    'Gloves delivered in the wrong cut-resistance class',
    'Customer complaint: wrong labels on delivery SO-5512',
    'Training records missing, warehouse staff',
    'Superseded procedure still in use',
  ],
  owners: ['Paul D.', 'Mina H.', 'Karim S.', 'Julie R.', 'Paul D.'],
  sev: { major: 'Major', minor: 'Minor', obs: 'Observation' } as Record<Sev, string>,
  st: { open: 'Open', action: 'Corrective action', investigation: 'Root cause', verification: 'Verification', closed: 'Closed' } as Record<NcrSt, string>,
  overdue: 'overdue',
  insp: 'Inspections',
  inspNames: ['Fire extinguishers, monthly check', 'Forklift pre-use check', 'Workstation ergonomics', 'Scaffold inspection', 'First-aid kits'],
  inspLoc: ['Head office', 'Logistics centre', 'Head office, 3rd floor', 'North Depot Extension (demo)', 'Workshop'],
  passed: 'Passed',
  findings: (n: string) => `${n} finding(s)`,
  scheduled: 'Scheduled',
};
type Str = typeof en;

const fa: Str = {
  title: 'HSE و کیفیت',
  period: 'آبان',
  kObs: 'مشاهدات (این ماه)',
  kObsSub: (a, b) => `${a} مثبت · ${b} پرخطر`,
  kAct: 'اقدام‌های باز',
  kActSub: (n) => `${n} مورد سررسید گذشته`,
  kDays: 'روز از آخرین رویداد ثبت‌پذیر',
  kDaysSub: 'همه‌ی محل‌ها',
  kInsp: 'بازرسی‌های انجام‌شده',
  kInspSub: (p) => `${p} از برنامه`,
  ncr: 'عدم‌انطباق‌ها',
  cols: ['شماره', 'شرح', 'شدت', 'مسئول', 'مهلت اقدام', 'وضعیت'],
  ncrText: [
    'انقضای گواهی کالیبراسیون آچارهای گشتاورسنج',
    'تحویل دستکش با رده‌ی مقاومت برشی نادرست',
    'شکایت مشتری: برچسب نادرست در محموله‌ی SO-5512',
    'نبود سوابق آموزش کارکنان انبار',
    'استفاده از نسخه‌ی منسوخ دستورالعمل',
  ],
  owners: ['پل د.', 'مینا ه.', 'کریم س.', 'ژولی ر.', 'پل د.'],
  sev: { major: 'عمده', minor: 'جزئی', obs: 'مشاهده' },
  st: { open: 'باز', action: 'اقدام اصلاحی', investigation: 'ریشه‌یابی', verification: 'راستی‌آزمایی', closed: 'بسته' },
  overdue: 'گذشته',
  insp: 'بازرسی‌ها',
  inspNames: ['کپسول‌های آتش‌نشانی، بازدید ماهانه', 'بازدید پیش از کار لیفتراک', 'ارگونومی ایستگاه‌های کار', 'بازرسی داربست', 'جعبه‌های کمک‌های اولیه'],
  inspLoc: ['دفتر مرکزی', 'مرکز لجستیک', 'دفتر مرکزی، طبقه‌ی ۳', 'توسعه‌ی انبار شمالی (نمونه)', 'کارگاه تعمیرات'],
  passed: 'قبول',
  findings: (n) => `${n} یافته`,
  scheduled: 'برنامه‌ریزی‌شده',
};

const fr: Str = {
  title: 'HSE et qualité',
  period: 'novembre',
  kObs: 'Observations (mois)',
  kObsSub: (a, b) => `${a} positives · ${b} à risque`,
  kAct: 'Actions ouvertes',
  kActSub: (n) => `${n} en retard`,
  kDays: 'Jours sans accident déclarable',
  kDaysSub: 'Tous les sites',
  kInsp: 'Inspections réalisées',
  kInspSub: (p) => `${p} du plan`,
  ncr: 'Non-conformités',
  cols: ['N°', 'Description', 'Gravité', 'Responsable', 'Échéance', 'Statut'],
  ncrText: [
    'Certificats d’étalonnage des clés dynamométriques expirés',
    'Gants livrés dans une mauvaise classe de résistance à la coupure',
    'Réclamation client : étiquetage erroné, livraison SO-5512',
    'Attestations de formation manquantes, équipe entrepôt',
    'Procédure périmée encore utilisée',
  ],
  owners: ['Paul D.', 'Mina H.', 'Karim S.', 'Julie R.', 'Paul D.'],
  sev: { major: 'Majeure', minor: 'Mineure', obs: 'Observation' },
  st: { open: 'Ouverte', action: 'Action corrective', investigation: 'Analyse des causes', verification: 'Vérification', closed: 'Close' },
  overdue: 'en retard',
  insp: 'Inspections',
  inspNames: ['Extincteurs, contrôle mensuel', 'Chariot élévateur, contrôle avant usage', 'Ergonomie des postes de travail', 'Inspection des échafaudages', 'Trousses de premiers secours'],
  inspLoc: ['Siège', 'Plateforme logistique', 'Siège, 3e étage', 'Extension dépôt Nord (démo)', 'Atelier'],
  passed: 'Conforme',
  findings: (n) => `${n} constat(s)`,
  scheduled: 'Planifiée',
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="hse-quality" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="text-sm text-fg-2">{s.period}</span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiTile label={s.kObs} value={num(14, lang)} sub={s.kObsSub(num(9, lang), num(5, lang))} />
        <KpiTile label={s.kAct} value={num(7, lang)} sub={s.kActSub(num(3, lang))} tone="warning" icon={<TriangleAlert className="size-3.5" />} />
        <KpiTile label={s.kDays} value={num(212, lang)} sub={s.kDaysSub} tone="success" />
        <KpiTile label={s.kInsp} value={<span dir="ltr">{`${num(23, lang)} / ${num(26, lang)}`}</span>} sub={s.kInspSub(pct(88, lang, 0))} />
      </div>
      <div className="grid gap-3 xl:grid-cols-[1.55fr_1fr]">
        <Panel title={s.ncr} meta={num(NCRS.length, lang)} flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[0]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium sm:table-cell">{s.cols[1]}</th>
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[2]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium xl:table-cell">{s.cols[3]}</th>
                <th className="px-2 sm:px-3 text-start font-medium">{s.cols[4]}</th>
                <th className="hidden px-2 sm:px-3 text-start font-medium md:table-cell">{s.cols[5]}</th>
              </tr>
            </thead>
            <tbody>
              {NCRS.map((n, i) => {
                const late = n.st !== 'closed' && n.due < TODAY;
                return (
                  <tr key={n.no} className="h-10 border-b border-line last:border-0">
                    <td className="px-2 sm:px-3"><Code className="font-medium">{n.no}</Code></td>
                    <td className="hidden max-w-0 truncate px-2 sm:px-3 sm:table-cell sm:w-[40%]">{s.ncrText[i]}</td>
                    <td className="px-2 sm:px-3"><Badge tone={SEV_TONE[n.sev]}>{s.sev[n.sev]}</Badge></td>
                    <td className="hidden whitespace-nowrap px-2 sm:px-3 xl:table-cell"><span className="inline-flex items-center gap-1.5"><Avatar name={s.owners[i]} seed={n.owner} size={18} />{s.owners[i]}</span></td>
                    <td className={`num whitespace-nowrap px-2 sm:px-3 ${late ? 'font-medium text-danger' : n.st === 'closed' ? 'text-fg-3' : ''}`}>
                      {day(n.due, lang)}{late && <span className="ms-1 hidden text-2xs sm:inline">{s.overdue}</span>}
                    </td>
                    <td className="hidden px-2 sm:px-3 md:table-cell"><Badge tone={ST_TONE[n.st]} variant="plain">{s.st[n.st]}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
        <Panel title={s.insp} meta={num(INSP.length, lang)} flush>
          <ul>
            {INSP.map((it, i) => {
              const tone: Tone = it.findings === null ? 'neutral' : it.findings === 0 ? 'success' : 'warning';
              const Icon = it.findings === null ? CircleDashed : it.findings === 0 ? CircleCheck : TriangleAlert;
              return (
                <li key={i} className="flex items-center gap-2.5 border-b border-line px-3 py-1.5 last:border-0">
                  <Icon className={`size-4 shrink-0 ${tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-fg-3'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{s.inspNames[i]}</span>
                    <span className="block truncate text-xs text-fg-2">{s.inspLoc[i]}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <Badge tone={tone}>{it.findings === null ? s.scheduled : it.findings === 0 ? s.passed : s.findings(num(it.findings, lang))}</Badge>
                    <span className="num text-2xs text-fg-2">{day(it.date, lang)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
