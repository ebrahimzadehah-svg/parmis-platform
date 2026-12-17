import { describe, expect, it } from 'vitest';
import { decide, decideError, DECISION_RULE_VERSION } from '../src/decision-rule';

const d = (rule: Parameters<typeof decide>[0], value: string, uncertainty?: string | null, qualifier?: '>' | '<') => decide(rule, { value, uncertainty, qualifier }).decision;

describe('one conformity decision (AUD #14, #19, #23, #28, #32)', () => {
  it('#19 lower limit: insulation L = 10 MΩ, U = 1', () => {
    expect(d({ lower: '10' }, '12', '1')).toBe('pass');
    expect(d({ lower: '10' }, '10.4', '1')).toBe('indeterminate');
    expect(d({ lower: '10' }, '8', '1')).toBe('fail');
    expect(d({ lower: '10' }, '11', '1')).toBe('pass'); /* x − U = L exactly */
    expect(d({ lower: '10' }, '9', '1')).toBe('indeterminate'); /* x + U = L exactly is not below */
  });
  it('#19 upper limit: continuity H = 0.5 Ω, U = 0.03; RCD 100 ms, U = 5', () => {
    expect(d({ upper: '0.5' }, '0.42', '0.03')).toBe('pass');
    expect(d({ upper: '0.5' }, '0.49', '0.03')).toBe('indeterminate');
    expect(d({ upper: '0.5' }, '0.60', '0.03')).toBe('fail');
    expect(d({ upper: '0.5' }, '0.47', '0.03')).toBe('pass'); /* x + U = H exactly */
    expect(d({ upper: '0.5' }, '0.53', '0.03')).toBe('indeterminate'); /* x − U = H exactly is not above */
    expect(d({ upper: '100' }, '90', '5')).toBe('pass');
    expect(d({ upper: '100' }, '98', '5')).toBe('indeterminate');
    expect(d({ upper: '100' }, '110', '5')).toBe('fail');
  });
  it('#14 symmetric tolerance T = 0.040 mA, U = 0.010', () => {
    expect(decideError('0.020', '0.040', '0.010').decision).toBe('pass');
    expect(decideError('0.035', '0.040', '0.010').decision).toBe('indeterminate');
    expect(decideError('0.055', '0.040', '0.010').decision).toBe('fail');
    expect(decideError('-0.055', '0.040', '0.010').decision).toBe('fail');
    expect(decideError('-0.020', '0.040', '0.010').decision).toBe('pass');
  });
  it('#28 five points, T = 5 ppm, U = 1.42829; #23 as found −33 / as left −5, T = 20, U = 8; #32 T = 5, U = 2', () => {
    expect(['3', '4', '5', '6', '7'].map((e) => decideError(e, '5', '1.42829').decision)).toEqual(['pass', 'indeterminate', 'indeterminate', 'indeterminate', 'fail']);
    expect(['0', '0.5', '1', '0.5', '1'].every((e) => decideError(e, '5', '1.42829').decision === 'pass')).toBe(true);
    expect(decideError('-33', '20', '8').decision).toBe('fail');
    expect(decideError('-5', '20', '8').decision).toBe('pass');
    expect(['-4', '-2', '-8'].map((e) => decideError(e, '5', '2').decision)).toEqual(['indeterminate', 'pass', 'fail']);
  });
  it('without U the value itself is compared; a rule that requires U and gets none is not evaluated', () => {
    expect(d({ lower: '10' }, '10')).toBe('pass');
    expect(d({ lower: '10' }, '9.999')).toBe('fail');
    expect(d({ lower: '10', uncertaintyRequired: true }, '50')).toBe('not-evaluated');
    expect(decide({ lower: '10', uncertaintyRequired: true }, { value: '50' }).issue).toBe('uncertainty');
    expect(decideError('0.01', '0.04', null, true).decision).toBe('not-evaluated');
  });
  it('a censored reading is a bound, never the number', () => {
    expect(d({ lower: '10' }, '2000', null, '>')).toBe('pass'); /* > 2000 MΩ meets a lower limit */
    expect(d({ upper: '0.5' }, '2000', null, '>')).toBe('fail'); /* > 2000 exceeds an upper limit */
    expect(d({ upper: '2500' }, '2000', null, '>')).toBe('indeterminate'); /* > 2000 can never prove ≤ 2500 */
    expect(d({ lower: '10' }, '5', null, '>')).toBe('indeterminate'); /* > 5 can never prove < 10 */
    expect(d({ upper: '0.5' }, '0.1', null, '<')).toBe('pass');
    expect(d({ lower: '10' }, '1', null, '<')).toBe('fail');
    expect(d({ lower: '10' }, '20', null, '<')).toBe('indeterminate');
    expect(d({ upper: '0.5' }, '1', null, '<')).toBe('indeterminate');
  });
  it('both limits: fail if either fails, pass only if both pass', () => {
    expect(d({ lower: '4', upper: '20' }, '12', '0.1')).toBe('pass');
    expect(d({ lower: '4', upper: '20' }, '20', '0.1')).toBe('indeterminate');
    expect(d({ lower: '4', upper: '20' }, '21', '0.1')).toBe('fail');
  });
  it('nothing malformed passes; every result carries the rule version', () => {
    expect(decide({}, { value: '1' })).toEqual({ decision: 'not-evaluated', issue: 'no-limit', version: DECISION_RULE_VERSION });
    expect(decide({ lower: 'x' }, { value: '1' }).issue).toBe('limits');
    expect(decide({ lower: '5', upper: '1' }, { value: '3' }).issue).toBe('limits');
    expect(decide({ lower: '1' }, { value: 'abc' }).issue).toBe('number');
    expect(decide({ lower: '1' }, { value: 'NaN' }).issue).toBe('number');
    expect(decide({ lower: '1' }, { value: '3', uncertainty: '-1' }).issue).toBe('uncertainty');
    expect(decideError('1', '-1').issue).toBe('limits');
    expect(decideError('1', 'abc').issue).toBe('limits');
    expect(DECISION_RULE_VERSION).toBe(1);
  });
});
