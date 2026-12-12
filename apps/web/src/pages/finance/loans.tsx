/* F-9d (TR-22, TR-25): loans borrowed and lent with their instalment schedules. The add dialog previews the same
   schedule the server makes (@pax/domain instalments.ts); each instalment paid or collected, or an early settlement,
   makes a system voucher (a draft accounting checks and posts). */
import { Fragment, useMemo, useState } from 'react';
import { HandCoins, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, Segmented, cn } from '@pax/ui';
import { loanAccounts, loanSchedule, type LoanDirection, type LoanKind, type LoanMethod } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField } from '@/lib/ui';
import { Loaded } from '../common';

interface Entity { id: string; book: { standard: 'ir' | 'fr'; decimals: number; calendar?: 'persian' | 'gregorian' } | null }
interface TAccount { id: string; code: string; name: string; kind: 'bank' | 'cash' | 'petty'; active: boolean }
interface Inst { seq: number; dueOn: string; principal: string; interest: string; total: string; state: 'open' | 'paid' | 'waived'; paidOn: string | null; paidInterest: string | null; penalty: string | null; voucherId: string | null }
export interface Loan {
  id: string; direction: LoanDirection; kind: LoanKind; number: string; lender: string | null; partyCode: string | null; treasuryId: string; bank: { code: string; name: string }; principal: string; ratePct: string; method: LoanMethod; count: number; everyMonths: number;
  startOn: string; firstDue: string; state: 'active' | 'settled'; voucherId: string | null; description: string | null; version: number; left: string; next: Inst | null; overdue: number; dueSoon: number; currentPortion: string; instalments: Inst[];
}
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const amountRe = /^\d{1,20}(\.\d{1,4})?$/;
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const INST_TONE = { open: 'info', paid: 'success', waived: 'neutral' } as const;

export function LoansView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const L = t.loans;
  const [dir, setDir] = useState<LoanDirection>('borrowed');
  const r = useResource((signal) => api<{ items: Loan[]; can: { write: boolean }; today: string; totals: { borrowed: string; lent: string } }>('GET', `/finance/entities/${e.id}/loans`, { signal }), [e.id], ['finance']);
  const ov = useResource((signal) => api<{ book: { calendar?: 'persian' | 'gregorian' }; accounts: TAccount[] }>('GET', `/finance/entities/${e.id}/treasury`, { signal }), [e.id], ['finance']);
  const money = (ov.data?.accounts ?? []).filter((a) => a.active && a.kind !== 'petty');
  const [adding, setAdding] = useState(false);
  const [pay, setPay] = useState<{ l: Loan; settle: boolean } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Panel flush title={L.title} icon={<HandCoins className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
      <Segmented ariaLabel={L.title} value={dir} onChange={(v) => setDir(v as LoanDirection)} options={[{ value: 'borrowed', label: L.directions.borrowed }, { value: 'lent', label: L.directions.lent }]} />
      {r.data?.can.write && money.length > 0 && <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-new-loan><Plus className="size-3.5" />{L.add}</Button>}
    </div>}>
      <p className="border-b border-line px-4 py-2 text-xs text-fg-2">{L.help}</p>
      <Loaded r={r}>{(d) => {
        const items = d.items.filter((l) => l.direction === dir);
        return (<div>
          <div className="border-b border-line px-4 py-1.5 text-xs text-fg-2" data-loan-totals>{fill(L.totals, { b: fmt.num(Number(d.totals.borrowed)), l: fmt.num(Number(d.totals.lent)) })}</div>
          {items.length === 0 ? <EmptyState title={L.none} /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[46rem] text-sm" data-loans>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{L.number}</th><th>{L.principal}</th><th>{L.left}</th><th>{L.next}</th><th>{L.current}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{items.map((l) => (
                <Fragment key={l.id}>
                  <tr className="[&>td]:px-3 [&>td]:py-1.5 align-top" data-loan={l.number}>
                    <td><button type="button" className="font-mono text-xs hover:underline" onClick={() => setOpen(open === l.id ? null : l.id)} aria-expanded={open === l.id}>{l.number}</button>
                      <span className="block text-2xs text-fg-2">{L.kinds[l.kind]}{fmt.sep}{l.lender ?? l.partyCode ?? l.bank.name}{fmt.sep}{fmt.num(Number(l.ratePct))}%{fmt.sep}{L.methods[l.method]}</span></td>
                    <td className="num">{fmt.num(Number(l.principal))}<span className="block text-2xs text-fg-2">{fmt.num(l.count)} × {fmt.num(l.everyMonths)}</span></td>
                    <td className="num font-semibold" data-left>{fmt.num(Number(l.left))}</td>
                    <td className="num">{l.state === 'settled' ? <Badge tone="success">{L.settled}</Badge> : l.next ? <>{fmt.date(l.next.dueOn)}<span className="block text-2xs text-fg-2" data-next-total>{fmt.num(Number(l.next.total))}</span></> : '—'}
                      {l.overdue > 0 && <span className="mt-0.5 block" data-overdue={l.overdue}><Badge tone="danger">{fill(L.overdueN, { n: fmt.num(l.overdue) })}</Badge></span>}
                      {l.overdue === 0 && l.dueSoon > 0 && <span className="mt-0.5 block"><Badge tone="warning">{fill(L.dueSoonN, { n: fmt.num(l.dueSoon) })}</Badge></span>}</td>
                    <td className="num" data-current>{fmt.num(Number(l.currentPortion))}</td>
                    <td className="whitespace-nowrap text-end">{d.can.write && l.state === 'active' && <>
                      <Button size="sm" variant="secondary" onClick={() => setPay({ l, settle: false })} data-loan-pay>{L.pay[l.direction]}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setPay({ l, settle: true })} data-loan-settle>{L.settle}</Button></>}</td>
                  </tr>
                  {open === l.id && <tr><td colSpan={6} className="bg-surface-2 px-3 py-2"><Schedule rows={l.instalments} /></td></tr>}
                </Fragment>))}</tbody>
            </table></div>)}
        </div>);
      }}</Loaded>
      {adding && <LoanDialog le={e.id} dir={dir} money={money} standard={e.book?.standard ?? 'ir'} decimals={e.book?.decimals ?? 0} calendar={ov.data?.book.calendar ?? e.book?.calendar ?? 'gregorian'} onClose={() => setAdding(false)} />}
      {pay && <PayDialog l={pay.l} settle={pay.settle} money={money} onClose={() => setPay(null)} />}
    </Panel>
  );
}

function Schedule({ rows }: { rows: (Omit<Inst, 'state' | 'paidOn' | 'paidInterest' | 'penalty' | 'voucherId'> & Partial<Inst> & { balance?: string })[] }) {
  const { t, fmt } = useT();
  const L = t.loans;
  return (
    <div className="max-h-72 overflow-auto"><table className="w-full text-xs" data-schedule>
      <thead className="sticky top-0 bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{L.seq}</th><th>{L.due}</th><th className="text-end">{L.principal}</th><th className="text-end">{L.interest}</th><th className="text-end">{L.total}</th><th className={rows[0]?.state ? '' : 'hidden sm:table-cell'}>{rows[0]?.state ? L.state : L.balance}</th></tr></thead>
      <tbody className="divide-y divide-line">{rows.map((x) => (
        <tr key={x.seq} className="[&>td]:px-2 [&>td]:py-0.5" data-inst={x.seq}>
          <td className="num">{fmt.num(x.seq)}</td><td className="num">{fmt.date(x.dueOn)}</td><td className="num text-end">{fmt.num(Number(x.principal))}</td><td className="num text-end">{fmt.num(Number(x.paidInterest ?? x.interest))}</td><td className="num text-end font-medium">{fmt.num(Number(x.total))}</td>
          <td className={x.state ? '' : 'hidden sm:table-cell'}>{x.state ? <span className="flex items-center gap-1"><Badge tone={INST_TONE[x.state]}>{L.states[x.state]}</Badge>{x.paidOn && <span className="num text-fg-2">{fmt.date(x.paidOn)}</span>}{x.penalty && Number(x.penalty) > 0 && <span className="num text-danger">+{fmt.num(Number(x.penalty))}</span>}{x.voucherId && <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${x.voucherId}`)}>{L.voucher}</button>}</span> : <span className="num">{fmt.num(Number(x.balance))}</span>}</td>
        </tr>))}</tbody>
    </table></div>
  );
}

function LoanDialog({ le, dir, money, standard, decimals, calendar, onClose }: { le: string; dir: LoanDirection; money: TAccount[]; standard: 'ir' | 'fr'; decimals: number; calendar: 'persian' | 'gregorian'; onClose: () => void }) {
  const { t, fmt } = useT();
  const L = t.loans;
  const [kind, setKind] = useState<LoanKind>(dir === 'borrowed' ? 'bank' : 'employee');
  const def = loanAccounts(dir, kind, standard);
  const [number, setNumber] = useState(''); const [lender, setLender] = useState(''); const [party, setParty] = useState('');
  const [bank, setBank] = useState(money[0]?.id ?? '');
  const [principal, setPrincipal] = useState(''); const [rate, setRate] = useState('18'); const [method, setMethod] = useState<LoanMethod>('annuity');
  const [count, setCount] = useState('12'); const [every, setEvery] = useState('1');
  const [startOn, setStart] = useState(today()); const [firstDue, setFirst] = useState('');
  const [accP, setAccP] = useState(''); const [accI, setAccI] = useState(''); const [accX, setAccX] = useState('');
  const [disbursed, setDisbursed] = useState(true);
  const p = clean(principal); const rt = clean(rate);
  const input = { principal: p, ratePct: rt || '0', count: Number(count), everyMonths: Number(every), firstDue, method, decimals, calendar };
  const valid = amountRe.test(p) && Number(p) > 0 && /^\d{1,3}(\.\d{1,4})?$/.test(rt || '0') && Number(rt || 0) <= 100 && Number.isInteger(input.count) && input.count >= 1 && input.count <= 600 && input.everyMonths >= 1 && input.everyMonths <= 12 && !!firstDue && firstDue > startOn;
  const preview = useMemo(() => { if (!valid) return null; try { return loanSchedule(input); } catch { return null; } }, [valid, p, rt, count, every, firstDue, method, decimals, calendar]); // eslint-disable-line react-hooks/exhaustive-deps
  const sumI = preview?.reduce((a, x) => a + Number(x.interest), 0) ?? 0;
  const acc = (v: string) => !v || /^\d{2,20}$/.test(v);
  const ok = valid && !!number.trim() && !!bank && (dir === 'borrowed' || !!party.trim()) && acc(accP) && acc(accI) && acc(accX) && (!!accP || !!def.principal);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={`${L.add} · ${L.directions[dir]}`} description={L.help} submitLabel={t.treasury.record} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/loans`, { body: { direction: dir, kind, number: number.trim(), lender: lender.trim() || null, partyCode: party.trim() || null, treasuryId: bank, principal: p, ratePct: rt || '0', method, count: input.count, everyMonths: input.everyMonths, startOn, firstDue, principalAccount: accP || null, interestAccount: accI || null, penaltyAccount: accX || null, disbursed } }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={t.guarantees.kind} value={kind} onChange={(v) => setKind(v as LoanKind)} options={(dir === 'borrowed' ? ['bank', 'other'] : ['employee', 'sales', 'other'] as LoanKind[]).map((k) => ({ value: k, label: L.kinds[k as LoanKind] }))} />
        <TextField label={L.number} value={number} onChange={setNumber} dir="ltr" />
        {dir === 'borrowed' ? <TextField label={L.lender} value={lender} onChange={setLender} optional /> : <TextField label={L.party} value={party} onChange={setParty} dir="ltr" />}
        <SelectField label={L.bank} value={bank} onChange={setBank} options={money.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />
        <TextField label={L.principal} value={principal} onChange={setPrincipal} dir="ltr" inputMode="numeric" />
        <TextField label={L.rate} value={rate} onChange={setRate} dir="ltr" inputMode="numeric" />
        <SelectField label={L.method} value={method} onChange={(v) => setMethod(v as LoanMethod)} options={(['annuity', 'equal-principal', 'flat'] as LoanMethod[]).map((m) => ({ value: m, label: L.methods[m] }))} />
        <TextField label={L.count} value={count} onChange={setCount} dir="ltr" inputMode="numeric" />
        <TextField label={L.every} value={every} onChange={setEvery} dir="ltr" inputMode="numeric" />
        <label className="grid gap-1 text-sm">{L.startOn}<input type="date" className={field} value={startOn} onChange={(x) => setStart(x.target.value)} aria-label={L.startOn} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{L.firstDue}<input type="date" className={cn(field, firstDue && firstDue <= startOn && 'border-danger')} value={firstDue} onChange={(x) => setFirst(x.target.value)} aria-label={L.firstDue} dir="ltr" /></label>
        <label className="flex items-start gap-2 text-sm sm:col-span-1"><input type="checkbox" className="mt-1" checked={disbursed} onChange={(x) => setDisbursed(x.target.checked)} /><span>{L.disbursed}<span className="block text-2xs text-fg-2">{L.disbursedHelp}</span></span></label>
      </div>
      <details className="rounded-lg border border-line p-2 text-sm"><summary className="cursor-pointer text-xs text-fg-2">{L.accounts}</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <TextField label={`${L.principalAccount}${def.principal ? ` (${def.principal})` : ''}`} value={accP} onChange={setAccP} dir="ltr" inputMode="numeric" optional={!!def.principal} />
          <TextField label={`${L.interestAccount} (${def.interest})`} value={accI} onChange={setAccI} dir="ltr" inputMode="numeric" optional />
          <TextField label={`${L.penaltyAccount} (${def.penalty})`} value={accX} onChange={setAccX} dir="ltr" inputMode="numeric" optional />
        </div>
      </details>
      {preview && <div data-loan-preview>
        <div className="mb-1 flex flex-wrap gap-3 text-xs"><b>{L.preview}</b><span className="text-fg-2">{L.interest}: <span className="num" data-preview-interest>{fmt.num(sumI)}</span></span><span className="text-fg-2">{L.total} 1: <span className="num" data-preview-first>{fmt.num(Number(preview[0]!.total))}</span></span></div>
        <Schedule rows={preview} />
      </div>}
    </FormDialog>
  );
}

function PayDialog({ l, settle, money, onClose }: { l: Loan; settle: boolean; money: TAccount[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const L = t.loans;
  const next = l.next!;
  const [date, setDate] = useState(today());
  const [interest, setInterest] = useState(settle ? '0' : next.interest);
  const [penalty, setPenalty] = useState('');
  const [bank, setBank] = useState(l.treasuryId);
  const principal = settle ? Number(l.left) : Number(next.principal);
  const i = clean(interest); const x = clean(penalty);
  const total = principal + (Number(i) || 0) + (Number(x) || 0);
  const ok = (!i || amountRe.test(i)) && (!x || amountRe.test(x)) && total > 0;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={settle ? fill(L.settleTitle, { n: l.number }) : fill(L.payTitle, { a: L.pay[l.direction], n: fmt.num(next.seq) })} description={settle ? L.settleHelp : L.interestHint} submitLabel={settle ? L.settle : L.pay[l.direction]} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/loans/${l.id}/${settle ? 'settle' : 'pay'}`, { body: { date, interest: i || '0', penalty: x || null, treasuryId: bank === l.treasuryId ? null : bank, expectedVersion: l.version } }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{L.date}<input type="date" className={field} value={date} onChange={(v) => setDate(v.target.value)} aria-label={L.date} dir="ltr" /></label>
        <SelectField label={L.bank} value={bank} onChange={setBank} options={money.map((m) => ({ value: m.id, label: `${m.code} · ${m.name}` }))} />
        <TextField label={L.interest} value={interest} onChange={setInterest} dir="ltr" inputMode="numeric" />
        <TextField label={L.penalty} value={penalty} onChange={setPenalty} dir="ltr" inputMode="numeric" optional />
      </div>
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-3 text-sm" data-pay-totals>
        <div><dt className="text-2xs text-fg-2">{L.principal}</dt><dd className="num" data-pay-principal>{fmt.num(principal)}</dd></div>
        <div><dt className="text-2xs text-fg-2">{L.sumTotal}</dt><dd className="num font-semibold" data-pay-total>{fmt.num(total)}</dd></div>
      </dl>
    </FormDialog>
  );
}
