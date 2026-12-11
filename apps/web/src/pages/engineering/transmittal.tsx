/* One transmittal (ADR-089): its lines, sending it (the number comes from the numbering service and every revision is
   issued with the transmittal's purpose), the client's answer line by line with one code vocabulary, and its print. */
import { useState } from 'react';
import { Printer, Send, X } from 'lucide-react';
import { Badge, Button, CaseHero, cn, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, shownError, TextField } from '@/lib/ui';
import type { FileMeta } from '@/lib/files';
import { FilesInput } from '../forms/files';
import { sentLate } from '@pax/domain';
import { useEngineeringNav } from '@/lib/engineering-nav';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { codeLabel, codeTone, engError, type CodeDef, type Transmittal } from './engineering';
import { ReasonDialog } from './document';
import { TransmittalCopies } from './distribution';
import { QrCode, checkUrl } from '@/lib/qr';

const todayIso = () => new Date().toISOString().slice(0, 10);

export function EngTransmittalPage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<{ project: { id: string; code: string; name: string; legalEntityId: string }; codes: CodeDef[]; deemed?: { code: string; clause: string } | null; transmittal: Transmittal; names: Record<string, string | null>; can: { send: boolean } }>('GET', `/engineering/transmittals/${id}`, { signal }), [id], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'transmittals');
  const [sending, setSending] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [deeming, setDeeming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [err] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: E.transmittals, path: `/eng?project=${r.data?.project.id ?? ''}&view=transmittals` }, { label: r.data?.transmittal.number ?? E.draftTr }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const x = d.transmittal;
        return (
          <div className="grid gap-4" data-eng-transmittal={x.number ?? 'draft'}>
            <CaseHero reference={<bdi dir="ltr">{x.number ?? E.draftTr}</bdi>} kicker={`${x.kind === 'return' ? E.v.returnKind : (E.purposes as Record<string, string>)[x.purpose]} · ${(E.vias as Record<string, string>)[x.via]}`} title={x.recipient}
              chips={<>{x.lateSend && <span title={x.lateSend} data-late-flag><Badge tone="warning">{E.lateSend.badge}</Badge></span>}{x.overdue ? <Badge tone="danger">{E.overdueTr}</Badge> : <span data-tr-state={x.state}><Badge tone={x.state === 'answered' ? 'success' : x.state === 'sent' ? 'info' : 'neutral'}>{E.states[x.state]}</Badge></span>}</>}
              actions={<div className="flex gap-2 print:hidden">
                {x.state === 'draft' && d.can.send && <><Button size="sm" onClick={() => setSending(true)} data-send><Send className="size-3.5" />{E.send}</Button><Button size="sm" variant="ghost" onClick={() => setCancelling(true)}><X className="size-3.5" />{E.cancelTr}</Button></>}
                {(x.state === 'sent' || x.state === 'answered') && x.kind !== 'return' && d.can.send && <Button size="sm" onClick={() => setAnswering(true)} data-record-answer>{E.recordAnswer}</Button>}
                {d.can.send && d.deemed && x.lines.some((l) => l.deemable) && <Button size="sm" variant="secondary" onClick={() => setDeeming(true)} data-record-deemed>{E.dm.record}</Button>}
                <Button size="sm" variant="ghost" onClick={() => window.print()}><Printer className="size-3.5" />{E.print}</Button>
              </div>}
              facts={<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                <div><dt className="text-fg-3">{t.eng.project}</dt><dd>{d.project.code} — {d.project.name}</dd></div>
                <div><dt className="text-fg-3">{E.sentOn}</dt><dd className="num">{x.sentOn ? fmt.date(x.sentOn) : '—'}</dd></div>
                <div><dt className="text-fg-3">{E.dueOn2}</dt><dd className={cn('num', x.overdue && 'text-danger')}>{x.dueOn ? fmt.date(x.dueOn) : '—'}</dd></div>
                <div><dt className="text-fg-3">{E.cols.client}</dt><dd className="num">{fill(E.answered, { a: fmt.num(x.answered), n: fmt.num(x.total) })}</dd></div>
              </dl>} />
            {x.kind === 'return' && <p className="text-sm text-fg-2" data-return-note>{E.v.returnNote}</p>}
            {x.note && <p className="text-sm text-fg-2">{x.note}</p>}
            {err && <Alert>{err}</Alert>}
            <Panel title={E.lines} flush>
              {/* DEF-072: on a phone the sheets and the answer date give way, so the client's code stays in sight */}
              <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm" data-tr-lines>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.cols.number}</th><th className="hidden sm:table-cell">{E.cols.title}</th><th>{E.cols.rev}</th><th className="hidden sm:table-cell">{E.sheets}</th><th>{E.code}</th><th className="hidden sm:table-cell">{E.answeredOn}</th></tr></thead>
                <tbody className="divide-y divide-line">{x.lines.map((l) => (
                  <tr key={l.id} className="[&>td]:px-3 [&>td]:py-1.5" data-tr-line={l.number}>
                    <td className="num whitespace-nowrap text-xs" dir="ltr"><a className="hover:underline" href={`#/eng/doc/${l.documentId}`}>{l.number}</a><span className="block whitespace-normal text-2xs text-fg-2 sm:hidden" dir="auto">{l.title}</span></td>
                    <td className="hidden sm:table-cell">{l.title}</td><td className="num text-xs" dir="ltr">{l.code}</td><td className="num hidden text-xs sm:table-cell">{l.sheets ?? '—'}</td>
                    <td>{l.clientCode ? <span className="inline-flex flex-wrap items-center gap-1" data-code={l.clientCode}><Badge tone={codeTone(d.codes, l.clientCode)}>{codeLabel(d.codes, l.clientCode, lang)}</Badge>{l.deemed && <span data-deemed-line><Badge tone="neutral">{E.dm.badge}</Badge></span>}</span> : '—'}</td>
                    <td className="num hidden text-xs sm:table-cell">{l.answeredOn ? fmt.date(l.answeredOn) : '—'}{l.answerRef && <span className="ms-1 text-fg-3" dir="auto">{l.answerRef}</span>}</td>
                  </tr>))}</tbody>
              </table></div>
            </Panel>
            {/* E-2f: the controlled copies this transmittal made, with each receipt */}
            {x.state !== 'draft' && x.kind !== 'return' && <TransmittalCopies transmittalId={x.id} />}
            {/* ADR-089: the cover of the transmittal on A4 (the shared print layout): what is sent, why, and the receipt */}
            <PrintDocument title={E.transmittal} subtitle={`${d.project.code} — ${d.project.name}`} entityId={d.project.legalEntityId} reference={x.number}
              meta={[{ label: E.cols.number, value: x.number ?? E.draftTr, ltr: true }, { label: E.recipient, value: x.recipient }, { label: E.via, value: (E.vias as Record<string, string>)[x.via] },
                { label: E.purpose, value: (E.purposes as Record<string, string>)[x.purpose] }, { label: E.sentOn, value: x.sentOn ? fmt.date(x.sentOn) : null }, { label: E.dueOn2, value: x.dueOn ? fmt.date(x.dueOn) : null }]}>
              <PrintSection title={E.lines}>
                <table className="w-full border-collapse text-[11px]" data-print-lines>
                  <thead><tr className="[&>th]:border [&>th]:border-black/40 [&>th]:px-1.5 [&>th]:py-1 [&>th]:text-start"><th>#</th><th>{E.cols.number}</th><th>{E.cols.title}</th><th>{E.cols.rev}</th><th>{E.sheets}</th><th>{E.copies}</th><th>{E.code}</th>{x.state !== 'draft' && <th>{E.check.col}</th>}</tr></thead>
                  <tbody>{x.lines.map((l, i) => (
                    <tr key={l.id} className="[&>td]:border [&>td]:border-black/40 [&>td]:px-1.5 [&>td]:py-1"><td>{fmt.num(i + 1)}</td><td dir="ltr">{l.number}</td><td>{l.title}</td><td dir="ltr">{l.code}</td><td>{l.sheets ?? ''}</td><td>{l.copies ?? ''}</td><td>{l.clientCode ? `${codeLabel(d.codes, l.clientCode, lang)}${l.deemed ? ` (${E.dm.badge})` : ''}` : ''}</td>{x.state !== 'draft' && <td className="w-[64px]"><QrCode value={checkUrl(l.revisionId)} size={56} label={E.check.scan} /></td>}</tr>))}</tbody>
                </table>
              </PrintSection>
              {x.note && <PrintSection title={E.note}><p className="text-[12px]">{x.note}</p></PrintSection>}
              <PrintSignatures boxes={[{ key: 'sent', title: E.printSentBy, name: '', date: x.sentOn ? fmt.date(x.sentOn) : '' }, { key: 'received', title: E.printReceivedBy, name: '', date: '' }]} />
            </PrintDocument>
            {sending && <SendDialog x={x} deemed={!!d.deemed && x.kind !== 'return'} onClose={() => setSending(false)} />}
            {answering && <AnswerDialog x={x} codes={d.codes} onClose={() => setAnswering(false)} />}
            {deeming && d.deemed && <DeemedDialog x={x} rule={d.deemed} codes={d.codes} onClose={() => setDeeming(false)} />}
            {cancelling && <ReasonDialog title={E.cancelTr} onClose={() => setCancelling(false)} onSubmit={async (reason) => { await api('POST', `/engineering/transmittals/${x.id}/cancel`, { body: { reason } }); invalidate('engineering'); }} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

function SendDialog({ x, deemed, onClose }: { x: Transmittal; deemed: boolean; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const [sentOn, setSentOn] = useState(todayIso()); const [dueOn, setDueOn] = useState('');
  const [err, setErr] = useState<string | null>(null);
  /* DEF-131 recheck: registered more than three days after it was sent, with deemed approval on: the reason and the sending evidence */
  const late = deemed && !!sentOn && sentLate(sentOn, todayIso());
  const [reason, setReason] = useState(''); const [files, setFiles] = useState<string[]>([]); const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.sendTitle} submitLabel={E.send} canSubmit={!!sentOn && (!late || (reason.trim().length >= 10 && files.length > 0))}
      onSubmit={async () => {
        setErr(null);
        try { await api('POST', `/engineering/transmittals/${x.id}/send`, { body: { sentOn, dueOn: dueOn || null, ...(late ? { late: { reason: reason.trim(), fileIds: files } } : {}), expectedVersion: x.version } }); invalidate('engineering'); onClose(); }
        catch (e) { setErr(engError(t, e)); throw e; }
      }}>
      <TextField label={E.sentOn} type="date" value={sentOn} onChange={setSentOn} dir="ltr" />
      <TextField label={E.dueOn2} hint={fill(E.dueHelp, { n: '14' })} type="date" value={dueOn} onChange={setDueOn} dir="ltr" optional />
      {late && (
        <div className="grid gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3" data-late-send>
          <p className="text-xs text-fg-2">{E.lateSend.help}</p>
          <TextField label={E.lateSend.reason} value={reason} onChange={setReason} maxLength={300} />
          <div><p className="mb-1 text-xs font-medium text-fg-2">{E.lateSend.evidence}</p><FilesInput value={files} onChange={setFiles} meta={meta} onMeta={(m) => setMeta((y) => ({ ...y, [m.id]: m }))} max={10} /></div>
        </div>
      )}
      {err && <Alert>{err}</Alert>}
    </FormDialog>
  );
}

function AnswerDialog({ x, codes, onClose }: { x: Transmittal; codes: CodeDef[]; onClose: () => void }) {
  const { t, lang } = useT();
  const E = t.eng;
  /* DEF-130: a line already answered keeps its code unless "correct" is chosen with a reason; only new or changed answers are sent */
  const [rows, setRows] = useState(x.lines.filter((l) => !l.deemed).map((l) => ({ lineId: l.id, number: l.number, was: l.clientCode ?? '', code: l.clientCode ?? '', answeredOn: l.answeredOn ?? todayIso(), ref: l.answerRef ?? '', comment: '', correcting: false, reason: '' })));
  const upd = (i: number, k: 'code' | 'answeredOn' | 'ref' | 'comment' | 'reason', v: string) => setRows((r) => r.map((y, j) => (j === i ? { ...y, [k]: v } : y)));
  const toggle = (i: number) => setRows((r) => r.map((y, j) => (j === i ? { ...y, correcting: !y.correcting, code: y.was, reason: '' } : y)));
  const chosen = rows.filter((r) => r.code && r.code !== r.was);
  const missingReason = chosen.some((r) => r.was && r.reason.trim().length < 10);
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.recordAnswer} submitLabel={t.common.save} canSubmit={(chosen.length > 0 || rows.some((r) => r.comment.trim())) && !missingReason} wide
      onSubmit={async () => {
        setErr(null);
        try { await api('POST', `/engineering/transmittals/${x.id}/answer`, { body: { lines: chosen.map((r) => ({ lineId: r.lineId, code: r.code, answeredOn: r.answeredOn, ref: r.ref.trim() || null, ...(r.was ? { correction: r.reason.trim() } : {}) })), comments: rows.filter((r) => r.comment.trim()).map((r) => ({ lineId: r.lineId, text: r.comment.trim() })), expectedVersion: x.version } }); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
        invalidate('engineering'); onClose();
      }}>
      {err && <Alert tone="danger">{err}</Alert>}
      <div className="grid gap-3" data-answer-rows>{rows.map((r, i) => (
        <fieldset key={r.lineId} className="grid gap-2 rounded-lg border border-line p-3" data-answer-row={r.number}>
          <legend className="num px-1 text-xs font-semibold" dir="ltr">{r.number}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="grid gap-1 text-xs"><span className="text-fg-2">{E.code}</span>
              <select aria-label={`${E.code} ${r.number}`} value={r.code} onChange={(e) => upd(i, 'code', e.target.value)} disabled={!!r.was && !r.correcting} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm disabled:opacity-70"><option value="">—</option>{codes.map((c) => <option key={c.code} value={c.code}>{codeLabel(codes, c.code, lang)}</option>)}</select></label>
            <TextField label={E.answeredOn} type="date" value={r.answeredOn} onChange={(v) => upd(i, 'answeredOn', v)} dir="ltr" />
            <TextField label={E.answerRef} value={r.ref} onChange={(v) => upd(i, 'ref', v)} dir="ltr" optional maxLength={120} />
          </div>
          {r.was && (
            <div className="grid gap-2" data-answer-correct={r.number}>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={r.correcting} onChange={() => toggle(i)} data-correct-toggle={r.number} />{E.correctAnswer}</label>
              {r.correcting && <TextField label={E.correctionReason} value={r.reason} onChange={(v) => upd(i, 'reason', v)} maxLength={300} hint={E.correctionHint} />}
            </div>
          )}
          <TextField label={E.clientComment} value={r.comment} onChange={(v) => upd(i, 'comment', v)} optional maxLength={2000} />
        </fieldset>))}</div>
    </FormDialog>
  );
}

/* E-2e (owner, 1405/09/15): the approval the contract deems given once the client's delay has passed, recorded by
   document control for the lines it chooses; the rule, the clause and the date are shown before it is recorded */
function DeemedDialog({ x, rule, codes, onClose }: { x: Transmittal; rule: { code: string; clause: string }; codes: CodeDef[]; onClose: () => void }) {
  const { t, fmt, lang } = useT();
  const E = t.eng;
  const lines = x.lines.filter((l) => l.deemable);
  const [picked, setPicked] = useState<string[]>(lines.map((l) => l.id));
  const [err, setErr] = useState<string | null>(null);
  const on = x.dueOn ? new Date(Date.parse(`${x.dueOn}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : null;
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.dm.record} submitLabel={E.dm.record} canSubmit={picked.length > 0}
      onSubmit={async () => {
        setErr(null);
        try { await api('POST', `/engineering/transmittals/${x.id}/deemed`, { body: { lineIds: picked, expectedVersion: x.version } }); invalidate('engineering'); onClose(); }
        catch (e) { setErr(engError(t, e)); throw shownError(e); }
      }}>
      <p className="text-sm" data-deemed-intro>{fill(E.dm.intro, { d: x.dueOn ? fmt.date(x.dueOn) : '—', c: rule.clause, k: codeLabel(codes, rule.code, lang), o: on ? fmt.date(on) : '—' })}</p>
      <fieldset className="grid gap-1"><legend className="mb-1 text-xs text-fg-2">{E.dm.pick}</legend>
        {lines.map((l) => (
          <label key={l.id} className="flex items-center gap-2 text-sm" data-deemed-pick={l.number}>
            <input type="checkbox" checked={picked.includes(l.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, l.id] : p.filter((y) => y !== l.id)))} />
            <bdi dir="ltr" className="num text-xs">{l.number}</bdi><span className="text-fg-2">{l.title}</span>
          </label>))}
      </fieldset>
      <Alert tone="warning">{E.dm.confirm}</Alert>
      {err && <Alert>{err}</Alert>}
    </FormDialog>
  );
}
