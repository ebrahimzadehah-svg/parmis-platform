import { describe, expect, it } from 'vitest';
import { CODE_PRESETS, type RevFacts } from '../src/engineering';
import { bookIndex, handoverGaps, readiness, sectionOf, type HandoverDoc } from '../src/engineering-handover';

const pax = CODE_PRESETS.pax;
const R = (code: string, purpose: RevFacts['purpose'], state: RevFacts['state'], clientCode: string | null = null, issuedOn = '2026-03-01'): RevFacts => ({ id: code, code, purpose, state, issuedOn, clientCode });
const D = (x: Partial<HandoverDoc> = {}): HandoverDoc => ({ docType: 'drawing', status: 'active', handoverRequired: true, needsCode: true, openComments: 0, ...x });

describe('a document ready to hand over (E-2d, ADR-089)', () => {
  it('a drawing is ready once issued as built and approved, with no comment open', () => {
    expect(handoverGaps(D(), [R('0', 'IFC', 'superseded', '1'), R('1', 'ABD', 'issued', '1', '2026-04-01')], pax, true)).toEqual([]);
  });
  it('a drawing issued for construction only lacks its as-built; one not approved lacks the approval; open comments are named', () => {
    expect(handoverGaps(D(), [R('0', 'IFC', 'issued', '1')], pax, true)).toEqual(['as-built-missing']);
    expect(handoverGaps(D(), [R('1', 'ABD', 'issued', null)], pax, true)).toEqual(['not-approved']);
    expect(handoverGaps(D({ openComments: 2 }), [R('1', 'ABD', 'issued', '3')], pax, true)).toEqual(['not-approved', 'open-comments']);
    /* a single comment left open is enough to hold it back */
    expect(handoverGaps(D({ openComments: 1 }), [R('1', 'ABD', 'issued', '1')], pax, true)).toEqual(['open-comments']);
  });
  it('nothing issued is not issued; a project that asks no as-built takes the approved construction issue', () => {
    expect(handoverGaps(D(), [R('A', 'IFA', 'draft')], pax, true)).toEqual(['not-issued']);
    expect(handoverGaps(D(), [R('0', 'IFC', 'issued', '1')], pax, false)).toEqual([]);
  });
  it('a specification needs no as-built; a document that needs no code is ready when issued; cancelled or kept out is not counted', () => {
    expect(handoverGaps(D({ docType: 'specification' }), [R('B', 'IFA', 'issued', '1')], pax, true)).toEqual([]);
    expect(handoverGaps(D({ docType: 'report', needsCode: false }), [R('0', 'IFI', 'issued')], pax, true)).toEqual([]);
    expect(handoverGaps(D({ status: 'cancelled' }), [], pax, true)).toBeNull();
    expect(handoverGaps(D({ handoverRequired: false }), [], pax, true)).toBeNull();
  });
});

describe('readiness and the handover book (E-2d)', () => {
  it('the share ready, overall and by section, with the gaps counted; documents not counted stay out', () => {
    const r = readiness([{ section: 'CV', gaps: [] }, { section: 'CV', gaps: ['as-built-missing'] }, { section: 'ME', gaps: ['not-approved', 'open-comments'] }, { section: 'ME', gaps: null }]);
    expect(r.all).toEqual({ counted: 3, ready: 1, share: 0.333, gaps: { 'not-issued': 0, 'as-built-missing': 1, 'not-approved': 1, 'open-comments': 1 } });
    expect(r.bySection.map((x) => [x.section, x.counted, x.ready])).toEqual([['CV', 2, 1], ['ME', 1, 0]]);
    expect(readiness([]).all.share).toBeNull();
  });
  it('the book is in index order; what is not ready is listed apart; a document files under its section or its discipline', () => {
    const L = (number: string, section: string, ready: boolean) => ({ documentId: number, number, title: number, section, ready, gaps: ready ? [] : ['as-built-missing' as const] });
    const b = bookIndex([L('B-2', 'ST', true), L('A-9', 'CV', true), L('B-1', 'ST', false), L('A-1', 'ST', true)]);
    expect(b.included.map((x) => x.number)).toEqual(['A-9', 'A-1', 'B-2']);
    expect(b.missing.map((x) => x.number)).toEqual(['B-1']);
    expect(sectionOf({ handoverSection: ' 03-PIPING ', discipline: 'ME' })).toBe('03-PIPING');
    expect(sectionOf({ handoverSection: null, discipline: 'ME' })).toBe('ME');
  });
});
