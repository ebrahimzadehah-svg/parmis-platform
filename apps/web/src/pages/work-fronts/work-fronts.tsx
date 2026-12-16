/* Work fronts WF-1a (docs/research/rnd/WORK-FRONTS.md; WORK-FRONTS-WF1-UI.md §3-5): the board of the technical office
   (crews × weeks, a capacity bar per crew-week, the work bank of packages without a week), and a package's card (scope,
   readiness with evidence, release, at risk, split, suspension, close). Moves go through the "Move to…" menu, which works
   with a mouse, a keyboard and touch (UW-09). The server decides every rule (@pax/domain work-fronts.ts). */
import { useState } from 'react';
import { AlertTriangle, Cable, CalendarRange, Plus, Printer, ShieldAlert, Split, Users, Wand2, Flame, Grid3x3, Box } from 'lucide-react';
import { Badge, Button, CaseHero, cn, EmptyState, KpiTile, Panel, ProgressBar, type Tone } from '@pax/ui';
import { expandTagRange, RNC_REASONS, type RncReason } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { QrCode } from '@/lib/qr';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { useSite } from '../site/site';
import { CutPlanPanel } from './cables';

interface Crew { id: string; code: string; name: string; discipline: string | null; members: number; weekHours: number; availability: number; capacity: number; version: number }
interface Pkg { id: string; projectId?: string; code: string; title: string; discipline: string | null; crewId: string | null; weekStart: string | null; status: string; suspended: boolean; suspendedReason: string | null; atRisk: boolean; estMh: number | null; rev: number; version: number; cells?: number; ready?: boolean; openConstraints?: number; lateConstraints?: number }
interface Board { crews: Crew[]; packages: Pkg[]; backlog?: { discipline: string | null; weeks: number | null; band: 'ok' | 'amber' | 'red' | null }[]; kpi: { ppc: { last: number | null; lastWeek: string | null; average: number | null; reasons: { reason: RncReason; count: number }[] }; atRisk: number; suspended: number; lateConstraints: number; riskPending: number }; today: string; can: { plan: boolean; risk: boolean } }
interface Constraint { id: string; kind: string; title: string; source: string; documents?: string[] | null; mandatory: boolean; alwaysBlocking: boolean; state: string; evidence: { reference?: string | null; detail?: { key: string; ok: boolean; reason: string | null }[] } | null; validUntil: string | null; due: string; late: boolean; version: number }
interface Productivity { earned: number; actual: number; factor: number | null; band: 'low' | 'ok' | 'check' | null; days: { date: string; earned: number; actual: number; flag: boolean }[] }
interface PrintFacts { project: { code: string; name: string; legalEntityId: string }; crew: { code: string; name: string; members: number } | null; works: { id: string; number: string; title: string; unit: string }[]; releasedAt: string | null }
interface Card { package: Pkg & { riskReason: string | null; riskRequestedBy: string | null }; cells: { id: string; workItemId: string; componentId: string | null; placeKey: string; estMh: number | null }[]; constraints: Constraint[]; ready: boolean; today: string; can: { plan: boolean; risk: boolean }; sources?: { eng: boolean; sched: boolean; qc?: boolean }; print?: PrintFacts; productivity?: Productivity | null }

const STATUS_TONE: Record<string, Tone> = { draft: 'neutral', preparing: 'warning', 'risk-pending': 'warning', released: 'success', 'in-progress': 'accent', closed: 'neutral', cancelled: 'neutral' };
const STATE_TONE: Record<string, Tone> = { green: 'success', pending: 'warning', red: 'danger', 'manual-unconfirmed': 'neutral', 'not-applicable': 'neutral' };
const KINDS = ['drawings', 'materials-list', 'materials', 'tools', 'scaffold', 'permit', 'predecessor', 'method', 'crew', 'other'] as const;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/* a week starts on Saturday in Iran, on Monday in France (UW-14) */
const weekOf = (d: string, lang: string) => { const wd = new Date(`${d}T00:00:00Z`).getUTCDay(); const startDay = lang === 'fa' ? 6 : 1; return addDays(d, -((wd - startDay + 7) % 7)); };
const loadOf = (crew: Crew, ps: Pkg[]) => (crew.capacity > 0 ? Math.round((ps.reduce((t, p) => t + (p.estMh ?? 0), 0) / crew.capacity) * 1000) / 10 : null);

export function WorkFrontsBoard({ projectId }: { projectId: string }) {
  const { t, lang, fmt } = useT();
  const W = t.wf;
  const [from0] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const from = weekOf(from0, lang);
  const r = useResource((signal) => api<Board>('GET', `/site/projects/${projectId}/work-fronts?from=${from}&weeks=4`, { signal }), [projectId, from], ['workfronts']);
  const [dlg, setDlg] = useState<null | 'package' | 'crew' | 'propose' | { move: Pkg }>(null);
  return (
    <Loaded r={r}>{(b) => {
      const weeks = [0, 1, 2, 3].map((i) => addDays(from, i * 7));
      const rows: (Crew | null)[] = [...b.crews, null];
      /* a package sits in the week its start falls in (UW-14: the week starts on Saturday in Iran, Monday in France) */
      const inWeek = (d: string | null, w: string) => !!d && d >= w && d < addDays(w, 7);
      const at = (crewId: string | null, week: string | null) => b.packages.filter((p) => p.crewId === crewId && (week ? inWeek(p.weekStart, week) : !weeks.some((w) => inWeek(p.weekStart, w))));
      return (
        <div className="mt-4" data-workfronts>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <div data-ppc={b.kpi.ppc.last === null ? '' : String(b.kpi.ppc.last)}><KpiTile label={W.kpi.ppc} value={b.kpi.ppc.last === null ? '—' : fmt.pct(b.kpi.ppc.last)} tone={b.kpi.ppc.last === null ? undefined : b.kpi.ppc.last >= 0.8 ? 'success' : b.kpi.ppc.last >= 0.6 ? 'warning' : 'danger'}
              sub={b.kpi.ppc.lastWeek ? fill(W.kpi.ppcSub, { d: fmt.date(b.kpi.ppc.lastWeek), r: b.kpi.ppc.reasons.map((x) => `${t.la.rnc[x.reason]} ${fmt.num(x.count)}`).join('، ') || '—' }) : W.kpi.ppcNone} /></div>
            <KpiTile label={W.kpi.riskPending} value={String(b.kpi.riskPending)} />
            <KpiTile label={W.kpi.suspended} value={String(b.kpi.suspended)} />
            <KpiTile label={W.kpi.late} value={String(b.kpi.lateConstraints)} />
            <KpiTile label={W.kpi.atRisk} value={String(b.kpi.atRisk)} />
          </div>
          {(b.backlog?.length ?? 0) > 0 && <div className="mt-2 flex flex-wrap gap-2 text-xs" data-backlog>
            {b.backlog!.map((x) => <span key={x.discipline ?? '-'} className={cn('rounded-md border px-2 py-1', x.band === 'red' ? 'border-danger text-danger' : x.band === 'amber' ? 'border-warning text-warning' : 'border-line text-fg-2')} data-backlog-band={x.band ?? ''}>
              {fill(W.backlogOf, { d: x.discipline ?? W.allDisciplines, w: x.weeks === null ? '—' : fmt.qty(x.weeks) })}</span>)}
            <span className="text-fg-3">{W.backlogHint}</span>
          </div>}
          {b.can.plan && <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={() => setDlg('propose')} data-propose><Wand2 className="size-3.5" />{W.propose}</Button><Button size="sm" variant="secondary" onClick={() => setDlg('package')} data-new-package><Plus className="size-3.5" />{W.newPackage}</Button><Button size="sm" variant="ghost" onClick={() => navigate(`/cables/${projectId}`)} data-cables-link><Cable className="size-3.5" />{W.cables}</Button><Button size="sm" variant="ghost" onClick={() => navigate(`/piping/${projectId}`)} data-piping-link><Flame className="size-3.5" />{W.piping.title}</Button><Button size="sm" variant="ghost" onClick={() => navigate(`/steel/${projectId}`)} data-steel-link><Grid3x3 className="size-3.5" />{W.steel.title}</Button><ModelButton projectId={projectId} /><Button size="sm" variant="secondary" onClick={() => setDlg('crew')} data-new-crew><Users className="size-3.5" />{W.newCrew}</Button></div>}
          <div className="mt-3 overflow-x-auto scroll-thin">
            <table className="w-full min-w-[56rem] border-separate border-spacing-1 text-sm" data-board>
              <thead><tr className="text-2xs text-fg-2"><th className="w-40 text-start font-medium">{W.crew}</th><th className="text-start font-medium">{W.bank}</th>{weeks.map((w) => <th key={w} className="text-start font-medium" data-week={w}>{fill(W.weekOf, { d: fmt.date(w) })}</th>)}</tr></thead>
              <tbody>{rows.map((crew) => (
                <tr key={crew?.id ?? 'none'} className="align-top" data-crew-row={crew?.code ?? 'none'}>
                  <td className="rounded-md bg-surface-2 px-2 py-2"><span className="font-medium">{crew ? `${crew.code} · ${crew.name}` : W.noCrew}</span>{crew && <span className="block text-2xs text-fg-2">{fill(W.capacity, { n: fmt.qty(crew.capacity) })}</span>}</td>
                  <td className="rounded-md bg-surface-2/60 p-1"><Cards ps={at(crew?.id ?? null, null)} onMove={(p) => setDlg({ move: p })} can={b.can.plan} /></td>
                  {weeks.map((w) => { const ps = at(crew?.id ?? null, w); const load = crew ? loadOf(crew, ps) : null; return (
                    <td key={w} className="rounded-md bg-surface-2/60 p-1" data-cell={`${crew?.code ?? 'none'}:${w}`}>
                      {crew && load !== null && ps.length > 0 && <div className="mb-1" data-load={load}><ProgressBar value={Math.min(100, load)} role={load > 120 ? 'negative' : load > 100 ? 'warning' : 'actual'} label={`${load}%`} /></div>}
                      <Cards ps={ps} onMove={(p) => setDlg({ move: p })} can={b.can.plan} />
                    </td>); })}
                </tr>))}</tbody>
            </table>
          </div>
          {b.packages.length === 0 && <EmptyState icon={<CalendarRange className="size-5" />} title={W.empty} />}
          {dlg === 'package' && <NewPackageDialog projectId={projectId} crews={b.crews} weeks={weeks} onClose={() => setDlg(null)} />}
          {dlg === 'crew' && <CrewDialog projectId={projectId} onClose={() => setDlg(null)} />}
          {dlg === 'propose' && <ProposeDialog projectId={projectId} crews={b.crews} weeks={weeks} onClose={() => setDlg(null)} />}
          {dlg && typeof dlg === 'object' && <MoveDialog p={dlg.move} crews={b.crews} weeks={weeks} onClose={() => setDlg(null)} />}
        </div>
      );
    }}</Loaded>
  );
}

function Cards({ ps, onMove, can }: { ps: Pkg[]; onMove: (p: Pkg) => void; can: boolean }) {
  const { t, fmt } = useT();
  const W = t.wf;
  if (!ps.length) return <span className="block h-6" />;
  return (
    <ul className="flex flex-col gap-1">{ps.map((p) => (
      <li key={p.id} className="rounded-md border border-line bg-surface px-2 py-1.5" data-package={p.code} data-package-status={p.status}>
        <a href={`#/wp/${p.id}`} className="block text-xs font-medium hover:underline"><bdi dir="ltr">{p.code}</bdi> · {p.title}</a>
        <span className="mt-1 flex flex-wrap items-center gap-1">
          <Badge tone={STATUS_TONE[p.status] ?? 'neutral'}>{(W.statuses as Record<string, string>)[p.status] ?? p.status}</Badge>
          {p.suspended && <Badge tone="danger">{W.suspended}</Badge>}
          {p.atRisk && <Badge tone="warning">{W.atRisk}</Badge>}
          {(p.openConstraints ?? 0) > 0 && <span className="text-2xs text-fg-2" data-open={p.openConstraints}>{fill(W.openN, { n: fmt.num(p.openConstraints ?? 0) })}</span>}
          {can && <button type="button" className="ms-auto text-2xs text-accent hover:underline" onClick={() => onMove(p)} data-move>{W.moveTo}</button>}
        </span>
      </li>))}</ul>
  );
}

/* WF-2 §3: the proposal for one work and part: the norm (set here when missing, sample if it is not the company's own),
   the crew whose week sizes the packages, and the first week; the packages come back as drafts to accept on the board */
interface MeasureItem { id: string; trackedBy: string; components: { id: string; code: string; name: string; holdPoint: boolean; active: boolean }[] }
function ProposeDialog({ projectId, crews, weeks, onClose }: { projectId: string; crews: Crew[]; weeks: string[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const site = useSite(projectId);
  const meas = useResource((signal) => api<{ items: MeasureItem[] }>('GET', `/site/projects/${projectId}/measurement`, { signal }), [projectId]);
  const norms = useResource((signal) => api<{ items: { workItemId: string; componentId: string | null; mhPerCell: number; factor: number; sample: boolean; learned?: { norm: number | null; used: number; packages: number; dropped: string[] } | null }[] }>('GET', `/site/projects/${projectId}/norms`, { signal }), [projectId], ['workfronts']);
  const keyed = (meas.data?.items ?? []).filter((m) => m.trackedBy !== 'quantity');
  const names = new Map((site.data?.items ?? []).map((i) => [i.id, `${i.number} · ${i.title}`]));
  const [work, setWork] = useState(''); const [part, setPart] = useState(''); const [crew, setCrew] = useState(crews[0]?.id ?? ''); const [week, setWeek] = useState(weeks[0] ?? '');
  const [mh, setMh] = useState(''); const [factor, setFactor] = useState('1'); const [sample, setSample] = useState(true);
  const item = keyed.find((m) => m.id === work);
  const parts = (item?.components ?? []).filter((c) => c.active);
  const norm = (norms.data?.items ?? []).find((x) => x.workItemId === work && (x.componentId ?? '') === (parts.length ? part : ''));
  const ok = !!work && !!crew && (!parts.length || !!part) && (!!norm || Number(mh) > 0);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={W.propose} description={W.proposeHelp} submitLabel={W.proposeGo} canSubmit={ok}
      onSubmit={async () => {
        if (!norm) await api('PUT', `/site/projects/${projectId}/norms`, { body: { workItemId: work, componentId: part || null, mhPerCell: Number(mh), factor: Number(factor) || 1, sample } });
        const r = await api<{ packages: { code: string; blockedBy: string | null }[]; left: number }>('POST', `/site/projects/${projectId}/work-fronts/propose`, { body: { workItemId: work, componentId: part || null, crewId: crew, weekStart: week || null } });
        toast(fill(W.proposed, { n: fmt.num(r.packages.length), b: fmt.num(r.packages.filter((x) => x.blockedBy).length) }));
        invalidate('workfronts');
      }}>
      <SelectField label={W.work} value={work} onChange={(v) => { setWork(v); setPart(''); }} options={[{ value: '', label: '…' }, ...keyed.map((m) => ({ value: m.id, label: names.get(m.id) ?? m.id }))]} />
      {parts.length > 0 && <SelectField label={W.part} value={part} onChange={setPart} options={[{ value: '', label: '…' }, ...parts.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}${c.holdPoint ? ` (${W.holdPoint})` : ''}` }))]} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <SelectField label={W.crew} value={crew} onChange={setCrew} options={crews.map((c) => ({ value: c.id, label: `${c.code} · ${c.name} (${fmt.qty(c.capacity)})` }))} />
        <SelectField label={W.firstWeek} value={week} onChange={setWeek} options={[{ value: '', label: W.bank }, ...weeks.map((w) => ({ value: w, label: fill(W.weekOf, { d: fmt.date(w) }) }))]} />
      </div>
      {work && (!parts.length || part) && (norm
        ? <p className="text-xs text-fg-2" data-norm>{fill(W.normIs, { n: fmt.num(norm.mhPerCell), f: fmt.num(norm.factor) })}{norm.sample && <Badge tone="warning" className="ms-1">{W.sample}</Badge>}</p>
        : <div className="flex flex-col gap-2 rounded-lg border border-warning/50 p-2" data-norm-missing>
            <p className="text-xs">{W.noNorm}</p>
            <div className="grid gap-2 sm:grid-cols-2"><TextField label={W.mhPerCell} value={mh} onChange={setMh} inputMode="numeric" dir="ltr" /><TextField label={W.factor} value={factor} onChange={setFactor} inputMode="numeric" dir="ltr" /></div>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={sample} onChange={(e) => setSample(e.target.checked)} data-norm-sample /><span>{W.sampleHint}</span></label>
          </div>)}
      {work && norm?.learned && <p className="text-xs" data-learned={norm.learned.norm ?? ''}>{norm.learned.norm !== null ? <>{fill(W.learnedIs, { n: fmt.num(norm.learned.norm), p: fmt.num(norm.learned.used), d: fmt.num(norm.learned.dropped.length) })} <Button size="sm" variant="ghost" onClick={async () => { await api('PUT', `/site/projects/${projectId}/norms`, { body: { workItemId: work, componentId: part || null, mhPerCell: norm.learned!.norm!, factor: 1, sample: false, note: 'learned from closed packages' } }); invalidate('workfronts'); }} data-adopt-learned>{W.adoptLearned}</Button></> : fill(W.learnedFew, { p: fmt.num(norm.learned.packages) })}</p>}
    </FormDialog>
  );
}
function NewPackageDialog({ projectId, crews, weeks, onClose }: { projectId: string; crews: Crew[]; weeks: string[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const [title, setTitle] = useState(''); const [crew, setCrew] = useState(''); const [week, setWeek] = useState(''); const [mh, setMh] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={W.newPackage} submitLabel={t.common.create} canSubmit={title.trim().length >= 3}
      onSubmit={async () => { const r = await api<{ id: string }>('POST', `/site/projects/${projectId}/work-packages`, { body: { title: title.trim(), crewId: crew || null, weekStart: week || null, estMh: mh ? Number(mh) : null } }); invalidate('workfronts'); navigate(`/wp/${r.id}`); }}>
      <TextField label={W.title} value={title} onChange={setTitle} maxLength={200} />
      <div className="grid gap-2 sm:grid-cols-2">
        <SelectField label={W.crew} value={crew} onChange={setCrew} options={[{ value: '', label: W.noCrew }, ...crews.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))]} />
        <SelectField label={W.week} value={week} onChange={setWeek} options={[{ value: '', label: W.bank }, ...weeks.map((w) => ({ value: w, label: fill(W.weekOf, { d: fmt.date(w) }) }))]} />
      </div>
      <TextField label={W.estMh} value={mh} onChange={setMh} inputMode="numeric" dir="ltr" optional />
    </FormDialog>
  );
}
function CrewDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t } = useT();
  const W = t.wf;
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [members, setMembers] = useState('6'); const [hours, setHours] = useState('44');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={W.newCrew} submitLabel={t.common.save} canSubmit={!!code.trim() && name.trim().length >= 2 && Number(members) >= 1}
      onSubmit={async () => { await api('POST', `/site/projects/${projectId}/crews`, { body: { code: code.trim(), name: name.trim(), members: Number(members), weekHours: Number(hours) } }); invalidate('workfronts'); }}>
      <div className="grid gap-2 sm:grid-cols-2"><TextField label={W.crewCode} value={code} onChange={setCode} maxLength={20} dir="ltr" /><TextField label={W.crewName} value={name} onChange={setName} maxLength={120} /></div>
      <div className="grid gap-2 sm:grid-cols-2"><TextField label={W.members} value={members} onChange={setMembers} inputMode="numeric" dir="ltr" /><TextField label={W.weekHours} value={hours} onChange={setHours} inputMode="numeric" dir="ltr" hint={W.capacityHint} /></div>
    </FormDialog>
  );
}
/* UW-09: the move without dragging; a crew-week above 120% asks for its reason (UW-17) */
function MoveDialog({ p, crews, weeks, onClose }: { p: Pkg; crews: Crew[]; weeks: string[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const [crew, setCrew] = useState(p.crewId ?? ''); const [week, setWeek] = useState(p.weekStart ?? ''); const [reason, setReason] = useState(''); const [needReason, setNeedReason] = useState(false);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(W.moveTitle, { c: p.code })} submitLabel={W.move} canSubmit={!needReason || reason.trim().length >= 10}
      onSubmit={async () => {
        try { await api('POST', `/site/work-packages/${p.id}/move`, { body: { crewId: crew || null, weekStart: week || null, overCapacityReason: needReason ? reason.trim() : null, expectedVersion: p.version } }); invalidate('workfronts'); }
        catch (e) { if ((e as { code?: string }).code === 'over-capacity') setNeedReason(true); throw e; }
      }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <SelectField label={W.crew} value={crew} onChange={setCrew} options={[{ value: '', label: W.noCrew }, ...crews.map((c) => ({ value: c.id, label: `${c.code} · ${c.name}` }))]} />
        <SelectField label={W.week} value={week} onChange={setWeek} options={[{ value: '', label: W.bank }, ...weeks.map((w) => ({ value: w, label: fill(W.weekOf, { d: fmt.date(w) }) }))]} />
      </div>
      {needReason && <TextField label={W.overReason} value={reason} onChange={setReason} maxLength={500} hint={W.overReasonHint} />}
      <p className="text-2xs text-fg-2" aria-live="polite">{W.moveHint}</p>
    </FormDialog>
  );
}

/* §9.7: closing carries the cells not done to next week; with cells left, the reason goes into the week's PPC */
function CloseDialog({ p, onClose }: { p: Pkg; onClose: () => void }) {
  const { t } = useT();
  const W = t.wf;
  const [reason, setReason] = useState<RncReason | ''>(''); const [need, setNeed] = useState(false);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(W.closeTitle, { c: p.code })} submitLabel={W.closeCarry} canSubmit={!need || !!reason}
      onSubmit={async () => {
        try { await api('POST', `/site/work-packages/${p.id}/close`, { body: { carry: true, missReason: reason || null, expectedVersion: p.version } }); invalidate('workfronts'); }
        catch (e) { if ((e as { code?: string }).code === 'reason-needed') setNeed(true); throw e; }
      }}>
      <p className="text-sm text-fg-2">{W.closeHint}</p>
      {need && <div data-miss-reason><SelectField label={W.missReason} value={reason} onChange={(v) => setReason(v as RncReason | '')} options={[{ value: '', label: '…' }, ...RNC_REASONS.map((k) => ({ value: k, label: t.la.rnc[k] }))]} /><p className="mt-1 text-2xs text-fg-2">{W.missHint}</p></div>}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the package's card */
export function WorkPackagePage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const r = useResource((signal) => api<Card>('GET', `/site/work-packages/${id}`, { signal }), [id], ['workfronts']);
  const [dlg, setDlg] = useState<null | 'scope' | 'constraint' | 'risk' | 'refuse' | 'close' | { confirm: Constraint }>(null);
  const act = async (path: string, body: Record<string, unknown>) => { await api('POST', `/site/work-packages/${id}/${path}`, { body }); invalidate('workfronts'); };
  return (
    <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, { label: W.tab }, { label: r.data ? r.data.package.code : '…' }]}>
      <section className="mx-auto w-full max-w-5xl px-4 pb-10">
        <Loaded r={r}>{(c) => {
          const p = c.package;
          const v = p.version;
          return (
            <>
              <CaseHero reference={<bdi dir="ltr">{p.code}</bdi>} kicker={fill(W.revN, { n: fmt.num(p.rev) })} title={p.title}
                chips={<span className="flex flex-wrap gap-1" data-status={p.status}><Badge tone={STATUS_TONE[p.status] ?? 'neutral'}>{(W.statuses as Record<string, string>)[p.status] ?? p.status}</Badge>{p.suspended && <Badge tone="danger">{W.suspended}</Badge>}{p.atRisk && <Badge tone="warning">{W.atRisk}</Badge>}</span>}
                actions={<div className="flex flex-wrap gap-2 print:hidden">{c.can.plan && <>
                  {p.status === 'draft' && <><Button size="sm" onClick={() => act('draft', { accept: true, expectedVersion: v })} data-accept-draft>{W.acceptDraft}</Button><Button size="sm" variant="ghost" onClick={() => act('draft', { accept: false, expectedVersion: v })} data-discard-draft>{W.discardDraft}</Button></>}
                  {p.status === 'preparing' && <Button size="sm" disabled={!c.ready} onClick={() => act('release', { expectedVersion: v })} data-release>{c.ready ? W.release : fill(W.releaseN, { n: String(c.constraints.filter((x) => x.mandatory && x.state !== 'green' && x.state !== 'not-applicable').length) })}</Button>}
                  {p.status === 'preparing' && !c.ready && <Button size="sm" variant="secondary" onClick={() => setDlg('risk')} data-risk><ShieldAlert className="size-3.5" />{W.atRiskRelease}</Button>}
                  {p.status === 'preparing' && !c.ready && <Button size="sm" variant="ghost" onClick={() => act('split', { expectedVersion: v })} data-split><Split className="size-3.5" />{W.split}</Button>}
                  {p.status === 'risk-pending' && c.can.risk && <Button size="sm" onClick={() => act('risk/decide', { approve: true, expectedVersion: v })} data-approve-risk>{W.approveRisk}</Button>}
                  {p.status === 'risk-pending' && c.can.risk && <Button size="sm" variant="ghost" onClick={() => setDlg('refuse')} data-refuse-risk>{W.refuseRisk}</Button>}
                  {p.suspended && <Button size="sm" onClick={() => act('resume', { expectedVersion: v })} data-resume>{W.resume}</Button>}
                  {['released', 'in-progress'].includes(p.status) && <Button size="sm" variant="secondary" onClick={() => setDlg('close')} data-close-carry>{W.closeCarry}</Button>}
                </>}<Button size="sm" variant="ghost" onClick={() => window.print()} data-print-package><Printer className="size-3.5" />{W.printPackage}</Button></div>} />
              {c.productivity && c.productivity.days.length > 0 && <ProductivityStrip x={c.productivity} />}
              <CutPlanPanel packageId={p.id} />
              {p.suspended && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-danger bg-danger/10 px-4 py-3 text-sm" data-suspended-banner><AlertTriangle className="mt-0.5 size-4 text-danger" /><span>{fill(W.suspendedBanner, { r: p.suspendedReason ?? '' })}</span></p>}
              {p.status === 'risk-pending' && <p className="mt-3 rounded-xl bg-warning/10 px-4 py-3 text-sm" data-risk-pending>{fill(W.riskPending, { r: p.riskReason ?? '' })}</p>}
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <Panel flush title={fill(W.scopeN, { n: fmt.num(c.cells.length) })} actions={c.can.plan && p.status === 'preparing' ? <Button size="sm" variant="ghost" onClick={() => setDlg('scope')} data-set-scope>{W.setScope}</Button> : undefined}>
                  {c.cells.length === 0 ? <EmptyState icon={<CalendarRange className="size-5" />} title={W.noScope} /> : (
                    <p className="px-4 py-3 text-sm" data-scope><span className="num">{c.cells.length}</span> · <ScopeTags projectId={p.projectId ?? ""} keys={c.cells.slice(0, 12).map((x) => x.placeKey)} />{c.cells.length > 12 ? '…' : ''}{p.estMh ? <span className="block text-2xs text-fg-2">{fill(W.mhN, { n: fmt.qty(p.estMh) })}</span> : null}</p>
                  )}
                </Panel>
                <Panel flush title={W.readiness} actions={c.can.plan && ['preparing', 'released', 'in-progress'].includes(p.status) ? <Button size="sm" variant="ghost" onClick={() => setDlg('constraint')} data-add-constraint><Plus className="size-3.5" />{W.addConstraint}</Button> : undefined}>
                  {c.constraints.length === 0 ? <EmptyState icon={<ShieldAlert className="size-5" />} title={W.noConstraints} /> : (
                    <ul className="divide-y divide-line text-sm" data-constraints>{c.constraints.map((k) => (
                      <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2" data-constraint={k.kind} data-constraint-state={k.state}>
                        <span>{k.title}{k.alwaysBlocking && <span className="ms-1 text-2xs text-danger">{W.alwaysBlocking}</span>}
                          <span className="block text-2xs text-fg-2">{(W.kinds as Record<string, string>)[k.kind] ?? k.kind} · {fill(W.dueBy, { d: fmt.date(k.due) })}{k.late && <span className="ms-1 text-danger">{W.late}</span>}{k.evidence?.reference ? ` · ${k.evidence.reference}` : ''}{k.source !== 'manual' && <span className="ms-1 text-accent" data-source={k.source}>{sourceLabel(W, k.source)}</span>}{k.validUntil ? ` · ${fill(W.validUntilD, { d: fmt.date(k.validUntil) })}` : ''}</span></span>
                        {k.source !== 'manual' && (k.evidence?.detail?.length ?? 0) > 0 && <ul className="basis-full text-2xs" data-detail>{k.evidence!.detail!.map((d) => <li key={d.key} className={d.ok ? 'text-fg-2' : 'text-danger'}><bdi dir="ltr">{d.key}</bdi> · {d.ok ? W.ok : reasonText(W, d.reason)}</li>)}</ul>}
                        <span className="flex items-center gap-1"><Badge tone={STATE_TONE[k.state] ?? 'neutral'}>{(W.states as Record<string, string>)[k.state] ?? k.state}</Badge>{c.can.plan && k.source === 'manual' && <Button size="sm" variant="ghost" onClick={() => setDlg({ confirm: k })} data-confirm-constraint>{W.confirm}</Button>}</span>
                      </li>))}</ul>
                  )}
                </Panel>
              </div>
              {dlg === 'scope' && <ScopeDialog card={c} onClose={() => setDlg(null)} />}
              {dlg === 'constraint' && <ConstraintDialog packageId={p.id} projectId={p.projectId ?? ''} sources={c.sources ?? { eng: false, sched: false, qc: false }} onClose={() => setDlg(null)} />}
              {dlg === 'risk' && <ReasonDialog title={W.atRiskRelease} label={W.riskReason} min={20} hint={W.riskHint} onClose={() => setDlg(null)} onSubmit={(reason) => act('risk', { reason, expectedVersion: v })} />}
              {dlg === 'refuse' && <ReasonDialog title={W.refuseRisk} label={W.refuseReason} min={10} onClose={() => setDlg(null)} onSubmit={(reason) => act('risk/decide', { approve: false, reason, expectedVersion: v })} />}
              {dlg === 'close' && <CloseDialog p={p} onClose={() => setDlg(null)} />}
              {c.print && <PackageSheet c={c} f={c.print} />}
              {dlg && typeof dlg === 'object' && <ConfirmDialog k={dlg.confirm} onClose={() => setDlg(null)} />}
            </>
          );
        }}</Loaded>
      </section>
    </Shell>
  );
}

/* WF-2 §7 / §9.6: earned hours (cells × norm) against the crew's hours present, from the approved daily reports; below
   0.85 amber, above 1.3 "check the data"; a day out of reason (E11) is named */
function ProductivityStrip({ x }: { x: Productivity }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const flagged = x.days.filter((d) => d.flag);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-surface px-4 py-2 text-sm" data-productivity={x.band ?? ''}>
      <span className="font-medium">{W.productivity}</span>
      <span>{fill(W.earnedActual, { e: fmt.qty(x.earned), a: fmt.qty(x.actual) })}</span>
      {x.factor !== null && <span data-factor={x.factor}><Badge tone={x.band === 'low' ? 'warning' : x.band === 'check' ? 'danger' : 'success'}>{fmt.qty(x.factor)} · {(W.bands as Record<string, string>)[x.band ?? 'ok']}</Badge></span>}
      {flagged.length > 0 && <span className="text-xs text-danger" data-unreasonable>{fill(W.unreasonable, { d: flagged.map((d) => fmt.date(d.date)).join('، ') })}</span>}
    </div>
  );
}

/* E15 (§10): the work sheet of the package on A4 for the foreman: scope by work with a tick column, the readiness with
   each item's source and evidence, the QR of the card, and the signatures. A package not released prints as such
   ("not released: not for work"), so a sheet on site always says whether the work may start. */
function PackageSheet({ c, f }: { c: Card; f: PrintFacts }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const p = c.package;
  const released = ['released', 'in-progress'].includes(p.status);
  const url = `${window.location.origin}${window.location.pathname}#/wp/${p.id}`;
  return (
    <PrintDocument title={W.sheetTitle} subtitle={`${f.project.code} — ${f.project.name}`} entityId={f.project.legalEntityId} reference={`${p.code} · ${fill(W.revN, { n: fmt.num(p.rev) })}`}
      meta={[{ label: W.sheetPackage, value: p.code, ltr: true }, { label: W.sheetRev, value: fmt.num(p.rev) }, { label: W.week, value: p.weekStart ? fmt.date(p.weekStart) : null },
        { label: W.crew, value: f.crew ? `${f.crew.code} · ${f.crew.name} (${fmt.num(f.crew.members)})` : null }, { label: W.sheetMh, value: p.estMh ? fmt.qty(p.estMh) : null },
        { label: W.sheetReleased, value: f.releasedAt && released ? fmt.dateTime(f.releasedAt) : null }]}>
      <div className="pax-keep mb-3 flex items-start justify-between gap-4" data-sheet-state={released ? 'released' : 'not-released'}>
        <div>
          <div className="text-[14px] font-bold">{p.title}</div>
          <div className={released ? 'mt-1 text-[11px]' : 'mt-1 inline-block border-2 border-black px-2 py-0.5 text-[12px] font-bold'}>{released ? (p.atRisk ? W.sheetAtRisk : W.sheetReleasedNote) : W.sheetNotReleased}</div>
          {p.suspended && <div className="mt-1 inline-block border-2 border-black px-2 py-0.5 text-[12px] font-bold">{fill(W.suspendedBanner, { r: p.suspendedReason ?? '' })}</div>}
        </div>
        <figure className="flex flex-col items-center text-[9px]"><QrCode value={url} size={84} label={W.sheetQr} /><figcaption>{W.sheetQr}</figcaption></figure>
      </div>
      <PrintSection title={fill(W.scopeN, { n: fmt.num(c.cells.length) })}>
        <table className="w-full border-collapse text-[10.5px]" data-sheet-scope>
          <thead><tr className="[&>th]:border [&>th]:border-black/40 [&>th]:px-1.5 [&>th]:py-1 [&>th]:text-start"><th>#</th><th>{W.work}</th><th>{W.sheetPlace}</th><th>{W.sheetMh}</th><th className="w-[22mm]">{W.sheetDone}</th></tr></thead>
          <tbody>{c.cells.map((x, i) => { const w = f.works.find((y) => y.id === x.workItemId); return (
            <tr key={x.id} className="[&>td]:border [&>td]:border-black/40 [&>td]:px-1.5 [&>td]:py-0.5"><td>{fmt.num(i + 1)}</td><td>{w ? <><bdi dir="ltr">{w.number}</bdi> · {w.title}</> : ''}</td><td dir="ltr">{x.placeKey}</td><td>{x.estMh ? fmt.qty(x.estMh) : ''}</td><td /></tr>); })}</tbody>
        </table>
      </PrintSection>
      <PrintSection title={W.sheetReadiness}>
        <table className="w-full border-collapse text-[10.5px]" data-sheet-readiness>
          <tbody>{c.constraints.map((k) => (
            <tr key={k.id} className="[&>td]:border [&>td]:border-black/40 [&>td]:px-1.5 [&>td]:py-0.5"><td>{(W.kinds as Record<string, string>)[k.kind] ?? k.kind}</td><td>{k.title}{k.documents?.length ? <> (<bdi dir="ltr">{k.documents.join(', ')}</bdi>)</> : null}</td>
              <td>{k.source === 'manual' ? '' : sourceLabel(W, k.source)}</td><td>{(W.states as Record<string, string>)[k.state] ?? k.state}</td><td dir="ltr">{(k.evidence?.reference as string | null | undefined) ?? ''}</td></tr>))}</tbody>
        </table>
      </PrintSection>
      <PrintSignatures boxes={[{ key: 'planner', title: W.sheetIssuedBy, name: '', date: '' }, { key: 'foreman', title: W.sheetForeman, name: '', date: '' }, { key: 'closed', title: W.sheetClosedBy, name: '', date: '' }]} />
    </PrintDocument>
  );
}

/* the scope from a work of the project and a range of tags or places (C1-C20), with the man-hours of each cell */
function ScopeDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const { t } = useT();
  const W = t.wf;
  const site = useSite(card.package.projectId ?? '');
  const items = site.data?.items ?? [];
  const [item, setItem] = useState(card.cells[0]?.workItemId ?? ''); const [range, setRange] = useState(''); const [mh, setMh] = useState('');
  const keys = range.trim() ? range.split(/[,،\s]+/).filter(Boolean).flatMap((x) => (x.includes('-') ? expandTagRange(x) : [x])) : [];
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={W.setScope} submitLabel={t.common.save} canSubmit={!!(item || card.cells[0]?.workItemId) && keys.length > 0}
      onSubmit={async () => { const w = item || card.cells[0]!.workItemId; await api('PUT', `/site/work-packages/${card.package.id}/scope`, { body: { cells: keys.map((k) => ({ workItemId: w, componentId: null, placeKey: k, estMh: mh ? Number(mh) : null })), expectedVersion: card.package.version } }); invalidate('workfronts'); }}>
      {items.length > 0 && <SelectField label={W.work} value={item} onChange={setItem} options={items.map((i) => ({ value: i.id, label: `${i.number} · ${i.title}` }))} />}
      <TextField label={W.places} value={range} onChange={setRange} maxLength={2000} dir="ltr" hint={fill(W.placesHint, { n: String(keys.length) })} />
      <TextField label={W.mhPerCell} value={mh} onChange={setMh} inputMode="numeric" dir="ltr" optional />
    </FormDialog>
  );
}
/* the reason a sourced item is not ready, in words (WF-1b) */
const sourceLabel = (W: ReturnType<typeof useT>['t']['wf'], s: string) => (s === 'eng' ? W.fromEngineering : s === 'qc' ? W.fromQuality : s === 'inv' ? W.fromInventory : W.fromSchedule);
function reasonText(W: ReturnType<typeof useT>['t']['wf'], r: string | null): string {
  if (!r) return '';
  if (r.startsWith('blocked-by:')) return fill(W.reasons.blockedBy, { a: r.slice(11) });
  if (r.startsWith('hold:')) return fill(W.reasons.hold, { p: r.slice(5) });
  if (r.startsWith('short:') || r.startsWith('late:')) { const [k, d] = r.split(':') as ['short' | 'late', string]; return fill(W.reasons[k], { d: d || '—' }); }
  return (W.reasons as Record<string, string>)[r] ?? r;
}
function ConstraintDialog({ packageId, projectId, sources, onClose }: { packageId: string; projectId: string; sources: { eng: boolean; sched: boolean; qc?: boolean }; onClose: () => void }) {
  const { t } = useT();
  const W = t.wf;
  const [kind, setKind] = useState<string>('drawings'); const [title, setTitle] = useState(''); const [always, setAlways] = useState(false);
  const [fromSource, setFromSource] = useState(true); const [docs, setDocs] = useState('');
  /* a prior-work item is read from the schedule (activities finished) or from quality (hold points accepted) */
  const predSources = [...(sources.sched ? ['sched'] : []), ...(sources.qc ? ['qc'] : [])] as ('sched' | 'qc')[];
  const [pred, setPred] = useState<'manual' | 'sched' | 'qc'>(predSources[0] ?? 'manual');
  const canSource = (kind === 'drawings' && sources.eng) || (kind === 'predecessor' && predSources.length > 0);
  const sourced = kind === 'predecessor' ? canSource && pred !== 'manual' : canSource && fromSource;
  const list = useResource((signal) => (kind === 'drawings' && sources.eng ? api<{ items: { number: string; title: string; usable: boolean }[] }>('GET', `/site/projects/${projectId}/work-fronts/documents`, { signal }) : Promise.resolve({ items: [] })), [projectId, kind, sources.eng], ['workfronts']);
  const numbers = docs.split(/[,،\s]+/).filter(Boolean);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={W.addConstraint} description={sourced ? W.sourceHelp : W.constraintHelp} submitLabel={t.common.save} canSubmit={title.trim().length >= 3 && (!sourced || kind !== 'drawings' || numbers.length > 0)}
      onSubmit={async () => { await api('POST', `/site/work-packages/${packageId}/constraints`, { body: { kind, title: title.trim(), alwaysBlocking: always, source: sourced ? (kind === 'drawings' ? 'eng' : pred) : 'manual', documents: sourced && kind === 'drawings' ? numbers : null } }); invalidate('workfronts'); }}>
      <SelectField label={W.kind} value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: (W.kinds as Record<string, string>)[k] }))} />
      <TextField label={W.what} value={title} onChange={setTitle} maxLength={200} />
      {canSource && kind === 'drawings' && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={fromSource} onChange={(e) => setFromSource(e.target.checked)} data-from-source /><span>{W.readFromEngineering}</span></label>}
      {canSource && kind === 'predecessor' && <div data-pred-source><SelectField label={W.readFrom} value={pred} onChange={(v) => setPred(v as 'manual' | 'sched' | 'qc')}
        options={[...predSources.map((x) => ({ value: x, label: x === 'qc' ? W.readFromQuality : W.readFromSchedule })), { value: 'manual', label: W.byHand }]} /></div>}
      {sourced && kind === 'drawings' && <>
        <TextField label={W.drawingNumbers} value={docs} onChange={setDocs} maxLength={2000} dir="ltr" list="wf-docs" hint={fill(W.drawingNumbersHint, { n: String(numbers.length) })} />
        <datalist id="wf-docs">{(list.data?.items ?? []).map((d) => <option key={d.number} value={d.number}>{d.title}</option>)}</datalist>
      </>}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={always} onChange={(e) => setAlways(e.target.checked)} data-always-blocking /><span>{W.alwaysBlocking}<span className="block text-2xs text-fg-2">{W.alwaysBlockingHint}</span></span></label>
    </FormDialog>
  );
}
/* a manual constraint confirmed with its evidence, or not applicable with its reason (UW-16) */
function ConfirmDialog({ k, onClose }: { k: Constraint; onClose: () => void }) {
  const { t } = useT();
  const W = t.wf;
  const [ref, setRef] = useState(k.evidence?.reference ?? ''); const [until, setUntil] = useState(k.validUntil ?? ''); const [na, setNa] = useState(false); const [why, setWhy] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={k.title} submitLabel={W.confirm} canSubmit={na ? why.trim().length >= 10 : ref.trim().length >= 2}
      onSubmit={async () => { await api('POST', `/site/work-package-constraints/${k.id}/confirm`, { body: { confirmed: !na, reference: na ? null : ref.trim(), validUntil: until || null, notApplicable: na, naReason: na ? why.trim() : null, expectedVersion: k.version } }); invalidate('workfronts'); }}>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={na} onChange={(e) => setNa(e.target.checked)} data-not-applicable />{W.notApplicable}</label>
      {na ? <TextField label={W.naReason} value={why} onChange={setWhy} maxLength={500} /> : <>
        <TextField label={W.evidenceRef} value={ref} onChange={setRef} maxLength={100} dir="ltr" hint={W.evidenceHint} />
        <TextField label={W.validUntil} type="date" value={until} onChange={setUntil} dir="ltr" optional hint={W.validUntilHint} />
      </>}
    </FormDialog>
  );
}
function ReasonDialog({ title, label, min, hint, onClose, onSubmit }: { title: string; label: string; min: number; hint?: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={title} submitLabel={t.common.save} canSubmit={reason.trim().length >= min} onSubmit={() => onSubmit(reason.trim())}>
      <TextField label={label} value={reason} onChange={setReason} maxLength={1000} hint={hint} />
    </FormDialog>
  );
}

/* WF-4e: the project's 3D model link: the viewer address with {ref} and the tags' objects (pasted: tag, object id) */
function ModelButton({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const W = t.wf;
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const r = useResource((signal) => (open ? api<{ viewerUrl: string | null; links: Record<string, string> }>('GET', `/site/projects/${projectId}/model-links`, { signal }) : Promise.resolve(null)), [projectId, open], ['workfronts']);
  const [url, setUrl] = useState(''); const [rows, setRows] = useState('');
  const parsed = rows.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(l.includes('\t') ? '\t' : /[,;]/).map((x) => x.trim())).filter((c) => c.length >= 2 && c[0] && c[1]).map((c) => ({ tag: c[0]!, ref: c[1]! }));
  return <>
    <Button size="sm" variant="ghost" onClick={() => setOpen(true)} data-model-link><Box className="size-3.5" />{W.model}</Button>
    {open && <FormDialog open onOpenChange={(o) => { if (!o) setOpen(false); }} title={W.model} description={W.modelHelp} submitLabel={W.saveSettings} canSubmit={!!url.trim() || parsed.length > 0}
      onSubmit={async () => { const x = await api<{ linked: number }>('PUT', `/site/projects/${projectId}/model-links`, { body: { ...(url.trim() ? { viewerUrl: url.trim() } : {}), ...(parsed.length ? { rows: parsed } : {}) } }); toast(fill(W.modelSaved, { n: fmt.num(x.linked) })); invalidate('workfronts'); }}>
      {r.data && <p className="text-xs text-fg-2" data-model-state>{r.data.viewerUrl ? <bdi dir="ltr">{r.data.viewerUrl}</bdi> : W.modelNoUrl} · {fill(W.modelLinked, { n: fmt.num(Object.keys(r.data.links).length) })}</p>}
      <TextField label={W.viewerUrl} value={url} onChange={setUrl} dir="ltr" placeholder="https://…?select={ref}" maxLength={500} />
      <textarea className="min-h-24 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={rows} onChange={(e) => setRows(e.target.value)} aria-label={W.modelRows} placeholder="K1, 3f2a-…" data-model-rows />
    </FormDialog>}
  </>;
}
/* the scope's tags, each opening its object in the 3D viewer when the project has the link */
function ScopeTags({ projectId, keys }: { projectId: string; keys: string[] }) {
  const r = useResource((signal) => (projectId ? api<{ viewerUrl: string | null; links: Record<string, string> }>('GET', `/site/projects/${projectId}/model-links`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null)), [projectId], ['workfronts']);
  const m = r.data;
  return <>{keys.map((k, i) => { const ref = m?.viewerUrl ? m.links[k] : undefined; return <span key={k}>{i > 0 ? '، ' : ''}{ref ? <a href={m!.viewerUrl!.replace('{ref}', encodeURIComponent(ref))} target="_blank" rel="noopener noreferrer" className="underline" dir="ltr" data-model-tag={k}>{k}</a> : <bdi dir="ltr">{k}</bdi>}</span>; })}</>;
}
