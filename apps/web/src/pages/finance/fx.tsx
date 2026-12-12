/* Exchange rates and the revaluation of foreign-currency accounts, step F-6b (ADR-072): the rates entered (by the chief
   accountant), a preview at a date (currency balance, book balance, rate used, target and difference per account),
   what blocks it (a missing rate, a revaluation waiting to be posted), the revaluation itself and the past runs. */
import { useState } from 'react';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

interface Rates { book: { currency: string; standard: 'ir' | 'fr'; decimals: number }; defaults: { gain: string; loss: string }; currencies: string[]; items: { id: string; currency: string; date: string; rate: string; source: string | null }[]; runs: { id: string; date: string; rates: Record<string, string>; lines: number; voucherId: string; state: string; total: string }[]; can: { rates: boolean; run: boolean } }
interface Preview { date: string; rates: Record<string, { rate: string; date: string }>; missing: string[]; pending: string | null; items: { account: string; details: (string | null)[]; currency: string; fx: string; book: string; rate: string | null; target: string | null; adjustment: string | null }[] }
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);

export function FxView({ e }: { e: { id: string } }) {
  const { t, fmt } = useT();
  const X = t.fx;
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [adding, setAdding] = useState(false);
  const r = useResource((signal) => api<Rates>('GET', `/finance/entities/${e.id}/fx`, { signal }), [e.id], ['finance']);
  const p = useResource((signal) => api<Preview>('GET', `/finance/entities/${e.id}/fx/preview?date=${date}`, { signal }), [e.id, date], ['finance']);
  const [gain, setGain] = useState<string | null>(null); const [loss, setLoss] = useState<string | null>(null);
  const g = gain ?? r.data?.defaults.gain ?? ''; const l = loss ?? r.data?.defaults.loss ?? '';
  const run = async () => {
    try {
      const x = await api<{ voucherId: string | null; lines: number }>('POST', `/finance/entities/${e.id}/fx/revalue`, { body: { date, gainAccount: g, lossAccount: l } });
      invalidate('finance'); toast(x.voucherId ? X.made : X.nothing);
    } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  const num = (v: string | null) => (v === null ? '—' : fmt.num(Number(v)));
  return (
    <div className="grid gap-4">
      <Panel flush title={X.title} icon={<ArrowLeftRight className="size-4" />} actions={<div className="flex items-center gap-2"><input type="date" aria-label={X.date} className={field} value={date} onChange={(x) => x.target.value && setDate(x.target.value)} dir="ltr" /></div>}>
        <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{X.hint}</p>
        <Loaded r={p}>{(d) => (<>
          {d.missing.length > 0 && <p className="border-b border-line bg-warning-soft px-4 py-1.5 text-xs text-warning" data-fx-missing>{fill(X.missing, { c: d.missing.join('، ') })}</p>}
          {d.pending && <p className="border-b border-line bg-warning-soft px-4 py-1.5 text-xs text-warning" data-fx-pending>{X.pending} <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${d.pending}`)}>{X.voucher}</button></p>}
          {d.items.length === 0 ? <EmptyState title={X.none} /> : (
            <table className="w-full text-sm" data-fx-preview>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{X.account}</th><th>{X.currency}</th><th>{X.fxBalance}</th><th>{X.bookBalance}</th><th>{X.rate}</th><th>{X.target}</th><th>{X.difference}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.items.map((x) => (
                <tr key={`${x.account}|${x.details.join('|')}`} className="[&>td]:px-3 [&>td]:py-1.5" data-fx-row={x.account}>
                  <td className="num">{x.account}{x.details.some(Boolean) && <span className="text-2xs text-fg-3"> · {x.details.filter(Boolean).join(' / ')}</span>}</td>
                  <td>{x.currency}</td><td className="num">{fmt.num(Number(x.fx))}</td><td className="num">{num(x.book)}</td>
                  <td className="num text-xs">{x.rate ? <>{fmt.num(Number(x.rate))}<span className="block text-2xs text-fg-3">{d.rates[x.currency] ? fmt.date(d.rates[x.currency]!.date) : ''}</span></> : '—'}</td>
                  <td className="num">{num(x.target)}</td>
                  <td className={`num ${x.adjustment && Number(x.adjustment) > 0 ? 'text-success' : x.adjustment && Number(x.adjustment) < 0 ? 'text-danger' : ''}`} data-fx-adjustment>{num(x.adjustment)}</td>
                </tr>))}</tbody>
            </table>
          )}
          {r.data?.can.run && <div className="flex flex-wrap items-end gap-2 border-t border-line px-4 py-2">
            <label className="grid gap-1 text-xs">{X.gain}<input className={field} value={g} onChange={(x) => setGain(x.target.value)} aria-label={X.gain} dir="ltr" inputMode="numeric" /></label>
            <label className="grid gap-1 text-xs">{X.loss}<input className={field} value={l} onChange={(x) => setLoss(x.target.value)} aria-label={X.loss} dir="ltr" inputMode="numeric" /></label>
            <Button size="sm" variant="secondary" disabled={d.missing.length > 0 || !!d.pending || d.items.length === 0} onClick={() => void run()} data-fx-run>{X.run}</Button>
          </div>}
        </>)}</Loaded>
      </Panel>
      <Panel flush title={X.rates} actions={r.data?.can.rates ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-rate><Plus className="size-3.5" />{X.addRate}</Button> : undefined}>
        <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={X.noRates} /> : (
          <table className="w-full text-sm" data-fx-rates>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{X.currency}</th><th>{X.date}</th><th>{X.rate}</th><th>{X.source}</th></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((x) => <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5"><td>{x.currency}</td><td className="num">{fmt.date(x.date)}</td><td className="num">{fmt.num(Number(x.rate))}</td><td className="text-xs text-fg-2">{x.source ?? '—'}</td></tr>)}</tbody>
          </table>
        )}</Loaded>
        {r.data && r.data.runs.length > 0 && <ul className="grid gap-1 border-t border-line px-4 py-2 text-xs" data-fx-runs>{r.data.runs.map((x) => (
          <li key={x.id} className="flex items-center gap-2">{fmt.date(x.date)}{fmt.sep}{Object.entries(x.rates).map(([c, v]) => `${c} ${v.split('@')[0]}`).join('، ')}{fmt.sep}{fmt.num(Number(x.total))}
            <Badge tone={x.state === 'posted' ? 'success' : 'info'}>{(t.finance.states as Record<string, string>)[x.state] ?? x.state}</Badge>
            <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${x.voucherId}`)}>{X.voucher}</button></li>))}</ul>}
      </Panel>
      {adding && r.data && <RateDialog le={e.id} currencies={r.data.currencies} onClose={() => setAdding(false)} />}
    </div>
  );
}

function RateDialog({ le, currencies, onClose }: { le: string; currencies: string[]; onClose: () => void }) {
  const { t } = useT();
  const X = t.fx;
  const [currency, setCurrency] = useState(currencies[0] ?? 'USD'); const [date, setDate] = useState(today()); const [rate, setRate] = useState(''); const [source, setSource] = useState('');
  const clean = rate.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const ok = /^[A-Z]{3}$/.test(currency) && /^\d{1,14}(\.\d{1,10})?$/.test(clean) && Number(clean) > 0;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={X.addRate} description={X.rateHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/fx/rates`, { body: { currency, date, rate: clean, source: source.trim() || null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {currencies.length ? <SelectField label={X.currency} value={currency} onChange={setCurrency} options={currencies.map((c) => ({ value: c, label: c }))} /> : <TextField label={X.currency} value={currency} onChange={(v) => setCurrency(v.toUpperCase())} dir="ltr" />}
        <label className="grid gap-1 text-sm">{X.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={X.date} dir="ltr" /></label>
        <TextField label={X.rate} value={rate} onChange={setRate} inputMode="numeric" dir="ltr" />
        <TextField label={X.source} value={source} onChange={setSource} />
      </div>
    </FormDialog>
  );
}
