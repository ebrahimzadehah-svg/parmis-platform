import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { zipStored } from '../src/modules/engineering/application/zip';

/* E-2d: the handover book's ZIP, written without a library, read back by the system's unzip */
describe('a ZIP of stored files (ADR-089 E-2d)', () => {
  it('is a valid archive with every file, Persian names included, and a name used twice kept apart', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pax-zip-'));
    const z = zipStored([
      { name: '00_INDEX.csv', bytes: new TextEncoder().encode('a,b\r\n1,2\r\n') },
      { name: 'ST/A-ST-DWG-001_1__نقشه.pdf', bytes: new Uint8Array([37, 80, 68, 70, 0, 255, 1, 2]) },
      { name: 'ST/A-ST-DWG-001_1__نقشه.pdf', bytes: new Uint8Array([9, 9]) },
    ], new Date(2026, 11, 5, 10, 30, 0));
    const f = join(dir, 'book.zip');
    writeFileSync(f, z);
    expect(execFileSync('unzip', ['-tq', f]).toString()).toMatch(/No errors detected/);
    /* the names as UTF-8 (flag bit 11), read by Python's zipfile (the system unzip of macOS shows them as bytes) */
    const list = JSON.parse(execFileSync('python3', ['-c', 'import json,sys,zipfile; print(json.dumps([i.filename for i in zipfile.ZipFile(sys.argv[1]).infolist()]))', f]).toString());
    expect(list).toEqual(['00_INDEX.csv', 'ST/A-ST-DWG-001_1__نقشه.pdf', 'ST/A-ST-DWG-001_1__نقشه (2).pdf']);
    expect(execFileSync('unzip', ['-p', f, '00_INDEX.csv']).toString()).toBe('a,b\r\n1,2\r\n');
  });
  it('an empty book is still a valid archive', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pax-zip-'));
    const f = join(dir, 'empty.zip');
    writeFileSync(f, zipStored([]));
    expect(execFileSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(len(z.infolist()), z.testzip())', f]).toString().trim()).toBe('0 None');
  });
  it('DEF-093: no entry lands outside the folder it is unpacked in: "." and ".." and empty segments are dropped', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pax-zip-'));
    const z = zipStored([
      { name: '../../evil.txt', bytes: new TextEncoder().encode('x') },
      { name: 'ST/./../a.txt', bytes: new TextEncoder().encode('y') },
      { name: '\\\\server\\share\\b.txt', bytes: new TextEncoder().encode('z') },
      { name: '..', bytes: new TextEncoder().encode('w') },
      { name: '../ST/a.txt', bytes: new TextEncoder().encode('v') },
    ]);
    const f = join(dir, 'book.zip');
    writeFileSync(f, z);
    const list = JSON.parse(execFileSync('python3', ['-c', 'import json,sys,zipfile; print(json.dumps([i.filename for i in zipfile.ZipFile(sys.argv[1]).infolist()]))', f]).toString());
    expect(list).toEqual(['evil.txt', 'ST/a.txt', 'server/share/b.txt', '_', 'ST/a (2).txt']);
    expect(list.every((n: string) => !n.split('/').includes('..') && !n.startsWith('/'))).toBe(true);
  });
});
