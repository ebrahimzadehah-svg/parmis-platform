import { describe, expect, it } from 'vitest';
import { fundsShortfall, requestRemaining, stageIssue } from '../src/payments';

describe('payments in stages (F-9k, TR-28)', () => {
  it('what is left: the amount less what is paid and what waits in batches not yet paid', () => {
    expect(requestRemaining('600000', '0', '0')).toBe('600000');
    expect(requestRemaining('600000', '250000', '0')).toBe('350000');
    expect(requestRemaining('600000', '250000', '350000')).toBe('0');
    expect(requestRemaining('600000', '600000', '100')).toBe('0');
  });
  it('a stage: positive, in the book decimals, at most what is left, never while held', () => {
    expect(stageIssue({ held: false }, '250000', '600000', 0)).toBeNull();
    expect(stageIssue({ held: false }, '600000', '600000', 0)).toBeNull();
    expect(stageIssue({ held: false }, '600001', '600000', 0)).toBe('over');
    expect(stageIssue({ held: false }, '0', '600000', 0)).toBe('amount');
    expect(stageIssue({ held: false }, '1.5', '600000', 0)).toBe('amount');
    expect(stageIssue({ held: true }, '1', '600000', 0)).toBe('held');
  });
  it('the shortfall of the bank: balance less the batches not yet paid less this one', () => {
    expect(fundsShortfall('1000', '300', '700')).toBeNull();
    expect(fundsShortfall('1000', '300', '701')).toBe('1');
    expect(fundsShortfall('-50', '0', '10')).toBe('60');
  });
});
