/* F-020 (legacy drnat.js, dr.js): the parts of a daily report that follow the nature of the unit. Typed here: piecework
   (who took a job by the piece today, counted a full day), the procurement and permit stages completed today (steps of
   the schedule's staged activities) and a subcontractor's work against a line of its signed subcontract. Read from the
   modules that own them, never typed twice: the day's inspections and nonconformities, letters in and out, purchase
   orders approved or due and goods received. The server's GET /site/reports/:id/day gives the read parts. */
import type { ReactNode } from 'react';
import { ClipboardCheck, Mail, PackageCheck } from 'lucide-react';
import { Badge, cn } from '@pax/ui';
import type { DailyReportContent, WorkLine } from '@pax/domain';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';

const INPUT = 'h-11 sm:h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm text-fg outline-none focus:border-accent';
export interface DayItem { kind: string; ref: string | null; title: string; state: string | null; link: string | null }
export interface DayFeed {
  date: string; phase: string; quality: DayItem[];
  letters: { id: string; direction: string; number: string | null; subject: string; party: string | null; replyDue: string | null }[];
  procurement: { orders: { ref: string | null; title: string; state: string; event: 'approved' | 'delivery-due' }[]; receipts: { ref: string | null; title: string }[] };
  staged: { id: string; code: string; name: string; phase: string | null; steps: { name: string; weight: number; done: boolean }[] }[];
  subcontracts: { id: string; code: string; title: string; party: string; items: { code: string; description: string; unit: string; quantity: string; doneBefore: string }[] }[];
}
const rid = () => Math.random().toString(36).slice(2, 10);

export function useDayFeed(reportId: string) {
  return useResource((signal) => api<DayFeed>('GET', `/site/reports/${reportId}/day`, { signal, quiet: true }).catch(() => null), [reportId], ['site']);
}

/* a subcontractor's work line: the subcontract and its line instead of a name typed by hand (legacy scwSec) */
export function SubcontractFields({ w, set, edit, feed }: { w: WorkLine; set: (w: WorkLine) => void; edit: boolean; feed: DayFeed | null }) {
  const { t, fmt } = useT();
  const N = t.site.nature;
  const subs = feed?.subcontracts ?? [];
  const c = subs.find((x) => x.id === w.contractId);
  const line = c?.items.find((i) => i.code === w.contractItem);
  if (!edit) return <span className="text-sm text-fg" data-sub-line={w.contractItem ?? ''}>{c ? `${c.code} · ${c.party}` : w.subcontractor ?? '—'}{line ? ` — ${line.code} ${line.description}` : ''}</span>;
  if (!subs.length) return null;
  return (
    <div className="flex flex-col gap-1 sm:col-span-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-fg-2">{N.subcontract}
          <select className={INPUT} value={w.contractId ?? ''} data-sub-contract onChange={(e) => { const k = subs.find((x) => x.id === e.target.value); set({ ...w, contractId: k?.id ?? null, contractItem: null, subcontractor: k ? k.party : w.subcontractor ?? null }); }}>
            <option value="">{N.noSubcontract}</option>{subs.map((x) => <option key={x.id} value={x.id}>{x.code} — {x.party}</option>)}
          </select></label>
        <label className="flex flex-col gap-1 text-xs text-fg-2">{N.line}
          <select className={INPUT} value={w.contractItem ?? ''} disabled={!c} data-sub-item onChange={(e) => set({ ...w, contractItem: e.target.value || null })}>
            <option value="">—</option>{(c?.items ?? []).map((i) => <option key={i.code} value={i.code}>{i.code} — {i.description} ({i.unit})</option>)}
          </select></label>
      </div>
      {line && <span className="text-2xs text-fg-2" data-sub-done>{fill(N.doneBefore, { d: fmt.dec(line.doneBefore), q: fmt.dec(line.quantity), u: line.unit })}</span>}
    </div>
  );
}

/* piecework (legacy ktr): the person, the job and its quantity; counted a full day in the report's people */
export function PieceworkSection({ c, setC, edit, person }: { c: DailyReportContent; setC: (c: DailyReportContent) => void; edit: boolean; person: (v: string, set: (v: string) => void) => ReactNode }) {
  const { t } = useT();
  const N = t.site.nature;
  const rows = c.piecework ?? [];
  const set = (i: number, p: Partial<(typeof rows)[number]>) => setC({ ...c, piecework: rows.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  if (!edit && !rows.length) return <p className="text-sm text-fg-3">—</p>;
  return (
    <div className="flex flex-col gap-2" data-piecework>
      {rows.map((r, i) => (
        <div key={r.id} className="grid gap-2 rounded-lg border border-line p-2 sm:grid-cols-[1.2fr_2fr_0.7fr_0.6fr_auto]" data-piece={i}>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{N.person}{person(r.person, (v) => set(i, { person: v }))}</label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{N.job}{edit ? <input className={INPUT} value={r.work} maxLength={300} placeholder={N.jobHint} onChange={(e) => set(i, { work: e.target.value })} data-piece-work={i} /> : <span className="text-sm text-fg">{r.work}</span>}</label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{N.quantity}{edit ? <input className={cn(INPUT, 'num')} inputMode="decimal" value={r.quantity ?? ''} onChange={(e) => set(i, { quantity: e.target.value === '' ? null : Number(e.target.value.replace(/[^\d.]/g, '')) })} data-piece-qty={i} /> : <span className="num text-sm text-fg">{r.quantity ?? '—'}</span>}</label>
          <label className="flex flex-col gap-1 text-xs text-fg-2">{N.unit}{edit ? <input className={INPUT} value={r.unit ?? ''} maxLength={20} onChange={(e) => set(i, { unit: e.target.value || null })} data-piece-unit={i} /> : <span className="text-sm text-fg">{r.unit ?? ''}</span>}</label>
          {edit && <button type="button" className="self-end rounded p-2 text-fg-3 hover:bg-surface-2" aria-label={t.site.removeRow} onClick={() => setC({ ...c, piecework: rows.filter((_, j) => j !== i) })}>×</button>}
        </div>
      ))}
      {edit && <button type="button" className="self-start text-sm text-accent hover:underline" onClick={() => setC({ ...c, piecework: [...rows, { id: rid(), person: '', work: '' }] })} data-add-piece>+ {N.addPiece}</button>}
      <p className="text-2xs text-fg-2">{N.pieceHelp}</p>
    </div>
  );
}

/* procurement and permit stages completed today: a step of a staged activity of the schedule (legacy r.pk) */
export function StagesSection({ c, setC, edit, feed }: { c: DailyReportContent; setC: (c: DailyReportContent) => void; edit: boolean; feed: DayFeed | null }) {
  const { t } = useT();
  const N = t.site.nature;
  const rows = c.stages ?? [];
  const acts = feed?.staged ?? [];
  const set = (i: number, p: Partial<(typeof rows)[number]>) => setC({ ...c, stages: rows.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  if (!edit && !rows.length) return <p className="text-sm text-fg-3">—</p>;
  if (edit && !acts.length && !rows.length) return <p className="text-sm text-fg-3" data-no-staged>{N.noStaged}</p>;
  return (
    <div className="flex flex-col gap-2" data-stages>
      {rows.map((r, i) => {
        const a = acts.find((x) => x.id === r.activityId);
        return (
          <div key={r.id} className="grid gap-2 rounded-lg border border-line p-2 sm:grid-cols-[2fr_1.5fr_2fr_auto]" data-stage={i}>
            <label className="flex flex-col gap-1 text-xs text-fg-2">{N.item}{edit ? <select className={INPUT} value={r.activityId} onChange={(e) => set(i, { activityId: e.target.value, step: '' })} data-stage-act={i}><option value="">—</option>{acts.map((x) => <option key={x.id} value={x.id}>{x.code} — {x.name}</option>)}</select> : <span className="text-sm text-fg">{a ? `${a.code} — ${a.name}` : r.activityId.slice(0, 8)}</span>}</label>
            <label className="flex flex-col gap-1 text-xs text-fg-2">{N.step}{edit ? <select className={INPUT} value={r.step} disabled={!a} onChange={(e) => set(i, { step: e.target.value })} data-stage-step={i}><option value="">—</option>{(a?.steps ?? []).map((s) => <option key={s.name} value={s.name} disabled={s.done}>{s.name}{s.done ? ` (${N.stepDone})` : ''}</option>)}</select> : <span className="text-sm text-fg">{r.step}</span>}</label>
            <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.note}{edit ? <input className={INPUT} value={r.note ?? ''} maxLength={1000} onChange={(e) => set(i, { note: e.target.value || null })} /> : <span className="text-sm text-fg">{r.note ?? ''}</span>}</label>
            {edit && <button type="button" className="self-end rounded p-2 text-fg-3 hover:bg-surface-2" aria-label={t.site.removeRow} onClick={() => setC({ ...c, stages: rows.filter((_, j) => j !== i) })}>×</button>}
          </div>
        );
      })}
      {edit && acts.length > 0 && <button type="button" className="self-start text-sm text-accent hover:underline" onClick={() => setC({ ...c, stages: [...rows, { id: rid(), activityId: '', step: '' }] })} data-add-stage>+ {N.addStage}</button>}
      <p className="text-2xs text-fg-2">{N.stagesHelp}</p>
    </div>
  );
}

/* the read parts: what the owning modules recorded on the day */
export function FeedList({ kind, feed }: { kind: 'quality' | 'letters' | 'procurement'; feed: DayFeed | null }) {
  const { t, fmt } = useT();
  const N = t.site.nature;
  const rows: { key: string; icon: ReactNode; label: string; ref: string | null; title: string; tail: string | null; link: string | null }[] =
    kind === 'quality' ? (feed?.quality ?? []).map((x, i) => ({ key: `q${i}`, icon: <ClipboardCheck className="size-3.5" />, label: N.kinds[x.kind as keyof typeof N.kinds] ?? x.kind, ref: x.ref, title: x.title, tail: x.state ? (N.states[x.state as keyof typeof N.states] ?? x.state) : null, link: x.link }))
      : kind === 'letters' ? (feed?.letters ?? []).map((x) => ({ key: x.id, icon: <Mail className="size-3.5" />, label: x.direction === 'out' ? N.out : N.in, ref: x.number, title: `${x.subject}${x.party ? ` — ${x.party}` : ''}`, tail: x.replyDue ? fill(N.replyBy, { d: fmt.date(x.replyDue) }) : null, link: `/correspondence/${x.id}` }))
        : [...(feed?.procurement.orders ?? []).map((x, i) => ({ key: `o${i}`, icon: <PackageCheck className="size-3.5" />, label: x.event === 'approved' ? N.orderApproved : N.deliveryDue, ref: x.ref, title: x.title, tail: null, link: null })),
          ...(feed?.procurement.receipts ?? []).map((x, i) => ({ key: `r${i}`, icon: <PackageCheck className="size-3.5" />, label: N.received, ref: x.ref, title: x.title, tail: null, link: null }))];
  if (!rows.length) return <p className="text-sm text-fg-3" data-feed-empty={kind}>{N.nothing}</p>;
  return (
    <ul className="divide-y divide-line text-sm" data-feed={kind}>
      {rows.map((r) => (
        <li key={r.key} className="flex flex-wrap items-center gap-2 py-1.5" data-feed-row={r.ref ?? r.key}>
          <span className="text-fg-2">{r.icon}</span><Badge tone="neutral">{r.label}</Badge>
          {r.ref && (r.link ? <a href={`#${r.link}`} className="num text-xs text-accent hover:underline" dir="ltr">{r.ref}</a> : <bdi dir="ltr" className="num text-xs text-fg-2">{r.ref}</bdi>)}
          <span className="min-w-0 flex-1 truncate" dir="auto">{r.title}</span>{r.tail && <span className="text-xs text-fg-2">{r.tail}</span>}
        </li>
      ))}
      <li className="pt-1.5 text-2xs text-fg-2">{N.readOnly}</li>
    </ul>
  );
}
