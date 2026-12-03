/* Filling in a form (new or a draft / returned one). The same engine as the server checks the data before sending; the
   side panel shows who will approve it, by name, resolved now (a role nobody holds goes to the administrators). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Lock, Save, Send } from 'lucide-react';
import { ApprovalTimeline, Badge, Button, Panel, type TimelineStep } from '@pax/ui';
import { initialValues, prepareForm } from '@pax/domain';
import { api, ApiError } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { useProjects } from '@/lib/project';
import { unitTypeName, useUnits } from '@/lib/context';
import { navigate } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { FormFields, useActivities, usePeopleList, type RenderCtx } from './fields';
import { loc, numberOf, STATUS_TONE, useFormCatalogue, type CatalogueForm, type SubmissionDetail } from './model';
import type { FileMeta } from '@/lib/files';

type Values = Record<string, unknown>;

export function FormNewPage({ form, projectId, unitId = null }: { form: string; projectId: string | null; unitId?: string | null }) {
  const { t } = useT();
  const cat = useFormCatalogue();
  return (
    <Shell crumbs={[{ label: t.forms.title, path: '/forms' }, { label: t.forms.newForm }]}>
      <Loaded r={cat}>{(items) => {
        const c = items.find((x) => x.key === form);
        return c ? <Editor c={c} initialProject={projectId} initialUnit={unitId} detail={null} /> : <div className="py-8"><Alert>{t.errors['not-found']}</Alert></div>;
      }}</Loaded>
    </Shell>
  );
}

export function FormEditPage({ id }: { id: string }) {
  const { t } = useT();
  const cat = useFormCatalogue();
  const d = useResource((signal) => api<SubmissionDetail>('GET', `/forms/submissions/${id}`, { signal }), [id], ['forms']);
  return (
    <Shell crumbs={[{ label: t.forms.title, path: '/forms' }, { label: d.data?.title ?? '…', path: `/forms/${id}` }, { label: t.forms.edit }]}>
      <Loaded r={cat}>{(items) => <Loaded r={d}>{(x) => {
        const c = items.find((i) => i.key === x.form);
        if (!c || !x.can.edit) return <div className="py-8"><Alert>{t.errors['invalid-state']}</Alert></div>;
        return <Editor c={c} initialProject={x.projectId} detail={x} />;
      }}</Loaded>}</Loaded>
    </Shell>
  );
}

function Editor({ c, initialProject, initialUnit = null, detail }: { c: CatalogueForm; initialProject: string | null; initialUnit?: string | null; detail: SubmissionDetail | null }) {
  const { t, lang, fmt } = useT();
  const { ready, can } = useReady();
  const toast = useToast();
  const me = ready.user.id;
  const projects = useProjects();
  const people = usePeopleList();
  const def = detail?.schema ?? c.definition;
  const [projectId, setProjectId] = useState<string | null>(initialProject);
  const [unitId, setUnitId] = useState<string | null>(detail ? detail.operationalUnitId ?? null : initialUnit);
  const opUnits = useUnits();
  const [values, setValues] = useState<Values>(() => {
    if (detail) return detail.data;
    const v: Values = initialValues(def, lang);
    /* internal forms are about the person filling them in, by default */
    const who = def.fields.find((f) => f.type === 'person' && (f.key === 'p' || f.key === 'holder'));
    if (who && c.group === 'internal') v[who.key] = me;
    return v;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'draft' | 'send' | null>(null);
  const [dirty, setDirty] = useState(false);
  const [version, setVersion] = useState(detail?.version ?? 0);
  const [id, setId] = useState(detail?.id ?? null);
  const needsActivities = def.fields.some((f) => f.type === 'activity');
  const activities = useActivities(projectId, needsActivities);
  /* files already on the form, and the ones uploaded while editing (F-3) */
  const [fileMeta, setFileMeta] = useState<Record<string, FileMeta>>(() => Object.fromEntries((detail?.files ?? []).map((f) => [f.id, f])));
  /* ADR-056: without the forms role, a personal request is about the person filling it in: the name is fixed */
  const selfOnly = !!c.selfService && !can('forms.entry.create');
  const ctx: RenderCtx = { locked: selfOnly ? new Set(['p']) : undefined, people: people.data?.items ?? [], activities: activities.data ?? [], currency: '', files: fileMeta, addFile: (m) => setFileMeta((x) => ({ ...x, [m.id]: m })) };
  const projectOk = c.scope === 'either' || !!projectId || !!unitId;

  /* who would approve it now (debounced: the route may depend on the amount and the named people) */
  const [route, setRoute] = useState<{ error: string | null; stages: { key: string; name?: string; skipped: string | null; groups: { members: string[]; fallback: boolean }[] }[]; names: Record<string, string | null> } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const routeKey = JSON.stringify([projectId, unitId, values.p2, values.amt, values.adv, c.key]);
  useEffect(() => {
    if (!c.approval || !projectOk) { setRoute(null); return; }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      api<typeof route>('POST', '/forms/route-preview', { quiet: true, body: { form: c.key, projectId, operationalUnitId: unitId, data: prepareForm(def, values).values } }).then(setRoute, () => setRoute(null));
    }, 400);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, projectOk]);

  const messages = (errs: { path: string; code: string }[]) => Object.fromEntries(errs.map((e) => [e.path, (t.forms.err as Record<string, string>)[e.code] ?? t.forms.err.type]));
  const save = async (send: boolean) => {
    if (!projectOk) { setErrors({ project: t.forms.chooseProject }); return; }
    const check = prepareForm(def, values);
    const errs = check.errors.filter((e) => send || (e.code !== 'required' && e.code !== 'rows'));
    setErrors(messages(errs));
    if (errs.length) { toast(fill(t.forms.fixErrors, { n: fmt.num(errs.length) }), 'danger'); return; }
    setBusy(send ? 'send' : 'draft');
    try {
      let sid = id; let ver = version;
      if (!sid) {
        const r = await api<{ id: string; status: string; number: string | null }>('POST', '/forms/submissions', { body: { form: c.key, projectId, operationalUnitId: unitId, data: values, submit: send } });
        sid = r.id; setId(r.id);
        if (send) { done(r.id, r.number, c.approval); return; }
        ver = 1;
      } else {
        const u = await api<{ version: number }>('PUT', `/forms/submissions/${sid}`, { body: { data: values, expectedVersion: ver } });
        ver = u.version;
        if (send) { const r = await api<{ number: string | null }>('POST', `/forms/submissions/${sid}/submit`, { body: { expectedVersion: ver } }); done(sid, r.number, c.approval); return; }
      }
      setVersion(ver); setDirty(false); invalidate('forms'); toast(t.forms.saved);
      if (!detail) navigate(`/forms/${sid}/edit`, undefined, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'validation' && e.errors.length) setErrors(messages(e.errors.map((x) => ({ path: x.path, code: x.message }))));
      const m = errorText(t, e); if (m) toast(m, 'danger');
    } finally { setBusy(null); }
  };
  const done = (sid: string, number: string | null, approval: boolean) => {
    invalidate('forms', 'inbox');
    toast(fill(approval ? t.forms.sentOk : t.forms.recorded, { n: number ?? '' }));
    navigate(`/forms/${sid}`, undefined, { replace: true });
  };

  const steps: TimelineStep[] = useMemo(() => {
    if (!c.approval) return [];
    /* the company's route as the server resolves it (it may differ from the shipped one: route editor, F-2) */
    const stages = route ? route.stages.map((x) => ({ key: x.key, label: c.stages.find((s) => s.key === x.key)?.label ?? { fa: x.name ?? x.key, en: x.name ?? x.key, fr: x.name ?? x.key } })) : c.stages;
    return stages.map((s) => {
      const r = route?.stages.find((x) => x.key === s.key);
      const members = r?.groups.flatMap((g) => g.members) ?? [];
      const fallback = r?.groups.some((g) => g.fallback) ?? false;
      return {
        title: loc(s.label, lang), state: 'upcoming' as const,
        actor: r?.skipped ? t.forms.skipped : members.length ? members.map((m) => route?.names[m] ?? '—').join(lang === 'fa' ? '، ' : ', ') + (fallback ? ` (${t.forms.fallback})` : '') : '…',
      };
    });
  }, [c, route, lang, t]);

  const projectList = projects.data?.items ?? [];
  return (
    <>
      <PageHeader title={loc(c.name, lang)} sub={<span className="inline-flex flex-wrap items-center gap-2">
        <span className="num" dir="ltr">{c.code}</span>
        {detail && numberOf(detail) && <span dir="ltr">{numberOf(detail)}</span>}
        {detail && <Badge tone={STATUS_TONE[detail.status]}>{t.forms.statuses[detail.status]}</Badge>}
        {c.personnel && <span className="inline-flex items-center gap-1 text-xs"><Lock className="size-3" />{t.forms.personnel}</span>}
        {dirty && <span className="text-xs text-warning">{t.forms.notSaved}</span>}
      </span>}>
        <Button variant="secondary" disabled={busy !== null} onClick={() => void save(false)}><Save className="size-4" />{busy === 'draft' ? t.common.saving : t.forms.saveDraft}</Button>
        <Button variant="primary" disabled={busy !== null || !projectOk} onClick={() => void save(true)}><Send className="size-4" />{busy === 'send' ? t.common.saving : c.approval ? t.forms.send : t.forms.record}</Button>
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {c.key === 'leave' && <LeaveBalanceHint person={typeof values.p === 'string' ? values.p : null} type={typeof values.type === 'string' ? values.type : null} days={typeof values.days === 'number' ? values.days : null} />}
          {detail?.status === 'returned' && detail.returnReason && <Alert tone="info">{t.forms.returnedBy}: {detail.returnReason}</Alert>}
          <Panel>
            <div className="flex flex-col gap-4">
              {!detail && (
                <label className="flex max-w-md flex-col gap-1 text-xs font-medium text-fg-2">
                  {t.forms.project}{c.scope === 'project' && <span className="text-danger"> *</span>}
                  <select value={projectId ? `p:${projectId}` : unitId ? `u:${unitId}` : ''} onChange={(e) => { const v = e.target.value; setProjectId(v.startsWith('p:') ? v.slice(2) : null); setUnitId(v.startsWith('u:') ? v.slice(2) : null); setErrors({}); }} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm text-fg">
                    {c.scope === 'either' ? <option value="">{t.forms.companyWide}</option> : <option value="">{t.forms.chooseProject}</option>}
                    {projectList.length > 0 && <optgroup label={t.nav.projects}>{projectList.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.code} — {p.name}</option>)}</optgroup>}
                    {(opUnits.data?.items.length ?? 0) > 0 && <optgroup label={t.nav.operations}>{opUnits.data!.items.map((u) => <option key={u.id} value={`u:${u.id}`}>{u.code} — {u.name} ({unitTypeName(u.type, lang)})</option>)}</optgroup>}
                  </select>
                  {errors.project && <span className="text-2xs text-danger">{errors.project}</span>}
                </label>
              )}
              <FormFields def={def} values={values} onChange={(v) => { setValues(v); setDirty(true); }} errors={errors} ctx={ctx} />
            </div>
          </Panel>
        </div>
        <div className="flex flex-col gap-4">
          <Panel title={t.forms.route}>
            {!c.approval ? <p className="text-sm text-fg-2">{t.forms.routeNone}</p> : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2 text-xs text-fg-2"><ArrowRight className="size-3.5 rtl:rotate-180" />{t.forms.requester}: {loc(c.requester, lang)}</div>
                <ApprovalTimeline steps={steps} />
                {route?.error === 'no-approver' && <Alert>{t.errors['no-approver']}</Alert>}
              </div>
            )}
          </Panel>
          {c.client && <Panel title={t.forms.client.title}><p className="text-sm text-fg-2">{fill(t.forms.client.dueHint, { n: fmt.num(c.client.dueDays) })}</p></Panel>}
        </div>
      </div>
    </>
  );
}

/* ADR-057 H-1: the person's balance of the chosen leave type, before sending (the server checks it again when the rule
   blocks a leave beyond the balance) */
function LeaveBalanceHint({ person, type, days }: { person: string | null; type: string | null; days: number | null }) {
  const { t, fmt } = useT();
  const r = useResource((signal) => (person ? api<{ items: { type: string; balance: number }[] }>('GET', `/staff/leave/balance?person=${encodeURIComponent(person)}`, { signal, quiet: true }) : Promise.resolve({ items: [] })), [person], ['leave']);
  const line = r.data?.items.find((x) => x.type === type);
  if (!line) return null;
  const left = Math.round(line.balance * 10) / 10;
  return (
    <div data-leave-balance>
      <Alert tone={days !== null && days > line.balance ? 'danger' : 'info'}>
        {fill(t.leave.balanceHint, { t: (t.leave.types as Record<string, string>)[line.type] ?? line.type, n: fmt.qty(left) })}{days !== null && days > line.balance ? ` ${t.leave.beyond}` : ''}
      </Alert>
    </div>
  );
}
