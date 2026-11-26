import { Inbox, ShieldCheck } from 'lucide-react';
import { ApprovalTimeline, Avatar, Code, Panel, Progress, type StepState } from '@pax/ui';
import type { Lang } from '../../../content/types';
import { Glyph } from '../../Glyph';
import { day, money, num, pct } from '../fmt';

/* Approval record: a purchase request with its lines, budget check, the workflow timeline and the
   separation-of-duties rule. Synthetic data. */

export const crumb: Record<Lang, [string, string]> = {
  en: ['Approvals', 'PR-0412'],
  fa: ['تأییدها', 'PR-0412'],
  fr: ['Approbations', 'PR-0412'],
};

const LINES = [
  { qty: 10, unit: 1450 },
  { qty: 2, unit: 1250 },
  { qty: 10, unit: 140 },
];
const TOTAL = LINES.reduce((a, r) => a + r.qty * r.unit, 0); // 18,400
const BUDGET = 96000;
const USED = 61200;

const en = {
  kind: 'Purchase request',
  title: 'Laptops for new hires',
  approve: 'Approve',
  returnL: 'Return',
  fields: ['Requested by', 'Cost centre', 'Needed by', 'Project'],
  values: ['Sara M.', 'IT', '', 'None (company-level)'],
  lines: 'Lines',
  lineNames: ['Laptop 14", standard profile', 'Laptop 16", engineering profile', 'Docking station'],
  qty: 'Qty',
  unit: 'Unit price',
  amount: 'Amount',
  budget: 'IT budget 2026',
  budgetText: (used: string, req: string, left: string) => `${used} used · this request ${req} · ${left} left after approval`,
  approval: 'Approval',
  steps: [
    { title: 'Submitted', actor: 'Sara M. · Requester', comment: '' },
    { title: 'Department manager', actor: 'Omid R.', comment: 'Within the IT budget.' },
    { title: 'Finance review', actor: 'You', comment: '' },
    { title: 'Approval authority', actor: 'CFO · above €15,000', comment: '' },
  ],
  waitingYou: 'Waiting for you',
  next: 'Next',
  sod: 'Separation of duties: a requester cannot approve their own request, and each step is recorded in the audit trail.',
};
type Str = typeof en;

const fa: Str = {
  kind: 'درخواست خرید',
  title: 'لپ‌تاپ برای کارکنان جدید',
  approve: 'تأیید',
  returnL: 'برگشت',
  fields: ['درخواست‌کننده', 'مرکز هزینه', 'تاریخ نیاز', 'پروژه'],
  values: ['سارا م.', 'فناوری اطلاعات', '', 'ندارد (سطح شرکت)'],
  lines: 'اقلام',
  lineNames: ['لپ‌تاپ ۱۴ اینچ، پیکربندی استاندارد', 'لپ‌تاپ ۱۶ اینچ، پیکربندی مهندسی', 'داک‌استیشن'],
  qty: 'تعداد',
  unit: 'قیمت واحد',
  amount: 'مبلغ',
  budget: 'بودجه‌ی فناوری اطلاعات ۱۴۰۵',
  budgetText: (used, req, left) => `${used} مصرف‌شده · این درخواست ${req} · مانده پس از تأیید ${left}`,
  approval: 'گردش تأیید',
  steps: [
    { title: 'ارسال', actor: 'سارا م. · درخواست‌کننده', comment: '' },
    { title: 'مدیر واحد', actor: 'امید ر.', comment: 'در محدوده‌ی بودجه‌ی فناوری اطلاعات است.' },
    { title: 'بررسی مالی', actor: 'شما', comment: '' },
    { title: 'سقف اختیار', actor: 'مدیر مالی · بالای ۱۵٬۰۰۰ €', comment: '' },
  ],
  waitingYou: 'در انتظار شما',
  next: 'بعدی',
  sod: 'تفکیک وظایف: درخواست‌کننده نمی‌تواند درخواست خودش را تأیید کند و هر گام در سابقه‌ی ممیزی ثبت می‌شود.',
};

const fr: Str = {
  kind: 'Demande d’achat',
  title: 'Ordinateurs pour les nouvelles recrues',
  approve: 'Approuver',
  returnL: 'Renvoyer',
  fields: ['Demandeur', 'Centre de coût', 'Besoin le', 'Projet'],
  values: ['Sara M.', 'Informatique', '', 'Aucun (niveau société)'],
  lines: 'Lignes',
  lineNames: ['Portable 14", profil standard', 'Portable 16", profil ingénierie', 'Station d’accueil'],
  qty: 'Qté',
  unit: 'Prix unitaire',
  amount: 'Montant',
  budget: 'Budget informatique 2026',
  budgetText: (used, req, left) => `${used} consommés · cette demande ${req} · reste ${left} après approbation`,
  approval: 'Circuit d’approbation',
  steps: [
    { title: 'Soumise', actor: 'Sara M. · Demandeuse', comment: '' },
    { title: 'Responsable de service', actor: 'Omid R.', comment: 'Dans le budget informatique.' },
    { title: 'Contrôle financier', actor: 'Vous', comment: '' },
    { title: 'Niveau d’autorisation', actor: 'DAF · au-delà de 15 000 €', comment: '' },
  ],
  waitingYou: 'En attente de vous',
  next: 'Suivant',
  sod: 'Séparation des tâches : un demandeur ne peut pas approuver sa propre demande, et chaque étape est tracée dans le journal d’audit.',
};

const S: Record<Lang, Str> = { en, fa, fr };

const STATES: StepState[] = ['done', 'done', 'current', 'upcoming'];

export default function Screen({ lang }: { lang: Lang }) {
  const s = S[lang];
  const values = s.values.map((v, i) => (i === 2 ? day('2026-12-10', lang) : v));
  const when = [day('2026-11-24', lang), day('2026-11-25', lang), s.waitingYou, s.next];
  return (
    <div className="grid min-w-0 gap-3 lg:grid-cols-[1fr_1.1fr]">
      <div className="flex min-w-0 flex-col gap-3">
        <Panel flush>
          <div className="border-b border-line p-3">
            <p className="flex items-center gap-2 text-xs text-fg-2"><Glyph slug="procurement" className="size-3.5" />{s.kind} · <Code>PR-0412</Code></p>
            <p className="mt-1 text-lg font-semibold tracking-[-0.01em]">{s.title}</p>
            <p className="num mt-0.5 text-xl font-semibold">{money(TOTAL, lang)}</p>
            <div className="mt-3 flex gap-2">
              <span className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-sm font-medium text-on-accent">{s.approve}</span>
              <span className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm font-medium">{s.returnL}</span>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 p-3 text-sm">
            {s.fields.map((k, i) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-fg-2">{k}</dt>
                <dd className="mt-0.5 flex min-w-0 items-center gap-1.5">{i === 0 && <Avatar name={values[i]} size={18} />}<span className={i === 2 ? 'num truncate' : 'truncate'}>{values[i]}</span></dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title={s.lines} meta={num(LINES.length, lang)} flush>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="h-8 border-b border-line bg-surface-2 text-xs text-fg-2">
                <th className="px-3 text-start font-medium" />
                <th className="px-3 text-end font-medium">{s.qty}</th>
                <th className="hidden px-3 text-end font-medium sm:table-cell">{s.unit}</th>
                <th className="px-3 text-end font-medium">{s.amount}</th>
              </tr>
            </thead>
            <tbody>
              {LINES.map((r, i) => (
                <tr key={i} className="h-9 border-b border-line">
                  <td className="w-1/2 max-w-0 truncate px-3">{s.lineNames[i]}</td>
                  <td className="num px-3 text-end">{num(r.qty, lang)}</td>
                  <td className="num hidden px-3 text-end text-fg-2 sm:table-cell">{money(r.unit, lang)}</td>
                  <td className="num whitespace-nowrap px-3 text-end font-medium">{money(r.qty * r.unit, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3">
            <div className="mb-1.5 flex items-baseline gap-2 text-xs">
              <span className="font-medium">{s.budget}</span>
              <span className="num ms-auto text-fg-2">{pct(((USED + TOTAL) / BUDGET) * 100, lang, 0)}</span>
            </div>
            <Progress value={((USED + TOTAL) / BUDGET) * 100} tone="info" marker={(USED / BUDGET) * 100} />
            <p className="num mt-1.5 text-xs text-fg-2">{s.budgetText(money(USED, lang), money(TOTAL, lang), money(BUDGET - USED - TOTAL, lang))}</p>
          </div>
        </Panel>
      </div>
      <Panel title={s.approval} icon={<Inbox />}>
        <ApprovalTimeline
          steps={s.steps.map((st, i) => ({ title: st.title, actor: st.actor, when: when[i], state: STATES[i], comment: st.comment || undefined }))}
        />
        <p className="mt-3 flex items-start gap-2 rounded-md bg-info-soft px-2.5 py-2 text-xs text-info"><ShieldCheck className="mt-px size-3.5 shrink-0" />{s.sod}</p>
      </Panel>
    </div>
  );
}
