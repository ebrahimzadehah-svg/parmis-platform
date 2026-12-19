/* Quality assurance and control (ADR-049; docs/modules/QUALITY_DESIGN.md). At a project, or a site or plant without one: the
   inspection and test plan of each work, inspection requests and their result, nonconformities with their disposition
   and corrective actions (in the platform's action register), punch items, the dossier of each work and the quality
   indicators. Rules: @pax/domain quality.ts. Separation of duties follows the quality profile's independence control. Nothing is
   deleted: requests are cancelled and nonconformities voided with their reason. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  acceptanceGrid, acceptedCells, acceptedCellsAsOf, blockingHolds, checkNcrStep, requestClash, type KeyedInspection, checkPunchStep, dossier, ncrOpen, ncrTarget, pointStatus, punchTarget, qualityIndicators,
  type Disposition, type InspectionFacts, type InspectionResult, type ItpPoint, type NcrState, type PunchCategory, type PunchState,
} from '@pax/domain';
import type { ActionDetailsBody, ExtensionBody, HseActionStepBody, InspectionBody, InspectionResultBody, ItpBody, NcrBody, NcrDetailsBody, NcrStepBody, PunchBody, RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService, ProfileService } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';
import { DocumentsService } from '../../documents/public-api';
import { NotificationService } from '../../notification/public-api';
import { NumberingService } from '../../numbering/public-api';
import { SiteDayRegistry, SiteService } from '../../site/public-api';
import { CapaService } from '../../workflow/public-api';
import { EngineeringService } from '../../engineering/public-api';
import { OutboxService } from '../../jobs/public-api';
import { ProgressCellRegistry } from '../../project-controls/public-api';

type Row = Record<string, any>;
export type Where = { projectId?: string | null; unitId?: string | null };
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const iso = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const denied = (m: string) => new ProblemException(403, 'permission-denied', m);
const invalid = (m: string, path: string) => new ProblemException(400, 'validation', m, {}, [{ path, message: 'invalid' }]);
const state = (m: string) => new ProblemException(409, 'invalid-state', m);
const P = { view: 'quality.record.view', request: 'quality.record.request', manage: 'quality.record.manage' } as const;
const OWNER = (type: string, id: string) => ({ module: 'quality', type, id });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOSED = ['effective', 'partially-effective', 'completed', 'superseded', 'cancelled'];
export type Access = { db: Kysely<any>; me: string; view: boolean; request: boolean; manage: boolean; place: { projectId: string | null; unitId: string | null; legalEntityId: string | null; orgUnitId: string | null; code: string; name: string } };
type Step = { at: string; by: string; step: string; note: string | null };

@Injectable()
export class QualityService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(ProfileService) private readonly profiles: ProfileService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CapaService) private readonly capa: CapaService,
    @Inject(NumberingService) private readonly numbering: NumberingService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(EngineeringService) private readonly engineering: EngineeringService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(ProgressCellRegistry) cells: ProgressCellRegistry,
    @Inject(SiteDayRegistry) day: SiteDayRegistry,
  ) {
    /* PC-x: project controls reads the accepted cells (less those under an open nonconformity) through here */
    cells.registerQuality({ acceptedCellsOf: (db, p, w) => this.acceptedCellsOf(db, p, w) });
    /* F-020: the day's inspections and nonconformities, shown in the daily report of the project */
    day.registerQuality({ items: (db, p, d) => this.dayItems(db, p, d) });
  }
  /* F-020 (legacy drQcForms): inspections requested or inspected, nonconformities raised or closed on a day (UTC day of
     the instant); read only by site */
  async dayItems(db: Kysely<any>, projectId: string, date: string) {
    const from = `${date} 00:00:00`; const to = `${date} 23:59:59.999`;
    const ins = await db.selectFrom('qc_inspections').select(['id', 'number', 'work_label', 'location', 'state', 'result', 'requested_at', 'inspected_at']).where('project_id', '=', toBin(projectId))
      .where((eb) => eb.or([eb.and([eb('requested_at', '>=', from), eb('requested_at', '<=', to)]), eb.and([eb('inspected_at', '>=', from), eb('inspected_at', '<=', to)])])).orderBy('number').limit(200).execute() as Record<string, any>[];
    const ncr = await db.selectFrom('qc_ncrs').select(['id', 'number', 'title', 'state', 'severity', 'raised_at', 'closed_at']).where('project_id', '=', toBin(projectId))
      .where((eb) => eb.or([eb.and([eb('raised_at', '>=', from), eb('raised_at', '<=', to)]), eb.and([eb('closed_at', '>=', from), eb('closed_at', '<=', to)])])).orderBy('number').limit(200).execute() as Record<string, any>[];
    return [
      ...ins.map((x) => ({ kind: 'inspection', ref: x.number ?? null, title: [x.work_label, x.location].filter(Boolean).join(' · ') || '—', state: x.result ?? x.state, link: null })),
      ...ncr.map((x) => ({ kind: 'ncr', ref: x.number ?? null, title: x.title, state: x.state, link: `/quality/ncr/${fromBin(x.id)}` })),
    ];
  }
  /* ADR-089: the reference documents named by points, as engineering knows them now (current revision, usable) */
  private async references(db: Kysely<any>, ids: string[]) {
    const out: Record<string, { number: string; title: string; currentRevisionId: string | null; currentCode: string | null; usable: boolean }> = {};
    for (const id of [...new Set(ids)]) { const r = await this.engineering.reference(db, id).catch(() => null); if (r) out[id] = { number: r.number, title: r.title, currentRevisionId: r.currentRevisionId, currentCode: r.currentCode, usable: r.usable }; }
    return out;
  }

  /* ---------------------------------------------------------------- access */
  dbOf(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext) { if (ctx.actor.kind !== 'user') throw denied('Quality records are written by people'); return ctx.actor.userId; }
  /* the rights at a place; with neither project nor site, the company itself (templates, company-wide audits) */
  async access(ctx: RequestContext, w: Where): Promise<Access> {
    const me = this.me(ctx);
    const db = this.database.tenant(ctx);
    let place: Access['place'];
    if (!w.projectId && !w.unitId) {
      place = { projectId: null, unitId: null, legalEntityId: null, orgUnitId: null, code: 'QA', name: '' };
    } else if (w.projectId) {
      const p = await this.company.getProject(ctx, w.projectId);
      place = { projectId: p.id, unitId: p.operationalUnitId ?? null, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId, code: p.code, name: p.name };
    } else {
      const u = await db.selectFrom('core_operational_units').select(['code', 'name', 'legal_entity_id', 'org_unit_id']).where('id', '=', toBin(w.unitId!)).executeTakeFirst();
      if (!u) throw notFound();
      place = { projectId: null, unitId: w.unitId!, legalEntityId: fromBin(u.legal_entity_id), orgUnitId: u.org_unit_id ? fromBin(u.org_unit_id) : null, code: u.code, name: u.name };
    }
    const scope = { projectId: place.projectId, legalEntityId: place.legalEntityId, orgUnitId: place.orgUnitId, operationalUnitId: place.unitId } as never;
    const ok = async (perm: string) => (await this.authz.check(ctx, perm, scope)).allowed;
    const manage = await ok(P.manage);
    const request = manage || (await ok(P.request));
    const view = request || (await ok(P.view));
    if (!view) throw denied('Not on this place\'s quality records');
    return { db, me, view, request, manage, place };
  }
  whereOf(r: Row): Where { return r.project_id ? { projectId: fromBin(r.project_id) } : r.operational_unit_id ? { unitId: fromBin(r.operational_unit_id) } : {}; }
  at(a: Access) {
    return (q: any) => (a.place.projectId ? q.where('project_id', '=', toBin(a.place.projectId)) : a.place.unitId ? q.where('operational_unit_id', '=', toBin(a.place.unitId)).where('project_id', 'is', null) : q.where('project_id', 'is', null).where('operational_unit_id', 'is', null));
  }
  placeCols(a: Access) {
    return { project_id: a.place.projectId ? toBin(a.place.projectId) : null, operational_unit_id: a.place.unitId ? toBin(a.place.unitId) : null, legal_entity_id: a.place.legalEntityId ? toBin(a.place.legalEntityId) : null, org_unit_id: a.place.orgUnitId ? toBin(a.place.orgUnitId) : null };
  }
  async independent(a: Access) { return (await this.profiles.effective(a.db, 'quality', { projectId: a.place.projectId, unitId: a.place.projectId ? null : a.place.unitId })).active('quality.independent-verification'); }
  async names(ids: string[]) { const n = await this.identity.namesOf([...new Set(ids.filter((x) => UUID_RE.test(x)))]); return Object.fromEntries([...n].map(([k, v]) => [k, v.displayName ?? null])); }
  private workKey(r: Row) { return r.work_item_id ? `i:${fromBin(r.work_item_id)}` : `l:${r.work_label ?? ''}`; }
  workOf(b: { workItemId?: string | null; workLabel?: string | null }) {
    if (!b.workItemId && !b.workLabel?.trim()) return null;
    return { work_item_id: b.workItemId ? toBin(b.workItemId) : null, work_label: b.workItemId ? null : b.workLabel!.trim() };
  }
  async number(trx: Kysely<any>, a: Access, type: 'inspection' | 'ncr' | 'punch' | 'checklist' | 'audit' | 'receiving', id: string) {
    const tag = ({ inspection: 'IR', ncr: 'NCR', punch: 'PL', checklist: 'CL', audit: 'QA', receiving: 'MIR' } as const)[type];
    return this.numbering.next(trx, {
      documentType: `qc.${type}`, scope: { projectId: a.place.projectId, operationalUnitId: a.place.projectId ? null : a.place.unitId, legalEntityId: a.place.legalEntityId, orgUnitId: a.place.orgUnitId }, date: today(), vars: { PRJ: a.place.code }, owner: { module: 'quality', type, id },
      fallback: { scope: a.place.projectId ? { type: 'project', id: a.place.projectId } : a.place.unitId ? { type: 'operational-unit', id: a.place.unitId } : { type: 'company', id: null }, pattern: a.place.projectId || a.place.unitId ? `{PRJ}-${tag}-{SEQ:4}` : `${tag}-{SEQ:4}`, reset: 'never', calendar: 'persian', assignOn: 'submit' },
    });
  }
  hist(r: Row, by: string, step: string, note: string | null): string { return JSON.stringify([...json<Step[]>(r.history, []), { at: new Date().toISOString(), by, step, note }].slice(-80)); }

  /* ---------------------------------------------------------------- views */
  private pointView(r: Row): ItpPoint & { reference: string | null; referenceDocumentId: string | null; criteria: string | null; responsible: string | null; record: string | null; workKey: string } {
    return { id: fromBin(r.id), seq: Number(r.seq), type: r.type, title: r.title, active: Boolean(r.active), reference: r.reference ?? null, referenceDocumentId: r.reference_document_id ? fromBin(r.reference_document_id) : null, criteria: r.criteria ?? null, responsible: r.responsible ?? null, record: r.record ?? null, workKey: this.workKey(r) };
  }
  private inspectionView(r: Row) {
    return {
      id: fromBin(r.id), number: r.number ?? null, workKey: this.workKey(r), workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, workLabel: r.work_label ?? null, pointIds: json<string[]>(r.point_ids, []),
      location: r.location ?? null, quantity: r.quantity === null ? null : Number(r.quantity), plannedAt: iso(r.planned_at), state: r.state as InspectionFacts['state'], result: (r.result ?? null) as InspectionResult | null,
      round: Number(r.round), previousId: r.previous_id ? fromBin(r.previous_id) : null, holdOverride: r.hold_override ?? null, requestedBy: fromBin(r.requested_by), requestedAt: iso(r.requested_at)!,
      referenceRevisionId: r.reference_revision_id ? fromBin(r.reference_revision_id) : null,
      /* Q-x: the component and the places (location or tag ids) it covers */
      componentId: r.component_id ? fromBin(r.component_id) : null, places: json<string[]>(r.places, []), placeKind: (r.place_kind ?? null) as 'location' | 'tag' | null,
      inspectedBy: r.inspected_by ? fromBin(r.inspected_by) : null, inspectorName: r.inspector_name ?? null, inspectorOrg: r.inspector_org ?? null, inspectedAt: iso(r.inspected_at), comments: r.comments ?? null, version: Number(r.version),
    };
  }
  private ncrView(r: Row) {
    return {
      id: fromBin(r.id), number: r.number ?? null, workKey: this.workKey(r), workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, workLabel: r.work_label ?? null, inspectionId: r.inspection_id ? fromBin(r.inspection_id) : null,
      source: r.source, severity: r.severity, title: r.title, description: r.description ?? null, requirement: r.requirement ?? null, containment: r.containment ?? null,
      disposition: (r.disposition ?? null) as Disposition | null, dispositionNote: r.disposition_note ?? null, clientApproval: r.client_approval ?? null, cause: r.cause ?? null,
      cost: r.cost === null || r.cost === undefined ? null : Number(r.cost), currency: r.currency ?? null, state: r.state as NcrState, supplier: r.supplier ?? null,
      raisedBy: fromBin(r.raised_by), raisedAt: iso(r.raised_at)!, approvedBy: r.approved_by ? fromBin(r.approved_by) : null, verifiedBy: r.verified_by ? fromBin(r.verified_by) : null, closedAt: iso(r.closed_at), voidReason: r.void_reason ?? null,
      projectId: r.project_id ? fromBin(r.project_id) : null, unitId: r.operational_unit_id ? fromBin(r.operational_unit_id) : null, history: json<Step[]>(r.history, []), version: Number(r.version),
    };
  }
  private punchView(r: Row) {
    return {
      id: fromBin(r.id), number: r.number ?? null, workKey: this.workKey(r), workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, workLabel: r.work_label ?? null, area: r.area ?? null, category: r.category as PunchCategory,
      description: r.description, owner: r.owner_user_id ? fromBin(r.owner_user_id) : null, ownerName: r.owner_name ?? null, dueOn: day(r.due_on), state: r.state as PunchState,
      overdue: (r.state === 'open' || r.state === 'ready') && !!r.due_on && day(r.due_on)! < today(), createdAt: iso(r.created_at)!, closedBy: r.closed_by ? fromBin(r.closed_by) : null, closedAt: iso(r.closed_at), history: json<Step[]>(r.history, []),
    };
  }

  /* the register of a place: its works with their dossier, the requests, nonconformities and punch items, the indicators */
  async register(ctx: RequestContext, w: Where) {
    const a = await this.access(ctx, w);
    const sel = (t: string) => this.at(a)(a.db.selectFrom(t).selectAll()).execute() as Promise<Row[]>;
    const [pts, irs, ncrs, punch] = await Promise.all([sel('qc_itp_points'), sel('qc_inspections'), sel('qc_ncrs'), sel('qc_punch_items')]);
    const items = a.place.projectId ? (await this.site.items(a.db, a.place.projectId).catch(() => [])).filter((x) => x.active) : [];
    const points = pts.map((r) => this.pointView(r)).sort((x, y) => x.seq - y.seq);
    const inspections = irs.map((r) => this.inspectionView(r)).sort((x, y) => y.requestedAt.localeCompare(x.requestedAt));
    const ncrList = ncrs.map((r) => this.ncrView(r)).sort((x, y) => y.raisedAt.localeCompare(x.raisedAt));
    const punchList = punch.map((r) => this.punchView(r)).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    const keys = new Map<string, { key: string; workItemId: string | null; label: string; number: string | null }>();
    for (const i of items) keys.set(`i:${i.id}`, { key: `i:${i.id}`, workItemId: i.id, label: i.title, number: i.number });
    for (const x of [...points, ...inspections, ...ncrList, ...punchList]) if (!keys.has(x.workKey)) {
      const item = x.workKey.startsWith('i:') ? items.find((i) => `i:${i.id}` === x.workKey) : null;
      keys.set(x.workKey, { key: x.workKey, workItemId: x.workKey.startsWith('i:') ? x.workKey.slice(2) : null, label: item?.title ?? (x.workKey.startsWith('l:') ? x.workKey.slice(2) : '—'), number: item?.number ?? null });
    }
    const works = [...keys.values()].map((k) => {
      const wp = points.filter((p) => p.workKey === k.key);
      const d = dossier(wp, inspections.filter((i) => i.workKey === k.key), ncrList.filter((n) => n.workKey === k.key), punchList.filter((p) => p.workKey === k.key));
      /* AUD-002-OBS-02: the records attached to no work are one row, said so, after the works */
      return { ...k, unassigned: k.key === 'l:', dossier: d };
    }).sort((x, y) => Number(x.unassigned) - Number(y.unassigned)).filter((x) => x.dossier.points > 0 || inspections.some((i) => i.workKey === x.key) || ncrList.some((n) => n.workKey === x.key) || punchList.some((p) => p.workKey === x.key) || x.workItemId);
    const indicators = qualityIndicators({ inspections, ncrs: ncrList.map((n) => ({ state: n.state, severity: n.severity, raisedAt: n.raisedAt, closedAt: n.closedAt })), punch: punchList, now: new Date().toISOString() });
    /* ADR-089: each inspection done against a revision that a later one has replaced since says so */
    const refs = await this.references(a.db, points.map((p) => p.referenceDocumentId).filter((x): x is string => !!x));
    const stale = (i: { pointIds: string[]; referenceRevisionId: string | null }) => { const d = points.find((p) => i.pointIds.includes(p.id) && p.referenceDocumentId)?.referenceDocumentId; const cur = d ? refs[d]?.currentRevisionId : null; return !!(i.referenceRevisionId && cur && cur !== i.referenceRevisionId); };
    return {
      references: refs, staleInspections: inspections.filter(stale).map((i) => i.id),
      place: a.place, works, points, inspections, ncrs: ncrList.map(({ history, ...n }) => { void history; return n; }), punch: punchList.map(({ history, ...p }) => { void history; return p; }), indicators,
      can: { view: a.view, request: a.request, manage: a.manage, independent: await this.independent(a) }, me: a.me,
      names: await this.names([...inspections.flatMap((i) => [i.requestedBy, i.inspectedBy ?? '']), ...ncrList.map((n) => n.raisedBy), ...punchList.flatMap((p) => [p.owner ?? '', p.closedBy ?? ''])]),
    };
  }

  /* ---------------------------------------------------------------- inspection and test plan */
  async savePlan(ctx: RequestContext, w: Where, b: ItpBody): Promise<void> {
    const a = await this.access(ctx, w);
    if (!a.manage) throw denied('Quality control writes the inspection and test plans');
    const work = this.workOf(b);
    if (!work) throw invalid('Name the work', 'workItemId');
    const cur = await this.at(a)(a.db.selectFrom('qc_itp_points').selectAll()).where((eb: any) => (work.work_item_id ? eb('work_item_id', '=', work.work_item_id) : eb('work_label', '=', work.work_label))).execute() as Row[];
    const now = instant(new Date());
    for (const p of b.points) if (p.referenceDocumentId) {
      const ref = await this.engineering.reference(a.db, p.referenceDocumentId).catch(() => null);
      if (!ref || ref.projectId !== a.place.projectId) throw invalid('The reference document is not one of this project\'s documents', 'referenceDocumentId');
    }
    await a.db.transaction().execute(async (trx) => {
      const kept = new Set<string>();
      for (const [i, p] of b.points.entries()) {
        const values = { seq: i + 1, type: p.type, title: p.title, reference: p.reference ?? null, reference_document_id: p.referenceDocumentId ? toBin(p.referenceDocumentId) : null, criteria: p.criteria ?? null, responsible: p.responsible ?? null, record: p.record ?? null, active: true, updated_by: toBin(a.me), updated_at: now };
        const old = p.id ? cur.find((r) => fromBin(r.id) === p.id) : undefined;
        if (old) { kept.add(p.id!); await trx.updateTable('qc_itp_points').set((eb) => ({ ...values, version: eb('version', '+', 1) })).where('id', '=', old.id).execute(); }
        else await trx.insertInto('qc_itp_points').values({ id: toBin(uuidv7()), ...this.placeCols(a), ...work, ...values, created_by: toBin(a.me) }).execute();
      }
      /* a removed point is kept inactive: requests that named it still read it */
      for (const r of cur) if (!kept.has(fromBin(r.id)) && r.active) await trx.updateTable('qc_itp_points').set({ active: false, updated_by: toBin(a.me), updated_at: now }).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'quality.itp.saved', objectModule: 'quality', objectType: 'itp', projectId: a.place.projectId ?? undefined, changes: { work: b.workItemId ?? b.workLabel, points: b.points.length, holds: b.points.filter((p) => p.type === 'H').length } });
    });
  }

  /* ---------------------------------------------------------------- inspection requests */
  private async facts(a: Access, workKeyRow: { work_item_id: Buffer | null; work_label: string | null }) {
    const byWork = (q: any) => (workKeyRow.work_item_id ? q.where('work_item_id', '=', workKeyRow.work_item_id) : q.where('work_label', '=', workKeyRow.work_label));
    const points = (await byWork(this.at(a)(a.db.selectFrom('qc_itp_points').selectAll())).execute() as Row[]).map((r) => this.pointView(r));
    const inspections = (await byWork(this.at(a)(a.db.selectFrom('qc_inspections').selectAll())).execute() as Row[]).map((r) => this.inspectionView(r));
    return { points, inspections };
  }
  async request(ctx: RequestContext, w: Where, b: InspectionBody): Promise<{ id: string; number: string }> {
    const a = await this.access(ctx, w);
    if (!a.request) throw denied('Requesting an inspection needs the right to request quality inspections');
    const work = this.workOf(b);
    if (!work) throw invalid('Name the work', 'workItemId');
    const { points, inspections } = await this.facts(a, work);
    const unknown = b.pointIds.filter((id) => !points.some((p) => p.id === id && p.active));
    if (unknown.length) throw invalid('These points are not in the plan of this work', 'pointIds');
    let round = 1;
    if (b.previousId) {
      const prev = inspections.find((i) => i.id === b.previousId);
      if (!prev || prev.result !== 'rejected') throw state('A new round follows a rejected inspection');
      round = prev.round + 1;
    }
    /* Q-x: a work measured by place names the component and the places it asks to inspect (a new round repeats the
       rejected request's own unless it names others); a cell already accepted or already waiting is not asked again */
    const keys = await this.keysOf(a, work, b, b.previousId ? inspections.find((i) => i.id === b.previousId) ?? null : null, inspections);
    const holds = blockingHolds(points, b.pointIds, inspections);
    if (holds.length) {
      if (!a.manage || !b.holdOverride?.trim()) throw new ProblemException(409, 'hold-point', `Hold point not released: ${holds.map((h) => h.title).join(", ")}`, {}, holds.map((h) => ({ path: `holds.${h.id}`, message: h.title })));
    }
    /* ADR-089: the revision of the reference document current when the inspection is asked: a later revision is flagged */
    const refDoc = points.find((p) => b.pointIds.includes(p.id) && p.referenceDocumentId)?.referenceDocumentId ?? null;
    const refRev = refDoc ? (await this.engineering.reference(a.db, refDoc).catch(() => null))?.currentRevisionId ?? null : null;
    const id = uuidv7();
    return a.db.transaction().execute(async (trx) => {
      /* audit QX-02: requests on one work are serialised (its row locked) and the clash is checked again inside */
      if (keys && a.place.projectId && work.work_item_id) {
        await this.site.lockItem(trx, a.place.projectId, fromBin(work.work_item_id));
        const now = (await this.at(a)(trx.selectFrom('qc_inspections').selectAll()).where('work_item_id', '=', work.work_item_id).execute() as Row[]).map((r) => this.inspectionView(r));
        this.clashOf(now, keys, !!b.reinspect?.trim());
      }
      const number = await this.number(trx, a, 'inspection', id);
      await trx.insertInto('qc_inspections').values({
        id: toBin(id), ...this.placeCols(a), ...work, number, point_ids: JSON.stringify(b.pointIds), reference_revision_id: refRev ? toBin(refRev) : null, location: b.location ?? null, component_id: keys?.componentId ? toBin(keys.componentId) : null, places: keys ? JSON.stringify(keys.places) : null, place_kind: keys?.kind ?? null, quantity: b.quantity ?? null, planned_at: b.plannedAt ? instant(new Date(b.plannedAt)) : null,
        state: 'requested', round, previous_id: b.previousId ? toBin(b.previousId) : null, hold_override: holds.length ? b.holdOverride!.trim() : null,
        requested_by: toBin(a.me), requested_at: instant(new Date()), history: JSON.stringify([{ at: new Date().toISOString(), by: a.me, step: b.reinspect?.trim() ? 'reinspect' : 'request', note: [holds.length ? b.holdOverride : null, b.reinspect?.trim() || null].filter(Boolean).join(' · ') || null }]), created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'quality.inspection.requested', objectModule: 'quality', objectType: 'inspection', objectId: id, projectId: a.place.projectId ?? undefined, changes: { points: b.pointIds.length, round, holdOverride: holds.length ? b.holdOverride : null, component: keys?.componentId ?? null, places: keys?.places.length ?? 0 } });
      const qc = await this.company.holdersOf(trx, 'qc-engineer', { projectId: a.place.projectId, legalEntityId: a.place.legalEntityId, orgUnitId: a.place.orgUnitId, operationalUnitId: a.place.unitId } as never);
      for (const u of qc.filter((x) => x !== a.me).slice(0, 20)) await this.notifications.notify(trx, { recipientUserId: u, kind: 'quality.inspection', title: number, body: b.plannedAt ?? undefined, link: this.link(a) });
      return { id, number };
    });
  }
  /* Q-x: the part and places named for a work measured by place (validated, a parent standing for its leaves), or null for
     a work measured by quantity or by label */
  private async resolveKeys(a: Access, work: { work_item_id: Buffer | null; work_label: string | null }, b: { componentId?: string | null; locationIds?: string[] | null; tags?: string[] | null }): Promise<{ componentId: string | null; places: string[]; kind: 'location' | 'tag'; codes: Map<string, string> } | null> {
    const named = !!(b.componentId || b.locationIds?.length || b.tags?.length);
    if (!work.work_item_id || !a.place.projectId) { if (named) throw new ProblemException(422, 'not-keyed', 'Only a work of the site measured by place takes locations or tags', {}, [{ path: 'workItemId', message: 'not-keyed' }]); return null; }
    const m = await this.site.measureOf(a.db, a.place.projectId, fromBin(work.work_item_id));
    if (!m || m.trackedBy === 'quantity') { if (named) throw new ProblemException(422, 'not-keyed', 'This work is measured by quantity, not by place', {}, [{ path: 'workItemId', message: 'not-keyed' }]); return null; }
    const codes = new Map(m.places.map((p) => [p.id, p.code]));
    const componentId = b.componentId ?? null;
    if (componentId && !m.components.some((c) => c.id === componentId)) throw new ProblemException(422, 'unknown-component', `Not a part of work ${m.number}`, {}, [{ path: 'componentId', message: 'unknown' }]);
    if (!componentId && m.components.length) throw new ProblemException(422, 'component-required', `Work ${m.number}: say which part`, {}, [{ path: 'componentId', message: 'required' }]);
    const resolved = await this.site.resolvePlaces(a.db, a.place.projectId, fromBin(work.work_item_id), { locationIds: b.locationIds, tags: b.tags });
    return { componentId, places: resolved.ids, kind: resolved.kind, codes };
  }
  /* the cells a request may not name: waiting already, or accepted unless it is a re-inspection (audit QX-01) */
  private clashOf(inspections: KeyedInspection[], keys: { componentId: string | null; places: string[]; codes: Map<string, string> }, reinspect: boolean) {
    const clash = requestClash(inspections, keys.componentId, keys.places, reinspect);
    if (!clash.accepted.length && !clash.requested.length) return;
    const list = [...clash.accepted.map((x) => ({ path: 'accepted', message: keys.codes.get(x) ?? x })), ...clash.requested.map((x) => ({ path: 'requested', message: keys.codes.get(x) ?? x }))];
    throw new ProblemException(409, clash.requested.length ? 'already-requested' : 'already-accepted', `${list.length} place(s) are already ${clash.requested.length ? 'waiting for their inspection' : 'accepted (a re-inspection gives its reason)'}`, {}, list.slice(0, 100));
  }
  /* Q-x: the keys of a request on a work measured by place: a new round repeats the rejected request's own unless it names others */
  private async keysOf(a: Access, work: { work_item_id: Buffer | null; work_label: string | null }, b: InspectionBody, prev: { componentId: string | null; places: string[]; placeKind: 'location' | 'tag' | null } | null, inspections: KeyedInspection[]): Promise<{ componentId: string | null; places: string[]; kind: 'location' | 'tag'; codes: Map<string, string> } | null> {
    const named = !!(b.componentId || b.locationIds?.length || b.tags?.length);
    let keys: { componentId: string | null; places: string[]; kind: 'location' | 'tag'; codes: Map<string, string> } | null;
    if (prev && !named && prev.places.length && work.work_item_id && a.place.projectId) {
      const m = await this.site.measureOf(a.db, a.place.projectId, fromBin(work.work_item_id));
      keys = { componentId: prev.componentId, places: prev.places, kind: prev.placeKind ?? 'location', codes: new Map((m?.places ?? []).map((p) => [p.id, p.code])) };
    } else keys = await this.resolveKeys(a, work, b);
    if (!keys) return null;
    const reinspect = !!b.reinspect?.trim();
    if (reinspect && !a.manage) throw denied('Quality control asks a re-inspection of accepted places');
    this.clashOf(inspections, keys, reinspect);
    return keys;
  }
  /* the cells held by open nonconformities of a work (audit QX-01): no credit until they are closed */
  private async holdsOf(db: Kysely<any>, workItemId: string) {
    const rows = await db.selectFrom('qc_ncrs').select(['component_id', 'places']).where('work_item_id', '=', toBin(workItemId)).where('places', 'is not', null).where('state', 'not in', ['closed', 'void']).execute() as Row[];
    return rows.map((r) => ({ componentId: r.component_id ? fromBin(r.component_id) : null, places: json<string[]>(r.places, []) }));
  }
  /* Q-x: the acceptance grid of a work measured by place: every (component × place) done on site, asked, accepted or
     rejected, and per hold-point component the done places waiting for an inspection */
  async acceptance(ctx: RequestContext, w: Where, workItemId: string) {
    const a = await this.access(ctx, w);
    if (!a.place.projectId) throw notFound();
    const m = await this.site.measureOf(a.db, a.place.projectId, workItemId);
    if (!m) throw notFound();
    if (m.trackedBy === 'quantity') return { trackedBy: m.trackedBy, components: m.components, places: m.places, cells: {}, counts: { done: 0, accepted: 0, requested: 0, rejected: 0, waiting: 0, ncr: 0 }, waiting: {} };
    const inspections = (await this.at(a)(a.db.selectFrom('qc_inspections').selectAll()).where('work_item_id', '=', toBin(workItemId)).execute() as Row[]).map((r) => this.inspectionView(r));
    const grid = acceptanceGrid({ components: m.components, places: m.places.map((p) => p.id), done: await this.site.doneCells(a.db, a.place.projectId, workItemId), inspections, holds: await this.holdsOf(a.db, workItemId) });
    return { trackedBy: m.trackedBy, components: m.components, places: m.places, ...grid };
  }
  /** for project controls (PC-x), the truth of acceptance: the accepted cells "componentId|place" of a work item, less those
      held by an open nonconformity; no rights are checked here (the caller has its own). PC-x counts only the places still
      in site.measureOf (audit QX-05) */
  async acceptedCellsOf(db: Kysely<any>, projectId: string, workItemId: string): Promise<Set<string>> {
    const rows = await db.selectFrom('qc_inspections').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('places', 'is not', null).execute() as Row[];
    return acceptedCells(rows.map((r) => this.inspectionView(r)), await this.holdsOf(db, workItemId));
  }
  /** F-11b (contracts): the accepted cells as they stood at the end of `asOf` (results recorded by then; nonconformities
      holding from their raising until their closing or voiding) */
  async acceptedCellsAt(db: Kysely<any>, projectId: string, workItemId: string, asOf: string, country?: string | null): Promise<Set<string>> {
    const rows = await db.selectFrom('qc_inspections').selectAll().where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).where('places', 'is not', null).execute() as Row[];
    const ncrs = await db.selectFrom('qc_ncrs').select(['component_id', 'places', 'state', 'raised_at', 'closed_at', 'updated_at']).where('work_item_id', '=', toBin(workItemId)).where('places', 'is not', null).execute() as Row[];
    const holds = ncrs.map((n) => ({ componentId: n.component_id ? fromBin(n.component_id) : null, places: json<string[]>(n.places, []), from: iso(n.raised_at), until: n.state === 'closed' ? iso(n.closed_at) : n.state === 'void' ? iso(n.updated_at) : null }));
    return acceptedCellsAsOf(rows.map((r) => this.inspectionView(r)), holds, asOf, country);
  }
  link(a: Access) { return a.place.projectId ? `/p/${a.place.projectId}?tab=quality` : a.place.unitId ? `/u/${a.place.unitId}?tab=quality` : '/quality'; }

  private async inspectionRow(ctx: RequestContext, id: string) {
    const r = await this.database.tenant(ctx).selectFrom('qc_inspections').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.access(ctx, this.whereOf(r)).catch(() => { throw notFound(); });
    return { r, a };
  }
  async result(ctx: RequestContext, id: string, b: InspectionResultBody): Promise<{ ncrId: string | null }> {
    const { r, a } = await this.inspectionRow(ctx, id);
    if (!a.manage) throw denied('Quality control records the result');
    if (r.state !== 'requested') throw state('This request is not waiting for its inspection');
    if ((await this.independent(a)) && fromBin(r.requested_by) === a.me) throw denied('Nobody records the result of their own request');
    if (b.result !== 'accepted' && !b.comments?.trim()) throw invalid('Give the comments of the inspection', 'comments');
    let ncrId: string | null = null;
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('qc_inspections').set((eb) => ({ state: 'inspected', result: b.result, inspected_by: toBin(a.me), inspector_name: b.inspectorName ?? null, inspector_org: b.inspectorOrg ?? null, inspected_at: instant(new Date()), comments: b.comments ?? null,
        history: this.hist(r, a.me, `result:${b.result}`, b.comments ?? null), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'quality.inspection.inspected', objectModule: 'quality', objectType: 'inspection', objectId: id, projectId: a.place.projectId ?? undefined, changes: { result: b.result, inspector: b.inspectorName ?? null } });
      if (fromBin(r.requested_by) !== a.me) await this.notifications.notify(trx, { recipientUserId: fromBin(r.requested_by), kind: 'quality.result', title: r.number ?? '', body: b.result, link: this.link(a) });
      /* Q-x: an acceptance of places is told (project controls gives credit to the accepted cells of a hold-point part) */
      const places = json<string[]>(r.places, []);
      /* audit QX-04: a rejection of places is told too (it may take back an earlier acceptance) */
      if (b.result === 'rejected' && places.length && a.place.projectId) await this.outbox.publish(trx, ctx, { type: 'quality.inspection.rejected', aggregateType: 'inspection', aggregateId: id, payload: { projectId: a.place.projectId, workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, componentId: r.component_id ? fromBin(r.component_id) : null, placeKind: r.place_kind ?? null, places, number: r.number ?? null } });
      if (b.result !== 'rejected' && places.length && a.place.projectId) await this.outbox.publish(trx, ctx, { type: 'quality.inspection.accepted', aggregateType: 'inspection', aggregateId: id, payload: { projectId: a.place.projectId, workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, componentId: r.component_id ? fromBin(r.component_id) : null, placeKind: r.place_kind ?? null, places, result: b.result, number: r.number ?? null } });
      if (b.result === 'rejected' && b.raiseNcr) {
        ncrId = await this.insertNcr(trx, ctx, a, { workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, workLabel: r.work_label, inspectionId: id, source: 'inspection', severity: 'major', title: `${r.number}: ${b.comments!.slice(0, 250)}`, description: b.comments ?? null, requirement: null, containment: null });
        /* the nonconformity covers the same part and places */
        if (places.length) await trx.updateTable('qc_ncrs').set({ component_id: r.component_id ?? null, places: JSON.stringify(places), place_kind: r.place_kind ?? null }).where('id', '=', toBin(ncrId)).execute();
      }
    });
    return { ncrId };
  }
  async cancelInspection(ctx: RequestContext, id: string, note: string | null): Promise<void> {
    const { r, a } = await this.inspectionRow(ctx, id);
    if (!(a.manage || fromBin(r.requested_by) === a.me)) throw denied('Its requester or quality control cancels it');
    if (r.state !== 'requested') throw state('Only a waiting request is cancelled');
    if (!note?.trim()) throw invalid('Give the reason', 'note');
    await a.db.updateTable('qc_inspections').set((eb) => ({ state: 'cancelled', history: this.hist(r, a.me, 'cancel', note), updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
    await this.audit.record(a.db, ctx, { action: 'quality.inspection.cancelled', objectModule: 'quality', objectType: 'inspection', objectId: id, projectId: a.place.projectId ?? undefined, changes: { note } });
  }

  /* ---------------------------------------------------------------- nonconformities */
  async insertNcr(trx: Kysely<any>, ctx: RequestContext, a: Access, b: Omit<NcrBody, 'fileIds'> & { supplier?: string | null; receivingId?: string | null }): Promise<string> {
    const id = uuidv7();
    const number = await this.number(trx, a, 'ncr', id);
    await trx.insertInto('qc_ncrs').values({
      id: toBin(id), ...this.placeCols(a), work_item_id: b.workItemId ? toBin(b.workItemId) : null, work_label: b.workItemId ? null : b.workLabel?.trim() || null, number, inspection_id: b.inspectionId ? toBin(b.inspectionId) : null,
      supplier: b.supplier ?? null, receiving_id: b.receivingId ? toBin(b.receivingId) : null, source: b.source, severity: b.severity, title: b.title, description: b.description ?? null, requirement: b.requirement ?? null, containment: b.containment ?? null, state: 'open',
      raised_by: toBin(a.me), raised_at: instant(new Date()), history: JSON.stringify([{ at: new Date().toISOString(), by: a.me, step: 'raise', note: null }]), created_by: toBin(a.me), updated_by: toBin(a.me),
    }).execute();
    await this.audit.record(trx, ctx, { action: 'quality.ncr.raised', objectModule: 'quality', objectType: 'ncr', objectId: id, projectId: a.place.projectId ?? undefined, changes: { severity: b.severity, source: b.source, number } });
    const qc = await this.company.holdersOf(trx, 'qc-engineer', { projectId: a.place.projectId, legalEntityId: a.place.legalEntityId, orgUnitId: a.place.orgUnitId, operationalUnitId: a.place.unitId } as never);
    for (const u of qc.filter((x) => x !== a.me).slice(0, 20)) await this.notifications.notify(trx, { recipientUserId: u, kind: 'quality.ncr', title: `${number} — ${b.title}`, body: b.severity, link: `/quality/ncr/${id}` });
    return id;
  }
  async raiseNcr(ctx: RequestContext, w: Where, b: NcrBody): Promise<{ id: string }> {
    const a = await this.access(ctx, w);
    if (!a.request) throw denied('Raising a nonconformity needs the right to request quality inspections');
    /* audit QX-01: a nonconformity on places of a work measured by place holds them (no credit until it is closed) */
    const work = this.workOf(b);
    /* places are optional on a nonconformity: one on the work as a whole holds no cell */
    const keys = work && (b.componentId || b.locationIds?.length || b.tags?.length) ? await this.resolveKeys(a, work, b) : null;
    return a.db.transaction().execute(async (trx) => {
      const { componentId: _c, locationIds: _l, tags: _t, ...rest } = b; void _c; void _l; void _t;
      const id = await this.insertNcr(trx, ctx, a, rest as NcrBody);
      if (keys) {
        await trx.updateTable('qc_ncrs').set({ component_id: keys.componentId ? toBin(keys.componentId) : null, places: JSON.stringify(keys.places), place_kind: keys.kind }).where('id', '=', toBin(id)).execute();
        await this.outbox.publish(trx, ctx, { type: 'quality.cells.changed', aggregateType: 'ncr', aggregateId: id, payload: { projectId: a.place.projectId, workItemId: b.workItemId ?? null, componentId: keys.componentId, places: keys.places, held: true } });
      }
      if (b.fileIds?.length) await this.documents.sync(trx, ctx, OWNER('ncr', id), 'attachment', b.fileIds);
      return { id };
    });
  }
  private async ncrRow(ctx: RequestContext, id: string) {
    const r = await this.database.tenant(ctx).selectFrom('qc_ncrs').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.access(ctx, this.whereOf(r)).catch(() => { throw notFound(); });
    return { r, a };
  }
  async ncr(ctx: RequestContext, id: string) {
    const { r, a } = await this.ncrRow(ctx, id);
    const v = this.ncrView(r);
    const actions = (await this.capa.ofSource(a.db, { module: 'quality', type: 'ncr', id })).map((x) => this.capa.view(x));
    const files = await this.documents.list(a.db, OWNER('ncr', id), 'attachment');
    const independent = await this.independent(a);
    const facts = { state: v.state, author: v.raisedBy === a.me, manage: a.manage, request: a.request, independent, disposition: v.disposition, clientApproval: v.clientApproval, openActions: actions.filter((x) => !CLOSED.includes(x.state)).length, hasCause: !!v.cause?.trim() };
    const steps = (['propose', 'reject-proposal', 'approve', 'implement', 'verify', 'close', 'reopen', 'void'] as const).filter((s) => { const i = checkNcrStep(s, { ...facts, disposition: facts.disposition ?? 'rework', clientApproval: facts.clientApproval ?? 'x', hasCause: true, openActions: 0 }); return i === null; });
    const work = v.workItemId && a.place.projectId ? (await this.site.items(a.db, a.place.projectId).catch(() => [])).find((x) => x.id === v.workItemId) : null;
    return { ...v, place: a.place, work: work ? { number: work.number, title: work.title } : null, actions, files, can: { manage: a.manage, request: a.request, steps, edit: ncrOpen(v.state) && (a.manage || v.raisedBy === a.me), selfApproval: independent && v.raisedBy === a.me, addAction: a.manage && ncrOpen(v.state) }, blockers: { openActions: facts.openActions, cause: facts.hasCause },
      names: await this.names([v.raisedBy, v.approvedBy ?? '', v.verifiedBy ?? '', ...v.history.map((h) => h.by), ...actions.map((x) => x.owner)]) };
  }
  async updateNcr(ctx: RequestContext, id: string, b: NcrDetailsBody): Promise<void> {
    const { r, a } = await this.ncrRow(ctx, id);
    if (!ncrOpen(r.state)) throw state('A closed nonconformity does not change');
    if (!(a.manage || fromBin(r.raised_by) === a.me)) throw denied('Its author or quality control changes it');
    if (b.expectedVersion !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    await a.db.updateTable('qc_ncrs').set((eb) => ({ description: b.description ?? null, requirement: b.requirement ?? null, containment: b.containment ?? null, cause: b.cause ?? null, cost: b.cost ?? null, currency: b.currency ?? null, updated_by: toBin(a.me), updated_at: instant(new Date()), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
  }
  async ncrStep(ctx: RequestContext, id: string, b: NcrStepBody): Promise<void> {
    const { r, a } = await this.ncrRow(ctx, id);
    if (b.expectedVersion !== Number(r.version)) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
    const disposition = (b.step === 'propose' ? b.disposition ?? null : r.disposition ?? null) as Disposition | null;
    const clientApproval = b.step === 'approve' ? b.clientApproval?.trim() || r.client_approval || null : r.client_approval ?? null;
    const openActions = await this.capa.openOf(a.db, { module: 'quality', type: 'ncr', id });
    const issue = checkNcrStep(b.step, { state: r.state, author: fromBin(r.raised_by) === a.me, manage: a.manage, request: a.request, independent: await this.independent(a), disposition, clientApproval, openActions, hasCause: !!r.cause?.trim() });
    if (issue === 'not-allowed') throw denied('Quality control takes this step');
    if (issue === 'self-approval') throw denied('Someone other than its author approves and verifies it');
    if (issue === 'disposition') throw invalid('Choose the disposition', 'disposition');
    if (issue === 'client') throw new ProblemException(400, 'client-approval', 'Keeping or repairing a nonconforming work needs the client\'s agreement: give its reference', {}, [{ path: 'clientApproval', message: 'required' }]);
    if (issue === 'cause') throw new ProblemException(409, 'cause-required', 'Record the cause before closing');
    if (issue === 'actions') throw new ProblemException(409, 'actions-open', 'Its corrective actions are still open');
    if (issue) throw state(`"${b.step}" is not possible from "${r.state}"`);
    const note = b.note?.trim() || null;
    if ((b.step === 'reject-proposal' || b.step === 'reopen' || b.step === 'void') && !note) throw invalid('Give the reason', 'note');
    const now = instant(new Date());
    const set: Record<string, unknown> = { state: ncrTarget(b.step), history: this.hist(r, a.me, b.step, note), updated_by: toBin(a.me), updated_at: now };
    if (b.step === 'propose') Object.assign(set, { disposition, disposition_note: b.dispositionNote ?? null });
    if (b.step === 'approve') Object.assign(set, { approved_by: toBin(a.me), approved_at: now, client_approval: clientApproval });
    if (b.step === 'verify') Object.assign(set, { verified_by: toBin(a.me), verified_at: now });
    if (b.step === 'close') Object.assign(set, { closed_by: toBin(a.me), closed_at: now });
    if (b.step === 'reopen') Object.assign(set, { closed_by: null, closed_at: null, verified_by: null, verified_at: null });
    if (b.step === 'void') set.void_reason = note;
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('qc_ncrs').set((eb) => ({ ...set, version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      /* audit QX-04: closing, voiding or reopening a nonconformity on places changes what they earn */
      const held = json<string[]>(r.places, []);
      if (held.length && (set.state === 'closed' || set.state === 'void' || b.step === 'reopen') && a.place.projectId) await this.outbox.publish(trx, ctx, { type: 'quality.cells.changed', aggregateType: 'ncr', aggregateId: id, payload: { projectId: a.place.projectId, workItemId: r.work_item_id ? fromBin(r.work_item_id) : null, componentId: r.component_id ? fromBin(r.component_id) : null, places: held, held: b.step === 'reopen' } });
      await this.audit.record(trx, ctx, { action: `quality.ncr.${b.step}`, objectModule: 'quality', objectType: 'ncr', objectId: id, projectId: a.place.projectId ?? undefined, changes: { from: r.state, to: set.state, disposition, clientApproval, note } });
      if (fromBin(r.raised_by) !== a.me && ['approve', 'reject-proposal', 'close', 'reopen'].includes(b.step)) await this.notifications.notify(trx, { recipientUserId: fromBin(r.raised_by), kind: 'quality.ncr', title: `${r.number} — ${r.title}`, body: b.step, link: `/quality/ncr/${id}` });
    });
  }
  async ncrAction(ctx: RequestContext, id: string, b: { title: string; owner: string; dueOn: string; kind: 'corrective' | 'preventive'; priority?: 'low' | 'medium' | 'high' | 'critical'; effectivenessCriteria?: string | null }): Promise<{ id: string }> {
    const { r, a } = await this.ncrRow(ctx, id);
    if (!a.manage) throw denied('Quality control assigns the corrective actions');
    if (!ncrOpen(r.state)) throw state('Nothing is added to a closed nonconformity');
    const member = await a.db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(b.owner)).where('status', '=', 'active').executeTakeFirst();
    if (!member) throw invalid('The owner must be an active member', 'owner');
    return a.db.transaction().execute(async (trx) => {
      const aid = await this.capa.create(trx, ctx, { module: 'quality', type: 'ncr', id, ref: { number: r.number } }, { projectId: a.place.projectId, operationalUnitId: a.place.unitId, legalEntityId: a.place.legalEntityId, orgUnitId: a.place.orgUnitId }, {
        reference: `${r.number}/A`, title: b.title, kind: b.kind, priority: b.priority ?? 'medium', ownerUserId: b.owner, dueOn: b.dueOn, effectivenessCriteria: b.effectivenessCriteria ?? null, verification: true,
      }, a.me, { title: b.title, body: `${r.number} · ${b.dueOn}`, href: `/quality/ncr/${id}` });
      return { id: aid };
    });
  }

  /* ---------------------------------------------------------------- the corrective actions of a nonconformity (platform action register; quality rights) */
  private async actionOf(ctx: RequestContext, actionId: string) {
    const x = await this.capa.row(this.database.tenant(ctx), actionId);
    if (!x || x.source_module !== 'quality') throw notFound();
    /* the action of a nonconformity, or of an audit finding: the rights of its place */
    let a: Access;
    if (x.source_type === 'audit-finding') {
      const f = await this.dbOf(ctx).selectFrom('qc_audit_findings').select('audit_id').where('id', '=', x.source_id).executeTakeFirst();
      const au = f ? await this.dbOf(ctx).selectFrom('qc_audits').selectAll().where('id', '=', f.audit_id).executeTakeFirst() : undefined;
      if (!au) throw notFound();
      a = await this.access(ctx, this.whereOf(au)).catch(() => { throw notFound(); });
    } else a = (await this.ncrRow(ctx, fromBin(x.source_id))).a;
    const owner = !!x.owner_user_id && fromBin(x.owner_user_id) === a.me;
    return { x, a, owner, policy: { verification: true, independent: await this.independent(a), evidenceRequired: false }, link: this.capa.linkOf(x) ?? `/quality/ncr/${fromBin(x.source_id)}` };
  }
  async action(ctx: RequestContext, actionId: string) {
    const { x, a, policy } = await this.actionOf(ctx, actionId);
    const v = this.capa.view(x);
    const files = await this.capa.files(a.db, actionId);
    return { ...v, files, can: { manage: a.manage, owner: v.owner === a.me, steps: this.capa.stepsFor(x, { me: a.me, manage: a.manage }, policy, files.length > 0 || !!x.evidence_note) },
      names: await this.names([v.owner, v.verifiedBy ?? '', v.reviewedBy ?? '', ...v.history.map((h) => h.by), ...v.extensions.flatMap((e) => [e.by, e.decidedBy ?? ''])]) };
  }
  async actionStep(ctx: RequestContext, actionId: string, b: HseActionStepBody): Promise<void> {
    const { x, a, policy, link } = await this.actionOf(ctx, actionId);
    const step = b.step === 'done' ? 'implement' : b.step;
    await a.db.transaction().execute((trx) => this.capa.step(trx, ctx, x, step as never, { me: a.me, manage: a.manage }, policy, { note: b.note ?? null, outcome: b.outcome, residualRisk: b.residualRisk ?? null, link }));
  }
  async updateAction(ctx: RequestContext, actionId: string, b: ActionDetailsBody): Promise<void> {
    const { x, a } = await this.actionOf(ctx, actionId);
    if (!a.manage) throw denied('Quality control changes an action');
    await a.db.transaction().execute((trx) => this.capa.update(trx, ctx, x, { ...b, kind: b.actionType }, a.me));
  }
  async requestExtension(ctx: RequestContext, actionId: string, b: ExtensionBody): Promise<void> {
    const { x, a } = await this.actionOf(ctx, actionId);
    await a.db.transaction().execute((trx) => this.capa.requestExtension(trx, ctx, x, b.to, b.reason, { me: a.me, manage: a.manage }));
  }
  async decideExtension(ctx: RequestContext, actionId: string, approve: boolean, note: string | null): Promise<void> {
    const { x, a, link } = await this.actionOf(ctx, actionId);
    await a.db.transaction().execute((trx) => this.capa.decideExtension(trx, ctx, x, approve, note, { me: a.me, manage: a.manage }, link));
  }
  async actionEvidence(ctx: RequestContext, actionId: string, fileIds: string[], note: string | null): Promise<void> {
    const { x, a } = await this.actionOf(ctx, actionId);
    await a.db.transaction().execute((trx) => this.capa.setEvidence(trx, ctx, x, fileIds, note, { me: a.me, manage: a.manage }));
  }
  async actionFile(ctx: RequestContext, actionId: string, fileId: string) { await this.actionOf(ctx, actionId); return this.capa.readFile(ctx, actionId, fileId); }
  async ncrFile(ctx: RequestContext, id: string, fileId: string) { await this.ncrRow(ctx, id); return this.documents.read(ctx, fileId, OWNER('ncr', id)); }

  /* ---------------------------------------------------------------- punch list */
  async addPunch(ctx: RequestContext, w: Where, b: PunchBody): Promise<{ id: string }> {
    const a = await this.access(ctx, w);
    if (!a.request) throw denied('Adding a punch item needs the right to request quality inspections');
    if (!b.owner && !b.ownerName?.trim()) throw invalid('Name who does it', 'owner');
    const id = uuidv7();
    return a.db.transaction().execute(async (trx) => {
      const number = await this.number(trx, a, 'punch', id);
      await trx.insertInto('qc_punch_items').values({
        id: toBin(id), ...this.placeCols(a), work_item_id: b.workItemId ? toBin(b.workItemId) : null, work_label: b.workItemId ? null : b.workLabel?.trim() || null, number, area: b.area ?? null, category: b.category, description: b.description,
        owner_user_id: b.owner ? toBin(b.owner) : null, owner_name: b.owner ? null : b.ownerName!.trim(), due_on: b.dueOn ?? null, state: 'open', history: JSON.stringify([{ at: new Date().toISOString(), by: a.me, step: 'add', note: null }]), created_by: toBin(a.me), updated_by: toBin(a.me),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'quality.punch.added', objectModule: 'quality', objectType: 'punch', objectId: id, projectId: a.place.projectId ?? undefined, changes: { category: b.category, number } });
      if (b.owner && b.owner !== a.me) await this.notifications.notify(trx, { recipientUserId: b.owner, kind: 'quality.punch', title: `${number} — ${b.description.slice(0, 200)}`, body: b.dueOn ?? undefined, link: this.link(a) });
      return { id };
    });
  }
  async punchStep(ctx: RequestContext, id: string, step: 'ready' | 'close' | 'return' | 'void', note: string | null): Promise<void> {
    const r = await this.database.tenant(ctx).selectFrom('qc_punch_items').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw notFound();
    const a = await this.access(ctx, this.whereOf(r)).catch(() => { throw notFound(); });
    const owner = !!r.owner_user_id && fromBin(r.owner_user_id) === a.me;
    const issue = checkPunchStep(step, { state: r.state, owner, manage: a.manage, request: a.request, independent: await this.independent(a) });
    if (issue === 'not-allowed') throw denied('Quality control takes this step');
    if (issue === 'self-close') throw denied('Someone other than who did it closes it');
    if (issue) throw state(`"${step}" is not possible from "${r.state}"`);
    if ((step === 'return' || step === 'void') && !note?.trim()) throw invalid('Give the reason', 'note');
    const now = instant(new Date());
    await a.db.transaction().execute(async (trx) => {
      await trx.updateTable('qc_punch_items').set((eb) => ({ state: punchTarget(step), ...(step === 'close' ? { closed_by: toBin(a.me), closed_at: now } : step === 'return' ? { closed_by: null, closed_at: null } : {}), history: this.hist(r, a.me, step, note), updated_by: toBin(a.me), updated_at: now, version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: `quality.punch.${step}`, objectModule: 'quality', objectType: 'punch', objectId: id, projectId: a.place.projectId ?? undefined, changes: { from: r.state, note } });
    });
  }

  /* the point states of a work, for the plan screen */
  async plan(ctx: RequestContext, w: Where, workKey: string) {
    const a = await this.access(ctx, w);
    const work = workKey.startsWith('i:') ? { work_item_id: toBin(workKey.slice(2)), work_label: null } : { work_item_id: null, work_label: workKey.slice(2) };
    const { points, inspections } = await this.facts(a, work as never);
    return { points: points.filter((p) => p.active).sort((x, y) => x.seq - y.seq).map((p) => ({ ...p, status: pointStatus(p, inspections) })), inspections, references: await this.references(a.db, points.map((p) => p.referenceDocumentId).filter((x): x is string => !!x)), can: { request: a.request, manage: a.manage } };
  }
}
