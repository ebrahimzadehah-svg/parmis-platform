/* F-070: the personnel file of an employee (the legacy staff bank's fields), the company's checklist of required
   documents with each employee's copies (files of the documents service, downloaded only through this module with its
   right), each employee's personnel code on a project, and the import of a staff list (Excel or CSV, read in the
   browser, checked again here) with a preview before anything is written. Personal data: read with
   staff.employee.view, written with staff.employee.manage; every change is audited without the personal values. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { localDay, missingDocs, parseStaffRows, profileIssues, type PersonnelProfile } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from '../../company-core/public-api';
import { DocumentsService } from '../../documents/public-api';

type Row = Record<string, any>;
type L3 = { fa: string; en: string; fr: string };
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const day = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; return (typeof v === 'string' ? JSON.parse(v) : v) as T; };
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const owner = (id: string) => ({ module: 'staff', type: 'employee', id });
const EMPTY: PersonnelProfile = { firstName: null, lastName: null, fatherName: null, nationalId: null, idNumber: null, birthDate: null, birthPlace: null, issuePlace: null, gender: null, marital: null, children: null, insuranceNo: null, insured720: null, education: null, mobile: null, phone: null, address: null, emergencyContact: null, iban: null, military: null, nationality: null };
/* the checklist a company starts from (changed on the page): the copies an Iranian site office usually keeps */
const DEFAULT_TYPES: { key: string; label: L3; required: boolean; expires: boolean }[] = [
  { key: 'id-card', label: { fa: 'کارت ملی', en: 'National ID card', fr: "Carte d'identité" }, required: true, expires: false },
  { key: 'birth-certificate', label: { fa: 'شناسنامه', en: 'Birth certificate', fr: 'Acte de naissance' }, required: true, expires: false },
  { key: 'photo', label: { fa: 'عکس', en: 'Photo', fr: 'Photo' }, required: true, expires: false },
  { key: 'insurance-record', label: { fa: 'سابقه‌ی بیمه', en: 'Insurance record', fr: "Relevé d'assurance" }, required: false, expires: false },
  { key: 'education', label: { fa: 'مدرک تحصیلی', en: 'Education certificate', fr: 'Diplôme' }, required: false, expires: false },
  { key: 'medical', label: { fa: 'معاینات بدو استخدام و دوره‌ای', en: 'Medical examination', fr: 'Visite médicale' }, required: true, expires: true },
  { key: 'hse-induction', label: { fa: 'آموزش بدو ورود ایمنی', en: 'Safety induction', fr: 'Accueil sécurité' }, required: false, expires: true },
  { key: 'military', label: { fa: 'کارت پایان خدمت یا معافیت', en: 'Military service card', fr: 'Service militaire' }, required: false, expires: false },
];

@Injectable()
export class PersonnelService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DocumentsService) private readonly docs: DocumentsService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : 'system'; }
  private async today(db: Kysely<any>) { const c = await db.selectFrom('core_legal_entities').select('country').executeTakeFirst() as Row | undefined; return localDay(c?.country ?? null); }
  private async employee(db: Kysely<any>, id: string): Promise<Row> {
    const e = await db.selectFrom('stf_employees').selectAll().where('id', '=', toBin(id)).executeTakeFirst() as Row | undefined;
    if (!e) throw notFound();
    return e;
  }

  async docTypes(db: Kysely<any>): Promise<{ key: string; label: L3; required: boolean; expires: boolean; active: boolean }[]> {
    let rows = await db.selectFrom('stf_doc_types').selectAll().orderBy('type_key').execute() as Row[];
    if (!rows.length) {
      for (const t of DEFAULT_TYPES) await db.insertInto('stf_doc_types').values({ id: toBin(uuidv7()), type_key: t.key, label: JSON.stringify(t.label), required: t.required, expires: t.expires, active: true }).execute().catch(() => undefined);
      rows = await db.selectFrom('stf_doc_types').selectAll().orderBy('type_key').execute() as Row[];
    }
    const order = new Map(DEFAULT_TYPES.map((t, i) => [t.key, i]));
    return rows.map((r) => ({ key: String(r.type_key), label: json<L3>(r.label, { fa: '', en: '', fr: '' }), required: !!r.required, expires: !!r.expires, active: !!r.active }))
      .sort((a, b) => (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99) || a.key.localeCompare(b.key));
  }

  /* the whole file of one employee */
  async file(ctx: RequestContext, id: string) {
    await this.authz.assert(ctx, 'staff.employee.view', COMPANY);
    const db = this.db(ctx);
    const e = await this.employee(db, id);
    const p = await db.selectFrom('stf_employee_profiles').select('profile').where('employee_id', '=', e.id).executeTakeFirst() as Row | undefined;
    const profile = { ...EMPTY, ...json<Partial<PersonnelProfile>>(p?.profile, {}) };
    const types = await this.docTypes(db);
    const rows = await db.selectFrom('stf_employee_docs').selectAll().where('employee_id', '=', e.id).where('state', '=', 'active').orderBy('created_at', 'desc').execute() as Row[];
    const files = new Map((await this.docs.list(db, owner(id), 'attachment')).map((f) => [f.id, f]));
    const today = await this.today(db);
    const docs = rows.map((r) => { const f = files.get(fromBin(r.file_id)); return { id: fromBin(r.id), typeKey: String(r.type_key), fileId: fromBin(r.file_id), fileName: f?.name ?? null, size: f?.size ?? null, validUntil: day(r.valid_until), note: r.note ?? null, at: String(r.created_at) }; });
    const codes = await db.selectFrom('stf_project_codes as c').innerJoin('core_projects as p', 'p.id', 'c.project_id').select(['c.project_id', 'c.code', 'p.code as pcode', 'p.name']).where('c.employee_id', '=', e.id).execute() as Row[];
    const projects = await db.selectFrom('core_projects').select(['id', 'code', 'name']).orderBy('code').execute() as Row[];
    return {
      employee: { id, fullName: String(e.full_name), staffCode: e.staff_code ?? null, hireDate: day(e.hire_date), endDate: day(e.end_date), position: e.position ?? null, status: String(e.status) },
      profile, issues: profileIssues(profile, today), docTypes: types.filter((t) => t.active), docs,
      missing: missingDocs(types.filter((t) => t.active), docs.map((d) => ({ typeKey: d.typeKey, validUntil: d.validUntil })), today),
      codes: codes.map((c) => ({ projectId: fromBin(c.project_id), projectCode: String(c.pcode), projectName: String(c.name), code: String(c.code) })),
      projects: projects.map((p) => ({ id: fromBin(p.id), code: String(p.code), name: String(p.name) })),
      canManage: (await this.authz.check(ctx, 'staff.employee.manage', COMPANY)).allowed,
    };
  }

  /* the checklist of every employee at once (missing or expired required copies), for the employees page */
  async checklist(ctx: RequestContext): Promise<{ items: { employeeId: string; missing: { key: string; why: 'missing' | 'expired' }[] }[] }> {
    await this.authz.assert(ctx, 'staff.employee.view', COMPANY);
    const db = this.db(ctx);
    const types = (await this.docTypes(db)).filter((t) => t.active);
    const emps = await db.selectFrom('stf_employees').select('id').where('status', '=', 'active').execute() as Row[];
    const docs = await db.selectFrom('stf_employee_docs').select(['employee_id', 'type_key', 'valid_until']).where('state', '=', 'active').execute() as Row[];
    const today = await this.today(db);
    return { items: emps.map((e) => ({ employeeId: fromBin(e.id), missing: missingDocs(types, docs.filter((d) => Buffer.compare(d.employee_id, e.id) === 0).map((d) => ({ typeKey: String(d.type_key), validUntil: day(d.valid_until) })), today) })) };
  }

  private async checkProfile(db: Kysely<any>, id: string | null, profile: Partial<PersonnelProfile>) {
    const issues = profileIssues(profile, await this.today(db)).filter((i) => i === 'national-id' || i === 'iban' || i === 'birth-date');
    if (issues.length) throw new ProblemException(400, 'validation', 'Some values are not valid', {}, issues.map((i) => ({ path: i, message: i })));
    if (profile.nationalId) {
      let q = db.selectFrom('stf_employee_profiles').select('employee_id').where('national_id', '=', profile.nationalId);
      if (id) q = q.where('employee_id', '!=', toBin(id));
      if (await q.executeTakeFirst()) throw new ProblemException(409, 'duplicate-national-id', 'Another employee has this national id');
    }
  }
  private async writeProfile(trx: Kysely<any>, me: string, employeeId: Buffer, profile: PersonnelProfile) {
    const cur = await trx.selectFrom('stf_employee_profiles').select('id').where('employee_id', '=', employeeId).executeTakeFirst();
    const v = { profile: JSON.stringify(profile), national_id: profile.nationalId || null, updated_by: toBin(me) };
    if (cur) await trx.updateTable('stf_employee_profiles').set((eb) => ({ ...v, version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
    else await trx.insertInto('stf_employee_profiles').values({ id: toBin(uuidv7()), employee_id: employeeId, ...v, created_by: toBin(me) }).execute();
  }

  async saveProfile(ctx: RequestContext, id: string, b: PersonnelProfile): Promise<void> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    const e = await this.employee(db, id);
    const profile = { ...EMPTY, ...b };
    await this.checkProfile(db, id, profile);
    await db.transaction().execute(async (trx) => {
      await this.writeProfile(trx, me, e.id, profile);
      /* no personal values in the trail: only which fields were given */
      await this.audit.record(trx, ctx, { action: 'staff.profile.saved', objectModule: 'staff', objectType: 'employee', objectId: id, changes: { fields: Object.entries(profile).filter(([, v]) => v !== null && v !== '').map(([k]) => k) } });
    });
  }

  async saveDocType(ctx: RequestContext, b: { key: string; label: L3; required: boolean; expires: boolean; active: boolean }): Promise<void> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    await this.docTypes(db);
    await db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('stf_doc_types').select('id').where('type_key', '=', b.key).executeTakeFirst();
      const v = { label: JSON.stringify(b.label), required: b.required, expires: b.expires, active: b.active, updated_by: toBin(me) };
      if (cur) await trx.updateTable('stf_doc_types').set((eb) => ({ ...v, version: eb('version', '+', 1) })).where('id', '=', cur.id).execute();
      else await trx.insertInto('stf_doc_types').values({ id: toBin(uuidv7()), type_key: b.key, ...v, created_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'staff.doc-type.saved', objectModule: 'staff', objectType: 'doc-type', objectId: uuidv7(), changes: b });
    });
  }

  async addDoc(ctx: RequestContext, id: string, b: { typeKey: string; fileId: string; validUntil: string | null; note: string | null }): Promise<{ id: string }> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    const e = await this.employee(db, id);
    const t = (await this.docTypes(db)).find((x) => x.key === b.typeKey && x.active);
    if (!t) throw new ProblemException(400, 'validation', 'A document type of the checklist', {}, [{ path: 'typeKey', message: 'unknown' }]);
    const docId = uuidv7();
    await db.transaction().execute(async (trx) => {
      const keep = (await trx.selectFrom('stf_employee_docs').select('file_id').where('employee_id', '=', e.id).where('state', '=', 'active').execute() as Row[]).map((r) => fromBin(r.file_id));
      await this.docs.sync(trx, ctx, owner(id), 'attachment', [...keep, b.fileId]);
      await trx.insertInto('stf_employee_docs').values({ id: toBin(docId), employee_id: e.id, type_key: b.typeKey, file_id: toBin(b.fileId), valid_until: t.expires ? b.validUntil : null, note: b.note, state: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'staff.doc.added', objectModule: 'staff', objectType: 'employee', objectId: id, changes: { type: b.typeKey, file: b.fileId, validUntil: b.validUntil } });
    });
    return { id: docId };
  }

  async removeDoc(ctx: RequestContext, id: string, docId: string): Promise<void> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    const e = await this.employee(db, id);
    await db.transaction().execute(async (trx) => {
      const n = await trx.updateTable('stf_employee_docs').set({ state: 'removed', updated_by: toBin(me) }).where('id', '=', toBin(docId)).where('employee_id', '=', e.id).where('state', '=', 'active').executeTakeFirst();
      if (!Number(n.numUpdatedRows)) throw notFound();
      const keep = (await trx.selectFrom('stf_employee_docs').select('file_id').where('employee_id', '=', e.id).where('state', '=', 'active').execute() as Row[]).map((r) => fromBin(r.file_id));
      await this.docs.sync(trx, ctx, owner(id), 'attachment', keep);
      await this.audit.record(trx, ctx, { action: 'staff.doc.removed', objectModule: 'staff', objectType: 'employee', objectId: id, changes: { doc: docId } });
    });
  }

  async download(ctx: RequestContext, id: string, docId: string) {
    await this.authz.assert(ctx, 'staff.employee.view', COMPANY);
    const db = this.db(ctx);
    const r = await db.selectFrom('stf_employee_docs').select('file_id').where('id', '=', toBin(docId)).where('employee_id', '=', toBin(id)).where('state', '=', 'active').executeTakeFirst() as Row | undefined;
    if (!r) throw notFound();
    return this.docs.read(ctx, fromBin(r.file_id), owner(id), { log: true });
  }

  async saveCode(ctx: RequestContext, id: string, b: { projectId: string; code: string | null }): Promise<void> {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    const e = await this.employee(db, id);
    if (!(await db.selectFrom('core_projects').select('id').where('id', '=', toBin(b.projectId)).executeTakeFirst())) throw new ProblemException(400, 'validation', 'A project of this company', {}, [{ path: 'projectId', message: 'unknown' }]);
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('stf_project_codes').where('employee_id', '=', e.id).where('project_id', '=', toBin(b.projectId)).execute();
      if (b.code) {
        try { await trx.insertInto('stf_project_codes').values({ id: toBin(uuidv7()), employee_id: e.id, project_id: toBin(b.projectId), code: b.code, created_by: toBin(me), updated_by: toBin(me) }).execute(); }
        catch (err) { if ((err as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'duplicate-code', 'Another employee has this code on this project'); throw err; }
      }
      await this.audit.record(trx, ctx, { action: 'staff.project-code.saved', objectModule: 'staff', objectType: 'employee', objectId: id, changes: b });
    });
  }

  /* the import of a staff list: the rows as read from the file (the first row its titles), checked here; a person found by
     national id or staff code is updated, any other is added; a row with an invalid national id, IBAN or date is not
     written. The preview writes nothing. */
  async importRows(ctx: RequestContext, rows: string[][], commit: boolean) {
    await this.authz.assert(ctx, 'staff.employee.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    const parsed = parseStaffRows(rows, await this.today(db));
    if (parsed.unknownHeader) throw new ProblemException(400, 'import-header', 'No column of names or national ids was found in the first row');
    const profiles = await db.selectFrom('stf_employee_profiles').select(['employee_id', 'national_id']).where('national_id', 'is not', null).execute() as Row[];
    const emps = await db.selectFrom('stf_employees').select(['id', 'staff_code', 'full_name']).execute() as Row[];
    const seen = new Set<string>(); const seenCodes = new Set<string>();
    const nidOf = new Map(profiles.map((p) => [fromBin(p.employee_id), String(p.national_id)]));
    const plan = parsed.rows.map((r) => {
      const issues = [...r.issues];
      const byNid = r.profile.nationalId ? profiles.find((p) => p.national_id === r.profile.nationalId) : undefined;
      const byCode = !byNid && r.staffCode ? emps.find((e) => e.staff_code === r.staffCode) : undefined;
      const match = byNid ? fromBin(byNid.employee_id) : byCode ? fromBin(byCode.id) : null;
      /* a staff code that belongs to someone with another national id is not taken as the same person */
      if (byCode && r.profile.nationalId && nidOf.has(fromBin(byCode.id)) && nidOf.get(fromBin(byCode.id)) !== r.profile.nationalId) issues.push('code-conflict');
      /* nor a staff code given in the file to someone else who is already a person of the company */
      if (byNid && r.staffCode && emps.some((e) => e.staff_code === r.staffCode && Buffer.compare(e.id, byNid.employee_id) !== 0)) issues.push('code-conflict');
      const key = r.profile.nationalId ?? r.staffCode ?? `#${r.line}`;
      if (seen.has(key) || (r.staffCode && seenCodes.has(r.staffCode))) issues.push('duplicate-row');
      seen.add(key); if (r.staffCode) seenCodes.add(r.staffCode);
      const blocking = issues.filter((i) => i === 'national-id' || i === 'iban' || i.endsWith(':date') || i === 'code-conflict' || i === 'duplicate-row');
      return { line: r.line, fullName: r.fullName, action: (blocking.length ? 'error' : match ? 'update' : 'new') as 'error' | 'update' | 'new', employeeId: match, issues, row: r };
    });
    const summary = { new: plan.filter((p) => p.action === 'new').length, update: plan.filter((p) => p.action === 'update').length, error: plan.filter((p) => p.action === 'error').length };
    if (commit) {
      await db.transaction().execute(async (trx) => {
        for (const p of plan) {
          if (p.action === 'error') continue;
          let eid = p.employeeId;
          if (!eid) {
            eid = uuidv7();
            await trx.insertInto('stf_employees').values({ id: toBin(eid), user_id: null, full_name: p.row.fullName, staff_code: p.row.staffCode, hire_date: p.row.hireDate, position: p.row.position, status: 'active', created_by: toBin(me), updated_by: toBin(me) }).execute();
            await this.audit.record(trx, ctx, { action: 'staff.employee.created', objectModule: 'staff', objectType: 'employee', objectId: eid, changes: { fullName: p.row.fullName, staffCode: p.row.staffCode, via: 'import' } });
          } else {
            await trx.updateTable('stf_employees').set((eb) => ({ ...(p.row.hireDate ? { hire_date: p.row.hireDate } : {}), ...(p.row.position ? { position: p.row.position } : {}), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', toBin(eid)).execute();
          }
          const cur = await trx.selectFrom('stf_employee_profiles').select('profile').where('employee_id', '=', toBin(eid)).executeTakeFirst() as Row | undefined;
          const given = Object.fromEntries(Object.entries(p.row.profile).filter(([, v]) => v !== null && v !== ''));
          await this.writeProfile(trx, me, toBin(eid), { ...EMPTY, ...json<Partial<PersonnelProfile>>(cur?.profile, {}), ...given });
        }
        await this.audit.record(trx, ctx, { action: 'staff.employees.imported', objectModule: 'staff', objectType: 'employee', objectId: uuidv7(), changes: summary });
      });
    }
    return { summary, rows: plan.map(({ row: _r, ...x }) => x), committed: commit };
  }
}
