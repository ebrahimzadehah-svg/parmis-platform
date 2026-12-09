/* Reference data in the PAX library (E-2l, ADR-089 and ADR-054): a published dataset such as a reference data library
   (the CFIHOS RDL of IOGP / JIP36: tag classes, document types, properties, units and their links), read from the
   publisher's own CSV files and kept as rows of one library version. Pure: reading CSV, and turning each table of the
   publisher into PAX rows (code, short code, name, parent, the rest as data). The tables' shape is described here; the
   data itself is never in PAX's code: it is imported on the server from the publisher's file. */

/* RFC 4180: fields separated by commas, quoted when they hold a comma, a quote or a line break (quotes doubled); lines end
   in CRLF or LF; a byte order mark at the start is dropped. An empty last line is not a row. */
export function readCsv(text: string): string[][] {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = []; let row: string[] = []; let f = ''; let q = false; let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
      f += c; i++; continue;
    }
    if (c === '"' && f === '') { q = true; i++; continue; }
    if (c === ',') { row.push(f); f = ''; i++; continue; }
    if (c === '\r' || c === '\n') { row.push(f); f = ''; rows.push(row); row = []; i += c === '\r' && s[i + 1] === '\n' ? 2 : 1; continue; }
    f += c; i++;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/* The bytes of a publisher's CSV as text: UTF-8 when they are valid UTF-8, else Windows-1252 (spreadsheets often save
   so; it holds the en dash and curly quotes of English definitions) */
export function decodeCsv(bytes: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export interface RefRow { code: string; short: string | null; name: string; parent: string | null; data: Record<string, string> }
/* how one table of the publisher becomes PAX rows: the file it is read from, and the columns that give each part */
export interface RefTableSpec { key: string; file: RegExp; code: string | readonly string[]; name: string; short?: string; parent?: string; data: readonly string[] }

/* The CFIHOS reference data library, version 2 (its CSV delivery): the tables PAX uses. Column names are the publisher's
   headers; a composite code joins two columns with "|". */
export const CFIHOS_TABLES: readonly RefTableSpec[] = [
  { key: 'tag-class', file: /CORE tag class v[\d.]+\.csv$/i, code: 'CFIHOS unique code', name: 'tag class name', parent: 'parent tag class name', data: ['tag class definition', 'abstract class indicator', 'tag number format', 'tag class synonym'] },
  { key: 'equipment-class', file: /CORE equipment class v[\d.]+\.csv$/i, code: 'equipment class CFIHOS unique code', name: 'equipment class name', parent: 'parent equipment class name', data: ['equipment class definition', 'abstract class indicator', 'equipment class synonym name'] },
  { key: 'document-type', file: /CORE document type v[\d.]+\.csv$/i, code: 'CFIHOS unique code', short: 'document type short code', name: 'document type name', data: ['document type description', 'document type classification', 'document type synonym name'] },
  { key: 'discipline', file: /CORE discipline v[\d.]+\.csv$/i, code: 'CFIHOS unique code', short: 'discipline code', name: 'discipline name', data: ['discipline description'] },
  { key: 'property', file: /CORE property v[\d.]+\.csv$/i, code: 'CFIHOS unique code', name: 'property name', data: ['property definition', 'property data type', 'property data type length', 'unit of measure dimension code', 'property picklist name CFIHOS unique code'] },
  { key: 'tag-class-property', file: /tag class property v[\d.]+\.csv$/i, code: ['tag class CFIHOS unique code', 'property CFIHOS unique code'], parent: 'tag class CFIHOS unique code', name: 'property name', data: ['property CFIHOS unique code', 'SI unit of measure name', 'imperial unit of measure name'] },
  { key: 'class-document', file: /document required per class v[\d.]+\.csv$/i, code: 'source standard document and data requirement CFIHOS unique code', parent: 'tag or equipment class CFIHOS unique code', name: 'document type name', data: ['document type CFIHOS unique code', 'asset type reference', 'source standard code'] },
  { key: 'unit', file: /unit of measure v[\d.]+\.csv$/i, code: 'CFIHOS unique code', short: 'UNECE code', name: 'unit of measure name', data: ['unit of measure symbol', 'unit of measure dimension code'] },
  { key: 'picklist-value', file: /property picklist values v[\d.]+\.csv$/i, code: 'property picklist value CFIHOS unique code', short: 'property picklist value code', parent: 'property picklist CFIHOS unique code', name: 'property picklist value code', data: ['property picklist value description'] },
];

/* One table: a header that has every column the spec names, then each row; a row without a code or a name is left
   out and counted (an empty line is no row); the same code twice keeps the first and counts the second. The limits keep a row a row, not a file. */
export const REF_LIMITS = { code: 120, short: 40, name: 300, field: 4000 } as const;
export function refRows(spec: RefTableSpec, csv: string[][]): { rows: RefRow[]; missing: string[]; skipped: number; duplicates: number } {
  const [head, ...body] = csv;
  const h = (head ?? []).map((x) => x.trim());
  const codes = typeof spec.code === 'string' ? [spec.code] : [...spec.code];
  const need = [...codes, spec.name, ...(spec.short ? [spec.short] : []), ...(spec.parent ? [spec.parent] : []), ...spec.data];
  const missing = need.filter((c) => !h.includes(c));
  if (missing.length) return { rows: [], missing, skipped: 0, duplicates: 0 };
  const at = (r: string[], c: string) => (r[h.indexOf(c)] ?? '').trim();
  const cut = (v: string, n: number) => (v.length > n ? v.slice(0, n) : v);
  const seen = new Set<string>(); const rows: RefRow[] = []; let skipped = 0; let duplicates = 0;
  for (const r of body) {
    /* a line of empty fields (a spreadsheet's trailing rows) is not a row */
    if (r.every((v) => !v.trim())) continue;
    const parts = codes.map((c) => at(r, c));
    const code = parts.every(Boolean) ? parts.join('|') : '';
    const name = at(r, spec.name);
    if (!code || !name || code.length > REF_LIMITS.code) { skipped++; continue; }
    if (seen.has(code)) { duplicates++; continue; }
    seen.add(code);
    const data: Record<string, string> = {};
    for (const c of spec.data) { const v = at(r, c); if (v) data[c] = cut(v, REF_LIMITS.field); }
    rows.push({ code, short: spec.short ? cut(at(r, spec.short), REF_LIMITS.short) || null : null, name: cut(name, REF_LIMITS.name), parent: spec.parent ? at(r, spec.parent) || null : null, data });
  }
  return { rows, missing, skipped, duplicates };
}

/* the search of a table: every word of the query in the name, a short code or a code equal to the query first, then
   names that start with it, then the rest by name; at most `limit` */
export function refSearch<T extends { code: string; short: string | null; name: string }>(rows: readonly T[], q: string, limit = 30): T[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...rows].sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
  const exact = q.trim().toLowerCase();
  const rank = (r: T) => (r.code.toLowerCase() === exact || (r.short ?? '').toLowerCase() === exact ? 0 : r.name.toLowerCase().startsWith(words[0]!) ? 1 : 2);
  return rows.filter((r) => { const n = `${r.name} ${r.short ?? ''} ${r.code}`.toLowerCase(); return words.every((w) => n.includes(w)); })
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, limit);
}

/* ---------------------------------------------------------------- tables read from CSV files (CFIHOS) */
export interface RefTable { key: string; rows: RefRow[]; skipped: number; duplicates: number }
/* every table a spec names, from the one file it matches; a missing file or column is said, never guessed */
export function csvTables(specs: readonly RefTableSpec[], files: readonly { name: string; bytes: Uint8Array }[]): RefTable[] {
  return specs.map((sp) => {
    const f = files.filter((e) => sp.file.test(e.name.split('/').pop()!));
    if (f.length !== 1) throw new Error(`refdata: ${sp.key}: ${f.length} files match`);
    const r = refRows(sp, readCsv(decodeCsv(f[0]!.bytes)));
    if (r.missing.length) throw new Error(`refdata: ${sp.key}: columns missing: ${r.missing.join(', ')}`);
    return { key: sp.key, rows: r.rows, skipped: r.skipped, duplicates: r.duplicates };
  });
}

/* ---------------------------------------------------------------- DEXPI (its model files) */
/* The DEXPI specification (P&ID data exchange; dexpi.org, CC BY 4.0) defines its plant classes in model files of its
   own notation: `PACKAGE.Name = CONCRETE_CLASS(superTypes=[...], rdl=..., description=r'''...''', templates=[...])` and
   `PACKAGE.Class.Property = DATA_PROPERTY(description=r'''...''', ...)`. Read here as two tables: the classes (code
   "Package.Name", name in words, parent class, the ISO 15926 reference it names) and their properties (each template
   and data property of a class). */
const DEXPI_PACKAGES: Readonly<Record<string, string>> = { PROCESS_EQUIPMENT: 'ProcessEquipment', INSTRUMENTATION: 'Instrumentation', PIPING: 'Piping', PLANT_STRUCTURE: 'PlantStructure' };
/* CentrifugalPump → centrifugal pump; PSV → PSV; NozzleInletOutlet → nozzle inlet outlet */
export const dexpiWords = (id: string) => id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(' ').map((w) => (/^[A-Z][a-z]/.test(w) ? w.toLowerCase() : w)).join(' ');
/* the text of a call from its opening parenthesis to the matching one, strings aside */
function callBody(s: string, open: number): string {
  let d = 0;
  for (let i = open; i < s.length; i++) {
    if (s.startsWith("r'''", i) || s.startsWith("'''", i)) { const st = s.indexOf("'''", i) + 3; const e = s.indexOf("'''", st); if (e < 0) return s.slice(open + 1); i = e + 2; continue; }
    const c = s[i];
    if (c === "'" || c === '"') { const e = s.indexOf(c, i + 1); if (e < 0) return s.slice(open + 1); i = e; continue; }
    if (c === '(') d++;
    else if (c === ')') { d--; if (d === 0) return s.slice(open + 1, i); }
  }
  return s.slice(open + 1);
}
const descOf = (body: string) => { const m = /description\s*=\s*r?'''([\s\S]*?)'''/.exec(body); return m ? m[1]!.replace(/\s+/g, ' ').trim() : null; };
const refName = (x: string) => { const p = x.trim().split('.'); const pk = DEXPI_PACKAGES[p[0]!]; return pk && p[1] ? `${pk}.${p[1]}` : p[p.length - 1] ?? ''; };
export function dexpiTables(files: readonly { name: string; text: string }[]): RefTable[] {
  const classes: RefRow[] = []; const props: RefRow[] = []; let duplicates = 0;
  const seen = new Set<string>(); const seenP = new Set<string>();
  for (const f of files) {
    const s = f.text;
    for (const m of s.matchAll(/^(\w+)\.(\w+)\s*=\s*(CONCRETE|ABSTRACT)_CLASS\(/gm)) {
      const pkg = DEXPI_PACKAGES[m[1]!]; if (!pkg) continue;
      const code = `${pkg}.${m[2]}`;
      if (seen.has(code)) { duplicates++; continue; }
      seen.add(code);
      const body = callBody(s, m.index! + m[0].length - 1);
      const sup = /superTypes\s*=\s*\[([^\]]*)\]/.exec(body)?.[1]?.split(',').map((x) => x.trim()).filter(Boolean) ?? [];
      const rdl = /\brdl\s*=\s*([\w.]+)/.exec(body)?.[1] ?? '';
      const templates = (/templates\s*=\s*\[([^\]]*)\]/.exec(body)?.[1] ?? '').split(',').map((x) => x.replace(/#.*$/gm, '').trim().split('.').pop()!).filter((x) => /^\w+$/.test(x));
      const data: Record<string, string> = { package: pkg, abstract: m[3] === 'ABSTRACT' ? 'yes' : 'no' };
      const d = descOf(body); if (d) data.description = d.replace(/<OWNER>/g, dexpiWords(m[2]!));
      if (rdl) data.rdl = rdl;
      if (sup.length > 1) data.supertypes = sup.map(refName).join('; ');
      classes.push({ code, short: m[2]!, name: dexpiWords(m[2]!), parent: sup[0] ? refName(sup[0]) : null, data });
      for (const t of templates) {
        const pc = `${code}|${t}`; if (seenP.has(pc)) continue; seenP.add(pc);
        props.push({ code: pc, short: null, name: dexpiWords(t), parent: code, data: { kind: 'template' } });
      }
    }
    for (const m of s.matchAll(/^(\w+)\.(\w+)\.(\w+)\s*=\s*DATA_PROPERTY\(/gm)) {
      const pkg = DEXPI_PACKAGES[m[1]!]; if (!pkg) continue;
      const cls = `${pkg}.${m[2]}`; const pc = `${cls}|${m[3]}`;
      if (seenP.has(pc)) continue; seenP.add(pc);
      const d = descOf(callBody(s, m.index! + m[0].length - 1));
      props.push({ code: pc, short: null, name: dexpiWords(m[3]!), parent: cls, data: { kind: 'property', ...(d ? { description: d.replace(/<OWNER>/g, dexpiWords(m[2]!)).slice(0, REF_LIMITS.field) } : {}) } });
    }
  }
  return [{ key: 'class', rows: classes, skipped: 0, duplicates }, { key: 'class-property', rows: props, skipped: 0, duplicates: 0 }];
}
