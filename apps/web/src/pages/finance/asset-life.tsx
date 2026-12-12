/* F-10b (FA-06, FA-07, FA-08, FA-09, FA-12): the asset card and what happens to an asset in its life. The card shows its
   terms now (cost with improvements, method, life, rate or units left), what happened to it, and its depreciation period
   by period: what is booked, then what would be booked now through the periods of the book. From it: an improvement
   (FA-06), a change of method from the first day of a year (FA-08), a time of idleness and the day it is used again
   (FA-09, Iran), the units of production of a period (FA-07). The roll-forward of cost and depreciation per class
   (FA-12). Rules: @pax/domain asset-life.ts. */
import { useState } from 'react';
import { Badge, Button, EmptyState, KpiTile } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type Method = 'straight' | 'declining' | 'units';
interface CardRow { start: string; end: string; amount: string; factor: string; units: string | null; booked: boolean; method: Method; accumulated: string }
interface CardEvent { id: string; kind: 'improvement' | 'change' | 'idle'; date: string; effectiveFrom: string; amount: string | null; creditAccount: string | null; lifeAdd: number | null; voucherId: string | null; method: Method | null; lifeMonths: number | null; rate: string | null; units: string | null; idleTo: string | null; note: string | null }
export interface Card {
  id: string; depreciable: boolean; state: 'active' | 'disposed'; exitReason: string | null; exitNote: string | null; received: { id: string; code: string; name: string } | null;
  now: { cost: string; method: Method; lifeLeft: string | null; rate: string | null; unitsLeft: string | null; idle: boolean };
  stop: 'done' | 'units-missing' | 'end'; stopAt: string | null; can: { write: boolean }; standard: 'ir' | 'fr';
  events: CardEvent[]; units: { periodEnd: string; units: string }[]; periods: CardRow[]; unbookedPeriods: string[];
}
interface CardAsset { id: string; code: string; tag: string | null; version: number; accumulated: string; bookValue: string; costNow: string; assetAccount: string }

const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const acct = (v: string) => /^\d{2,20}$/.test(v);
const isMoney = (v: string) => /^\d{1,20}(\.\d{1,4})?$/.test(v);

export function AssetCard({ le, a }: { le: string; a: CardAsset }) {
  const { t, fmt } = useT();
  const C = t.assets.cycle; const F = t.assets;
  const r = useResource((signal) => api<Card>('GET', `/finance/assets/${a.id}/card`, { signal }), [a.id, a.version], ['finance']);
  const [dialog, setDialog] = useState<'improve' | 'change' | 'idle' | 'reuse' | null>(null);
  const n = (v: string | number) => fmt.num(Number(v));
  const methodText = (m: Method) => F.methods[m as 'straight' | 'declining'] ?? C.units;
  return (
    <Loaded r={r}>{(c) => (
      <div className="flex flex-col gap-3" data-asset-card={a.code} onClick={(z) => z.stopPropagation()}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <KpiTile label={C.costNow} value={<span data-cost-now>{n(c.now.cost)}</span>} />
          <KpiTile label={F.accumulated} value={n(a.accumulated)} />
          <KpiTile label={F.bookValue} value={n(a.bookValue)} />
          <KpiTile label={C.methodNow} value={<span className="text-sm" data-method-now={c.now.method}>{c.depreciable ? methodText(c.now.method) : F.reg.land}</span>}
            sub={c.now.method === 'straight' && c.now.lifeLeft !== null ? `${C.lifeLeft}: ${fmt.num(Number(c.now.lifeLeft))}` : c.now.method === 'declining' ? `${C.rateNow}: ${fmt.num(Number(c.now.rate))}` : c.now.unitsLeft !== null ? `${C.unitsLeft}: ${fmt.num(Number(c.now.unitsLeft))}` : undefined} />
        </div>
        {c.can.write && c.depreciable && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setDialog('improve')} data-improve>{C.improve}</Button>
          <Button size="sm" variant="ghost" onClick={() => setDialog('change')} data-change-method>{C.change}</Button>
          {c.standard === 'ir' && (c.now.idle ? <Button size="sm" variant="ghost" onClick={() => setDialog('reuse')} data-reuse>{C.reuse}</Button> : <Button size="sm" variant="ghost" onClick={() => setDialog('idle')} data-idle>{C.idle}</Button>)}
        </div>}
        {c.can.write && !c.depreciable && <div><Button size="sm" variant="secondary" onClick={() => setDialog('improve')} data-improve>{C.improve}</Button></div>}
        {c.events.length > 0 && <section data-events><b className="text-xs">{C.events}</b>
          <ul className="mt-1 space-y-0.5 text-xs">{c.events.map((e) => <li key={e.id} data-event={e.kind}>
            <Badge tone={e.kind === 'idle' ? 'warning' : e.kind === 'change' ? 'info' : 'success'}>{C.kinds[e.kind]}</Badge>{' '}
            {fmt.date(e.date)}
            {e.kind === 'improvement' && <>{fmt.sep}<span className="num">{n(e.amount!)}</span>{e.lifeAdd ? `${fmt.sep}+${fmt.num(e.lifeAdd)} ${C.lifeAdd}` : ''}{fmt.sep}{fill(C.from, { d: fmt.date(e.effectiveFrom) })}</>}
            {e.kind === 'change' && <>{fmt.sep}{methodText(e.method!)}{e.lifeMonths ? `${fmt.sep}${fmt.num(e.lifeMonths)} ${C.monthsLeft}` : ''}{e.rate ? `${fmt.sep}${fmt.num(Number(e.rate))}%` : ''}{e.units ? `${fmt.sep}${n(e.units)} ${C.unitsLeftL}` : ''}</>}
            {e.kind === 'idle' && <>{fmt.sep}{e.idleTo ? fill(C.until, { d: fmt.date(e.idleTo) }) : C.stillIdle}</>}
            {e.note && <span className="text-fg-3"> — {e.note}</span>}
            {e.voucherId && <> · <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${e.voucherId}`)}>{F.voucher}</button></>}
          </li>)}</ul></section>}
        {c.depreciable && c.now.method === 'units' && c.can.write && <UnitsForm id={a.id} c={c} />}
        {c.depreciable && <section>
          <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-xs">{C.schedule}</b><span className="text-2xs text-fg-2" data-plan-stop={c.stop}>{fill(C.stop[c.stop], { d: c.stopAt ? fmt.date(c.stopAt) : '' })}</span></div>
          {c.periods.length === 0 ? <p className="text-xs text-fg-3">{F.nothingBooked}</p> : (
            <div className="mt-1 max-h-72 overflow-auto rounded-lg border border-line"><table className="w-full text-xs" data-schedule>
              <thead className="sticky top-0 bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{C.period}</th><th>{C.amount}</th><th className="hidden sm:table-cell">{F.accumulated}</th><th>{C.share}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{c.periods.map((p) => (
                <tr key={p.end} className={`[&>td]:px-2 [&>td]:py-1 ${p.booked ? '' : 'text-fg-2'}`} data-period={p.end} data-booked={p.booked ? 'yes' : 'no'}>
                  <td>{fmt.date(p.end)}</td><td className="num" data-amount>{n(p.amount)}</td><td className="num hidden sm:table-cell">{n(p.accumulated)}</td>
                  <td className="num" data-share>{p.units !== null ? `${n(p.units)} ${C.unitsCol}` : Number(p.factor) < 1 ? <span className="text-warning">{fmt.num(Number(p.factor) * 100)}%</span> : `${fmt.num(100)}%`}</td>
                  <td>{p.booked ? <Badge tone="success">{C.booked}</Badge> : <Badge tone="neutral">{C.planned}</Badge>}</td>
                </tr>))}</tbody>
            </table></div>)}
        </section>}
        {dialog === 'improve' && <ImproveDialog a={a} onClose={() => setDialog(null)} />}
        {dialog === 'change' && <ChangeDialog le={le} a={a} onClose={() => setDialog(null)} />}
        {dialog === 'idle' && <IdleDialog a={a} onClose={() => setDialog(null)} />}
        {dialog === 'reuse' && <ReuseDialog a={a} c={c} onClose={() => setDialog(null)} />}
      </div>
    )}</Loaded>
  );
}

function ImproveDialog({ a, onClose }: { a: CardAsset; onClose: () => void }) {
  const { t } = useT();
  const C = t.assets.cycle; const F = t.assets;
  const [date, setDate] = useState(today()); const [amount, setAmount] = useState(''); const [lifeAdd, setLifeAdd] = useState('0');
  const [voucher, setVoucher] = useState(true); const [credit, setCredit] = useState(''); const [detail, setDetail] = useState(''); const [note, setNote] = useState('');
  const m = clean(amount); const la = Number(clean(lifeAdd) || 0);
  const ok = isMoney(m) && Number(m) > 0 && Number.isInteger(la) && la >= 0 && la <= 600 && (!voucher || acct(credit));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(C.improveTitle, { c: a.tag ?? a.code })} description={C.improveHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/assets/${a.id}/improvements`, { body: { date, amount: m, voucher, creditAccount: voucher ? credit : null, creditDetail: voucher ? detail.trim() || null : null, lifeAdd: la, note: note.trim() || null, expectedVersion: a.version } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{F.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={F.date} dir="ltr" /></label>
        <TextField label={C.amount} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" />
        <TextField label={C.lifeAdd} value={lifeAdd} onChange={setLifeAdd} inputMode="numeric" dir="ltr" />
        <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" className="mt-1" checked={voucher} onChange={(x) => setVoucher(x.target.checked)} data-make-voucher /><span>{C.makeVoucher}<span className="block text-2xs text-fg-2">{C.makeVoucherHelp}</span></span></label>
        {voucher && <><TextField label={C.creditAccount} value={credit} onChange={setCredit} inputMode="numeric" dir="ltr" /><TextField label={C.creditDetail} value={detail} onChange={setDetail} dir="ltr" optional /></>}
        <TextField label={C.note} value={note} onChange={setNote} optional />
      </div>
    </FormDialog>
  );
}

function ChangeDialog({ le, a, onClose }: { le: string; a: CardAsset; onClose: () => void }) {
  const { t, fmt } = useT();
  const C = t.assets.cycle; const F = t.assets;
  const years = useResource((signal) => api<{ items: { year: number; startsOn: string; state: string }[] }>('GET', `/finance/entities/${le}/years`, { signal }), [le]);
  const starts = (years.data?.items ?? []).filter((y) => y.state === 'open').map((y) => y.startsOn);
  const [date, setDate] = useState(''); const [method, setMethod] = useState<Method>('straight');
  const [life, setLife] = useState('12'); const [rate, setRate] = useState('25'); const [units, setUnits] = useState(''); const [note, setNote] = useState('');
  const day = date || starts.at(-1) || '';
  const ok = !!day && (method === 'straight' ? Number(life) >= 1 && Number(life) <= 1200 : method === 'declining' ? Number(clean(rate)) > 0 && Number(clean(rate)) <= 100 : Number(clean(units)) > 0);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(C.changeTitle, { c: a.tag ?? a.code })} description={C.changeHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/assets/${a.id}/changes`, { body: { date: day, method, lifeMonths: method === 'straight' ? Number(life) : null, rate: method === 'declining' ? clean(rate) : null, units: method === 'units' ? clean(units) : null, note: note.trim() || null, expectedVersion: a.version } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={C.yearStart} value={day} onChange={setDate} options={starts.map((s) => ({ value: s, label: fmt.date(s) }))} />
        <SelectField label={F.method} value={method} onChange={(v) => setMethod(v as Method)} options={[{ value: 'straight', label: F.methods.straight }, { value: 'declining', label: F.methods.declining }, { value: 'units', label: C.units }]} />
        {method === 'straight' && <TextField label={C.monthsLeft} value={life} onChange={setLife} inputMode="numeric" dir="ltr" />}
        {method === 'declining' && <TextField label={F.rate} value={rate} onChange={setRate} inputMode="numeric" dir="ltr" />}
        {method === 'units' && <TextField label={C.unitsLeftL} value={units} onChange={setUnits} inputMode="numeric" dir="ltr" />}
        <TextField label={C.note} value={note} onChange={setNote} optional />
      </div>
    </FormDialog>
  );
}

function IdleDialog({ a, onClose }: { a: CardAsset; onClose: () => void }) {
  const { t } = useT();
  const C = t.assets.cycle;
  const [from, setFrom] = useState(''); const [note, setNote] = useState('');
  const six = new Date(); six.setMonth(six.getMonth() - 6);
  const longEnough = !!from && from < six.toISOString().slice(0, 10);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(C.idleTitle, { c: a.tag ?? a.code })} description={C.idleHelp} submitLabel={t.common.save} canSubmit={longEnough && note.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/finance/assets/${a.id}/idle`, { body: { from, note: note.trim(), expectedVersion: a.version } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{C.idleFrom}<input type="date" className={field} value={from} onChange={(x) => setFrom(x.target.value)} aria-label={C.idleFrom} dir="ltr" /></label>
        <TextField label={C.expert} value={note} onChange={setNote} />
      </div>
      {from && !longEnough && <p className="text-xs text-danger" data-idle-short>{C.idleTooShort}</p>}
    </FormDialog>
  );
}

function ReuseDialog({ a, c, onClose }: { a: CardAsset; c: Card; onClose: () => void }) {
  const { t } = useT();
  const C = t.assets.cycle;
  const [date, setDate] = useState(today());
  const open = c.events.find((e) => e.kind === 'idle' && !e.idleTo);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(C.reuseTitle, { c: a.tag ?? a.code })} description={C.reuseHelp} submitLabel={C.reuse} canSubmit={!!open && date > open.date}
      onSubmit={async () => { await api('POST', `/finance/assets/${a.id}/reuse`, { body: { date, expectedVersion: a.version } }); invalidate('finance'); onClose(); }}>
      <label className="grid gap-1 text-sm sm:w-1/2">{t.assets.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={t.assets.date} dir="ltr" /></label>
    </FormDialog>
  );
}

function UnitsForm({ id, c }: { id: string; c: Card }) {
  const { t, fmt } = useT();
  const C = t.assets.cycle;
  const toast = useToast();
  const choices = c.unbookedPeriods;
  const [period, setPeriod] = useState(c.stopAt && choices.includes(c.stopAt) ? c.stopAt : choices[0] ?? '');
  const had = c.units.find((u) => u.periodEnd === period)?.units;
  const [units, setUnits] = useState('');
  const u = clean(units);
  const save = async () => {
    try { await api('PUT', `/finance/assets/${id}/units`, { body: { periodEnd: period, units: u } }); setUnits(''); invalidate('finance'); toast(C.unitsSaved); }
    catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); }
  };
  if (!choices.length) return null;
  return (
    <section className="rounded-lg border border-line p-2" data-units-form>
      <b className="text-xs">{C.units}</b><p className="text-2xs text-fg-2">{C.unitsHelp}</p>
      <div className="mt-1 flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs">{C.period}<select className={field} value={period} onChange={(x) => setPeriod(x.target.value)} aria-label={C.period}>{choices.map((p) => <option key={p} value={p}>{fmt.date(p)}</option>)}</select></label>
        <label className="grid gap-1 text-xs">{C.unitsCol}<input className={`${field} w-28`} value={units} placeholder={had ?? ''} onChange={(x) => setUnits(x.target.value)} inputMode="numeric" dir="ltr" aria-label={C.unitsCol} /></label>
        <Button size="sm" variant="secondary" disabled={!isMoney(u)} onClick={() => void save()} data-save-units>{C.save}</Button>
      </div>
    </section>
  );
}

/* FA-12: the roll-forward */
interface RollRow { cls: string; costOpen: string; additions: string; costOut: string; costClose: string; accOpen: string; charge: string; accOut: string; accClose: string; netOpen: string; netClose: string }
export function RollForward({ le }: { le: string }) {
  const { t, fmt } = useT();
  const C = t.assets.cycle;
  const y = new Date().getFullYear();
  const [from, setFrom] = useState(`${y}-01-01`); const [to, setTo] = useState(today());
  const r = useResource((signal) => api<{ rows: RollRow[]; total: RollRow }>('GET', `/finance/entities/${le}/assets/rollforward?from=${from}&to=${to}`, { signal }), [le, from, to], ['finance']);
  const n = (v: string) => fmt.num(Number(v));
  const cols: (keyof RollRow)[] = ['costOpen', 'additions', 'costOut', 'costClose', 'accOpen', 'charge', 'accOut', 'accClose', 'netClose'];
  return (
    <div className="flex flex-col gap-2" data-roll>
      <div className="flex flex-wrap items-end gap-2 border-b border-line px-4 py-2">
        <p className="me-auto max-w-xl text-xs text-fg-2">{C.rollHelp}</p>
        <label className="grid gap-1 text-xs">{C.rollFrom}<input type="date" className={field} value={from} onChange={(x) => x.target.value && setFrom(x.target.value)} aria-label={C.rollFrom} dir="ltr" /></label>
        <label className="grid gap-1 text-xs">{C.rollTo}<input type="date" className={field} value={to} onChange={(x) => x.target.value && setTo(x.target.value)} aria-label={C.rollTo} dir="ltr" /></label>
        <Button size="sm" variant="ghost" onClick={() => window.print()}>{t.assets.reg.print}</Button>
      </div>
      <Loaded r={r}>{(d) => d.rows.length === 0 ? <EmptyState title={C.rollNone} /> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[56rem] text-xs" data-roll-table>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{C.cls}</th>{cols.map((k) => <th key={k}>{C[k as 'costOpen']}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{d.rows.map((x) => <tr key={x.cls} className="[&>td]:px-2 [&>td]:py-1" data-roll-row={x.cls}><td><bdi>{x.cls}</bdi></td>{cols.map((k) => <td key={k} className="num" data-col={k}>{n(x[k])}</td>)}</tr>)}</tbody>
          <tfoot className="border-t-2 border-line font-semibold"><tr className="[&>td]:px-2 [&>td]:py-1" data-roll-total><td>{C.total}</td>{cols.map((k) => <td key={k} className="num" data-col={k}>{n(d.total[k])}</td>)}</tr></tfoot>
        </table></div>)}</Loaded>
    </div>
  );
}
