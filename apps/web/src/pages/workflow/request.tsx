import { useState } from 'react';
import { ApprovalTimeline, Badge, Button, Panel, type TimelineStep } from '@pax/ui';
import { api, ApiError, newIdempotencyKey } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { RequestDetail } from '@/lib/types';
import { Alert, ConfirmDialog, Field, errorText, useToast } from '@/lib/ui';
import { useCounts } from '@/shell/counts';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, StatusBadge, usePeople, useWorkflowNames } from '../common';
import { FormValuesView, useActivities } from '../forms/fields';
import type { SubmissionDetail } from '../forms/model';

type Action = 'approve' | 'review' | 'return' | 'reject' | 'comment';

/* A workflow request: route with the people of each step, history (append-only, hash-chained) and, for a participant
   of the current step, the decision. The round and step are sent with the decision so a request that moved on in the
   meantime is refused (stale-round) instead of deciding the wrong step. */
export function RequestPage({ id }: { id: string }) {
  const { t } = useT();
  const r = useResource((signal) => api<RequestDetail>('GET', `/workflow/requests/${id}`, { signal }), [id], ['inbox']);
  return (
    <Shell crumbs={[{ label: t.nav.inbox, path: '/inbox' }, { label: r.data?.title ?? t.request.title }]}>
      <Loaded r={r}>{(d) => <RequestView d={d} reload={r.reload} />}</Loaded>
    </Shell>
  );
}

function RequestView({ d, reload }: { d: RequestDetail; reload: () => void }) {
  const { t, fmt, lang } = useT();
  const { ready } = useReady();
  const name = usePeople();
  const names = useWorkflowNames();
  const counts = useCounts();
  const toast = useToast();
  const me = ready.user.id;
  const person = (u: string) => (u === me ? `${name(u) ?? ''} (${t.common.you})` : name(u) ?? t.common.unknownPerson);
  const actionLabel = (a: string) => (t.request.actions as Record<string, string>)[a] ?? a;
  const current = d.route.find((s) => s.key === d.currentStage);
  const decidedHere = d.history.some((h) => h.round === d.round && h.stage === d.currentStage && h.actor === me && h.action !== 'comment');
  const canAct = d.status === 'in_progress' && current !== undefined && current.groups.some((g) => g.members.includes(me)) && !decidedHere;
  const isRequester = d.requester === me;

  const steps: TimelineStep[] = (() => {
    const idx = d.route.findIndex((s) => s.key === d.currentStage);
    return d.route.map((s, i) => {
      const acts = d.history.filter((h) => h.round === d.round && h.stage === s.key && h.action !== 'comment');
      const state: TimelineStep['state'] = s.skipped ? 'done' : d.status !== 'in_progress' ? (acts.length ? 'done' : 'upcoming') : i < idx ? 'done' : i === idx ? 'current' : 'upcoming';
      return {
        title: names.stage(d.requestType, s.key, s.name), state,
        actor: s.groups.map((g) => `${names.group(d.requestType, g.label, g.fallback)}: ${g.members.map(person).join(lang === 'fa' ? '، ' : ', ') || '—'}${g.fallback ? ` (${t.request.fallback})` : ''}`).join(' · '),
        when: s.skipped ? t.request.skipped : acts.length ? fmt.dateTime(acts[acts.length - 1]!.at) : state === 'current' ? `${t.request.current}${d.due ? ` · ${fmt.date(d.due)}` : ''}` : t.request.waiting,
        badges: acts.length ? <>{acts.map((a) => <Badge key={a.seq} tone={a.action === 'approve' || a.action === 'review' ? 'success' : a.action === 'reject' ? 'danger' : 'warning'}>{actionLabel(a.action)}</Badge>)}</> : undefined,
      };
    });
  })();

  return (
    <>
      <PageHeader title={d.title} sub={<span className="inline-flex items-center gap-2">{names.type(d.requestType)} · {t.request.requester}: {person(d.requester)} · {fmt.date(d.submittedAt)}{d.round > 1 && <span>· {fill(t.inbox.round, { n: fmt.num(d.round) })}</span>}</span>}>
        <StatusBadge status={d.status} />
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          {d.description && <Panel title={t.request.description}><p className="whitespace-pre-wrap text-sm">{d.description}</p></Panel>}
          {d.subject?.module === 'forms' && <FormSubject id={d.subject.id} />}
          <Panel title={t.request.route}><ApprovalTimeline steps={steps} /></Panel>
          <Panel title={t.request.history} flush>
            <ol className="divide-y divide-line">
              {d.history.map((h) => (
                <li key={h.seq} className="px-3 py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-medium">{person(h.actor)}</span>
                    {h.onBehalfOf && <span className="text-xs text-fg-2">{fill(t.inbox.onBehalfOf, { name: person(h.onBehalfOf) })}</span>}
                    <Badge variant="outline">{actionLabel(h.action)}</Badge>
                    <span className="ms-auto text-xs text-fg-2">{fmt.dateTime(h.at)}</span>
                  </div>
                  {(h.comment || h.reason) && <p className="mt-1 whitespace-pre-wrap text-fg-2">{h.reason ?? h.comment}</p>}
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <div className="flex flex-col gap-4">
          {canAct && current && <DecisionPanel d={d} stage={current} onDone={() => { invalidate('inbox'); counts.refresh(); toast(t.request.decided); reload(); }} onStale={() => { toast(t.request.stale, 'danger'); reload(); }} />}
          {isRequester && d.status === 'in_progress' && <WithdrawPanel id={d.id} onDone={() => { invalidate('inbox'); reload(); }} />}
        </div>
      </div>
    </>
  );
}

function DecisionPanel({ d, stage, onDone, onStale }: { d: RequestDetail; stage: RequestDetail['route'][number]; onDone: () => void; onStale: () => void }) {
  const { t } = useT();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const actions: Action[] = stage.kind === 'review' ? ['review', 'return'] : ['approve', 'return', 'reject'];
  const needsReason = (a: Action) => a === 'return' || a === 'reject';
  const act = async (action: Action) => {
    if (needsReason(action) && comment.trim().length < 3) { setError(t.request.reasonRequired); return; }
    setBusy(action); setError(null);
    try {
      await api('POST', `/workflow/requests/${d.id}/actions`, { idempotencyKey: newIdempotencyKey(), body: {
        action: action === 'approve' ? 'comment' : action /* MUTATION PROBE */, stage: stage.key, expectedRound: d.round, ...(needsReason(action) ? { reason: comment.trim() } : comment.trim() ? { comment: comment.trim() } : {}),
      } });
      onDone();
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'stale-round' || e.code === 'stale-stage')) onStale();
      else setError(errorText(t, e));
    } finally { setBusy(null); }
  };
  return (
    <Panel title={t.request.act}>
      <div className="flex flex-col gap-3">
        <Field label={t.request.comment} optional>{(id) => (
          <textarea id={id} value={comment} onChange={(e) => setComment(e.target.value)} rows={4} maxLength={2000}
            className="w-full rounded-lg border border-line-input bg-surface px-2.5 py-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus" />
        )}</Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Button key={a} variant={a === 'approve' || a === 'review' ? 'primary' : a === 'reject' ? 'danger' : 'secondary'} disabled={busy !== null} onClick={() => void act(a)}>
              {busy === a ? t.common.saving : (t.request.actions as Record<string, string>)[a]}
            </Button>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function WithdrawPanel({ id, onDone }: { id: string; onDone: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <Panel>
      <Button variant="secondary" onClick={() => setOpen(true)}>{t.request.withdraw}</Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title={t.request.withdrawConfirm} confirmLabel={t.request.withdraw} danger
        onConfirm={async () => { await api('POST', `/workflow/requests/${id}/withdraw`, { body: {} }); onDone(); navigate('/inbox'); }} />
    </Panel>
  );
}

/* the form an approver decides on (6.2): its content, read from the forms module (approvers may read it) */
function FormSubject({ id }: { id: string }) {
  const { t } = useT();
  const f = useResource((signal) => api<SubmissionDetail>('GET', `/forms/submissions/${id}`, { signal, quiet: true }), [id], ['forms']);
  const acts = useActivities(f.data?.projectId ?? null, !!f.data?.schema.fields.some((x) => x.type === 'activity'));
  if (!f.data) return null;
  return (
    <Panel title={t.forms.sheet.page} actions={<Button size="sm" variant="link" onClick={() => navigate(`/forms/${id}`)}>{t.forms.open}</Button>}>
      <FormValuesView def={f.data.schema} values={f.data.data} names={f.data.names} activities={acts.data ?? []} />
    </Panel>
  );
}
