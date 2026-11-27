import { describe, expect, it } from 'vitest';
import { cleanFileName, detectFileType } from '../src/files';

const b = (...x: (number | string)[]) => new Uint8Array(x.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v])));
/* a minimal ZIP local header for an entry name */
const zip = (name: string) => { const h = new Uint8Array(30 + name.length); h.set([0x50, 0x4b, 0x03, 0x04]); h[26] = name.length; h.set([...name].map((c) => c.charCodeAt(0)), 30); return h; };

describe('file types (SECURITY_ARCHITECTURE 7-5)', () => {
  it('recognises the allowed types from their content', () => {
    expect(detectFileType(b('%PDF-1.7\n'))?.kind).toBe('pdf');
    expect(detectFileType(b(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a, 0))?.mime).toBe('image/png');
    expect(detectFileType(b(0xff, 0xd8, 0xff, 0xe0))?.ext).toBe('jpg');
    expect(detectFileType(zip('word/document.xml'))?.ext).toBe('docx');
    expect(detectFileType(zip('xl/workbook.xml'))?.kind).toBe('excel');
    expect(detectFileType(zip('photos/a.jpg'))?.kind).toBe('archive');
    expect(detectFileType(b('AC1032', 0, 0))?.kind).toBe('drawing');
    expect(detectFileType(b('code;name\n1;a\n'), 'list.csv')?.mime).toBe('text/csv');
  });

  it('refuses what is not on the list, whatever the name says', () => {
    expect(detectFileType(b('<html><script>alert(1)</script>'), 'report.pdf')).toBeNull();
    expect(detectFileType(b('<svg onload="x()">'), 'logo.png')).toBeNull();
    expect(detectFileType(b('<?xml version="1.0"?><svg/>'), 'list.txt')).toBeNull();
    expect(detectFileType(b('MZ', 0x90, 0), 'invoice.pdf')).toBeNull();
    expect(detectFileType(b('#!/bin/sh\nrm -rf /'), 'run.sh')).toBeNull();
    expect(detectFileType(b('a', 0, 'b'), 'x.txt')).toBeNull();
    expect(detectFileType(new Uint8Array(0), 'empty.txt')).toBeNull();
  });

  it('cleans names: no path, no control or direction characters, the extension of the real type', () => {
    const pdf = detectFileType(b('%PDF-1.4'))!;
    expect(cleanFileName('../../etc/passwd', pdf)).toBe('passwd.pdf');
    expect(cleanFileName('C:\\Users\\a\\scan\u202eexe.pdf', pdf)).toBe('scanexe.pdf');
    expect(cleanFileName('گزارش  بازدید.PDF', pdf)).toBe('گزارش بازدید.pdf');
    expect(cleanFileName('photo.exe', detectFileType(b(0xff, 0xd8, 0xff))!)).toBe('photo.jpg');
  });
});
