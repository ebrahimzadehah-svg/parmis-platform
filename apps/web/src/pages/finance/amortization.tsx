/* Prepaid expenses and deferred income spread over the book's periods, step F-4c (ADR-069): the schedules with what is
   booked and what remains, a new schedule (its per-period amounts shown as the server computes them), and booking
   every due period through a date (one draft voucher per period; a closed period is reported, never booked). */
import { Fragment, useState } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Panel } from '@pax/ui';
import { amortizationPlan } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

interface Sched { id: string; kind: 'expense' | 'income'; description: string; total: string; periods: number; startDate: string; balanceAccount: string; resultAccount: string; bookedPeriods: number; booked: string; remaining: string; lines: { idx: number; periodEnd: string; amount: string; voucherId: string }[] }
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

export function AmortizationView({ e }: { e: { id: string; book: { standard: 'ir' | 'fr'; decimals: number } | null } }) {
  const { t, fmt } = useT();
  const A = t.amortization;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: Sched[]; can: { write: boolean } }>('GET', `/finance/entities/${e.id}/amortizations`, { signal }), [e.id], ['finance']);
  const [adding, setAdding] = useState(false);
  const [through, setThrough] = useState(today());
  const [open, setOpen] = useState<string | null>(null);
  const book = async () => {
    try { const x = await api<{ booked: number; closed: number; waiting: number }>('POST', `/finance/entities/${e.id}/amortizations/book`, { body: { through } }); invalidate('finance'); toast(fill(A.bookedToast, { n: fmt.num(x.booked), c: fmt.num(x.closed) }), x.closed ? 'danger' : undefined); }
    catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  return (
    <Panel flush title={A.title} icon={<CalendarClock className="size-4" />} actions={r.data?.can.write ? <div className="flex items-center gap-2">
      <input type="date" aria-label={A.through} className={field} value={through} onChange={(x) => x.target.value && setThrough(x.target.value)} dir="ltr" />
      <Button size="sm" variant="secondary" onClick={() => void book()} data-book-amortization>{A.book}</Button>
      <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-amortization><Plus className="size-3.5" />{A.add}</Button>
    </div> : undefined}>
      <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{A.hint}</p>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={A.none} /> : (
        <table className="w-full text-sm" data-amortizations>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{A.description}</th><th>{A.kind}</th><th>{A.total}</th><th>{A.progress}</th><th>{A.remaining}</th><th>{A.accounts}</th></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((x) => (<Fragment key={x.id}>
            <tr className="cursor-pointer [&>td]:px-3 [&>td]:py-1.5 hover:bg-surface-2/60" onClick={() => setOpen(open === x.id ? null : x.id)} data-amortization-row={x.description}>
              <td>{x.description}<div className="text-2xs text-fg-3">{fmt.date(x.startDate)}</div></td><td><Badge tone={x.kind === 'expense' ? 'info' : 'success'}>{A.kinds[x.kind]}</Badge></td>
              <td className="num">{fmt.num(Number(x.total))}</td><td className="num" data-progress>{fmt.num(x.bookedPeriods)} / {fmt.num(x.periods)}</td><td className="num">{fmt.num(Number(x.remaining))}</td>
              <td className="num text-xs">{x.balanceAccount} → {x.resultAccount}</td>
            </tr>
            {open === x.id && <tr><td colSpan={6} className="bg-surface-2 px-3 py-2"><ul className="space-y-0.5 text-xs">{x.lines.length === 0 ? <li className="text-fg-3">{A.nothingBooked}</li> : x.lines.map((l) => <li key={l.idx}>{fmt.num(l.idx + 1)}{fmt.sep}{fmt.date(l.periodEnd)}{fmt.sep}{fmt.num(Number(l.amount))}{fmt.sep}<button type="button" className="text-accent-text hover:underline" onClick={(z) => { z.stopPropagation(); navigate(`/finance/voucher/${l.voucherId}`); }}>{A.voucher}</button></li>)}</ul></td></tr>}
          </Fragment>))}</tbody>
        </table>
      )}</Loaded>
      {adding && e.book && <NewDialog le={e.id} std={e.book.standard} decimals={e.book.decimals} onClose={() => setAdding(false)} />}
    </Panel>
  );
}

function NewDialog({ le, std, decimals, onClose }: { le: string; std: 'ir' | 'fr'; decimals: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const A = t.amortization;
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [description, setDescription] = useState(''); const [total, setTotal] = useState(''); const [periods, setPeriods] = useState('12'); const [start, setStart] = useState(today());
  const [bal, setBal] = useState(std === 'ir' ? '111504' : '486000'); const [res, setRes] = useState(std === 'ir' ? '611109' : '616000'); const [detail, setDetail] = useState('');
  const n = Number(periods); const tot = clean(total);
  const plan = Number(tot) > 0 && n >= 2 && n <= 120 ? amortizationPlan(tot, n, decimals) : [];
  const ok = description.trim().length >= 3 && plan.length > 0 && /^\d{2,20}$/.test(bal) && /^\d{2,20}$/.test(res);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={A.add} description={A.addHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/amortizations`, { body: { kind, description: description.trim(), total: tot, periods: n, startDate: start, balanceAccount: bal, resultAccount: res, details: [detail.trim() || null] } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={A.kind} value={kind} onChange={(v) => { setKind(v as typeof kind); if (std === 'ir') { setBal(v === 'income' ? '211209' : '111504'); setRes(v === 'income' ? '411003' : '611109'); } }} options={[{ value: 'expense', label: A.kinds.expense }, { value: 'income', label: A.kinds.income }]} />
        <TextField label={A.description} value={description} onChange={setDescription} />
        <TextField label={A.total} value={total} onChange={setTotal} inputMode="numeric" dir="ltr" />
        <TextField label={A.periodsLabel} value={periods} onChange={setPeriods} inputMode="numeric" dir="ltr" />
        <label className="grid gap-1 text-sm">{A.start}<input type="date" className={field} value={start} onChange={(x) => setStart(x.target.value)} aria-label={A.start} dir="ltr" /></label>
        <TextField label={A.detail} value={detail} onChange={setDetail} dir="ltr" />
        <TextField label={kind === 'expense' ? A.prepaidAccount : A.deferredAccount} value={bal} onChange={setBal} inputMode="numeric" dir="ltr" />
        <TextField label={kind === 'expense' ? A.expenseAccount : A.revenueAccount} value={res} onChange={setRes} inputMode="numeric" dir="ltr" />
      </div>
      {plan.length > 0 && <p className="text-xs text-fg-2" data-plan>{fill(A.planText, { n: fmt.num(plan.length - 1), a: fmt.num(Number(plan[0])), l: fmt.num(Number(plan.at(-1))) })}</p>}
    </FormDialog>
  );
}
