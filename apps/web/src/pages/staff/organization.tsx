/* F-078: the organisation of the company and of each project. The chart of a day (positions under the one they report
   to, who holds each seat that day, the seats left vacant), the positions and the jobs they are based on, and the
   assignments of people to positions (proposed, approved by the position manager, ended or corrected, never edited:
   J-0, ADR-087). Rights: staff.position.view reads, staff.position.manage changes. */
import { useMemo, useState } from 'react';
import { Briefcase, GitFork, Network, Plus, UserRound } from 'lucide-react';
import { Badge, Button, KpiTile, OrgTree, Panel, Segmented, type TreeNode } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useHrNav } from '@/lib/hr-nav';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

type L3 = Record<string, string>;
interface ChartNode { id: string; code: string; title: string; headcount: number; holders: { employeeId: string; name: string; kind: string }[]; vacant: number; children: ChartNode[]; depth: number }
interface Chart { on: string; projectId: string | null; roots: ChartNode[]; totals: { positions: number; seats: number; filled: number; vacant: number }; titles: Record<string, L3>; projects: { id: string; code: string; name: string }[]; can: { manage: boolean } }
interface Position { id: string; code: string; jobId: string; jobCode: string; legalEntityId: string; projectId: string | null; headcount: number; occupied: number; validFrom: string; validTo: string | null; reportsToId: string | null }
interface Positions { items: Position[]; legalEntities: { id: string; name: string }[]; projects: { id: string; code: string; name: string }[]; can: { manage: boolean } }
interface Job { id: string; code: string; status: string; currentVersionNo: number; versions: { versionNo: number; validFrom: string; title: L3; family: string | null; level: string | null }[] }
interface Assignment { id: string; employeeId: string; employeeName: string; positionId: string; positionCode: string; kind: string; allocationPct: number; validFrom: string; validTo: string | null; state: string; life: string; reason: string | null; version: number }

const today = () => new Date().toISOString().slice(0, 10);
const jobTitle = (j: Job | undefined, lang: string) => { const v = j?.versions[j.versions.length - 1]; return v ? v.title[lang] || v.title.fa || v.title.en || j!.code : j?.code ?? '—'; };

export function OrganizationPage({ section }: { section?: string }) {
  const { t } = useT();
  const O = t.organization;
  const moduleNav = useHrNav();
  const tab = section === 'positions' || section === 'assignments' ? section : 'chart';
  return (
    <Shell crumbs={[{ label: t.hr.title, path: '/hr' }, { label: O.tabs[tab] }]} moduleNav={moduleNav}>
      <PageHeader title={O.tabs[tab]} sub={O.subs[tab]}>
        <div className="max-w-full overflow-x-auto scroll-thin" data-org-tabs><Segmented ariaLabel={O.title} value={tab} onChange={(v) => navigate(v === 'chart' ? '/organization' : `/organization/${v}`)}
          options={[{ value: 'chart', label: O.tabs.chart, icon: <Network className="size-4" /> }, { value: 'positions', label: O.tabs.positions, icon: <Briefcase className="size-4" /> }, { value: 'assignments', label: O.tabs.assignments, icon: <UserRound className="size-4" /> }]} /></div>
      </PageHeader>
      {tab === 'chart' ? <ChartView /> : tab === 'positions' ? <PositionsView /> : <AssignmentsView />}
    </Shell>
  );
}

function ChartView() {
  const { t, fmt, lang } = useT();
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const O = t.organization;
  const toast = useToast();
  const [project, setProject] = useState('');
  const [on, setOn] = useState(today());
  const [picked, setPicked] = useState<string | null>(null);
  const r = useResource((signal) => api<Chart>('GET', `/staff/org-chart?${new URLSearchParams({ on, ...(project ? { projectId: project } : {}) })}`, { signal }), [on, project], ['positions']);
  const pos = useResource((signal) => api<Positions>('GET', '/staff/positions', { signal }), [], ['positions']);
  return (
    <Loaded r={r}>{(d) => {
      const title = (id: string) => d.titles[id]?.[lang] || d.titles[id]?.fa || d.titles[id]?.en || '';
      const flat: ChartNode[] = []; const walk = (ns: ChartNode[]) => { for (const n of ns) { flat.push(n); walk(n.children); } }; walk(d.roots);
      const toTree = (n: ChartNode): TreeNode => ({
        key: n.id, code: n.code, label: title(n.id) || n.code,
        sub: n.holders.length ? n.holders.map((h) => (h.kind === 'acting' ? `${h.name} (${O.kinds.acting})` : h.name)).join('، ') : O.vacant,
        tone: n.vacant > 0 ? 'yellow' : 'indigo', badge: n.vacant > 0 ? fmt.num(n.vacant) : undefined, children: n.children.map(toTree), onSelect: () => setPicked(n.id),
      });
      const sel = flat.find((n) => n.id === picked) ?? null;
      const selPos = pos.data?.items.find((p) => p.id === picked);
      return (
        <div className="grid gap-4" data-org-chart>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-64"><SelectField label={O.project} value={project} onChange={(v) => { setProject(v); setPicked(null); }} options={[{ value: '', label: O.wholeCompany }, ...d.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))]} /></div>
            <div className="w-48"><TextField label={O.on} type="date" value={on} onChange={(v) => v && setOn(v)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-org-totals>
            <KpiTile label={O.totals.positions} value={<span data-figure="positions">{fmt.num(d.totals.positions)}</span>} />
            <KpiTile label={O.totals.seats} value={<span data-figure="seats">{fmt.num(d.totals.seats)}</span>} />
            <KpiTile label={O.totals.filled} value={<span data-figure="filled">{fmt.num(d.totals.filled)}</span>} tone="success" />
            <KpiTile label={O.totals.vacant} value={<span data-figure="vacant">{fmt.num(d.totals.vacant)}</span>} tone={d.totals.vacant ? 'warning' : undefined} />
          </div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Panel title={O.chart} icon={<Network className="size-4" />} kind="people">
              <OrgTree roots={d.roots.map(toTree)} ariaLabel={O.chart} dir={dir} empty={<p className="text-sm text-fg-2" data-org-empty>{O.empty}</p>} />
            </Panel>
            <Panel title={sel ? `${sel.code} · ${title(sel.id)}` : O.pick} icon={<GitFork className="size-4" />} kind="people">
              {!sel ? <p className="text-sm text-fg-2">{O.pickHint}</p> : (
                <div className="grid gap-3 text-sm" data-org-detail={sel.code}>
                  <p>{fill(O.seatsLine, { h: fmt.num(sel.headcount), v: fmt.num(sel.vacant) })}</p>
                  <ul className="divide-y divide-line">{sel.holders.map((h) => (
                    <li key={h.employeeId} className="flex items-center justify-between py-1.5">
                      <button type="button" className="hover:underline" onClick={() => navigate(`/employees/${h.employeeId}`)}>{h.name}</button>
                      <Badge tone={h.kind === 'acting' ? 'warning' : 'neutral'}>{(O.kinds as L3)[h.kind] ?? h.kind}</Badge>
                    </li>))}
                    {sel.vacant > 0 && <li className="py-1.5 text-warning">{fill(O.vacantSeats, { n: fmt.num(sel.vacant) })}</li>}
                  </ul>
                  {d.can.manage && selPos && pos.data && (
                    <div data-reports-to><SelectField label={O.reportsTo} value={selPos.reportsToId ?? ''}
                      onChange={(v) => void api('PUT', `/staff/positions/${selPos.id}/reports-to`, { body: { reportsToId: v || null } }).then(() => { invalidate('positions'); toast(t.common.saved); }).catch((e) => toast(errorText(t, e), 'danger'))}
                      options={[{ value: '', label: O.noSuperior }, ...pos.data.items.filter((p) => p.id !== selPos.id).map((p) => ({ value: p.id, label: p.code }))]} /></div>
                  )}
                </div>
              )}
            </Panel>
          </div>
        </div>
      );
    }}</Loaded>
  );
}

function PositionsView() {
  const { t, fmt, lang } = useT();
  const O = t.organization;
  const toast = useToast();
  const r = useResource((signal) => Promise.all([api<Positions>('GET', '/staff/positions', { signal }), api<{ items: Job[]; can: { manage: boolean } }>('GET', '/staff/jobs', { signal })]), [], ['positions']);
  const [dialog, setDialog] = useState<'position' | 'job' | null>(null);
  return (
    <Loaded r={r}>{([d, jobs]) => {
      const job = (id: string) => jobs.items.find((j) => j.id === id);
      const code = (id: string | null) => (id ? d.items.find((p) => p.id === id)?.code ?? '—' : '—');
      const proj = (id: string | null) => (id ? d.projects.find((p) => p.id === id)?.code ?? '—' : '—');
      return (
        <div className="grid gap-4">
          <Panel title={O.positions} icon={<Briefcase className="size-4" />} kind="people" flush
            actions={d.can.manage ? <Button size="sm" variant="primary" onClick={() => setDialog('position')} disabled={!jobs.items.some((j) => j.status === 'active')} data-add-position><Plus className="size-4" />{O.addPosition}</Button> : undefined}>
            {d.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{O.noPositions}</p> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[820px] text-sm" data-positions>
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    <th>{O.code}</th><th>{O.job}</th><th>{O.project}</th><th>{O.seats}</th><th>{O.reportsTo}</th><th>{O.from}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">{d.items.map((p) => (
                    <tr key={p.id} className="[&>td]:px-3 [&>td]:py-2" data-position={p.code}>
                      <td className="num font-medium" dir="ltr">{p.code}</td><td>{jobTitle(job(p.jobId), lang)}</td><td>{proj(p.projectId)}</td>
                      <td><span className="num" data-occupied>{fmt.num(p.occupied)} / {fmt.num(p.headcount)}</span>{p.occupied < p.headcount && <Badge tone="warning" className="ms-2">{O.vacant}</Badge>}</td>
                      <td>{d.can.manage ? (
                        <select className="rounded-md border border-line bg-surface px-2 py-1 text-sm" aria-label={`${O.reportsTo} ${p.code}`} value={p.reportsToId ?? ''} data-reports-to-select={p.code}
                          onChange={(e) => void api('PUT', `/staff/positions/${p.id}/reports-to`, { body: { reportsToId: e.target.value || null } }).then(() => { invalidate('positions'); toast(t.common.saved); }).catch((err) => toast(errorText(t, err), 'danger'))}>
                          <option value="">{O.noSuperior}</option>{d.items.filter((x) => x.id !== p.id).map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
                        </select>) : code(p.reportsToId)}</td>
                      <td className="num">{fmt.date(p.validFrom)}{p.validTo ? ` – ${fmt.date(p.validTo)}` : ''}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title={O.jobs} icon={<Briefcase className="size-4" />} kind="people" flush
            actions={jobs.can.manage ? <Button size="sm" variant="secondary" onClick={() => setDialog('job')} data-add-job><Plus className="size-4" />{O.addJob}</Button> : undefined}>
            {jobs.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{O.noJobs}</p> : (
              <ul className="divide-y divide-line text-sm" data-jobs>{jobs.items.map((j) => { const v = j.versions[j.versions.length - 1]; return (
                <li key={j.id} className="flex flex-wrap items-center gap-2 px-4 py-2" data-job={j.code}><span className="num w-24 text-fg-3" dir="ltr">{j.code}</span><span className="flex-1 font-medium">{jobTitle(j, lang)}</span>
                  {v?.family && <Badge tone="neutral">{v.family}</Badge>}{v?.level && <Badge tone="neutral">{v.level}</Badge>}</li>); })}</ul>
            )}
          </Panel>
          {dialog === 'position' && <PositionDialog d={d} jobs={jobs.items.filter((j) => j.status === 'active')} onClose={() => setDialog(null)} />}
          {dialog === 'job' && <JobDialog onClose={() => setDialog(null)} />}
        </div>
      );
    }}</Loaded>
  );
}

function PositionDialog({ d, jobs, onClose }: { d: Positions; jobs: Job[]; onClose: () => void }) {
  const { t, lang } = useT();
  const O = t.organization;
  const [f, setF] = useState({ code: '', jobId: jobs[0]?.id ?? '', legalEntityId: d.legalEntities[0]?.id ?? '', projectId: '', headcount: '1', reportsToId: '', validFrom: today() });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const n = Number(f.headcount);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={O.addPosition} description={O.positionHint} submitLabel={t.common.save}
      canSubmit={f.code.trim().length > 0 && !!f.jobId && !!f.legalEntityId && Number.isInteger(n) && n >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(f.validFrom)}
      onSubmit={async () => { await api('POST', '/staff/positions', { body: { code: f.code.trim(), jobId: f.jobId, legalEntityId: f.legalEntityId, projectId: f.projectId || null, headcount: n, reportsToId: f.reportsToId || null, validFrom: f.validFrom } }); invalidate('positions'); }}>
      <TextField label={O.code} value={f.code} onChange={set('code')} dir="ltr" required />
      <SelectField label={O.job} value={f.jobId} onChange={set('jobId')} options={jobs.map((j) => ({ value: j.id, label: `${j.code} · ${jobTitle(j, lang)}` }))} />
      {d.legalEntities.length > 1 && <SelectField label={O.entity} value={f.legalEntityId} onChange={set('legalEntityId')} options={d.legalEntities.map((e) => ({ value: e.id, label: e.name }))} />}
      <SelectField label={O.project} value={f.projectId} onChange={set('projectId')} options={[{ value: '', label: O.wholeCompany }, ...d.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))]} />
      <TextField label={O.seats} value={f.headcount} onChange={set('headcount')} inputMode="numeric" dir="ltr" required />
      <SelectField label={O.reportsTo} value={f.reportsToId} onChange={set('reportsToId')} options={[{ value: '', label: O.noSuperior }, ...d.items.map((p) => ({ value: p.id, label: p.code }))]} />
      <TextField label={O.from} type="date" value={f.validFrom} onChange={set('validFrom')} required />
    </FormDialog>
  );
}

function JobDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const O = t.organization;
  const [f, setF] = useState({ code: '', fa: '', en: '', fr: '', family: '', level: '', validFrom: today() });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const any = f.fa.trim() || f.en.trim() || f.fr.trim();
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={O.addJob} description={O.jobHint} submitLabel={t.common.save} canSubmit={f.code.trim().length > 0 && !!any}
      onSubmit={async () => { const tt = { fa: f.fa.trim() || any, en: f.en.trim() || any, fr: f.fr.trim() || any }; await api('POST', '/staff/jobs', { body: { code: f.code.trim(), title: tt, family: f.family.trim() || null, level: f.level.trim() || null, validFrom: f.validFrom } }); invalidate('positions'); }}>
      <TextField label={O.jobCode} value={f.code} onChange={set('code')} dir="ltr" required />
      <TextField label={O.titleFa} value={f.fa} onChange={set('fa')} />
      <TextField label={O.titleEn} value={f.en} onChange={set('en')} optional />
      <TextField label={O.titleFr} value={f.fr} onChange={set('fr')} optional />
      <TextField label={O.family} value={f.family} onChange={set('family')} optional />
      <TextField label={O.level} value={f.level} onChange={set('level')} optional />
    </FormDialog>
  );
}

function AssignmentsView() {
  const { t, fmt } = useT();
  const O = t.organization;
  const toast = useToast();
  const [filter, setFilter] = useState<'all' | 'draft' | 'approved'>('all');
  const r = useResource((signal) => api<{ items: Assignment[]; can: { manage: boolean } }>('GET', filter === 'all' ? '/staff/assignments' : `/staff/assignments?state=${filter}`, { signal }), [filter], ['positions']);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<Assignment | null>(null);
  const act = (p: Promise<unknown>) => p.then(() => { invalidate('positions'); toast(t.common.saved); }).catch((e) => toast(errorText(t, e), 'danger'));
  const tone = (l: string) => (l === 'effective' ? 'success' : l === 'draft' ? 'info' : l === 'planned' ? 'accent' : 'neutral') as 'success' | 'info' | 'accent' | 'neutral';
  return (
    <Loaded r={r}>{(d) => (
      <Panel title={O.tabs.assignments} icon={<UserRound className="size-4" />} kind="people" flush
        actions={<div className="flex items-center gap-2">
          <Segmented ariaLabel={O.filter} value={filter} onChange={setFilter} options={[{ value: 'all', label: O.all }, { value: 'draft', label: (O.life as L3).draft }, { value: 'approved', label: O.approved }]} />
          {d.can.manage && <Button size="sm" variant="primary" onClick={() => setAdding(true)} data-add-assignment><Plus className="size-4" />{O.addAssignment}</Button>}
        </div>}>
        {d.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{O.noAssignments}</p> : (
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[820px] text-sm" data-assignments>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                <th>{O.person}</th><th>{O.code}</th><th>{O.kind}</th><th>{O.share}</th><th>{O.period}</th><th>{O.state}</th><th />
              </tr></thead>
              <tbody className="divide-y divide-line">{d.items.map((a) => (
                <tr key={a.id} className="[&>td]:px-3 [&>td]:py-2" data-assignment={`${a.employeeName}|${a.positionCode}`} data-life={a.life}>
                  <td className="font-medium"><button type="button" className="hover:underline" onClick={() => navigate(`/employees/${a.employeeId}`)}>{a.employeeName}</button></td>
                  <td className="num" dir="ltr">{a.positionCode}</td><td>{(O.kinds as L3)[a.kind] ?? a.kind}</td><td className="num">{fmt.num(a.allocationPct)}٪</td>
                  <td className="num">{fmt.date(a.validFrom)} – {a.validTo ? fmt.date(a.validTo) : O.open}</td>
                  <td><Badge tone={tone(a.life)}>{(O.life as L3)[a.life] ?? a.life}</Badge></td>
                  <td className="text-end">{d.can.manage && <span className="inline-flex gap-1">
                    {a.state === 'draft' && <Button size="sm" variant="primary" onClick={() => void act(api('POST', `/staff/assignments/${a.id}/approve`, { body: { expectedVersion: a.version } }))} data-approve-assignment>{O.approve}</Button>}
                    {a.state === 'draft' && <Button size="sm" variant="ghost" onClick={() => void act(api('POST', `/staff/assignments/${a.id}/cancel`, { body: { reason: O.cancelReason } }))}>{O.cancel}</Button>}
                    {a.state === 'approved' && a.life !== 'ended' && <Button size="sm" variant="ghost" onClick={() => setEnding(a)} data-end-assignment>{O.end}</Button>}
                  </span>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
        {adding && <AssignmentDialog onClose={() => setAdding(false)} />}
        {ending && <EndAssignmentDialog a={ending} onClose={() => setEnding(null)} />}
      </Panel>
    )}</Loaded>
  );
}

function AssignmentDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const O = t.organization;
  const emps = useResource((signal) => api<{ items: { id: string; fullName: string; status: string }[] }>('GET', '/staff/employees', { signal }), [], ['employees']);
  const pos = useResource((signal) => api<Positions>('GET', '/staff/positions', { signal }), [], ['positions']);
  const [f, setF] = useState({ employeeId: '', positionId: '', kind: 'primary', allocationPct: '100', validFrom: today(), validTo: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const people = useMemo(() => (emps.data?.items ?? []).filter((e) => e.status === 'active'), [emps.data]);
  const pct = Number(f.allocationPct);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={O.addAssignment} description={O.assignmentHint} submitLabel={O.propose}
      canSubmit={!!f.employeeId && !!f.positionId && pct > 0 && pct <= 100 && /^\d{4}-\d{2}-\d{2}$/.test(f.validFrom)}
      onSubmit={async () => { await api('POST', '/staff/assignments', { body: { employeeId: f.employeeId, positionId: f.positionId, kind: f.kind, allocationPct: pct, validFrom: f.validFrom, validTo: f.validTo || null } }); invalidate('positions'); }}>
      <SelectField label={O.person} value={f.employeeId} onChange={set('employeeId')} options={[{ value: '', label: '—' }, ...people.map((e) => ({ value: e.id, label: e.fullName }))]} />
      <SelectField label={O.code} value={f.positionId} onChange={set('positionId')} options={[{ value: '', label: '—' }, ...(pos.data?.items ?? []).map((p) => ({ value: p.id, label: `${p.code} (${p.occupied}/${p.headcount})` }))]} />
      <SelectField label={O.kind} value={f.kind} onChange={set('kind')} options={['primary', 'additional', 'acting', 'temporary'].map((k) => ({ value: k, label: (O.kinds as L3)[k] ?? k }))} />
      <TextField label={O.share} value={f.allocationPct} onChange={set('allocationPct')} inputMode="numeric" dir="ltr" />
      <TextField label={O.from} type="date" value={f.validFrom} onChange={set('validFrom')} required />
      <TextField label={O.to} type="date" value={f.validTo} onChange={set('validTo')} optional />
    </FormDialog>
  );
}

function EndAssignmentDialog({ a, onClose }: { a: Assignment; onClose: () => void }) {
  const { t } = useT();
  const O = t.organization;
  const [f, setF] = useState({ validTo: today(), reason: '' });
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${O.end} · ${a.employeeName} · ${a.positionCode}`} description={O.endHint} submitLabel={O.end} canSubmit={/^\d{4}-\d{2}-\d{2}$/.test(f.validTo) && f.reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/staff/assignments/${a.id}/end`, { body: { validTo: f.validTo, reason: f.reason.trim() } }); invalidate('positions'); }}>
      <TextField label={O.lastDay} type="date" value={f.validTo} onChange={(v) => setF({ ...f, validTo: v })} required />
      <TextField label={O.reason} value={f.reason} onChange={(v) => setF({ ...f, reason: v })} required />
    </FormDialog>
  );
}
