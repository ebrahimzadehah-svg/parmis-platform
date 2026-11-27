/* Landing page of a business module (#/m/<key>): never an empty screen. Not in the subscription: say so (no data shown,
   the API refuses anyway). In the subscription but not built yet: say it is coming. */
import { Button, Panel } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert } from '@/lib/ui';
import { moduleOf, visibleModules } from '@/modules/registry';
import { useProjects } from '@/lib/project';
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
      {!m || !visible ? <Alert>{t.modulePage.notEntitled}</Alert> : m.pages.some((p) => p.scope === 'project') ? <ProjectChooser tab={m.pages.find((p) => p.scope === 'project')!.path} /> : (
        <Panel>
          <div className="flex items-start gap-3"><m.icon className="size-6 text-accent-text" /><p className="text-sm text-fg-2">{t.modulePage.coming}</p></div>
        </Panel>
      )}
      <Button className="mt-3" variant="secondary" onClick={() => navigate('/')}>{t.nav.home}</Button>
    </Shell>
  );
}

/* A module that works inside a project: its pages are tabs of the project workspace */
function ProjectChooser({ tab }: { tab: string }) {
  const { t } = useT();
  const projects = useProjects();
  const items = projects.data?.items ?? [];
  return (
    <Panel>
      <p className="mb-3 text-sm text-fg-2">{items.length ? t.modulePage.chooseProject : t.modulePage.noProject}</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((p) => (
          <button key={p.id} type="button" onClick={() => navigate(`/p/${p.id}`, { tab })} className="rounded-lg border border-line p-3 text-start text-sm hover:border-line-strong">
            <span className="font-medium">{p.code}</span> <span className="text-fg-2">{p.name}</span>
          </button>
        ))}
      </div>
    </Panel>
  );
}
