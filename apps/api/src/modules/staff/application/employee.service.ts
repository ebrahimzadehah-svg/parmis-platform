/* Employee records (ADR-057, H-0). Every employee of the company, with or without a user account. A member with an
   account appears here on its own (one record per account); the HR officer adds the people without one, so their
   leave can be entered and approved by their line manager. One source of truth for the manager: the membership's for
   an account, the record's otherwise. Ending a record never deletes it. */
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService, PeopleDirectory } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const day = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (title: string) => new ProblemException(400, 'validation', title);

export interface EmployeeInput { fullName: string; staffCode?: string | null; hireDate?: string | null; position?: string | null; managerUserId?: string | null }
export interface Employee {
  id: string; ref: string; userId: string | null; fullName: string; staffCode: string | null; hireDate: string | null; endDate: string | null; position: string | null;
  managerUserId: string | null; status: 'active' | 'ended'; version: number;
}

@Injectable()
export class EmployeeService implements OnModuleInit {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(PeopleDirectory) private readonly directory: PeopleDirectory,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : 'system'; }

  /* employees without an account are people of the directory: "emp:<id>" */
  onModuleInit(): void {
    this.directory.register({
      prefix: 'emp',
      namesOf: async (db, ids) => {
        if (!ids.length) return new Map();
        const rows = await db.selectFrom('stf_employees').select(['id', 'full_name']).where('id', 'in', ids.map(toBin)).execute();
        return new Map(rows.map((r) => [fromBin(r.id), r.full_name as string]));
      },
      managerOf: async (db, id) => {
        const r = await db.selectFrom('stf_employees').select(['manager_user_id', 'status']).where('id', '=', toBin(id)).executeTakeFirst();
        if (!r?.manager_user_id || r.status !== 'active') return null;
        const m = await db.selectFrom('core_memberships').select('id').where('user_id', '=', r.manager_user_id).where('status', '=', 'active').executeTakeFirst();
        return m ? fromBin(r.manager_user_id) : null;
      },
    });
  }

  private view(r: Row, mgr: Map<string, string | null>): Employee {
    const userId = r.user_id ? fromBin(r.user_id) : null;
    return {
      id: fromBin(r.id), ref: userId ?? `emp:${fromBin(r.id)}`, userId, fullName: r.full_name, staffCode: r.staff_code ?? null, hireDate: day(r.hire_date), endDate: day(r.end_date),
      position: r.position ?? null, managerUserId: userId ? mgr.get(userId) ?? null : r.manager_user_id ? fromBin(r.manager_user_id) : null, status: r.status, version: Number(r.version),
    };
  }

  /* every active employee member has a record (made on first read; the name is the account's) */
  private async sync(ctx: RequestContext, db: Kysely<any>): Promise<void> {
    const members = (await this.company.listMembers(ctx)).filter((m) => m.memberType === 'employee' && m.status === 'active');
    const have = new Set((await db.selectFrom('stf_employees').select('user_id').where('user_id', 'is not', null).execute()).map((r) => fromBin(r.user_id)));
    const missing = members.filter((m) => !have.has(m.userId));
    if (!missing.length) return;
    const names = await this.identity.namesOf(missing.map((m) => m.userId));
    for (const m of missing) {
      await db.insertInto('stf_employees').values({ id: toBin(uuidv7()), user_id: toBin(m.userId), full_name: (names.get(m.userId)?.displayName ?? names.get(m.userId)?.email ?? 'Member').slice(0, 200), status: 'active', created_by: null })
        .onDuplicateKeyUpdate({ status: 'active' }).execute();
    }
  }

  async list(ctx: RequestContext): Promise<{ items: Employee[]; canManage: boolean }> {
    await this.authz.assert(ctx, 'staff.employee.view', COMPANY);
    const db = this.db(ctx);
    await this.sync(ctx, db);
    const rows = await db.selectFrom('stf_employees').selectAll().orderBy('status').orderBy('full_name').execute();
    const mgr = new Map<string, string | null>();
    for (const r of rows) if (r.user_id) mgr.set(fromBin(r.user_id), await this.company.managerOfUser(db, fromBin(r.user_id)));
    return { items: rows.map((r) => this.view(r, mgr)), canManage: (await this.authz.check(ctx, 'staff.employee.manage', COMPANY)).allowed };
  }

  /* ADR-058: the active employees, for the attendance of the HR module (with or without an account). Never shown as is. */
  async activePeople(ctx: RequestContext, db: Kysely<any>): Promise<{ ref: string; name: string; userId: string | null }[]> {
    /* every active employee member is on record first (as the employees page does) */
    await this.sync(ctx, db);
    const rows = await db.selectFrom('stf_employees').select(['id', 'user_id', 'full_name']).where('status', '=', 'active').orderBy('full_name').execute();
    return rows.map((r) => ({ ref: r.user_id ? fromBin(r.user_id) : `emp:${fromBin(r.id)}`, name: r.full_name as string, userId: r.user_id ? fromBin(r.user_id) : null }));
  }

  /* ADR-097 (HR-3): everyone employed at some day of [from, to], ended or not, with their dates: the month of a person who
     left on the 15th is still approved, certified, locked and paid; a day outside the employment is "not employed" */
  async employedPeople(ctx: RequestContext, db: Kysely<any>, from: string, to: string): Promise<{ ref: string; name: string; userId: string | null; employeeId: string; hireDate: string | null; endDate: string | null }[]> {
    await this.sync(ctx, db);
    const rows = await db.selectFrom('stf_employees').select(['id', 'user_id', 'full_name', 'hire_date', 'end_date', 'status'])
      .where((eb) => eb.or([eb('hire_date', 'is', null), eb('hire_date', '<=', to)]))
      .where((eb) => eb.or([eb('status', '=', 'active'), eb.and([eb('end_date', 'is not', null), eb('end_date', '>=', from)])]))
      .orderBy('full_name').execute();
    return rows.map((r) => ({ ref: r.user_id ? fromBin(r.user_id) : `emp:${fromBin(r.id)}`, name: r.full_name as string, userId: r.user_id ? fromBin(r.user_id) : null, employeeId: fromBin(r.id), hireDate: day(r.hire_date), endDate: r.status === 'ended' ? day(r.end_date) : null }));
  }

  /* ADR-058: the employees without an account whose line manager is this user */
  async reportsWithoutAccount(db: Kysely<any>, userId: string): Promise<string[]> {
    if (!userId) return [];
    const rows = await db.selectFrom('stf_employees').select('id').where('manager_user_id', '=', toBin(userId)).where('user_id', 'is', null).where('status', '=', 'active').execute();
    return rows.map((r) => fromBin(r.id));
  }

  /* for the person field of forms: the active employees without an account, to whoever may file forms for others */
  async picker(ctx: RequestContext): Promise<{ items: { ref: string; name: string }[] }> {
    const may = (await this.authz.check(ctx, 'forms.entry.create')).allowed || (await this.authz.check(ctx, 'staff.employee.view', COMPANY)).allowed;
    if (!may) return { items: [] };
    const rows = await this.db(ctx).selectFrom('stf_employees').select(['id', 'full_name']).where('user_id', 'is', null).where('status', '=', 'active').orderBy('full_name').execute();
    return { items: rows.map((r) => ({ ref: `emp:${fromBin(r.id)}`, name: r.full_name as string })) };
  }

  private async checkManager(db: Kysely<any>, managerUserId: string | null | undefined): Promise<void> {
    if (!managerUserId) return;
    const m = await db.selectFrom('core_memberships').select('status').where('user_id', '=', toBin(managerUserId)).executeTakeFirst();
    if (!m || m.status !== 'active') throw invalid('The manager must be an active member');
  }

  async create(ctx: RequestContext, b: EmployeeInput): Promise<{ id: string }> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx);
    await this.checkManager(db, b.managerUserId);
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      try {
        await trx.insertInto('stf_employees').values({ id: toBin(id), user_id: null, full_name: b.fullName.trim(), staff_code: b.staffCode?.trim() || null, hire_date: b.hireDate || null, position: b.position?.trim() || null, manager_user_id: b.managerUserId ? toBin(b.managerUserId) : null, status: 'active', created_by: toBin(this.me(ctx)), updated_by: toBin(this.me(ctx)) }).execute();
      } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-code', 'Another employee has this staff code'); throw e; }
      await this.audit.record(trx, ctx, { action: 'staff.employee.created', objectModule: 'staff', objectType: 'employee', objectId: id, changes: { fullName: b.fullName, staffCode: b.staffCode ?? null } });
    });
    return { id };
  }

  async update(ctx: RequestContext, id: string, b: EmployeeInput & { expectedVersion: number }): Promise<{ version: number }> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx);
    const r = await db.selectFrom('stf_employees').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    if (Number(r.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The record was changed meanwhile; reload');
    await this.checkManager(db, b.managerUserId);
    const userId = r.user_id ? fromBin(r.user_id) : null;
    if (userId && b.managerUserId === userId) throw invalid('A person is not their own manager');
    await db.transaction().execute(async (trx) => {
      try {
        await trx.updateTable('stf_employees').set((eb) => ({
          /* an account's name is the account's */
          full_name: userId ? r.full_name : b.fullName.trim(), staff_code: b.staffCode?.trim() || null, hire_date: b.hireDate || null, position: b.position?.trim() || null,
          manager_user_id: userId ? null : b.managerUserId ? toBin(b.managerUserId) : null, updated_by: toBin(this.me(ctx)), version: eb('version', '+', 1),
        })).where('id', '=', r.id).where('version', '=', b.expectedVersion).execute();
      } catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-code', 'Another employee has this staff code'); throw e; }
      await this.audit.record(trx, ctx, { action: 'staff.employee.updated', objectModule: 'staff', objectType: 'employee', objectId: id, changes: { staffCode: b.staffCode ?? null, position: b.position ?? null, hireDate: b.hireDate ?? null, manager: b.managerUserId ?? null } });
    });
    /* an account's manager is the membership's (one source of truth) */
    if (userId && b.managerUserId !== undefined) {
      const members = await this.company.listMembers(ctx);
      const mid = members.find((m) => m.userId === userId)?.id;
      const gid = b.managerUserId ? members.find((m) => m.userId === b.managerUserId)?.id ?? null : null;
      if (mid) await this.company.setManager(ctx, mid, gid, this.me(ctx));
    }
    return { version: b.expectedVersion + 1 };
  }

  /* the end of employment: the record and its history stay */
  async end(ctx: RequestContext, id: string, endDate: string): Promise<void> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx);
    const r = await db.selectFrom('stf_employees').select(['id', 'status']).where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    if (r.status === 'ended') throw new ProblemException(409, 'invalid-state', 'Already ended');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('stf_employees').set((eb) => ({ status: 'ended', end_date: endDate, updated_by: toBin(this.me(ctx)), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'staff.employee.ended', objectModule: 'staff', objectType: 'employee', objectId: id, changes: { endDate } });
    });
  }
}
