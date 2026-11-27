/* Console activity log: every console action with who, when and the reason; sign-in steps on demand */
import { useState } from 'react';
import { Button, Panel, Switch } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import type { EventRow } from '@/lib/types';
import { Shell } from '@/shell';
import { EmptyRow, Loaded, PageHeader, eventText } from './common';

export function ActivityPage() {
  const { t, fmt } = useT();
  const [signIns, setSignIns] = useState(false);
  const [before, setBefore] = useState<string | undefined>();
  const [more, setMore] = useState<EventRow[]>([]);
  const r = useResource((signal) => api<{ items: EventRow[] }>('GET', `/console/events?actions=${signIns ? '0' : '1'}`, { signal }), [signIns], ['tenants', 'catalogue', 'flags', 'staff']);
  const rows = [...(r.data?.items ?? []), ...more];
  const detail = (e: EventRow) => {
    const d = e.detail ?? {};
    const parts = [d.reason, d.code, d.key, d.slug, d.name].filter((x): x is string => typeof x === 'string');
    return parts.join(' · ');
  };
  return (
    <Shell crumbs={[{ label: t.nav.activity }]}>
      <PageHeader title={t.nav.activity} sub={t.activity.sub}>
        <label className="flex items-center gap-2 text-sm"><Switch checked={signIns} onCheckedChange={(v) => { setSignIns(v); setMore([]); setBefore(undefined); }} />{t.activity.signIns}</label>
      </PageHeader>
      <Loaded r={r}>{() => rows.length === 0 ? <Panel><EmptyRow>{t.activity.empty}</EmptyRow></Panel> : (
        <Panel flush>
          <ul className="divide-y divide-line">
            {rows.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm">
                <span className="w-36 shrink-0 text-xs text-fg-2">{fmt.dateTime(e.at)}</span>
                <span className={e.succeeded ? 'font-medium' : 'font-medium text-danger'}>{eventText(t, e)}{!e.succeeded && ` (${t.activity.failed})`}</span>
                <span className="text-xs text-fg-2">{e.staffName ?? e.email ?? '—'}</span>
                {detail(e) && <span className="basis-full ps-[9.75rem] text-xs text-fg-2">{detail(e)}</span>}
              </li>
            ))}
          </ul>
          {(r.data?.items.length ?? 0) >= 100 && before !== 'end' && (
            <div className="border-t border-line p-3 text-center"><Button size="sm" variant="secondary" onClick={async () => {
              const last = rows[rows.length - 1]!;
              const next = await api<{ items: EventRow[] }>('GET', `/console/events?actions=${signIns ? '0' : '1'}&before=${encodeURIComponent(String(last.at))}`);
              setMore((m) => [...m, ...next.items]); setBefore(next.items.length < 100 ? 'end' : String(next.items[next.items.length - 1]?.at));
            }}>{t.activity.more}</Button></div>
          )}
        </Panel>
      )}</Loaded>
    </Shell>
  );
}
