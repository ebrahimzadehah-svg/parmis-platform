/* Payment requests and batches, step F-4b (ADR-068): requested by one person, approved or rejected with a reason by
   another, gathered by the treasurer in a batch for one bank (a payee with a bank change waiting is refused), the bank
   file taken (the batch is then fixed) and, once the bank has paid, recorded as paid by someone other than the
   approvers. PAX moves no money.
   F-9k (TR-28): a request paid in stages (each batch takes part of what is left), held and released by an approver; the
   batch dialog shows each bank's balance less the batches not yet paid, and a batch beyond it needs an override reason. */
import { useState } from 'react';
import { Banknote, Check, Download, FileSpreadsheet, Plus, X } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, cn, type Tone } from '@pax/ui';
import { api, API_BASE } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { fundsShortfall, stageIssue, sumAmounts } from '@pax/domain';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type RState = 'submitted' | 'approved' | 'rejected' | 'batched' | 'paid';
interface Req { paidAmount?: string; remaining?: string; reserved?: string; held?: boolean; holdReason?: string | null; id: string; number: number; partyCode: string; partyName: string | null; iban: string | null; bankChangePending: boolean; amount: string; dueDate: string; reason: string; invoiceIds: string[]; state: RState; requestedBy: string; decidedBy: string | null; rejectReason: string | null; batchId: string | null; version: number }
interface Batch { id: string; number: number; state: 'open' | 'exported' | 'paid'; bank: { code: string; name: string }; exportedAt: string | null; paidOn: string | null; total: string; count: number; version: number }
const TONE: Record<RState, Tone> = { submitted: 'info', approved: 'success', rejected: 'danger', batched: 'warning', paid: 'neutral' };
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

interface Funds { id: string; code: string; name: string; balance: string; reserved: string; available: string }

export function PaymentsView({ e }: { e: { id: string; book: { standard: 'ir' | 'fr'; decimals?: number } | null } }) {
  const { t, fmt } = useT();
  const Y = t.payments;
  const toast = useToast();
  const [state, setState] = useState<'' | RState>('');
  const r = useResource((signal) => api<{ me: string; can: { request: boolean; approve: boolean; batch: boolean }; items: Req[]; banks?: Funds[] }>('GET', `/finance/entities/${e.id}/payment-requests${state ? `?state=${state}` : ''}`, { signal }), [e.id, state], ['finance']);
  const [holding, setHolding] = useState<Req | null>(null);
  const batches = useResource((signal) => api<{ items: Batch[]; can: { batch: boolean; override?: boolean } }>('GET', `/finance/entities/${e.id}/payment-batches`, { signal }), [e.id], ['finance']);
  const [adding, setAdding] = useState(false);
  const [rejecting, setRejecting] = useState<Req | null>(null);
  const [batching, setBatching] = useState(false);
  const [paying, setPaying] = useState<Batch | null>(null);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); invalidate('finance'); toast(t.common.saved); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  const download = async (b: Batch) => {
    const res = await fetch(`${API_BASE}/finance/payment-batches/${b.id}/file`, { credentials: 'same-origin' });
    if (!res.ok) { toast(t.errors.generic, 'danger'); return; }
    const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = `payments-${b.number}.csv`; a.click(); URL.revokeObjectURL(url); invalidate('finance');
  };
  return (
    <div className="flex flex-col gap-4">
      <Panel flush title={Y.requests} icon={<Banknote className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
        <select aria-label={Y.state} className={field} value={state} onChange={(x) => setState(x.target.value as typeof state)}><option value="">{Y.all}</option>{(['submitted', 'approved', 'rejected', 'batched', 'paid'] as const).map((s) => <option key={s} value={s}>{Y.states[s]}</option>)}</select>
        {r.data?.can.batch && <Button size="sm" variant="ghost" onClick={() => setBatching(true)} data-new-batch><FileSpreadsheet className="size-3.5" />{Y.newBatch}</Button>}
        {r.data?.can.request && <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-request><Plus className="size-3.5" />{Y.newRequest}</Button>}
      </div>}>
        <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={Y.none} /> : (
          <table className="w-full text-sm" data-payment-requests>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>#</th><th>{Y.payee}</th><th>{Y.amount}</th><th>{Y.due}</th><th>{Y.reason}</th><th>{Y.state}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((x) => (
              <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5 align-top" data-request-row={x.number}>
                <td className="num">{fmt.num(x.number)}</td>
                <td>{x.partyName ?? x.partyCode}{x.bankChangePending && <div><Badge tone="warning">{Y.bankPending}</Badge></div>}{!x.iban && <div className="text-2xs text-danger">{Y.noIban}</div>}</td>
                <td className="num">{fmt.num(Number(x.amount))}{x.paidAmount && Number(x.paidAmount) > 0 && x.state !== 'paid' && <div className="text-2xs text-fg-2" data-paid-part>{fill(Y.st.paidOf, { p: fmt.dec(x.paidAmount), r: fmt.dec(x.remaining ?? '0') })}</div>}</td><td className="num text-xs">{fmt.date(x.dueDate)}</td>
                <td className="text-xs">{x.reason}{x.rejectReason && <div className="text-danger">{x.rejectReason}</div>}</td>
                <td><Badge tone={TONE[x.state]}>{Y.states[x.state]}</Badge>{x.held && <div className="mt-0.5" data-held><Badge tone="danger">{Y.st.held}</Badge>{x.holdReason && <span className="block text-2xs text-fg-2">{x.holdReason}</span>}</div>}</td>
                <td className="whitespace-nowrap text-end">{d.can.approve && x.state === 'submitted' && x.requestedBy !== d.me && <>
                  <Button size="sm" variant="secondary" onClick={() => void act(() => api('POST', `/finance/payment-requests/${x.id}/decide`, { body: { approve: true, reason: null, expectedVersion: x.version } }))} data-approve-request><Check className="size-3.5" />{Y.approve}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRejecting(x)}><X className="size-3.5" />{Y.reject}</Button></>}
                  {d.can.approve && (x.state === 'approved' || x.state === 'batched') && (x.held
                    ? <Button size="sm" variant="ghost" onClick={() => void act(() => api('POST', `/finance/payment-requests/${x.id}/hold`, { body: { hold: false, reason: null, expectedVersion: x.version } }))} data-release>{Y.st.release}</Button>
                    : <Button size="sm" variant="ghost" onClick={() => setHolding(x)} data-hold>{Y.st.hold}</Button>)}</td>
              </tr>))}</tbody>
          </table>
        )}</Loaded>
      </Panel>
      <Panel flush title={Y.batches} icon={<FileSpreadsheet className="size-4" />}>
        <p className="border-b border-line bg-info-soft px-4 py-1.5 text-xs text-info">{Y.batchesHint}</p>
        <Loaded r={batches}>{(d) => d.items.length === 0 ? <p className="p-3 text-xs text-fg-3">{Y.noBatches}</p> : (
          <table className="w-full text-sm" data-payment-batches>
            <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>#</th><th>{Y.bank}</th><th>{Y.count}</th><th>{Y.total}</th><th>{Y.state}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{d.items.map((b) => (
              <tr key={b.id} className="[&>td]:px-3 [&>td]:py-1.5" data-batch-row={b.number}>
                <td className="num">{fmt.num(b.number)}</td><td>{b.bank.code} · {b.bank.name}</td><td className="num">{fmt.num(b.count)}</td><td className="num">{fmt.num(Number(b.total))}</td>
                <td><Badge tone={b.state === 'paid' ? 'success' : b.state === 'exported' ? 'warning' : 'neutral'}>{Y.batchStates[b.state]}</Badge>{b.paidOn && <span className="ms-1 text-2xs text-fg-3">{fmt.date(b.paidOn)}</span>}</td>
                <td className="whitespace-nowrap text-end">{d.can.batch && b.state !== 'paid' && <Button size="sm" variant="ghost" onClick={() => void download(b)} data-bank-file><Download className="size-3.5" />{Y.bankFile}</Button>}
                  {d.can.batch && b.state === 'exported' && <Button size="sm" variant="secondary" onClick={() => setPaying(b)} data-mark-paid>{Y.markPaid}</Button>}</td>
              </tr>))}</tbody>
          </table>
        )}</Loaded>
      </Panel>
      {adding && <RequestDialog le={e.id} std={e.book?.standard ?? 'ir'} onClose={() => setAdding(false)} />}
      {rejecting && <RejectDialog r={rejecting} onClose={() => setRejecting(null)} />}
      {batching && <BatchDialog le={e.id} requests={(r.data?.items ?? []).filter((x) => x.state === 'approved' && Number(x.remaining ?? x.amount) > 0)} funds={r.data?.banks ?? []} override={!!batches.data?.can.override} decimals={e.book?.decimals ?? 0} onClose={() => setBatching(false)} />}
      {holding && <HoldDialog r={holding} onClose={() => setHolding(null)} />}
      {paying && <PaidDialog b={paying} onClose={() => setPaying(null)} />}
    </div>
  );
}

function RequestDialog({ le, std, onClose }: { le: string; std: 'ir' | 'fr'; onClose: () => void }) {
  const { t, fmt } = useT();
  const Y = t.payments;
  const parties = useResource((signal) => api<{ items: { code: string; name: string; role: string; active: boolean }[] }>('GET', `/finance/entities/${le}/parties`, { signal }), [le]);
  const [party, setParty] = useState('');
  const invs = useResource((signal) => (party ? api<{ items: { id: string; number: number | null; reference: string | null; open: string | null }[] }>('GET', `/finance/entities/${le}/invoices?kind=purchase&state=issued&party=${encodeURIComponent(party)}`, { signal }) : Promise.resolve({ items: [] })), [le, party]);
  const [ids, setIds] = useState<string[]>([]);
  const [amount, setAmount] = useState(''); const [due, setDue] = useState(today()); const [reason, setReason] = useState('');
  const open = (invs.data?.items ?? []).filter((i) => i.open !== null && Number(i.open) > 0);
  const toggle = (id: string, on: boolean) => { const next = on ? [...ids, id] : ids.filter((x) => x !== id); setIds(next); const sum = open.filter((i) => next.includes(i.id)).reduce((a, i) => a + Number(i.open), 0); if (sum) setAmount(String(sum)); };
  const ok = !!party && Number(clean(amount)) > 0 && reason.trim().length >= 3;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={Y.newRequest} description={Y.requestHelp} submitLabel={Y.send} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/payment-requests`, { body: { partyCode: party, partyAccount: std === 'ir' ? '211001' : '401000', amount: clean(amount), dueDate: due, reason: reason.trim(), invoiceIds: ids } }); invalidate('finance'); onClose(); }}>
      <SelectField label={Y.payee} value={party} onChange={(v) => { setParty(v); setIds([]); }} options={[{ value: '', label: '—' }, ...(parties.data?.items ?? []).filter((p) => p.active && p.role !== 'customer').map((p) => ({ value: p.code, label: `${p.code} · ${p.name}` }))]} />
      {party && <div className="text-sm" data-open-invoices>{open.length === 0 ? <p className="text-xs text-fg-3">{Y.noOpenInvoice}</p> : open.map((i) => (
        <label key={i.id} className="flex items-center gap-2"><input type="checkbox" checked={ids.includes(i.id)} onChange={(x) => toggle(i.id, x.target.checked)} />{i.reference ?? `#${i.number}`}{fmt.sep}{Y.open} {fmt.num(Number(i.open))}</label>))}</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={Y.amount} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" />
        <label className="grid gap-1 text-sm">{Y.due}<input type="date" className={field} value={due} onChange={(x) => setDue(x.target.value)} aria-label={Y.due} dir="ltr" /></label>
      </div>
      <TextField label={Y.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function RejectDialog({ r, onClose }: { r: Req; onClose: () => void }) {
  const { t } = useT();
  const Y = t.payments;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${Y.reject} · #${r.number}`} submitLabel={Y.reject} canSubmit={reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/finance/payment-requests/${r.id}/decide`, { body: { approve: false, reason: reason.trim(), expectedVersion: r.version } }); invalidate('finance'); onClose(); }}>
      <TextField label={Y.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function BatchDialog({ le, requests, funds, override, decimals, onClose }: { le: string; requests: Req[]; funds: Funds[]; override: boolean; decimals: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const Y = t.payments; const S = Y.st;
  const [bank, setBank] = useState(''); const [picked, setPicked] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const b = bank || funds[0]?.id || '';
  const f = funds.find((x) => x.id === b);
  const chosen = requests.filter((x) => x.id in picked);
  const amountOf = (x: Req) => clean(picked[x.id] ?? '') || (x.remaining ?? x.amount);
  const issues = chosen.map((x) => stageIssue({ held: !!x.held }, amountOf(x), x.remaining ?? x.amount, decimals));
  const total = sumAmounts(chosen.map(amountOf), decimals);
  const short = f ? fundsShortfall(f.balance, f.reserved, total) : null;
  const ok = !!b && chosen.length > 0 && issues.every((i) => i === null) && (!short || (override && reason.trim().length >= 3));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={Y.newBatch} description={`${Y.batchHelp} ${S.batchHelp}`} submitLabel={Y.makeBatch} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/payment-batches`, { body: { treasuryId: b, lines: chosen.map((x) => ({ requestId: x.id, amount: amountOf(x) })), overrideReason: short ? reason.trim() : null } }); invalidate('finance'); onClose(); }}>
      <SelectField label={Y.bank} value={b} onChange={setBank} options={funds.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />
      {f && <p className="text-xs text-fg-2" data-funds>{fill(S.funds, { b: fmt.dec(f.balance), r: fmt.dec(f.reserved), a: fmt.dec(f.available) })}</p>}
      {requests.length === 0 ? <p className="text-sm text-fg-2">{Y.noApproved}</p> : <ul className="space-y-1 text-sm" data-batch-requests>{requests.map((x) => {
        const off = x.bankChangePending || !x.iban || !!x.held;
        const i = chosen.indexOf(x);
        return (
          <li key={x.id} className={cn('flex flex-wrap items-center gap-2', off && 'text-fg-3')} data-batch-request={x.number}>
            <label className="flex flex-1 items-center gap-2"><input type="checkbox" disabled={off} checked={x.id in picked} onChange={(z) => setPicked((p) => { const n = { ...p }; if (z.target.checked) n[x.id] = ''; else delete n[x.id]; return n; })} />#{x.number}{fmt.sep}{x.partyName ?? x.partyCode}{fmt.sep}<span className="num">{fmt.dec(x.remaining ?? x.amount)}</span>{x.held && <Badge tone="danger">{S.held}</Badge>}{x.bankChangePending && <span className="text-2xs text-warning">{Y.bankPending}</span>}{!x.iban && <span className="text-2xs text-danger">{Y.noIban}</span>}</label>
            {x.id in picked && <input aria-label={fill(S.stageOf, { n: String(x.number) })} className={cn(field, 'w-36 num')} placeholder={x.remaining ?? x.amount} value={picked[x.id]} onChange={(z) => setPicked((p) => ({ ...p, [x.id]: z.target.value }))} dir="ltr" inputMode="numeric" />}
            {i >= 0 && issues[i] && <span className="text-2xs text-danger" data-stage-issue>{S.issues[issues[i]!]}</span>}
          </li>);
      })}</ul>}
      <p className="text-sm">{Y.total}: <b className="num" data-batch-total>{fmt.dec(total)}</b></p>
      {short && <div className="rounded-lg border border-danger/40 bg-danger-soft p-2 text-xs text-danger" data-shortfall>{fill(S.short, { s: fmt.dec(short) })}
        {override ? <div className="mt-1"><TextField label={S.overrideReason} value={reason} onChange={setReason} /></div> : <p className="mt-1">{S.noOverride}</p>}</div>}
    </FormDialog>
  );
}

function HoldDialog({ r, onClose }: { r: Req; onClose: () => void }) {
  const { t } = useT();
  const S = t.payments.st;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(S.holdTitle, { n: String(r.number) })} description={S.holdHelp} submitLabel={S.hold} canSubmit={reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/finance/payment-requests/${r.id}/hold`, { body: { hold: true, reason: reason.trim(), expectedVersion: r.version } }); invalidate('finance'); onClose(); }}>
      <TextField label={S.holdReason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function PaidDialog({ b, onClose }: { b: Batch; onClose: () => void }) {
  const { t, fmt } = useT();
  const Y = t.payments;
  const [date, setDate] = useState(today());
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${Y.markPaid}${fmt.sep}#${b.number}`} description={`${Y.paidHelp} ${fmt.num(b.count)}${fmt.sep}${fmt.num(Number(b.total))}`} submitLabel={Y.markPaid} canSubmit
      onSubmit={async () => { await api('POST', `/finance/payment-batches/${b.id}/paid`, { body: { date, expectedVersion: b.version } }); invalidate('finance'); onClose(); }}>
      <label className="grid gap-1 text-sm">{Y.paidOn}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={Y.paidOn} dir="ltr" /></label>
    </FormDialog>
  );
}
