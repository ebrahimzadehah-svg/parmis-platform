/* Equipment P0 (docs/research/rnd/EQUIPMENT.md): machines, assignments, usage, meter readings, certificates, preventive
   maintenance, work orders and internal hire rates. Rights by place (the machine's legal entity; an assignment or usage
   also at its project). The rules are pure, in @pax/domain equipment.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { assignBlocked, assignmentsOverlap, fuelFits, hireUnitOf, fuelRates, localDay, meterSegment, inspectionResult, projectDetailCode, type InspectionItem, certState, currentCerts, doubleBooking, hireCharge, machineStatus, meterIssue, PERMIT_MAX_DAYS, pmState, type RateBand } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, applyScope } from '../../company-core/public-api';
import { NumberingService } from '../../numbering/public-api';
import { FinanceService } from '../../finance/public-api';
import { ProcurementService } from '../../procurement/public-api';

type Row = Record<string, any>;
const P = { view: 'equipment.machine.view', manage: 'equipment.machine.manage', usage: 'equipment.usage.record', maint: 'equipment.maintenance.manage', rate: 'equipment.rate.manage', permit: 'equipment.safety.permit', inspect: 'equipment.inspection.record' } as const;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
const conflict = (slug: string, title: string, issues: string[] = []) => new ProblemException(409, slug, title, {}, issues.map((m) => ({ path: 'equipment', message: m })));
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const latestDay = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
type Can = Record<keyof typeof P, boolean>;

export interface MachineBody { legalEntityId: string; code: string; name: string; machineClass: string; maker?: string | null; model?: string | null; serial?: string | null; plate?: string | null; year?: number | null; ownership: 'own' | 'hired' | 'leased'; meterUnit?: 'hour' | 'km'; fuelNorm?: number | null }

@Injectable()
export class EquipmentService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(ProcurementService) private readonly procurement: ProcurementService,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Machines are kept by people'); return ctx.actor.userId; }
  private async can(ctx: RequestContext, le: string, projectId: string | null): Promise<{ db: Kysely<any>; me: string; can: Can }> {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    let orgUnitId: string | null = null;
    if (projectId) {
      const p = await db.selectFrom('core_projects').select(['legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
      if (!p || fromBin(p.legal_entity_id) !== le) throw invalid('projectId', 'unknown', 'A project of the machine\'s legal entity');
      orgUnitId = p.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null;
    }
    const scope = { projectId, legalEntityId: le, orgUnitId } as never;
    const keys = Object.keys(P) as (keyof typeof P)[];
    const got = await Promise.all(keys.map(async (k) => (await this.authz.check(ctx, P[k], scope)).allowed));
    const can = Object.fromEntries(keys.map((k, i) => [k, got[i]!])) as Can;
    can.view = can.view || can.manage || can.usage || can.maint || can.rate;
    return { db, me, can };
  }
  private async needRight(ctx: RequestContext, le: string, projectId: string | null, k: keyof typeof P) {
    const r = await this.can(ctx, le, projectId);
    if (!r.can[k]) throw denied(k === 'view' ? 'Not on the machines of this place' : `Needs ${P[k]}`);
    return r;
  }
  private async machineRow(db: Kysely<any>, id: string, lock = false): Promise<Row> {
    let q = db.selectFrom('eqp_machines').selectAll().where('id', '=', toBin(id));
    if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    return r;
  }

  /* E07-02: "today" is the day where the company is (localDay, as the ledger does since A-07), never UTC: a check at 06:00
     in Tehran is dated that day */
  private countries = new Map<string, string | null>();
  private async todayOf(db: Kysely<any>, le: string | Buffer): Promise<string> {
    const k = typeof le === 'string' ? le : fromBin(le);
    if (!this.countries.has(k)) { const c = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(k)).executeTakeFirst() as Row | undefined; this.countries.set(k, (c?.country ?? null) as string | null); }
    return localDay(this.countries.get(k));
  }

  /* E07-04: where the company requires it, work hours need a check that day that did not stop the machine */
  private async checkedOn(db: Kysely<any>, m: Row, d: string) {
    if (!(await this.settingsRow(db, fromBin(m.legal_entity_id))).requireCheck) return true;
    return !!(await db.selectFrom('eqp_inspections').select('id').where('machine_id', '=', m.id).where('day', '=', d).where('result', '!=', 'critical').executeTakeFirst());
  }
  /* E07-01: the machine was down that day (a corrective work order open on it) */
  private async downOn(db: Kysely<any>, machineId: Buffer, d: string) {
    const w = await db.selectFrom('eqp_work_orders').select('id').where('machine_id', '=', machineId).where('kind', '=', 'corrective').where('opened_on', '<=', d).where((eb) => eb.or([eb('closed_on', 'is', null), eb('closed_on', '>', d)])).executeTakeFirst();
    return !!w;
  }

  /* EQP-04: the status from the facts, in one place */
  private async refreshStatus(trx: Kysely<any>, machineId: Buffer) {
    const T = await this.todayOf(trx, ((await trx.selectFrom('eqp_machines').select('legal_entity_id').where('id', '=', machineId).executeTakeFirst()) as Row).legal_entity_id);
    const open = await trx.selectFrom('eqp_work_orders').select('id').where('machine_id', '=', machineId).where('kind', '=', 'corrective').where('state', '=', 'open').executeTakeFirst();
    const asg = await trx.selectFrom('eqp_assignments').select(['from_day', 'to_day', 'state']).where('machine_id', '=', machineId).execute() as Row[];
    const status = machineStatus({ openCorrective: !!open, assignments: asg.map((a) => ({ from: day(a.from_day)!, to: day(a.to_day), cancelled: a.state === 'cancelled' })), today: T });
    await trx.updateTable('eqp_machines').set((eb) => ({ status, version: eb('version', '+', 1) })).where('id', '=', machineId).execute();
  }
  /* EQP-01, 02, 03: on a day, is the machine blocked by an expired certificate (each kind by its latest), unless a
     permission covers that day */
  private async blockedOn(db: Kysely<any>, m: Row, certs: Row[], d: string) {
    /* AUD #32: a kind the entity never lets a permission cover blocks whatever permission exists */
    const never = (await this.settingsRow(db, fromBin(m.legal_entity_id))).noPermitKinds;
    /* EQP-R3: a permission covers the days from its grant to its end */
    const permit = m.permit_until && day(m.permit_until)! >= d && (!m.permit_from || day(m.permit_from)! <= d) ? String(m.permit_reason) : null;
    return { blocked: assignBlocked(certs.map((c) => ({ kind: String(c.kind), validUntil: day(c.valid_until)! })), d, !!permit, never), never: assignBlocked(certs.map((c) => ({ kind: String(c.kind), validUntil: day(c.valid_until)! })), d, true, never), permit, permitUntil: m.permit_until ? day(m.permit_until) : null };
  }

  /* ---------------------------------------------------------------- settings per legal entity */
  private async settingsRow(db: Kysely<any>, le: string) {
    const x = await db.selectFrom('eqp_settings').selectAll().where('legal_entity_id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    return { certKinds: x ? json<string[]>(x.cert_kinds, []) : [], permitMaxDays: x ? Number(x.permit_max_days) : PERMIT_MAX_DAYS, checklists: x ? json<Record<string, InspectionItem[]>>(x.checklists, {}) : {}, requireCheck: x ? Boolean(x.require_check) : false, noPermitKinds: x ? json<string[]>(x.no_permit_kinds, []) : [], version: x ? Number(x.version) : 0 };
  }
  async settings(ctx: RequestContext, le: string) {
    const r = await this.can(ctx, le, null);
    if (!r.can.view && !r.can.manage && !r.can.permit) throw denied(`Needs ${P.view}`);
    return { ...(await this.settingsRow(r.db, le)), can: { kinds: r.can.manage, permit: r.can.permit } };
  }
  /* the equipment manager keeps the list of certificate kinds; the HSE officer the longest permission (1 to 90 days) */
  async saveSettings(ctx: RequestContext, le: string, b: { certKinds?: string[]; permitMaxDays?: number; reason?: string | null; checklists?: Record<string, InspectionItem[]>; requireCheck?: boolean; noPermitKinds?: string[]; expectedVersion: number }) {
    const r = await this.can(ctx, le, null);
    if ((b.certKinds !== undefined || b.checklists !== undefined || b.requireCheck !== undefined) && !r.can.manage) throw denied(`Needs ${P.manage}`);
    /* E-07: a checklist per machine class (its key, lower case), items with unique ids and a text */
    const lists = b.checklists === undefined ? undefined : Object.fromEntries(Object.entries(b.checklists).map(([k, v]) => [k.trim().toLowerCase(), v.map((i) => ({ id: i.id.trim(), text: i.text.trim(), critical: !!i.critical }))]).filter(([k]) => !!k));
    if (lists) for (const [k, v] of Object.entries(lists) as [string, InspectionItem[]][]) {
      if (v.some((i) => !i.id || i.text.length < 2) || new Set(v.map((i) => i.id)).size !== v.length) throw invalid(`checklists.${k}`, 'items', 'Each item has its own id and a text');
    }
    if (b.permitMaxDays !== undefined && !r.can.permit) throw denied(`Needs ${P.permit}`);
    /* AUD #32: the one who grants safety permissions says which certificate kinds none may cover (a gas detector's
       calibration); each is a kind of the list; taking a kind off says why (kept in the audit) */
    if (b.noPermitKinds !== undefined && !r.can.permit) throw denied(`Needs ${P.permit}`);
    /* duplicates (in any case) merged, the first spelling kept */
    const kinds = b.certKinds === undefined ? undefined : b.certKinds.map((k) => k.trim()).filter(Boolean).filter((k, i, all) => all.findIndex((y) => y.toLowerCase() === k.toLowerCase()) === i);
    if (b.permitMaxDays !== undefined && !(Number.isInteger(b.permitMaxDays) && b.permitMaxDays >= 1 && b.permitMaxDays <= 90)) throw invalid('permitMaxDays', 'range', 'Between 1 and 90 days');
    /* EQP2-02: the one who grants permissions sets their longest; above the default 30 days he says why (kept in the audit) */
    if (b.permitMaxDays !== undefined && b.permitMaxDays > PERMIT_MAX_DAYS && (b.reason?.trim().length ?? 0) < 10) throw invalid('reason', 'required', `Above ${PERMIT_MAX_DAYS} days, say why (at least 10 characters)`);
    const cur = await r.db.selectFrom('eqp_settings').select(['id', 'version']).where('legal_entity_id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    if ((cur ? Number(cur.version) : 0) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
    let never: string[] | undefined;
    if (b.noPermitKinds !== undefined) {
      const was = await this.settingsRow(r.db, le);
      const listed = kinds ?? was.certKinds;
      never = b.noPermitKinds.map((k) => k.trim()).filter(Boolean).map((k) => listed.find((y) => y.toLowerCase() === k.toLowerCase()) ?? '').filter((k, i, all) => all.indexOf(k) === i);
      if (never.some((k) => !k)) throw invalid('noPermitKinds', 'not-listed', 'Each kind is one of the certificate kinds of the list');
      const dropped = was.noPermitKinds.filter((k) => !never!.some((y) => y.toLowerCase() === k.toLowerCase()));
      if (dropped.length && (b.reason?.trim().length ?? 0) < 10) throw invalid('reason', 'required', 'Say why a kind may again be covered by a safety permission (at least 10 characters)');
    }
    /* EQP2-04: two first saves at once: the second is told to reload, not a server error */
    if (!cur) await r.db.insertInto('eqp_settings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), cert_kinds: JSON.stringify(kinds ?? []), permit_max_days: b.permitMaxDays ?? PERMIT_MAX_DAYS, checklists: JSON.stringify(lists ?? {}), require_check: b.requireCheck ?? false, no_permit_kinds: JSON.stringify(never ?? []), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute()
      .catch((e: { code?: string }) => { if (e?.code === 'ER_DUP_ENTRY') throw conflict('version-conflict', 'Changed meanwhile; reload'); throw e; });
    else {
      const u = await r.db.updateTable('eqp_settings').set((eb) => ({ ...(kinds !== undefined ? { cert_kinds: JSON.stringify(kinds) } : {}), ...(b.permitMaxDays !== undefined ? { permit_max_days: b.permitMaxDays } : {}), ...(lists !== undefined ? { checklists: JSON.stringify(lists) } : {}), ...(b.requireCheck !== undefined ? { require_check: b.requireCheck } : {}), ...(never !== undefined ? { no_permit_kinds: JSON.stringify(never) } : {}), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
    }
    await this.audit.record(r.db, ctx, { action: 'equipment.settings.saved', objectModule: 'equipment', objectType: 'settings', objectId: le, changes: { certKinds: kinds, permitMaxDays: b.permitMaxDays, noPermitKinds: never, reason: b.reason?.trim() || null } });
  }

  /* ---------------------------------------------------------------- the register */
  async places(ctx: RequestContext) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const f = await this.authz.scopeFilter(ctx, P.manage);
    const ents = await applyScope(db.selectFrom('core_legal_entities as e').select(['e.id', 'e.name']), f, { legalEntity: 'e.id' }).execute() as Row[];
    const fu = await this.authz.scopeFilter(ctx, P.view);
    const projs = await applyScope(db.selectFrom('core_projects as p').select(['p.id', 'p.code', 'p.name', 'p.legal_entity_id']).where('p.status', '!=', 'archived'), fu, { legalEntity: 'p.legal_entity_id', project: 'p.id' }).limit(1000).execute() as Row[];
    /* settings: the HSE officer sets the longest permission, so the entities he permits in count too */
    const fp = await this.authz.scopeFilter(ctx, P.permit);
    const pents = await applyScope(db.selectFrom('core_legal_entities as e').select(['e.id', 'e.name']), fp, { legalEntity: 'e.id' }).execute() as Row[];
    const settingsEntities = [...new Map([...ents, ...pents].map((e) => [fromBin(e.id), { id: fromBin(e.id), name: e.name as string }])).values()];
    /* the monthly internal hire: the entities where one holds the rate right */
    const fr = await this.authz.scopeFilter(ctx, P.rate);
    const hireEntities = (await applyScope(db.selectFrom('core_legal_entities as e').select(['e.id', 'e.name']), fr, { legalEntity: 'e.id' }).execute() as Row[]).map((e) => ({ id: fromBin(e.id), name: e.name as string }));
    return { settingsEntities, hireEntities, entities: ents.map((e) => ({ id: fromBin(e.id), name: e.name as string })), projects: projs.map((p) => ({ id: fromBin(p.id), code: p.code as string, name: p.name as string, legalEntityId: fromBin(p.legal_entity_id) })) };
  }
  async machines(ctx: RequestContext) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const f = await this.authz.scopeFilter(ctx, P.view);
    const fm = await this.authz.scopeFilter(ctx, P.manage);
    const rows = new Map<string, Row>();
    for (const ff of [f, fm]) for (const r of await applyScope(db.selectFrom('eqp_machines as m').selectAll('m'), ff, { legalEntity: 'm.legal_entity_id' }).orderBy('m.code').limit(2000).execute() as Row[]) rows.set(fromBin(r.id), r);
    /* machines assigned to a project one may see, too */
    /* E07-02: across entities, the latest local day of the countries served (the per-machine status below uses its own) */
    const tq = [localDay('IR'), localDay('FR'), localDay(null)].sort().at(-1)!;
    const fa = await applyScope(db.selectFrom('eqp_assignments as a').innerJoin('eqp_machines as m', 'm.id', 'a.machine_id').selectAll('m')/* EQP-R4: at the project now, by the dates */ .where('a.state', '!=', 'cancelled').where('a.from_day', '<=', tq).where((eb) => eb.or([eb('a.to_day', 'is', null), eb('a.to_day', '>=', tq)])), f, { project: 'a.project_id' }).limit(2000).execute() as Row[];
    for (const r of fa) rows.set(fromBin(r.id), r);
    const list = [...rows.values()];
    const certs = list.length ? await db.selectFrom('eqp_certificates').select(['machine_id', 'kind', 'valid_until']).where('machine_id', 'in', list.map((m) => m.id)).execute() as Row[] : [];
    /* EQP-R1: the status as of today, from the facts */
    const asgAll = list.length ? await db.selectFrom('eqp_assignments').select(['machine_id', 'from_day', 'to_day', 'state']).where('machine_id', 'in', list.map((m) => m.id)).execute() as Row[] : [];
    const downs = list.length ? await db.selectFrom('eqp_work_orders').select('machine_id').where('machine_id', 'in', list.map((m) => m.id)).where('kind', '=', 'corrective').where('state', '=', 'open').execute() as Row[] : [];
    const dayOf = new Map<string, string>();
    for (const m of list) { const k = fromBin(m.legal_entity_id); if (!dayOf.has(k)) dayOf.set(k, await this.todayOf(db, k)); }
    /* E-09: a hired machine standing idle at a project is shown on the list */
    const terms = list.length ? await db.selectFrom('eqp_external_terms').selectAll().where('machine_id', 'in', list.map((m) => m.id)).where('state', '=', 'active').execute() as Row[] : [];
    const idle = new Map<string, number>();
    for (const t of terms) { const m = list.find((x) => Buffer.compare(x.id, t.machine_id) === 0)!; const i = await this.idleFor(db, m, t); if (i) idle.set(fromBin(m.id), i.days); }
    return { items: list.sort((a, b) => String(a.code).localeCompare(String(b.code))).map((m) => {
      const t = dayOf.get(fromBin(m.legal_entity_id))!;
      const mine = currentCerts(certs.filter((c) => Buffer.compare(c.machine_id, m.id) === 0).map((c) => ({ kind: String(c.kind), validUntil: day(c.valid_until)! }))).map((c) => certState(c.validUntil, t));
      const worst = mine.includes('expired') ? 'expired' : mine.includes('warn-7') ? 'warn-7' : mine.includes('warn-30') ? 'warn-30' : mine.length ? 'valid' : null;
      const status = machineStatus({ openCorrective: downs.some((d) => Buffer.compare(d.machine_id, m.id) === 0), assignments: asgAll.filter((a) => Buffer.compare(a.machine_id, m.id) === 0).map((a) => ({ from: day(a.from_day)!, to: day(a.to_day), cancelled: a.state === 'cancelled' })), today: t });
      return { ...this.machineView(m), status, certificate: worst, idleDays: idle.get(fromBin(m.id)) ?? null };
    }) };
  }
  private machineView(m: Row) {
    return { id: fromBin(m.id), legalEntityId: fromBin(m.legal_entity_id), code: m.code as string, name: m.name as string, machineClass: m.machine_class as string, maker: (m.maker ?? null) as string | null, model: (m.model ?? null) as string | null,
      serial: (m.serial ?? null) as string | null, plate: (m.plate ?? null) as string | null, year: m.year === null ? null : Number(m.year), ownership: m.ownership as string, meterUnit: m.meter_unit as string, meter: n(m.meter_value),
      fuelNorm: m.fuel_norm === null ? null : n(m.fuel_norm), status: m.status as string, permit: m.permit_until ? { reason: (m.permit_reason ?? null) as string | null, until: day(m.permit_until)! } : null, version: Number(m.version) };
  }
  async saveMachine(ctx: RequestContext, id: string | null, b: MachineBody & { expectedVersion?: number }) {
    const r = await this.needRight(ctx, b.legalEntityId, null, 'manage');
    const cols = { legal_entity_id: toBin(b.legalEntityId), code: b.code.trim().toUpperCase(), name: b.name.trim(), machine_class: b.machineClass.trim(), maker: b.maker?.trim() || null, model: b.model?.trim() || null, serial: b.serial?.trim() || null,
      plate: b.plate?.trim() || null, year: b.year ?? null, ownership: b.ownership, meter_unit: b.meterUnit ?? 'hour', fuel_norm: b.fuelNorm === null || b.fuelNorm === undefined ? null : String(b.fuelNorm) };
    const dup = await r.db.selectFrom('eqp_machines').select('id').where('legal_entity_id', '=', cols.legal_entity_id).where('code', '=', cols.code).executeTakeFirst() as Row | undefined;
    if (dup && (!id || fromBin(dup.id) !== id)) throw conflict('duplicate-code', 'A machine with this code exists');
    if (!id) {
      const nid = uuidv7();
      await r.db.insertInto('eqp_machines').values({ id: toBin(nid), ...cols, meter_value: '0', status: 'available', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(r.db, ctx, { action: 'equipment.machine.created', objectModule: 'equipment', objectType: 'machine', objectId: nid, changes: { code: cols.code } });
      return { id: nid };
    }
    const cur = await this.machineRow(r.db, id);
    if (fromBin(cur.legal_entity_id) !== b.legalEntityId) throw invalid('legalEntityId', 'fixed', 'A machine stays in its legal entity');
    const u = await r.db.updateTable('eqp_machines').set((eb) => ({ ...cols, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', cur.id).where('version', '=', b.expectedVersion ?? -1).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
    return { id };
  }

  /* the card of a machine: its assignments, recent usage, certificates, maintenance with its state, work orders, rates */
  async machine(ctx: RequestContext, id: string) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, id);
    const T = await this.todayOf(db0, m.legal_entity_id);
    const le = fromBin(m.legal_entity_id);
    const r = await this.can(ctx, le, null);
    const asg = await r.db.selectFrom('eqp_assignments').selectAll().where('machine_id', '=', m.id).orderBy('from_day', 'desc').execute() as Row[];
    /* a project-scoped viewer sees the machine while it is assigned to his project */
    if (!r.can.view) {
      let ok = false;
      /* EQP-R4: the assignments covering today, by their dates */
      const t0 = T;
      for (const a of asg.filter((x) => x.state !== 'cancelled' && day(x.from_day)! <= t0 && (day(x.to_day) ?? '9999-12-31') >= t0)) if ((await this.can(ctx, le, fromBin(a.project_id))).can.view) { ok = true; break; }
      if (!ok) throw denied('Not on the machines of this place');
    }
    const t = T;
    const certs = await r.db.selectFrom('eqp_certificates').selectAll().where('machine_id', '=', m.id).orderBy('valid_until').execute() as Row[];
    const plans = await r.db.selectFrom('eqp_pm_plans').selectAll().where('machine_id', '=', m.id).execute() as Row[];
    const usage = await r.db.selectFrom('eqp_usage').selectAll().where('machine_id', '=', m.id).orderBy('day', 'desc').limit(200).execute() as Row[];
    const wos = await r.db.selectFrom('eqp_work_orders').selectAll().where('machine_id', '=', m.id).orderBy('opened_on', 'desc').limit(200).execute() as Row[];
    const fuel = await r.db.selectFrom('eqp_fuel').select(['id', 'day', 'source', 'litres', 'meter', 'cost', 'reference', 'full_tank']).where('machine_id', '=', m.id).orderBy('day', 'desc').limit(120).execute() as Row[];
    const replacedOn = (await r.db.selectFrom('eqp_meter_readings').select('read_on').where('machine_id', '=', m.id).where('replaced', '=', true).execute() as Row[]).map((x) => day(x.read_on)!);
    const insp = await r.db.selectFrom('eqp_inspections').select(['id', 'day', 'result', 'answers', 'created_at']).where('machine_id', '=', m.id).orderBy('created_at', 'desc').limit(30).execute() as Row[];
    const checklist = (await this.settingsRow(r.db, fromBin(m.legal_entity_id))).checklists[String(m.machine_class).trim().toLowerCase()] ?? [];
    const readings = await r.db.selectFrom('eqp_meter_readings').selectAll().where('machine_id', '=', m.id).orderBy('read_on', 'desc').orderBy('created_at', 'desc').limit(50).execute() as Row[];
    const projects = asg.length ? await r.db.selectFrom('core_projects').select(['id', 'code', 'name']).where('id', 'in', [...new Set(asg.map((a) => (a.project_id as Buffer).toString('hex')))].map((h) => Buffer.from(h, 'hex'))).execute() as Row[] : [];
    const pname = (pid: Buffer) => { const p = projects.find((x) => Buffer.compare(x.id, pid) === 0); return p ? `${p.code} · ${p.name}` : null; };
    /* EQP-R1: the status as of today, from the facts (a stored status may be a day old) */
    const openCorr = wos.some((w) => w.kind === 'corrective' && w.state === 'open');
    const status = machineStatus({ openCorrective: openCorr, assignments: asg.map((a) => ({ from: day(a.from_day)!, to: day(a.to_day), cancelled: a.state === 'cancelled' })), today: t });
    return {
      machine: { ...this.machineView(m), status }, can: r.can,
      assignments: asg.map((a) => ({ id: fromBin(a.id), projectId: fromBin(a.project_id), project: pname(a.project_id), from: day(a.from_day)!, to: day(a.to_day), state: a.state as string, safetyPermission: (a.safety_permission ?? null) as string | null,
        /* EQP-R1: covering today, by its dates */
        current: a.state !== 'cancelled' && day(a.from_day)! <= t && (day(a.to_day) ?? '9999-12-31') >= t })),
      certificates: (() => { const cur = new Set(currentCerts(certs.map((c) => ({ id: fromBin(c.id), kind: String(c.kind), validUntil: day(c.valid_until)! }))).map((c) => c.id));
        return certs.map((c) => ({ id: fromBin(c.id), kind: c.kind as string, reference: (c.reference ?? null) as string | null, validUntil: day(c.valid_until)!, state: cur.has(fromBin(c.id)) ? certState(day(c.valid_until)!, t) : 'superseded', version: Number(c.version) })); })(),
      plans: plans.map((p) => ({ id: fromBin(p.id), name: p.name as string, everyHours: p.every_hours === null ? null : n(p.every_hours), everyDays: p.every_days === null ? null : Number(p.every_days), lastHours: n(p.last_hours), lastDay: day(p.last_day)!,
        ...pmState({ everyHours: p.every_hours === null ? null : n(p.every_hours), everyDays: p.every_days === null ? null : Number(p.every_days), lastHours: n(p.last_hours), lastDay: day(p.last_day)!, nowHours: n(m.meter_value), today: t }) })),
      usage: usage.map((u) => ({ id: fromBin(u.id), projectId: fromBin(u.project_id), project: pname(u.project_id), day: day(u.day)!, work: n(u.work_hours), idle: n(u.idle_hours), down: n(u.down_hours), state: u.state as string, source: u.source as string, splitReason: (u.split_reason ?? null) as string | null, note: (u.note ?? null) as string | null, version: Number(u.version) })),
      /* E-07: the daily checks, latest first, and the checklist of the class for a new one */
      inspections: insp.map((x) => ({ id: fromBin(x.id), day: day(x.day)!, result: x.result as string, failed: json<{ text: string; ok: boolean; note: string | null; critical: boolean }[]>(x.answers, []).filter((a) => !a.ok).map((a) => ({ text: a.text, note: a.note, critical: a.critical })) })),
      checklist,
      /* E-10: the fills, latest first, each with its rate since the previous fill against the norm */
      fuel: fuelRates(fuel.map((f) => ({ id: fromBin(f.id), day: day(f.day)!, source: f.source as string, litres: n(f.litres), meter: n(f.meter), full: f.full_tank === null ? true : Boolean(f.full_tank), cost: f.cost === null ? null : n(f.cost), reference: (f.reference ?? null) as string | null, segment: meterSegment(replacedOn, day(f.day)!) })), m.fuel_norm === null ? null : n(m.fuel_norm)).reverse(),
      workOrders: wos.map((w) => ({ id: fromBin(w.id), projectId: w.project_id ? fromBin(w.project_id) : null, number: (w.number ?? null) as string | null, kind: w.kind as string, title: w.title as string, state: w.state as string, openedOn: day(w.opened_on)!, closedOn: day(w.closed_on), cost: w.cost === null ? null : n(w.cost), downHours: w.down_hours === null ? null : n(w.down_hours), version: Number(w.version) })),
      readings: readings.map((x) => ({ day: day(x.read_on)!, value: n(x.value), replaced: Boolean(x.replaced), reason: (x.reason ?? null) as string | null })),
    };
  }

  /* ---------------------------------------------------------------- assignments (an expired certificate blocks, E-08) */
  /* the HSE officer permits, with its reason and until a day, a machine whose certificate expired (scenario E) */
  async permit(ctx: RequestContext, machineId: string, b: { reason: string; until: string }) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    const T = await this.todayOf(db0, m.legal_entity_id);
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), null, 'permit');
    if ((b.reason?.trim().length ?? 0) < 10) throw invalid('reason', 'reason', 'Say why the machine may work with an expired certificate (at least 10 characters)');
    if (b.until < T) throw invalid('until', 'past', 'A permission ends today or later');
    /* EQP-03: never longer than the company's limit */
    const maxDays = (await this.settingsRow(r.db, fromBin(m.legal_entity_id))).permitMaxDays;
    const max = new Date(Date.parse(`${T}T00:00:00Z`) + maxDays * 86_400_000).toISOString().slice(0, 10);
    if (b.until > max) throw invalid('until', 'too-long', `A permission lasts at most ${maxDays} days`);
    /* AUD #32: a permission cannot cover a kind the company never lets one cover; only a renewed certificate restores it */
    const pc = await r.db.selectFrom('eqp_certificates').select(['kind', 'valid_until']).where('machine_id', '=', m.id).execute() as Row[];
    const never = (await this.settingsRow(r.db, fromBin(m.legal_entity_id))).noPermitKinds;
    if (assignBlocked(pc.map((c) => ({ kind: String(c.kind), validUntil: day(c.valid_until)! })), T, true, never)) throw conflict('certificate-no-permit', 'An expired certificate of a kind no safety permission may cover: only a renewed certificate restores the machine', ['certificate-no-permit']);
    await r.db.updateTable('eqp_machines').set((eb) => ({ permit_reason: b.reason.trim(), permit_by: toBin(r.me), permit_from: T, permit_until: b.until, version: eb('version', '+', 1) })).where('id', '=', m.id).execute();
    await this.audit.record(r.db, ctx, { action: 'equipment.machine.safety-permitted', objectModule: 'equipment', objectType: 'machine', objectId: machineId, changes: { reason: b.reason.trim(), until: b.until } });
  }
  async assign(ctx: RequestContext, machineId: string, b: { projectId: string; from: string; to?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const m0 = await this.machineRow(db0, machineId);
    const le = fromBin(m0.legal_entity_id);
    const r = await this.needRight(ctx, le, b.projectId, 'manage');
    if (b.to && b.to < b.from) throw invalid('to', 'order', 'The end comes after the start');
    return r.db.transaction().execute(async (trx) => {
      const m = await this.machineRow(trx, machineId, true);
      const T = await this.todayOf(trx, m.legal_entity_id);
      /* EQP-04: a machine down for repair is not assigned */
      if (await trx.selectFrom('eqp_work_orders').select('id').where('machine_id', '=', m.id).where('kind', '=', 'corrective').where('state', '=', 'open').executeTakeFirst()) throw conflict('machine-down', 'The machine is down for repair: close its work order first', ['machine-down']);
      /* EQP-01, 02: judged on the later of the start and today, each kind by its latest certificate */
      const judged = b.from > T ? b.from : T;
      const certs = await trx.selectFrom('eqp_certificates').select(['kind', 'valid_until']).where('machine_id', '=', m.id).execute() as Row[];
      const chk = await this.blockedOn(trx, m, certs, judged);
      if (chk.blocked && chk.never) throw conflict('certificate-no-permit', 'A certificate this company never lets a safety permission cover has expired: only a renewed certificate restores the machine', ['certificate-no-permit']);
      if (chk.blocked) throw conflict('certificate-expired', 'A certificate of this machine has expired: renew it, or the HSE officer records a safety permission', ['certificate-expired']);
      /* EQP-03: under a permission the assignment ends when the permission does */
      let to = b.to || null;
      const expiredNow = assignBlocked(certs.map((c) => ({ kind: String(c.kind), validUntil: day(c.valid_until)! })), judged, false);
      const permit = expiredNow ? chk.permit : null;
      if (permit) { if (!to || to > chk.permitUntil!) to = chk.permitUntil; }
      /* EQP-05: one place at a time, by dates, whatever the state of the other assignments */
      const others = await trx.selectFrom('eqp_assignments').select(['from_day', 'to_day']).where('machine_id', '=', m.id).where('state', '!=', 'cancelled').execute() as Row[];
      if (others.some((a) => assignmentsOverlap({ from: day(a.from_day)!, to: day(a.to_day) }, { from: b.from, to }))) throw conflict('assigned', 'The machine is assigned elsewhere over these dates: end that assignment first', ['assigned']);
      const id = uuidv7();
      await trx.insertInto('eqp_assignments').values({ id: toBin(id), machine_id: m.id, project_id: toBin(b.projectId), from_day: b.from, to_day: to, safety_permission: permit, permitted_by: permit ? m.permit_by : null, state: 'active', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.refreshStatus(trx, m.id);
      await this.audit.record(trx, ctx, { action: permit ? 'equipment.machine.assigned-with-safety-permission' : 'equipment.machine.assigned', objectModule: 'equipment', objectType: 'machine', objectId: machineId, projectId: b.projectId, changes: { from: b.from, to: b.to ?? null, permit } });
      return { id };
    });
  }
  async endAssignment(ctx: RequestContext, assignmentId: string, b: { to: string }) {
    const db0 = this.database.tenant(ctx);
    const a = await db0.selectFrom('eqp_assignments').selectAll().where('id', '=', toBin(assignmentId)).executeTakeFirst() as Row | undefined;
    if (!a) throw notFound();
    const m = await this.machineRow(db0, fromBin(a.machine_id));
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), fromBin(a.project_id), 'manage');
    if (b.to < day(a.from_day)!) throw invalid('to', 'order', 'The end comes after the start');
    /* EQP-03 note: an assignment given under a safety permission never runs past the permission */
    const certsE = a.safety_permission ? await db0.selectFrom('eqp_certificates').select(['kind', 'valid_until']).where('machine_id', '=', m.id).execute() as Row[] : [];
    const stillExpired = assignBlocked(certsE.map((c) => ({ kind: String(c.kind), validUntil: day(c.valid_until)! })), b.to, false);
    if (a.safety_permission && stillExpired && b.to > (a.to_day ? day(a.to_day)! : '9999-12-31') && (!m.permit_until || b.to > day(m.permit_until)!)) throw invalid('to', 'past-permit', 'Under a safety permission the assignment ends when the permission does');
    await r.db.transaction().execute(async (trx) => {
      /* EQP-05: the machine locked; an end in the future keeps the assignment until that day (by its dates) */
      await this.machineRow(trx, fromBin(m.id), true);
      /* EQP-R4: an ended assignment's end may be corrected; a later end never overlaps another assignment */
      const others = await trx.selectFrom('eqp_assignments').select(['from_day', 'to_day']).where('machine_id', '=', m.id).where('state', '!=', 'cancelled').where('id', '!=', a.id).execute() as Row[];
      if (others.some((o) => assignmentsOverlap({ from: day(o.from_day)!, to: day(o.to_day) }, { from: day(a.from_day)!, to: b.to }))) throw conflict('assigned', 'The machine is assigned elsewhere over these dates', ['assigned']);
      /* EQP-R1: the dates decide where the machine is; the state only says the assignment was ended */
      const u = await trx.updateTable('eqp_assignments').set((eb) => ({ to_day: b.to, state: 'ended', updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', a.id).where('state', '!=', 'cancelled').executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
      await this.refreshStatus(trx, m.id);
      await this.audit.record(trx, ctx, { action: 'equipment.assignment.ended', objectModule: 'equipment', objectType: 'machine', objectId: fromBin(m.id), projectId: fromBin(a.project_id), changes: { to: b.to } });
    });
  }

  /* ---------------------------------------------------------------- usage (G: one machine, one day; proposals accepted) */
  async recordUsage(ctx: RequestContext, machineId: string, b: { projectId: string; day: string; work: number; idle?: number; down?: number; splitReason?: string | null; note?: string | null; source?: 'entered' | 'daily-report'; sourceRef?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const m0 = await this.machineRow(db0, machineId);
    const r = await this.needRight(ctx, fromBin(m0.legal_entity_id), b.projectId, 'usage');
    if (b.day > latestDay()) throw invalid('day', 'future', 'Usage is not recorded for a future day');
    const total = b.work + (b.idle ?? 0) + (b.down ?? 0);
    if (!(b.work >= 0) || !(total > 0) || total > 24) throw invalid('work', 'hours', 'Hours between 0 and 24 in a day');
    return r.db.transaction().execute(async (trx) => {
      const m = await this.machineRow(trx, machineId, true);
      /* the machine is assigned to that project that day */
      const asg = await trx.selectFrom('eqp_assignments').select(['from_day', 'to_day']).where('machine_id', '=', m.id).where('project_id', '=', toBin(b.projectId)).execute() as Row[];
      if (!asg.some((a) => day(a.from_day)! <= b.day && (day(a.to_day) ?? '9999-12-31') >= b.day)) throw conflict('not-assigned', 'The machine was not assigned to this project that day', ['not-assigned']);
      /* EQP-03: no hours on a day the machine had an expired certificate and no permission covering it */
      const certsU = await trx.selectFrom('eqp_certificates').select(['kind', 'valid_until']).where('machine_id', '=', m.id).execute() as Row[];
      if ((await this.blockedOn(trx, m, certsU, b.day)).blocked) throw conflict('certificate-expired', 'A certificate of this machine had expired that day, with no safety permission', ['certificate-expired']);
      /* E07-01: no work on a day the machine was stopped (down hours stay allowed) */
      if (Number(b.work) > 0 && !(await this.checkedOn(trx, m, b.day))) throw conflict('no-check', 'The company requires the daily check before work hours: no passing check that day', ['no-check']);
      if (Number(b.work) > 0 && await this.downOn(trx, m.id, b.day)) throw conflict('machine-down', 'The machine was stopped that day (an open corrective work order): only down hours', ['machine-down']);
      const same = await trx.selectFrom('eqp_usage').select(['day', 'work_hours', 'idle_hours', 'down_hours']).where('machine_id', '=', m.id).where('day', '=', b.day)/* only accepted hours count: a proposal is checked when accepted, a withdrawn or replaced line is not hours */ .where('state', '=', 'accepted').execute() as Row[];
      const db = doubleBooking(same.map((u) => ({ day: day(u.day)!, hours: n(u.work_hours) + n(u.idle_hours) + n(u.down_hours) })), { day: b.day, hours: total }, !!b.splitReason?.trim());
      if (db) throw conflict(db, db === 'double-booked' ? 'This machine already has usage that day: split the hours with a reason' : 'More than 24 hours in a day', [db]);
      const id = uuidv7();
      const accept = b.source !== 'daily-report';
      await trx.insertInto('eqp_usage').values({ id: toBin(id), machine_id: m.id, project_id: toBin(b.projectId), day: b.day, work_hours: String(b.work), idle_hours: String(b.idle ?? 0), down_hours: String(b.down ?? 0), state: accept ? 'accepted' : 'proposed',
        source: b.source ?? 'entered', source_ref: b.sourceRef ?? null, split_reason: b.splitReason?.trim() || null, note: b.note?.trim() || null, decided_by: accept ? toBin(r.me) : null, decided_at: accept ? new Date() : null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'equipment.usage.recorded', objectModule: 'equipment', objectType: 'machine', objectId: machineId, projectId: b.projectId, changes: { day: b.day, work: b.work, idle: b.idle ?? 0, down: b.down ?? 0 } });
      return { id, state: accept ? 'accepted' : 'proposed' };
    });
  }
  /* P1: an approved daily report proposes the hours of the machines it names (site sends the lines in its event); each
     line once per report and machine, as 'proposed', for a recorder of the project to accept or refuse. A line for a
     machine of another company, unknown, or a malformed one is left out: the report stays the record of what was said. */
  async proposeFromReport(ctx: RequestContext, p: { projectId: string; reportId: string; date: string; lines: { machineId: string; work: number; idle?: number | null }[]; actorId: string | null }) {
    const db = this.database.tenant(ctx);
    const proj = await db.selectFrom('core_projects').select(['legal_entity_id']).where('id', '=', toBin(p.projectId)).executeTakeFirst() as Row | undefined;
    if (!proj) return { proposed: 0 };
    let proposed = 0;
    for (const l of p.lines) {
      if (!l?.machineId || !/^[0-9a-f-]{36}$/i.test(l.machineId)) continue;
      const work = Number(l.work); const idle = Number(l.idle ?? 0);
      if (!(work >= 0 && idle >= 0 && work + idle > 0 && work + idle <= 24)) continue;
      const base = `report:${p.reportId}:${l.machineId}`;
      /* DR-03: the check and the insert under the machine's lock, so a redelivered event never proposes twice */
      proposed += await db.transaction().execute(async (trx) => {
        const m = await trx.selectFrom('eqp_machines').select(['id', 'legal_entity_id']).where('id', '=', toBin(l.machineId)).forUpdate().executeTakeFirst() as Row | undefined;
        if (!m || Buffer.compare(m.legal_entity_id, proj.legal_entity_id) !== 0) return 0;
        const prior = await trx.selectFrom('eqp_usage').select(['state', 'work_hours', 'idle_hours']).where('source', '=', 'daily-report').where('source_ref', 'like', `${base}%`).where('state', 'in', ['proposed', 'accepted']).execute() as Row[];
        if (prior.some((x) => x.state === 'proposed')) return 0;
        /* DR-02: a corrected report proposes its new hours beside the accepted line; accepting it replaces that line */
        const acc = prior.find((x) => x.state === 'accepted');
        if (acc && n(acc.work_hours) === work && n(acc.idle_hours) === idle) return 0;
        const n0 = (await trx.selectFrom('eqp_usage').select('id').where('source', '=', 'daily-report').where('source_ref', 'like', `${base}%`).execute()).length;
        const by = p.actorId ? toBin(p.actorId) : null;
        await trx.insertInto('eqp_usage').values({ id: toBin(uuidv7()), machine_id: m.id, project_id: toBin(p.projectId), day: p.date, work_hours: String(work), idle_hours: String(idle), down_hours: '0', state: 'proposed', source: 'daily-report', source_ref: n0 ? `${base}#${n0 + 1}` : base, note: acc ? 'corrects the accepted hours of the same report' : null, created_by: by, updated_by: by }).execute();
        return 1;
      });
    }
    return { proposed };
  }
  /* a report taken back withdraws its proposals not yet decided; accepted hours stay, decided by a person, marked for review (DR-02) */
  async withdrawReport(ctx: RequestContext, reportId: string) {
    const db = this.database.tenant(ctx);
    const u = await db.updateTable('eqp_usage').set((eb) => ({ state: 'withdrawn', version: eb('version', '+', 1) })).where('source', '=', 'daily-report').where('source_ref', 'like', `report:${reportId}:%`).where('state', '=', 'proposed').executeTakeFirst();
    const f = await db.updateTable('eqp_usage').set((eb) => ({ note: 'the report was taken back: review these hours', version: eb('version', '+', 1) })).where('source', '=', 'daily-report').where('source_ref', 'like', `report:${reportId}:%`).where('state', '=', 'accepted').executeTakeFirst();
    return { withdrawn: Number(u.numUpdatedRows), flagged: Number(f.numUpdatedRows) };
  }

  async decideUsage(ctx: RequestContext, usageId: string, b: { accept: boolean; expectedVersion: number; replaces?: string | null; splitReason?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const u = await db0.selectFrom('eqp_usage').selectAll().where('id', '=', toBin(usageId)).executeTakeFirst() as Row | undefined;
    if (!u) throw notFound();
    const m = await this.machineRow(db0, fromBin(u.machine_id));
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), fromBin(u.project_id), 'usage');
    await r.db.transaction().execute(async (trx) => {
      await this.machineRow(trx, fromBin(m.id), true);
      /* accepting a proposal applies the rules of entered hours: at the project that day, a valid certificate (or a covering
         permission), one line a day unless split with its reason or replacing the entered one (DR-01), never over 24 hours */
      if (b.accept) {
        const d = day(u.day)!;
        const there = await trx.selectFrom('eqp_assignments').select('id').where('machine_id', '=', m.id).where('project_id', '=', u.project_id).where('state', '!=', 'cancelled').where('from_day', '<=', d).where((eb) => eb.or([eb('to_day', 'is', null), eb('to_day', '>=', d)])).executeTakeFirst();
        if (!there) throw conflict('not-assigned', 'The machine was not assigned to this project that day', ['not-assigned']);
        const certs = await trx.selectFrom('eqp_certificates').select(['kind', 'valid_until']).where('machine_id', '=', m.id).execute() as Row[];
        if ((await this.blockedOn(trx, m, certs, d)).blocked) throw conflict('certificate-expired', 'A certificate of this machine had expired that day, with no safety permission', ['certificate-expired']);
        if (n(u.work_hours) > 0 && !(await this.checkedOn(trx, m, d))) throw conflict('no-check', 'The company requires the daily check before work hours: no passing check that day', ['no-check']);
        if (n(u.work_hours) > 0 && await this.downOn(trx, m.id, d)) throw conflict('machine-down', 'The machine was stopped that day (an open corrective work order): these hours cannot be accepted', ['machine-down']);
        const same = await trx.selectFrom('eqp_usage').select(['id', 'source_ref', 'work_hours', 'idle_hours', 'down_hours']).where('machine_id', '=', m.id).where('day', '=', d).where('state', '=', 'accepted').where('id', '!=', u.id).execute() as Row[];
        /* DR-02: an earlier accepted line of the same report and machine is replaced by its correction */
        const base = u.source === 'daily-report' && u.source_ref ? String(u.source_ref).split('#')[0]! : null;
        const sameReport = base ? same.filter((x) => x.source_ref && String(x.source_ref).split('#')[0] === base) : [];
        let others = same.filter((x) => !sameReport.includes(x));
        const replaced = b.replaces ? others.find((x) => fromBin(x.id) === b.replaces) : undefined;
        if (b.replaces && !replaced) throw invalid('replaces', 'unknown', 'The line it replaces is an accepted line of this machine that day');
        if (replaced) others = others.filter((x) => x !== replaced);
        if (others.length && (b.splitReason?.trim().length ?? 0) < 5) throw conflict('already-has-hours', 'The machine already has hours that day: say whether these replace them, or why it is a second job', ['already-has-hours']);
        const before = others.reduce((t, x) => t + n(x.work_hours) + n(x.idle_hours) + n(x.down_hours), 0);
        if (before + n(u.work_hours) + n(u.idle_hours) + n(u.down_hours) > 24) throw conflict('over-24', 'With the hours already accepted that day, more than 24 hours', ['over-24']);
        for (const x of [...sameReport, ...(replaced ? [replaced] : [])]) await trx.updateTable('eqp_usage').set((eb) => ({ state: 'superseded', note: `replaced by ${usageId}`, version: eb('version', '+', 1) })).where('id', '=', x.id).where('state', '=', 'accepted').execute();
        if (others.length) await trx.updateTable('eqp_usage').set({ split_reason: b.splitReason!.trim() }).where('id', '=', u.id).execute();
      }
      const x = await trx.updateTable('eqp_usage').set((eb) => ({ state: b.accept ? 'accepted' : 'refused', decided_by: toBin(r.me), decided_at: new Date(), version: eb('version', '+', 1) })).where('id', '=', u.id).where('state', '=', 'proposed').where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(x.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile, or decided already; reload');
    });
  }

  /* ---------------------------------------------------------------- meter (C: never back unless replaced, with its reason) */
  async readMeter(ctx: RequestContext, machineId: string, b: { day: string; value: number; replaced?: boolean; reason?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const m0 = await this.machineRow(db0, machineId);
    const T = await this.todayOf(db0, m0.legal_entity_id);
    const r = await this.needRight(ctx, fromBin(m0.legal_entity_id), null, 'usage').catch(async () => {
      /* a project's recorder reads the meter of a machine assigned to his project */
      const a = await db0.selectFrom('eqp_assignments').select('project_id').where('machine_id', '=', m0.id)/* EQP-R4: at the project now, by the dates */ .where('state', '!=', 'cancelled').where('from_day', '<=', T).where((eb) => eb.or([eb('to_day', 'is', null), eb('to_day', '>=', T)])).executeTakeFirst() as Row | undefined;
      if (!a) throw denied(`Needs ${P.usage}`);
      return this.needRight(ctx, fromBin(m0.legal_entity_id), fromBin(a.project_id), 'usage');
    });
    if (b.day > latestDay()) throw invalid('day', 'future', 'A reading is not dated in the future');
    if (b.replaced && (b.reason?.trim().length ?? 0) < 5) throw invalid('reason', 'required', 'Say why the meter was replaced');
    return r.db.transaction().execute(async (trx) => {
      const m = await this.machineRow(trx, machineId, true);
      const issue = meterIssue(n(m.meter_value), b.value, !!b.replaced);
      if (issue) throw conflict(issue === 'backwards' ? 'meter-backwards' : 'validation', issue === 'backwards' ? 'A meter never goes back, unless it was replaced' : 'A reading is not negative', [issue]);
      await trx.insertInto('eqp_meter_readings').values({ id: toBin(uuidv7()), machine_id: m.id, read_on: b.day, value: String(b.value), replaced: !!b.replaced, reason: b.reason?.trim() || null, created_by: toBin(r.me) }).execute();
      await trx.updateTable('eqp_machines').set((eb) => ({ meter_value: String(b.value), version: eb('version', '+', 1) })).where('id', '=', m.id).execute();
      /* EQP-06: a replaced meter shifts the plans' last service by the same amount, so the hours left are kept */
      if (b.replaced) { const shift = b.value - n(m.meter_value); for (const pl of await trx.selectFrom('eqp_pm_plans').select(['id', 'last_hours']).where('machine_id', '=', m.id).execute() as Row[]) await trx.updateTable('eqp_pm_plans').set({ last_hours: String(n(pl.last_hours) + shift) }).where('id', '=', pl.id).execute(); }
      return { meter: b.value };
    });
  }

  /* ---------------------------------------------------------------- certificates and maintenance plans */
  async saveCertificate(ctx: RequestContext, machineId: string, b: { kind: string; reference?: string | null; issuedOn?: string | null; validUntil: string; issuer?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    const T = await this.todayOf(db0, m.legal_entity_id);
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), null, 'manage');
    if (b.issuedOn && b.issuedOn > b.validUntil) throw invalid('validUntil', 'order', 'Valid until comes after the issue');
    /* a company that keeps a list of kinds takes only those (spelled as listed), so a renewal always supersedes */
    /* EQP2-01: ...and a kind this machine already holds stays renewable as spelled there (a free-text certificate from before
       the list, or a kind since dropped from it), so a renewal always supersedes */
    const kinds = (await this.settingsRow(r.db, fromBin(m.legal_entity_id))).certKinds;
    if (kinds.length) {
      const held = (await r.db.selectFrom('eqp_certificates').select('kind').where('machine_id', '=', m.id).execute() as Row[]).map((x) => String(x.kind));
      const k = [...held, ...kinds].reverse().find((x) => x.toLowerCase() === b.kind.trim().toLowerCase());
      if (!k) throw invalid('kind', 'not-listed', 'A certificate kind of the company list, or one this machine already holds');
      b = { ...b, kind: held.find((x) => x.toLowerCase() === k.toLowerCase()) ?? k };
    }
    const id = uuidv7();
    await r.db.insertInto('eqp_certificates').values({ id: toBin(id), machine_id: m.id, kind: b.kind.trim(), reference: b.reference?.trim() || null, issued_on: b.issuedOn || null, valid_until: b.validUntil, issuer: b.issuer?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
    /* EQP-03: a valid certificate ends the safety permission */
    /* EQP-R2: ...only when, with it, no current certificate of the machine is expired */
    const allCerts = await r.db.selectFrom('eqp_certificates').select(['kind', 'valid_until']).where('machine_id', '=', m.id).execute() as Row[];
    if (!assignBlocked(allCerts.map((c) => ({ kind: String(c.kind), validUntil: day(c.valid_until)! })), T, false)) await r.db.updateTable('eqp_machines').set((eb) => ({ permit_reason: null, permit_by: null, permit_from: null, permit_until: null, version: eb('version', '+', 1) })).where('id', '=', m.id).execute();
    await this.audit.record(r.db, ctx, { action: 'equipment.certificate.recorded', objectModule: 'equipment', objectType: 'machine', objectId: machineId, changes: { kind: b.kind, validUntil: b.validUntil } });
    return { id };
  }
  async savePlan(ctx: RequestContext, machineId: string, b: { name: string; everyHours?: number | null; everyDays?: number | null; lastHours: number; lastDay: string }) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), null, 'manage');
    if (!(b.everyHours && b.everyHours > 0) && !(b.everyDays && b.everyDays > 0)) throw invalid('everyHours', 'required', 'Every N hours, every N days, or both');
    const id = uuidv7();
    await r.db.insertInto('eqp_pm_plans').values({ id: toBin(id), machine_id: m.id, name: b.name.trim(), every_hours: b.everyHours ? String(b.everyHours) : null, every_days: b.everyDays ?? null, last_hours: String(b.lastHours), last_day: b.lastDay, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
    return { id };
  }

  /* ---------------------------------------------------------------- work orders (a preventive one closes its plan's period) */
  /* E-10: a fill of fuel: where from, litres, the meter at the fill (never below the last fill's, not past the machine's
     meter plus a day), its cost when bought outside. Who records usage, or the operator of the project where the
     machine is today, records it. */
  async recordFuel(ctx: RequestContext, machineId: string, b: { day: string; source: 'tank' | 'station' | 'supplier'; litres: number; meter: number; full?: boolean; cost?: number | null; reference?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const m0 = await this.machineRow(db0, machineId);
    const le = fromBin(m0.legal_entity_id);
    const here = await db0.selectFrom('eqp_assignments').select('project_id').where('machine_id', '=', m0.id).where('state', '!=', 'cancelled').where('from_day', '<=', b.day).where((eb) => eb.or([eb('to_day', 'is', null), eb('to_day', '>=', b.day)])).executeTakeFirst() as Row | undefined;
    const r = await this.needRight(ctx, le, null, 'usage').catch(async () => {
      if (!here) throw denied(`Needs ${P.usage}`);
      return this.needRight(ctx, le, fromBin(here.project_id), 'usage').catch(() => this.needRight(ctx, le, fromBin(here.project_id), 'inspect'));
    });
    if (b.day > latestDay()) throw invalid('day', 'future', 'A fill is not dated in the future');
    if (!(b.litres > 0 && b.litres <= 100_000)) throw invalid('litres', 'range', 'Litres above zero');
    if (b.source !== 'tank' && b.cost !== undefined && b.cost !== null && !(b.cost >= 0)) throw invalid('cost', 'range', 'A cost at or above zero');
    return r.db.transaction().execute(async (trx) => {
      const m = await this.machineRow(trx, machineId, true);
      /* FUEL-01/02: within the meter's segment (a replacement starts a new one), the meter lies between the fills before and
         after it by day */
      const replacedOn = (await trx.selectFrom('eqp_meter_readings').select('read_on').where('machine_id', '=', m.id).where('replaced', '=', true).execute() as Row[]).map((x) => day(x.read_on)!);
      const seg = meterSegment(replacedOn, b.day);
      const prior = (await trx.selectFrom('eqp_fuel').select(['day', 'litres', 'meter', 'full_tank']).where('machine_id', '=', m.id).execute() as Row[]).map((x) => ({ day: day(x.day)!, litres: n(x.litres), meter: n(x.meter), full: Boolean(x.full_tank), segment: meterSegment(replacedOn, day(x.day)!) }));
      const mine = { day: b.day, litres: b.litres, meter: b.meter, full: b.full !== false, segment: seg };
      if (!fuelFits(prior, mine)) throw conflict('meter-back', 'The meter does not fit between the fills before and after this day: check the reading', ['meter-back']);
      const id = uuidv7();
      await trx.insertInto('eqp_fuel').values({ id: toBin(id), machine_id: m.id, project_id: here?.project_id ?? null, day: b.day, source: b.source, litres: String(b.litres), meter: String(b.meter), cost: b.cost === undefined || b.cost === null ? null : String(b.cost), reference: b.reference?.trim() || null, full_tank: b.full !== false, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      const rated = fuelRates([...prior, mine], m.fuel_norm === null ? null : n(m.fuel_norm)).find((x) => x.day === mine.day && x.meter === mine.meter && x.litres === mine.litres && x.segment === seg)!;
      return { id, rate: rated.rate, anomaly: rated.anomaly };
    });
  }

  /* E-07, the operator's daily check: the class's checklist, every item answered, a failure says why; a failed critical
     item stops the machine ("do not operate"): a corrective work order opens at once, so it is down and not assigned. The
     operator of the project where the machine is today may check it, or one with the right on the entity. */
  async inspect(ctx: RequestContext, machineId: string, b: { answers: { itemId: string; ok: boolean; note?: string | null }[] }) {
    const db0 = this.database.tenant(ctx);
    const m0 = await this.machineRow(db0, machineId);
    const le = fromBin(m0.legal_entity_id);
    const T = await this.todayOf(db0, le);
    const here = await db0.selectFrom('eqp_assignments').select('project_id').where('machine_id', '=', m0.id).where('state', '!=', 'cancelled').where('from_day', '<=', T).where((eb) => eb.or([eb('to_day', 'is', null), eb('to_day', '>=', T)])).executeTakeFirst() as Row | undefined;
    const r = await this.needRight(ctx, le, null, 'inspect').catch(async () => {
      if (!here) throw denied(`Needs ${P.inspect}`);
      return this.needRight(ctx, le, fromBin(here.project_id), 'inspect');
    });
    const items = (await this.settingsRow(r.db, le)).checklists[String(m0.machine_class).trim().toLowerCase()] ?? [];
    if (!items.length) throw conflict('no-checklist', 'This machine class has no daily checklist yet: the equipment manager sets it in the settings', ['no-checklist']);
    const res = inspectionResult(items, b.answers);
    if (res.missing.length || res.unknown.length) throw invalid('answers', 'incomplete', 'Answer every item of the checklist, and only those');
    if (res.noteMissing.length) throw invalid('answers', 'note', 'Say what is wrong with each failed item');
    return r.db.transaction().execute(async (trx) => {
      const m = await this.machineRow(trx, machineId, true);
      let woId: string | null = null; let woNumber: string | null = null;
      /* E07-03: a stop already open from a daily check takes this one too, no second work order */
      const openCheck = res.result === 'critical' ? await trx.selectFrom('eqp_inspections as i').innerJoin('eqp_work_orders as w', 'w.id', 'i.work_order_id').select(['w.id', 'w.number']).where('i.machine_id', '=', m.id).where('w.state', '=', 'open').executeTakeFirst() as Row | undefined : undefined;
      if (openCheck) { woId = fromBin(openCheck.id); woNumber = openCheck.number as string; }
      else if (res.result === 'critical') {
        woId = uuidv7();
        woNumber = await this.numbering.next(trx, { documentType: 'eqp.work-order', scope: { projectId: null, operationalUnitId: null, legalEntityId: le, orgUnitId: null }, date: T, vars: {}, owner: { module: 'equipment', type: 'work-order', id: woId },
          fallback: { scope: { type: 'legal-entity', id: le }, pattern: 'WO-{SEQ:5}', reset: 'never', calendar: 'persian', assignOn: 'submit' } });
        const title = `Daily check: ${res.failed.filter((x) => x.critical).map((x) => x.text).join(', ')}`.slice(0, 200);
        await trx.insertInto('eqp_work_orders').values({ id: toBin(woId), machine_id: m.id, number: woNumber, kind: 'corrective', plan_id: null, project_id: here?.project_id ?? null, title, state: 'open', opened_on: T, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
        await this.refreshStatus(trx, m.id);
      }
      const id = uuidv7();
      const answers = items.map((it) => { const a = b.answers.find((x) => x.itemId === it.id)!; return { itemId: it.id, text: it.text, critical: it.critical, ok: a.ok, note: a.ok ? null : a.note!.trim() }; });
      await trx.insertInto('eqp_inspections').values({ id: toBin(id), machine_id: m.id, project_id: here?.project_id ?? null, day: T, answers: JSON.stringify(answers), result: res.result, work_order_id: woId ? toBin(woId) : null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: res.result === 'critical' ? 'equipment.inspection.stopped' : 'equipment.inspection.recorded', objectModule: 'equipment', objectType: 'machine', objectId: machineId, changes: { result: res.result, failed: res.failed.map((x) => x.id), workOrder: woNumber } });
      return { id, result: res.result, workOrder: woNumber };
    });
  }

  async openWorkOrder(ctx: RequestContext, machineId: string, b: { kind: 'preventive' | 'corrective' | 'inspection'; title: string; planId?: string | null }) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    const le = fromBin(m.legal_entity_id);
    const T = await this.todayOf(db0, le);
    const r = await this.needRight(ctx, le, null, 'maint');
    if (b.kind === 'preventive' && !b.planId) throw invalid('planId', 'required', 'A preventive work order follows its plan');
    /* EQP-07: its own plan, and only a preventive order has one */
    if (b.planId && (b.kind !== 'preventive' || !(await r.db.selectFrom('eqp_pm_plans').select('id').where('id', '=', toBin(b.planId)).where('machine_id', '=', m.id).executeTakeFirst()))) throw invalid('planId', 'mismatch', 'A plan of this machine, for a preventive order');
    const asg = await r.db.selectFrom('eqp_assignments').select('project_id').where('machine_id', '=', m.id)/* EQP-R4: at the project now, by the dates */ .where('state', '!=', 'cancelled').where('from_day', '<=', T).where((eb) => eb.or([eb('to_day', 'is', null), eb('to_day', '>=', T)])).executeTakeFirst() as Row | undefined;
    return r.db.transaction().execute(async (trx) => {
      const id = uuidv7();
      const number = await this.numbering.next(trx, { documentType: 'eqp.work-order', scope: { projectId: null, operationalUnitId: null, legalEntityId: le, orgUnitId: null }, date: T, vars: {}, owner: { module: 'equipment', type: 'work-order', id },
        fallback: { scope: { type: 'legal-entity', id: le }, pattern: 'WO-{SEQ:5}', reset: 'never', calendar: 'persian', assignOn: 'submit' } });
      await trx.insertInto('eqp_work_orders').values({ id: toBin(id), machine_id: m.id, number, kind: b.kind, plan_id: b.planId ? toBin(b.planId) : null, project_id: asg?.project_id ?? null, title: b.title.trim(), state: 'open', opened_on: T, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      if (b.kind === 'corrective') await this.refreshStatus(trx, m.id);
      return { id, number };
    });
  }
  async closeWorkOrder(ctx: RequestContext, woId: string, b: { cost?: number | null; labourHours?: number | null; downHours?: number | null; cause?: string | null; expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const w = await db0.selectFrom('eqp_work_orders').selectAll().where('id', '=', toBin(woId)).executeTakeFirst() as Row | undefined;
    if (!w) throw notFound();
    const m = await this.machineRow(db0, fromBin(w.machine_id));
    const T = await this.todayOf(db0, m.legal_entity_id);
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), null, 'maint');
    if (w.kind === 'corrective' && !b.cause?.trim()) throw invalid('cause', 'required', 'A corrective work order says its cause');
    await r.db.transaction().execute(async (trx) => {
      const mm = await this.machineRow(trx, fromBin(w.machine_id), true);
      const u = await trx.updateTable('eqp_work_orders').set((eb) => ({ state: 'closed', closed_on: T, meter_at_close: String(n(mm.meter_value)), cost: b.cost === null || b.cost === undefined ? null : String(b.cost), labour_hours: b.labourHours === null || b.labourHours === undefined ? null : String(b.labourHours),
        down_hours: b.downHours === null || b.downHours === undefined ? null : String(b.downHours), cause: b.cause?.trim() || null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', w.id).where('state', '=', 'open').where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile, or closed already; reload');
      /* a preventive order resets its plan at the meter and day it was closed */
      if (w.plan_id && w.kind === 'preventive') await trx.updateTable('eqp_pm_plans').set((eb) => ({ last_hours: String(n(mm.meter_value)), last_day: T, version: eb('version', '+', 1) })).where('id', '=', w.plan_id).execute();
      await this.refreshStatus(trx, mm.id);
      await this.audit.record(trx, ctx, { action: 'equipment.work-order.closed', objectModule: 'equipment', objectType: 'work-order', objectId: woId, changes: { cost: b.cost ?? null, cause: b.cause ?? null } });
    });
  }

  /* ---------------------------------------------------------------- internal hire rates (A: locked once approved, amended by a band) */
  async saveRate(ctx: RequestContext, b: { legalEntityId: string; machineId?: string | null; machineClass?: string | null; projectId: string; unit: 'hour' | 'day' | 'month'; bands: RateBand[]; minimumUnits?: number | null }) {
    const r = await this.needRight(ctx, b.legalEntityId, b.projectId, 'rate');
    if (!b.machineId === !b.machineClass) throw invalid('machineId', 'one', 'A rate is for a machine or for a class');
    if (!b.bands.length || b.bands.some((x) => !(x.rate >= 0) || !(x.idlePct >= 0 && x.idlePct <= 100))) throw invalid('bands', 'invalid', 'Rates at or above zero, idle between 0 and 100%');
    const id = uuidv7();
    await r.db.insertInto('eqp_rates').values({ id: toBin(id), legal_entity_id: toBin(b.legalEntityId), machine_id: b.machineId ? toBin(b.machineId) : null, machine_class: b.machineClass?.trim() || null, project_id: toBin(b.projectId), unit: b.unit,
      bands: JSON.stringify(b.bands), minimum_units: b.minimumUnits ?? null, state: 'draft', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
    return { id };
  }
  async approveRate(ctx: RequestContext, rateId: string, expectedVersion: number) {
    const db0 = this.database.tenant(ctx);
    const x = await db0.selectFrom('eqp_rates').selectAll().where('id', '=', toBin(rateId)).executeTakeFirst() as Row | undefined;
    if (!x) throw notFound();
    const r = await this.needRight(ctx, fromBin(x.legal_entity_id), fromBin(x.project_id), 'rate');
    if (x.created_by && fromBin(x.created_by) === r.me) throw denied('Who wrote the rate does not approve it');
    /* EQP-09: one approved rate for a machine (or a class) and a project; a change is an amendment */
    let live = r.db.selectFrom('eqp_rates').select('id').where('project_id', '=', x.project_id).where('state', '=', 'approved').where('id', '!=', x.id);
    live = x.machine_id ? live.where('machine_id', '=', x.machine_id) : live.where('machine_class', '=', x.machine_class);
    if (await live.executeTakeFirst()) throw conflict('rate-exists', 'An approved rate exists for this machine and project: amend it', ['rate-exists']);
    const u = await r.db.updateTable('eqp_rates').set((eb) => ({ state: 'approved', approved_by: toBin(r.me), approved_at: new Date(), version: eb('version', '+', 1) })).where('id', '=', x.id).where('state', '=', 'draft').where('version', '=', expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile, or approved already; reload');
  }
  /* an approved rate is never edited: an amendment adds a band from its day (A) */
  async amendRate(ctx: RequestContext, rateId: string, b: { band: RateBand; reason: string; expectedVersion: number }) {
    const db0 = this.database.tenant(ctx);
    const x = await db0.selectFrom('eqp_rates').selectAll().where('id', '=', toBin(rateId)).executeTakeFirst() as Row | undefined;
    if (!x) throw notFound();
    const r = await this.needRight(ctx, fromBin(x.legal_entity_id), fromBin(x.project_id), 'rate');
    if ((b.reason?.trim().length ?? 0) < 5) throw invalid('reason', 'required', 'Say why the rate changes');
    const bands = json<RateBand[]>(x.bands, []);
    if (x.state !== 'approved') throw conflict('invalid-state', 'Only an approved rate is amended; a draft is edited');
    if (bands.some((y) => y.from >= b.band.from)) throw invalid('band.from', 'order', 'An amendment starts after the last band');
    const u = await r.db.updateTable('eqp_rates').set((eb) => ({ bands: JSON.stringify([...bands, b.band]), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).where('version', '=', b.expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
    await this.audit.record(r.db, ctx, { action: 'equipment.rate.amended', objectModule: 'equipment', objectType: 'rate', objectId: rateId, changes: { band: b.band, reason: b.reason.trim() } });
  }
  /* the machines at a project on a day (for the daily report's machine picker): only those assigned there that day, for one
     who sees the project */
  async projectMachines(ctx: RequestContext, projectId: string, d: string) {
    const db = this.database.tenant(ctx);
    const p = await db.selectFrom('core_projects').select('legal_entity_id').where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    if (!p) throw notFound();
    const r = await this.can(ctx, fromBin(p.legal_entity_id), projectId);
    if (!r.can.view && !r.can.usage) throw denied(`Needs ${P.view}`);
    const rows = await db.selectFrom('eqp_assignments as a').innerJoin('eqp_machines as m', 'm.id', 'a.machine_id').select(['m.id', 'm.code', 'm.name', 'm.machine_class'])
      .where('a.project_id', '=', toBin(projectId)).where('a.state', '!=', 'cancelled').where('a.from_day', '<=', d).where((eb) => eb.or([eb('a.to_day', 'is', null), eb('a.to_day', '>=', d)])).orderBy('m.code').limit(500).execute() as Row[];
    return { items: rows.map((m) => ({ id: fromBin(m.id), code: m.code as string, name: m.name as string, machineClass: m.machine_class as string })) };
  }

  /* the rates of a machine (its own and its class's), for those who hold the rate right on each rate's project; a rate's
     amounts are sensitive, so others see none */
  async machineRates(ctx: RequestContext, machineId: string) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    const le = fromBin(m.legal_entity_id);
    const rows = await db0.selectFrom('eqp_rates as r').leftJoin('core_projects as p', 'p.id', 'r.project_id').select(['r.id', 'r.machine_id', 'r.machine_class', 'r.project_id', 'r.unit', 'r.bands', 'r.minimum_units', 'r.state', 'r.created_by', 'r.version', 'p.code', 'p.name'])
      .where('r.legal_entity_id', '=', m.legal_entity_id).where((eb) => eb.or([eb('r.machine_id', '=', m.id), eb('r.machine_class', '=', m.machine_class)])).orderBy('r.created_at', 'desc').limit(200).execute() as Row[];
    const me = this.me(ctx);
    const out = [];
    const allowed = new Map<string, boolean>();
    for (const x of rows) {
      const pid = fromBin(x.project_id);
      if (!allowed.has(pid)) allowed.set(pid, (await this.can(ctx, le, pid)).can.rate);
      if (!allowed.get(pid)) continue;
      out.push({ id: fromBin(x.id), forMachine: !!x.machine_id, machineClass: (x.machine_class ?? null) as string | null, projectId: pid, project: x.code ? `${x.code} · ${x.name}` : null, unit: x.unit as string,
        bands: json<RateBand[]>(x.bands, []), minimumUnits: x.minimum_units === null ? null : Number(x.minimum_units), state: x.state as string, mine: !!x.created_by && fromBin(x.created_by) === me, version: Number(x.version) });
    }
    return { items: out };
  }

  /* the internal hire of a machine to a project over a period, from the accepted usage and the approved rate */
  async hire(ctx: RequestContext, machineId: string, q: { projectId: string; from: string; to: string }) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    /* EQP-09: the hire shows rates (sensitive): the rate right */
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), q.projectId, 'rate');
    return this.computeHire(r.db, m, q.projectId, q.from, q.to);
  }
  private async computeHire(db: Kysely<any>, m: Row, projectId: string, from: string, to: string, dp = 2) {
    const rate = (await db.selectFrom('eqp_rates').selectAll().where('project_id', '=', toBin(projectId)).where('state', '=', 'approved')
      .where((eb) => eb.or([eb('machine_id', '=', m.id), eb('machine_class', '=', m.machine_class)])).orderBy('machine_id', 'desc').execute() as Row[])[0];
    return this.chargeFor(db, m, rate ? { id: rate.id, unit: rate.unit, bands: rate.bands, minimum_units: rate.minimum_units } : null, projectId, from, to, dp);
  }
  /* the charge of a machine over a period at a given rate (internal: the project's approved rate; external, E-09: the
     purchase order line's price with the hire term's unit and minimum, on any project), from accepted hours */
  private async chargeFor(db: Kysely<any>, m: Row, rate: Row | null, projectId: string | null, from: string, to: string, dp = 2) {
    const T = await this.todayOf(db, m.legal_entity_id);
    let uq = db.selectFrom('eqp_usage').select(['day', 'work_hours', 'idle_hours']).where('machine_id', '=', m.id);
    if (projectId) uq = uq.where('project_id', '=', toBin(projectId));
    const usage = await uq.where('state', '=', 'accepted').where('day', '>=', from).where('day', '<=', to).orderBy('day').execute() as Row[];
    if (!rate) return { rate: null, amount: null, lines: [], unrated: 0 };
    /* HIRE-01: by the month: the share of each calendar month the machine was assigned to the project (each day 1/days of
       its month, worked or idle: a monthly hire runs while the machine is there), up to today; the minimum in months */
    if (rate.unit === 'month') {
      let aq = db.selectFrom('eqp_assignments').select(['from_day', 'to_day']).where('machine_id', '=', m.id).where('state', '!=', 'cancelled');
      if (projectId) aq = aq.where('project_id', '=', toBin(projectId));
      const asg = await aq.execute() as Row[];
      const end = to < T ? to : T;
      /* HIRE-01b: a day weighs 1/(days of the accounting period holding it), so a whole period (a Jalali month on an
         Iranian book) is exactly one month; without books, the calendar month. A day the machine is down under a
         corrective work order is not charged (an out-of-service machine is not hired out). */
      const wos = await db.selectFrom('eqp_work_orders').select(['opened_on', 'closed_on']).where('machine_id', '=', m.id).where('kind', '=', 'corrective').execute() as Row[];
      const periods: { from: string; to: string; days: number }[] = [];
      const le = fromBin(m.legal_entity_id);
      const daysOf = async (d: string) => {
        const hit = periods.find((p) => p.from <= d && p.to >= d);
        if (hit) return hit.days;
        const p = await this.finance.periodAt(db, le, d).catch(() => null);
        if (p) { const n0 = Math.round((Date.parse(`${p.endsOn}T00:00:00Z`) - Date.parse(`${p.startsOn}T00:00:00Z`)) / 86_400_000) + 1; periods.push({ from: p.startsOn, to: p.endsOn, days: n0 }); return n0; }
        const dt = new Date(`${d}T00:00:00Z`); return new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
      };
      const share: { day: string; work: number; idle: number }[] = [];
      for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${end}T00:00:00Z`); t += 86_400_000) {
        const d = new Date(t).toISOString().slice(0, 10);
        if (!asg.some((a) => day(a.from_day)! <= d && (day(a.to_day) ?? '9999-12-31') >= d)) continue;
        if (wos.some((w) => day(w.opened_on)! <= d && (!w.closed_on || day(w.closed_on)! > d))) continue;
        share.push({ day: d, work: 1 / (await daysOf(d)), idle: 0 });
      }
      const resM = hireCharge(share, json<RateBand[]>(rate.bands, []), { minimumUnits: rate.minimum_units ?? undefined, dp, unit: 'hour' });
      return { rate: { id: fromBin(rate.id), unit: 'month', bands: json<RateBand[]>(rate.bands, []) }, ...resM };
    }
    /* by the hour: the hours; by the day: a day worked counts one unit (idle days at the idle share) */
    const days = usage.map((u) => (rate.unit === 'hour' ? { day: day(u.day)!, work: n(u.work_hours), idle: n(u.idle_hours) } : { day: day(u.day)!, work: n(u.work_hours) > 0 ? 1 : 0, idle: n(u.work_hours) > 0 ? 0 : n(u.idle_hours) > 0 ? 1 : 0 }));
    const res = hireCharge(days, json<RateBand[]>(rate.bands, []), { minimumUnits: rate.minimum_units ?? undefined, dp, unit: rate.unit === 'hour' ? 'hour' : 'day' });
    return { rate: { id: fromBin(rate.id), unit: rate.unit as string, bands: json<RateBand[]>(rate.bands, []) }, ...res };
  }

  /* ---------------------------------------------------------------- external hire (E-09), through procurement */
  /* a hired machine's term, the receipts it gave its order line, whether it stands idle, and the service lines to link */
  async external(ctx: RequestContext, machineId: string) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    const r = await this.needRight(ctx, fromBin(m.legal_entity_id), null, 'manage');
    const term = await r.db.selectFrom('eqp_external_terms').selectAll().where('machine_id', '=', m.id).where('state', '=', 'active').executeTakeFirst() as Row | undefined;
    const lines = await this.procurement.serviceLines(r.db, fromBin(m.legal_entity_id));
    const receipts = term ? await r.db.selectFrom('eqp_external_receipts').selectAll().where('term_id', '=', term.id).orderBy('period_start', 'desc').orderBy('seq', 'desc').limit(60).execute() as Row[] : [];
    return {
      term: term ? { id: fromBin(term.id), orderLineId: fromBin(term.order_line_id), line: lines.find((l) => l.lineId === fromBin(term.order_line_id)) ?? null, unit: term.unit as string, minimumUnits: term.minimum_units === null ? null : Number(term.minimum_units), idlePct: n(term.idle_pct), fuelBy: term.fuel_by as string, operatorBy: term.operator_by as string, idleDays: Number(term.idle_days), version: Number(term.version) } : null,
      receipts: receipts.map((x) => ({ periodStart: day(x.period_start)!, periodEnd: day(x.period_end)!, seq: Number(x.seq), units: n(x.units), amount: n(x.amount) })),
      idle: term ? await this.idleFor(r.db, m, term) : null,
      lines,
    };
  }
  /* E-09: a hired machine that stands idle at a project: assigned today, no accepted hours over the term's idle days */
  private async idleFor(db: Kysely<any>, m: Row, term: Row): Promise<{ days: number } | null> {
    const T = await this.todayOf(db, m.legal_entity_id);
    const asg = await db.selectFrom('eqp_assignments').select(['from_day']).where('machine_id', '=', m.id).where('state', '!=', 'cancelled').where('from_day', '<=', T).where((eb) => eb.or([eb('to_day', 'is', null), eb('to_day', '>=', T)])).executeTakeFirst() as Row | undefined;
    if (!asg) return null;
    const last = await db.selectFrom('eqp_usage').select('day').where('machine_id', '=', m.id).where('state', '=', 'accepted').where('work_hours', '>', '0').orderBy('day', 'desc').limit(1).executeTakeFirst() as Row | undefined;
    const since = last && day(last.day)! > day(asg.from_day)! ? day(last.day)! : day(asg.from_day)!;
    const days = Math.round((Date.parse(`${T}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86_400_000);
    return days >= Number(term.idle_days) ? { days } : null;
  }
  /* the term of a hired machine, on an approved service line of its entity's purchase orders; a new one ends the old */
  async saveExternalTerm(ctx: RequestContext, machineId: string, b: { orderLineId: string; unit: 'hour' | 'day' | 'month'; minimumUnits?: number | null; idlePct?: number; fuelBy: 'us' | 'supplier'; operatorBy: 'us' | 'supplier'; idleDays?: number; from?: string }) {
    const db0 = this.database.tenant(ctx);
    const m = await this.machineRow(db0, machineId);
    const le = fromBin(m.legal_entity_id);
    const r = await this.needRight(ctx, le, null, 'manage');
    if (m.ownership === 'own') throw conflict('not-hired', 'An own machine has no external hire: set its ownership to hired or leased', ['not-hired']);
    const line = (await this.procurement.serviceLines(r.db, le)).find((l) => l.lineId === b.orderLineId);
    if (!line) throw invalid('orderLineId', 'unknown', 'A service line of an approved purchase order of this company');
    /* EXT-05: the term prices in the line's own unit */
    if (hireUnitOf(line.unit) !== b.unit) throw invalid('unit', 'unit-mismatch', `The order line is priced per ${line.unit}: the term counts in that unit`);
    if (!(b.idlePct === undefined || (b.idlePct >= 0 && b.idlePct <= 100))) throw invalid('idlePct', 'range', 'Idle between 0 and 100%');
    return r.db.transaction().execute(async (trx) => {
      await this.machineRow(trx, machineId, true);
      /* EXT-02: a new term starts today (the company's day); the old one ends the day before */
      const T = b.from ?? await this.todayOf(trx, le);
      const prev = await trx.selectFrom('eqp_external_terms').select(['id', 'from_day']).where('machine_id', '=', m.id).where('state', '=', 'active').executeTakeFirst() as Row | undefined;
      if (prev?.from_day && day(prev.from_day)! >= T) throw invalid('from', 'order', 'A new term starts after the start of the current one');
      /* EXT-02b: never inside a period the current term has already received (its receipts are not corrected once ended) */
      const lastEnd = prev ? (await trx.selectFrom('eqp_external_receipts').select('period_end').where('term_id', '=', prev.id).orderBy('period_end', 'desc').limit(1).executeTakeFirst() as Row | undefined) : undefined;
      if (lastEnd && day(lastEnd.period_end)! >= T) throw invalid('from', 'received', `The current term has received up to ${day(lastEnd.period_end)}: a new term starts after it`);
      const yesterday = new Date(Date.parse(`${T}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      await trx.updateTable('eqp_external_terms').set((eb) => ({ state: 'ended', to_day: yesterday, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('machine_id', '=', m.id).where('state', '=', 'active').execute();
      const id = uuidv7();
      await trx.insertInto('eqp_external_terms').values({ id: toBin(id), machine_id: m.id, order_id: toBin(line.orderId), order_line_id: toBin(line.lineId), unit: b.unit, minimum_units: b.minimumUnits ?? null, idle_pct: String(b.idlePct ?? 0), fuel_by: b.fuelBy, operator_by: b.operatorBy, idle_days: b.idleDays ?? 3, state: 'active', from_day: T, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'equipment.external.term-saved', objectModule: 'equipment', objectType: 'machine', objectId: machineId, changes: { order: line.number, line: line.description, unit: b.unit } });
      return { id };
    });
  }
  /* the service receipt of a period: the units due from accepted hours at the order line's price (minimum and idle share
     applied, in the term's unit), less what was already received for that period; never past what is left on the line.
     Procurement's received quantity grows by the difference; equipment posts nothing (the invoice is matched there). */
  async receiveExternal(ctx: RequestContext, machineId: string, b: { date: string; dryRun?: boolean }) {
    const db0 = this.database.tenant(ctx);
    const m0 = await this.machineRow(db0, machineId);
    const le = fromBin(m0.legal_entity_id);
    const r = await this.needRight(ctx, le, null, 'manage');
    return r.db.transaction().execute(async (trx) => {
      const m = await this.machineRow(trx, machineId, true);
      const term = await trx.selectFrom('eqp_external_terms').selectAll().where('machine_id', '=', m.id).where('state', '=', 'active').executeTakeFirst() as Row | undefined;
      if (!term) throw conflict('no-term', 'This machine has no external hire term yet', ['no-term']);
      const per = await this.finance.periodAt(trx, le, b.date).catch(() => null);
      const dt = new Date(`${b.date}T00:00:00Z`);
      const startsOn = per?.startsOn ?? `${b.date.slice(0, 7)}-01`;
      const endsOn = per?.endsOn ?? new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
      const lk = await this.procurement.lockForReceipt(trx, term.order_id, [term.order_line_id]);
      const line = lk.lines.get(fromBin(term.order_line_id));
      if (!line) throw conflict('no-line', 'The purchase order line of this term is gone', ['no-line']);
      /* EXT-01, EXT-03: an approved order, received by nobody who prepared it (procurement's rule) */
      const duty = this.procurement.receiptDuty(lk.order, r.me);
      if (duty === 'invalid-state') throw conflict('invalid-state', 'Only an approved order is received', ['invalid-state']);
      if (duty) throw denied('Who prepared the order does not confirm its receipt');
      const rate = { id: term.id, unit: term.unit, bands: JSON.stringify([{ from: '1900-01-01', rate: line.unitPrice, idlePct: n(term.idle_pct) }]), minimum_units: term.minimum_units };
      /* EXT-02: only the term's own days of the period */
      const from = term.from_day && day(term.from_day)! > startsOn ? day(term.from_day)! : startsOn;
      const charge = await this.chargeFor(trx, m, rate, null, from, endsOn, 4);
      const units = line.unitPrice > 0 ? Math.round((Number(charge.amount ?? 0) / line.unitPrice) * 10_000) / 10_000 : 0;
      const prior = await trx.selectFrom('eqp_external_receipts').select(['seq', 'units']).where('term_id', '=', term.id).where('period_start', '=', startsOn).execute() as Row[];
      const already = prior.reduce((t, x) => t + n(x.units), 0);
      const diff = Math.round((units - already) * 10_000) / 10_000;
      const res = { period: { startsOn, endsOn }, units, already, diff, amount: Math.round(diff * line.unitPrice * 100) / 100, unitPrice: line.unitPrice, currency: lk.order.currency, left: line.left, dryRun: !!b.dryRun };
      /* EXT-04: a correction never takes the received quantity below what is invoiced */
      if (line.received + diff < line.invoiced - 1e-9) throw conflict('below-invoiced', 'This correction would take the received quantity below what is already invoiced: correct it through a return in Procurement', ['below-invoiced']);
      if (diff > line.left + 1e-9) throw conflict('over-order', `The receipt (${diff}) is more than what is left on the order line (${line.left}): raise the order first`, ['over-order']);
      if (b.dryRun || Math.abs(diff) < 1e-4) return res;
      await this.procurement.addReceived(trx, term.order_line_id, diff);
      await trx.insertInto('eqp_external_receipts').values({ id: toBin(uuidv7()), term_id: term.id, period_start: startsOn, period_end: endsOn, seq: prior.length, units: diff.toFixed(4), amount: (diff * line.unitPrice).toFixed(4), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'equipment.external.received', objectModule: 'equipment', objectType: 'machine', objectId: machineId, changes: { period: startsOn, units: diff, order: lk.order.number } });
      return res;
    });
  }

  /* ---------------------------------------------------------------- the monthly internal hire to finance (ADR-095) */
  /* For the accounting period holding `date`: each machine and project with accepted hours (or posted before) gets its
     hire at the approved rate; only the difference from what was posted for that key is posted (finance's rule, like
     ADR-070), Dr equipment-hire-cost (the project) / Cr equipment-hire-recovery (the machine), in the book's currency and
     decimals. A closed period gets its difference in the first open one, named. A machine without an approved rate is
     listed, never posted at zero. One transaction per entity and period: running again with no change posts nothing. */
  async runHire(ctx: RequestContext, b: { legalEntityId: string; date: string; dryRun?: boolean }) {
    const r = await this.needRight(ctx, b.legalEntityId, null, 'rate');
    const le = b.legalEntityId;
    return r.db.transaction().execute(async (trx) => {
      const per = await this.finance.periodAt(trx, le, b.date);
      if (!per) throw invalid('date', 'no-period', 'The books have no accounting period for this date');
      const book = await this.finance.bookOf(trx, le);
      const dp = Number(book.decimals ?? 0);
      /* HIRE-04: two runs of one entity wait for each other on its settings row (made if missing), not on the machines,
         so hours, decisions and assignments go on meanwhile */
      if (!(await trx.selectFrom('eqp_settings').select('id').where('legal_entity_id', '=', toBin(le)).executeTakeFirst())) {
        await trx.insertInto('eqp_settings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), cert_kinds: JSON.stringify([]), permit_max_days: PERMIT_MAX_DAYS, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute().catch((e: { code?: string }) => { if (e?.code !== 'ER_DUP_ENTRY') throw e; });
      }
      await trx.selectFrom('eqp_settings').select('id').where('legal_entity_id', '=', toBin(le)).forUpdate().executeTakeFirst();
      const machines = await trx.selectFrom('eqp_machines').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('id').execute() as Row[];
      const used = await trx.selectFrom('eqp_usage').select(['machine_id', 'project_id']).distinct().where('state', '=', 'accepted').where('day', '>=', per.startsOn).where('day', '<=', per.endsOn).where('machine_id', 'in', machines.length ? machines.map((m) => m.id) : [toBin(uuidv7())]).execute() as Row[];
      /* a monthly hire runs on assignment, not on hours: the assignments overlapping the period count too */
      const asgP = await trx.selectFrom('eqp_assignments').select(['machine_id', 'project_id']).where('state', '!=', 'cancelled').where('from_day', '<=', per.endsOn).where((eb) => eb.or([eb('to_day', 'is', null), eb('to_day', '>=', per.startsOn)])).where('machine_id', 'in', machines.length ? machines.map((m) => m.id) : [toBin(uuidv7())]).execute() as Row[];
      const monthly = new Set((await trx.selectFrom('eqp_rates').select(['machine_id', 'machine_class', 'project_id']).where('legal_entity_id', '=', toBin(le)).where('state', '=', 'approved').where('unit', '=', 'month').execute() as Row[])
        .map((x) => `${x.machine_id ? fromBin(x.machine_id) : `class:${x.machine_class}`}:${fromBin(x.project_id)}`));
      for (const a of asgP) { const m = machines.find((y) => Buffer.compare(y.id, a.machine_id) === 0); if (m && (monthly.has(`${fromBin(m.id)}:${fromBin(a.project_id)}`) || monthly.has(`class:${m.machine_class}:${fromBin(a.project_id)}`))) used.push(a); }
      const prior = await trx.selectFrom('eqp_hire_postings').select(['machine_id', 'project_id', 'seq', 'amount', 'voucher_id']).where('legal_entity_id', '=', toBin(le)).where('period_start', '=', per.startsOn).execute() as Row[];
      /* HIRE-02: only what still stands in the books counts as posted (a voided or reversed hire voucher is posted again) */
      const live = await this.finance.liveVouchers(trx, le, prior.filter((x) => x.voucher_id).map((x) => fromBin(x.voucher_id)));
      const pairs = new Map<string, { machine: Row; projectId: Buffer }>();
      for (const x of [...used, ...prior]) { const m = machines.find((y) => Buffer.compare(y.id, x.machine_id) === 0); if (m) pairs.set(`${fromBin(x.machine_id)}:${fromBin(x.project_id)}`, { machine: m, projectId: x.project_id }); }
      const date = per.open ? per.endsOn : await this.finance.firstOpenDate(trx, le, per.endsOn);
      if (!date && !b.dryRun) throw conflict('period-closed', 'No open period to post the hire', ['period-closed']);
      const fmt = (x: number) => Math.abs(x).toFixed(dp);
      const posted: { machine: string; project: string; amount: string; seq: number; date: string }[] = [];
      const unrated: { machine: string; project: string }[] = [];
      /* finance's review: a project of another entity would be an intercompany charge, not an internal hire: listed, never posted */
      const foreign: { machine: string; project: string }[] = [];
      let unchanged = 0;
      for (const [, { machine: m, projectId }] of [...pairs].sort(([a], [z]) => a.localeCompare(z))) {
        const proj = await trx.selectFrom('core_projects').select(['code', 'name', 'legal_entity_id']).where('id', '=', projectId).executeTakeFirst() as Row | undefined;
        if (!proj || Buffer.compare(proj.legal_entity_id, m.legal_entity_id) !== 0) { foreign.push({ machine: String(m.code), project: String(proj?.code ?? '') }); continue; }
        const h = await this.computeHire(trx, m, fromBin(projectId), per.startsOn, per.endsOn, dp);
        if (!h.rate) { unrated.push({ machine: String(m.code), project: String(proj?.code ?? '') }); continue; }
        const mine = prior.filter((x) => Buffer.compare(x.machine_id, m.id) === 0 && Buffer.compare(x.project_id, projectId) === 0);
        const already = mine.filter((x) => x.voucher_id && live.has(fromBin(x.voucher_id))).reduce((t, x) => t + n(x.amount), 0);
        const diff = Number((Number(h.amount ?? 0) - already).toFixed(dp));
        if (Math.abs(diff) < 10 ** -dp / 2) { unchanged += 1; continue; }
        /* every earlier row counts for the key, dead ones too, so a key is never used twice (uq_fin_voucher_source) */
        const seq = mine.length;
        /* DEF-190: finance keys a voucher by entity, module, type and this key (120 characters at most): the entity is already
           in finance's key and a machine belongs to one entity, so the key is the period, the machine and the project */
        const key = `${per.startsOn}:${fromBin(m.id)}:${fromBin(projectId)}`;
        const sourceKey = seq ? `${key}:r${seq}` : key;
        if (sourceKey.length > 120) throw new Error(`equipment hire: source key too long (${sourceKey.length})`);
        posted.push({ machine: String(m.code), project: String(proj?.code ?? ''), amount: diff.toFixed(dp), seq, date: date ?? '' });
        if (b.dryRun) continue;
        /* the details: the project (PRJ-code) on the cost, the machine (EQ-code, an asset) on the recovery */
        const pCode = projectDetailCode(String(proj?.code ?? ''));
        const mCode = `EQ-${String(m.code)}`.slice(0, 20);
        await this.finance.saveDetailIn(trx, le, r.me, pCode, String(proj?.name ?? pCode).slice(0, 200), 'project', null);
        await this.finance.saveDetailIn(trx, le, r.me, mCode, String(m.name).slice(0, 200), 'asset', null);
        const cost = { role: 'equipment-hire-cost' as const, dims: { project: pCode } };
        const rec = { role: 'equipment-hire-recovery' as const, dims: { costCenter: mCode } };
        const lines = diff > 0
          ? [{ ...cost, debit: fmt(diff), credit: '0' }, { ...rec, debit: '0', credit: fmt(diff) }]
          : [{ ...cost, debit: '0', credit: fmt(diff) }, { ...rec, debit: fmt(diff), credit: '0' }];
        const desc = `${seq ? 'Correction · ' : ''}Internal hire ${m.code} · ${proj?.code ?? ''} · ${per.startsOn}–${per.endsOn}`;
        const voucherId = await this.finance.requestPosting(trx, ctx, le, r.me, { sourceModule: 'equipment', sourceType: 'hire-month', sourceKey, date: date!, description: desc, reference: null, lines });
        /* no books: finance makes no voucher, and nothing is recorded as posted */
        if (!voucherId) { posted.pop(); continue; }
        await trx.insertInto('eqp_hire_postings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), period_start: per.startsOn, period_end: per.endsOn, machine_id: m.id, project_id: projectId, seq, amount: diff.toFixed(4), source_key: sourceKey, voucher_id: voucherId ? toBin(voucherId) : null, posted_on: date!, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      }
      if (!b.dryRun && posted.length) await this.audit.record(trx, ctx, { action: 'equipment.hire.posted', objectModule: 'equipment', objectType: 'legal-entity', objectId: le, changes: { period: per.startsOn, posted, unrated } });
      return { period: per, date, currency: String(book.currency ?? ''), posted, unrated, foreign, unchanged, dryRun: !!b.dryRun };
    });
  }

}
