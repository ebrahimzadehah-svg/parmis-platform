/* HAZOP study workspace — CONCEPT (specialist module, not built). Layout follows LivePHA / PHA-Pro: node tree at the
   start, worksheet of parameter × guideword deviations with causes, consequences, safeguards (IPL), severity,
   likelihood and risk before and after safeguards, recommendations; 5×5 risk matrix that filters rows; registers with
   deduplicated causes, safeguards and recommendations; tree view for review and mobile; tracked actions.
   All study data is synthetic (src/data/hazop.ts); nothing is saved. */
import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle, BookOpen, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, Clock, Download, FileText, FlaskConical, GitBranch,
  ListTree, Search, ShieldCheck, Table2, Tag, Users, X, XCircle,
} from 'lucide-react';
import {
  Button, cn, Dialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger, SheetContent, Switch, Tabs, TabsContent,
  TabsList, TabsTrigger, Tooltip,
} from '@pax/ui';
import { Shell } from '../shell/shell';
import { useFmt, useL } from '../lib/i18n';
import { person, project } from '../data/core';
import { Av, Concept, Pill, Seg } from '../ui/kit';
import {
  cause, CAUSES, guide, GUIDEWORDS, mitigatedL, NODES, PARAMS, RECS, RISK_BG, RISK_LABEL, riskCat, ROWS, safeguard, SAFEGUARDS, STUDY,
  type Guide, type HzRow, type RecStatus,
} from '../data/hazop';

const TODAY = '2026-11-27';
const devKey = (r: HzRow) => `${r.node}:${r.param}:${r.guide}`;
const maxBy = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((a, b) => (f(b) > f(a) ? b : a));

function RiskCell({ S, L, compact }: { S: number; L: number; compact?: boolean }) {
  const { L: tr, t } = useL();
  const f = useFmt();
  const c = riskCat(S, L);
  return (
    <span className={cn('inline-flex items-center justify-center gap-1 rounded font-semibold text-fg', compact ? 'h-5 min-w-9 px-1 text-[11px]' : 'h-6 min-w-12 px-1.5 text-xs')} style={{ background: RISK_BG[c] }}
      title={`${t('ریسک', 'Risk', 'Risque')} ${tr(RISK_LABEL[c].label)} (${f.num(S)}×${f.num(L)})`}>
      <span className="num">{f.num(S * L)}</span><span className="text-[10px] font-medium opacity-80">{tr(RISK_LABEL[c].short)}</span>
    </span>
  );
}

function useRecMeta() {
  const { t } = useL();
  return {
    open: { l: t('باز', 'Open', 'Ouverte'), tone: 'info' as const, I: CircleDashed },
    progress: { l: t('در جریان', 'In progress', 'En cours'), tone: 'warning' as const, I: Clock },
    done: { l: t('انجام‌شده', 'Done', 'Terminée'), tone: 'success' as const, I: CheckCircle2 },
    rejected: { l: t('رد شده', 'Rejected', 'Rejetée'), tone: 'neutral' as const, I: XCircle },
  } satisfies Record<RecStatus, { l: string; tone: 'info' | 'warning' | 'success' | 'neutral'; I: typeof Clock }>;
}

export function HazopScreen() {
  const { t, L } = useL();
  const f = useFmt();
  const [view, setView] = useState<'sheet' | 'tree'>(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'tree' : 'sheet'));
  const [node, setNode] = useState<string>('all');
  const [guides, setGuides] = useState<Set<Guide>>(new Set());
  const [cell, setCell] = useState<{ S: number; L: number } | null>(null);
  const [mode, setMode] = useState<'raw' | 'mit'>('raw');
  const [q, setQ] = useState('');
  const [residual, setResidual] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [recStatus, setRecStatus] = useState<Record<string, RecStatus>>(() => Object.fromEntries(RECS.map((r) => [r.id, r.status])));
  const [regOpen, setRegOpen] = useState(false);
  const [regTab, setRegTab] = useState<'causes' | 'safeguards' | 'recs'>('causes');
  const [openNodes, setOpenNodes] = useState<Set<string>>(new Set(['n1']));
  const [selRow, setSelRow] = useState<string | null>(null);

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return ROWS.filter((r) => (node === 'all' || r.node === node)
      && (!guides.size || guides.has(r.guide))
      && (!cell || (r.S === cell.S && (mode === 'raw' ? r.L : mitigatedL(r)) === cell.L))
      && (!residual || riskCat(r.S, mitigatedL(r)) === 'high' || riskCat(r.S, mitigatedL(r)) === 'veryhigh')
      && (!ql || [L(cause(r.cause).text), L(r.consequence), ...r.safeguards.map((s) => `${safeguard(s).tag} ${L(safeguard(s).text)}`), ...r.recs.map((x) => L(RECS.find((y) => y.id === x)!.text))].some((s) => s.toLowerCase().includes(ql))));
  }, [node, guides, cell, mode, residual, q, L]);
  const groups = useMemo(() => {
    const m = new Map<string, HzRow[]>();
    for (const r of rows) { const k = devKey(r); const g = m.get(k); if (g) g.push(r); else m.set(k, [r]); }
    return [...m.entries()];
  }, [rows]);
  const scoped = ROWS.filter((r) => node === 'all' || r.node === node);
  const toggle = <T,>(s: Set<T>, v: T) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  const devLabel = (r: HzRow) => `${L(PARAMS[r.param])} — ${L(guide(r.guide).label)}`;
  const anyFilter = node !== 'all' || guides.size > 0 || !!cell || residual || !!q;
  const clearAll = () => { setNode('all'); setGuides(new Set()); setCell(null); setResidual(false); setQ(''); };

  const side = (
    <>
      <RiskMatrix rows={scoped} mode={mode} setMode={setMode} cell={cell} onCell={(c) => setCell((x) => (x && c && x.S === c.S && x.L === c.L ? null : c))} />
      <ActionsPanel recStatus={recStatus} setRecStatus={setRecStatus} />
    </>
  );

  return (
    <Shell full projectId="p3" crumbs={[{ label: <span className="ltr">{project('p3').code}</span>, screen: 'project' }, { label: t('ریسک و ایمنی فرایند', 'Risk and process safety', 'Risques et sécurité procédés') }, { label: 'HAZOP' }]}>
      {/* honest concept banner */}
      <div className="concept-stripe flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning/40 bg-warning-soft px-4 py-2">
        <FlaskConical className="size-4 text-warning" />
        <span className="text-sm font-semibold text-warning">{t('ماژول تخصصی — ساخته نشده', 'Specialist module — not built', 'Module spécialisé — non développé')}</span>
        <span className="text-xs text-fg-2">{t('طرح مفهومی فضای کار HAZOP برای بازبینی، با الگوی LivePHA و PHA-Pro. مطالعه، گره‌ها و ریسک‌ها ساختگی‌اند و چیزی ذخیره نمی‌شود.', 'A concept of the HAZOP workspace for review, modelled on LivePHA and PHA-Pro. The study, nodes and risks are synthetic; nothing is saved.', 'Concept de l’espace HAZOP, inspiré de LivePHA et PHA-Pro. Étude, nœuds et risques fictifs ; rien n’est enregistré.')}</span>
        <span className="flex-1" /><Concept />
      </div>

      {/* session header */}
      <div className="shrink-0 border-b border-line bg-surface px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-fg-2">
              <span className="ltr font-medium">{project('p3').code}</span><span>·</span><span>{L(project('p3').name)}</span><span>·</span>
              <span className="ltr rounded bg-surface-2 px-1.5 py-0.5">{STUDY.ref}</span>
            </div>
            <h1 className="text-[length:var(--h1)] font-semibold tracking-tight">{t('مطالعه‌ی HAZOP', 'HAZOP study', 'Étude HAZOP')} — {L(STUDY.title)}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-2">
              <span className="inline-flex items-center gap-1"><Tag className="size-3.5" />{t('بازنگری', 'Revision', 'Révision')} <span className="ltr font-medium text-fg">{STUDY.revision}</span></span>
              <span className="inline-flex items-center gap-1"><CalendarDays className="size-3.5" />{t('جلسه', 'Session', 'Séance')} <span className="num font-medium text-fg">{f.num(STUDY.session)}/{f.num(STUDY.sessions)}</span> · <span className="num">{f.date(STUDY.date)}</span></span>
              <span className="inline-flex items-center gap-1"><BookOpen className="size-3.5" />{t('روش', 'Method', 'Méthode')} <span className="ltr">{STUDY.method}</span></span>
              <span className="inline-flex items-center gap-1"><GitBranch className="size-3.5" /><span className="num">{f.num(NODES.length)}</span> {t('گره', 'nodes', 'nœuds')} · <span className="num">{f.num(ROWS.length)}</span> {t('سناریو', 'scenarios', 'scénarios')}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Seg label={t('نما', 'View', 'Vue')} value={view} onChange={setView} items={[{ v: 'sheet', l: t('کاربرگ', 'Worksheet', 'Feuille'), icon: <Table2 /> }, { v: 'tree', l: t('نمای درختی', 'Tree view', 'Arborescence'), icon: <ListTree /> }]} />
            <Button size="sm" variant="secondary" onClick={() => setRegOpen(true)}><BookOpen className="size-3.5" />{t('دفترها', 'Registers', 'Registres')}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="secondary"><Download className="size-3.5" />{t('خروجی', 'Export', 'Exporter')}<span className="rounded border border-dashed border-warning px-1 text-[10px] text-warning">{t('مفهومی', 'Concept', 'Concept')}</span></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>{t('خروجی‌ها در این طرح ساخته نشده‌اند', 'Exports are not built in this concept', 'Exports non développés dans ce concept')}</DropdownMenuLabel>
                {[t('کاربرگ PDF (قالب IEC 61882)', 'Worksheet PDF (IEC 61882 layout)', 'Feuille PDF (format IEC 61882)'), t('Excel سازگار با PHA-Pro', 'Excel (PHA-Pro compatible)', 'Excel (compatible PHA-Pro)'), t('فهرست اقدامات', 'Action list', 'Liste d’actions'), t('ورودی LOPA', 'LOPA input', 'Entrée LOPA')].map((x) => (
                  <DropdownMenuItem key={x} disabled><FileText className="size-4" />{x}<span className="ms-auto text-[10px] text-warning">{t('مفهومی', 'Concept', 'Concept')}</span></DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-fg-2"><Users className="size-3.5" />{t('تیم', 'Team', 'Équipe')}</span>
          {STUDY.team.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1.5 rounded-full border border-line py-0.5 ps-0.5 pe-2 text-xs">
              <Av id={m.id} size={20} /><span className="font-medium">{person(m.id).name}</span><span className="text-fg-2">{L(m.role)}</span>
            </span>
          ))}
        </div>
      </div>

      {/* guideword library and filters */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2">
        <span className="text-xs font-medium text-fg-2">{t('کلیدواژه‌ها', 'Guidewords', 'Mots-guides')}</span>
        <div className="flex flex-wrap gap-1">
          {GUIDEWORDS.map((g) => {
            const on = guides.has(g.id);
            const n = scoped.filter((r) => r.guide === g.id).length;
            return (
              <Tooltip key={g.id} content={L(g.hint)}>
                <button type="button" aria-pressed={on} onClick={() => setGuides((s) => toggle(s, g.id))}
                  className={cn('inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs', on ? 'border-accent bg-accent-soft font-medium text-accent-text' : 'border-line text-fg hover:border-line-strong', !n && 'opacity-50')}>
                  {on && <CheckCircle2 className="size-3" />}{L(g.label)}<span className="num text-[10px] text-fg-3">{f.num(n)}</span>
                </button>
              </Tooltip>
            );
          })}
        </div>
        <span className="flex-1" />
        <label className="inline-flex items-center gap-2 text-xs text-fg-2"><Switch checked={residual} onCheckedChange={setResidual} />{t('فقط ریسک باقیمانده‌ی زیاد', 'Only high residual risk', 'Risque résiduel élevé seulement')}</label>
        <label className="relative flex w-full items-center sm:w-56">
          <Search className="pointer-events-none absolute start-2 size-3.5 text-fg-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('علت، پیامد، تگ…', 'Cause, consequence, tag…', 'Cause, conséquence, repère…')} className="h-7 w-full rounded-md border border-line bg-surface-2 ps-7 pe-2 text-xs outline-none focus:border-line-strong" aria-label={t('جست‌وجو', 'Search', 'Rechercher')} />
        </label>
      </div>
      {anyFilter && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-surface-2 px-4 py-1.5 text-xs">
          <span className="num text-fg-2">{t(`${f.num(rows.length)} از ${f.num(ROWS.length)} سناریو`, `${f.num(rows.length)} of ${f.num(ROWS.length)} scenarios`, `${f.num(rows.length)} sur ${f.num(ROWS.length)} scénarios`)}</span>
          {node !== 'all' && <FilterTag onClear={() => setNode('all')}>{t('گره', 'Node', 'Nœud')} <span className="ltr">{NODES.find((n) => n.id === node)!.no}</span></FilterTag>}
          {cell && <FilterTag onClear={() => setCell(null)}>{mode === 'raw' ? t('پیش از حفاظ', 'Before safeguards', 'Avant barrières') : t('پس از حفاظ', 'After safeguards', 'Après barrières')}: S<span className="num">{f.num(cell.S)}</span> × L<span className="num">{f.num(cell.L)}</span></FilterTag>}
          {[...guides].map((g) => <FilterTag key={g} onClear={() => setGuides((s) => toggle(s, g))}>{L(guide(g).label)}</FilterTag>)}
          {residual && <FilterTag onClear={() => setResidual(false)}>{t('ریسک باقیمانده‌ی زیاد', 'High residual', 'Résiduel élevé')}</FilterTag>}
          {q && <FilterTag onClear={() => setQ('')}>“{q}”</FilterTag>}
          <button type="button" onClick={clearAll} className="ms-1 text-accent-text hover:underline">{t('پاک کردن همه', 'Clear all', 'Tout effacer')}</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* node tree */}
        <nav className="thin-scroll hidden w-[272px] shrink-0 overflow-y-auto border-e border-line bg-surface p-2 lg:block" aria-label={t('گره‌ها', 'Nodes', 'Nœuds')}>
          <button type="button" onClick={() => setNode('all')} aria-current={node === 'all' ? 'true' : undefined}
            className={cn('mb-1 flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm', node === 'all' ? 'bg-accent-soft font-medium text-accent-text' : 'hover:bg-surface-2')}>
            <GitBranch className="size-4" /><span className="flex-1">{t('همه‌ی گره‌ها', 'All nodes', 'Tous les nœuds')}</span><span className="num text-xs text-fg-2">{f.num(ROWS.length)}</span>
          </button>
          {NODES.map((n) => {
            const open = openNodes.has(n.id); const nr = ROWS.filter((r) => r.node === n.id);
            const worst = maxBy(nr, (r) => r.S * r.L);
            return (
              <div key={n.id} className="mb-1">
                <div className={cn('flex items-start gap-1 rounded-md', node === n.id ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                  <button type="button" onClick={() => setOpenNodes((s) => toggle(s, n.id))} aria-expanded={open} className="mt-1.5 rounded p-0.5 text-fg-2 hover:text-fg" aria-label={open ? t('بستن', 'Collapse', 'Replier') : t('باز کردن', 'Expand', 'Déplier')}>
                    {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5 rtl:-scale-x-100" />}
                  </button>
                  <button type="button" onClick={() => setNode(n.id)} aria-current={node === n.id ? 'true' : undefined} className="min-w-0 flex-1 py-1.5 pe-2 text-start">
                    <span className="flex items-center gap-1.5"><span className="ltr rounded bg-surface-3 px-1 text-[11px] font-semibold">{n.no}</span><span className="num ms-auto text-[11px] text-fg-2">{f.num(nr.length)}</span><RiskCell S={worst.S} L={worst.L} compact /></span>
                    <span className={cn('mt-1 block text-[13px] leading-snug', node === n.id && 'font-medium text-accent-text')}>{L(n.title)}</span>
                  </button>
                </div>
                {open && (
                  <dl className="ms-6 mt-1 mb-2 flex flex-col gap-1.5 border-s border-line ps-3 text-xs">
                    <div><dt className="text-fg-3">{t('هدف طراحی', 'Design intent', 'Intention de conception')}</dt><dd className="text-fg-2">{L(n.intent)}</dd></div>
                    <div className="flex gap-3">
                      <div><dt className="text-fg-3">P&ID</dt><dd className="ltr inline-flex items-center gap-1 font-medium text-accent-text"><FileText className="size-3" />{n.pid}</dd></div>
                      <div><dt className="text-fg-3">{t('تگ نقشه', 'Drawing tag', 'Repère')}</dt><dd className="ltr font-medium">{n.tag}</dd></div>
                    </div>
                    <div><dt className="text-fg-3">{t('شرایط طراحی', 'Design conditions', 'Conditions de calcul')}</dt><dd className="ltr text-start text-fg-2">{n.design}</dd></div>
                  </dl>
                )}
              </div>
            );
          })}
        </nav>

        {/* worksheet / tree */}
        <div className="thin-scroll min-w-0 flex-1 overflow-auto bg-canvas">
          <div className="flex flex-col gap-3 p-3 xl:hidden">
            <select value={node} onChange={(e) => setNode(e.target.value)} className="h-8 rounded-md border border-line bg-surface px-2 text-sm lg:hidden" aria-label={t('گره', 'Node', 'Nœud')}>
              <option value="all">{t('همه‌ی گره‌ها', 'All nodes', 'Tous les nœuds')}</option>
              {NODES.map((n) => <option key={n.id} value={n.id}>{n.no} · {L(n.title)}</option>)}
            </select>
            <details className="rounded-[var(--radius-card)] border border-line bg-surface">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{t('ماتریس ریسک و اقدامات', 'Risk matrix and actions', 'Matrice des risques et actions')}</summary>
              <div className="flex flex-col gap-3 p-3 pt-0">{side}</div>
            </details>
          </div>
          {view === 'sheet' ? (
            <div className="p-3 pt-0 xl:pt-3">
              <div className="mb-2 flex items-center gap-2 text-xs text-fg-2">
                <span className="num">{t(`${f.num(groups.length)} انحراف`, `${f.num(groups.length)} deviations`, `${f.num(groups.length)} déviations`)}</span>
                <span className="flex-1" />
                <button type="button" onClick={() => setCollapsed(new Set())} className="hover:text-fg">{t('باز کردن همه', 'Expand all', 'Tout déplier')}</button>
                <span className="text-fg-3">·</span>
                <button type="button" onClick={() => setCollapsed(new Set(groups.map(([k]) => k)))} className="hover:text-fg">{t('بستن همه', 'Collapse all', 'Tout replier')}</button>
              </div>
              <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
                <div className="thin-scroll overflow-x-auto">
                  <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-[13px]">
                    <thead>
                      <tr className="text-xs text-fg-2">
                        {[[t('شماره', '#', 'N°'), 'w-14'], [t('علت', 'Cause', 'Cause'), 'w-[200px]'], [t('پیامد', 'Consequence', 'Conséquence'), 'w-[250px]'], [t('حفاظ‌ها', 'Safeguards', 'Barrières'), 'w-[250px]'],
                          ['S', 'w-11 text-center'], ['L', 'w-11 text-center'], [t('ریسک', 'Risk', 'Risque'), 'w-16 text-center'], ['L′', 'w-11 text-center'], [t('باقیمانده', 'Residual', 'Résiduel'), 'w-[72px] text-center'], [t('توصیه‌ها', 'Recommendations', 'Recommandations'), '']].map(([l, c]) => (
                          <th key={l} scope="col" className={cn('sticky top-0 z-10 border-b border-line bg-surface-2 px-2.5 py-2 text-start font-medium', c)}>
                            {l === 'S' ? <Tooltip content={t('شدت پیامد (۱ تا ۵)', 'Severity (1–5)', 'Gravité (1–5)')}><span>S</span></Tooltip> : l === 'L' ? <Tooltip content={t('احتمال پیش از حفاظ‌ها', 'Likelihood before safeguards', 'Probabilité avant barrières')}><span>L</span></Tooltip> : l === 'L′' ? <Tooltip content={t('احتمال پس از لایه‌های حفاظتی مستقل (IPL)', 'Likelihood after independent protection layers (IPL)', 'Probabilité après couches de protection indépendantes')}><span>L′</span></Tooltip> : l}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map(([k, list]) => {
                        const first = list[0]!; const open = !collapsed.has(k);
                        const worst = maxBy(list, (r) => r.S * r.L); const worstRes = maxBy(list, (r) => r.S * mitigatedL(r));
                        const nd = NODES.find((n) => n.id === first.node)!;
                        return (
                          <GroupRows key={k} open={open} onToggle={() => setCollapsed((s) => toggle(s, k))}
                            head={<>
                              <span className="ltr rounded bg-surface-3 px-1 text-[11px] font-semibold">{nd.no}</span>
                              <span className="font-semibold">{devLabel(first)}</span>
                              <span className="num rounded bg-surface px-1.5 text-[11px] text-fg-2">{t(`${f.num(list.length)} علت`, `${f.num(list.length)} causes`, `${f.num(list.length)} causes`)}</span>
                              <span className="ms-2 inline-flex items-center gap-1 text-xs text-fg-2">{t('بدترین', 'worst', 'pire')} <RiskCell S={worst.S} L={worst.L} compact /> → <RiskCell S={worstRes.S} L={mitigatedL(worstRes)} compact /></span>
                            </>}>
                            {list.map((r, i) => (
                              <tr key={r.id} onClick={() => setSelRow(r.id === selRow ? null : r.id)} className={cn('cursor-pointer align-top', selRow === r.id ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                                <td className="border-b border-line px-2.5 py-2"><span className="ltr num text-xs text-fg-2">{nd.no}.{f.num(ROWS.filter((x) => x.node === r.node).indexOf(r) + 1)}</span>{i === 0 && <span className="sr-only">{devLabel(r)}</span>}</td>
                                <td className="border-b border-line px-2.5 py-2">{L(cause(r.cause).text)}</td>
                                <td className="border-b border-line px-2.5 py-2 text-fg-2">{L(r.consequence)}</td>
                                <td className="border-b border-line px-2.5 py-2"><SafeguardList ids={r.safeguards} /></td>
                                <td className="num border-b border-line px-1 py-2 text-center">{f.num(r.S)}</td>
                                <td className="num border-b border-line px-1 py-2 text-center">{f.num(r.L)}</td>
                                <td className="border-b border-line px-1 py-2 text-center"><RiskCell S={r.S} L={r.L} /></td>
                                <td className="num border-b border-line px-1 py-2 text-center">{f.num(mitigatedL(r))}</td>
                                <td className="border-b border-line px-1 py-2 text-center"><RiskCell S={r.S} L={mitigatedL(r)} /></td>
                                <td className="border-b border-line px-2.5 py-2"><RecList ids={r.recs} recStatus={recStatus} /></td>
                              </tr>
                            ))}
                          </GroupRows>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!groups.length && <p className="py-10 text-center text-sm text-fg-2">{t('سناریویی با این فیلترها نیست.', 'No scenario matches these filters.', 'Aucun scénario ne correspond.')}</p>}
              </div>
              <p className="mt-2 text-[11px] text-fg-3">{t('ریسک = شدت × احتمال روی ماتریس ۵×۵ نمونه‌ی شرکت؛ هر لایه‌ی حفاظتی مستقل (IPL) احتمال را یک پله کم می‌کند. حفاظ بدون نشان IPL در محاسبه‌ی باقیمانده لحاظ نمی‌شود.', 'Risk = severity × likelihood on the sample company 5×5 matrix; each independent protection layer (IPL) lowers likelihood by one step. Safeguards without the IPL mark do not count toward residual risk.', 'Risque = gravité × probabilité sur la matrice 5×5 ; chaque IPL réduit la probabilité d’un cran. Les barrières non IPL ne comptent pas.')}</p>
            </div>
          ) : (
            <TreeView rows={rows} recStatus={recStatus} />
          )}
        </div>

        {/* risk matrix and actions */}
        <aside className="thin-scroll hidden w-[320px] shrink-0 flex-col gap-3 overflow-y-auto border-s border-line bg-canvas p-3 xl:flex" aria-label={t('ریسک و اقدامات', 'Risk and actions', 'Risques et actions')}>{side}</aside>
      </div>

      <Registers open={regOpen} onOpenChange={setRegOpen} tab={regTab} setTab={setRegTab} recStatus={recStatus} />
    </Shell>
  );
}

/* ---------------------------------------------------------------- pieces */

function FilterTag({ children, onClear }: { children: ReactNode; onClear: () => void }) {
  const { t } = useL();
  return <span className="inline-flex h-6 items-center gap-1 rounded-md border border-line bg-surface ps-2 pe-0.5">{children}<button type="button" onClick={onClear} className="rounded p-0.5 text-fg-3 hover:bg-surface-2 hover:text-fg" aria-label={t('حذف', 'Remove', 'Retirer')}><X className="size-3" /></button></span>;
}

function GroupRows({ open, onToggle, head, children }: { open: boolean; onToggle: () => void; head: ReactNode; children: ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={10} className="border-b border-line bg-surface-2 p-0">
          <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-wrap items-center gap-2 px-2.5 py-2 text-start">
            {open ? <ChevronDown className="size-3.5 text-fg-2" /> : <ChevronRight className="size-3.5 text-fg-2 rtl:-scale-x-100" />}{head}
          </button>
        </td>
      </tr>
      {open && children}
    </>
  );
}

function SafeguardList({ ids }: { ids: string[] }) {
  const { L, t } = useL();
  return (
    <ul className="flex flex-col gap-1">
      {ids.map((id) => { const s = safeguard(id); return (
        <li key={id} className="flex items-start gap-1.5 text-xs">
          {s.ipl
            ? <span className="mt-px inline-flex shrink-0 items-center gap-0.5 rounded bg-success-soft px-1 text-[10px] font-semibold text-success" title={t('لایه‌ی حفاظتی مستقل', 'Independent protection layer', 'Couche de protection indépendante')}><ShieldCheck className="size-3" />IPL</span>
            : <span className="mt-px inline-flex shrink-0 rounded border border-line px-1 text-[10px] text-fg-3">{t('غیر IPL', 'non-IPL', 'non IPL')}</span>}
          <span><span className="ltr font-medium">{s.tag}</span>{" "}<span className="text-fg-2">{L(s.text)}</span></span>
        </li>
      ); })}
    </ul>
  );
}

function RecList({ ids, recStatus }: { ids: string[]; recStatus: Record<string, RecStatus> }) {
  const { L, t } = useL();
  const f = useFmt();
  const meta = useRecMeta();
  if (!ids.length) return <span className="text-xs text-fg-3">{t('بدون توصیه؛ حفاظ‌ها کافی دانسته شد', 'None; safeguards judged adequate', 'Aucune ; barrières jugées suffisantes')}</span>;
  return (
    <ul className="flex flex-col gap-1.5">
      {ids.map((id) => { const r = RECS.find((x) => x.id === id)!; const st = recStatus[id]!; const m = meta[st]; const overdue = (st === 'open' || st === 'progress') && r.due < TODAY; return (
        <li key={id} className="text-xs">
          <div><span className="ltr font-semibold text-accent-text">{r.no}</span>{" "}{L(r.text)}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-fg-2">
            <Av id={r.owner} size={16} /><span>{person(r.owner).name}</span>
            <span className={cn('num', overdue && 'font-medium text-danger')}>{overdue && <AlertTriangle className="me-0.5 inline size-3" />}{f.date(r.due)}</span>
            <Pill tone={m.tone}><m.I className="size-3" />{m.l}</Pill>
          </div>
        </li>
      ); })}
    </ul>
  );
}

function RiskMatrix({ rows, mode, setMode, cell, onCell }: { rows: HzRow[]; mode: 'raw' | 'mit'; setMode: (m: 'raw' | 'mit') => void; cell: { S: number; L: number } | null; onCell: (c: { S: number; L: number } | null) => void }) {
  const { t, L: tr } = useL();
  const f = useFmt();
  const count = (S: number, L: number) => rows.filter((r) => r.S === S && (mode === 'raw' ? r.L : mitigatedL(r)) === L).length;
  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t('ماتریس ریسک ۵×۵', '5×5 risk matrix', 'Matrice 5×5')}</h2>
        <Seg label={t('حالت', 'Mode', 'Mode')} value={mode} onChange={(m) => { setMode(m); onCell(null); }} items={[{ v: 'raw', l: t('پیش', 'Before', 'Avant') }, { v: 'mit', l: t('پس', 'After', 'Après') }]} />
      </div>
      <p className="mb-2 text-[11px] text-fg-2">{mode === 'raw' ? t('ریسک پیش از حفاظ‌ها؛ برای فیلتر روی خانه کلیک کنید.', 'Risk before safeguards; click a cell to filter rows.', 'Risque avant barrières ; cliquez une case pour filtrer.') : t('ریسک باقیمانده پس از IPLها؛ برای فیلتر روی خانه کلیک کنید.', 'Residual risk after IPLs; click a cell to filter rows.', 'Risque résiduel après IPL ; cliquez une case pour filtrer.')}</p>
      <div className="flex gap-1.5">
        <div className="flex w-4 items-center justify-center"><span className="-rotate-90 whitespace-nowrap text-[10px] text-fg-2">{t('شدت', 'Severity', 'Gravité')} →</span></div>
        <div className="flex-1">
          <div className="grid grid-cols-[16px_repeat(5,minmax(0,1fr))] gap-1" role="grid" aria-label={t('ماتریس ریسک', 'Risk matrix', 'Matrice des risques')}>
            {[5, 4, 3, 2, 1].map((S) => (
              <div key={S} role="row" className="contents">
                <span className="num flex items-center justify-center text-[10px] text-fg-2">{f.num(S)}</span>
                {[1, 2, 3, 4, 5].map((L) => {
                  const n = count(S, L); const c = riskCat(S, L); const on = cell?.S === S && cell.L === L;
                  return (
                    <button key={L} type="button" role="gridcell" aria-selected={on} onClick={() => onCell({ S, L })} disabled={!n && !on}
                      aria-label={`S${S} × L${L}: ${n} — ${tr(RISK_LABEL[c].label)}`}
                      className={cn('relative flex aspect-square flex-col items-center justify-center rounded text-xs transition-transform enabled:hover:scale-105', on && 'ring-2 ring-fg ring-offset-1 ring-offset-surface')}
                      style={{ background: RISK_BG[c] }}>
                      {n > 0 ? <span className="num text-sm font-semibold text-fg">{f.num(n)}</span> : <span className="text-[9px] text-fg-3 opacity-70">{tr(RISK_LABEL[c].short)}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
            <span />
            {[1, 2, 3, 4, 5].map((L) => <span key={L} className="num text-center text-[10px] text-fg-2">{f.num(L)}</span>)}
          </div>
          <div className="mt-1 text-center text-[10px] text-fg-2">{t('احتمال', 'Likelihood', 'Probabilité')} →</div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {(['low', 'medium', 'high', 'veryhigh'] as const).map((c) => (
          <span key={c} className="inline-flex items-center gap-1 text-[11px] text-fg-2"><span className="size-2.5 rounded-sm" style={{ background: RISK_BG[c] }} />{tr(RISK_LABEL[c].label)}</span>
        ))}
      </div>
    </section>
  );
}

function ActionsPanel({ recStatus, setRecStatus }: { recStatus: Record<string, RecStatus>; setRecStatus: (fn: (s: Record<string, RecStatus>) => Record<string, RecStatus>) => void }) {
  const { t, L } = useL();
  const f = useFmt();
  const meta = useRecMeta();
  const [flt, setFlt] = useState<RecStatus | 'overdue' | 'all'>('all');
  const overdue = (id: string) => { const r = RECS.find((x) => x.id === id)!; return (recStatus[id] === 'open' || recStatus[id] === 'progress') && r.due < TODAY; };
  const tiles: { k: RecStatus | 'overdue'; l: string; n: number; cls: string }[] = [
    { k: 'open', l: meta.open.l, n: RECS.filter((r) => recStatus[r.id] === 'open').length, cls: 'text-info' },
    { k: 'progress', l: meta.progress.l, n: RECS.filter((r) => recStatus[r.id] === 'progress').length, cls: 'text-warning' },
    { k: 'done', l: meta.done.l, n: RECS.filter((r) => recStatus[r.id] === 'done').length, cls: 'text-success' },
    { k: 'overdue', l: t('سررسید گذشته', 'Overdue', 'En retard'), n: RECS.filter((r) => overdue(r.id)).length, cls: 'text-danger' },
  ];
  const list = RECS.filter((r) => flt === 'all' || (flt === 'overdue' ? overdue(r.id) : recStatus[r.id] === flt));
  const done = RECS.filter((r) => recStatus[r.id] === 'done' || recStatus[r.id] === 'rejected').length;
  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold">{t('اقدامات پیگیری', 'Tracked actions', 'Actions suivies')}</h2>
        <span className="num text-xs text-fg-2">{t(`${f.num(done)} از ${f.num(RECS.length)} بسته`, `${f.num(done)} of ${f.num(RECS.length)} closed`, `${f.num(done)} sur ${f.num(RECS.length)} closes`)}</span>
      </div>
      <div className="grid grid-cols-4 gap-1 p-2">
        {tiles.map((x) => (
          <button key={x.k} type="button" aria-pressed={flt === x.k} onClick={() => setFlt((v) => (v === x.k ? 'all' : x.k))}
            className={cn('flex flex-col items-center rounded-md border px-1 py-1.5', flt === x.k ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong')}>
            <span className={cn('num text-lg font-semibold leading-tight', x.cls)}>{f.num(x.n)}</span><span className="truncate text-[10px] text-fg-2">{x.l}</span>
          </button>
        ))}
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {list.map((r) => { const st = recStatus[r.id]!; const od = overdue(r.id); return (
          <li key={r.id} className="px-3 py-2 text-xs">
            <div className="flex items-start gap-1.5"><span className="ltr shrink-0 font-semibold text-accent-text">{r.no}</span><span className="flex-1">{L(r.text)}</span></div>
            <div className="mt-1.5 flex items-center gap-1.5 text-fg-2">
              <Av id={r.owner} size={16} /><span className="truncate">{person(r.owner).name}</span>
              <span className={cn('num', od && 'font-medium text-danger')}>{od && <AlertTriangle className="me-0.5 inline size-3" />}{f.dateShort(r.due)}</span>
              <span className="flex-1" />
              <select value={st} onChange={(e) => setRecStatus((s) => ({ ...s, [r.id]: e.target.value as RecStatus }))} className="h-6 rounded border border-line bg-surface px-1 text-[11px]" aria-label={t(`وضعیت ${r.no}`, `Status of ${r.no}`, `Statut de ${r.no}`)}>
                {(Object.keys(meta) as RecStatus[]).map((k) => <option key={k} value={k}>{meta[k].l}</option>)}
              </select>
            </div>
          </li>
        ); })}
        {!list.length && <li className="px-3 py-4 text-center text-xs text-fg-3">{t('موردی نیست.', 'Nothing here.', 'Rien ici.')}</li>}
      </ul>
    </section>
  );
}

function TreeView({ rows, recStatus }: { rows: HzRow[]; recStatus: Record<string, RecStatus> }) {
  const { t, L } = useL();
  const f = useFmt();
  /* everything starts expanded; the reviewer folds what is done */
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const open = { has: (k: string) => !closed.has(k) };
  const tg = (k: string) => setClosed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const Twisty = ({ k }: { k: string }) => (open.has(k) ? <ChevronDown className="size-3.5 shrink-0 text-fg-2" /> : <ChevronRight className="size-3.5 shrink-0 text-fg-2 rtl:-scale-x-100" />);
  const nodes = NODES.filter((n) => rows.some((r) => r.node === n.id));
  return (
    <div className="p-3 pt-0 xl:pt-3">
      <ul role="tree" aria-label={t('درخت HAZOP', 'HAZOP tree', 'Arbre HAZOP')} className="flex flex-col gap-2">
        {nodes.map((n) => {
          const nr = rows.filter((r) => r.node === n.id);
          const devs = [...new Set(nr.map(devKey))];
          return (
            <li key={n.id} role="treeitem" aria-expanded={open.has(n.id)} className="rounded-[var(--radius-card)] border border-line bg-surface">
              <button type="button" onClick={() => tg(n.id)} className="flex w-full items-start gap-2 px-3 py-2.5 text-start">
                <span className="mt-0.5"><Twisty k={n.id} /></span>
                <span className="ltr rounded bg-surface-3 px-1 text-[11px] font-semibold">{n.no}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{L(n.title)}</span><span className="mt-0.5 block text-xs text-fg-2"><span className="ltr">{n.pid}</span> · <span className="ltr">{n.tag}</span> · {L(n.intent)}</span></span>
                <span className="num shrink-0 text-xs text-fg-2">{f.num(nr.length)}</span>
              </button>
              {open.has(n.id) && (
                <ul role="group" className="border-t border-line py-1">
                  {devs.map((k) => {
                    const dr = nr.filter((r) => devKey(r) === k); const d0 = dr[0]!;
                    return (
                      <li key={k} role="treeitem" aria-expanded={open.has(k)}>
                        <button type="button" onClick={() => tg(k)} className="flex w-full items-center gap-2 py-1.5 ps-7 pe-3 text-start text-sm hover:bg-surface-2">
                          <Twisty k={k} /><span className="font-medium">{L(PARAMS[d0.param])} — {L(guide(d0.guide).label)}</span><span className="num text-xs text-fg-2">{f.num(dr.length)}</span>
                        </button>
                        {open.has(k) && (
                          <ul role="group" className="flex flex-col gap-2 py-1 ps-12 pe-3">
                            {dr.map((r) => (
                              <li key={r.id} role="treeitem" className="border-s-2 border-line ps-3">
                                <div className="text-[13px]"><span className="text-xs text-fg-2">{t('علت', 'Cause', 'Cause')}:</span> {L(cause(r.cause).text)}</div>
                                <div className="mt-1 ms-3 border-s border-dashed border-line ps-3">
                                  <div className="text-[13px] text-fg-2"><span className="text-xs">{t('پیامد', 'Consequence', 'Conséquence')}:</span> {L(r.consequence)}</div>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-fg-2"><RiskCell S={r.S} L={r.L} compact /> → <RiskCell S={r.S} L={mitigatedL(r)} compact /><span>({t('پیش و پس از IPL', 'before and after IPLs', 'avant et après IPL')})</span></div>
                                  <div className="mt-1.5"><SafeguardList ids={r.safeguards} /></div>
                                  {r.recs.length > 0 && <div className="mt-1.5"><RecList ids={r.recs} recStatus={recStatus} /></div>}
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
        {!nodes.length && <li className="py-10 text-center text-sm text-fg-2">{t('سناریویی با این فیلترها نیست.', 'No scenario matches these filters.', 'Aucun scénario ne correspond.')}</li>}
      </ul>
    </div>
  );
}

function Registers({ open, onOpenChange, tab, setTab, recStatus }: { open: boolean; onOpenChange: (o: boolean) => void; tab: 'causes' | 'safeguards' | 'recs'; setTab: (t: 'causes' | 'safeguards' | 'recs') => void; recStatus: Record<string, RecStatus> }) {
  const { t, L } = useL();
  const f = useFmt();
  const meta = useRecMeta();
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const nodesOf = (pred: (r: HzRow) => boolean) => [...new Set(ROWS.filter(pred).map((r) => NODES.find((n) => n.id === r.node)!.no))];
  const NodeChips = ({ ns }: { ns: string[] }) => <span className="flex flex-wrap gap-1">{ns.map((n) => <span key={n} className="ltr rounded bg-surface-3 px-1 text-[10px] font-semibold">{n}</span>)}</span>;
  const th = 'sticky top-0 border-b border-line bg-surface-2 px-3 py-2 text-start text-xs font-medium text-fg-2';
  const td = 'border-b border-line px-3 py-2 align-top';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetContent title={t('دفترهای HAZOP', 'HAZOP registers', 'Registres HAZOP')} width={720}>
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <BookOpen className="size-4 text-fg-2" />
          <h2 className="flex-1 text-sm font-semibold">{t('دفترها (بدون تکرار در همه‌ی گره‌ها)', 'Registers (deduplicated across nodes)', 'Registres (dédoublonnés sur tous les nœuds)')}</h2>
          <Concept className="hidden sm:inline-flex" />
          <button type="button" onClick={() => onOpenChange(false)} className="rounded-md p-1.5 hover:bg-surface-2" aria-label={t('بستن', 'Close', 'Fermer')}><X className="size-4" /></button>
        </header>
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-3 border-b border-line px-4">
            <TabsList className="border-b-0">
              <TabsTrigger value="causes" count={CAUSES.length}>{t('علت‌ها', 'Causes', 'Causes')}</TabsTrigger>
              <TabsTrigger value="safeguards" count={SAFEGUARDS.length}>{t('حفاظ‌ها', 'Safeguards', 'Barrières')}</TabsTrigger>
              <TabsTrigger value="recs" count={RECS.length}>{t('توصیه‌ها', 'Recommendations', 'Recommandations')}</TabsTrigger>
            </TabsList>
            <span className="flex-1" />
            <label className="relative hidden items-center sm:flex"><Search className="pointer-events-none absolute start-2 size-3.5 text-fg-3" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجو', 'Search', 'Rechercher')} className="h-7 w-44 rounded-md border border-line bg-surface-2 ps-7 pe-2 text-xs outline-none" /></label>
          </div>
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
            <TabsContent value="causes" className="outline-none">
              <table className="w-full border-separate border-spacing-0 text-[13px]">
                <thead><tr><th scope="col" className={th}>{t('علت', 'Cause', 'Cause')}</th><th scope="col" className={cn(th, 'w-24 text-center')}>{t('سناریو', 'Scenarios', 'Scénarios')}</th><th scope="col" className={cn(th, 'w-36')}>{t('گره‌ها', 'Nodes', 'Nœuds')}</th></tr></thead>
                <tbody>{CAUSES.filter((c) => !ql || L(c.text).toLowerCase().includes(ql)).map((c) => (
                  <tr key={c.id}><td className={td}>{L(c.text)}</td><td className={cn(td, 'num text-center')}>{f.num(ROWS.filter((r) => r.cause === c.id).length)}</td><td className={td}><NodeChips ns={nodesOf((r) => r.cause === c.id)} /></td></tr>
                ))}</tbody>
              </table>
            </TabsContent>
            <TabsContent value="safeguards" className="outline-none">
              <table className="w-full border-separate border-spacing-0 text-[13px]">
                <thead><tr><th scope="col" className={cn(th, 'w-28')}>{t('تگ', 'Tag', 'Repère')}</th><th scope="col" className={th}>{t('حفاظ', 'Safeguard', 'Barrière')}</th><th scope="col" className={cn(th, 'w-20')}>IPL</th><th scope="col" className={cn(th, 'w-20 text-center')}>{t('سناریو', 'Scenarios', 'Scénarios')}</th><th scope="col" className={cn(th, 'w-28')}>{t('گره‌ها', 'Nodes', 'Nœuds')}</th></tr></thead>
                <tbody>{SAFEGUARDS.filter((s) => !ql || `${s.tag} ${L(s.text)}`.toLowerCase().includes(ql)).map((s) => (
                  <tr key={s.id}><td className={cn(td, 'ltr text-start font-medium')}>{s.tag}</td><td className={td}>{L(s.text)}</td>
                    <td className={td}>{s.ipl ? <Pill tone="success"><ShieldCheck className="size-3" />IPL</Pill> : <span className="text-xs text-fg-3">{t('خیر', 'No', 'Non')}</span>}</td>
                    <td className={cn(td, 'num text-center')}>{f.num(ROWS.filter((r) => r.safeguards.includes(s.id)).length)}</td><td className={td}><NodeChips ns={nodesOf((r) => r.safeguards.includes(s.id))} /></td></tr>
                ))}</tbody>
              </table>
            </TabsContent>
            <TabsContent value="recs" className="outline-none">
              <table className="w-full border-separate border-spacing-0 text-[13px]">
                <thead><tr><th scope="col" className={cn(th, 'w-16')}>{t('شماره', 'No.', 'N°')}</th><th scope="col" className={th}>{t('توصیه', 'Recommendation', 'Recommandation')}</th><th scope="col" className={cn(th, 'w-36')}>{t('مسئول و سررسید', 'Owner and due', 'Responsable et échéance')}</th><th scope="col" className={cn(th, 'w-28')}>{t('وضعیت', 'Status', 'Statut')}</th><th scope="col" className={cn(th, 'w-20')}>{t('گره‌ها', 'Nodes', 'Nœuds')}</th></tr></thead>
                <tbody>{RECS.filter((r) => !ql || `${r.no} ${L(r.text)}`.toLowerCase().includes(ql)).map((r) => { const m = meta[recStatus[r.id]!]; return (
                  <tr key={r.id}><td className={cn(td, 'ltr font-semibold text-accent-text')}>{r.no}</td><td className={td}>{L(r.text)}</td>
                    <td className={td}><span className="flex items-center gap-1.5 text-xs"><Av id={r.owner} size={18} />{person(r.owner).name}</span><span className="num text-xs text-fg-2">{f.date(r.due)}</span></td>
                    <td className={td}><Pill tone={m.tone}><m.I className="size-3" />{m.l}</Pill></td><td className={td}><NodeChips ns={nodesOf((x) => x.recs.includes(r.id))} /></td></tr>
                ); })}</tbody>
              </table>
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Dialog>
  );
}
