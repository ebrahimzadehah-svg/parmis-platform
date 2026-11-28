/* ADR-051: each stage of the incident procedure says what to do and is done with its own form */
import { describe, expect, it } from 'vitest';
import { INCIDENT_STAGE_SHEETS as S, checkSheet, hseIncidentProcedure, isHuman, sheetProgress } from '../src';

describe('stage work sheets', () => {
  it('every human stage of every profile has a sheet with a purpose and steps in three languages', () => {
    for (const p of ['essentials', 'professional', 'enterprise'] as const) for (const n of hseIncidentProcedure(p).nodes.filter((x) => isHuman(x.kind))) {
      const s = S[n.id];
      expect(s, n.id).toBeTruthy();
      for (const txt of [s!.purpose, ...s!.steps, ...s!.fields.map((f) => f.label)]) expect(txt.fa && txt.en && txt.fr, n.id).toBeTruthy();
      if (s!.closedBy === 'form') expect(s!.fields.length, n.id).toBeGreaterThan(0);
    }
  });
  it('containment: incomplete until the controls, the detail, the decision and the on-site tick are given', () => {
    const s = S.contain!;
    expect(checkSheet(s, {}, false)).toEqual([]);
    expect(checkSheet(s, {}, true).map((i) => i.path).sort()).toEqual(['controls', 'detail', 'evidence', 'onSite', 'resumption', 'verifiedAt']);
    const ok = { controls: ['area-barricaded'], detail: 'Barricaded by the supervisor at 10:05', evidence: 'preserved', resumption: 'conditions', verifiedAt: '2026-11-28T10:30', onSite: true };
    expect(checkSheet(s, ok, true)).toEqual([{ path: 'conditions', code: 'required' }]);
    expect(checkSheet(s, { ...ok, conditions: 'Only with a second person' }, true)).toEqual([]);
    expect(sheetProgress(s, ok)).toEqual({ done: 6, total: 7 });
  });
  it('refuses unknown fields, wrong options and wrong types even in a draft', () => {
    expect(checkSheet(S.contain!, { controls: ['teleported'], onSite: 'yes', foo: 'x' } as never, false).map((i) => `${i.path}:${i.code}`).sort()).toEqual(['controls:option', 'foo:type', 'onSite:type']);
  });
  it('preliminary investigation needs at least one immediate cause', () => {
    const base = { sequence: 'x', sources: ['site-visit'], permit: 'yes', jsa: 'partial', level: 'detailed' };
    expect(checkSheet(S.prelim!, base, true)).toEqual([{ path: 'atLeastOne.0', code: 'one-of' }]);
    expect(checkSheet(S.prelim!, { ...base, acts: ['line-of-fire'] }, true)).toEqual([]);
  });
  it('an action plan found not effective cannot close the effectiveness stage', () => {
    expect(checkSheet(S.effect!, { methods: ['inspection'], result: 'ineffective', evidence: 'x', recurrence: 'none' }, true)).toEqual([{ path: 'result', code: 'blocking' }]);
  });
});
