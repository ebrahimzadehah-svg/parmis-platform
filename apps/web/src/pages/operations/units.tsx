/* Operational units (ADR-043): the register (tree per legal entity) and the workspace of one unit. A unit — factory,
   power plant, warehouse, branch… — has a stable identity and a lifecycle of its own; projects attach to it over time
   (construction, expansion, repowering) and it outlives them. Modules work "for" a unit the same way they work for a
   project: the same pages and data, opened from the unit. */
import { useMemo, useState } from 'react';
import { ChevronRight, FolderKanban, Layers, MapPin, Pencil, Plus, AlertTriangle } from 'lucide-react';
import { Badge, Button, cn, Code, Panel, Tabs, TabsContent, TabsList, TabsTrigger } from '@pax/ui';
import { CAPABILITIES, LIFECYCLE_STAGE_KEYS, LIFECYCLE_STAGES, OPERATIONAL_UNIT_TYPE_KEYS } from '@pax/shared';
import { api } from '@/lib/api';
import { l3, unitIcon, unitTypeName, useUnits, type OperationalUnit } from '@/lib/context';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { LegalEntity, OrgUnit } from '@/lib/types';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { moduleOf } from '@/modules/registry';
import { navigate as go, useRoute } from '@/lib/router';
import { FormsRegister } from '../forms/register';
import { Shell } from '@/shell/shell';
import { Exposure, IncidentRegister, QuickReport } from '../hse/hse';
import { QualityPage } from '../quality/quality';
import { Loaded, PageHeader, StatusBadge } from '../common';

const STAGE_TONE: Record<string, 'info' | 'success' | 'warning' | 'neutral'> = { operation: 'success', maintenance: 'warning', decommissioning: 'neutral' };
const stageTone = (s: string) => STAGE_TONE[s] ?? 'info';
const stageName = (s: string, lang: string) => l3((LIFECYCLE_STAGES as Record<string, { en: string; fr: string; fa: string }>)[s], lang) || s;

function useStructure() {
  const { can } = useReady();
  return useResource(async (signal) => {
    const [le, ou] = await Promise.all([
      can('company-core.legal-entity.view') ? api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal }) : Promise.resolve({ items: [] as LegalEntity[] }),
      can('company-core.org-unit.view') ? api<{ items: OrgUnit[] }>('GET', '/company-core/org-units', { signal }) : Promise.resolve({ items: [] as OrgUnit[] }),
    ]);
    return { entities: le.items, orgUnits: ou.items };
  }, [], ['structure']);
}

export function OperationsPage() {
  const { t, lang, fmt } = useT();
  const units = useUnits();
  const structure = useStructure();
  const [edit, setEdit] = useState<OperationalUnit | 'new' | { parentId: string; legalEntityId: string } | null>(null);
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const o = t.ops;
  return (
    <Shell crumbs={[{ label: o.title }]}>
      <PageHeader title={o.title} sub={o.sub}>
        {units.data?.canCreate && <Button variant="primary" onClick={() => setEdit('new')} disabled={!structure.data?.entities.length}><Plus className="size-4" />{o.newUnit}</Button>}
      </PageHeader>
      <Loaded r={units}>{(d) => {
        const ql = q.trim().toLowerCase();
        const shown = d.items.filter((u) => (!type || u.type === type) && (!ql || `${u.code} ${u.name}`.toLowerCase().includes(ql)));
        const byType = OPERATIONAL_UNIT_TYPE_KEYS.map((k) => [k, d.items.filter((u) => u.type === k).length] as const).filter(([, n]) => n > 0);
        const entities = structure.data?.entities ?? [];
        const leIds = [...new Set(shown.map((u) => u.legalEntityId))];
        return d.items.length === 0 ? (
          <Panel><div className="flex flex-col items-start gap-2 py-4"><p className="text-sm font-medium">{o.emptyTitle}</p><p className="max-w-xl text-sm text-fg-2">{o.empty}</p>
            {d.canCreate && <Button variant="primary" onClick={() => setEdit('new')}><Plus className="size-4" />{o.newUnit}</Button>}</div></Panel>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setType('')} className={cn('rounded-full border px-3 py-1 text-xs', !type ? 'border-accent bg-accent-soft text-accent-text' : 'border-line hover:bg-surface-2')}>{o.all} · {fmt.num(d.items.length)}</button>
              {byType.map(([k, n]) => { const I = unitIcon(k); return (
                <button key={k} type="button" onClick={() => setType(type === k ? '' : k)} className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs', type === k ? 'border-accent bg-accent-soft text-accent-text' : 'border-line hover:bg-surface-2')}><I className="size-3.5" />{unitTypeName(k, lang)} · {fmt.num(n)}</button>
              ); })}
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={o.search} className="ms-auto h-8 w-60 rounded-md border border-line-input bg-surface px-2 text-sm" />
            </div>
            {leIds.map((le) => (
              <Panel key={le} title={entities.find((e) => e.id === le)?.name ?? o.legalEntity} flush>
                <UnitRows units={shown.filter((u) => u.legalEntityId === le)} all={d.items} parentId={null} depth={0} onAdd={d.canCreate ? (u) => setEdit({ parentId: u.id, legalEntityId: u.legalEntityId }) : undefined} />
              </Panel>
            ))}
          </div>
        );
      }}</Loaded>
      {edit && structure.data && <UnitDialog init={edit} entities={structure.data.entities} orgUnits={structure.data.orgUnits} units={units.data?.items ?? []} onClose={() => setEdit(null)} />}
    </Shell>
  );
}

function UnitRows({ units, all, parentId, depth, onAdd }: { units: OperationalUnit[]; all: OperationalUnit[]; parentId: string | null; depth: number; onAdd?: (u: OperationalUnit) => void }) {
  const { t, lang, fmt } = useT();
  /* roots: no parent, or a parent outside the filtered list */
  const rows = units.filter((u) => (parentId ? u.parentId === parentId : !u.parentId || !units.some((x) => x.id === u.parentId))).sort((a, b) => a.code.localeCompare(b.code));
  if (!rows.length) return null;
  return (
    <ul className={cn(depth === 0 ? 'divide-y divide-line' : '')}>
      {rows.map((u) => {
        const I = unitIcon(u.type);
        return (
          <li key={u.id}>
            <div className="group flex items-center gap-3 px-3 py-2 hover:bg-surface-2/60" style={{ paddingInlineStart: `${12 + depth * 24}px` }}>
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-3"><I className="size-4" /></span>
              <button type="button" onClick={() => navigate(`/u/${u.id}`)} className="min-w-0 flex-1 text-start">
                <span className="flex items-center gap-2"><Code className="text-xs">{u.code}</Code><span className="truncate text-sm font-medium">{u.name}</span></span>
                <span className="text-2xs text-fg-2">{unitTypeName(u.type, lang)}{u.projects ? ` · ${fill(t.ops.projectsN, { n: fmt.num(u.projects) })}` : ''}</span>
              </button>
              <Badge tone={stageTone(u.lifecycleStage)}>{stageName(u.lifecycleStage, lang)}</Badge>
              {u.status !== 'active' && <StatusBadge status={u.status} />}
              {onAdd && <Button size="icon-xs" variant="ghost" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label={t.ops.newSubUnit} onClick={() => onAdd(u)}><Plus className="size-3" /></Button>}
              <ChevronRight className="size-4 text-fg-3 flip-rtl" />
            </div>
            <UnitRows units={all.filter((x) => x.parentId === u.id)} all={all} parentId={u.id} depth={depth + 1} onAdd={onAdd} />
          </li>
        );
      })}
    </ul>
  );
}

function UnitDialog({ init, entities, orgUnits, units, onClose }: {
  init: OperationalUnit | 'new' | { parentId: string; legalEntityId: string }; entities: LegalEntity[]; orgUnits: OrgUnit[]; units: OperationalUnit[]; onClose: () => void;
}) {
  const { t, lang } = useT();
  const toast = useToast();
  const existing = typeof init === 'object' && 'id' in init ? init : null;
  const seed = typeof init === 'object' && !('id' in init) ? init : null;
  const [f, setF] = useState(() => ({
    code: existing?.code ?? '', name: existing?.name ?? '', type: existing?.type ?? (seed ? 'production-line' : 'site'), legalEntityId: existing?.legalEntityId ?? seed?.legalEntityId ?? entities[0]?.id ?? '',
    orgUnitId: existing?.orgUnitId ?? '', parentId: existing?.parentId ?? seed?.parentId ?? '', lifecycleStage: existing?.lifecycleStage ?? 'operation', status: existing?.status ?? 'active',
    country: existing?.country ?? '', address: existing?.address ?? '', description: existing?.description ?? '',
  }));
  const o = t.ops;
  /* a unit cannot sit under itself or one of its sub-units */
  const below = useMemo(() => { const out = new Set<string>(); if (!existing) return out; const walk = (id: string) => { out.add(id); for (const c of units.filter((u) => u.parentId === id)) walk(c.id); }; walk(existing.id); return out; }, [existing, units]);
  const parents = units.filter((u) => u.legalEntityId === f.legalEntityId && !below.has(u.id));
  const body = {
    name: f.name.trim(), type: f.type, orgUnitId: f.orgUnitId || null, parentId: f.parentId || null, lifecycleStage: f.lifecycleStage, status: f.status,
    country: /^[A-Z]{2}$/.test(f.country) ? f.country : null, address: f.address.trim() || null, description: f.description.trim() || null,
  };
  return (
    <FormDialog open onOpenChange={(x) => { if (!x) onClose(); }} wide title={existing ? `${existing.code} — ${existing.name}` : o.newUnit} submitLabel={existing ? t.common.save : t.common.create} canSubmit={Boolean(f.name.trim() && (existing || f.code))}
      onSubmit={async () => {
        if (existing) await api('PUT', `/company-core/operational-units/${existing.id}`, { body: { ...body, expectedVersion: existing.version } });
        else await api('POST', '/company-core/operational-units', { body: { ...body, code: f.code, legalEntityId: f.legalEntityId } });
        invalidate('units'); toast(t.common.saved);
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={o.type} value={f.type} onChange={(v) => setF({ ...f, type: v })} options={OPERATIONAL_UNIT_TYPE_KEYS.map((k) => ({ value: k, label: unitTypeName(k, lang) }))} />
        <SelectField label={o.stage} value={f.lifecycleStage} onChange={(v) => setF({ ...f, lifecycleStage: v })} options={LIFECYCLE_STAGE_KEYS.map((k) => ({ value: k, label: l3(LIFECYCLE_STAGES[k], lang) }))} />
        {!existing && <TextField label={t.common.code} value={f.code} onChange={(v) => setF({ ...f, code: v.replace(/[^A-Za-z0-9._\-/]/g, '').slice(0, 40) })} required dir="ltr" autoFocus />}
        <TextField label={t.common.name} value={f.name} onChange={(v) => setF({ ...f, name: v })} required maxLength={200} />
        {!existing && <SelectField label={o.legalEntity} value={f.legalEntityId} onChange={(v) => setF({ ...f, legalEntityId: v, parentId: '', orgUnitId: '' })} options={entities.map((e) => ({ value: e.id, label: e.name }))} />}
        <SelectField label={o.parent} value={f.parentId} onChange={(v) => setF({ ...f, parentId: v })} options={[{ value: '', label: o.noParent }, ...parents.map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))]} />
        <SelectField label={o.orgUnit} value={f.orgUnitId} onChange={(v) => setF({ ...f, orgUnitId: v })} options={[{ value: '', label: '—' }, ...orgUnits.filter((u) => u.legalEntityId === f.legalEntityId).map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))]} />
        <TextField label={t.common.country} value={f.country} onChange={(v) => setF({ ...f, country: v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) })} optional dir="ltr" placeholder="FR" />
        {existing && <SelectField label={o.status} value={f.status} onChange={(v) => setF({ ...f, status: v })} options={(['active', 'inactive', 'archived'] as const).map((s) => ({ value: s, label: (t.status as Record<string, string>)[s] ?? s }))} />}
      </div>
      <TextField label={o.address} value={f.address} onChange={(v) => setF({ ...f, address: v })} optional maxLength={500} />
      <TextField label={o.description} value={f.description} onChange={(v) => setF({ ...f, description: v })} optional maxLength={2000} />
    </FormDialog>
  );
}

interface UnitDetail extends Omit<OperationalUnit, 'projects'> {
  children: (OperationalUnit & { projects: number })[]; portfolios: { id: string; code: string; name: string; type: string }[];
  projects: { id: string; code: string; name: string; status: string; startDate: string | null; endDate: string | null }[]; canManage: boolean;
}

/* the workspace of one unit: identity and lifecycle, what belongs to it, and the modules that work for it */
export function UnitPage({ id }: { id: string }) {
  const { t, lang, fmt } = useT();
  const { ready } = useReady();
  const r = useResource((signal) => api<UnitDetail>('GET', `/company-core/operational-units/${id}`, { signal }), [id], ['units']);
  const structure = useStructure();
  const units = useUnits();
  const [edit, setEdit] = useState(false);
  const o = t.ops;
  const route = useRoute();
  const { can } = useReady();
  const tab = route.query.get('tab') ?? 'overview';
  /* ADR-047: a site, factory or plant reports and follows its own incidents, without a project */
  const safety = ready.access.modules.includes('hse-quality') && (can('hse-quality.report.create') || can('hse-quality.record.view'));
  const quality = ready.access.modules.includes('hse-quality') && (can('hse-quality.quality.view') || can('hse-quality.quality.request') || can('hse-quality.quality.manage'));
  return (
    <Shell crumbs={[{ label: o.title, path: '/operations' }, { label: r.data ? `${r.data.code} — ${r.data.name}` : '…' }]}>
      <Loaded r={r}>{(u) => {
        const I = unitIcon(u.type);
        const stageIdx = LIFECYCLE_STAGE_KEYS.indexOf(u.lifecycleStage as never);
        /* modules that work in this kind of unit and that the company has (never a planned module, ADR-043 26) */
        const here = CAPABILITIES.filter((c) => c.type === 'business-module' || c.type === 'industry-extension')
          .filter((c) => c.contexts === 'any' || (c.contexts as readonly string[]).includes(u.type))
          .filter((c) => c.module && ready.access.modules.includes(c.module) && moduleOf(c.module));
        return (
          <>
            <PageHeader title={`${u.code} — ${u.name}`} sub={<span className="inline-flex flex-wrap items-center gap-2"><I className="size-4" />{unitTypeName(u.type, lang)}
              <Badge tone={stageTone(u.lifecycleStage)}>{stageName(u.lifecycleStage, lang)}</Badge><StatusBadge status={u.status} /></span>}>
              {u.canManage && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" />{t.common.edit}</Button>}
            </PageHeader>
            <Tabs value={tab} onValueChange={(v) => go(`/u/${id}`, { tab: v }, { replace: true })}>
            <TabsList><TabsTrigger value="overview">{t.project.overview}</TabsTrigger>{can('forms.entry.create') && <TabsTrigger value="forms">{t.forms.tab}</TabsTrigger>}
              {safety && <TabsTrigger value="hse">{t.hse.tab}</TabsTrigger>}{quality && <TabsTrigger value="quality">{t.quality.tab}</TabsTrigger>}</TabsList>
            {safety && <TabsContent value="hse" className="pt-4"><SiteSafety unitId={id} code={u.code} /></TabsContent>}
            {quality && <TabsContent value="quality" className="pt-4"><QualityPage kind="units" id={id} /></TabsContent>}
            {can('forms.entry.create') && <TabsContent value="forms" className="pt-4"><FormsRegister projectId={null} unitId={id} /></TabsContent>}
            <TabsContent value="overview" className="pt-4">
            <div className="flex flex-col gap-4">
              <Panel title={o.lifecycle}>
                <ol className="flex flex-wrap items-center gap-1 text-2xs">
                  {LIFECYCLE_STAGE_KEYS.map((k, i) => (
                    <li key={k} className={cn('rounded-full px-2 py-1', i === stageIdx ? 'bg-accent text-white' : i < stageIdx ? 'bg-accent-soft text-accent-text' : 'bg-surface-2 text-fg-3')}>{l3(LIFECYCLE_STAGES[k], lang)}</li>
                  ))}
                </ol>
                <p className="mt-2 text-xs text-fg-2">{o.lifecycleHint}</p>
              </Panel>
              <div className="grid gap-4 lg:grid-cols-2">
                <Panel title={o.details}>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                    <dt className="text-fg-2">{o.legalEntity}</dt><dd>{structure.data?.entities.find((e) => e.id === u.legalEntityId)?.name ?? '—'}</dd>
                    <dt className="text-fg-2">{o.orgUnit}</dt><dd>{structure.data?.orgUnits.find((x) => x.id === u.orgUnitId)?.name ?? '—'}</dd>
                    <dt className="text-fg-2">{o.parent}</dt><dd>{u.parentId ? <a className="hover:underline" href={`#/u/${u.parentId}`}>{units.data?.items.find((x) => x.id === u.parentId)?.name ?? '…'}</a> : '—'}</dd>
                    {u.country && <><dt className="text-fg-2">{t.common.country}</dt><dd dir="ltr" className="text-start">{u.country}</dd></>}
                    {u.address && <><dt className="text-fg-2"><MapPin className="inline size-3.5" /> {o.address}</dt><dd>{u.address}</dd></>}
                  </dl>
                  {u.description && <p className="mt-3 whitespace-pre-wrap text-sm text-fg-2">{u.description}</p>}
                </Panel>
                <Panel title={o.modulesHere} icon={<Layers className="size-4" />}>
                  {here.length === 0 ? <p className="text-sm text-fg-2">{o.noModulesHere}</p> : (
                    <ul className="flex flex-wrap gap-2">{here.map((c) => <li key={c.id}><Badge variant="outline">{l3(c.name, lang)}</Badge></li>)}</ul>
                  )}
                </Panel>
              </div>
              <Panel title={o.projects} icon={<FolderKanban className="size-4" />} flush>
                {u.projects.length === 0 ? <p className="p-4 text-sm text-fg-2">{o.noProjects}</p> : (
                  <ul className="divide-y divide-line">{u.projects.map((p) => (
                    <li key={p.id}><a href={`#/p/${p.id}`} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2/60"><Code className="text-xs">{p.code}</Code><span className="flex-1 truncate">{p.name}</span>
                      <span className="num text-xs text-fg-2">{fmt.date(p.startDate)} → {fmt.date(p.endDate)}</span><StatusBadge status={p.status} /></a></li>
                  ))}</ul>
                )}
              </Panel>
              {u.children.length > 0 && (
                <Panel title={o.subUnits} flush>
                  <ul className="divide-y divide-line">{u.children.map((c) => { const C = unitIcon(c.type); return (
                    <li key={c.id}><a href={`#/u/${c.id}`} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2/60"><C className="size-4" /><Code className="text-xs">{c.code}</Code><span className="flex-1 truncate">{c.name}</span><span className="text-2xs text-fg-2">{unitTypeName(c.type, lang)}</span></a></li>
                  ); })}</ul>
                </Panel>
              )}
              {u.portfolios.length > 0 && (
                <Panel title={t.pf.title}>
                  <ul className="flex flex-wrap gap-2">{u.portfolios.map((p) => <li key={p.id}><a href={`#/portfolios/${p.id}`}><Badge variant="outline">{p.code} · {p.name}</Badge></a></li>)}</ul>
                </Panel>
              )}
            </div>
            </TabsContent>
            </Tabs>
            {edit && structure.data && <UnitDialog init={{ ...u, projects: u.projects.length }} entities={structure.data.entities} orgUnits={structure.data.orgUnits} units={units.data?.items ?? []} onClose={() => setEdit(false)} />}
          </>
        );
      }}</Loaded>
    </Shell>
  );
}

function SiteSafety({ unitId, code }: { unitId: string; code: string }) {
  const { t } = useT();
  const { can } = useReady();
  const [report, setReport] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-fg-2">{t.hse.flash.siteIncidents}</p>
        {can('hse-quality.report.create') && <Button size="sm" className="ms-auto" onClick={() => setReport(true)}><AlertTriangle className="size-3.5" />{t.hse.newIncident}</Button>}
      </div>
      <IncidentRegister base={`/hse/units/${unitId}`} code={code} />
      {can('hse-quality.record.view') && <Exposure base={`/hse/units/${unitId}`} manage={can('hse-quality.record.manage')} />}
      {report && <QuickReport path={`/hse/units/${unitId}/incidents`} onClose={() => setReport(false)} />}
    </div>
  );
}
