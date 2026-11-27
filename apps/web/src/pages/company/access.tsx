/* Effective access (PHASE5_PLAN 5.1, PERMISSION_MODEL 4-2): what a member can do and why, exactly as the server's engine
   computes it: every permission with the scopes where it applies, the role or individual exception it comes from, and
   individual denies (which win). Administrators manage individual exceptions here; any member sees their own access. */
import { useMemo, useState } from 'react';
import { CircleCheck, CircleX, HelpCircle, Plus, ShieldAlert } from 'lucide-react';
import { Badge, Button, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { AccessOverride, EffectiveAccess, Member, PermissionInfo, ScopeRef } from '@/lib/types';
import { Alert, FormDialog, SelectField, TextField, useStepUp, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, roleName } from '../common';

type T = ReturnType<typeof useT>['t'];

export function permissionLabel(t: T, key: string): string {
  const [mod, res, act] = key.split('.');
  const a = t.access;
  const r = (a.resources as Record<string, string>)[res ?? ''] ?? res;
  const v = (a.actions as Record<string, string>)[act ?? ''] ?? act;
  return `${(a.modules as Record<string, string>)[mod ?? ''] ?? mod}: ${r} · ${v}`;
}

export function scopeLabel(t: T, s: ScopeRef, names: EffectiveAccess['names']): string {
  const type = (t.members.scopes as Record<string, string>)[s.type] ?? s.type;
  if (!s.id) return type;
  const n = s.type === 'project' ? names.projects[s.id] : s.type === 'org-unit' ? names.orgUnits[s.id] : s.type === 'legal-entity' ? names.legalEntities[s.id] : null;
  return `${type}: ${n ?? '—'}${s.includeDescendants ? ` (${t.members.includeDescendants})` : ''}`;
}

function sourceLabel(t: T, source: string, e: EffectiveAccess, lang: string): string {
  const implied = /\(implied by ([^)]+)\)/.exec(source)?.[1];
  const base = source.replace(/\s*\(implied by [^)]+\)/, '');
  let label = base === 'override:allow' ? t.access.fromException : base;
  if (base.startsWith('role:')) { const role = e.roles.find((r) => r.id === base.slice(5)); label = role ? roleName(role.name, lang, role.key) : t.access.fromRole; }
  return implied ? `${label} · ${t.access.implied} ${permissionLabel(t, implied)}` : label;
}

export function AccessView({ e, title }: { e: EffectiveAccess; title: string }) {
  const { t, lang } = useT();
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const g = new Map<string, EffectiveAccess['permissions']>();
    for (const p of e.permissions) {
      if (q && !`${p.key} ${permissionLabel(t, p.key)}`.toLowerCase().includes(q.toLowerCase())) continue;
      const m = p.key.split('.')[0]!; g.set(m, [...(g.get(m) ?? []), p]);
    }
    return [...g.entries()];
  }, [e, q, t]);
  return (
    <Panel title={title} meta={e.validUntil ? `${t.access.changesAt} ${new Date(e.validUntil).toLocaleString(lang === 'fa' ? 'fa-IR' : lang)}` : undefined} flush>
      <div className="border-b border-line p-3"><input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={t.common.search} className="h-ctl w-full max-w-xs rounded-md border border-line-input bg-surface px-2 text-sm" /></div>
      {groups.length === 0 ? <p className="p-4 text-sm text-fg-2">{t.access.none}</p> : groups.map(([mod, perms]) => (
        <div key={mod} className="border-b border-line last:border-0">
          <p className="bg-surface-2 px-4 py-1.5 text-xs font-semibold text-fg-2">{(t.access.modules as Record<string, string>)[mod] ?? mod}</p>
          <ul className="divide-y divide-line">
            {perms.map((p) => (
              <li key={p.key} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                {p.allowed ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-danger" />}
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{permissionLabel(t, p.key)} <span className="ms-1 font-mono text-2xs font-normal text-fg-3" dir="ltr">{p.key}</span></div>
                  <ul className="mt-1 flex flex-col gap-0.5 text-xs text-fg-2">
                    {p.grants.map((g, i) => <li key={i}>{scopeLabel(t, g.scope, e.names)} — {sourceLabel(t, g.source, e, lang)}{g.conditions.length ? ` · ${t.access.conditions}: ${g.conditions.join(', ')}` : ''}</li>)}
                    {p.denies.map((d, i) => <li key={`d${i}`} className="text-danger">{t.access.deniedIn} {scopeLabel(t, d, e.names)}</li>)}
                  </ul>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Panel>
  );
}

/* "May this person do X here?" with the engine's reason */
function Explain({ membershipId, e }: { membershipId: string; e: EffectiveAccess }) {
  const { t } = useT();
  const perms = useResource((signal) => api<{ items: PermissionInfo[] }>('GET', '/company-core/permissions', { signal }), [], []);
  const [perm, setPerm] = useState('');
  const [project, setProject] = useState('');
  const [result, setResult] = useState<{ allowed: boolean; reason: string } | null>(null);
  return (
    <Panel title={t.access.explainTitle} icon={<HelpCircle className="size-4" />}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-64 flex-1"><SelectField label={t.access.permission} value={perm} onChange={(v) => { setPerm(v); setResult(null); }} options={[{ value: '', label: '—' }, ...(perms.data?.items ?? []).map((p) => ({ value: p.key, label: permissionLabel(t, p.key) }))]} /></div>
        <div className="min-w-48"><SelectField label={t.access.onProject} value={project} onChange={(v) => { setProject(v); setResult(null); }} options={[{ value: '', label: t.access.anywhere }, ...Object.entries(e.names.projects).map(([id, n]) => ({ value: id, label: n }))]} /></div>
        <Button variant="secondary" disabled={!perm} onClick={async () => setResult(await api('GET', `/company-core/members/${membershipId}/effective-access/explain?permission=${encodeURIComponent(perm)}${project ? `&projectId=${project}` : ''}`))}>{t.access.check}</Button>
      </div>
      {result && <div className="mt-3"><Alert tone={result.allowed ? 'success' : 'danger'}>{result.allowed ? t.access.yes : t.access.no} {(t.access.reasons as Record<string, string>)[result.reason] ?? result.reason}</Alert></div>}
    </Panel>
  );
}

function Exceptions({ membershipId, e }: { membershipId: string; e: EffectiveAccess }) {
  const { t, fmt } = useT();
  const { can } = useReady();
  const stepUp = useStepUp();
  const toast = useToast();
  const r = useResource((signal) => api<{ items: AccessOverride[] }>('GET', `/company-core/members/${membershipId}/overrides`, { signal }), [membershipId], ['access']);
  const perms = useResource((signal) => api<{ items: PermissionInfo[] }>('GET', '/company-core/permissions', { signal }), [], []);
  const [adding, setAdding] = useState(false);
  const [revoking, setRevoking] = useState<AccessOverride | null>(null);
  const [f, setF] = useState({ permissionKey: '', effect: 'deny' as 'allow' | 'deny', scopeType: 'project', scopeId: '', validTo: '', reason: '' });
  const [why, setWhy] = useState('');
  const targets = f.scopeType === 'project' ? e.names.projects : f.scopeType === 'org-unit' ? e.names.orgUnits : f.scopeType === 'legal-entity' ? e.names.legalEntities : {};
  const needsId = ['project', 'org-unit', 'legal-entity'].includes(f.scopeType);
  const sensitive = perms.data?.items.find((p) => p.key === f.permissionKey)?.sensitive;
  return (
    <>
      <Panel title={t.access.exceptions} meta={t.access.exceptionsSub} flush icon={<ShieldAlert className="size-4" />}
        actions={can('company-core.role.assign') && <Button size="sm" variant="secondary" onClick={() => { setF({ permissionKey: '', effect: 'deny', scopeType: 'project', scopeId: '', validTo: '', reason: '' }); setAdding(true); }}><Plus className="size-3.5" />{t.access.addException}</Button>}>
        <Loaded r={r}>{(d) => d.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{t.access.noExceptions}</p> : (
          <ul className="divide-y divide-line">
            {d.items.map((o) => (
              <li key={o.id} className={cn('flex items-start gap-3 px-4 py-2.5 text-sm', !o.active && 'text-fg-3')}>
                <Badge tone={o.effect === 'deny' ? 'danger' : 'success'}>{o.effect === 'deny' ? t.access.deny : t.access.allow}</Badge>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{permissionLabel(t, o.permissionKey)}</div>
                  <div className="text-xs text-fg-2">{scopeLabel(t, o.scope, e.names)} · {o.validTo ? `${t.members.validTo} ${fmt.date(o.validTo)}` : t.members.permanent}{o.revokedAt ? ` · ${t.access.revoked}` : ''}</div>
                  <div className="text-xs text-fg-3">{o.reason}</div>
                </div>
                {o.active && can('company-core.role.assign') && <Button size="xs" variant="ghost" onClick={() => { setWhy(''); setRevoking(o); }}>{t.members.revoke}</Button>}
              </li>
            ))}
          </ul>
        )}</Loaded>
      </Panel>
      <FormDialog open={adding} onOpenChange={setAdding} title={t.access.addException} description={t.access.addExceptionSub} submitLabel={t.common.save} wide
        canSubmit={Boolean(f.permissionKey) && (!needsId || Boolean(f.scopeId)) && f.reason.trim().length >= 3}
        onSubmit={async () => {
          await stepUp(() => api('POST', `/company-core/members/${membershipId}/overrides`, { body: {
            permissionKey: f.permissionKey, effect: f.effect, scope: { type: f.scopeType, id: needsId ? f.scopeId : null }, validTo: f.validTo ? new Date(`${f.validTo}T23:59:59Z`).toISOString() : null, reason: f.reason.trim(),
          } }));
          invalidate('access'); toast(t.common.saved);
        }}>
        <SelectField label={t.access.effect} value={f.effect} onChange={(v) => setF({ ...f, effect: v as 'allow' | 'deny' })} options={[{ value: 'deny', label: t.access.denyLong }, { value: 'allow', label: t.access.allowLong }]} />
        <SelectField label={t.access.permission} value={f.permissionKey} onChange={(v) => setF({ ...f, permissionKey: v })} options={[{ value: '', label: '—' }, ...(perms.data?.items ?? []).map((p) => ({ value: p.key, label: permissionLabel(t, p.key) }))]} />
        {sensitive && f.effect === 'allow' && <Alert>{t.access.sensitiveWarning}</Alert>}
        <SelectField label={t.members.scopeType} value={f.scopeType} onChange={(v) => setF({ ...f, scopeType: v, scopeId: '' })} options={['company', 'legal-entity', 'org-unit', 'project', 'own'].map((s) => ({ value: s, label: (t.members.scopes as Record<string, string>)[s] ?? s }))} />
        {needsId && <SelectField label={t.members.scope} value={f.scopeId} onChange={(v) => setF({ ...f, scopeId: v })} options={[{ value: '', label: '—' }, ...Object.entries(targets).map(([id, n]) => ({ value: id, label: n }))]} />}
        <TextField label={t.members.validTo} type="date" value={f.validTo} onChange={(v) => setF({ ...f, validTo: v })} optional dir="ltr" hint={t.access.validHint} />
        <TextField label={t.members.reason} value={f.reason} onChange={(v) => setF({ ...f, reason: v })} hint={t.members.reasonHint} />
      </FormDialog>
      <FormDialog open={revoking !== null} onOpenChange={(o) => { if (!o) setRevoking(null); }} title={t.access.revokeTitle} submitLabel={t.members.revoke} canSubmit={why.trim().length >= 3}
        onSubmit={async () => { await stepUp(() => api('POST', `/company-core/members/${membershipId}/overrides/${revoking!.id}/revoke`, { body: { reason: why.trim() } })); invalidate('access'); toast(t.common.saved); }}>
        <TextField label={t.members.reason} value={why} onChange={setWhy} hint={t.members.reasonHint} />
      </FormDialog>
    </>
  );
}

/* #/members/<id>/access: an administrator looks at one member */
export function MemberAccessPage({ membershipId }: { membershipId: string }) {
  const { t } = useT();
  const member = useResource((signal) => api<{ items: Member[] }>('GET', '/company-core/members', { signal }).then((d) => d.items.find((m) => m.id === membershipId) ?? null), [membershipId], ['members']);
  const r = useResource((signal) => api<EffectiveAccess>('GET', `/company-core/members/${membershipId}/effective-access`, { signal }), [membershipId], ['access', 'assignments']);
  const name = member.data?.displayName ?? t.common.unknownPerson;
  return (
    <Shell crumbs={[{ label: t.nav.company }, { label: t.nav.members, path: '/members' }, { label: name }, { label: t.access.title }]}>
      <PageHeader title={`${t.access.title}: ${name}`} sub={t.access.sub}><Button variant="secondary" onClick={() => navigate('/members')}>{t.common.back}</Button></PageHeader>
      <Loaded r={r}>{(e) => (
        <div className="flex flex-col gap-4">
          <Explain membershipId={membershipId} e={e} />
          <Exceptions membershipId={membershipId} e={e} />
          <AccessView e={e} title={t.access.result} />
        </div>
      )}</Loaded>
    </Shell>
  );
}

/* #/account/access: what I can do here, and why */
export function MyAccessPage() {
  const { t } = useT();
  const r = useResource((signal) => api<EffectiveAccess>('GET', '/company-core/me/effective-access', { signal }), [], ['access', 'assignments']);
  return (
    <Shell crumbs={[{ label: t.nav.account, path: '/account' }, { label: t.access.mine }]}>
      <PageHeader title={t.access.mine} sub={t.access.mineSub} />
      <Loaded r={r}>{(e) => <AccessView e={e} title={t.access.result} />}</Loaded>
    </Shell>
  );
}
