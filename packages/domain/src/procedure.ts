/* Procedures (ADR-047 phase 2; docs/architecture/PROCEDURE_ENGINE_ARCHITECTURE.md). A procedure version is a graph of
   nodes and edges: people's stages (task, data collection, investigation, approval, verification, closure, document,
   external report) and automatic ones (start, decision on the run's data, parallel split, join, notification,
   escalation, end). This file checks a graph before it is published and moves a run along it, as pure functions:
   the service stores the state, checks who may act and turns the effects into tasks, deadlines and notifications.
   An external report is only ever prepared here: a person submits it. */
import type { DeadlineKind, DeadlineRule } from './calendar';
import { evalCondition, type Condition, type RouteContext } from './workflow';

export const NODE_KINDS = ['start', 'task', 'data', 'investigation', 'approval', 'decision', 'parallel', 'join', 'notify', 'escalate', 'document', 'external-report', 'verification', 'closure', 'end'] as const;
export type NodeKind = (typeof NODE_KINDS)[number];
/* the kinds that pass by themselves; every other kind waits for a person */
export const AUTOMATIC: readonly NodeKind[] = ['start', 'decision', 'parallel', 'join', 'notify', 'escalate', 'end'];
export const isHuman = (k: NodeKind) => !AUTOMATIC.includes(k);

export type Text = { fa: string; en: string; fr: string };
export interface LadderStep {
  /* when: a share of the time between the start of the stage and its deadline, or minutes after the deadline */
  at: { fraction: number } | { afterDueMinutes: number };
  kind: 'reminder' | 'warning' | 'breach' | 'escalation';
  /* who hears of it: the stage's people ("responsible"), roles ("role:hse-manager"), or the run's fields ("field:leader") */
  to: string[];
}
export interface StageDeadline extends DeadlineRule { kind: DeadlineKind; ladder?: LadderStep[] }
export interface ProcNode {
  id: string; kind: NodeKind; name: Text; description?: Text;
  /* who does it: "role:<key>", "field:<key>" (a person named in the run), "user:<id>" */
  responsible?: string[];
  deadline?: StageDeadline | null;
  /* what must be there before it is done: fields of the run, named deliverables, at least this many files */
  required?: { fields?: string[]; deliverables?: string[]; attachments?: number };
  /* the stage runs only when this holds on the run's data; otherwise it is skipped */
  condition?: Condition | null;
  /* for approvals: one of the people or all of them */
  completion?: 'one' | 'all';
  /* the profile control (packages/shared profiles.ts) this stage carries out; such a stage cannot be removed */
  control?: string | null;
  /* how many times a return may bring the run back here */
  maxRounds?: number;
}
export interface ProcEdge { from: string; to: string; when?: Condition | null; kind?: 'next' | 'return' | 'reject' }
export interface ProcedureGraph { nodes: ProcNode[]; edges: ProcEdge[] }

/* ---------------------------------------------------------------- checks before publication */

export type GraphIssue = { path: string; code: 'start' | 'end' | 'duplicate' | 'unknown-node' | 'unreachable' | 'dead-end' | 'no-responsible' | 'loop' | 'parallel' | 'join' | 'decision' | 'deadline' | 'mandatory-control' | 'end-out' | 'ladder' };
export function checkProcedure(g: ProcedureGraph, mandatoryControls: readonly string[] = []): GraphIssue[] {
  const out: GraphIssue[] = [];
  const ids = new Map<string, ProcNode>();
  g.nodes.forEach((n, i) => { if (ids.has(n.id)) out.push({ path: `nodes.${i}.id`, code: 'duplicate' }); ids.set(n.id, n); });
  const starts = g.nodes.filter((n) => n.kind === 'start');
  if (starts.length !== 1) out.push({ path: 'nodes', code: 'start' });
  if (!g.nodes.some((n) => n.kind === 'end')) out.push({ path: 'nodes', code: 'end' });
  g.edges.forEach((e, i) => { if (!ids.has(e.from) || !ids.has(e.to)) out.push({ path: `edges.${i}`, code: 'unknown-node' }); });
  const edges = g.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const outOf = (id: string) => edges.filter((e) => e.from === id);
  const into = (id: string) => edges.filter((e) => e.to === id && (e.kind ?? 'next') === 'next');

  g.nodes.forEach((n, i) => {
    const outs = outOf(n.id);
    if (n.kind === 'end') { if (outs.length) out.push({ path: `nodes.${i}`, code: 'end-out' }); }
    else if (!outs.some((e) => (e.kind ?? 'next') === 'next')) out.push({ path: `nodes.${i}`, code: 'dead-end' });
    if (isHuman(n.kind) && !(n.responsible ?? []).length) out.push({ path: `nodes.${i}.responsible`, code: 'no-responsible' });
    if (n.kind === 'parallel' && outs.filter((e) => (e.kind ?? 'next') === 'next').length < 2) out.push({ path: `nodes.${i}`, code: 'parallel' });
    if (n.kind === 'join' && into(n.id).length < 2) out.push({ path: `nodes.${i}`, code: 'join' });
    if (n.kind === 'decision') {
      const nexts = outs.filter((e) => (e.kind ?? 'next') === 'next');
      if (nexts.length < 2 || nexts.filter((e) => !e.when).length !== 1) out.push({ path: `nodes.${i}`, code: 'decision' });
    }
    if (n.deadline) {
      if (!(n.deadline.amount > 0)) out.push({ path: `nodes.${i}.deadline`, code: 'deadline' });
      (n.deadline.ladder ?? []).forEach((s, j) => {
        const ok = 'fraction' in s.at ? s.at.fraction > 0 && s.at.fraction <= 1 : s.at.afterDueMinutes >= 0;
        if (!ok || !s.to.length) out.push({ path: `nodes.${i}.deadline.ladder.${j}`, code: 'ladder' });
      });
    }
  });

  /* every stage can be reached from the start */
  const seen = new Set<string>();
  const walk = (id: string) => { if (seen.has(id)) return; seen.add(id); for (const e of outOf(id)) walk(e.to); };
  if (starts[0]) walk(starts[0].id);
  g.nodes.forEach((n, i) => { if (starts.length === 1 && !seen.has(n.id)) out.push({ path: `nodes.${i}`, code: 'unreachable' }); });

  /* a loop only through a return edge, and back to a stage that limits its rounds */
  const forward = edges.filter((e) => (e.kind ?? 'next') !== 'return');
  const state = new Map<string, 1 | 2>();
  let cyclic = false;
  const dfs = (id: string) => { state.set(id, 1); for (const e of forward.filter((x) => x.from === id)) { const s = state.get(e.to); if (s === 1) cyclic = true; else if (!s) dfs(e.to); } state.set(id, 2); };
  for (const n of g.nodes) if (!state.get(n.id)) dfs(n.id);
  if (cyclic) out.push({ path: 'edges', code: 'loop' });
  edges.forEach((e, i) => { if (e.kind === 'return' && !(Number(ids.get(e.to)?.maxRounds) > 0)) out.push({ path: `edges.${i}`, code: 'loop' }); });

  /* the controls a profile makes mandatory stay in the procedure */
  for (const c of mandatoryControls) if (!g.nodes.some((n) => n.control === c)) out.push({ path: `controls.${c}`, code: 'mandatory-control' });
  return out;
}

/* ---------------------------------------------------------------- running */

export type StageStatus = 'waiting' | 'active' | 'done' | 'skipped' | 'rejected';
export interface RunStage { status: StageStatus; round: number; activatedAt?: number | null; doneAt?: number | null; outcome?: string | null }
export interface RunState { status: 'active' | 'completed' | 'cancelled'; stages: Record<string, RunStage> }
export type Effect =
  | { type: 'activated'; node: string; round: number }
  | { type: 'skipped'; node: string }
  | { type: 'passed'; node: string }
  | { type: 'notify'; node: string }
  | { type: 'escalate'; node: string }
  | { type: 'reset'; node: string }
  | { type: 'run-completed' };
export class ProcedureError extends Error { constructor(public code: 'not-active' | 'unknown-node' | 'rounds' | 'outcome' | 'run-closed', m: string) { super(m); } }

const clone = (s: RunState): RunState => ({ status: s.status, stages: Object.fromEntries(Object.entries(s.stages).map(([k, v]) => [k, { ...v }])) });

class Mover {
  effects: Effect[] = [];
  constructor(private g: ProcedureGraph, public s: RunState, private ctx: RouteContext, private now: number) {}
  node(id: string) { const n = this.g.nodes.find((x) => x.id === id); if (!n) throw new ProcedureError('unknown-node', id); return n; }
  st(id: string): RunStage { return (this.s.stages[id] ??= { status: 'waiting', round: 0 }); }

  activate(id: string, depth = 0): void {
    if (depth > 200) throw new ProcedureError('rounds', 'the procedure runs in circles');
    const n = this.node(id); const st = this.st(id);
    if (n.kind === 'join') {
      const preds = this.g.edges.filter((e) => e.to === id && (e.kind ?? 'next') === 'next').map((e) => this.st(e.from).status);
      if (!preds.every((p) => p === 'done' || p === 'skipped')) { st.status = 'waiting'; return; }
    }
    if (n.condition && !evalCondition(n.condition, this.ctx)) {
      Object.assign(st, { status: 'skipped', doneAt: this.now });
      this.effects.push({ type: 'skipped', node: id });
      return this.follow(id, 'next', depth);
    }
    if (isHuman(n.kind)) {
      if (n.maxRounds && st.round >= n.maxRounds) throw new ProcedureError('rounds', `${id} has been returned too many times`);
      Object.assign(st, { status: 'active', round: st.round + 1, activatedAt: this.now, doneAt: null, outcome: null });
      this.effects.push({ type: 'activated', node: id, round: st.round });
      return;
    }
    Object.assign(st, { status: 'done', round: st.round + 1, activatedAt: this.now, doneAt: this.now });
    if (n.kind === 'notify') this.effects.push({ type: 'notify', node: id });
    if (n.kind === 'escalate') this.effects.push({ type: 'escalate', node: id });
    this.effects.push({ type: 'passed', node: id });
    if (n.kind === 'end') return this.checkDone();
    this.follow(id, 'next', depth);
  }

  follow(id: string, kind: 'next' | 'return' | 'reject', depth: number): void {
    const n = this.node(id);
    const outs = this.g.edges.filter((e) => e.from === id && (e.kind ?? 'next') === kind);
    let targets: ProcEdge[];
    if (n.kind === 'decision') {
      const hit = outs.find((e) => e.when && evalCondition(e.when, this.ctx)) ?? outs.find((e) => !e.when);
      targets = hit ? [hit] : [];
    } else targets = outs.filter((e) => evalCondition(e.when, this.ctx));
    if (kind === 'return') for (const e of targets) this.resetAfter(e.to);
    for (const e of targets) this.activate(e.to, depth + 1);
    this.checkDone();
  }

  /* a return to an earlier stage puts what came after it back to waiting, so joins wait for the new round */
  resetAfter(target: string): void {
    const seen = new Set<string>([target]);
    const stack = [target];
    while (stack.length) {
      const id = stack.pop()!;
      for (const e of this.g.edges.filter((x) => x.from === id && (x.kind ?? 'next') === 'next')) {
        if (seen.has(e.to)) continue; seen.add(e.to); stack.push(e.to);
        const st = this.st(e.to);
        if (st.status !== 'waiting') { st.status = 'waiting'; this.effects.push({ type: 'reset', node: e.to }); }
      }
    }
  }

  checkDone(): void {
    if (this.s.status !== 'active') return;
    const ended = this.g.nodes.some((n) => n.kind === 'end' && this.st(n.id).status === 'done');
    const open = Object.values(this.s.stages).some((x) => x.status === 'active');
    if (ended && !open) { this.s.status = 'completed'; this.effects.push({ type: 'run-completed' }); }
  }
}

export function startRun(g: ProcedureGraph, ctx: RouteContext, now: number): { state: RunState; effects: Effect[] } {
  const start = g.nodes.find((n) => n.kind === 'start');
  if (!start) throw new ProcedureError('unknown-node', 'start');
  const m = new Mover(g, { status: 'active', stages: {} }, ctx, now);
  m.activate(start.id);
  return { state: m.s, effects: m.effects };
}

/* a person finishes a stage: done (approved), rejected or returned; the run moves on */
export function completeStage(g: ProcedureGraph, state: RunState, nodeId: string, outcome: 'done' | 'rejected' | 'returned', ctx: RouteContext, now: number): { state: RunState; effects: Effect[] } {
  if (state.status !== 'active') throw new ProcedureError('run-closed', 'the run is closed');
  const m = new Mover(g, clone(state), ctx, now);
  const n = m.node(nodeId); const st = m.st(nodeId);
  if (st.status !== 'active') throw new ProcedureError('not-active', `${nodeId} is not active`);
  const kind = outcome === 'done' ? 'next' : outcome === 'rejected' ? 'reject' : 'return';
  if (kind !== 'next' && !g.edges.some((e) => e.from === nodeId && e.kind === kind)) throw new ProcedureError('outcome', `${n.id} cannot be ${outcome}`);
  Object.assign(st, { status: outcome === 'rejected' ? 'rejected' : 'done', doneAt: now, outcome });
  m.follow(nodeId, kind, 0);
  return { state: m.s, effects: m.effects };
}

/* a closed or advanced run goes back to a stage (a reopened case, new evidence): what came after it waits again */
export function reopenAt(g: ProcedureGraph, state: RunState, nodeId: string, ctx: RouteContext, now: number): { state: RunState; effects: Effect[] } {
  const m = new Mover(g, { ...clone(state), status: 'active' }, ctx, now);
  m.node(nodeId);
  for (const [k, v] of Object.entries(m.s.stages)) if (v.status === 'active' && k !== nodeId) { v.status = 'waiting'; m.effects.push({ type: 'reset', node: k }); }
  m.resetAfter(nodeId);
  for (const n of g.nodes.filter((x) => x.kind === 'end')) m.st(n.id).status = 'waiting';
  m.activate(nodeId);
  return { state: m.s, effects: m.effects };
}

/* the data of the run changed (a reclassification): stages not yet reached are judged again when they come; active
   ones stay, and the service evaluates added requirements (for example a now high-potential event) */
export const activeStages = (s: RunState) => Object.entries(s.stages).filter(([, x]) => x.status === 'active').map(([k]) => k);

/* when each step of a ladder is due */
export function ladderTimes(start: number, due: number, steps: readonly LadderStep[]): { index: number; at: number; step: LadderStep }[] {
  return steps.map((step, index) => ({ index, step, at: 'fraction' in step.at ? Math.round(start + (due - start) * step.at.fraction) : due + step.at.afterDueMinutes * 60_000 })).sort((a, b) => a.at - b.at);
}
