/* Product catalogue (ADR-029): sellable items (plans, single modules, suites, industry and custom bundles, add-ons),
   software modules and their features with release state, product families, limit definitions. Only owners change it;
   a module can be released only when this build has its code, and a public item is sellable only when all it names is
   released. Changing an item's content makes a new version; companies keep the version they have. */
import { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Plus, RotateCcw, Save } from 'lucide-react';
import { Badge, Button, Checkbox, Panel, Segmented, Switch, Tabs, TabsContent, TabsList, TabsTrigger, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useStaff } from '@/lib/session';
import type { Availability, CatalogContent, Catalogue, I18nText, Item, ItemKind, ItemStatus } from '@/lib/types';
import { Alert, FormDialog, SelectField, TextArea, TextField, errorText, nameIn, useToast } from '@/lib/ui';
import { Shell } from '@/shell';
import { ProductMap } from './product-map';
import { EmptyRow, Loaded, PageHeader, ReasonDialog, StatusBadge, Table, limitText, useCatalogue, useNames } from './common';

const KINDS: ('all' | ItemKind)[] = ['all', 'bundle', 'module', 'plan', 'addon'];
const AVAIL: Availability[] = ['planned', 'coming-soon', 'beta', 'ga'];

export function CataloguePage() {
  const { t } = useT();
  const { can } = useStaff();
  const route = useRoute();
  const cat = useCatalogue();
  const tab = route.query.get('tab') ?? 'items';
  return (
    <Shell crumbs={[{ label: t.nav.catalogue }]} actions={can('owner') && tab === 'items' ? <Button variant="primary" size="sm" onClick={() => navigate('/catalogue/items/new')}><Plus className="size-4" />{t.catalogue.newItem}</Button> : undefined}>
      <PageHeader title={t.nav.catalogue} sub={t.catalogue.sub} />
      <Tabs value={tab} onValueChange={(v) => navigate('/catalogue', { tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="items">{t.catalogue.tabs.items}</TabsTrigger>
          <TabsTrigger value="modules">{t.catalogue.tabs.modules}</TabsTrigger>
          <TabsTrigger value="families">{t.catalogue.tabs.families}</TabsTrigger>
          <TabsTrigger value="limits">{t.catalogue.tabs.limits}</TabsTrigger>
          <TabsTrigger value="map">{t.productMap.tab}</TabsTrigger>
        </TabsList>
        <div className="pt-4">
          <Loaded r={cat}>{(c) => <>
            <TabsContent value="items"><Items c={c} /></TabsContent>
            <TabsContent value="modules"><Modules c={c} /></TabsContent>
            <TabsContent value="families"><Families c={c} /></TabsContent>
            <TabsContent value="limits"><Limits c={c} /></TabsContent>
            <TabsContent value="map"><ProductMap c={c} /></TabsContent>
          </>}</Loaded>
        </div>
      </Tabs>
    </Shell>
  );
}

function Items({ c }: { c: Catalogue }) {
  const { t, lang, fmt } = useT();
  const n = useNames(c);
  const [kind, setKind] = useState<(typeof KINDS)[number]>('all');
  const rows = c.items.filter((i) => kind === 'all' || i.kind === kind);
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="info">{t.catalogue.itemsHelp}</Alert>
      <Segmented ariaLabel={t.catalogue.kind} value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: k === 'all' ? t.common.all : t.itemKinds[k] }))} />
      {rows.length === 0 ? <Panel><EmptyRow>{t.catalogue.noItems}</EmptyRow></Panel> : (
        <Table head={[t.catalogue.item, t.catalogue.kind, t.catalogue.family, t.catalogue.contains, t.catalogue.status, t.catalogue.version, t.catalogue.companies]}>
          {rows.map((i) => (
            <tr key={i.code} className="cursor-pointer hover:bg-surface-2" onClick={() => navigate(`/catalogue/items/${i.code}`)}>
              <td className="px-3 py-2.5"><span className="font-medium">{nameIn(i.name, lang, i.code)}</span><span className="block text-xs text-fg-2" dir="ltr">{i.code}</span></td>
              <td className="px-3 py-2.5">{t.itemKinds[i.kind]}{i.bundleType ? <span className="block text-xs text-fg-2">{t.bundleTypes[i.bundleType]}</span> : null}</td>
              <td className="px-3 py-2.5">{i.family ? n.family(i.family) : '—'}</td>
              <td className="max-w-72 px-3 py-2.5 text-xs text-fg-2">{summary(t, n, i.content, fmt)}</td>
              <td className="px-3 py-2.5"><StatusBadge status={i.status} />{i.audience === 'internal' && <Badge className="ms-1">{t.catalogue.internal}</Badge>}</td>
              <td className="px-3 py-2.5 num">{fmt.num(i.version)}</td>
              <td className="px-3 py-2.5 num">{fmt.num(i.companies)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function summary(t: ReturnType<typeof useT>['t'], n: ReturnType<typeof useNames>, c: CatalogContent, fmt: ReturnType<typeof useT>['fmt']): string {
  const parts: string[] = [];
  if (c.includesFutureModules) parts.push(t.catalogue.everything);
  if (c.modules?.length) parts.push(c.modules.map(n.module).join('، '));
  if (c.features?.length) parts.push(c.features.map(n.feature).join('، '));
  const lim = { ...(c.limits ?? {}), ...(c.limitIncrements ?? {}) };
  if (Object.keys(lim).length) parts.push(Object.entries(lim).map(([k, v]) => `${n.limit(k)}: ${v === null ? t.common.unlimited : fmt.num(v)}`).join('، '));
  return parts.join(' · ') || '—';
}

/* ---------------------------------------------------------------- item editor (create and edit) */

export function ItemPage({ code }: { code: string }) {
  const { t, lang } = useT();
  const cat = useCatalogue();
  const isNew = code === 'new';
  return (
    <Loaded r={cat}>{(c) => {
      const item = c.items.find((i) => i.code === code);
      if (!isNew && !item) return <Shell crumbs={[{ label: t.nav.catalogue, path: '/catalogue' }]}><Alert>{t.errors['not-found']}</Alert></Shell>;
      return (
        <Shell crumbs={[{ label: t.nav.catalogue, path: '/catalogue' }, { label: isNew ? t.catalogue.newItem : nameIn(item!.name, lang, code) }]}>
          <ItemEditor key={code} c={c} item={item} />
        </Shell>
      );
    }}</Loaded>
  );
}

function ItemEditor({ c, item }: { c: Catalogue; item: Item | undefined }) {
  const { t, fmt, lang } = useT();
  const { can } = useStaff();
  const n = useNames(c);
  const toast = useToast();
  const owner = can('owner');
  const [code, setCode] = useState(item?.code ?? '');
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? 'bundle');
  const [bundleType, setBundleType] = useState(item?.bundleType ?? 'custom');
  const [family, setFamily] = useState(item?.family ?? '');
  const [audience, setAudience] = useState(item?.audience ?? 'public');
  const [name, setName] = useState<I18nText>(item?.name ?? {});
  const [content, setContent] = useState<CatalogContent>(item?.content ?? { modules: [] });
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusDlg, setStatusDlg] = useState<ItemStatus | null>(null);
  const versions = useResource((signal) => (item ? api<{ items: { version: number; note: string | null; createdAt: string; content: CatalogContent }[] }>('GET', `/console/catalogue/items/${item.code}/versions`, { signal }) : Promise.resolve({ items: [] })), [item?.code, item?.version], ['catalogue']);
  const contentChanged = JSON.stringify(content) !== JSON.stringify(item?.content ?? { modules: [] });
  const metaChanged = item && (JSON.stringify(name) !== JSON.stringify(item.name) || (family || null) !== item.family || (kind === 'bundle' && bundleType !== item.bundleType));
  const sold = useMemo(() => c.modules.filter((m) => m.sold), [c.modules]);
  const byFamily = useMemo(() => {
    const g = new Map<string, typeof sold>();
    for (const m of sold) g.set(m.family ?? '', [...(g.get(m.family ?? '') ?? []), m]);
    return [...g.entries()].sort(([a], [b]) => (c.families.find((f) => f.key === a)?.sort ?? 999) - (c.families.find((f) => f.key === b)?.sort ?? 999));
  }, [sold, c.families]);
  const toggle = (list: string[] | undefined, v: string, on: boolean) => (on ? [...(list ?? []), v] : (list ?? []).filter((x) => x !== v));
  const setLimit = (field: 'limits' | 'limitIncrements', key: string, v: number | null | undefined) => setContent((x) => {
    const next = { ...(x[field] ?? {}) } as Record<string, number | null>;
    if (v === undefined) delete next[key]; else next[key] = v;
    return { ...x, [field]: next };
  });
  const clean = (): CatalogContent => {
    const out: CatalogContent = {};
    if (content.modules?.length) out.modules = content.modules;
    if (content.features?.length) out.features = content.features;
    if (content.limits && Object.keys(content.limits).length) out.limits = content.limits;
    if (content.limitIncrements && Object.keys(content.limitIncrements).length) out.limitIncrements = content.limitIncrements as Record<string, number>;
    if (content.includesFutureModules) out.includesFutureModules = true;
    if (content.trialDays) out.trialDays = content.trialDays;
    return out;
  };
  const save = async () => {
    setBusy(true); setError(null);
    try {
      if (!item) {
        await api('POST', '/console/catalogue/items', { body: { code, kind, ...(kind === 'bundle' ? { bundleType } : {}), familyKey: family || null, audience, name, content: clean() } });
        invalidate('catalogue'); toast(t.common.saved); navigate(`/catalogue/items/${code}`, undefined, { replace: true });
        return;
      }
      if (metaChanged) await api('PUT', `/console/catalogue/items/${item.code}`, { body: { name, familyKey: family || null, ...(kind === 'bundle' ? { bundleType } : {}) } });
      if (contentChanged) await api('POST', `/console/catalogue/items/${item.code}/versions`, { body: { content: clean(), note: note.trim() } });
      invalidate('catalogue'); setNote(''); toast(t.common.saved);
    } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
  };
  const canSave = owner && (!item ? /^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$/.test(code) && Object.values(name).some(Boolean) : (metaChanged || (contentChanged && note.trim().length >= 3)));
  const readOnly = !owner || item?.status === 'retired';

  return (
    <>
      <PageHeader title={item ? nameIn(item.name, lang, item.code) : t.catalogue.newItem} sub={item ? <span className="flex flex-wrap items-center gap-2"><span dir="ltr">{item.code}</span><StatusBadge status={item.status} /><span>{t.catalogue.version} {fmt.num(item.version)}</span><span>{t.catalogue.companies}: {fmt.num(item.companies)}</span></span> : t.catalogue.newItemSub}>
        {item && owner && item.status === 'draft' && <Button variant="primary" size="sm" onClick={() => setStatusDlg('active')}><CheckCircle2 className="size-4" />{t.catalogue.activate}</Button>}
        {item && owner && item.status === 'active' && <Button variant="secondary" size="sm" onClick={() => setStatusDlg('retired')}><Archive className="size-4" />{t.catalogue.retire}</Button>}
        {item && owner && item.status !== 'draft' && <Button variant="ghost" size="sm" onClick={() => setStatusDlg('draft')}><RotateCcw className="size-4" />{t.catalogue.toDraft}</Button>}
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <Panel title={t.catalogue.whatItGives}>
            <fieldset disabled={readOnly} className="flex flex-col gap-4">
              {(kind === 'bundle' || kind === 'plan') && <label className="flex items-center gap-2 text-sm"><Switch checked={Boolean(content.includesFutureModules)} onCheckedChange={(v) => setContent({ ...content, includesFutureModules: v })} />{t.catalogue.includesFuture}</label>}
              {kind !== 'plan' && kind !== 'addon' && !content.includesFutureModules && byFamily.map(([fam, mods]) => (
                <div key={fam}>
                  <p className="mb-1.5 text-xs font-semibold text-fg-2">{n.family(fam || null)}</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {mods.map((m) => {
                      const on = content.modules?.includes(m.key) ?? false;
                      const feats = c.features.filter((f) => f.module === m.key);
                      return (
                        <div key={m.key} className={cn('rounded-md border p-2.5', on ? 'border-accent bg-accent-soft' : 'border-line')}>
                          <label className="flex cursor-pointer items-center gap-2 text-sm">
                            <Checkbox checked={on} onCheckedChange={(v) => setContent({ ...content, modules: kind === 'module' ? (v ? [m.key] : []) : toggle(content.modules, m.key, Boolean(v)), features: v ? content.features : (content.features ?? []).filter((f) => !f.startsWith(`${m.key}:`)) })} />
                            <span className="min-w-0 flex-1">{n.module(m.key)}</span><StatusBadge status={m.availability} />
                          </label>
                          {on && feats.length > 0 && (
                            <div className="mt-2 flex flex-col gap-1 ps-6 text-xs">
                              <label className="flex items-center gap-2"><Checkbox checked={content.features?.includes(`${m.key}:*`) ?? false} onCheckedChange={(v) => setContent({ ...content, features: toggle((content.features ?? []).filter((f) => !f.startsWith(`${m.key}:`) || f === `${m.key}:*`), `${m.key}:*`, Boolean(v)) })} />{t.catalogue.allFeatures}</label>
                              {!content.features?.includes(`${m.key}:*`) && feats.map((f) => <label key={f.key} className="flex items-center gap-2"><Checkbox checked={content.features?.includes(f.key) ?? false} onCheckedChange={(v) => setContent({ ...content, features: toggle(content.features, f.key, Boolean(v)) })} />{n.feature(f.key)}</label>)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {(kind === 'plan' || kind === 'addon') && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold text-fg-2">{kind === 'plan' ? t.catalogue.limitsTitle : t.catalogue.incrementsTitle}</p>
                  {c.limits.map((l) => {
                    const field = kind === 'plan' ? 'limits' : 'limitIncrements';
                    const cur = (content[field] as Record<string, number | null> | undefined)?.[l.key];
                    const set = cur !== undefined;
                    return (
                      <div key={l.key} className="flex flex-wrap items-center gap-2 text-sm">
                        <Checkbox checked={set} onCheckedChange={(v) => setLimit(field, l.key, v ? 0 : undefined)} />
                        <span className="min-w-48 flex-1">{n.limit(l.key)}<span className="ms-1 text-xs text-fg-2">({t.units[l.unit]})</span></span>
                        {set && kind === 'plan' && <label className="flex items-center gap-1 text-xs"><Switch checked={cur === null} onCheckedChange={(v) => setLimit(field, l.key, v ? null : 0)} />{t.common.unlimited}</label>}
                        {set && cur !== null && <input dir="ltr" inputMode="numeric" value={String(cur ?? 0)} onChange={(e) => setLimit(field, l.key, Number(e.target.value.replace(/\D/g, '') || 0))} className="h-ctl w-32 rounded-md border border-line-input bg-surface px-2 text-sm" aria-label={n.limit(l.key)} />}
                      </div>
                    );
                  })}
                  {kind === 'addon' && <p className="text-xs text-fg-2">{t.catalogue.addonHelp}</p>}
                </div>
              )}
              <TextField label={t.catalogue.trialDays} value={content.trialDays ? String(content.trialDays) : ''} onChange={(v) => setContent({ ...content, trialDays: Number(v.replace(/\D/g, '').slice(0, 2)) || undefined })} inputMode="numeric" dir="ltr" optional hint={t.catalogue.trialHint} />
            </fieldset>
          </Panel>
          {item && <Panel title={t.catalogue.versions} flush>
            <ul className="divide-y divide-line">{(versions.data?.items ?? []).map((v) => <li key={v.version} className="flex items-center gap-3 px-4 py-2 text-sm"><span className="num w-10">v{v.version}</span><span className="min-w-0 flex-1 text-fg-2">{v.note ?? '—'}<span className="block text-xs">{summary(t, n, v.content, fmt)}</span></span><span className="text-xs text-fg-2">{fmt.date(v.createdAt)}</span></li>)}</ul>
          </Panel>}
        </div>
        <div className="flex flex-col gap-4">
          <Panel title={t.catalogue.identity}>
            <fieldset disabled={readOnly} className="flex flex-col gap-3">
              {!item && <TextField label={t.catalogue.code} value={code} onChange={(v) => setCode(v.toLowerCase().replace(/[^a-z0-9-]/g, ''))} dir="ltr" hint={t.catalogue.codeHint} required />}
              {!item && <SelectField label={t.catalogue.kind} value={kind} onChange={(v) => { setKind(v as ItemKind); setContent(v === 'plan' || v === 'addon' ? {} : { modules: [] }); }} options={(['bundle', 'module', 'plan', 'addon'] as const).map((k) => ({ value: k, label: t.itemKinds[k] }))} />}
              {kind === 'bundle' && <SelectField label={t.catalogue.bundleType} value={bundleType} onChange={(v) => setBundleType(v as typeof bundleType)} options={(['suite', 'industry', 'custom'] as const).map((k) => ({ value: k, label: t.bundleTypes[k] }))} />}
              <SelectField label={t.catalogue.family} value={family} onChange={setFamily} options={[{ value: '', label: t.catalogue.noFamily }, ...c.families.filter((f) => f.status === 'active').map((f) => ({ value: f.key, label: n.family(f.key) }))]} />
              {!item && <SelectField label={t.catalogue.audience} value={audience} onChange={(v) => setAudience(v as typeof audience)} options={[{ value: 'public', label: t.catalogue.public }, { value: 'internal', label: t.catalogue.internal }]} />}
              {(['fa', 'en', 'fr'] as const).map((l) => <TextField key={l} label={`${t.catalogue.name} (${l})`} value={name[l] ?? ''} onChange={(v) => setName({ ...name, [l]: v })} dir={l === 'fa' ? 'rtl' : 'ltr'} optional={l !== 'fa'} />)}
            </fieldset>
          </Panel>
          {owner && item?.status !== 'retired' && (
            <Panel>
              <div className="flex flex-col gap-3">
                {item && contentChanged && <><Alert tone="info">{t.catalogue.newVersionNote}</Alert><TextArea label={t.catalogue.versionNote} value={note} onChange={setNote} rows={2} maxLength={300} /></>}
                {error && <Alert>{error}</Alert>}
                <Button variant="primary" disabled={busy || !canSave} onClick={() => void save()}><Save className="size-4" />{item ? t.common.save : t.catalogue.createDraft}</Button>
              </div>
            </Panel>
          )}
        </div>
      </div>
      {item && <ReasonDialog open={statusDlg !== null} onOpenChange={(o) => !o && setStatusDlg(null)} submitLabel={t.common.confirm}
        title={statusDlg === 'active' ? t.catalogue.activate : statusDlg === 'retired' ? t.catalogue.retire : t.catalogue.toDraft}
        description={statusDlg === 'active' ? t.catalogue.activateSub : statusDlg === 'retired' ? t.catalogue.retireSub : t.catalogue.toDraftSub}
        onSubmit={async (reason) => { await api('PUT', `/console/catalogue/items/${item.code}/status`, { body: { status: statusDlg, reason } }); invalidate('catalogue'); toast(t.common.saved); }} />}
    </>
  );
}

/* ---------------------------------------------------------------- modules and features */

function Modules({ c }: { c: Catalogue }) {
  const { t } = useT();
  const { can } = useStaff();
  const n = useNames(c);
  const toast = useToast();
  const [edit, setEdit] = useState<{ kind: 'module' | 'feature'; key: string; availability: Availability; family?: string } | null>(null);
  const business = c.modules.filter((m) => m.sold);
  const groups = c.families.map((f) => ({ f, mods: business.filter((m) => m.family === f.key) })).filter((g) => g.mods.length);
  const loose = business.filter((m) => !m.family || !c.families.some((f) => f.key === m.family));
  const row = (m: Catalogue['modules'][number]) => (
    <li key={m.key} className="px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-medium">{n.module(m.key)}<span className="mx-2 text-xs font-normal text-fg-2" dir="ltr">{m.key}</span></span>
        {m.hasCode ? <Badge tone="success">{t.catalogue.hasCode}</Badge> : <Badge>{t.catalogue.noCode}</Badge>}
        <StatusBadge status={m.availability} />
        {can('owner') && <Button size="xs" variant="ghost" onClick={() => setEdit({ kind: 'module', key: m.key, availability: m.availability, family: m.family ?? '' })}>{t.common.edit}</Button>}
      </div>
      {c.features.filter((f) => f.module === m.key).length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5 ps-1">
          {c.features.filter((f) => f.module === m.key).map((f) => (
            <button key={f.key} type="button" disabled={!can('owner')} onClick={() => setEdit({ kind: 'feature', key: f.key, availability: f.availability })} className="rounded-full border border-line px-2 py-0.5 text-xs text-fg-2 enabled:hover:border-line-strong">
              {n.feature(f.key)} · {(t.status as Record<string, string>)[f.availability]}
            </button>
          ))}
        </div>
      )}
    </li>
  );
  return (
    <div className="flex flex-col gap-3">
      <Alert tone="info">{t.catalogue.modulesHelp}</Alert>
      {groups.map(({ f, mods }) => <Panel key={f.key} title={n.family(f.key)} flush><ul className="divide-y divide-line">{mods.map(row)}</ul></Panel>)}
      {loose.length > 0 && <Panel title={t.catalogue.noFamily} flush><ul className="divide-y divide-line">{loose.map(row)}</ul></Panel>}
      <ReasonDialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={edit ? (edit.kind === 'module' ? n.module(edit.key) : n.feature(edit.key)) : ''} description={t.catalogue.releaseHelp} submitLabel={t.common.save}
        onSubmit={async (reason) => {
          const path = edit!.kind === 'module' ? `/console/catalogue/modules/${edit!.key}` : `/console/catalogue/features/${edit!.key}`;
          await api('PUT', path, { body: { availability: edit!.availability, ...(edit!.kind === 'module' ? { familyKey: edit!.family || null } : {}), reason } });
          invalidate('catalogue'); toast(t.common.saved);
        }}>
        {edit && <SelectField label={t.catalogue.availability} value={edit.availability} onChange={(v) => setEdit({ ...edit, availability: v as Availability })} options={AVAIL.map((a) => ({ value: a, label: (t.status as Record<string, string>)[a] ?? a }))} />}
        {edit?.kind === 'module' && <SelectField label={t.catalogue.family} value={edit.family ?? ''} onChange={(v) => setEdit({ ...edit, family: v })} options={[{ value: '', label: t.catalogue.noFamily }, ...c.families.filter((f) => f.status === 'active').map((f) => ({ value: f.key, label: n.family(f.key) }))]} />}
      </ReasonDialog>
    </div>
  );
}

/* ---------------------------------------------------------------- families and limits */

function Families({ c }: { c: Catalogue }) {
  const { t, lang } = useT();
  const { can } = useStaff();
  const toast = useToast();
  const [edit, setEdit] = useState<{ key: string; isNew: boolean; name: I18nText; status: 'active' | 'archived' } | null>(null);
  return (
    <>
      <Panel title={t.catalogue.tabs.families} meta={t.catalogue.familiesHelp} flush actions={can('owner') && <Button size="sm" variant="secondary" onClick={() => setEdit({ key: '', isNew: true, name: {}, status: 'active' })}><Plus className="size-4" />{t.catalogue.newFamily}</Button>}>
        <ul className="divide-y divide-line">
          {c.families.map((f) => (
            <li key={f.key} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 font-medium">{nameIn(f.name, lang, f.key)}<span className="mx-2 text-xs font-normal text-fg-2" dir="ltr">{f.key}</span></span>
              <span className="text-xs text-fg-2">{c.modules.filter((m) => m.family === f.key).length} {t.catalogue.modulesCount}</span>
              <StatusBadge status={f.status} />
              {can('owner') && <Button size="xs" variant="ghost" onClick={() => setEdit({ key: f.key, isNew: false, name: f.name, status: f.status })}>{t.common.edit}</Button>}
            </li>
          ))}
        </ul>
      </Panel>
      <FormDialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={edit?.isNew ? t.catalogue.newFamily : t.catalogue.editFamily} submitLabel={t.common.save}
        canSubmit={Boolean(edit && /^[a-z][a-z0-9-]{1,38}$/.test(edit.key) && Object.values(edit.name).some(Boolean))}
        onSubmit={async () => {
          if (edit!.isNew) await api('POST', '/console/catalogue/families', { body: { key: edit!.key, name: edit!.name } });
          else await api('PUT', `/console/catalogue/families/${edit!.key}`, { body: { name: edit!.name, status: edit!.status } });
          invalidate('catalogue'); toast(t.common.saved);
        }}>
        {edit && <>
          {edit.isNew && <TextField label={t.catalogue.code} value={edit.key} onChange={(v) => setEdit({ ...edit, key: v.toLowerCase().replace(/[^a-z0-9-]/g, '') })} dir="ltr" hint={t.catalogue.codeHint} />}
          {(['fa', 'en', 'fr'] as const).map((l) => <TextField key={l} label={`${t.catalogue.name} (${l})`} value={edit.name[l] ?? ''} onChange={(v) => setEdit({ ...edit, name: { ...edit.name, [l]: v } })} dir={l === 'fa' ? 'rtl' : 'ltr'} optional={l !== 'fa'} />)}
          {!edit.isNew && <SelectField label={t.catalogue.status} value={edit.status} onChange={(v) => setEdit({ ...edit, status: v as 'active' | 'archived' })} options={[{ value: 'active', label: t.status.active }, { value: 'archived', label: t.status.archived }]} />}
        </>}
      </FormDialog>
    </>
  );
}

function Limits({ c }: { c: Catalogue }) {
  const { t, fmt } = useT();
  const n = useNames(c);
  return (
    <Table head={[t.catalogue.limit, t.catalogue.unit, t.catalogue.enforcement, t.catalogue.example]}>
      {c.limits.map((l) => <tr key={l.key}><td className="px-3 py-2.5">{n.limit(l.key)}<span className="block text-xs text-fg-2" dir="ltr">{l.key}</span></td><td className="px-3 py-2.5">{t.units[l.unit]}</td><td className="px-3 py-2.5">{t.enforcement[l.enforcement]}</td><td className="px-3 py-2.5 text-fg-2">{limitText(t, fmt, l.unit, l.unit === 'bytes' ? 10 * 1024 ** 3 : 25)}</td></tr>)}
    </Table>
  );
}
