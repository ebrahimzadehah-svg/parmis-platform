/* F-9c (TR-03, TR-17): card terminals with their unsettled card receipts and settlements (gross, fee, net), and the
   netting of a party's receivable against its payable, many sales invoices against many purchase invoices. Every
   settlement or netting makes a system voucher (a draft accounting checks and posts). The rules are the server's
   (@pax/domain pos.ts, netting.ts); the dialogs show the same fee and totals before recording.
   F-9f (AUD-008 TR-03): the settlement dialog picks receipts by a cutoff day and sums them in exact decimals (posTotals);
   a settlement is reversed with a reason; the whole history of settlements is listed on demand; the open count and
   total come from the server. */
import { useEffect, useState } from 'react';
import { ArrowLeftRight, CreditCard, Plus } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, cn } from '@pax/ui';
import { dayBefore, posPick, posTotals } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

interface Entity { id: string; book: { standard: 'ir' | 'fr'; decimals: number } | null }
interface TAccount { id: string; code: string; name: string; kind: 'bank' | 'cash' | 'petty'; active: boolean }
interface Receipt { id: string; date: string; amount: string; reference: string | null; party: string | null; description: string | null }
export interface Terminal {
  id: string; code: string; name: string; terminalNo: string | null; acquirer: string | null; treasuryId: string; bank: { code: string; name: string }; clearingAccount: string; feeAccount: string; feeRate: string | null; feeCap: string | null; active: boolean; version: number;
  open: Receipt[]; openTotal: string; openCount: number; settlementCount: number; settlements: Settlement[];
}
interface Settlement { id: string; date: string; receipts: number; gross: string; fee: string; net: string; reference: string | null; voucher: { id: string; state: string | null }; state: 'active' | 'reversed'; cutoff: string | null; reversedOn: string | null; reason: string | null; reversal: { id: string; state: string | null } | null }
export interface PosList { items: Terminal[]; can: { write: boolean; manage: boolean }; defaults: { clearing: string | null; fee: string } }
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const amountRe = /^\d{1,20}(\.\d{1,4})?$/;
const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const add = (xs: string[]) => xs.reduce((a, x) => a + (Number(x) || 0), 0);

export function PosView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const P = t.pos;
  const r = useResource((signal) => api<PosList>('GET', `/finance/entities/${e.id}/pos-terminals`, { signal }), [e.id], ['finance']);
  const ov = useResource((signal) => api<{ accounts: TAccount[] }>('GET', `/finance/entities/${e.id}/treasury`, { signal }), [e.id], ['finance']);
  const banks = (ov.data?.accounts ?? []).filter((a) => a.active && a.kind === 'bank');
  const [edit, setEdit] = useState<Terminal | 'new' | null>(null);
  const [settle, setSettle] = useState<Terminal | null>(null);
  const [reversing, setReversing] = useState<Settlement | null>(null);
  const [all, setAll] = useState<string | null>(null);
  return (
    <Loaded r={r}>{(d) => (
      <Panel flush title={P.title} icon={<CreditCard className="size-4" />} actions={d.can.manage && banks.length > 0 ? <Button size="sm" variant="secondary" onClick={() => setEdit('new')} data-new-pos><Plus className="size-3.5" />{P.add}</Button> : undefined}>
        <p className="border-b border-line px-4 py-2 text-xs text-fg-2">{P.help}</p>
        {d.items.length === 0 ? <EmptyState title={P.none} /> : (
          <ul className="divide-y divide-line" data-pos-terminals>{d.items.map((p) => (
            <li key={p.id} className="px-4 py-3" data-pos={p.code}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono text-xs">{p.code}</span><b className="text-sm">{p.name}</b>
                <span className="text-xs text-fg-2">{p.bank.code} · {p.bank.name}{p.terminalNo ? ` · ${p.terminalNo}` : ''}{p.acquirer ? ` · ${p.acquirer}` : ''}</span>
                {!p.active && <Badge tone="neutral">{P.inactive}</Badge>}
                <span className="text-2xs text-fg-3" dir="ltr">{p.clearingAccount} → {p.feeAccount}{p.feeRate ? ` · ${p.feeRate}%` : ''}</span>
                <span className="ms-auto flex gap-1.5">
                  {d.can.write && p.open.length > 0 && <Button size="sm" variant="secondary" onClick={() => setSettle(p)} data-pos-settle>{P.settle}</Button>}
                  {d.can.manage && <Button size="sm" variant="ghost" onClick={() => setEdit(p)} data-pos-edit>{P.edit}</Button>}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-fg-2">{P.open}:</span>
                {p.openCount ? <span data-pos-open={p.openCount}><Badge tone="warning">{fill(P.openN, { n: fmt.num(p.openCount), a: fmt.num(Number(p.openTotal)) })}</Badge></span> : <span className="text-fg-3">{P.noOpen}</span>}
                {p.openCount > p.open.length && <span className="text-2xs text-fg-3" data-pos-showing>{fill(P.showingN, { s: fmt.num(p.open.length), n: fmt.num(p.openCount) })}</span>}
              </div>
              {p.settlements.length > 0 && <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[30rem] text-xs" data-pos-settlements>
                <thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:pe-3 [&>th]:text-start [&>th]:font-medium"><th>{P.date}</th><th>{P.receipts}</th><th>{P.gross}</th><th>{P.fee}</th><th>{P.net}</th><th>{P.reference}</th><th /></tr></thead>
                <tbody className="divide-y divide-line">{(all === p.id ? null : p.settlements.slice(0, 5)) === null ? <AllSettlements p={p} write={d.can.write} onReverse={setReversing} /> : p.settlements.slice(0, 5).map((s) => (
                  <tr key={s.id} className={cn('[&>td]:py-1 [&>td]:pe-3', s.state === 'reversed' && 'text-fg-3 [&>td.num]:line-through')} data-pos-settlement={s.state}>
                    <td className="num">{fmt.date(s.date)}</td><td className="num">{fmt.num(s.receipts)}</td><td className="num">{fmt.num(Number(s.gross))}</td><td className="num" data-fee>{fmt.num(Number(s.fee))}</td><td className="num font-semibold" data-net>{fmt.num(Number(s.net))}</td><td className="font-mono text-2xs">{s.reference ?? '—'}</td>
                    <td><SettlementActions s={s} write={d.can.write} onReverse={setReversing} /></td>
                  </tr>))}</tbody>
              </table>
                {p.settlementCount > 5 && <button type="button" className="mt-1 text-xs text-accent-text hover:underline" onClick={() => setAll(all === p.id ? null : p.id)} data-pos-history>{all === p.id ? P.less : fill(P.history, { n: fmt.num(p.settlementCount) })}</button>}
              </div>}
            </li>))}</ul>
        )}
        {edit && <TerminalDialog le={e.id} p={edit === 'new' ? null : edit} banks={banks} defaults={d.defaults} onClose={() => setEdit(null)} />}
        {settle && <SettleDialog p={settle} decimals={e.book?.decimals ?? 0} onClose={() => setSettle(null)} />}
        {reversing && <ReverseDialog s={reversing} onClose={() => setReversing(null)} />}
      </Panel>
    )}</Loaded>
  );
}

function TerminalDialog({ le, p, banks, defaults, onClose }: { le: string; p: Terminal | null; banks: TAccount[]; defaults: PosList['defaults']; onClose: () => void }) {
  const { t } = useT();
  const P = t.pos;
  const [code, setCode] = useState(p?.code ?? ''); const [name, setName] = useState(p?.name ?? '');
  const [terminalNo, setNo] = useState(p?.terminalNo ?? ''); const [acquirer, setAcq] = useState(p?.acquirer ?? '');
  const [bank, setBank] = useState(p?.treasuryId ?? banks[0]?.id ?? '');
  const [clearing, setClearing] = useState(p?.clearingAccount ?? defaults.clearing ?? ''); const [feeAcc, setFeeAcc] = useState(p?.feeAccount ?? defaults.fee);
  const [rate, setRate] = useState(p?.feeRate ?? ''); const [cap, setCap] = useState(p?.feeCap ?? ''); const [active, setActive] = useState(p?.active ?? true);
  const r = clean(rate); const c = clean(cap);
  const ok = !!code.trim() && !!name.trim() && !!bank && /^\d{2,20}$/.test(clearing) && /^\d{2,20}$/.test(feeAcc) && (!r || (/^\d{1,3}(\.\d{1,4})?$/.test(r) && Number(r) <= 100)) && (!c || amountRe.test(c));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={p ? `${P.edit} · ${p.code}` : P.add} description={P.help} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { const body = { code: code.trim(), name: name.trim(), terminalNo: terminalNo.trim() || null, acquirer: acquirer.trim() || null, treasuryId: bank, clearingAccount: clearing, feeAccount: feeAcc, feeRate: r || null, feeCap: c || null, active, ...(p ? { expectedVersion: p.version } : {}) };
        await api(p ? 'PUT' : 'POST', p ? `/finance/entities/${le}/pos-terminals/${p.id}` : `/finance/entities/${le}/pos-terminals`, { body }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={P.code} value={code} onChange={setCode} dir="ltr" disabled={!!p && p.openCount > 0} />
        <TextField label={P.name} value={name} onChange={setName} />
        <TextField label={P.terminalNo} value={terminalNo} onChange={setNo} dir="ltr" optional />
        <TextField label={P.acquirer} value={acquirer} onChange={setAcq} optional />
        <SelectField label={P.bank} value={bank} onChange={setBank} options={banks.map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))} />
        <TextField label={P.clearing} value={clearing} onChange={setClearing} dir="ltr" inputMode="numeric" disabled={!!p && p.openCount > 0} />
        <TextField label={P.feeAccount} value={feeAcc} onChange={setFeeAcc} dir="ltr" inputMode="numeric" />
        <TextField label={P.feeRate} value={rate} onChange={setRate} dir="ltr" inputMode="numeric" optional />
        <TextField label={P.feeCap} value={cap} onChange={setCap} dir="ltr" inputMode="numeric" optional />
        {p && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(x) => setActive(x.target.checked)} />{P.active}</label>}
      </div>
      {p && p.openCount > 0 && <p className="text-xs text-fg-2" data-code-locked>{P.codeLocked}</p>}
    </FormDialog>
  );
}

function SettleDialog({ p, decimals, onClose }: { p: Terminal; decimals: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const P = t.pos;
  const [date, setDate] = useState(today()); const [reference, setRef] = useState('');
  const [cutoff, setCutoffRaw] = useState(dayBefore(today()));
  const [picked, setPicked] = useState<Set<string>>(() => new Set(posPick(p.open, dayBefore(today())).map((x) => x.id)));
  const setCutoff = (c: string) => { setCutoffRaw(c); setPicked(new Set(posPick(p.open, c).map((x) => x.id))); };
  const pickedRows = p.open.filter((x) => picked.has(x.id));
  const [fee, setFee] = useState<string | null>(null);
  const auto = posTotals(pickedRows.map((x) => x.amount), null, p.feeRate, p.feeCap, decimals);
  const tot = posTotals(pickedRows.map((x) => x.amount), fee === null ? null : clean(fee) || '0', p.feeRate, p.feeCap, decimals);
  const ok = picked.size > 0 && (fee === null || amountRe.test(clean(fee))) && tot.issue === null && cutoff <= date && pickedRows.every((x) => x.date <= cutoff);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={fill(P.settleTitle, { c: `${p.code} · ${p.name}` })} description={P.settleHelp} submitLabel={P.settle} canSubmit={ok}
      onSubmit={async () => { await api('POST', `/finance/pos-terminals/${p.id}/settle`, { body: { date, cutoff, receiptIds: [...picked], fee: fee === null ? null : tot.fee, reference: reference.trim() || null } }); invalidate('finance'); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">{P.date}<input type="date" className={field} value={date} onChange={(x) => { if (!x.target.value) return; setDate(x.target.value); setCutoff(dayBefore(x.target.value)); }} aria-label={P.date} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{P.cutoff}<input type="date" className={field} value={cutoff} onChange={(x) => x.target.value && setCutoff(x.target.value)} aria-label={P.cutoff} dir="ltr" /></label>
        <p className="text-2xs text-fg-2 sm:self-end">{P.cutoffHelp}</p>
      </div>
      <table className="w-full text-sm" data-settle-receipts>
        <thead className="text-2xs text-fg-2"><tr className="[&>th]:py-1 [&>th]:pe-2 [&>th]:text-start [&>th]:font-medium">
          <th><input type="checkbox" aria-label={P.all} checked={picked.size === p.open.length} onChange={(x) => setPicked(new Set(x.target.checked ? p.open.map((r) => r.id) : []))} /></th><th>{P.date}</th><th>{P.party}</th><th>{t.treasury.reference}</th><th className="text-end">{P.gross}</th></tr></thead>
        <tbody className="divide-y divide-line">{p.open.map((x) => (
          <tr key={x.id} className="[&>td]:py-1 [&>td]:pe-2" data-settle-row={x.reference ?? x.id}>
            <td><input type="checkbox" aria-label={x.reference ?? x.id} checked={picked.has(x.id)} onChange={() => toggle(x.id)} disabled={x.date > cutoff} /></td>
            <td className="num">{fmt.date(x.date)}</td><td className="font-mono text-xs">{x.party ?? '—'}</td><td className="text-xs">{x.reference ?? x.description ?? '—'}</td><td className="num text-end">{fmt.num(Number(x.amount))}</td>
          </tr>))}</tbody>
      </table>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label={P.fee} value={fee ?? auto.fee} onChange={setFee} dir="ltr" inputMode="numeric" />
        <TextField label={P.reference} value={reference} onChange={setRef} dir="ltr" optional />
      </div>
      <dl className="grid grid-cols-3 gap-2 rounded-lg bg-surface-2 p-3 text-sm" data-settle-totals>
        <div><dt className="text-2xs text-fg-2">{P.gross}</dt><dd className="num" data-gross>{fmt.dec(tot.gross)}</dd></div>
        <div><dt className="text-2xs text-fg-2">{P.fee}</dt><dd className="num" data-fee>{fmt.dec(tot.fee)}</dd></div>
        <div><dt className="text-2xs text-fg-2">{P.net}</dt><dd className={cn('num font-semibold', tot.issue && 'text-danger')} data-net>{fmt.dec(tot.net)}</dd></div>
      </dl>
    </FormDialog>
  );
}

function SettlementActions({ s, write, onReverse }: { s: Settlement; write: boolean; onReverse: (s: Settlement) => void }) {
  const { t, fmt } = useT();
  const P = t.pos;
  return (
    <span className="flex flex-wrap items-center gap-2 no-underline">
      <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${s.voucher.id}`)}>{t.treasury.voucher}</button>
      {s.state === 'reversed' ? <span className="text-2xs" data-reversed>{fill(P.reversedOn, { d: fmt.date(s.reversedOn!) })}{s.reversal && <>{fmt.sep}<button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${s.reversal!.id}`)}>{P.reversal}</button></>}</span>
        : write && <button type="button" className="text-danger hover:underline" onClick={() => onReverse(s)} data-pos-reverse>{P.reverse}</button>}
    </span>
  );
}

/* POS-07: every settlement of a terminal, loaded page by page */
function AllSettlements({ p, write, onReverse }: { p: Terminal; write: boolean; onReverse: (s: Settlement) => void }) {
  const { fmt } = useT();
  const [pages, setPages] = useState(1);
  const r = useResource((signal) => api<{ total: number; items: Settlement[] }>('GET', `/finance/pos-terminals/${p.id}/settlements?offset=0&limit=${pages * 50}`, { signal }), [p.id, pages], ['finance']);
  const items = r.data?.items ?? p.settlements;
  return (<>
    {items.map((s) => (
      <tr key={s.id} className={cn('[&>td]:py-1 [&>td]:pe-3', s.state === 'reversed' && 'text-fg-3 [&>td.num]:line-through')} data-pos-settlement={s.state}>
        <td className="num">{fmt.date(s.date)}</td><td className="num">{fmt.num(s.receipts)}</td><td className="num">{fmt.dec(s.gross)}</td><td className="num" data-fee>{fmt.dec(s.fee)}</td><td className="num font-semibold" data-net>{fmt.dec(s.net)}</td><td className="text-xs">{s.reference ?? '—'}</td>
        <td><SettlementActions s={s} write={write} onReverse={onReverse} /></td>
      </tr>))}
    {r.data && r.data.total > items.length && <tr><td colSpan={7}><button type="button" className="text-xs text-accent-text hover:underline" onClick={() => setPages(pages + 1)} data-pos-more>+50</button></td></tr>}
  </>);
}

function ReverseDialog({ s, onClose }: { s: Settlement; onClose: () => void }) {
  const { t, fmt } = useT();
  const P = t.pos;
  const [date, setDate] = useState(today() < s.date ? s.date : today()); const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(P.reverseTitle, { d: fmt.date(s.date) })} description={P.reverseHelp} submitLabel={P.reverse} canSubmit={reason.trim().length >= 3 && date >= s.date}
      onSubmit={async () => { await api('POST', `/finance/pos-settlements/${s.id}/reverse`, { body: { date, reason: reason.trim() } }); invalidate('finance'); onClose(); }}>
      <dl className="grid grid-cols-3 gap-2 rounded-lg bg-surface-2 p-3 text-sm"><div><dt className="text-2xs text-fg-2">{P.gross}</dt><dd className="num">{fmt.dec(s.gross)}</dd></div><div><dt className="text-2xs text-fg-2">{P.fee}</dt><dd className="num">{fmt.dec(s.fee)}</dd></div><div><dt className="text-2xs text-fg-2">{P.net}</dt><dd className="num">{fmt.dec(s.net)}</dd></div></dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">{P.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={P.date} dir="ltr" /></label>
        <TextField label={P.reason} value={reason} onChange={setReason} />
      </div>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- netting */
interface Inv { id: string; number: number | null; date: string; dueDate: string; payable: string; open: string }
interface Position {
  party: { code: string; name: string }; receivable: string; payable: string; receivableOpen: string; payableOpen: string; nettable: string; sales: Inv[]; purchases: Inv[];
  history: { id: string; date: string; amount: string; receivable: string; payable: string; invoices: number; note: string | null; voucher: { id: string; state: string | null } }[]; can: { write: boolean };
}

export function NettingView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const N = t.netting;
  const toast = useToast();
  const parties = useResource((signal) => api<{ items: { code: string; name: string; role: string; active: boolean }[] }>('GET', `/finance/entities/${e.id}/parties`, { signal }), [e.id], ['finance']);
  const [party, setParty] = useState('');
  const [acc, setAcc] = useState<{ receivable: string; payable: string }>({ receivable: '', payable: '' });
  const qs = party ? new URLSearchParams({ party, ...(acc.receivable ? { receivable: acc.receivable } : {}), ...(acc.payable ? { payable: acc.payable } : {}) }).toString() : '';
  const pos = useResource((signal) => (qs ? api<Position>('GET', `/finance/entities/${e.id}/netting?${qs}`, { signal }) : Promise.resolve(null)), [e.id, qs], ['finance']);
  const list = (parties.data?.items ?? []).filter((p) => p.active);
  return (
    <Panel flush title={N.title} icon={<ArrowLeftRight className="size-4" />} actions={
      <select aria-label={N.party} value={party} onChange={(x) => { setParty(x.target.value); setAcc({ receivable: '', payable: '' }); }} className={field} data-netting-party>
        <option value="">{N.choose}</option>
        {list.map((p) => <option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}
      </select>}>
      <p className="border-b border-line px-4 py-2 text-xs text-fg-2">{N.help}</p>
      {!party ? <EmptyState title={N.choose} /> : <Loaded r={pos}>{(d) => d && <NettingForm key={`${d.party.code}:${d.receivable}:${d.payable}:${d.nettable}`} le={e.id} d={d} decimals={e.book?.decimals ?? 0} onAccounts={setAcc} onDone={() => toast(N.done)} onError={(x) => { const m = errorText(t, x); if (m) toast(m, 'danger'); }} fmt={fmt} />}</Loaded>}
    </Panel>
  );
}

function NettingForm({ le, d, decimals, onAccounts, onDone, onError, fmt }: { le: string; d: Position; decimals: number; onAccounts: (a: { receivable: string; payable: string }) => void; onDone: () => void; onError: (x: unknown) => void; fmt: ReturnType<typeof useT>['fmt'] }) {
  const { t } = useT();
  const N = t.netting;
  const [rec, setRec] = useState(d.receivable); const [pay, setPay] = useState(d.payable);
  const [amount, setAmount] = useState(Number(d.nettable) > 0 ? d.nettable : '');
  const [date, setDate] = useState(today()); const [note, setNote] = useState('');
  const [parts, setParts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setParts({}); }, [d.receivable, d.payable]);
  const a = clean(amount);
  const side = (xs: Inv[]) => add(xs.map((i) => clean(parts[i.id] ?? '')));
  const sSum = side(d.sales); const pSum = side(d.purchases);
  const partOk = (i: Inv) => { const v = clean(parts[i.id] ?? ''); return !v || (amountRe.test(v) && Number(v) > 0 && Number(v) <= Number(i.open)); };
  const ok = amountRe.test(a) && Number(a) > 0 && (a.split('.')[1]?.length ?? 0) <= decimals && Number(a) <= Number(d.nettable) && sSum <= Number(a) && pSum <= Number(a) && [...d.sales, ...d.purchases].every(partOk) && d.can.write;
  const pick = (xs: Inv[]) => xs.filter((i) => clean(parts[i.id] ?? '')).map((i) => ({ invoiceId: i.id, amount: clean(parts[i.id]!) }));
  /* fill a side's invoices, oldest due first, up to the amount */
  const fillSide = (xs: Inv[]) => { let left = Number(a) || 0; const next = { ...parts }; for (const i of xs) { const v = Math.min(left, Number(i.open)); next[i.id] = v > 0 ? String(Number(v.toFixed(decimals))) : ''; left -= v; } setParts(next); };
  const changed = rec !== d.receivable || pay !== d.payable;
  const submit = async () => {
    setBusy(true);
    try { await api('POST', `/finance/entities/${le}/netting`, { body: { partyCode: d.party.code, date, amount: a, receivableAccount: d.receivable, payableAccount: d.payable, sales: pick(d.sales), purchases: pick(d.purchases), note: note.trim() || null } }); invalidate('finance'); onDone(); }
    catch (x) { onError(x); } finally { setBusy(false); }
  };
  const table = (title: string, xs: Inv[], sum: number, key: string) => (
    <div className="min-w-0 rounded-lg border border-line" data-netting-side={key}>
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-xs font-medium"><span>{title}</span>
        {xs.length > 0 && <span className="flex items-center gap-2"><span className={cn('num', sum > Number(a || 0) && 'text-danger')} data-side-sum>{fill(N.sideSum, { a: fmt.num(sum) })}</span>{d.can.write && <Button size="sm" variant="ghost" onClick={() => fillSide(xs)} aria-label={N.fill} title={N.fill} data-fill-side>↧</Button>}</span>}</div>
      {xs.length === 0 ? <p className="px-3 py-2 text-xs text-fg-3">{N.noInvoices}</p> : (
        <div className="overflow-x-auto"><table className="w-full text-xs">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{N.number}</th><th className="hidden sm:table-cell">{N.due}</th><th className="text-end">{N.openAmt}</th><th>{N.settleAmt}</th></tr></thead>
          <tbody className="divide-y divide-line">{xs.map((i) => (
            <tr key={i.id} className="[&>td]:px-3 [&>td]:py-1" data-netting-invoice={i.number ?? i.id}>
              <td className="num">{i.number ? fmt.num(i.number) : '—'}</td><td className="num hidden sm:table-cell">{fmt.date(i.dueDate)}</td><td className="num text-end">{fmt.num(Number(i.open))}</td>
              <td><input aria-label={`${N.settleAmt} ${i.number ?? ''}`} className={cn(field, 'h-7 w-24 min-w-0', !partOk(i) && 'border-danger')} dir="ltr" inputMode="numeric" value={parts[i.id] ?? ''} onChange={(x) => setParts({ ...parts, [i.id]: x.target.value })} /></td>
            </tr>))}</tbody>
        </table></div>)}
    </div>
  );
  return (
    <div className="flex flex-col gap-4 p-4" data-netting>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-surface-2 p-3"><div className="text-2xs text-fg-2">{N.receivableOpen}</div><div className="num text-lg font-semibold" data-receivable-open>{fmt.num(Number(d.receivableOpen))}</div>
          <label className="mt-1 flex items-center gap-1 text-2xs text-fg-2">{N.receivable}<input aria-label={N.receivable} className={cn(field, 'h-6 w-24')} dir="ltr" value={rec} onChange={(x) => setRec(x.target.value)} /></label></div>
        <div className="rounded-lg bg-surface-2 p-3"><div className="text-2xs text-fg-2">{N.payableOpen}</div><div className="num text-lg font-semibold" data-payable-open>{fmt.num(Number(d.payableOpen))}</div>
          <label className="mt-1 flex items-center gap-1 text-2xs text-fg-2">{N.payable}<input aria-label={N.payable} className={cn(field, 'h-6 w-24')} dir="ltr" value={pay} onChange={(x) => setPay(x.target.value)} /></label></div>
        <div className="rounded-lg border border-accent/40 p-3"><div className="text-2xs text-fg-2">{N.nettable}</div><div className="num text-lg font-semibold text-accent-text" data-nettable>{fmt.num(Number(d.nettable))}</div>
          {changed && /^\d{2,20}$/.test(rec) && /^\d{2,20}$/.test(pay) && <Button size="sm" variant="ghost" onClick={() => onAccounts({ receivable: rec, payable: pay })}>↻</Button>}</div>
      </div>
      {Number(d.nettable) <= 0 ? <EmptyState title={N.nothing} /> : <>
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label={N.amount} value={amount} onChange={setAmount} dir="ltr" inputMode="numeric" />
          <label className="grid gap-1 text-sm">{N.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={N.date} dir="ltr" /></label>
          <TextField label={N.note} value={note} onChange={setNote} optional />
        </div>
        <div className="grid gap-3 lg:grid-cols-2">{table(N.sales, d.sales, sSum, 'sales')}{table(N.purchases, d.purchases, pSum, 'purchases')}</div>
        {d.can.write && <div><Button onClick={submit} disabled={!ok || busy} data-netting-submit>{N.submit}</Button></div>}
      </>}
      {d.history.length > 0 && <div>
        <h3 className="mb-1 text-xs font-medium text-fg-2">{N.history}</h3>
        <ul className="divide-y divide-line text-xs" data-netting-history>{d.history.map((h) => (
          <li key={h.id} className="flex flex-wrap gap-2 py-1"><span className="num">{fmt.date(h.date)}</span><b className="num">{fmt.num(Number(h.amount))}</b><span className="text-fg-2" dir="ltr">{h.receivable} ⇄ {h.payable}</span>{h.invoices > 0 && <span className="text-fg-2">{fill(N.invoicesN, { n: fmt.num(h.invoices) })}</span>}{h.note && <span>— {h.note}</span>}
            <button type="button" className="text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${h.voucher.id}`)}>{t.treasury.voucher}</button></li>))}</ul>
      </div>}
    </div>
  );
}

export const usePosTerminals = (le: string) => useResource((signal) => api<PosList>('GET', `/finance/entities/${le}/pos-terminals`, { signal }), [le], ['finance']);
