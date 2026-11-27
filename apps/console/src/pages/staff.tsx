/* Console staff (owners only): invite with an e-mailed setup link, send a new link (forgotten password or lost phone:
   the old authenticator stops working when the link is used), change role, disable. The console keeps at least one
   active owner. */
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { useStaff } from '@/lib/session';
import type { Role, StaffRow } from '@/lib/types';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Shell } from '@/shell';
import { Loaded, PageHeader, ReasonDialog, StatusBadge, Table } from './common';

const ROLES: Role[] = ['owner', 'operator', 'viewer'];

export function StaffPage() {
  const { t, fmt } = useT();
  const { staff: me } = useStaff();
  const toast = useToast();
  const r = useResource((signal) => api<{ items: StaffRow[] }>('GET', '/console/staff', { signal }), [], ['staff']);
  const [invite, setInvite] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('operator');
  const [edit, setEdit] = useState<{ s: StaffRow; role: Role; status: 'active' | 'disabled' } | null>(null);
  const [link, setLink] = useState<StaffRow | null>(null);
  return (
    <Shell crumbs={[{ label: t.nav.staff }]} actions={<Button variant="primary" size="sm" onClick={() => { setEmail(''); setName(''); setRole('operator'); setInvite(true); }}><Plus className="size-4" />{t.staff.invite}</Button>}>
      <PageHeader title={t.nav.staff} sub={t.staff.sub} />
      <Loaded r={r}>{(d) => (
        <Table head={[t.staff.name, t.staff.role, t.staff.twoStep, t.staff.lastSignIn, t.staff.status, '']}>
          {d.items.map((s) => (
            <tr key={s.id}>
              <td className="px-3 py-2.5"><span className="font-medium">{s.displayName}</span>{s.id === me.id && <Badge className="ms-2">{t.staff.you}</Badge>}<span className="block text-xs text-fg-2" dir="ltr">{s.email}</span></td>
              <td className="px-3 py-2.5">{t.roles[s.role]}</td>
              <td className="px-3 py-2.5">{s.mfaEnrolled ? <Badge tone="success">{t.staff.on}</Badge> : <Badge tone="warning">{t.staff.pending}</Badge>}</td>
              <td className="px-3 py-2.5 text-fg-2">{s.lastSignInAt ? fmt.ago(s.lastSignInAt) : '—'}</td>
              <td className="px-3 py-2.5"><StatusBadge status={s.status} /></td>
              <td className="px-3 py-2.5 text-end">
                <Button size="xs" variant="ghost" onClick={() => setLink(s)} disabled={s.status !== 'active'}>{t.staff.newLink}</Button>
                <Button size="xs" variant="ghost" onClick={() => setEdit({ s, role: s.role, status: s.status })}>{t.common.edit}</Button>
              </td>
            </tr>
          ))}
        </Table>
      )}</Loaded>
      <Panel className="mt-4"><p className="text-sm text-fg-2">{t.staff.rolesHelp}</p></Panel>
      <FormDialog open={invite} onOpenChange={setInvite} title={t.staff.invite} description={t.staff.inviteSub} submitLabel={t.staff.send}
        canSubmit={/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && name.trim().length > 0}
        onSubmit={async () => { await api('POST', '/console/staff', { body: { email: email.trim(), name: name.trim(), role } }); invalidate('staff'); toast(t.staff.sent); }}>
        <TextField label={t.staff.name} value={name} onChange={setName} />
        <TextField label={t.staff.email} type="email" value={email} onChange={setEmail} dir="ltr" />
        <SelectField label={t.staff.role} value={role} onChange={(v) => setRole(v as Role)} options={ROLES.map((x) => ({ value: x, label: t.roles[x] }))} />
      </FormDialog>
      <FormDialog open={link !== null} onOpenChange={(o) => !o && setLink(null)} title={t.staff.newLink} description={t.staff.newLinkSub} submitLabel={t.staff.send}
        onSubmit={async () => { await api('POST', `/console/staff/${link!.id}/setup-link`); toast(t.staff.sent); }}>
        <p className="text-sm">{link?.displayName} · <span dir="ltr">{link?.email}</span></p>
      </FormDialog>
      <ReasonDialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} title={edit?.s.displayName ?? ''} submitLabel={t.common.save}
        onSubmit={async (reason) => {
          await api('PUT', `/console/staff/${edit!.s.id}`, { body: { ...(edit!.role !== edit!.s.role ? { role: edit!.role } : {}), ...(edit!.status !== edit!.s.status ? { status: edit!.status } : {}), reason } });
          invalidate('staff'); toast(t.common.saved);
        }}>
        {edit && <>
          <SelectField label={t.staff.role} value={edit.role} onChange={(v) => setEdit({ ...edit, role: v as Role })} options={ROLES.map((x) => ({ value: x, label: t.roles[x] }))} />
          <SelectField label={t.staff.status} value={edit.status} onChange={(v) => setEdit({ ...edit, status: v as 'active' | 'disabled' })} options={[{ value: 'active', label: t.status.active }, { value: 'disabled', label: t.status.disabled }]} />
        </>}
      </ReasonDialog>
    </Shell>
  );
}
