/* Work fronts WF-3 (docs/research/rnd/WORK-FRONTS.md §6.1-6.4): the cable schedule and the cutting plan. An import is
   checked row by row (errors refuse it, warnings are kept), becomes a revision with what it changed (E12: a cable cut
   that the new revision makes too short or of another size is red), and keeps one tag per cable on the work measured by
   tag. A package's cutting plan places its cables on the free drums of the project's warehouses (inventory, optional):
   prepared by one person, approved by another, which reserves the length on each drum for the package. Rules:
   @pax/domain cable-cutting.ts, inventory-units.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { certState, currentCerts, checkCut, checkSchedule, cutLength, diffSchedule, insulationVerdict, localDay, planCutting, shortage, shortageVerdict, verifyPlan, drumsBound, stepsBefore, testGate, testRecordGate, DEFAULT_CUT_RULES, type CutRules, type InsulationRule, type ScheduleRow } from '@pax/domain';
import { hasEntitlement, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { InventoryService, UnitsService } from '../../inventory/public-api';
import { EquipmentService } from '../../equipment/public-api';
import { PlatformService } from '../../platform/public-api';
import { SiteService } from './site.service';
import { WorkFrontsService } from './work-fronts.service';

type Row = Record<string, any>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const P = { view: 'site.workfront.view', plan: 'site.workfront.plan', report: 'site.report.create' } as const;

export interface CableRowIn { tag: string; from?: string | null; to?: string | null; size: string; route?: string | null; system?: string | null; design: number }
export interface ImportRules extends Partial<CutRules> { longestDrum?: number }

@Injectable()
export class CablesService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(UnitsService) private readonly units: UnitsService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Inject(EquipmentService) private readonly equipment: EquipmentService,
    @Inject(WorkFrontsService) wf: WorkFrontsService,
  ) {
    site.reportGates.push((db, projectId, reportId) => this.gate(db, projectId, reportId));
    wf.materials = { applies: (db, packageId) => this.carriesCables(db, packageId), verdict: (db, projectId, packageId) => this.materialsOf(db, projectId, packageId) };
  }
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw denied('Cables are planned by people'); return ctx.actor.userId; }
  private async rightAt(ctx: RequestContext, projectId: string, k: keyof typeof P) {
    const p = await this.company.getProject(ctx, projectId);
    const sc = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    const can = async (x: keyof typeof P) => (await this.authz.check(ctx, P[x], sc)).allowed;
    if (!(await can(k)) && !(k === 'view' && await can('plan'))) throw denied(`Needs ${P[k]}`);
    return { p, can };
  }
  private async withInventory(ctx: RequestContext) { const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null; return !!snap && hasEntitlement(snap, 'inventory'); }
  private async rulesOf(db: Kysely<any>, projectId: string, workItemId: string): Promise<CutRules & { longestDrum: number }> {
    const r = await db.selectFrom('site_cable_revisions').select('rules').where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('revision', 'desc').limit(1).executeTakeFirst() as Row | undefined;
    return { ...DEFAULT_CUT_RULES, longestDrum: 1000, ...json<Partial<CutRules & { longestDrum: number }>>(r?.rules, {}) };
  }

  /* ---------------------------------------------------------------- §6.1 import a revision of the schedule */
  async importSchedule(ctx: RequestContext, projectId: string, b: { workItemId: string; docRef?: string | null; rows: CableRowIn[]; rules?: ImportRules | null }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const m = await this.site.measureOf(db, projectId, b.workItemId);
    if (!m || m.trackedBy === 'quantity' || m.trackedBy === 'location') throw new ProblemException(422, 'not-tagged', 'The cables go on a work measured by tag', {}, [{ path: 'workItemId', message: 'not-tagged' }]);
    const rules = { ...(await this.rulesOf(db, projectId, b.workItemId)), ...(b.rules ?? {}) };
    const rows: ScheduleRow[] = b.rows.map((r, i) => ({ row: i + 2, tag: r.tag.trim(), from: r.from?.trim() || null, to: r.to?.trim() || null, size: r.size.trim().toUpperCase(), route: r.route?.trim() || null, design: r.design }));
    /* the sizes: items kept by drum in inventory (when the company has it); else any size is taken as written */
    const inv = await this.withInventory(ctx);
    const items = inv ? await this.units.trackedByCode(db, rows.map((r) => r.size)) : new Map<string, { id: string; code: string; unit: string }>();
    const sizes = inv ? new Set(items.keys()) : new Set(rows.map((r) => r.size));
    /* the ends and routes: the project's places and tags (equipment, panels, trays) */
    const tags = await db.selectFrom('site_tags').select('tag').where('project_id', '=', toBin(projectId)).where('state', '!=', 'void').execute() as Row[];
    const locs = await db.selectFrom('site_locations').select('code').where('project_id', '=', toBin(projectId)).execute() as Row[];
    const known = new Set([...tags.map((t) => t.tag as string), ...locs.map((l) => l.code as string)]);
    const issues = checkSchedule(rows, { equipment: known, sizes, routes: known, longestDrum: () => rules.longestDrum });
    const errors = issues.filter((i) => i.level === 'error');
    if (errors.length) throw new ProblemException(422, 'schedule-errors', `${errors.length} row(s) need attention`, {}, errors.slice(0, 200).map((e) => ({ path: `row.${e.row}.${e.field}`, message: `${e.tag}:${e.code}` })));
    const before = await db.selectFrom('site_cables').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).where('active', '=', true).execute() as Row[];
    const diff = diffSchedule(before.map((c, i) => ({ row: i, tag: c.tag as string, size: c.size as string, design: n(c.design) })), rows, before.map((c) => ({ tag: c.tag as string, cut: c.actual === null ? null : n(c.actual) })), rules);
    return db.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('site_cable_revisions').select('revision').where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).orderBy('revision', 'desc').limit(1).forUpdate().executeTakeFirst() as Row | undefined;
      const revision = Number(last?.revision ?? 0) + 1;
      /* one tag per cable on the work (a tag of another work is refused by the register) */
      const have = new Map((await trx.selectFrom('site_tags').select(['id', 'tag', 'work_item_id']).where('project_id', '=', toBin(projectId)).where('tag', 'in', rows.map((r) => r.tag)).execute() as Row[]).map((t) => [t.tag as string, t]));
      const clash = [...have.values()].filter((t) => fromBin(t.work_item_id) !== b.workItemId.toLowerCase()).map((t) => t.tag as string);
      if (clash.length) throw new ProblemException(409, 'tag-taken', `${clash.length} tag(s) belong to another work`, {}, clash.slice(0, 50).map((t) => ({ path: 'tags', message: t })));
      const red = new Set(diff.changed.filter((c) => c.red).map((c) => c.tag));
      for (const r of rows) {
        let tagId = have.get(r.tag)?.id as Buffer | undefined;
        if (!tagId) { tagId = toBin(uuidv7()); await trx.insertInto('site_tags').values({ id: tagId, project_id: toBin(projectId), work_item_id: toBin(b.workItemId), tag: r.tag, tag_type: 'cable', location_id: null, doc_ref: b.docRef?.trim() || null, state: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute(); }
        const vals = { from_ref: r.from, to_ref: r.to, size: r.size, item_id: items.get(r.size) ? toBin(items.get(r.size)!.id) : null, route: r.route, system_ref: b.rows[r.row - 2]!.system?.trim() || null, design: String(r.design), cut_length: String(cutLength(r.design, rules)), revision, active: true, red: red.has(r.tag), updated_by: toBin(me) };
        const cur = await trx.selectFrom('site_cables').select('id').where('tag_id', '=', tagId).executeTakeFirst() as Row | undefined;
        if (cur) await trx.updateTable('site_cables').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
        else await trx.insertInto('site_cables').values({ id: toBin(uuidv7()), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), tag_id: tagId, tag: r.tag, ...vals, state: 'planned', created_by: toBin(me) }).execute();
      }
      /* a cable no longer in the schedule leaves it; one already cut stays visible, flagged */
      for (const x of diff.removed) await trx.updateTable('site_cables').set({ active: false, red: x.cut !== null, revision, updated_by: toBin(me) }).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).where('tag', '=', x.tag).execute();
      const warnings = issues.filter((i) => i.level === 'warning');
      await trx.insertInto('site_cable_revisions').values({ id: toBin(uuidv7()), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), revision, doc_ref: b.docRef?.trim() || null, rows_count: rows.length, rules: JSON.stringify({ slack: rules.slack, tailFrom: rules.tailFrom, tailTo: rules.tailTo, minRemnant: rules.minRemnant, longestDrum: rules.longestDrum }), diff: JSON.stringify(diff), warnings: JSON.stringify(warnings), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'site.cables.imported', objectModule: 'site', objectType: 'project', objectId: p.id, projectId, changes: { workItemId: b.workItemId, revision, rows: rows.length, added: diff.added.length, removed: diff.removed.length, changed: diff.changed.length, red: red.size } });
      return { revision, diff, warnings };
    });
  }

  /* the schedule of a work: its cables, their state, and its revisions */
  async cables(ctx: RequestContext, projectId: string, workItemId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const rows = await db.selectFrom('site_cables').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('tag').limit(10_000).execute() as Row[];
    const revs = await db.selectFrom('site_cable_revisions').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('revision', 'desc').limit(50).execute() as Row[];
    return {
      items: rows.map((c) => this.view(c)),
      revisions: revs.map((r) => ({ revision: Number(r.revision), docRef: (r.doc_ref ?? null) as string | null, rows: Number(r.rows_count), at: String(r.created_at), diff: json(r.diff, null), warnings: json<unknown[]>(r.warnings, []) })),
      rules: await this.rulesOf(db, projectId, workItemId), can: { plan: await can('plan'), report: await can('report') },
      ...(await this.stepsView(db, projectId, workItemId, rows)),
    };
  }
  private view(c: Row) {
    return { id: fromBin(c.id), tag: c.tag as string, from: (c.from_ref ?? null) as string | null, to: (c.to_ref ?? null) as string | null, size: c.size as string, itemId: c.item_id ? fromBin(c.item_id) : null, route: (c.route ?? null) as string | null,
      design: n(c.design), cutLength: n(c.cut_length), revision: Number(c.revision), active: Boolean(c.active), state: c.state as string, red: Boolean(c.red), actual: c.actual === null ? null : n(c.actual), unitId: c.unit_id ? fromBin(c.unit_id) : null };
  }

  /* ---------------------------------------------------------------- §6.4 a package's cutting plan */
  private async packageCables(db: Kysely<any>, packageId: string) {
    const pk = await db.selectFrom('site_work_packages').selectAll().where('id', '=', toBin(packageId)).executeTakeFirst() as Row | undefined;
    if (!pk) throw new ProblemException(404, 'not-found', 'Not found');
    const cells = await db.selectFrom('site_package_cells').select('cell_key').where('package_id', '=', pk.id).execute() as Row[];
    const tagIds = [...new Set(cells.map((c) => String(c.cell_key).split('|').slice(2).join('|')))];
    const cables = tagIds.length ? await db.selectFrom('site_cables').selectAll().where('tag_id', 'in', tagIds.map(toBin)).where('active', '=', true).orderBy('tag').execute() as Row[] : [];
    return { pk, cables };
  }
  async proposePlan(ctx: RequestContext, packageId: string) {
    const db = this.db(ctx);
    const { pk, cables } = await this.packageCables(db, packageId);
    const projectId = fromBin(pk.project_id);
    await this.rightAt(ctx, projectId, 'view');
    const todo = cables.filter((c) => c.state === 'planned' && c.item_id);
    const units = await this.units.projectUnits(db, projectId, [...new Set(todo.map((c) => fromBin(c.item_id)))]);
    /* the drums free for this package: free length plus what this package already reserves on them */
    const mine = await this.units.reservationsOf(db, { module: 'site', type: 'work-package', id: packageId });
    const freeFor = (u: { id: string; free: number }) => u.free + mine.filter((r) => r.unitId === u.id).reduce((t, r) => t + r.qty, 0);
    const rules = cables.length ? await this.rulesOf(db, projectId, fromBin(cables[0]!.work_item_id)) : { ...DEFAULT_CUT_RULES, longestDrum: 1000 };
    const pcs = todo.map((c) => ({ tag: c.tag as string, size: fromBin(c.item_id), cut: n(c.cut_length) }));
    const pds = units.map((u) => ({ id: u.id, size: u.itemId, left: freeFor(u), opened: u.left < u.nominal - 1e-6 }));
    const plan = planCutting(pcs, pds, rules.minRemnant, rules.trim ?? 0);
    /* AUD-RD #16: the fewest drums any plan could open per size, beside the plan's own count (a heuristic, never called optimal) */
    const bound = drumsBound(pcs, pds, rules.trim ?? 0);
    const serial = new Map(units.map((u) => [u.id, u.serial]));
    return { bound, trim: rules.trim ?? 0, plan: { ...plan, drums: plan.drums.map((d) => ({ ...d, serial: serial.get(d.drumId) ?? d.drumId })) }, lengths: Object.fromEntries(todo.map((c) => [c.tag as string, n(c.cut_length)])), ids: Object.fromEntries(todo.map((c) => [c.tag as string, fromBin(c.id)])), noSize: cables.filter((c) => !c.item_id).map((c) => c.tag as string), cut: cables.filter((c) => c.state !== 'planned').map((c) => c.tag as string) };
  }
  async savePlan(ctx: RequestContext, packageId: string) {
    const db = this.db(ctx);
    const { pk } = await this.packageCables(db, packageId);
    await this.rightAt(ctx, fromBin(pk.project_id), 'plan');
    const me = this.me(ctx);
    const { plan, noSize } = await this.proposePlan(ctx, packageId);
    return db.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('site_cut_plans').select('revision').where('package_id', '=', pk.id).orderBy('revision', 'desc').limit(1).forUpdate().executeTakeFirst() as Row | undefined;
      const id = uuidv7(); const revision = Number(last?.revision ?? 0) + 1;
      await trx.insertInto('site_cut_plans').values({ id: toBin(id), project_id: pk.project_id, package_id: pk.id, revision, state: 'draft', plan: JSON.stringify({ ...plan, noSize }), reservations: null, prepared_by: toBin(me), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'site.cutplan.prepared', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { revision, drums: plan.drums.length, unplaced: plan.unplaced.length, waste: plan.waste } });
      return { id, revision };
    });
  }
  /* §6.4: approved by someone other than who prepared it; reserves each drum's length for the package; the package's
     earlier reservations (an earlier plan) are released first; a plan with cables on no drum is not approved */
  async approvePlan(ctx: RequestContext, planId: string, b: { expectedVersion: number; reason?: string | null }) {
    const db = this.db(ctx);
    const pl0 = await db.selectFrom('site_cut_plans').selectAll().where('id', '=', toBin(planId)).executeTakeFirst() as Row | undefined;
    if (!pl0) throw new ProblemException(404, 'not-found', 'Not found');
    await this.rightAt(ctx, fromBin(pl0.project_id), 'plan');
    const me = this.me(ctx);
    if (fromBin(pl0.prepared_by) === me) throw denied('The plan is approved by someone other than who prepared it');
    const pk = await db.selectFrom('site_work_packages').select(['id', 'code']).where('id', '=', pl0.package_id).executeTakeFirstOrThrow() as Row;
    return db.transaction().execute(async (trx) => {
      const pl = await trx.selectFrom('site_cut_plans').selectAll().where('id', '=', pl0.id).forUpdate().executeTakeFirstOrThrow() as Row;
      if (Number(pl.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
      if (pl.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only a prepared plan is approved', {}, [{ path: 'plan', message: 'invalid-state' }]);
      const plan = json<{ drums: { drumId: string; used: number }[]; unplaced: string[] }>(pl.plan, { drums: [], unplaced: [] });
      if (plan.unplaced.length) throw new ProblemException(409, 'unplaced', `${plan.unplaced.length} cable(s) have no drum`, {}, plan.unplaced.slice(0, 50).map((t) => ({ path: 'plan', message: t })));
      /* AUD-RD #16: checked again against the cables and drums as they are now (the schedule or the stock may have moved
         since it was prepared); a plan that no longer holds is prepared again, never approved */
      const { cables: now } = await this.packageCables(trx, fromBin(pk.id));
      const rulesNow = now.length ? await this.rulesOf(trx, fromBin(pl.project_id), fromBin(now[0]!.work_item_id)) : { ...DEFAULT_CUT_RULES, longestDrum: 1000 };
      const todoNow = now.filter((c) => c.state === 'planned' && c.item_id);
      const unitsNow = await this.units.projectUnits(trx, fromBin(pl.project_id), [...new Set(todoNow.map((c) => fromBin(c.item_id)))]);
      const mineNow = await this.units.reservationsOf(trx, { module: 'site', type: 'work-package', id: fromBin(pk.id) });
      const faults = verifyPlan(json(pl.plan, { drums: [], unplaced: [], opened: 0, waste: 0 }), todoNow.map((c) => ({ tag: c.tag as string, size: fromBin(c.item_id), cut: n(c.cut_length) })),
        unitsNow.map((u) => ({ id: u.id, size: u.itemId, left: u.free + mineNow.filter((r) => r.unitId === u.id).reduce((t, r) => t + r.qty, 0), opened: u.left < u.nominal - 1e-6 })), rulesNow.trim ?? 0);
      if (faults.length) throw new ProblemException(409, 'plan-no-longer-holds', 'The cables or drums changed since the plan was prepared: prepare it again', {}, faults.slice(0, 50).map((f) => ({ path: 'plan', message: f })));
      const owner = { module: 'site', type: 'work-package', id: fromBin(pk.id), ref: pk.code as string };
      for (const r of await this.units.reservationsOf(trx, owner)) await this.units.release(trx, r.id, me);
      const reservations: string[] = [];
      for (const d of plan.drums) reservations.push(await this.units.reserve(trx, d.drumId, { qty: d.used, owner, note: `site.cut-plan:${fromBin(pl.id)}` }, me));
      await trx.updateTable('site_cut_plans').set((eb) => ({ state: 'approved', approved_by: toBin(me), approved_at: new Date(), reservations: JSON.stringify(reservations), reason: b.reason?.trim() || null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', pl.id).execute();
      await trx.updateTable('site_cut_plans').set((eb) => ({ state: 'replaced', updated_by: toBin(me), version: eb('version', '+', 1) })).where('package_id', '=', pl.package_id).where('state', '=', 'approved').where('id', '!=', pl.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.cutplan.approved', objectModule: 'site', objectType: 'work-package', objectId: fromBin(pk.id), changes: { revision: Number(pl.revision), reservations: reservations.length } });
      return { reservations: reservations.length };
    });
  }
  /* ---------------------------------------------------------------- §6.6 a cut recorded on site (E5, E6, E7) */
  /* the drum scanned must be of the cable's size, the cable not cut yet, the length from the two printed marks (typed only
     when they cannot be read, with the reason) and enough to terminate both ends; the length leaves the drum by an issue
     drawn on the package's reservation (the approved plan is the authority). Warns when the cut is over 3 % long and when
     the rest of the drum's plan no longer fits in what is left reserved. */
  async recordCut(ctx: RequestContext, cableId: string, b: { unitId: string; marks?: { before: number; after: number } | null; typed?: { length: number; reason: string } | null }) {
    const db = this.db(ctx);
    const c = await db.selectFrom('site_cables').selectAll().where('id', '=', toBin(cableId)).executeTakeFirst() as Row | undefined;
    if (!c || !c.active) throw new ProblemException(404, 'not-found', 'Not found');
    const projectId = fromBin(c.project_id);
    const { p, can } = await this.rightAt(ctx, projectId, 'view');
    if (!(await can('plan')) && !(await can('report'))) throw denied('Needs site.workfront.plan or site.report.create');
    const me = this.me(ctx);
    const u = await this.units.unitRow(db, b.unitId);
    if (!u) throw new ProblemException(404, 'not-found', 'No such drum');
    const rules = await this.rulesOf(db, projectId, fromBin(c.work_item_id));
    const check = checkCut({ cableSize: c.item_id ? fromBin(c.item_id) : `size:${c.size}`, drumSize: fromBin(u.item_id), alreadyCut: c.state !== 'planned', design: n(c.design), plannedCut: n(c.cut_length),
      marks: b.marks ? { ...b.marks, countsDown: Boolean(u.counts_down) } : null, typed: b.typed ?? null }, rules);
    if (check.block) throw new ProblemException(409, check.block, check.block === 'wrong-size' ? `Drum ${u.serial} is not of size ${c.size}` : check.block === 'short' ? `Too short to terminate both ends (at least ${n(c.design) + rules.tailFrom + rules.tailTo} m)` : check.block === 'already-cut' ? 'This cable is already cut' : 'Give the two printed marks, or the length with the reason', {}, [{ path: 'cut', message: `${check.block}${check.actual !== null ? `:${check.actual}` : ''}` }]);
    /* the package of the cable and its reservation on this drum */
    const pk = await db.selectFrom('site_package_cells as x').innerJoin('site_work_packages as w', 'w.id', 'x.package_id').select(['w.id', 'w.code']).where('x.cell_key', 'like', `%|${fromBin(c.tag_id)}`).where('w.status', 'not in', ['closed', 'cancelled']).executeTakeFirst() as Row | undefined;
    const res = pk ? (await this.units.reservationsOf(db, { module: 'site', type: 'work-package', id: fromBin(pk.id) })).filter((r) => r.unitId === b.unitId) : [];
    /* the authority for taking the length without a stock right: the package's approved plan, named on the issue */
    const plan = pk ? await db.selectFrom('site_cut_plans').select(['id', 'version']).where('package_id', '=', pk.id).where('state', '=', 'approved').executeTakeFirst() as Row | undefined : undefined;
    if (!plan) throw new ProblemException(409, 'no-reservation', 'The package has no approved cutting plan', {}, [{ path: 'cut', message: 'no-plan' }]);
    if (!res.length) throw new ProblemException(409, 'no-reservation', `Drum ${u.serial} is not reserved for this cable's package: approve its cutting plan`, {}, [{ path: 'cut', message: 'no-reservation' }]);
    const le = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(p.legalEntityId)).executeTakeFirst() as Row | undefined;
    const today = localDay((le?.country ?? null) as string | null);
    const issue = await this.inventory.issueReserved(ctx, { reservationId: res[0]!.id, qty: check.actual!, projectId, docDate: today, note: `cut ${c.tag as string}`, authority: { kind: 'site.cut-plan', id: fromBin(plan.id), version: Number(plan.version) } });
    await db.updateTable('site_cables').set((eb) => ({ state: 'cut', unit_id: u.id, actual: String(check.actual), marks_before: b.marks ? String(b.marks.before) : null, marks_after: b.marks ? String(b.marks.after) : null, typed_reason: b.typed?.reason.trim() || null, cut_on: today, cut_by: toBin(me), issue_document_id: toBin(issue.id), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', c.id).execute();
    /* does the rest of this drum's plan still fit in what is left reserved on it? */
    const pl = await db.selectFrom('site_cut_plans').select('plan').where('package_id', '=', pk!.id).where('state', '=', 'approved').executeTakeFirst() as Row | undefined;
    const drum = json<{ drums: { drumId: string; tags: string[] }[] }>(pl?.plan, { drums: [] }).drums.find((d) => d.drumId === b.unitId);
    const rest = drum ? await db.selectFrom('site_cables').select(['cut_length']).where('project_id', '=', c.project_id).where('tag', 'in', drum.tags.length ? drum.tags : ['-']).where('state', '=', 'planned').where('active', '=', true).execute() as Row[] : [];
    const left = (await this.units.reservationsOf(db, { module: 'site', type: 'work-package', id: fromBin(pk!.id) })).filter((r) => r.unitId === b.unitId).reduce((t, r) => t + r.qty, 0);
    const need = rest.reduce((t, r) => t + n(r.cut_length), 0);
    await this.audit.record(db, ctx, { action: 'site.cable.cut', objectModule: 'site', objectType: 'cable', objectId: cableId, projectId: p.id, changes: { tag: c.tag, drum: u.serial, actual: check.actual, issue: issue.number, plan: fromBin(plan.id), planVersion: Number(plan.version) } });
    return { actual: check.actual!, warn: check.warn, restFits: need <= left + 1e-6, restNeed: need, reservedLeft: left, issue: issue.number, issueId: issue.id };
  }

  async plans(ctx: RequestContext, packageId: string) {
    const db = this.db(ctx);
    const { pk } = await this.packageCables(db, packageId);
    const { can } = await this.rightAt(ctx, fromBin(pk.project_id), 'view');
    const rows = await db.selectFrom('site_cut_plans').selectAll().where('package_id', '=', pk.id).orderBy('revision', 'desc').limit(20).execute() as Row[];
    return { items: rows.map((r) => ({ id: fromBin(r.id), revision: Number(r.revision), state: r.state as string, plan: json(r.plan, null), preparedBy: fromBin(r.prepared_by), approvedBy: r.approved_by ? fromBin(r.approved_by) : null, version: Number(r.version) })), can: { plan: await can('plan') }, me: ctx.actor.kind === 'user' ? ctx.actor.userId : null };
  }

  /* ---------------------------------------------------------------- §6.7 from pulling to the test (WF-3d) */
  private async settingsOf(db: Kysely<any>, projectId: string, workItemId: string) {
    const r = await db.selectFrom('site_cable_settings').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).executeTakeFirst() as Row | undefined;
    const rule: InsulationRule | null = r && r.insulation_min !== null && r.test_voltage !== null ? { minMOhm: n(r.insulation_min), voltage: Number(r.test_voltage) } : null;
    return { testComponentId: r?.test_component_id ? fromBin(r.test_component_id) : null, rule, source: (r?.source ?? null) as string | null, instrumentRequired: Boolean(r?.instrument_required) };
  }
  private async stepsOf(db: Kysely<any>, workItemId: string) {
    const rows = await db.selectFrom('site_work_components').select(['id', 'code', 'name', 'seq']).where('work_item_id', '=', toBin(workItemId)).where('active', '=', true).orderBy('seq').execute() as Row[];
    return rows.map((c) => ({ id: fromBin(c.id), code: c.code as string, name: (c.name ?? null) as string | null, seq: Number(c.seq) }));
  }
  /* the parts done at each tag of a work: sent or approved days, plus (at sending) the report itself */
  private async doneOf(db: Kysely<any>, projectId: string, workItemId: string, tagIds: string[], reportId?: string) {
    const out = new Map<string, Set<string>>();
    if (!tagIds.length) return out;
    const rows = await db.selectFrom('site_report_quantities').select(['component_id', 'tag_id']).distinct().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('tag_id', 'in', tagIds.map(toBin))
      .where((eb) => (reportId ? eb.or([eb('status', 'in', ['submitted', 'approved']), eb('report_id', '=', toBin(reportId))]) : eb('status', 'in', ['submitted', 'approved']))).execute() as Row[];
    for (const r of rows) if (r.component_id) { const t = fromBin(r.tag_id); const set = out.get(t) ?? new Set<string>(); set.add(fromBin(r.component_id)); out.set(t, set); }
    return out;
  }
  private async latestTests(db: Kysely<any>, cableIds: string[]) {
    const out = new Map<string, Row>();
    if (!cableIds.length) return out;
    const rows = await db.selectFrom('site_cable_tests').selectAll().where('cable_id', 'in', cableIds.map(toBin)).orderBy('created_at', 'asc').execute() as Row[];
    for (const r of rows) out.set(fromBin(r.cable_id), r);
    return out;
  }
  private async stepsView(db: Kysely<any>, projectId: string, workItemId: string, rows: Row[]) {
    const settings = await this.settingsOf(db, projectId, workItemId);
    const steps = await this.stepsOf(db, workItemId);
    const done = await this.doneOf(db, projectId, workItemId, rows.map((c) => fromBin(c.tag_id)));
    const tests = await this.latestTests(db, rows.map((c) => fromBin(c.id)));
    return { settings, steps, progress: Object.fromEntries(rows.map((c) => {
      const t = tests.get(fromBin(c.id));
      return [fromBin(c.id), { done: [...(done.get(fromBin(c.tag_id)) ?? [])], test: t ? { result: t.result as 'pass' | 'fail' | 'indeterminate', lowest: n(t.lowest), limit: n(t.limit_min), voltage: Number(t.voltage), on: String(t.tested_on).slice(0, 10) } : null }];
    })) };
  }

  /* the project's insulation acceptance and the test part of a cable work: the project's data, with its source */
  async saveSettings(ctx: RequestContext, projectId: string, b: { workItemId: string; testComponentId: string | null; insulationMin: number | null; testVoltage: number | null; source?: string | null; instrumentRequired?: boolean }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const m = await this.site.measureOf(db, projectId, b.workItemId);
    if (!m || m.trackedBy === 'quantity' || m.trackedBy === 'location') throw new ProblemException(422, 'not-tagged', 'The cables go on a work measured by tag', {}, [{ path: 'workItemId', message: 'not-tagged' }]);
    if (b.testComponentId && !(await this.stepsOf(db, b.workItemId)).some((s) => s.id === b.testComponentId)) throw new ProblemException(422, 'unknown-component', 'Not a part of this work', {}, [{ path: 'testComponentId', message: 'unknown-component' }]);
    if ((b.insulationMin === null) !== (b.testVoltage === null)) throw new ProblemException(422, 'validation', 'Give both the least resistance and the test voltage', {}, [{ path: b.insulationMin === null ? 'insulationMin' : 'testVoltage', message: 'required' }]);
    const vals = { test_component_id: b.testComponentId ? toBin(b.testComponentId) : null, insulation_min: b.insulationMin === null ? null : String(b.insulationMin), test_voltage: b.testVoltage, source: b.source?.trim() || null, instrument_required: !!b.instrumentRequired, updated_by: toBin(me) };
    const have = await db.selectFrom('site_cable_settings').select('id').where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).executeTakeFirst() as Row | undefined;
    const id = have ? fromBin(have.id) : uuidv7();
    if (have) await db.updateTable('site_cable_settings').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
    else await db.insertInto('site_cable_settings').values({ id: toBin(id), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), ...vals, created_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.cable.settings', objectModule: 'site', objectType: 'cable-settings', objectId: id, projectId: p.id, changes: { testComponentId: b.testComponentId, insulationMin: b.insulationMin, testVoltage: b.testVoltage, source: vals.source, instrumentRequired: !!b.instrumentRequired } });
  }

  /* an insulation test on site (E9, E10): the cable cut and its earlier parts done; the lowest reading against the
     project's limit decides, below it the test fails by itself and a nonconformity on the cable's tag is proposed */
  async recordTest(ctx: RequestContext, cableId: string, b: { voltage: number; readings: number[]; qualifiers?: ('>' | '<' | null)[] | null; instrument?: string | null; note?: string | null }) {
    const db = this.db(ctx);
    const c = await db.selectFrom('site_cables').selectAll().where('id', '=', toBin(cableId)).executeTakeFirst() as Row | undefined;
    if (!c || !c.active) throw new ProblemException(404, 'not-found', 'Not found');
    const projectId = fromBin(c.project_id);
    const workItemId = fromBin(c.work_item_id);
    const { p, can } = await this.rightAt(ctx, projectId, 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    const settings = await this.settingsOf(db, projectId, workItemId);
    if (!settings.rule || !settings.testComponentId) throw new ProblemException(409, 'no-test-rule', 'The project has no insulation acceptance for this work: set it first', {}, [{ path: 'settings', message: 'no-rule' }]);
    const steps = await this.stepsOf(db, workItemId);
    const done = (await this.doneOf(db, projectId, workItemId, [fromBin(c.tag_id)])).get(fromBin(c.tag_id)) ?? new Set<string>();
    const missing = stepsBefore(steps, settings.testComponentId).filter((s) => !done.has(s));
    const gate = testRecordGate({ cut: c.state !== 'planned', missing });
    const codes = (ids: string[]) => ids.map((i) => steps.find((s) => s.id === i)?.code ?? i).join(',');
    if (gate) throw new ProblemException(409, gate === 'not-cut' ? 'cable-not-cut' : 'cable-steps-missing', gate === 'not-cut' ? 'The cable is not cut yet' : `Earlier steps are not done: ${codes(missing)}`, {}, [{ path: 'test', message: gate === 'steps' ? `steps:${codes(missing)}` : gate }]);
    const qualifiers = b.qualifiers?.length ? b.readings.map((_, i) => b.qualifiers?.[i] ?? null) : null;
    const v = insulationVerdict(settings.rule, { voltage: b.voltage, readings: b.readings, qualifiers: qualifiers ?? undefined });
    if (v.issue) throw new ProblemException(422, v.issue === 'voltage' ? 'test-voltage' : v.issue === 'no-rule' ? 'no-test-rule' : 'test-readings', v.issue === 'voltage' ? `The test needs at least ${settings.rule.voltage} V` : 'Give every reading', {}, [{ path: v.issue === 'voltage' ? 'voltage' : 'readings', message: v.issue === 'voltage' ? `voltage:${settings.rule.voltage}` : v.issue }]);
    const le = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(p.legalEntityId)).executeTakeFirst() as Row | undefined;
    const today = localDay((le?.country ?? null) as string | null);
    const inst = await this.instrumentOf(ctx, b.instrument ?? null, settings.instrumentRequired, today);
    const id = uuidv7();
    const result = v.result!;
    await db.insertInto('site_cable_tests').values({ id: toBin(id), project_id: c.project_id, cable_id: c.id, tag: c.tag, kind: 'insulation', voltage: Math.round(b.voltage), readings: JSON.stringify(b.readings), qualifiers: qualifiers ? JSON.stringify(qualifiers) : null, lowest: String(v.lowest), limit_min: String(settings.rule.minMOhm), limit_voltage: settings.rule.voltage, result,
      instrument: inst.label, instrument_id: inst.id ? toBin(inst.id) : null, note: b.note?.trim() || null, tested_on: today, tested_by: toBin(me), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.cable.tested', objectModule: 'site', objectType: 'cable', objectId: cableId, projectId: p.id, changes: { tag: c.tag, result, lowest: v.lowest, qualifiers: qualifiers ?? undefined, limit: settings.rule.minMOhm, voltage: b.voltage, instrument: inst.label, instrumentLinked: !!inst.id } });
    /* a failed test proposes a nonconformity on the cable's tag and test part (quality raises it; it holds the cell) */
    const ncr = result !== 'fail' ? null : { workItemId, componentId: settings.testComponentId, tags: [c.tag as string], source: 'site' as const, severity: 'major' as const,
      title: `Insulation test failed: ${c.tag as string} (${v.lowest} MΩ < ${settings.rule.minMOhm} MΩ at ${b.voltage} V)`, requirement: settings.source };
    return { id, result, lowest: v.lowest!, limit: settings.rule.minMOhm, ncr, instrumentLinked: !!inst.id };
  }

  /* AUD #19: the instrument named by its equipment code; linked, its current certificates on the test day must not be
     expired (an expired one blocks the test), and it must have one; unknown, refused when the project requires a linked
     instrument, otherwise kept as text (not linked) */
  private async instrumentOf(ctx: RequestContext, code: string | null, required: boolean, day: string): Promise<{ id: string | null; label: string | null }> {
    const c = code?.trim() || null;
    if (!c) { if (required) throw new ProblemException(422, 'instrument-required', 'Name the instrument (its equipment code)', {}, [{ path: 'instrument', message: 'instrument-required' }]); return { id: null, label: null }; }
    const list = await this.equipment.machines(ctx).catch(() => ({ items: [] as { id: string; code: string }[] }));
    const m = list.items.find((x) => x.code.toUpperCase() === c.toUpperCase());
    if (!m) { if (required) throw new ProblemException(422, 'instrument-unknown', 'No equipment record with that code', {}, [{ path: 'instrument', message: 'instrument-unknown' }]); return { id: null, label: c }; }
    const full = await this.equipment.machine(ctx, m.id);
    const certs = currentCerts(full.certificates.filter((x) => x.state !== 'superseded').map((x) => ({ kind: x.kind, validUntil: x.validUntil })));
    if (!certs.length) throw new ProblemException(409, 'instrument-uncertified', 'The instrument has no certificate', {}, [{ path: 'instrument', message: 'instrument-uncertified' }]);
    const expired = certs.filter((x) => certState(x.validUntil, day) === 'expired');
    if (expired.length) throw new ProblemException(409, 'instrument-expired', 'The instrument\'s certificate expired', {}, expired.map((x) => ({ path: 'instrument', message: `${x.kind}:${x.validUntil}` })));
    return { id: m.id, label: m.code };
  }

  async tests(ctx: RequestContext, cableId: string) {
    const db = this.db(ctx);
    const c = await db.selectFrom('site_cables').select(['project_id']).where('id', '=', toBin(cableId)).executeTakeFirst() as Row | undefined;
    if (!c) throw new ProblemException(404, 'not-found', 'Not found');
    await this.rightAt(ctx, fromBin(c.project_id), 'view');
    const rows = await db.selectFrom('site_cable_tests').selectAll().where('cable_id', '=', toBin(cableId)).orderBy('created_at', 'desc').limit(50).execute() as Row[];
    return { items: rows.map((r) => ({ id: fromBin(r.id), result: r.result as string, voltage: Number(r.voltage), readings: json<number[]>(r.readings, []), qualifiers: json<('>' | '<' | null)[] | null>(r.qualifiers, null), instrumentLinked: !!r.instrument_id, lowest: n(r.lowest), limit: n(r.limit_min), instrument: (r.instrument ?? null) as string | null, note: (r.note ?? null) as string | null, on: String(r.tested_on).slice(0, 10), by: fromBin(r.tested_by) })) };
  }

  /* the daily report's gate (E9, E10): a cable's test part is credited only for a cut cable whose earlier parts are done
     and whose latest test passed */
  private async gate(db: Kysely<any>, projectId: string, reportId: string): Promise<{ path: string; code: string }[]> {
    const lines = await db.selectFrom('site_report_quantities as q').innerJoin('site_cable_settings as s', (j) => j.onRef('s.work_item_id', '=', 'q.work_item_id').onRef('s.test_component_id', '=', 'q.component_id'))
      .select(['q.work_item_id', 'q.component_id', 'q.tag_id']).where('q.report_id', '=', toBin(reportId)).where('q.tag_id', 'is not', null).execute() as Row[];
    if (!lines.length) return [];
    const out: { path: string; code: string }[] = [];
    const byWork = new Map<string, Row[]>();
    for (const l of lines) { const w = fromBin(l.work_item_id); byWork.set(w, [...(byWork.get(w) ?? []), l]); }
    for (const [workItemId, ls] of byWork) {
      const tagIds = ls.map((l) => fromBin(l.tag_id));
      const cables = await db.selectFrom('site_cables').selectAll().where('tag_id', 'in', tagIds.map(toBin)).where('active', '=', true).execute() as Row[];
      const steps = await this.stepsOf(db, workItemId);
      const done = await this.doneOf(db, projectId, workItemId, tagIds, reportId);
      const tests = await this.latestTests(db, cables.map((c) => fromBin(c.id)));
      for (const c of cables) {
        const testId = fromBin(ls[0]!.component_id);
        const have = done.get(fromBin(c.tag_id)) ?? new Set<string>();
        const missing = stepsBefore(steps, testId).filter((s) => !have.has(s));
        const t = tests.get(fromBin(c.id));
        const g = testGate({ cut: c.state !== 'planned', missing, latest: t ? (t.result as 'pass' | 'fail' | 'indeterminate') : null });
        if (g) out.push({ path: `tags.${c.tag as string}`, code: g === 'steps' ? `steps:${missing.map((i) => steps.find((s) => s.id === i)?.code ?? i).join(',')}` : g });
      }
    }
    return out;
  }

  /* ---------------------------------------------------------------- §9.3 the shortage of a size (E13, WF-3e) */
  /* for each size of a cable work: the uncut length of the open packages with a week, against the free stock of the
     project's stores (plus what those packages already reserve); the free stock goes to the earlier packages first; the
     missing length in whole drums, needed by the first short package's start less the item's lead time; a draft
     requisition is proposed (procurement keeps it) */
  async shortage(ctx: RequestContext, projectId: string, workItemId: string) {
    const { p } = await this.rightAt(ctx, projectId, 'view');
    if (!(await this.withInventory(ctx))) return { items: [] };
    return this.shortageIn(this.db(ctx), projectId, p.legalEntityId, workItemId);
  }
  /* the shortage without a person's right: for the readiness engine (the system, or someone who planned) */
  private async shortageIn(db: Kysely<any>, projectId: string, legalEntityId: string, workItemId: string) {
    const p = { legalEntityId };
    const cables = await db.selectFrom('site_cables').select(['tag_id', 'item_id', 'size', 'cut_length']).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('active', '=', true).where('state', '=', 'planned').where('item_id', 'is not', null).execute() as Row[];
    if (!cables.length) return { items: [] as never[] };
    const byTag = new Map(cables.map((c) => [fromBin(c.tag_id), c]));
    const cells = await db.selectFrom('site_package_cells as x').innerJoin('site_work_packages as w', 'w.id', 'x.package_id').select(['w.id', 'w.code', 'w.week_start', 'x.cell_key'])
      .where('w.project_id', '=', toBin(projectId)).where('w.status', 'not in', ['closed', 'cancelled', 'draft']).where('w.week_start', 'is not', null).where('x.cell_key', 'like', `${workItemId}|%`).execute() as Row[];
    /* size → package → length, each cable once */
    const need = new Map<string, Map<string, { id: string; code: string; start: string; length: number }>>();
    const seen = new Set<string>();
    for (const x of cells) {
      const tagId = String(x.cell_key).split('|').slice(2).join('|');
      const c = byTag.get(tagId);
      if (!c || seen.has(tagId)) continue;
      seen.add(tagId);
      const item = fromBin(c.item_id); const pid = fromBin(x.id);
      const m = need.get(item) ?? new Map(); const cur = m.get(pid) ?? { id: pid, code: x.code as string, start: String(x.week_start).slice(0, 10), length: 0 };
      cur.length += n(c.cut_length); m.set(pid, cur); need.set(item, m);
    }
    if (!need.size) return { items: [] as never[] };
    const items = [...need.keys()];
    const facts = await this.units.itemFacts(db, items);
    const units = await this.units.projectUnits(db, projectId, items);
    const mine = new Map<string, number>();
    for (const pkId of new Set([...need.values()].flatMap((m) => [...m.keys()]))) for (const r of await this.units.reservationsOf(db, { module: 'site', type: 'work-package', id: pkId })) mine.set(r.unitId, (mine.get(r.unitId) ?? 0) + r.qty);
    const rules = await this.rulesOf(db, projectId, workItemId);
    const le = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(p.legalEntityId)).executeTakeFirst() as Row | undefined;
    const today = localDay((le?.country ?? null) as string | null);
    return { items: items.map((item) => {
      const f = facts.get(item);
      const pks = [...need.get(item)!.values()].sort((a, b) => a.start.localeCompare(b.start) || a.code.localeCompare(b.code));
      const mineU = units.filter((u) => u.itemId === item);
      const free = mineU.reduce((t, u) => t + u.free + (mine.get(u.id) ?? 0), 0);
      const drumLength = mineU.length ? Math.max(...mineU.map((u) => u.nominal)) : rules.longestDrum;
      const s = shortage(pks, free, drumLength, f?.leadDays ?? 0, today);
      const request = s.missing > 0 ? { legalEntityId: p.legalEntityId, projectId, neededOn: s.needBy, note: `Cable shortage: ${pks.filter((x) => s.red.includes(x.id)).map((x) => x.code).join(', ')}`,
        lines: [{ itemId: item, description: f ? `${f.code} · ${f.name}` : item, unit: f?.unit ?? 'm', qty: s.drums * drumLength }] } : null;
      return { itemId: item, code: f?.code ?? null, name: f?.name ?? null, unit: f?.unit ?? 'm', leadDays: f?.leadDays ?? null, need: pks.reduce((t, x) => t + x.length, 0), free, drumLength, ...s,
        packages: pks.map((x) => ({ ...x, red: s.red.includes(x.id) })), request };
    }) };
  }

  /* WF-3e: the package's "materials" constraint (§9.3): does its scope carry cables kept by drum, and is it served */
  private async cableWorks(db: Kysely<any>, packageId: string): Promise<string[]> {
    const cells = await db.selectFrom('site_package_cells').select(['cell_key', 'work_item_id']).where('package_id', '=', toBin(packageId)).execute() as Row[];
    const tagIds = [...new Set(cells.map((c) => String(c.cell_key).split('|').slice(2).join('|')))].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    if (!tagIds.length) return [];
    const rows = await db.selectFrom('site_cables').select('work_item_id').distinct().where('tag_id', 'in', tagIds.map(toBin)).where('active', '=', true).where('item_id', 'is not', null).execute() as Row[];
    return rows.map((r) => fromBin(r.work_item_id));
  }
  private async carriesCables(db: Kysely<any>, packageId: string) { return (await this.cableWorks(db, packageId)).length > 0; }
  private async materialsOf(db: Kysely<any>, projectId: string, packageId: string) {
    const pr = await db.selectFrom('core_projects').select('legal_entity_id').where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    const sizes: { key: string; red: boolean; needBy: string | null; late: boolean }[] = [];
    for (const w of await this.cableWorks(db, packageId)) {
      for (const x of (await this.shortageIn(db, projectId, fromBin(pr!.legal_entity_id), w)).items) {
        const mine = x.packages.find((k) => k.id === packageId);
        if (mine) sizes.push({ key: x.code ?? x.itemId, red: mine.red, needBy: x.needBy, late: x.late });
      }
    }
    /* a package whose cables are all cut, or not yet in a week, needs nothing more from the stores */
    return shortageVerdict(sizes);
  }
}
