/* Live counters of the shell: unread notifications (Server-Sent Events from /notification/stream, polling as the fallback,
   NOTIFICATION 3) and open approvals (re-read on focus and when a decision is made). */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, API_BASE } from '@/lib/api';
import { invalidate } from '@/lib/data';
import type { InboxItem } from '@/lib/types';

interface Counts { unread: number; inbox: number; live: boolean; refresh: () => void }
const Ctx = createContext<Counts>({ unread: 0, inbox: 0, live: false, refresh: () => undefined });

export function CountsProvider({ tenantId, children }: { tenantId: string; children: ReactNode }) {
  const [unread, setUnread] = useState(0);
  const [inbox, setInbox] = useState(0);
  const [live, setLive] = useState(false);

  const refresh = useCallback(() => {
    api<{ unread: number }>('GET', '/notification/items?unread=1', { quiet: true }).then((r) => setUnread(r.unread), () => undefined);
    api<{ items: InboxItem[] }>('GET', '/workflow/inbox', { quiet: true }).then((r) => setInbox(r.items.length), () => undefined);
  }, []);

  useEffect(() => {
    refresh();
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let last = -1;
    const startPolling = () => { if (!poll) poll = setInterval(refresh, 60_000); };
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`${API_BASE}/notification/stream`, { withCredentials: true });
      es.addEventListener('open', () => setLive(true));
      es.addEventListener('unread', (e) => {
        const n = Number((JSON.parse((e as MessageEvent<string>).data) as { unread: number }).unread);
        setUnread(n);
        /* a new notification usually means a new task or decision: refresh the lists that show them */
        if (last !== -1 && n > last) { invalidate('notifications', 'inbox'); refresh(); }
        last = n;
      });
      es.addEventListener('error', () => { setLive(false); if (es?.readyState === EventSource.CLOSED) startPolling(); });
    } else startPolling();
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => { es?.close(); if (poll) clearInterval(poll); window.removeEventListener('focus', onFocus); };
  }, [tenantId, refresh]);

  const value = useMemo(() => ({ unread, inbox, live, refresh }), [unread, inbox, live, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useCounts = () => useContext(Ctx);
