/* Procedure runs (ADR-047 phase 2; docs/architecture/PROCEDURE_ENGINE_ARCHITECTURE.md, SLA_AND_DEADLINE_ENGINE.md,
   ESCALATION_ENGINE_ARCHITECTURE.md). The module that owns a subject (an incident) starts a run of a procedure for it
   and finishes stages as its own steps happen; this service keeps the run, its stages, their people and deadlines,
   and the history. Deadlines are computed in the calendar of the place; each one schedules its ladder (reminders,
   warning, breach, escalation) as queued jobs, which run from Cron whether or not anyone is signed in, and do nothing
   once the deadline is met, moved or cancelled. An original due date is never rewritten: an extension is a row with a
   reason and a decision by someone other than the requester; a deadline the law sets is never extended here. */
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  canonicalJson, checkProcedure, clock, completeStage, deadlineFor, evalCondition, isHuman, ladderTimes, reopenAt, startRun,
  type DeadlineKind, type DeadlineTrigger, type Effect, type LadderStep, type ProcedureGraph, type ProcNode, type RouteContext, type RunState, type Text,
} from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { REGISTRY, type RegistryRef } from '../../../kernel/tokens';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CalendarService, CompanyService } from '../../company-core/public-api';
import { OutboxService, QueueService } from '../../jobs/public-api';
import { IdentityService } from '../../identity/public-api';
import { NotificationService } from '../../notification/public-api';
import { LibraryService, LibraryTargets, type MaterializeInput } from '../../library/public-api';

type Row = Record<string, any>;
const instant = (t: number) => new Date(t).toISOString().slice(0, 23).replace('T', ' ');
const ms = (v: unknown): number => (v instanceof Date ? v.getTime() : new Date(`${String(v).replace(' ', 'T')}Z`).getTime());
const iso = (v: unknown) => (v === null || v === undefined ? null : new Date(ms(v)).toISOString());
const json = <T>(v: unknown): T => { if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return v as T; } };
const FALLBACK_ROLE = 'company-admin';
const LAW: DeadlineKind[] = ['statutory', 'contractual', 'insurance'];

export interface RunSubject { module: string; type: string; id: string }
export interface RunPlace { legalEntityId?: string | null; operationalUnitId?: string | null; projectId?: string | null }
export interface StartRunInput {
  procedureKey: string;
  subject: RunSubject & { title: string; link?: string | null };
  place: RunPlace;
  context: RouteContext;
  /* the people a procedure names by field (field:reporter, field:leader) */
  people?: Record<string, string[]>;
  /* when the clocks start: occurrence, discovery, submission… (UTC ms); a missing trigger starts at the stage */
  triggers?: Partial<Record<DeadlineTrigger, number>>;
}
export interface ExtraDeadline { kind: DeadlineKind; label: string; source: string; trigger: DeadlineTrigger; triggerAt: number; due: number; owners: string[]; ladder?: LadderStep[] }

/* a deadline set outside the procedure (a statutory notification): reminders before, the breach, then the safety managers */
const OBLIGATION_LADDER: LadderStep[] = [
  { at: { fraction: 0.5 }, kind: 'reminder', to: ['responsible'] },
  { at: { fraction: 0.85 }, kind: 'warning', to: ['responsible'] },
  { at: { afterDueMinutes: 0 }, kind: 'breach', to: ['responsible', 'role:hse-officer'] },
  { at: { afterDueMinutes: 60 }, kind: 'escalation', to: ['role:executive'] },
];

@Injectable()
export class ProcedureService implements OnModuleInit {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(REGISTRY) private readonly registry: RegistryRef,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(LibraryTargets) private readonly libraryTargets: LibraryTargets,
    @Inject(LibraryService) private readonly library: LibraryService,
  ) {}

  /* ADR-054 C-3: the ready-made procedures are library content; the procedure engine turns an adopted version into the
     company's next version of that procedure. A run keeps the version it started with. */
  onModuleInit(): void {
    this.libraryTargets.register({ category: 'procedure', module: 'workflow', payloadType: 'procedure@1', materialize: (trx, _ctx, actor, input) => this.materializeProcedure(trx, actor, input),
      /* runs still active on that version: each keeps the version it started with until it ends */
      inFlight: async (db, ctx, ref, before, page) => {
        let vq = db.selectFrom('wf_procedure_versions as v').innerJoin('wf_procedures as p', 'p.id', 'v.procedure_id').select('v.id').where('p.proc_key', '=', String(ref.procedure)).where('v.version_no', '>=', Number(ref.version));
        if (before !== null) vq = vq.where('v.version_no', '<', before);
        const vs = await vq.execute();
        if (!vs.length) return { total: 0, items: [] };
        /* AUD-001: a run is counted and named only for a reader who may see its subject (the procedure's view
           permission on the run's scope); asked once per scope */
        const perm = this.registry.procedures.get(String(ref.procedure))?.viewPermission;
        if (!perm) return { total: 0, items: [] };
        const rows = await db.selectFrom('wf_procedure_runs').select(['subject_title', 'subject_link', 'legal_entity_id', 'operational_unit_id', 'project_id']).where('version_id', 'in', vs.map((v) => v.id)).where('status', '=', 'active').orderBy('created_at').limit(5000).execute();
        const byScope = new Map<string, boolean>();
        const seen: typeof rows = [];
        for (const r of rows) {
          const scope = { legalEntityId: r.legal_entity_id ? fromBin(r.legal_entity_id) : null, operationalUnitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, projectId: r.project_id ? fromBin(r.project_id) : null };
          const k = JSON.stringify(scope);
          if (!byScope.has(k)) byScope.set(k, (await this.authz.check(ctx, perm, scope as never)).allowed);
          if (byScope.get(k)) seen.push(r);
        }
        return { total: seen.length, items: seen.slice(page.offset, page.offset + page.limit).map((r) => ({ label: String(r.subject_title), link: (r.subject_link as string | null) ?? null })) };
      } });
  }

  private async materializeProcedure(trx: Kysely<any>, actor: string, input: MaterializeInput): Promise<{ engineKey: string; ref: Record<string, unknown> }> {
    const p = input.payload as { procKey: string; graph: ProcedureGraph };
    const spec = this.registry.procedures.get(p.procKey);
    if (!spec) throw new ProblemException(409, 'unknown-procedure', 'This build has no such procedure');
    const issues = checkProcedure(p.graph, spec.mandatoryControls ?? []);
    if (issues.length) throw new ProblemException(400, 'validation', 'The procedure is not valid', {}, issues.map((i) => ({ path: i.path, message: i.code })));
    const row = await this.procedureRow(trx, p.procKey, spec);
    const last = await trx.selectFrom('wf_procedure_versions').select((eb) => eb.fn.max('version_no').as('n')).where('procedure_id', '=', row.id).executeTakeFirst();
    const versionNo = Number(last?.n ?? 0) + 1; const vid = uuidv7();
    await trx.insertInto('wf_procedure_versions').values({ id: toBin(vid), procedure_id: row.id, version_no: versionNo, status: 'published', graph: JSON.stringify(p.graph), note: 'PAX library', published_at: instant(Date.now()), approved_by: /^[0-9a-f-]{36}$/i.test(actor) ? toBin(actor) : null }).execute();
    await trx.updateTable('wf_procedures').set({ current_version_id: toBin(vid) }).where('id', '=', row.id).execute();
    return { engineKey: p.procKey, ref: { procedure: p.procKey, version: versionNo } };
  }

  /* the company's row of a procedure, made if needed, then locked: two first uses at once wait for each other */
  private async procedureRow(db: Kysely<any>, key: string, spec: { subject: { module: string; type: string }; name: unknown }) {
    await db.insertInto('wf_procedures').values({ id: toBin(uuidv7()), proc_key: key, subject_module: spec.subject.module, subject_type: spec.subject.type, name: JSON.stringify(spec.name), status: 'active', origin: 'shipped' })
      .onDuplicateKeyUpdate({ proc_key: key }).execute();
    return db.selectFrom('wf_procedures').selectAll().where('proc_key', '=', key).forUpdate().executeTakeFirstOrThrow();
  }

  /* ---------------------------------------------------------------- versions */

  /* the published version of a procedure. The first time, the company adopts PAX's current library version of it
     (recorded); a build whose library has no such item installs its shipped graph, as before the library. A procedure
     installed before the library is linked to library version 1 only when its graph is exactly that version's. */
  async published(db: Kysely<any>, key: string, ctx?: RequestContext): Promise<{ procedureId: string; versionId: string; versionNo: number; graph: ProcedureGraph }> {
    let p = await db.selectFrom('wf_procedures').selectAll().where('proc_key', '=', key).executeTakeFirst();
    if (!p?.current_version_id) {
      const spec = this.registry.procedures.get(key);
      if (!spec) throw new ProblemException(400, 'validation', `Unknown procedure ${key}`);
      p = await this.procedureRow(db, key, spec);
      if (!p.current_version_id && ctx) {
        await this.library.adoptOnFirstUse(db, ctx, `procedure.${key}`);
        p = await this.procedureRow(db, key, spec);
      }
      if (!p.current_version_id) {
        const vid = uuidv7();
        await db.insertInto('wf_procedure_versions').values({ id: toBin(vid), procedure_id: p.id, version_no: 1, status: 'published', graph: JSON.stringify(spec.graph), note: 'PAX starter template', published_at: instant(Date.now()) }).execute();
        await db.updateTable('wf_procedures').set({ current_version_id: toBin(vid) }).where('id', '=', p.id).execute();
        p = await db.selectFrom('wf_procedures').selectAll().where('proc_key', '=', key).executeTakeFirstOrThrow();
      }
    } else if (ctx) {
      const cur = await db.selectFrom('wf_procedure_versions').select('graph').where('id', '=', p.current_version_id).executeTakeFirstOrThrow();
      const mine = canonicalJson(json<ProcedureGraph>(cur.graph));
      await this.library.linkOnEvidence(db, ctx, `procedure.${key}`, 1, key, (payload) => canonicalJson((payload as { graph: unknown }).graph) === mine);
    }
    const v = await db.selectFrom('wf_procedure_versions').select(['id', 'version_no', 'graph']).where('id', '=', p.current_version_id).executeTakeFirstOrThrow();
    return { procedureId: fromBin(p.id), versionId: fromBin(v.id), versionNo: Number(v.version_no), graph: json<ProcedureGraph>(v.graph) };
  }

  /* ---------------------------------------------------------------- runs */

  async runOf(db: Kysely<any>, s: RunSubject, lock = false): Promise<Row | undefined> {
    let q = db.selectFrom('wf_procedure_runs').selectAll().where('subject_module', '=', s.module).where('subject_type', '=', s.type).where('subject_id', '=', toBin(s.id)).orderBy('started_at', 'desc').limit(1);
    if (lock) q = q.forUpdate();
    return q.executeTakeFirst();
  }

  /* starts the run of a subject (one open run at a time), in the caller's transaction */
  async start(db: Kysely<any>, ctx: RequestContext, input: StartRunInput): Promise<string> {
    const open = await this.runOf(db, input.subject);
    if (open?.status === 'active') throw new ProblemException(409, 'run-open', 'This record already follows a procedure');
    const v = await this.published(db, input.procedureKey, ctx);
    const cal = await this.calendars.forPlace(db, input.place);
    const now = Date.now();
    const id = uuidv7();
    const { state, effects } = startRun(v.graph, input.context, now);
    await db.insertInto('wf_procedure_runs').values({
      id: toBin(id), procedure_id: toBin(v.procedureId), version_id: toBin(v.versionId), subject_module: input.subject.module, subject_type: input.subject.type, subject_id: toBin(input.subject.id),
      subject_title: input.subject.title.slice(0, 300), subject_link: input.subject.link ?? null, status: state.status, open_guard: state.status === 'active' ? '1' : null,
      state: JSON.stringify(state), context: JSON.stringify({ ...input.context, people: input.people ?? {} }), triggers: JSON.stringify(input.triggers ?? {}),
      legal_entity_id: input.place.legalEntityId ? toBin(input.place.legalEntityId) : null, operational_unit_id: input.place.operationalUnitId ? toBin(input.place.operationalUnitId) : null,
      project_id: input.place.projectId ? toBin(input.place.projectId) : null, time_zone: cal.timeZone, started_at: instant(now), closed_at: state.status === 'active' ? null : instant(now),
      created_by: this.actorBin(ctx), updated_by: this.actorBin(ctx),
    }).execute();
    const run = (await db.selectFrom('wf_procedure_runs').selectAll().where('id', '=', toBin(id)).executeTakeFirstOrThrow());
    await this.event(db, run, 'started', null, this.actor(ctx), { procedure: input.procedureKey, version: v.versionNo });
    await this.apply(db, ctx, run, v.graph, effects, now);
    await this.outbox.publish(db, ctx, { type: 'workflow.procedure.started', aggregateType: 'procedure-run', aggregateId: id, payload: { procedure: input.procedureKey, subject: input.subject } });
    return id;
  }

  /* a stage of the subject's run is finished by its owner module; nothing happens when the stage is not active (so a
     module can call it on each of its steps); returns whether the stage moved */
  async finish(db: Kysely<any>, ctx: RequestContext, s: RunSubject, nodeId: string, outcome: 'done' | 'rejected' | 'returned' = 'done', note: string | null = null): Promise<boolean> {
    const run = await this.runOf(db, s, true);
    if (!run || run.status !== 'active') return false;
    const state = json<RunState>(run.state);
    if (state.stages[nodeId]?.status !== 'active') return false;
    const graph = await this.graphOf(db, run);
    const now = Date.now();
    const r = completeStage(graph, state, nodeId, outcome, this.ctxOf(run), now);
    const stage = await db.selectFrom('wf_run_stages').select(['id']).where('run_id', '=', run.id).where('node_id', '=', nodeId).where('status', '=', 'active').executeTakeFirst();
    if (stage) {
      await db.updateTable('wf_run_stages').set({ status: outcome === 'done' ? 'done' : outcome === 'rejected' ? 'rejected' : 'returned', done_at: instant(now), done_by: this.actorBin(ctx), note }).where('id', '=', stage.id).execute();
      await db.updateTable('wf_stage_assignees').set({ open: false }).where('stage_id', '=', stage.id).execute();
      await db.updateTable('wf_deadlines').set((eb) => ({ status: 'met', met_at: instant(now), version: eb('version', '+', 1) })).where('stage_id', '=', stage.id).where('status', '=', 'open').execute();
    }
    await this.event(db, run, outcome === 'done' ? 'stage-done' : outcome === 'rejected' ? 'stage-rejected' : 'stage-returned', nodeId, this.actor(ctx), note ? { note } : null);
    await this.save(db, run, r.state);
    await this.apply(db, ctx, { ...run, state: JSON.stringify(r.state) }, graph, r.effects, now);
    return true;
  }

  /* finishes, one after the other, every stage a step of the owner module covers (a quick closing covers several) */
  async finishMany(db: Kysely<any>, ctx: RequestContext, s: RunSubject, nodeIds: readonly string[]): Promise<void> {
    for (let pass = 0; pass < 3; pass++) for (const n of nodeIds) await this.finish(db, ctx, s, n);
  }

  /* the run's data changed (a reclassification): what is still to come is judged on it; stages already skipped that now
     apply are returned so the owner module asks for them (the run is never silently rewritten) */
  async updateContext(db: Kysely<any>, ctx: RequestContext, s: RunSubject, patch: RouteContext): Promise<string[]> {
    const run = await this.runOf(db, s, true);
    if (!run || run.status !== 'active') return [];
    const cur = json<RouteContext & { people?: Record<string, string[]> }>(run.context);
    const next = { ...cur, ...patch };
    const changed = Object.keys(patch).filter((k) => cur[k] !== patch[k]);
    if (!changed.length) return [];
    await db.updateTable('wf_procedure_runs').set((eb) => ({ context: JSON.stringify(next), version: eb('version', '+', 1) })).where('id', '=', run.id).execute();
    const graph = await this.graphOf(db, run);
    const state = json<RunState>(run.state);
    const missed = graph.nodes.filter((n) => state.stages[n.id]?.status === 'skipped' && n.condition && evalCondition(n.condition, next)).map((n) => n.id);
    await this.event(db, run, 'context-changed', null, this.actor(ctx), { changed: Object.fromEntries(changed.map((k) => [k, { from: cur[k] ?? null, to: patch[k] ?? null }])), nowRequired: missed });
    return missed;
  }

  /* the subject reopens (new evidence, an action not effective): its last run goes back to a stage, as a new round;
     the history keeps everything that happened before */
  async reopen(db: Kysely<any>, ctx: RequestContext, s: RunSubject, nodeId: string, reason: string): Promise<boolean> {
    const run = await this.runOf(db, s, true);
    if (!run || run.status === 'cancelled') return false;
    const graph = await this.graphOf(db, run);
    if (!graph.nodes.some((n) => n.id === nodeId)) return false;
    const now = Date.now();
    const r = reopenAt(graph, json<RunState>(run.state), nodeId, this.ctxOf(run), now);
    await db.updateTable('wf_run_stages').set({ status: 'cancelled' }).where('run_id', '=', run.id).where('status', '=', 'active').execute();
    await db.updateTable('wf_procedure_runs').set((eb) => ({ status: 'active', open_guard: '1', closed_at: null, state: JSON.stringify(r.state), version: eb('version', '+', 1) })).where('id', '=', run.id).execute();
    await this.event(db, run, 'reopened', nodeId, this.actor(ctx), { reason });
    await this.apply(db, ctx, { ...run, status: 'active', state: JSON.stringify(r.state) }, graph, r.effects, now);
    return true;
  }

  /* a person the procedure names by field changed (the leader of the investigation): later stages resolve it */
  async setPeople(db: Kysely<any>, s: RunSubject, key: string, users: string[]): Promise<void> {
    const run = await this.runOf(db, s, true);
    if (!run || run.status !== 'active') return;
    const c = json<Record<string, unknown> & { people?: Record<string, string[]> }>(run.context);
    await db.updateTable('wf_procedure_runs').set((eb) => ({ context: JSON.stringify({ ...c, people: { ...(c.people ?? {}), [key]: users } }), version: eb('version', '+', 1) })).where('id', '=', run.id).execute();
  }
  /* the subject a deadline belongs to (so the owner module checks its reader before acting on it) */
  async deadlineSubject(db: Kysely<any>, deadlineId: string): Promise<RunSubject | null> {
    const d = await db.selectFrom('wf_deadlines as d').innerJoin('wf_procedure_runs as r', 'r.id', 'd.run_id').select(['r.subject_module', 'r.subject_type', 'r.subject_id']).where('d.id', '=', toBin(deadlineId)).executeTakeFirst();
    return d ? { module: d.subject_module, type: d.subject_type, id: fromBin(d.subject_id) } : null;
  }
  async extensionSubject(db: Kysely<any>, extensionId: string): Promise<RunSubject | null> {
    const x = await db.selectFrom('wf_deadline_extensions').select('deadline_id').where('id', '=', toBin(extensionId)).executeTakeFirst();
    return x ? this.deadlineSubject(db, fromBin(x.deadline_id)) : null;
  }

  /* the stages active now, with whether the reader is one of their people */
  async activeOf(db: Kysely<any>, s: RunSubject): Promise<{ node: string; kind: string; people: string[]; round: number }[]> {
    const run = await this.runOf(db, s);
    if (!run || run.status !== 'active') return [];
    const rows = await db.selectFrom('wf_run_stages').select(['node_id', 'kind', 'assignees', 'round']).where('run_id', '=', run.id).where('status', '=', 'active').execute();
    return rows.map((r) => ({ node: r.node_id, kind: r.kind, people: json<string[]>(r.assignees), round: Number(r.round) }));
  }

  async cancel(db: Kysely<any>, ctx: RequestContext, s: RunSubject, reason: string): Promise<void> {
    const run = await this.runOf(db, s, true);
    if (!run || run.status !== 'active') return;
    const state = json<RunState>(run.state); state.status = 'cancelled';
    await db.updateTable('wf_procedure_runs').set((eb) => ({ status: 'cancelled', open_guard: null, state: JSON.stringify(state), closed_at: instant(Date.now()), version: eb('version', '+', 1) })).where('id', '=', run.id).execute();
    await db.updateTable('wf_run_stages').set({ status: 'cancelled' }).where('run_id', '=', run.id).where('status', '=', 'active').execute();
    const stages = await db.selectFrom('wf_run_stages').select('id').where('run_id', '=', run.id).execute();
    if (stages.length) await db.updateTable('wf_stage_assignees').set({ open: false }).where('stage_id', 'in', stages.map((x) => x.id)).execute();
    await db.updateTable('wf_deadlines').set({ status: 'cancelled' }).where('run_id', '=', run.id).where('status', '=', 'open').execute();
    await this.event(db, run, 'cancelled', null, this.actor(ctx), { reason });
  }

  /* a deadline from outside the procedure (a statutory or contractual notification), with its own source and clock */
  async addDeadline(db: Kysely<any>, ctx: RequestContext, s: RunSubject, d: ExtraDeadline): Promise<string | null> {
    const run = await this.runOf(db, s, true);
    if (!run || run.status !== 'active') return null;
    const id = uuidv7();
    await db.insertInto('wf_deadlines').values({
      id: toBin(id), run_id: run.id, stage_id: null, node_id: null, kind: d.kind, label: d.label.slice(0, 300), source: d.source.slice(0, 500), trigger_kind: d.trigger, trigger_at: instant(d.triggerAt), rule: null,
      original_due: instant(d.due), due: instant(d.due), status: 'open', ladder: JSON.stringify(d.ladder ?? OBLIGATION_LADDER), owners: JSON.stringify(d.owners), created_by: this.actorBin(ctx), updated_by: this.actorBin(ctx),
    }).execute();
    /* a deadline already past when it is recorded is missed at once, and stays so */
    if (d.due <= Date.now()) await db.updateTable('wf_deadlines').set({ breached_at: instant(Date.now()) }).where('id', '=', toBin(id)).execute();
    await this.schedule(db, id, d.triggerAt, d.due, d.ladder ?? OBLIGATION_LADDER);
    await this.event(db, run, 'deadline-added', null, this.actor(ctx), { kind: d.kind, label: d.label, due: new Date(d.due).toISOString(), source: d.source });
    return id;
  }
  /* an outside deadline is met (the notification was sent), with its evidence */
  async meetDeadline(db: Kysely<any>, ctx: RequestContext, deadlineId: string, evidence: string | null): Promise<void> {
    const d = await db.selectFrom('wf_deadlines').selectAll().where('id', '=', toBin(deadlineId)).forUpdate().executeTakeFirst();
    if (!d || d.status !== 'open') return;
    await db.updateTable('wf_deadlines').set((eb) => ({ status: 'met', met_at: instant(Date.now()), evidence, version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
    const run = await db.selectFrom('wf_procedure_runs').selectAll().where('id', '=', d.run_id).executeTakeFirstOrThrow();
    await this.event(db, run, 'deadline-met', d.node_id, this.actor(ctx), { label: d.label, late: Date.now() > ms(d.due) });
  }

  /* ---------------------------------------------------------------- extensions */

  /* more time: never for a deadline set by law, contract or insurer; decided by someone else among the given approvers */
  async requestExtension(db: Kysely<any>, ctx: RequestContext, deadlineId: string, toDue: number, reason: string): Promise<string> {
    const d = await db.selectFrom('wf_deadlines').selectAll().where('id', '=', toBin(deadlineId)).forUpdate().executeTakeFirst();
    if (!d) throw new ProblemException(404, 'not-found', 'Not found');
    if (LAW.includes(d.kind)) throw new ProblemException(409, 'fixed-deadline', 'A deadline set by law, contract or insurer is not extended here');
    if (d.status !== 'open') throw new ProblemException(409, 'invalid-state', 'Only an open deadline gets more time');
    if (reason.trim().length < 5) throw new ProblemException(400, 'validation', 'Give the reason', {}, [{ path: 'reason', message: 'required' }]);
    if (!(toDue > ms(d.due))) throw new ProblemException(400, 'validation', 'A later date', {}, [{ path: 'to', message: 'order' }]);
    if (await db.selectFrom('wf_deadline_extensions').select('id').where('deadline_id', '=', d.id).where('status', '=', 'pending').executeTakeFirst()) throw new ProblemException(409, 'extension-pending', 'A request is already waiting');
    const me = this.actor(ctx);
    const runRow = await db.selectFrom('wf_procedure_runs').selectAll().where('id', '=', d.run_id).executeTakeFirstOrThrow();
    const assignees = await this.stagePeopleNow(db, runRow, d);
    if (!me || !(assignees.includes(me) || (await this.deciders(db, runRow, d)).includes(me))) throw new ProblemException(403, 'permission-denied', 'The people of the stage or their managers ask for more time');
    const id = uuidv7();
    await db.insertInto('wf_deadline_extensions').values({ id: toBin(id), deadline_id: d.id, from_due: d.due, to_due: instant(toDue), reason: reason.trim(), requested_by: this.actorBin(ctx), status: 'pending' }).execute();
    const run = await db.selectFrom('wf_procedure_runs').selectAll().where('id', '=', d.run_id).executeTakeFirstOrThrow();
    await this.event(db, run, 'extension-requested', d.node_id, this.actor(ctx), { label: d.label, to: new Date(toDue).toISOString(), reason: reason.trim() });
    return id;
  }
  async decideExtension(db: Kysely<any>, ctx: RequestContext, extensionId: string, approve: boolean, note: string | null): Promise<void> {
    const x = await db.selectFrom('wf_deadline_extensions').selectAll().where('id', '=', toBin(extensionId)).forUpdate().executeTakeFirst();
    if (!x || x.status !== 'pending') throw new ProblemException(409, 'invalid-state', 'No request is waiting');
    if (fromBin(x.requested_by) === this.actor(ctx)) throw new ProblemException(403, 'permission-denied', 'Nobody decides on their own request for more time');
    const d = await db.selectFrom('wf_deadlines').selectAll().where('id', '=', x.deadline_id).forUpdate().executeTakeFirstOrThrow();
    const runRow = await db.selectFrom('wf_procedure_runs').selectAll().where('id', '=', d.run_id).executeTakeFirstOrThrow();
    if (!(await this.deciders(db, runRow, d)).includes(this.actor(ctx) ?? '')) throw new ProblemException(403, 'permission-denied', 'The managers the deadline escalates to decide on more time');
    const now = Date.now();
    await db.updateTable('wf_deadline_extensions').set({ status: approve ? 'approved' : 'rejected', decided_by: this.actorBin(ctx), decided_at: instant(now), note }).where('id', '=', x.id).execute();
    const run = await db.selectFrom('wf_procedure_runs').selectAll().where('id', '=', d.run_id).executeTakeFirstOrThrow();
    if (approve && d.status === 'open') {
      /* the breach of the original date stays recorded: only the date in force moves */
      const wasLate = now > ms(d.due);
      await db.updateTable('wf_deadlines').set((eb) => ({ due: x.to_due, breached_at: wasLate ? (d.breached_at ?? instant(now)) : d.breached_at, version: eb('version', '+', 1) })).where('id', '=', d.id).execute();
      await this.schedule(db, fromBin(d.id), now, ms(x.to_due), json<LadderStep[]>(d.ladder) ?? []);
    }
    await this.event(db, run, approve ? 'extension-approved' : 'extension-rejected', d.node_id, this.actor(ctx), { label: d.label, to: iso(x.to_due), note });
  }

  /* the people of a deadline's stage as they are NOW: its roles resolved again in the run's scope, and the people the run
     names. The list stored when the stage started records who was asked; it never keeps a right someone has since lost
     (a role taken away stops acting at once, PROCEDURE_CONTRACT 3) */
  private async stagePeopleNow(db: Kysely<any>, run: Row, d: Row): Promise<string[]> {
    if (!d.stage_id) return [];
    const node = (await this.graphOf(db, run)).nodes.find((n) => n.id === d.node_id);
    const resolvers = (node?.responsible ?? []).filter((r) => r !== 'responsible');
    if (!resolvers.length) return [];
    const now = new Set(await this.recipients(db, run, resolvers, null, []));
    /* only people who were asked at the start and still answer to the stage now (no newcomer gains a stage by this) */
    const asked = (await db.selectFrom('wf_stage_assignees').select('user_id').where('stage_id', '=', d.stage_id).execute()).map((a) => fromBin(a.user_id));
    return asked.filter((u) => now.has(u));
  }

  /* who decides on more time: the managers the deadline escalates to (the roles of its ladder), and the administrators */
  private async deciders(db: Kysely<any>, run: Row, d: Row): Promise<string[]> {
    const roles = [...new Set((json<LadderStep[]>(d.ladder) ?? []).flatMap((s) => s.to).filter((r) => r.startsWith('role:')))];
    return this.recipients(db, run, [...roles, `role:${FALLBACK_ROLE}`], null, []);
  }
  async extensionRights(db: Kysely<any>, deadlineId: string, userId: string): Promise<{ ask: boolean; decide: boolean }> {
    const d = await db.selectFrom('wf_deadlines').selectAll().where('id', '=', toBin(deadlineId)).executeTakeFirst();
    if (!d || d.status !== 'open' || LAW.includes(d.kind)) return { ask: false, decide: false };
    const run = await db.selectFrom('wf_procedure_runs').selectAll().where('id', '=', d.run_id).executeTakeFirstOrThrow();
    const assignees = await this.stagePeopleNow(db, run, d);
    const deciders = await this.deciders(db, run, d);
    return { ask: assignees.includes(userId) || deciders.includes(userId), decide: deciders.includes(userId) };
  }

  /* ---------------------------------------------------------------- the ladder (queued jobs, from Cron) */

  private async schedule(db: Kysely<any>, deadlineId: string, start: number, due: number, ladder: readonly LadderStep[]): Promise<void> {
    const now = Date.now();
    for (const s of ladderTimes(start, due, ladder)) {
      if (s.at < now - 60_000 && s.step.kind !== 'breach') continue; // a past reminder is not sent late
      await this.queue.enqueue(db, 'workflow.deadline-step', { deadlineId, due, index: s.index }, { runAt: new Date(Math.max(s.at, now)), dedupKey: `prc:${deadlineId}:${due}:${s.index}` });
    }
  }

  async onLadderStep(ctx: RequestContext, p: { deadlineId: string; due: number; index: number }): Promise<void> {
    const db = this.database.tenant(ctx);
    await db.transaction().execute(async (trx) => {
      const d = await trx.selectFrom('wf_deadlines').selectAll().where('id', '=', toBin(p.deadlineId)).forUpdate().executeTakeFirst();
      if (!d || d.status !== 'open' || ms(d.due) !== p.due) return; // met, moved or cancelled: nothing to do
      const step = (json<LadderStep[]>(d.ladder) ?? [])[p.index];
      if (!step) return;
      const run = await trx.selectFrom('wf_procedure_runs').selectAll().where('id', '=', d.run_id).executeTakeFirstOrThrow();
      if (run.status !== 'active') return;
      const now = Date.now();
      if (step.kind === 'breach' && !d.breached_at) await trx.updateTable('wf_deadlines').set({ breached_at: instant(now) }).where('id', '=', d.id).execute();
      const to = await this.recipients(trx, run, step.to, d.stage_id ? fromBin(d.stage_id) : null, json<string[]>(d.owners) ?? []);
      for (const u of to) await this.notifications.notify(trx, { recipientUserId: u, kind: `procedure.${step.kind}`, title: run.subject_title, body: d.label, link: run.subject_link ?? undefined });
      await this.event(trx, run, step.kind, d.node_id, null, { label: d.label, kind: d.kind, due: iso(d.due), to });
      if (step.kind === 'breach' || step.kind === 'escalation') await this.outbox.publish(trx, ctx, { type: step.kind === 'breach' ? 'workflow.deadline.breached' : 'workflow.deadline.escalated', aggregateType: 'procedure-run', aggregateId: fromBin(run.id), payload: { deadline: p.deadlineId, kind: d.kind, label: d.label, subject: { module: run.subject_module, type: run.subject_type, id: fromBin(run.subject_id) } } });
    });
  }

  /* ---------------------------------------------------------------- effects */

  private async apply(db: Kysely<any>, ctx: RequestContext, run: Row, graph: ProcedureGraph, effects: Effect[], now: number): Promise<void> {
    const lang = await this.lang(db);
    for (const e of effects) {
      if (e.type === 'activated') {
        const node = graph.nodes.find((n) => n.id === e.node)!;
        const people = await this.recipients(db, run, node.responsible ?? [], null, []);
        const sid = uuidv7();
        await db.insertInto('wf_run_stages').values({ id: toBin(sid), run_id: run.id, node_id: node.id, round: e.round, kind: node.kind, status: 'active', assignees: JSON.stringify(people), activated_at: instant(now) })
          .onDuplicateKeyUpdate({ status: 'active' }).execute();
        for (const u of people) await db.insertInto('wf_stage_assignees').values({ id: toBin(uuidv7()), stage_id: toBin(sid), user_id: toBin(u), open: true }).onDuplicateKeyUpdate({ open: true }).execute();
        if (node.deadline) await this.stageDeadline(db, ctx, run, node, sid, now);
        await this.event(db, run, 'stage-activated', node.id, null, { round: e.round, people });
        for (const u of people) if (u !== this.actor(ctx)) await this.notifications.notify(db, { recipientUserId: u, kind: 'procedure.task', title: run.subject_title, body: node.name[lang], link: run.subject_link ?? undefined });
      } else if (e.type === 'skipped') await this.event(db, run, 'stage-skipped', e.node, null, null);
      else if (e.type === 'notify' || e.type === 'escalate') {
        const node = graph.nodes.find((n) => n.id === e.node)!;
        const to = await this.recipients(db, run, node.responsible ?? [], null, []);
        for (const u of to) await this.notifications.notify(db, { recipientUserId: u, kind: e.type === 'notify' ? 'procedure.notice' : 'procedure.escalation', title: run.subject_title, body: node.name[lang], link: run.subject_link ?? undefined });
        await this.event(db, run, e.type === 'notify' ? 'notified' : 'escalated', e.node, null, { to });
      } else if (e.type === 'reset') await this.event(db, run, 'stage-reset', e.node, null, null);
      else if (e.type === 'run-completed') {
        await db.updateTable('wf_procedure_runs').set((eb) => ({ status: 'completed', open_guard: null, closed_at: instant(now), version: eb('version', '+', 1) })).where('id', '=', run.id).execute();
        await db.updateTable('wf_deadlines').set({ status: 'cancelled' }).where('run_id', '=', run.id).where('status', '=', 'open').where('kind', 'in', ['internal', 'investigation']).execute();
        await this.event(db, run, 'completed', null, null, null);
        await this.outbox.publish(db, ctx, { type: 'workflow.procedure.completed', aggregateType: 'procedure-run', aggregateId: fromBin(run.id), payload: { subject: { module: run.subject_module, type: run.subject_type, id: fromBin(run.subject_id) } } });
      }
    }
  }

  private async stageDeadline(db: Kysely<any>, ctx: RequestContext, run: Row, node: ProcNode, stageId: string, now: number): Promise<void> {
    const rule = node.deadline!;
    const triggers = json<Partial<Record<DeadlineTrigger, number>>>(run.triggers) ?? {};
    const startAt = rule.trigger === 'stage-start' || rule.trigger === 'previous-stage-done' ? now : (triggers[rule.trigger] ?? now);
    const cal = await this.calendars.forPlace(db, { operationalUnitId: run.operational_unit_id ? fromBin(run.operational_unit_id) : null, projectId: run.project_id ? fromBin(run.project_id) : null });
    const due = deadlineFor(rule, startAt, cal);
    const id = uuidv7();
    const spec = await db.selectFrom('wf_procedures').select('proc_key').where('id', '=', run.procedure_id).executeTakeFirst();
    const v = await db.selectFrom('wf_procedure_versions').select('version_no').where('id', '=', run.version_id).executeTakeFirst();
    await db.insertInto('wf_deadlines').values({
      id: toBin(id), run_id: run.id, stage_id: toBin(stageId), node_id: node.id, kind: rule.kind, label: node.name.en.slice(0, 300), source: `procedure ${spec?.proc_key ?? ''} v${v?.version_no ?? ''}, stage ${node.id}`,
      trigger_kind: rule.trigger, trigger_at: instant(startAt), rule: JSON.stringify({ amount: rule.amount, unit: rule.unit, calendar: rule.calendar ?? 'place', endOfDay: !!rule.endOfDay, timeZone: cal.timeZone }),
      original_due: instant(due), due: instant(due), status: 'open', ladder: JSON.stringify(rule.ladder ?? []), owners: JSON.stringify([]), created_by: this.actorBin(ctx), updated_by: this.actorBin(ctx),
    }).execute();
    /* a deadline already past when the stage starts (a late report) is breached at once and stays so */
    if (due <= now) await db.updateTable('wf_deadlines').set({ breached_at: instant(now) }).where('id', '=', toBin(id)).execute();
    await this.schedule(db, id, startAt, due, rule.ladder ?? []);
  }

  /* people from resolvers: the stage's own ("responsible"), roles in the run's place, people named in the run, users */
  private async recipients(db: Kysely<any>, run: Row, resolvers: readonly string[], stageId: string | null, owners: string[]): Promise<string[]> {
    const scope = { legalEntityId: run.legal_entity_id ? fromBin(run.legal_entity_id) : null, orgUnitId: null, projectId: run.project_id ? fromBin(run.project_id) : null, operationalUnitId: run.operational_unit_id ? fromBin(run.operational_unit_id) : null };
    const people = (json<{ people?: Record<string, string[]> }>(run.context)?.people) ?? {};
    const out = new Set<string>();
    for (const r of resolvers) {
      if (r === 'responsible') {
        if (stageId) for (const a of await db.selectFrom('wf_stage_assignees').select('user_id').where('stage_id', '=', toBin(stageId)).execute()) out.add(fromBin(a.user_id));
        owners.forEach((o) => out.add(o));
      } else if (r.startsWith('role:')) (await this.company.holdersOf(db, r.slice(5), scope)).forEach((u) => out.add(u));
      else if (r.startsWith('field:')) (people[r.slice(6)] ?? []).forEach((u) => out.add(u));
      else if (r.startsWith('user:')) out.add(r.slice(5));
    }
    if (!out.size) (await this.company.holdersOf(db, FALLBACK_ROLE, scope)).forEach((u) => out.add(u));
    const active = out.size ? await db.selectFrom('core_memberships').select('user_id').where('user_id', 'in', [...out].map(toBin)).where('status', '=', 'active').execute() : [];
    return active.map((a) => fromBin(a.user_id)).sort();
  }

  /* ---------------------------------------------------------------- reading */

  /* the run of a subject as the timeline shows it; the owner module checks the reader may see the subject */
  async timeline(db: Kysely<any>, s: RunSubject) {
    const run = await this.runOf(db, s);
    if (!run) return null;
    const graph = await this.graphOf(db, run);
    const state = json<RunState>(run.state);
    const now = Date.now();
    const stages = await db.selectFrom('wf_run_stages').selectAll().where('run_id', '=', run.id).orderBy('activated_at').execute();
    const deadlines = await db.selectFrom('wf_deadlines').selectAll().where('run_id', '=', run.id).orderBy('due').execute();
    const extensions = deadlines.length ? await db.selectFrom('wf_deadline_extensions').selectAll().where('deadline_id', 'in', deadlines.map((d) => d.id)).orderBy('requested_at').execute() : [];
    const events = await db.selectFrom('wf_run_events').selectAll().where('run_id', '=', run.id).orderBy('seq').execute();
    const p = await db.selectFrom('wf_procedures').select(['proc_key', 'name']).where('id', '=', run.procedure_id).executeTakeFirst();
    const v = await db.selectFrom('wf_procedure_versions').select('version_no').where('id', '=', run.version_id).executeTakeFirst();
    const dl = (d: Row) => {
      const c = clock(ms(d.due), now, d.met_at ? ms(d.met_at) : null);
      return {
        id: fromBin(d.id), kind: d.kind as DeadlineKind, label: d.label, source: d.source, trigger: d.trigger_kind, triggerAt: iso(d.trigger_at), originalDue: iso(d.original_due), due: iso(d.due), status: d.status,
        metAt: iso(d.met_at), breachedAt: iso(d.breached_at), extended: ms(d.due) !== ms(d.original_due), clock: d.status === 'cancelled' ? null : c, evidence: d.evidence ?? null, nodeId: d.node_id ?? null,
        extensions: extensions.filter((x) => fromBin(x.deadline_id) === fromBin(d.id)).map((x) => ({ id: fromBin(x.id), from: iso(x.from_due), to: iso(x.to_due), reason: x.reason, by: fromBin(x.requested_by), at: iso(x.requested_at), status: x.status, decidedBy: x.decided_by ? fromBin(x.decided_by) : null, decidedAt: iso(x.decided_at), note: x.note ?? null })),
      };
    };
    const users = new Set<string>();
    stages.forEach((x) => { json<string[]>(x.assignees).forEach((u) => users.add(u)); if (x.done_by) users.add(fromBin(x.done_by)); });
    events.forEach((e) => { if (e.actor_id) users.add(fromBin(e.actor_id)); });
    extensions.forEach((x) => { users.add(fromBin(x.requested_by)); if (x.decided_by) users.add(fromBin(x.decided_by)); });
    return {
      runId: fromBin(run.id), procedure: { key: p?.proc_key ?? '', name: json<Text>(p?.name), version: Number(v?.version_no ?? 0) }, status: run.status as 'active' | 'completed' | 'cancelled', timeZone: run.time_zone,
      startedAt: iso(run.started_at), closedAt: iso(run.closed_at), now: new Date(now).toISOString(),
      nodes: graph.nodes.map((n) => {
        const st = state.stages[n.id];
        const rows = stages.filter((x) => x.node_id === n.id);
        const last = rows[rows.length - 1];
        return {
          id: n.id, kind: n.kind, human: isHuman(n.kind), name: n.name, status: st?.status ?? 'waiting', round: st?.round ?? 0,
          activatedAt: last ? iso(last.activated_at) : null, doneAt: last ? iso(last.done_at) : null, doneBy: last?.done_by ? fromBin(last.done_by) : null, outcome: last?.status ?? null,
          people: last ? json<string[]>(last.assignees) : [], deliverables: n.required?.deliverables ?? [], control: n.control ?? null,
          deadlines: deadlines.filter((d) => d.node_id === n.id).map(dl),
        };
      }),
      edges: graph.edges,
      deadlines: deadlines.map(dl),
      events: events.map((e) => ({ seq: Number(e.seq), at: iso(e.at), kind: e.kind, nodeId: e.node_id ?? null, actor: e.actor_id ? fromBin(e.actor_id) : null, data: e.data ? json<Record<string, unknown>>(e.data) : null })),
      names: await this.names(db, [...users]),
    };
  }

  dbOf(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  /* how the deadlines of a module's procedures were kept (the procedure compliance dashboard): for the deadlines due
     in the period, those met by their due date in force, met late, still open and late, by stage and kind; the subjects
     are the ones the reader may see (the owner module passes them) */
  async compliance(db: Kysely<any>, module: string, subjectIds: string[], from: number, to: number) {
    if (!subjectIds.length) return { total: 0, onTime: 0, late: 0, overdue: 0, breachedOriginal: 0, byStage: [] as { node: string | null; kind: string; total: number; onTime: number; late: number; overdue: number }[] };
    const rows = await db.selectFrom('wf_deadlines as d').innerJoin('wf_procedure_runs as r', 'r.id', 'd.run_id')
      .select(['d.node_id', 'd.kind', 'd.due', 'd.original_due', 'd.status', 'd.met_at', 'd.breached_at'])
      .where('r.subject_module', '=', module).where('r.subject_id', 'in', subjectIds.map(toBin)).where('d.status', '!=', 'cancelled')
      .where('d.due', '>=', instant(from)).where('d.due', '<=', instant(Math.min(to, Date.now()))).execute();
    const now = Date.now();
    const cls = (d: Row) => (d.status === 'met' ? (ms(d.met_at) <= ms(d.due) ? 'onTime' : 'late') : ms(d.due) < now ? 'overdue' : 'open');
    const by = new Map<string, { node: string | null; kind: string; total: number; onTime: number; late: number; overdue: number }>();
    let onTime = 0; let late = 0; let overdue = 0; let breachedOriginal = 0;
    for (const d of rows) {
      const c = cls(d);
      if (c === 'open') continue;
      const k = `${d.node_id ?? ''}|${d.kind}`;
      const e = by.get(k) ?? { node: d.node_id ?? null, kind: d.kind, total: 0, onTime: 0, late: 0, overdue: 0 };
      e.total++; e[c]++; by.set(k, e);
      if (c === 'onTime') onTime++; else if (c === 'late') late++; else overdue++;
      if (d.breached_at) breachedOriginal++;
    }
    return { total: onTime + late + overdue, onTime, late, overdue, breachedOriginal, byStage: [...by.values()].sort((a, b) => b.total - a.total) };
  }

  /* the stages waiting for me, over every module, with their deadlines */
  async myTasks(ctx: RequestContext) {
    const db = this.database.tenant(ctx);
    const me = this.actor(ctx);
    if (!me) return { items: [], now: new Date().toISOString() };
    const rows = await db.selectFrom('wf_stage_assignees as a').innerJoin('wf_run_stages as s', 's.id', 'a.stage_id').innerJoin('wf_procedure_runs as r', 'r.id', 's.run_id')
      .select(['s.id as stage_id', 's.node_id', 's.round', 's.kind', 's.activated_at', 'r.id as run_id', 'r.subject_module', 'r.subject_type', 'r.subject_id', 'r.subject_title', 'r.subject_link', 'r.version_id', 'r.time_zone'])
      .where('a.user_id', '=', toBin(me)).where('a.open', '=', true).where('s.status', '=', 'active').where('r.status', '=', 'active').orderBy('s.activated_at').limit(500).execute();
    const deadlines = rows.length ? await db.selectFrom('wf_deadlines').select(['stage_id', 'due', 'original_due', 'breached_at', 'kind']).where('stage_id', 'in', rows.map((r) => r.stage_id)).where('status', '=', 'open').execute() : [];
    const graphs = new Map<string, ProcedureGraph>();
    for (const vid of new Set(rows.map((r) => fromBin(r.version_id)))) {
      const v = await db.selectFrom('wf_procedure_versions').select('graph').where('id', '=', toBin(vid)).executeTakeFirst();
      if (v) graphs.set(vid, json<ProcedureGraph>(v.graph));
    }
    const now = Date.now();
    return {
      now: new Date(now).toISOString(),
      items: rows.map((r) => {
        const d = deadlines.find((x) => fromBin(x.stage_id) === fromBin(r.stage_id));
        const node = graphs.get(fromBin(r.version_id))?.nodes.find((n) => n.id === r.node_id);
        return {
          stageId: fromBin(r.stage_id), runId: fromBin(r.run_id), node: r.node_id, kind: r.kind, name: node?.name ?? { en: r.node_id, fr: r.node_id, fa: r.node_id }, round: Number(r.round),
          subject: { module: r.subject_module, type: r.subject_type, id: fromBin(r.subject_id), title: r.subject_title, link: r.subject_link }, activatedAt: iso(r.activated_at), timeZone: r.time_zone,
          due: d ? iso(d.due) : null, originalDue: d ? iso(d.original_due) : null, breached: !!d?.breached_at, clock: d ? clock(ms(d.due), now) : null,
        };
      }).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9')),
    };
  }

  /* ---------------------------------------------------------------- helpers */

  private async graphOf(db: Kysely<any>, run: Row): Promise<ProcedureGraph> {
    const v = await db.selectFrom('wf_procedure_versions').select('graph').where('id', '=', run.version_id).executeTakeFirstOrThrow();
    return json<ProcedureGraph>(v.graph);
  }
  private ctxOf(run: Row): RouteContext { const c = { ...json<Record<string, unknown>>(run.context) }; delete c.people; return c as RouteContext; }
  private async save(db: Kysely<any>, run: Row, state: RunState): Promise<void> {
    await db.updateTable('wf_procedure_runs').set((eb) => ({ state: JSON.stringify(state), version: eb('version', '+', 1) })).where('id', '=', run.id).execute();
  }
  /* The next number of a run's history. Two writers on one run at once (a person's step and the deadline sweep) took
     the same number and the second failed (DEF-022, staging selftest 1405/09/09): the run row is locked first and the
     last number read with a locking read, so they wait for each other; locking reads see the latest committed rows. */
  private async event(db: Kysely<any>, run: Row, kind: string, nodeId: string | null, actor: string | null, data: unknown): Promise<void> {
    await db.selectFrom('wf_procedure_runs').select('id').where('id', '=', run.id).forUpdate().executeTakeFirst();
    const last = await db.selectFrom('wf_run_events').select((eb) => eb.fn.max('seq').as('s')).where('run_id', '=', run.id).forUpdate().executeTakeFirst();
    await db.insertInto('wf_run_events').values({ id: toBin(uuidv7()), run_id: run.id, seq: Number(last?.s ?? 0) + 1, at: instant(Date.now()), kind, node_id: nodeId, actor_id: actor ? toBin(actor) : null, data: data === null ? null : JSON.stringify(data) }).execute();
  }
  private actor(ctx: RequestContext): string | null { return ctx.actor.kind === 'user' ? ctx.actor.userId : null; }
  private actorBin(ctx: RequestContext) { const a = this.actor(ctx); return a ? toBin(a) : null; }
  private async lang(db: Kysely<any>): Promise<'fa' | 'en' | 'fr'> {
    const p = await db.selectFrom('core_company_profiles').select('default_locale').executeTakeFirst();
    const l = String(p?.default_locale ?? 'fa').slice(0, 2);
    return l === 'en' || l === 'fr' ? l : 'fa';
  }
  private async names(_db: Kysely<any>, ids: string[]): Promise<Record<string, string | null>> {
    const n = await this.identity.namesOf([...new Set(ids)]);
    return Object.fromEntries([...n].map(([k, v]) => [k, v.displayName ?? null]));
  }

}
