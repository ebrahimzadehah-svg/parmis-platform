import { useState } from 'react';
import { FileSpreadsheet, UserRoundPlus } from 'lucide-react';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { useHrNav } from '@/lib/hr-nav';
import { Loaded, PageHeader } from '../common';
import { usePeopleList } from '../forms/fields';
import { ImportDialog, openPersonnel } from './personnel';

interface Employee {
  id: string; ref: string; userId: string | null; fullName: string; staffCode: string | null; hireDate: string | null; endDate: string | null; position: string | null;
  managerUserId: string | null; status: 'active' | 'ended'; version: number;
}

/* Employee records (ADR-057, H-0): every employee of the company, with a user account or without one. HR adds the
   people without an account (site workers) so their leave can be entered for them and approved by their manager. The
   manager of an employee with an account is the one set on their membership. */
export function EmployeesPage() {
  const { t, fmt } = useT();
  const E = t.employees;
  const moduleNav = useHrNav();
  const r = useResource((signal) => api<{ items: Employee[]; canManage: boolean }>('GET', '/staff/employees', { signal }), [], ['employees', 'members']);
  const people = usePeopleList();
  const [editing, setEditing] = useState<Employee | 'new' | null>(null);
  const [ending, setEnding] = useState<Employee | null>(null);
  const [importing, setImporting] = useState(false);
  /* F-070: who lacks a required document (or whose copy expired) */
  const check = useResource((signal) => api<{ items: { employeeId: string; missing: { key: string }[] }[] }>('GET', '/staff/personnel/checklist', { signal }), [], ['employees']);
  const lacks = new Map((check.data?.items ?? []).map((x) => [x.employeeId, x.missing.length]));
  const nameOf = (u: string | null) => (u ? people.data?.items.find((p) => p.userId === u)?.displayName ?? '—' : '—');
  return (
    <Shell crumbs={moduleNav ? [{ label: t.hr.title, path: '/hr' }, { label: E.title }] : [{ label: E.title }]} moduleNav={moduleNav}>
      <Loaded r={r}>{(d) => (
        <>
          <PageHeader title={E.title} sub={E.sub}>
            {d.canManage && <Button variant="secondary" onClick={() => setImporting(true)} data-import-employees><FileSpreadsheet className="size-4" />{t.personnel.import}</Button>}
            {d.canManage && <Button variant="primary" onClick={() => setEditing('new')} data-add-employee><UserRoundPlus className="size-4" />{E.add}</Button>}
          </PageHeader>
          <Panel title={E.title} flush>
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[860px] text-sm" data-employees>
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium">
                  <th>{E.name}</th><th>{E.code}</th><th>{E.position}</th><th>{E.hired}</th><th>{E.account}</th><th>{E.manager}</th><th>{E.status}</th><th />
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {d.items.map((e) => (
                    <tr key={e.id} className="[&>td]:px-3 [&>td]:py-2" data-employee={e.fullName}>
                      <td className="font-medium"><button type="button" className="text-start hover:underline" onClick={() => openPersonnel(e.id)} data-open-file>{e.fullName}</button>{(lacks.get(e.id) ?? 0) > 0 && <span className="ms-2" data-docs-missing><Badge tone="warning">{t.personnel.docsMissing}</Badge></span>}</td><td className="num" dir="ltr">{e.staffCode ?? '—'}</td><td>{e.position ?? '—'}</td>
                      <td className="num">{e.hireDate ? fmt.date(e.hireDate) : '—'}</td>
                      <td>{e.userId ? <Badge tone="info">{E.hasAccount}</Badge> : <Badge tone="neutral">{E.noAccount}</Badge>}</td>
                      <td>{nameOf(e.managerUserId)}</td>
                      <td><Badge tone={e.status === 'active' ? 'success' : 'neutral'}>{E.statuses[e.status]}{e.endDate ? `${fmt.sep}${fmt.date(e.endDate)}` : ''}</Badge></td>
                      <td className="text-end"><span className="inline-flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => openPersonnel(e.id)}>{t.personnel.open}</Button>
                        {d.canManage && e.status === 'active' && <>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(e)}>{E.edit}</Button>
                        {!e.userId && <Button size="sm" variant="ghost" onClick={() => setEnding(e)}>{E.end}</Button>}
                      </>}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          {editing && <EmployeeDialog e={editing === 'new' ? null : editing} people={(people.data?.items ?? []).filter((p) => !p.userId.startsWith('emp:'))} onClose={() => setEditing(null)} />}
          {ending && <EndDialog e={ending} onClose={() => setEnding(null)} />}
          {importing && <ImportDialog onClose={() => setImporting(false)} />}
        </>
      )}</Loaded>
    </Shell>
  );
}

function EmployeeDialog({ e, people, onClose }: { e: Employee | null; people: { userId: string; displayName: string | null }[]; onClose: () => void }) {
  const { t } = useT();
  const E = t.employees;
  const toast = useToast();
  const [f, setF] = useState({ fullName: e?.fullName ?? '', staffCode: e?.staffCode ?? '', position: e?.position ?? '', hireDate: e?.hireDate ?? '', managerUserId: e?.managerUserId ?? '' });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const body = { fullName: f.fullName, staffCode: f.staffCode || null, position: f.position || null, hireDate: f.hireDate || null, managerUserId: f.managerUserId || null };
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={e ? E.edit : E.add} description={e ? undefined : E.addHint} submitLabel={t.common.save} canSubmit={f.fullName.trim().length >= 2}
      onSubmit={async () => {
        if (e) await api('PUT', `/staff/employees/${e.id}`, { body: { ...body, expectedVersion: e.version } });
        else await api('POST', '/staff/employees', { body });
        invalidate('employees', 'members'); toast(t.common.saved); onClose();
      }}>
      {!e?.userId && <TextField label={E.name} value={f.fullName} onChange={set('fullName')} required />}
      <TextField label={E.code} value={f.staffCode} onChange={set('staffCode')} optional dir="ltr" />
      <TextField label={E.position} value={f.position} onChange={set('position')} optional />
      <TextField label={E.hired} type="date" value={f.hireDate} onChange={set('hireDate')} optional />
      <SelectField label={E.manager} value={f.managerUserId} onChange={set('managerUserId')} optional
        options={[{ value: '', label: E.noManager }, ...people.filter((p) => p.userId !== e?.userId).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId.slice(0, 8) }))]} />
    </FormDialog>
  );
}

function EndDialog({ e, onClose }: { e: Employee; onClose: () => void }) {
  const { t } = useT();
  const E = t.employees;
  const toast = useToast();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${E.end} · ${e.fullName}`} description={E.endHint} submitLabel={E.end} canSubmit={!!date}
      onSubmit={async () => { await api('POST', `/staff/employees/${e.id}/end`, { body: { endDate: date } }); invalidate('employees'); toast(t.common.saved); onClose(); }}>
      <TextField label={E.endDate} type="date" value={date} onChange={setDate} />
    </FormDialog>
  );
}
