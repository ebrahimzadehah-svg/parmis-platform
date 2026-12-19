/* Work fronts WF-4a (docs/research/rnd/WORK-FRONTS-WF4.md §1-3): piping. The classes of the project's lines (the
   processes of the welding procedure, material group; project data with its source), the lines, the weld list of a
   work measured by tag (checked row by row, kept as revisions; a welded weld whose size or material changed is red),
   the welders and their qualifications, and the record of a weld: never twice, with processes of its class's
   procedure, each by a welder qualified that day for its process, material and size whose continuity has not lapsed
   (the last weld comes from the records, never typed). The weld part of the work is ticked in the daily report only for
   a weld so recorded. Rules: @pax/domain pipe-welding.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { createHash } from 'node:crypto';
import { traceCoverage, checkWeldList, hardnessVerdict, parseTrace, pwhtRequirement, reviewTrace, type PwhtReview, diameterInches, diffWelds, localDay, ndtSelect, ndtCoverage, packRelease, arcEnergy, firstPassYield, packReadiness, pressureVerdict, qualCheck, repairRate, type NdtRecord, type WelderFacts, type WeldRow } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { UnitsService, type TraceEnd } from '../../inventory/public-api';
import { FlangesService } from './flanges.service';
import { SiteService } from './site.service';

type Row = Record<string, any>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (path: string, code: string, m: string) => new ProblemException(422, code, m, {}, [{ path, message: code }]);
const P = { view: 'site.workfront.view', plan: 'site.workfront.plan', report: 'site.report.create' } as const;
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export interface WeldRowIn { tag: string; line: string; spool?: string | null; type: string; size: number; schedule?: string | null; material: string; field?: boolean; pwht?: boolean; thickness?: number | null }
export interface ClassIn { code: string; processes: string[]; material: string; ndtBw?: number | null; ndtOther?: number | null; ndtMethod?: string | null; testBar?: number | null; holdMin?: number | null; pwhtMm?: number | null; hardnessMax?: number | null; hardnessScale?: string | null; source?: string | null }
export interface QualIn { process: string; material: string; sizeMin: number; sizeMax: number; testedOn: string; certRef?: string | null; suspended?: boolean }

@Injectable()
export class WeldingService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(FlangesService) private readonly flanges: FlangesService,
    @Inject(UnitsService) private readonly units: UnitsService,
  ) {
    site.reportGates.push((db, projectId, reportId) => this.gate(db, projectId, reportId), (db, projectId, reportId) => this.testGate(db, projectId, reportId));
  }
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw denied('Welds are recorded by people'); return ctx.actor.userId; }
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
  private async tagged(db: Kysely<any>, projectId: string, workItemId: string) {
    const m = await this.site.measureOf(db, projectId, workItemId);
    if (!m || m.trackedBy === 'quantity' || m.trackedBy === 'location') throw invalid('workItemId', 'not-tagged', 'The welds go on a work measured by tag');
    return m;
  }

  /* ---------------------------------------------------------------- the project's classes, lines, welders */
  async setup(ctx: RequestContext, projectId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const classes = await db.selectFrom('site_pipe_classes').selectAll().where('project_id', '=', toBin(projectId)).orderBy('code').execute() as Row[];
    const lines = await db.selectFrom('site_pipe_lines').selectAll().where('project_id', '=', toBin(projectId)).orderBy('line').limit(5000).execute() as Row[];
    const code = new Map(classes.map((c) => [fromBin(c.id), c.code as string]));
    return {
      classes: classes.map((c) => ({ id: fromBin(c.id), code: c.code as string, processes: json<string[]>(c.processes, []), material: c.material as string, ndtBw: c.ndt_bw === null ? null : n(c.ndt_bw), ndtOther: c.ndt_other === null ? null : n(c.ndt_other), ndtMethod: (c.ndt_method ?? null) as string | null, testBar: c.test_bar === null ? null : n(c.test_bar), holdMin: c.hold_min === null ? null : Number(c.hold_min), pwhtMm: c.pwht_mm === null ? null : n(c.pwht_mm), hardnessMax: c.hardness_max === null || c.hardness_max === undefined ? null : n(c.hardness_max), hardnessScale: (c.hardness_scale ?? null) as string | null, source: (c.source ?? null) as string | null })),
      lines: lines.map((l) => ({ line: l.line as string, classCode: code.get(fromBin(l.class_id)) ?? null, system: (l.system_ref ?? null) as string | null })),
      welders: await this.welderViews(db, projectId, await this.today(db, (await this.company.getProject(ctx, projectId)).legalEntityId)),
      can: { plan: await can('plan'), report: await can('report') },
    };
  }
  async saveClass(ctx: RequestContext, projectId: string, b: ClassIn) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const procs = [...new Set(b.processes.map((x) => x.trim().toUpperCase()).filter(Boolean))];
    if (!procs.length) throw invalid('processes', 'required', 'Name the processes of the welding procedure');
    const vals = { processes: JSON.stringify(procs), material: b.material.trim().toUpperCase(), ndt_bw: b.ndtBw ?? null, ndt_other: b.ndtOther ?? null, ndt_method: b.ndtMethod?.trim().toUpperCase() || null, test_bar: b.testBar ?? null, hold_min: b.holdMin ?? null, pwht_mm: b.pwhtMm ?? null, hardness_max: b.hardnessMax ?? null, hardness_scale: b.hardnessScale?.trim().toUpperCase() || null, source: b.source?.trim() || null, updated_by: toBin(me) };
    const code = b.code.trim().toUpperCase();
    const have = await db.selectFrom('site_pipe_classes').select('id').where('project_id', '=', toBin(projectId)).where('code', '=', code).executeTakeFirst() as Row | undefined;
    const id = have ? fromBin(have.id) : uuidv7();
    if (have) await db.updateTable('site_pipe_classes').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
    else await db.insertInto('site_pipe_classes').values({ id: toBin(id), project_id: toBin(projectId), code, ...vals, created_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.pipe-class.saved', objectModule: 'site', objectType: 'pipe-class', objectId: id, projectId: p.id, changes: { code, processes: procs, material: vals.material, ndtBw: vals.ndt_bw, testBar: vals.test_bar, source: vals.source } });
    return { id };
  }
  async saveLines(ctx: RequestContext, projectId: string, b: { rows: { line: string; classCode: string; system?: string | null }[] }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const classes = new Map((await db.selectFrom('site_pipe_classes').select(['id', 'code']).where('project_id', '=', toBin(projectId)).execute() as Row[]).map((c) => [c.code as string, c.id as Buffer]));
    const bad = b.rows.map((r, i) => ({ i, r })).filter(({ r }) => !classes.has(r.classCode.trim().toUpperCase()));
    if (bad.length) throw new ProblemException(422, 'unknown-class', `${bad.length} line(s) name a class the project does not have`, {}, bad.slice(0, 50).map(({ i, r }) => ({ path: `rows.${i}.classCode`, message: r.classCode })));
    await db.transaction().execute(async (trx) => {
      for (const r of b.rows) {
        const line = r.line.trim();
        const vals = { class_id: classes.get(r.classCode.trim().toUpperCase())!, system_ref: r.system?.trim() || null, updated_by: toBin(me) };
        const u = await trx.updateTable('site_pipe_lines').set(vals).where('project_id', '=', toBin(projectId)).where('line', '=', line).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) await trx.insertInto('site_pipe_lines').values({ id: toBin(uuidv7()), project_id: toBin(projectId), line, ...vals, created_by: toBin(me) }).execute();
      }
    });
    await this.audit.record(db, ctx, { action: 'site.pipe-lines.saved', objectModule: 'site', objectType: 'project', objectId: p.id, projectId: p.id, changes: { lines: b.rows.length } });
    return { lines: b.rows.length };
  }
  async saveSettings(ctx: RequestContext, projectId: string, b: { workItemId: string; weldComponentId: string | null; testComponentId?: string | null; continuityMonths: number; ndtExtra?: number; ndtEscalate?: boolean; repairLimit?: number }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const m = await this.tagged(db, projectId, b.workItemId);
    if (b.weldComponentId && !m.components.some((c) => c.id === b.weldComponentId)) throw invalid('weldComponentId', 'unknown-component', 'Not a part of this work');
    if (b.testComponentId && !m.components.some((c) => c.id === b.testComponentId)) throw invalid('testComponentId', 'unknown-component', 'Not a part of this work');
    const vals = { weld_component_id: b.weldComponentId ? toBin(b.weldComponentId) : null, ...(b.testComponentId !== undefined ? { test_component_id: b.testComponentId ? toBin(b.testComponentId) : null } : {}), continuity_months: b.continuityMonths, ...(b.ndtExtra !== undefined ? { ndt_extra: b.ndtExtra } : {}), ...(b.ndtEscalate !== undefined ? { ndt_escalate: b.ndtEscalate } : {}), ...(b.repairLimit !== undefined ? { repair_limit: String(b.repairLimit) } : {}), updated_by: toBin(me) };
    const have = await db.selectFrom('site_weld_settings').select('id').where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).executeTakeFirst() as Row | undefined;
    const id = have ? fromBin(have.id) : uuidv7();
    if (have) await db.updateTable('site_weld_settings').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
    else await db.insertInto('site_weld_settings').values({ id: toBin(id), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), ...vals, created_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.weld.settings', objectModule: 'site', objectType: 'weld-settings', objectId: id, projectId: p.id, changes: { weldComponentId: b.weldComponentId, continuityMonths: b.continuityMonths } });
  }
  private async settingsOf(db: Kysely<any>, projectId: string, workItemId: string) {
    const r = await db.selectFrom('site_weld_settings').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).executeTakeFirst() as Row | undefined;
    return { weldComponentId: r?.weld_component_id ? fromBin(r.weld_component_id) : null, testComponentId: r?.test_component_id ? fromBin(r.test_component_id) : null, continuityMonths: r ? Number(r.continuity_months) : 6,
      ndt: { extra: r ? Number(r.ndt_extra) : 2, escalateAll: r ? Boolean(r.ndt_escalate) : true }, repairLimit: r ? n(r.repair_limit) : 5 };
  }

  /* ---------------------------------------------------------------- welders and their qualifications */
  async saveWelder(ctx: RequestContext, projectId: string, b: { stamp: string; name: string; active?: boolean }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const stamp = b.stamp.trim().toUpperCase();
    const have = await db.selectFrom('site_welders').select('id').where('project_id', '=', toBin(projectId)).where('stamp', '=', stamp).executeTakeFirst() as Row | undefined;
    const id = have ? fromBin(have.id) : uuidv7();
    if (have) await db.updateTable('site_welders').set((eb) => ({ name: b.name.trim(), active: b.active !== false, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
    else await db.insertInto('site_welders').values({ id: toBin(id), project_id: toBin(projectId), stamp, name: b.name.trim(), active: b.active !== false, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.welder.saved', objectModule: 'site', objectType: 'welder', objectId: id, projectId: p.id, changes: { stamp, active: b.active !== false } });
    return { id };
  }
  async saveQual(ctx: RequestContext, welderId: string, b: QualIn & { id?: string | null }) {
    const db = this.db(ctx);
    const w = await db.selectFrom('site_welders').selectAll().where('id', '=', toBin(welderId)).executeTakeFirst() as Row | undefined;
    if (!w) throw new ProblemException(404, 'not-found', 'Not found');
    const { p } = await this.rightAt(ctx, fromBin(w.project_id), 'plan');
    const me = this.me(ctx);
    if (!(b.sizeMax >= b.sizeMin)) throw invalid('sizeMax', 'range', 'The largest size is at least the smallest');
    const vals = { process: b.process.trim().toUpperCase(), material: b.material.trim().toUpperCase(), size_min: String(b.sizeMin), size_max: String(b.sizeMax), tested_on: b.testedOn, cert_ref: b.certRef?.trim() || null, suspended: !!b.suspended, updated_by: toBin(me) };
    const id = b.id ?? uuidv7();
    if (b.id) { const u = await db.updateTable('site_welder_quals').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', toBin(b.id)).where('welder_id', '=', w.id).executeTakeFirst(); if (!Number(u.numUpdatedRows)) throw new ProblemException(404, 'not-found', 'Not found'); }
    else await db.insertInto('site_welder_quals').values({ id: toBin(id), welder_id: w.id, ...vals, created_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.welder.qualification', objectModule: 'site', objectType: 'welder', objectId: welderId, projectId: p.id, changes: { process: vals.process, material: vals.material, sizeMin: b.sizeMin, sizeMax: b.sizeMax, testedOn: b.testedOn, suspended: vals.suspended } });
    return { id };
  }
  /* the facts of the project's welders: their qualifications and the last weld per process (from the records only) */
  private async welderFacts(db: Kysely<any>, projectId: string, before?: string): Promise<Map<string, WelderFacts & { id: string; name: string; quals: (WelderFacts['quals'][number] & { id: string; certRef: string | null })[] }>> {
    const ws = await db.selectFrom('site_welders').selectAll().where('project_id', '=', toBin(projectId)).execute() as Row[];
    const qs = ws.length ? await db.selectFrom('site_welder_quals').selectAll().where('welder_id', 'in', ws.map((w) => w.id)).execute() as Row[] : [];
    let wq = db.selectFrom('site_welds').select(['welded_on', 'welders']).where('project_id', '=', toBin(projectId)).where('state', '=', 'welded').where('active', '=', true);
    if (before) wq = wq.where('welded_on', '<=', before);
    const done = await wq.limit(100_000).execute() as Row[];
    const last = new Map<string, Record<string, string>>();
    for (const d of done) for (const x of json<{ stamp: string; process: string }[]>(d.welders, [])) {
      const m = last.get(x.stamp) ?? {}; const on = day(d.welded_on)!;
      if (!m[x.process] || m[x.process]! < on) m[x.process] = on;
      last.set(x.stamp, m);
    }
    return new Map(ws.map((w) => [w.stamp as string, { id: fromBin(w.id), stamp: w.stamp as string, name: w.name as string, active: Boolean(w.active), lastWeld: last.get(w.stamp as string) ?? {},
      quals: qs.filter((q) => fromBin(q.welder_id) === fromBin(w.id)).map((q) => ({ id: fromBin(q.id), process: q.process as string, material: q.material as string, sizeMin: n(q.size_min), sizeMax: n(q.size_max), testedOn: day(q.tested_on)!, suspended: Boolean(q.suspended), certRef: (q.cert_ref ?? null) as string | null })) }]));
  }
  private async welderViews(db: Kysely<any>, projectId: string, today: string) {
    const f = await this.welderFacts(db, projectId);
    return [...f.values()].sort((a, b) => a.stamp.localeCompare(b.stamp)).map((w) => ({ ...w,
      /* each qualification's standing today, by the same rule as a record (6 months by default) */
      quals: w.quals.map((q) => ({ ...q, today: qualCheck(w, { process: q.process, material: q.material, size: q.sizeMin, on: today }) })) }));
  }

  /* ---------------------------------------------------------------- §2 the weld list */
  async importWelds(ctx: RequestContext, projectId: string, b: { workItemId: string; docRef?: string | null; rows: WeldRowIn[] }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    await this.tagged(db, projectId, b.workItemId);
    const rows: WeldRow[] = b.rows.map((r, i) => ({ row: i + 2, tag: r.tag.trim(), line: r.line.trim(), spool: r.spool?.trim() || null, type: r.type.trim().toUpperCase(), size: r.size, schedule: r.schedule?.trim() || null, material: r.material.trim().toUpperCase(), field: !!r.field, pwht: !!r.pwht }));
    const thick = new Map(b.rows.map((r) => [r.tag.trim(), r.thickness ?? null]));
    const lines = new Set((await db.selectFrom('site_pipe_lines').select('line').where('project_id', '=', toBin(projectId)).execute() as Row[]).map((l) => l.line as string));
    const spools = new Set((await db.selectFrom('site_tags').select('tag').where('project_id', '=', toBin(projectId)).where('state', '!=', 'void').execute() as Row[]).map((t) => t.tag as string));
    const issues = checkWeldList(rows, { lines, spools });
    const errors = issues.filter((x) => x.level === 'error');
    if (errors.length) throw new ProblemException(422, 'weld-list-errors', `${errors.length} row(s) need attention`, {}, errors.slice(0, 200).map((e) => ({ path: `row.${e.row}.${e.field}`, message: `${e.tag}:${e.code}` })));
    const before = await db.selectFrom('site_welds').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).where('active', '=', true).execute() as Row[];
    const diff = diffWelds(before.map((w) => ({ tag: w.tag as string, size: n(w.size), material: w.material as string, welded: w.state !== 'planned' })), rows);
    return db.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('site_weld_revisions').select((eb) => eb.fn.max('revision').as('r')).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).executeTakeFirst() as Row | undefined;
      const revision = Number(last?.r ?? 0) + 1;
      const have = new Map((await trx.selectFrom('site_tags').select(['id', 'tag', 'work_item_id']).where('project_id', '=', toBin(projectId)).where('tag', 'in', rows.map((r) => r.tag)).execute() as Row[]).map((t) => [t.tag as string, t]));
      const clash = [...have.values()].filter((t) => fromBin(t.work_item_id) !== b.workItemId.toLowerCase()).map((t) => t.tag as string);
      if (clash.length) throw new ProblemException(409, 'tag-taken', `${clash.length} tag(s) belong to another work`, {}, clash.slice(0, 50).map((t) => ({ path: 'tags', message: t })));
      const red = new Set(diff.changed.filter((c) => c.red).map((c) => c.tag));
      for (const r of rows) {
        let tagId = have.get(r.tag)?.id as Buffer | undefined;
        if (!tagId) { tagId = toBin(uuidv7()); await trx.insertInto('site_tags').values({ id: tagId, project_id: toBin(projectId), work_item_id: toBin(b.workItemId), tag: r.tag, tag_type: 'weld', location_id: null, doc_ref: b.docRef?.trim() || null, state: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute(); }
        const vals = { line: r.line, spool: r.spool, weld_type: r.type, size: String(r.size), schedule: r.schedule, material: r.material, field: !!r.field, pwht: !!r.pwht, thickness_mm: thick.get(r.tag) === null || thick.get(r.tag) === undefined ? null : String(thick.get(r.tag)), revision, active: true, red: red.has(r.tag), updated_by: toBin(me) };
        const u = await trx.updateTable('site_welds').set(vals).where('tag_id', '=', tagId).executeTakeFirst();
        if (!Number(u.numUpdatedRows)) await trx.insertInto('site_welds').values({ id: toBin(uuidv7()), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), tag_id: tagId, tag: r.tag, ...vals, state: 'planned', created_by: toBin(me) }).execute();
      }
      for (const x of diff.removed) await trx.updateTable('site_welds').set({ active: false, red: x.welded, revision, updated_by: toBin(me) }).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).where('tag', '=', x.tag).execute();
      const warnings = issues.filter((x) => x.level === 'warning');
      await trx.insertInto('site_weld_revisions').values({ id: toBin(uuidv7()), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), revision, doc_ref: b.docRef?.trim() || null, rows_count: rows.length, diff: JSON.stringify(diff), warnings: JSON.stringify(warnings), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'site.welds.imported', objectModule: 'site', objectType: 'work-item', objectId: b.workItemId, projectId: p.id, changes: { revision, rows: rows.length, added: diff.added.length, removed: diff.removed.length, changed: diff.changed.length, red: red.size } });
      return { revision, diff, warnings };
    });
  }
  /* AUD-RD #29 (D3): each weld's heat-treatment need from the engineer's decision, its flag, or its thickness against
     its line class's threshold (unknown thickness under a threshold: the engineer decides) */
  private async needs(db: Kysely<any>, projectId: Buffer, welds: Row[]) {
    const lines = [...new Set(welds.map((w) => w.line as string))];
    const cls = lines.length ? await db.selectFrom('site_pipe_lines as l').innerJoin('site_pipe_classes as c', 'c.id', 'l.class_id').select(['l.line', 'c.pwht_mm', 'c.hardness_max', 'c.hardness_scale']).where('l.project_id', '=', projectId).where('l.line', 'in', lines).execute() as Row[] : [];
    const byLine = new Map(cls.map((c) => [c.line as string, c]));
    return new Map(welds.map((w) => {
      const c = byLine.get(w.line as string);
      const r = pwhtRequirement({ decision: (w.pwht_decision ?? null) as 'required' | 'exempt' | null, flag: Boolean(w.pwht), thicknessMm: w.thickness_mm === null || w.thickness_mm === undefined ? null : n(w.thickness_mm), classFromMm: c?.pwht_mm === null || c?.pwht_mm === undefined ? null : n(c.pwht_mm) });
      return [fromBin(w.id), { ...r, hardnessMax: c?.hardness_max === null || c?.hardness_max === undefined ? null : n(c.hardness_max), hardnessScale: (c?.hardness_scale ?? null) as string | null }];
    }));
  }

  async welds(ctx: RequestContext, projectId: string, workItemId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const rows = await db.selectFrom('site_welds').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('tag').limit(20_000).execute() as Row[];
    const revs = await db.selectFrom('site_weld_revisions').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('revision', 'desc').limit(50).execute() as Row[];
    const live = rows.filter((w) => w.active);
    const need = await this.needs(db, toBin(projectId), rows);
    const tr = await this.units.traceOf(db, rows.flatMap((w) => [w.end1_unit_id, w.end2_unit_id]).filter(Boolean).map((b) => fromBin(b as Buffer)));
    const endOf = (b: unknown) => { const t = b ? tr.get(fromBin(b as Buffer)) : undefined; return t ? { serial: t.serial, quality: t.quality, heat: t.heat, certified: t.certified } : null; };
    return {
      items: rows.map((w) => ({ id: fromBin(w.id), tag: w.tag as string, line: w.line as string, spool: (w.spool ?? null) as string | null, type: w.weld_type as string, size: n(w.size), schedule: (w.schedule ?? null) as string | null, material: w.material as string, field: Boolean(w.field), pwht: Boolean(w.pwht),
        revision: Number(w.revision), active: Boolean(w.active), red: Boolean(w.red), state: w.state as string, weldedOn: day(w.welded_on), repairs: Number(w.repairs ?? 0), pwhtOn: day(w.pwht_on), thickness: w.thickness_mm === null || w.thickness_mm === undefined ? null : n(w.thickness_mm), pwhtNeed: need.get(fromBin(w.id))!.need, pwhtBasis: need.get(fromBin(w.id))!.basis, pwhtDecision: (w.pwht_decision ?? null) as string | null, pwhtDecisionNote: (w.pwht_decision_note ?? null) as string | null, welders: json<{ stamp: string; process: string }[]>(w.welders, []), ends: [endOf(w.end1_unit_id), endOf(w.end2_unit_id)] })),
      revisions: revs.map((r) => ({ revision: Number(r.revision), docRef: (r.doc_ref ?? null) as string | null, rows: Number(r.rows_count), diff: json(r.diff, null), warnings: json<unknown[]>(r.warnings, []) })),
      di: diameterInches(live.map((w) => ({ size: n(w.size), done: w.state !== 'planned' }))),
      settings: await this.settingsOf(db, projectId, workItemId),
      can: { plan: await can('plan'), report: await can('report') },
    };
  }

  /* ---------------------------------------------------------------- §3 a weld recorded (E16-E18) */
  async recordWeld(ctx: RequestContext, weldId: string, b: { on?: string | null; welders: { stamp: string; process: string; lot?: string | null; readings?: { volts: number; amps: number; lengthMm: number; seconds: number } | null }[] }) {
    const db = this.db(ctx);
    const w = await db.selectFrom('site_welds').selectAll().where('id', '=', toBin(weldId)).executeTakeFirst() as Row | undefined;
    if (!w || !w.active) throw new ProblemException(404, 'not-found', 'Not found');
    const projectId = fromBin(w.project_id);
    const { p, can } = await this.rightAt(ctx, projectId, 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    const today = await this.today(db, p.legalEntityId);
    const on = b.on || today;
    if (on > today) throw invalid('on', 'future', 'A weld is recorded on a day that has come');
    if (w.state !== 'planned') throw new ProblemException(409, 'already-welded', 'This weld is already recorded', {}, [{ path: 'weld', message: 'already-welded' }]);
    const cls = await db.selectFrom('site_pipe_lines as l').innerJoin('site_pipe_classes as c', 'c.id', 'l.class_id').select(['c.code', 'c.processes']).where('l.project_id', '=', w.project_id).where('l.line', '=', w.line).executeTakeFirst() as Row | undefined;
    const procs = json<string[]>(cls?.processes, []);
    /* AUD-RD #13: each welder's consumable lot and readings (volts, amps, length, time) are kept with the arc energy they give */
    const named = b.welders.map((x) => {
      const e = x.readings ? arcEnergy(x.readings) : null;
      return { stamp: x.stamp.trim().toUpperCase(), process: x.process.trim().toUpperCase(), ...(x.lot?.trim() ? { lot: x.lot.trim() } : {}), ...(x.readings ? { readings: x.readings, arcEnergy: e } : {}) };
    });
    if (named.some((x) => 'readings' in x && x.arcEnergy === null)) throw invalid('readings', 'readings', 'Volts, amps, length and time above zero');
    if (!named.length) throw invalid('welders', 'required', 'Name the welder and the process');
    const off = named.filter((x) => !procs.includes(x.process));
    if (off.length) throw new ProblemException(409, 'process-not-in-wps', `${off.map((x) => x.process).join(', ')} is not a process of class ${cls?.code ?? '?'}`, {}, off.map((x) => ({ path: `welders.${x.stamp}`, message: `process-not-in-wps:${x.process}` })));
    const facts = await this.welderFacts(db, projectId, on);
    const months = (await this.settingsOf(db, projectId, fromBin(w.work_item_id))).continuityMonths;
    const refused = named.map((x) => ({ ...x, issue: qualCheck(facts.get(x.stamp) ?? null, { process: x.process, material: w.material as string, size: n(w.size), on }, months) })).filter((x) => x.issue);
    if (refused.length) throw new ProblemException(409, 'welder-not-qualified', refused.map((x) => `${x.stamp}: ${x.issue}`).join('; '), {}, refused.map((x) => ({ path: `welders.${x.stamp}`, message: `${x.issue}:${x.process}` })));
    const u = await db.updateTable('site_welds').set((eb) => ({ state: 'welded', welded_on: on, welders: JSON.stringify(named), recorded_by: toBin(me), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', w.id).where('state', '=', 'planned').executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'already-welded', 'This weld is already recorded', {}, [{ path: 'weld', message: 'already-welded' }]);
    await this.audit.record(db, ctx, { action: 'site.weld.recorded', objectModule: 'site', objectType: 'weld', objectId: weldId, projectId: p.id, changes: { tag: w.tag, on, welders: named } });
    return { on, welders: named };
  }

  /* the daily report's gate: the weld part ticked only for welds recorded with a qualified welder */
  private async gate(db: Kysely<any>, _projectId: string, reportId: string): Promise<{ path: string; code: string }[]> {
    const lines = await db.selectFrom('site_report_quantities as q').innerJoin('site_weld_settings as s', (j) => j.onRef('s.work_item_id', '=', 'q.work_item_id').onRef('s.weld_component_id', '=', 'q.component_id'))
      .select(['q.tag_id']).where('q.report_id', '=', toBin(reportId)).where('q.tag_id', 'is not', null).execute() as Row[];
    if (!lines.length) return [];
    const welds = await db.selectFrom('site_welds').select(['tag', 'state']).where('tag_id', 'in', lines.map((l) => l.tag_id)).execute() as Row[];
    return welds.filter((x) => x.state === 'planned').map((x) => ({ path: `welds.${x.tag as string}`, code: 'weld-not-recorded' }));
  }
  /* WF-4c: the test part is ticked only for welds of a line whose pack passed its pressure test */
  private async testGate(db: Kysely<any>, _projectId: string, reportId: string): Promise<{ path: string; code: string }[]> {
    const lines = await db.selectFrom('site_report_quantities as q').innerJoin('site_weld_settings as s', (j) => j.onRef('s.work_item_id', '=', 'q.work_item_id').onRef('s.test_component_id', '=', 'q.component_id'))
      .select(['q.tag_id', 'q.project_id']).where('q.report_id', '=', toBin(reportId)).where('q.tag_id', 'is not', null).execute() as Row[];
    if (!lines.length) return [];
    const welds = await db.selectFrom('site_welds').select(['tag', 'line']).where('tag_id', 'in', lines.map((l) => l.tag_id)).execute() as Row[];
    const packs = await db.selectFrom('site_test_packs').select(['lines']).where('project_id', '=', lines[0]!.project_id).where('state', 'in', ['passed', 'released']).execute() as Row[];
    const tested = new Set(packs.flatMap((p) => json<string[]>(p.lines, [])));
    return welds.filter((w) => !tested.has(w.line as string)).map((w) => ({ path: `welds.${w.tag as string}`, code: 'pack-not-tested' }));
  }

  /* ---------------------------------------------------------------- §4 NDT (WF-4b, E19, E20) */
  /* the lots of a work: the welds recorded, by class, root welder and kind (butt welds, others), with the class's share */
  private async lots(db: Kysely<any>, projectId: string, workItemId: string) {
    const welds = await db.selectFrom('site_welds').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('active', '=', true).where('state', '!=', 'planned').execute() as Row[];
    const classes = await db.selectFrom('site_pipe_lines as l').innerJoin('site_pipe_classes as c', 'c.id', 'l.class_id').select(['l.line', 'c.code', 'c.ndt_bw', 'c.ndt_other', 'c.ndt_method']).where('l.project_id', '=', toBin(projectId)).execute() as Row[];
    const byLine = new Map(classes.map((c) => [c.line as string, c]));
    const lots = new Map<string, { lot: string; cls: string; stamp: string; kind: 'BW' | 'OT'; pct: number; method: string | null; welds: Row[] }>();
    for (const w of welds) {
      const c = byLine.get(w.line as string);
      const stamp = json<{ stamp: string }[]>(w.welders, [])[0]?.stamp;
      if (!c || !stamp) continue;
      const kind = w.weld_type === 'BW' ? 'BW' as const : 'OT' as const;
      const lot = `${c.code as string}|${stamp}|${kind}`;
      const x = lots.get(lot) ?? { lot, cls: c.code as string, stamp, kind, pct: n(kind === 'BW' ? c.ndt_bw : c.ndt_other), method: (c.ndt_method ?? null) as string | null, welds: [] };
      x.welds.push(w); lots.set(lot, x);
    }
    return lots;
  }
  /* the examinations of a work's lots (a lot is a class, welder and kind within one work) */
  private async records(db: Kysely<any>, projectId: string, lots: string[], workItemId: string) {
    if (!lots.length) return [] as Row[];
    return db.selectFrom('site_ndt as n').innerJoin('site_welds as w', 'w.id', 'n.weld_id').selectAll('n').where('n.project_id', '=', toBin(projectId)).where('w.work_item_id', '=', toBin(workItemId)).where('n.lot', 'in', lots).orderBy('n.created_at').execute() as Promise<Row[]>;
  }
  /* choose what the rules call for in each lot (random share, tracers, the whole lot) and keep it; returns what was added */
  private async selectIn(db: Kysely<any>, projectId: string, workItemId: string, me: string, only?: string) {
    const st = await this.settingsOf(db, projectId, workItemId);
    const lots = await this.lots(db, projectId, workItemId);
    const recs = await this.records(db, projectId, [...lots.keys()], workItemId);
    const added: { tag: string; reason: string; for?: string; lot: string }[] = [];
    for (const l of lots.values()) {
      if (only && l.lot !== only) continue;
      const mine: NdtRecord[] = recs.filter((r) => r.lot === l.lot && r.reason !== 'repair').map((r) => ({ tag: r.tag as string, reason: r.reason as NdtRecord['reason'], for: (r.for_tag ?? null) as string | null, result: (r.result ?? null) as NdtRecord['result'] }));
      const sel = ndtSelect(l.lot, l.pct, l.welds.map((w) => w.tag as string), mine, st.ndt);
      for (const p of sel.picks) {
        const w = l.welds.find((x) => x.tag === p.tag)!;
        await db.insertInto('site_ndt').values({ id: toBin(uuidv7()), project_id: toBin(projectId), weld_id: w.id, tag: p.tag, lot: l.lot, reason: p.reason, for_tag: p.for ?? null, method: l.method, result: null, created_by: toBin(me), updated_by: toBin(me) }).execute();
        added.push({ ...p, lot: l.lot });
      }
    }
    return added;
  }
  async ndt(ctx: RequestContext, projectId: string, workItemId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const st = await this.settingsOf(db, projectId, workItemId);
    const lots = await this.lots(db, projectId, workItemId);
    const recs = await this.records(db, projectId, [...lots.keys()], workItemId);
    const results = recs.filter((r) => r.result && r.reason !== 'repair').map((r) => ({ stamp: String(r.lot).split('|')[1]!, result: r.result as 'accept' | 'reject' }));
    return {
      lots: [...lots.values()].sort((a, b) => a.lot.localeCompare(b.lot)).map((l) => ({ lot: l.lot, cls: l.cls, stamp: l.stamp, kind: l.kind, pct: l.pct, eligible: l.welds.length,
        quota: l.pct > 0 && l.welds.length ? Math.max(1, Math.ceil(l.welds.length * l.pct / 100 - 1e-9)) : 0,
        /* AUD-RD #17: three coverage figures, and the follow-up a too-small lot cannot give (an exception for review) */
        cover: ndtCoverage(l.welds.length, recs.filter((r) => r.lot === l.lot).map((r) => ({ tag: r.tag as string, reason: r.reason as 'random', result: (r.result ?? null) as 'accept' | 'reject' | null }))),
        shortfall: ndtSelect(l.lot, l.pct, l.welds.map((w) => w.tag as string), recs.filter((r) => r.lot === l.lot && r.reason !== 'repair').map((r) => ({ tag: r.tag as string, reason: r.reason as 'random', for: (r.for_tag ?? null) as string | null, result: (r.result ?? null) as 'accept' | 'reject' | null })), st.ndt).shortfall,
        records: recs.filter((r) => r.lot === l.lot).map((r) => ({ id: fromBin(r.id), tag: r.tag as string, reason: r.reason as string, for: (r.for_tag ?? null) as string | null, result: (r.result ?? null) as string | null, reportRef: (r.report_ref ?? null) as string | null, testedOn: day(r.tested_on), replacedFrom: (r.replaced_from ?? null) as string | null, replaceReason: (r.replace_reason ?? null) as string | null })) })),
      repair: repairRate(results, st.repairLimit), rule: st.ndt, repairLimit: st.repairLimit,
      /* AUD-RD #13: first-pass yield by unique welds (their first examination) */
      firstPassYield: firstPassYield(recs.filter((r) => r.result && r.reason !== 'repair').map((r) => ({ tag: r.tag as string, result: r.result as 'accept' | 'reject' }))),
      can: { plan: await can('plan'), report: await can('report') },
    };
  }
  async select(ctx: RequestContext, projectId: string, workItemId: string) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const added = await db.transaction().execute((trx) => this.selectIn(trx, projectId, workItemId, me));
    await this.audit.record(db, ctx, { action: 'site.ndt.selected', objectModule: 'site', objectType: 'work-item', objectId: workItemId, projectId: p.id, changes: { added: added.length, tags: added.map((x) => `${x.tag}:${x.reason}`).slice(0, 200) } });
    return { added };
  }
  private async ndtRow(db: Kysely<any>, id: string) {
    const r = await db.selectFrom('site_ndt as n').innerJoin('site_welds as w', 'w.id', 'n.weld_id').select(['n.id', 'n.project_id', 'n.lot', 'n.tag', 'n.reason', 'n.result', 'n.version', 'w.id as weld_id', 'w.work_item_id', 'w.state']).where('n.id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!r) throw new ProblemException(404, 'not-found', 'Not found');
    return r;
  }
  /* a result (E20): a reject sends the weld to repair and calls, by itself, the tracers (or the whole lot) of the rule */
  async recordNdt(ctx: RequestContext, ndtId: string, b: { result: 'accept' | 'reject'; reportRef: string }) {
    const db = this.db(ctx);
    const r = await this.ndtRow(db, ndtId);
    const projectId = fromBin(r.project_id);
    const { p, can } = await this.rightAt(ctx, projectId, 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (r.result) throw new ProblemException(409, 'ndt-done', 'This examination already has its result', {}, [{ path: 'result', message: 'ndt-done' }]);
    if (r.reason === 'repair' ? false : r.state === 'repair') throw new ProblemException(409, 'ndt-done', 'This weld is under repair', {}, [{ path: 'result', message: 'repair' }]);
    const today = await this.today(db, p.legalEntityId);
    const out = await db.transaction().execute(async (trx) => {
      await trx.updateTable('site_ndt').set((eb) => ({ result: b.result, report_ref: b.reportRef.trim(), tested_on: today, tested_by: toBin(me), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      if (b.result === 'reject') await trx.updateTable('site_welds').set((eb) => ({ state: 'repair', repairs: eb('repairs', '+', 1), updated_by: toBin(me) })).where('id', '=', r.weld_id).execute();
      else if (r.reason === 'repair') await trx.updateTable('site_welds').set({ state: 'welded', updated_by: toBin(me) }).where('id', '=', r.weld_id).execute();
      /* a rejected repair is repaired again; a reject of a chosen weld calls the follow-up of the rule */
      const added = b.result === 'reject' && r.reason !== 'repair' ? await this.selectIn(trx, projectId, fromBin(r.work_item_id), me, r.lot as string) : [];
      return { added };
    });
    await this.audit.record(db, ctx, { action: 'site.ndt.result', objectModule: 'site', objectType: 'weld', objectId: fromBin(r.weld_id), projectId: p.id, changes: { tag: r.tag, reason: r.reason, result: b.result, report: b.reportRef, added: out.added.map((x) => `${x.tag}:${x.reason}`) } });
    return { result: b.result, added: out.added };
  }
  /* a repaired weld asks for its re-examination (the repair counts R1, R2 on the weld) */
  async repairDone(ctx: RequestContext, weldId: string) {
    const db = this.db(ctx);
    const w = await db.selectFrom('site_welds').selectAll().where('id', '=', toBin(weldId)).executeTakeFirst() as Row | undefined;
    if (!w) throw new ProblemException(404, 'not-found', 'Not found');
    const { p, can } = await this.rightAt(ctx, fromBin(w.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (w.state !== 'repair') throw new ProblemException(409, 'not-in-repair', 'This weld is not under repair', {}, [{ path: 'weld', message: 'not-in-repair' }]);
    const open = await db.selectFrom('site_ndt').select('id').where('weld_id', '=', w.id).where('reason', '=', 'repair').where('result', 'is', null).executeTakeFirst();
    if (open) throw new ProblemException(409, 'ndt-pending', 'The repair already waits for its examination', {}, [{ path: 'weld', message: 'ndt-pending' }]);
    const last = await db.selectFrom('site_ndt').select(['lot', 'method']).where('weld_id', '=', w.id).orderBy('created_at', 'desc').executeTakeFirst() as Row | undefined;
    const id = uuidv7();
    await db.insertInto('site_ndt').values({ id: toBin(id), project_id: w.project_id, weld_id: w.id, tag: w.tag, lot: last?.lot ?? '-', reason: 'repair', for_tag: `R${Number(w.repairs)}`, method: last?.method ?? null, result: null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.weld.repaired', objectModule: 'site', objectType: 'weld', objectId: weldId, projectId: p.id, changes: { tag: w.tag, repair: Number(w.repairs) } });
    return { id, repair: Number(w.repairs) };
  }
  /* E19: a weld chosen at random is replaced only by another of the same lot not yet chosen, with the reason, kept */
  async substitute(ctx: RequestContext, ndtId: string, b: { tag: string; reason: string }) {
    const db = this.db(ctx);
    const r = await this.ndtRow(db, ndtId);
    const projectId = fromBin(r.project_id);
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    if (r.result || r.reason !== 'random') throw new ProblemException(409, 'not-substitutable', 'Only a random choice not yet examined is replaced', {}, [{ path: 'ndt', message: 'not-substitutable' }]);
    if (b.reason.trim().length < 10) throw invalid('reason', 'required', 'Say why (at least 10 characters)');
    const lot = (await this.lots(db, projectId, fromBin(r.work_item_id))).get(r.lot as string);
    const chosen = new Set((await this.records(db, projectId, [r.lot as string], fromBin(r.work_item_id))).map((x) => x.tag as string));
    const w = lot?.welds.find((x) => x.tag === b.tag.trim());
    if (!w || chosen.has(w.tag as string)) throw new ProblemException(409, 'not-in-lot', 'Pick a weld of the same lot not yet chosen', {}, [{ path: 'tag', message: 'not-in-lot' }]);
    await db.updateTable('site_ndt').set((eb) => ({ weld_id: w.id, tag: w.tag, replaced_from: r.tag, replace_reason: b.reason.trim(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
    await this.audit.record(db, ctx, { action: 'site.ndt.substituted', objectModule: 'site', objectType: 'weld', objectId: fromBin(w.id), projectId: p.id, changes: { from: r.tag, to: w.tag, reason: b.reason.trim() } });
    return { tag: w.tag as string };
  }

  /* ---------------------------------------------------------------- §5 the pressure test packs (WF-4c, E21, E22) */
  private async packView(db: Kysely<any>, projectId: string, workItemId: string, p: Row) {
    const lines = json<string[]>(p.lines, []);
    const st = await this.settingsOf(db, projectId, workItemId);
    const welds = lines.length ? await db.selectFrom('site_welds').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('active', '=', true).where('line', 'in', lines).execute() as Row[] : [];
    const m = await this.site.measureOf(db, projectId, workItemId);
    const comps = (m?.components ?? []);
    /* the parts before the test part (all parts when none is set) are needed; done = sent or approved days */
    const testIdx = st.testComponentId ? comps.findIndex((c) => c.id === st.testComponentId) : -1;
    const needed = testIdx >= 0 ? comps.slice(0, testIdx) : comps;
    const done = new Map<string, Set<string>>();
    if (welds.length && needed.length) {
      const rows = await db.selectFrom('site_report_quantities').select(['component_id', 'tag_id']).distinct().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('tag_id', 'in', welds.map((w) => w.tag_id)).where('status', 'in', ['submitted', 'approved']).execute() as Row[];
      for (const r of rows) if (r.component_id) { const k = fromBin(r.tag_id); const x = done.get(k) ?? new Set<string>(); x.add(fromBin(r.component_id)); done.set(k, x); }
    }
    const open = welds.length ? new Set((await db.selectFrom('site_ndt').select('weld_id').where('weld_id', 'in', welds.map((w) => w.id)).where('result', 'is', null).execute() as Row[]).map((r) => fromBin(r.weld_id))) : new Set<string>();
    const need = await this.needs(db, toBin(projectId), welds);
    const rd = packReadiness(welds.map((w) => ({ tag: w.tag as string, state: w.state as 'planned' | 'welded' | 'repair', missing: needed.filter((c) => !done.get(fromBin(w.tag_id))?.has(c.id)).map((c) => c.code), ndtOpen: open.has(fromBin(w.id)), pwhtNeeded: need.get(fromBin(w.id))!.need === 'required', pwhtUndecided: need.get(fromBin(w.id))!.need === 'unknown', pwhtDone: !!w.pwht_on })), 0);
    const cls = lines.length ? await db.selectFrom('site_pipe_lines as l').innerJoin('site_pipe_classes as c', 'c.id', 'l.class_id').select(['c.test_bar', 'c.hold_min']).where('l.project_id', '=', toBin(projectId)).where('l.line', 'in', lines).execute() as Row[] : [];
    const bars = [...new Set(cls.map((c) => (c.test_bar === null ? null : n(c.test_bar))))];
    /* AUD-RD #24: every attempt kept; the temporary items to reinstate and their release */
    const attempts = await db.selectFrom('site_test_attempts').selectAll().where('pack_id', '=', p.id).orderBy('seq').execute() as Row[];
    const items = await db.selectFrom('site_test_pack_items').selectAll().where('pack_id', '=', p.id).orderBy('ref').execute() as Row[];
    const rel = packRelease(p.state === 'released' ? 'passed' : p.state as string, items.map((i) => ({ ref: i.ref as string, reinstated: !!i.reinstated_on, verified: !!i.verified_on })));
    return { id: fromBin(p.id), code: p.code as string, lines, state: p.state as string, welds: welds.length, ...rd, jointsOpen: p.state === 'released' ? [] : await this.flanges.openJointsOf(db, p.project_id as Buffer, lines),
      attempts: attempts.map((a) => ({ seq: Number(a.seq), bar: n(a.bar), minutes: Number(a.minutes), passed: Boolean(a.passed), on: day(a.tested_on), gaugeRef: a.gauge_ref as string, calibRef: a.calib_ref as string })),
      items: items.map((i) => ({ id: fromBin(i.id), ref: i.ref as string, kind: i.kind as string, note: (i.note ?? null) as string | null, reinstatedOn: day(i.reinstated_on), reinstatedBy: i.reinstated_by ? fromBin(i.reinstated_by) : null, verifiedOn: day(i.verified_on) })),
      release: p.state === 'released' ? { issue: null, open: [], verified: rel.verified, total: rel.total } : rel, testBar: bars.length === 1 ? bars[0] : null, holdMin: cls.length ? Math.max(...cls.map((c) => Number(c.hold_min ?? 0))) || null : null,
      test: p.tested_on ? { bar: n(p.bar), minutes: Number(p.minutes), gaugeRef: (p.gauge_ref ?? null) as string | null, calibRef: (p.calib_ref ?? null) as string | null, on: day(p.tested_on) } : null, version: Number(p.version) };
  }
  async packs(ctx: RequestContext, projectId: string, workItemId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const rows = await db.selectFrom('site_test_packs').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('code').execute() as Row[];
    const items = [];
    for (const p of rows) items.push(await this.packView(db, projectId, workItemId, p));
    return { items, can: { plan: await can('plan'), report: await can('report') } };
  }
  /* a pack: its lines, of one test pressure (lines of different pressures are not tested together) */
  async savePack(ctx: RequestContext, projectId: string, b: { workItemId: string; code: string; lines: string[] }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    await this.tagged(db, projectId, b.workItemId);
    const lines = [...new Set(b.lines.map((x) => x.trim()).filter(Boolean))];
    const cls = lines.length ? await db.selectFrom('site_pipe_lines as l').innerJoin('site_pipe_classes as c', 'c.id', 'l.class_id').select(['l.line', 'c.test_bar']).where('l.project_id', '=', toBin(projectId)).where('l.line', 'in', lines).execute() as Row[] : [];
    const unknown = lines.filter((l) => !cls.some((c) => c.line === l));
    if (!lines.length || unknown.length) throw new ProblemException(422, 'unknown-line', 'Name lines of the project', {}, (unknown.length ? unknown : ['-']).map((l) => ({ path: 'lines', message: l })));
    if (new Set(cls.map((c) => String(c.test_bar))).size > 1) throw invalid('lines', 'mixed-pressure', 'The lines of a pack share one test pressure');
    const taken = await db.selectFrom('site_test_packs').select(['code', 'lines']).where('project_id', '=', toBin(projectId)).where('code', '!=', b.code.trim()).execute() as Row[];
    const clash = lines.filter((l) => taken.some((t) => json<string[]>(t.lines, []).includes(l)));
    if (clash.length) throw new ProblemException(409, 'line-in-pack', `${clash.join(', ')} already in another pack`, {}, clash.map((l) => ({ path: 'lines', message: l })));
    const code = b.code.trim().toUpperCase();
    const have = await db.selectFrom('site_test_packs').select(['id', 'state']).where('project_id', '=', toBin(projectId)).where('code', '=', code).executeTakeFirst() as Row | undefined;
    if (have && have.state === 'passed') throw new ProblemException(409, 'pack-tested', 'A pack that passed is not changed', {}, [{ path: 'code', message: 'pack-tested' }]);
    const id = have ? fromBin(have.id) : uuidv7();
    if (have) await db.updateTable('site_test_packs').set((eb) => ({ lines: JSON.stringify(lines), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
    else await db.insertInto('site_test_packs').values({ id: toBin(id), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), code, lines: JSON.stringify(lines), state: 'open', created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.test-pack.saved', objectModule: 'site', objectType: 'test-pack', objectId: id, projectId: p.id, changes: { code, lines } });
    return { id };
  }
  /* the pressure test (E21, E22): only a ready pack; the pressure at least the class's, held its minutes */
  async recordPackTest(ctx: RequestContext, packId: string, b: { bar: number; minutes: number; gaugeRef: string; calibRef: string; passed: boolean }) {
    const db = this.db(ctx);
    const pk = await db.selectFrom('site_test_packs').selectAll().where('id', '=', toBin(packId)).executeTakeFirst() as Row | undefined;
    if (!pk) throw new ProblemException(404, 'not-found', 'Not found');
    const projectId = fromBin(pk.project_id);
    const { p, can } = await this.rightAt(ctx, projectId, 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (pk.state === 'passed' || pk.state === 'released') throw new ProblemException(409, 'pack-tested', 'This pack already passed its test', {}, [{ path: 'pack', message: 'pack-tested' }]);
    const v = await this.packView(db, projectId, fromBin(pk.work_item_id), pk);
    if (!v.ready) throw new ProblemException(409, 'pack-not-ready', `${v.gaps.length} gap(s) before the test`, {}, v.gaps.slice(0, 100).map((g) => ({ path: `welds.${g.tag}`, message: `${g.gap}${g.detail ? `:${g.detail}` : ''}` })));
    const pv = pressureVerdict({ testBar: v.testBar, holdMin: v.holdMin }, { bar: b.bar, minutes: b.minutes });
    if (pv) throw new ProblemException(409, pv, pv === 'low-pressure' ? `At least ${v.testBar} bar` : pv === 'short-hold' ? `Held at least ${v.holdMin} minutes` : 'The class has no test pressure', {}, [{ path: pv === 'short-hold' ? 'minutes' : 'bar', message: `${pv}:${pv === 'short-hold' ? v.holdMin : v.testBar}` }]);
    const today = await this.today(db, p.legalEntityId);
    /* AUD-RD #24: the attempt is kept as it was; a failed one is never overwritten by the next */
    const lastSeq = await db.selectFrom('site_test_attempts').select((eb) => eb.fn.max('seq').as('m')).where('pack_id', '=', pk.id).executeTakeFirst() as Row | undefined;
    await db.insertInto('site_test_attempts').values({ id: toBin(uuidv7()), pack_id: pk.id, seq: Number(lastSeq?.m ?? 0) + 1, bar: String(b.bar), minutes: b.minutes, gauge_ref: b.gaugeRef.trim(), calib_ref: b.calibRef.trim(), passed: b.passed, tested_on: today, tested_by: toBin(me), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await db.updateTable('site_test_packs').set((eb) => ({ state: b.passed ? 'passed' : 'failed', bar: String(b.bar), minutes: b.minutes, gauge_ref: b.gaugeRef.trim(), calib_ref: b.calibRef.trim(), tested_on: today, tested_by: toBin(me), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', pk.id).execute();
    await this.audit.record(db, ctx, { action: 'site.test-pack.tested', objectModule: 'site', objectType: 'test-pack', objectId: packId, projectId: p.id, changes: { code: pk.code, bar: b.bar, minutes: b.minutes, passed: b.passed, gauge: b.gaugeRef, calibration: b.calibRef } });
    /* a failed test proposes a nonconformity on the pack's welds (quality raises it) */
    return { state: b.passed ? 'passed' : 'failed', ncr: b.passed ? null : { workItemId: fromBin(pk.work_item_id), source: 'site' as const, severity: 'major' as const, title: `Pressure test failed: ${pk.code as string}`, tags: null } };
  }

  /* AUD-RD #29: the approved heat-treatment procedures of the project (the band, the holding minutes, the largest gap
     between readings, the instruments' uncertainty and the channels the sensor map requires, with their source); a
     change is a new revision, the old one kept for the cycles that used it */
  async pwhtProcedures(ctx: RequestContext, projectId: string) {
    await this.rightAt(ctx, projectId, 'view');
    const rows = await this.db(ctx).selectFrom('site_pwht_procedures').selectAll().where('project_id', '=', toBin(projectId)).orderBy('code').orderBy('revision', 'desc').execute() as Row[];
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.code as string) && !!seen.add(r.code as string)).map((r) => this.procView(r));
  }
  private procView(r: Row) {
    return { id: fromBin(r.id), code: r.code as string, revision: Number(r.revision), low: n(r.low_c), high: n(r.high_c), holdMin: Number(r.hold_min), maxGapMin: n(r.max_gap_min), uncertainty: n(r.uncertainty_c), channels: json<string[]>(r.channels, []), source: r.source as string };
  }
  async savePwhtProcedure(ctx: RequestContext, projectId: string, b: { code: string; low: number; high: number; holdMin: number; maxGapMin: number; uncertainty: number; channels: string[]; source: string }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    if (!(b.low < b.high)) throw invalid('high', 'band', 'The upper limit is above the lower');
    if (b.uncertainty * 2 >= b.high - b.low) throw invalid('uncertainty', 'uncertainty-band', 'The uncertainty leaves no room in the band');
    const channels = [...new Set(b.channels.map((c) => c.trim()).filter(Boolean))];
    if (!channels.length) throw invalid('channels', 'required', 'Name the channels of the sensor map');
    const code = b.code.trim().toUpperCase();
    const last = await db.selectFrom('site_pwht_procedures').select((eb) => eb.fn.max('revision').as('m')).where('project_id', '=', toBin(projectId)).where('code', '=', code).executeTakeFirst() as Row | undefined;
    const revision = Number(last?.m ?? 0) + 1;
    const id = uuidv7();
    await db.insertInto('site_pwht_procedures').values({ id: toBin(id), project_id: toBin(projectId), code, revision, low_c: String(b.low), high_c: String(b.high), hold_min: b.holdMin, max_gap_min: String(b.maxGapMin), uncertainty_c: String(b.uncertainty), channels: JSON.stringify(channels), source: b.source.trim(), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.pwht-procedure.saved', objectModule: 'site', objectType: 'pwht-procedure', objectId: id, projectId: p.id, changes: { code, revision, low: b.low, high: b.high, holdMin: b.holdMin, maxGapMin: b.maxGapMin, uncertainty: b.uncertainty, channels, source: b.source } });
    return { id, revision };
  }

  /* §4.3 + AUD-RD #29: the heat treatment of a weld that needs it, as cycles: each attempt kept (a rejected one never
     replaced), its temperature record (the file's readings, its fingerprint; the same file twice is the same cycle)
     reviewed against the pinned procedure revision, fail closed; a cycle without a record is reviewed by hand from the
     chart. The weld counts as treated only when a second person accepts a cycle; a record the rule does not accept
     cannot be accepted. Nothing controls a heater and no setting is proposed. */
  private async weldFor(db: Kysely<any>, weldId: string) {
    const w = await db.selectFrom('site_welds').selectAll().where('id', '=', toBin(weldId)).executeTakeFirst() as Row | undefined;
    if (!w || !w.active) throw new ProblemException(404, 'not-found', 'Not found');
    return w;
  }
  async pwhtCycles(ctx: RequestContext, weldId: string) {
    const db = this.db(ctx);
    const w = await this.weldFor(db, weldId);
    const { can } = await this.rightAt(ctx, fromBin(w.project_id), 'view');
    const me = ctx.actor.kind === 'user' ? ctx.actor.userId : null;
    const rows = await db.selectFrom('site_pwht_cycles').selectAll().where('weld_id', '=', w.id).orderBy('seq').execute() as Row[];
    const procs = new Map((rows.length ? await db.selectFrom('site_pwht_procedures').selectAll().where('id', 'in', rows.map((r) => r.procedure_id)).execute() as Row[] : []).map((r) => [fromBin(r.id), this.procView(r)]));
    return {
      ...(await (async () => { const x = (await this.needs(db, w.project_id, [w])).get(fromBin(w.id))!; return { need: x.need, basis: x.basis, hardnessMax: x.hardnessMax, hardnessScale: x.hardnessScale }; })()),
      tag: w.tag as string, needed: Boolean(w.pwht), welded: w.state === 'welded', treatedOn: day(w.pwht_on), can: { report: await can('report') },
      procedures: await this.pwhtProcedures(ctx, fromBin(w.project_id)),
      cycles: rows.map((r) => ({ id: fromBin(r.id), seq: Number(r.seq), procedure: procs.get(fromBin(r.procedure_id)) ?? null, method: r.method as string, chartRef: r.chart_ref as string, unit: r.unit as string, hash: (r.raw_hash ?? null) as string | null, verdict: r.verdict as string, result: json<PwhtReview | null>(r.result, null), recordedOn: day(r.recorded_on), mine: me !== null && fromBin(r.recorded_by) === me, review: (r.review ?? null) as string | null, reviewedOn: day(r.reviewed_on), note: (r.note ?? null) as string | null, hardness: json<{ readings: number[]; max: number | null; scale: string | null; verdict: string } | null>(r.hardness, null) })),
    };
  }
  /* D3: the engineer's decision on a weld's heat treatment (required or exempt), with its note; not after it is treated */
  async decidePwht(ctx: RequestContext, weldId: string, b: { decision: 'required' | 'exempt'; note: string }) {
    const db = this.db(ctx);
    const w = await this.weldFor(db, weldId);
    const { p } = await this.rightAt(ctx, fromBin(w.project_id), 'plan');
    const me = this.me(ctx);
    if (w.pwht_on) throw new ProblemException(409, 'pwht-done', 'Already treated', {}, [{ path: 'weld', message: 'pwht-done' }]);
    const note = b.note.trim();
    if (note.length < 3) throw invalid('note', 'note-required', 'Give the reason of the decision');
    const today = await this.today(db, p.legalEntityId);
    await db.updateTable('site_welds').set((eb) => ({ pwht_decision: b.decision, pwht_decision_note: note, pwht_decided_by: toBin(me), pwht_decided_on: today, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', w.id).execute();
    await this.audit.record(db, ctx, { action: 'site.weld.pwht-decision', objectModule: 'site', objectType: 'weld', objectId: weldId, projectId: p.id, changes: { tag: w.tag, decision: b.decision, note, before: w.pwht_decision ?? null } });
    return { decision: b.decision };
  }
  async recordPwht(ctx: RequestContext, weldId: string, b: { procedureId: string; method: 'resistance' | 'induction' | 'furnace'; chartRef: string; unit?: 'C' | 'F'; trace?: string | null }) {
    const db = this.db(ctx);
    const w = await this.weldFor(db, weldId);
    const { p, can } = await this.rightAt(ctx, fromBin(w.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    const nd = (await this.needs(db, w.project_id, [w])).get(fromBin(w.id))!;
    if (nd.need === 'unknown') throw new ProblemException(409, 'pwht-undecided', 'The engineer decides whether this weld needs heat treatment', {}, [{ path: 'weld', message: 'pwht-undecided' }]);
    if (nd.need !== 'required') throw new ProblemException(409, 'pwht-not-needed', 'This weld needs no heat treatment', {}, [{ path: 'weld', message: 'pwht-not-needed' }]);
    if (w.state !== 'welded') throw new ProblemException(409, 'not-welded', 'Heat treatment follows the weld', {}, [{ path: 'weld', message: 'not-welded' }]);
    if (w.pwht_on) throw new ProblemException(409, 'pwht-done', 'Already recorded', {}, [{ path: 'weld', message: 'pwht-done' }]);
    const pr = await db.selectFrom('site_pwht_procedures').selectAll().where('id', '=', toBin(b.procedureId)).where('project_id', '=', w.project_id).executeTakeFirst() as Row | undefined;
    if (!pr) throw invalid('procedureId', 'procedure-unknown', 'Choose an approved procedure of the project');
    const proc = this.procView(pr);
    const cycles = await db.selectFrom('site_pwht_cycles').select(['id', 'seq', 'raw_hash', 'review', 'verdict']).where('weld_id', '=', w.id).execute() as Row[];
    const unit = b.unit ?? 'C';
    const text = b.trace?.trim() ? b.trace : null;
    let hash: string | null = null; let samples: unknown = null; let result: PwhtReview | null = null; let verdict = 'manual';
    if (text) {
      hash = createHash('sha256').update(text, 'utf8').digest('hex');
      const same = cycles.find((c) => c.raw_hash === hash);
      if (same) return { id: fromBin(same.id), seq: Number(same.seq), verdict: same.verdict as string, same: true };
      const t = parseTrace(text, unit);
      if (!t.samples.length) throw invalid('trace', 'trace-empty', 'The record has no reading');
      const bad = t.faults.filter((f) => f.fault !== 'conflict');
      if (bad.length) throw new ProblemException(422, 'trace-lines', 'Some lines cannot be read', {}, bad.slice(0, 20).map((f) => ({ path: `trace.${f.line}`, message: f.fault })));
      result = reviewTrace(t, { low: proc.low, high: proc.high, holdMin: proc.holdMin, maxGapMin: proc.maxGapMin, uncertainty: proc.uncertainty, channels: proc.channels });
      verdict = result.verdict;
      samples = { start: t.start, duplicates: t.duplicates, rows: t.samples };
    }
    if (cycles.some((c) => !c.review)) throw new ProblemException(409, 'cycle-open', 'The last cycle is not reviewed yet', {}, [{ path: 'weld', message: 'cycle-open' }]);
    const today = await this.today(db, p.legalEntityId);
    const id = uuidv7();
    const seq = cycles.reduce((m, c) => Math.max(m, Number(c.seq)), 0) + 1;
    await db.insertInto('site_pwht_cycles').values({ id: toBin(id), project_id: w.project_id, weld_id: w.id, seq, procedure_id: pr.id, method: b.method, chart_ref: b.chartRef.trim(), unit, raw_hash: hash, samples: samples === null ? null : JSON.stringify(samples), result: result === null ? null : JSON.stringify(result), verdict, recorded_by: toBin(me), recorded_on: today, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.weld.pwht-cycle', objectModule: 'site', objectType: 'weld', objectId: weldId, projectId: p.id, changes: { tag: w.tag, seq, procedure: `${proc.code} r${proc.revision}`, method: b.method, chart: b.chartRef, hash, verdict, longestMin: result?.longestMin ?? null } });
    return { id, seq, verdict, result, same: false };
  }
  async reviewPwht(ctx: RequestContext, cycleId: string, b: { accept: boolean; note?: string | null; hardness?: number[] | null }) {
    const db = this.db(ctx);
    const c = await db.selectFrom('site_pwht_cycles').selectAll().where('id', '=', toBin(cycleId)).executeTakeFirst() as Row | undefined;
    if (!c) throw new ProblemException(404, 'not-found', 'Not found');
    const w = await this.weldFor(db, fromBin(c.weld_id));
    const { p, can } = await this.rightAt(ctx, fromBin(w.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (c.review) throw new ProblemException(409, 'cycle-reviewed', 'Already reviewed', {}, [{ path: 'cycle', message: 'cycle-reviewed' }]);
    if (fromBin(c.recorded_by) === me) throw denied('Reviewed by someone other than who recorded it');
    const note = b.note?.trim() || null;
    if (b.accept && c.verdict !== 'accepted' && c.verdict !== 'manual') throw new ProblemException(409, 'trace-not-accepted', 'The record does not show the holding time in the band', {}, [{ path: 'cycle', message: 'trace-not-accepted' }]);
    if (!b.accept && !note) throw invalid('note', 'note-required', 'Say why it is rejected');
    if (b.accept && c.verdict === 'manual' && !note) throw invalid('note', 'note-required', 'Say what was checked on the chart');
    /* D3: the hardness after heat treatment against the class's maximum, when the class sets one */
    const hn = (await this.needs(db, w.project_id, [w])).get(fromBin(w.id))!;
    const readings = (b.hardness ?? []).filter((x) => Number.isFinite(x));
    const hv = hardnessVerdict(readings, hn.hardnessMax);
    if (b.accept && hv === 'missing') throw invalid('hardness', 'hardness-missing', 'Give the hardness readings the class requires');
    if (b.accept && hv === 'fail') throw new ProblemException(409, 'hardness-fail', 'A hardness reading is above the class maximum', {}, [{ path: 'hardness', message: 'hardness-fail' }]);
    const hardness = readings.length || hn.hardnessMax !== null ? JSON.stringify({ readings, max: hn.hardnessMax, scale: hn.hardnessScale, verdict: hv }) : null;
    const today = await this.today(db, p.legalEntityId);
    await db.updateTable('site_pwht_cycles').set((eb) => ({ review: b.accept ? 'accepted' : 'rejected', reviewed_by: toBin(me), reviewed_on: today, note, hardness, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', c.id).execute();
    if (b.accept) {
      const pr = await db.selectFrom('site_pwht_procedures').select('low_c').where('id', '=', c.procedure_id).executeTakeFirst() as Row | undefined;
      await db.updateTable('site_welds').set((eb) => ({ pwht_on: today, pwht_chart: c.chart_ref, pwht_hold_c: pr ? Math.round(n(pr.low_c)) : null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', w.id).execute();
    }
    await this.audit.record(db, ctx, { action: b.accept ? 'site.weld.pwht-accepted' : 'site.weld.pwht-rejected', objectModule: 'site', objectType: 'weld', objectId: fromBin(w.id), projectId: p.id, changes: { tag: w.tag, seq: Number(c.seq), verdict: c.verdict, note, hardness: readings.length ? readings : undefined, hardnessVerdict: hv } });
    /* a rejected cycle proposes a nonconformity on the weld (quality raises it); a new cycle follows, never a replacement */
    return { review: b.accept ? 'accepted' : 'rejected', ncr: b.accept ? null : { workItemId: fromBin(w.work_item_id), source: 'site' as const, severity: 'major' as const, title: `Heat treatment rejected: ${w.tag as string} (cycle ${Number(c.seq)})`, tags: null } };
  }

  /* AUD-RD #24: the temporary items of a pack (blind, removed valve, spool), put back after the test and verified by a
     second person; the pack is released for service only when all are verified */
  private async packOf(db: Kysely<any>, packId: string) {
    const pk = await db.selectFrom('site_test_packs').selectAll().where('id', '=', toBin(packId)).executeTakeFirst() as Row | undefined;
    if (!pk) throw new ProblemException(404, 'not-found', 'Not found');
    return pk;
  }
  async addPackItem(ctx: RequestContext, packId: string, b: { ref: string; kind: string; note?: string | null }) {
    const db = this.db(ctx);
    const pk = await this.packOf(db, packId);
    const { p } = await this.rightAt(ctx, fromBin(pk.project_id), 'plan');
    const me = this.me(ctx);
    if (pk.state === 'released') throw new ProblemException(409, 'pack-released', 'The pack is released', {}, [{ path: 'pack', message: 'pack-released' }]);
    const ref = b.ref.trim().toUpperCase();
    const dup = await db.selectFrom('site_test_pack_items').select('id').where('pack_id', '=', pk.id).where('ref', '=', ref).executeTakeFirst();
    if (dup) throw invalid('ref', 'duplicate', 'Already in the pack');
    const id = uuidv7();
    await db.insertInto('site_test_pack_items').values({ id: toBin(id), pack_id: pk.id, ref, kind: b.kind.trim(), note: b.note?.trim() || null, created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.test-pack.item', objectModule: 'site', objectType: 'test-pack', objectId: packId, projectId: p.id, changes: { ref, kind: b.kind } });
    return { id };
  }
  async reinstateItem(ctx: RequestContext, itemId: string, b: { verify: boolean }) {
    const db = this.db(ctx);
    const it = await db.selectFrom('site_test_pack_items').selectAll().where('id', '=', toBin(itemId)).executeTakeFirst() as Row | undefined;
    if (!it) throw new ProblemException(404, 'not-found', 'Not found');
    const pk = await this.packOf(db, fromBin(it.pack_id));
    const { p, can } = await this.rightAt(ctx, fromBin(pk.project_id), 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    if (pk.state !== 'passed') throw new ProblemException(409, 'not-passed', 'Items are put back after the pack passed its test', {}, [{ path: 'pack', message: 'not-passed' }]);
    const today = await this.today(db, p.legalEntityId);
    if (!b.verify) {
      if (it.reinstated_on) throw new ProblemException(409, 'item-done', 'Already put back', {}, [{ path: 'item', message: 'item-done' }]);
      await db.updateTable('site_test_pack_items').set((eb) => ({ reinstated_by: toBin(me), reinstated_on: today, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', it.id).execute();
    } else {
      if (!it.reinstated_on) throw new ProblemException(409, 'not-reinstated', 'Put it back before verifying', {}, [{ path: 'item', message: 'not-reinstated' }]);
      if (it.verified_on) throw new ProblemException(409, 'item-done', 'Already verified', {}, [{ path: 'item', message: 'item-done' }]);
      if (fromBin(it.reinstated_by) === me) throw denied('Verified by someone other than who put it back');
      await db.updateTable('site_test_pack_items').set((eb) => ({ verified_by: toBin(me), verified_on: today, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', it.id).execute();
    }
    await this.audit.record(db, ctx, { action: b.verify ? 'site.test-pack.item-verified' : 'site.test-pack.item-reinstated', objectModule: 'site', objectType: 'test-pack', objectId: fromBin(pk.id), projectId: p.id, changes: { ref: it.ref } });
  }
  async releasePack(ctx: RequestContext, packId: string) {
    const db = this.db(ctx);
    const pk = await this.packOf(db, packId);
    const { p } = await this.rightAt(ctx, fromBin(pk.project_id), 'plan');
    const me = this.me(ctx);
    const items = await db.selectFrom('site_test_pack_items').select(['ref', 'reinstated_on', 'verified_on']).where('pack_id', '=', pk.id).execute() as Row[];
    const r = packRelease(pk.state as string, items.map((i) => ({ ref: i.ref as string, reinstated: !!i.reinstated_on, verified: !!i.verified_on })));
    if (r.issue) throw new ProblemException(409, r.issue === 'not-passed' ? 'not-passed' : 'items-open', r.issue === 'not-passed' ? 'The pack has not passed its test' : `${r.open.length} item(s) not verified`, {}, (r.open.length ? r.open : ['-']).map((x) => ({ path: 'items', message: x })));
    /* AUD-RD #26: each flange joint of the pack's lines in its final configuration with that cycle accepted */
    const openJ = await this.flanges.openJointsOf(db, pk.project_id as Buffer, json<string[]>(pk.lines, []));
    if (openJ.length) throw new ProblemException(409, 'joints-open', `${openJ.length} joint(s) not final and accepted`, {}, openJ.slice(0, 50).map((x) => ({ path: 'joints', message: x })));
    await db.updateTable('site_test_packs').set((eb) => ({ state: 'released', updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', pk.id).where('state', '=', 'passed').execute();
    await this.audit.record(db, ctx, { action: 'site.test-pack.released', objectModule: 'site', objectType: 'test-pack', objectId: packId, projectId: p.id, changes: { code: pk.code, items: r.total } });
    return { state: 'released' };
  }

  /* ---------------------------------------------------------------- AUD-RD #20 (MAT-1): the pieces a weld joins */
  /* the two ends of a weld by their piece numbers in the project's stock (items kept by heat); unknown or ambiguous refused */
  async setWeldEnds(ctx: RequestContext, weldId: string, b: { ends: [string | null, string | null] }) {
    const db = this.db(ctx);
    const w = await this.weldFor(db, weldId);
    const projectId = fromBin(w.project_id);
    const { p, can } = await this.rightAt(ctx, projectId, 'view');
    if (!(await can('report'))) throw denied('Needs site.report.create');
    const me = this.me(ctx);
    const names = b.ends.map((x) => x?.trim() || null);
    const found = await this.units.bySerials(db, projectId, names.filter((x): x is string => !!x));
    const issues: { path: string; message: string }[] = [];
    const ids = names.map((x, i) => {
      if (!x) return null;
      const f = found.get(x) ?? [];
      if (!f.length) { issues.push({ path: `ends.${i}`, message: `end-unknown:${x}` }); return null; }
      if (f.length > 1) { issues.push({ path: `ends.${i}`, message: `end-ambiguous:${x}` }); return null; }
      return f[0]!.id;
    });
    if (ids[0] && ids[0] === ids[1]) issues.push({ path: 'ends.1', message: 'end-same' });
    if (issues.length) throw new ProblemException(409, 'weld-ends', 'A weld joins two known pieces of the project', {}, issues);
    await db.updateTable('site_welds').set((eb) => ({ end1_unit_id: ids[0] ? toBin(ids[0]) : null, end2_unit_id: ids[1] ? toBin(ids[1]) : null, updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', w.id).execute();
    await this.audit.record(db, ctx, { action: 'site.weld.ends', objectModule: 'site', objectType: 'weld', objectId: weldId, projectId: p.id, changes: { tag: w.tag, ends: names } });
    return { ends: names };
  }
  /* traceability coverage of a project's welds made: both ends released, of a known heat and maker, with a certificate in
     force (a revoked certificate shows at once as gaps); each gap named by weld */
  async materialTrace(ctx: RequestContext, projectId: string) {
    await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const ws = await db.selectFrom('site_welds').select(['id', 'tag', 'line', 'end1_unit_id', 'end2_unit_id']).where('project_id', '=', toBin(projectId)).where('active', '=', true).where('state', '!=', 'planned').orderBy('tag').limit(20_000).execute() as Row[];
    const tr = await this.units.traceOf(db, ws.flatMap((w) => [w.end1_unit_id, w.end2_unit_id]).filter(Boolean).map((x) => fromBin(x as Buffer)));
    const end = (x: unknown): TraceEnd | null => (x ? tr.get(fromBin(x as Buffer)) ?? null : null);
    const c = traceCoverage(ws.map((w) => ({ id: w.tag as string, ends: [end(w.end1_unit_id), end(w.end2_unit_id)] })));
    const heats = new Map<string, string[]>();
    for (const w of ws) for (const e of [end(w.end1_unit_id), end(w.end2_unit_id)]) if (e?.heat) heats.set(e.heat, [...new Set([...(heats.get(e.heat) ?? []), w.tag as string])]);
    return { ...c, heats: [...heats.entries()].map(([heat, welds]) => ({ heat, welds })).sort((a, b) => a.heat.localeCompare(b.heat)) };
  }
}
