import { Banknote } from 'lucide-react';
import { ApprovalTimeline, Badge, Code, KpiTile, Panel, Progress, type StepState } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, money, pct } from '../fmt';

/* Subcontracts: a subcontractor statement as a ledger — work done, variations, deductions (retention, advance
   recovery, back-charge) and the net payable — with the payment request status. Amounts are derived so the ledger
   adds up (net = Finance voucher V-1179). Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Subcontracts', 'Statements'],
  fa: ['پیمانکاران جزء', 'صورت‌وضعیت‌ها'],
  fr: ['Sous-traitance', 'Situations'],
};

const VALUE = 640000;
const CUM = 412000;
const PREV = 330000;
const VO = 4500;
const GROSS = CUM - PREV + VO; // 86,500
const RET = GROSS * 0.1;
const ADV = GROSS * 0.12;
const BACK = 3270;
const NET = GROSS - RET - ADV - BACK; // 64,200
const ADV_PAID = 64000;
const ADV_LEFT = ADV_PAID - (PREV * 0.12 + ADV);
const RET_HELD = (CUM + VO) * 0.1;

type Kind = 'line' | 'sub' | 'total';
const LEDGER: { kind: Kind; amount: number; ref?: string }[] = [
  { kind: 'line', amount: CUM },
  { kind: 'line', amount: -PREV },
  { kind: 'sub', amount: CUM - PREV },
  { kind: 'line', amount: VO, ref: 'VO-03' },
  { kind: 'sub', amount: GROSS },
  { kind: 'line', amount: -RET },
  { kind: 'line', amount: -ADV },
  { kind: 'line', amount: -BACK, ref: 'BC-012' },
  { kind: 'total', amount: NET },
];
const STATES: StepState[] = ['done', 'done', 'done', 'current', 'upcoming'];

const en = {
  title: 'Statement No. 7',
  sub: 'SC-0087 · Sample Steel Works · steel erection package',
  status: 'Payment request in approval',
  kValue: 'Subcontract value',
  kValueSub: 'incl. approved variations',
  kDone: 'Work done to date',
  kRet: 'Retention held',
  kRetSub: '10% · released at handover',
  kAdv: 'Advance balance',
  kAdvSub: (p: string) => `of ${p} paid`,
  ledger: 'Statement ledger',
  period: 'November',
  lines: [
    'Work done to date (cumulative)',
    'Less previous statements (1–6)',
    'Work done this period',
    'Approved variation',
    'Gross this statement',
    'Retention (10%)',
    'Advance recovery (12%)',
    'Back-charge: crane hire 18–20 Nov',
    'Net payable',
  ],
  flow: 'Payment request',
  steps: [
    { title: 'Statement received', actor: 'Sample Steel Works', comment: '' },
    { title: 'Measured and checked', actor: 'Daniel K. · Site engineer', comment: '' },
    { title: 'Approved', actor: 'Leila N. · Project manager', comment: 'Back-charge agreed with the subcontractor.' },
    { title: 'Payment request PRQ-0144', actor: 'Finance', comment: '' },
    { title: 'Payment', actor: 'Weekly payment run', comment: '' },
  ],
  inApproval: 'In approval',
  voucher: 'Voucher created in Finance',
  auto: 'Auto',
};
type Str = typeof en;

const fa: Str = {
  title: 'صورت‌وضعیت شماره‌ی ۷',
  sub: 'SC-0087 · شرکت نمونه‌ی سازه‌ی فلزی · بسته‌ی نصب اسکلت',
  status: 'درخواست پرداخت در تأیید',
  kValue: 'مبلغ قرارداد جزء',
  kValueSub: 'با احتساب تغییرات تأییدشده',
  kDone: 'کار انجام‌شده تا امروز',
  kRet: 'سپرده‌ی کسرشده',
  kRetSub: '۱۰٪ · آزادسازی در تحویل',
  kAdv: 'مانده‌ی پیش‌پرداخت',
  kAdvSub: (p) => `از ${p} پرداخت‌شده`,
  ledger: 'دفتر صورت‌وضعیت',
  period: 'آبان',
  lines: [
    'کار انجام‌شده تا امروز (تجمعی)',
    'کسر صورت‌وضعیت‌های قبلی (۱ تا ۶)',
    'کار انجام‌شده در این دوره',
    'کار اضافه‌ی تأییدشده',
    'ناخالص این صورت‌وضعیت',
    'سپرده‌ی حسن انجام کار (۱۰٪)',
    'کسر پیش‌پرداخت (۱۲٪)',
    'کسورات: اجاره‌ی جرثقیل ۲۷ تا ۲۹ آبان',
    'خالص قابل پرداخت',
  ],
  flow: 'درخواست پرداخت',
  steps: [
    { title: 'دریافت صورت‌وضعیت', actor: 'شرکت نمونه‌ی سازه‌ی فلزی', comment: '' },
    { title: 'متره و کنترل', actor: 'دانیال ک. · مهندس کارگاه', comment: '' },
    { title: 'تأیید', actor: 'لیلا ن. · مدیر پروژه', comment: 'کسر اجاره‌ی جرثقیل با پیمانکار توافق شد.' },
    { title: 'درخواست پرداخت PRQ-0144', actor: 'مالی', comment: '' },
    { title: 'پرداخت', actor: 'نوبت پرداخت هفتگی', comment: '' },
  ],
  inApproval: 'در تأیید',
  voucher: 'سند در مالی ساخته شد',
  auto: 'خودکار',
};

const fr: Str = {
  title: 'Situation n° 7',
  sub: 'SC-0087 · Sample Steel Works · lot montage charpente',
  status: 'Demande de paiement en approbation',
  kValue: 'Montant du sous-traité',
  kValueSub: 'avenants approuvés inclus',
  kDone: 'Travaux exécutés à date',
  kRet: 'Retenue de garantie',
  kRetSub: '10 % · libérée à la réception',
  kAdv: 'Solde de l’avance',
  kAdvSub: (p) => `sur ${p} versés`,
  ledger: 'Décompte de la situation',
  period: 'novembre',
  lines: [
    'Travaux exécutés à date (cumul)',
    'Moins situations précédentes (1 à 6)',
    'Travaux de la période',
    'Avenant approuvé',
    'Montant brut de la situation',
    'Retenue de garantie (10 %)',
    'Remboursement de l’avance (12 %)',
    'Refacturation : location de grue 18–20 nov.',
    'Net à payer',
  ],
  flow: 'Demande de paiement',
  steps: [
    { title: 'Situation reçue', actor: 'Sample Steel Works', comment: '' },
    { title: 'Métré et contrôle', actor: 'Daniel K. · Ingénieur travaux', comment: '' },
    { title: 'Approuvée', actor: 'Leila N. · Cheffe de projet', comment: 'Refacturation convenue avec le sous-traitant.' },
    { title: 'Demande de paiement PRQ-0144', actor: 'Finance', comment: '' },
    { title: 'Paiement', actor: 'Campagne de paiement hebdomadaire', comment: '' },
  ],
  inApproval: 'En approbation',
  voucher: 'Pièce créée en Finance',
  auto: 'Auto',
};

const S: Record<Lang, Str> = { en, fa, fr };

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const sgn = (n: number) => <span dir="ltr">{n < 0 ? `−${money(-n, lang)}` : money(n, lang)}</span>;
  const when = [day('2026-11-20', lang), day('2026-11-22', lang), day('2026-11-24', lang), s.inApproval, day('2026-12-04', lang)];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug="subcontracts" /></span>
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{s.title}</h3>
        <span className="text-sm text-fg-2">{s.period}</span>
        <Badge tone="info" className="ms-auto max-sm:hidden">{s.status}</Badge>
        <p className="w-full truncate text-xs text-fg-2">{s.sub}</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiTile label={s.kValue} value={money(VALUE + VO, lang)} sub={s.kValueSub} />
        <KpiTile
          label={s.kDone}
          value={money(CUM, lang)}
          sub={<span className="flex items-center gap-2"><Progress value={(CUM / VALUE) * 100} className="w-12" />{pct((CUM / VALUE) * 100, lang, 0)}</span>}
        />
        <KpiTile label={s.kRet} value={money(RET_HELD, lang)} sub={s.kRetSub} />
        <KpiTile label={s.kAdv} value={money(ADV_LEFT, lang)} sub={s.kAdvSub(money(ADV_PAID, lang))} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
        <Panel title={s.ledger} meta={<Code>SS-0087-07</Code>} flush>
          <dl className="text-[13px]">
            {LEDGER.map((r, i) => (
              <div
                key={i}
                className={`flex min-h-8 items-center gap-2 px-3 ${r.kind === 'line' ? '' : 'border-t border-line font-semibold'} ${r.kind === 'total' ? 'min-h-10 bg-surface-2 text-sm' : ''}`}
              >
                <dt className={`min-w-0 flex-1 truncate ${r.kind === 'line' && r.amount < 0 ? 'text-fg-2' : ''}`}>
                  {s.lines[i]}
                  {r.ref && <Code className="ms-1.5 text-xs font-normal text-fg-2">{r.ref}</Code>}
                </dt>
                <dd className={`num whitespace-nowrap ${r.kind === 'line' && r.amount < 0 ? 'text-fg-2' : ''}`}>{sgn(r.amount)}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title={s.flow} icon={<Banknote />}>
          <ApprovalTimeline steps={s.steps.map((st, i) => ({ title: st.title, actor: st.actor, state: STATES[i], when: when[i], comment: st.comment || undefined }))} />
          <p className="mt-3 flex flex-wrap items-center gap-1.5 rounded-md bg-surface-2 px-2.5 py-2 text-xs">
            <Glyph slug="finance" className="size-3.5 text-fg-2" />{s.voucher} <Code className="font-medium">V-1179</Code>
            <span className="rounded-sm bg-accent-soft px-1 text-2xs font-medium text-accent-text">{s.auto}</span>
            <span className="num ms-auto font-medium">{money(NET, lang)}</span>
          </p>
        </Panel>
      </div>
    </div>
  );
}
