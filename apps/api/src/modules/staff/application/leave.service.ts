/* The leave register (ADR-056). An approved leave request becomes a row here at once, kept with its form; a voided form
   marks it cancelled. Who sees what: one's own leave always; a line manager the leave of the people who report to them;
   whoever holds staff.leave.view (HR, administration) the whole register. Nothing is entered here by hand: the form and
   its approval are the record. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService, PeopleDirectory } from '../../company-core/public-api';
import { FormsService } from '../../forms/public-api';
import { IdentityService } from '../../identity/public-api';
import { BalanceService } from './balance.service';

type Row = Record<string, any>;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);

export interface LeaveEntry {
  id: string; person: { userId: string | null; name: string | null }; type: string | null; from: string; to: string | null; days: number | null;
  submission: { id: string; number: string | null }; status: 'approved' | 'cancelled'; approvedAt: string;
}

@Injectable()
export class LeaveService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(FormsService) private readonly forms: FormsService,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PeopleDirectory) private readonly directory: PeopleDirectory,
    @Inject(BalanceService) private readonly balances: BalanceService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  /* a leave request was decided: an approved one is recorded once (the event may come twice) */
  async onDecided(ctx: RequestContext, submissionId: string): Promise<boolean> {
    const s = await this.forms.decidedRecord(ctx, submissionId);
    if (!s || s.form !== 'leave' || s.status !== 'approved') return false;
    const from = typeof s.data.from === 'string' && DATE_RE.test(s.data.from) ? s.data.from : null;
    if (!from) return false;
    const to = typeof s.data.to === 'string' && DATE_RE.test(s.data.to) ? s.data.to : null;
    const p = typeof s.data.p === 'string' ? s.data.p : null;
    const userId = p && UUID_RE.test(p) ? p : null;
    /* ADR-057: an employee without an account */
    const employeeId = p && !userId && this.directory.isRef(p) && p.startsWith('emp:') ? p.slice(4) : null;
    const days = typeof s.data.days === 'number' ? s.data.days : to ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 : 1;
    const db = this.db(ctx);
    const done = await db.selectFrom('stf_leave').select('id').where('submission_id', '=', toBin(submissionId)).executeTakeFirst();
    if (done) return false;
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('stf_leave').values({
        id: toBin(id), person_user_id: userId ? toBin(userId) : null, person_employee_id: employeeId ? toBin(employeeId) : null, person_name: userId || employeeId ? null : (p ?? '').slice(0, 200) || null, leave_type: typeof s.data.type === 'string' ? s.data.type.slice(0, 30) : null,
        from_date: from, to_date: to, days, submission_id: toBin(submissionId), number: s.number, status: 'approved', approved_at: now(),
      }).execute();
      /* ADR-057: taken from the balance (working days by the rule), once */
      const ref = userId ?? (employeeId ? `emp:${employeeId}` : null);
      if (ref) await this.balances.taken(trx, submissionId, ref, typeof s.data.type === 'string' ? s.data.type : null, from, to);
      await this.audit.record(trx, ctx, { action: 'staff.leave.recorded', objectModule: 'staff', objectType: 'leave', objectId: id, changes: { submission: submissionId, number: s.number, from, to, days } });
    });
    return true;
  }

  /* ADR-058: the approved (not cancelled) leave of a period, by person ref, for the attendance of the HR module */
  async approvedRanges(db: Kysely<any>, from: string, to: string): Promise<{ ref: string; from: string; to: string }[]> {
    const rows = await db.selectFrom('stf_leave').select(['person_user_id', 'person_employee_id', 'from_date', 'to_date']).where('status', '=', 'approved').where('from_date', '<=', to).execute();
    const out: { ref: string; from: string; to: string }[] = [];
    for (const r of rows) {
      const a = day(r.from_date)!; const b = day(r.to_date) ?? a;
      const ref = r.person_user_id ? fromBin(r.person_user_id) : r.person_employee_id ? `emp:${fromBin(r.person_employee_id)}` : null;
      if (ref && b >= from) out.push({ ref, from: a, to: b });
    }
    return out;
  }

  /* the form was voided: its leave stays in the register, marked cancelled */
  async onVoided(ctx: RequestContext, submissionId: string): Promise<void> {
    const db = this.db(ctx);
    const r = await db.selectFrom('stf_leave').select(['id', 'status']).where('submission_id', '=', toBin(submissionId)).executeTakeFirst();
    if (!r || r.status === 'cancelled') return;
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('stf_leave').set({ status: 'cancelled', cancelled_at: now(), updated_at: now() }).where('id', '=', r.id).execute();
      await this.balances.returned(trx, submissionId);
      await this.audit.record(trx, ctx, { action: 'staff.leave.cancelled', objectModule: 'staff', objectType: 'leave', objectId: fromBin(r.id), changes: { submission: submissionId } });
    });
  }

  /* mine: one's own; team: the people who report to me; all: the whole register (staff.leave.view) */
  async list(ctx: RequestContext, view: 'mine' | 'team' | 'all'): Promise<{ items: LeaveEntry[]; names: Record<string, string | null>; canAll: boolean; hasTeam: boolean }> {
    const me = ctx.actor.kind === 'user' ? ctx.actor.userId : '';
    const db = this.db(ctx);
    const canAll = (await this.authz.check(ctx, 'staff.leave.view', { projectId: null, legalEntityId: null, orgUnitId: null })).allowed;
    const team = await this.company.reportsOf(db, me);
    /* ADR-057: the employees without an account who report to me */
    const teamEmp = (await db.selectFrom('stf_employees').select('id').where('manager_user_id', '=', toBin(me)).where('user_id', 'is', null).execute()).map((r) => r.id as Buffer);
    let q = db.selectFrom('stf_leave').selectAll();
    if (view === 'mine') q = q.where('person_user_id', '=', toBin(me));
    else if (view === 'team') {
      if (!team.length && !teamEmp.length) return { items: [], names: {}, canAll, hasTeam: false };
      q = q.where((eb) => eb.or([...(team.length ? [eb('person_user_id', 'in', team.map(toBin))] : []), ...(teamEmp.length ? [eb('person_employee_id', 'in', teamEmp)] : [])]));
    }
    else if (!canAll) await this.authz.assert(ctx, 'staff.leave.view', { projectId: null, legalEntityId: null, orgUnitId: null });
    const rows = await q.orderBy('from_date', 'desc').limit(1000).execute();
    const people = [...new Set(rows.map((r: Row) => (r.person_user_id ? fromBin(r.person_user_id) : null)).filter((x): x is string => !!x))];
    const names = await this.identity.namesOf(people);
    const empRefs = [...new Set(rows.map((r: Row) => (r.person_employee_id ? `emp:${fromBin(r.person_employee_id)}` : null)).filter((x): x is string => !!x))];
    const empNames = await this.directory.namesOf(db, empRefs);
    return {
      items: rows.map((r: Row) => ({
        id: fromBin(r.id), person: { userId: r.person_user_id ? fromBin(r.person_user_id) : null, name: r.person_employee_id ? empNames.get(`emp:${fromBin(r.person_employee_id)}`) ?? null : r.person_name ?? null }, type: r.leave_type ?? null,
        from: day(r.from_date)!, to: day(r.to_date), days: r.days === null ? null : Number(r.days), submission: { id: fromBin(r.submission_id), number: r.number ?? null },
        status: r.status, approvedAt: String(r.approved_at),
      })),
      names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])), canAll, hasTeam: team.length + teamEmp.length > 0,
    };
  }
}
