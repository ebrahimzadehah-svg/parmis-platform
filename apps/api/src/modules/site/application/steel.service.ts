/* Work fronts WF-4d (docs/research/rnd/WORK-FRONTS-WF4.md §10): plates and profiles. The cut list of a work imported as
   revisions (a mark twice, a dimension not positive, an unknown kind refuse it); the project's stock sizes, kerf and
   shortest usable remnant; a cutting plan proposed by section and grade (profiles on bars, plates on sheets), prepared
   by one person and approved by another, with the stock to buy. Rules: @pax/domain steel-nesting.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { kgPerMetre, kgPerSquareMetre, parseDesignation, planBars, planPlates, stockToBuy, STEEL_SECTIONS_VERSION, type Subject } from '@pax/domain';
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
const P = { view: 'site.workfront.view', plan: 'site.workfront.plan' } as const;
/* the defaults the project starts from (a 12 m bar is as common as 6 m; the project sets its own): shown as defaults */
const DEFAULTS = { kerf: 3, minRemnant: 500, barLength: 12_000, sheetW: 6000, sheetH: 2000, plateKerf: 4 };

export interface SteelPartIn { mark: string; kind: 'profile' | 'plate'; section: string; grade?: string | null; length?: number | null; w?: number | null; h?: number | null; qty: number }
export interface SteelSettings { kerf: number; minRemnant: number; barLength: number; sheetW: number; sheetH: number; plateKerf: number }

@Injectable()
export class SteelService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SiteService) private readonly site: SiteService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { if (ctx.actor.kind !== 'user') throw denied('Cutting plans are made by people'); return ctx.actor.userId; }
  private async rightAt(ctx: RequestContext, projectId: string, k: keyof typeof P) {
    const p = await this.company.getProject(ctx, projectId);
    const sc = { projectId: p.id, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    const can = async (x: keyof typeof P) => (await this.authz.check(ctx, P[x], sc)).allowed;
    if (!(await can(k)) && !(k === 'view' && await can('plan'))) throw denied(`Needs ${P[k]}`);
    return { p, can };
  }
  private async settingsOf(db: Kysely<any>, projectId: string): Promise<SteelSettings & { set: boolean }> {
    const r = await db.selectFrom('site_steel_settings').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    if (!r) return { ...DEFAULTS, set: false };
    return { kerf: n(r.kerf), minRemnant: n(r.min_remnant), barLength: n(r.bar_length), sheetW: n(r.sheet_w), sheetH: n(r.sheet_h), plateKerf: n(r.plate_kerf), set: true };
  }
  async saveSettings(ctx: RequestContext, projectId: string, b: SteelSettings) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const vals = { kerf: String(b.kerf), min_remnant: String(b.minRemnant), bar_length: String(b.barLength), sheet_w: String(b.sheetW), sheet_h: String(b.sheetH), plate_kerf: String(b.plateKerf), updated_by: toBin(me) };
    const have = await db.selectFrom('site_steel_settings').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst() as Row | undefined;
    const id = have ? fromBin(have.id) : uuidv7();
    if (have) await db.updateTable('site_steel_settings').set((eb) => ({ ...vals, version: eb('version', '+', 1) })).where('id', '=', have.id).execute();
    else await db.insertInto('site_steel_settings').values({ id: toBin(id), project_id: toBin(projectId), ...vals, created_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.steel.settings', objectModule: 'site', objectType: 'steel-settings', objectId: id, projectId: p.id, changes: { ...b } });
  }

  /* the cut list of a work: a new revision replaces the parts (errors by row refuse it) */
  async importParts(ctx: RequestContext, projectId: string, b: { workItemId: string; rows: SteelPartIn[] }) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    if (!(await this.site.measureOf(db, projectId, b.workItemId))) throw new ProblemException(404, 'not-found', 'No such work in this project');
    const errors: { path: string; message: string }[] = [];
    const seen = new Map<string, number>();
    b.rows.forEach((r, i) => {
      const row = i + 2; const mark = r.mark.trim();
      const e = (field: string, code: string) => errors.push({ path: `row.${row}.${field}`, message: `${mark}:${code}` });
      if (seen.has(mark)) e('mark', `duplicate:${seen.get(mark)}`); else seen.set(mark, row);
      if (r.kind === 'profile') { if (!(Number(r.length) > 0)) e('length', 'not-positive'); }
      else if (r.kind === 'plate') { if (!(Number(r.w) > 0)) e('w', 'not-positive'); if (!(Number(r.h) > 0)) e('h', 'not-positive'); }
      else e('kind', 'unknown-kind');
      if (!(Number.isInteger(r.qty) && r.qty > 0)) e('qty', 'not-positive');
      if (!r.section.trim()) e('section', 'required');
    });
    if (errors.length) throw new ProblemException(422, 'cut-list-errors', `${errors.length} row(s) need attention`, {}, errors.slice(0, 200));
    return db.transaction().execute(async (trx) => {
      const last = await trx.selectFrom('site_steel_parts').select((eb) => eb.fn.max('revision').as('r')).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).executeTakeFirst() as Row | undefined;
      const revision = Number(last?.r ?? 0) + 1;
      await trx.updateTable('site_steel_parts').set({ active: false }).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(b.workItemId)).execute();
      for (const r of b.rows) await trx.insertInto('site_steel_parts').values({ id: toBin(uuidv7()), project_id: toBin(projectId), work_item_id: toBin(b.workItemId), revision, mark: r.mark.trim(), kind: r.kind, section: r.section.trim().toUpperCase(), grade: r.grade?.trim().toUpperCase() || null,
        length: r.kind === 'profile' ? String(r.length) : null, w: r.kind === 'plate' ? String(r.w) : null, h: r.kind === 'plate' ? String(r.h) : null, qty: r.qty, active: true, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'site.steel.imported', objectModule: 'site', objectType: 'work-item', objectId: b.workItemId, projectId: p.id, changes: { revision, rows: b.rows.length } });
      return { revision, parts: b.rows.length };
    });
  }
  private async parts(db: Kysely<any>, projectId: string, workItemId: string) {
    return db.selectFrom('site_steel_parts').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('active', '=', true).orderBy('mark').execute() as Promise<Row[]>;
  }
  /* the plan of the current cut list: by section and grade, profiles on bars and plates on sheets; the stock to buy */
  private async compute(db: Kysely<any>, projectId: string, workItemId: string) {
    const st = await this.settingsOf(db, projectId);
    const rows = await this.parts(db, projectId, workItemId);
    const key = (r: Row) => `${r.section as string}${r.grade ? ` ${r.grade as string}` : ''}`;
    const groups = new Map<string, Row[]>();
    for (const r of rows) groups.set(`${r.kind as string}|${key(r)}`, [...(groups.get(`${r.kind as string}|${key(r)}`) ?? []), r]);
    const out = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([k, rs]) => {
      const [kind, label] = k.split('|') as ['profile' | 'plate', string];
      const w = this.weightOf(kind, rs[0]!.section as string);
      const expand = <T>(f: (r: Row, i: number) => T) => rs.flatMap((r) => Array.from({ length: Number(r.qty) }, (_, i) => f(r, i)));
      if (kind === 'profile') {
        const plan = planBars(expand((r, i) => ({ mark: Number(r.qty) > 1 ? `${r.mark as string}#${i + 1}` : r.mark as string, length: n(r.length) })), [], st.barLength, { kerf: st.kerf, minRemnant: st.minRemnant });
        const kgm = w.perUnit === null ? null : Number(w.perUnit);
        const netM = rs.reduce((t, r) => t + n(r.length) * Number(r.qty), 0) / 1000;
        return { kind, key: label, stock: st.barLength, ...plan, weight: { ...w, kgNet: kgm === null ? null : Math.round(netM * kgm * 10) / 10, kgBuy: kgm === null ? null : Math.round(plan.opened * (st.barLength / 1000) * kgm * 10) / 10 } };
      }
      const plan = planPlates(expand((r, i) => ({ mark: Number(r.qty) > 1 ? `${r.mark as string}#${i + 1}` : r.mark as string, w: n(r.w), h: n(r.h) })), [], { w: st.sheetW, h: st.sheetH }, st.plateKerf);
      const kgm2 = w.perUnit === null ? null : Number(w.perUnit);
      const netM2 = rs.reduce((t, r) => t + (n(r.w) * n(r.h) / 1e6) * Number(r.qty), 0);
      return { kind, key: label, stock: [st.sheetW, st.sheetH], ...plan, weight: { ...w, kgNet: kgm2 === null ? null : Math.round(netM2 * kgm2 * 10) / 10, kgBuy: kgm2 === null ? null : Math.round(plan.opened * (st.sheetW * st.sheetH / 1e6) * kgm2 * 10) / 10 } };
    });
    const kgBuy = out.every((g) => g.weight.kgBuy !== null) ? Math.round(out.reduce((t, g) => t + (g.weight.kgBuy ?? 0), 0) * 10) / 10 : null;
    return { groups: out, buy: stockToBuy(out.map((g) => ({ key: `${g.kind}:${g.key}`, opened: g.opened }))), kgBuy, sectionsVersion: STEEL_SECTIONS_VERSION, settings: st, partsRevision: rows.length ? Number(rows[0]!.revision) : 0 };
  }
  async view(ctx: RequestContext, projectId: string, workItemId: string) {
    const { can } = await this.rightAt(ctx, projectId, 'view');
    const db = this.db(ctx);
    const rows = await this.parts(db, projectId, workItemId);
    const plans = await db.selectFrom('site_steel_plans').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).orderBy('revision', 'desc').limit(20).execute() as Row[];
    return {
      parts: rows.map((r) => ({ mark: r.mark as string, kind: r.kind as string, section: r.section as string, grade: (r.grade ?? null) as string | null, length: r.length === null ? null : n(r.length), w: r.w === null ? null : n(r.w), h: r.h === null ? null : n(r.h), qty: Number(r.qty) })),
      proposal: await this.compute(db, projectId, workItemId),
      plans: plans.map((x) => ({ id: fromBin(x.id), revision: Number(x.revision), partsRevision: Number(x.parts_revision), state: x.state as string, preparedBy: fromBin(x.prepared_by), approvedBy: x.approved_by ? fromBin(x.approved_by) : null, version: Number(x.version) })),
      can: { plan: await can('plan') }, me: ctx.actor.kind === 'user' ? ctx.actor.userId : null,
    };
  }
  async savePlan(ctx: RequestContext, projectId: string, workItemId: string) {
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    const db = this.db(ctx);
    const c = await this.compute(db, projectId, workItemId);
    if (!c.groups.length) throw new ProblemException(409, 'no-parts', 'The work has no cut list yet', {}, [{ path: 'parts', message: 'no-parts' }]);
    const last = await db.selectFrom('site_steel_plans').select((eb) => eb.fn.max('revision').as('r')).where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).executeTakeFirst() as Row | undefined;
    const revision = Number(last?.r ?? 0) + 1;
    const id = uuidv7();
    await db.insertInto('site_steel_plans').values({ id: toBin(id), project_id: toBin(projectId), work_item_id: toBin(workItemId), revision, parts_revision: c.partsRevision, state: 'draft', plan: JSON.stringify(c), prepared_by: toBin(me), created_by: toBin(me), updated_by: toBin(me) }).execute();
    await this.audit.record(db, ctx, { action: 'site.steel.plan-prepared', objectModule: 'site', objectType: 'steel-plan', objectId: id, projectId: p.id, changes: { revision, partsRevision: c.partsRevision, buy: c.buy } });
    return { id, revision };
  }
  /* approval by someone other than who prepared it; a plan of an older cut list is refused (prepare again) */
  async approvePlan(ctx: RequestContext, planId: string, b: { expectedVersion: number }) {
    const db = this.db(ctx);
    const x = await db.selectFrom('site_steel_plans').selectAll().where('id', '=', toBin(planId)).executeTakeFirst() as Row | undefined;
    if (!x) throw new ProblemException(404, 'not-found', 'Not found');
    const projectId = fromBin(x.project_id);
    const { p } = await this.rightAt(ctx, projectId, 'plan');
    const me = this.me(ctx);
    if (fromBin(x.prepared_by) === me) throw denied('The plan is approved by someone other than who prepared it');
    if (x.state !== 'draft') throw new ProblemException(409, 'invalid-state', 'Only a prepared plan is approved');
    const cur = await this.parts(db, projectId, fromBin(x.work_item_id));
    if ((cur.length ? Number(cur[0]!.revision) : 0) !== Number(x.parts_revision)) throw new ProblemException(409, 'stale-plan', 'The cut list changed since: prepare the plan again', {}, [{ path: 'plan', message: 'stale-plan' }]);
    const u = await db.updateTable('site_steel_plans').set((eb) => ({ state: 'approved', approved_by: toBin(me), approved_at: new Date(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', x.id).where('version', '=', b.expectedVersion).executeTakeFirst();
    if (!Number(u.numUpdatedRows)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile; reload');
    await db.updateTable('site_steel_plans').set({ state: 'superseded' }).where('project_id', '=', x.project_id).where('work_item_id', '=', x.work_item_id).where('state', '=', 'approved').where('id', '!=', x.id).execute();
    await this.audit.record(db, ctx, { action: 'site.steel.plan-approved', objectModule: 'site', objectType: 'steel-plan', objectId: planId, projectId: p.id, changes: { revision: Number(x.revision), buy: json(x.plan, { buy: [] }).buy } });
    return { state: 'approved' };
  }

  /* RD-1: the weight of a section from the shared reference (@pax/domain quantities): a profile by its market name, only
     when the name means exactly one section (never a guess); a plate by its thickness ("PL10", "PL 10 mm", "ورق ۱۰") */
  private weightOf(kind: 'profile' | 'plate', section: string): { perUnit: string | null; label: string | null; issue: 'unknown' | 'ambiguous' | null; candidates: string[] } {
    if (kind === 'plate') {
      const m = /^(?:PL|ورق)\s*-?\s*([0-9۰-۹]+(?:[.,٫][0-9۰-۹]+)?)\s*(?:MM)?$/i.exec(section.trim());
      const t = m ? Number(m[1]!.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[,٫]/, '.')) : NaN;
      if (!(t > 0)) return { perUnit: null, label: null, issue: 'unknown', candidates: [] };
      const subject: Subject = { kind: 'plate', t };
      return { perUnit: kgPerSquareMetre(subject), label: `PL ${t}`, issue: null, candidates: [] };
    }
    const c = parseDesignation(section).filter((x) => x.subject.kind !== 'plate');
    if (c.length !== 1) return { perUnit: null, label: null, issue: c.length ? 'ambiguous' : 'unknown', candidates: c.map((x) => x.label) };
    return { perUnit: kgPerMetre(c[0]!.subject), label: c[0]!.label, issue: null, candidates: [] };
  }
}
