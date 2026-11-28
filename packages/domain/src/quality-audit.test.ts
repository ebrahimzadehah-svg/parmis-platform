import { describe, expect, it } from 'vitest';
import { checkAuditStep, checkReceiving, checkTemplate, costOfPoorQuality, evaluateChecklist, supplierScores, visibleItems, type AuditFacts, type ChecklistTemplate } from './quality-audit';

const T: ChecklistTemplate = { sections: [
  { title: 'Formwork', items: [
    { id: 'a', text: 'Formwork clean', type: 'pass-fail', required: true, failNote: true },
    { id: 'b', text: 'Embedded items present?', type: 'yes-no', required: true, failOn: 'no' },
    { id: 'c', text: 'Which items are missing', type: 'text', required: true, showIf: { itemId: 'b', equals: 'no' } },
  ] },
  { title: 'Rebar', items: [{ id: 'd', text: 'Cover', type: 'number', required: true, min: 45, max: 60, unit: 'mm', failPhoto: true }] },
] };

describe('checklists', () => {
  it('checks a template: ids unique, a condition refers to an earlier item', () => {
    expect(checkTemplate(T)).toEqual([]);
    expect(checkTemplate({ sections: [{ title: 'x', items: [{ id: 'a', text: 'A', type: 'text', required: false, showIf: { itemId: 'z', equals: 'no' } }, { id: 'a', text: 'B', type: 'text', required: false }] }] }).map((i) => i.code)).toEqual(['condition', 'duplicate-id']);
    expect(checkTemplate({ sections: [] })[0]?.code).toBe('empty');
  });
  it('asks a conditional item only when its condition holds', () => {
    expect(visibleItems(T, { b: { value: 'yes' } }).map((i) => i.id)).toEqual(['a', 'b', 'd']);
    expect(visibleItems(T, { b: { value: 'no' } }).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('fails on a failed item, scores the items judged, and asks the note or photo of a failure', () => {
    const ok = evaluateChecklist(T, { a: { value: 'pass' }, b: { value: 'yes' }, d: { value: '50' } });
    expect(ok).toMatchObject({ result: 'pass', score: 100, missing: [], failed: [] });
    const bad = evaluateChecklist(T, { a: { value: 'fail' }, b: { value: 'no' }, d: { value: '38' } });
    expect(bad.result).toBe('fail');
    expect(bad.failed).toEqual(['a', 'b', 'd']);
    expect(bad.missing).toEqual(['c']);
    expect(bad.needs).toEqual([{ itemId: 'a', what: 'note' }, { itemId: 'd', what: 'photo' }]);
    expect(evaluateChecklist(T, { a: { value: 'na' }, b: { value: 'yes' }, d: { value: '50' } }).score).toBe(100);
  });
});

describe('quality audits', () => {
  const F: AuditFacts = { state: 'planned', manage: true, auditor: true, auditorIsAuditee: false, findings: [], hasSummary: false };
  it('an auditor does not audit their own work', () => {
    expect(checkAuditStep('start', { ...F, auditorIsAuditee: true })).toBe('impartiality');
    expect(checkAuditStep('start', F)).toBeNull();
  });
  it('reports with its summary, closes with an action on every nonconformity and none open', () => {
    expect(checkAuditStep('report', { ...F, state: 'in-progress' })).toBe('summary');
    expect(checkAuditStep('close', { ...F, state: 'reported', findings: [{ grade: 'minor', actions: 0, openActions: 0 }] })).toBe('actions-missing');
    expect(checkAuditStep('close', { ...F, state: 'reported', findings: [{ grade: 'observation', actions: 0, openActions: 0 }] })).toBeNull();
    expect(checkAuditStep('close', { ...F, state: 'reported', findings: [{ grade: 'major', actions: 1, openActions: 1 }] })).toBe('actions-open');
    expect(checkAuditStep('close', { ...F, state: 'reported', manage: false })).toBe('not-allowed');
  });
});

describe('incoming materials and the cost of poor quality', () => {
  it('accepts with its certificate checked, a concession with its agreement, a rejection with its reason', () => {
    expect(checkReceiving({ result: 'accepted', certificateRequired: true, certificateOk: false, concession: null, comments: null })).toBe('certificate');
    expect(checkReceiving({ result: 'accepted-with-concession', certificateRequired: false, certificateOk: false, concession: ' ', comments: null })).toBe('concession');
    expect(checkReceiving({ result: 'rejected', certificateRequired: false, certificateOk: false, concession: null, comments: null })).toBe('comments');
    expect(checkReceiving({ result: 'accepted', certificateRequired: true, certificateOk: true, concession: null, comments: null })).toBeNull();
  });
  it('scores suppliers on decided lots', () => {
    const s = supplierScores([{ supplier: 'Steel Co', result: 'accepted' }, { supplier: 'steel co ', result: 'rejected' }, { supplier: 'Steel Co', result: 'quarantine' }, { supplier: 'Cem', result: 'accepted' }], [{ supplier: 'STEEL CO' }]);
    expect(s[0]).toMatchObject({ supplier: 'Steel Co', lots: 2, accepted: 1, rejected: 1, ncrs: 1, acceptance: 50 });
  });
  it('adds costs by currency only', () => {
    expect(costOfPoorQuality([{ cost: 100, currency: 'EUR', state: 'closed' }, { cost: 50.5, currency: 'EUR', state: 'open' }, { cost: 9, currency: 'IRR', state: 'void' }, { cost: 7, currency: 'IRR', state: 'open' }])).toEqual({ EUR: 150.5, IRR: 7 });
  });
});
