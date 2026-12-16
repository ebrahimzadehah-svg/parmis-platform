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
import { checkWeldList, diameterInches, diffWelds, localDay, qualCheck, type WelderFacts, type WeldRow } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { SiteService } from './site.service';

type Row = Record<string, any>;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const json = <T>(v: unknown, d: T): T => (v === null || v === undefined ? d : typeof v === 'string' ? JSON.parse(v) as T : v as T);
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (path: string, code: string, m: string) => new ProblemException(422, code, m, {}, [{ path, message: code }]);
const P = { view: 'site.workfront.view', plan: 'site.workfront.plan', report: 'site.report.create' } as const;
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

export interface WeldRowIn { tag: string; line: string; spool?: string | null; type: string; size: number; schedule?: string | null; material: string; field?: boolean; pwht?: boolean }
export interface ClassIn { code: string; processes: string[]; material: string; ndtBw?: number | null; ndtOther?: number | null; ndtMethod?: string | null; testBar?: number | null; holdMin?: number | null; pwhtMm?: number | null; source?: string | null }
export interface QualIn { process: string; material: string; sizeMin: number; sizeMax: number; testedOn: string; certRef?: string | null; suspended?: boolean }

@Injectable()
export class WeldingService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SiteService) private readonly site: SiteService,
  ) {
    site.reportGates.push((db, projectId, reportId) => this.gate(db, projectId, reportId));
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
      classes: classes.map((c) => ({ id: fromBin(c.id), code: c.code as string, processes: json<string[]>(c.processes, []), material: c.material as string, ndtBw: c.ndt_bw === null ? null : n(c.ndt_bw), ndtOther: c.ndt_other === null ? null : n(c.ndt_other), ndtMethod: (c.ndt_method ?? null) as string | null, testBar: c.test_bar === null ? null : n(c.test_bar), holdMin: c.hold_min === null ? null : Number(c.hold_min), pwhtMm: c.pwht_mm === null ? null : n(c.pwht_mm), source: (c.source ?? null) as string | null })),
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
    const vals = { processes: JSON.stringify(procs), material: b.material.trim().toUpperCase(), ndt_bw: b.ndtBw ?? null, ndt_other: b.ndtOther ?? null, ndt_method: b.ndtMethod?.trim().toUpperCase() || null, test_bar: b.testBar ?? null, hold_min: b.holdMin ?? null, pwht_mm: b.pwhtMm ?? null, source: b.source?.trim() || null, updated_by: toBin(me) };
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
  async saveSettings(ctx: RequestContext, projectId: string, b: { workItemId: string; weldComponentId: string | null; continuityMonths: number }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const m = await this.tagged(db, projectId, b.workItemId);
    if (b.weldComponentId && !m.components.some((c) => c.id === b.weldComponentId)) throw invalid('weldComponentId', 'unknown-component', 'Not a part of this work');
    const vals = { weld_component_id: b.weldComponentId ? toBin(b.weldComponentId) : null, continuity_months: b.continuityMonths, updated_by: toBin(me) };
    const have = await db.selectFrom('site_weld_settings').select('id').where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).executeTakeFirst() as Row | undefined;
    const id = have ? fromBin(have.id) : uuidv7();
    if (have) await db.updateTable('site_weld_settings').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
    else await db.insertInto('site_weld_settings').values({ id: toBin(id), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), ...vals, created_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.weld.settings', objectModule: 'site', objectType: 'weld-settings', objectId: id, projectId: p.id, changes: { weldComponentId: b.weldComponentId, continuityMonths: b.continuityMonths } });
  }
  private async settingsOf(db: Kysely<any>, projectId: string, workItemId: string) {
    const r = await db.selectFrom('site_weld_settings').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).executeTakeFirst() as Row | undefined;
    return { weldComponentId: r?.weld_component_id ? fromBin(r.weld_component_id) : null, continuityMonths: r ? Number(r.continuity_months) : 6 };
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
        const vals = { line: r.line, spool: r.spool, weld_type: r.type, size: String(r.size), schedule: r.schedule, material: r.material, field: !!r.field, pwht: !!r.pwht, revision, active: true, red: red.has(r.tag), updated_by: toBin(me) };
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
  async welds(ctx: RequestContext, projectId: string, workItemId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const rows = await db.selectFrom('site_welds').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('tag').limit(20_000).execute() as Row[];
    const revs = await db.selectFrom('site_weld_revisions').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('revision', 'desc').limit(50).execute() as Row[];
    const live = rows.filter((w) => w.active);
    return {
      items: rows.map((w) => ({ id: fromBin(w.id), tag: w.tag as string, line: w.line as string, spool: (w.spool ?? null) as string | null, type: w.weld_type as string, size: n(w.size), schedule: (w.schedule ?? null) as string | null, material: w.material as string, field: Boolean(w.field), pwht: Boolean(w.pwht),
        revision: Number(w.revision), active: Boolean(w.active), red: Boolean(w.red), state: w.state as string, weldedOn: day(w.welded_on), welders: json<{ stamp: string; process: string }[]>(w.welders, []) })),
      revisions: revs.map((r) => ({ revision: Number(r.revision), docRef: (r.doc_ref ?? null) as string | null, rows: Number(r.rows_count), diff: json(r.diff, null), warnings: json<unknown[]>(r.warnings, []) })),
      di: diameterInches(live.map((w) => ({ size: n(w.size), done: w.state !== 'planned' }))),
      settings: await this.settingsOf(db, projectId, workItemId),
      can: { plan: await can('plan'), report: await can('report') },
    };
  }

  /* ---------------------------------------------------------------- §3 a weld recorded (E16-E18) */
  async recordWeld(ctx: RequestContext, weldId: string, b: { on?: string | null; welders: { stamp: string; process: string }[] }) {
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
    const named = b.welders.map((x) => ({ stamp: x.stamp.trim().toUpperCase(), process: x.process.trim().toUpperCase() }));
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
}
