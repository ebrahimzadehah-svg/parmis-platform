/* Schedule tab of the project workspace (PHASE6_PLAN 6.1; docs/modules/project-controls.md 6). A grid of activities
   (WBS by indent), predecessors written by code ("A10", "A20SS+2", "A30FF-1"), and the result the server calculated.
   Nothing is calculated here: Save sends the whole schedule, the server checks and calculates it with the verified engine
   and answers the dates; a cycle or a zero duration comes back as a clear message on the rows involved. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarRange, IndentDecrease, IndentIncrease, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { Badge, Button, Checkbox, Input, Panel } from '@pax/ui';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from './common';

type RelType = 'FS' | 'SS' | 'FF' | 'SF' | 'FSM';
interface Result { id: string; wbs: string; summary: boolean; milestone: boolean; durationDays: number; earlyStart: string; earlyFinish: string; lateStart: string | null; lateFinish: string | null; totalFloat: number | null; freeFloat: number | null; critical: boolean }
interface ApiActivity { id: string; parentId: string | null; code: string; name: string; durationDays: number; milestone: boolean; predecessors: { id: string; type: RelType; lagDays: number }[]; result: Result | null }
interface ScheduleData {
  schedule: null | { version: number; startDate: string; calendar: 'all' | 'fri' | 'thufri'; holidays: string[]; deadline: string | null; dataDate: string | null; calculatedAt: string | null; finish: string | null };
  activities: ApiActivity[]; canManage: boolean;
}
interface Row { id: string; level: number; code: string; name: string; duration: string; milestone: boolean; preds: string; result: Result | null }

const PRED = /^(.+?)(FSM|FS|SS|FF|SF)?([+-]\d+(?:\.\d+)?)?$/;
const today = () => new Date().toISOString().slice(0, 10);
const dayNo = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

function toRows(d: ScheduleData): Row[] {
  const level = new Map<string, number>(); const code = new Map(d.activities.map((a) => [a.id, a.code]));
  return d.activities.map((a) => {
    const lvl = a.parentId ? (level.get(a.parentId) ?? 0) + 1 : 1; level.set(a.id, lvl);
    const preds = a.predecessors.map((p) => `${code.get(p.id) ?? '?'}${p.type === 'FS' ? '' : p.type}${p.lagDays ? (p.lagDays > 0 ? `+${p.lagDays}` : `${p.lagDays}`) : ''}`).join(', ');
    return { id: a.id, level: lvl, code: a.code, name: a.name, duration: String(a.durationDays), milestone: a.milestone, preds, result: a.result };
  });
}

export function ScheduleTab({ projectId }: { projectId: string }) {
  const { t } = useT();
  const r = useResource((signal) => api<ScheduleData>('GET', `/project-controls/projects/${projectId}/schedule`, { signal }), [projectId], ['schedule']);
  if (r.error instanceof ApiError && (r.error.status === 404 || r.error.status === 403)) return <Alert tone="info">{t.schedule.noAccess}</Alert>;
  return <Loaded r={r}>{(d) => <Editor key={`${projectId}:${d.schedule?.version ?? 0}`} projectId={projectId} data={d} />}</Loaded>;
}

function Editor({ projectId, data }: { projectId: string; data: ScheduleData }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const edit = data.canManage;
  const [rows, setRows] = useState<Row[]>(() => toRows(data));
  const [start, setStart] = useState(data.schedule?.startDate ?? today());
  const [calendar, setCalendar] = useState<string>(data.schedule?.calendar ?? 'fri');
  const [holidays, setHolidays] = useState((data.schedule?.holidays ?? []).join(', '));
  const [deadline, setDeadline] = useState(data.schedule?.deadline ?? '');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issues, setIssues] = useState<Map<string, string>>(new Map());
  useEffect(() => { if (!dirty) return; const h = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);

  const change = (f: (rs: Row[]) => Row[]) => { setRows(f); setDirty(true); };
  const set = (i: number, patch: Partial<Row>) => change((rs) => rs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const summaries = useMemo(() => new Set(rows.filter((x, i) => rows[i + 1] && rows[i + 1]!.level > x.level).map((x) => x.id)), [rows]);

  const add = () => change((rs) => {
    const n = rs.length + 1; const last = rs[rs.length - 1];
    return [...rs, { id: crypto.randomUUID(), level: last ? Math.max(1, last.level) : 1, code: `A${n * 10}`, name: '', duration: '1', milestone: false, preds: '', result: null }];
  });
  const move = (i: number, by: -1 | 1) => change((rs) => { const j = i + by; if (j < 0 || j >= rs.length) return rs; const c = [...rs]; [c[i], c[j]] = [c[j]!, c[i]!]; return c; });
  const indent = (i: number, by: -1 | 1) => change((rs) => rs.map((x, j) => {
    if (j !== i) return x;
    const max = i === 0 ? 1 : rs[i - 1]!.level + 1;
    return { ...x, level: Math.min(max, Math.max(1, x.level + by)) };
  }));
  const remove = (i: number) => change((rs) => rs.filter((_, j) => j !== i));

  /* rows -> API body; local mistakes (unknown predecessor code, bad number) are shown before anything is sent */
  const build = () => {
    const byCode = new Map(rows.map((x) => [x.code.trim().toLowerCase(), x.id]));
    const local = new Map<string, string>(); const parents: string[] = [];
    const activities = rows.map((x) => {
      parents.length = x.level - 1;
      const parentId = x.level > 1 ? parents[x.level - 2] ?? null : null;
      parents[x.level - 1] = x.id;
      const predecessors = x.preds.split(/[,;\s]+/).filter(Boolean).flatMap((tok) => {
        const m = PRED.exec(tok);
        const id = m && byCode.get(m[1]!.toLowerCase());
        if (!m || !id) { local.set(x.id, fill(t.schedule.unknownPred, { code: tok })); return []; }
        return [{ id, type: (m[2] ?? 'FS') as RelType, lagDays: m[3] ? Number(m[3]) : 0 }];
      });
      const dur = Number(x.duration.replace(',', '.'));
      if (!summaries.has(x.id) && !x.milestone && !(dur >= 0)) local.set(x.id, t.schedule.badDuration);
      return { id: x.id, parentId, code: x.code.trim(), name: x.name.trim() || x.code.trim(), durationDays: summaries.has(x.id) || x.milestone ? 0 : dur, milestone: x.milestone && !summaries.has(x.id), predecessors };
    });
    return { activities, local };
  };

  const save = async () => {
    setError(''); const { activities, local } = build();
    setIssues(local);
    if (local.size) { setError(t.schedule.fixRows); return; }
    const hol = holidays.split(/[,;\s]+/).filter(Boolean);
    if (hol.some((h) => !/^\d{4}-\d{2}-\d{2}$/.test(h))) { setError(t.schedule.badHolidays); return; }
    setBusy(true);
    try {
      await api('PUT', `/project-controls/projects/${projectId}/schedule`, { body: { version: data.schedule?.version ?? null, startDate: start, calendar, holidays: hol, deadline: deadline || null, dataDate: data.schedule?.dataDate ?? null, activities } });
      toast(t.schedule.saved); setDirty(false); invalidate('schedule');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'schedule-invalid') {
        const m = new Map<string, string>();
        for (const i of e.errors) for (const id of i.message.split(',')) m.set(id, (t.schedule.issues as Record<string, string>)[i.path] ?? i.path);
        setIssues(m); setError(t.schedule.invalid);
      } else if (e instanceof ApiError && e.code === 'conflict') setError(t.schedule.conflict);
      else setError(errorText(t, e));
    } finally { setBusy(false); }
  };

  const results = rows.map((x) => x.result).filter((x): x is Result => x !== null);
  const lo = results.length ? Math.min(...results.map((x) => dayNo(x.earlyStart))) : 0;
  const hi = results.length ? Math.max(...results.map((x) => dayNo(x.earlyFinish))) + 1 : 1;
  const span = Math.max(1, hi - lo);
  const critical = results.filter((x) => x.critical && !x.summary).length;

  return (
    <div className="flex flex-col gap-4">
      <Panel title={t.schedule.title} icon={<CalendarRange className="size-4" />}
        meta={data.schedule ? fill(t.schedule.calculated, { at: fmt.dateTime(data.schedule.calculatedAt), v: fmt.num(data.schedule.version) }) : t.schedule.none}
        actions={edit && <>
          {dirty && <Button size="sm" variant="ghost" onClick={() => { setRows(toRows(data)); setDirty(false); setIssues(new Map()); setError(''); }}><RotateCcw className="size-3.5" />{t.schedule.discard}</Button>}
          <Button size="sm" onClick={save} disabled={busy || (!dirty && Boolean(data.schedule))}><Save className="size-3.5" />{t.schedule.save}</Button>
        </>}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {edit ? <>
            <TextField label={t.schedule.start} type="date" value={start} onChange={(v) => { setStart(v); setDirty(true); }} dir="ltr" />
            <SelectField label={t.schedule.calendar} value={calendar} onChange={(v) => { setCalendar(v); setDirty(true); }} options={(['all', 'fri', 'thufri'] as const).map((c) => ({ value: c, label: t.schedule.calendars[c] }))} />
            <TextField label={t.schedule.deadline} type="date" value={deadline} onChange={(v) => { setDeadline(v); setDirty(true); }} optional dir="ltr" />
            <TextField label={t.schedule.holidays} value={holidays} onChange={(v) => { setHolidays(v); setDirty(true); }} optional dir="ltr" placeholder="2026-03-21, 2026-03-22" hint={t.schedule.holidaysHint} />
          </> : (
            <dl className="col-span-full grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-fg-2">{t.schedule.start}</dt><dd>{fmt.date(data.schedule?.startDate)}</dd>
              <dt className="text-fg-2">{t.schedule.calendar}</dt><dd>{data.schedule ? t.schedule.calendars[data.schedule.calendar] : '—'}</dd>
              <dt className="text-fg-2">{t.schedule.deadline}</dt><dd>{fmt.date(data.schedule?.deadline)}</dd>
            </dl>
          )}
        </div>
        {data.schedule?.finish && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-fg-2">{t.schedule.finish}</span><strong>{fmt.date(data.schedule.finish)}</strong>
            {data.schedule.deadline && <Badge tone={data.schedule.finish > data.schedule.deadline ? 'danger' : 'success'}>{data.schedule.finish > data.schedule.deadline ? t.schedule.late : t.schedule.onTime}</Badge>}
            <span className="text-fg-2">· {fill(t.schedule.criticalCount, { n: fmt.num(critical) })}</span>
            {dirty && <Badge>{t.schedule.unsaved}</Badge>}
          </div>
        )}
        {error && <div className="mt-3"><Alert>{error}</Alert></div>}
      </Panel>

      <Panel title={t.schedule.activities} meta={edit ? t.schedule.predHint : undefined} flush
        actions={edit && <Button size="sm" variant="secondary" onClick={add} disabled={rows.length >= 2000}><Plus className="size-3.5" />{t.schedule.add}</Button>}>
        {rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{edit ? t.schedule.emptyEdit : t.schedule.empty}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="border-b border-line text-start text-xs text-fg-2">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t.schedule.code}</th>
                  <th className="px-3 py-2 text-start font-medium">{t.schedule.name}</th>
                  <th className="px-2 py-2 text-start font-medium">{t.schedule.duration}</th>
                  <th className="px-2 py-2 text-start font-medium">{t.schedule.milestone}</th>
                  <th className="px-2 py-2 text-start font-medium">{t.schedule.predecessors}</th>
                  <th className="px-2 py-2 text-start font-medium">{t.schedule.es}</th>
                  <th className="px-2 py-2 text-start font-medium">{t.schedule.ef}</th>
                  <th className="px-2 py-2 text-start font-medium">{t.schedule.tf}</th>
                  {edit && <th className="px-2 py-2"><span className="sr-only">{t.schedule.actions}</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((x, i) => {
                  const sum = summaries.has(x.id); const issue = issues.get(x.id); const res = x.result;
                  return (
                    <tr key={x.id} className={issue ? 'bg-danger-soft' : sum ? 'bg-surface-2 font-medium' : undefined}>
                      <td className="px-3 py-1.5" dir="ltr">{edit ? <Input value={x.code} onChange={(e) => set(i, { code: e.target.value })} className="w-24" aria-label={t.schedule.code} maxLength={40} /> : x.code}</td>
                      <td className="px-3 py-1.5">
                        <div style={{ paddingInlineStart: `${(x.level - 1) * 16}px` }}>
                          {edit ? <Input value={x.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={t.schedule.name} maxLength={300} /> : x.name}
                          {issue && <p className="mt-1 text-xs text-danger">{issue}</p>}
                        </div>
                      </td>
                      <td className="px-2 py-1.5">{sum ? <span className="text-fg-2">{res ? fmt.num(res.durationDays) : '—'}</span> : edit && !x.milestone ? <Input value={x.duration} onChange={(e) => set(i, { duration: e.target.value })} className="w-20" inputMode="decimal" aria-label={t.schedule.duration} dir="ltr" /> : x.milestone ? '—' : x.duration}</td>
                      <td className="px-2 py-1.5">{sum ? null : edit ? <Checkbox checked={x.milestone} onCheckedChange={(v) => set(i, { milestone: v === true })} aria-label={t.schedule.milestone} /> : x.milestone ? '◆' : null}</td>
                      <td className="px-2 py-1.5" dir="ltr">{edit && !sum ? <Input value={x.preds} onChange={(e) => set(i, { preds: e.target.value })} className="w-36" aria-label={t.schedule.predecessors} placeholder="A10, A20SS+2" /> : <span className="text-fg-2">{x.preds}</span>}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{res ? fmt.date(res.earlyStart) : '—'}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{res ? fmt.date(res.earlyFinish) : '—'}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{res && res.totalFloat !== null ? <span className={res.critical ? 'font-semibold text-danger' : undefined}>{fmt.num(res.totalFloat)}</span> : '—'}</td>
                      {edit && (
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-0.5">
                            <Button size="icon-sm" variant="ghost" aria-label={t.schedule.outdent} onClick={() => indent(i, -1)} disabled={x.level === 1}><IndentDecrease className="size-4 rtl:-scale-x-100" /></Button>
                            <Button size="icon-sm" variant="ghost" aria-label={t.schedule.indent} onClick={() => indent(i, 1)} disabled={i === 0 || x.level > rows[i - 1]!.level}><IndentIncrease className="size-4 rtl:-scale-x-100" /></Button>
                            <Button size="icon-sm" variant="ghost" aria-label={t.schedule.up} onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="size-4" /></Button>
                            <Button size="icon-sm" variant="ghost" aria-label={t.schedule.down} onClick={() => move(i, 1)} disabled={i === rows.length - 1}><ArrowDown className="size-4" /></Button>
                            <Button size="icon-sm" variant="ghost" aria-label={t.schedule.remove} onClick={() => remove(i)}><Trash2 className="size-4" /></Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {results.length > 0 && (
        <Panel title={t.schedule.gantt} meta={dirty ? t.schedule.ganttStale : t.schedule.ganttSub}>
          <div className="flex flex-col gap-1" dir="ltr">
            {rows.map((x) => {
              const res = x.result; if (!res) return null;
              const left = ((dayNo(res.earlyStart) - lo) / span) * 100;
              const width = Math.max(0.6, ((dayNo(res.earlyFinish) - dayNo(res.earlyStart) + 1) / span) * 100);
              return (
                <div key={x.id} className="grid grid-cols-[minmax(6rem,14rem)_1fr] items-center gap-2 text-xs">
                  <span className="truncate text-fg-2" dir="auto" style={{ paddingInlineStart: `${(x.level - 1) * 10}px` }}>{x.code} · {x.name}</span>
                  <div className="relative h-4 rounded bg-surface-2">
                    {res.milestone
                      ? <span className="absolute top-0 text-sm leading-4 text-accent-text" style={{ left: `calc(${left}% - 5px)` }} title={fmt.date(res.earlyFinish)}>◆</span>
                      : <span className={`absolute top-0.5 h-3 rounded ${res.summary ? 'bg-fg-2' : res.critical ? 'bg-danger' : 'bg-accent'}`} style={{ left: `${left}%`, width: `${width}%` }} title={`${fmt.date(res.earlyStart)} → ${fmt.date(res.earlyFinish)}`} />}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-3 flex flex-wrap gap-3 text-xs text-fg-2"><span><span className="me-1 inline-block size-2.5 rounded-sm bg-danger align-middle" />{t.schedule.legendCritical}</span><span><span className="me-1 inline-block size-2.5 rounded-sm bg-accent align-middle" />{t.schedule.legendNormal}</span><span><span className="me-1 inline-block size-2.5 rounded-sm bg-fg-2 align-middle" />{t.schedule.legendSummary}</span></p>
        </Panel>
      )}
    </div>
  );
}
