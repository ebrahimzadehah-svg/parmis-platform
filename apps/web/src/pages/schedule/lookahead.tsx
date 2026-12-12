/* Look-ahead and weekly work plan (PHASE6_PLAN 6.1 step PC-9; legacy look-ahead with PPC; Last Planner System): the work
   of the next weeks from the forecast with what blocks it, the week's commitments, their result with the reason for
   non-completion, PPC by week and the Pareto of reasons. */
import { useMemo, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { lookahead, ppc, RNC_REASONS, type RncReason } from '@pax/domain';
import { Badge, Button, cn, EmptyState, KpiTile, LineChart, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Alert, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import type { ScheduleData } from './workspace';

interface Plan { weekStart: string; status: 'open' | 'closed'; closedAt: string | null; items: { activityId: string; code: string; name: string; targetPct: number | null; done: boolean | null; reason: RncReason | null; note: string | null }[] }
interface Plans { items: Plan[]; canEdit: boolean; packageWeeks?: { weekStart: string; closed: boolean; items: { activityId: string; done: boolean | null; reason: RncReason | null }[] }[] }
const DAY = 86_400_000;
const add = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

export function LookaheadPage({ projectId }: { projectId: string }) {
  const sched = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  const plans = useResource((signal) => api<Plans>('GET', `/project-controls/projects/${projectId}/plans`, { signal }), [projectId], ['plans']);
  return <Loaded r={sched}>{(d) => <Loaded r={plans}>{(p) => <Lookahead projectId={projectId} d={d} p={p} />}</Loaded>}</Loaded>;
}

function Lookahead({ projectId, d, p }: { projectId: string; d: ScheduleData; p: Plans }) {
  const { t, fmt } = useT();
  const la = t.la;
  const toast = useToast();
  const [weeks, setWeeks] = useState<'2' | '3' | '4' | '6'>('3');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const from = d.schedule?.dataDate ?? null;
  const rows = useMemo(() => {
    if (!from) return [];
    const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean) as string[]);
    return lookahead(d.activities.filter((a) => a.result).map((a) => ({ id: a.id, code: a.code, name: a.name, summary: parents.has(a.id), milestone: a.milestone, done: Boolean(a.actualFinish), predecessors: a.predecessors.map((x) => x.id), result: a.result! })), from, Number(weeks));
  }, [d, from, weeks]);
  const byId = new Map(d.activities.map((a) => [a.id, a]));
  const stats = ppc(p.items.map((x) => ({ weekStart: x.weekStart, closed: x.status === 'closed', items: x.items.map((i) => ({ activityId: i.activityId, done: i.done, reason: i.reason })) })));
  /* WF-1c: the released work packages of work fronts, the same PPC rule (only when site has packages) */
  const pk = p.packageWeeks?.length ? ppc(p.packageWeeks) : null;
  if (!from) return <Alert tone="info">{la.noDataDate} <Button size="sm" variant="link" onClick={() => navigate(`/p/${projectId}`, { tab: 'schedule' })}>{t.milestones.openSchedule}</Button></Alert>;
  const thisWeek = p.items.find((x) => x.weekStart === from);
  const commit = async () => {
    try {
      const keep = thisWeek?.status === 'open' ? thisWeek.items.map((i) => ({ activityId: i.activityId, targetPct: i.targetPct, note: i.note })) : [];
      const items = [...keep, ...[...sel].filter((id) => !keep.some((k) => k.activityId === id)).map((id) => ({ activityId: id }))];
      await api('PUT', `/project-controls/projects/${projectId}/plans/${from}`, { body: { items } });
      toast(la.committed); setSel(new Set()); invalidate('plans');
    } catch (e) { toast(errorText(t, e), 'danger'); }
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-fg-2">{la.sub}</p>
      <div className={cn('grid grid-cols-2 gap-3', pk ? 'md:grid-cols-5' : 'md:grid-cols-4')}>
        {pk && <div data-package-ppc={pk.last === null ? '' : String(pk.last)}><KpiTile label={t.wf.packagesPpc} value={pk.last === null ? '—' : fmt.pct(pk.last)} tone={pk.last === null ? undefined : pk.last >= 0.8 ? 'success' : pk.last >= 0.6 ? 'warning' : 'danger'} sub={t.wf.packagesPpcHint} /></div>}
        <KpiTile label={la.ppcLast} value={stats.last === null ? '—' : fmt.pct(stats.last)} tone={stats.last === null ? undefined : stats.last >= 0.8 ? 'success' : stats.last >= 0.6 ? 'warning' : 'danger'} />
        <KpiTile label={la.ppcAvg} value={stats.average === null ? '—' : fmt.pct(stats.average)} sub={la.ppcHint} />
        <div className="col-span-2 rounded-xl border border-line bg-surface px-3 py-2.5">
          <p className="mb-1 text-xs text-fg-2">{la.reasons}</p>
          {stats.reasons.length === 0 ? <p className="text-xs text-fg-3">—</p> : stats.reasons.slice(0, 5).map((r) => (
            <div key={r.reason} className="flex items-center gap-2 text-xs"><span className="w-32 truncate">{la.rnc[r.reason]}</span><span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3"><span className="block h-full bg-warning" style={{ width: `${(r.count / stats.reasons[0]!.count) * 100}%` }} /></span><span className="num w-6 text-end">{fmt.num(r.count)}</span></div>
          ))}
        </div>
      </div>

      <Panel flush title={la.title} meta={fill(la.from, { d: fmt.date(from) })} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented ariaLabel={la.window} value={weeks} onChange={setWeeks} options={(['2', '3', '4', '6'] as const).map((k) => ({ value: k, label: fill(la.weeks, { n: fmt.num(Number(k)) }) }))} />
          {p.canEdit && <Button size="sm" variant="primary" disabled={!sel.size || thisWeek?.status === 'closed'} onClick={() => void commit()}><CheckCheck className="size-3.5" />{fill(la.commit, { n: fmt.num(sel.size), d: fmt.date(from) })}</Button>}
        </div>}>
        {rows.length === 0 ? <EmptyState title={la.none} /> : (
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                {p.canEdit && <th className="w-8" />}<th>{t.schedule.code}</th><th>{t.report.activity}</th><th>{t.report.start}</th><th>{t.report.finish}</th><th className="text-end">{la.float}</th><th>{t.report.status}</th>
              </tr></thead>
              <tbody>
                {Array.from({ length: Number(weeks) }, (_, w) => w).map((w) => {
                  const list = rows.filter((r) => r.week === w); if (!list.length) return null;
                  return [
                    <tr key={`w${w}`} className="bg-surface-2/60"><td colSpan={p.canEdit ? 7 : 6} className="px-3 py-1 text-xs font-semibold">{fill(la.week, { n: fmt.num(w + 1) })}{fmt.sep}{fmt.date(add(from, w * 7))} – {fmt.date(add(from, w * 7 + 6))}</td></tr>,
                    ...list.map((r) => {
                      const a = byId.get(r.id)!; const committed = thisWeek?.items.some((i) => i.activityId === r.id);
                      return (
                        <tr key={r.id} className="border-t border-line [&>td]:px-3 [&>td]:py-1.5">
                          {p.canEdit && <td><input type="checkbox" checked={sel.has(r.id) || Boolean(committed)} disabled={Boolean(committed)} aria-label={a.name} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} /></td>}
                          <td className="text-2xs text-fg-2" dir="ltr">{a.code}</td>
                          <td><span className={cn(r.critical && 'text-danger')}>{a.name}</span>{r.critical && <Badge className="ms-2" tone="danger">{la.critical}</Badge>}</td>
                          <td className="num text-xs">{fmt.date(r.start)}</td><td className="num text-xs">{fmt.date(r.finish)}</td>
                          <td className="num text-end text-xs">{r.float === null ? '—' : fmt.num(r.float)}</td>
                          <td>{r.ready ? <Badge tone="success">{la.ready}</Badge> : <Badge tone="warning">{fill(la.blocked, { codes: r.blockers.map((b) => byId.get(b)?.code ?? '?').join('، ') })}</Badge>}</td>
                        </tr>
                      );
                    }),
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {stats.weeks.length > 1 && <Panel title={la.ppcTrend}><LineChart xs={stats.weeks.map((w) => w.weekStart)} height={200} yMax={100} xTickEvery={Math.max(1, Math.round(stats.weeks.length / 6))}
        series={[{ label: 'PPC', values: stats.weeks.map((w) => w.ppc * 100), role: 'actual' }, { label: '80%', values: stats.weeks.map(() => 80), role: 'baseline' }]} xLabel={(x) => fmt.date(x)} yFormat={(v) => `${fmt.num(v)}%`} valueFormat={(v) => `${fmt.num(Math.round(v))}%`} ariaLabel={la.ppcTrend} /></Panel>}

      <Panel title={la.plans} flush>
        {p.items.length === 0 ? <EmptyState title={la.noPlans} /> : <div className="divide-y divide-line">{p.items.slice(0, 8).map((x) => <PlanCard key={x.weekStart} projectId={projectId} plan={x} canEdit={p.canEdit} />)}</div>}
      </Panel>
    </div>
  );
}

function PlanCard({ projectId, plan, canEdit }: { projectId: string; plan: Plan; canEdit: boolean }) {
  const { t, fmt } = useT();
  const la = t.la;
  const toast = useToast();
  const [res, setRes] = useState(() => Object.fromEntries(plan.items.map((i) => [i.activityId, { done: i.done ?? true, reason: (i.reason ?? '') as RncReason | '' }])));
  const open = plan.status === 'open';
  const ok = plan.items.every((i) => res[i.activityId]!.done || res[i.activityId]!.reason);
  const done = plan.items.filter((i) => i.done).length;
  return (
    <div className="p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">{fill(la.planOf, { d: fmt.date(plan.weekStart) })}</span><Badge tone={open ? 'info' : 'neutral'}>{open ? la.open : la.closed}</Badge>
        {!open && plan.items.length > 0 && <span className="text-xs text-fg-2">PPC {fmt.pct(done / plan.items.length)}</span>}
        {open && canEdit && plan.items.length > 0 && <Button size="sm" variant="primary" className="ms-auto" disabled={!ok} title={ok ? undefined : la.needReasons}
          onClick={async () => { try { await api('POST', `/project-controls/projects/${projectId}/plans/${plan.weekStart}/close`, { body: { results: plan.items.map((i) => ({ activityId: i.activityId, done: res[i.activityId]!.done, reason: res[i.activityId]!.done ? null : res[i.activityId]!.reason || 'other' })) } }); toast(la.closedOk); invalidate('plans'); } catch (e) { toast(errorText(t, e), 'danger'); } }}>{la.closeWeek}</Button>}</div>
      <ul className="flex flex-col gap-1">
        {plan.items.map((i) => {
          const r = res[i.activityId]!;
          return (
            <li key={i.activityId} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-16 text-2xs text-fg-2" dir="ltr">{i.code}</span><span className="min-w-0 flex-1 truncate">{i.name}</span>
              {open && canEdit ? <>
                <Segmented ariaLabel={i.name} value={r.done ? 'y' : 'n'} onChange={(v) => setRes({ ...res, [i.activityId]: { ...r, done: v === 'y' } })} options={[{ value: 'y', label: la.done }, { value: 'n', label: la.notDone }]} />
                {!r.done && <select value={r.reason} onChange={(e) => setRes({ ...res, [i.activityId]: { ...r, reason: e.target.value as RncReason } })} aria-label={la.reason} className={cn('h-7 rounded-md border bg-surface px-1.5 text-xs', r.reason ? 'border-line-input' : 'border-warning')}><option value="">{la.reason}…</option>{RNC_REASONS.map((k) => <option key={k} value={k}>{la.rnc[k]}</option>)}</select>}
              </> : i.done === null ? null : i.done ? <Badge tone="success">{la.done}</Badge> : <Badge tone="danger">{la.notDone}{i.reason ? ` · ${la.rnc[i.reason]}` : ''}</Badge>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
