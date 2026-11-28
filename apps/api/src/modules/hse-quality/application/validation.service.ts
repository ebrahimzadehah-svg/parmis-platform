/* Specialist validation register (ADR-047 phase 6; docs/architecture/SPECIALIST_VALIDATION_PLAN.md). The company records
   the reviews its specialists (lawyers, HSE and process-safety specialists, its own HSE manager) made of what PAX ships:
   the reporting rules, the indicator definitions, the classification, the incident procedures and the acceptance
   scenarios. Each review is of one version, never changed, with its evidence; it is recorded by a person with the right
   to manage the safety records company-wide, who confirms it is the specialist's own conclusion. Nothing automated
   records a review, and PAX never shows an item as validated without one. Rules: @pax/domain validation.ts. */
import { Inject, Injectable } from '@nestjs/common';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkReview, localParts, SPECIALIST_OF, validationCatalogue, validationStatus, validationSummary, type ValidationGroup, type ValidationItem, type Verdict } from '@pax/domain';
import type { RequestContext, ValidationReviewBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CalendarService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';
import { HseService } from './hse.service';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const OWNER = (id: string) => ({ module: 'hse-quality', type: 'validation-review', id });
const MESSAGES: Record<string, string> = {
  reviewer: 'Name the specialist', qualification: 'Give the specialist\'s qualification', version: 'The item changed since: review its current version',
  future: 'A review is of today or before', remarks: 'Give the remarks of the specialist', confirmation: 'Confirm that this is the specialist\'s own conclusion',
};

export interface ReviewView {
  id: string; group: ValidationGroup; itemId: string; version: string; reviewerName: string; reviewerUserId: string | null; qualification: string; organisation: string | null; jurisdiction: string | null;
  verdict: Verdict; remarks: string | null; reviewedOn: string; recordedBy: string; recordedAt: string | null;
}

@Injectable()
export class ValidationService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(HseService) private readonly hse: HseService,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw new ProblemException(403, 'permission-denied', 'Reviews are recorded by people'); return ctx.actor.userId; }
  private async canRecord(ctx: RequestContext) {
    return (await this.authz.check(ctx, 'hse-quality.record.manage', COMPANY)).allowed || (await this.authz.check(ctx, 'company-core.profile.manage', COMPANY)).allowed;
  }
  private review(r: Row): ReviewView {
    return {
      id: fromBin(r.id), group: r.item_group, itemId: r.item_id, version: r.item_version, reviewerName: r.reviewer_name, reviewerUserId: r.reviewer_user_id ? fromBin(r.reviewer_user_id) : null,
      qualification: r.qualification, organisation: r.organisation ?? null, jurisdiction: r.jurisdiction ?? null, verdict: r.verdict, remarks: r.remarks ?? null, reviewedOn: day(r.reviewed_on)!,
      recordedBy: fromBin(r.recorded_by), recordedAt: iso(r.recorded_at),
    };
  }
  private async reviews(ctx: RequestContext): Promise<ReviewView[]> {
    const rows = await this.database.tenant(ctx).selectFrom('hse_validation_reviews').selectAll().orderBy('reviewed_on', 'desc').orderBy('recorded_at', 'desc').execute();
    return rows.map((r) => this.review(r));
  }
  private itemOf(group: string, id: string): ValidationItem {
    const i = validationCatalogue().find((x) => x.group === group && x.id === id);
    if (!i) throw new ProblemException(404, 'not-found', 'Not found');
    return i;
  }

  /* every item with its state for the company (read by everyone who uses the safety module) */
  async list(ctx: RequestContext) {
    this.me(ctx);
    const all = await this.reviews(ctx);
    const items = validationCatalogue().map((i) => {
      const mine = all.filter((r) => r.group === i.group && r.itemId === i.id);
      const status = validationStatus(i, mine);
      const latest = mine.find((r) => r.version === i.version) ?? mine[0] ?? null;
      return { ...i, status, latest, reviews: mine.length };
    });
    return { items, summary: validationSummary(items), specialists: SPECIALIST_OF, can: { record: await this.canRecord(ctx) } };
  }

  /* the state of each item of one group, for the screens that show them (reporting rules, indicator definitions) */
  async statusOf(ctx: RequestContext, group: ValidationGroup): Promise<Map<string, { status: ReturnType<typeof validationStatus>; reviewer: string | null; on: string | null }>> {
    const all = (await this.reviews(ctx)).filter((r) => r.group === group);
    const out = new Map<string, { status: ReturnType<typeof validationStatus>; reviewer: string | null; on: string | null }>();
    for (const i of validationCatalogue().filter((x) => x.group === group)) {
      const mine = all.filter((r) => r.itemId === i.id);
      const cur = mine.find((r) => r.version === i.version);
      out.set(i.id, { status: validationStatus(i, mine), reviewer: cur ? `${cur.reviewerName} (${cur.qualification})` : null, on: cur?.reviewedOn ?? null });
    }
    return out;
  }

  async get(ctx: RequestContext, group: string, id: string) {
    this.me(ctx);
    const item = this.itemOf(group, id);
    const db = this.database.tenant(ctx);
    const mine = (await this.reviews(ctx)).filter((r) => r.group === item.group && r.itemId === item.id);
    const files = Object.fromEntries(await Promise.all(mine.map(async (r) => [r.id, await this.documents.list(db, OWNER(r.id), 'attachment')] as const)));
    return { item, status: validationStatus(item, mine), reviews: mine.map((r) => ({ ...r, current: r.version === item.version, files: files[r.id] ?? [] })), specialist: SPECIALIST_OF[item.group], can: { record: await this.canRecord(ctx) }, names: await this.hse.names(mine.flatMap((r) => [r.recordedBy, r.reviewerUserId ?? ''])) };
  }

  async record(ctx: RequestContext, group: string, id: string, b: ValidationReviewBody): Promise<{ id: string }> {
    const me = this.me(ctx);
    if (!(await this.canRecord(ctx))) throw new ProblemException(403, 'permission-denied', 'Recording a specialist review needs the right to manage the safety records of the whole company');
    const item = this.itemOf(group, id);
    const db = this.database.tenant(ctx);
    const today = localParts(Date.now() + 0, (await this.calendars.company(db)).timeZone).date;
    const issue = checkReview({ ...b, remarks: b.remarks ?? null }, item, today);
    if (issue) throw new ProblemException(issue === 'version' ? 409 : 400, issue === 'version' ? 'stale-version' : 'validation', MESSAGES[issue]!, {}, [{ path: issue === 'reviewer' ? 'reviewerName' : issue === 'future' ? 'reviewedOn' : issue === 'confirmation' ? 'confirmed' : issue, message: issue }]);
    if (b.reviewerUserId) {
      const m = await db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(b.reviewerUserId)).where('status', '=', 'active').executeTakeFirst();
      if (!m) throw new ProblemException(400, 'validation', 'The reviewer must be an active member', {}, [{ path: 'reviewerUserId', message: 'member' }]);
    }
    const rid = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('hse_validation_reviews').values({
        id: toBin(rid), item_group: item.group, item_id: item.id, item_version: item.version, reviewer_name: b.reviewerName.trim(), reviewer_user_id: b.reviewerUserId ? toBin(b.reviewerUserId) : null,
        qualification: b.qualification.trim(), organisation: b.organisation?.trim() || null, jurisdiction: b.jurisdiction ?? null, verdict: b.verdict, remarks: b.remarks?.trim() || null,
        reviewed_on: b.reviewedOn, recorded_by: toBin(me), recorded_at: instant(new Date()),
      }).execute();
      if (b.fileIds.length) await this.documents.sync(trx, ctx, OWNER(rid), 'attachment', b.fileIds);
      await this.audit.record(trx, ctx, { action: 'hse.validation.reviewed', objectModule: 'hse-quality', objectType: 'validation-review', objectId: rid, changes: { item: `${item.group}:${item.id}`, version: item.version, verdict: b.verdict, reviewer: b.reviewerName, qualification: b.qualification, files: b.fileIds.length } });
    });
    return { id: rid };
  }

  async readFile(ctx: RequestContext, reviewId: string, fileId: string) {
    this.me(ctx);
    return this.documents.read(ctx, fileId, OWNER(reviewId), { log: true });
  }
}
