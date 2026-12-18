/* AUD-RD #46 (docs/research/rnd/WORK-FRONTS-WF4.md §14): adhesive-bonded GRE/GRP joints of the project's lines. The
   adopted method (the manufacturer's instruction as project data: series, kit code, mix-to-application window, cure
   band, holding time, largest gap, uncertainty, channels, source) is kept as revisions; a joint keeps its identity; each
   attempt names its kit (lot, series, code, expiry), fitter and qualification, the mix and application instants with
   their offsets, and its cure record (fingerprinted; the same file is the same attempt), judged by the heat-treatment
   engine. An attempt with any issue cannot be accepted; it is accepted by someone other than who recorded it; a
   rejection needs its note and proposes a nonconformity; a new attempt follows, the old one stays. Joints count once.
   Metallic welding rules are never applied. Rules: @pax/domain bonded-joints.ts, pwht-trace.ts. */
import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { acceptedJoints, kitIssues, localDay, mixWindow, parseTrace, reviewTrace, type PwhtReview } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';

type Row = Record<string, any>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (path: string, code: string, m: string) => new ProblemException(422, code, m, {}, [{ path, message: code }]);
const conflict = (path: string, code: string, m: string) => new ProblemException(409, code, m, {}, [{ path, message: code }]);
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const P = { view: 'site.workfront.view', plan: 'site.workfront.plan', report: 'site.report.create' } as const;

export interface BondMethodIn { code: string; series: string; kitCode: string; windowMin: number; low: number; high: number; holdMin: number; maxGapMin: number; uncertainty: number; channels: string[]; source: string }
export interface BondJointIn { ref: string; line: string; drawing?: string | null; size: number; series: string }
export interface BondAttemptIn { methodId: string; kitLot: string; kitSeries: string; kitCode: string; kitExpires?: string | null; fitterRef: string; qualRef: string; mixedAt: string; appliedAt: string; env?: { airC?: number | null; surfaceC?: number | null; humidity?: number | null } | null; unit?: 'C' | 'F'; trace?: string | null }

@Injectable()
export class BondedService {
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
  private methodView(r: Row) {
    return { id: fromBin(r.id), code: r.code as string, revision: Number(r.revision), series: r.series as string, kitCode: r.kit_code as string, windowMin: n(r.window_min), low: n(r.low_c), high: n(r.high_c), holdMin: Number(r.hold_min), maxGapMin: n(r.max_gap_min), uncertainty: n(r.uncertainty_c), channels: json<string[]>(r.channels, []), source: r.source as string };
  }

  /* ---------------------------------------------------------------- the adopted methods (revisions) */
  async methods(ctx: RequestContext, projectId: string) {
    await this.rightAt(ctx, projectId, 'view');
    const rows = await this.db(ctx).selectFrom('site_bond_methods').selectAll().where('project_id', '=', toBin(projectId)).orderBy('code').orderBy('revision', 'desc').execute() as Row[];
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.code as string) && !!seen.add(r.code as string)).map((r) => this.methodView(r));
  }
  async saveMethod(ctx: RequestContext, projectId: string, b: BondMethodIn) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    if (!(b.low < b.high)) throw invalid('high', 'band', 'The upper limit is above the lower');
    if (b.uncertainty * 2 >= b.high - b.low) throw invalid('uncertainty', 'uncertainty-band', 'The uncertainty leaves no room in the band');
    const channels = [...new Set(b.channels.map((c) => c.trim()).filter(Boolean))];
    if (!channels.length) throw invalid('channels', 'required', 'Name the channels of the sensor map');
    const code = b.code.trim().toUpperCase();
    const last = await db.selectFrom('site_bond_methods').select((eb) => eb.fn.max('revision').as('m')).where('project_id', '=', toBin(projectId)).where('code', '=', code).executeTakeFirst() as Row | undefined;
    const revision = Number(last?.m ?? 0) + 1;
    const id = uuidv7();
    await db.insertInto('site_bond_methods').values({ id: toBin(id), project_id: toBin(projectId), code, revision, series: b.series.trim().toUpperCase(), kit_code: b.kitCode.trim().toUpperCase(), window_min: String(b.windowMin), low_c: String(b.low), high_c: String(b.high), hold_min: b.holdMin, max_gap_min: String(b.maxGapMin), uncertainty_c: String(b.uncertainty), channels: JSON.stringify(channels), source: b.source.trim(), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.bond-method.saved', objectModule: 'site', objectType: 'bond-method', objectId: id, projectId: p.id, changes: { code, revision, series: b.series, kitCode: b.kitCode, windowMin: b.windowMin, low: b.low, high: b.high, holdMin: b.holdMin, source: b.source } });
    return { id, revision };
  }

  /* ---------------------------------------------------------------- the joints and their attempts */
  async importJoints(ctx: RequestContext, projectId: string, b: { rows: BondJointIn[] }) {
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
    const have = new Map((await db.selectFrom('site_bond_joints').select(['id', 'joint_ref']).where('project_id', '=', toBin(projectId)).execute() as Row[]).map((j) => [j.joint_ref as string, j]));
    for (const [i, r] of b.rows.entries()) {
      const vals = { line: r.line.trim(), drawing_ref: r.drawing?.trim() || null, size: String(r.size), series: r.series.trim().toUpperCase(), updated_by: toBin(me) };
      const h = have.get(refs[i]!);
      if (h) await db.updateTable('site_bond_joints').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', h.id).execute();
      else await db.insertInto('site_bond_joints').values({ id: toBin(uuidv7()), project_id: toBin(projectId), joint_ref: refs[i]!, ...vals, created_by: toBin(me) }).execute();
    }
    await this.audit.record(db, ctx, { action: 'site.bond-joints.imported', objectModule: 'site', objectType: 'project', objectId: projectId, projectId: p.id, changes: { rows: b.rows.length } });
    return { count: b.rows.length };
  }

  async joints(ctx: RequestContext, projectId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const me = ctx.actor.kind === 'user' ? ctx.actor.userId : null;
    const joints = await db.selectFrom('site_bond_joints').selectAll().where('project_id', '=', toBin(projectId)).orderBy('joint_ref').limit(5000).execute() as Row[];
    const atts = await db.selectFrom('site_bond_attempts').selectAll().where('project_id', '=', toBin(projectId)).orderBy('seq').execute() as Row[];
    const methods = new Map((await db.selectFrom('site_bond_methods').selectAll().where('project_id', '=', toBin(projectId)).execute() as Row[]).map((r) => [fromBin(r.id), this.methodView(r)]));
    return {
      methods: await this.methods(ctx, projectId),
      can: { plan: await can('plan'), report: await can('report') },
      accepted: acceptedJoints(atts.map((a) => ({ joint: fromBin(a.joint_id), accepted: a.state === 'accepted' }))),
      items: joints.map((j) => ({
        id: fromBin(j.id), ref: j.joint_ref as string, line: j.line as string, drawing: (j.drawing_ref ?? null) as string | null, size: n(j.size), series: j.series as string,
        attempts: atts.filter((a) => fromBin(a.joint_id) === fromBin(j.id)).map((a) => ({
          id: fromBin(a.id), seq: Number(a.seq), method: methods.get(fromBin(a.method_id)) ?? null, kitLot: a.kit_lot as string, kitExpires: day(a.kit_expires), fitterRef: a.fitter_ref as string, qualRef: a.qual_ref as string,
          mixedAt: a.mixed_at as string, appliedAt: a.applied_at as string, window: json<{ verdict: string; minutes: number | null }>(a.mix_window, { verdict: 'invalid', minutes: null }), env: json(a.env, null),
          hash: (a.cure_hash ?? null) as string | null, cure: json<PwhtReview | null>(a.cure_result, null), issues: json<string[]>(a.issues, []), state: a.state as string,
          recordedOn: day(a.recorded_on), mine: me !== null && fromBin(a.recorded_by) === me, reviewedOn: day(a.reviewed_on), note: (a.note ?? null) as string | null,
        })),
      })),
    };
  }

  async recordAttempt(ctx: RequestContext, jointId: string, b: BondAttemptIn) {
    const db = this.db(ctx);
    const j = await db.selectFrom('site_bond_joints').selectAll().where('id', '=', toBin(jointId)).executeTakeFirst() as Row | undefined;
    if (!j) throw new ProblemException(404, 'not-found', 'Not found');
    const { p, can } = await this.rightAt(ctx, fromBin(j.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    const mr = await db.selectFrom('site_bond_methods').selectAll().where('id', '=', toBin(b.methodId)).where('project_id', '=', j.project_id).executeTakeFirst() as Row | undefined;
    if (!mr) throw invalid('methodId', 'procedure-unknown', 'Choose an adopted method of the project');
    const m = this.methodView(mr);
    const atts = await db.selectFrom('site_bond_attempts').select(['id', 'seq', 'state', 'cure_hash', 'issues']).where('joint_id', '=', j.id).execute() as Row[];
    const text = b.trace?.trim() ? b.trace : null;
    const hash = text ? createHash('sha256').update(text, 'utf8').digest('hex') : null;
    const same = hash ? atts.find((a) => a.cure_hash === hash) : undefined;
    if (same) return { id: fromBin(same.id), seq: Number(same.seq), issues: json<string[]>(same.issues, []), same: true };
    if (atts.some((a) => a.state === 'accepted')) throw conflict('joint', 'joint-accepted', 'The joint is accepted');
    if (atts.some((a) => a.state === 'recorded')) throw conflict('joint', 'cycle-open', 'The last attempt is not reviewed yet');
    const win = mixWindow(b.mixedAt, b.appliedAt, m.windowMin);
    const useDay = win.verdict === 'invalid' ? await this.today(db, p.legalEntityId) : new Date(Date.parse(b.appliedAt)).toISOString().slice(0, 10);
    const issues: string[] = [];
    if (m.series !== (j.series as string)) issues.push('method-series');
    issues.push(...kitIssues({ series: b.kitSeries, kitCode: b.kitCode, expiresOn: b.kitExpires ?? null }, m, useDay).map((x) => `kit-${x}`));
    if (win.verdict !== 'within') issues.push(`window-${win.verdict}`);
    let cure: PwhtReview | null = null; let samples: unknown = null;
    if (text) {
      const t = parseTrace(text, b.unit ?? 'C');
      if (!t.samples.length) throw invalid('trace', 'trace-empty', 'The record has no reading');
      const bad = t.faults.filter((f) => f.fault !== 'conflict');
      if (bad.length) throw new ProblemException(422, 'trace-lines', 'Some lines cannot be read', {}, bad.slice(0, 20).map((f) => ({ path: `trace.${f.line}`, message: f.fault })));
      cure = reviewTrace(t, { low: m.low, high: m.high, holdMin: m.holdMin, maxGapMin: m.maxGapMin, uncertainty: m.uncertainty, channels: m.channels });
      samples = { start: t.start, duplicates: t.duplicates, rows: t.samples };
      if (cure.verdict !== 'accepted') issues.push(`cure-${cure.verdict}`);
    } else issues.push('cure-missing');
    const today = await this.today(db, p.legalEntityId);
    const id = uuidv7();
    const seq = atts.reduce((x, a) => Math.max(x, Number(a.seq)), 0) + 1;
    await db.insertInto('site_bond_attempts').values({ id: toBin(id), project_id: j.project_id, joint_id: j.id, seq, method_id: mr.id, kit_lot: b.kitLot.trim(), kit_series: b.kitSeries.trim().toUpperCase(), kit_code: b.kitCode.trim().toUpperCase(), kit_expires: b.kitExpires ?? null, fitter_ref: b.fitterRef.trim(), qual_ref: b.qualRef.trim(), mixed_at: b.mixedAt.trim(), applied_at: b.appliedAt.trim(), mix_window: JSON.stringify(win), env: b.env ? JSON.stringify(b.env) : null, cure_hash: hash, cure_samples: samples === null ? null : JSON.stringify(samples), cure_result: cure === null ? null : JSON.stringify(cure), issues: JSON.stringify(issues), state: 'recorded', recorded_by: toBin(me), recorded_on: today, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.bond-joint.attempt', objectModule: 'site', objectType: 'bond-joint', objectId: jointId, projectId: p.id, changes: { ref: j.joint_ref, seq, method: `${m.code} r${m.revision}`, kitLot: b.kitLot, fitter: b.fitterRef, window: win, hash, issues } });
    return { id, seq, issues, window: win, cure, same: false };
  }

  async reviewAttempt(ctx: RequestContext, attemptId: string, b: { accept: boolean; note?: string | null }) {
    const db = this.db(ctx);
    const a = await db.selectFrom('site_bond_attempts').selectAll().where('id', '=', toBin(attemptId)).executeTakeFirst() as Row | undefined;
    if (!a) throw new ProblemException(404, 'not-found', 'Not found');
    const j = await db.selectFrom('site_bond_joints').selectAll().where('id', '=', a.joint_id).executeTakeFirst() as Row;
    const { p, can } = await this.rightAt(ctx, fromBin(j.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (a.state !== 'recorded') throw conflict('attempt', 'cycle-reviewed', 'Already reviewed');
    if (fromBin(a.recorded_by) === me) throw denied('Reviewed by someone other than who recorded it');
    const note = b.note?.trim() || null;
    const issues = json<string[]>(a.issues, []);
    if (b.accept && issues.length) throw new ProblemException(409, 'attempt-issues', 'The attempt has open issues', {}, issues.map((x) => ({ path: 'issues', message: x })));
    if (!b.accept && !note) throw invalid('note', 'note-required', 'Say why it is rejected');
    const today = await this.today(db, p.legalEntityId);
    await db.updateTable('site_bond_attempts').set((eb) => ({ state: b.accept ? 'accepted' : 'rejected', reviewed_by: toBin(me), reviewed_on: today, note, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', a.id).where('state', '=', 'recorded').execute();
    await this.audit.record(db, ctx, { action: b.accept ? 'site.bond-joint.accepted' : 'site.bond-joint.rejected', objectModule: 'site', objectType: 'bond-joint', objectId: fromBin(j.id), projectId: p.id, changes: { ref: j.joint_ref, seq: Number(a.seq), note } });
    return { state: b.accept ? 'accepted' : 'rejected', ncr: b.accept ? null : { source: 'site' as const, severity: 'major' as const, title: `Bonded joint rejected: ${j.joint_ref as string} (attempt ${Number(a.seq)})` } };
  }
}
