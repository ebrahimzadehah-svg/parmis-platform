/* Work fronts WF-1a (docs/research/rnd/WORK-FRONTS.md; WORK-FRONTS-WF1-UI.md): the technical office's work packages,
   their crews, scope cells and readiness. A package only plans: progress and money still come from the measurement.
   - Scope: a cell (work item × part × place or tag) is held by one released or in-progress package at a time, in the
     database (claim_key unique, UW-03/UW-10).
   - Readiness: constraints with a source; a sourceless one starts manual-unconfirmed, never green (UW-16). Release only
     when every mandatory one is met, or at risk with a reason and a second person; always-blocking ones never (UW-11).
   - A red constraint suspends a released package; it resumes by itself when all is green again, unless it went at risk
     (UW-12). Rules: @pax/domain work-fronts.ts. Site's own tables only; site.service is read through its public methods. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { autoResume, crewCapacity, drawingsVerdict, holdPointsVerdict, predecessorsVerdict, type WfSourceVerdict, crewLoad, isMet, localDay, manualState, mustSuspend, packagePlans, packageReadiness, ppc, productivity, packageProductivity, learnNorm, proposePackages, readyBacklog, releaseIssue, RNC_REASONS, type RncReason, type WeeklyPlan, scopeCellKey, splitBlocked, type ScopeCell, type WfConstraint, type WfConstraintKind } from '@pax/domain';
import { hasEntitlement, systemContext, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { NumberingService } from '../../numbering/public-api';
import { EngineeringService } from '../../engineering/public-api';
import { PlatformService } from '../../platform/public-api';
import { PackagePlanRegistry, ProgressCellRegistry, ScheduleService } from '../../project-controls/public-api';
import { SiteService, type ReportPackage } from './site.service';

type Row = Record<string, any>;
const P = { view: 'site.workfront.view', plan: 'site.workfront.plan', risk: 'site.workfront.risk-approve' } as const;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
const conflict = (slug: string, title: string, issues: string[] = []) => new ProblemException(409, slug, title, {}, issues.map((m) => ({ path: 'package', message: m })));
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const KINDS: readonly WfConstraintKind[] = ['drawings', 'materials-list', 'materials', 'tools', 'scaffold', 'permit', 'predecessor', 'method', 'crew', 'other'];
/* the board's PPC: the last ended week, the average of the window, and the reasons (most frequent first) */
const ppcOf = (plans: WeeklyPlan[]) => { const r = ppc(plans); return { last: r.last, lastWeek: r.weeks.at(-1)?.weekStart ?? null, average: r.average, reasons: r.reasons.slice(0, 3) }; };
const isDup = (e: unknown) => (e as { code?: string })?.code === 'ER_DUP_ENTRY';

@Injectable()
export class WorkFrontsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(EngineeringService) private readonly engineering: EngineeringService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
    @Inject(PackagePlanRegistry) plans: PackagePlanRegistry,
    @Inject(ProgressCellRegistry) private readonly cellsReg: ProgressCellRegistry,
  ) {
    /* WF-1c: the weekly plan of project controls reads the packages as commitments (PPC on the package) through here */
    plans.register({ packagePlans: (db, p, le) => this.packagePlansOf(db, p, le) });
    /* WF-1: the daily report offers the cells of the released packages (a suspended one is shown, to warn) */
    site.packageCells = (db, p) => this.reportPackages(db, p);
  }
  private async reportPackages(db: Kysely<any>, projectId: string): Promise<ReportPackage[]> {
    const rows = await db.selectFrom('site_package_cells as c').innerJoin('site_work_packages as w', 'w.id', 'c.package_id')
      .select(['w.code', 'w.title', 'w.suspended', 'c.work_item_id', 'c.component_id', 'c.place_key', 'c.cell_key'])
      .where('w.project_id', '=', toBin(projectId)).where('w.status', 'in', ['released', 'in-progress']).orderBy('w.code').limit(20_000).execute() as Row[];
    const out = new Map<string, ReportPackage>();
    for (const r of rows) {
      const w = fromBin(r.work_item_id); const comp = r.component_id ? fromBin(r.component_id) : null;
      const k = `${r.code}|${w}|${comp ?? '-'}`;
      const g = out.get(k) ?? { code: r.code as string, title: r.title as string, suspended: Boolean(r.suspended), workItemId: w, componentId: comp, places: [] };
      g.places.push({ id: String(r.cell_key).split('|').slice(2).join('|'), code: r.place_key as string });
      out.set(k, g);
    }
    return [...out.values()];
  }
  /* §9.7: a package released for a week (released_at set, not cancelled) is that week's commitment */
  private async packagePlansOf(db: Kysely<any>, projectId: string, legalEntityId: string, weeks = 26): Promise<WeeklyPlan[]> {
    const T = await this.today(db, legalEntityId);
    const from = new Date(Date.parse(`${T}T00:00:00Z`) - weeks * 7 * 86_400_000).toISOString().slice(0, 10);
    const rows = await db.selectFrom('site_work_packages').select(['id', 'week_start', 'closed_at', 'closed_complete', 'miss_reason']).where('project_id', '=', toBin(projectId))
      .where('released_at', 'is not', null).where('status', '!=', 'cancelled').where('week_start', 'is not', null).where('week_start', '>=', from).limit(5000).execute() as Row[];
    return packagePlans(rows.map((r) => ({ id: fromBin(r.id), weekStart: day(r.week_start)!, closedOn: r.closed_at ? day(r.closed_at) : null, complete: Boolean(r.closed_complete), missReason: (RNC_REASONS as readonly string[]).includes(r.miss_reason) ? r.miss_reason as RncReason : null })), T);
  }
  /* WF-3e: the cables fill this: does a package carry cables kept by drum, and the verdict of its materials (§9.3) */
  materials: { applies: (db: Kysely<any>, packageId: string) => Promise<boolean>; verdict: (db: Kysely<any>, projectId: string, packageId: string) => Promise<WfSourceVerdict> } | null = null;
  /* WF-1b: which sources the company has (each module stays optional: without it the constraint is manual) */
  private async sources(ctx: RequestContext): Promise<{ eng: boolean; sched: boolean; qc: boolean; inv: boolean }> {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    /* quality's accepted cells come through project controls' registry, which quality fills (quality injects site) */
    return { eng: !!snap && hasEntitlement(snap, 'engineering'), sched: !!snap && hasEntitlement(snap, 'project-controls'), qc: !!snap && hasEntitlement(snap, 'quality') && !!this.cellsReg.quality, inv: !!snap && hasEntitlement(snap, 'inventory') && !!this.materials };
  }
  /* WF-1 quality: the package's cells against the hold points of the earlier parts of their works */
  private async holdVerdict(db: Kysely<any>, projectId: string, p: Row): Promise<WfSourceVerdict> {
    const rows = await this.cells(db, p.id);
    const detail: WfSourceVerdict['detail'] = [];
    for (const w of [...new Set(rows.map((r) => fromBin(r.work_item_id)))]) {
      const m = await this.site.measureOf(db, projectId, w);
      if (!m) continue;
      const acc = await this.cellsReg.quality!.acceptedCellsOf(db, projectId, w);
      const mine = rows.filter((r) => fromBin(r.work_item_id) === w).map((r) => ({ componentId: r.component_id ? fromBin(r.component_id) : null, placeId: String(r.cell_key).split('|').slice(2).join('|'), code: r.place_key as string }));
      detail.push(...holdPointsVerdict(mine, m.components, acc).detail);
    }
    return { state: detail.every((d) => d.ok) ? 'green' : 'red', detail };
  }
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw denied('Packages are planned by people'); return ctx.actor.userId; }
  private async scope(ctx: RequestContext, projectId: string) {
    const p = await this.company.getProject(ctx, projectId);
    const sc = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    const can = async (k: keyof typeof P) => (await this.authz.check(ctx, P[k], sc)).allowed;
    return { p, sc, can };
  }
  private async needRight(ctx: RequestContext, projectId: string, k: keyof typeof P) {
    const s = await this.scope(ctx, projectId);
    if (!(await s.can(k)) && !(k === 'view' && await s.can('plan'))) throw denied(`Needs ${P[k]}`);
    return s;
  }
  /* the project's day (localDay of its legal entity's country, like the ledger) */
  private async today(db: Kysely<any>, legalEntityId: string) {
    const le = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(legalEntityId)).executeTakeFirst() as Row | undefined;
    return localDay((le?.country ?? null) as string | null);
  }
  private async pkg(db: Kysely<any>, id: string, lock = false): Promise<Row> {
    let q = db.selectFrom('site_work_packages').selectAll().where('id', '=', toBin(id));
    if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    return r;
  }
  private async constraints(db: Kysely<any>, packageId: Buffer): Promise<Row[]> {
    return db.selectFrom('site_package_constraints').selectAll().where('package_id', '=', packageId).orderBy('created_at').execute() as Promise<Row[]>;
  }
  private asDomain(c: Row): WfConstraint { return { id: fromBin(c.id), kind: c.kind as WfConstraintKind, mandatory: Boolean(c.mandatory), green: c.state === 'green', state: c.state, alwaysBlocking: Boolean(c.always_blocking), leadDays: c.lead_days === null ? null : Number(c.lead_days), cells: json<string[] | null>(c.cells, null) }; }
  private async cells(db: Kysely<any>, packageId: Buffer): Promise<Row[]> {
    return db.selectFrom('site_package_cells').select(['id', 'work_item_id', 'component_id', 'place_key', 'cell_key', 'est_mh', 'active']).where('package_id', '=', packageId).execute() as Promise<Row[]>;
  }
  /* the cells hold their claim only while the package is released or in progress; a clash is the unique index refusing */
  private async claim(trx: Kysely<any>, p: Row, on: boolean) {
    try {
      await trx.updateTable('site_package_cells').set({ active: on }).where('package_id', '=', p.id).execute();
    } catch (e) {
      if (!isDup(e)) throw e;
      const mine = await trx.selectFrom('site_package_cells').select('cell_key').where('package_id', '=', p.id).execute() as Row[];
      const held = await trx.selectFrom('site_package_cells as c').innerJoin('site_work_packages as w', 'w.id', 'c.package_id').select(['c.cell_key', 'w.code']).where('c.project_id', '=', p.project_id).where('c.active', '=', true).where('c.cell_key', 'in', mine.map((x) => x.cell_key)).execute() as Row[];
      throw conflict('scope-taken', `Some cells are held by another released package: ${[...new Set(held.map((h) => h.code))].join(', ')}`, held.map((h) => `${h.code}:${h.cell_key}`));
    }
  }

  /* ---------------------------------------------------------------- crews */
  async saveCrew(ctx: RequestContext, projectId: string, id: string | null, b: { code: string; name: string; discipline?: string | null; foremanUserId?: string | null; members: number; weekHours?: number; availability?: number }) {
    const s = await this.needRight(ctx, projectId, 'plan');
    const me = this.me(ctx);
    if (!(b.members >= 1 && b.members <= 500)) throw invalid('members', 'range', 'From 1 to 500 members');
    if (b.availability !== undefined && !(b.availability > 0 && b.availability <= 1)) throw invalid('availability', 'range', 'Availability between 0 and 1');
    const db = this.db(ctx);
    const row = { code: b.code.trim().toUpperCase(), name: b.name.trim(), discipline: b.discipline?.trim() || null, foreman_user_id: b.foremanUserId ? toBin(b.foremanUserId) : null, members: b.members, week_hours: String(b.weekHours ?? 44), availability: String(b.availability ?? 0.85), updated_by: toBin(me) };
    try {
      if (id) { await db.updateTable('site_crews').set((eb) => ({ ...row, version: eb('version', '+', 1) })).where('id', '=', toBin(id)).where('project_id', '=', toBin(s.p.id)).execute(); return { id }; }
      const nid = uuidv7();
      await db.insertInto('site_crews').values({ id: toBin(nid), project_id: toBin(s.p.id), ...row, active: true, created_by: toBin(me) }).execute();
      return { id: nid };
    } catch (e) { if (isDup(e)) throw invalid('code', 'taken', 'Another crew of this project has this code'); throw e; }
  }

  /* ---------------------------------------------------------------- packages */
  async createPackage(ctx: RequestContext, projectId: string, b: { title: string; discipline?: string | null; crewId?: string | null; weekStart?: string | null; estMh?: number | null; areaLocationId?: string | null }, status: 'preparing' | 'draft' = 'preparing') {
    const s = await this.needRight(ctx, projectId, 'plan');
    const me = this.me(ctx);
    if ((b.title?.trim().length ?? 0) < 3) throw invalid('title', 'required', 'Name the package');
    return this.db(ctx).transaction().execute(async (trx) => {
      const id = uuidv7();
      const code = await this.numbering.next(trx, { documentType: 'site.work-package', scope: { projectId: s.p.id, operationalUnitId: null, legalEntityId: s.p.legalEntityId, orgUnitId: null }, date: await this.today(trx, s.p.legalEntityId), vars: {}, owner: { module: 'site', type: 'work-package', id },
        fallback: { scope: { type: 'project', id: s.p.id }, pattern: 'WF-{SEQ:4}', reset: 'never', calendar: 'persian', assignOn: 'submit' } });
      await trx.insertInto('site_work_packages').values({ id: toBin(id), project_id: toBin(s.p.id), code, title: b.title.trim(), discipline: b.discipline?.trim() || null, crew_id: b.crewId ? toBin(b.crewId) : null, week_start: b.weekStart || null, est_mh: b.estMh === null || b.estMh === undefined ? null : String(b.estMh), area_location_id: b.areaLocationId ? toBin(b.areaLocationId) : null, status, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'site.workfront.created', objectModule: 'site', objectType: 'work-package', objectId: id, changes: { code } });
      return { id, code };
    });
  }

  /* ---------------------------------------------------------------- WF-2: norms and the proposal */
  /* §7: man-hours per cell of a work and part, with the conditions' factor; a sample norm is shown as such */
  async norms(ctx: RequestContext, projectId: string) {
    const s = await this.needRight(ctx, projectId, 'view');
    const db = this.db(ctx);
    const rows = await db.selectFrom('site_norms').selectAll().where('project_id', '=', toBin(projectId)).execute() as Row[];
    const learned = await this.learned(db, projectId);
    return { items: rows.map((r) => ({ id: fromBin(r.id), workItemId: fromBin(r.work_item_id), componentId: r.component_id ? fromBin(r.component_id) : null, mhPerCell: n(r.mh_per_cell), factor: n(r.factor), sample: Boolean(r.sample), note: (r.note ?? null) as string | null,
      learned: learned.get(`${fromBin(r.work_item_id)}|${r.component_key as string}`) ?? null })), can: { plan: await s.can('plan') } };
  }
  /* WF-4e: the 3D model link: the viewer address with {ref} (https only, so a link never runs a script) and each tag's
     object identifier; a tag not of the project is refused by row */
  async modelLinks(ctx: RequestContext, projectId: string) {
    const s = await this.needRight(ctx, projectId, 'view');
    const db = this.db(ctx);
    const st = await db.selectFrom('site_model_settings').select('viewer_url').where('project_id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    const links = await db.selectFrom('site_model_links as l').innerJoin('site_tags as t', 't.id', 'l.tag_id').select(['t.tag', 'l.model_ref']).where('l.project_id', '=', toBin(projectId)).limit(50_000).execute() as Row[];
    return { viewerUrl: (st?.viewer_url ?? null) as string | null, links: Object.fromEntries(links.map((l) => [l.tag as string, l.model_ref as string])), can: { plan: await s.can('plan') } };
  }
  async saveModelLinks(ctx: RequestContext, projectId: string, b: { viewerUrl?: string | null; rows?: { tag: string; ref: string }[] }) {
    await this.needRight(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    if (b.viewerUrl !== undefined && b.viewerUrl !== null) {
      const u = b.viewerUrl.trim();
      if (!/^https:\/\/[^\s]+$/.test(u) || !u.includes('{ref}')) throw invalid('viewerUrl', 'viewer-url', 'An https address with {ref} where the object goes');
      const have = await db.selectFrom('site_model_settings').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
      if (have) await db.updateTable('site_model_settings').set((eb) => ({ viewer_url: u, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
      else await db.insertInto('site_model_settings').values({ id: toBin(uuidv7()), project_id: toBin(projectId), viewer_url: u, created_by: toBin(me), updated_by: toBin(me) }).execute();
    }
    let linked = 0;
    if (b.rows?.length) {
      const tags = new Map((await db.selectFrom('site_tags').select(['id', 'tag']).where('project_id', '=', toBin(projectId)).where('tag', 'in', b.rows.map((r) => r.tag.trim())).where('state', '!=', 'void').execute() as Row[]).map((t) => [t.tag as string, t.id as Buffer]));
      const unknown = b.rows.map((r, i) => ({ i, tag: r.tag.trim() })).filter((x) => !tags.has(x.tag));
      if (unknown.length) throw new ProblemException(422, 'unknown-tag', `${unknown.length} tag(s) are not of this project`, {}, unknown.slice(0, 100).map((x) => ({ path: `rows.${x.i}`, message: x.tag })));
      await db.transaction().execute(async (trx) => {
        for (const r of b.rows!) {
          const tagId = tags.get(r.tag.trim())!;
          const u = await trx.updateTable('site_model_links').set({ model_ref: r.ref.trim(), updated_by: toBin(me) }).where('project_id', '=', toBin(projectId)).where('tag_id', '=', tagId).executeTakeFirst();
          if (!Number(u.numUpdatedRows)) await trx.insertInto('site_model_links').values({ id: toBin(uuidv7()), project_id: toBin(projectId), tag_id: tagId, model_ref: r.ref.trim(), created_by: toBin(me), updated_by: toBin(me) }).execute();
          linked++;
        }
      });
    }
    await this.audit.record(db, ctx, { action: 'site.workfront.model-links', objectModule: 'site', objectType: 'project', objectId: projectId, projectId, changes: { viewerUrl: b.viewerUrl ?? undefined, linked } });
    return { linked };
  }
  /* WF-4e: per work and part, the man-hours a cell took in the project's closed packages (present hours ÷ cells done,
     outliers dropped): a proposal beside the norm (the earned cells come back from earned ÷ the norm used then) */
  private async learned(db: Kysely<any>, projectId: string) {
    const closed = await db.selectFrom('site_work_packages').selectAll().where('project_id', '=', toBin(projectId)).where('status', '=', 'closed').where('released_at', 'is not', null).orderBy('closed_at', 'desc').limit(200).execute() as Row[];
    const samples = new Map<string, { id: string; hours: number; cells: number }[]>();
    for (const p of closed) {
      const pr = await this.productivityOf(db, projectId, p, await this.cells(db, p.id), day(p.closed_at)!);
      for (const g of pr?.groups ?? []) if (g.mh > 0 && g.actual > 0) samples.set(g.key, [...(samples.get(g.key) ?? []), { id: p.code as string, hours: g.actual, cells: Math.round((g.earned / g.mh) * 100) / 100 }]);
    }
    return new Map([...samples].map(([k, v]) => [k, { ...learnNorm(v), packages: v.length }]));
  }
  async saveNorm(ctx: RequestContext, projectId: string, b: { workItemId: string; componentId?: string | null; mhPerCell: number; factor?: number; sample?: boolean; note?: string | null }) {
    await this.needRight(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const m = await this.site.measureOf(db, projectId, b.workItemId);
    if (!m) throw invalid('workItemId', 'unknown', 'A work of this project');
    if (b.componentId && !m.components.some((c) => c.id === b.componentId)) throw invalid('componentId', 'unknown', 'A part of this work');
    if (!(b.mhPerCell > 0) || (b.factor !== undefined && !(b.factor > 0))) throw invalid('mhPerCell', 'positive', 'Man-hours and factor are above zero');
    const key = b.componentId ?? '-';
    const cur = await db.selectFrom('site_norms').select('id').where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).where('component_key', '=', key).executeTakeFirst() as Row | undefined;
    const vals = { mh_per_cell: String(b.mhPerCell), factor: String(b.factor ?? 1), sample: !!b.sample, note: b.note?.trim() || null, updated_by: toBin(me) };
    const normId = cur ? fromBin(cur.id) : uuidv7();
    if (cur) await db.updateTable('site_norms').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
    else await db.insertInto('site_norms').values({ id: toBin(normId), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), component_id: b.componentId ? toBin(b.componentId) : null, component_key: key, ...vals, created_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.workfront.norm-saved', objectModule: 'site', objectType: 'norm', objectId: normId, changes: { workItemId: b.workItemId, componentId: b.componentId ?? null, mhPerCell: b.mhPerCell, factor: b.factor ?? 1, sample: !!b.sample } });
  }
  /* §3 / §9.1: the cells of a work and part not done and in no package, in place order, with their norm, natural group
     (the parent row or the tag's place) and, from quality, the hold point they wait for; packed to the crew's week and
     saved as draft packages for the technical office to accept (the week of each clean one follows the last) */
  async propose(ctx: RequestContext, projectId: string, b: { workItemId: string; componentId?: string | null; crewId: string; weekStart?: string | null }) {
    const s = await this.needRight(ctx, projectId, 'plan');
    const db = this.db(ctx);
    const m = await this.site.measureOf(db, projectId, b.workItemId);
    if (!m || m.trackedBy === 'quantity') throw invalid('workItemId', 'not-keyed', 'A work measured by place or tag');
    if (m.components.length && !m.components.some((c) => c.id === b.componentId)) throw invalid('componentId', 'required', 'Pick the part of the work');
    const comp = m.components.length ? b.componentId! : null;
    const crew = await db.selectFrom('site_crews').selectAll().where('id', '=', toBin(b.crewId)).where('project_id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    if (!crew) throw invalid('crewId', 'unknown', 'A crew of this project');
    const norm = await db.selectFrom('site_norms').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).where('component_key', '=', comp ?? '-').executeTakeFirst() as Row | undefined;
    if (!norm) throw new ProblemException(422, 'no-norm', 'Set the norm of this work and part first', {}, [{ path: 'norm', message: 'no-norm' }]);
    const mh = Math.round(n(norm.mh_per_cell) * n(norm.factor) * 1000) / 1000;
    const done = new Set((await this.site.doneCells(db, projectId, b.workItemId)).filter((d) => d.componentId === comp).map((d) => d.place));
    const taken = new Set((await db.selectFrom('site_package_cells as c').innerJoin('site_work_packages as w', 'w.id', 'c.package_id').select('c.cell_key').where('c.project_id', '=', toBin(projectId)).where('c.work_item_id', '=', toBin(b.workItemId)).where('w.status', 'not in', ['closed', 'cancelled']).execute() as Row[]).map((r) => r.cell_key as string));
    const left = m.places.filter((p) => !done.has(p.id) && !taken.has(scopeCellKey({ workItemId: b.workItemId, componentId: comp, key: p.id })));
    /* the natural group: a location's parent row, a tag's place */
    const groupOf = new Map<string, string>();
    if (left.length && left[0]!.kind === 'location') {
      const locs = await db.selectFrom('site_locations as l').leftJoin('site_locations as p', 'p.id', 'l.parent_id').select(['l.id', 'p.code as parent']).where('l.project_id', '=', toBin(projectId)).execute() as Row[];
      for (const l of locs) if (l.parent) groupOf.set(fromBin(l.id), l.parent as string);
    } else if (left.length) {
      const tags = await db.selectFrom('site_tags as t').innerJoin('site_locations as l', 'l.id', 't.location_id').select(['t.id', 'l.code']).where('t.work_item_id', '=', toBin(b.workItemId)).execute() as Row[];
      for (const t of tags) groupOf.set(fromBin(t.id), t.code as string);
    }
    /* from quality: the cells whose earlier hold point is not accepted wait for it */
    const waits = new Map<string, string>();
    if ((await this.sources(ctx)).qc && comp) {
      const acc = await this.cellsReg.quality!.acceptedCellsOf(db, projectId, b.workItemId);
      for (const d of holdPointsVerdict(left.map((p) => ({ componentId: comp, placeId: p.id, code: p.code })), m.components, acc).detail) if (!d.ok && d.reason) waits.set(d.key, d.reason);
    }
    const capacity = crewCapacity(Number(crew.members), n(crew.week_hours), n(crew.availability));
    const proposal = proposePackages(left.map((p) => ({ cell: { workItemId: b.workItemId, componentId: comp, key: p.code }, mh, group: groupOf.get(p.id) ?? null, blockedBy: waits.get(p.code) ?? null })), capacity).slice(0, 30);
    const part = m.components.find((c) => c.id === comp);
    const out: { id: string; code: string; cells: number; mh: number; blockedBy: string | null }[] = [];
    let week = b.weekStart ?? null;
    for (const [i, pp] of proposal.entries()) {
      const title = `${m.number}${part ? ` ${part.code}` : ''} · ${i + 1}/${proposal.length}${pp.blockedBy ? ` · ${pp.blockedBy}` : ''}`;
      const c = await this.createPackage(ctx, projectId, { title, discipline: (crew.discipline ?? null) as string | null, crewId: b.crewId, weekStart: pp.blockedBy ? null : week }, 'draft');
      await this.setScope(ctx, c.id, { cells: pp.cells.map((x) => ({ workItemId: x.workItemId, componentId: x.componentId, placeKey: x.key, estMh: mh })), expectedVersion: 1 });
      if (!pp.blockedBy && week) week = new Date(Date.parse(`${week}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
      out.push({ id: c.id, code: c.code, cells: pp.cells.length, mh: pp.mh, blockedBy: pp.blockedBy });
    }
    await this.audit.record(db, ctx, { action: 'site.workfront.proposed', objectModule: 'site', objectType: 'project', objectId: s.p.id, changes: { workItemId: b.workItemId, componentId: comp, packages: out.length, left: left.length } });
    return { packages: out, left: left.length, mhPerCell: mh, capacity, sample: Boolean(norm.sample) };
  }
  /* the technical office accepts a proposed package (draft → preparing) or discards it (cancelled, its cells freed) */
  async decideDraft(ctx: RequestContext, packageId: string, b: { accept: boolean; expectedVersion: number }) {
    const db = this.db(ctx);
    const p0 = await this.pkg(db, packageId);
    await this.needRight(ctx, fromBin(p0.project_id), 'plan');
    const me = this.me(ctx);
    return db.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      if (p.status !== 'draft') throw conflict('invalid-state', 'Only a proposed package is accepted or discarded', ['invalid-state']);
      await trx.updateTable('site_work_packages').set((eb) => ({ status: b.accept ? 'preparing' : 'cancelled', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: b.accept ? 'site.workfront.accepted' : 'site.workfront.discarded', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: {} });
      return { status: b.accept ? 'preparing' : 'cancelled' };
    });
  }

  /* the scope: cells of the project's works (by part and place or tag); only while preparing */
  async setScope(ctx: RequestContext, packageId: string, b: { cells: { workItemId: string; componentId?: string | null; placeKey: string; estMh?: number | null }[]; expectedVersion: number }) {
    const db0 = this.db(ctx);
    const p0 = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p0.project_id), 'plan');
    const me = this.me(ctx);
    if (!['draft', 'preparing'].includes(p0.status)) throw conflict('invalid-state', 'The scope changes only while the package is being prepared', ['invalid-state']);
    const items = new Set((await db0.selectFrom('site_work_items').select('id').where('project_id', '=', p0.project_id).execute() as Row[]).map((x) => fromBin(x.id)));
    const bad = b.cells.find((c) => !items.has(c.workItemId) || !c.placeKey?.trim());
    if (bad) throw invalid('cells', 'unknown-work', 'Each cell is a work of this project with a place or tag');
    /* DEF (ADR-093 "one key"): a work measured by place or tag keys its cells by the place's id, as the daily report's
       done cells do (doneCells); the code typed (C1, a tag) is kept to show. A code not of the work is refused. Works
       measured by quantity keep the text as typed (they plan only; measurement never closes them). */
    const placesOf = new Map<string, Map<string, { id: string; code: string }> | null>();
    for (const w of new Set(b.cells.map((c) => c.workItemId))) {
      const m = await this.site.measureOf(db0, fromBin(p0.project_id), w);
      placesOf.set(w, m && m.trackedBy !== 'quantity' ? new Map(m.places.flatMap((x) => [[x.code, x], [x.id, x]] as [string, { id: string; code: string }][])) : null);
    }
    const unknownPlaces = b.cells.filter((c) => { const m = placesOf.get(c.workItemId); return !!m && !m.has(c.placeKey.trim()); }).map((c) => c.placeKey.trim());
    if (unknownPlaces.length) throw new ProblemException(422, 'unknown-place', `${unknownPlaces.length} place(s) or tag(s) are not of the work`, {}, unknownPlaces.slice(0, 50).map((m) => ({ path: 'cells', message: m })));
    const uniq = new Map(b.cells.map((c) => {
      const hit = placesOf.get(c.workItemId)?.get(c.placeKey.trim());
      const cell: ScopeCell = { workItemId: c.workItemId, componentId: c.componentId ?? null, key: hit ? hit.id : c.placeKey.trim() };
      return [scopeCellKey(cell), { c, cell, shown: hit ? hit.code : c.placeKey.trim() }];
    }));
    return db0.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      await trx.deleteFrom('site_package_cells').where('package_id', '=', p.id).execute();
      for (const [key, { c, cell, shown }] of uniq) await trx.insertInto('site_package_cells').values({ id: toBin(uuidv7()), package_id: p.id, project_id: p.project_id, work_item_id: toBin(cell.workItemId), component_id: cell.componentId ? toBin(cell.componentId) : null, place_key: shown, cell_key: key, est_mh: c.estMh === null || c.estMh === undefined ? null : String(c.estMh), active: false }).execute();
      const est = [...uniq.values()].reduce((t, x) => t + (x.c.estMh ?? 0), 0);
      await trx.updateTable('site_work_packages').set((eb) => ({ est_mh: est > 0 ? String(est) : p.est_mh, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.workfront.scope-set', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { cells: uniq.size } });
      return { cells: uniq.size };
    }).then(async (r) => { await this.autoPredecessor(ctx, db0, p0, me); return r; });
  }
  /* WF-1b automation: works linked to schedule activities give the package its prior-work constraint by themselves, once */
  private async autoPredecessor(ctx: RequestContext, db: Kysely<any>, p: Row, me: string) {
    await this.autoHold(ctx, db, p, me);
    await this.autoMaterials(ctx, db, p, me);
    if (!(await this.sources(ctx)).sched) return;
    const linked = await db.selectFrom('site_package_cells as c').innerJoin('site_work_items as w', 'w.id', 'c.work_item_id').select('c.id').where('c.package_id', '=', p.id).where('w.activity_id', 'is not', null).limit(1).execute();
    const has = await db.selectFrom('site_package_constraints').select('id').where('package_id', '=', p.id).where('source', '=', 'sched').limit(1).execute();
    if (!linked.length || has.length) return;
    await db.insertInto('site_package_constraints').values({ id: toBin(uuidv7()), package_id: p.id, kind: 'predecessor', title: 'Prior work in the schedule', source: 'sched', source_ref: null, mandatory: true, always_blocking: false, state: 'red', confirmed: false, lead_days: null, valid_until: null, owner_user_id: null, cells: null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.workfront.constraint-added', objectModule: 'site', objectType: 'work-package', objectId: fromBin(p.id), changes: { kind: 'predecessor', source: 'sched', auto: true } });
    await this.evaluate(ctx, fromBin(p.project_id), [fromBin(p.id)]);
  }

  /* WF-3e automation (inventory): a scope with cables kept by drum gets "materials" read from the shortage, once */
  private async autoMaterials(ctx: RequestContext, db: Kysely<any>, p: Row, me: string) {
    if (!(await this.sources(ctx)).inv || !(await this.materials!.applies(db, fromBin(p.id)))) return;
    const has = await db.selectFrom('site_package_constraints').select('id').where('package_id', '=', p.id).where('source', '=', 'inv').limit(1).execute();
    if (has.length) return;
    await db.insertInto('site_package_constraints').values({ id: toBin(uuidv7()), package_id: p.id, kind: 'materials', title: 'Cable on drums for the package', source: 'inv', source_ref: null, mandatory: true, always_blocking: false, state: 'red', confirmed: false, lead_days: null, valid_until: null, owner_user_id: null, cells: null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.workfront.constraint-added', objectModule: 'site', objectType: 'work-package', objectId: fromBin(p.id), changes: { kind: 'materials', source: 'inv', auto: true } });
    await this.evaluate(ctx, fromBin(p.project_id), [fromBin(p.id)]);
  }
  /* WF-1 automation (quality): a scope with a part after a hold point of its work gets "hold points accepted", once */
  private async autoHold(ctx: RequestContext, db: Kysely<any>, p: Row, me: string) {
    if (!(await this.sources(ctx)).qc) return;
    const has = await db.selectFrom('site_package_constraints').select('id').where('package_id', '=', p.id).where('source', '=', 'qc').limit(1).execute();
    if (has.length) return;
    const rows = await this.cells(db, p.id);
    let after = false;
    for (const w of [...new Set(rows.map((r) => fromBin(r.work_item_id)))]) {
      const m = await this.site.measureOf(db, fromBin(p.project_id), w);
      if (!m) continue;
      const used = new Set(rows.filter((r) => fromBin(r.work_item_id) === w && r.component_id).map((r) => fromBin(r.component_id)));
      if (m.components.some((c, i) => used.has(c.id) && m.components.slice(0, i).some((x) => x.holdPoint))) { after = true; break; }
    }
    if (!after) return;
    await db.insertInto('site_package_constraints').values({ id: toBin(uuidv7()), package_id: p.id, kind: 'predecessor', title: 'Hold points of the earlier parts accepted', source: 'qc', source_ref: null, mandatory: true, always_blocking: false, state: 'red', confirmed: false, lead_days: null, valid_until: null, owner_user_id: null, cells: null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.workfront.constraint-added', objectModule: 'site', objectType: 'work-package', objectId: fromBin(p.id), changes: { kind: 'predecessor', source: 'qc', auto: true } });
    await this.evaluate(ctx, fromBin(p.project_id), [fromBin(p.id)]);
  }

  /* ---------------------------------------------------------------- readiness */
  async addConstraint(ctx: RequestContext, packageId: string, b: { kind: WfConstraintKind; title: string; mandatory?: boolean; alwaysBlocking?: boolean; leadDays?: number | null; validUntil?: string | null; ownerUserId?: string | null; cells?: string[] | null; source?: 'manual' | 'eng' | 'sched' | 'qc'; documents?: string[] | null }) {
    const db0 = this.db(ctx);
    const p = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p.project_id), 'plan');
    const me = this.me(ctx);
    if (!KINDS.includes(b.kind)) throw invalid('kind', 'unknown', 'A known kind of constraint');
    if ((b.title?.trim().length ?? 0) < 3) throw invalid('title', 'required', 'Say what must be ready');
    /* WF-1b: drawings read from engineering by their numbers, predecessors from the schedule through the package's works */
    const source = b.source ?? 'manual';
    if (source !== 'manual') {
      const has = await this.sources(ctx);
      if (source === 'eng' && (b.kind !== 'drawings' || !has.eng)) throw invalid('source', 'unavailable', 'Drawings are read from engineering when the company has it');
      if (source === 'sched' && (b.kind !== 'predecessor' || !has.sched)) throw invalid('source', 'unavailable', 'Prior work is read from the schedule when the company has it');
      if (source === 'qc' && (b.kind !== 'predecessor' || !has.qc)) throw invalid('source', 'unavailable', 'Hold points are read from quality when the company has it');
      if (source === 'eng' && !(b.documents ?? []).some((x) => x.trim())) throw invalid('documents', 'required', 'Name the drawings by their numbers');
    }
    const id = uuidv7();
    /* UW-16: no source behind it yet: manual and unconfirmed, never green; a sourced one is judged at once below */
    await db0.insertInto('site_package_constraints').values({ id: toBin(id), package_id: p.id, kind: b.kind, title: b.title.trim(), source, source_ref: source === 'eng' ? JSON.stringify([...new Set(b.documents!.map((x) => x.trim()).filter(Boolean))]) : null, mandatory: b.mandatory !== false, always_blocking: !!b.alwaysBlocking, state: source === 'manual' ? 'manual-unconfirmed' : 'red', confirmed: false, lead_days: b.leadDays ?? null, valid_until: b.validUntil || null, owner_user_id: b.ownerUserId ? toBin(b.ownerUserId) : null, cells: b.cells?.length ? JSON.stringify(b.cells) : null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db0, ctx, { action: 'site.workfront.constraint-added', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { kind: b.kind, title: b.title.trim() } });
    await this.evaluate(ctx, fromBin(p.project_id), [packageId]);
    return { id };
  }
  /* a manual constraint confirmed with its evidence (reference, note, valid until), or set not applicable with a reason */
  async confirmConstraint(ctx: RequestContext, constraintId: string, b: { confirmed: boolean; reference?: string | null; note?: string | null; validUntil?: string | null; notApplicable?: boolean; naReason?: string | null; expectedVersion: number }) {
    const db0 = this.db(ctx);
    const c = await db0.selectFrom('site_package_constraints').selectAll().where('id', '=', toBin(constraintId)).executeTakeFirst() as Row | undefined;
    if (!c) throw notFound();
    const p = await this.pkg(db0, fromBin(c.package_id));
    const s = await this.needRight(ctx, fromBin(p.project_id), 'plan');
    const me = this.me(ctx);
    /* a sourced constraint is what its source says; only setting it not applicable (with a reason) is a person's call */
    if (c.source !== 'manual' && !b.notApplicable) throw conflict('from-source', 'This constraint follows its source; it is not confirmed by hand', ['from-source']);
    if (b.confirmed && (b.reference?.trim().length ?? 0) < 2 && !b.notApplicable) throw invalid('reference', 'required', 'Confirm with its evidence: a reference (permit, tag, document)');
    if (b.notApplicable && (b.naReason?.trim().length ?? 0) < 10) throw invalid('naReason', 'required', 'Say why it does not apply (at least 10 characters)');
    const T = await this.today(db0, s.p.legalEntityId);
    const state = manualState({ confirmed: b.confirmed, validUntil: b.validUntil ?? null, notApplicable: b.notApplicable }, T);
    const u = await db0.updateTable('site_package_constraints').set((eb) => ({ confirmed: b.confirmed, state, evidence: JSON.stringify({ reference: b.reference?.trim() || null, note: b.note?.trim() || null, by: me, at: new Date().toISOString() }), valid_until: b.validUntil || null, na_reason: b.notApplicable ? b.naReason!.trim() : null, last_eval_at: new Date(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', c.id).where('version', '=', b.expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
    await this.audit.record(db0, ctx, { action: 'site.workfront.constraint-confirmed', objectModule: 'site', objectType: 'work-package', objectId: fromBin(p.id), changes: { constraint: constraintId, state, reference: b.reference ?? null } });
    await this.evaluate(ctx, fromBin(p.project_id), [fromBin(p.id)]);
    return { state };
  }

  /* the readiness engine (§4.2): manual validity expiry, then suspension (E4) or automatic resumption (UW-12) */
  async evaluate(ctx: RequestContext, projectId: string, only?: string[]) {
    const pr = await this.company.getProject(ctx, projectId);
    return this.evaluateIn(ctx, projectId, pr.legalEntityId, only);
  }
  /* every company, every hour (cron): suspension and resumption do not wait for someone to open the board (E4, UW-12) */
  async evaluateAll(deadline: number): Promise<number> {
    let n = 0;
    for (const tenantId of await this.company.companiesSetUp()) {
      if (Date.now() > deadline) break;
      const ctx = systemContext(`work-fronts:${Date.now()}`, 'cron:work-fronts-readiness', tenantId);
      try {
        const db = this.database.tenant(ctx);
        const projects = await db.selectFrom('site_work_packages as w').innerJoin('core_projects as p', 'p.id', 'w.project_id').select(['w.project_id', 'p.legal_entity_id']).distinct().where('w.status', 'in', ['preparing', 'risk-pending', 'released', 'in-progress']).execute() as Row[];
        for (const x of projects) { if (Date.now() > deadline) break; n += (await this.evaluateIn(ctx, fromBin(x.project_id), fromBin(x.legal_entity_id))).evaluated; }
      } catch { /* the next hour */ }
    }
    return n;
  }
  /* WF-1b: the state of a sourced constraint now; the facts are read once per project (no permission check: the
     public readers of engineering and the schedule leave it to the caller, who planned or is the system) */
  private async sourceVerdict(ctx: RequestContext, db: Kysely<any>, projectId: string, p: Row, c: Row, memo: { eng?: Promise<{ number: string; usable: boolean; reason: string | null }[]>; acts?: Promise<{ id: string; code: string; ready: boolean; blockedBy: string[] }[]>; has?: Promise<{ eng: boolean; sched: boolean; qc: boolean; inv: boolean }> }): Promise<WfSourceVerdict> {
    memo.has ??= this.sources(ctx);
    const has = await memo.has;
    if (c.source === 'eng') {
      if (!has.eng) return { state: 'red', detail: [{ key: '-', ok: false, reason: 'source-off' }] };
      memo.eng ??= this.engineering.constructionSet(db, projectId);
      return drawingsVerdict(json<string[]>(c.source_ref, []), await memo.eng);
    }
    if (c.source === 'qc') {
      if (!has.qc) return { state: 'red', detail: [{ key: '-', ok: false, reason: 'source-off' }] };
      return this.holdVerdict(db, projectId, p);
    }
    if (c.source === 'inv') {
      if (!has.inv) return { state: 'red', detail: [{ key: '-', ok: false, reason: 'source-off' }] };
      return this.materials!.verdict(db, projectId, fromBin(p.id));
    }
    if (!has.sched) return { state: 'red', detail: [{ key: '-', ok: false, reason: 'source-off' }] };
    memo.acts ??= this.schedule.siteActivities(ctx, projectId);
    const ids = await db.selectFrom('site_package_cells as c').innerJoin('site_work_items as w', 'w.id', 'c.work_item_id').select('w.activity_id').distinct().where('c.package_id', '=', p.id).where('w.activity_id', 'is not', null).execute() as Row[];
    return predecessorsVerdict(ids.map((x) => fromBin(x.activity_id)), await memo.acts);
  }
  private async evaluateIn(ctx: RequestContext, projectId: string, legalEntityId: string, only?: string[]) {
    const db = this.db(ctx);
    const T = await this.today(db, legalEntityId);
    const memo = {};
    let q = db.selectFrom('site_work_packages').selectAll().where('project_id', '=', toBin(projectId)).where('status', 'in', ['preparing', 'risk-pending', 'released', 'in-progress']);
    if (only?.length) q = q.where('id', 'in', only.map(toBin));
    const ps = await q.execute() as Row[];
    let suspended = 0; let resumed = 0;
    for (const p of ps) {
      const cs = await this.constraints(db, p.id);
      for (const c of cs) {
        if (c.state === 'not-applicable') continue;
        if (c.source !== 'manual') {
          const v = await this.sourceVerdict(ctx, db, projectId, p, c, memo);
          const ev = JSON.stringify({ detail: v.detail });
          if (v.state !== c.state || ev !== JSON.stringify(json<unknown>(c.evidence, null))) await db.updateTable('site_package_constraints').set({ state: v.state, evidence: ev, last_eval_at: new Date() }).where('id', '=', c.id).execute();
          c.state = v.state; c.evidence = ev;
          continue;
        }
        const st = manualState({ confirmed: Boolean(c.confirmed), validUntil: day(c.valid_until) }, T);
        if (st !== c.state) await db.updateTable('site_package_constraints').set({ state: st, last_eval_at: new Date() }).where('id', '=', c.id).execute();
        c.state = st;
      }
      const dom = cs.map((c) => this.asDomain(c));
      if (!p.suspended && mustSuspend(p.status, dom)) {
        const red = cs.find((c) => Boolean(c.mandatory) && !isMet(this.asDomain(c)))!;
        await db.updateTable('site_work_packages').set((eb) => ({ suspended: true, suspended_cause: 'auto', suspended_reason: `${red.title}: ${red.state}`.slice(0, 500), suspended_at: new Date(), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
        await this.audit.record(db, ctx, { action: 'site.workfront.suspended', objectModule: 'site', objectType: 'work-package', objectId: fromBin(p.id), changes: { cause: 'auto', constraint: red.title } });
        suspended += 1;
      } else if (autoResume({ suspended: Boolean(p.suspended), cause: (p.suspended_cause ?? null) as 'auto' | 'manual' | null, atRisk: Boolean(p.at_risk), constraints: dom })) {
        await db.updateTable('site_work_packages').set((eb) => ({ suspended: false, suspended_cause: null, suspended_reason: null, suspended_at: null, version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
        await this.audit.record(db, ctx, { action: 'site.workfront.resumed', objectModule: 'site', objectType: 'work-package', objectId: fromBin(p.id), changes: { cause: 'auto' } });
        resumed += 1;
      }
    }
    return { evaluated: ps.length, suspended, resumed };
  }

  /* ---------------------------------------------------------------- release */
  async release(ctx: RequestContext, packageId: string, expectedVersion: number) {
    const db0 = this.db(ctx);
    const p0 = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p0.project_id), 'plan');
    const me = this.me(ctx);
    await this.evaluate(ctx, fromBin(p0.project_id), [packageId]);
    return db0.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      if (p.status !== 'preparing') throw conflict('invalid-state', 'Only a package being prepared is released', ['invalid-state']);
      if (!(await this.cells(trx, p.id)).length) throw conflict('no-scope', 'Give the package its scope first', ['no-scope']);
      const issue = releaseIssue({ constraints: (await this.constraints(trx, p.id)).map((c) => this.asDomain(c)), actor: me });
      if (issue) throw conflict(issue === 'blocked' ? 'not-ready' : issue, 'A mandatory constraint is not met: split the package or release it at risk', [issue]);
      await this.claim(trx, p, true);
      await trx.updateTable('site_work_packages').set((eb) => ({ status: 'released', released_by: toBin(me), released_at: new Date(), rev: eb('rev', '+', 1), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.workfront.released', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { rev: Number(p.rev) + 1 } });
      return { status: 'released' };
    });
  }
  /* at risk (decision 1): the open constraints accepted with a reason; a second person decides (risk-pending) */
  async requestRisk(ctx: RequestContext, packageId: string, b: { reason: string; expectedVersion: number }) {
    const db0 = this.db(ctx);
    const p0 = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p0.project_id), 'plan');
    const me = this.me(ctx);
    return db0.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      if (p.status !== 'preparing') throw conflict('invalid-state', 'Only a package being prepared is released at risk', ['invalid-state']);
      const issue = releaseIssue({ constraints: (await this.constraints(trx, p.id)).map((c) => this.asDomain(c)), atRisk: { reason: b.reason, approver: '__pending__' }, actor: me });
      if (issue === 'always-blocking') throw conflict('always-blocking', 'An expired or missing permit, or a drawing coded 3 or 4, is never released, not even at risk', ['always-blocking']);
      if (issue === 'reason') throw invalid('reason', 'required', 'Give the reason for the risk (at least 20 characters)');
      await trx.updateTable('site_work_packages').set((eb) => ({ status: 'risk-pending', risk_reason: b.reason.trim(), risk_requested_by: toBin(me), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.workfront.risk-requested', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { reason: b.reason.trim() } });
      return { status: 'risk-pending' };
    });
  }
  async decideRisk(ctx: RequestContext, packageId: string, b: { approve: boolean; reason?: string | null; expectedVersion: number }) {
    const db0 = this.db(ctx);
    const p0 = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p0.project_id), 'risk');
    const me = this.me(ctx);
    return db0.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      if (p.status !== 'risk-pending') throw conflict('invalid-state', 'No risk is waiting on this package', ['invalid-state']);
      /* UW-11: who asked does not decide */
      if (p.risk_requested_by && fromBin(p.risk_requested_by) === me) throw denied('Who asked for the risk does not decide it');
      if (!b.approve) {
        if ((b.reason?.trim().length ?? 0) < 10) throw invalid('reason', 'required', 'Say why the risk is refused');
        await trx.updateTable('site_work_packages').set((eb) => ({ status: 'preparing', risk_reason: null, risk_requested_by: null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
        await this.audit.record(trx, ctx, { action: 'site.workfront.risk-refused', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { reason: b.reason!.trim() } });
        return { status: 'preparing' };
      }
      const cs = (await this.constraints(trx, p.id)).map((c) => this.asDomain(c));
      if (cs.some((c) => c.mandatory && !isMet(c) && c.alwaysBlocking)) throw conflict('always-blocking', 'An always-blocking constraint turned red meanwhile', ['always-blocking']);
      await this.claim(trx, p, true);
      await trx.updateTable('site_work_packages').set((eb) => ({ status: 'released', at_risk: true, risk_approved_by: toBin(me), released_by: toBin(me), released_at: new Date(), rev: eb('rev', '+', 1), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.workfront.released-at-risk', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { approvedBy: me } });
      return { status: 'released' };
    });
  }
  /* the technical office resumes a package suspended by hand or released at risk, once all is green (UW-12) */
  async resume(ctx: RequestContext, packageId: string, expectedVersion: number) {
    const db0 = this.db(ctx);
    const p = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p.project_id), 'plan');
    const me = this.me(ctx);
    if (!p.suspended) throw conflict('invalid-state', 'The package is not suspended', ['invalid-state']);
    const cs = (await this.constraints(db0, p.id)).map((c) => this.asDomain(c));
    if (cs.some((c) => c.mandatory && !isMet(c))) throw conflict('not-ready', 'A mandatory constraint is still not met', ['not-ready']);
    const u = await db0.updateTable('site_work_packages').set((eb) => ({ suspended: false, suspended_cause: null, suspended_reason: null, suspended_at: null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).where('version', '=', expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw conflict('version-conflict', 'Changed meanwhile; reload');
    await this.audit.record(db0, ctx, { action: 'site.workfront.resumed', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { cause: 'manual' } });
    return { status: p.status };
  }

  /* ---------------------------------------------------------------- move, split, close */
  /* a package moved to a crew and a week; a crew-week above 120% needs its reason (UW-17); a released one gets a new revision (UW-13) */
  async move(ctx: RequestContext, packageId: string, b: { crewId: string | null; weekStart: string | null; overCapacityReason?: string | null; expectedVersion: number }) {
    const db0 = this.db(ctx);
    const p0 = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p0.project_id), 'plan');
    const me = this.me(ctx);
    return db0.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      if (['closed', 'cancelled'].includes(p.status)) throw conflict('invalid-state', 'A closed package does not move', ['invalid-state']);
      let load = null as null | { percent: number | null; band: string | null };
      if (b.crewId && b.weekStart) {
        const crew = await trx.selectFrom('site_crews').selectAll().where('id', '=', toBin(b.crewId)).where('project_id', '=', p.project_id).executeTakeFirst() as Row | undefined;
        if (!crew) throw invalid('crewId', 'unknown', 'A crew of this project');
        const others = await trx.selectFrom('site_work_packages').select('est_mh').where('crew_id', '=', crew.id).where('week_start', '=', b.weekStart).where('id', '!=', p.id).where('status', 'not in', ['closed', 'cancelled']).execute() as Row[];
        load = crewLoad([...others.map((o) => n(o.est_mh)), n(p.est_mh)], crewCapacity(Number(crew.members), n(crew.week_hours), n(crew.availability)));
        if (load.band === 'red' && (b.overCapacityReason?.trim().length ?? 0) < 10) throw conflict('over-capacity', `The crew's week would be at ${load.percent}%: above 120% needs a reason`, ['over-capacity']);
      }
      const held = ['released', 'in-progress'].includes(p.status);
      await trx.updateTable('site_work_packages').set((eb) => ({ crew_id: b.crewId ? toBin(b.crewId) : null, week_start: b.weekStart || null, over_capacity_reason: load?.band === 'red' ? b.overCapacityReason!.trim() : null, ...(held ? { rev: eb('rev', '+', 1) } : {}), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await this.audit.record(trx, ctx, { action: 'site.workfront.moved', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { crew: b.crewId, week: b.weekStart, load: load?.percent ?? null, reason: b.overCapacityReason ?? null } });
      return { load };
    });
  }
  /* §4.2 / §9.7: the cells a red constraint names go to a new package being prepared (-B), with that constraint */
  async split(ctx: RequestContext, packageId: string, expectedVersion: number) {
    const db0 = this.db(ctx);
    const p0 = await this.pkg(db0, packageId);
    const s = await this.needRight(ctx, fromBin(p0.project_id), 'plan');
    const me = this.me(ctx);
    return db0.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      if (p.status !== 'preparing') throw conflict('invalid-state', 'Only a package being prepared is split', ['invalid-state']);
      const cs = await this.constraints(trx, p.id);
      const rows = await this.cells(trx, p.id);
      const cells: ScopeCell[] = rows.map((r) => ({ workItemId: fromBin(r.work_item_id), componentId: r.component_id ? fromBin(r.component_id) : null, key: String(r.cell_key).split('|').slice(2).join('|') }));
      const { free, blocked } = splitBlocked(cells, cs.map((c) => this.asDomain(c)));
      if (!blocked.length || !free.length) throw conflict('nothing-to-split', 'No red constraint names only some of the cells', ['nothing-to-split']);
      const id = uuidv7();
      const code = `${p.code}-B`.slice(0, 40);
      await trx.insertInto('site_work_packages').values({ id: toBin(id), project_id: p.project_id, code, title: `${p.title} (B)`.slice(0, 200), discipline: p.discipline, area_location_id: p.area_location_id, crew_id: p.crew_id, week_start: p.week_start, status: 'preparing', carried_from_id: p.id, created_by: toBin(me), updated_by: toBin(me) }).execute();
      const keys = new Set(blocked.map((c) => scopeCellKey(c)));
      const moving = rows.filter((r) => keys.has(r.cell_key));
      await trx.updateTable('site_package_cells').set({ package_id: toBin(id) }).where('id', 'in', moving.map((r) => r.id)).execute();
      for (const c of cs.filter((x) => Boolean(x.mandatory) && !isMet(this.asDomain(x)) && json<string[]>(x.cells, []).length)) {
        await trx.updateTable('site_package_constraints').set({ package_id: toBin(id) }).where('id', '=', c.id).execute();
      }
      const mh = (list: Row[]) => list.reduce((t, r) => t + n(r.est_mh), 0);
      await trx.updateTable('site_work_packages').set((eb) => ({ est_mh: String(mh(rows.filter((r) => !keys.has(r.cell_key)))), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      await trx.updateTable('site_work_packages').set({ est_mh: String(mh(moving)) }).where('id', '=', toBin(id)).execute();
      await this.audit.record(trx, ctx, { action: 'site.workfront.split', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { into: code, cells: moving.length, project: s.p.id } });
      return { id, code, kept: free.length, moved: blocked.length };
    });
  }
  /* close; with carry, the cells not done yet go to a new package being prepared for the next week, same crew (§5.4) */
  async close(ctx: RequestContext, packageId: string, b: { carry?: boolean; missReason?: RncReason | null; expectedVersion: number }) {
    const db0 = this.db(ctx);
    const p0 = await this.pkg(db0, packageId);
    await this.needRight(ctx, fromBin(p0.project_id), 'plan');
    const me = this.me(ctx);
    return db0.transaction().execute(async (trx) => {
      const p = await this.pkg(trx, packageId, true);
      if (Number(p.version) !== b.expectedVersion) throw conflict('version-conflict', 'Changed meanwhile; reload');
      if (!['released', 'in-progress'].includes(p.status)) throw conflict('invalid-state', 'Only a released package is closed', ['invalid-state']);
      const rows = await this.cells(trx, p.id);
      const projectId = fromBin(p.project_id);
      const done = new Set<string>();
      for (const w of [...new Set(rows.map((r) => fromBin(r.work_item_id)))]) for (const d of await this.site.doneCells(trx, projectId, w)) done.add(scopeCellKey({ workItemId: w, componentId: d.componentId, key: d.place }));
      const left = rows.filter((r) => !done.has(r.cell_key));
      /* §9.7: a package closed with work left gives the reason it was not done (PPC's Pareto) */
      if (left.length && !b.missReason) throw new ProblemException(422, 'reason-needed', 'Work is left: say why it was not done', {}, [{ path: 'missReason', message: `${left.length} cells left` }]);
      await this.claim(trx, p, false);
      await trx.updateTable('site_work_packages').set((eb) => ({ status: 'closed', closed_at: new Date(), closed_complete: left.length === 0, miss_reason: left.length ? b.missReason! : null, suspended: false, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      let carried: string | null = null;
      if (b.carry && left.length) {
        const id = uuidv7();
        const next = p.week_start ? new Date(Date.parse(`${day(p.week_start)}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10) : null;
        carried = `${p.code}-C`.slice(0, 40);
        await trx.insertInto('site_work_packages').values({ id: toBin(id), project_id: p.project_id, code: carried, title: `${p.title} (carried)`.slice(0, 200), discipline: p.discipline, area_location_id: p.area_location_id, crew_id: p.crew_id, week_start: next, status: 'preparing', carried_from_id: p.id, est_mh: String(left.reduce((t, r) => t + n(r.est_mh), 0)), created_by: toBin(me), updated_by: toBin(me) }).execute();
        for (const r of left) await trx.insertInto('site_package_cells').values({ id: toBin(uuidv7()), package_id: toBin(id), project_id: p.project_id, work_item_id: r.work_item_id, component_id: r.component_id, place_key: r.place_key, cell_key: r.cell_key, est_mh: r.est_mh, active: false }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'site.workfront.closed', objectModule: 'site', objectType: 'work-package', objectId: packageId, changes: { done: rows.length - left.length, left: left.length, carried, missReason: left.length ? b.missReason : null } });
      return { done: rows.length - left.length, left: left.length, carried, complete: left.length === 0 };
    });
  }

  /* ---------------------------------------------------------------- the board and the card */
  async board(ctx: RequestContext, projectId: string, q: { from: string; weeks: number }) {
    const s = await this.needRight(ctx, projectId, 'view');
    const db = this.db(ctx);
    const T = await this.today(db, s.p.legalEntityId);
    const to = new Date(Date.parse(`${q.from}T00:00:00Z`) + q.weeks * 7 * 86_400_000).toISOString().slice(0, 10);
    const crews = await db.selectFrom('site_crews').selectAll().where('project_id', '=', toBin(projectId)).where('active', '=', true).orderBy('code').execute() as Row[];
    const ps = await db.selectFrom('site_work_packages').selectAll().where('project_id', '=', toBin(projectId)).where('status', 'not in', ['closed', 'cancelled'])
      .where((eb) => eb.or([eb('week_start', 'is', null), eb.and([eb('week_start', '>=', q.from), eb('week_start', '<', to)])])).orderBy('code').limit(1000).execute() as Row[];
    const cons = ps.length ? await db.selectFrom('site_package_constraints').selectAll().where('package_id', 'in', ps.map((p) => p.id)).execute() as Row[] : [];
    const cellCount = ps.length ? await db.selectFrom('site_package_cells').select(['package_id']).select((eb) => eb.fn.countAll().as('n')).where('package_id', 'in', ps.map((p) => p.id)).groupBy('package_id').execute() as Row[] : [];
    const items = ps.map((p) => {
      const mine = cons.filter((c) => Buffer.compare(c.package_id, p.id) === 0);
      const r = packageReadiness(mine.map((c) => this.asDomain(c)), day(p.week_start) ?? T, T);
      return { ...this.view(p), cells: Number(cellCount.find((c) => Buffer.compare(c.package_id, p.id) === 0)?.n ?? 0), ready: r.ready, openConstraints: r.blocking.length, lateConstraints: r.late.length };
    });
    const capacity = crews.map((c) => ({ id: fromBin(c.id), capacity: crewCapacity(Number(c.members), n(c.week_hours), n(c.availability)) }));
    return {
      crews: crews.map((c) => ({ id: fromBin(c.id), code: c.code as string, name: c.name as string, discipline: (c.discipline ?? null) as string | null, members: Number(c.members), weekHours: n(c.week_hours), availability: n(c.availability), capacity: capacity.find((x) => x.id === fromBin(c.id))!.capacity, version: Number(c.version) })),
      packages: items,
      /* §4.3: weeks of ready work per discipline (ready or released packages ÷ the discipline's crews' weekly capacity) */
      backlog: [...new Set(crews.map((c) => (c.discipline ?? '') as string))].map((d) => ({ discipline: d || null, ...readyBacklog(items.filter((i) => (i.discipline ?? '') === d && (['released', 'in-progress'].includes(i.status) || (i.status === 'preparing' && i.ready))).map((i) => i.estMh ?? 0), crews.filter((c) => (c.discipline ?? '') === d).map((c) => capacity.find((x) => x.id === fromBin(c.id))!.capacity)) })),
      kpi: { ppc: ppcOf(await this.packagePlansOf(db, projectId, s.p.legalEntityId, 12)), atRisk: items.filter((i) => i.atRisk).length, suspended: items.filter((i) => i.suspended).length, lateConstraints: items.reduce((t, i) => t + i.lateConstraints, 0), riskPending: items.filter((i) => i.status === 'risk-pending').length },
      today: T, can: { plan: await s.can('plan'), risk: await s.can('risk') },
    };
  }
  private view(p: Row) {
    return { id: fromBin(p.id), projectId: fromBin(p.project_id), code: p.code as string, title: p.title as string, discipline: (p.discipline ?? null) as string | null, crewId: p.crew_id ? fromBin(p.crew_id) : null, weekStart: day(p.week_start), status: p.status as string, suspended: Boolean(p.suspended), suspendedReason: (p.suspended_reason ?? null) as string | null, atRisk: Boolean(p.at_risk), estMh: p.est_mh === null ? null : n(p.est_mh), rev: Number(p.rev), version: Number(p.version) };
  }
  async card(ctx: RequestContext, packageId: string) {
    const db = this.db(ctx);
    const p = await this.pkg(db, packageId);
    const s = await this.needRight(ctx, fromBin(p.project_id), 'view');
    const T = await this.today(db, s.p.legalEntityId);
    const cs = await this.constraints(db, p.id);
    const rd = packageReadiness(cs.map((c) => this.asDomain(c)), day(p.week_start) ?? T, T);
    const rows = await this.cells(db, p.id);
    return {
      package: { ...this.view(p), riskReason: (p.risk_reason ?? null) as string | null, riskRequestedBy: p.risk_requested_by ? fromBin(p.risk_requested_by) : null, carriedFrom: p.carried_from_id ? fromBin(p.carried_from_id) : null },
      cells: rows.map((r) => ({ id: fromBin(r.id), workItemId: fromBin(r.work_item_id), componentId: r.component_id ? fromBin(r.component_id) : null, placeKey: r.place_key as string, cellKey: r.cell_key as string, estMh: r.est_mh === null ? null : n(r.est_mh) })),
      constraints: cs.map((c) => { const row = rd.rows.find((x) => x.id === fromBin(c.id))!; return { id: fromBin(c.id), kind: c.kind as string, title: c.title as string, source: c.source as string, documents: json<string[] | null>(c.source_ref, null), mandatory: Boolean(c.mandatory), alwaysBlocking: Boolean(c.always_blocking), state: c.state as string, evidence: json<Record<string, unknown> | null>(c.evidence, null), validUntil: day(c.valid_until), due: row.due, late: row.late, version: Number(c.version) }; }),
      ready: rd.ready, today: T, can: { plan: await s.can('plan'), risk: await s.can('risk') }, sources: await this.sources(ctx),
      print: await this.printFacts(db, s.p, p, rows),
      productivity: await this.productivityOf(db, fromBin(p.project_id), p, rows, T),
    };
  }
  /* WF-2 §7 / §9.6: from the approved daily reports since the release: per work and part, each day's crew hours and
     cells done, the package's share, earned by the norm (or the cells' own estimate); E11 flags a day out of reason */
  private async productivityOf(db: Kysely<any>, projectId: string, p: Row, rows: Row[], today: string) {
    if (!p.released_at) return null;
    const from = day(p.released_at)!; const to = p.closed_at ? day(p.closed_at)! : today;
    const groups = new Map<string, { w: string; comp: string | null; places: Set<string>; est: number[] }>();
    for (const r of rows) {
      const w = fromBin(r.work_item_id); const comp = r.component_id ? fromBin(r.component_id) : null; const k = `${w}|${comp ?? '-'}`;
      const g = groups.get(k) ?? { w, comp, places: new Set<string>(), est: [] };
      g.places.add(String(r.cell_key).split('|').slice(2).join('|')); if (r.est_mh !== null) g.est.push(n(r.est_mh)); groups.set(k, g);
    }
    const all: ReturnType<typeof packageProductivity>[] = [];
    const byGroup: { key: string; mh: number; earned: number; actual: number }[] = [];
    for (const g of groups.values()) {
      const norm = await db.selectFrom('site_norms').select(['mh_per_cell', 'factor']).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(g.w)).where('component_key', '=', g.comp ?? '-').executeTakeFirst() as Row | undefined;
      const mh = norm ? n(norm.mh_per_cell) * n(norm.factor) : g.est.length ? g.est.reduce((t, x) => t + x, 0) / g.est.length : 0;
      if (!(mh > 0)) continue;
      let q = db.selectFrom('site_report_quantities').select(['report_id', 'report_date', 'tag_id', 'location_id']).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(g.w))
        .where('status', '=', 'approved').where('quantity', '>', 0).where('report_date', '>=', from).where('report_date', '<=', to);
      q = g.comp ? q.where('component_id', '=', toBin(g.comp)) : q.where('component_id', 'is', null);
      const qs = await q.execute() as Row[];
      const byReport = new Map<string, { date: string; places: Set<string> }>();
      for (const r of qs) { const id = fromBin(r.report_id); const e = byReport.get(id) ?? { date: day(r.report_date)!, places: new Set<string>() }; e.places.add(fromBin(r.tag_id ?? r.location_id)); byReport.set(id, e); }
      if (!byReport.size) continue;
      const reps = await db.selectFrom('site_daily_reports').select(['id', 'content']).where('id', 'in', [...byReport.keys()].map(toBin)).execute() as Row[];
      const days = reps.map((r) => {
        const e = byReport.get(fromBin(r.id))!;
        const lines = json<{ work: { workItemId?: string | null; componentId?: string | null; hours: number; people?: number | null; foreman?: string | null; helpers?: string[] | null }[] }>(r.content, { work: [] }).work
          .filter((l) => l.workItemId === g.w && (l.componentId ?? null) === g.comp);
        return { date: e.date, lines, cells: e.places.size, mine: [...e.places].filter((x) => g.places.has(x)).length };
      }).sort((a, b) => a.date.localeCompare(b.date));
      const res = packageProductivity(days, mh);
      all.push(res);
      byGroup.push({ key: `${g.w}|${g.comp ?? '-'}`, mh, earned: res.earned, actual: res.actual });
    }
    const earned = Math.round(all.reduce((t, x) => t + x.earned, 0) * 100) / 100; const actual = Math.round(all.reduce((t, x) => t + x.actual, 0) * 100) / 100;
    return { earned, actual, ...productivity(earned, actual), days: all.flatMap((x) => x.days).sort((a, b) => a.date.localeCompare(b.date)), groups: byGroup };
  }
  /* E15 (§10, the package card's "print"): what the printed work sheet names beside the card: the project and its legal
     entity (the letterhead), the crew, and each work of the scope by number, title and unit */
  private async printFacts(db: Kysely<any>, project: { code: string; name: string; legalEntityId: string }, p: Row, rows: Row[]) {
    const crew = p.crew_id ? await db.selectFrom('site_crews').select(['code', 'name', 'members']).where('id', '=', p.crew_id).executeTakeFirst() as Row | undefined : undefined;
    const ids = [...new Set(rows.map((r) => fromBin(r.work_item_id)))];
    const works = ids.length ? await db.selectFrom('site_work_items').select(['id', 'number', 'title', 'measure_unit']).where('id', 'in', ids.map(toBin)).execute() as Row[] : [];
    return {
      project: { code: project.code, name: project.name, legalEntityId: project.legalEntityId },
      crew: crew ? { code: crew.code as string, name: crew.name as string, members: Number(crew.members) } : null,
      works: works.map((w) => ({ id: fromBin(w.id), number: w.number as string, title: w.title as string, unit: w.measure_unit as string })).sort((a, b) => a.number.localeCompare(b.number)),
      releasedAt: p.released_at ? `${String(p.released_at instanceof Date ? p.released_at.toISOString() : p.released_at).replace(' ', 'T').replace(/Z?$/, 'Z')}` : null,
    };
  }
  /* WF-1b: the project's drawings with their construction verdict, to pick by number (engineering, when the company has it) */
  async documents(ctx: RequestContext, projectId: string) {
    await this.needRight(ctx, projectId, 'plan');
    if (!(await this.sources(ctx)).eng) return { items: [] };
    return { items: (await this.engineering.constructionSet(this.db(ctx), projectId)).map((d) => ({ number: d.number, title: d.title, discipline: d.discipline, usable: d.usable, reason: d.reason })) };
  }
}
