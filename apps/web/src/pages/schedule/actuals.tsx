/* People and machines, planned versus actual (F-010; legacy rl2.js histogram and estimate accuracy): the resource
   loading of the schedule on its planned dates (baseline dates when there is one) against the people and machines of the
   site's approved daily reports, per day or per week, the estimate accuracy of each resource and an Excel copy. */
import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { dailyDemand, dayNumber, estimateAccuracy, matchResource, plannedVsActual, type LoadInput } from '@pax/domain';
import { BarChart, Button, cn, EmptyState, KpiTile, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { Alert } from '@/lib/ui';
import { Loaded } from '../common';
import { downloadXlsx } from './excel';
import { calOf, type ScheduleData } from './workspace';

interface ActualDay { date: string; labor: { role: string; people: number; hours: number }[]; equipment: { name: string; machineId: string | null; count: number; hours: number }[] }
type Kind = 'labor' | 'equipment';
const today = () => new Date().toISOString().slice(0, 10);

/* the plan on its planned dates: baseline dates when there is one, else the early dates; no actual dates */
function plannedLoad(d: ScheduleData): LoadInput | null {
  const s = d.schedule; if (!s) return null;
  const bl = d.currentBaseline?.dates ?? null;
  return {
    calendar: calOf({ calendar: s.calendar, holidays: s.holidays, workdays: s.workdays ?? null, extraWorkdays: s.extraWorkdays ?? [] }), projectStart: s.startDate, projectFinish: s.finish ?? s.startDate,
    overheads: (d.overheads ?? []).map((o) => ({ resourceId: o.resourceId, unitsPerDay: o.unitsPerDay, from: o.from, to: o.to })),
    activities: d.activities.filter((a) => a.result && !a.result.summary).map((a) => ({ id: a.id, start: bl?.[a.id]?.start ?? a.result!.earlyStart, durationDays: a.result!.durationDays, internalDays: a.internalDays ?? null, milestone: a.milestone, actualStart: null, actualFinish: null, assignments: a.resources ?? [] })),
  };
}

export function ActualsPage({ projectId, projectCode }: { projectId: string; projectCode: string }) {
  const sched = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  return <Loaded r={sched}>{(d) => <Actuals projectId={projectId} projectCode={projectCode} d={d} />}</Loaded>;
}

function Actuals({ projectId, projectCode, d }: { projectId: string; projectCode: string; d: ScheduleData }) {
  const { t, fmt } = useT();
  const w = t.pc1.ra;
  const { lang } = usePrefs();
  const L = useMemo(() => plannedLoad(d), [d]);
  const start = d.schedule?.startDate ?? today();
  const end = d.schedule?.totals?.forecastFinish ?? d.schedule?.finish ?? today();
  const [kind, setKind] = useState<Kind>('labor');
  const [bucket, setBucket] = useState<'day' | 'week'>('week');
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end < today() ? end : today() > start ? today() : end);
  const act = useResource((signal) => api<{ source: boolean; days: ActualDay[] }>('GET', `/project-controls/projects/${projectId}/resource-actuals?from=${from}&to=${to}`, { signal }), [projectId, from, to], ['schedule', 'site']);
  const resources = (d.resources ?? []).filter((r) => r.kind === kind);
  const ids = new Set(resources.map((r) => r.id));
  const calc = useMemo(() => {
    if (!L || !act.data) return null;
    const planned = dailyDemand(L, (id) => ids.has(id));
    const perRes = new Map(resources.map((r) => [r.id, dailyDemand(L, (id) => id === r.id)]));
    const actual = new Map<number, number>(); const byKey = new Map<string, Map<number, number>>();
    for (const x of act.data.days) {
      const dn = dayNumber(x.date);
      const lines = kind === 'labor' ? x.labor.map((l) => ({ key: l.role, n: l.people })) : x.equipment.map((e) => ({ key: e.name, n: e.count }));
      for (const l of lines) { actual.set(dn, (actual.get(dn) ?? 0) + l.n); const m = byKey.get(l.key) ?? new Map<number, number>(); m.set(dn, (m.get(dn) ?? 0) + l.n); byKey.set(l.key, m); }
    }
    const lastReported = act.data.days.length ? act.data.days[act.data.days.length - 1]!.date : null;
    const rows = plannedVsActual(planned, actual, from, to, bucket, lastReported);
    const acc = lastReported ? estimateAccuracy(perRes, byKey, (k) => matchResource(resources, k)?.id ?? null, from, lastReported) : [];
    const sumTo = (m: Map<number, number>) => { let n = 0; if (!lastReported) return 0; const a = dayNumber(from), z = dayNumber(lastReported); for (const [k, v] of m) if (k >= a && k <= z) n += v; return n; };
    return { rows, acc, lastReported, plannedTo: sumTo(planned), actualTo: sumTo(actual) };
  }, [L, act.data, kind, bucket, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const unit = kind === 'labor' ? w.k.personDays : w.k.machineDays;
  const name = (id: string | null, key: string) => (id ? (() => { const r = resources.find((x) => x.id === id); return r ? `${r.code} · ${r.name}` : key; })() : key);
  const excel = () => {
    if (!calc) return;
    downloadXlsx(`${projectCode}-${kind}-planned-actual`, [
      { name: w.kinds[kind], rows: [[w.from, w.to, w.planned, w.actual], ...calc.rows.map((r) => [r.from, r.to, Math.round(r.planned * 100) / 100, r.actual])], widths: [12, 12, 14, 18] },
      { name: w.accuracy, rows: [[w.cols.resource, w.cols.planned, w.cols.actual, w.cols.ratio], ...calc.acc.map((r) => [r.resourceId ? name(r.resourceId, r.key) : `${r.key} (${w.notInPlan})`, Math.round(r.planned * 100) / 100, r.actual, r.ratio === null ? null : Math.round(r.ratio * 1000) / 1000])], widths: [36, 14, 14, 14] },
    ], lang === 'fa');
  };
  const inp = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
  return (
    <div className="flex flex-col gap-4" data-actuals>
      <p className="max-w-3xl text-sm text-fg-2">{w.sub}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Segmented ariaLabel={w.title} value={kind} onChange={setKind} options={[{ value: 'labor', label: w.kinds.labor }, { value: 'equipment', label: w.kinds.equipment }]} />
        <Segmented ariaLabel={w.week} value={bucket} onChange={setBucket} options={[{ value: 'day', label: w.day }, { value: 'week', label: w.week }]} />
        <label className="flex flex-col gap-1 text-xs text-fg-2">{w.from}<input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={inp} dir="ltr" /></label>
        <label className="flex flex-col gap-1 text-xs text-fg-2">{w.to}<input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={inp} dir="ltr" /></label>
        <Button size="sm" variant="secondary" disabled={!calc} onClick={excel} data-actuals-excel><Download className="size-3.5" />{w.excel}</Button>
      </div>
      {act.data && !act.data.source && <Alert tone="info">{w.noSite}</Alert>}
      {!resources.length && <p className="text-xs text-fg-3">{w.noPlan}</p>}
      {calc && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiTile label={w.k.planned} value={fill(w.k.units, { n: fmt.num(Math.round(calc.plannedTo)), u: unit })} />
            <KpiTile label={w.k.actual} value={<span data-actual-total>{fill(w.k.units, { n: fmt.num(Math.round(calc.actualTo)), u: unit })}</span>} />
            <KpiTile label={w.k.accuracy} value={calc.plannedTo > 0 ? fmt.pct(calc.actualTo / calc.plannedTo) : '—'} tone={calc.plannedTo > 0 && Math.abs(calc.actualTo / calc.plannedTo - 1) > 0.2 ? 'danger' : undefined} />
            <KpiTile label={w.k.last} value={fmt.date(calc.lastReported)} />
          </div>
          <Panel title={w.title}>
            {calc.rows.length ? <BarChart ariaLabel={`${w.title} — ${w.kinds[kind]}`} data={calc.rows.map((r) => ({ x: r.from, values: [r.planned, r.actual] }))} series={[{ label: w.planned, role: 'planned' }, { label: w.actual, role: 'actual' }]} xLabel={(x) => fmt.date(x)} yFormat={(v) => fmt.num(v)} valueFormat={(v) => fmt.qty(v)} mode="overlap" legend height={220} /> : <EmptyState title={w.noData} />}
          </Panel>
          <Panel flush title={w.accuracy}>
            {calc.acc.length === 0 ? <EmptyState title={w.noData} /> : (
              <table className="w-full text-sm" data-accuracy>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{w.cols.resource}</th><th className="text-end">{w.cols.planned}</th><th className="text-end">{w.cols.actual}</th><th className="text-end">{w.cols.ratio}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {calc.acc.map((r) => (
                    <tr key={r.resourceId ?? `?${r.key}`} className="[&>td]:px-3 [&>td]:py-1.5" data-acc={r.key}>
                      <td className="text-xs">{name(r.resourceId, r.key)}{!r.resourceId && <span className="ms-1 text-fg-3">({w.notInPlan})</span>}</td>
                      <td className="num text-end text-xs">{fmt.qty(r.planned)}</td><td className="num text-end text-xs">{fmt.num(r.actual)}</td>
                      <td className={cn('num text-end text-xs', r.ratio !== null && Math.abs(r.ratio - 1) > 0.2 && 'text-danger')}>{r.ratio === null ? '—' : fmt.pct(r.ratio)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
