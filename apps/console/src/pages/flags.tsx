/* Feature flags: "is released" for everyone, a kind of company or one company. A flag never opens anything a company
   has not bought (ADR-029); the API checks entitlements and permissions on every call whatever the flags say. */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useStaff } from '@/lib/session';
import type { Flag, TenantKind } from '@/lib/types';
import { SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell';
import { EmptyRow, Loaded, PageHeader, ReasonDialog } from './common';

const KINDS: TenantKind[] = ['customer', 'internal', 'demo', 'sandbox'];

export function FlagsPage() {
  const { t } = useT();
  const { can } = useStaff();
  const toast = useToast();
  const r = useResource((signal) => api<{ items: Flag[] }>('GET', '/console/flags', { signal }), [], ['flags']);
  const [create, setCreate] = useState(false);
  const [key, setKey] = useState('');
  const [desc, setDesc] = useState('');
  const [edit, setEdit] = useState<{ key: string; scope: 'all' | TenantKind; enabled: 'on' | 'off' | 'none' } | null>(null);
  return (
    <Shell crumbs={[{ label: t.nav.flags }]} actions={can('owner') ? <Button variant="primary" size="sm" onClick={() => { setKey(''); setDesc(''); setCreate(true); }}><Plus className="size-4" />{t.flags.new}</Button> : undefined}>
      <PageHeader title={t.nav.flags} sub={t.flags.sub} />
      <Loaded r={r}>{(d) => d.items.length === 0 ? <Panel><EmptyRow>{t.flags.empty}</EmptyRow></Panel> : (
        <div className="flex flex-col gap-3">
          {d.items.map((f) => (
            <Panel key={f.key} title={<span dir="ltr" className="font-mono text-sm">{f.key}</span>} meta={f.description}
              actions={can('owner') && <Button size="xs" variant="secondary" onClick={() => setEdit({ key: f.key, scope: 'all', enabled: f.default ? 'on' : 'off' })}>{t.common.edit}</Button>}>
              <div className="flex flex-col gap-2 text-sm">
                <p>{t.flags.default}: {f.default ? <Badge tone="success">{t.flags.on}</Badge> : <Badge>{t.flags.off}</Badge>}</p>
                <p className="flex flex-wrap items-center gap-1.5">{t.flags.kindRule}: {f.kinds.length === 0 ? '—' : f.kinds.map((k) => <Badge key={k.kind} tone={k.enabled ? 'success' : 'neutral'}>{t.kinds[k.kind]}: {k.enabled ? t.flags.on : t.flags.off}</Badge>)}</p>
                <p className="flex flex-wrap items-center gap-1.5">{t.flags.companyRule}: {f.companies.length === 0 ? '—' : f.companies.map((c) => <button key={c.tenantId} type="button" onClick={() => navigate(`/companies/${c.tenantId}`, { tab: 'flags' })}><Badge tone={c.enabled ? 'success' : 'neutral'}>{c.name}: {c.enabled ? t.flags.on : t.flags.off}</Badge></button>)}</p>
              </div>
            </Panel>
          ))}
        </div>
      )}</Loaded>
      <ReasonDialog open={create} onOpenChange={setCreate} title={t.flags.new} description={t.flags.newSub} submitLabel={t.flags.create} canSubmit={/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/.test(key) && desc.trim().length >= 3}
        onSubmit={async (reason) => { await api('POST', '/console/flags', { body: { key, description: desc.trim(), default: false, reason } }); invalidate('flags'); toast(t.common.saved); }}>
        <TextField label={t.flags.key} value={key} onChange={(v) => setKey(v.toLowerCase().replace(/[^a-z0-9.-]/g, ''))} dir="ltr" hint={t.flags.keyHint} />
        <TextField label={t.flags.description} value={desc} onChange={setDesc} />
      </ReasonDialog>
      <ReasonDialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={edit?.key ?? ''} description={t.flags.editSub} submitLabel={t.common.save}
        canSubmit={!(edit?.scope === 'all' && edit.enabled === 'none')}
        onSubmit={async (reason) => {
          const scope = edit!.scope === 'all' ? { kind: 'all' } : { kind: 'tenant-kind', tenantKind: edit!.scope };
          await api('PUT', `/console/flags/${edit!.key}`, { body: { scope, enabled: edit!.enabled === 'none' ? null : edit!.enabled === 'on', reason } });
          invalidate('flags'); toast(t.common.saved);
        }}>
        {edit && <>
          <SelectField label={t.flags.scope} value={edit.scope} onChange={(v) => setEdit({ ...edit, scope: v as typeof edit.scope, enabled: v === 'all' ? 'off' : 'none' })}
            options={[{ value: 'all', label: t.flags.everyone }, ...KINDS.map((k) => ({ value: k, label: `${t.flags.kindRule}: ${t.kinds[k]}` }))]} />
          <SelectField label={t.flags.value} value={edit.enabled} onChange={(v) => setEdit({ ...edit, enabled: v as typeof edit.enabled })}
            options={[...(edit.scope === 'all' ? [] : [{ value: 'none', label: t.flags.noRule }]), { value: 'on', label: t.flags.on }, { value: 'off', label: t.flags.off }]} />
        </>}
      </ReasonDialog>
    </Shell>
  );
}
