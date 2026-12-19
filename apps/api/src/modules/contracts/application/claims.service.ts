/* Delay and loss claims (F-015, F-052; legacy claim.js and dl2.js): the claim file of a client contract and its delay
   events. Rights at the contract's place: contracts.contract.view to read, contracts.contract.manage to keep the
   events and the claim. Numbers stay with their owners and are only read here: the confirmed stoppages and the
   discrepancies sent to claim (site), the schedule's calculated critical path, baseline and actual finishes
   (project controls; the overhead and labour cost only for a reader allowed its costs), the letters out that waited for
   an answer (correspondence), the contract's ceiling and its approved certificates (contracts) and what finance
   received for them. The rules are pure, in @pax/domain delay-claim.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import Decimal from 'decimal.js';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  claimHeads, claimSummary, claimTotals, contractCeiling, criticalOf, claimDaysBetween, defaultEntitlement, defaultHeads, eventDays, financeCost, lateActivities, lateAnswers, localDay, netOf, noticeDue, noticeLate,
  stateIssue, DEFAULT_SETTINGS, HEAD_KINDS, type CertificateFact, type ClaimHead, type ClaimSettings, type CriticalStatus, type DelayCause, type DelayEntitlement, type DelayEvent, type DelaySource, type DelayState, type HeadKind,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from '../../company-core/public-api';
import { CorrespondenceService } from '../../correspondence/public-api';
import { DocumentsService } from '../../documents/public-api';
import { FinanceService, InvoiceService } from '../../finance/public-api';
import { SiteService } from '../../site/public-api';
import { ScheduleService } from '../../project-controls/public-api';

type Row = Record<string, any>;
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (path: string, message: string, title: string) => new ProblemException(400, 'validation', title, {}, [{ path, message }]);
const conflict = () => new ProblemException(409, 'version-conflict', 'Changed meanwhile');
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const STOP_CAUSE: Record<string, DelayCause> = { client: 'client', consultant: 'consultant', supplier: 'supplier', permits: 'permits', 'force-majeure': 'force-majeure', contractor: 'contractor', other: 'other' };
const owner = (id: string) => ({ module: 'contracts', type: 'delay-event', id });

export interface EventBody {
  title: string; description?: string | null; cause: DelayCause; entitlement?: DelayEntitlement; activityIds?: string[]; criticalManual?: CriticalStatus | null;
  from: string; to?: string | null; eotRequested?: number | null; concurrentDays?: number; notifiedOn?: string | null; noticeRef?: string | null; archiveRef?: string | null; inClaim?: boolean; evidence?: string[];
}
export interface FromSourceBody { source: Exclude<DelaySource, 'manual'>; key: string }
export interface ClaimBody { settings: ClaimSettings; heads: ClaimHead[]; deductions: { title: string; amount: string }[]; number?: string | null; date?: string | null; intro?: string | null; conclusion?: string | null; expectedVersion: number }

@Injectable()
export class ClaimsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly docs: DocumentsService,
    @Inject(FinanceService) private readonly finance: FinanceService,
    @Inject(InvoiceService) private readonly invoices: InvoiceService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
    @Inject(CorrespondenceService) private readonly letters: CorrespondenceService,
  ) {}

  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Claims are kept by people'); return ctx.actor.userId; }

  /* the contract and the rights at its place; a claim is a client contract's */
  private async access(ctx: RequestContext, contractId: string) {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    const c = await db.selectFrom('con_contracts').selectAll().where('id', '=', toBin(contractId)).executeTakeFirst() as Row | undefined;
    if (!c) throw notFound();
    const le = fromBin(c.legal_entity_id); const projectId = c.project_id ? fromBin(c.project_id) : null;
    let orgUnitId: string | null = null;
    if (projectId) {
      const p = await db.selectFrom('core_projects').select(['responsible_org_unit_id']).where('id', '=', c.project_id).executeTakeFirst() as Row | undefined;
      orgUnitId = p?.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null;
    }
    const scope = { projectId, legalEntityId: le, orgUnitId } as never;
    const ok = async (p: string) => (await this.authz.check(ctx, p, scope)).allowed;
    const [manage, view0, costs] = await Promise.all([ok('contracts.contract.manage'), ok('contracts.contract.view'), projectId ? ok('project-controls.cost.view') : Promise.resolve(false)]);
    if (!manage && !view0) throw denied('Not on the contracts of this place');
    if (c.direction !== 'client') throw new ProblemException(409, 'invalid-state', 'A delay claim is made on a contract with the client');
    return { db, me, c, le, projectId, manage, costs };
  }

  private async claimRow(db: Kysely<any>, c: Row): Promise<Row | null> {
    return (await db.selectFrom('con_claims').selectAll().where('contract_id', '=', c.id).executeTakeFirst() as Row | undefined) ?? null;
  }
  private settingsOf(cl: Row | null): ClaimSettings { return { ...DEFAULT_SETTINGS, ...json<Partial<ClaimSettings>>(cl?.settings, {}) }; }
  private headsOf(cl: Row | null): ClaimHead[] {
    const saved = json<ClaimHead[]>(cl?.heads, []);
    return saved.length ? HEAD_KINDS.map((k) => saved.find((h) => h.kind === k) ?? defaultHeads().find((h) => h.kind === k)!) : defaultHeads();
  }

  private eventOf(x: Row, facts: Map<string, { critical: boolean; totalFloat: number | null }>, asOf: string, evidence: number): DelayEvent & { activityIds: string[] } {
    const activityIds = json<string[]>(x.activity_ids, []);
    const known = activityIds.map((id) => facts.get(id)).filter((r): r is { critical: boolean; totalFloat: number | null } => !!r);
    const critical: CriticalStatus = known.length ? criticalOf(known) : ((x.critical_manual as CriticalStatus | null) ?? 'unknown');
    return {
      id: fromBin(x.id), code: x.code, from: day(x.from_date)!, to: day(x.to_date), days: eventDays(day(x.from_date)!, day(x.to_date), asOf),
      eotRequested: x.eot_requested === null ? null : Number(x.eot_requested), concurrentDays: Number(x.concurrent_days ?? 0), eotApproved: x.eot_approved === null ? null : Number(x.eot_approved),
      cause: x.cause, entitlement: x.entitlement, critical, notifiedOn: day(x.notified_on), noticeRef: x.notice_ref ?? null, evidenceCount: evidence, archiveRef: x.archive_ref ?? null,
      inClaim: !!x.in_claim, state: x.state, activityIds,
    };
  }

  /* ---------------------------------------------------------------- the whole claim */
  async get(ctx: RequestContext, contractId: string, asOfIn?: string) {
    const a = await this.access(ctx, contractId);
    const country = ((await a.db.selectFrom('core_legal_entities').select('country').where('id', '=', a.c.legal_entity_id).executeTakeFirst()) as Row | undefined)?.country as string | undefined;
    const asOf = asOfIn ?? localDay(country ?? null);
    const cl = await this.claimRow(a.db, a.c);
    const settings = this.settingsOf(cl);
    const rows = await a.db.selectFrom('con_delay_events').selectAll().where('contract_id', '=', a.c.id).orderBy('seq').execute() as Row[];
    const sched = a.projectId ? await this.schedule.delayFacts(a.db, a.projectId, a.costs) : null;
    const facts = new Map((sched?.activities ?? []).map((x) => [x.id, x]));
    const files = new Map<string, { id: string; name: string; kind: string; size: number; mime: string }[]>();
    for (const x of rows) files.set(fromBin(x.id), (await this.docs.list(a.db, owner(fromBin(x.id)), 'attachment')).map((f) => ({ id: f.id, name: f.name, kind: f.kind, size: f.size, mime: f.mime })));
    const events = rows.map((x) => this.eventOf(x, facts, asOf, files.get(fromBin(x.id))!.length));
    const summary = claimSummary(events, settings.noticeDays, asOf);

    /* contracts' own numbers: the ceiling and the original duration; approved certificates and what finance received */
    const revs = await a.db.selectFrom('con_revisions').select(['amount_change', 'days_change']).where('contract_id', '=', a.c.id).where('state', '=', 'approved').execute() as Row[];
    const ceiling = contractCeiling(String(a.c.initial_amount), revs.map((x) => String(x.amount_change)));
    const durationDays = a.c.starts_on && a.c.ends_on ? claimDaysBetween(day(a.c.starts_on)!, day(a.c.ends_on)!) + 1 : null;
    const certs = await a.db.selectFrom('con_certificates').select(['id', 'number', 'net', 'client_result', 'decided_at', 'client_decided_at']).where('contract_id', '=', a.c.id).where('state', '=', 'approved').orderBy('number').execute() as Row[];
    const keys = certs.map((x) => fromBin(x.id));
    const rc = keys.length ? await this.invoices.receiptsOf(a.db, a.le, 'contracts', 'certificate', keys) : new Map();
    const rk = keys.length ? await this.invoices.receiptsOf(a.db, a.le, 'contracts', 'certificate-client', keys) : new Map();
    const certFacts: CertificateFact[] = certs.map((x) => {
      const k = fromBin(x.id); const client = json<{ net?: string } | null>(x.client_result, null);
      return { ref: `${a.c.code}/${x.number}`, net: String(client?.net ?? x.net ?? '0'), certifiedOn: day(x.client_decided_at ?? x.decided_at) ?? asOf, receipts: [...(rc.get(k) ?? []), ...(rk.get(k) ?? [])] };
    });
    const decimals = await this.decimalsOf(a.db, a.le, a.c.currency);
    const costCurrencyOk = !sched?.currency || sched.currency === a.c.currency;
    const heads = claimHeads(this.headsOf(cl), settings, {
      contractAmount: new Decimal(ceiling).toString(), durationDays,
      overheadPerDay: costCurrencyOk ? sched?.overheadPerDay ?? null : null, labourCost: costCurrencyOk ? sched?.labourCost ?? null : null,
      certificates: certFacts, claimableCosts: null,
    }, summary.compensableDays, asOf, decimals);
    const deductions = json<{ title: string; amount: string }[]>(cl?.deductions, []);

    /* the late activities and milestones (the schedule's baseline against its actual finish) */
    const late = lateActivities(sched?.activities ?? [], events.map((e, i) => ({ ...e, description: rows[i]!.description })), asOf, settings.noticeDays);

    /* candidates: sources not yet turned into an event (one source makes one event) */
    const used = new Set(rows.map((x) => x.source_key).filter(Boolean));
    const src = a.projectId ? await this.site.claimSourcesOf(a.db, a.projectId) : { stoppages: [], discrepancies: [] };
    const ans = lateAnswers(await this.letters.answersDueOf(a.db, a.le, a.projectId), asOf);
    const candidates = {
      stoppages: src.stoppages.filter((s) => !used.has(`stoppage:${s.id}`)).map((s) => ({ key: s.id, ref: s.number, title: s.title, cause: s.cause, from: s.startedOn, to: s.endedOn, days: eventDays(s.startedOn, s.endedOn, asOf) })),
      discrepancies: src.discrepancies.filter((d) => !used.has(`discrepancy:${d.key}`)).map((d) => ({ key: d.key, ref: d.reportNumber, title: d.subject, date: d.reportDate, ours: d.ours, theirs: d.theirs })),
      letters: ans.filter((l) => !used.has(`letter:${l.id}`)).map((l) => ({ key: l.id, ref: l.number, title: l.subject, dueOn: l.dueOn, answeredOn: l.answeredOn, days: l.days })),
      activities: late.filter((x) => !x.events.length && !used.has(`activity:${x.id}`)).map((x) => ({ key: x.id, ref: x.code, title: x.name, days: x.days, milestone: x.milestone })),
    };
    const fin = financeCost(certFacts, settings.payDays, settings.financeRatePct, asOf);
    return {
      contract: { id: fromBin(a.c.id), code: a.c.code, title: a.c.title, partyName: a.c.party_name ?? a.c.party_code, currency: a.c.currency, ceiling: new Decimal(ceiling).toString(), startsOn: day(a.c.starts_on), endsOn: day(a.c.ends_on), durationDays, decimals, projectId: a.projectId },
      asOf, settings, version: cl ? Number(cl.version) : 0,
      text: { number: cl?.number ?? null, date: day(cl?.claim_date), intro: cl?.intro ?? null, conclusion: cl?.conclusion ?? null, submittedOn: day(cl?.submitted_on), submittedRef: cl?.submitted_ref ?? null },
      events: events.map((e, i) => {
        const x = rows[i]!;
        return { ...e, title: x.title, description: x.description ?? null, source: x.source as DelaySource, sourceRef: x.source_ref ?? null, criticalManual: x.critical_manual ?? null, version: Number(x.version),
          net: netOf(e), noticeDue: noticeDue(e, settings.noticeDays), noticeLate: noticeLate(e, settings.noticeDays, asOf), decidedOn: day(x.decided_on), decisionRef: x.decision_ref ?? null,
          evidence: files.get(e.id)!, activities: e.activityIds.map((id) => { const f = facts.get(id); return f ? { id, code: f.code, name: f.name, critical: f.critical } : { id, code: '?', name: '', critical: false }; }) };
      }),
      summary, heads: heads.heads, totals: claimTotals(heads.gross, deductions, decimals), deductions, finance: fin.rows,
      late: { finished: late.filter((x) => x.done && !x.milestone), open: late.filter((x) => !x.done && !x.milestone), milestones: late.filter((x) => x.milestone) },
      schedule: sched ? { dataDate: sched.dataDate, hasBaseline: sched.hasBaseline, activities: (sched.activities).map((x) => ({ id: x.id, code: x.code, name: x.name })), costsShown: a.costs, costCurrencyOk } : null,
      candidates,
      can: { manage: a.manage },
    };
  }

  private async decimalsOf(db: Kysely<any>, le: string, currency: string): Promise<number> {
    if (await this.finance.hasBooks(db, le)) { const b = await this.finance.bookOf(db, le); if (b.currency === currency) return Number(b.decimals); }
    return ['IRR', 'IRT'].includes(currency) ? 0 : 2;
  }

  /* ---------------------------------------------------------------- events */
  private check(b: EventBody) {
    if (b.to && b.to < b.from) throw invalid('to', 'order', 'The end is on or after the start');
    if (b.eotRequested !== undefined && b.eotRequested !== null && b.eotRequested < 0) throw invalid('eotRequested', 'negative', 'Days are zero or more');
    if ((b.concurrentDays ?? 0) < 0) throw invalid('concurrentDays', 'negative', 'Days are zero or more');
  }
  private async nextSeq(trx: Kysely<any>, c: Row) {
    const m = await trx.selectFrom('con_delay_events').select((eb) => eb.fn.max<number>('seq').as('m')).where('contract_id', '=', c.id).executeTakeFirst() as Row | undefined;
    return Number(m?.m ?? 0) + 1;
  }
  private async insert(trx: Kysely<any>, ctx: RequestContext, a: { me: string; c: Row }, b: EventBody, src: { source: DelaySource; key: string | null; ref: string | null }) {
    this.check(b);
    const id = uuidv7(); const seq = await this.nextSeq(trx, a.c);
    const code = `DL-${String(seq).padStart(2, '0')}`;
    await trx.insertInto('con_delay_events').values({
      id: toBin(id), contract_id: a.c.id, seq, code, title: b.title, description: b.description ?? null, source: src.source, source_key: src.key, source_ref: src.ref,
      cause: b.cause, entitlement: b.entitlement ?? defaultEntitlement(b.cause), activity_ids: b.activityIds?.length ? JSON.stringify(b.activityIds) : null, critical_manual: b.criticalManual ?? null,
      from_date: b.from, to_date: b.to ?? null, eot_requested: b.eotRequested ?? null, concurrent_days: b.concurrentDays ?? 0, notified_on: b.notifiedOn ?? null, notice_ref: b.noticeRef ?? null,
      archive_ref: b.archiveRef ?? null, in_claim: b.inClaim ?? true, state: b.notifiedOn || (b.noticeRef ?? '').trim() ? 'notified' : 'draft', created_by: toBin(a.me), updated_by: toBin(a.me),
    }).execute();
    if (b.evidence?.length) await this.docs.sync(trx, ctx, owner(id), 'attachment', b.evidence);
    await this.audit.record(trx, ctx, { action: 'contracts.delay.recorded', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(a.c.id), changes: { event: code, source: src.source, sourceRef: src.ref, cause: b.cause } });
    return { id, code };
  }

  async createEvent(ctx: RequestContext, contractId: string, b: EventBody) {
    const a = await this.access(ctx, contractId);
    if (!a.manage) throw denied('The contract manager keeps the delay events');
    return a.db.transaction().execute((trx) => this.insert(trx, ctx, a, b, { source: 'manual', key: null, ref: null }));
  }

  /* an event from one of the candidates, filled from its source (dates, cause, activities); a source makes one event */
  async fromSource(ctx: RequestContext, contractId: string, b: FromSourceBody) {
    const a = await this.access(ctx, contractId);
    if (!a.manage) throw denied('The contract manager keeps the delay events');
    const key = `${b.source}:${b.key}`;
    const country = ((await a.db.selectFrom('core_legal_entities').select('country').where('id', '=', a.c.legal_entity_id).executeTakeFirst()) as Row | undefined)?.country as string | undefined;
    const asOf = localDay(country ?? null);
    let body: EventBody; let ref: string | null = null;
    if (b.source === 'stoppage' || b.source === 'discrepancy') {
      if (!a.projectId) throw notFound();
      const src = await this.site.claimSourcesOf(a.db, a.projectId);
      if (b.source === 'stoppage') {
        const s = src.stoppages.find((x) => x.id === b.key); if (!s) throw notFound();
        ref = s.number; body = { title: s.title, description: s.description, cause: STOP_CAUSE[s.cause] ?? 'other', activityIds: s.activityIds, from: s.startedOn, to: s.endedOn };
      } else {
        const d = src.discrepancies.find((x) => x.key === b.key); if (!d) throw notFound();
        ref = d.reportNumber; body = { title: d.subject, description: d.note, cause: 'client', from: d.reportDate, to: d.answeredOn ?? d.reportDate };
      }
    } else if (b.source === 'letter') {
      const l = lateAnswers(await this.letters.answersDueOf(a.db, a.le, a.projectId), asOf).find((x) => x.id === b.key); if (!l) throw notFound();
      ref = l.number; body = { title: l.subject, description: null, cause: 'client', from: l.from, to: l.to ?? asOf };
    } else {
      if (!a.projectId) throw notFound();
      const facts = await this.schedule.delayFacts(a.db, a.projectId, false);
      const f = facts.activities.find((x) => x.id === b.key); if (!f || !f.baselineFinish) throw notFound();
      const done = f.status === 'done' && !!f.actualFinish;
      ref = f.code;
      const cause: DelayCause = f.responsible === 'employer' ? 'client' : f.responsible === 'consultant' ? 'consultant' : f.responsible === 'contractor' ? 'contractor' : 'other';
      body = { title: f.name, description: null, cause, activityIds: [f.id], from: new Date(Date.parse(`${f.baselineFinish}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10), to: done ? f.actualFinish : null };
    }
    return a.db.transaction().execute(async (trx) => {
      const dup = await trx.selectFrom('con_delay_events').select('id').where('contract_id', '=', a.c.id).where('source_key', '=', key).executeTakeFirst();
      if (dup) throw new ProblemException(409, 'already-used', 'This source already made an event');
      return this.insert(trx, ctx, a, body, { source: b.source, key, ref });
    });
  }

  private async eventRow(ctx: RequestContext, eid: string) {
    const db = this.database.tenant(ctx);
    const x = await db.selectFrom('con_delay_events').selectAll().where('id', '=', toBin(eid)).executeTakeFirst() as Row | undefined;
    if (!x) throw notFound();
    const a = await this.access(ctx, fromBin(x.contract_id));
    if (!a.manage) throw denied('The contract manager keeps the delay events');
    return { a, x };
  }

  async updateEvent(ctx: RequestContext, eid: string, b: EventBody & { expectedVersion: number }) {
    const { a, x } = await this.eventRow(ctx, eid);
    if (['accepted', 'partial', 'rejected'].includes(x.state)) throw new ProblemException(409, 'invalid-state', 'A decided event is kept as decided');
    this.check(b);
    await a.db.transaction().execute(async (trx) => {
      const notifiedNow = !!(b.notifiedOn || (b.noticeRef ?? '').trim());
      const state: DelayState = x.state === 'draft' && notifiedNow ? 'notified' : x.state === 'notified' && !notifiedNow ? 'draft' : x.state;
      const u = await trx.updateTable('con_delay_events').set((eb) => ({
        title: b.title, description: b.description ?? null, cause: b.cause, entitlement: b.entitlement ?? x.entitlement, activity_ids: b.activityIds?.length ? JSON.stringify(b.activityIds) : null, critical_manual: b.criticalManual ?? null,
        from_date: b.from, to_date: b.to ?? null, eot_requested: b.eotRequested ?? null, concurrent_days: b.concurrentDays ?? 0, notified_on: b.notifiedOn ?? null, notice_ref: b.noticeRef ?? null,
        archive_ref: b.archiveRef ?? null, in_claim: b.inClaim ?? true, state, updated_by: toBin(a.me), version: eb('version', '+', 1),
      })).where('id', '=', x.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict();
      if (b.evidence) await this.docs.sync(trx, ctx, owner(eid), 'attachment', b.evidence);
      await this.audit.record(trx, ctx, { action: 'contracts.delay.updated', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(a.c.id), changes: { event: x.code, cause: b.cause, from: b.from, to: b.to ?? null, eotRequested: b.eotRequested ?? null, concurrentDays: b.concurrentDays ?? 0 } });
    });
  }

  /* the client's decision on an event (or moving it back and forth before): checked by the domain's state rule */
  async setState(ctx: RequestContext, eid: string, b: { state: DelayState; eotApproved?: number | null; decidedOn?: string | null; decisionRef?: string | null; expectedVersion: number }) {
    const { a, x } = await this.eventRow(ctx, eid);
    const ev = this.eventOf({ ...x, eot_approved: b.eotApproved === undefined ? x.eot_approved : b.eotApproved }, new Map(), localDay(null), 0);
    const decided = ['accepted', 'partial', 'rejected'].includes(b.state);
    if (decided && (!b.decidedOn || !(b.decisionRef ?? '').trim())) throw invalid('decisionRef', 'missing', 'The client\'s decision needs its date and reference');
    const issue = stateIssue(ev, b.state);
    if (issue) throw new ProblemException(422, issue, 'This state cannot be set now', {}, [{ path: 'state', message: issue }]);
    await a.db.transaction().execute(async (trx) => {
      const u = await trx.updateTable('con_delay_events').set((eb) => ({
        state: b.state, eot_approved: decided && b.state !== 'rejected' ? b.eotApproved ?? null : b.state === 'rejected' ? 0 : x.eot_approved, decided_on: decided ? b.decidedOn ?? null : null, decision_ref: decided ? b.decisionRef ?? null : null,
        state_changed_at: new Date().toISOString().slice(0, 23).replace('T', ' '), updated_by: toBin(a.me), version: eb('version', '+', 1),
      })).where('id', '=', x.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict();
      await this.audit.record(trx, ctx, { action: 'contracts.delay.state', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(a.c.id), changes: { event: x.code, from: x.state, to: b.state, eotApproved: b.eotApproved ?? null, decisionRef: b.decisionRef ?? null } });
    });
  }

  async removeEvent(ctx: RequestContext, eid: string) {
    const { a, x } = await this.eventRow(ctx, eid);
    if (x.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only an event not yet notified is removed; a notified one is left out of the claim instead');
    await a.db.transaction().execute(async (trx) => {
      await this.docs.sync(trx, ctx, owner(eid), 'attachment', []);
      await trx.deleteFrom('con_delay_events').where('id', '=', x.id).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.delay.removed', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(a.c.id), changes: { event: x.code, sourceRef: x.source_ref ?? null } });
    });
  }

  /* ---------------------------------------------------------------- the claim file */
  async save(ctx: RequestContext, contractId: string, b: ClaimBody) {
    const a = await this.access(ctx, contractId);
    if (!a.manage) throw denied('The contract manager keeps the claim');
    const kinds = new Set<HeadKind>();
    for (const h of b.heads) { if (kinds.has(h.kind)) throw invalid('heads', h.kind, 'A head appears once'); kinds.add(h.kind); }
    const s = b.settings;
    if (s.noticeDays < 0 || s.payDays < 0) throw invalid('settings', 'negative', 'Days are zero or more');
    await a.db.transaction().execute(async (trx) => {
      const cl = await trx.selectFrom('con_claims').selectAll().where('contract_id', '=', a.c.id).forUpdate().executeTakeFirst() as Row | undefined;
      const v = { settings: JSON.stringify(s), heads: JSON.stringify(b.heads), deductions: JSON.stringify(b.deductions), number: b.number ?? null, claim_date: b.date ?? null, intro: b.intro ?? null, conclusion: b.conclusion ?? null, updated_by: toBin(a.me) };
      if (!cl) {
        if (b.expectedVersion !== 0) throw conflict();
        await trx.insertInto('con_claims').values({ id: toBin(uuidv7()), contract_id: a.c.id, ...v, created_by: toBin(a.me) }).execute();
      } else {
        const u = await trx.updateTable('con_claims').set((eb) => ({ ...v, version: eb('version', '+', 1) })).where('id', '=', cl.id).where('version', '=', b.expectedVersion).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) throw conflict();
      }
      await this.audit.record(trx, ctx, { action: 'contracts.claim.saved', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(a.c.id), changes: { heads: b.heads.filter((h) => h.on).map((h) => h.kind), settings: s } });
    });
  }

  /* the claim is submitted to the client: every claimable, notified event not yet decided becomes "submitted" */
  async submit(ctx: RequestContext, contractId: string, b: { submittedOn: string; ref: string; expectedVersion: number }) {
    const a = await this.access(ctx, contractId);
    if (!a.manage) throw denied('The contract manager submits the claim');
    return a.db.transaction().execute(async (trx) => {
      const cl = await trx.selectFrom('con_claims').selectAll().where('contract_id', '=', a.c.id).forUpdate().executeTakeFirst() as Row | undefined;
      if (!cl) throw new ProblemException(409, 'invalid-state', 'Save the claim first');
      const rows = await trx.selectFrom('con_delay_events').selectAll().where('contract_id', '=', a.c.id).forUpdate().execute() as Row[];
      const ready = rows.filter((x) => x.state === 'notified' && x.in_claim && x.entitlement !== 'none');
      if (!ready.length) throw new ProblemException(422, 'nothing-to-submit', 'No notified event is ready to be submitted');
      const u = await trx.updateTable('con_claims').set((eb) => ({ submitted_on: b.submittedOn, submitted_ref: b.ref, submitted_by: toBin(a.me), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', '=', cl.id).where('version', '=', b.expectedVersion).executeTakeFirst();
      if (!Number(u.numUpdatedRows)) throw conflict();
      await trx.updateTable('con_delay_events').set((eb) => ({ state: 'submitted', state_changed_at: new Date().toISOString().slice(0, 23).replace('T', ' '), updated_by: toBin(a.me), version: eb('version', '+', 1) })).where('id', 'in', ready.map((x) => x.id)).execute();
      await this.audit.record(trx, ctx, { action: 'contracts.claim.submitted', objectModule: 'contracts', objectType: 'contract', objectId: fromBin(a.c.id), changes: { ref: b.ref, submittedOn: b.submittedOn, events: ready.map((x) => x.code) } });
      return { submitted: ready.length };
    });
  }
}
