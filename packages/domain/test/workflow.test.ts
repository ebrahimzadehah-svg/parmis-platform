/* Golden master for the workflow core (ADR-002; WORKFLOW_ENGINE 12): the legacy scenario
   tests/characterization/browser/11_workflow.js, translated input by input, must give the recorded output
   (golden/11_workflow.json) for scenarios A, B, C and G. Recorded exceptions: R4a (D-70) and scenario D (owner-only,
   removed). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  deriveState, dueAt, evalCondition, resolveRoute,
  type ActionRecord, type Condition, type Delegation, type DefinitionVersion, type RequestState, type ResolvedRoute, type StageDef,
} from '../src/workflow';

const golden = JSON.parse(readFileSync(resolve(__dirname, '../../../tests/characterization/browser/golden/11_workflow.json'), 'utf8'));
const H = 3600e3, DAY = 86_400_000, T0 = Date.UTC(2026, 0, 5, 8), T2 = T0 + 48 * H;

/* ---- the legacy access list and role lookup (wfRoleUsers, wfAdmins) ---- */
const acl = { ownerIds: ['gmOwn'], admins: ['gmAdm'], people: { gmCeo: 'ceo', gmFin: 'ceo' } as Record<string, string>,
  wfr: { gmP: { sup: ['gmSup'], pm: ['gmPm'] } as Record<string, string[]>, _c: { pc: ['gmPc'], fin: ['gmFin'], wh: ['gmObs'] } as Record<string, string[]> } };
type Acl = typeof acl;
const roleUsers = (a: Acl, pid: string) => (role: string) => {
  const pr = (a.wfr as Record<string, Record<string, string[]>>)[pid]?.[role] ?? []; if (pr.length) return pr;
  const cr = a.wfr._c[role] ?? []; if (cr.length) return cr;
  if (role === 'ceo') { const j = Object.keys(a.people).filter((id) => a.people[id] === 'ceo'); return j.length ? j : [...a.ownerIds]; }
  return [];
};
const admins = (a: Acl) => [...new Set([...a.ownerIds, ...a.admins])];

/* ---- legacy definition -> new definition ---- */
const amt = (th: string): Condition => ({ field: 'amount', op: 'ge', threshold: th });
const st = (key: string, completion: StageDef['completion'], roles: string[], extra: Partial<StageDef> = {}): StageDef =>
  ({ key, name: key.toUpperCase(), kind: 'approve', completion, groups: roles.map((r) => ({ label: r, resolver: r })), ...extra });
const def: DefinitionVersion = {
  thresholds: { A: 1000, B: 5000 }, options: { merge: true, same: true, allowSelfWhenNoOther: false },
  stages: [
    st('s1', 'one', ['sup'], { slaDays: 2, skipIfRequesterInRole: true }),
    st('s2', 'one', ['pm'], { slaDays: 2 }),
    st('s3', 'all', ['pc', 'fin'], { slaDays: 3, condition: amt('A'), escalateTo: 'pm' }),
    st('s4', 'one', ['ceo'], { slaDays: 3, condition: amt('B') }),
    { key: 'n1', name: 'N1', kind: 'notify', completion: 'one', groups: [{ label: 'wh', resolver: 'wh' }] },
  ],
};
const one: DefinitionVersion = { thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false }, stages: [st('a', 'one', ['pm'])] };

/* ---- encoders: the same strings the legacy harness printed ---- */
const mode = (c: StageDef['completion']) => (typeof c === 'object' ? 'min' : c);
const enc = (R: ResolvedRoute) => [R.error ? 1 : 0, ...R.stages.map((s) =>
  `${s.key}:${s.kind === 'notify' ? (s.notifyActive ? 'N' : 'n') : s.skipped ? (s.skipped === 'requester-role' ? 'R' : '-') : mode(s.completion)}:`
  + s.groups.map((g) => g.members.join('+') + (g.fallback ? '*' : '') + (g.self ? '!' : '')).join('|'))];
const CODE = { in_progress: 'sub', approved: 'ok', returned: 'ret', rejected: 'rej', withdrawn: 'wd' } as const;
const SCODE = { skipped: 'skip', overridden: 'ovr', approved: 'ok', active: 'act', returned: 'ret', rejected: 'rej' } as const;
function encState(W: RequestState, submittedAt: number): unknown[] {
  const o: unknown[] = [CODE[W.status]];
  if (W.status === 'in_progress') o.push(W.stage, (W.since - submittedAt) / H, W.due ? (W.due - W.since) / DAY : null, W.approvals.length);
  else if (W.status === 'returned' || W.status === 'rejected') o.push(W.stage);
  if (W.status === 'approved') o.push((W.at - submittedAt) / H);
  if ('action' in W) o.push(W.action.actor);
  o.push(W.stages.map((x) => SCODE[x.state] + ('approvals' in x ? `(${x.approvals.map((k) => k.action.actor + (k.onBehalfOf ? `>${k.onBehalfOf}` : '') + (k.merged ? '~' : '')).join(',')})` : '')).join(' '));
  return o;
}

/* ---- legacy actions (sid, round, by, stage, code, hours) ---- */
type Legacy = { rd: number; by: string; st: string; a: string; at: number };
const KIND = { ok: 'approve', rej: 'reject', ret: 'return', wd: 'withdraw', ovr: 'override' } as const;
const act = (rd: number, by: string, stg: string, a: keyof typeof KIND, h: number, base = T0): Legacy => ({ rd, by, st: stg, a, at: base + h * H });
const delegations: Delegation[] = [
  { principal: 'gmSup', delegate: 'gmDel', from: Date.UTC(2026, 0, 5), to: Date.UTC(2026, 0, 7), requestTypes: ['gmT'] },
  { principal: 'gmPm', delegate: 'gmDel', from: Date.UTC(2026, 0, 5), to: Date.UTC(2026, 1, 1), requestTypes: ['pr'] },
  { principal: 'gmCeo', delegate: 'gmDel', from: Date.UTC(2026, 0, 1), to: Date.UTC(2027, 0, 1), requestTypes: '*', revokedAt: 0 },
];
function run(route: ResolvedRoute, round: number, submittedAt: number, L: Legacy[]) {
  const actions: ActionRecord[] = L.filter((a) => a.rd === round).map((a) => ({ stage: a.st || null, action: KIND[a.a as keyof typeof KIND], actor: a.by, at: a.at }));
  return encState(deriveState({ route, requester: 'gmReq', requestType: 'gmT', submittedAt, actions, delegations, canOverride: (u) => admins(acl).includes(u) }), submittedAt);
}

describe('workflow golden master (11_workflow)', () => {
  it('A: route resolution with thresholds, requester-role skip, fallback', () => {
    const R = (amount: number, req: string) => enc(resolveRoute(def, { amount, project_id: 'gmP' }, req, roleUsers(acl, 'gmP'), admins(acl)));
    expect(R(500, 'gmReq')).toEqual(golden.A.R1);
    expect(R(1000, 'gmSup')).toEqual(golden.A.R2);
    expect(R(5000, 'gmPm')).toEqual(golden.A.R3);
    const lonely = { ownerIds: ['gmReq'], admins: [], people: {}, wfr: { _c: {} } } as unknown as Acl;
    /* R4a, recorded exception D-70: no fallback to the requester; refused unless the explicit policy is on */
    const r4a = resolveRoute(one, { amount: 10 }, 'gmReq', roleUsers(lonely, 'gmP'), admins(lonely));
    expect(r4a.error).toBe('no-approver');
    expect(enc(resolveRoute({ ...one, options: { ...one.options, allowSelfWhenNoOther: true } }, { amount: 10 }, 'gmReq', roleUsers(lonely, 'gmP'), admins(lonely)))).toEqual(golden.A.R4a);
    expect(enc(resolveRoute(one, { amount: 10 }, 'gmReq', roleUsers(lonely, 'gmP'), admins(lonely)))).toEqual(golden.A.R4b);
  });

  const route = resolveRoute(def, { amount: 5000, project_id: 'gmP' }, 'gmReq', roleUsers(acl, 'gmP'), admins(acl));
  const a1 = act(1, 'gmReq', 's1', 'ok', 1), a2 = act(1, 'gmX', 's1', 'rej', 1), a3 = act(1, 'gmDel', 's1', 'ok', 2);

  it('B: state with self-approval ignored, outsider ignored, delegation at action time, return, reject, withdraw', () => {
    const B = {
      E0: run(route, 1, T0, []), E1: run(route, 1, T0, [a1, a2]), E2: run(route, 1, T0, [a1, a2, a3]),
      E3: run(route, 1, T0, [a1, a2, act(1, 'gmDel', 's1', 'ok', 72)]),
      E4: run(route, 1, T0, [a1, a2, a3, act(1, 'gmPm', 's2', 'ret', 3)]),
      E5: run(route, 1, T0, [a1, a2, a3, act(1, 'gmPm', 's2', 'rej', 3)]),
      E6: run(route, 1, T0, [a1, a2, a3, act(1, 'gmReq', '', 'wd', 3)]),
      E6b: run(route, 1, T0, [a1, a2, a3, act(1, 'gmX', '', 'wd', 3)]),
    };
    expect(B).toEqual(golden.B);
  });

  it('C: second round, merge, same, override (admin only)', () => {
    const b0 = act(1, 'gmSup', 's1', 'ok', 1, T2), b1 = act(2, 'gmSup', 's1', 'ok', 1, T2), b2 = act(2, 'gmPm', 's2', 'ok', 2, T2),
      b3 = act(2, 'gmPc', 's3', 'ok', 3, T2), b4 = act(2, 'gmFin', 's3', 'ok', 4, T2), b5 = act(2, 'gmX', 's4', 'ovr', 5, T2), b6 = act(2, 'gmAdm', 's4', 'ovr', 6, T2);
    const noSame = { ...route, options: { ...route.options, same: false } }, noMerge = { ...route, options: { ...route.options, merge: false } };
    const C = {
      F0: run(route, 2, T2, [b0]), F1: run(route, 2, T2, [b0, b1, b2, b3]), F2: run(route, 2, T2, [b1, b2, b3, b4]),
      F3: run(noSame, 2, T2, [b1, b2, b3, b4]), F4: run(noMerge, 2, T2, [b1, b2, b3, b4]),
      F5a: run(noSame, 2, T2, [b1, b2, b3, b4, b5]), F5b: run(noSame, 2, T2, [b1, b2, b3, b4, b5, b6]),
    };
    expect(C).toEqual(golden.C);
  });

  it('G: quorum counts distinct people', () => {
    const quorum: ResolvedRoute = { error: null, options: def.options, stages: [{
      key: 'm1', name: 'M', kind: 'approve', completion: { min: 2 }, skipped: null, notifyActive: false, slaDays: 0, requiresAuthority: false, escalateTo: null,
      groups: [{ label: 'x', resolver: '', members: ['gmA', 'gmB', 'gmC'], fallback: false, self: false }],
    }] };
    const m1 = act(1, 'gmA', 'm1', 'ok', 1), m2 = act(1, 'gmA', 'm1', 'ok', 2), m3 = act(1, 'gmB', 'm1', 'ok', 3);
    expect({ G0: run(quorum, 1, T0, [m1, m2]), G1: run(quorum, 1, T0, [m1, m2, m3]) }).toEqual(golden.G);
  });
});

describe('workflow core: target behaviour beyond the legacy', () => {
  it('D-71: one approval counts for every group the person belongs to', () => {
    const r: ResolvedRoute = { error: null, options: { merge: true, same: true, allowSelfWhenNoOther: false }, stages: [{
      key: 'x', name: 'X', kind: 'approve', completion: 'all', skipped: null, notifyActive: false, slaDays: 0, requiresAuthority: false, escalateTo: null,
      groups: [{ label: 'a', resolver: 'a', members: ['u1', 'u2'], fallback: false, self: false }, { label: 'b', resolver: 'b', members: ['u1'], fallback: false, self: false }],
    }] };
    expect(deriveState({ route: r, requester: 'req', requestType: 't', submittedAt: T0, actions: [{ stage: 'x', action: 'approve', actor: 'u1', at: T0 + 1 }] }).status).toBe('approved');
  });
  it('D-72: revoking a delegation keeps actions taken before it', () => {
    const r = resolveRoute({ ...one, options: { ...one.options } }, {}, 'req', () => ['boss'], []);
    const d: Delegation = { principal: 'boss', delegate: 'dep', from: T0 - DAY, to: T0 + 10 * DAY, requestTypes: '*', revokedAt: T0 + 5 * H };
    const before = deriveState({ route: r, requester: 'req', requestType: 't', submittedAt: T0, actions: [{ stage: 'a', action: 'approve', actor: 'dep', at: T0 + H }], delegations: [d] });
    const after = deriveState({ route: r, requester: 'req', requestType: 't', submittedAt: T0, actions: [{ stage: 'a', action: 'approve', actor: 'dep', at: T0 + 6 * H }], delegations: [d] });
    expect(before.status).toBe('approved');
    expect(after.status).toBe('in_progress');
  });
  it('conditions: null never compares, unknown thresholds run the stage, combinators', () => {
    expect(evalCondition({ field: 'project_id', op: 'eq', value: null }, { project_id: null })).toBe(false);
    expect(evalCondition({ field: 'project_id', op: 'is_null' }, {})).toBe(true);
    expect(evalCondition({ field: 'amount', op: 'ge', threshold: 'C' }, { amount: 1 }, {})).toBe(true);
    expect(evalCondition({ all: [{ field: 'amount', op: 'between', value: [10, 20] }, { not: { field: 'source', op: 'in', value: ['sc'] } }] }, { amount: 15, source: 'po' })).toBe(true);
    expect(evalCondition({ any: [{ field: 'amount', op: 'gt', value: 100 }, { field: 'currency', op: 'ne', value: 'IRR' }] }, { amount: 5, currency: 'IRR' })).toBe(false);
  });
  it('deadlines skip weekend days and holidays', () => {
    expect(((dueAt(T0, 2) ?? 0) - T0) / DAY).toBe(2);
    expect(((dueAt(T0, 2, [5], new Set(['2026-01-06'])) ?? 0) - T0) / DAY).toBe(3);
    expect(dueAt(T0, 0)).toBeNull();
  });
});
