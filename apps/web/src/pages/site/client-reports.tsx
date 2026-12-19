/* Client reporting of a project (F-013, F-028, F-111, F-080; legacy wk.js wprHtml, the monthly report's site sections,
   the progress report with photos, the HSE report): the weekly progress report, the month's sections (site manpower and
   stoppages, HSE, engineering documents, materials received, photos), the photo album by activity and the monthly HSE
   report signed by the HSE officer, the site manager and the project manager. Everything is read from the modules that
   own it (GET /site/projects/:id/client-report/week and /period, GET /hse/overview); nothing is typed here. */
import { useMemo, useState } from 'react';
import { CalendarRange, Camera, ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { Badge, Button, KpiTile, Panel, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';

interface Act { id: string; code: string; name: string; milestone: boolean; plannedStart: string | null; plannedFinish: string | null; actualStart: string | null; actualFinish: string | null; progress: number; status: string; finishVariance: number | null }
interface Site { reports: number; days: number; people: { date: string; people: number; manHours: number }[]; peakPeople: number; averagePeople: number; manHours: number; stoppageHours: number; deliveries: { name: string; unit: string | null; quantity: number }[]; problems: { date: string; unit: string; text: string }[]; safety: { lti: number; incidents: number; nearMiss: number } }
interface Project { id: string; code: string; name: string; legalEntityId: string | null }
interface Week {
  from: string; to: string; nextFrom: string; nextTo: string; firstDay: string; project: Project;
  summary: { actual: number | null; planned: number | null; variance: number | null; gained: number | null };
  finished: Act[]; started: Act[]; late: Act[]; next: Act[]; milestones: Act[]; site: Site; stoppages: number; followUps: { waiting: number; overdue: number };
  photos: { fileId: string; reportId: string; date: string }[];
}
interface Period {
  from: string; to: string; project: Project; site: Site;
  stoppages: { number: string; cause: string; title: string; startedOn: string; endedOn: string | null; status: string; days: number }[];
  engineering: { documents: number; issued: number; answered: number; byCode: Record<string, number>; waiting: number } | null;
  receipts: { date: string; ref: string | null; title: string }[];
  album: { activityId: string | null; activity: { code: string; name: string } | null; photos: { fileId: string; reportId: string; date: string; unit: string }[] }[];
  progress: { start: { date: string; planned: number; actual: number } | null; end: { date: string; planned: number; actual: number } | null };
}
interface HsePlace { kind: 'project' | 'unit'; id: string; hours: number | null; counts: { recordable: number; lti: number; hipo: number }; incidents: number; highPotential: number; rates: { trir: number | null; ltifr: number | null; dart: number | null }; openActions: number; overdueActions: number }

const today = () => new Date().toISOString().slice(0, 10);
const shift = (d: string, k: number) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
const monthOf = (d: string) => { const [y, m] = d.split('-').map(Number); const from = `${y}-${String(m).padStart(2, '0')}-01`; const end = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10); return { from, to: end }; };
const photo = (reportId: string, fileId: string) => `/api/v1/site/reports/${reportId}/photos/${fileId}`;

export function ClientReportsPage({ projectId }: { projectId: string }) {
  const { t } = useT();
  const R = t.site.clientReports;
  const [tab, setTab] = useState<'week' | 'month' | 'album' | 'hse'>('week');
  return (
    <Shell crumbs={[{ label: R.project, path: `/p/${projectId}` }, { label: R.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10 pt-5">
        <header className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm"><CalendarRange className="size-5" /></span>
          <div className="min-w-0 flex-1"><h1 className="text-2xl font-bold tracking-[-0.02em] text-fg">{R.title}</h1><p className="mt-1 text-sm text-fg-2">{R.sub}</p></div>
        </header>
        <div className="mb-3 print:hidden"><Segmented ariaLabel={R.title} value={tab} onChange={(v) => setTab(v as typeof tab)} options={[{ value: 'week', label: R.tabs.week }, { value: 'month', label: R.tabs.month }, { value: 'album', label: R.tabs.album }, { value: 'hse', label: R.tabs.hse }]} /></div>
        {tab === 'week' && <WeekTab projectId={projectId} />}
        {tab !== 'week' && <MonthTabs projectId={projectId} tab={tab} />}
      </section>
    </Shell>
  );
}

function ActTable({ rows, cols, empty, data }: { rows: Act[]; cols: ('start' | 'finish' | 'pstart' | 'pfinish' | 'progress' | 'delay')[]; empty: string; data: string }) {
  const { t, fmt } = useT();
  const R = t.site.clientReports;
  if (!rows.length) return <p className="text-sm text-fg-3" data-empty={data}>{empty}</p>;
  const cell = (a: Act, c: (typeof cols)[number]) => c === 'start' ? fmt.date(a.actualStart) : c === 'finish' ? fmt.date(a.actualFinish) : c === 'pstart' ? fmt.date(a.plannedStart) : c === 'pfinish' ? fmt.date(a.plannedFinish) : c === 'progress' ? `${fmt.qty(a.progress)}٪` : a.finishVariance === null ? '—' : `+${fmt.num(a.finishVariance)}`;
  return (
    <table className="w-full border-collapse text-sm" data-acts={data}>
      <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{R.code}</th><th>{R.activity}</th>{cols.map((c) => <th key={c}>{R.cols[c]}</th>)}</tr></thead>
      <tbody>{rows.map((a) => <tr key={a.id} className="border-t border-line [&>td]:px-2 [&>td]:py-1" data-act={a.code}><td className="num">{a.code}</td><td dir="auto">{a.milestone ? '◆ ' : ''}{a.name}</td>{cols.map((c) => <td key={c} className="num">{cell(a, c)}</td>)}</tr>)}</tbody>
    </table>
  );
}

function SiteFacts({ s }: { s: Site }) {
  const { t, fmt } = useT();
  const R = t.site.clientReports;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-site-facts>
      <KpiTile label={R.reports} value={fmt.num(s.reports)} sub={fill(R.daysN, { n: fmt.num(s.days) })} />
      <KpiTile label={R.people} value={fmt.num(s.peakPeople)} sub={fill(R.average, { n: fmt.qty(s.averagePeople) })} />
      <KpiTile label={R.manHours} value={fmt.qty(s.manHours)} sub={fill(R.stoppageHours, { n: fmt.num(s.stoppageHours) })} />
      <KpiTile label={R.safety} value={fmt.num(s.safety.lti)} sub={fill(R.safetySub, { i: fmt.num(s.safety.incidents), n: fmt.num(s.safety.nearMiss) })} tone={s.safety.lti ? 'warning' : undefined} />
    </div>
  );
}

/* ---------------------------------------------------------------- the week */
function WeekTab({ projectId }: { projectId: string }) {
  const { t, fmt } = useT();
  const R = t.site.clientReports;
  const [date, setDate] = useState(today());
  const r = useResource((signal) => api<Week>('GET', `/site/projects/${projectId}/client-report/week?date=${date}`, { signal }), [projectId, date], ['site']);
  return (<>
    <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
      <Button size="icon-sm" variant="secondary" aria-label={R.prevWeek} onClick={() => setDate(shift(date, -7))} data-prev-week><ChevronRight className="size-4 ltr:rotate-180" /></Button>
      <Button size="icon-sm" variant="secondary" aria-label={R.nextWeek} disabled={shift(date, 7) > shift(today(), 6)} onClick={() => setDate(shift(date, 7))}><ChevronLeft className="size-4 ltr:rotate-180" /></Button>
      {r.data && <span className="text-sm font-medium" data-week-range>{fill(R.weekOf, { a: fmt.date(r.data.from), b: fmt.date(shift(r.data.from, 6)) })}</span>}
      <Button size="sm" variant="secondary" className="ms-auto" onClick={() => window.print()} data-print-week><Printer className="size-4" />{R.print}</Button>
    </div>
    <Loaded r={r}>{(w) => (
      <PrintDocument onScreen paper={false} title={R.weekTitle} subtitle={`${w.project.code} — ${w.project.name}`} entityId={w.project.legalEntityId} reference={`${w.project.code}-WPR-${w.from}`}
        meta={[{ label: R.week, value: `${fmt.date(w.from)} — ${fmt.date(shift(w.from, 6))}` }, { label: R.asOf, value: fmt.date(w.to) }]}>
        <div className="flex flex-col gap-4" data-week>
          <PrintSection title={R.s1}>
            <div className="grid gap-3 sm:grid-cols-4" data-week-summary>
              <KpiTile label={R.actual} value={w.summary.actual === null ? '—' : `${fmt.qty(w.summary.actual)}٪`} />
              <KpiTile label={R.planned} value={w.summary.planned === null ? '—' : `${fmt.qty(w.summary.planned)}٪`} />
              <KpiTile label={R.variance} value={w.summary.variance === null ? '—' : `${fmt.qty(w.summary.variance)}٪`} tone={w.summary.variance !== null && w.summary.variance < 0 ? 'warning' : undefined} />
              <KpiTile label={R.gained} value={w.summary.gained === null ? '—' : `${fmt.qty(w.summary.gained)}٪`} />
            </div>
            {w.summary.actual === null && <p className="mt-1 text-xs text-fg-2">{R.noPoints}</p>}
          </PrintSection>
          <PrintSection title={R.s2}><ActTable rows={w.finished} cols={['finish']} empty={R.none} data="finished" /></PrintSection>
          <PrintSection title={R.s3}><ActTable rows={w.started} cols={['start', 'progress']} empty={R.none} data="started" /></PrintSection>
          <PrintSection title={R.s4}><ActTable rows={w.late} cols={['pfinish', 'progress', 'delay']} empty={R.none} data="late" /></PrintSection>
          <PrintSection title={R.s5}><ActTable rows={w.next} cols={['pstart', 'pfinish']} empty={R.none} data="next" /></PrintSection>
          <PrintSection title={R.s6}><ActTable rows={w.milestones} cols={['pfinish']} empty={R.none} data="milestones" /></PrintSection>
          <PrintSection title={R.s7}>
            <SiteFacts s={w.site} />
            <p className="mt-2 text-sm" data-week-stoppages>{fill(R.stoppagesN, { n: fmt.num(w.stoppages) })}</p>
            {w.site.problems.length > 0 && <ul className="mt-2 list-disc ps-5 text-sm" data-problems>{w.site.problems.map((p, i) => <li key={i}><span className="num text-fg-2">{fmt.date(p.date)} · {p.unit}</span> — {p.text}</li>)}</ul>}
          </PrintSection>
          <PrintSection title={R.s8}><p className="text-sm" data-follow>{fill(R.lettersWaiting, { n: fmt.num(w.followUps.waiting), o: fmt.num(w.followUps.overdue) })}</p></PrintSection>
          {w.photos.length > 0 && <PrintSection title={R.photos}><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{w.photos.map((p) => <figure key={p.fileId} className="pax-keep"><img src={photo(p.reportId, p.fileId)} alt="" className="max-h-48 w-full rounded object-cover" /><figcaption className="num text-2xs text-fg-2">{fmt.date(p.date)}</figcaption></figure>)}</div></PrintSection>}
          <PrintSignatures boxes={[{ key: 'pc', title: R.sigControls, name: '', date: '' }, { key: 'pm', title: R.sigPm, name: '', date: '' }]} />
        </div>
      </PrintDocument>
    )}</Loaded>
  </>);
}

/* ---------------------------------------------------------------- the month: sections, album, HSE */
function MonthTabs({ projectId, tab }: { projectId: string; tab: 'month' | 'album' | 'hse' }) {
  const { t, fmt } = useT();
  const R = t.site.clientReports;
  const [month, setMonth] = useState(monthOf(today()));
  const r = useResource((signal) => api<Period>('GET', `/site/projects/${projectId}/client-report/period?from=${month.from}&to=${month.to}`, { signal }), [projectId, month.from, month.to], ['site']);
  const prev = () => setMonth(monthOf(shift(month.from, -1)));
  const next = () => setMonth(monthOf(shift(month.to, 1)));
  return (<>
    <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
      <Button size="icon-sm" variant="secondary" aria-label={R.prevMonth} onClick={prev} data-prev-month><ChevronRight className="size-4 ltr:rotate-180" /></Button>
      <Button size="icon-sm" variant="secondary" aria-label={R.nextMonth} disabled={month.to >= today()} onClick={next}><ChevronLeft className="size-4 ltr:rotate-180" /></Button>
      <span className="text-sm font-medium" data-month-range>{fmt.date(month.from)} — {fmt.date(month.to)}</span>
      <Button size="sm" variant="secondary" className="ms-auto" onClick={() => window.print()} data-print-month><Printer className="size-4" />{R.print}</Button>
    </div>
    <Loaded r={r}>{(p) => tab === 'month' ? <MonthSections p={p} /> : tab === 'album' ? <Album p={p} /> : <HseReport p={p} />}</Loaded>
  </>);
}

function MonthSections({ p }: { p: Period }) {
  const { t, fmt } = useT();
  const R = t.site.clientReports;
  return (
    <PrintDocument onScreen paper={false} title={R.monthTitle} subtitle={`${p.project.code} — ${p.project.name}`} entityId={p.project.legalEntityId} reference={`${p.project.code}-MSR-${p.from.slice(0, 7)}`}
      meta={[{ label: R.period, value: `${fmt.date(p.from)} — ${fmt.date(p.to)}` }]}>
      <div className="flex flex-col gap-4" data-month>
        {p.progress.end && <PrintSection title={R.progress}><p className="text-sm" data-month-progress>{fill(R.progressLine, { a: fmt.qty(p.progress.end.actual), p: fmt.qty(p.progress.end.planned), g: fmt.qty(Math.round((p.progress.end.actual - (p.progress.start?.actual ?? 0)) * 100) / 100) })}</p></PrintSection>}
        <PrintSection title={R.m1}>
          <SiteFacts s={p.site} />
          {p.site.people.length > 0 && <table className="mt-2 w-full text-xs" data-manpower><thead className="text-fg-2"><tr className="[&>th]:px-1 [&>th]:text-start"><th>{R.date}</th><th>{R.people}</th><th>{R.manHours}</th></tr></thead>
            <tbody>{p.site.people.map((x) => <tr key={x.date} className="border-t border-line [&>td]:px-1"><td className="num">{fmt.date(x.date)}</td><td className="num">{fmt.num(x.people)}</td><td className="num">{fmt.qty(x.manHours)}</td></tr>)}</tbody></table>}
        </PrintSection>
        <PrintSection title={R.m2}>
          {p.stoppages.length === 0 ? <p className="text-sm text-fg-3">{R.none}</p> : <table className="w-full text-sm" data-month-stoppages><thead className="text-2xs text-fg-2"><tr className="[&>th]:px-1 [&>th]:text-start"><th>{R.number}</th><th>{R.title2}</th><th>{R.cause}</th><th>{R.from}</th><th>{R.to}</th><th>{R.daysCol}</th></tr></thead>
            <tbody>{p.stoppages.map((s) => <tr key={s.number} className="border-t border-line [&>td]:px-1" data-stop={s.number}><td className="num" dir="ltr">{s.number}</td><td dir="auto">{s.title}</td><td>{(t.site.causes as Record<string, string>)[s.cause] ?? s.cause}</td><td className="num">{fmt.date(s.startedOn)}</td><td className="num">{s.endedOn ? fmt.date(s.endedOn) : R.ongoing}</td><td className="num">{fmt.num(s.days)}</td></tr>)}</tbody></table>}
        </PrintSection>
        <PrintSection title={R.m3}><p className="text-sm" data-month-hse>{fill(R.hseLine, { l: fmt.num(p.site.safety.lti), i: fmt.num(p.site.safety.incidents), n: fmt.num(p.site.safety.nearMiss), h: fmt.num(p.site.manHours) })}</p></PrintSection>
        <PrintSection title={R.m4}>{p.engineering ? <p className="text-sm" data-month-eng>{fill(R.engLine, { d: fmt.num(p.engineering.documents), s: fmt.num(p.engineering.issued), a: fmt.num(p.engineering.answered), w: fmt.num(p.engineering.waiting) })}{Object.keys(p.engineering.byCode).length > 0 && ` (${Object.entries(p.engineering.byCode).map(([k, v]) => `${k}: ${fmt.num(v)}`).join('، ')})`}</p> : <p className="text-sm text-fg-3">{R.noEngineering}</p>}</PrintSection>
        <PrintSection title={R.m5}>
          {p.site.deliveries.length === 0 && p.receipts.length === 0 ? <p className="text-sm text-fg-3">{R.none}</p> : <>
            {p.site.deliveries.length > 0 && <table className="w-full text-sm" data-month-deliveries><thead className="text-2xs text-fg-2"><tr className="[&>th]:px-1 [&>th]:text-start"><th>{R.material}</th><th>{R.quantity}</th></tr></thead><tbody>{p.site.deliveries.map((d) => <tr key={`${d.name}|${d.unit}`} className="border-t border-line [&>td]:px-1"><td dir="auto">{d.name}</td><td className="num">{fmt.qty(d.quantity)} {d.unit ?? ''}</td></tr>)}</tbody></table>}
            {p.receipts.length > 0 && <p className="mt-2 text-sm" data-month-receipts>{R.receipts}: {p.receipts.map((x) => `${x.ref ?? ''} ${x.title}`).join('؛ ')}</p>}
          </>}
        </PrintSection>
        <PrintSection title={R.m6}>
          {p.album.length === 0 ? <p className="text-sm text-fg-3">{R.noPhotos}</p> : <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{p.album.flatMap((g) => g.photos).slice(0, 8).map((f) => <img key={f.fileId} src={photo(f.reportId, f.fileId)} alt="" className="pax-keep max-h-40 w-full rounded object-cover" />)}</div>}
        </PrintSection>
        <PrintSignatures boxes={[{ key: 'site', title: R.sigSite, name: '', date: '' }, { key: 'pc', title: R.sigControls, name: '', date: '' }, { key: 'pm', title: R.sigPm, name: '', date: '' }]} />
      </div>
    </PrintDocument>
  );
}

function Album({ p }: { p: Period }) {
  const { t, fmt } = useT();
  const R = t.site.clientReports;
  const [only, setOnly] = useState<string>('');
  const groups = useMemo(() => p.album.filter((g) => !only || (g.activityId ?? '') === only), [p, only]);
  if (!p.album.length) return <p className="text-sm text-fg-3" data-album-empty>{R.noPhotos}</p>;
  return (
    <PrintDocument onScreen paper={false} title={R.albumTitle} subtitle={`${p.project.code} — ${p.project.name}`} entityId={p.project.legalEntityId} reference={`${p.project.code}-PH-${p.from.slice(0, 7)}`}
      meta={[{ label: R.period, value: `${fmt.date(p.from)} — ${fmt.date(p.to)}` }]}>
      <label className="mb-3 flex items-center gap-2 text-sm print:hidden">{R.activity}
        <select className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={only} onChange={(e) => setOnly(e.target.value)} data-album-filter>
          <option value="">{R.allActivities}</option>{p.album.map((g) => <option key={g.activityId ?? 'general'} value={g.activityId ?? ''}>{g.activity ? `${g.activity.code} — ${g.activity.name}` : R.general} ({fmt.num(g.photos.length)})</option>)}
        </select></label>
      <div className="flex flex-col gap-4" data-album>
        {groups.map((g) => (
          <PrintSection key={g.activityId ?? 'general'} title={g.activity ? `${g.activity.code} — ${g.activity.name}` : R.general}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-album-group={g.activity?.code ?? 'general'}>
              {g.photos.map((f) => <figure key={f.fileId} className="pax-keep"><img src={photo(f.reportId, f.fileId)} alt="" className="max-h-44 w-full rounded object-cover" /><figcaption className="num text-2xs text-fg-2"><Camera className="me-1 inline size-3" />{fmt.date(f.date)} · {f.unit}</figcaption></figure>)}
            </div>
          </PrintSection>
        ))}
      </div>
    </PrintDocument>
  );
}

/* the month's HSE report (legacy X_HL print): the site's figures and the incident register's counts and rates for the
   project, signed by the HSE officer, the site manager and the project manager */
function HseReport({ p }: { p: Period }) {
  const { t, fmt } = useT();
  const R = t.site.clientReports;
  const h = useResource((signal) => api<{ places: HsePlace[] }>('GET', `/hse/overview?from=${p.from}&to=${p.to}`, { signal, quiet: true }).catch(() => ({ places: [] })), [p.from, p.to], ['hse']);
  const place = h.data?.places.find((x) => x.kind === 'project' && x.id === p.project.id) ?? null;
  const rate = (v: number | null | undefined) => (v === null || v === undefined ? '—' : fmt.qty(v));
  return (
    <PrintDocument onScreen paper={false} title={R.hseTitle} subtitle={`${p.project.code} — ${p.project.name}`} entityId={p.project.legalEntityId} reference={`${p.project.code}-HSE-${p.from.slice(0, 7)}`}
      meta={[{ label: R.period, value: `${fmt.date(p.from)} — ${fmt.date(p.to)}` }]}>
      <div className="flex flex-col gap-4" data-hse-report>
        <PrintSection title={R.h1}>
          <table className="w-full text-sm"><tbody className="[&>tr>td]:border-t [&>tr>td]:border-line [&>tr>td]:px-1 [&>tr>td]:py-1">
            <tr><td>{R.manHours}</td><td className="num text-end" data-hse-hours>{fmt.num(place?.hours ?? p.site.manHours)}</td></tr>
            <tr><td>{R.peakAvg}</td><td className="num text-end">{fmt.num(p.site.peakPeople)} / {fmt.qty(p.site.averagePeople)}</td></tr>
            <tr><td>LTI</td><td className="num text-end" data-hse-lti>{fmt.num(place?.counts.lti ?? p.site.safety.lti)}</td></tr>
            <tr><td>{R.recordable}</td><td className="num text-end">{place ? fmt.num(place.counts.recordable) : '—'}</td></tr>
            <tr><td>{R.incidents}</td><td className="num text-end">{fmt.num(place?.incidents ?? p.site.safety.incidents)}</td></tr>
            <tr><td>{R.nearMiss}</td><td className="num text-end">{fmt.num(p.site.safety.nearMiss)}</td></tr>
            <tr><td>{R.hipo}</td><td className="num text-end">{place ? fmt.num(place.highPotential) : '—'}</td></tr>
            <tr><td>TRIR / LTIFR</td><td className="num text-end" data-hse-rates>{rate(place?.rates.trir)} / {rate(place?.rates.ltifr)}</td></tr>
            <tr><td>{R.actions}</td><td className={cn('num text-end', (place?.overdueActions ?? 0) > 0 && 'text-danger')}>{place ? `${fmt.num(place.openActions)} / ${fmt.num(place.overdueActions)}` : '—'}</td></tr>
          </tbody></table>
          {!place && <p className="mt-1 text-xs text-fg-2" data-hse-site-only>{R.hseSiteOnly}</p>}
        </PrintSection>
        <PrintSection title={R.h2}>{p.site.problems.length ? <ul className="list-disc ps-5 text-sm">{p.site.problems.map((x, i) => <li key={i}><span className="num text-fg-2">{fmt.date(x.date)}</span> — {x.text}</li>)}</ul> : <p className="text-sm text-fg-3">{R.none}</p>}</PrintSection>
        <PrintSignatures boxes={[{ key: 'hse', title: R.sigHse, name: '', date: '' }, { key: 'site', title: R.sigSite, name: '', date: '' }, { key: 'pm', title: R.sigPm, name: '', date: '' }]} />
      </div>
      <p className="mt-2 text-2xs text-fg-2 print:hidden"><Badge tone="neutral">{R.readOnly}</Badge></p>
    </PrintDocument>
  );
}

export function ClientReportsLink({ projectId }: { projectId: string }) {
  const { t } = useT();
  return <Button size="sm" variant="secondary" onClick={() => navigate(`/client-reports/${projectId}`)} data-client-reports><CalendarRange className="size-4" />{t.site.clientReports.open}</Button>;
}
