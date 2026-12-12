/* Approval routes (F-2; the promise of WORKFLOW_ENGINE 2-1 and ADR-042): the company changes who approves each kind of
   request, form by form. A route is a list of stages; each stage is approved by people chosen by role (in the project
   or unit of the request), by name, or by a person field of the form, with an optional condition (amount above or below
   a limit, a field equal to a value), a deadline and "skip when the requester holds this role". Publishing makes a new
   version for the requests sent from then on: requests already on their way keep their route. Publishing asks for the
   password again (step-up) and is written to the audit trail. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GitBranch, History, Plus, RotateCcw, Route as RouteIcon, Search, Trash2, UsersRound } from 'lucide-react';
import { Badge, Button, Checkbox, Panel, cn } from '@pax/ui';
import type { Condition, DefinitionVersion, StageDef } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import type { Role } from '@/lib/types';
import { Alert, ConfirmDialog, errorText, useStepUp, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { usePeopleList } from '../forms/fields';
import { loc, useFormCatalogue } from '../forms/model';

interface RouteDoc {
  requestType: string; name: string; origin: 'shipped' | 'custom'; version: number; money: boolean;
  definition: DefinitionVersion; shipped: DefinitionVersion; history: { version: number; at: string | null; by: string | null; status: string }[];
}
interface TypeRow { requestType: string; name: string; origin: string; version: number }

const INPUT = 'h-8 w-full rounded-lg border border-line-input bg-surface px-2 text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-focus';

/* ---------------------------------------------------------------- page */

export function RoutesPage() {
  const { t, lang } = useT();
  const route = useRoute();
  const sel = route.query.get('type');
  const list = useResource((signal) => api<{ items: TypeRow[] }>('GET', '/workflow/definitions', { signal }), [], ['routes']);
  const cat = useFormCatalogue();
  const [q, setQ] = useState('');
  const nameOf = (rt: string, fallback: string) => {
    const key = rt.startsWith('forms.custom.') ? rt.slice('forms.custom.'.length) : rt.startsWith('forms.') ? rt.slice('forms.'.length) : null;
    const f = key ? cat.data?.find((c) => c.key === key) : undefined;
    return f ? loc(f.name, lang) : (t.routes.types as Record<string, string>)[rt] ?? fallback;
  };
  return (
    <Shell crumbs={[{ label: t.routes.title }]}>
      <PageHeader title={t.routes.title} sub={t.routes.sub} />
      <Loaded r={list}>{(d) => {
        /* company forms with an approval that still use the starting route are not stored yet: list them too */
        const rows: TypeRow[] = [...d.items];
        for (const c of cat.data ?? []) if (c.custom && c.approval && !rows.some((r) => r.requestType === `forms.custom.${c.key}`)) rows.push({ requestType: `forms.custom.${c.key}`, name: c.name.en, origin: 'shipped', version: 0 });
        const needle = q.trim().toLowerCase();
        const shown = rows.filter((r) => !needle || `${nameOf(r.requestType, r.name)} ${r.requestType}`.toLowerCase().includes(needle));
        const groups = [
          { key: 'forms', items: shown.filter((r) => r.requestType.startsWith('forms.') && !r.requestType.startsWith('forms.custom.')) },
          { key: 'custom', items: shown.filter((r) => r.requestType.startsWith('forms.custom.')) },
          { key: 'other', items: shown.filter((r) => !r.requestType.startsWith('forms.')) },
        ].filter((g) => g.items.length);
        return (
          <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
            <Panel flush>
              <div className="border-b border-line p-2">
                <label className="relative block">
                  <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.routes.search} className="h-8 w-full rounded-lg border border-line-input bg-surface ps-7 pe-2 text-sm" />
                </label>
              </div>
              <nav className="max-h-[70vh] overflow-y-auto scroll-thin p-1" aria-label={t.routes.title}>
                {groups.map((g) => (
                  <div key={g.key} className="pb-2">
                    <p className="px-2 pb-1 pt-2 text-2xs font-semibold text-fg-2">{(t.routes.groups as Record<string, string>)[g.key]}</p>
                    {g.items.sort((a, b) => nameOf(a.requestType, a.name).localeCompare(nameOf(b.requestType, b.name))).map((r) => (
                      <button key={r.requestType} type="button" onClick={() => navigate('/routes', { type: r.requestType }, { replace: true })}
                        className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-surface-2', sel === r.requestType && 'bg-accent-soft text-accent-text')}>
                        <span className="min-w-0 flex-1 truncate">{nameOf(r.requestType, r.name)}</span>
                        {r.origin === 'custom' && <Badge tone="accent">{t.routes.changed}</Badge>}
                      </button>
                    ))}
                  </div>
                ))}
              </nav>
            </Panel>
            {sel ? <RouteEditor key={sel} requestType={sel} title={nameOf(sel, rows.find((r) => r.requestType === sel)?.name ?? sel)} personFields={personFieldsOf(sel, cat.data ?? [], lang)} />
              : <Panel><div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-fg-2"><RouteIcon className="size-8 text-fg-3" />{t.routes.pick}</div></Panel>}
          </div>
        );
      }}</Loaded>
    </Shell>
  );
}

/* the person fields of a form: someone a form names can be its approver (the replacement in a shift swap) */
function personFieldsOf(rt: string, cat: { key: string; definition: { fields: { key: string; type: string; label: Record<string, string> }[] } }[], lang: string) {
  const key = rt.startsWith('forms.custom.') ? rt.slice('forms.custom.'.length) : rt.startsWith('forms.') ? rt.slice('forms.'.length) : null;
  const f = key ? cat.find((c) => c.key === key) : undefined;
  return (f?.definition.fields ?? []).filter((x) => x.type === 'person').map((x) => ({ key: x.key, label: x.label[lang] || x.label.en || x.key }));
}

/* ---------------------------------------------------------------- editor */

type Kind = 'role' | 'user' | 'field' | 'manager';
const kindOf = (resolver: string): Kind => (resolver.startsWith('user:') ? 'user' : resolver.startsWith('field:') ? 'field' : resolver.startsWith('manager-of:') ? 'manager' : 'role');
/* manager-of:<field>?role:<key> (ADR-056): the person field; the role used without a manager is kept as it is */
const refOf = (resolver: string) => (resolver.startsWith('manager-of:') ? resolver.slice(11).split('?')[0]! : resolver.slice(resolver.indexOf(':') + 1));
const managerAlt = (resolver: string) => (resolver.startsWith('manager-of:') && resolver.includes('?') ? resolver.slice(resolver.indexOf('?')) : '?role:site-supervisor');

/* the simple conditions the editor writes; anything else is kept as it is and shown as "advanced" */
type Simple = { mode: 'always' } | { mode: 'amount-ge' | 'amount-lt'; value: number } | { mode: 'field-eq'; field: string; value: string };
function simpleOf(c: Condition | null | undefined): Simple | null {
  if (!c) return { mode: 'always' };
  if ('field' in c && c.field === 'amount' && (c.op === 'ge' || c.op === 'lt') && typeof c.value === 'number' && !c.threshold) return { mode: c.op === 'ge' ? 'amount-ge' : 'amount-lt', value: c.value };
  if ('field' in c && c.field.startsWith('field.') && c.op === 'eq' && (typeof c.value === 'string' || typeof c.value === 'boolean')) return { mode: 'field-eq', field: c.field.slice(6), value: String(c.value) };
  return null;
}
function conditionOf(s: Simple): Condition | null {
  if (s.mode === 'always') return null;
  if (s.mode === 'field-eq') return { field: `field.${s.field}`, op: 'eq', value: s.value === 'true' ? true : s.value === 'false' ? false : s.value };
  return { field: 'amount', op: s.mode === 'amount-ge' ? 'ge' : 'lt', value: s.value };
}

export function RouteEditor({ requestType, title, personFields = [], embedded }: { requestType: string; title: string; personFields?: { key: string; label: string }[]; embedded?: boolean }) {
  const { t, fmt } = useT();
  const toast = useToast();
  const stepUp = useStepUp();
  const { ready } = useReady();
  const doc = useResource((signal) => api<RouteDoc>('GET', `/workflow/definitions/${requestType}`, { signal }), [requestType], ['routes']);
  const roles = useResource((signal) => api<{ items: Role[] }>('GET', '/company-core/roles', { signal, quiet: true }).catch(() => ({ items: [] as Role[] })), []);
  const people = usePeopleList();
  const [draft, setDraft] = useState<DefinitionVersion | null>(null);
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState(false);
  const canEdit = ready.access.permissions.includes('workflow.definition.manage');
  useEffect(() => { if (doc.data) setDraft(structuredClone(doc.data.definition)); }, [doc.data]);
  const dirty = !!draft && !!doc.data && JSON.stringify(draft) !== JSON.stringify(doc.data.definition);
  const roleName = (key: string) => { const r = roles.data?.items.find((x) => x.key === key); const n = r?.name; return typeof n === 'string' ? n : n ? (n as Record<string, string>)[fmt.lang] ?? n.en ?? key : key; };
  const personName = (id: string) => people.data?.items.find((p) => p.userId === id)?.displayName ?? id.slice(0, 8);

  const problems = useMemo(() => {
    if (!draft) return [] as string[];
    const out: string[] = [];
    if (!draft.stages.length) out.push(t.routes.err.noStage);
    draft.stages.forEach((s, i) => {
      if (!s.name.trim()) out.push(fill(t.routes.err.name, { n: fmt.num(i + 1) }));
      if (!s.groups.length || s.groups.some((g) => !refOf(g.resolver))) out.push(fill(t.routes.err.who, { n: fmt.num(i + 1) }));
    });
    return out;
  }, [draft, t, fmt]);

  const set = (fn: (d: DefinitionVersion) => void) => setDraft((d) => { if (!d) return d; const x = structuredClone(d); fn(x); return x; });
  const publish = async (version: DefinitionVersion, done: string) => {
    setBusy(true);
    try {
      await stepUp(() => api('PUT', '/workflow/definitions', { body: { requestType, name: doc.data?.name ?? title, version } }));
      toast(done); invalidate('routes'); doc.reload();
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(false); }
  };
  const newKey = (d: DefinitionVersion) => { let i = d.stages.length + 1; while (d.stages.some((s) => s.key === `s${i}`)) i++; return `s${i}`; };

  return (
    <Loaded r={doc}>{(d) => !draft ? null : (
      <div className="flex flex-col gap-4">
        <Panel title={embedded ? t.routes.formRoute : title} icon={<GitBranch className="size-4" />} actions={canEdit ? (
          <div className="flex flex-wrap gap-2">
            {d.origin === 'custom' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setReset(true)}><RotateCcw className="size-3.5" />{t.routes.reset}</Button>}
            <Button size="sm" variant="secondary" disabled={!dirty || busy} onClick={() => setDraft(structuredClone(d.definition))}>{t.routes.undo}</Button>
            <Button size="sm" variant="primary" disabled={!dirty || busy || problems.length > 0} onClick={() => void publish(draft, t.routes.published)}>{busy ? t.common.saving : t.routes.publish}</Button>
          </div>
        ) : undefined}>
          <p className="text-sm text-fg-2">{d.origin === 'custom' ? fill(t.routes.isCustom, { n: fmt.num(d.version) }) : t.routes.isShipped} {t.routes.pinned}</p>
          {!canEdit && <div className="mt-2"><Alert tone="info">{t.routes.readOnly}</Alert></div>}
          {/* PRC-07: an order split to stay under an amount threshold is caught only when the route asks for it */}
          {requestType === 'procurement.purchase-order' && <div className="mt-2" data-split-hint><Alert tone="info">{t.routes.splitHint}</Alert></div>}
          {problems.length > 0 && dirty && <div className="mt-2"><Alert>{problems.join(' · ')}</Alert></div>}
        </Panel>

        <ol className="flex flex-col gap-0">
          {draft.stages.map((s, i) => {
            const simple = simpleOf(s.condition);
            return (
              <li key={s.key} className="relative ps-9">
                <span className="absolute start-0 top-3 grid size-7 place-items-center rounded-full bg-accent text-xs font-semibold text-on-accent num">{fmt.num(i + 1)}</span>
                {i < draft.stages.length - 1 && <span aria-hidden className="absolute start-3.5 top-11 bottom-[-6px] w-px bg-line-strong" />}
                <div className="mb-3 rounded-xl border border-line bg-surface p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_160px_auto]">
                    <input value={s.name} disabled={!canEdit} onChange={(e) => set((x) => { x.stages[i]!.name = e.target.value; })} aria-label={t.routes.stageName} placeholder={t.routes.stageName} className={cn(INPUT, 'font-medium')} />
                    <select value={s.kind} disabled={!canEdit} onChange={(e) => set((x) => { x.stages[i]!.kind = e.target.value as StageDef['kind']; })} aria-label={t.routes.kind} className={INPUT}>
                      {(['approve', 'review', 'notify'] as const).map((k) => <option key={k} value={k}>{t.routes.kinds[k]}</option>)}
                    </select>
                    {canEdit && <div className="col-span-full flex justify-end gap-1 sm:col-span-1">
                      <Button size="icon-sm" variant="ghost" aria-label={t.routes.up} disabled={i === 0} onClick={() => set((x) => { const [y] = x.stages.splice(i, 1); x.stages.splice(i - 1, 0, y!); })}><ArrowUp className="size-3.5" /></Button>
                      <Button size="icon-sm" variant="ghost" aria-label={t.routes.down} disabled={i === draft.stages.length - 1} onClick={() => set((x) => { const [y] = x.stages.splice(i, 1); x.stages.splice(i + 1, 0, y!); })}><ArrowDown className="size-3.5" /></Button>
                      <Button size="icon-sm" variant="ghost" aria-label={t.routes.remove} disabled={draft.stages.length === 1} onClick={() => set((x) => { x.stages.splice(i, 1); })}><Trash2 className="size-3.5" /></Button>
                    </div>}
                  </div>

                  <div className="mt-3 flex flex-col gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-fg-2"><UsersRound className="size-3.5" />{s.groups.length > 1 ? t.routes.whoMany : t.routes.who}</p>
                    {s.groups.map((g, gi) => {
                      const kind = kindOf(g.resolver); const ref = refOf(g.resolver);
                      return (
                        <div key={gi} className="flex flex-wrap items-center gap-2">
                          <select value={kind} disabled={!canEdit} aria-label={t.routes.byWhat} className={cn(INPUT, 'w-auto')}
                            onChange={(e) => set((x) => { x.stages[i]!.groups[gi] = { label: '', resolver: e.target.value === 'manager' ? 'manager-of:' : `${e.target.value}:` }; })}>
                            <option value="role">{t.routes.byRole}</option><option value="user">{t.routes.byPerson}</option>
                            {(personFields.length > 0 || kind === 'field') && <option value="field">{t.routes.byField}</option>}
                            {(personFields.length > 0 || kind === 'manager') && <option value="manager">{t.routes.byManager}</option>}
                          </select>
                          <select value={ref} disabled={!canEdit} aria-label={t.routes.who} className={cn(INPUT, 'min-w-[200px] flex-1')}
                            onChange={(e) => set((x) => {
                              const v = e.target.value;
                              const label = kind === 'role' ? roleName(v) : kind === 'user' ? personName(v) : personFields.find((f) => f.key === v)?.label ?? v;
                              x.stages[i]!.groups[gi] = kind === 'manager'
                                ? { label: `${t.routes.byManager}: ${label || v}`, resolver: `manager-of:${v}${managerAlt(g.resolver)}` }
                                : { label: label || v, resolver: `${kind}:${v}` };
                            })}>
                            <option value="">{t.routes.choose}</option>
                            {kind === 'role' && (roles.data?.items ?? []).map((r) => <option key={r.key} value={r.key}>{roleName(r.key)}</option>)}
                            {kind === 'role' && ref && !(roles.data?.items ?? []).some((r) => r.key === ref) && <option value={ref}>{ref}</option>}
                            {kind === 'user' && (people.data?.items ?? []).map((p) => <option key={p.userId} value={p.userId}>{p.displayName ?? p.userId.slice(0, 8)}</option>)}
                            {(kind === 'field' || kind === 'manager') && personFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                            {(kind === 'field' || kind === 'manager') && ref && !personFields.some((f) => f.key === ref) && <option value={ref}>{ref}</option>}
                          </select>
                          {canEdit && s.groups.length > 1 && <Button size="icon-sm" variant="ghost" aria-label={t.routes.remove} onClick={() => set((x) => { x.stages[i]!.groups.splice(gi, 1); })}><Trash2 className="size-3.5" /></Button>}
                        </div>
                      );
                    })}
                    {canEdit && <Button size="sm" variant="ghost" className="self-start" onClick={() => set((x) => { x.stages[i]!.groups.push({ label: '', resolver: 'role:' }); })}><Plus className="size-3.5" />{t.routes.addGroup}</Button>}
                  </div>

                  <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs text-fg-2">{t.routes.completion}
                      <select value={typeof s.completion === 'object' ? 'min' : s.completion} disabled={!canEdit} className={INPUT}
                        onChange={(e) => set((x) => { x.stages[i]!.completion = e.target.value === 'min' ? { min: 2 } : e.target.value as 'one' | 'all'; })}>
                        <option value="one">{t.routes.one}</option><option value="all">{t.routes.all}</option><option value="min">{t.routes.min}</option>
                      </select>
                    </label>
                    {typeof s.completion === 'object' && (
                      <label className="flex flex-col gap-1 text-xs text-fg-2">{t.routes.minN}
                        <input type="number" min={1} max={20} value={s.completion.min} disabled={!canEdit} className={INPUT} onChange={(e) => set((x) => { x.stages[i]!.completion = { min: Math.max(1, Number(e.target.value) || 1) }; })} />
                      </label>
                    )}
                    <label className="flex flex-col gap-1 text-xs text-fg-2">{t.routes.sla}
                      <input type="number" min={0} max={365} value={s.slaDays ?? 0} disabled={!canEdit} className={INPUT} onChange={(e) => set((x) => { x.stages[i]!.slaDays = Math.max(0, Math.min(365, Number(e.target.value) || 0)); })} />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-fg-2">{t.routes.when}
                      {simple ? (
                        <div className="flex gap-1.5">
                          <select value={simple.mode} disabled={!canEdit} className={cn(INPUT, 'w-auto')}
                            onChange={(e) => set((x) => { const m = e.target.value as Simple['mode']; x.stages[i]!.condition = conditionOf(m === 'always' ? { mode: 'always' } : m === 'field-eq' ? { mode: 'field-eq', field: '', value: '' } : { mode: m, value: 0 }); })}>
                            <option value="always">{t.routes.always}</option>
                            {d.money && <><option value="amount-ge">{t.routes.amountGe}</option><option value="amount-lt">{t.routes.amountLt}</option></>}
                            <option value="field-eq">{t.routes.fieldEq}</option>
                          </select>
                          {(simple.mode === 'amount-ge' || simple.mode === 'amount-lt') && (
                            <input type="number" min={0} value={simple.value} disabled={!canEdit} className={INPUT} aria-label={t.routes.amount}
                              onChange={(e) => set((x) => { x.stages[i]!.condition = conditionOf({ mode: simple.mode, value: Math.max(0, Number(e.target.value) || 0) } as Simple); })} />
                          )}
                          {simple.mode === 'field-eq' && <>
                            <input value={simple.field} disabled={!canEdit} placeholder={t.routes.fieldKey} dir="ltr" className={cn(INPUT, 'w-28')} onChange={(e) => set((x) => { x.stages[i]!.condition = conditionOf({ ...simple, field: e.target.value.replace(/[^a-zA-Z0-9_]/g, '') }); })} />
                            <input value={simple.value} disabled={!canEdit} placeholder={t.routes.fieldValue} className={INPUT} onChange={(e) => set((x) => { x.stages[i]!.condition = conditionOf({ ...simple, value: e.target.value }); })} />
                          </>}
                        </div>
                      ) : (
                        <span className="flex items-center gap-2 text-sm text-fg">{t.routes.advanced}{canEdit && <Button size="sm" variant="ghost" onClick={() => set((x) => { x.stages[i]!.condition = null; })}>{t.routes.clear}</Button>}</span>
                      )}
                    </label>
                    <label className="flex items-center gap-2 text-sm sm:col-span-2">
                      <Checkbox checked={!!s.skipIfRequesterInRole} disabled={!canEdit} onCheckedChange={(v) => set((x) => { x.stages[i]!.skipIfRequesterInRole = v === true; })} />
                      {t.routes.skipSelf}
                    </label>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {canEdit && <Button variant="secondary" className="self-start" onClick={() => set((x) => { x.stages.push({ key: newKey(x), name: '', kind: 'approve', completion: 'one', groups: [{ label: '', resolver: 'role:' }], slaDays: 2 }); })}><Plus className="size-4" />{t.routes.addStage}</Button>}

        <Panel title={t.routes.options}>
          <div className="flex flex-col gap-2 text-sm">
            {(['merge', 'same', 'allowSelfWhenNoOther'] as const).map((k) => (
              <label key={k} className="flex items-start gap-2">
                <Checkbox className="mt-0.5" checked={draft.options[k]} disabled={!canEdit} onCheckedChange={(v) => set((x) => { x.options[k] = v === true; })} />
                <span><span className="font-medium">{t.routes.opt[k]}</span><span className="block text-xs text-fg-2">{t.routes.optHelp[k]}</span></span>
              </label>
            ))}
          </div>
        </Panel>

        {d.history.length > 0 && (
          <Panel title={t.routes.history} icon={<History className="size-4" />} flush>
            <ul className="divide-y divide-line text-sm">
              {d.history.map((h) => (
                <li key={h.version} className="flex items-center gap-3 px-3 py-2">
                  <span className="num font-medium">v{h.version}</span>
                  <Badge tone={h.status === 'published' ? 'success' : 'neutral'}>{h.status === 'published' ? t.routes.current : t.routes.retired}</Badge>
                  <span className="ms-auto text-xs text-fg-2">{fmt.dateTime(h.at)}{h.by && `${fmt.sep}${personName(h.by)}`}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <ConfirmDialog open={reset} onOpenChange={setReset} title={t.routes.resetConfirm} confirmLabel={t.routes.reset} onConfirm={() => publish(d.shipped, t.routes.resetDone)} />
      </div>
    )}</Loaded>
  );
}
