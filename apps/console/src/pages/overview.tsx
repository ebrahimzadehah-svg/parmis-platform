/* Console overview: companies, catalogue state and the latest console actions */
import { Boxes, Building2, Lock, PackageCheck } from 'lucide-react';
import { KpiTile, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useStaff } from '@/lib/session';
import type { Overview } from '@/lib/types';
import { Shell } from '@/shell';
import { EmptyRow, Loaded, PageHeader, eventText } from './common';

export function OverviewPage() {
  const { t, fmt, fill } = useT();
  const { staff } = useStaff();
  const r = useResource((signal) => api<Overview>('GET', '/console/overview', { signal }), [], ['tenants', 'catalogue']);
  return (
    <Shell crumbs={[{ label: t.nav.overview }]}>
      <PageHeader title={fill(t.overview.hello, { name: staff.displayName })} sub={t.overview.sub} />
      <Loaded r={r}>{(o) => (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiTile label={t.overview.companies} value={fmt.num(o.companies.total)} icon={<Building2 />} sub={fill(t.overview.activeOf, { n: fmt.num(o.companies.byStatus.active ?? 0) })} onClick={() => navigate('/companies')} />
            <KpiTile label={t.overview.locked} value={fmt.num(o.companies.byStatus.locked ?? 0)} icon={<Lock />} tone={(o.companies.byStatus.locked ?? 0) > 0 ? 'warning' : undefined} onClick={() => navigate('/companies', { status: 'locked' })} />
            <KpiTile label={t.overview.modules} value={fmt.num((o.modules.ga ?? 0) + (o.modules.beta ?? 0))} icon={<Boxes />}
              sub={fill(t.overview.modulesSub, { soon: fmt.num(o.modules['coming-soon'] ?? 0), planned: fmt.num(o.modules.planned ?? 0) })} onClick={() => navigate('/catalogue', { tab: 'modules' })} />
            <KpiTile label={t.overview.sellable} value={fmt.num(o.items.active ?? 0)} icon={<PackageCheck />} sub={fill(t.overview.drafts, { n: fmt.num(o.items.draft ?? 0) })} onClick={() => navigate('/catalogue')} />
          </div>
          {(o.modules.ga ?? 0) + (o.modules.beta ?? 0) === 0 && <p className="rounded-md border border-line bg-surface-2 p-3 text-sm text-fg-2">{t.overview.nothingSellable}</p>}
          <Panel title={t.overview.recent} flush>
            {o.recent.length === 0 ? <EmptyRow>{t.activity.empty}</EmptyRow> : (
              <ul className="divide-y divide-line">
                {o.recent.map((e) => <li key={e.id} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 flex-1 truncate">{eventText(t, e)}</span><span className="text-xs text-fg-2">{e.staffName ?? '—'}</span><span className="text-xs text-fg-2">{fmt.ago(e.at)}</span></li>)}
              </ul>
            )}
          </Panel>
        </div>
      )}</Loaded>
    </Shell>
  );
}
