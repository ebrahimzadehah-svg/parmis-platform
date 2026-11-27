import { describe, expect, it } from 'vitest';
import { KPI_DEFINITIONS, consolidate, suggestRules } from '../src';

describe('indicators', () => {
  it('every indicator says what it counts, on what base and its review', () => {
    for (const k of KPI_DEFINITIONS) { expect(k.numerator.fa && k.numerator.en && k.numerator.fr).toBeTruthy(); expect(k.version).toBeGreaterThan(0); }
  });
  it('consolidates by summing counts and hours, never by averaging rates', () => {
    const c = consolidate([
      { recordable: 1, lti: 0, dartCases: 0, daysAway: 0, pse1: 0, pse2: 0, hipo: 0, hours: 100_000 },
      { recordable: 3, lti: 1, dartCases: 1, daysAway: 10, pse1: 1, pse2: 0, hipo: 1, hours: 300_000 },
    ]);
    /* (1+3) × 200,000 / 400,000 = 2; the average of the two site rates would be (2 + 2) / 2 = 2 here, so check LTIFR: 1 × 1e6 / 4e5 = 2.5 (average would be 1.67) */
    expect(c.rates.trir).toBe(2);
    expect(c.rates.ltifr).toBe(2.5);
    expect(c.complete).toBe(true);
  });
  it('a site without man-hours keeps its counts but makes the rates incomplete, not lower', () => {
    const c = consolidate([{ recordable: 2, lti: 0, dartCases: 0, daysAway: 0, pse1: 0, pse2: 0, hipo: 0, hours: 200_000 }, { recordable: 5, lti: 2, dartCases: 2, daysAway: 3, pse1: 0, pse2: 0, hipo: 1, hours: null }]);
    expect(c.counts.recordable).toBe(7);
    expect(c.rates.trir).toBe(2);
    expect(c.complete).toBe(false);
    expect(c.sitesWithoutHours).toBe(1);
  });
});

describe('reporting rules', () => {
  const none = { fatality: false, hospitalized: false, amputation: false, eyeLoss: false, lostTime: false, injury: false };
  it('suggests by country and outcome; a person decides', () => {
    expect(suggestRules({ country: 'US', workforce: { ...none, fatality: true, injury: true }, ownEmployeeInjured: true }).map((x) => x.rule.id)).toEqual(['us-osha-1904.39-fatality']);
    expect(suggestRules({ country: 'US', workforce: { ...none, amputation: true, injury: true }, ownEmployeeInjured: true })[0]?.rule.id).toBe('us-osha-1904.39-hospital');
    expect(suggestRules({ country: 'FR', workforce: { ...none, fatality: true, injury: true }, ownEmployeeInjured: true }).map((x) => x.rule.id).sort()).toEqual(['fr-css-r441-3', 'fr-ct-r4121-5']);
    expect(suggestRules({ country: 'FR', workforce: { ...none, injury: true }, ownEmployeeInjured: false })).toEqual([expect.objectContaining({ applies: 'possible' })]);
    expect(suggestRules({ country: 'IR', workforce: { ...none, fatality: true, injury: true }, ownEmployeeInjured: true })).toEqual([]);
  });
});
