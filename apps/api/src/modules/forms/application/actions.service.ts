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
import { CapaService } from '../../workflow/public-api';
import { codeOf, companyForms } from './custom';

type Row = Record<string, any>;
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const today = () => new Date().toISOString().slice(0, 10);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
/* the register's steps, as the follow-up page speaks them */
const STATUS_OF: Record<string, 'open' | 'done' | 'cancelled'> = { assigned: 'open', 'in-progress': 'open', completed: 'done', cancelled: 'cancelled', implemented: 'done', verified: 'done', effective: 'done', 'partially-effective': 'done', ineffective: 'open', superseded: 'done' };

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
    @Inject(CapaService) private readonly capa: CapaService,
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
    /* kept by the platform's action register (ADR-047); a row already taken over is left as it is */
    const have = new Set((await this.capa.ofSource(db, { module: 'forms', type: 'submission', id: fromBin(s.id) })).map((x) => { const r = x.source_ref ? json<{ fieldKey?: string; row?: number }>(x.source_ref) : {}; return `${r.fieldKey}:${r.row}`; }));
    const by = s.created_by ? fromBin(s.created_by) : '00000000-0000-0000-0000-000000000000';
    const sys = { requestId: 'forms-sync', actor: { kind: 'system', channel: 'system', process: 'forms.actions' }, tenantId: s.tenant_id ? fromBin(s.tenant_id) : undefined } as unknown as RequestContext;
    let added = 0;
    for (const a of rows) {
      if (have.has(`${a.field}:${a.row}`)) continue;
      const member = a.who && UUID_RE.test(a.who) ? a.who : null;
      const id = await this.capa.create(db, sys, { module: 'forms', type: 'submission', id: fromBin(s.id), ref: { formKey: s.form_key, fieldKey: a.field, row: a.row } },
        { projectId: s.project_id ? fromBin(s.project_id) : null, operationalUnitId: s.operational_unit_id ? fromBin(s.operational_unit_id) : null, legalEntityId: s.legal_entity_id ? fromBin(s.legal_entity_id) : null, orgUnitId: s.org_unit_id ? fromBin(s.org_unit_id) : null },
        { title: a.what, kind: 'corrective', ownerUserId: member, ownerName: member ? null : a.who, dueOn: a.due, verification: false }, by);
      if (a.status !== 'open') { const x = (await this.capa.row(db, id))!; await this.capa.updateSimple(db, sys, x, { status: a.status === 'done' ? 'completed' : 'cancelled' }, by); }
      added++;
      if (member && a.status === 'open' && (!s.created_by || fromBin(s.created_by) !== member)) {
        await this.notifications.notify(db, { recipientUserId: member, kind: 'forms.action', title: a.what, body: [s.number, a.due].filter(Boolean).join(' · ') || undefined, link: `/forms/actions?mine=1` });
      }
    }
    return added;
  }

  /* a voided form takes its open items with it */
  async cancelOf(db: Kysely<any>, submissionId: Buffer, by: string): Promise<void> {
    await this.capa.cancelAll(db, { module: 'forms', id: fromBin(submissionId) }, 'form voided', by);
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
    return this.capa.base(db, 'forms').innerJoin('frm_submissions as s', 's.id', 'a.source_id')
      .selectAll('a').select(['s.form_key as form_key', 's.number as s_number', 's.revision as s_revision', 's.title as s_title', 's.created_by as s_created_by', 's.status as s_status']);
  }

  private async items(ctx: RequestContext, rows: Row[], me: string, personnel: Set<string>, codes: Map<string, string>, readable = false): Promise<ActionItem[]> {
    const out: ActionItem[] = [];
    for (const r of rows) {
      const can = await this.rights(ctx, r, me, personnel);
      if (!can.read && !readable) continue;
      const due = day(r.due_on);
      const status = STATUS_OF[r.status as string] ?? 'open';
      out.push({
        id: fromBin(r.id), what: r.title, owner: { userId: r.owner_user_id ? fromBin(r.owner_user_id) : null, name: r.owner_name ?? null }, due, status,
        overdue: status === 'open' && !!due && today() > due, note: r.note ?? null, closedAt: iso(r.closed_at), closedBy: r.closed_by ? fromBin(r.closed_by) : null, version: Number(r.version),
        submission: { id: fromBin(r.source_id), form: r.form_key, code: codeOf(r.form_key, codes), number: r.s_number ?? null, revision: Number(r.s_revision ?? 0), title: r.s_title },
        projectId: r.project_id ? fromBin(r.project_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null,
        can: { update: can.update, manage: can.manage },
      });
    }
    return out;
  }

  /* the items of one form (on the form's page): the caller has checked that the person may read the form */
  async ofSubmission(ctx: RequestContext, db: Kysely<any>, s: Row, me: string): Promise<ActionItem[]> {
    const ref = (r: Row) => (r.source_ref ? json<{ fieldKey?: string; row?: number }>(r.source_ref) : {});
    const rows = (await this.base(db).where('a.source_id', '=', s.id).execute()).sort((a, b) => String(ref(a).fieldKey).localeCompare(String(ref(b).fieldKey)) || Number(ref(a).row) - Number(ref(b).row));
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
      if (q.status) x = x.where('a.status', 'in', q.status === 'open' ? ['assigned', 'in-progress'] : q.status === 'done' ? ['completed'] : ['cancelled']);
      if (q.submissionId) x = x.where('a.source_id', '=', toBin(q.submissionId));
      return x;
    };
    const cols = { legalEntity: 'a.legal_entity_id', orgUnit: 'a.org_unit_id', operationalUnit: 'a.operational_unit_id', project: 'a.project_id' };
    const personnel = [...own.personnel];
    const lists: Row[][] = [await narrow(this.base(db).where('a.owner_user_id', '=', toBin(me))).limit(1000).execute()];
    if (!q.mine) {
      const [viewF, persF, manF] = await Promise.all([this.authz.scopeFilter(ctx, 'forms.submission.view'), this.authz.scopeFilter(ctx, 'forms.personnel.view'), this.authz.scopeFilter(ctx, 'forms.action.manage')]);
      lists.push(
        await narrow(this.base(db).where('s.created_by', '=', toBin(me))).limit(1000).execute(),
        await applyScope(narrow(personnel.length ? this.base(db).where('s.form_key', 'not in', personnel) : this.base(db)), viewF, cols).limit(1000).execute(),
        ...(personnel.length ? [await applyScope(narrow(this.base(db).where('s.form_key', 'in', personnel)), persF, cols).limit(1000).execute()] : []),
        await applyScope(narrow(this.base(db)), manF, cols).limit(1000).execute(),
      );
    }
    const seen = new Map<string, Row>();
    for (const r of lists.flat()) seen.set(fromBin(r.id), r);
    /* open first, the most urgent first; then the closed ones, the latest first */
    const isOpen = (r: Row) => STATUS_OF[r.status as string] === 'open';
    const rows = [...seen.values()].sort((a, b) => isOpen(a) !== isOpen(b) ? (isOpen(a) ? -1 : 1)
      : isOpen(a) ? String(day(a.due_on) ?? '9999').localeCompare(String(day(b.due_on) ?? '9999')) : String(b.closed_at ?? '').localeCompare(String(a.closed_at ?? '')));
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
      const cur = STATUS_OF[r.status as string] ?? 'open';
      const m = !!b.owner && UUID_RE.test(b.owner);
      await this.capa.updateSimple(trx, ctx, r, {
        ...(b.status && b.status !== cur ? { status: b.status === 'open' ? 'assigned' : b.status === 'done' ? 'completed' : 'cancelled' } : {}),
        ...(b.note !== undefined ? { note: b.note } : {}), ...(b.due !== undefined ? { due: b.due } : {}),
        ...(b.owner !== undefined ? { owner: { userId: m ? b.owner! : null, name: m ? null : b.owner ?? null } } : {}),
      }, me);
      await this.audit.record(trx, ctx, { action: 'forms.action.updated', objectModule: 'forms', objectType: 'action', objectId: id, changes: { status: b.status ?? null, due: b.due ?? null, owner: b.owner ?? null, note: b.note ?? null } });
      if (b.status && b.status !== 'open' && b.status !== cur) {
        await this.outbox.publish(trx, ctx, { type: 'forms.action.closed', aggregateType: 'action', aggregateId: id, payload: { status: b.status, submissionId: fromBin(r.source_id) } });
        /* the writer of the form hears that an item was closed */
        if (r.s_created_by && fromBin(r.s_created_by) !== me) await this.notifications.notify(trx, { recipientUserId: fromBin(r.s_created_by), kind: 'forms.action.closed', title: r.title, body: b.status, link: `/forms/${fromBin(r.source_id)}` });
      }
      if (b.owner && UUID_RE.test(b.owner) && b.owner !== me && (!r.owner_user_id || fromBin(r.owner_user_id) !== b.owner)) {
        await this.notifications.notify(trx, { recipientUserId: b.owner, kind: 'forms.action', title: r.title, body: [r.s_number, b.due ?? day(r.due_on)].filter(Boolean).join(' · ') || undefined, link: `/forms/actions?mine=1` });
      }
      return { version: Number(r.version) + 1 };
    });
  }
}
