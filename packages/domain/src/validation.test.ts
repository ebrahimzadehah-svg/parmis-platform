import { describe, expect, it } from 'vitest';
import { checkReview, validationCatalogue, validationStatus, validationSummary } from './validation';

describe('specialist validation', () => {
  const items = validationCatalogue();
  it('lists every rule, indicator, classification, procedure and scenario once', () => {
    const keys = items.map((i) => `${i.group}:${i.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(items.filter((i) => i.group === 'regulatory').length).toBe(4);
    expect(items.some((i) => i.group === 'kpi' && i.id === 'trir')).toBe(true);
    expect(items.filter((i) => i.group === 'procedure').length).toBe(3);
  });
  it('holds for the version reviewed only', () => {
    const item = { version: '2026-11-28' };
    expect(validationStatus(item, [])).toBe('not-reviewed');
    expect(validationStatus(item, [{ version: '2026-01-01', verdict: 'confirmed', reviewedOn: '2026-02-01' }])).toBe('out-of-date');
    expect(validationStatus(item, [{ version: '2026-11-28', verdict: 'confirmed', reviewedOn: '2026-11-29' }, { version: '2026-11-28', verdict: 'rejected', reviewedOn: '2026-12-02' }])).toBe('rejected');
    expect(validationStatus(item, [{ version: '2026-11-28', verdict: 'confirmed-with-remarks', reviewedOn: '2026-11-29' }])).toBe('validated-with-remarks');
  });
  it('names the specialist, their qualification and the version, and needs the confirmation', () => {
    const b = { reviewerName: 'Me Claire Martin', qualification: 'Avocate, droit social', verdict: 'confirmed' as const, remarks: null, reviewedOn: '2026-11-28', version: 'v1', confirmed: true };
    expect(checkReview(b, { version: 'v1' }, '2026-11-28')).toBeNull();
    expect(checkReview({ ...b, reviewerName: ' ' }, { version: 'v1' }, '2026-11-28')).toBe('reviewer');
    expect(checkReview({ ...b, version: 'v0' }, { version: 'v1' }, '2026-11-28')).toBe('version');
    expect(checkReview({ ...b, reviewedOn: '2026-12-01' }, { version: 'v1' }, '2026-11-28')).toBe('future');
    expect(checkReview({ ...b, verdict: 'rejected' }, { version: 'v1' }, '2026-11-28')).toBe('remarks');
    expect(checkReview({ ...b, confirmed: false }, { version: 'v1' }, '2026-11-28')).toBe('confirmation');
  });
  it('counts by group', () => {
    const s = validationSummary([{ group: 'kpi', status: 'validated' }, { group: 'kpi', status: 'not-reviewed' }, { group: 'regulatory', status: 'out-of-date' }]);
    expect(s.kpi).toEqual({ total: 2, validated: 1, remarks: 0, rejected: 0, outOfDate: 0 });
    expect(s.regulatory.outOfDate).toBe(1);
  });
});
