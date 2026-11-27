/* One company (PHASE4_PLAN 4.2-4.3): details and status, subscription items (add with a preview, end with a reason),
   the effective access with the source of every module, owner exceptions (overrides) and feature flags. */
import { useState } from 'react';
import { Lock, Plus, RotateCcw, Unlock } from 'lucide-react';
import { Badge, Button, Checkbox, Panel, Switch, Tabs, TabsContent, TabsList, TabsTrigger, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useStaff } from '@/lib/session';
import type { Catalogue, Entitlements, Preview, ProvisioningRun, SubItem, TenantDetail } from '@/lib/types';
import { Alert, SelectField, TextField, errorText, nameIn, useToast } from '@/lib/ui';
import { Shell } from '@/shell';
import { DiffView, EmptyRow, Loaded, PageHeader, ReasonDialog, StatusBadge, Table, limitText, useCatalogue, useNames } from './common';

export function CompanyPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const { can } = useStaff();
  const route = useRoute();
  const toast = useToast();
  const r = useResource((signal) => api<TenantDetail>('GET', `/console/tenants/${id}`, { signal }), [id], ['tenants', `tenant:${id}`]);
  const ent = useResource((signal) => api<Entitlements>('GET', `/console/tenants/${id}/entitlements`, { signal }), [id], [`tenant:${id}`, 'catalogue', 'flags']);
  const cat = useCatalogue();
  const [statusDlg, setStatusDlg] = useState<'locked' | 'active' | null>(null);
  const tab = route.query.get('tab') ?? 'subscription';
  const refresh = () => invalidate('tenants', `tenant:${id}`);

  return (
    <Loaded r={r}>{(c) => (
      <Shell crumbs={[{ label: t.nav.companies, path: '/companies' }, { label: c.name }]}
        actions={can('operator') && (c.status === 'active' ? <Button variant="secondary" size="sm" onClick={() => setStatusDlg('locked')}><Lock className="size-4" />{t.company.lock}</Button>
          : c.status === 'locked' ? <Button variant="secondary" size="sm" onClick={() => setStatusDlg('active')}><Unlock className="size-4" />{t.company.reactivate}</Button> : undefined)}>
        <PageHeader title={c.name} sub={<span className="flex flex-wrap items-center gap-2"><span dir="ltr">{c.slug}</span><StatusBadge status={c.status} />{c.subscription && <StatusBadge status={c.subscription.status} />}<Badge>{t.kinds[c.kind]}</Badge></span>} />
        {route.query.get('created') && <div className="mb-3"><Alert tone="success">{t.company.created}</Alert></div>}
        {c.provisioning && c.provisioning.status === 'failed' && <ProvisioningAlert run={c.provisioning} onDone={refresh} />}
        <Tabs value={tab} onValueChange={(v) => navigate(`/companies/${id}`, { tab: v }, { replace: true })}>
          <TabsList>
            <TabsTrigger value="subscription">{t.company.tabs.subscription}</TabsTrigger>
            <TabsTrigger value="access">{t.company.tabs.access}</TabsTrigger>
            <TabsTrigger value="overrides">{t.company.tabs.overrides}</TabsTrigger>
            <TabsTrigger value="flags">{t.company.tabs.flags}</TabsTrigger>
            <TabsTrigger value="details">{t.company.tabs.details}</TabsTrigger>
          </TabsList>
          <div className="pt-4">
            <TabsContent value="subscription"><Loaded r={ent}>{(e) => <Subscription id={id} company={c} e={e} cat={cat.data} />}</Loaded></TabsContent>
            <TabsContent value="access"><Loaded r={ent}>{(e) => <Access e={e} cat={cat.data} />}</Loaded></TabsContent>
            <TabsContent value="overrides"><Loaded r={ent}>{(e) => <Overrides id={id} e={e} cat={cat.data} />}</Loaded></TabsContent>
            <TabsContent value="flags"><Loaded r={ent}>{(e) => <CompanyFlags id={id} e={e} />}</Loaded></TabsContent>
            <TabsContent value="details">
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title={t.company.tabs.details}>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                    <dt className="text-fg-2">{t.wizard.legalName}</dt><dd>{c.legalName ?? '—'}</dd>
                    <dt className="text-fg-2">{t.wizard.country}</dt><dd>{(t.countries as Record<string, string>)[c.country] ?? c.country}</dd>
                    <dt className="text-fg-2">{t.wizard.language}</dt><dd>{c.locale}</dd>
                    <dt className="text-fg-2">{t.wizard.timezone}</dt><dd dir="ltr" className="text-start">{c.timezone}</dd>
                    <dt className="text-fg-2">{t.wizard.currency}</dt><dd>{c.currency}</dd>
                    <dt className="text-fg-2">{t.companies.created}</dt><dd>{fmt.dateTime(c.createdAt)}</dd>
                    <dt className="text-fg-2">{t.company.activated}</dt><dd>{fmt.dateTime(c.activatedAt)}</dd>
                  </dl>
                </Panel>
                <Panel title={t.company.history} flush>
                  <ul className="divide-y divide-line">
                    {c.history.map((h, i) => <li key={i} className="px-4 py-2.5 text-sm"><span className="flex items-center gap-2"><StatusBadge status={h.to} /><span className="text-xs text-fg-2">{fmt.dateTime(h.at)}</span></span><span className="mt-1 block text-fg-2">{h.reason}</span></li>)}
                  </ul>
                </Panel>
              </div>
            </TabsContent>
          </div>
        </Tabs>
        <ReasonDialog open={statusDlg !== null} onOpenChange={(o) => !o && setStatusDlg(null)} title={statusDlg === 'locked' ? t.company.lockTitle : t.company.reactivateTitle}
          description={statusDlg === 'locked' ? t.company.lockSub : t.company.reactivateSub} submitLabel={statusDlg === 'locked' ? t.company.lock : t.company.reactivate}
          onSubmit={async (reason) => { await api('PUT', `/console/tenants/${id}/status`, { body: { status: statusDlg, reason } }); refresh(); toast(t.common.saved); }} />
      </Shell>
    )}</Loaded>
  );
}

function ProvisioningAlert({ run, onDone }: { run: ProvisioningRun; onDone: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="mb-3"><Alert>{t.wizard.failed} {run.lastError}
      <div className="mt-2"><Button size="sm" variant="secondary" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await api('POST', `/console/provisioning/${run.id}/retry`); onDone(); } catch (e) { toast(errorText(t, e), 'danger'); } finally { setBusy(false); }
      }}><RotateCcw className="size-4" />{t.wizard.retry}</Button></div>
    </Alert></div>
  );
}

/* ---------------------------------------------------------------- subscription */

function Subscription({ id, company, e, cat }: { id: string; company: TenantDetail; e: Entitlements; cat: Catalogue | undefined }) {
  const { t, fmt, lang } = useT();
  const { can } = useStaff();
  const n = useNames(cat);
  const [add, setAdd] = useState(false);
  const [end, setEnd] = useState<SubItem | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const toast = useToast();
  const items = [...e.items].sort((a, b) => Number(b.active) - Number(a.active) || b.from.localeCompare(a.from));
  return (
    <div className="flex flex-col gap-3">
      {Object.keys(e.overlaps).length > 0 && <Alert tone="info">{t.preview.overlaps} {Object.entries(e.overlaps).map(([m, codes]) => `${n.module(m)} (${codes.map(n.item).join('، ')})`).join(' · ')}</Alert>}
      <Panel title={t.company.items} flush actions={can('operator') && <Button size="sm" variant="primary" onClick={() => setAdd(true)}><Plus className="size-4" />{t.company.addItems}</Button>}>
        {items.length === 0 ? <EmptyRow>{t.company.noItems}</EmptyRow> : (
          <Table head={[t.company.item, t.company.kind, t.company.version, t.company.from, t.company.to, t.company.state, '']}>
            {items.map((i) => (
              <tr key={i.id} className={cn(!i.active && 'text-fg-2')}>
                <td className="px-3 py-2.5"><span className="font-medium">{nameIn(i.name, lang, i.code)}</span>{i.trial && <Badge tone="info" className="ms-2">{t.company.trial}</Badge>}<span className="block text-xs text-fg-2" dir="ltr">{i.code}</span></td>
                <td className="px-3 py-2.5">{t.itemKinds[i.kind]}{i.quantity > 1 ? ` × ${fmt.num(i.quantity)}` : ''}</td>
                <td className="px-3 py-2.5 num">{i.version ?? '—'}</td>
                <td className="px-3 py-2.5">{fmt.date(i.from)}</td>
                <td className="px-3 py-2.5">{i.to ? fmt.date(i.to) : t.company.open}</td>
                <td className="px-3 py-2.5">{i.active ? <StatusBadge status="active" /> : <span title={i.endedReason ?? ''}><StatusBadge status="ended" /></span>}</td>
                <td className="px-3 py-2.5 text-end">{i.active && can('operator') && <Button size="xs" variant="ghost" onClick={async () => {
                  setEnd(i); setPreview(null);
                  try { setPreview({ ...(await api<Preview>('POST', `/console/tenants/${id}/entitlements/preview`, { body: { endItemIds: [i.id] } })) }); } catch { /* preview is optional */ }
                }}>{t.company.end}</Button>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      <AddItemsDialog open={add} onOpenChange={setAdd} id={id} kind={company.kind} cat={cat} />
      <ReasonDialog open={end !== null} onOpenChange={(o) => !o && setEnd(null)} title={t.company.endTitle} description={t.company.endSub} submitLabel={t.company.end} wide
        onSubmit={async (reason) => { await api('POST', `/console/tenants/${id}/items/${end!.id}/end`, { body: { reason } }); invalidate(`tenant:${id}`); toast(t.common.saved); }}>
        {preview && <DiffView diff={preview.diff} cat={cat} />}
      </ReasonDialog>
    </div>
  );
}

function AddItemsDialog({ open, onOpenChange, id, kind, cat }: { open: boolean; onOpenChange: (o: boolean) => void; id: string; kind: string; cat: Catalogue | undefined }) {
  const { t, lang } = useT();
  const toast = useToast();
  const [chosen, setChosen] = useState<string[]>([]);
  const [trial, setTrial] = useState(false);
  const [days, setDays] = useState('14');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choosable = (cat?.items ?? []).filter((i) => i.status === 'active' && (i.audience === 'public' || kind !== 'customer'));
  const body = () => chosen.map((code) => ({ code, ...(trial ? { trial: true, trialDays: Number(days) } : {}) }));
  const refresh = async (codes: string[], tr: boolean, d: string) => {
    setError(null);
    if (!codes.length) { setPreview(null); return; }
    try { setPreview(await api<Preview>('POST', `/console/tenants/${id}/entitlements/preview`, { body: { addItems: codes.map((code) => ({ code, ...(tr ? { trial: true, trialDays: Number(d) || 14 } : {}) })) } })); }
    catch (e) { setError(errorText(t, e)); }
  };
  return (
    <ReasonDialog open={open} onOpenChange={(o) => { if (!o) { setChosen([]); setPreview(null); setTrial(false); } onOpenChange(o); }} wide
      title={t.company.addItems} description={t.company.addItemsSub} submitLabel={t.company.addItems} canSubmit={chosen.length > 0 && (!trial || (Number(days) >= 1 && Number(days) <= 90))}
      onSubmit={async (reason) => { await api('POST', `/console/tenants/${id}/items`, { body: { items: body(), reason } }); invalidate(`tenant:${id}`, 'tenants'); toast(t.common.saved); }}>
      {choosable.length === 0 ? <Alert tone="info">{t.wizard.noItems}</Alert> : (
        <div className="flex flex-col gap-2">
          {choosable.map((i) => (
            <label key={i.code} className="flex cursor-pointer items-center gap-3 rounded-md border border-line p-2.5">
              <Checkbox checked={chosen.includes(i.code)} onCheckedChange={(c) => { const next = c ? [...chosen, i.code] : chosen.filter((x) => x !== i.code); setChosen(next); void refresh(next, trial, days); }} />
              <span className="min-w-0 flex-1 text-sm"><span className="font-medium">{nameIn(i.name, lang, i.code)}</span><span className="ms-2 text-xs text-fg-2">{t.itemKinds[i.kind]}{i.bundleType ? ` · ${t.bundleTypes[i.bundleType]}` : ''}</span></span>
            </label>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2 text-sm"><Switch checked={trial} onCheckedChange={(v) => { setTrial(v); void refresh(chosen, v, days); }} />{t.company.asTrial}</label>
      {trial && <TextField label={t.company.trialDays} value={days} onChange={(v) => { const d = v.replace(/\D/g, '').slice(0, 2); setDays(d); void refresh(chosen, trial, d); }} inputMode="numeric" dir="ltr" hint={t.company.trialHint} />}
      {error && <Alert>{error}</Alert>}
      {preview && <DiffView diff={preview.diff} overlaps={preview.overlaps} notSellable={preview.notSellable} cat={cat} />}
    </ReasonDialog>
  );
}

/* ---------------------------------------------------------------- effective access */

function Access({ e, cat }: { e: Entitlements; cat: Catalogue | undefined }) {
  const { t, fmt } = useT();
  const n = useNames(cat);
  const s = e.effective;
  const source = (src: string) => {
    const [kind, code] = src.split(':');
    if (src === 'base') return t.sources.base;
    if (src === 'override') return t.sources.override;
    if (kind === 'ended') return `${t.sources.ended} ${n.item(code ?? '')}`;
    return `${(t.sources as Record<string, string>)[kind ?? ''] ?? kind}: ${n.item(code ?? '')}`;
  };
  const business = Object.entries(s.modules).filter(([k]) => cat?.modules.find((m) => m.key === k)?.kind === 'business' || k === 'ai');
  const base = Object.entries(s.modules).filter(([k]) => !business.some(([b]) => b === k));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={t.company.modules} meta={<StatusBadge status={s.accessMode} />} flush>
        {business.length === 0 ? <EmptyRow>{t.company.noModules}</EmptyRow> : (
          <ul className="divide-y divide-line">{business.map(([k, m]) => <li key={k} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 flex-1">{n.module(k)}<span className="block text-xs text-fg-2">{source(m.source)}</span></span><StatusBadge status={m.state} /></li>)}</ul>
        )}
        <p className="border-t border-line px-4 py-2.5 text-xs text-fg-2">{t.company.base}: {base.map(([k]) => n.module(k)).join('، ')}</p>
      </Panel>
      <div className="flex flex-col gap-4">
        <Panel title={t.company.limits} flush>
          <ul className="divide-y divide-line">
            {(cat?.limits ?? []).map((l) => <li key={l.key} className="flex items-center gap-3 px-4 py-2 text-sm"><span className="min-w-0 flex-1">{n.limit(l.key)}</span><span className="num">{limitText(t, fmt, l.unit, Object.hasOwn(s.limits, l.key) ? s.limits[l.key] : undefined)}</span></li>)}
          </ul>
        </Panel>
        <Panel title={t.company.features}>
          {s.features.length === 0 ? <p className="text-sm text-fg-2">{t.company.noFeatures}</p> : <div className="flex flex-wrap gap-1.5">{s.features.map((f) => <Badge key={f}>{n.feature(f)}</Badge>)}</div>}
        </Panel>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- overrides */

function Overrides({ id, e, cat }: { id: string; e: Entitlements; cat: Catalogue | undefined }) {
  const { t, fmt } = useT();
  const { can } = useStaff();
  const n = useNames(cat);
  const toast = useToast();
  const [add, setAdd] = useState(false);
  const [revoke, setRevoke] = useState<string | null>(null);
  const [kind, setKind] = useState<'grant' | 'revoke' | 'set_limit'>('set_limit');
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [unlimited, setUnlimited] = useState(false);
  const [expires, setExpires] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const keys = kind === 'set_limit' ? (cat?.limits ?? []).map((l) => ({ value: l.key, label: n.limit(l.key) }))
    : [...(cat?.modules ?? []).filter((m) => m.sold).map((m) => ({ value: m.key, label: n.module(m.key) })), ...(cat?.features ?? []).map((f) => ({ value: f.key, label: n.feature(f.key) }))];
  const body = () => ({ kind, key, ...(kind === 'set_limit' ? { value: unlimited ? null : Number(value) } : {}), expiresAt: expires ? new Date(`${expires}T23:59:59Z`).toISOString() : null });
  const ready = Boolean(key) && (kind !== 'set_limit' || unlimited || /^\d+$/.test(value));
  const refresh = async () => { if (!ready) return; try { const b = body(); setPreview(await api<Preview>('POST', `/console/tenants/${id}/entitlements/preview`, { body: { addOverrides: [b] } })); } catch { setPreview(null); } };
  return (
    <>
      <Panel title={t.company.tabs.overrides} meta={t.company.overridesSub} flush actions={can('operator') && <Button size="sm" variant="primary" onClick={() => { setAdd(true); setKey(''); setValue(''); setPreview(null); }}><Plus className="size-4" />{t.company.addOverride}</Button>}>
        {e.overrides.length === 0 ? <EmptyRow>{t.company.noOverrides}</EmptyRow> : (
          <Table head={[t.company.overrideKind, t.company.target, t.company.value, t.common.reason, t.company.expires, t.company.state, '']}>
            {e.overrides.map((o) => (
              <tr key={o.id} className={cn(!o.active && 'text-fg-2')}>
                <td className="px-3 py-2.5">{t.overrideKinds[o.kind]}</td>
                <td className="px-3 py-2.5">{o.kind === 'set_limit' ? n.limit(o.key) : o.key.includes(':') ? n.feature(o.key) : n.module(o.key)}</td>
                <td className="px-3 py-2.5 num">{o.kind === 'set_limit' ? limitText(t, fmt, cat?.limits.find((l) => l.key === o.key)?.unit, o.value) : '—'}</td>
                <td className="max-w-64 px-3 py-2.5 text-fg-2">{o.reason}</td>
                <td className="px-3 py-2.5">{o.expiresAt ? fmt.date(o.expiresAt) : t.company.open}</td>
                <td className="px-3 py-2.5">{o.active ? <StatusBadge status="active" /> : <StatusBadge status="ended" />}</td>
                <td className="px-3 py-2.5 text-end">{o.active && !o.revokedAt && can('operator') && <Button size="xs" variant="ghost" onClick={() => setRevoke(o.id)}>{t.company.revoke}</Button>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      <ReasonDialog open={add} onOpenChange={setAdd} title={t.company.addOverride} description={t.company.overrideHelp} submitLabel={t.company.addOverride} canSubmit={ready} wide
        onSubmit={async (reason) => { await api('POST', `/console/tenants/${id}/overrides`, { body: { ...body(), reason } }); invalidate(`tenant:${id}`); toast(t.common.saved); }}>
        <SelectField label={t.company.overrideKind} value={kind} onChange={(v) => { setKind(v as typeof kind); setKey(''); setPreview(null); }} options={(['set_limit', 'grant', 'revoke'] as const).map((k) => ({ value: k, label: t.overrideKinds[k] }))} />
        <SelectField label={t.company.target} value={key} onChange={(v) => { setKey(v); setPreview(null); }} options={[{ value: '', label: '—' }, ...keys]} />
        {kind === 'set_limit' && <>
          <label className="flex items-center gap-2 text-sm"><Switch checked={unlimited} onCheckedChange={setUnlimited} />{t.common.unlimited}</label>
          {!unlimited && <TextField label={t.company.value} value={value} onChange={(v) => setValue(v.replace(/\D/g, ''))} inputMode="numeric" dir="ltr" />}
        </>}
        <TextField label={t.company.expires} type="date" value={expires} onChange={setExpires} optional dir="ltr" hint={t.company.expiresHint} />
        <Button type="button" variant="secondary" size="sm" disabled={!ready} onClick={() => void refresh()}>{t.preview.show}</Button>
        {preview && <DiffView diff={preview.diff} cat={cat} />}
      </ReasonDialog>
      <ReasonDialog open={revoke !== null} onOpenChange={(o) => !o && setRevoke(null)} title={t.company.revokeTitle} submitLabel={t.company.revoke}
        onSubmit={async (reason) => { await api('POST', `/console/tenants/${id}/overrides/${revoke}/revoke`, { body: { reason } }); invalidate(`tenant:${id}`); toast(t.common.saved); }} />
    </>
  );
}

/* ---------------------------------------------------------------- flags of one company */

function CompanyFlags({ id, e }: { id: string; e: Entitlements }) {
  const { t } = useT();
  const { can } = useStaff();
  const toast = useToast();
  const [edit, setEdit] = useState<{ key: string; enabled: boolean | null } | null>(null);
  return (
    <>
      <Panel title={t.company.tabs.flags} meta={t.flags.sub} flush>
        {e.flags.length === 0 ? <EmptyRow>{t.flags.empty}</EmptyRow> : (
          <Table head={[t.flags.key, t.flags.default, t.flags.kindRule, t.flags.companyRule, t.flags.effective, '']}>
            {e.flags.map((f) => (
              <tr key={f.key}>
                <td className="px-3 py-2.5"><span dir="ltr" className="font-mono text-xs">{f.key}</span><span className="block text-xs text-fg-2">{f.description}</span></td>
                <td className="px-3 py-2.5">{f.default ? t.flags.on : t.flags.off}</td>
                <td className="px-3 py-2.5">{f.kindRule === null ? '—' : f.kindRule ? t.flags.on : t.flags.off}</td>
                <td className="px-3 py-2.5">{f.tenantRule === null ? '—' : f.tenantRule ? t.flags.on : t.flags.off}</td>
                <td className="px-3 py-2.5">{f.enabled ? <Badge tone="success">{t.flags.on}</Badge> : <Badge>{t.flags.off}</Badge>}</td>
                <td className="px-3 py-2.5 text-end">{can('owner') && <Button size="xs" variant="ghost" onClick={() => setEdit({ key: f.key, enabled: f.tenantRule })}>{t.common.edit}</Button>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      <ReasonDialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={t.flags.companyRule} submitLabel={t.common.save}
        onSubmit={async (reason) => { await api('PUT', `/console/flags/${edit!.key}`, { body: { scope: { kind: 'tenant', tenantId: id }, enabled: edit!.enabled, reason } }); invalidate(`tenant:${id}`, 'flags'); toast(t.common.saved); }}>
        {edit && <SelectField label={t.flags.companyRule} value={edit.enabled === null ? 'none' : edit.enabled ? 'on' : 'off'}
          onChange={(v) => setEdit({ ...edit, enabled: v === 'none' ? null : v === 'on' })} options={[{ value: 'none', label: t.flags.noRule }, { value: 'on', label: t.flags.on }, { value: 'off', label: t.flags.off }]} />}
      </ReasonDialog>
    </>
  );
}
