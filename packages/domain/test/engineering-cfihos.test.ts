import { describe, expect, it } from 'vitest';
import { classMapIssues, csv, dataGaps, handoverTables, normTag, tagIssues, type HDoc, type HLink, type HRev, type HTag } from '../src/engineering-cfihos';

const T = (o: Partial<HTag>): HTag => ({ number: 'P-101A', description: 'Feed pump', tagClass: 'PUMP-CENTRIFUGAL', discipline: 'ME', void: false, ...o });
const D = (o: Partial<HDoc>): HDoc => ({ number: 'A-ME-DAT-001', title: 'Pump datasheet', docType: 'datasheet', discipline: 'ME', originator: 'own', clientNumber: null, cancelled: false, ...o });
const R = (o: Partial<HRev>): HRev => ({ document: 'A-ME-DAT-001', code: '0', state: 'issued', purpose: 'IFC', issuedOn: '2026-11-01', clientCode: '1', files: [{ name: 'dat.pdf', sha256: 'aa' }], ...o });

describe('tag register and structured handover (E-2k)', () => {
  it('a tag number is written as on the plant, unique in the project, with a description and an optional class', () => {
    expect(normTag('  p-101a ')).toBe('P-101A');
    expect(normTag('fv  2001')).toBe('FV 2001');
    expect(tagIssues(T({}), [])).toEqual([]);
    expect(tagIssues(T({ number: '10-PT-001/B' }), [])).toEqual([]);
    expect(tagIssues(T({ number: 'p-101a' }), ['P-101A'])).toEqual(['duplicate']);
    expect(tagIssues(T({ number: 'P-101A' }), [' p-101a'])).toEqual(['duplicate']);
    expect(tagIssues(T({ number: '' }), [])).toEqual(['number']);
    expect(tagIssues(T({ number: '-P1' }), [])).toEqual(['number']);
    expect(tagIssues(T({ number: 'پمپ ۱' }), [])).toEqual(['number']);
    expect(tagIssues(T({ number: 'A'.repeat(61) }), [])).toEqual(['number']);
    expect(tagIssues(T({ number: 'A'.repeat(60) }), [])).toEqual([]);
    expect(tagIssues(T({ description: '  ' }), [])).toEqual(['description']);
    expect(tagIssues(T({ description: 'x'.repeat(201) }), [])).toEqual(['description']);
    expect(tagIssues(T({ tagClass: null }), [])).toEqual([]);
    expect(tagIssues(T({ tagClass: ' ' }), [])).toEqual(['class']);
    expect(tagIssues(T({ tagClass: 'C'.repeat(61) }), [])).toEqual(['class']);
    /* a bad number is not also a duplicate */
    expect(tagIssues(T({ number: '' }), [''])).toEqual(['number']);
  });
  it('the client\'s document classes: for PAX\'s own types only, codes of letters, digits and separators', () => {
    const types = ['drawing', 'datasheet'];
    expect(classMapIssues({ drawing: 'DWG', datasheet: 'B01.03' }, types)).toEqual([]);
    expect(classMapIssues({ drawing: '', datasheet: 'DS' }, types)).toEqual(['drawing']);
    expect(classMapIssues({ widget: 'W' }, types)).toEqual(['widget']);
    expect(classMapIssues({ drawing: 'X'.repeat(31) }, types)).toEqual(['drawing']);
    expect(classMapIssues({ drawing: 'X'.repeat(30) }, types)).toEqual([]);
    expect(classMapIssues({ drawing: '=CMD()' }, types)).toEqual(['drawing']);
  });
  it('the gaps before handover: types without a class, tags without a class or a document, plant documents without a tag', () => {
    const docs = [D({}), D({ number: 'A-ST-DWG-001', docType: 'drawing', discipline: 'ST' }), D({ number: 'A-GN-RPT-001', docType: 'report' }), D({ number: 'A-ME-DAT-009', cancelled: true })];
    const tags = [T({}), T({ number: 'P-101B', tagClass: null }), T({ number: 'P-999', void: true })];
    const links: HLink[] = [{ document: 'A-ME-DAT-001', tag: 'P-101A' }, { document: 'A-ME-DAT-009', tag: 'P-101B' }, { document: 'A-GN-RPT-001', tag: 'P-999' }];
    expect(dataGaps({ docs, tags, links, classes: { datasheet: 'DS' } })).toEqual({
      unmapped: ['drawing', 'report'], tagsWithoutClass: ['P-101B'],
      /* a link from a cancelled document does not count */
      tagsWithoutDocument: ['P-101B'],
      /* a report need not describe a tag; the cancelled data sheet is not asked for */
      documentsWithoutTag: ['A-ST-DWG-001'],
    });
    expect(dataGaps({ docs: [D({})], tags: [T({})], links: [{ document: 'A-ME-DAT-001', tag: 'P-101A' }], classes: { datasheet: 'DS' } }))
      .toEqual({ unmapped: [], tagsWithoutClass: [], tagsWithoutDocument: [], documentsWithoutTag: [] });
    expect(dataGaps({ docs: [D({})], tags: [], links: [], classes: { datasheet: '  ' } }).unmapped).toEqual(['datasheet']);
    /* the type of a cancelled document is not asked for */
    expect(dataGaps({ docs: [D({}), D({ number: 'M-1', docType: 'model', cancelled: true })], tags: [], links: [], classes: { datasheet: 'DS' } }).unmapped).toEqual([]);
  });
  it('CSV: quoted when needed, CRLF, a byte order mark, and no formula run by a spreadsheet', () => {
    expect(csv(['a', 'b'], [['x', 1], [null, 'y']])).toBe('﻿a,b\r\nx,1\r\n,y\r\n');
    expect(csv(['a'], [['say "hi", ok']])).toBe('﻿a\r\n"say ""hi"", ok"\r\n');
    expect(csv(['a'], [['two\nlines']])).toBe('﻿a\r\n"two\nlines"\r\n');
    expect(csv(['a'], [['=1+1'], ['-x'], ['@SUM'], ['+3'], ['۱۲ پمپ']])).toBe('﻿a\r\n\'=1+1\r\n\'-x\r\n\'@SUM\r\n\'+3\r\n۱۲ پمپ\r\n');
  });
  it('the four linked tables: live rows only, the client\'s class, one row per file of each issued revision, in number order', () => {
    const t = handoverTables({
      project: 'EP',
      docs: [D({ number: 'B-1', docType: 'drawing', clientNumber: 'CL-77', title: 'Plan, level 1' }), D({}), D({ number: 'C-9', cancelled: true })],
      revs: [R({ code: 'A', state: 'superseded', issuedOn: '2026-10-01', clientCode: '2' }), R({ files: [{ name: 'dat.pdf', sha256: 'aa' }, { name: 'dat.xlsx', sha256: 'bb' }] }), R({ code: '1', state: 'draft', issuedOn: null }),
        R({ document: 'B-1', code: 'P1', state: 'issued', files: [] }), R({ document: 'C-9', code: '0' })],
      tags: [T({ number: 'P-102', classCode: 'RC-301' }), T({}), T({ number: 'X-1', void: true })],
      links: [{ document: 'A-ME-DAT-001', tag: 'P-102' }, { document: 'A-ME-DAT-001', tag: 'P-101A' }, { document: 'A-ME-DAT-001', tag: 'P-101A' }, { document: 'C-9', tag: 'P-101A' }, { document: 'B-1', tag: 'X-1' }],
      classes: { drawing: 'DWG', datasheet: ' DS ' },
    });
    expect(t.map((x) => x.name)).toEqual(['tags.csv', 'documents.csv', 'document-revisions.csv', 'document-tags.csv']);
    expect(t[0]!.rows).toEqual([['EP', 'P-101A', 'Feed pump', 'PUMP-CENTRIFUGAL', null, 'ME'], ['EP', 'P-102', 'Feed pump', 'PUMP-CENTRIFUGAL', 'RC-301', 'ME']]);
    expect(t[1]!.rows).toEqual([['EP', 'A-ME-DAT-001', null, 'Pump datasheet', 'DS', 'datasheet', 'ME', 'own'], ['EP', 'B-1', 'CL-77', 'Plan, level 1', 'DWG', 'drawing', 'ME', 'own']]);
    expect(t[2]!.rows).toEqual([
      ['A-ME-DAT-001', 'A', 'superseded', 'IFC', '2026-10-01', '2', 'dat.pdf', 'aa'],
      ['A-ME-DAT-001', '0', 'issued', 'IFC', '2026-11-01', '1', 'dat.pdf', 'aa'],
      ['A-ME-DAT-001', '0', 'issued', 'IFC', '2026-11-01', '1', 'dat.xlsx', 'bb'],
      ['B-1', 'P1', 'issued', 'IFC', '2026-11-01', '1', null, null],
    ]);
    expect(t[3]!.rows).toEqual([['A-ME-DAT-001', 'P-101A'], ['A-ME-DAT-001', 'P-102']]);
    /* an unmapped type exports with no class rather than a made-up one */
    expect(handoverTables({ project: 'EP', docs: [D({})], revs: [], tags: [], links: [], classes: {} })[1]!.rows[0]![4]).toBeNull();
  });
});
