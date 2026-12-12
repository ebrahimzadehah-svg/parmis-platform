/* F-9e (TR-21, TR-19): the cash forecast and the due calendar. The server gives today's cash and the dated money still
   to come in or go out (cheques, loan instalments, open invoices, approved payment requests, card receipts); the page
   buckets it with the shared rule (@pax/domain cash-forecast.ts), so a kind left out or another period is instant.
   The calendar lists the same dates, day by day, with guarantees expiring; each item opens its own page. */
import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, TrendingUp } from 'lucide-react';
import { Badge, EmptyState, KpiTile, LineChart, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { CASH_KINDS, cashForecast, type Bucket, type CashKind } from '@pax/domain';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Loaded } from '../common';

interface Entity { id: string }
interface Ev { date: string; kind: CashKind; amount: string; ref: string; party: string | null; bank: string | null; view: string; id: string }
interface Note { date: string; kind: 'guarantee'; direction: 'given' | 'received'; ref: string; amount: string; view: string; id: string }
interface Data { today: string; to: string; calendar: 'persian' | 'gregorian'; currency: string; decimals: number; opening: string; accounts: { code: string; name: string; kind: string; currency: string; balance: string }[]; events: Ev[]; notes: Note[] }
const KIND_TONE: Record<CashKind, Tone> = { 'cheque-in': 'success', 'cheque-out': 'danger', 'instalment-in': 'success', 'instalment-out': 'danger', 'invoice-in': 'info', 'invoice-out': 'warning', payment: 'warning', card: 'info' };
const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function ForecastView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const F = t.forecast;
  const [days, setDays] = useState('90');
  const [view, setView] = useState<'forecast' | 'calendar'>('forecast');
  const to = plusDays(new Date().toISOString().slice(0, 10), Number(days));
  const r = useResource((signal) => api<Data>('GET', `/finance/entities/${e.id}/cash-forecast?to=${to}`, { signal }), [e.id, to], ['finance']);
  return (
    <Panel flush title={F.title} icon={<TrendingUp className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
      <Segmented ariaLabel={F.title} value={view} onChange={(v) => setView(v as typeof view)} options={[{ value: 'forecast', label: F.tabs.forecast }, { value: 'calendar', label: F.tabs.calendar }]} />
      <select aria-label={F.horizon} value={days} onChange={(x) => setDays(x.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" data-horizon>
        {['30', '90', '180', '365'].map((d) => <option key={d} value={d}>{fill(F.daysN, { n: fmt.num(Number(d)) })}</option>)}
      </select>
    </div>}>
      <Loaded r={r}>{(d) => view === 'forecast' ? <ForecastBody d={d} /> : <CalendarBody d={d} leId={e.id} />}</Loaded>
    </Panel>
  );
}

function ForecastBody({ d }: { d: Data }) {
  const { t, fmt } = useT();
  const F = t.forecast;
  const [bucket, setBucket] = useState<Bucket>('week');
  const [kinds, setKinds] = useState<Set<CashKind>>(() => new Set(CASH_KINDS));
  const f = useMemo(() => cashForecast(d.opening, d.events, d.today, d.to, bucket, d.calendar, [...kinds]), [d, bucket, kinds]);
  const n = (v: string | number) => fmt.num(Number(v));
  const label = (r: { from: string; to: string }) => (bucket === 'day' ? fmt.date(r.from) : `${fmt.date(r.from)} – ${fmt.date(r.to)}`);
  const toggle = (k: CashKind) => setKinds((s) => { const x = new Set(s); if (x.has(k)) x.delete(k); else x.add(k); return x; });
  return (
    <div className="flex flex-col gap-4 p-4">
      <p className="text-xs text-fg-2">{F.help}</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <KpiTile label={F.opening} value={<span data-opening>{n(f.opening)}</span>} sub={d.currency} />
        <KpiTile label={F.overdue} value={<span data-overdue-net>{n(Number(f.overdue.in) - Number(f.overdue.out))}</span>} sub={fill(F.overdueN, { n: fmt.num(f.overdue.count) })} tone={f.overdue.count ? 'warning' : undefined} />
        <KpiTile label={F.lowest} value={<span data-lowest>{n(f.lowest.balance)}</span>} sub={fmt.date(f.lowest.date)} tone={Number(f.lowest.balance) < 0 ? 'danger' : undefined} />
        <KpiTile label={fill(F.closing, { d: fmt.date(d.to) })} value={<span data-closing>{n(f.closing)}</span>} />
      </div>
      {f.firstShort && <div className="flex items-center gap-2 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger" data-short><AlertTriangle className="size-4" />{fill(F.short, { d: fmt.date(f.firstShort) })}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented ariaLabel={F.bucket} value={bucket} onChange={(v) => setBucket(v as Bucket)} options={(['day', 'week', 'month'] as Bucket[]).map((b) => ({ value: b, label: F.buckets[b] }))} />
        <span className="flex flex-wrap gap-1.5" role="group" aria-label={F.kinds}>{CASH_KINDS.map((k) => (
          <label key={k} className={cn('flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-xs', kinds.has(k) ? 'border-line-strong bg-surface-2' : 'border-line text-fg-3')}>
            <input type="checkbox" className="size-3" checked={kinds.has(k)} onChange={() => toggle(k)} data-kind={k} />{F.kind[k]}</label>))}</span>
      </div>
      {f.rows.length > 1 && <LineChart xs={f.rows.map((x) => x.to)} height={200} xTickEvery={Math.max(1, Math.round(f.rows.length / 6))}
        series={[{ label: F.balance, values: f.rows.map((x) => Number(x.balance)), role: 'forecast' }, { label: '0', values: f.rows.map(() => 0), role: 'baseline' }]}
        xLabel={(x) => fmt.date(x)} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={F.chart} />}
      <div className="overflow-x-auto rounded-lg border border-line"><table className="w-full min-w-[36rem] text-sm" data-forecast>
        <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{F.period}</th><th className="text-end">{F.in}</th><th className="text-end">{F.out}</th><th className="text-end">{F.net}</th><th className="text-end">{F.balance}</th></tr></thead>
        <tbody className="divide-y divide-line">{f.rows.map((x, i) => (
          <tr key={x.from} className={cn('[&>td]:px-3 [&>td]:py-1.5', Number(x.balance) < 0 && 'bg-danger/5')} data-row={i}>
            <td className="num text-xs">{label(x)}</td><td className="num text-end text-success" data-in>{Number(x.in) ? n(x.in) : '—'}</td><td className="num text-end text-danger" data-out>{Number(x.out) ? n(x.out) : '—'}</td>
            <td className="num text-end">{n(x.net)}</td><td className={cn('num text-end font-semibold', Number(x.balance) < 0 && 'text-danger')} data-balance>{n(x.balance)}</td>
          </tr>))}</tbody>
      </table></div>
      <details className="text-sm"><summary className="cursor-pointer text-xs text-fg-2">{F.accounts}</summary>
        <ul className="mt-1 divide-y divide-line text-xs" data-forecast-accounts>{d.accounts.map((a) => <li key={a.code} className="flex gap-2 py-1"><span className="font-mono">{a.code}</span><span>{a.name}</span><span className="ms-auto num">{n(a.balance)}</span>{a.currency !== d.currency && <Badge tone="neutral">{a.currency}</Badge>}</li>)}</ul>
        <p className="mt-1 text-2xs text-fg-3">{F.openingNote}</p>
      </details>
    </div>
  );
}

function CalendarBody({ d, leId }: { d: Data; leId: string }) {
  const { t, fmt } = useT();
  const F = t.forecast;
  const items = useMemo(() => [...d.events.map((x) => ({ ...x, note: false as const })), ...d.notes.map((x) => ({ ...x, note: true as const }))].sort((a, b) => a.date.localeCompare(b.date)), [d]);
  const late = items.filter((x) => x.date < d.today);
  const ahead = items.filter((x) => x.date >= d.today);
  const byDay = new Map<string, typeof items>();
  for (const x of ahead) byDay.set(x.date, [...(byDay.get(x.date) ?? []), x]);
  const Item = ({ x }: { x: (typeof items)[number] }) => (
    <li className="flex flex-wrap items-center gap-2 py-1 text-sm" data-cal-item={x.ref}>
      {x.note ? <Badge tone="neutral">{F.guarantee[x.direction]}</Badge> : <Badge tone={KIND_TONE[x.kind]}>{F.kind[x.kind]}</Badge>}
      <button type="button" className="font-mono text-xs text-accent-text hover:underline" onClick={() => navigate('/finance', { le: leId, v: x.view })}>{x.ref}</button>
      {!x.note && x.party && <span className="text-xs text-fg-2">{x.party}</span>}
      {!x.note && x.bank && <span className="text-2xs text-fg-3">{x.bank}</span>}
      <span className={cn('num ms-auto', x.note ? 'text-fg-2' : Number(x.amount) < 0 ? 'text-danger' : 'text-success')}>{fmt.num(Number(x.amount))}</span>
    </li>
  );
  if (!items.length) return <EmptyState title={F.nothing} />;
  return (
    <div className="flex flex-col gap-4 p-4" data-calendar>
      {late.length > 0 && <section className="rounded-lg border border-warning/40 bg-warning/5 p-3" data-cal-late>
        <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-warning"><CalendarClock className="size-3.5" />{fill(F.lateN, { n: fmt.num(late.length) })}</h3>
        <ul className="divide-y divide-line">{late.map((x) => <Item key={`${x.kind}${x.id}`} x={x} />)}</ul>
      </section>}
      {[...byDay.entries()].map(([date, xs]) => (
        <section key={date} data-cal-day={date}>
          <h3 className={cn('mb-0.5 text-xs font-semibold', date === d.today ? 'text-accent-text' : 'text-fg-2')}>{fmt.date(date)}{date === d.today ? `${fmt.sep}${F.today}` : ''}</h3>
          <ul className="divide-y divide-line rounded-lg border border-line px-3">{xs.map((x) => <Item key={`${x.kind}${x.id}`} x={x} />)}</ul>
        </section>))}
    </div>
  );
}
