/* One transmittal (ADR-089): its lines, sending it (the number comes from the numbering service and every revision is
   issued with the transmittal's purpose), the client's answer line by line with one code vocabulary, and its print. */
import { useState } from 'react';
import { Printer, Send, X } from 'lucide-react';
import { Badge, Button, CaseHero, cn, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { Alert, FormDialog, TextField } from '@/lib/ui';
import { useEngineeringNav } from '@/lib/engineering-nav';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { engError, type Transmittal } from './engineering';
import { ReasonDialog } from './document';

const todayIso = () => new Date().toISOString().slice(0, 10);
const CODES = ['1', '2', '3', '4', 'I'] as const;

export function EngTransmittalPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const E = t.eng;
  const r = useResource((signal) => api<{ project: { id: string; code: string; name: string }; transmittal: Transmittal; names: Record<string, string | null>; can: { send: boolean } }>('GET', `/engineering/transmittals/${id}`, { signal }), [id], ['engineering']);
  const moduleNav = useEngineeringNav(r.data?.project.id ?? null, 'transmittals');
  const [sending, setSending] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [err] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: t.moduleNames.engineering, path: '/eng' }, { label: E.transmittals, path: `/eng?project=${r.data?.project.id ?? ''}&view=transmittals` }, { label: r.data?.transmittal.number ?? E.draftTr }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => {
        const x = d.transmittal;
        return (
          <div className="grid gap-4" data-eng-transmittal={x.number ?? 'draft'}>
            <CaseHero reference={<bdi dir="ltr">{x.number ?? E.draftTr}</bdi>} kicker={`${(E.purposes as Record<string, string>)[x.purpose]} · ${(E.vias as Record<string, string>)[x.via]}`} title={x.recipient}
              chips={x.overdue ? <Badge tone="danger">{E.overdueTr}</Badge> : <span data-tr-state={x.state}><Badge tone={x.state === 'answered' ? 'success' : x.state === 'sent' ? 'info' : 'neutral'}>{E.states[x.state]}</Badge></span>}
              actions={<div className="flex gap-2 print:hidden">
                {x.state === 'draft' && d.can.send && <><Button size="sm" onClick={() => setSending(true)} data-send><Send className="size-3.5" />{E.send}</Button><Button size="sm" variant="ghost" onClick={() => setCancelling(true)}><X className="size-3.5" />{E.cancelTr}</Button></>}
                {(x.state === 'sent' || x.state === 'answered') && d.can.send && <Button size="sm" onClick={() => setAnswering(true)} data-record-answer>{E.recordAnswer}</Button>}
                <Button size="sm" variant="ghost" onClick={() => window.print()}><Printer className="size-3.5" />{E.print}</Button>
              </div>}
              facts={<dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                <div><dt className="text-fg-3">{t.eng.project}</dt><dd>{d.project.code} — {d.project.name}</dd></div>
                <div><dt className="text-fg-3">{E.sentOn}</dt><dd className="num">{x.sentOn ? fmt.date(x.sentOn) : '—'}</dd></div>
                <div><dt className="text-fg-3">{E.dueOn2}</dt><dd className={cn('num', x.overdue && 'text-danger')}>{x.dueOn ? fmt.date(x.dueOn) : '—'}</dd></div>
                <div><dt className="text-fg-3">{E.cols.client}</dt><dd className="num">{fill(E.answered, { a: fmt.num(x.answered), n: fmt.num(x.total) })}</dd></div>
              </dl>} />
            {x.note && <p className="text-sm text-fg-2">{x.note}</p>}
            {err && <Alert>{err}</Alert>}
            <Panel title={E.lines} flush>
              <table className="w-full text-sm" data-tr-lines>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{E.cols.number}</th><th>{E.cols.title}</th><th>{E.cols.rev}</th><th>{E.sheets}</th><th>{E.code}</th><th>{E.answeredOn}</th></tr></thead>
                <tbody className="divide-y divide-line">{x.lines.map((l) => (
                  <tr key={l.id} className="[&>td]:px-3 [&>td]:py-1.5" data-tr-line={l.number}>
                    <td className="num whitespace-nowrap text-xs" dir="ltr"><a className="hover:underline" href={`#/eng/doc/${l.documentId}`}>{l.number}</a></td>
                    <td>{l.title}</td><td className="num text-xs" dir="ltr">{l.code}</td><td className="num text-xs">{l.sheets ?? '—'}</td>
                    <td>{l.clientCode ? <span data-code={l.clientCode}><Badge tone={l.clientCode === '1' || l.clientCode === '2' ? 'success' : l.clientCode === 'I' ? 'neutral' : 'warning'}>{(E.codes as Record<string, string>)[l.clientCode]}</Badge></span> : '—'}</td>
                    <td className="num text-xs">{l.answeredOn ? fmt.date(l.answeredOn) : '—'}{l.answerRef && <span className="ms-1 text-fg-3" dir="ltr">{l.answerRef}</span>}</td>
                  </tr>))}</tbody>
              </table>
            </Panel>
            {sending && <SendDialog x={x} onClose={() => setSending(false)} />}
            {answering && <AnswerDialog x={x} onClose={() => setAnswering(false)} />}
            {cancelling && <ReasonDialog title={E.cancelTr} onClose={() => setCancelling(false)} onSubmit={async (reason) => { await api('POST', `/engineering/transmittals/${x.id}/cancel`, { body: { reason } }); invalidate('engineering'); }} />}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

function SendDialog({ x, onClose }: { x: Transmittal; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const [sentOn, setSentOn] = useState(todayIso()); const [dueOn, setDueOn] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.sendTitle} submitLabel={E.send} canSubmit={!!sentOn}
      onSubmit={async () => {
        setErr(null);
        try { await api('POST', `/engineering/transmittals/${x.id}/send`, { body: { sentOn, dueOn: dueOn || null, expectedVersion: x.version } }); invalidate('engineering'); onClose(); }
        catch (e) { setErr(engError(t, e)); throw e; }
      }}>
      <TextField label={E.sentOn} type="date" value={sentOn} onChange={setSentOn} dir="ltr" />
      <TextField label={E.dueOn2} hint={fill(E.dueHelp, { n: '14' })} type="date" value={dueOn} onChange={setDueOn} dir="ltr" optional />
      {err && <Alert>{err}</Alert>}
    </FormDialog>
  );
}

function AnswerDialog({ x, onClose }: { x: Transmittal; onClose: () => void }) {
  const { t } = useT();
  const E = t.eng;
  const [rows, setRows] = useState(x.lines.map((l) => ({ lineId: l.id, number: l.number, code: l.clientCode ?? '', answeredOn: l.answeredOn ?? todayIso(), ref: l.answerRef ?? '', comment: '' })));
  const upd = (i: number, k: 'code' | 'answeredOn' | 'ref' | 'comment', v: string) => setRows((r) => r.map((y, j) => (j === i ? { ...y, [k]: v } : y)));
  const chosen = rows.filter((r) => r.code);
  return (
    <FormDialog open onOpenChange={(o) => !o && onClose()} title={E.recordAnswer} submitLabel={t.common.save} canSubmit={chosen.length > 0} wide
      onSubmit={async () => {
        await api('POST', `/engineering/transmittals/${x.id}/answer`, { body: { lines: chosen.map((r) => ({ lineId: r.lineId, code: r.code, answeredOn: r.answeredOn, ref: r.ref.trim() || null })), comments: rows.filter((r) => r.comment.trim()).map((r) => ({ lineId: r.lineId, text: r.comment.trim() })), expectedVersion: x.version } });
        invalidate('engineering'); onClose();
      }}>
      <div className="grid gap-3" data-answer-rows>{rows.map((r, i) => (
        <fieldset key={r.lineId} className="grid gap-2 rounded-lg border border-line p-3" data-answer-row={r.number}>
          <legend className="num px-1 text-xs font-semibold" dir="ltr">{r.number}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="grid gap-1 text-xs"><span className="text-fg-2">{E.code}</span>
              <select aria-label={`${E.code} ${r.number}`} value={r.code} onChange={(e) => upd(i, 'code', e.target.value)} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm"><option value="">—</option>{CODES.map((c) => <option key={c} value={c}>{(E.codes as Record<string, string>)[c]}</option>)}</select></label>
            <TextField label={E.answeredOn} type="date" value={r.answeredOn} onChange={(v) => upd(i, 'answeredOn', v)} dir="ltr" />
            <TextField label={E.answerRef} value={r.ref} onChange={(v) => upd(i, 'ref', v)} dir="ltr" optional maxLength={120} />
          </div>
          <TextField label={E.clientComment} value={r.comment} onChange={(v) => upd(i, 'comment', v)} optional maxLength={2000} />
        </fieldset>))}</div>
    </FormDialog>
  );
}
