/* Inventory INV-x (docs/research/rnd/WORK-FRONTS.md §6.2, §12): the units of an item tracked by unit (a cable drum). The
   inventory service calls these inside its own transactions and after its own rights checks: the shape of a draft's
   units, the unit moves when a document is posted and their mirror when it is reversed, the units of a place, and the
   reservations. A unit's length left is written only here, from moves (E8). Rules: @pax/domain inventory-units.ts. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { canReserve, checkUnitShape, checkUnitTake, unitDirection, type UnitIn, type UnitOut, type UnitState } from '@pax/domain';
import { ProblemException } from '../../../kernel/problem';

type Row = Record<string, any>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const bad = (slug: string, title: string, issues: string[]) => new ProblemException(409, slug, title, {}, issues.map((m) => ({ path: 'units', message: m })));
const invalid = (issues: string[]) => new ProblemException(400, 'validation', 'The units of a line need attention', {}, issues.map((m) => ({ path: 'units', message: m })));

export interface LineUnits { in?: UnitIn[] | null; out?: UnitOut[] | null }
export interface UnitView { id: string; itemId: string; warehouseId: string; serial: string; nominal: number; left: number; reserved: number; free: number; marksStart: number | null; countsDown: boolean; maker: string | null; batch: string | null; certificate: string | null; status: string }

@Injectable()
export class UnitsService {
  /* the item ids among these that are tracked by unit */
  async trackedOf(db: Kysely<any>, itemIds: string[]): Promise<Set<string>> {
    if (!itemIds.length) return new Set();
    const rows = await db.selectFrom('inv_items').select('id').where('id', 'in', itemIds.map(toBin)).where('unit_tracked', '=', true).execute() as Row[];
    return new Set(rows.map((r) => fromBin(r.id)));
  }

  /* a draft's lines: a tracked item names its units (adding up to the line, new serials on a receipt); others name none */
  async checkDraft(db: Kysely<any>, kind: string, lines: { itemId: string; qty: number; units?: LineUnits | null }[]) {
    const tracked = await this.trackedOf(db, [...new Set(lines.map((l) => l.itemId))]);
    const issues: string[] = [];
    for (const [i, l] of lines.entries()) {
      const has = !!(l.units?.in?.length || l.units?.out?.length);
      if (!tracked.has(l.itemId)) { if (has) issues.push(`lines.${i}:units-not-tracked`); continue; }
      const dir = unitDirection(kind);
      const known = dir === 'in-new' && l.units?.in?.length
        ? new Set((await db.selectFrom('inv_units').select('serial').where('item_id', '=', toBin(l.itemId)).where('serial', 'in', l.units.in.map((u) => u.serial.trim()).filter(Boolean)).execute() as Row[]).map((r) => r.serial as string))
        : new Set<string>();
      for (const x of checkUnitShape(dir, l.qty, l.units ?? {}, known)) issues.push(`lines.${i}:${x.code}${x.ref ? `:${x.ref}` : ''}`);
    }
    if (issues.length) throw invalid(issues);
  }

  private async lockState(trx: Kysely<any>, ids: string[]): Promise<Map<string, UnitState & { row: Row }>> {
    if (!ids.length) return new Map();
    const rows = await trx.selectFrom('inv_units').selectAll().where('id', 'in', [...new Set(ids)].sort().map(toBin)).orderBy('id').forUpdate().execute() as Row[];
    const res = rows.length ? await trx.selectFrom('inv_reservations').select(['id', 'unit_id', 'qty']).where('unit_id', 'in', rows.map((r) => r.id)).where('state', '=', 'active').execute() as Row[] : [];
    return new Map(rows.map((r) => {
      const mine = res.filter((x) => Buffer.compare(x.unit_id, r.id) === 0).map((x) => ({ id: fromBin(x.id), qty: n(x.qty) }));
      return [fromBin(r.id), { itemId: fromBin(r.item_id), warehouseId: fromBin(r.warehouse_id), left: n(r.left_qty), reserved: mine.reduce((t, x) => t + x.qty, 0), reservations: mine, row: r }];
    }));
  }

  /* posting: new units on a receipt, length back on a return from a project, length out otherwise (a transfer moves the
     whole unit's place when it empties it at the source and refills it at the target: the unit goes with its length) */
  async post(trx: Kysely<any>, d: Row, lines: Row[], me: string, at: string) {
    const kind = d.kind as string;
    const tracked = await this.trackedOf(trx, [...new Set(lines.map((l) => fromBin(l.item_id)))]);
    const mine = lines.filter((l) => tracked.has(fromBin(l.item_id)));
    if (!mine.length) return;
    const dir = unitDirection(kind);
    const moved = day(d.doc_date)!;
    const move = (unitId: Buffer, l: Row, qty: number, left: number, wh: Buffer, reservation: string | null) => trx.insertInto('inv_unit_moves').values({ id: toBin(uuidv7()), unit_id: unitId, document_id: d.id, line_id: l.id, qty: String(qty), left_after: String(left), warehouse_id: wh, moved_on: moved, reservation_id: reservation ? toBin(reservation) : null, created_at: at, created_by: toBin(me) }).execute();
    if (dir === 'in-new') {
      for (const l of mine) for (const u of json<LineUnits>(l.units, {}).in ?? []) {
        const id = toBin(uuidv7());
        await trx.insertInto('inv_units').values({ id, legal_entity_id: d.legal_entity_id, item_id: l.item_id, warehouse_id: d.warehouse_id, serial: u.serial.trim(), nominal: String(u.qty), left_qty: String(u.qty), marks_start: u.marksStart === null || u.marksStart === undefined ? null : String(u.marksStart), counts_down: !!u.countsDown, maker: u.maker?.trim() || null, batch: u.batch?.trim() || null, certificate: u.certificate?.trim() || null, receipt_line_id: l.id, status: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute();
        await move(id, l, u.qty, u.qty, d.warehouse_id, null);
      }
      return;
    }
    const outs = mine.flatMap((l) => (json<LineUnits>(l.units, {}).out ?? []).map((u) => ({ l, u })));
    const st = await this.lockState(trx, outs.map((x) => x.u.unitId));
    if (dir === 'in-back') {
      const issues = outs.filter((x) => { const s = st.get(x.u.unitId); return !s || s.itemId !== fromBin(x.l.item_id) || s.left + x.u.qty > n(s.row.nominal) + 1e-6; }).map((x) => `unit-back:${x.u.unitId}`);
      if (issues.length) throw bad('unit-back', 'A unit takes back at most what it had', issues);
      for (const { l, u } of outs) { const s = st.get(u.unitId)!; s.left += u.qty; await trx.updateTable('inv_units').set({ left_qty: String(s.left), warehouse_id: d.warehouse_id, status: 'active', updated_by: toBin(me) }).where('id', '=', s.row.id).execute(); await move(s.row.id, l, u.qty, s.left, d.warehouse_id, null); }
      return;
    }
    const issues = mine.flatMap((l) => checkUnitTake(fromBin(l.item_id), fromBin(d.warehouse_id), json<LineUnits>(l.units, {}).out ?? [], st).map((x) => `${x.code}:${x.ref}`));
    if (issues.length) throw bad('unit-stock', 'A unit does not have that length free', issues);
    for (const { l, u } of outs) {
      const s = st.get(u.unitId)!;
      s.left = Math.max(0, s.left - u.qty);
      const to = kind === 'transfer' ? d.to_warehouse_id as Buffer : null;
      await trx.updateTable('inv_units').set({ left_qty: String(s.left), status: s.left <= 1e-6 ? 'empty' : 'active', updated_by: toBin(me) }).where('id', '=', s.row.id).execute();
      await move(s.row.id, l, -u.qty, s.left, d.warehouse_id, u.reservationId ?? null);
      /* a reservation named on the line is consumed by what was taken (the rest stays reserved) */
      if (u.reservationId) {
        const r = s.reservations.find((x) => x.id === u.reservationId)!;
        const rest = r.qty - u.qty;
        await trx.updateTable('inv_reservations').set((eb) => ({ qty: String(Math.max(0, rest)), state: rest <= 1e-6 ? 'consumed' : 'active', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', toBin(u.reservationId!)).execute();
      }
      /* a transfer: the length taken arrives in the target warehouse on the same unit when the whole unit moves */
      if (to) {
        if (s.left > 1e-6) throw bad('unit-split', 'A transfer moves a whole unit', [`unit-split:${u.unitId}`]);
        if (s.reserved > 1e-6) throw bad('unit-reserved', 'A reserved unit does not move', [`unit-reserved:${u.unitId}`]);
        s.left = u.qty;
        await trx.updateTable('inv_units').set({ left_qty: String(s.left), warehouse_id: to, status: 'active', updated_by: toBin(me) }).where('id', '=', s.row.id).execute();
        await move(s.row.id, l, u.qty, s.left, to, null);
      }
    }
  }

  /* a reversal mirrors the document's unit moves, last first; refused when a unit has moved on since (not enough left) */
  async reverse(trx: Kysely<any>, d: Row, rid: Buffer, lineIds: Map<string, Buffer>, me: string, at: string, on: string) {
    const ms = await trx.selectFrom('inv_unit_moves').selectAll().where('document_id', '=', d.id).orderBy('id', 'desc').execute() as Row[];
    if (!ms.length) return;
    const st = await this.lockState(trx, ms.map((m) => fromBin(m.unit_id)));
    const issues: string[] = [];
    for (const m of ms) {
      const s = st.get(fromBin(m.unit_id))!;
      const after = s.left - n(m.qty);
      if (after < -1e-6 || (n(m.qty) > 0 && after < s.reserved - 1e-6)) { issues.push(`unit-moved-on:${s.row.serial}`); continue; }
      s.left = after;
      await trx.insertInto('inv_unit_moves').values({ id: toBin(uuidv7()), unit_id: m.unit_id, document_id: rid, line_id: lineIds.get((m.line_id as Buffer).toString('hex')) ?? m.line_id, qty: String(-n(m.qty)), left_after: String(after), warehouse_id: m.warehouse_id, moved_on: on, reservation_id: null, created_at: at, created_by: toBin(me) }).execute();
    }
    if (issues.length) throw bad('unit-moved-on', 'A unit has moved on since: not enough left to reverse', issues);
    for (const s of st.values()) {
      const fromReceipt = d.kind === 'receipt' && s.row.receipt_line_id && ms.some((m) => Buffer.compare(m.unit_id, s.row.id) === 0);
      await trx.updateTable('inv_units').set({ left_qty: String(s.left), status: fromReceipt && s.left <= 1e-6 ? 'void' : s.left <= 1e-6 ? 'empty' : 'active', updated_by: toBin(me) }).where('id', '=', s.row.id).execute();
    }
  }

  /* the units of a place (warehouses of the place, optionally one item), with what is reserved and free */
  async list(db: Kysely<any>, q: { warehouseIds: string[]; itemId?: string | null; withEmpty?: boolean }): Promise<UnitView[]> {
    if (!q.warehouseIds.length) return [];
    let s = db.selectFrom('inv_units').selectAll().where('warehouse_id', 'in', q.warehouseIds.map(toBin));
    if (q.itemId) s = s.where('item_id', '=', toBin(q.itemId));
    if (!q.withEmpty) s = s.where('status', '=', 'active');
    const rows = await s.orderBy('serial').limit(2000).execute() as Row[];
    const res = rows.length ? await db.selectFrom('inv_reservations').select(['unit_id', 'qty']).where('unit_id', 'in', rows.map((r) => r.id)).where('state', '=', 'active').execute() as Row[] : [];
    return rows.map((r) => this.view(r, res.filter((x) => Buffer.compare(x.unit_id, r.id) === 0).reduce((t, x) => t + n(x.qty), 0)));
  }
  view(r: Row, reserved: number): UnitView {
    const left = n(r.left_qty);
    return { id: fromBin(r.id), itemId: fromBin(r.item_id), warehouseId: fromBin(r.warehouse_id), serial: r.serial as string, nominal: n(r.nominal), left, reserved, free: Math.max(0, left - reserved), marksStart: r.marks_start === null ? null : n(r.marks_start), countsDown: Boolean(r.counts_down), maker: (r.maker ?? null) as string | null, batch: (r.batch ?? null) as string | null, certificate: (r.certificate ?? null) as string | null, status: r.status as string };
  }
  async detail(db: Kysely<any>, id: string) {
    const r = await db.selectFrom('inv_units').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) return null;
    const res = await db.selectFrom('inv_reservations').selectAll().where('unit_id', '=', r.id).where('state', '=', 'active').orderBy('created_at').execute() as Row[];
    const ms = await db.selectFrom('inv_unit_moves as m').innerJoin('inv_documents as d', 'd.id', 'm.document_id').select(['m.qty', 'm.left_after', 'm.moved_on', 'd.kind', 'd.number', 'm.document_id']).where('m.unit_id', '=', r.id).orderBy('m.id').execute() as Row[];
    return {
      unit: this.view(r, res.reduce((t, x) => t + n(x.qty), 0)),
      reservations: res.map((x) => ({ id: fromBin(x.id), qty: n(x.qty), owner: { module: x.owner_module as string, type: x.owner_type as string, id: fromBin(x.owner_id), ref: (x.owner_ref ?? null) as string | null }, note: (x.note ?? null) as string | null, version: Number(x.version) })),
      moves: ms.map((m) => ({ qty: n(m.qty), left: n(m.left_after), on: day(m.moved_on), kind: m.kind as string, number: (m.number ?? null) as string | null, documentId: fromBin(m.document_id) })),
    };
  }

  /* a reservation of length on a unit for an owner (a work package), within the unit's free length; locked against a race */
  async reserve(trx: Kysely<any>, unitId: string, b: { qty: number; owner: { module: string; type: string; id: string; ref?: string | null }; note?: string | null }, me: string): Promise<string> {
    const st = await this.lockState(trx, [unitId]);
    const s = st.get(unitId);
    if (!s || s.row.status !== 'active') throw new ProblemException(404, 'not-found', 'Not found');
    if (!canReserve(s, b.qty)) throw bad('unit-free', 'Not that much free on this unit', [`unit-free:${s.left - s.reserved}`]);
    const id = uuidv7();
    await trx.insertInto('inv_reservations').values({ id: toBin(id), unit_id: s.row.id, qty: String(b.qty), owner_module: b.owner.module, owner_type: b.owner.type, owner_id: toBin(b.owner.id), owner_ref: b.owner.ref ?? null, state: 'active', note: b.note?.trim() || null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    return id;
  }
  async release(trx: Kysely<any>, reservationId: string, me: string): Promise<Row> {
    const r = await trx.selectFrom('inv_reservations').selectAll().where('id', '=', toBin(reservationId)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!r) throw new ProblemException(404, 'not-found', 'Not found');
    if (r.state !== 'active') throw bad('invalid-state', 'Only an active reservation is released', ['invalid-state']);
    await trx.updateTable('inv_reservations').set((eb) => ({ state: 'released', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
    return r;
  }
  /* for work fronts (WF-3): the items kept by unit, by code (a cable size), and the units of a project's warehouses */
  async trackedByCode(db: Kysely<any>, codes: string[]): Promise<Map<string, { id: string; code: string; unit: string }>> {
    if (!codes.length) return new Map();
    const rows = await db.selectFrom('inv_items').select(['id', 'code', 'unit']).where('code', 'in', [...new Set(codes.map((c) => c.trim().toUpperCase()))]).where('unit_tracked', '=', true).where('status', '=', 'active').execute() as Row[];
    return new Map(rows.map((r) => [r.code as string, { id: fromBin(r.id), code: r.code as string, unit: r.unit as string }]));
  }
  async projectUnits(db: Kysely<any>, projectId: string, itemIds: string[]): Promise<UnitView[]> {
    if (!itemIds.length) return [];
    const whs = await db.selectFrom('inv_warehouses').select('id').where('project_id', '=', toBin(projectId)).where('status', '=', 'active').execute() as Row[];
    const out: UnitView[] = [];
    for (const i of itemIds) out.push(...await this.list(db, { warehouseIds: whs.map((w) => fromBin(w.id)), itemId: i }));
    return out;
  }
  /* the reservations of an owner (a package), active */
  async reservationsOf(db: Kysely<any>, owner: { module: string; type: string; id: string }) {
    const rows = await db.selectFrom('inv_reservations').select(['id', 'unit_id', 'qty']).where('owner_module', '=', owner.module).where('owner_type', '=', owner.type).where('owner_id', '=', toBin(owner.id)).where('state', '=', 'active').execute() as Row[];
    return rows.map((r) => ({ id: fromBin(r.id), unitId: fromBin(r.unit_id), qty: n(r.qty) }));
  }
  /* WF-3e: what the cables' shortage needs of an item: its code, name, unit and the lead time kept on it (none when unset) */
  async itemFacts(db: Kysely<any>, ids: string[]): Promise<Map<string, { code: string; name: string; unit: string; leadDays: number | null }>> {
    const out = new Map<string, { code: string; name: string; unit: string; leadDays: number | null }>();
    if (!ids.length) return out;
    const rows = await db.selectFrom('inv_items').select(['id', 'code', 'name', 'unit', 'reorder_lead_days']).where('id', 'in', ids.map(toBin)).execute() as Row[];
    for (const r of rows) out.set(fromBin(r.id), { code: r.code as string, name: r.name as string, unit: r.unit as string, leadDays: r.reorder_lead_days === null ? null : Number(r.reorder_lead_days) });
    return out;
  }
  async unitRow(db: Kysely<any>, id: string): Promise<Row | undefined> { return db.selectFrom('inv_units').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Promise<Row | undefined>; }
}
