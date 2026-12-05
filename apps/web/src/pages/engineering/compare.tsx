/* Comparing two revisions of a document, E-2c (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 11). What explains
   the change (the later revision's description, the comments on the earlier one with their answers, the technical queries
   that asked for it), whether the file changed at all (its SHA-256), and the drawings themselves: for raster sheets the
   overlay of leading tools (earlier only in red, later only in blue, both in grey) with the changed areas boxed, from
   @pax/domain drawing-compare, for image sheets and PDF pages (drawn by pdf.js, Apache-2.0), or side by side. */
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, GitCompare } from 'lucide-react';
import { diffSheets, DIFF_COLOURS, type DiffRegion } from '@pax/domain';
import { Badge, Button, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { useEngineeringNav } from '@/lib/engineering-nav';
import { Alert, SelectField } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

interface CFile { id: string; name: string; mime: string; kind: string; size: number; sha256: string | null }
interface CRev { id: string; code: string; state: string; purpose: string | null; issuedOn: string | null; description: string | null }
interface Cmp {
  project: { id: string; code: string; name: string }; document: { id: string; number: string; title: string }; revisions: CRev[];
  a: CRev & { files: CFile[] }; b: CRev & { files: CFile[] }; sameFiles: boolean;
  changes: { description: string | null; comments: { seq: number; source: string; text: string; response: string | null; state: string }[]; queries: { id: string; number: string | null; subject: string; answer: string | null }[] };
}
const MAX_W = 1400;
const isImage = (f: CFile | undefined) => !!f && /^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(f.mime);
const isPdf = (f: CFile | undefined) => !!f && f.mime === 'application/pdf';
const drawable = (f: CFile | undefined) => isImage(f) || isPdf(f);
const fileUrl = (rev: string, f: string) => `/api/v1/engineering/revisions/${rev}/files/${f}`;

export function ComparePage({ documentId }: { documentId: string }) {
  const { t } = useT();
  const E = t.eng; const C = E.cmp;
  const route = useRoute();
  const a = route.query.get('a') ?? ''; const b = route.query.get('b') ?? '';
  const r = useResource((signal) => api<Cmp>('GET', `/engineering/documents/${documentId}/compare?a=${a}&b=${b}`, { signal }), [documentId, a, b], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'register');
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: r.data?.document.number ?? '…', path: `/eng/doc/${documentId}` }, { label: C.title }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => (
        <div className="grid gap-4" data-compare={`${d.a.code}:${d.b.code}`}>
          <PageHeader title={fill(C.heading, { n: d.document.number })} sub={d.document.title}>
            <div className="flex flex-wrap items-end gap-2">
              <SelectField label={C.earlier} value={d.a.id} onChange={(v) => navigate(`/eng/cmp/${documentId}`, { a: v, b: d.b.id }, { replace: true })} options={d.revisions.map((x) => ({ value: x.id, label: fill(E.rev, { c: x.code }) }))} />
              <SelectField label={C.later} value={d.b.id} onChange={(v) => navigate(`/eng/cmp/${documentId}`, { a: d.a.id, b: v }, { replace: true })} options={d.revisions.map((x) => ({ value: x.id, label: fill(E.rev, { c: x.code }) }))} />
            </div>
          </PageHeader>
          {d.sameFiles && <Alert tone="warning"><span data-same-files>{C.sameFiles}</span></Alert>}
          <Sheets d={d} />
          <Panel title={C.why} icon={<GitCompare className="size-4" />}>
            <div className="grid gap-3 text-sm" data-change-reasons>
              <div><p className="text-xs font-medium text-fg-2">{fill(C.description, { c: d.b.code })}</p><p className="whitespace-pre-wrap">{d.changes.description ?? '—'}</p></div>
              <div><p className="text-xs font-medium text-fg-2">{fill(C.comments, { c: d.a.code })}</p>
                {d.changes.comments.length === 0 ? <p className="text-fg-3">—</p> : <ul className="grid gap-1" data-cmp-comments>{d.changes.comments.map((c) => <li key={c.seq}><span className="num text-fg-3">#{c.seq}</span> {c.text}{c.response && <span className="text-fg-2"> → {c.response}</span>} <Badge tone={c.state === 'closed' ? 'success' : c.state === 'answered' ? 'info' : 'warning'}>{(E.commentStates as Record<string, string>)[c.state] ?? c.state}</Badge></li>)}</ul>}
              </div>
              <div><p className="text-xs font-medium text-fg-2">{C.queries}</p>
                {d.changes.queries.length === 0 ? <p className="text-fg-3">—</p> : <ul className="grid gap-1" data-cmp-queries>{d.changes.queries.map((q) => <li key={q.id}><RowLink to={`/eng/q/${q.id}`}><bdi dir="ltr">{q.number}</bdi></RowLink> {q.subject}{q.answer && <span className="text-fg-2"> → {q.answer}</span>}</li>)}</ul>}
              </div>
            </div>
          </Panel>
        </div>
      )}</Loaded>
    </Shell>
  );
}

/* the sheets: an image or a PDF page of each revision, overlaid or side by side; other files as links */
function Sheets({ d }: { d: Cmp }) {
  const { t, fmt } = useT();
  const C = t.eng.cmp;
  const [fa, setFa] = useState(d.a.files.find((f) => drawable(f))?.id ?? d.a.files[0]?.id ?? ''); const [fb, setFb] = useState(d.b.files.find((f) => drawable(f))?.id ?? d.b.files[0]?.id ?? '');
  const A = d.a.files.find((f) => f.id === fa); const B = d.b.files.find((f) => f.id === fb);
  const pickers = (d.a.files.length > 1 || d.b.files.length > 1) && (
    <div className="grid gap-2 sm:grid-cols-2">
      <SelectField label={fill(C.fileOf, { c: d.a.code })} value={fa} onChange={setFa} options={d.a.files.map((f) => ({ value: f.id, label: f.name }))} />
      <SelectField label={fill(C.fileOf, { c: d.b.code })} value={fb} onChange={setFb} options={d.b.files.map((f) => ({ value: f.id, label: f.name }))} />
    </div>
  );
  if (!A || !B) return <Panel title={C.sheets}><p className="text-sm text-fg-2">{C.noFiles}</p></Panel>;
  return (
    <Panel title={C.sheets} meta={`${A.name} ↔ ${B.name}`}>
      <div className="grid gap-3">
        {pickers}
        {drawable(A) && drawable(B) ? <Overlay key={`${A.id}:${B.id}`} a={{ url: fileUrl(d.a.id, A.id), pdf: isPdf(A) }} b={{ url: fileUrl(d.b.id, B.id), pdf: isPdf(B) }} aCode={d.a.code} bCode={d.b.code} />
          : <p className="text-sm text-fg-2" data-cmp-links>{C.notComparable} <a className="underline" href={fileUrl(d.a.id, A.id)}>{A.name}</a> · <a className="underline" href={fileUrl(d.b.id, B.id)}>{B.name}</a> <span className="num text-fg-3">({fmt.num(A.size)} / {fmt.num(B.size)})</span></p>}
      </div>
    </Panel>
  );
}

/* A sheet drawn to a canvas of the given width, with no object URL (the page's security policy allows images only
   from itself and data: URLs, and no frames of blob: URLs): an image through a data: URL, a PDF page through pdf.js
   (loaded only here; its worker is served by the app itself). */
type Source = { url: string; pdf: boolean };
async function bytesOf(url: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { credentials: 'include', signal });
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}
async function imageSheet(blob: Blob, width: number): Promise<{ canvas: HTMLCanvasElement; pages: number }> {
  const dataUrl = await new Promise<string>((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ko(new Error('read')); r.readAsDataURL(blob); });
  const im = await new Promise<HTMLImageElement>((ok, ko) => { const x = new Image(); x.onload = () => ok(x); x.onerror = () => ko(new Error('image')); x.src = dataUrl; });
  const scale = Math.min(1, width / im.naturalWidth);
  const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * scale); c.height = Math.round(im.naturalHeight * scale);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  return { canvas: c, pages: 1 };
}
async function pdfSheet(blob: Blob, page: number, width: number): Promise<{ canvas: HTMLCanvasElement; pages: number }> {
  const pdfjs = await import('pdfjs-dist');
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  /* pdf.js 6 has no eval at all: nothing to switch off for the page's policy */
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const p = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
    const vp = p.getViewport({ scale: width / p.getViewport({ scale: 1 }).width });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await p.render({ canvas: c, canvasContext: g, viewport: vp }).promise;
    return { canvas: c, pages: doc.numPages };
  } finally { void task.destroy(); }
}
async function sheetOf(s: Source, page: number, width: number, signal: AbortSignal) {
  const blob = await bytesOf(s.url, signal);
  return s.pdf ? pdfSheet(blob, page, width) : imageSheet(blob, width);
}
/* both sheets on one size (the larger height; white below the shorter) as pixels, the later shifted to align */
function pixels(src: HTMLCanvasElement, w: number, h: number, dx = 0, dy = 0) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(src, dx, dy);
  return g.getImageData(0, 0, w, h);
}

function Overlay({ a, b, aCode, bCode }: { a: Source; b: Source; aCode: string; bCode: string }) {
  const { t, fmt } = useT();
  const C = t.eng.cmp;
  const canvas = useRef<HTMLCanvasElement>(null);
  const sideA = useRef<HTMLCanvasElement>(null); const sideB = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1);
  const [sheets, setSheets] = useState<{ a: HTMLCanvasElement; b: HTMLCanvasElement; pages: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<'overlay' | 'side' | 'earlier' | 'later'>('overlay');
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [res, setRes] = useState<{ regions: DiffRegion[] } | null>(null);
  useEffect(() => {
    const ctl = new AbortController(); setSheets(null); setErr(null);
    Promise.all([sheetOf(a, page, MAX_W, ctl.signal), sheetOf(b, page, MAX_W, ctl.signal)])
      .then(([x, y]) => setSheets({ a: x.canvas, b: y.canvas, pages: Math.max(x.pages, y.pages) }))
      .catch((e) => { if (!ctl.signal.aborted) setErr(String(e)); });
    return () => ctl.abort();
  }, [a.url, b.url, page]);
  useEffect(() => {
    if (!sheets) return;
    const w = Math.max(sheets.a.width, sheets.b.width); const h = Math.max(sheets.a.height, sheets.b.height);
    const pa = pixels(sheets.a, w, h); const pb = pixels(sheets.b, w, h, off.x, off.y);
    const r = diffSheets({ data: pa.data, width: w, height: h }, { data: pb.data, width: w, height: h });
    setRes({ regions: r.regions });
    if (mode === 'side') {
      for (const [ref, src] of [[sideA, pa], [sideB, pb]] as const) { const cv = ref.current; if (!cv) continue; cv.width = w; cv.height = h; cv.getContext('2d')!.putImageData(src, 0, 0); }
      return;
    }
    const cv = canvas.current; if (!cv) return;
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d')!;
    g.putImageData(mode === 'overlay' ? new ImageData(new Uint8ClampedArray(r.overlay), w, h) : mode === 'earlier' ? pa : pb, 0, 0);
    if (mode === 'overlay') { g.strokeStyle = 'rgb(234,88,12)'; g.lineWidth = 2; g.setLineDash([6, 4]); for (const x of r.regions) g.strokeRect(x.x + 1, x.y + 1, x.w - 2, x.h - 2); }
  }, [sheets, mode, off.x, off.y]);
  const nudge = (x: number, y: number) => setOff((o) => ({ x: o.x + x, y: o.y + y }));
  const sw = (c: readonly number[]) => <span className="inline-block size-3 rounded-sm align-middle" style={{ background: `rgb(${c.join(',')})` }} />;
  return (
    <div className="grid gap-2" data-overlay data-pages={sheets?.pages ?? 0}>
      {err && <Alert>{C.loadError}</Alert>}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <Segmented ariaLabel={C.sheets} value={mode} onChange={setMode} options={[{ value: 'overlay', label: C.overlay }, { value: 'side', label: C.side }, { value: 'earlier', label: fill(C.only, { c: aCode }) }, { value: 'later', label: fill(C.only, { c: bCode }) }]} />
        <span className="flex items-center gap-1">{sw(DIFF_COLOURS.earlier)} {fill(C.onlyIn, { c: aCode })}</span>
        <span className="flex items-center gap-1">{sw(DIFF_COLOURS.later)} {fill(C.onlyIn, { c: bCode })}</span>
        <span className="flex items-center gap-1">{sw(DIFF_COLOURS.both)} {C.both}</span>
        {res && sheets && <span className="ms-auto" data-regions={res.regions.length}><Badge tone={res.regions.length ? 'warning' : 'success'}>{res.regions.length ? fill(C.regions, { n: fmt.num(res.regions.length) }) : C.noChange}</Badge></span>}
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs text-fg-2">
        {(sheets?.pages ?? 1) > 1 && <span className="me-3 flex items-center gap-1" data-page-picker>{C.page}
          <Button size="sm" variant="ghost" aria-label={C.prevPage} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ArrowRight className="size-3.5 ltr:rotate-180" /></Button>
          <span className="num">{fill(C.pageOf, { p: fmt.num(page), n: fmt.num(sheets!.pages) })}</span>
          <Button size="sm" variant="ghost" aria-label={C.nextPage} disabled={page >= sheets!.pages} onClick={() => setPage((p) => p + 1)}><ArrowLeft className="size-3.5 ltr:rotate-180" /></Button></span>}
        <span>{C.align}</span>
        <Button size="sm" variant="ghost" aria-label={C.left} onClick={() => nudge(-1, 0)}><ArrowLeft className="size-3.5" /></Button>
        <Button size="sm" variant="ghost" aria-label={C.right} onClick={() => nudge(1, 0)}><ArrowRight className="size-3.5" /></Button>
        <Button size="sm" variant="ghost" aria-label={C.up} onClick={() => nudge(0, -1)}><ArrowUp className="size-3.5" /></Button>
        <Button size="sm" variant="ghost" aria-label={C.down} onClick={() => nudge(0, 1)}><ArrowDown className="size-3.5" /></Button>
        <span className="num">({fmt.num(off.x)}, {fmt.num(off.y)})</span>
      </div>
      {!sheets && !err && <div className="h-96 animate-pulse rounded-lg bg-surface-2" />}
      {mode === 'side'
        ? <div className="grid gap-2 lg:grid-cols-2" data-side-by-side>{[{ c: aCode, r: sideA }, { c: bCode, r: sideB }].map((x) => <figure key={x.c} className="grid gap-1"><figcaption className="text-xs font-medium">{fill(t.eng.rev, { c: x.c })}</figcaption><div className="overflow-auto rounded-lg border border-line bg-white scroll-thin"><canvas ref={x.r} className="mx-auto block max-w-full" /></div></figure>)}</div>
        : <div className="overflow-auto rounded-lg border border-line bg-white scroll-thin"><canvas ref={canvas} className="mx-auto block max-w-full" data-overlay-canvas /></div>}
    </div>
  );
}
