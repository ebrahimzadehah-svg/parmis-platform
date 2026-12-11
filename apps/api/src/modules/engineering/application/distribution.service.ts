/* The distribution of issued documents, E-2f (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 14; rules in
   @pax/domain engineering-distribution). A project's distribution matrix; the controlled copies made from it when a
   transmittal issues revisions (distributeIssued, called inside the send's transaction), each with its receipt; and, when
   a later revision is issued, every copy of the earlier one marked superseded and its holder told. A colleague sees and
   acknowledges their copies in their own list, even without the project's engineering rights: what was sent to someone
   is theirs to read, and a superseded copy is no longer served. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { ackIssues, copyState, distRuleIssues, type DistMedium, type DistRole, type DistRule, type IssuePurpose } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { CompanyService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
import { EngineeringService } from './engineering.service';
import { ruleOf } from './distribute';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, issues: string[] = []) => new ProblemException(400, 'validation', m, {}, issues.map((x) => ({ path: 'engineering', message: x })));
const state = (m: string, issues: string[] = []) => new ProblemException(409, 'invalid-state', m, {}, issues.map((x) => ({ path: 'engineering', message: x })));
const REV_OWNER = (id: string) => ({ module: 'engineering', type: 'revision', id });

export interface RuleInput { discipline?: string | null; docType?: string | null; purposes: IssuePurpose[]; recipientUserId?: string | null; recipientName?: string | null; role: DistRole; medium: DistMedium; copies?: number | null }
const copyOf = (c: Row) => ({ id: fromBin(c.id), documentId: fromBin(c.document_id), revisionId: fromBin(c.revision_id), transmittalId: fromBin(c.transmittal_id),
  userId: c.recipient_user_id ? fromBin(c.recipient_user_id) : null, name: c.recipient_name ?? null, role: c.role as DistRole, medium: c.medium as DistMedium, copies: c.copies === null ? null : Number(c.copies),
  sentOn: day(c.sent_on)!, ackOn: day(c.ack_on), ackBy: c.ack_by ? fromBin(c.ack_by) : null, ackRef: c.ack_ref ?? null, supersededOn: day(c.superseded_on),
  state: copyState({ ackOn: day(c.ack_on), supersededOn: day(c.superseded_on) }), version: Number(c.version) });

@Injectable()
export class DistributionService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(EngineeringService) private readonly eng: EngineeringService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /* ---------------------------------------------------------------- the matrix */
  async rules(ctx: RequestContext, projectId: string) {
    const a = await this.eng.access(ctx, projectId);
    const rows = (await a.db.selectFrom('eng_distribution_rules').selectAll().where('project_id', '=', toBin(projectId)).where('active', '=', true).orderBy('created_at').execute()).map(ruleOf);
    return { project: a.project, items: rows, names: await this.eng.names(rows.map((r) => r.userId ?? '')), can: { manage: a.manage } };
  }
  private async checked(ctx: RequestContext, b: RuleInput): Promise<DistRule> {
    const rule: DistRule = { discipline: b.discipline?.trim().toUpperCase() || null, docType: b.docType?.trim() || null, purposes: [...(b.purposes ?? [])], userId: b.recipientUserId || null, name: b.recipientName?.trim() || null,
      role: b.role, medium: b.medium, copies: b.copies ?? null };
    const issues = distRuleIssues(rule);
    if (issues.length) throw invalid('The rule is not complete', issues.map((x) => `dist:${x}`));
    /* a colleague is a member of the company */
    if (rule.userId && !(await this.company.activeMembers(this.database.tenant(ctx))).includes(rule.userId)) throw invalid('Not a colleague of this company', ['dist:recipient']);
    return rule;
  }
  async saveRule(ctx: RequestContext, projectId: string, b: RuleInput & { id?: string | null }): Promise<{ id: string }> {
    const a = await this.eng.access(ctx, projectId);
    if (!a.manage) throw denied('Keeping the distribution matrix');
    const r = await this.checked(ctx, b);
    const cols = { discipline: r.discipline, doc_type: r.docType, purposes: JSON.stringify(r.purposes), recipient_user_id: r.userId ? toBin(r.userId) : null, recipient_name: r.name, role: r.role, medium: r.medium, copies: r.copies };
    const id = b.id ?? uuidv7();
    await a.db.transaction().execute(async (trx) => {
      if (b.id) {
        const was = await trx.selectFrom('eng_distribution_rules').selectAll().where('id', '=', toBin(b.id)).where('project_id', '=', toBin(projectId)).where('active', '=', true).executeTakeFirst();
        if (!was) throw notFound();
        /* DEF-095: the rule as read, still in the matrix */
        const u = await trx.updateTable('eng_distribution_rules').set((eb) => ({ ...cols, history: this.eng.hist(was, a.me, 'change', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', was.id).where('version', '=', was.version).where('active', '=', true).executeTakeFirst();
        if (Number(u?.numUpdatedRows ?? 0) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
      } else {
        await trx.insertInto('eng_distribution_rules').values({ id: toBin(id), project_id: toBin(projectId), ...cols, active: true, history: this.eng.hist(null, a.me, 'create', null), created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: b.id ? 'engineering.distribution.changed' : 'engineering.distribution.added', objectModule: 'engineering', objectType: 'distribution-rule', objectId: id, projectId, changes: { ...r } });
    });
    return { id };
  }
  /* a rule leaves the matrix but stays on record; copies already made are not touched */
  async removeRule(ctx: RequestContext, id: string): Promise<void> {
    const db0 = this.database.tenant(ctx);
    const was = await db0.selectFrom('eng_distribution_rules').selectAll().where('id', '=', toBin(id)).where('active', '=', true).executeTakeFirst();
    if (!was) throw notFound();
    const a = await this.eng.access(ctx, fromBin(was.project_id));
    if (!a.manage) throw denied('Keeping the distribution matrix');
    await a.db.transaction().execute(async (trx) => {
      /* DEF-095: the rule as read, still in the matrix */
      const u = await trx.updateTable('eng_distribution_rules').set((eb) => ({ active: false, history: this.eng.hist(was, a.me, 'remove', null), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', was.id).where('version', '=', was.version).where('active', '=', true).executeTakeFirst();
      if (Number(u?.numUpdatedRows ?? 0) !== 1) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
      await this.audit.record(trx, ctx, { action: 'engineering.distribution.removed', objectModule: 'engineering', objectType: 'distribution-rule', objectId: id, projectId: a.project.id, changes: {} });
    });
  }

  /* ---------------------------------------------------------------- the copies */
  private async withDocs(db: Kysely<any>, rows: Row[]) {
    const docs = rows.length ? await db.selectFrom('eng_documents').select(['id', 'number', 'title', 'project_id']).where('id', 'in', [...new Map(rows.map((r) => [fromBin(r.document_id), r.document_id])).values()]).execute() : [];
    const revs = rows.length ? await db.selectFrom('eng_revisions').select(['id', 'code', 'purpose']).where('id', 'in', [...new Map(rows.flatMap((r) => [r.revision_id, r.superseded_by].filter(Boolean).map((b: Buffer) => [fromBin(b), b]))).values()]).execute() : [];
    const trs = rows.length ? await db.selectFrom('eng_transmittals').select(['id', 'number']).where('id', 'in', [...new Map(rows.map((r) => [fromBin(r.transmittal_id), r.transmittal_id])).values()]).execute() : [];
    const find = <T extends Row>(xs: T[], b: Buffer | null) => (b ? xs.find((x) => Buffer.compare(x.id, b) === 0) : undefined);
    return rows.map((c) => {
      const d = find(docs, c.document_id); const r = find(revs, c.revision_id); const s = find(revs, c.superseded_by ?? null);
      return { ...copyOf(c), number: d?.number ?? '', title: d?.title ?? '', rev: r?.code ?? '', purpose: (r?.purpose ?? null) as IssuePurpose | null, transmittal: find(trs, c.transmittal_id)?.number ?? null, supersededByRev: s?.code ?? null };
    });
  }
  /* who holds a transmittal's documents, for document control */
  async ofTransmittal(ctx: RequestContext, transmittalId: string) {
    const db0 = this.database.tenant(ctx);
    const t = await db0.selectFrom('eng_transmittals').select(['id', 'project_id']).where('id', '=', toBin(transmittalId)).executeTakeFirst();
    if (!t) throw notFound();
    const a = await this.eng.access(ctx, fromBin(t.project_id));
    const rows = await a.db.selectFrom('eng_copies').selectAll().where('transmittal_id', '=', t.id).orderBy('created_at').execute();
    const items = await this.withDocs(a.db, rows);
    return { items, names: await this.eng.names(items.flatMap((c) => [c.userId ?? '', c.ackBy ?? ''])), can: { record: a.send } };
  }
  /* who holds which revision of one document */
  async ofDocument(db: Kysely<any>, documentId: Buffer) {
    return this.withDocs(db, await db.selectFrom('eng_copies').selectAll().where('document_id', '=', documentId).orderBy('created_at', 'desc').limit(200).execute());
  }
  /* my copies, across projects: no engineering right needed for what was sent to me */
  async mine(ctx: RequestContext) {
    const me = this.eng.me(ctx);
    const db = this.database.tenant(ctx);
    const rows = await db.selectFrom('eng_copies').selectAll().where('recipient_user_id', '=', toBin(me)).orderBy('sent_on', 'desc').orderBy('created_at', 'desc').limit(500).execute();
    const items = await this.withDocs(db, rows);
    const projects = rows.length ? await db.selectFrom('core_projects').select(['id', 'code', 'name']).where('id', 'in', [...new Map(rows.map((r) => [fromBin(r.project_id), r.project_id])).values()]).execute() : [];
    const files = new Map<string, unknown[]>();
    for (const c of items.filter((x) => x.state !== 'superseded')) files.set(c.id, await this.documents.list(db, REV_OWNER(c.revisionId), 'attachment'));
    return { items: items.map((c) => { const p = projects.find((x) => fromBin(x.id) === fromBin(rows.find((r) => fromBin(r.id) === c.id)!.project_id)); return { ...c, project: p ? { code: p.code as string, name: p.name as string } : null, files: files.get(c.id) ?? [] }; }) };
  }
  async myFile(ctx: RequestContext, copyId: string, fileId: string) {
    const me = this.eng.me(ctx);
    const db = this.database.tenant(ctx);
    const c = await db.selectFrom('eng_copies').selectAll().where('id', '=', toBin(copyId)).executeTakeFirst();
    if (!c || !c.recipient_user_id || fromBin(c.recipient_user_id) !== me) throw notFound();
    /* an obsolete copy is kept from use (ISO 9001 7.5.3): its holder is pointed to the new revision */
    if (c.superseded_on) throw state('This copy is superseded by a later revision', ['copy:superseded']);
    return this.documents.read(ctx, fileId, REV_OWNER(fromBin(c.revision_id)));
  }
  /* the receipt: a colleague acknowledges their own copy today; document control records an outside party's */
  async ack(ctx: RequestContext, copyId: string, b: { ackOn?: string | null; ref?: string | null; expectedVersion: number }): Promise<void> {
    const me = this.eng.me(ctx);
    const db0 = this.database.tenant(ctx);
    const c = await db0.selectFrom('eng_copies').selectAll().where('id', '=', toBin(copyId)).executeTakeFirst();
    if (!c) throw notFound();
    const own = !!c.recipient_user_id && fromBin(c.recipient_user_id) === me;
    if (!own) {
      if (c.recipient_user_id) throw denied('A colleague acknowledges their own copy');
      const a = await this.eng.access(ctx, fromBin(c.project_id));
      if (!a.send) throw denied('Recording receipts');
    }
    const on = own ? today() : (b.ackOn ?? '');
    const issues = ackIssues({ sentOn: day(c.sent_on)!, ackOn: day(c.ack_on), supersededOn: day(c.superseded_on) }, on, today());
    if (issues.length) throw (issues.includes('date') && issues.length === 1 ? invalid('Give the day it was received', ['copy:date']) : state('This copy cannot be acknowledged', issues.map((x) => `copy:${x}`)));
    await db0.transaction().execute(async (trx) => {
      const n = await trx.updateTable('eng_copies').set((eb) => ({ ack_on: on, ack_by: toBin(me), ack_ref: own ? null : b.ref?.trim().slice(0, 120) || null, updated_by: toBin(me), version: eb('version', '+', 1) }))
        .where('id', '=', c.id).where('version', '=', b.expectedVersion).where('ack_on', 'is', null).executeTakeFirst();
      if (Number(n.numUpdatedRows) !== 1) throw new ProblemException(409, 'version-conflict', 'The copy was changed meanwhile; reload');
      await this.audit.record(trx, ctx, { action: 'engineering.copy.acknowledged', objectModule: 'engineering', objectType: 'copy', objectId: copyId, projectId: fromBin(c.project_id), changes: { on, own, ref: b.ref ?? null } });
    });
  }
}
