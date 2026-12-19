/* Inventory INV-x (docs/research/rnd/WORK-FRONTS.md §6.2): items kept unit by unit (a cable drum). A warehouse lists its
   units with their length left, reserved and free; a unit's page shows its moves (its length comes only from them, E8),
   its reservations (released here) and a QR label to stick on the drum; a document line of such an item names its units:
   new drums on a receipt, the drums it takes from otherwise. The server decides every rule (@pax/domain inventory-units). */

import { Cylinder, Plus, Printer, Trash2 } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, Panel } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { PrintDocument } from '@/lib/print';
import { QrCode } from '@/lib/qr';
import { TextField, useToast, errorText } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { CutCard, QualityBadge, UnitTrace, type CutInfo, type TraceDetail, type TraceFields } from './trace';
import { useState } from 'react';

export interface UnitRow { id: string; itemId: string; warehouseId: string; serial: string; nominal: number; left: number; reserved: number; free: number; marksStart: number | null; countsDown: boolean; maker: string | null; batch: string | null; status: string; quality?: TraceFields['quality']; heat?: TraceFields['heat']; heatId?: string | null }
interface UnitDetail extends Omit<TraceDetail, 'unit' | 'item' | 'can'> { unit: UnitRow & TraceFields; item: { id: string; code: string; name: string; unit: string; heatTraced?: boolean }; warehouse: { id: string; code: string; name: string }; reservations: { id: string; qty: number; owner: { module: string; type: string; id: string; ref: string | null }; note: string | null }[]; moves: { qty: number; left: number; on: string; kind: string; number: string | null; documentId: string | null }[]; can: { reserve: boolean; cut: boolean; quality: boolean }; cut?: CutInfo | null }
export interface NewUnit { serial: string; qty: string; marksStart: string; maker?: string; heat?: string }
export interface TakeUnit { unitId: string; qty: string }

const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.');
export const unitQty = (v: string) => (/^\d{1,12}(\.\d{1,6})?$/.test(clean(v)) ? Number(clean(v)) : 0);

/* the units of a warehouse, by item */
export function UnitsPanel({ warehouseId, items }: { warehouseId: string; items: { itemId: string; code: string; name: string; unit: string }[] }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const r = useResource((signal) => api<{ items: UnitRow[] }>('GET', `/inventory/units?warehouseId=${warehouseId}`, { signal }), [warehouseId], ['inventory']);
  if (!r.data?.items.length) return null;
  const name = new Map(items.map((x) => [x.itemId, x]));
  /* AUD-RD #20: the heat and quality state of pieces kept by heat */
  const traced = r.data.items.some((u) => u.heatId || (u.quality && u.quality !== 'released'));
  return (
    <Panel flush title={I.units} className="mt-4">
      <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm" data-units>
        <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{I.serial}</th><th>{I.item}</th><th className="!text-end">{I.left}</th><th className="!text-end">{I.reserved}</th><th className="!text-end">{I.free}</th>{traced && <><th>{t.inv.tr.heat}</th><th>{t.inv.tr.quality}</th></>}</tr></thead>
        <tbody>{r.data.items.map((u) => { const it = name.get(u.itemId); return (
          <tr key={u.id} className="cursor-pointer border-t border-line hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/inventory/u/${u.id}`)} data-unit={u.serial}>
            <td className="num whitespace-nowrap font-medium" dir="ltr"><a href={`#/inventory/u/${u.id}`} onClick={(z) => z.stopPropagation()} className="hover:underline">{u.serial}</a></td>
            <td>{it ? `${it.code} · ${it.name}` : ''}</td>
            <td className="num text-end">{fmt.qty(u.left)} <span className="text-2xs text-fg-2">{it?.unit}</span></td>
            <td className="num text-end">{u.reserved ? fmt.qty(u.reserved) : '—'}</td>
            <td className="num text-end font-medium" data-unit-free={u.free}>{fmt.qty(u.free)}</td>
            {traced && <><td className="num whitespace-nowrap text-xs" dir="ltr">{u.heat?.heatNo ?? '—'}</td><td>{u.quality && <QualityBadge q={u.quality} />}</td></>}
          </tr>); })}</tbody>
      </table></div>
    </Panel>
  );
}

/* one unit: its length, moves, reservations and the QR label */
export function InventoryUnitPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const toast = useToast();
  const r = useResource((signal) => api<UnitDetail>('GET', `/inventory/units/${id}`, { signal }), [id], ['inventory']);
  const url = `${window.location.origin}${window.location.pathname}#/inventory/u/${id}`;
  /* AUD-RD #20: one printed document at a time: the unit's label or, for a cut piece, its cut card */
  const [printing, setPrinting] = useState<'label' | 'card'>('label');
  const print = (m: 'label' | 'card') => { setPrinting(m); window.setTimeout(() => window.print(), 50); };
  return (
    <Shell crumbs={[{ label: I.title, path: '/inventory' }, { label: r.data ? `${r.data.warehouse.code} · ${r.data.warehouse.name}` : '…', path: r.data ? `/inventory/w/${r.data.warehouse.id}` : undefined }, { label: r.data?.unit.serial ?? '…' }]}>
      <section className="mx-auto w-full max-w-5xl px-4 pb-10">
        <Loaded r={r}>{(d) => (<>
          <CaseHero reference={<bdi dir="ltr">{d.unit.serial}</bdi>} kicker={`${d.item.code} · ${d.item.name}`} title={fill(I.unitTitle, { s: d.unit.serial })}
            chips={<><Badge tone={d.unit.status === 'active' ? 'success' : 'neutral'}>{(I.unitStates as Record<string, string>)[d.unit.status] ?? (I.tr.physical as Record<string, string>)[d.unit.status] ?? d.unit.status}</Badge>{(d.item.heatTraced || d.unit.heatId) && <QualityBadge q={d.unit.quality} />}</>}
            facts={<><HeroFact label={I.left}><span data-unit-left={d.unit.left}>{fmt.qty(d.unit.left)} {d.item.unit}</span></HeroFact><HeroFact label={I.reserved}>{fmt.qty(d.unit.reserved)}</HeroFact><HeroFact label={I.free}>{fmt.qty(d.unit.free)}</HeroFact><HeroFact label={I.nominal}>{fmt.qty(d.unit.nominal)}</HeroFact></>}
            actions={<div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => print('label')} data-print-label><Printer className="size-3.5" />{I.printLabel}</Button>
              {d.cut && <Button size="sm" variant="ghost" onClick={() => print('card')} data-print-cut-card><Printer className="size-3.5" />{I.tr.printCutCard}</Button>}
            </div>} />
          <p className="mt-2 text-xs text-fg-2">{I.leftFromMoves}{d.unit.marksStart !== null ? ` · ${fill(I.marksStartIs, { m: fmt.qty(d.unit.marksStart), d: d.unit.countsDown ? I.countsDown : I.countsUp })}` : ''}</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel flush title={I.unitMoves}>
              <ul className="divide-y divide-line text-sm" data-unit-moves>{d.moves.map((m, i) => (
                <li key={i} className="flex items-center justify-between gap-2 px-4 py-2">
                  {m.documentId ? <a href={`#/inventory/d/${m.documentId}`} className="hover:underline"><bdi dir="ltr">{m.number ?? '—'}</bdi> · {(I.docKinds as Record<string, string>)[m.kind] ?? m.kind} · {fmt.date(m.on)}</a> : <span>{I.tr.cutMove} · {fmt.date(m.on)}</span>}
                  <span className="num whitespace-nowrap"><span className={m.qty < 0 ? 'text-danger' : 'text-success'}>{m.qty > 0 ? '+' : ''}{fmt.qty(m.qty)}</span> → {fmt.qty(m.left)}</span>
                </li>))}</ul>
            </Panel>
            <Panel flush title={I.reservations}>
              {d.reservations.length === 0 ? <EmptyState icon={<Cylinder className="size-5" />} title={I.noReservation} /> : (
                <ul className="divide-y divide-line text-sm" data-reservations>{d.reservations.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-2 px-4 py-2" data-reservation={x.owner.ref ?? x.owner.id}>
                    <span>{x.owner.ref ? <bdi dir="ltr">{x.owner.ref}</bdi> : x.owner.type} · <span className="num">{fmt.qty(x.qty)}</span></span>
                    {d.can.reserve && <Button size="sm" variant="ghost" onClick={async () => { try { await api('POST', `/inventory/reservations/${x.id}/release`); invalidate('inventory'); toast(I.released); } catch (e) { toast(errorText(t, e), 'danger'); } }} data-release-reservation>{I.release}</Button>}
                  </li>))}</ul>)}
            </Panel>
          </div>
          <UnitTrace d={d as unknown as TraceDetail} />
          {printing === 'card' && d.cut && <CutCard d={d as unknown as TraceDetail} cut={d.cut} item={d.item} warehouse={`${d.warehouse.code} · ${d.warehouse.name}`} />}
          {printing === 'label' && <PrintDocument title={I.labelTitle} subtitle={`${d.item.code} · ${d.item.name}`} reference={d.unit.serial} meta={[{ label: I.serial, value: d.unit.serial, ltr: true }, { label: I.nominal, value: `${fmt.qty(d.unit.nominal)} ${d.item.unit}` }, { label: I.maker, value: d.unit.maker }, { label: I.batch, value: d.unit.batch, ltr: true }, ...(d.unit.heat ? [{ label: I.tr.heat, value: d.unit.heat.heatNo, ltr: true }] : [])]}>
            <div className="flex items-center gap-6" data-label><QrCode value={url} size={160} label={I.scanUnit} /><div className="text-[22px] font-bold" dir="ltr">{d.unit.serial}</div></div>
          </PrintDocument>}
        </>)}</Loaded>
      </section>
    </Shell>
  );
}

/* a receipt line of an item kept by unit: its new units (number, length, printed start mark); the line's quantity is their sum */
export function NewUnitsEditor({ units, onChange, unit, heat }: { units: NewUnit[]; onChange: (u: NewUnit[]) => void; unit: string; heat?: boolean }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const upd = (i: number, f: keyof NewUnit, v: string) => onChange(units.map((u, j) => (j === i ? { ...u, [f]: v } : u)));
  const sum = units.reduce((s, u) => s + unitQty(u.qty), 0);
  return (
    <div className="col-span-full grid gap-2 rounded-lg border border-line p-2" data-new-units>
      <p className="text-2xs text-fg-2">{fill(I.newUnitsHelp, { n: fmt.qty(sum), u: unit })}{heat ? ` ${I.tr.receiptHelp}` : ''}</p>
      {units.map((u, i) => (
        <div key={i} className="grid grid-cols-[1fr_6rem_6rem_auto] items-end gap-2" data-new-unit={i + 1}>
          <TextField label={`${I.serial} ${i + 1}`} value={u.serial} onChange={(v) => upd(i, 'serial', v)} dir="ltr" maxLength={60} />
          <TextField label={I.length} value={u.qty} onChange={(v) => upd(i, 'qty', v)} inputMode="numeric" dir="ltr" />
          <TextField label={I.marksStart} value={u.marksStart} onChange={(v) => upd(i, 'marksStart', v)} inputMode="numeric" dir="ltr" optional />
          <Button size="sm" variant="ghost" aria-label={I.removeLine} disabled={units.length === 1} onClick={() => onChange(units.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
          {heat && <div className="col-span-full grid grid-cols-2 gap-2" data-unit-heat={i + 1}>
            <TextField label={I.tr.maker} value={u.maker ?? ''} onChange={(v) => upd(i, 'maker', v)} maxLength={120} hint={I.tr.makerHint} />
            <TextField label={I.tr.heat} value={u.heat ?? ''} onChange={(v) => upd(i, 'heat', v)} dir="ltr" maxLength={60} />
          </div>}
        </div>))}
      <div><Button size="sm" variant="ghost" onClick={() => onChange([...units, { serial: '', qty: '', marksStart: '' }])} data-add-unit><Plus className="size-3.5" />{I.addUnit}</Button></div>
    </div>
  );
}

/* a line taking stock of an item kept by unit: how much from which units (their free length shown) */
export function TakeUnitsEditor({ warehouseId, itemId, units, onChange, unit }: { warehouseId: string; itemId: string; units: TakeUnit[]; onChange: (u: TakeUnit[]) => void; unit: string }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const r = useResource((signal) => api<{ items: UnitRow[] }>('GET', `/inventory/units?warehouseId=${warehouseId}&itemId=${itemId}`, { signal }), [warehouseId, itemId], ['inventory']);
  const q = new Map(units.map((u) => [u.unitId, u.qty]));
  const set = (id: string, v: string) => onChange([...(r.data?.items ?? []).filter((u) => (u.id === id ? v : q.get(u.id))).map((u) => ({ unitId: u.id, qty: u.id === id ? v : q.get(u.id)! }))]);
  return (
    <div className="col-span-full grid gap-1 rounded-lg border border-line p-2" data-take-units>
      <p className="text-2xs text-fg-2">{I.takeUnitsHelp}</p>
      {(r.data?.items ?? []).length === 0 ? <p className="text-xs text-warning">{I.noUnits}</p> : (r.data?.items ?? []).map((u) => (
        <div key={u.id} className="grid grid-cols-[1fr_7rem] items-end gap-2" data-take-unit={u.serial}>
          <p className="text-sm"><bdi dir="ltr">{u.serial}</bdi><span className="block text-2xs text-fg-2">{fill(I.freeOf, { f: fmt.qty(u.free), l: fmt.qty(u.left), u: unit })}</span></p>
          <TextField label={`${I.take} ${u.serial}`} value={q.get(u.id) ?? ''} onChange={(v) => set(u.id, v)} inputMode="numeric" dir="ltr" optional />
        </div>))}
    </div>
  );
}
