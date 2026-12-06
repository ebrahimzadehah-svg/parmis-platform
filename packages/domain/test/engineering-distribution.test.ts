import { describe, expect, it } from 'vitest';
import { ackIssues, copyState, distRuleIssues, recipientKey, recipientsFor, type DistRule } from '../src/engineering-distribution';

const R = (o: Partial<DistRule>): DistRule => ({ userId: null, name: null, discipline: null, docType: null, purposes: [], role: 'information', medium: 'electronic', copies: null, ...o });
const site = 'u-site'; const qc = 'u-qc';

describe('distribution matrix rules (E-2f)', () => {
  it('a rule names one recipient, known purposes, and copies only when paper goes', () => {
    expect(distRuleIssues(R({ userId: site }))).toEqual([]);
    expect(distRuleIssues(R({ name: 'Client site office', medium: 'paper', copies: 2 }))).toEqual([]);
    expect(distRuleIssues(R({}))).toEqual(['recipient']);
    expect(distRuleIssues(R({ userId: site, name: 'Also' }))).toEqual(['recipient']);
    expect(distRuleIssues(R({ name: '   ' }))).toEqual(['recipient']);
    expect(distRuleIssues(R({ userId: site, purposes: ['IFC', 'XYZ' as never] }))).toEqual(['purposes']);
    expect(distRuleIssues(R({ userId: site, purposes: ['IFC', 'IFC'] }))).toEqual(['purposes']);
    expect(distRuleIssues(R({ userId: site, medium: 'paper', copies: null }))).toEqual(['copies']);
    expect(distRuleIssues(R({ userId: site, medium: 'both', copies: 0 }))).toEqual(['copies']);
    expect(distRuleIssues(R({ userId: site, medium: 'paper', copies: 51 }))).toEqual(['copies']);
    expect(distRuleIssues(R({ userId: site, medium: 'both', copies: 50 }))).toEqual([]);
    expect(distRuleIssues(R({ userId: site, medium: 'electronic', copies: 3 }))).toEqual(['copies']);
  });
  it('an outside party is the same whatever its spelling of case and spaces', () => {
    expect(recipientKey({ userId: null, name: ' Client  Site office ' })).toBe(recipientKey({ userId: null, name: 'client site OFFICE' }));
    expect(recipientKey({ userId: site, name: null })).not.toBe(recipientKey({ userId: null, name: site }));
  });
});

describe('who receives an issued document (E-2f)', () => {
  const rules = [
    R({ userId: site, discipline: 'ST', purposes: ['IFC'], role: 'action', medium: 'paper', copies: 2 }),
    R({ userId: site, docType: 'drawing', purposes: ['IFC', 'ABD'], medium: 'electronic' }),
    R({ userId: qc, purposes: ['IFC'] }),
    R({ name: 'Client site office', discipline: 'ST', docType: 'drawing', medium: 'paper', copies: 1 }),
    R({ name: 'client site office', medium: 'paper', copies: 3, purposes: ['IFA'] }),
    R({ userId: 'u-arch', discipline: 'AR' }),
  ];
  it('matching rules only: discipline, type and purpose (empty purposes: any)', () => {
    expect(recipientsFor({ discipline: 'ME', docType: 'specification' }, 'IFR', rules)).toEqual([]);
    expect(recipientsFor({ discipline: 'AR', docType: 'drawing' }, 'IFR', rules).map(recipientKey)).toEqual(['u:u-arch']);
    expect(recipientsFor({ discipline: 'ME', docType: 'drawing' }, 'IFC', rules).map(recipientKey)).toEqual(['u:u-qc', 'u:u-site']);
  });
  it('overlapping rules give the most: action over information, paper with electronic, the larger copies', () => {
    const got = recipientsFor({ discipline: 'ST', docType: 'drawing' }, 'IFC', rules);
    expect(got).toEqual([
      { userId: site, name: null, role: 'action', medium: 'both', copies: 2 },
      { userId: null, name: 'Client site office', role: 'information', medium: 'paper', copies: 1 },
      { userId: qc, name: null, role: 'information', medium: 'electronic', copies: null },
    ]);
    /* the same outside party written twice: one copy, the larger count */
    const ifa = recipientsFor({ discipline: 'ST', docType: 'drawing' }, 'IFA', rules);
    expect(ifa).toEqual([{ userId: null, name: 'Client site office', role: 'information', medium: 'paper', copies: 3 }]);
  });
  it('electronic only stays electronic, and paper only stays paper', () => {
    expect(recipientsFor({ discipline: 'ME', docType: 'drawing' }, 'ABD', rules)).toEqual([{ userId: site, name: null, role: 'information', medium: 'electronic', copies: null }]);
    expect(recipientsFor({ discipline: 'X', docType: 'Y' }, 'IFA', [R({ name: 'A', medium: 'paper', copies: 1 }), R({ name: 'a', medium: 'paper', copies: 2 })])).toEqual([{ userId: null, name: 'A', role: 'information', medium: 'paper', copies: 2 }]);
  });
});

describe('a controlled copy and its receipt (E-2f)', () => {
  it('superseded whatever its receipt; else acknowledged or awaiting', () => {
    expect(copyState({ ackOn: null, supersededOn: null })).toBe('awaiting');
    expect(copyState({ ackOn: '2026-12-01', supersededOn: null })).toBe('acknowledged');
    expect(copyState({ ackOn: '2026-12-01', supersededOn: '2026-12-05' })).toBe('superseded');
    expect(copyState({ ackOn: null, supersededOn: '2026-12-05' })).toBe('superseded');
  });
  it('a receipt once, for a current copy, dated between the sending and today', () => {
    const c = { sentOn: '2026-12-01', ackOn: null, supersededOn: null };
    expect(ackIssues(c, '2026-12-01', '2026-12-06')).toEqual([]);
    expect(ackIssues(c, '2026-12-06', '2026-12-06')).toEqual([]);
    expect(ackIssues(c, '2026-11-30', '2026-12-06')).toEqual(['date']);
    expect(ackIssues(c, '2026-12-07', '2026-12-06')).toEqual(['date']);
    expect(ackIssues(c, '1405-09-15', '2026-12-06')).toEqual(['date']);
    expect(ackIssues({ ...c, ackOn: '2026-12-02' }, '2026-12-03', '2026-12-06')).toEqual(['acknowledged']);
    expect(ackIssues({ ...c, supersededOn: '2026-12-04' }, '2026-12-03', '2026-12-06')).toEqual(['superseded']);
  });
});
