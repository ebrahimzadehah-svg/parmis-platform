/* Basic portfolios (ADR-043): a group of projects, operational units, legal entities and other portfolios, of any kind
   (projects, energy, factories, investments…). Totals count each member once, even through nested portfolios; members
   the person may not see are only counted, never shown; adding a member needs seeing it. Advanced portfolio management
   (prioritization, scenarios, capacity, benefits) is the separate module `portfolio`. */
import { useState } from 'react';
import { Briefcase, Building, FolderKanban, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Code, EmptyState, KpiTile, Panel } from '@pax/ui';
import { PORTFOLIO_TYPE_KEYS } from '@pax/shared';
import { api } from '@/lib/api';
import { portfolioTypeName, unitIcon, unitTypeName, usePortfolios, useUnits, type Portfolio } from '@/lib/context';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useProjects } from '@/lib/project';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { LegalEntity } from '@/lib/types';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, StatusBadge, usePeople } from '../common';

type Kind = 'legal-entity' | 'operational-unit' | 'project' | 'portfolio';
interface Member { kind: Kind; id: string; code: string | null; name: string | null; type?: string; status?: string; lifecycleStage?: string; startDate?: string | null; endDate?: string | null }
interface Detail extends Omit<Portfolio, 'members'> {
  members: Member[]; hiddenMembers: number; canManage: boolean;
  totals: { projects: number; units: number; legalEntities: number; hidden: number; byUnitType: Record<string, number>; byProjectStatus: Record<string, number> };
}

function useEntities() {
  const { can } = useReady();
  return useResource((signal) => (can('company-core.legal-entity.view') ? api<{ items: LegalEntity[] }>('GET', '/company-core/legal-entities', { signal }) : Promise.resolve({ items: [] as LegalEntity[] })), [], ['structure']);
}

export function PortfoliosPage() {
  const { t, lang, fmt } = useT();
  const r = usePortfolios();
  const people = usePeople();
  const [creating, setCreating] = useState(false);
  const p = t.pf;
  return (
    <Shell crumbs={[{ label: p.title }]}>
      <PageHeader title={p.title} sub={p.sub}>
        {r.data?.canCreate && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" />{p.newPortfolio}</Button>}
      </PageHeader>
      <Loaded r={r}>{(d) => d.items.length === 0 ? (
        <Panel><div className="flex flex-col items-start gap-2 py-4"><p className="text-sm font-medium">{p.emptyTitle}</p><p className="max-w-xl text-sm text-fg-2">{p.empty}</p>
          {d.canCreate && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" />{p.newPortfolio}</Button>}</div></Panel>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {d.items.map((x) => (
            <button key={x.id} type="button" onClick={() => navigate(`/portfolios/${x.id}`)} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4 text-start hover:border-accent">
              <span className="flex items-center gap-2"><Briefcase className="size-4 text-accent-text" /><Code className="text-xs">{x.code}</Code>{x.status !== 'active' && <StatusBadge status={x.status} />}</span>
              <span className="text-base font-semibold">{x.name}</span>
              <span className="text-xs text-fg-2">{portfolioTypeName(x.type, lang)}{fmt.sep}{fill(p.membersN, { n: fmt.num(x.members) })}{x.managerUserId ? `${fmt.sep}${people(x.managerUserId) ?? ''}` : ''}</span>
            </button>
          ))}
        </div>
      )}</Loaded>
      {creating && <PortfolioDialog onClose={() => setCreating(false)} />}
    </Shell>
  );
}

function PortfolioDialog({ existing, onClose }: { existing?: Detail; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const entities = useEntities();
  const people = useResource((signal) => api<{ items: { userId: string; displayName: string | null }[] }>('GET', '/company-core/people', { signal }), [], ['members']);
  const [f, setF] = useState({ code: existing?.code ?? '', name: existing?.name ?? '', type: existing?.type ?? 'project', legalEntityId: existing?.legalEntityId ?? '', managerUserId: existing?.managerUserId ?? '', description: existing?.description ?? '', status: existing?.status ?? 'active' });
  const p = t.pf;
  return (
    <FormDialog open onOpenChange={(x) => { if (!x) onClose(); }} title={existing ? existing.name : p.newPortfolio} submitLabel={existing ? t.common.save : t.common.create} canSubmit={Boolean(f.name.trim() && (existing || f.code))}
      onSubmit={async () => {
        const body = { name: f.name.trim(), type: f.type, legalEntityId: f.legalEntityId || null, managerUserId: f.managerUserId || null, description: f.description.trim() || null };
        if (existing) await api('PUT', `/company-core/portfolios/${existing.id}`, { body: { ...body, status: f.status, expectedVersion: existing.version } });
        else { const r = await api<{ id: string }>('POST', '/company-core/portfolios', { body: { ...body, code: f.code } }); navigate(`/portfolios/${r.id}`); }
        invalidate('portfolios'); toast(t.common.saved);
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!existing && <TextField label={t.common.code} value={f.code} onChange={(v) => setF({ ...f, code: v.replace(/[^A-Za-z0-9._\-/]/g, '').slice(0, 40) })} required dir="ltr" autoFocus />}
        <TextField label={t.common.name} value={f.name} onChange={(v) => setF({ ...f, name: v })} required maxLength={200} />
        <SelectField label={p.type} value={f.type} onChange={(v) => setF({ ...f, type: v })} options={PORTFOLIO_TYPE_KEYS.map((k) => ({ value: k, label: portfolioTypeName(k, lang) }))} />
        <SelectField label={p.owner} value={f.legalEntityId} onChange={(v) => setF({ ...f, legalEntityId: v })} options={[{ value: '', label: p.wholeCompany }, ...(entities.data?.items ?? []).map((e) => ({ value: e.id, label: e.name }))]} />
        <SelectField label={p.manager} value={f.managerUserId} onChange={(v) => setF({ ...f, managerUserId: v })} options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((x) => ({ value: x.userId, label: x.displayName ?? x.userId.slice(0, 8) }))]} />
        {existing && <SelectField label={p.status} value={f.status} onChange={(v) => setF({ ...f, status: v })} options={(['active', 'archived'] as const).map((s) => ({ value: s, label: (t.status as Record<string, string>)[s] ?? s }))} />}
      </div>
      <TextField label={p.description} value={f.description} onChange={(v) => setF({ ...f, description: v })} optional maxLength={2000} />
    </FormDialog>
  );
}

export function PortfolioPage({ id }: { id: string }) {
  const { t, lang, fmt } = useT();
  const toast = useToast();
  const people = usePeople();
  const r = useResource((signal) => api<Detail>('GET', `/company-core/portfolios/${id}`, { signal }), [id], ['portfolios']);
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const p = t.pf;
  const remove = async (m: Member) => {
    try { await api('POST', `/company-core/portfolios/${id}/members`, { body: { add: [], remove: [{ kind: m.kind, id: m.id }] } }); invalidate('portfolios'); toast(t.common.saved); }
    catch { toast(t.errors.generic, 'danger'); }
  };
  return (
    <Shell crumbs={[{ label: p.title, path: '/portfolios' }, { label: r.data?.name ?? '…' }]}>
      <Loaded r={r}>{(d) => {
        const groups: [Kind, string, typeof Briefcase][] = [['project', p.kinds.project, FolderKanban], ['operational-unit', p.kinds['operational-unit'], Building], ['legal-entity', p.kinds['legal-entity'], Building], ['portfolio', p.kinds.portfolio, Briefcase]];
        return (
          <>
            <PageHeader title={d.name} sub={<span className="inline-flex flex-wrap items-center gap-2"><Code className="text-xs">{d.code}</Code>{portfolioTypeName(d.type, lang)}{d.managerUserId && <span>· {p.manager}: {people(d.managerUserId) ?? '…'}</span>}<StatusBadge status={d.status} /></span>}>
              {d.canManage && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" />{t.common.edit}</Button>}
              {d.canManage && <Button variant="primary" onClick={() => setAdding(true)}><Plus className="size-4" />{p.addMembers}</Button>}
            </PageHeader>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <KpiTile label={p.kinds.project} value={fmt.num(d.totals.projects)} sub={Object.entries(d.totals.byProjectStatus).map(([s, n]) => `${(t.status as Record<string, string>)[s] ?? s} ${fmt.num(n)}`).join(fmt.sep) || undefined} />
                <KpiTile label={p.kinds['operational-unit']} value={fmt.num(d.totals.units)} sub={Object.entries(d.totals.byUnitType).map(([k, n]) => `${unitTypeName(k, lang)} ${fmt.num(n)}`).join(fmt.sep) || undefined} />
                <KpiTile label={p.kinds['legal-entity']} value={fmt.num(d.totals.legalEntities)} />
                <KpiTile label={p.hidden} value={fmt.num(d.totals.hidden)} sub={d.totals.hidden ? p.hiddenHint : undefined} />
              </div>
              {d.description && <Panel><p className="whitespace-pre-wrap text-sm">{d.description}</p></Panel>}
              <p className="text-xs text-fg-2">{p.countRule}</p>
              {groups.map(([kind, label, Icon]) => {
                const list = d.members.filter((m) => m.kind === kind);
                if (!list.length) return null;
                return (
                  <Panel key={kind} title={label} icon={<Icon className="size-4" />} flush>
                    <ul className="divide-y divide-line">{list.map((m) => {
                      const href = m.kind === 'project' ? `#/p/${m.id}` : m.kind === 'operational-unit' ? `#/u/${m.id}` : m.kind === 'portfolio' ? `#/portfolios/${m.id}` : undefined;
                      const UI = m.kind === 'operational-unit' && m.type ? unitIcon(m.type) : Icon;
                      return (
                        <li key={`${m.kind}:${m.id}`} className="group flex items-center gap-3 px-4 py-2 text-sm">
                          <UI className="size-4 text-fg-2" />{m.code && <Code className="text-xs">{m.code}</Code>}
                          {href ? <a href={href} className="flex-1 truncate hover:underline">{m.name}</a> : <span className="flex-1 truncate">{m.name}</span>}
                          {m.kind === 'operational-unit' && m.type && <span className="text-2xs text-fg-2">{unitTypeName(m.type, lang)}</span>}
                          {m.kind === 'project' && <span className="num text-2xs text-fg-2">{fmt.date(m.startDate ?? null)} → {fmt.date(m.endDate ?? null)}</span>}
                          {m.status && <StatusBadge status={m.status} />}
                          {d.canManage && <Button size="icon-xs" variant="ghost" aria-label={p.remove} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => void remove(m)}><Trash2 className="size-3.5" /></Button>}
                        </li>
                      );
                    })}</ul>
                  </Panel>
                );
              })}
              {d.members.length === 0 && <Panel><p className="text-sm text-fg-2">{d.hiddenMembers ? fill(p.onlyHidden, { n: fmt.num(d.hiddenMembers) }) : p.noMembers}</p></Panel>}
              {d.hiddenMembers > 0 && d.members.length > 0 && <p className="text-xs text-fg-3">{fill(p.hiddenN, { n: fmt.num(d.hiddenMembers) })}</p>}
            </div>
            {edit && <PortfolioDialog existing={d} onClose={() => setEdit(false)} />}
            {adding && <AddMembers portfolio={d} onClose={() => setAdding(false)} />}
          </>
        );
      }}</Loaded>
    </Shell>
  );
}

function AddMembers({ portfolio, onClose }: { portfolio: Detail; onClose: () => void }) {
  const { t, lang } = useT();
  const toast = useToast();
  const projects = useProjects();
  const units = useUnits();
  const portfolios = usePortfolios();
  const entities = useEntities();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Set<string>>(new Set());
  const p = t.pf;
  const has = new Set(portfolio.members.map((m) => `${m.kind}:${m.id}`));
  const options: { key: string; kind: Kind; id: string; label: string; group: string }[] = [
    ...(projects.data?.items ?? []).map((x) => ({ key: `project:${x.id}`, kind: 'project' as const, id: x.id, label: `${x.code} · ${x.name}`, group: p.kinds.project })),
    ...(units.data?.items ?? []).map((x) => ({ key: `operational-unit:${x.id}`, kind: 'operational-unit' as const, id: x.id, label: `${x.code} · ${x.name} (${unitTypeName(x.type, lang)})`, group: p.kinds['operational-unit'] })),
    ...(entities.data?.items ?? []).map((x) => ({ key: `legal-entity:${x.id}`, kind: 'legal-entity' as const, id: x.id, label: x.name, group: p.kinds['legal-entity'] })),
    ...(portfolios.data?.items ?? []).filter((x) => x.id !== portfolio.id).map((x) => ({ key: `portfolio:${x.id}`, kind: 'portfolio' as const, id: x.id, label: `${x.code} · ${x.name}`, group: p.kinds.portfolio })),
  ].filter((o) => !has.has(o.key));
  const ql = q.trim().toLowerCase();
  const shown = options.filter((o) => !ql || o.label.toLowerCase().includes(ql));
  return (
    <FormDialog open onOpenChange={(x) => { if (!x) onClose(); }} wide title={p.addMembers} description={p.addHint} submitLabel={fill(p.addN, { n: String(pick.size) })} canSubmit={pick.size > 0}
      onSubmit={async () => {
        await api('POST', `/company-core/portfolios/${portfolio.id}/members`, { body: { add: options.filter((o) => pick.has(o.key)).map((o) => ({ kind: o.kind, id: o.id })), remove: [] } });
        invalidate('portfolios'); toast(t.common.saved);
      }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={p.search} className="h-9 rounded-lg border border-line-input bg-surface px-2 text-sm" autoFocus />
      <div className="max-h-[46vh] overflow-y-auto rounded-md border border-line">
        {shown.length === 0 ? <EmptyState title={t.shell.noResults} /> : shown.map((o, i) => (
          <div key={o.key}>
            {(i === 0 || shown[i - 1]!.group !== o.group) && <div className="bg-surface-2 px-3 py-1 text-2xs font-medium text-fg-2">{o.group}</div>}
            <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm hover:bg-surface-2/60">
              <input type="checkbox" checked={pick.has(o.key)} onChange={(e) => { const s = new Set(pick); if (e.target.checked) s.add(o.key); else s.delete(o.key); setPick(s); }} />{o.label}
            </label>
          </div>
        ))}
      </div>
      {pick.size > 0 && <Badge variant="outline">{fill(p.selectedN, { n: String(pick.size) })}</Badge>}
    </FormDialog>
  );
}
