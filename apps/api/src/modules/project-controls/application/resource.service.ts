/* Resources (PHASE6_PLAN 6.1 step PC-6). Two lists in one table:
   - the company's resource library (project_id empty): the price book every project and, later, every tender estimate
     starts from; managed with project-controls.resources.manage at company scope;
   - a project's resources: copied from the library or made in the project; managed with the same permission on THIS
     project. Overhead resources (a number per working day over a date range) belong to the project.
   Prices and costs are seen only with project-controls.cost.view; a save by someone without it keeps the stored prices.
   A resource still used by an activity or by an overhead row is not removed (409 resource-in-use). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { RequestContext, SaveProjectResourcesBody, SaveResourceLibraryBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export interface ResourceView {
  id: string; libraryId: string | null; code: string; name: string; kind: string; unit: string;
  /* null when unknown or when the caller may not see prices (then priceHidden) */
  unitPrice: number | null; currency: string; capacity: number | null; group: string | null; note: string | null; active: boolean;
  costAccountId: string | null;
}
export interface OverheadView { resourceId: string; unitsPerDay: number; from: string | null; to: string | null; note: string | null }

type Item = SaveResourceLibraryBody['resources'][number] & { libraryId?: string | null };

@Injectable()
export class ResourceService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  private static view(r: Record<string, any>, prices: boolean): ResourceView {
    return {
      id: fromBin(r.id), libraryId: r.library_id ? fromBin(r.library_id) : null, code: r.code, name: r.name, kind: r.kind, unit: r.unit,
      unitPrice: prices ? num(r.unit_price) : null, currency: r.currency, capacity: num(r.capacity), group: r.group_name ?? null, note: r.note ?? null, active: Boolean(r.active),
      costAccountId: r.cost_account_id ? fromBin(r.cost_account_id) : null,
    };
  }

  /* used by the schedule read: the project's resources and overhead, prices only when allowed */
  async ofProject(db: Kysely<any> | Transaction<any>, projectId: string, prices: boolean): Promise<{ resources: ResourceView[]; overheads: OverheadView[] }> {
    const rows = await db.selectFrom('pc_resources').selectAll().where('project_id', '=', toBin(projectId)).orderBy('sort').orderBy('code').execute();
    const oh = await db.selectFrom('pc_resource_overheads').selectAll().where('project_id', '=', toBin(projectId)).orderBy('sort').execute();
    return {
      resources: rows.map((r) => ResourceService.view(r, prices)),
      overheads: oh.map((o) => ({ resourceId: fromBin(o.resource_id), unitsPerDay: Number(o.units_per_day), from: day(o.from_date), to: day(o.to_date), note: o.note ?? null })),
    };
  }

  /* ---------- company library ---------- */
  async library(ctx: RequestContext) {
    await this.authz.assert(ctx, 'project-controls.resources.manage');
    const prices = (await this.authz.check(ctx, 'project-controls.cost.view')).allowed;
    const canEdit = (await this.authz.check(ctx, 'project-controls.resources.manage', {})).allowed;
    const rows = await this.db(ctx).selectFrom('pc_resources').selectAll().where('project_id', 'is', null).orderBy('sort').orderBy('code').execute();
    return { items: rows.map((r) => ResourceService.view(r, prices)), canEdit, canCost: prices };
  }

  async saveLibrary(ctx: RequestContext, body: SaveResourceLibraryBody, actorUserId: string): Promise<{ count: number }> {
    /* the library is the company's: only a grant at company scope may change it (a project-scoped planner gets 403) */
    if (!(await this.authz.check(ctx, 'project-controls.resources.manage', {})).allowed) throw new ProblemException(403, 'permission-denied', 'Changing the company resource library needs this permission for the whole company');
    const prices = (await this.authz.check(ctx, 'project-controls.cost.view')).allowed;
    return this.db(ctx).transaction().execute(async (trx) => {
      const changes = await this.upsert(trx, null, body.resources, prices, actorUserId);
      await this.audit.record(trx, ctx, { action: 'project-controls.resource-library.saved', objectModule: 'project-controls', objectType: 'resource-library', objectId: ctx.tenantId!, changes });
      return { count: body.resources.length };
    });
  }

  /* ---------- project resources ---------- */
  async saveProject(ctx: RequestContext, projectId: string, body: SaveProjectResourcesBody, actorUserId: string): Promise<{ count: number }> {
    const p = await this.company.getProject(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.resources.manage', { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId });
    const prices = (await this.authz.check(ctx, 'project-controls.cost.view', { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId })).allowed;
    const ids = new Set(body.resources.map((r) => r.id));
    const accIds = [...new Set(body.resources.map((r) => r.costAccountId).filter(Boolean) as string[])];
    if (accIds.length) {
      const known = new Set((await this.db(ctx).selectFrom('pc_cost_accounts').select('id').where('project_id', '=', toBin(projectId)).where('id', 'in', accIds.map(toBin)).execute()).map((a) => fromBin(a.id)));
      if (accIds.some((a) => !known.has(a))) throw new ProblemException(422, 'unknown-account', 'A resource names a cost account that is not one of this project\'s');
    }
    const bad = body.overheads.filter((o) => !ids.has(o.resourceId));
    if (bad.length) throw new ProblemException(422, 'unknown-resource', 'An overhead row names a resource that is not in the list', {}, bad.map((o) => ({ path: 'overheads', message: o.resourceId })));
    return this.db(ctx).transaction().execute(async (trx) => {
      await trx.deleteFrom('pc_resource_overheads').where('project_id', '=', toBin(projectId)).execute();
      const changes = await this.upsert(trx, projectId, body.resources, prices, actorUserId);
      if (body.overheads.length) {
        await trx.insertInto('pc_resource_overheads').values(body.overheads.map((o, i) => ({
          id: toBin(uuidv7()), project_id: toBin(projectId), resource_id: toBin(o.resourceId), units_per_day: o.unitsPerDay, from_date: o.from, to_date: o.to, note: o.note ?? null, sort: i,
        }))).execute();
      }
      await this.audit.record(trx, ctx, { action: 'project-controls.resources.saved', objectModule: 'project-controls', objectType: 'project-resources', objectId: projectId, projectId, changes: { ...changes, overheads: body.overheads.length } });
      return { count: body.resources.length };
    });
  }

  /* insert, update and remove so the stored list equals the body; returns what changed (for the audit) */
  private async upsert(trx: Transaction<any>, projectId: string | null, items: Item[], prices: boolean, actorUserId: string) {
    const scope = (q: any) => (projectId ? q.where('project_id', '=', toBin(projectId)) : q.where('project_id', 'is', null));
    const seen = new Set<string>();
    for (const r of items) {
      const k = r.code.toLowerCase();
      if (seen.has(k)) throw new ProblemException(422, 'duplicate-code', 'Two resources have the same code', {}, [{ path: 'code', message: r.code }]);
      seen.add(k);
    }
    const existing = await scope(trx.selectFrom('pc_resources').selectAll()).execute() as Record<string, any>[];
    const byId = new Map(existing.map((r) => [fromBin(r.id), r]));
    const keep = new Set(items.map((r) => r.id));
    const removed = existing.filter((r) => !keep.has(fromBin(r.id)));
    if (removed.length) {
      const ids = removed.map((r) => r.id);
      /* overhead rows of the project were replaced before this; assignments belong to the schedule */
      const used = await trx.selectFrom('pc_assignments').select('resource_id').where('resource_id', 'in', ids).execute();
      const busy = new Set(used.map((u) => fromBin(u.resource_id)));
      if (busy.size) throw new ProblemException(409, 'resource-in-use', 'A resource used by activities cannot be removed', {}, removed.filter((r) => busy.has(fromBin(r.id))).map((r) => ({ path: 'resources', message: r.code })));
      await trx.deleteFrom('pc_resources').where('id', 'in', ids).execute();
    }
    const now = instant(new Date());
    let added = 0; let changed = 0; let priced = 0;
    /* a new project resource taken from the library brings the library's price when the caller may not set one */
    const libIds = items.filter((r) => r.libraryId && !byId.has(r.id)).map((r) => toBin(r.libraryId!));
    const lib = libIds.length ? new Map((await trx.selectFrom('pc_resources').select(['id', 'unit_price']).where('project_id', 'is', null).where('id', 'in', libIds).execute()).map((r) => [fromBin(r.id), num(r.unit_price)])) : new Map<string, number | null>();
    for (const [i, r] of items.entries()) {
      const old = byId.get(r.id);
      const price = prices && r.unitPrice !== undefined ? r.unitPrice : old ? num(old.unit_price) : r.libraryId ? lib.get(r.libraryId) ?? null : null;
      const v = {
        library_id: r.libraryId ? toBin(r.libraryId) : null, code: r.code, name: r.name, kind: r.kind, unit: r.unit, unit_price: price, currency: r.currency,
        capacity: r.capacity ?? null, group_name: r.group ?? null, note: r.note ?? null, active: r.active ?? true, sort: i,
        /* the cost account (PC-7) only exists in a project; left out: unchanged */
        ...(projectId && r.costAccountId !== undefined ? { cost_account_id: r.costAccountId ? toBin(r.costAccountId) : null } : {}),
      };
      if (old) {
        const before = num(old.unit_price);
        await trx.updateTable('pc_resources').set({ ...v, updated_at: now, updated_by: toBin(actorUserId) }).where('id', '=', old.id).execute();
        changed++; if (before !== price) priced++;
      } else {
        try {
          await trx.insertInto('pc_resources').values({ id: toBin(r.id), project_id: projectId ? toBin(projectId) : null, ...v, created_by: toBin(actorUserId) }).execute();
        } catch (e) {
          if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'A resource id is already used elsewhere');
          throw e;
        }
        added++;
      }
    }
    return { added, updated: changed, removed: removed.map((r) => r.code), pricesChanged: priced };
  }
}
