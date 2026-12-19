/* F-070: an employee's personnel file: the legacy staff bank's fields (checked: national id check digit, IBAN, mobile,
   birth date), the checklist of required documents with each copy (upload, expiry, download), and their personnel code
   on each project. And the import of a staff list from Excel or CSV, read in the browser and previewed by the server
   before anything is written. Personal data: shown with the employees right, changed with the manage right. */
import { useState } from 'react';
import { CheckCircle2, CircleAlert, Download, FileUp, IdCard, Trash2, Upload } from 'lucide-react';
import { parseCsv, readXlsx } from '@pax/domain';
import { Badge, Button, CaseHero, HeroFact, Panel, cn } from '@pax/ui';
import { api, API_BASE } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { uploadFile, ACCEPT } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { useHrNav } from '@/lib/hr-nav';
import { Field, FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';

type L3 = Record<string, string>;
interface Profile {
  firstName: string | null; lastName: string | null; fatherName: string | null; nationalId: string | null; idNumber: string | null; birthDate: string | null; birthPlace: string | null; issuePlace: string | null;
  gender: 'male' | 'female' | null; marital: 'single' | 'married' | null; children: number | null; insuranceNo: string | null; insured720: boolean | null; education: string | null; mobile: string | null; phone: string | null;
  address: string | null; emergencyContact: string | null; iban: string | null; military: string | null; nationality: string | null;
}
interface FileView {
  employee: { id: string; fullName: string; staffCode: string | null; hireDate: string | null; endDate: string | null; position: string | null; status: string };
  profile: Profile; issues: string[]; docTypes: { key: string; label: L3; required: boolean; expires: boolean }[];
  docs: { id: string; typeKey: string; fileName: string | null; size: number | null; validUntil: string | null; note: string | null; at: string }[];
  missing: { key: string; why: 'missing' | 'expired' }[]; codes: { projectId: string; projectCode: string; projectName: string; code: string }[]; projects: { id: string; code: string; name: string }[]; canManage: boolean;
}

export function PersonnelPage({ id }: { id: string }) {
  const { t, fmt, lang } = useT();
  const P = t.personnel;
  const moduleNav = useHrNav();
  const r = useResource((signal) => api<FileView>('GET', `/staff/personnel/${id}`, { signal }), [id], ['employees']);
  return (
    <Shell crumbs={[{ label: t.hr.title, path: '/hr' }, { label: t.employees.title, path: '/employees' }, { label: P.file }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => (
        <div data-personnel={d.employee.id}>
          <CaseHero reference={d.employee.staffCode ?? '—'} kicker={P.file} title={d.employee.fullName} tone={d.missing.length ? 'warning' : 'accent'}
            chips={<>{d.missing.length ? <Badge tone="warning" icon={<CircleAlert />}>{fill(P.missingCount, { n: fmt.num(d.missing.length) })}</Badge> : <Badge tone="success" icon={<CheckCircle2 />}>{P.complete}</Badge>}</>}
            facts={<>
              <HeroFact label={t.employees.position}>{d.employee.position ?? '—'}</HeroFact>
              <HeroFact label={t.employees.hired}>{d.employee.hireDate ? fmt.date(d.employee.hireDate) : '—'}</HeroFact>
              <HeroFact label={P.f.nationalId}><span dir="ltr">{d.profile.nationalId ?? '—'}</span></HeroFact>
              <HeroFact label={P.f.insuranceNo}><span dir="ltr">{d.profile.insuranceNo ?? '—'}</span></HeroFact>
            </>} />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
            <ProfilePanel d={d} />
            <div className="grid content-start gap-4">
              <DocsPanel d={d} lang={lang} />
              <CodesPanel d={d} />
            </div>
          </div>
        </div>
      )}</Loaded>
    </Shell>
  );
}

const FIELDS: (keyof Profile)[] = ['firstName', 'lastName', 'fatherName', 'nationalId', 'idNumber', 'birthDate', 'birthPlace', 'issuePlace', 'insuranceNo', 'mobile', 'phone', 'education', 'iban', 'military', 'nationality', 'emergencyContact', 'address'];
function ProfilePanel({ d }: { d: FileView }) {
  const { t } = useT();
  const P = t.personnel;
  const toast = useToast();
  const [f, setF] = useState<Profile>(d.profile);
  const [err, setErr] = useState<string | null>(null);
  const str = (k: keyof Profile) => (f[k] === null || f[k] === undefined ? '' : String(f[k]));
  const set = (k: keyof Profile, v: unknown) => setF((x) => ({ ...x, [k]: v === '' ? null : v }));
  const latin = (s: string) => s.replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
  const save = async () => {
    setErr(null);
    const body = { ...f, nationalId: f.nationalId ? latin(f.nationalId).replace(/\D/g, '') : null, insuranceNo: f.insuranceNo ? latin(f.insuranceNo).replace(/\D/g, '') : null, iban: f.iban ? latin(f.iban).replace(/\s/g, '').toUpperCase() : null, mobile: f.mobile ? latin(f.mobile) : null };
    try { await api('PUT', `/staff/personnel/${d.employee.id}/profile`, { body }); invalidate('employees'); toast(t.common.saved); }
    catch (e) { setErr(errorText(t, e)); }
  };
  return (
    <Panel title={P.profile} icon={<IdCard className="size-4" />} kind="people" actions={d.canManage ? <Button size="sm" variant="primary" onClick={() => void save()} data-save-profile>{t.common.save}</Button> : undefined}>
      {d.issues.length > 0 && <ul className="mb-3 rounded-lg border border-warning/50 bg-warning-soft px-3 py-2 text-sm text-warning" data-profile-issues>{d.issues.map((i) => <li key={i}>{(P.issues as L3)[i] ?? i}</li>)}</ul>}
      {err && <p className="mb-3 text-sm text-danger" role="alert" data-profile-error>{err}</p>}
      <fieldset disabled={!d.canManage} className="grid gap-3 sm:grid-cols-2" data-profile-form>
        {FIELDS.map((k) => <TextField key={k} label={(P.f as L3)[k] ?? k} value={str(k)} onChange={(v) => set(k, v)} type={k === 'birthDate' ? 'date' : 'text'}
          dir={['nationalId', 'idNumber', 'insuranceNo', 'mobile', 'phone', 'iban'].includes(k) ? 'ltr' : undefined} optional />)}
        <SelectField label={P.f.gender} value={str('gender')} onChange={(v) => set('gender', v)} options={[{ value: '', label: '—' }, { value: 'male', label: P.gender.male }, { value: 'female', label: P.gender.female }]} />
        <SelectField label={P.f.marital} value={str('marital')} onChange={(v) => set('marital', v)} options={[{ value: '', label: '—' }, { value: 'single', label: P.marital.single }, { value: 'married', label: P.marital.married }]} />
        <TextField label={P.f.children} value={str('children')} onChange={(v) => set('children', v === '' ? null : Number(latin(v).replace(/\D/g, '')))} inputMode="numeric" dir="ltr" optional />
        <Field label={P.f.insured720}>{(fid) => <input id={fid} type="checkbox" checked={!!f.insured720} onChange={(e) => set('insured720', e.target.checked)} className="size-5" />}</Field>
      </fieldset>
    </Panel>
  );
}

function DocsPanel({ d, lang }: { d: FileView; lang: string }) {
  const { t, fmt } = useT();
  const P = t.personnel;
  const toast = useToast();
  const [adding, setAdding] = useState<string | null>(null);
  const label = (k: string) => d.docTypes.find((x) => x.key === k)?.label[lang] ?? k;
  const missing = new Map(d.missing.map((m) => [m.key, m.why]));
  return (
    <Panel title={P.docs} icon={<FileUp className="size-4" />} kind="docs" flush>
      <ul className="divide-y divide-line" data-docs>{d.docTypes.map((ty) => {
        const mine = d.docs.filter((x) => x.typeKey === ty.key);
        const why = missing.get(ty.key);
        return (
          <li key={ty.key} className="px-4 py-2.5" data-doc-type={ty.key} data-state={why ?? (mine.length ? 'ok' : 'optional')}>
            <div className="flex items-center gap-2">
              <span className={cn('grid size-5 place-items-center rounded-full', why ? 'bg-warning-soft text-warning' : mine.length ? 'bg-success text-white' : 'border-2 border-line-strong')}>{why ? <CircleAlert className="size-3.5" /> : mine.length ? <CheckCircle2 className="size-3.5" /> : null}</span>
              <span className="flex-1 text-sm font-semibold">{ty.label[lang] ?? ty.key}{ty.required && <span className="ms-1 text-2xs font-normal text-fg-3">{P.required}</span>}</span>
              {why && <Badge tone="warning">{(P.why as L3)[why]}</Badge>}
              {d.canManage && <Button size="sm" variant="ghost" onClick={() => setAdding(ty.key)} data-add-doc={ty.key}><Upload className="size-3.5" />{P.upload}</Button>}
            </div>
            {mine.length > 0 && <ul className="mt-1 flex flex-col gap-1 ps-7">{mine.map((x) => (
              <li key={x.id} className="flex items-center gap-2 text-xs text-fg-2" data-doc={x.id}>
                <a className="truncate hover:underline" href={`${API_BASE}/staff/personnel/${d.employee.id}/docs/${x.id}/file`} data-download-doc><Download className="me-1 inline size-3" />{x.fileName ?? label(x.typeKey)}</a>
                {x.validUntil && <span>{fill(P.until, { d: fmt.date(x.validUntil) })}</span>}
                {d.canManage && <button type="button" className="ms-auto text-fg-3 hover:text-danger" aria-label={P.remove} onClick={() => void api('DELETE', `/staff/personnel/${d.employee.id}/docs/${x.id}`).then(() => invalidate('employees')).catch((e) => toast(errorText(t, e), 'danger'))}><Trash2 className="size-3.5" /></button>}
              </li>))}</ul>}
          </li>);
      })}</ul>
      {adding && <DocDialog employeeId={d.employee.id} type={d.docTypes.find((x) => x.key === adding)!} title={label(adding)} onClose={() => setAdding(null)} />}
    </Panel>
  );
}

function DocDialog({ employeeId, type, title, onClose }: { employeeId: string; type: { key: string; expires: boolean }; title: string; onClose: () => void }) {
  const { t } = useT();
  const P = t.personnel;
  const [file, setFile] = useState<File | null>(null);
  const [until, setUntil] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${P.upload}: ${title}`} submitLabel={P.upload} canSubmit={!!file && (!type.expires || /^\d{4}-\d{2}-\d{2}$/.test(until))}
      onSubmit={async () => { const up = await uploadFile(file!); await api('POST', `/staff/personnel/${employeeId}/docs`, { body: { typeKey: type.key, fileId: up.id, validUntil: type.expires ? until : null, note: null } }); invalidate('employees'); }}>
      <Field label={P.choose}>{(fid) => <input id={fid} type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-doc-file />}</Field>
      {type.expires && <TextField label={P.validUntil} value={until} onChange={setUntil} type="date" required />}
    </FormDialog>
  );
}

function CodesPanel({ d }: { d: FileView }) {
  const { t } = useT();
  const P = t.personnel;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ projectId: d.projects[0]?.id ?? '', code: '' });
  return (
    <Panel title={P.codes} icon={<IdCard className="size-4" />} kind="work" actions={d.canManage && d.projects.length ? <Button size="sm" variant="secondary" onClick={() => setOpen(true)} data-add-code>{P.addCode}</Button> : undefined}>
      {d.codes.length === 0 ? <p className="text-sm text-fg-2">{P.noCodes}</p> : (
        <ul className="divide-y divide-line text-sm" data-codes>{d.codes.map((c) => <li key={c.projectId} className="flex justify-between py-1.5" data-code={c.projectCode}><span>{c.projectCode} · {c.projectName}</span><span className="num font-semibold" dir="ltr">{c.code}</span></li>)}</ul>
      )}
      <FormDialog open={open} onOpenChange={setOpen} title={P.addCode} description={P.codeHint} submitLabel={t.common.save} canSubmit={!!f.projectId && f.code.trim().length > 0}
        onSubmit={async () => { await api('PUT', `/staff/personnel/${d.employee.id}/project-codes`, { body: { projectId: f.projectId, code: f.code.trim() } }); invalidate('employees'); }}>
        <SelectField label={P.project} value={f.projectId} onChange={(v) => setF({ ...f, projectId: v })} options={d.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
        <TextField label={P.code} value={f.code} onChange={(v) => setF({ ...f, code: v })} dir="ltr" required />
      </FormDialog>
    </Panel>
  );
}

/* the import of a staff list: the file is read here (Excel or CSV), the server checks and previews, then writes */
interface ImportPlan { summary: { new: number; update: number; error: number }; rows: { line: number; fullName: string; action: 'new' | 'update' | 'error'; issues: string[] }[]; committed: boolean }
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { t, fmt } = useT();
  const P = t.personnel;
  const [rows, setRows] = useState<string[][] | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const read = async (file: File) => {
    setErr(null); setPlan(null);
    try {
      const data = /\.csv$/i.test(file.name) ? parseCsv(await file.text()) : (await readXlsx(await file.arrayBuffer())).rows;
      const clean = data.filter((r) => r.some((c) => String(c ?? '').trim())).map((r) => r.map((c) => String(c ?? '').slice(0, 500)));
      setRows(clean);
      setPlan(await api<ImportPlan>('POST', '/staff/personnel/import', { body: { rows: clean.slice(0, 2001), commit: false } }));
    } catch (e) { setErr(errorText(t, e)); }
  };
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={P.import} description={P.importHint} submitLabel={plan ? fill(P.importDo, { n: fmt.num(plan.summary.new + plan.summary.update) }) : P.import}
      canSubmit={!!plan && plan.summary.new + plan.summary.update > 0}
      onSubmit={async () => { await api('POST', '/staff/personnel/import', { body: { rows: rows!.slice(0, 2001), commit: true } }); invalidate('employees'); }}>
      <Field label={P.chooseList}>{(fid) => <input id={fid} type="file" accept=".xlsx,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); }} data-import-file />}</Field>
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      {plan && <div data-import-plan>
        <p className="mb-2 text-sm" data-import-summary>{fill(P.importSummary, { a: fmt.num(plan.summary.new), u: fmt.num(plan.summary.update), e: fmt.num(plan.summary.error) })}</p>
        <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-lg border border-line text-xs">{plan.rows.map((r) => (
          <li key={r.line} className="flex items-center gap-2 px-2 py-1" data-import-row={r.line} data-action={r.action}>
            <span className="num w-8 text-fg-3">{fmt.num(r.line)}</span><span className="flex-1">{r.fullName}</span>
            <Badge tone={r.action === 'error' ? 'danger' : r.action === 'update' ? 'info' : 'success'}>{(P.act as L3)[r.action]}</Badge>
            {r.issues.length > 0 && <span className="text-danger">{r.issues.map((i) => (P.issues as L3)[i.split(':')[0]!] ?? (P.issues as L3)[i] ?? i).join('، ')}</span>}
          </li>))}</ul>
      </div>}
    </FormDialog>
  );
}

export const openPersonnel = (id: string) => navigate(`/employees/${id}`);
