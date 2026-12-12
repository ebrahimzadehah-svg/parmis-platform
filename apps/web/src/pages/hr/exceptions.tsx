import { useState } from 'react';
import { AlertTriangle, Gavel, MessageSquareText } from 'lucide-react';
import { Badge, Button, Panel, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { FormDialog, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type Scope = 'mine' | 'team' | 'all';
type Status = 'present' | 'absent' | 'sick' | 'leave' | 'mission' | 'off';
interface Item {
  ref: string; name: string; date: string; reasons: string[]; status: string; hours: number | null; resolved: boolean; stale: boolean;
  sources: { groupEntry: { kind: string; hours: number | null } | null; reports: { count: number; hours: number }; device: { hours: number | null; incomplete: boolean } | null; leave: boolean; mission: boolean };
  explanation: { text: string; by: string | null; at: string } | null;
  decision: { status: string; hours: number | null; reason: string; by: string; at: string } | null;
  canExplain: boolean; canDecide: boolean;
}

const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';

/* Attendance exceptions (ADR-061, H-2b part 2): the days with a conflict, every reason at once and what each source
   says; the person explains (no source changes); the line manager or HR decides with a reason, never for their own day.
   A decision whose sources changed afterwards no longer applies and the day comes back. */
export function ExceptionsPanel({ month, onMonth }: { month: string; onMonth: (m: string) => void }) {
  const { t } = useT();
  const E = t.attendance.exceptions;
  const { can } = useReady();
  const [scope, setScope] = useState<Scope>(can('hr.attendance.view') ? 'all' : 'mine');
  const [settled, setSettled] = useState(false);
  const r = useResource((signal) => api<{ month: string; locked: boolean; items: Item[] }>('GET', `/hr/exceptions?month=${month}&view=${scope}&settled=${settled ? 1 : 0}`, { signal }), [month, scope, settled], ['attendance']);
  const opts: { value: Scope; label: string }[] = [{ value: 'mine', label: t.attendance.mine }, { value: 'team', label: t.attendance.team }, ...(can('hr.attendance.view') ? [{ value: 'all' as Scope, label: t.attendance.all }] : [])];
  return (
    <Panel title={E.title} icon={<AlertTriangle className="size-4" />} actions={<span className="flex flex-wrap items-center gap-2">
      <Segmented ariaLabel={E.title} value={scope} onChange={setScope} options={opts} />
      <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={settled} onChange={(e) => setSettled(e.target.checked)} data-show-settled />{E.showSettled}</label>
      <input type="month" aria-label={t.attendance.month} value={month} onChange={(e) => e.target.value && onMonth(e.target.value)} className={field} dir="ltr" />
    </span>}>
      <p className="mb-3 text-xs text-fg-2">{E.hint}</p>
      <Loaded r={r}>{(d) => (
        <>
          {d.locked && <p className="mb-3 rounded-lg bg-info-soft px-3 py-2 text-xs text-info" data-exceptions-locked>{E.locked}</p>}
          {d.items.length === 0 ? <p className="text-sm text-fg-2" data-exceptions-empty>{E.none}</p> : (
            <ul className="space-y-3" data-exceptions>{d.items.map((x) => <Card key={`${x.ref}|${x.date}`} x={x} />)}</ul>
          )}
        </>
      )}</Loaded>
    </Panel>
  );
}

function Card({ x }: { x: Item }) {
  const { t, fmt } = useT();
  const A = t.attendance;
  const E = A.exceptions;
  const [explaining, setExplaining] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const kind = (k: string) => (A.statuses as Record<string, string>)[k] ?? k;
  const h = (v: number | null) => (v === null ? '—' : `${fmt.qty(v)} h`);
  const s = x.sources;
  return (
    <li className={cn('rounded-xl border p-3', x.resolved ? 'border-line' : 'border-danger/40')} data-exception={`${x.name}|${x.date}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <b className="text-sm">{x.name}</b><span className="num text-xs text-fg-2">{fmt.date(x.date)}</span>
        {x.reasons.map((c) => <span key={c} data-reason={c}><Badge tone="danger">{(A.conflictKinds as Record<string, string>)[c] ?? c}</Badge></span>)}
        {x.resolved && <span data-settled><Badge tone="success">{E.settled}</Badge></span>}
        <span className="ms-auto flex gap-1.5">
          {x.canExplain && <Button size="sm" variant="ghost" onClick={() => setExplaining(true)}><MessageSquareText className="size-3.5" />{x.explanation ? E.editExplanation : E.explain}</Button>}
          {x.canDecide && <Button size="sm" variant="secondary" onClick={() => setDeciding(true)}><Gavel className="size-3.5" />{x.decision ? E.decideAgain : E.decide}</Button>}
        </span>
      </div>
      <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-5" data-sources>
        <div><dt className="text-fg-3">{E.src.entry}</dt><dd>{s.groupEntry ? `${kind(s.groupEntry.kind)}${s.groupEntry.kind === 'present' ? `${fmt.sep}${h(s.groupEntry.hours)}` : ''}` : '—'}</dd></div>
        <div><dt className="text-fg-3">{E.src.reports}</dt><dd>{s.reports.count ? `${fmt.qty(s.reports.count)}${fmt.sep}${h(s.reports.hours)}` : '—'}</dd></div>
        <div><dt className="text-fg-3">{E.src.device}</dt><dd>{s.device ? (s.device.incomplete ? `${E.incomplete}${s.device.hours !== null ? `${fmt.sep}${h(s.device.hours)}` : ''}` : h(s.device.hours)) : '—'}</dd></div>
        <div><dt className="text-fg-3">{E.src.registers}</dt><dd>{[s.leave && A.statuses.leave, s.mission && A.statuses.mission].filter(Boolean).join(' · ') || '—'}</dd></div>
        <div><dt className="text-fg-3">{E.src.now}</dt><dd>{kind(x.status)}{x.status === 'present' ? `${fmt.sep}${h(x.hours)}` : ''}</dd></div>
      </dl>
      {x.explanation && <p className="mt-2 rounded-lg bg-surface-2 px-2 py-1.5 text-xs" data-explanation><b>{E.explanation}:</b> {x.explanation.text}</p>}
      {x.decision && <p className={cn('mt-2 rounded-lg px-2 py-1.5 text-xs', x.stale ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success')} data-decision>
        <b>{x.stale ? E.staleDecision : E.decision}:</b> {kind(x.decision.status)}{x.decision.status === 'present' ? `${fmt.sep}${h(x.decision.hours)}` : ''} — {x.decision.reason} <span className="text-fg-3">({fmt.dateTime(x.decision.at)})</span>
      </p>}
      {explaining && <ExplainDialog x={x} onClose={() => setExplaining(false)} />}
      {deciding && <DecideDialog x={x} onClose={() => setDeciding(false)} />}
    </li>
  );
}

function ExplainDialog({ x, onClose }: { x: Item; onClose: () => void }) {
  const { t, fmt } = useT();
  const E = t.attendance.exceptions;
  const toast = useToast();
  const [text, setText] = useState(x.explanation?.text ?? '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${E.explain}${fmt.sep}${x.name}${fmt.sep}${fmt.date(x.date)}`} description={E.explainHint} submitLabel={E.save} canSubmit={text.trim().length >= 3}
      onSubmit={async () => { await api('PUT', '/hr/exceptions/explanation', { body: { ref: x.ref, date: x.date, text: text.trim() } }); invalidate('attendance'); toast(t.common.saved); onClose(); }}>
      <TextField label={E.explanation} value={text} onChange={setText} />
    </FormDialog>
  );
}

function DecideDialog({ x, onClose }: { x: Item; onClose: () => void }) {
  const { t, fmt } = useT();
  const A = t.attendance;
  const E = A.exceptions;
  const toast = useToast();
  const suggested = (x.sources.groupEntry?.hours ?? x.sources.reports.hours) || x.sources.device?.hours || 8;
  const [status, setStatus] = useState<Status>((x.decision?.status as Status) ?? (x.status === 'present' || x.status === 'absent' || x.status === 'sick' ? x.status : 'present'));
  const [hours, setHours] = useState<string>(String(x.decision?.hours ?? suggested));
  const [reason, setReason] = useState('');
  const hoursOk = status !== 'present' || Number(hours) > 0;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${E.decide}${fmt.sep}${x.name}${fmt.sep}${fmt.date(x.date)}`} description={E.decideHint} submitLabel={E.decide} canSubmit={reason.trim().length >= 5 && hoursOk}
      onSubmit={async () => { await api('POST', '/hr/exceptions/decision', { body: { ref: x.ref, date: x.date, status, hours: status === 'present' ? Number(hours) : null, reason: reason.trim() } }); invalidate('attendance'); toast(t.common.saved); onClose(); }}>
      <label className="grid gap-1 text-sm">{A.status}
        <select className={field} value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label={A.status}>
          {(['present', 'absent', 'sick', 'leave', 'mission', 'off'] as Status[]).map((k) => <option key={k} value={k}>{A.statuses[k]}</option>)}
        </select></label>
      {status === 'present' && <label className="grid gap-1 text-sm">{A.hours}
        <input type="number" min={0.5} max={24} step={0.25} className={cn(field, 'num w-28')} value={hours} onChange={(e) => setHours(e.target.value)} aria-label={A.hours} dir="ltr" /></label>}
      <TextField label={E.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}
