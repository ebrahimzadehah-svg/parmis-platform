/* The company's safety (ADR-047 phase 5; docs/architecture/HSE_KPI_DEFINITIONS.md): every project and site the reader
   may see, the company's rates from summed counts and hours (never an average of rates, and flagged incomplete when a
   site has no man-hours), how the incident procedures were kept, reporting and closing times, and the register that
   says how each indicator is defined. A low number of incidents is not shown as good news on its own. */
import { useState } from 'react';
import { BadgeCheck, HardHat, Lightbulb, ShieldCheck, Users } from 'lucide-react';
import { Badge, FlowDiagram, KpiTile, Panel, RingGauge, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { Alert } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { todayIso } from './hse';
import { useHseNav } from '@/lib/hse-nav';
import { NowLine } from '@/lib/now';
import { useReady } from '@/lib/session';

type Text = { fa: string; en: string; fr: string };
interface Place { kind: 'project' | 'unit'; id: string; code: string; name: string; hours: number | null; counts: { recordable: number; lti: number; hipo: number }; incidents: number; highPotential: number; rates: { trir: number | null; ltifr: number | null; dart: number | null }; openActions: number; overdueActions: number }
interface Overview {
  from: string; to: string; places: Place[];
  consolidated: { counts: { recordable: number; lti: number; dartCases: number; daysAway: number; pse1: number; pse2: number; hipo: number; hours: number }; sitesWithoutHours: number; complete: boolean; rates: Record<'trir' | 'ltifr' | 'dart' | 'severity' | 'pse1' | 'pse2', number | null> };
  process: { reportingMedianHours: number | null; reportedWithin24h: number | null; closingMedianDays: number | null; reopened: number; investigationsOverdue: number; open: number };
  compliance: { total: number; onTime: number; late: number; overdue: number; breachedOriginal: number; byStage: { node: string | null; kind: string; total: number; onTime: number; late: number; overdue: number }[] };
  kpis: { id: string; kind: string; name: Text; numerator: Text; denominator: Text | null; base: number | null; scope: Text; source: string; version: number; review: 'reviewed' | 'draft'; companyReview?: { status: 'not-reviewed' | 'validated' | 'validated-with-remarks' | 'rejected' | 'out-of-date'; reviewer: string | null; on: string | null } | null }[];
}
const shift = (d: string, days: number) => new Date(Date.parse(`${d}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function SafetyOverviewPage() {
  const { t, lang, fmt } = useT();
  const o = t.hse.overview;
  const [period, setPeriod] = useState<'month' | '3m' | 'year'>('3m');
  const to = todayIso();
  const from = shift(to, period === 'month' ? -30 : period === '3m' ? -91 : -365);
  const r = useResource((signal) => api<Overview>('GET', `/hse/overview?from=${from}&to=${to}`, { signal }), [from, to], ['hse']);
  const rate = (v: number | null) => (v === null ? '—' : fmt.qty(v));
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
  /* ADR-085: one menu (the safety menu takes over the side menu), the line of the moment above the title */
  const moduleNav = useHseNav();
  const { ready } = useReady();
  return (
    <Shell crumbs={[{ label: o.title }]} moduleNav={moduleNav}>
      <PageHeader kicker={<NowLine name={ready.user.displayName} />} title={o.title} sub={o.sub}>
        <Segmented ariaLabel={t.hse.period} value={period} onChange={(v) => setPeriod(v as typeof period)} options={(['month', '3m', 'year'] as const).map((k) => ({ value: k, label: t.hse.periods[k] }))} />
      </PageHeader>
      <Loaded r={r}>{(d) => {
        const c = d.consolidated;
        const on = pct(d.compliance.onTime, d.compliance.total);
        return (
          <div className="flex flex-col gap-4">
            {d.places.length === 0 && <Alert tone="info">{o.none}</Alert>}
            {!c.complete && d.places.length > 0 && <Alert tone="warning">{fill(o.incomplete, { n: fmt.num(c.sitesWithoutHours) })}</Alert>}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <KpiTile label={o.trir} value={rate(c.rates.trir)} sub={fill(o.counts, { n: fmt.num(c.counts.recordable), h: fmt.compact(c.counts.hours) })} />
              <KpiTile label={o.ltifr} value={rate(c.rates.ltifr)} sub={fill(o.ltiCount, { n: fmt.num(c.counts.lti) })} tone={c.counts.lti ? 'warning' : undefined} />
              <KpiTile label={o.hipo} value={fmt.num(c.counts.hipo)} sub={o.hipoSub} tone={c.counts.hipo ? 'warning' : undefined} />
              <KpiTile label={o.pse} value={`${fmt.num(c.counts.pse1)} / ${fmt.num(c.counts.pse2)}`} sub={fill(o.pseRates, { a: rate(c.rates.pse1), b: rate(c.rates.pse2) })} />
            </div>
            <p className="text-2xs text-fg-2">{o.notAlone}</p>

            <Panel title={o.places} flush>
              <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[820px] text-sm">
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{o.place}</th><th>{t.hse.kpi.manHours}</th><th>{o.incidents}</th><th>{o.recordable}</th><th>LTI</th><th>{o.hipo}</th><th>TRIR</th><th>LTIFR</th><th>{o.overdueActions}</th></tr></thead>
                <tbody className="divide-y divide-line">{d.places.map((p) => (
                  <tr key={`${p.kind}:${p.id}`} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5 [&>td]:text-xs" onClick={() => navigate(p.kind === 'project' ? `/p/${p.id}` : `/u/${p.id}`, { tab: 'hse' })}>
                    <td><RowLink to={p.kind === 'project' ? `/p/${p.id}` : `/u/${p.id}`} query={{ tab: 'hse' }}><span className="num me-1 text-fg-2" dir="ltr">{p.code}</span>{p.name}</RowLink> <Badge tone="neutral">{p.kind === 'project' ? o.project : o.site}</Badge></td>
                    <td className="num">{p.hours === null ? <span className="text-warning">{o.noHours}</span> : fmt.compact(p.hours)}</td>
                    <td className="num">{fmt.num(p.incidents)}</td><td className="num">{fmt.num(p.counts.recordable)}</td><td className="num">{fmt.num(p.counts.lti)}</td><td className="num">{fmt.num(p.highPotential)}</td>
                    <td className="num">{rate(p.rates.trir)}</td><td className="num">{rate(p.rates.ltifr)}</td>
                    <td className={cn('num', p.overdueActions > 0 && 'font-medium text-danger')}>{fmt.num(p.overdueActions)}</td>
                  </tr>))}</tbody>
              </table></div>
            </Panel>

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title={o.procedure}>
                {/* the one ratio of the procedure as a ring, its figures beside it (ADR-085, module-home template) */}
                <div className="flex flex-wrap items-center justify-between gap-4" data-procedure-ring>
                  <RingGauge value={on === null ? null : on / 100} ariaValue={on === null ? '—' : `${fmt.num(on)}%`} label={o.onTime} note={fill(o.ofDeadlines, { n: fmt.num(d.compliance.total) })} />
                  <dl className="min-w-40 divide-y divide-line text-[13px]">
                    <div className="flex items-center justify-between gap-6 py-2"><dt className="text-fg-2">{o.late}</dt><dd className="num font-[510] text-fg">{fmt.num(d.compliance.late)}</dd></div>
                    <div className="flex items-center justify-between gap-6 py-2"><dt className="text-fg-2">{o.overdueNow}</dt><dd className={cn('num font-[510]', d.compliance.overdue ? 'text-danger' : 'text-fg')}>{fmt.num(d.compliance.overdue)}</dd></div>
                  </dl>
                </div>
                {d.compliance.byStage.length > 0 && <table className="mt-3 w-full text-xs"><thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:text-start"><th>{o.stage}</th><th>{o.onTime}</th><th>{o.late}</th><th>{o.overdueNow}</th></tr></thead>
                  <tbody>{d.compliance.byStage.map((s, i) => <tr key={i} className="[&>td]:py-1"><td>{s.node ? (o.stages as Record<string, string>)[s.node] ?? s.node : (t.proc.kinds as Record<string, string>)[s.kind]}</td><td className="num">{fmt.num(s.onTime)} / {fmt.num(s.total)}</td><td className="num">{fmt.num(s.late)}</td><td className={cn('num', s.overdue > 0 && 'text-danger')}>{fmt.num(s.overdue)}</td></tr>)}</tbody></table>}
                <p className="mt-2 text-2xs text-fg-2">{o.originalNote}</p>
              </Panel>
              <Panel title={o.response}>
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-fg-2">{o.reportingMedian}</dt><dd className="num">{d.process.reportingMedianHours === null ? '—' : fill(o.hours, { n: fmt.qty(d.process.reportingMedianHours) })}</dd>
                  <dt className="text-fg-2">{o.within24}</dt><dd className="num">{d.process.reportedWithin24h === null ? '—' : `${fmt.num(d.process.reportedWithin24h)}%`}</dd>
                  <dt className="text-fg-2">{o.closingMedian}</dt><dd className="num">{d.process.closingMedianDays === null ? '—' : fill(o.days, { n: fmt.qty(d.process.closingMedianDays) })}</dd>
                  <dt className="text-fg-2">{o.open}</dt><dd className="num">{fmt.num(d.process.open)}</dd>
                  <dt className="text-fg-2">{o.investigationsOverdue}</dt><dd className={cn('num', d.process.investigationsOverdue > 0 && 'text-danger')}>{fmt.num(d.process.investigationsOverdue)}</dd>
                  <dt className="text-fg-2">{o.reopened}</dt><dd className="num">{fmt.num(d.process.reopened)}</dd>
                </dl>
              </Panel>
            </div>

            <section className="min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4" data-links>
              <h2 className="mb-1 text-[13px] font-[510] text-fg">{t.hseNav.connections}</h2>
              <p className="mb-3 text-xs text-fg-3">{t.hseNav.connectionsSub}</p>
              <FlowDiagram dir={lang === 'fa' ? 'rtl' : 'ltr'} ariaLabel={t.hseNav.connections} className="mx-auto max-w-[480px]"
                root={{ key: 'hse', label: t.hseNav.title, icon: <ShieldCheck />, tone: 'neutral' }}
                nodes={[
                  { key: 'site', label: t.hseNav.links.site, sub: t.hseNav.links.siteSub, tone: 'yellow' as const, icon: <HardHat />, onSelect: () => navigate('/projects') },
                  { key: 'quality', label: t.hseNav.links.quality, sub: t.hseNav.links.qualitySub, tone: 'teal' as const, icon: <BadgeCheck />, onSelect: () => navigate('/quality') },
                  { key: 'hr', label: t.hseNav.links.hr, sub: t.hseNav.links.hrSub, tone: 'indigo' as const, icon: <Users />, onSelect: () => navigate('/hr') },
                  { key: 'lessons', label: t.hseNav.links.lessons, sub: t.hseNav.links.lessonsSub, tone: 'green' as const, icon: <Lightbulb />, onSelect: () => navigate('/hse/lessons') },
                ]} />
            </section>

            <Panel title={o.definitions} icon={<ShieldCheck className="size-4" />}>
              <ul className="flex flex-col gap-2 text-xs">{d.kpis.map((k) => (
                <li key={k.id} className="rounded-md bg-surface-2 p-2">
                  <p className="flex flex-wrap items-center gap-2 font-medium">{k.name[lang]}<Badge tone={k.review === 'reviewed' ? 'success' : 'neutral'}>{o.review[k.review]}</Badge>{k.companyReview && k.companyReview.status !== 'not-reviewed' && <Badge tone={k.companyReview.status === 'validated' ? 'success' : k.companyReview.status === 'rejected' ? 'danger' : 'warning'}>{t.hse.validation.status[k.companyReview.status]}{k.companyReview.reviewer && ` · ${k.companyReview.reviewer}`}</Badge>}<span className="text-2xs font-normal text-fg-2">v{k.version}</span></p>
                  <p className="mt-0.5 text-fg-2">{k.numerator[lang]}{k.denominator && <> ÷ {k.denominator[lang]}</>}{k.base && k.base !== 100 && <> × {fmt.num(k.base)}</>}{k.base === 100 && ' × 100%'}</p>
                  <p className="text-2xs text-fg-3">{o.scope}: {k.scope[lang]} · {o.source}: {k.source}</p>
                </li>))}</ul>
            </Panel>
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}
