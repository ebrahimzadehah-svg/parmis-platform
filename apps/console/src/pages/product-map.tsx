/* Product map (ADR-043; amendment 24-26): every capability PAX has or will have — core services, modules and their
   submodules, add-ons, industry extensions, suites, templates and country packs — with three statuses kept apart:
   development (from the code), release (what customers may see, set here in the console) and commercial (whether an
   active offer sells it). Visible to staff only: a customer workspace never shows a planned capability. */
import { useMemo, useState } from 'react';
import { Badge, Panel, cn, type Tone } from '@pax/ui';
import { CAPABILITIES, CAPABILITY_GROUPS, CAPABILITY_TYPES, DEV_STATUSES, type Capability, type CapabilityGroup, type DevStatus } from '@pax/shared';
import { useT } from '@/lib/i18n';
import type { Catalogue } from '@/lib/types';
import { StatusBadge } from './common';

const DEV_TONE: Record<DevStatus, Tone> = {
  planned: 'neutral', foundation: 'neutral', 'in-development': 'info', 'functional-preview': 'accent', 'architecture-defined': 'neutral', 'professional-validation': 'warning', 'specialist-validation': 'warning', 'release-candidate': 'success', commercial: 'success', retired: 'neutral',
};
const loc = (x: Partial<Record<'en' | 'fr' | 'fa', string>> | undefined, lang: string) => (x ? (x as Record<string, string>)[lang] ?? x.en ?? '' : '');

export function ProductMap({ c }: { c: Catalogue }) {
  const { t, lang } = useT();
  const pm = t.productMap;
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  /* release status of a capability: its module's (or feature's) availability in the console */
  const release = (cap: Capability) => {
    const f = c.features.find((x) => x.key === cap.id);
    if (f) return f.availability;
    const m = cap.id === cap.module ? c.modules.find((x) => x.key === cap.module) : undefined;
    return m?.availability ?? null;
  };
  /* sold: an active public offer that gives it (by module, by feature, or every future module) */
  const soldIn = (cap: Capability) => c.items.filter((i) => i.status === 'active' && i.audience === 'public' && (
    i.content.includesFutureModules || (cap.module && cap.id === cap.module && i.content.modules?.includes(cap.module)) || i.content.features?.some((f) => f === cap.id || f === `${cap.module}:*`)));
  const ql = q.trim().toLowerCase();
  const shown = CAPABILITIES.filter((x) => (!type || x.type === type) && (!status || x.status === status) && (!ql || `${x.id} ${loc(x.name, lang)} ${x.name.en}`.toLowerCase().includes(ql)));
  const counts = useMemo(() => Object.fromEntries(DEV_STATUSES.map((s) => [s, CAPABILITIES.filter((x) => x.status === s).length])), []);
  const byId = new Map(CAPABILITIES.map((x) => [x.id, x]));
  const name = (id: string) => loc(byId.get(id)?.name, lang) || id;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-fg-2">{pm.help}</p>
      <div className="flex flex-wrap gap-2 text-xs">
        {DEV_STATUSES.filter((s) => counts[s]).map((s) => (
          <button key={s} type="button" onClick={() => setStatus(status === s ? '' : s)} className={cn('rounded-full border px-2.5 py-1', status === s ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2')}>
            {(pm.dev as Record<string, string>)[s]} · {counts[s]}
          </button>
        ))}
        <select value={type} onChange={(e) => setType(e.target.value)} className="h-7 rounded-md border border-line-input bg-surface px-2" aria-label={pm.type}>
          <option value="">{pm.allTypes}</option>{CAPABILITY_TYPES.map((x) => <option key={x} value={x}>{(pm.types as Record<string, string>)[x]}</option>)}
        </select>
        <input type="search" aria-label={pm.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={pm.search} className="ms-auto h-7 w-56 rounded-md border border-line-input bg-surface px-2" />
      </div>
      {(Object.keys(CAPABILITY_GROUPS) as CapabilityGroup[]).map((g) => {
        const list = shown.filter((x) => x.group === g);
        if (!list.length) return null;
        return (
          <Panel key={g} title={loc(CAPABILITY_GROUPS[g], lang)} flush>
            <ul className="divide-y divide-line">
              {list.map((x) => {
                const rel = release(x); const sold = soldIn(x);
                const child = !!x.parent;
                return (
                  <li key={x.id}>
                    <button type="button" onClick={() => setOpen(open === x.id ? null : x.id)} className={cn('flex w-full flex-wrap items-center gap-2 px-4 py-2 text-start text-sm hover:bg-surface-2/60', child && 'ps-9')}>
                      <span className={cn('min-w-0 flex-1', !child && 'font-medium')}>{loc(x.name, lang)}<span className="mx-2 text-2xs font-normal text-fg-3" dir="ltr">{x.id}</span></span>
                      <Badge variant="outline">{(pm.types as Record<string, string>)[x.type]}</Badge>
                      <Badge tone={DEV_TONE[x.status]}>{(pm.dev as Record<string, string>)[x.status]}</Badge>
                      {rel ? <StatusBadge status={rel} /> : <span className="text-2xs text-fg-3">{pm.noRelease}</span>}
                      {x.type === 'core-service' ? <Badge tone="info">{pm.included}</Badge> : <Badge tone={sold.length ? 'success' : 'neutral'}>{sold.length ? pm.sold : pm.notSold}</Badge>}
                    </button>
                    {open === x.id && (
                      <div className="grid gap-2 border-t border-line bg-surface-2/40 px-4 py-3 text-xs sm:grid-cols-2">
                        {x.summary && <p className="sm:col-span-2 text-sm">{loc(x.summary, lang)}</p>}
                        <Field label={pm.contexts} value={x.contexts === 'any' ? pm.anyContext : x.contexts.join(' · ')} />
                        {x.owns?.length ? <Field label={pm.owns} value={x.owns.join(' · ')} /> : null}
                        {x.requires?.length ? <Field label={pm.requires} value={x.requires.map(name).join(' · ')} /> : null}
                        {x.integrates?.length ? <Field label={pm.integrates} value={x.integrates.map(name).join(' · ')} /> : null}
                        {x.includes?.length ? <Field label={pm.includes} value={x.includes.map(name).join(' · ')} /> : null}
                        {x.industries?.length ? <Field label={pm.industries} value={x.industries.join(' · ')} /> : null}
                        {x.countries?.length ? <Field label={pm.countries} value={x.countries.join(' · ')} /> : null}
                        {sold.length > 0 && <Field label={pm.offers} value={sold.map((i) => loc(i.name, lang)).join(' · ')} />}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return <div><div className="text-2xs font-medium text-fg-2">{label}</div><div dir="auto">{value}</div></div>;
}
