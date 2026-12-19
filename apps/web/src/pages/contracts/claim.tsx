/* Delay and loss claim of a client contract (F-015, F-052; legacy claim.js and dl2.js). Four tabs: the delay events
   (with the sources not yet used: confirmed stoppages, discrepancies sent to claim, late answers of the client, late
   activities), the late activities and milestones of the schedule, the money (cost heads, deductions, finance cost of
   late payment) and the claim's text with its print. Every number is the server's (@pax/domain delay-claim.ts): the
   page only shows it and sends what the contract manager types. */
import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Diamond, FilePlus2, Pencil, Plus, Printer, Save, Scale, Send, Trash2 } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import type { FileMeta } from '@/lib/files';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { FilesInput } from '../forms/files';

type Cause = 'client' | 'consultant' | 'supplier' | 'permits' | 'force-majeure' | 'contractor' | 'other';
type Ent = 'time-cost' | 'time' | 'none';
type Crit = 'critical' | 'float' | 'unknown';
type St = 'draft' | 'notified' | 'submitted' | 'accepted' | 'partial' | 'rejected';
type HeadKind = 'site' | 'finance' | 'costs' | 'productivity' | 'head-office' | 'profit' | 'idle' | 'escalation' | 'acceleration' | 'other';
const CAUSES: Cause[] = ['client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other'];
interface Ev {
  id: string; code: string; title: string; description: string | null; source: string; sourceRef: string | null; from: string; to: string | null; days: number; eotRequested: number | null; concurrentDays: number; eotApproved: number | null;
  cause: Cause; entitlement: Ent; critical: Crit; criticalManual: Crit | null; notifiedOn: string | null; noticeRef: string | null; evidenceCount: number; archiveRef: string | null; inClaim: boolean; state: St; version: number;
  net: number; noticeDue: string; noticeLate: number; decidedOn: string | null; decisionRef: string | null; activityIds: string[];
  evidence: FileMeta[]; activities: { id: string; code: string; name: string; critical: boolean }[];
}
interface Late { id: string; code: string; name: string; milestone: boolean; done: boolean; reference: string; finish: string | null; days: number; critical: boolean; events: string[]; missing: string[] }
interface Head { kind: HeadKind; on: boolean; mode: 'auto' | 'manual'; amount: string; missing: string | null; formula: Record<string, string | number> }
interface Settings { noticeDays: number; payDays: number; financeRatePct: string; headOfficePct: string; profitPct: string; productivityPct: string; siteOverheadMonthly: string | null; labourCost: string | null }
interface Claim {
  contract: { id: string; code: string; title: string; partyName: string; currency: string; ceiling: string; startsOn: string | null; endsOn: string | null; durationDays: number | null; decimals: number; projectId: string | null };
  asOf: string; settings: Settings; version: number;
  text: { number: string | null; date: string | null; intro: string | null; conclusion: string | null; submittedOn: string | null; submittedRef: string | null };
  events: Ev[];
  summary: { events: number; recordedDays: number; claimableEvents: number; requested: number; concurrent: number; netCritical: number; netAll: number; approved: number; extension: number; compensableDays: number; nonExcusableDays: number; noEvidence: string[]; noNotice: string[]; lateNotice: string[]; dueSoon: string[]; unknownCritical: string[] };
  heads: Head[]; totals: { gross: string; deductions: string; net: string }; deductions: { title: string; amount: string }[];
  finance: { ref: string; net: string; due: string; received: string; open: string; lateDays: number; cost: string }[];
  late: { finished: Late[]; open: Late[]; milestones: Late[] };
  schedule: { dataDate: string | null; hasBaseline: boolean; activities: { id: string; code: string; name: string }[]; costsShown: boolean; costCurrencyOk: boolean } | null;
  candidates: {
    stoppages: { key: string; ref: string; title: string; cause: string; from: string; to: string | null; days: number }[];
    discrepancies: { key: string; ref: string | null; title: string; date: string }[];
    letters: { key: string; ref: string | null; title: string; dueOn: string; answeredOn: string | null; days: number }[];
    activities: { key: string; ref: string; title: string; days: number; milestone: boolean }[];
  };
  can: { manage: boolean };
}
const STATE_TONE: Record<St, Tone> = { draft: 'neutral', notified: 'info', submitted: 'warning', accepted: 'success', partial: 'warning', rejected: 'danger' };
const CRIT_TONE: Record<Crit, Tone> = { critical: 'danger', float: 'neutral', unknown: 'warning' };
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.');
const decRe = /^\d{1,20}(\.\d{1,4})?$/;
const intOrNull = (v: string) => (v.trim() === '' ? null : Number(clean(v)));

export function ClaimPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const L = t.claim;
  const r = useResource((signal) => api<Claim>('GET', `/contracts/${id}/claim`, { signal }), [id], ['contracts', 'claim']);
  const [tab, setTab] = useState<'events' | 'late' | 'money' | 'brief'>('events');
  return (
    <Shell crumbs={[{ label: t.con.title, path: '/contracts' }, { label: r.data?.contract.code ?? '…', path: `/contracts/${id}` }, { label: L.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10 pt-5">
        <Loaded r={r}>{(d) => {
          const s = d.summary;
          return (<>
            <CaseHero reference={d.contract.code} title={L.title} kicker={`${d.contract.title} · ${d.contract.partyName}`} tone="accent"
              chips={<>{d.text.submittedOn ? <span data-claim-submitted><Badge tone="warning">{fill(L.submittedOn, { d: fmt.date(d.text.submittedOn), r: d.text.submittedRef ?? '' })}</Badge></span> : <Badge tone="neutral">{L.notSubmitted}</Badge>}
                <Badge tone="neutral">{fill(L.asOf, { d: fmt.date(d.asOf) })}</Badge></>}
              actions={<Button variant="ghost" onClick={() => navigate(`/contracts/${id}`)}><ArrowLeft className="size-4 rtl:rotate-180" />{L.back}</Button>}
              facts={<>
                <HeroFact label={L.recorded}><span className="num" data-recorded>{fmt.num(s.recordedDays)}</span> <span className="text-sm font-normal text-fg-2">{fill(L.inEvents, { n: fmt.num(s.events) })}</span></HeroFact>
                <HeroFact label={L.extension}><span className="num" data-extension>{fmt.num(s.extension)}</span> <span className="text-sm font-normal text-fg-2">{L.days}</span></HeroFact>
                <HeroFact label={L.compensable}><span className="num" data-compensable>{fmt.num(s.compensableDays)}</span> <span className="text-sm font-normal text-fg-2">{L.days}</span></HeroFact>
                <HeroFact label={L.approved}><span className="num" data-approved>{fmt.num(s.approved)}</span> <span className="text-sm font-normal text-fg-2">{L.days}</span></HeroFact>
                <HeroFact label={L.netClaim}><span className="num" data-net-claim>{fmt.dec(d.totals.net)}</span> <span className="text-sm font-normal text-fg-2">{d.contract.currency}</span></HeroFact>
              </>} />
            <div className="mb-3"><Segmented ariaLabel={L.title} value={tab} onChange={(v) => setTab(v as typeof tab)} options={[
              { value: 'events', label: fill(L.tabs.events, { n: fmt.num(d.events.length) }) },
              { value: 'late', label: fill(L.tabs.late, { n: fmt.num(d.late.finished.length + d.late.open.length + d.late.milestones.length) }) },
              { value: 'money', label: L.tabs.money }, { value: 'brief', label: L.tabs.brief }]} /></div>
            {tab === 'events' && <EventsTab d={d} />}
            {tab === 'late' && <LateTab d={d} />}
            {tab === 'money' && <MoneyTab d={d} />}
            {tab === 'brief' && <BriefTab d={d} />}
          </>);
        }}</Loaded>
      </section>
    </Shell>
  );
}

function useAct() {
  const { t } = useT();
  const toast = useToast();
  return async (f: () => Promise<unknown>, ok: string) => { try { await f(); invalidate('claim'); toast(ok); return true; } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); return false; } };
}

/* ---------------------------------------------------------------- events */
function EventsTab({ d }: { d: Claim }) {
  const { t, fmt } = useT();
  const L = t.claim;
  const act = useAct();
  const [edit, setEdit] = useState<Ev | 'new' | null>(null);
  const s = d.summary;
  const byId = new Map(d.events.map((e) => [e.id, e]));
  const names = (ids: string[]) => ids.map((x) => byId.get(x)?.code ?? '').join('، ');
  const c = d.candidates;
  const nCand = c.stoppages.length + c.discrepancies.length + c.letters.length + c.activities.length;
  const add = (source: string, key: string) => act(() => api('POST', `/contracts/${d.contract.id}/claim/events/from-source`, { body: { source, key } }), L.added);
  return (<>
    {s.lateNotice.length > 0 && <Warn tone="danger" data="late-notice">{fill(L.warn.lateNotice, { n: fmt.num(s.lateNotice.length), d: fmt.num(d.settings.noticeDays), e: names(s.lateNotice) })}</Warn>}
    {s.dueSoon.length > 0 && <Warn tone="warning" data="due-soon">{fill(L.warn.dueSoon, { n: fmt.num(s.dueSoon.length), e: names(s.dueSoon) })}</Warn>}
    {s.noEvidence.length > 0 && <Warn tone="warning" data="no-evidence">{fill(L.warn.noEvidence, { n: fmt.num(s.noEvidence.length), e: names(s.noEvidence) })}</Warn>}
    {s.unknownCritical.length > 0 && <Warn tone="warning" data="unknown-critical">{fill(L.warn.unknownCritical, { n: fmt.num(s.unknownCritical.length), e: names(s.unknownCritical) })}</Warn>}
    {d.can.manage && nCand > 0 && (
      <Panel title={fill(L.cand.title, { n: fmt.num(nCand) })} className="mb-4">
        <p className="mb-2 text-xs text-fg-2">{L.cand.help}</p>
        <ul className="divide-y divide-line text-sm" data-candidates>
          {c.stoppages.map((x) => <Cand key={x.key} kind={L.cand.stoppage} refText={x.ref} title={x.title} detail={`${fmt.date(x.from)} → ${x.to ? fmt.date(x.to) : L.ongoing} · ${fill(L.nDays, { n: fmt.num(x.days) })} · ${L.causes[x.cause as Cause] ?? x.cause}`} onAdd={() => add('stoppage', x.key)} data={`stoppage:${x.ref}`} />)}
          {c.discrepancies.map((x) => <Cand key={x.key} kind={L.cand.discrepancy} refText={x.ref ?? ''} title={x.title} detail={fmt.date(x.date)} onAdd={() => add('discrepancy', x.key)} data={`discrepancy:${x.key}`} />)}
          {c.letters.map((x) => <Cand key={x.key} kind={L.cand.letter} refText={x.ref ?? ''} title={x.title} detail={`${fill(L.cand.due, { d: fmt.date(x.dueOn) })} · ${x.answeredOn ? fill(L.cand.answered, { d: fmt.date(x.answeredOn) }) : L.cand.notAnswered} · ${fill(L.nDays, { n: fmt.num(x.days) })}`} onAdd={() => add('letter', x.key)} data={`letter:${x.ref}`} />)}
          {c.activities.map((x) => <Cand key={x.key} kind={x.milestone ? L.cand.milestone : L.cand.activity} refText={x.ref} title={x.title} detail={fill(L.lateBy, { n: fmt.num(x.days) })} onAdd={() => add('activity', x.key)} data={`activity:${x.ref}`} />)}
        </ul>
      </Panel>
    )}
    <Panel flush title={L.events} actions={d.can.manage && <Button size="sm" onClick={() => setEdit('new')} data-new-event><Plus className="size-4" />{L.newEvent}</Button>}>
      {d.events.length === 0 ? <EmptyState icon={<Scale className="size-5" />} title={L.noEvents} hint={L.noEventsHelp} /> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-events>
            <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
              <th>{L.code}</th><th>{L.eventTitle}</th><th>{L.period}</th><th>{L.cause}</th><th>{L.critical}</th><th className="!text-end">{L.requested}</th><th className="!text-end">{L.concurrent}</th><th className="!text-end">{L.net}</th><th className="!text-end">{L.clientDays}</th><th>{L.notice}</th><th>{L.state}</th><th>{L.evidence}</th><th /></tr></thead>
            <tbody>{d.events.map((e) => (
              <tr key={e.id} className={cn('border-t border-line align-top [&>td]:px-2 [&>td]:py-2', (!e.inClaim || e.entitlement === 'none') && 'text-fg-3')} data-event={e.code}>
                <td className="num font-medium">{e.code}</td>
                <td className="max-w-[16rem]"><div className="truncate font-medium" dir="auto">{e.title}</div>
                  <div className="text-2xs text-fg-2">{L.sources[e.source as keyof typeof L.sources] ?? e.source}{e.sourceRef ? <> · <bdi dir="ltr">{e.sourceRef}</bdi></> : null}{e.activities.length ? ` · ${e.activities.map((a) => a.code).join('، ')}` : ''}</div></td>
                <td className="num whitespace-nowrap text-xs">{fmt.date(e.from)} → {e.to ? fmt.date(e.to) : L.ongoing}<div className="text-2xs text-fg-2">{fill(L.nDays, { n: fmt.num(e.days) })}</div></td>
                <td className="text-xs">{L.causes[e.cause]}<div className="text-2xs text-fg-2">{L.ents[e.entitlement]}</div></td>
                <td><span data-crit={e.critical}><Badge tone={CRIT_TONE[e.critical]}>{L.crits[e.critical]}</Badge></span></td>
                <td className="num text-end">{fmt.num(e.eotRequested ?? e.days)}</td>
                <td className="num text-end">{e.concurrentDays ? fmt.num(e.concurrentDays) : '—'}</td>
                <td className="num text-end font-semibold" data-net={e.code}>{fmt.num(e.net)}</td>
                <td className="num text-end">{e.eotApproved === null ? '—' : fmt.num(e.eotApproved)}</td>
                <td className="text-xs">{e.notifiedOn || e.noticeRef ? <><span className="num">{e.notifiedOn ? fmt.date(e.notifiedOn) : ''}</span> <bdi dir="ltr" className="text-fg-2">{e.noticeRef ?? ''}</bdi></> : <span className={e.noticeLate > 0 ? 'text-danger' : 'text-fg-2'}>{fill(L.dueBy, { d: fmt.date(e.noticeDue) })}</span>}
                  {e.noticeLate > 0 && <div className="text-2xs text-danger" data-notice-late={e.code}>{fill(L.lateBy, { n: fmt.num(e.noticeLate) })}</div>}</td>
                <td><span data-state={e.code}><Badge tone={STATE_TONE[e.state]}>{L.states[e.state]}</Badge></span></td>
                <td className="num text-xs">{e.evidence.length || e.archiveRef ? fmt.num(e.evidence.length + (e.archiveRef ? 1 : 0)) : <span className="text-warning">{L.none}</span>}</td>
                <td>{d.can.manage && <Button size="sm" variant="ghost" onClick={() => setEdit(e)} aria-label={fill(L.editN, { c: e.code })} data-edit={e.code}><Pencil className="size-3.5" /></Button>}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr className="border-t-2 border-line font-semibold [&>td]:px-2 [&>td]:py-2"><td colSpan={5}>{L.totalClaimable}</td><td className="num text-end">{fmt.num(s.requested)}</td><td className="num text-end">{fmt.num(s.concurrent)}</td><td className="num text-end">{fmt.num(s.netAll)}</td><td className="num text-end">{fmt.num(s.approved)}</td><td colSpan={4} className="text-xs font-normal text-fg-2">{fill(L.criticalOnly, { n: fmt.num(s.netCritical) })}</td></tr></tfoot>
          </table>
        </div>
      )}
      <p className="px-4 py-3 text-xs text-fg-2">{L.netHelp}</p>
    </Panel>
    {edit && <EventDialog d={d} ev={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
  </>);
}

function Warn({ tone, data, children }: { tone: 'danger' | 'warning'; data: string; children: React.ReactNode }) {
  return <p className={cn('mb-2 flex items-start gap-2 rounded-md border px-3 py-2 text-sm', tone === 'danger' ? 'border-danger/40 bg-danger/10 text-danger' : 'border-warning/40 bg-warning/10 text-fg')} role="alert" data-warn={data}><AlertTriangle className="mt-0.5 size-4 shrink-0" />{children}</p>;
}

function Cand({ kind, refText, title, detail, onAdd, data }: { kind: string; refText: string; title: string; detail: string; onAdd: () => void; data: string }) {
  const { t } = useT();
  return (
    <li className="flex flex-wrap items-center gap-2 py-2" data-cand={data}>
      <Badge tone="neutral">{kind}</Badge><bdi dir="ltr" className="num text-xs text-fg-2">{refText}</bdi>
      <span className="min-w-0 flex-1 truncate" dir="auto">{title}</span><span className="text-xs text-fg-2">{detail}</span>
      <Button size="sm" variant="secondary" onClick={onAdd}><FilePlus2 className="size-3.5" />{t.claim.cand.add}</Button>
    </li>
  );
}

function EventDialog({ d, ev, onClose }: { d: Claim; ev: Ev | null; onClose: () => void }) {
  const { t } = useT();
  const L = t.claim;
  const act = useAct();
  const decided = !!ev && ['accepted', 'partial', 'rejected'].includes(ev.state);
  const [title, setTitle] = useState(ev?.title ?? '');
  const [description, setDescription] = useState(ev?.description ?? '');
  const [cause, setCause] = useState<Cause>(ev?.cause ?? 'client');
  const [ent, setEnt] = useState<Ent | ''>(ev?.entitlement ?? '');
  const [from, setFrom] = useState(ev?.from ?? d.asOf);
  const [to, setTo] = useState(ev?.to ?? '');
  const [eot, setEot] = useState(ev?.eotRequested === null || ev?.eotRequested === undefined ? '' : String(ev.eotRequested));
  const [conc, setConc] = useState(ev?.concurrentDays ? String(ev.concurrentDays) : '');
  const [notifiedOn, setNotifiedOn] = useState(ev?.notifiedOn ?? '');
  const [noticeRef, setNoticeRef] = useState(ev?.noticeRef ?? '');
  const [archiveRef, setArchiveRef] = useState(ev?.archiveRef ?? '');
  const [inClaim, setInClaim] = useState(ev?.inClaim ?? true);
  const [acts, setActs] = useState<string[]>(ev?.activityIds ?? []);
  const [critManual, setCritManual] = useState<Crit | ''>(ev?.criticalManual ?? '');
  const [files, setFiles] = useState<string[]>(ev?.evidence.map((f) => f.id) ?? []);
  const [meta, setMeta] = useState<Record<string, FileMeta>>(Object.fromEntries((ev?.evidence ?? []).map((f) => [f.id, f])));
  const [state, setState] = useState<St>(ev?.state ?? 'draft');
  const [approved, setApproved] = useState(ev?.eotApproved === null || ev?.eotApproved === undefined ? '' : String(ev.eotApproved));
  const [decidedOn, setDecidedOn] = useState(ev?.decidedOn ?? '');
  const [decisionRef, setDecisionRef] = useState(ev?.decisionRef ?? '');
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const intOk = (v: string) => v.trim() === '' || /^\d{1,5}$/.test(clean(v));
  const ok = !!title.trim() && dateRe.test(from) && (to === '' || (dateRe.test(to) && to >= from)) && intOk(eot) && intOk(conc) && (notifiedOn === '' || dateRe.test(notifiedOn));
  const stateChanged = !!ev && state !== ev.state;
  const needDecision = ['accepted', 'partial', 'rejected'].includes(state);
  const acOpts = d.schedule?.activities ?? [];
  return (
    <FormDialog wide open onOpenChange={(o) => { if (!o) onClose(); }} title={ev ? fill(L.editN, { c: ev.code }) : L.newEvent} description={L.eventHelp} submitLabel={L.save} canSubmit={ok && (!stateChanged || !needDecision || (dateRe.test(decidedOn) && !!decisionRef.trim()))}
      onSubmit={async () => {
        const body = { title: title.trim(), description: description.trim() || null, cause, ...(ent ? { entitlement: ent } : {}), activityIds: acts, criticalManual: acts.length ? null : critManual || null,
          from, to: to || null, eotRequested: intOrNull(eot), concurrentDays: intOrNull(conc) ?? 0, notifiedOn: notifiedOn || null, noticeRef: noticeRef.trim() || null, archiveRef: archiveRef.trim() || null, inClaim, evidence: files };
        if (!ev) { if (await act(() => api('POST', `/contracts/${d.contract.id}/claim/events`, { body }), L.saved)) onClose(); return; }
        if (!decided && !(await act(() => api('PUT', `/contracts/claim/events/${ev.id}`, { body: { ...body, expectedVersion: ev.version } }), L.saved))) return;
        if (stateChanged) {
          const fresh = await api<Claim>('GET', `/contracts/${d.contract.id}/claim`);
          const v = fresh.events.find((x) => x.id === ev.id)?.version ?? ev.version;
          if (!(await act(() => api('POST', `/contracts/claim/events/${ev.id}/state`, { body: { state, eotApproved: state === 'rejected' ? null : intOrNull(approved), decidedOn: needDecision ? decidedOn : null, decisionRef: needDecision ? decisionRef.trim() : null, expectedVersion: v } }), L.stateSaved))) return;
        }
        onClose();
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><TextField label={L.eventTitle} value={title} onChange={setTitle} required disabled={decided} /></div>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium">{L.description}</span><textarea className="min-h-16 rounded-md border border-line bg-surface px-2 py-1.5" value={description} onChange={(e) => setDescription(e.target.value)} disabled={decided} data-description /></label>
        <SelectField label={L.cause} value={cause} onChange={(v) => setCause(v as Cause)} options={CAUSES.map((k) => ({ value: k, label: L.causes[k] }))} />
        <SelectField label={L.entitlement} value={ent} onChange={(v) => setEnt(v as Ent | '')} options={[{ value: '', label: L.entByCause }, ...(['time-cost', 'time', 'none'] as Ent[]).map((k) => ({ value: k, label: L.ents[k] }))]} />
        <TextField label={L.from} type="date" value={from} onChange={setFrom} required disabled={decided} />
        <TextField label={L.to} type="date" value={to} onChange={setTo} optional hint={L.toHelp} disabled={decided} />
        <TextField label={L.requested} value={eot} onChange={setEot} inputMode="numeric" optional hint={L.requestedHelp} disabled={decided} />
        <TextField label={L.concurrent} value={conc} onChange={setConc} inputMode="numeric" optional hint={L.concurrentHelp} disabled={decided} />
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium">{L.activities}</span>
          {acOpts.length ? <select multiple className="min-h-24 rounded-md border border-line bg-surface px-2 py-1" value={acts} onChange={(e) => setActs([...e.target.selectedOptions].map((o) => o.value))} disabled={decided} data-activities>
            {acOpts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select> : <span className="text-xs text-fg-2">{L.noSchedule}</span>}
          <span className="text-2xs text-fg-2">{L.activitiesHelp}</span></label>
        {acts.length === 0 && <SelectField label={L.criticalManual} value={critManual} onChange={(v) => setCritManual(v as Crit | '')} options={[{ value: '', label: L.crits.unknown }, { value: 'critical', label: L.crits.critical }, { value: 'float', label: L.crits.float }]} />}
        <TextField label={L.notifiedOn} type="date" value={notifiedOn} onChange={setNotifiedOn} optional disabled={decided} />
        <TextField label={L.noticeRef} value={noticeRef} onChange={setNoticeRef} optional disabled={decided} />
        <TextField label={L.archiveRef} value={archiveRef} onChange={setArchiveRef} optional disabled={decided} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={inClaim} onChange={(e) => setInClaim(e.target.checked)} disabled={decided} data-in-claim />{L.inClaim}</label>
        <div className="sm:col-span-2"><span className="mb-1 block text-sm font-medium">{L.evidence}</span><FilesInput value={files} onChange={setFiles} meta={meta} onMeta={(m) => setMeta((x) => ({ ...x, [m.id]: m }))} compact /></div>
        {ev && <>
          <div className="sm:col-span-2 border-t border-line pt-3"><SelectField label={L.state} value={state} onChange={(v) => setState(v as St)} options={(['draft', 'notified', 'submitted', 'accepted', 'partial', 'rejected'] as St[]).map((k) => ({ value: k, label: L.states[k] }))} /></div>
          {needDecision && stateChanged && <>
            {state !== 'rejected' && <TextField label={L.clientDays} value={approved} onChange={setApproved} inputMode="numeric" required hint={fill(L.clientDaysHelp, { n: String(ev.net) })} />}
            <TextField label={L.decidedOn} type="date" value={decidedOn} onChange={setDecidedOn} required />
            <TextField label={L.decisionRef} value={decisionRef} onChange={setDecisionRef} required />
          </>}
        </>}
        {ev && ev.state === 'draft' && <div className="sm:col-span-2"><Button variant="ghost" className="text-danger" onClick={async () => { if (await act(() => api('DELETE', `/contracts/claim/events/${ev.id}`), L.removed)) onClose(); }} data-remove-event><Trash2 className="size-4" />{L.remove}</Button></div>}
      </div>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- late activities and milestones */
function LateTab({ d }: { d: Claim }) {
  const { t, fmt } = useT();
  const L = t.claim;
  const act = useAct();
  const [f, setF] = useState<'finished' | 'open' | 'milestones'>('finished');
  const list = d.late[f];
  const byId = new Map(d.events.map((e) => [e.id, e]));
  if (!d.schedule) return <EmptyState icon={<Scale className="size-5" />} title={L.late.noSchedule} hint={L.late.noScheduleHelp} />;
  return (
    <Panel flush title={L.late.title} actions={<Segmented ariaLabel={L.late.title} value={f} onChange={(v) => setF(v as typeof f)} options={[
      { value: 'finished', label: fill(L.late.finished, { n: fmt.num(d.late.finished.length) }) }, { value: 'open', label: fill(L.late.open, { n: fmt.num(d.late.open.length) }) }, { value: 'milestones', label: fill(L.late.milestones, { n: fmt.num(d.late.milestones.length) }) }]} />}>
      {!d.schedule.hasBaseline && <p className="m-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm" data-no-baseline>{L.late.noBaseline}</p>}
      {list.length === 0 ? <p className="px-4 py-6 text-sm text-fg-2">{L.late.none}</p> : (
        <div className="overflow-x-auto"><table className="w-full text-sm" data-late={f}>
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{L.late.code}</th><th>{L.late.name}</th><th>{L.late.baseline}</th><th>{L.late.actual}</th><th className="!text-end">{L.late.days}</th><th>{L.late.cause}</th><th>{L.late.missing}</th><th /></tr></thead>
          <tbody>{list.map((x) => (
            <tr key={x.id} className="border-t border-line align-top [&>td]:px-2 [&>td]:py-2" data-late-row={x.code}>
              <td className="num">{x.code}</td>
              <td>{x.milestone && <Diamond className="me-1 inline size-3.5 text-accent" />}<span dir="auto">{x.name}</span>{x.critical && <Badge tone="danger" className="ms-1">{L.crits.critical}</Badge>}</td>
              <td className="num whitespace-nowrap">{fmt.date(x.reference)}</td>
              <td className="num whitespace-nowrap">{x.done && x.finish ? fmt.date(x.finish) : <Badge tone="danger">{L.late.notDone}</Badge>}</td>
              <td className="num text-end font-semibold text-danger">+{fmt.num(x.days)}</td>
              <td className="text-xs">{x.events.map((id) => byId.get(id)).filter(Boolean).map((e) => `${e!.code} ${L.causes[e!.cause]}`).join('، ') || '—'}</td>
              <td>{x.missing.length ? x.missing.map((m) => <span key={m} data-missing={m} className="me-1"><Badge tone="warning">{L.late.miss[m as keyof typeof L.late.miss] ?? m}</Badge></span>) : <Badge tone="success">{L.late.complete}</Badge>}</td>
              <td>{d.can.manage && !x.events.length && <Button size="sm" variant="secondary" onClick={() => act(() => api('POST', `/contracts/${d.contract.id}/claim/events/from-source`, { body: { source: 'activity', key: x.id } }), L.added)} data-record-cause={x.code}>{L.late.record}</Button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <p className="px-4 py-3 text-xs text-fg-2">{L.late.help}</p>
    </Panel>
  );
}

/* ---------------------------------------------------------------- money */
function MoneyTab({ d }: { d: Claim }) {
  const { t, fmt } = useT();
  const L = t.claim;
  const act = useAct();
  const [s, setS] = useState<Settings>(d.settings);
  const [heads, setHeads] = useState(d.heads.map((h) => ({ kind: h.kind, on: h.on, mode: h.mode, value: h.mode === 'manual' ? (h.missing ? '' : h.amount) : '', note: '' })));
  const [ded, setDed] = useState(d.deductions);
  const auto: HeadKind[] = ['site', 'finance', 'costs', 'productivity', 'head-office', 'profit'];
  const pctOk = (v: string) => decRe.test(clean(v));
  const ok = pctOk(s.financeRatePct) && pctOk(s.headOfficePct) && pctOk(s.profitPct) && pctOk(s.productivityPct) && (s.siteOverheadMonthly === null || pctOk(s.siteOverheadMonthly)) && (s.labourCost === null || pctOk(s.labourCost))
    && heads.every((h) => h.mode === 'auto' || h.value === '' || pctOk(h.value)) && ded.every((x) => x.title.trim() && pctOk(x.amount));
  const save = () => act(() => api('PUT', `/contracts/${d.contract.id}/claim`, { body: {
    settings: { ...s, financeRatePct: clean(s.financeRatePct), headOfficePct: clean(s.headOfficePct), profitPct: clean(s.profitPct), productivityPct: clean(s.productivityPct), siteOverheadMonthly: s.siteOverheadMonthly ? clean(s.siteOverheadMonthly) : null, labourCost: s.labourCost ? clean(s.labourCost) : null },
    heads: heads.map((h) => ({ kind: h.kind, on: h.on, mode: h.mode, value: h.mode === 'manual' && h.value !== '' ? clean(h.value) : null, note: h.note || null })),
    deductions: ded.map((x) => ({ title: x.title.trim(), amount: clean(x.amount) })), number: d.text.number, date: d.text.date, intro: d.text.intro, conclusion: d.text.conclusion, expectedVersion: d.version } }), L.saved);
  const num = (v: string, set: (x: string) => void, label: string, hint?: string, data?: string) => <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{label}</span><input className="num rounded-md border border-line bg-surface px-2 py-1.5" value={v} onChange={(e) => set(e.target.value)} inputMode="decimal" disabled={!d.can.manage} data-setting={data} />{hint && <span className="text-2xs text-fg-2">{hint}</span>}</label>;
  const res = new Map(d.heads.map((h) => [h.kind, h]));
  return (<>
    <Panel title={L.money.basis} className="mb-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {num(String(s.noticeDays), (v) => setS({ ...s, noticeDays: Number(clean(v)) || 0 }), L.money.noticeDays, L.money.noticeDaysHelp, 'noticeDays')}
        {num(String(s.payDays), (v) => setS({ ...s, payDays: Number(clean(v)) || 0 }), L.money.payDays, undefined, 'payDays')}
        {num(s.financeRatePct, (v) => setS({ ...s, financeRatePct: v }), L.money.financeRate, undefined, 'financeRatePct')}
        {num(s.headOfficePct, (v) => setS({ ...s, headOfficePct: v }), L.money.headOffice, L.money.hudson, 'headOfficePct')}
        {num(s.profitPct, (v) => setS({ ...s, profitPct: v }), L.money.profit, undefined, 'profitPct')}
        {num(s.productivityPct, (v) => setS({ ...s, productivityPct: v }), L.money.productivity, undefined, 'productivityPct')}
        {num(s.siteOverheadMonthly ?? '', (v) => setS({ ...s, siteOverheadMonthly: v.trim() ? v : null }), L.money.overheadMonthly, d.schedule?.costsShown ? L.money.overheadAuto : L.money.overheadHidden, 'siteOverheadMonthly')}
        {num(s.labourCost ?? '', (v) => setS({ ...s, labourCost: v.trim() ? v : null }), L.money.labour, d.schedule?.costsShown ? L.money.labourAuto : L.money.overheadHidden, 'labourCost')}
      </div>
      <p className="mt-2 text-xs text-fg-2">{fill(L.money.basisHelp, { a: fmt.dec(d.contract.ceiling), c: d.contract.currency, n: d.contract.durationDays === null ? '—' : fmt.num(d.contract.durationDays), k: fmt.num(d.summary.compensableDays) })}</p>
      {d.schedule && !d.schedule.costCurrencyOk && <p className="mt-1 text-xs text-warning" data-cost-currency>{L.money.costCurrency}</p>}
    </Panel>
    <Panel flush title={L.money.heads} className="mb-4" actions={d.can.manage && <Button size="sm" onClick={save} disabled={!ok} data-save-claim><Save className="size-4" />{L.save}</Button>}>
      <div className="overflow-x-auto"><table className="w-full text-sm" data-heads>
        <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th /><th>{L.money.head}</th><th>{L.money.mode}</th><th className="!text-end">{fill(L.money.amount, { c: d.contract.currency })}</th><th>{L.money.basisCol}</th></tr></thead>
        <tbody>{heads.map((h, i) => {
          const r = res.get(h.kind)!;
          const set = (p: Partial<typeof h>) => setHeads(heads.map((x, j) => (j === i ? { ...x, ...p } : x)));
          return (
            <tr key={h.kind} className={cn('border-t border-line align-top [&>td]:px-2 [&>td]:py-2', !h.on && 'text-fg-3')} data-head={h.kind}>
              <td><input type="checkbox" checked={h.on} onChange={(e) => set({ on: e.target.checked })} disabled={!d.can.manage} aria-label={L.heads[h.kind]} data-head-on={h.kind} /></td>
              <td className="font-medium">{L.heads[h.kind]}<div className="text-2xs font-normal text-fg-2">{L.headHelp[h.kind]}</div></td>
              <td>{auto.includes(h.kind) ? <select className="rounded-md border border-line bg-surface px-2 py-1 text-xs" value={h.mode} onChange={(e) => set({ mode: e.target.value as 'auto' | 'manual' })} disabled={!d.can.manage} data-head-mode={h.kind}><option value="auto">{L.money.auto}</option><option value="manual">{L.money.manual}</option></select> : <span className="text-xs text-fg-2">{L.money.manual}</span>}</td>
              <td className="num text-end">{h.mode === 'manual' ? <input className="num w-36 rounded-md border border-line bg-surface px-2 py-1 text-end" value={h.value} onChange={(e) => set({ value: e.target.value })} inputMode="decimal" disabled={!d.can.manage} aria-label={L.heads[h.kind]} data-head-value={h.kind} />
                : <span className="font-semibold" data-head-amount={h.kind}>{r.mode === 'auto' && !r.missing ? fmt.dec(r.amount) : '—'}</span>}</td>
              <td className="text-xs text-fg-2">{r.missing ? <span className="text-warning" data-head-missing={h.kind}>{L.miss[r.missing as keyof typeof L.miss] ?? r.missing}</span> : r.mode === 'auto' ? formulaText(L, h.kind, r.formula, fmt) : ''}</td>
            </tr>
          );
        })}</tbody>
        <tfoot><tr className="border-t-2 border-line font-semibold [&>td]:px-2 [&>td]:py-2"><td /><td colSpan={2}>{L.money.gross}</td><td className="num text-end" data-gross>{fmt.dec(d.totals.gross)}</td><td className="text-xs font-normal text-fg-2">{L.money.savedFigures}</td></tr></tfoot>
      </table></div>
    </Panel>
    <div className="mb-4 grid gap-4 md:grid-cols-2">
      <Panel title={L.money.deductions} actions={d.can.manage && <Button size="sm" variant="secondary" onClick={() => setDed([...ded, { title: '', amount: '' }])} data-add-deduction><Plus className="size-4" />{L.money.addDeduction}</Button>}>
        {ded.length === 0 ? <p className="text-sm text-fg-2">{L.money.noDeductions}</p> : <ul className="flex flex-col gap-2">{ded.map((x, i) => (
          <li key={i} className="flex gap-2"><input className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-sm" value={x.title} placeholder={L.money.deductionTitle} onChange={(e) => setDed(ded.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} data-deduction-title={i} />
            <input className="num w-36 rounded-md border border-line bg-surface px-2 py-1 text-end text-sm" value={x.amount} inputMode="decimal" onChange={(e) => setDed(ded.map((y, j) => (j === i ? { ...y, amount: e.target.value } : y)))} data-deduction-amount={i} aria-label={L.money.amount} />
            <Button size="sm" variant="ghost" onClick={() => setDed(ded.filter((_, j) => j !== i))} aria-label={L.remove}><Trash2 className="size-3.5" /></Button></li>))}</ul>}
      </Panel>
      <Panel title={L.money.summary}>
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
          <dt>{L.money.gross}</dt><dd className="num text-end">{fmt.dec(d.totals.gross)}</dd>
          <dt>− {L.money.deductions}</dt><dd className="num text-end">{fmt.dec(d.totals.deductions)}</dd>
          <dt className="font-semibold">{L.money.net}</dt><dd className="num text-end font-semibold" data-net-total>{fmt.dec(d.totals.net)} {d.contract.currency}</dd>
          <dt className="text-fg-2">{L.money.ofContract}</dt><dd className="num text-end text-fg-2">{Number(d.contract.ceiling) > 0 ? `${fmt.qty(Math.round((Number(d.totals.net) / Number(d.contract.ceiling)) * 1000) / 10)}٪` : '—'}</dd>
        </dl>
      </Panel>
    </div>
    {d.finance.length > 0 && (
      <Panel flush title={L.money.financeTitle}>
        <div className="overflow-x-auto"><table className="w-full text-sm" data-finance>
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{L.money.cert}</th><th className="!text-end">{L.money.certNet}</th><th>{L.money.due}</th><th className="!text-end">{L.money.received}</th><th className="!text-end">{L.money.open}</th><th className="!text-end">{L.money.lateDays}</th><th className="!text-end">{L.money.cost}</th></tr></thead>
          <tbody>{d.finance.map((x) => <tr key={x.ref} className="border-t border-line [&>td]:px-2 [&>td]:py-1.5" data-fin={x.ref}><td className="num"><bdi dir="ltr">{x.ref}</bdi></td><td className="num text-end">{fmt.dec(x.net)}</td><td className="num">{fmt.date(x.due)}</td><td className="num text-end">{fmt.dec(x.received)}</td><td className="num text-end">{fmt.dec(x.open)}</td><td className={cn('num text-end', x.lateDays > 0 && 'text-danger')}>{fmt.num(x.lateDays)}</td><td className="num text-end">{fmt.dec(String(Math.round(Number(x.cost))))}</td></tr>)}</tbody>
        </table></div>
      </Panel>
    )}
  </>);
}

function formulaText(L: ReturnType<typeof useT>['t']['claim'], kind: HeadKind, f: Record<string, string | number>, fmt: ReturnType<typeof useT>['fmt']): string {
  const v = (k: string) => (f[k] === undefined ? '' : typeof f[k] === 'number' ? fmt.num(f[k] as number) : fmt.dec(String(f[k])));
  switch (kind) {
    case 'site': return fill(L.formula.site, { m: v('monthly'), d: v('days') });
    case 'head-office': case 'profit': return fill(L.formula.prorata, { a: v('amount'), p: String(f.pct ?? ''), d: v('days'), n: v('duration') });
    case 'productivity': return fill(L.formula.prorata, { a: v('labour'), p: String(f.pct ?? ''), d: v('days'), n: v('duration') });
    case 'finance': return fill(L.formula.finance, { n: v('late'), r: String(f.rate ?? '') });
    case 'costs': return fill(L.formula.costs, { n: v('count') });
    default: return '';
  }
}

/* ---------------------------------------------------------------- the claim's text, its submission and print */
function BriefTab({ d }: { d: Claim }) {
  const { t, fmt } = useT();
  const L = t.claim;
  const act = useAct();
  const [no, setNo] = useState(d.text.number ?? '');
  const [date, setDate] = useState(d.text.date ?? d.asOf);
  const [intro, setIntro] = useState(d.text.intro ?? '');
  const [concl, setConcl] = useState(d.text.conclusion ?? '');
  const [submit, setSubmit] = useState(false);
  const saveText = () => act(() => api('PUT', `/contracts/${d.contract.id}/claim`, { body: {
    settings: d.settings, heads: d.heads.map((h) => ({ kind: h.kind, on: h.on, mode: h.mode, value: h.mode === 'manual' && !h.missing ? h.amount : null, note: null })), deductions: d.deductions,
    number: no.trim() || null, date: date || null, intro: intro.trim() || null, conclusion: concl.trim() || null, expectedVersion: d.version } }), L.saved);
  const ready = d.events.filter((e) => e.state === 'notified' && e.inClaim && e.entitlement !== 'none').length;
  const claimEvents = d.events.filter((e) => e.inClaim && e.entitlement !== 'none');
  const on = d.heads.filter((h) => h.on);
  const late = useMemo(() => [...d.late.milestones, ...d.late.finished, ...d.late.open], [d]);
  return (<>
    <Panel title={L.brief.title} className="mb-4 print:hidden" actions={d.can.manage && <div className="flex gap-2">
      <Button size="sm" variant="secondary" onClick={saveText} data-save-text><Save className="size-4" />{L.save}</Button>
      <Button size="sm" onClick={() => setSubmit(true)} disabled={!ready || d.version === 0} data-submit-claim><Send className="size-4" />{fill(L.brief.submit, { n: fmt.num(ready) })}</Button>
      <Button size="sm" variant="ghost" onClick={() => window.print()} data-print-claim><Printer className="size-4" />{L.brief.print}</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={L.brief.number} value={no} onChange={setNo} optional disabled={!d.can.manage} />
        <TextField label={L.brief.date} type="date" value={date} onChange={setDate} optional disabled={!d.can.manage} />
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium">{L.brief.intro}</span><textarea className="min-h-20 rounded-md border border-line bg-surface px-2 py-1.5" value={intro} onChange={(e) => setIntro(e.target.value)} placeholder={L.brief.introHint} disabled={!d.can.manage} data-intro /></label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium">{L.brief.conclusion}</span><textarea className="min-h-20 rounded-md border border-line bg-surface px-2 py-1.5" value={concl} onChange={(e) => setConcl(e.target.value)} placeholder={L.brief.conclusionHint} disabled={!d.can.manage} data-conclusion /></label>
      </div>
      {d.version === 0 && <p className="mt-2 text-xs text-fg-2">{L.brief.saveFirst}</p>}
    </Panel>
    <PrintDocument onScreen title={L.brief.docTitle} subtitle={`${d.contract.code} — ${d.contract.title}`} reference={no || d.contract.code}
      meta={[{ label: L.brief.number, value: no || '—', ltr: true }, { label: L.brief.date, value: fmt.date(date) }, { label: L.brief.party, value: d.contract.partyName }, { label: L.brief.asOf, value: fmt.date(d.asOf) }]}>
      <div data-claim-print>
        {intro.trim() && <PrintSection><p className="whitespace-pre-wrap text-sm">{intro}</p></PrintSection>}
        <PrintSection title={L.brief.secSummary}>
          <table className="w-full text-sm"><tbody>
            <tr><td>{L.brief.contractAmount}</td><td className="num text-end">{fmt.dec(d.contract.ceiling)} {d.contract.currency}</td></tr>
            <tr><td>{L.brief.duration}</td><td className="num text-end">{d.contract.durationDays === null ? '—' : fill(L.nDays, { n: fmt.num(d.contract.durationDays) })}{d.contract.startsOn && d.contract.endsOn ? ` (${fmt.date(d.contract.startsOn)} → ${fmt.date(d.contract.endsOn)})` : ''}</td></tr>
            <tr><td>{L.extension}</td><td className="num text-end font-semibold" data-print-extension>{fill(L.nDays, { n: fmt.num(d.summary.extension) })}</td></tr>
            <tr><td>{L.compensable}</td><td className="num text-end">{fill(L.nDays, { n: fmt.num(d.summary.compensableDays) })}</td></tr>
            <tr><td>{L.money.net}</td><td className="num text-end font-semibold" data-print-net>{fmt.dec(d.totals.net)} {d.contract.currency}</td></tr>
          </tbody></table>
        </PrintSection>
        <PrintSection title={L.brief.secEvents}>
          <table className="w-full border-collapse text-xs [&_td]:border [&_td]:border-line [&_td]:px-1 [&_td]:py-0.5 [&_th]:border [&_th]:border-line [&_th]:px-1"><thead><tr><th>{L.code}</th><th>{L.eventTitle}</th><th>{L.period}</th><th>{L.cause}</th><th>{L.critical}</th><th>{L.requested}</th><th>{L.concurrent}</th><th>{L.net}</th><th>{L.notice}</th><th>{L.evidence}</th></tr></thead>
            <tbody>{claimEvents.map((e) => <tr key={e.id} data-print-event={e.code}><td className="num">{e.code}</td><td dir="auto">{e.title}{e.sourceRef ? ` (${e.sourceRef})` : ''}</td><td className="num whitespace-nowrap">{fmt.date(e.from)} → {e.to ? fmt.date(e.to) : L.ongoing}</td><td>{L.causes[e.cause]}</td><td>{L.crits[e.critical]}</td><td className="num">{fmt.num(e.eotRequested ?? e.days)}</td><td className="num">{fmt.num(e.concurrentDays)}</td><td className="num">{fmt.num(e.net)}</td><td>{e.noticeRef ?? (e.notifiedOn ? fmt.date(e.notifiedOn) : '—')}</td><td>{[...e.evidence.map((f) => f.name), e.archiveRef].filter(Boolean).join('، ') || '—'}</td></tr>)}</tbody>
            <tfoot><tr className="font-semibold"><td colSpan={5}>{L.totalClaimable}</td><td className="num">{fmt.num(d.summary.requested)}</td><td className="num">{fmt.num(d.summary.concurrent)}</td><td className="num">{fmt.num(d.summary.netAll)}</td><td colSpan={2}>{fill(L.criticalOnly, { n: fmt.num(d.summary.netCritical) })}</td></tr></tfoot></table>
        </PrintSection>
        {late.length > 0 && <PrintSection title={L.brief.secLate}>
          <table className="w-full border-collapse text-xs [&_td]:border [&_td]:border-line [&_td]:px-1 [&_th]:border [&_th]:border-line [&_th]:px-1"><thead><tr><th>{L.late.code}</th><th>{L.late.name}</th><th>{L.late.baseline}</th><th>{L.late.actual}</th><th>{L.late.days}</th></tr></thead>
            <tbody>{late.slice(0, 60).map((x) => <tr key={x.id}><td className="num">{x.code}</td><td dir="auto">{x.milestone ? '◆ ' : ''}{x.name}</td><td className="num">{fmt.date(x.reference)}</td><td className="num">{x.finish ? fmt.date(x.finish) : L.late.notDone}</td><td className="num">+{fmt.num(x.days)}</td></tr>)}</tbody></table>
        </PrintSection>}
        <PrintSection title={L.brief.secMoney}>
          <table className="w-full border-collapse text-xs [&_td]:border [&_td]:border-line [&_td]:px-1 [&_th]:border [&_th]:border-line [&_th]:px-1"><thead><tr><th>{L.money.head}</th><th>{L.money.basisCol}</th><th>{fill(L.money.amount, { c: d.contract.currency })}</th></tr></thead>
            <tbody>{on.map((h) => <tr key={h.kind} data-print-head={h.kind}><td>{L.heads[h.kind]}</td><td>{h.missing ? (L.miss[h.missing as keyof typeof L.miss] ?? '') : h.mode === 'auto' ? formulaText(L, h.kind, h.formula, fmt) : L.money.manual}</td><td className="num text-end">{h.missing ? '—' : fmt.dec(h.amount)}</td></tr>)}
              <tr className="font-semibold"><td colSpan={2}>{L.money.gross}</td><td className="num text-end">{fmt.dec(d.totals.gross)}</td></tr>
              {d.deductions.map((x, i) => <tr key={i}><td colSpan={2}>− {x.title}</td><td className="num text-end">{fmt.dec(x.amount)}</td></tr>)}
              <tr className="font-semibold"><td colSpan={2}>{L.money.net}</td><td className="num text-end">{fmt.dec(d.totals.net)}</td></tr></tbody></table>
        </PrintSection>
        {concl.trim() && <PrintSection title={L.brief.conclusion}><p className="whitespace-pre-wrap text-sm">{concl}</p></PrintSection>}
        <PrintSignatures boxes={[{ key: 'contracts', title: L.brief.sigContracts, name: '', date: '' }, { key: 'pm', title: L.brief.sigPm, name: '', date: '' }, { key: 'md', title: L.brief.sigMd, name: '', date: '' }]} />
      </div>
    </PrintDocument>
    {submit && <SubmitDialog d={d} n={ready} onClose={() => setSubmit(false)} />}
  </>);
}

function SubmitDialog({ d, n, onClose }: { d: Claim; n: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const L = t.claim;
  const act = useAct();
  const [on, setOn] = useState(d.asOf);
  const [ref, setRef] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={L.brief.submitTitle} description={fill(L.brief.submitHelp, { n: fmt.num(n) })} submitLabel={L.brief.submitGo} canSubmit={/^\d{4}-\d{2}-\d{2}$/.test(on) && !!ref.trim()}
      onSubmit={async () => { if (await act(() => api('POST', `/contracts/${d.contract.id}/claim/submit`, { body: { submittedOn: on, ref: ref.trim(), expectedVersion: d.version } }), L.brief.submitted)) onClose(); }}>
      <TextField label={L.brief.submittedOn} type="date" value={on} onChange={setOn} required />
      <TextField label={L.brief.submittedRef} value={ref} onChange={setRef} required />
    </FormDialog>
  );
}
