/* DataTable wiring shared by the pages: language, Intl formats and the member's saved views and column choices, kept
   on the server per member and company (GET/PUT /company-core/me/settings/table.<name>) so they follow the user to every
   device. The browser keeps a copy so the table shows at once; the server copy wins when it arrives before first paint. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createStorageAdapter, defaultTableFormat, type SavedView, type TablePrefs, type TableStateAdapter } from '@pax/ui/table';
import { api } from './api';
import { usePrefs } from './prefs';
import { useReady } from './session';

interface Stored { views?: SavedView[]; prefs?: TablePrefs }

export function useTableSetup(key: string): { adapter: TableStateAdapter; lang: 'fa' | 'en' | 'fr'; format: ReturnType<typeof defaultTableFormat>; ready: boolean } {
  const { lang } = usePrefs();
  const { ready: session } = useReady();
  const local = useMemo(() => createStorageAdapter(`pax.web.table.${session.user.id}.${session.company.tenantId}.${key}`), [session.user.id, session.company.tenantId, key]);
  const state = useRef<Stored>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    state.current = { views: local.loadViews(), prefs: local.loadPrefs() };
    setReady(false);
    api<{ value: Stored | null }>('GET', `/company-core/me/settings/table.${key}`, { quiet: true })
      .then((r) => {
        if (!live) return;
        if (r.value) {
          state.current = { views: r.value.views ?? [], prefs: r.value.prefs ?? {} };
          local.saveViews(state.current.views ?? []); local.savePrefs(state.current.prefs ?? {});
        }
      }, () => undefined)
      .finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [key, local]);

  const adapter = useMemo<TableStateAdapter>(() => {
    const push = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { void api('PUT', `/company-core/me/settings/table.${key}`, { body: { value: state.current }, quiet: true }).catch(() => undefined); }, 800);
    };
    return {
      loadViews: () => state.current.views ?? [],
      saveViews: (views) => { state.current = { ...state.current, views }; local.saveViews(views); push(); },
      loadPrefs: () => state.current.prefs ?? {},
      savePrefs: (prefs) => { state.current = { ...state.current, prefs }; local.savePrefs(prefs); push(); },
    };
  }, [key, local]);

  const format = useMemo(() => defaultTableFormat(lang), [lang]);
  return { adapter, lang, format, ready };
}
