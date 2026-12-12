/* The draft of the Iranian performance declaration (Article 110), step F-7d (ADR-077): for a fiscal year, filled from
   the books (bank accounts, Table 10 per project, Tables 12, 14 and 16), with its warnings, each line traceable to its
   accounts; the accountant adjusts a figure with its reason, the chief accountant maps a line to other accounts and
   makes the draft final (or reopens it with a reason); an Excel file in the form's order. PAX does not send it. */
import { useState } from 'react';
import { FileSpreadsheet, Landmark } from 'lucide-react';
import { Badge, Button, EmptyState, Panel } from '@pax/ui';
import { writeXlsx } from '@pax/domain';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { FormDialog, TextField, errorText, useToast } from '@/lib/ui';
import { Loaded } from '../common';

type Measure = 'movement' | 'opening' | 'closing';
interface Line { key: string; label: string; kind: 'sum' | 'formula' | 'manual' | 'heading' | 'ref' | 'percent'; total: boolean; unit: 'amount' | 'percent'; values: Record<string, string>; computed: Record<string, string>; accounts: string[]; adjusted: boolean; prefixes: string[] | null; mapped: boolean }
interface Table { key: string; title: string; measures: Measure[]; lines: Line[]; uncovered: { account: string; name: string | null }[] }
interface Return { form: string; year: number; state: 'draft' | 'final'; version: number; book: { currency: string; decimals: number }; banks: { code: string; name: string; bank: string | null; iban: string | null; opening: string; debit: string; credit: string; closing: string }[]; t10: { project: string; name: string; income: string; advances: string }[]; tables: Table[]; booksResult: string; warnings: { code: string; detail: string }[]; adjustments: { key: string; value: string; reason: string; by: string; at: string }[]; can: { write: boolean; finalize: boolean; reopen: boolean; mapping: boolean } }

export function TaxReturnView({ e }: { e: { id: string; book: { standard: 'ir' | 'fr' } | null } }) {
  const { t } = useT();
  const X = t.taxReturn;
  const years = useResource((signal) => api<{ items: { id: string; year: number }[] }>('GET', `/finance/entities/${e.id}/years`, { signal }), [e.id], ['finance']);
  const [yearId, setYearId] = useState<string | null>(null);
  if (e.book?.standard !== 'ir') return <Panel title={X.title}><EmptyState title={X.onlyIran} /></Panel>;
  return (
    <Loaded r={years}>{(ys) => {
      const y = yearId ?? ys.items[0]?.id ?? null;
      return y ? <ReturnOf le={e.id} yearId={y} years={ys.items} onYear={setYearId} /> : <Panel title={X.title}><EmptyState title={X.noYear} /></Panel>;
    }}</Loaded>
  );
}

function ReturnOf({ le, yearId, years, onYear }: { le: string; yearId: string; years: { id: string; year: number }[]; onYear: (id: string) => void }) {
  const { t, fmt } = useT();
  const X = t.taxReturn;
  const toast = useToast();
  const r = useResource((signal) => api<Return>('GET', `/finance/entities/${le}/tax-returns/${yearId}`, { signal }), [le, yearId], ['finance']);
  const [editing, setEditing] = useState<{ table: Table; line: Line; measure: Measure } | null>(null);
  const [mapping, setMapping] = useState<{ table: Table; line: Line } | null>(null);
  const [reopening, setReopening] = useState(false);
  const n = (v: string | undefined) => (v === undefined ? '—' : fmt.num(Number(v)));
  const exportXlsx = (d: Return) => {
    const sheets = [
      { name: X.banks, rows: [[X.bankName, X.iban, X.opening, X.debit, X.credit, X.closing], ...d.banks.map((b) => [`${b.bank ?? ''} ${b.name}`.trim(), b.iban ?? '', Number(b.opening), Number(b.debit), Number(b.credit), Number(b.closing)])] },
      { name: X.t10, rows: [[X.project, X.income, X.advances], ...d.t10.map((p) => [`${p.project} · ${p.name}`, Number(p.income), Number(p.advances)])] },
      ...d.tables.map((tb) => ({ name: tb.title.slice(0, 31), rows: [[X.line, ...tb.measures.map((m) => X.measures[m])], ...tb.lines.map((l) => [l.label, ...tb.measures.map((m) => (l.kind === 'heading' ? null : Number(l.values[m] ?? 0)))])] })),
    ];
    const blob = new Blob([writeXlsx(sheets.map((s) => ({ ...s, rtl: true, widths: [48, 18, 18, 18, 18, 18] }))) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `declaration-${d.year}-${d.state}.xlsx`; a.click(); URL.revokeObjectURL(a.href);
  };
  const act = async (fn: () => Promise<unknown>, done: string) => { try { await fn(); invalidate('finance'); toast(done); } catch (z) { const m = errorText(t, z); if (m) toast(m, 'danger'); } };
  return (
    <Loaded r={r}>{(d) => (
      <div className="grid gap-4" data-tax-return={d.state}>
        <Panel title={fill(X.titleYear, { y: fmt.num(d.year) })} icon={<Landmark className="size-4" />} actions={<div className="flex flex-wrap items-center gap-2">
          <select aria-label={X.year} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm" value={yearId} onChange={(x) => onYear(x.target.value)}>{years.map((y) => <option key={y.id} value={y.id}>{fmt.num(y.year)}</option>)}</select>
          <Badge tone={d.state === 'final' ? 'success' : 'info'}>{X.states[d.state]}</Badge>
          <Button size="sm" variant="secondary" onClick={() => exportXlsx(d)} data-export-xlsx><FileSpreadsheet className="size-3.5" />{X.excel}</Button>
          {d.state === 'draft' && d.can.finalize && <Button size="sm" variant="primary" onClick={() => void act(() => api('POST', `/finance/entities/${le}/tax-returns/${yearId}/finalize`, { body: { expectedVersion: d.version } }), X.finalized)} data-finalize>{X.finalize}</Button>}
          {d.state === 'final' && d.can.reopen && <Button size="sm" variant="secondary" onClick={() => setReopening(true)} data-reopen>{X.reopen}</Button>}
        </div>}>
          <p className="text-xs text-fg-2">{X.hint}</p>
          {d.warnings.length > 0 && <ul className="mt-2 list-disc space-y-0.5 rounded-lg bg-warning-soft px-6 py-2 text-xs text-warning" data-warnings>{d.warnings.map((w, i) => <li key={i} data-warning={w.code}>{(X.warnings as Record<string, string>)[w.code] ?? w.code}: <span dir="ltr">{w.detail}</span></li>)}</ul>}
          {d.adjustments.length > 0 && <div className="mt-2 text-xs" data-adjustments><b>{X.adjustments}</b><ul className="mt-1 space-y-0.5">{d.adjustments.map((a) => <li key={a.key}><span dir="ltr">{a.key}</span> → {n(a.value)}{fmt.sep}{a.reason}</li>)}</ul></div>}
        </Panel>
        <Panel flush title={X.banks}>
          {d.banks.length === 0 ? <EmptyState title={X.noBanks} /> : (
            <table className="w-full text-sm" data-banks><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{X.bankName}</th><th>{X.iban}</th><th>{X.opening}</th><th>{X.debit}</th><th>{X.credit}</th><th>{X.closing}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.banks.map((b) => <tr key={b.code} className="[&>td]:px-3 [&>td]:py-1.5"><td>{b.bank ?? ''} {b.name}</td><td className="num text-xs" dir="ltr">{b.iban ?? '—'}</td><td className="num">{n(b.opening)}</td><td className="num">{n(b.debit)}</td><td className="num">{n(b.credit)}</td><td className="num">{n(b.closing)}</td></tr>)}</tbody></table>
          )}
        </Panel>
        <Panel flush title={X.t10}>
          <p className="border-b border-line px-4 py-1.5 text-xs text-fg-2">{X.t10Hint}</p>
          {d.t10.length === 0 ? <EmptyState title={X.noProjects} /> : (
            <table className="w-full text-sm" data-t10><thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{X.project}</th><th>{X.income}</th><th>{X.advances}</th></tr></thead>
              <tbody className="divide-y divide-line">{d.t10.map((p) => <tr key={p.project} className="[&>td]:px-3 [&>td]:py-1.5" data-t10-row={p.project}><td>{p.project} · {p.name}</td><td className="num">{n(p.income)}</td><td className="num">{n(p.advances)}</td></tr>)}</tbody></table>
          )}
        </Panel>
        {d.tables.map((tb) => (
          <Panel flush key={tb.key} title={tb.title}>
            <table className="w-full text-sm" data-form-table={tb.key}>
              <thead className="bg-surface-2 text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-1.5 [&>th]:text-start [&>th]:font-medium"><th>{X.line}</th>{tb.measures.map((m) => <th key={m}>{X.measures[m]}</th>)}<th /></tr></thead>
              <tbody className="divide-y divide-line">{tb.lines.map((l) => (
                <tr key={l.key} className={`[&>td]:px-3 [&>td]:py-1.5 ${l.kind === 'heading' ? 'bg-surface-2 font-medium' : l.total ? 'font-medium' : ''}`} data-form-line={`${tb.key}.${l.key}`}>
                  <td>{l.label}{l.adjusted && <> <Badge tone="warning">{X.adjusted}</Badge></>}{l.accounts.length > 0 && <span className="block text-2xs text-fg-3" dir="ltr">{l.accounts.join(' · ')}</span>}</td>
                  {tb.measures.map((m) => <td key={m} className="num" data-value={m}>{l.kind === 'heading' ? '' : l.unit === 'percent' ? fill(X.pct, { n: fmt.qty(Number(l.values[m] ?? 0)) }) : n(l.values[m])}</td>)}
                  <td className="whitespace-nowrap text-end">
                    {d.state === 'draft' && d.can.write && (l.kind === 'sum' || l.kind === 'manual') && tb.measures.map((m) => <Button key={m} size="sm" variant="ghost" onClick={() => setEditing({ table: tb, line: l, measure: m })} data-adjust={m}>{tb.measures.length > 1 ? `${X.adjust} · ${X.measures[m]}` : X.adjust}</Button>)}
                    {d.state === 'draft' && d.can.mapping && l.kind === 'sum' && <Button size="sm" variant="ghost" onClick={() => setMapping({ table: tb, line: l })} data-map>{X.map}</Button>}
                  </td>
                </tr>))}</tbody>
            </table>
            {tb.uncovered.length > 0 && <p className="border-t border-line px-4 py-2 text-xs text-warning" data-uncovered={tb.key}>{X.uncovered}: <span dir="ltr">{tb.uncovered.map((u) => u.account).join(' · ')}</span></p>}
          </Panel>
        ))}
        {editing && <AdjustDialog le={le} yearId={yearId} version={d.version} x={editing} onClose={() => setEditing(null)} />}
        {mapping && <MappingDialog le={le} x={mapping} onClose={() => setMapping(null)} />}
        {reopening && <ReopenDialog le={le} yearId={yearId} version={d.version} onClose={() => setReopening(false)} />}
      </div>
    )}</Loaded>
  );
}

function AdjustDialog({ le, yearId, version, x, onClose }: { le: string; yearId: string; version: number; x: { table: Table; line: Line; measure: Measure }; onClose: () => void }) {
  const { t, fmt } = useT();
  const X = t.taxReturn;
  const [value, setValue] = useState(x.line.values[x.measure] ?? '0'); const [reason, setReason] = useState('');
  const clean = value.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
  const ok = /^-?\d+(\.\d+)?$/.test(clean) && reason.trim().length >= 5 && (x.line.unit !== 'percent' || (Number(clean) >= 0 && Number(clean) <= 100));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${X.adjust} · ${x.line.label}`} description={fill(X.adjustHelp, { c: fmt.num(Number(x.line.computed[x.measure] ?? 0)) })} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('PUT', `/finance/entities/${le}/tax-returns/${yearId}/adjustments`, { body: { table: x.table.key, line: x.line.key, measure: x.measure, value: clean, reason: reason.trim(), expectedVersion: version } }); invalidate('finance'); onClose(); }}>
      <TextField label={X.value} value={value} onChange={setValue} inputMode="numeric" dir="ltr" />
      <TextField label={X.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}

function MappingDialog({ le, x, onClose }: { le: string; x: { table: Table; line: Line }; onClose: () => void }) {
  const { t } = useT();
  const X = t.taxReturn;
  const [text, setText] = useState((x.line.prefixes ?? []).join(' '));
  const list = text.split(/[\s,،]+/).filter(Boolean);
  const ok = list.every((p) => /^\d{1,20}$/.test(p));
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={`${X.map} · ${x.line.label}`} description={X.mapHelp} submitLabel={t.common.save} canSubmit={ok}
      onSubmit={async () => { await api('PUT', `/finance/entities/${le}/report-mappings`, { body: { table: x.table.key, line: x.line.key, prefixes: list } }); invalidate('finance'); onClose(); }}>
      <TextField label={X.prefixes} value={text} onChange={setText} dir="ltr" />
    </FormDialog>
  );
}

function ReopenDialog({ le, yearId, version, onClose }: { le: string; yearId: string; version: number; onClose: () => void }) {
  const { t } = useT();
  const X = t.taxReturn;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={X.reopen} description={X.reopenHelp} submitLabel={X.reopen} canSubmit={reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', `/finance/entities/${le}/tax-returns/${yearId}/reopen`, { body: { reason: reason.trim(), expectedVersion: version } }); invalidate('finance'); onClose(); }}>
      <TextField label={X.reason} value={reason} onChange={setReason} />
    </FormDialog>
  );
}
