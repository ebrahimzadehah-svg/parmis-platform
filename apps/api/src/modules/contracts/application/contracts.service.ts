/* Contracts (F-11a, ADR-090): contracts with the client and with subcontractors, their items, revisions and ceiling,
   the deduction rules, and the progress certificates. Rights by place (the contract's legal entity and project):
   contracts.contract.view / manage, contracts.revision.approve, contracts.certificate.prepare / approve and
   contracts.rates.view for the unit prices of subcontracts. The rules are pure, in @pax/domain contracts.ts. With
   finance (entitled, and the legal entity keeps books) an approved certificate asks finance for its voucher by role
   (requestPosting), in the same transaction; without it the certificate is approved and printed all the same. */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { billable, cellKey, expectedLoss, localDay, positionRoles, reconcileContract, retentionHeld, type ExpectedLoss, workCredit, type ContractReconciled, certifyIssue, type PayRule, clearanceOverdue, finalHeld, advanceCap, advanceInvoice, advanceRoles, heldByKind, depositReleaseIssue, releaseRoles, releaseMethodIssue, advanceGuaranteeAdvice, advanceGuaranteeIssue, clearanceScopeIssue, type ReleaseKind, type ReleaseMethod, certificate, certificateInvoice, certificateRoles, contractCeiling, projectDetailCode, ruleIssue, type CertificateLine, type CertificateResult, type ContractDirection, type ContractItem, type ContractKind, type DeductionKind, type DeductionRule, type RoleLine } from '@pax/domain';
import { hasEntitlement, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, applyScope } from '../../company-core/public-api';
import { PlatformService } from '../../platform/public-api';
import { FinanceService, GuaranteeService, InvoiceHoldRegistry, InvoiceService } from '../../finance/public-api';
import { SiteDayRegistry, SiteService } from '../../site/public-api';
import { QualityService } from '../../quality/public-api';
import { CostFeed, ProgressCellService } from '../../project-controls/public-api';

type Row = Record<string, any>;
const P = { view: 'contracts.contract.view', manage: 'contracts.contract.manage', revise: 'contracts.revision.approve', prepare: 'contracts.certificate.prepare', approve: 'contracts.certificate.approve', rates: 'contracts.rates.view' } as const;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const num = /^\d{1,20}(\.\d{1,6})?$/;

export interface ContractBody { legalEntityId: string; projectId?: string | null; direction: ContractDirection; kind: ContractKind; code: string; title: string; partyCode: string; partyName?: string | null; currency: string; initialAmount: string; startsOn?: string | null; endsOn?: string | null; allowancePct?: string; note?: string | null }
export interface ItemBody { code: string; description: string; unit: string; quantity: string; unitPrice: string; lumpSum?: boolean; /* F-11b-0: the rule of payment; none = typed by hand */ payRule?: PayRule | null }
export interface LinkBody { itemCode: string; workItemId: string; componentIds?: string[] | null; placeIds?: string[] | null; factor?: string; shares?: Record<string, number> | null }
export interface RuleBody { code: string; kind: DeductionKind; ratePct: string; cap?: string | null }
export interface RevisionBody { kind: 'amendment' | 'addendum' | 'work-order' | 'minutes'; amountChange: string; daysChange?: number; reason: string; items?: ItemBody[] }

interface Rights { db: Kysely<any>; me: string; view: boolean; manage: boolean; revise: boolean; prepare: boolean; approve: boolean; rates: boolean }

@Injectable()
export class ContractsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(InvoiceService) private readonly invoices: InvoiceService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(QualityService) private readonly quality: QualityService,
    @Inject(ProgressCellService) private readonly cells: ProgressCellService,
    @Inject(CostFeed) private readonly costs: CostFeed,
    @Inject(InvoiceHoldRegistry) holds: InvoiceHoldRegistry,
    @Inject(GuaranteeService) private readonly guarantees: GuaranteeService,
    @Inject(SiteDayRegistry) day: SiteDayRegistry,
  ) {
    /* F-020: the daily report records a subcontractor's work against the lines of its signed subcontract (no prices) */
    day.registerSubcontracts({ ofProject: (db, p) => this.subcontractsOf(db, p) });
    /* C-09: a subcontractor's final installment is held in finance until the contract's clearance is approved */
    holds.register('contracts', (db, le, items) => this.heldInvoices(db, items));
  }

  async subcontractsOf(db: Kysely<any>, projectId: string) {
    const cs = await db.selectFrom('con_contracts').select(['id', 'code', 'title', 'party_code', 'party_name']).where('project_id', '=', toBin(projectId)).where('direction', '=', 'subcontract').where('state', '=', 'signed').orderBy('code').limit(500).execute() as Row[];
    if (!cs.length) return [];
    const items = await db.selectFrom('con_items').select(['contract_id', 'code', 'description', 'unit', 'quantity', 'sort']).where('contract_id', 'in', cs.map((c) => c.id)).orderBy('sort').execute() as Row[];
    return cs.map((c) => ({ id: fromBin(c.id), code: c.code, title: c.title, party: c.party_name ?? c.party_code,
      items: items.filter((i) => fromBin(i.contract_id) === fromBin(c.id)).map((i) => ({ code: i.code, description: i.description, unit: i.unit, quantity: new Decimal(String(i.quantity)).toString() })) }));
  }

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Contracts are kept by people'); return ctx.actor.userId; }

  /* the rights at a place: the legal entity and, if any, the project (its org unit from company-core) */
  private async rights(ctx: RequestContext, le: string, projectId: string | null): Promise<Rights> {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    let orgUnitId: string | null = null;
    if (projectId) {
      const p = await db.selectFrom('core_projects').select(['legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
      if (!p || fromBin(p.legal_entity_id) !== le) throw invalid('projectId', 'unknown', 'A project of this legal entity');
      orgUnitId = p.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null;
    }
    const scope = { projectId, legalEntityId: le, orgUnitId } as never;
    const ok = async (p: string) => (await this.authz.check(ctx, p, scope)).allowed;
    const [manage, revise, prepare, approve, rates, view0] = await Promise.all([ok(P.manage), ok(P.revise), ok(P.prepare), ok(P.approve), ok(P.rates), ok(P.view)]);
    const view = view0 || manage || revise || prepare || approve;
    if (!view) throw denied('Not on the contracts of this place');
    return { db, me, view, manage, revise, prepare, approve, rates };
  }
  private async row(ctx: RequestContext, id: string, forUpdate?: Kysely<any>) {
    const db = forUpdate ?? this.database.tenant(ctx);
    let q = db.selectFrom('con_contracts').selectAll().where('id', '=', toBin(id));
    if (forUpdate) q = q.forUpdate();
    const c = await q.executeTakeFirst() as Row | undefined;
    if (!c) throw notFound();
    return c;
  }
  private async contractRights(ctx: RequestContext, id: string) {
    const c = await this.row(ctx, id);
    const r = await this.rights(ctx, fromBin(c.legal_entity_id), c.project_id ? fromBin(c.project_id) : null);
    return { c, r };
  }
  private bump(trx: Kysely<any>, c: Row, me: string, expected: number, set: Row = {}) {
    return trx.updateTable('con_contracts').set((eb) => ({ ...set, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', c.id).where('version', '=', expected).executeTakeFirst()
      .then((u) => { if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile'); });
  }
  private async decimalsOf(db: Kysely<any>, le: string, currency: string): Promise<number> {
    if (await this.finance.hasBooks(db, le)) { const b = await this.finance.bookOf(db, le); if (b.currency === currency) return Number(b.decimals); }
    return ['IRR', 'IRT'].includes(currency) ? 0 : 2;
  }
  private async withFinance(ctx: RequestContext, db: Kysely<any>, le: string): Promise<boolean> {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    return !!snap && hasEntitlement(snap, 'finance') && (await this.finance.hasBooks(db, le));
  }

  /* ---------------------------------------------------------------- contracts */
  /* the places where the user may keep contracts: legal entities (company-wide contracts) and projects */
  async places(ctx: RequestContext) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const f = await this.authz.scopeFilter(ctx, P.manage);
    const ents = await applyScope(db.selectFrom('core_legal_entities as e').select(['e.id', 'e.name', 'e.currency', 'e.country']), f, { legalEntity: 'e.id' }).orderBy('e.name').execute() as Row[];
    const projs = await applyScope(db.selectFrom('core_projects as p').select(['p.id', 'p.code', 'p.name', 'p.legal_entity_id']).where('p.status', '!=', 'archived'), f, { legalEntity: 'p.legal_entity_id', project: 'p.id' }).orderBy('p.code').limit(1000).execute() as Row[];
    const allEnts = projs.length ? await db.selectFrom('core_legal_entities').select(['id', 'name', 'currency', 'country']).where('id', 'in', [...new Set(projs.map((x) => fromBin(x.legal_entity_id)))].map(toBin)).execute() as Row[] : [];
    const byId = new Map([...allEnts, ...ents].map((e) => [fromBin(e.id), { id: fromBin(e.id), name: e.name as string, currency: e.currency as string, country: e.country as string, companyWide: ents.some((x) => fromBin(x.id) === fromBin(e.id)) }]));
    return { entities: [...byId.values()], projects: projs.map((x) => ({ id: fromBin(x.id), code: x.code, name: x.name, legalEntityId: fromBin(x.legal_entity_id) })) };
  }
  async list(ctx: RequestContext, q: { legalEntityId?: string; projectId?: string; direction?: ContractDirection }) {
    this.me(ctx);
    const db = this.database.tenant(ctx);
    const f = await this.authz.scopeFilter(ctx, P.view);
    const fm = await this.authz.scopeFilter(ctx, P.manage);
    let qb = db.selectFrom('con_contracts as c').selectAll('c');
    if (q.legalEntityId) qb = qb.where('c.legal_entity_id', '=', toBin(q.legalEntityId));
    if (q.projectId) qb = qb.where('c.project_id', '=', toBin(q.projectId));
    if (q.direction) qb = qb.where('c.direction', '=', q.direction);
    const cols = { legalEntity: 'c.legal_entity_id', project: 'c.project_id' };
    const rows = [...new Map([...(await applyScope(qb, f, cols).orderBy('c.code').limit(1000).execute()), ...(await applyScope(qb, fm, cols).orderBy('c.code').limit(1000).execute())].map((x: Row) => [fromBin(x.id), x])).values()] as Row[];
    const ids = rows.map((x) => x.id);
    const revs = ids.length ? await db.selectFrom('con_revisions').select(['contract_id', 'amount_change']).where('contract_id', 'in', ids).where('state', '=', 'approved').execute() as Row[] : [];
    const certs = ids.length ? await db.selectFrom('con_certificates').select(['contract_id', 'number', 'state', 'gross_to_date', 'result', 'client_result']).where('contract_id', 'in', ids).execute() as Row[] : [];
    return {
      items: rows.sort((a, b) => String(a.code).localeCompare(String(b.code))).map((c) => {
        const mine = certs.filter((x) => fromBin(x.contract_id) === fromBin(c.id));
        const approved = mine.filter((x) => x.state === 'approved').sort((a, b) => Number(b.number) - Number(a.number))[0];
        const ceiling = contractCeiling(String(c.initial_amount), revs.filter((x) => fromBin(x.contract_id) === fromBin(c.id)).map((x) => String(x.amount_change)));
        return { id: fromBin(c.id), code: c.code, title: c.title, direction: c.direction, kind: c.kind, state: c.state, partyCode: c.party_code, partyName: c.party_name ?? null, currency: c.currency,
          legalEntityId: fromBin(c.legal_entity_id), projectId: c.project_id ? fromBin(c.project_id) : null, ceiling: new Decimal(ceiling).toString(),
          certifiedToDate: approved ? new Decimal(this.toDate(mine.filter((x) => x.state === 'approved'))).toString() : '0', openCertificate: mine.some((x) => x.state === 'draft' || x.state === 'submitted') };
      }),
    };
  }

  async create(ctx: RequestContext, b: ContractBody): Promise<{ id: string }> {
    const r = await this.rights(ctx, b.legalEntityId, b.projectId ?? null);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    this.checkContract(b);
    await this.checkCurrency(r.db, b.legalEntityId, b.currency);
    const id = uuidv7();
    await r.db.transaction().execute(async (trx) => {
      const dup = await trx.selectFrom('con_contracts').select('id').where('legal_entity_id', '=', toBin(b.legalEntityId)).where('code', '=', b.code.trim()).executeTakeFirst();
      if (dup) throw new ProblemException(409, 'duplicate', 'A contract with this code exists', {}, [{ path: 'code', message: 'taken' }]);
      await trx.insertInto('con_contracts').values({ id: toBin(id), legal_entity_id: toBin(b.legalEntityId), project_id: b.projectId ? toBin(b.projectId) : null, direction: b.direction, kind: b.kind, code: b.code.trim(), title: b.title.trim(),
        party_code: b.partyCode.trim(), party_name: b.partyName?.trim() || null, currency: b.currency, initial_amount: b.initialAmount, starts_on: b.startsOn ?? null, ends_on: b.endsOn ?? null, allowance_pct: b.allowancePct ?? '0',
        state: 'draft', note: b.note?.trim() || null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.contract.created', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { code: b.code, direction: b.direction, amount: b.initialAmount, party: b.partyCode } });
    });
    return { id };
  }
  /* internal audit CT-01: with books, a contract is in the book's currency (foreign-currency contracts come with the FX
     step: amounts converted at the period's rate with their foreign amount kept); without books, any currency */
  private async checkCurrency(db: Kysely<any>, le: string, currency: string) {
    if (!(await this.finance.hasBooks(db, le))) return;
    const book = await this.finance.bookOf(db, le);
    if (book.currency !== currency) throw invalid('currency', 'book-currency', `A contract in the book's currency (${book.currency}); foreign-currency contracts come with the exchange-rate step`);
  }
  private checkContract(b: ContractBody) {
    if (!num.test(b.initialAmount)) throw invalid('initialAmount', 'amount', 'The contract amount, 0 or more');
    if (b.allowancePct !== undefined && (!num.test(b.allowancePct) || Number(b.allowancePct) > 100)) throw invalid('allowancePct', 'range', 'An allowance between 0 and 100 %');
    if (b.startsOn && b.endsOn && b.endsOn < b.startsOn) throw invalid('endsOn', 'date', 'The end on or after the start');
  }

  /* a draft contract: its header, its items and its rules change freely; signed, only by revisions (the rules until a
     certificate is approved) */
  async update(ctx: RequestContext, id: string, b: Omit<ContractBody, 'legalEntityId' | 'direction'> & { expectedVersion: number }) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (c.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'A signed contract changes by a revision');
    this.checkContract({ ...b, legalEntityId: fromBin(c.legal_entity_id), direction: c.direction });
    await this.checkCurrency(r.db, fromBin(c.legal_entity_id), b.currency);
    if (b.projectId !== (c.project_id ? fromBin(c.project_id) : null)) await this.rights(ctx, fromBin(c.legal_entity_id), b.projectId ?? null);
    await r.db.transaction().execute(async (trx) => {
      await this.bump(trx, c, r.me, b.expectedVersion, { project_id: b.projectId ? toBin(b.projectId) : null, kind: b.kind, code: b.code.trim(), title: b.title.trim(), party_code: b.partyCode.trim(), party_name: b.partyName?.trim() || null,
        currency: b.currency, initial_amount: b.initialAmount, starts_on: b.startsOn ?? null, ends_on: b.endsOn ?? null, allowance_pct: b.allowancePct ?? '0', note: b.note?.trim() || null });
      await this.audit.record(trx, ctx, { action: 'contracts.contract.updated', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { code: b.code, amount: b.initialAmount } });
    });
  }

  private checkItems(items: ItemBody[]) {
    const seen = new Set<string>();
    for (const [i, it] of items.entries()) {
      if (!it.code?.trim() || seen.has(it.code.trim())) throw invalid(`items.${i}.code`, 'unique', 'Each item has its own code');
      seen.add(it.code.trim());
      if (!num.test(it.quantity) || !num.test(it.unitPrice)) throw invalid(`items.${i}.quantity`, 'amount', 'A quantity and a unit price, 0 or more');
      if (it.lumpSum && new Decimal(it.quantity).isZero()) throw invalid(`items.${i}.quantity`, 'amount', 'A lump sum of at least one');
    }
  }
  async setItems(ctx: RequestContext, id: string, b: { items: ItemBody[]; expectedVersion: number }) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (c.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'A signed contract changes its items by a revision');
    this.checkItems(b.items);
    await r.db.transaction().execute(async (trx) => {
      await this.bump(trx, c, r.me, b.expectedVersion);
      await trx.deleteFrom('con_items').where('contract_id', '=', c.id).execute();
      for (const [i, it] of b.items.entries()) await trx.insertInto('con_items').values({ id: toBin(uuidv7()), contract_id: c.id, code: it.code.trim(), description: it.description.trim(), unit: it.unit.trim(), quantity: it.quantity, unit_price: it.unitPrice, lump_sum: !!it.lumpSum, pay_rule: it.payRule ?? null, sort: i, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.items.set', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { items: b.items.length } });
    });
  }
  async setRules(ctx: RequestContext, id: string, b: { rules: RuleBody[]; expectedVersion: number }) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    /* internal audit CT-05: the deductions are part of the contract: they change freely only while it is a draft */
    if (c.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'A signed contract changes its deductions by a revision');
    const seen = new Set<string>();
    for (const [i, x] of b.rules.entries()) {
      if (!x.code?.trim() || seen.has(x.code.trim())) throw invalid(`rules.${i}.code`, 'unique', 'Each rule has its own code');
      seen.add(x.code.trim());
      if (!num.test(x.ratePct) || ruleIssue({ code: x.code, kind: x.kind, ratePct: x.ratePct, cap: x.cap ?? null }) || (x.cap && !num.test(x.cap))) throw invalid(`rules.${i}.ratePct`, 'range', 'A rate between 0 and 100 % and a cap of 0 or more');
    }
    await r.db.transaction().execute(async (trx) => {
      await this.row(ctx, id, trx);
      /* the rules of the certificates already approved stay as they were frozen; a change applies to later ones only if
         nothing is approved yet (a later change goes through a revision, F-11b) */
      const approved = await trx.selectFrom('con_certificates').select('id').where('contract_id', '=', c.id).where('state', '=', 'approved').executeTakeFirst();
      if (approved) throw new ProblemException(409, 'invalid-state', 'A certificate is approved: the deduction rules are fixed');
      await this.bump(trx, c, r.me, b.expectedVersion);
      await trx.deleteFrom('con_rules').where('contract_id', '=', c.id).execute();
      for (const [i, x] of b.rules.entries()) await trx.insertInto('con_rules').values({ id: toBin(uuidv7()), contract_id: c.id, code: x.code.trim(), kind: x.kind, rate_pct: x.ratePct, cap: x.cap ?? null, sort: i, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.rules.set', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { rules: b.rules } });
    });
  }
  async sign(ctx: RequestContext, id: string, b: { signedOn: string; expectedVersion: number }) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (c.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only a draft is signed');
    const items = await r.db.selectFrom('con_items').select('id').where('contract_id', '=', c.id).execute();
    if (!items.length) throw new ProblemException(409, 'contract-empty', 'A contract is signed with its items');
    await r.db.transaction().execute(async (trx) => {
      await this.bump(trx, c, r.me, b.expectedVersion, { state: 'signed', signed_on: b.signedOn });
      await this.audit.record(trx, ctx, { action: 'contracts.contract.signed', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { on: b.signedOn } });
    });
  }

  /* ---------------------------------------------------------------- revisions */
  async propose(ctx: RequestContext, id: string, b: RevisionBody): Promise<{ id: string; number: number }> {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (c.state !== 'signed') throw new ProblemException(409, 'invalid-state', 'A revision is made to a signed contract');
    if (!/^-?\d{1,20}(\.\d{1,4})?$/.test(b.amountChange)) throw invalid('amountChange', 'amount', 'The change of the amount');
    if (!b.reason?.trim() || b.reason.trim().length < 5) throw invalid('reason', 'required', 'The reason');
    if (b.items?.length) this.checkItems(b.items);
    const rid = uuidv7();
    const number = await r.db.transaction().execute(async (trx) => {
      await this.row(ctx, id, trx);
      if (b.items?.length) {
        const taken = await trx.selectFrom('con_items').select('code').where('contract_id', '=', c.id).where('code', 'in', b.items.map((x) => x.code.trim())).executeTakeFirst();
        if (taken) throw invalid('items', 'unique', `The item ${taken.code} is in the contract already`);
      }
      const n = Number(((await trx.selectFrom('con_revisions').select((eb) => eb.fn.max('number').as('n')).where('contract_id', '=', c.id).executeTakeFirst()) as Row | undefined)?.n ?? 0) + 1;
      await trx.insertInto('con_revisions').values({ id: toBin(rid), contract_id: c.id, number: n, kind: b.kind, amount_change: b.amountChange, days_change: b.daysChange ?? 0, items: b.items?.length ? JSON.stringify(b.items) : null, reason: b.reason.trim(), state: 'proposed', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.revision.proposed', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { number: n, kind: b.kind, amount: b.amountChange } });
      return n;
    });
    return { id: rid, number };
  }
  /* approved by someone with the right who did not propose it: the ceiling moves and its new items join the contract */
  async decide(ctx: RequestContext, revisionId: string, b: { approve: boolean; note?: string | null }) {
    const rv0 = await this.database.tenant(ctx).selectFrom('con_revisions').selectAll().where('id', '=', toBin(revisionId)).executeTakeFirst() as Row | undefined;
    if (!rv0) throw notFound();
    const { c, r } = await this.contractRights(ctx, fromBin(rv0.contract_id));
    if (!r.revise) throw denied('Approving a revision needs its right');
    if (fromBin(rv0.created_by) === r.me) throw denied('Someone other than the one who proposed it approves a revision');
    if (!b.approve && !b.note?.trim()) throw invalid('note', 'required', 'Why it is rejected');
    await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      await this.row(ctx, fromBin(c.id), trx);
      const rv = await trx.selectFrom('con_revisions').selectAll().where('id', '=', rv0.id).forUpdate().executeTakeFirst() as Row;
      if (rv.state !== 'proposed') throw new ProblemException(409, 'invalid-state', 'This revision is decided already');
      if (b.approve) {
        const items = json<ItemBody[]>(rv.items, []);
        const max = Number(((await trx.selectFrom('con_items').select((eb) => eb.fn.max('sort').as('n')).where('contract_id', '=', c.id).executeTakeFirst()) as Row | undefined)?.n ?? 0);
        for (const [i, it] of items.entries()) await trx.insertInto('con_items').values({ id: toBin(uuidv7()), contract_id: c.id, code: it.code, description: it.description, unit: it.unit, quantity: it.quantity, unit_price: it.unitPrice, lump_sum: !!it.lumpSum, revision_id: rv.id, sort: max + 1 + i, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
        if (Number(rv.days_change) && c.ends_on) await trx.updateTable('con_contracts').set({ ends_on: new Date(Date.parse(`${day(c.ends_on)}T00:00:00Z`) + Number(rv.days_change) * 86_400_000).toISOString().slice(0, 10) }).where('id', '=', c.id).execute();
      }
      await trx.updateTable('con_revisions').set((eb) => ({ state: b.approve ? 'approved' : 'rejected', decided_by: toBin(r.me), decided_at: new Date(), decision_note: b.note?.trim() || null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', rv.id).execute();
      await trx.updateTable('con_contracts').set((eb) => ({ version: eb('version', '+', 1), updated_by: toBin(r.me) })).where('id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: `contracts.revision.${b.approve ? 'approved' : 'rejected'}`, objectModule: 'contracts', objectType: 'contract', objectId: fromBin(c.id), changes: { number: Number(rv.number), amount: String(rv.amount_change), note: b.note ?? null } });
    });
  }

  /* ---------------------------------------------------------------- certificates */
  /* what is booked on a contract to date (or before a certificate number): the sum of the parts of the approved
     certificates and of the client corrections, per line, per deduction, and the gross */
  private async booked(db: Kysely<any>, c: Row, beforeNumber: number | null = null, asOf: string | null = null) {
    let q = db.selectFrom('con_certificates').select(['number', 'result', 'client_result', 'client_decided_at']).where('contract_id', '=', c.id).where('state', '=', 'approved');
    if (beforeNumber !== null) q = q.where('number', '<', beforeNumber);
    /* audit POS-02: as of a date, the certificates of periods ended by then, and the client's figures recorded by then */
    if (asOf !== null) q = q.where('period_end', '<=', asOf);
    const rows = await q.orderBy('number').execute() as Row[];
    const lines: Record<string, string> = {}; const deductions: Record<string, string> = {}; let gross = new Decimal(0); let retention = new Decimal(0);
    const add = (r: CertificateResult | null) => {
      if (!r) return;
      for (const l of r.lines) lines[l.code] = new Decimal(lines[l.code] ?? 0).plus(l.current).toString();
      for (const d of r.deductions) deductions[d.code] = new Decimal(deductions[d.code] ?? 0).plus(d.current).toString();
      gross = gross.plus(r.gross.current);
      retention = retention.plus(retentionHeld(r.deductions));
    };
    /* audit note on DEF-210: the day a client figure was recorded is the company's own day, not UTC's */
    const country = asOf === null ? null : (((await db.selectFrom('core_legal_entities').select('country').where('id', '=', c.legal_entity_id).executeTakeFirst()) as Row | undefined)?.country as string | undefined) ?? null;
    for (const x of rows) { add(json<CertificateResult>(x.result, null as never)); if (x.client_result && (asOf === null || (x.client_decided_at && localDay(country, new Date(x.client_decided_at).getTime()) <= asOf))) add(json<CertificateResult>(x.client_result, null as never)); }
    return { lines, deductions, gross: gross.toString(), retention: retention.toString() };
  }
  private async engineInput(db: Kysely<any>, c: Row, beforeNumber: number | null, asOf: string | null = null) {
    const items = (await db.selectFrom('con_items').selectAll().where('contract_id', '=', c.id).orderBy('sort').execute() as Row[])
      .map((i): ContractItem => ({ code: i.code, unit: i.unit, quantity: String(i.quantity), unitPrice: String(i.unit_price), lumpSum: !!i.lump_sum }));
    const rules = (await db.selectFrom('con_rules').selectAll().where('contract_id', '=', c.id).orderBy('sort').execute() as Row[])
      .map((x): DeductionRule => ({ code: x.code, kind: x.kind, ratePct: String(x.rate_pct), cap: x.cap === null ? null : String(x.cap) }));
    /* R-3: with installments invoiced in PAX, the advance recovered never goes beyond what was paid by the period's end */
    const paid = await this.advancePaid(db, c, asOf);
    if (paid !== null) for (const x of rules) if (x.kind === 'advance') x.cap = advanceCap(x.cap, paid);
    const revs = await db.selectFrom('con_revisions').select('amount_change').where('contract_id', '=', c.id).where('state', '=', 'approved').execute() as Row[];
    /* audit CD-02: the next certificate starts from what is actually booked: every approved certificate's part and every
       client correction posted (money follows D, whatever the order the client's letters arrive in) */
    const bk = await this.booked(db, c, beforeNumber);
    return {
      items, rules, ceiling: contractCeiling(String(c.initial_amount), revs.map((x) => String(x.amount_change))),
      previousLines: bk.lines, previousDeductions: bk.deductions,
      decimals: await this.decimalsOf(db, fromBin(c.legal_entity_id), c.currency), quantityAllowancePct: String(c.allowance_pct ?? 0),
    };
  }
  private checkLines(lines: CertificateLine[]) {
    for (const [i, l] of lines.entries()) if (!l.code?.trim() || !num.test(l.done)) throw invalid(`lines.${i}.done`, 'amount', 'The quantity done to date, 0 or more');
    if (new Set(lines.map((l) => l.code)).size !== lines.length) throw invalid('lines', 'unique', 'Each item once');
  }
  /* F-11b: certifying a linked line beyond what the site bills up to the period end needs its reason */
  private async checkOverSite(ctx: RequestContext, contractId: string, periodEnd: string, lines: CertificateLine[]) {
    const site = await this.siteQuantities(ctx, contractId, periodEnd);
    const bad = lines.filter((l) => { const s = site.lines.find((x) => x.code === l.code); return s?.quantity !== null && s?.quantity !== undefined && certifyIssue(l.done, s.quantity, l.reason) === 'over-site'; });
    if (bad.length) throw new ProblemException(422, 'over-site', 'Beyond what the site bills up to the period end: give the reason', {}, bad.map((l) => ({ path: `lines.${l.code}.reason`, message: l.code })));
  }
  async createCertificate(ctx: RequestContext, contractId: string, b: { periodEnd: string; lines: CertificateLine[]; claimRef?: string | null; finalInstallment?: boolean }): Promise<{ id: string; number: number }> {
    const { c, r } = await this.contractRights(ctx, contractId);
    if (!r.prepare) throw denied('Preparing certificates needs its right');
    if (b.finalInstallment && c.direction !== 'subcontract') throw invalid('finalInstallment', 'direction', 'The final installment is marked on a subcontract');
    if (c.state !== 'signed') throw new ProblemException(409, 'invalid-state', 'Certificates are made on a signed contract');
    this.checkLines(b.lines);
    await this.checkOverSite(ctx, contractId, b.periodEnd, b.lines);
    const id = uuidv7();
    const number = await r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      await this.row(ctx, contractId, trx);
      const open = await trx.selectFrom('con_certificates').select('number').where('contract_id', '=', c.id).where('state', 'in', ['draft', 'submitted']).executeTakeFirst();
      if (open) throw new ProblemException(409, 'certificate-open', `Certificate ${open.number} is still open: finish it first`);
      const last = await trx.selectFrom('con_certificates').select(['number', 'period_end']).where('contract_id', '=', c.id).where('state', '=', 'approved').orderBy('number', 'desc').executeTakeFirst() as Row | undefined;
      if (last && b.periodEnd < day(last.period_end)!) throw invalid('periodEnd', 'date', 'On or after the period of the last approved certificate');
      const n = Number(((await trx.selectFrom('con_certificates').select((eb) => eb.fn.max('number').as('n')).where('contract_id', '=', c.id).executeTakeFirst()) as Row | undefined)?.n ?? 0) + 1;
      await trx.insertInto('con_certificates').values({ id: toBin(id), contract_id: c.id, number: n, period_end: b.periodEnd, state: 'draft', lines: JSON.stringify(b.lines), claim_ref: b.claimRef?.trim() || null, final_installment: !!b.finalInstallment, prepared_by: toBin(r.me), editors: JSON.stringify([r.me]), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.certificate.created', objectModule: 'contracts', objectType: 'certificate', objectId: id, changes: { contract: c.code, number: n, period: b.periodEnd } });
      return n;
    });
    return { id, number };
  }
  /* everyone who prepared, edited or submitted a certificate (internal audit CT-03) */
  private editorsOf(x: Row): string[] { return [...new Set([...json<string[]>(x.editors, []), ...(x.prepared_by ? [fromBin(x.prepared_by)] : [])])]; }
  private withEditor(x: Row, me: string): string[] { return [...new Set([...this.editorsOf(x), me])]; }
  private async certRow(ctx: RequestContext, id: string) {
    const x = await this.database.tenant(ctx).selectFrom('con_certificates').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!x) throw notFound();
    const { c, r } = await this.contractRights(ctx, fromBin(x.contract_id));
    return { x, c, r };
  }
  async updateCertificate(ctx: RequestContext, id: string, b: { periodEnd: string; lines: CertificateLine[]; claimRef?: string | null; finalInstallment?: boolean; expectedVersion: number }) {
    const { x, c: cx, r } = await this.certRow(ctx, id);
    if (b.finalInstallment && cx.direction !== 'subcontract') throw invalid('finalInstallment', 'direction', 'The final installment is marked on a subcontract');
    if (!r.prepare) throw denied('Preparing certificates needs its right');
    if (x.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only a draft changes (a submitted one is sent back first)');
    this.checkLines(b.lines);
    await this.checkOverSite(ctx, fromBin(x.contract_id), b.periodEnd, b.lines);
    const u = await r.db.updateTable('con_certificates').set((eb) => ({ period_end: b.periodEnd, lines: JSON.stringify(b.lines), claim_ref: b.claimRef?.trim() || null, ...(b.finalInstallment === undefined ? {} : { final_installment: b.finalInstallment }), editors: JSON.stringify(this.withEditor(x, r.me)), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).where('version', '=', b.expectedVersion).where('state', '=', 'draft').executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
  }
  /* the engine's answer for a certificate as it stands (frozen once approved) */
  async preview(ctx: RequestContext, id: string) {
    const { x, c, r } = await this.certRow(ctx, id);
    /* internal audit CT-04: whoever may not see a subcontract's prices sees no amount from which to derive them */
    const hidden = c.direction === 'subcontract' && !r.rates;
    if (x.state === 'approved') return { result: hidden ? null : json<CertificateResult>(x.result, null as never), issue: null };
    const res = certificate({ ...(await this.engineInput(r.db, c, Number(x.number), day(x.period_end))), lines: json<CertificateLine[]>(x.lines, []) });
    return 'issue' in res ? { result: null, issue: { issue: res.issue, code: res.code ?? null } } : { result: hidden ? null : res.result, issue: null };
  }
  async submit(ctx: RequestContext, id: string, b: { expectedVersion: number }) {
    const { x, c, r } = await this.certRow(ctx, id);
    if (!r.prepare) throw denied('Preparing certificates needs its right');
    if (x.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only a draft is submitted');
    const res = certificate({ ...(await this.engineInput(r.db, c, Number(x.number), day(x.period_end))), lines: json<CertificateLine[]>(x.lines, []) });
    if ('issue' in res) throw new ProblemException(409, res.issue, this.issueTitle(res.issue), { code: res.code ?? '' });
    /* F-11b: the site column frozen as it is at submission (up to the period end), with its hash */
    const snap = c.project_id ? await this.siteQuantities(ctx, fromBin(c.id), day(x.period_end)!) : null;
    const site = snap && snap.lines.length ? JSON.stringify({ asOf: snap.asOf, lines: snap.lines, at: new Date().toISOString(), hash: createHash('sha256').update(JSON.stringify(snap.lines)).digest('hex') }) : null;
    const u = await r.db.updateTable('con_certificates').set((eb) => ({ state: 'submitted', submitted_at: new Date(), site_snapshot: site, editors: JSON.stringify(this.withEditor(x, r.me)), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).where('version', '=', b.expectedVersion).where('state', '=', 'draft').executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    await this.audit.record(r.db, ctx, { action: 'contracts.certificate.submitted', objectModule: 'contracts', objectType: 'certificate', objectId: id, changes: { gross: res.result.gross.cumulative, net: res.result.net } });
  }
  private issueTitle(i: string) {
    return ({ 'over-ceiling': 'Beyond the contract amount and its approved revisions: a revision first', 'over-quantity': 'Beyond the quantity of an item (and its allowance): a revision first', 'unknown-item': 'An item that is not in the contract', quantity: 'A quantity of 0 or more (a lump sum: 0 to 100 %)', rule: 'A deduction rule is not valid' } as Record<string, string>)[i] ?? i;
  }
  /* approved by someone with the right who did not prepare it; the engine runs again under the contract's lock, its
     result is frozen and, with finance, the voucher is asked for by role in the same transaction (once: the source key
     is the certificate) */
  /* F-11b: what is certified to date: the client's figure once recorded, else ours */
  private toDate(rows: Row[]): string { let g = new Decimal(0); for (const x of rows) { g = g.plus(json<CertificateResult>(x.result, null as never)?.gross.current ?? 0); if (x.client_result) g = g.plus(json<CertificateResult>(x.client_result, null as never).gross.current); } return g.toString(); }
  /* R-3: what was paid (subcontract) or received (client) on the contract's invoiced advance installments by a date;
     null when none is invoiced in PAX (an advance paid outside it keeps its rule's cap) */
  private async advancePaid(db: Kysely<any>, c: Row, asOf: string | null): Promise<string | null> {
    const inv = await db.selectFrom('con_advances').select('id').where('contract_id', '=', c.id).where('state', '=', 'invoiced').execute() as Row[];
    if (!inv.length) return null;
    return (await this.invoices.paidOf(db, fromBin(c.legal_entity_id), 'contracts', 'advance', inv.map((x) => fromBin(x.id)), asOf ?? '9999-12-31')).toString();
  }

  /* ---------------------------------------------------------------- advances (R-3, C-07) */
  /* an installment is planned by who keeps the contract (amount, due date, condition) */
  async addAdvance(ctx: RequestContext, id: string, b: { amount: string; dueDate: string; condition?: string | null }): Promise<{ id: string; number: number }> {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (!num.test(b.amount) || new Decimal(b.amount).lte(0)) throw invalid('amount', 'amount', 'An amount above 0');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dueDate)) throw invalid('dueDate', 'date', 'A date');
    const aid = uuidv7();
    const n = await r.db.transaction().execute(async (trx) => {
      await trx.selectFrom('con_contracts').select('id').where('id', '=', c.id).forUpdate().executeTakeFirst();
      const last = await trx.selectFrom('con_advances').select((eb) => eb.fn.max<number>('number').as('n')).where('contract_id', '=', c.id).executeTakeFirst() as Row | undefined;
      const number = Number(last?.n ?? 0) + 1;
      await trx.insertInto('con_advances').values({ id: toBin(aid), contract_id: c.id, number, amount: b.amount, due_date: b.dueDate, condition_text: b.condition?.trim().slice(0, 300) || null, state: 'planned', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.advance.planned', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { number, amount: b.amount, dueDate: b.dueDate } });
      return number;
    });
    return { id: aid, number: n };
  }
  async removeAdvance(ctx: RequestContext, advanceId: string): Promise<void> {
    const { a, c, r } = await this.advanceRow(ctx, advanceId);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (a.state !== 'planned') throw new ProblemException(409, 'invalid-state', 'An invoiced installment is not removed');
    await r.db.transaction().execute(async (trx) => {
      const d = await trx.deleteFrom('con_advances').where('id', '=', a.id).where('state', '=', 'planned').executeTakeFirst();
      if (!Number(d.numDeletedRows)) throw new ProblemException(409, 'invalid-state', 'Changed meanwhile');
      await this.audit.record(trx, ctx, { action: 'contracts.advance.removed', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(c.id), changes: { number: Number(a.number) } });
    });
  }
  /* R-3: the installment names the advance guarantee in finance that backs it (of the same company, for an advance, from
     the subcontractor or to the client, active, in the party's name); null takes it away. By who keeps the contract */
  async setAdvanceGuarantee(ctx: RequestContext, advanceId: string, b: { guaranteeId: string | null }): Promise<void> {
    const { a, c, r } = await this.advanceRow(ctx, advanceId);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    const le = fromBin(c.legal_entity_id);
    if (b.guaranteeId) {
      const g = (await this.guarantees.briefs(r.db, le, [b.guaranteeId])).get(b.guaranteeId);
      if (!g) throw invalid('guaranteeId', 'unknown', 'A guarantee of this company');
      const issue = advanceGuaranteeIssue(c.direction as ContractDirection, g, c.party_code as string);
      if (issue) throw invalid('guaranteeId', issue, issue === 'purpose' ? 'An advance guarantee' : issue === 'direction' ? (c.direction === 'client' ? 'A guarantee given to the client' : 'A guarantee received from the subcontractor') : issue === 'state' ? 'An active guarantee' : 'A guarantee in the name of the contract\'s party');
    }
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('con_advances').set({ guarantee_id: b.guaranteeId ? toBin(b.guaranteeId) : null, updated_by: toBin(r.me) }).where('id', '=', a.id).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.advance.guarantee', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(c.id), changes: { number: Number(a.number), guaranteeId: b.guaranteeId } });
    });
  }
  /* the advance guarantees that may be named on this contract's installments */
  async advanceGuaranteeCandidates(ctx: RequestContext, id: string) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    return { items: await this.guarantees.advanceCandidates(r.db, fromBin(c.legal_entity_id), c.direction === 'client' ? 'given' : 'received', c.party_code as string) };
  }
  private async advanceRow(ctx: RequestContext, advanceId: string) {
    const a = await this.database.tenant(ctx).selectFrom('con_advances').selectAll().where('id', '=', toBin(advanceId)).executeTakeFirst() as Row | undefined;
    if (!a) throw new ProblemException(404, 'not-found', 'Not found');
    const { c, r } = await this.contractRights(ctx, fromBin(a.contract_id));
    return { a, c, r };
  }
  /* an installment is invoiced by someone with the right to approve who did not plan it: its voucher by role and its
     invoice in finance (R-6) in one transaction, dated the company's day; finance then pays or receives it */
  async invoiceAdvance(ctx: RequestContext, advanceId: string): Promise<{ voucherId: string; invoice: { id: string; label: string } }> {
    const { a, c: c0, r } = await this.advanceRow(ctx, advanceId);
    if (!r.approve) throw denied('Invoicing an advance needs the right to approve');
    if (fromBin(a.created_by) === r.me) throw denied('Someone other than who planned the installment invoices it');
    if (!['signed', 'active'].includes(c0.state)) throw new ProblemException(409, 'invalid-state', 'A signed contract');
    const le = fromBin(c0.legal_entity_id);
    if (!(await this.withFinance(ctx, r.db, le))) throw new ProblemException(409, 'no-books', 'The books of this legal entity are not connected: an advance is invoiced in finance');
    const country = ((await r.db.selectFrom('core_legal_entities').select('country').where('id', '=', c0.legal_entity_id).executeTakeFirst()) as Row | undefined)?.country as string | undefined;
    const date = localDay(country ?? null);
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const c = await this.row(ctx, fromBin(c0.id), trx);
      const x = await trx.selectFrom('con_advances').selectAll().where('id', '=', a.id).forUpdate().executeTakeFirst() as Row;
      if (x.state !== 'planned') throw new ProblemException(409, 'invalid-state', 'Already invoiced');
      await this.checkCurrency(trx, le, c.currency);
      const amount = new Decimal(x.amount).toString();
      const lines = (await this.voucherLinesOf(trx, c, le, r.me, advanceRoles(c.direction as ContractDirection, amount)));
      const label = `${c.code} · ${c.direction === 'client' ? 'پیش‌دریافت' : 'پیش‌پرداخت'} ${x.number}`;
      const voucherId = await this.finance.requestPosting(trx, ctx, le, r.me, { sourceModule: 'contracts', sourceType: 'advance', sourceKey: fromBin(x.id), date, description: label, reference: `${c.code}/A${x.number}`, qualifiers: { direction: c.direction, contractKind: c.kind }, lines });
      if (!voucherId) throw new ProblemException(409, 'no-books', 'The books of this legal entity are not connected');
      const client = c.direction === 'client';
      const account = await this.finance.roleAccount(trx, le, client ? 'advance-received' : 'advance-paid', { direction: c.direction, contractKind: c.kind });
      const invoice = await this.invoices.linkedIn(trx, ctx, le, r.me, { source: { module: 'contracts', type: 'advance', key: fromBin(x.id) }, partyCode: c.party_code, partyName: c.party_name ?? null, partyRole: client ? 'contract-receivable' : 'contract-payable',
        qualifiers: { direction: c.direction, contractKind: c.kind }, date, reference: `${c.code}/A${x.number}`, description: label, voucherId, invoice: advanceInvoice(c.direction as ContractDirection, amount, label, account) });
      await trx.updateTable('con_advances').set((eb) => ({ state: 'invoiced', voucher_id: toBin(voucherId), invoiced_by: toBin(r.me), invoiced_at: new Date(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.advance.invoiced', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(c.id), changes: { number: Number(x.number), amount, voucherId, invoice: invoice.label } });
      return { voucherId, invoice };
    });
  }

  /* ---------------------------------------------------------------- clearances (C-09) */
  /* approved for this contract itself, or by a clearance of another contract that covers it (one letter, several contracts) */
  private async clearanceApproved(db: Kysely<any>, contractId: Buffer): Promise<boolean> {
    if (await db.selectFrom('con_clearances').select('id').where('contract_id', '=', contractId).where('state', '=', 'approved').executeTakeFirst()) return true;
    return !!(await db.selectFrom('con_clearance_scope as s').innerJoin('con_clearances as k', 'k.id', 's.clearance_id').select('k.id').where('s.contract_id', '=', contractId).where('k.state', '=', 'approved').executeTakeFirst());
  }
  /* the other subcontracts with the same company and subcontractor that one letter may also cover (those the user keeps) */
  async clearanceScopeCandidates(ctx: RequestContext, id: string) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    const rows = await r.db.selectFrom('con_contracts').select(['id', 'code', 'title']).where('legal_entity_id', '=', c.legal_entity_id).where('party_code', '=', c.party_code).where('direction', '=', 'subcontract').where('id', '!=', c.id).orderBy('code').limit(100).execute() as Row[];
    const items: { id: string; code: string; title: string }[] = [];
    for (const x of rows) { const o = await this.contractRights(ctx, fromBin(x.id)).catch(() => null); if (o?.r.manage) items.push({ id: fromBin(x.id), code: x.code, title: x.title }); }
    return { items };
  }
  /* the hold source finance asks: a final-installment certificate of a subcontract with no approved clearance */
  private async heldInvoices(db: Kysely<any>, items: { type: string; key: string }[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const keys = items.filter((i) => i.type === 'certificate' || i.type === 'certificate-client').map((i) => i.key);
    if (!keys.length) return out;
    const rows = await db.selectFrom('con_certificates as x').innerJoin('con_contracts as c', 'c.id', 'x.contract_id').select(['x.id', 'x.final_installment', 'c.direction', 'c.id as cid']).where('x.id', 'in', [...new Set(keys)].map(toBin)).execute() as Row[];
    for (const x of rows) {
      if (!finalHeld(x.direction as ContractDirection, !!x.final_installment, await this.clearanceApproved(db, x.cid))) continue;
      for (const t of ['certificate', 'certificate-client']) out.set(`${t}:${fromBin(x.id)}`, 'clearance');
    }
    return out;
  }
  /* recorded by who keeps the contract (date, letter, branch); approved by someone else with the right to approve */
  async recordClearance(ctx: RequestContext, id: string, b: { date: string; letterRef: string; branch?: string | null; note?: string | null; alsoCovers?: string[] }): Promise<{ id: string; number: number }> {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (!b.letterRef?.trim()) throw invalid('letterRef', 'required', 'The clearance letter\'s number');
    /* the other contracts the same letter covers: subcontracts of the same company and subcontractor, each kept by the user */
    const also = [...new Set(b.alsoCovers ?? [])];
    const me = { id, legalEntityId: fromBin(c.legal_entity_id), partyCode: c.party_code as string, direction: c.direction as ContractDirection };
    for (const oid of also) {
      const o = await this.contractRights(ctx, oid).catch(() => null);
      if (!o) throw invalid('alsoCovers', 'unknown', 'A contract of this company');
      if (!o.r.manage) throw denied('Keeping each contract the letter covers needs its right');
      const issue = clearanceScopeIssue(me, { id: oid, legalEntityId: fromBin(o.c.legal_entity_id), partyCode: o.c.party_code as string, direction: o.c.direction as ContractDirection });
      if (issue) throw invalid('alsoCovers', issue, issue === 'party' ? 'A contract with the same subcontractor' : issue === 'entity' ? 'A contract of the same company' : issue === 'direction' ? 'Subcontracts only' : 'Another contract');
    }
    const cid = uuidv7();
    const n = await r.db.transaction().execute(async (trx) => {
      await trx.selectFrom('con_contracts').select('id').where('id', '=', c.id).forUpdate().executeTakeFirst();
      const last = await trx.selectFrom('con_clearances').select((eb) => eb.fn.max<number>('number').as('n')).where('contract_id', '=', c.id).executeTakeFirst() as Row | undefined;
      const number = Number(last?.n ?? 0) + 1;
      await trx.insertInto('con_clearances').values({ id: toBin(cid), contract_id: c.id, number, date: b.date, letter_ref: b.letterRef.trim().slice(0, 80), branch: b.branch?.trim().slice(0, 120) || null, note: b.note?.trim().slice(0, 300) || null, state: 'recorded', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      for (const oid of also) await trx.insertInto('con_clearance_scope').values({ id: toBin(uuidv7()), clearance_id: toBin(cid), contract_id: toBin(oid), created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.clearance.recorded', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { number, date: b.date, letter: b.letterRef.trim(), alsoCovers: also } });
      return number;
    });
    return { id: cid, number: n };
  }
  async decideClearance(ctx: RequestContext, clearanceId: string, b: { approve: boolean; note?: string | null }): Promise<void> {
    const x0 = await this.database.tenant(ctx).selectFrom('con_clearances').selectAll().where('id', '=', toBin(clearanceId)).executeTakeFirst() as Row | undefined;
    if (!x0) throw notFound();
    const { c, r } = await this.contractRights(ctx, fromBin(x0.contract_id));
    if (!r.approve) throw denied('Deciding a clearance needs the right to approve');
    if (fromBin(x0.created_by) === r.me) throw denied('Someone other than who recorded the clearance decides it');
    if (!b.approve && !b.note?.trim()) throw invalid('note', 'required', 'Why it is refused');
    await r.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('con_clearances').set((eb) => ({ state: b.approve ? 'approved' : 'rejected', decision_note: b.note?.trim().slice(0, 500) || null, decided_by: toBin(r.me), decided_at: new Date(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x0.id).where('state', '=', 'recorded').executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'invalid-state', 'Already decided');
      await this.audit.record(trx, ctx, { action: b.approve ? 'contracts.clearance.approved' : 'contracts.clearance.rejected', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(c.id), changes: { number: Number(x0.number), note: b.note ?? null } });
    });
  }

  /* ---------------------------------------------------------------- deposit releases (C-08) */
  /* what is held of each kind (from the booked deductions) and what was released (approved releases) */
  private async deposits(db: Kysely<any>, c: Row): Promise<{ held: Record<ReleaseKind, string>; released: Record<ReleaseKind, string> }> {
    const rules = (await db.selectFrom('con_rules').select(['code', 'kind']).where('contract_id', '=', c.id).execute() as Row[]).map((x) => ({ code: x.code as string, kind: x.kind as DeductionKind }));
    const bk = await this.booked(db, c, null);
    const rel = await db.selectFrom('con_releases').select(['kind', 'amount']).where('contract_id', '=', c.id).where('state', '=', 'approved').execute() as Row[];
    const released = { retention: new Decimal(0), insurance: new Decimal(0) };
    for (const x of rel) released[x.kind as ReleaseKind] = released[x.kind as ReleaseKind].plus(x.amount);
    return { held: heldByKind(bk.deductions, rules), released: { retention: released.retention.toString(), insurance: released.insurance.toString() } };
  }
  /* asked by who keeps the contract, with its condition and evidence; never above what is still held */
  async requestRelease(ctx: RequestContext, id: string, b: { kind: ReleaseKind; method?: ReleaseMethod; amount: string; date: string; condition: 'provisional-acceptance' | 'final-acceptance' | 'clearance' | 'other'; evidence: string }): Promise<{ id: string; number: number }> {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (!['retention', 'insurance'].includes(b.kind)) throw invalid('kind', 'kind', 'Retention or insurance');
    if (!num.test(b.amount)) throw invalid('amount', 'amount', 'An amount above 0');
    if (!b.evidence?.trim()) throw invalid('evidence', 'required', 'The evidence: the acceptance minutes, the clearance letter');
    const method = b.method ?? 'release';
    this.methodCheck(c, b.kind, method, await this.clearanceApproved(r.db, c.id));
    const d = await this.deposits(r.db, c);
    const issue = depositReleaseIssue(d.held[b.kind], d.released[b.kind], b.amount);
    if (issue) throw issue === 'amount' ? invalid('amount', 'amount', 'An amount above 0') : new ProblemException(409, 'over-held', 'More than is still held');
    const rid = uuidv7();
    const n = await r.db.transaction().execute(async (trx) => {
      await trx.selectFrom('con_contracts').select('id').where('id', '=', c.id).forUpdate().executeTakeFirst();
      const last = await trx.selectFrom('con_releases').select((eb) => eb.fn.max<number>('number').as('n')).where('contract_id', '=', c.id).executeTakeFirst() as Row | undefined;
      const number = Number(last?.n ?? 0) + 1;
      await trx.insertInto('con_releases').values({ id: toBin(rid), contract_id: c.id, number, kind: b.kind, method, amount: b.amount, date: b.date, condition_kind: b.condition, evidence: b.evidence.trim().slice(0, 300), state: 'requested', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.release.requested', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { number, kind: b.kind, method, amount: b.amount, condition: b.condition } });
      return number;
    });
    return { id: rid, number: n };
  }
  /* offset and the payment to social security are a subcontractor's, that payment only of insurance and only with no
     approved clearance (asked, and checked again when decided) */
  private methodCheck(c: Row, kind: ReleaseKind, method: ReleaseMethod, cleared: boolean) {
    const m = releaseMethodIssue(c.direction as ContractDirection, kind, method, cleared);
    if (m === 'ssa-cleared') throw new ProblemException(409, 'ssa-cleared', 'A clearance is approved: the insurance deposit goes back to the subcontractor');
    if (m) throw invalid('method', m, m === 'method-kind' ? 'Only the insurance deposit is paid to social security' : m === 'method-direction' ? 'Only with a subcontractor' : 'Release, offset, forfeit or social security');
  }
  /* decided by someone with the right to approve who did not ask for it; approved, it is checked again against what is
     held (in the same transaction, the contract locked) and, with the books, booked with its invoice in finance */
  async decideRelease(ctx: RequestContext, releaseId: string, b: { approve: boolean; note?: string | null }): Promise<{ voucherId: string | null; invoice: { id: string; label: string } | null }> {
    const x0 = await this.database.tenant(ctx).selectFrom('con_releases').selectAll().where('id', '=', toBin(releaseId)).executeTakeFirst() as Row | undefined;
    if (!x0) throw new ProblemException(404, 'not-found', 'Not found');
    const { c: c0, r } = await this.contractRights(ctx, fromBin(x0.contract_id));
    if (!r.approve) throw denied('Deciding a release needs the right to approve');
    if (fromBin(x0.created_by) === r.me) throw denied('Someone other than who asked for the release decides it');
    if (!b.approve && !b.note?.trim()) throw invalid('note', 'required', 'Why it is refused');
    const le = fromBin(c0.legal_entity_id);
    const books = b.approve && (await this.withFinance(ctx, r.db, le));
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const c = await this.row(ctx, fromBin(c0.id), trx);
      await trx.selectFrom('con_contracts').select('id').where('id', '=', c.id).forUpdate().executeTakeFirst();
      const x = await trx.selectFrom('con_releases').selectAll().where('id', '=', x0.id).forUpdate().executeTakeFirst() as Row;
      if (x.state !== 'requested') throw new ProblemException(409, 'invalid-state', 'Already decided');
      if (!b.approve) {
        await trx.updateTable('con_releases').set((eb) => ({ state: 'rejected', decision_note: b.note!.trim().slice(0, 500), decided_by: toBin(r.me), decided_at: new Date(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
        await this.audit.record(trx, ctx, { action: 'contracts.release.rejected', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(c.id), changes: { number: Number(x.number), note: b.note } });
        return { voucherId: null, invoice: null };
      }
      const kind = x.kind as ReleaseKind;
      const method = (x.method ?? 'release') as ReleaseMethod;
      this.methodCheck(c, kind, method, await this.clearanceApproved(trx, c.id));
      const amount = new Decimal(x.amount).toString();
      const d = await this.deposits(trx, c);
      if (depositReleaseIssue(d.held[kind], d.released[kind], amount)) throw new ProblemException(409, 'over-held', 'More than is still held');
      let voucherId: string | null = null; let invoice: { id: string; label: string } | null = null;
      if (books) {
        await this.checkCurrency(trx, le, c.currency);
        const date = day(x.date)!;
        const what = { release: 'آزادسازی', offset: 'تهاتر', forfeit: 'ضبط', ssa: 'پرداخت به تأمین اجتماعی' }[method];
        const label = `${c.code} · ${what} ${kind === 'retention' ? 'حسن انجام کار' : 'سپرده‌ی بیمه'} ${x.number}`;
        const lines = await this.voucherLinesOf(trx, c, le, r.me, releaseRoles(c.direction as ContractDirection, kind, amount, method));
        voucherId = await this.finance.requestPosting(trx, ctx, le, r.me, { sourceModule: 'contracts', sourceType: 'release', sourceKey: fromBin(x.id), date, description: label, reference: `${c.code}/R${x.number}`, qualifiers: { direction: c.direction, contractKind: c.kind }, lines });
        /* only a release is owed to or claimed from the party: offset, forfeit and social security leave no invoice */
        if (voucherId && method === 'release') {
          const client = c.direction === 'client';
          const account = await this.finance.roleAccount(trx, le, client ? (kind === 'retention' ? 'retention-receivable' : 'insurance-receivable') : (kind === 'retention' ? 'retention-payable' : 'insurance-payable'), { direction: c.direction, contractKind: c.kind });
          invoice = await this.invoices.linkedIn(trx, ctx, le, r.me, { source: { module: 'contracts', type: 'release', key: fromBin(x.id) }, partyCode: c.party_code, partyName: c.party_name ?? null, partyRole: client ? 'contract-receivable' : 'contract-payable',
            qualifiers: { direction: c.direction, contractKind: c.kind }, date, reference: `${c.code}/R${x.number}`, description: label, voucherId, invoice: advanceInvoice(c.direction as ContractDirection, amount, label, account) });
        }
      }
      await trx.updateTable('con_releases').set((eb) => ({ state: 'approved', decision_note: b.note?.trim().slice(0, 500) || null, decided_by: toBin(r.me), decided_at: new Date(), voucher_id: voucherId ? toBin(voucherId) : null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.release.approved', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(c.id), changes: { number: Number(x.number), kind, method, amount, voucherId, invoice: invoice?.label ?? null } });
      return { voucherId, invoice };
    });
  }

  /* the voucher lines of a certificate result by role, with the party, the project and the contract as details */
  private voucherLines(trx: Kysely<any>, c: Row, le: string, me: string, result: CertificateResult) {
    return this.voucherLinesOf(trx, c, le, me, certificateRoles(c.direction as ContractDirection, result));
  }
  private async voucherLinesOf(trx: Kysely<any>, c: Row, le: string, me: string, roles: RoleLine[]) {
    /* R&D review R-2: the party must be a detail of the books (else its balance would be incomplete, or approval would
       fail with a vague message); R-1: the voucher carries the project, its detail created when missing (as project
       costs do, ADR-070), so revenue and cost stay in the project's P&L */
    const known = await trx.selectFrom('fin_details').select('code').where('legal_entity_id', '=', toBin(le)).where('code', '=', c.party_code).where('active', '=', true).executeTakeFirst();
    if (!known) throw new ProblemException(409, 'party-not-in-books', `The party ${c.party_code} is not a detail of the books yet: the accountant adds it first`);
    let projectDim: string | null = null;
    if (c.project_id) {
      const p = await trx.selectFrom('core_projects').select(['code', 'name']).where('id', '=', c.project_id).executeTakeFirst() as Row | undefined;
      if (p) {
        projectDim = projectDetailCode(p.code);
        const has = await trx.selectFrom('fin_details').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', projectDim).executeTakeFirst();
        if (!has) await this.finance.saveDetailIn(trx, le, me, projectDim, String(p.name).slice(0, 200), 'project', null);
      }
    }
    const party = [c.party_code as string];
    const partySide = new Set(['contract-receivable', 'contract-payable', 'retention-receivable', 'retention-payable', 'insurance-receivable', 'insurance-payable', 'advance-received', 'advance-paid', 'other-deduction-receivable', 'other-deduction-payable', 'deposit-offset', 'ssa-payable']);
    return roles.map((l) => ({ ...l, dims: { party: partySide.has(l.role) ? party[0] : null, project: projectDim, contract: c.code as string } }));
  }
  /* R-6: the certificate's voucher seen as an invoice in finance (payment requests, allocation and aging work on it);
     no second voucher; a zero net makes none */
  private async linkInvoice(trx: Kysely<any>, ctx: RequestContext, le: string, me: string, c: Row, type: 'certificate' | 'certificate-client', key: string, date: string, reference: string, description: string, voucherId: string, result: CertificateResult) {
    const client = c.direction === 'client';
    const account = await this.finance.roleAccount(trx, le, client ? 'contract-revenue' : 'contract-cost', { direction: c.direction, contractKind: c.kind });
    const inv = certificateInvoice(c.direction as ContractDirection, result, description, account);
    if (!inv) return null;
    return this.invoices.linkedIn(trx, ctx, le, me, { source: { module: 'contracts', type, key }, partyCode: c.party_code, partyName: c.party_name ?? null, partyRole: client ? 'contract-receivable' : 'contract-payable',
      qualifiers: { direction: c.direction, contractKind: c.kind }, date, reference, description, voucherId, invoice: inv });
  }
  async decideCertificate(ctx: RequestContext, id: string, b: { approve: boolean; note?: string | null; expectedVersion: number }): Promise<{ voucherId: string | null; booksConnected: boolean }> {
    const { x: x0, c: c0, r } = await this.certRow(ctx, id);
    if (!r.approve) throw denied('Approving certificates needs its right');
    if (this.editorsOf(x0).includes(r.me)) throw denied('Someone other than those who prepared, edited or submitted it approves a certificate');
    if (!b.approve && !b.note?.trim()) throw invalid('note', 'required', 'Why it is sent back');
    const le = fromBin(c0.legal_entity_id);
    const books = b.approve && (await this.withFinance(ctx, r.db, le));
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const c = await this.row(ctx, fromBin(c0.id), trx);
      const x = await trx.selectFrom('con_certificates').selectAll().where('id', '=', x0.id).forUpdate().executeTakeFirst() as Row;
      if (x.state !== 'submitted' || Number(x.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile, or not submitted');
      if (!b.approve) {
        await trx.updateTable('con_certificates').set((eb) => ({ state: 'draft', decision_note: b.note!.trim(), decided_by: toBin(r.me), decided_at: new Date(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
        await this.audit.record(trx, ctx, { action: 'contracts.certificate.returned', objectModule: 'contracts', objectType: 'certificate', objectId: id, changes: { note: b.note } });
        return { voucherId: null, booksConnected: books };
      }
      const res = certificate({ ...(await this.engineInput(trx, c, Number(x.number), day(x.period_end))), lines: json<CertificateLine[]>(x.lines, []) });
      if ('issue' in res) throw new ProblemException(409, res.issue, this.issueTitle(res.issue), { code: res.code ?? '' });
      let voucherId: string | null = null;
      if (books) await this.checkCurrency(trx, le, c.currency);
      if (books) {
        const lines = await this.voucherLines(trx, c, le, r.me, res.result);
        if (lines.length) voucherId = await this.finance.requestPosting(trx, ctx, le, r.me, { sourceModule: 'contracts', sourceType: 'certificate', sourceKey: fromBin(x.id), date: day(x.period_end)!,
          description: `${c.code} · ${c.direction === 'client' ? 'صورت‌وضعیت' : 'صورت‌وضعیت پیمانکار'} ${x.number}`.slice(0, 500), reference: `${c.code}/${x.number}`, qualifiers: { direction: c.direction, contractKind: c.kind }, lines });
        if (voucherId) await this.linkInvoice(trx, ctx, le, r.me, c, 'certificate', fromBin(x.id), day(x.period_end)!, `${c.code}/${x.number}`, `${c.code} · ${c.direction === 'client' ? 'صورت‌وضعیت' : 'صورت‌وضعیت پیمانکار'} ${x.number}`, voucherId, res.result);
      }
      await trx.updateTable('con_certificates').set((eb) => ({ state: 'approved', result: JSON.stringify(res.result), gross_to_date: res.result.gross.cumulative, net: res.result.net, decided_by: toBin(r.me), decided_at: new Date(), decision_note: b.note?.trim() || null,
        voucher_id: voucherId ? toBin(voucherId) : null, updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      await trx.updateTable('con_contracts').set((eb) => ({ version: eb('version', '+', 1), updated_by: toBin(r.me) })).where('id', '=', c.id).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.certificate.approved', objectModule: 'contracts', objectType: 'certificate', objectId: id, changes: { contract: c.code, number: Number(x.number), gross: res.result.gross.cumulative, current: res.result.gross.current, net: res.result.net, voucher: voucherId } });
      return { voucherId, booksConnected: books };
    });
  }

  /* F-11b (PROGRESS-TO-PAYMENT §2.2, §4.3): the client's figure (D) on an approved certificate with the client. For money it
     wins: the certificate is recomputed on it from what was booked, so only the difference is booked (a correction voucher,
     once per certificate), and the next certificate starts from it. Each line cut opens a dispute with its reason. Physical
     progress (project controls, the site) never follows it. */
  async clientDecision(ctx: RequestContext, id: string, b: { lines: { code: string; certified: string; reason?: string | null }[]; ref: string; expectedVersion: number }) {
    const { x: x0, c: c0, r } = await this.certRow(ctx, id);
    if (!r.approve) throw denied('Recording the client\'s decision needs the right to approve certificates');
    if (c0.direction !== 'client') throw new ProblemException(409, 'invalid-state', 'Only a certificate with the client gets the client\'s figure');
    /* audit CD-05: it books a correction: never by who prepared, edited or submitted the certificate */
    if (this.editorsOf(x0).includes(r.me)) throw denied('Someone other than those who prepared the certificate records the client\'s figure');
    if (!b.ref?.trim()) throw invalid('ref', 'required', 'The client\'s letter or reference');
    const le = fromBin(c0.legal_entity_id);
    const books = await this.withFinance(ctx, r.db, le);
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const c = await this.row(ctx, fromBin(c0.id), trx);
      const x = await trx.selectFrom('con_certificates').selectAll().where('id', '=', x0.id).forUpdate().executeTakeFirst() as Row;
      if (x.state !== 'approved' || Number(x.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile, or not approved');
      if (x.client_lines) throw new ProblemException(409, 'invalid-state', 'The client\'s decision is already recorded');
      /* audit CD-02: the client's letters are recorded in the certificates' order, on any of them. A certificate the client
         sends no letter for stands as claimed; once a later one carries the client's figure, an earlier one can no longer
         take one (the books after it were computed from it) */
      const later = await trx.selectFrom('con_certificates').select(['number']).where('contract_id', '=', c.id).where('number', '>', Number(x.number)).where('state', '=', 'approved').where('client_lines', 'is not', null).orderBy('number').executeTakeFirst() as Row | undefined;
      if (later) throw new ProblemException(409, 'later-client-recorded', `Certificate ${later.number} already carries the client's figure`);
      const latest = await trx.selectFrom('con_certificates').select(['number', 'lines']).where('contract_id', '=', c.id).where('state', '=', 'approved').orderBy('number', 'desc').executeTakeFirst() as Row;
      const ours = json<CertificateLine[]>(x.lines, []);
      const booked = json<CertificateResult>(x.result, null as never);
      /* the books after: the client's figure for this certificate, plus what later certificates claimed beyond it (they
         stand until their own letter) */
      const latestLines = json<CertificateLine[]>(latest.lines, []);
      const codes = [...new Set([...ours.map((l) => l.code), ...latestLines.map((l) => l.code)])];
      const lines: CertificateLine[] = codes.map((code) => {
        const mine = ours.find((l) => l.code === code)?.done ?? '0';
        const d = b.lines.find((v) => v.code === code)?.certified ?? mine;
        const later = new Decimal(latestLines.find((l) => l.code === code)?.done ?? mine).minus(mine);
        return { code, done: new Decimal(d).plus(later).toString() };
      });
      for (const [n, d] of b.lines.entries()) {
        const mine = ours.find((l) => l.code === d.code);
        if (!mine || !num.test(d.certified)) throw invalid(`lines.${n}.certified`, 'amount', 'A line of this certificate, 0 or more');
        if (new Decimal(d.certified).gt(mine.done)) throw invalid(`lines.${n}.certified`, 'above-claim', 'The client\'s figure is not above what we claimed (a later certificate claims more)');
        if (new Decimal(d.certified).lt(mine.done) && !d.reason?.trim()) throw invalid(`lines.${n}.reason`, 'required', 'Why the client cut this line');
      }
      /* the cumulative engine from what is actually booked now (audit CD-02): its "current" is the correction */
      const input = await this.engineInput(trx, c, null, day(x.period_end));
      const res = certificate({ ...input, lines });
      if ('issue' in res) throw new ProblemException(409, res.issue, this.issueTitle(res.issue), { code: res.code ?? '' });
      let voucherId: string | null = null;
      if (books && new Decimal(res.result.gross.current).abs().gt(0)) {
        const vl = await this.voucherLines(trx, c, le, r.me, res.result);
        /* audit CD-01: the client's letter often comes after the certificate's period is closed: the correction is dated in
           the first open period from it, naming the certificate */
        const kDate = await this.finance.firstOpenDate(trx, le, day(x.period_end)!);
        if (!kDate) throw new ProblemException(409, 'period-closed', 'No open period to book the correction');
        if (vl.length) voucherId = await this.finance.requestPosting(trx, ctx, le, r.me, { sourceModule: 'contracts', sourceType: 'certificate-client', sourceKey: fromBin(x.id), date: kDate,
          description: `${c.code} · صورت‌وضعیت ${x.number} · رقم کارفرما (${b.ref.trim()})`.slice(0, 500), reference: `${c.code}/${x.number}/K`, qualifiers: { direction: c.direction, contractKind: c.kind }, lines: vl });
        if (voucherId) await this.linkInvoice(trx, ctx, le, r.me, c, 'certificate-client', fromBin(x.id), kDate, `${c.code}/${x.number}/K`, `${c.code} · صورت‌وضعیت ${x.number} · رقم کارفرما (${b.ref.trim()})`, voucherId, res.result);
      }
      await trx.updateTable('con_certificates').set((eb) => ({ client_lines: JSON.stringify(b.lines.map((d) => ({ code: d.code, certified: d.certified, reason: d.reason?.trim() || null }))), client_result: JSON.stringify(res.result), client_ref: b.ref.trim(),
        client_voucher_id: voucherId ? toBin(voucherId) : null, client_decided_by: toBin(r.me), client_decided_at: new Date(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', x.id).execute();
      for (const d of b.lines) {
        const mine = ours.find((l) => l.code === d.code)!;
        if (!new Decimal(d.certified).lt(mine.done)) continue;
        const was = booked.lines.find((l) => l.code === d.code)?.amount ?? '0';
        const now = res.result.lines.find((l) => l.code === d.code)?.amount ?? '0';
        await trx.insertInto('con_disputes').values({ id: toBin(uuidv7()), contract_id: c.id, certificate_id: x.id, item_code: d.code, claimed: mine.done, certified: d.certified, amount: new Decimal(was).minus(now).toString(), reason: d.reason!.trim(), state: 'open', created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'contracts.certificate.client-decision', objectModule: 'contracts', objectType: 'certificate', objectId: id, changes: { ref: b.ref.trim(), correction: res.result.gross.current, voucherId } });
      return { voucherId, correction: res.result.gross.current, booksConnected: books };
    });
  }
  /* a dispute closed: resolved (a later certificate carries what was agreed) or withdrawn (we accept the cut) */
  /** F-11b §4.4: how the contract's revenue is recognised, the company accountant's choice: 'billing' (with each
      certificate) or 'output' (plus the contract asset or liability each period). Fixed once a position is booked. */
  async setRevenueMethod(ctx: RequestContext, id: string, b: { method: 'billing' | 'output'; expectedVersion: number }) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.approve) throw denied('Choosing how revenue is recognised needs the right to approve');
    if (b.method === 'output' && c.direction !== 'client') throw invalid('method', 'client-only', 'The output method is for contracts with the client');
    const booked = await r.db.selectFrom('con_positions').select('id').where('contract_id', '=', c.id).executeTakeFirst();
    if (booked && b.method !== c.revenue_method) throw new ProblemException(409, 'positions-booked', 'A position is already booked: the method stays');
    await r.db.transaction().execute(async (trx) => {
      await this.bump(trx, c, r.me, b.expectedVersion, { revenue_method: b.method });
      await this.audit.record(trx, ctx, { action: 'contracts.contract.revenue-method', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { from: c.revenue_method, to: b.method } });
    });
    return { ok: true };
  }
  /** F-11b §4.4: the period's contract asset or liability (output method): the position A − D over the lines linked to the
      site at the period's end; only its change from the position booked before goes on the voucher (positionRoles) */
  async bookPosition(ctx: RequestContext, id: string, b: { periodEnd: string }) {
    const { c: c0, r } = await this.contractRights(ctx, id);
    if (!r.approve) throw denied('Booking the contract position needs the right to approve');
    if (c0.direction !== 'client' || c0.revenue_method !== 'output') throw new ProblemException(409, 'not-output-method', 'Only a contract with the client recognised by the output method books a position');
    const le = fromBin(c0.legal_entity_id);
    /* audit POS-03: "not ended yet" by the company's own day, not UTC's */
    const country = ((await r.db.selectFrom('core_legal_entities').select('country').where('id', '=', c0.legal_entity_id).executeTakeFirst()) as Row | undefined)?.country as string | undefined;
    if (b.periodEnd > localDay(country ?? null)) throw invalid('periodEnd', 'future', 'A period not ended yet');
    const books = await this.withFinance(ctx, r.db, le);
    return r.db.transaction().setIsolationLevel('read committed').execute(async (trx) => {
      const c = await this.row(ctx, fromBin(c0.id), trx);
      await trx.selectFrom('con_contracts').select('id').where('id', '=', c.id).forUpdate().executeTakeFirst();
      const last = await trx.selectFrom('con_positions').select(['period_end']).where('contract_id', '=', c.id).orderBy('period_end', 'desc').executeTakeFirst() as Row | undefined;
      if (last && day(last.period_end)! >= b.periodEnd) throw new ProblemException(409, 'period-booked', `A position is booked up to ${day(last.period_end)}`);
      /* audit POS-04: the position read under the contract's lock */
      const rc = await this.reconciliation(ctx, id, b.periodEnd);
      /* audit POS-01: the change is from the last position that reached the books; one stored without books (finance
         not connected then) is kept, but the books still need the whole of it */
      const lastBooked = await trx.selectFrom('con_positions').select(['asset', 'liability']).where('contract_id', '=', c.id).where('voucher_id', 'is not', null).orderBy('period_end', 'desc').executeTakeFirst() as Row | undefined;
      const prev = lastBooked ? { contractAsset: String(lastBooked.asset), contractLiability: String(lastBooked.liability) } : null;
      const roles = positionRoles(prev, rc.total);
      let voucherId: string | null = null;
      if (books && roles.length) {
        let projectDim: string | null = null;
        if (c.project_id) {
          const p = await trx.selectFrom('core_projects').select(['code', 'name']).where('id', '=', c.project_id).executeTakeFirst() as Row | undefined;
          if (p) {
            projectDim = projectDetailCode(p.code);
            const has = await trx.selectFrom('fin_details').select('id').where('legal_entity_id', '=', toBin(le)).where('code', '=', projectDim).executeTakeFirst();
            if (!has) await this.finance.saveDetailIn(trx, le, r.me, projectDim, String(p.name).slice(0, 200), 'project', null);
          }
        }
        const date = await this.finance.firstOpenDate(trx, le, b.periodEnd);
        if (!date) throw new ProblemException(409, 'period-closed', 'No open period to book the position');
        voucherId = await this.finance.requestPosting(trx, ctx, le, r.me, { sourceModule: 'contracts', sourceType: 'contract-position', sourceKey: `${fromBin(c.id)}:${b.periodEnd}`, date,
          description: `${c.code} · دارایی/بدهی قرارداد تا ${b.periodEnd}`.slice(0, 500), reference: `${c.code}/WIP/${b.periodEnd}`, qualifiers: { direction: c.direction, contractKind: c.kind },
          lines: roles.map((l) => ({ ...l, dims: { party: null, project: projectDim, contract: c.code as string } })) });
      }
      await trx.insertInto('con_positions').values({ id: toBin(uuidv7()), contract_id: c.id, period_end: b.periodEnd, asset: rc.total.contractAsset, liability: rc.total.contractLiability, voucher_id: voucherId ? toBin(voucherId) : null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.position.booked', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { periodEnd: b.periodEnd, asset: rc.total.contractAsset, liability: rc.total.contractLiability, voucherId } });
      return { asset: rc.total.contractAsset, liability: rc.total.contractLiability, change: new Decimal(rc.total.contractAsset).minus(rc.total.contractLiability).minus(prev ? new Decimal(prev.contractAsset).minus(prev.contractLiability) : 0).toString(), voucherId, booksConnected: books };
    });
  }
  async settleDispute(ctx: RequestContext, disputeId: string, b: { state: 'resolved' | 'withdrawn'; resolution: string }) {
    const db = this.database.tenant(ctx);
    const d = await db.selectFrom('con_disputes').selectAll().where('id', '=', toBin(disputeId)).executeTakeFirst() as Row | undefined;
    if (!d) throw notFound();
    const { r } = await this.contractRights(ctx, fromBin(d.contract_id));
    if (!r.approve) throw denied('Settling a dispute needs the right to approve certificates');
    if (d.state !== 'open') throw new ProblemException(409, 'invalid-state', 'Only an open dispute is settled');
    if (!b.resolution?.trim()) throw invalid('resolution', 'required', 'How it was settled');
    await db.updateTable('con_disputes').set((eb) => ({ state: b.state, resolution: b.resolution.trim(), updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', d.id).where('state', '=', 'open').execute();
    await this.audit.record(db, ctx, { action: 'contracts.dispute.settled', objectModule: 'contracts', objectType: 'dispute', objectId: disputeId, changes: { state: b.state } });
  }

  /* ---------------------------------------------------------------- one contract */
  async get(ctx: RequestContext, id: string) {
    const { c, r } = await this.contractRights(ctx, id);
    const hidePrices = c.direction === 'subcontract' && !r.rates;
    const items = await r.db.selectFrom('con_items').selectAll().where('contract_id', '=', c.id).orderBy('sort').execute() as Row[];
    const disputes = await r.db.selectFrom('con_disputes').selectAll().where('contract_id', '=', c.id).orderBy('created_at').execute() as Row[];
    const positions = await r.db.selectFrom('con_positions').select(['period_end', 'asset', 'liability', 'voucher_id']).where('contract_id', '=', c.id).orderBy('period_end').execute() as Row[];
    const rules = await r.db.selectFrom('con_rules').selectAll().where('contract_id', '=', c.id).orderBy('sort').execute() as Row[];
    const revs = await r.db.selectFrom('con_revisions').selectAll().where('contract_id', '=', c.id).orderBy('number').execute() as Row[];
    const certs = await r.db.selectFrom('con_certificates').selectAll().where('contract_id', '=', c.id).orderBy('number').execute() as Row[];
    /* R-6: each approved certificate's invoice in finance (and the client correction's), with what is still open */
    const clrs = await r.db.selectFrom('con_clearances').selectAll().where('contract_id', '=', c.id).orderBy('number').execute() as Row[];
    /* one letter, several contracts: what each of ours also covers, and the others' clearances that cover this one */
    const scopeOut = clrs.length ? await r.db.selectFrom('con_clearance_scope as s').innerJoin('con_contracts as o', 'o.id', 's.contract_id').select(['s.clearance_id', 'o.code']).where('s.clearance_id', 'in', clrs.map((x) => x.id)).orderBy('o.code').execute() as Row[] : [];
    const coveredBy = await r.db.selectFrom('con_clearance_scope as s').innerJoin('con_clearances as k', 'k.id', 's.clearance_id').innerJoin('con_contracts as o', 'o.id', 'k.contract_id')
      .select(['k.id', 'k.number', 'k.date', 'k.letter_ref', 'k.state', 'o.id as oid', 'o.code']).where('s.contract_id', '=', c.id).orderBy('k.date').execute() as Row[];
    const cleared = clrs.some((x) => x.state === 'approved') || coveredBy.some((x) => x.state === 'approved');
    const rels = hidePrices ? [] : await r.db.selectFrom('con_releases').selectAll().where('contract_id', '=', c.id).orderBy('number').execute() as Row[];
    const advs = hidePrices ? [] : await r.db.selectFrom('con_advances').selectAll().where('contract_id', '=', c.id).orderBy('number').execute() as Row[];
    const linked = hidePrices ? new Map() : await this.invoices.linkedOf(r.db, fromBin(c.legal_entity_id), 'contracts', [...certs.filter((x) => x.voucher_id || x.client_voucher_id).map((x) => fromBin(x.id)), ...advs.filter((x) => x.state === 'invoiced').map((x) => fromBin(x.id)), ...rels.filter((x) => x.voucher_id).map((x) => fromBin(x.id))]);
    const advPaid = hidePrices ? null : await this.advancePaid(r.db, c, null);
    const country = ((await r.db.selectFrom('core_legal_entities').select('country').where('id', '=', c.legal_entity_id).executeTakeFirst()) as Row | undefined)?.country as string | undefined;
    const todayLocal = localDay(country ?? null);
    /* R-3: the guarantees named on the installments, and what they suggest against the advance outstanding */
    const gs = hidePrices ? new Map() : await this.guarantees.briefs(r.db, fromBin(c.legal_entity_id), advs.filter((x) => x.guarantee_id).map((x) => fromBin(x.guarantee_id)));
    const dep = hidePrices ? null : await this.deposits(r.db, c);
    const ceiling = contractCeiling(String(c.initial_amount), revs.filter((x) => x.state === 'approved').map((x) => String(x.amount_change)));
    const approved = certs.filter((x) => x.state === 'approved');
    const last = approved.at(-1);
    const lastResult = last ? json<CertificateResult>(last.result, null as never) : null;
    const le = fromBin(c.legal_entity_id);
    const D = (v: unknown) => new Decimal(String(v ?? 0)).toString();
    return {
      id, code: c.code, title: c.title, direction: c.direction, kind: c.kind, state: c.state, legalEntityId: le, projectId: c.project_id ? fromBin(c.project_id) : null,
      partyCode: c.party_code, partyName: c.party_name ?? null, currency: c.currency, initialAmount: D(c.initial_amount), startsOn: day(c.starts_on), endsOn: day(c.ends_on), signedOn: day(c.signed_on),
      allowancePct: D(c.allowance_pct), note: c.note ?? null, version: Number(c.version), pricesHidden: hidePrices,
      /* F-11b §4.4: how revenue is recognised, and the positions booked (output method) */
      revenueMethod: c.revenue_method ?? 'billing', positions: hidePrices ? [] : positions.map((p) => ({ periodEnd: day(p.period_end), asset: D(p.asset), liability: D(p.liability), voucherId: p.voucher_id ? fromBin(p.voucher_id) : null })),
      decimals: await this.decimalsOf(r.db, le, c.currency), booksConnected: await this.withFinance(ctx, r.db, le),
      expectedLoss: await this.lossOf(ctx, r.db, c),
      ceiling: D(ceiling), certifiedToDate: last ? D(this.toDate(approved)) : '0', remaining: new Decimal(ceiling).minus(last ? this.toDate(approved) : 0).toString(),
      deductionsToDate: lastResult && !hidePrices ? lastResult.deductions.map((d) => ({ code: d.code, kind: d.kind, amount: d.cumulative })) : [],
      items: items.map((i) => ({ id: fromBin(i.id), code: i.code, description: i.description, unit: i.unit, quantity: D(i.quantity), unitPrice: hidePrices ? null : D(i.unit_price), payRule: (i.pay_rule ?? null) as PayRule | null, lumpSum: !!i.lump_sum, fromRevision: !!i.revision_id,
        doneToDate: lastResult?.lines.find((l) => l.code === i.code)?.done ?? '0', amountToDate: hidePrices ? null : (lastResult?.lines.find((l) => l.code === i.code)?.amount ?? '0') })),
      rules: rules.map((x) => ({ code: x.code, kind: x.kind, ratePct: D(x.rate_pct), cap: x.cap === null ? null : D(x.cap) })),
      revisions: revs.map((x) => ({ id: fromBin(x.id), number: Number(x.number), kind: x.kind, amountChange: D(x.amount_change), daysChange: Number(x.days_change), reason: x.reason, state: x.state, items: json<ItemBody[]>(x.items, []).length,
        mine: x.created_by ? fromBin(x.created_by) === r.me : false, decisionNote: x.decision_note ?? null })),
      disputes: disputes.map((d) => ({ id: fromBin(d.id), certificateId: fromBin(d.certificate_id), /* audit CD-03: the first later approved certificate that claims the line again up to what was cut */ reclaimedIn: (() => { const from = certs.find((k) => Buffer.compare(k.id, d.certificate_id) === 0); const later = approved.filter((k) => from && Number(k.number) > Number(from.number)).find((k) => new Decimal(json<CertificateLine[]>(k.lines, []).find((l) => l.code === d.item_code)?.done ?? 0).gte(d.claimed)); return later ? Number(later.number) : null; })(), itemCode: d.item_code, claimed: new Decimal(d.claimed).toString(), certified: new Decimal(d.certified).toString(), amount: hidePrices ? null : new Decimal(d.amount).toString(), reason: d.reason, state: d.state, resolution: d.resolution ?? null })),
      /* R-3, C-07: the advance installments, each with its invoice and what is still open; what was paid to date caps
         the recovery (null: none invoiced in PAX, the rule's cap stands) */
      advances: advs.map((x) => ({ id: fromBin(x.id), number: Number(x.number), amount: D(x.amount), dueDate: day(x.due_date), condition: x.condition_text ?? null, state: x.state as 'planned' | 'invoiced', invoice: linked.get(`advance:${fromBin(x.id)}`) ?? null, plannedByMe: fromBin(x.created_by) === r.me,
        guarantee: x.guarantee_id ? (() => { const g = gs.get(fromBin(x.guarantee_id)); return g ? { id: g.id, number: g.number, issuer: g.issuer, current: g.current, expiresOn: g.expiresOn, state: g.state } : null; })() : null })),
      advancePaid: advPaid,
      advanceGuarantee: advPaid === null || hidePrices ? null : advanceGuaranteeAdvice(
        new Decimal(advPaid).minus((lastResult?.deductions ?? []).filter((d) => d.kind === 'advance').reduce((t, d) => t.plus(d.cumulative), new Decimal(0))).toString(),
        [...gs.values()].map((g) => ({ current: g.current, expiresOn: g.expiresOn, state: g.state })), todayLocal),
      /* C-08: the deposits held and released, and each release with its decision and invoice */
      /* C-09: the clearances; a final installment is held until one is approved; a year after the end without one, a reminder */
      clearances: clrs.map((x) => ({ id: fromBin(x.id), number: Number(x.number), date: day(x.date), letterRef: x.letter_ref as string, branch: x.branch ?? null, note: x.note ?? null, state: x.state as 'recorded' | 'approved' | 'rejected', decisionNote: x.decision_note ?? null, recordedByMe: fromBin(x.created_by) === r.me,
        alsoCovers: scopeOut.filter((s) => Buffer.compare(s.clearance_id, x.id) === 0).map((s) => s.code as string) })),
      clearancesCovering: coveredBy.map((x) => ({ id: fromBin(x.id), number: Number(x.number), date: day(x.date), letterRef: x.letter_ref as string, state: x.state as 'recorded' | 'approved' | 'rejected', contractId: fromBin(x.oid), contractCode: x.code as string })),
      cleared, clearanceOverdue: c.direction === 'subcontract' && clearanceOverdue(day(c.ends_on), todayLocal, cleared),
      deposits: dep, releases: rels.map((x) => ({ id: fromBin(x.id), number: Number(x.number), kind: x.kind as ReleaseKind, method: (x.method ?? 'release') as ReleaseMethod, amount: D(x.amount), date: day(x.date), condition: x.condition_kind as string, evidence: x.evidence as string, state: x.state as 'requested' | 'approved' | 'rejected', note: x.decision_note ?? null, invoice: linked.get(`release:${fromBin(x.id)}`) ?? null, requestedByMe: fromBin(x.created_by) === r.me })),
      certificates: certs.map((x) => ({ id: fromBin(x.id), number: Number(x.number), periodEnd: day(x.period_end), state: x.state, claimRef: x.claim_ref ?? null, clientLines: x.client_lines ? json<{ code: string; certified: string; reason: string | null }[]>(x.client_lines, []) : null, clientRef: x.client_ref ?? null, clientVoucherId: x.client_voucher_id ? fromBin(x.client_voucher_id) : null, finalInstallment: !!x.final_installment, held: finalHeld(c.direction as ContractDirection, !!x.final_installment, cleared), invoice: linked.get(`certificate:${fromBin(x.id)}`) ?? null, clientInvoice: linked.get(`certificate-client:${fromBin(x.id)}`) ?? null, siteSnapshot: x.site_snapshot ? json<{ asOf: string; at: string; hash: string; lines: { code: string; rule: string | null; quantity: string | null; waitingAcceptance: number; issues: string[] }[] }>(x.site_snapshot, null as never) : null, lines: json<CertificateLine[]>(x.lines, []),
        grossToDate: x.gross_to_date === null || hidePrices ? null : D(x.gross_to_date), net: x.net === null || hidePrices ? null : D(x.net), voucherId: x.voucher_id ? fromBin(x.voucher_id) : null, version: Number(x.version),
        preparedByMe: this.editorsOf(x).includes(r.me), decisionNote: x.decision_note ?? null })),
      can: { manage: r.manage && c.state === 'draft', revise: r.manage && c.state === 'signed', approveRevision: r.revise, prepare: r.prepare && c.state === 'signed', approve: r.approve, rules: r.manage && !approved.length },
    };
  }

  /* ---------------------------------------------------------------- F-11b-0: the site behind each line (ADR-093) */
  /* the works measured by place of the contract's project, for linking lines to them */
  async links(ctx: RequestContext, id: string) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.view) throw denied('Reading contracts needs its right');
    const rows = await r.db.selectFrom('con_item_links').selectAll().where('contract_id', '=', c.id).execute() as Row[];
    const works = c.project_id ? (await this.site.keyedWorks(r.db, fromBin(c.project_id))).works.map((w) => ({ id: w.id, number: w.number, title: w.title, places: w.places.length, parts: w.components })) : [];
    return { projectId: c.project_id ? fromBin(c.project_id) : null, works, links: rows.map((l) => ({ itemCode: l.item_code, workItemId: fromBin(l.work_item_id), componentIds: l.component_ids ? json<string[]>(l.component_ids, []) : null, placeIds: l.place_ids ? json<string[]>(l.place_ids, []) : null, factor: new Decimal(l.factor).toString(), shares: l.shares ? json<Record<string, number>>(l.shares, {}) : null })), can: { manage: r.manage } };
  }
  async setLinks(ctx: RequestContext, id: string, b: { links: LinkBody[]; expectedVersion: number }) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.manage) throw denied('Keeping contracts needs its right');
    if (!c.project_id) throw new ProblemException(409, 'no-project', 'Only a contract of a project bills from the site');
    const projectId = fromBin(c.project_id);
    const items = new Map((await r.db.selectFrom('con_items').select(['code', 'pay_rule']).where('contract_id', '=', c.id).execute() as Row[]).map((x) => [String(x.code), x]));
    const bad = (code: string, msg: string, path: string) => new ProblemException(422, code, msg, {}, [{ path, message: msg }]);
    const seen = new Map<string, string>();
    const today = new Date().toISOString().slice(0, 10);
    for (const [n, l] of b.links.entries()) {
      const it = items.get(l.itemCode);
      if (!it) throw bad('unknown-item', `No line ${l.itemCode} in this contract`, `links.${n}.itemCode`);
      if (b.links.findIndex((x) => x.itemCode === l.itemCode) !== n) throw bad('line-twice', `Line ${l.itemCode} is linked twice`, `links.${n}.itemCode`);
      const f = await this.site.billingFacts(r.db, projectId, l.workItemId, today);
      if (!f) throw bad('not-keyed', 'Only a work of the project measured by place is linked', `links.${n}.workItemId`);
      const parts = l.componentIds ? f.parts.filter((p) => l.componentIds!.includes(p.id)) : f.parts;
      if (l.componentIds && parts.length !== l.componentIds.length) throw bad('unknown-component', `A part is not of work ${f.number}`, `links.${n}.componentIds`);
      const places = l.placeIds ? f.places.filter((p) => l.placeIds!.includes(p.id)) : f.places;
      if (l.placeIds && places.length !== l.placeIds.length) throw bad('unknown-place', `A place is not of work ${f.number}`, `links.${n}.placeIds`);
      if (!(Number(l.factor ?? '1') > 0)) throw bad('factor', 'The factor is above zero', `links.${n}.factor`);
      /* audit BIL-02 at save: a staged line's shares cover every linked part and add up to 1 */
      if (it.pay_rule === 'staged') {
        const sh = (parts.length ? parts : [{ id: '-' }]).map((p) => l.shares?.[p.id]);
        if (sh.some((x) => x === undefined || !(x >= 0)) || Math.abs(sh.reduce((t: number, x) => t + (x ?? 0), 0) - 1) > 1e-9) throw bad('shares-incomplete', `Line ${l.itemCode}: give every part its share; the shares add up to 100%`, `links.${n}.shares`);
      }
      /* PROGRESS-TO-PAYMENT §2.3-2: a cell (part × place) is billed by one line of a contract at most */
      for (const p of parts.length ? parts : [{ id: null as string | null }]) for (const pl of places) {
        const k = `${l.workItemId}|${cellKey(p.id, pl.id)}`;
        if (seen.has(k)) throw bad('cell-twice', `Lines ${seen.get(k)} and ${l.itemCode} would bill the same part at the same place`, `links.${n}`);
        seen.set(k, l.itemCode);
      }
    }
    /* audit CB-01: a cell is billed by one contract of a direction in a project (the client contract and a subcontract may
       share it, two subcontracts may not: a real split divides the places) */
    const others = await r.db.selectFrom('con_item_links as l').innerJoin('con_contracts as k', 'k.id', 'l.contract_id').select(['l.work_item_id', 'l.component_ids', 'l.place_ids', 'k.code'])
      .where('k.project_id', '=', c.project_id).where('k.direction', '=', c.direction).where('k.id', '!=', c.id).where('k.state', '!=', 'closed').execute() as Row[];
    for (const o of others) {
      const f = await this.site.billingFacts(r.db, projectId, fromBin(o.work_item_id), today);
      if (!f) continue;
      const ids = o.component_ids ? json<string[]>(o.component_ids, []) : null; const pids = o.place_ids ? json<string[]>(o.place_ids, []) : null;
      const ps: { id: string | null }[] = ids ? f.parts.filter((x) => ids.includes(x.id)) : f.parts;
      for (const p of ps.length ? ps : [{ id: null }]) for (const pl of pids ? f.places.filter((x) => pids.includes(x.id)) : f.places) {
        const k = `${fromBin(o.work_item_id)}|${cellKey(p.id, pl.id)}`;
        if (seen.has(k)) throw new ProblemException(409, 'cell-other-contract', `Line ${seen.get(k)} would bill a part at a place already billed by contract ${o.code}`, {}, [{ path: 'links', message: String(o.code) }]);
      }
    }
    await r.db.transaction().execute(async (trx) => {
      await this.bump(trx, c, r.me, b.expectedVersion);
      await trx.deleteFrom('con_item_links').where('contract_id', '=', c.id).execute();
      for (const l of b.links) await trx.insertInto('con_item_links').values({ id: toBin(uuidv7()), contract_id: c.id, item_code: l.itemCode, work_item_id: toBin(l.workItemId), component_ids: l.componentIds ? JSON.stringify(l.componentIds) : null, place_ids: l.placeIds ? JSON.stringify(l.placeIds) : null, factor: l.factor ?? '1', shares: l.shares ? JSON.stringify(l.shares) : null, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.links.set', objectModule: 'contracts', objectType: 'contract', objectId: id, changes: { links: b.links.length } });
    });
  }
  /** the site column (B) of a certificate: per linked line, what its rule bills from the site's approved days up to `asOf`
      and quality's acceptance, with the places waiting for acceptance and any issue; a line without a link is typed by hand */
  /** F-11b §4.3: a contract's four numbers per line and in total, at a date: A physical at contract price (credit weights,
      capped by the line's quantity and its allowance), B what the payment rules bill from the site, C what we claimed (the
      latest approved certificate), D what stands certified (the booked total: the client's figure, or the claim where
      no letter came) */
  async reconciliation(ctx: RequestContext, id: string, asOf: string) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.view) throw denied('Reading contracts needs its right');
    const site = await this.siteQuantities(ctx, id, asOf);
    const db = r.db;
    const items = await db.selectFrom('con_items').select(['code', 'quantity', 'unit_price']).where('contract_id', '=', c.id).orderBy('sort').execute() as Row[];
    /* audit POS-02: C and D as of the date too, so a past period compares its own A with its own billing */
    const last = await db.selectFrom('con_certificates').select(['result']).where('contract_id', '=', c.id).where('state', '=', 'approved').where('period_end', '<=', asOf).orderBy('number', 'desc').executeTakeFirst() as Row | undefined;
    const claimed = last ? json<CertificateResult>(last.result, null as never) : null;
    const bk = await this.booked(db, c, null, asOf);
    const allowance = new Decimal(c.allowance_pct ?? 0).div(100).plus(1);
    /* audit RC-03: each line rounded to the currency's decimals, as the certificate engine does, then summed */
    const dp = await this.decimalsOf(db, fromBin(c.legal_entity_id), c.currency);
    const money = (x: Decimal) => x.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toString();
    const revs = await db.selectFrom('con_revisions').select('amount_change').where('contract_id', '=', c.id).where('state', '=', 'approved').execute() as Row[];
    const ceiling = contractCeiling(String(c.initial_amount), revs.map((x) => String(x.amount_change)));
    const zero = { physical: '0', billable: '0', claimed: '0', certified: '0' };
    /* audit RC-01: the position is over the lines linked to the site only, on both sides; the others (a lump sum for
       mobilisation, say) have their own row with C and D only and never make a position */
    const total = { ...zero }; const other = { claimed: '0', certified: '0' };
    const add = (k: keyof typeof zero, v: string) => { total[k] = new Decimal(total[k]).plus(v).toString(); };
    const addOther = (k: keyof typeof other, v: string) => { other[k] = new Decimal(other[k]).plus(v).toString(); };
    const lines = items.map((it) => {
      const price = new Decimal(it.unit_price);
      /* a line linked to several works sums them */
      const mine = site.lines.filter((x) => x.code === it.code) as { physical?: string; quantity: string | null }[];
      const sl = mine.length && mine.every((x) => x.physical !== undefined) ? { physical: mine.reduce((t, x) => t.plus(x.physical!), new Decimal(0)).toString(), quantity: mine.some((x) => x.quantity !== null) ? mine.reduce((t, x) => t.plus(x.quantity ?? 0), new Decimal(0)).toString() : null } : undefined;
      const cap = new Decimal(it.quantity).times(allowance);
      const n = {
        physical: sl?.physical !== undefined ? money(Decimal.min(sl.physical, cap).times(price)) : null,
        billable: sl?.quantity ? money(Decimal.min(sl.quantity, cap).times(price)) : null,
        claimed: claimed?.lines.find((l) => l.code === it.code)?.amount ?? '0',
        certified: bk.lines[String(it.code)] ?? '0',
      };
      /* a line not linked to the site has no A or B: it is left out of the comparison of A and B, never counted as 0 done */
      const linked = n.physical !== null;
      if (linked) { add('physical', n.physical!); add('billable', n.billable ?? '0'); add('claimed', n.claimed); add('certified', n.certified); }
      else { addOther('claimed', n.claimed); addOther('certified', n.certified); }
      return { code: it.code, linked, ...n, ...(linked ? reconcileContract({ physical: n.physical!, billable: n.billable ?? '0', claimed: n.claimed, certified: n.certified }) : { clientCut: Decimal.max(0, new Decimal(n.claimed).minus(n.certified)).toString() }) };
    });
    const allLinked = lines.every((l) => l.linked);
    /* audit RC-02: A in total is capped by the contract's ceiling too (every line at its allowance at once) */
    /* audit note on DEF-209: the linked lines' share of the ceiling is what the unlinked lines' certified leaves */
    const cap = Decimal.max(0, new Decimal(ceiling).minus(other.certified)).toString();
    const tot: ContractReconciled & typeof zero = { ...total, physical: Decimal.min(total.physical, cap).toString(), ...reconcileContract(total, cap) };
    /* audit RC-04: a newer certificate already with the client (submitted, not approved yet): what it adds is in flight */
    const lastNo = await db.selectFrom('con_certificates').select('number').where('contract_id', '=', c.id).where('state', '=', 'approved').orderBy('number', 'desc').executeTakeFirst() as Row | undefined;
    const sent = await db.selectFrom('con_certificates').select(['number', 'lines']).where('contract_id', '=', c.id).where('state', '=', 'submitted').where('number', '>', Number(lastNo?.number ?? 0)).orderBy('number', 'desc').executeTakeFirst() as Row | undefined;
    /* a submitted certificate has no result stored yet: the engine computes what it adds over what is booked */
    const out = sent ? certificate({ ...(await this.engineInput(db, c, null)), lines: json<CertificateLine[]>(sent.lines, []) }) : null;
    const pending = sent ? { number: Number(sent.number), amount: out && 'result' in out ? out.result.gross.current : null } : null;
    /* §7.4: the retention the client keeps is a contract asset until the right to it is unconditional; the books keep it on
       its own role, the report adds it to the contract asset; C-08: less what was released by then */
    const relRows = await db.selectFrom('con_releases').select('amount').where('contract_id', '=', c.id).where('kind', '=', 'retention').where('state', '=', 'approved').where('date', '<=', asOf).execute() as Row[];
    const retention = money(Decimal.max(0, new Decimal(bk.retention).minus(relRows.reduce((t: Decimal, x: Row) => t.plus(x.amount), new Decimal(0)))));
    return { asOf, lines, total: tot, retention, assetWithRetention: money(new Decimal(tot.contractAsset).plus(retention)), unlinked: { ...other, clientCut: Decimal.max(0, new Decimal(other.claimed).minus(other.certified)).toString() }, complete: allLinked, pending };
  }
  /* §7.4 expected loss: the project's cost at completion against the revenue of its signed contracts with the client; only
     for a signed contract with the client on a project, and only for a reader who may see the project's cost */
  private async lossOf(ctx: RequestContext, db: Kysely<any>, c: Row): Promise<ExpectedLoss | null> {
    if (c.direction !== 'client' || !c.project_id || c.state === 'draft') return null;
    const f = await this.costs.forecastOf(ctx, fromBin(c.project_id));
    if (!f) return null;
    const cs = await db.selectFrom('con_contracts').select(['id', 'currency', 'initial_amount']).where('project_id', '=', c.project_id).where('direction', '=', 'client').where('state', '!=', 'draft').execute() as Row[];
    const revs = cs.length ? await db.selectFrom('con_revisions').select(['contract_id', 'amount_change']).where('contract_id', 'in', cs.map((x) => x.id)).where('state', '=', 'approved').execute() as Row[] : [];
    const revenue = cs.map((x) => ({ currency: String(x.currency), amount: contractCeiling(String(x.initial_amount), revs.filter((v) => fromBin(v.contract_id) === fromBin(x.id)).map((v) => String(v.amount_change))) }));
    return expectedLoss({ eac: f.eac, base: f.currency, rates: f.rates, dataDate: f.dataDate, revenue });
  }
  async siteQuantities(ctx: RequestContext, id: string, asOf: string) {
    const { c, r } = await this.contractRights(ctx, id);
    if (!r.view) throw denied('Reading contracts needs its right');
    if (!c.project_id) return { asOf, lines: [] };
    const projectId = fromBin(c.project_id);
    const items = new Map((await r.db.selectFrom('con_items').select(['code', 'pay_rule', 'quantity']).where('contract_id', '=', c.id).execute() as Row[]).map((x) => [String(x.code), x]));
    const links = await r.db.selectFrom('con_item_links').selectAll().where('contract_id', '=', c.id).execute() as Row[];
    const allowance = new Decimal(c.allowance_pct ?? 0);
    /* the period ends where the company is (audit note on F-11b) */
    const country = ((await r.db.selectFrom('core_legal_entities').select('country').where('id', '=', c.legal_entity_id).executeTakeFirst()) as Row | undefined)?.country as string | undefined;
    const lines = [];
    for (const l of links) {
      const it = items.get(String(l.item_code));
      if (!it?.pay_rule) { lines.push({ code: l.item_code, rule: null, quantity: null, waitingAcceptance: 0, issues: ['no-rule'] }); continue; }
      const f = await this.site.billingFacts(r.db, projectId, fromBin(l.work_item_id), asOf);
      if (!f) { lines.push({ code: l.item_code, rule: it.pay_rule, quantity: null, waitingAcceptance: 0, issues: ['not-keyed'] }); continue; }
      const ids = l.component_ids ? json<string[]>(l.component_ids, []) : null;
      const pids = l.place_ids ? json<string[]>(l.place_ids, []) : null;
      /* F-11b: acceptance as it stood at the period's end, not as it is today */
      const accepted = await this.quality.acceptedCellsAt(r.db, projectId, fromBin(l.work_item_id), asOf, country ?? null);
      const res = billable({ rule: it.pay_rule as PayRule, parts: ids ? f.parts.filter((p) => ids.includes(p.id)) : f.parts, places: pids ? f.places.filter((p) => pids.includes(p.id)) : f.places, done: f.done, accepted, factor: Number(l.factor), shares: l.shares ? json<Record<string, number>>(l.shares, {}) : undefined });
      /* audit CB-03: beyond the line's quantity (and its allowance) it is said, as the certificate engine would refuse it */
      const over = new Decimal(res.quantity).gt(new Decimal(it.quantity ?? 0).times(allowance.div(100).plus(1)));
      /* F-11b: the places done per part, in the parts' order, to explain a claim beyond the site */
      const linkedParts = ids ? f.parts.filter((p) => ids.includes(p.id)) : f.parts;
      const linkedPlaces = pids ? f.places.filter((p) => pids.includes(p.id)) : f.places;
      const partsDone = linkedParts.map((p) => ({ code: p.code, places: linkedPlaces.filter((pl) => f.done.has(cellKey(p.id, pl.id))).length }));
      /* F-11b §4.3 A: the physical quantity, the equivalent of what is done by the credit weights (hold points only once
         accepted), whatever the payment rule pays */
      const weights = await this.cells.creditWeights(r.db, projectId, fromBin(l.work_item_id));
      const credit = workCredit({ id: fromBin(l.work_item_id), activityId: null, weight: 1, components: linkedParts.filter((p) => p.id).map((p) => ({ id: p.id!, holdPoint: p.holdPoint })), places: linkedPlaces.map((p) => p.id) }, weights, f.done, accepted);
      const physical = String(Math.round(credit * linkedPlaces.length * Number(l.factor) * 1e6) / 1e6);
      lines.push({ code: l.item_code, rule: it.pay_rule, quantity: String(res.quantity), waitingAcceptance: res.waitingAcceptance, issues: [...res.issues, ...(over ? ['over-quantity'] : [])], partsDone, physical, /* audit CD-04: line units per place, to say the reasons in the line's units */ factor: String(l.factor) });
    }
    return { asOf, lines };
  }
}
