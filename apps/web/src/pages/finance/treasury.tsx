/* Treasury, step F-2a (ADR-064): banks and cash boxes with their balances, receipts, payments and transfers, received
   and issued cheques through their allowed steps. Every event makes a system voucher (a draft that accounting checks
   and posts); its link opens the voucher. The rules are the server's (@pax/domain treasury.ts). */
import { Fragment, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Landmark, Plus, Settings2 } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, Segmented, cn, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField } from '@/lib/ui';
import { Loaded } from '../common';

interface Entity { id: string; can: { treasury?: boolean; treasuryManage?: boolean } }
interface Book { currency: string; decimals: number }
interface TAccount { id: string; code: string; name: string; kind: 'bank' | 'cash' | 'petty'; custodianUserId?: string | null; ceiling?: string | null; ledgerAccount: string; bankName: string | null; accountNo: string | null; iban: string | null; currency: string; active: boolean; balance: string }
interface Overview { book: Book & { standard: 'ir' | 'fr' }; accounts: TAccount[]; settings: { receivable: string | null; inCollection: string | null; payable: string | null }; can: { write: boolean; manage: boolean } }
interface Txn { id: string; kind: 'receipt' | 'payment' | 'transfer'; date: string; amount: string; method: string; reference: string | null; description: string | null; treasury: { code: string; name: string }; toTreasury: string | null; counterAccount: string | null; counterDetails: (string | null)[]; voucher: { id: string; state: string; number: number | null; draftNo: number } }
type CState = 'in-hand' | 'in-collection' | 'cleared' | 'bounced' | 'returned' | 'endorsed' | 'issued' | 'cancelled';
type CStep = 'deposit' | 'clear' | 'bounce' | 'return' | 'endorse' | 'cancel';
interface Cheque { id: string; direction: 'received' | 'issued'; number: string; bankName: string | null; dueDate: string; amount: string; partyAccount: string; partyDetails: (string | null)[]; state: CState; steps: CStep[]; description: string | null; version: number; history: { step: string; from: string | null; to: string; date: string; voucherId: string; note: string | null }[] }

const STATE_TONE: Record<CState, Tone> = { 'in-hand': 'info', 'in-collection': 'warning', cleared: 'success', bounced: 'danger', returned: 'neutral', endorsed: 'neutral', issued: 'info', cancelled: 'neutral' };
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
                  <td className="num">{fmt.date(v.date)}</td><td>{T.kindsTxn[v.kind]}</td><td className="font-mono text-xs">{v.treasury.code}</td>
                  <td className="num text-xs">{v.kind === 'transfer' ? <span className="font-mono">{v.toTreasury}</span> : `${v.counterAccount ?? ''} ${v.counterDetails.filter(Boolean).join(' · ')}`}</td>
                  <td className="num">{fmt.num(Number(v.amount))}</td><td className="text-xs">{v.description ?? v.reference ?? '—'}</td>
                  <td><button type="button" className="text-xs text-accent-text underline-offset-2 hover:underline" onClick={() => navigate(`/finance/voucher/${v.voucher.id}`)}>{v.voucher.number ? `#${fmt.num(v.voucher.number)}` : `(${fmt.num(v.voucher.draftNo)})`} · {(t.finance.states as Record<string, string>)[v.voucher.state] ?? v.voucher.state}</button></td>
                </tr>))}</tbody>
            </table>
          )}</Loaded>
        </Panel>
        {acc && <AccountDialog le={e.id} a={acc === 'new' ? null : acc} onClose={() => setAcc(null)} />}
        {kind && <TxnDialog le={e.id} kind={kind} accounts={d.accounts.filter((a) => a.active)} decimals={d.book.decimals} onClose={() => setKind(null)} />}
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

function TxnDialog({ le, kind, accounts, decimals, onClose }: { le: string; kind: Txn['kind']; accounts: TAccount[]; decimals: number; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [date, setDate] = useState(today());
  const [from, setFrom] = useState(accounts[0]?.id ?? ''); const [to, setTo] = useState(accounts[1]?.id ?? '');
  const [counter, setCounter] = useState(''); const [detail, setDetail] = useState('');
  const [amount, setAmount] = useState(''); const [method, setMethod] = useState('transfer');
  const [reference, setReference] = useState(''); const [description, setDescription] = useState('');
  const a = clean(amount);
  const okAmount = amountRe.test(a) && Number(a) > 0 && (a.split('.')[1]?.length ?? 0) <= decimals;
  const ok = okAmount && !!from && (kind === 'transfer' ? !!to && to !== from : /^\d{2,20}$/.test(counter));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={T.kindsTxn[kind]} description={T.txnHelp} submitLabel={T.record} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/treasury/txns`, { body: { kind, date, treasuryId: from, toTreasuryId: kind === 'transfer' ? to : null, counterAccount: kind === 'transfer' ? null : counter, counterDetails: kind === 'transfer' ? [] : [detail.trim() || null], amount: a, method, reference: reference.trim() || null, description: description.trim() || null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
        <SelectField label={kind === 'receipt' ? T.into : T.from} value={from} onChange={setFrom} options={accounts.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />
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
  const soon = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  return (
    <Panel flush title={T.cheques} icon={<Banknote className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
      <Segmented ariaLabel={T.cheques} value={dir} onChange={(v) => setDir(v as typeof dir)} options={[{ value: 'received', label: T.directions.received }, { value: 'issued', label: T.directions.issued }]} />
      <select aria-label={T.state} value={state} onChange={(x) => setState(x.target.value)} className={field}><option value="open">{T.openOnly}</option><option value="">{T.allStates}</option></select>
      {r.data?.can.write && <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-cheque><Plus className="size-3.5" />{dir === 'received' ? T.receiveCheque : T.issueCheque}</Button>}
    </div>}>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={T.noCheques} /> : (
        <table className="w-full text-sm" data-cheques>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{T.number}</th><th>{T.bankName}</th><th>{T.due}</th><th>{T.party}</th><th>{T.amount}</th><th>{T.state}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((c) => (
            <Fragment key={c.id}>
              <tr className="[&>td]:px-3 [&>td]:py-1.5" data-cheque-row={c.number}>
                <td className="font-mono text-xs"><button type="button" className="hover:underline" onClick={() => setOpen(open === c.id ? null : c.id)}>{c.number}</button></td>
                <td className="text-xs">{c.bankName ?? '—'}</td>
                <td className={cn('num', c.steps.length > 0 && c.dueDate <= soon && 'font-semibold text-warning')}>{fmt.date(c.dueDate)}</td>
                <td className="num text-xs" dir="ltr">{c.partyAccount} {c.partyDetails.filter(Boolean).join(" · ")}</td>
                <td className="num">{fmt.num(Number(c.amount))}</td>
                <td><span data-cheque-state={c.state}><Badge tone={STATE_TONE[c.state]}>{T.states[c.state]}</Badge></span></td>
                <td className="whitespace-nowrap text-end">{d.can.write && c.steps.map((s) => <Button key={s} size="sm" variant="ghost" onClick={() => setStepOf({ c, step: s })} data-step={s}>{T.steps[s]}</Button>)}</td>
              </tr>
              {open === c.id && <tr><td colSpan={7} className="bg-surface-2 px-3 py-2">
                <ol className="space-y-0.5 text-xs" data-cheque-history>{c.history.map((h, i) => <li key={i}><b>{(T.events as Record<string, string>)[h.step] ?? h.step}</b> · {fmt.date(h.date)} · {T.states[h.to as CState]}{h.note ? ` — ${h.note}` : ''} · <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${h.voucherId}`)}>{T.voucher}</button></li>)}</ol>
              </td></tr>}
            </Fragment>))}</tbody>
        </table>
      )}</Loaded>
      {adding && <ChequeDialog le={e.id} dir={dir} banks={banks} decimals={ov.data?.book.decimals ?? 0} onClose={() => setAdding(false)} />}
      {stepOf && <StepDialog c={stepOf.c} step={stepOf.step} banks={banks} onClose={() => setStepOf(null)} />}
    </Panel>
  );
}

function ChequeDialog({ le, dir, banks, decimals, onClose }: { le: string; dir: 'received' | 'issued'; banks: TAccount[]; decimals: number; onClose: () => void }) {
  const { t } = useT();
  const T = t.treasury;
  const [number, setNumber] = useState(''); const [bankName, setBankName] = useState(''); const [bank, setBank] = useState(banks[0]?.id ?? '');
  const [due, setDue] = useState(today()); const [date, setDate] = useState(today());
  const [amount, setAmount] = useState(''); const [party, setParty] = useState(dir === 'received' ? '111201' : '211001'); const [detail, setDetail] = useState('');
  const a = clean(amount);
  const ok = !!number.trim() && amountRe.test(a) && Number(a) > 0 && (a.split('.')[1]?.length ?? 0) <= decimals && /^\d{2,20}$/.test(party) && (dir === 'received' || !!bank);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={dir === 'received' ? T.receiveCheque : T.issueCheque} description={dir === 'received' ? T.receivedHelp : T.issuedHelp} submitLabel={T.record} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/cheques`, { body: { direction: dir, number: number.trim(), bankName: dir === 'received' ? bankName.trim() || null : null, dueDate: due, date, amount: a, partyAccount: party, partyDetails: [detail.trim() || null], treasuryId: dir === 'issued' ? bank : null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={T.number} value={number} onChange={setNumber} dir="ltr" />
        {dir === 'received' ? <TextField label={T.bankName} value={bankName} onChange={setBankName} /> : <SelectField label={T.drawnOn} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />}
        <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{T.due}<input type="date" className={field} value={due} onChange={(x) => setDue(x.target.value)} aria-label={T.due} dir="ltr" /></label>
        <TextField label={T.amount} value={amount} onChange={setAmount} inputMode="numeric" dir="ltr" />
        <TextField label={T.partyAccount} value={party} onChange={setParty} inputMode="numeric" dir="ltr" />
        <TextField label={T.detail} value={detail} onChange={setDetail} dir="ltr" />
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
  const ok = (!needBank || !!bank) && (step !== 'endorse' || /^\d{2,20}$/.test(endorsee));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${T.steps[step]} · ${c.number}`} description={(T.stepHelp as Record<string, string>)[step]} submitLabel={T.steps[step]} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/cheques/${c.id}/step`, { body: { step, date, treasuryId: needBank ? bank : null, endorseeAccount: step === 'endorse' ? endorsee : null, endorseeDetails: step === 'endorse' ? [detail.trim() || null] : [], note: note.trim() || null, expectedVersion: c.version } }); invalidate('finance'); onClose(); }}>
      <label className="grid gap-1 text-sm">{T.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={T.date} dir="ltr" /></label>
      {needBank && <SelectField label={T.bank} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />}
      {step === 'endorse' && <><TextField label={T.endorsee} value={endorsee} onChange={setEndorsee} dir="ltr" /><TextField label={T.detail} value={detail} onChange={setDetail} dir="ltr" /></>}
      <TextField label={T.note} value={note} onChange={setNote} />
    </FormDialog>
  );
}
