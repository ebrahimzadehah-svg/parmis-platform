/* The form builder (F-2; docs/modules/forms.md 4): the company's own forms. The list shows each form with its published
   version, a pending draft, its use and its state; a new form starts empty, from a ready-made form or as a copy of
   another. The editor has the fields (palette, canvas, properties and a live preview filled in like the real form),
   the settings (name, code, who may see it, approval), the approval route (the same route editor as the company's
   routes) and the versions. Drafts are kept with their problems; publishing waits until there are none, and makes a
   version that never changes: forms already written keep theirs. */
import { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Eye, FilePlus2, Hammer, Lock, PenLine, Plus, Save, Send, Trash2, TriangleAlert } from 'lucide-react';
import { Badge, Button, Checkbox, cn, EmptyState, Panel, Segmented, Tabs, TabsContent, TabsList, TabsTrigger } from '@pax/ui';
import { checkFormDefinition, checkFormSettings, prepareForm, type CustomFormSettings, type FieldType, type FormDefinition, type Localized } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import { Alert, ConfirmDialog, errorText, Field, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded, PageHeader } from '../common';
import { RouteEditor } from '../workflow/routes';
import { Canvas, FieldProps, Palette, newField, useIssueText } from './builder-canvas';
import { FormFields, usePeopleList, type RenderCtx } from './fields';
import { clearFormCatalogue, loc } from './model';

interface ListRow { key: string; status: 'active' | 'archived'; name: Localized; code: string; version: number; source?: { template: string; updated: boolean } | null; publishedAt: string | null; draft: boolean; updatedAt: string | null; approval: boolean; submissions: number; requestType: string }
interface Doc {
  key: string; status: 'active' | 'archived'; version: number; requestType: string; submissions: number;
  draft: { schema: FormDefinition; settings: CustomFormSettings } | null;
  published: { version: number; schema: FormDefinition; settings: CustomFormSettings } | null;
  issues: string[]; versions: { version: number; publishedAt: string | null; publishedBy: string | null }[];
}

/* ---------------------------------------------------------------- list */

export function BuilderListPage() {
  const { t, lang, fmt } = useT();
  const r = useResource((signal) => api<{ items: ListRow[]; templates: { key: string; code: string; name: Localized; group: string }[] }>('GET', '/forms/definitions', { signal }), [], ['form-definitions']);
  const [creating, setCreating] = useState(false);
  return (
    <Shell crumbs={[{ label: t.forms.title, path: '/forms' }, { label: t.builder.title }]}>
      <PageHeader title={t.builder.title} sub={t.builder.sub}>
        <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" />{t.builder.newForm}</Button>
      </PageHeader>
      <Loaded r={r}>{(d) => (
        <>
          {d.items.length === 0 ? (
            <Panel>
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <Hammer className="size-9 text-fg-3" />
                <p className="max-w-md text-sm text-fg-2">{t.builder.emptyList}</p>
                <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" />{t.builder.newForm}</Button>
              </div>
            </Panel>
          ) : (
            <Panel flush>
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                    <th>{t.builder.cols.code}</th><th>{t.builder.cols.name}</th><th>{t.builder.cols.version}</th><th>{t.builder.cols.approval}</th><th>{t.builder.cols.used}</th><th>{t.builder.cols.changed}</th><th>{t.builder.cols.state}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {d.items.map((x) => (
                      <tr key={x.key} className="cursor-pointer hover:bg-surface-2/60 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/forms/builder/${x.key}`)}>
                        <td className="num text-xs font-semibold" dir="ltr">{x.code}</td>
                        <td><a href={`#/forms/builder/${x.key}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{loc(x.name, lang)}</a>
                          {x.source?.updated && <Badge className="ms-2" tone="info" data-source-updated={x.source.template}>{fill(t.builder.sourceUpdated, { f: loc(d.templates.find((tp) => tp.key === x.source!.template)?.name ?? { fa: x.source.template, en: x.source.template, fr: x.source.template }, lang) })}</Badge>}</td>
                        <td className="text-xs">{x.version ? <span className="num">v{x.version}</span> : <span className="text-fg-3">{t.builder.neverPublished}</span>}{x.draft && x.version > 0 && <Badge className="ms-2" tone="warning">{t.builder.draftPending}</Badge>}</td>
                        <td className="text-xs">{x.approval ? t.builder.withApproval : t.builder.noApproval}</td>
                        <td className="num text-xs">{fmt.num(x.submissions)}</td>
                        <td className="text-xs text-fg-2">{fmt.ago(x.updatedAt)}</td>
                        <td><Badge tone={x.status === 'archived' ? 'neutral' : x.version ? 'success' : 'warning'}>{x.status === 'archived' ? t.builder.archived : x.version ? t.builder.live : t.builder.draftOnly}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
          {creating && <NewFormDialog templates={d.templates} forms={d.items} onClose={() => setCreating(false)} />}
        </>
      )}</Loaded>
    </Shell>
  );
}

function NewFormDialog({ templates, forms, onClose }: { templates: { key: string; code: string; name: Localized; group: string }[]; forms: ListRow[]; onClose: () => void }) {
  const { t, lang } = useT();
  const [fa, setFa] = useState(''); const [en, setEn] = useState(''); const [code, setCode] = useState('');
  const [start, setStart] = useState<'blank' | 'template' | 'form'>('blank');
  const [from, setFrom] = useState('');
  const codeOk = /^[A-Z][A-Z0-9]{1,5}$/.test(code) && !templates.some((x) => x.code === code) && !forms.some((x) => x.code === code);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t.builder.newForm} description={t.builder.newHelp} submitLabel={t.builder.create} wide
      canSubmit={!!(fa.trim() || en.trim()) && codeOk && (start === 'blank' || !!from)}
      onSubmit={async () => {
        const r = await api<{ key: string }>('POST', '/forms/definitions', { body: { name: { fa: fa.trim(), en: en.trim(), fr: en.trim() }, code, from: start === 'blank' ? null : start === 'template' ? { template: from } : { form: from } } });
        invalidate('form-definitions'); navigate(`/forms/builder/${r.key}`);
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={t.builder.nameFa} value={fa} onChange={setFa} maxLength={200} dir="rtl" autoFocus={lang === 'fa'} />
        <TextField label={t.builder.nameEn} value={en} onChange={setEn} maxLength={200} dir="ltr" autoFocus={lang !== 'fa'} />
      </div>
      <TextField label={t.builder.code} value={code} onChange={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} dir="ltr" maxLength={6}
        hint={code && !codeOk ? t.builder.codeBad : t.builder.codeHelp} error={code && !codeOk ? ' ' : undefined} />
      <Field label={t.builder.startFrom}>{() => (
        <Segmented ariaLabel={t.builder.startFrom} value={start} onChange={(v) => { setStart(v); setFrom(''); }}
          options={[{ value: 'blank', label: t.builder.blank }, { value: 'template', label: t.builder.fromTemplate }, ...(forms.length ? [{ value: 'form' as const, label: t.builder.fromForm }] : [])]} />
      )}</Field>
      {start === 'template' && <SelectField label={t.builder.fromTemplate} value={from} onChange={setFrom} options={[{ value: '', label: t.builder.choose }, ...templates.map((x) => ({ value: x.key, label: `${x.code} — ${loc(x.name, lang)}` }))]} />}
      {start === 'form' && <SelectField label={t.builder.fromForm} value={from} onChange={setFrom} options={[{ value: '', label: t.builder.choose }, ...forms.map((x) => ({ value: x.key, label: `${x.code} — ${loc(x.name, lang)}` }))]} />}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- editor */

export function BuilderPage({ formKey }: { formKey: string }) {
  const { t, lang } = useT();
  const d = useResource((signal) => api<Doc>('GET', `/forms/definitions/${formKey}`, { signal }), [formKey], ['form-definitions']);
  return (
    <Shell crumbs={[{ label: t.forms.title, path: '/forms' }, { label: t.builder.title, path: '/forms/builder' }, { label: d.data ? loc((d.data.draft ?? d.data.published)?.settings.name, lang) || formKey : '…' }]}>
      <Loaded r={d}>{(doc) => <Editor key={`${doc.key}-${doc.version}`} doc={doc} reload={d.reload} />}</Loaded>
    </Shell>
  );
}

function Editor({ doc, reload }: { doc: Doc; reload: () => void }) {
  const { t, lang, fmt } = useT();
  const toast = useToast();
  const route = useRoute();
  const issueText = useIssueText();
  const base = doc.draft ?? doc.published!;
  const [schema, setSchema] = useState<FormDefinition>(() => structuredClone(base.schema));
  const [settings, setSettings] = useState<CustomFormSettings>(() => structuredClone(base.settings));
  const [version, setVersion] = useState(doc.version);
  const [saved, setSaved] = useState(() => JSON.stringify({ schema: base.schema, settings: base.settings }));
  const [hasDraft, setHasDraft] = useState(!!doc.draft);
  const [selected, setSelected] = useState<string | null>(schema.fields[0]?.key ?? null);
  const [mode, setMode] = useState<'build' | 'preview'>('build');
  const [busy, setBusy] = useState<null | 'save' | 'publish' | 'status' | 'discard'>(null);
  const [confirm, setConfirm] = useState<null | 'publish' | 'archive' | 'discard'>(null);
  const tab = route.query.get('tab') ?? 'fields';
  const dirty = JSON.stringify({ schema, settings }) !== saved;
  /* keys of a published version cannot change: written forms keep their data under them */
  const locked = useMemo(() => new Set(doc.published?.schema.fields.map((f) => f.key) ?? []), [doc.published]);

  const issues = useMemo(() => [...new Set([...checkFormDefinition(schema), ...checkFormSettings(settings, schema)])], [schema, settings]);
  const byField = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const i of issues) { const [path, code] = i.split(': '); const k = path!.split('.')[0]!; if (k !== 'definition' && k !== 'settings') m.set(k, [...(m.get(k) ?? []), issueText(code ?? '')]); }
    return m;
  }, [issues, issueText]);
  const general = issues.filter((i) => i.startsWith('definition') || i.startsWith('settings'));

  const save = async (quiet = false): Promise<number | null> => {
    setBusy('save');
    try {
      const r = await api<{ version: number; issues: string[] }>('PUT', `/forms/definitions/${doc.key}/draft`, { body: { schema, settings, expectedVersion: version } });
      setVersion(r.version); setSaved(JSON.stringify({ schema, settings })); setHasDraft(true);
      if (!quiet) toast(r.issues.length ? fill(t.builder.savedWithIssues, { n: fmt.num(r.issues.length) }) : t.builder.saved);
      return r.version;
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); return null; } finally { setBusy(null); }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (dirty && !busy) void save(); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const publish = async () => {
    const v = dirty || !hasDraft ? await save(true) : version;
    if (v === null) return;
    setBusy('publish');
    try {
      const r = await api<{ version: number; formVersion: number }>('POST', `/forms/definitions/${doc.key}/publish`, { body: { expectedVersion: v } });
      toast(fill(t.builder.publishedOk, { n: fmt.num(r.formVersion) })); clearFormCatalogue(); invalidate('form-definitions', 'form-catalogue'); reload();
    } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(null); }
  };
  const setStatus = async (status: 'active' | 'archived') => {
    setBusy('status');
    try { await api('PUT', `/forms/definitions/${doc.key}/status`, { body: { status, expectedVersion: version } }); toast(status === 'archived' ? t.builder.archivedOk : t.builder.restoredOk); clearFormCatalogue(); invalidate('form-definitions', 'form-catalogue'); reload(); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(null); }
  };
  const discard = async () => {
    setBusy('discard');
    try { await api('DELETE', `/forms/definitions/${doc.key}/draft?expectedVersion=${version}`); toast(t.builder.discarded); invalidate('form-definitions'); reload(); }
    catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); } finally { setBusy(null); }
  };

  const sel = schema.fields.find((f) => f.key === selected) ?? null;
  const add = (type: FieldType) => {
    const f = newField(type, schema.fields, t);
    const at = sel ? schema.fields.indexOf(sel) + 1 : schema.fields.length;
    const fields = [...schema.fields]; fields.splice(at, 0, f);
    setSchema({ ...schema, fields }); setSelected(f.key); setMode('build');
  };
  const canPublish = issues.length === 0 && (dirty || hasDraft || !doc.published);
  const state = doc.status === 'archived' ? t.builder.archived : doc.published ? fill(t.builder.liveV, { n: fmt.num(doc.published.version) }) : t.builder.draftOnly;

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title={loc(settings.name, lang) || t.builder.untitled} sub={<span className="inline-flex flex-wrap items-center gap-2">
        <span className="num font-semibold" dir="ltr">{settings.code}</span>
        <Badge tone={doc.status === 'archived' ? 'neutral' : doc.published ? 'success' : 'warning'}>{state}</Badge>
        {(hasDraft || dirty) && doc.published && <Badge tone="warning"><PenLine className="size-3" />{t.builder.draftPending}</Badge>}
        {dirty && <span className="text-xs text-warning">{t.forms.notSaved}</span>}
        {doc.submissions > 0 && <span className="text-xs">{fill(t.builder.usedN, { n: fmt.num(doc.submissions) })}</span>}
      </span>}>
        {doc.status === 'archived'
          ? <Button variant="secondary" disabled={!!busy} onClick={() => void setStatus('active')}><ArchiveRestore className="size-4" />{t.builder.restore}</Button>
          : <>
            {doc.published && <Button variant="ghost" disabled={!!busy} onClick={() => setConfirm('archive')}><Archive className="size-4" />{t.builder.archive}</Button>}
            {doc.published && hasDraft && !dirty && <Button variant="ghost" disabled={!!busy} onClick={() => setConfirm('discard')}><Trash2 className="size-4" />{t.builder.discard}</Button>}
            <Button variant="secondary" disabled={!dirty || !!busy} onClick={() => void save()}><Save className="size-4" />{busy === 'save' ? t.common.saving : t.builder.saveDraft}</Button>
            <Button variant="primary" disabled={!canPublish || !!busy} onClick={() => setConfirm('publish')}><Send className="size-4" />{busy === 'publish' ? t.common.saving : t.builder.publish}</Button>
          </>}
      </PageHeader>

      {issues.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <p className="font-medium">{fill(t.builder.issuesN, { n: fmt.num(issues.length) })}</p>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-fg-2">
              {[...byField].map(([k, v]) => <li key={k}><button type="button" className="hover:underline" onClick={() => { setSelected(k); navigate(`/forms/builder/${doc.key}`, { tab: 'fields' }, { replace: true }); setMode('build'); }}>
                <span dir="ltr">{k}</span>: {v.join(', ')}</button></li>)}
              {general.map((g) => <li key={g}>{issueText(g.split(': ')[1] ?? g)}{g.startsWith('settings') && <> — <button type="button" className="underline" onClick={() => navigate(`/forms/builder/${doc.key}`, { tab: 'settings' }, { replace: true })}>{t.builder.tabs.settings}</button></>}</li>)}
            </ul>
          </div>
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => navigate(`/forms/builder/${doc.key}`, { tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="fields">{t.builder.tabs.fields}</TabsTrigger>
          <TabsTrigger value="settings">{t.builder.tabs.settings}</TabsTrigger>
          {settings.approval && <TabsTrigger value="route">{t.builder.tabs.route}</TabsTrigger>}
          <TabsTrigger value="versions">{t.builder.tabs.versions}</TabsTrigger>
        </TabsList>
        <div className="pt-3">
          <TabsContent value="fields">
            <div className="mb-3 flex items-center gap-2">
              <Segmented ariaLabel={t.builder.mode} value={mode} onChange={setMode} options={[{ value: 'build', label: <span className="inline-flex items-center gap-1.5"><Hammer className="size-3.5" />{t.builder.build}</span> }, { value: 'preview', label: <span className="inline-flex items-center gap-1.5"><Eye className="size-3.5" />{t.builder.preview}</span> }]} />
              <span className="text-xs text-fg-2">{mode === 'preview' ? t.builder.previewHelp : t.builder.buildHelp}</span>
            </div>
            {mode === 'preview' ? <Preview schema={schema} /> : (
              <div className="grid gap-3 lg:grid-cols-[190px_minmax(0,1fr)_360px]">
                <Panel className="h-fit lg:sticky lg:top-16"><Palette onAdd={add} /></Panel>
                <div className="min-w-0"><Canvas def={schema} selected={selected} onSelect={setSelected} onChange={setSchema} issues={byField} locked={locked} /></div>
                <Panel title={sel ? (t.builder.types as Record<string, string>)[sel.type] : t.builder.props} className="h-fit lg:sticky lg:top-16">
                  {sel ? <FieldProps key={sel.key} field={sel} siblings={schema.fields} keyLocked={locked.has(sel.key)}
                    onChange={(f) => { setSchema({ ...schema, fields: schema.fields.map((x) => (x.key === sel.key ? f : x)) }); if (f.key !== sel.key) setSelected(f.key); }} />
                    : <p className="text-sm text-fg-2">{t.builder.pickField}</p>}
                </Panel>
              </div>
            )}
          </TabsContent>
          <TabsContent value="settings"><SettingsPanel settings={settings} schema={schema} onChange={setSettings} /></TabsContent>
          {settings.approval && <TabsContent value="route">
            {!doc.published ? <Alert tone="info">{t.builder.routeAfterPublish}</Alert> : (
              <RouteEditor requestType={doc.requestType} title={loc(settings.name, lang)} embedded
                personFields={schema.fields.filter((f) => f.type === 'person').map((f) => ({ key: f.key, label: loc(f.label, lang) || f.key }))} />
            )}
          </TabsContent>}
          <TabsContent value="versions">
            <Panel flush>
              {doc.versions.length === 0 ? <EmptyState title={t.builder.noVersions} /> : (
                <ul className="divide-y divide-line text-sm">
                  {doc.versions.map((v) => (
                    <li key={v.version} className="flex items-center gap-3 px-3 py-2">
                      <span className="num font-semibold">v{v.version}</span>
                      {v.version === doc.published?.version && <Badge tone="success">{t.builder.current}</Badge>}
                      <span className="ms-auto text-xs text-fg-2">{fmt.dateTime(v.publishedAt)}{v.publishedBy && `${fmt.sep}${v.publishedBy}`}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="border-t border-line p-3 text-xs text-fg-2"><Lock className="me-1 inline size-3" />{t.builder.versionsHelp}</p>
            </Panel>
          </TabsContent>
        </div>
      </Tabs>

      <ConfirmDialog open={confirm === 'publish'} onOpenChange={(o) => setConfirm(o ? 'publish' : null)} title={t.builder.publishConfirm}
        body={doc.published ? fill(t.builder.publishNext, { n: fmt.num(doc.published.version + 1) }) : t.builder.publishFirst} confirmLabel={t.builder.publish} onConfirm={publish} />
      <ConfirmDialog open={confirm === 'archive'} onOpenChange={(o) => setConfirm(o ? 'archive' : null)} title={t.builder.archiveConfirm} body={t.builder.archiveBody} confirmLabel={t.builder.archive} onConfirm={() => setStatus('archived')} />
      <ConfirmDialog open={confirm === 'discard'} onOpenChange={(o) => setConfirm(o ? 'discard' : null)} title={t.builder.discardConfirm} confirmLabel={t.builder.discard} danger onConfirm={discard} />
    </div>
  );
}

/* the form as people will fill it in, with the live checks of the engine */
function Preview({ schema }: { schema: FormDefinition }) {
  const { t, fmt } = useT();
  const people = usePeopleList();
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [checked, setChecked] = useState(false);
  const { errors } = useMemo(() => prepareForm(schema, values), [schema, values]);
  const errMap = useMemo(() => Object.fromEntries((checked ? errors : []).map((e) => [e.path, (t.forms.err as Record<string, string>)[e.code] ?? e.code])), [errors, checked, t]);
  const ctx: RenderCtx = { people: people.data?.items ?? [], activities: [], currency: '' };
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
      <Panel><FormFields def={schema} values={values} onChange={setValues} errors={errMap} ctx={ctx} /></Panel>
      <Panel title={t.builder.tryIt} className="h-fit">
        <p className="text-sm text-fg-2">{t.builder.tryHelp}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={() => setChecked(true)}>{t.builder.check}</Button>
          <Button size="sm" variant="ghost" onClick={() => { setValues({}); setChecked(false); }}>{t.builder.clear}</Button>
        </div>
        {checked && <p className={cn('mt-3 text-sm', errors.length ? 'text-danger' : 'text-success')}>{errors.length ? fill(t.forms.fixErrors, { n: fmt.num(errors.length) }) : t.builder.allGood}</p>}
      </Panel>
    </div>
  );
}

function SettingsPanel({ settings, schema, onChange }: { settings: CustomFormSettings; schema: FormDefinition; onChange: (s: CustomFormSettings) => void }) {
  const { t, lang } = useT();
  const { ready } = useReady();
  const set = (p: Partial<CustomFormSettings>) => onChange({ ...settings, ...p });
  const titleable = schema.fields.filter((f) => f.type !== 'section' && f.type !== 'table');
  const L3 = ({ label, value, onChange: on }: { label: string; value: Localized | null | undefined; onChange: (v: Localized) => void }) => {
    const v = value ?? { fa: '', en: '', fr: '' };
    return (
      <fieldset className="flex flex-col gap-1.5"><legend className="pb-1 text-sm font-medium">{label}</legend>
        {(['fa', 'en', 'fr'] as const).map((l) => <label key={l} className="flex items-center gap-2"><span className="w-6 text-2xs uppercase text-fg-3">{l}</span>
          <input value={v[l]} dir={l === 'fa' ? 'rtl' : 'ltr'} maxLength={200} onChange={(e) => on({ ...v, [l]: e.target.value })} className="h-ctl w-full rounded-lg border border-line-input bg-surface px-2 text-sm" /></label>)}
      </fieldset>
    );
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={t.builder.identity}>
        <div className="flex flex-col gap-4">
          {L3({ label: t.builder.name, value: settings.name, onChange: (name) => set({ name }) })}
          <TextField label={t.builder.code} value={settings.code} dir="ltr" maxLength={6} onChange={(v) => set({ code: v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) })} hint={t.builder.codeHelp} />
          {L3({ label: t.builder.description, value: settings.description ?? null, onChange: (description) => set({ description }) })}
          {L3({ label: t.builder.requester, value: settings.requester, onChange: (requester) => set({ requester }) })}
        </div>
      </Panel>
      <div className="flex flex-col gap-4">
        <Panel title={t.builder.behaviour}>
          <div className="flex flex-col gap-4">
            <Field label={t.builder.group}>{() => <Segmented ariaLabel={t.builder.group} value={settings.group} onChange={(group) => set({ group })} options={[{ value: 'internal', label: t.forms.groups.internal }, { value: 'client', label: t.forms.groups.client }]} />}</Field>
            <Field label={t.builder.scope} hint={settings.scope === 'project' ? t.builder.scopeProject : t.builder.scopeEither}>{() => <Segmented ariaLabel={t.builder.scope} value={settings.scope} onChange={(scope) => set({ scope })} options={[{ value: 'project', label: t.builder.scopes.project }, { value: 'either', label: t.builder.scopes.either }]} />}</Field>
            <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={settings.approval} onCheckedChange={(v) => set({ approval: v === true })} />
              <span><span className="font-medium">{t.builder.approval}</span><span className="block text-xs text-fg-2">{settings.approval ? t.builder.approvalOn : t.builder.approvalOff}</span></span></label>
            <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={settings.personnel} onCheckedChange={(v) => set({ personnel: v === true })} />
              <span><span className="inline-flex items-center gap-1 font-medium"><Lock className="size-3.5" />{t.builder.personnel}</span><span className="block text-xs text-fg-2">{t.builder.personnelHelp}</span></span></label>
          </div>
        </Panel>
        <Panel title={t.builder.titleFields}>
          <p className="mb-2 text-xs text-fg-2">{t.builder.titleHelp}</p>
          <div className="flex flex-col gap-1.5">
            {titleable.map((f) => (
              <label key={f.key} className="flex items-center gap-2 text-sm">
                <Checkbox checked={settings.titleFields.includes(f.key)} disabled={!settings.titleFields.includes(f.key) && settings.titleFields.length >= 3}
                  onCheckedChange={(v) => set({ titleFields: v === true ? [...settings.titleFields, f.key] : settings.titleFields.filter((k) => k !== f.key) })} />
                {loc(f.label, lang) || f.key}
              </label>
            ))}
            {!titleable.length && <p className="text-sm text-fg-3">{t.builder.noTitleable}</p>}
          </div>
        </Panel>
        {!ready.access.permissions.includes('workflow.definition.manage') && settings.approval && <Alert tone="info">{t.builder.routeNeedsAdmin}</Alert>}
      </div>
    </div>
  );
}

export const BuilderIcon = FilePlus2;
