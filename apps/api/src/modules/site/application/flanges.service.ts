/* AUD-RD #26 (docs/research/rnd/WORK-FRONTS-WF4.md §13): the flange joints of the project's lines and the evidence of
   their assembly. The bolting procedure (quantity kind, unit, target, limits, final pass, with its source) is the
   engineer's, kept as revisions; a joint keeps its identity across openings; each assembly is a cycle (temporary for the
   pressure test, or final) naming its gasket, bolt lot, tool and calibration; readings are kept per bolt position and
   pass, a correction being a new reading that supersedes; a cycle is submitted only with every position read within the
   limits on the final pass, and accepted by someone other than who submitted it; opening an accepted joint starts a new
   cycle with its reason (the history stays). A test pack is released for service only with each of its joints final
   and accepted. Nothing proposes a tightening value; a torque record does not prove preload or tightness. Rules:
   @pax/domain flange-joints.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { boltEvidence, boltPositions, jointsOpen, localDay, type BoltQuantity } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';

type Row = Record<string, any>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (path: string, code: string, m: string) => new ProblemException(422, code, m, {}, [{ path, message: code }]);
const conflict = (path: string, code: string, m: string) => new ProblemException(409, code, m, {}, [{ path, message: code }]);
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const P = { view: 'site.workfront.view', plan: 'site.workfront.plan', report: 'site.report.create' } as const;

export interface BoltingProcIn { code: string; quantity: BoltQuantity; unit: string; target: number; low: number; high: number; finalPass: number; source: string }
export interface JointIn { ref: string; line: string; drawing?: string | null; size: number; rating: string; bolts: number }
export interface CycleIn { procedureId: string; config: 'temporary' | 'final'; gasketRef: string; boltLot: string; toolRef: string; calibRef: string; reason?: string | null }

@Injectable()
export class FlangesService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw denied('Joints are recorded by people'); return ctx.actor.userId; }
  private async rightAt(ctx: RequestContext, projectId: string, k: keyof typeof P) {
    const p = await this.company.getProject(ctx, projectId);
    const sc = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    const can = async (x: keyof typeof P) => (await this.authz.check(ctx, P[x], sc)).allowed;
    if (!(await can(k)) && !(k === 'view' && await can('plan'))) throw denied(`Needs ${P[k]}`);
    return { p, can };
  }
  private async today(db: Kysely<any>, legalEntityId: string) {
    const le = await db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(legalEntityId)).executeTakeFirst() as Row | undefined;
    return localDay((le?.country ?? null) as string | null);
  }
  private procView(r: Row) {
    return { id: fromBin(r.id), code: r.code as string, revision: Number(r.revision), quantity: r.quantity as BoltQuantity, unit: r.unit as string, target: n(r.target), low: n(r.low), high: n(r.high), finalPass: Number(r.final_pass), source: r.source as string };
  }

  /* ---------------------------------------------------------------- the bolting procedures (revisions) */
  async procedures(ctx: RequestContext, projectId: string) {
    await this.rightAt(ctx, projectId, 'view');
    const rows = await this.db(ctx).selectFrom('site_bolting_procedures').selectAll().where('project_id', '=', toBin(projectId)).orderBy('code').orderBy('revision', 'desc').execute() as Row[];
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.code as string) && !!seen.add(r.code as string)).map((r) => this.procView(r));
  }
  async saveProcedure(ctx: RequestContext, projectId: string, b: BoltingProcIn) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    if (!(b.low <= b.target && b.target <= b.high && b.low < b.high)) throw invalid('target', 'bolt-limits', 'The target lies within the limits');
    const code = b.code.trim().toUpperCase();
    const last = await db.selectFrom('site_bolting_procedures').select((eb) => eb.fn.max('revision').as('m')).where('project_id', '=', toBin(projectId)).where('code', '=', code).executeTakeFirst() as Row | undefined;
    const revision = Number(last?.m ?? 0) + 1;
    const id = uuidv7();
    await db.insertInto('site_bolting_procedures').values({ id: toBin(id), project_id: toBin(projectId), code, revision, quantity: b.quantity, unit: b.unit.trim(), target: String(b.target), low: String(b.low), high: String(b.high), final_pass: b.finalPass, source: b.source.trim(), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.bolting-procedure.saved', objectModule: 'site', objectType: 'bolting-procedure', objectId: id, projectId: p.id, changes: { code, revision, quantity: b.quantity, unit: b.unit, target: b.target, low: b.low, high: b.high, finalPass: b.finalPass, source: b.source } });
    return { id, revision };
  }

  /* ---------------------------------------------------------------- the joints */
  async importJoints(ctx: RequestContext, projectId: string, b: { rows: JointIn[] }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const lines = new Set((await db.selectFrom('site_pipe_lines').select('line').where('project_id', '=', toBin(projectId)).execute() as Row[]).map((l) => l.line as string));
    const refs = b.rows.map((r) => r.ref.trim().toUpperCase());
    const errors: { path: string; message: string }[] = [];
    b.rows.forEach((r, i) => {
      if (!lines.has(r.line.trim())) errors.push({ path: `rows.${i}.line`, message: 'unknown-line' });
      if (refs.indexOf(refs[i]!) !== i) errors.push({ path: `rows.${i}.ref`, message: 'duplicate' });
    });
    if (errors.length) throw new ProblemException(422, 'joint-list-errors', 'Some rows of the joint list need attention', {}, errors.slice(0, 50));
    const have = new Map((await db.selectFrom('site_flange_joints').select(['id', 'joint_ref', 'bolts']).where('project_id', '=', toBin(projectId)).execute() as Row[]).map((j) => [j.joint_ref as string, j]));
    for (const [i, r] of b.rows.entries()) {
      const vals = { line: r.line.trim(), drawing_ref: r.drawing?.trim() || null, size: String(r.size), rating: r.rating.trim().toUpperCase(), bolts: r.bolts, updated_by: toBin(me) };
      const h = have.get(refs[i]!);
      if (h) await db.updateTable('site_flange_joints').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', h.id).execute();
      else await db.insertInto('site_flange_joints').values({ id: toBin(uuidv7()), project_id: toBin(projectId), joint_ref: refs[i]!, ...vals, created_by: toBin(me) }).execute();
    }
    await this.audit.record(db, ctx, { action: 'site.flange-joints.imported', objectModule: 'site', objectType: 'project', objectId: projectId, projectId: p.id, changes: { rows: b.rows.length } });
    return { count: b.rows.length };
  }

  private async readingsOf(db: Kysely<any>, cycleIds: Buffer[]) {
    if (!cycleIds.length) return [] as Row[];
    return await db.selectFrom('site_flange_readings').selectAll().where('cycle_id', 'in', cycleIds).orderBy('created_at').orderBy('id').execute() as Row[];
  }
  private evidenceOf(joint: Row, proc: ReturnType<FlangesService['procView']> | null, readings: Row[]) {
    if (!proc) return null;
    return boltEvidence(boltPositions(Number(joint.bolts)), readings.map((r) => ({ id: fromBin(r.id), position: r.position as string, pass: Number(r.pass), quantity: r.quantity as BoltQuantity, value: n(r.value), correctionOf: r.correction_of ? fromBin(r.correction_of) : null })), proc, proc.finalPass);
  }

  /* the joints with their latest cycle; with a joint id, every cycle with its readings and evidence */
  async joints(ctx: RequestContext, projectId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const me = ctx.actor.kind === 'user' ? ctx.actor.userId : null;
    const joints = await db.selectFrom('site_flange_joints').selectAll().where('project_id', '=', toBin(projectId)).orderBy('joint_ref').limit(5000).execute() as Row[];
    const cycles = await db.selectFrom('site_flange_cycles').selectAll().where('project_id', '=', toBin(projectId)).orderBy('seq').execute() as Row[];
    const procs = new Map((await db.selectFrom('site_bolting_procedures').selectAll().where('project_id', '=', toBin(projectId)).execute() as Row[]).map((r) => [fromBin(r.id), this.procView(r)]));
    const readings = await this.readingsOf(db, cycles.map((c) => c.id));
    const byCycle = new Map<string, Row[]>();
    for (const r of readings) { const k = fromBin(r.cycle_id); if (!byCycle.has(k)) byCycle.set(k, []); byCycle.get(k)!.push(r); }
    return {
      procedures: await this.procedures(ctx, projectId),
      can: { plan: await can('plan'), report: await can('report') },
      items: joints.map((j) => {
        const cs = cycles.filter((c) => fromBin(c.joint_id) === fromBin(j.id));
        return {
          id: fromBin(j.id), ref: j.joint_ref as string, line: j.line as string, drawing: (j.drawing_ref ?? null) as string | null, size: n(j.size), rating: j.rating as string, bolts: Number(j.bolts),
          cycles: cs.map((c) => {
            const proc = procs.get(fromBin(c.procedure_id)) ?? null;
            const rs = byCycle.get(fromBin(c.id)) ?? [];
            return {
              id: fromBin(c.id), seq: Number(c.seq), config: c.config as 'temporary' | 'final', procedure: proc, gasketRef: c.gasket_ref as string, boltLot: c.bolt_lot as string, toolRef: c.tool_ref as string, calibRef: c.calib_ref as string, reason: (c.reason ?? null) as string | null,
              state: c.state as string, startedOn: day(c.started_on), submittedOn: day(c.submitted_on), reviewedOn: day(c.reviewed_on), note: (c.note ?? null) as string | null, submittedByMe: me !== null && !!c.submitted_by && fromBin(c.submitted_by) === me,
              readings: rs.map((r) => ({ id: fromBin(r.id), position: r.position as string, pass: Number(r.pass), value: n(r.value), correctionOf: r.correction_of ? fromBin(r.correction_of) : null, on: day(r.recorded_on) })),
              evidence: this.evidenceOf(j, proc, rs),
            };
          }),
        };
      }),
    };
  }

  private async cycleOf(db: Kysely<any>, cycleId: string) {
    const c = await db.selectFrom('site_flange_cycles').selectAll().where('id', '=', toBin(cycleId)).executeTakeFirst() as Row | undefined;
    if (!c) throw new ProblemException(404, 'not-found', 'Not found');
    const j = await db.selectFrom('site_flange_joints').selectAll().where('id', '=', c.joint_id).executeTakeFirst() as Row;
    const pr = await db.selectFrom('site_bolting_procedures').selectAll().where('id', '=', c.procedure_id).executeTakeFirst() as Row;
    return { c, j, proc: this.procView(pr) };
  }

  /* a new assembly cycle of a joint: not while one is open or waiting for its review; opening an accepted joint needs
     its reason (the accepted cycle stays in the history, the joint's readiness follows the new one) */
  async startCycle(ctx: RequestContext, jointId: string, b: CycleIn) {
    const db = this.db(ctx);
    const j = await db.selectFrom('site_flange_joints').selectAll().where('id', '=', toBin(jointId)).executeTakeFirst() as Row | undefined;
    if (!j) throw new ProblemException(404, 'not-found', 'Not found');
    const { p, can } = await this.rightAt(ctx, fromBin(j.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    const pr = await db.selectFrom('site_bolting_procedures').select('id').where('id', '=', toBin(b.procedureId)).where('project_id', '=', j.project_id).executeTakeFirst() as Row | undefined;
    if (!pr) throw invalid('procedureId', 'procedure-unknown', 'Choose an approved procedure of the project');
    const cs = await db.selectFrom('site_flange_cycles').select(['seq', 'state']).where('joint_id', '=', j.id).orderBy('seq', 'desc').execute() as Row[];
    const last = cs[0];
    if (last && (last.state === 'open' || last.state === 'submitted')) throw conflict('joint', 'cycle-open', 'The joint has a cycle not yet reviewed');
    const reason = b.reason?.trim() || null;
    if (last?.state === 'accepted' && !reason) throw invalid('reason', 'opening-reason', 'Say why the accepted joint is opened');
    const today = await this.today(db, p.legalEntityId);
    const id = uuidv7();
    const seq = Number(last?.seq ?? 0) + 1;
    await db.insertInto('site_flange_cycles').values({ id: toBin(id), project_id: j.project_id, joint_id: j.id, seq, config: b.config, procedure_id: pr.id, gasket_ref: b.gasketRef.trim(), bolt_lot: b.boltLot.trim(), tool_ref: b.toolRef.trim(), calib_ref: b.calibRef.trim(), reason, state: 'open', started_by: toBin(me), started_on: today, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: last?.state === 'accepted' ? 'site.flange-joint.opened' : 'site.flange-joint.cycle', objectModule: 'site', objectType: 'flange-joint', objectId: jointId, projectId: p.id, changes: { ref: j.joint_ref, seq, config: b.config, gasket: b.gasketRef, boltLot: b.boltLot, tool: b.toolRef, calibration: b.calibRef, reason } });
    return { id, seq };
  }

  /* bolt readings of an open cycle: positions of the joint, the procedure's quantity kind; a correction names the
     reading it supersedes (of the same cycle and position) */
  async addReadings(ctx: RequestContext, cycleId: string, b: { readings: { position: string; pass: number; value: number; correctionOf?: string | null }[] }) {
    const db = this.db(ctx);
    const { c, j, proc } = await this.cycleOf(db, cycleId);
    const { p, can } = await this.rightAt(ctx, fromBin(j.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (c.state !== 'open') throw conflict('cycle', 'cycle-closed', 'Readings go on an open cycle');
    const known = new Set(boltPositions(Number(j.bolts)));
    const prior = new Map((await this.readingsOf(db, [c.id])).map((r) => [fromBin(r.id), r]));
    const errors: { path: string; message: string }[] = [];
    b.readings.forEach((r, i) => {
      if (!known.has(r.position.trim())) errors.push({ path: `readings.${i}.position`, message: 'unknown-position' });
      if (r.pass < 1 || r.pass > proc.finalPass) errors.push({ path: `readings.${i}.pass`, message: 'unknown-pass' });
      if (r.correctionOf) { const o = prior.get(r.correctionOf); if (!o || o.position !== r.position.trim()) errors.push({ path: `readings.${i}.correctionOf`, message: 'not-correctable' }); }
    });
    if (errors.length) throw new ProblemException(422, 'readings-errors', 'Some readings need attention', {}, errors.slice(0, 50));
    const today = await this.today(db, p.legalEntityId);
    for (const r of b.readings) await db.insertInto('site_flange_readings').values({ id: toBin(uuidv7()), cycle_id: c.id, position: r.position.trim(), pass: r.pass, quantity: proc.quantity, value: String(r.value), correction_of: r.correctionOf ? toBin(r.correctionOf) : null, recorded_by: toBin(me), recorded_on: today, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.flange-joint.readings', objectModule: 'site', objectType: 'flange-joint', objectId: fromBin(j.id), projectId: p.id, changes: { ref: j.joint_ref, seq: Number(c.seq), readings: b.readings.length, corrections: b.readings.filter((r) => r.correctionOf).length } });
    const ev = this.evidenceOf(j, proc, await this.readingsOf(db, [c.id]))!;
    return { evidence: ev };
  }

  /* submitted only with every position read within the limits on the final pass */
  async submitCycle(ctx: RequestContext, cycleId: string) {
    const db = this.db(ctx);
    const { c, j, proc } = await this.cycleOf(db, cycleId);
    const { p, can } = await this.rightAt(ctx, fromBin(j.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (c.state !== 'open') throw conflict('cycle', 'cycle-closed', 'Only an open cycle is submitted');
    const ev = this.evidenceOf(j, proc, await this.readingsOf(db, [c.id]))!;
    if (!ev.complete) throw new ProblemException(409, 'evidence-incomplete', 'Not every bolt is read within the limits on the final pass', {}, [...ev.missing.map((x) => ({ path: `missing.${x}`, message: 'missing' })), ...ev.outside.map((x) => ({ path: `outside.${x}`, message: 'outside' }))].slice(0, 50));
    const today = await this.today(db, p.legalEntityId);
    await db.updateTable('site_flange_cycles').set((eb) => ({ state: 'submitted', submitted_by: toBin(me), submitted_on: today, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', c.id).where('state', '=', 'open').execute();
    await this.audit.record(db, ctx, { action: 'site.flange-joint.submitted', objectModule: 'site', objectType: 'flange-joint', objectId: fromBin(j.id), projectId: p.id, changes: { ref: j.joint_ref, seq: Number(c.seq), coverage: ev.coverage } });
    return { state: 'submitted', evidence: ev };
  }

  /* the review by someone other than who submitted it; a rejection needs its note and proposes a nonconformity */
  async reviewCycle(ctx: RequestContext, cycleId: string, b: { accept: boolean; note?: string | null }) {
    const db = this.db(ctx);
    const { c, j } = await this.cycleOf(db, cycleId);
    const { p, can } = await this.rightAt(ctx, fromBin(j.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (c.state !== 'submitted') throw conflict('cycle', 'cycle-not-submitted', 'Only a submitted cycle is reviewed');
    if (fromBin(c.submitted_by) === me) throw denied('Reviewed by someone other than who submitted it');
    const note = b.note?.trim() || null;
    if (!b.accept && !note) throw invalid('note', 'note-required', 'Say why it is rejected');
    const today = await this.today(db, p.legalEntityId);
    await db.updateTable('site_flange_cycles').set((eb) => ({ state: b.accept ? 'accepted' : 'rejected', reviewed_by: toBin(me), reviewed_on: today, note, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', c.id).where('state', '=', 'submitted').execute();
    await this.audit.record(db, ctx, { action: b.accept ? 'site.flange-joint.accepted' : 'site.flange-joint.rejected', objectModule: 'site', objectType: 'flange-joint', objectId: fromBin(j.id), projectId: p.id, changes: { ref: j.joint_ref, seq: Number(c.seq), config: c.config, note } });
    return { state: b.accept ? 'accepted' : 'rejected', ncr: b.accept ? null : { source: 'site' as const, severity: 'major' as const, title: `Flange joint assembly rejected: ${j.joint_ref as string} (cycle ${Number(c.seq)})` } };
  }

  /* the joints of a pack's lines still not final and accepted (by their latest cycle) */
  async openJointsOf(db: Kysely<any>, projectId: Buffer, lines: readonly string[]): Promise<string[]> {
    if (!lines.length) return [];
    const joints = await db.selectFrom('site_flange_joints').select(['id', 'joint_ref']).where('project_id', '=', projectId).where('line', 'in', [...lines]).execute() as Row[];
    if (!joints.length) return [];
    const cycles = await db.selectFrom('site_flange_cycles').select(['joint_id', 'seq', 'config', 'state']).where('joint_id', 'in', joints.map((x) => x.id)).execute() as Row[];
    return jointsOpen(joints.map((x) => {
      const last = cycles.filter((c) => fromBin(c.joint_id) === fromBin(x.id)).sort((a, b) => Number(b.seq) - Number(a.seq))[0];
      return { ref: x.joint_ref as string, config: (last?.config ?? null) as 'temporary' | 'final' | null, accepted: last?.state === 'accepted' };
    }));
  }
}
