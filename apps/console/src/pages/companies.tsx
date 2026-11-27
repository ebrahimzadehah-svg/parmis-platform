/* Companies: list with search and status, and the setup wizard (PHASE4_PLAN 4.2): company, region, subscription,
   administrator, review. The server runs the setup as a saga; a failed step can be retried from the company page. */
import { useMemo, useState } from 'react';
import { Check, Plus, Search } from 'lucide-react';
import { Badge, Button, Checkbox, Input, Panel, Segmented, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useStaff } from '@/lib/session';
import type { Item, ProvisioningRun, TenantKind, TenantRow } from '@/lib/types';
import { Alert, SelectField, TextField, errorText, nameIn } from '@/lib/ui';
import { Shell } from '@/shell';
import { EmptyRow, Loaded, PageHeader, StatusBadge, Table, useCatalogue } from './common';

const STATUSES = ['all', 'active', 'provisioning', 'locked'] as const;

export function CompaniesPage() {
  const { t, fmt } = useT();
  const { can } = useStaff();
  const route = useRoute();
  const [q, setQ] = useState('');
  const status = (route.query.get('status') ?? 'all') as (typeof STATUSES)[number];
  const r = useResource((signal) => api<{ items: TenantRow[] }>('GET', `/console/tenants${status !== 'all' ? `?status=${status}` : ''}`, { signal }), [status], ['tenants']);
  const rows = (r.data?.items ?? []).filter((x) => !q.trim() || `${x.name} ${x.slug}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Shell crumbs={[{ label: t.nav.companies }]} actions={can('operator') ? <Button variant="primary" size="sm" onClick={() => navigate('/companies/new')}><Plus className="size-4" />{t.companies.new}</Button> : undefined}>
      <PageHeader title={t.nav.companies} sub={t.companies.sub} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input icon={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.companies.search} className="w-64" />
        <Segmented ariaLabel={t.companies.status} value={status} onChange={(v) => navigate('/companies', v === 'all' ? undefined : { status: v }, { replace: true })}
          options={STATUSES.map((s) => ({ value: s, label: s === 'all' ? t.common.all : (t.status as Record<string, string>)[s] ?? s }))} />
      </div>
      <Loaded r={r}>{() => rows.length === 0 ? <Panel><EmptyRow>{t.companies.empty}</EmptyRow></Panel> : (
        <Table head={[t.companies.name, t.companies.kind, t.companies.status, t.companies.subscription, t.companies.country, t.companies.created]}>
          {rows.map((c) => (
            <tr key={c.id} className="cursor-pointer hover:bg-surface-2" onClick={() => navigate(`/companies/${c.id}`)}>
              <td className="px-3 py-2.5"><span className="font-medium text-fg">{c.name}</span><span className="block text-xs text-fg-2" dir="ltr">{c.slug}</span></td>
              <td className="px-3 py-2.5">{t.kinds[c.kind]}</td>
              <td className="px-3 py-2.5"><StatusBadge status={c.status} /></td>
              <td className="px-3 py-2.5">{c.subscriptionStatus ? <StatusBadge status={c.subscriptionStatus} /> : '—'}</td>
              <td className="px-3 py-2.5" dir="ltr">{c.country}</td>
              <td className="px-3 py-2.5 text-fg-2">{fmt.date(c.createdAt)}</td>
            </tr>
          ))}
        </Table>
      )}</Loaded>
    </Shell>
  );
}

/* ---------------------------------------------------------------- wizard */

const COUNTRIES: [string, string, string][] = [['IR', 'Asia/Tehran', 'IRR'], ['FR', 'Europe/Paris', 'EUR'], ['DE', 'Europe/Berlin', 'EUR'], ['GB', 'Europe/London', 'GBP'], ['AE', 'Asia/Dubai', 'AED'], ['TR', 'Europe/Istanbul', 'TRY'], ['US', 'America/New_York', 'USD']];
const TIMEZONES = ['Asia/Tehran', 'Europe/Paris', 'Europe/Berlin', 'Europe/London', 'Europe/Istanbul', 'Asia/Dubai', 'America/New_York', 'UTC'];
const CURRENCIES = ['IRR', 'EUR', 'USD', 'GBP', 'AED', 'TRY'];
const STEPS = ['company', 'region', 'items', 'admin', 'review'] as const;

interface Draft { name: string; legalName: string; slug: string; kind: TenantKind; country: string; locale: 'fa' | 'en' | 'fr'; timezone: string; currency: string; items: string[]; adminName: string; adminEmail: string }

export function NewCompanyPage() {
  const { t, lang } = useT();
  const cat = useCatalogue();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>({ name: '', legalName: '', slug: '', kind: 'customer', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', items: [], adminName: '', adminEmail: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<ProvisioningRun | null>(null);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const choosable = useMemo(() => (cat.data?.items ?? []).filter((i) => i.status === 'active' && (i.audience === 'public' || d.kind !== 'customer')), [cat.data, d.kind]);
  const slugOk = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(d.slug);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.adminEmail.trim());
  const valid = [d.name.trim().length >= 2 && slugOk, true, d.items.length > 0, emailOk && d.adminName.trim().length > 0, true];

  const create = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api<ProvisioningRun>('POST', '/console/tenants', { body: {
        name: d.name.trim(), legalName: d.legalName.trim() || undefined, slug: d.slug, kind: d.kind, country: d.country, locale: d.locale, timezone: d.timezone, currency: d.currency,
        items: d.items.map((code) => ({ code })), admin: { email: d.adminEmail.trim(), name: d.adminName.trim() },
      } });
      invalidate('tenants');
      if (r.status === 'done' && r.tenantId) navigate(`/companies/${r.tenantId}`, { created: '1' });
      else setRun(r);
    } catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
  };

  const itemLine = (i: Item) => (
    <label key={i.code} className={cn('flex cursor-pointer items-start gap-3 rounded-md border p-3', d.items.includes(i.code) ? 'border-accent bg-accent-soft' : 'border-line')}>
      <Checkbox checked={d.items.includes(i.code)} onCheckedChange={(c) => set({ items: c ? [...d.items, i.code] : d.items.filter((x) => x !== i.code) })} />
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{nameIn(i.name, lang, i.code)}</span><span className="text-xs text-fg-2">{t.itemKinds[i.kind]}{i.bundleType ? ` · ${t.bundleTypes[i.bundleType]}` : ''}{i.audience === 'internal' ? ` · ${t.catalogue.internal}` : ''}</span></span>
    </label>
  );

  return (
    <Shell crumbs={[{ label: t.nav.companies, path: '/companies' }, { label: t.companies.new }]}>
      <PageHeader title={t.companies.new} sub={t.wizard.sub} />
      <ol className="mb-5 flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className={cn('flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs', i === step ? 'border-accent bg-accent-soft text-fg' : i < step ? 'border-line text-fg-2' : 'border-line text-fg-3')}>
            {i < step ? <Check className="size-3.5" /> : <span className="num">{i + 1}</span>}{t.wizard.steps[s]}
          </li>
        ))}
      </ol>
      {run ? (
        <Panel>
          <Alert>{t.wizard.failed} {run.lastError}</Alert>
          <div className="mt-3 flex gap-2">
            <Button variant="primary" disabled={busy} onClick={async () => {
              setBusy(true);
              try { const r = await api<ProvisioningRun>('POST', `/console/provisioning/${run.id}/retry`); setRun(r.status === 'done' ? null : r); if (r.status === 'done' && r.tenantId) navigate(`/companies/${r.tenantId}`, { created: '1' }); }
              catch (e) { setError(errorText(t, e)); } finally { setBusy(false); }
            }}>{t.wizard.retry}</Button>
            {run.tenantId && <Button variant="secondary" onClick={() => navigate(`/companies/${run.tenantId}`)}>{t.wizard.openCompany}</Button>}
          </div>
        </Panel>
      ) : (
        <Panel>
          <div className="flex max-w-xl flex-col gap-4">
            {STEPS[step] === 'company' && <>
              <TextField label={t.wizard.name} value={d.name} onChange={(v) => set({ name: v })} required autoFocus />
              <TextField label={t.wizard.legalName} value={d.legalName} onChange={(v) => set({ legalName: v })} optional />
              <TextField label={t.wizard.slug} value={d.slug} onChange={(v) => set({ slug: v.toLowerCase().replace(/[^a-z0-9-]/g, '') })} dir="ltr" hint={t.wizard.slugHint} error={d.slug && !slugOk ? t.wizard.slugBad : undefined} required />
              <SelectField label={t.wizard.kind} value={d.kind} onChange={(v) => set({ kind: v as TenantKind, items: [] })} options={(['customer', 'internal', 'demo', 'sandbox'] as const).map((k) => ({ value: k, label: t.kinds[k] }))} />
            </>}
            {STEPS[step] === 'region' && <>
              <SelectField label={t.wizard.country} value={d.country} onChange={(v) => { const c = COUNTRIES.find((x) => x[0] === v)!; set({ country: v, timezone: c[1], currency: c[2] }); }} options={COUNTRIES.map(([c]) => ({ value: c, label: (t.countries as Record<string, string>)[c] ?? c }))} />
              <SelectField label={t.wizard.language} value={d.locale} onChange={(v) => set({ locale: v as Draft['locale'] })} options={[{ value: 'fa', label: 'فارسی' }, { value: 'en', label: 'English' }, { value: 'fr', label: 'Français' }]} />
              <SelectField label={t.wizard.timezone} value={d.timezone} onChange={(v) => set({ timezone: v })} options={TIMEZONES.map((z) => ({ value: z, label: z }))} />
              <SelectField label={t.wizard.currency} value={d.currency} onChange={(v) => set({ currency: v })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
            </>}
            {STEPS[step] === 'items' && <Loaded r={cat}>{() => <>
              <p className="text-sm text-fg-2">{t.wizard.itemsSub}</p>
              {choosable.length === 0 ? <Alert tone="info">{t.wizard.noItems}</Alert> : <div className="flex flex-col gap-2">{choosable.map(itemLine)}</div>}
            </>}</Loaded>}
            {STEPS[step] === 'admin' && <>
              <p className="text-sm text-fg-2">{t.wizard.adminSub}</p>
              <TextField label={t.wizard.adminName} value={d.adminName} onChange={(v) => set({ adminName: v })} required autoFocus />
              <TextField label={t.wizard.adminEmail} type="email" value={d.adminEmail} onChange={(v) => set({ adminEmail: v })} dir="ltr" required />
            </>}
            {STEPS[step] === 'review' && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                <dt className="text-fg-2">{t.wizard.name}</dt><dd>{d.name}{d.legalName && <span className="text-fg-2"> ({d.legalName})</span>}</dd>
                <dt className="text-fg-2">{t.wizard.slug}</dt><dd dir="ltr" className="text-start">{d.slug}</dd>
                <dt className="text-fg-2">{t.wizard.kind}</dt><dd>{t.kinds[d.kind]}</dd>
                <dt className="text-fg-2">{t.wizard.steps.region}</dt><dd>{(t.countries as Record<string, string>)[d.country] ?? d.country} · {d.locale} · {d.timezone} · {d.currency}</dd>
                <dt className="text-fg-2">{t.wizard.steps.items}</dt><dd>{d.items.map((c) => <Badge key={c} className="me-1">{nameIn(cat.data?.items.find((i) => i.code === c)?.name, lang, c)}</Badge>)}</dd>
                <dt className="text-fg-2">{t.wizard.steps.admin}</dt><dd>{d.adminName} · <span dir="ltr">{d.adminEmail}</span></dd>
              </dl>
            )}
            {STEPS[step] === 'review' && <Alert tone="info">{t.wizard.reviewNote}</Alert>}
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-between gap-2 pt-2">
              <Button variant="secondary" onClick={() => (step === 0 ? navigate('/companies') : setStep(step - 1))}>{step === 0 ? t.common.cancel : t.common.back}</Button>
              {step < STEPS.length - 1
                ? <Button variant="primary" disabled={!valid[step]} onClick={() => setStep(step + 1)}>{t.common.next}</Button>
                : <Button variant="primary" disabled={busy || !valid.every(Boolean)} onClick={() => void create()}>{busy ? t.wizard.creating : t.wizard.create}</Button>}
            </div>
          </div>
        </Panel>
      )}
    </Shell>
  );
}
