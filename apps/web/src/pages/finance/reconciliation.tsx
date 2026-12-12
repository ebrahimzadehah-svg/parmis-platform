/* Bank reconciliation, step F-2b (ADR-065): a bank's statement imported (previewed first, a re-import changes nothing),
   matched one to one with the posted lines of the bank, and the reconciliation at a date: book balance, open items of
   each side, the bank balance they imply against the statement's. Matching by hand: same amount, one to one.
   F-9i (TR-15): rows pasted from a spreadsheet; many lines of each side picked and matched as one group of the same
   total; a statement line the books do not have booked from here (fee, interest); the reconciliation statement printed. */
import { useRef, useState, useEffect } from 'react';
import { Eye, FileUp, Link2, Scale, Unlink, Wand2 } from 'lucide-react';
import { Badge, Button, EmptyState, Panel, cn } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { PrintDocument, PrintSection, PrintSignatures } from '@/lib/print';
import { groupMatchIssue, sumAmounts } from '@pax/domain';
import { navigate } from '@/lib/router';
import { FormDialog, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type DateFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY/MM/DD' | 'DD.MM.YYYY';
interface Mapping { delimiter: ',' | ';' | '\t'; header: boolean; dateColumn: number; dateFormat: DateFormat; amountColumn: number | null; inColumn: number | null; outColumn: number | null; descriptionColumn: number | null; referenceColumn: number | null; decimalComma: boolean }
interface SLine { id: string; date: string; amount: string; description: string | null; reference: string | null; matchedTo: string | null; method: string | null; bookedVoucherId?: string | null }
interface RGroup { items: { id: string; date: string; amount: string }[]; total: string }
interface BLine { id: string; date: string; amount: string; description: string | null; reference: string | null; number: number | null; voucherId: string; matchedTo: string | null }
interface Rec { bank: { id: string; code: string; name: string }; at: string; decimals: number; bookBalance: string; implied: string; statementBalance: string | null; difference: string | null; matched: number; openBook: BLine[]; openStatement: SLine[]; matchedLines: (SLine & { book: BLine | null })[]; groups?: { id: string; statement: SLine[]; book: BLine[] }[]; statementGroups?: { inTransit: RGroup; outstanding: RGroup; bankIn: RGroup; bankOut: RGroup }; imports: { id: string; fileName: string; at: string; summary: { lines: number; newLines: number; duplicates: number; rejected: number; matched: number } }[]; can: { write: boolean } }

const field = 'h-8 rounded-lg border border-line-input bg-surface px-2 text-sm';
const DEFAULT: Mapping = { delimiter: ',', header: true, dateColumn: 1, dateFormat: 'YYYY-MM-DD', amountColumn: 2, inColumn: null, outColumn: null, descriptionColumn: 3, referenceColumn: 4, decimalComma: false };
const today = () => new Date().toISOString().slice(0, 10);

export function ReconciliationView({ e }: { e: { id: string } }) {
  const { t, fmt } = useT();
  const R = t.reconciliation;
  const toast = useToast();
  const banks = useResource((signal) => api<{ accounts: { id: string; code: string; name: string; kind: string; active: boolean }[] }>('GET', `/finance/entities/${e.id}/treasury`, { signal }), [e.id], ['finance']);
  const [bank, setBank] = useState<string>('');
  const [at, setAt] = useState(today());
  const [stBal, setStBal] = useState('');
  const bankList = (banks.data?.accounts ?? []).filter((a) => a.kind === 'bank');
  const b = bank || bankList[0]?.id || '';
  const bal = stBal.replace(/[,٬\s]/g, '');
  const balOk = /^-?\d{1,20}(\.\d{1,4})?$/.test(bal);
  const r = useResource((signal) => (b ? api<Rec>('GET', `/finance/entities/${e.id}/banks/${b}/reconciliation?at=${at}${balOk ? `&statementBalance=${bal}` : ''}`, { signal }) : Promise.resolve(null)), [e.id, b, at, balOk ? bal : ''], ['finance']);
  /* F-9i: several lines of each side may be picked */
  const [pickS, setPickS] = useState<Set<string>>(new Set()); const [pickB, setPickB] = useState<Set<string>>(new Set());
  const toggle = (set: (f: (s: Set<string>) => Set<string>) => void, id: string) => set((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [booking, setBooking] = useState<SLine | null>(null);
  const [printing, setPrinting] = useState(false);
  useEffect(() => { if (!printing) return; const id = window.setTimeout(() => { window.print(); setPrinting(false); }, 50); return () => window.clearTimeout(id); }, [printing]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); invalidate('finance'); setPickS(new Set()); setPickB(new Set()); toast(t.common.saved); } catch (x) { const m = errorText(t, x); if (m) toast(m, 'danger'); } };
  const n = (v: string) => fmt.num(Number(v));
  return (
    <div className="flex flex-col gap-4">
      <Panel title={R.title} icon={<Scale className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
        <select aria-label={R.bank} className={field} value={b} onChange={(x) => setBank(x.target.value)}>{bankList.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select>
        <input type="date" aria-label={R.at} className={field} value={at} onChange={(x) => x.target.value && setAt(x.target.value)} dir="ltr" />
        <input aria-label={R.statementBalance} placeholder={R.statementBalance} className={cn(field, 'w-44')} value={stBal} onChange={(x) => setStBal(x.target.value)} dir="ltr" />
      </div>}>
        {!b ? <EmptyState title={R.noBank} /> : <Loaded r={r}>{(d) => !d ? null : (
          <>
            <div className="grid gap-2 sm:grid-cols-4" data-rec-summary>
              <Figure label={R.bookBalance} value={n(d.bookBalance)} />
              <Figure label={R.implied} value={n(d.implied)} />
              <Figure label={R.statementBalance} value={d.statementBalance === null ? '—' : n(d.statementBalance)} />
              <Figure label={R.difference} value={d.difference === null ? '—' : n(d.difference)} tone={d.difference === null ? undefined : Number(d.difference) === 0 ? 'ok' : 'bad'} attr="data-rec-difference" />
            </div>
            <p className="mt-2 text-2xs text-fg-3">{R.formula}</p>
            {d.statementGroups && <div className="mt-2"><Button size="sm" variant="ghost" onClick={() => setPrinting(true)} data-print-rec>{R.g.print}</Button></div>}
            {printing && d.statementGroups && <RecStatement d={d} />}
          </>
        )}</Loaded>}
      </Panel>
      {b && r.data && <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel flush title={`${R.openBook} (${r.data.openBook.length})`} actions={r.data.can.write ? <Button size="sm" variant="ghost" onClick={() => void act(() => api('POST', `/finance/entities/${e.id}/banks/${b}/auto-match`))} data-auto-match><Wand2 className="size-3.5" />{R.autoMatch}</Button> : undefined}>
            <p className="border-b border-line px-3 py-1 text-2xs text-fg-3">{R.openBookHint}</p>
            {r.data.openBook.length === 0 ? <p className="p-3 text-xs text-fg-3">{R.none}</p> : (
              <ul className="divide-y divide-line text-sm" data-open-book>{r.data.openBook.map((x) => (
                <li key={x.id} className={cn('flex items-center gap-2 px-3 py-1.5', pickB.has(x.id) && 'bg-accent-soft')} data-book-line={x.amount}>
                  {r.data!.can.write && <input type="checkbox" aria-label={`${R.pick} ${x.amount}`} checked={pickB.has(x.id)} onChange={() => toggle(setPickB, x.id)} />}
                  <span className="num w-24 text-xs">{fmt.date(x.date)}</span><span className="flex-1 truncate text-xs">{x.description ?? '—'}</span>
                  <button type="button" className="text-2xs text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${x.voucherId}`)}>#{x.number}</button>
                  <span className={cn('num w-28 text-end', Number(x.amount) < 0 && 'text-danger')}>{n(x.amount)}</span>
                </li>))}</ul>)}
          </Panel>
          <Panel flush title={`${R.openStatement} (${r.data.openStatement.length})`}>
            {/* the match bar in the panel's body, so a phone keeps the title whole */}
            {r.data.can.write && pickS.size > 0 && pickB.size > 0 && <div className="flex justify-end border-b border-line bg-accent-soft/30 px-3 py-1.5"><MatchButton d={r.data} pickS={pickS} pickB={pickB} onMatch={(single) => void act(() => single
              ? api('POST', `/finance/entities/${e.id}/banks/${b}/match`, { body: { statementLineId: [...pickS][0], voucherLineId: [...pickB][0] } })
              : api('POST', `/finance/entities/${e.id}/banks/${b}/match-group`, { body: { statementLineIds: [...pickS], voucherLineIds: [...pickB] } }))} /></div>}
            <p className="border-b border-line px-3 py-1 text-2xs text-fg-3">{R.openStatementHint}</p>
            {r.data.openStatement.length === 0 ? <p className="p-3 text-xs text-fg-3">{R.none}</p> : (
              <ul className="divide-y divide-line text-sm" data-open-statement>{r.data.openStatement.map((x) => (
                <li key={x.id} className={cn('flex items-center gap-2 px-3 py-1.5', pickS.has(x.id) && 'bg-accent-soft')} data-statement-line={x.amount}>
                  {r.data!.can.write && <input type="checkbox" aria-label={`${R.pick} ${x.amount}`} checked={pickS.has(x.id)} onChange={() => toggle(setPickS, x.id)} />}
                  <span className="num w-24 text-xs">{fmt.date(x.date)}</span><span className="flex-1 truncate text-xs">{x.description ?? '—'}{x.reference ? ` · ${x.reference}` : ''}</span>
                  <span className={cn('num w-28 text-end', Number(x.amount) < 0 && 'text-danger')}>{n(x.amount)}</span>
                  {r.data!.can.write && (x.bookedVoucherId ? <button type="button" className="shrink-0 whitespace-nowrap text-2xs text-accent-text hover:underline" onClick={() => navigate(`/finance/voucher/${x.bookedVoucherId}`)} data-booked>{R.g.booked}</button>
                    : <button type="button" className="shrink-0 whitespace-nowrap text-2xs text-accent-text hover:underline" onClick={() => setBooking(x)} data-book-it>{R.g.book}</button>)}
                </li>))}</ul>)}
          </Panel>
        </div>
        {(r.data.groups ?? []).length > 0 && <Panel flush title={`${R.g.groups} (${r.data.groups!.length})`}>
          <ul className="divide-y divide-line text-xs" data-groups>{r.data.groups!.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5" data-group>
              <span>{fill(R.g.groupLine, { s: fmt.num(g.statement.length), b: fmt.num(g.book.length) })}</span>
              <span className="num font-semibold">{fmt.dec(sumAmounts(g.statement.map((x) => x.amount), r.data!.decimals))}</span>
              <span className="text-fg-3">{g.book.map((x) => `#${x.number ?? ''}`).join(' ')}</span>
              {r.data!.can.write && <Button size="sm" variant="ghost" className="ms-auto" onClick={() => void act(() => api('POST', `/finance/entities/${e.id}/banks/${b}/unmatch-group`, { body: { groupId: g.id } }))} data-unmatch-group><Unlink className="size-3.5" />{R.unmatch}</Button>}
            </li>))}</ul>
        </Panel>}
        {booking && <BookLineDialog le={e.id} bank={b} line={booking} onClose={() => setBooking(null)} />}
        <Panel flush title={`${R.matched} (${r.data.matched})`}>
          {r.data.matchedLines.length === 0 ? <p className="p-3 text-xs text-fg-3">{R.none}</p> : (
            <table className="w-full text-sm" data-matched>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{R.statementDate}</th><th>{R.description}</th><th>{R.amount}</th><th>{R.bookDate}</th><th>{R.how}</th><th /></tr></thead>
              <tbody className="divide-y divide-line">{r.data.matchedLines.map((x) => (
                <tr key={x.id} className="[&>td]:px-3 [&>td]:py-1" data-matched-line={x.amount}>
                  <td className="num text-xs">{fmt.date(x.date)}</td><td className="text-xs">{x.description ?? '—'}</td><td className="num">{n(x.amount)}</td>
                  <td className="num text-xs">{x.book ? fmt.date(x.book.date) : '—'}</td><td><Badge tone={x.method === 'manual' ? 'info' : 'neutral'}>{x.method === 'manual' ? R.manual : R.auto}</Badge></td>
                  <td className="text-end">{r.data!.can.write && <Button size="sm" variant="ghost" onClick={() => void act(() => api('POST', `/finance/entities/${e.id}/banks/${b}/unmatch`, { body: { statementLineId: x.id } }))}><Unlink className="size-3.5" />{R.unmatch}</Button>}</td>
                </tr>))}</tbody>
            </table>)}
        </Panel>
        {r.data.can.write && <StatementImport le={e.id} bank={b} decimals={r.data.decimals} />}
      </>}
    </div>
  );
}

/* one with one: the matching of ADR-065; more on either side: a group, offered only when the two totals are the same */
function MatchButton({ d, pickS, pickB, onMatch }: { d: Rec; pickS: Set<string>; pickB: Set<string>; onMatch: (single: boolean) => void }) {
  const { t, fmt } = useT();
  const R = t.reconciliation;
  const sa = d.openStatement.filter((x) => pickS.has(x.id)).map((x) => x.amount); const ba = d.openBook.filter((x) => pickB.has(x.id)).map((x) => x.amount);
  const issue = groupMatchIssue(sa, ba);
  const single = sa.length === 1 && ba.length === 1;
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      <span className={cn('text-2xs', issue ? 'text-danger' : 'text-success')} data-pick-sums>{fill(R.g.sums, { s: fmt.dec(sumAmounts(sa, d.decimals)), b: fmt.dec(sumAmounts(ba, d.decimals)) })}</span>
      <Button size="sm" variant="primary" disabled={!!issue} onClick={() => onMatch(single)} data-match><Link2 className="size-3.5" />{single ? R.match : R.g.matchGroup}</Button>
    </span>
  );
}

/* a line of the statement the books do not have: a draft voucher on the bank and the account given (a fee, interest) */
function BookLineDialog({ le, bank, line, onClose }: { le: string; bank: string; line: SLine; onClose: () => void }) {
  const { t, fmt } = useT();
  const R = t.reconciliation;
  const out = Number(line.amount) < 0;
  const [account, setAccount] = useState(out ? '621002' : '621109'); const [detail, setDetail] = useState(''); const [text, setText] = useState(line.description ?? '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={fill(R.g.bookTitle, { a: fmt.dec(line.amount), d: fmt.date(line.date) })} description={out ? R.g.bookOutHelp : R.g.bookInHelp} submitLabel={R.g.book} canSubmit={/^\d{2,20}$/.test(account)}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/banks/${bank}/statement-lines/${line.id}/book`, { body: { account, details: [detail.trim() || null], description: text.trim() || null } }); invalidate('finance'); onClose(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={out ? R.g.expenseAccount : R.g.incomeAccount} value={account} onChange={setAccount} dir="ltr" inputMode="numeric" />
        <TextField label={R.g.detail} value={detail} onChange={setDetail} dir="ltr" optional />
        <TextField label={R.description} value={text} onChange={setText} optional />
      </div>
    </FormDialog>
  );
}

/* the reconciliation statement on the shared letterhead: book balance to bank balance, item by item */
function RecStatement({ d }: { d: Rec }) {
  const { t, fmt } = useT();
  const R = t.reconciliation;
  const g = d.statementGroups!;
  /* every amount without its sign, the sign of the step in front: book − in transit + not yet paid + credited − debited */
  const abs = (v: string) => v.replace(/^-/, '');
  const part = (title: string, x: RGroup, sign: '−' | '+', key: string) => (
    <tr className="[&>td]:py-1 align-top" data-rec-part={key}><td>{sign} {title}<ul className="mt-0.5 text-xs">{x.items.map((i) => <li key={i.id}>{fmt.date(i.date)}{fmt.sep}{fmt.dec(abs(i.amount))}</li>)}</ul></td><td className="text-end">{sign} {fmt.dec(abs(x.total))}</td></tr>);
  return (
    <PrintDocument title={R.g.statementTitle} subtitle={`${d.bank.code} · ${d.bank.name}`} meta={[{ label: R.at, value: fmt.date(d.at) }]}>
      <PrintSection>
        <table className="w-full text-sm" data-rec-statement><tbody>
          <tr className="font-semibold [&>td]:py-1"><td>{R.bookBalance}</td><td className="text-end">{fmt.dec(d.bookBalance)}</td></tr>
          {part(R.g.inTransit, g.inTransit, '−', 'in-transit')}{part(R.g.outstanding, g.outstanding, '+', 'outstanding')}{part(R.g.bankIn, g.bankIn, '+', 'bank-in')}{part(R.g.bankOut, g.bankOut, '−', 'bank-out')}
          <tr className="border-t font-semibold [&>td]:py-1"><td>{R.implied}</td><td className="text-end">{fmt.dec(d.implied)}</td></tr>
          {d.statementBalance !== null && <tr className="[&>td]:py-1"><td>{R.statementBalance}</td><td className="text-end">{fmt.dec(d.statementBalance)}</td></tr>}
          {d.difference !== null && <tr className="font-semibold [&>td]:py-1"><td>{R.difference}</td><td className="text-end">{fmt.dec(d.difference)}</td></tr>}
        </tbody></table>
      </PrintSection>
      <PrintSignatures boxes={[{ key: 'by', title: R.g.preparedBy, name: '', date: '' }, { key: 'ok', title: R.g.approvedBy, name: '', date: '' }]} />
    </PrintDocument>
  );
}

function Figure({ label, value, tone, attr }: { label: string; value: string; tone?: 'ok' | 'bad'; attr?: string }) {
  return (
    <div className={cn('rounded-xl border border-line px-3 py-2', tone === 'ok' && 'border-success/50 bg-success-soft', tone === 'bad' && 'border-danger/50 bg-danger-soft')} {...(attr ? { [attr]: true } : {})}>
      <p className="text-2xs text-fg-2">{label}</p><p className="num text-base font-semibold">{value}</p>
    </div>
  );
}

function StatementImport({ le, bank, decimals }: { le: string; bank: string; decimals: number }) {
  const { t, fmt } = useT();
  const R = t.reconciliation;
  const toast = useToast();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [m, setM] = useState<Mapping>(DEFAULT);
  const [two, setTwo] = useState(false);
  /* F-9i: rows copied from a spreadsheet arrive separated by tabs */
  const [pasting, setPasting] = useState(false); const [pasted, setPasted] = useState('');
  const [res, setRes] = useState<{ key: string; summary: { lines: number; newLines: number; duplicates: number; rejected: number; matched?: number }; rejects?: { line: number; reason: string; raw: string }[]; imported: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const map: Mapping = two ? { ...m, amountColumn: null, inColumn: m.inColumn ?? 2, outColumn: m.outColumn ?? 3 } : { ...m, inColumn: null, outColumn: null, amountColumn: m.amountColumn ?? 2 };
  const key = file ? `${file.name}|${file.text.length}|${JSON.stringify(map)}` : '';
  const set = (p: Partial<Mapping>) => setM((x) => ({ ...x, ...p }));
  const num = (v: string) => (Number(v) > 0 ? Math.min(50, Number(v)) : null);
  const run = async (commit: boolean) => {
    if (!file) return;
    try {
      const r = await api<{ summary: { lines: number; newLines: number; duplicates: number; rejected: number; matched?: number }; rejects?: { line: number; reason: string; raw: string }[] }>('POST', `/finance/entities/${le}/banks/${bank}/statement${commit ? '' : '/preview'}`, { body: { fileName: file.name, text: file.text, mapping: map } });
      setRes({ key, ...r, imported: commit });
      if (commit) invalidate('finance');
    } catch (x) { const msg = errorText(t, x); if (msg) toast(msg, 'danger'); }
  };
  const col = (label: string, v: number | null, on: (n: number | null) => void) => <label className="grid gap-1 text-xs">{label}<input type="number" min={0} max={50} className={cn(field, 'num')} value={v ?? 0} onChange={(x) => on(num(x.target.value))} dir="ltr" /></label>;
  return (
    <Panel title={R.importTitle} icon={<FileUp className="size-4" />} actions={<div className="flex gap-2">
      <input ref={input} type="file" accept=".csv,.txt" className="hidden" data-statement-file onChange={async (x) => { const f = x.target.files?.[0]; if (f) { if (f.size > 1_000_000) toast(R.tooBig, 'danger'); else { setFile({ name: f.name, text: await f.text() }); setRes(null); } } x.target.value = ''; }} />
      <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>{R.choose}</Button>
      <Button size="sm" variant="ghost" onClick={() => setPasting(true)} data-paste-statement>{R.g.paste}</Button>
      <Button size="sm" variant="secondary" disabled={!file} onClick={() => void run(false)} data-statement-preview><Eye className="size-3.5" />{R.preview}</Button>
      <Button size="sm" variant="primary" disabled={!res || res.key !== key || res.imported} onClick={() => void run(true)} data-statement-import>{R.import}</Button>
    </div>}>
      <p className="mb-2 text-xs text-fg-2">{R.importHint}</p>
      {pasting && <FormDialog open wide onOpenChange={(o) => { if (!o) setPasting(false); }} title={R.g.paste} description={R.g.pasteHelp} submitLabel={R.g.usePaste} canSubmit={pasted.trim().length > 0}
        onSubmit={async () => { setFile({ name: 'pasted.tsv', text: pasted }); setM((x) => ({ ...x, delimiter: '\t' })); setRes(null); setPasting(false); }}>
        <textarea aria-label={R.g.paste} className="min-h-40 rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={pasted} onChange={(x) => setPasted(x.target.value)} data-paste-area />
      </FormDialog>}
      {file && <pre className="mb-2 overflow-x-auto rounded-lg bg-surface-2 p-2 text-2xs" dir="ltr" data-statement-head>{file.text.split(/\r?\n/).slice(0, 4).join('\n')}</pre>}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className="grid gap-1 text-xs">{t.attendance.clock.delimiter}<select className={field} value={m.delimiter} onChange={(x) => set({ delimiter: x.target.value as Mapping['delimiter'] })}><option value=",">,</option><option value=";">;</option><option value={'\t'}>Tab</option></select></label>
        <label className="grid gap-1 text-xs">{t.attendance.clock.dateFormat}<select className={field} value={m.dateFormat} onChange={(x) => set({ dateFormat: x.target.value as DateFormat })} dir="ltr">{(['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY/MM/DD', 'DD.MM.YYYY'] as const).map((f) => <option key={f}>{f}</option>)}</select></label>
        {col(R.dateColumn, m.dateColumn, (v) => set({ dateColumn: v ?? 1 }))}
        {two ? <>{col(R.inColumn, map.inColumn, (v) => set({ inColumn: v }))}{col(R.outColumn, map.outColumn, (v) => set({ outColumn: v }))}</> : col(R.amountColumn, map.amountColumn, (v) => set({ amountColumn: v }))}
        {col(R.descriptionColumn, m.descriptionColumn, (v) => set({ descriptionColumn: v }))}
        {col(R.referenceColumn, m.referenceColumn, (v) => set({ referenceColumn: v }))}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={m.header} onChange={(x) => set({ header: x.target.checked })} />{t.attendance.clock.header}</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={two} onChange={(x) => setTwo(x.target.checked)} data-two-columns />{R.twoColumns}</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={m.decimalComma} onChange={(x) => set({ decimalComma: x.target.checked })} />{R.decimalComma}</label>
      </div>
      {res && <div className="mt-3 rounded-lg border border-line p-2 text-xs" data-statement-result={res.imported ? 'imported' : 'preview'}>
        <b>{res.imported ? R.imported : R.previewed}</b>{fmt.sep}{R.sum.lines}: {fmt.num(res.summary.lines)}{fmt.sep}{R.sum.newLines}: {fmt.num(res.summary.newLines)}{fmt.sep}{R.sum.duplicates}: {fmt.num(res.summary.duplicates)}{fmt.sep}<span className={cn(res.summary.rejected > 0 && 'text-danger')}>{R.sum.rejected}: {fmt.num(res.summary.rejected)}</span>{res.summary.matched !== undefined && res.imported ? `${fmt.sep}${R.sum.matched}: ${fmt.num(res.summary.matched)}` : ''}
        {res.rejects && res.rejects.length > 0 && <ul className="mt-1 text-danger" data-statement-rejects>{res.rejects.slice(0, 20).map((x) => <li key={x.line}>{R.line} {fmt.num(x.line)}{fmt.sep}{(R.reasons as Record<string, string>)[x.reason] ?? x.reason}{fmt.sep}<span dir="ltr" className="font-mono">{x.raw}</span></li>)}</ul>}
      </div>}
      <p className="mt-2 text-2xs text-fg-3">{decimals === 0 ? R.decimalsNone : ''}</p>
    </Panel>
  );
}
