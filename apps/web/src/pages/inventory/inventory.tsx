/* Inventory P0 (docs/research/rnd/INVENTORY-PURCHASING.md): the warehouses of the places one works in and the
   company's items; a warehouse's stock (quantity, average cost, value) and its documents; the stock card of an item;
   a stock document from draft to posted (and its reversal). The moving average, the no-negative-stock rule, the
   voucher and the rights are the server's (@pax/domain inventory.ts); the page shows what they decided. */
import { useState } from 'react';
import { ArrowLeftRight, Boxes, CheckCircle2, PackageMinus, PackagePlus, Plus, Trash2, Undo2, Warehouse as WarehouseIcon } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { ConfirmDialog, FormDialog, SelectField, TextField, errorText, useToast } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';
import { NewUnitsEditor, TakeUnitsEditor, UnitsPanel, unitQty, type NewUnit, type TakeUnit } from './units';
import { CertificatesPanel } from './trace';

type Kind = 'receipt' | 'issue' | 'transfer' | 'return-in' | 'return-supplier' | 'scrap';
const KINDS: Kind[] = ['receipt', 'issue', 'transfer', 'return-in', 'return-supplier', 'scrap'];
type WKind = 'central' | 'site' | 'transit' | 'quarantine' | 'consigned';
interface Can { view: boolean; receive: boolean; issue: boolean; count: boolean; adjust: boolean; settings: boolean }
interface Wh { id: string; legalEntityId: string; projectId: string | null; code: string; name: string; kind: WKind; status: string; version: number; can: Can }
interface Item { id: string; code: string; name: string; unit: string; group: string | null; stocked: boolean; status: string; version: number; unitTracked?: boolean; heatTraced?: boolean }
interface Places { entities: { id: string; name: string; currency: string }[]; projects: { id: string; code: string; name: string; legalEntityId: string }[]; canItems: boolean; targets?: { id: string; code: string; name: string; legalEntityId: string }[] }
interface StockRow { itemId: string; code: string; name: string; unit: string; qty: number; value: number; average: number | null }
interface DocHead { id: string; kind: Kind; number: string | null; docDate: string; state: 'draft' | 'posted' | 'cancelled'; warehouseId: string; toWarehouseId: string | null; projectId: string | null; partyName: string | null; reason: string | null; reversesId: string | null; reversedById: string | null; voucherId: string | null; version: number }
interface OpenOrder { id: string; number: string; supplierName: string; projectId: string | null; lines: { id: string; itemId: string; description: string; unit: string; unitPrice: number; left: number }[] }
interface DocLine { id: string; itemId: string; code: string; name: string; unit: string; qty: number; unitCost: number | null; value: number | null; returnedQty?: number; sourceLineId?: string | null }

const IN: ReadonlySet<Kind> = new Set(['receipt', 'return-in']);
const STATE_TONE: Record<string, Tone> = { draft: 'neutral', posted: 'success', cancelled: 'danger' };
/* INV-08: the reader's own day */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.');
const numOk = (v: string) => /^\d{1,12}(\.\d{1,6})?$/.test(clean(v)) && Number(clean(v)) > 0;

function Hero({ icon, title, sub, actions }: { icon: React.ReactNode; title: string; sub: string; actions?: React.ReactNode }) {
  return (
    <header className="relative mb-4 mt-5 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-5 pb-4 pt-5">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm">{icon}</span>
      <div className="min-w-[min(100%,14rem)] flex-1"><h1 className="text-2xl font-bold tracking-[-0.02em] text-fg">{title}</h1><p className="mt-1 text-sm text-fg-2">{sub}</p></div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/* ---------------------------------------------------------------- warehouses and items */
export function InventoryPage() {
  const { t } = useT();
  const I = t.inv;
  const [tab, setTab] = useState<'warehouses' | 'items'>('warehouses');
  const places = useResource((signal) => api<Places>('GET', '/inventory/places', { signal }), [], ['inventory']);
  const whs = useResource((signal) => api<{ items: Wh[] }>('GET', '/inventory/warehouses', { signal }), [], ['inventory']);
  const [newWh, setNewWh] = useState(false);
  const canWh = (places.data?.entities.length ?? 0) + (places.data?.projects.length ?? 0) > 0;
  return (
    <Shell crumbs={[{ label: I.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <Hero icon={<Boxes className="size-5" />} title={I.title} sub={I.sub} actions={canWh && tab === 'warehouses' ? <Button onClick={() => setNewWh(true)} data-new-warehouse><Plus className="size-4" />{I.newWarehouse}</Button> : undefined} />
        <div className="mb-3"><Segmented ariaLabel={I.title} value={tab} onChange={(v) => setTab(v as typeof tab)} options={[{ value: 'warehouses', label: I.warehouses }, { value: 'items', label: I.items }]} /></div>
        {tab === 'warehouses' ? (
          <Loaded r={whs}>{(d) => d.items.length === 0 ? (
            <Panel><EmptyState icon={<WarehouseIcon className="size-5" />} title={I.noWarehouse} hint={canWh ? I.noWarehouseHelp : I.noRight}>{canWh && <Button onClick={() => setNewWh(true)}><Plus className="size-4" />{I.newWarehouse}</Button>}</EmptyState></Panel>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-warehouses>{d.items.map((w) => (
              <a key={w.id} href={`#/inventory/w/${w.id}`} className="group rounded-2xl border border-line bg-surface p-4 transition hover:border-accent/50 hover:shadow-sm" data-warehouse={w.code}>
                <div className="flex items-center gap-2"><WarehouseIcon className="size-4 text-accent" /><span className="num text-sm font-semibold" dir="ltr">{w.code}</span><Badge tone="neutral">{I.kinds[w.kind]}</Badge></div>
                <p className="mt-2 text-base font-medium text-fg group-hover:underline">{w.name}</p>
              </a>
            ))}</div>
          )}</Loaded>
        ) : <ItemsPane canEdit={!!places.data?.canItems} />}
      </section>
      {newWh && places.data && <WarehouseDialog places={places.data} onClose={() => setNewWh(false)} />}
    </Shell>
  );
}

function WarehouseDialog({ places, onClose }: { places: Places; onClose: () => void }) {
  const { t } = useT();
  const I = t.inv;
  const [projectId, setProject] = useState('');
  const [le, setLe] = useState(places.entities[0]?.id ?? places.projects[0]?.legalEntityId ?? '');
  const [code, setCode] = useState(''); const [name, setName] = useState(''); const [kind, setKind] = useState<WKind>('central');
  const ent = projectId ? places.projects.find((p) => p.id === projectId)?.legalEntityId : le;
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={I.newWarehouse} submitLabel={I.create} canSubmit={!!ent && !!code.trim() && !!name.trim()}
      onSubmit={async () => { await api('POST', '/inventory/warehouses', { body: { legalEntityId: ent, projectId: projectId || null, code: code.trim(), name: name.trim(), kind } }); invalidate('inventory'); onClose(); }}>
      <SelectField label={I.project} value={projectId} onChange={setProject} options={[{ value: '', label: I.noProject }, ...places.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))]} />
      {!projectId && <SelectField label={I.entity} value={le} onChange={setLe} options={places.entities.map((e) => ({ value: e.id, label: e.name }))} />}
      <TextField label={I.code} value={code} onChange={setCode} dir="ltr" maxLength={40} />
      <TextField label={I.name} value={name} onChange={setName} maxLength={200} />
      <SelectField label={I.kind} value={kind} onChange={(v) => setKind(v as WKind)} options={(['central', 'site', 'transit', 'quarantine', 'consigned'] as const).map((k) => ({ value: k, label: I.kinds[k] }))} />
    </FormDialog>
  );
}

function ItemsPane({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const I = t.inv;
  const [q, setQ] = useState('');
  const r = useResource((signal) => api<{ items: Item[] }>('GET', `/inventory/items${q.trim() ? `?search=${encodeURIComponent(q.trim())}` : ''}`, { signal }), [q], ['inventory']);
  const [edit, setEdit] = useState<Item | 'new' | null>(null);
  return (
    <Panel flush title={I.items} actions={<div className="flex items-center gap-2"><input aria-label={I.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={I.search} className="h-8 w-40 rounded-lg border border-line-input bg-surface px-2 text-sm sm:w-56" />{canEdit && <Button size="sm" onClick={() => setEdit('new')} data-new-item><Plus className="size-3.5" />{I.newItem}</Button>}</div>}>
      <Loaded r={r}>{(d) => d.items.length === 0 ? <EmptyState icon={<Boxes className="size-5" />} title={I.noItem} hint={canEdit ? I.noItemHelp : I.noRight} /> : (
        <div className="overflow-x-auto"><table className="w-full text-sm" data-items>
          <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{I.code}</th><th>{I.name}</th><th>{I.unit}</th><th>{I.group}</th></tr></thead>
          <tbody>{d.items.map((x) => (
            <tr key={x.id} className={`border-t border-line [&>td]:px-3 [&>td]:py-2 ${canEdit ? 'cursor-pointer hover:bg-surface-2' : ''}`} onClick={() => canEdit && setEdit(x)} data-item={x.code}>
              <td className="num whitespace-nowrap font-medium" dir="ltr">{x.code}</td><td>{x.name}</td><td>{x.unit}</td><td className="text-fg-2">{x.group ?? '—'}</td>
            </tr>))}</tbody>
        </table></div>
      )}</Loaded>
      {edit && <ItemDialog item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Panel>
  );
}

function ItemDialog({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const { t } = useT();
  const I = t.inv;
  const [code, setCode] = useState(item?.code ?? ''); const [name, setName] = useState(item?.name ?? ''); const [unit, setUnit] = useState(item?.unit ?? ''); const [group, setGroup] = useState(item?.group ?? ''); const [byUnit, setByUnit] = useState(!!item?.unitTracked); const [byHeat, setByHeat] = useState(!!item?.heatTraced);
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={item ? I.editItem : I.newItem} submitLabel={item ? t.common.save : I.create} canSubmit={!!code.trim() && !!name.trim() && !!unit.trim()}
      onSubmit={async () => {
        const body = { code: code.trim(), name: name.trim(), unit: unit.trim(), group: group.trim() || null, unitTracked: byUnit || byHeat, heatTraced: byHeat };
        if (item) await api('PUT', `/inventory/items/${item.id}`, { body: { ...body, expectedVersion: item.version } }); else await api('POST', '/inventory/items', { body });
        invalidate('inventory'); onClose();
      }}>
      <TextField label={I.code} value={code} onChange={setCode} dir="ltr" maxLength={40} />
      <TextField label={I.name} value={name} onChange={setName} maxLength={300} />
      <TextField label={I.unit} value={unit} onChange={setUnit} maxLength={20} hint={I.unitHint} />
      <TextField label={I.group} value={group} onChange={setGroup} maxLength={60} optional />
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={byUnit} onChange={(e) => setByUnit(e.target.checked)} data-unit-tracked /><span>{I.unitTracked}<span className="block text-2xs text-fg-2">{I.unitTrackedHint}</span></span></label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={byHeat} onChange={(e) => { setByHeat(e.target.checked); if (e.target.checked) setByUnit(true); }} data-heat-traced /><span>{I.tr.heatTraced}<span className="block text-2xs text-fg-2">{I.tr.heatTracedHint}</span></span></label>
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- a warehouse */
export function WarehousePage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const stock = useResource((signal) => api<{ warehouse: Wh; currency: string; items: StockRow[]; total: number }>('GET', `/inventory/warehouses/${id}/stock`, { signal }), [id], ['inventory']);
  const docs = useResource((signal) => api<{ items: DocHead[] }>('GET', `/inventory/warehouses/${id}/documents`, { signal }), [id], ['inventory']);
  const [newDoc, setNewDoc] = useState<Kind | null>(null);
  const w = stock.data?.warehouse;
  const canIn = !!w?.can.receive; const canOut = !!w?.can.issue;
  return (
    <Shell crumbs={[{ label: I.title, path: '/inventory' }, { label: w ? `${w.code} · ${w.name}` : '…' }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <Loaded r={stock}>{(s) => (<>
          <CaseHero reference={<bdi dir="ltr">{s.warehouse.code}</bdi>} kicker={I.kinds[s.warehouse.kind]} title={s.warehouse.name}
            facts={<><HeroFact label={I.itemsInStock}>{fmt.num(s.items.length)}</HeroFact><HeroFact label={I.stockValue}>{fmt.money(s.total, s.currency)}</HeroFact></>}
            actions={<div className="flex flex-wrap gap-2">
              {canIn && <Button size="sm" onClick={() => setNewDoc('receipt')} data-new-receipt><PackagePlus className="size-3.5" />{I.kindsVerb.receipt}</Button>}
              {canOut && <Button size="sm" variant="secondary" onClick={() => setNewDoc('issue')} data-new-issue><PackageMinus className="size-3.5" />{I.kindsVerb.issue}</Button>}
              {canOut && <Button size="sm" variant="ghost" onClick={() => setNewDoc('transfer')} data-new-transfer><ArrowLeftRight className="size-3.5" />{I.kindsVerb.transfer}</Button>}
            </div>} />
          <Panel flush title={I.stock} className="mt-4">
            {s.items.length === 0 ? <EmptyState icon={<Boxes className="size-5" />} title={I.emptyStock} hint={canIn ? I.emptyStockHelp : undefined} /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm" data-stock>
                <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{I.code}</th><th>{I.name}</th><th className="!text-end">{I.qty}</th><th className="!text-end">{I.average}</th><th className="!text-end">{I.value}</th></tr></thead>
                <tbody>{s.items.map((x) => (
                  <tr key={x.itemId} className="cursor-pointer border-t border-line hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/inventory/w/${id}/card/${x.itemId}`)} data-stock-row={x.code}>
                    <td className="num whitespace-nowrap font-medium" dir="ltr"><a href={`#/inventory/w/${id}/card/${x.itemId}`} onClick={(z) => z.stopPropagation()} className="hover:underline">{x.code}</a></td>
                    <td>{x.name}</td><td className="num text-end">{fmt.qty(x.qty)} <span className="text-2xs text-fg-2">{x.unit}</span></td>
                    <td className="num text-end">{x.average === null ? '—' : fmt.qty(x.average)}</td><td className="num text-end">{fmt.num(x.value)}</td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </Panel>
          <UnitsPanel warehouseId={id} items={s.items} />
          <CertificatesPanel legalEntityId={s.warehouse.legalEntityId} />
        </>)}</Loaded>
        <Panel flush title={I.documents} className="mt-4">
          <Loaded r={docs}>{(d) => d.items.length === 0 ? <EmptyState icon={<Boxes className="size-5" />} title={I.noDocument} /> : (
            <div className="overflow-x-auto"><table className="w-full min-w-[30rem] text-sm" data-documents>
              <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{I.number}</th><th>{I.kind}</th><th>{I.date}</th><th>{I.state}</th></tr></thead>
              <tbody>{d.items.map((x) => (
                <tr key={x.id} className="cursor-pointer border-t border-line hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/inventory/d/${x.id}`)} data-document={x.number ?? 'draft'}>
                  <td className="num whitespace-nowrap font-medium" dir="ltr"><a href={`#/inventory/d/${x.id}`} onClick={(z) => z.stopPropagation()} className="hover:underline">{x.number ?? `(${I.draft})`}</a></td>
                  <td className="whitespace-nowrap">{x.reversesId ? I.reversal : I.docKinds[x.kind]}{x.toWarehouseId === id && x.kind === 'transfer' ? ` · ${I.incoming}` : ''}</td>
                  <td className="num whitespace-nowrap">{fmt.date(x.docDate)}</td>
                  <td><Badge tone={x.reversedById ? 'warning' : STATE_TONE[x.state] ?? 'neutral'}>{x.reversedById ? I.reversed : I.states[x.state]}</Badge></td>
                </tr>))}</tbody>
            </table></div>
          )}</Loaded>
        </Panel>
      </section>
      {newDoc && w && <DocumentDialog warehouse={w} kind={newDoc} onClose={() => setNewDoc(null)} />}
    </Shell>
  );
}

/* a new stock document: its kind's fields and its lines */
function DocumentDialog({ warehouse, kind: k0, onClose }: { warehouse: Wh; kind: Kind; onClose: () => void }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const items = useResource((signal) => api<{ items: Item[] }>('GET', '/inventory/items', { signal }), [], ['inventory']);
  const whs = useResource((signal) => api<{ items: Wh[] }>('GET', `/inventory/warehouses?legalEntityId=${warehouse.legalEntityId}`, { signal }), [warehouse.legalEntityId], ['inventory']);
  const places = useResource((signal) => api<Places>('GET', '/inventory/places', { signal }), [], ['inventory']);
  const [kind, setKind] = useState<Kind>(k0);
  const [docDate, setDate] = useState(today()); const [projectId, setProject] = useState(warehouse.projectId ?? ''); const [toWh, setToWh] = useState('');
  const [party, setParty] = useState(''); const [reason, setReason] = useState('');
  const [lines, setLines] = useState<{ itemId: string; qty: string; unitCost: string; newUnits: NewUnit[]; take: TakeUnit[] }[]>([{ itemId: '', qty: '', unitCost: '', newUnits: [{ serial: '', qty: '', marksStart: '' }], take: [] }]);
  /* INV-x: a line of an item kept by unit names its units, and its quantity is their sum */
  const tracked = (itemId: string) => !!(items.data?.items ?? []).find((x) => x.id === itemId)?.unitTracked;
  const lineQty = (l: (typeof lines)[number]) => (!tracked(l.itemId) ? Number(clean(l.qty)) : kind === 'receipt' ? l.newUnits.reduce((t, u) => t + unitQty(u.qty), 0) : l.take.reduce((t, u) => t + unitQty(u.qty), 0));
  const [err, setErr] = useState<string | null>(null);
  /* a receipt against an approved order: its lines with what is left, at the order's price; only the quantity is typed */
  const open = useResource((signal) => (warehouse.can.receive ? api<{ items: OpenOrder[] }>('GET', `/inventory/warehouses/${warehouse.id}/open-orders`, { signal }) : Promise.resolve({ items: [] as OpenOrder[] })), [warehouse.id], ['inventory', 'procurement']);
  const [orderId, setOrderId] = useState('');
  const order = (open.data?.items ?? []).find((o) => o.id === orderId) ?? null;
  const [oqty, setOqty] = useState<Record<string, string>>({});
  /* returns start from the receipt or issue they return (INV-05, INV-06); scrap needs the inventory manager (INV-10) */
  const allowed = KINDS.filter((x) => x !== 'return-in' && x !== 'return-supplier' && (x === 'scrap' ? warehouse.can.adjust : IN.has(x) ? warehouse.can.receive : warehouse.can.issue));
  /* INV-04: the projects one may issue to, not the warehouse set-up places */
  const projects = (places.data?.targets ?? []).filter((p) => p.legalEntityId === warehouse.legalEntityId);
  const needsProject = kind === 'issue' || kind === 'return-in';
  const linesOk = lines.every((l) => l.itemId && (tracked(l.itemId) ? lineQty(l) > 0 && (kind !== 'receipt' || l.newUnits.every((u) => u.serial.trim() && unitQty(u.qty) > 0)) : numOk(l.qty)) && (kind !== 'receipt' || /^\d{1,15}(\.\d{1,4})?$/.test(clean(l.unitCost))));
  const fromOrder = kind === 'receipt' && !!order;
  const orderLines = order ? order.lines.filter((l) => numOk(oqty[l.id] ?? '')) : [];
  const orderOk = orderLines.length > 0 && orderLines.every((l) => Number(clean(oqty[l.id]!)) <= l.left + 1e-9);
  const ok = fromOrder ? orderOk : linesOk && (!needsProject || !!projectId) && (kind !== 'transfer' || !!toWh) && (kind !== 'receipt' || !!reason.trim());
  const upd = (i: number, f: 'itemId' | 'qty' | 'unitCost', v: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [f]: v } : l)));
  const updUnits = (i: number, patch: Partial<(typeof lines)[number]>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={I.docKinds[kind]} submitLabel={I.saveDraft} canSubmit={ok}
      onSubmit={async () => {
        setErr(null);
        try {
          const body = fromOrder
            ? { warehouseId: warehouse.id, kind, docDate, orderId: order!.id, partyName: order!.supplierName, lines: orderLines.map((l) => ({ itemId: l.itemId, qty: Number(clean(oqty[l.id]!)), orderLineId: l.id })) }
            : { warehouseId: warehouse.id, kind, docDate, projectId: projectId || null, toWarehouseId: kind === 'transfer' ? toWh : null, partyName: party.trim() || null,
              reason: reason.trim() || null, lines: lines.map((l) => ({ itemId: l.itemId, qty: lineQty(l), unitCost: kind === 'receipt' ? Number(clean(l.unitCost)) : null,
                units: !tracked(l.itemId) ? null : kind === 'receipt' ? { in: l.newUnits.map((u) => ({ serial: u.serial.trim(), qty: unitQty(u.qty), marksStart: u.marksStart.trim() ? unitQty(u.marksStart) : null, countsDown: true, maker: u.maker?.trim() || null, heat: u.heat?.trim() || null })) } : { out: l.take.filter((u) => unitQty(u.qty) > 0).map((u) => ({ unitId: u.unitId, qty: unitQty(u.qty) })) } })) };
          const res = await api<{ id: string }>('POST', '/inventory/documents', { body });
          invalidate('inventory'); onClose(); navigate(`/inventory/d/${res.id}`);
        } catch (e) { setErr(errorText(t, e)); throw e; }
      }}>
      <SelectField label={I.kind} value={kind} onChange={(v) => setKind(v as Kind)} options={allowed.map((x) => ({ value: x, label: I.docKinds[x] }))} />
      <TextField label={I.date} type="date" value={docDate} onChange={setDate} dir="ltr" />
      {needsProject && <SelectField label={I.project} value={projectId} onChange={setProject} options={[{ value: '', label: '—' }, ...projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))]} />}
      {kind === 'transfer' && <SelectField label={I.toWarehouse} value={toWh} onChange={setToWh} options={[{ value: '', label: '—' }, ...(whs.data?.items ?? []).filter((w) => w.id !== warehouse.id).map((w) => ({ value: w.id, label: `${w.code} · ${w.name}` }))]} />}
      {kind === 'receipt' && (open.data?.items.length ?? 0) > 0 && <SelectField label={I.againstOrder} value={orderId} onChange={(v) => { setOrderId(v); setOqty({}); }} options={[{ value: '', label: I.noOrder }, ...(open.data?.items ?? []).map((o) => ({ value: o.id, label: `${o.number} · ${o.supplierName}` }))]} />}
      {fromOrder && <div className="grid gap-2" data-order-lines>{order!.lines.map((l) => (
        <div key={l.id} className="grid grid-cols-[1fr_7rem] items-end gap-2" data-order-line={l.description}>
          <p className="text-sm">{l.description}<span className="block text-2xs text-fg-2">{fill(I.leftOnOrder, { n: fmt.qty(l.left), u: l.unit, p: fmt.qty(l.unitPrice) })}</span></p>
          <TextField label={`${I.qty} ${l.description}`} value={oqty[l.id] ?? ''} onChange={(v) => setOqty((q) => ({ ...q, [l.id]: v }))} inputMode="numeric" dir="ltr" />
        </div>))}</div>}
      {kind === 'receipt' && !fromOrder && <>
        <TextField label={I.supplier} value={party} onChange={setParty} optional maxLength={200} />
        <TextField label={I.reasonNoOrder} value={reason} onChange={setReason} maxLength={1000} hint={I.reasonNoOrderHint} />
      </>}
      {!fromOrder && <div className="grid gap-2" data-doc-lines>
        <p className="text-xs font-medium text-fg-2">{I.lines}</p>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_6rem_auto] items-end gap-2 sm:grid-cols-[1fr_7rem_8rem_auto]" data-doc-line={i + 1}>
            <SelectField label={`${I.item} ${i + 1}`} value={l.itemId} onChange={(v) => upd(i, 'itemId', v)} options={[{ value: '', label: '—' }, ...(items.data?.items ?? []).filter((x) => x.stocked && x.status === 'active').map((x) => ({ value: x.id, label: `${x.code} · ${x.name} (${x.unit})` }))]} />
            {tracked(l.itemId) ? <TextField label={I.qty} value={fmt.qty(lineQty(l))} onChange={() => undefined} dir="ltr" disabled /> : <TextField label={I.qty} value={l.qty} onChange={(v) => upd(i, 'qty', v)} inputMode="numeric" dir="ltr" />}
            {kind === 'receipt' && <TextField label={I.unitCost} value={l.unitCost} onChange={(v) => upd(i, 'unitCost', v)} inputMode="numeric" dir="ltr" />}
            <Button size="sm" variant="ghost" aria-label={I.removeLine} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
            {tracked(l.itemId) && (kind === 'receipt'
              ? <NewUnitsEditor units={l.newUnits} onChange={(u) => updUnits(i, { newUnits: u })} unit={(items.data?.items ?? []).find((x) => x.id === l.itemId)?.unit ?? ''} heat={!!(items.data?.items ?? []).find((x) => x.id === l.itemId)?.heatTraced} />
              : kind !== 'return-in' && <TakeUnitsEditor warehouseId={warehouse.id} itemId={l.itemId} units={l.take} onChange={(u) => updUnits(i, { take: u })} unit={(items.data?.items ?? []).find((x) => x.id === l.itemId)?.unit ?? ''} />)}
          </div>
        ))}
        <div><Button size="sm" variant="ghost" onClick={() => setLines((ls) => [...ls, { itemId: '', qty: '', unitCost: '', newUnits: [{ serial: '', qty: '', marksStart: '' }], take: [] }])} data-add-line><Plus className="size-3.5" />{I.addLine}</Button></div>
      </div>}
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- the stock card of an item */
export function StockCardPage({ warehouseId, itemId }: { warehouseId: string; itemId: string }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const r = useResource((signal) => api<{ warehouse: Wh; item: Item; currency: string; moves: { id: string; kind: string; qty: number; value: number; movedOn: string; documentId: string; number: string | null; balance: { qty: number; value: number } }[] }>('GET', `/inventory/warehouses/${warehouseId}/items/${itemId}/card`, { signal }), [warehouseId, itemId], ['inventory']);
  return (
    <Shell crumbs={[{ label: I.title, path: '/inventory' }, { label: r.data ? r.data.warehouse.code : '…', path: `/inventory/w/${warehouseId}` }, { label: r.data ? r.data.item.code : '…' }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <Loaded r={r}>{(d) => (<>
          <Hero icon={<Boxes className="size-5" />} title={`${d.item.code} · ${d.item.name}`} sub={fill(I.cardSub, { wh: `${d.warehouse.code} · ${d.warehouse.name}` })} />
          <Panel flush title={I.card}>
            {d.moves.length === 0 ? <EmptyState icon={<Boxes className="size-5" />} title={I.noMoves} /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[44rem] text-sm" data-card>
                <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{I.date}</th><th>{I.number}</th><th>{I.move}</th><th className="!text-end">{I.in}</th><th className="!text-end">{I.out}</th><th className="!text-end">{I.value}</th><th className="!text-end">{I.balance}</th><th className="!text-end">{I.balanceValue}</th></tr></thead>
                <tbody>{d.moves.map((m) => {
                  const isIn = ['receipt', 'transfer-in', 'return-in', 'adjust-in', 'opening'].includes(m.kind);
                  return (
                    <tr key={m.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-move={m.kind}>
                      <td className="num whitespace-nowrap">{fmt.date(m.movedOn)}</td>
                      <td className="num whitespace-nowrap" dir="ltr"><a href={`#/inventory/d/${m.documentId}`} className="hover:underline">{m.number ?? '—'}</a></td>
                      <td>{(I.moves as Record<string, string>)[m.kind] ?? m.kind}</td>
                      <td className="num text-end text-success">{isIn ? fmt.qty(m.qty) : ''}</td><td className="num text-end text-danger">{isIn ? '' : fmt.qty(m.qty)}</td>
                      <td className="num text-end">{fmt.num(m.value)}</td><td className="num text-end font-medium">{fmt.qty(m.balance.qty)}</td><td className="num text-end">{fmt.num(m.balance.value)}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
          </Panel>
        </>)}</Loaded>
      </section>
    </Shell>
  );
}

/* ---------------------------------------------------------------- a stock document */
export function InventoryDocumentPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const toast = useToast();
  const r = useResource((signal) => api<{ document: DocHead & { lines: DocLine[] }; warehouse: Wh; currency: string }>('GET', `/inventory/documents/${id}`, { signal }), [id], ['inventory']);
  const [confirm, setConfirm] = useState<'post' | 'cancel' | null>(null);
  const [reversing, setReversing] = useState(false);
  const [returning, setReturning] = useState<'return-in' | 'return-supplier' | null>(null);
  const d = r.data?.document; const w = r.data?.warehouse;
  const may = d && w ? (IN.has(d.kind) ? w.can.receive : w.can.issue) : false;
  const total = d?.lines.reduce((s, l) => s + (l.value ?? (l.unitCost ?? 0) * l.qty), 0) ?? 0;
  return (
    <Shell crumbs={[{ label: I.title, path: '/inventory' }, { label: w ? w.code : '…', path: w ? `/inventory/w/${w.id}` : undefined }, { label: d?.number ?? I.draft }]}>
      <section className="mx-auto w-full max-w-5xl px-4 pb-10">
        <Loaded r={r}>{({ document: x, warehouse, currency }) => (<>
          <CaseHero reference={<bdi dir="ltr">{x.number ?? I.draft}</bdi>} kicker={x.reversesId ? I.reversal : I.docKinds[x.kind]} title={`${warehouse.code} · ${warehouse.name}`}
            chips={<span data-doc-state={x.reversedById ? 'reversed' : x.state}><Badge tone={x.reversedById ? 'warning' : STATE_TONE[x.state] ?? 'neutral'}>{x.reversedById ? I.reversed : I.states[x.state]}</Badge></span>}
            facts={<><HeroFact label={I.date}>{fmt.date(x.docDate)}</HeroFact><HeroFact label={I.value}>{fmt.money(total, currency)}</HeroFact>{x.voucherId && <HeroFact label={I.voucher}><a className="hover:underline" href={`#/finance/voucher/${x.voucherId}`} data-voucher-link>{I.openVoucher}</a></HeroFact>}</>}
            actions={<div className="flex flex-wrap gap-2">
              {x.state === 'draft' && may && <Button size="sm" onClick={() => setConfirm('post')} data-post><CheckCircle2 className="size-3.5" />{I.post}</Button>}
              {x.state === 'draft' && may && <Button size="sm" variant="ghost" onClick={() => setConfirm('cancel')} data-cancel-draft>{I.cancelDraft}</Button>}
              {x.state === 'posted' && !x.reversedById && !x.reversesId && x.kind === 'receipt' && warehouse.can.issue && x.lines.some((l) => l.qty > (l.returnedQty ?? 0)) && <Button size="sm" variant="secondary" onClick={() => setReturning('return-supplier')} data-return-supplier><Undo2 className="size-3.5" />{I.docKinds['return-supplier']}</Button>}
              {x.state === 'posted' && !x.reversedById && !x.reversesId && x.kind === 'issue' && warehouse.can.receive && x.lines.some((l) => l.qty > (l.returnedQty ?? 0)) && <Button size="sm" variant="secondary" onClick={() => setReturning('return-in')} data-return-in><Undo2 className="size-3.5" />{I.docKinds['return-in']}</Button>}
              {x.state === 'posted' && !x.reversedById && !x.reversesId && warehouse.can.adjust && <Button size="sm" variant="ghost" onClick={() => setReversing(true)} data-reverse><Undo2 className="size-3.5" />{I.reverse}</Button>}
            </div>} />
          {(x.reason || x.partyName) && <Panel className="mt-4"><dl className="grid gap-2 text-sm sm:grid-cols-2">{x.partyName && <div><dt className="text-2xs text-fg-2">{I.supplier}</dt><dd>{x.partyName}</dd></div>}{x.reason && <div><dt className="text-2xs text-fg-2">{x.reversesId ? I.reverseReason : I.reasonNoOrder}</dt><dd>{x.reason}</dd></div>}</dl></Panel>}
          <Panel flush title={I.lines} className="mt-4">
            <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm" data-lines>
              <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{I.code}</th><th>{I.name}</th><th className="!text-end">{I.qty}</th><th className="!text-end">{I.unitCost}</th><th className="!text-end">{I.value}</th></tr></thead>
              <tbody>{x.lines.map((l) => (
                <tr key={l.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-line={l.code}>
                  <td className="num whitespace-nowrap font-medium" dir="ltr">{l.code}</td><td>{l.name}</td><td className="num text-end">{fmt.qty(l.qty)} <span className="text-2xs text-fg-2">{l.unit}</span></td>
                  <td className="num text-end">{l.unitCost === null ? (l.value !== null ? fmt.qty(l.value / l.qty) : '—') : fmt.qty(l.unitCost)}</td><td className="num text-end">{l.value === null ? (x.state === 'draft' && !IN.has(x.kind) ? <span className="text-2xs text-fg-2">{I.valuedOnPost}</span> : '—') : fmt.num(l.value)}</td>
                </tr>))}</tbody>
            </table></div>
          </Panel>
        </>)}</Loaded>
      </section>
      {d && <ConfirmDialog open={confirm === 'post'} onOpenChange={(o) => !o && setConfirm(null)} title={I.postTitle} body={I.postBody} confirmLabel={I.post}
        onConfirm={async () => { const res = await api<{ number: string }>('POST', `/inventory/documents/${id}/post`, { body: { expectedVersion: d.version } }); invalidate('inventory'); toast(fill(I.posted, { n: res.number }), 'success'); }} />}
      {d && <ConfirmDialog open={confirm === 'cancel'} onOpenChange={(o) => !o && setConfirm(null)} title={I.cancelDraft} body={I.cancelBody} confirmLabel={I.cancelDraft} danger
        onConfirm={async () => { await api('POST', `/inventory/documents/${id}/cancel`, { body: { expectedVersion: d.version } }); invalidate('inventory'); }} />}
      {d && reversing && <ReverseDialog id={id} version={d.version} onClose={() => setReversing(false)} />}
      {d && returning && <ReturnDialog source={d} kind={returning} onClose={() => setReturning(null)} />}
    </Shell>
  );
}

/* a return names the lines it returns and comes at their cost (INV-05, INV-06): only the quantity is chosen */
function ReturnDialog({ source, kind, onClose }: { source: DocHead & { lines: DocLine[] }; kind: 'return-in' | 'return-supplier'; onClose: () => void }) {
  const { t, fmt } = useT();
  const I = t.inv;
  const open = source.lines.filter((l) => l.qty > (l.returnedQty ?? 0));
  const [qty, setQty] = useState<Record<string, string>>(Object.fromEntries(open.map((l) => [l.id, ''])));
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const chosen = open.filter((l) => numOk(qty[l.id] ?? ''));
  const ok = chosen.length > 0 && chosen.every((l) => Number(clean(qty[l.id]!)) <= l.qty - (l.returnedQty ?? 0) + 1e-9);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={I.docKinds[kind]} description={fill(I.returnHelp, { n: source.number ?? '' })} submitLabel={I.saveDraft} canSubmit={ok}
      onSubmit={async () => {
        setErr(null);
        try {
          const res = await api<{ id: string }>('POST', '/inventory/documents', { body: { warehouseId: source.warehouseId, kind, docDate: today(), projectId: kind === 'return-in' ? source.projectId : null, partyName: source.partyName, reason: reason.trim() || null,
            lines: chosen.map((l) => ({ itemId: l.itemId, qty: Number(clean(qty[l.id]!)), sourceLineId: l.id })) } });
          invalidate('inventory'); onClose(); navigate(`/inventory/d/${res.id}`);
        } catch (e) { setErr(errorText(t, e)); throw e; }
      }}>
      <div className="grid gap-2" data-return-lines>{open.map((l) => (
        <div key={l.id} className="grid grid-cols-[1fr_7rem] items-end gap-2" data-return-line={l.code}>
          <p className="text-sm"><span className="num font-medium" dir="ltr">{l.code}</span> · {l.name}<span className="block text-2xs text-fg-2">{fill(I.returnable, { n: fmt.qty(l.qty - (l.returnedQty ?? 0)), u: l.unit })}</span></p>
          <TextField label={`${I.qty} ${l.code}`} value={qty[l.id] ?? ''} onChange={(v) => setQty((q) => ({ ...q, [l.id]: v }))} inputMode="numeric" dir="ltr" />
        </div>))}</div>
      <TextField label={I.returnReason} value={reason} onChange={setReason} optional maxLength={1000} />
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
    </FormDialog>
  );
}

function ReverseDialog({ id, version, onClose }: { id: string; version: number; onClose: () => void }) {
  const { t } = useT();
  const I = t.inv;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={I.reverse} description={I.reverseHelp} submitLabel={I.reverse} canSubmit={reason.trim().length >= 5}
      onSubmit={async () => { const res = await api<{ id: string }>('POST', `/inventory/documents/${id}/reverse`, { body: { reason: reason.trim(), expectedVersion: version } }); invalidate('inventory'); onClose(); navigate(`/inventory/d/${res.id}`); }}>
      <TextField label={I.reverseReason} value={reason} onChange={setReason} maxLength={1000} />
    </FormDialog>
  );
}
