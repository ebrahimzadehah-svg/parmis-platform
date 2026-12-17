/* Cost control and earned value (PHASE6_PLAN 6.1 step PC-7; legacy cbs.js, evm.js). Per project: settings, cost accounts
   (CBS), commitments and recorded costs. Reading needs project-controls.cost.view and changing project-controls.cost.manage
   on THIS project. The figures themselves (budgets, CBS, EVM) are calculated by @pax/domain costPicture, here for the
   progress-point snapshot and in the browser for the page, so both always agree. Actual costs are recorded here until
   the finance module exists; then they will come from it. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { costPicture, type CalendarMode, type EacMethod, type ScheduledActivity, type ScheduleTotals } from '@pax/domain';
import type { CommitmentBody, CostAccountsBody, CostEntryBody, CostSettingsBody, RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { OutboxService } from '../../jobs/public-api';
import { PeriodService, periodClosed } from './period.service';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');

export interface CostSettingsView { baseCurrency: string; rates: Record<string, number>; eacMethod: EacMethod; etcManual: number | null; bacManual: number | null; advancesInAc: boolean; saved: boolean }
export interface CostAccountView { id: string; code: string; name: string; budgetMode: 'resources' | 'manual'; budgetManual: number | null; budgetChanges: number; etcManual: number | null; note: string | null }
export interface CommitmentView { id: string; kind: string; number: string; vendor: string; description: string | null; amount: number; currency: string; date: string; endDate: string | null; status: 'open' | 'closed' | 'cancelled'; costAccountId: string | null }
export interface CostEntryView { id: string; date: string; amount: number; currency: string; costAccountId: string | null; commitmentId: string | null; description: string; vendor: string | null; reference: string | null; advance: boolean; createdAt: string }

@Injectable()
export class CostService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(PeriodService) private readonly periods: PeriodService,
  ) {}

  /* PC-8: a cost dated on or before the closed date can be neither recorded, changed nor removed */
  private async checkLock(trx: Transaction<any>, projectId: string, ...dates: (string | null | undefined)[]) {
    const lock = await this.periods.lockOf(trx, projectId);
    if (lock && dates.some((d) => d && d <= lock)) throw periodClosed(lock);
  }

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  private async project(ctx: RequestContext, projectId: string, permission: string) {
    const p = await this.company.getProject(ctx, projectId);
    const record = { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    await this.authz.assert(ctx, permission, record);
    return record;
  }

  /* ---------- reading ---------- */
  private async settingsOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<CostSettingsView> {
    const s = await db.selectFrom('pc_cost_settings').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (s) return { baseCurrency: s.base_currency, rates: json<Record<string, number>>(s.rates), eacMethod: s.eac_method, etcManual: num(s.etc_manual), bacManual: num(s.bac_manual), advancesInAc: Boolean(s.advances_in_ac), saved: true };
    /* not set yet: the currency most of the project's resources use */
    const cur = await db.selectFrom('pc_resources').select('currency').where('project_id', '=', toBin(projectId)).execute();
    const n = new Map<string, number>(); cur.forEach((r) => n.set(r.currency, (n.get(r.currency) ?? 0) + 1));
    return { baseCurrency: [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'IRR', rates: {}, eacMethod: 'cpispi', etcManual: null, bacManual: null, advancesInAc: false, saved: false };
  }

  private async accountsOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<CostAccountView[]> {
    return (await db.selectFrom('pc_cost_accounts').selectAll().where('project_id', '=', toBin(projectId)).orderBy('sort').orderBy('code').execute())
      .map((a) => ({ id: fromBin(a.id), code: a.code, name: a.name, budgetMode: a.budget_mode, budgetManual: num(a.budget_manual), budgetChanges: Number(a.budget_changes), etcManual: num(a.etc_manual), note: a.note ?? null }));
  }

  private async commitmentsOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<CommitmentView[]> {
    return (await db.selectFrom('pc_commitments').selectAll().where('project_id', '=', toBin(projectId)).orderBy('date', 'desc').execute())
      .map((c) => ({ id: fromBin(c.id), kind: c.kind, number: c.number, vendor: c.vendor, description: c.description ?? null, amount: Number(c.amount), currency: c.currency, date: day(c.date)!, endDate: day(c.end_date), status: c.status, costAccountId: c.cost_account_id ? fromBin(c.cost_account_id) : null }));
  }

  private async costsOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<CostEntryView[]> {
    return (await db.selectFrom('pc_costs').selectAll().where('project_id', '=', toBin(projectId)).orderBy('date', 'desc').orderBy('created_at', 'desc').execute())
      .map((c) => ({ id: fromBin(c.id), date: day(c.date)!, amount: Number(c.amount), currency: c.currency, costAccountId: c.cost_account_id ? fromBin(c.cost_account_id) : null, commitmentId: c.commitment_id ? fromBin(c.commitment_id) : null,
        description: c.description, vendor: c.vendor ?? null, reference: c.reference ?? null, advance: Boolean(c.advance), createdAt: `${String(c.created_at).replace(' ', 'T')}Z` }));
  }

  async get(ctx: RequestContext, projectId: string) {
    const record = await this.project(ctx, projectId, 'project-controls.cost.view');
    const canEdit = (await this.authz.check(ctx, 'project-controls.cost.manage', record)).allowed;
    const db = this.db(ctx);
    return { settings: await this.settingsOf(db, projectId), accounts: await this.accountsOf(db, projectId), commitments: await this.commitmentsOf(db, projectId), costs: await this.costsOf(db, projectId), canEdit };
  }

  /* ---------- changing ---------- */
  async saveSettings(ctx: RequestContext, projectId: string, b: CostSettingsBody, actorUserId: string) {
    await this.project(ctx, projectId, 'project-controls.cost.manage');
    const rates = Object.fromEntries(Object.entries(b.rates).filter(([k]) => k !== b.baseCurrency));
    const v = { base_currency: b.baseCurrency, rates: JSON.stringify(rates), eac_method: b.eacMethod, etc_manual: b.etcManual, bac_manual: b.bacManual, advances_in_ac: b.advancesInAc, updated_at: instant(new Date()), updated_by: toBin(actorUserId) };
    await this.db(ctx).transaction().execute(async (trx) => {
      const s = await trx.selectFrom('pc_cost_settings').select('id').where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (s) await trx.updateTable('pc_cost_settings').set(v).where('id', '=', s.id).execute();
      else await trx.insertInto('pc_cost_settings').values({ id: toBin(uuidv7()), project_id: toBin(projectId), ...v, created_by: toBin(actorUserId) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.cost.settings-saved', objectModule: 'project-controls', objectType: 'cost-settings', objectId: projectId, projectId, changes: { baseCurrency: b.baseCurrency, rates, eacMethod: b.eacMethod, etcManual: b.etcManual, bacManual: b.bacManual, advancesInAc: b.advancesInAc } });
    });
  }

  async saveAccounts(ctx: RequestContext, projectId: string, b: CostAccountsBody, actorUserId: string) {
    await this.project(ctx, projectId, 'project-controls.cost.manage');
    const seen = new Set<string>();
    for (const a of b.accounts) { const k = a.code.toLowerCase(); if (seen.has(k)) throw new ProblemException(422, 'duplicate-code', 'Two cost accounts have the same code', {}, [{ path: 'code', message: a.code }]); seen.add(k); }
    await this.db(ctx).transaction().execute(async (trx) => {
      const existing = await trx.selectFrom('pc_cost_accounts').selectAll().where('project_id', '=', toBin(projectId)).forUpdate().execute();
      const keep = new Set(b.accounts.map((a) => a.id));
      const removed = existing.filter((a) => !keep.has(fromBin(a.id)));
      if (removed.length) {
        const ids = removed.map((a) => a.id);
        const usedC = await trx.selectFrom('pc_costs').select('cost_account_id').where('cost_account_id', 'in', ids).execute();
        const usedM = await trx.selectFrom('pc_commitments').select('cost_account_id').where('cost_account_id', 'in', ids).execute();
        const busy = new Set([...usedC, ...usedM].map((r) => fromBin(r.cost_account_id)));
        if (busy.size) throw new ProblemException(409, 'account-in-use', 'A cost account with costs or commitments cannot be removed', {}, removed.filter((a) => busy.has(fromBin(a.id))).map((a) => ({ path: 'accounts', message: a.code })));
        /* resources linked to a removed account simply lose the link */
        await trx.updateTable('pc_resources').set({ cost_account_id: null }).where('project_id', '=', toBin(projectId)).where('cost_account_id', 'in', ids).execute();
        await trx.deleteFrom('pc_cost_accounts').where('id', 'in', ids).execute();
      }
      const byId = new Map(existing.map((a) => [fromBin(a.id), a]));
      const now = instant(new Date());
      /* codes are unique per project: free the codes of accounts that change code before writing the new ones */
      for (const a of b.accounts) { const old = byId.get(a.id); if (old && old.code !== a.code) await trx.updateTable('pc_cost_accounts').set({ code: `~${fromBin(old.id).slice(0, 30)}` }).where('id', '=', old.id).execute(); }
      for (const [i, a] of b.accounts.entries()) {
        const v = { code: a.code, name: a.name, budget_mode: a.budgetMode, budget_manual: a.budgetManual ?? null, budget_changes: a.budgetChanges ?? 0, etc_manual: a.etcManual ?? null, note: a.note ?? null, sort: i };
        if (byId.has(a.id)) await trx.updateTable('pc_cost_accounts').set({ ...v, updated_at: now, updated_by: toBin(actorUserId) }).where('id', '=', toBin(a.id)).execute();
        else {
          try { await trx.insertInto('pc_cost_accounts').values({ id: toBin(a.id), project_id: toBin(projectId), ...v, created_by: toBin(actorUserId) }).execute(); }
          catch (e) { if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'An account id or code is already used'); throw e; }
        }
      }
      await this.audit.record(trx, ctx, { action: 'project-controls.cost.accounts-saved', objectModule: 'project-controls', objectType: 'cost-accounts', objectId: projectId, projectId, changes: { accounts: b.accounts.length, removed: removed.map((a) => a.code), budgets: b.accounts.map((a) => ({ code: a.code, mode: a.budgetMode, manual: a.budgetManual ?? null, changes: a.budgetChanges ?? 0 })) } });
    });
  }

  private async checkRefs(trx: Transaction<any>, projectId: string, accountId: string | null | undefined, commitmentId?: string | null) {
    if (accountId && !(await trx.selectFrom('pc_cost_accounts').select('id').where('id', '=', toBin(accountId)).where('project_id', '=', toBin(projectId)).executeTakeFirst())) throw new ProblemException(422, 'unknown-account', 'The cost account is not one of this project\'s');
    if (commitmentId && !(await trx.selectFrom('pc_commitments').select('id').where('id', '=', toBin(commitmentId)).where('project_id', '=', toBin(projectId)).executeTakeFirst())) throw new ProblemException(422, 'unknown-commitment', 'The commitment is not one of this project\'s');
  }

  async saveCommitment(ctx: RequestContext, projectId: string, id: string | null, b: CommitmentBody, actorUserId: string): Promise<{ id: string }> {
    await this.project(ctx, projectId, 'project-controls.cost.manage');
    return this.db(ctx).transaction().execute(async (trx) => {
      await this.checkRefs(trx, projectId, b.costAccountId);
      const v = { kind: b.kind, number: b.number, vendor: b.vendor, description: b.description ?? null, amount: b.amount, currency: b.currency, date: b.date, end_date: b.endDate ?? null, status: b.status, cost_account_id: b.costAccountId ? toBin(b.costAccountId) : null };
      let cid = id;
      if (id) {
        const r = await trx.updateTable('pc_commitments').set({ ...v, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
        if (!Number(r.numUpdatedRows)) throw notFound();
      } else { cid = uuidv7(); await trx.insertInto('pc_commitments').values({ id: toBin(cid), project_id: toBin(projectId), ...v, created_by: toBin(actorUserId) }).execute(); }
      await this.audit.record(trx, ctx, { action: id ? 'project-controls.commitment.updated' : 'project-controls.commitment.created', objectModule: 'project-controls', objectType: 'commitment', objectId: cid!, projectId, changes: { ...b } });
      return { id: cid! };
    });
  }

  async deleteCommitment(ctx: RequestContext, projectId: string, id: string) {
    await this.project(ctx, projectId, 'project-controls.cost.manage');
    await this.db(ctx).transaction().execute(async (trx) => {
      const c = await trx.selectFrom('pc_commitments').selectAll().where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
      if (!c) throw notFound();
      if (await trx.selectFrom('pc_costs').select('id').where('commitment_id', '=', c.id).executeTakeFirst()) throw new ProblemException(409, 'commitment-in-use', 'Costs are recorded against this commitment; cancel it instead');
      await trx.deleteFrom('pc_commitments').where('id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.commitment.deleted', objectModule: 'project-controls', objectType: 'commitment', objectId: id, projectId, changes: { number: c.number, vendor: c.vendor, amount: Number(c.amount), currency: c.currency } });
    });
  }

  async saveCost(ctx: RequestContext, projectId: string, id: string | null, b: CostEntryBody, actorUserId: string): Promise<{ id: string }> {
    await this.project(ctx, projectId, 'project-controls.cost.manage');
    return this.db(ctx).transaction().execute(async (trx) => {
      await this.checkRefs(trx, projectId, b.costAccountId, b.commitmentId);
      const old = id ? await trx.selectFrom('pc_costs').select('date').where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst() : null;
      await this.checkLock(trx, projectId, b.date, day(old?.date));
      const v = { date: b.date, amount: b.amount, currency: b.currency, cost_account_id: b.costAccountId ? toBin(b.costAccountId) : null, commitment_id: b.commitmentId ? toBin(b.commitmentId) : null, description: b.description, vendor: b.vendor ?? null, reference: b.reference ?? null, advance: b.advance ?? false };
      let cid = id;
      if (id) {
        const r = await trx.updateTable('pc_costs').set({ ...v, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
        if (!Number(r.numUpdatedRows)) throw notFound();
      } else { cid = uuidv7(); await trx.insertInto('pc_costs').values({ id: toBin(cid), project_id: toBin(projectId), ...v, created_by: toBin(actorUserId) }).execute(); }
      await this.audit.record(trx, ctx, { action: id ? 'project-controls.cost.updated' : 'project-controls.cost.recorded', objectModule: 'project-controls', objectType: 'cost', objectId: cid!, projectId, changes: { ...b } });
      if (!id) await this.outbox.publish(trx, ctx, { type: 'project-controls.cost.recorded', aggregateType: 'project', aggregateId: projectId, payload: { projectId, date: b.date, amount: b.amount, currency: b.currency, advance: b.advance ?? false } });
      return { id: cid! };
    });
  }

  async deleteCost(ctx: RequestContext, projectId: string, id: string) {
    await this.project(ctx, projectId, 'project-controls.cost.manage');
    await this.db(ctx).transaction().execute(async (trx) => {
      const c = await trx.selectFrom('pc_costs').selectAll().where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
      if (!c) throw notFound();
      await this.checkLock(trx, projectId, day(c.date));
      await trx.deleteFrom('pc_costs').where('id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.cost.deleted', objectModule: 'project-controls', objectType: 'cost', objectId: id, projectId, changes: { date: day(c.date), amount: Number(c.amount), currency: c.currency, description: c.description } });
    });
  }

  /* ---------- the earned value of a data date, kept with its progress point ---------- */
  async snapshot(trx: Transaction<any>, projectId: string, s: { start: string; calendar: CalendarMode; holidays: string[]; dataDate: string },
    result: { activities: ScheduledActivity[]; totals: ScheduleTotals }, acts: { id: string; internalDays: number | null; resources: { resourceId: string; unitsPerDay: number | null; quantity: number | null }[] }[]) {
    const settings = await this.settingsOf(trx, projectId);
    const accounts = await this.accountsOf(trx, projectId);
    const res = await trx.selectFrom('pc_resources').selectAll().where('project_id', '=', toBin(projectId)).execute();
    if (!res.length && !accounts.length && !settings.bacManual) return null;
    const oh = await trx.selectFrom('pc_resource_overheads').selectAll().where('project_id', '=', toBin(projectId)).execute();
    const byAct = new Map(acts.map((a) => [a.id, a]));
    const p = costPicture({
      base: settings.baseCurrency, rates: settings.rates, method: settings.eacMethod, etcManual: settings.etcManual, bacManual: settings.bacManual, advancesInAc: settings.advancesInAc, accounts,
      resources: res.map((r) => ({ id: fromBin(r.id), code: r.code, name: r.name, kind: r.kind, unit: r.unit, unitPrice: num(r.unit_price), currency: r.currency, capacity: num(r.capacity), accountId: r.cost_account_id ? fromBin(r.cost_account_id) : null })),
      commitments: (await this.commitmentsOf(trx, projectId)).map((c) => ({ id: c.id, accountId: c.costAccountId, amount: c.amount, currency: c.currency, status: c.status })),
      costs: (await this.costsOf(trx, projectId)).map((c) => ({ date: c.date, amount: c.amount, currency: c.currency, accountId: c.costAccountId, commitmentId: c.commitmentId, advance: c.advance })),
      schedule: {
        calendar: { mode: s.calendar, holidays: s.holidays }, start: s.start, dataDate: s.dataDate, totals: result.totals,
        overheads: oh.map((o) => ({ resourceId: fromBin(o.resource_id), unitsPerDay: Number(o.units_per_day), from: day(o.from_date), to: day(o.to_date) })),
        activities: result.activities.map((r) => ({ result: r, internalDays: byAct.get(r.id)?.internalDays ?? null, assignments: (byAct.get(r.id)?.resources ?? []).map((x) => ({ resourceId: x.resourceId, unitsPerDay: x.unitsPerDay, quantity: x.quantity })) })),
      },
    });
    const e = p.evm?.evm; if (!e) return null;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    return { currency: settings.baseCurrency, bac: r2(e.BAC), pv: r2(e.PV), ev: r2(e.EV), ac: r2(e.AC), eac: e.EAC === null ? null : r2(e.EAC) };
  }
}
