/* Monthly progress report and period closing (PHASE6_PLAN 6.1 step PC-8; legacy final.js mprHtml, lockSec). The report
   is written from what the project already holds (schedule, progress, milestones, resources, costs, DCMA) for a month
   of the reader's calendar, and prints on its own. The period panel closes the reporting period through a date so the
   reported figures stay fixed (project-controls.period.close, asks for the password again). */
import { useMemo, useState } from 'react';
import { Lock, LockOpen, Printer } from 'lucide-react';
import { calculateSchedule, dailyDemand, dcma, overStats } from '@pax/domain';
import { Badge, Button, LineChart, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, TextField, useStepUp, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { pictureOf, type CostData } from './cost';
import { DcmaTable, dcmaScore } from './dcma';
import { milestonesOf } from './milestones';
import { loadOf, scheduleInputOf } from './resources';
import type { ScheduleData } from './workspace';

const DAY = 86_400_000;
const dn = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

interface Period { closedThrough: string | null; history: { id: string; closedThrough: string; reason: string | null; closedAt: string; reopenedAt: string | null; reopenReason: string | null }[] }

export function ReportPage({ projectId, project }: { projectId: string; project: { code: string; name: string } }) {
  const r = useResource((signal) => api<ScheduleData & { period?: Period; canClose?: boolean }>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  return <Loaded r={r}>{(d) => <Report projectId={projectId} project={project} d={d} />}</Loaded>;
}

function Report({ projectId, project, d }: { projectId: string; project: { code: string; name: string }; d: ScheduleData & { period?: Period; canClose?: boolean } }) {
  const { t, fmt } = useT();
  const rp = t.report;
  const s = d.schedule;
  const cost = useResource((signal) => (d.canCost ? api<CostData>('GET', `/project-controls/projects/${projectId}/cost`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null)), [projectId, d.canCost], ['cost']);
  /* months of the reader's calendar from the start to the data date */
  const months = useMemo(() => {
    if (!s?.dataDate) return [];
    const out: { key: string; label: string; from: string; to: string }[] = [];
    for (let x = dn(s.startDate); x <= dn(s.dataDate); x++) {
      const mo = fmt.monthOf(isoOf(x)); const last = out[out.length - 1];
      if (last && last.key === mo.key) last.to = isoOf(x); else out.push({ key: mo.key, label: mo.label, from: isoOf(x), to: isoOf(x) });
    }
    return out.reverse();
  }, [s?.startDate, s?.dataDate, fmt]);
  const [key, setKey] = useState<string | null>(null);
  const month = months.find((m) => m.key === key) ?? months[0];
  if (!s || !s.dataDate || !month) return <div className="flex flex-col gap-4"><PeriodPanel projectId={projectId} d={d} /><Alert tone="info">{rp.noDataDate}</Alert></div>;
  return (
    <div className="flex flex-col gap-4">
      <style>{'@media print { body * { visibility: hidden !important; } #pax-report, #pax-report * { visibility: visible !important; } #pax-report { position: absolute; inset: 0; padding: 0; border: 0; } }'}</style>
      <div className="flex flex-wrap items-center gap-3">
        <p className="max-w-3xl flex-1 text-sm text-fg-2">{rp.sub}</p>
        <label className="flex items-center gap-2 text-sm">{rp.month}
          <select value={month.key} onChange={(e) => setKey(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">{months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
        </label>
        <Button variant="primary" onClick={() => window.print()}><Printer className="size-4" />{rp.print}</Button>
      </div>
      <PeriodPanel projectId={projectId} d={d} />
      <div id="pax-report" className="rounded-[var(--radius-card)] border border-line bg-surface p-6 print:p-0">
        <ReportBody d={d} c={cost.data ?? null} project={project} month={month} />
      </div>
    </div>
  );
}

function ReportBody({ d, c, project, month }: { d: ScheduleData; c: CostData | null; project: { code: string; name: string }; month: { label: string; from: string; to: string } }) {
  const { t, fmt } = useT();
  const rp = t.report; const l = rp.l;
  const s = d.schedule!;
  const totals = s.totals!;
  const res = d.activities.filter((a) => a.result);
  const leaves = res.filter((a) => !a.result!.summary);
  const names = new Map(d.activities.map((a) => [a.id, { code: a.code, name: a.name }]));
  const ms = milestonesOf(d);
  const pic = useMemo(() => (c ? pictureOf(d, c) : null), [d, c]);
  const e = pic?.evm?.evm ?? null;
  const checks = useMemo(() => { const input = scheduleInputOf(d); return dcma(input, calculateSchedule(input), { assignments: Object.fromEntries(d.activities.map((a) => [a.id, a.resources ?? []])) }); }, [d]);
  const score = dcmaScore(checks);
  const late = leaves.filter((a) => (a.result!.finishVariance ?? 0) > 0).sort((a, b) => b.result!.finishVariance! - a.result!.finishVariance!);
  /* progress by top-level WBS group, weighted by duration like the engine */
  const top = d.activities.filter((a) => !a.parentId && res.some((x) => x.parentId === a.id));
  const under = (id: string) => { const out: typeof leaves = []; const walk = (p: string) => { for (const x of res) if (x.parentId === p) { if (x.result!.summary) walk(x.id); else out.push(x); } }; walk(id); return out; };
  const pct = (xs: typeof leaves, k: 'plannedPct' | 'actualPct') => { const w = xs.reduce((n, x) => n + Math.max(1, x.result!.durationDays), 0); return w ? xs.reduce((n, x) => n + Math.max(1, x.result!.durationDays) * x.result![k], 0) / w : 0; };
  const inMonth = (iso: string | null | undefined) => Boolean(iso && iso >= month.from && iso <= month.to);
  const started = leaves.filter((a) => inMonth(a.actualStart)); const finished = leaves.filter((a) => inMonth(a.actualFinish));
  const nextFrom = isoOf(dn(month.to) + 1); const nextTo = isoOf(dn(month.to) + 31);
  const next = leaves.filter((a) => !a.actualFinish && ((a.result!.forecastStart >= nextFrom && a.result!.forecastStart <= nextTo) || (a.result!.forecastFinish >= nextFrom && a.result!.forecastFinish <= nextTo))).slice(0, 15);
  const L = loadOf(d, d.overheads ?? []);
  const kindOf = new Map((d.resources ?? []).map((r) => [r.id, r.kind]));
  const monthDemand = (kind: string) => { if (!L) return { total: 0, peak: 0 }; const m = dailyDemand(L, (id) => kindOf.get(id) === kind); const inM = new Map([...m].filter(([x]) => x >= dn(month.from) && x <= dn(month.to))); const st = overStats(inM, null); return { total: st.total, peak: st.peak }; };
  const lab = monthDemand('labor'); const eq = monthDemand('equipment');
  const costsInMonth = (c?.costs ?? []).filter((x) => inMonth(x.date));
  const accName = new Map((c?.accounts ?? []).map((a) => [a.id, a.code]));
  const sumByCur: Record<string, number> = {}; costsInMonth.forEach((x) => { sumByCur[x.currency] = (sumByCur[x.currency] ?? 0) + x.amount; });
  const diff = totals.actualPct - totals.plannedPct;

  const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2 mt-6 border-b border-line pb-1 text-base font-semibold first:mt-0">{children}</h3>;
  const T = ({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty?: string }) => rows.length === 0 ? <p className="text-sm text-fg-2">{empty ?? rp.none}</p> : (
    <table className="w-full text-sm"><thead className="text-2xs text-fg-2"><tr className="[&>th]:border-b [&>th]:border-line [&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium">{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="[&>td]:border-b [&>td]:border-line/60 [&>td]:px-2 [&>td]:py-1">{r.map((x, j) => <td key={j} className={j > 0 ? 'num' : ''}>{x}</td>)}</tr>)}</tbody></table>
  );
  return (
    <article className="text-fg">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b-2 border-fg pb-3">
        <div><p className="text-xs text-fg-2">{project.code} — {project.name}</p><h2 className="text-xl font-bold">{rp.title}: {month.label}</h2></div>
        <div className="text-end text-xs text-fg-2"><p>{fill(rp.period, { a: fmt.date(month.from), b: fmt.date(month.to) })}</p><p>{fill(rp.dataDate, { d: fmt.date(s.dataDate) })}</p></div>
      </header>

      <H>{rp.s.summary}</H>
      <ul className="list-disc space-y-1 ps-5 text-sm">
        <li>{fill(l.progress, { a: fmt.pct(totals.actualPct), p: fmt.pct(totals.plannedPct), v: diff >= 0 ? fill(l.ahead, { d: fmt.pct(diff) }) : fill(l.behind, { d: fmt.pct(-diff) }) })}</li>
        {e ? <li>{fill(l.evm, { spi: e.SPI === null ? '—' : fmt.qty(e.SPI), cpi: e.CPI === null ? '—' : fmt.qty(e.CPI), f: fmt.date(e.forecastFinish ?? totals.forecastFinish), b: fmt.date(e.plannedFinish), eac: fmt.money(e.EAC, c!.settings.baseCurrency) })}</li> : <li>{fill(l.finish, { f: fmt.date(totals.forecastFinish) })}</li>}
        {ms.length > 0 && <li>{fill(l.milestones, { d: fmt.num(ms.filter((x) => x.a.actualFinish).length), n: fmt.num(ms.length), l: fmt.num(ms.filter((x) => x.status === 'late').length) })}</li>}
        {late.length > 0 && <li>{fill(l.delays, { n: fmt.num(late.length), d: fmt.num(late[0]!.result!.finishVariance!) })}</li>}
        <li>{fill(l.quality, { ok: fmt.num(score.ok), n: fmt.num(score.n) })}</li>
      </ul>

      <H>{rp.s.progress}</H>
      <T head={[rp.group, rp.planned, rp.actual, rp.variance]} rows={[
        ...top.map((g) => { const xs = under(g.id); const p = pct(xs, 'plannedPct'); const a = pct(xs, 'actualPct'); return [`${g.code} — ${g.name}`, fmt.pct(p), fmt.pct(a), <span className={a < p ? 'text-danger' : ''}>{fmt.pct(a - p)}</span>]; }),
        [<b>{rp.total}</b>, fmt.pct(totals.plannedPct), <b>{fmt.pct(totals.actualPct)}</b>, <span className={diff < 0 ? 'text-danger' : ''}>{fmt.pct(diff)}</span>],
      ]} />
      {totals.curve.length > 1 && <div className="mt-3"><LineChart xs={totals.curve.map((x) => x.date)} height={200} yMax={100} xTickEvery={Math.max(1, Math.round(totals.curve.length / 8))}
        series={[{ label: rp.planned, values: totals.curve.map((x) => x.planned * 100), role: 'planned' }, { label: rp.actual, role: 'actual', values: totals.curve.map((x) => { const p = (s.progressPoints ?? []).filter((q) => q.dataDate <= x.date).pop(); return x.date > s.dataDate! ? undefined : (p ? p.actual * 100 : 0); }) }]}
        xLabel={(x) => fmt.date(x)} yFormat={(v) => `${fmt.num(v)}%`} valueFormat={(v) => `${fmt.num(Math.round(v))}%`} ariaLabel={rp.s.progress} /></div>}

      {e && c && <>
        <H>{rp.s.evm}</H>
        <T head={['', '']} rows={[['BAC', fmt.money(e.BAC, c.settings.baseCurrency)], ['PV', fmt.money(e.PV, c.settings.baseCurrency)], ['EV', fmt.money(e.EV, c.settings.baseCurrency)], ['AC', fmt.money(e.AC, c.settings.baseCurrency)], ['SPI / CPI', `${e.SPI === null ? '—' : fmt.qty(e.SPI)} / ${e.CPI === null ? '—' : fmt.qty(e.CPI)}`], ['EAC', fmt.money(e.EAC, c.settings.baseCurrency)], ['VAC', fmt.money(e.VAC, c.settings.baseCurrency)], [t.cost.k.es, fmt.date(e.forecastFinish)]]} />
      </>}

      <H>{rp.s.milestones}</H>
      <T head={[t.milestones.cols.name, t.milestones.responsible, t.milestones.cols.target, rp.actualDate, rp.status]} rows={ms.map((x) => [x.a.name, x.a.responsible ? t.milestones.responsibles[x.a.responsible] : '—', fmt.date(x.target), fmt.date(x.a.actualFinish ?? null), x.status === 'done' || x.status === 'doneLate' ? rp.msStatus.done : x.status === 'late' ? <b className="text-danger">{rp.msStatus.late}</b> : rp.msStatus.due])} />

      <H>{rp.s.done}</H>
      <div className="grid gap-4 md:grid-cols-2">
        <div><p className="mb-1 text-xs font-medium text-fg-2">{rp.started}</p><T head={[rp.activity, rp.start]} rows={started.map((a) => [`${a.code} ${a.name}`, fmt.date(a.actualStart ?? null)])} /></div>
        <div><p className="mb-1 text-xs font-medium text-fg-2">{rp.finished}</p><T head={[rp.activity, rp.finish]} rows={finished.map((a) => [`${a.code} ${a.name}`, fmt.date(a.actualFinish ?? null)])} /></div>
      </div>

      <H>{rp.s.delays}</H>
      <T head={[rp.activity, rp.baselineFinish, rp.forecast, rp.days]} rows={late.slice(0, 10).map((a) => [`${a.code} ${a.name}`, fmt.date(a.result!.baselineFinish), fmt.date(a.result!.forecastFinish), <span className="text-danger">+{fmt.num(a.result!.finishVariance!)}</span>])} />

      {c && <>
        <H>{rp.s.cost}</H>
        <T head={[t.cost.costCols.date, t.cost.costCols.description, rp.account, rp.amount]} rows={costsInMonth.map((x) => [fmt.date(x.date), `${x.description}${x.advance ? ` (${t.cost.advanceTag})` : ''}`, x.costAccountId ? accName.get(x.costAccountId) ?? '' : '', fmt.money(x.amount, x.currency)])} />
        {Object.keys(sumByCur).length > 0 && <p className="mt-1 text-end text-sm font-semibold">{Object.entries(sumByCur).map(([k, v]) => fmt.money(v, k)).join(' + ')}</p>}
      </>}

      {(d.resources ?? []).length > 0 && <>
        <H>{rp.s.resources}</H>
        <T head={['', '']} rows={[[rp.laborDays, fmt.num(lab.total)], [rp.peakLabor, fmt.qty(lab.peak)], [rp.equipmentDays, fmt.num(eq.total)]]} />
      </>}

      <H>{rp.s.next}</H>
      <T head={[rp.activity, rp.start, rp.finish]} rows={next.map((a) => [`${a.code} ${a.name}`, fmt.date(a.result!.forecastStart), fmt.date(a.result!.forecastFinish)])} />

      <H>{rp.s.quality}</H>
      <p className="mb-2 text-sm">{fill(t.dcma.result, { ok: fmt.num(score.ok), n: fmt.num(score.n) })}</p>
      <DcmaTable checks={checks} names={names} compact />

      <H>{rp.s.sign}</H>
      <div className="grid grid-cols-3 gap-4 pt-2">
        {rp.signers.split('|').map((x) => <div key={x} className="rounded-md border border-line p-3 text-sm"><p className="font-medium">{x}</p><p className="mt-10 border-t border-dashed border-line pt-1 text-2xs text-fg-3">{rp.name}</p></div>)}
      </div>
    </article>
  );
}

function PeriodPanel({ projectId, d }: { projectId: string; d: ScheduleData & { period?: Period; canClose?: boolean } }) {
  const { t, fmt } = useT();
  const pr = t.period;
  const toast = useToast(); const stepUp = useStepUp();
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [through, setThrough] = useState(d.schedule?.dataDate ?? '');
  const [reason, setReason] = useState('');
  const p = d.period;
  return (
    <Panel title={pr.title} icon={p?.closedThrough ? <Lock className="size-4" /> : <LockOpen className="size-4" />} actions={d.canClose && (
      <div className="flex gap-2">
        {d.schedule?.dataDate && <Button size="sm" variant="secondary" onClick={() => { setThrough(d.schedule!.dataDate!); setReason(''); setClosing(true); }}><Lock className="size-3.5" />{pr.close}</Button>}
        {p?.closedThrough && <Button size="sm" variant="ghost" onClick={() => { setReason(''); setReopening(true); }}><LockOpen className="size-3.5" />{pr.reopen}</Button>}
      </div>
    )}>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {p?.closedThrough ? <Badge tone="success">{fill(pr.closedThrough, { d: fmt.date(p.closedThrough) })}</Badge> : <span className="text-fg-2">{pr.open}</span>}
        {(p?.history ?? []).length > 0 && <span className="text-2xs text-fg-3">{pr.history}: {p!.history.slice(0, 4).map((h) => `${fmt.date(h.closedThrough)} (${fill(pr.closedOn, { d: fmt.date(h.closedAt) })}${h.reopenedAt ? `، ${fill(pr.reopenedOn, { d: fmt.date(h.reopenedAt), r: h.reopenReason ?? '' })}` : ''})`).join(' · ')}</span>}
      </div>
      <FormDialog open={closing} onOpenChange={setClosing} title={pr.close} description={pr.closeSub} submitLabel={pr.close} canSubmit={Boolean(through) && through <= (d.schedule?.dataDate ?? '')}
        onSubmit={async () => { await stepUp(() => api('POST', `/project-controls/projects/${projectId}/schedule/period/close`, { body: { through, ...(reason.trim() ? { reason: reason.trim() } : {}) } })); toast(fill(pr.closed, { d: fmt.date(through) })); invalidate('schedule'); }}>
        <TextField label={pr.through} type="date" value={through} onChange={setThrough} dir="ltr" hint={d.schedule?.dataDate && through > d.schedule.dataDate ? pr.afterDataDate : undefined} />
        <TextField label={pr.reason} value={reason} onChange={setReason} maxLength={500} optional />
      </FormDialog>
      <FormDialog open={reopening} onOpenChange={setReopening} title={pr.reopen} description={pr.reopenSub} submitLabel={pr.reopen} canSubmit={reason.trim().length >= 3}
        onSubmit={async () => { await stepUp(() => api('POST', `/project-controls/projects/${projectId}/schedule/period/reopen`, { body: { reason: reason.trim() } })); toast(pr.reopened); invalidate('schedule'); }}>
        <TextField label={pr.reopenReason} value={reason} onChange={setReason} maxLength={500} />
      </FormDialog>
    </Panel>
  );
}
