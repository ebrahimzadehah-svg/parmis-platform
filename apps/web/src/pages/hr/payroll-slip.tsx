/* The payslip (ADR-097 P-07; F-13-payroll.md §7.3 "Payslip" and "WhyPanel"): the net in large figures with the amount
   in words, then earnings, deductions and what the employer pays, each line with its "why" (the calculation with its
   inputs and the rules with their LEGAL-REGISTER id and status). A slip built on a rule without an official text says
   so. Printed on the shared PAX layout (letterhead of the employer, A4) in the reader's language. */
import { useState } from 'react';
import { ChevronDown, Printer, Receipt } from 'lucide-react';
import { amountInWords } from '@pax/domain';
import { Badge, Button, EmptyState, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { periodLabel } from '@/lib/period';
import { PrintDocument } from '@/lib/print';
import { Loaded, PageHeader } from '../common';

type L3 = Record<string, string>;
interface Line { code: string; kind: 'earning' | 'deduction' | 'employer' | 'accrual'; label: L3; amount: string; segment: { from: string; to: string } | null; why: { formula: string; inputs: Record<string, string>; rules: { key: string; lr: string | null; status: string; value: string }[] } }
interface Slip {
  id: string; name: string; employeeId: string; released: boolean;
  run: { id: string; legalEntityId: string; period: string; kind: 'monthly' | 'eidi'; state: string; rules: { key: string; version: number }; engine: string };
  result: { lines: Line[]; totals: Record<string, string>; days: { month: number; wage: number }; ytd: { taxable: string; tax: string; months: number }; workshopCode: string | null; insuranceNo: string | null; contractRef: string | null };
}

export function SlipView({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const P = t.payroll;
  const r = useResource((signal) => api<Slip>('GET', `/hr/payroll/slips/${id}`, { signal }), [id], ['payroll']);
  return (
    <Loaded r={r}>{(s) => {
      const lines = s.result.lines.filter((l) => l.kind !== 'accrual');
      const draft = lines.some((l) => l.why.rules.some((u) => u.status === 'draft'));
      const words = amountInWords(s.result.totals.net!, 'IRR', lang);
      const title = `${P.slip.title} · ${periodLabel(s.run.period, lang, fmt.num)}`;
      const groups: { key: string; label: string; kinds: Line['kind'][] }[] = [
        { key: 'earning', label: P.slip.earnings, kinds: ['earning'] }, { key: 'deduction', label: P.slip.deductions, kinds: ['deduction'] }, { key: 'employer', label: P.slip.employer, kinds: ['employer'] },
      ];
      return (
        <>
          <PageHeader title={title} sub={s.name}>
            <Button size="sm" variant="secondary" onClick={() => window.print()} data-print-slip><Printer className="size-3.5" />{P.slip.print}</Button>
          </PageHeader>
          {!s.released && <p className="mb-3 rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 text-sm text-warning" data-not-released>{P.slip.notReleased}</p>}
          <PrintDocument title={P.slip.title} subtitle={periodLabel(s.run.period, lang, fmt.num)} entityId={s.run.legalEntityId} onScreen paper={false} reference={`${s.run.period} · ${s.name}`}
            meta={[
              { label: P.inputs.employee, value: s.name },
              { label: P.period, value: periodLabel(s.run.period, lang, fmt.num) },
              { label: P.days, value: fmt.num(s.result.days.wage) },
              { label: P.slip.workshop, value: s.result.workshopCode, ltr: true },
              { label: P.slip.insuranceNo, value: s.result.insuranceNo, ltr: true },
            ]}>
            <div data-payslip={s.id}>
              {draft && <p className="mb-3"><span data-draft-badge><Badge tone="warning">{P.slip.draft}</Badge></span></p>}
              <section className="pax-keep mb-4 rounded-xl border border-line p-4" aria-label={P.net}>
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-fg-2 print:text-neutral-600">{P.net}</p>
                <p className="num mt-1 text-[28px] font-bold leading-tight" data-slip-net-big>{fmt.dec(s.result.totals.net!)} <span className="text-sm font-medium text-fg-2">{lang === 'fa' ? 'ریال' : 'IRR'}</span></p>
                {words && <p className="mt-1 text-sm text-fg-2 print:text-neutral-700">{P.slip.inWords}: {words}</p>}
              </section>
              <div className="grid gap-4 md:grid-cols-2">
                {groups.map((g) => {
                  const ls = lines.filter((l) => g.kinds.includes(l.kind));
                  if (!ls.length) return null;
                  const total = ls.reduce((a, l) => a + Number(l.amount), 0);
                  return (
                    <section key={g.key} className={cn('pax-keep rounded-xl border border-line', g.key === 'employer' && 'md:col-span-2')} data-slip-group={g.key}>
                      <h3 className="flex justify-between border-b border-line bg-surface-2 px-3 py-2 text-sm font-semibold print:bg-neutral-100"><span>{g.label}</span><span className="num">{fmt.num(total)}</span></h3>
                      <ul className="divide-y divide-line">{ls.map((l, i) => <SlipLine key={`${l.code}-${i}`} l={l} />)}</ul>
                    </section>
                  );
                })}
              </div>
              {s.run.kind === 'monthly' && (
                <p className="mt-3 text-xs text-fg-2 print:text-neutral-700" data-slip-ytd>{P.slip.ytd}: {fmt.dec(s.result.ytd.taxable)} · {P.tax}: {fmt.dec(s.result.ytd.tax)} · {fill(P.frozen, { k: s.run.rules.key, v: String(s.run.rules.version), e: s.run.engine })}</p>
              )}
            </div>
          </PrintDocument>
        </>
      );
    }}</Loaded>
  );
}

function SlipLine({ l }: { l: Line }) {
  const { t, fmt, lang } = useT();
  const P = t.payroll;
  const [open, setOpen] = useState(false);
  const statusLabel = (st: string) => (P.slip.status as Record<string, string>)[st] ?? st;
  return (
    <li className="px-3 py-2 text-sm" data-slip-line={l.code}>
      <div className="flex items-center gap-2">
        <span className="flex-1">{l.label[lang] ?? l.label.en}{l.segment && <span className="ms-1 text-2xs text-fg-3">({fill(P.slip.segment, { a: fmt.date(l.segment.from), b: fmt.date(l.segment.to) })})</span>}</span>
        <span className="num font-semibold">{fmt.dec(l.amount)}</span>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex min-h-6 items-center gap-0.5 rounded-md px-1.5 text-2xs font-semibold text-accent-text hover:bg-accent-soft print:hidden" data-why={l.code}>
          {P.slip.why}<ChevronDown className={cn('size-3 transition-transform', open && 'rotate-180')} />
        </button>
      </div>
      {open && (
        <div className="mt-2 rounded-lg bg-surface-2 p-2 text-xs" data-why-panel={l.code}>
          <p><span className="font-semibold">{P.slip.formula}: </span><span className="num" dir="ltr">{l.why.formula.replace(/\d{4,}/g, (m) => Number(m).toLocaleString('en'))}</span></p>
          {Object.keys(l.why.inputs).length > 0 && <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3" data-why-inputs>{Object.entries(l.why.inputs).map(([k, v]) => <div key={k} className="contents"><dt className="text-fg-3">{k}</dt><dd className="num" dir="ltr">{/^-?\d+(\.\d+)?$/.test(v) ? fmt.dec(v) : v}</dd></div>)}</dl>}
          {l.why.rules.length > 0 && <ul className="mt-1 flex flex-col gap-0.5">{l.why.rules.map((u) => (
            <li key={u.key} data-why-rule={u.key}><span className="font-semibold">{P.slip.rules}: </span><span dir="ltr">{u.key}</span>{u.lr && <span dir="ltr"> · {u.lr}</span>} · <Badge tone={u.status === 'draft' ? 'warning' : u.status === 'company' ? 'info' : 'success'}>{statusLabel(u.status)}</Badge></li>))}</ul>}
        </div>
      )}
    </li>
  );
}

export function MySlipsPanel() {
  const { t, fmt, lang } = useT();
  const P = t.payroll;
  const r = useResource((signal) => api<{ items: { id: string; period: string; kind: 'monthly' | 'eidi'; net: string }[] }>('GET', '/hr/payroll/slips/mine', { signal }), [], ['payroll']);
  return (
    <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={P.nav.mine} hint={P.slip.mineEmpty} icon={<Receipt />} /> : (
      <Panel title={P.nav.mine} icon={<Receipt className="size-4" />} kind="money" flush>
        <ul className="divide-y divide-line" data-my-slips>{d.items.map((x) => (
          <li key={x.id}><button type="button" onClick={() => navigate(`/payroll/slip/${x.id}`)} className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-start hover:bg-surface-2" data-my-slip={x.period}>
            <span className="flex-1 font-semibold">{periodLabel(x.period, lang, fmt.num)} · {P.kind[x.kind]}</span>
            <span className="num text-lg font-bold">{fmt.dec(x.net)}</span>
          </button></li>))}</ul>
      </Panel>
    )}</Loaded>
  );
}
