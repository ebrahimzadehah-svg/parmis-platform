/* Project costs into the books, step F-5a (ADR-070). The costs recorded on the projects of a legal entity
   (project-controls, read through its CostFeed) become system vouchers of that entity: one draft per cost, dated on the
   cost's date, from the most specific rule (accounts per project and cost account). What was booked is kept with a
   fingerprint; when the cost changes or is removed afterwards, a correction voucher for the difference only is made,
   dated on the booking date chosen. A cost in another currency than the book's waits (exchange: F-6); a closed period
   or an invalid line is reported, never forced. Rights: reading with any finance right, booking with
   finance.voucher.write, the rules with finance.chart.manage. Rules: @pax/domain project-costs.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { costCorrectionLines, costRuleFor, costSignature, costVoucherLines, postable, projectDetailCode, type CostRule, type CostState, type FedCost, type TreasuryLine } from '@pax/domain';
import { hasEntitlement, type RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { PlatformService } from '../../platform/public-api';
import { CostFeed, type FedProjectCost } from '../../project-controls/public-api';
import { FinanceService } from './finance.service';

type Row = Record<string, any>;
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const SOURCE = { sourceModule: 'project-controls', sourceType: 'project-cost' } as const;
interface Rule extends CostRule { id: string; key: string }
interface Posting { id: Buffer; costId: string; projectId: string; signature: string; lines: TreasuryLine[]; amount: string; removed: boolean; vouchers: string[] }

@Injectable()
export class ProjectCostService {
  constructor(
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(CostFeed) private readonly feed: CostFeed,
  ) {}

  private async enabled(ctx: RequestContext): Promise<boolean> {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    return !!snap && hasEntitlement(snap, 'project-controls');
  }
  private async rulesOf(db: Kysely<any>, le: string): Promise<Rule[]> {
    const rows = await db.selectFrom('fin_cost_rules').selectAll().where('legal_entity_id', '=', toBin(le)).where('active', '=', true).execute();
    return rows.map((r: Row) => ({ id: fromBin(r.id), key: r.rule_key, projectId: r.project_id ? fromBin(r.project_id) : null, costCode: r.cost_code ?? null, debitAccount: r.debit_account, advanceAccount: r.advance_account ?? null, creditAccount: r.credit_account, projectDetail: !!r.project_detail }));
  }
  private async postingsOf(db: Kysely<any>, le: string): Promise<Map<string, Posting>> {
    const rows = await db.selectFrom('fin_cost_postings').selectAll().where('legal_entity_id', '=', toBin(le)).execute();
    return new Map(rows.map((p: Row) => [fromBin(p.cost_id), { id: p.id, costId: fromBin(p.cost_id), projectId: fromBin(p.project_id), signature: p.signature, lines: json<TreasuryLine[]>(p.lines, []), amount: String(p.amount), removed: !!p.removed, vouchers: json<string[]>(p.vouchers, []) }]));
  }
  private async projectsOf(db: Kysely<any>, le: string) {
    const rows = await db.selectFrom('core_projects').select(['id', 'code', 'name']).where('legal_entity_id', '=', toBin(le)).orderBy('code').execute();
    return rows.map((p: Row) => ({ id: fromBin(p.id), code: String(p.code), name: String(p.name) }));
  }

  /* the state of one cost against the rules and what is booked */
  private stateOf(c: FedCost, p: Posting | undefined, rules: Rule[], book: { currency: string; decimals: number }): { state: CostState; lines: TreasuryLine[] | null } {
    if (p && !p.removed) return { state: p.signature === costSignature(c) ? 'booked' : 'changed', lines: null };
    if (c.currency !== book.currency) return { state: 'currency', lines: null };
    const rule = costRuleFor(rules, c.projectId, c.costCode);
    if (!rule || (c.advance && !rule.advanceAccount)) return { state: 'no-rule', lines: null };
    const lines = costVoucherLines(c, rule, book.decimals);
    return lines ? { state: 'ready', lines } : { state: 'invalid', lines: null };
  }

  async review(ctx: RequestContext, le: string, through: string | null) {
    const r = await this.finance.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    if (!(await this.enabled(ctx))) return { enabled: false, items: [], removed: [], rules: [], projects: [], counts: {}, can: { write: false, rules: false } };
    const book = await this.finance.bookOf(r.db, le);
    const [costs, postings, rules, projects] = await Promise.all([this.feed.costsOfEntity(ctx, le, through), this.postingsOf(r.db, le), this.rulesOf(r.db, le), this.projectsOf(r.db, le)]);
    const counts: Record<string, number> = {};
    const items = costs.map((c: FedProjectCost) => {
      const p = postings.get(c.id);
      const s = this.stateOf(c, p, rules, book);
      counts[s.state] = (counts[s.state] ?? 0) + 1;
      return { id: c.id, projectId: c.projectId, projectCode: c.projectCode, projectName: c.projectName, date: c.date, amount: new Decimal(c.amount).toFixed(book.decimals), currency: c.currency, costCode: c.costCode, description: c.description, vendor: c.vendor, reference: c.reference, advance: c.advance, state: s.state, booked: p && !p.removed ? new Decimal(p.amount).toFixed(book.decimals) : null, vouchers: p?.vouchers ?? [] };
    });
    /* booked costs that are gone from the project (any date: the filter by date does not hide them) */
    const all = through ? new Set((await this.feed.costsOfEntity(ctx, le, null)).map((c) => c.id)) : new Set(costs.map((c) => c.id));
    const removed = [...postings.values()].filter((p) => !p.removed && !all.has(p.costId)).map((p) => ({ id: p.costId, projectId: p.projectId, booked: new Decimal(p.amount).toFixed(book.decimals), vouchers: p.vouchers }));
    if (removed.length) counts.removed = removed.length;
    const rulesView = rules.map((x) => ({ ...x, projectCode: projects.find((p) => p.id === x.projectId)?.code ?? null }));
    return { enabled: true, currency: book.currency, items, removed, rules: rulesView, projects, counts, can: { write: r.write, rules: r.chart } };
  }

  async saveRule(ctx: RequestContext, le: string, b: { projectId: string | null; costCode: string | null; debitAccount: string; advanceAccount: string | null; creditAccount: string; projectDetail: boolean }): Promise<{ id: string }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.chart) throw new ProblemException(403, 'permission-denied', 'The chart and its rules');
    const book = await this.finance.bookOf(r.db, le);
    for (const [k, code] of [['debitAccount', b.debitAccount], ['creditAccount', b.creditAccount], ['advanceAccount', b.advanceAccount]] as const) {
      if (!code) continue;
      const a = await r.db.selectFrom('fin_accounts').select(['active', 'details']).where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
      if (!a?.active || !postable(code, book.standard)) throw new ProblemException(400, 'validation', 'An active ledger account of the last level', {}, [{ path: k, message: 'unknown' }]);
      /* a level the account requires must be one the rule fills (only the project, at level 1, on the debit side) */
      const uses = json<string[]>(a.details, []);
      const filled = (i: number) => i === 0 && k !== 'creditAccount' && b.projectDetail;
      const bad = uses.findIndex((u, i) => (u === 'required' && !filled(i)) || (u === 'none' && filled(i)));
      if (bad >= 0) throw new ProblemException(400, 'validation', `Account ${code} ${uses[bad] === 'required' ? 'requires' : 'takes no'} a detail at level ${bad + 1}; a project cost gives only the project`, {}, [{ path: k, message: `detail:${bad + 1}` }]);
    }
    if (b.projectId && !(await this.projectsOf(r.db, le)).some((p) => p.id === b.projectId)) throw new ProblemException(400, 'validation', 'A project of this company', {}, [{ path: 'projectId', message: 'unknown' }]);
    const key = `${b.projectId ?? '*'}|${b.costCode ?? '*'}`;
    const cur = await r.db.selectFrom('fin_cost_rules').select('id').where('legal_entity_id', '=', toBin(le)).where('rule_key', '=', key).executeTakeFirst();
    const id = cur ? fromBin(cur.id) : uuidv7();
    const values = { project_id: b.projectId ? toBin(b.projectId) : null, cost_code: b.costCode, debit_account: b.debitAccount, advance_account: b.advanceAccount, credit_account: b.creditAccount, project_detail: b.projectDetail, active: true, updated_by: toBin(r.me) };
    await r.db.transaction().execute(async (trx) => {
      if (cur) await trx.updateTable('fin_cost_rules').set((eb) => ({ ...values, version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('fin_cost_rules').values({ id: toBin(id), legal_entity_id: toBin(le), rule_key: key, ...values, created_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.cost-rule.saved', objectModule: 'finance', objectType: 'cost-rule', objectId: id, changes: b });
    });
    return { id };
  }

  async removeRule(ctx: RequestContext, le: string, id: string): Promise<void> {
    const r = await this.finance.rights(ctx, le);
    if (!r.chart) throw new ProblemException(403, 'permission-denied', 'The chart and its rules');
    await r.db.transaction().execute(async (trx) => {
      const n = await trx.updateTable('fin_cost_rules').set((eb) => ({ active: false, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', toBin(id)).where('legal_entity_id', '=', toBin(le)).where('active', '=', true).executeTakeFirst();
      if (!Number(n.numUpdatedRows)) throw new ProblemException(404, 'not-found', 'Not found');
      await this.audit.record(trx, ctx, { action: 'finance.cost-rule.removed', objectModule: 'finance', objectType: 'cost-rule', objectId: id, changes: {} });
    });
  }

  /* the project's detail, created when missing (never renamed here) */
  private async projectDetail(trx: Kysely<any>, le: string, me: string, c: FedProjectCost, lines: TreasuryLine[]) {
    const code = projectDetailCode(c.projectCode);
    if (!lines.some((l) => l.details[0] === code)) return;
    const cur = await trx.selectFrom('fin_details').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', code).executeTakeFirst();
    if (!cur) await this.finance.saveDetailIn(trx, le, me, code, c.projectName.slice(0, 200), 'project', null);
  }

  /* book every ready cost dated through a date, and correct every changed or removed one on that date */
  async book(ctx: RequestContext, le: string, through: string): Promise<{ booked: number; corrected: number; unchanged: number; failed: { id: string; reason: string }[] }> {
    const r = await this.finance.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    if (!(await this.enabled(ctx))) throw new ProblemException(409, 'not-enabled', 'This company has no project costs');
    const book = await this.finance.bookOf(r.db, le);
    const [costs, all, postings, rules] = await Promise.all([this.feed.costsOfEntity(ctx, le, through), this.feed.costsOfEntity(ctx, le, null), this.postingsOf(r.db, le), this.rulesOf(r.db, le)]);
    let booked = 0; let corrected = 0; let unchanged = 0; const failed: { id: string; reason: string }[] = [];
    const attempt = async (id: string, run: (trx: Kysely<any>) => Promise<void>) => {
      try { await r.db.transaction().execute(run); }
      catch (e) { if (e instanceof ProblemException) failed.push({ id, reason: e.slug }); else throw e; }
    };
    for (const c of costs) {
      const p = postings.get(c.id);
      const s = this.stateOf(c, p, rules, book);
      if (s.state === 'ready' && s.lines) {
        const lines = s.lines;
        await attempt(c.id, async (trx) => {
          await this.projectDetail(trx, le, r.me, c, lines);
          const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: c.date, description: `${c.projectCode} · ${c.description}`.slice(0, 1000), reference: c.reference, lines, ...SOURCE, sourceKey: `${c.id}:${p ? p.vouchers.length : 0}` });
          const row = { signature: costSignature(c), lines: JSON.stringify(lines), amount: new Decimal(c.amount).toString(), removed: false, vouchers: JSON.stringify([...(p?.vouchers ?? []), vid]), updated_by: toBin(r.me) };
          if (p) await trx.updateTable('fin_cost_postings').set((eb) => ({ ...row, version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
          else await trx.insertInto('fin_cost_postings').values({ id: toBin(uuidv7()), legal_entity_id: toBin(le), cost_id: toBin(c.id), project_id: toBin(c.projectId), ...row, created_by: toBin(r.me) }).execute();
        });
        if (!failed.some((f) => f.id === c.id)) booked++;
      } else if (s.state === 'changed' && p) {
        const rule = c.currency === book.currency ? costRuleFor(rules, c.projectId, c.costCode) : null;
        const should = rule && !(c.advance && !rule.advanceAccount) ? costVoucherLines(c, rule, book.decimals) : null;
        if (!should) { failed.push({ id: c.id, reason: c.currency !== book.currency ? 'currency' : 'no-rule' }); continue; }
        const fix = costCorrectionLines(p.lines, should, book.decimals, `${c.projectCode} · ${c.description}`.slice(0, 500));
        await attempt(c.id, async (trx) => {
          let vouchers = p.vouchers;
          if (fix.length) {
            await this.projectDetail(trx, le, r.me, c, fix);
            const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: through, description: `${c.projectCode} · ${c.description} · correction`.slice(0, 1000), reference: c.reference, lines: fix, ...SOURCE, sourceKey: `${c.id}:${p.vouchers.length}` });
            vouchers = [...vouchers, vid];
          }
          await trx.updateTable('fin_cost_postings').set((eb) => ({ signature: costSignature(c), lines: JSON.stringify(should), amount: new Decimal(c.amount).toString(), vouchers: JSON.stringify(vouchers), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
        });
        if (!failed.some((f) => f.id === c.id)) { if (fix.length) corrected++; else unchanged++; }
      }
    }
    /* removed from the project after booking: the whole booking is reversed on the date */
    const present = new Set(all.map((c) => c.id));
    for (const p of postings.values()) {
      if (p.removed || present.has(p.costId)) continue;
      const fix = costCorrectionLines(p.lines, [], book.decimals, 'removed');
      await attempt(p.costId, async (trx) => {
        let vouchers = p.vouchers;
        if (fix.length) {
          const vid = await this.finance.systemVoucher(trx, ctx, le, r.me, { date: through, description: `${p.lines[0]?.description ?? ''} · removed`.slice(0, 1000), reference: null, lines: fix, ...SOURCE, sourceKey: `${p.costId}:${p.vouchers.length}` });
          vouchers = [...vouchers, vid];
        }
        await trx.updateTable('fin_cost_postings').set((eb) => ({ removed: true, lines: JSON.stringify([]), amount: '0', vouchers: JSON.stringify(vouchers), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', p.id).execute();
      });
      if (!failed.some((f) => f.id === p.costId)) corrected++;
    }
    await this.audit.record(r.db, ctx, { action: 'finance.project-costs.booked', objectModule: 'finance', objectType: 'project-costs', objectId: le, changes: { through, booked, corrected, unchanged, failed: failed.length } });
    return { booked, corrected, unchanged, failed };
  }
}
