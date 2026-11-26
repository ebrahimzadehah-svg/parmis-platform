import { Lock } from 'lucide-react';
import { Badge, Code, Collapsible, CollapsibleContent, CollapsibleTrigger, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import type { Role } from '@/lib/types';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, roleName } from '../common';

/* Roles of the company (from the shipped templates, PERMISSION_MODEL 4). Editing custom roles comes with 6.2. */
export function RolesPage() {
  const { t, lang, fmt } = useT();
  const r = useResource((signal) => api<{ items: Role[] }>('GET', '/company-core/roles', { signal }), []);
  return (
    <Shell crumbs={[{ label: t.nav.company }, { label: t.nav.roles }]}>
      <PageHeader title={t.roles.title} />
      <Loaded r={r}>{(d) => (
        <div className="grid gap-3 md:grid-cols-2">
          {d.items.map((role) => (
            <Panel key={role.id} title={roleName(role.name, lang, role.key)} icon={role.locked ? <Lock /> : undefined}
              actions={<>{role.locked && <Badge>{t.roles.locked}</Badge>}<Badge variant="outline">{t.roles.maxScope}: {(t.members.scopes as Record<string, string>)[role.maxScope] ?? role.maxScope}</Badge></>}>
              <div className="flex flex-col gap-2 text-sm">
                {role.assignableToExternal && <span className="text-xs text-fg-2">{t.roles.external}</span>}
                <Collapsible>
                  <CollapsibleTrigger className="text-sm font-medium text-accent-text hover:underline">{fill(t.roles.permissions, { n: fmt.num(role.permissions.length) })}</CollapsibleTrigger>
                  <CollapsibleContent>
                    <ul className="mt-2 flex flex-wrap gap-1">{role.permissions.map((p) => <li key={p}><Code className="text-2xs">{p}</Code></li>)}</ul>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            </Panel>
          ))}
        </div>
      )}</Loaded>
    </Shell>
  );
}
