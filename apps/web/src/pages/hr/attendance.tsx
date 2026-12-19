import { useEffect, useState } from 'react';
import { CalendarCheck2, Download, Lock, LockOpen, Save } from 'lucide-react';
import { Badge, Button, Panel, Segmented, cn } from '@pax/ui';
import { api, API_BASE } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import { FormDialog, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { useHrNav } from '@/lib/hr-nav';
import { PeriodPicker, useHrCalendar } from '@/lib/period';
import { Loaded, PageHeader } from '../common';
import { ClockPanel } from './clock';
import { ExceptionsPanel } from './exceptions';
import { AllocationPanel, ShiftsPanel } from './shifts';

type Status = 'present' | 'absent' | 'sick' | 'leave' | 'mission' | 'off' | 'unrecorded' | 'not-employed';
interface DayView { status: Status; hours: number | null; conflict: string | null; restDay: boolean; sources: string[] }
interface Month { month: string; dates: string[]; people: { ref: string; name: string; days: Record<string, DayView>; conflicts: number }[]; canAll: boolean; hasTeam: boolean }
interface Line { ref: string; name: string; kind: 'present' | 'absent' | 'sick'; hours: number | null; fromReport: boolean }
type View = 'mine' | 'team' | 'all' | 'entry' | 'months' | 'clock' | 'exceptions' | 'shifts' | 'allocation';
interface Summary { worked: number; hours: number; restDayHours: number; absent: number; sick: number; leave: number; mission: number; off: number; unrecorded: number; conflicts: number; overtimeHours?: number; nightHours?: number }
interface MonthLine { ref: string; name: string; summary: Summary; approved: { by: string; at: string; summary: Summary } | null; changedSinceApproval: boolean; canApprove: boolean; certified: { by: string; at: string; summary: Summary } | null; canCertify: boolean }

const TONE: Record<Status, string> = {
  present: 'bg-success-soft text-success', absent: 'bg-danger-soft text-danger', sick: 'bg-warning-soft text-warning', leave: 'bg-info-soft text-info',
  mission: 'bg-info-soft text-info', off: 'text-fg-3', unrecorded: 'text-fg-3', 'not-employed': 'bg-surface-2 text-fg-3',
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
  const view: View = q === 'team' || q === 'all' || q === 'entry' || q === 'months' || q === 'exceptions' || (q === 'shifts' && can('hr.attendance.manage')) || (q === 'allocation' && can('hr.attendance.view')) || (q === 'clock' && can('hr.clock.import')) ? q : 'mine';
  /* ADR-097 (HR-1): the company's HR calendar decides the month (Persian for an Iranian employer) */
  const cal = useHrCalendar();
  const month = route.query.get('month') ?? cal?.current ?? '';
  const r = useResource((signal) => (!month || view === 'entry' || view === 'months' || view === 'clock' || view === 'exceptions' || view === 'shifts' || view === 'allocation' ? Promise.resolve(null) : api<Month>('GET', `/hr/attendance/month?month=${month}&view=${view}`, { signal })), [view, month], ['attendance']);
  const go = (v: View, m = month) => navigate('/attendance', { view: v === 'mine' ? undefined : v, month: m }, { replace: true });
  /* ADR-084: the pages are in the HR menu (one menu); who is shown (mine, my team, everyone) is a filter of the month */
  const moduleNav = useHrNav();
  const scopes: { value: View; label: string }[] = [{ value: 'mine', label: A.mine }, { value: 'team', label: A.team }, ...(can('hr.attendance.view') ? [{ value: 'all' as View, label: A.all }] : [])];
  const pageLabel = view === 'entry' ? A.entry : view === 'exceptions' ? A.exceptions.tab : view === 'months' ? t.hr.approval : view === 'shifts' ? A.shifts.tab : view === 'allocation' ? A.shifts.allocationTab : view === 'clock' ? A.clock.tab : t.hr.month;
  return (
    <Shell crumbs={moduleNav ? [{ label: t.hr.title, path: '/hr' }, { label: pageLabel }] : [{ label: A.title }]} moduleNav={moduleNav}>
      <PageHeader title={moduleNav ? pageLabel : A.title} sub={A.sub} />
      {view === 'shifts' ? <ShiftsPanel /> : view === 'allocation' ? <AllocationPanel month={month} onMonth={(m2) => go('allocation', m2)} /> : view === 'clock' ? <ClockPanel /> : view === 'exceptions' ? <ExceptionsPanel month={month} onMonth={(m2) => go('exceptions', m2)} /> : view === 'months' ? <MonthsPanel month={month} onMonth={(m2) => go('months', m2)} /> : view === 'entry' ? <DailyEntry /> : (
        <Panel title={A.title} icon={<CalendarCheck2 className="size-4" />} flush actions={<><Segmented ariaLabel={t.hr.scope} value={view} onChange={(v) => go(v)} options={scopes} />{month && <PeriodPicker value={month} onChange={(m2) => go(view, m2)} ariaLabel={A.month} />}</>}>
          <Loaded r={r}>{(d) => !d || d.people.length === 0 ? <p className="p-4 text-sm text-fg-2" data-attendance-empty>{view === 'team' ? A.noTeam : A.none}</p> : <MonthGrid d={d} />}</Loaded>
        </Panel>
      )}
      {!['clock', 'exceptions', 'shifts', 'allocation'].includes(view) && <Legend />}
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
          {d.dates.map((x, i) => <th key={x} className="num px-1 py-1 font-medium" title={x}>{i + 1}</th>)}
          <th className="px-2 py-1 font-medium">{A.conflicts}</th>
        </tr></thead>
        <tbody className="divide-y divide-line">
          {d.people.map((p) => (
            <tr key={p.ref} data-attendance-row={p.name}>
              <td className="sticky start-0 whitespace-nowrap bg-surface px-2 py-1 text-xs">{p.name}</td>
              {d.dates.map((x) => {
                const v = p.days[x]!;
                const label = `${p.name}${fmt.sep}${fmt.date(x)}${fmt.sep}${A.statuses[v.status]}${v.hours ? `${fmt.sep}${fmt.qty(v.hours)} h` : ''}${v.conflict ? `${fmt.sep}${(A.conflictKinds as Record<string, string>)[v.conflict] ?? v.conflict}` : ''}`;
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

/* ADR-059 (H-3): the month of each person (mine, my team's, everyone's for HR): approval by the line manager or HR,
   never by oneself, blocked while a conflict is unsettled; HR locks the month once all are approved and exports it */
function MonthsPanel({ month, onMonth }: { month: string; onMonth: (m: string) => void }) {
  const { t, fmt } = useT();
  const A = t.attendance;
  const toast = useToast();
  const { can } = useReady();
  const scope = can('hr.attendance.view') ? 'all' : 'team';
  const r = useResource((signal) => api<{ month: string; locked: boolean; canLock: boolean; items: MonthLine[] }>('GET', `/hr/months?month=${month}&view=${scope}`, { signal }), [month, scope], ['attendance']);
  const [unlocking, setUnlocking] = useState(false);
  const [withdrawing, setWithdrawing] = useState<{ ref: string; name: string } | null>(null);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); invalidate('attendance'); toast(t.common.saved); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } };
  const download = async () => {
    const res = await fetch(`${API_BASE}/hr/months/export?month=${month}`, { credentials: 'same-origin' });
    if (!res.ok) { toast(t.errors.generic, 'danger'); return; }
    const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = `attendance-${month}.csv`; a.click(); URL.revokeObjectURL(url); invalidate('attendance');
  };
  const n = (v: number) => (v ? fmt.qty(v) : '—');
  return (
    <Loaded r={r}>{(d) => (
      <Panel title={A.months} flush actions={<span className="flex items-center gap-2">
        <PeriodPicker value={month} onChange={onMonth} ariaLabel={A.month} />
        {d.locked && <Badge tone="info" data-month-locked><Lock className="size-3" />{A.locked}</Badge>}
        {d.canLock && !d.locked && <Button size="sm" variant="primary" data-lock-month onClick={() => void act(() => api('POST', '/hr/months/lock', { body: { month } }))}><Lock className="size-3.5" />{A.lock}</Button>}
        {d.canLock && d.locked && <><Button size="sm" variant="secondary" onClick={() => void download()} data-export-month><Download className="size-3.5" />{A.export}</Button>
          <Button size="sm" variant="ghost" onClick={() => setUnlocking(true)}><LockOpen className="size-3.5" />{A.unlock}</Button></>}
      </span>}>
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[960px] text-sm" data-months>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
              <th>{A.person}</th><th>{A.sum.worked}</th><th>{A.sum.hours}</th><th>{A.sum.restDayHours}</th><th>{A.sum.overtimeHours}</th><th>{A.sum.nightHours}</th><th>{A.sum.absent}</th><th>{A.sum.sick}</th><th>{A.sum.leave}</th><th>{A.sum.mission}</th><th>{A.sum.unrecorded}</th><th>{A.conflicts}</th><th>{A.status}</th><th />
            </tr></thead>
            <tbody className="divide-y divide-line">
              {d.items.map((x) => (
                <tr key={x.ref} className="[&>td]:px-2 [&>td]:py-1.5" data-month-row={x.name}>
                  <td>{x.name}</td><td className="num">{n(x.summary.worked)}</td><td className="num">{n(x.summary.hours)}</td><td className="num">{n(x.summary.restDayHours)}</td><td className="num" data-overtime={x.summary.overtimeHours ?? 0}>{n(x.summary.overtimeHours ?? 0)}</td><td className="num">{n(x.summary.nightHours ?? 0)}</td>
                  <td className="num">{n(x.summary.absent)}</td><td className="num">{n(x.summary.sick)}</td><td className="num">{n(x.summary.leave)}</td><td className="num">{n(x.summary.mission)}</td>
                  <td className="num">{n(x.summary.unrecorded)}</td><td className={cn('num', x.summary.conflicts && 'font-semibold text-danger')}>{n(x.summary.conflicts)}</td>
                  <td><span className="flex flex-wrap items-center gap-1">
                    <span className="text-2xs text-fg-3">{A.stage1}:</span>{x.approved ? <Badge tone={x.changedSinceApproval ? 'warning' : 'success'}>{x.changedSinceApproval ? A.changed : A.approved}</Badge> : <span className="text-xs text-fg-3">{A.notApproved}</span>}
                    <span className="ms-1 text-2xs text-fg-3">{A.stage2}:</span>{x.certified && !x.changedSinceApproval ? <span data-certified><Badge tone="success">{A.certified}</Badge></span> : <span className="text-xs text-fg-3">{A.notCertified}</span>}
                  </span></td>
                  <td className="whitespace-nowrap text-end">{x.canApprove && !d.locked && (!x.approved || x.changedSinceApproval) && <Button size="sm" variant="secondary" disabled={x.summary.conflicts > 0} title={x.summary.conflicts ? A.settleFirst : undefined} onClick={() => void act(() => api('POST', '/hr/months/approve', { body: { month, person: x.ref } }))}>{A.approve}</Button>}
                    {x.canApprove && !d.locked && x.approved && !x.certified && <Button size="sm" variant="ghost" className="ms-1" data-withdraw onClick={() => setWithdrawing({ ref: x.ref, name: x.name })}>{A.withdraw}</Button>}
                    {x.canCertify && <Button size="sm" variant="secondary" className="ms-1" data-certify onClick={() => void act(() => api('POST', '/hr/months/certify', { body: { month, person: x.ref } }))}>{A.certify}</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-4 py-2 text-xs text-fg-2">{A.twoStageHint}</p>
        {d.canLock && <Exports month={month} />}
        {unlocking && <UnlockDialog month={month} onClose={() => setUnlocking(false)} />}
        {withdrawing && <WithdrawDialog month={month} who={withdrawing} onClose={() => setWithdrawing(null)} />}
      </Panel>
    )}</Loaded>
  );
}

/* ADR-062: the payroll exports of the month, each a numbered version */
function Exports({ month }: { month: string }) {
  const { t, fmt } = useT();
  const A = t.attendance;
  const r = useResource((signal) => api<{ items: { no: number; at: string; people: number }[] }>('GET', `/hr/months/exports?month=${month}`, { signal }), [month], ['attendance']);
  return (
    <div className="border-t border-line px-4 py-2" data-exports>
      <h3 className="mb-1 text-xs font-semibold">{A.exports}</h3>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <p className="text-xs text-fg-3">{A.noExports}</p> : (
        <ul className="space-y-0.5 text-xs">{d.items.map((x) => <li key={x.no} data-export-no={x.no}>{A.exportNo} <b className="num">{fmt.qty(x.no)}</b>{fmt.sep}{fmt.dateTime(x.at)}{fmt.sep}{fmt.qty(x.people)} {A.exportPeople}</li>)}</ul>
      )}</Loaded>
    </div>
  );
}

/* ADR-074: an approval made by mistake is withdrawn with its reason, before HR certifies the month */
function WithdrawDialog({ month, who, onClose }: { month: string; who: { ref: string; name: string }; onClose: () => void }) {
  const { t } = useT();
  const A = t.attendance;
  const toast = useToast();
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${A.withdraw} · ${who.name} · ${month}`} description={A.withdrawHint} submitLabel={A.withdraw} canSubmit={reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', '/hr/months/withdraw', { body: { month, person: who.ref, reason: reason.trim() } }); invalidate('attendance'); toast(t.common.saved); onClose(); }}>
      <TextField label={A.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function UnlockDialog({ month, onClose }: { month: string; onClose: () => void }) {
  const { t } = useT();
  const A = t.attendance;
  const toast = useToast();
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${A.unlock} · ${month}`} description={A.unlockHint} submitLabel={A.unlock} canSubmit={reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', '/hr/months/unlock', { body: { month, reason: reason.trim() } }); invalidate('attendance'); toast(t.common.saved); onClose(); }}>
      <TextField label={A.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}
