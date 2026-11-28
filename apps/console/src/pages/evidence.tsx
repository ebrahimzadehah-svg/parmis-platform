/* Product readiness evidence (ADR-051, gate 7). Reads the evidence file that tools/qa/readiness.mjs writes from real
   runs (unit tests, browser tests, the server selftest on staging) and from the quality registers (defects, gates,
   specialist validation), published with the console. Nothing on this page is typed by hand; when no evidence was
   published, it says so. */
import type { ReactNode } from 'react';
import { CheckCircle2, CircleDashed, FlaskConical, Globe, Server, ShieldAlert, XCircle } from 'lucide-react';
import { Badge, EmptyState, KpiTile, Panel, cn, type Tone } from '@pax/ui';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { Loaded } from './common';

interface Count { total: number; passed: number; failed?: number }
interface Evidence {
  generatedAt: string; commit: string; branch: string; dirty: boolean; durationS: number;
  unit: Count & { files: number; byModule: Record<string, Count>; failures: { where: string; title: string }[] };
  browser: (Count & { label: 'web' | 'console' | 'staging'; environment: string; tests: { title: string; file: string; status: string; ms: number; module: string }[] })[];
  selftest: null | (Count & { environment: string; failures: string[]; byModule: Record<string, Count> });
  defects: { total: number; open: number; openCritical: number; items: { id: string; severity: 'critical' | 'high' | 'medium' | 'low'; infrastructure: boolean; state: 'fixed' | 'open' | 'documented'; summary: string }[] };
  gates: { no: number; status: 'met' | 'partial' | 'not-met'; evidenceFa: string }[];
  validation: { total: number; byGroup: Record<string, { total: number; draft: number; sourceChecked: number; tested: number }> };
}
const GATE_TONE: Record<string, Tone> = { met: 'success', partial: 'warning', 'not-met': 'danger' };
const SEV_TONE: Record<string, Tone> = { critical: 'danger', high: 'warning', medium: 'info', low: 'neutral' };

export function EvidenceView() {
  const { t } = useT();
  const r = useResource(async (signal) => {
    const res = await fetch(`${import.meta.env.BASE_URL}qa/readiness.json`, { signal, cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as Evidence;
  }, [], ['readiness']);
  return <Loaded r={r}>{(e) => (e ? <><Board e={e} /><History /></> : <Panel><EmptyState icon={<FlaskConical />} title={t.qa.none} hint={t.qa.noneHint} /></Panel>)}</Loaded>;
}

interface Run { file: string; generatedAt: string; commit: string; dirty: boolean; unit: Count | null; browser: (Count & { label: string })[]; selftest: Count | null; defectsOpen: number; gatesMet: number; gates: number }
/* every published evidence, newest first (kept on the server by the console's publication) */
function History() {
  const { t, fmt } = useT();
  const q = t.qa;
  const r = useResource(async (signal) => {
    const res = await fetch(`${import.meta.env.BASE_URL}qa/history.json`, { signal, cache: 'no-store' });
    return res.ok ? ((await res.json()) as { runs: Run[] }) : { runs: [] };
  }, [], ['readiness']);
  const runs = r.data?.runs ?? [];
  if (runs.length === 0) return null;
  const cell = (c: Count | null | undefined) => (c ? <span className={cn('num font-semibold', c.passed === c.total ? 'text-success' : 'text-danger')}>{fmt.num(c.passed)}/{fmt.num(c.total)}</span> : <span className="text-fg-3">—</span>);
  return (
    <div className="mt-4">
      <Panel title={q.history} flush>
        <div className="overflow-x-auto scroll-thin"><table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-4 [&>th]:py-2 [&>th]:text-start [&>th]:font-semibold"><th>{q.when}</th><th>{q.commit}</th><th>{q.unitShort}</th><th>{q.browserShort}</th><th>{q.selftestShort}</th><th>{q.defects}</th><th>{q.gates}</th></tr></thead>
          <tbody className="divide-y divide-line">{runs.map((x) => {
            const bw = x.browser.reduce((a, b) => ({ total: a.total + b.total, passed: a.passed + b.passed }), { total: 0, passed: 0 });
            return <tr key={x.file} className="[&>td]:px-4 [&>td]:py-2"><td className="num text-xs">{fmt.dateTime(x.generatedAt)}</td><td className="num text-xs" dir="ltr">{x.commit}{x.dirty && ' *'}</td><td>{cell(x.unit)}</td><td>{cell(bw.total ? bw : null)}</td><td>{cell(x.selftest)}</td><td className="num">{fmt.num(x.defectsOpen)}</td><td className="num">{fmt.num(x.gatesMet)}/{fmt.num(x.gates)}</td></tr>;
          })}</tbody>
        </table></div>
      </Panel>
    </div>
  );
}

function Board({ e }: { e: Evidence }) {
  const { t, lang, fmt, fill } = useT();
  const q = t.qa;
  const bw = e.browser.reduce((a, b) => ({ total: a.total + b.total, passed: a.passed + b.passed }), { total: 0, passed: 0 });
  const met = e.gates.filter((g) => g.status === 'met').length;
  const modules = [...new Set([...Object.keys(e.unit.byModule), ...Object.keys(e.selftest?.byModule ?? {}), ...e.browser.flatMap((b) => b.tests.map((x) => x.module))])].sort();
  const ok = (c?: Count) => (c ? <span className={cn('num font-semibold', c.passed === c.total ? 'text-success' : 'text-danger')}>{fmt.num(c.passed)}/{fmt.num(c.total)}</span> : <span className="text-fg-3">—</span>);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-fg-2">{fill(q.stamp, { d: fmt.dateTime(e.generatedAt), c: e.commit, b: e.branch, s: fmt.num(e.durationS) })}{e.dirty && <Badge className="ms-2" tone="warning">{q.dirty}</Badge>}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <KpiTile label={q.unit} value={`${fmt.num(e.unit.passed)}/${fmt.num(e.unit.total)}`} sub={fill(q.files, { n: fmt.num(e.unit.files) })} tone={e.unit.failed ? 'danger' : 'success'} icon={e.unit.failed ? <XCircle className="size-3.5" /> : <CheckCircle2 className="size-3.5" />} />
        <KpiTile label={q.browser} value={bw.total ? `${fmt.num(bw.passed)}/${fmt.num(bw.total)}` : '—'} sub={q.browserEnv} tone={bw.total && bw.passed === bw.total ? 'success' : 'warning'} icon={<Globe className="size-3.5" />} />
        <KpiTile label={q.selftest} value={e.selftest ? `${fmt.num(e.selftest.passed)}/${fmt.num(e.selftest.total)}` : '—'} sub={e.selftest ? q.selftestEnv : q.notRun} tone={e.selftest ? (e.selftest.passed === e.selftest.total ? 'success' : 'danger') : 'warning'} icon={<Server className="size-3.5" />} />
        <KpiTile label={q.defects} value={fmt.num(e.defects.open)} sub={fill(q.defectsSub, { t: fmt.num(e.defects.total), c: fmt.num(e.defects.openCritical) })} tone={e.defects.openCritical ? 'danger' : e.defects.open ? 'warning' : 'success'} icon={<ShieldAlert className="size-3.5" />} />
        <KpiTile label={q.gates} value={`${fmt.num(met)}/${fmt.num(e.gates.length)}`} sub={q.gatesSub} tone={met === e.gates.length ? 'success' : 'warning'} icon={<CircleDashed className="size-3.5" />} />
      </div>

      <Panel title={q.gatesTitle} flush>
        <ol className="divide-y divide-line">{e.gates.map((g) => (
          <li key={g.no} className="flex flex-wrap items-start gap-3 px-4 py-3">
            <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-fg text-xs font-bold text-surface">{fmt.num(g.no)}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{(q.gateNames as Record<string, string>)[String(g.no)]}</p>
              {lang === 'fa' && g.evidenceFa && <p className="mt-0.5 text-xs text-fg-2">{g.evidenceFa}</p>}
            </div>
            <Badge tone={GATE_TONE[g.status]}>{q.gateStatus[g.status]}</Badge>
          </li>))}</ol>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title={q.byModule} flush>
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-4 [&>th]:py-2 [&>th]:text-start [&>th]:font-semibold"><th>{q.module}</th><th>{q.unitShort}</th><th>{q.browserShort}</th><th>{q.selftestShort}</th></tr></thead>
            <tbody className="divide-y divide-line">{modules.map((m) => {
              const br = e.browser.flatMap((b) => b.tests).filter((x) => x.module === m);
              return <tr key={m} className="[&>td]:px-4 [&>td]:py-2"><td className="font-medium" dir="ltr">{m}</td><td>{ok(e.unit.byModule[m])}</td><td>{br.length ? ok({ total: br.length, passed: br.filter((x) => x.status === 'passed').length }) : ok()}</td><td>{ok(e.selftest?.byModule[m])}</td></tr>;
            })}</tbody>
          </table>
          <p className="border-t border-line px-4 py-2 text-2xs text-fg-2">{q.moduleNote}</p>
        </Panel>
        <Panel title={q.validation} flush>
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-4 [&>th]:py-2 [&>th]:text-start [&>th]:font-semibold"><th>{q.group}</th><th>{q.total}</th><th>{q.draft}</th><th>{q.sourceChecked}</th><th>{q.tested}</th></tr></thead>
            <tbody className="divide-y divide-line">{Object.entries(e.validation.byGroup).map(([g, v]) => (
              <tr key={g} className="num [&>td]:px-4 [&>td]:py-2"><td className="font-medium">{(q.groups as Record<string, string>)[g] ?? g}</td><td>{fmt.num(v.total)}</td><td className={cn(v.draft && 'text-warning')}>{fmt.num(v.draft)}</td><td>{fmt.num(v.sourceChecked)}</td><td>{fmt.num(v.tested)}</td></tr>))}</tbody>
          </table>
          <p className="border-t border-line px-4 py-2 text-2xs text-fg-2">{q.validationNote}</p>
        </Panel>
      </div>

      <Panel title={q.defectsTitle} flush>
        <ul className="divide-y divide-line">{[...e.defects.items].reverse().map((d) => (
          <li key={d.id} className="flex flex-wrap items-start gap-2 px-4 py-2.5 text-sm">
            <span className="num w-16 shrink-0 font-semibold" dir="ltr">{d.id}</span>
            <Badge tone={SEV_TONE[d.severity]}>{q.severity[d.severity]}</Badge>
            <Badge tone={d.state === 'fixed' ? 'success' : d.state === 'open' ? 'danger' : 'neutral'}>{q.state[d.state]}</Badge>
            <span className="min-w-0 flex-1 text-xs text-fg-2" dir="auto">{d.summary}</span>
          </li>))}</ul>
      </Panel>

      {[...e.unit.failures.map((f) => `${f.where} — ${f.title}`), ...(e.selftest?.failures ?? []), ...e.browser.flatMap((b) => b.tests.filter((x) => x.status !== 'passed').map((x) => `${b.label}: ${x.title}`))].length > 0 && (
        <Panel title={q.failures}><ul className="list-disc ps-5 text-xs">{[...e.unit.failures.map((f) => `${f.where} — ${f.title}`), ...(e.selftest?.failures ?? []), ...e.browser.flatMap((b) => b.tests.filter((x) => x.status !== 'passed').map((x) => `${b.label}: ${x.title}`))].map((x, i) => <li key={i} dir="ltr">{x}</li>)}</ul></Panel>)}

      <Note>{q.honesty}</Note>
    </div>
  );
}
function Note({ children }: { children: ReactNode }) { return <p className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-xs text-fg">{children}</p>; }
