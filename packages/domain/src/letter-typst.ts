/* The printed letter (COR-1, ADR-094): the text written in the editor (a ProseMirror document, the subset below) and the
   letter's frame (letterhead, number and date box, recipients, subject, signature and stamp, copies) become the source
   of a Typst document, which the server's typesetter turns into a vector PDF: real text with Persian shaping, not a
   picture. Every piece of user text enters the source as an escaped string literal in code mode, never as markup, so
   no text can become a command. Pure: tested in the domain. */

/* ---------------------------------------------------------------- the editor's document */
export interface LMark { type: string; attrs?: Record<string, unknown> }
export interface LNode { type: string; attrs?: Record<string, unknown>; content?: LNode[]; text?: string; marks?: LMark[] }

const BLOCKS = new Set(['paragraph', 'bulletList', 'orderedList', 'table']);
const MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'textStyle', 'highlight']);
export const FONT_SIZES = [9, 10, 11, 12, 13, 14, 16, 18, 20, 24] as const;
export const LINE_HEIGHTS = [1, 1.15, 1.5, 1.8, 2, 2.5] as const;
const MAX_NODES = 20_000;
const MAX_TEXT = 200_000;
const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null);
const pt = (v: unknown) => { const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN; return Number.isFinite(n) && n >= 6 && n <= 48 ? Math.round(n * 2) / 2 : null; };
const lh = (v: unknown) => { const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN; return Number.isFinite(n) && n >= 0.8 && n <= 3 ? Math.round(n * 100) / 100 : null; };
const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : null);

export type DocIssue = 'not-a-document' | 'too-large' | 'unknown-node' | 'bad-structure';
/* the document as the server keeps it: unknown nodes and marks are refused, attributes are reduced to the known ones */
export function cleanDoc(doc: unknown): { doc: LNode } | { issue: DocIssue } {
  let nodes = 0; let chars = 0; let bad: DocIssue | null = null;
  const marksOf = (ms: unknown): LMark[] | undefined => {
    if (!Array.isArray(ms)) return undefined;
    const out: LMark[] = [];
    for (const m of ms as LMark[]) {
      if (!m || typeof m.type !== 'string' || !MARKS.has(m.type)) { bad ??= 'unknown-node'; continue; }
      if (m.type === 'textStyle') {
        const a = { fontSize: pt(m.attrs?.fontSize), color: color(m.attrs?.color) };
        if (a.fontSize !== null || a.color !== null) out.push({ type: 'textStyle', attrs: a });
      } else if (m.type === 'highlight') out.push({ type: 'highlight', attrs: { color: color(m.attrs?.color) ?? '#fff3a3' } });
      else out.push({ type: m.type });
    }
    return out.length ? out : undefined;
  };
  const inline = (n: LNode): LNode | null => {
    nodes++;
    if (n?.type === 'text' && typeof n.text === 'string') { chars += n.text.length; const marks = marksOf(n.marks); return marks ? { type: 'text', text: n.text, marks } : { type: 'text', text: n.text }; }
    if (n?.type === 'hardBreak') return { type: 'hardBreak' };
    bad ??= 'unknown-node'; return null;
  };
  const para = (n: LNode): LNode => {
    const align = ['left', 'right', 'center', 'justify'].includes(String(n.attrs?.textAlign)) ? String(n.attrs?.textAlign) : null;
    const attrs: Record<string, unknown> = {};
    if (align) attrs.textAlign = align;
    const l = lh(n.attrs?.lineHeight); if (l !== null) attrs.lineHeight = l;
    const ind = int(n.attrs?.indent, 1, 8); if (ind !== null) attrs.indent = ind;
    const content = (Array.isArray(n.content) ? n.content : []).map(inline).filter((x): x is LNode => !!x);
    return { type: 'paragraph', ...(Object.keys(attrs).length ? { attrs } : {}), ...(content.length ? { content } : {}) };
  };
  const block = (n: LNode, depth: number): LNode | null => {
    nodes++;
    if (!n || typeof n.type !== 'string') { bad ??= 'bad-structure'; return null; }
    if (depth > 6) { bad ??= 'bad-structure'; return null; }
    if (n.type === 'paragraph') return para(n);
    if (n.type === 'bulletList' || n.type === 'orderedList') {
      const items = (Array.isArray(n.content) ? n.content : []).filter((i) => i?.type === 'listItem').map((i) => {
        nodes++;
        const kids = (Array.isArray(i.content) ? i.content : []).map((k) => block(k, depth + 1)).filter((x): x is LNode => !!x);
        return { type: 'listItem', content: kids.length ? kids : [{ type: 'paragraph' }] };
      });
      const start = n.type === 'orderedList' ? int(n.attrs?.start, 1, 9999) : null;
      return { type: n.type, ...(start && start !== 1 ? { attrs: { start } } : {}), content: items };
    }
    if (n.type === 'table') {
      const rows = (Array.isArray(n.content) ? n.content : []).filter((r) => r?.type === 'tableRow').slice(0, 300).map((r) => {
        nodes++;
        const cells = (Array.isArray(r.content) ? r.content : []).filter((c) => c?.type === 'tableCell' || c?.type === 'tableHeader').slice(0, 30).map((c) => {
          nodes++;
          const kids = (Array.isArray(c.content) ? c.content : []).map((k) => block(k, depth + 1)).filter((x): x is LNode => !!x);
          const attrs: Record<string, unknown> = {};
          const cs = int(c.attrs?.colspan, 2, 30); if (cs) attrs.colspan = cs;
          const rs = int(c.attrs?.rowspan, 2, 300); if (rs) attrs.rowspan = rs;
          const cw = Array.isArray(c.attrs?.colwidth) ? (c.attrs!.colwidth as unknown[]).map((w) => int(w, 10, 2000)).filter((w): w is number => w !== null) : [];
          if (cw.length) attrs.colwidth = cw;
          return { type: c.type, ...(Object.keys(attrs).length ? { attrs } : {}), content: kids.length ? kids : [{ type: 'paragraph' }] };
        });
        return { type: 'tableRow', content: cells };
      }).filter((r) => r.content.length);
      if (!rows.length) return null;
      return { type: 'table', content: rows };
    }
    bad ??= 'unknown-node'; return null;
  };
  if (!doc || typeof doc !== 'object' || (doc as LNode).type !== 'doc') return { issue: 'not-a-document' };
  const content = (Array.isArray((doc as LNode).content) ? (doc as LNode).content! : []).map((b) => (BLOCKS.has(b?.type) ? block(b, 0) : (bad ??= 'unknown-node', null))).filter((x): x is LNode => !!x);
  if (nodes > MAX_NODES || chars > MAX_TEXT) return { issue: 'too-large' };
  if (bad) return { issue: bad };
  return { doc: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] } };
}
/* the plain text of a document, for search and for e-mail bodies */
export function docText(doc: LNode | null | undefined): string {
  if (!doc) return '';
  const out: string[] = [];
  const walk = (n: LNode) => {
    if (n.type === 'text') { out.push(n.text ?? ''); return; }
    if (n.type === 'hardBreak') { out.push('\n'); return; }
    for (const c of n.content ?? []) walk(c);
    if (n.type === 'paragraph' || n.type === 'tableRow') out.push('\n');
    if (n.type === 'tableCell' || n.type === 'tableHeader') out.push('\t');
  };
  walk(doc);
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export const emptyDoc = (): LNode => ({ type: 'doc', content: [{ type: 'paragraph' }] });
export const textDoc = (text: string): LNode => ({ type: 'doc', content: text.split(/\r?\n/).map((l) => (l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' })) });

/* ---------------------------------------------------------------- the frame of the letter */
export type FontKey = 'vazirmatn' | 'naskh';
export const FONT_KEYS: readonly FontKey[] = ['vazirmatn', 'naskh'];
export interface LetterLayout {
  font: FontKey; size: number; lineHeight: number; paraSpace: number;
  /* margins of the page, mm */
  margin: { top: number; bottom: number; side: number };
  /* the number, date and attachment box, mm from the top and from the chosen side of the page */
  meta: { side: 'left' | 'right'; x: number; y: number };
  /* the signature block: side of the page, width (mm), height kept for the signature image (mm) */
  signature: { side: 'left' | 'center' | 'right'; width: number; height: number };
  /* the stamp: on top of the signature or behind it, its size and offset from the centre of the signature (mm) */
  stamp: { layer: 'front' | 'back'; size: number; dx: number; dy: number } | null;
}
export function defaultLayout(dir: 'rtl' | 'ltr'): LetterLayout {
  return {
    font: 'vazirmatn', size: 12, lineHeight: 1.8, paraSpace: 0.4,
    margin: { top: 45, bottom: 25, side: 20 },
    meta: { side: dir === 'rtl' ? 'left' : 'right', x: 20, y: 18 },
    signature: { side: dir === 'rtl' ? 'left' : 'right', width: 62, height: 24 },
    stamp: { layer: 'front', size: 32, dx: 14, dy: 4 },
  };
}
const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = typeof v === 'number' && Number.isFinite(v) ? v : d; return Math.min(hi, Math.max(lo, Math.round(n * 2) / 2)); };
/* any layout from the browser, brought within sensible bounds (half-millimetre steps) */
export function cleanLayout(v: unknown, dir: 'rtl' | 'ltr'): LetterLayout {
  const d = defaultLayout(dir); const x = (v ?? {}) as Partial<LetterLayout> & Record<string, any>;
  const side3 = (s: unknown, def: 'left' | 'center' | 'right') => (s === 'left' || s === 'center' || s === 'right' ? s : def);
  return {
    font: FONT_KEYS.includes(x.font as FontKey) ? x.font as FontKey : d.font,
    size: clamp(x.size, 8, 24, d.size), lineHeight: lh(x.lineHeight) ?? d.lineHeight, paraSpace: clamp(x.paraSpace, 0, 3, d.paraSpace),
    margin: { top: clamp(x.margin?.top, 10, 120, d.margin.top), bottom: clamp(x.margin?.bottom, 10, 80, d.margin.bottom), side: clamp(x.margin?.side, 10, 50, d.margin.side) },
    meta: { side: x.meta?.side === 'right' || x.meta?.side === 'left' ? x.meta.side : d.meta.side, x: clamp(x.meta?.x, 0, 150, d.meta.x), y: clamp(x.meta?.y, 0, 120, d.meta.y) },
    signature: { side: side3(x.signature?.side, d.signature.side), width: clamp(x.signature?.width, 30, 120, d.signature.width), height: clamp(x.signature?.height, 10, 60, d.signature.height) },
    stamp: x.stamp === null ? null : { layer: x.stamp?.layer === 'back' ? 'back' : 'front', size: clamp(x.stamp?.size, 15, 60, d.stamp!.size), dx: clamp(x.stamp?.dx, -60, 60, d.stamp!.dx), dy: clamp(x.stamp?.dy, -40, 40, d.stamp!.dy) },
  };
}

/* the letterhead of a legal entity: drawn by PAX from its identity, or the company's own design (a header and footer
   picture or PDF, or a whole-page background), on every page or the first one only */
export interface LetterheadPrint {
  mode: 'generated' | 'image' | 'page';
  firstPageOnly: boolean;
  /* generated */
  name?: string; nameLatin?: string | null; registration?: string | null; address?: string | null; logo?: string | null;
  /* image: shadow paths of the files */
  header?: string | null; footer?: string | null;
  /* page */
  page?: string | null;
}
export interface PartyPrint { name: string; title?: string | null; organization?: string | null }
export interface LetterPrint {
  lang: 'fa' | 'en' | 'fr';
  title: string;
  issued: boolean;
  number: string | null; date: string | null; attachments: string | null;
  to: readonly PartyPrint[];
  subject: string;
  references: readonly string[];
  body: LNode;
  closing: string | null;
  signer: { name: string; title: string | null; signature: string | null } | null;
  stamp: string | null;
  cc: readonly PartyPrint[];
  attachmentList: readonly string[];
  classification: string | null; urgency: string | null;
  labels: { number: string; date: string; attachments: string; subject: string; cc: string; attachmentList: string; draft: string; page: string; of: string; seal: string; signature: string; stamp: string };
  layout: LetterLayout;
  letterhead: LetterheadPrint;
}

/* ---------------------------------------------------------------- Typst source */
/* a Typst string literal: only the escapes Typst knows; control characters are dropped */
export function tstr(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r\n?|\n/g, '\\n').replace(/\t/g, ' ').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')}"`;
}
const mm = (n: number) => `${n}mm`;
const FONTS: Record<FontKey, string> = { vazirmatn: '("Vazirmatn",)', naskh: '("Noto Naskh Arabic", "Vazirmatn")' };

function inlineExpr(n: LNode, base: number): string {
  if (n.type === 'hardBreak') return 'linebreak()';
  let e = tstr(n.text ?? '');
  const marks = n.marks ?? [];
  const ts = marks.find((m) => m.type === 'textStyle')?.attrs ?? {};
  const args: string[] = [];
  if (marks.some((m) => m.type === 'bold')) args.push('weight: "bold"');
  if (marks.some((m) => m.type === 'italic')) args.push('style: "italic"');
  if (typeof ts.fontSize === 'number' && ts.fontSize !== base) args.push(`size: ${ts.fontSize}pt`);
  if (typeof ts.color === 'string') args.push(`fill: rgb(${tstr(ts.color)})`);
  if (args.length) e = `text(${args.join(', ')}, ${e})`;
  if (marks.some((m) => m.type === 'underline')) e = `underline(${e})`;
  if (marks.some((m) => m.type === 'strike')) e = `strike(${e})`;
  const hl = marks.find((m) => m.type === 'highlight');
  if (hl) e = `highlight(fill: rgb(${tstr(String(hl.attrs?.color ?? '#fff3a3'))}), ${e})`;
  return e;
}
const seq = (parts: string[]) => (parts.length ? `(${parts.join(' + ')})` : '[]');

function blockExpr(n: LNode, L: LetterLayout, rtl: boolean): string {
  if (n.type === 'paragraph') {
    const inl = (n.content ?? []).map((c) => inlineExpr(c, L.size));
    /* an empty paragraph keeps its line, as in a word processor */
    const body = inl.length ? seq(inl) : 'hide("x")';
    const lineH = typeof n.attrs?.lineHeight === 'number' ? n.attrs.lineHeight : L.lineHeight;
    const align = n.attrs?.textAlign as string | undefined;
    let e = `{ set par(leading: ${round(lineH - 1)}em, spacing: ${round(lineH - 1 + L.paraSpace)}em${align === 'justify' ? ', justify: true' : align ? ', justify: false' : ''}); par(${body}) }`;
    if (align && align !== 'justify') e = `align(${align}, ${e})`;
    const ind = typeof n.attrs?.indent === 'number' ? n.attrs.indent : 0;
    if (ind) e = `pad(${rtl ? 'right' : 'left'}: ${ind * 10}mm, ${e})`;
    return e;
  }
  if (n.type === 'bulletList' || n.type === 'orderedList') {
    const items = (n.content ?? []).map((i) => seq((i.content ?? []).map((k) => blockExpr(k, L, rtl))));
    if (n.type === 'bulletList') return `list(${items.join(', ')})`;
    const start = typeof n.attrs?.start === 'number' ? n.attrs.start : 1;
    return `enum(numbering: ${tstr(rtl ? '۱.' : '1.')}, start: ${start}, ${items.join(', ')})`;
  }
  if (n.type === 'table') {
    const rows = n.content ?? [];
    let cols = 0; const widths: number[] = [];
    for (const r of rows) {
      let c = 0;
      for (const cell of r.content ?? []) {
        const span = typeof cell.attrs?.colspan === 'number' ? cell.attrs.colspan : 1;
        const cw = Array.isArray(cell.attrs?.colwidth) ? cell.attrs!.colwidth as number[] : [];
        for (let k = 0; k < span; k++) { if (cw[k] && !widths[c + k]) widths[c + k] = cw[k]!; }
        c += span;
      }
      cols = Math.max(cols, c);
    }
    const colSpec = Array.from({ length: cols }, (_, i) => (widths[i] ? `${Math.max(1, Math.round(widths[i]! / 10))}fr` : '10fr'));
    const cells: string[] = [];
    for (const r of rows) for (const cell of r.content ?? []) {
      const body = seq((cell.content ?? []).map((k) => blockExpr(k, L, rtl)));
      const a: string[] = [];
      if (typeof cell.attrs?.colspan === 'number') a.push(`colspan: ${cell.attrs.colspan}`);
      if (typeof cell.attrs?.rowspan === 'number') a.push(`rowspan: ${cell.attrs.rowspan}`);
      if (cell.type === 'tableHeader') a.push('fill: luma(238)');
      cells.push(`table.cell(${a.length ? `${a.join(', ')}, ` : ''}${cell.type === 'tableHeader' ? `strong(${body})` : body})`);
    }
    return `table(columns: (${colSpec.join(', ')}${colSpec.length === 1 ? ',' : ''}), stroke: 0.5pt + luma(90), inset: (x: 5pt, y: 4pt), ${cells.join(', ')})`;
  }
  return '[]';
}
const round = (n: number) => Math.round(n * 1000) / 1000;

/* the whole Typst source of a letter */
export function letterTypst(p: LetterPrint): string {
  const L = p.layout; const rtl = p.lang === 'fa';
  const lh = p.letterhead;
  const out: string[] = [];
  out.push(`#set document(title: ${tstr(p.title.slice(0, 300))})`);
  /* the letterhead, the draft mark and the number box are drawn behind the text, page by page */
  const bg: string[] = [];
  const firstOnly = (e: string) => (lh.firstPageOnly ? `if here().page() == 1 { ${e} }` : e);
  if (lh.mode === 'page' && lh.page) bg.push(firstOnly(`place(top + left, image(${tstr(lh.page)}, width: 100%, height: 100%, fit: "stretch"))`));
  if (lh.mode === 'image') {
    if (lh.header) bg.push(firstOnly(`place(top + center, image(${tstr(lh.header)}, width: 100%))`));
    if (lh.footer) bg.push(firstOnly(`place(bottom + center, image(${tstr(lh.footer)}, width: 100%))`));
  }
  if (lh.mode === 'generated') {
    const head: string[] = [];
    if (lh.name) head.push(`text(size: 15pt, weight: "bold", ${tstr(lh.name)})`);
    if (lh.nameLatin) head.push(`text(size: 9pt, dir: ltr, ${tstr(lh.nameLatin)})`);
    if (lh.registration) head.push(`text(size: 8pt, fill: luma(80), ${tstr(lh.registration)})`);
    const logo = lh.logo ? `box(height: 18mm, image(${tstr(lh.logo)}, height: 18mm))` : null;
    const name = `stack(dir: ttb, spacing: 1.5mm, ${head.join(', ') || '[]'})`;
    const row = logo ? `stack(dir: ${rtl ? 'rtl' : 'ltr'}, spacing: 4mm, ${logo}, align(horizon, ${name}))` : name;
    bg.push(firstOnly(`place(top + ${rtl ? 'right' : 'left'}, dx: ${rtl ? '-' : ''}${mm(L.margin.side)}, dy: 10mm, ${row})`));
    bg.push(firstOnly(`place(top + left, dx: ${mm(L.margin.side)}, dy: ${mm(Math.max(L.margin.top - 6, 12))}, line(length: 100% - ${mm(L.margin.side * 2)}, stroke: 0.6pt + luma(120)))`));
    if (lh.address) bg.push(firstOnly(`place(bottom + center, dy: -8mm, text(size: 8pt, fill: luma(80), ${tstr(lh.address)}))`));
  }
  if (!p.issued) bg.push(`place(center + horizon, rotate(-35deg, text(size: 80pt, weight: "bold", fill: rgb(0, 0, 0, 18), ${tstr(p.labels.draft)})))`);
  /* the number, date and attachment box: first page, at the place the company's letterhead keeps for it */
  const metaRows: string[] = [];
  const metaRow = (label: string, value: string | null) => metaRows.push(`[${'#'}text(fill: luma(70), ${tstr(`${label}:`)})], [${'#'}text(weight: "bold", ${tstr(value ?? '')})]`);
  metaRow(p.labels.number, p.number ?? (p.issued ? '' : '—'));
  metaRow(p.labels.date, p.date ?? (p.issued ? '' : '—'));
  metaRow(p.labels.attachments, p.attachments ?? '—');
  const metaGrid = `grid(columns: 2, column-gutter: 2mm, row-gutter: 1.6mm, ${metaRows.join(', ')})`;
  bg.push(`if here().page() == 1 { place(top + ${L.meta.side}, dx: ${L.meta.side === 'left' ? '' : '-'}${mm(L.meta.x)}, dy: ${mm(L.meta.y)}, text(size: 9.5pt, ${metaGrid})) }`);
  const footer = `context { let n = counter(page).final().first(); if n > 1 { align(center, text(size: 8.5pt, fill: luma(90), ${tstr(`${p.labels.page} `)} + numbering(${tstr(rtl ? '۱' : '1')}, here().page()) + ${tstr(` ${p.labels.of} `)} + numbering(${tstr(rtl ? '۱' : '1')}, n))) } }`;
  out.push(`#set page(paper: "a4", margin: (top: ${mm(L.margin.top)}, bottom: ${mm(L.margin.bottom)}, x: ${mm(L.margin.side)}), background: context { ${bg.join('; ')} }, footer: ${footer}, footer-descent: 30%)`);
  out.push(`#set text(font: ${FONTS[L.font]}, size: ${L.size}pt, lang: ${tstr(p.lang)}, dir: ${rtl ? 'rtl' : 'ltr'}, top-edge: 0.8em, bottom-edge: -0.2em)`);
  out.push(`#set par(justify: true, leading: ${round(L.lineHeight - 1)}em, spacing: ${round(L.lineHeight - 1 + L.paraSpace)}em)`);
  out.push(`#set table(align: ${rtl ? 'right' : 'left'})`);
  /* classification and urgency, above the recipients */
  const flags = [p.classification, p.urgency].filter((x): x is string => !!x);
  if (flags.length) out.push(`#align(${rtl ? 'right' : 'left'}, text(size: 10pt, weight: "bold", fill: rgb("#b42318"), ${tstr(flags.join('  ·  '))}))`);
  for (const r of p.to) {
    const first = [r.title, r.name].filter(Boolean).join(' ');
    out.push(`#par(spacing: 0.35em, text(weight: "bold", ${tstr(first)}))`);
    if (r.organization) out.push(`#par(spacing: 0.35em, ${tstr(r.organization)})`);
  }
  if (p.to.length) out.push('#v(0.6em)');
  out.push(`#par(text(weight: "bold", ${tstr(`${p.labels.subject}: `)} + ${tstr(p.subject)}))`);
  for (const ref of p.references) out.push(`#par(spacing: 0.35em, text(size: 0.92em, ${tstr(ref)}))`);
  out.push('#v(0.3em)');
  for (const b of p.body.content ?? []) out.push(`#${blockExpr(b, L, rtl)}`);
  /* the signature block: the space of the signature is kept on the draft too, so the issued letter has the same pages */
  const S = L.signature;
  /* on a draft, dashed outlines show where the signature and the stamp will sit (to place them), never the pictures */
  const dashed = '(paint: luma(150), thickness: 0.6pt, dash: "dashed")';
  const sig = p.issued ? (p.signer?.signature ? `image(${tstr(p.signer.signature)}, height: ${mm(S.height)}, fit: "contain")` : null)
    : p.signer ? `rect(width: 80%, height: 100%, stroke: ${dashed}, align(center + horizon, text(size: 8pt, fill: luma(120), ${tstr(p.labels.signature)})))` : null;
  const stamp = !L.stamp ? null : p.issued ? (p.stamp ? `place(center + horizon, dx: ${mm(L.stamp.dx)}, dy: ${mm(L.stamp.dy)}, image(${tstr(p.stamp)}, width: ${mm(L.stamp.size)}))` : null)
    : p.signer ? `place(center + horizon, dx: ${mm(L.stamp.dx)}, dy: ${mm(L.stamp.dy)}, circle(radius: ${mm(L.stamp.size / 2)}, stroke: ${dashed}, align(center + horizon, text(size: 8pt, fill: luma(120), ${tstr(p.labels.stamp)}))))` : null;
  const layers = L.stamp?.layer === 'back' ? [stamp, sig && `align(center + horizon, ${sig})`] : [sig && `align(center + horizon, ${sig})`, stamp];
  const area = `box(width: 100%, height: ${mm(S.height)}, { ${layers.filter(Boolean).join('; ') || '[]'} })`;
  const lines: string[] = [];
  if (p.closing) lines.push(`align(center, ${tstr(p.closing)})`);
  lines.push(area);
  if (p.signer) {
    lines.push(`align(center, text(weight: "bold", ${tstr(p.signer.name)}))`);
    if (p.signer.title) lines.push(`align(center, ${tstr(p.signer.title)})`);
  }
  const sideAlign = S.side === 'center' ? 'center' : S.side;
  out.push(`#v(1.2em)`);
  out.push(`#align(${sideAlign}, block(breakable: false, width: ${mm(S.width)}, stack(dir: ttb, spacing: 1.5mm, ${lines.join(', ')})))`);
  if (p.attachmentList.length) {
    out.push('#v(0.8em)');
    out.push(`#text(size: 0.9em, weight: "bold", ${tstr(`${p.labels.attachmentList}:`)})`);
    out.push(`#text(size: 0.9em, enum(numbering: ${tstr(rtl ? '۱.' : '1.')}, tight: true, ${p.attachmentList.map((a) => tstr(a)).join(', ')}${p.attachmentList.length === 1 ? ',' : ''}))`);
  }
  if (p.cc.length) {
    out.push('#v(0.8em)');
    out.push(`#text(size: 0.9em, weight: "bold", ${tstr(`${p.labels.cc}:`)})`);
    for (const c of p.cc) out.push(`#par(spacing: 0.3em, text(size: 0.9em, ${tstr(['-', c.title, c.name, c.organization ? `(${c.organization})` : ''].filter(Boolean).join(' '))}))`);
  }
  if (p.issued) out.push(`#v(1fr)\n#align(${rtl ? 'right' : 'left'}, text(size: 7pt, fill: luma(110), ${tstr(p.labels.seal)}))`);
  return out.join('\n');
}

/* ---------------------------------------------------------------- PDFs of pictures and bundles */
/* scanned pages (pictures) as one PDF: each picture on its own A4 page, kept at its own resolution, never re-encoded */
export function imagesTypst(paths: readonly string[], title: string): string {
  const pages = paths.map((p) => `#align(center + horizon, image(${tstr(p)}, width: 100%, height: 100%, fit: "contain"))`);
  return [`#set document(title: ${tstr(title.slice(0, 300))})`, '#set page(paper: "a4", margin: 6mm)', pages.join('\n#pagebreak()\n')].join('\n');
}
