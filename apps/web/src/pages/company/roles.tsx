import { useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { Badge, Button, Code, Collapsible, CollapsibleContent, CollapsibleTrigger, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { Role } from '@/lib/types';
import { FormDialog, TextField, useStepUp, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, roleName } from '../common';

interface TemplateState { roleKey: string; name: { fa: string; en: string; fr: string }; customized: boolean; add: string[]; remove: string[]; state: 'current' | 'proposal'; installedVersion: number | null; latestVersion: number }

/* Roles of the company (from the shipped templates, PERMISSION_MODEL 4). Editing custom roles comes with 6.2. */
export function RolesPage() {
  const { t, lang, fmt } = useT();
  const r = useResource((signal) => api<{ items: Role[] }>('GET', '/company-core/roles', { signal }), [], ['roles']);
  return (
    <Shell crumbs={[{ label: t.nav.company }, { label: t.nav.roles }]}>
      <PageHeader title={t.roles.title} />
      <Proposals />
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

/* Template updates (PERMISSION_MODEL 6-1): roles the company has not edited follow their template by themselves; an edited
   role shows here what its template would change, and the administrator decides. */
function Proposals() {
  const { t, lang, fmt } = useT();
  const { can } = useReady();
  const stepUp = useStepUp(); const toast = useToast();
  const r = useResource((signal) => api<{ items: TemplateState[] }>('GET', '/company-core/role-templates', { signal }), [], ['roles']);
  const [taking, setTaking] = useState<{ s: TemplateState; mode: 'add' | 'reset' } | null>(null);
  const [why, setWhy] = useState('');
  const open = (r.data?.items ?? []).filter((x) => x.state === 'proposal' && x.customized);
  if (!open.length) return null;
  const manage = can('company-core.role.manage');
  return (
    <>
      <Panel title={t.roles.proposals} icon={<Sparkles className="size-4" />} meta={t.roles.proposalsSub} className="mb-3">
        <ul className="flex flex-col divide-y divide-line text-sm">
          {open.map((x) => (
            <li key={x.roleKey} className="flex flex-col gap-2 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{x.name[lang] ?? x.roleKey}</span>
                {x.add.length > 0 && <Badge tone="success">{fill(t.roles.adds, { n: fmt.num(x.add.length) })}</Badge>}
                {x.remove.length > 0 && <Badge tone="warning">{fill(t.roles.removes, { n: fmt.num(x.remove.length) })}</Badge>}
                {manage && <span className="ms-auto flex gap-2">
                  {x.add.length > 0 && <Button size="sm" variant="secondary" onClick={() => { setWhy(''); setTaking({ s: x, mode: 'add' }); }}>{t.roles.takeAdd}</Button>}
                  <Button size="sm" variant="ghost" onClick={() => { setWhy(''); setTaking({ s: x, mode: 'reset' }); }}>{t.roles.reset}</Button>
                </span>}
              </div>
              <ul className="flex flex-wrap gap-1">
                {x.add.map((p) => <li key={p}><Code className="text-2xs">+ {p}</Code></li>)}
                {x.remove.map((p) => <li key={p}><Code className="text-2xs">− {p}</Code></li>)}
              </ul>
            </li>
          ))}
        </ul>
      </Panel>
      <FormDialog open={taking !== null} onOpenChange={(o) => { if (!o) setTaking(null); }} title={taking?.mode === 'reset' ? t.roles.reset : t.roles.takeAdd}
        description={taking?.mode === 'reset' ? t.roles.resetSub : t.roles.takeAddSub} submitLabel={t.common.save} canSubmit={why.trim().length >= 3}
        onSubmit={async () => { await stepUp(() => api('POST', `/company-core/role-templates/${taking!.s.roleKey}/apply`, { body: { mode: taking!.mode, reason: why.trim() } })); invalidate('roles'); toast(t.common.saved); }}>
        <TextField label={t.members.reason} value={why} onChange={setWhy} hint={t.members.reasonHint} />
      </FormDialog>
    </>
  );
}
