/* Landing page of a business module (#/m/<key>): never an empty screen. Not in the subscription: say so (no data shown,
   the API refuses anyway). In the subscription but not built yet: say it is coming. */
import { Button, Panel } from '@pax/ui';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert } from '@/lib/ui';
import { BUSINESS_MODULES, moduleOf, visibleModules } from '@/modules/registry';
import { useProjects } from '@/lib/project';
import { Shell } from '@/shell/shell';
import { PageHeader } from './common';
import { useRoute } from '@/lib/router';
import { ResourceLibrary } from './schedule/resources';
import { PortfolioPage } from './schedule/portfolio';

export function ModulePage({ moduleKey }: { moduleKey: string }) {
  const { t } = useT();
  const { ready } = useReady();
  const m = moduleOf(moduleKey);
  const name = (t.moduleNames as Record<string, string>)[moduleKey] ?? moduleKey;
  const visible = m && visibleModules(ready.access.modules, ready.access.permissions).some((x) => x.key === moduleKey);
  const route = useRoute();
  /* the company's resource library (PC-6): a company page of project controls */
  if (moduleKey === 'project-controls' && route.segments[2] === 'resource-library') {
    return (
      <Shell crumbs={[{ label: t.nav.modules, path: '/m' }, { label: name, path: '/m/project-controls' }, { label: t.res.library.title }]}>
        <PageHeader title={t.res.library.title} />
        {visible ? <ResourceLibrary /> : <Alert>{t.modulePage.notEntitled}</Alert>}
      </Shell>
    );
  }
  /* F-110: the CEO view of every project, a company page of project controls */
  if (moduleKey === 'project-controls' && route.segments[2] === 'portfolio') {
    return (
      <Shell crumbs={[{ label: t.nav.modules, path: '/m' }, { label: name, path: '/m/project-controls' }, { label: t.pc1.ceo.title }]}>
        <PageHeader title={t.pc1.ceo.title} />
        {visible ? <PortfolioPage /> : <Alert>{t.modulePage.notEntitled}</Alert>}
      </Shell>
    );
  }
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

/* All modules (#/m): the ones the company uses (entitled and permitted) and the rest, honestly marked as not in the
   subscription; no activity or figures for those (ADR-029, docs/design/COMPANY_WORKSPACE_UX.md). */
export function ModulesPage() {
  const { t } = useT();
  const { ready } = useReady();
  const mine = visibleModules(ready.access.modules, ready.access.permissions);
  const others = BUSINESS_MODULES.filter((m) => !mine.some((x) => x.key === m.key));
  const name = (k: string) => (t.moduleNames as Record<string, string>)[k] ?? k;
  const tile = (m: (typeof BUSINESS_MODULES)[number], on: boolean) => (
    <button key={m.key} type="button" disabled={!on} onClick={() => navigate(`/m/${m.key}`)}
      className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3 text-start text-sm transition-colors enabled:hover:border-line-strong disabled:opacity-60">
      <span className={on ? 'flex size-9 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent-text' : 'flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-fg-3'}><m.icon className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{name(m.key)}</span><span className="block truncate text-xs text-fg-2">{on ? t.modulePage.active : t.modulePage.available}</span></span>
    </button>
  );
  return (
    <Shell crumbs={[{ label: t.modulePage.launcherTitle }]}>
      <PageHeader title={t.modulePage.launcherTitle} sub={t.modulePage.launcherSub} />
      {mine.length > 0 && <><h2 className="mb-2 text-sm font-semibold">{t.modulePage.active}</h2><div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{mine.map((m) => tile(m, true))}</div></>}
      <h2 className="mb-1 text-sm font-semibold">{t.modulePage.available}</h2>
      <p className="mb-2 text-xs text-fg-2">{t.modulePage.availableHint}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{others.map((m) => tile(m, false))}</div>
    </Shell>
  );
}
