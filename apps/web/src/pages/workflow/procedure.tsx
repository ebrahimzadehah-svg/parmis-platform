/* The timeline of a procedure run (ADR-047; docs/architecture/VISUAL_TIMELINE_SPECIFICATION.md) and "My tasks". Three
   views of one run: a lifecycle bar (parallel stages side by side, not one after the other), the stages with their
   people and deadlines (original and revised), and the history of what happened. Clocks count from the server's
   time and the deadline the server computed; nothing is a percentage of elapsed time. Dates show in the place's time
   zone. Colours come from the theme tokens and every state also has a word or an icon. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Circle, CircleDashed, Clock, ListChecks, MinusCircle, Undo2 } from 'lucide-react';
import { Badge, cn, EmptyState, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

type Text = { fa: string; en: string; fr: string };
type ClockState = { state: 'done' | 'done-late' | 'running' | 'overdue'; ms: number } | null;
export interface ProcDeadline {
  id: string; kind: 'internal' | 'statutory' | 'contractual' | 'insurance' | 'investigation' | 'action'; label: string; source: string; trigger: string; triggerAt: string | null; originalDue: string | null; due: string | null;
  status: 'open' | 'met' | 'cancelled'; metAt: string | null; breachedAt: string | null; extended: boolean; clock: ClockState; evidence: string | null; nodeId: string | null;
  extensions: { id: string; from: string | null; to: string | null; reason: string; by: string; at: string | null; status: 'pending' | 'approved' | 'rejected'; decidedBy: string | null; decidedAt: string | null; note: string | null }[];
}
export interface ProcNodeView {
  id: string; kind: string; human: boolean; name: Text; status: 'waiting' | 'active' | 'done' | 'skipped' | 'rejected'; round: number; activatedAt: string | null; doneAt: string | null; doneBy: string | null; outcome: string | null;
  people: string[]; deliverables: string[]; control: string | null; deadlines: ProcDeadline[];
}
export interface ProcTimeline {
  runId: string; procedure: { key: string; name: Text; version: number }; status: 'active' | 'completed' | 'cancelled'; timeZone: string; startedAt: string | null; closedAt: string | null; now: string;
  nodes: ProcNodeView[]; edges: { from: string; to: string; kind?: 'next' | 'return' | 'reject' }[]; deadlines: ProcDeadline[];
  events: { seq: number; at: string | null; kind: string; nodeId: string | null; actor: string | null; data: Record<string, unknown> | null }[];
  names: Record<string, string | null>;
}

/* the server's clock, corrected once for the browser's own drift */
function useServerNow(serverNow: string, every = 30_000): number {
  const skew = useMemo(() => Date.parse(serverNow) - Date.now(), [serverNow]);
  const [t, setT] = useState(() => Date.now() + skew);
  useEffect(() => { const i = setInterval(() => setT(Date.now() + skew), every); return () => clearInterval(i); }, [skew, every]);
  return t;
}
/* "5 h 40 min", "2 d 3 h", "12 min" */
export function useSpan() {
  const { t, fmt } = useT();
  return (ms: number) => {
    const m = Math.max(0, Math.round(Math.abs(ms) / 60_000));
    if (m < 60) return fill(t.proc.m, { m: fmt.num(m) });
    const h = Math.floor(m / 60);
    if (h < 48) return fill(t.proc.hm, { h: fmt.num(h), m: fmt.num(m % 60) });
    return fill(t.proc.dh, { d: fmt.num(Math.floor(h / 24)), h: fmt.num(h % 24) });
  };
}
/* the clock of a deadline at "now" */
export function liveClock(d: Pick<ProcDeadline, 'due' | 'metAt' | 'status'>, now: number): ClockState {
  if (!d.due || d.status === 'cancelled') return null;
  const due = Date.parse(d.due);
  if (d.metAt) { const m = Date.parse(d.metAt); return m <= due ? { state: 'done', ms: due - m } : { state: 'done-late', ms: m - due }; }
  return now <= due ? { state: 'running', ms: due - now } : { state: 'overdue', ms: now - due };
}
export function ClockBadge({ c }: { c: ClockState }) {
  const { t } = useT();
  const span = useSpan();
  if (!c) return <span className="text-2xs text-fg-3">{t.proc.noDeadline}</span>;
  const tone: Tone = c.state === 'overdue' || c.state === 'done-late' ? 'danger' : c.state === 'running' && c.ms < 4 * 3_600_000 ? 'warning' : c.state === 'done' ? 'success' : 'neutral';
  const text = c.state === 'running' ? fill(t.proc.left, { t: span(c.ms) }) : c.state === 'overdue' ? fill(t.proc.overdue, { t: span(c.ms) }) : c.state === 'done' ? t.proc.metOnTime : fill(t.proc.metLate, { t: span(c.ms) });
  return <Badge tone={tone}>{c.state === 'overdue' ? <AlertTriangle className="me-1 inline size-3" /> : <Clock className="me-1 inline size-3" />}{text}</Badge>;
}

/* columns of the lifecycle: the longest way from the start (returns left out), so parallel stages share a column */
function columns(tl: ProcTimeline): ProcNodeView[][] {
  const depth = new Map<string, number>();
  const start = tl.nodes.find((n) => n.kind === 'start');
  const fwd = tl.edges.filter((e) => (e.kind ?? 'next') !== 'return');
  const visit = (id: string, d: number, guard: number) => {
    if (guard > 200 || (depth.get(id) ?? -1) >= d) return;
    depth.set(id, d);
    for (const e of fwd.filter((x) => x.from === id)) visit(e.to, d + 1, guard + 1);
  };
  if (start) visit(start.id, 0, 0);
  const shown = tl.nodes.filter((n) => n.human);
  const cols = new Map<number, ProcNodeView[]>();
  for (const n of shown) { const d = depth.get(n.id) ?? 999; cols.set(d, [...(cols.get(d) ?? []), n]); }
  return [...cols.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}
const isOverdue = (n: ProcNodeView, now: number) => n.status === 'active' && n.deadlines.some((d) => d.due && d.status === 'open' && Date.parse(d.due) < now);

function NodeIcon({ n, now }: { n: ProcNodeView; now: number }) {
  if (n.status === 'done') return <CheckCircle2 className="size-3.5 text-success" />;
  if (n.status === 'skipped') return <MinusCircle className="size-3.5 text-fg-3" />;
  if (n.status === 'rejected') return <Undo2 className="size-3.5 text-danger" />;
  if (n.status === 'active') return isOverdue(n, now) ? <AlertTriangle className="size-3.5 text-danger" /> : <Circle className="size-3.5 fill-current text-accent" />;
  return <CircleDashed className="size-3.5 text-fg-3" />;
}

/* the compact bar at the top of a record */
export function LifecycleBar({ tl, selected, onSelect }: { tl: ProcTimeline; selected?: string | null; onSelect?: (id: string) => void }) {
  const { t, lang } = useT();
  const now = useServerNow(tl.now);
  return (
    <ol className="flex items-stretch gap-1 overflow-x-auto pb-1 scroll-thin" aria-label={t.proc.procedure}>
      {columns(tl).map((col, i) => (
        <li key={i} className="flex items-center gap-1">
          {i > 0 && <span className="text-fg-3" aria-hidden>›</span>}
          <div className={cn('flex flex-col gap-1', col.length > 1 && 'rounded-md border border-dashed border-line p-1')} title={col.length > 1 ? t.proc.parallel : undefined}>
            {col.map((n) => {
              const late = isOverdue(n, now);
              return (
                <button key={n.id} type="button" onClick={() => onSelect?.(n.id)} aria-pressed={selected === n.id}
                  className={cn('flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-2xs',
                    n.status === 'active' ? (late ? 'border-danger bg-danger-soft font-medium' : 'border-accent bg-accent/10 font-medium') : n.status === 'done' ? 'border-line text-fg-2' : n.status === 'skipped' ? 'border-transparent text-fg-3 line-through' : 'border-line text-fg-3',
                    selected === n.id && 'ring-2 ring-accent/40')}>
                  <NodeIcon n={n} now={now} />{n.name[lang]}
                  {n.status === 'active' && n.kind === 'approval' && <span className="text-fg-2">· {t.proc.approval}</span>}
                  {n.round > 1 && <span className="text-fg-3">· {fill(t.proc.round, { n: String(n.round) })}</span>}
                </button>
              );
            })}
          </div>
        </li>))}
    </ol>
  );
}

/* the stages, deadlines and history of a run */
export function ProcedureTimeline({ tl, stageAction, deadlineAction, stageBody, stageMeta, initial, onSelect }: {
  tl: ProcTimeline; stageAction?: (n: ProcNodeView) => ReactNode; deadlineAction?: (d: ProcDeadline) => ReactNode;
  /* ADR-051: the work of a stage (its guidance and form), shown when the stage is opened, and a chip on its card */
  stageBody?: (n: ProcNodeView) => ReactNode; stageMeta?: (n: ProcNodeView) => ReactNode; initial?: string | null; onSelect?: (id: string) => void;
}) {
  const { t, lang, fmt } = useT();
  const [view, setView] = useState<'stages' | 'deadlines' | 'history'>('stages');
  const [selected, setSelectedState] = useState<string | null>(() => initial ?? tl.nodes.find((n) => n.status === 'active')?.id ?? null);
  const setSelected = (id: string) => { setSelectedState(id); onSelect?.(id); };
  /* a stage chosen from outside (the next-action card, the strip) opens even when the timeline is already shown */
  useEffect(() => { if (initial) setSelectedState(initial); }, [initial]);
  const now = useServerNow(tl.now);
  const name = (u: string | null) => (u ? tl.names[u] ?? '—' : '—');
  const at = (v: string | null) => fmt.dateTimeIn(v, tl.timeZone);
  const span = useSpan();
  const nodeName = (id: string | null) => (id ? tl.nodes.find((n) => n.id === id)?.name[lang] ?? id : '');
  const human = tl.nodes.filter((n) => n.human);
  return (
    <Panel title={`${t.proc.procedure}: ${tl.procedure.name[lang]}`} icon={<ListChecks className="size-4" />} actions={<span className="text-2xs text-fg-2">{fill(t.proc.version, { n: fmt.num(tl.procedure.version) })}{fmt.sep}{fill(t.proc.timeZone, { tz: tl.timeZone })}</span>}>
      <LifecycleBar tl={tl} selected={selected} onSelect={(id) => { setSelected(id); setView('stages'); }} />
      <div className="my-3"><Segmented ariaLabel={t.proc.procedure} value={view} onChange={(v) => setView(v as typeof view)} options={(['stages', 'deadlines', 'history'] as const).map((k) => ({ value: k, label: t.proc.views[k] }))} /></div>

      {view === 'stages' && <ol className="flex flex-col gap-2">{human.map((n) => {
        const d = n.deadlines[n.deadlines.length - 1];
        const c = d ? liveClock(d, now) : null;
        return (
          <li key={n.id} id={`stage-${n.id}`} className={cn('relative scroll-mt-4 overflow-hidden rounded-2xl border bg-surface p-4 ps-5 transition-shadow', selected === n.id ? 'border-accent/50 shadow-[0_12px_32px_-20px_var(--accent)]' : 'border-line hover:border-line-strong', n.status === 'skipped' && 'opacity-60')} onClick={() => setSelected(n.id)}>
            <span aria-hidden className={cn('absolute inset-y-0 start-0 w-1.5', n.status === 'active' ? (c?.state === 'overdue' ? 'bg-danger' : 'bg-accent') : n.status === 'done' ? 'bg-success' : n.status === 'rejected' ? 'bg-danger' : 'bg-line')} />
            <div className="flex flex-wrap items-center gap-2">
              <NodeIcon n={n} now={now} /><span className="text-base font-semibold">{n.name[lang]}</span>{selected !== n.id && stageMeta?.(n)}
              <Badge tone={n.status === 'active' ? 'info' : n.status === 'done' ? 'success' : n.status === 'rejected' ? 'danger' : 'neutral'}>{t.proc.status[n.status]}</Badge>
              {n.outcome === 'returned' && <Badge tone="warning">{t.proc.returned}</Badge>}
              {n.round > 1 && <span className="text-2xs text-fg-2">{fill(t.proc.round, { n: fmt.num(n.round) })}</span>}
              {(n.status === 'active' || n.status === 'done') && <span className="ms-auto flex items-center gap-2"><ClockBadge c={c} />{n.status === 'active' && stageAction?.(n)}</span>}
            </div>
            {n.status !== 'waiting' && n.status !== 'skipped' && <dl className="mt-2 grid grid-cols-[minmax(120px,auto)_1fr] gap-x-3 gap-y-0.5 text-xs">
              <dt className="text-fg-2">{t.proc.responsible}</dt><dd>{n.people.map(name).join('، ') || '—'}</dd>
              <dt className="text-fg-2">{t.proc.started}</dt><dd className="num">{at(n.activatedAt)}{n.status === 'active' && n.activatedAt && <span className="text-fg-2">{fmt.sep}{fill(t.proc.since, { t: span(now - Date.parse(n.activatedAt)) })}</span>}</dd>
              {n.doneAt && <><dt className="text-fg-2">{t.proc.finished}</dt><dd className="num">{at(n.doneAt)}{fmt.sep}{name(n.doneBy)}</dd></>}
              {d && <><dt className="text-fg-2">{d.extended ? t.proc.originalDue : t.proc.due}</dt><dd className="num">{at(d.originalDue)}{d.breachedAt && <Badge className="ms-1" tone="danger">{t.proc.breached}</Badge>}</dd></>}
              {d?.extended && <><dt className="text-fg-2">{t.proc.revisedDue}</dt><dd className="num">{at(d.due)} <Badge tone="warning">{t.proc.extended}</Badge></dd></>}
              {n.deliverables.length > 0 && <><dt className="text-fg-2">{t.proc.deliverables}</dt><dd>{n.deliverables.join('، ')}</dd></>}
            </dl>}
            {selected === n.id && n.status !== 'skipped' && stageBody && <div className="mt-3 cursor-auto" onClick={(e) => e.stopPropagation()}>{stageBody(n)}</div>}
          </li>);
      })}</ol>}

      {view === 'deadlines' && <ul className="flex flex-col gap-2">{tl.deadlines.map((d) => (
        <li key={d.id} className="rounded-lg border border-line p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={d.kind === 'statutory' || d.kind === 'contractual' ? 'warning' : 'neutral'}>{t.proc.kinds[d.kind]}</Badge><span className="text-sm font-medium">{d.nodeId ? nodeName(d.nodeId) : d.label}</span>
            <span className="ms-auto flex items-center gap-2"><ClockBadge c={liveClock(d, now)} />{deadlineAction?.(d)}</span></div>
          <p className="mt-1 text-fg-2">{t.proc.trigger}: {(t.proc.triggers as Record<string, string>)[d.trigger] ?? d.trigger} ({at(d.triggerAt)}){fmt.sep}{t.proc.originalDue}: <span className="num">{at(d.originalDue)}</span>{d.extended && <>{fmt.sep}{t.proc.revisedDue}: <span className="num">{at(d.due)}</span></>}</p>
          <p className="text-2xs text-fg-3">{t.proc.source}: {d.source}</p>
          {d.extensions.map((x) => <p key={x.id} className="mt-1 rounded bg-surface-2 px-2 py-1">{at(x.at)}{fmt.sep}{name(x.by)}: {at(x.from)} → {at(x.to)} — {x.reason}{fmt.sep}<b>{(t.hse.capa.extStates as Record<string, string>)[x.status]}</b>{x.decidedBy && ` (${name(x.decidedBy)})`}</p>)}
        </li>))}</ul>}

      {view === 'history' && <ol className="flex flex-col gap-1 text-xs">{[...tl.events].reverse().map((e) => (
        <li key={e.seq} className={cn('rounded-md px-2 py-1.5', e.kind === 'breach' || e.kind === 'escalation' ? 'bg-danger-soft' : 'bg-surface-2')}>
          <span className="num text-fg-2">{at(e.at)}</span>{fmt.sep}<b>{(t.proc.events as Record<string, string>)[e.kind] ?? e.kind}</b>{e.nodeId && ` — ${nodeName(e.nodeId)}`}{e.actor && `${fmt.sep}${name(e.actor)}`}
          {e.kind === 'context-changed' && Array.isArray(e.data?.nowRequired) && (e.data!.nowRequired as string[]).length > 0 && <p className="mt-0.5 text-warning">{fill(t.proc.nowRequired, { s: (e.data!.nowRequired as string[]).map(nodeName).join('، ') })}</p>}
          {typeof e.data?.note === 'string' && <p className="mt-0.5">{e.data.note}</p>}
          {typeof e.data?.reason === 'string' && <p className="mt-0.5">{e.data.reason}</p>}
        </li>))}</ol>}
    </Panel>
  );
}

/* ---------------------------------------------------------------- my tasks */

interface MyTask {
  stageId: string; runId: string; node: string; kind: string; name: Text; round: number; activatedAt: string | null; timeZone: string;
  subject: { module: string; type: string; id: string; title: string; link: string | null }; due: string | null; originalDue: string | null; breached: boolean; clock: ClockState;
}
interface MyAction { id: string; reference: string | null; title: string; sourceModule: string; sourceType: string; sourceId: string; dueOn: string | null; overdue: boolean; priority: string; state: string }
export function useMyTasks() { return useResource((signal) => api<{ items: MyTask[]; now: string; actions?: MyAction[] }>('GET', '/workflow/my-tasks', { signal }), [], ['hse', 'tasks', 'forms']); }
/* where an action's record is */
const actionLink = (a: MyAction) => (a.sourceModule === 'hse-quality' ? `/hse/${a.sourceType === 'incident' ? 'inc' : 'obs'}/${a.sourceId}` : a.sourceModule === 'forms' ? `/forms/${a.sourceId}` : '/');
function ActionRows({ items }: { items: MyAction[] }) {
  const { t, fmt } = useT();
  return (
    <ul className="divide-y divide-line">{items.map((a) => (
      <li key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-2">
        <button type="button" onClick={() => navigate(actionLink(a))} className="min-w-0 flex-1 text-start">
          <span className="block truncate font-medium">{a.reference && <span className="num me-1 text-fg-2" dir="ltr">{a.reference}</span>}{a.title}</span>
          <span className="block truncate text-xs text-fg-2">{(t.hse.capa.priorities as Record<string, string>)[a.priority] ?? a.priority}</span>
        </button>
        {a.dueOn ? <Badge tone={a.overdue ? 'danger' : 'neutral'}>{a.overdue && <AlertTriangle className="me-1 inline size-3" />}{fmt.date(a.dueOn)}</Badge> : <span className="text-2xs text-fg-3">{t.proc.noDeadline}</span>}
      </li>))}</ul>
  );
}

export function TaskRows({ items, now, limit }: { items: MyTask[]; now: string; limit?: number }): ReactNode {
  const { t, lang, fmt } = useT();
  const at = useServerNow(now);
  const go = (x: MyTask) => { if (x.subject.link) navigate(x.subject.link.replace(/^#/, '')); };
  return (
    <ul className="divide-y divide-line">{items.slice(0, limit ?? items.length).map((x) => (
      <li key={x.stageId} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-2">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent-text"><ListChecks className="size-4" /></span>
        <button type="button" onClick={() => go(x)} className="min-w-0 flex-1 text-start">
          <span className="block truncate font-medium">{x.name[lang]}{x.round > 1 && <span className="text-fg-2">{fmt.sep}{fill(t.proc.round, { n: fmt.num(x.round) })}</span>}</span>
          <span className="block truncate text-xs text-fg-2">{x.subject.title}</span>
        </button>
        <ClockBadge c={liveClock({ due: x.due, metAt: null, status: 'open' }, at)} />
      </li>))}</ul>
  );
}

export function MyTasksPage() {
  const { t } = useT();
  const r = useMyTasks();
  return (
    <Shell crumbs={[{ label: t.proc.myTasks }]}>
      <PageHeader title={t.proc.myTasks} sub={t.proc.myTasksSub} />
      <div className="flex flex-col gap-4">
        <Panel flush title={t.proc.myTasks} icon={<ListChecks className="size-4" />}>
          <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={t.proc.none} /> : <TaskRows items={d.items} now={d.now} />}</Loaded>
        </Panel>
        {(r.data?.actions?.length ?? 0) > 0 && <Panel flush title={t.hse.capa.myActions} icon={<ListChecks className="size-4" />}><ActionRows items={r.data!.actions!} /></Panel>}
        <ToRead />
      </div>
    </Shell>
  );
}

/* the nearest open deadline of a run, for the header of a record */
export function nextDeadline(tl: ProcTimeline): ProcDeadline | null {
  return tl.deadlines.filter((d) => d.status === 'open' && d.due).sort((a, b) => Date.parse(a.due!) - Date.parse(b.due!))[0] ?? null;
}

/* safety alerts and lessons sent to the reader that they have not confirmed reading yet (ADR-047 phase 5b) */
function ToRead() {
  const { t, fmt } = useT();
  const l = t.hse.lessons;
  const r = useResource((signal) => api<{ items: { id: string; reference: string | null; kind: 'lesson' | 'alert'; urgency: string; title: string; ackDue: string | null }[] }>('GET', '/hse/lessons/pending', { signal, quiet: true }).catch(() => ({ items: [] })), [], ['hse']);
  if (!r.data?.items.length) return null;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Panel flush title={l.toReadTitle} icon={<ListChecks className="size-4" />}>
      <ul className="divide-y divide-line">{r.data.items.map((x) => (
        <li key={x.id}><a href={`#/hse/lessons/${x.id}`} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface-2/60">
          <span className="num text-xs text-fg-2" dir="ltr">{x.reference}</span><span className="flex-1 font-medium">{x.title}</span><span className="text-2xs text-fg-2">{l.kinds[x.kind]}</span>
          {x.ackDue && <span className={x.ackDue < today ? 'num text-xs font-medium text-danger' : 'num text-xs text-fg-2'}>{fmt.date(x.ackDue)}</span>}
        </a></li>))}</ul>
    </Panel>
  );
}
