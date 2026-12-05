/* The client's or consultant's reviewer in PAX (ADR-089; the owner's option, 1405/09/15). They see only the transmittals
   sent to them in PAX: the documents and revisions on them with their files, and answer each with the project's codes
   and a comment. Their answer is signed in their own session; nothing else of the project is shown to them. */
import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { Alert } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { FileChips } from '../forms/files';
import { Loaded, PageHeader } from '../common';
import { codeLabel, codeTone, engError, type CodeDef, type Comment, type Transmittal } from './engineering';
import { ReviewerQueries } from './queries';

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
  const [err, setErr] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: E.review.title, path: '/eng/review' }, { label: r.data?.transmittal.number ?? '…' }]}>
      <Loaded r={r}>{(d) => {
        const x = d.transmittal;
        const open = x.lines.filter((l) => !l.clientCode);
        const chosen = open.filter((l) => answers[l.id]?.code);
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
            {open.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={!chosen.length} data-review-submit onClick={async () => {
                  setErr(null);
                  try { await api('POST', `/engineering/review/transmittals/${x.id}/answer`, { body: { lines: chosen.map((l) => ({ lineId: l.id, code: answers[l.id]!.code, comment: answers[l.id]!.comment.trim() || null })), expectedVersion: x.version } }); setAnswers({}); invalidate('engineering'); }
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
