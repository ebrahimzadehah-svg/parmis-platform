/* One form: what was filled in, its number and state, the approval route with names and dates, the history, and what
   the person may do now (edit, send, withdraw, void, delete; for client forms: record sending and the answer, open the
   revision). Print gives the formal A4 sheet with the signature boxes of the legacy forms, filled in by the approvals. */
import { useState } from 'react';
import { Archive, ArrowRight, BadgeCheck, FileClock, History, Lock, Pencil, Printer, Send, Trash2, Undo2, XCircle } from 'lucide-react';
import { ApprovalTimeline, Badge, Button, KpiTile, Panel, type TimelineStep } from '@pax/ui';
import { CLIENT_RESULTS, tableSums } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useProjects } from '@/lib/project';
import { useUnits } from '@/lib/context';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert, ConfirmDialog, errorText, FormDialog, TextField, useToast } from '@/lib/ui';
import { useCounts } from '@/shell/counts';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { FormValuesView, useActivities } from './fields';
import { ActionsPanel } from './actions';
import { FileChips, FilesInput } from './files';
import type { FileMeta } from '@/lib/files';
import { CompanyLogo } from '@/lib/logo';
import { CLIENT_TONE, loc, numberOf, STATUS_TONE, useFormCatalogue, type CatalogueForm, type SubmissionDetail } from './model';

const today = () => new Date().toISOString().slice(0, 10);

/* a company form no longer in the catalogue (archived): read as its pinned version published it */
function archivedForm(d: SubmissionDetail): CatalogueForm | null {
  if (!d.formInfo?.custom) return null;
  return { key: d.form, code: d.code, group: 'internal', owner: 'custom', scope: 'either', name: d.formInfo.name, approval: d.formInfo.approval, client: null, incoming: false, personnel: false, requester: d.formInfo.requester, stages: [], extraSignatures: [], titleFields: [], definition: d.schema, custom: true };
}

export function FormPage({ id }: { id: string }) {
  const { t } = useT();
  const cat = useFormCatalogue();
  const d = useResource((signal) => api<SubmissionDetail>('GET', `/forms/submissions/${id}`, { signal }), [id], ['forms', 'inbox']);
  return (
    <Shell crumbs={[{ label: t.forms.title, path: '/forms' }, { label: d.data ? (numberOf(d.data) ?? d.data.title) : '…' }]}>
      <Loaded r={cat}>{(items) => <Loaded r={d}>{(x) => {
        const c = items.find((i) => i.key === x.form) ?? archivedForm(x);
        return c ? <FormDetail c={c} d={x} reload={d.reload} /> : <Alert>{t.errors['not-found']}</Alert>;
      }}</Loaded>}</Loaded>
    </Shell>
  );
}

/* the approval steps with the people and dates (shared with the print) */
function useSteps(c: CatalogueForm, d: SubmissionDetail) {
  const { t, lang, fmt } = useT();
  const req = d.request;
  const name = (u: string) => d.names[u] ?? '—';
  /* the route the form really took (the company may have changed the shipped one in the route editor, F-2) */
  const stages = req ? req.route.map((x) => ({ key: x.key, label: c.stages.find((s) => s.key === x.key)?.label ?? { fa: x.name, en: x.name, fr: x.name } })) : c.stages;
  return stages.map((s) => {
    const r = req?.route.find((x) => x.key === s.key);
    const acts = req?.history.filter((h) => h.round === req.round && h.stage === s.key && h.action !== 'comment') ?? [];
    const last = acts[acts.length - 1];
    const idx = req ? req.route.findIndex((x) => x.key === req.currentStage) : -1;
    const me = req ? req.route.findIndex((x) => x.key === s.key) : -1;
    const state: TimelineStep['state'] = r?.skipped ? 'done' : req?.status === 'in_progress' ? (me < idx ? 'done' : me === idx ? 'current' : 'upcoming') : acts.length ? 'done' : 'upcoming';
    const members = r?.groups.flatMap((g) => g.members) ?? [];
    return {
      key: s.key, label: loc(s.label, lang), last, state, skipped: !!r?.skipped,
      who: last ? name(last.actor) : members.map(name).join(lang === 'fa' ? '، ' : ', ') + (r?.groups.some((g) => g.fallback) ? ` (${t.forms.fallback})` : ''),
      when: last ? fmt.dateTime(last.at) : state === 'current' ? `${t.request.current}${req?.due ? ` · ${fmt.date(req.due)}` : ''}` : r?.skipped ? t.forms.skipped : t.request.waiting,
    };
  });
}

function FormDetail({ c, d, reload }: { c: CatalogueForm; d: SubmissionDetail; reload: () => void }) {
  const { t, lang, fmt } = useT();
  const { ready } = useReady();
  const toast = useToast();
  const counts = useCounts();
  const projects = useProjects();
  const activities = useActivities(d.projectId, c.definition.fields.some((f) => f.type === 'activity' || f.columns?.some((x) => x.type === 'activity')));
  const steps = useSteps(c, d);
  const [dlg, setDlg] = useState<null | 'withdraw' | 'void' | 'remove' | 'send' | 'answer' | 'archive'>(null);
  const me = ready.user.id;
  const project = projects.data?.items.find((p) => p.id === d.projectId);
  const unit = useUnits().data?.items.find((u) => u.id === d.operationalUnitId);
  const run = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    try { await fn(); toast(ok); invalidate('forms', 'inbox'); counts.refresh(); (after ?? reload)(); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  const fileMeta: Record<string, FileMeta> = Object.fromEntries([...(d.files ?? []), ...(d.signed ?? [])].map((f) => [f.id, f]));
  const fileHref = (fid: string) => `/api/v1/forms/submissions/${d.id}/files/${fid}`;
  const signed = !!(d.archive?.no || (d.signed ?? []).length);
  const actionLabel = (a: string) => (t.request.actions as Record<string, string>)[a] ?? a;
  const timeline: TimelineStep[] = steps.map((s) => ({
    title: s.label, state: s.state, actor: s.who, when: s.when,
    badges: s.last ? <Badge tone={s.last.action === 'approve' ? 'success' : s.last.action === 'reject' ? 'danger' : 'warning'}>{actionLabel(s.last.action)}</Badge> : undefined,
  }));
  const results = c.client ? CLIENT_RESULTS[c.client.kind].values : [];
  const resultLabel = (v: string | null) => (v && c.client ? ((t.forms.client.results as Record<string, Record<string, string>>)[c.client.kind]?.[v] ?? v) : '—');

  return (
    <>
      <PageHeader title={d.title} sub={<span className="inline-flex flex-wrap items-center gap-2">
        <span>{loc(c.name, lang)}</span>
        {numberOf(d) && <span className="num font-medium text-fg" dir="ltr">{numberOf(d)}</span>}
        <span>· {project ? `${project.code} — ${project.name}` : unit ? `${unit.code} — ${unit.name}` : t.forms.companyWide}</span>
        {c.personnel && <span className="inline-flex items-center gap-1 text-xs"><Lock className="size-3" />{t.forms.personnel}</span>}
      </span>}>
        <Badge tone={STATUS_TONE[d.status]}>{t.forms.statuses[d.status]}</Badge>
        {signed && <Badge tone="success"><BadgeCheck className="size-3" />{t.files.signedBadge}</Badge>}
        {d.client.status && <Badge tone={d.client.overdue ? 'danger' : CLIENT_TONE[d.client.status]}>{d.client.overdue ? t.forms.overdue : t.forms.clientStatuses[d.client.status]}</Badge>}
        {d.can.edit && <Button variant="primary" onClick={() => navigate(`/forms/${d.id}/edit`)}><Pencil className="size-4" />{t.forms.edit}</Button>}
        {d.status !== 'draft' && <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4" />{t.forms.print}</Button>}
      </PageHeader>

      {d.status === 'returned' && d.returnReason && <div className="mb-4"><Alert tone="info">{t.forms.returnedBy}: {d.returnReason}</Alert></div>}
      {d.status === 'voided' && d.voidReason && <div className="mb-4"><Alert>{fill(t.forms.voidedBecause, { r: d.voidReason })}</Alert></div>}
      {(d.previousId || d.supersededBy) && (
        <div className="mb-4 flex flex-wrap gap-3 text-sm">
          {d.previousId && <a className="inline-flex items-center gap-1 text-accent-text hover:underline" href={`#/forms/${d.previousId}`}><FileClock className="size-4" />{t.forms.client.previous}</a>}
          {d.supersededBy && <a className="inline-flex items-center gap-1 text-accent-text hover:underline" href={`#/forms/${d.supersededBy}`}><ArrowRight className="size-4 rtl:rotate-180" />{t.forms.client.next}</a>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          {d.form === 'mission-report' && <MissionBalance d={d} />}
          <Panel><FormValuesView def={d.schema} values={d.data} names={d.names} activities={activities.data ?? []} files={fileMeta} fileHref={fileHref} /></Panel>
          <ActionsPanel items={d.actions ?? []} names={d.names} reload={reload} />
          {d.request && d.request.history.length > 0 && (
            <Panel title={t.forms.history} icon={<History className="size-4" />} flush>
              <ol className="divide-y divide-line">
                {d.request.history.map((h) => (
                  <li key={h.seq} className="px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-medium">{d.names[h.actor] ?? '—'}{h.actor === me ? ` (${t.common.you})` : ''}</span>
                      <Badge variant="outline">{actionLabel(h.action)}</Badge>
                      {h.round > 1 && <span className="text-2xs text-fg-3">{fill(t.inbox.round, { n: fmt.num(h.round) })}</span>}
                      <span className="ms-auto text-xs text-fg-2">{fmt.dateTime(h.at)}</span>
                    </div>
                    {(h.reason || h.comment) && <p className="mt-1 whitespace-pre-wrap text-fg-2">{h.reason ?? h.comment}</p>}
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </div>
        <div className="flex flex-col gap-4">
          <Panel title={t.forms.route}>
            {!c.approval ? <p className="text-sm text-fg-2">{t.forms.routeNone}</p> : (
              <div className="flex flex-col gap-3">
                <div className="text-xs text-fg-2">{t.forms.requester}: <span className="text-fg">{d.names[d.createdBy] ?? '—'}</span>{d.submittedAt && <> · {fmt.dateTime(d.submittedAt)}</>}</div>
                <ApprovalTimeline steps={timeline} />
              </div>
            )}
          </Panel>
          {c.client && (d.status === 'approved' || d.status === 'final' || d.client.status) && (
            <Panel title={t.forms.client.title}>
              <div className="flex flex-col gap-2 text-sm">
                {d.client.sentOn && (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-fg-2">{t.forms.client.on}</dt><dd className="num">{fmt.date(d.client.sentOn)}{d.client.sentRef && <> · <bdi dir="ltr">{d.client.sentRef}</bdi></>}</dd>
                    <dt className="text-fg-2">{t.forms.client.dueOn}</dt><dd className={d.client.overdue ? 'num font-medium text-danger' : 'num'}>{fmt.date(d.client.dueOn)}{d.client.overdue && <> · {t.forms.overdue}</>}</dd>
                  </dl>
                )}
                {d.client.result && <div className="rounded-md bg-surface-2 p-2">
                  <div className="font-medium">{resultLabel(d.client.result)}</div>
                  <div className="num text-xs text-fg-2">{fmt.date(d.client.answeredOn)}{d.client.answerRef && <> · <bdi dir="ltr">{d.client.answerRef}</bdi></>}</div>
                  {d.client.answer && <p className="mt-1 whitespace-pre-wrap">{d.client.answer}</p>}
                </div>}
                <div className="flex flex-wrap gap-2 pt-1">
                  {d.can.send && <Button size="sm" variant="primary" onClick={() => setDlg('send')}><Send className="size-3.5" />{t.forms.client.send}</Button>}
                  {d.can.answer && <Button size="sm" variant="primary" onClick={() => setDlg('answer')}>{t.forms.client.answer}</Button>}
                  {d.can.revise && <Button size="sm" variant="secondary" onClick={() => void run(async () => { const r = await api<{ id: string }>('POST', `/forms/submissions/${d.id}/revise`, {}); navigate(`/forms/${r.id}/edit`); }, fill(t.forms.client.revised, { n: fmt.num(d.revision + 1) }), () => undefined)}>{t.forms.client.revise}</Button>}
                </div>
              </div>
            </Panel>
          )}
          {(d.can.archive || signed) && (
            <Panel title={t.files.archiveTitle} icon={<Archive className="size-4" />} actions={d.can.archive ? <Button size="sm" variant={signed ? 'ghost' : 'secondary'} onClick={() => setDlg('archive')}>{signed ? t.common.edit : t.files.archiveAdd}</Button> : undefined}>
              {signed ? (
                <div className="flex flex-col gap-2 text-sm">
                  {(d.archive?.no || d.archive?.date) && <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    {d.archive?.no && <><dt className="text-fg-2">{t.files.archiveNo}</dt><dd className="num" dir="auto">{d.archive.no}</dd></>}
                    {d.archive?.date && <><dt className="text-fg-2">{t.files.archiveDate}</dt><dd className="num">{fmt.date(d.archive.date)}</dd></>}
                  </dl>}
                  <FileChips ids={(d.signed ?? []).map((f) => f.id)} meta={fileMeta} href={fileHref} />
                </div>
              ) : <p className="text-sm text-fg-2">{t.files.archiveHelp}</p>}
            </Panel>
          )}
          {(d.can.withdraw || d.can.void || d.can.remove || d.can.submit) && (
            <Panel>
              <div className="flex flex-wrap gap-2">
                {d.can.submit && <Button size="sm" variant="primary" onClick={() => navigate(`/forms/${d.id}/edit`)}><Send className="size-3.5" />{c.approval ? t.forms.send : t.forms.record}</Button>}
                {d.can.withdraw && <Button size="sm" variant="secondary" onClick={() => setDlg('withdraw')}><Undo2 className="size-3.5" />{t.forms.withdraw}</Button>}
                {d.can.remove && <Button size="sm" variant="secondary" onClick={() => setDlg('remove')}><Trash2 className="size-3.5" />{t.forms.remove}</Button>}
                {d.can.void && <Button size="sm" variant="ghost" onClick={() => setDlg('void')}><XCircle className="size-3.5" />{t.forms.void}</Button>}
              </div>
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog open={dlg === 'withdraw'} onOpenChange={(o) => setDlg(o ? 'withdraw' : null)} title={t.forms.withdrawConfirm} confirmLabel={t.forms.withdraw}
        onConfirm={() => run(() => api('POST', `/forms/submissions/${d.id}/withdraw`, { body: {} }), t.forms.saved)} />
      <ConfirmDialog open={dlg === 'remove'} onOpenChange={(o) => setDlg(o ? 'remove' : null)} title={t.forms.removeConfirm} confirmLabel={t.forms.remove} danger
        onConfirm={() => run(() => api('DELETE', `/forms/submissions/${d.id}`), t.forms.removed, () => navigate('/forms'))} />
      {dlg === 'archive' && <ArchiveDialog d={d} meta={fileMeta} onClose={() => setDlg(null)} onDone={() => { toast(t.files.archived); invalidate('forms'); reload(); }} />}
      {dlg === 'void' && <VoidDialog id={d.id} onClose={() => setDlg(null)} onDone={() => { toast(t.forms.voidedOk); invalidate('forms', 'inbox'); reload(); }} />}
      {dlg === 'send' && c.client && <SendDialog id={d.id} dueDays={c.client.dueDays} onClose={() => setDlg(null)} onDone={reload} />}
      {dlg === 'answer' && c.client && <AnswerDialog id={d.id} results={results} label={resultLabel} kind={c.client.kind} onClose={() => setDlg(null)} onDone={reload} />}
      <PrintForm c={c} d={d} steps={steps} project={project ? `${project.code} — ${project.name}` : unit ? `${unit.code} — ${unit.name}` : t.forms.companyWide} activities={activities.data ?? []} />
    </>
  );
}

/* legacy fmMrBox: what the traveller spent against the advance, and who owes whom */
function MissionBalance({ d }: { d: SubmissionDetail }) {
  const { t, fmt } = useT();
  const total = (tableSums(d.schema, d.data).ex?.amt ?? 0); const adv = typeof d.data.adv === 'number' ? d.data.adv : 0; const bal = total - adv;
  const cur = typeof d.data.cur === 'string' ? ` ${d.data.cur}` : '';
  return (
    <div className="grid grid-cols-3 gap-3">
      <KpiTile label={t.forms.mr.total} value={`${fmt.num(total)}${cur}`} />
      <KpiTile label={t.forms.mr.advance} value={`${fmt.num(adv)}${cur}`} />
      <KpiTile label={bal >= 0 ? t.forms.mr.pay : t.forms.mr.refund} value={`${fmt.num(Math.abs(bal))}${cur}`} tone={bal >= 0 ? 'success' : 'danger'} sub={bal >= 0 ? t.forms.mr.pay : t.forms.mr.refund} />
    </div>
  );
}

function VoidDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.forms.voidTitle} description={t.forms.voidHint} submitLabel={t.forms.void} canSubmit={reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/forms/submissions/${id}/void`, { body: { reason: reason.trim() } }); onDone(); }}>
      <TextField label={t.forms.voidReason} value={reason} onChange={setReason} maxLength={1000} autoFocus />
    </FormDialog>
  );
}

const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

function SendDialog({ id, dueDays, onClose, onDone }: { id: string; dueDays: number; onClose: () => void; onDone: () => void }) {
  const { t , fmt } = useT();
  const toast = useToast();
  const [on, setOn] = useState(today());
  const [ref, setRef] = useState('');
  const [due, setDue] = useState(addDays(today(), dueDays));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.forms.client.sendTitle} submitLabel={t.forms.client.send} canSubmit={!!on && !!due && due >= on}
      onSubmit={async () => { await api('POST', `/forms/submissions/${id}/client-sent`, { body: { on, ref: ref.trim() || null, dueOn: due } }); toast(t.forms.saved); invalidate('forms'); onDone(); }}>
      <TextField label={t.forms.client.on} type="date" dir="ltr" value={on} onChange={(v) => { setOn(v); if (v) setDue(addDays(v, dueDays)); }} />
      <TextField label={t.forms.client.ref} value={ref} onChange={setRef} maxLength={120} optional dir="auto" hint={t.files.autoNumber} />
      <TextField label={t.forms.client.dueOn} type="date" dir="ltr" value={due} onChange={setDue} hint={fill(t.forms.client.dueHint, { n: fmt.num(dueDays) })} />
    </FormDialog>
  );
}

function AnswerDialog({ id, results, label, kind, onClose, onDone }: { id: string; results: string[]; label: (v: string) => string; kind: string; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const [result, setResult] = useState(results[0] ?? '');
  const [on, setOn] = useState(today());
  const [answer, setAnswer] = useState('');
  const [ref, setRef] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.forms.client.answerTitle} submitLabel={t.forms.client.answer} canSubmit={!!result && !!on && (kind !== 'answer' || answer.trim().length > 0)}
      onSubmit={async () => { await api('POST', `/forms/submissions/${id}/client-answer`, { body: { result, on, answer: answer.trim() || null, ref: ref.trim() || null } }); toast(t.forms.saved); invalidate('forms'); onDone(); }}>
      {results.length > 1 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-sm font-medium">{t.forms.client.result}</legend>
          {results.map((r) => <label key={r} className="flex items-center gap-2 text-sm"><input type="radio" name="result" checked={result === r} onChange={() => setResult(r)} />{label(r)}</label>)}
        </fieldset>
      )}
      <TextField label={t.forms.client.on} type="date" dir="ltr" value={on} onChange={setOn} />
      <label className="flex flex-col gap-1.5 text-sm font-medium">{t.forms.client.text}
        <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={4} maxLength={4000} className="w-full rounded-md border border-line-input bg-surface px-2.5 py-2 text-sm font-normal" />
      </label>
      <TextField label={t.forms.client.answerRef} value={ref} onChange={setRef} maxLength={120} optional dir="auto" />
    </FormDialog>
  );
}

/* the formal A4 sheet: header with company, form, number and dates; the data; the signature boxes of the route filled
   with the approvers' names and dates; the client box for client forms */
function PrintForm({ c, d, steps, project, activities }: { c: CatalogueForm; d: SubmissionDetail; steps: ReturnType<typeof useSteps>; project: string; activities: { id: string; code: string; name: string }[] }) {
  const { t, lang, fmt } = useT();
  const { ready } = useReady();
  const box = (title: string, who: string, when: string) => (
    <div className="flex min-h-[86px] flex-col justify-between border border-black p-2 text-[11px]">
      <div className="font-semibold">{title}</div>
      <div>{t.forms.sheet.name}: {who}</div>
      <div className="flex justify-between gap-2"><span>{t.forms.sheet.date}: {when}</span><span>{t.forms.sheet.sign}:</span></div>
    </div>
  );
  const resultText = d.client.result && c.client ? ((t.forms.client.results as Record<string, Record<string, string>>)[c.client.kind]?.[d.client.result] ?? d.client.result) : '';
  return (
    <div id="pax-print" className="hidden print:block" dir={lang === 'fa' ? 'rtl' : 'ltr'}>
      <style>{'@media print { @page { size: A4 portrait; margin: 12mm; } body * { visibility: hidden !important; } #pax-print, #pax-print * { visibility: visible !important; } #pax-print { position: absolute; inset: 0; color: #000; background: #fff; } #pax-print tr, #pax-print .sig { break-inside: avoid; } }'}</style>
      <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-2">
        <div className="flex items-center gap-3"><CompanyLogo className="max-h-14 max-w-32 object-contain" /><div><div className="text-[15px] font-bold">{ready.company.name}</div><div className="text-[11px]">{project}</div></div></div>
        <div className="text-center"><div className="text-[17px] font-bold">{loc(c.name, lang)}</div>{d.status === 'voided' && <div className="text-[12px] font-bold">{t.forms.statuses.voided}</div>}</div>
        <div className="text-[11px] leading-5">
          <div>{t.forms.number}: <b dir="ltr">{numberOf(d) ?? '—'}</b></div>
          <div>{t.forms.cols.date}: {fmt.date(d.submittedAt ?? d.createdAt)}</div>
          <div>{t.forms.cols.status}: {t.forms.statuses[d.status]}</div>
        </div>
      </div>
      <div className="py-3 text-[12px]"><FormValuesView def={d.schema} values={d.data} names={d.names} activities={activities} print files={Object.fromEntries((d.files ?? []).map((f) => [f.id, f]))} /></div>
      <div className="sig grid grid-cols-3 gap-2 pt-2">
        {box(loc(c.requester, lang), d.names[d.createdBy] ?? '', fmt.date(d.submittedAt ?? d.createdAt))}
        {steps.map((s) => <div key={s.key}>{box(s.label, s.last ? s.who : '', s.last ? fmt.date(s.last.at) : '')}</div>)}
        {c.extraSignatures.map((l, i) => <div key={i}>{box(loc(l, lang), '', '')}</div>)}
      </div>
      {c.client && (
        <div className="sig mt-3 border border-black p-2 text-[11px]">
          <div className="font-semibold">{t.forms.sheet.client}</div>
          {c.client.kind === 'codes' ? <div className="mt-1 flex flex-wrap gap-4">{['1', '2', '3', '4'].map((k) => <span key={k}>{d.client.result === k ? '☒' : '☐'} {(t.forms.client.results.codes as Record<string, string>)[k]}</span>)}</div>
            : <div className="mt-1">{resultText || ' '}</div>}
          {d.client.answer && <p className="mt-1 whitespace-pre-wrap">{d.client.answer}</p>}
          <div className="mt-6 flex justify-between"><span>{t.forms.sheet.name}:</span><span>{t.forms.sheet.date}: {d.client.answeredOn ? fmt.date(d.client.answeredOn) : ''}</span><span>{t.forms.sheet.sign}:</span></div>
        </div>
      )}
      <div className="mt-4 text-center text-[9px] text-neutral-600">{fill(t.forms.sheet.footer, { d: fmt.dateTime(new Date().toISOString()), n: numberOf(d) ?? '' })}</div>
    </div>
  );
}

/* the signed copy and the archive number (legacy fmArcSec): print, sign, scan, file */
function ArchiveDialog({ d, meta, onClose, onDone }: { d: SubmissionDetail; meta: Record<string, FileMeta>; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const [no, setNo] = useState(d.archive?.no ?? '');
  const [date, setDate] = useState(d.archive?.date ?? today());
  const [files, setFiles] = useState<string[]>((d.signed ?? []).map((f) => f.id));
  const [m, setM] = useState(meta);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.files.archiveTitle} description={t.files.archiveHelp} submitLabel={t.common.save} wide
      onSubmit={async () => { await api('PUT', `/forms/submissions/${d.id}/archive`, { body: { no: no.trim() || null, date: date || null, files } }); onDone(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t.files.archiveNo} value={no} onChange={setNo} maxLength={60} optional placeholder={t.files.archiveNoPh} />
        <TextField label={t.files.archiveDate} type="date" value={date} onChange={setDate} optional />
      </div>
      <div className="flex flex-col gap-1"><span className="text-sm font-medium">{t.files.signedFiles}</span>
        <FilesInput value={files} onChange={setFiles} meta={m} onMeta={(x) => setM((y) => ({ ...y, [x.id]: x }))} max={20} />
      </div>
    </FormDialog>
  );
}
