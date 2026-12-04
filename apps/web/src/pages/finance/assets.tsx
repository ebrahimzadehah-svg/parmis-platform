/* Fixed assets and depreciation, step F-6c (ADR-073): the register with each asset's accumulated depreciation and book
   value, a new asset (its first periods' depreciation shown as the server computes it), booking depreciation through a
   date (one draft voucher per period) and the disposal (sale or scrap) with its gain or loss shown before sending. */
import { Fragment, useState } from 'react';
import { Factory, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Panel } from '@pax/ui';
import { disposalLines, nextDepreciation } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

interface Asset { id: string; code: string; name: string; category: string | null; assetAccount: string; accumulatedAccount: string; expenseAccount: string; details: (string | null)[]; cost: string; residual: string; method: 'straight' | 'declining'; lifeMonths: number | null; rate: string | null; inService: string; startRule: 'same' | 'next'; version: number; state: 'active' | 'disposed'; disposedOn: string | null; disposalVoucherId: string | null; accumulated: string; bookValue: string; periods: number; lastPeriod: string | null; lines: { periodEnd: string; amount: string; voucherId: string }[] }
interface List { book: { standard: 'ir' | 'fr'; decimals: number }; defaults: { gain: string | null; loss: string | null }; can: { write: boolean }; items: Asset[] }
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

export function AssetsView({ e }: { e: { id: string } }) {
  const { t, fmt } = useT();
  const F = t.assets;
  const toast = useToast();
  const r = useResource((signal) => api<List>('GET', `/finance/entities/${e.id}/assets`, { signal }), [e.id], ['finance']);
  const [through, setThrough] = useState(today());
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [disposing, setDisposing] = useState<Asset | null>(null);
  const book = async () => {
    try { const x = await api<{ vouchers: number; lines: number; closed: number; waiting: number }>('POST', `/finance/entities/${e.id}/assets/depreciate`, { body: { through } }); invalidate('finance'); toast(fill(F.bookedToast, { v: fmt.num(x.vouchers), n: fmt.num(x.lines), c: fmt.num(x.closed) }), x.closed ? 'danger' : undefined); }
    catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  return (
    <Panel flush title={F.title} icon={<Factory className="size-4" />} actions={r.data?.can.write ? <div className="flex items-center gap-2">
      <input type="date" aria-label={F.through} className={field} value={through} onChange={(x) => x.target.value && setThrough(x.target.value)} dir="ltr" />
      <Button size="sm" variant="secondary" onClick={() => void book()} data-depreciate>{F.book}</Button>
      <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-asset><Plus className="size-3.5" />{F.add}</Button>
    </div> : undefined}>
      <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{F.hint}</p>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={F.none} /> : (
        <table className="w-full text-sm" data-assets>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{F.asset}</th><th>{F.method}</th><th>{F.cost}</th><th>{F.accumulated}</th><th>{F.bookValue}</th><th>{F.state}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((a) => (<Fragment key={a.id}>
            <tr className="cursor-pointer [&>td]:px-3 [&>td]:py-1.5 hover:bg-surface-2/60" onClick={() => setOpen(open === a.id ? null : a.id)} data-asset-row={a.code}>
              <td><span className="num">{a.code}</span> · {a.name}<div className="text-2xs text-fg-3">{fmt.date(a.inService)} · {a.assetAccount}</div></td>
              <td className="text-xs">{a.method === 'straight' ? fill(F.straightN, { n: fmt.num(a.lifeMonths ?? 0) }) : fill(F.decliningN, { r: fmt.num(Number(a.rate)) })}</td>
              <td className="num">{fmt.num(Number(a.cost))}</td><td className="num" data-accumulated>{fmt.num(Number(a.accumulated))}</td><td className="num" data-book-value>{fmt.num(Number(a.bookValue))}</td>
              <td><Badge tone={a.state === 'active' ? 'success' : 'neutral'}>{F.states[a.state]}</Badge></td>
              <td className="text-end">{d.can.write && a.state === 'active' && <Button size="sm" variant="ghost" onClick={(z) => { z.stopPropagation(); setDisposing(a); }} data-dispose>{F.dispose}</Button>}</td>
            </tr>
            {open === a.id && <tr><td colSpan={7} className="bg-surface-2 px-3 py-2"><ul className="space-y-0.5 text-xs">{a.lines.length === 0 ? <li className="text-fg-3">{F.nothingBooked}</li> : a.lines.map((l) => <li key={l.periodEnd}>{fmt.date(l.periodEnd)} · {fmt.num(Number(l.amount))} · <button type="button" className="text-accent-text hover:underline" onClick={(z) => { z.stopPropagation(); navigate(`/finance/voucher/${l.voucherId}`); }}>{F.voucher}</button></li>)}
              {a.disposalVoucherId && <li>{fill(F.disposedOn, { d: fmt.date(a.disposedOn!) })} · <button type="button" className="text-accent-text hover:underline" onClick={(z) => { z.stopPropagation(); navigate(`/finance/voucher/${a.disposalVoucherId}`); }}>{F.voucher}</button></li>}</ul></td></tr>}
          </Fragment>))}</tbody>
        </table>
      )}</Loaded>
      {adding && r.data && <NewAsset le={e.id} std={r.data.book.standard} decimals={r.data.book.decimals} onClose={() => setAdding(false)} />}
      {disposing && r.data && <Dispose a={disposing} defaults={r.data.defaults} decimals={r.data.book.decimals} onClose={() => setDisposing(null)} />}
    </Panel>
  );
}

function NewAsset({ le, std, decimals, onClose }: { le: string; std: 'ir' | 'fr'; decimals: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const F = t.assets;
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [cost, setCost] = useState(''); const [residual, setResidual] = useState('0');
  const [method, setMethod] = useState<'straight' | 'declining'>('straight'); const [life, setLife] = useState('60'); const [rate, setRate] = useState('25');
  const [inService, setInService] = useState(today()); const [startRule, setStartRule] = useState<'same' | 'next'>('same');
  const [assetAcc, setAssetAcc] = useState(std === 'ir' ? '121004' : '215400'); const [accAcc, setAccAcc] = useState(std === 'ir' ? '121103' : '281540'); const [expAcc, setExpAcc] = useState(std === 'ir' ? '611303' : '681100'); const [detail, setDetail] = useState('');
  const c = clean(cost); const res = clean(residual) || '0';
  const terms = { cost: c || '0', residual: res, method, lifeMonths: method === 'straight' ? Number(life) : null, rate: method === 'declining' ? clean(rate) : null };
  const first = Number(c) > 0 ? nextDepreciation(terms, 0, '0', decimals) : '0';
  const acct = (v: string) => /^\d{2,20}$/.test(v);
  const ok = code.trim().length > 0 && name.trim().length >= 2 && Number(c) > 0 && Number(res) < Number(c) && acct(assetAcc) && acct(accAcc) && acct(expAcc) && (method === 'straight' ? Number(life) >= 1 && Number(life) <= 1200 : Number(clean(rate)) > 0 && Number(clean(rate)) <= 100);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={F.add} description={F.addHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/assets`, { body: { code: code.trim(), name: name.trim(), category: null, assetAccount: assetAcc, accumulatedAccount: accAcc, expenseAccount: expAcc, details: [detail.trim() || null], cost: c, residual: res, method, lifeMonths: method === 'straight' ? Number(life) : null, rate: method === 'declining' ? clean(rate) : null, inService, startRule } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={F.code} value={code} onChange={setCode} dir="ltr" />
        <TextField label={F.name} value={name} onChange={setName} />
        <TextField label={F.cost} value={cost} onChange={setCost} inputMode="numeric" dir="ltr" />
        <TextField label={F.residual} value={residual} onChange={setResidual} inputMode="numeric" dir="ltr" />
        <SelectField label={F.method} value={method} onChange={(v) => setMethod(v as typeof method)} options={[{ value: 'straight', label: F.methods.straight }, { value: 'declining', label: F.methods.declining }]} />
        {method === 'straight' ? <TextField label={F.life} value={life} onChange={setLife} inputMode="numeric" dir="ltr" /> : <TextField label={F.rate} value={rate} onChange={setRate} inputMode="numeric" dir="ltr" />}
        <label className="grid gap-1 text-sm">{F.inService}<input type="date" className={field} value={inService} onChange={(x) => setInService(x.target.value)} aria-label={F.inService} dir="ltr" /></label>
        <SelectField label={F.startRule} value={startRule} onChange={(v) => setStartRule(v as typeof startRule)} options={[{ value: 'same', label: F.starts.same }, { value: 'next', label: F.starts.next }]} />
        <TextField label={F.assetAccount} value={assetAcc} onChange={setAssetAcc} inputMode="numeric" dir="ltr" />
        <TextField label={F.accumulatedAccount} value={accAcc} onChange={setAccAcc} inputMode="numeric" dir="ltr" />
        <TextField label={F.expenseAccount} value={expAcc} onChange={setExpAcc} inputMode="numeric" dir="ltr" />
        <TextField label={F.detail} value={detail} onChange={setDetail} dir="ltr" />
      </div>
      {Number(first) > 0 && <p className="text-xs text-fg-2" data-first-depreciation>{fill(F.firstText, { a: fmt.num(Number(first)) })}</p>}
    </FormDialog>
  );
}

function Dispose({ a, defaults, decimals, onClose }: { a: Asset; defaults: { gain: string | null; loss: string | null }; decimals: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const F = t.assets;
  const [date, setDate] = useState(today()); const [proceeds, setProceeds] = useState('0'); const [to, setTo] = useState('111001');
  const [gain, setGain] = useState(defaults.gain ?? ''); const [loss, setLoss] = useState(defaults.loss ?? '');
  const p = clean(proceeds) || '0';
  const preview = disposalLines({ cost: a.cost, accumulated: a.accumulated, proceeds: p, assetAccount: a.assetAccount, accumulatedAccount: a.accumulatedAccount, proceedsAccount: Number(p) > 0 ? to : null, gainAccount: gain, lossAccount: loss }, decimals, null);
  const result = Number(preview.result);
  const acct = (v: string) => /^\d{2,20}$/.test(v);
  const ok = /^\d+(\.\d+)?$/.test(p) && acct(gain) && acct(loss) && (Number(p) === 0 || acct(to));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(F.disposeTitle, { c: a.code })} description={F.disposeHelp} submitLabel={F.dispose} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/assets/${a.id}/dispose`, { body: { date, proceeds: p, proceedsAccount: Number(p) > 0 ? to : null, gainAccount: gain, lossAccount: loss, expectedVersion: a.version } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{F.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={F.date} dir="ltr" /></label>
        <TextField label={F.proceeds} value={proceeds} onChange={setProceeds} inputMode="numeric" dir="ltr" />
        {Number(p) > 0 && <TextField label={F.proceedsAccount} value={to} onChange={setTo} inputMode="numeric" dir="ltr" />}
        <TextField label={F.gainAccount} value={gain} onChange={setGain} inputMode="numeric" dir="ltr" />
        <TextField label={F.lossAccount} value={loss} onChange={setLoss} inputMode="numeric" dir="ltr" />
      </div>
      <p className={`text-xs ${result >= 0 ? 'text-success' : 'text-danger'}`} data-disposal-result>{fill(F.bookValueText, { b: fmt.num(Number(a.bookValue)) })} {result >= 0 ? fill(F.gainText, { a: fmt.num(result) }) : fill(F.lossText, { a: fmt.num(-result) })}</p>
    </FormDialog>
  );
}
