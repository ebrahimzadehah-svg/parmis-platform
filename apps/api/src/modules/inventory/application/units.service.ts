/* Inventory INV-x (docs/research/rnd/WORK-FRONTS.md §6.2, §12): the units of an item tracked by unit (a cable drum). The
   inventory service calls these inside its own transactions and after its own rights checks: the shape of a draft's
   units, the unit moves when a document is posted and their mirror when it is reversed, the units of a place, and the
   reservations. A unit's length left is written only here, from moves (E8). Rules: @pax/domain inventory-units.ts. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { createHash } from 'node:crypto';
import { canReserve, checkUnitShape, checkUnitTake, childQuality, cutLedger, fromMm, heatKey, qualityMove, releaseBlockers, toMm, unitDirection, type QualityState, type UnitIn, type UnitOut, type UnitState } from '@pax/domain';
import { ProblemException } from '../../../kernel/problem';

type Row = Record<string, any>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const bad = (slug: string, title: string, issues: string[]) => new ProblemException(409, slug, title, {}, issues.map((m) => ({ path: 'units', message: m })));
const invalid = (issues: string[]) => new ProblemException(400, 'validation', 'The units of a line need attention', {}, issues.map((m) => ({ path: 'units', message: m })));

export interface LineUnits { in?: UnitIn[] | null; out?: UnitOut[] | null }
export interface UnitView { id: string; itemId: string; warehouseId: string; serial: string; nominal: number; left: number; reserved: number; free: number; marksStart: number | null; countsDown: boolean; maker: string | null; batch: string | null; certificate: string | null; status: string;
  /* AUD-RD #20: the quality state (apart from the physical status), the heat, the cut it came from and its mark */
  quality: QualityState; heatId: string | null; heat: { maker: string | null; heatNo: string; certificates: number } | null; parentId: string | null; mark: string | null; markVerified: boolean | null }
export interface CutBody { children: { serial: string; mm: number; mark?: string | null; markVerified: boolean }[]; remnant?: { serial: string; mm: number; mark?: string | null; markVerified: boolean } | null; kerfMm: number; scrapMm: number; cutOn: string; note?: string | null }
export interface TraceEnd { id: string; serial: string; itemId: string; quality: QualityState; heatKnown: boolean; makerKnown: boolean; certified: boolean; heat: string | null }

@Injectable()
export class UnitsService {
  /* the item ids among these that are tracked by unit */
  async trackedOf(db: Kysely<any>, itemIds: string[]): Promise<Set<string>> {
    if (!itemIds.length) return new Set();
    const rows = await db.selectFrom('inv_items').select('id').where('id', 'in', itemIds.map(toBin)).where('unit_tracked', '=', true).execute() as Row[];
    return new Set(rows.map((r) => fromBin(r.id)));
  }

  /* AUD-RD #20: the item ids among these kept by heat (their units carry a heat and a quality state) */
  async heatTracedOf(db: Kysely<any>, itemIds: string[]): Promise<Set<string>> {
    if (!itemIds.length) return new Set();
    const rows = await db.selectFrom('inv_items').select('id').where('id', 'in', itemIds.map(toBin)).where('heat_traced', '=', true).execute() as Row[];
    return new Set(rows.map((r) => fromBin(r.id)));
  }
  /* the heat of a maker and heat number in a legal entity, made once (never guessed from a grade); none without a number */
  async heatOf(trx: Kysely<any>, le: Buffer, maker: string | null | undefined, heatNo: string | null | undefined, me: string, grade?: string | null): Promise<Buffer | null> {
    const k = heatKey(maker, heatNo);
    if (!k.key) return null;
    const cur = await trx.selectFrom('inv_heats').select('id').where('legal_entity_id', '=', le).where('heat_key', '=', k.key).executeTakeFirst() as Row | undefined;
    if (cur) return cur.id as Buffer;
    const id = toBin(uuidv7());
    await trx.insertInto('inv_heats').values({ id, legal_entity_id: le, heat_key: k.key, maker: k.maker, heat_no: k.heat!, grade: grade?.trim() || null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    return id;
  }
  private async qualityLog(trx: Kysely<any>, unitId: Buffer, from: string | null, to: string, cause: string, ref: Buffer | null, reason: string | null, me: string, at: string) {
    await trx.insertInto('inv_unit_quality').values({ id: toBin(uuidv7()), unit_id: unitId, from_state: from, to_state: to, cause, ref_id: ref, reason, created_at: at, created_by: toBin(me) }).execute();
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
      /* AUD-RD #20: a unit of an item kept by heat arrives with its heat (maker + heat number) and waits for quality release */
      const byHeat = await this.heatTracedOf(trx, [...new Set(mine.map((l) => fromBin(l.item_id)))]);
      for (const l of mine) for (const u of json<LineUnits>(l.units, {}).in ?? []) {
        const id = toBin(uuidv7());
        const traced = byHeat.has(fromBin(l.item_id));
        const heatId = traced ? await this.heatOf(trx, d.legal_entity_id, u.maker, u.heat, me) : null;
        await trx.insertInto('inv_units').values({ id, legal_entity_id: d.legal_entity_id, item_id: l.item_id, warehouse_id: d.warehouse_id, serial: u.serial.trim(), nominal: String(u.qty), left_qty: String(u.qty), marks_start: u.marksStart === null || u.marksStart === undefined ? null : String(u.marksStart), counts_down: !!u.countsDown, maker: u.maker?.trim() || null, batch: u.batch?.trim() || null, certificate: u.certificate?.trim() || null, receipt_line_id: l.id, status: 'active',
          heat_id: heatId, quality_state: traced ? 'pending' : 'released', mark: traced ? (u.mark?.trim() || u.heat?.trim() || null) : null, created_by: toBin(me), updated_by: toBin(me) }).execute();
        if (traced) await this.qualityLog(trx, id, null, 'pending', 'receipt', d.id, null, me, at);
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
    /* AUD-RD #20: only a released unit of an item kept by heat goes to a project (pending, hold and rejected stay) */
    if (kind === 'issue') {
      const q = outs.filter((x) => { const s = st.get(x.u.unitId); return s && String(s.row.quality_state ?? 'released') !== 'released'; }).map((x) => `unit-quality:${st.get(x.u.unitId)!.row.serial}:${st.get(x.u.unitId)!.row.quality_state}`);
      if (q.length) throw bad('unit-quality', 'Only a released piece is issued', q);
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
    return this.enrich(db, rows.map((r) => this.view(r, res.filter((x) => Buffer.compare(x.unit_id, r.id) === 0).reduce((t, x) => t + n(x.qty), 0))));
  }
  view(r: Row, reserved: number): UnitView {
    const left = n(r.left_qty);
    return { id: fromBin(r.id), itemId: fromBin(r.item_id), warehouseId: fromBin(r.warehouse_id), serial: r.serial as string, nominal: n(r.nominal), left, reserved, free: Math.max(0, left - reserved), marksStart: r.marks_start === null ? null : n(r.marks_start), countsDown: Boolean(r.counts_down), maker: (r.maker ?? null) as string | null, batch: (r.batch ?? null) as string | null, certificate: (r.certificate ?? null) as string | null, status: r.status as string,
      quality: (r.quality_state ?? 'released') as QualityState, heatId: r.heat_id ? fromBin(r.heat_id) : null, heat: null, parentId: r.parent_unit_id ? fromBin(r.parent_unit_id) : null, mark: (r.mark ?? null) as string | null, markVerified: r.mark_verified === null || r.mark_verified === undefined ? null : Boolean(r.mark_verified) };
  }
  /* the heats of units, with how many certificates in force cover each */
  async enrich(db: Kysely<any>, us: UnitView[]): Promise<UnitView[]> {
    const ids = [...new Set(us.map((u) => u.heatId).filter((x): x is string => !!x))];
    if (!ids.length) return us;
    const hs = await db.selectFrom('inv_heats').select(['id', 'maker', 'heat_no']).where('id', 'in', ids.map(toBin)).execute() as Row[];
    const cs = await db.selectFrom('inv_certificate_heats as ch').innerJoin('inv_certificates as c', 'c.id', 'ch.certificate_id').select(['ch.heat_id']).where('ch.heat_id', 'in', ids.map(toBin)).where('c.state', '=', 'active').execute() as Row[];
    const m = new Map(hs.map((h) => [fromBin(h.id), { maker: (h.maker ?? null) as string | null, heatNo: h.heat_no as string, certificates: cs.filter((c) => Buffer.compare(c.heat_id, h.id) === 0).length }]));
    return us.map((u) => (u.heatId ? { ...u, heat: m.get(u.heatId) ?? null } : u));
  }
  async certificatesOfHeat(db: Kysely<any>, heatId: Buffer) {
    const rows = await db.selectFrom('inv_certificate_heats as ch').innerJoin('inv_certificates as c', 'c.id', 'ch.certificate_id').select(['c.id', 'c.issuer', 'c.number', 'c.revision', 'c.cert_type', 'c.state', 'c.revoked_reason']).where('ch.heat_id', '=', heatId).orderBy('c.number').execute() as Row[];
    return rows.map((c) => ({ id: fromBin(c.id), issuer: c.issuer as string, number: c.number as string, revision: c.revision as string, type: (c.cert_type ?? null) as string | null, state: c.state as string, revokedReason: (c.revoked_reason ?? null) as string | null }));
  }
  async detail(db: Kysely<any>, id: string) {
    const r = await db.selectFrom('inv_units').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) return null;
    const res = await db.selectFrom('inv_reservations').selectAll().where('unit_id', '=', r.id).where('state', '=', 'active').orderBy('created_at').execute() as Row[];
    /* a cut's moves name the cut, not a document (AUD-RD #20) */
    const ms = await db.selectFrom('inv_unit_moves as m').leftJoin('inv_documents as d', 'd.id', 'm.document_id').select(['m.qty', 'm.left_after', 'm.moved_on', 'd.kind', 'd.number', 'm.document_id']).where('m.unit_id', '=', r.id).orderBy('m.id').execute() as Row[];
    const [unit] = await this.enrich(db, [this.view(r, res.reduce((t, x) => t + n(x.qty), 0))]);
    const kids = await db.selectFrom('inv_units').selectAll().where('parent_unit_id', '=', r.id).orderBy('serial').execute() as Row[];
    const parent = r.parent_unit_id ? await db.selectFrom('inv_units').select(['id', 'serial']).where('id', '=', r.parent_unit_id).executeTakeFirst() as Row | undefined : undefined;
    const ql = await db.selectFrom('inv_unit_quality').selectAll().where('unit_id', '=', r.id).orderBy('id').execute() as Row[];
    const certs = r.heat_id ? await this.certificatesOfHeat(db, r.heat_id as Buffer) : [];
    /* the cut this unit was cut by (for its cut card): the ledger in mm, the day, who cut */
    const ct = r.status === 'cut' ? await db.selectFrom('inv_unit_cuts').selectAll().where('parent_unit_id', '=', r.id).executeTakeFirst() as Row | undefined : undefined;
    return {
      unit: unit!,
      parent: parent ? { id: fromBin(parent.id), serial: parent.serial as string } : null,
      children: kids.map((k) => ({ id: fromBin(k.id), serial: k.serial as string, nominal: n(k.nominal), left: n(k.left_qty), status: k.status as string, quality: k.quality_state as QualityState, markVerified: k.mark_verified === null || k.mark_verified === undefined ? null : Boolean(k.mark_verified) })),
      quality: ql.map((q) => ({ from: (q.from_state ?? null) as string | null, to: q.to_state as string, cause: q.cause as string, reason: (q.reason ?? null) as string | null, at: String(q.created_at instanceof Date ? q.created_at.toISOString() : q.created_at), by: q.created_by ? fromBin(q.created_by) : null })),
      certificates: certs,
      cut: ct ? { parentMm: Number(ct.parent_mm), kerfMm: Number(ct.kerf_mm), scrapMm: Number(ct.scrap_mm), cutOn: day(ct.cut_on), note: (ct.note ?? null) as string | null, remnantId: ct.remnant_unit_id ? fromBin(ct.remnant_unit_id) : null, by: ct.created_by ? fromBin(ct.created_by) : null } : null,
      reservations: res.map((x) => ({ id: fromBin(x.id), qty: n(x.qty), owner: { module: x.owner_module as string, type: x.owner_type as string, id: fromBin(x.owner_id), ref: (x.owner_ref ?? null) as string | null }, note: (x.note ?? null) as string | null, version: Number(x.version) })),
      moves: ms.map((m) => ({ qty: n(m.qty), left: n(m.left_after), on: day(m.moved_on), kind: (m.kind ?? 'cut') as string, number: (m.number ?? null) as string | null, documentId: m.kind ? fromBin(m.document_id) : null })),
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

  /* ---------------------------------------------------------------- AUD-RD #20 (MAT-1): heats, certificates, cuts, quality */

  /* a cut of a unit into children (and a remnant), every millimetre kept: the parent's length left is exactly the children,
     the remnant, the kerf and the scrap. The parent leaves stock (status cut); the children carry its heat and
     certificates, and its quality unless a mark was not transferred and verified (then hold). The kerf and the scrap
     become one loss piece (rejected) that a scrap document takes out, so the stock and the units always agree. Same
     request twice: the first cut, nothing more. */
  async cut(trx: Kysely<any>, unitId: string, b: CutBody, unit: string, me: string, at: string): Promise<{ cutId: string; replay: boolean; children: { id: string; serial: string }[]; loss: { unitId: string; qty: number } | null }> {
    const idem = createHash('sha256').update(JSON.stringify([unitId, b])).digest('hex');
    const seen = await trx.selectFrom('inv_unit_cuts').select('id').where('idem_key', '=', idem).executeTakeFirst() as Row | undefined;
    if (seen) return { cutId: fromBin(seen.id), replay: true, children: [], loss: null };
    const st = await this.lockState(trx, [unitId]);
    const s = st.get(unitId);
    if (!s) throw new ProblemException(404, 'not-found', 'Not found');
    const r = s.row;
    if (r.status !== 'active') throw bad('invalid-state', 'Only a unit in stock is cut', [`invalid-state:${r.status}`]);
    if (s.reserved > 1e-6) throw bad('unit-reserved', 'A reserved unit is not cut', [`unit-reserved:${r.serial}`]);
    const parentQ = String(r.quality_state ?? 'released') as QualityState;
    if (parentQ === 'rejected') throw bad('unit-quality', 'A rejected piece is not cut', [`unit-quality:${r.serial}:rejected`]);
    const parentMm = toMm(s.left, unit);
    if (parentMm === null) throw bad('cut-unit', 'Only a length kept in whole millimetres is cut', [`cut-unit:${unit}`]);
    const pieces = [...b.children, ...(b.remnant ? [b.remnant] : [])];
    const led = cutLedger(parentMm, { children: b.children.map((c) => c.mm), remnant: b.remnant?.mm ?? 0, kerf: b.kerfMm, scrap: b.scrapMm });
    if (!led.ok) throw bad('cut-ledger', `The cut does not add up to the ${parentMm} mm left`, led.issues);
    const serials = pieces.map((c) => c.serial.trim());
    const twice = serials.filter((x, i) => serials.indexOf(x) !== i);
    const known = (await trx.selectFrom('inv_units').select('serial').where('item_id', '=', r.item_id).where('serial', 'in', serials).execute() as Row[]).map((x) => x.serial as string);
    if (twice.length || known.length) throw bad('serial-exists', 'A new piece needs a new number', [...twice.map((x) => `serial-twice:${x}`), ...known.map((x) => `serial-exists:${x}`)]);
    const cutId = toBin(uuidv7());
    const traced = !!r.heat_id || (await this.heatTracedOf(trx, [fromBin(r.item_id)])).size > 0;
    const move = (u: Buffer, qty: number, left: number) => trx.insertInto('inv_unit_moves').values({ id: toBin(uuidv7()), unit_id: u, document_id: cutId, line_id: cutId, qty: String(qty), left_after: String(left), warehouse_id: r.warehouse_id, moved_on: b.cutOn, reservation_id: null, created_at: at, created_by: toBin(me) }).execute();
    await trx.updateTable('inv_units').set({ left_qty: '0', status: 'cut', updated_by: toBin(me) }).where('id', '=', r.id).execute();
    await move(r.id, -s.left, 0);
    const children: { id: string; serial: string }[] = [];
    let remnantId: Buffer | null = null;
    const make = async (serial: string, mm: number, q: QualityState, mark: string | null, verified: boolean | null) => {
      const id = toBin(uuidv7());
      const qty = fromMm(mm, unit);
      await trx.insertInto('inv_units').values({ id, legal_entity_id: r.legal_entity_id, item_id: r.item_id, warehouse_id: r.warehouse_id, serial, nominal: String(qty), left_qty: String(qty), marks_start: null, counts_down: false, maker: r.maker ?? null, batch: r.batch ?? null, certificate: r.certificate ?? null, receipt_line_id: null, status: 'active',
        heat_id: r.heat_id ?? null, quality_state: q, parent_unit_id: r.id, cut_id: cutId, mark, mark_verified: verified, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await move(id, qty, qty);
      if (traced) await this.qualityLog(trx, id, null, q, 'cut', cutId, null, me, at);
      return id;
    };
    for (const c of pieces) {
      const q = traced ? childQuality(parentQ, c.markVerified) : 'released';
      const id = await make(c.serial.trim(), c.mm, q, c.mark?.trim() || (r.mark ?? null), traced ? c.markVerified : null);
      children.push({ id: fromBin(id), serial: c.serial.trim() });
      if (b.remnant && c === b.remnant) remnantId = id;
    }
    let loss: { unitId: string; qty: number } | null = null;
    const lossMm = b.kerfMm + b.scrapMm;
    if (lossMm > 0) {
      const id = await make(`${String(r.serial).slice(0, 44)}/L-${fromBin(cutId).slice(-8)}`, lossMm, 'rejected', null, null);
      loss = { unitId: fromBin(id), qty: fromMm(lossMm, unit) };
    }
    await trx.insertInto('inv_unit_cuts').values({ id: cutId, parent_unit_id: r.id, parent_mm: parentMm, kerf_mm: b.kerfMm, scrap_mm: b.scrapMm, remnant_unit_id: remnantId, idem_key: idem, cut_on: b.cutOn, note: b.note?.trim() || null, created_at: at, created_by: toBin(me) }).execute();
    return { cutId: fromBin(cutId), replay: false, children, loss };
  }

  /* a quality decision on a piece: release only with a known heat and maker, a certificate in force and a verified mark;
     hold and reject with a reason; rejected is final; never by who received or cut it */
  async setQuality(trx: Kysely<any>, unitId: string, to: QualityState, reason: string | null, me: string, at: string) {
    const r = await trx.selectFrom('inv_units').selectAll().where('id', '=', toBin(unitId)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!r) throw new ProblemException(404, 'not-found', 'Not found');
    const from = String(r.quality_state ?? 'released') as QualityState;
    if (!r.heat_id && !(await this.heatTracedOf(trx, [fromBin(r.item_id)])).size) throw bad('not-heat-traced', 'This item is not kept by heat', ['not-heat-traced']);
    if (!qualityMove(from, to)) throw bad('quality-move', `Not from ${from} to ${to}`, [`quality-move:${from}:${to}`]);
    if (r.created_by && fromBin(r.created_by) === me) throw new ProblemException(403, 'own-piece', 'Who received or cut a piece does not decide its quality', {}, [{ path: 'unit', message: 'own-piece' }]);
    if (to !== 'released' && (reason ?? '').trim().length < 3) throw bad('note-required', 'A hold or a rejection needs its reason', ['note-required']);
    if (to === 'released') {
      const h = r.heat_id ? await trx.selectFrom('inv_heats').select(['maker']).where('id', '=', r.heat_id).executeTakeFirst() as Row | undefined : undefined;
      const active = r.heat_id ? Number((await trx.selectFrom('inv_certificate_heats as ch').innerJoin('inv_certificates as c', 'c.id', 'ch.certificate_id').select((eb) => eb.fn.countAll().as('n')).where('ch.heat_id', '=', r.heat_id).where('c.state', '=', 'active').executeTakeFirst() as Row)?.n ?? 0) : 0;
      const blockers = releaseBlockers({ heatKnown: !!h, makerKnown: !!h?.maker, activeCertificates: active, markVerified: r.mark_verified === null || r.mark_verified === undefined ? null : Boolean(r.mark_verified), state: from });
      if (blockers.length) throw bad('release-blocked', 'This piece cannot be released yet', blockers);
    }
    await trx.updateTable('inv_units').set({ quality_state: to, updated_by: toBin(me) }).where('id', '=', r.id).execute();
    await this.qualityLog(trx, r.id, from, to, 'decision', null, reason?.trim() || null, me, at);
    return { from, to, serial: r.serial as string };
  }
  /* the mark carried over to a cut piece, verified by a second person (never by who cut it) */
  async verifyMark(trx: Kysely<any>, unitId: string, me: string, at: string) {
    const r = await trx.selectFrom('inv_units').selectAll().where('id', '=', toBin(unitId)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!r) throw new ProblemException(404, 'not-found', 'Not found');
    if (!r.cut_id) throw bad('not-cut', 'Only a cut piece has a transferred mark', ['not-cut']);
    if (r.mark_verified) throw bad('invalid-state', 'Already verified', ['invalid-state']);
    if (r.created_by && fromBin(r.created_by) === me) throw new ProblemException(403, 'own-piece', 'Who cut a piece does not verify its mark', {}, [{ path: 'unit', message: 'own-piece' }]);
    await trx.updateTable('inv_units').set({ mark_verified: true, updated_by: toBin(me) }).where('id', '=', r.id).execute();
    await this.qualityLog(trx, r.id, r.quality_state, r.quality_state, 'mark-verified', null, null, me, at);
  }

  /* certificates: issuer, number, revision (one record each), linked to the heats they cover (many-to-many) */
  async saveCertificate(trx: Kysely<any>, le: Buffer, b: { issuer: string; number: string; revision?: string | null; type?: string | null; issuedOn?: string | null; sha256?: string | null; heats: { maker?: string | null; heatNo: string; grade?: string | null }[] }, me: string, at: string): Promise<{ id: string; created: boolean; linked: number }> {
    const rev = b.revision?.trim() || '0';
    let row = await trx.selectFrom('inv_certificates').selectAll().where('legal_entity_id', '=', le).where('issuer', '=', b.issuer.trim()).where('number', '=', b.number.trim()).where('revision', '=', rev).forUpdate().executeTakeFirst() as Row | undefined;
    let created = false;
    if (row && row.state !== 'active') throw bad('certificate-revoked', 'This certificate was revoked: a new revision is a new record', ['certificate-revoked']);
    if (!row) {
      const id = toBin(uuidv7());
      await trx.insertInto('inv_certificates').values({ id, legal_entity_id: le, issuer: b.issuer.trim(), number: b.number.trim(), revision: rev, cert_type: b.type?.trim() || null, issued_on: b.issuedOn ?? null, file_sha256: b.sha256?.toLowerCase() ?? null, state: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute();
      row = { id };
      created = true;
    }
    let linked = 0;
    for (const h of b.heats) {
      const hid = await this.heatOf(trx, le, h.maker, h.heatNo, me, h.grade);
      if (!hid) continue;
      const has = await trx.selectFrom('inv_certificate_heats').select('id').where('certificate_id', '=', row.id).where('heat_id', '=', hid).executeTakeFirst();
      if (has) continue;
      await trx.insertInto('inv_certificate_heats').values({ id: toBin(uuidv7()), certificate_id: row.id, heat_id: hid, created_at: at, created_by: toBin(me) }).execute();
      linked++;
    }
    return { id: fromBin(row.id), created, linked };
  }
  async certificates(db: Kysely<any>, le: string) {
    const cs = await db.selectFrom('inv_certificates').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('number').limit(2000).execute() as Row[];
    const links = cs.length ? await db.selectFrom('inv_certificate_heats as ch').innerJoin('inv_heats as h', 'h.id', 'ch.heat_id').select(['ch.certificate_id', 'h.id', 'h.maker', 'h.heat_no', 'h.grade']).where('ch.certificate_id', 'in', cs.map((c) => c.id)).execute() as Row[] : [];
    return cs.map((c) => ({ id: fromBin(c.id), issuer: c.issuer as string, number: c.number as string, revision: c.revision as string, type: (c.cert_type ?? null) as string | null, issuedOn: day(c.issued_on), sha256: (c.file_sha256 ?? null) as string | null, state: c.state as string, revokedReason: (c.revoked_reason ?? null) as string | null,
      heats: links.filter((l) => Buffer.compare(l.certificate_id, c.id) === 0).map((l) => ({ id: fromBin(l.id), maker: (l.maker ?? null) as string | null, heatNo: l.heat_no as string, grade: (l.grade ?? null) as string | null })) }));
  }
  /* what revoking a certificate touches: the heats it alone covered and every piece of them (in stock, cut, issued) */
  async impact(db: Kysely<any>, certId: string) {
    const c = await db.selectFrom('inv_certificates').selectAll().where('id', '=', toBin(certId)).executeTakeFirst() as Row | undefined;
    if (!c) throw new ProblemException(404, 'not-found', 'Not found');
    const hs = await db.selectFrom('inv_certificate_heats as ch').innerJoin('inv_heats as h', 'h.id', 'ch.heat_id').select(['h.id', 'h.maker', 'h.heat_no']).where('ch.certificate_id', '=', c.id).execute() as Row[];
    const heats: { id: string; maker: string | null; heatNo: string; others: number }[] = [];
    for (const h of hs) {
      const o = await db.selectFrom('inv_certificate_heats as ch').innerJoin('inv_certificates as x', 'x.id', 'ch.certificate_id').select((eb) => eb.fn.countAll().as('n')).where('ch.heat_id', '=', h.id).where('x.state', '=', 'active').where('x.id', '!=', c.id).executeTakeFirst() as Row;
      heats.push({ id: fromBin(h.id), maker: (h.maker ?? null) as string | null, heatNo: h.heat_no as string, others: Number(o?.n ?? 0) });
    }
    const bare = heats.filter((h) => h.others === 0).map((h) => toBin(h.id));
    const us = bare.length ? await db.selectFrom('inv_units as u').innerJoin('inv_items as i', 'i.id', 'u.item_id').select(['u.id', 'u.serial', 'u.item_id', 'i.code', 'u.warehouse_id', 'u.status', 'u.quality_state', 'u.left_qty', 'u.heat_id']).where('u.heat_id', 'in', bare).orderBy('u.serial').execute() as Row[] : [];
    return { certificate: { id: certId, number: c.number as string, revision: c.revision as string, state: c.state as string }, heats,
      units: us.map((u) => ({ id: fromBin(u.id), serial: u.serial as string, itemId: fromBin(u.item_id), item: u.code as string, warehouseId: fromBin(u.warehouse_id), status: u.status as string, quality: u.quality_state as QualityState, left: n(u.left_qty), heatId: fromBin(u.heat_id) })) };
  }
  /* revoking: the record stays (state revoked, the reason, who, when); every released piece left with no certificate in
     force goes on hold, each move logged; nothing is deleted, and the list of what it touched comes back */
  async revoke(trx: Kysely<any>, certId: string, reason: string, me: string, at: string) {
    const c = await trx.selectFrom('inv_certificates').selectAll().where('id', '=', toBin(certId)).forUpdate().executeTakeFirst() as Row | undefined;
    if (!c) throw new ProblemException(404, 'not-found', 'Not found');
    if (c.state !== 'active') throw bad('invalid-state', 'Already revoked', ['invalid-state']);
    const before = await this.impact(trx, certId);
    await trx.updateTable('inv_certificates').set((eb) => ({ state: 'revoked', revoked_reason: reason.trim(), revoked_by: toBin(me), revoked_at: at, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', c.id).execute();
    const held: string[] = [];
    for (const u of before.units) if (u.quality === 'released' && u.status !== 'cut' && u.status !== 'void') {
      await trx.updateTable('inv_units').set({ quality_state: 'hold', updated_by: toBin(me) }).where('id', '=', toBin(u.id)).execute();
      await this.qualityLog(trx, toBin(u.id), 'released', 'hold', 'certificate-revoked', c.id, reason.trim(), me, at);
      held.push(u.id);
    }
    return { ...before, held };
  }
  /* for site (AUD-RD #20): pieces of items kept by heat among a project's warehouses, by number, and their trace */
  async bySerials(db: Kysely<any>, projectId: string, serials: string[]): Promise<Map<string, { id: string; itemId: string }[]>> {
    const out = new Map<string, { id: string; itemId: string }[]>();
    const want = [...new Set(serials.map((x) => x.trim()).filter(Boolean))];
    if (!want.length) return out;
    const whs = await db.selectFrom('inv_warehouses').select('id').where('project_id', '=', toBin(projectId)).execute() as Row[];
    if (!whs.length) return out;
    const rows = await db.selectFrom('inv_units as u').innerJoin('inv_items as i', 'i.id', 'u.item_id').select(['u.id', 'u.serial', 'u.item_id']).where('u.warehouse_id', 'in', whs.map((w) => w.id)).where('u.serial', 'in', want).where('i.heat_traced', '=', true).execute() as Row[];
    for (const r of rows) { const k = r.serial as string; out.set(k, [...(out.get(k) ?? []), { id: fromBin(r.id), itemId: fromBin(r.item_id) }]); }
    return out;
  }
  async traceOf(db: Kysely<any>, ids: string[]): Promise<Map<string, TraceEnd>> {
    const out = new Map<string, TraceEnd>();
    const want = [...new Set(ids)];
    if (!want.length) return out;
    const rows = await db.selectFrom('inv_units as u').leftJoin('inv_heats as h', 'h.id', 'u.heat_id').select(['u.id', 'u.serial', 'u.item_id', 'u.quality_state', 'u.heat_id', 'h.maker', 'h.heat_no']).where('u.id', 'in', want.map(toBin)).execute() as Row[];
    const hids = rows.map((r) => r.heat_id).filter(Boolean) as Buffer[];
    const cs = hids.length ? await db.selectFrom('inv_certificate_heats as ch').innerJoin('inv_certificates as c', 'c.id', 'ch.certificate_id').select(['ch.heat_id']).where('ch.heat_id', 'in', hids).where('c.state', '=', 'active').execute() as Row[] : [];
    for (const r of rows) out.set(fromBin(r.id), { id: fromBin(r.id), serial: r.serial as string, itemId: fromBin(r.item_id), quality: (r.quality_state ?? 'released') as QualityState, heatKnown: !!r.heat_id, makerKnown: !!r.maker, certified: !!r.heat_id && cs.some((c) => Buffer.compare(c.heat_id, r.heat_id) === 0), heat: r.heat_id ? `${r.maker ?? '?'} ${r.heat_no}` : null });
    return out;
  }
}
