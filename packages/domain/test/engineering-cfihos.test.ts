import { describe, expect, it } from 'vitest';
import { bookZipPlan, classMapIssues, csv, csvCell, dataGaps, zipSafe, type BookFile, handoverTables, normTag, tagIssues, toLatinNumber, valueIssues, tagMapping, tagsFromRows, tagsToRows, type HDoc, type HLink, type HRev, type HTag } from '../src/engineering-cfihos';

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
      tagsWithoutValues: [],
    });
    expect(dataGaps({ docs: [D({})], tags: [T({})], links: [{ document: 'A-ME-DAT-001', tag: 'P-101A' }], classes: { datasheet: 'DS' } }))
      .toEqual({ unmapped: [], tagsWithoutClass: [], tagsWithoutDocument: [], documentsWithoutTag: [], tagsWithoutValues: [] });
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
    expect(t.map((x) => x.name)).toEqual(['tags.csv', 'documents.csv', 'document-revisions.csv', 'document-tags.csv', 'tag-properties.csv']);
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

describe('the tag register to and from Excel (E-2n)', () => {
  it('the columns in any of the three languages; number and description needed', () => {
    expect(tagMapping(['Tag Number', 'Description', 'Tag-Class', 'CFIHOS code', 'Disc.', 'Documents', 'Other'])).toEqual(['number', 'description', 'tagClass', 'classCode', 'discipline', 'documents', null]);
    expect(tagMapping(['شماره‌ی تگ', 'شرح', 'کلاس', 'کد کلاس', 'رشته', 'مدارک'])).toEqual(['number', 'description', 'tagClass', 'classCode', 'discipline', 'documents']);
    expect(tagMapping(['شماره تگ', 'شرح'])).toEqual(['number', 'description']);
    expect(tagMapping(['Repère', 'Désignation', 'Classe'])).toEqual(['number', 'description', 'tagClass']);
    /* a field read once: the second column of the same name is not read */
    expect(tagMapping(['tag', 'tag', 'description'])).toEqual(['number', null, 'description']);
    expect(tagsFromRows([['Description']]).issues).toEqual([{ row: 1, field: 'sheet', code: 'no-number-column' }]);
    expect(tagsFromRows([['Tag']]).issues).toEqual([{ row: 1, field: 'sheet', code: 'no-description-column' }]);
    expect(tagsFromRows([]).issues).toHaveLength(2);
  });
  it('each row: the number as on the plant, Persian digits read, documents split, every problem with its Excel row', () => {
    const r = tagsFromRows([
      ['Tag', 'Description', 'Class', 'Class code', 'Discipline', 'Documents'],
      [' p-101a ', 'Feed pump A', 'centrifugal pump', 'CFIHOS-30000521', 'me', 'a-me-dat-001; A-ST-DWG-001, a-me-dat-001'],
      ['', '', '', '', '', ''],
      ['۱۰-PT-۰۰۱', 'Pressure transmitter', '', '', '', ''],
      ['P-101A', 'Again', '', '', '', ''],
      ['', 'No number', '', '', '', ''],
      ['-X', 'Bad number', '', '', '', ''],
      ['P-200', '', '', '', '', ''],
      ['P-201', 'x'.repeat(201), '', '', '', ''],
      ['P-202', 'Class too long', 'c'.repeat(61), '', '', ''],
      ['P-203', 'Bad discipline', '', '', 'M1', ''],
      ['P-204', 'Bad document', '', '', '', 'A B'],
    ]);
    expect(r.tags).toEqual([
      { row: 2, number: 'P-101A', description: 'Feed pump A', tagClass: 'centrifugal pump', classCode: 'CFIHOS-30000521', discipline: 'ME', documents: ['A-ME-DAT-001', 'A-ST-DWG-001'] },
      { row: 4, number: '10-PT-001', description: 'Pressure transmitter', tagClass: null, classCode: null, discipline: null, documents: [] },
    ]);
    expect(r.issues).toEqual([
      { row: 5, field: 'number', code: 'duplicate' },
      { row: 6, field: 'number', code: 'required' },
      { row: 7, field: 'number', code: 'number' },
      { row: 8, field: 'description', code: 'required' },
      { row: 9, field: 'description', code: 'description' },
      { row: 10, field: 'tagClass', code: 'class' },
      { row: 11, field: 'discipline', code: 'discipline' },
      { row: 12, field: 'documents', code: 'document' },
    ]);
  });
  it('the register as a sheet reads back the same', () => {
    const labels = { number: 'Tag', description: 'Description', tagClass: 'Class', classCode: 'Class code', discipline: 'Discipline', documents: 'Documents', state: 'State' };
    const rows = tagsToRows([{ number: 'P-101A', description: 'Feed pump', tagClass: 'centrifugal pump', classCode: 'dexpi:ProcessEquipment.CentrifugalPump', discipline: 'ME', documents: ['A-1', 'B-2'], state: 'active' }], labels);
    expect(rows[1]).toEqual(['P-101A', 'Feed pump', 'centrifugal pump', 'dexpi:ProcessEquipment.CentrifugalPump', 'ME', 'A-1; B-2', 'active']);
    expect(tagsFromRows(rows as string[][]).tags).toEqual([{ row: 2, number: 'P-101A', description: 'Feed pump', tagClass: 'centrifugal pump', classCode: 'dexpi:ProcessEquipment.CentrifugalPump', discipline: 'ME', documents: ['A-1', 'B-2'] }]);
  });
});

describe('tag property values (E-2o)', () => {
  it('a value is written; a number property takes a number, Persian digits and separator read; a unit is short', () => {
    expect(valueIssues({ value: '120', unit: 'm3/h' }, 'Number')).toEqual([]);
    expect(valueIssues({ value: '۱۲۰٫۵', unit: null }, 'Number')).toEqual([]);
    expect(valueIssues({ value: '-1.5e3', unit: null }, 'number')).toEqual([]);
    expect(valueIssues({ value: '12,5', unit: null }, 'Number')).toEqual([]);
    expect(valueIssues({ value: 'about 120', unit: null }, 'Number')).toEqual(['number']);
    expect(valueIssues({ value: '1.2.3', unit: null }, 'Number')).toEqual(['number']);
    expect(valueIssues({ value: 'about 120', unit: null }, 'Text')).toEqual([]);
    expect(valueIssues({ value: 'about 120', unit: null }, null)).toEqual([]);
    expect(valueIssues({ value: '  ', unit: null }, null)).toEqual(['value']);
    expect(valueIssues({ value: 'x'.repeat(201), unit: null }, null)).toEqual(['value']);
    expect(valueIssues({ value: 'x'.repeat(200), unit: 'u'.repeat(41) }, null)).toEqual(['unit']);
    expect(toLatinNumber(' ۱۲٫۵ ')).toBe('12.5');
  });
  it('the values travel in the fifth table, live tags only, in order; a classed tag without any value is a gap', () => {
    const values = [{ tag: 'P-2', property: 'RP-2', name: 'design pressure', value: ' 16 ', unit: 'bar' }, { tag: 'P-2', property: 'RP-1', name: 'rated flow', value: '120', unit: null }, { tag: 'X-1', property: 'RP-1', name: 'rated flow', value: '9', unit: null }, { tag: 'P-2', property: 'RP-3', name: 'empty', value: ' ', unit: null }];
    const t = handoverTables({ project: 'EP', docs: [], revs: [], tags: [T({ number: 'P-2', classCode: 'RC-1' }), T({ number: 'X-1', void: true })], links: [], classes: {}, values });
    expect(t[4]!.rows).toEqual([['P-2', 'RP-1', 'rated flow', '120', null], ['P-2', 'RP-2', 'design pressure', '16', 'bar']]);
    const tags = [T({ number: 'P-1', classCode: 'RC-1' }), T({ number: 'P-2', classCode: 'RC-1' }), T({ number: 'P-3', classCode: null }), T({ number: 'P-4', classCode: 'RC-1', void: true })];
    expect(dataGaps({ docs: [], tags, links: [], classes: {}, values }).tagsWithoutValues).toEqual(['P-1']);
    expect(dataGaps({ docs: [], tags: [T({ number: 'P-2', classCode: 'RC-1' })], links: [], classes: {}, values: [{ tag: 'P-2', property: 'RP-3', name: 'x', value: ' ', unit: null }] }).tagsWithoutValues).toEqual(['P-2']);
  });
});

describe('the handover book\'s ZIP plan (E-2d; DEF-092, DEF-093)', () => {
  const F = (o: Partial<BookFile>): BookFile => ({ section: 'ME', number: 'A-ME-DAT-001', clientNumber: null, title: 'Pump data sheet', rev: '0', purpose: 'IFC', code: '1', issuedOn: '2026-11-01', revisionId: 'r1', file: { id: 'f1', name: 'dat.pdf', sha256: 'aa' }, ...o });
  it('DEF-092: every index cell is written by csvCell, so a title that starts like a formula is not run', () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(3)).toBe('3');
    /* the browser's rules (packages/ui csvCell): a negative number stays a number; ";" and edge spaces are quoted */
    expect(csvCell('-1500')).toBe('-1500');
    expect(csvCell('-12.5')).toBe('-12.5');
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell('-x')).toBe("'-x");
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell(' lead')).toBe('" lead"');
    expect(csvCell(new Date('2026-12-11T00:00:00Z'))).toBe('2026-12-11T00:00:00.000Z');
    const p = bookZipPlan([F({ title: '=HYPERLINK("http://x")', clientNumber: '+CL-1' })]);
    const row = p.index.split('\r\n')[1]!;
    expect(row).toContain('"\'=HYPERLINK(""http://x"")"');
    expect(row).toContain("'+CL-1");
    expect(p.index.startsWith('﻿section,number,')).toBe(true);
  });
  it('DEF-093: no path leaves its folder: "." and ".." sections or numbers become "_", refused characters "_"', () => {
    expect(bookZipPlan([F({ section: '..' })]).entries[0]!.name).toBe('_/A-ME-DAT-001_0__dat.pdf');
    expect(bookZipPlan([F({ section: '.' })]).entries[0]!.name.startsWith('_/')).toBe(true);
    expect(bookZipPlan([F({ section: '../..' })]).entries[0]!.name).toBe('.._../A-ME-DAT-001_0__dat.pdf');
    expect(bookZipPlan([F({ section: 'ME', file: { id: 'f', name: '../../evil.sh', sha256: null } })]).entries[0]!.name).toBe('ME/A-ME-DAT-001_0__.._.._evil.sh');
    expect(zipSafe('  ')).toBe('_');
    expect(zipSafe('...')).toBe('_');
    expect(zipSafe('a:b*c')).toBe('a_b_c');
    expect(bookZipPlan([F({})]).entries).toEqual([{ name: 'ME/A-ME-DAT-001_0__dat.pdf', fileId: 'f1', revisionId: 'r1' }]);
  });
});

/* DEF-092 follow-up: the server's and the browser's csvCell keep the same rules (two copies, one per package layer) */
describe('csvCell parity with the browser (packages/ui)', () => {
  it('gives the same field for every input', async () => {
    const ui = await import('../../ui/src/table/logic');
    const inputs: unknown[] = ['=1+1', '-1500', '-12.5', '-x', '+3', '@SUM(A1)', '\tx', 'a;b', 'a,b', ' a ', 'say "hi"', 'two\nlines', 'plain', '', 0, -3, 12.5, new Date('2026-12-11T00:00:00Z'), null, undefined, true];
    expect(inputs.map((v) => csvCell(v))).toEqual(inputs.map((v) => ui.csvCell(v)));
  });
});
