/* The register of documents sent to and received from the client (F-3; legacy fmrRegister and the secretariat log):
   every form sent with its outgoing letter number (given automatically when none is typed), every answer received with
   the client's letter reference, every document received from the client, and the minutes of meeting with their
   official number. Waiting and overdue answers stand out; the register exports to CSV for the secretariat. The full
   letters register (any letter, not only forms) comes with the correspondence module, which will read the same records. */
import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, FileSignature, Repeat2, Search } from 'lucide-react';
import { Badge, Button, KpiTile, Panel, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { useProjects } from '@/lib/project';
import { useUnits } from '@/lib/context';
import { navigate } from '@/lib/router';
import { RowLink } from '@/lib/row-link';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { loc, numberOf, useFormCatalogue, type CatalogueForm, type SubmissionSummary } from './model';

type Dir = 'out' | 'in' | 'internal';
interface Entry {
  key: string; dir: Dir; date: string; ref: string | null; form: SubmissionSummary; c: CatalogueForm | undefined;
  what: 'sent' | 'answer' | 'received' | 'minutes'; due: string | null; overdue: boolean; waiting: boolean; result: string | null; signed: boolean;
}

export function CorrespondencePage() {
  const { t, lang, fmt } = useT();
  const cat = useFormCatalogue();
  const r = useResource((signal) => api<{ items: SubmissionSummary[] }>('GET', '/forms/submissions', { signal }), [], ['forms']);
  const projects = useProjects();
  const units = useUnits();
  const [dir, setDir] = useState<Dir | 'all'>('all');
  const [only, setOnly] = useState<'' | 'waiting' | 'overdue'>('');
  const [project, setProject] = useState('');
  const [q, setQ] = useState('');
  const where = (s: SubmissionSummary) => projects.data?.items.find((p) => p.id === s.projectId)?.code ?? units.data?.items.find((u) => u.id === s.operationalUnitId)?.code ?? t.forms.companyWide;

  const entries = useMemo(() => {
    const out: Entry[] = [];
    const byKey = new Map((cat.data ?? []).map((c) => [c.key, c]));
    for (const s of r.data?.items ?? []) {
      if (s.status === 'voided' || s.status === 'draft') continue;
      const c = byKey.get(s.form);
      const signed = !!(s.archive?.no);
      if (s.client.sentOn) out.push({ key: `${s.id}-out`, dir: 'out', date: s.client.sentOn, ref: s.client.sentRef ?? null, form: s, c, what: 'sent', due: s.client.dueOn, overdue: s.client.overdue, waiting: s.client.status === 'sent', result: null, signed });
      if (s.client.answeredOn) out.push({ key: `${s.id}-in`, dir: 'in', date: s.client.answeredOn, ref: s.client.answerRef ?? null, form: s, c, what: 'answer', due: null, overdue: false, waiting: false, result: s.client.result, signed });
      if (c?.incoming) out.push({ key: `${s.id}-recv`, dir: 'in', date: (s.submittedAt ?? s.createdAt).slice(0, 10), ref: numberOf(s), form: s, c, what: 'received', due: null, overdue: false, waiting: false, result: null, signed });
      if (s.form === 'minutes' && s.status === 'final') out.push({ key: `${s.id}-mn`, dir: 'internal', date: (s.submittedAt ?? s.createdAt).slice(0, 10), ref: s.archive?.no ?? numberOf(s), form: s, c, what: 'minutes', due: null, overdue: false, waiting: false, result: null, signed });
    }
    return out.sort((a, b) => b.date.localeCompare(a.date) || (b.ref ?? '').localeCompare(a.ref ?? ''));
  }, [r.data, cat.data]);

  const needle = q.trim().toLowerCase();
  const shown = entries.filter((e) => (dir === 'all' || e.dir === dir) && (!only || (only === 'waiting' ? e.waiting : e.overdue)) && (!project || e.form.projectId === project)
    && (!needle || `${e.ref ?? ''} ${numberOf(e.form) ?? ''} ${e.form.title} ${loc(e.c?.name, lang)}`.toLowerCase().includes(needle)));
  const month = new Date().toISOString().slice(0, 7);
  const k = {
    out: entries.filter((e) => e.dir === 'out' && e.date.startsWith(month)).length, in: entries.filter((e) => e.dir === 'in' && e.date.startsWith(month)).length,
    waiting: entries.filter((e) => e.waiting).length, overdue: entries.filter((e) => e.overdue).length,
  };
  const resultText = (e: Entry) => (e.result && e.c?.client ? ((t.forms.client.results as Record<string, Record<string, string>>)[e.c.client.kind]?.[e.result] ?? e.result) : null);
  const what = (e: Entry) => (t.corr.what as Record<string, string>)[e.what];

  /* CSV for the secretariat; cells that a spreadsheet would read as a formula are neutralised (SECURITY_ARCHITECTURE 7-5) */
  const exportCsv = () => {
    const cell = (v: string | null | undefined) => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = `'${x}`; return `"${x.replace(/"/g, '""')}"`; };
    const head = [t.corr.cols.date, t.corr.cols.dir, t.corr.cols.ref, t.corr.cols.what, t.corr.cols.form, t.corr.cols.subject, t.corr.cols.where, t.corr.cols.due, t.corr.cols.answer];
    const rows = shown.map((e) => [e.date, (t.corr.dirs as Record<string, string>)[e.dir], e.ref, what(e), `${numberOf(e.form) ?? ''} ${loc(e.c?.name, lang)}`.trim(), e.form.title, where(e.form), e.due, resultText(e)]);
    const blob = new Blob(['﻿' + [head, ...rows].map((x) => x.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `register-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const projectIds = [...new Set(entries.map((e) => e.form.projectId).filter((x): x is string => !!x))];
  const DirIcon = { out: ArrowUpRight, in: ArrowDownLeft, internal: Repeat2 };

  return (
    <Shell crumbs={[{ label: t.forms.title, path: '/forms' }, { label: t.corr.title }]}>
      <PageHeader title={t.corr.title} sub={t.corr.sub}>
        <Button variant="secondary" disabled={!shown.length} onClick={exportCsv}><Download className="size-4" />{t.corr.export}</Button>
      </PageHeader>
      <Loaded r={r}>{() => (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiTile label={t.corr.kpi.out} value={fmt.num(k.out)} icon={<ArrowUpRight />} onClick={() => { setDir('out'); setOnly(''); }} />
            <KpiTile label={t.corr.kpi.in} value={fmt.num(k.in)} icon={<ArrowDownLeft />} onClick={() => { setDir('in'); setOnly(''); }} />
            <KpiTile label={t.corr.kpi.waiting} value={fmt.num(k.waiting)} onClick={() => { setDir('out'); setOnly('waiting'); }} />
            <KpiTile label={t.corr.kpi.overdue} value={fmt.num(k.overdue)} tone={k.overdue ? 'danger' : undefined} onClick={() => { setDir('out'); setOnly('overdue'); }} />
          </div>
          <Panel flush>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <Segmented ariaLabel={t.corr.cols.dir} value={dir} onChange={setDir} options={[{ value: 'all', label: t.corr.dirs.all }, { value: 'out', label: t.corr.dirs.out }, { value: 'in', label: t.corr.dirs.in }, { value: 'internal', label: t.corr.dirs.internal }]} />
              <label className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.corr.search} className="h-8 w-full rounded-lg border border-line-input bg-surface ps-7 pe-2 text-sm" />
              </label>
              <select value={only} onChange={(e) => setOnly(e.target.value as typeof only)} aria-label={t.corr.cols.answer} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">
                <option value="">{t.corr.allStates}</option><option value="waiting">{t.corr.kpi.waiting}</option><option value="overdue">{t.corr.kpi.overdue}</option>
              </select>
              {projectIds.length > 1 && (
                <select value={project} onChange={(e) => setProject(e.target.value)} aria-label={t.corr.cols.where} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">
                  <option value="">{t.actions.allProjects}</option>
                  {projectIds.map((p) => { const x = projects.data?.items.find((y) => y.id === p); return <option key={p} value={p}>{x ? `${x.code} — ${x.name}` : p.slice(0, 8)}</option>; })}
                </select>
              )}
            </div>
            {shown.length === 0 ? <p className="p-4 text-sm text-fg-2">{entries.length ? t.corr.noneFiltered : t.corr.none}</p> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[900px] text-sm">
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    <th>{t.corr.cols.date}</th><th>{t.corr.cols.ref}</th><th>{t.corr.cols.what}</th><th>{t.corr.cols.subject}</th><th>{t.corr.cols.where}</th><th>{t.corr.cols.due}</th><th>{t.corr.cols.answer}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {shown.map((e) => {
                      const Icon = DirIcon[e.dir];
                      return (
                        <tr key={e.key} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/forms/${e.form.id}`)}>
                          <td className="num whitespace-nowrap text-xs">{fmt.date(e.date)}</td>
                          <td className="whitespace-nowrap text-xs"><span className="inline-flex items-center gap-1.5"><Icon className={cn('size-3.5', e.dir === 'out' ? 'text-accent-text' : e.dir === 'in' ? 'text-success' : 'text-fg-2')} /><RowLink to={`/forms/${e.form.id}`} className="num"><span dir="ltr">{e.ref ?? '—'}</span></RowLink></span></td>
                          <td className="text-xs">{what(e)}{e.signed && <FileSignature className="ms-1 inline size-3 text-success" aria-label={t.files.signedBadge} />}</td>
                          <td className="max-w-[340px]"><span className="block truncate"><bdi>{e.form.title}</bdi></span><span className="block truncate text-2xs text-fg-2"><span dir="ltr">{numberOf(e.form)}</span> · {loc(e.c?.name, lang)}</span></td>
                          <td className="text-xs" dir="ltr">{where(e.form)}</td>
                          <td className="num whitespace-nowrap text-xs">{e.due ? <span className={e.overdue ? 'font-medium text-danger' : ''}>{fmt.date(e.due)}</span> : '—'}</td>
                          <td className="text-xs">{e.dir === 'out' ? (e.waiting ? <Badge tone={e.overdue ? 'danger' : 'info'}>{e.overdue ? t.forms.overdue : t.forms.clientStatuses.sent}</Badge> : <Badge tone="success">{t.forms.clientStatuses.closed}</Badge>) : resultText(e) ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <p className="text-xs text-fg-2">{t.corr.note}</p>
        </div>
      )}</Loaded>
    </Shell>
  );
}
