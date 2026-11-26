import { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge, Button, Empty, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { routeForLink } from '@/lib/links';
import { navigate } from '@/lib/router';
import type { Notification } from '@/lib/types';
import { useCounts } from '@/shell/counts';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, useNotificationText } from './common';

/* In-app notifications of the active company (NOTIFICATION 2); the unread count is live (SSE) */
export function NotificationsPage() {
  const { t, fmt } = useT();
  const counts = useCounts();
  const text = useNotificationText();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const r = useResource((signal) => api<{ items: Notification[]; unread: number }>('GET', `/notification/items${filter === 'unread' ? '?unread=1' : ''}`, { signal }), [filter], ['notifications']);
  const mark = async (ids: string[] | 'all') => { await api('POST', '/notification/items/read', { body: { ids } }); invalidate('notifications'); counts.refresh(); };
  return (
    <Shell crumbs={[{ label: t.nav.notifications }]}>
      <PageHeader title={t.notifications.title} sub={counts.live ? <Badge tone="success">{t.notifications.live}</Badge> : undefined}>
        <Segmented ariaLabel={t.notifications.title} value={filter} onChange={setFilter} options={[{ value: 'all', label: t.common.all }, { value: 'unread', label: t.notifications.unreadOnly }]} />
        <Button variant="secondary" size="sm" disabled={counts.unread === 0} onClick={() => void mark('all')}><CheckCheck className="size-4" />{t.notifications.markAllRead}</Button>
      </PageHeader>
      <Loaded r={r}>{(d) => d.items.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface"><Empty><Bell className="mx-auto mb-2 size-6 text-fg-3" />{t.notifications.empty}</Empty></div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {d.items.map((n) => (
            <li key={n.id}>
              <button type="button" className="flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-surface-2" onClick={() => {
                if (!n.read) void mark([n.id]);
                const to = routeForLink(n.link);
                if (to) navigate(to);
              }}>
                <span aria-hidden className={n.read ? 'mt-1.5 size-2 shrink-0 rounded-full' : 'mt-1.5 size-2 shrink-0 rounded-full bg-accent'} />
                <span className="min-w-0 flex-1">
                  <span className={n.read ? 'block text-sm text-fg' : 'block text-sm font-semibold text-fg'}>{text(n).title}</span>
                  {text(n).body && <span className="mt-0.5 block text-sm text-fg-2">{text(n).body}</span>}
                </span>
                <span className="shrink-0 text-xs text-fg-2" title={fmt.dateTime(n.createdAt)}>{fmt.ago(n.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}</Loaded>
    </Shell>
  );
}
