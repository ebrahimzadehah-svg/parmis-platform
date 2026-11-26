/* Workflow core (WORKFLOW_ENGINE sections 2 and 4-2): condition evaluation, route resolution and state derivation as
   pure functions, ported from the legacy engine (07-app.js wfxCondOk 32159, wfResolveDef 32209, wfDelegOf 23465,
   wfMayAct 23471, wfDue 23479, wfState 23487) and verified against the golden master tests/characterization/browser/
   golden/11_workflow.json (scenarios A, B, C, G). Recorded deviations (DEVIATION_REGISTER):
     D-70  no stage falls back to the requester: submission is refused, unless the version's explicit policy
           allowSelfWhenNoOther is on (legacy R4a)
     D-71  one approval counts for every group of the stage the person belongs to
     D-72  a delegation is valid at the moment of the action; revoking it later never invalidates past actions
     D-69  time is the server's; the "owner-only" mode (legacy scenario D) is removed
   The engine service (apps/api workflow module) stores the snapshot and actions; this file decides nothing about
   permissions, authority or SoD, which the service checks before an action is accepted. */

/* ---------- conditions (2-2) ---------- */

export type Comparison = 'eq' | 'ne' | 'in' | 'nin' | 'gt' | 'ge' | 'lt' | 'le' | 'between' | 'is_null';
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { field: string; op: Comparison; value?: unknown; threshold?: string };

export type RouteContext = Record<string, string | number | boolean | null | undefined>;

export function evalCondition(c: Condition | null | undefined, ctx: RouteContext, thresholds: Record<string, number> = {}): boolean {
  if (!c) return true;
  if ('all' in c) return c.all.every((x) => evalCondition(x, ctx, thresholds));
  if ('any' in c) return c.any.some((x) => evalCondition(x, ctx, thresholds));
  if ('not' in c) return !evalCondition(c.not, ctx, thresholds);
  /* A threshold that is not set makes the stage run: the safe direction (legacy 32166, kept) */
  let value = c.value;
  if (c.threshold !== undefined) {
    const lim = Number(thresholds[c.threshold]);
    if (!(lim > 0)) return true;
    value = lim;
  }
  const x = ctx[c.field];
  if (c.op === 'is_null') return x === null || x === undefined;
  if (x === null || x === undefined) return false; // null never compares (2-2)
  switch (c.op) {
    case 'eq': return x === value;
    case 'ne': return x !== value;
    case 'in': return Array.isArray(value) && value.includes(x);
    case 'nin': return Array.isArray(value) && !value.includes(x);
    case 'gt': return Number(x) > Number(value);
    case 'ge': return Number(x) >= Number(value);
    case 'lt': return Number(x) < Number(value);
    case 'le': return Number(x) <= Number(value);
    case 'between': { const [lo, hi] = value as [number, number]; return Number(x) >= lo && Number(x) <= hi; }
    default: throw new Error(`unknown comparison ${(c as { op: string }).op}`);
  }
}

/* ---------- definitions and resolution (2-1, 2-3) ---------- */

export type StageKind = 'approve' | 'review' | 'notify';
export type Completion = 'one' | 'all' | { min: number };

export interface StageDef {
  key: string; name: string; kind: StageKind; completion: Completion;
  groups: { label: string; resolver: string }[];
  condition?: Condition | null;
  /* skip when the requester holds one of this stage's roles (legacy sr) */
  skipIfRequesterInRole?: boolean;
  slaDays?: number; requiresAuthority?: boolean; escalateTo?: string | null;
}

export interface DefinitionVersion {
  stages: StageDef[];
  thresholds: Record<string, number>;
  options: { merge: boolean; same: boolean; allowSelfWhenNoOther: boolean };
}

export interface ResolvedGroup { label: string; resolver: string; members: string[]; fallback: boolean; self: boolean }
export interface ResolvedStage {
  key: string; name: string; kind: StageKind; completion: Completion; groups: ResolvedGroup[];
  skipped: null | 'condition' | 'requester-role'; notifyActive: boolean;
  slaDays: number; requiresAuthority: boolean; escalateTo: string | null;
}
export interface ResolvedRoute { error: null | 'no-approver' | 'all-skipped'; errorStage?: string; stages: ResolvedStage[]; options: DefinitionVersion['options'] }

/* participants(resolver) answers who holds a role or matches a resolver now; fallback is the company's workflow
   administrators (legacy wfAdmins). Both are read by the service and passed in. */
export function resolveRoute(def: DefinitionVersion, ctx: RouteContext, requester: string, participants: (resolver: string) => string[], fallback: readonly string[]): ResolvedRoute {
  const stages: ResolvedStage[] = [];
  for (const s of def.stages) {
    const ok = evalCondition(s.condition, ctx, def.thresholds);
    const raw = s.groups.map((g) => [...new Set(participants(g.resolver).filter(Boolean))]);
    const groups: ResolvedGroup[] = s.groups.map((g, i) => ({ label: g.label, resolver: g.resolver, members: raw[i]!.filter((u) => u !== requester), fallback: false, self: false }));
    const base = { key: s.key, name: s.name, kind: s.kind, completion: s.completion, groups, slaDays: s.slaDays ?? 0, requiresAuthority: !!s.requiresAuthority, escalateTo: s.escalateTo ?? null };
    if (s.kind === 'notify') { stages.push({ ...base, skipped: 'condition', notifyActive: ok }); continue; }
    let skipped: ResolvedStage['skipped'] = ok ? null : 'condition';
    if (!skipped && s.skipIfRequesterInRole && raw.some((l) => l.includes(requester))) skipped = 'requester-role';
    stages.push({ ...base, skipped, notifyActive: false });
  }
  const acting = stages.filter((s) => s.kind !== 'notify');
  /* every acting stage skipped because the requester holds its role: the first such stage goes to the fallback */
  if (!acting.some((s) => !s.skipped)) {
    const f = acting.find((s) => s.skipped === 'requester-role');
    if (f) { f.skipped = null; f.groups = [{ label: 'fallback', resolver: 'fallback', members: [], fallback: true, self: false }]; }
  }
  let error: ResolvedRoute['error'] = null; let errorStage: string | undefined;
  for (const s of acting) {
    if (s.skipped) continue;
    for (const g of s.groups) {
      if (!g.members.length) { g.members = fallback.filter((u) => u !== requester); g.fallback = true; }
      if (!g.members.length) {
        if (def.options.allowSelfWhenNoOther) { g.members = [requester]; g.self = true; }
        else if (!error) { error = 'no-approver'; errorStage = s.key; }
      }
    }
  }
  if (!acting.some((s) => !s.skipped)) error = error ?? 'all-skipped';
  return { error, ...(errorStage ? { errorStage } : {}), stages, options: def.options };
}

/* ---------- delegation (2-6) and who may act ---------- */

export interface Delegation { principal: string; delegate: string; from: number; to: number; requestTypes: '*' | readonly string[]; revokedAt?: number | null }

export function delegationFor(delegations: readonly Delegation[], principal: string, actor: string, requestType: string, at: number): Delegation | null {
  for (const d of delegations) {
    if (d.principal !== principal || d.delegate !== actor) continue;
    if (d.revokedAt != null && d.revokedAt <= at) continue; // D-72: only from the revocation onward
    if (at < d.from || at >= d.to) continue;
    if (d.requestTypes !== '*' && !d.requestTypes.includes(requestType)) continue;
    return d;
  }
  return null;
}

export interface MayAct { onBehalfOf: string | null; self: boolean }

export function mayAct(actor: string, g: ResolvedGroup, requester: string, requestType: string, delegations: readonly Delegation[], at: number): MayAct | null {
  if (!actor) return null;
  if (actor === requester) return g.self && g.members.includes(actor) ? { onBehalfOf: null, self: true } : null; // a delegate never acts on their own request
  if (g.members.includes(actor)) return { onBehalfOf: null, self: false };
  for (const u of g.members) if (delegationFor(delegations, u, actor, requestType, at)) return { onBehalfOf: u, self: false };
  return null;
}

/* ---------- deadlines (2-5): working days; the legacy calendar (Friday off) is the default ---------- */

const DAY = 86_400_000;
export function dueAt(since: number, days: number, weekendDays: readonly number[] = [5], holidays: ReadonlySet<string> = new Set()): number | null {
  if (!(days > 0)) return null;
  let t = since, n = 0;
  while (n < days) {
    t += DAY;
    const d = new Date(t);
    if (!weekendDays.includes(d.getUTCDay()) && !holidays.has(d.toISOString().slice(0, 10))) n++;
  }
  return t;
}

/* ---------- state (4-1, 4-2) ---------- */

export type ActionKind = 'approve' | 'review' | 'return' | 'reject' | 'withdraw' | 'override' | 'comment';
export interface ActionRecord { id?: string; stage: string | null; action: ActionKind; actor: string; at: number }

export interface Counted { action: ActionRecord; groups: number[]; onBehalfOf: string | null; merged: boolean }
export type StageState =
  | { key: string; state: 'skipped' }
  | { key: string; state: 'overridden'; action: ActionRecord }
  | { key: string; state: 'approved'; approvals: Counted[]; at: number }
  | { key: string; state: 'active'; approvals: Counted[]; since: number; due: number | null }
  | { key: string; state: 'returned' | 'rejected'; action: ActionRecord };

export type RequestState =
  | { status: 'withdrawn'; action: ActionRecord; stages: StageState[] }
  | { status: 'returned' | 'rejected'; stage: string; action: ActionRecord; stages: StageState[] }
  | { status: 'in_progress'; stage: string; since: number; due: number | null; approvals: Counted[]; stages: StageState[] }
  | { status: 'approved'; at: number; stages: StageState[] };

export interface DeriveInput {
  route: ResolvedRoute; requester: string; requestType: string; submittedAt: number;
  actions: readonly ActionRecord[];
  delegations?: readonly Delegation[];
  /* who may skip a stage: decided by the service (permission, never the requester); here only applied */
  canOverride?: (actor: string) => boolean;
  weekendDays?: readonly number[]; holidays?: ReadonlySet<string>;
}

export function deriveState(i: DeriveInput): RequestState {
  const A = [...i.actions].sort((p, q) => p.at - q.at);
  const dl = i.delegations ?? [];
  const wd = A.find((a) => a.action === 'withdraw' && a.actor === i.requester);
  if (wd) return { status: 'withdrawn', action: wd, stages: [] };
  let t = i.submittedAt;
  const out: StageState[] = [];
  const stages = i.route.stages;
  for (let idx = 0; idx < stages.length; idx++) {
    const s = stages[idx]!;
    if (s.skipped) { out.push({ key: s.key, state: 'skipped' }); continue; }
    const mine = A.filter((a) => a.stage === s.key);
    /* D-71: every group of this stage the actor may act for */
    const valid = (a: ActionRecord) => {
      const groups: number[] = []; let ob: string | null = null;
      s.groups.forEach((g, gi) => { const m = mayAct(a.actor, g, i.requester, i.requestType, dl, a.at); if (m) { groups.push(gi); if (ob === null) ob = m.onBehalfOf; } });
      return groups.length ? { groups, onBehalfOf: ob } : null;
    };
    const bad = mine.find((a) => (a.action === 'reject' || a.action === 'return') && valid(a));
    if (bad) {
      const st = bad.action === 'reject' ? 'rejected' : 'returned';
      out.push({ key: s.key, state: st, action: bad });
      return { status: st, stage: s.key, action: bad, stages: out };
    }
    const ov = mine.find((a) => a.action === 'override' && (i.canOverride?.(a.actor) ?? false));
    if (ov) { t = ov.at; out.push({ key: s.key, state: 'overridden', action: ov }); continue; }
    let oks: Counted[] = [];
    for (const a of mine.filter((x) => x.action === 'approve')) { const v = valid(a); if (v) oks.push({ action: a, ...v, merged: false }); }
    if (i.route.options.merge) {
      const prev = new Set(stages.slice(0, idx).map((x) => x.key));
      for (const a of A.filter((x) => x.action === 'approve' && x.stage !== null && prev.has(x.stage))) {
        const v = valid(a);
        if (v && !oks.some((o) => o.action.actor === a.actor)) oks.push({ action: a, ...v, merged: true });
      }
    }
    if (!i.route.options.same) {
      const used = new Set(out.flatMap((x) => (x.state === 'approved' ? x.approvals.map((o) => o.action.actor) : [])));
      oks = oks.filter((o) => !used.has(o.action.actor));
    }
    const c = s.completion;
    const done = c === 'all' ? s.groups.every((_g, gi) => oks.some((o) => o.groups.includes(gi)))
      : typeof c === 'object' ? new Set(oks.map((o) => o.action.actor)).size >= (c.min || 1)
      : oks.length > 0;
    if (!done) {
      const due = dueAt(t, s.slaDays, i.weekendDays, i.holidays);
      out.push({ key: s.key, state: 'active', approvals: oks, since: t, due });
      return { status: 'in_progress', stage: s.key, since: t, due, approvals: oks, stages: out };
    }
    t = Math.max(t, ...oks.map((o) => o.action.at));
    out.push({ key: s.key, state: 'approved', approvals: oks, at: t });
  }
  return { status: 'approved', at: t, stages: out };
}

/* Has anyone approved anything yet? (withdraw is allowed only before the first approval, 2-4) */
export const hasApproval = (actions: readonly ActionRecord[]) => actions.some((a) => a.action === 'approve' || a.action === 'override');
