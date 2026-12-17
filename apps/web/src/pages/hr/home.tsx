/* The home of human resources (ADR-084, on the module-home template the owner approved, ADR-081): the figures HR opens
   the module for, this month's attendance day by day, the month's approval as a ring with its figures, the work
   waiting, who is on leave today, and what reaches attendance and leave. Every part reads an existing page's endpoint
   through its own rights: a part the person may not see is left out, never an error. */
import { CalendarCheck2, FileClock, HardHat, Landmark, Users } from 'lucide-react';
import { cn, FlowDiagram, KpiTile, ProgressChart, RingGauge } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { useHrNav } from '@/lib/hr-nav';
import { useHrCalendar } from '@/lib/period';
import { NowLine } from '@/lib/now';
import { useCounts } from '@/shell/counts';
import { Shell } from '@/shell/shell';
import { PageHeader } from '../common';

type Status = 'present' | 'absent' | 'sick' | 'leave' | 'mission' | 'off' | 'unrecorded';
interface Month { month: string; dates: string[]; people: { ref: string; name: string; days: Record<string, { status: Status }>; conflicts: number }[] }
interface Summary { unrecorded: number; restDayHours: number }
interface MonthLine { ref: string; summary: Summary; approved: unknown | null; canApprove: boolean; certified: unknown | null; canCertify: boolean }
interface Exception { resolved: boolean; canDecide: boolean }
interface LeaveEntry { id: string; person: { userId: string | null; name: string | null }; from: string; to: string | null; status: 'approved' | 'cancelled' }

const quiet = <T,>(p: Promise<T>) => p.catch(() => null);
const todayIso = () => new Date().toISOString().slice(0, 10);

export function HrHomePage() {
  const { t, fmt, lang } = useT();
  const H = t.hr.home;
  const { ready, can } = useReady();
  const counts = useCounts();
  const moduleNav = useHrNav();
  /* ADR-097 (HR-1): this month in the company's HR calendar */
  const cal = useHrCalendar();
  const month = cal?.current ?? todayIso().slice(0, 7);
  const scope = can('hr.attendance.view') ? 'all' : 'team';
  const r = useResource(async (signal) => {
    const [employees, grid, months, exceptions, leave] = await Promise.all([
      can('staff.employee.view') ? quiet(api<{ items: { status: 'active' | 'ended' }[] }>('GET', '/staff/employees', { signal })) : Promise.resolve(null),
      quiet(api<Month>('GET', `/hr/attendance/month?month=${month}&view=${scope}`, { signal })),
      quiet(api<{ items: MonthLine[] }>('GET', `/hr/months?month=${month}&view=${scope}`, { signal })),
      quiet(api<{ items: Exception[] }>('GET', `/hr/exceptions?month=${month}&view=${scope}&settled=0`, { signal })),
      quiet(api<{ items: LeaveEntry[]; names: Record<string, string | null> }>('GET', `/staff/leave?view=${can('staff.leave.view') ? 'all' : 'team'}`, { signal })),
    ]);
    return { employees, grid, months, exceptions, leave };
  }, [month, scope], ['attendance', 'employees', 'leave']);
  const card = 'min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4';
  const d = r.data;
  const today = todayIso();

  /* figures */
  const active = d?.employees ? d.employees.items.filter((e) => e.status === 'active').length : null;
  const people = d?.grid?.people ?? [];
  const presentToday = d?.grid ? people.filter((p) => p.days[today]?.status === 'present').length : null;
  const unsettled = d?.exceptions ? d.exceptions.items.filter((x) => !x.resolved).length : null;
  const toDecide = d?.exceptions ? d.exceptions.items.filter((x) => !x.resolved && x.canDecide).length : 0;
  const lines = d?.months?.items ?? [];
  const approved = lines.filter((l) => l.approved).length;
  const certified = lines.filter((l) => l.certified).length;
  const toApprove = lines.filter((l) => !l.approved && l.canApprove).length;
  const toCertify = lines.filter((l) => l.approved && !l.certified && l.canCertify).length;
  const unrecorded = lines.reduce((a, l) => a + (l.summary?.unrecorded ?? 0), 0);
  const restHours = lines.reduce((a, l) => a + (l.summary?.restDayHours ?? 0), 0);

  /* this month day by day: the people, those whose day is recorded, those present */
  const dates = d?.grid?.dates ?? [];
  const k = Math.max(0, dates.filter((x) => x <= today).length - 1);
  const known = (i: number) => dates[i]! <= today;
  const series = {
    all: dates.map((_, i) => (known(i) ? people.length : null)),
    recorded: dates.map((x, i) => (known(i) ? people.filter((p) => { const s = p.days[x]?.status; return s && s !== 'unrecorded'; }).length : null)),
    present: dates.map((x, i) => (known(i) ? people.filter((p) => p.days[x]?.status === 'present').length : null)),
  };

  /* on leave today */
  const onLeave = (d?.leave?.items ?? []).filter((e) => e.status === 'approved' && e.from <= today && (e.to ?? e.from) >= today);
  const who = (e: LeaveEntry) => (e.person.userId ? d?.leave?.names[e.person.userId] ?? '—' : e.person.name ?? '—');

  const work = [
    { key: 'conflicts-to-decide', count: toDecide, go: () => navigate('/attendance', { view: 'exceptions' }) },
    { key: 'months-to-approve', count: toApprove, go: () => navigate('/attendance', { view: 'months' }) },
    { key: 'months-to-certify', count: toCertify, go: () => navigate('/attendance', { view: 'months' }) },
    { key: 'requests', count: counts.inbox, go: () => navigate('/inbox') },
  ].filter((w) => w.count > 0);

  return (
    <Shell crumbs={[{ label: t.hr.title }]} moduleNav={moduleNav}>
      <PageHeader kicker={<NowLine name={ready.user.displayName} />} title={t.hr.title} />
      <div className="grid gap-4" data-hr-home>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {active !== null && <KpiTile label={H.active} value={<span data-figure="active">{fmt.num(active)}</span>} onClick={() => navigate('/employees')} />}
          {presentToday !== null && <KpiTile label={H.presentToday} value={<span data-figure="present">{fmt.num(presentToday)}</span>} sub={fill(H.ofPeople, { n: fmt.num(people.length) })} onClick={() => navigate('/attendance', scope === 'all' ? { view: 'all' } : { view: 'team' })} />}
          {unsettled !== null && <KpiTile label={H.conflicts} value={<span data-figure="conflicts">{fmt.num(unsettled)}</span>} sub={`${fmt.num(toDecide)} ${H.toSettle}`} tone={toDecide > 0 ? 'warning' : undefined} onClick={() => navigate('/attendance', { view: 'exceptions' })} />}
          {d?.months && <KpiTile label={H.approved} value={<span data-figure="approved">{lines.length ? fmt.pct(approved / lines.length) : '—'}</span>} sub={fill(H.approvedNote, { a: fmt.num(approved), n: fmt.num(lines.length) })} onClick={() => navigate('/attendance', { view: 'months' })} />}
        </div>

        {(d?.grid && people.length > 0) || d?.months ? (
          <div className="grid gap-4 lg:grid-cols-3">
            {d?.grid && people.length > 0 && (
              <section className={cn(card, 'p-5 lg:col-span-2')} data-progress>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h2 className="text-[13px] font-[510] text-fg"><button type="button" className="hover:underline" onClick={() => navigate('/attendance', scope === 'all' ? { view: 'all' } : { view: 'team' })}>{H.progress}</button></h2>
                  <span className="text-xs text-fg-3">{dates.length ? `${fmt.date(dates[0]!)} – ${fmt.date(dates[dates.length - 1]!)}` : ''}</span>
                </div>
                <ProgressChart xs={dates} scope={series.all} started={series.recorded} done={series.present} today={k} height={200}
                  xLabel={(x) => fmt.date(x)} valueFormat={(v) => fmt.num(v)} ariaLabel={H.progress}
                  labels={{ scope: H.pPeople, started: H.pRecorded, done: H.pPresent }}
                  stats={[
                    { label: H.pPeople, value: fmt.num(people.length) },
                    { label: H.pRecorded, value: fmt.num(series.recorded[k] ?? 0), note: people.length ? fmt.pct((series.recorded[k] ?? 0) / people.length) : undefined },
                    { label: H.pPresent, value: fmt.num(series.present[k] ?? 0), note: people.length ? fmt.pct((series.present[k] ?? 0) / people.length) : undefined },
                  ]} />
              </section>
            )}
            {d?.months && lines.length > 0 && (
              <section className={cn(card, 'flex flex-col gap-5 p-5', !(d?.grid && people.length > 0) && 'lg:col-span-3')}>
                <RingGauge value={approved / lines.length} ariaValue={fmt.pct(approved / lines.length)} label={H.approved} note={fill(H.approvedNote, { a: fmt.num(approved), n: fmt.num(lines.length) })} />
                <dl className="mt-auto divide-y divide-line border-t border-line text-[13px]">
                  <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{H.certified}</dt><dd className="num font-[510] text-fg">{fmt.num(certified)}</dd></div>
                  <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{H.unrecorded}</dt><dd className={cn('num font-[510]', unrecorded > 0 ? 'text-warning' : 'text-fg')}>{fmt.num(unrecorded)}</dd></div>
                  <div className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-2">{H.restHours}</dt><dd className="num font-[510] text-fg">{fmt.num(restHours)}</dd></div>
                </dl>
              </section>
            )}
          </div>
        ) : null}

        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          <section className={card}>
            <h2 className="mb-2 text-[13px] font-[510] text-fg">{H.work}</h2>
            {work.length === 0 ? <p className="text-sm text-fg-2" data-work-empty>{H.nothingWaiting}</p> : (
              <ul className="flex flex-col gap-0.5" data-work>{work.map((w) => (
                <li key={w.key}><button type="button" onClick={w.go} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-sm hover:bg-surface-2" data-work-item={w.key}>
                  <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning">{fmt.num(w.count)}</span>
                  <span className="flex-1">{(H.items as Record<string, string>)[w.key]}</span>
                </button></li>))}</ul>
            )}
          </section>
          <section className={card} data-on-leave>
            <h2 className="mb-2 text-[13px] font-[510] text-fg">{H.onLeave}</h2>
            {onLeave.length === 0 ? <p className="text-sm text-fg-2">{H.noneOnLeave}</p> : (
              <ul className="flex flex-col">{onLeave.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 border-b border-line py-2 text-sm last:border-0">
                  <span className="text-fg">{who(e)}</span><span className="text-xs text-fg-3">{fill(H.until, { d: fmt.date(e.to ?? e.from) })}</span>
                </li>))}</ul>
            )}
          </section>
          <section className={cn(card, 'md:col-span-2 xl:col-span-1')} data-links>
            <h2 className="mb-1 text-[13px] font-[510] text-fg">{H.connections}</h2>
            <p className="mb-3 text-xs text-fg-3">{H.connectionsSub}</p>
            <FlowDiagram dir={lang === 'fa' ? 'rtl' : 'ltr'} ariaLabel={H.connections} className="mx-auto max-w-[440px]"
              root={{ key: 'hr', label: t.hr.title, icon: <Users />, tone: 'neutral' }}
              nodes={[
                { key: 'site', label: H.links.site, sub: H.links.siteSub, tone: 'yellow' as const, icon: <HardHat />, onSelect: () => navigate('/attendance') },
                ...(can('hr.clock.import') ? [{ key: 'clock', label: H.links.clock, sub: H.links.clockSub, tone: 'teal' as const, icon: <FileClock />, onSelect: () => navigate('/attendance', { view: 'clock' }) }] : []),
                { key: 'leave', label: H.links.leave, sub: H.links.leaveSub, tone: 'indigo' as const, icon: <CalendarCheck2 />, onSelect: () => navigate('/leave') },
                { key: 'finance', label: H.links.finance, sub: H.links.financeSub, tone: 'green' as const, icon: <Landmark />, onSelect: () => navigate('/attendance', { view: 'months' }) },
              ]} />
          </section>
        </div>
      </div>
    </Shell>
  );
}
