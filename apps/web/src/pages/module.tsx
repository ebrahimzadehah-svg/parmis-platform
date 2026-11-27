/* Landing page of a business module (#/m/<key>): never an empty screen. Not in the subscription: say so (no data shown,
   the API refuses anyway). In the subscription but not built yet: say it is coming. */
import { Button, Panel } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert } from '@/lib/ui';
import { moduleOf, visibleModules } from '@/modules/registry';
import { Shell } from '@/shell/shell';
import { PageHeader } from './common';

export function ModulePage({ moduleKey }: { moduleKey: string }) {
  const { t } = useT();
  const { ready } = useReady();
  const m = moduleOf(moduleKey);
  const name = (t.moduleNames as Record<string, string>)[moduleKey] ?? moduleKey;
  const visible = m && visibleModules(ready.access.modules, ready.access.permissions).some((x) => x.key === moduleKey);
  return (
    <Shell crumbs={[{ label: t.nav.modules }, { label: name }]}>
      <PageHeader title={name} />
      {!m || !visible ? <Alert>{t.modulePage.notEntitled}</Alert> : (
        <Panel>
          <div className="flex items-start gap-3"><m.icon className="size-6 text-accent-text" /><p className="text-sm text-fg-2">{t.modulePage.coming}</p></div>
        </Panel>
      )}
      <Button className="mt-3" variant="secondary" onClick={() => navigate('/')}>{t.nav.home}</Button>
    </Shell>
  );
}
