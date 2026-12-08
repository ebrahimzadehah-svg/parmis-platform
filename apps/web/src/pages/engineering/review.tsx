/* The client's or consultant's reviewer in PAX (ADR-089; the owner's option, 1405/09/15). They see only the transmittals
   sent to them in PAX: the documents and revisions on them with their files, and answer each with the project's codes
   and a comment. Their answer is signed in their own session; nothing else of the project is shown to them. E-2j: they
   may also draw boxes on a document's sheet, each with its comment; the boxes go with that document's answer and enter
   the comment resolution sheet at their place, like the company's own (E-2i). */
import { useState } from 'react';
import { drawableMime, isPdfMime, type Mark } from '@pax/domain';
import { ChevronLeft, ChevronRight, FileText, PenLine, X } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { Alert, FormDialog, SelectField, TextField } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { FileChips } from '../forms/files';
import { Loaded, PageHeader } from '../common';
import { codeLabel, codeTone, engError, type CodeDef, type Comment, type Transmittal } from './engineering';
import { ReviewerQueries } from './queries';
import { Canvas } from './markup';

export function EngReviewListPage() {
  const { t, fmt } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<{ items: Transmittal[] }>('GET', '/engineering/review', { signal }), [], ['engineering']);
  return (
    <Shell crumbs={[{ label: E.review.title }]}>
      <PageHeader title={E.review.title} sub={E.review.sub} />
      {/* E-2b: the technical queries sent to them in PAX */}
      <div className="mb-4"><ReviewerQueries /></div>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={E.review.none} /> : (
        <Panel flush title={E.transmittals}>
          <table className="w-full text-sm" data-review-list>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.cols.number}</th><th>{E.purpose}</th><th>{E.sentOn}</th><th>{E.dueOn2}</th><th>{E.cols.status}</th></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((x) => (
              <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/eng/review/${x.id}`)} data-review-item={x.number ?? ''}>
                <td className="num text-xs" dir="ltr"><RowLink to={`/eng/review/${x.id}`}>{x.number}</RowLink></td>
                <td className="text-xs">{(E.purposes as Record<string, string>)[x.purpose]}</td><td className="num text-xs">{x.sentOn ? fmt.date(x.sentOn) : '—'}</td><td className="num text-xs">{x.dueOn ? fmt.date(x.dueOn) : '—'}</td>
                <td>{x.overdue ? <Badge tone="danger">{E.overdueTr}</Badge> : <Badge tone={x.state === 'answered' ? 'success' : 'info'}>{fill(E.answered, { a: fmt.num(x.answered), n: fmt.num(x.total) })}</Badge>}</td>
              </tr>))}</tbody>
          </table>
        </Panel>
      )}</Loaded>
    </Shell>
  );
}

export function EngReviewPage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<{ project: { id: string; code: string; name: string }; codes: CodeDef[]; transmittal: Transmittal; files: Record<string, FileMeta[]>; comments: Comment[] }>('GET', `/engineering/review/transmittals/${id}`, { signal }), [id], ['engineering']);
  const [answers, setAnswers] = useState<Record<string, { code: string; comment: string }>>({});
  const [marks, setMarks] = useState<Record<string, { text: string; mark: Mark }[]>>({});
  const [sheetOf, setSheetOf] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: E.review.title, path: '/eng/review' }, { label: r.data?.transmittal.number ?? '…' }]}>
      <Loaded r={r}>{(d) => {
        const x = d.transmittal;
        const open = x.lines.filter((l) => !l.clientCode);
        const chosen = open.filter((l) => answers[l.id]?.code);
        /* marks go with a document's answer: a marked document needs its code */
        const needCode = open.some((l) => (marks[l.id]?.length ?? 0) > 0 && !answers[l.id]?.code);
        return (
          <div className="grid gap-4" data-eng-review={x.number ?? ''}>
            <CaseHero reference={<bdi dir="ltr">{x.number}</bdi>} kicker={`${d.project.code} — ${d.project.name}`} title={(E.purposes as Record<string, string>)[x.purpose] ?? x.purpose}
              chips={x.overdue ? <Badge tone="danger">{E.overdueTr}</Badge> : <Badge tone={x.state === 'answered' ? 'success' : 'info'}>{fill(E.answered, { a: fmt.num(x.answered), n: fmt.num(x.total) })}</Badge>}
              facts={<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-3">
                <div><dt className="text-fg-3">{E.sentOn}</dt><dd className="num">{x.sentOn ? fmt.date(x.sentOn) : '—'}</dd></div>
                <div><dt className="text-fg-3">{E.dueOn2}</dt><dd className="num">{x.dueOn ? fmt.date(x.dueOn) : '—'}</dd></div>
              </dl>} />
            <Panel title={E.lines} icon={<FileText className="size-4" />} flush>
              <ul className="divide-y divide-line" data-review-lines>{x.lines.map((l) => (
                <li key={l.id} className="grid gap-2 px-4 py-3" data-review-line={l.number}>
                  <div className="flex flex-wrap items-center gap-2"><span className="num font-semibold" dir="ltr">{l.number}</span><span className="num text-xs text-fg-2" dir="ltr">{fill(E.rev, { c: l.code })}</span><span>{l.title}</span>
                    {l.clientCode && <Badge tone={codeTone(d.codes, l.clientCode)}>{codeLabel(d.codes, l.clientCode, lang)}</Badge>}</div>
                  <FileChips ids={(d.files[l.revisionId] ?? []).map((f) => f.id)} meta={Object.fromEntries((d.files[l.revisionId] ?? []).map((f) => [f.id, f]))} href={(f) => `/api/v1/engineering/review/transmittals/${x.id}/revisions/${l.revisionId}/files/${f}`} />
                  {d.comments.filter((c) => c.revisionId === l.revisionId).map((c) => <p key={c.id} className="border-s-2 border-line ps-2 text-xs text-fg-2">#{fmt.num(c.seq)} {c.text}{c.response && <span className="block text-fg-3">↳ {c.response}</span>}</p>)}
                  {!l.clientCode && (d.files[l.revisionId] ?? []).some((f) => drawableMime(f.mime)) && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setSheetOf(sheetOf === l.id ? null : l.id)} data-review-mark={l.number}><PenLine className="size-3.5" />{sheetOf === l.id ? E.mk.hide : E.mk.markOn}</Button>
                      {(marks[l.id]?.length ?? 0) > 0 && <span data-review-marks={marks[l.id]!.length}><Badge tone="info">{fill(E.mk.marks, { n: fmt.num(marks[l.id]!.length) })}</Badge></span>}
                    </div>
                  )}
                  {!l.clientCode && sheetOf === l.id && (
                    <ReviewSheet base={`/api/v1/engineering/review/transmittals/${x.id}/revisions/${l.revisionId}/files`} files={(d.files[l.revisionId] ?? []).filter((f) => drawableMime(f.mime))}
                      marks={marks[l.id] ?? []} onChange={(v) => setMarks((m) => ({ ...m, [l.id]: v }))} />
                  )}
                  {!l.clientCode && (
                    <div className="grid gap-2 sm:grid-cols-[220px_1fr]">
                      <select aria-label={`${E.code} ${l.number}`} value={answers[l.id]?.code ?? ''} onChange={(e) => setAnswers((a) => ({ ...a, [l.id]: { code: e.target.value, comment: a[l.id]?.comment ?? '' } }))} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm">
                        <option value="">—</option>{d.codes.map((c) => <option key={c.code} value={c.code}>{codeLabel(d.codes, c.code, lang)}</option>)}
                      </select>
                      <input aria-label={`${E.review.comment} ${l.number}`} placeholder={E.review.comment} value={answers[l.id]?.comment ?? ''} onChange={(e) => setAnswers((a) => ({ ...a, [l.id]: { code: a[l.id]?.code ?? '', comment: e.target.value } }))} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm" maxLength={2000} />
                    </div>
                  )}
                </li>))}</ul>
            </Panel>
            {err && <Alert>{err}</Alert>}
            {needCode && <Alert tone="warning"><span data-review-need-code>{E.mk.needCode}</span></Alert>}
            {open.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={!chosen.length || needCode} data-review-submit onClick={async () => {
                  setErr(null);
                  try { await api('POST', `/engineering/review/transmittals/${x.id}/answer`, { body: { lines: chosen.map((l) => ({ lineId: l.id, code: answers[l.id]!.code, comment: answers[l.id]!.comment.trim() || null, ...(marks[l.id]?.length ? { marks: marks[l.id] } : {}) })), expectedVersion: x.version } }); setAnswers({}); setMarks({}); setSheetOf(null); invalidate('engineering'); }
                  catch (e) { setErr(engError(t, e)); }
                }}>{fill(E.review.submit, { n: fmt.num(chosen.length) })}</Button>
                <span className="text-xs text-fg-3">{E.review.signNote}</span>
              </div>
            )}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

/* the reviewer's sheet: the document's drawing with the boxes they drew, kept until they send the answer */
function ReviewSheet({ base, files, marks, onChange }: { base: string; files: FileMeta[]; marks: { text: string; mark: Mark }[]; onChange: (v: { text: string; mark: Mark }[]) => void }) {
  const { t, fmt } = useT();
  const E = t.eng; const M = E.mk;
  const [fileId, setFileId] = useState(files[0]?.id ?? '');
  const [page, setPage] = useState(1); const [pages, setPages] = useState(1);
  const [drawn, setDrawn] = useState<Mark | null>(null); const [text, setText] = useState('');
  const [focus, setFocus] = useState<string | null>(null);
  const file = files.find((f) => f.id === fileId);
  if (!file) return null;
  const pdf = isPdfMime(file.mime);
  const here = marks.map((m, k) => ({ m, k })).filter((x) => x.m.mark.fileId === fileId && x.m.mark.page === page);
  return (
    <div className="grid max-w-4xl gap-2 rounded-lg border border-line p-2" data-review-sheet>
      <div className="flex flex-wrap items-end gap-2">
        {files.length > 1 && <SelectField label={M.file} value={fileId} onChange={(v) => { setFileId(v); setPage(1); }} options={files.map((f) => ({ value: f.id, label: f.name }))} />}
        <p className="text-xs text-fg-2">{M.drawHint} {M.sentWith}</p>
      </div>
      <Canvas key={`${fileId}:${page}`} url={`${base}/${fileId}`} pdf={pdf} page={page} onPages={setPages}
        marks={here.map((x) => ({ id: String(x.k), seq: x.k + 1, state: 'open', carried: false, m: x.m.mark, label: String(x.k + 1) }))}
        focus={focus} onFocus={setFocus} onDraw={(b) => { setDrawn({ fileId, page, ...b }); setText(''); }} />
      {pdf && pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={M.prev}><ChevronRight className="size-4 ltr:rotate-180" /></Button>
          <span className="num text-sm">{fill(M.page, { p: fmt.num(page), n: fmt.num(pages) })}</span>
          <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label={M.next}><ChevronLeft className="size-4 ltr:rotate-180" /></Button>
        </div>
      )}
      {marks.length > 0 && <ul className="grid gap-1" data-review-mark-list>{marks.map((m, k) => (
        <li key={k} className="flex items-start gap-2 text-sm" data-review-mark-item={k + 1}>
          <span className="num text-xs text-fg-3">#{fmt.num(k + 1)}</span>
          <button type="button" className="text-xs text-fg-2 hover:underline" onClick={() => { setFileId(m.mark.fileId); setPage(m.mark.page); setFocus(String(k)); }}>{fill(M.atPage, { p: fmt.num(m.mark.page) })}</button>
          <span className="flex-1">{m.text}</span>
          <Button size="sm" variant="ghost" aria-label={`${M.remove} #${k + 1}`} onClick={() => onChange(marks.filter((_, i) => i !== k))} data-review-mark-remove><X className="size-3.5" /></Button>
        </li>))}</ul>}
      {drawn && (
        <FormDialog open onOpenChange={(o) => !o && setDrawn(null)} title={M.addHere} submitLabel={t.common.save} canSubmit={!!text.trim()}
          onSubmit={async () => { onChange([...marks, { text: text.trim(), mark: drawn }]); setDrawn(null); }}>
          <TextField label={E.text} value={text} onChange={setText} maxLength={2000} />
        </FormDialog>
      )}
    </div>
  );
}
