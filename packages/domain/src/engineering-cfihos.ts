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

/* What stops a clean handover of the data: document types in use with no class of the client's, tags without a class,
   tags no document describes, and documents of the types that describe plant (data sheets, drawings) with no tag. */
export const TAGGED_TYPES: readonly string[] = ['datasheet', 'drawing'];
export interface DataGaps { unmapped: string[]; tagsWithoutClass: string[]; tagsWithoutDocument: string[]; documentsWithoutTag: string[] }
export function dataGaps(x: { docs: readonly HDoc[]; tags: readonly HTag[]; links: readonly HLink[]; classes: ClassMap }): DataGaps {
  const docs = x.docs.filter((d) => !d.cancelled); const tags = x.tags.filter((t) => !t.void);
  const live = new Set(docs.map((d) => d.number)); const liveTags = new Set(tags.map((t) => t.number));
  const links = x.links.filter((l) => live.has(l.document) && liveTags.has(l.tag));
  return {
    unmapped: [...new Set(docs.map((d) => d.docType))].filter((t) => !x.classes[t]?.trim()).sort(),
    tagsWithoutClass: tags.filter((t) => !t.tagClass?.trim()).map((t) => t.number).sort(),
    tagsWithoutDocument: tags.filter((t) => !links.some((l) => l.tag === t.number)).map((t) => t.number).sort(),
    documentsWithoutTag: docs.filter((d) => TAGGED_TYPES.includes(d.docType) && !links.some((l) => l.document === d.number)).map((d) => d.number).sort(),
  };
}

/* One table as CSV (RFC 4180): a field with a comma, a quote or a line break is quoted, quotes doubled; lines end in
   CRLF; the file starts with a byte order mark so a spreadsheet reads Persian and French letters right. A field that
   starts like a formula is prefixed with an apostrophe so a spreadsheet does not run it. */
export function csv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  const cell = (v: string | number | null) => {
    let s = v === null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `﻿${[header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

/* The four linked tables of the handover data: tags, documents (with the client's class), revisions issued (with their
   files' SHA-256), and which document describes which tag. Cancelled documents and void tags are left out, as are
   revisions never issued; rows are in number order so two exports of the same data are the same bytes. */
export function handoverTables(x: { project: string; docs: readonly HDoc[]; revs: readonly HRev[]; tags: readonly HTag[]; links: readonly HLink[]; classes: ClassMap }): { name: string; header: string[]; rows: (string | number | null)[][] }[] {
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
  ];
}
