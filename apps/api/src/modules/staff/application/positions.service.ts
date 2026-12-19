/* Job architecture, J-0 (ADR-087): jobs and their versions, establishments, positions, and who holds which position
   when. The rules are the domain's (packages/domain assignments.ts); this service stores, checks rights and keeps the
   history. An approved assignment is never edited: ending or correcting it supersedes it with a new row, and a cost
   split changes only from a date on, so any past day can be rebuilt. Payroll and the other readers go through
   AssignmentReader (public-api) and keep no copy. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { asOf, between, checkAssignment, checkSplits, daysIncl, isDay, lifeOf, orgChart, reportsToLoop, type AssignmentKind, type CostSplit, type DatedAssignment, type Segment } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from '../../company-core/public-api';

type Row = Record<string, any>;
type L3 = { fa: string; en: string; fr: string };
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const P = { view: 'staff.position.view', manage: 'staff.position.manage' } as const;
const day = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : (typeof v === 'string' ? JSON.parse(v) : v) as T);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (title: string, issues: string[] = []) => new ProblemException(400, 'validation', title, {}, issues.map((m) => ({ path: 'assignment', message: m })));
const state = (title: string) => new ProblemException(409, 'invalid-state', title);
const bin = (id: string | null | undefined) => (id ? toBin(id) : null);
const today = () => new Date().toISOString().slice(0, 10);
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/* the classification of a job under each scheme a country uses (the Iranian job-classification plan's grade, the French
   collective agreement); a person's own step or coefficient is on their contract (hr) */
export interface Classification { 'ir-job-plan'?: { grade: number }; 'fr-ccn'?: { idcc: string; category: 'ouvrier' | 'etam' | 'cadre'; coefficient?: number | null; position?: string | null } }
export interface JobVersionInput { title: L3; family?: string | null; level?: string | null; classification?: Classification; validFrom: string; note?: string | null }
export interface PositionInput { code: string; jobId: string; legalEntityId: string; establishmentId?: string | null; orgUnitId?: string | null; operationalUnitId?: string | null; projectId?: string | null; costCenter?: string | null; headcount: number; validFrom: string; validTo?: string | null; reportsToId?: string | null }
export interface AssignmentInput { employeeId: string; positionId: string; kind: AssignmentKind; allocationPct: number; managerUserId?: string | null; validFrom: string; validTo?: string | null; reason?: string | null }
export interface SplitInput { validFrom: string; validTo?: string | null; costCenter?: string | null; projectId?: string | null; pct: number }

/* one segment of a period, as payroll and cost reporting read it */
export interface AssignmentSegment {
  assignmentId: string; employeeId: string; kind: AssignmentKind; allocationPct: number; managerUserId: string | null; from: string; to: string; days: number;
  position: { id: string; code: string; costCenter: string | null; orgUnitId: string | null; operationalUnitId: string | null; projectId: string | null };
  legalEntityId: string;
  establishment: { id: string; code: string; name: string; country: string; identifiers: Record<string, string> } | null;
  job: { id: string; code: string; versionNo: number; title: L3; family: string | null; level: string | null; classification: Classification };
  splits: { from: string; to: string; days: number; costCenter: string | null; projectId: string | null; pct: number }[];
}

const asg = (r: Row): DatedAssignment => ({ id: fromBin(r.id), employeeId: fromBin(r.employee_id), positionId: fromBin(r.position_id), kind: r.kind, allocationPct: Number(r.allocation_pct), validFrom: day(r.valid_from)!, validTo: day(r.valid_to), state: r.state });
const split = (r: Row): CostSplit & { id: string } => ({ id: fromBin(r.id), validFrom: day(r.valid_from)!, validTo: day(r.valid_to), costCenter: r.cost_center ?? null, projectId: r.project_id ? fromBin(r.project_id) : null, pct: Number(r.pct) });

@Injectable()
export class PositionService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw new ProblemException(403, 'permission-denied', 'A person does this'); return ctx.actor.userId; }
  private async can(ctx: RequestContext, p: string, legalEntityId: string | null = null) { return (await this.authz.check(ctx, p, legalEntityId ? { ...COMPANY, legalEntityId } : COMPANY)).allowed; }
  private async must(ctx: RequestContext, p: string, legalEntityId: string | null = null) { await this.authz.assert(ctx, p, legalEntityId ? { ...COMPANY, legalEntityId } : COMPANY); }

  /* ---------------------------------------------------------------- jobs */
  async jobs(ctx: RequestContext) {
    await this.must(ctx, P.view);
    const db = this.db(ctx);
    const [jobs, versions] = await Promise.all([db.selectFrom('stf_jobs').selectAll().orderBy('code').execute(), db.selectFrom('stf_job_versions').selectAll().orderBy('version_no').execute()]);
    return {
      items: jobs.map((j) => ({ id: fromBin(j.id), code: j.code as string, status: j.status as 'active' | 'retired', currentVersionNo: Number(j.current_version_no), version: Number(j.version),
        versions: versions.filter((v) => Buffer.compare(v.job_id, j.id) === 0).map((v) => this.jobVersionView(v)) })),
      can: { manage: await this.can(ctx, P.manage) },
    };
  }
  private jobVersionView(v: Row) {
    return { versionNo: Number(v.version_no), validFrom: day(v.valid_from)!, title: json<L3>(v.title, { fa: '', en: '', fr: '' }), family: v.family ?? null, level: v.level ?? null, classification: json<Classification>(v.classification, {}), note: v.note ?? null };
  }
  private checkJobVersion(b: JobVersionInput): void {
    if (!isDay(b.validFrom)) throw invalid('Give a valid start date');
    if (!b.title.fa.trim() && !b.title.en.trim() && !b.title.fr.trim()) throw invalid('Give the job a title');
    const g = b.classification?.['ir-job-plan']?.grade;
    if (g !== undefined && !(Number.isInteger(g) && g >= 1 && g <= 20)) throw invalid('The grade of the job-classification plan is 1 to 20');
    const fr = b.classification?.['fr-ccn'];
    if (fr && !/^\d{4}$/.test(fr.idcc)) throw invalid('The IDCC is four digits');
  }
  async createJob(ctx: RequestContext, b: { code: string } & JobVersionInput): Promise<{ id: string }> {
    await this.must(ctx, P.manage);
    this.checkJobVersion(b);
    const me = this.me(ctx); const id = uuidv7();
    await this.db(ctx).transaction().execute(async (trx) => {
      try { await trx.insertInto('stf_jobs').values({ id: toBin(id), code: b.code.trim(), status: 'active', current_version_no: 1, created_by: toBin(me), updated_by: toBin(me) }).execute(); }
      catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-code', 'Another job has this code'); throw e; }
      await this.insertJobVersion(trx, id, 1, b, me);
      await this.audit.record(trx, ctx, { action: 'staff.job.created', objectModule: 'staff', objectType: 'job', objectId: id, changes: { code: b.code, classification: b.classification ?? {} } });
    });
    return { id };
  }
  private async insertJobVersion(trx: Kysely<any>, jobId: string, no: number, b: JobVersionInput, me: string) {
    await trx.insertInto('stf_job_versions').values({ id: toBin(uuidv7()), job_id: toBin(jobId), version_no: no, valid_from: b.validFrom, title: JSON.stringify(b.title), family: b.family?.trim() || null, level: b.level?.trim() || null, classification: JSON.stringify(b.classification ?? {}), note: b.note?.trim() || null, created_by: toBin(me), updated_by: toBin(me) }).execute();
  }
  /* a job changes by a new version from a date; earlier versions stay, so a past month reads the job as it was */
  async newJobVersion(ctx: RequestContext, jobId: string, b: JobVersionInput & { expectedVersion: number }): Promise<{ versionNo: number }> {
    await this.must(ctx, P.manage);
    this.checkJobVersion(b);
    const me = this.me(ctx);
    return this.db(ctx).transaction().execute(async (trx) => {
      const j = await trx.selectFrom('stf_jobs').selectAll().where('id', '=', toBin(jobId)).forUpdate().executeTakeFirst();
      if (!j) throw notFound();
      if (Number(j.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The job was changed meanwhile; reload');
      const last = await trx.selectFrom('stf_job_versions').select('valid_from').where('job_id', '=', j.id).where('version_no', '=', j.current_version_no).executeTakeFirstOrThrow();
      if (b.validFrom <= day(last.valid_from)!) throw invalid('A new version starts after the current one');
      const no = Number(j.current_version_no) + 1;
      await this.insertJobVersion(trx, jobId, no, b, me);
      await trx.updateTable('stf_jobs').set((eb) => ({ current_version_no: no, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', j.id).execute();
      await this.audit.record(trx, ctx, { action: 'staff.job.versioned', objectModule: 'staff', objectType: 'job', objectId: jobId, changes: { versionNo: no, validFrom: b.validFrom, classification: b.classification ?? {} } });
      return { versionNo: no };
    });
  }

  /* ---------------------------------------------------------------- establishments */
  async establishments(ctx: RequestContext) {
    await this.must(ctx, P.view);
    const rows = await this.db(ctx).selectFrom('stf_establishments').selectAll().orderBy('code').execute();
    return { items: rows.map((r) => this.establishmentView(r)), can: { manage: await this.can(ctx, P.manage) } };
  }
  private establishmentView(r: Row) {
    return { id: fromBin(r.id), legalEntityId: fromBin(r.legal_entity_id), code: r.code as string, name: r.name as string, country: r.country as string, identifiers: json<Record<string, string>>(r.identifiers, {}), operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, status: r.status as 'active' | 'closed' };
  }
  async createEstablishment(ctx: RequestContext, b: { legalEntityId: string; code: string; name: string; identifiers?: Record<string, string>; operationalUnitId?: string | null }): Promise<{ id: string }> {
    await this.must(ctx, P.manage, b.legalEntityId);
    const db = this.db(ctx); const me = this.me(ctx);
    /* the law of the place is the legal entity's country (ADR-079) */
    const le = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(b.legalEntityId)).executeTakeFirst();
    if (!le) throw invalid('No such legal entity');
    const country = String(le.country ?? '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) throw invalid('The legal entity has no country');
    const ids = b.identifiers ?? {};
    if (country === 'FR' && ids.siret !== undefined && !/^\d{14}$/.test(ids.siret)) throw invalid('A SIRET is 14 digits');
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      try { await trx.insertInto('stf_establishments').values({ id: toBin(id), legal_entity_id: toBin(b.legalEntityId), code: b.code.trim(), name: b.name.trim(), country, identifiers: JSON.stringify(ids), operational_unit_id: bin(b.operationalUnitId), status: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute(); }
      catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-code', 'Another establishment has this code'); throw e; }
      await this.audit.record(trx, ctx, { action: 'staff.establishment.created', objectModule: 'staff', objectType: 'establishment', objectId: id, changes: { code: b.code, country } });
    });
    return { id };
  }

  /* ---------------------------------------------------------------- positions */
  async positions(ctx: RequestContext) {
    await this.must(ctx, P.view);
    const db = this.db(ctx);
    const rows = await db.selectFrom('stf_positions as p').innerJoin('stf_jobs as j', 'j.id', 'p.job_id').selectAll('p').select(['j.code as job_code']).orderBy('p.code').execute();
    const seats = await db.selectFrom('stf_assignments').selectAll().where('state', '=', 'approved').execute();
    /* F-078: what the position dialog chooses from */
    const [entities, projects] = await Promise.all([db.selectFrom('core_legal_entities').select(['id', 'name']).orderBy('name').execute() as Promise<Row[]>, db.selectFrom('core_projects').select(['id', 'code', 'name']).orderBy('code').execute() as Promise<Row[]>]);
    const d = today();
    return {
      items: rows.map((r) => ({ ...this.positionView(r), jobCode: r.job_code as string, occupied: asOf(seats.map(asg).filter((a) => a.positionId === fromBin(r.id) && a.kind !== 'acting'), d).length })),
      legalEntities: entities.map((e) => ({ id: fromBin(e.id), name: String(e.name) })), projects: projects.map((x) => ({ id: fromBin(x.id), code: String(x.code), name: String(x.name) })),
      can: { manage: await this.can(ctx, P.manage) },
    };
  }
  private positionView(r: Row) {
    return { id: fromBin(r.id), code: r.code as string, jobId: fromBin(r.job_id), legalEntityId: fromBin(r.legal_entity_id), establishmentId: r.establishment_id ? fromBin(r.establishment_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null,
      operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, projectId: r.project_id ? fromBin(r.project_id) : null, costCenter: r.cost_center ?? null, headcount: Number(r.headcount), validFrom: day(r.valid_from)!, validTo: day(r.valid_to), reportsToId: r.reports_to_id ? fromBin(r.reports_to_id) : null, version: Number(r.version) };
  }
  async createPosition(ctx: RequestContext, b: PositionInput): Promise<{ id: string }> {
    await this.must(ctx, P.manage, b.legalEntityId);
    if (!isDay(b.validFrom) || (b.validTo && (!isDay(b.validTo) || b.validTo < b.validFrom))) throw invalid('Give valid dates');
    if (!(Number.isInteger(b.headcount) && b.headcount >= 1 && b.headcount <= 10_000)) throw invalid('The headcount is a whole number from 1');
    const db = this.db(ctx); const me = this.me(ctx);
    const job = await db.selectFrom('stf_jobs').select(['id', 'status']).where('id', '=', toBin(b.jobId)).executeTakeFirst();
    if (!job || job.status !== 'active') throw invalid('Choose an active job');
    if (b.establishmentId) {
      const e = await db.selectFrom('stf_establishments').select(['legal_entity_id', 'status']).where('id', '=', toBin(b.establishmentId)).executeTakeFirst();
      if (!e || e.status !== 'active' || fromBin(e.legal_entity_id) !== b.legalEntityId) throw invalid('The establishment belongs to another legal entity');
    }
    if (b.reportsToId && !(await db.selectFrom('stf_positions').select('id').where('id', '=', toBin(b.reportsToId)).executeTakeFirst())) throw invalid('Choose a position of this company to report to');
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      try {
        await trx.insertInto('stf_positions').values({ id: toBin(id), code: b.code.trim(), job_id: toBin(b.jobId), legal_entity_id: toBin(b.legalEntityId), establishment_id: bin(b.establishmentId), org_unit_id: bin(b.orgUnitId), operational_unit_id: bin(b.operationalUnitId), project_id: bin(b.projectId),
          reports_to_id: bin(b.reportsToId), cost_center: b.costCenter?.trim() || null, headcount: b.headcount, valid_from: b.validFrom, valid_to: b.validTo || null, created_by: toBin(me), updated_by: toBin(me) }).execute();
      } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-code', 'Another position has this code'); throw e; }
      await this.audit.record(trx, ctx, { action: 'staff.position.created', objectModule: 'staff', objectType: 'position', objectId: id, changes: { code: b.code, job: b.jobId, headcount: b.headcount } });
    });
    return { id };
  }

  /* F-078: the position a position reports to; a superior that would close a loop is refused */
  async setReportsTo(ctx: RequestContext, id: string, reportsToId: string | null): Promise<void> {
    const db = this.db(ctx); const me = this.me(ctx);
    const pos = await db.selectFrom('stf_positions').select(['legal_entity_id', 'reports_to_id']).where('id', '=', toBin(id)).executeTakeFirst();
    if (!pos) throw notFound();
    await this.must(ctx, P.manage, fromBin(pos.legal_entity_id));
    await db.transaction().execute(async (trx) => {
      const all = (await trx.selectFrom('stf_positions').select(['id', 'reports_to_id']).forUpdate().execute() as Row[]).map((r) => ({ id: fromBin(r.id), reportsToId: r.reports_to_id ? fromBin(r.reports_to_id) : null }));
      if (reportsToId && !all.some((x) => x.id === reportsToId)) throw invalid('Choose a position of this company to report to');
      if (reportsToLoop(all, id, reportsToId)) throw new ProblemException(409, 'reports-to-loop', 'A position cannot report to itself or to one of its own subordinates');
      await trx.updateTable('stf_positions').set((eb) => ({ reports_to_id: bin(reportsToId), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', toBin(id)).execute();
      await this.audit.record(trx, ctx, { action: 'staff.position.reports-to', objectModule: 'staff', objectType: 'position', objectId: id, changes: { from: pos.reports_to_id ? fromBin(pos.reports_to_id) : null, to: reportsToId } });
    });
  }

  /* F-078: the organisation chart of a day, for the company or one project */
  async chart(ctx: RequestContext, q: { on?: string; projectId?: string | null }) {
    await this.must(ctx, P.view);
    const db = this.db(ctx);
    const on = q.on && isDay(q.on) ? q.on : today();
    const [rows, versions, seats, emps, projects] = await Promise.all([
      db.selectFrom('stf_positions').selectAll().execute() as Promise<Row[]>,
      db.selectFrom('stf_job_versions').select(['job_id', 'version_no', 'valid_from', 'title']).orderBy('valid_from').orderBy('version_no').execute() as Promise<Row[]>,
      db.selectFrom('stf_assignments').select(['position_id', 'employee_id', 'kind', 'valid_from', 'valid_to', 'state']).where('state', '=', 'approved').execute() as Promise<Row[]>,
      db.selectFrom('stf_employees').select(['id', 'full_name']).execute() as Promise<Row[]>,
      db.selectFrom('core_projects').select(['id', 'code', 'name']).orderBy('code').execute() as Promise<Row[]>,
    ]);
    /* the job's title as of the day (its latest version from on or before it, else its first) */
    const titleOf = (jobId: Buffer): L3 => {
      const vs = versions.filter((v) => Buffer.compare(v.job_id, jobId) === 0);
      const v = [...vs].reverse().find((x) => day(x.valid_from)! <= on) ?? vs[0];
      return json<L3>(v?.title, { fa: '', en: '', fr: '' });
    };
    const titles = new Map(rows.map((r) => [fromBin(r.id), titleOf(r.job_id)]));
    const name = new Map(emps.map((e) => [fromBin(e.id), String(e.full_name)]));
    const c = orgChart(
      rows.map((r) => ({ id: fromBin(r.id), code: String(r.code), title: '', reportsToId: r.reports_to_id ? fromBin(r.reports_to_id) : null, headcount: Number(r.headcount), validFrom: day(r.valid_from)!, validTo: day(r.valid_to), projectId: r.project_id ? fromBin(r.project_id) : null })),
      seats.map((a) => ({ positionId: fromBin(a.position_id), employeeId: fromBin(a.employee_id), name: name.get(fromBin(a.employee_id)) ?? '—', kind: a.kind, validFrom: day(a.valid_from)!, validTo: day(a.valid_to), state: String(a.state) })),
      on, q.projectId ?? null);
    return { on, projectId: q.projectId ?? null, roots: c.roots, totals: c.totals, titles: Object.fromEntries(titles), projects: projects.map((p) => ({ id: fromBin(p.id), code: String(p.code), name: String(p.name) })), can: { manage: await this.can(ctx, P.manage) } };
  }

  /* F-078: every assignment of the company, newest first, for the assignments page */
  async allAssignments(ctx: RequestContext, q: { state?: string | null }) {
    await this.must(ctx, P.view);
    const db = this.db(ctx);
    let query = db.selectFrom('stf_assignments as a').innerJoin('stf_positions as p', 'p.id', 'a.position_id').innerJoin('stf_employees as e', 'e.id', 'a.employee_id')
      .selectAll('a').select(['p.code as position_code', 'e.full_name']).orderBy('a.valid_from', 'desc').orderBy('a.created_at', 'desc').limit(1000);
    if (q.state) query = query.where('a.state', '=', q.state);
    const rows = await query.execute() as Row[];
    const d = today();
    return {
      items: rows.map((r) => ({ ...asg(r), positionCode: String(r.position_code), employeeName: String(r.full_name), reason: r.reason ?? null, life: lifeOf(asg(r), d), version: Number(r.version) })),
      can: { manage: await this.can(ctx, P.manage) },
    };
  }

  /* ---------------------------------------------------------------- assignments */
  /* one employee's assignments, every state, as the career timeline shows them */
  async assignmentsOf(ctx: RequestContext, employeeId: string) {
    await this.must(ctx, P.view);
    const db = this.db(ctx);
    const rows = await db.selectFrom('stf_assignments as a').innerJoin('stf_positions as p', 'p.id', 'a.position_id').selectAll('a').select(['p.code as position_code']).where('a.employee_id', '=', toBin(employeeId)).orderBy('a.valid_from').orderBy('a.created_at').execute();
    const splits = rows.length ? await db.selectFrom('stf_assignment_splits').selectAll().where('assignment_id', 'in', rows.map((r) => r.id)).orderBy('valid_from').execute() : [];
    const d = today();
    return {
      items: rows.map((r) => ({ ...asg(r), positionCode: r.position_code as string, managerUserId: r.manager_user_id ? fromBin(r.manager_user_id) : null, reason: r.reason ?? null, supersedesId: r.supersedes_id ? fromBin(r.supersedes_id) : null,
        life: lifeOf(asg(r), d), history: json<unknown[]>(r.history, []), version: Number(r.version), splits: splits.filter((s) => Buffer.compare(s.assignment_id, r.id) === 0).map(split) })),
      can: { manage: await this.can(ctx, P.manage) },
    };
  }

  private async loadForCheck(db: Kysely<any>, employeeId: string, positionId: string) {
    const [person, occupants, pos] = await Promise.all([
      db.selectFrom('stf_assignments').selectAll().where('employee_id', '=', toBin(employeeId)).where('state', '=', 'approved').execute(),
      db.selectFrom('stf_assignments').selectAll().where('position_id', '=', toBin(positionId)).where('state', '=', 'approved').execute(),
      db.selectFrom('stf_positions').selectAll().where('id', '=', toBin(positionId)).executeTakeFirst(),
    ]);
    if (!pos) throw invalid('No such position');
    return { person: person.map(asg), occupants: occupants.map(asg), pos };
  }

  /* a proposal: checked now for what does not depend on others (dates, allocation), fully when approved */
  async propose(ctx: RequestContext, b: AssignmentInput & { supersedesId?: string | null }): Promise<{ id: string }> {
    const db = this.db(ctx); const me = this.me(ctx);
    const pos = await db.selectFrom('stf_positions').select(['legal_entity_id']).where('id', '=', toBin(b.positionId)).executeTakeFirst();
    if (!pos) throw invalid('No such position');
    await this.must(ctx, P.manage, fromBin(pos.legal_entity_id));
    const emp = await db.selectFrom('stf_employees').select('status').where('id', '=', toBin(b.employeeId)).executeTakeFirst();
    if (!emp) throw invalid('No such employee');
    const issues = checkAssignment({ id: 'new', kind: b.kind, allocationPct: b.allocationPct, validFrom: b.validFrom, validTo: b.validTo ?? null }, [], [], { validFrom: '0001-01-01', validTo: null, headcount: Number.MAX_SAFE_INTEGER });
    if (issues.length) throw invalid('The assignment is not valid', issues);
    if (b.supersedesId) {
      const o = await db.selectFrom('stf_assignments').select(['state', 'employee_id']).where('id', '=', toBin(b.supersedesId)).executeTakeFirst();
      if (!o || o.state !== 'approved' || fromBin(o.employee_id) !== b.employeeId) throw state('Only an approved assignment of the same person is corrected');
      if (!b.reason?.trim()) throw invalid('Give the reason of the correction');
    }
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('stf_assignments').values({ id: toBin(id), employee_id: toBin(b.employeeId), position_id: toBin(b.positionId), kind: b.kind, allocation_pct: b.allocationPct, manager_user_id: bin(b.managerUserId), valid_from: b.validFrom, valid_to: b.validTo || null,
        state: 'draft', supersedes_id: bin(b.supersedesId), reason: b.reason?.trim() || null, history: JSON.stringify([{ at: new Date().toISOString(), by: me, step: 'propose', note: b.reason?.trim() || null }]), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'staff.assignment.proposed', objectModule: 'staff', objectType: 'assignment', objectId: id, changes: { employee: b.employeeId, position: b.positionId, kind: b.kind, from: b.validFrom, to: b.validTo ?? null, supersedes: b.supersedesId ?? null } });
    });
    return { id };
  }

  /* Approval runs every check against the person's and the position's approved assignments, under a lock of the
     position (two approvals for the last seat cannot both pass). A correction supersedes the row it replaces; the
     splits of that row are carried over, clipped to the new dates. */
  async approve(ctx: RequestContext, id: string, expectedVersion: number): Promise<void> {
    const db = this.db(ctx); const me = this.me(ctx);
    await db.transaction().execute(async (trx) => {
      const r = await trx.selectFrom('stf_assignments').selectAll().where('id', '=', toBin(id)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      const pos = await trx.selectFrom('stf_positions').selectAll().where('id', '=', r.position_id).forUpdate().executeTakeFirstOrThrow();
      await this.must(ctx, P.manage, fromBin(pos.legal_entity_id));
      if (r.state !== 'draft') throw state('Only a proposal is approved');
      if (Number(r.version) !== expectedVersion) throw new ProblemException(409, 'version-conflict', 'The assignment was changed meanwhile; reload');
      const a = asg(r);
      const { person, occupants } = await this.loadForCheck(trx, a.employeeId, a.positionId);
      const replaced = r.supersedes_id ? fromBin(r.supersedes_id) : null;
      const others = (xs: DatedAssignment[]) => xs.filter((x) => x.id !== replaced);
      const issues = checkAssignment(a, others(person), others(occupants), { validFrom: day(pos.valid_from)!, validTo: day(pos.valid_to), headcount: Number(pos.headcount) });
      if (issues.length) throw invalid('The assignment cannot be approved', issues);
      const hist = (row: Row, step: string, note: string | null) => JSON.stringify([...json<unknown[]>(row.history, []), { at: new Date().toISOString(), by: me, step, note }]);
      if (replaced) {
        const o = await trx.selectFrom('stf_assignments').selectAll().where('id', '=', r.supersedes_id).forUpdate().executeTakeFirstOrThrow();
        if (o.state !== 'approved') throw state('The assignment it corrects is no longer in force');
        await trx.updateTable('stf_assignments').set((eb) => ({ state: 'superseded', history: hist(o, 'superseded', id), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', o.id).execute();
        const old = (await trx.selectFrom('stf_assignment_splits').selectAll().where('assignment_id', '=', o.id).execute()).map(split);
        for (const s of old) {
          const from = s.validFrom > a.validFrom ? s.validFrom : a.validFrom;
          const to = !a.validTo ? s.validTo : !s.validTo || s.validTo > a.validTo ? a.validTo : s.validTo;
          if (to && to < from) continue;
          await trx.insertInto('stf_assignment_splits').values({ id: toBin(uuidv7()), assignment_id: r.id, valid_from: from, valid_to: to, cost_center: s.costCenter, project_id: bin(s.projectId), pct: s.pct, created_by: toBin(me), updated_by: toBin(me) }).execute();
        }
        const carried = (await trx.selectFrom('stf_assignment_splits').selectAll().where('assignment_id', '=', r.id).execute()).map(split);
        const si = checkSplits(a, carried);
        if (si.length) throw invalid('The cost split of the corrected assignment no longer covers it; correct the split first', si);
      }
      await trx.updateTable('stf_assignments').set((eb) => ({ state: 'approved', approved_by: toBin(me), history: hist(r, 'approve', null), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'staff.assignment.approved', objectModule: 'staff', objectType: 'assignment', objectId: id, changes: { supersedes: replaced, from: a.validFrom, to: a.validTo } });
    });
  }

  async cancel(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const db = this.db(ctx); const me = this.me(ctx);
    const r = await db.selectFrom('stf_assignments as a').innerJoin('stf_positions as p', 'p.id', 'a.position_id').selectAll('a').select('p.legal_entity_id').where('a.id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    await this.must(ctx, P.manage, fromBin(r.legal_entity_id));
    if (r.state !== 'draft') throw state('Only a proposal is cancelled; an approved assignment is ended or corrected');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('stf_assignments').set((eb) => ({ state: 'cancelled', history: JSON.stringify([...json<unknown[]>(r.history, []), { at: new Date().toISOString(), by: me, step: 'cancel', note: reason }]), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', toBin(id)).execute();
      await this.audit.record(trx, ctx, { action: 'staff.assignment.cancelled', objectModule: 'staff', objectType: 'assignment', objectId: id, changes: { reason } });
    });
  }

  /* Ending an approved assignment is a correction that only shortens it: it is approved at once (shortening frees
     time and seats, so no check can fail), and the old row stays as history. */
  async end(ctx: RequestContext, id: string, validTo: string, reason: string): Promise<{ id: string }> {
    const db = this.db(ctx);
    const r = await db.selectFrom('stf_assignments').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = asg(r);
    if (r.state !== 'approved') throw state('Only an approved assignment is ended');
    if (!isDay(validTo) || validTo < a.validFrom || (a.validTo && validTo >= a.validTo)) throw invalid('The end comes after the start and before the current end');
    const nid = await this.propose(ctx, { employeeId: a.employeeId, positionId: a.positionId, kind: a.kind, allocationPct: a.allocationPct, managerUserId: r.manager_user_id ? fromBin(r.manager_user_id) : null, validFrom: a.validFrom, validTo, reason, supersedesId: id });
    const v = await db.selectFrom('stf_assignments').select('version').where('id', '=', toBin(nid.id)).executeTakeFirstOrThrow();
    await this.approve(ctx, nid.id, Number(v.version));
    return nid;
  }

  /* The cost split changes from a date on: the splits before it stay as they were (a closed month is reproduced), those
     from it are replaced. Every day of the assignment must then be split exactly 100%, or there is no split at all. */
  async setSplits(ctx: RequestContext, id: string, from: string, splits: SplitInput[]): Promise<void> {
    const db = this.db(ctx); const me = this.me(ctx);
    await db.transaction().execute(async (trx) => {
      const r = await trx.selectFrom('stf_assignments as a').innerJoin('stf_positions as p', 'p.id', 'a.position_id').selectAll('a').select('p.legal_entity_id').where('a.id', '=', toBin(id)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      await this.must(ctx, P.manage, fromBin(r.legal_entity_id));
      if (r.state !== 'approved' && r.state !== 'draft') throw state('This assignment is history');
      const a = asg(r);
      if (!isDay(from) || from < a.validFrom || (a.validTo && from > a.validTo)) throw invalid('The change starts inside the assignment');
      const old = (await trx.selectFrom('stf_assignment_splits').selectAll().where('assignment_id', '=', r.id).execute()).map(split);
      const kept = old.filter((s) => s.validFrom < from).map((s) => ({ ...s, validTo: s.validTo && s.validTo < from ? s.validTo : dayBefore(from) }));
      const next = splits.map((s) => ({ validFrom: s.validFrom, validTo: s.validTo ?? null, costCenter: s.costCenter?.trim() || null, projectId: s.projectId ?? null, pct: s.pct }));
      if (next.some((s) => s.validFrom < from)) throw invalid('The new split starts on or after the date of the change');
      /* a split covers the whole assignment, each day exactly 100% (the position's own cost centre is named when it
         takes a part); removing every split gives the whole cost back to the position */
      const issues = checkSplits(a, [...kept, ...next]);
      if (issues.length) throw invalid('The split must cover each day of the assignment exactly 100%', issues);
      await trx.deleteFrom('stf_assignment_splits').where('assignment_id', '=', r.id).execute();
      for (const s of [...kept, ...next]) await trx.insertInto('stf_assignment_splits').values({ id: toBin(uuidv7()), assignment_id: r.id, valid_from: s.validFrom, valid_to: s.validTo, cost_center: s.costCenter, project_id: bin(s.projectId), pct: s.pct, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'staff.assignment.split', objectModule: 'staff', objectType: 'assignment', objectId: id, changes: { from, before: old.filter((s) => (s.validTo ?? '9999-12-31') >= from), after: next } });
    });
  }

  /* ---------------------------------------------------------------- the reader (public-api) */
  /* Every approved assignment of a person overlapping a period, clipped to it, with what payroll and cost reporting
     need: the job version in force on the segment's first day (a segment is cut where the job version changes), the
     position, legal entity, establishment, manager, allocation and the cost-split segments. No permission check here:
     the calling module checks its own. */
  async between(db: Kysely<any>, employeeId: string, from: string, to: string): Promise<AssignmentSegment[]> {
    const rows = await db.selectFrom('stf_assignments').selectAll().where('employee_id', '=', toBin(employeeId)).where('state', '=', 'approved').where('valid_from', '<=', to).execute();
    const segs = between(rows.map((r) => ({ ...asg(r), row: r })), from, to);
    if (!segs.length) return [];
    const posIds = [...new Set(segs.map((s) => s.item.positionId))];
    const positions = await db.selectFrom('stf_positions').selectAll().where('id', 'in', posIds.map(toBin)).execute();
    const jobIds = [...new Set(positions.map((p) => fromBin(p.job_id)))];
    const [jobs, versions, ests, splits] = await Promise.all([
      db.selectFrom('stf_jobs').select(['id', 'code']).where('id', 'in', jobIds.map(toBin)).execute(),
      db.selectFrom('stf_job_versions').selectAll().where('job_id', 'in', jobIds.map(toBin)).orderBy('version_no').execute(),
      ((ids) => (ids.length ? db.selectFrom('stf_establishments').selectAll().where('id', 'in', ids).execute() : Promise.resolve([] as Row[])))(positions.filter((p) => p.establishment_id).map((p) => p.establishment_id)),
      db.selectFrom('stf_assignment_splits').selectAll().where('assignment_id', 'in', segs.map((s) => toBin(s.item.id))).execute(),
    ]);
    const out: AssignmentSegment[] = [];
    for (const s of segs) {
      const p = positions.find((x) => fromBin(x.id) === s.item.positionId)!;
      const jv = versions.filter((v) => Buffer.compare(v.job_id, p.job_id) === 0);
      /* cut the segment where a new job version starts */
      const cuts = [s.from, ...jv.map((v) => day(v.valid_from)!).filter((d) => d > s.from && d <= s.to)];
      cuts.forEach((c, k) => {
        const end = k + 1 < cuts.length ? dayBefore(cuts[k + 1]!) : s.to;
        const v = [...jv].reverse().find((x) => day(x.valid_from)! <= c) ?? jv[0]!;
        const e = p.establishment_id ? ests.find((x) => Buffer.compare(x.id, p.establishment_id) === 0) : null;
        const ss = between(splits.filter((x) => Buffer.compare(x.assignment_id, s.item.row.id) === 0).map(split), c, end) as Segment<CostSplit>[];
        out.push({
          assignmentId: s.item.id, employeeId, kind: s.item.kind, allocationPct: s.item.allocationPct, managerUserId: s.item.row.manager_user_id ? fromBin(s.item.row.manager_user_id) : null,
          from: c, to: end, days: daysIncl(c, end),
          position: { id: fromBin(p.id), code: p.code, costCenter: p.cost_center ?? null, orgUnitId: p.org_unit_id ? fromBin(p.org_unit_id) : null, operationalUnitId: p.operational_unit_id ? fromBin(p.operational_unit_id) : null, projectId: p.project_id ? fromBin(p.project_id) : null },
          legalEntityId: fromBin(p.legal_entity_id),
          establishment: e ? { id: fromBin(e.id), code: e.code, name: e.name, country: e.country, identifiers: json<Record<string, string>>(e.identifiers, {}) } : null,
          job: { id: fromBin(p.job_id), code: jobs.find((j) => Buffer.compare(j.id, p.job_id) === 0)?.code ?? '', versionNo: Number(v.version_no), title: json<L3>(v.title, { fa: '', en: '', fr: '' }), family: v.family ?? null, level: v.level ?? null, classification: json<Classification>(v.classification, {}) },
          splits: ss.map((x) => ({ from: x.from, to: x.to, days: x.days, costCenter: x.item.costCenter, projectId: x.item.projectId, pct: x.item.pct })),
        });
      });
    }
    return out.sort((x, y) => x.from.localeCompare(y.from));
  }
  async asOf(db: Kysely<any>, employeeId: string, d: string): Promise<AssignmentSegment[]> { return this.between(db, employeeId, d, d); }

  /* the HTTP form of the reader, for HR screens */
  async betweenFor(ctx: RequestContext, employeeId: string, from: string, to: string) {
    await this.must(ctx, P.view);
    if (!isDay(from) || !isDay(to) || to < from) throw invalid('Give a valid period');
    return { items: await this.between(this.db(ctx), employeeId, from, to) };
  }
}
