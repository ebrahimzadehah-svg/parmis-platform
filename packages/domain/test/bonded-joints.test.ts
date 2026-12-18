import { describe, expect, it } from 'vitest';
import { acceptedJoints, kitIssues, mixWindow } from '../src/bonded-joints';
import { parseTrace, reviewTrace } from '../src/pwht-trace';

/* AUD-RD #46 synthetic fixtures (invented for software testing, not manufacturer or ISO values) */
describe('bonded GRE joints (AUD-RD #46)', () => {
  it('mix to application: window 20 min; 08:17 within (17), 08:21 outside, before the mix or without offset invalid', () => {
    expect(mixWindow('2026-12-17T08:00:00Z', '2026-12-17T08:17:00Z', 20)).toEqual({ verdict: 'within', minutes: 17 });
    expect(mixWindow('2026-12-17T08:00:00Z', '2026-12-17T08:21:00Z', 20)).toEqual({ verdict: 'outside', minutes: 21 });
    expect(mixWindow('2026-12-17T08:00:00Z', '2026-12-17T08:20:00Z', 20).verdict).toBe('within');
    expect(mixWindow('2026-12-17T08:00:00Z', '2026-12-17T08:20:01Z', 20).verdict).toBe('outside');
    expect(mixWindow('2026-12-17T08:00:00Z', '2026-12-17T07:59:00Z', 20).verdict).toBe('invalid');
    expect(mixWindow('2026-12-17 08:00', '2026-12-17T08:10:00Z', 20).verdict).toBe('invalid');
    expect(mixWindow('2026-12-17T11:30:00+03:30', '2026-12-17T08:10:00Z', 20)).toEqual({ verdict: 'within', minutes: 10 });
    expect(mixWindow(null, '2026-12-17T08:10:00Z', 20).verdict).toBe('invalid');
  });
  it('the cure record by the heat-treatment engine: A 95/100/105/100, B 96/101/115/100 credit 10 min; B20 = 105 gives 30', () => {
    const p = { low: 90, high: 110, holdMin: 20, maxGapMin: 10, uncertainty: 0, channels: ['A', 'B'] };
    const rec = (b20: number) => parseTrace(['0,A,95', '10,A,100', '20,A,105', '30,A,100', '0,B,96', '10,B,101', `20,B,${b20}`, '30,B,100'].join('\n'));
    expect(reviewTrace(rec(115), p)).toMatchObject({ verdict: 'rejected', longestMin: 10 });
    expect(reviewTrace(rec(105), p)).toMatchObject({ verdict: 'accepted', longestMin: 30 });
  });
  it('the kit: exact series and code, expiry on the day of use; unknown expiry holds', () => {
    const m = { series: 'S-2000', kitCode: 'K-30' };
    expect(kitIssues({ series: 's-2000', kitCode: 'K-30', expiresOn: '2026-12-17' }, m, '2026-12-17')).toEqual([]);
    expect(kitIssues({ series: 'S-2000', kitCode: 'K-30', expiresOn: '2026-12-16' }, m, '2026-12-17')).toEqual(['expired']);
    expect(kitIssues({ series: 'S-3000', kitCode: 'K-31', expiresOn: null }, m, '2026-12-17')).toEqual(['series', 'kit', 'unknown-expiry']);
  });
  it('J02 rejected then accepted counts once: two joints from three attempts', () => {
    expect(acceptedJoints([{ joint: 'J01', accepted: true }, { joint: 'J02', accepted: false }, { joint: 'J02', accepted: true }])).toBe(2);
  });
});
