/* Screen 6: Project Controls schedule workspace (benchmark: P6 activities window, Primavera Cloud synced grid+Gantt,
   MS Project split view; legacy PAX: docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md).
   WORKING in this preview: WBS grid synced with the Gantt, collapse, filters, search, zoom, critical path, baseline
   bars, relationship lines, data-date line, inline edits, drag a bar end to change duration, drag a bar to move it
   (start-no-earlier-than constraint, as in the legacy app), add/delete, relationship editing with cycle refusal,
   undo/redo, live recalculation with the real engine (@pax/domain), schedule health checks.
   CONCEPT here (labelled): import/export, resources, progress entry, layouts. */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowRightLeft, Baseline, CalendarClock, ChevronDown, ChevronRight, Columns3, Diamond, Download, Filter, GitBranch,
  Link2, Maximize2, Minus, PanelBottomClose, PanelBottomOpen, Plus, Printer, Redo2, Search, ShieldCheck, Trash2, Undo2, Upload, Zap,
} from 'lucide-react';
import {
  Button, cn, DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip,
} from '@pax/ui';
import { calculateSchedule, type ScheduledActivity } from '@pax/domain';
import { Shell } from '../shell/shell';
import { useFmt, useL } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { person, project } from '../data/core';
import { DATA_DATE, seedSchedule, START, toEngine, type Act, type Rel } from '../data/schedule';
import { Av, Concept, Pill, Seg } from '../ui/kit';

type Zoom = 'day' | 'week' | 'month';
type FilterKey = 'all' | 'critical' | 'near' | 'milestones' | 'late' | 'open';
const PPD: Record<Zoom, number> = { day: 22, week: 7, month: 2.4 };
const DAY = 86_400_000;
const dn = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);
const iso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
/* calendar of this project: Friday off (engine mode 'fri') */
const working = (d: number) => new Date(d * DAY).getUTCDay() !== 5;
const workDays = (from: number, to: number) => { let c = 0; for (let d = from; d <= to; d++) if (working(d)) c++; return c; };

interface Calc { ok: true; finish: string; rows: Map<string, ScheduledActivity>; ms: number }
interface Bad { ok: false; issues: { code: string; activityIds: string[] }[]; ms: number }

function calc(acts: Act[], base = false): Calc | Bad {
  const t0 = performance.now();
  const r = calculateSchedule({ start: START, calendar: { mode: 'fri', holidays: [] }, deadline: null, activities: toEngine(acts, base) });
  const ms = performance.now() - t0;
  return r.ok ? { ok: true, finish: r.projectFinish, rows: new Map(r.activities.map((a) => [a.id, a])), ms } : { ok: false, issues: r.issues, ms };
}

export function ScheduleScreen() {
  const { t, L, rtl } = useL();
  const fmt = useFmt();
  const { density } = usePrefs();
  const rowH = density === 'compact' ? 28 : 34;
  const p = project('p1');

  /* model with undo/redo */
  const [hist, setHist] = useState<{ past: Act[][]; now: Act[]; future: Act[][] }>(() => ({ past: [], now: seedSchedule(), future: [] }));
  const acts = hist.now;
  const commit = useCallback((next: Act[]) => setHist((h) => ({ past: [...h.past.slice(-49), h.now], now: next, future: [] })), []);
  const undo = () => setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1]!, future: [h.now, ...h.future] } : h));
  const redo = () => setHist((h) => (h.future.length ? { past: [...h.past, h.now], now: h.future[0]!, future: h.future.slice(1) } : h));

  const base = useMemo(() => calc(seedSchedule(), true), []);
  const result = useMemo(() => calc(acts), [acts]);
  const [lastGood, setLastGood] = useState<Calc | null>(null);
  useEffect(() => { if (result.ok) setLastGood(result); }, [result]);
  const cur: Calc | null = result.ok ? result : lastGood;

  const [sel, setSel] = useState<string>('U200-10');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(['E', 'P']));
  const [zoom, setZoom] = useState<Zoom>('week');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [q, setQ] = useState('');
  const [show, setShow] = useState({ baseline: true, critical: true, links: true, dataDate: true });
  const [cols, setCols] = useState({ start: true, finish: true, float: true, pct: true, preds: false, bfinish: false, variance: true, resp: false });
  const [panel, setPanel] = useState(true);
  const [leftW, setLeftW] = useState(620);
  const [editing, setEditing] = useState<{ id: string; field: 'dur' | 'name' } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /* phones: narrow grid with the essential columns; the Gantt scrolls beside it */
  useEffect(() => { if (window.innerWidth < 768) { setLeftW(250); setCols({ start: false, finish: false, float: true, pct: false, preds: false, bfinish: false, variance: false, resp: false }); setPanel(false); } }, []);
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), 2600); return () => clearTimeout(h); }, [toast]);

  const byId = useMemo(() => new Map(acts.map((a) => [a.id, a])), [acts]);
  const kids = useMemo(() => { const m = new Map<string, string[]>(); for (const a of acts) if (a.parentId) m.set(a.parentId, [...(m.get(a.parentId) ?? []), a.id]); return m; }, [acts]);
  const level = useMemo(() => { const m = new Map<string, number>(); for (const a of acts) m.set(a.id, a.parentId ? (m.get(a.parentId) ?? 0) + 1 : 0); return m; }, [acts]);
  const succs = useMemo(() => { const m = new Map<string, { id: string; type: Rel; lag: number }[]>(); for (const a of acts) for (const pr of a.preds) m.set(pr.id, [...(m.get(pr.id) ?? []), { id: a.id, type: pr.type, lag: pr.lag }]); return m; }, [acts]);
  const bad = new Set(result.ok ? [] : result.issues.flatMap((i) => i.activityIds));

  const variance = (id: string) => {
    const r = cur?.rows.get(id); const b = base.ok ? base.rows.get(id) : undefined;
    return r && b ? workDays(Math.min(dn(b.earlyFinish), dn(r.earlyFinish)), Math.max(dn(b.earlyFinish), dn(r.earlyFinish))) * Math.sign(dn(r.earlyFinish) - dn(b.earlyFinish)) - Math.sign(dn(r.earlyFinish) - dn(b.earlyFinish)) : 0;
  };
  const pct = (id: string) => {
    const r = cur?.rows.get(id); if (!r) return 0; const d0 = dn(r.earlyStart); const d1 = dn(r.earlyFinish); const dd = dn(DATA_DATE);
    return dd >= d1 ? 1 : dd < d0 ? 0 : (dd - d0) / Math.max(1, d1 - d0 + 1);
  };

  /* visible rows: WBS order, collapsed parents hide children; filters keep matches and their ancestors */
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const match = (a: Act) => {
      const r = cur?.rows.get(a.id);
      if (kids.has(a.id)) return false;
      if (ql && !(a.id.toLowerCase().includes(ql) || L(a.name).toLowerCase().includes(ql))) return false;
      switch (filter) {
        case 'critical': return Boolean(r?.critical);
        case 'near': return r ? (r.totalFloat ?? 99) <= 10 : false;
        case 'milestones': return Boolean(a.milestone);
        case 'late': return variance(a.id) > 0;
        case 'open': return pct(a.id) < 1;
        default: return true;
      }
    };
    const filtered = filter !== 'all' || ql;
    const keep = new Set<string>();
    if (filtered) for (const a of acts) if (match(a)) { let x: Act | undefined = a; while (x) { keep.add(x.id); x = x.parentId ? byId.get(x.parentId) : undefined; } }
    const out: Act[] = [];
    const hidden = (a: Act) => { let x = a.parentId ? byId.get(a.parentId) : undefined; while (x) { if (collapsed.has(x.id) && !filtered) return true; x = x.parentId ? byId.get(x.parentId) : undefined; } return false; };
    for (const a of acts) { if (filtered ? keep.has(a.id) : !hidden(a)) out.push(a); }
    return out;
  }, [acts, collapsed, filter, q, cur, kids, byId, L]); // eslint-disable-line react-hooks/exhaustive-deps

  /* timeline */
  const [t0, t1] = useMemo(() => {
    if (!cur) return [dn(START), dn(START) + 400];
    let lo = Infinity; let hi = -Infinity;
    for (const r of cur.rows.values()) { lo = Math.min(lo, dn(r.earlyStart)); hi = Math.max(hi, dn(r.earlyFinish)); }
    if (base.ok) for (const r of base.rows.values()) hi = Math.max(hi, dn(r.earlyFinish));
    return [lo - 10, hi + 30];
  }, [cur, base]);
  const ppd = PPD[zoom];
  const W = (t1 - t0) * ppd;
  const X = (d: number, w = 0) => (rtl ? W - (d - t0) * ppd - w : (d - t0) * ppd);

  /* edits */
  const setAct = (id: string, patch: Partial<Act>) => commit(acts.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const addAfter = () => {
    const s = byId.get(sel); if (!s) return;
    const parent = kids.has(s.id) ? s.id : s.parentId;
    const nid = `N${String(acts.length + 1).padStart(3, '0')}`;
    const na: Act = { id: nid, parentId: parent, name: { fa: 'فعالیت تازه', en: 'New activity', fr: 'Nouvelle activité' }, dur: 5, preds: kids.has(s.id) ? [] : [{ id: s.id, type: 'FS', lag: 0 }], resp: 'u3' };
    const idx = acts.findIndex((a) => a.id === s.id);
    let end = idx; while (end + 1 < acts.length && isDesc(acts[end + 1]!, s.id)) end++;
    commit([...acts.slice(0, end + 1), na, ...acts.slice(end + 1)]); setSel(nid); setEditing({ id: nid, field: 'name' });
  };
  const isDesc = (a: Act, anc: string): boolean => { let x = a.parentId; while (x) { if (x === anc) return true; x = byId.get(x)?.parentId ?? null; } return false; };
  const remove = () => {
    const s = byId.get(sel); if (!s || kids.has(s.id)) { setToast(t('سرگروه را با زیرمجموعه‌هایش نمی‌توان این‌جا حذف کرد.', 'Summaries are removed with their children from the WBS menu.', 'Les récapitulatifs se suppriment depuis le menu WBS.')); return; }
    commit(acts.filter((a) => a.id !== s.id).map((a) => ({ ...a, preds: a.preds.filter((pr) => pr.id !== s.id) })));
    setToast(t(`«${L(s.name)}» حذف شد؛ پیوندهایش برداشته شد.`, `“${L(s.name)}” deleted; its links were removed.`, `« ${L(s.name)} » supprimée ; liens retirés.`));
  };

  /* keyboard: arrows move, Enter edits duration, Ctrl/Cmd+Z/Y, Insert adds, F9 recalculates */
  const gridRef = useRef<HTMLDivElement>(null);
  const onKey = (e: React.KeyboardEvent) => {
    if (editing) return;
    const i = rows.findIndex((r) => r.id === sel);
    if (e.key === 'ArrowDown' && i < rows.length - 1) { e.preventDefault(); setSel(rows[i + 1]!.id); }
    else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); setSel(rows[i - 1]!.id); }
    else if (e.key === 'Enter') { e.preventDefault(); if (!kids.has(sel)) setEditing({ id: sel, field: 'dur' }); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { if (kids.has(sel)) { const open = (e.key === 'ArrowLeft') === rtl; setCollapsed((c) => { const n = new Set(c); if (open) n.delete(sel); else n.add(sel); return n; }); } }
    else if (e.key === 'Insert') { e.preventDefault(); addAfter(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.key === 'F9') { e.preventDefault(); setToast(t(`محاسبه در ${result.ms.toFixed(1)} میلی‌ثانیه`, `Calculated in ${result.ms.toFixed(1)} ms`, `Calculé en ${result.ms.toFixed(1)} ms`)); }
  };

  /* health checks (subset of DCMA-14, live) */
  const health = useMemo(() => {
    const leaves = acts.filter((a) => !kids.has(a.id));
    const noPred = leaves.filter((a) => a.preds.length === 0 && !(a.milestone && a.kind === 'start')).length;
    const noSucc = leaves.filter((a) => !(succs.get(a.id)?.length) && a.id !== 'K630').length;
    const neg = cur ? [...cur.rows.values()].filter((r) => (r.totalFloat ?? 0) < 0).length : 0;
    const nonFs = acts.reduce((n, a) => n + a.preds.filter((pr) => pr.type !== 'FS').length, 0);
    const rels = acts.reduce((n, a) => n + a.preds.length, 0);
    const hard = acts.filter((a) => a.constraint && a.constraint.type !== 'SNET').length;
    return { noPred, noSucc, neg, nonFsPct: rels ? nonFs / rels : 0, hard, ok: noPred + noSucc + neg === 0 };
  }, [acts, kids, succs, cur]);

  const s = byId.get(sel);
  const sr = s ? cur?.rows.get(s.id) : undefined;
  const crit = cur ? [...cur.rows.values()].filter((r) => r.critical && !r.summary).length : 0;
  const finishVar = cur && base.ok ? workDays(dn(base.finish), dn(cur.finish)) - 1 : 0;

  return (
    <Shell full projectId="p1" crumbs={[{ label: t('پروژه‌ها', 'Projects', 'Projets'), screen: 'home' }, { label: <span className="ltr">{p.code}</span>, screen: 'project' }, { label: t('برنامه‌ی زمانی', 'Schedule', 'Planning') }]}>
      {/* header strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line bg-surface px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><h1 className="truncate text-base font-semibold">{t('برنامه‌ی زمانی', 'Schedule', 'Planning')} · <span className="ltr">{p.code}</span></h1><Pill tone="info">{t('نسخه‌ی ۱۴ · پیش‌نویس', 'Version 14 · draft', 'Version 14 · brouillon')}</Pill></div>
          <div className="text-xs text-fg-2">{L(p.name)}</div>
        </div>
        <Stat label={t('پایان محاسبه‌شده', 'Calculated finish', 'Fin calculée')} value={cur ? fmt.date(cur.finish) : '—'} />
        <Stat label={t('اختلاف با مبنا', 'vs baseline', 'vs référence')} value={<span className={finishVar > 0 ? 'text-danger' : 'text-success'}>{finishVar > 0 ? '+' : ''}{fmt.num(finishVar)} {t('روز', 'd', 'j')}</span>} />
        <Stat label={t('فعالیت بحرانی', 'Critical', 'Critiques')} value={fmt.num(crit)} />
        <Stat label={t('تاریخ وضعیت', 'Data date', 'Date d’état')} value={fmt.date(DATA_DATE)} />
        <Tooltip content={t(`بی‌پیش‌نیاز ${health.noPred} · بی‌پسین ${health.noSucc} · شناوری منفی ${health.neg} · قید سخت ${health.hard}`, `No predecessor ${health.noPred} · no successor ${health.noSucc} · negative float ${health.neg} · hard constraints ${health.hard}`, `Sans préd. ${health.noPred} · sans succ. ${health.noSucc} · marge négative ${health.neg} · contraintes ${health.hard}`)}>
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', health.ok ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning')}>
            {health.ok ? <ShieldCheck className="size-3.5" /> : <AlertTriangle className="size-3.5" />}{t('کیفیت برنامه', 'Schedule health', 'Qualité du planning')}: {health.ok ? t('خوب', 'good', 'bonne') : fmt.num(health.noPred + health.noSucc + health.neg) + ' ' + t('مورد', 'issues', 'points')}
          </span>
        </Tooltip>
        <span className="ms-auto inline-flex items-center gap-1 text-[11px] text-fg-2"><Zap className="size-3 text-accent" />{t('محاسبه‌ی زنده با موتور سرور', 'Live calculation, same engine as the server', 'Calcul en direct, moteur du serveur')} · <span className="num">{result.ms.toFixed(1)} ms</span></span>
      </div>

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-surface px-3 py-1.5">
        <Button size="sm" variant="primary" onClick={addAfter}><Plus className="size-3.5" />{t('فعالیت', 'Activity', 'Activité')}</Button>
        <IconBtn label={t('حذف', 'Delete', 'Supprimer')} onClick={remove}><Trash2 /></IconBtn>
        <span className="mx-1 h-5 w-px bg-line" />
        <IconBtn label={t('برگرداندن (⌘Z)', 'Undo (⌘Z)', 'Annuler (⌘Z)')} onClick={undo} disabled={!hist.past.length}><Undo2 /></IconBtn>
        <IconBtn label={t('دوباره (⌘⇧Z)', 'Redo (⌘⇧Z)', 'Rétablir (⌘⇧Z)')} onClick={redo} disabled={!hist.future.length}><Redo2 /></IconBtn>
        <span className="mx-1 h-5 w-px bg-line" />
        <div className="relative">
          <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('کد یا نام فعالیت', 'Code or activity name', 'Code ou nom')} className="h-7 w-52 rounded-md border border-line bg-surface-2 ps-7 pe-2 text-xs outline-none focus:border-accent" />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant={filter === 'all' ? 'secondary' : 'subtle'}><Filter className="size-3.5" />{filterLabel(filter, t)}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(['all', 'critical', 'near', 'late', 'open', 'milestones'] as FilterKey[]).map((f) => <DropdownMenuItem key={f} onSelect={() => setFilter(f)}>{filterLabel(f, t)}</DropdownMenuItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="secondary"><Columns3 className="size-3.5" />{t('ستون‌ها', 'Columns', 'Colonnes')}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>{t('ستون‌های جدول', 'Grid columns', 'Colonnes')}</DropdownMenuLabel>
            {([['start', t('شروع', 'Start', 'Début')], ['finish', t('پایان', 'Finish', 'Fin')], ['float', t('شناوری کل', 'Total float', 'Marge totale')], ['pct', t('پیشرفت', 'Progress', 'Avancement')], ['variance', t('اختلاف با مبنا', 'Variance', 'Écart')], ['bfinish', t('پایان مبنا', 'Baseline finish', 'Fin référence')], ['preds', t('پیش‌نیازها', 'Predecessors', 'Prédécesseurs')], ['resp', t('مسئول', 'Responsible', 'Responsable')]] as [keyof typeof cols, string][]).map(([k, l]) => (
              <DropdownMenuCheckboxItem key={k} checked={cols[k]} onCheckedChange={(v) => setCols((c) => ({ ...c, [k]: v === true }))} onSelect={(e) => e.preventDefault()}>{l}</DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('چیدمان‌های ذخیره‌شده', 'Saved layouts', 'Dispositions')} <Concept className="ms-1 scale-90">{t('مفهومی', 'Concept', 'Concept')}</Concept></DropdownMenuLabel>
            <DropdownMenuItem>{t('برنامه‌ریز (پیش‌فرض من)', 'Planner (my default)', 'Planificateur (par défaut)')}</DropdownMenuItem>
            <DropdownMenuItem>{t('گزارش کارفرما (مشترک)', 'Client report (shared)', 'Rapport client (partagé)')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="mx-1 h-5 w-px bg-line" />
        <Seg label={t('مقیاس', 'Zoom', 'Échelle')} value={zoom} onChange={setZoom} items={[{ v: 'day', l: t('روز', 'Day', 'Jour') }, { v: 'week', l: t('هفته', 'Week', 'Semaine') }, { v: 'month', l: t('ماه', 'Month', 'Mois') }]} />
        <Toggle on={show.critical} onClick={() => setShow((x) => ({ ...x, critical: !x.critical }))} icon={<GitBranch />} label={t('مسیر بحرانی', 'Critical path', 'Chemin critique')} />
        <Toggle on={show.baseline} onClick={() => setShow((x) => ({ ...x, baseline: !x.baseline }))} icon={<Baseline />} label={t('مبنا', 'Baseline', 'Référence')} />
        <Toggle on={show.links} onClick={() => setShow((x) => ({ ...x, links: !x.links }))} icon={<Link2 />} label={t('رابطه‌ها', 'Links', 'Liens')} />
        <Toggle on={show.dataDate} onClick={() => setShow((x) => ({ ...x, dataDate: !x.dataDate }))} icon={<CalendarClock />} label={t('تاریخ وضعیت', 'Data date', 'Date d’état')} />
        <div className="ms-auto flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><Upload className="size-3.5" />{t('ورود', 'Import', 'Importer')}</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuLabel><Concept>{t('مفهومی، گام PC-2', 'Concept, step PC-2', 'Concept, étape PC-2')}</Concept></DropdownMenuLabel><DropdownMenuItem>Primavera P6 (XER)</DropdownMenuItem><DropdownMenuItem>MS Project XML</DropdownMenuItem><DropdownMenuItem>Excel / CSV…</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><Download className="size-3.5" />{t('خروجی', 'Export', 'Exporter')}</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuLabel><Concept>{t('مفهومی', 'Concept', 'Concept')}</Concept></DropdownMenuLabel><DropdownMenuItem>XER</DropdownMenuItem><DropdownMenuItem>Excel</DropdownMenuItem><DropdownMenuItem><Printer className="size-4" />PDF</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
          <IconBtn label={panel ? t('بستن پنل جزئیات', 'Hide details', 'Masquer le détail') : t('نمایش پنل جزئیات', 'Show details', 'Afficher le détail')} onClick={() => setPanel((v) => !v)}>{panel ? <PanelBottomClose /> : <PanelBottomOpen />}</IconBtn>
        </div>
      </div>

      {!result.ok && (
        <div className="flex items-center gap-2 border-b border-line bg-danger-soft px-4 py-2 text-sm text-danger">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="flex-1">{result.issues[0]?.code === 'cycle' ? t('این تغییر حلقه می‌سازد و پذیرفته نمی‌شود: ', 'This change creates a loop and is refused: ', 'Cette modification crée une boucle et est refusée : ') : t('برنامه معتبر نیست: ', 'The schedule is not valid: ', 'Planning non valide : ')}<span className="ltr">{result.issues.flatMap((i) => i.activityIds).join(' → ')}</span></span>
          <Button size="sm" variant="secondary" onClick={undo}><Undo2 className="size-3.5" />{t('برگرداندن', 'Undo', 'Annuler')}</Button>
        </div>
      )}

      {/* split: grid | gantt, one vertical scroll */}
      <div ref={gridRef} tabIndex={0} onKeyDown={onKey} className="thin-scroll relative min-h-0 flex-1 overflow-auto bg-surface outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent" aria-label={t('جدول فعالیت‌ها و نمودار گانت', 'Activity grid and Gantt chart', 'Grille des activités et Gantt')}>
        <div className="flex min-w-max">
          {/* grid */}
          <div className="sticky start-0 z-20 shrink-0 border-e border-line bg-surface" style={{ width: leftW }}>
            <div className="sticky top-0 z-10 flex h-[46px] items-end border-b border-line bg-surface-2 text-[11px] font-medium text-fg-2">
              <GridRow h={45} cols={cols} head>
                <span>{t('کد', 'ID', 'ID')}</span><span>{t('نام فعالیت', 'Activity name', 'Nom de l’activité')}</span><span className="text-end">{t('مدت', 'Dur.', 'Durée')}</span>
                {cols.start && <span>{t('شروع', 'Start', 'Début')}</span>}{cols.finish && <span>{t('پایان', 'Finish', 'Fin')}</span>}
                {cols.float && <span className="text-end">{t('شناوری', 'TF', 'MT')}</span>}{cols.pct && <span>{t('پیشرفت', '%', '%')}</span>}
                {cols.variance && <span className="text-end">{t('اختلاف', 'Var.', 'Écart')}</span>}{cols.bfinish && <span>{t('پایان مبنا', 'BL finish', 'Fin réf.')}</span>}
                {cols.preds && <span>{t('پیش‌نیاز', 'Preds', 'Préd.')}</span>}{cols.resp && <span>{t('مسئول', 'Resp.', 'Resp.')}</span>}
              </GridRow>
            </div>
            {rows.map((a) => {
              const r = cur?.rows.get(a.id); const sum = kids.has(a.id); const lv = level.get(a.id) ?? 0; const isSel = a.id === sel; const v = variance(a.id);
              return (
                <div key={a.id} onClick={() => setSel(a.id)} onDoubleClick={() => !sum && setEditing({ id: a.id, field: 'dur' })}
                  className={cn('cursor-default border-b border-line/70 text-[12.5px]', isSel ? 'bg-accent-soft' : sum ? 'bg-surface-2/70' : 'hover:bg-surface-2/60', bad.has(a.id) && 'bg-danger-soft')} aria-selected={isSel}>
                  <GridRow h={rowH} cols={cols}>
                    <span className="ltr truncate text-[11px] text-fg-2">{a.id}</span>
                    <span className="flex min-w-0 items-center gap-1" style={{ paddingInlineStart: lv * 14 }}>
                      {sum ? (
                        <button type="button" aria-label={collapsed.has(a.id) ? t('باز کردن', 'Expand', 'Déplier') : t('بستن', 'Collapse', 'Replier')} onClick={(e) => { e.stopPropagation(); setCollapsed((c) => { const n = new Set(c); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; }); }} className="rounded p-0.5 hover:bg-surface-3">
                          {collapsed.has(a.id) ? <ChevronRight className="size-3.5 rtl:-scale-x-100" /> : <ChevronDown className="size-3.5" />}
                        </button>
                      ) : a.milestone ? <Diamond className="size-3 shrink-0 text-accent" /> : <span className="w-[18px] shrink-0" />}
                      {editing?.id === a.id && editing.field === 'name'
                        ? <CellInput value={L(a.name)} onDone={(v) => { setEditing(null); if (v !== null && v.trim()) setAct(a.id, { name: { fa: v, en: v, fr: v } }); }} />
                        : <span className={cn('truncate', sum && 'font-semibold', r?.critical && show.critical && !sum && 'text-danger')} onDoubleClick={(e) => { e.stopPropagation(); setEditing({ id: a.id, field: 'name' }); }}>{L(a.name)}</span>}
                    </span>
                    <span className="num text-end">
                      {editing?.id === a.id && editing.field === 'dur'
                        ? <CellInput num value={String(a.dur)} onDone={(v) => { setEditing(null); if (v !== null && Number(v) >= 0) setAct(a.id, { dur: Math.round(Number(v)) }); }} />
                        : a.milestone ? '—' : fmt.num(r ? (sum ? r.durationDays : a.dur) : a.dur)}
                    </span>
                    {cols.start && <span className="num truncate">{r ? fmt.date(r.earlyStart) : '—'}</span>}
                    {cols.finish && <span className="num truncate">{r ? fmt.date(r.earlyFinish) : '—'}</span>}
                    {cols.float && <span className={cn('num text-end', r && (r.totalFloat ?? 0) <= 0 && !sum && 'font-semibold text-danger')}>{r?.totalFloat !== null && r ? fmt.num(r.totalFloat ?? 0) : '—'}</span>}
                    {cols.pct && <span className="flex items-center gap-1"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"><span className="block h-full rounded-full bg-accent" style={{ width: `${pct(a.id) * 100}%` }} /></span></span>}
                    {cols.variance && <span className={cn('num text-end', v > 0 ? 'text-danger' : v < 0 ? 'text-success' : 'text-fg-3')}>{v === 0 ? '0' : `${v > 0 ? '+' : ''}${fmt.num(v)}`}</span>}
                    {cols.bfinish && <span className="num truncate text-fg-2">{base.ok && base.rows.get(a.id) ? fmt.date(base.rows.get(a.id)!.earlyFinish) : '—'}</span>}
                    {cols.preds && <span className="ltr truncate text-[11px] text-fg-2">{a.preds.map((pr) => `${pr.id}${pr.type === 'FS' ? '' : pr.type}${pr.lag ? (pr.lag > 0 ? '+' : '') + pr.lag : ''}`).join(', ')}</span>}
                    {cols.resp && <span>{sum ? null : <Av id={a.resp} size={18} />}</span>}
                  </GridRow>
                </div>
              );
            })}
            {/* resize handle */}
            <Resizer onResize={(dx) => setLeftW((w) => Math.min(1100, Math.max(360, w + (rtl ? -dx : dx))))} />
          </div>

          {/* gantt */}
          <Gantt rows={rows} rowH={rowH} cur={cur} base={base.ok ? base : null} W={W} t0={t0} t1={t1} ppd={ppd} X={X} zoom={zoom} rtl={rtl} show={show} kids={kids} sel={sel} setSel={setSel}
            pct={pct}
            onResize={(id, newEf) => { const r = cur?.rows.get(id); if (!r) return; const d = Math.max(1, workDays(dn(r.earlyStart), newEf)); setAct(id, { dur: d }); setToast(t(`مدت به ${d} روز کاری تغییر کرد`, `Duration set to ${d} working days`, `Durée : ${d} jours ouvrés`)); }}
            onMove={(id, newEs) => { setAct(id, { constraint: { type: 'SNET', date: iso(newEs) } }); setToast(t(`قید «شروع نه زودتر از ${fmt.date(iso(newEs))}» ثبت شد`, `Start-no-earlier-than ${fmt.date(iso(newEs))} set`, `Contrainte « début au plus tôt le ${fmt.date(iso(newEs))} »`)); }} />
        </div>
      </div>

      {/* details */}
      {panel && s && (
        <Details a={s} r={sr} base={base.ok ? base.rows.get(s.id) : undefined} kids={kids} succs={succs.get(s.id) ?? []} byId={byId} acts={acts}
          onChange={(patch) => setAct(s.id, patch)} onGo={(id) => setSel(id)} pct={pct(s.id)} />
      )}

      {toast && <div role="status" className="fixed bottom-24 start-1/2 z-50 -translate-x-1/2 rounded-lg bg-fg px-3 py-2 text-sm text-canvas shadow-float rtl:translate-x-1/2">{toast}</div>}
    </Shell>
  );
}

function filterLabel(f: FilterKey, t: (a: string, b: string, c: string) => string) {
  return {
    all: t('همه‌ی فعالیت‌ها', 'All activities', 'Toutes les activités'), critical: t('بحرانی', 'Critical', 'Critiques'), near: t('نزدیک بحرانی (≤۱۰ روز)', 'Near-critical (≤10 d)', 'Quasi critiques (≤10 j)'),
    late: t('عقب از مبنا', 'Late vs baseline', 'En retard / référence'), open: t('باز', 'Open', 'Ouvertes'), milestones: t('نقاط عطف', 'Milestones', 'Jalons'),
  }[f];
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return <div className="leading-tight"><div className="text-[11px] text-fg-2">{label}</div><div className="num text-sm font-semibold">{value}</div></div>;
}
function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return <Tooltip content={label}><button type="button" aria-label={label} onClick={onClick} disabled={disabled} className="inline-flex size-7 items-center justify-center rounded-md text-fg-2 hover:bg-surface-2 hover:text-fg disabled:opacity-40 [&_svg]:size-4">{children}</button></Tooltip>;
}
function Toggle({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return <Tooltip content={label}><button type="button" aria-pressed={on} aria-label={label} onClick={onClick} className={cn('inline-flex size-7 items-center justify-center rounded-md [&_svg]:size-4', on ? 'bg-accent-soft text-accent-text' : 'text-fg-2 hover:bg-surface-2')}>{icon}</button></Tooltip>;
}

function GridRow({ children, h, cols, head }: { children: ReactNode; h: number; cols: Record<string, boolean>; head?: boolean }) {
  const tpl = ['76px', 'minmax(180px,1fr)', '48px', cols.start && '82px', cols.finish && '82px', cols.float && '40px', cols.pct && '56px', cols.variance && '46px', cols.bfinish && '82px', cols.preds && '110px', cols.resp && '40px'].filter(Boolean).join(' ');
  return <div className={cn('grid items-center gap-2 px-2', head && 'pb-1.5')} style={{ gridTemplateColumns: tpl, height: h }}>{children}</div>;
}

function CellInput({ value, onDone, num }: { value: string; onDone: (v: string | null) => void; num?: boolean }) {
  const [v, setV] = useState(value);
  return (
    <input autoFocus value={v} inputMode={num ? 'numeric' : undefined} onChange={(e) => setV(e.target.value)} onBlur={() => onDone(v)} onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') onDone(v); if (e.key === 'Escape') onDone(null); }}
      className={cn('h-6 w-full rounded border border-accent bg-surface px-1 text-[12.5px] outline-none', num && 'num text-end')} />
  );
}

function Resizer({ onResize }: { onResize: (dx: number) => void }) {
  const start = useRef<number | null>(null);
  return (
    <div role="separator" aria-orientation="vertical" className="absolute inset-y-0 end-[-3px] z-30 w-1.5 cursor-col-resize hover:bg-accent/40"
      onPointerDown={(e) => { start.current = e.clientX; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (start.current === null) return; onResize(e.clientX - start.current); start.current = e.clientX; }}
      onPointerUp={() => { start.current = null; }} />
  );
}

/* ---------------------------------------------------------------- Gantt */

function Gantt({ rows, rowH, cur, base, W, t0, t1, ppd, X, zoom, rtl, show, kids, sel, setSel, pct, onResize, onMove }: {
  rows: Act[]; rowH: number; cur: Calc | null; base: Calc | null; W: number; t0: number; t1: number; ppd: number; X: (d: number, w?: number) => number; zoom: Zoom; rtl: boolean;
  show: { baseline: boolean; critical: boolean; links: boolean; dataDate: boolean }; kids: Map<string, string[]>; sel: string; setSel: (id: string) => void;
  pct: (id: string) => number; onResize: (id: string, newEf: number) => void; onMove: (id: string, newEs: number) => void;
}) {
  const { lang, L, t } = useL();
  const fmt = useFmt();
  const ticks = useMemo(() => {
    const cal = lang === 'fa' ? 'fa-IR-u-ca-persian' : lang === 'fr' ? 'fr-FR' : 'en-GB';
    const mf = new Intl.DateTimeFormat(cal, { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const df = new Intl.DateTimeFormat(cal, { day: 'numeric', timeZone: 'UTC' });
    const months: { d: number; label: string }[] = []; const minor: { d: number; label: string }[] = [];
    let prev = '';
    for (let d = t0; d <= t1; d++) {
      const date = new Date(d * DAY); const m = mf.format(date);
      if (m !== prev) { months.push({ d, label: m }); prev = m; }
      if (zoom === 'day') minor.push({ d, label: df.format(date) });
      else if (zoom === 'week' && date.getUTCDay() === 6) minor.push({ d, label: df.format(date) });
    }
    return { months, minor };
  }, [t0, t1, zoom, lang]);
  const yOf = new Map(rows.map((a, i) => [a.id, i * rowH + rowH / 2]));
  const H = rows.length * rowH;
  const [drag, setDrag] = useState<{ id: string; mode: 'end' | 'move'; x0: number; dx: number } | null>(null);
  const days = (dx: number) => Math.round((rtl ? -dx : dx) / ppd);
  const dd = dn(DATA_DATE);

  const pointer = (id: string, mode: 'end' | 'move') => ({
    onPointerDown: (e: RPointerEvent) => { e.stopPropagation(); setSel(id); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag({ id, mode, x0: e.clientX, dx: 0 }); },
    onPointerMove: (e: RPointerEvent) => { if (drag && drag.id === id) setDrag({ ...drag, dx: e.clientX - drag.x0 }); },
    onPointerUp: () => {
      if (drag && drag.id === id) {
        const r = cur?.rows.get(id); const n = days(drag.dx);
        if (r && n !== 0) { if (drag.mode === 'end') onResize(id, dn(r.earlyFinish) + n); else onMove(id, dn(r.earlyStart) + n); }
      }
      setDrag(null);
    },
  });

  return (
    <div className="relative shrink-0" style={{ width: W }}>
      {/* header */}
      <div className="sticky top-0 z-10 h-[46px] border-b border-line bg-surface-2" style={{ width: W }}>
        {ticks.months.map((m) => <span key={m.d} className="absolute top-0 h-6 border-s border-line px-1.5 pt-1 text-[11px] font-medium text-fg-2" style={{ insetInlineStart: (m.d - t0) * ppd }}>{m.label}</span>)}
        {ticks.minor.map((m) => <span key={m.d} className="num absolute bottom-0 h-5 border-s border-line/60 px-1 text-[10px] text-fg-3" style={{ insetInlineStart: (m.d - t0) * ppd }}>{m.label}</span>)}
      </div>
      <div className="relative" style={{ height: H, width: W }}>
        {/* week/day stripes: non-working days */}
        {zoom === 'day' && Array.from({ length: t1 - t0 }, (_, i) => t0 + i).filter((d) => !working(d)).map((d) => <span key={d} className="absolute inset-y-0 bg-surface-2" style={{ insetInlineStart: (d - t0) * ppd, width: ppd }} />)}
        {ticks.months.map((m) => <span key={m.d} className="absolute inset-y-0 w-px bg-line/60" style={{ insetInlineStart: (m.d - t0) * ppd }} />)}
        {/* rows */}
        {rows.map((a, i) => <div key={a.id} onClick={() => setSel(a.id)} className={cn('absolute inset-x-0 border-b border-line/50', a.id === sel && 'bg-accent-soft/60')} style={{ top: i * rowH, height: rowH }} />)}
        {/* data date */}
        {show.dataDate && <span className="absolute inset-y-0 z-[5] border-s-2 border-dashed border-info" style={{ insetInlineStart: (dd - t0) * ppd }}><span className="absolute top-1 ms-1 whitespace-nowrap rounded bg-info px-1 text-[10px] text-white">{t('تاریخ وضعیت', 'Data date', 'Date d’état')}</span></span>}
        {/* links */}
        {show.links && cur && (
          <svg className="pointer-events-none absolute inset-0 z-[6] overflow-visible" width={W} height={H} aria-hidden>
            <defs><marker id="arr" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L6,3 L0,6 z" fill="var(--fg-2)" /></marker></defs>
            {rows.flatMap((a) => a.preds.map((pr) => {
              const ya = yOf.get(a.id); const yp = yOf.get(pr.id); const ra = cur.rows.get(a.id); const rp = cur.rows.get(pr.id);
              if (ya === undefined || yp === undefined || !ra || !rp) return null;
              const fromEnd = pr.type === 'FS' || pr.type === 'FF'; const toEnd = pr.type === 'FF' || pr.type === 'SF';
              const xf = fromEnd ? X(dn(rp.earlyFinish) + 1) : X(dn(rp.earlyStart));
              const xt = toEnd ? X(dn(ra.earlyFinish) + 1) : X(dn(ra.earlyStart));
              const dir = rtl ? -1 : 1; const mid = xf + dir * 6;
              const crit = show.critical && ra.critical && rp.critical;
              return <path key={`${pr.id}-${a.id}`} d={`M${xf},${yp} H${mid} V${ya} H${xt - dir * 2}`} fill="none" stroke={crit ? 'var(--danger)' : 'var(--line-strong)'} strokeWidth={crit ? 1.4 : 1} markerEnd="url(#arr)" />;
            }))}
          </svg>
        )}
        {/* bars */}
        {cur && rows.map((a, i) => {
          const r = cur.rows.get(a.id); if (!r) return null;
          const sum = kids.has(a.id); const y = i * rowH;
          let es = dn(r.earlyStart); let ef = dn(r.earlyFinish);
          if (drag?.id === a.id) { const n = days(drag.dx); if (drag.mode === 'end') ef = Math.max(es, ef + n); else { es += n; ef += n; } }
          const w = Math.max(ppd, (ef - es + 1) * ppd); const x = X(es, w);
          const b = base?.rows.get(a.id);
          const crit = show.critical && r.critical && !sum;
          return (
            <div key={a.id} className="absolute z-[7]" style={{ top: y, height: rowH, insetInlineStart: 0, width: W }}>
              {show.baseline && b && !a.milestone && !sum && (() => { const bw = (dn(b.earlyFinish) - dn(b.earlyStart) + 1) * ppd; return <span className="absolute h-1 rounded-full bg-fg-3/70" style={{ left: X(dn(b.earlyStart), bw), width: bw, top: rowH - 7 }} title={t('مبنا', 'Baseline', 'Référence')} />; })()}
              {a.milestone ? (
                <span className="absolute size-3 rotate-45 border border-surface bg-fg" style={{ left: X(es) - 6, top: rowH / 2 - 8, background: crit ? 'var(--danger)' : 'var(--fg)' }} title={`${L(a.name)} · ${fmt.date(r.earlyFinish)}`} />
              ) : sum ? (
                <span className="absolute h-2 rounded-sm bg-fg/80" style={{ left: x, width: w, top: rowH / 2 - 6 }}>
                  <span className="absolute -bottom-1 start-0 size-0 border-x-4 border-t-4 border-x-transparent border-t-fg/80" /><span className="absolute -bottom-1 end-0 size-0 border-x-4 border-t-4 border-x-transparent border-t-fg/80" />
                </span>
              ) : (
                <span {...pointer(a.id, 'move')} title={`${L(a.name)} · ${fmt.date(iso(es))} → ${fmt.date(iso(ef))}`}
                  className={cn('group absolute flex cursor-grab touch-none items-center overflow-hidden rounded-[4px] shadow-sm active:cursor-grabbing', a.id === sel && 'ring-2 ring-accent ring-offset-1 ring-offset-surface')}
                  style={{ left: x, width: w, top: rowH / 2 - 8, height: 14, background: crit ? 'color-mix(in oklab, var(--danger) 30%, var(--surface))' : 'color-mix(in oklab, var(--accent) 28%, var(--surface))' }}>
                  <span className="absolute inset-y-0 start-0" style={{ width: `${pct(a.id) * 100}%`, background: crit ? 'var(--danger)' : 'var(--accent)' }} />
                  <span {...pointer(a.id, 'end')} className="absolute inset-y-0 end-0 w-2 cursor-ew-resize bg-black/10 opacity-0 group-hover:opacity-100" aria-label="resize" />
                </span>
              )}
              {!sum && zoom !== 'month' && <span className="pointer-events-none absolute whitespace-nowrap text-[10.5px] text-fg-2" style={{ left: rtl ? undefined : x + w + 6, right: rtl ? W - x + 6 : undefined, top: rowH / 2 - 8 }}>{a.milestone ? fmt.dateShort(r.earlyFinish) : L(a.name)}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- details panel */

function Details({ a, r, base, kids, succs, byId, acts, onChange, onGo, pct }: {
  a: Act; r?: ScheduledActivity; base?: ScheduledActivity; kids: Map<string, string[]>; succs: { id: string; type: Rel; lag: number }[]; byId: Map<string, Act>; acts: Act[];
  onChange: (p: Partial<Act>) => void; onGo: (id: string) => void; pct: number;
}) {
  const { t, L } = useL();
  const fmt = useFmt();
  const sum = kids.has(a.id);
  const [newPred, setNewPred] = useState('');
  const field = (label: string, value: ReactNode) => <div className="min-w-0"><dt className="text-[11px] text-fg-2">{label}</dt><dd className="num truncate text-sm">{value}</dd></div>;
  return (
    <div className="h-[260px] shrink-0 border-t border-line bg-surface">
      <Tabs defaultValue="general" className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-line px-3">
          <div className="flex min-w-0 items-center gap-2 py-1.5"><span className="ltr text-xs text-fg-2">{a.id}</span><span className="truncate text-sm font-semibold">{L(a.name)}</span>{r?.critical && !sum && <Pill tone="danger">{t('بحرانی', 'Critical', 'Critique')}</Pill>}{a.milestone && <Pill tone="accent">{t('نقطه‌ی عطف', 'Milestone', 'Jalon')}</Pill>}</div>
          <TabsList className="ms-auto">
            <TabsTrigger value="general">{t('عمومی', 'General', 'Général')}</TabsTrigger>
            <TabsTrigger value="rel" count={a.preds.length + succs.length}>{t('رابطه‌ها', 'Relationships', 'Relations')}</TabsTrigger>
            <TabsTrigger value="progress">{t('پیشرفت', 'Progress', 'Avancement')}</TabsTrigger>
            <TabsTrigger value="resources">{t('منابع', 'Resources', 'Ressources')}</TabsTrigger>
            <TabsTrigger value="notes">{t('یادداشت و تاریخچه', 'Notes and history', 'Notes et historique')}</TabsTrigger>
          </TabsList>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-3">
          <TabsContent value="general">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 lg:grid-cols-6">
              <div><dt className="text-[11px] text-fg-2">{t('مدت (روز کاری)', 'Duration (working days)', 'Durée (jours ouvrés)')}</dt><dd>{sum || a.milestone ? <span className="num text-sm">{r ? fmt.num(r.durationDays) : '—'}</span> : <input type="number" min={1} value={a.dur} onChange={(e) => onChange({ dur: Math.max(1, Number(e.target.value) || 1) })} className="num h-7 w-20 rounded-md border border-line-input bg-surface px-2 text-sm" />}</dd></div>
              {field(t('شروع زود', 'Early start', 'Début au plus tôt'), r ? fmt.date(r.earlyStart) : '—')}
              {field(t('پایان زود', 'Early finish', 'Fin au plus tôt'), r ? fmt.date(r.earlyFinish) : '—')}
              {field(t('شروع دیر', 'Late start', 'Début au plus tard'), fmt.date(r?.lateStart ?? null))}
              {field(t('پایان دیر', 'Late finish', 'Fin au plus tard'), fmt.date(r?.lateFinish ?? null))}
              {field(t('شناوری کل / آزاد', 'Total / free float', 'Marge totale / libre'), r ? `${fmt.num(r.totalFloat ?? 0)} / ${fmt.num(r.freeFloat ?? 0)}` : '—')}
              {field(t('پایان مبنا', 'Baseline finish', 'Fin de référence'), fmt.date(base?.earlyFinish ?? null))}
              {field(t('تقویم', 'Calendar', 'Calendrier'), t('۶ روز، جمعه تعطیل', '6-day, Friday off', '6 jours, vendredi chômé'))}
              <div><dt className="text-[11px] text-fg-2">{t('قید', 'Constraint', 'Contrainte')}</dt><dd className="flex items-center gap-1 text-sm">{a.constraint ? <><span className="ltr">{a.constraint.type}</span> {fmt.date(a.constraint.date)} {!sum && <button type="button" className="text-xs text-accent-text" onClick={() => onChange({ constraint: null })}>{t('برداشتن', 'Remove', 'Retirer')}</button>}</> : '—'}</dd></div>
              <div><dt className="text-[11px] text-fg-2">{t('مسئول', 'Responsible', 'Responsable')}</dt><dd className="flex items-center gap-1.5 text-sm"><Av id={a.resp} size={18} />{person(a.resp).name}</dd></div>
              {field(t('WBS', 'WBS', 'WBS'), <span className="ltr">{r?.wbs ?? '—'}</span>)}
              {field(t('پیشرفت تا تاریخ وضعیت', 'Progress at data date', 'Avancement à la date d’état'), fmt.pct(pct))}
            </dl>
          </TabsContent>
          <TabsContent value="rel">
            <div className="grid gap-4 md:grid-cols-2">
              <RelList title={t('پیش‌نیازها', 'Predecessors', 'Prédécesseurs')} items={a.preds} byId={byId} onGo={onGo}
                onType={(id, type) => onChange({ preds: a.preds.map((p) => (p.id === id ? { ...p, type } : p)) })}
                onLag={(id, lag) => onChange({ preds: a.preds.map((p) => (p.id === id ? { ...p, lag } : p)) })}
                onRemove={(id) => onChange({ preds: a.preds.filter((p) => p.id !== id) })}
                add={!sum && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <select value={newPred} onChange={(e) => setNewPred(e.target.value)} className="h-7 flex-1 rounded-md border border-line-input bg-surface px-1.5 text-xs">
                      <option value="">{t('افزودن پیش‌نیاز…', 'Add predecessor…', 'Ajouter un prédécesseur…')}</option>
                      {acts.filter((x) => !kids.has(x.id) && x.id !== a.id && !a.preds.some((p) => p.id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.id} · {L(x.name)}</option>)}
                    </select>
                    <Button size="sm" variant="secondary" disabled={!newPred} onClick={() => { onChange({ preds: [...a.preds, { id: newPred, type: 'FS', lag: 0 }] }); setNewPred(''); }}><Plus className="size-3.5" /></Button>
                  </div>
                )} />
              <RelList title={t('پسین‌ها (در نسخه‌ی قدیمی نبود)', 'Successors (new; not in the legacy app)', 'Successeurs (nouveau)')} items={succs} byId={byId} onGo={onGo} />
            </div>
          </TabsContent>
          <TabsContent value="progress">
            <div className="flex flex-wrap items-start gap-6">
              <div className="w-64"><div className="mb-1 flex justify-between text-xs"><span className="text-fg-2">{t('درصد فیزیکی', 'Physical %', '% physique')}</span><span className="num font-medium">{fmt.pct(pct)}</span></div><div className="h-2 overflow-hidden rounded-full bg-surface-3"><div className="h-full bg-accent" style={{ width: `${pct * 100}%` }} /></div></div>
              <dl className="grid grid-cols-3 gap-x-6 gap-y-2 text-sm">{field(t('شروع واقعی', 'Actual start', 'Début réel'), pct > 0 && r ? fmt.date(r.earlyStart) : '—')}{field(t('پایان واقعی', 'Actual finish', 'Fin réelle'), pct >= 1 && r ? fmt.date(r.earlyFinish) : '—')}{field(t('منبع پیشرفت', 'Progress source', 'Source'), t('گزارش روزانه‌ی تأییدشده', 'Approved daily reports', 'Rapports journaliers'))}</dl>
              <Concept>{t('ورود پیشرفت: گام PC-3', 'Progress entry: step PC-3', 'Saisie d’avancement : étape PC-3')}</Concept>
            </div>
          </TabsContent>
          <TabsContent value="resources">
            <div className="flex flex-wrap items-end gap-6">
              <table className="text-sm"><thead><tr className="text-[11px] text-fg-2"><th scope="col" className="pe-6 text-start font-medium">{t('منبع', 'Resource', 'Ressource')}</th><th scope="col" className="pe-6 text-end font-medium">{t('نفر در روز', 'Per day', 'Par jour')}</th><th scope="col" className="text-end font-medium">{t('نفر-روز', 'Man-days', 'Jours-homme')}</th></tr></thead>
                <tbody>{[[t('جوشکار', 'Welder', 'Soudeur'), 6], [t('لوله‌کش', 'Pipe fitter', 'Tuyauteur'), 8], [t('جرثقیل ۵۰ تن', '50 t crane', 'Grue 50 t'), 1]].map(([n, q]) => <tr key={String(n)}><td className="pe-6">{n}</td><td className="num pe-6 text-end">{fmt.num(Number(q))}</td><td className="num text-end">{fmt.num(Number(q) * a.dur)}</td></tr>)}</tbody></table>
              <div className="flex h-16 items-end gap-0.5">{Array.from({ length: 24 }, (_, i) => <span key={i} className={cn('w-2.5 rounded-t-sm', i > 14 && i < 19 ? 'bg-danger' : 'bg-accent/70')} style={{ height: `${30 + ((i * 37) % 60)}%` }} />)}</div>
              <Concept>{t('بارگذاری و تسطیح منابع: گام PC-6', 'Loading and levelling: step PC-6', 'Charge et lissage : étape PC-6')}</Concept>
            </div>
          </TabsContent>
          <TabsContent value="notes">
            <ul className="flex flex-col gap-2 text-sm">
              <li className="flex gap-2"><Av id="u3" size={20} /><span><b>Claire Martin</b> <span className="text-fg-2">{t('مدت را از ۱۲ به ۱۸ روز تغییر داد · دلیل: تأخیر حمل', 'changed duration 12 → 18 d · reason: delivery delay', 'a changé la durée 12 → 18 j · motif : retard de livraison')}</span></span></li>
              <li className="flex gap-2"><Av id="u4" size={20} /><span><b>Arash Nouri</b> <span className="text-fg-2">{t('@Claire جرثقیل از هفته‌ی بعد در دسترس است.', '@Claire the crane is available from next week.', '@Claire la grue est disponible la semaine prochaine.')}</span></span></li>
            </ul>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

function RelList({ title, items, byId, onGo, onType, onLag, onRemove, add }: {
  title: string; items: { id: string; type: Rel; lag: number }[]; byId: Map<string, Act>; onGo: (id: string) => void;
  onType?: (id: string, t: Rel) => void; onLag?: (id: string, l: number) => void; onRemove?: (id: string) => void; add?: ReactNode;
}) {
  const { L, t } = useL();
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold"><ArrowRightLeft className="size-3.5 text-fg-2" />{title}</div>
      {items.length === 0 ? <p className="text-xs text-fg-2">{t('هیچ', 'None', 'Aucun')}</p> : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {items.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-2 py-1 text-xs">
              <button type="button" onClick={() => onGo(p.id)} className="ltr w-20 shrink-0 text-start text-accent-text hover:underline">{p.id}</button>
              <span className="min-w-0 flex-1 truncate">{byId.get(p.id) ? L(byId.get(p.id)!.name) : '?'}</span>
              {onType ? <select value={p.type} onChange={(e) => onType(p.id, e.target.value as Rel)} className="h-6 rounded border border-line-input bg-surface px-1">{(['FS', 'SS', 'FF', 'SF'] as Rel[]).map((x) => <option key={x}>{x}</option>)}</select> : <span className="ltr">{p.type}</span>}
              {onLag ? <input type="number" value={p.lag} onChange={(e) => onLag(p.id, Number(e.target.value) || 0)} className="num h-6 w-12 rounded border border-line-input bg-surface px-1 text-end" aria-label={t('تأخیر', 'Lag', 'Décalage')} /> : <span className="num w-8 text-end">{p.lag ? (p.lag > 0 ? '+' : '') + p.lag : ''}</span>}
              {onRemove && <button type="button" onClick={() => onRemove(p.id)} aria-label={t('حذف', 'Remove', 'Retirer')} className="rounded p-0.5 text-fg-2 hover:text-danger"><Minus className="size-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}
      {add}
      {!onType && <p className="mt-1.5 flex items-center gap-1 text-[11px] text-fg-2"><Maximize2 className="size-3" />{t('روی کد بزنید تا به آن فعالیت بروید.', 'Click a code to go to that activity.', 'Cliquez un code pour y aller.')}</p>}
    </div>
  );
}
