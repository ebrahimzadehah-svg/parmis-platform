import { describe, expect, it } from 'vitest';
import { casesOf, checkPersons, hseStats, isDowngrade, isHighPotential, isSifPotential, nextSteps, peopleSeverity, primaryKind, requiresInvestigation, stepTarget, suggestTier, type AffectedPerson, type CaseFacts } from '../src';

const p = (x: Partial<AffectedPerson>): AffectedPerson => ({ id: Math.random().toString(36).slice(2), person: 'A', employer: 'own', ...x });

describe('people affected', () => {
  it('one case per person; third parties are counted apart from the workforce rates', () => {
    const c = casesOf([p({ injuryClass: 'lost-time', daysAway: 5 }), p({ injuryClass: 'medical', employer: 'subcontractor' }), p({ injuryClass: 'medical', employer: 'third-party' })]);
    expect([c.cases, c.recordable, c.lti, c.thirdParty, c.daysAway]).toEqual([2, 2, 1, 1, 5]);
  });
  it('the people severity follows the worst outcome; a permanent harm is major, two deaths catastrophic', () => {
    expect(peopleSeverity([p({ injuryClass: 'first-aid' })])).toBe(1);
    expect(peopleSeverity([p({ injuryClass: 'restricted', permanent: true })])).toBe(4);
    expect(peopleSeverity([p({ injuryClass: 'fatality' }), p({ injuryClass: 'fatality' })])).toBe(5);
  });
  it('the quick report names people without an outcome; the assessment needs one for each', () => {
    expect(checkPersons([p({ injuryClass: null })], false)).toEqual([]);
    expect(checkPersons([p({ injuryClass: null })], true).map((i) => i.code)).toEqual(['required']);
    expect(checkPersons([p({ injuryClass: 'medical', daysAway: 2 })], true).map((i) => i.code)).toContain('days');
  });
  it('an incident with two injured workers counts two recordable cases but one incident (no double counting)', () => {
    const s = hseStats({ from: '2026-11-01', to: '2026-11-30', hours: new Map([['2026-11-10', 200_000]]), observations: [], actions: [], lead: { toolbox: 0, toolboxPeople: 0, inspections: 0, trainingHours: 0 }, today: '2026-11-30',
      incidents: [{ id: 'i', occurredOn: '2026-11-10', kind: 'injury', potential: 'critical', status: 'assessed', hipo: true, pseTier: 1, persons: [p({ injuryClass: 'lost-time', daysAway: 3 }), p({ injuryClass: 'medical' })] }] });
    expect([s.incidents, s.cases, s.recordable, s.lti, s.trir, s.highPotential, s.pse.tier1, s.pse.rate1, s.byCategory[2]]).toEqual([1, 2, 2, 1, 2, 1, 1, 1, 1]);
  });
  it('the primary kind follows what happened', () => {
    expect(primaryKind([], { environment: 2 })).toBe('environment');
    expect(primaryKind([], {})).toBe('near-miss');
  });
});

describe('actual and potential severity', () => {
  it('a near miss with no harm but a fatal potential is high-potential and SIF-potential', () => {
    expect(isHighPotential({ people: 4 })).toBe(true);
    expect(isSifPotential({ people: 4 })).toBe(true);
    expect(isHighPotential({ asset: 3 })).toBe(false);
  });
  it('the investigation stays required once triggered, even if the potential is lowered later', () => {
    expect(requiresInvestigation([], { people: 4 }, false)).toBe(true);
    expect(requiresInvestigation([], { people: 1 }, true)).toBe(true);
    expect(requiresInvestigation([p({ injuryClass: 'first-aid' })], { people: 1 }, false)).toBe(false);
  });
  it('lowering any dimension after the assessment is a downgrade', () => {
    expect(isDowngrade({ actual: { people: 2 }, potential: { people: 4 } }, { actual: { people: 2 }, potential: { people: 3 } })).toBe(true);
    expect(isDowngrade({ actual: { people: 2 }, potential: { people: 4 } }, { actual: { people: 3 }, potential: { people: 4 } })).toBe(false);
  });
});

describe('process safety tier (a suggestion a person confirms)', () => {
  it('a loss of containment with days away or a third-party hospitalisation is Tier 1; with a recordable injury Tier 2', () => {
    expect(suggestTier({ lopc: true, consequences: ['workforce-days-away-or-death'] })).toBe(1);
    expect(suggestTier({ lopc: true, consequences: ['third-party-hospital-or-death'] })).toBe(1);
    expect(suggestTier({ lopc: true, consequences: ['workforce-recordable'] })).toBe(2);
  });
  it('without a loss of containment no Tier 1 or 2; a demand on a safety system is Tier 3', () => {
    expect(suggestTier({ lopc: false, consequences: ['workforce-days-away-or-death'] })).toBe(0);
    expect(suggestTier({ lopc: false, consequences: [], tier3: 'safety-system-demand' })).toBe(3);
  });
});

describe('lifecycle', () => {
  const f = (x: Partial<CaseFacts>): CaseFacts => ({ status: 'reported', investigationRequired: true, hasRootCause: false, openActions: 0, reviewRequired: false, classified: true, ...x });
  it('a report is assessed only once classified', () => {
    expect(nextSteps(f({ classified: false }))[0]).toEqual({ step: 'assess', blockedBy: 'classification' });
  });
  it('a case that needs an investigation cannot be closed from the assessment', () => {
    expect(nextSteps(f({ status: 'assessed' })).map((s) => s.step)).toEqual(['start-investigation']);
    expect(nextSteps(f({ status: 'assessed', investigationRequired: false })).map((s) => s.step)).toContain('close');
  });
  it('the investigation goes to management review when required, otherwise to the actions', () => {
    expect(stepTarget('complete-investigation', f({ reviewRequired: true }))).toBe('review');
    expect(stepTarget('complete-investigation', f({}))).toBe('actions');
    expect(nextSteps(f({ status: 'investigating' }))[0]!.blockedBy).toBe('root-cause');
  });
  it('closing waits for the actions; a closed case reopens into the investigation', () => {
    expect(nextSteps(f({ status: 'actions', openActions: 2 }))[0]!.blockedBy).toBe('actions');
    expect(stepTarget('reopen', f({ status: 'closed' }))).toBe('investigating');
  });
});
