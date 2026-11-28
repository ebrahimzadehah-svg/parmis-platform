/* Module readiness (ADR-043 console): every software module on one board, with the gates between "planned" and "in use"
   kept apart: built (development status from the product map, and whether its code runs in this release), released
   (catalogue availability, set in the console), on sale (an active public offer gives it) and in use (companies that
   have it now). For each module the next gate it has to pass, and its place in the build order (PHASE6_PLAN 1). */
import { useMemo, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import { Badge, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { CAPABILITIES, CAPABILITY_GROUPS, type CapabilityGroup, type DevStatus } from '@pax/shared';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import type { Catalogue } from '@/lib/types';
import { Shell } from '@/shell';
import { Loaded, PageHeader, useCatalogue } from './common';
import { EvidenceView } from './evidence';

const DEV_TONE: Record<DevStatus, Tone> = { planned: 'neutral', foundation: 'neutral', 'in-development': 'info', 'functional-preview': 'accent', 'architecture-defined': 'neutral', 'professional-validation': 'warning', 'specialist-validation': 'warning', 'release-candidate': 'success', commercial: 'success', retired: 'neutral' };
const loc = (x: Partial<Record<'en' | 'fr' | 'fa', string>> | undefined, lang: string) => (x ? (x as Record<string, string>)[lang] ?? x.en ?? '' : '');
/* Build order (PHASE6_PLAN section 1; ADR-025, ADR-029, ADR-043). Core services were built in Phases 3 to 5. */
const ROADMAP: Record<string, string> = {
  'project-controls': '6.1', forms: '6.2', site: '6.3', 'hse-quality': '6.3a', risk: '6.3b',
  contracts: '6.4', finance: '6.5', subcontracts: '6.6', procurement: '6.7', hr: '6.8', equipment: '6.9', engineering: '6.10', correspondence: '6.10', 'company-management': '6.10',
};
type Stage = 'planned' | 'building' | 'released' | 'sold' | 'used';
const STAGES: Stage[] = ['planned', 'building', 'released', 'sold', 'used'];
interface Adoption { adoption: Record<string, { enabled: number; readOnly: number; blocked: number }>; running: string[] }

export function ReadinessPage() {
  const { t, lang, fmt, fill } = useT();
  const cat = useCatalogue();
  const sys = useResource((signal) => api<Adoption>('GET', '/console/system/modules', { signal }), [], ['tenants', 'catalogue']);
  const [scope, setScope] = useState<'business' | 'core'>('business');
  const [stage, setStage] = useState<Stage | ''>('');
  /* gate 7 of ADR-051: the evidence of real runs next to the module board */
  const [view, setView] = useState<'modules' | 'evidence'>(() => (location.hash.includes('view=evidence') ? 'evidence' : 'modules'));
  return (
    <Shell crumbs={[{ label: t.nav.readiness }]}>
      <PageHeader title={t.readiness.title} sub={t.readiness.sub} />
      <div className="mb-4"><Segmented ariaLabel={t.readiness.title} value={view} onChange={setView} options={[{ value: 'modules', label: t.qa.views.modules }, { value: 'evidence', label: t.qa.views.evidence }]} /></div>
      {view === 'evidence' ? <EvidenceView /> : <Loaded r={cat}>{(c) => (
        <Loaded r={sys}>{(s) => <Board c={c} s={s} scope={scope} setScope={setScope} stage={stage} setStage={setStage} lang={lang} t={t} fmt={fmt} fill={fill} />}</Loaded>
      )}</Loaded>}
    </Shell>
  );
}

function Board({ c, s, scope, setScope, stage, setStage, lang, t, fmt, fill }: {
  c: Catalogue; s: Adoption; scope: 'business' | 'core'; setScope: (v: 'business' | 'core') => void; stage: Stage | ''; setStage: (v: Stage | '') => void;
  lang: string; t: ReturnType<typeof useT>['t']; fmt: ReturnType<typeof useT>['fmt']; fill: ReturnType<typeof useT>['fill'];
}) {
  const r = t.readiness;
  const rows = useMemo(() => CAPABILITIES.filter((x) => x.module && x.id === x.module && (scope === 'core' ? x.type === 'core-service' : x.type !== 'core-service')).map((cap) => {
    const key = cap.module!;
    const mod = c.modules.find((m) => m.key === key);
    const running = s.running.find((m) => m.startsWith(`${key}@`)) ?? null;
    const built = cap.status !== 'planned' && cap.status !== 'foundation';
    const released = mod?.availability === 'ga' || mod?.availability === 'beta';
    const offers = c.items.filter((i) => i.status === 'active' && i.audience === 'public' && (i.content.includesFutureModules || i.content.modules?.includes(key)));
    const a = s.adoption[key] ?? { enabled: 0, readOnly: 0, blocked: 0 };
    const stageOf: Stage = a.enabled > 0 && released ? 'used' : offers.length > 0 && released ? 'sold' : released ? 'released' : built || running ? 'building' : 'planned';
    return { cap, key, mod, running, built, released, offers, a, stage: stageOf };
  }), [c, s, scope]);
  const counts = Object.fromEntries(STAGES.map((x) => [x, rows.filter((r) => r.stage === x).length])) as Record<Stage, number>;
  const shown = rows.filter((x) => !stage || x.stage === stage);
  const groups = (Object.keys(CAPABILITY_GROUPS) as CapabilityGroup[]).map((g) => ({ g, items: shown.filter((x) => x.cap.group === g) })).filter((x) => x.items.length);
  const next = (x: (typeof rows)[number]) => (x.stage === 'planned' ? r.nextBuild : x.stage === 'building' ? r.nextRelease : x.stage === 'released' ? r.nextOffer : x.stage === 'sold' ? r.nextCustomer : r.nextNone);
  const tick = (ok: boolean, label: React.ReactNode) => (
    <span className={cn('inline-flex items-center gap-1 text-xs', ok ? 'text-fg' : 'text-fg-3')}>{ok ? <Check className="size-3.5 text-success" /> : <Minus className="size-3.5" />}{label}</span>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented value={scope} onChange={(v) => { setScope(v as 'business' | 'core'); setStage(''); }} options={[{ value: 'business', label: r.business }, { value: 'core', label: r.core }]} ariaLabel={r.scope} />
        <p className="flex-1 text-xs text-fg-2">{r.honest}</p>
      </div>
      {/* the pipeline: one step per gate; a click filters the board */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label={r.pipeline}>
        {STAGES.map((x, i) => (
          <li key={x}>
            <button type="button" onClick={() => setStage(stage === x ? '' : x)} aria-pressed={stage === x}
              className={cn('flex h-full w-full flex-col items-start gap-0.5 rounded-lg border bg-surface p-3 text-start hover:border-accent', stage === x ? 'border-accent ring-2 ring-accent/20' : 'border-line')}>
              <span className="text-2xs text-fg-2">{fmt.num(i + 1)} · {(r.stages as Record<string, string>)[x]}</span>
              <span className="num text-2xl font-semibold">{fmt.num(counts[x])}</span>
              <span className="text-2xs text-fg-2">{(r.stageHelp as Record<string, string>)[x]}</span>
            </button>
          </li>
        ))}
      </ol>
      {groups.map(({ g, items }) => (
        <Panel key={g} title={loc(CAPABILITY_GROUPS[g], lang)} flush>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2">
                <tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{r.module}</th><th>{r.step}</th><th>{r.built}</th><th>{r.released}</th><th>{r.onSale}</th><th>{r.inUse}</th><th>{r.next}</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((x) => (
                  <tr key={x.key} className="align-top [&>td]:px-3 [&>td]:py-2">
                    <td className="min-w-[200px]">
                      <button type="button" className="text-start font-medium hover:underline" onClick={() => navigate('/catalogue', { tab: 'map' })}>{loc(x.cap.name, lang)}</button>
                      <div className="text-2xs text-fg-2" dir="ltr">{x.running ?? x.key}</div>
                    </td>
                    <td className="whitespace-nowrap text-xs">{ROADMAP[x.key] ? <Badge variant="outline"><span dir="ltr">{ROADMAP[x.key]}</span></Badge> : <span className="text-fg-2">{x.cap.type === 'core-service' ? r.phase3to5 : r.later}</span>}</td>
                    <td><div className="flex flex-col gap-1"><Badge tone={DEV_TONE[x.cap.status]}>{(t.productMap.dev as Record<string, string>)[x.cap.status]}</Badge>{tick(Boolean(x.running), r.codeRuns)}</div></td>
                    <td>{x.mod ? <Badge tone={x.released ? 'success' : 'neutral'}>{(t.status as Record<string, string>)[x.mod.availability] ?? x.mod.availability}</Badge> : <span className="text-xs text-fg-2">{r.notInCatalogue}</span>}</td>
                    <td>{x.offers.length ? tick(true, fill(r.offersN, { n: fmt.num(x.offers.length) })) : tick(false, r.noOffer)}</td>
                    <td>
                      {x.a.enabled + x.a.readOnly + x.a.blocked === 0 ? tick(false, r.nobody) : (
                        <div className="flex flex-col gap-0.5 text-xs">
                          {x.a.enabled > 0 && tick(true, fill(r.enabledN, { n: fmt.num(x.a.enabled) }))}
                          {x.a.readOnly > 0 && <span className="text-warning">{fill(r.readOnlyN, { n: fmt.num(x.a.readOnly) })}</span>}
                          {x.a.blocked > 0 && <span className="text-danger">{fill(r.blockedN, { n: fmt.num(x.a.blocked) })}</span>}
                        </div>
                      )}
                    </td>
                    <td className="max-w-[260px] text-xs text-fg-2">{next(x)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
      {scope === 'business' && <p className="rounded-md border border-line bg-surface-2 p-3 text-xs text-fg-2">{r.tender}</p>}
    </div>
  );
}

