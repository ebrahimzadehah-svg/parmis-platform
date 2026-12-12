/* Procurement P0 (docs/research/rnd/INVENTORY-PURCHASING.md, P-02 and P-04): purchase requisitions and purchase orders.
   A requisition is asked, then approved by someone else; an order is prepared by the buyer, approved on the company's
   route, then locked; a change is a revision approved again. What was received comes from inventory's receipts. The
   rules and rights are the server's; the page shows what they allow. */
import { useState } from 'react';
import { CheckCircle2, ClipboardList, FilePlus2, PencilLine, Plus, Send, ShoppingCart, Trash2, Undo2, XCircle } from 'lucide-react';
import { Badge, Button, CaseHero, EmptyState, HeroFact, Panel, Segmented, type Tone } from '@pax/ui';
import { api } from '@/lib/api';
import { invalidate, useResource } from '@/lib/data';
import { fill, useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';
import { FormDialog, SelectField, TextField, errorText } from '@/lib/ui';
import { Shell } from '@/shell/shell';
import { Loaded } from '../common';

interface Place { id: string; name: string; currency: string }
interface Proj { id: string; code: string; name: string; legalEntityId: string }
interface Places { request: { entities: Place[]; projects: Proj[] }; buy: { entities: Place[]; projects: Proj[] } }
interface Item { id: string; code: string; name: string; unit: string; stocked: boolean; status: string }
interface ReqHead { id: string; legalEntityId: string; projectId: string | null; number: string | null; state: string; neededOn: string | null; note: string | null; decisionNote: string | null; version: number }
interface ReqLine { id: string; itemId: string | null; description: string; unit: string; qty: number; orderedQty: number }
interface OrderHead { id: string; legalEntityId: string; projectId: string | null; number: string | null; revision: number; state: string; supplierCode: string; supplierName: string | null; currency: string; deliveryOn: string | null; total: number; requestId: string | null; revisionReason: string | null; version: number }
interface OrderLine { id: string; itemId: string | null; description: string; unit: string; qty: number; unitPrice: number; receivedQty: number; toReceive: number; state: string; requisitionLineId: string | null }

const TONE: Record<string, Tone> = { draft: 'neutral', submitted: 'warning', 'in-approval': 'warning', approved: 'success', rejected: 'danger', returned: 'danger', cancelled: 'neutral', closed: 'success' };
const clean = (v: string) => v.replace(/[,٬\s]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace('٫', '.');
const pos = (v: string) => /^\d{1,12}(\.\d{1,6})?$/.test(clean(v)) && Number(clean(v)) > 0;
const nonneg = (v: string) => /^\d{1,15}(\.\d{1,4})?$/.test(clean(v));

function Hero({ title, sub, actions }: { title: string; sub: string; actions?: React.ReactNode }) {
  return (
    <header className="relative mb-4 mt-5 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface px-5 pb-4 pt-5">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-white shadow-sm"><ShoppingCart className="size-5" /></span>
      <div className="min-w-[min(100%,14rem)] flex-1"><h1 className="text-2xl font-bold tracking-[-0.02em] text-fg">{title}</h1><p className="mt-1 text-sm text-fg-2">{sub}</p></div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/* ---------------------------------------------------------------- the list */
export function ProcurementPage() {
  const { t, fmt } = useT();
  const P = t.prc;
  const [tab, setTab] = useState<'requisitions' | 'orders'>('requisitions');
  const places = useResource((signal) => api<Places>('GET', '/procurement/places', { signal }), [], ['procurement']);
  const reqs = useResource((signal) => api<{ items: ReqHead[] }>('GET', '/procurement/requisitions', { signal }), [], ['procurement']);
  const orders = useResource((signal) => api<{ items: OrderHead[] }>('GET', '/procurement/orders', { signal }), [], ['procurement']);
  const [newReq, setNewReq] = useState(false);
  const [newOrder, setNewOrder] = useState(false);
  const canAsk = (places.data?.request.entities.length ?? 0) + (places.data?.request.projects.length ?? 0) > 0;
  const canBuy = (places.data?.buy.entities.length ?? 0) + (places.data?.buy.projects.length ?? 0) > 0;
  return (
    <Shell crumbs={[{ label: P.title }]}>
      <section className="mx-auto w-full max-w-6xl px-4 pb-10">
        <Hero title={P.title} sub={P.sub} actions={<>
          {canAsk && <Button variant={tab === 'requisitions' ? 'primary' : 'secondary'} onClick={() => setNewReq(true)} data-new-requisition><Plus className="size-4" />{P.newRequisition}</Button>}
          {canBuy && <Button variant={tab === 'orders' ? 'primary' : 'secondary'} onClick={() => setNewOrder(true)} data-new-order><FilePlus2 className="size-4" />{P.newOrder}</Button>}
        </>} />
        <div className="mb-3"><Segmented ariaLabel={P.title} value={tab} onChange={(v) => setTab(v as typeof tab)} options={[{ value: 'requisitions', label: P.requisitions }, { value: 'orders', label: P.orders }]} /></div>
        {tab === 'requisitions' ? (
          <Panel flush title={P.requisitions}>
            <Loaded r={reqs}>{(d) => d.items.length === 0 ? <EmptyState icon={<ClipboardList className="size-5" />} title={P.noRequisition} hint={canAsk ? P.noRequisitionHelp : P.noRight} /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[32rem] text-sm" data-requisitions>
                <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{P.number}</th><th>{P.neededOn}</th><th>{P.state}</th></tr></thead>
                <tbody>{d.items.map((x) => (
                  <tr key={x.id} className="cursor-pointer border-t border-line hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/procurement/r/${x.id}`)} data-requisition={x.number ?? 'draft'}>
                    <td className="num whitespace-nowrap font-medium" dir="ltr"><a href={`#/procurement/r/${x.id}`} onClick={(z) => z.stopPropagation()} className="hover:underline">{x.number ?? `(${P.draft})`}</a></td>
                    <td className="num whitespace-nowrap">{x.neededOn ? fmt.date(x.neededOn) : '—'}</td>
                    <td><Badge tone={TONE[x.state] ?? 'neutral'}>{(P.states as Record<string, string>)[x.state] ?? x.state}</Badge></td>
                  </tr>))}</tbody>
              </table></div>
            )}</Loaded>
          </Panel>
        ) : (
          <Panel flush title={P.orders}>
            <Loaded r={orders}>{(d) => d.items.length === 0 ? <EmptyState icon={<ShoppingCart className="size-5" />} title={P.noOrder} hint={canBuy ? P.noOrderHelp : P.noRight} /> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm" data-orders>
                <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{P.number}</th><th>{P.supplier}</th><th className="!text-end">{P.total}</th><th>{P.state}</th></tr></thead>
                <tbody>{d.items.map((x) => (
                  <tr key={x.id} className="cursor-pointer border-t border-line hover:bg-surface-2 [&>td]:px-3 [&>td]:py-2" onClick={() => navigate(`/procurement/o/${x.id}`)} data-order={x.number ?? 'draft'}>
                    <td className="num whitespace-nowrap font-medium" dir="ltr"><a href={`#/procurement/o/${x.id}`} onClick={(z) => z.stopPropagation()} className="hover:underline">{x.number ?? `(${P.draft})`}</a>{x.revision > 0 && <span className="ms-1 text-2xs text-fg-2">rev {x.revision}</span>}</td>
                    <td>{x.supplierName ?? x.supplierCode}</td>
                    <td className="num whitespace-nowrap text-end">{fmt.money(x.total, x.currency)}</td>
                    <td><Badge tone={TONE[x.state] ?? 'neutral'}>{(P.states as Record<string, string>)[x.state] ?? x.state}</Badge></td>
                  </tr>))}</tbody>
              </table></div>
            )}</Loaded>
          </Panel>
        )}
      </section>
      {newReq && places.data && <RequisitionDialog places={places.data.request} onClose={() => setNewReq(false)} />}
      {newOrder && places.data && <OrderDialog places={places.data.buy} onClose={() => setNewOrder(false)} />}
    </Shell>
  );
}

function PlaceFields({ places, projectId, setProject, le, setLe }: { places: { entities: Place[]; projects: Proj[] }; projectId: string; setProject: (v: string) => void; le: string; setLe: (v: string) => void }) {
  const { t } = useT();
  const P = t.prc;
  return (<>
    <SelectField label={P.project} value={projectId} onChange={setProject} options={[...places.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })), ...(places.entities.length ? [{ value: '', label: P.noProject }] : [])]} />
    {!projectId && <SelectField label={P.entity} value={le} onChange={setLe} options={places.entities.map((e) => ({ value: e.id, label: e.name }))} />}
  </>);
}

/* ---------------------------------------------------------------- a new requisition */
function RequisitionDialog({ places, onClose }: { places: { entities: Place[]; projects: Proj[] }; onClose: () => void }) {
  const { t } = useT();
  const P = t.prc;
  const items = useResource((signal) => api<{ items: Item[] }>('GET', '/inventory/items', { signal }).catch(() => ({ items: [] as Item[] })), [], ['inventory']);
  const [projectId, setProject] = useState(places.projects[0]?.id ?? '');
  const [le, setLe] = useState(places.entities[0]?.id ?? '');
  const [neededOn, setNeeded] = useState(''); const [note, setNote] = useState('');
  const [lines, setLines] = useState([{ itemId: '', description: '', unit: '', qty: '' }]);
  const [err, setErr] = useState<string | null>(null);
  const entity = projectId ? places.projects.find((p) => p.id === projectId)?.legalEntityId : le;
  const upd = (i: number, k: 'itemId' | 'description' | 'unit' | 'qty' | 'unitPrice', v: string) => setLines((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    if (k === 'itemId') { const it = items.data?.items.find((x) => x.id === v); return { ...l, itemId: v, description: it ? it.name : l.description, unit: it ? it.unit : l.unit }; }
    return { ...l, [k]: v };
  }));
  const ok = !!entity && lines.every((l) => l.description.trim() && l.unit.trim() && pos(l.qty));
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={P.newRequisition} submitLabel={P.saveDraft} canSubmit={ok}
      onSubmit={async () => {
        setErr(null);
        try {
          const res = await api<{ id: string }>('POST', '/procurement/requisitions', { body: { legalEntityId: entity, projectId: projectId || null, neededOn: neededOn || null, note: note.trim() || null,
            lines: lines.map((l) => ({ itemId: l.itemId || null, description: l.description.trim(), unit: l.unit.trim(), qty: Number(clean(l.qty)) })) } });
          invalidate('procurement'); onClose(); navigate(`/procurement/r/${res.id}`);
        } catch (e) { setErr(errorText(t, e)); throw e; }
      }}>
      <PlaceFields places={places} projectId={projectId} setProject={setProject} le={le} setLe={setLe} />
      <TextField label={P.neededOn} type="date" value={neededOn} onChange={setNeeded} dir="ltr" optional />
      <LineEditor lines={lines} items={items.data?.items ?? []} onChange={upd} onAdd={() => setLines((ls) => [...ls, { itemId: '', description: '', unit: '', qty: '' }])} onRemove={(i) => setLines((ls) => ls.filter((_, j) => j !== i))} />
      <TextField label={P.note} value={note} onChange={setNote} optional maxLength={4000} />
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
    </FormDialog>
  );
}

function LineEditor({ lines, items, onChange, onAdd, onRemove, price }: { lines: { itemId: string; description: string; unit: string; qty: string; unitPrice?: string }[]; items: Item[]; onChange: (i: number, k: 'itemId' | 'description' | 'unit' | 'qty' | 'unitPrice', v: string) => void; onAdd: () => void; onRemove: (i: number) => void; price?: boolean }) {
  const { t } = useT();
  const P = t.prc;
  return (
    <div className="grid gap-3" data-lines-editor>
      <p className="text-xs font-medium text-fg-2">{P.lines}</p>
      {lines.map((l, i) => (
        <fieldset key={i} className="grid gap-2 rounded-lg border border-line p-3" data-line-editor={i + 1}>
          <div className="grid gap-2 sm:grid-cols-2">
            <SelectField label={`${P.item} ${i + 1}`} value={l.itemId} onChange={(v) => onChange(i, 'itemId', v)} options={[{ value: '', label: P.serviceOrFree }, ...items.filter((x) => x.status === 'active').map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }))]} />
            <TextField label={`${P.description} ${i + 1}`} value={l.description} onChange={(v) => onChange(i, 'description', v)} maxLength={500} />
          </div>
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 sm:grid-cols-[8rem_8rem_10rem_auto]">
            {/* PRC-06: an item's line is in the item's unit */}
            <TextField label={`${P.unit} ${i + 1}`} value={l.unit} onChange={(v) => onChange(i, 'unit', v)} maxLength={20} disabled={!!l.itemId} />
            <TextField label={`${P.qty} ${i + 1}`} value={l.qty} onChange={(v) => onChange(i, 'qty', v)} inputMode="numeric" dir="ltr" />
            {price && <TextField label={`${P.unitPrice} ${i + 1}`} value={l.unitPrice ?? ''} onChange={(v) => onChange(i, 'unitPrice', v)} inputMode="numeric" dir="ltr" />}
            <Button size="sm" variant="ghost" aria-label={P.removeLine} disabled={lines.length === 1} onClick={() => onRemove(i)}><Trash2 className="size-3.5" /></Button>
          </div>
        </fieldset>
      ))}
      <div><Button size="sm" variant="ghost" onClick={onAdd} data-add-line><Plus className="size-3.5" />{P.addLine}</Button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- an order (new, or a draft or revision edited) */
function OrderDialog({ places, onClose, order, fromRequisition }: { places: { entities: Place[]; projects: Proj[] }; onClose: () => void; order?: OrderHead & { lines: OrderLine[] }; fromRequisition?: { req: ReqHead; lines: ReqLine[] } }) {
  const { t } = useT();
  const P = t.prc;
  const items = useResource((signal) => api<{ items: Item[] }>('GET', '/inventory/items', { signal }).catch(() => ({ items: [] as Item[] })), [], ['inventory']);
  const [projectId, setProject] = useState(order?.projectId ?? fromRequisition?.req.projectId ?? places.projects[0]?.id ?? '');
  const [le, setLe] = useState(order?.legalEntityId ?? fromRequisition?.req.legalEntityId ?? places.entities[0]?.id ?? '');
  const [code, setCode] = useState(order?.supplierCode ?? ''); const [name, setName] = useState(order?.supplierName ?? ''); const [delivery, setDelivery] = useState(order?.deliveryOn ?? '');
  const [lines, setLines] = useState(order ? order.lines.map((l) => ({ id: l.id, itemId: l.itemId ?? '', description: l.description, unit: l.unit, qty: String(l.qty), unitPrice: String(l.unitPrice), requisitionLineId: l.requisitionLineId }))
    : fromRequisition ? fromRequisition.lines.filter((l) => l.qty > l.orderedQty).map((l) => ({ id: null as string | null, itemId: l.itemId ?? '', description: l.description, unit: l.unit, qty: String(l.qty - l.orderedQty), unitPrice: '', requisitionLineId: l.id as string | null }))
      : [{ id: null as string | null, itemId: '', description: '', unit: '', qty: '', unitPrice: '', requisitionLineId: null as string | null }]);
  const [err, setErr] = useState<string | null>(null);
  const entityId = projectId ? places.projects.find((p) => p.id === projectId)?.legalEntityId ?? order?.legalEntityId : le;
  const currency = places.entities.find((e) => e.id === entityId)?.currency ?? order?.currency ?? 'IRR';
  const upd = (i: number, k: 'itemId' | 'description' | 'unit' | 'qty' | 'unitPrice', v: string) => setLines((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    if (k === 'itemId') { const it = items.data?.items.find((x) => x.id === v); return { ...l, itemId: v, description: it ? it.name : l.description, unit: it ? it.unit : l.unit }; }
    return { ...l, [k]: v };
  }));
  const ok = !!entityId && !!code.trim() && lines.length > 0 && lines.every((l) => l.description.trim() && l.unit.trim() && pos(l.qty) && nonneg(l.unitPrice));
  const total = lines.reduce((s, l) => s + (pos(l.qty) && nonneg(l.unitPrice) ? Number(clean(l.qty)) * Number(clean(l.unitPrice)) : 0), 0);
  return (
    <FormDialog open wide onOpenChange={(o) => { if (!o) onClose(); }} title={order ? fill(P.editOrder, { n: order.number ?? P.draft }) : P.newOrder} submitLabel={order ? t.common.save : P.saveDraft} canSubmit={ok}
      onSubmit={async () => {
        setErr(null);
        const body = { legalEntityId: entityId, projectId: projectId || null, supplierCode: code.trim(), supplierName: name.trim() || null, currency, deliveryOn: delivery || null,
          lines: lines.map((l) => ({ id: l.id ?? null, itemId: l.itemId || null, description: l.description.trim(), unit: l.unit.trim(), qty: Number(clean(l.qty)), unitPrice: Number(clean(l.unitPrice)), requisitionLineId: l.requisitionLineId ?? null })) };
        try {
          if (order) { await api('PUT', `/procurement/orders/${order.id}`, { body: { ...body, expectedVersion: order.version } }); invalidate('procurement'); onClose(); }
          else { const res = await api<{ id: string }>('POST', '/procurement/orders', { body: { ...body, lines: body.lines.map(({ id: _id, ...x }) => x) } }); invalidate('procurement'); onClose(); navigate(`/procurement/o/${res.id}`); }
        } catch (e) { setErr(errorText(t, e)); throw e; }
      }}>
      {!order && <PlaceFields places={places} projectId={projectId} setProject={setProject} le={le} setLe={setLe} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <TextField label={P.supplierCode} value={code} onChange={setCode} dir="ltr" maxLength={40} hint={P.supplierHint} />
        <TextField label={P.supplier} value={name} onChange={setName} optional maxLength={200} />
      </div>
      <TextField label={P.deliveryOn} type="date" value={delivery} onChange={setDelivery} dir="ltr" optional />
      <LineEditor price lines={lines} items={items.data?.items ?? []} onChange={upd} onAdd={() => setLines((ls) => [...ls, { id: null, itemId: '', description: '', unit: '', qty: '', unitPrice: '', requisitionLineId: null }])} onRemove={(i) => setLines((ls) => ls.filter((_, j) => j !== i))} />
      <p className="text-sm" data-order-total>{P.total}: <span className="num font-semibold">{total.toLocaleString()} {currency}</span></p>
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- a requisition */
export function RequisitionPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const P = t.prc;
  const r = useResource((signal) => api<{ requisition: ReqHead & { lines: ReqLine[] }; can: { edit: boolean; decide: boolean; order: boolean } }>('GET', `/procurement/requisitions/${id}`, { signal }), [id], ['procurement']);
  const places = useResource((signal) => api<Places>('GET', '/procurement/places', { signal }), [], ['procurement']);
  const [deciding, setDeciding] = useState<boolean | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Shell crumbs={[{ label: P.title, path: '/procurement' }, { label: r.data?.requisition.number ?? P.draft }]}>
      <section className="mx-auto w-full max-w-5xl px-4 pb-10">
        <Loaded r={r}>{({ requisition: x, can }) => (<>
          <CaseHero reference={<bdi dir="ltr">{x.number ?? P.draft}</bdi>} kicker={P.requisition} title={P.requisitionTitle}
            chips={<span data-req-state={x.state}><Badge tone={TONE[x.state] ?? 'neutral'}>{(P.states as Record<string, string>)[x.state] ?? x.state}</Badge></span>}
            facts={<><HeroFact label={P.neededOn}>{x.neededOn ? fmt.date(x.neededOn) : '—'}</HeroFact><HeroFact label={P.lines}>{fmt.num(x.lines.length)}</HeroFact></>}
            actions={<div className="flex flex-wrap gap-2">
              {can.edit && <Button size="sm" onClick={async () => { setErr(null); try { await api('POST', `/procurement/requisitions/${id}/submit`, { body: { expectedVersion: x.version } }); invalidate('procurement'); } catch (e) { setErr(errorText(t, e)); } }} data-submit-req><Send className="size-3.5" />{P.submit}</Button>}
              {can.decide && <Button size="sm" onClick={() => setDeciding(true)} data-approve-req><CheckCircle2 className="size-3.5" />{P.approve}</Button>}
              {can.decide && <Button size="sm" variant="ghost" onClick={() => setDeciding(false)} data-reject-req><XCircle className="size-3.5" />{P.reject}</Button>}
              {can.order && <Button size="sm" variant="secondary" onClick={() => setOrdering(true)} data-order-from-req><FilePlus2 className="size-3.5" />{P.orderFromIt}</Button>}
            </div>} />
          {err && <p className="mt-3 text-sm text-danger" role="alert">{err}</p>}
          {(x.note || x.decisionNote) && <Panel className="mt-4"><dl className="grid gap-2 text-sm">{x.note && <div><dt className="text-2xs text-fg-2">{P.note}</dt><dd>{x.note}</dd></div>}{x.decisionNote && <div><dt className="text-2xs text-fg-2">{P.decisionNote}</dt><dd>{x.decisionNote}</dd></div>}</dl></Panel>}
          <Panel flush title={P.lines} className="mt-4">
            <div className="overflow-x-auto"><table className="w-full min-w-[30rem] text-sm" data-req-lines>
              <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{P.description}</th><th className="!text-end">{P.qty}</th><th className="!text-end">{P.ordered}</th></tr></thead>
              <tbody>{x.lines.map((l) => (
                <tr key={l.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-req-line={l.description}><td>{l.description}</td><td className="num whitespace-nowrap text-end">{fmt.qty(l.qty)} <span className="text-2xs text-fg-2">{l.unit}</span></td><td className="num text-end">{fmt.qty(l.orderedQty)}</td></tr>))}</tbody>
            </table></div>
          </Panel>
          {deciding !== null && <DecideDialog id={id} version={x.version} approve={deciding} onClose={() => setDeciding(null)} />}
          {ordering && places.data && <OrderDialog places={places.data.buy} fromRequisition={{ req: x, lines: x.lines }} onClose={() => setOrdering(false)} />}
        </>)}</Loaded>
      </section>
    </Shell>
  );
}

function DecideDialog({ id, version, approve, onClose }: { id: string; version: number; approve: boolean; onClose: () => void }) {
  const { t } = useT();
  const P = t.prc;
  const [note, setNote] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={approve ? P.approve : P.reject} submitLabel={approve ? P.approve : P.reject} canSubmit={approve || !!note.trim()}
      onSubmit={async () => { await api('POST', `/procurement/requisitions/${id}/decide`, { body: { approve, note: note.trim() || null, expectedVersion: version } }); invalidate('procurement'); onClose(); }}>
      <TextField label={approve ? P.note : P.rejectReason} value={note} onChange={setNote} optional={approve} maxLength={1000} />
    </FormDialog>
  );
}

/* ---------------------------------------------------------------- an order */
export function OrderPage({ id }: { id: string }) {
  const { t, fmt } = useT();
  const P = t.prc;
  const r = useResource((signal) => api<{ order: OrderHead & { lines: OrderLine[]; revisions: { revision: number; reason: string | null; at: string }[]; split?: { count: number; total: number; numbers: string[] } }; can: { edit: boolean; submit: boolean; revise: boolean; cancel: boolean } }>('GET', `/procurement/orders/${id}`, { signal }), [id], ['procurement']);
  const places = useResource((signal) => api<Places>('GET', '/procurement/places', { signal }), [], ['procurement']);
  const [editing, setEditing] = useState(false);
  const [revising, setRevising] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const act = async (path: string, version: number) => { setErr(null); try { await api('POST', `/procurement/orders/${id}/${path}`, { body: { expectedVersion: version } }); invalidate('procurement'); } catch (e) { setErr(errorText(t, e)); } };
  return (
    <Shell crumbs={[{ label: P.title, path: '/procurement' }, { label: r.data?.order.number ?? P.draft }]}>
      <section className="mx-auto w-full max-w-5xl px-4 pb-10">
        <Loaded r={r}>{({ order: x, can }) => (<>
          <CaseHero reference={<bdi dir="ltr">{x.number ?? P.draft}{x.revision > 0 ? ` · rev ${x.revision}` : ''}</bdi>} kicker={P.order} title={x.supplierName ?? x.supplierCode}
            chips={<span data-order-state={x.state}><Badge tone={TONE[x.state] ?? 'neutral'}>{(P.states as Record<string, string>)[x.state] ?? x.state}</Badge></span>}
            facts={<><HeroFact label={P.total}>{fmt.money(x.total, x.currency)}</HeroFact><HeroFact label={P.deliveryOn}>{x.deliveryOn ? fmt.date(x.deliveryOn) : '—'}</HeroFact>
              {x.requestId && <HeroFact label={P.approval}><a className="hover:underline" href={`#/requests/${x.requestId}`} data-approval-link>{P.openApproval}</a></HeroFact>}</>}
            actions={<div className="flex flex-wrap gap-2">
              {can.edit && <Button size="sm" variant="ghost" onClick={() => setEditing(true)} data-edit-order><PencilLine className="size-3.5" />{P.edit}</Button>}
              {can.submit && <Button size="sm" onClick={() => act('submit', x.version)} data-submit-order><Send className="size-3.5" />{P.submitForApproval}</Button>}
              {can.revise && <Button size="sm" variant="secondary" onClick={() => setRevising(true)} data-revise-order><Undo2 className="size-3.5" />{P.revise}</Button>}
              {can.cancel && <Button size="sm" variant="ghost" onClick={() => act('cancel', x.version)} data-cancel-order>{P.cancel}</Button>}
            </div>} />
          {err && <p className="mt-3 text-sm text-danger" role="alert">{err}</p>}
          {(x.split?.count ?? 0) > 0 && <p className="mt-3 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-sm" data-split-warning>{fill(P.splitWarning, { n: fmt.num(x.split!.count), list: x.split!.numbers.join('، '), t: fmt.money(x.split!.total + x.total, x.currency) })}</p>}
          {x.state === 'in-approval' && <p className="mt-3 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-sm" data-in-approval>{P.inApprovalHelp}</p>}
          {x.state === 'approved' && <p className="mt-3 rounded-lg border border-success/40 bg-success/5 px-3 py-2 text-sm" data-locked>{P.lockedHelp}</p>}
          <Panel flush title={P.lines} className="mt-4">
            <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm" data-order-lines-table>
              <thead className="text-2xs text-fg-2"><tr className="[&>th]:px-3 [&>th]:py-2 [&>th]:text-start [&>th]:font-medium"><th>{P.description}</th><th className="!text-end">{P.qty}</th><th className="!text-end">{P.unitPrice}</th><th className="!text-end">{P.received}</th><th className="!text-end">{P.left}</th></tr></thead>
              <tbody>{x.lines.map((l) => (
                <tr key={l.id} className="border-t border-line [&>td]:px-3 [&>td]:py-2" data-order-line={l.description}>
                  <td>{l.description}</td><td className="num whitespace-nowrap text-end">{fmt.qty(l.qty)} <span className="text-2xs text-fg-2">{l.unit}</span></td>
                  <td className="num text-end">{fmt.qty(l.unitPrice)}</td><td className="num text-end">{fmt.qty(l.receivedQty)}</td><td className="num text-end font-medium">{fmt.qty(l.toReceive)}</td>
                </tr>))}</tbody>
            </table></div>
          </Panel>
          {x.revisions.length > 0 && <Panel title={P.revisions} className="mt-4"><ul className="grid gap-1 text-sm" data-revisions>{x.revisions.map((v) => <li key={v.revision}><span className="num font-medium">rev {v.revision}</span> · {fmt.date(v.at.slice(0, 10))}{v.reason ? ` · ${v.reason}` : ''}</li>)}</ul></Panel>}
          {editing && places.data && <OrderDialog places={places.data.buy} order={x} onClose={() => setEditing(false)} />}
          {revising && <ReviseDialog id={id} version={x.version} onClose={() => setRevising(false)} />}
        </>)}</Loaded>
      </section>
    </Shell>
  );
}

function ReviseDialog({ id, version, onClose }: { id: string; version: number; onClose: () => void }) {
  const { t } = useT();
  const P = t.prc;
  const [reason, setReason] = useState('');
  return (
    <FormDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={P.revise} description={P.reviseHelp} submitLabel={P.revise} canSubmit={reason.trim().length >= 5}
      onSubmit={async () => { await api('POST', `/procurement/orders/${id}/revise`, { body: { reason: reason.trim(), expectedVersion: version } }); invalidate('procurement'); onClose(); }}>
      <TextField label={P.reviseReason} value={reason} onChange={setReason} maxLength={1000} />
    </FormDialog>
  );
}
