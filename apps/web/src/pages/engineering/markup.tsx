/* Markup on the sheet, E-2i (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 17). A revision's drawing (an image, or
   a page of a PDF drawn by pdf.js) with its comments at their place: whoever may comment drags a box where the comment
   applies and writes it (the comment resolution sheet keeps the box). The earlier revision's comments are shown at their
   place on this revision's sheet (@pax/domain carriedFile), dashed, so whoever checks the new revision sees whether each
   was done and closes or reopens it: the closed loop of comment resolution. The boxes are fractions of the sheet, so they
   stay in place at any width, on a phone as on a wide screen. */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, PenLine } from 'lucide-react';
import { boxFrom, carriedFile, drawableMime, isPdfMime, type Mark } from '@pax/domain';
import { Badge, Button, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useEngineeringNav } from '@/lib/engineering-nav';
import { sheetOf } from '@/lib/sheet';
import { Alert, SelectField } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { engError, type Comment } from './engineering';
import { AddCommentDialog, AnswerCommentDialog } from './document';

interface SFile { id: string; name: string; mime: string }
interface SRev { id: string; code: string; state: string; files: SFile[] }
interface SDoc {
  project: { id: string; code: string; name: string };
  document: { id: string; number: string; title: string };
  revisions: SRev[]; current: string | null; comments: (Comment & { mark: Mark | null })[];
  can: { manage: boolean; approve: boolean; send: boolean };
}
const MAX_W = 1600;
const fileUrl = (rev: string, f: string) => `/api/v1/engineering/revisions/${rev}/files/${f}`;
const usable = (r: SRev) => r.state !== 'draft' && r.state !== 'cancelled';

export function MarkupPage({ documentId }: { documentId: string }) {
  const { t } = useT();
  const E = t.eng; const M = E.mk;
  const route = useRoute();
  const r = useResource((signal) => api<SDoc>('GET', `/engineering/documents/${documentId}`, { signal }), [documentId], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'register');
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: r.data?.document.number ?? '…', path: `/eng/doc/${documentId}` }, { label: M.title }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const revs = d.revisions.filter(usable);
        const rev = revs.find((x) => x.id === route.query.get('rev')) ?? revs.find((x) => x.id === d.current) ?? revs[revs.length - 1];
        if (!rev) return <Alert tone="info">{M.noSheet}</Alert>;
        return <Sheet key={rev.id} d={d} rev={rev} revs={revs} />;
      }}</Loaded>
    </Shell>
  );
}

function Sheet({ d, rev, revs }: { d: SDoc; rev: SRev; revs: SRev[] }) {
  const { t, fmt } = useT();
  const E = t.eng; const M = E.mk;
  const route = useRoute();
  const sheets = rev.files.filter((f) => drawableMime(f.mime));
  const fileId = sheets.find((f) => f.id === route.query.get('file'))?.id ?? sheets[0]?.id ?? '';
  const file = sheets.find((f) => f.id === fileId);
  const page = Math.max(1, Number(route.query.get('page')) || 1);
  const go = (q: { rev?: string; file?: string; page?: number }) => navigate(`/eng/sheet/${d.document.id}`, { rev: q.rev ?? rev.id, file: q.file ?? fileId, page: String(q.page ?? page) }, { replace: true });
  /* the revision before this one, whose comments are checked on this sheet */
  const prev = revs[revs.findIndex((x) => x.id === rev.id) - 1] ?? null;
  const mine = d.comments.filter((c) => c.revisionId === rev.id);
  const earlier = prev ? d.comments.filter((c) => c.revisionId === prev.id) : [];
  const placed = (c: Comment & { mark: Mark | null }, carried: boolean) => {
    if (!c.mark) return null;
    const f = carried && prev ? carriedFile(c.mark.fileId, prev.files, rev.files) : c.mark.fileId;
    return f ? { ...c.mark, fileId: f } : null;
  };
  const canAdd = (d.can.manage || d.can.approve || d.can.send) && rev.state !== 'superseded';
  const canClose = d.can.approve || d.can.send;
  const [pages, setPages] = useState(1);
  const [focus, setFocus] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<Mark | null>(null);
  const [answering, setAnswering] = useState<Comment | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const step = async (c: Comment, s: 'close' | 'reopen') => { setErr(null); try { await api('POST', `/engineering/comments/${c.id}/step`, { body: { step: s, expectedVersion: c.version } }); invalidate('engineering'); } catch (e) { setErr(engError(t, e)); } };
  const marks = [
    ...mine.map((c) => ({ c, m: placed(c, false), carried: false })),
    ...earlier.map((c) => ({ c, m: placed(c, true), carried: true })),
  ];
  const here = marks.filter((x) => x.m && x.m.fileId === fileId && x.m.page === page);
  const where = (x: { m: Mark | null }) => (!x.m ? M.noPlace : x.m.fileId !== fileId ? M.otherSheet : x.m.page !== page ? fill(M.otherPage, { p: fmt.num(x.m.page) }) : fill(M.atPage, { p: fmt.num(x.m.page) }));
  const showAt = (x: { c: Comment; m: Mark | null }) => { setFocus(x.c.id); if (x.m && (x.m.fileId !== fileId || x.m.page !== page)) go({ file: x.m.fileId, page: x.m.page }); };

  return (
    <div className="grid gap-4" data-sheet-page={rev.code}>
      {/* DEF-080: the number keeps on one line on a phone (non-breaking hyphens) */}
      <PageHeader title={fill(M.heading, { n: d.document.number.replace(/-/g, '\u2011'), c: rev.code })} sub={d.document.title}>
        <div className="flex flex-wrap items-end gap-2">
          <SelectField label={M.revision} value={rev.id} onChange={(v) => navigate(`/eng/sheet/${d.document.id}`, { rev: v }, { replace: true })} options={revs.map((x) => ({ value: x.id, label: fill(E.rev, { c: x.code }) }))} />
          {sheets.length > 1 && <SelectField label={M.file} value={fileId} onChange={(v) => go({ file: v, page: 1 })} options={sheets.map((f) => ({ value: f.id, label: f.name }))} />}
        </div>
      </PageHeader>
      {err && <Alert tone="danger">{err}</Alert>}
      {!file ? <Alert tone="info"><span data-no-sheet>{M.noSheet}</span></Alert> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Panel title={file.name} icon={<PenLine className="size-4" />} meta={isPdfMime(file.mime) ? fill(M.page, { p: fmt.num(page), n: fmt.num(pages) }) : undefined}>
            <div className="grid gap-2">
              {canAdd && <p className="text-xs text-fg-2" data-draw-hint>{M.drawHint}</p>}
              <Canvas key={`${fileId}:${page}`} url={fileUrl(rev.id, fileId)} pdf={isPdfMime(file.mime)} page={page} onPages={setPages}
                marks={here.map((x) => ({ id: x.c.id, seq: x.c.seq, state: x.c.state, carried: x.carried, m: x.m!, label: x.carried && prev ? `${prev.code}·${x.c.seq}` : String(x.c.seq) }))}
                focus={focus} onFocus={setFocus} onDraw={canAdd ? (b) => setDrawn({ fileId, page, ...b }) : null} />
              {isPdfMime(file.mime) && pages > 1 && (
                <div className="flex items-center justify-center gap-2" data-pages>
                  <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => go({ page: page - 1 })} aria-label={M.prev}><ChevronRight className="size-4 ltr:rotate-180" /></Button>
                  <span className="num text-sm">{fill(M.page, { p: fmt.num(page), n: fmt.num(pages) })}</span>
                  <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => go({ page: page + 1 })} aria-label={M.next}><ChevronLeft className="size-4 ltr:rotate-180" /></Button>
                </div>
              )}
            </div>
          </Panel>
          <div className="grid content-start gap-4">
            <CommentList title={fill(M.thisRev, { c: rev.code })} items={marks.filter((x) => !x.carried)} focus={focus} where={where} onShow={showAt} data="mine"
              action={(c) => d.can.manage && (c.state === 'open' || c.state === 'answered') ? <Button size="sm" variant="ghost" onClick={() => setAnswering(c)} data-answer-comment>{E.answer}</Button> : null} />
            {prev && earlier.length > 0 && (
              <CommentList title={fill(M.earlier, { c: prev.code })} help={M.earlierHelp} items={marks.filter((x) => x.carried)} focus={focus} where={where} onShow={showAt} data="earlier"
                action={(c) => canClose && c.state === 'answered' ? <><Button size="sm" variant="ghost" onClick={() => step(c, 'close')} data-close-comment>{E.close}</Button><Button size="sm" variant="ghost" onClick={() => step(c, 'reopen')} data-reopen-comment>{E.reopen}</Button></> : null} />
            )}
          </div>
        </div>
      )}
      {drawn && <AddCommentDialog revisionId={rev.id} mark={drawn} title={M.addHere} onClose={() => setDrawn(null)} />}
      {answering && <AnswerCommentDialog c={answering} onClose={() => setAnswering(null)} />}
    </div>
  );
}

type Shown = { c: Comment; m: Mark | null; carried: boolean };
function CommentList({ title, help, items, focus, where, onShow, action, data }: { title: string; help?: string; items: Shown[]; focus: string | null; where: (x: Shown) => string; onShow: (x: Shown) => void; action: (c: Comment) => ReactNode; data: string }) {
  const { t, fmt } = useT();
  const E = t.eng; const M = E.mk;
  return (
    <Panel title={title} meta={fmt.num(items.length)}>
      {help && <p className="mb-2 text-xs text-fg-2">{help}</p>}
      {items.length === 0 ? <p className="text-sm text-fg-3">{M.none}</p> : (
        <ul className="grid gap-2" data-sheet-comments={data}>{items.map((x) => (
          <li key={x.c.id} className={cn('grid gap-1 rounded-lg border p-2 text-sm', focus === x.c.id ? 'border-accent bg-accent/5' : 'border-line')} data-sheet-comment={x.c.seq} data-comment-state={x.c.state}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="num text-xs text-fg-3">#{fmt.num(x.c.seq)}</span>
              <Badge tone="neutral">{E.sources[x.c.source]}</Badge>
              <Badge tone={x.c.state === 'open' ? (x.c.overdue ? 'danger' : 'warning') : x.c.state === 'answered' ? 'info' : 'success'}>{E.commentStates[x.c.state]}</Badge>
              <button type="button" className="text-xs text-fg-2 underline-offset-2 hover:underline disabled:no-underline" disabled={!x.m} onClick={() => onShow(x)} data-show-mark>{where(x)}</button>
            </div>
            <p>{x.c.text}</p>
            {x.c.response && <p className="border-s-2 border-line ps-2 text-fg-2">{x.c.responseKind === 'accepted' ? '✓ ' : '✕ '}{x.c.response}</p>}
            <div className="flex flex-wrap gap-1">{action(x.c)}</div>
          </li>
        ))}</ul>
      )}
    </Panel>
  );
}

/* the sheet drawn at the panel's width, the comments' boxes over it, and the box being dragged */
export function Canvas({ url, pdf, page, onPages, marks, focus, onFocus, onDraw }: {
  url: string; pdf: boolean; page: number; onPages: (n: number) => void;
  marks: { id: string; seq: number; state: string; carried: boolean; m: Mark; label: string }[];
  focus: string | null; onFocus: (id: string) => void; onDraw: ((b: { x: number; y: number; w: number; h: number }) => void) | null;
}) {
  const { t } = useT();
  const M = t.eng.mk;
  const host = useRef<HTMLDivElement>(null); const cv = useRef<HTMLCanvasElement>(null); const layer = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false); const [failed, setFailed] = useState(false);
  const [drag, setDrag] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    const width = Math.min(MAX_W, Math.max(320, Math.round((host.current?.clientWidth ?? 800) * Math.min(2, window.devicePixelRatio || 1))));
    sheetOf({ url, pdf }, page, width, ac.signal).then(({ canvas, pages }) => {
      const c = cv.current; if (!c || ac.signal.aborted) return;
      c.width = canvas.width; c.height = canvas.height; c.getContext('2d')!.drawImage(canvas, 0, 0);
      onPages(pages); setReady(true);
    }).catch(() => { if (!ac.signal.aborted) setFailed(true); });
    return () => ac.abort();
  }, [url, pdf, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (e: RPointerEvent) => { const r = layer.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const box = drag ? boxFrom(drag.a, drag.b) : null;
  const pct = (v: number) => `${v * 100}%`;
  if (failed) return <Alert tone="warning">{M.notReadable}</Alert>;
  return (
    <div ref={host} className="overflow-hidden rounded-lg border border-line bg-white">
      <div className="relative">
        <canvas ref={cv} className="block h-auto w-full" data-sheet-canvas={ready ? 'ready' : 'loading'} />
        <div ref={layer} className={cn('absolute inset-0', onDraw && 'cursor-crosshair touch-none')} data-mark-layer
          onPointerDown={onDraw ? (e) => { if (e.target !== e.currentTarget) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setDrag({ a: p, b: p }); } : undefined}
          onPointerMove={drag ? (e) => setDrag({ a: drag.a, b: at(e) }) : undefined}
          onPointerUp={drag ? (e) => { const b = boxFrom(drag.a, at(e)); setDrag(null); if (b && onDraw) onDraw(b); } : undefined}
          onPointerCancel={() => setDrag(null)}>
          {ready && marks.map((x) => (
            <button key={x.id} type="button" onClick={() => onFocus(x.id)} aria-label={`#${x.label}`}
              className={cn('absolute rounded-sm border-2', x.carried ? 'border-dashed' : '',
                x.state === 'closed' ? 'border-success bg-success/10' : x.state === 'answered' ? 'border-info bg-info/10' : 'border-danger bg-danger/10',
                focus === x.id && 'ring-2 ring-accent ring-offset-1')}
              style={{ left: pct(x.m.x), top: pct(x.m.y), width: pct(x.m.w), height: pct(x.m.h) }}
              data-mark={x.label} data-mark-state={x.state} data-mark-carried={x.carried ? 'yes' : undefined}>
              <span dir="ltr" className={cn('num absolute -top-2.5 start-0 -translate-y-1/2 rounded px-1 text-[11px] font-semibold text-white', x.state === 'closed' ? 'bg-success' : x.state === 'answered' ? 'bg-info' : 'bg-danger')}>{x.label}</span>
            </button>
          ))}
          {box && <div className="pointer-events-none absolute border-2 border-accent bg-accent/10" style={{ left: pct(box.x), top: pct(box.y), width: pct(box.w), height: pct(box.h) }} data-drawing />}
        </div>
      </div>
    </div>
  );
}
