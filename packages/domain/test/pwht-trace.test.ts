import { describe, expect, it } from 'vitest';
import { fToC, hardnessVerdict, parseTrace, pwhtRequirement, reviewTrace } from '../src/pwht-trace';

/* AUD-RD #29 synthetic fixture (dimensionless temperatures, not a heat-treatment recipe): band [90,110], largest gap 10
   min, 20 min contiguous, channels A and B */
const policy = { low: 90, high: 110, holdMin: 20, maxGapMin: 10, uncertainty: 0, channels: ['A', 'B'] };
const csv = (b20: string | null) => ['minute,channel,value', '0,A,100', '10,A,102', '20,A,104', '30,A,105', '0,B,99', '10,B,101', ...(b20 === null ? [] : [`20,B,${b20}`]), '30,B,103'].join('\n');

describe('PWHT record review (AUD-RD #29)', () => {
  it('the issue fixture: only 0-10 qualifies, longest 10 min, rejected; spread 8 at t20; A rises 12/h at 0-10', () => {
    const r = reviewTrace(parseTrace(csv('112')), policy);
    expect(r.verdict).toBe('rejected');
    expect(r.longestMin).toBe(10);
    expect(r.runs).toEqual([[0, 10]]);
    expect(r.excursions).toEqual([{ t: 20, channel: 'B', c: 112 }]);
    expect(r.maxSpread).toBe(8);
    expect(r.rates.A!.rise).toBe(12);
  });
  it('B20 = 103: 30 minutes qualify, accepted', () => {
    const r = reviewTrace(parseTrace(csv('103')), policy);
    expect(r.verdict).toBe('accepted');
    expect(r.longestMin).toBe(30);
  });
  it('B20 missing: unknown, never zero, never accepted', () => {
    const r = reviewTrace(parseTrace(csv(null)), policy);
    expect(r.verdict).toBe('unknown');
    expect(r.missing).toEqual([{ t: 20, channel: 'B' }]);
    expect(r.longestMin).toBe(10);
  });
  it('a missing channel beside an excursion is a rejection, not unknown', () => {
    const t = parseTrace(['0,A,100', '0,B,100', '10,A,100', '10,B,100', '20,A,120', '30,A,100', '30,B,100'].join('\n'));
    expect(reviewTrace(t, policy).verdict).toBe('rejected');
  });
  it('guard band: 109 with uncertainty 2 against 110 is indeterminate, not a pass', () => {
    const t = parseTrace(['0,A,100', '0,B,100', '10,A,109', '10,B,100', '20,A,100', '20,B,100'].join('\n'));
    const r = reviewTrace(t, { ...policy, uncertainty: 2 });
    expect(r.verdict).toBe('indeterminate');
    expect(r.guarded).toEqual([{ t: 10, channel: 'A', c: 109 }]);
    expect(reviewTrace(t, policy).verdict).toBe('accepted');
  });
  it('a gap longer than allowed breaks the run (unknown); disjoint runs are never summed', () => {
    const gap = parseTrace(['0,A,100', '0,B,100', '10,A,100', '10,B,100', '25,A,100', '25,B,100'].join('\n'));
    const r = reviewTrace(gap, policy);
    expect(r.gaps).toEqual([[10, 25]]);
    expect(r.verdict).toBe('unknown');
    const split = parseTrace(['0,A,100', '0,B,100', '10,A,100', '10,B,100', '20,A,80', '20,B,100', '30,A,100', '30,B,100', '40,A,100', '40,B,100'].join('\n'));
    const s = reviewTrace(split, policy);
    expect(s.runs).toEqual([[0, 10], [30, 40]]);
    expect(s.longestMin).toBe(10);
    expect(s.verdict).toBe('rejected');
  });
  it('Fahrenheit: 212 °F = 100 °C; the original unit converted once', () => {
    expect(fToC(212)).toBe(100);
    expect(parseTrace('0,A,212', 'F').samples[0]!.c).toBe(100);
  });
  it('instants with offsets are minutes from the earliest, out of order is sorted; a local time without offset refused', () => {
    const t = parseTrace(['2026-12-16T08:10:00Z,A,100', '2026-12-16T11:30:00+03:30,A,101', '2026-12-16T08:20:00Z,A,99', '2026-12-16 08:30,A,100'].join('\n'));
    expect(t.samples.map((s) => s.t)).toEqual([0, 10, 20]);
    expect(t.samples[0]!.c).toBe(101);
    expect(t.start).toBe('2026-12-16T08:00:00.000Z');
    expect(t.faults).toEqual([{ line: 4, fault: 'no-zone' }]);
  });
  it('the same reading twice is counted once; a conflicting duplicate quarantines the record', () => {
    const same = parseTrace(['0,A,100', '0,A,100', '0,B,100', '20,A,100', '20,B,100'].join('\n'));
    expect(same.duplicates).toBe(1);
    expect(reviewTrace(same, { ...policy, maxGapMin: 30 }).verdict).toBe('accepted');
    const clash = parseTrace(['0,A,100', '0,A,101', '0,B,100', '20,A,100', '20,B,100'].join('\n'));
    expect(clash.faults).toEqual([{ line: 2, fault: 'conflict' }]);
    expect(reviewTrace(clash, { ...policy, maxGapMin: 30 }).verdict).toBe('quarantine');
  });
  it('an extra channel is shown, not judged; no required channel or no reading is unknown', () => {
    const t = parseTrace(csv('103') + '\n0,C,500');
    const r = reviewTrace(t, policy);
    expect(r.extra).toEqual(['C']);
    expect(r.verdict).toBe('accepted');
    expect(reviewTrace(t, { ...policy, channels: [] }).verdict).toBe('unknown');
    expect(reviewTrace(parseTrace(''), policy).verdict).toBe('unknown');
  });
});

describe('PWHT requirement and hardness (AUD-RD #29, D3)', () => {
  it('the engineer decides first; then the flag; then thickness against the class threshold; unknown thickness is unknown', () => {
    expect(pwhtRequirement({ decision: 'exempt', flag: true, thicknessMm: 30, classFromMm: 19 })).toEqual({ need: 'not-required', basis: 'decision' });
    expect(pwhtRequirement({ decision: 'required', thicknessMm: 5, classFromMm: 19 })).toEqual({ need: 'required', basis: 'decision' });
    expect(pwhtRequirement({ flag: true })).toEqual({ need: 'required', basis: 'flag' });
    expect(pwhtRequirement({ thicknessMm: 19, classFromMm: 19 }).need).toBe('required');
    expect(pwhtRequirement({ thicknessMm: 18.9, classFromMm: 19 }).need).toBe('not-required');
    expect(pwhtRequirement({ thicknessMm: null, classFromMm: 19 })).toEqual({ need: 'unknown', basis: 'thickness' });
    expect(pwhtRequirement({ thicknessMm: 30, classFromMm: null })).toEqual({ need: 'not-required', basis: 'no-rule' });
  });
  it('hardness: all at most the maximum pass; one above fails; none is missing; no maximum is no rule', () => {
    expect(hardnessVerdict([200, 225], 225)).toBe('pass');
    expect(hardnessVerdict([200, 226], 225)).toBe('fail');
    expect(hardnessVerdict([], 225)).toBe('missing');
    expect(hardnessVerdict([300], null)).toBe('no-rule');
  });
});
