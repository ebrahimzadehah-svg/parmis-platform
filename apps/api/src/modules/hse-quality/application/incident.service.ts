/* The professional incident case (ADR-046 phase B; docs/architecture/INCIDENT_MANAGEMENT_ARCHITECTURE.md,
   INCIDENT_CLASSIFICATION_MODEL.md). Anyone on the project reports in a minute (quick report: what, when, where, who was
   hurt, how bad it could have been); the safety officers make it a case: the people affected with their outcome (kept
   apart from the incident and shown only to them), what happened and what could have happened in four dimensions, the
   process-safety tier, the regulatory reporting, the investigation and the management review. The lifecycle and its
   blocks come from @pax/domain hse-case.ts; mandatory controls (profiles.ts) cannot be switched off by any profile.
   Every change of status, classification, tier and reporting is kept in hse_incident_history with who, when and why. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  DIMENSIONS, INCIDENT_STAGE_SHEETS, checkSheet, type SheetData, belowNature, casesOf, checkPersons, nextAction, pseFromPersons, incidentCategory, isDowngrade, isHighPotential, isSifPotential, nextSteps, peopleSeverity, potentialWord, primaryKind, regulatoryOverdue,
  investigationBlocks, needsFormalInvestigation, requiresInvestigation, zonedTime, addDuration, ruleById, suggestRules, consolidate, KPI_DEFINITIONS, type SiteCounts, type IncidentRunFacts, type RuleFacts, type WorkCalendar, severityOfWord, stepTarget, suggestTier, validatedRootCauses, worst, worstPerson,
  type AffectedPerson, type CaseFacts, type IncidentStatus, type IncidentStep, type InjuryClass, type ProcessSafety, type Regulatory, type Severity, type SeveritySet,
} from '@pax/domain';
import type { ClassificationBody, IncidentDetailsBody, IncidentStepBody, PersonsBody, ProcessSafetyBody, QuickReportBody, RegulatoryBody, RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { DocumentsService } from '../../documents/public-api';
import { NumberingService } from '../../numbering/public-api';
import { HseService } from './hse.service';
import { InvestigationService } from './investigation.service';
import { ValidationService } from './validation.service';
import { ProcedureService } from '../../workflow/public-api';
import { CalendarService } from '../../company-core/public-api';
import type { Where } from './hse.service';

type Row = Record<string, any>;
type Access = Awaited<ReturnType<HseService['access']>>;
interface Severities { actual: SeveritySet; potential: SeveritySet }
interface Investigation { method: string; whys: string[]; rootCauses: string[]; findings: string | null; team: string[]; by: string; at: string }
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
/* JSON columns come back as text or already parsed, depending on the driver; a plain string value stays as it is */
const json = <T>(v: unknown): T => { if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return v as T; } };
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZERO: SeveritySet = { people: 0, environment: 0, asset: 0, operations: 0 };
const OPEN: IncidentStatus[] = ['draft', 'reported', 'assessed', 'investigating', 'review', 'actions'];
const SUBJECT = (id: string) => ({ module: 'hse-quality', type: 'incident', id });
interface Obligation { ruleId: string; applies: boolean; reason: string | null; decidedBy: string; decidedAt: string; triggerAt: string | null; due: string | null; deadlineId: string | null; submittedAt: string | null; submittedBy: string | null; reference: string | null }
/* stages a person finishes by hand from the timeline; the others follow the steps of the case */
const MANUAL_STAGES: Record<string, { manageOnly: boolean }> = { contain: { manageOnly: false }, prelim: { manageOnly: false }, regulatory: { manageOnly: true }, formal: { manageOnly: false }, capa: { manageOnly: true }, effect: { manageOnly: true } };

@Injectable()
export class IncidentService {
  constructor(
    @Inject(HseService) private readonly hse: HseService,
    @Inject(InvestigationService) private readonly investigations: InvestigationService,
    @Inject(ProcedureService) private readonly procedures: ProcedureService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(ValidationService) private readonly validation: ValidationService,
  ) {}

  /* ---------------------------------------------------------------- reading */

  private severities(r: Row): Severities { const s = r.severity ? json<Partial<Severities>>(r.severity) : {}; return { actual: { ...ZERO, ...(s.actual ?? {}) }, potential: { ...ZERO, ...(s.potential ?? {}) } }; }
  private personsOf = async (db: Kysely<any>, incidentId: unknown): Promise<(AffectedPerson & { seq: number })[]> =>
    (await db.selectFrom('hse_incident_persons').selectAll().where('incident_id', '=', incidentId as never).orderBy('seq').execute()).map((p) => ({
      id: fromBin(p.id), seq: Number(p.seq), person: p.person, employer: p.employer, employerName: p.employer_name ?? null, jobTitle: p.job_title ?? null, injuryClass: (p.injury_class ?? null) as InjuryClass | null,
      illness: Boolean(p.illness), permanent: Boolean(p.permanent), bodyPart: p.body_part ?? null, nature: p.nature ?? null, daysAway: Number(p.days_away), daysRestricted: Number(p.days_restricted), returnToWork: p.return_to_work ?? null,
    }));

  /* what each reader may see of the people: the safety officers everything; the reporter the names he gave; those who
     only see the records the outcome and days, the names only when the case is not private, never the medical details */
  private personsFor(persons: (AffectedPerson & { seq: number })[], r: Row, a: Access) {
    if (a.manage) return persons;
    const own = fromBin(r.reported_by) === a.me; const priv = Boolean(r.privacy);
    return persons.map((p) => ({ id: p.id, seq: p.seq, employer: p.employer, employerName: p.employerName ?? null, injuryClass: p.injuryClass ?? null, permanent: !!p.permanent, daysAway: p.daysAway, daysRestricted: p.daysRestricted,
      person: own || !priv ? p.person : null, jobTitle: own || !priv ? p.jobTitle ?? null : null, hidden: !(own || !priv) }));
  }

  private view(r: Row) {
    const s = this.severities(r);
    const ps = r.process_safety ? json<ProcessSafety>(r.process_safety) : null;
    const reg = r.regulatory ? json<Regulatory>(r.regulatory) : null;
    return {
      id: fromBin(r.id), projectId: r.project_id ? fromBin(r.project_id) : null, unitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, number: r.number, status: r.status as IncidentStatus, kind: r.kind, eventTypes: r.event_types ? json<string[]>(r.event_types) : [],
      occurredOn: day(r.occurred_on)!, occurredTime: r.occurred_time ?? null, title: r.title, location: r.location ?? null, activityId: r.activity_id ? fromBin(r.activity_id) : null,
      description: r.description ?? null, immediateAction: r.immediate_action ?? null, privacy: Boolean(r.privacy),
      severity: s, actualSeverity: worst(s.actual), potentialSeverity: worst(s.potential), highPotential: isHighPotential(s.potential), sifPotential: isSifPotential(s.potential),
      potential: r.potential, injuryClass: r.injury_class ?? null, permanent: Boolean(r.permanent), daysAway: Number(r.days_away), daysRestricted: Number(r.days_restricted),
      category: incidentCategory({ kind: r.kind, injuryClass: r.injury_class, permanent: Boolean(r.permanent) }),
      verified: !!r.assessed_at, assessedBy: r.assessed_by ? fromBin(r.assessed_by) : null, assessedAt: iso(r.assessed_at),
      investigationRequired: Boolean(r.investigation_required), investigationOwner: r.investigation_owner ? fromBin(r.investigation_owner) : null, investigationDue: day(r.investigation_due),
      investigationOverdue: !!r.investigation_due && ['assessed', 'investigating'].includes(r.status) && day(r.investigation_due)! < today(),
      investigation: r.investigation ? json<Investigation>(r.investigation) : null, reviewedBy: r.reviewed_by ? fromBin(r.reviewed_by) : null, reviewedAt: iso(r.reviewed_at),
      processSafety: ps ? { ...ps, suggestedTier: suggestTier(ps) } : null, pseTier: ps?.confirmedTier ?? null,
      regulatory: reg, regulatoryOverdue: regulatoryOverdue(reg, today()), reopened: Number(r.reopened),
      discoveredAt: iso(r.discovered_at), employerAwareAt: iso(r.employer_aware_at), emergency: r.emergency ?? null, toVerify: r.to_verify ? json<string[]>(r.to_verify) : [],
      reportedBy: fromBin(r.reported_by), reportedAt: iso(r.created_at), closedBy: r.closed_by ? fromBin(r.closed_by) : null, closedAt: iso(r.closed_at), voidReason: r.void_reason ?? null, version: Number(r.version),
    };
  }

  /* the incidents of a project, or of a site or plant itself (those without a project) */
  async list(ctx: RequestContext, at: string | Where, q: { status?: string; kind?: string }) {
    const where: Where = typeof at === 'string' ? { projectId: at } : at;
    const a = await this.hse.accessAt(ctx, where);
    let s = where.projectId ? a.db.selectFrom('hse_incidents').selectAll().where('project_id', '=', toBin(where.projectId))
      : a.db.selectFrom('hse_incidents').selectAll().where('operational_unit_id', '=', toBin(where.unitId!)).where('project_id', 'is', null);
    if (!a.view) s = s.where('reported_by', '=', toBin(a.me));
    if (q.status === 'open') s = s.where('status', 'in', OPEN); else if (q.status) s = s.where('status', '=', q.status);
    if (q.kind) s = s.where('kind', '=', q.kind);
    const items = (await s.orderBy('occurred_on', 'desc').orderBy('number', 'desc').limit(1000).execute()).map((r) => this.view(r));
    const ids = items.map((i) => toBin(i.id));
    const open = ids.length ? await a.db.selectFrom('wf_capa_actions').select(['source_id', 'status', 'due_on']).where('source_module', '=', 'hse-quality').where('source_type', '=', 'incident').where('source_id', 'in', ids).where('status', 'in', ['assigned', 'in-progress', 'implemented', 'verified']).execute() : [];
    const t = today();
    return {
      items: items.map((i) => { const mine = open.filter((x) => fromBin(x.source_id) === i.id); const { investigation, regulatory, processSafety, ...rest } = i; void investigation; void regulatory; void processSafety;
        return { ...rest, openActions: mine.length, overdueActions: mine.filter((x) => (x.status === 'assigned' || x.status === 'in-progress') && !!x.due_on && day(x.due_on)! < t).length }; }),
      can: { create: a.create, view: a.view, manage: a.manage }, names: await this.hse.names(items.flatMap((i) => [i.reportedBy, i.investigationOwner ?? ''])),
    };
  }

  private async row(ctx: RequestContext, id: string) { return this.hse.incidentRow(ctx, id); }

  private async facts(db: Kysely<any>, r: Row, persons: AffectedPerson[]): Promise<CaseFacts & { hipo: boolean; reviewWhy: string | null; formal: boolean }> {
    const s = this.severities(r);
    const c = await this.hse.controls(db, this.hse.where(r));
    /* a root cause counts once a person validated it in the workspace (phase C) */
    const ws = (await this.investigations.load(db, r)).w;
    const open = await db.selectFrom('wf_capa_actions').select('id').where('source_module', '=', 'hse-quality').where('source_type', '=', 'incident').where('source_id', '=', r.id).where('status', 'in', ['assigned', 'in-progress', 'implemented', 'verified']).execute();
    const hipo = isHighPotential(s.potential) || peopleSeverity(persons) >= 4;
    const reviewWhy = hipo && c.on('hse.hipo-escalation') ? 'high-potential' : c.on('hse.management-review') ? 'profile' : null;
    return {
      status: r.status, investigationRequired: requiresInvestigation(persons, s.potential, Boolean(r.investigation_required)) || (hipo && c.on('hse.hipo-escalation')),
      hasRootCause: validatedRootCauses(ws).length > 0, openActions: open.length, reviewRequired: reviewWhy !== null,
      classified: persons.length === 0 || checkPersons(persons, true).length === 0, hipo, reviewWhy,
      formal: needsFormalInvestigation(c.on('hse.formal-investigation-team'), hipo, incidentCategory({ kind: r.kind, injuryClass: r.injury_class, permanent: Boolean(r.permanent) })),
    };
  }

  async get(ctx: RequestContext, id: string) {
    const { r, a } = await this.row(ctx, id);
    const v = this.view(r);
    const persons = await this.personsOf(a.db, r.id);
    const f = await this.facts(a.db, r, persons);
    const actions = await this.hse.actionsOf(a.db, 'incident', id);
    const history = (await a.db.selectFrom('hse_incident_history').selectAll().where('incident_id', '=', r.id).orderBy('at').execute()).map((h) => ({
      kind: h.kind, from: h.from_value ? json<unknown>(h.from_value) : null, to: h.to_value ? json<unknown>(h.to_value) : null, note: h.note ?? null, by: fromBin(h.by_user), at: iso(h.at),
    }));
    const c = await this.hse.controls(a.db, this.hse.where(r));
    const own = fromBin(r.reported_by) === a.me;
    const visible = this.personsFor(persons, r, a);
    const names = [v.reportedBy, v.closedBy ?? '', v.assessedBy ?? '', v.investigationOwner ?? '', v.reviewedBy ?? '', ...(v.investigation?.team ?? []), v.investigation?.by ?? '', ...history.map((h) => h.by),
      ...actions.flatMap((x) => [x.owner, x.verifiedBy ?? '', ...x.history.map((h) => h.by)]), ...visible.map((p) => (p.person && UUID_RE.test(p.person) ? p.person : ''))];
    return {
      ...v, persons: visible, cases: casesOf(persons), personsCount: persons.length, actions, history,
      photos: await this.documents.list(a.db, { module: 'hse-quality', type: 'incident', id }, 'photo'),
      steps: a.manage || (own && r.status === 'draft') ? nextSteps(f).filter((x) => a.manage || x.step === 'submit') : [],
      next: await this.next(a.db, r, persons, f, history.some((h) => h.kind === 'classification')),
      facts: { investigationRequired: f.investigationRequired, reviewRequired: f.reviewRequired, reviewWhy: f.reviewWhy, highPotential: f.hipo, classified: f.classified },
      pseSuggestionFromPersons: pseFromPersons(persons),
      can: { edit: a.manage || (own && ['draft', 'reported'].includes(r.status)), manage: a.manage, medical: a.manage, view: a.view },
      controls: { profile: c.profile, ...c.map }, names: await this.hse.names(names),
    };
  }

  /* ADR-051: what the case needs next, who does it and what is still missing, from the same facts the steps check */
  private async next(db: Kysely<any>, r: Row, persons: AffectedPerson[], f: Awaited<ReturnType<IncidentService['facts']>>, classifiedOnce: boolean) {
    const acts = await db.selectFrom('wf_capa_actions').select(['status', 'owner_user_id', 'due_on']).where('source_module', '=', 'hse-quality').where('source_type', '=', 'incident').where('source_id', '=', r.id).execute();
    const inWork = acts.filter((x) => x.status === 'assigned' || x.status === 'in-progress');
    const live = ['investigating', 'actions', 'assessed'].includes(r.status);
    const n = nextAction({
      ...f, reviewed: !!r.reviewed_at, investigationStarted: !!r.investigation_owner, severityReviewed: classifiedOnce || !!r.assessed_at,
      persons: persons.length, unclassified: persons.filter((p) => !p.injuryClass).length, natureConflicts: persons.filter(belowNature).length,
      toVerify: r.to_verify ? json<string[]>(r.to_verify).length : 0,
      investigationMissing: r.status === 'investigating' ? investigationBlocks((await this.investigations.load(db, r)).w, f.formal) : [],
      stagesOpen: { rca: live && r.status === 'investigating' ? await this.stagesBefore(db, fromBin(r.id), 'rca') : null, closure: live && r.status !== 'investigating' ? await this.stagesBefore(db, fromBin(r.id), 'closure') : null },
      actions: { inWork: inWork.length, toVerify: acts.filter((x) => x.status === 'implemented').length, toReview: acts.filter((x) => x.status === 'verified').length, total: acts.filter((x) => x.status !== 'cancelled').length },
    });
    const dues = inWork.map((x) => day(x.due_on)).filter((x): x is string => !!x).sort();
    return { ...n, owners: [...new Set(inWork.filter((x) => x.owner_user_id).map((x) => fromBin(x.owner_user_id)))], actionDue: dues[0] ?? null };
  }

  /* ---------------------------------------------------------------- the procedure of the case (ADR-047) */

  /* what the procedure judges its optional stages on, from the case as it stands */
  private async runFacts(db: Kysely<any>, r: Row): Promise<IncidentRunFacts> {
    const persons = await this.personsOf(db, r.id);
    const f = await this.facts(db, r, persons);
    const acts = await db.selectFrom('wf_capa_actions').select('id').where('source_module', '=', 'hse-quality').where('source_type', '=', 'incident').where('source_id', '=', r.id).where('status', '!=', 'cancelled').execute();
    const ps = r.process_safety ? json<ProcessSafety>(r.process_safety) : null;
    return { investigationRequired: f.investigationRequired, formal: f.formal, reviewRequired: f.reviewRequired && f.investigationRequired, highPotential: f.hipo,
      category: incidentCategory({ kind: r.kind, injuryClass: r.injury_class, permanent: Boolean(r.permanent) }), processSafety: !!ps?.lopc, hasActions: acts.length > 0 };
  }

  /* the report starts the procedure of the place's profile; its clocks start at the occurrence (local time of the place),
     the discovery and the employer's awareness; the report itself is the flash report */
  private async startProcedure(db: Kysely<any>, ctx: RequestContext, id: string): Promise<void> {
    const r = await db.selectFrom('hse_incidents').selectAll().where('id', '=', toBin(id)).executeTakeFirstOrThrow();
    if (await this.procedures.runOf(db, SUBJECT(id))) return;
    const where = this.hse.where(r);
    const profile = (await this.hse.controls(db, where)).profile;
    const cal = await this.calendars.forPlace(db, { projectId: where.projectId, operationalUnitId: where.unitId });
    const now = Date.now();
    const occurrence = Math.min(now, zonedTime(day(r.occurred_on)!, r.occurred_time ?? '00:00', cal.timeZone));
    const at = (v: unknown) => (v ? Date.parse(iso(v)!) : null);
    await this.procedures.start(db, ctx, {
      procedureKey: `hse-quality.incident.${profile}`, subject: { ...SUBJECT(id), title: `${r.number} — ${r.title}`, link: `/hse/inc/${id}` },
      place: { projectId: where.projectId, operationalUnitId: where.unitId, legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null },
      context: { ...(await this.runFacts(db, r)) }, people: { reporter: [fromBin(r.reported_by)], leader: r.investigation_owner ? [fromBin(r.investigation_owner)] : [] },
      triggers: { occurrence, discovery: at(r.discovered_at) ?? occurrence, 'employer-awareness': at(r.employer_aware_at) ?? now, submission: now },
    });
    await this.procedures.finish(db, { ...ctx, actor: { kind: 'user', userId: fromBin(r.reported_by), channel: 'ui' } } as RequestContext, SUBJECT(id), 'flash');
  }

  /* the case changed (people, classification, process safety, actions): the procedure judges what is still to come on it */
  async syncProcedure(db: Kysely<any>, ctx: RequestContext, id: string): Promise<string[]> {
    const r = await db.selectFrom('hse_incidents').selectAll().where('id', '=', toBin(id)).executeTakeFirstOrThrow();
    return this.procedures.updateContext(db, ctx, SUBJECT(id), { ...(await this.runFacts(db, r)) });
  }

  /* a step of the case needs its stage of the procedure to be reached first (no step skips the procedure) */
  /* the stages still open before a stage of the procedure is reached; null once it is reached or without procedure */
  private async stagesBefore(db: Kysely<any>, id: string, node: string): Promise<string[] | null> {
    const run = await this.procedures.runOf(db, SUBJECT(id));
    if (!run || run.status !== 'active') return null;
    const st = json<{ stages: Record<string, { status: string }> }>(run.state).stages[node]?.status;
    if (st === 'active' || st === 'skipped' || st === 'done') return null;
    return (await this.procedures.activeOf(db, SUBJECT(id))).map((x) => x.node);
  }
  private async needStage(db: Kysely<any>, id: string, node: string): Promise<void> {
    const open = await this.stagesBefore(db, id, node);
    if (open) throw new ProblemException(409, 'procedure-stages-open', `Finish these stages of the procedure first: ${open.join(', ')}`, { stages: open.join(',') });
  }

  /* ---------------------------------------------------------------- quick report */

  private kindOf(persons: AffectedPerson[], actual: SeveritySet, types: string[]): string {
    if (persons.length) return 'injury';
    const k = primaryKind(persons, actual);
    if (k !== 'near-miss') return k;
    if (types.includes('environmental-release') || types.includes('loss-of-containment')) return 'environment';
    if (types.includes('property-damage') || types.includes('fire') || types.includes('explosion')) return 'property';
    return 'near-miss';
  }

  private async history(db: Kysely<any>, incidentId: unknown, kind: 'status' | 'classification' | 'process-safety' | 'regulatory', from: unknown, to: unknown, note: string | null, by: string) {
    await db.insertInto('hse_incident_history').values({ id: toBin(uuidv7()), incident_id: incidentId as never, kind, from_value: from === null ? null : JSON.stringify(from), to_value: JSON.stringify(to), note, by_user: toBin(by) }).execute();
  }

  async quickReport(ctx: RequestContext, at: string | Where, b: QuickReportBody): Promise<{ id: string; number: string }> {
    const where: Where = typeof at === 'string' ? { projectId: at } : at;
    const a = await this.hse.accessAt(ctx, where);
    const projectId = a.p.id;
    if (!a.create) throw denied('Reporting an incident needs the right to report safety records');
    if (b.occurredOn > today()) throw new ProblemException(400, 'validation', 'An incident is of today or before', {}, [{ path: 'occurredOn', message: 'future' }]);
    const persons: AffectedPerson[] = b.persons.map((p, i) => ({ id: String(i), person: p.person, employer: p.employer, employerName: p.employerName ?? null }));
    /* the reporter's estimate of how bad it could have been: preliminary until the safety officer classifies it */
    const potential: SeveritySet = { ...ZERO, people: severityOfWord(b.potential) };
    const sev: Severities = { actual: ZERO, potential };
    return a.db.transaction().execute(async (trx) => {
      const id = uuidv7();
      const number = await this.numbering.next(trx, {
        documentType: 'hse.incident', scope: { ...a.scope, operationalUnitId: projectId ? null : a.p.operationalUnitId }, date: b.occurredOn, vars: { PRJ: a.p.code }, owner: { module: 'hse-quality', type: 'incident', id },
        fallback: { scope: projectId ? { type: 'project', id: projectId } : { type: 'operational-unit', id: a.p.operationalUnitId! }, pattern: '{PRJ}-INC-{SEQ:3}', reset: 'never', calendar: 'persian', assignOn: 'submit' },
      });
      const status: IncidentStatus = b.draft ? 'draft' : 'reported';
      await trx.insertInto('hse_incidents').values({
        id: toBin(id), project_id: projectId ? toBin(projectId) : null, operational_unit_id: a.p.operationalUnitId ? toBin(a.p.operationalUnitId) : null,
        discovered_at: b.discoveredAt ? instant(new Date(b.discoveredAt)) : null, employer_aware_at: b.employerAwareAt ? instant(new Date(b.employerAwareAt)) : null, emergency: b.emergency ?? null, to_verify: JSON.stringify(b.toVerify ?? []),
        legal_entity_id: a.scope.legalEntityId && toBin(a.scope.legalEntityId), org_unit_id: a.scope.orgUnitId && toBin(a.scope.orgUnitId), number,
        kind: this.kindOf(persons, ZERO, b.eventTypes), event_types: JSON.stringify(b.eventTypes), occurred_on: b.occurredOn, occurred_time: b.occurredTime ?? null, title: b.title, location: b.location ?? null,
        activity_id: b.activityId ? toBin(b.activityId) : null, description: b.description ?? null, immediate_action: b.immediateAction ?? null, potential: b.potential, severity: JSON.stringify(sev),
        privacy: !!b.privacy, status, reported_by: toBin(a.me), created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      let seq = 0;
      for (const p of b.persons) await trx.insertInto('hse_incident_persons').values({ id: toBin(uuidv7()), incident_id: toBin(id), project_id: projectId ? toBin(projectId) : null, person: p.person, employer: p.employer, employer_name: p.employerName ?? null, seq: seq++, created_by: toBin(a.me), updated_by: toBin(a.me) }).execute();
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'incident', id }, 'photo', b.photos);
      await this.history(trx, toBin(id), 'status', null, status, null, a.me);
      await this.audit.record(trx, ctx, { action: 'hse.incident.reported', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId, changes: { number, eventTypes: b.eventTypes, potential: b.potential, persons: b.persons.length, draft: !!b.draft } });
      /* notified at once, before any assessment or approval (hse.immediate-notification); a draft is not yet a report */
      if (!b.draft) await this.hse.alert(trx, a.scope, a.me, `${number} — ${b.title}`, [a.p.code, b.occurredOn, isHighPotential(potential) ? 'HIGH POTENTIAL' : null].filter(Boolean).join(' · '), `/hse/inc/${id}`);
      /* ADR-047: a report starts the case's procedure; the report itself is the flash report */
      if (!b.draft) await this.startProcedure(trx, ctx, id);
      return { id, number };
    });
  }

  private version(r: Row, expected: number) { if (expected !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed by someone else'); }
  private open(r: Row) { if (!OPEN.includes(r.status)) throw state('A closed, archived or void incident does not change; reopen it first'); }
  private async bump(db: Kysely<any>, r: Row, me: string, set: Record<string, unknown>) {
    await db.updateTable('hse_incidents').set((eb) => ({ ...set, updated_by: toBin(me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
  }

  async saveDetails(ctx: RequestContext, id: string, b: IncidentDetailsBody): Promise<{ version: number }> {
    const { r, a } = await this.row(ctx, id);
    const own = fromBin(r.reported_by) === a.me;
    if (!(a.manage || (own && ['draft', 'reported'].includes(r.status)))) throw denied('The reporter changes his report until it is assessed; then the safety officers');
    this.open(r); this.version(r, b.expectedVersion);
    if (b.occurredOn > today()) throw new ProblemException(400, 'validation', 'An incident is of today or before', {}, [{ path: 'occurredOn', message: 'future' }]);
    await a.db.transaction().execute(async (trx) => {
      const persons = await this.personsOf(trx, r.id);
      await this.bump(trx, r, a.me, { title: b.title, occurred_on: b.occurredOn, occurred_time: b.occurredTime ?? null, location: b.location ?? null, activity_id: b.activityId ? toBin(b.activityId) : null,
        description: b.description ?? null, immediate_action: b.immediateAction ?? null, event_types: JSON.stringify(b.eventTypes), privacy: b.privacy, kind: this.kindOf(persons, this.severities(r).actual, b.eventTypes),
        ...(b.discoveredAt !== undefined ? { discovered_at: b.discoveredAt ? instant(new Date(b.discoveredAt)) : null } : {}), ...(b.employerAwareAt !== undefined ? { employer_aware_at: b.employerAwareAt ? instant(new Date(b.employerAwareAt)) : null } : {}),
        ...(b.emergency !== undefined ? { emergency: b.emergency } : {}), ...(b.toVerify !== undefined ? { to_verify: JSON.stringify(b.toVerify) } : {}) });
      await this.documents.sync(trx, ctx, { module: 'hse-quality', type: 'incident', id }, 'photo', b.photos);
      await this.audit.record(trx, ctx, { action: 'hse.incident.changed', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { eventTypes: b.eventTypes, privacy: b.privacy } });
    });
    return { version: Number(r.version) + 1 };
  }

  /* the people affected and their outcome (safety officers): the people severity, the summary on the incident and the
     investigation requirement follow; lowering the outcome after the assessment needs a reason */
  async savePersons(ctx: RequestContext, id: string, b: PersonsBody): Promise<{ version: number }> {
    const { r, a } = await this.row(ctx, id);
    if (!a.manage) throw denied('The safety officers record the people affected and their outcome');
    this.open(r); this.version(r, b.expectedVersion);
    const persons: AffectedPerson[] = b.persons.map((p, i) => ({ ...p, id: p.id ?? String(i) }));
    const issues = checkPersons(persons, false);
    if (issues.length) throw new ProblemException(400, 'validation', 'Check the people affected', {}, issues.map((i) => ({ path: i.path, message: i.code })));
    const before = await this.personsOf(a.db, r.id);
    const sev = this.severities(r);
    const after: Severities = { actual: { ...sev.actual, people: peopleSeverity(persons) }, potential: { ...sev.potential, people: Math.max(sev.potential.people, peopleSeverity(persons)) as Severity } };
    await this.guardDowngrade(r, sev, after, b.justification ?? null);
    const w = worstPerson(persons);
    const c = casesOf(persons);
    await a.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hse_incident_persons').where('incident_id', '=', r.id).execute();
      let seq = 0;
      for (const p of persons) await trx.insertInto('hse_incident_persons').values({
        id: toBin(uuidv7()), incident_id: r.id, project_id: r.project_id, person: p.person, employer: p.employer, employer_name: p.employerName ?? null, job_title: p.jobTitle ?? null,
        injury_class: p.injuryClass ?? null, illness: !!p.illness, permanent: !!p.permanent, body_part: p.bodyPart ?? null, nature: p.nature ?? null, days_away: p.daysAway ?? 0, days_restricted: p.daysRestricted ?? 0,
        return_to_work: p.returnToWork ?? null, seq: seq++, created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      /* the incident keeps only a non-identifying summary: the worst outcome and the days (H-1 lists and categories) */
      await this.bump(trx, r, a.me, { severity: JSON.stringify(after), potential: potentialWord(worst(after.potential)), kind: this.kindOf(persons, after.actual, json<string[]>(r.event_types ?? '[]')),
        injury_class: w?.injuryClass ?? null, permanent: !!w?.permanent, days_away: c.daysAway, days_restricted: c.daysRestricted,
        investigation_required: r.assessed_at ? requiresInvestigation(persons, after.potential, Boolean(r.investigation_required)) : Boolean(r.investigation_required),
        person: null, job_title: null, body_part: null, nature: null });
      if (peopleSeverity(before) !== peopleSeverity(persons)) await this.history(trx, r.id, 'classification', { people: peopleSeverity(before) }, { people: peopleSeverity(persons) }, b.justification ?? null, a.me);
      await this.audit.record(trx, ctx, { action: 'hse.incident.persons', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { persons: persons.length, cases: c.cases, recordable: c.recordable, lti: c.lti } });
      await this.syncProcedure(trx, ctx, id);
    });
    return { version: Number(r.version) + 1 };
  }

  private async guardDowngrade(r: Row, before: Severities, after: Severities, justification: string | null) {
    /* hse.downgrade-justified is mandatory: no profile switches it off */
    if (r.assessed_at && isDowngrade(before, after) && !(justification && justification.trim().length >= 3)) throw new ProblemException(400, 'justification-required', 'Lowering a classification after the assessment needs a written reason', {}, [{ path: 'justification', message: 'required' }]);
  }

  /* what happened (environment, assets, operations; people follow the persons) and what could have happened */
  async classify(ctx: RequestContext, id: string, b: ClassificationBody): Promise<{ version: number }> {
    const { r, a } = await this.row(ctx, id);
    if (!a.manage) throw denied('The safety officers classify an incident');
    this.open(r); this.version(r, b.expectedVersion);
    const persons = await this.personsOf(a.db, r.id);
    const before = this.severities(r);
    const people = peopleSeverity(persons);
    const after: Severities = { actual: { people, ...b.actual } as SeveritySet, potential: { ...b.potential, people: Math.max(b.potential.people, people) as Severity } as SeveritySet };
    /* what could have happened is never less than what happened */
    for (const d of DIMENSIONS) if (after.potential[d] < after.actual[d]) after.potential[d] = after.actual[d];
    await this.guardDowngrade(r, before, after, b.justification ?? null);
    await a.db.transaction().execute(async (trx) => {
      await this.bump(trx, r, a.me, { severity: JSON.stringify(after), potential: potentialWord(worst(after.potential)), kind: this.kindOf(persons, after.actual, json<string[]>(r.event_types ?? '[]')),
        investigation_required: r.assessed_at ? requiresInvestigation(persons, after.potential, Boolean(r.investigation_required)) : Boolean(r.investigation_required) });
      await this.history(trx, r.id, 'classification', before, after, b.justification ?? null, a.me);
      await this.audit.record(trx, ctx, { action: 'hse.incident.classified', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { before, after, justification: b.justification ?? null } });
      await this.syncProcedure(trx, ctx, id);
    });
    return { version: Number(r.version) + 1 };
  }

  async saveProcessSafety(ctx: RequestContext, id: string, b: ProcessSafetyBody): Promise<{ version: number; suggestedTier: number }> {
    const { r, a } = await this.row(ctx, id);
    if (!a.manage) throw denied('The safety officers classify process safety events');
    this.open(r); this.version(r, b.expectedVersion);
    const old = r.process_safety ? json<ProcessSafety>(r.process_safety) : null;
    const ps: ProcessSafety = { lopc: b.lopc, consequences: b.consequences, tier3: b.tier3 ?? null, material: b.material ?? null, note: b.note ?? null,
      confirmedTier: b.confirmedTier ?? null, confirmedBy: b.confirmedTier === undefined || b.confirmedTier === null ? null : a.me, confirmedAt: b.confirmedTier === undefined || b.confirmedTier === null ? null : new Date().toISOString() };
    const tier = suggestTier(ps);
    /* lowering a confirmed tier is a downgrade: it needs its reason (in the note) */
    if (old?.confirmedTier && ps.confirmedTier !== null && ps.confirmedTier !== undefined && (ps.confirmedTier === 0 || ps.confirmedTier > old.confirmedTier) && !(b.note && b.note.trim().length >= 3)) {
      throw new ProblemException(400, 'justification-required', 'Lowering a confirmed tier needs a written reason', {}, [{ path: 'note', message: 'required' }]);
    }
    await a.db.transaction().execute(async (trx) => {
      await this.bump(trx, r, a.me, { process_safety: JSON.stringify(ps) });
      await this.history(trx, r.id, 'process-safety', old ? { confirmedTier: old.confirmedTier ?? null } : null, { suggestedTier: tier, confirmedTier: ps.confirmedTier ?? null }, b.note ?? null, a.me);
      await this.audit.record(trx, ctx, { action: 'hse.incident.process-safety', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { lopc: b.lopc, suggestedTier: tier, confirmedTier: ps.confirmedTier ?? null } });
      await this.syncProcedure(trx, ctx, id);
    });
    return { version: Number(r.version) + 1, suggestedTier: tier };
  }

  async saveRegulatory(ctx: RequestContext, id: string, b: RegulatoryBody): Promise<{ version: number }> {
    const { r, a } = await this.row(ctx, id);
    if (!a.manage) throw denied('The safety officers record the regulatory reporting');
    if (r.status === 'void') throw state('A void incident does not change');
    this.version(r, b.expectedVersion);
    const { expectedVersion, ...input } = b; void expectedVersion;
    const old = r.regulatory ? json<Regulatory & { deadlineId?: string | null }>(r.regulatory) : null;
    const reg: Regulatory & { deadlineId?: string | null } = { ...input, deadlineId: old?.deadlineId ?? null };
    await a.db.transaction().execute(async (trx) => {
      /* ADR-047: a notification the law requires becomes a statutory deadline of its own (never extended, never
         changed by the internal procedure); the reporting stage is done once the obligation is assessed */
      if (reg.reportable === 'yes' && reg.deadline && !reg.deadlineId) {
        const cal = await this.calendars.forPlace(trx, { projectId: this.hse.where(r).projectId, operationalUnitId: this.hse.where(r).unitId });
        const due = zonedTime(reg.deadline, '24:00', cal.timeZone) - 1;
        const aware = r.employer_aware_at ? Date.parse(iso(r.employer_aware_at)!) : Date.parse(iso(r.created_at)!);
        reg.deadlineId = await this.procedures.addDeadline(trx, ctx, SUBJECT(id), { kind: 'statutory', label: [reg.authority, reg.jurisdiction].filter(Boolean).join(' — ') || 'Notification to the authority', source: `Assessed by the safety officer${reg.jurisdiction ? ` (${reg.jurisdiction})` : ''}; deadline as recorded on the case`, trigger: 'employer-awareness', triggerAt: Math.min(aware, due), due, owners: [a.me] });
      }
      if (reg.deadlineId && reg.notifiedOn) await this.procedures.meetDeadline(trx, ctx, reg.deadlineId, [reg.notifiedOn, reg.reference].filter(Boolean).join(' · '));
      if (reg.reportable !== 'to-assess') await this.procedures.finish(trx, ctx, SUBJECT(id), 'regulatory');
      await this.bump(trx, r, a.me, { regulatory: JSON.stringify(reg) });
      await this.history(trx, r.id, 'regulatory', r.regulatory ? json<unknown>(r.regulatory) : null, reg, null, a.me);
      await this.audit.record(trx, ctx, { action: 'hse.incident.regulatory', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { reportable: reg.reportable, deadline: reg.deadline ?? null, notifiedOn: reg.notifiedOn ?? null } });
    });
    return { version: Number(r.version) + 1 };
  }

  /* the procedure the case follows (ADR-047): its stages, deadlines and history; null before it has one; medical
     details never appear in it */
  async procedure(ctx: RequestContext, id: string) {
    const { r, a } = await this.row(ctx, id);
    if (!a.view) throw denied('The procedure is read by those who see the safety records');
    const timeline = await this.procedures.timeline(a.db, SUBJECT(id));
    if (!timeline) return { timeline: null, can: { stages: [], deadlines: {} }, sheets: {} as Awaited<ReturnType<IncidentService['sheetsOf']>> };
    const open = OPEN.includes(r.status);
    const stages = open ? timeline.nodes.filter((n) => n.status === 'active' && MANUAL_STAGES[n.id] && (a.manage || (!MANUAL_STAGES[n.id]!.manageOnly && n.people.includes(a.me)))).map((n) => n.id) : [];
    const deadlines: Record<string, { ask: boolean; decide: boolean }> = {};
    for (const d of timeline.deadlines.filter((x) => x.status === 'open')) deadlines[d.id] = await this.procedures.extensionRights(a.db, d.id, a.me);
    return { timeline, can: { stages, deadlines }, sheets: await this.sheetsOf(a.db, r.id) };
  }

  /* ADR-051: the latest work sheet of each stage */
  private async sheetsOf(db: Kysely<any>, incidentId: unknown) {
    const rows = await db.selectFrom('hse_stage_sheets').selectAll().where('incident_id', '=', incidentId as never).orderBy('round').execute();
    const out: Record<string, { round: number; data: SheetData; savedBy: string; savedAt: string | null; submittedBy: string | null; submittedAt: string | null }> = {};
    for (const x of rows) out[x.node_id] = { round: Number(x.round), data: json<SheetData>(x.data), savedBy: fromBin(x.saved_by), savedAt: iso(x.saved_at), submittedBy: x.submitted_by ? fromBin(x.submitted_by) : null, submittedAt: iso(x.submitted_at) };
    return out;
  }
  private async writeSheet(db: Kysely<any>, incidentId: unknown, node: string, round: number, data: SheetData, me: string, submit: boolean) {
    const now = instant(new Date());
    const set = { data: JSON.stringify(data), saved_by: toBin(me), saved_at: now, ...(submit ? { submitted_by: toBin(me), submitted_at: now } : {}) };
    const old = await db.selectFrom('hse_stage_sheets').select('id').where('incident_id', '=', incidentId as never).where('node_id', '=', node).where('round', '=', round).executeTakeFirst();
    if (old) await db.updateTable('hse_stage_sheets').set(set).where('id', '=', old.id).execute();
    else await db.insertInto('hse_stage_sheets').values({ id: toBin(uuidv7()), incident_id: incidentId as never, node_id: node, round, ...set }).execute();
  }
  /* the stage in progress that this member may work on, with its sheet */
  private async stageFor(a: { db: Kysely<any>; manage: boolean; me: string }, id: string, node: string) {
    const spec = MANUAL_STAGES[node];
    if (!spec) throw new ProblemException(400, 'validation', 'This stage follows a step of the case', {}, [{ path: 'node', message: 'not-manual' }]);
    const active = (await this.procedures.activeOf(a.db, SUBJECT(id))).find((x) => x.node === node);
    if (!active) throw state('This stage is not in progress');
    if (!(a.manage || (!spec.manageOnly && active.people.includes(a.me)))) throw denied('The people of the stage or the safety officers do it');
    return { active, sheet: INCIDENT_STAGE_SHEETS[node] ?? null };
  }

  /* ADR-051: save a stage's work sheet as it stands (types and options checked; completeness when the stage closes) */
  async saveSheet(ctx: RequestContext, id: string, node: string, data: SheetData): Promise<{ savedAt: string }> {
    const { r, a } = await this.row(ctx, id);
    this.open(r);
    const { active, sheet } = await this.stageFor(a, id, node);
    if (!sheet || sheet.closedBy !== 'form') throw new ProblemException(400, 'validation', 'This stage has no form', {}, [{ path: 'node', message: 'no-form' }]);
    const issues = checkSheet(sheet, data, false);
    if (issues.length) throw new ProblemException(400, 'validation', 'Check the form', {}, issues.map((i) => ({ path: `data.${i.path}`, message: i.code })));
    await this.writeSheet(a.db, r.id, node, active.round, data, a.me, false);
    return { savedAt: new Date().toISOString() };
  }

  /* a stage without a step of its own is finished from the timeline, with a note */
  async finishStage(ctx: RequestContext, id: string, node: string, note: string | null, expectedVersion: number, data: SheetData | null = null): Promise<{ version: number }> {
    const { r, a } = await this.row(ctx, id);
    this.open(r); this.version(r, expectedVersion);
    const { active, sheet } = await this.stageFor(a, id, node);
    /* ADR-051: a stage with a form closes only with its form complete (the answers given now, or the saved draft) */
    let answers: SheetData | null = null;
    if (sheet?.closedBy === 'form') {
      const stored = (await this.sheetsOf(a.db, r.id))[node];
      answers = data ?? (stored && stored.round === active.round ? stored.data : {});
      const issues = checkSheet(sheet, answers, true);
      if (issues.length) throw new ProblemException(400, 'validation', 'The form of the stage is not complete', {}, issues.map((i) => ({ path: `data.${i.path}`, message: i.code })));
    }
    if (node === 'regulatory') {
      const reg = r.regulatory ? json<Regulatory>(r.regulatory) : null;
      if (!reg || reg.reportable === 'to-assess') throw new ProblemException(409, 'reporting-decision-needed', 'Record in Reporting whether the event must be reported');
    }
    if (node === 'capa') {
      const acts = await a.db.selectFrom('wf_capa_actions').select('id').where('source_module', '=', 'hse-quality').where('source_type', '=', 'incident').where('source_id', '=', r.id).where('status', '!=', 'cancelled').execute();
      /* no action at all is possible (nothing to correct), but it is said in writing */
      if (!acts.length && !(typeof answers?.comment === 'string' && answers.comment.trim().length >= 10)) throw new ProblemException(409, 'no-actions', 'An action plan without any action needs a written reason in its comment');
    }
    if (node === 'formal') {
      const w = (await this.investigations.load(a.db, r)).w;
      if (!w.termsOfReference?.trim() || w.team.length < 2) throw new ProblemException(409, 'investigation-incomplete', 'A formal investigation needs its terms of reference and a team of two or more', { missing: 'terms-of-reference,team' });
    }
    if (node === 'effect') {
      const open = await a.db.selectFrom('wf_capa_actions').select('id').where('source_module', '=', 'hse-quality').where('source_type', '=', 'incident').where('source_id', '=', r.id).where('status', 'in', ['assigned', 'in-progress', 'implemented', 'verified']).execute();
      if (open.length) throw new ProblemException(409, 'actions-open', `${open.length} action(s) are not verified yet`, { count: String(open.length) });
    }
    await a.db.transaction().execute(async (trx) => {
      if (answers) await this.writeSheet(trx, r.id, node, active.round, answers, a.me, true);
      await this.procedures.finish(trx, ctx, SUBJECT(id), node, 'done', note);
      await this.bump(trx, r, a.me, {});
      await this.audit.record(trx, ctx, { action: 'hse.incident.stage', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { stage: node, note, sheet: answers } });
    });
    return { version: Number(r.version) + 1 };
  }

  async requestExtension(ctx: RequestContext, id: string, deadlineId: string, to: string, reason: string): Promise<void> {
    const { a } = await this.row(ctx, id);
    const s = await this.procedures.deadlineSubject(a.db, deadlineId);
    if (!s || s.id !== id) throw notFound();
    await a.db.transaction().execute((trx) => this.procedures.requestExtension(trx, ctx, deadlineId, Date.parse(to), reason));
  }
  async decideExtension(ctx: RequestContext, id: string, extensionId: string, approve: boolean, note: string | null): Promise<void> {
    const { a } = await this.row(ctx, id);
    const s = await this.procedures.extensionSubject(a.db, extensionId);
    if (!s || s.id !== id) throw notFound();
    await a.db.transaction().execute((trx) => this.procedures.decideExtension(trx, ctx, extensionId, approve, note));
  }

  /* ---------------------------------------------------------------- reporting obligations (ADR-047 phase 5) */

  /* the country of the place: its unit's, else its legal entity's, else the company's */
  private async countryOf(db: Kysely<any>, r: Row): Promise<string | null> {
    if (r.operational_unit_id) { const u = await db.selectFrom('core_operational_units').select('country').where('id', '=', r.operational_unit_id).executeTakeFirst(); if (u?.country) return u.country; }
    if (r.legal_entity_id) { const le = await db.selectFrom('core_legal_entities').select('country').where('id', '=', r.legal_entity_id).executeTakeFirst(); if (le?.country) return le.country; }
    const c = await db.selectFrom('core_company_profiles').select('country').executeTakeFirst();
    return c?.country ?? null;
  }
  private async ruleFacts(db: Kysely<any>, r: Row): Promise<RuleFacts> {
    const persons = (await this.personsOf(db, r.id)).filter((p) => p.employer !== 'third-party');
    const has = (c: string) => persons.some((p) => p.injuryClass === c);
    return {
      country: await this.countryOf(db, r),
      workforce: { fatality: has('fatality'), hospitalized: false, amputation: persons.some((p) => p.permanent), eyeLoss: false, lostTime: has('lost-time'), injury: persons.some((p) => !!p.injuryClass && p.injuryClass !== 'first-aid') || has('first-aid') },
      ownEmployeeInjured: persons.some((p) => p.employer === 'own' && !!p.injuryClass),
    };
  }
  private stored(r: Row): { reg: Regulatory & { obligations?: Obligation[] }; list: Obligation[] } {
    const reg = (r.regulatory ? json<Regulatory & { obligations?: Obligation[] }>(r.regulatory) : null) ?? ({ reportable: 'to-assess' } as Regulatory & { obligations?: Obligation[] });
    return { reg, list: reg.obligations ?? [] };
  }

  /* the rules that may apply, as suggestions, with what was decided about each */
  private async kpisWithReview(ctx: RequestContext) {
    const reviewed = await this.validation.statusOf(ctx, 'kpi');
    return KPI_DEFINITIONS.map((k) => ({ ...k, companyReview: reviewed.get(k.id) ?? null }));
  }
  async obligations(ctx: RequestContext, id: string) {
    const { r, a } = await this.row(ctx, id);
    if (!a.view) throw denied('The reporting obligations are read by those who see the safety records');
    const f = await this.ruleFacts(a.db, r);
    const { list } = this.stored(r);
    /* the company's own specialist review of each rule (ADR-047 phase 6) */
    const reviewed = await this.validation.statusOf(ctx, 'regulatory');
    const view = (ruleId: string, applies: 'yes' | 'possible' | 'no') => {
      const rule = ruleById(ruleId)!;
      const { applies: _x, ...rest } = rule as typeof rule & { applies: unknown }; void _x;
      return { ...rest, suggestion: applies, decision: list.find((o) => o.ruleId === ruleId) ?? null, companyReview: reviewed.get(ruleId) ?? null };
    };
    const suggested = suggestRules(f).map((x) => view(x.rule.id, x.applies));
    const decidedOnly = list.filter((o) => !suggested.some((x) => x.id === o.ruleId) && ruleById(o.ruleId)).map((o) => view(o.ruleId, 'no'));
    return { country: f.country, items: [...suggested, ...decidedOnly], can: { manage: a.manage && r.status !== 'void' }, names: await this.hse.names(list.flatMap((o) => [o.decidedBy, o.submittedBy ?? ''])) };
  }

  /* a safety officer decides whether a rule applies; when it does, its deadline is computed from the rule's own trigger
     (the employer's awareness by default) and calculation, and becomes a statutory deadline of the case */
  async decideObligation(ctx: RequestContext, id: string, b: { ruleId: string; applies: boolean; triggerAt?: string | null; reason?: string | null }): Promise<void> {
    const { r, a } = await this.row(ctx, id);
    if (!a.manage) throw denied('A safety officer decides on a reporting obligation');
    if (r.status === 'void') throw state('A void incident does not change');
    const rule = ruleById(b.ruleId);
    if (!rule) throw new ProblemException(400, 'validation', 'Unknown rule', {}, [{ path: 'ruleId', message: 'unknown' }]);
    const { reg, list } = this.stored(r);
    if (list.some((o) => o.ruleId === b.ruleId)) throw state('Already decided');
    if (!b.applies && !(b.reason && b.reason.trim().length >= 3)) throw new ProblemException(400, 'validation', 'Say why it does not apply', {}, [{ path: 'reason', message: 'required' }]);
    const now = new Date().toISOString();
    const o: Obligation = { ruleId: b.ruleId, applies: b.applies, reason: b.reason ?? null, decidedBy: a.me, decidedAt: now, triggerAt: null, due: null, deadlineId: null, submittedAt: null, submittedBy: null, reference: null };
    await a.db.transaction().execute(async (trx) => {
      if (b.applies) {
        const where = this.hse.where(r);
        const place = await this.calendars.forPlace(trx, { projectId: where.projectId, operationalUnitId: where.unitId });
        const trigger = b.triggerAt ? Date.parse(b.triggerAt) : r.employer_aware_at ? Date.parse(iso(r.employer_aware_at)!) : Date.parse(iso(r.created_at)!);
        const cal: WorkCalendar = rule.calendar === 'except-sundays-and-holidays'
          ? { timeZone: place.timeZone, workDays: [1, 2, 3, 4, 5, 6], hours: [{ start: '00:00', end: '24:00' }], holidays: place.holidays }
          : { timeZone: place.timeZone, workDays: [0, 1, 2, 3, 4, 5, 6], hours: [{ start: '00:00', end: '24:00' }], holidays: [] };
        const due = addDuration(trigger, rule.amount, rule.unit, cal);
        o.triggerAt = new Date(trigger).toISOString(); o.due = new Date(due).toISOString();
        o.deadlineId = await this.procedures.addDeadline(trx, ctx, SUBJECT(id), { kind: 'statutory', label: `${rule.authority.en}: ${rule.title.en}`.slice(0, 300), source: `${rule.reference} — ${rule.url} (read ${rule.readOn}; ${rule.review})`, trigger: rule.trigger, triggerAt: trigger, due, owners: [a.me] });
      }
      const next = { ...reg, reportable: b.applies ? 'yes' as const : reg.reportable, obligations: [...list, o] };
      await this.bump(trx, r, a.me, { regulatory: JSON.stringify(next) });
      await this.history(trx, r.id, 'regulatory', null, { rule: b.ruleId, applies: b.applies, due: o.due }, b.reason ?? null, a.me);
      await this.audit.record(trx, ctx, { action: 'hse.incident.obligation', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { rule: b.ruleId, applies: b.applies, due: o.due, reason: b.reason ?? null } });
    });
  }

  /* the notification was made by a person, outside PAX: its date and reference are the evidence */
  async submitObligation(ctx: RequestContext, id: string, ruleId: string, b: { at: string; reference?: string | null }): Promise<void> {
    const { r, a } = await this.row(ctx, id);
    if (!a.manage) throw denied('A safety officer records the notification');
    const { reg, list } = this.stored(r);
    const o = list.find((x) => x.ruleId === ruleId && x.applies);
    if (!o) throw state('This obligation was not found to apply');
    if (o.submittedAt) throw state('Already recorded');
    o.submittedAt = new Date(b.at).toISOString(); o.submittedBy = a.me; o.reference = b.reference ?? null;
    await a.db.transaction().execute(async (trx) => {
      if (o.deadlineId) await this.procedures.meetDeadline(trx, ctx, o.deadlineId, [o.submittedAt, o.reference].filter(Boolean).join(' · '));
      await this.bump(trx, r, a.me, { regulatory: JSON.stringify({ ...reg, obligations: list }) });
      await this.history(trx, r.id, 'regulatory', null, { rule: ruleId, submittedAt: o.submittedAt, reference: o.reference }, null, a.me);
      await this.audit.record(trx, ctx, { action: 'hse.incident.obligation-submitted', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { rule: ruleId, at: o.submittedAt, reference: o.reference } });
    });
  }

  /* ---------------------------------------------------------------- company-wide overview (ADR-047 phase 5) */

  /* every project and every site the reader may see, their counts and man-hours, the company's figures computed from
     the summed counts and hours (never an average of rates), and how the incident procedures were kept */
  async overview(ctx: RequestContext, q: { from: string; to: string }) {
    if (q.to < q.from) throw new ProblemException(400, 'validation', 'The period runs forward', {}, [{ path: 'to', message: 'order' }]);
    const db = this.hse.dbOf(ctx);
    const places: { kind: 'project' | 'unit'; id: string; code: string; name: string; hours: number | null; counts: SiteCounts; stats: Awaited<ReturnType<HseService['dashboard']>>['stats']; incidentIds: string[]; timeZone: string }[] = [];
    for (const p of await this.hse.projectsOf(ctx)) {
      const d = await this.hse.dashboard(ctx, p.id, q).catch(() => null);
      if (!d) continue;
      const cal = await this.calendars.forPlace(db, { projectId: p.id });
      places.push({ kind: 'project', id: p.id, code: p.code, name: p.name, hours: d.stats.manHours > 0 ? d.stats.manHours : null, counts: this.countsOf(d.stats, d.stats.manHours > 0 ? d.stats.manHours : null), stats: d.stats, incidentIds: d.incidents.map((i) => i.id), timeZone: cal.timeZone });
    }
    /* sites with their own incidents or man-hours (ADR-047 phase 5b) */
    const unitIds = [...new Set([
      ...(await db.selectFrom('hse_incidents').select('operational_unit_id').where('project_id', 'is', null).where('operational_unit_id', 'is not', null).execute()),
      ...(await db.selectFrom('hse_exposure').select('operational_unit_id').where('project_id', 'is', null).where('operational_unit_id', 'is not', null).execute()),
    ].map((r) => fromBin(r.operational_unit_id)))];
    for (const uid of unitIds) {
      const d = await this.hse.dashboard(ctx, { unitId: uid }, q).catch(() => null);
      if (!d) continue;
      const u = await db.selectFrom('core_operational_units').select(['code', 'name']).where('id', '=', toBin(uid)).executeTakeFirst();
      const cal = await this.calendars.forPlace(db, { operationalUnitId: uid });
      places.push({ kind: 'unit', id: uid, code: u?.code ?? '', name: u?.name ?? '', hours: d.stats.manHours > 0 ? d.stats.manHours : null, counts: this.countsOf(d.stats, d.stats.manHours > 0 ? d.stats.manHours : null), stats: d.stats, incidentIds: d.incidents.map((i) => i.id), timeZone: cal.timeZone });
    }
    const all = places.flatMap((p) => p.incidentIds);
    const rows = all.length ? await db.selectFrom('hse_incidents').select(['id', 'occurred_on', 'occurred_time', 'created_at', 'closed_at', 'status', 'reopened', 'investigation_due', 'project_id', 'operational_unit_id']).where('id', 'in', all.map(toBin)).execute() : [];
    const tzOf = (r: Row) => places.find((p) => p.incidentIds.includes(fromBin(r.id)))?.timeZone ?? 'UTC';
    /* hours from the occurrence (local time of the place) to the report */
    const reporting = rows.map((r) => (Date.parse(iso(r.created_at)!) - zonedTime(day(r.occurred_on)!, r.occurred_time ?? '00:00', tzOf(r))) / 3_600_000).filter((h) => h >= 0).sort((x, y) => x - y);
    const closing = rows.filter((r) => r.closed_at).map((r) => (Date.parse(iso(r.closed_at)!) - Date.parse(iso(r.created_at)!)) / 86_400_000);
    const median = (v: number[]) => (v.length ? Math.round((v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2) * 10) / 10 : null);
    const compliance = await this.procedures.compliance(db, 'hse-quality', all, Date.parse(`${q.from}T00:00:00Z`), Date.parse(`${q.to}T23:59:59Z`));
    return {
      from: q.from, to: q.to,
      places: places.map(({ incidentIds, stats, ...p }) => ({ ...p, incidents: stats.incidents, highPotential: stats.highPotential, rates: { trir: stats.trir, ltifr: stats.ltifr, dart: stats.dart } , openActions: stats.openActions, overdueActions: stats.overdueActions, incidentCount: incidentIds.length })),
      consolidated: consolidate(places.map((p) => p.counts)),
      process: {
        reportingMedianHours: median(reporting), reportedWithin24h: reporting.length ? Math.round((reporting.filter((h) => h <= 24).length / reporting.length) * 100) : null,
        closingMedianDays: median(closing.sort((x, y) => x - y)), reopened: rows.filter((r) => Number(r.reopened) > 0).length,
        investigationsOverdue: rows.filter((r) => r.investigation_due && ['assessed', 'investigating'].includes(r.status) && day(r.investigation_due)! < today()).length,
        open: rows.filter((r) => OPEN.includes(r.status)).length,
      },
      compliance, kpis: await this.kpisWithReview(ctx),
    };
  }
  private countsOf(s: Awaited<ReturnType<HseService['dashboard']>>['stats'], hours: number | null): SiteCounts {
    return { recordable: s.recordable, lti: s.lti, dartCases: s.dartCases, daysAway: s.daysAway, pse1: s.pse.tier1, pse2: s.pse.tier2, hipo: s.highPotential, hours };
  }

  /* ---------------------------------------------------------------- lifecycle */

  async step(ctx: RequestContext, id: string, b: IncidentStepBody): Promise<{ status: IncidentStatus; version: number }> {
    const { r, a } = await this.row(ctx, id);
    const own = fromBin(r.reported_by) === a.me;
    if (b.step === 'submit' ? !(own || a.manage) : !a.manage) throw denied(b.step === 'submit' ? 'The reporter sends his draft' : 'The safety officers move the case on');
    this.version(r, b.expectedVersion);
    const persons = await this.personsOf(a.db, r.id);
    const f = await this.facts(a.db, r, persons);
    const allowed = nextSteps(f).find((x) => x.step === b.step);
    if (!allowed) throw state(`"${b.step}" is not possible from "${r.status}"`);
    if (allowed.blockedBy === 'classification') throw new ProblemException(409, 'classification-needed', 'Give each person affected his outcome first');
    if (allowed.blockedBy === 'root-cause') throw new ProblemException(409, 'investigation-needed', 'Record the investigation and its root cause first');
    if (allowed.blockedBy === 'actions') throw new ProblemException(409, 'actions-open', `${f.openActions} action(s) are not verified yet`, { count: String(f.openActions) });
    if (b.step === 'complete-investigation') {
      /* a formal investigation (Enterprise, refineries, process plants; categories 1, 2 and high potential) also needs terms of reference, a team and a submitted report */
      const blocks = investigationBlocks((await this.investigations.load(a.db, r)).w, f.formal);
      if (blocks.length) throw new ProblemException(409, 'investigation-incomplete', `Still missing: ${blocks.join(', ')}`, { missing: blocks.join(',') });
    }
    /* ADR-047: the investigation is complete only once the procedure reaches its analysis; the case closes only from
       the closing stage (containment, reporting, action plan and effectiveness finished before) */
    if (b.step === 'complete-investigation') await this.needStage(a.db, id, 'rca');
    if (b.step === 'close') await this.needStage(a.db, id, 'closure');
    if (b.step === 'close' && f.investigationRequired && !f.hasRootCause) throw new ProblemException(409, 'investigation-needed', 'Record the investigation and its root cause first');
    if (b.step === 'close' && f.reviewRequired && f.investigationRequired && !r.reviewed_at) throw new ProblemException(409, 'review-needed', 'The management review comes first');
    const note = b.note?.trim() || null;
    if (['return-review', 'reopen'].includes(b.step) && !note) throw new ProblemException(400, 'validation', 'Give the reason', {}, [{ path: 'note', message: 'required' }]);
    /* the management review is not done by the leader of the investigation (hse.review-not-investigator, mandatory) */
    if (b.step === 'approve-review' && r.investigation_owner && fromBin(r.investigation_owner) === a.me) throw denied('The leader of the investigation does not review it');
    const to = stepTarget(b.step as IncidentStep, f);
    const set: Record<string, unknown> = { status: to };
    const now = instant(new Date());
    if (b.step === 'assess') Object.assign(set, { assessed_by: toBin(a.me), assessed_at: now, investigation_required: f.investigationRequired });
    if (b.step === 'start-investigation') {
      if (b.owner) { const m = await a.db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(b.owner)).where('status', '=', 'active').executeTakeFirst(); if (!m) throw new ProblemException(400, 'validation', 'The leader must be an active member', {}, [{ path: 'owner', message: 'member' }]); }
      Object.assign(set, { investigation_owner: toBin(b.owner ?? a.me), investigation_due: b.due ?? null });
    }
    if (b.step === 'approve-review') Object.assign(set, { reviewed_by: toBin(a.me), reviewed_at: now });
    if (b.step === 'return-review') Object.assign(set, { reviewed_by: null, reviewed_at: null });
    if (b.step === 'close') Object.assign(set, { closed_by: toBin(a.me), closed_at: now });
    if (b.step === 'reopen') Object.assign(set, { closed_by: null, closed_at: null, reviewed_by: null, reviewed_at: null, reopened: Number(r.reopened) + 1 });
    await a.db.transaction().execute(async (trx) => {
      await this.bump(trx, r, a.me, set);
      await this.history(trx, r.id, 'status', r.status, to, note, a.me);
      await this.audit.record(trx, ctx, { action: `hse.incident.${b.step}`, objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { from: r.status, to, note } });
      if ((b.step === 'complete-investigation' && to === 'actions') || b.step === 'approve-review') await this.investigations.approveReport(trx, r, a.me);
      if (b.step === 'return-review' || b.step === 'reopen') await this.investigations.reopenReport(trx, r, a.me);
      if (b.step === 'submit') await this.hse.alert(trx, this.hse.scopeOf(r), a.me, `${r.number} — ${r.title}`, day(r.occurred_on)!, `/hse/inc/${id}`);
      /* the steps of the case move its procedure */
      const S = SUBJECT(id);
      if (b.step === 'submit') await this.startProcedure(trx, ctx, id);
      if (b.step === 'assess') {
        await this.syncProcedure(trx, ctx, id); await this.procedures.finish(trx, ctx, S, 'assess');
        /* reporting already assessed before the stage came: it counts */
        const reg = r.regulatory ? json<Regulatory>(r.regulatory) : null;
        if (reg && reg.reportable !== 'to-assess') await this.procedures.finish(trx, ctx, S, 'regulatory', 'done', 'Assessed before');
      }
      if (b.step === 'start-investigation') await this.procedures.setPeople(trx, S, 'leader', [b.owner ?? a.me]);
      if (b.step === 'complete-investigation') await this.procedures.finish(trx, ctx, S, 'rca', 'done', note);
      if (b.step === 'approve-review') await this.procedures.finish(trx, ctx, S, 'review', 'done', note);
      if (b.step === 'return-review') await this.procedures.finish(trx, ctx, S, 'review', 'returned', note);
      if (b.step === 'close') await this.procedures.finish(trx, ctx, S, 'closure', 'done', note);
      if (b.step === 'reopen') await this.procedures.reopen(trx, ctx, S, 'rca', note ?? '');
      if (b.step === 'start-investigation' && b.owner && b.owner !== a.me) await this.hse.notify(trx, b.owner, 'hse.investigation', `${r.number} — ${r.title}`, b.due ?? undefined, `/hse/inc/${id}`);
      if (b.step === 'complete-investigation' && to === 'review') await this.hse.alert(trx, this.hse.scopeOf(r), a.me, `${r.number} — ${r.title}`, 'management review', `/hse/inc/${id}`);
    });
    return { status: to, version: Number(r.version) + 1 };
  }

  async void(ctx: RequestContext, id: string, reason: string): Promise<void> {
    const { r, a } = await this.row(ctx, id);
    if (!a.manage) throw denied('The safety officers void an incident');
    if (r.status === 'void') throw state('Already void');
    await a.db.transaction().execute(async (trx) => {
      await this.bump(trx, r, a.me, { status: 'void', void_reason: reason });
      await trx.updateTable('wf_capa_actions').set((eb) => ({ status: 'cancelled', closed_at: instant(new Date()), closed_by: toBin(a.me), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('source_module', '=', 'hse-quality').where('source_type', '=', 'incident').where('source_id', '=', r.id).where('status', 'in', ['assigned', 'in-progress', 'implemented', 'verified']).execute();
      await this.numbering.void(trx, 'hse-quality', id);
      await this.history(trx, r.id, 'status', r.status, 'void', reason, a.me);
      await this.procedures.cancel(trx, ctx, SUBJECT(id), reason);
      await this.audit.record(trx, ctx, { action: 'hse.incident.voided', objectModule: 'hse-quality', objectType: 'incident', objectId: id, projectId: this.hse.pid(r), changes: { reason } });
    });
  }

  async photo(ctx: RequestContext, id: string, fileId: string) {
    await this.row(ctx, id);
    return this.documents.read(ctx, fileId, { module: 'hse-quality', type: 'incident', id });
  }
}
