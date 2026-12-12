/* Reporting obligations of an incident (ADR-047 phase 5; docs/architecture/REGULATORY_OBLIGATION_MATRIX.md): the rules
   PAX suggests from the country and the outcomes, each with its legal reference, the official page read and the date,
   and whether a specialist has reviewed it; a safety officer decides; the notification is made outside PAX and recorded
   here, which meets its statutory deadline. Nothing is ever sent to an authority by the software. */
import { useState } from 'react';
import { ExternalLink, Scale } from 'lucide-react';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { errorText, FormDialog, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type Text = { fa: string; en: string; fr: string };
interface Decision { ruleId: string; applies: boolean; reason: string | null; decidedBy: string; decidedAt: string; triggerAt: string | null; due: string | null; deadlineId: string | null; submittedAt: string | null; submittedBy: string | null; reference: string | null }
interface Item { companyReview?: { status: 'not-reviewed' | 'validated' | 'validated-with-remarks' | 'rejected' | 'out-of-date'; reviewer: string | null; on: string | null } | null; id: string; jurisdiction: string; authority: Text; title: Text; reference: string; url: string; readOn: string; review: 'official-source-read' | 'specialist-reviewed'; amount: number; unit: string; how: Text; note: Text; suggestion: 'yes' | 'possible' | 'no'; decision: Decision | null }

export function Obligations({ incidentId }: { incidentId: string }) {
  const { t, lang, fmt } = useT();
  const o = t.hse.oblig;
  const r = useResource((signal) => api<{ country: string | null; items: Item[]; can: { manage: boolean }; names: Record<string, string | null> }>('GET', `/hse/incidents/${incidentId}/obligations`, { signal }), [incidentId], ['hse']);
  const [dlg, setDlg] = useState<null | { decide: Item; applies: boolean } | { submit: Item }>(null);
  return (
    <Panel title={o.title} icon={<Scale className="size-4" />}>
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-fg-2">{fill(o.intro, { c: d.country ?? '—' })}</p>
          {d.items.length === 0 ? <p className="text-sm text-fg-2">{o.none}</p> : d.items.map((x) => (
            <div key={x.id} className="rounded-lg border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{x.jurisdiction}</Badge><span className="font-medium">{x.authority[lang]}: {x.title[lang]}</span>
                <Badge tone={x.suggestion === 'yes' ? 'warning' : 'neutral'}>{o.suggest[x.suggestion]}</Badge>
                {x.companyReview && x.companyReview.status !== 'not-reviewed'
                  ? <Badge tone={x.companyReview.status === 'validated' ? 'success' : x.companyReview.status === 'rejected' ? 'danger' : 'warning'}>{t.hse.validation.status[x.companyReview.status]}{x.companyReview.reviewer && ` · ${x.companyReview.reviewer}`}</Badge>
                  : <Badge tone={x.review === 'specialist-reviewed' ? 'success' : 'warning'}>{o.review[x.review]}</Badge>}
              </div>
              <p className="mt-1 text-xs text-fg-2">{x.note[lang]} · {x.how[lang]}</p>
              <p className="mt-0.5 text-2xs text-fg-3"><a className="inline-flex items-center gap-1 text-accent hover:underline" href={x.url} target="_blank" rel="noreferrer noopener">{x.reference}<ExternalLink className="size-3" /></a>{fmt.sep}{fill(o.readOn, { d: fmt.date(x.readOn) })}</p>
              {x.decision ? (
                <div className="mt-2 rounded-md bg-surface-2 px-2 py-1.5 text-xs">
                  {x.decision.applies ? <>
                    <b>{o.applies}</b>{fmt.sep}{o.due}: <span className="num">{fmt.dateTime(x.decision.due)}</span>
                    {x.decision.submittedAt ? <>{fmt.sep}<Badge tone="success">{fill(o.submittedOn, { d: fmt.dateTime(x.decision.submittedAt) })}</Badge>{x.decision.reference && `${fmt.sep}${x.decision.reference}`}</> : d.can.manage && <Button size="sm" variant="secondary" className="ms-2" onClick={() => setDlg({ submit: x })}>{o.recordSubmission}</Button>}
                  </> : <><b>{o.notApplicable}</b>: {x.decision.reason}</>}
                  <span className="ms-2 text-2xs text-fg-2">{d.names[x.decision.decidedBy] ?? '—'}{fmt.sep}{fmt.dateTime(x.decision.decidedAt)}</span>
                </div>
              ) : d.can.manage && <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => setDlg({ decide: x, applies: true })}>{o.itApplies}</Button>
                <Button size="sm" variant="ghost" onClick={() => setDlg({ decide: x, applies: false })}>{o.notApplicable}</Button>
              </div>}
            </div>))}
          <p className="text-2xs text-fg-2">{o.never}</p>
        </div>)}</Loaded>
      {dlg && 'decide' in dlg && <DecideDialog incidentId={incidentId} item={dlg.decide} applies={dlg.applies} onClose={() => setDlg(null)} />}
      {dlg && 'submit' in dlg && <SubmitDialog incidentId={incidentId} item={dlg.submit} onClose={() => setDlg(null)} />}
    </Panel>
  );
}

function DecideDialog({ incidentId, item, applies, onClose }: { incidentId: string; item: Item; applies: boolean; onClose: () => void }) {
  const { t, lang } = useT();
  const o = t.hse.oblig;
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [trigger, setTrigger] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={`${applies ? o.itApplies : o.notApplicable}: ${item.title[lang]}`} description={applies ? o.triggerHelp : o.reasonHelp} submitLabel={applies ? o.itApplies : o.notApplicable} canSubmit={applies || reason.trim().length >= 3}
      onSubmit={async () => { try { await api('POST', `/hse/incidents/${incidentId}/obligations`, { body: { ruleId: item.id, applies, triggerAt: trigger ? new Date(trigger).toISOString() : null, reason: reason.trim() || null } }); invalidate('hse'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); throw e; } }}>
      {applies ? <TextField label={o.trigger} type="datetime-local" dir="ltr" value={trigger} onChange={setTrigger} optional hint={o.triggerDefault} />
        : <TextField label={o.reason} value={reason} onChange={setReason} maxLength={500} autoFocus />}
    </FormDialog>
  );
}

function SubmitDialog({ incidentId, item, onClose }: { incidentId: string; item: Item; onClose: () => void }) {
  const { t, lang } = useT();
  const o = t.hse.oblig;
  const toast = useToast();
  const [at, setAt] = useState('');
  const [reference, setReference] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={`${o.recordSubmission}: ${item.title[lang]}`} description={o.never} submitLabel={o.recordSubmission} canSubmit={!!at}
      onSubmit={async () => { try { await api('POST', `/hse/incidents/${incidentId}/obligations/${item.id}/submitted`, { body: { at: new Date(at).toISOString(), reference: reference.trim() || null } }); invalidate('hse'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); throw e; } }}>
      <TextField label={o.submittedAt} type="datetime-local" dir="ltr" value={at} onChange={setAt} />
      <TextField label={o.reference} value={reference} onChange={setReference} maxLength={200} optional />
    </FormDialog>
  );
}
