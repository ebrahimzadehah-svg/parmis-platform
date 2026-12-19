/* Milestones of a project (PHASE6_PLAN 6.1 step PC-5; legacy "نقاط عطف" page and msed.js): client decisions, permits,
   handovers and close-out by responsible party, with the target date (current baseline, else the plan), the actual
   date and its evidence (minutes, letter or archive number and a link). Recording a milestone is a progress update at
   the data date (project-controls.progress.update); adding one or changing who is responsible saves the schedule
   (project-controls.schedule.manage). The schedule itself stays the one place where activities are edited. */
import { useMemo, useState } from 'react';
import { CalendarCheck2, Diamond, ExternalLink, Pencil, Plus, Search } from 'lucide-react';
import { Badge, Button, cn, EmptyState, KpiTile, Panel, Segmented, type Tone } from '@pax/ui';
import { api, API_BASE } from '@/lib/api';
import type { FileMeta } from '@/lib/files';
import { FilesInput } from '../forms/files';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Alert, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { RESPONSIBLES, scheduleBody, type Responsible, type ScheduleData } from './workspace';

type Act = ScheduleData['activities'][number];
type Filter = 'all' | 'employer' | 'contractor' | 'open' | 'late' | 'done';
type MsStatus = 'done' | 'doneLate' | 'late' | 'due';
interface Ms { a: Act; target: string | null; status: MsStatus; delay: number | null }

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);
const today = () => new Date().toISOString().slice(0, 10);
const HTTPS = /^https:\/\/\S+$/;
const TONE: Record<MsStatus, Tone> = { done: 'success', doneLate: 'warning', late: 'danger', due: 'neutral' };

/* target: the current baseline's finish when there is one, else the planned finish; "late" is measured at the data
   date (today when the schedule has none), like the legacy page */
export function milestonesOf(d: ScheduleData): Ms[] {
  const asOf = d.schedule?.dataDate ?? today();
  return d.activities.filter((a) => a.milestone && a.result && !a.result.summary).map((a): Ms => {
    const r = a.result!;
    const target = (d.currentBaseline ? r.baselineFinish ?? null : null) ?? r.earlyFinish;
    if (a.actualFinish) { const dl = target ? days(a.actualFinish, target) : null; return { a, target, status: dl !== null && dl > 0 ? 'doneLate' : 'done', delay: dl }; }
    const ahead = [r.forecastFinish ?? r.earlyFinish, asOf].sort().pop()!;
    const dl = target ? days(ahead, target) : null;
    return { a, target, status: target && asOf > target ? 'late' : 'due', delay: dl !== null && dl > 0 ? dl : null };
  }).sort((x, y) => (x.target ?? '').localeCompare(y.target ?? ''));
}

export function MilestonesPage({ projectId }: { projectId: string }) {
  const r = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  return <Loaded r={r}>{(d) => <Milestones projectId={projectId} d={d} />}</Loaded>;
}

function Milestones({ projectId, d }: { projectId: string; d: ScheduleData }) {
  const { t, fmt } = useT();
  const ms = t.milestones;
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [recording, setRecording] = useState<Ms | null>(null);
  const [adding, setAdding] = useState(false);
  const list = useMemo(() => milestonesOf(d), [d]);
  if (!d.schedule) {
    return <Panel><div className="flex flex-wrap items-center gap-3"><CalendarCheck2 className="size-5 text-accent-text" /><span className="flex-1 text-sm">{ms.noSchedule}</span><Button variant="primary" onClick={() => navigate(`/p/${projectId}`, { tab: 'schedule' })}>{ms.openSchedule}</Button></div></Panel>;
  }
  const canRecord = Boolean(d.canProgress || d.canManage);
  const done = (x: Ms) => x.status === 'done' || x.status === 'doneLate';
  const shown = list.filter((x) => {
    const ql = q.trim().toLowerCase();
    if (ql && !(`${x.a.code} ${x.a.name}`.toLowerCase().includes(ql))) return false;
    switch (filter) {
      case 'employer': return x.a.responsible === 'employer';
      case 'contractor': return x.a.responsible === 'contractor';
      case 'open': return !done(x);
      case 'late': return x.status === 'late' || x.status === 'doneLate';
      case 'done': return done(x);
      default: return true;
    }
  });
  const tile = (label: string, l: Ms[]) => {
    const late = l.filter((x) => x.status === 'late').length; const dl = l.filter((x) => x.status === 'doneLate').length;
    return <KpiTile label={label} value={<>{fmt.num(l.filter(done).length)} <span className="text-sm font-normal text-fg-2">{fill(ms.ofN, { n: fmt.num(l.length) })}</span></>}
      tone={late ? 'danger' : dl ? 'warning' : 'success'} sub={late || dl ? [late ? fill(ms.lateN, { n: fmt.num(late) }) : '', dl ? fill(ms.doneLateN, { n: fmt.num(dl) }) : ''].filter(Boolean).join(fmt.sep) : ms.noLate} />;
  };
  const setResponsible = async (a: Act, v: Responsible | null) => {
    try {
      await api('PUT', `/project-controls/projects/${projectId}/schedule`, { body: scheduleBody(d, d.activities.map((x) => (x.id === a.id ? { ...x, responsible: v } : x))) });
      toast(t.common.saved); invalidate('schedule');
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'danger'); }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1"><p className="max-w-3xl text-sm text-fg-2">{ms.sub}</p>
          <p className="mt-1 text-xs text-fg-3">{d.currentBaseline ? fill(ms.refBaseline, { n: String(d.currentBaseline.number) }) : ms.refPlan}{d.schedule.dataDate && `${fmt.sep}${t.schedule.pg.dataDate}: ${fmt.date(d.schedule.dataDate)}`}</p></div>
        {d.canManage && <Button variant="primary" onClick={() => setAdding(true)}><Plus className="size-4" />{ms.add}</Button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {tile(ms.kpiEmployer, list.filter((x) => x.a.responsible === 'employer'))}
        {tile(ms.kpiContractor, list.filter((x) => x.a.responsible === 'contractor'))}
        {tile(ms.kpiAll, list)}
      </div>
      {canRecord && !d.schedule.dataDate && <Alert tone="info">{ms.needDataDate} <Button size="sm" variant="link" onClick={() => navigate(`/p/${projectId}`, { tab: 'schedule' })}>{ms.openSchedule}</Button></Alert>}
      <Panel flush title={ms.title} meta={fmt.num(shown.length)} actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented ariaLabel={ms.title} value={filter} onChange={setFilter} options={(['all', 'employer', 'contractor', 'open', 'late', 'done'] as Filter[]).map((k) => ({ value: k, label: ms.filters[k] }))} />
          <label className="flex h-7 items-center gap-1.5 rounded-lg border border-line-input bg-surface px-2"><Search className="size-3.5 text-fg-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={ms.search} aria-label={ms.search} className="w-40 bg-transparent text-xs outline-none" /></label>
        </div>}>
        {list.length === 0 ? <EmptyState title={ms.empty} /> : shown.length === 0 ? <EmptyState title={ms.emptyFilter} /> : (
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-surface-2 text-2xs font-medium text-fg-2">
                <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                  <th className="w-8">#</th><th>{t.schedule.code}</th><th>{ms.cols.name}</th><th>{ms.responsible}</th><th>{ms.cols.target}</th><th>{ms.cols.forecast}</th>
                  <th>{ms.cols.actual}</th><th className="text-end">{ms.cols.variance}</th><th>{ms.cols.status}</th><th>{ms.cols.evidence}</th><th />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((x, i) => (
                  <tr key={x.a.id} className="hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-2">
                    <td className="num text-2xs text-fg-3">{fmt.num(i + 1)}</td>
                    <td className="text-2xs text-fg-2" dir="ltr">{x.a.code}</td>
                    <td><span className="flex min-w-0 items-center gap-2"><Diamond className={cn('size-3 shrink-0', x.a.result?.critical ? 'text-danger' : 'text-accent')} /><span className="truncate">{x.a.name}</span></span></td>
                    <td>{d.canManage
                      ? <select value={x.a.responsible ?? ''} onChange={(e) => void setResponsible(x.a, (e.target.value || null) as Responsible | null)} aria-label={ms.responsible} className="h-7 rounded-lg border border-line-input bg-surface px-1.5 text-xs"><option value="">—</option>{RESPONSIBLES.map((k) => <option key={k} value={k}>{ms.responsibles[k]}</option>)}</select>
                      : x.a.responsible ? <Badge tone={x.a.responsible === 'employer' ? 'info' : 'neutral'}>{ms.responsibles[x.a.responsible]}</Badge> : '—'}</td>
                    <td className="num whitespace-nowrap">{fmt.date(x.target)}</td>
                    <td className="num whitespace-nowrap text-fg-2">{x.a.actualFinish ? '—' : fmt.date(x.a.result?.forecastFinish ?? null)}</td>
                    <td className="num whitespace-nowrap">{fmt.date(x.a.actualFinish ?? null)}</td>
                    <td className={cn('num text-end', (x.delay ?? 0) > 0 ? 'font-semibold text-danger' : (x.delay ?? 0) < 0 ? 'text-success' : 'text-fg-3')}>{x.delay === null || x.delay === 0 ? '—' : `${x.delay > 0 ? '+' : ''}${fmt.num(x.delay)}`}</td>
                    <td><Badge tone={TONE[x.status]}>{ms.statuses[x.status]}</Badge></td>
                    <td><span className="flex min-w-0 items-center gap-1.5">
                      {x.a.evidenceRef && <span className="truncate text-xs">{x.a.evidenceRef}</span>}
                      {x.a.evidenceUrl && HTTPS.test(x.a.evidenceUrl) && <a href={x.a.evidenceUrl} target="_blank" rel="noopener noreferrer" aria-label={ms.openLink} title={ms.openLink} className="text-accent-text"><ExternalLink className="size-3.5" /></a>}
                      {!x.a.evidenceRef && !x.a.evidenceUrl && done(x) && <Badge tone="warning">{ms.noEvidence}</Badge>}
                    </span></td>
                    <td><span className="flex justify-end gap-1">
                      {canRecord && d.schedule!.dataDate && <Button size="sm" variant="secondary" onClick={() => setRecording(x)}>{ms.record}</Button>}
                      <Button size="icon-sm" variant="ghost" aria-label={ms.edit} title={ms.edit} onClick={() => navigate(`/p/${projectId}`, { tab: 'schedule', sel: x.a.id })}><Pencil className="size-3.5" /></Button>
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {recording && <RecordDialog projectId={projectId} d={d} m={recording} onClose={() => setRecording(null)} />}
      {adding && <AddDialog projectId={projectId} d={d} onClose={() => setAdding(false)} />}
    </div>
  );
}

function RecordDialog({ projectId, d, m, onClose }: { projectId: string; d: ScheduleData; m: Ms; onClose: () => void }) {
  const { t, fmt } = useT();
  const ms = t.milestones;
  const toast = useToast();
  const dataDate = d.schedule!.dataDate!;
  const [date, setDate] = useState(m.a.actualFinish ?? dataDate);
  const [ref, setRef] = useState(m.a.evidenceRef ?? '');
  const [url, setUrl] = useState(m.a.evidenceUrl ?? '');
  /* F-004: the evidence files, in the shared documents service */
  const files = useResource((signal) => api<{ items: FileMeta[] }>('GET', `/project-controls/projects/${projectId}/activities/${m.a.id}/evidence`, { signal, quiet: true }).catch(() => ({ items: [] as FileMeta[] })), [projectId, m.a.id], ['evidence']);
  const [fileIds, setFileIds] = useState<string[] | null>(null);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  const ids = fileIds ?? files.data?.items.map((x) => x.id) ?? [];
  const allMeta = { ...Object.fromEntries((files.data?.items ?? []).map((x) => [x.id, x])), ...meta };
  const badDate = Boolean(date && date > dataDate);
  const badUrl = Boolean(url.trim() && !HTTPS.test(url.trim()));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${ms.recordTitle}: ${m.a.name}`} description={fill(ms.recordSub, { date: fmt.date(dataDate) })} submitLabel={ms.record} canSubmit={!badDate && !badUrl}
      onSubmit={async () => {
        const f = date || null;
        await api('PUT', `/project-controls/projects/${projectId}/schedule/progress`, { body: { version: d.schedule!.version, dataDate, items: [{ id: m.a.id, progress: f ? 100 : 0, actualStart: f, actualFinish: f, evidenceRef: ref.trim() || null, evidenceUrl: url.trim() || null }] } });
        if (fileIds !== null) await api('PUT', `/project-controls/projects/${projectId}/activities/${m.a.id}/evidence`, { body: { fileIds } });
        const late = f && m.target ? days(f, m.target) : 0;
        toast(late > 0 ? `${ms.recorded} ${fill(ms.recordedLate, { n: fmt.num(late) })}` : ms.recorded, late > 0 ? 'danger' : undefined);
        invalidate('schedule');
      }}>
      <TextField label={ms.doneOn} type="date" value={date} onChange={setDate} dir="ltr" optional error={badDate ? ms.afterDataDate : undefined} hint={m.target ? `${ms.cols.target}: ${fmt.date(m.target)}` : undefined} />
      {date && <button type="button" className="-mt-2 self-start text-xs text-accent-text" onClick={() => setDate('')}>{ms.clear}</button>}
      <TextField label={ms.evidenceRef} value={ref} onChange={setRef} maxLength={120} optional />
      <TextField label={ms.evidenceUrl} value={url} onChange={setUrl} maxLength={500} dir="ltr" placeholder="https://" optional hint={ms.evidenceUrlHint} error={badUrl ? ms.badUrl : undefined} />
      <div data-evidence-files><p className="mb-1 text-xs font-medium text-fg-2">{t.pc1.ev.files}</p>
        <FilesInput value={ids} onChange={setFileIds} meta={allMeta} onMeta={(x) => setMeta((o) => ({ ...o, [x.id]: x }))} max={20} href={(id) => `${API_BASE}/project-controls/projects/${projectId}/activities/${m.a.id}/evidence/${id}`} /></div>
    </FormDialog>
  );
}

function AddDialog({ projectId, d, onClose }: { projectId: string; d: ScheduleData; onClose: () => void }) {
  const { t } = useT();
  const ms = t.milestones;
  const toast = useToast();
  const parents = new Set(d.activities.map((a) => a.parentId).filter(Boolean) as string[]);
  const groups = d.activities.filter((a) => parents.has(a.id));
  const leaves = d.activities.filter((a) => !parents.has(a.id));
  const [name, setName] = useState('');
  const [resp, setResp] = useState<string>('employer');
  const [group, setGroup] = useState(() => groups.find((g) => /milestone|عطف|jalon/i.test(g.name))?.id ?? '');
  const [after, setAfter] = useState('');
  const [target, setTarget] = useState('');
  const [kind, setKind] = useState<'SNET' | 'FNLT'>('FNLT');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={ms.addTitle} description={ms.addSub} submitLabel={ms.add} canSubmit={name.trim().length > 0}
      onSubmit={async () => {
        const n = Math.max(0, ...d.activities.map((a) => /^M(\d+)$/i.exec(a.code)?.[1]).filter(Boolean).map(Number)) + 1;
        let code = `M${n}`; while (d.activities.some((a) => a.code.toLowerCase() === code.toLowerCase())) code = `${code}a`;
        const row: Act = { id: crypto.randomUUID(), parentId: group || null, code, name: name.trim(), durationDays: 0, milestone: true, milestoneKind: 'finish',
          constraint: target ? { type: kind, date: target } : null, predecessors: after ? [{ id: after, type: 'FS', lagDays: 0 }] : [], progress: 0, actualStart: null, actualFinish: null,
          responsible: (resp || null) as Responsible | null, phase: null, evidenceRef: null, evidenceUrl: null };
        /* at the end of the chosen group (its whole subtree), else at the end of the schedule */
        const acts = [...d.activities];
        let at = acts.length;
        if (group) {
          const inside = new Set([group]); let i = acts.findIndex((a) => a.id === group) + 1;
          while (i < acts.length && acts[i]!.parentId && inside.has(acts[i]!.parentId!)) { inside.add(acts[i]!.id); i++; }
          at = i;
        }
        acts.splice(at, 0, row);
        await api('PUT', `/project-controls/projects/${projectId}/schedule`, { body: scheduleBody(d, acts) });
        toast(ms.added); invalidate('schedule');
      }}>
      <TextField label={ms.name} value={name} onChange={setName} maxLength={300} placeholder={ms.namePh} autoFocus />
      <SelectField label={ms.responsible} value={resp} onChange={setResp} options={[{ value: '', label: '—' }, ...RESPONSIBLES.map((k) => ({ value: k, label: ms.responsibles[k] }))]} />
      <SelectField label={ms.group} value={group} onChange={setGroup} options={[{ value: '', label: ms.topLevel }, ...groups.map((g) => ({ value: g.id, label: `${g.code} — ${g.name.slice(0, 60)}` }))]} />
      <SelectField label={ms.after} value={after} onChange={setAfter} optional options={[{ value: '', label: '—' }, ...leaves.map((a) => ({ value: a.id, label: `${a.code} — ${a.name.slice(0, 60)}` }))]} />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label={ms.targetType} value={kind} onChange={(v) => setKind(v as 'SNET' | 'FNLT')} options={[{ value: 'FNLT', label: ms.fnlt }, { value: 'SNET', label: ms.snet }]} />
        <TextField label={ms.targetDate} type="date" value={target} onChange={setTarget} dir="ltr" optional />
      </div>
    </FormDialog>
  );
}
