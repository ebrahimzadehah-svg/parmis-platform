/* Industry solutions (ADR-043): concept previews for the owner. For each industry: the typical operational structure,
   the suite of modules (with how far each is built), the dashboard KPIs with formula, unit, standard and owning
   module, and the cross-module flows. Nothing here is operational; customers never see this page. */
import { useState } from 'react';
import { ArrowLeft, Lightbulb } from 'lucide-react';
import { Badge, Button, Panel, cn, type Tone } from '@pax/ui';
import { CAPABILITIES, FLOWS, INDUSTRIES, OPERATIONAL_UNIT_TYPES, type DevStatus, type Industry } from '@pax/shared';
import { useT } from '@/lib/i18n';
import { Shell } from '@/shell';
import { PageHeader } from './common';

const loc = (x: Partial<Record<'en' | 'fr' | 'fa', string>> | undefined, lang: string) => (x ? (x as Record<string, string>)[lang] ?? x.en ?? '' : '');
const DEV_TONE: Record<DevStatus, Tone> = { planned: 'neutral', foundation: 'neutral', 'in-development': 'info', 'functional-preview': 'accent', 'architecture-defined': 'neutral', 'professional-validation': 'warning', 'specialist-validation': 'warning', 'release-candidate': 'success', commercial: 'success', retired: 'neutral' };

export function IndustriesPage() {
  const { t, lang } = useT();
  const [open, setOpen] = useState<string | null>(null);
  const ind = INDUSTRIES.find((i) => i.key === open);
  return (
    <Shell crumbs={[{ label: t.industries.title }]}>
      <PageHeader title={t.industries.title} sub={t.industries.sub} />
      <div className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"><Lightbulb className="mt-0.5 size-4 shrink-0" />{t.industries.preview}</div>
      {ind ? <Detail i={ind} onBack={() => setOpen(null)} /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {INDUSTRIES.map((i) => {
            const mods = CAPABILITIES.find((c) => c.id === i.suite)?.includes ?? [];
            const built = mods.filter((m) => { const s = CAPABILITIES.find((c) => c.id === m)?.status; return s && s !== 'planned' && s !== 'foundation'; }).length;
            return (
              <button key={i.key} type="button" onClick={() => setOpen(i.key)} className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 text-start hover:border-accent">
                <span className="text-base font-semibold">{loc(i.name, lang)}</span>
                <span className="text-xs text-fg-2">{loc(i.summary, lang)}</span>
                <span className="mt-auto flex flex-wrap gap-1.5 pt-1 text-2xs">
                  <Badge variant="outline">{t.industries.kpisN.replace('{n}', String(i.kpis.length))}</Badge>
                  <Badge variant="outline">{t.industries.modulesN.replace('{n}', String(mods.length)).replace('{b}', String(built))}</Badge>
                  <Badge variant="outline">{t.industries.scenarios}: {i.scenarios.join(' ')}</Badge>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

function Detail({ i, onBack }: { i: Industry; onBack: () => void }) {
  const { t, lang } = useT();
  const cap = (id: string) => CAPABILITIES.find((c) => c.id === id);
  const suite = cap(i.suite);
  const typeName = (k: string) => loc((OPERATIONAL_UNIT_TYPES as Record<string, { en: string; fr: string; fa: string }>)[k], lang) || (t.industries.kinds as Record<string, string>)[k] || k;
  const dev = (id: string) => { const c = cap(id); return c ? <Badge tone={DEV_TONE[c.status]}>{(t.productMap.dev as Record<string, string>)[c.status]}</Badge> : null; };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={onBack}><ArrowLeft className="size-4 flip-rtl" />{t.industries.all}</Button><h2 className="text-lg font-semibold">{loc(i.name, lang)}</h2></div>
      <p className="text-sm text-fg-2">{loc(i.summary, lang)}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t.industries.structure}>
          <ul className="flex flex-col gap-1 text-sm">
            {i.structure.map(([depth, kind, label], k) => (
              <li key={k} className="flex items-center gap-2" style={{ paddingInlineStart: `${depth * 20}px` }}>
                <span className={cn('size-1.5 rounded-full', depth === 0 ? 'bg-accent' : 'bg-fg-3')} /><span className="text-2xs text-fg-2">{typeName(kind)}</span><span dir="auto">{label}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={`${t.industries.suite}: ${loc(suite?.name, lang)}`}>
          <ul className="flex flex-col gap-1.5 text-sm">
            {(suite?.includes ?? []).map((m) => <li key={m} className="flex items-center gap-2"><span className="flex-1">{loc(cap(m)?.name, lang)}</span>{dev(m)}</li>)}
          </ul>
        </Panel>
      </div>
      <Panel title={t.industries.kpis} flush>
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{t.industries.kpi}</th><th>{t.industries.formula}</th><th>{t.industries.unit}</th><th>{t.industries.source}</th><th>{t.industries.standard}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {i.kpis.map((k) => (
                <tr key={k.key} className="[&>td]:px-3 [&>td]:py-1.5">
                  <td className="font-medium">{loc(k.name, lang)}</td><td className="text-xs" dir="ltr">{k.formula}</td><td className="text-xs" dir="ltr">{k.unit}</td>
                  <td className="text-xs"><span className="inline-flex items-center gap-1.5">{loc(cap(k.source)?.name, lang)}{dev(k.source)}</span></td><td className="whitespace-nowrap text-xs" dir="ltr">{k.standard ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title={t.industries.flows}>
        <ul className="flex flex-col gap-2 text-sm">
          {i.flows.map((f) => (
            <li key={f}><span className="font-medium">{loc(FLOWS[f]?.name, lang)}</span>
              <span className="ms-2 text-xs text-fg-2">{(FLOWS[f]?.steps ?? []).map((s) => loc(cap(s)?.name, lang)).join(lang === 'fa' ? ' ← ' : ' → ')}</span></li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
