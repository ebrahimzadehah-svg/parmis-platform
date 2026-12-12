/* The tag register and the structured handover, E-2k (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 19). Pure rules.
   A project keeps the tags of its plant (equipment, instruments, lines: each a number, a description and the client's
   class), and each document says which tags it describes. At handover the client receives, besides the files, the data
   as linked tables: the tags, the documents with the client's class of each, every issued revision, and which document
   describes which tag. This is the shape that CFIHOS (the capital facilities handover specification of IOGP and JIP36)
   and owners' handover specifications ask for. PAX writes the tables in its own words; the class codes are the client's,
   mapped by the project from PAX's document types, never a copy of a reference library. */

export interface Tag { number: string; description: string; tagClass: string | null; discipline: string | null }

/* a tag number as written on the plant: spaces closed up, letters in capitals */
export const normTag = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase();
const TAG_RE = /^[A-Z0-9][A-Z0-9 ._/#-]*$/;

/* A tag has a number of capitals, digits and the usual separators (at most 60), not already in the project; a
   description (at most 200); a class of at most 60 characters when given. */
export type TagIssue = 'number' | 'duplicate' | 'description' | 'class';
export function tagIssues(t: Tag, others: readonly string[]): TagIssue[] {
  const out: TagIssue[] = [];
  const n = normTag(t.number);
  if (!n || n.length > 60 || !TAG_RE.test(n)) out.push('number');
  else if (others.some((o) => normTag(o) === n)) out.push('duplicate');
  const d = t.description.trim();
  if (!d || d.length > 200) out.push('description');
  if (t.tagClass !== null && (t.tagClass.trim().length === 0 || t.tagClass.trim().length > 60)) out.push('class');
  return out;
}

/* the client's document class for each of PAX's document types: a code of capitals, digits and separators (at most 30) */
export type ClassMap = Readonly<Record<string, string>>;
export function classMapIssues(m: ClassMap, types: readonly string[]): string[] {
  return Object.entries(m).filter(([k, v]) => !types.includes(k) || !/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,29}$/.test(v.trim())).map(([k]) => k);
}

export interface HDoc { number: string; title: string; docType: string; discipline: string; originator: string; clientNumber: string | null; cancelled: boolean }
export interface HRev { document: string; code: string; state: string; purpose: string | null; issuedOn: string | null; clientCode: string | null; files: readonly { name: string; sha256: string | null }[] }
export interface HTag extends Tag { void: boolean; /* E-2l: the class's code in a reference dataset (e.g. the CFIHOS RDL) */ classCode?: string | null }
export interface HLink { document: string; tag: string }
/* E-2o: the value of one property of a tag (the data of its data sheet), the property named by its library code */
export interface HValue { tag: string; property: string; name: string; value: string; unit: string | null }

/* What stops a clean handover of the data: document types in use with no class of the client's, tags without a class,
   tags no document describes, and documents of the types that describe plant (data sheets, drawings) with no tag. */
export const TAGGED_TYPES: readonly string[] = ['datasheet', 'drawing'];
export interface DataGaps { unmapped: string[]; tagsWithoutClass: string[]; tagsWithoutDocument: string[]; documentsWithoutTag: string[]; /* E-2o */ tagsWithoutValues: string[] }
export function dataGaps(x: { docs: readonly HDoc[]; tags: readonly HTag[]; links: readonly HLink[]; classes: ClassMap; values?: readonly HValue[] }): DataGaps {
  const docs = x.docs.filter((d) => !d.cancelled); const tags = x.tags.filter((t) => !t.void);
  const live = new Set(docs.map((d) => d.number)); const liveTags = new Set(tags.map((t) => t.number));
  const links = x.links.filter((l) => live.has(l.document) && liveTags.has(l.tag));
  return {
    unmapped: [...new Set(docs.map((d) => d.docType))].filter((t) => !x.classes[t]?.trim()).sort(),
    tagsWithoutClass: tags.filter((t) => !t.tagClass?.trim()).map((t) => t.number).sort(),
    tagsWithoutDocument: tags.filter((t) => !links.some((l) => l.tag === t.number)).map((t) => t.number).sort(),
    documentsWithoutTag: docs.filter((d) => TAGGED_TYPES.includes(d.docType) && !links.some((l) => l.document === d.number)).map((d) => d.number).sort(),
    /* a tag of a library class carries the class's properties: one with none of their values filled */
    tagsWithoutValues: tags.filter((t) => t.classCode && !(x.values ?? []).some((v) => v.tag === t.number && v.value.trim())).map((t) => t.number).sort(),
  };
}

/* One table as CSV (RFC 4180): a field with a comma, a quote or a line break is quoted, quotes doubled; lines end in
   CRLF; the file starts with a byte order mark so a spreadsheet reads Persian and French letters right. A field that
   starts like a formula is prefixed with an apostrophe so a spreadsheet does not run it. */
export function csv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  return `﻿${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
/* One CSV cell, shared by every CSV the server writes (DEF-092: the handover book's index did not neutralise formulas).
   The same rules as the browser's csvCell (packages/ui/src/table/logic.ts): text a spreadsheet would run as a formula
   (=, +, -, @, tab, CR) gets an apostrophe, but a number such as -1500 stays a number; a field is quoted when it holds a
   comma, a semicolon (the French Excel separator), a quote, a line break or an edge space. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = v instanceof Date ? v.toISOString() : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",;\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/* The four linked tables of the handover data: tags, documents (with the client's class), revisions issued (with their
   files' SHA-256), and which document describes which tag. Cancelled documents and void tags are left out, as are
   revisions never issued; rows are in number order so two exports of the same data are the same bytes. */
export function handoverTables(x: { project: string; docs: readonly HDoc[]; revs: readonly HRev[]; tags: readonly HTag[]; links: readonly HLink[]; classes: ClassMap; values?: readonly HValue[] }): { name: string; header: string[]; rows: (string | number | null)[][] }[] {
  const by = <T>(f: (a: T) => string) => (a: T, b: T) => (f(a) < f(b) ? -1 : f(a) > f(b) ? 1 : 0);
  const docs = x.docs.filter((d) => !d.cancelled).sort(by((d) => d.number));
  const tags = x.tags.filter((t) => !t.void).sort(by((t) => t.number));
  const live = new Set(docs.map((d) => d.number)); const liveTags = new Set(tags.map((t) => t.number));
  const ISSUED = ['issued', 'superseded'];
  return [
    { name: 'tags.csv', header: ['project', 'tag_number', 'tag_description', 'tag_class', 'tag_class_code', 'discipline'],
      rows: tags.map((t) => [x.project, t.number, t.description, t.tagClass, t.classCode ?? null, t.discipline]) },
    { name: 'documents.csv', header: ['project', 'document_number', 'client_document_number', 'title', 'document_class', 'pax_document_type', 'discipline', 'originator'],
      rows: docs.map((d) => [x.project, d.number, d.clientNumber, d.title, x.classes[d.docType]?.trim() || null, d.docType, d.discipline, d.originator]) },
    { name: 'document-revisions.csv', header: ['document_number', 'revision', 'state', 'purpose', 'issued_on', 'client_code', 'file_name', 'file_sha256'],
      rows: x.revs.filter((r) => live.has(r.document) && ISSUED.includes(r.state)).sort(by((r) => `${r.document}\u0000${r.issuedOn ?? ''}\u0000${r.code}`))
        .flatMap((r) => (r.files.length ? r.files : [{ name: '', sha256: null }]).map((f) => [r.document, r.code, r.state, r.purpose, r.issuedOn, r.clientCode, f.name || null, f.sha256])) },
    { name: 'document-tags.csv', header: ['document_number', 'tag_number'],
      rows: [...new Map(x.links.filter((l) => live.has(l.document) && liveTags.has(l.tag)).map((l) => [`${l.document}\u0000${l.tag}`, l])).values()].sort(by((l) => `${l.document}\u0000${l.tag}`)).map((l) => [l.document, l.tag]) },
    /* E-2o: the values of the tags' properties (their data sheets' data) */
    { name: 'tag-properties.csv', header: ['tag_number', 'property_code', 'property_name', 'value', 'unit'],
      rows: (x.values ?? []).filter((v) => liveTags.has(v.tag) && v.value.trim()).sort(by((v) => `${v.tag}\u0000${v.property}`)).map((v) => [v.tag, v.property, v.name, v.value.trim(), v.unit?.trim() || null]) },
  ];
}

/* ---------------------------------------------------------------- the tag register to and from Excel (E-2n) */
/* the columns, read in the three languages (case, spaces, dots and dashes aside) */
export type TagField = 'number' | 'description' | 'tagClass' | 'classCode' | 'discipline' | 'documents';
const TAG_HEADERS: Record<TagField, string[]> = {
  number: ['tag', 'tag number', 'tag no', 'tag nr', 'شماره تگ', 'شماره‌ی تگ', 'تگ', 'repère', 'numéro de repère', 'tag n°'],
  description: ['description', 'tag description', 'شرح', 'شرح تگ', 'شرح‌ِ تگ', 'désignation', 'description du repère'],
  tagClass: ['class', 'tag class', 'class name', 'کلاس', 'کلاس تگ', 'classe', 'classe du repère'],
  classCode: ['class code', 'tag class code', 'cfihos code', 'dexpi class', 'کد کلاس', 'code de classe'],
  discipline: ['discipline', 'disc', 'رشته'],
  documents: ['documents', 'document numbers', 'described by', 'مدارک', 'شماره مدارک', 'documents décrivant'],
};
const tnorm = (s: string) => s.trim().toLowerCase().replace(/[‌\s._-]+/g, ' ').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').trim();
export function tagMapping(headers: readonly string[]): (TagField | null)[] {
  const seen = new Set<TagField>();
  return headers.map((h) => {
    const n = tnorm(h);
    const f = (Object.keys(TAG_HEADERS) as TagField[]).find((k) => !seen.has(k) && TAG_HEADERS[k].some((x) => tnorm(x) === n)) ?? null;
    if (f) seen.add(f);
    return f;
  });
}
export interface TagRow { row: number; number: string; description: string; tagClass: string | null; classCode: string | null; discipline: string | null; documents: string[] }
export type TagRowIssue = { row: number; field: TagField | 'sheet'; code: 'no-number-column' | 'no-description-column' | 'required' | 'number' | 'description' | 'class' | 'discipline' | 'duplicate' | 'document' };
/* A sheet of tags: the first row is the header (number and description required); empty rows are skipped; Persian
   digits read as digits; documents are separated by ";" or ","; each problem names its row as Excel numbers it, and a
   row with a problem is not imported. A number twice in the sheet: the second is the problem. */
export function tagsFromRows(rows: readonly (readonly string[])[]): { tags: TagRow[]; issues: TagRowIssue[] } {
  const issues: TagRowIssue[] = [];
  const map = tagMapping(rows[0] ?? []);
  if (!map.includes('number')) issues.push({ row: 1, field: 'sheet', code: 'no-number-column' });
  if (!map.includes('description')) issues.push({ row: 1, field: 'sheet', code: 'no-description-column' });
  if (issues.length) return { tags: [], issues };
  const latin = (s: string) => s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const tags: TagRow[] = []; const seen = new Set<string>();
  rows.slice(1).forEach((cells, k) => {
    const row = k + 2;
    const get = (f: TagField) => { const i = map.indexOf(f); return i < 0 ? '' : latin(String(cells[i] ?? '')).trim(); };
    if (!cells.some((c) => String(c ?? '').trim())) return;
    const before = issues.length;
    const number = normTag(get('number')); const description = get('description');
    const ti = tagIssues({ number, description, tagClass: get('tagClass') || null, discipline: null }, []);
    if (!number) issues.push({ row, field: 'number', code: 'required' });
    else if (ti.includes('number')) issues.push({ row, field: 'number', code: 'number' });
    else if (seen.has(number)) issues.push({ row, field: 'number', code: 'duplicate' });
    if (!description) issues.push({ row, field: 'description', code: 'required' });
    else if (ti.includes('description')) issues.push({ row, field: 'description', code: 'description' });
    if (ti.includes('class')) issues.push({ row, field: 'tagClass', code: 'class' });
    const discipline = get('discipline').toUpperCase() || null;
    if (discipline && !/^[A-Z]{1,10}$/.test(discipline)) issues.push({ row, field: 'discipline', code: 'discipline' });
    const documents = [...new Set(get('documents').split(/[;,]/).map((x) => x.trim().toUpperCase()).filter(Boolean))];
    if (documents.some((d) => !/^[A-Z0-9][A-Z0-9._/-]{0,79}$/.test(d))) issues.push({ row, field: 'documents', code: 'document' });
    if (number) seen.add(number);
    if (issues.length === before) tags.push({ row, number, description, tagClass: get('tagClass') || null, classCode: get('classCode') || null, discipline, documents });
  });
  return { tags, issues };
}
/* the register as a sheet: the same columns, so it can be edited and read back */
export function tagsToRows(tags: readonly { number: string; description: string; tagClass: string | null; classCode: string | null; discipline: string | null; documents: readonly string[]; state: string }[], labels: Record<TagField | 'state', string>): (string | null)[][] {
  const cols: (TagField | 'state')[] = ['number', 'description', 'tagClass', 'classCode', 'discipline', 'documents', 'state'];
  return [cols.map((c) => labels[c]), ...tags.map((t) => [t.number, t.description, t.tagClass, t.classCode, t.discipline, t.documents.join('; '), t.state])];
}

/* ---------------------------------------------------------------- tag property values (E-2o) */
/* A value is written (at most 200 characters); a property of the number type takes a number (Persian digits and the
   Persian decimal separator read as such); a unit is at most 40 characters. */
export type ValueIssue = 'value' | 'number' | 'unit';
export const toLatinNumber = (v: string) => v.trim().replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[٫,]/g, '.');
export function valueIssues(v: { value: string; unit: string | null }, dataType: string | null): ValueIssue[] {
  const out: ValueIssue[] = [];
  const val = v.value.trim();
  if (!val || val.length > 200) out.push('value');
  else if (dataType && /^(number|numeric|integer|decimal|real)$/i.test(dataType) && !/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(toLatinNumber(val))) out.push('number');
  if (v.unit !== null && v.unit.trim().length > 40) out.push('unit');
  return out;
}

/* ---------------------------------------------------------------- the handover book's ZIP (E-2d; DEF-092, DEF-093) */
/* The plan of a handover book's ZIP: each file's path (a folder per section, named after its document and revision) and
   the index (CSV) with each file's SHA-256. Names keep no character a file system refuses and no "." or ".." segment;
   every index cell is written by csvCell, so a title that starts like a formula is not run by the client's
   spreadsheet. */
export interface BookFile { section: string; number: string; clientNumber: string | null; title: string; rev: string | null; purpose: string | null; code: string | null; issuedOn: string | null; revisionId: string; file: { id: string; name: string; sha256: string | null } }
export const zipSafe = (s: string) => { const x = s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120).trim(); return !x || /^\.+$/.test(x) ? '_' : x; };
export function bookZipPlan(files: readonly BookFile[]): { index: string; entries: { name: string; fileId: string; revisionId: string }[] } {
  const header = ['section', 'number', 'client number', 'title', 'revision', 'purpose', 'code', 'issued on', 'file', 'sha256'];
  const entries = files.map((f) => ({ name: `${zipSafe(f.section)}/${zipSafe(`${f.number}_${f.rev}`)}__${zipSafe(f.file.name)}`, fileId: f.file.id, revisionId: f.revisionId }));
  const rows = files.map((f, k) => [f.section, f.number, f.clientNumber, f.title, f.rev, f.purpose, f.code, f.issuedOn, entries[k]!.name, f.file.sha256]);
  return { index: `\uFEFF${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`, entries };
}
