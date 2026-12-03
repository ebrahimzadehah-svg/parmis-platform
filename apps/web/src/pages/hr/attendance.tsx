import { useEffect, useState } from 'react';
import { CalendarCheck2, Save } from 'lucide-react';
import { Button, Panel, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import { errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

type Status = 'present' | 'absent' | 'sick' | 'leave' | 'mission' | 'off' | 'unrecorded';
interface DayView { status: Status; hours: number | null; conflict: string | null; restDay: boolean; sources: string[] }
interface Month { month: string; dates: string[]; people: { ref: string; name: string; days: Record<string, DayView>; conflicts: number }[]; canAll: boolean; hasTeam: boolean }
interface Line { ref: string; name: string; kind: 'present' | 'absent' | 'sick'; hours: number | null; fromReport: boolean }
type View = 'mine' | 'team' | 'all' | 'entry';

const TONE: Record<Status, string> = {
  present: 'bg-success-soft text-success', absent: 'bg-danger-soft text-danger', sick: 'bg-warning-soft text-warning', leave: 'bg-info-soft text-info',
  mission: 'bg-info-soft text-info', off: 'text-fg-3', unrecorded: 'text-fg-3',
};

/* Daily attendance (ADR-058, H-2): the month of each person, computed from approved daily site reports, the group entry,
   the calendar, the leave register and trip orders; conflicts marked for a person to settle. The administration's
   daily entry: present by default, exceptions only. */
export function AttendancePage() {
  const { t } = useT();
  const A = t.attendance;
  const route = useRoute();
  const { can } = useReady();
  const q = route.query.get('view');
  const view: View = q === 'team' || q === 'all' || q === 'entry' ? q : 'mine';
  const month = route.query.get('month') ?? new Date().toISOString().slice(0, 7);
  const manage = can('hr.attendance.manage');
  const r = useResource((signal) => (view === 'entry' ? Promise.resolve(null) : api<Month>('GET', `/hr/attendance/month?month=${month}&view=${view}`, { signal })), [view, month], ['attendance']);
  const go = (v: View, m = month) => navigate('/attendance', { view: v === 'mine' ? undefined : v, month: m }, { replace: true });
  const opts: { value: View; label: string }[] = [{ value: 'mine', label: A.mine }, { value: 'team', label: A.team }, ...(can('hr.attendance.view') ? [{ value: 'all' as View, label: A.all }] : []), ...(manage ? [{ value: 'entry' as View, label: A.entry }] : [])];
  return (
    <Shell crumbs={[{ label: A.title }]}>
      <PageHeader title={A.title} sub={A.sub}>
        <Segmented ariaLabel={A.title} value={view} onChange={(v) => go(v)} options={opts} />
      </PageHeader>
      {view === 'entry' ? <DailyEntry /> : (
        <Panel title={A.title} icon={<CalendarCheck2 className="size-4" />} flush actions={<input type="month" aria-label={A.month} value={month} onChange={(e) => e.target.value && go(view, e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" dir="ltr" />}>
          <Loaded r={r}>{(d) => !d || d.people.length === 0 ? <p className="p-4 text-sm text-fg-2" data-attendance-empty>{view === 'team' ? A.noTeam : A.none}</p> : <MonthGrid d={d} />}</Loaded>
        </Panel>
      )}
      <Legend />
    </Shell>
  );
}

function MonthGrid({ d }: { d: Month }) {
  const { t, fmt } = useT();
  const A = t.attendance;
  return (
    <div className="overflow-x-auto scroll-thin">
      <table className="text-2xs" data-attendance-month>
        <thead><tr className="bg-surface-2 text-fg-2">
          <th className="sticky start-0 bg-surface-2 px-2 py-1 text-start font-medium">{A.person}</th>
          {d.dates.map((x) => <th key={x} className="num px-1 py-1 font-medium">{Number(x.slice(8))}</th>)}
          <th className="px-2 py-1 font-medium">{A.conflicts}</th>
        </tr></thead>
        <tbody className="divide-y divide-line">
          {d.people.map((p) => (
            <tr key={p.ref} data-attendance-row={p.name}>
              <td className="sticky start-0 whitespace-nowrap bg-surface px-2 py-1 text-xs">{p.name}</td>
              {d.dates.map((x) => {
                const v = p.days[x]!;
                const label = `${p.name} · ${fmt.date(x)} · ${A.statuses[v.status]}${v.hours ? ` · ${fmt.qty(v.hours)} h` : ''}${v.conflict ? ` · ${(A.conflictKinds as Record<string, string>)[v.conflict] ?? v.conflict}` : ''}`;
                return (
                  <td key={x} title={label} aria-label={label} data-day={x} data-status={v.status} data-conflict={v.conflict ?? undefined}
                    className={cn('num min-w-7 px-1 py-1 text-center', TONE[v.status], v.conflict && 'outline outline-2 -outline-offset-2 outline-danger', v.restDay && 'font-bold')}>
                    {A.codes[v.status]}
                  </td>
                );
              })}
              <td className={cn('num px-2 text-center', p.conflicts ? 'font-semibold text-danger' : 'text-fg-3')}>{p.conflicts || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Legend() {
  const { t } = useT();
  const A = t.attendance;
  return (
    <p className="mt-3 flex flex-wrap gap-3 text-xs text-fg-2">
      {(Object.keys(A.codes) as Status[]).map((s) => <span key={s}><b className={cn('rounded px-1', TONE[s])}>{A.codes[s]}</b> {A.statuses[s]}</span>)}
      <span><b className="rounded px-1 outline outline-2 outline-danger">!</b> {A.conflictLegend}</span>
    </p>
  );
}

/* the administration's entry of a day: everyone present by default, only the exceptions change */
function DailyEntry() {
  const { t } = useT();
  const A = t.attendance;
  const toast = useToast();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const r = useResource((signal) => api<{ date: string; items: Line[] }>('GET', `/hr/attendance/sheet?date=${date}`, { signal }), [date], ['attendance']);
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (r.data) setLines(r.data.items); }, [r.data]);
  const set = (ref: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.ref === ref ? { ...l, ...patch } : l)));
  const save = async () => {
    setBusy(true);
    try { await api('PUT', '/hr/attendance/sheet', { body: { date, lines: lines.map((l) => ({ ref: l.ref, kind: l.kind, hours: l.kind === 'present' ? l.hours : null })) } }); invalidate('attendance'); toast(t.common.saved); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  return (
    <Panel title={A.entry} flush actions={<span className="flex items-center gap-2">
      <input type="date" aria-label={A.date} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" dir="ltr" />
      <Button size="sm" variant="primary" disabled={busy || !lines.length} onClick={() => void save()} data-save-attendance><Save className="size-3.5" />{A.save}</Button>
    </span>}>
      <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{A.entryHint}</p>
      <Loaded r={r}>{() => (
        <table className="w-full text-sm" data-attendance-entry>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{A.person}</th><th>{A.status}</th><th>{A.hours}</th><th>{A.report}</th></tr></thead>
          <tbody className="divide-y divide-line">
            {lines.map((l) => (
              <tr key={l.ref} className="[&>td]:px-3 [&>td]:py-1.5" data-entry-row={l.name}>
                <td>{l.name}</td>
                <td><select aria-label={`${A.status} · ${l.name}`} value={l.kind} onChange={(e) => set(l.ref, { kind: e.target.value as Line['kind'] })} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">
                  <option value="present">{A.statuses.present}</option><option value="absent">{A.statuses.absent}</option><option value="sick">{A.statuses.sick}</option>
                </select></td>
                <td><input type="number" min={0} max={24} step={0.5} aria-label={`${A.hours} · ${l.name}`} disabled={l.kind !== 'present'} value={l.kind === 'present' ? l.hours ?? '' : ''} onChange={(e) => set(l.ref, { hours: e.target.value === '' ? null : Number(e.target.value) })} className="num h-8 w-20 rounded-lg border border-line-input bg-surface px-2 text-sm" dir="ltr" /></td>
                <td className="text-xs text-fg-2">{l.fromReport ? A.inReport : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}</Loaded>
    </Panel>
  );
}
