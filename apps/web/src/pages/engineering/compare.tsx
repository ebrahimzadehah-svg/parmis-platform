/* Comparing two revisions of a document, E-2c (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 11). What explains
   the change (the later revision's description, the comments on the earlier one with their answers, the technical queries
   that asked for it), whether the file changed at all (its SHA-256), and the drawings themselves: for raster sheets the
   overlay of leading tools (earlier only in red, later only in blue, both in grey) with the changed areas boxed, from
   @pax/domain drawing-compare; for PDF sheets, side by side. */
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

/* the sheets: overlay for raster files, side by side for PDF, links otherwise */
function Sheets({ d }: { d: Cmp }) {
  const { t, fmt } = useT();
  const C = t.eng.cmp;
  const [fa, setFa] = useState(d.a.files[0]?.id ?? ''); const [fb, setFb] = useState(d.b.files[0]?.id ?? '');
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
        {isImage(A) && isImage(B) ? <Overlay aUrl={fileUrl(d.a.id, A.id)} bUrl={fileUrl(d.b.id, B.id)} aCode={d.a.code} bCode={d.b.code} />
          : isPdf(A) && isPdf(B) ? <SideBySide aUrl={fileUrl(d.a.id, A.id)} bUrl={fileUrl(d.b.id, B.id)} aCode={d.a.code} bCode={d.b.code} note={C.pdfNote} />
          : <p className="text-sm text-fg-2" data-cmp-links>{C.notComparable} <a className="underline" href={`#`} onClick={(e) => { e.preventDefault(); window.open(fileUrl(d.a.id, A.id)); }}>{A.name}</a> · <a className="underline" href="#" onClick={(e) => { e.preventDefault(); window.open(fileUrl(d.b.id, B.id)); }}>{B.name}</a> <span className="num text-fg-3">({fmt.num(A.size)} / {fmt.num(B.size)})</span></p>}
      </div>
    </Panel>
  );
}

/* a file as pixels at the given width (the earlier sheet sets the size; the later is drawn to it) */
async function load(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const res = await fetch(url, { credentials: 'include', signal });
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  const obj = URL.createObjectURL(blob);
  return new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ko(new Error('image')); im.src = obj; });
}
function pixels(im: HTMLImageElement, w: number, h: number, dx = 0, dy = 0) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, dx, dy, w, h);
  return g.getImageData(0, 0, w, h);
}

function Overlay({ aUrl, bUrl, aCode, bCode }: { aUrl: string; bUrl: string; aCode: string; bCode: string }) {
  const { t, fmt } = useT();
  const C = t.eng.cmp;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [imgs, setImgs] = useState<{ a: HTMLImageElement; b: HTMLImageElement } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<'overlay' | 'earlier' | 'later'>('overlay');
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [res, setRes] = useState<{ regions: DiffRegion[]; changed: number; inked: number; w: number; h: number } | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    Promise.all([load(aUrl, ctl.signal), load(bUrl, ctl.signal)]).then(([a, b]) => setImgs({ a, b })).catch((e) => { if (!ctl.signal.aborted) setErr(String(e)); });
    return () => ctl.abort();
  }, [aUrl, bUrl]);
  useEffect(() => {
    if (!imgs || !canvas.current) return;
    const scale = Math.min(1, MAX_W / imgs.a.naturalWidth);
    const w = Math.max(1, Math.round(imgs.a.naturalWidth * scale)); const h = Math.max(1, Math.round(imgs.a.naturalHeight * scale));
    const pa = pixels(imgs.a, w, h); const pb = pixels(imgs.b, w, h, off.x, off.y);
    const r = diffSheets({ data: pa.data, width: w, height: h }, { data: pb.data, width: w, height: h });
    const cv = canvas.current; cv.width = w; cv.height = h;
    const g = cv.getContext('2d')!;
    g.putImageData(mode === 'overlay' ? new ImageData(new Uint8ClampedArray(r.overlay), w, h) : mode === 'earlier' ? pa : pb, 0, 0);
    if (mode === 'overlay') { g.strokeStyle = 'rgb(234,88,12)'; g.lineWidth = 2; g.setLineDash([6, 4]); for (const x of r.regions) g.strokeRect(x.x + 1, x.y + 1, x.w - 2, x.h - 2); }
    setRes({ regions: r.regions, changed: r.changed, inked: r.inked, w, h });
  }, [imgs, mode, off.x, off.y]);
  const nudge = (x: number, y: number) => setOff((o) => ({ x: o.x + x, y: o.y + y }));
  const sw = (c: readonly number[]) => <span className="inline-block size-3 rounded-sm align-middle" style={{ background: `rgb(${c.join(',')})` }} />;
  return (
    <div className="grid gap-2" data-overlay>
      {err && <Alert>{C.loadError}</Alert>}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <Segmented ariaLabel={C.sheets} value={mode} onChange={setMode} options={[{ value: 'overlay', label: C.overlay }, { value: 'earlier', label: fill(C.only, { c: aCode }) }, { value: 'later', label: fill(C.only, { c: bCode }) }]} />
        <span className="flex items-center gap-1">{sw(DIFF_COLOURS.earlier)} {fill(C.onlyIn, { c: aCode })}</span>
        <span className="flex items-center gap-1">{sw(DIFF_COLOURS.later)} {fill(C.onlyIn, { c: bCode })}</span>
        <span className="flex items-center gap-1">{sw(DIFF_COLOURS.both)} {C.both}</span>
        {res && <span className="ms-auto" data-regions={res.regions.length}><Badge tone={res.regions.length ? 'warning' : 'success'}>{res.regions.length ? fill(C.regions, { n: fmt.num(res.regions.length) }) : C.noChange}</Badge></span>}
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs text-fg-2"><span>{C.align}</span>
        <Button size="sm" variant="ghost" aria-label={C.left} onClick={() => nudge(-1, 0)}><ArrowLeft className="size-3.5" /></Button>
        <Button size="sm" variant="ghost" aria-label={C.right} onClick={() => nudge(1, 0)}><ArrowRight className="size-3.5" /></Button>
        <Button size="sm" variant="ghost" aria-label={C.up} onClick={() => nudge(0, -1)}><ArrowUp className="size-3.5" /></Button>
        <Button size="sm" variant="ghost" aria-label={C.down} onClick={() => nudge(0, 1)}><ArrowDown className="size-3.5" /></Button>
        <span className="num">({fmt.num(off.x)}, {fmt.num(off.y)})</span>
      </div>
      <div className="overflow-auto rounded-lg border border-line bg-white scroll-thin"><canvas ref={canvas} className="mx-auto block max-w-full" data-overlay-canvas /></div>
    </div>
  );
}

function SideBySide({ aUrl, bUrl, aCode, bCode, note }: { aUrl: string; bUrl: string; aCode: string; bCode: string; note: string }) {
  const { t } = useT();
  const [urls, setUrls] = useState<{ a: string; b: string } | null>(null);
  useEffect(() => {
    const ctl = new AbortController(); const made: string[] = [];
    const get = async (u: string) => { const r = await fetch(u, { credentials: 'include', signal: ctl.signal }); const o = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/pdf' })); made.push(o); return o; };
    Promise.all([get(aUrl), get(bUrl)]).then(([a, b]) => setUrls({ a, b })).catch(() => undefined);
    return () => { ctl.abort(); made.forEach((o) => URL.revokeObjectURL(o)); };
  }, [aUrl, bUrl]);
  return (
    <div className="grid gap-2" data-side-by-side>
      <p className="text-xs text-fg-2">{note}</p>
      <div className="grid gap-2 lg:grid-cols-2">
        {[{ c: aCode, u: urls?.a }, { c: bCode, u: urls?.b }].map((x) => (
          <figure key={x.c} className="grid gap-1"><figcaption className="text-xs font-medium">{fill(t.eng.rev, { c: x.c })}</figcaption>
            {x.u ? <iframe title={fill(t.eng.rev, { c: x.c })} src={x.u} className="h-[70vh] w-full rounded-lg border border-line bg-white" /> : <div className="h-[70vh] animate-pulse rounded-lg bg-surface-2" />}</figure>))}
      </div>
    </div>
  );
}
