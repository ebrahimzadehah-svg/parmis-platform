import { useMemo, useState } from 'react';
import { createColumnHelper, type ColumnDef } from '@tanstack/react-table';
import { Ban, KeyRound, Plus, RotateCcw, Trash2, UserPlus } from 'lucide-react';
import { navigate } from '@/lib/router';
import { Avatar, Badge, Button, Checkbox, EmptyState, Panel } from '@pax/ui';
import { DataTable, type FilterField, type SavedView } from '@pax/ui/table';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { useTableSetup } from '@/lib/table';
import type { Assignment, LegalEntity, Member, OrgUnit, Project, Role } from '@/lib/types';
import { ConfirmDialog, FormDialog, SelectField, TextField, errorText, useStepUp, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, Loading, PageHeader, StatusBadge, avatarName, roleName } from '../common';

const VIEWS: SavedView[] = [
  { id: 'active', builtIn: 'active', filters: [{ id: 'a', field: 'status', op: 'is', value: 'active' }], group: 'none' },
  { id: 'all', builtIn: 'all', filters: [], group: 'none' },
];
/* Scope widths, widest first (PERMISSION_MODEL 2-3): a role is assigned at its maximum scope or narrower */
const SCOPE_ORDER = ['company', 'legal-entity', 'org-unit', 'project', 'own'] as const;
type ScopeType = (typeof SCOPE_ORDER)[number];

/* Members and their roles (company-core 3.4). Assigning, revoking and suspending are sensitive: they ask for the
   password again (step-up) and are written to the audit trail with the reason. */
export function MembersPage() {
  const { t } = useT();
  const { can } = useReady();
  const r = useResource(async (signal) => {
    const [m, roles] = await Promise.all([
      api<{ items: Member[] }>('GET', '/company-core/members', { signal }),
      can('company-core.role.view') ? api<{ items: Role[] }>('GET', '/company-core/roles', { signal }) : Promise.resolve({ items: [] as Role[] }),
    ]);
    return { members: m.items, roles: roles.items };
  }, [], ['members']);
  const [inviting, setInviting] = useState(false);
  return (
    <Shell crumbs={[{ label: t.nav.company }, { label: t.nav.members }]}>
      <PageHeader title={t.members.title}>
        {can('company-core.member.invite') && <Button variant="primary" onClick={() => setInviting(true)}><UserPlus className="size-4" />{t.members.invite}</Button>}
      </PageHeader>
      <Loaded r={r}>{(d) => <>
        <MemberTable members={d.members} roles={d.roles} />
        {inviting && <InviteDialog roles={d.roles} onClose={() => setInviting(false)} />}
      </>}</Loaded>
    </Shell>
  );
}

function MemberTable({ members, roles }: { members: Member[]; roles: Role[] }) {
  const { t } = useT();
  const { ready } = useReady();
  const { adapter, lang, format, ready: viewsReady } = useTableSetup('members');
  const status = (s: string) => (t.status as Record<string, string>)[s] ?? s;
  const columns = useMemo<ColumnDef<Member, any>[]>(() => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const ch = createColumnHelper<Member>();
    return [
      ch.accessor((m) => m.displayName ?? '', { id: 'name', header: t.common.name, size: 240, meta: { label: t.common.name, kind: 'text', sticky: true },
        cell: ({ row }) => <span className="flex min-w-0 items-center gap-2"><Avatar name={avatarName(row.original.displayName)} seed={row.original.userId} size={20} /><span className="truncate font-medium">{row.original.displayName ?? t.common.unknownPerson}</span>{row.original.userId === ready.user.id && <Badge>{t.common.you}</Badge>}</span> }),
      ch.accessor((m) => m.email ?? '', { id: 'email', header: t.common.email, size: 240, meta: { label: t.common.email, kind: 'text' }, cell: ({ getValue }) => <span className="truncate text-fg-2" dir="ltr">{getValue()}</span> }),
      ch.accessor('memberType', { id: 'kind', header: t.members.memberType, size: 130, meta: { label: t.members.memberType, kind: 'enum' }, cell: ({ getValue }) => <span className="text-fg-2">{status(getValue())}</span> }),
      ch.accessor('status', { id: 'status', header: t.common.status, size: 120, meta: { label: t.common.status, kind: 'status' }, cell: ({ getValue }) => <StatusBadge status={getValue()} /> }),
    ];
  }, [t, ready.user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const fields = useMemo<FilterField<Member>[]>(() => [
    { id: 'status', label: t.common.status, kind: 'status', get: (m) => m.status, options: ['active', 'suspended', 'ended'].map((s) => ({ value: s, label: status(s) })) },
    { id: 'kind', label: t.members.memberType, kind: 'enum', get: (m) => m.memberType, options: [...new Set(members.map((m) => m.memberType))].map((s) => ({ value: s, label: status(s) })) },
  ], [t, members]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!viewsReady) return <Loading />;
  return (
    <DataTable<Member>
      data={members} columns={columns} getRowId={(m) => m.id} ariaLabel={t.members.title} lang={lang} format={format}
      filterFields={fields} searchText={(m) => `${m.displayName ?? ''} ${m.email ?? ''}`} searchPlaceholder={t.common.search}
      views={VIEWS} viewLabel={(v) => (v.builtIn === 'active' ? t.status.active : v.builtIn === 'all' ? t.common.all : v.name ?? '')}
      adapter={adapter} initialSorting={[{ id: 'name', desc: false }]} sortableColumns={['name', 'email', 'status']}
      card={{ title: 'name', subtitle: 'email', status: 'status' }}
      renderDetail={(m) => <MemberDetail member={m} roles={roles} all={members} />} detailTitle={(m) => m.displayName ?? t.common.unknownPerson}
      exportFileName="pax-members.csv" enableCsv pagination={{ pageSizes: [25, 50, 100], initialPageSize: 25 }}
      appearance={{ framed: true, headerBg: 'canvas', viewsStyle: 'tabs', toolbar: 'full' }}
    />
  );
}

function MemberDetail({ member, roles, all }: { member: Member; roles: Role[]; all: Member[] }) {
  const { t, lang, fmt } = useT();
  const { ready, can, refresh } = useReady();
  const stepUp = useStepUp();
  const toast = useToast();
  const assignments = useResource((signal) => (can('company-core.role.view') ? api<{ items: Assignment[] }>('GET', `/company-core/members/${member.id}/assignments`, { signal }) : Promise.resolve({ items: [] })), [member.id], ['assignments']);
  const [assigning, setAssigning] = useState(false);
  const [revoking, setRevoking] = useState<Assignment | null>(null);
  const [suspending, setSuspending] = useState(false);
  const role = (key: string) => roles.find((r) => r.key === key);
  const self = member.userId === ready.user.id;
  return (
    <div className="flex flex-col gap-4 p-4">
      <dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-fg-2">{t.common.email}</dt><dd dir="ltr" className="truncate text-start">{member.email}</dd>
        <dt className="text-fg-2">{t.members.memberType}</dt><dd>{(t.status as Record<string, string>)[member.memberType] ?? member.memberType}</dd>
        <dt className="text-fg-2">{t.common.status}</dt><dd><StatusBadge status={member.status} /></dd>
        {/* ADR-056: the line manager approves this person's personal requests (leave, trip orders…) */}
        <dt className="text-fg-2">{t.members.manager}</dt>
        <dd data-line-manager>{can('company-core.member.manage') && member.status === 'active' ? (
          <select aria-label={t.members.manager} value={member.managerId ?? ''} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm"
            onChange={async (e) => {
              try { await api('PUT', `/company-core/members/${member.id}/manager`, { body: { managerId: e.target.value || null } }); invalidate('members'); toast(t.common.saved); }
              catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); }
            }}>
            <option value="">{t.members.noManager}</option>
            {all.filter((m) => m.id !== member.id && m.status === 'active').map((m) => <option key={m.id} value={m.id}>{m.displayName ?? m.email ?? m.id}</option>)}
          </select>
        ) : (all.find((m) => m.id === member.managerId)?.displayName ?? t.members.noManager)}</dd>
      </dl>
      {can('company-core.role.view') && (
        <Panel title={t.members.assignments} flush actions={can('company-core.role.assign') && member.status === 'active' ? <Button size="sm" variant="secondary" onClick={() => setAssigning(true)}><Plus className="size-3.5" />{t.members.assign}</Button> : undefined}>
          <Loaded r={assignments}>{(d) => d.items.length === 0 ? <EmptyState title={t.members.noAssignments} /> : (
            <ul className="divide-y divide-line">{d.items.map((a) => (
              <li key={a.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{role(a.roleKey) ? roleName(role(a.roleKey)!.name, lang, a.roleKey) : a.roleKey}</div>
                  <div className="text-xs text-fg-2">{(t.members.scopes as Record<string, string>)[a.scope.type] ?? a.scope.type}{a.scope.includeDescendants ? `${fmt.sep}${t.members.includeDescendants}` : ''}{a.binding === 'member-of' ? `${fmt.sep}${t.members.bindingMemberOf}` : ''}{fmt.sep}{a.validTo ? `${t.members.validTo} ${fmt.date(a.validTo)}` : t.members.permanent}</div>
                  {a.reason && <div className="mt-0.5 text-xs text-fg-3">{a.reason}</div>}
                </div>
                {can('company-core.role.assign') && <Button size="icon-sm" variant="ghost" aria-label={t.members.revoke} onClick={() => setRevoking(a)}><Trash2 className="size-4" /></Button>}
              </li>))}</ul>)}
          </Loaded>
        </Panel>
      )}
      {can('company-core.role.view') && <div><Button size="sm" variant="secondary" onClick={() => navigate(`/members/${member.id}/access`)}><KeyRound className="size-3.5" />{t.access.open}</Button></div>}
      {can('company-core.member.manage') && !self && member.status !== 'ended' && (
        <div>
          {member.status === 'active'
            ? <Button size="sm" variant="danger" onClick={() => setSuspending(true)}><Ban className="size-3.5" />{t.members.suspend}</Button>
            : <Button size="sm" variant="secondary" onClick={() => setSuspending(true)}><RotateCcw className="size-3.5" />{t.members.reactivate}</Button>}
        </div>
      )}
      {assigning && <AssignDialog member={member} roles={roles} onClose={() => setAssigning(false)} />}
      <ConfirmDialog open={revoking !== null} onOpenChange={(o) => { if (!o) setRevoking(null); }} title={t.members.revokeConfirm} confirmLabel={t.members.revoke} danger
        onConfirm={async () => {
          await stepUp(() => api('DELETE', `/company-core/role-assignments/${revoking!.id}`));
          invalidate('assignments'); toast(t.common.saved); if (self) void refresh();
        }} />
      <ConfirmDialog open={suspending} onOpenChange={setSuspending} title={member.status === 'active' ? t.members.suspendConfirm : t.members.reactivate} confirmLabel={member.status === 'active' ? t.members.suspend : t.members.reactivate} danger={member.status === 'active'}
        onConfirm={async () => {
          await stepUp(() => api('PUT', `/company-core/members/${member.id}/status`, { body: { status: member.status === 'active' ? 'suspended' : 'active' } }));
          invalidate('members'); toast(t.common.saved);
        }} />
    </div>
  );
}

function AssignDialog({ member, roles, onClose }: { member: Member; roles: Role[]; onClose: () => void }) {
  const { t, lang } = useT();
  const { ready, refresh } = useReady();
  const stepUp = useStepUp();
  const toast = useToast();
  const options = roles.filter((r) => member.memberType === 'employee' || r.assignableToExternal);
  const [roleKey, setRoleKey] = useState(options[0]?.key ?? '');
  const role = roles.find((r) => r.key === roleKey);
  const allowed = SCOPE_ORDER.slice(SCOPE_ORDER.indexOf((role?.maxScope ?? 'company') as ScopeType));
  const [scopeType, setScopeType] = useState<ScopeType>(allowed[0] ?? 'company');
  const [scopeId, setScopeId] = useState('');
  const [desc, setDesc] = useState(true);
  const [binding, setBinding] = useState<'fixed' | 'member-of'>('fixed');
  const [validTo, setValidTo] = useState('');
  const [reason, setReason] = useState('');
  const targets = useResource(async (signal) => {
    if (scopeType === 'legal-entity') return (await api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal })).items.map((e) => ({ value: e.id, label: e.name }));
    if (scopeType === 'org-unit') return (await api<{ items: OrgUnit[] }>('GET', '/company-core/org-units', { signal })).items.map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }));
    if (scopeType === 'project') return (await api<{ items: Project[] }>('GET', '/company-core/projects', { signal })).items.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
    return [];
  }, [scopeType]);
  const needsId = scopeType === 'legal-entity' || scopeType === 'org-unit' || (scopeType === 'project' && binding === 'fixed');
  const ok = roleKey && reason.trim().length >= 3 && (!needsId || scopeId);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.members.assignTitle} description={member.displayName ?? undefined} submitLabel={t.members.assign} canSubmit={Boolean(ok)} wide
      onSubmit={async () => {
        await stepUp(() => api('POST', '/company-core/role-assignments', { body: {
          membershipId: member.id, roleKey, reason: reason.trim(), binding: scopeType === 'project' ? binding : 'fixed',
          scope: { type: scopeType, id: needsId ? scopeId : null, ...(scopeType === 'org-unit' ? { includeDescendants: desc } : {}) },
          validTo: validTo ? new Date(`${validTo}T23:59:59`).toISOString() : null,
        } }));
        invalidate('assignments'); toast(t.common.saved); if (member.userId === ready.user.id) void refresh();
      }}>
      <SelectField label={t.members.role} value={roleKey} onChange={(v) => { setRoleKey(v); const r = roles.find((x) => x.key === v); const a = SCOPE_ORDER.slice(SCOPE_ORDER.indexOf((r?.maxScope ?? 'company') as ScopeType)); if (!a.includes(scopeType)) setScopeType(a[0]!); }}
        options={options.map((r) => ({ value: r.key, label: roleName(r.name, lang, r.key) }))} />
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={t.members.scopeType} value={scopeType} onChange={(v) => { setScopeType(v as ScopeType); setScopeId(''); }} options={allowed.map((s) => ({ value: s, label: t.members.scopes[s] }))} />
        {scopeType === 'project' && <SelectField label={t.members.binding} value={binding} onChange={(v) => setBinding(v as 'fixed' | 'member-of')} options={[{ value: 'fixed', label: t.members.bindingFixed }, { value: 'member-of', label: t.members.bindingMemberOf }]} />}
        {needsId && <SelectField label={t.members.scope} value={scopeId} onChange={setScopeId} options={[{ value: '', label: '—' }, ...(targets.data ?? [])]} />}
      </div>
      {scopeType === 'org-unit' && <label className="flex items-center gap-2 text-sm"><Checkbox checked={desc} onCheckedChange={(v) => setDesc(v === true)} />{t.members.includeDescendants}</label>}
      <TextField label={t.members.validTo} type="date" value={validTo} onChange={setValidTo} optional dir="ltr" hint={t.members.permanent} />
      <TextField label={t.members.reason} value={reason} onChange={setReason} required hint={t.members.reasonHint} maxLength={500} />
    </FormDialog>
  );
}

function InviteDialog({ roles, onClose }: { roles: Role[]; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [keys, setKeys] = useState<string[]>([]);
  const invitable = roles.filter((r) => r.key !== 'company-admin');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.members.inviteTitle} description={t.members.inviteSub} submitLabel={t.members.invite} canSubmit={/^\S+@\S+\.\S+$/.test(email.trim())}
      onSubmit={async () => { await api('POST', '/company-core/members/invitations', { body: { email: email.trim(), roleKeys: keys } }); toast(t.members.invited); }}>
      <TextField label={t.common.email} type="email" value={email} onChange={setEmail} required dir="ltr" autoFocus inputMode="email" />
      {invitable.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-sm font-medium">{t.members.initialRoles} <span className="text-xs font-normal text-fg-2">({t.common.optional})</span></legend>
          {invitable.map((r) => (
            <label key={r.key} className="flex items-center gap-2 text-sm">
              <Checkbox checked={keys.includes(r.key)} onCheckedChange={(v) => setKeys((k) => (v === true ? [...k, r.key] : k.filter((x) => x !== r.key)))} />
              {roleName(r.name, lang, r.key)}
            </label>
          ))}
        </fieldset>
      )}
    </FormDialog>
  );
}
