/* Closing a fiscal year and opening the next, step F-6a (ADR-071): what is still missing (open periods, vouchers not
   posted), the year's result, the vouchers the preparation wrote with their states, and the three acts: prepare,
   withdraw (before any is posted) and close the year (final, confirmed). */
import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import { Badge, Button } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, errorText, useToast } from '@/lib/ui';

interface Status { year: number; state: 'open' | 'closed'; openPeriods: number; waiting: number; prepared: boolean; vouchers: { id: string; part: 'result' | 'closing' | 'opening'; state: string; date: string; number: number | null }[]; plan: { result: string; resultLines: number; closingLines: number; balanced: boolean }; can: { manage: boolean } }

export function YearClosing({ le, yearId }: { le: string; yearId: string }) {
  const { t, fmt } = useT();
  const Y = t.yearEnd;
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const r = useResource((signal) => api<Status>('GET', `/finance/entities/${le}/years/${yearId}/closing`, { signal }), [le, yearId], ['finance']);
  const act = async (what: 'prepare' | 'withdraw' | 'close') => {
    try { await api('POST', `/finance/entities/${le}/years/${yearId}/closing/${what}`); invalidate('finance'); toast(Y.done[what]); }
    catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  const d = r.data;
  if (!d) return null;
  if (d.state === 'closed') return <div className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-xs" data-year-closing="closed"><Badge tone="neutral">{Y.closed}</Badge>{d.vouchers.map((v) => <button key={v.id} type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${v.id}`)}>{Y.parts[v.part]}</button>)}</div>;
  const result = Number(d.plan.result);
  const allPosted = d.vouchers.filter((v) => v.part !== 'opening').every((v) => v.state === 'posted');
  const anyPosted = d.vouchers.some((v) => v.state === 'posted');
  return (
    <div className="mt-3 grid gap-2 border-t border-line pt-3 text-xs" data-year-closing="open">
      <div className="flex flex-wrap items-center gap-2 font-medium"><CalendarCheck className="size-4" />{Y.title}
        <span className="text-fg-2" data-year-result>{result >= 0 ? fill(Y.profit, { a: fmt.num(result) }) : fill(Y.loss, { a: fmt.num(-result) })}</span>
      </div>
      {!d.prepared && <ul className="list-disc ps-5 text-fg-2" data-year-missing>
        <li className={d.openPeriods ? 'text-warning' : 'text-success'}>{d.openPeriods ? fill(Y.openPeriods, { n: fmt.num(d.openPeriods) }) : Y.periodsClosed}</li>
        <li className={d.waiting ? 'text-warning' : 'text-success'}>{d.waiting ? fill(Y.waiting, { n: fmt.num(d.waiting) }) : Y.allPosted}</li>
        {!d.plan.balanced && <li className="text-danger">{Y.unbalanced}</li>}
      </ul>}
      {d.prepared && <ul className="grid gap-1" data-year-vouchers>{d.vouchers.map((v) => (
        <li key={v.id} className="flex items-center gap-2" data-year-voucher={v.part}>
          <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${v.id}`)}>{Y.parts[v.part]}</button>
          <span className="text-fg-3">{fmt.date(v.date)}</span>
          <Badge tone={v.state === 'posted' ? 'success' : 'info'}>{(t.finance.states as Record<string, string>)[v.state] ?? v.state}</Badge>
        </li>))}
        <li className="text-fg-2">{allPosted ? Y.readyToClose : Y.postThem}</li>
      </ul>}
      {d.can.manage && <div className="flex flex-wrap gap-2">
        {!d.prepared && <Button size="sm" variant="secondary" disabled={!!d.openPeriods || !!d.waiting || !d.plan.balanced} onClick={() => void act('prepare')} data-prepare-closing>{Y.prepare}</Button>}
        {d.prepared && !anyPosted && <Button size="sm" variant="ghost" onClick={() => void act('withdraw')} data-withdraw-closing>{Y.withdraw}</Button>}
        {d.prepared && allPosted && <Button size="sm" variant="primary" onClick={() => setConfirm(true)} data-close-year>{Y.close}</Button>}
      </div>}
      {confirm && <FormDialog open onOpenChange={(o) => { if (!o) setConfirm(false); }} title={fill(Y.confirmTitle, { y: String(d.year) })} description={Y.confirmText} submitLabel={Y.close} canSubmit onSubmit={async () => { await api('POST', `/finance/entities/${le}/years/${yearId}/closing/close`); invalidate('finance'); setConfirm(false); toast(Y.done.close); }}><span /></FormDialog>}
    </div>
  );
}
