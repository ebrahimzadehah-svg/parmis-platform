import { useState } from 'react';
import { Clock3, PieChart, Plus, Repeat, UserCog } from 'lucide-react';
import { Badge, Button, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { PeriodPicker } from '@/lib/period';
import { FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';

interface Shift { id: string; code: string; name: string; start: string; end: string; breakMinutes: number; active: boolean; version: number }
interface Asg { ref: string; from: string; shiftId: string | null; shiftCode: string | null; projectId: string | null; projectCode: string | null; costCenter: string | null }
interface People { people: { ref: string; name: string; current: Asg | null; history: Asg[] }[]; projects: { id: string; code: string }[] }
interface Alloc { month: string; items: { ref: string; name: string; planned: number; actual: number; lines: { key: string; label: string; hours: number }[] }[] }

const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
/* planned hours of a shift, as the server computes them (a night shift ends the next day) */
const hoursOf = (s: { start: string; end: string; breakMinutes: number }) => {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let span = m(s.end) - m(s.start); if (span <= 0) span += 1440;
  return Math.round(((span - s.breakMinutes) / 60) * 100) / 100;
};

/* Shifts and assignments (ADR-063, H-2b part 4): HR defines the company's shifts and gives each person an assignment
   (shift, project or cost centre) from an effective date; earlier ones stay as history */
export function ShiftsPanel() {
  const { t, fmt } = useT();
  const S = t.attendance.shifts;
  const shifts = useResource((signal) => api<{ items: Shift[]; canManage: boolean }>('GET', '/hr/shifts', { signal }), [], ['attendance']);
  const [on, setOn] = useState(today());
  const people = useResource((signal) => api<People>('GET', `/hr/assignments?on=${on}`, { signal }), [on], ['attendance']);
  const [editShift, setEditShift] = useState<Shift | 'new' | null>(null);
  const [editAsg, setEditAsg] = useState<{ ref: string; name: string; current: Asg | null } | null>(null);
  return (
    <div className="space-y-4">
      <Panel title={S.shifts} icon={<Clock3 className="size-4" />} flush actions={<Button size="sm" variant="secondary" onClick={() => setEditShift('new')} data-new-shift><Plus className="size-3.5" />{S.newShift}</Button>}>
        <Loaded r={shifts}>{(d) => d.items.length === 0 ? <p className="p-4 text-sm text-fg-2">{S.noShifts}</p> : (
          <table className="w-full text-sm" data-shifts>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{S.code}</th><th>{S.name}</th><th>{S.start}</th><th>{S.end}</th><th>{S.break}</th><th>{S.planned}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((s) => (
              <tr key={s.id} className={cn('[&>td]:px-3 [&>td]:py-1.5', !s.active && 'text-fg-3')} data-shift-row={s.code}>
                <td className="font-mono text-xs">{s.code}</td><td>{s.name}{!s.active && <span className="ms-2"><Badge tone="neutral">{S.inactive}</Badge></span>}</td>
                <td className="num" dir="ltr">{s.start}</td><td className="num" dir="ltr">{s.end}</td><td className="num">{fmt.qty(s.breakMinutes)}</td><td className="num">{fmt.qty(hoursOf(s))}</td>
                <td className="text-end"><Button size="sm" variant="ghost" onClick={() => setEditShift(s)}>{S.edit}</Button></td>
              </tr>))}</tbody>
          </table>
        )}</Loaded>
      </Panel>
      <Panel title={S.assignments} icon={<UserCog className="size-4" />} flush actions={<input type="date" aria-label={S.on} value={on} onChange={(e) => e.target.value && setOn(e.target.value)} className={field} dir="ltr" />}>
        <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{S.assignHint}</p>
        <Loaded r={people}>{(d) => (
          <table className="w-full text-sm" data-assignments>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{S.person}</th><th>{S.shift}</th><th>{S.allocatedTo}</th><th>{S.from}</th><th>{S.history}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.people.map((p) => (
              <tr key={p.ref} className="[&>td]:px-3 [&>td]:py-1.5" data-assignment-row={p.name}>
                <td>{p.name}</td><td className="font-mono text-xs">{p.current?.shiftCode ?? '—'}</td>
                <td>{p.current ? (p.current.projectCode ?? p.current.costCenter ?? '—') : <span className="text-xs text-fg-3">{S.unassigned}</span>}</td>
                <td className="num text-xs">{p.current ? fmt.date(p.current.from) : '—'}</td>
                <td className="num text-xs text-fg-2">{fmt.qty(p.history.length)}</td>
                <td className="text-end"><Button size="sm" variant="ghost" onClick={() => setEditAsg(p)}>{S.assign}</Button></td>
              </tr>))}</tbody>
          </table>
        )}</Loaded>
      </Panel>
      {editShift && <ShiftDialog s={editShift === 'new' ? null : editShift} onClose={() => setEditShift(null)} />}
      {editAsg && shifts.data && people.data && <AssignDialog p={editAsg} shifts={shifts.data.items.filter((s) => s.active)} projects={people.data.projects} onClose={() => setEditAsg(null)} />}
      <RotationPanel on={on} />
    </div>
  );
}

function ShiftDialog({ s, onClose }: { s: Shift | null; onClose: () => void }) {
  const { t, fmt } = useT();
  const S = t.attendance.shifts;
  const toast = useToast();
  const [code, setCode] = useState(s?.code ?? ''); const [name, setName] = useState(s?.name ?? '');
  const [start, setStart] = useState(s?.start ?? '08:00'); const [end, setEnd] = useState(s?.end ?? '16:30');
  const [brk, setBrk] = useState(String(s?.breakMinutes ?? 30)); const [active, setActive] = useState(s?.active ?? true);
  const h = /^\d\d:\d\d$/.test(start) && /^\d\d:\d\d$/.test(end) ? hoursOf({ start, end, breakMinutes: Number(brk) || 0 }) : 0;
  const ok = code.trim() && name.trim() && h > 0 && h <= 16;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={s ? `${S.edit} · ${s.code}` : S.newShift} description={`${S.planned}: ${fmt.qty(h)} h`} submitLabel={t.common.save} canSubmit={!!ok}
      onSubmit={async () => { await api('POST', '/hr/shifts', { body: { id: s?.id ?? null, code: code.trim(), name: name.trim(), start, end, breakMinutes: Number(brk) || 0, active, expectedVersion: s?.version ?? null } }); invalidate('attendance'); toast(t.common.saved); onClose(); }}>
      <TextField label={S.code} value={code} onChange={setCode} />
      <TextField label={S.name} value={name} onChange={setName} />
      <div className="grid grid-cols-3 gap-2">
        <label className="grid gap-1 text-sm">{S.start}<input type="time" className={field} value={start} onChange={(e) => setStart(e.target.value)} aria-label={S.start} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{S.end}<input type="time" className={field} value={end} onChange={(e) => setEnd(e.target.value)} aria-label={S.end} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{S.break}<input type="number" min={0} max={600} className={cn(field, 'num')} value={brk} onChange={(e) => setBrk(e.target.value)} aria-label={S.break} dir="ltr" /></label>
      </div>
      {s && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />{S.active}</label>}
    </FormDialog>
  );
}

function AssignDialog({ p, shifts, projects, onClose }: { p: { ref: string; name: string; current: Asg | null }; shifts: Shift[]; projects: { id: string; code: string }[]; onClose: () => void }) {
  const { t } = useT();
  const S = t.attendance.shifts;
  const toast = useToast();
  const [from, setFrom] = useState(today());
  const [shiftId, setShiftId] = useState(p.current?.shiftId ?? '');
  const [kind, setKind] = useState<'project' | 'cc' | 'none'>(p.current?.projectId ? 'project' : p.current?.costCenter ? 'cc' : 'none');
  const [projectId, setProjectId] = useState(p.current?.projectId ?? '');
  const [cc, setCc] = useState(p.current?.costCenter ?? '');
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(from) && (kind !== 'project' || !!projectId) && (kind !== 'cc' || !!cc.trim());
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${S.assign} · ${p.name}`} description={S.assignDialogHint} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('PUT', '/hr/assignments', { body: { ref: p.ref, from, shiftId: shiftId || null, projectId: kind === 'project' ? projectId : null, costCenter: kind === 'cc' ? cc.trim() : null } }); invalidate('attendance'); toast(t.common.saved); onClose(); }}>
      <label className="grid gap-1 text-sm">{S.from}<input type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} aria-label={S.from} dir="ltr" /></label>
      <label className="grid gap-1 text-sm">{S.shift}<select className={field} value={shiftId} onChange={(e) => setShiftId(e.target.value)} aria-label={S.shift}>
        <option value="">{S.noShift}</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm">{S.allocatedTo}<select className={field} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label={S.allocatedTo}>
        <option value="none">{S.unassigned}</option><option value="project">{S.project}</option><option value="cc">{S.costCenter}</option></select></label>
      {kind === 'project' && <label className="grid gap-1 text-sm">{S.project}<select className={field} value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label={S.project}>
        <option value="">—</option>{projects.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></label>}
      {kind === 'cc' && <TextField label={S.costCenter} value={cc} onChange={setCc} />}
    </FormDialog>
  );
}

/* the month's allocation: planned and actual hours, and the hours by project or cost centre */
export function AllocationPanel({ month, onMonth }: { month: string; onMonth: (m: string) => void }) {
  const { t, fmt } = useT();
  const S = t.attendance.shifts;
  const r = useResource((signal) => api<Alloc>('GET', `/hr/allocation?month=${month}`, { signal }), [month], ['attendance']);
  return (
    <Panel title={S.allocation} icon={<PieChart className="size-4" />} flush actions={<PeriodPicker value={month} onChange={onMonth} ariaLabel={t.attendance.month} />}>
      <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{S.allocationHint}</p>
      <Loaded r={r}>{(d) => (
        <table className="w-full text-sm" data-allocation>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{S.person}</th><th>{S.planned}</th><th>{S.actual}</th><th>{S.difference}</th><th>{S.byAllocation}</th></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((x) => {
            const diff = Math.round((x.actual - x.planned) * 100) / 100;
            return (
              <tr key={x.ref} className="[&>td]:px-3 [&>td]:py-1.5 align-top" data-allocation-row={x.name}>
                <td>{x.name}</td><td className="num">{fmt.qty(x.planned)}</td><td className="num">{fmt.qty(x.actual)}</td>
                <td className={cn('num', diff > 0 && 'text-warning', diff < 0 && 'text-fg-2')}>{x.planned ? `${diff > 0 ? '+' : ''}${fmt.qty(diff)}` : '—'}</td>
                <td>{x.lines.length === 0 ? '—' : <ul className="flex flex-wrap gap-1.5">{x.lines.map((l) => <li key={l.key} className="rounded-lg border border-line px-1.5 py-0.5 text-xs" data-line={l.key}>{l.key === 'unassigned' ? S.unassigned : l.label}{fmt.sep}<b className="num">{fmt.qty(l.hours)}</b></li>)}</ul>}</td>
              </tr>);
          })}</tbody>
        </table>
      )}</Loaded>
    </Panel>
  );
}

/* F-071: rotation work (کار اقماری): each person's cycle of work and rest days from a day; their own cycle replaces the
   company calendar, so the cycle's rest days are paid days off and an absence counts only on a work day */
interface Rot { from: string; to: string | null; workDays: number; restDays: number }
function RotationPanel({ on }: { on: string }) {
  const { t, fmt } = useT();
  const R = t.attendance.rotation;
  const r = useResource((signal) => api<{ people: { ref: string; name: string; current: Rot | null; history: Rot[] }[] }>('GET', `/hr/rotations?on=${on}`, { signal }), [on], ['attendance']);
  const [edit, setEdit] = useState<{ ref: string; name: string } | null>(null);
  const [f, setF] = useState({ from: on, preset: '22/8', work: '22', rest: '8' });
  return (
    <Panel title={R.title} icon={<Repeat className="size-4" />} kind="time" flush>
      <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{R.hint}</p>
      <Loaded r={r}>{(d) => (
        <table className="w-full text-sm" data-rotations>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{t.attendance.person}</th><th>{R.cycle}</th><th>{R.from}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{(d?.people ?? []).map((p) => (
            <tr key={p.ref} data-rotation-row={p.name}>
              <td className="px-3 py-2">{p.name}</td>
              <td className="num px-3 py-2" data-cycle={p.current ? `${p.current.workDays}/${p.current.restDays}` : ''}>{p.current ? `${fmt.num(p.current.workDays)}/${fmt.num(p.current.restDays)}` : R.none}</td>
              <td className="px-3 py-2">{p.current ? fmt.date(p.current.from) : ''}</td>
              <td className="px-3 py-2 text-end"><Button size="sm" variant="ghost" onClick={() => { setF({ from: on, preset: '22/8', work: '22', rest: '8' }); setEdit({ ref: p.ref, name: p.name }); }} data-set-rotation={p.name}>{R.set}</Button></td>
            </tr>))}</tbody>
        </table>
      )}</Loaded>
      <FormDialog open={!!edit} onOpenChange={(o) => { if (!o) setEdit(null); }} title={`${R.title}: ${edit?.name ?? ''}`} description={R.dialogHint} submitLabel={t.common.save}
        canSubmit={/^\d{4}-\d{2}-\d{2}$/.test(f.from) && (f.preset === 'none' || (Number(f.work) >= 1 && Number(f.rest) >= 1))}
        onSubmit={async () => { await api('PUT', '/hr/rotations', { body: { ref: edit!.ref, from: f.from, workDays: f.preset === 'none' ? 0 : Number(f.work), restDays: f.preset === 'none' ? 0 : Number(f.rest) } }); invalidate('attendance'); }}>
        <TextField label={R.from} value={f.from} onChange={(v) => setF({ ...f, from: v })} type="date" required />
        <SelectField label={R.cycle} value={f.preset} onChange={(v) => { const [w, x] = v.split('/'); setF({ ...f, preset: v, ...(v.includes('/') ? { work: w!, rest: x! } : {}) }); }}
          options={[{ value: '22/8', label: '22/8' }, { value: '26/4', label: '26/4' }, { value: '14/14', label: '14/14' }, { value: '28/14', label: '28/14' }, { value: 'custom', label: R.custom }, { value: 'none', label: R.none }]} />
        {f.preset === 'custom' && <div className="grid grid-cols-2 gap-3">
          <TextField label={R.work} value={f.work} onChange={(v) => setF({ ...f, work: v })} inputMode="numeric" dir="ltr" />
          <TextField label={R.rest} value={f.rest} onChange={(v) => setF({ ...f, rest: v })} inputMode="numeric" dir="ltr" />
        </div>}
      </FormDialog>
    </Panel>
  );
}
