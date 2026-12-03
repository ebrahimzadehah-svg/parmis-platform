import { CalendarDays, Plus } from 'lucide-react';
import { Badge, Button, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

interface LeaveEntry {
  id: string; person: { userId: string | null; name: string | null }; type: string | null; from: string; to: string | null; days: number | null;
  submission: { id: string; number: string | null }; status: 'approved' | 'cancelled'; approvedAt: string;
}
interface LeaveList { items: LeaveEntry[]; names: Record<string, string | null>; canAll: boolean; hasTeam: boolean }
type View = 'mine' | 'team' | 'all';

/* The leave register (ADR-056): each approved leave request, recorded at once with its form. My leave; the leave of the
   people who report to me; the whole register for HR. A leave is requested with the leave form, never typed here. */
export function LeavePage() {
  const { t, fmt } = useT();
  const L = t.leave;
  const route = useRoute();
  const { ready, can } = useReady();
  const view: View = route.query.get('view') === 'team' ? 'team' : route.query.get('view') === 'all' ? 'all' : 'mine';
  const r = useResource((signal) => api<LeaveList>('GET', `/staff/leave?view=${view}`, { signal }), [view], ['forms', 'leave']);
  const mayRequest = can('forms.entry.create') || !!ready.access.selfService;
  return (
    <Shell crumbs={[{ label: L.title }]}>
      <PageHeader title={L.title} sub={L.sub}>
        {mayRequest && <Button variant="primary" onClick={() => navigate('/forms/new', { form: 'leave' })} data-request-leave><Plus className="size-4" />{L.request}</Button>}
      </PageHeader>
      <Loaded r={r}>{(d) => {
        const options: { value: View; label: string }[] = [{ value: 'mine', label: L.mine }, ...(d.hasTeam || view === 'team' ? [{ value: 'team' as View, label: L.team }] : []), ...(d.canAll ? [{ value: 'all' as View, label: L.all }] : [])];
        const who = (e: LeaveEntry) => (e.person.userId ? d.names[e.person.userId] ?? '—' : e.person.name ?? '—');
        return (
          <Panel title={L.title} icon={<CalendarDays className="size-4" />} flush actions={options.length > 1 ? (
            <Segmented ariaLabel={L.title} value={view} onChange={(v) => navigate('/leave', { view: v === 'mine' ? undefined : v }, { replace: true })} options={options} />
          ) : undefined}>
            {d.items.length === 0 ? <p className="p-4 text-sm text-fg-2" data-leave-empty>{view === 'mine' ? L.noneMine : L.none}</p> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[720px] text-sm" data-leave-table>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    {view !== 'mine' && <th>{L.person}</th>}<th>{L.type}</th><th>{L.from}</th><th>{L.to}</th><th>{L.days}</th><th>{L.form}</th><th>{L.status}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {d.items.map((e) => (
                      <tr key={e.id} className={e.status === 'cancelled' ? 'text-fg-3 [&>td]:px-3 [&>td]:py-2' : '[&>td]:px-3 [&>td]:py-2'} data-leave-row>
                        {view !== 'mine' && <td>{who(e)}</td>}
                        <td>{e.type ? (L.types as Record<string, string>)[e.type] ?? e.type : '—'}</td>
                        <td className="num">{fmt.date(e.from)}</td><td className="num">{e.to ? fmt.date(e.to) : '—'}</td><td className="num">{e.days === null ? '—' : fmt.num(e.days)}</td>
                        <td><button type="button" className="num text-accent underline" onClick={() => navigate(`/forms/${e.submission.id}`)} dir="ltr">{e.submission.number ?? L.open}</button></td>
                        <td><Badge tone={e.status === 'approved' ? 'success' : 'neutral'}>{L.statuses[e.status]}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        );
      }}</Loaded>
    </Shell>
  );
}
