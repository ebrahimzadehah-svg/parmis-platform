/* One daily site report (6.3; legacy drEditor, drRepHtml, drDayHtml). The writer fills the sections of his unit (works with
   crews or subcontractors and quantities, completed activities, people, office staff, machines, weather and safety,
   stoppages, notes, photos); the draft saves itself a few seconds after each change (legacy drEd, 6 s). Sending checks it
   with the same engine as the server and shows each problem on its row; the approvers of the unit decide in the
   approvals inbox. The print is the formal sheet with the company's logo and the signatures of the route; the day print
   gathers every report of the project's day. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CalendarClock, Copy, Printer, Send, Trash2, Undo2, XCircle, Plus, Minus, HardHat, Users, Truck, CloudSun, OctagonPause, NotebookPen, Camera, CheckCircle2, Briefcase, PackageCheck, Bookmark, Lock, Zap, Hammer, ListChecks, ClipboardCheck, Mail, ShoppingCart } from 'lucide-react';
import { ApprovalTimeline, Badge, Button, Checkbox, Panel, Segmented, cn, type TimelineStep } from '@pax/ui';
import {
  OFFICE_STATUS, STOPPAGE_CAUSES, WEATHER, checkReport, expandTagRange, pruneReport, repeatedQuantities, reportSummary, todaysActivities, unitSections, workStatus, type SitePhase,
  type DailyReportContent, type ReportIssue, type SiteWorkItem, type WorkLine,
} from '@pax/domain';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { PrintDocument, PrintSignatures } from '@/lib/print';
import { useProjects } from '@/lib/project';
import { useReady } from '@/lib/session';
import { navigate } from '@/lib/router';
import { Alert, ConfirmDialog, errorText, FormDialog, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { usePeopleList } from '../forms/fields';
import { FileChips, FilesInput } from '../forms/files';
import type { FileMeta } from '@/lib/files';
import { DeliveriesEditor, ReportExtras, useExtras } from './extras';
import { FeedList, PieceworkSection, StagesSection, SubcontractFields, useDayFeed, type DayFeed } from './nature';
import { REPORT_TONE, todayIso, useActivities, useSite, type Activity, type ReportStatus, type ReportSummary, type SiteOverview } from './site';

interface Detail extends ReportSummary {
  unitName: string; phase: string; content: DailyReportContent; photos: (FileMeta & { uploadedAt: string | null })[]; lock: string | null; cancelReason: string | null;
  remaining: Record<string, number>; names: Record<string, string | null>; recentQuantities?: Record<string, (number | null)[]>; approvedBefore?: Record<string, number>;
  request: null | { id: string; status: string; round: number; currentStage: string | null; due: string | null;
    route: { key: string; name: string; skipped: boolean | string | null; groups: { label: string; members: string[]; fallback?: boolean }[] }[];
    history: { seq: number; round: number; stage: string | null; action: string; actor: string; comment: string | null; reason: string | null; at: string }[] };
  can: { edit: boolean; submit: boolean; withdraw: boolean; remove: boolean; cancel: boolean; unapprove: boolean; redate: boolean };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* site S-3a: on a phone every field is at least 44 px high (one hand, gloves); 32 px from the small breakpoint up */
const INPUT = 'h-11 sm:h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-base sm:text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus';
const EQUIPMENT = ['Excavator', 'Loader', 'Bulldozer', 'Grader', 'Roller', 'Mobile crane', 'Tower crane', 'Concrete pump', 'Truck mixer', 'Dump truck', 'Generator', 'Compressor'];
const rid = () => Math.random().toString(36).slice(2, 10);

export function ReportPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const r = useResource((signal) => api<Detail>('GET', `/site/reports/${id}`, { signal }), [id], ['site', 'inbox']);
  return (
    <Shell crumbs={[{ label: t.nav.projects, path: '/projects' }, ...(r.data ? [{ label: t.site.tab, path: `/p/${r.data.projectId}?tab=daily` }] : []), { label: r.data ? (r.data.number ?? `${r.data.unitName}${fmt.sep}${fmt.date(r.data.date)}`) : '…' }]}>
      <Loaded r={r}>{(d) => <Report key={`${d.id}-${d.version}`} d={d} reload={r.reload} />}</Loaded>
    </Shell>
  );
}

function Report({ d, reload }: { d: Detail; reload: () => void }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const site = useSite(d.projectId);
  const o = site.data;
  const acts = useActivities(d.projectId, !!o?.schedule);
  /* equipment, when the company has it: the machines assigned to the project that day, to name one per line (its hours are
     then proposed to equipment on approval); without equipment the section stays as it is */
  const { ready, can } = useReady();
  const eqpOn = ready.access.modules.includes('equipment') && can('equipment.machine.view');
  const machines = useResource((signal) => (eqpOn ? api<{ items: { id: string; code: string; name: string }[] }>('GET', `/equipment/projects/${d.projectId}/machines?day=${d.date}`, { signal, quiet: true }).catch(() => ({ items: [] })) : Promise.resolve({ items: [] })), [eqpOn, d.projectId, d.date], ['equipment']);
  const fleet = machines.data?.items ?? [];
  const unit = o?.units.find((u) => u.id === d.unitId);
  /* F-020: the nature parts a unit never chose either way follow its phase */
  const sections = new Set<string>(unitSections(d.phase as SitePhase, unit?.sections ?? null));
  const feed = useDayFeed(d.id).data ?? null;
  const extras = useExtras(d.id, d.status === 'submitted' || d.status === 'approved');
  const [c, setC] = useState<DailyReportContent>(d.content);
  const [version, setVersion] = useState(d.version);
  const [saved, setSaved] = useState(JSON.stringify(d.content));
  const [saving, setSaving] = useState(false);
  const [issues, setIssues] = useState<ReportIssue[] | null>(null);
  const [dlg, setDlg] = useState<null | 'send' | 'remove' | 'cancel' | 'unapprove' | 'redate' | 'withdraw'>(null);
  const [photoMeta, setPhotoMeta] = useState<Record<string, FileMeta>>(() => Object.fromEntries(d.photos.map((p) => [p.id, p])));
  const edit = d.can.edit;
  const dirty = JSON.stringify(c) !== saved;
  const items = useMemo(() => new Map((o?.items ?? []).map((i) => [i.id, i as SiteWorkItem])), [o?.items]);
  const summary = useMemo(() => reportSummary(c), [c]);

  const save = async (quiet = true): Promise<number | null> => {
    if (!edit) return version;
    setSaving(true);
    try { const x = await api<{ version: number }>('PUT', `/site/reports/${d.id}`, { body: { content: c, expectedVersion: version }, quiet }); setVersion(x.version); setSaved(JSON.stringify(c)); if (!quiet) toast(t.site.saved); return x.version; }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); return null; } finally { setSaving(false); }
  };
  /* the draft saves itself 5 seconds after the last change */
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (!edit || !dirty) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void save(true); }, 5000);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  });
  useEffect(() => { const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h); }, [dirty]);

  const send = async () => {
    const local = checkReport(pruneReport(c), items, new Map(Object.entries(d.remaining)));
    if (local.length) { setIssues(local); toast(fill(t.site.fix, { n: fmt.num(local.length) }), 'danger'); return; }
    const v = dirty ? await save(true) : version;
    if (v === null) return;
    try { const x = await api<{ status: ReportStatus; number: string }>('POST', `/site/reports/${d.id}/submit`, { body: { expectedVersion: v } }); invalidate('site', 'inbox'); toast(fill(t.site.sent, { n: x.number })); reload(); }
    catch (e) { if (e instanceof ApiError && e.errors.length) setIssues(e.errors.map((x) => ({ path: x.path, code: x.message as ReportIssue['code'] }))); const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  const act = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    try { await fn(); toast(ok); invalidate('site', 'inbox'); (after ?? reload)(); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); }
  };
  const issueAt = (path: string) => (issues ?? []).filter((i) => i.path === path || i.path.startsWith(`${path}.`)).map((i) => (t.site.issues as Record<string, string>)[i.code] ?? i.code);

  const timeline: TimelineStep[] = (d.request?.route ?? []).map((s) => {
    const req = d.request!;
    const last = req.history.filter((h) => h.round === req.round && h.stage === s.key && h.action !== 'comment').pop();
    const idx = req.route.findIndex((x) => x.key === req.currentStage); const me = req.route.findIndex((x) => x.key === s.key);
    return {
      title: s.name, state: s.skipped ? 'done' : req.status === 'in_progress' ? (me < idx ? 'done' : me === idx ? 'current' : 'upcoming') : last ? 'done' : 'upcoming',
      actor: last ? d.names[last.actor] ?? '—' : s.groups.flatMap((g) => g.members).map((m) => d.names[m] ?? '—').join('، ') || t.site.noApprover,
      when: last ? fmt.dateTime(last.at) : undefined,
      badges: last ? <Badge tone={last.action === 'approve' ? 'success' : 'warning'}>{(t.request.actions as Record<string, string>)[last.action] ?? last.action}</Badge> : undefined,
    };
  });

  return (
    <>
      <PageHeader title={`${d.unitName} — ${fmt.date(d.date)}`} sub={<span className="inline-flex flex-wrap items-center gap-2">
        {d.number && <span className="num font-medium text-fg" dir="ltr">{d.number}</span>}{d.seq > 1 && <span>{fill(t.site.seqN, { n: fmt.num(d.seq) })}</span>}
        <span>{t.site.author}: {d.names[d.author] ?? '—'}</span>
        <span>{fill(t.site.peopleN, { n: fmt.num(summary.people) })}{fmt.sep}{fill(t.site.kpi.manHours, { n: fmt.num(summary.manHours) })}</span>
        {edit && <span className="text-xs">{saving ? t.common.saving : dirty ? t.forms.notSaved : t.site.allSaved}</span>}
      </span>}>
        <Badge tone={REPORT_TONE[d.status]}>{t.site.statuses[d.status]}</Badge>
        <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4" />{t.forms.print}</Button>
        {d.can.submit && <Button variant="primary" onClick={() => setDlg('send')}><Send className="size-4" />{t.site.send}</Button>}
      </PageHeader>
      {d.status === 'returned' && d.returnReason && <div className="mb-3"><Alert tone="info">{t.site.returned}: {d.returnReason}</Alert></div>}
      {d.status === 'cancelled' && <div className="mb-3"><Alert>{fill(t.site.cancelledBecause, { r: d.cancelReason ?? '' })}</Alert></div>}
      {d.status === 'submitted' && d.can.withdraw && <div className="mb-3"><Alert tone="info">{t.site.lockedSent}</Alert></div>}
      {issues && issues.length > 0 && <div className="mb-3"><Alert>{fill(t.site.fix, { n: fmt.num(issues.length) })}</Alert></div>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          {sections.has('work') && <Section icon={<HardHat className="size-4" />} title={t.site.sec.work} count={c.work.length}>
            <WorkSection c={c} setC={setC} edit={edit} o={o} items={items} remaining={d.remaining} acts={acts.data?.items ?? []} names={d.names} issueAt={issueAt} date={d.date} unitId={d.unitId} recent={d.recentQuantities ?? {}} feed={feed} />
          </Section>}
          {sections.has('completed') && (o?.schedule || c.completed.length > 0) && <Section icon={<CheckCircle2 className="size-4" />} title={t.site.sec.completed} count={c.completed.length}>
            <CompletedSection c={c} setC={setC} edit={edit} acts={acts.data?.items ?? []} date={d.date} />
          </Section>}
          {sections.has('attendance') && <Section icon={<Users className="size-4" />} title={t.site.sec.attendance} count={c.attendance.length}>
            <Rows edit={edit} rows={c.attendance} onChange={(attendance) => setC({ ...c, attendance })} add={() => ({ person: '' }) as DailyReportContent['attendance'][number]} addLabel={t.site.addPerson}
              head={[t.site.person, t.site.role, t.site.hours]} render={(r, set) => [
                <PersonField key="p" value={r.person} onChange={(person) => set({ ...r, person })} edit={edit} names={d.names} />,
                edit ? <input key="r" className={INPUT} value={r.role ?? ''} maxLength={120} onChange={(e) => set({ ...r, role: e.target.value || null })} /> : <span key="r">{r.role ?? '—'}</span>,
                <Num key="h" value={r.hours} onChange={(hours) => set({ ...r, hours })} edit={edit} max={24} />,
              ]} />
          </Section>}
          {(sections.has('piecework') || (c.piecework ?? []).length > 0) && <Section icon={<Hammer className="size-4" />} title={t.site.sec.piecework} count={(c.piecework ?? []).length}>
            <PieceworkSection c={c} setC={setC} edit={edit} person={(v, set) => <PersonField value={v} onChange={set} edit={edit} names={d.names} />} />
          </Section>}
          {(sections.has('stages') || (c.stages ?? []).length > 0) && <Section icon={<ListChecks className="size-4" />} title={t.site.sec.stages} count={(c.stages ?? []).length}>
            <StagesSection c={c} setC={setC} edit={edit} feed={feed} />
          </Section>}
          {sections.has('quality') && <Section icon={<ClipboardCheck className="size-4" />} title={t.site.sec.quality} count={feed?.quality.length}><FeedList kind="quality" feed={feed} /></Section>}
          {sections.has('letters') && <Section icon={<Mail className="size-4" />} title={t.site.sec.letters} count={feed?.letters.length}><FeedList kind="letters" feed={feed} /></Section>}
          {sections.has('procurement') && <Section icon={<ShoppingCart className="size-4" />} title={t.site.sec.procurement} count={feed ? feed.procurement.orders.length + feed.procurement.receipts.length : undefined}><FeedList kind="procurement" feed={feed} /></Section>}
          {sections.has('office') && <Section icon={<Briefcase className="size-4" />} title={t.site.sec.office} count={c.office.length}>
            <Rows edit={edit} rows={c.office} onChange={(office) => setC({ ...c, office })} add={() => ({ person: '', status: 'P' }) as DailyReportContent['office'][number]} addLabel={t.site.addPerson}
              head={[t.site.person, t.site.presence, t.site.hours, t.site.tasks]} render={(r, set) => [
                <PersonField key="p" value={r.person} onChange={(person) => set({ ...r, person })} edit={edit} names={d.names} />,
                edit ? <select key="s" className={INPUT} value={r.status} onChange={(e) => set({ ...r, status: e.target.value as typeof r.status })}>{OFFICE_STATUS.map((s) => <option key={s} value={s}>{t.site.office[s]}</option>)}</select> : <span key="s">{t.site.office[r.status]}</span>,
                <Num key="h" value={r.hours} onChange={(hours) => set({ ...r, hours })} edit={edit} max={24} />,
                edit ? <input key="t" className={INPUT} value={r.tasks ?? ''} maxLength={2000} onChange={(e) => set({ ...r, tasks: e.target.value || null })} /> : <span key="t">{r.tasks ?? '—'}</span>,
              ]} />
          </Section>}
          {sections.has('equipment') && <Section icon={<Truck className="size-4" />} title={t.site.sec.equipment} count={c.equipment.length}>
            <datalist id="site-equipment">{EQUIPMENT.map((e) => <option key={e} value={(t.site.machines as Record<string, string>)[e] ?? e} />)}</datalist>
            <Rows edit={edit} rows={c.equipment} onChange={(equipment) => setC({ ...c, equipment })} add={() => ({ name: '', count: 1 }) as DailyReportContent['equipment'][number]} addLabel={t.site.addMachine}
              head={[t.site.machine, ...(fleet.length ? [t.site.fromRegister] : []), t.site.count, t.site.hours, t.site.idle]} render={(r, set) => [
                edit ? <input key="n" className={INPUT} list="site-equipment" value={r.name} maxLength={120} onChange={(e) => set({ ...r, name: e.target.value })} /> : <span key="n">{r.name}</span>,
                ...(fleet.length ? [edit
                  ? <select key="m" className={INPUT} value={r.machineId ?? ''} data-machine-pick aria-label={t.site.fromRegister}
                      onChange={(e) => { const m = fleet.find((x) => x.id === e.target.value); set(m ? { ...r, machineId: m.id, name: `${m.code} · ${m.name}`, count: 1 } : { ...r, machineId: null }); }}>
                      <option value="">{t.site.notFromRegister}</option>{fleet.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}</select>
                  : <span key="m" className="text-2xs text-fg-2">{r.machineId ? t.site.inRegister : '—'}</span>] : []),
                r.machineId ? <span key="c" className="num text-sm" data-machine-count>1</span> : <Stepper key="c" value={r.count} onChange={(count) => set({ ...r, count })} edit={edit} max={1000} label={t.site.count} />,
                <Num key="h" value={r.hours} onChange={(hours) => set({ ...r, hours })} edit={edit} max={24} />,
                <Num key="i" value={r.idle} onChange={(idle) => set({ ...r, idle })} edit={edit} max={24} />,
              ]} />
          </Section>}
          {(sections.has('deliveries') || (c.deliveries ?? []).length > 0) && <Section icon={<PackageCheck className="size-4" />} title={t.site.sec.deliveries} count={(c.deliveries ?? []).length}>
            <DeliveriesEditor rows={c.deliveries ?? []} onChange={(deliveries) => setC({ ...c, deliveries })} edit={edit} materials={o?.materials ?? []} issueAt={(i) => issueAt(`deliveries.${i}`)} />
          </Section>}
          {sections.has('conditions') && <Section icon={<CloudSun className="size-4" />} title={t.site.sec.conditions}>
            <Conditions c={c} setC={setC} edit={edit} issueAt={issueAt} />
          </Section>}
          {sections.has('stoppages') && <Section icon={<OctagonPause className="size-4" />} title={t.site.sec.stoppages} count={c.stoppages.length}>
            <Rows edit={edit} rows={c.stoppages} onChange={(stoppages) => setC({ ...c, stoppages })} add={() => ({ cause: 'client', hours: 0 }) as DailyReportContent['stoppages'][number]} addLabel={t.site.addStoppage} issueAt={(i) => issueAt(`stoppages.${i}`)}
              head={[t.site.cause, t.site.hours, t.site.activity, t.site.note]} render={(r, set) => [
                edit ? <select key="c" className={INPUT} value={r.cause} onChange={(e) => set({ ...r, cause: e.target.value as typeof r.cause })}>{STOPPAGE_CAUSES.map((x) => <option key={x} value={x}>{t.site.causes[x]}</option>)}</select> : <span key="c">{t.site.causes[r.cause]}</span>,
                <Num key="h" value={r.hours} onChange={(hours) => set({ ...r, hours: hours ?? 0 })} edit={edit} max={24} />,
                <ActivityField key="a" value={r.activityId ?? null} onChange={(activityId) => set({ ...r, activityId })} edit={edit} acts={acts.data?.items ?? []} />,
                edit ? <input key="n" className={INPUT} value={r.note ?? ''} maxLength={1000} onChange={(e) => set({ ...r, note: e.target.value || null })} /> : <span key="n">{r.note ?? '—'}</span>,
              ]} />
          </Section>}
          {sections.has('notes') && <Section icon={<NotebookPen className="size-4" />} title={t.site.sec.notes}>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['summary', 'problems', 'tomorrow'] as const).map((k) => (
                <label key={k} className={cn('flex flex-col gap-1 text-xs font-medium text-fg-2', k === 'summary' && 'sm:col-span-2')}>{t.site.notes[k]}
                  {edit ? <textarea rows={3} maxLength={5000} value={c.notes[k] ?? ''} onChange={(e) => setC({ ...c, notes: { ...c.notes, [k]: e.target.value || null } })} className="rounded-lg border border-line-input bg-surface px-2 py-1.5 text-sm font-normal text-fg" />
                    : <p className="whitespace-pre-wrap text-sm font-normal text-fg">{c.notes[k] ?? '—'}</p>}
                </label>
              ))}
              {(edit || c.notes.problemsOwner) && <label className="flex flex-col gap-1 text-xs font-medium text-fg-2">{t.site.notes.problemsOwner}
                {edit ? <input className={INPUT} maxLength={200} value={c.notes.problemsOwner ?? ''} onChange={(e) => setC({ ...c, notes: { ...c.notes, problemsOwner: e.target.value || null } })} /> : <span className="text-sm font-normal text-fg">{c.notes.problemsOwner}</span>}
              </label>}
            </div>
          </Section>}
          {sections.has('photos') && <Section icon={<Camera className="size-4" />} title={t.site.sec.photos} count={c.photos.length}>
            {edit ? <FilesInput value={c.photos} onChange={(photos) => setC({ ...c, photos })} meta={photoMeta} onMeta={(m) => setPhotoMeta((x) => ({ ...x, [m.id]: m }))} max={12} />
              : <FileChips ids={c.photos} meta={photoMeta} href={(f) => `/api/v1/site/reports/${d.id}/photos/${f}`} />}
          </Section>}
        </div>

        <div className="flex flex-col gap-4">
          <Panel title={t.site.route}>
            {d.request ? <ApprovalTimeline steps={timeline} /> : <p className="text-sm text-fg-2">{unit && !unit.approvers.length ? t.site.noApproverYet : t.site.routeAfterSend}</p>}
          </Panel>
          <Panel title={t.site.summary}>
            <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
              <dt className="text-fg-2">{t.site.kpi.people}</dt><dd className="num">{fmt.num(summary.people)}</dd>
              <dt className="text-fg-2">{t.site.contractorPeople}</dt><dd className="num">{fmt.num(summary.contractorPeople)}</dd>
              <dt className="text-fg-2">{t.site.manHoursLabel}</dt><dd className="num">{fmt.num(summary.manHours)}</dd>
              <dt className="text-fg-2">{t.site.kpi.stoppage}</dt><dd className="num">{fmt.num(summary.stoppageHours)}</dd>
            </dl>
          </Panel>
          {extras.data && <ReportExtras reportId={d.id} content={c} extras={extras.data} lineLabel={(lid) => { const w = c.work.find((x) => x.id === lid); const it = w?.workItemId ? items.get(w.workItemId) : null; return it ? `${it.number} — ${it.title}` : w?.free?.title ?? lid; }} />}
          {(d.can.withdraw || d.can.remove || d.can.cancel || d.can.unapprove || d.can.redate || (edit && dirty)) && (
            <Panel>
              <div className="flex flex-wrap gap-2">
                {edit && dirty && <Button size="sm" variant="secondary" onClick={() => void save(false)}>{t.site.saveNow}</Button>}
                {d.can.withdraw && <Button size="sm" variant="secondary" onClick={() => setDlg('withdraw')}><Undo2 className="size-3.5" />{t.site.withdraw}</Button>}
                {d.can.redate && <Button size="sm" variant="ghost" onClick={() => setDlg('redate')}><CalendarClock className="size-3.5" />{t.site.redate}</Button>}
                {d.can.unapprove && <Button size="sm" variant="secondary" onClick={() => setDlg('unapprove')}><Undo2 className="size-3.5" />{t.site.unapprove}</Button>}
                {d.can.remove && <Button size="sm" variant="ghost" onClick={() => setDlg('remove')}><Trash2 className="size-3.5" />{t.site.remove}</Button>}
                {d.can.cancel && <Button size="sm" variant="ghost" onClick={() => setDlg('cancel')}><XCircle className="size-3.5" />{t.site.cancel}</Button>}
              </div>
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog open={dlg === 'send'} onOpenChange={(v) => setDlg(v ? 'send' : null)} title={t.site.sendConfirm} body={t.site.sendBody} confirmLabel={t.site.send} onConfirm={send} />
      <ConfirmDialog open={dlg === 'withdraw'} onOpenChange={(v) => setDlg(v ? 'withdraw' : null)} title={t.site.withdrawConfirm} confirmLabel={t.site.withdraw}
        onConfirm={() => act(() => api('POST', `/site/reports/${d.id}/withdraw`, { body: {} }), t.site.withdrawn)} />
      <ConfirmDialog open={dlg === 'remove'} onOpenChange={(v) => setDlg(v ? 'remove' : null)} title={t.site.removeConfirm} confirmLabel={t.site.remove} danger
        onConfirm={() => act(() => api('DELETE', `/site/reports/${d.id}`), t.site.removed, () => navigate(`/p/${d.projectId}`, { tab: 'daily' }))} />
      {dlg === 'cancel' && <ReasonDialog title={t.site.cancelTitle} label={t.site.reason} onClose={() => setDlg(null)} onSubmit={(reason) => act(() => api('POST', `/site/reports/${d.id}/cancel`, { body: { reason, expectedVersion: version } }), t.site.cancelled)} />}
      {dlg === 'unapprove' && <ReasonDialog title={t.site.unapproveTitle} label={t.site.reason} onClose={() => setDlg(null)} onSubmit={(reason) => act(() => api('POST', `/site/reports/${d.id}/unapprove`, { body: { reason } }), t.site.unapproved)} />}
      {dlg === 'redate' && <RedateDialog onClose={() => setDlg(null)} onSubmit={(date) => act(async () => { const v = dirty ? await save(true) : version; await api('POST', `/site/reports/${d.id}/redate`, { body: { date, expectedVersion: v } }); }, t.site.redated)} />}
      <PrintReport d={d} c={c} photoMeta={photoMeta} o={o} acts={acts.data?.items ?? []}  feed={feed} />
    </>
  );
}

/* ---------------------------------------------------------------- building blocks */

function Section({ icon, title, count, children }: { icon: ReactNode; title: string; count?: number; children: ReactNode }) {
  return <Panel title={<span className="inline-flex items-center gap-2">{title}{count ? <Badge variant="outline">{count}</Badge> : null}</span>} icon={icon}>{children}</Panel>;
}

function Num({ value, onChange, edit, max }: { value: number | null | undefined; onChange: (v: number | null) => void; edit: boolean; max: number }) {
  const { fmt } = useT();
  if (!edit) return <span className="num">{typeof value === 'number' ? fmt.num(value) : '—'}</span>;
  return <input type="number" inputMode="decimal" dir="ltr" min={0} max={max} step="any" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Math.min(max, Math.max(0, Number(e.target.value))))} className={cn(INPUT, 'num w-24 text-end')} />;
}

/* a count with large − and + (one hand, gloves); the number itself can still be typed */
function Stepper({ value, onChange, edit, max, label }: { value: number | null | undefined; onChange: (v: number) => void; edit: boolean; max: number; label: string }) {
  const { t, fmt } = useT();
  const v = typeof value === 'number' ? value : 0;
  if (!edit) return <span className="num">{fmt.num(v)}</span>;
  const btn = 'grid size-11 sm:size-8 shrink-0 place-items-center rounded-lg border border-line-input bg-surface text-fg hover:bg-surface-2 disabled:opacity-40';
  return (
    <div className="flex items-center gap-1" data-stepper>
      <button type="button" className={btn} aria-label={`${t.site.less} ${label}`} disabled={v <= 0} onClick={() => onChange(Math.max(0, v - 1))}><Minus className="size-4" /></button>
      <input type="number" inputMode="numeric" dir="ltr" min={0} max={max} aria-label={label} value={v} onChange={(e) => onChange(Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))))} className={cn(INPUT, 'num w-16 text-center')} />
      <button type="button" className={btn} aria-label={`${t.site.more} ${label}`} disabled={v >= max} onClick={() => onChange(Math.min(max, v + 1))}><Plus className="size-4" /></button>
    </div>
  );
}

/* site S-3a: a crew saved by the reporter (foreman, helpers, kind), per unit, in the member's own settings */
interface Crew { name: string; kind: WorkLine['kind']; foreman: string | null; helpers: string[] }
/* S-3d-1 (ADR-093): the project's locations, the parts of each work and the tag register */
interface MeasureSetup {
  locations: { id: string; parentId: string | null; code: string; name: string; kind: string; seq: number; active: boolean }[];
  items: { id: string; trackedBy: 'quantity' | 'location' | 'tag' | 'tag+location'; components: { id: string; code: string; name: string; holdPoint: boolean; active: boolean }[] }[];
  tags: { id: string; tag: string; workItemId: string; locationId: string | null }[];
  /* WF-1: the cells of the released work packages (a suspended one to warn) */
  packages?: { code: string; title: string; suspended: boolean; workItemId: string; componentId: string | null; places: { id: string; code: string }[] }[];
}
function useMeasurement(projectId: string | null): MeasureSetup | null {
  const r = useResource((signal) => projectId ? api<MeasureSetup>('GET', `/site/projects/${projectId}/measurement`, { signal, quiet: true }).catch(() => null) : Promise.resolve(null), [projectId]);
  return r.data ?? null;
}

/* the keys of a keyed work line: which part, and the tags or places done. The count is never typed: it comes from the
   tags listed (a range expands) or the places picked. */
function MeasureKeys({ line, onChange, edit, setup, itemId }: { line: WorkLine; onChange: (w: WorkLine) => void; edit: boolean; setup: MeasureSetup; itemId: string }) {
  const { t, fmt } = useT();
  const item = setup.items.find((m) => m.id === itemId)!;
  const parts = item.components.filter((c) => c.active || c.id === line.componentId);
  const byTag = item.trackedBy === 'tag' || item.trackedBy === 'tag+location';
  const [text, setText] = useState((line.tags ?? []).join(', '));
  const register = useMemo(() => new Set(setup.tags.filter((x) => x.workItemId === itemId).map((x) => x.tag)), [setup.tags, itemId]);
  const listed = useMemo(() => [...new Set((line.tags ?? []).flatMap((x) => expandTagRange(x)))], [line.tags]);
  const unknown = listed.filter((x) => !register.has(x));
  const places = setup.locations.filter((l) => l.active);
  const leaves = places.filter((l) => !places.some((c) => c.parentId === l.id));
  const groups = places.filter((l) => places.some((c) => c.parentId === l.id));
  const picked = new Set(line.locationIds ?? []);
  const toggle = (ids: string[], on: boolean) => { const n = new Set(picked); for (const x of ids) { if (on) n.add(x); else n.delete(x); } onChange({ ...line, locationIds: [...n] }); };
  const part = parts.find((c) => c.id === line.componentId);
  /* WF-1: the released packages of this work (and part) are offered first; a tap adds their cells; a cell of a suspended
     package is warned (the package's readiness was lost after its release) */
  const pkgs = (setup.packages ?? []).filter((g) => g.workItemId === itemId && (!g.componentId || !line.componentId || g.componentId === line.componentId));
  const chosen = new Set(byTag ? listed : [...picked]);
  const stopped = pkgs.filter((g) => g.suspended && g.places.some((x) => chosen.has(byTag ? x.code : x.id))).map((g) => g.code);
  const take = (g: (typeof pkgs)[number]) => {
    if (byTag) { const tags = [...new Set([...(line.tags ?? []), ...g.places.map((x) => x.code)])].slice(0, 500); setText(tags.join(', ')); onChange({ ...line, tags }); }
    else toggle(g.places.map((x) => x.id), true);
  };
  return (
    <div className="flex flex-col gap-2 text-xs text-fg-2 sm:col-span-2 lg:col-span-4" data-measure-keys>
      <label className="flex flex-col gap-1">{t.site.part}
        {edit ? (
          <select className={INPUT} value={line.componentId ?? ''} onChange={(e) => onChange({ ...line, componentId: e.target.value || null })} data-component>
            <option value="">{t.site.pickPart}</option>
            {parts.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}{c.holdPoint ? ` (${t.site.holdPoint})` : ''}</option>)}
          </select>
        ) : <span className="text-sm text-fg">{part ? `${part.code} — ${part.name}` : '—'}</span>}
      </label>
      {pkgs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1" data-report-packages>
          <span>{t.site.fromPackages}</span>
          {pkgs.map((g) => (
            <Button key={`${g.code}|${g.componentId ?? '-'}`} size="sm" variant={g.suspended ? 'ghost' : 'secondary'} disabled={!edit || g.suspended} onClick={() => take(g)} data-report-package={g.code} title={g.title}>
              <bdi dir="ltr">{g.code}</bdi> · {fmt.num(g.places.length)}{g.suspended ? ` · ${t.site.packageSuspended}` : ''}
            </Button>))}
        </div>
      )}
      {stopped.length > 0 && <p role="alert" className="text-2xs text-danger" data-suspended-cells>{fill(t.site.suspendedCells, { p: stopped.join('، ') })}</p>}
      {byTag ? (
        <label className="flex flex-col gap-1">{t.site.tagsDone}
          {edit ? <input className={INPUT} dir="ltr" value={text} maxLength={4000} data-tags
            onChange={(e) => setText(e.target.value)}
            onBlur={() => onChange({ ...line, tags: text.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 500) })} />
            : <span className="text-sm text-fg" dir="ltr">{(line.tags ?? []).join(', ') || '—'}</span>}
          <span className={cn('text-2xs', unknown.length ? 'text-danger' : 'text-fg-3')} data-tag-count>
            {fill(t.site.tagsCount, { n: fmt.num(listed.length - unknown.length) })}{unknown.length > 0 && ` · ${fill(t.site.tagsUnknown, { list: unknown.slice(0, 8).join(', ') })}`}
          </span>
        </label>
      ) : (
        <div className="flex flex-col gap-1">
          <span>{t.site.placesDone} · <b className="text-fg" data-place-count>{fill(t.site.placesCount, { n: fmt.num(picked.size) })}</b></span>
          {(groups.length ? groups : [null]).map((g) => {
            const kids = leaves.filter((l) => (g ? l.parentId === g.id : true));
            if (!kids.length) return null;
            const all = kids.every((k) => picked.has(k.id));
            return (
              <div key={g?.id ?? 'all'} className="flex flex-wrap items-center gap-1">
                {g && edit && <Button size="sm" variant={all ? 'primary' : 'secondary'} onClick={() => toggle(kids.map((k) => k.id), !all)} data-place-group={g.code}>{fill(t.site.wholeGroup, { g: g.name })}</Button>}
                {g && !edit && <span className="text-fg-3">{g.name}:</span>}
                {kids.map((k) => (
                  <button key={k.id} type="button" disabled={!edit} aria-pressed={picked.has(k.id)} onClick={() => toggle([k.id], !picked.has(k.id))} data-place={k.code}
                    className={cn('min-w-11 rounded-md border px-2 py-1.5 text-xs tabular-nums transition-colors sm:py-1', picked.has(k.id) ? 'border-accent bg-accent/20 font-medium text-fg' : 'border-line text-fg hover:border-fg-3', !edit && !picked.has(k.id) && 'hidden')}>{k.code}</button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function useCrews(unitId: string) {
  const key = `site.crews.${unitId}`;
  const r = useResource((signal) => api<{ value: Crew[] | null }>('GET', `/company-core/me/settings/${key}`, { signal, quiet: true }).catch(() => ({ value: null })), [key]);
  const save = async (crews: Crew[]) => { await api('PUT', `/company-core/me/settings/${key}`, { body: { value: crews.slice(0, 30) }, quiet: true }); r.reload(); };
  return { crews: r.data?.value ?? [], save };
}

function PersonField({ value, onChange, edit, names }: { value: string | null | undefined; onChange: (v: string) => void; edit: boolean; names: Record<string, string | null> }) {
  const { t } = useT();
  const people = usePeopleList();
  const list = people.data?.items ?? [];
  const nameOf = (v: string) => (UUID.test(v) ? names[v] ?? list.find((p) => p.userId === v)?.displayName ?? '—' : v);
  if (!edit) return <span>{value ? nameOf(value) : '—'}</span>;
  const member = !!value && UUID.test(value);
  return (
    <div className="flex gap-1">
      <select className={cn(INPUT, !member && 'w-28 shrink-0')} value={member ? value! : value ? '__other' : ''} onChange={(e) => onChange(e.target.value === '__other' ? ' ' : e.target.value)}>
        <option value="">{t.forms.person.pick}</option>{list.map((p) => <option key={p.userId} value={p.userId}>{p.displayName ?? p.userId.slice(0, 8)}</option>)}<option value="__other">{t.site.byName}</option>
      </select>
      {!member && value !== undefined && value !== null && value !== '' && <input className={INPUT} value={value.trimStart()} maxLength={200} placeholder={t.forms.person.name} onChange={(e) => onChange(e.target.value || ' ')} />}
    </div>
  );
}

function ActivityField({ value, onChange, edit, acts }: { value: string | null; onChange: (v: string | null) => void; edit: boolean; acts: Activity[] }) {
  const a = acts.find((x) => x.id === value);
  if (!edit) return <span>{a ? `${a.code} — ${a.name}` : '—'}</span>;
  if (!acts.length) return <span className="text-2xs text-fg-3">—</span>;
  return <select className={INPUT} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}><option value="">—</option>{acts.map((x) => <option key={x.id} value={x.id}>{x.code} — {x.name}</option>)}</select>;
}

function Rows<R>({ rows, onChange, add, addLabel, head, render, edit, issueAt }: {
  rows: R[]; onChange: (r: R[]) => void; add: () => R; addLabel: string; head: string[]; render: (r: R, set: (r: R) => void) => ReactNode[]; edit: boolean; issueAt?: (i: number) => string[];
}) {
  const { t } = useT();
  if (!edit && !rows.length) return <p className="text-sm text-fg-3">—</p>;
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full text-sm">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-1.5 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium">{head.map((h) => <th key={h}>{h}</th>)}{edit && <th className="w-8" />}</tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const bad = issueAt?.(i) ?? [];
              return (
                <tr key={i} className={cn('[&>td]:px-1.5 [&>td]:py-1 align-top', bad.length && 'bg-danger/5')}>
                  {render(r, (x) => onChange(rows.map((y, j) => (j === i ? x : y)))).map((cell, k) => <td key={k}>{cell}{k === 0 && bad.length > 0 && <p className="text-2xs text-danger">{bad.join(' · ')}</p>}</td>)}
                  {edit && <td><Button size="icon-sm" variant="ghost" aria-label={t.site.removeRow} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {edit && <Button size="sm" variant="ghost" className="self-start" onClick={() => onChange([...rows, add()])}><Plus className="size-3.5" />{addLabel}</Button>}
    </div>
  );
}

/* works done (legacy drWkCard): a crew of ours, a subcontractor or staff; a work of the list or one outside it */
function WorkSection({ c, setC, edit, o, items, remaining, acts, names, issueAt, date, unitId, recent, feed }: {
  c: DailyReportContent; setC: (c: DailyReportContent) => void; edit: boolean; o: SiteOverview | undefined; items: Map<string, SiteWorkItem>; remaining: Record<string, number>;
  acts: Activity[]; names: Record<string, string | null>; issueAt: (p: string) => string[]; date: string; unitId: string; recent: Record<string, (number | null)[]>; feed: DayFeed | null;
}) {
  const { t, fmt } = useT();
  const toast = useToast();
  const { crews, save: saveCrews } = useCrews(unitId);
  const measure = useMeasurement(o?.project.id ?? null);
  const repeated = new Set(repeatedQuantities(c.work, recent));
  const today = edit ? todaysActivities(acts, date).slice(0, 12) : [];
  /* a work row from one of today's activities: its work item if the list has one, else a work outside the list linked to it */
  const addFromActivity = (a: Activity) => {
    const it = (o?.items ?? []).find((x) => x.active && x.activityId === a.id);
    const row: WorkLine = it ? { id: rid(), kind: 'crew', helpers: [], workItemId: it.id } : { id: rid(), kind: 'crew', helpers: [], workItemId: null, free: { title: a.name, unit: '', activityId: a.id } };
    setC({ ...c, work: [...c.work, row] });
    if (a.ready === false) toast(fill(t.site.blockedWarn, { a: a.code, b: (a.blockedBy ?? []).join('، ') }), 'danger');
  };
  const addCrew = (k: Crew) => setC({ ...c, work: [...c.work, { id: rid(), kind: k.kind, foreman: k.foreman, helpers: [...k.helpers] }] });
  const keepCrew = async (w: WorkLine) => {
    const name = (w.foreman && (UUID.test(w.foreman) ? names[w.foreman] : w.foreman)) || t.site.kinds[w.kind];
    await saveCrews([{ name: name.trim(), kind: w.kind, foreman: w.foreman ?? null, helpers: w.helpers ?? [] }, ...crews.filter((x) => x.name !== name.trim())]);
    toast(fill(t.site.crewSaved, { n: name.trim() }));
  };
  const set = (i: number, w: WorkLine) => setC({ ...c, work: c.work.map((x, j) => (j === i ? w : x)) });
  const list = (o?.items ?? []).filter((i) => i.active);
  /* what is left after this report too (live) */
  const usedHere = (id: string, except: number) => c.work.reduce((x, w, j) => x + (j !== except && w.workItemId === id && typeof w.quantity === 'number' ? w.quantity : 0), 0);
  if (!edit && !c.work.length) return <p className="text-sm text-fg-3">—</p>;
  return (
    <div className="flex flex-col gap-3">
      {edit && today.length > 0 && (
        <div className="rounded-lg border border-line bg-surface-2/40 p-2" data-today>
          <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-fg-2"><Zap className="size-3.5" />{t.site.todayActs}</p>
          <div className="flex flex-wrap gap-1.5">{today.map((a) => (
            <button key={a.id} type="button" onClick={() => addFromActivity(a)} data-today-act={a.code}
              className={cn('inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm', a.ready === false ? 'border-warning/50 bg-[var(--warning-soft)] text-fg' : 'border-line bg-surface hover:border-accent')}>
              <span dir="ltr" className="num text-xs text-fg-2">{a.code}</span><span className="max-w-[12rem] truncate">{a.name}</span>
              {a.ready === false && <span className="inline-flex items-center gap-0.5 text-2xs text-warning" data-blocked><Lock className="size-3" />{t.site.blocked}</span>}
            </button>))}</div>
        </div>
      )}
      {edit && crews.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" data-crews>
          <span className="text-xs text-fg-2">{t.site.crews}</span>
          {crews.map((k) => <button key={k.name} type="button" onClick={() => addCrew(k)} className="inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-sm hover:border-accent" data-crew={k.name}><Bookmark className="size-3.5" />{k.name}<span className="num text-2xs text-fg-2">({fmt.num(1 + k.helpers.length)})</span></button>)}
        </div>
      )}
      {c.work.map((w, i) => {
        const it = w.workItemId ? items.get(w.workItemId) : null;
        const lump = !!it && it.quantity === null;
        const left = it && it.quantity !== null ? Math.max(0, (remaining[it.id] ?? it.quantity) - usedHere(it.id, i)) : null;
        const bad = issueAt(`work.${i}`);
        return (
          <div key={w.id} className={cn('rounded-lg border p-3', bad.length ? 'border-danger/60' : 'border-line')}>
            <div className="flex flex-wrap items-center gap-2">
              {edit ? <Segmented ariaLabel={t.site.kind} value={w.kind} onChange={(kind) => set(i, { ...w, kind })} options={(['crew', 'subcontract', 'staff'] as const).map((k) => ({ value: k, label: t.site.kinds[k] }))} />
                : <Badge variant="outline">{t.site.kinds[w.kind]}</Badge>}
              {edit && <div className="ms-auto flex gap-1">
                {w.kind !== 'subcontract' && (w.foreman || (w.helpers ?? []).length > 0) && <Button size="icon-sm" variant="ghost" aria-label={t.site.saveCrew} onClick={() => void keepCrew(w)} data-save-crew><Bookmark className="size-3.5" /></Button>}
                <Button size="icon-sm" variant="ghost" aria-label={t.site.duplicate} onClick={() => setC({ ...c, work: [...c.work.slice(0, i + 1), { ...w, id: rid(), quantity: null, done: false }, ...c.work.slice(i + 1)] })}><Copy className="size-3.5" /></Button>
                <Button size="icon-sm" variant="ghost" aria-label={t.site.removeRow} onClick={() => setC({ ...c, work: c.work.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></Button>
              </div>}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="flex flex-col gap-1 text-xs text-fg-2 sm:col-span-2">{t.site.work}
                {edit ? (
                  <select className={INPUT} value={w.workItemId ?? (w.free ? '__free' : '')} onChange={(e) => { const v = e.target.value; set(i, v === '__free' ? { ...w, workItemId: null, free: w.free ?? { title: '', unit: '' } } : { ...w, workItemId: v || null, free: null, ...((measure?.items.find((m) => m.id === v)?.trackedBy ?? 'quantity') !== 'quantity' ? { quantity: undefined, done: undefined } : {}) }); }}>
                    <option value="">{t.site.pickWork}</option>
                    {list.map((x) => <option key={x.id} value={x.id}>{x.number} — {x.title} ({x.unit})</option>)}
                    <option value="__free">{t.site.freeWork}</option>
                  </select>
                ) : <span className="text-sm text-fg">{it ? `${it.number} — ${it.title}` : w.free?.title ?? '—'}{!it && w.free && <Badge className="ms-2" tone="warning">{t.site.needsPrice}</Badge>}</span>}
              </label>
              {w.free && edit && <>
                <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.workTitle}<input className={INPUT} value={w.free.title} maxLength={300} onChange={(e) => set(i, { ...w, free: { ...w.free!, title: e.target.value } })} /></label>
                <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.measure}<input className={INPUT} value={w.free.unit} maxLength={20} onChange={(e) => set(i, { ...w, free: { ...w.free!, unit: e.target.value } })} /></label>
                {acts.length > 0 && <label className="flex flex-col gap-1 text-xs text-fg-2 sm:col-span-2">{t.site.activity}<ActivityField value={w.free.activityId ?? null} onChange={(activityId) => set(i, { ...w, free: { ...w.free!, activityId } })} edit acts={acts} /></label>}
              </>}
              {it && measure && (measure.items.find((m) => m.id === it.id)?.trackedBy ?? 'quantity') !== 'quantity'
                ? <MeasureKeys line={w} onChange={(x) => set(i, x)} edit={edit} setup={measure} itemId={it.id} />
                : <label className="flex flex-col gap-1 text-xs text-fg-2">{lump ? t.site.doneToday : `${t.site.quantity}${it ? ` (${it.unit})` : w.free?.unit ? ` (${w.free.unit})` : ''}`}
                {lump ? (edit ? <span className="flex h-8 items-center"><Checkbox checked={!!w.done} onCheckedChange={(v) => set(i, { ...w, done: v === true })} /></span> : <span>{w.done ? '✓' : '—'}</span>)
                  : <Num value={w.quantity} onChange={(quantity) => set(i, { ...w, quantity })} edit={edit} max={1e12} />}
                {left !== null && edit && <span className={cn('text-2xs', typeof w.quantity === 'number' && w.quantity > left ? 'text-danger' : 'text-fg-3')}>{fill(t.site.leftN, { n: fmt.num(left) })}</span>}
                {edit && it && repeated.has(it.id) && <span className="text-2xs text-warning" data-repeat>{t.site.repeatWarn}</span>}
              </label>}
              <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.hours}<Num value={w.hours} onChange={(hours) => set(i, { ...w, hours })} edit={edit} max={24} /></label>
              {w.kind === 'subcontract' ? <>
                <SubcontractFields w={w} set={(x) => set(i, x)} edit={edit} feed={feed} />
                {!w.contractId && <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.subcontractor}{edit ? <input className={INPUT} value={w.subcontractor ?? ''} maxLength={200} onChange={(e) => set(i, { ...w, subcontractor: e.target.value || null })} /> : <span className="text-sm text-fg">{w.subcontractor ?? '—'}</span>}</label>}
                <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.peopleCount}<Stepper value={w.people ?? 0} onChange={(people) => set(i, { ...w, people })} edit={edit} max={5000} label={t.site.peopleCount} /></label>
              </> : <>
                <label className="flex flex-col gap-1 text-xs text-fg-2">{w.kind === 'staff' ? t.site.doneBy : t.site.foreman}<PersonField value={w.foreman ?? null} onChange={(foreman) => set(i, { ...w, foreman })} edit={edit} names={names} /></label>
                {w.kind === 'crew' && <label className="flex flex-col gap-1 text-xs text-fg-2 sm:col-span-2">{t.site.helpers}
                  <Helpers value={w.helpers ?? []} onChange={(helpers) => set(i, { ...w, helpers })} edit={edit} names={names} /></label>}
              </>}
              {!(it && ['location', 'tag+location'].includes(measure?.items.find((m) => m.id === it.id)?.trackedBy ?? '')) && <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.location}{edit ? <input className={INPUT} value={w.location ?? ''} maxLength={200} onChange={(e) => set(i, { ...w, location: e.target.value || null })} /> : <span className="text-sm text-fg">{w.location ?? '—'}</span>}</label>}
              <label className="flex flex-col gap-1 text-xs text-fg-2 sm:col-span-2 lg:col-span-3">{t.site.note}{edit ? <input className={INPUT} value={w.note ?? ''} maxLength={1000} onChange={(e) => set(i, { ...w, note: e.target.value || null })} /> : <span className="text-sm text-fg">{w.note ?? '—'}</span>}</label>
            </div>
            {bad.length > 0 && <p className="mt-2 text-xs text-danger">{bad.join(' · ')}</p>}
          </div>
        );
      })}
      {edit && <Button size="sm" variant="ghost" className="self-start" onClick={() => setC({ ...c, work: [...c.work, { id: rid(), kind: 'crew', helpers: [] }] })}><Plus className="size-3.5" />{t.site.addWorkRow}</Button>}
    </div>
  );
}

function Helpers({ value, onChange, edit, names }: { value: string[]; onChange: (v: string[]) => void; edit: boolean; names: Record<string, string | null> }) {
  const { t } = useT();
  const people = usePeopleList();
  const [draft, setDraft] = useState('');
  const nameOf = (v: string) => (UUID.test(v) ? names[v] ?? people.data?.items.find((p) => p.userId === v)?.displayName ?? '—' : v);
  if (!edit) return <span className="text-sm text-fg">{value.map(nameOf).join('، ') || '—'}</span>;
  const addOne = (v: string) => { const x = v.trim(); if (x && !value.includes(x) && value.length < 60) onChange([...value, x]); setDraft(''); };
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line-input bg-surface px-1.5 py-1">
      {value.map((h) => <span key={h} className="inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 text-xs">{nameOf(h)}<button type="button" aria-label={t.site.removeRow} onClick={() => onChange(value.filter((x) => x !== h))}>×</button></span>)}
      <select className="h-6 rounded border-0 bg-transparent text-xs" value="" onChange={(e) => e.target.value && addOne(e.target.value)} aria-label={t.site.helpers}>
        <option value="">{t.forms.person.pick}</option>{(people.data?.items ?? []).filter((p) => !value.includes(p.userId)).map((p) => <option key={p.userId} value={p.userId}>{p.displayName}</option>)}
      </select>
      <input className="h-6 min-w-[90px] flex-1 border-0 bg-transparent text-xs outline-none" placeholder={t.site.helperName} value={draft} maxLength={200}
        onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOne(draft); } }} onBlur={() => draft && addOne(draft)} />
    </div>
  );
}

/* activities finished today (legacy drPlainSec: the next 30 days by default, all on request) */
function CompletedSection({ c, setC, edit, acts, date }: { c: DailyReportContent; setC: (c: DailyReportContent) => void; edit: boolean; acts: Activity[]; date: string }) {
  const { t } = useT();
  const [all, setAll] = useState(false);
  const horizon = new Date(Date.parse(`${date}T12:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  if (!edit) return c.completed.length ? <ul className="list-disc ps-5 text-sm">{c.completed.map((id) => { const a = acts.find((x) => x.id === id); return <li key={id}>{a ? `${a.code} — ${a.name}` : id.slice(0, 8)}</li>; })}</ul> : <p className="text-sm text-fg-3">—</p>;
  const shown = acts.filter((a) => all || c.completed.includes(a.id) || (a.progress < 100 && (!a.start || a.start <= horizon)));
  return (
    <div className="flex flex-col gap-2">
      <div className="max-h-56 overflow-y-auto rounded-md border border-line p-2">
        {shown.length === 0 ? <p className="text-sm text-fg-3">{t.site.noActivities}</p> : shown.map((a) => (
          <label key={a.id} className="flex items-center gap-2 py-0.5 text-sm"><Checkbox checked={c.completed.includes(a.id)} onCheckedChange={(v) => setC({ ...c, completed: v === true ? [...c.completed, a.id] : c.completed.filter((x) => x !== a.id) })} />
            <span dir="ltr" className="num text-xs text-fg-2">{a.code}</span><span className="flex-1">{a.name}</span>{a.progress > 0 && <span className="num text-2xs text-fg-3">{a.progress}%</span>}</label>
        ))}
      </div>
      <label className="flex items-center gap-2 text-xs text-fg-2"><Checkbox checked={all} onCheckedChange={(v) => setAll(v === true)} />{t.site.allActivities}</label>
    </div>
  );
}

function Conditions({ c, setC, edit, issueAt }: { c: DailyReportContent; setC: (c: DailyReportContent) => void; edit: boolean; issueAt: (p: string) => string[] }) {
  const { t } = useT();
  const k = c.conditions;
  const set = (p: Partial<DailyReportContent['conditions']>) => setC({ ...c, conditions: { ...k, ...p } });
  const n = (key: keyof DailyReportContent['conditions'], label: string, max: number, min = 0) => (
    <label key={key} className="flex flex-col gap-1 text-xs text-fg-2">{label}
      {edit ? <input type="number" dir="ltr" min={min} max={max} step="any" className={cn(INPUT, 'num')} value={(k[key] as number | null | undefined) ?? ''} onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) } as never)} />
        : <span className="num text-sm text-fg">{typeof k[key] === 'number' ? String(k[key]) : '—'}</span>}
      {issueAt(`conditions.${key}`).map((x) => <span key={x} className="text-2xs text-danger">{x}</span>)}
    </label>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <label className="flex flex-col gap-1 text-xs text-fg-2">{t.site.weather}
        {edit ? <select className={INPUT} value={k.weather ?? ''} onChange={(e) => set({ weather: (e.target.value || null) as never })}><option value="">—</option>{WEATHER.map((w) => <option key={w} value={w}>{t.site.weathers[w]}</option>)}</select>
          : <span className="text-sm text-fg">{k.weather ? t.site.weathers[k.weather] : '—'}</span>}
      </label>
      {n('tMax', t.site.tMax, 70, -60)}{n('tMin', t.site.tMin, 70, -60)}{n('incidents', t.site.incidents, 1000)}{n('nearMiss', t.site.nearMissL, 1000)}{n('lti', t.site.lti, 1000)}
      <label className="flex items-center gap-2 text-sm">{edit ? <Checkbox checked={!!k.toolbox} onCheckedChange={(v) => set({ toolbox: v === true })} /> : <span>{k.toolbox ? '✓' : '—'}</span>}{t.site.toolbox}</label>
      {k.toolbox && n('toolboxPeople', t.site.toolboxPeople, 5000)}
      {n('inspections', t.site.inspections, 1000)}{n('unsafeSeen', t.site.unsafeSeen, 1000)}{n('unsafeFixed', t.site.unsafeFixed, 1000)}{n('trainingHours', t.site.trainingHours, 10000)}
      <label className="flex flex-col gap-1 text-xs text-fg-2 sm:col-span-3 lg:col-span-4">{t.site.safetyNote}
        {edit ? <input className={INPUT} value={k.note ?? ''} maxLength={2000} onChange={(e) => set({ note: e.target.value || null })} /> : <span className="text-sm text-fg">{k.note ?? '—'}</span>}
      </label>
    </div>
  );
}

function ReasonDialog({ title, label, onClose, onSubmit }: { title: string; label: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const { t } = useT();
  return <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={title} submitLabel={t.common.save} canSubmit={reason.trim().length >= 3} onSubmit={() => onSubmit(reason.trim())}>
    <TextField label={label} value={reason} onChange={setReason} maxLength={1000} autoFocus />
  </FormDialog>;
}

function RedateDialog({ onClose, onSubmit }: { onClose: () => void; onSubmit: (date: string) => Promise<void> }) {
  const { t } = useT();
  const [date, setDate] = useState(todayIso());
  return <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={t.site.redate} submitLabel={t.common.save} canSubmit={!!date && date <= todayIso()} onSubmit={() => onSubmit(date)}>
    <TextField label={t.site.date} type="date" dir="ltr" value={date} onChange={setDate} />
  </FormDialog>;
}

/* ---------------------------------------------------------------- print */

function PrintReport({ d, c, photoMeta, o, acts, feed }: { d: Detail; c: DailyReportContent; photoMeta: Record<string, FileMeta>; o: SiteOverview | undefined; acts: Activity[]; feed: DayFeed | null }) {
  const { t, fmt } = useT();
  const items = new Map((o?.items ?? []).map((i) => [i.id, i]));
  const s = reportSummary(c);
  const nm = (v: string | null | undefined) => (v ? (UUID.test(v) ? d.names[v] ?? '—' : v) : '—');
  const approval = d.request?.history.filter((h) => h.action === 'approve').pop();
  const entityId = useProjects().data?.items.find((p) => p.id === o?.project.id)?.legalEntityId ?? null;
  const th = '[&>th]:border [&>th]:border-black [&>th]:px-1 [&>th]:py-0.5 [&>th]:text-start';
  const td = '[&>td]:border [&>td]:border-black [&>td]:px-1 [&>td]:py-0.5';
  /* F-020: the status columns of each work of the list: today, cumulative, total, percent */
  const status = new Map(workStatus(c.work, items as Map<string, SiteWorkItem>, d.approvedBefore ?? {}).map((x) => [x.workItemId, x]));
  const N = t.site.nature;
  const subLine = (w: WorkLine) => { const k = feed?.subcontracts.find((x) => x.id === w.contractId); const l = k?.items.find((i) => i.code === w.contractItem); return l ? { k, l } : null; };
  return (
    <PrintDocument title={t.site.printTitle} subtitle={<>{o?.project.code} — {o?.project.name}<br />{d.unitName}</>} entityId={entityId} reference={d.number}
      meta={[{ label: t.site.number, value: d.number, ltr: true }, { label: t.site.date, value: fmt.date(d.date) }, { label: t.site.status, value: t.site.statuses[d.status] }]}>
      <p className="py-1">{t.site.kpi.people}: {fmt.num(s.people)}{fmt.sep}{t.site.manHoursLabel}: {fmt.num(s.manHours)}{fmt.sep}{t.site.kpi.stoppage}: {fmt.num(s.stoppageHours)}{fmt.sep}{t.site.weather}: {c.conditions.weather ? t.site.weathers[c.conditions.weather] : '—'}</p>
      {c.work.length > 0 && <><h3 className="mt-2 font-bold">{t.site.sec.work}</h3>
        <table className="w-full border-collapse" data-print-work><thead><tr className={th}><th>#</th><th>{t.site.work}</th><th>{N.today}</th><th>{N.cumulative}</th><th>{N.total}</th><th>{N.pct}</th><th>{t.site.kind}</th><th>{t.site.foreman}</th><th>{t.site.hours}</th></tr></thead>
          <tbody>{c.work.map((w, i) => { const it = w.workItemId ? items.get(w.workItemId) : null; const st = it ? status.get(it.id) : null; const sl = subLine(w); return (
            <tr key={w.id} className={td} data-print-row={it?.number ?? sl?.l.code ?? i}><td>{fmt.num(i + 1)}</td><td>{it ? `${it.number} — ${it.title}` : sl ? `${sl.k!.code} / ${sl.l.code} — ${sl.l.description}` : w.free?.title}</td>
              <td>{it?.quantity === null ? (w.done ? '✓' : '—') : `${w.quantity ?? '—'} ${it?.unit ?? sl?.l.unit ?? w.free?.unit ?? ''}`}</td>
              <td className="num">{st ? fmt.qty(st.cumulative) : sl ? fmt.qty(Number(sl.l.doneBefore) + (w.quantity ?? 0)) : '—'}</td><td className="num">{st ? fmt.qty(st.total) : sl ? fmt.qty(Number(sl.l.quantity)) : '—'}</td>
              <td className="num" data-print-pct={it?.number ?? sl?.l.code ?? i}>{st ? `${fmt.qty(st.percent)}٪` : sl && Number(sl.l.quantity) > 0 ? `${fmt.qty(Math.round(((Number(sl.l.doneBefore) + (w.quantity ?? 0)) / Number(sl.l.quantity)) * 10000) / 100)}٪` : '—'}</td>
              <td>{t.site.kinds[w.kind]}</td><td>{w.kind === 'subcontract' ? `${w.subcontractor ?? ''} (${w.people ?? 0})` : [nm(w.foreman), ...(w.helpers ?? []).map(nm)].join('، ')}</td><td>{w.hours ?? '—'}</td></tr>); })}</tbody></table></>}
      {(c.piecework ?? []).length > 0 && <p className="mt-1" data-print-piecework><b>{t.site.sec.piecework}:</b> {(c.piecework ?? []).map((k) => `${nm(k.person)}: ${k.work}${k.quantity ? ` (${k.quantity} ${k.unit ?? ''})` : ''}`).join('؛ ')}</p>}
      {(c.stages ?? []).length > 0 && <p className="mt-1" data-print-stages><b>{t.site.sec.stages}:</b> {(c.stages ?? []).map((x) => { const a = feed?.staged.find((y) => y.id === x.activityId); return `${a ? a.code : ''} ${x.step}${x.note ? ` (${x.note})` : ''}`; }).join('؛ ')}</p>}
      {(feed?.quality.length ?? 0) > 0 && <p className="mt-1"><b>{t.site.sec.quality}:</b> {feed!.quality.map((x) => `${x.ref ?? ''} ${x.title}`).join('؛ ')}</p>}
      {(feed?.letters.length ?? 0) > 0 && <p className="mt-1"><b>{t.site.sec.letters}:</b> {feed!.letters.map((x) => `${x.direction === 'out' ? N.out : N.in} ${x.number ?? ''} ${x.subject}`).join('؛ ')}</p>}
      {feed && feed.procurement.orders.length + feed.procurement.receipts.length > 0 && <p className="mt-1"><b>{t.site.sec.procurement}:</b> {[...feed.procurement.orders.map((x) => `${x.ref ?? ''} ${x.title}`), ...feed.procurement.receipts.map((x) => `${N.received} ${x.ref ?? ''}`)].join('؛ ')}</p>}
      {c.completed.length > 0 && <p className="mt-2"><b>{t.site.sec.completed}:</b> {c.completed.map((id) => acts.find((a) => a.id === id)?.code ?? id.slice(0, 8)).join('، ')}</p>}
      {(c.attendance.length > 0 || c.office.length > 0) && <p className="mt-2"><b>{t.site.sec.attendance}:</b> {[...c.attendance.map((a) => nm(a.person)), ...c.office.map((x) => `${nm(x.person)} (${t.site.office[x.status]})`)].join('، ')}</p>}
      {c.equipment.length > 0 && <p className="mt-1"><b>{t.site.sec.equipment}:</b> {c.equipment.map((e) => `${e.name} × ${e.count}${e.hours ? ` (${e.hours} h)` : ''}`).join('، ')}</p>}
      {(c.deliveries ?? []).length > 0 && <p className="mt-1"><b>{t.site.sec.deliveries}:</b> {(c.deliveries ?? []).map((x) => { const m = o?.materials.find((y) => y.id === x.materialId); return `${m ? m.name : x.name ?? ''} ${x.quantity} ${m?.unit ?? x.unit ?? ''}${x.waybill ? ` (${x.waybill})` : ''}`; }).join('، ')}</p>}
      {c.stoppages.length > 0 && <p className="mt-1"><b>{t.site.sec.stoppages}:</b> {c.stoppages.map((x) => `${t.site.causes[x.cause]} ${x.hours} h${x.note ? ` — ${x.note}` : ''}`).join('؛ ')}</p>}
      <p className="mt-1"><b>{t.site.sec.conditions}:</b> {t.site.incidents} {c.conditions.incidents ?? 0} · {t.site.nearMissL} {c.conditions.nearMiss ?? 0} · {t.site.lti} {c.conditions.lti ?? 0}{c.conditions.toolbox ? ` · ${t.site.toolbox} (${c.conditions.toolboxPeople ?? 0})` : ''}</p>
      {c.notes.summary && <p className="mt-1 whitespace-pre-wrap"><b>{t.site.notes.summary}:</b> {c.notes.summary}</p>}
      {c.notes.problems && <p className="mt-1 whitespace-pre-wrap"><b>{t.site.notes.problems}:</b> {c.notes.problems}</p>}
      {c.notes.tomorrow && <p className="mt-1 whitespace-pre-wrap"><b>{t.site.notes.tomorrow}:</b> {c.notes.tomorrow}</p>}
      <PrintSignatures boxes={[
        { key: 'author', title: t.site.author, name: d.submittedAt ? nm(d.author) : '', date: d.submittedAt ? fmt.dateTime(d.submittedAt) : '' },
        { key: 'approver', title: t.site.approver, name: approval ? nm(approval.actor) : '', date: approval ? fmt.dateTime(approval.at) : '' },
      ]} />
      {c.photos.length > 0 && <div className="mt-3 grid grid-cols-2 gap-2">{c.photos.map((p) => <figure key={p} className="keep"><img src={`/api/v1/site/reports/${d.id}/photos/${p}`} alt="" className="max-h-[110mm] w-full object-contain" /><figcaption className="text-[9px]">{photoMeta[p]?.name}</figcaption></figure>)}</div>}
    </PrintDocument>
  );
}

/* ---------------------------------------------------------------- the project's day, for print (legacy drDayHtml) */

export function DayPrintPage({ projectId, date }: { projectId: string; date: string }) {
  const { t, fmt } = useT();
  const dayEntity = useProjects().data?.items.find((p) => p.id === projectId)?.legalEntityId ?? null;
  const o = useSite(projectId);
  const day = useResource((signal) => api<{ units: { id: string; name: string; key: string; reports: ReportSummary[] }[]; totals: Record<string, number | string | null>; names: Record<string, string | null> }>('GET', `/site/projects/${projectId}/days/${date}`, { signal }), [projectId, date]);
  return (
    <Shell crumbs={[{ label: t.site.tab, path: `/p/${projectId}?tab=daily` }, { label: fmt.date(date) }]}>
      <PageHeader title={`${t.site.dayPrint} — ${fmt.date(date)}`}><Button variant="primary" onClick={() => window.print()}><Printer className="size-4" />{t.forms.print}</Button></PageHeader>
      <Loaded r={day}>{(d) => (
        <PrintDocument id="pax-print-day" onScreen title={t.site.dayTitle} subtitle={<>{o.data?.project.code} — {o.data?.project.name}</>} entityId={dayEntity}
          meta={[{ label: t.site.date, value: fmt.date(date) }]}>
          <p className="py-2 text-sm">{t.site.kpi.people}: {fmt.num(Number(d.totals.people))}{fmt.sep}{t.site.manHoursLabel}: {fmt.num(Number(d.totals.manHours))}{fmt.sep}{t.site.kpi.equipment}: {fmt.num(Number(d.totals.equipment))}{fmt.sep}{t.site.kpi.stoppage}: {fmt.num(Number(d.totals.stoppageHours))}{fmt.sep}{t.site.incidents}: {fmt.num(Number(d.totals.incidents))}</p>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="[&>th]:border [&>th]:border-black [&>th]:px-1.5 [&>th]:py-1 [&>th]:text-start"><th>{t.site.unit}</th><th>{t.site.number}</th><th>{t.site.author}</th><th>{t.site.kpi.people}</th><th>{t.site.manHoursLabel}</th><th>{t.site.status}</th></tr></thead>
            <tbody>{d.units.flatMap((u) => (u.reports.length ? u.reports : [null]).map((x, i) => (
              <tr key={`${u.id}-${i}`} className="[&>td]:border [&>td]:border-black [&>td]:px-1.5 [&>td]:py-1"><td>{u.name}</td><td dir="ltr">{x?.number ?? '—'}</td><td>{x ? d.names[x.author] ?? '—' : '—'}</td><td>{x ? fmt.num(x.people) : '—'}</td><td>{x ? fmt.num(x.manHours) : '—'}</td><td>{x ? t.site.statuses[x.status] : t.site.notYet}</td></tr>
            )))}</tbody>
          </table>
        </PrintDocument>
      )}</Loaded>
    </Shell>
  );
}
