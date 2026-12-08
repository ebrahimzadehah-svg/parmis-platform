import { describe, expect, it } from 'vitest';
import { CFIHOS_TABLES, decodeCsv, readCsv, refRows, refSearch, type RefTableSpec } from '../src/refdata';

/* The fixtures are made up for the test, in the publisher's table shape: no publisher's data is in PAX's code. */
const SPEC: RefTableSpec = { key: 'widget', file: /widget v[\d.]+\.csv$/i, code: 'unique code', short: 'short', name: 'widget name', parent: 'parent name', data: ['definition', 'synonym'] };
const PAIR: RefTableSpec = { key: 'widget-part', file: /x/, code: ['widget code', 'part code'], parent: 'widget code', name: 'part name', data: [] };

describe('reference data (E-2l)', () => {
  it('CSV: quotes, doubled quotes, commas and line breaks inside quotes, CRLF or LF, a byte order mark, no empty last row', () => {
    expect(readCsv('a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
    expect(readCsv('﻿a,b\n"x, y","say ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    expect(readCsv('a\n"two\nlines"\n')).toEqual([['a'], ['two\nlines']]);
    expect(readCsv('a,b,c\n1,,3')).toEqual([['a', 'b', 'c'], ['1', '', '3']]);
    expect(readCsv('a\r\n\r\n')).toEqual([['a']]);
    expect(readCsv('a,b\n1,"2"\r\n3,4')).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
    /* a quote inside a field that did not start with one is a character */
    expect(readCsv('a,b\n12" pipe,x')).toEqual([['a', 'b'], ['12" pipe', 'x']]);
  });
  it('the bytes: UTF-8 when valid, else Windows-1252 (an en dash saved by a spreadsheet)', () => {
    expect(decodeCsv(new TextEncoder().encode('pompe – é'))).toBe('pompe – é');
    expect(decodeCsv(new Uint8Array([0x61, 0x96, 0x62, 0xe9]))).toBe('a–bé');
  });
  it('a table: every named column needed, rows with code and name, the first of a code kept, long values cut, empty lines no rows', () => {
    const csv = readCsv([
      'parent name,unique code,widget name,short,definition,synonym,other',
      'device,W-1,spinner,SP,"Turns, fast",whirl,x',
      ',W-2,stopper,,,,',
      'device,,nameless,,,,',
      'device,W-3,,,,,',
      'device,W-1,again,,,,',
      ',,,,,,',
      `,W-4,${'n'.repeat(400)},${'s'.repeat(50)},${'d'.repeat(5000)},,`,
    ].join('\n'));
    const r = refRows(SPEC, csv);
    expect(r.missing).toEqual([]);
    expect(r.skipped).toBe(2);
    expect(r.duplicates).toBe(1);
    expect(r.rows.slice(0, 2)).toEqual([
      { code: 'W-1', short: 'SP', name: 'spinner', parent: 'device', data: { definition: 'Turns, fast', synonym: 'whirl' } },
      { code: 'W-2', short: null, name: 'stopper', parent: null, data: {} },
    ]);
    const long = r.rows[2]!;
    expect([long.name.length, long.short!.length, long.data.definition!.length]).toEqual([300, 40, 4000]);
    /* a header without a named column: nothing is read, and the columns are named */
    expect(refRows(SPEC, readCsv('unique code,widget name\nW-1,x'))).toEqual({ rows: [], missing: ['short', 'parent name', 'definition', 'synonym'], skipped: 0, duplicates: 0 });
    /* a composite code from two columns; one of them empty: no row */
    expect(refRows(PAIR, readCsv('widget code,part code,part name\nW-1,P-1,cog\nW-1,,lost\nW-1,P-2,gear')).rows.map((x) => [x.code, x.parent])).toEqual([['W-1|P-1', 'W-1'], ['W-1|P-2', 'W-1']]);
    expect(refRows(SPEC, [])).toMatchObject({ rows: [] });
  });
  it('search: every word in the name, an exact code or short code first, then names that start with the query', () => {
    const rows = [{ code: 'C-3', short: 'PT', name: 'pressure transmitter' }, { code: 'C-1', short: null, name: 'absolute pressure transmitter' }, { code: 'C-2', short: null, name: 'pump' }, { code: 'C-9', short: 'XP', name: 'transmitter, pressure differential' }];
    expect(refSearch(rows, 'pressure transmitter').map((r) => r.code)).toEqual(['C-3', 'C-1', 'C-9']);
    expect(refSearch(rows, 'pt').map((r) => r.code)).toEqual(['C-3']);
    expect(refSearch(rows, 'c-2').map((r) => r.code)).toEqual(['C-2']);
    expect(refSearch(rows, 'TRANS').map((r) => r.code)).toEqual(['C-9', 'C-1', 'C-3']);
    expect(refSearch(rows, '  ').map((r) => r.code)).toEqual(['C-1', 'C-3', 'C-2', 'C-9']);
    expect(refSearch(rows, '', 2)).toHaveLength(2);
    expect(refSearch(rows, 'valve')).toEqual([]);
    /* every word, not any */
    expect(refSearch(rows, 'pressure pump')).toEqual([]);
    /* an exact short code first, before a name that starts with the query */
    expect(refSearch([...rows, { code: 'C-7', short: 'PUMP', name: 'zeta skid' }], 'pump').map((r) => r.code)).toEqual(['C-7', 'C-2']);
  });
  it('the CFIHOS tables: each names a file, a code and a name, and the keys are distinct', () => {
    expect(new Set(CFIHOS_TABLES.map((t) => t.key)).size).toBe(CFIHOS_TABLES.length);
    expect(CFIHOS_TABLES.map((t) => t.key)).toEqual(expect.arrayContaining(['tag-class', 'document-type', 'tag-class-property', 'class-document']));
    /* one file each: the document type table is not the discipline–document type table */
    const files = ['X CORE document type v2.0.csv', 'X CORE discipline document type v2.0.csv', 'X CORE discipline v2.0.csv', 'X CORE tag class v2.0.csv', 'X CORE tag class property v2.0.csv', 'X CORE equipment class v2.0.csv', 'X CORE equipment class property v2.0.csv'];
    for (const k of ['document-type', 'discipline', 'tag-class', 'tag-class-property', 'equipment-class']) expect(files.filter((f) => CFIHOS_TABLES.find((t) => t.key === k)!.file.test(f))).toHaveLength(1);
  });
});
