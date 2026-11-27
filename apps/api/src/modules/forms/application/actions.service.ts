/* Action items (F-2; docs/modules/forms.md 4): the rows of an action-plan table (the decisions of minutes of meeting, or
   any table a company marks as an action plan in the form builder) become items of their own once the form is final or
   approved, filed in the form's project or unit. The form itself stays as it was signed; the follow-up lives here.
   Who sees an item: its owner, the person who wrote the form, and whoever may read the form (forms.submission.view on
   its scope, forms.personnel.view for personnel forms). Who updates it: the owner (status and note), the writer of the
   form and holders of forms.action.manage on its scope (also the owner and the due date). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { actionRows, isCustomForm, type FormDefinition, type FormValues } from '@pax/domain';
import type { ActionQuery, RequestContext, UpdateActionBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, applyScope } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';
import { OutboxService } from '../../jobs/public-api';
import { NotificationService } from '../../notification/public-api';
import { codeOf, companyForms } from './custom';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const today = () => new Date().toISOString().slice(0, 10);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');

export interface ActionItem {
  id: string; what: string; owner: { userId: string | null; name: string | null }; due: string | null; status: 'open' | 'done' | 'cancelled';
  overdue: boolean; note: string | null; closedAt: string | null; closedBy: string | null; version: number;
  submission: { id: string; form: string; code: string; number: string | null; revision: number; title: string };
  projectId: string | null; operationalUnitId: string | null;
  can: { update: boolean; manage: boolean };
}

@Injectable()
export class ActionsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private scope(r: Row) {
    return { projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, orgUnitId: r.org_unit_id ? fromBin(r.org_unit_id) : null };
  }

  /* the items of a form that has just become final or approved (idempotent: a row already taken over is left as it is).
     Members named as owners are told. Runs in the caller's transaction. */
  async sync(db: Kysely<any>, s: Row): Promise<number> {
    const v = await db.selectFrom('frm_versions').select('schema').where('id', '=', s.version_id).executeTakeFirst();
    if (!v) return 0;
    const rows = actionRows(json<FormDefinition>(v.schema), json<FormValues>(s.data));
    let added = 0;
    for (const a of rows) {
      const member = a.who && UUID_RE.test(a.who) ? a.who : null;
      const res = await db.insertInto('frm_actions').values({
        id: toBin(uuidv7()), submission_id: s.id, form_key: s.form_key, field_key: a.field, row_no: a.row, what: a.what,
        owner_user_id: member ? toBin(member) : null, owner_name: member ? null : a.who, due_on: a.due, status: a.status,
        closed_at: a.status === 'open' ? null : instant(new Date()), closed_by: a.status === 'open' ? null : s.created_by,
        project_id: s.project_id, operational_unit_id: s.operational_unit_id, legal_entity_id: s.legal_entity_id, org_unit_id: s.org_unit_id,
        created_by: s.created_by, updated_by: s.created_by,
      }).onDuplicateKeyUpdate({ row_no: a.row }).executeTakeFirst();
      if (Number(res.numInsertedOrUpdatedRows) !== 1) continue;
      added++;
      if (member && a.status === 'open' && (!s.created_by || fromBin(s.created_by) !== member)) {
        await this.notifications.notify(db, { recipientUserId: member, kind: 'forms.action', title: a.what, body: [s.number, a.due].filter(Boolean).join(' · ') || undefined, link: `/forms/actions?mine=1` });
      }
    }
    return added;
  }

  /* a voided form takes its open items with it */
  async cancelOf(db: Kysely<any>, submissionId: Buffer, by: string): Promise<void> {
    await db.updateTable('frm_actions').set((eb) => ({ status: 'cancelled', note: 'form voided', closed_at: instant(new Date()), closed_by: toBin(by), updated_by: toBin(by), updated_at: instant(new Date()), version: eb('version', '+', 1) }))
      .where('submission_id', '=', submissionId).where('status', '=', 'open').execute();
  }

  private async rights(ctx: RequestContext, r: Row, me: string, personnel: Set<string>): Promise<{ read: boolean; update: boolean; manage: boolean }> {
    const owner = !!r.owner_user_id && fromBin(r.owner_user_id) === me;
    const writer = !!r.s_created_by && fromBin(r.s_created_by) === me;
    const scope = this.scope(r);
    const manage = writer || (await this.authz.check(ctx, 'forms.action.manage', scope)).allowed;
    const read = owner || manage || (await this.authz.check(ctx, personnel.has(r.form_key) ? 'forms.personnel.view' : 'forms.submission.view', scope)).allowed;
    return { read, update: owner || manage, manage };
  }

  private base(db: Kysely<any>) {
    return db.selectFrom('frm_actions as a').innerJoin('frm_submissions as s', 's.id', 'a.submission_id')
      .selectAll('a').select(['s.number as s_number', 's.revision as s_revision', 's.title as s_title', 's.created_by as s_created_by', 's.status as s_status']);
  }

  private async items(ctx: RequestContext, rows: Row[], me: string, personnel: Set<string>, codes: Map<string, string>, readable = false): Promise<ActionItem[]> {
    const out: ActionItem[] = [];
    for (const r of rows) {
      const can = await this.rights(ctx, r, me, personnel);
      if (!can.read && !readable) continue;
      const due = day(r.due_on);
      out.push({
        id: fromBin(r.id), what: r.what, owner: { userId: r.owner_user_id ? fromBin(r.owner_user_id) : null, name: r.owner_name ?? null }, due, status: r.status,
        overdue: r.status === 'open' && !!due && today() > due, note: r.note ?? null, closedAt: iso(r.closed_at), closedBy: r.closed_by ? fromBin(r.closed_by) : null, version: Number(r.version),
        submission: { id: fromBin(r.submission_id), form: r.form_key, code: codeOf(r.form_key, codes), number: r.s_number ?? null, revision: Number(r.s_revision ?? 0), title: r.s_title },
        projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null,
        can: { update: can.update, manage: can.manage },
      });
    }
    return out;
  }

  /* the items of one form (on the form's page): the caller has checked that the person may read the form */
  async ofSubmission(ctx: RequestContext, db: Kysely<any>, s: Row, me: string): Promise<ActionItem[]> {
    const rows = await this.base(db).where('a.submission_id', '=', s.id).orderBy('a.field_key').orderBy('a.row_no').execute();
    if (!rows.length) return [];
    const codes = isCustomForm(s.form_key) ? (await companyForms(db)).codes : new Map<string, string>();
    return this.items(ctx, rows, me, new Set(), codes, true);
  }

  /* the action register: of a project, of a unit, of the company, or one's own (mine) */
  async list(ctx: RequestContext, q: ActionQuery) {
    if (ctx.actor.kind !== 'user') throw new ProblemException(403, 'permission-denied', 'Action items are followed by people');
    const me = ctx.actor.userId;
    const db = this.db(ctx);
    const own = await companyForms(db);
    const narrow = <Q extends { where: (...a: any[]) => Q }>(qb: Q): Q => {
      let x = qb;
      if (q.projectId) x = x.where('a.project_id', '=', toBin(q.projectId));
      if (q.operationalUnitId) x = x.where('a.operational_unit_id', '=', toBin(q.operationalUnitId));
      if (q.status) x = x.where('a.status', '=', q.status);
      if (q.submissionId) x = x.where('a.submission_id', '=', toBin(q.submissionId));
      return x;
    };
    const cols = { legalEntity: 'a.legal_entity_id', orgUnit: 'a.org_unit_id', operationalUnit: 'a.operational_unit_id', project: 'a.project_id' };
    const personnel = [...own.personnel];
    const lists: Row[][] = [await narrow(this.base(db).where('a.owner_user_id', '=', toBin(me))).limit(1000).execute()];
    if (!q.mine) {
      const [viewF, persF, manF] = await Promise.all([this.authz.scopeFilter(ctx, 'forms.submission.view'), this.authz.scopeFilter(ctx, 'forms.personnel.view'), this.authz.scopeFilter(ctx, 'forms.action.manage')]);
      lists.push(
        await narrow(this.base(db).where('s.created_by', '=', toBin(me))).limit(1000).execute(),
        await applyScope(narrow(this.base(db).where('a.form_key', 'not in', personnel)), viewF, cols).limit(1000).execute(),
        await applyScope(narrow(this.base(db).where('a.form_key', 'in', personnel)), persF, cols).limit(1000).execute(),
        await applyScope(narrow(this.base(db)), manF, cols).limit(1000).execute(),
      );
    }
    const seen = new Map<string, Row>();
    for (const r of lists.flat()) seen.set(fromBin(r.id), r);
    /* open first, the most urgent first; then the closed ones, the latest first */
    const rows = [...seen.values()].sort((a, b) => (a.status === 'open') !== (b.status === 'open') ? (a.status === 'open' ? -1 : 1)
      : a.status === 'open' ? String(day(a.due_on) ?? '9999').localeCompare(String(day(b.due_on) ?? '9999')) : String(b.closed_at ?? '').localeCompare(String(a.closed_at ?? '')));
    const items = await this.items(ctx, rows, me, own.personnel, own.codes);
    const names = await this.identity.namesOf([...new Set(items.flatMap((i) => [i.owner.userId, i.closedBy].filter((x): x is string => !!x)))]);
    return { items, names: Object.fromEntries([...names].map(([k, v]) => [k, v.displayName ?? null])) };
  }

  async update(ctx: RequestContext, id: string, b: UpdateActionBody): Promise<{ version: number }> {
    if (ctx.actor.kind !== 'user') throw new ProblemException(403, 'permission-denied', 'Action items are followed by people');
    const me = ctx.actor.userId;
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.base(trx).where('a.id', '=', toBin(id)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      const own = await companyForms(trx);
      const can = await this.rights(ctx, r, me, own.personnel);
      if (!can.read) throw notFound();
      if (!can.update) throw new ProblemException(403, 'permission-denied', 'Only the owner, the writer of the form or a follow-up manager updates an action');
      if ((b.due !== undefined || b.owner !== undefined) && !can.manage) throw new ProblemException(403, 'permission-denied', 'The owner closes the action; the writer of the form changes its owner and due date');
      if (Number(r.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The action was changed meanwhile; reload');
      if (r.s_status === 'voided') throw new ProblemException(409, 'invalid-state', 'The form was voided');
      const now = instant(new Date());
      const set: Record<string, unknown> = { updated_by: toBin(me), updated_at: now };
      if (b.status && b.status !== r.status) { set.status = b.status; set.closed_at = b.status === 'open' ? null : now; set.closed_by = b.status === 'open' ? null : toBin(me); }
      if (b.note !== undefined) set.note = b.note;
      if (b.due !== undefined) set.due_on = b.due;
      if (b.owner !== undefined) { const m = b.owner && UUID_RE.test(b.owner); set.owner_user_id = m ? toBin(b.owner!) : null; set.owner_name = m ? null : b.owner; }
      await trx.updateTable('frm_actions').set((eb) => ({ ...set, version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'forms.action.updated', objectModule: 'forms', objectType: 'action', objectId: id, changes: { status: b.status ?? null, due: b.due ?? null, owner: b.owner ?? null, note: b.note ?? null } });
      if (b.status && b.status !== 'open' && b.status !== r.status) {
        await this.outbox.publish(trx, ctx, { type: 'forms.action.closed', aggregateType: 'action', aggregateId: id, payload: { status: b.status, submissionId: fromBin(r.submission_id) } });
        /* the writer of the form hears that an item was closed */
        if (r.s_created_by && fromBin(r.s_created_by) !== me) await this.notifications.notify(trx, { recipientUserId: fromBin(r.s_created_by), kind: 'forms.action.closed', title: r.what, body: b.status, link: `/forms/${fromBin(r.submission_id)}` });
      }
      if (b.owner && UUID_RE.test(b.owner) && b.owner !== me && (!r.owner_user_id || fromBin(r.owner_user_id) !== b.owner)) {
        await this.notifications.notify(trx, { recipientUserId: b.owner, kind: 'forms.action', title: r.what, body: [r.s_number, b.due ?? day(r.due_on)].filter(Boolean).join(' · ') || undefined, link: `/forms/actions?mine=1` });
      }
      return { version: Number(r.version) + 1 };
    });
  }
}
