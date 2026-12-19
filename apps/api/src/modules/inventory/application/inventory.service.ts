/* Inventory P0 (docs/research/rnd/INVENTORY-PURCHASING.md): items, warehouses, stock documents posted into immutable
   moves, the balance of each item in each warehouse, and the stock card. Rights by place (the warehouse's legal entity
   and project). The rules are pure, in @pax/domain inventory.ts. A posted document is never edited, only reversed by
   another. With finance (entitled, and the legal entity keeps books) a posted document asks finance for its voucher by
   role (requestPosting), in the same transaction and idempotently; without it the stock is kept all the same.

   Concurrency: posting locks the document, then every balance it touches in one fixed order (warehouse, item), and runs
   in READ COMMITTED like finance's writers, so two postings never both take the same stock. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { dutyIssue, kardex, moveSign, projectDetailCode, roundTo, stockIn, stockOut, type Balance, type MoveKind, type PostingRole } from '@pax/domain';
import { hasEntitlement, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, applyScope } from '../../company-core/public-api';
import { NumberingService } from '../../numbering/public-api';
import { PlatformService } from '../../platform/public-api';
import { FinanceService } from '../../finance/public-api';
import { ProcurementService } from '../../procurement/public-api';
import { DocumentsService } from '../../documents/public-api';
import { UnitsService, type CutBody, type LineUnits } from './units.service';
import type { QualityState } from '@pax/domain';

type Row = Record<string, any>;
const P = { view: 'inventory.stock.view', receive: 'inventory.stock.receive', issue: 'inventory.stock.issue', count: 'inventory.stock.count', adjust: 'inventory.stock.adjust', settings: 'inventory.settings.manage' } as const;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
const conflict = (slug: string, title: string, issues: string[] = []) => new ProblemException(409, slug, title, {}, issues.map((m) => ({ path: 'inventory', message: m })));
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
/* INV-08: the server's day; the 'latest time zone' day is only a bound for refusing future dates, never a document's date */
const today = () => new Date().toISOString().slice(0, 10);
/* the bound for 'not in the future': the day already begun in the latest time zone */
const latestDay = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
/* the currency's minor unit: the rial and the toman keep none */
const dpOf = (currency: string) => (['IRR', 'IRT'].includes(currency) ? 0 : 2);

export type DocKind = 'receipt' | 'issue' | 'transfer' | 'return-in' | 'return-supplier' | 'scrap';
export const DOC_KINDS: readonly DocKind[] = ['receipt', 'issue', 'transfer', 'return-in', 'return-supplier', 'scrap'];
const NEEDS: Record<DocKind, keyof typeof P> = { receipt: 'receive', issue: 'issue', transfer: 'issue', 'return-in': 'receive', 'return-supplier': 'issue', scrap: 'adjust' };
export type WarehouseKind = 'central' | 'site' | 'transit' | 'quarantine' | 'consigned';
export interface ItemBody { code: string; name: string; unit: string; group?: string | null; stocked?: boolean; taxCode?: string | null; reorder?: { dailyUse: number; leadDays: number; safetyDays: number } | null; unitTracked?: boolean; heatTraced?: boolean }
export interface WarehouseBody { legalEntityId: string; projectId?: string | null; code: string; name: string; kind: WarehouseKind; keepers?: string[] }
export interface DocLine { itemId: string; qty: number; unitCost?: number | null; orderLineId?: string | null; sourceLineId?: string | null; note?: string | null; units?: LineUnits | null }
export interface DocBody { warehouseId: string; kind: DocKind; docDate: string; toWarehouseId?: string | null; projectId?: string | null; activityId?: string | null; partyCode?: string | null; partyName?: string | null; deliveryRef?: string | null; reason?: string | null; note?: string | null; orderId?: string | null; lines: DocLine[] }

interface Place { db: Kysely<any>; me: string; can: Record<keyof typeof P, boolean> }

@Injectable()
export class InventoryService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(ProcurementService) private readonly procurement: ProcurementService,
    @Inject(UnitsService) private readonly units: UnitsService,
    @Inject(DocumentsService) private readonly docs: DocumentsService,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Stock is kept by people'); return ctx.actor.userId; }

  /* the rights at a place: the legal entity and, if any, the project (its org unit from company-core) */
  private async place(ctx: RequestContext, le: string, projectId: string | null, need: (keyof typeof P)[] = ['view']): Promise<Place> {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    let orgUnitId: string | null = null;
    if (projectId) {
      const p = await db.selectFrom('core_projects').select(['legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
      if (!p || fromBin(p.legal_entity_id) !== le) throw invalid('projectId', 'unknown', 'A project of this legal entity');
      orgUnitId = p.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null;
    }
    const scope = { projectId, legalEntityId: le, orgUnitId } as never;
    const keys = Object.keys(P) as (keyof typeof P)[];
    const got = await Promise.all(keys.map(async (k) => (await this.authz.check(ctx, P[k], scope)).allowed));
    const can = Object.fromEntries(keys.map((k, i) => [k, got[i]!])) as Record<keyof typeof P, boolean>;
    can.view = can.view || can.receive || can.issue || can.count || can.adjust || can.settings;
    /* AUD-RD #20: quality control sees the pieces of a place it decides on (their heat, certificates and state), nothing more */
    if (!can.view && need.every((k) => k === 'view')) can.view = (await this.authz.check(ctx, await this.qualityPerm(ctx), scope)).allowed;
    for (const k of need) if (!can[k]) throw denied(k === 'view' ? 'Not on the stock of this place' : `Needs ${P[k]}`);
    return { db, me, can };
  }
  /* the project an issue goes to (or a return comes from): of the warehouse's legal entity and one the user may see */
  private async targetProject(ctx: RequestContext, db: Kysely<any>, le: string, projectId: string | null) {
    if (!projectId) return;
    const pr = await db.selectFrom('core_projects').select(['legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    if (!pr || fromBin(pr.legal_entity_id) !== le) throw invalid('projectId', 'unknown', 'A project of the warehouse\'s legal entity');
    const scope = { projectId, legalEntityId: le, orgUnitId: pr.responsible_org_unit_id ? fromBin(pr.responsible_org_unit_id) : null } as never;
    if (!(await this.authz.check(ctx, 'company-core.project.view', scope)).allowed && !(await this.authz.check(ctx, P.issue, scope)).allowed) throw denied('Not on the project it goes to');
  }
  private async withFinance(db: Kysely<any>, ctx: RequestContext, le: string) {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    return !!snap && hasEntitlement(snap, 'finance') && (await this.finance.hasBooks(db, le));
  }
  private async currencyOf(db: Kysely<any>, le: string): Promise<string> {
    const r = await db.selectFrom('core_legal_entities').select('currency').where('id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    if (!r) throw invalid('legalEntityId', 'unknown', 'Unknown legal entity');
    return String(r.currency);
  }

  /* the places where one may set up warehouses (legal entities and projects), and whether one keeps the items */
  /* F-013: the receipts of a project's goods in a period (the monthly report's materials received) */
  async receiptsBetween(db: Kysely<any>, projectId: string, from: string, to: string): Promise<{ date: string; ref: string | null; title: string }[]> {
    const rows = await db.selectFrom('inv_documents').select(['doc_date', 'number', 'party_code', 'party_name', 'delivery_ref']).where('project_id', '=', toBin(projectId)).where('kind', '=', 'receipt').where('doc_date', '>=', from).where('doc_date', '<=', to).where('state', '=', 'posted').orderBy('doc_date').limit(500).execute() as Row[];
    return rows.map((d) => ({ date: day(d.doc_date)!, ref: d.number ?? null, title: [d.party_name ?? d.party_code, d.delivery_ref].filter(Boolean).join(' · ') }));
  }

  /* F-020: the receipts of a project's goods on a day (site shows them in the daily report of a procurement unit) */
  async dayReceipts(db: Kysely<any>, projectId: string, date: string): Promise<{ ref: string | null; title: string }[]> {
    const rows = await db.selectFrom('inv_documents').select(['number', 'party_code', 'party_name', 'delivery_ref']).where('project_id', '=', toBin(projectId)).where('kind', '=', 'receipt').where('doc_date', '=', date).where('state', '=', 'posted').orderBy('number').limit(200).execute() as Row[];
    return rows.map((d) => ({ ref: d.number ?? null, title: [d.party_name ?? d.party_code, d.delivery_ref].filter(Boolean).join(' · ') }));
  }

  async places(ctx: RequestContext) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const f = await this.authz.scopeFilter(ctx, P.settings);
    const ents = await applyScope(db.selectFrom('core_legal_entities as e').select(['e.id', 'e.name', 'e.currency']), f, { legalEntity: 'e.id' }).orderBy('e.name').execute() as Row[];
    const projs = await applyScope(db.selectFrom('core_projects as p').select(['p.id', 'p.code', 'p.name', 'p.legal_entity_id']).where('p.status', '!=', 'archived'), f, { legalEntity: 'p.legal_entity_id', project: 'p.id' }).orderBy('p.code').limit(1000).execute() as Row[];
    const items = (await this.authz.check(ctx, P.settings, { projectId: null, legalEntityId: null, orgUnitId: null } as never)).allowed;
    /* INV-04: the projects one may issue to or take back from (for the document window), apart from the warehouse set-up places */
    const tg = new Map<string, Row>();
    for (const perm of [P.issue, P.receive]) {
      const ft = await this.authz.scopeFilter(ctx, perm);
      for (const x of await applyScope(db.selectFrom('core_projects as p').select(['p.id', 'p.code', 'p.name', 'p.legal_entity_id']).where('p.status', '!=', 'archived'), ft, { legalEntity: 'p.legal_entity_id', project: 'p.id' }).orderBy('p.code').limit(1000).execute() as Row[]) tg.set(fromBin(x.id), x);
    }
    return { entities: ents.map((e) => ({ id: fromBin(e.id), name: e.name as string, currency: e.currency as string })), projects: projs.map((x) => ({ id: fromBin(x.id), code: x.code as string, name: x.name as string, legalEntityId: fromBin(x.legal_entity_id) })), canItems: items,
      targets: [...tg.values()].map((x) => ({ id: fromBin(x.id), code: x.code as string, name: x.name as string, legalEntityId: fromBin(x.legal_entity_id) })) };
  }

  /* ---------------------------------------------------------------- items (the company's catalogue) */
  async items(ctx: RequestContext, q: { search?: string } = {}) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    let s = db.selectFrom('inv_items').selectAll().orderBy('code').limit(2000);
    if (q.search?.trim()) { const t = `%${q.search.trim()}%`; s = s.where((eb) => eb.or([eb('code', 'like', t), eb('name', 'like', t)])); }
    return { items: (await s.execute()).map((r) => this.itemView(r)) };
  }
  private itemView(r: Row) {
    return { id: fromBin(r.id), code: r.code as string, name: r.name as string, unit: r.unit as string, group: (r.item_group ?? null) as string | null, stocked: Boolean(r.stocked), taxCode: (r.tax_code ?? null) as string | null,
      reorder: r.reorder_daily_use === null ? null : { dailyUse: n(r.reorder_daily_use), leadDays: n(r.reorder_lead_days), safetyDays: n(r.reorder_safety_days) }, status: r.status as string, unitTracked: Boolean(r.unit_tracked), heatTraced: Boolean(r.heat_traced), version: Number(r.version) };
  }
  /* items are the company's: whoever manages the settings of any place may keep them */
  private async settingsAnywhere(ctx: RequestContext) {
    const me = this.me(ctx);
    if (!(await this.authz.check(ctx, P.settings, { projectId: null, legalEntityId: null, orgUnitId: null } as never)).allowed) throw denied(`Needs ${P.settings}`);
    return me;
  }
  async saveItem(ctx: RequestContext, id: string | null, b: ItemBody & { expectedVersion?: number }) {
    const me = await this.settingsAnywhere(ctx);
    const db = this.database.tenant(ctx);
    const cols = { code: b.code.trim().toUpperCase(), name: b.name.trim(), unit: b.unit.trim(), item_group: b.group?.trim() || null, stocked: b.stocked ?? true, tax_code: b.taxCode?.trim() || null,
      reorder_daily_use: b.reorder ? String(b.reorder.dailyUse) : null, reorder_lead_days: b.reorder?.leadDays ?? null, reorder_safety_days: b.reorder?.safetyDays ?? null, unit_tracked: !!b.unitTracked || !!b.heatTraced, heat_traced: !!b.heatTraced };
    /* INV-x: tracking by unit is chosen before the item first moves; afterwards its stock would not match its units */
    /* AUD-RD #20: so is keeping it by heat (a heat is kept on each unit, so an item kept by heat is kept by unit) */
    if (id) { const cur = await db.selectFrom('inv_items').select(['unit_tracked', 'heat_traced']).where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
      if (cur && (Boolean(cur.unit_tracked) !== cols.unit_tracked || Boolean(cur.heat_traced) !== cols.heat_traced) && await db.selectFrom('inv_moves').select('id').where('item_id', '=', toBin(id)).limit(1).executeTakeFirst()) throw conflict('has-moves', 'Tracking by unit is set before the item first moves'); }
    const dup = await db.selectFrom('inv_items').select('id').where('code', '=', cols.code).executeTakeFirst() as Row | undefined;
    if (dup && (!id || fromBin(dup.id) !== id)) throw conflict('duplicate-code', 'An item with this code exists');
    if (!id) {
      const nid = uuidv7();
      await db.insertInto('inv_items').values({ id: toBin(nid), ...cols, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(db, ctx, { action: 'inventory.item.created', objectModule: 'inventory', objectType: 'item', objectId: nid, changes: cols });
      return { id: nid };
    }
    const u = await db.updateTable('inv_items').set((eb) => ({ ...cols, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', toBin(id)).where('version', '=', b.expectedVersion ?? -1).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
    await this.audit.record(db, ctx, { action: 'inventory.item.updated', objectModule: 'inventory', objectType: 'item', objectId: id, changes: cols });
    return { id };
  }

  /* ---------------------------------------------------------------- AUD-RD #20 (MAT-1): heats, certificates, cuts, quality */
  private at() { return new Date().toISOString().slice(0, 23).replace('T', ' '); }
  private async unitPlace(ctx: RequestContext, unitId: string, need: (keyof typeof P)[]) {
    const db0 = this.database.tenant(ctx);
    const r = await this.units.unitRow(db0, unitId);
    if (!r) throw notFound();
    const w = await this.warehouseRow(db0, fromBin(r.warehouse_id));
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null, need);
    return { r, w, p };
  }
  /* the quality right at a place: quality decisions are QA's (quality.record.manage), not the storekeeper's; a company
     without the quality module leaves them to the inventory manager (inventory.stock.adjust), never to the storekeeper */
  private async qualityPerm(ctx: RequestContext): Promise<string> {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    return snap && hasEntitlement(snap, 'quality') ? 'quality.record.manage' : P.adjust;
  }
  private async canQuality(ctx: RequestContext, le: string, projectId: string | null): Promise<boolean> {
    return (await this.authz.check(ctx, await this.qualityPerm(ctx), { projectId, legalEntityId: le, orgUnitId: null } as never)).allowed;
  }
  private async qualityRight(ctx: RequestContext, w: Row) {
    if (!(await this.canQuality(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null))) throw denied(`Needs ${await this.qualityPerm(ctx)}`);
  }
  /* a cut (by whoever issues stock at the place); its kerf and scrap become a loss piece and a scrap document drafted for it,
     posted by the inventory manager (a stock loss is not booked by who cut) */
  async cutUnit(ctx: RequestContext, unitId: string, b: CutBody) {
    const { r, w, p } = await this.unitPlace(ctx, unitId, ['issue']);
    if (w.status !== 'active') throw conflict('invalid-state', 'The warehouse is closed');
    if (b.cutOn > latestDay()) throw conflict('future-date', 'A cut is not dated in the future', ['future-date']);
    const item = await p.db.selectFrom('inv_items').select(['id', 'unit', 'code']).where('id', '=', r.item_id).executeTakeFirstOrThrow() as Row;
    return p.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const at = this.at();
      const res = await this.units.cut(trx, unitId, b, String(item.unit), p.me, at);
      if (res.replay) return { cutId: res.cutId, replay: true, children: [], scrapDocumentId: null };
      let scrapDocumentId: string | null = null;
      if (res.loss) {
        scrapDocumentId = uuidv7();
        await trx.insertInto('inv_documents').values({ id: toBin(scrapDocumentId), legal_entity_id: w.legal_entity_id, warehouse_id: w.id, to_warehouse_id: null, kind: 'scrap', number: null, doc_date: b.cutOn, project_id: null, activity_id: null, party_code: null, party_name: null, order_id: null,
          delivery_ref: null, reason: `Cut ${r.serial}: kerf ${b.kerfMm} mm, scrap ${b.scrapMm} mm`.slice(0, 1000), note: null, state: 'draft', created_by: toBin(p.me), updated_by: toBin(p.me) }).execute();
        await this.insertLines(trx, scrapDocumentId, [{ itemId: fromBin(item.id), qty: res.loss.qty, units: { out: [{ unitId: res.loss.unitId, qty: res.loss.qty }] } }], p.me);
      }
      await this.audit.record(trx, ctx, { action: 'inventory.unit.cut', objectModule: 'inventory', objectType: 'unit', objectId: unitId, changes: { cut: res.cutId, children: res.children.map((c) => c.serial), kerfMm: b.kerfMm, scrapMm: b.scrapMm, scrapDocumentId } });
      return { cutId: res.cutId, replay: false, children: res.children, scrapDocumentId };
    });
  }
  async setUnitQuality(ctx: RequestContext, unitId: string, b: { to: QualityState; reason?: string | null }) {
    const { w, p } = await this.unitPlace(ctx, unitId, ['view']);
    await this.qualityRight(ctx, w);
    return p.db.transaction().execute(async (trx) => {
      const res = await this.units.setQuality(trx, unitId, b.to, b.reason ?? null, p.me, this.at());
      await this.audit.record(trx, ctx, { action: 'inventory.unit.quality', objectModule: 'inventory', objectType: 'unit', objectId: unitId, changes: { from: res.from, to: res.to, reason: b.reason ?? null } });
      return res;
    });
  }
  async verifyUnitMark(ctx: RequestContext, unitId: string) {
    const { w, p } = await this.unitPlace(ctx, unitId, ['view']);
    await this.qualityRight(ctx, w);
    await p.db.transaction().execute(async (trx) => {
      await this.units.verifyMark(trx, unitId, p.me, this.at());
      await this.audit.record(trx, ctx, { action: 'inventory.unit.mark-verified', objectModule: 'inventory', objectType: 'unit', objectId: unitId, changes: {} });
    });
  }
  /* the certificates of a legal entity, with the heats each covers */
  async certificates(ctx: RequestContext, le: string) {
    const p = await this.place(ctx, le, null, ['view']);
    /* AUD-RD #20: each certificate's file (the documents service keeps its SHA-256 and checks it at every read) */
    const items = await this.units.certificates(p.db, le);
    const withFiles = await Promise.all(items.map(async (c) => ({ ...c, files: (await this.docs.list(p.db, { module: 'inventory', type: 'certificate', id: c.id }, 'attachment')).map((f) => ({ id: f.id, name: f.name, size: f.size })) })));
    return { items: withFiles, can: { save: p.can.receive, revoke: await this.canQuality(ctx, le, null) } };
  }
  async saveCertificate(ctx: RequestContext, b: { legalEntityId: string; issuer: string; number: string; revision?: string | null; type?: string | null; issuedOn?: string | null; sha256?: string | null; fileId?: string | null; heats: { maker?: string | null; heatNo: string; grade?: string | null }[] }) {
    const p = await this.place(ctx, b.legalEntityId, null, ['receive']);
    return p.db.transaction().execute(async (trx) => {
      const res = await this.units.saveCertificate(trx, toBin(b.legalEntityId), b, p.me, this.at());
      /* the certificate's file, uploaded by the person (a pending file), linked to the certificate; a second file replaces it */
      if (b.fileId) await this.docs.sync(trx, ctx, { module: 'inventory', type: 'certificate', id: res.id }, 'attachment', [b.fileId]);
      await this.audit.record(trx, ctx, { action: res.created ? 'inventory.certificate.created' : 'inventory.certificate.linked', objectModule: 'inventory', objectType: 'certificate', objectId: res.id, changes: { issuer: b.issuer, number: b.number, revision: b.revision ?? '0', heats: b.heats.map((h) => `${h.maker ?? '?'}|${h.heatNo}`) } });
      return res;
    });
  }
  private async certificatePlace(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const c = await db0.selectFrom('inv_certificates').select(['legal_entity_id']).where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!c) throw notFound();
    const le = fromBin(c.legal_entity_id);
    return { le, p: await this.place(ctx, le, null, ['view']) };
  }
  async certificateFile(ctx: RequestContext, id: string, fileId: string) {
    await this.certificatePlace(ctx, id);
    return this.docs.read(ctx, fileId, { module: 'inventory', type: 'certificate', id });
  }
  async certificateImpact(ctx: RequestContext, id: string) {
    const { p } = await this.certificatePlace(ctx, id);
    return this.units.impact(p.db, id);
  }
  async revokeCertificate(ctx: RequestContext, id: string, b: { reason: string }) {
    const { le, p } = await this.certificatePlace(ctx, id);
    if (!(await this.canQuality(ctx, le, null))) throw denied(`Needs ${await this.qualityPerm(ctx)}`);
    return p.db.transaction().execute(async (trx) => {
      const res = await this.units.revoke(trx, id, b.reason, p.me, this.at());
      await this.audit.record(trx, ctx, { action: 'inventory.certificate.revoked', objectModule: 'inventory', objectType: 'certificate', objectId: id, changes: { reason: b.reason, heats: res.heats.filter((h) => h.others === 0).map((h) => h.heatNo), units: res.units.length, held: res.held.length } });
      return res;
    });
  }

  /* ---------------------------------------------------------------- INV-x: units and reservations */
  async unitsOf(ctx: RequestContext, q: { warehouseId: string; itemId?: string | null; withEmpty?: boolean }) {
    const db0 = this.database.tenant(ctx);
    const w = await this.warehouseRow(db0, q.warehouseId);
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null, ['view']);
    return { items: await this.units.list(p.db, { warehouseIds: [q.warehouseId], itemId: q.itemId ?? null, withEmpty: q.withEmpty }), can: { reserve: p.can.issue } };
  }
  async unit(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const r = await this.units.unitRow(db0, id);
    if (!r) throw notFound();
    const w = await this.warehouseRow(db0, fromBin(r.warehouse_id));
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null, ['view']);
    const item = await p.db.selectFrom('inv_items').selectAll().where('id', '=', r.item_id).executeTakeFirstOrThrow() as Row;
    const quality = await this.canQuality(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null);
    return { ...(await this.units.detail(p.db, id))!, item: this.itemView(item), warehouse: { id: fromBin(w.id), code: w.code as string, name: w.name as string, legalEntityId: fromBin(w.legal_entity_id) }, can: { reserve: p.can.issue, cut: p.can.issue, quality, adjust: p.can.adjust } };
  }
  async reserve(ctx: RequestContext, unitId: string, b: { qty: number; owner: { module: string; type: string; id: string; ref?: string | null }; note?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const r = await this.units.unitRow(db0, unitId);
    if (!r) throw notFound();
    const w = await this.warehouseRow(db0, fromBin(r.warehouse_id));
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null, ['issue']);
    return p.db.transaction().execute(async (trx) => {
      const id = await this.units.reserve(trx, unitId, b, p.me);
      await this.audit.record(trx, ctx, { action: 'inventory.unit.reserved', objectModule: 'inventory', objectType: 'unit', objectId: unitId, changes: { qty: b.qty, owner: b.owner } });
      return { id };
    });
  }
  async releaseReservation(ctx: RequestContext, reservationId: string) {
    const db0 = this.database.tenant(ctx);
    const res = await db0.selectFrom('inv_reservations').select('unit_id').where('id', '=', toBin(reservationId)).executeTakeFirst() as Row | undefined;
    if (!res) throw notFound();
    const r = (await this.units.unitRow(db0, fromBin(res.unit_id)))!;
    const w = await this.warehouseRow(db0, fromBin(r.warehouse_id));
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null, ['issue']);
    await p.db.transaction().execute(async (trx) => {
      await this.units.release(trx, reservationId, p.me);
      await this.audit.record(trx, ctx, { action: 'inventory.unit.released', objectModule: 'inventory', objectType: 'unit', objectId: fromBin(r.id), changes: { reservationId } });
    });
  }

  /* WF-3 (WORK-FRONTS.md §6.6): a cut cable takes its length from the drum reserved for its package by a cutting plan that
     another person approved; that approval is the authority, so the one who records the cut on site needs no stock right.
     Never more than is left on the reservation (a longer cut needs a new plan). Drafted and posted at once. */
  async issueReserved(ctx: RequestContext, b: { reservationId: string; qty: number; projectId: string; docDate: string; note?: string | null; authority: { kind: 'site.cut-plan'; id: string; version: number } }): Promise<{ id: string; number: string }> {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    const r = await db.selectFrom('inv_reservations').selectAll().where('id', '=', toBin(b.reservationId)).executeTakeFirst() as Row | undefined;
    if (!r || r.state !== 'active') throw conflict('reservation-unknown', 'No such active reservation', ['reservation-unknown']);
    /* the authority is checkable: the reservation was made by the approval of this very plan (its id kept on it) */
    if (r.note !== `${b.authority.kind}:${b.authority.id}`) throw denied('The reservation does not belong to the approved plan named');
    if (b.qty > n(r.qty) + 1e-6) throw conflict('over-reservation', 'Longer than what is left reserved: plan again', [`over-reservation:${n(r.qty)}`]);
    const u = (await this.units.unitRow(db, fromBin(r.unit_id)))!;
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('inv_documents').values({ id: toBin(id), legal_entity_id: u.legal_entity_id, warehouse_id: u.warehouse_id, to_warehouse_id: null, kind: 'issue', number: null, doc_date: b.docDate, project_id: toBin(b.projectId), activity_id: null,
        party_code: null, party_name: null, order_id: null, delivery_ref: (r.owner_ref ?? null) as string | null, reason: `${b.authority.kind}:${b.authority.id}@${b.authority.version}`, note: b.note?.trim() || null, state: 'draft', created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.insertLines(trx, id, [{ itemId: fromBin(u.item_id), qty: b.qty, units: { out: [{ unitId: fromBin(u.id), qty: b.qty, reservationId: b.reservationId }] } }], me);
      await this.audit.record(trx, ctx, { action: 'inventory.document.created', objectModule: 'inventory', objectType: 'document', objectId: id, projectId: b.projectId, changes: { kind: 'issue', byReservation: b.reservationId, authority: b.authority, actor: me, qty: b.qty } });
    });
    const res = await this.post(ctx, id, 1, { byReservation: true });
    return { id, number: res.number };
  }

  /* ---------------------------------------------------------------- warehouses */
  async warehouses(ctx: RequestContext, q: { legalEntityId?: string } = {}) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    let s = db.selectFrom('inv_warehouses').selectAll().orderBy('code');
    if (q.legalEntityId) s = s.where('legal_entity_id', '=', toBin(q.legalEntityId));
    const rows = await s.execute() as Row[];
    /* only the warehouses whose stock one may see */
    const out = [];
    for (const r of rows) {
      try { const p = await this.place(ctx, fromBin(r.legal_entity_id), r.project_id ? fromBin(r.project_id) : null); out.push({ ...this.warehouseView(r), can: p.can }); } catch { /* not on it */ }
    }
    return { items: out };
  }
  private warehouseView(r: Row) {
    return { id: fromBin(r.id), legalEntityId: fromBin(r.legal_entity_id), projectId: r.project_id ? fromBin(r.project_id) : null, code: r.code as string, name: r.name as string, kind: r.kind as WarehouseKind,
      keepers: json<string[]>(r.keepers, []), status: r.status as string, version: Number(r.version) };
  }
  private async warehouseRow(db: Kysely<any>, id: string, lock = false): Promise<Row> {
    let q = db.selectFrom('inv_warehouses').selectAll().where('id', '=', toBin(id));
    if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    return r;
  }
  async saveWarehouse(ctx: RequestContext, id: string | null, b: WarehouseBody & { expectedVersion?: number }) {
    const p = await this.place(ctx, b.legalEntityId, b.projectId ?? null, ['settings']);
    const cols = { legal_entity_id: toBin(b.legalEntityId), project_id: b.projectId ? toBin(b.projectId) : null, code: b.code.trim().toUpperCase(), name: b.name.trim(), kind: b.kind, keepers: JSON.stringify(b.keepers ?? []) };
    const dup = await p.db.selectFrom('inv_warehouses').select('id').where('legal_entity_id', '=', cols.legal_entity_id).where('code', '=', cols.code).executeTakeFirst() as Row | undefined;
    if (dup && (!id || fromBin(dup.id) !== id)) throw conflict('duplicate-code', 'A warehouse with this code exists');
    if (!id) {
      const nid = uuidv7();
      await p.db.insertInto('inv_warehouses').values({ id: toBin(nid), ...cols, created_by: toBin(p.me), updated_by: toBin(p.me) }).execute();
      await this.audit.record(p.db, ctx, { action: 'inventory.warehouse.created', objectModule: 'inventory', objectType: 'warehouse', objectId: nid, projectId: b.projectId ?? null, changes: { ...b } });
      return { id: nid };
    }
    const cur = await this.warehouseRow(p.db, id);
    /* a warehouse stays in its legal entity: its stock is that entity's */
    if (fromBin(cur.legal_entity_id) !== b.legalEntityId) throw invalid('legalEntityId', 'fixed', 'A warehouse stays in its legal entity');
    /* INV-03: the right at its present place too, and it changes project only while it holds nothing */
    await this.place(ctx, b.legalEntityId, cur.project_id ? fromBin(cur.project_id) : null, ['settings']);
    const moving = (cur.project_id ? fromBin(cur.project_id) : null) !== (b.projectId ?? null);
    if (moving && (await p.db.selectFrom('inv_balances').select('id').where('warehouse_id', '=', cur.id).where((eb) => eb.or([eb('qty', '!=', 0), eb('value', '!=', 0)])).executeTakeFirst())) throw conflict('stock-held', 'A warehouse that holds stock stays in its project: transfer the stock first');
    const u = await p.db.updateTable('inv_warehouses').set((eb) => ({ ...cols, updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', toBin(id)).where('version', '=', b.expectedVersion ?? -1).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
    await this.audit.record(p.db, ctx, { action: 'inventory.warehouse.updated', objectModule: 'inventory', objectType: 'warehouse', objectId: id, projectId: b.projectId ?? null, changes: { ...b } });
    return { id };
  }

  /* ---------------------------------------------------------------- stock and the stock card */
  async stock(ctx: RequestContext, warehouseId: string) {
    const db0 = this.database.tenant(ctx);
    const w = await this.warehouseRow(db0, warehouseId);
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null);
    const rows = await p.db.selectFrom('inv_balances as b').innerJoin('inv_items as i', 'i.id', 'b.item_id').select(['b.item_id', 'b.qty', 'b.value', 'i.code', 'i.name', 'i.unit'])
      .where('b.warehouse_id', '=', w.id).orderBy('i.code').execute() as Row[];
    const items = rows.filter((r) => n(r.qty) !== 0 || n(r.value) !== 0).map((r) => ({ itemId: fromBin(r.item_id), code: r.code as string, name: r.name as string, unit: r.unit as string, qty: n(r.qty), value: n(r.value), average: n(r.qty) > 0 ? n(r.value) / n(r.qty) : null }));
    return { warehouse: { ...this.warehouseView(w), can: p.can }, currency: await this.currencyOf(p.db, fromBin(w.legal_entity_id)), items, total: items.reduce((s, x) => s + x.value, 0) };
  }
  async card(ctx: RequestContext, warehouseId: string, itemId: string) {
    const db0 = this.database.tenant(ctx);
    const w = await this.warehouseRow(db0, warehouseId);
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null);
    const item = await p.db.selectFrom('inv_items').selectAll().where('id', '=', toBin(itemId)).executeTakeFirst() as Row | undefined;
    if (!item) throw notFound();
    const moves = await p.db.selectFrom('inv_moves as m').innerJoin('inv_documents as d', 'd.id', 'm.document_id').select(['m.id', 'm.kind', 'm.qty', 'm.value', 'm.moved_on', 'm.balance_qty', 'm.balance_value', 'm.document_id', 'd.number', 'd.kind as doc_kind', 'm.project_id', 'm.created_at'])
      .where('m.warehouse_id', '=', w.id).where('m.item_id', '=', item.id).orderBy('m.moved_on').orderBy('m.created_at').orderBy('m.id').limit(5000).execute() as Row[];
    return {
      warehouse: this.warehouseView(w), item: this.itemView(item), currency: await this.currencyOf(p.db, fromBin(w.legal_entity_id)),
      moves: moves.map((m) => ({ id: fromBin(m.id), kind: m.kind as MoveKind, qty: n(m.qty), value: n(m.value), movedOn: day(m.moved_on), documentId: fromBin(m.document_id), number: (m.number ?? null) as string | null, docKind: m.doc_kind as DocKind,
        balance: { qty: n(m.balance_qty), value: n(m.balance_value) } })),
    };
  }

  /* the approved orders this warehouse may receive against, with what is left on each line (the receipt window) */
  async openOrders(ctx: RequestContext, warehouseId: string) {
    const db0 = this.database.tenant(ctx);
    const w = await this.warehouseRow(db0, warehouseId);
    await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null, ['receive']);
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    if (!snap || !hasEntitlement(snap, 'procurement')) return { items: [] };
    const all = await this.procurement.openForReceipt(ctx, fromBin(w.legal_entity_id));
    /* a site store receives the orders of its project (or of no project); a central store any order of its legal entity */
    return { items: all.filter((o) => !w.project_id || !o.projectId || o.projectId === fromBin(w.project_id)) };
  }

  /* ---------------------------------------------------------------- stock documents */
  async documents(ctx: RequestContext, q: { warehouseId: string; kind?: DocKind }) {
    const db0 = this.database.tenant(ctx);
    const w = await this.warehouseRow(db0, q.warehouseId);
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null);
    let s = p.db.selectFrom('inv_documents').selectAll().where((eb) => eb.or([eb('warehouse_id', '=', w.id), eb('to_warehouse_id', '=', w.id)])).orderBy('doc_date', 'desc').orderBy('created_at', 'desc').limit(1000);
    if (q.kind) s = s.where('kind', '=', q.kind);
    const rows = await s.execute() as Row[];
    return { warehouse: { ...this.warehouseView(w), can: p.can }, items: rows.map((r) => this.docHead(r)) };
  }
  private docHead(r: Row) {
    return { id: fromBin(r.id), legalEntityId: fromBin(r.legal_entity_id), warehouseId: fromBin(r.warehouse_id), toWarehouseId: r.to_warehouse_id ? fromBin(r.to_warehouse_id) : null, kind: r.kind as DocKind, number: (r.number ?? null) as string | null,
      docDate: day(r.doc_date)!, projectId: r.project_id ? fromBin(r.project_id) : null, activityId: r.activity_id ? fromBin(r.activity_id) : null, partyCode: (r.party_code ?? null) as string | null, partyName: (r.party_name ?? null) as string | null,
      orderId: r.order_id ? fromBin(r.order_id) : null, deliveryRef: (r.delivery_ref ?? null) as string | null, reason: (r.reason ?? null) as string | null, note: (r.note ?? null) as string | null, state: r.state as 'draft' | 'posted' | 'cancelled',
      postedAt: r.posted_at ? new Date(r.posted_at).toISOString() : null, reversesId: r.reverses_id ? fromBin(r.reverses_id) : null, reversedById: r.reversed_by_id ? fromBin(r.reversed_by_id) : null, voucherId: r.voucher_id ? fromBin(r.voucher_id) : null, version: Number(r.version) };
  }
  async document(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const d = await db0.selectFrom('inv_documents').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!d) throw notFound();
    const w = await this.warehouseRow(db0, fromBin(d.warehouse_id));
    const p = await this.place(ctx, fromBin(w.legal_entity_id), w.project_id ? fromBin(w.project_id) : null);
    const lines = await p.db.selectFrom('inv_document_lines as l').innerJoin('inv_items as i', 'i.id', 'l.item_id').select(['l.id', 'l.seq', 'l.item_id', 'l.qty', 'l.unit_cost', 'l.value', 'l.note', 'l.returned_qty', 'l.source_line_id', 'i.code', 'i.name', 'i.unit'])
      .where('l.document_id', '=', d.id).orderBy('l.seq').execute() as Row[];
    return { document: { ...this.docHead(d), lines: lines.map((l) => ({ id: fromBin(l.id), itemId: fromBin(l.item_id), code: l.code as string, name: l.name as string, unit: l.unit as string, qty: n(l.qty), unitCost: l.unit_cost === null ? null : n(l.unit_cost), value: l.value === null ? null : n(l.value), note: (l.note ?? null) as string | null, returnedQty: n(l.returned_qty), sourceLineId: l.source_line_id ? fromBin(l.source_line_id) : null })) },
      warehouse: { ...this.warehouseView(w), can: p.can }, currency: await this.currencyOf(p.db, fromBin(w.legal_entity_id)) };
  }

  /* the checks of a draft that need no lock: the kind's fields, the lines, the items */
  private async checkDraft(db: Kysely<any>, w: Row, b: DocBody) {
    if (!DOC_KINDS.includes(b.kind)) throw invalid('kind', 'unknown', 'Unknown kind');
    if (!b.lines.length) throw invalid('lines', 'empty', 'At least one line');
    if (b.kind === 'transfer') {
      if (!b.toWarehouseId || b.toWarehouseId === fromBin(w.id)) throw invalid('toWarehouseId', 'required', 'A transfer goes to another warehouse');
      const to = await this.warehouseRow(db, b.toWarehouseId);
      /* the stock of one legal entity; between entities it is a sale and a purchase */
      if (Buffer.compare(to.legal_entity_id, w.legal_entity_id) !== 0) throw invalid('toWarehouseId', 'other-entity', 'A transfer stays in one legal entity');
    }
    if (b.orderId && b.kind !== 'receipt') throw invalid('orderId', 'receipt-only', 'Only a receipt is made against an order');
    if (b.kind === 'receipt' && !b.orderId && !b.reason?.trim()) throw invalid('reason', 'required', 'A receipt without an order says why');
    if (b.orderId) {
      /* against an approved order of the same legal entity: each line one of its lines, of the same item (price and what is left are checked when posted) */
      if (b.lines.some((l) => !l.orderLineId)) throw invalid('lines', 'order-line', 'Each line names its order line');
      const got = await this.procurement.lockForReceipt(db, toBin(b.orderId), b.lines.map((l) => toBin(l.orderLineId!)));
      if (got.order.legalEntityId !== fromBin(w.legal_entity_id)) throw invalid('orderId', 'other-entity', 'An order of this legal entity');
      if (got.order.state !== 'approved') throw conflict('invalid-state', 'Only an approved order is received');
      for (const [i, l] of b.lines.entries()) { const ol = got.lines.get(l.orderLineId!); if (!ol || ol.itemId !== l.itemId) throw invalid(`lines.${i}.orderLineId`, 'mismatch', 'The line of the order for this item'); }
    }
    if ((b.kind === 'issue' || b.kind === 'return-in') && !b.projectId) throw invalid('projectId', 'required', 'An issue goes to a project');
    /* INV-05, INV-06: a return names the line it returns (a receipt line, an issue line of this warehouse) and comes at its cost, never at a price typed */
    if (b.kind === 'return-supplier' || b.kind === 'return-in') {
      const want = b.kind === 'return-supplier' ? 'receipt' : 'issue';
      for (const [i, l] of b.lines.entries()) {
        if (!l.sourceLineId) throw invalid(`lines.${i}.sourceLineId`, 'required', `A return names the ${want} line it returns`);
        const src = await db.selectFrom('inv_document_lines as l').innerJoin('inv_documents as d', 'd.id', 'l.document_id').select(['l.item_id', 'd.kind', 'd.state', 'd.warehouse_id', 'd.project_id', 'd.reverses_id', 'd.reversed_by_id'])
          .where('l.id', '=', toBin(l.sourceLineId)).executeTakeFirst() as Row | undefined;
        if (!src || src.kind !== want || src.state !== 'posted' || src.reverses_id || src.reversed_by_id || Buffer.compare(src.warehouse_id, w.id) !== 0 || fromBin(src.item_id) !== l.itemId) throw invalid(`lines.${i}.sourceLineId`, 'mismatch', `A posted ${want} line of this warehouse for this item`);
        if (b.kind === 'return-in' && (!src.project_id || fromBin(src.project_id) !== b.projectId)) throw invalid(`lines.${i}.sourceLineId`, 'project', 'A return comes from the project it was issued to');
      }
    }
    if (b.kind === 'receipt' && !b.orderId) for (const [i, l] of b.lines.entries()) if (l.unitCost === null || l.unitCost === undefined || !(l.unitCost >= 0)) throw invalid(`lines.${i}.unitCost`, 'required', 'A receipt line has its price');
    for (const [i, l] of b.lines.entries()) if (!(l.qty > 0)) throw invalid(`lines.${i}.qty`, 'positive', 'A quantity above zero');
    const ids = [...new Set(b.lines.map((l) => l.itemId))];
    const items = await db.selectFrom('inv_items').select(['id', 'stocked', 'status']).where('id', 'in', ids.map(toBin)).execute() as Row[];
    if (items.length !== ids.length) throw invalid('lines', 'unknown-item', 'Unknown item');
    if (items.some((x) => !x.stocked || x.status !== 'active')) throw invalid('lines', 'not-stocked', 'Only active stocked items move in a warehouse');
    /* INV-x: an item tracked by unit names its units (a cable drum: its number, length and printed start mark) */
    await this.units.checkDraft(db, b.kind, b.lines);
  }
  async createDocument(ctx: RequestContext, b: DocBody) {
    const db0 = this.database.tenant(ctx);
    const w = await this.warehouseRow(db0, b.warehouseId);
    /* INV-02: the right is the warehouse's place; the project an issue goes to is checked apart */
    const p = await this.place(ctx, fromBin(w.legal_entity_id), (w.project_id ? fromBin(w.project_id) : null), [NEEDS[b.kind]]);
    await this.targetProject(ctx, p.db, fromBin(w.legal_entity_id), b.projectId ?? null);
    if (w.status !== 'active') throw conflict('invalid-state', 'The warehouse is closed');
    await this.checkDraft(p.db, w, b);
    const id = uuidv7();
    await p.db.transaction().execute(async (trx) => {
      await trx.insertInto('inv_documents').values({ id: toBin(id), legal_entity_id: w.legal_entity_id, warehouse_id: w.id, to_warehouse_id: b.toWarehouseId ? toBin(b.toWarehouseId) : null, kind: b.kind, number: null, doc_date: b.docDate,
        project_id: b.projectId ? toBin(b.projectId) : null, activity_id: b.activityId ? toBin(b.activityId) : null, party_code: b.partyCode?.trim() || null, party_name: b.partyName?.trim() || null, order_id: b.orderId ? toBin(b.orderId) : null,
        delivery_ref: b.deliveryRef?.trim() || null, reason: b.reason?.trim() || null, note: b.note?.trim() || null, state: 'draft', created_by: toBin(p.me), updated_by: toBin(p.me) }).execute();
      await this.insertLines(trx, id, b.lines, p.me);
      await this.audit.record(trx, ctx, { action: 'inventory.document.created', objectModule: 'inventory', objectType: 'document', objectId: id, projectId: b.projectId ?? null, changes: { kind: b.kind, lines: b.lines.length } });
    });
    return { id };
  }
  private async insertLines(trx: Kysely<any>, id: string, lines: DocLine[], me: string) {
    for (const [i, l] of lines.entries()) {
      await trx.insertInto('inv_document_lines').values({ id: toBin(uuidv7()), document_id: toBin(id), seq: i + 1, item_id: toBin(l.itemId), qty: String(l.qty), unit_cost: l.unitCost === null || l.unitCost === undefined ? null : String(l.unitCost),
        value: null, order_line_id: l.orderLineId ? toBin(l.orderLineId) : null, source_line_id: l.sourceLineId ? toBin(l.sourceLineId) : null, note: l.note?.trim() || null, units: l.units ? JSON.stringify(l.units) : null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    }
  }
  async updateDocument(ctx: RequestContext, id: string, b: DocBody & { expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const d0 = await db0.selectFrom('inv_documents').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!d0) throw notFound();
    if (d0.kind !== b.kind || fromBin(d0.warehouse_id) !== b.warehouseId) throw invalid('kind', 'fixed', 'The kind and the warehouse of a document stay');
    if ((d0.order_id ? fromBin(d0.order_id) : null) !== (b.orderId ?? null)) throw invalid('orderId', 'fixed', 'The order of a receipt stays');
    const w = await this.warehouseRow(db0, b.warehouseId);
    const p = await this.place(ctx, fromBin(w.legal_entity_id), (w.project_id ? fromBin(w.project_id) : null), [NEEDS[b.kind]]);
    await this.targetProject(ctx, p.db, fromBin(w.legal_entity_id), b.projectId ?? null);
    await this.checkDraft(p.db, w, b);
    await p.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('inv_documents').set((eb) => ({ to_warehouse_id: b.toWarehouseId ? toBin(b.toWarehouseId) : null, doc_date: b.docDate, project_id: b.projectId ? toBin(b.projectId) : null, activity_id: b.activityId ? toBin(b.activityId) : null,
        party_code: b.partyCode?.trim() || null, party_name: b.partyName?.trim() || null, delivery_ref: b.deliveryRef?.trim() || null, reason: b.reason?.trim() || null, note: b.note?.trim() || null, updated_by: toBin(p.me), version: eb('version', '+', 1) }))
        .where('id', '=', d0.id).where('state', '=', 'draft').where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile, or no longer a draft; reload');
      await trx.deleteFrom('inv_document_lines').where('document_id', '=', d0.id).execute();
      await this.insertLines(trx, id, b.lines, p.me);
      await this.audit.record(trx, ctx, { action: 'inventory.document.updated', objectModule: 'inventory', objectType: 'document', objectId: id, projectId: b.projectId ?? null, changes: { lines: b.lines.length } });
    });
    return { id };
  }
  async cancelDraft(ctx: RequestContext, id: string, expectedVersion: number) {
    const db0 = this.database.tenant(ctx);
    const d0 = await db0.selectFrom('inv_documents').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!d0) throw notFound();
    const w = await this.warehouseRow(db0, fromBin(d0.warehouse_id));
    const p = await this.place(ctx, fromBin(w.legal_entity_id), (w.project_id ? fromBin(w.project_id) : null), [NEEDS[d0.kind as DocKind]]);
    const u = await p.db.updateTable('inv_documents').set((eb) => ({ state: 'cancelled', updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', d0.id).where('state', '=', 'draft').where('version', '=', expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile, or no longer a draft; reload');
    await this.audit.record(p.db, ctx, { action: 'inventory.document.cancelled', objectModule: 'inventory', objectType: 'document', objectId: id, changes: {} });
  }

  /* lock the balances of these (warehouse, item) pairs in one fixed order, creating the missing ones first */
  private async lockBalances(trx: Kysely<any>, pairs: { w: Buffer; i: Buffer }[], me: string): Promise<Map<string, Balance & { id: Buffer }>> {
    const key = (w: Buffer, i: Buffer) => `${w.toString('hex')}:${i.toString('hex')}`;
    const uniq = [...new Map(pairs.map((x) => [key(x.w, x.i), x])).entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [, x] of uniq) {
      const has = await trx.selectFrom('inv_balances').select('id').where('warehouse_id', '=', x.w).where('item_id', '=', x.i).executeTakeFirst();
      /* two postings may create the same balance at once: the unique key keeps one, the other goes on to lock it */
      if (!has) await trx.insertInto('inv_balances').values({ id: toBin(uuidv7()), warehouse_id: x.w, item_id: x.i, qty: '0', value: '0', created_by: toBin(me), updated_by: toBin(me) }).execute()
        .catch((e: { code?: string; errno?: number }) => { if (e.code !== 'ER_DUP_ENTRY' && e.errno !== 1062) throw e; });
    }
    const out = new Map<string, Balance & { id: Buffer }>();
    for (const [k, x] of uniq) {
      const r = await trx.selectFrom('inv_balances').select(['id', 'qty', 'value']).where('warehouse_id', '=', x.w).where('item_id', '=', x.i).forUpdate().executeTakeFirstOrThrow() as Row;
      out.set(k, { id: r.id, qty: n(r.qty), value: n(r.value) });
    }
    return out;
  }

  /* post a draft: the moves, the balances, the number and, with finance, the voucher; all or nothing */
  async post(ctx: RequestContext, id: string, expectedVersion: number, opt: { byReservation?: boolean } = {}) {
    const db0 = this.database.tenant(ctx);
    const d0 = await db0.selectFrom('inv_documents').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!d0) throw notFound();
    const kind = d0.kind as DocKind;
    const w = await this.warehouseRow(db0, fromBin(d0.warehouse_id));
    const le = fromBin(w.legal_entity_id);
    /* WF-3: an issue drawn on reservations of an approved plan (issueReserved) has that approval as its authority */
    const p: Place = opt.byReservation ? { db: db0, me: this.me(ctx), can: { view: false, receive: false, issue: false, count: false, adjust: false, settings: false } } : await this.place(ctx, le, (w.project_id ? fromBin(w.project_id) : null), [NEEDS[kind]]);
    if (opt.byReservation) {
      const ls = await db0.selectFrom('inv_document_lines').select('units').where('document_id', '=', d0.id).execute() as Row[];
      if (kind !== 'issue' || !ls.length || !ls.every((l) => { const u = json<LineUnits>(l.units, {}); return !!u.out?.length && u.out.every((x) => !!x.reservationId); })) throw denied('Only an issue drawn on reservations is posted this way');
    }
    const currency = await this.currencyOf(p.db, le);
    const dp = dpOf(currency);
    const finance = await this.withFinance(p.db, ctx, le);
    return p.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const d = await trx.selectFrom('inv_documents').selectAll().where('id', '=', d0.id).forUpdate().executeTakeFirstOrThrow() as Row;
      if (d.state !== 'draft') throw conflict('invalid-state', 'Already posted or cancelled');
      if (Number(d.version) !== expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      const lines = await trx.selectFrom('inv_document_lines').selectAll().where('document_id', '=', d.id).orderBy('seq').execute() as Row[];
      /* against an order: approved, never beyond what is left, at the order's price, and not accepted by its buyer */
      if (d.order_id) {
        const got = await this.procurement.lockForReceipt(trx, d.order_id, lines.map((l) => l.order_line_id as Buffer));
        /* PRC-03: an approved order, and nobody who created, edited or submitted it accepts its receipt (procurement's rule) */
        const duty = this.procurement.receiptDuty(got.order, p.me);
        if (duty === 'invalid-state') throw conflict('invalid-state', 'Only an approved order is received');
        if (duty) throw denied('Who prepared the order does not accept its receipt');
        const over: string[] = [];
        const want = new Map<string, number>();
        for (const l of lines) { const k = fromBin(l.order_line_id); want.set(k, (want.get(k) ?? 0) + n(l.qty)); }
        for (const [k, q] of want) if (q > (got.lines.get(k)?.left ?? 0) + 1e-9) over.push(`over-order:${k}`);
        if (over.length) throw conflict('over-order', 'More than is left to receive on the order', over);
        for (const l of lines) l.unit_cost = String(got.lines.get(fromBin(l.order_line_id))!.unitPrice);
        for (const l of lines) await trx.updateTable('inv_document_lines').set({ unit_cost: l.unit_cost }).where('id', '=', l.id).execute();
      }
      /* INV-10: a receipt without an order sets the stock's value: posted by someone other than who drafted it, or by the inventory manager */
      if (kind === 'receipt' && !d.order_id && d.created_by && fromBin(d.created_by) === p.me && !p.can.adjust) throw denied('A receipt without an order is posted by someone other than who drafted it');
      /* INV-09: not in the future, and not before the last move of an item it moves (no re-costing of the past) */
      const docDay = day(d.doc_date)!;
      if (docDay > latestDay()) throw conflict('future-date', 'A stock document is not dated in the future', ['future-date']);
      const to = d.to_warehouse_id as Buffer | null;
      const pairs = lines.flatMap((l) => [{ w: w.id as Buffer, i: l.item_id as Buffer }, ...(to ? [{ w: to, i: l.item_id as Buffer }] : [])]);
      const bal = await this.lockBalances(trx, pairs, p.me);
      let lastDay: string | null = null;
      for (const x of pairs) {
        const r = await trx.selectFrom('inv_moves').select('moved_on').where('warehouse_id', '=', x.w).where('item_id', '=', x.i).orderBy('moved_on', 'desc').limit(1).executeTakeFirst() as Row | undefined;
        const dd = r?.moved_on ? day(r.moved_on) : null;
        if (dd && (!lastDay || dd > lastDay)) lastDay = dd;
      }
      if (lastDay && docDay < lastDay) throw conflict('backdated', `Dated before the last move of its items (${lastDay}): date it on or after that day`, [`backdated:${lastDay}`]);
      /* INV-05, INV-06: the source lines of a return, locked, with what is left to return and their cost */
      const src = new Map<string, Row>();
      const srcIds = lines.map((l) => l.source_line_id as Buffer | null).filter((x): x is Buffer => !!x);
      if (srcIds.length) for (const r of await trx.selectFrom('inv_document_lines').selectAll().where('id', 'in', srcIds).orderBy('id').forUpdate().execute() as Row[]) src.set(fromBin(r.id), r);
      const overReturn: string[] = [];
      const wantBack = new Map<string, number>();
      for (const l of lines) if (l.source_line_id) { const k = fromBin(l.source_line_id); wantBack.set(k, (wantBack.get(k) ?? 0) + n(l.qty)); }
      for (const [k, q] of wantBack) { const r = src.get(k); if (!r || q > n(r.qty) - n(r.returned_qty) + 1e-9) overReturn.push(`over-return:${k}`); }
      if (overReturn.length) throw conflict('over-return', 'More than is left to return on that line', overReturn);
      let clearing = 0;
      const key = (wb: Buffer, ib: Buffer) => `${wb.toString('hex')}:${ib.toString('hex')}`;
      const short: string[] = [];
      const moves: { w: Buffer; line: Row; kind: MoveKind; qty: number; value: number; balance: Balance }[] = [];
      for (const l of lines) {
        const k = key(w.id, l.item_id);
        const b = bal.get(k)!;
        const q = n(l.qty);
        if (kind === 'receipt' || kind === 'return-in') {
          /* a return from a project comes back at the cost it was issued at (INV-06) */
          const s0 = l.source_line_id ? src.get(fromBin(l.source_line_id)) : undefined;
          const unit = kind === 'return-in' ? (s0 && n(s0.qty) > 0 ? n(s0.value) / n(s0.qty) : 0) : n(l.unit_cost);
          await trx.updateTable('inv_document_lines').set({ unit_cost: String(unit) }).where('id', '=', l.id).execute();
          const r = stockIn(b, q, unit, dp);
          bal.set(k, { ...b, ...r.balance });
          moves.push({ w: w.id, line: l, kind: kind === 'receipt' ? 'receipt' : 'return-in', qty: q, value: r.value, balance: r.balance });
        } else if (kind === 'return-supplier') {
          /* INV-05: leaves at the receipt line's cost, which clears the received-not-invoiced account exactly; when it empties
             the stock, the stock's whole value leaves and the difference is a stock adjustment */
          const s0 = src.get(fromBin(l.source_line_id))!;
          const cost = roundTo(q * n(s0.unit_cost), dp);
          const emptied = Math.abs(b.qty - q) < 1e-9;
          const out = emptied ? b.value : cost;
          if (q > b.qty + 1e-9 || out > b.value + 1e-9) { short.push(`negative-stock:${fromBin(l.item_id)}`); continue; }
          const nb = { qty: emptied ? 0 : b.qty - q, value: emptied ? 0 : roundTo(b.value - out, dp) };
          bal.set(k, { ...b, ...nb });
          clearing = roundTo(clearing + cost, dp);
          moves.push({ w: w.id, line: l, kind: 'return-supplier', qty: q, value: out, balance: nb });
        } else {
          const r = stockOut(b, q, dp);
          if ('problem' in r) { short.push(`negative-stock:${fromBin(l.item_id)}`); continue; }
          bal.set(k, { ...b, ...r.balance });
          const outKind: MoveKind = kind === 'transfer' ? 'transfer-out' : kind === 'scrap' ? 'scrap' : 'issue';
          moves.push({ w: w.id, line: l, kind: outKind, qty: q, value: r.value, balance: r.balance });
          if (kind === 'transfer' && to) {
            const k2 = key(to, l.item_id); const b2 = bal.get(k2)!;
            /* the value moves whole: what left one warehouse enters the other */
            const nb = { qty: b2.qty + q, value: roundTo(b2.value + r.value, dp) };
            bal.set(k2, { ...b2, ...nb });
            moves.push({ w: to, line: l, kind: 'transfer-in', qty: q, value: r.value, balance: nb });
          }
        }
      }
      if (short.length) throw conflict('negative-stock', 'Not enough stock for this document', short);
      const at = new Date().toISOString().slice(0, 23).replace('T', ' ');
      /* INV-x: the units of tracked items move with the document (their length left only from these moves, E8) */
      await this.units.post(trx, d, lines, p.me, at);
      for (const m of moves) {
        await trx.insertInto('inv_moves').values({ id: toBin(uuidv7()), warehouse_id: m.w, item_id: m.line.item_id, kind: m.kind, qty: String(m.qty), value: String(m.value), moved_on: day(d.doc_date), document_id: d.id, line_id: m.line.id,
          project_id: d.project_id ?? null, activity_id: d.activity_id ?? null, balance_qty: String(m.balance.qty), balance_value: String(m.balance.value), created_at: at, created_by: toBin(p.me) }).execute();
        if (Buffer.compare(m.w, w.id) === 0) await trx.updateTable('inv_document_lines').set({ value: String(m.value) }).where('id', '=', m.line.id).execute();
      }
      for (const b of bal.values()) await trx.updateTable('inv_balances').set((eb) => ({ qty: String(b.qty), value: String(b.value), updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', b.id).execute();
      if (d.order_id) for (const l of lines) await this.procurement.addReceived(trx, l.order_line_id, n(l.qty));
      /* what was returned off a receipt or an issue line; a return to the supplier of an order's receipt is to receive again */
      for (const l of lines) if (l.source_line_id) {
        await trx.updateTable('inv_document_lines').set((eb) => ({ returned_qty: eb('returned_qty', '+', String(n(l.qty))) })).where('id', '=', l.source_line_id).execute();
        const s0 = src.get(fromBin(l.source_line_id));
        if (kind === 'return-supplier' && s0?.order_line_id) await this.procurement.addReceived(trx, s0.order_line_id, -n(l.qty));
      }
      const number = await this.numbering.next(trx, {
        documentType: `inv.${kind}`, scope: { projectId: null, operationalUnitId: null, legalEntityId: le, orgUnitId: null }, date: day(d.doc_date)!, vars: { WH: String(w.code) }, owner: { module: 'inventory', type: 'document', id },
        fallback: { scope: { type: 'legal-entity', id: le }, pattern: `{WH}-${PREFIX[kind]}-{SEQ:5}`, reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      /* the values by item group (INV-11) */
      const groupOf = new Map((await trx.selectFrom('inv_items').select(['id', 'item_group']).where('id', 'in', [...new Set(lines.map((l) => (l.item_id as Buffer).toString('hex')))].map((h) => Buffer.from(h, 'hex'))).execute() as Row[]).map((x) => [(x.id as Buffer).toString('hex'), (x.item_group ?? null) as string | null]));
      const byGroup = new Map<string | null, { stock: number; clearing: number }>();
      for (const m of moves) if (Buffer.compare(m.w, w.id) === 0) {
        const g = groupOf.get((m.line.item_id as Buffer).toString('hex')) ?? null;
        const cur = byGroup.get(g) ?? { stock: 0, clearing: 0 };
        const s0 = m.line.source_line_id ? src.get(fromBin(m.line.source_line_id)) : undefined;
        byGroup.set(g, { stock: cur.stock + m.value, clearing: cur.clearing + (kind === 'return-supplier' && s0 ? roundTo(m.qty * n(s0.unit_cost), dp) : 0) });
      }
      void clearing;
      const posting = finance ? await this.postingOf(trx, le, p.me, d, kind, byGroup) : null;
      const voucherId = posting ? await this.requestVoucher(trx, ctx, le, p.me, d, number, posting) : null;
      await trx.updateTable('inv_documents').set((eb) => ({ state: 'posted', number, posted_by: toBin(p.me), posted_at: at, voucher_id: voucherId ? toBin(voucherId) : null, posting: posting ? JSON.stringify(posting) : null, updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
      await this.audit.record(trx, ctx, { action: 'inventory.document.posted', objectModule: 'inventory', objectType: 'document', objectId: id, projectId: d.project_id ? fromBin(d.project_id) : null, changes: { number, kind, moves: moves.length, voucherId } });
      return { number, voucherId };
    });
  }

  /* what a posted document asks finance for, by role (INVENTORY-PURCHASING.md scenarios A, B, F): a receipt puts the stock
     against the received-not-invoiced clearing account the invoice later empties; an issue moves it to the project's cost;
     a return from a project comes back; a return to the supplier clears the clearing account at the receipt's cost, any
     difference from the stock value being a stock adjustment (INV-05); scrap is a stock loss. A transfer inside one legal
     entity moves no account. Amounts signed (debit positive), in the book's decimals. Kept on the document, so that its
     reversal mirrors it exactly (INV-07). */
  private async postingOf(trx: Kysely<any>, le: string, me: string, d: Row, kind: DocKind, byGroup: Map<string | null, { stock: number; clearing: number }>): Promise<{ lines: { role: PostingRole; amount: number; itemGroup: string | null }[]; dims: { project: string | null } } | null> {
    if (kind === 'transfer') return null;
    const book = await this.finance.bookOf(trx, le);
    const r = (x: number) => roundTo(x, book.decimals);
    /* INV-11: one pair of lines per item group, so the company's rule for a group picks its account */
    const lines: { role: PostingRole; amount: number; itemGroup: string | null }[] = [];
    for (const [g, v] of byGroup) {
      const S = r(v.stock); const C = r(v.clearing);
      const pair: { role: PostingRole; amount: number }[] =
        kind === 'receipt' ? [{ role: 'inventory', amount: S }, { role: 'grni-clearing', amount: -S }]
          : kind === 'issue' ? [{ role: 'inventory-consumption', amount: S }, { role: 'inventory', amount: -S }]
            : kind === 'return-in' ? [{ role: 'inventory', amount: S }, { role: 'inventory-consumption', amount: -S }]
              : kind === 'return-supplier' ? [{ role: 'grni-clearing', amount: C }, { role: 'inventory-adjustment', amount: r(S - C) }, { role: 'inventory', amount: -S }]
                : [{ role: 'inventory-adjustment', amount: S }, { role: 'inventory', amount: -S }];
      for (const x of pair) if (x.amount !== 0) lines.push({ ...x, itemGroup: g });
    }
    if (!lines.length) return null;
    let project: string | null = null;
    if (d.project_id) {
      const pr = await trx.selectFrom('core_projects').select(['code', 'name']).where('id', '=', d.project_id).executeTakeFirst() as Row | undefined;
      if (pr) {
        project = projectDetailCode(pr.code);
        const has = await trx.selectFrom('fin_details').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', project).executeTakeFirst();
        if (!has) await this.finance.saveDetailIn(trx, le, me, project, String(pr.name).slice(0, 200), 'project', null);
      }
    }
    return { lines, dims: { project } };
  }
  private async requestVoucher(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, d: Row, number: string, posting: { lines: { role: PostingRole; amount: number; itemGroup: string | null }[]; dims: { project: string | null } }): Promise<string | null> {
    const book = await this.finance.bookOf(trx, le);
    const fx = (x: number) => Math.abs(x).toFixed(book.decimals);
    return this.finance.requestPosting(trx, ctx, le, me, { sourceModule: 'inventory', sourceType: String(d.kind), sourceKey: fromBin(d.id), date: day(d.doc_date)!,
      description: `${number}${d.party_name ? ` · ${d.party_name}` : ''}`.slice(0, 500), reference: number,
      lines: posting.lines.map((l) => ({ role: l.role, debit: l.amount > 0 ? fx(l.amount) : '0', credit: l.amount < 0 ? fx(l.amount) : '0', dims: posting.dims, qualifiers: { itemGroup: l.itemGroup } })) });
  }


  /* reverse a posted document: a new posted document with the opposite moves at the same values (never the current
     average), its own number, and the voucher with the sides swapped; the original stays, marked as reversed */
  async reverse(ctx: RequestContext, id: string, b: { reason: string; expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const d0 = await db0.selectFrom('inv_documents').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!d0) throw notFound();
    const w = await this.warehouseRow(db0, fromBin(d0.warehouse_id));
    const le = fromBin(w.legal_entity_id);
    const p = await this.place(ctx, le, (w.project_id ? fromBin(w.project_id) : null), ['adjust']);
    if ((b.reason?.trim().length ?? 0) < 5) throw invalid('reason', 'required', 'Say why it is reversed');
    const currency = await this.currencyOf(p.db, le);
    const dp = dpOf(currency);
    const finance = await this.withFinance(p.db, ctx, le);
    return p.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const d = await trx.selectFrom('inv_documents').selectAll().where('id', '=', d0.id).forUpdate().executeTakeFirstOrThrow() as Row;
      if (d.state !== 'posted' || d.reversed_by_id || d.reverses_id) throw conflict('invalid-state', 'Only a posted document not yet reversed (and not itself a reversal) is reversed');
      if (await trx.selectFrom('inv_document_lines').select('id').where('document_id', '=', d.id).where('returned_qty', '>', 0).executeTakeFirst()) throw conflict('returned', 'Part of it was returned: reverse the return first', ['returned']);
      if (Number(d.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      const moves = await trx.selectFrom('inv_moves').selectAll().where('document_id', '=', d.id).orderBy('id').execute() as Row[];
      const srcLines = d.order_id ? await trx.selectFrom('inv_document_lines').selectAll().where('document_id', '=', d.id).execute() as Row[] : [];
      const srcLines2 = await trx.selectFrom('inv_document_lines').selectAll().where('document_id', '=', d.id).where('source_line_id', 'is not', null).execute() as Row[];
      if (srcLines2.length) await trx.selectFrom('inv_document_lines').select('id').where('id', 'in', srcLines2.map((l) => l.source_line_id as Buffer)).orderBy('id').forUpdate().execute();
      if (d.order_id) await this.procurement.lockForReceipt(trx, d.order_id, srcLines.map((l) => l.order_line_id as Buffer));
      const bal = await this.lockBalances(trx, moves.map((m) => ({ w: m.warehouse_id as Buffer, i: m.item_id as Buffer })), p.me);
      const rid = uuidv7();
      const at = new Date().toISOString().slice(0, 23).replace('T', ' ');
      const short: string[] = [];
      const out: { m: Row; kind: MoveKind; balance: Balance }[] = [];
      for (const m of moves) {
        const k = `${(m.warehouse_id as Buffer).toString('hex')}:${(m.item_id as Buffer).toString('hex')}`;
        const cur = bal.get(k)!;
        const sign = -moveSign(m.kind as MoveKind);
        const nb = { qty: cur.qty + sign * n(m.qty), value: roundTo(cur.value + sign * n(m.value), dp) };
        /* INV-01: never below zero in quantity or value, never value without quantity (the stock moved on since: refuse) */
        if (nb.qty < -1e-9 || nb.value < -1e-9 || (Math.abs(nb.qty) < 1e-9 && Math.abs(nb.value) > 1e-9)) { short.push(`negative-stock:${fromBin(m.item_id)}`); continue; }
        bal.set(k, { ...cur, ...nb });
        out.push({ m, kind: REVERSE[m.kind as MoveKind], balance: nb });
      }
      if (short.length) throw conflict('negative-stock', 'The stock has moved on: not enough left to reverse', short);
      await trx.insertInto('inv_documents').values({ id: toBin(rid), legal_entity_id: d.legal_entity_id, warehouse_id: d.warehouse_id, to_warehouse_id: d.to_warehouse_id, kind: d.kind, number: null, doc_date: today(),
        project_id: d.project_id, activity_id: d.activity_id, party_code: d.party_code, party_name: d.party_name, order_id: d.order_id, delivery_ref: d.delivery_ref, reason: b.reason.trim().slice(0, 1000), note: null, state: 'posted',
        posted_by: toBin(p.me), posted_at: at, reverses_id: d.id, created_by: toBin(p.me), updated_by: toBin(p.me) }).execute();
      const lineIds = new Map<string, Buffer>();
      for (const m of out) {
        const lk = (m.m.line_id as Buffer).toString('hex');
        if (!lineIds.has(lk)) {
          const src = await trx.selectFrom('inv_document_lines').selectAll().where('id', '=', m.m.line_id).executeTakeFirstOrThrow() as Row;
          const nl = toBin(uuidv7());
          await trx.insertInto('inv_document_lines').values({ id: nl, document_id: toBin(rid), seq: src.seq, item_id: src.item_id, qty: src.qty, unit_cost: src.unit_cost, value: src.value, order_line_id: src.order_line_id, note: null, created_by: toBin(p.me), updated_by: toBin(p.me) }).execute();
          lineIds.set(lk, nl);
        }
        await trx.insertInto('inv_moves').values({ id: toBin(uuidv7()), warehouse_id: m.m.warehouse_id, item_id: m.m.item_id, kind: m.kind, qty: m.m.qty, value: m.m.value, moved_on: today(), document_id: toBin(rid), line_id: lineIds.get(lk)!,
          project_id: m.m.project_id, activity_id: m.m.activity_id, balance_qty: String(m.balance.qty), balance_value: String(m.balance.value), created_at: at, created_by: toBin(p.me) }).execute();
      }
      await this.units.reverse(trx, d, toBin(rid), lineIds, p.me, at, today());
      for (const x of bal.values()) await trx.updateTable('inv_balances').set((eb) => ({ qty: String(x.qty), value: String(x.value), updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      /* what came back off the order is to receive again */
      for (const l of srcLines) await this.procurement.addReceived(trx, l.order_line_id, -n(l.qty));
      const kind = d.kind as DocKind;
      const number = await this.numbering.next(trx, {
        documentType: 'inv.reversal', scope: { projectId: null, operationalUnitId: null, legalEntityId: le, orgUnitId: null }, date: today(), vars: { WH: String(w.code) }, owner: { module: 'inventory', type: 'document', id: rid },
        fallback: { scope: { type: 'legal-entity', id: le }, pattern: '{WH}-RV-{SEQ:5}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      const total = moves.filter((m) => Buffer.compare(m.warehouse_id, d.warehouse_id) === 0).reduce((s, m) => s + n(m.value), 0);
      /* INV-07: only if the original had a voucher, mirrored exactly by finance (same accounts and details, sides swapped;
         a draft is voided instead) */
      const voucherId = d.voucher_id ? (await this.finance.reverseVoucher(trx, ctx, le, p.me, fromBin(d.voucher_id), { sourceModule: 'inventory', sourceType: 'reversal', sourceKey: rid, date: today(), description: `${number} · ${b.reason.trim()}`.slice(0, 500) })).voucherId : null;
      void total; void finance;
      /* a reversed return is to return again */
      for (const l of srcLines2) if (l.source_line_id) {
        await trx.updateTable('inv_document_lines').set((eb) => ({ returned_qty: eb('returned_qty', '-', String(n(l.qty))) })).where('id', '=', l.source_line_id).execute();
        if (d.kind === 'return-supplier') { const s0 = await trx.selectFrom('inv_document_lines').select('order_line_id').where('id', '=', l.source_line_id).executeTakeFirst() as Row | undefined; if (s0?.order_line_id) await this.procurement.addReceived(trx, s0.order_line_id, n(l.qty)); }
      }
      await trx.updateTable('inv_documents').set({ number, voucher_id: voucherId ? toBin(voucherId) : null }).where('id', '=', toBin(rid)).execute();
      await trx.updateTable('inv_documents').set((eb) => ({ reversed_by_id: toBin(rid), updated_by: toBin(p.me), version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
      await this.audit.record(trx, ctx, { action: 'inventory.document.reversed', objectModule: 'inventory', objectType: 'document', objectId: id, projectId: d.project_id ? fromBin(d.project_id) : null, changes: { reversal: rid, number, reason: b.reason.trim() } });
      return { id: rid, number, voucherId };
    });
  }

  /* the stock card's figures recomputed from the moves (for checks): the balance is always the sum of its moves */
  async verify(ctx: RequestContext, warehouseId: string, itemId: string) {
    const c = await this.card(ctx, warehouseId, itemId);
    const k = kardex(c.moves.map((m) => ({ kind: m.kind, qty: m.qty, value: m.value }))).at(-1)?.balance ?? { qty: 0, value: 0 };
    const db = this.database.tenant(ctx);
    const b = await db.selectFrom('inv_balances').select(['qty', 'value']).where('warehouse_id', '=', toBin(warehouseId)).where('item_id', '=', toBin(itemId)).executeTakeFirst() as Row | undefined;
    return { fromMoves: k, balance: { qty: n(b?.qty), value: n(b?.value) } };
  }
}

const PREFIX: Record<DocKind, string> = { receipt: 'GR', issue: 'GI', transfer: 'TR', 'return-in': 'RI', 'return-supplier': 'RS', scrap: 'SC' };
const REVERSE: Record<MoveKind, MoveKind> = { receipt: 'adjust-out', issue: 'return-in', 'transfer-out': 'transfer-in', 'transfer-in': 'transfer-out', 'return-in': 'issue', 'return-supplier': 'adjust-in', scrap: 'adjust-in', 'adjust-in': 'adjust-out', 'adjust-out': 'adjust-in', opening: 'adjust-out' };
