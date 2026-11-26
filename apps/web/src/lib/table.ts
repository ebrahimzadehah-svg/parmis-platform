/* DataTable wiring shared by the pages: language, Intl formats and per-user, per-company saved views in this browser
   (localStorage; a server-backed adapter on the user profile replaces it without changing the pages). */
import { useMemo } from 'react';
import { createStorageAdapter, defaultTableFormat, type TableStateAdapter } from '@pax/ui/table';
import { usePrefs } from './prefs';
import { useReady } from './session';

export function useTableSetup(key: string): { adapter: TableStateAdapter; lang: 'fa' | 'en' | 'fr'; format: ReturnType<typeof defaultTableFormat> } {
  const { lang } = usePrefs();
  const { ready } = useReady();
  const adapter = useMemo(() => createStorageAdapter(`pax.web.table.${ready.user.id}.${ready.company.tenantId}.${key}`), [ready.user.id, ready.company.tenantId, key]);
  const format = useMemo(() => defaultTableFormat(lang), [lang]);
  return { adapter, lang, format };
}
