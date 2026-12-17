/* Final settlements (ADR-097 P-10; scenario F; F-13-payroll.md §7.1 "Settlement"): who, the last day and why, the
   unused leave and what the employee still owes; a preview shows severance, leave bought back and the bonus pro rata
   with their "why" before anything is kept. One person prepares, another approves; the sheet prints on the shared
   layout. */
import { useState } from 'react';
import { Calculator, Printer, UserMinus } from 'lucide-react';
import { amountInWords } from '@pax/domain';
import { Badge, Button, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { PrintDocument } from '@/lib/print';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import type { PayEntity } from './payroll';

interface Result { lines: { code: string; amount: string; taxable: string; why: { formula: string } }[]; gross: string; tax: string; deductions: string; net: string }
interface Settlement {
  id: string; employeeId: string; name: string; legalEntityId: string; endDate: string; reason: string; state: 'draft' | 'approved' | 'posted' | 'cancelled';
  inputs: Record<string, unknown>; result: Result | null; preparedBy: string; approvedBy: string | null; voucherId: string | null; canApprove: boolean; canPost: boolean; canCancel: boolean;
}
const TONE = { draft: 'warning', approved: 'success', posted: 'info', cancelled: 'danger' } as const;

export function SettlementsPanel({ entity }: { entity: PayEntity }) {
  const { t, fmt } = useT();
  const P = t.payroll; const S = P.set;
  const toast = useToast();
  const r = useResource((signal) => api<{ can: Record<string, boolean>; items: Settlement[] }>('GET', `/hr/payroll/settlements?legalEntityId=${entity.id}`, { signal }), [entity.id], ['payroll']);
  const emps = useResource((signal) => api<{ employees: { id: string; name: string; status: string }[] }>('GET', `/hr/payroll/decrees?legalEntityId=${entity.id}`, { signal }).catch(() => ({ employees: [] })), [entity.id], ['payroll']);
  const [adding, setAdding] = useState(false);
  const [printing, setPrinting] = useState<Settlement | null>(null);
  const act = (f: () => Promise<unknown>) => void f().then(() => invalidate('payroll')).catch((e) => toast(errorText(t, e), 'danger'));
  return (
    <Loaded r={r}>{(d) => (
      <>
        <Panel title={S.title} icon={<UserMinus className="size-4" />} kind="people" flush actions={d.can.prepare ? <Button size="sm" variant="primary" onClick={() => setAdding(true)} data-testid="settlement-new">{S.new}</Button> : undefined}>
          {d.items.length === 0 ? <p className="p-4 text-sm text-fg-2" data-settlements-empty>{S.empty}</p> : (
            <ul className="divide-y divide-line" data-settlements>{d.items.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-settlement={x.name} data-state={x.state}>
                <div className="min-w-0 flex-1"><p className="font-semibold">{x.name}</p><p className="text-xs text-fg-2">{fmt.date(x.endDate)} · {(S.r as Record<string, string>)[x.reason] ?? x.reason} · {S.years}: <span className="num">{String(x.inputs.years ?? '')}</span></p></div>
                <Badge tone={TONE[x.state]}>{(S.st as Record<string, string>)[x.state]}</Badge>
                {x.result && <span className="num text-lg font-bold" data-settlement-net>{fmt.dec(x.result.net)}</span>}
                {x.canApprove && <Button size="sm" variant="primary" data-approve-settlement onClick={() => act(() => api('POST', `/hr/payroll/settlements/${x.id}/approve`, {}))}>{S.approve}</Button>}
                {x.canPost && <Button size="sm" variant="secondary" data-post-settlement onClick={() => act(() => api('POST', `/hr/payroll/settlements/${x.id}/post`, {}))}>{S.post}</Button>}
                {x.canCancel && <Button size="sm" variant="ghost" onClick={() => act(() => api('POST', `/hr/payroll/settlements/${x.id}/cancel`, { body: { reason: 'Cancelled before approval' } }))}>{S.cancel}</Button>}
                {x.result && <Button size="sm" variant="ghost" onClick={() => setPrinting(x)} data-print-settlement><Printer className="size-3.5" />{P.slip.print}</Button>}
              </li>))}</ul>
          )}
        </Panel>
        {adding && <SettlementDialog entity={entity} employees={emps.data?.employees ?? []} onClose={() => setAdding(false)} />}
        {printing && <SettlementSheet s={printing} onDone={() => setPrinting(null)} />}
      </>
    )}</Loaded>
  );
}

function Lines({ res }: { res: Result }) {
  const { t, fmt } = useT();
  const S = t.payroll.set;
  return (
    <table className="w-full text-sm" data-settlement-lines>
      <tbody className="divide-y divide-line">
        {res.lines.map((l) => <tr key={l.code} data-line={l.code}><td className="py-1.5">{(S.line as Record<string, string>)[l.code] ?? l.code}<p className="num text-2xs text-fg-3" dir="ltr">{l.why.formula}</p></td><td className="num py-1.5 text-end font-semibold">{fmt.dec(l.amount)}</td></tr>)}
        {res.deductions !== '0' && <tr><td className="py-1.5">{t.payroll.deductions}</td><td className="num py-1.5 text-end">−{fmt.dec(res.deductions)}</td></tr>}
        <tr className="font-bold"><td className="py-2">{t.payroll.net}</td><td className="num py-2 text-end" data-preview-net>{fmt.dec(res.net)}</td></tr>
      </tbody>
    </table>
  );
}

function SettlementDialog({ entity, employees, onClose }: { entity: PayEntity; employees: { id: string; name: string; status: string }[]; onClose: () => void }) {
  const { t } = useT();
  const P = t.payroll; const S = P.set;
  const [f, setF] = useState({ employeeId: employees[0]?.id ?? '', endDate: '', reason: 'resignation', leaveDays: '0', dLabel: '', dAmount: '' });
  const [preview, setPreview] = useState<{ result: Result; inputs: Record<string, unknown> } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const body = () => ({ employeeId: f.employeeId, legalEntityId: entity.id, endDate: f.endDate, reason: f.reason, leaveDays: Number(f.leaveDays || 0), deductions: f.dLabel && /^\d+$/.test(f.dAmount) ? [{ label: f.dLabel, amount: f.dAmount }] : [] });
  const ready = !!f.employeeId && /^\d{4}-\d{2}-\d{2}$/.test(f.endDate) && /^\d+(\.\d+)?$/.test(f.leaveDays || '0');
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={S.new} description={S.hint} submitLabel={S.prepare} canSubmit={ready && !!preview}
      onSubmit={async () => { await api('POST', '/hr/payroll/settlements', { body: body() }); invalidate('payroll'); }}>
      <div className="grid gap-3 sm:grid-cols-2" data-settlement-form>
        <SelectField label={P.decrees.employee} value={f.employeeId} onChange={(v) => { setF({ ...f, employeeId: v }); setPreview(null); }} options={employees.map((e) => ({ value: e.id, label: e.name }))} />
        <TextField label={S.endDate} value={f.endDate} onChange={(v) => { setF({ ...f, endDate: v }); setPreview(null); }} type="date" required />
        <SelectField label={S.reason} value={f.reason} onChange={(v) => setF({ ...f, reason: v })} options={Object.entries(S.r).map(([v, l]) => ({ value: v, label: l }))} />
        <TextField label={S.leaveDays} value={f.leaveDays} onChange={(v) => { setF({ ...f, leaveDays: v }); setPreview(null); }} inputMode="numeric" dir="ltr" />
        <TextField label={S.deduction} value={f.dLabel} onChange={(v) => { setF({ ...f, dLabel: v }); setPreview(null); }} optional />
        <TextField label={P.inputs.amount} value={f.dAmount} onChange={(v) => { setF({ ...f, dAmount: v }); setPreview(null); }} inputMode="numeric" dir="ltr" optional />
      </div>
      <Button type="button" variant="secondary" disabled={!ready} data-testid="settlement-preview"
        onClick={() => { setErr(null); void api<{ result: Result; inputs: Record<string, unknown> }>('POST', '/hr/payroll/settlements/preview', { body: body() }).then(setPreview).catch((e) => setErr(errorText(t, e))); }}>
        <Calculator className="size-4" />{S.preview}
      </Button>
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      {preview && <div className="rounded-xl border border-line p-3" data-settlement-preview>
        {preview.inputs.employeeEnded === null && <p className="mb-2 text-xs text-warning">{S.notEnded}</p>}
        {preview.inputs.eidiPaid === true && <p className="mb-2 text-xs text-fg-2">{S.eidiPaid}</p>}
        <Lines res={preview.result} />
      </div>}
    </FormDialog>
  );
}

function SettlementSheet({ s, onDone }: { s: Settlement; onDone: () => void }) {
  const { t, fmt, lang } = useT();
  const S = t.payroll.set;
  const words = s.result ? amountInWords(s.result.net, 'IRR', lang) : '';
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/40 p-4 print:static print:bg-transparent print:p-0" role="dialog" aria-label={S.sheet}>
      <div className="mx-auto max-w-3xl">
        <div className="mb-2 flex justify-end gap-2 print:hidden"><Button variant="primary" onClick={() => window.print()} data-do-print><Printer className="size-4" />{t.payroll.slip.print}</Button><Button variant="secondary" onClick={onDone}>{t.common.close}</Button></div>
        <PrintDocument id="pax-settlement" title={S.sheet} entityId={s.legalEntityId} onScreen reference={s.name}
          meta={[{ label: t.payroll.decrees.employee, value: s.name }, { label: S.endDate, value: fmt.date(s.endDate) }, { label: S.reason, value: (S.r as Record<string, string>)[s.reason] ?? s.reason }, { label: S.years, value: String(s.inputs.years ?? '') }]}>
          {s.result && <><Lines res={s.result} />{words && <p className="mt-2 text-sm">{t.payroll.slip.inWords}: {words}</p>}</>}
        </PrintDocument>
      </div>
    </div>
  );
}
