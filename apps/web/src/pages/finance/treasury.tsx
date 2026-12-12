/* Treasury, step F-2a (ADR-064): banks and cash boxes with their balances, receipts, payments and transfers, received
   and issued cheques through their allowed steps. Every event makes a system voucher (a draft that accounting checks
   and posts); its link opens the voucher. The rules are the server's (@pax/domain treasury.ts). */
import { Fragment, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, BookCopy, Landmark, Plus, Settings2, ShieldCheck } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { averageDue, amountInWords, CHEQUE_LAYOUTS, chequeReport, chequeSeries, layoutIssue, sumAmounts, type ChequeField, type ChequeLayout } from '@pax/domain';
import { Loaded } from '../common';
import { usePosTerminals, type Terminal } from './pos-netting';

interface Entity { id: string; can: { treasury?: boolean; treasuryManage?: boolean } }
interface Book { currency: string; decimals: number; calendar?: 'persian' | 'gregorian' }
interface TAccount { id: string; code: string; name: string; kind: 'bank' | 'cash' | 'petty'; custodianUserId?: string | null; ceiling?: string | null; ledgerAccount: string; bankName: string | null; accountNo: string | null; iban: string | null; currency: string; active: boolean; balance: string }
interface Overview { book: Book & { standard: 'ir' | 'fr' }; accounts: TAccount[]; settings: { receivable: string | null; inCollection: string | null; payable: string | null }; can: { write: boolean; manage: boolean } }
interface Txn { id: string; kind: 'receipt' | 'payment' | 'transfer'; date: string; amount: string; method: string; reference: string | null; description: string | null; treasury: { code: string; name: string }; toTreasury: string | null; counterAccount: string | null; counterDetails: (string | null)[]; pos?: { code: string; settled: boolean } | null; voucher: { id: string; state: string; number: number | null; draftNo: number } }
type CState = 'in-hand' | 'in-collection' | 'cleared' | 'bounced' | 'returned' | 'endorsed' | 'issued' | 'cancelled' | 'replaced';
type CStep = 'deposit' | 'clear' | 'bounce' | 'return' | 'endorse' | 'cancel' | 'replace' | 'unendorse';
interface Cheque { printCount?: number; printedPayee?: string | null; partyName?: string | null; treasuryId?: string | null; sayadId?: string | null; series?: string | null; branch?: string | null; accountNo?: string | null; drawer?: string | null; bookId?: string | null; replacesId?: string | null; replacedById?: string | null; id: string; direction: 'received' | 'issued'; number: string; bankName: string | null; dueDate: string; amount: string; partyAccount: string; partyDetails: (string | null)[]; state: CState; steps: CStep[]; description: string | null; version: number; history: { step: string; from: string | null; to: string; date: string; voucherId: string; note: string | null; ownership?: string | null }[] }

const STATE_TONE: Record<CState, Tone> = { 'in-hand': 'info', 'in-collection': 'warning', cleared: 'success', bounced: 'danger', returned: 'neutral', endorsed: 'neutral', issued: 'info', cancelled: 'neutral', replaced: 'neutral' };
const today = () => new Date().toISOString().slice(0, 10);
const amountRe = /^\d{1,20}(\.\d{1,4})?$/;
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';

export function TreasuryView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const T = t.treasury;
  const r = useResource((signal) => api<Overview>('GET', `/finance/entities/${e.id}/treasury`, { signal }), [e.id], ['finance']);
  const txns = useResource((signal) => api<{ items: Txn[] }>('GET', `/finance/entities/${e.id}/treasury/txns`, { signal }), [e.id], ['finance']);
  const [acc, setAcc] = useState<TAccount | 'new' | null>(null);
  const [kind, setKind] = useState<Txn['kind'] | null>(null);
  const [settings, setSettings] = useState(false);
  const pos = usePosTerminals(e.id);
  const terminals = (pos.data?.items ?? []).filter((p) => p.active);
  return (
    <Loaded r={r}>{(d) => (
      <div className="flex flex-col gap-4">
        <Panel flush title={T.accounts} icon={<Landmark className="size-4" />} actions={<div className="flex gap-2">
          {d.can.manage && <Button size="sm" variant="ghost" onClick={() => setSettings(true)} data-cheque-settings><Settings2 className="size-3.5" />{T.chequeAccounts}</Button>}
          {d.can.manage && <Button size="sm" variant="secondary" onClick={() => setAcc('new')} data-new-treasury><Plus className="size-3.5" />{T.addAccount}</Button>}
        </div>}>
          {d.accounts.length === 0 ? <EmptyState title={T.noAccounts} /> : (
            <table className="w-full text-sm" data-treasury-accounts>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{T.code}</th><th>{T.name}</th><th>{T.kind}</th><th>{T.ledgerAccount}</th><th>{T.iban}</th><th>{T.balance}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{d.accounts.map((a) => (
                <tr key={a.id} className={cn('[&>td]:px-3 [&>td]:py-1.5', !a.active && 'text-fg-3')} data-treasury-row={a.code}>
                  <td className="font-mono text-xs">{a.code}</td><td>{a.name}{a.bankName ? <span className="text-xs text-fg-2"> · {a.bankName}</span> : null}</td><td>{T.kinds[a.kind]}</td>
                  <td className="num">{a.ledgerAccount}</td><td className="font-mono text-2xs" dir="ltr">{a.iban ?? a.accountNo ?? '—'}</td>
                  <td className="num font-semibold" data-balance>{fmt.num(Number(a.balance))} <span className="text-2xs font-normal text-fg-3">{a.currency}</span></td>
                  <td className="text-end">{d.can.manage && <Button size="sm" variant="ghost" onClick={() => setAcc(a)}>{T.edit}</Button>}</td>
                </tr>))}</tbody>
            </table>
          )}
          <p className="border-t border-line px-4 py-1.5 text-2xs text-fg-3">{T.balanceNote}</p>
        </Panel>
        <Panel flush title={T.txns} icon={<Banknote className="size-4" />} actions={d.can.write && d.accounts.some((a) => a.active) ? <div className="flex gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setKind('receipt')} data-new-receipt><ArrowDownLeft className="size-3.5" />{T.kindsTxn.receipt}</Button>
          <Button size="sm" variant="secondary" onClick={() => setKind('payment')} data-new-payment><ArrowUpRight className="size-3.5" />{T.kindsTxn.payment}</Button>
          <Button size="sm" variant="secondary" onClick={() => setKind('transfer')} data-new-transfer><ArrowLeftRight className="size-3.5" />{T.kindsTxn.transfer}</Button>
        </div> : undefined}>
          <Loaded r={txns}>{(x) => x.items.length === 0 ? <EmptyState title={T.noTxns} /> : (
            <table className="w-full text-sm" data-treasury-txns>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{T.date}</th><th>{T.kind}</th><th>{T.from}</th><th>{T.other}</th><th>{T.amount}</th><th>{T.description}</th><th>{T.voucher}</th></tr></thead>
              <tbody className="divide-y divide-line">{x.items.map((v) => (
                <tr key={v.id} className="[&>td]:px-3 [&>td]:py-1.5" data-txn-row={v.reference ?? v.id}>
                  <td className="num">{fmt.date(v.date)}</td><td>{T.kindsTxn[v.kind]}{v.pos && <span className="ms-1" data-pos-txn={v.pos.code}><Badge tone={v.pos.settled ? 'success' : 'warning'}>{v.pos.code} · {v.pos.settled ? t.pos.settled : t.pos.pending}</Badge></span>}</td><td className="font-mono text-xs">{v.treasury.code}</td>
                  <td className="num text-xs">{v.kind === 'transfer' ? <span className="font-mono">{v.toTreasury}</span> : `${v.counterAccount ?? ''} ${v.counterDetails.filter(Boolean).join(' · ')}`}</td>
                  <td className="num">{fmt.num(Number(v.amount))}</td><td className="text-xs">{v.description ?? v.reference ?? '—'}</td>
                  <td><button type="button" className="text-xs text-accent-text underline-offset-2 hover:underline" onClick={() => navigate(`/finance/voucher/${v.voucher.id}`)}>{v.voucher.number ? `#${fmt.num(v.voucher.number)}` : `(${fmt.num(v.voucher.draftNo)})`}{fmt.sep}{(t.finance.states as Record<string, string>)[v.voucher.state] ?? v.voucher.state}</button></td>
                </tr>))}</tbody>
            </table>
          )}</Loaded>
        </Panel>
        {acc && <AccountDialog le={e.id} a={acc === 'new' ? null : acc} onClose={() => setAcc(null)} />}
        {kind && <TxnDialog le={e.id} kind={kind} accounts={d.accounts.filter((a) => a.active)} terminals={terminals} decimals={d.book.decimals} onClose={() => setKind(null)} />}
        {settings && <SettingsDialog le={e.id} s={d.settings} onClose={() => setSettings(false)} />}
      </div>
    )}</Loaded>
  );
}

function AccountDialog({ le, a, onClose }: { le: string; a: TAccount | null; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [code, setCode] = useState(a?.code ?? ''); const [name, setName] = useState(a?.name ?? '');
  const [kind, setKind] = useState<'bank' | 'cash' | 'petty'>(a?.kind ?? 'bank'); const [ledger, setLedger] = useState(a?.ledgerAccount ?? '111001');
  const [bankName, setBankName] = useState(a?.bankName ?? ''); const [accountNo, setAccountNo] = useState(a?.accountNo ?? ''); const [iban, setIban] = useState(a?.iban ?? '');
  const [active, setActive] = useState(a?.active ?? true);
  const [custodian, setCustodian] = useState(a?.custodianUserId ?? ''); const [ceiling, setCeiling] = useState(a?.ceiling ?? '');
  const people = useResource((signal) => api<{ items: { userId: string; displayName: string | null }[] }>('GET', '/company-core/people', { signal }), []);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={a ? `${T.edit} · ${a.code}` : T.addAccount} description={T.accountHelp} submitLabel={t.common.save} canSubmit={!!code.trim() && !!name.trim() && /^\d+$/.test(ledger) && (kind !== 'petty' || !!custodian)}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/treasury/accounts`, { body: { code: code.trim(), name: name.trim(), kind, ledgerAccount: ledger.trim(), bankName: kind === 'bank' ? bankName.trim() || null : null, accountNo: kind === 'bank' ? accountNo.trim() || null : null, iban: kind === 'bank' ? iban.replace(/\s+/g, '').toUpperCase() || null : null, active, custodianUserId: kind === 'petty' ? custodian : null, ceiling: kind === 'petty' && ceiling.trim() ? ceiling.replace(/[,٬\s]/g, '') : null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {a ? <p className="grid gap-1 text-sm">{T.code}<b className="font-mono">{a.code}</b></p> : <TextField label={T.code} value={code} onChange={setCode} dir="ltr" />}
        <TextField label={T.name} value={name} onChange={setName} />
        <SelectField label={T.kind} value={kind} onChange={(v) => { setKind(v as 'bank' | 'cash' | 'petty'); if (!a) setLedger(v === 'cash' ? '111003' : v === 'petty' ? '111005' : '111001'); }} options={[{ value: 'bank', label: T.kinds.bank }, { value: 'cash', label: T.kinds.cash }, { value: 'petty', label: T.kinds.petty }]} />
        <TextField label={T.ledgerAccount} value={ledger} onChange={setLedger} inputMode="numeric" dir="ltr" />
        {kind === 'petty' && <><SelectField label={T.custodian} value={custodian} onChange={setCustodian} options={[{ value: '', label: '—' }, ...(people.data?.items ?? []).map((p) => ({ value: p.userId, label: p.displayName ?? p.userId }))]} /><TextField label={T.ceiling} value={ceiling} onChange={setCeiling} inputMode="numeric" dir="ltr" /></>}
        {kind === 'bank' && <><TextField label={T.bankName} value={bankName} onChange={setBankName} /><TextField label={T.accountNo} value={accountNo} onChange={setAccountNo} dir="ltr" />
          <TextField label={T.iban} value={iban} onChange={setIban} dir="ltr" /></>}
      </div>
      {a && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(x) => setActive(x.target.checked)} />{T.active}</label>}
    </FormDialog>
  );
}

function SettingsDialog({ le, s, onClose }: { le: string; s: Overview['settings']; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [rcv, setRcv] = useState(s.receivable ?? ''); const [col, setCol] = useState(s.inCollection ?? ''); const [pay, setPay] = useState(s.payable ?? '');
  const ok = [rcv, col, pay].every((x) => /^\d{2,20}$/.test(x));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={T.chequeAccounts} description={T.chequeAccountsHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('PUT', `/finance/entities/${le}/treasury/settings`, { body: { receivable: rcv, inCollection: col, payable: pay } }); invalidate('finance'); onClose(); }}>
      <TextField label={T.receivableAcc} value={rcv} onChange={setRcv} dir="ltr" />
      <TextField label={T.inCollectionAcc} value={col} onChange={setCol} dir="ltr" />
      <TextField label={T.payableAcc} value={pay} onChange={setPay} dir="ltr" />
    </FormDialog>
  );
}

function TxnDialog({ le, kind, accounts, terminals, decimals, onClose }: { le: string; kind: Txn['kind']; accounts: TAccount[]; terminals: Terminal[]; decimals: number; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [date, setDate] = useState(today());
  const [from, setFrom] = useState(accounts[0]?.id ?? ''); const [to, setTo] = useState(accounts[1]?.id ?? '');
  const [counter, setCounter] = useState(''); const [detail, setDetail] = useState('');
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState('transfer');
  const [reference, setReference] = useState(''); const [description, setDescription] = useState('');
  /* F-9c: a card receipt on a terminal waits on its clearing account; its bank is the terminal's */
  const [terminal, setTerminal] = useState(terminals[0]?.id ?? '');
  const onPos = kind === 'receipt' && method === 'card' && terminals.length > 0 && !!terminal;
  const a = clean(amount);
  const okAmount = amountRe.test(a) && Number(a) > 0 && (a.split('.')[1]?.length ?? 0) <= decimals;
  const ok = okAmount && !!from && (kind === 'transfer' ? !!to && to !== from : /^\d{2,20}$/.test(counter));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={T.kindsTxn[kind]} description={T.txnHelp} submitLabel={T.record} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/treasury/txns`, { body: { kind, date, treasuryId: onPos ? terminals.find((x) => x.id === terminal)!.treasuryId : from, ...(onPos ? { posTerminalId: terminal } : {}), toTreasuryId: kind === 'transfer' ? to : null, counterAccount: kind === 'transfer' ? null : counter, counterDetails: kind === 'transfer' ? [] : [detail.trim() || null], amount: a, method, reference: reference.trim() || null, description: description.trim() || null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
        {onPos ? <SelectField label={t.pos.terminal} value={terminal} onChange={setTerminal} options={terminals.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />
          : <SelectField label={kind === 'receipt' ? T.into : T.from} value={from} onChange={setFrom} options={accounts.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />}
        {kind === 'transfer' ? <SelectField label={T.into} value={to} onChange={setTo} options={accounts.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} /> : <>
          <TextField label={kind === 'receipt' ? T.fromAccount : T.toAccount} hint={T.counterHint} value={counter} onChange={setCounter} inputMode="numeric" dir="ltr" />
          <TextField label={T.detail} value={detail} onChange={setDetail} dir="ltr" />
        </>}
        <TextField label={T.amount} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" />
        <SelectField label={T.method} value={method} onChange={setMethod} options={(['transfer', 'cash', 'card', 'other'] as const).map((m) => ({ value: m, label: T.methods[m] }))} />
        <TextField label={T.reference} value={reference} onChange={setReference} />
        <TextField label={T.description} value={description} onChange={setDescription} />
      </div>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- cheques */
export function ChequesView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const T = t.treasury;
  const [dir, setDir] = useState<'received' | 'issued'>('received');
  const [state, setState] = useState('open');
  const qs = new URLSearchParams({ direction: dir, ...(state ? { state } : {}) }).toString();
  const r = useResource((signal) => api<{ items: Cheque[]; can: { write: boolean } }>('GET', `/finance/entities/${e.id}/cheques?${qs}`, { signal }), [e.id, qs], ['finance']);
  const ov = useResource((signal) => api<Overview>('GET', `/finance/entities/${e.id}/treasury`, { signal }), [e.id], ['finance']);
  const [adding, setAdding] = useState(false);
  const [stepOf, setStepOf] = useState<{ c: Cheque; step: CStep } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const banks = (ov.data?.accounts ?? []).filter((a) => a.active && a.kind === 'bank');
  /* F-9h: picked cheques (their total and average due date), one step for all, the deposit slip, a series, the report */
  const [view, setView] = useState<'list' | 'report'>('list');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [batch, setBatch] = useState<'deposit' | 'clear' | 'bounce' | null>(null);
  const [series, setSeries] = useState(false);
  const [printing, setPrinting] = useState<Cheque | null>(null);
  const dec = ov.data?.book.decimals ?? 0;
  const pick = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  useEffect(() => { setPicked(new Set()); }, [qs]);
  const soon = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  return (
    <Panel flush title={T.cheques} icon={<Banknote className="size-4" />}>
      {/* the views, directions and actions in a row of their own, wrapping on a phone */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2" data-cheques-toolbar>
      <Segmented ariaLabel={T.ops.view} value={view} onChange={(v) => setView(v as typeof view)} options={[{ value: 'list', label: T.ops.list }, { value: 'report', label: T.ops.report }]} />
      <Segmented ariaLabel={T.cheques} value={dir} onChange={(v) => setDir(v as typeof dir)} options={[{ value: 'received', label: T.directions.received }, { value: 'issued', label: T.directions.issued }]} />
      <select aria-label={T.state} value={state} onChange={(x) => setState(x.target.value)} className={field}><option value="open">{T.openOnly}</option><option value="">{T.allStates}</option></select>
      {r.data?.can.write && <Button size="sm" variant="ghost" onClick={() => setSeries(true)} data-new-series>{T.ops.series}</Button>}
      {r.data?.can.write && <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-cheque><Plus className="size-3.5" />{dir === 'received' ? T.receiveCheque : T.issueCheque}</Button>}
      </div>
      {view === 'report' ? <ChequeReportView e={e} decimals={dec} /> :
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={T.noCheques} /> : (<>
        <PickedBar items={d.items.filter((c) => picked.has(c.id))} write={d.can.write} decimals={dec} entityId={e.id} onBatch={setBatch} onClear={() => setPicked(new Set())} />
        <div className="overflow-x-auto"><table className="w-full min-w-[44rem] text-sm" data-cheques>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th className="w-8"><input type="checkbox" aria-label={T.ops.pickAll} checked={d.items.length > 0 && d.items.every((c) => picked.has(c.id))} onChange={(x) => setPicked(new Set(x.target.checked ? d.items.map((c) => c.id) : []))} /></th><th>{T.number}</th><th>{T.bankName}</th><th>{T.due}</th><th>{T.party}</th><th>{T.amount}</th><th>{T.state}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((c) => (
            <Fragment key={c.id}>
              <tr className={cn('[&>td]:px-3 [&>td]:py-1.5', picked.has(c.id) && 'bg-accent-soft/40')} data-cheque-row={c.number}>
                <td><input type="checkbox" aria-label={c.number} checked={picked.has(c.id)} onChange={() => pick(c.id)} data-pick /></td>
                <td className="font-mono text-xs"><button type="button" className="hover:underline" onClick={() => setOpen(open === c.id ? null : c.id)}>{c.series ? `${c.series}/` : ''}{c.number}</button>
                  {c.sayadId && <span className="block font-sans text-2xs text-fg-2" data-sayad>{T.sayad}: <span dir="ltr">{c.sayadId}</span></span>}
                  {c.replacedById && <span className="block font-sans text-2xs text-fg-2" data-replaced-by>{T.replacedBy}: <span dir="ltr">{d.items.find((x) => x.id === c.replacedById)?.number ?? '…'}</span></span>}
                  {c.replacesId && <span className="block font-sans text-2xs text-fg-2" data-replaces>{T.replaces}: <span dir="ltr">{d.items.find((x) => x.id === c.replacesId)?.number ?? '…'}</span></span>}</td>
                <td className="text-xs">{c.bankName ?? '—'}</td>
                <td className={cn('num', c.steps.length > 0 && c.dueDate <= soon && 'font-semibold text-warning')}>{fmt.date(c.dueDate)}</td>
                <td className="num text-xs" dir="ltr">{c.partyAccount} {c.partyDetails.filter(Boolean).join(" · ")}</td>
                <td className="num">{fmt.num(Number(c.amount))}</td>
                <td><span data-cheque-state={c.state}><Badge tone={STATE_TONE[c.state]}>{T.states[c.state]}</Badge></span></td>
                <td className="whitespace-nowrap text-end">{d.can.write && c.steps.map((s) => <Button key={s} size="sm" variant="ghost" onClick={() => setStepOf({ c, step: s })} data-step={s}>{c.direction === 'issued' && s === 'return' ? T.ops.returnIssued : T.steps[s]}</Button>)}
                  {d.can.write && c.direction === 'issued' && c.state === 'issued' && <Button size="sm" variant="ghost" onClick={() => setPrinting(c)} data-print-cheque>{T.pr.print}{(c.printCount ?? 0) > 0 && <span className="ms-1 text-2xs text-fg-3" data-print-count>×{c.printCount}</span>}</Button>}</td>
              </tr>
              {open === c.id && <tr><td colSpan={8} className="bg-surface-2 px-3 py-2">
                <ol className="space-y-0.5 text-xs" data-cheque-history>{c.history.map((h, i) => <li key={i}><b>{(T.events as Record<string, string>)[h.step] ?? h.step}</b>{fmt.sep}{fmt.date(h.date)}{fmt.sep}{T.states[h.to as CState]}{h.note ? ` — ${h.note}` : ''}{fmt.sep}<button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${h.voucherId}`)}>{T.voucher}</button></li>)}</ol>
              </td></tr>}
            </Fragment>))}</tbody>
        </table></div>
        {batch && <BatchDialog le={e.id} step={batch} items={d.items.filter((c) => picked.has(c.id))} banks={banks} onClose={(ok) => { setBatch(null); if (ok) setPicked(new Set()); }} />}
      </>)}</Loaded>}
      {printing && <PrintChequeDialog le={e.id} c={printing} banks={ov.data?.accounts ?? []} book={ov.data?.book ?? null} manage={!!ov.data?.can.manage} onClose={() => setPrinting(null)} />}
      {series && <SeriesDialog le={e.id} dir={dir} banks={banks} decimals={dec} calendar={ov.data?.book.calendar ?? 'gregorian'} onClose={() => setSeries(false)} />}
      {adding && <ChequeDialog le={e.id} dir={dir} banks={banks} decimals={ov.data?.book.decimals ?? 0} onClose={() => setAdding(false)} />}
      {stepOf && (stepOf.step === 'replace' ? <ReplaceDialog c={stepOf.c} onClose={() => setStepOf(null)} /> : <StepDialog c={stepOf.c} step={stepOf.step} banks={banks} onClose={() => setStepOf(null)} />)}
      {dir === 'issued' && <ChequeBooks e={e} banks={banks} />}
    </Panel>
  );
}

/* F-9h: what is picked — its count, exact total and average due date (TR-16); one step for all (TR-10); the deposit slip */
function PickedBar({ items, write, decimals, entityId, onBatch, onClear }: { items: Cheque[]; write: boolean; decimals: number; entityId: string; onBatch: (s: 'deposit' | 'clear' | 'bounce') => void; onClear: () => void }) {
  const { t, fmt } = useT();
  const T = t.treasury;
  const [slip, setSlip] = useState(false);
  useEffect(() => { if (!slip) return; const id = window.setTimeout(() => { window.print(); setSlip(false); }, 50); return () => window.clearTimeout(id); }, [slip]);
  if (!items.length) return null;
  const total = sumAmounts(items.map((c) => c.amount), decimals);
  const avg = averageDue(items);
  /* a step offered to all only when every picked cheque can take it */
  const common = (['deposit', 'clear', 'bounce'] as const).filter((s) => items.every((c) => c.steps.includes(s)));
  const slipOk = items.every((c) => c.direction === 'received' && (c.state === 'in-hand' || c.state === 'bounced'));
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-accent-soft/30 px-3 py-2 text-sm" data-picked>
      <span data-picked-sum>{fill(T.ops.pickedN, { n: fmt.num(items.length), a: fmt.dec(total) })}</span>
      {avg && <span className="text-xs text-fg-2" data-average-due>{fill(T.ops.averageDue, { d: fmt.date(avg) })}</span>}
      <span className="ms-auto flex flex-wrap gap-1.5">
        {write && common.map((s) => <Button key={s} size="sm" variant="secondary" onClick={() => onBatch(s)} data-batch={s}>{fill(T.ops.batchStep, { s: T.steps[s] })}</Button>)}
        {slipOk && <Button size="sm" variant="ghost" onClick={() => setSlip(true)} data-slip>{T.ops.slip}</Button>}
        <Button size="sm" variant="ghost" onClick={onClear}>{T.ops.unpick}</Button>
      </span>
      {slip && <PrintDocument title={T.ops.slipTitle} entityId={entityId} meta={[{ label: T.ops.slipCount, value: fmt.num(items.length) }, { label: T.amount, value: fmt.dec(total) }]}>
        <PrintSection>
          <table className="w-full text-sm" data-slip-table><thead><tr className="[&>th]:border-b [&>th]:py-1 [&>th]:text-start"><th>#</th><th>{T.number}</th><th>{T.sayad}</th><th>{T.bankName}</th><th>{T.due}</th><th>{T.amount}</th></tr></thead>
            <tbody>{items.map((c, i) => <tr key={c.id} className="[&>td]:py-1"><td>{fmt.num(i + 1)}</td><td dir="ltr">{c.number}</td><td dir="ltr">{c.sayadId ?? ''}</td><td>{c.bankName ?? ''}</td><td>{fmt.date(c.dueDate)}</td><td className="text-end">{fmt.dec(c.amount)}</td></tr>)}</tbody>
            <tfoot><tr className="[&>td]:border-t [&>td]:py-1 font-semibold"><td colSpan={5}>{T.ops.total}</td><td className="text-end">{fmt.dec(total)}</td></tr></tfoot></table>
        </PrintSection>
        <PrintSignatures boxes={[{ key: 'by', title: T.ops.slipBy, name: '', date: '' }, { key: 'bank', title: T.ops.slipBank, name: '', date: '' }]} />
      </PrintDocument>}
    </div>
  );
}

function BatchDialog({ le, step, items, banks, onClose }: { le: string; step: 'deposit' | 'clear' | 'bounce'; items: Cheque[]; banks: TAccount[]; onClose: (ok: boolean) => void }) {
  const { t, fmt } = useT();
  const T = t.treasury;
  const toast = useToast();
  const needBank = step === 'deposit' || (step === 'clear' && items.some((c) => c.direction === 'received' && c.state === 'in-hand'));
  const [date, setDate] = useState(today()); const [bank, setBank] = useState(banks[0]?.id ?? ''); const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(false); }} title={fill(T.ops.batchTitle, { s: T.steps[step], n: fmt.num(items.length) })} description={T.ops.batchHelp} submitLabel={T.steps[step]} canSubmit={!needBank || !!bank}
      onSubmit={async () => {
        const x = await api<{ done: { id: string }[]; failed: { id: string; reason: string }[] }>('POST', `/finance/entities/${le}/cheques/batch-step`, { body: { items: items.map((c) => ({ id: c.id, expectedVersion: c.version })), step, date, treasuryId: needBank ? bank : null, note: note.trim() || null } });
        invalidate('finance');
        toast(fill(T.ops.batchDone, { d: fmt.num(x.done.length), f: fmt.num(x.failed.length) }), x.failed.length ? 'danger' : undefined);
        onClose(true);
      }}>
      <ul className="max-h-40 overflow-auto text-xs" data-batch-list>{items.map((c) => <li key={c.id} className="flex justify-between gap-2"><span dir="ltr">{c.number}</span><span>{fmt.date(c.dueDate)}</span><span className="num">{fmt.dec(c.amount)}</span></li>)}</ul>
      <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
      {needBank && <SelectField label={T.bank} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />}
      <TextField label={T.note} value={note} onChange={setNote} optional />
    </FormDialog>
  );
}

/* TR-06: a series of cheques — first number and count, first due date and months between, an amount each or a total */
function SeriesDialog({ le, dir, banks, decimals, calendar, onClose }: { le: string; dir: 'received' | 'issued'; banks: TAccount[]; decimals: number; calendar: 'persian' | 'gregorian'; onClose: () => void }) {
  const { t, fmt } = useT();
  const T = t.treasury;
  const [first, setFirst] = useState(''); const [count, setCount] = useState('12'); const [due, setDue] = useState(today()); const [every, setEvery] = useState('1');
  const [mode, setMode] = useState<'each' | 'total'>('each'); const [amount, setAmount] = useState('');
  const [bankName, setBankName] = useState(''); const [party, setParty] = useState(dir === 'received' ? '111201' : '211001'); const [detail, setDetail] = useState('');
  const [bank, setBank] = useState(banks[0]?.id ?? ''); const [date, setDate] = useState(today());
  const plan = { firstNumber: clean(first), count: Number(clean(count)), firstDue: due, everyMonths: Number(clean(every)), ...(mode === 'each' ? { amount: clean(amount) } : { total: clean(amount) }) };
  const res = chequeSeries(plan, decimals, calendar);
  const ok = !('issue' in res) && /^\d{2,20}$/.test(party) && (dir === 'received' || !!bank);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={T.ops.seriesTitle} description={T.ops.seriesHelp} submitLabel={'issue' in res ? T.ops.series : fill(T.ops.seriesSave, { n: fmt.num(res.rows.length) })} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/cheques/series`, { body: { plan, direction: dir, bankName: bankName.trim() || null, date, partyAccount: party, partyDetails: [detail.trim() || null], treasuryId: dir === 'issued' ? bank : null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={T.ops.firstNumber} value={first} onChange={setFirst} dir="ltr" inputMode="numeric" />
        <TextField label={T.ops.count} value={count} onChange={setCount} dir="ltr" inputMode="numeric" />
        <TextField label={T.ops.everyMonths} value={every} onChange={setEvery} dir="ltr" inputMode="numeric" />
        <label className="grid gap-1 text-sm">{T.ops.firstDue}<input type="date" className={field} value={due} onChange={(x) => setDue(x.target.value)} aria-label={T.ops.firstDue} dir="ltr" /></label>
        <SelectField label={T.ops.amountMode} value={mode} onChange={(v) => setMode(v as typeof mode)} options={[{ value: 'each', label: T.ops.each }, { value: 'total', label: T.ops.totalSplit }]} />
        <TextField label={mode === 'each' ? T.ops.each : T.ops.totalSplit} value={amount} onChange={setAmount} dir="ltr" inputMode="numeric" />
        <TextField label={T.party} value={party} onChange={setParty} dir="ltr" inputMode="numeric" />
        <TextField label={T.detail} value={detail} onChange={setDetail} dir="ltr" optional />
        {dir === 'received' ? <TextField label={T.bankName} value={bankName} onChange={setBankName} optional /> : <SelectField label={T.bank} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />}
        <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
      </div>
      {!('issue' in res) && <div className="max-h-48 overflow-auto rounded-lg border border-line" data-series-preview><table className="w-full text-xs"><thead className="sticky top-0 bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start"><th>#</th><th>{T.number}</th><th>{T.due}</th><th>{T.amount}</th></tr></thead>
        <tbody className="divide-y divide-line">{res.rows.map((x, i) => <tr key={x.number} className="[&>td]:px-2 [&>td]:py-0.5" data-series-row={x.number}><td>{fmt.num(i + 1)}</td><td dir="ltr">{x.number}</td><td>{fmt.date(x.dueDate)}</td><td className="num">{fmt.dec(x.amount)}</td></tr>)}</tbody></table></div>}
    </FormDialog>
  );
}

/* TR-20: received cheques in hand and at the bank, the company's own not cleared; due today or not; with the average due */
function ChequeReportView({ e, decimals }: { e: Entity; decimals: number }) {
  const { t, fmt } = useT();
  const T = t.treasury;
  const [day, setDay] = useState(today());
  const r = useResource(async (signal) => {
    const [a, b] = await Promise.all(['received', 'issued'].map((d) => api<{ items: Cheque[] }>('GET', `/finance/entities/${e.id}/cheques?direction=${d}&state=open`, { signal })));
    return [...a!.items, ...b!.items];
  }, [e.id], ['finance']);
  return (
    <div className="flex flex-col gap-2" data-cheque-report>
      <div className="flex flex-wrap items-end gap-2 border-b border-line px-4 py-2"><p className="me-auto max-w-xl text-xs text-fg-2">{T.ops.reportHelp}</p>
        <label className="grid gap-1 text-xs">{T.ops.dueOn}<input type="date" className={field} value={day} onChange={(x) => x.target.value && setDay(x.target.value)} aria-label={T.ops.dueOn} dir="ltr" /></label>
        <Button size="sm" variant="ghost" onClick={() => window.print()}>{t.assets.reg.print}</Button></div>
      <Loaded r={r}>{(items) => (
        <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm" data-report-table>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{T.ops.group}</th><th>{T.ops.due}</th><th>{T.ops.notDue}</th><th>{T.ops.total}</th><th>{T.ops.averageDueCol}</th></tr></thead>
          <tbody className="divide-y divide-line">{chequeReport(items, day, decimals).map((g) => (
            <tr key={g.group} className="[&>td]:px-3 [&>td]:py-1.5" data-report-row={g.group}>
              <td>{T.ops.groups[g.group]}</td>
              <td className={cn('num', g.due.count > 0 && 'font-semibold text-warning')} data-col="due">{fmt.dec(g.due.amount)} <span className="text-2xs text-fg-2">({fmt.num(g.due.count)})</span></td>
              <td className="num" data-col="notDue">{fmt.dec(g.notDue.amount)} <span className="text-2xs text-fg-2">({fmt.num(g.notDue.count)})</span></td>
              <td className="num font-semibold" data-col="total">{fmt.dec(g.total.amount)}</td>
              <td className="num" data-col="avg">{g.averageDue ? fmt.date(g.averageDue) : '—'}</td>
            </tr>))}</tbody>
        </table></div>)}</Loaded>
    </div>
  );
}

/* F-9j (TR-14): a cheque printed on its leaf: date, amount in figures and in words, payee, Sayad ID, each at its place
   (millimetres from the leaf's top and left edge) from the bank's layout or the default of its kind; the layout is
   adjusted here by whoever sets up the treasury, after a test print */
/* the cheque's date and amount in the book's country (an Iranian cheque in the Persian calendar and digits, a French one
   in dd/mm/yyyy), whatever the language of the screen (AU-12) */
const chequeFormat = (standard: 'ir' | 'fr' | undefined) => {
  const loc = standard === 'fr' ? 'fr-FR' : 'fa-IR-u-ca-persian';
  const date = new Intl.DateTimeFormat(loc, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  return { date: (iso: string) => date.format(new Date(`${iso}T00:00:00Z`)), amount: (v: string, decimals: number) => new Intl.NumberFormat(standard === 'fr' ? 'fr-FR' : 'fa-IR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v as unknown as number) };
};
/* a millimetre field that takes Persian digits and decimals as typed, and gives a number once it reads as one (AU-19) */
function MmInput({ value, onChange, label, width = 'w-16' }: { value: number; onChange: (n: number) => void; label: string; width?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText((t) => (Number(clean(t).replace('٫', '.')) === value ? t : String(value))); }, [value]);
  return <input className={cn(field, width)} value={text} onChange={(x) => { setText(x.target.value); const n = Number(clean(x.target.value).replace('٫', '.')); if (x.target.value.trim() && Number.isFinite(n)) onChange(n); }} dir="ltr" inputMode="decimal" aria-label={label} />;
}

/* F-9j (TR-14), F-9l: a cheque printed on its leaf: date, amount in figures and in words, payee, Sayad ID, each at its
   place (millimetres from the leaf's top and left edge) from the bank's layout or the default of its kind. The leaf is
   printed alone at the page's corner (outside the dialog, AU-02), kept until the print is done (AU-17); each print is
   recorded, a reprint with its reason (AU-11) */
function PrintChequeDialog({ le, c, banks, book, manage, onClose }: { le: string; c: Cheque; banks: (TAccount & { chequeLayout?: ChequeLayout | null })[]; book: { standard?: 'ir' | 'fr'; currency?: string; decimals: number } | null; manage: boolean; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury; const P = T.pr;
  const bank = banks.find((b) => b.id === c.treasuryId);
  const saved = bank?.chequeLayout ?? null;
  const [kind, setKind] = useState<'sayad' | 'legacy'>(c.sayadId ? 'sayad' : 'legacy');
  const [layout, setLayout] = useState<ChequeLayout>(saved ?? CHEQUE_LAYOUTS[c.sayadId ? 'sayad' : 'legacy']);
  const [payee, setPayee] = useState(c.printedPayee ?? c.partyName ?? '');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [go, setGo] = useState(false);
  const toast = useToast();
  const reprint = (c.printCount ?? 0) > 0;
  /* the print record first; the leaf is put on the page and taken away only after the print dialog is done */
  const printNow = async () => {
    await api('POST', `/finance/cheques/${c.id}/printed`, { body: { payee: payee.trim(), reason: reprint ? reason.trim() : null } });
    setGo(true);
    await new Promise((r) => window.setTimeout(r, 30)); await new Promise((r) => requestAnimationFrame(() => r(null)));
    const done = new Promise<void>((r) => { const end = () => { window.removeEventListener('afterprint', end); r(); }; window.addEventListener('afterprint', end); window.setTimeout(end, 60_000); });
    window.print();
    await Promise.race([done, new Promise((r) => window.setTimeout(r, 500))]);
    setGo(false); invalidate('finance');
  };
  const lang = book?.standard === 'fr' ? 'fr' : 'fa';
  const cf = chequeFormat(book?.standard);
  const words = amountInWords(c.amount, book?.currency ?? 'IRR', lang);
  const issue = layoutIssue(layout);
  const text: Record<ChequeField, string> = { date: cf.date(c.dueDate), amount: cf.amount(sumAmounts([c.amount], book?.decimals ?? 0), book?.decimals ?? 0), words, payee, sayad: c.sayadId ?? '', note };
  const setField = (f: ChequeField, k: 'top' | 'start' | 'width', n: number) => setLayout((l) => ({ ...l, fields: { ...l.fields, [f]: l.fields[f] ? { ...l.fields[f]!, [k]: n } : null } }));
  const save = async () => { try { await api('PUT', `/finance/entities/${le}/treasury/${c.treasuryId}/cheque-layout`, { body: { layout } }); invalidate('finance'); toast(t.common.saved); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  /* another kind of leaf replaces the layout: asked first when this bank has its own (AU-21) */
  const pickKind = (v: 'sayad' | 'legacy') => { if (saved && !window.confirm(P.replaceSaved)) return; setKind(v); setLayout(CHEQUE_LAYOUTS[v]); };
  const leaf = (print: boolean) => (
    <div className={print ? 'pax-cheque-leaf' : 'relative mx-auto origin-top-left overflow-hidden rounded border border-dashed border-line bg-white text-black'} style={{ width: `${layout.width}mm`, height: `${layout.height}mm`, position: 'relative', background: '#fff', color: '#000' }} data-cheque-leaf={print ? 'print' : 'screen'}>
      {(Object.keys(layout.fields) as ChequeField[]).map((f) => layout.fields[f] && text[f] ? (
        <div key={f} data-cheque-field={f} dir={f === 'words' || f === 'payee' || f === 'note' ? 'auto' : 'ltr'} style={{ position: 'absolute', top: `${layout.fields[f]!.top}mm`, left: `${layout.fields[f]!.start}mm`, width: `${layout.fields[f]!.width}mm`, fontSize: f === 'words' ? '10pt' : '11pt', lineHeight: 1.2, whiteSpace: 'normal' }}>{f === 'amount' ? `${text[f]}#` : text[f]}</div>) : null)}
    </div>);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={fill(P.title, { n: c.number })} description={P.help} submitLabel={reprint ? P.reprint : P.print} canSubmit={!issue && payee.trim().length > 1 && (!reprint || reason.trim().length >= 3)} onSubmit={printNow}>
      {/* the leaf at its real size when it fits, scaled down to the dialog on a phone (zoom keeps the layout's room right) */}
      <div style={{ zoom: Math.min(1, (Math.min(window.innerWidth, 720) - 72) / (layout.width * 3.7795)) }} data-leaf-zoom>{leaf(false)}</div>
      <p className="text-xs text-fg-2" data-words>{words}</p>
      {reprint && <p className="text-xs text-warning" data-printed-before>{fill(P.printedBefore, { n: String(c.printCount) })}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={P.payee} value={payee} onChange={setPayee} />
        <TextField label={P.note} value={note} onChange={setNote} optional />
        {reprint && <TextField label={P.reprintReason} value={reason} onChange={setReason} />}
      </div>
      {c.partyName && payee.trim() && payee.trim() !== c.partyName && <p className="text-xs text-warning" data-payee-differs>{fill(P.payeeDiffers, { p: c.partyName })}</p>}
      {manage && c.treasuryId && <details className="rounded-lg border border-line p-2 text-xs" data-layout>
        <summary className="cursor-pointer font-semibold">{P.layout}</summary>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <SelectField label={P.kind} value={kind} onChange={(v) => pickKind(v as 'sayad' | 'legacy')} options={[{ value: 'sayad', label: P.kinds.sayad }, { value: 'legacy', label: P.kinds.legacy }]} />
          {(['width', 'height'] as const).map((k) => <label key={k} className="grid gap-1">{P[k]}<MmInput value={layout[k]} onChange={(n) => setLayout((l) => ({ ...l, [k]: n }))} label={P[k]} width="w-20" /></label>)}
        </div>
        <table className="mt-2 w-full"><thead><tr className="text-fg-2 [&>th]:text-start"><th>{P.field}</th><th>{P.top}</th><th>{P.start}</th><th>{P.fieldWidth}</th></tr></thead>
          <tbody>{(Object.keys(layout.fields) as ChequeField[]).filter((f) => layout.fields[f]).map((f) => <tr key={f} data-layout-row={f}><td>{P.fields[f]}</td>{(['top', 'start', 'width'] as const).map((k) => <td key={k}><MmInput value={layout.fields[f]![k]} onChange={(n) => setField(f, k, n)} label={`${P.fields[f]} ${P[k === 'width' ? 'fieldWidth' : k]}`} /></td>)}</tr>)}</tbody></table>
        {issue && <p className="mt-1 text-danger" data-layout-issue>{issue === 'size' ? P.badSize : fill(P.badField, { f: P.fields[issue as ChequeField] ?? issue })}</p>}
        <Button size="sm" variant="secondary" className="mt-2" disabled={!!issue} onClick={() => void save()} data-save-layout>{P.saveLayout}</Button>
      </details>}
      {go && createPortal(<div id="pax-cheque" className="hidden print:block">
        <style>{`@media print { @page { size: ${layout.width}mm ${layout.height}mm; margin: 0; } html, body { background: #fff !important; margin: 0 !important; } body > *:not(#pax-cheque) { display: none !important; } #pax-cheque { display: block !important; position: fixed; top: 0; left: 0; width: ${layout.width}mm; height: ${layout.height}mm; margin: 0; color: #000; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
        {leaf(true)}
      </div>, document.body)}
    </FormDialog>
  );
}

/* F-9a TR-02: the cheque books of each bank account, their leaves used, spoiled and free; a spoiled leaf is recorded */
interface CBook { id: string; treasuryId: string; bank: string; series: string | null; firstNo: string; leaves: number; sayad: boolean; receivedOn: string | null; state: 'active' | 'closed'; used: number; spoiled: number; free: number; nextFree: string | null }
function ChequeBooks({ e, banks }: { e: Entity; banks: TAccount[] }) {
  const { t, fmt } = useT();
  const T = t.treasury;
  const r = useResource((signal) => api<{ items: CBook[]; can: { manage: boolean; write: boolean } }>('GET', `/finance/entities/${e.id}/cheque-books`, { signal }), [e.id], ['finance']);
  const [adding, setAdding] = useState(false);
  const [spoiling, setSpoiling] = useState<CBook | null>(null);
  const setState = async (b: CBook) => { await api('POST', `/finance/cheque-books/${b.id}/state`, { body: { state: b.state === 'active' ? 'closed' : 'active' } }); invalidate('finance'); };
  return (
    <div className="border-t border-line" data-cheque-books>
      <div className="flex items-center justify-between gap-2 px-3 py-2"><h3 className="flex items-center gap-2 text-sm font-semibold"><BookCopy className="size-4" />{T.books.title}</h3>
        {r.data?.can.manage && <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus className="size-3.5" />{T.books.add}</Button>}</div>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <p className="px-3 pb-3 text-xs text-fg-2">{T.books.none}</p> : (
        <table className="w-full text-sm"><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{T.bank}</th><th>{T.books.range}</th><th>{T.books.used}</th><th>{T.books.spoiled}</th><th>{T.books.free}</th><th>{T.books.next}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((b) => (
            <tr key={b.id} data-book={b.firstNo} className={cn('[&>td]:px-3 [&>td]:py-1.5', b.state === 'closed' && 'text-fg-3')}>
              <td className="text-xs">{b.bank}{b.sayad && <Badge tone="info" className="ms-1">{T.sayad}</Badge>}{b.state === 'closed' && <Badge tone="neutral" className="ms-1">{T.books.closed}</Badge>}</td>
              <td className="num text-xs" dir="ltr">{b.series ? `${b.series}/` : ''}{b.firstNo} – {String(Number(b.firstNo) + b.leaves - 1)}</td>
              <td className="num">{fmt.num(b.used)}</td><td className="num">{fmt.num(b.spoiled)}</td><td className="num" data-free>{fmt.num(b.free)}</td><td className="num text-xs" dir="ltr">{b.nextFree ?? '—'}</td>
              <td className="whitespace-nowrap text-end">{d.can.write && b.state === 'active' && b.free > 0 && <Button size="sm" variant="ghost" onClick={() => setSpoiling(b)}>{T.books.spoil}</Button>}
                {d.can.manage && <Button size="sm" variant="ghost" onClick={() => setState(b)}>{b.state === 'active' ? T.books.close : T.books.reopen}</Button>}</td>
            </tr>))}</tbody></table>
      )}</Loaded>
      {adding && <BookDialog le={e.id} banks={banks} onClose={() => setAdding(false)} />}
      {spoiling && <SpoilDialog b={spoiling} onClose={() => setSpoiling(null)} />}
    </div>
  );
}

function BookDialog({ le, banks, onClose }: { le: string; banks: TAccount[]; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [bank, setBank] = useState(banks[0]?.id ?? ''); const [series, setSeries] = useState(''); const [first, setFirst] = useState(''); const [leaves, setLeaves] = useState('25'); const [sayad, setSayad] = useState(true);
  const ok = !!bank && /^\d{1,15}$/.test(clean(first)) && Number(leaves) >= 1 && Number(leaves) <= 500;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={T.books.add} description={T.books.help} submitLabel={T.record} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/cheque-books`, { body: { treasuryId: bank, series: series.trim() || null, firstNo: clean(first), leaves: Number(leaves), sayad, receivedOn: today() } }); invalidate('finance'); }}>
      <SelectField label={T.bank} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />
      <div className="grid gap-3 sm:grid-cols-3"><TextField label={T.series} value={series} onChange={setSeries} dir="ltr" /><TextField label={T.books.first} value={first} onChange={setFirst} dir="ltr" inputMode="numeric" /><TextField label={T.books.leaves} value={leaves} onChange={(v) => setLeaves(clean(v))} dir="ltr" inputMode="numeric" /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sayad} onChange={(x) => setSayad(x.target.checked)} />{T.books.sayadBook}</label>
    </FormDialog>
  );
}

function SpoilDialog({ b, onClose }: { b: CBook; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [number, setNumber] = useState(b.nextFree ?? ''); const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={T.books.spoil} description={T.books.spoilHelp} submitLabel={T.books.spoil} canSubmit={/^\d{1,15}$/.test(clean(number)) && reason.trim().length >= 2}
      onSubmit={async () => { await api('POST', `/finance/cheque-books/${b.id}/spoil`, { body: { number: clean(number), reason: reason.trim(), date: today() } }); invalidate('finance'); }}>
      <TextField label={T.number} value={number} onChange={setNumber} dir="ltr" inputMode="numeric" />
      <TextField label={T.books.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}

/* F-9a TR-12: a new cheque in place of this one (another date, number or amount); the old one stays, linked to it */
function ReplaceDialog({ c, onClose }: { c: Cheque; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [number, setNumber] = useState(''); const [sayadId, setSayad] = useState(''); const [due, setDue] = useState(c.dueDate); const [date, setDate] = useState(today()); const [amount, setAmount] = useState(c.amount); const [note, setNote] = useState('');
  const a = clean(amount); const s = clean(sayadId).replace(/[\s-]/g, '');
  const ok = !!number.trim() && amountRe.test(a) && Number(a) > 0 && (!s || /^\d{16}$/.test(s));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(T.replaceTitle, { n: c.number })} description={T.stepHelp.replace} submitLabel={T.steps.replace} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/cheques/${c.id}/replace`, { body: { number: number.trim(), sayadId: s || null, dueDate: due, date, amount: a, note: note.trim() || null, expectedVersion: c.version } }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={T.newNumber} value={number} onChange={setNumber} dir="ltr" />
        <TextField label={T.sayad} value={sayadId} onChange={setSayad} dir="ltr" inputMode="numeric" />
        <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{T.due}<input type="date" className={field} value={due} onChange={(x) => setDue(x.target.value)} aria-label={T.due} dir="ltr" /></label>
        <TextField label={T.amount} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" />
        <TextField label={T.note} value={note} onChange={setNote} />
      </div>
    </FormDialog>
  );
}

function ChequeDialog({ le, dir, banks, decimals, onClose }: { le: string; dir: 'received' | 'issued'; banks: TAccount[]; decimals: number; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [number, setNumber] = useState(''); const [bankName, setBankName] = useState(''); const [bank, setBank] = useState(banks[0]?.id ?? '');
  const [due, setDue] = useState(today()); const [date, setDate] = useState(today());
  const [amount, setAmount] = useState(''); const [party, setParty] = useState(dir === 'received' ? '111201' : '211001'); const [detail, setDetail] = useState('');
  /* F-9a: the Sayad identifier and the other fields of the cheque */
  const [sayadId, setSayad] = useState(''); const [series, setSeries] = useState(''); const [branch, setBranch] = useState(''); const [accountNo, setAccountNo] = useState(''); const [drawer, setDrawer] = useState('');
  const s = clean(sayadId).replace(/[\s-]/g, '');
  const a = clean(amount);
  const ok = (!s || /^\d{16}$/.test(s)) && !!number.trim() && amountRe.test(a) && Number(a) > 0 && (a.split('.')[1]?.length ?? 0) <= decimals && /^\d{2,20}$/.test(party) && (dir === 'received' || !!bank);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={dir === 'received' ? T.receiveCheque : T.issueCheque} description={dir === 'received' ? T.receivedHelp : T.issuedHelp} submitLabel={T.record} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/cheques`, { body: { direction: dir, number: number.trim(), bankName: dir === 'received' ? bankName.trim() || null : null, dueDate: due, date, amount: a, partyAccount: party, partyDetails: [detail.trim() || null], treasuryId: dir === 'issued' ? bank : null, sayadId: s || null, series: series.trim() || null, branch: branch.trim() || null, accountNo: accountNo.trim() || null, drawer: dir === 'received' ? drawer.trim() || null : null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={T.number} value={number} onChange={setNumber} dir="ltr" />
        {dir === 'received' ? <TextField label={T.bankName} value={bankName} onChange={setBankName} /> : <SelectField label={T.drawnOn} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />}
        <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{T.due}<input type="date" className={field} value={due} onChange={(x) => setDue(x.target.value)} aria-label={T.due} dir="ltr" /></label>
        <TextField label={T.amount} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" />
        <TextField label={T.partyAccount} value={party} onChange={setParty} inputMode="numeric" dir="ltr" />
        <TextField label={T.detail} value={detail} onChange={setDetail} dir="ltr" />
        <TextField label={T.sayad} value={sayadId} onChange={setSayad} dir="ltr" inputMode="numeric" error={s && !/^\d{16}$/.test(s) ? T.sayadHelp : undefined} />
        <TextField label={T.series} value={series} onChange={setSeries} dir="ltr" />
        {dir === 'received' && <><TextField label={T.branch} value={branch} onChange={setBranch} /><TextField label={T.accountNo} value={accountNo} onChange={setAccountNo} dir="ltr" /><TextField label={T.drawer} value={drawer} onChange={setDrawer} /></>}
      </div>
    </FormDialog>
  );
}

function StepDialog({ c, step, banks, onClose }: { c: Cheque; step: CStep; banks: TAccount[]; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const needBank = step === 'deposit' || (step === 'clear' && c.direction === 'received' && c.state === 'in-hand');
  const [date, setDate] = useState(today()); const [bank, setBank] = useState(banks[0]?.id ?? '');
  const [endorsee, setEndorsee] = useState('211001'); const [detail, setDetail] = useState(''); const [note, setNote] = useState('');
  /* F-9g (TR-11): a Sayad cheque given back by the endorsee says whether the transfer back is confirmed in the Sayad system */
  const [ownership, setOwnership] = useState<'' | 'confirmed' | 'pending' | 'not-applicable'>(c.sayadId ? '' : 'not-applicable');
  const ok = (!needBank || !!bank) && (step !== 'endorse' || /^\d{2,20}$/.test(endorsee)) && (step !== 'unendorse' || !!ownership);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${c.direction === 'issued' && step === 'return' ? T.ops.returnIssued : T.steps[step]} · ${c.number}`} description={c.direction === 'issued' && step === 'return' ? T.ops.returnIssuedHelp : (T.stepHelp as Record<string, string>)[step]} submitLabel={c.direction === 'issued' && step === 'return' ? T.ops.returnIssued : T.steps[step]} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/cheques/${c.id}/step`, { body: { step, date, treasuryId: needBank ? bank : null, endorseeAccount: step === 'endorse' ? endorsee : null, endorseeDetails: step === 'endorse' ? [detail.trim() || null] : [], ...(step === 'unendorse' ? { ownership } : {}), note: note.trim() || null, expectedVersion: c.version } }); invalidate('finance'); onClose(); }}>
      <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
      {needBank && <SelectField label={T.bank} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />}
      {step === 'endorse' && <><TextField label={T.endorsee} value={endorsee} onChange={setEndorsee} dir="ltr" /><TextField label={T.detail} value={detail} onChange={setDetail} dir="ltr" /></>}
      {step === 'unendorse' && <SelectField label={T.ownership} value={ownership} onChange={(v) => setOwnership(v as typeof ownership)} options={[...(c.sayadId ? [{ value: '', label: '—' }] : []), { value: 'confirmed', label: T.ownerships.confirmed }, { value: 'pending', label: T.ownerships.pending }, ...(c.sayadId ? [] : [{ value: 'not-applicable', label: T.ownerships['not-applicable'] }])]} />}
      <TextField label={T.note} value={note} onChange={setNote} />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- F-9b: guarantees given and received (TR-23, TR-24) */
type GKind = 'bank-guarantee' | 'cheque' | 'promissory-note';
type GPurpose = 'bid' | 'performance' | 'advance' | 'retention' | 'orders' | 'customs' | 'facility' | 'employee' | 'other';
type GState = 'active' | 'released' | 'forfeited';
type GStep = 'extend' | 'reduce' | 'release' | 'forfeit' | 'demand' | 'settle';
interface Guarantee { id: string; direction: 'given' | 'received'; kind: GKind; purpose: GPurpose; number: string; issuer: string | null; partyAccount: string; partyDetails: (string | null)[]; amount: string; current: string; collateral: string; demanded?: string; issuedOn: string; expiresOn: string | null; state: GState; expiring: boolean; expired: boolean; description: string | null; version: number; history: { step: string; date: string; amount: string | null; expiresOn: string | null; voucherId: string | null; note: string | null }[] }
const G_TONE: Record<GState, Tone> = { active: 'info', released: 'neutral', forfeited: 'danger' };

export function GuaranteesView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const G = t.guarantees;
  const [dir, setDir] = useState<'given' | 'received'>('given');
  const [state, setState] = useState('active');
  const qs = new URLSearchParams({ direction: dir, ...(state ? { state } : {}) }).toString();
  const r = useResource((signal) => api<{ items: Guarantee[]; expiring: number; can: { write: boolean } }>('GET', `/finance/entities/${e.id}/guarantees?${qs}`, { signal }), [e.id, qs], ['finance']);
  const ov = useResource((signal) => api<Overview>('GET', `/finance/entities/${e.id}/treasury`, { signal }), [e.id], ['finance']);
  const banks = (ov.data?.accounts ?? []).filter((a) => a.active && a.kind === 'bank');
  const [adding, setAdding] = useState(false);
  const [stepOf, setStepOf] = useState<{ g: Guarantee; step: GStep } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Panel flush title={G.title} icon={<ShieldCheck className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
      <Segmented ariaLabel={G.title} value={dir} onChange={(v) => setDir(v as typeof dir)} options={[{ value: 'given', label: G.directions.given }, { value: 'received', label: G.directions.received }]} />
      <select aria-label={G.state} value={state} onChange={(x) => setState(x.target.value)} className={field}><option value="active">{G.states.active}</option><option value="">{t.treasury.allStates}</option></select>
      {r.data?.can.write && <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus className="size-3.5" />{dir === 'given' ? G.addGiven : G.addReceived}</Button>}
    </div>}>
      <Loaded r={r}>{(d) => (
        <div>
          {d.expiring > 0 && <div className="border-b border-line p-3" data-guarantees-expiring><Badge tone="warning">{fill(G.expiringN, { n: fmt.num(d.expiring) })}</Badge></div>}
          {d.items.length === 0 ? <EmptyState title={G.none} /> : (
            <table className="w-full text-sm" data-guarantees>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{G.number}</th><th>{G.purpose}</th><th>{G.party}</th><th>{G.amount}</th><th>{G.expiresOn}</th><th>{G.state}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{d.items.map((g) => (
                <Fragment key={g.id}>
                  <tr className="[&>td]:px-3 [&>td]:py-1.5" data-guarantee={g.number}>
                    <td><button type="button" className="font-mono text-xs hover:underline" onClick={() => setOpen(open === g.id ? null : g.id)}>{g.number}</button><span className="block text-2xs text-fg-2">{G.kinds[g.kind]}{g.issuer ? ` · ${g.issuer}` : ''}</span></td>
                    <td className="text-xs">{G.purposes[g.purpose]}</td>
                    <td className="num text-xs" dir="ltr">{g.partyAccount} {g.partyDetails.filter(Boolean).join(' · ')}</td>
                    <td className="num">{fmt.num(Number(g.current))}{g.current !== g.amount && <span className="block text-2xs text-fg-2">{fill(G.ofAmount, { a: fmt.num(Number(g.amount)) })}</span>}{Number(g.collateral) > 0 && <span className="block text-2xs text-fg-2">{fill(G.collateralOf, { a: fmt.num(Number(g.collateral)) })}</span>}</td>
                    <td className={cn('num', g.expired ? 'font-semibold text-danger' : g.expiring && 'font-semibold text-warning')} data-expiry>{g.expiresOn ? fmt.date(g.expiresOn) : '—'}{g.expired && <span className="block text-2xs">{G.expired}</span>}</td>
                    <td><Badge tone={G_TONE[g.state]}>{G.states[g.state]}</Badge></td>
                    <td className="whitespace-nowrap text-end">{d.can.write && g.state === 'active' && (['demand', 'settle', 'extend', 'reduce', 'release', 'forfeit'] as GStep[]).map((s) => <Button key={s} size="sm" variant="ghost" onClick={() => setStepOf({ g, step: s })} data-gstep={s}>{G.steps[s]}</Button>)}</td>
                  </tr>
                  {open === g.id && <tr><td colSpan={7} className="bg-surface-2 px-3 py-2">
                    <ol className="space-y-0.5 text-xs" data-guarantee-history>{g.history.map((h, i) => <li key={i}><b>{(G.events as Record<string, string>)[h.step] ?? h.step}</b>{fmt.sep}{fmt.date(h.date)}{h.amount ? `${fmt.sep}${fmt.num(Number(h.amount))}` : ''}{h.expiresOn ? `${fmt.sep}${fmt.date(h.expiresOn)}` : ''}{h.note ? ` — ${h.note}` : ''}{h.voucherId && <>{fmt.sep}<button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${h.voucherId}`)}>{t.treasury.voucher}</button></>}</li>)}</ol>
                  </td></tr>}
                </Fragment>))}</tbody>
            </table>)}
        </div>
      )}</Loaded>
      {adding && <GuaranteeDialog le={e.id} dir={dir} banks={banks} onClose={() => setAdding(false)} />}
      {stepOf && <GuaranteeStepDialog g={stepOf.g} step={stepOf.step} banks={banks} onClose={() => setStepOf(null)} />}
    </Panel>
  );
}

function GuaranteeDialog({ le, dir, banks, onClose }: { le: string; dir: 'given' | 'received'; banks: TAccount[]; onClose: () => void }) {
  const { t } = useT();
  const G = t.guarantees;
  const [kind, setKind] = useState<GKind>(dir === 'given' ? 'bank-guarantee' : 'cheque');
  const [purpose, setPurpose] = useState<GPurpose>('performance');
  const [number, setNumber] = useState(''); const [issuer, setIssuer] = useState(''); const [bank, setBank] = useState(banks[0]?.id ?? '');
  const [party, setParty] = useState(dir === 'given' ? '111201' : '211001'); const [detail, setDetail] = useState('');
  const [amount, setAmount] = useState(''); const [issuedOn, setIssued] = useState(today()); const [expiresOn, setExpires] = useState('');
  const [collateral, setCollateral] = useState(''); const [fee, setFee] = useState('');
  const bg = dir === 'given' && kind === 'bank-guarantee';
  const a = clean(amount);
  const ok = !!number.trim() && amountRe.test(a) && Number(a) > 0 && /^\d{2,20}$/.test(party) && (!bg || !!bank) && (!expiresOn || expiresOn >= issuedOn);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={dir === 'given' ? G.addGiven : G.addReceived} description={dir === 'given' ? G.givenHelp : G.receivedHelp} submitLabel={t.treasury.record} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/guarantees`, { body: { direction: dir, kind, purpose, number: number.trim(), issuer: issuer.trim() || null, treasuryId: bg ? bank : null, partyAccount: party, partyDetails: [detail.trim() || null], amount: a, issuedOn, expiresOn: expiresOn || null, collateral: bg && clean(collateral) ? clean(collateral) : null, fee: bg && clean(fee) ? clean(fee) : null } }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label={G.kind} value={kind} onChange={(v) => setKind(v as GKind)} options={(['bank-guarantee', 'cheque', 'promissory-note'] as GKind[]).map((k) => ({ value: k, label: G.kinds[k] }))} />
        <SelectField label={G.purpose} value={purpose} onChange={(v) => setPurpose(v as GPurpose)} options={(['bid', 'performance', 'advance', 'retention', 'orders', 'customs', 'facility', 'employee', 'other'] as GPurpose[]).map((k) => ({ value: k, label: G.purposes[k] }))} />
        <TextField label={G.number} value={number} onChange={setNumber} dir="ltr" />
        {bg ? <SelectField label={G.issuingBank} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} /> : <TextField label={G.issuer} value={issuer} onChange={setIssuer} />}
        <TextField label={dir === 'given' ? G.beneficiary : G.giver} value={party} onChange={setParty} dir="ltr" inputMode="numeric" />
        <TextField label={t.treasury.detail} value={detail} onChange={setDetail} dir="ltr" />
        <TextField label={G.amount} value={amount} onChange={setAmount} dir="ltr" inputMode="numeric" />
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-sm">{G.issuedOn}<input type="date" className={field} value={issuedOn} onChange={(x) => setIssued(x.target.value)} aria-label={G.issuedOn} dir="ltr" /></label>
          <label className="grid gap-1 text-sm">{G.expiresOn}<input type="date" className={field} value={expiresOn} onChange={(x) => setExpires(x.target.value)} aria-label={G.expiresOn} dir="ltr" /></label>
        </div>
        {bg && <><TextField label={G.collateral} value={collateral} onChange={setCollateral} dir="ltr" inputMode="numeric" optional /><TextField label={G.fee} value={fee} onChange={setFee} dir="ltr" inputMode="numeric" optional /></>}
      </div>
    </FormDialog>
  );
}

function GuaranteeStepDialog({ g, step, banks, onClose }: { g: Guarantee; step: GStep; banks: TAccount[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const G = t.guarantees;
  const [date, setDate] = useState(today()); const [amount, setAmount] = useState(step === 'forfeit' ? g.current : ''); const [expiresOn, setExpires] = useState('');
  const [result, setResult] = useState(g.direction === 'given' ? '511110' : '621109'); const [bank, setBank] = useState(banks[0]?.id ?? ''); const [note, setNote] = useState('');
  const [used, setUsed] = useState('0');
  const [withdrawn, setWithdrawn] = useState(false);
  const a = clean(amount); const u = clean(used) || '0';
  const demanded = Number(g.demanded ?? 0);
  const ok = step === 'extend' ? !!expiresOn && (!g.expiresOn || expiresOn > g.expiresOn)
    : step === 'reduce' ? amountRe.test(a) && Number(a) > 0 && Number(a) < Number(g.current)
    : step === 'forfeit' ? amountRe.test(a) && Number(a) > 0 && Number(a) <= Number(g.current) && /^\d{2,20}$/.test(result) && (g.direction === 'given' || !!bank)
    : step === 'demand' ? amountRe.test(a) && Number(a) > 0 && Number(a) <= Number(g.current) - demanded
    : step === 'settle' ? amountRe.test(a) && Number(a) > 0 && Number(a) <= Number(g.current) && /^\d{2,20}$/.test(result) && (g.direction === 'given' ? amountRe.test(u) && Number(u) <= Number(g.collateral) && Number(u) <= Number(a) && (Number(u) === Number(a) || !!bank) : !!bank)
    /* F-9n (audit AU-G3): a release with a claim not settled says that the beneficiary withdrew it */
    : step === 'release' ? demanded === 0 || withdrawn : true;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${G.steps[step]} · ${g.number}`} description={G.stepHelp[step]} submitLabel={G.steps[step]} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/guarantees/${g.id}/step`, { body: { step, date, amount: step === 'reduce' || step === 'forfeit' || step === 'demand' || step === 'settle' ? a : null, ...(step === 'settle' && g.direction === 'given' ? { collateralUsed: u } : {}), ...(step === 'release' && demanded > 0 ? { claimWithdrawn: withdrawn } : {}), expiresOn: step === 'extend' ? expiresOn : null, resultAccount: step === 'forfeit' || step === 'settle' ? result : null, treasuryId: step === 'forfeit' || step === 'settle' ? bank || null : null, note: note.trim() || null, expectedVersion: g.version } }); invalidate('finance'); }}>
      <label className="grid gap-1 text-sm">{t.treasury.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={t.treasury.date} dir="ltr" /></label>
      {step === 'extend' && <label className="grid gap-1 text-sm">{G.newExpiry}<input type="date" className={field} value={expiresOn} onChange={(x) => setExpires(x.target.value)} aria-label={G.newExpiry} dir="ltr" /></label>}
      {(step === 'reduce' || step === 'forfeit' || step === 'demand' || step === 'settle') && <TextField label={step === 'reduce' ? G.reduceBy : step === 'demand' ? G.demandAmount : step === 'settle' ? G.settleAmount : G.forfeitAmount} value={amount} onChange={setAmount} dir="ltr" inputMode="numeric" />}
      {step === 'settle' && g.direction === 'given' && Number(g.collateral) > 0 && <TextField label={fill(G.collateralUsed, { c: fmt.num(Number(g.collateral)) })} value={used} onChange={setUsed} dir="ltr" inputMode="numeric" />}
      {step === 'release' && demanded > 0 && <label className="flex items-start gap-2 text-sm text-warning" data-claim-withdrawn><input type="checkbox" checked={withdrawn} onChange={(x) => setWithdrawn(x.target.checked)} className="mt-1" />{fill(G.claimWithdrawn, { a: fmt.num(demanded) })}</label>}
      {(step === 'demand' || step === 'settle') && demanded > 0 && <p className="text-xs text-fg-2" data-demanded>{fill(G.demandedN, { a: fmt.num(demanded) })}</p>}
      {(step === 'forfeit' || step === 'settle') && <><TextField label={g.direction === 'given' ? G.lossAccount : G.incomeAccount} value={result} onChange={setResult} dir="ltr" inputMode="numeric" />
        <SelectField label={g.direction === 'given' ? G.paidFrom : G.collectedTo} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} /></>}
      <TextField label={t.treasury.note} value={note} onChange={setNote} />
    </FormDialog>
  );
}
