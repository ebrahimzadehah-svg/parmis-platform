/* Correspondence (COR-1, ADR-094): the shapes the server returns, PDF fetching and downloading, and the shrinking of
   pictures and scanned PDFs before upload (owner's request 1405/09/21: smaller files without a visible loss). Pictures
   are scaled to what an A4 page needs and saved as JPEG; a PDF made only of pictures (a scan) can be redrawn the same
   way; a PDF with real text or drawings is never redrawn (it is already small and would lose its sharp text). */
import { API_BASE, ApiError, csrfToken } from '@/lib/api';
import { uploadFile, type FileMeta } from '@/lib/files';
import type { LetterLayout, LNode } from '@pax/domain';

export type Direction = 'out' | 'in' | 'internal';
export type LetterState = 'draft' | 'in-review' | 'awaiting-signature' | 'issued' | 'sent' | 'registered' | 'closed' | 'voided';
export interface Party { role?: 'to' | 'cc' | 'from'; name: string; title?: string | null; organization?: string | null; email?: string | null; userId?: string | null; contactId?: string | null; answerRequired?: boolean; answered?: boolean }
export interface Reply { court: 'us' | 'them' | null; status: 'none' | 'waiting' | 'partial' | 'answered'; overdue: boolean; daysLeft: number | null }
export interface LetterSummary {
  id: string; legalEntityId: string; projectId: string | null; direction: Direction; kind: string; state: LetterState; number: string | null; numberOn: string | null; receivedOn: string | null;
  subject: string | null; classification: 'normal' | 'confidential' | 'secret'; urgency: 'normal' | 'urgent' | 'immediate'; replyRequired: boolean; dueOn: string | null; reply: Reply;
  from: { name: string; organization: string | null }[]; to: Party[]; cc: Party[]; lang: 'fa' | 'en' | 'fr'; version: number; createdAt: string; updatedAt: string; sight: 'full' | 'header';
  boxes?: string[]; senderRef?: string | null; referralDue?: string | null;
}
export interface Letter extends LetterSummary {
  body?: LNode | null; layout?: LetterLayout | null; closing?: string | null; binding?: boolean; senderRef: string | null; senderDate?: string | null; receivedVia?: string | null; shams?: string | null; voidReason?: string | null;
  author?: { id: string | null; name: string | null }; signer?: { id: string; name: string | null } | null; signedAt?: string | null; pdfSha256?: string | null;
  links?: { kind: string; letterId: string | null; number: string | null; subject: string | null; direction: Direction | null; date: string | null; label?: string | null }[];
  backlinks?: { kind: string; letterId: string; number: string | null; subject: string | null; direction: Direction; state: string; date: string | null }[];
  steps?: { step: number; role: 'review' | 'sign'; userId: string; name: string | null; state: 'pending' | 'done' | 'returned'; note: string | null; decidedAt: string | null }[];
  referrals?: { id: string; from: { id: string; name: string | null }; to: { id: string; name: string | null }; instruction: string; note: string | null; dueOn: string | null; state: 'open' | 'done'; doneNote: string | null; doneAt: string | null; createdAt: string; overdue: boolean }[];
  access?: { id: string; name: string | null }[];
  dispatches?: { id: string; method: string; sentOn: string; recipients: string | null; tracking: string | null; deliveredOn: string | null; messageId: string | null; delivered: boolean | null; pdfSha256: string | null; note: string | null }[];
  files?: { id: string; name: string; mime: string; kind: string; size: number; role: string }[];
  rights: { edit: boolean; submit?: boolean; discard?: boolean; review?: boolean; sign: boolean; dispatch: boolean; refer?: boolean; close?: boolean; void: boolean; reply?: boolean; register?: boolean };
}
export interface Places { entities: { id: string; name: string; country: string; companyWide: boolean }[]; projects: { id: string; code: string; name: string; legalEntityId: string }[] }
export interface Signatory { id: string; userId: string; legalEntityId: string; name: string | null; title: string | null; mayBind: boolean; validFrom: string | null; validTo: string | null; stampId: string | null; active: boolean; fileId: string | null; validNow: boolean }
export interface Settings {
  legalEntityId: string; country: string; canManage: boolean;
  letterhead: { mode: 'generated' | 'image' | 'page'; firstPageOnly: boolean; headerFileId?: string | null; footerFileId?: string | null; pageFileId?: string | null; address?: string | null };
  letterheadFiles: { id: string; name: string; mime: string }[];
  layout: LetterLayout; mailFromName: string | null; mailReplyTo: string | null; replyDays: number; workingDays: boolean;
  stamps: { id: string; name: string; active: boolean; fileId: string | null }[];
  signatories: Signatory[];
  series: { direction: Direction; place: 'company' | 'project'; projectId: string | null; projectCode?: string; pattern: string; reset: 'never' | 'year' | 'month'; calendar: string; custom: boolean }[];
}
export interface Contact { id: string; name: string; title: string | null; organization: string | null; email: string | null }

/* a PDF (or any file) of the API as bytes */
export async function fetchBytes(path: string, body?: unknown): Promise<Blob> {
  const headers: Record<string, string> = { accept: 'application/pdf, application/problem+json' };
  if (body !== undefined) { headers['content-type'] = 'application/json'; const t = csrfToken(); if (t) headers['x-csrf-token'] = t; headers['idempotency-key'] = crypto.randomUUID(); }
  const res = await fetch(`${API_BASE}${path}`, { method: body === undefined ? 'GET' : 'POST', headers, credentials: 'same-origin', cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    const j = await res.json().catch(() => ({})) as { type?: string; title?: string };
    throw new ApiError(res.status, String(j.type ?? '').split('/').pop() || `http-${res.status}`, String(j.title ?? res.statusText));
  }
  return res.blob();
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------------------------------------------------------- shrinking */
const MAX_SIDE = 2200;           /* about 190 dpi on the long side of A4: sharp text when printed */
const MAX_SIDE_MARK = 900;       /* signatures and stamps */
const JPEG_Q = 0.82;
async function bitmapOf(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) { try { return await createImageBitmap(file); } catch { /* fall back below */ } }
  const url = await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('read')); r.readAsDataURL(file); });
  return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('image')); i.src = url; });
}
const dims = (b: ImageBitmap | HTMLImageElement) => ('naturalWidth' in b ? { w: b.naturalWidth, h: b.naturalHeight } : { w: b.width, h: b.height });
function canvasBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('encode'))), type, q));
}
/* a picture made smaller for a letter: scaled to the page and saved as JPEG (white background); a signature or a stamp
   keeps its transparency (PNG) and is scaled to what a signature box needs. The original is kept when it is already
   smaller. */
export async function shrinkPicture(file: File, kind: 'page' | 'mark' = 'page'): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const bmp = await bitmapOf(file);
  const { w, h } = dims(bmp);
  const max = kind === 'mark' ? MAX_SIDE_MARK : MAX_SIDE;
  const s = Math.min(1, max / Math.max(w, h));
  if (s === 1 && file.size < 400_000 && (kind === 'mark' || file.type === 'image/jpeg')) return file;
  const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d')!;
  if (kind === 'page') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp as CanvasImageSource, 0, 0, c.width, c.height);
  const out = kind === 'mark' ? await canvasBlob(c, 'image/png') : await canvasBlob(c, 'image/jpeg', JPEG_Q);
  if (out.size >= file.size) return file;
  const ext = kind === 'mark' ? 'png' : 'jpg';
  return new File([out], file.name.replace(/\.[a-z0-9]+$/i, '') + `.${ext}`, { type: out.type });
}

/* a PDF that is only pictures (no text on any page): its pages redrawn at the page's need, as JPEG. Null when the PDF
   has text or drawings, cannot be read, or would not get at least a quarter smaller. */
export async function shrinkScannedPdf(file: File, onPage?: (i: number, n: number) => void): Promise<File[] | null> {
  const pdfjs = await import('pdfjs-dist');
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    if (doc.numPages > 40) return null;
    for (let i = 1; i <= doc.numPages; i++) { const tc = await (await doc.getPage(i)).getTextContent(); if (tc.items.some((x) => 'str' in x && x.str.trim())) return null; }
    const pages: File[] = []; let total = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      onPage?.(i, doc.numPages);
      const p = await doc.getPage(i);
      const v1 = p.getViewport({ scale: 1 });
      const vp = p.getViewport({ scale: Math.min(3, MAX_SIDE / Math.max(v1.width, v1.height)) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await p.render({ canvas: c, canvasContext: g, viewport: vp }).promise;
      const b = await canvasBlob(c, 'image/jpeg', JPEG_Q);
      total += b.size;
      pages.push(new File([b], `page-${i}.jpg`, { type: 'image/jpeg' }));
    }
    return total < file.size * 0.75 ? pages : null;
  } catch { return null; } finally { void task.destroy(); }
}

/* uploads for a letter: pictures shrunk; several pictures (pages of one scan) become one PDF on the server */
export async function uploadPictures(files: File[], title: string, scansToPdf: (ids: string[], title: string) => Promise<FileMeta>): Promise<FileMeta> {
  const small = await Promise.all(files.map((f) => shrinkPicture(f, 'page')));
  const ups = [];
  for (const f of small) ups.push(await uploadFile(f));
  return scansToPdf(ups.map((u) => u.id), title);
}
