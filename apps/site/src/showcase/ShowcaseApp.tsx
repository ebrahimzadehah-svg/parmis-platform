import type { CSSProperties, ReactNode } from 'react';
import { Bell, Building2, Check, ChevronRight, Clock, Home, Inbox, ListTodo, Search, X } from 'lucide-react';
import { Badge, Code, Kbd, PaxMonogram } from '@pax/ui';
import type { Lang } from '../content/types';
import { Glyph } from '../components/Glyph';
import { day, money, num, pct } from '../components/preview/fmt';
import { moneyK } from './format';
import { SC } from './i18n';
import type { Target } from './script';

/* The application screen the hero showcase animates: a 1120 × 640 canvas with the @pax/ui shell (sidebar, top
   bar), three module views (Procurement with the purchase-order sheet, Finance commitments, Management
   dashboard), the cursor and the click ripple. Static markup rendered at build time; engine.ts only changes
   data attributes, text and CSS variables. Hooks: data-sc (script targets), data-v (view layers), data-po /
   data-fin (state-dependent variants). Synthetic data; layout mirrors in RTL, time charts stay left-to-right. */

export const CANVAS = { w: 1120, h: 640 } as const;

const sc = (t: Target) => ({ 'data-sc': t });
type Views = 'proc' | 'fin' | 'mgmt';

const PROC_ROWS = [
  { no: 'PR-0415', sup: -1, amount: 9600, tone: 'neutral' as const },
  { no: 'PO-0412', sup: 1, amount: 18400, tone: 'info' as const },
  { no: 'PO-0388', sup: 2, amount: 12750, tone: 'accent' as const },
  { no: 'PO-0371', sup: 3, amount: 8930, tone: 'success' as const },
  { no: 'PO-0365', sup: 4, amount: 21600, tone: 'purple' as const },
];
const FIN_ROWS = [
  { no: 'PO-0412', src: 'procurement' as const, amount: 18400, tone: 'accent' as const },
  { no: 'PO-0388', src: 'procurement' as const, amount: 12750, tone: 'accent' as const },
  { no: 'PO-0371', src: 'procurement' as const, amount: 8930, tone: 'info' as const },
  { no: 'FC-0102', src: 'finance' as const, amount: 54000, tone: 'accent' as const },
  { no: 'PO-0365', src: 'procurement' as const, amount: 21600, tone: 'purple' as const },
];
/** commitments by month, k€ (Jun → Nov); November grows by 18.4 with PO-0412 */
const MONTHS = [38, 52, 41, 66, 58, 71];
const NOV_ADD = 18.4;
const CENTRES = [62, 48, 71, 39];
const IT_ADD = 8;

function Nav({ icon, label, count, view, hook, accent }: { icon: ReactNode; label: string; count?: ReactNode; view?: Views; hook?: Target; accent?: boolean }) {
  return (
    <div className="sc-nav" data-nav={view} {...(hook ? sc(hook) : {})}>
      <span className="sc-nav-ic">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined && <span className={`num shrink-0 rounded-sm px-1 text-2xs font-medium ${accent ? 'bg-accent text-on-accent' : 'text-fg-2s'}`}>{count}</span>}
    </div>
  );
}

function Head({ slug, title, children }: { slug: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-2">
      <span className="flex size-7 items-center justify-center rounded-md border border-line text-accent-text"><Glyph slug={slug} /></span>
      <h3 className="text-lg font-semibold tracking-[-0.01em]">{title}</h3>
      {children}
    </div>
  );
}

function Tile({ label, value, sub, hook, className = '' }: { label: string; value: ReactNode; sub?: ReactNode; hook?: Target; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5 ${className}`}>
      <span className="truncate text-xs text-fg-2">{label}</span>
      <span className="num truncate text-xl font-semibold tracking-[-0.01em]" {...(hook ? sc(hook) : {})}>{value}</span>
      {sub && <span className="truncate text-xs text-fg-2">{sub}</span>}
    </div>
  );
}

function Step({ state, title, who }: { state: 'done' | 'current'; title: string; who: string }) {
  const ic = state === 'done'
    ? <span className="sc-step-ic sc-step-ic--done"><Check className="size-3" strokeWidth={2.5} /></span>
    : <span className="sc-step-ic sc-step-ic--cur"><Clock className="size-3" /></span>;
  return (
    <li className="relative flex gap-3 pb-3 last:pb-0">
      {ic}
      <div className="min-w-0 flex-1 text-sm"><span className="font-medium">{title}</span> <span className="text-fg-2">{who}</span></div>
    </li>
  );
}

export function ShowcaseApp({ lang }: { lang: Lang }) {
  const s = SC[lang];
  const f = s.frame;
  const r = s.record;
  const fin = s.fin;
  const m = s.mgmt;
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const crumbs: [Views, readonly string[]][] = [['proc', s.proc.crumb], ['fin', fin.crumb], ['mgmt', m.crumb]];
  const maxBar = 100;
  const trendPts = (nov: number) => MONTHS.map((v, i) => `${20 + i * 52},${110 - (i === 5 ? nov : v)}`).join(' ');
  return (
    <div dir={dir} className="sc-canvas bg-canvas text-start text-fg" style={{ width: CANVAS.w, height: CANVAS.h, fontSize: 14, lineHeight: 1.45 }}>
      {/* sidebar */}
      <div className="flex w-[212px] shrink-0 flex-col gap-0.5 border-e border-line bg-sidebar p-2">
        <div className="mb-1 flex h-8 items-center gap-2 px-1.5"><PaxMonogram size={20} /><span className="truncate text-sm font-semibold">{f.company}</span></div>
        <div className="mb-2 flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-fg-2"><Search className="size-4" /><span className="flex-1">{f.search}</span><Kbd>⌘K</Kbd></div>
        <Nav icon={<Home />} label={f.home} />
        <Nav icon={<ListTodo />} label={f.tasks} count={num(4, lang)} />
        <Nav icon={<Inbox />} label={f.approvals} count={<span {...sc('nav-approvals-count')}>{num(6, lang)}</span>} accent />
        <Nav icon={<Bell />} label={f.notifications} count={num(3, lang)} />
        <p className="mt-3 px-2 text-2xs font-medium text-fg-2s">{f.modules}</p>
        <Nav icon={<Glyph slug="procurement" />} label={f.mods.procurement} view="proc" />
        <Nav icon={<Glyph slug="finance" />} label={f.mods.finance} view="fin" hook="nav-finance" />
        <Nav icon={<Glyph slug="company-management" />} label={f.mods['company-management']} view="mgmt" hook="nav-mgmt" />
        <Nav icon={<Glyph slug="hr" />} label={f.mods.hr} />
        <p className="mt-3 px-2 text-2xs font-medium text-fg-2s">{f.projects}</p>
        <div className="flex h-8 items-center gap-2 px-2 text-sm text-fg-2s"><Building2 className="size-4" /><span className="truncate">{f.noProject}</span></div>
      </div>

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* top bar */}
        <div className="relative flex h-11 shrink-0 items-center border-b border-line bg-surface px-3 text-sm">
          {crumbs.map(([v, [a, b]]) => (
            <span key={v} data-v={v} className="sc-layer absolute inset-y-0 start-3 flex items-center gap-1.5">
              <span className="text-fg-2">{a}</span><ChevronRight className="flip-rtl size-3.5 text-fg-3" /><span className="font-medium">{b}</span>
            </span>
          ))}
          <span className="ms-auto inline-flex h-6 items-center gap-1.5 rounded-md border border-line px-2 text-xs text-fg-2"><Building2 className="size-3.5" />{f.companyWide}</span>
        </div>

        <div className="relative min-h-0 flex-1">
          {/* ── Procurement */}
          <section data-v="proc" className="sc-layer absolute inset-0 flex flex-col gap-3 p-4">
            <Head slug="procurement" title={s.proc.title}>
              <span className="num text-sm text-fg-2">{num(64, lang)}</span>
              <span className="ms-auto inline-flex h-7 items-center rounded-md bg-accent px-2.5 text-xs font-medium text-on-accent">+ {s.proc.add}</span>
            </Head>
            <div className="grid min-h-0 flex-1 grid-cols-[1fr_216px] gap-3">
              <div className="self-start overflow-hidden rounded-lg border border-line bg-surface text-[13px]">
                <div className="sc-grid-proc h-8 border-b border-line bg-surface-2 text-xs font-medium text-fg-2">
                  {s.proc.cols.map((c, i) => (i === 2 ? null : <span key={c} className={i === 3 ? 'text-end' : ''}>{c}</span>))}
                </div>
                {PROC_ROWS.map((row, i) => (
                  <div key={row.no} className="sc-grid-proc sc-row h-12 border-b border-line last:border-0" {...(i === 1 ? sc('row-po') : {})}>
                    <Code className="font-medium">{row.no}</Code>
                    <span className="truncate">{s.proc.items[i]}</span>
                    <span className="num text-end font-medium">{money(row.amount, lang)}</span>
                    {i === 1 ? (
                      <span className="sc-swap">
                        <span data-po-show="pending"><Badge tone="info">{s.proc.labels[i]}</Badge></span>
                        <span data-po-show="approved"><Badge tone="accent">{s.proc.approved}</Badge></span>
                      </span>
                    ) : <span><Badge tone={row.tone} variant="plain">{s.proc.labels[i]}</Badge></span>}
                  </div>
                ))}
              </div>
              <div className="flex min-w-0 flex-col gap-3">
                <Tile label={s.proc.commit} value={money(146200, lang)} sub={s.proc.commitSub} />
                <div className="rounded-lg border border-line bg-surface p-3">
                  <p className="text-xs font-medium text-fg-2">{s.proc.waiting}</p>
                  <div className="mt-2 flex items-center gap-2 text-sm"><Code className="font-medium">PO-0412</Code><span className="num ms-auto">{money(18400, lang)}</span></div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="sc-wait-bar h-full rounded-full bg-info" /></div>
                </div>
              </div>
            </div>

            {/* record sheet (slides in from the inline end) */}
            <div className="sc-scrim absolute inset-0" />
            <aside className="sc-sheet absolute inset-y-0 end-0 w-[430px] border-s border-line bg-surface" {...sc('sheet')}>
              <div {...sc('sheet-card')}>
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <Code className="text-sm font-semibold">PO-0412</Code>
                <span className="sc-swap">
                  <span data-po-show="pending"><Badge tone="info">{r.pending}</Badge></span>
                  <span data-po-show="approved"><Badge tone="success">{r.approved}</Badge></span>
                </span>
                <X className="ms-auto size-4 text-fg-2" />
              </div>
              <div className="flex flex-col gap-4 p-4">
                <h4 className="text-base font-semibold">{r.title}</h4>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {[s.proc.suppliers[1], money(18400, lang), r.budget, day(r.needed, lang)].map((v, i) => (
                    <div key={i} className="min-w-0"><dt className="text-xs text-fg-2">{r.fields[i]}</dt><dd className={`truncate ${i === 1 ? 'num font-medium' : ''}`}>{v}</dd></div>
                  ))}
                </dl>
                <ol className="sc-steps">
                  <Step state="done" title={r.steps[0]} who={r.who[0]} />
                  <Step state="done" title={r.steps[1]} who={r.who[1]} />
                  <li className="relative flex gap-3">
                    <span className="sc-swap">
                      <span data-po-show="pending" className="sc-step-ic sc-step-ic--cur"><Clock className="size-3" /></span>
                      <span data-po-show="approved" className="sc-step-ic sc-step-ic--done"><Check className="size-3" strokeWidth={2.5} /></span>
                    </span>
                    <div className="min-w-0 flex-1 text-sm"><span className="font-medium">{r.steps[2]}</span> <span className="text-fg-2">{r.who[2]}</span></div>
                  </li>
                </ol>
                <div>
                  <p className="mb-1 text-xs font-medium text-fg-2">{r.comment}</p>
                  <div className="sc-field" {...sc('comment')}>
                    <span className="sc-type" data-ph={r.placeholder} data-text={r.typed} {...sc('comment-text')} />
                  </div>
                </div>
                <div>
                  <div data-po-show="pending" className="flex justify-end gap-2">
                    <span className="inline-flex h-8 items-center rounded-md border border-line-strong px-3 text-sm font-medium">{r.reject}</span>
                    <span className="sc-approve inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-sm font-medium text-on-accent" {...sc('btn-approve')}><Check className="size-4" />{r.approve}</span>
                  </div>
                  <div data-po-show="approved" className="flex h-8 items-center justify-end gap-1.5 text-sm font-medium text-success"><Check className="size-4" />{r.approved}</div>
                </div>
                <div className="sc-toast flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm" {...sc('toast')}>
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-3.5" strokeWidth={2.5} /></span>
                  <span className="flex min-w-0 flex-col items-start gap-1">
                    <span>{r.toast}</span>
                    <span dir="ltr" className="rounded-sm bg-surface px-1.5 py-0.5 font-mono text-[11px] text-fg-2 ring-1 ring-line">procurement.po.approved → finance</span>
                  </span>
                </div>
              </div>
              </div>
            </aside>
          </section>

          {/* ── Finance: commitments */}
          <section data-v="fin" className="sc-layer absolute inset-0 flex flex-col gap-3 p-4">
            <Head slug="finance" title={fin.title}>
              <span className="num text-sm text-fg-2"><span data-fin-show="before">{num(23, lang)}</span><span data-fin-show="after">{num(24, lang)}</span></span>
            </Head>
            <div className="flex flex-col gap-3" {...sc('fin-main')}>
              <div className="grid grid-cols-[1fr_1fr_1.25fr] gap-3">
                <Tile label={fin.open} value={money(612400, lang)} sub={fin.openSub} hook="fin-open" />
                <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surface px-3 py-2.5">
                  <span className="truncate text-xs text-fg-2">{fin.budget}</span>
                  <span className="num text-xl font-semibold tracking-[-0.01em]">
                    <span {...sc('fin-budget-pct')}>{pct(62, lang, 0)}</span>
                  </span>
                  <span className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <span className="sc-grow block h-full rounded-full bg-accent" style={{ '--w0': `${CENTRES[0]}%`, '--dw': `${IT_ADD}%` } as CSSProperties} {...sc('fin-budget')} />
                  </span>
                  <span className="truncate text-xs text-fg-2">{fin.budgetSub}</span>
                </div>
                <div className="min-w-0 rounded-lg border border-line bg-surface px-3 py-2.5">
                  <div className="flex items-center text-xs text-fg-2"><span>{fin.chart}</span><span className="ms-auto">{fin.chartMeta}</span></div>
                  <div dir="ltr" className="mt-2 flex h-[64px] items-end gap-2">
                    {MONTHS.map((v, i) => (
                      <div key={i} className="flex flex-1 flex-col items-center gap-1">
                        <span
                          className={`sc-bar block w-full rounded-t-sm ${i === 5 ? 'bg-accent' : 'bg-accent/35'}`}
                          style={{ '--h0': `${(v / maxBar) * 48}px`, '--dh': i === 5 ? `${(NOV_ADD / maxBar) * 48}px` : '0px' } as CSSProperties}
                          {...(i === 5 ? sc('fin-bar-nov') : {})}
                        />
                        <span className="text-[10px] leading-none text-fg-2">{fin.months[i]}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="relative overflow-hidden rounded-lg border border-line bg-surface text-[13px]">
                <div className="sc-grid-fin h-8 border-b border-line bg-surface-2 text-xs font-medium text-fg-2">
                  {fin.cols.map((c, i) => <span key={c} className={i === 3 ? 'text-end' : ''}>{c}</span>)}
                </div>
                {FIN_ROWS.map((row, i) => (
                  <div key={row.no} className={`sc-grid-fin border-b border-line last:border-0 ${i === 0 ? 'sc-newrow' : 'h-10'}`} {...(i === 0 ? sc('fin-row-new') : {})}>
                    <Code className="font-medium">{row.no}</Code>
                    <span className="truncate">{fin.rows[i]}</span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs">
                      <Glyph slug={row.src} className="size-3.5 text-fg-2" />{fin.src[row.src]}
                      {row.src === 'procurement' && <span className="rounded-sm bg-accent-soft px-1 text-2xs font-medium text-accent-text">{fin.auto}</span>}
                    </span>
                    <span className="num text-end font-medium">{money(row.amount, lang)}</span>
                    <span><Badge tone={row.tone}>{fin.st[i]}</Badge></span>
                  </div>
                ))}
                <span className="sc-tip sc-tip--fin" data-tip-for="fin">{fin.tip} · <bdi dir="ltr" className="font-mono text-[11px]">procurement.po.approved</bdi></span>
              </div>
            </div>
          </section>

          {/* ── Management: executive dashboard (read-only, Reporting) */}
          <section data-v="mgmt" className="sc-layer absolute inset-0 flex flex-col gap-3 p-4">
            <Head slug="company-management" title={m.title}>
              <span className="text-sm text-fg-2">{m.period}</span>
              <span className="ms-auto rounded-md border border-line px-2 py-0.5 text-xs text-fg-2">{m.readOnly}</span>
            </Head>
            <div className="grid grid-cols-4 gap-3" {...sc('mgmt-kpis')}>
              <Tile label={m.kpis[0]} value={moneyK(612.4, lang)} sub={m.kpiSub[0]} hook="mgmt-open" />
              <Tile label={m.kpis[1]} value={num(6, lang)} sub={m.kpiSub[1]} hook="mgmt-approvals" />
              <Tile label={m.kpis[2]} value={lang === 'en' ? '€4.82M' : lang === 'fr' ? '4,82 M€' : '۴٫۸۲ میلیون €'} sub={m.kpiSub[2]} />
              <Tile label={m.kpis[3]} value={pct(96.4, lang)} sub={m.kpiSub[3]} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-line bg-surface">
                <p className="flex h-10 items-center border-b border-line px-3 text-sm font-semibold">{m.centres}</p>
                <ul className="flex flex-col gap-3 p-3">
                  {CENTRES.map((v, i) => (
                    <li key={i} className="grid grid-cols-[120px_1fr_44px] items-center gap-3 text-xs">
                      <span className="truncate">{m.centreNames[i]}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-surface-3">
                        <span className={`sc-grow block h-full rounded-full ${i === 0 ? 'bg-accent' : 'bg-accent/40'}`} style={{ '--w0': `${v}%`, '--dw': i === 0 ? `${IT_ADD}%` : '0%' } as CSSProperties} {...(i === 0 ? sc('mgmt-it') : {})} />
                      </span>
                      <span className="num text-end font-medium">
                        {i === 0 ? <span {...sc('mgmt-it-pct')}>{pct(v, lang, 0)}</span> : pct(v, lang, 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="relative rounded-lg border border-line bg-surface" {...sc('mgmt-trend')}>
                <p className="flex h-10 items-center border-b border-line px-3 text-sm font-semibold">{m.trend}</p>
                <div dir="ltr" className="relative p-3">
                  <svg viewBox="0 0 300 124" className="block h-auto w-full overflow-visible" aria-hidden="true">
                    {[10, 43, 76, 110].map((y) => <line key={y} x1="0" x2="300" y1={y} y2={y} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
                    <polyline className="sc-trend" points={trendPts(MONTHS[5])} data-from={trendPts(MONTHS[5])} data-to={trendPts(MONTHS[5] + NOV_ADD)} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" {...sc('mgmt-trend-line')} />
                    <g className="sc-dot" style={{ '--dy': `${-NOV_ADD}px` } as CSSProperties} {...sc('mgmt-trend-dot')}>
                      <circle cx={280} cy={110 - MONTHS[5]} r="9" fill="var(--accent)" opacity=".15" />
                      <circle cx={280} cy={110 - MONTHS[5]} r="4" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                    </g>
                  </svg>
                  <div className="relative mt-1 h-3 text-[10px] leading-none text-fg-2">{fin.months.map((x, i) => <span key={x} className="absolute -translate-x-1/2" style={{ left: `${((20 + i * 52) / 300) * 100}%` }}>{x}</span>)}</div>
                  <span className="sc-tip sc-tip--trend" data-tip-for="mgmt" dir={dir}>{m.tip}</span>
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-line bg-surface">
              <p className="flex h-10 items-center border-b border-line px-3 text-sm font-semibold">{m.activity}</p>
              <ul className="text-[13px]">
                {m.acts.map((a, i) => (
                  <li key={i} className={`flex h-9 items-center gap-2 border-b border-line px-3 last:border-0 ${i === 0 ? 'bg-accent-soft/60' : ''}`}>
                    <Glyph slug={['procurement', 'hr', 'procurement'][i]} className="size-3.5 shrink-0 text-fg-2" />
                    <span className="min-w-0 flex-1 truncate">{a}</span>
                    <span className="shrink-0 text-xs text-fg-2">{m.when[i]}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>

      {/* cursor, ripple and the cursor's resting place (inline end, bottom: mirrors in RTL) */}
      <span className="sc-home absolute bottom-16 end-24 size-px" {...sc('cursor-home')} />
      <span className="sc-ripple" aria-hidden="true" />
      <svg className="sc-cursor" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <path d="M3 2 L3 17.5 L7.2 13.6 L10 19.8 L12.9 18.5 L10.2 12.4 L16 12.2 Z" fill="#0b1320" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
