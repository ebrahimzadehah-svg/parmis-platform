/* Minimal Office Open XML spreadsheet (.xlsx) reader and writer, without a library: a ZIP reader that inflates with the
   platform's DecompressionStream ('deflate-raw', browsers and Node 18+) and a ZIP writer that stores entries uncompressed
   with CRC-32. Enough for schedule exchange: the first worksheet as a grid of strings; written files open in Excel,
   LibreOffice and Google Sheets. */
import { escapeXml, find, kids, parseXml, textOf, type XNode } from './xml';

/* ---------------------------------------------------------------- ZIP */

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function unzip(buf: ArrayBuffer | Uint8Array): Promise<Map<string, Uint8Array>> {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not-zip');
  const count = u16(b, eocd + 10); let p = u32(b, eocd + 16);
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (u32(b, p) !== 0x02014b50) throw new Error('bad-zip');
    const method = u16(b, p + 10); const csize = u32(b, p + 20); const nlen = u16(b, p + 28); const xlen = u16(b, p + 30); const clen = u16(b, p + 32); const off = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    const lnlen = u16(b, off + 26); const lxlen = u16(b, off + 28);
    const data = b.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
    if (!name.endsWith('/')) files.set(name, method === 0 ? data : method === 8 ? await inflateRaw(data) : new Uint8Array());
    p += 46 + nlen + xlen + clen;
  }
  return files;
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(d: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]!) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function zip(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = []; const central: Uint8Array[] = []; let offset = 0;
  const w16 = (a: number[], v: number) => a.push(v & 0xff, (v >> 8) & 0xff);
  const w32 = (a: number[], v: number) => a.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
  for (const e of entries) {
    const name = enc.encode(e.name); const crc = crc32(e.data);
    const h: number[] = []; w32(h, 0x04034b50); w16(h, 20); w16(h, 0x0800); w16(h, 0); w16(h, 0); w16(h, 0x21); w32(h, crc); w32(h, e.data.length); w32(h, e.data.length); w16(h, name.length); w16(h, 0);
    const local = new Uint8Array([...h, ...name]);
    parts.push(local, e.data);
    const c: number[] = []; w32(c, 0x02014b50); w16(c, 20); w16(c, 20); w16(c, 0x0800); w16(c, 0); w16(c, 0); w16(c, 0x21); w32(c, crc); w32(c, e.data.length); w32(c, e.data.length); w16(c, name.length); w16(c, 0); w16(c, 0); w16(c, 0); w16(c, 0); w32(c, 0); w32(c, offset);
    central.push(new Uint8Array([...c, ...name]));
    offset += local.length + e.data.length;
  }
  const csize = central.reduce((n, c) => n + c.length, 0);
  const end: number[] = []; w32(end, 0x06054b50); w16(end, 0); w16(end, 0); w16(end, entries.length); w16(end, entries.length); w32(end, csize); w32(end, offset); w16(end, 0);
  const all = [...parts, ...central, new Uint8Array(end)];
  const out = new Uint8Array(all.reduce((n, a) => n + a.length, 0)); let o = 0;
  for (const a of all) { out.set(a, o); o += a.length; }
  return out;
}

/* ---------------------------------------------------------------- XLSX */

const colIndex = (ref: string) => { const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'; let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const colName = (i: number) => { let s = ''; let n = i + 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const flatText = (n: XNode): string => n.text + n.children.map(flatText).join('');

/* First worksheet (or the one named) as rows of strings */
export async function readXlsx(buf: ArrayBuffer | Uint8Array, sheetName?: string): Promise<{ sheets: string[]; rows: string[][] }> {
  const files = await unzip(buf);
  const dec = new TextDecoder();
  const get = (p: string) => { const f = files.get(p); return f ? dec.decode(f) : null; };
  const wb = get('xl/workbook.xml'); if (!wb) throw new Error('not-xlsx');
  const sheetsEl = kids(find(parseXml(wb), 'sheets'), 'sheet');
  const rels = kids(find(parseXml(get('xl/_rels/workbook.xml.rels') ?? '<Relationships/>'), 'Relationships'), 'Relationship');
  const pick = sheetsEl.find((s) => s.attrs.name === sheetName) ?? sheetsEl[0];
  if (!pick) throw new Error('no-sheet');
  const target = rels.find((r) => r.attrs.Id === pick.attrs.id)?.attrs.Target ?? 'worksheets/sheet1.xml';
  const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const shared = kids(find(parseXml(get('xl/sharedStrings.xml') ?? '<sst/>'), 'sst'), 'si').map(flatText);
  const sheet = parseXml(get(path) ?? '');
  const rows: string[][] = [];
  for (const r of kids(find(sheet, 'sheetData'), 'row')) {
    const ri = Number(r.attrs.r || rows.length + 1) - 1;
    const row: string[] = [];
    for (const c of kids(r, 'c')) {
      const ci = c.attrs.r ? colIndex(c.attrs.r) : row.length;
      const v = textOf(c, 'v'); const tp = c.attrs.t;
      row[ci] = tp === 's' ? shared[Number(v)] ?? '' : tp === 'inlineStr' ? flatText(c.children.find((x) => x.name === 'is') ?? c) : v;
    }
    rows[ri] = Array.from(row, (x) => x ?? '');
  }
  return { sheets: sheetsEl.map((s) => s.attrs.name ?? ''), rows: Array.from(rows, (r) => r ?? []) };
}

/* One or more sheets of strings and numbers; rtl for Persian workbooks */
export function writeXlsx(sheets: { name: string; rows: (string | number | null)[][]; rtl?: boolean; widths?: number[] }[]): Uint8Array {
  const enc = new TextEncoder();
  const sheetXml = (s: (typeof sheets)[number]) => {
    const cols = s.widths?.length ? `<cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      if (v === null || v === undefined || v === '') return '';
      const ref = `${colName(ci)}${ri + 1}`;
      return typeof v === 'number' ? `<c r="${ref}"${ri === 0 ? ' s="1"' : ''}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${ri === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${escapeXml(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${s.rtl ? ' rightToLeft="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${rows}</sheetData></worksheet>`;
  };
  const files: { name: string; data: Uint8Array }[] = [
    { name: '[Content_Types].xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`) },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: 'xl/workbook.xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>') },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(sheetXml(s)) })),
  ];
  return zip(files);
}
