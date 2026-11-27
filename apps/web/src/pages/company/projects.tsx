import { useMemo, useState } from 'react';
import { createColumnHelper, type ColumnDef } from '@tanstack/react-table';
import { Plus, FolderOpen } from 'lucide-react';
import { Button, Code } from '@pax/ui';
import { DataTable, type FilterField, type SavedView } from '@pax/ui/table';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { useTableSetup } from '@/lib/table';
import type { LegalEntity, Member, OrgUnit, Project } from '@/lib/types';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { unitTypeName, useUnits } from '@/lib/context';
import { Loaded, Loading, PageHeader, StatusBadge } from '../common';

const STATUSES = ['planned', 'active', 'closed', 'archived'];
const VIEWS: SavedView[] = [
  { id: 'all', builtIn: 'all', filters: [], group: 'none' },
  { id: 'active', builtIn: 'active', filters: [{ id: 'a', field: 'status', op: 'is', value: 'active' }], group: 'none' },
  { id: 'planned', builtIn: 'planned', filters: [{ id: 'p', field: 'status', op: 'is', value: 'planned' }], group: 'none' },
];

/* Project register (company-core 3.4): the list is already limited to the caller's scope by the API (scenario 7). */
export function ProjectsPage() {
  const { t } = useT();
  const { can } = useReady();
  const r = useResource(async (signal) => {
    const [p, le, ou] = await Promise.all([
      api<{ items: Project[] }>('GET', '/company-core/projects', { signal }),
      can('company-core.legal-entity.view') ? api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal }) : Promise.resolve({ items: [] as LegalEntity[] }),
      can('company-core.org-unit.view') ? api<{ items: OrgUnit[] }>('GET', '/company-core/org-units', { signal }) : Promise.resolve({ items: [] as OrgUnit[] }),
    ]);
    return { projects: p.items, entities: le.items, units: ou.items };
  }, [], ['projects', 'structure']);
  /* ?new=1 (quick create, palette) opens the form at once */
  const [creating, setCreating] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('new') === '1' && can('company-core.project.create'));
  return (
    <Shell crumbs={[{ label: t.nav.projects }]}>
      <PageHeader title={t.projects.title}>
        {can('company-core.project.create') && <Button variant="primary" onClick={() => setCreating(true)} disabled={!r.data?.entities.length}><Plus className="size-4" />{t.projects.newProject}</Button>}
      </PageHeader>
      <Loaded r={r}>{(d) => <>
        <ProjectTable {...d} />
        {creating && <NewProjectDialog entities={d.entities} units={d.units} onClose={() => setCreating(false)} />}
      </>}</Loaded>
    </Shell>
  );
}

function ProjectTable({ projects, entities, units }: { projects: Project[]; entities: LegalEntity[]; units: OrgUnit[] }) {
  const { t, fmt } = useT();
  const { adapter, lang, format, ready } = useTableSetup('projects');
  const leName = (id: string) => entities.find((e) => e.id === id)?.name ?? '—';
  const unitName = (id: string | null) => (id ? units.find((u) => u.id === id)?.name ?? '—' : '—');
  const columns = useMemo<ColumnDef<Project, any>[]>(() => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const ch = createColumnHelper<Project>();
    return [
      ch.accessor('code', { id: 'code', header: t.common.code, size: 120, meta: { label: t.common.code, kind: 'text', sticky: true }, cell: ({ getValue }) => <Code className="font-medium">{getValue()}</Code> }),
      ch.accessor('name', { id: 'name', header: t.common.name, size: 260, meta: { label: t.common.name, kind: 'text' }, cell: ({ getValue }) => <span className="truncate font-medium">{getValue()}</span> }),
      ch.accessor('status', { id: 'status', header: t.common.status, size: 130, meta: { label: t.common.status, kind: 'status' }, cell: ({ getValue }) => <StatusBadge status={getValue()} /> }),
      ch.accessor((p) => leName(p.legalEntityId), { id: 'legalEntity', header: t.company.legalEntity, size: 180, meta: { label: t.company.legalEntity, kind: 'enum' }, cell: ({ getValue }) => <span className="truncate text-fg-2">{getValue()}</span> }),
      ch.accessor((p) => unitName(p.orgUnitId), { id: 'unit', header: t.projects.responsibleUnit, size: 180, meta: { label: t.projects.responsibleUnit, kind: 'enum' }, cell: ({ getValue }) => <span className="truncate text-fg-2">{getValue()}</span> }),
      ch.accessor((p) => p.startDate ?? '', { id: 'start', header: t.projects.startDate, size: 120, meta: { label: t.projects.startDate, kind: 'date' }, cell: ({ getValue }) => <span className="num text-fg-2">{fmt.date(getValue() as string)}</span> }),
      ch.accessor((p) => p.endDate ?? '', { id: 'end', header: t.projects.endDate, size: 120, meta: { label: t.projects.endDate, kind: 'date' }, cell: ({ getValue }) => <span className="num text-fg-2">{fmt.date(getValue() as string)}</span> }),
    ];
  }, [t, fmt, entities, units]); // eslint-disable-line react-hooks/exhaustive-deps
  const fields = useMemo<FilterField<Project>[]>(() => [
    { id: 'status', label: t.common.status, kind: 'status', get: (p) => p.status, options: STATUSES.map((s) => ({ value: s, label: (t.status as Record<string, string>)[s] ?? s })) },
    { id: 'legalEntity', label: t.company.legalEntity, kind: 'enum', get: (p) => p.legalEntityId, options: entities.map((e) => ({ value: e.id, label: e.name })) },
    { id: 'name', label: t.common.name, kind: 'text', get: (p) => `${p.code} ${p.name}` },
    { id: 'start', label: t.projects.startDate, kind: 'date', get: (p) => p.startDate ?? '' },
  ], [t, entities]);
  if (!ready) return <Loading />;
  return (
    <DataTable<Project>
      data={projects} columns={columns} getRowId={(p) => p.id} ariaLabel={t.projects.title} lang={lang} format={format}
      labels={{ noRows: t.projects.empty }}
      filterFields={fields} searchText={(p) => `${p.code} ${p.name}`} searchPlaceholder={t.common.search}
      views={VIEWS} viewLabel={(v) => (v.builtIn === 'active' ? t.projects.viewActive : v.builtIn === 'planned' ? t.projects.viewPlanned : v.builtIn === 'all' ? t.projects.viewAll : v.name ?? '')}
      adapter={adapter} initialSorting={[{ id: 'code', desc: false }]} sortableColumns={['code', 'name', 'status', 'start', 'end']}
      groupOptions={[{ id: 'status', label: t.common.status, key: (p) => p.status, order: STATUSES, render: (k) => <StatusBadge status={k} /> }, { id: 'legalEntity', label: t.company.legalEntity, key: (p) => p.legalEntityId, render: (k) => leName(k) }]}
      card={{ title: 'name', subtitle: 'code', status: 'status', fields: ['legalEntity', 'start'] }}
      renderDetail={(p) => <ProjectDetail project={p} entity={leName(p.legalEntityId)} unit={unitName(p.orgUnitId)} />} detailTitle={(p) => `${p.code} · ${p.name}`}
      exportFileName="pax-projects.csv" enableCsv
      pagination={{ pageSizes: [25, 50, 100], initialPageSize: 25 }}
      appearance={{ framed: true, headerBg: 'canvas', viewsStyle: 'tabs', toolbar: 'full' }}
    />
  );
}

function ProjectDetail({ project, entity, unit }: { project: Project; entity: string; unit: string }) {
  const { t, fmt } = useT();
  const { can } = useReady();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const rows: [string, React.ReactNode][] = [
    [t.common.code, <Code>{project.code}</Code>], [t.common.status, <StatusBadge status={project.status} />], [t.company.legalEntity, entity],
    [t.projects.responsibleUnit, unit], [t.projects.startDate, fmt.date(project.startDate)], [t.projects.endDate, fmt.date(project.endDate)],
  ];
  return (
    <div className="flex flex-col gap-4 p-4">
      <dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2 text-sm">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-fg-2">{k}</dt><dd className="min-w-0">{v}</dd></div>)}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => navigate(`/p/${project.id}`)}><FolderOpen className="size-3.5" />{t.project.open}</Button>
        {can('company-core.project.manage') && can('company-core.member.view') && <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus className="size-3.5" />{t.projects.addMember}</Button>}
      </div>
      {adding && <AddMemberDialog projectId={project.id} onClose={() => setAdding(false)} onDone={() => toast(t.common.saved)} />}
    </div>
  );
}

function AddMemberDialog({ projectId, onClose, onDone }: { projectId: string; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const members = useResource((signal) => api<{ items: Member[] }>('GET', '/company-core/members', { signal }), [], ['members']);
  const [membershipId, setM] = useState('');
  const [title, setTitle] = useState('');
  const active = (members.data?.items ?? []).filter((m) => m.status === 'active');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.projects.addMember} submitLabel={t.common.save} canSubmit={Boolean(membershipId)}
      onSubmit={async () => { await api('POST', `/company-core/projects/${projectId}/members`, { body: { membershipId, title: title.trim() || null } }); invalidate('projects', 'team'); onDone(); }}>
      <SelectField label={t.projects.member} value={membershipId} onChange={setM}
        options={[{ value: '', label: '—' }, ...active.map((m) => ({ value: m.id, label: `${m.displayName ?? t.common.unknownPerson} · ${m.email ?? ''}` }))]} />
      <TextField label={t.projects.projectTitle} value={title} onChange={setTitle} optional maxLength={120} />
    </FormDialog>
  );
}

function NewProjectDialog({ entities, units, onClose }: { entities: LegalEntity[]; units: OrgUnit[]; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const opUnits = useUnits();
  const [opUnit, setOpUnit] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('unit') ?? '');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [legalEntityId, setLe] = useState(entities[0]?.id ?? '');
  const [orgUnitId, setUnit] = useState('');
  const [startDate, setStart] = useState('');
  const [endDate, setEnd] = useState('');
  const datesOk = !startDate || !endDate || startDate <= endDate;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.projects.newProject} submitLabel={t.common.create} canSubmit={Boolean(code && name.trim() && legalEntityId && datesOk)} wide
      onSubmit={async () => {
        await api('POST', '/company-core/projects', { body: { code, name: name.trim(), legalEntityId, orgUnitId: orgUnitId || null, operationalUnitId: opUnit || null, ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}) } });
        invalidate('projects'); toast(t.projects.created);
      }}>
      <div className="grid grid-cols-[160px_1fr] gap-3">
        <TextField label={t.common.code} value={code} onChange={(v) => setCode(v.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40))} required dir="ltr" autoFocus />
        <TextField label={t.common.name} value={name} onChange={setName} required maxLength={200} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={t.company.legalEntity} value={legalEntityId} onChange={(v) => { setLe(v); setUnit(''); }} options={entities.map((e) => ({ value: e.id, label: e.name }))} />
        <SelectField label={t.projects.responsibleUnit} optional value={orgUnitId} onChange={setUnit}
          options={[{ value: '', label: t.common.none }, ...units.filter((u) => u.legalEntityId === legalEntityId).map((u) => ({ value: u.id, label: `${u.code} · ${u.name}` }))]} />
        {(opUnits.data?.items.length ?? 0) > 0 && <SelectField label={t.ops.unit} optional value={opUnit} onChange={setOpUnit}
          options={[{ value: '', label: t.ops.noUnit }, ...(opUnits.data?.items ?? []).map((u) => ({ value: u.id, label: `${u.code} · ${u.name} (${unitTypeName(u.type, lang)})` }))]} />}
        <TextField label={t.projects.startDate} type="date" value={startDate} onChange={setStart} optional dir="ltr" />
        <TextField label={t.projects.endDate} type="date" value={endDate} onChange={setEnd} optional dir="ltr" error={datesOk ? undefined : t.projects.endBeforeStart} />
      </div>
    </FormDialog>
  );
}
