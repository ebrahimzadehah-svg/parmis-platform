/* Markup on the sheet, E-2i (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 17). Pure rules.
   A reviewer draws a box on a revision's drawing (an image, or a page of a PDF) and writes the comment for it: the box is
   the comment's place, kept with the comment in the comment resolution sheet. The box is stored as fractions of the
   sheet's width and height, so it stays in place whatever size the sheet is drawn at. When the next revision comes, the
   earlier revision's comments are shown at their place on the new sheet, so whoever checks it sees, comment by comment,
   whether it was done, and closes or reopens it (the closed loop of comment resolution in leading tools). */

export interface Mark { fileId: string; page: number; x: number; y: number; w: number; h: number }
export interface SheetFile { id: string; name: string; mime: string }

/* the files a box can be drawn on: images the browser draws, and PDF */
export const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'] as const;
export const isPdfMime = (m: string) => m === 'application/pdf';
export const drawableMime = (m: string) => isPdfMime(m) || (IMAGE_MIMES as readonly string[]).includes(m);

/* the smallest box: half a percent of the sheet each way (a click, not a drag, is not a box) */
export const MIN_SIDE = 0.005;
export const MAX_PAGE = 9999;

/* A box is on a drawable file of the revision, on a page that exists for its kind (an image has one), inside the sheet,
   and not a point. The server checks it against the revision's own files; the page count of a PDF is checked where the
   PDF is read (the page), as the server does not open PDFs. */
export type MarkIssue = 'file' | 'page' | 'box';
export function markIssues(m: Mark, files: readonly SheetFile[]): MarkIssue[] {
  const out: MarkIssue[] = [];
  const f = files.find((x) => x.id === m.fileId);
  if (!f || !drawableMime(f.mime)) out.push('file');
  if (!Number.isInteger(m.page) || m.page < 1 || m.page > MAX_PAGE || (f && !isPdfMime(f.mime) && m.page !== 1)) out.push('page');
  const n = [m.x, m.y, m.w, m.h];
  if (n.some((v) => typeof v !== 'number' || !Number.isFinite(v)) || m.x < 0 || m.y < 0 || m.w < MIN_SIDE || m.h < MIN_SIDE || m.x + m.w > 1 + 1e-9 || m.y + m.h > 1 + 1e-9) out.push('box');
  return out;
}

/* the box between two points of a drag, in fractions of the sheet: in order whatever the drag's direction, held inside
   the sheet, rounded to a ten-thousandth; null when it is smaller than a box */
export function boxFrom(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number; w: number; h: number } | null {
  const c = (v: number) => Math.min(1, Math.max(0, v));
  const r = (v: number) => Math.round(v * 10000) / 10000;
  const x1 = c(Math.min(a.x, b.x)); const x2 = c(Math.max(a.x, b.x)); const y1 = c(Math.min(a.y, b.y)); const y2 = c(Math.max(a.y, b.y));
  const box = { x: r(x1), y: r(y1), w: r(x2 - x1), h: r(y2 - y1) };
  return box.w < MIN_SIDE || box.h < MIN_SIDE ? null : box;
}

/* Which file of the next revision an earlier revision's file became: the one of the same name (case aside); failing that,
   when both revisions have the same number of drawable files, the one in the same place (a sheet renamed with its
   revision, like A-101-B.pdf to A-101-C.pdf); otherwise none, and the comment is listed without a place. */
export function carriedFile(fileId: string, earlier: readonly SheetFile[], later: readonly SheetFile[]): string | null {
  const ea = earlier.filter((f) => drawableMime(f.mime)); const la = later.filter((f) => drawableMime(f.mime));
  const f = ea.find((x) => x.id === fileId);
  if (!f) return null;
  const same = la.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
  if (same) return same.id;
  if (ea.length === la.length) { const k = ea.indexOf(f); const g = la[k]!; return isPdfMime(g.mime) === isPdfMime(f.mime) ? g.id : null; }
  return null;
}
