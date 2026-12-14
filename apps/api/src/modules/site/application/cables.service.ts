/* Work fronts WF-3 (docs/research/rnd/WORK-FRONTS.md §6.1-6.4): the cable schedule and the cutting plan. An import is
   checked row by row (errors refuse it, warnings are kept), becomes a revision with what it changed (E12: a cable cut
   that the new revision makes too short or of another size is red), and keeps one tag per cable on the work measured by
   tag. A package's cutting plan places its cables on the free drums of the project's warehouses (inventory, optional):
   prepared by one person, approved by another, which reserves the length on each drum for the package. Rules:
   @pax/domain cable-cutting.ts, inventory-units.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkCut, checkSchedule, cutLength, diffSchedule, localDay, planCutting, DEFAULT_CUT_RULES, type CutRules, type ScheduleRow } from '@pax/domain';
import { hasEntitlement, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { InventoryService, UnitsService } from '../../inventory/public-api';
import { PlatformService } from '../../platform/public-api';
import { SiteService } from './site.service';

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
  ) {}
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
      rules: await this.rulesOf(db, projectId, workItemId), can: { plan: await can('plan') },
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
    const plan = planCutting(todo.map((c) => ({ tag: c.tag as string, size: fromBin(c.item_id), cut: n(c.cut_length) })), units.map((u) => ({ id: u.id, size: u.itemId, left: freeFor(u), opened: u.left < u.nominal - 1e-6 })), rules.minRemnant);
    const serial = new Map(units.map((u) => [u.id, u.serial]));
    return { plan: { ...plan, drums: plan.drums.map((d) => ({ ...d, serial: serial.get(d.drumId) ?? d.drumId })) }, lengths: Object.fromEntries(todo.map((c) => [c.tag as string, n(c.cut_length)])), ids: Object.fromEntries(todo.map((c) => [c.tag as string, fromBin(c.id)])), noSize: cables.filter((c) => !c.item_id).map((c) => c.tag as string), cut: cables.filter((c) => c.state !== 'planned').map((c) => c.tag as string) };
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
}
