/* What the payroll services share (ADR-097): the rights by legal entity, the rules pack of the library with the company's
   overrides, the elements (statutory from the pack, the company's own), and the record of who saw salaries. Amounts and
   national ids never go into the audit trail or the logs: only counts, states and hashes. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { createHash } from 'node:crypto';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { canonicalJson, PAYROLL_SYSTEM_ELEMENTS, ruleBook, type LegalRulesPack, type PayElement, type RuleOverride } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuthzService } from '../../company-core/public-api';
import { GlobalLibraryService } from '../../platform/public-api';

export type Row = Record<string, any>;
export const PAY_RULES_KEY = 'legal.ir-payroll';
export const P = {
  view: 'hr.payroll.view-salaries', prepare: 'hr.payroll.prepare', approve: 'hr.payroll.approve', rules: 'hr.payroll.rules',
} as const;
export type PayRight = keyof typeof P;
export const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
export const day = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
export const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
export const sha = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex');
export const denied = (title: string) => new ProblemException(403, 'permission-denied', title);
export const conflict = (code: string, title: string, extra: Record<string, string> = {}) => new ProblemException(409, code, title, extra);
export const invalid = (path: string, code: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message: code }]);
export const notFound = () => new ProblemException(404, 'not-found', 'Not found');

export interface LoadedRules { pack: LegalRulesPack; versionNo: number; hash: string; validity: string; overrides: RuleOverride[]; book: ReturnType<typeof ruleBook>; elements: PayElement[] }

@Injectable()
export class PayCommon {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(GlobalLibraryService) private readonly library: GlobalLibraryService,
  ) {}
  db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw denied('Payroll is kept by people'); return ctx.actor.userId; }

  async can(ctx: RequestContext, le: string | null): Promise<Record<PayRight, boolean>> {
    const scope = { projectId: null, legalEntityId: le, orgUnitId: null } as never;
    const keys = Object.keys(P) as PayRight[];
    const got = await Promise.all(keys.map(async (k) => (await this.authz.check(ctx, P[k], scope)).allowed));
    return Object.fromEntries(keys.map((k, i) => [k, got[i]!])) as Record<PayRight, boolean>;
  }
  async must(ctx: RequestContext, le: string | null, k: PayRight): Promise<void> {
    if (!(await this.can(ctx, le))[k]) throw denied(`Needs ${P[k]}`);
  }

  /* the legal entity of a payroll: one of this company's, Iranian (ADR-079: the employer's country decides the law; no
     other country's rules are ever used) */
  async iranianEntity(db: Kysely<any>, le: string): Promise<Row> {
    const r = await db.selectFrom('core_legal_entities').selectAll().where('id', '=', toBin(le)).executeTakeFirst() as Row | undefined;
    if (!r) throw invalid('legalEntityId', 'unknown', 'A legal entity of this company');
    if (r.country !== 'IR') throw conflict('no-rules-for-country', 'PAX has no payroll rules for this legal entity\'s country yet');
    return r;
  }
  async entities(db: Kysely<any>): Promise<{ id: string; name: string; country: string }[]> {
    const rows = await db.selectFrom('core_legal_entities').select(['id', 'name', 'country']).orderBy('name').execute() as Row[];
    return rows.map((r) => ({ id: fromBin(r.id), name: String(r.name), country: String(r.country) }));
  }

  /* the rules pack as published in the library today, with this company's overrides and elements */
  async rules(db: Kysely<any>): Promise<LoadedRules> {
    const lib = await this.library.legalPack(PAY_RULES_KEY);
    if (!lib) throw conflict('no-rules', 'The payroll rules are not in the library yet');
    const pack = lib.payload as LegalRulesPack;
    const overrides = (await db.selectFrom('hr_pay_rule_overrides').selectAll().orderBy('valid_from').execute() as Row[])
      .map((r) => ({ key: String(r.rule_key), value: String(r.value), validFrom: day(r.valid_from)!, reason: String(r.reason) }));
    const own = (await db.selectFrom('hr_pay_elements').selectAll().where('active', '=', true).execute() as Row[])
      .map((r): PayElement => ({ code: String(r.code), label: json(r.label), kind: r.kind, insurable: !!r.insurable, taxable: !!r.taxable, role: String(r.role), lr: null }));
    return { pack, versionNo: lib.versionNo, hash: lib.hash, validity: lib.validity, overrides, book: ruleBook(pack, overrides), elements: [...pack.elements, ...PAYROLL_SYSTEM_ELEMENTS, ...own.filter((o) => !pack.elements.some((e) => e.code === o.code) && !PAYROLL_SYSTEM_ELEMENTS.some((e) => e.code === o.code))] };
  }

  /* F-077: the company's payroll settings (defaults when never set) */
  async settings(db: Kysely<any>): Promise<{ penaltyDeduct: boolean }> {
    const rows = await db.selectFrom('hr_pay_settings').select(['setting_key', 'value']).execute() as Row[];
    const v = (k: string) => { const r = rows.find((x) => x.setting_key === k); return r ? json<unknown>(r.value) : undefined; };
    return { penaltyDeduct: v('penalty-deduct') === true };
  }
  /* the detail code of an employee in the books (finance type employee): their staff code, else their record */
  static partyOf(e: Row): string { return `EMP-${String(e.staff_code ?? fromBin(e.id).slice(0, 8))}`.slice(0, 20); }

  /* who saw salaries: the viewer, what and whose; never the amounts */
  async logAccess(db: Kysely<any>, ctx: RequestContext, action: string, runId: string | Buffer | null, employeeId: string | Buffer | null): Promise<void> {
    const bin = (v: string | Buffer | null) => (v === null ? null : typeof v === 'string' ? toBin(v) : v);
    await db.insertInto('hr_pay_access_log').values({ id: toBin(uuidv7()), viewer_id: toBin(this.me(ctx)), action, run_id: bin(runId), employee_id: bin(employeeId), at: now() }).execute();
  }
}
