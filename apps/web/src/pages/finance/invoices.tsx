/* Parties, invoices, taxes and deductions, settlement and aging, step F-3a (ADR-066). Drafts are written by accounting;
   the chief accountant issues them (numbered, a system voucher each) and corrects an issued one with a credit note. A
   receipt or payment is allocated to invoices; the aging shows what is open by days past due. A party's bank change
   waits for a second person. The rules and totals are the server's (@pax/domain invoicing.ts); the editor shows the
   same totals before saving. */
import { useEffect, useMemo, useState } from 'react';
import { Building2, FilePlus2, Hourglass, Percent, Plus, Receipt, Trash2, Undo2 } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, Segmented, cn } from '@pax/ui';
import { DEFAULT_TAX_CODES, discountIssue, idDigits, invoiceTotals, itemIdValid, termDiscount, type InvoiceLineIn, type TaxCode } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';
import { PartyTaxFields } from './ir-tax';

interface Entity { id: string; book: { standard: 'ir' | 'fr'; decimals: number } | null }
interface Code extends TaxCode { name: string; active: boolean; draft: boolean }
interface Party { code: string; name: string; role: 'customer' | 'supplier' | 'both'; nationalId: string | null; economicCode: string | null; siret: string | null; vatNo: string | null; iban: string | null; pendingIban: string | null; pendingBy: string | null; paymentDays: number; active: boolean; buyerType?: string | null; postalCode?: string | null; branchCode?: string | null; outsideSystem?: boolean }
interface Totals { net: string; taxes: { code: string; amount: string }[]; gross: string; deductions: { code: string; amount: string }[]; payable: string }
interface Inv { held?: string | null; source?: string | null; id: string; kind: 'sales' | 'purchase'; credit: boolean; creditOf: string | null; number: number | null; state: 'draft' | 'issued'; partyCode: string; partyName: string | null; date: string; dueDate: string; reference: string | null; description: string | null; payable: string; open: string | null; totals: Totals; version: number; voucher: { id: string; state: string } | null }
interface InvFull { open?: string; discountAccount?: string; discounts?: { id: string; date: string; amount: string; account: string; voucherId: string; note: string | null }[]; id: string; kind: 'sales' | 'purchase'; credit: boolean; number: number | null; state: string; partyCode: string; partyAccount: string; date: string; dueDate: string; reference: string | null; description: string | null; lines: InvoiceLineIn[]; deductions: string[]; totals: Totals; version: number; voucherId: string | null; can: { edit: boolean; issue: boolean; credit: boolean } }

const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const today = () => new Date().toISOString().slice(0, 10);
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const PARTY_ACC: Record<'ir' | 'fr', Record<'sales' | 'purchase', string>> = { ir: { sales: '111201', purchase: '211001' }, fr: { sales: '411000', purchase: '401000' } };
const LINE_ACC: Record<'ir' | 'fr', Record<'sales' | 'purchase', string>> = { ir: { sales: '411003', purchase: '511101' }, fr: { sales: '704000', purchase: '604000' } };

/* ---------------------------------------------------------------- invoices */
export function InvoicesView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const I = t.invoices;
  const toast = useToast();
  const [kind, setKind] = useState<'sales' | 'purchase'>('sales');
  const r = useResource((signal) => api<{ items: Inv[]; can: { write: boolean; issue: boolean } }>('GET', `/finance/entities/${e.id}/invoices?kind=${kind}`, { signal }), [e.id, kind], ['finance']);
  const [edit, setEdit] = useState<string | 'new' | null>(null);
  const [credit, setCredit] = useState<string | null>(null);
  const [discount, setDiscount] = useState<string | null>(null);
  const [alloc, setAlloc] = useState(false);
  const [codes, setCodes] = useState(false);
  const issue = async (x: Inv) => { try { await api('POST', `/finance/invoices/${x.id}/issue`, { body: { expectedVersion: x.version } }); invalidate('finance'); toast(I.issuedToast); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  return (
    <Panel flush title={I.title} icon={<Receipt className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
      <Segmented ariaLabel={I.title} value={kind} onChange={(v) => setKind(v as typeof kind)} options={[{ value: 'sales', label: I.kinds.sales }, { value: 'purchase', label: I.kinds.purchase }]} />
      <Button size="sm" variant="ghost" onClick={() => setCodes(true)} data-tax-codes><Percent className="size-3.5" />{I.codes}</Button>
      {r.data?.can.write && <Button size="sm" variant="ghost" onClick={() => setAlloc(true)} data-allocate>{I.allocate}</Button>}
      {r.data?.can.write && <Button size="sm" variant="secondary" onClick={() => setEdit('new')} data-new-invoice><FilePlus2 className="size-3.5" />{I.newInvoice}</Button>}
    </div>}>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={I.none} /> : (
        <table className="w-full text-sm" data-invoices>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{I.number}</th><th>{I.date}</th><th>{I.party}</th><th>{I.reference}</th><th>{I.payable}</th><th>{I.open}</th><th>{I.due}</th><th>{I.state}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((x) => (
            <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1.5" data-invoice-row={x.reference ?? x.id}>
              <td className="num">{x.number ? `${x.credit ? I.creditPrefix : ''}${fmt.num(x.number)}` : <span className="text-fg-3">{I.draft}</span>}</td>
              <td className="num">{fmt.date(x.date)}</td><td>{x.partyName ?? x.partyCode}</td><td className="text-xs">{x.reference ?? '—'}</td>
              <td className={cn('num', x.credit && 'text-danger')}>{x.credit ? '−' : ''}{fmt.num(Number(x.payable))}</td>
              <td className="num">{x.open === null ? '—' : fmt.num(Number(x.open))}</td>
              <td className={cn('num text-xs', x.open !== null && Number(x.open) > 0 && x.dueDate < today() && 'font-semibold text-danger')}>{fmt.date(x.dueDate)}</td>
              <td>{x.credit ? <Badge tone="warning">{I.creditNote}</Badge> : <Badge tone={x.state === 'issued' ? 'success' : 'neutral'}>{I.states[x.state]}</Badge>}{x.source && <span className="ms-1.5 text-2xs text-fg-3" title={I.linkedHint} data-linked-source>{I.linked}</span>}{x.held && <span className="ms-1.5" title={I.heldHint} data-invoice-held={x.held}><Badge tone="warning">{I.held}</Badge></span>}</td>
              <td className="whitespace-nowrap text-end">
                {x.state === 'draft' && d.can.write && <Button size="sm" variant="ghost" onClick={() => setEdit(x.id)}>{I.edit}</Button>}
                {x.state === 'draft' && d.can.issue && <Button size="sm" variant="secondary" onClick={() => void issue(x)} data-issue>{I.issue}</Button>}
                {x.state === 'issued' && !x.credit && !x.source && d.can.issue && <Button size="sm" variant="ghost" onClick={() => setCredit(x.id)} data-credit><Undo2 className="size-3.5" />{I.creditNote}</Button>}
                {x.state === 'issued' && !x.credit && d.can.issue && x.open !== null && Number(x.open) > 0 && <Button size="sm" variant="ghost" onClick={() => setDiscount(x.id)} data-discount>{I.disc.button}</Button>}
                {x.voucher && <button type="button" className="ms-1 text-xs text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${x.voucher!.id}`)}>{I.voucher}</button>}
              </td>
            </tr>))}</tbody>
        </table>
      )}</Loaded>
      {edit && e.book && <InvoiceDialog e={e} kind={kind} id={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
{discount && <DiscountDialog id={discount} decimals={e.book?.decimals ?? 0} onClose={() => setDiscount(null)} />}
      {credit && <CreditDialog id={credit} onClose={() => setCredit(null)} />}
      {alloc && <AllocateDialog e={e} kind={kind} invoices={(r.data?.items ?? []).filter((x) => x.open !== null && Number(x.open) > 0)} onClose={() => setAlloc(false)} />}
      {codes && <CodesDialog e={e} onClose={() => setCodes(false)} />}
    </Panel>
  );
}

function InvoiceDialog({ e, kind, id, onClose }: { e: Entity; kind: 'sales' | 'purchase'; id: string | null; onClose: () => void }) {
  const { t, fmt } = useT();
  const I = t.invoices;
  const std = e.book!.standard; const dec = e.book!.decimals;
  const codesR = useResource((signal) => api<{ items: Code[] }>('GET', `/finance/entities/${e.id}/tax-codes`, { signal }), [e.id]);
  const partiesR = useResource((signal) => api<{ items: Party[] }>('GET', `/finance/entities/${e.id}/parties`, { signal }), [e.id]);
  const cur = useResource((signal) => (id ? api<InvFull>('GET', `/finance/invoices/${id}`, { signal }) : Promise.resolve(null)), [id]);
  const [state, setState] = useState<{ partyCode: string; date: string; dueDate: string; reference: string; description: string; lines: InvoiceLineIn[]; deductions: string[]; version: number } | null>(null);
  const k = cur.data?.kind ?? kind;
  useEffect(() => {
    if (state || (id && !cur.data)) return;
    const c = cur.data;
    setState(c ? { partyCode: c.partyCode, date: c.date, dueDate: c.dueDate, reference: c.reference ?? '', description: c.description ?? '', lines: c.lines, deductions: c.deductions, version: c.version }
      : { partyCode: '', date: today(), dueDate: '', reference: '', description: '', lines: [{ description: '', quantity: '1', unitPrice: '', account: LINE_ACC[std][kind], taxes: std === 'ir' ? ['VAT'] : ['TVA20'] }], deductions: [], version: 0 });
  }, [state, id, cur.data, std, kind]);
  const codes = (codesR.data?.items ?? DEFAULT_TAX_CODES[std].map((c) => ({ ...c, active: c.active ?? true, draft: true }))).filter((c) => c.active);
  const parties = (partiesR.data?.items ?? []).filter((p) => p.active && (p.role === 'both' || (k === 'sales' ? p.role === 'customer' : p.role === 'supplier')));
  const s = state;
  const preview = useMemo(() => (s ? invoiceTotals(s.lines.map((l) => ({ ...l, quantity: clean(l.quantity) || '0', unitPrice: clean(l.unitPrice) || '0', discount: clean(l.discount ?? '') || null })), s.deductions, codes, dec) : null), [s, codes, dec]);
  if (!s) return null;
  const set = (p: Partial<typeof s>) => setState({ ...s, ...p });
  const setLine = (i: number, p: Partial<InvoiceLineIn>) => set({ lines: s.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const ok = !!s.partyCode && !!preview && preview.issues.length === 0 && s.lines.every((l) => l.description.trim() && /^\d+$/.test(l.account));
  const body = { kind: k, partyCode: s.partyCode, partyAccount: PARTY_ACC[std][k], date: s.date, dueDate: s.dueDate || null, reference: s.reference.trim() || null, description: s.description.trim() || null, deductions: s.deductions, lines: s.lines.map((l) => ({ description: l.description.trim(), quantity: clean(l.quantity), unitPrice: clean(l.unitPrice), account: l.account, taxes: l.taxes, ...(std === 'ir' ? { discount: clean(l.discount ?? '') || null, itemId: l.itemId ? idDigits(l.itemId) : null, exempt: l.exempt ?? null } : {}) })) };
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={id ? I.edit : `${I.newInvoice} · ${I.kinds[k]}`} description={I.editorHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { if (id) await api('PUT', `/finance/invoices/${id}`, { body: { ...body, expectedVersion: s.version } }); else await api('POST', `/finance/entities/${e.id}/invoices`, { body }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label={I.party} value={s.partyCode} onChange={(v) => set({ partyCode: v })} options={[{ value: '', label: '—' }, ...parties.map((p) => ({ value: p.code, label: `${p.code} · ${p.name}` }))]} />
        <label className="grid gap-1 text-sm">{I.date}<input type="date" className={field} value={s.date} onChange={(x) => set({ date: x.target.value })} aria-label={I.date} dir="ltr" /></label>
        <label className="grid gap-1 text-sm">{I.due}<input type="date" className={field} value={s.dueDate} onChange={(x) => set({ dueDate: x.target.value })} aria-label={I.due} dir="ltr" /></label>
        <TextField label={I.reference} value={s.reference} onChange={(v) => set({ reference: v })} />
        <TextField label={I.description} value={s.description} onChange={(v) => set({ description: v })} />
      </div>
      <table className="mt-2 w-full text-sm" data-invoice-lines>
        <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-1 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{I.lineDescription}</th><th>{I.quantity}</th><th>{I.unitPrice}</th>{std === 'ir' && <><th>{t.irTax.line.discount}</th><th>{t.irTax.line.itemId}</th></>}<th>{I.account}</th><th>{I.taxes}</th><th>{I.net}</th><th /></tr></thead>
        <tbody>{s.lines.map((l, i) => (
          <tr key={i} className="[&>td]:px-1 [&>td]:py-0.5">
            <td><input aria-label={`${I.lineDescription} ${i + 1}`} className={cn(field, 'w-full')} value={l.description} onChange={(x) => setLine(i, { description: x.target.value })} /></td>
            <td><input aria-label={`${I.quantity} ${i + 1}`} className={cn(field, 'num w-20')} value={l.quantity} onChange={(x) => setLine(i, { quantity: x.target.value })} dir="ltr" /></td>
            <td><input aria-label={`${I.unitPrice} ${i + 1}`} className={cn(field, 'num w-32')} value={l.unitPrice} onChange={(x) => setLine(i, { unitPrice: x.target.value })} dir="ltr" /></td>
            {std === 'ir' && <><td><input aria-label={`${t.irTax.line.discount} ${i + 1}`} className={cn(field, 'num w-24')} value={l.discount ?? ''} onChange={(x) => setLine(i, { discount: x.target.value })} dir="ltr" placeholder="0" /></td>
              <td><input aria-label={`${t.irTax.line.itemId} ${i + 1}`} className={cn(field, 'num w-36', l.itemId && !itemIdValid(l.itemId) && 'border-danger')} value={l.itemId ?? ''} onChange={(x) => setLine(i, { itemId: x.target.value })} dir="ltr" title={t.irTax.line.itemHint} /></td></>}
            <td><input aria-label={`${I.account} ${i + 1}`} className={cn(field, 'num w-24')} value={l.account} onChange={(x) => setLine(i, { account: x.target.value })} dir="ltr" /></td>
            <td><select aria-label={`${I.taxes} ${i + 1}`} className={field} value={l.exempt ? `@${l.exempt}` : l.taxes[0] ?? ''} onChange={(x) => setLine(i, x.target.value.startsWith('@') ? { taxes: [], exempt: x.target.value.slice(1) as 'exempt' | 'out-of-scope' } : { taxes: x.target.value ? [x.target.value] : [], exempt: null })}><option value="">{I.noTax}</option>{std === 'ir' && <><option value="@exempt">{t.irTax.line.exempt}</option><option value="@out-of-scope">{t.irTax.line.outOfScope}</option></>}{codes.filter((c) => c.kind === 'tax').map((c) => <option key={c.code} value={c.code}>{c.code} · {c.rate}%</option>)}</select></td>
            <td className="num text-xs">{preview?.totals.lines[i] ? fmt.num(Number(preview.totals.lines[i]!.net)) : '—'}</td>
            <td>{s.lines.length > 1 && <Button size="sm" variant="ghost" aria-label={I.removeLine} onClick={() => set({ lines: s.lines.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></Button>}</td>
          </tr>))}</tbody>
      </table>
      <Button size="sm" variant="ghost" onClick={() => set({ lines: [...s.lines, { description: '', quantity: '1', unitPrice: '', account: LINE_ACC[std][k], taxes: s.lines[0]?.taxes ?? [] }] })}><Plus className="size-3.5" />{I.addLine}</Button>
      <div className="mt-2 flex flex-wrap gap-3 text-xs">{codes.filter((c) => c.kind === 'deduction').map((c) => (
        <label key={c.code} className="flex items-center gap-1.5"><input type="checkbox" checked={s.deductions.includes(c.code)} onChange={(x) => set({ deductions: x.target.checked ? [...s.deductions, c.code] : s.deductions.filter((d) => d !== c.code) })} />{c.name} ({c.rate}%)</label>))}
      </div>
      {preview && <dl className="mt-2 grid max-w-sm grid-cols-2 gap-x-6 gap-y-0.5 rounded-lg bg-surface-2 p-2 text-xs" data-invoice-totals>
        <dt>{I.net}</dt><dd className="num">{fmt.num(Number(preview.totals.net))}</dd>
        {preview.totals.taxes.map((x) => <FragmentPair key={x.code} a={x.code} b={fmt.num(Number(x.amount))} />)}
        <dt>{I.gross}</dt><dd className="num">{fmt.num(Number(preview.totals.gross))}</dd>
        {preview.totals.deductions.map((x) => <FragmentPair key={x.code} a={`− ${x.code}`} b={fmt.num(Number(x.amount))} />)}
        <dt className="font-semibold">{I.payable}</dt><dd className="num font-semibold" data-payable>{fmt.num(Number(preview.totals.payable))}</dd>
      </dl>}
      {codes.some((c) => c.draft) && <p className="text-2xs text-warning">{I.draftCodes}</p>}
    </FormDialog>
  );
}
function FragmentPair({ a, b }: { a: string; b: string }) { return <><dt>{a}</dt><dd className="num">{b}</dd></>; }

function CreditDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, fmt } = useT();
  const I = t.invoices;
  const r = useResource((signal) => api<InvFull>('GET', `/finance/invoices/${id}`, { signal }), [id]);
  const [q, setQ] = useState<Record<number, string>>({});
  const [reason, setReason] = useState(''); const [date, setDate] = useState(today()); const [subject, setSubject] = useState<'correction' | 'return'>('correction');
  const lines = Object.entries(q).filter(([, v]) => Number(clean(v)) > 0).map(([i, v]) => ({ index: Number(i), quantity: clean(v) }));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={I.creditNote} description={I.creditHelp} submitLabel={I.issueCredit} canSubmit={lines.length > 0 && reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', `/finance/invoices/${id}/credit-note`, { body: { date, reason: reason.trim(), lines, subject } }); invalidate('finance'); onClose(); }}>
      <Loaded r={r}>{(d) => (
        <ul className="space-y-1 text-sm">{d.lines.map((l, i) => (
          <li key={i} className="flex items-center gap-2"><span className="flex-1">{l.description} <span className="text-xs text-fg-3">({fmt.num(Number(l.quantity))} × {fmt.num(Number(l.unitPrice))})</span></span>
            <input aria-label={`${I.creditQuantity} ${i + 1}`} className={cn(field, 'num w-24')} value={q[i] ?? ''} onChange={(x) => setQ({ ...q, [i]: x.target.value })} dir="ltr" placeholder="0" /></li>))}</ul>
      )}</Loaded>
      <label className="grid gap-1 text-sm">{I.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={I.date} dir="ltr" /></label>
      <TextField label={I.reason} value={reason} onChange={setReason} />
      <SelectField label={t.irTax.credit.subject} value={subject} onChange={(x) => setSubject(x as 'correction' | 'return')} options={[{ value: 'correction', label: t.irTax.credit.correction }, { value: 'return', label: t.irTax.credit.return }]} />
      <p className="text-2xs text-fg-3">{t.irTax.credit.help}</p>
    </FormDialog>
  );
}

/* F-9j (TR-07): a cash discount for prompt payment, at most what is open; the terms (a percentage within some days of
   the invoice) suggest the amount; VAT is not changed here (that is a credit note) */
function DiscountDialog({ id, decimals, onClose }: { id: string; decimals: number; onClose: () => void }) {
  const { t, fmt } = useT();
  const I = t.invoices; const D = I.disc;
  const r = useResource((signal) => api<InvFull>('GET', `/finance/invoices/${id}`, { signal }), [id]);
  const [date, setDate] = useState(today()); const [amount, setAmount] = useState(''); const [pct, setPct] = useState(''); const [days, setDays] = useState('10');
  const [account, setAccount] = useState<string | null>(null); const [note, setNote] = useState('');
  const [cancelling, setCancelling] = useState<string | null>(null); const [cReason, setCReason] = useState('');
  const toast = useToast();
  const cancel = async (did: string) => { try { await api('POST', `/finance/invoices/${id}/discounts/${did}/cancel`, { body: { date, reason: cReason.trim() } }); setCancelling(null); invalidate('finance'); toast(t.common.saved); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  return (
    <Loaded r={r}>{(d) => {
      const open = d.open ?? '0';
      const suggested = pct ? termDiscount(open, clean(pct), Number(clean(days)) || null, d.date, date, decimals) : null;
      const a = clean(amount) || suggested || '';
      const issue = a ? discountIssue(a, open, decimals) : 'amount';
      const acc = account ?? d.discountAccount ?? '';
      return (
        <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(D.title, { n: String(d.number ?? '') })} description={D.help} submitLabel={D.button} canSubmit={!issue && /^\d{2,20}$/.test(acc)}
          onSubmit={async () => { await api('POST', `/finance/invoices/${id}/discount`, { body: { date, amount: a, account: acc, note: note.trim() || null, expectedVersion: d.version } }); invalidate('finance'); onClose(); }}>
          <p className="text-sm" data-open>{fill(D.open, { a: fmt.dec(open) })}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label={D.pct} value={pct} onChange={setPct} dir="ltr" inputMode="numeric" optional />
            <TextField label={D.days} value={days} onChange={setDays} dir="ltr" inputMode="numeric" />
            <label className="grid gap-1 text-sm">{I.date}<input type="date" className={field} value={date} onChange={(x) => setDate(x.target.value)} aria-label={I.date} dir="ltr" /></label>
            <TextField label={D.amount} value={amount} onChange={setAmount} dir="ltr" inputMode="numeric" placeholder={suggested && suggested !== '0' ? suggested : undefined} />
            <TextField label={D.account} value={acc} onChange={setAccount} dir="ltr" inputMode="numeric" />
            <TextField label={D.note} value={note} onChange={setNote} optional />
          </div>
          {suggested !== null && <p className="text-xs text-fg-2" data-suggested>{Number(suggested) > 0 ? fill(D.suggested, { a: fmt.dec(suggested) }) : D.late}</p>}
          {issue === 'open' && <p className="text-xs text-danger" data-over>{D.over}</p>}
          {(d.discounts ?? []).length > 0 && <ul className="text-xs text-fg-2" data-discounts>{d.discounts!.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2">{fmt.date(x.date)}{fmt.sep}{fmt.dec(x.amount)}{fmt.sep}{x.account}
            {cancelling === x.id ? <><input aria-label={D.cancelReason} className={cn(field, 'h-7 w-48')} value={cReason} onChange={(z) => setCReason(z.target.value)} /><Button size="sm" variant="ghost" disabled={cReason.trim().length < 3} onClick={() => void cancel(x.id)} data-confirm-cancel>{D.cancel}</Button></>
              : <button type="button" className="text-danger hover:underline" onClick={() => { setCancelling(x.id); setCReason(''); }} data-cancel-discount>{D.cancel}</button>}</li>)}</ul>}
        </FormDialog>
      );
    }}</Loaded>
  );
}

function AllocateDialog({ e, kind, invoices, onClose }: { e: Entity; kind: 'sales' | 'purchase'; invoices: Inv[]; onClose: () => void }) {
  const { t, fmt } = useT();
  const I = t.invoices;
  const txns = useResource((signal) => api<{ items: { id: string; kind: string; date: string; amount: string; counterDetails: (string | null)[]; reference: string | null }[] }>('GET', `/finance/entities/${e.id}/treasury/txns`, { signal }), [e.id]);
  /* F-9n (audit AU-E1): the cheques that still stand settle invoices too */
  const dir = kind === 'sales' ? 'received' : 'issued';
  const cheques = useResource((signal) => api<{ items: { id: string; number: string; dueDate: string; amount: string; partyDetails: (string | null)[]; state: string }[] }>('GET', `/finance/entities/${e.id}/cheques?direction=${dir}`, { signal }), [e.id, dir]);
  const [txn, setTxn] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const chqs = (cheques.data?.items ?? []).filter((c) => ['in-hand', 'in-collection', 'cleared', 'endorsed', 'issued'].includes(c.state)).map((c) => ({ id: c.id, kind: kind === 'sales' ? 'receipt' : 'payment', date: c.dueDate, amount: c.amount, counterDetails: c.partyDetails, reference: `${I.chequeTag} ${c.number}`, cheque: true }));
  const tx = [...(txns.data?.items ?? []), ...chqs].find((x) => x.id === txn);
  const mine = invoices.filter((x) => !tx || x.partyCode === tx.counterDetails[0]);
  const parts = Object.entries(amounts).filter(([, v]) => Number(clean(v)) > 0).map(([invoiceId, v]) => ({ invoiceId, amount: clean(v) }));
  const list = [...(txns.data?.items ?? []).filter((x) => x.kind === (kind === 'sales' ? 'receipt' : 'payment')), ...chqs];
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={I.allocate} description={I.allocateHelp} submitLabel={I.allocate} canSubmit={!!txn && parts.length > 0}
      onSubmit={async () => { await api('POST', `/finance/entities/${e.id}/allocations`, { body: { txnId: txn, parts } }); invalidate('finance'); onClose(); }}>
      <SelectField label={kind === 'sales' ? I.receiptOrCheque : I.paymentOrCheque} value={txn} onChange={setTxn} options={[{ value: '', label: '—' }, ...list.map((x) => ({ value: x.id, label: `${fmt.date(x.date)}${fmt.sep}${x.counterDetails[0] ?? ''}${fmt.sep}${fmt.num(Number(x.amount))}${x.reference ? `${fmt.sep}${x.reference}` : ''}` }))]} />
      {tx && (mine.length === 0 ? <p className="text-sm text-fg-2">{I.noOpen}</p> : <ul className="space-y-1 text-sm">{mine.map((x) => (
        <li key={x.id} className="flex items-center gap-2"><span className="flex-1">{x.reference ?? `#${x.number}`}{fmt.sep}{I.open} {fmt.num(Number(x.open))}</span>
          <input aria-label={`${I.amount} ${x.reference ?? x.number}`} className={cn(field, 'num w-32')} value={amounts[x.id] ?? ''} onChange={(z) => setAmounts({ ...amounts, [x.id]: z.target.value })} dir="ltr" /></li>))}</ul>)}
    </FormDialog>
  );
}

function CodesDialog({ e, onClose }: { e: Entity; onClose: () => void }) {
  const { t } = useT();
  const I = t.invoices;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: (Code & { version: number })[]; can: { manage: boolean } }>('GET', `/finance/entities/${e.id}/tax-codes`, { signal }), [e.id], ['finance']);
  const [rates, setRates] = useState<Record<string, string>>({});
  const save = async (c: Code) => { try { await api('PUT', `/finance/entities/${e.id}/tax-codes`, { body: { code: c.code, name: c.name, kind: c.kind, rate: rates[c.code] ?? c.rate, salesAccount: c.salesAccount, purchaseAccount: c.purchaseAccount, base: c.base, active: c.active } }); invalidate('finance'); toast(t.common.saved); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={I.codes} description={I.codesHelp} submitLabel={t.common.close} canSubmit onSubmit={async () => onClose()}>
      <Loaded r={r}>{(d) => (
        <table className="w-full text-sm" data-codes>
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-1 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{I.code}</th><th>{I.codeName}</th><th>{I.rate}</th><th>{I.salesAccount}</th><th>{I.purchaseAccount}</th><th /></tr></thead>
          <tbody>{d.items.map((c) => (
            <tr key={c.code} className="[&>td]:px-1 [&>td]:py-0.5" data-code-row={c.code}>
              <td className="font-mono text-xs">{c.code}</td><td className="text-xs">{c.name}{c.draft && <span className="ms-1"><Badge tone="warning">{I.draftBadge}</Badge></span>}</td>
              <td>{d.can.manage ? <input aria-label={`${I.rate} ${c.code}`} className={cn(field, 'num w-20')} value={rates[c.code] ?? c.rate} onChange={(x) => setRates({ ...rates, [c.code]: x.target.value })} dir="ltr" /> : `${c.rate}%`}</td>
              <td className="num text-xs">{c.salesAccount}</td><td className="num text-xs">{c.purchaseAccount}</td>
              <td>{d.can.manage && <Button size="sm" variant="ghost" onClick={() => void save(c)}>{c.draft ? I.confirm : t.common.save}</Button>}</td>
            </tr>))}</tbody>
        </table>
      )}</Loaded>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- parties */
export function PartiesView({ e }: { e: Entity }) {
  const { t } = useT();
  const I = t.invoices;
  const toast = useToast();
  const r = useResource((signal) => api<{ items: Party[]; can: { write: boolean; approve: boolean }; me: string }>('GET', `/finance/entities/${e.id}/parties`, { signal }), [e.id], ['finance']);
  const [edit, setEdit] = useState<Party | 'new' | null>(null);
  const decide = async (code: string, approve: boolean) => { try { await api('POST', `/finance/entities/${e.id}/parties/${encodeURIComponent(code)}/bank`, { body: { approve } }); invalidate('finance'); toast(t.common.saved); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  return (
    <Panel flush title={I.parties} icon={<Building2 className="size-4" />} actions={r.data?.can.write ? <Button size="sm" variant="secondary" onClick={() => setEdit('new')} data-new-party><Plus className="size-3.5" />{I.newParty}</Button> : undefined}>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState title={I.noParties} /> : (
        <table className="w-full text-sm" data-parties>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{I.code}</th><th>{I.codeName}</th><th>{I.role}</th><th>{I.ids}</th><th>{I.iban}</th><th>{I.terms}</th><th /></tr></thead>
          <tbody className="divide-y divide-line">{d.items.map((p) => (
            <tr key={p.code} className="[&>td]:px-3 [&>td]:py-1.5 align-top" data-party-row={p.code}>
              <td className="font-mono text-xs">{p.code}</td><td>{p.name}</td><td className="text-xs">{I.roles[p.role]}</td>
              <td className="text-2xs text-fg-2" dir="ltr">{[p.nationalId, p.economicCode, p.siret, p.vatNo].filter(Boolean).join(' · ') || '—'}</td>
              <td className="font-mono text-2xs" dir="ltr">{p.iban ?? '—'}{p.pendingIban !== null && <div className="mt-0.5 font-sans" data-pending-bank><Badge tone="warning">{I.pendingBank}</Badge> <span className="font-mono">{p.pendingIban || '—'}</span>
                {d.can.approve && p.pendingBy !== d.me && <><Button size="sm" variant="ghost" onClick={() => void decide(p.code, true)} data-approve-bank>{I.approveBank}</Button><Button size="sm" variant="ghost" onClick={() => void decide(p.code, false)}>{I.refuseBank}</Button></>}</div>}</td>
              <td className="num text-xs">{p.paymentDays}</td>
              <td className="text-end">{d.can.write && <Button size="sm" variant="ghost" onClick={() => setEdit(p)}>{I.edit}</Button>}</td>
            </tr>))}</tbody>
        </table>
      )}</Loaded>
      {edit && <PartyDialog le={e.id} ir={e.book?.standard === 'ir'} p={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Panel>
  );
}

function PartyDialog({ le, p, ir, onClose }: { le: string; p: Party | null; ir?: boolean; onClose: () => void }) {
  const { t } = useT();
  const I = t.invoices;
  const toast = useToast();
  const [v, setV] = useState({ code: p?.code ?? '', name: p?.name ?? '', role: p?.role ?? 'customer', nationalId: p?.nationalId ?? '', economicCode: p?.economicCode ?? '', siret: p?.siret ?? '', vatNo: p?.vatNo ?? '', iban: p?.pendingIban ?? p?.iban ?? '', paymentDays: String(p?.paymentDays ?? 30), buyerType: p?.buyerType ?? '', postalCode: p?.postalCode ?? '', branchCode: p?.branchCode ?? '', outsideSystem: !!p?.outsideSystem });
  const set = (x: Partial<typeof v>) => setV({ ...v, ...x });
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={p ? `${I.edit} · ${p.code}` : I.newParty} description={I.partyHelp} submitLabel={t.common.save} canSubmit={!!v.code.trim() && !!v.name.trim()}
      onSubmit={async () => { const res = await api<{ pendingBankChange: boolean }>('PUT', `/finance/entities/${le}/parties`, { body: { code: v.code.trim(), name: v.name.trim(), role: v.role, nationalId: v.nationalId.trim() || null, economicCode: v.economicCode.trim() || null, siret: v.siret.trim() || null, vatNo: v.vatNo.trim() || null, iban: v.iban.replace(/\s+/g, '').toUpperCase() || null, paymentDays: Number(v.paymentDays) || 0, ...(ir ? { buyerType: v.buyerType || null, postalCode: v.postalCode.trim() || null, branchCode: v.branchCode.trim() || null, outsideSystem: v.outsideSystem } : {}) } }); invalidate('finance'); if (res.pendingBankChange) toast(I.bankPendingToast); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        {p ? <p className="grid gap-1 text-sm">{I.code}<b className="font-mono">{p.code}</b></p> : <TextField label={I.code} value={v.code} onChange={(x) => set({ code: x })} dir="ltr" />}
        <TextField label={I.codeName} value={v.name} onChange={(x) => set({ name: x })} />
        <SelectField label={I.role} value={v.role} onChange={(x) => set({ role: x as Party['role'] })} options={(['customer', 'supplier', 'both'] as const).map((k) => ({ value: k, label: I.roles[k] }))} />
        <TextField label={I.paymentDays} value={v.paymentDays} onChange={(x) => set({ paymentDays: x })} inputMode="numeric" dir="ltr" />
        {ir ? <PartyTaxFields v={v} set={set} /> : <TextField label={I.nationalId} value={v.nationalId} onChange={(x) => set({ nationalId: x })} dir="ltr" />}
        <TextField label={I.economicCode} value={v.economicCode} onChange={(x) => set({ economicCode: x })} dir="ltr" />
        <TextField label="SIREN / SIRET" value={v.siret} onChange={(x) => set({ siret: x })} dir="ltr" />
        <TextField label={I.vatNo} value={v.vatNo} onChange={(x) => set({ vatNo: x })} dir="ltr" />
        <TextField label={I.iban} hint={p ? I.ibanHint : undefined} value={v.iban} onChange={(x) => set({ iban: x })} dir="ltr" />
      </div>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- aging */
export function AgingView({ e }: { e: Entity }) {
  const { t, fmt } = useT();
  const I = t.invoices;
  const [kind, setKind] = useState<'sales' | 'purchase'>('sales');
  const [at, setAt] = useState(today());
  const r = useResource((signal) => api<{ parties: { party: string; name: string | null; buckets: Record<string, string>; total: string }[]; totals: Record<string, string>; total: string }>('GET', `/finance/entities/${e.id}/aging?kind=${kind}&at=${at}`, { signal }), [e.id, kind, at], ['finance']);
  const B = ['current', '1-30', '31-60', '61-90', '90+'] as const;
  const n = (v: string) => (Number(v) === 0 ? '—' : fmt.num(Number(v)));
  return (
    <Panel flush title={I.aging} icon={<Hourglass className="size-4" />} actions={<div className="flex items-center gap-2">
      <Segmented ariaLabel={I.aging} value={kind} onChange={(v) => setKind(v as typeof kind)} options={[{ value: 'sales', label: I.receivables }, { value: 'purchase', label: I.payables }]} />
      <input type="date" aria-label={I.at} className={field} value={at} onChange={(x) => x.target.value && setAt(x.target.value)} dir="ltr" />
    </div>}>
      <Loaded r={r}>{(d) => d.parties.length === 0 ? <EmptyState title={I.nothingOpen} /> : (
        <table className="w-full text-sm" data-aging>
          <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{I.party}</th>{B.map((b) => <th key={b}>{I.buckets[b]}</th>)}<th>{I.total}</th></tr></thead>
          <tbody className="divide-y divide-line">{d.parties.map((p) => (
            <tr key={p.party} className="[&>td]:px-3 [&>td]:py-1.5" data-aging-row={p.party}>
              <td>{p.name ?? p.party}</td>{B.map((b) => <td key={b} className={cn('num', b !== 'current' && Number(p.buckets[b]) > 0 && 'text-danger')} data-bucket={b}>{n(p.buckets[b]!)}</td>)}<td className="num font-semibold">{n(p.total)}</td>
            </tr>))}
            <tr className="bg-surface-2 font-semibold [&>td]:px-3 [&>td]:py-1.5"><td>{I.total}</td>{B.map((b) => <td key={b} className="num">{n(d.totals[b]!)}</td>)}<td className="num">{n(d.total)}</td></tr>
          </tbody>
        </table>
      )}</Loaded>
    </Panel>
  );
}
