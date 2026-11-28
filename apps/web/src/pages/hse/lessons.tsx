/* Lessons learned and safety alerts (ADR-047 phase 5b; docs/architecture/LESSONS_LEARNED_AND_SAFETY_ALERTS.md). The
   library of what the company learnt, the urgent alerts sent to the people who run the same work, and for each the
   confirmation of reading person by person. A draft is written (from an incident or on its own), reviewed and published
   by a manager of the safety records, who confirms nobody can be recognised from it; a published one is withdrawn,
   never edited. */
import { useMemo, useState, type ReactNode } from 'react';
import { BellRing, BookOpenCheck, CheckCircle2, Lightbulb, Megaphone, Pencil, Plus, Send, Undo2, XCircle } from 'lucide-react';
import { Badge, Button, CaseHero, Checkbox, Input, KpiTile, Panel, Segmented, StageRail, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { useUnits } from '@/lib/context';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useProjects } from '@/lib/project';
import { navigate } from '@/lib/router';
import { Alert, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';

type Kind = 'lesson' | 'alert';
type Urgency = 'routine' | 'important' | 'critical';
type State = 'draft' | 'review' | 'published' | 'withdrawn';
type Place = { projectId?: string | null; unitId?: string | null };
interface Lesson {
  id: string; reference: string | null; kind: Kind; urgency: Urgency; state: State; title: string; whatHappened: string | null; why: string | null;
  learnings: string[]; recommendations: string[]; tags: string[]; origin: Place | null; sourceIncidentId: string | null;
  audience: { scope: 'company' | 'places'; places: Place[] }; requiresAck: boolean; ackDays: number | null; ackDue: string | null;
  author: string; publishedBy: string | null; publishedAt: string | null; withdrawnBy: string | null; withdrawnAt: string | null; withdrawReason: string | null;
  history: { at: string; by: string; step: string; note: string | null }[]; version: number; createdAt: string | null;
}
interface ListItem extends Lesson { mine: { sent: boolean; acknowledgedAt: string | null } }
interface Detail extends Lesson {
  ack: { total: number; acknowledged: number; pending: number; late: number; rate: number | null; overdue: boolean } | null;
  recipients: { userId: string; acknowledgedAt: string | null; note: string | null }[]; incident: { number: string; title: string } | null; places: Record<string, string>;
  hints: ('email' | 'phone')[]; mine: { sent: boolean; acknowledgedAt: string | null; note: string | null };
  can: { edit: boolean; steps: ('submit' | 'return' | 'publish' | 'withdraw')[]; selfApproval: boolean; acknowledge: boolean; remind: boolean }; names: Record<string, string | null>;
}
const STATE_TONE: Record<State, Tone> = { draft: 'neutral', review: 'warning', published: 'success', withdrawn: 'neutral' };
const URGENCY_TONE: Record<Urgency, Tone> = { routine: 'neutral', important: 'warning', critical: 'danger' };

/* the three company-wide safety pages share one bar */
export function HseTabs({ active }: { active: 'overview' | 'lessons' | 'validation' }) {
  const { t } = useT();
  const items = [{ k: 'overview', path: '/hse', label: t.hse.overview.title }, { k: 'lessons', path: '/hse/lessons', label: t.hse.lessons.title }, { k: 'validation', path: '/hse/validation', label: t.hse.validation.title }] as const;
  return (
    <nav className="-mt-2 mb-4 flex gap-1 border-b border-line text-sm" aria-label={t.hse.lessons.nav}>
      {items.map((i) => <a key={i.k} href={`#${i.path}`} aria-current={active === i.k ? 'page' : undefined}
        className={cn('-mb-px border-b-2 px-3 py-2', active === i.k ? 'border-accent font-medium text-fg' : 'border-transparent text-fg-2 hover:text-fg')}>{i.label}</a>)}
    </nav>
  );
}

function KindBadge({ kind, urgency }: { kind: Kind; urgency: Urgency }) {
  const { t } = useT();
  const l = t.hse.lessons;
  return <Badge tone={kind === 'alert' ? URGENCY_TONE[urgency] : 'info'} icon={kind === 'alert' ? <Megaphone className="size-3" /> : <Lightbulb className="size-3" />}>{l.kinds[kind]}{urgency !== 'routine' && ` · ${l.urgencies[urgency]}`}</Badge>;
}

export function LessonsPage({ incidentId }: { incidentId?: string }) {
  const { t, fmt } = useT();
  const l = t.hse.lessons;
  const [kind, setKind] = useState<'all' | Kind>('all');
  const [state, setState] = useState<'published' | 'all' | 'draft' | 'review' | 'withdrawn'>('published');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const qs = new URLSearchParams({ state, ...(kind !== 'all' ? { kind } : {}), ...(q.trim() ? { q: q.trim() } : {}) }).toString();
  const r = useResource((signal) => api<{ items: ListItem[]; can: { create: boolean }; names: Record<string, string | null> }>('GET', `/hse/lessons?${qs}`, { signal }), [qs], ['hse']);
  return (
    <Shell crumbs={[{ label: t.hse.overview.title, path: '/hse' }, { label: l.title }]}>
      <PageHeader title={l.title} sub={l.sub}>
        {r.data?.can.create && <Button onClick={() => setCreating(true)}><Plus className="size-4" />{l.new}</Button>}
      </PageHeader>
      <HseTabs active="lessons" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented ariaLabel={l.kind} value={kind} onChange={(v) => setKind(v as typeof kind)} options={[{ value: 'all', label: l.all }, { value: 'alert', label: l.kinds.alert }, { value: 'lesson', label: l.kinds.lesson }]} />
        <select aria-label={l.state} value={state} onChange={(e) => setState(e.target.value as typeof state)} className="h-ctl rounded-lg border border-line-input bg-surface px-2 text-sm">
          {(['published', 'review', 'draft', 'withdrawn', 'all'] as const).map((s) => <option key={s} value={s}>{s === 'all' ? l.all : l.states[s]}</option>)}
        </select>
        <div className="w-full sm:ms-auto sm:w-64"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={l.search} aria-label={l.search} /></div>
      </div>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <Panel><p className="text-sm text-fg-2">{state === 'published' ? l.none : l.noneHere}</p></Panel> : (
        <ul className="flex flex-col gap-2">{d.items.map((x) => (
          <li key={x.id}>
            <a href={`#/hse/lessons/${x.id}`} className="block rounded-xl border border-line bg-surface p-3 hover:border-accent">
              <div className="flex flex-wrap items-center gap-2">
                {x.reference && <span className="num text-xs text-fg-2" dir="ltr">{x.reference}</span>}
                <KindBadge kind={x.kind} urgency={x.urgency} />
                {x.state !== 'published' && <Badge tone={STATE_TONE[x.state]}>{l.states[x.state]}</Badge>}
                {x.mine.sent && x.requiresAck && x.state === 'published' && (x.mine.acknowledgedAt ? <Badge tone="success" icon={<CheckCircle2 className="size-3" />}>{l.read}</Badge> : <Badge tone="warning" icon={<BellRing className="size-3" />}>{l.toRead}</Badge>)}
                <span className="ms-auto text-2xs text-fg-2">{x.publishedAt ? fmt.date(x.publishedAt.slice(0, 10)) : d.names[x.author] ?? ''}</span>
              </div>
              <p className="mt-1 font-medium">{x.title}</p>
              {x.learnings[0] && <p className="mt-0.5 line-clamp-2 text-sm text-fg-2">{x.learnings[0]}</p>}
              {x.tags.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{x.tags.map((g) => <span key={g} className="rounded bg-surface-2 px-1.5 py-0.5 text-2xs text-fg-2">{g}</span>)}</div>}
            </a>
          </li>))}</ul>
      )}</Loaded>
      {creating && <LessonDialog onClose={() => setCreating(false)} onSaved={(id) => navigate(`/hse/lessons/${id}`)} preset={incidentId ? { sourceIncidentId: incidentId } : undefined} />}
    </Shell>
  );
}

/* the lessons drawn from an incident, on its page */
export function IncidentLessons({ incidentId, title, origin, canWrite }: { incidentId: string; title: string; origin: Place | null; canWrite: boolean }) {
  const { t } = useT();
  const l = t.hse.lessons;
  const r = useResource((signal) => api<{ items: ListItem[] }>('GET', `/hse/lessons?state=all&incident=${incidentId}`, { signal, quiet: true }).catch(() => ({ items: [] as ListItem[] })), [incidentId], ['hse']);
  const [open, setOpen] = useState(false);
  return (
    <Panel title={l.fromIncident} icon={<BookOpenCheck className="size-4" />} actions={canWrite && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-3.5" />{l.draftFrom}</Button>}>
      {(r.data?.items.length ?? 0) === 0 ? <p className="text-sm text-fg-2">{l.noneFromIncident}</p> : (
        <ul className="flex flex-col gap-1.5 text-sm">{r.data!.items.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-2"><KindBadge kind={x.kind} urgency={x.urgency} /><a className="hover:underline" href={`#/hse/lessons/${x.id}`}>{x.reference ? `${x.reference} — ` : ''}{x.title}</a><Badge tone={STATE_TONE[x.state]}>{l.states[x.state]}</Badge></li>))}</ul>
      )}
      {open && <LessonDialog onClose={() => setOpen(false)} onSaved={(id) => navigate(`/hse/lessons/${id}`)} preset={{ sourceIncidentId: incidentId, title, origin }} />}
    </Panel>
  );
}

export function LessonPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const l = t.hse.lessons;
  const toast = useToast();
  const r = useResource((signal) => api<Detail>('GET', `/hse/lessons/${id}`, { signal }), [id], ['hse']);
  const [dlg, setDlg] = useState<null | 'edit' | 'ack' | { step: 'submit' | 'return' | 'publish' | 'withdraw' }>(null);
  const name = (u: string | null, d: Detail) => (u ? d.names[u] ?? '—' : '—');
  const placeName = (p: Place, d: Detail) => d.places[p.projectId ?? p.unitId ?? ''] ?? '—';
  return (
    <Shell crumbs={[{ label: t.hse.overview.title, path: '/hse' }, { label: l.title, path: '/hse/lessons' }, { label: r.data?.reference ?? l.draft }]}>
      <Loaded r={r}>{(d) => (
        <div className="flex flex-col gap-4 pt-5">
          <CaseHero className="mb-0" reference={d.reference ?? l.draft} title={d.title} tone={d.state === 'withdrawn' ? 'neutral' : d.kind === 'alert' ? (d.urgency === 'routine' ? 'warning' : 'danger') : 'accent'}
            kicker={<>{fill(l.byline, { a: name(d.author, d), o: d.origin ? placeName(d.origin, d) : l.company })}{d.publishedAt && ` · ${fill(l.publishedOn, { d: fmt.date(d.publishedAt.slice(0, 10)), p: name(d.publishedBy, d) })}`}</>}
            chips={<><KindBadge kind={d.kind} urgency={d.urgency} /><Badge tone={STATE_TONE[d.state]}>{l.states[d.state]}</Badge></>}
            actions={d.can.edit && <Button variant="secondary" onClick={() => setDlg('edit')}><Pencil className="size-3.5" />{t.common.edit}</Button>} />
          {d.state !== 'withdrawn' && <StageRail className="mb-0" label={l.states[d.state]} tone="accent" stages={(['draft', 'review', 'published'] as const).map((s, i, all) => {
            const at = all.indexOf(d.state as typeof all[number]);
            return { key: s, label: l.states[s], state: i < at || d.state === 'published' ? 'done' : i === at ? 'current' : 'todo' };
          })} />}
          {(d.can.steps.some((s) => ['submit', 'publish', 'return', 'withdraw'].includes(s))) && <div className="flex flex-wrap items-center gap-2">
            {d.can.steps.includes('submit') && <Button size="lg" variant="primary" onClick={() => setDlg({ step: 'submit' })}><Send className="size-4" />{l.steps.submit}</Button>}
            {d.can.steps.includes('publish') && <Button size="lg" variant="primary" onClick={() => setDlg({ step: 'publish' })} disabled={d.can.selfApproval}><Megaphone className="size-4" />{l.steps.publish}</Button>}
            {d.can.steps.includes('return') && <Button variant="ghost" onClick={() => setDlg({ step: 'return' })}><Undo2 className="size-3.5" />{l.steps.return}</Button>}
            {d.can.steps.includes('withdraw') && <Button variant="ghost" onClick={() => setDlg({ step: 'withdraw' })}><XCircle className="size-3.5" />{l.steps.withdraw}</Button>}
            {d.can.selfApproval && d.can.steps.includes('publish') && <p className="w-full text-2xs text-fg-2">{l.selfApproval}</p>}
          </div>}

          {d.state === 'withdrawn' && <Alert tone="warning">{fill(l.withdrawnBanner, { d: d.withdrawnAt ? fmt.date(d.withdrawnAt.slice(0, 10)) : '—', r: d.withdrawReason ?? '' })}</Alert>}
          {d.can.acknowledge && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning-soft p-3">
              <BellRing className="size-5 text-warning" />
              <p className="flex-1 text-sm">{d.ackDue ? fill(l.pleaseRead, { d: fmt.date(d.ackDue) }) : l.pleaseReadNoDate}</p>
              <Button onClick={() => setDlg('ack')}><CheckCircle2 className="size-4" />{l.confirmRead}</Button>
            </div>
          )}
          {d.mine.acknowledgedAt && <Alert tone="success">{fill(l.youRead, { d: fmt.dateTime(d.mine.acknowledgedAt) })}</Alert>}
          {d.hints.length > 0 && <Alert tone="warning">{fill(l.hints, { h: d.hints.map((h) => l.hint[h]).join(', ') })}</Alert>}

          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <div className="flex flex-col gap-4">
              {d.whatHappened && <Section title={l.whatHappened}><p className="whitespace-pre-wrap">{d.whatHappened}</p></Section>}
              {d.why && <Section title={l.why}><p className="whitespace-pre-wrap">{d.why}</p></Section>}
              <Section title={l.learnings}>{d.learnings.length ? <ul className="list-disc ps-5">{d.learnings.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-fg-3">—</p>}</Section>
              <Section title={l.recommendations}>{d.recommendations.length ? <ol className="list-decimal ps-5">{d.recommendations.map((x, i) => <li key={i}>{x}</li>)}</ol> : <p className="text-fg-3">—</p>}</Section>
            </div>
            <div className="flex flex-col gap-4">
              <Panel title={l.about}>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-fg-2">{l.audience}</dt><dd>{d.audience.scope === 'company' ? l.wholeCompany : d.audience.places.map((p) => placeName(p, d)).join('، ')}</dd>
                  <dt className="text-fg-2">{l.ack}</dt><dd>{d.requiresAck ? (d.ackDue ? fmt.date(d.ackDue) : fill(l.withinDays, { n: fmt.num(d.ackDays ?? 0) })) : l.noAck}</dd>
                  {d.incident && d.sourceIncidentId && <><dt className="text-fg-2">{l.source}</dt><dd><a className="hover:underline" href={`#/hse/inc/${d.sourceIncidentId}`}>{d.incident.number}</a></dd></>}
                  {d.tags.length > 0 && <><dt className="text-fg-2">{l.tags}</dt><dd className="flex flex-wrap gap-1">{d.tags.map((g) => <span key={g} className="rounded bg-surface-2 px-1.5 py-0.5 text-2xs">{g}</span>)}</dd></>}
                </dl>
              </Panel>
              {d.ack && (
                <Panel title={l.reading} actions={d.can.remind && d.ack.pending > 0 && <Button size="sm" variant="secondary" onClick={async () => { try { const x = await api<{ sent: number }>('POST', `/hse/lessons/${id}/remind`); toast(fill(l.reminded, { n: fmt.num(x.sent) }), 'success'); invalidate('hse'); } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } }}><BellRing className="size-3.5" />{l.remind}</Button>}>
                  <div className="grid grid-cols-2 gap-2">
                    <KpiTile label={l.readBy} value={d.ack.rate === null ? '—' : `${fmt.num(d.ack.rate)}%`} sub={fill(l.ofPeople, { a: fmt.num(d.ack.acknowledged), n: fmt.num(d.ack.total) })} tone={d.ack.overdue ? 'warning' : undefined} />
                    <KpiTile label={l.pending} value={fmt.num(d.ack.pending)} sub={d.ack.late ? fill(l.lateCount, { n: fmt.num(d.ack.late) }) : undefined} tone={d.ack.overdue && d.ack.pending ? 'danger' : undefined} />
                  </div>
                  {d.recipients.length > 0 && <ul className="mt-3 max-h-64 divide-y divide-line overflow-y-auto text-xs scroll-thin">{[...d.recipients].sort((a, b) => Number(!!a.acknowledgedAt) - Number(!!b.acknowledgedAt)).map((x) => (
                    <li key={x.userId} className="flex items-center gap-2 py-1.5"><span className="flex-1">{name(x.userId, d)}</span>{x.acknowledgedAt ? <span className="num text-success">{fmt.dateTime(x.acknowledgedAt)}</span> : <span className="text-warning">{l.notYet}</span>}</li>))}</ul>}
                </Panel>
              )}
              {d.history.length > 0 && <Panel title={l.history}><ol className="flex flex-col gap-1 text-xs">{d.history.map((h, i) => <li key={i}><span className="num text-fg-2">{fmt.dateTime(h.at)}</span> · {(l.steps as Record<string, string>)[h.step] ?? h.step} · {name(h.by, d)}{h.note && <span className="text-fg-2"> — {h.note}</span>}</li>)}</ol></Panel>}
            </div>
          </div>
          {dlg === 'edit' && <LessonDialog lesson={d} onClose={() => setDlg(null)} />}
          {dlg === 'ack' && <AckDialog id={id} onClose={() => setDlg(null)} />}
          {dlg && typeof dlg === 'object' && <StepDialog d={d} step={dlg.step} onClose={() => setDlg(null)} />}
        </div>
      )}</Loaded>
    </Shell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-xl border border-line bg-surface p-4"><h2 className="mb-2 text-sm font-semibold">{title}</h2><div className="text-sm">{children}</div></section>;
}

function AckDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useT();
  const l = t.hse.lessons;
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={l.confirmRead} description={l.confirmReadHelp} submitLabel={l.confirmRead}
      onSubmit={async () => { await api('POST', `/hse/lessons/${id}/acknowledge`, { body: { note: note.trim() || null } }); invalidate('hse'); }}>
      <TextField label={l.ackNote} value={note} onChange={setNote} maxLength={500} optional />
    </FormDialog>
  );
}

function StepDialog({ d, step, onClose }: { d: Detail; step: 'submit' | 'return' | 'publish' | 'withdraw'; onClose: () => void }) {
  const { t } = useT();
  const l = t.hse.lessons;
  const [note, setNote] = useState('');
  const [anon, setAnon] = useState(false);
  const needsReason = step === 'return' || step === 'withdraw';
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={l.steps[step]} description={(l.stepHelp as Record<string, string>)[step]} submitLabel={l.steps[step]}
      canSubmit={(!needsReason || note.trim().length >= 3) && (step !== 'publish' || anon)}
      onSubmit={async () => { await api('POST', `/hse/lessons/${d.id}/step`, { body: { step, note: note.trim() || null, anonymised: step === 'publish' ? anon : undefined, expectedVersion: d.version } }); invalidate('hse'); }}>
      {step === 'publish' && <>
        {d.hints.length > 0 && <Alert tone="warning">{fill(l.hints, { h: d.hints.map((h) => l.hint[h]).join(', ') })}</Alert>}
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={anon} onCheckedChange={(v) => setAnon(v === true)} className="mt-0.5" /><span>{l.anonymised}</span></label>
      </>}
      {(needsReason || step === 'submit' || step === 'publish') && <TextField label={needsReason ? l.reason : l.note} value={note} onChange={setNote} maxLength={1000} optional={!needsReason} />}
    </FormDialog>
  );
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter((x) => x.length >= 3).slice(0, 15);

function LessonDialog({ lesson, preset, onClose, onSaved }: { lesson?: Detail; preset?: { sourceIncidentId?: string; title?: string; origin?: Place | null }; onClose: () => void; onSaved?: (id: string) => void }) {
  const { t } = useT();
  const l = t.hse.lessons;
  const projects = useProjects();
  const units = useUnits();
  const [kind, setKind] = useState<Kind>(lesson?.kind ?? 'lesson');
  const [urgency, setUrgency] = useState<Urgency>(lesson?.urgency ?? 'routine');
  const [title, setTitle] = useState(lesson?.title ?? preset?.title ?? '');
  const [what, setWhat] = useState(lesson?.whatHappened ?? '');
  const [why, setWhy] = useState(lesson?.why ?? '');
  const [learn, setLearn] = useState((lesson?.learnings ?? []).join('\n'));
  const [recs, setRecs] = useState((lesson?.recommendations ?? []).join('\n'));
  const [tags, setTags] = useState((lesson?.tags ?? []).join(', '));
  const key = (p: Place | null | undefined) => (p?.projectId ? `p:${p.projectId}` : p?.unitId ? `u:${p.unitId}` : '');
  const [origin, setOrigin] = useState(key(lesson?.origin ?? preset?.origin ?? null));
  const [scope, setScope] = useState<'company' | 'places'>(lesson?.audience.scope ?? 'places');
  const [places, setPlaces] = useState<string[]>(lesson ? lesson.audience.places.map(key) : preset?.origin ? [key(preset.origin)] : []);
  const [ack, setAck] = useState(lesson?.requiresAck ?? true);
  const [days, setDays] = useState(lesson?.ackDays ? String(lesson.ackDays) : '');
  const options = useMemo(() => [
    ...(projects.data?.items ?? []).map((p) => ({ value: `p:${p.id}`, label: `${p.code} — ${p.name}` })),
    ...(units.data?.items ?? []).map((u) => ({ value: `u:${u.id}`, label: `${u.code} — ${u.name}` })),
  ], [projects.data, units.data]);
  const place = (k: string): Place => (k.startsWith('p:') ? { projectId: k.slice(2) } : { unitId: k.slice(2) });
  const ok = title.trim().length >= 5 && (scope === 'company' || places.length > 0);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={lesson ? t.common.edit : l.new} description={l.newHelp} submitLabel={t.common.save} wide canSubmit={ok}
      onSubmit={async () => {
        const body = { kind, urgency, title: title.trim(), whatHappened: what.trim() || null, why: why.trim() || null, learnings: lines(learn), recommendations: lines(recs), tags: tags.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 20),
          origin: origin ? place(origin) : null, sourceIncidentId: lesson ? lesson.sourceIncidentId : preset?.sourceIncidentId ?? null,
          audience: { scope, places: scope === 'company' ? [] : places.map(place) }, requiresAck: ack, ackDays: ack && days ? Math.min(90, Math.max(1, Math.round(Number(days)))) : null, ...(lesson ? { expectedVersion: lesson.version } : {}) };
        if (lesson) await api('PUT', `/hse/lessons/${lesson.id}`, { body });
        else { const x = await api<{ id: string }>('POST', '/hse/lessons', { body }); onSaved?.(x.id); }
        invalidate('hse');
      }}>
      <Segmented ariaLabel={l.kind} value={kind} onChange={(v) => setKind(v as Kind)} options={[{ value: 'lesson', label: l.kinds.lesson }, { value: 'alert', label: l.kinds.alert }]} />
      <p className="-mt-2 text-2xs text-fg-2">{l.kindHelp[kind]}</p>
      <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
        <TextField label={l.titleLabel} value={title} onChange={setTitle} maxLength={300} autoFocus />
        <SelectField label={l.urgency} value={urgency} onChange={(v) => setUrgency(v as Urgency)} options={(['routine', 'important', 'critical'] as const).map((k) => ({ value: k, label: l.urgencies[k] }))} />
      </div>
      <Area label={l.whatHappened} value={what} onChange={setWhat} rows={3} />
      <Area label={l.why} value={why} onChange={setWhy} rows={2} />
      <Area label={l.learnings} hint={l.onePerLine} value={learn} onChange={setLearn} rows={3} />
      <Area label={l.recommendations} hint={l.onePerLine} value={recs} onChange={setRecs} rows={3} />
      <TextField label={l.tags} hint={l.tagsHelp} value={tags} onChange={setTags} maxLength={600} optional />
      <SelectField label={l.origin} value={origin} onChange={setOrigin} options={[{ value: '', label: l.company }, ...options]} />
      <fieldset className="flex flex-col gap-2 rounded-lg border border-line p-3">
        <legend className="px-1 text-sm font-medium">{l.audience}</legend>
        <Segmented ariaLabel={l.audience} value={scope} onChange={(v) => setScope(v as typeof scope)} options={[{ value: 'places', label: l.chosenPlaces }, { value: 'company', label: l.wholeCompany }]} />
        {scope === 'places' && <ul className="max-h-44 overflow-y-auto text-sm scroll-thin">{options.map((o) => (
          <li key={o.value}><label className="flex items-center gap-2 py-1"><Checkbox checked={places.includes(o.value)} onCheckedChange={(v) => setPlaces((p) => (v === true ? [...p, o.value] : p.filter((x) => x !== o.value)))} />{o.label}</label></li>))}</ul>}
        <p className="text-2xs text-fg-2">{scope === 'company' ? l.companyHelp : l.placesHelp}</p>
      </fieldset>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} />{l.requireAck}</label>
      {ack && <TextField label={l.ackDays} hint={l.ackDaysHelp} type="number" dir="ltr" value={days} onChange={setDays} optional />}
    </FormDialog>
  );
}

function Area({ label, hint, value, onChange, rows }: { label: string; hint?: string; value: string; onChange: (v: string) => void; rows: number }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} maxLength={8000} dir="auto" className="w-full rounded-lg border border-line-input bg-surface p-2 text-sm outline-none focus:border-accent" />
      {hint && <span className="text-2xs text-fg-2">{hint}</span>}
    </label>
  );
}
