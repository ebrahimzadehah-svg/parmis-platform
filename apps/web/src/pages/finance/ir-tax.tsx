/* Iranian tax and statutory, F-12 (ADR-098; docs/research/rnd/F-12-iran-tax.md §7): five pages of the finance group
   "Tax and statutory": the centre of e-invoice records (status, chain, manual export, receipts), the purchase inbox
   (pairing and decisions), the filings (VAT return, quarterly file, year end), the statutory books (journal in pages,
   seal code, electronic books export) and the tax calendar (deadlines, the library's dated rules, the company's rates).
   Charts only through @pax/ui/charts. PAX sends nothing to any outside system and gives no tax advice. */
import { useMemo, useState } from 'react';
import { BookText, CalendarClock, FileSpreadsheet, Inbox, Landmark, Printer, ReceiptText, Settings2, Upload } from 'lucide-react';
import { Badge, BarChart, Button, ComplianceStatus, DeadlineRail, DocChain, EmptyState, IdField, KpiStrip, NextActionCard, PageHero, Panel, Segmented, WaterfallChart, type ComplianceState } from '@pax/ui';
import { idDigits, itemIdValid, legalIdValid, memoryIdValid, nationalIdValid, parseCsv, postalCodeValid, rejectionHint, taxNumberGroups, writeXlsx } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { navigate } from '@/lib/router';
import { Loaded } from '../common';

type Can = { view: boolean; prepare: boolean; decide: boolean; finalize: boolean };
type DueState = 'open' | 'near' | 'overdue' | 'none' | 'done';
interface EdocLine { itemId: string | null; description: string; quantity: string; unitPrice: string; amount: string; discount: string; net: string; rate: string; vat: string }
interface Content { type: 1 | 2; pattern: string; subject: string; issueDate: string; invoiceLabel: string; buyer: { code: string; name: string; nationalId: string | null; postalCode: string | null } | null; lines: EdocLine[]; totals: { amount: string; discount: string; net: string; vat: string; total: string }; refTaxNumber: string | null }
interface Doc { id: string; subject: 'original' | 'correction' | 'cancellation' | 'return'; taxNumber: string | null; state: 'ready' | 'sent' | 'accepted' | 'rejected' | 'withdrawn'; attempt: number; issueDate: string; content: Content; issues: { path: string; issue: string }[]; reference: string | null; rejectReason: string | null; refId: string | null; refTaxNumber: string | null; invoiceId?: string | null; due?: string | null; dueState?: DueState; batchId: string | null }
interface Overview { today: string; enabled: boolean; settings: { enabled: boolean; companyType: string | null; defaultItemId: string | null; sellerLegalId: string | null; economicCode: string | null; memoryId: string | null; version: number }; library: { version: number | null; validity: string | null; found: boolean }; counts: { ready: number; incomplete: number; sent: number; accepted: number; rejected: number; late: number }; inbox: { open: number; near: number }; pendingCredit: string; setup: { key: string; done: boolean }[]; setupDone: number; deadlines: { kind: string; period: string; due: string | null; state: DueState; rule: string | null; extended: boolean }[]; can: Can }
const stateOf = (d: Doc): ComplianceState => (d.state === 'ready' && d.issues.length ? 'incomplete' : d.state);
const today0 = () => new Date().toISOString().slice(0, 10);
const download = (name: string, data: BlobPart, type: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); URL.revokeObjectURL(a.href); };
const xlsx = (name: string, sheets: { name: string; rows: (string | number | null)[][] }[]) => download(name, writeXlsx(sheets.map((s) => ({ ...s, rtl: true }))) as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
const csvCell = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""');

function useX() {
  const { t, fmt, lang } = useT();
  const yr = (y: number | string) => fmt.num(Number(y)).replace(/[,٬\s]/g, '');
  /* a quarter key (1405-Q3) as the reader says it: "پاییز ۱۴۰۵" */
  const per = (k: string | null | undefined) => { const m = /^(\d{4})-Q([1-4])$/.exec(k ?? ''); return m ? `${t.irTax.quarters[Number(m[2]) - 1]} ${yr(m[1]!)}` : (k ?? ''); };
  return { t, X: t.irTax, fmt, lang, yr, per, n: (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : fmt.num(Number(v))) };
}
function TaxNo({ value }: { value: string | null }) {
  const { X } = useX();
  if (!value) return <span className="text-xs text-fg-3">{X.noTaxNumber}</span>;
  return <span className="inline-flex items-center gap-1"><span className="num text-xs tracking-wide" dir="ltr" data-tax-number>{taxNumberGroups(value).join(' ')}</span>
    <button type="button" className="rounded px-1 text-2xs text-accent-text hover:bg-accent-soft" onClick={() => void navigator.clipboard?.writeText(value)} aria-label={X.copy}>{X.copy}</button></span>;
}
function act(toast: ReturnType<typeof useToast>, t: ReturnType<typeof useT>['t']) {
  return async (fn: () => Promise<unknown>, done?: string) => { try { const r = await fn(); invalidate('finance'); if (done) toast(done); return r; } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); return null; } };
}

/* ================================================================ the centre of records */
export function TaxCenterView({ e }: { e: { id: string } }) {
  const { X, t, fmt, n } = useX();
  const toast = useToast(); const run = act(toast, t);
  const ov = useResource((signal) => api<Overview>('GET', `/finance/entities/${e.id}/tax/overview`, { signal }), [e.id], ['finance']);
  const docs = useResource((signal) => api<{ today: string; rule: { id: string; days: string; status: string } | null; items: Doc[]; batches: { id: string; state: string; count: number; fingerprint: string; at: string }[]; can: Can }>('GET', `/finance/entities/${e.id}/tax/documents`, { signal }), [e.id], ['finance']);
  const [filter, setFilter] = useState<'all' | ComplianceState>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'settings' | 'receipts' | null>(null);
  const exportRows = (r: { rows: Record<string, string | number | null>[]; fingerprint: string; batchId: string; documents: unknown[] }) => {
    const cols = Object.keys(r.rows[0] ?? {});
    xlsx(`moadian-${r.batchId.slice(0, 8)}.xlsx`, [{ name: X.exportSheet, rows: [cols, ...r.rows.map((x) => cols.map((c) => (x[c] === null || x[c] === undefined ? null : String(x[c]))))] }]);
    download(`moadian-${r.batchId.slice(0, 8)}.json`, JSON.stringify({ fingerprint: r.fingerprint, documents: r.documents }, null, 1), 'application/json');
  };
  return (
    <Loaded r={ov}>{(o) => (
      <div className="grid gap-4" data-tax-center>
        <PageHero title={X.center.title} icon={<ReceiptText />} sub={o.deadlines.find((d) => d.state !== 'done' && d.due && d.due >= o.today) ? fill(X.center.nextDeadline, { k: X.deadlineKinds[o.deadlines.find((d) => d.due && d.due >= o.today)!.kind as keyof typeof X.deadlineKinds] ?? '', d: fmt.date(o.deadlines.find((d) => d.due && d.due >= o.today)!.due) }) : X.center.sub}>
          {o.can.finalize && <Button size="sm" variant="secondary" onClick={() => setDialog('settings')} data-tax-settings><Settings2 className="size-3.5" />{X.settings.title}</Button>}
          {o.can.prepare && o.enabled && <Button size="sm" variant="secondary" onClick={() => setDialog('receipts')} data-import-receipts><Upload className="size-3.5" />{X.receipts.title}</Button>}
        </PageHero>
        <p className="-mt-2 text-xs text-fg-2">{X.noAdvice}{!o.library.found && <> {X.noLibrary}</>}</p>
        {!o.enabled ? (
          <Panel title={X.center.offTitle}><EmptyState title={X.center.offTitle} hint={o.can.finalize ? X.center.offHelp : X.center.offAsk}>{o.can.finalize && <Button onClick={() => setDialog('settings')} data-enable>{X.center.enable}</Button>}</EmptyState></Panel>
        ) : <>
          <KpiStrip items={[
            { label: X.kpi.ready, value: n(o.counts.ready), sub: o.counts.incomplete ? fill(X.kpi.incomplete, { n: fmt.num(o.counts.incomplete) }) : undefined, onClick: () => setFilter('ready') },
            { label: X.kpi.rejected, value: n(o.counts.rejected), tone: o.counts.rejected ? 'critical' : undefined, onClick: () => setFilter('rejected') },
            { label: X.kpi.inbox, value: n(o.inbox.open), sub: o.inbox.near ? fill(X.kpi.near, { n: fmt.num(o.inbox.near) }) : undefined, tone: o.inbox.near ? 'warning' : undefined, onClick: () => navigate('/finance', { le: e.id, v: 'tax-inbox' }) },
            { label: X.kpi.pending, value: n(o.pendingCredit), sub: X.kpi.pendingSub },
          ]} />
          {o.setupDone < 100 ? (
            <NextActionCard kicker={X.setup.kicker} title={fill(X.setup.title, { p: fmt.num(o.setupDone) })} ready={false} body={X.setup.body}
              checks={o.setup.filter((s) => s.key !== 'adapter').map((s) => ({ key: s.key, label: X.setup.steps[s.key as keyof typeof X.setup.steps], done: s.done, blocking: !s.done, how: X.setup.how[s.key as keyof typeof X.setup.how], goLabel: X.setup.go, onGo: s.key === 'postal-codes' ? () => navigate('/finance', { le: e.id, v: 'parties' }) : o.can.finalize ? () => setDialog('settings') : undefined }))} />
          ) : (
            <NextActionCard kicker={X.next.kicker} ready={o.counts.rejected === 0}
              title={o.counts.rejected ? fill(X.next.rejected, { n: fmt.num(o.counts.rejected) }) : o.counts.ready ? fill(X.next.ready, { n: fmt.num(o.counts.ready) }) : o.counts.sent ? fill(X.next.sent, { n: fmt.num(o.counts.sent) }) : X.next.nothing}
              body={o.counts.late ? fill(X.next.late, { n: fmt.num(o.counts.late) }) : undefined} checks={[]}
              primary={o.counts.rejected ? <Button onClick={() => setFilter('rejected')}>{X.next.showRejected}</Button> : o.counts.ready ? <Button onClick={() => setFilter('ready')}>{X.next.showReady}</Button> : undefined} />
          )}
          <Loaded r={docs}>{(d) => {
            const list = d.items.filter((x) => filter === 'all' || stateOf(x) === filter);
            const sel = list.filter((x) => picked.has(x.id));
            const exportable = sel.filter((x) => stateOf(x) === 'ready');
            const sum = (k: 'total' | 'vat') => sel.reduce((a, x) => a + Number(x.content.totals[k]), 0);
            return (
              <Panel flush title={X.center.records} icon={<ReceiptText className="size-4" />} kind="docs" meta={d.rule ? fill(X.center.rule, { d: fmt.num(Number(d.rule.days)), r: d.rule.id }) : undefined}
                actions={<div className="max-w-full overflow-x-auto"><Segmented ariaLabel={X.col.state} value={filter} onChange={(v) => { setFilter(v as typeof filter); setPicked(new Set()); }} options={(['all', 'ready', 'incomplete', 'sent', 'accepted', 'rejected', 'withdrawn'] as const).map((k) => ({ value: k, label: X.states[k] }))} /></div>}>
                {list.length === 0 ? <EmptyState title={X.center.none} hint={X.center.noneHint} /> : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-sm" data-tax-docs>
                      <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium">
                        <th><input type="checkbox" aria-label={X.center.pickAll} checked={list.length > 0 && list.every((x) => picked.has(x.id))} onChange={(z) => setPicked(z.target.checked ? new Set(list.map((x) => x.id)) : new Set())} /></th>
                        <th>{X.col.invoice}</th><th>{X.col.buyer}</th><th>{X.col.date}</th><th>{X.col.net}</th><th>{X.col.vat}</th><th>{X.col.taxNumber}</th><th>{X.col.state}</th><th>{X.col.due}</th></tr></thead>
                      <tbody className="divide-y divide-line">{list.map((x) => (
                        <tr key={x.id} className="cursor-pointer hover:bg-surface-2 [&>td]:px-3 [&>td]:py-1.5" data-tax-doc={x.content.invoiceLabel} onClick={() => setOpen(x.id)}>
                          <td onClick={(z) => z.stopPropagation()}><input type="checkbox" aria-label={fill(X.center.pick, { i: x.content.invoiceLabel })} checked={picked.has(x.id)} onChange={(z) => { const s = new Set(picked); if (z.target.checked) s.add(x.id); else s.delete(x.id); setPicked(s); }} /></td>
                          <td><button type="button" className="min-h-6 font-medium text-accent-text hover:underline" dir="ltr" data-open-doc onClick={(z) => { z.stopPropagation(); setOpen(x.id); }}>{x.content.invoiceLabel}</button> <span className="text-2xs text-fg-3">{X.subjects[x.subject]} · {fill(X.typeN, { n: fmt.num(x.content.type) })}</span></td>
                          <td>{x.content.buyer?.name ?? '—'}</td><td className="num text-xs">{fmt.date(x.issueDate)}</td>
                          <td className="num">{n(x.content.totals.net)}</td><td className="num">{n(x.content.totals.vat)}</td>
                          <td onClick={(z) => z.stopPropagation()}><TaxNo value={x.taxNumber} /></td>
                          <td><ComplianceStatus state={stateOf(x)} label={X.states[stateOf(x)]} detail={x.reference ?? x.rejectReason ?? undefined} /></td>
                          <td className={`text-xs ${x.dueState === 'overdue' ? 'text-danger' : x.dueState === 'near' ? 'text-warning' : 'text-fg-2'}`}>{x.due ? `${fmt.date(x.due)} · ${X.dueStates[x.dueState ?? 'none']}` : '—'}</td>
                        </tr>))}</tbody>
                    </table>
                  </div>
                )}
                {sel.length > 0 && (
                  <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-4 py-2 text-sm shadow-[0_-8px_20px_-16px_rgba(0,0,0,.4)]" data-bulk-bar>
                    <span>{fill(X.center.selected, { n: fmt.num(sel.length) })}</span>
                    <span className="num text-xs text-fg-2">{X.col.net}+{X.col.vat}: {fmt.num(sum('total'))} · {X.col.vat}: {fmt.num(sum('vat'))}</span>
                    {exportable.length < sel.length && <span className="text-xs text-warning">{fill(X.center.notExportable, { n: fmt.num(sel.length - exportable.length) })}</span>}
                    {d.can.prepare && <Button size="sm" variant="primary" className="ms-auto" disabled={!exportable.length} data-export onClick={async () => {
                      const r = await run(() => api<{ rows: Record<string, string | number | null>[]; fingerprint: string; batchId: string; documents: unknown[] }>('POST', `/finance/entities/${e.id}/tax/exports`, { body: { ids: exportable.map((x) => x.id) } }), X.center.exported);
                      if (r) { exportRows(r as never); setPicked(new Set()); }
                    }}><FileSpreadsheet className="size-3.5" />{fill(X.center.export, { n: fmt.num(exportable.length) })}</Button>}
                  </div>
                )}
                {d.batches.length > 0 && (
                  <details className="border-t border-line px-4 py-2 text-xs" data-batches><summary className="cursor-pointer text-fg-2">{fill(X.center.batches, { n: fmt.num(d.batches.length) })}</summary>
                    <ul className="mt-1 grid gap-1">{d.batches.map((b) => (
                      <li key={b.id} className="flex flex-wrap items-center gap-2" data-batch={b.state}><span>{fmt.dateTime(b.at)}</span><span>{fill(X.center.batchCount, { n: fmt.num(b.count) })}</span><Badge tone={b.state === 'sent' ? 'warning' : 'neutral'}>{X.batchStates[b.state as 'sent' | 'cancelled']}</Badge><span className="num text-fg-3" dir="ltr">{b.fingerprint.slice(0, 12)}</span>
                        <Button size="sm" variant="ghost" onClick={async () => { const r = await run(() => api('GET', `/finance/entities/${e.id}/tax/exports/${b.id}`)); if (r) exportRows(r as never); }}>{X.center.again}</Button>
                        {b.state === 'sent' && d.can.prepare && <Button size="sm" variant="ghost" onClick={() => void run(() => api('POST', `/finance/entities/${e.id}/tax/exports/${b.id}/cancel`), X.center.cancelled)}>{X.center.cancel}</Button>}</li>))}</ul>
                  </details>
                )}
              </Panel>
            );
          }}</Loaded>
        </>}
        <p className="text-2xs text-fg-3">{X.adapters}</p>
        {open && <DocDialog id={open} le={e.id} onClose={() => setOpen(null)} onOpen={setOpen} />}
        {dialog === 'settings' && <SettingsDialog le={e.id} s={o.settings} onClose={() => setDialog(null)} />}
        {dialog === 'receipts' && <ReceiptsDialog le={e.id} onClose={() => setDialog(null)} />}
      </div>
    )}</Loaded>
  );
}

function DocDialog({ id, le, onClose, onOpen }: { id: string; le: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { X, t, fmt, n } = useX();
  const toast = useToast(); const run = act(toast, t);
  const r = useResource((signal) => api<{ doc: Doc; chain: Doc[]; events: { kind: string; at: string; name: string | null; detail: Record<string, unknown> }[]; can: Can }>('GET', `/finance/tax/documents/${id}`, { signal }), [id], ['finance']);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={X.doc.title} submitLabel={t.common.close} onSubmit={async () => onClose()}>
      <Loaded r={r}>{(g) => {
        const d = g.doc; const hint = d.state === 'rejected' ? rejectionHint(d.rejectReason) : null;
        return (
          <div className="grid gap-3 text-sm" data-tax-doc-detail={d.state}>
            <DocChain ariaLabel={X.doc.chain} nodes={g.chain.map((c) => ({ key: c.id, kind: X.subjects[c.subject], amount: fmt.num(Number(c.content.totals.total)), state: stateOf(c), stateLabel: X.states[stateOf(c)], current: c.id === d.id, onSelect: c.id === d.id ? undefined : () => onOpen(c.id) }))} />
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
              <dt className="text-fg-3">{X.col.taxNumber}</dt><dd><TaxNo value={d.taxNumber} /></dd>
              {d.refTaxNumber && <><dt className="text-fg-3">{X.doc.ref}</dt><dd><TaxNo value={d.refTaxNumber} /></dd></>}
              <dt className="text-fg-3">{X.col.buyer}</dt><dd>{d.content.buyer?.name ?? '—'} <span className="num text-fg-3" dir="ltr">{d.content.buyer?.nationalId ?? ''} {d.content.buyer?.postalCode ?? ''}</span></dd>
              <dt className="text-fg-3">{X.doc.type}</dt><dd>{fill(X.typeN, { n: fmt.num(d.content.type) })} · {X.patterns[d.content.pattern as 'sales' | 'contracting']}{d.content.type === 2 && <> · <span className="text-warning">{X.doc.noCredit}</span></>}</dd>
              {d.reference && <><dt className="text-fg-3">{X.doc.reference}</dt><dd dir="ltr">{d.reference}</dd></>}
              <dt className="text-fg-3">{X.doc.attempt}</dt><dd>{fmt.num(d.attempt)}</dd>
            </dl>
            {d.issues.length > 0 && <ul className="list-disc rounded-lg bg-warning-soft px-6 py-2 text-xs text-warning" data-doc-issues>{d.issues.map((i, k) => <li key={k} data-issue={i.issue}>{(X.issues as Record<string, string>)[i.issue] ?? i.issue}</li>)}</ul>}
            {hint && <div className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger" data-rejection={hint}><b>{X.doc.rejected}</b> {X.hints[hint]} <span className="text-fg-3">({d.rejectReason})</span>
              {(hint === 'buyer-postal-code' || hint === 'buyer-id') && <Button size="sm" variant="ghost" onClick={() => { onClose(); navigate('/finance', { le, v: 'parties' }); }}>{X.doc.toParty}</Button>}</div>}
            <table className="w-full text-xs"><thead className="text-fg-2"><tr className="[&>th]:px-1 [&>th]:text-start [&>th]:font-medium"><th>{X.doc.item}</th><th>{X.doc.description}</th><th>{X.doc.amount}</th><th>{X.doc.discount}</th><th>{X.col.net}</th><th>{X.col.vat}</th></tr></thead>
              <tbody>{d.content.lines.map((l, k) => <tr key={k} className="[&>td]:px-1"><td className="num" dir="ltr">{l.itemId ?? '—'}</td><td>{l.description}</td><td className="num">{n(l.amount)}</td><td className="num">{n(l.discount)}</td><td className="num">{n(l.net)}</td><td className="num">{n(l.vat)}</td></tr>)}
                <tr className="font-semibold [&>td]:px-1"><td colSpan={2}>{X.doc.total}</td><td className="num">{n(d.content.totals.amount)}</td><td className="num">{n(d.content.totals.discount)}</td><td className="num">{n(d.content.totals.net)}</td><td className="num">{n(d.content.totals.vat)}</td></tr></tbody></table>
            {g.can.prepare && (d.state === 'rejected' || (d.state === 'ready' && d.issues.length > 0)) && <Button size="sm" variant="primary" data-recheck onClick={() => void run(() => api('POST', `/finance/tax/documents/${d.id}/recheck`), X.doc.rechecked)}>{d.state === 'rejected' ? X.doc.prepareAgain : X.doc.checkAgain}</Button>}
            <details className="text-xs"><summary className="cursor-pointer text-fg-2">{X.doc.history}</summary><ul className="mt-1 grid gap-0.5">{g.events.map((v, k) => <li key={k}>{fmt.dateTime(v.at)} · {(X.events as Record<string, string>)[v.kind] ?? v.kind}{v.name ? ` · ${v.name}` : ''}</li>)}</ul></details>
          </div>
        );
      }}</Loaded>
    </FormDialog>
  );
}

function SettingsDialog({ le, s, onClose }: { le: string; s: Overview['settings']; onClose: () => void }) {
  const { X, t } = useX();
  const [v, setV] = useState({ enabled: true, companyType: s.companyType ?? '', defaultItemId: s.defaultItemId ?? '', sellerLegalId: s.sellerLegalId ?? '', economicCode: s.economicCode ?? '', memoryId: s.memoryId ?? '' });
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const ok = (!v.memoryId || memoryIdValid(v.memoryId)) && (!v.sellerLegalId || legalIdValid(v.sellerLegalId)) && (!v.defaultItemId || itemIdValid(v.defaultItemId));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={X.settings.title} description={X.settings.help} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('PUT', `/finance/entities/${le}/tax/settings`, { body: { enabled: v.enabled, companyType: v.companyType || null, defaultItemId: v.defaultItemId.trim() || null, sellerLegalId: v.sellerLegalId.trim() || null, economicCode: v.economicCode.trim() || null, memoryId: v.memoryId.trim().toUpperCase() || null, expectedVersion: s.version } }); invalidate('finance'); onClose(); }}>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.enabled} onChange={(z) => set({ enabled: z.target.checked })} data-enabled />{X.settings.enabled}</label>
      <div className="grid gap-3 sm:grid-cols-2">
        <IdField label={X.settings.memoryId} value={v.memoryId} onChange={(x) => set({ memoryId: x.toUpperCase() })} check={(x) => memoryIdValid(x)} okLabel={X.ok} badLabel={X.settings.memoryBad} copyLabel={X.copy} hint={X.settings.memoryHint} />
        <IdField label={X.settings.sellerLegalId} value={v.sellerLegalId} onChange={(x) => set({ sellerLegalId: x })} check={(x) => legalIdValid(x)} okLabel={X.ok} badLabel={X.issues['legal-id-checksum']} copyLabel={X.copy} groups={[11]} />
        <IdField label={X.settings.defaultItemId} value={v.defaultItemId} onChange={(x) => set({ defaultItemId: x })} check={(x) => itemIdValid(x)} okLabel={X.ok} badLabel={X.issues['item-id']} copyLabel={X.copy} hint={X.settings.defaultItemHint} />
        <TextField label={X.settings.economicCode} value={v.economicCode} onChange={(x) => set({ economicCode: x })} dir="ltr" optional />
        <SelectField label={X.settings.companyType} value={v.companyType} onChange={(x) => set({ companyType: x })} options={[{ value: '', label: '—' }, ...(['private-joint-stock', 'public-joint-stock', 'limited', 'other'] as const).map((k) => ({ value: k, label: X.companyTypes[k] }))]} />
      </div>
      <p className="text-2xs text-fg-3">{X.settings.adapterNote}</p>
    </FormDialog>
  );
}

const STATUS_WORDS: Record<string, 'accepted' | 'rejected'> = { accepted: 'accepted', accept: 'accepted', ok: 'accepted', 'پذیرفته': 'accepted', 'تأیید': 'accepted', 'موفق': 'accepted', rejected: 'rejected', reject: 'rejected', 'رد': 'rejected', 'ناموفق': 'rejected' };
function ReceiptsDialog({ le, onClose }: { le: string; onClose: () => void }) {
  const { X, fmt } = useX();
  const toast = useToast();
  const [text, setText] = useState('');
  const rows = useMemo(() => parseCsv(text).filter((r) => r.some((c) => c.trim())).map((r) => ({ taxNumber: idDigits(r[0] ?? '').toUpperCase(), status: STATUS_WORDS[(r[1] ?? '').trim().toLowerCase()], reference: (r[2] ?? '').trim() || null, reason: (r[3] ?? '').trim() || null })), [text]);
  const good = rows.filter((r) => r.taxNumber.length >= 10 && r.status);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={X.receipts.title} description={X.receipts.help} submitLabel={fill(X.receipts.go, { n: fmt.num(good.length) })} canSubmit={good.length > 0 && good.length === rows.length}
      onSubmit={async () => {
        const r = await api<{ results: { result: string }[] }>('POST', `/finance/entities/${le}/tax/receipts`, { body: { rows: good } });
        const c = (k: string) => r.results.filter((x) => x.result === k).length;
        toast(fill(X.receipts.done, { a: fmt.num(c('applied')), d: fmt.num(c('duplicate')), u: fmt.num(c('unknown') + c('wrong-entity')), c: fmt.num(c('conflict')) }));
        invalidate('finance'); onClose();
      }}>
      <textarea aria-label={X.receipts.paste} className="h-40 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={text} onChange={(z) => setText(z.target.value)} placeholder={X.receipts.placeholder} />
      <p className="text-xs text-fg-2">{fill(X.receipts.read, { n: fmt.num(good.length), b: fmt.num(rows.length - good.length) })}</p>
      {rows.length > good.length && <p className="text-xs text-warning">{X.receipts.badRows}</p>}
    </FormDialog>
  );
}

/* ================================================================ the purchase inbox */
interface InboxItem { taxNumber: string; sellerId: string; sellerName: string | null; type: number; date: string; net: string; vat: string; replyDue: string | null; dueState: DueState; invoice: { id: string; label: string; net: string; vat: string; party: string } | null; match: 'exact' | 'amount-differs' | 'none'; suggestion: 'accept' | 'reject-amount' | 'create-draft'; decision: 'accept' | 'reject' | null; reason: string | null; decidedBy: string | null; version: number }
export function TaxInboxView({ e }: { e: { id: string; book: { standard: 'ir' | 'fr' } | null } }) {
  const { X, t, fmt, n } = useX();
  const toast = useToast(); const run = act(toast, t);
  const r = useResource((signal) => api<{ today: string; items: InboxItem[]; onlyInBooks: { id: string; label: string; party: string; partyName: string | null; date: string; vat: string; credit: { reason: string } }[]; can: Can }>('GET', `/finance/entities/${e.id}/tax/inbox`, { signal }), [e.id], ['finance']);
  const [importing, setImporting] = useState(false);
  const [deciding, setDeciding] = useState<{ x: InboxItem; decision: 'accept' | 'reject' } | null>(null);
  const [drafting, setDrafting] = useState<InboxItem | null>(null);
  return (
    <Loaded r={r}>{(d) => {
      const groups: { key: string; title: string; items: InboxItem[] }[] = [
        { key: 'exact', title: X.inbox.groups.exact, items: d.items.filter((x) => x.match === 'exact') },
        { key: 'amount-differs', title: X.inbox.groups.differs, items: d.items.filter((x) => x.match === 'amount-differs') },
        { key: 'none', title: X.inbox.groups.none, items: d.items.filter((x) => x.match === 'none') },
      ];
      const exactOpen = groups[0]!.items.filter((x) => !x.decision).length;
      return (
        <div className="grid gap-4" data-tax-inbox>
          <PageHero title={X.inbox.title} icon={<Inbox />} sub={X.inbox.sub}>
            {d.can.prepare && <Button size="sm" variant="secondary" onClick={() => setImporting(true)} data-inbox-import><Upload className="size-3.5" />{X.inbox.import}</Button>}
            {d.can.prepare && <Button size="sm" variant="ghost" onClick={() => void run(() => api('POST', `/finance/entities/${e.id}/tax/inbox/rematch`), X.inbox.rematched)}>{X.inbox.rematch}</Button>}
            {d.can.decide && exactOpen > 0 && <Button size="sm" variant="primary" data-accept-exact onClick={() => void run(() => api('POST', `/finance/entities/${e.id}/tax/inbox/accept-exact`), X.inbox.acceptedExact)}>{fill(X.inbox.acceptExact, { n: fmt.num(exactOpen) })}</Button>}
          </PageHero>
          {d.items.length === 0 ? <Panel><EmptyState title={X.inbox.empty} hint={X.inbox.emptyHint} /></Panel> : groups.map((g) => (
            <Panel key={g.key} flush title={`${g.title} (${fmt.num(g.items.length)})`} kind="quality" icon={<Inbox className="size-4" />}>
              {g.items.length === 0 ? <p className="px-4 py-3 text-xs text-fg-3">{X.inbox.noneInGroup}</p> : (
                <ul className="divide-y divide-line" data-inbox-group={g.key}>{g.items.map((x) => (
                  <li key={x.taxNumber} className="grid gap-2 px-4 py-2 text-sm sm:grid-cols-[1fr_1fr_auto]" data-inbox-row={x.taxNumber}>
                    <div><div className="font-medium">{x.sellerName ?? x.sellerId}</div><div className="text-2xs text-fg-3"><TaxNo value={x.taxNumber} /> · {fmt.date(x.date)} · {fill(X.typeN, { n: fmt.num(x.type) })}</div>
                      <div className="num text-xs">{X.col.net} {n(x.net)} · {X.col.vat} {n(x.vat)}</div></div>
                    <div className="text-xs">{x.invoice ? <><div>{X.inbox.books}: <b dir="ltr">{x.invoice.label}</b> · {x.invoice.party}</div><div className="num">{X.col.net} {n(x.invoice.net)} · {X.col.vat} {n(x.invoice.vat)}</div></> : <span className="text-fg-3">{X.inbox.notInBooks}</span>}
                      <div className="mt-0.5 text-fg-2">{X.inbox.suggest}: <b>{X.inbox.suggestions[x.suggestion]}</b></div>
                      {x.replyDue && !x.decision && <div className={x.dueState === 'overdue' ? 'text-danger' : x.dueState === 'near' ? 'text-warning' : 'text-fg-3'} data-reply-due={x.dueState}>{fill(X.inbox.replyBy, { d: fmt.date(x.replyDue) })} · {X.dueStates[x.dueState]}</div>}</div>
                    <div className="flex flex-wrap items-start gap-1.5">
                      {x.decision ? <Badge tone={x.decision === 'accept' ? 'success' : 'danger'}>{X.inbox.decisions[x.decision]}{x.reason ? ` · ${x.reason}` : ''}</Badge> : null}
                      {d.can.decide && x.dueState !== 'overdue' && <><Button size="sm" variant={x.suggestion === 'accept' ? 'primary' : 'secondary'} className="min-h-11 sm:min-h-0" onClick={() => setDeciding({ x, decision: 'accept' })} data-decide="accept">{X.inbox.accept}</Button>
                        <Button size="sm" variant="secondary" className="min-h-11 sm:min-h-0" onClick={() => setDeciding({ x, decision: 'reject' })} data-decide="reject">{X.inbox.reject}</Button></>}
                      {d.can.prepare && x.match === 'none' && !x.invoice && <Button size="sm" variant="ghost" onClick={() => setDrafting(x)} data-draft>{X.inbox.draft}</Button>}
                    </div>
                  </li>))}</ul>
              )}
            </Panel>
          ))}
          <Panel flush title={`${X.inbox.onlyBooks} (${fmt.num(d.onlyInBooks.length)})`} kind="money">
            <p className="border-b border-line px-4 py-1.5 text-xs text-fg-2">{X.inbox.onlyBooksHelp}</p>
            {d.onlyInBooks.length === 0 ? <p className="px-4 py-3 text-xs text-fg-3">{X.inbox.noneInGroup}</p> : <ul className="divide-y divide-line text-sm" data-only-books>{d.onlyInBooks.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-2 px-4 py-1.5"><span dir="ltr">{p.label}</span><span>{p.partyName ?? p.party}</span><span className="num">{X.col.vat} {n(p.vat)}</span><span className="text-xs text-fg-3">{(X.creditReasons as Record<string, string>)[p.credit.reason]}</span></li>)}</ul>}
          </Panel>
          {importing && <InboxImportDialog le={e.id} onClose={() => setImporting(false)} />}
          {deciding && <DecideDialog le={e.id} x={deciding.x} decision={deciding.decision} onClose={() => setDeciding(null)} />}
          {drafting && <DraftDialog le={e.id} x={drafting} onClose={() => setDrafting(null)} />}
        </div>
      );
    }}</Loaded>
  );
}
function InboxImportDialog({ le, onClose }: { le: string; onClose: () => void }) {
  const { X, fmt } = useX(); const toast = useToast();
  const [text, setText] = useState('');
  const rows = useMemo(() => parseCsv(text).filter((r) => r.some((c) => c.trim())).map((r) => ({ taxNumber: idDigits(r[0] ?? '').toUpperCase(), sellerId: idDigits(r[1] ?? ''), sellerName: (r[2] ?? '').trim() || null, date: idDigits(r[3] ?? ''), net: idDigits(r[4] ?? '').replace(/,/g, ''), vat: idDigits(r[5] ?? '').replace(/,/g, ''), type: (Number(idDigits(r[6] ?? '1')) || 1) as 1 | 2 | 3 })), [text]);
  const good = rows.filter((r) => r.taxNumber.length >= 5 && r.sellerId.length >= 5 && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && /^\d+(\.\d+)?$/.test(r.net) && /^\d+(\.\d+)?$/.test(r.vat) && [1, 2, 3].includes(r.type));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={X.inbox.import} description={X.inbox.importHelp} submitLabel={fill(X.receipts.go, { n: fmt.num(good.length) })} canSubmit={good.length > 0 && good.length === rows.length}
      onSubmit={async () => { const r = await api<{ added: number; kept: number }>('POST', `/finance/entities/${le}/tax/inbox`, { body: { rows: good } }); toast(fill(X.inbox.imported, { a: fmt.num(r.added), k: fmt.num(r.kept) })); invalidate('finance'); onClose(); }}>
      <textarea aria-label={X.receipts.paste} className="h-40 w-full rounded-lg border border-line-input bg-surface p-2 font-mono text-xs" dir="ltr" value={text} onChange={(z) => setText(z.target.value)} placeholder={X.inbox.placeholder} />
      <p className="text-xs text-fg-2">{fill(X.receipts.read, { n: fmt.num(good.length), b: fmt.num(rows.length - good.length) })}</p>
    </FormDialog>
  );
}
function DecideDialog({ le, x, decision, onClose }: { le: string; x: InboxItem; decision: 'accept' | 'reject'; onClose: () => void }) {
  const { X } = useX();
  const [reason, setReason] = useState(decision === 'reject' && x.suggestion === 'reject-amount' ? X.inbox.amountReason : '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${decision === 'accept' ? X.inbox.accept : X.inbox.reject} · ${x.sellerName ?? x.sellerId}`} description={decision === 'reject' ? X.inbox.rejectHelp : X.inbox.acceptHelp} submitLabel={decision === 'accept' ? X.inbox.accept : X.inbox.reject} canSubmit={decision === 'accept' || reason.trim().length >= 3}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/tax/inbox/${encodeURIComponent(x.taxNumber)}/decide`, { body: { decision, reason: reason.trim() || null, expectedVersion: x.version } }); invalidate('finance'); onClose(); }}>
      <TextField label={X.reason} value={reason} onChange={setReason} optional={decision === 'accept'} />
    </FormDialog>
  );
}
function DraftDialog({ le, x, onClose }: { le: string; x: InboxItem; onClose: () => void }) {
  const { X } = useX();
  const parties = useResource((signal) => api<{ items: { code: string; name: string; role: string; nationalId: string | null }[] }>('GET', `/finance/entities/${le}/parties`, { signal }), [le]);
  const [party, setParty] = useState(''); const [account, setAccount] = useState('511101');
  const list = (parties.data?.items ?? []).filter((p) => p.role !== 'customer');
  const guess = list.find((p) => idDigits(p.nationalId) === x.sellerId)?.code;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={X.inbox.draft} description={X.inbox.draftHelp} submitLabel={X.inbox.draft} canSubmit={!!(party || guess) && /^\d{4,20}$/.test(account)}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/tax/inbox/${encodeURIComponent(x.taxNumber)}/draft`, { body: { partyCode: party || guess, partyAccount: '211001', account, taxCode: Number(x.vat) > 0 ? 'VAT' : null } }); invalidate('finance'); onClose(); }}>
      <SelectField label={X.col.seller} value={party || guess || ''} onChange={setParty} options={[{ value: '', label: '—' }, ...list.map((p) => ({ value: p.code, label: `${p.code} · ${p.name}` }))]} />
      <TextField label={X.inbox.account} value={account} onChange={setAccount} dir="ltr" inputMode="numeric" />
    </FormDialog>
  );
}

/* ================================================================ the filings */
interface VatView { state: 'draft' | 'final'; version: number; values: Record<string, string>; computed: Record<string, string>; adjusted: string[]; adjustments: { key: string; value: string; reason: string }[]; unregistered: { id: string; label: string; vat: string }[]; difference: { input: { ledger: string; deductible: string; gap: string; waiting: { id: string; label: string; party: string; vat: string; reason: string }[] }; output: { ledger: string; declared: string; gap: string } }; carriedFrom: { period: string; final: boolean }; changedSince: boolean; deadline: { due: string | null; rule: string | null; extended: boolean } | null; can: { adjust: boolean; finalize: boolean; reopen: boolean } }
interface TtmsView { state: 'draft' | 'final'; version: number; totals: Record<'registered' | 'reportable' | 'out-of-scope' | 'unresolved', string>; counts: Record<string, number>; total: string; file: { id: string; label: string; side: string; date: string; net: string; vat: string; party: { name: string; nationalId: string | null; postalCode: string | null }; issues: string[] }[]; rows: { id: string; label: string; side: string; net: string; cls: string }[]; blocking: number; changedSince: boolean; deadline: { due: string | null; rule: string | null; extended: boolean } | null; can: { adjust: boolean; finalize: boolean; reopen: boolean } }
const quarterNow = () => { const p = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: 'numeric', timeZone: 'Asia/Tehran' }).formatToParts(new Date()); const y = Number(p.find((x) => x.type === 'year')!.value); const m = Number(p.find((x) => x.type === 'month')!.value); return { year: y, q: Math.ceil(m / 3) }; };
export function TaxFilingsView({ e }: { e: { id: string } }) {
  const { X, yr } = useX();
  const now = quarterNow();
  const [year, setYear] = useState(now.year); const [q, setQ] = useState(now.q);
  const [tab, setTab] = useState<'vat' | 'ttms' | 'year-end'>('vat');
  const period = `${year}-Q${q}`;
  return (
    <div className="grid gap-4" data-tax-filings>
      <PageHero title={X.filings.title} icon={<Landmark />} sub={X.filings.sub}>
        <select aria-label={X.filings.year} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={year} onChange={(z) => setYear(Number(z.target.value))}>{[now.year - 1, now.year, now.year + 1].map((y) => <option key={y} value={y}>{yr(y)}</option>)}</select>
        <select aria-label={X.filings.quarter} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={q} onChange={(z) => setQ(Number(z.target.value))}>{[1, 2, 3, 4].map((k) => <option key={k} value={k}>{X.quarters[k - 1]}</option>)}</select>
      </PageHero>
      <div className="max-w-full overflow-x-auto"><Segmented ariaLabel={X.filings.title} value={tab} onChange={(v) => setTab(v as typeof tab)} options={[{ value: 'vat', label: X.filings.vat }, { value: 'ttms', label: X.filings.ttms }, { value: 'year-end', label: X.filings.yearEnd }]} /></div>
      {tab === 'vat' && <VatReturn le={e.id} period={period} year={year} />}
      {tab === 'ttms' && <Ttms le={e.id} period={period} />}
      {tab === 'year-end' && <YearEnd le={e.id} />}
    </div>
  );
}
function FilingBar({ le, form, period, v, label }: { le: string; form: 'vat' | 'ttms'; period: string; v: { state: string; version: number; changedSince: boolean; deadline: { due: string | null; rule: string | null; extended: boolean } | null; can: { finalize: boolean; reopen: boolean } }; label: string }) {
  const { X, t, fmt } = useX(); const toast = useToast(); const run = act(toast, t);
  const [reopen, setReopen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <Badge tone={v.state === 'final' ? 'success' : 'info'}>{X.filingStates[v.state as 'draft' | 'final']}</Badge>
      {v.deadline?.due && <span className="text-fg-2">{fill(X.filings.due, { d: fmt.date(v.deadline.due), r: v.deadline.rule ?? '' })}{v.deadline.extended ? ` · ${X.filings.extended}` : ''}</span>}
      {v.changedSince && <span className="text-warning" data-changed-since>{X.filings.changedSince}</span>}
      {v.state === 'draft' && v.can.finalize && <Button size="sm" variant="primary" data-finalize onClick={() => void run(() => api('POST', `/finance/entities/${le}/tax/filings/${form}/${period}/finalize`, { body: { expectedVersion: v.version } }), fill(X.filings.finalized, { f: label }))}>{X.filings.finalize}</Button>}
      {v.state === 'final' && v.can.reopen && <Button size="sm" variant="secondary" data-reopen onClick={() => setReopen(true)}>{X.filings.reopen}</Button>}
      {reopen && <ReasonDialog title={X.filings.reopen} help={X.filings.reopenHelp} onClose={() => setReopen(false)} onSubmit={(reason) => api('POST', `/finance/entities/${le}/tax/filings/${form}/${period}/reopen`, { body: { reason, expectedVersion: v.version } })} />}
    </div>
  );
}
function ReasonDialog({ title, help, onClose, onSubmit }: { title: string; help: string; onClose: () => void; onSubmit: (reason: string) => Promise<unknown> }) {
  const { X } = useX(); const [reason, setReason] = useState('');
  return <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={title} description={help} submitLabel={title} canSubmit={reason.trim().length >= 5} onSubmit={async () => { await onSubmit(reason.trim()); invalidate('finance'); onClose(); }}><TextField label={X.reason} value={reason} onChange={setReason} /></FormDialog>;
}
const VAT_LINES = ['sales-net', 'output-vat', 'purchases-net', 'input-total', 'input-deductible', 'input-pending', 'carried', 'payable', 'credit-next'] as const;
function VatReturn({ le, period, year }: { le: string; period: string; year: number }) {
  const { X, fmt, n, yr, per } = useX();
  const r = useResource((signal) => api<VatView>('GET', `/finance/entities/${le}/tax/filings/vat/${period}`, { signal }), [le, period], ['finance']);
  const qs = useResource((signal) => api<{ quarters: { period: string; output: string; input: string }[] }>('GET', `/finance/entities/${le}/tax/quarters/${year}`, { signal }), [le, year], ['finance']);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  return (
    <Loaded r={r}>{(v) => (
      <div className="grid gap-4" data-vat-return={v.state}>
        <Panel title={fill(X.vat.title, { p: per(period) })} kind="money" actions={<div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => xlsx(`vat-${period}-${v.state}.xlsx`, [{ name: X.filings.vat, rows: [[X.vat.line, X.vat.value, X.vat.computedCol], ...VAT_LINES.map((k) => [X.vat.lines[k], Number(v.values[k] ?? 0), v.computed[k] === undefined ? null : Number(v.computed[k])])] }, { name: X.vat.waiting, rows: [[X.col.invoice, X.col.seller, X.col.vat], ...v.difference.input.waiting.map((w) => [w.label, w.party, Number(w.vat)])] }])} data-export-xlsx><FileSpreadsheet className="size-3.5" />Excel</Button>
        </div>}>
          <FilingBar le={le} form="vat" period={period} v={v} label={X.filings.vat} />
          <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div>
              <p className="text-xs text-fg-2">{Number(v.values['credit-next']) > 0 ? X.vat.creditNext : X.vat.payable}</p>
              <p className="num text-4xl font-bold" data-payable>{n(Number(v.values['credit-next']) > 0 ? v.values['credit-next'] : v.values.payable)}</p>
              <p className="mt-1 text-xs text-fg-3">{v.carriedFrom.final ? fill(X.vat.carriedFrom, { p: per(v.carriedFrom.period) }) : fill(X.vat.carriedNotFinal, { p: per(v.carriedFrom.period) })}</p>
            </div>
            <WaterfallChart ariaLabel={X.vat.waterfall} height={180} valueFormat={(x) => fmt.compact(x)} yFormat={(x) => fmt.compact(x)} higherIsBetter={false}
              steps={[{ label: X.vat.short.output, value: Number(v.values['output-vat']) }, { label: X.vat.short.input, value: -Number(v.values['input-deductible']) }, { label: X.vat.short.carried, value: -Number(v.values.carried) }, { label: X.vat.short.net, value: Number(v.values['output-vat']) - Number(v.values['input-deductible']) - Number(v.values.carried), kind: 'total' }]} />
          </div>
          <table className="mt-3 w-full text-sm" data-vat-lines><caption className="sr-only">{X.vat.waterfall}</caption><tbody className="divide-y divide-line">{VAT_LINES.map((k) => (
            <tr key={k} className={`[&>td]:px-2 [&>td]:py-1.5 ${k === 'payable' ? 'font-semibold' : ''}`} data-vat-line={k}>
              <td>{X.vat.lines[k]}{v.adjusted.includes(k) && <> <Badge tone="warning">{X.vat.adjusted}</Badge></>}</td>
              <td className="num" data-value>{n(v.values[k])}</td>
              <td className="text-end">{v.state === 'draft' && v.can.adjust && ['output-vat', 'input-deductible', 'carried'].includes(k) && <Button size="sm" variant="ghost" onClick={() => setAdjusting(k)} data-adjust={k}>{X.vat.adjust}</Button>}</td>
            </tr>))}</tbody></table>
          {v.adjustments.length > 0 && <ul className="mt-2 text-xs" data-adjustments>{v.adjustments.map((a) => <li key={a.key}>{X.vat.lines[a.key as keyof typeof X.vat.lines]} → {n(a.value)} · {a.reason}</li>)}</ul>}
        </Panel>
        <Panel title={X.vat.difference} kind="money">
          <p className="text-sm" data-input-gap={v.difference.input.gap}>{fill(X.vat.inputGap, { l: n(v.difference.input.ledger), d: n(v.difference.input.deductible), g: n(v.difference.input.gap) })}</p>
          {v.difference.input.waiting.length > 0 && <ul className="mt-2 divide-y divide-line text-xs" data-waiting>{v.difference.input.waiting.map((w) => <li key={w.id} className="flex flex-wrap justify-between gap-2 py-1"><span dir="ltr">{w.label}</span><span>{w.party}</span><span className="num">{n(w.vat)}</span><span className="text-fg-3">{(X.creditReasons as Record<string, string>)[w.reason] ?? w.reason}</span></li>)}</ul>}
          <p className="mt-2 text-xs text-fg-2">{fill(X.vat.outputGap, { l: n(v.difference.output.ledger), d: n(v.difference.output.declared), g: n(v.difference.output.gap) })}</p>
          {v.unregistered.length > 0 && <p className="mt-1 text-xs text-warning">{fill(X.vat.unregistered, { n: fmt.num(v.unregistered.length) })}</p>}
        </Panel>
        <Loaded r={qs}>{(x) => (
          <Panel title={fill(X.vat.year, { y: yr(year) })} kind="money">
            <BarChart ariaLabel={X.vat.yearChart} height={170} data={x.quarters.map((p) => ({ x: p.period, values: [Number(p.output), Number(p.input)] }))} series={[X.vat.short.output, X.vat.short.input]} xLabel={(k) => X.quarters[Number(k.slice(-1)) - 1]!} yFormat={(y) => fmt.compact(y)} valueFormat={(y) => fmt.num(y)} />
          </Panel>
        )}</Loaded>
        {adjusting && <AdjustVatDialog le={le} period={period} line={adjusting} v={v} onClose={() => setAdjusting(null)} />}
      </div>
    )}</Loaded>
  );
}
function AdjustVatDialog({ le, period, line, v, onClose }: { le: string; period: string; line: string; v: VatView; onClose: () => void }) {
  const { X, n } = useX();
  const [value, setValue] = useState(v.values[line] ?? '0'); const [reason, setReason] = useState('');
  const clean = idDigits(value).replace(/,/g, '');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${X.vat.adjust} · ${X.vat.lines[line as keyof typeof X.vat.lines]}`} description={fill(X.vat.adjustHelp, { c: n(v.computed[line]) })} submitLabel={X.vat.adjust} canSubmit={/^-?\d+(\.\d+)?$/.test(clean) && reason.trim().length >= 5}
      onSubmit={async () => { await api('PUT', `/finance/entities/${le}/tax/filings/vat/${period}/adjustments`, { body: { line, value: clean, reason: reason.trim(), expectedVersion: v.version } }); invalidate('finance'); onClose(); }}>
      <TextField label={X.vat.value} value={value} onChange={setValue} dir="ltr" inputMode="numeric" />
      <TextField label={X.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}
function Ttms({ le, period }: { le: string; period: string }) {
  const { X, fmt, n, per } = useX();
  const r = useResource((signal) => api<TtmsView>('GET', `/finance/entities/${le}/tax/filings/ttms/${period}`, { signal }), [le, period], ['finance']);
  return (
    <Loaded r={r}>{(v) => (
      <Panel title={fill(X.ttms.title, { p: per(period) })} kind="docs" actions={<Button size="sm" variant="secondary" data-export-xlsx onClick={() => xlsx(`ttms-${period}-${v.state}.xlsx`, [{ name: X.filings.ttms, rows: [[X.col.invoice, X.ttms.side, X.col.date, X.col.party, X.ttms.nationalId, X.ttms.postal, X.col.net, X.col.vat], ...v.file.map((f) => [f.label, X.ttms.sides[f.side as 'sales' | 'purchase'], f.date, f.party.name, f.party.nationalId, f.party.postalCode, Number(f.net), Number(f.vat)])] }])}><FileSpreadsheet className="size-3.5" />Excel</Button>}>
        <div data-ttms={v.state}>
          <FilingBar le={le} form="ttms" period={period} v={v} label={X.filings.ttms} />
          <p className="mt-2 text-xs text-fg-2">{X.ttms.help}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" data-ttms-totals>{(['registered', 'reportable', 'out-of-scope', 'unresolved'] as const).map((k) => (
            <div key={k} className="rounded-lg border border-line px-3 py-2" data-ttms-class={k}><div className="text-xs text-fg-2">{X.ttms.classes[k]}</div><div className={`num text-lg font-semibold ${k === 'unresolved' && Number(v.totals[k]) ? 'text-warning' : ''}`} data-value>{n(v.totals[k])}</div><div className="text-2xs text-fg-3">{fill(X.ttms.count, { n: fmt.num(v.counts[k] ?? 0) })}</div></div>))}</div>
          <p className="mt-1 text-xs text-fg-3">{fill(X.ttms.total, { t: n(v.total) })}</p>
          {v.blocking > 0 && <p className="mt-2 text-xs text-danger" data-blocking>{fill(X.ttms.blocking, { n: fmt.num(v.blocking) })}</p>}
          <h3 className="mt-3 text-sm font-semibold">{X.ttms.file}</h3>
          {v.file.length === 0 ? <p className="text-xs text-fg-3">{X.ttms.noFile}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm" data-ttms-file><thead className="text-2xs text-fg-2"><tr className="[&>th]:px-2 [&>th]:text-start [&>th]:font-medium"><th>{X.col.invoice}</th><th>{X.col.party}</th><th>{X.ttms.nationalId}</th><th>{X.col.net}</th><th>{X.col.vat}</th><th /></tr></thead>
            <tbody className="divide-y divide-line">{v.file.map((f) => <tr key={f.id} className="[&>td]:px-2 [&>td]:py-1"><td dir="ltr">{f.label}</td><td>{f.party.name}</td><td className="num" dir="ltr">{f.party.nationalId ?? '—'}</td><td className="num">{n(f.net)}</td><td className="num">{n(f.vat)}</td><td className="text-2xs">{f.issues.map((i) => <span key={i} className={i === 'party-id-missing' ? 'text-danger' : 'text-warning'}>{(X.ttms.issues as Record<string, string>)[i]} </span>)}</td></tr>)}</tbody></table></div>}
        </div>
      </Panel>
    )}</Loaded>
  );
}
function YearEnd({ le }: { le: string }) {
  const { X, t, n, yr } = useX(); const toast = useToast(); const run = act(toast, t);
  const years = useResource((signal) => api<{ items: { id: string; year: number }[] }>('GET', `/finance/entities/${le}/years`, { signal }), [le], ['finance']);
  const [yearId, setYearId] = useState<string | null>(null);
  const y = yearId ?? years.data?.items[0]?.id ?? null;
  const r = useResource((signal) => (y ? api<{ year: number; netProfit: string; capital: string; reserveBefore: string; companyType: string | null; reserve: { amount: string; cap: string; rule: string; sources: string[] } | null; tax: { declared: string | null; booked: string; provision: string | null; source: string | null }; proposals: { id: string; kind: string; state: string }[]; can: { propose: boolean } }>('GET', `/finance/entities/${le}/tax/year-end/${y}`, { signal }) : Promise.resolve(null)), [le, y], ['finance']);
  const [acc, setAcc] = useState({ taxDebit: '311401', taxCredit: '211301', resDebit: '311401', resCredit: '311101' });
  return (
    <Loaded r={r}>{(v) => !v ? <Panel><EmptyState title={X.yearEnd.noYear} /></Panel> : (
      <Panel title={fill(X.yearEnd.title, { y: yr(v.year) })} kind="money" actions={<select aria-label={X.filings.year} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={y ?? ''} onChange={(z) => setYearId(z.target.value)}>{(years.data?.items ?? []).map((x) => <option key={x.id} value={x.id}>{yr(x.year)}</option>)}</select>}>
        <div className="grid gap-4 md:grid-cols-2" data-year-end>
          <section className="grid gap-1 text-sm" data-reserve={v.reserve?.rule ?? 'none'}>
            <h3 className="font-semibold">{X.yearEnd.reserve}</h3>
            <p>{X.yearEnd.netProfit}: <b className="num">{n(v.netProfit)}</b> · {X.yearEnd.capital}: <b className="num">{n(v.capital)}</b> · {X.yearEnd.before}: <b className="num">{n(v.reserveBefore)}</b></p>
            {v.reserve ? <><p className="text-lg font-semibold" data-reserve-amount>{n(v.reserve.amount)}</p><p className="text-xs text-fg-2">{(X.yearEnd.rules as Record<string, string>)[v.reserve.rule]} · {fill(X.yearEnd.cap, { c: n(v.reserve.cap) })} · {v.reserve.sources.join(' · ')}</p></> : <p className="text-xs text-warning">{X.yearEnd.noRule}</p>}
            {v.can.propose && v.reserve && Number(v.reserve.amount) > 0 && !v.proposals.some((p) => p.kind === 'reserve' && p.state !== 'void') && <div className="flex flex-wrap items-end gap-2">
              <TextField label={X.yearEnd.debit} value={acc.resDebit} onChange={(x) => setAcc({ ...acc, resDebit: x })} dir="ltr" /><TextField label={X.yearEnd.credit} value={acc.resCredit} onChange={(x) => setAcc({ ...acc, resCredit: x })} dir="ltr" />
              <Button size="sm" data-propose="reserve" onClick={() => void run(() => api('POST', `/finance/entities/${le}/tax/year-end/${y}/propose`, { body: { kind: 'reserve', debit: acc.resDebit, credit: acc.resCredit } }), X.yearEnd.proposed)}>{X.yearEnd.propose}</Button></div>}
          </section>
          <section className="grid gap-1 text-sm" data-provision>
            <h3 className="font-semibold">{X.yearEnd.tax}</h3>
            <p>{X.yearEnd.declared}: <b className="num">{n(v.tax.declared)}</b> · {X.yearEnd.booked}: <b className="num">{n(v.tax.booked)}</b></p>
            <p className="text-lg font-semibold">{n(v.tax.provision)}</p><p className="text-xs text-fg-2">{X.yearEnd.taxHelp}{v.tax.source ? ` · ${v.tax.source}` : ''}</p>
            {v.can.propose && v.tax.provision && Number(v.tax.provision) > 0 && !v.proposals.some((p) => p.kind === 'tax' && p.state !== 'void') && <div className="flex flex-wrap items-end gap-2">
              <TextField label={X.yearEnd.debit} value={acc.taxDebit} onChange={(x) => setAcc({ ...acc, taxDebit: x })} dir="ltr" /><TextField label={X.yearEnd.credit} value={acc.taxCredit} onChange={(x) => setAcc({ ...acc, taxCredit: x })} dir="ltr" />
              <Button size="sm" data-propose="tax" onClick={() => void run(() => api('POST', `/finance/entities/${le}/tax/year-end/${y}/propose`, { body: { kind: 'tax', debit: acc.taxDebit, credit: acc.taxCredit } }), X.yearEnd.proposed)}>{X.yearEnd.propose}</Button></div>}
          </section>
        </div>
        {v.proposals.length > 0 && <ul className="mt-3 text-xs" data-proposals>{v.proposals.map((p) => <li key={p.id}><button type="button" className="text-accent-text underline" onClick={() => navigate(`/finance/voucher/${p.id}`)}>{X.yearEnd.kinds[p.kind as 'tax' | 'reserve']}</button> · {p.state}</li>)}</ul>}
        <p className="mt-2 text-2xs text-fg-3">{X.yearEnd.note}</p>
      </Panel>
    )}</Loaded>
  );
}

/* ================================================================ the statutory books */
interface Journal { from: string; to: string; perPage: number; pages: { no: number; brought: { debit: string; credit: string }; rows: { date: string; voucher: string; account: string; name: string; description: string; debit: string; credit: string }[]; page: { debit: string; credit: string }; carried: { debit: string; credit: string } }[]; total: { debit: string; credit: string }; seal: { code: string; on: string } | null; entity: string }
export function LegalBooksView({ e }: { e: { id: string } }) {
  const { X, t, fmt, n, yr } = useX(); const toast = useToast(); const run = act(toast, t);
  const years = useResource((signal) => api<{ items: { id: string; year: number; periods: { no: number; from: string; to: string }[] }[] }>('GET', `/finance/entities/${e.id}/years`, { signal }), [e.id], ['finance']);
  const books = useResource((signal) => api<{ years: { id: string; year: number; seal: { code: string; on: string } | null }[]; exports: { id: string; from: string; to: string; fingerprint: string; rows: number; at: string; stale: boolean }[]; can: Can }>('GET', `/finance/entities/${e.id}/tax/books`, { signal }), [e.id], ['finance']);
  const periods = (years.data?.items ?? []).flatMap((y) => y.periods.map((p) => ({ key: `${y.year}-${p.no}`, label: `${yr(y.year)} · ${fmt.num(p.no)}`, ...p }))).sort((a, b) => b.from.localeCompare(a.from));
  const td = today0();
  const [pk, setPk] = useState<string | null>(null);
  const p = periods.find((x) => x.key === pk) ?? periods.find((x) => x.from <= td && td <= x.to) ?? periods[0];
  const [perPage, setPerPage] = useState(30);
  const jr = useResource((signal) => (p ? api<Journal>('GET', `/finance/entities/${e.id}/tax/journal?from=${p.from}&to=${p.to}&perPage=${perPage}`, { signal }) : Promise.resolve(null)), [e.id, p?.from, p?.to, perPage], ['finance']);
  const [sealing, setSealing] = useState<{ id: string; year: number } | null>(null);
  return (
    <div className="grid gap-4" data-legal-books>
      <PageHero title={X.books.title} icon={<BookText />} sub={X.books.sub}>
        <select aria-label={X.books.period} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={p?.key ?? ''} onChange={(z) => setPk(z.target.value)}>{periods.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
        <select aria-label={X.books.perPage} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={perPage} onChange={(z) => setPerPage(Number(z.target.value))}>{[20, 30, 40].map((k) => <option key={k} value={k}>{fill(X.books.rowsPer, { n: fmt.num(k) })}</option>)}</select>
        <Button size="sm" variant="secondary" onClick={() => window.print()} data-print><Printer className="size-3.5" />{X.books.print}</Button>
        {books.data?.can.prepare && p && <Button size="sm" variant="secondary" data-ebooks onClick={async () => {
          const r = await run(() => api<{ rows: string[][]; columns: string[]; fingerprint: string; sealMissing: boolean }>('POST', `/finance/entities/${e.id}/tax/ebooks`, { body: { from: p.from, to: p.to } }), X.books.exported);
          if (r) { const x = r as { rows: string[][]; columns: string[]; fingerprint: string; sealMissing: boolean }; download(`ebooks-${p.from}-${p.to}.csv`, '﻿' + [x.columns, ...x.rows].map((row) => row.map((c) => `"${csvCell(c)}"`).join(',')).join('\r\n'), 'text/csv'); if (x.sealMissing) toast(X.books.sealMissing, 'danger'); }
        }}><FileSpreadsheet className="size-3.5" />{X.books.ebooks}</Button>}
      </PageHero>
      <Loaded r={jr}>{(j) => !j ? <Panel><EmptyState title={X.books.noYear} /></Panel> : j.pages.length === 0 ? <Panel><EmptyState title={X.books.empty} /></Panel> : (
        <div className="grid gap-4 print:gap-0" data-journal>
          {j.pages.map((pg) => (
            <section key={pg.no} className="overflow-x-auto rounded-xl border border-line bg-surface print:break-after-page print:rounded-none print:border-0" data-journal-page={pg.no}>
              <header className="flex flex-wrap justify-between gap-2 border-b border-line px-4 py-2 text-xs"><b>{X.books.journal} · {j.entity}</b><span>{fill(X.books.page, { n: fmt.num(pg.no) })}</span><span>{j.seal ? fill(X.books.sealed, { c: j.seal.code }) : X.books.noSeal}</span></header>
              <table className="w-full min-w-[640px] text-xs"><thead className="bg-surface-2 text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{X.col.date}</th><th>{X.books.voucher}</th><th>{X.books.account}</th><th>{X.doc.description}</th><th>{X.books.debit}</th><th>{X.books.credit}</th></tr></thead>
                <tbody className="divide-y divide-line">
                  <tr className="bg-surface-2/60 [&>td]:px-2 [&>td]:py-1" data-brought><td colSpan={4}>{X.books.brought}</td><td className="num">{n(pg.brought.debit)}</td><td className="num">{n(pg.brought.credit)}</td></tr>
                  {pg.rows.map((rw, k) => <tr key={k} className="[&>td]:px-2 [&>td]:py-1"><td className="num">{fmt.date(rw.date)}</td><td className="num">{rw.voucher ? fmt.num(Number(rw.voucher)) : '—'}</td><td><span className="num" dir="ltr">{rw.account}</span> {rw.name}</td><td>{rw.description}</td><td className="num">{Number(rw.debit) ? n(rw.debit) : ''}</td><td className="num">{Number(rw.credit) ? n(rw.credit) : ''}</td></tr>)}
                  <tr className="font-semibold [&>td]:px-2 [&>td]:py-1" data-carried><td colSpan={4}>{X.books.carried}</td><td className="num">{n(pg.carried.debit)}</td><td className="num">{n(pg.carried.credit)}</td></tr>
                </tbody></table>
            </section>
          ))}
          <p className="text-xs text-fg-2" data-journal-total>{fill(X.books.total, { d: n(j.total.debit), c: n(j.total.credit) })}</p>
        </div>
      )}</Loaded>
      <Loaded r={books}>{(b) => (
        <div className="grid gap-4 md:grid-cols-2 print:hidden">
          <Panel title={X.books.seals} kind="docs">
            <ul className="divide-y divide-line text-sm" data-seals>{b.years.map((y) => <li key={y.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5" data-seal-year={y.year}><span>{yr(y.year)}</span>{y.seal ? <span className="text-xs">{y.seal.code} · {fmt.date(y.seal.on)}</span> : <span className="text-xs text-warning">{X.books.noSeal}</span>}{b.can.prepare && <Button size="sm" variant="ghost" onClick={() => setSealing({ id: y.id, year: y.year })} data-seal>{X.books.setSeal}</Button>}</li>)}</ul>
          </Panel>
          <Panel title={X.books.exports} kind="docs">
            <p className="text-2xs text-fg-3">{X.books.layoutDraft}</p>
            {b.exports.length === 0 ? <p className="text-xs text-fg-3">{X.books.noExports}</p> : <ul className="divide-y divide-line text-xs" data-exports>{b.exports.map((x) => <li key={x.id} className="flex flex-wrap gap-2 py-1" data-export-stale={x.stale}><span>{fmt.date(x.from)}–{fmt.date(x.to)}</span><span className="num" dir="ltr">{x.fingerprint.slice(0, 12)}</span><span>{fill(X.books.rows, { n: fmt.num(x.rows) })}</span>{x.stale ? <Badge tone="warning">{X.books.stale}</Badge> : <Badge tone="success">{X.books.fresh}</Badge>}</li>)}</ul>}
          </Panel>
        </div>
      )}</Loaded>
      {sealing && <SealDialog le={e.id} y={sealing} onClose={() => setSealing(null)} />}
    </div>
  );
}
function SealDialog({ le, y, onClose }: { le: string; y: { id: string; year: number }; onClose: () => void }) {
  const { X, t } = useX();
  const [code, setCode] = useState(''); const [on, setOn] = useState(today0()); const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${X.books.setSeal} · ${y.year}`} description={X.books.sealHelp} submitLabel={t.common.save} canSubmit={code.trim().length >= 4}
      onSubmit={async () => { await api('PUT', `/finance/entities/${le}/tax/books/${y.id}/seal`, { body: { code: code.trim(), sealedOn: on, note: note.trim() || null } }); invalidate('finance'); onClose(); }}>
      <TextField label={X.books.sealCode} value={code} onChange={setCode} dir="ltr" />
      <label className="grid gap-1 text-sm">{X.books.sealedOn}<input type="date" className="h-9 rounded-lg border border-line-input bg-surface px-2" value={on} onChange={(z) => setOn(z.target.value)} aria-label={X.books.sealedOn} dir="ltr" /></label>
      <TextField label={X.books.note} value={note} onChange={setNote} optional />
    </FormDialog>
  );
}

/* ================================================================ the tax calendar */
interface Rule { id: string; key: string; value: string; unit: string; from: string; to: string | null; period?: string | null; source: string; url: string | null; confidence: string; status: 'source-read' | 'draft'; note: string | null }
export function TaxCalendarView({ e }: { e: { id: string } }) {
  const { X, fmt, per } = useX();
  const cal = useResource((signal) => api<{ today: string; quarter: { key: string; from: string; to: string }; items: { kind: string; period: string | null; due: string | null; state: DueState; open: number; rule: string | null; status: string | null; extended: boolean }[]; library: { found: boolean } }>('GET', `/finance/entities/${e.id}/tax/calendar`, { signal }), [e.id], ['finance']);
  const rates = useResource((signal) => api<{ library: { version: number | null; validity: string | null; rules: Rule[] }; company: { code: string; rate: string; validFrom: string; reason: string }[]; can: { manage: boolean } }>('GET', `/finance/entities/${e.id}/tax/rates`, { signal }), [e.id], ['finance']);
  const [adding, setAdding] = useState(false);
  return (
    <div className="grid gap-4" data-tax-calendar>
      <PageHero title={X.calendar.title} icon={<CalendarClock />} sub={X.calendar.sub} />
      <Loaded r={cal}>{(c) => (
        <Panel title={fill(X.calendar.quarter, { q: per(c.quarter.key) })} kind="time">
          {!c.library.found && <p className="mb-2 text-xs text-warning">{X.noLibrary}</p>}
          <DeadlineRail ariaLabel={X.calendar.title} nowLabel={X.calendar.now} from={c.items.filter((i) => i.due).map((i) => i.due!).sort()[0] ?? c.quarter.from} to={c.items.filter((i) => i.due).map((i) => i.due!).sort().slice(-1)[0] ?? c.quarter.to} today={c.today}
            items={c.items.filter((i) => i.due).map((i, k) => ({ key: `${i.kind}-${i.period ?? k}`, label: `${X.deadlineKinds[i.kind as keyof typeof X.deadlineKinds] ?? i.kind}${i.period ? ` · ${per(i.period)}` : ''}${i.status === 'draft' ? ` · ${X.draft}` : ''}`, due: i.due!, dueText: `${fmt.date(i.due)}${i.extended ? ` · ${X.filings.extended}` : ''}${i.rule ? ` · ${i.rule}` : ''}`, state: i.state, stateLabel: X.dueStates[i.state], open: i.open, openLabel: fill(X.calendar.open, { n: fmt.num(i.open) }),
              onSelect: () => navigate('/finance', { le: e.id, v: i.kind === 'inbox-reply' ? 'tax-inbox' : i.kind === 'einvoice-send' ? 'tax-center' : 'tax-filings' }) }))} />
        </Panel>
      )}</Loaded>
      <Loaded r={rates}>{(r) => (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel flush title={fill(X.calendar.rules, { v: r.library.version === null ? '—' : fmt.num(r.library.version) })} kind="docs">
            <p className="border-b border-line px-4 py-1.5 text-xs text-fg-2">{X.calendar.rulesHelp}</p>
            <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-xs" data-legal-rules><thead className="bg-surface-2 text-fg-2"><tr className="[&>th]:px-2 [&>th]:py-1 [&>th]:text-start [&>th]:font-medium"><th>{X.calendar.rule}</th><th>{X.calendar.value}</th><th>{X.calendar.from}</th><th>{X.calendar.source}</th><th>{X.calendar.confidence}</th></tr></thead>
              <tbody className="divide-y divide-line">{r.library.rules.map((x) => <tr key={x.id} className="[&>td]:px-2 [&>td]:py-1 align-top" data-rule={x.id}><td><b dir="ltr">{x.id}</b><div className="text-fg-2">{(X.ruleKeys as Record<string, string>)[x.key] ?? x.key}{x.period ? ` · ${per(x.period)}` : ''}</div></td><td className="num" dir="ltr">{x.unit === 'date' ? fmt.date(x.value) : x.value}{x.unit === 'percent' ? '%' : ''}</td><td className="num">{fmt.date(x.from)}</td><td className="max-w-[18rem]">{x.source}{x.note ? <div className="text-fg-3">{x.note}</div> : null}</td><td>{x.status === 'draft' ? <Badge tone="warning">{X.draft}</Badge> : <Badge tone="info">{(X.confidence as Record<string, string>)[x.confidence]}</Badge>}</td></tr>)}</tbody></table></div>
          </Panel>
          <Panel title={X.calendar.companyRates} kind="money" actions={r.can.manage ? <Button size="sm" variant="secondary" onClick={() => setAdding(true)} data-add-rate>{X.calendar.addRate}</Button> : undefined}>
            <p className="text-xs text-fg-2">{X.calendar.companyHelp}</p>
            {r.company.length === 0 ? <p className="mt-2 text-xs text-fg-3">{X.calendar.noCompany}</p> : <ul className="mt-2 divide-y divide-line text-sm" data-company-rates>{r.company.map((x, k) => <li key={k} className="py-1"><b>{x.code}</b> {fmt.qty(Number(x.rate))}% · {fill(X.calendar.fromD, { d: fmt.date(x.validFrom) })}<div className="text-xs text-fg-3">{x.reason}</div></li>)}</ul>}
          </Panel>
        </div>
      )}</Loaded>
      {adding && <RateDialog le={e.id} onClose={() => setAdding(false)} />}
    </div>
  );
}
function RateDialog({ le, onClose }: { le: string; onClose: () => void }) {
  const { X, t } = useX();
  const [v, setV] = useState({ code: 'VAT', rate: '', validFrom: today0(), reason: '' });
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={X.calendar.addRate} description={X.calendar.addRateHelp} submitLabel={t.common.save} canSubmit={/^\d{1,3}(\.\d{1,4})?$/.test(idDigits(v.rate)) && v.reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/tax/rates`, { body: { code: v.code.trim(), rate: idDigits(v.rate), validFrom: v.validFrom, reason: v.reason.trim() } }); invalidate('finance'); onClose(); }}>
      <TextField label={X.calendar.code} value={v.code} onChange={(x) => setV({ ...v, code: x })} dir="ltr" />
      <TextField label={X.calendar.rate} value={v.rate} onChange={(x) => setV({ ...v, rate: x })} dir="ltr" inputMode="numeric" />
      <label className="grid gap-1 text-sm">{X.calendar.from}<input type="date" className="h-9 rounded-lg border border-line-input bg-surface px-2" value={v.validFrom} onChange={(z) => setV({ ...v, validFrom: z.target.value })} aria-label={X.calendar.from} dir="ltr" /></label>
      <TextField label={X.reason} value={v.reason} onChange={(x) => setV({ ...v, reason: x })} />
    </FormDialog>
  );
}

/* the party's tax-system fields (Iranian books), checked while typing */
export function PartyTaxFields({ v, set }: { v: { buyerType: string; nationalId: string; postalCode: string; branchCode: string; outsideSystem: boolean }; set: (p: Partial<{ buyerType: string; nationalId: string; postalCode: string; branchCode: string; outsideSystem: boolean }>) => void }) {
  const { X } = useX();
  const legal = v.buyerType === 'legal' || v.buyerType === 'civil-partnership';
  return (
    <div className="grid gap-3 rounded-lg border border-line p-3 sm:col-span-2 sm:grid-cols-2" data-party-tax>
      <p className="text-xs font-semibold sm:col-span-2">{X.party.title}</p>
      <SelectField label={X.party.buyerType} value={v.buyerType} onChange={(x) => set({ buyerType: x })} options={[{ value: '', label: '—' }, ...(['natural', 'legal', 'civil-partnership', 'foreign', 'final-consumer'] as const).map((k) => ({ value: k, label: X.buyerTypes[k] }))]} />
      <IdField label={legal ? X.party.legalId : X.party.nationalId} value={v.nationalId} onChange={(x) => set({ nationalId: x })} check={(x) => (v.buyerType === 'foreign' ? null : legal ? legalIdValid(x) : idDigits(x).length === 11 ? legalIdValid(x) : nationalIdValid(x))} okLabel={X.ok} badLabel={legal ? X.issues['legal-id-checksum'] : X.issues['national-id-checksum']} copyLabel={X.copy} groups={legal ? [11] : [3, 6, 1]} />
      <IdField label={X.party.postalCode} value={v.postalCode} onChange={(x) => set({ postalCode: x })} check={(x) => postalCodeValid(x)} okLabel={X.ok} badLabel={X.issues['postal-code']} copyLabel={X.copy} groups={[5, 5]} />
      <TextField label={X.party.branch} value={v.branchCode} onChange={(x) => set({ branchCode: x })} dir="ltr" optional />
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={v.outsideSystem} onChange={(z) => set({ outsideSystem: z.target.checked })} />{X.party.outside}</label>
    </div>
  );
}
