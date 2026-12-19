/* Procurement P0 (docs/research/rnd/INVENTORY-PURCHASING.md, P-02 and P-04): purchase requisitions and purchase orders.
   Rights by place (the legal entity and, if any, the project). Separation of duties (@pax/domain procurement.ts
   dutyIssue): who asked does not approve the requisition; the order's approval route (the workflow engine, by amount)
   never lets its buyer decide; inventory refuses a receipt accepted by the order's buyer. An approved order is locked; a
   change opens the next revision (the approved one kept), approved again; a line never goes below what was received. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { dutyIssue, lineProgress, roundTo, splitOrders, SPLIT_WINDOW_DAYS } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, applyScope } from '../../company-core/public-api';
import { NumberingService } from '../../numbering/public-api';
import { WorkflowService } from '../../workflow/public-api';

type Row = Record<string, any>;
export const ORDER_REQUEST = 'procurement.purchase-order';
const P = { request: 'procurement.requisition.create', approveReq: 'procurement.requisition.approve', view: 'procurement.order.view', manage: 'procurement.order.manage', approve: 'procurement.order.approve' } as const;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
const conflict = (slug: string, title: string, issues: string[] = []) => new ProblemException(409, slug, title, {}, issues.map((m) => ({ path: 'procurement', message: m })));
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const dpOf = (currency: string) => (['IRR', 'IRT'].includes(currency) ? 0 : 2);

export interface ReqLine { itemId?: string | null; description: string; unit: string; qty: number }
export interface ReqBody { legalEntityId: string; projectId?: string | null; neededOn?: string | null; note?: string | null; lines: ReqLine[] }
export interface OrderLine { itemId?: string | null; description: string; unit: string; qty: number; unitPrice: number; requisitionLineId?: string | null }
export interface OrderBody { legalEntityId: string; projectId?: string | null; supplierCode: string; supplierName?: string | null; currency: string; deliveryOn?: string | null; terms?: string | null; note?: string | null; lines: OrderLine[] }

interface Place { db: Kysely<any>; me: string; can: Record<keyof typeof P, boolean> }

@Injectable()
export class ProcurementService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(WorkflowService) private readonly workflow: WorkflowService,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Purchases are made by people'); return ctx.actor.userId; }
  private async orgOf(db: Kysely<any>, le: string, projectId: string | null) {
    if (!projectId) return null;
    const p = await db.selectFrom('core_projects').select(['legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    if (!p || fromBin(p.legal_entity_id) !== le) throw invalid('projectId', 'unknown', 'A project of this legal entity');
    return p.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null;
  }
  private async place(ctx: RequestContext, le: string, projectId: string | null, need: (keyof typeof P)[] = []): Promise<Place> {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    const orgUnitId = await this.orgOf(db, le, projectId);
    const scope = { projectId, legalEntityId: le, orgUnitId } as never;
    const keys = Object.keys(P) as (keyof typeof P)[];
    const got = await Promise.all(keys.map(async (k) => (await this.authz.check(ctx, P[k], scope)).allowed));
    const can = Object.fromEntries(keys.map((k, i) => [k, got[i]!])) as Record<keyof typeof P, boolean>;
    can.view = can.view || can.manage || can.approve;
    if (!Object.values(can).some(Boolean)) throw denied('Not on the purchases of this place');
    for (const k of need) if (!can[k]) throw denied(`Needs ${P[k]}`);
    return { db, me, can };
  }
  private async currencyOf(db: Kysely<any>, le: string) {
    const r = await db.selectFrom('core_legal_entities').select('currency').where('id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    if (!r) throw invalid('legalEntityId', 'unknown', 'Unknown legal entity');
    return String(r.currency);
  }

  /* where one may ask or buy: legal entities and projects */
  /* F-020: the purchase orders of a project approved or due for delivery on a day, read by site for the daily report
     of a procurement unit (no prices) */
  async dayOrders(db: Kysely<any>, projectId: string, date: string): Promise<{ ref: string | null; title: string; state: string; event: 'approved' | 'delivery-due' }[]> {
    const rows = await db.selectFrom('prc_orders').select(['number', 'supplier_code', 'supplier_name', 'state', 'approved_at', 'delivery_on']).where('project_id', '=', toBin(projectId)).where('state', '!=', 'cancelled')
      .where((eb) => eb.or([eb('delivery_on', '=', date), eb('approved_at', '>=', `${date} 00:00:00`).and('approved_at', '<=', `${date} 23:59:59.999`)])).orderBy('number').limit(200).execute() as Row[];
    return rows.map((o) => ({ ref: o.number ?? null, title: String(o.supplier_name ?? o.supplier_code), state: o.state, event: day(o.approved_at) === date ? 'approved' as const : 'delivery-due' as const }));
  }

  async places(ctx: RequestContext) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const fr = await this.authz.scopeFilter(ctx, P.request); const fm = await this.authz.scopeFilter(ctx, P.manage);
    const ent = async (f: unknown) => (await applyScope(db.selectFrom('core_legal_entities as e').select(['e.id', 'e.name', 'e.currency']), f as never, { legalEntity: 'e.id' }).execute()) as Row[];
    const prj = async (f: unknown) => (await applyScope(db.selectFrom('core_projects as p').select(['p.id', 'p.code', 'p.name', 'p.legal_entity_id']).where('p.status', '!=', 'archived'), f as never, { legalEntity: 'p.legal_entity_id', project: 'p.id' }).limit(1000).execute()) as Row[];
    const pe = (rows: Row[]) => rows.map((e) => ({ id: fromBin(e.id), name: e.name as string, currency: e.currency as string }));
    const pp = (rows: Row[]) => rows.map((x) => ({ id: fromBin(x.id), code: x.code as string, name: x.name as string, legalEntityId: fromBin(x.legal_entity_id) }));
    return { request: { entities: pe(await ent(fr)), projects: pp(await prj(fr)) }, buy: { entities: pe(await ent(fm)), projects: pp(await prj(fm)) } };
  }

  /* ---------------------------------------------------------------- requisitions */
  async requisitions(ctx: RequestContext, q: { state?: string } = {}) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const cols = { legalEntity: 'r.legal_entity_id', project: 'r.project_id' };
    const rows = new Map<string, Row>();
    for (const perm of [P.request, P.approveReq, P.manage]) {
      const f = await this.authz.scopeFilter(ctx, perm);
      let s = db.selectFrom('prc_requisitions as r').selectAll('r');
      if (q.state) s = s.where('r.state', '=', q.state);
      for (const r of await applyScope(s, f, cols).orderBy('r.created_at', 'desc').limit(500).execute() as Row[]) rows.set(fromBin(r.id), r);
    }
    /* who asks sees his own; the others by their right at the place */
    const me = this.me(ctx);
    return { items: [...rows.values()].filter((r) => r.state !== 'draft' || fromBin(r.requested_by) === me).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map((r) => this.reqHead(r)) };
  }
  private reqHead(r: Row) {
    return { id: fromBin(r.id), legalEntityId: fromBin(r.legal_entity_id), projectId: r.project_id ? fromBin(r.project_id) : null, number: (r.number ?? null) as string | null, state: r.state as string, neededOn: day(r.needed_on), note: (r.note ?? null) as string | null,
      requestedBy: fromBin(r.requested_by), decidedBy: r.decided_by ? fromBin(r.decided_by) : null, decisionNote: (r.decision_note ?? null) as string | null, version: Number(r.version) };
  }
  async requisition(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const r = await db0.selectFrom('prc_requisitions').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    const p = await this.place(ctx, fromBin(r.legal_entity_id), r.project_id ? fromBin(r.project_id) : null);
    const me = p.me;
    if (r.state === 'draft' && fromBin(r.requested_by) !== me) throw notFound();
    const lines = await p.db.selectFrom('prc_requisition_lines').selectAll().where('requisition_id', '=', r.id).orderBy('seq').execute() as Row[];
    const mine = fromBin(r.requested_by) === me;
    return { requisition: { ...this.reqHead(r), lines: lines.map((l) => ({ id: fromBin(l.id), itemId: l.item_id ? fromBin(l.item_id) : null, description: l.description as string, unit: l.unit as string, qty: n(l.qty), orderedQty: n(l.ordered_qty) })) },
      can: { edit: mine && r.state === 'draft', decide: p.can.approveReq && !mine && r.state === 'submitted', order: p.can.manage && r.state === 'approved' } };
  }
  /* PRC-06: a line of a catalogue item is in that item's stock unit, so what is ordered is what is received and counted */
  private async checkUnits(db: Kysely<any>, lines: { itemId?: string | null; unit: string }[]) {
    const ids = [...new Set(lines.map((l) => l.itemId).filter((x): x is string => !!x))];
    if (!ids.length) return;
    const rows = await db.selectFrom('inv_items').select(['id', 'unit']).where('id', 'in', ids.map(toBin)).execute() as Row[];
    if (rows.length !== ids.length) throw invalid('lines', 'unknown-item', 'Unknown item');
    const unit = new Map(rows.map((r) => [fromBin(r.id), String(r.unit)]));
    for (const [i, l] of lines.entries()) if (l.itemId && unit.get(l.itemId) !== l.unit.trim()) throw invalid(`lines.${i}.unit`, 'item-unit', `A line of this item is in its unit (${unit.get(l.itemId)})`);
  }
  private checkReqLines(lines: ReqLine[]) {
    if (!lines.length) throw invalid('lines', 'empty', 'At least one line');
    for (const [i, l] of lines.entries()) if (!(l.qty > 0) || !l.description.trim() || !l.unit.trim()) throw invalid(`lines.${i}`, 'incomplete', 'Each line has its description, unit and quantity');
  }
  async createRequisition(ctx: RequestContext, b: ReqBody) {
    const p = await this.place(ctx, b.legalEntityId, b.projectId ?? null, ['request']);
    this.checkReqLines(b.lines);
    await this.checkUnits(p.db, b.lines);
    const id = uuidv7();
    await p.db.transaction().execute(async (trx) => {
      await trx.insertInto('prc_requisitions').values({ id: toBin(id), legal_entity_id: toBin(b.legalEntityId), project_id: b.projectId ? toBin(b.projectId) : null, number: null, state: 'draft', needed_on: b.neededOn || null, note: b.note?.trim() || null,
        requested_by: toBin(p.me), created_by: toBin(p.me), updated_by: toBin(p.me) }).execute();
      await this.insertReqLines(trx, id, b.lines, p.me);
      await this.audit.record(trx, ctx, { action: 'procurement.requisition.created', objectModule: 'procurement', objectType: 'requisition', objectId: id, projectId: b.projectId ?? null, changes: { lines: b.lines.length } });
    });
    return { id };
  }
  private async insertReqLines(trx: Kysely<any>, id: string, lines: ReqLine[], me: string) {
    for (const [i, l] of lines.entries()) await trx.insertInto('prc_requisition_lines').values({ id: toBin(uuidv7()), requisition_id: toBin(id), seq: i + 1, item_id: l.itemId ? toBin(l.itemId) : null, description: l.description.trim(), unit: l.unit.trim(), qty: String(l.qty), ordered_qty: '0', created_by: toBin(me), updated_by: toBin(me) }).execute();
  }
  async updateRequisition(ctx: RequestContext, id: string, b: ReqBody & { expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const r = await db0.selectFrom('prc_requisitions').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    const p = await this.place(ctx, fromBin(r.legal_entity_id), b.projectId ?? null, ['request']);
    if (fromBin(r.requested_by) !== p.me) throw denied('Only who asked edits the draft');
    this.checkReqLines(b.lines);
    await p.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('prc_requisitions').set((eb) => ({ project_id: b.projectId ? toBin(b.projectId) : null, needed_on: b.neededOn || null, note: b.note?.trim() || null, updated_by: toBin(p.me), version: eb('version', '+', 1) }))
        .where('id', '=', r.id).where('state', '=', 'draft').where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile, or no longer a draft; reload');
      await trx.deleteFrom('prc_requisition_lines').where('requisition_id', '=', r.id).execute();
      await this.insertReqLines(trx, id, b.lines, p.me);
    });
    return { id };
  }
  async submitRequisition(ctx: RequestContext, id: string, expectedVersion: number) {
    const db0 = this.database.tenant(ctx);
    const r = await db0.selectFrom('prc_requisitions').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    const le = fromBin(r.legal_entity_id);
    const p = await this.place(ctx, le, r.project_id ? fromBin(r.project_id) : null, ['request']);
    if (fromBin(r.requested_by) !== p.me) throw denied('Only who asked submits it');
    return p.db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('prc_requisitions').selectAll().where('id', '=', r.id).forUpdate().executeTakeFirstOrThrow() as Row;
      if (cur.state !== 'draft' || Number(cur.version) !== expectedVersion) throw conflict('version-conflict', 'Changed meanwhile, or no longer a draft; reload');
      const number = await this.numbering.next(trx, { documentType: 'prc.requisition', scope: { projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: null, legalEntityId: le, orgUnitId: null }, date: new Date().toISOString().slice(0, 10), vars: {},
        owner: { module: 'procurement', type: 'requisition', id }, fallback: { scope: { type: 'legal-entity', id: le }, pattern: 'PR-{SEQ:5}', reset: 'never', calendar: 'persian', assignOn: 'submit' } });
      await trx.updateTable('prc_requisitions').set((eb) => ({ state: 'submitted', number, updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'procurement.requisition.submitted', objectModule: 'procurement', objectType: 'requisition', objectId: id, projectId: r.project_id ? fromBin(r.project_id) : null, changes: { number } });
      return { number };
    });
  }
  async decideRequisition(ctx: RequestContext, id: string, b: { approve: boolean; note?: string | null; expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const r = await db0.selectFrom('prc_requisitions').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    const p = await this.place(ctx, fromBin(r.legal_entity_id), r.project_id ? fromBin(r.project_id) : null, ['approveReq']);
    if (dutyIssue({ step: 'approve-requisition', actor: p.me, requester: fromBin(r.requested_by) })) throw denied('Who asked does not approve the request');
    if (!b.approve && !b.note?.trim()) throw invalid('note', 'required', 'Say why it is rejected');
    const u = await p.db.updateTable('prc_requisitions').set((eb) => ({ state: b.approve ? 'approved' : 'rejected', decided_by: toBin(p.me), decided_at: new Date(), decision_note: b.note?.trim() || null, updated_by: toBin(p.me), version: eb('version', '+', 1) }))
      .where('id', '=', r.id).where('state', '=', 'submitted').where('version', '=', b.expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile, or not waiting for a decision; reload');
    await this.audit.record(p.db, ctx, { action: b.approve ? 'procurement.requisition.approved' : 'procurement.requisition.rejected', objectModule: 'procurement', objectType: 'requisition', objectId: id, changes: { note: b.note ?? null } });
  }

  /* ---------------------------------------------------------------- orders */
  async orders(ctx: RequestContext, q: { projectId?: string } = {}) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const cols = { legalEntity: 'o.legal_entity_id', project: 'o.project_id' };
    const rows = new Map<string, Row>();
    for (const perm of [P.view, P.manage, P.approve]) {
      const f = await this.authz.scopeFilter(ctx, perm);
      let s = db.selectFrom('prc_orders as o').selectAll('o');
      if (q.projectId) s = s.where('o.project_id', '=', toBin(q.projectId));
      for (const r of await applyScope(s, f, cols).orderBy('o.created_at', 'desc').limit(1000).execute() as Row[]) rows.set(fromBin(r.id), r);
    }
    return { items: [...rows.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map((o) => this.orderHead(o)) };
  }
  private orderHead(o: Row) {
    return { id: fromBin(o.id), legalEntityId: fromBin(o.legal_entity_id), projectId: o.project_id ? fromBin(o.project_id) : null, number: (o.number ?? null) as string | null, revision: Number(o.revision), state: o.state as string,
      supplierCode: o.supplier_code as string, supplierName: (o.supplier_name ?? null) as string | null, currency: o.currency as string, deliveryOn: day(o.delivery_on), terms: (o.terms ?? null) as string | null, note: (o.note ?? null) as string | null,
      total: n(o.total), requestId: o.request_id ? fromBin(o.request_id) : null, buyer: o.created_by ? fromBin(o.created_by) : null, revisionReason: (o.revision_reason ?? null) as string | null, version: Number(o.version) };
  }
  async order(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const o = await db0.selectFrom('prc_orders').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!o) throw notFound();
    const p = await this.place(ctx, fromBin(o.legal_entity_id), o.project_id ? fromBin(o.project_id) : null);
    if (!p.can.view) throw denied('Not on the orders of this place');
    const lines = await p.db.selectFrom('prc_order_lines').selectAll().where('order_id', '=', o.id).orderBy('seq').execute() as Row[];
    const revs = await p.db.selectFrom('prc_order_revisions').select(['revision', 'reason', 'created_at']).where('order_id', '=', o.id).orderBy('revision').execute() as Row[];
    return {
      order: { ...this.orderHead(o), lines: lines.map((l) => ({ id: fromBin(l.id), itemId: l.item_id ? fromBin(l.item_id) : null, description: l.description as string, unit: l.unit as string, qty: n(l.qty), unitPrice: n(l.unit_price), receivedQty: n(l.received_qty), invoicedQty: n(l.invoiced_qty),
        requisitionLineId: l.requisition_line_id ? fromBin(l.requisition_line_id) : null, ...lineProgress({ ordered: n(l.qty), received: n(l.received_qty), invoiced: n(l.invoiced_qty) }) })),
        revisions: revs.map((r) => ({ revision: Number(r.revision), reason: (r.reason ?? null) as string | null, at: new Date(r.created_at).toISOString() })), split: await this.splitOf(p.db, o) },
      can: { edit: p.can.manage && (o.state === 'draft' || o.state === 'returned'), submit: p.can.manage && (o.state === 'draft' || o.state === 'returned'), revise: p.can.manage && o.state === 'approved', cancel: p.can.manage && ['draft', 'returned'].includes(o.state) && Number(o.revision) === 0 },
    };
  }
  private async checkOrder(db: Kysely<any>, b: OrderBody) {
    if (!b.lines.length) throw invalid('lines', 'empty', 'At least one line');
    if (b.currency !== (await this.currencyOf(db, b.legalEntityId))) throw invalid('currency', 'books', 'An order in the currency of its legal entity (other currencies come with the foreign-trade step)');
    for (const [i, l] of b.lines.entries()) if (!(l.qty > 0) || !(l.unitPrice >= 0) || !l.description.trim() || !l.unit.trim()) throw invalid(`lines.${i}`, 'incomplete', 'Each line has its description, unit, quantity and price');
    await this.checkUnits(db, b.lines);
  }
  private hands(o: Row): string[] { return typeof o.hands === 'string' ? JSON.parse(o.hands) as string[] : (o.hands as string[] | null) ?? (o.created_by ? [fromBin(o.created_by)] : []); }
  private withHand(o: Row, me: string): string { return JSON.stringify([...new Set([...this.hands(o), me])]); }
  /* PRC-07: the other orders to the same supplier of the legal entity, submitted or approved within the window */
  private async splitOf(db: Kysely<any>, o: Row) {
    const from = new Date(Date.now() - (SPLIT_WINDOW_DAYS + 1) * 86_400_000);
    const others = await db.selectFrom('prc_orders').select(['id', 'supplier_code', 'total', 'updated_at', 'number']).where('legal_entity_id', '=', o.legal_entity_id).where('supplier_code', '=', o.supplier_code)
      .where('state', 'in', ['in-approval', 'approved']).where('id', '!=', o.id).where('updated_at', '>=', from).execute() as Row[];
    const today = new Date().toISOString().slice(0, 10);
    const s = splitOrders({ supplier: String(o.supplier_code), day: today }, others.map((x) => ({ supplier: String(x.supplier_code), day: new Date(x.updated_at).toISOString().slice(0, 10), total: n(x.total) })));
    return { ...s, numbers: others.map((x) => (x.number ?? null) as string | null).filter((x): x is string => !!x) };
  }
  private total(lines: OrderLine[], currency: string) { return roundTo(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0), dpOf(currency)); }
  async createOrder(ctx: RequestContext, b: OrderBody) {
    const p = await this.place(ctx, b.legalEntityId, b.projectId ?? null, ['manage']);
    await this.checkOrder(p.db, b);
    const id = uuidv7();
    await p.db.transaction().execute(async (trx) => {
      await trx.insertInto('prc_orders').values({ id: toBin(id), legal_entity_id: toBin(b.legalEntityId), project_id: b.projectId ? toBin(b.projectId) : null, number: null, revision: 0, state: 'draft', supplier_code: b.supplierCode.trim(), supplier_name: b.supplierName?.trim() || null,
        currency: b.currency, delivery_on: b.deliveryOn || null, terms: b.terms?.trim() || null, note: b.note?.trim() || null, total: String(this.total(b.lines, b.currency)), hands: JSON.stringify([p.me]), created_by: toBin(p.me), updated_by: toBin(p.me) }).execute();
      await this.writeOrderLines(trx, id, b.lines, [], p.me);
      await this.audit.record(trx, ctx, { action: 'procurement.order.created', objectModule: 'procurement', objectType: 'order', objectId: id, projectId: b.projectId ?? null, changes: { supplier: b.supplierCode, lines: b.lines.length } });
    });
    return { id };
  }
  /* the lines of a draft or a revision: a line already received keeps its row and never goes below what was received */
  private async writeOrderLines(trx: Kysely<any>, id: string, lines: (OrderLine & { id?: string | null })[], existing: Row[], me: string) {
    const keep = new Set<string>();
    for (const [i, l] of lines.entries()) {
      const cur = l.id ? existing.find((x) => fromBin(x.id) === l.id) : undefined;
      if (cur) {
        if (l.qty < n(cur.received_qty)) throw invalid(`lines.${i}.qty`, 'below-received', 'A line never goes below what was received');
        /* PRC-05: a line with receipts keeps its item, unit and price */
        if (n(cur.received_qty) > 0 && ((cur.item_id ? fromBin(cur.item_id) : null) !== (l.itemId ?? null) || cur.unit !== l.unit.trim() || n(cur.unit_price) !== l.unitPrice)) throw invalid(`lines.${i}`, 'received-line-fixed', 'A line already received keeps its item, unit and price');
        await trx.updateTable('prc_order_lines').set({ seq: i + 1, item_id: l.itemId ? toBin(l.itemId) : null, description: l.description.trim(), unit: l.unit.trim(), qty: String(l.qty), unit_price: String(l.unitPrice), updated_by: toBin(me) }).where('id', '=', cur.id).execute();
        keep.add(fromBin(cur.id));
      } else {
        await trx.insertInto('prc_order_lines').values({ id: toBin(uuidv7()), order_id: toBin(id), seq: i + 1, item_id: l.itemId ? toBin(l.itemId) : null, description: l.description.trim(), unit: l.unit.trim(), qty: String(l.qty), unit_price: String(l.unitPrice),
          received_qty: '0', invoiced_qty: '0', requisition_line_id: l.requisitionLineId ? toBin(l.requisitionLineId) : null, created_by: toBin(me), updated_by: toBin(me) }).execute();
      }
    }
    for (const x of existing) if (!keep.has(fromBin(x.id))) {
      if (n(x.received_qty) > 0) throw invalid('lines', 'received-line-removed', 'A line already received stays on the order');
      await trx.deleteFrom('prc_order_lines').where('id', '=', x.id).execute();
    }
  }
  async updateOrder(ctx: RequestContext, id: string, b: OrderBody & { lines: (OrderLine & { id?: string | null })[]; expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const o = await db0.selectFrom('prc_orders').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!o) throw notFound();
    if (fromBin(o.legal_entity_id) !== b.legalEntityId) throw invalid('legalEntityId', 'fixed', 'An order stays in its legal entity');
    /* PRC-04: the right at the order's present place, and at the new one when it moves */
    await this.place(ctx, b.legalEntityId, o.project_id ? fromBin(o.project_id) : null, ['manage']);
    const p = await this.place(ctx, b.legalEntityId, b.projectId ?? null, ['manage']);
    await this.checkOrder(p.db, b);
    await p.db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('prc_orders').selectAll().where('id', '=', o.id).forUpdate().executeTakeFirstOrThrow() as Row;
      if (!['draft', 'returned'].includes(cur.state) || Number(cur.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile, or locked once approved; reload');
      const existing = await trx.selectFrom('prc_order_lines').selectAll().where('order_id', '=', o.id).forUpdate().execute() as Row[];
      await this.writeOrderLines(trx, id, b.lines, existing, p.me);
      await trx.updateTable('prc_orders').set((eb) => ({ project_id: b.projectId ? toBin(b.projectId) : null, supplier_code: b.supplierCode.trim(), supplier_name: b.supplierName?.trim() || null, delivery_on: b.deliveryOn || null, terms: b.terms?.trim() || null, note: b.note?.trim() || null,
        total: String(this.total(b.lines, b.currency)), state: 'draft', hands: this.withHand(cur, p.me), updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', o.id).execute();
      await this.audit.record(trx, ctx, { action: 'procurement.order.updated', objectModule: 'procurement', objectType: 'order', objectId: id, projectId: b.projectId ?? null, changes: { lines: b.lines.length } });
    });
    return { id };
  }
  /* submitted to the company's approval route (by amount); the buyer never decides it */
  async submitOrder(ctx: RequestContext, id: string, expectedVersion: number) {
    const db0 = this.database.tenant(ctx);
    const o = await db0.selectFrom('prc_orders').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!o) throw notFound();
    const le = fromBin(o.legal_entity_id); const projectId = o.project_id ? fromBin(o.project_id) : null;
    const p = await this.place(ctx, le, projectId, ['manage']);
    const orgUnitId = await this.orgOf(p.db, le, projectId);
    return p.db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('prc_orders').selectAll().where('id', '=', o.id).forUpdate().executeTakeFirstOrThrow() as Row;
      if (!['draft', 'returned'].includes(cur.state) || Number(cur.version) !== expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      const number = cur.number ?? await this.numbering.next(trx, { documentType: 'prc.order', scope: { projectId, operationalUnitId: null, legalEntityId: le, orgUnitId: null }, date: new Date().toISOString().slice(0, 10), vars: {},
        owner: { module: 'procurement', type: 'order', id }, fallback: { scope: { type: 'legal-entity', id: le }, pattern: 'PO-{SEQ:5}', reset: 'never', calendar: 'persian', assignOn: 'submit' } });
      const subjectId = uuidv7();
      /* PRC-03: nobody who created, edited or submitted the order decides it: refused by the engine at each decision */
      const hands = JSON.parse(this.withHand(cur, p.me)) as string[];
      const split = await this.splitOf(trx, cur);
      const started = await this.workflow.startRequest(trx, ctx, {
        requestType: ORDER_REQUEST, subject: { module: 'procurement', type: 'order', id: subjectId, title: `${number}${Number(cur.revision) ? ` rev ${cur.revision}` : ''} · ${cur.supplier_name ?? cur.supplier_code}`.slice(0, 300) },
        context: { projectId, legalEntityId: le, orgUnitId, operationalUnitId: null, amount: n(cur.total), currency: cur.currency as string,
          /* PRC-07: a route conditions stages on the currency (one threshold per currency) and on orders split to the same supplier */
          fields: { currency: cur.currency as string, supplier: String(cur.supplier_code), recentSameSupplierCount: split.count, combinedTotal: n(cur.total) + split.total }, excludeDeciders: hands },
      });
      const state = started.state.status === 'approved' ? 'approved' : 'in-approval';
      await trx.updateTable('prc_orders').set((eb) => ({ state, number, request_id: toBin(started.requestId), approval_subject: toBin(subjectId), hands: this.withHand(cur, p.me), approved_at: state === 'approved' ? new Date() : null, updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', o.id).execute();
      await this.audit.record(trx, ctx, { action: 'procurement.order.submitted', objectModule: 'procurement', objectType: 'order', objectId: id, projectId, changes: { number, revision: Number(cur.revision), total: n(cur.total) } });
      return { number, state };
    });
  }
  /* the route decided: approved locks the order; returned or withdrawn gives it back to the buyer */
  async onRequestClosed(ctx: RequestContext, subject: { module: string; type: string; id: string }): Promise<void> {
    if (subject.module !== 'procurement' || subject.type !== 'order') return;
    const db = this.database.tenant(ctx);
    const o = await db.selectFrom('prc_orders').selectAll().where('approval_subject', '=', toBin(subject.id)).executeTakeFirst() as Row | undefined;
    if (!o || o.state !== 'in-approval' || !o.request_id) return;
    const st = (await this.workflow.statuses(db, [fromBin(o.request_id)])).get(fromBin(o.request_id));
    if (!st || st.status === 'in_progress') return;
    const approved = st.status === 'approved';
    const u = await db.updateTable('prc_orders').set((eb) => ({ state: approved ? 'approved' : 'returned', approved_at: approved ? new Date() : null, version: eb('version', '+', 1) })).where('id', '=', o.id).where('state', '=', 'in-approval').executeTakeFirst();
    if (Number(u.numUpdatedRows) !== 1) return;
    await this.audit.record(db, ctx, { action: approved ? 'procurement.order.approved' : 'procurement.order.returned', objectModule: 'procurement', objectType: 'order', objectId: fromBin(o.id), projectId: o.project_id ? fromBin(o.project_id) : null, changes: { status: st.status } });
  }
  /* a change to an approved order: the approved revision is kept, the next one opens as a draft, approved again */
  async reviseOrder(ctx: RequestContext, id: string, b: { reason: string; expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const o = await db0.selectFrom('prc_orders').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!o) throw notFound();
    const p = await this.place(ctx, fromBin(o.legal_entity_id), o.project_id ? fromBin(o.project_id) : null, ['manage']);
    if ((b.reason?.trim().length ?? 0) < 5) throw invalid('reason', 'required', 'Say why the order changes');
    await p.db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('prc_orders').selectAll().where('id', '=', o.id).forUpdate().executeTakeFirstOrThrow() as Row;
      if (cur.state !== 'approved' || Number(cur.version) !== b.expectedVersion) throw conflict('version-conflict', 'Only an approved order is revised; reload');
      const lines = await trx.selectFrom('prc_order_lines').selectAll().where('order_id', '=', o.id).orderBy('seq').execute() as Row[];
      await trx.insertInto('prc_order_revisions').values({ id: toBin(uuidv7()), order_id: o.id, revision: Number(cur.revision), snapshot: JSON.stringify({ head: this.orderHead(cur), lines: lines.map((l) => ({ id: fromBin(l.id), description: l.description, unit: l.unit, qty: n(l.qty), unitPrice: n(l.unit_price) })) }),
        reason: b.reason.trim().slice(0, 1000), created_by: toBin(p.me) }).execute();
      await trx.updateTable('prc_orders').set((eb) => ({ state: 'draft', revision: Number(cur.revision) + 1, revision_reason: b.reason.trim().slice(0, 1000), request_id: null, approval_subject: null, hands: this.withHand(cur, p.me), approved_at: null, updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', o.id).execute();
      await this.audit.record(trx, ctx, { action: 'procurement.order.revised', objectModule: 'procurement', objectType: 'order', objectId: id, changes: { from: Number(cur.revision), reason: b.reason.trim() } });
    });
  }
  async cancelOrder(ctx: RequestContext, id: string, expectedVersion: number) {
    const db0 = this.database.tenant(ctx);
    const o = await db0.selectFrom('prc_orders').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!o) throw notFound();
    const p = await this.place(ctx, fromBin(o.legal_entity_id), o.project_id ? fromBin(o.project_id) : null, ['manage']);
    const u = await p.db.updateTable('prc_orders').set((eb) => ({ state: 'cancelled', updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', o.id).where('state', 'in', ['draft', 'returned']).where('revision', '=', 0).where('version', '=', expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Only a draft never approved is cancelled; reload');
    await this.audit.record(p.db, ctx, { action: 'procurement.order.cancelled', objectModule: 'procurement', objectType: 'order', objectId: id, changes: {} });
  }

  /* ---------------------------------------------------------------- for inventory's receipts against an order */
  /* the approved order and its lines, locked in the receipt's transaction: the price and what is left to receive */
  async lockForReceipt(trx: Kysely<any>, orderId: Buffer, lineIds: Buffer[]): Promise<{ order: { legalEntityId: string; projectId: string | null; supplierCode: string; supplierName: string | null; currency: string; buyer: string | null; hands: string[]; number: string | null; state: string }; lines: Map<string, { itemId: string | null; unitPrice: number; left: number; received: number; invoiced: number; unit: string }> }> {
    const o = await trx.selectFrom('prc_orders').selectAll().where('id', '=', orderId).forUpdate().executeTakeFirst() as Row | undefined;
    if (!o) throw invalid('orderId', 'unknown', 'Unknown order');
    const ls = lineIds.length ? await trx.selectFrom('prc_order_lines').selectAll().where('order_id', '=', orderId).where('id', 'in', lineIds).orderBy('id').forUpdate().execute() as Row[] : [];
    return {
      order: { legalEntityId: fromBin(o.legal_entity_id), projectId: o.project_id ? fromBin(o.project_id) : null, supplierCode: o.supplier_code, supplierName: o.supplier_name ?? null, currency: o.currency, buyer: o.created_by ? fromBin(o.created_by) : null, hands: this.hands(o), number: o.number ?? null, state: o.state },
      lines: new Map(ls.map((l) => [fromBin(l.id), { itemId: l.item_id ? fromBin(l.item_id) : null, unitPrice: n(l.unit_price), left: n(l.qty) - n(l.received_qty), received: n(l.received_qty), invoiced: n(l.invoiced_qty), unit: l.unit as string }])),
    };
  }
  /* PRC-03 / INV-02, in one place (E-09 audit EXT-01): an order is received only while approved, and never by anyone
     who created, edited or submitted it */
  receiptDuty(order: { state: string; buyer: string | null; hands: string[] }, me: string): null | 'invalid-state' | 'four-eyes' {
    if (order.state !== 'approved') return 'invalid-state';
    if (dutyIssue({ step: 'accept-receipt', actor: me, buyer: order.buyer }) || order.hands.includes(me)) return 'four-eyes';
    return null;
  }
  /* what a posted receipt (positive) or its reversal (negative) adds to the received quantity of an order line */
  async addReceived(trx: Kysely<any>, lineId: Buffer, qty: number): Promise<void> {
    await trx.updateTable('prc_order_lines').set((eb) => ({ received_qty: eb('received_qty', '+', String(qty)) })).where('id', '=', lineId).execute();
  }
  /* E-09: the service lines (no item) of the approved orders of a legal entity, for equipment's external hire terms */
  async serviceLines(db: Kysely<any>, le: string) {
    const os = await db.selectFrom('prc_orders').selectAll().where('legal_entity_id', '=', toBin(le)).where('state', '=', 'approved').orderBy('number').limit(500).execute() as Row[];
    const ls = os.length ? await db.selectFrom('prc_order_lines').selectAll().where('order_id', 'in', os.map((o) => o.id)).where('item_id', 'is', null).orderBy('seq').execute() as Row[] : [];
    return ls.map((l) => { const o = os.find((x) => Buffer.compare(x.id, l.order_id) === 0)!; return { orderId: fromBin(o.id), lineId: fromBin(l.id), number: o.number as string, supplier: (o.supplier_name ?? o.supplier_code) as string, currency: o.currency as string, description: l.description as string, unit: l.unit as string, unitPrice: n(l.unit_price), qty: n(l.qty), left: n(l.qty) - n(l.received_qty) }; });
  }
  /* the approved orders a warehouse of this legal entity may receive against, with what is left (for the receipt form) */
  async openForReceipt(ctx: RequestContext, le: string) {
    const db = this.database.tenant(ctx);
    const os = await db.selectFrom('prc_orders').selectAll().where('legal_entity_id', '=', toBin(le)).where('state', '=', 'approved').orderBy('number').limit(500).execute() as Row[];
    const ls = os.length ? await db.selectFrom('prc_order_lines').selectAll().where('order_id', 'in', os.map((o) => o.id)).where('item_id', 'is not', null).orderBy('seq').execute() as Row[] : [];
    return os.map((o) => ({ id: fromBin(o.id), number: o.number as string, supplierName: (o.supplier_name ?? o.supplier_code) as string, projectId: o.project_id ? fromBin(o.project_id) : null,
      lines: ls.filter((l) => Buffer.compare(l.order_id, o.id) === 0).map((l) => ({ id: fromBin(l.id), itemId: fromBin(l.item_id), description: l.description as string, unit: l.unit as string, unitPrice: n(l.unit_price), left: n(l.qty) - n(l.received_qty) })).filter((l) => l.left > 0) }))
      .filter((o) => o.lines.length);
  }
}
