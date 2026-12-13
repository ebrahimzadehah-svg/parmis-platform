import { describe, expect, it } from 'vitest';
import { certifyIssue, compareClaim } from './claim-compare';

describe('the three-way comparison of a certificate line (F-11b)', () => {
  it('§7.5 spools: contract 300, site 70, claim 120 → proposal 70; the 50 explained: 20 not welded, 20 not tested, 10 waiting for acceptance', () => {
    const r = compareClaim({ contract: '300', site: '70', claimed: '120', parts: [{ code: 'INST', places: 120 }, { code: 'WELD', places: 100 }, { code: 'TEST', places: 80 }], waitingAcceptance: 10 });
    expect(r.proposed).toBe('70');
    expect(r.gap).toBe('50');
    expect(r.reasons).toEqual([{ kind: 'part-missing', part: 'WELD', count: 20 }, { kind: 'part-missing', part: 'TEST', count: 20 }, { kind: 'waiting-acceptance', count: 10 }]);
  });
  it('a claim below the site is proposed as claimed, with no reason; a claim beyond the contract says so', () => {
    expect(compareClaim({ contract: '300', site: '70', claimed: '60' })).toEqual({ proposed: '60', gap: '0', reasons: [] });
    const over = compareClaim({ contract: '100', site: '150', claimed: '130' });
    expect(over.proposed).toBe('100');
    expect(over.reasons).toEqual([{ kind: 'over-contract', count: '30' }]);
  });
  it('certifying beyond the site needs a reason', () => {
    expect(certifyIssue('90', '70', null)).toBe('over-site');
    expect(certifyIssue('90', '70', 'Client measured on site, minutes M-12')).toBeNull();
    expect(certifyIssue('70', '70', null)).toBeNull();
    expect(certifyIssue('90', null, null)).toBeNull();
  });
});
