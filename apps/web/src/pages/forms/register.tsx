/* The forms register (Procore / Aconex style): every form of the project (or of the company) the person may see, with
   counters of what needs attention (in approval, returned to me, waiting for the client, overdue answers), filters and
   search; "New form" opens the picker of ready-made forms grouped as internal and with the client. */
import { useMemo, useState } from 'react';
import { BookMarked, ClipboardList, Hammer, ListTodo, Lock, Plus, Search, Sparkles } from 'lucide-react';
import { Badge, Button, cn, Dialog, DialogContent, KpiTile, Panel, Segmented } from '@pax/ui';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useProjects } from '@/lib/project';
import { useUnits } from '@/lib/context';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader, usePeople } from '../common';
import { CLIENT_TONE, loc, numberOf, STATUS_TONE, useFormCatalogue, type CatalogueForm, type FormStatus, type SubmissionSummary } from './model';

interface Register { items: SubmissionSummary[]; canCreate: boolean; canRespond: boolean; selfService?: boolean }

/* company page: all the forms the person sees, across projects, plus the company's own */
export function FormsPage() {
  const { t } = useT();
  const { ready } = useReady();
  return (
    <Shell crumbs={[{ label: t.forms.title }]}>
      <PageHeader title={t.forms.title} sub={t.forms.sub}>
        <Button variant="secondary" onClick={() => navigate('/forms/actions', { mine: '1' })}><ListTodo className="size-4" />{t.actions.nav}</Button>
        <Button variant="secondary" onClick={() => navigate('/forms/register')}><BookMarked className="size-4" />{t.corr.nav}</Button>
        {ready.access.permissions.includes('forms.definition.manage') && <Button variant="secondary" onClick={() => navigate('/forms/builder')}><Hammer className="size-4" />{t.builder.nav}</Button>}
      </PageHeader>
      <FormsRegister projectId={null} />
    </Shell>
  );
}

export function FormsRegister({ projectId, unitId = null }: { projectId: string | null; unitId?: string | null }) {
  const { t, lang, fmt } = useT();
  const { ready } = useReady();
  const me = ready.user.id;
  const cat = useFormCatalogue();
  const r = useResource((signal) => api<Register>('GET', `/forms/submissions${projectId ? `?projectId=${projectId}` : unitId ? `?operationalUnitId=${unitId}` : ''}`, { signal }), [projectId, unitId], ['forms']);
  const projects = useProjects();
  const units = useUnits();
  const people = usePeople();
  const [form, setForm] = useState('');
  const [status, setStatus] = useState<'' | FormStatus | 'waiting' | 'overdue'>('');
  const [mine, setMine] = useState<'all' | 'mine'>('all');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(false);
  const byKey = useMemo(() => new Map((cat.data ?? []).map((c) => [c.key, c])), [cat.data]);
  const projectName = (id: string | null, unit?: string | null) => { const p = projects.data?.items.find((x) => x.id === id); if (p) return p.code; const u = units.data?.items.find((x) => x.id === unit); return u ? u.code : t.forms.companyWide; };

  return (
    <Loaded r={r}>{(d) => {
      const items = d.items;
      const kpis = {
        mine: items.filter((x) => x.createdBy === me && x.status !== 'voided').length,
        inApproval: items.filter((x) => x.status === 'in_approval').length,
        returned: items.filter((x) => x.createdBy === me && x.status === 'returned').length,
        waiting: items.filter((x) => x.client.status === 'sent').length,
        overdue: items.filter((x) => x.client.overdue).length,
      };
      const needle = q.trim().toLowerCase();
      const list = items.filter((x) => (!form || x.form === form) && (mine === 'all' || x.createdBy === me)
        && (!status || (status === 'waiting' ? x.client.status === 'sent' : status === 'overdue' ? x.client.overdue : x.status === status))
        && (!needle || `${x.number ?? ''} ${x.title} ${loc(byKey.get(x.form)?.name, lang)}`.toLowerCase().includes(needle)));
      return (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <KpiTile label={t.forms.kpi.mine} value={fmt.num(kpis.mine)} onClick={() => { setMine('mine'); setStatus(''); }} />
            <KpiTile label={t.forms.kpi.inApproval} value={fmt.num(kpis.inApproval)} onClick={() => { setMine('all'); setStatus('in_approval'); }} />
            <KpiTile label={t.forms.kpi.returned} value={fmt.num(kpis.returned)} tone="warning" sub={kpis.returned ? t.forms.statuses.returned : undefined} onClick={() => { setMine('mine'); setStatus('returned'); }} />
            <KpiTile label={t.forms.kpi.waiting} value={fmt.num(kpis.waiting)} onClick={() => { setMine('all'); setStatus('waiting'); }} />
            <KpiTile label={t.forms.kpi.overdue} value={fmt.num(kpis.overdue)} tone="danger" sub={kpis.overdue ? t.forms.overdue : undefined} onClick={() => { setMine('all'); setStatus('overdue'); }} />
          </div>
          <Panel title={t.forms.title} icon={<ClipboardList className="size-4" />} flush actions={
            d.canCreate || d.selfService ? <Button size="sm" variant="primary" onClick={() => setPick(true)} data-new-form><Plus className="size-3.5" />{d.canCreate ? t.forms.newForm : t.forms.myRequest}</Button> : undefined
          }>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <label className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.forms.search} className="h-8 w-full rounded-lg border border-line-input bg-surface ps-7 pe-2 text-sm" />
              </label>
              <select value={form} onChange={(e) => setForm(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={t.forms.cols.form}>
                <option value="">{t.forms.all}</option>
                {(cat.data ?? []).map((c) => <option key={c.key} value={c.key}>{loc(c.name, lang)}</option>)}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" aria-label={t.forms.cols.status}>
                <option value="">{t.forms.allStatuses}</option>
                {(Object.keys(t.forms.statuses) as FormStatus[]).map((s) => <option key={s} value={s}>{t.forms.statuses[s]}</option>)}
                <option value="waiting">{t.forms.kpi.waiting}</option><option value="overdue">{t.forms.kpi.overdue}</option>
              </select>
              <Segmented ariaLabel={t.forms.onlyMine} value={mine} onChange={setMine} options={[{ value: 'all', label: t.forms.all }, { value: 'mine', label: t.forms.onlyMine }]} />
            </div>
            {!d.canCreate && !d.selfService && items.length === 0 ? <div className="p-4"><Alert tone="info">{t.forms.noAccess}</Alert></div>
              : list.length === 0 ? <p className="p-4 text-sm text-fg-2">{items.length ? t.forms.noneFiltered : d.canCreate ? t.forms.none : fill(t.forms.noneSelf, { b: t.forms.myRequest })}</p> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[920px] text-sm">
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    <th>{t.forms.cols.number}</th><th>{t.forms.cols.title}</th><th>{t.forms.cols.form}</th>{!projectId && !unitId && <th>{t.forms.cols.project}</th>}
                    <th>{t.forms.cols.by}</th><th>{t.forms.cols.date}</th><th>{t.forms.cols.status}</th><th>{t.forms.cols.client}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {list.map((x) => {
                      const c = byKey.get(x.form);
                      return (
                        <tr key={x.id} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-1.5" onClick={() => navigate(`/forms/${x.id}`)}>
                          <td className="whitespace-nowrap text-xs" dir="ltr">{numberOf(x) ?? <span className="text-fg-3">—</span>}</td>
                          <td className="max-w-[320px]"><a href={`#/forms/${x.id}`} className="block truncate hover:underline" onClick={(e) => e.stopPropagation()}><bdi>{x.title}</bdi></a></td>
                          <td className="text-xs"><span className="inline-flex items-center gap-1">{c?.personnel && <Lock className="size-3 text-fg-3" aria-label={t.forms.personnel} />}{loc(c?.name, lang)}</span></td>
                          {!projectId && !unitId && <td className="text-xs" dir="ltr">{projectName(x.projectId, x.operationalUnitId)}</td>}
                          <td className="text-xs">{people(x.createdBy) ?? '—'}</td>
                          <td className="num whitespace-nowrap text-xs">{fmt.date(x.submittedAt ?? x.createdAt)}</td>
                          <td><Badge tone={STATUS_TONE[x.status]}>{t.forms.statuses[x.status]}</Badge></td>
                          <td className="whitespace-nowrap text-xs">{x.client.status ? <span className="inline-flex items-center gap-1.5">
                            <Badge tone={x.client.overdue ? 'danger' : CLIENT_TONE[x.client.status]}>{x.client.overdue ? t.forms.overdue : t.forms.clientStatuses[x.client.status]}</Badge>
                            {x.client.status === 'sent' && x.client.dueOn && <span className="num text-fg-2">{fmt.date(x.client.dueOn)}</span>}
                          </span> : <span className="text-fg-3">—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          {pick && cat.data && <PickDialog forms={d.canCreate ? cat.data : cat.data.filter((f) => f.selfService)} projectId={d.canCreate ? projectId : null} unitId={d.canCreate ? unitId : null} onClose={() => setPick(false)} />}
        </div>
      );
    }}</Loaded>
  );
}

function PickDialog({ forms, projectId, unitId, onClose }: { forms: CatalogueForm[]; projectId: string | null; unitId: string | null; onClose: () => void }) {
  const { t, lang , fmt } = useT();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = forms.filter((f) => (!needle || `${loc(f.name, lang)} ${f.code} ${f.name.en}`.toLowerCase().includes(needle)));
  const go = (f: CatalogueForm) => { onClose(); navigate('/forms/new', { form: f.key, project: projectId ?? undefined, unit: unitId ?? undefined }); };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent title={t.forms.pick} description={t.forms.pickSub} closeLabel={t.common.close} className="w-[min(760px,calc(100vw-32px))]">
        <div className="flex max-h-[72vh] flex-col gap-3 overflow-y-auto p-4">
          <label className="relative">
            <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.forms.search} className="h-9 w-full rounded-lg border border-line-input bg-surface ps-7 pe-2 text-sm" />
          </label>
          {(['own', 'internal', 'client'] as const).map((g) => {
            const list = shown.filter((f) => (g === 'own' ? !!f.custom : !f.custom && f.group === g));
            if (!list.length) return null;
            return (
              <section key={g} className="flex flex-col gap-2">
                <h3 className="flex items-center gap-1 text-xs font-semibold text-fg-2">{g === 'own' && <Sparkles className="size-3.5" />}{g === 'own' ? t.builder.ownForms : t.forms.groups[g]}</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {list.map((f) => (
                    <button key={f.key} type="button" onClick={() => go(f)}
                      className={cn('flex items-start gap-3 rounded-xl border border-line bg-surface p-3 text-start transition-colors hover:border-accent hover:bg-accent-soft/40 focus-visible:outline-2 focus-visible:outline-focus')}>
                      <span className="num grid size-9 shrink-0 place-items-center rounded-md bg-surface-3 text-xs font-semibold" dir="ltr">{f.code}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{loc(f.name, lang)}</span>
                        <span className="mt-0.5 block text-2xs text-fg-2">
                          {f.approval ? (f.stages.length ? f.stages.map((s) => loc(s.label, lang)).join(lang === 'fa' ? ' ← ' : ' → ') : t.builder.ownRoute) : t.forms.routeNone}
                          {f.client ? `${fmt.sep}${fill(t.forms.client.dueHint, { n: fmt.num(f.client.dueDays) })}` : ''}
                        </span>
                        {f.personnel && <span className="mt-1 inline-flex items-center gap-1 text-2xs text-fg-3" title={t.forms.personnel}><Lock className="size-3" />{t.forms.personnelShort}</span>}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
