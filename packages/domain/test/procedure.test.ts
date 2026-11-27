import { describe, expect, it } from 'vitest';
import { HSE_PROCEDURE_CONTROLS, activeStages, reopenAt, checkProcedure, completeStage, hseIncidentProcedure, ladderTimes, startRun, type ProcedureGraph, type RunState } from '../src';

const name = { en: 'x', fr: 'x', fa: 'x' };
const minimal = (): ProcedureGraph => ({
  nodes: [{ id: 's', kind: 'start', name }, { id: 'a', kind: 'task', name, responsible: ['role:x'] }, { id: 'e', kind: 'end', name }],
  edges: [{ from: 's', to: 'a' }, { from: 'a', to: 'e' }],
});

describe('checking a procedure before it is published', () => {
  it('accepts a sound graph and every starter incident procedure, with the mandatory controls', () => {
    expect(checkProcedure(minimal())).toEqual([]);
    for (const p of ['essentials', 'professional', 'enterprise'] as const) expect(checkProcedure(hseIncidentProcedure(p), HSE_PROCEDURE_CONTROLS)).toEqual([]);
  });
  it('refuses an unreachable stage, a stage without anyone responsible, a dead end and a missing end', () => {
    const g = minimal();
    g.nodes.push({ id: 'lost', kind: 'task', name });
    const codes = checkProcedure(g).map((i) => i.code);
    expect(codes).toContain('unreachable'); expect(codes).toContain('no-responsible'); expect(codes).toContain('dead-end');
    expect(checkProcedure({ nodes: [{ id: 's', kind: 'start', name }], edges: [] }).map((i) => i.code)).toContain('end');
  });
  it('refuses a loop that is not a limited return, and a removed mandatory control', () => {
    const g = minimal(); g.edges.push({ from: 'a', to: 'a' });
    expect(checkProcedure(g).map((i) => i.code)).toContain('loop');
    const r = minimal(); r.edges.push({ from: 'a', to: 'a', kind: 'return' });
    expect(checkProcedure(r).map((i) => i.code)).toContain('loop');
    const p = hseIncidentProcedure('essentials'); p.nodes = p.nodes.map((n) => (n.id === 'review' ? { ...n, control: null } : n));
    expect(checkProcedure(p, HSE_PROCEDURE_CONTROLS).map((i) => i.path)).toContain('controls.hse.hipo-escalation');
  });
  it('a decision needs one default way out; a parallel split two branches; a join two arrivals', () => {
    const g: ProcedureGraph = { nodes: [{ id: 's', kind: 'start', name }, { id: 'd', kind: 'decision', name }, { id: 'p', kind: 'parallel', name }, { id: 'j', kind: 'join', name }, { id: 'e', kind: 'end', name }],
      edges: [{ from: 's', to: 'd' }, { from: 'd', to: 'p', when: { field: 'x', op: 'eq', value: 1 } }, { from: 'p', to: 'j' }, { from: 'j', to: 'e' }] };
    expect(checkProcedure(g).map((i) => i.code).sort()).toEqual(['decision', 'join', 'parallel']);
  });
});

describe('running the incident procedure', () => {
  const g = hseIncidentProcedure('professional');
  const minor = { investigationRequired: false, formal: false, reviewRequired: false, highPotential: false, category: 4, processSafety: false, hasActions: false };
  const run = (ctx: Record<string, unknown>) => {
    let r = startRun(g, ctx as never, 0);
    const step = (id: string, outcome: 'done' | 'rejected' | 'returned' = 'done') => { r = completeStage(g, r.state, id, outcome, ctx as never, 1); return r; };
    return { get: () => r, step };
  };
  it('a first-aid case skips the investigation stages but still verifies containment and assesses reporting', () => {
    const x = run(minor);
    expect(activeStages(x.get().state)).toEqual(['flash']);
    x.step('flash'); x.step('assess');
    expect(activeStages(x.get().state).sort()).toEqual(['contain', 'regulatory']);
    expect(x.get().state.stages.prelim!.status).toBe('skipped');
    x.step('contain');
    expect(activeStages(x.get().state)).toEqual(['regulatory']);
    x.step('regulatory');
    expect(x.get().state.stages.formal!.status).toBe('skipped');
    expect(x.get().state.stages.rca!.status).toBe('skipped');
    expect(x.get().state.stages.capa!.status).toBe('skipped');
    expect(activeStages(x.get().state)).toEqual(['closure']);
    x.step('closure');
    expect(x.get().state.status).toBe('completed');
    expect(x.get().state.stages.review!.status).toBe('skipped');
  });
  it('a high-potential event runs the parallel preliminary investigation, the formal investigation and the management review', () => {
    const x = run({ ...minor, investigationRequired: true, formal: true, reviewRequired: true, highPotential: true });
    x.step('flash'); x.step('assess');
    expect(activeStages(x.get().state).sort()).toEqual(['contain', 'prelim', 'regulatory']);
    x.step('prelim'); x.step('regulatory');
    expect(x.get().state.stages.join!.status).toBe('waiting');
    x.step('contain');
    expect(activeStages(x.get().state)).toEqual(['formal']);
    x.step('formal'); x.step('rca');
    expect(activeStages(x.get().state)).toEqual(['review']);
    x.step('review');
    expect(activeStages(x.get().state)).toEqual(['capa']);
  });
  it('the management review returns the case to the root cause analysis; the later stages wait again', () => {
    const x = run({ ...minor, investigationRequired: true, reviewRequired: true });
    for (const s of ['flash', 'assess', 'contain', 'prelim', 'regulatory', 'rca']) x.step(s);
    x.step('review', 'returned');
    const st: RunState = x.get().state;
    expect(activeStages(st)).toEqual(['rca']);
    expect(st.stages.rca!.round).toBe(2);
    expect(st.stages.review!.status).toBe('waiting');
    expect(() => completeStage(g, st, 'review', 'done', minor as never, 2)).toThrow(/not active/);
  });
  it('a stage that cannot be returned refuses the outcome', () => {
    const x = run(minor);
    expect(() => x.step('flash', 'returned')).toThrow(/cannot be returned/);
  });
});

describe('reopening', () => {
  it('a closed case reopens at the root cause analysis; the later stages wait again', () => {
    const g = hseIncidentProcedure('essentials');
    const ctx = { investigationRequired: true, formal: false, reviewRequired: false, highPotential: false, category: 3, processSafety: false, hasActions: true };
    let r = startRun(g, ctx as never, 0);
    for (const s of ['flash', 'assess', 'contain', 'prelim', 'regulatory', 'rca', 'capa', 'effect', 'closure']) r = completeStage(g, r.state, s, 'done', ctx as never, 1);
    expect(r.state.status).toBe('completed');
    const o = reopenAt(g, r.state, 'rca', ctx as never, 2);
    expect(o.state.status).toBe('active');
    expect(activeStages(o.state)).toEqual(['rca']);
    expect(o.state.stages.closure!.status).toBe('waiting');
    expect(o.state.stages.rca!.round).toBe(2);
  });
});

describe('ladders', () => {
  it('places reminders inside the time allowed and escalations after the deadline', () => {
    const at = ladderTimes(0, 24 * 3_600_000, hseIncidentProcedure('enterprise').nodes.find((n) => n.id === 'prelim')!.deadline!.ladder!).map((x) => x.at / 3_600_000);
    expect(at).toEqual([12, 18, 22.08, 24, 30, 48]);
  });
});
