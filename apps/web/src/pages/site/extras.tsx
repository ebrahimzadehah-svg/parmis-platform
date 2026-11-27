/* Site S-2 screens (docs/modules/site.md): the materials of the project and their balance (legacy drBal), the stoppage
   log (stp.js), the register of the client's changes we did not accept (14-script), the site dashboard (dashSite,
   drHseData), and on the report page the addenda and the client's certificate (12-, 13-script). */
import { useMemo, useState } from 'react';
import { Download, FilePlus2, FileSignature, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, BarChart, Button, Checkbox, KpiTile, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { STOPPAGE_CAUSES, toCsv, type DailyReportContent } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import type { FileMeta } from '@/lib/files';
import { fill, useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import { ConfirmDialog, errorText, FormDialog, SelectField, TextField, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { FileChips, FilesInput } from '../forms/files';
import { todayIso, useActivities, type SiteOverview } from './site';

export interface Material { id: string; code: string; name: string; unit: string; required: number | null; group: string | null }
const INP = 'h-7 w-full rounded border border-line-input bg-surface px-1.5 text-xs';
const INPUT = 'h-8 w-full rounded-md border border-line-input bg-surface px-2 text-sm';
const TH = '[&>th]:px-2 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium';
const rid = () => Math.random().toString(36).slice(2, 10);
/* a cell that starts like a formula is read as text by spreadsheets (CSV injection) */
const safe = (v: string | number | null) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
function download(rows: (string | number | null)[][], name: string) {
  const url = URL.createObjectURL(new Blob([toCsv(rows.map((r) => r.map(safe)))], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
const act = async (t: ReturnType<typeof useT>['t'], toast: ReturnType<typeof useToast>, fn: () => Promise<unknown>, ok: string) => {
  try { await fn(); toast(ok); invalidate('site'); return true; } catch (e) { const m = errorText(t, e); if (m) toast(m, 'danger'); return false; }
};

/* ---------------------------------------------------------------- settings: the materials of the project */

export function MaterialsPanel({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t } = useT();
  const x = t.site.x;
  const toast = useToast();
  const [rows, setRows] = useState<Material[]>(o.materials);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(o.materials);
  const set = (i: number, p: Partial<Material>) => setRows((r) => r.map((m, j) => (j === i ? { ...m, ...p } : m)));
  const codes = rows.map((r) => r.code.trim().toLowerCase());
  const valid = rows.every((r, i) => r.code.trim() && r.name.trim() && r.unit.trim() && codes.indexOf(codes[i]!) === i);
  const save = async () => {
    setBusy(true);
    await act(t, toast, () => api('PUT', `/site/projects/${projectId}/materials`, { body: { materials: rows.map((r) => ({ ...r, code: r.code.trim(), name: r.name.trim(), unit: r.unit.trim(), group: r.group?.trim() || null })) } }), t.common.saved);
    setBusy(false);
  };
  return (
    <Panel title={x.materials} flush actions={<div className="flex gap-2">
      <Button size="sm" variant="ghost" onClick={() => setRows((r) => [...r, { id: crypto.randomUUID(), code: `M-${String(r.length + 1).padStart(3, '0')}`, name: '', unit: '', required: null, group: null }])}><Plus className="size-3.5" />{x.addMaterial}</Button>
      <Button size="sm" variant="primary" disabled={!dirty || !valid || busy} onClick={() => void save()}>{busy ? t.common.saving : t.common.save}</Button>
    </div>}>
      <p className="border-b border-line px-3 py-2 text-xs text-fg-2">{x.materialsHelp}</p>
      {rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{x.noMaterials}</p> : (
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th className="w-28">{x.code}</th><th>{x.materialName}</th><th className="w-20">{t.site.measure}</th><th className="w-32">{x.required}</th><th className="w-40">{x.group}</th><th className="w-10" /></tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => (
                <tr key={r.id} className="[&>td]:px-2 [&>td]:py-1">
                  <td><input className={cn(INP, codes.indexOf(codes[i]!) !== i && 'border-danger')} dir="ltr" value={r.code} maxLength={40} onChange={(e) => set(i, { code: e.target.value })} aria-label={x.code} /></td>
                  <td><input className={INP} value={r.name} maxLength={300} onChange={(e) => set(i, { name: e.target.value })} aria-label={x.materialName} /></td>
                  <td><input className={INP} value={r.unit} maxLength={20} onChange={(e) => set(i, { unit: e.target.value })} aria-label={t.site.measure} /></td>
                  <td><input className={cn(INP, 'num')} type="number" min={0} step="any" dir="ltr" value={r.required ?? ''} onChange={(e) => set(i, { required: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} aria-label={x.required} /></td>
                  <td><input className={INP} value={r.group ?? ''} maxLength={120} onChange={(e) => set(i, { group: e.target.value || null })} aria-label={x.group} /></td>
                  <td><Button size="icon-sm" variant="ghost" aria-label={t.site.removeRow} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* the materials a work uses, with the quantity of each per unit of the work (legacy CW.mat) */
export function WorkMaterialsDialog({ materials, value, title, onClose, onChange }: {
  materials: Material[]; value: { materialId: string; factor: number }[]; title: string; onClose: () => void; onChange: (v: { materialId: string; factor: number }[]) => void;
}) {
  const { t } = useT();
  const x = t.site.x;
  const [rows, setRows] = useState(value);
  const factor = (id: string) => rows.find((r) => r.materialId === id)?.factor;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(x.materialsOf, { w: title })} description={x.factorHelp} submitLabel={t.common.confirm} wide
      canSubmit={rows.every((r) => r.factor > 0)} onSubmit={async () => { onChange(rows.filter((r) => r.factor > 0)); }}>
      {materials.length === 0 ? <p className="text-sm text-fg-2">{x.noMaterials}</p> : (
        <div className="max-h-[50vh] overflow-y-auto rounded-md border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th className="w-10" /><th>{x.materialName}</th><th className="w-36">{x.factor}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {materials.map((m) => {
                const f = factor(m.id);
                return (
                  <tr key={m.id} className="[&>td]:px-2 [&>td]:py-1">
                    <td><Checkbox checked={f !== undefined} aria-label={m.name} onCheckedChange={(v) => setRows((r) => (v === true ? (r.length < 20 ? [...r, { materialId: m.id, factor: 1 }] : r) : r.filter((y) => y.materialId !== m.id)))} /></td>
                    <td><span className="num text-2xs text-fg-2" dir="ltr">{m.code}</span> {m.name} <span className="text-2xs text-fg-3">({m.unit})</span></td>
                    <td>{f !== undefined && <input className={cn(INP, 'num')} type="number" min={0} step="any" dir="ltr" value={f} onChange={(e) => setRows((r) => r.map((y) => (y.materialId === m.id ? { ...y, factor: Math.max(0, Number(e.target.value) || 0) } : y)))} aria-label={x.factor} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the balance of materials */

interface BalanceRow { materialId: string; required: number | null; received: number; consumed: number; stock: number; left: number | null; linked: boolean }

export function Balance({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t, fmt } = useT();
  const x = t.site.x;
  const r = useResource((signal) => api<{ materials: Material[]; rows: BalanceRow[] }>('GET', `/site/projects/${projectId}/balance`, { signal }), [projectId], ['site']);
  const [show, setShow] = useState<'all' | 'negative' | 'short' | 'unlinked'>('all');
  return (
    <Loaded r={r}>{(d) => {
      const mat = new Map(d.materials.map((m) => [m.id, m]));
      const rows = d.rows.filter((b) => show === 'all' || (show === 'negative' && b.stock < 0) || (show === 'short' && (b.left ?? 0) > 0) || (show === 'unlinked' && !b.linked));
      const exportCsv = () => download([[x.code, x.materialName, t.site.measure, x.required, x.received, x.consumed, x.stock, x.toDeliver],
        ...rows.map((b) => { const m = mat.get(b.materialId); return [m?.code ?? '', m?.name ?? '', m?.unit ?? '', b.required, b.received, b.consumed, b.stock, b.left]; })], `${o.project.code}-materials-${todayIso()}.csv`);
      return (
        <Panel flush title={x.balance} actions={<Button size="sm" variant="secondary" disabled={!rows.length} onClick={exportCsv}><Download className="size-3.5" />CSV</Button>}>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <Segmented ariaLabel={x.balance} value={show} onChange={setShow} options={(['all', 'negative', 'short', 'unlinked'] as const).map((k) => ({ value: k, label: x.filters[k] }))} />
            <span className="text-xs text-fg-2">{x.balanceHelp}</span>
          </div>
          {d.materials.length === 0 ? <p className="p-4 text-sm text-fg-2">{o.can.manage ? x.noMaterialsManager : x.noMaterials}</p> : rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{x.nothing}</p> : (
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{x.code}</th><th>{x.materialName}</th><th>{t.site.measure}</th><th>{x.required}</th><th>{x.received}</th><th>{x.consumed}</th><th>{x.stock}</th><th>{x.toDeliver}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((b) => { const m = mat.get(b.materialId); return (
                    <tr key={b.materialId} className="[&>td]:px-2 [&>td]:py-1.5">
                      <td className="num text-xs" dir="ltr">{m?.code}</td>
                      <td className="text-xs">{m?.name}{!b.linked && <Badge className="ms-2" tone="warning">{x.unlinked}</Badge>}</td>
                      <td className="text-xs">{m?.unit}</td>
                      <td className="num text-xs">{b.required === null ? '—' : fmt.qty(b.required)}</td>
                      <td className="num text-xs">{fmt.qty(b.received)}</td>
                      <td className="num text-xs">{fmt.qty(b.consumed)}</td>
                      <td className={cn('num text-xs font-medium', b.stock < 0 && 'text-danger')}>{fmt.qty(b.stock)}</td>
                      <td className="num text-xs">{b.left === null ? '—' : fmt.qty(b.left)}</td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      );
    }}</Loaded>
  );
}

/* ---------------------------------------------------------------- the stoppage log */

type Cause = (typeof STOPPAGE_CAUSES)[number];
interface Stoppage {
  id: string; number: string; cause: Cause; title: string; description: string | null; responsible: string | null; activityIds: string[]; startedOn: string; endedOn: string | null;
  status: 'open' | 'resolved' | 'confirmed' | 'void'; days: number; resolveNote: string | null; confirmedBy: string | null; confirmedAt: string | null; voidReason: string | null; createdBy: string | null;
}
const STOP_TONE: Record<Stoppage['status'], Tone> = { open: 'danger', resolved: 'warning', confirmed: 'success', void: 'neutral' };

export function Stoppages({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t, fmt } = useT();
  const x = t.site.x;
  const toast = useToast();
  const { ready } = useReady();
  const me = ready.user.id;
  const acts = useActivities(projectId, o.schedule);
  const r = useResource((signal) => api<{ items: Stoppage[]; can: { create: boolean; confirm: boolean; void: boolean }; evidence: { count: number; days: number }; names: Record<string, string | null> }>('GET', `/site/projects/${projectId}/stoppages`, { signal }), [projectId], ['site']);
  const [dlg, setDlg] = useState<null | { k: 'new' } | { k: 'resolve' | 'confirm' | 'void'; s: Stoppage }>(null);
  const [status, setStatus] = useState<'' | Stoppage['status']>('');
  const actName = (id: string) => { const a = acts.data?.items.find((y) => y.id === id); return a ? a.code : '—'; };
  return (
    <Loaded r={r}>{(d) => {
      const rows = d.items.filter((s) => !status || s.status === status);
      const open = d.items.filter((s) => s.status === 'open');
      return (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiTile label={x.openNow} value={fmt.num(open.length)} tone={open.length ? 'danger' : undefined} sub={fill(x.daysN, { n: fmt.num(open.reduce((a, s) => a + s.days, 0)) })} />
            <KpiTile label={x.waitingConfirm} value={fmt.num(d.items.filter((s) => s.status === 'resolved').length)} />
            <KpiTile label={x.evidence} value={fmt.num(d.evidence.count)} sub={fill(x.daysN, { n: fmt.num(d.evidence.days) })} tone={d.evidence.count ? 'success' : undefined} />
            <KpiTile label={x.allStoppages} value={fmt.num(d.items.filter((s) => s.status !== 'void').length)} />
          </div>
          <Panel flush title={x.stoppageLog} actions={<div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={!rows.length} onClick={() => download([[t.site.number, x.title, t.site.cause, x.startedOn, x.endedOn, x.days, t.site.status, x.responsible],
              ...rows.map((s) => [s.number, s.title, t.site.causes[s.cause], s.startedOn, s.endedOn, s.days, x.stopStatuses[s.status], s.responsible])], `${o.project.code}-stoppages-${todayIso()}.csv`)}><Download className="size-3.5" />CSV</Button>
            {d.can.create && <Button size="sm" variant="primary" onClick={() => setDlg({ k: 'new' })}><Plus className="size-3.5" />{x.newStoppage}</Button>}
          </div>}>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label={t.site.status} className="h-8 rounded-md border border-line-input bg-surface px-2 text-sm">
                <option value="">{t.site.allStatuses}</option>{(Object.keys(x.stopStatuses) as Stoppage['status'][]).map((s) => <option key={s} value={s}>{x.stopStatuses[s]}</option>)}
              </select>
              <span className="text-xs text-fg-2">{x.stoppageHelp}</span>
            </div>
            {rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{x.noStoppages}</p> : (
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full min-w-[900px] text-sm">
                  <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{t.site.number}</th><th>{x.title}</th><th>{t.site.cause}</th><th>{x.startedOn}</th><th>{x.endedOn}</th><th>{x.days}</th><th>{t.site.status}</th><th /></tr></thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((s) => (
                      <tr key={s.id} className={cn('align-top [&>td]:px-2 [&>td]:py-1.5', s.status === 'void' && 'opacity-60')}>
                        <td className="num whitespace-nowrap text-xs" dir="ltr">{s.number}</td>
                        <td className="text-xs"><p className="font-medium">{s.title}</p>
                          {s.description && <p className="text-fg-2">{s.description}</p>}
                          {s.activityIds.length > 0 && <p className="text-2xs text-fg-3" dir="ltr">{s.activityIds.map(actName).join(', ')}</p>}
                          {s.resolveNote && <p className="text-2xs text-fg-2">{x.resolvedNote}: {s.resolveNote}</p>}
                          {s.confirmedBy && <p className="text-2xs text-fg-2">{fill(x.confirmedByN, { n: d.names[s.confirmedBy] ?? '—', d: fmt.dateTime(s.confirmedAt) })}</p>}
                          {s.voidReason && <p className="text-2xs text-fg-2">{x.voided}: {s.voidReason}</p>}</td>
                        <td className="text-xs"><Badge tone={s.cause === 'contractor' ? 'warning' : 'neutral'}>{t.site.causes[s.cause]}</Badge>{s.responsible && <p className="text-2xs text-fg-2">{s.responsible}</p>}</td>
                        <td className="num whitespace-nowrap text-xs">{fmt.date(s.startedOn)}</td>
                        <td className="num whitespace-nowrap text-xs">{s.endedOn ? fmt.date(s.endedOn) : '—'}</td>
                        <td className="num text-xs">{fmt.num(s.days)}</td>
                        <td><Badge tone={STOP_TONE[s.status]}>{x.stopStatuses[s.status]}</Badge></td>
                        <td className="whitespace-nowrap">
                          {s.status === 'open' && d.can.create && <Button size="sm" variant="secondary" onClick={() => setDlg({ k: 'resolve', s })}>{x.resolve}</Button>}
                          {s.status === 'resolved' && d.can.confirm && s.createdBy !== me && <Button size="sm" variant="secondary" onClick={() => setDlg({ k: 'confirm', s })}><ShieldCheck className="size-3.5" />{x.confirm}</Button>}
                          {s.status !== 'void' && d.can.void && <Button size="sm" variant="ghost" onClick={() => setDlg({ k: 'void', s })}>{x.void}</Button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          {dlg?.k === 'new' && <NewStoppage projectId={projectId} acts={acts.data?.items ?? []} onClose={() => setDlg(null)} />}
          {dlg?.k === 'resolve' && <ResolveStoppage projectId={projectId} s={dlg.s} onClose={() => setDlg(null)} />}
          <ConfirmDialog open={dlg?.k === 'confirm'} onOpenChange={(v) => { if (!v) setDlg(null); }} title={x.confirmTitle} body={x.confirmBody} confirmLabel={x.confirm}
            onConfirm={async () => { if (dlg && dlg.k === 'confirm') await act(t, toast, () => api('POST', `/site/projects/${projectId}/stoppages/${dlg.s.id}/confirm`, { body: {} }), x.confirmed); setDlg(null); }} />
          {dlg?.k === 'void' && <ReasonForm title={x.voidTitle} onClose={() => setDlg(null)} onSubmit={async (reason) => { await act(t, toast, () => api('POST', `/site/projects/${projectId}/stoppages/${dlg.s.id}/void`, { body: { reason } }), x.voided); }} />}
        </div>
      );
    }}</Loaded>
  );
}

function NewStoppage({ projectId, acts, onClose }: { projectId: string; acts: { id: string; code: string; name: string }[]; onClose: () => void }) {
  const { t } = useT();
  const x = t.site.x;
  const toast = useToast();
  const [cause, setCause] = useState<Cause>('client');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startedOn, setStartedOn] = useState(todayIso());
  const [responsible, setResponsible] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={x.newStoppage} description={x.newStoppageHelp} submitLabel={t.common.save} wide
      canSubmit={title.trim().length >= 3 && !!startedOn && startedOn <= todayIso()}
      onSubmit={async () => {
        const r = await api<{ number: string }>('POST', `/site/projects/${projectId}/stoppages`, { body: { cause, title: title.trim(), description: description.trim() || null, startedOn, responsible: responsible.trim() || null, activityIds: ids } });
        invalidate('site'); toast(fill(x.recorded, { n: r.number }));
      }}>
      <SelectField label={t.site.cause} value={cause} onChange={(v) => setCause(v as Cause)} options={STOPPAGE_CAUSES.map((c) => ({ value: c, label: t.site.causes[c] }))} />
      <TextField label={x.title} value={title} onChange={setTitle} maxLength={300} autoFocus />
      <label className="flex flex-col gap-1 text-sm font-medium">{x.description}
        <textarea rows={3} maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={x.startedOn} type="date" dir="ltr" value={startedOn} onChange={setStartedOn} />
        <TextField label={x.responsible} value={responsible} onChange={setResponsible} maxLength={200} optional />
      </div>
      {acts.length > 0 && <div className="flex flex-col gap-1 text-sm font-medium">{x.affected}
        <div className="max-h-40 overflow-y-auto rounded-md border border-line p-2 font-normal">
          {acts.map((a) => <label key={a.id} className="flex items-center gap-2 py-0.5 text-sm"><Checkbox checked={ids.includes(a.id)} onCheckedChange={(v) => setIds((s) => (v === true ? (s.length < 50 ? [...s, a.id] : s) : s.filter((y) => y !== a.id)))} />
            <span className="num text-xs text-fg-2" dir="ltr">{a.code}</span>{a.name}</label>)}
        </div></div>}
    </FormDialog>
  );
}

function ResolveStoppage({ projectId, s, onClose }: { projectId: string; s: Stoppage; onClose: () => void }) {
  const { t } = useT();
  const x = t.site.x;
  const toast = useToast();
  const [endedOn, setEndedOn] = useState(todayIso());
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(x.resolveTitle, { n: s.number })} submitLabel={x.resolve} canSubmit={!!endedOn && endedOn >= s.startedOn && endedOn <= todayIso()}
      onSubmit={async () => { await api('POST', `/site/projects/${projectId}/stoppages/${s.id}/resolve`, { body: { endedOn, note: note.trim() || null } }); invalidate('site'); toast(x.resolved); }}>
      <TextField label={x.endedOn} type="date" dir="ltr" value={endedOn} onChange={setEndedOn} />
      <TextField label={x.resolvedNote} value={note} onChange={setNote} maxLength={1000} optional />
    </FormDialog>
  );
}

function ReasonForm({ title, onClose, onSubmit }: { title: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={title} submitLabel={t.common.save} canSubmit={reason.trim().length >= 3} onSubmit={() => onSubmit(reason.trim())}>
    <TextField label={t.site.reason} value={reason} onChange={setReason} maxLength={1000} autoFocus />
  </FormDialog>;
}

/* ---------------------------------------------------------------- the discrepancy register */

type Follow = 'pending' | 'disputed' | 'following' | 'resolved' | 'claim' | 'closed';
type Decision = 'pending' | 'accepted' | 'rejected' | 'agreed';
interface Discrepancy {
  reportId: string; number: string | null; date: string | null; unit: string; certificate: string; ref: string | null; id: string; subject: string; ours: number | null; theirs: number | null;
  decision: Decision; agreed: number | null; note: string | null; follow: Follow; owner: string | null; nextAction: string | null; log: { at: string; by: string; note: string; follow: string }[]; overdue: boolean;
}
const FOLLOW_TONE: Record<Follow, Tone> = { pending: 'warning', disputed: 'danger', following: 'info', resolved: 'success', claim: 'danger', closed: 'neutral' };

export function Discrepancies({ projectId, o }: { projectId: string; o: SiteOverview }) {
  const { t, fmt } = useT();
  const x = t.site.x;
  const r = useResource((signal) => api<{ items: Discrepancy[]; canFollow: boolean; names: Record<string, string | null> }>('GET', `/site/projects/${projectId}/discrepancies`, { signal }), [projectId], ['site']);
  const [open, setOpen] = useState(true);
  const [dlg, setDlg] = useState<Discrepancy | null>(null);
  return (
    <Loaded r={r}>{(d) => {
      const rows = d.items.filter((i) => !open || !['resolved', 'closed'].includes(i.follow));
      return (
        <Panel flush title={x.discrepancies} actions={<Button size="sm" variant="secondary" disabled={!rows.length} onClick={() => download([[t.site.number, t.site.date, t.site.unit, x.subject, x.ours, x.theirs, x.decision, x.agreed, x.follow, x.owner, x.nextAction],
          ...rows.map((i) => [i.number, i.date, i.unit, i.subject, i.ours, i.theirs, x.decisions[i.decision], i.agreed, x.follows[i.follow], i.owner, i.nextAction])], `${o.project.code}-discrepancies-${todayIso()}.csv`)}><Download className="size-3.5" />CSV</Button>}>
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2">
            <label className="flex items-center gap-1.5 text-sm"><Checkbox checked={open} onCheckedChange={(v) => setOpen(v === true)} />{x.onlyOpen}</label>
            <span className="text-xs text-fg-2">{x.discrepanciesHelp}</span>
          </div>
          {rows.length === 0 ? <p className="p-4 text-sm text-fg-2">{x.noDiscrepancies}</p> : (
            <div className="overflow-x-auto scroll-thin">
              <table className="w-full min-w-[960px] text-sm">
                <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{t.site.number}</th><th>{t.site.unit}</th><th>{x.subject}</th><th>{x.ours}</th><th>{x.theirs}</th><th>{x.decision}</th><th>{x.follow}</th><th>{x.nextAction}</th><th /></tr></thead>
                <tbody className="divide-y divide-line">
                  {rows.map((i) => (
                    <tr key={`${i.reportId}-${i.id}`} className="align-top [&>td]:px-2 [&>td]:py-1.5">
                      <td className="text-xs"><a href={`#/dr/${i.reportId}`} className="num text-accent hover:underline" dir="ltr">{i.number ?? '—'}</a><p className="num text-2xs text-fg-2">{i.date ? fmt.date(i.date) : ''}</p></td>
                      <td className="text-xs">{i.unit}</td>
                      <td className="text-xs">{i.subject}{i.note && <p className="text-2xs text-fg-2">{i.note}</p>}</td>
                      <td className="num text-xs">{i.ours === null ? '—' : fmt.qty(i.ours)}</td>
                      <td className="num text-xs">{i.theirs === null ? '—' : fmt.qty(i.theirs)}</td>
                      <td className="text-xs">{x.decisions[i.decision]}{i.decision === 'agreed' && i.agreed !== null && <span className="num"> · {fmt.qty(i.agreed)}</span>}</td>
                      <td><Badge tone={FOLLOW_TONE[i.follow]}>{x.follows[i.follow]}</Badge>{i.owner && <p className="text-2xs text-fg-2">{i.owner}</p>}</td>
                      <td className={cn('num whitespace-nowrap text-xs', i.overdue && 'font-medium text-danger')}>{i.nextAction ? fmt.date(i.nextAction) : '—'}{i.overdue && <p className="text-2xs">{x.overdue}</p>}</td>
                      <td>{(d.canFollow || i.log.length > 0) && <Button size="sm" variant="ghost" onClick={() => setDlg(i)}>{d.canFollow ? x.followUp : x.history}</Button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {dlg && <FollowDialog i={dlg} edit={d.canFollow} names={d.names} onClose={() => setDlg(null)} />}
        </Panel>
      );
    }}</Loaded>
  );
}

function FollowDialog({ i, edit, names, onClose }: { i: Discrepancy; edit: boolean; names: Record<string, string | null>; onClose: () => void }) {
  const { t, fmt } = useT();
  const x = t.site.x;
  const toast = useToast();
  const [follow, setFollow] = useState<Follow>(i.follow);
  const [owner, setOwner] = useState(i.owner ?? '');
  const [next, setNext] = useState(i.nextAction ?? '');
  const [note, setNote] = useState('');
  const log = (
    <ol className="flex max-h-48 flex-col gap-1.5 overflow-y-auto text-xs">
      {i.log.length === 0 ? <li className="text-fg-3">{x.noHistory}</li> : [...i.log].reverse().map((l, k) => (
        <li key={k} className="rounded-md bg-surface-2 px-2 py-1"><span className="num text-fg-2">{fmt.dateTime(l.at)}</span> · {names[l.by] ?? '—'} · <b>{x.follows[l.follow as Follow] ?? l.follow}</b>{l.note && <p>{l.note}</p>}</li>
      ))}
    </ol>
  );
  if (!edit) return <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={i.subject} submitLabel={t.common.close} onSubmit={async () => {}}>{log}</FormDialog>;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={fill(x.followTitle, { s: i.subject })} submitLabel={t.common.save}
      onSubmit={async () => { await api('PUT', `/site/reports/${i.reportId}/discrepancies/${i.id}`, { body: { follow, owner: owner.trim() || null, nextAction: next || null, logNote: note.trim() || null } }); invalidate('site'); toast(t.common.saved); }}>
      <SelectField label={x.follow} value={follow} onChange={(v) => setFollow(v as Follow)} options={(Object.keys(x.follows) as Follow[]).map((f) => ({ value: f, label: x.follows[f] }))} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={x.owner} value={owner} onChange={setOwner} maxLength={200} optional />
        <TextField label={x.nextAction} type="date" dir="ltr" value={next} onChange={setNext} optional />
      </div>
      <TextField label={x.logNote} value={note} onChange={setNote} maxLength={1000} optional />
      <p className="text-xs font-medium text-fg-2">{x.history}</p>
      {log}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the site dashboard */

interface Dash {
  from: string; to: string; series: { date: string; reports: number; people: number; manHours: number; equipment: number; stoppageHours: number }[];
  safety: { manHours: number; lti: number; incidents: number; nearMiss: number; ltifr: number | null; trir: number | null; daysWithoutLti: number | null; lastLti: string | null };
}

export function Dashboard({ projectId }: { projectId: string }) {
  const { t, fmt, lang } = useT();
  const x = t.site.x;
  const [days, setDays] = useState('30');
  const r = useResource((signal) => api<Dash>('GET', `/site/projects/${projectId}/dashboard?days=${days}`, { signal }), [projectId, days], ['site']);
  const day = useMemo(() => new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian' : lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }), [lang]);
  const label = (d: string) => day.format(new Date(`${d}T12:00:00Z`));
  const rate = (v: number | null) => (v === null ? '—' : fmt.qty(v));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented ariaLabel={x.period} value={days} onChange={setDays} options={['14', '30', '60', '90'].map((n) => ({ value: n, label: fill(x.lastDays, { n: fmt.num(Number(n)) }) }))} />
        <span className="text-xs text-fg-2">{x.dashHelp}</span>
      </div>
      <Loaded r={r}>{(d) => {
        const total = d.series.reduce((a, s) => ({ people: a.people + s.people, manHours: a.manHours + s.manHours, stoppage: a.stoppage + s.stoppageHours, reports: a.reports + s.reports }), { people: 0, manHours: 0, stoppage: 0, reports: 0 });
        const worked = d.series.filter((s) => s.reports > 0).length || 1;
        return (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <KpiTile label={x.avgPeople} value={fmt.num(Math.round(total.people / worked))} sub={fill(x.reportsN, { n: fmt.num(total.reports) })} />
              <KpiTile label={t.site.manHoursLabel} value={fmt.compact(total.manHours)} />
              <KpiTile label={t.site.kpi.stoppage} value={fmt.num(Math.round(total.stoppage))} tone={total.stoppage ? 'warning' : undefined} />
              <KpiTile label={x.daysWithoutLti} value={d.safety.daysWithoutLti === null ? '—' : fmt.num(d.safety.daysWithoutLti)} tone={d.safety.lti ? 'warning' : 'success'} sub={d.safety.lastLti ? fill(x.lastLti, { d: fmt.date(d.safety.lastLti) }) : undefined} />
              <KpiTile label="LTIFR" value={rate(d.safety.ltifr)} sub={x.ltifrHelp} tone={d.safety.lti ? 'danger' : undefined} />
              <KpiTile label="TRIR" value={rate(d.safety.trir)} sub={x.trirHelp} />
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <Panel title={x.peoplePerDay}><BarChart data={d.series.map((s) => ({ x: s.date, values: [s.people] }))} series={[{ label: t.site.kpi.people, role: 'actual' }]} height={200} xLabel={label} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={x.peoplePerDay} /></Panel>
              <Panel title={x.manHoursPerDay}><BarChart data={d.series.map((s) => ({ x: s.date, values: [s.manHours] }))} series={[{ label: t.site.manHoursLabel, role: 'actual' }]} height={200} xLabel={label} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={x.manHoursPerDay} /></Panel>
              <Panel title={x.machinesStoppages}><BarChart data={d.series.map((s) => ({ x: s.date, values: [s.equipment, s.stoppageHours] }))} series={[{ label: t.site.kpi.equipment, role: 'actual' }, { label: t.site.kpi.stoppage, role: 'warning' }]} height={200} xLabel={label} yFormat={(v) => fmt.compact(v)} valueFormat={(v) => fmt.num(v)} ariaLabel={x.machinesStoppages} /></Panel>
              <Panel title={x.safety}>
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-fg-2">{x.approvedManHours}</dt><dd className="num">{fmt.num(d.safety.manHours)}</dd>
                  <dt className="text-fg-2">{t.site.lti}</dt><dd className="num">{fmt.num(d.safety.lti)}</dd>
                  <dt className="text-fg-2">{t.site.incidents}</dt><dd className="num">{fmt.num(d.safety.incidents)}</dd>
                  <dt className="text-fg-2">{t.site.nearMissL}</dt><dd className="num">{fmt.num(d.safety.nearMiss)}</dd>
                </dl>
                <p className="mt-3 text-xs text-fg-2">{x.safetyHelp}</p>
              </Panel>
            </div>
          </>
        );
      }}</Loaded>
    </div>
  );
}

/* ---------------------------------------------------------------- on the report page: addenda and the client's certificate */

interface Change { id: string; lineId?: string | null; subject: string; ours?: number | null; theirs?: number | null; decision: Decision; agreed?: number | null; note?: string | null }
interface Extras {
  addenda: { id: string; note: string; author: string; at: string | null; photos: FileMeta[] }[]; canAdd: boolean;
  certificate: null | { status: 'sent' | 'ok' | 'okm' | 'rej'; sentOn: string | null; answeredOn: string | null; ref: string | null; note: string | null; changes: Change[]; scans: FileMeta[]; version: number };
  canCertify: boolean; names: Record<string, string | null>;
}
const CERT_TONE: Record<string, Tone> = { sent: 'info', ok: 'success', okm: 'warning', rej: 'danger' };

export function useExtras(reportId: string, on: boolean) {
  return useResource((signal) => (on ? api<Extras>('GET', `/site/reports/${reportId}/extras`, { signal }) : Promise.resolve(null)), [reportId, on], ['site']);
}

export function ReportExtras({ reportId, content, lineLabel, extras }: { reportId: string; content: DailyReportContent; lineLabel: (id: string) => string; extras: Extras }) {
  const { t, fmt } = useT();
  const x = t.site.x;
  const [dlg, setDlg] = useState<null | 'addendum' | 'certificate'>(null);
  const cert = extras.certificate;
  return (
    <>
      <Panel title={x.certificate} icon={<FileSignature className="size-4" />} actions={extras.canCertify && <Button size="sm" variant="secondary" onClick={() => setDlg('certificate')}>{cert ? t.common.edit : x.record}</Button>}>
        {!cert ? <p className="text-sm text-fg-2">{x.noCertificate}</p> : (
          <div className="flex flex-col gap-2 text-sm">
            <div className="flex flex-wrap items-center gap-2"><Badge tone={CERT_TONE[cert.status]}>{x.certStatuses[cert.status]}</Badge>{cert.ref && <span className="num text-xs" dir="ltr">{cert.ref}</span>}</div>
            <p className="text-xs text-fg-2">{x.sentOn}: {cert.sentOn ? fmt.date(cert.sentOn) : '—'} · {x.answeredOn}: {cert.answeredOn ? fmt.date(cert.answeredOn) : '—'}</p>
            {cert.changes.length > 0 && <ul className="flex flex-col divide-y divide-line rounded-md border border-line text-xs">
              {cert.changes.map((c) => <li key={c.id} className="px-2 py-1.5"><p className="font-medium">{c.subject}</p>
                <p className="text-fg-2"><span className="num">{c.ours ?? '—'}</span> → <span className="num">{c.theirs ?? '—'}</span> · {x.decisions[c.decision]}{c.decision === 'agreed' && <span className="num"> ({c.agreed})</span>}</p></li>)}
            </ul>}
            {cert.note && <p className="whitespace-pre-wrap text-xs">{cert.note}</p>}
            {cert.scans.length > 0 && <FileChips ids={cert.scans.map((s) => s.id)} meta={Object.fromEntries(cert.scans.map((s) => [s.id, s]))} href={(f) => `/api/v1/site/reports/${reportId}/certificate/scans/${f}`} />}
          </div>
        )}
      </Panel>
      <Panel title={x.addenda} icon={<FilePlus2 className="size-4" />} actions={extras.canAdd && <Button size="sm" variant="secondary" onClick={() => setDlg('addendum')}><Plus className="size-3.5" />{x.addAddendum}</Button>}>
        {extras.addenda.length === 0 ? <p className="text-sm text-fg-2">{x.noAddenda}</p> : (
          <ol className="flex flex-col gap-2">
            {extras.addenda.map((a) => (
              <li key={a.id} className="rounded-md border border-line p-2 text-sm">
                <p className="text-2xs text-fg-2">{extras.names[a.author] ?? '—'} · {fmt.dateTime(a.at)}</p>
                <p className="whitespace-pre-wrap">{a.note}</p>
                {a.photos.length > 0 && <div className="mt-1"><FileChips ids={a.photos.map((p) => p.id)} meta={Object.fromEntries(a.photos.map((p) => [p.id, p]))} href={(f) => `/api/v1/site/reports/${reportId}/addenda/${a.id}/photos/${f}`} /></div>}
              </li>
            ))}
          </ol>
        )}
      </Panel>
      {dlg === 'addendum' && <AddendumDialog reportId={reportId} onClose={() => setDlg(null)} />}
      {dlg === 'certificate' && <CertificateDialog reportId={reportId} content={content} lineLabel={lineLabel} cert={cert} onClose={() => setDlg(null)} />}
    </>
  );
}

function AddendumDialog({ reportId, onClose }: { reportId: string; onClose: () => void }) {
  const { t } = useT();
  const x = t.site.x;
  const toast = useToast();
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [meta, setMeta] = useState<Record<string, FileMeta>>({});
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={x.addAddendum} description={x.addendumHelp} submitLabel={t.common.save} canSubmit={!!note.trim()}
      onSubmit={async () => { await api('POST', `/site/reports/${reportId}/addenda`, { body: { note: note.trim(), photos } }); invalidate('site'); toast(x.addendumSaved); }}>
      <textarea rows={4} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} aria-label={x.addendumText} className="rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm" autoFocus />
      <FilesInput value={photos} onChange={setPhotos} meta={meta} onMeta={(m) => setMeta((s) => ({ ...s, [m.id]: m }))} max={4} />
    </FormDialog>
  );
}

function CertificateDialog({ reportId, content, lineLabel, cert, onClose }: { reportId: string; content: DailyReportContent; lineLabel: (id: string) => string; cert: Extras['certificate']; onClose: () => void }) {
  const { t } = useT();
  const x = t.site.x;
  const toast = useToast();
  const [status, setStatus] = useState(cert?.status ?? 'sent');
  const [sentOn, setSentOn] = useState(cert?.sentOn ?? todayIso());
  const [answeredOn, setAnsweredOn] = useState(cert?.answeredOn ?? '');
  const [ref, setRef] = useState(cert?.ref ?? '');
  const [note, setNote] = useState(cert?.note ?? '');
  const [scans, setScans] = useState<string[]>(cert?.scans.map((s) => s.id) ?? []);
  const [meta, setMeta] = useState<Record<string, FileMeta>>(() => Object.fromEntries((cert?.scans ?? []).map((s) => [s.id, s])));
  const [changes, setChanges] = useState<Change[]>(cert?.changes ?? []);
  const lines = useMemo(() => content.work.filter((w) => typeof w.quantity === 'number'), [content.work]);
  const set = (i: number, p: Partial<Change>) => setChanges((c) => c.map((y, j) => (j === i ? { ...y, ...p } : y)));
  const valid = changes.every((c) => c.subject.trim() && (c.decision !== 'agreed' || typeof c.agreed === 'number'));
  const n = (v: number | null | undefined, on: (v: number | null) => void, label: string) => <input className={cn(INP, 'num w-20')} type="number" min={0} step="any" dir="ltr" value={v ?? ''} aria-label={label} onChange={(e) => on(e.target.value === '' ? null : Math.max(0, Number(e.target.value)))} />;
  return (
    <FormDialog open onOpenChange={(v) => { if (!v) onClose(); }} title={x.certificate} description={x.certificateHelp} submitLabel={t.common.save} wide canSubmit={valid}
      onSubmit={async () => {
        await api('PUT', `/site/reports/${reportId}/certificate`, { body: { status, sentOn: sentOn || null, answeredOn: answeredOn || null, ref: ref.trim() || null, note: note.trim() || null, scans,
          changes: changes.map((c) => ({ id: c.id, lineId: c.lineId ?? null, subject: c.subject.trim(), ours: c.ours ?? null, theirs: c.theirs ?? null, decision: c.decision, agreed: c.decision === 'agreed' ? c.agreed ?? null : null, note: c.note?.trim() || null })) } });
        invalidate('site'); toast(t.common.saved);
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={x.clientAnswer} value={status} onChange={(v) => setStatus(v as typeof status)} options={(['sent', 'ok', 'okm', 'rej'] as const).map((s) => ({ value: s, label: x.certStatuses[s] }))} />
        <TextField label={x.ref} value={ref} onChange={setRef} maxLength={120} dir="ltr" optional />
        <TextField label={x.sentOn} type="date" dir="ltr" value={sentOn} onChange={setSentOn} optional />
        <TextField label={x.answeredOn} type="date" dir="ltr" value={answeredOn} onChange={setAnsweredOn} optional />
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">{x.changes}</p>
        {changes.length === 0 ? <p className="text-xs text-fg-2">{x.noChanges}</p> : (
          <div className="overflow-x-auto scroll-thin rounded-md border border-line">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className={TH}><th>{x.line}</th><th>{x.subject}</th><th>{x.ours}</th><th>{x.theirs}</th><th>{x.decision}</th><th>{x.agreed}</th><th>{t.site.note}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">
                {changes.map((c, i) => (
                  <tr key={c.id} className="align-top [&>td]:px-2 [&>td]:py-1">
                    <td><select className={INP} value={c.lineId ?? ''} aria-label={x.line} onChange={(e) => { const w = lines.find((y) => y.id === e.target.value); set(i, w ? { lineId: w.id, subject: lineLabel(w.id), ours: w.quantity ?? null } : { lineId: null }); }}>
                      <option value="">{x.otherSubject}</option>{lines.map((w) => <option key={w.id} value={w.id}>{lineLabel(w.id)}</option>)}</select></td>
                    <td><input className={INP} value={c.subject} maxLength={300} aria-label={x.subject} onChange={(e) => set(i, { subject: e.target.value })} /></td>
                    <td>{n(c.ours, (ours) => set(i, { ours }), x.ours)}</td>
                    <td>{n(c.theirs, (theirs) => set(i, { theirs }), x.theirs)}</td>
                    <td><select className={INP} value={c.decision} aria-label={x.decision} onChange={(e) => set(i, { decision: e.target.value as Decision })}>{(['pending', 'accepted', 'rejected', 'agreed'] as const).map((k) => <option key={k} value={k}>{x.decisions[k]}</option>)}</select></td>
                    <td>{c.decision === 'agreed' ? n(c.agreed, (agreed) => set(i, { agreed }), x.agreed) : <span className="text-2xs text-fg-3">—</span>}</td>
                    <td><input className={INP} value={c.note ?? ''} maxLength={1000} aria-label={t.site.note} onChange={(e) => set(i, { note: e.target.value || null })} /></td>
                    <td><Button size="icon-sm" variant="ghost" aria-label={t.site.removeRow} onClick={() => setChanges((s) => s.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {changes.length < 100 && <Button size="sm" variant="ghost" className="self-start" onClick={() => setChanges((s) => [...s, { id: rid(), subject: '', decision: 'pending' }])}><Plus className="size-3.5" />{x.addChange}</Button>}
        <p className="text-2xs text-fg-2">{x.decisionHelp}</p>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">{t.site.note}
        <textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className="rounded-md border border-line-input bg-surface px-2 py-1.5 text-sm font-normal" /></label>
      <div className="flex flex-col gap-1 text-sm font-medium">{x.scans}<FilesInput value={scans} onChange={setScans} meta={meta} onMeta={(m) => setMeta((s) => ({ ...s, [m.id]: m }))} max={4} /></div>
    </FormDialog>
  );
}

/* the deliveries of the day (legacy drIn): material of the list, quantity, supplier, waybill */
export function DeliveriesEditor({ rows, onChange, edit, materials, issueAt }: {
  rows: NonNullable<DailyReportContent['deliveries']>; onChange: (r: NonNullable<DailyReportContent['deliveries']>) => void; edit: boolean; materials: Material[]; issueAt: (i: number) => string[];
}) {
  const { t, fmt } = useT();
  const x = t.site.x;
  const mat = new Map(materials.map((m) => [m.id, m]));
  if (!edit && !rows.length) return <p className="text-sm text-fg-3">—</p>;
  if (edit && !materials.length && !rows.length) return <p className="text-sm text-fg-2">{x.noMaterialsForDelivery}</p>;
  const set = (i: number, p: Partial<(typeof rows)[number]>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-1.5 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{x.material}</th><th>{x.quantity}</th><th>{x.supplier}</th><th>{x.waybill}</th><th>{t.site.note}</th>{edit && <th className="w-8" />}</tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const m = r.materialId ? mat.get(r.materialId) : null;
              const bad = issueAt(i);
              return (
                <tr key={r.id} className={cn('align-top [&>td]:px-1.5 [&>td]:py-1', bad.length && 'bg-danger/5')}>
                  <td>{edit ? <select className={INPUT} value={r.materialId ?? ''} aria-label={x.material} onChange={(e) => set(i, { materialId: e.target.value || null })}><option value="">{x.pickMaterial}</option>{materials.map((y) => <option key={y.id} value={y.id}>{y.code} — {y.name}</option>)}</select>
                    : <span>{m ? `${m.code} — ${m.name}` : r.name ?? '—'}</span>}
                    {bad.length > 0 && <p className="text-2xs text-danger">{bad.join(' · ')}</p>}</td>
                  <td className="whitespace-nowrap">{edit ? <input type="number" min={0} step="any" dir="ltr" className={cn(INPUT, 'num w-24 text-end')} aria-label={x.quantity} value={r.quantity || ''} onChange={(e) => set(i, { quantity: Math.max(0, Number(e.target.value) || 0) })} /> : <span className="num">{fmt.qty(r.quantity)}</span>}
                    <span className="ms-1 text-2xs text-fg-2">{m?.unit ?? r.unit ?? ''}</span></td>
                  <td>{edit ? <input className={INPUT} value={r.supplier ?? ''} maxLength={200} aria-label={x.supplier} onChange={(e) => set(i, { supplier: e.target.value || null })} /> : <span>{r.supplier ?? '—'}</span>}</td>
                  <td>{edit ? <input className={INPUT} dir="ltr" value={r.waybill ?? ''} maxLength={80} aria-label={x.waybill} onChange={(e) => set(i, { waybill: e.target.value || null })} /> : <span dir="ltr">{r.waybill ?? '—'}</span>}</td>
                  <td>{edit ? <input className={INPUT} value={r.note ?? ''} maxLength={1000} aria-label={t.site.note} onChange={(e) => set(i, { note: e.target.value || null })} /> : <span>{r.note ?? '—'}</span>}</td>
                  {edit && <td><Button size="icon-sm" variant="ghost" aria-label={t.site.removeRow} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {edit && rows.length < 200 && <Button size="sm" variant="ghost" className="self-start" onClick={() => onChange([...rows, { id: rid(), materialId: null, quantity: 0 }])}><Plus className="size-3.5" />{x.addDelivery}</Button>}
    </div>
  );
}

