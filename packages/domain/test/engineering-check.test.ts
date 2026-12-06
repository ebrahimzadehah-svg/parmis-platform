import { describe, expect, it } from 'vitest';
import { CODE_PRESETS, revisionCheck, type RevFacts } from '../src/engineering';

const R = (id: string, code: string, purpose: RevFacts['purpose'], state: RevFacts['state'], clientCode: string | null = null): RevFacts => ({ id, code, purpose, state, issuedOn: state === 'issued' || state === 'superseded' ? '2026-11-01' : null, clientCode });
const pax = CODE_PRESETS.pax;

describe('the check of a printed revision (E-2h)', () => {
  const revs = [R('a', 'A', 'IFA', 'superseded', '2'), R('b', '0', 'IFC', 'issued', '1'), R('c', '1', null, 'draft')];
  it('the current revision for construction, approved by the client: usable', () => {
    expect(revisionCheck('b', revs, true, pax)).toEqual({ kind: 'current', usable: true });
  });
  it('an earlier revision: superseded, with the current one named', () => {
    expect(revisionCheck('a', revs, true, pax)).toEqual({ kind: 'superseded', current: '0' });
  });
  it('a revision not yet issued, a cancelled one, one of another document', () => {
    expect(revisionCheck('c', revs, true, pax)).toEqual({ kind: 'not-issued' });
    expect(revisionCheck('x', [R('x', 'B', 'IFR', 'cancelled')], true, pax)).toEqual({ kind: 'cancelled' });
    expect(revisionCheck('zz', revs, true, pax)).toBeNull();
  });
  it('current but not for construction, and why', () => {
    expect(revisionCheck('d', [R('d', 'A', 'IFR', 'issued')], true, pax)).toEqual({ kind: 'current', usable: false, reason: 'not-for-construction' });
    expect(revisionCheck('d', [R('d', '0', 'IFC', 'issued')], true, pax)).toEqual({ kind: 'current', usable: false, reason: 'awaiting-client' });
    expect(revisionCheck('d', [R('d', '0', 'IFC', 'issued', '3')], true, pax)).toEqual({ kind: 'current', usable: false, reason: 'client-rejected' });
    /* no client approval required: issued for construction is enough */
    expect(revisionCheck('d', [R('d', '0', 'IFC', 'issued')], false, pax)).toEqual({ kind: 'current', usable: true });
  });
  it('an issued revision that is not the latest issued is superseded even before its state says so', () => {
    expect(revisionCheck('e', [R('e', 'A', 'IFC', 'issued', '1'), R('f', 'B', 'IFC', 'issued', '1')], true, pax)).toEqual({ kind: 'superseded', current: 'B' });
  });
});
