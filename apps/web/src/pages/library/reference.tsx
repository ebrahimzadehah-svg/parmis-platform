/* RD-1 (ENGINEERING-REFERENCE-DATA.md §4.3): the library's execution reference data. The smart quantity field as a
   calculator, the steel sections of each family with their weight per metre, per 12 m piece and paint surface (computed
   by the one engine, dataset version shown), and a unit converter within one kind. No structural design values. */
import { useMemo, useState } from 'react';
import { convertUnit, kgPerMetre, paintPerMetre, sectionLabel, sectionsOf, SECTION_FAMILIES, STEEL_SECTIONS_VERSION, UNIT_CODES, unitSymbol, type SectionFamily } from '@pax/domain';
import { Panel, Segmented } from '@pax/ui';
import { fill, useT } from '@/lib/i18n';
import { QuantityField } from '@/lib/quantity-field';

export function ReferenceView() {
  const { t, fmt } = useT();
  const R = t.library.ref;
  const [family, setFamily] = useState<SectionFamily>('IPE');
  const [q, setQ] = useState('');
  const rows = useMemo(() => sectionsOf(family).filter((x) => !q.trim() || sectionLabel(family, x.size).toLowerCase().includes(q.trim().toLowerCase())), [family, q]);
  const [amt, setAmt] = useState('1'); const [from, setFrom] = useState('ft'); const [to, setTo] = useState('m');
  const conv = /^-?\d+(\.\d+)?$/.test(amt) ? convertUnit(amt, from, to) : null;
  return (
    <div className="mt-4 space-y-4" data-reference>
      <Panel title={R.calcTitle}>
        <div className="p-4"><QuantityField label={R.calcLabel} /><p className="mt-2 text-2xs text-fg-2">{R.calcHint}</p></div>
      </Panel>
      <Panel flush title={R.sectionsTitle} actions={<span className="text-2xs text-fg-2" data-reference-version>{fill(R.version, { v: fmt.num(STEEL_SECTIONS_VERSION) })}</span>}>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <Segmented ariaLabel={R.family} value={family} onChange={(v) => { setFamily(v as SectionFamily); setQ(''); }} options={SECTION_FAMILIES.map((f) => ({ value: f, label: f }))} />
          <input className="h-8 w-40 rounded-md border border-line bg-surface px-2 text-sm" placeholder={R.search} value={q} onChange={(e) => setQ(e.target.value)} aria-label={R.search} data-reference-search />
        </div>
        <div className="overflow-x-auto"><table className="mt-2 w-full text-sm">
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{R.section}</th><th>{R.dims}</th><th className="!text-end">{R.kgm}</th><th className="!text-end">{R.kg12}</th><th className="!text-end">{R.paint}</th></tr></thead>
          <tbody>{rows.map((x) => { const s = { kind: 'section' as const, family, size: x.size }; const w = kgPerMetre(s); const p = paintPerMetre(s); return (
            <tr key={x.size} className="border-t border-line [&>td]:px-3 [&>td]:py-1.5" data-reference-row={sectionLabel(family, x.size)}>
              <td className="num font-medium">{sectionLabel(family, x.size)}</td>
              <td className="num text-fg-2" dir="ltr">{family === 'L' ? `${x.h}×${x.b}×${x.tw}` : `${x.h}×${x.b}×${x.tw}/${x.tf}`}</td>
              <td className="num text-end" data-reference-kgm>{w ? fmt.dec(w) : '—'}</td>
              <td className="num text-end">{w ? fmt.dec((Number(w) * 12).toFixed(1)) : '—'}</td>
              <td className="num text-end">{p ? fmt.dec(p) : '—'}</td></tr>); })}</tbody>
        </table></div>
        <p className="px-4 py-3 text-2xs text-fg-2">{R.sectionsHint}</p>
      </Panel>
      <Panel title={R.unitsTitle}>
        <div className="flex flex-wrap items-end gap-2 p-4 text-sm" data-reference-units>
          <input className="h-9 w-28 rounded-md border border-line bg-surface px-2 num" dir="ltr" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label={R.amount} data-units-amount />
          <select className="h-9 rounded-md border border-line bg-surface px-2" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={R.from} data-units-from>{UNIT_CODES.map((u) => <option key={u} value={u}>{unitSymbol(u)}</option>)}</select>
          <span>→</span>
          <select className="h-9 rounded-md border border-line bg-surface px-2" value={to} onChange={(e) => setTo(e.target.value)} aria-label={R.to} data-units-to>{UNIT_CODES.map((u) => <option key={u} value={u}>{unitSymbol(u)}</option>)}</select>
          <span className="num font-semibold" data-units-result={conv ?? ''}>{conv === 'kind' ? R.kind : conv === 'basis' ? R.basis : conv && conv !== 'unit' && conv !== 'number' ? `= ${fmt.dec(conv)} ${unitSymbol(to)}` : ''}</span>
        </div>
      </Panel>
    </div>
  );
}
