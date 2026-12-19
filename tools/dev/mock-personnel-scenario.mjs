/* F-070 personnel file and F-078 organisation, development only, synthetic people only, with the real rules (@pax/domain personnel.ts): the
   checks of a profile, the required-documents checklist and the import of a staff list. The role is switched with
   POST /__e2e/personnel/role {role: 'hr' | 'officer'}: HR writes, the payroll officer only reads. Reset:
   POST /__e2e/personnel/reset. */
import { dom } from './mock-incident-scenario.mjs';

const P1 = '0193bbbb-0000-7000-8000-0000000000e1'; const P2 = '0193bbbb-0000-7000-8000-0000000000e2';
const PROJ = '0193bbbb-0000-7000-8000-0000000000c1';
let S; let seq;
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, issues = []) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, errors: issues.map((m) => ({ path: m, message: m })) }];
const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = { firstName: null, lastName: null, fatherName: null, nationalId: null, idNumber: null, birthDate: null, birthPlace: null, issuePlace: null, gender: null, marital: null, children: null, insuranceNo: null, insured720: null, education: null, mobile: null, phone: null, address: null, emergencyContact: null, iban: null, military: null, nationality: null };
const TYPES = [
  { key: 'id-card', label: { fa: 'کارت ملی', en: 'National ID card', fr: "Carte d'identité" }, required: true, expires: false },
  { key: 'photo', label: { fa: 'عکس', en: 'Photo', fr: 'Photo' }, required: true, expires: false },
  { key: 'medical', label: { fa: 'معاینات بدو استخدام و دوره‌ای', en: 'Medical examination', fr: 'Visite médicale' }, required: true, expires: true },
  { key: 'education', label: { fa: 'مدرک تحصیلی', en: 'Education certificate', fr: 'Diplôme' }, required: false, expires: false },
];
function fresh() {
  seq = 0;
  S = {
    role: 'hr',
    employees: [
      { id: P1, ref: `emp:${P1}`, userId: null, fullName: 'کارگر نمونه یک', staffCode: 'K-01', hireDate: '2025-01-01', endDate: null, position: 'جوشکار', managerUserId: null, status: 'active', version: 1 },
      { id: P2, ref: `emp:${P2}`, userId: null, fullName: 'کارگر نمونه دو', staffCode: 'K-02', hireDate: '2025-06-01', endDate: null, position: 'لوله‌کش', managerUserId: null, status: 'active', version: 1 },
    ],
    profiles: { [P1]: { ...EMPTY, firstName: 'کارگر', lastName: 'نمونه یک', nationalId: '0013542419' } }, docs: [], codes: [],
    /* F-078: a project manager, a site supervisor under them, three welders' seats under the supervisor */
    jobs: [
      { id: 'j-pm', code: 'J-PM', status: 'active', currentVersionNo: 1, version: 1, versions: [{ versionNo: 1, validFrom: '2026-01-01', title: { fa: 'مدیر پروژه', en: 'Project manager', fr: 'Chef de projet' }, family: null, level: null, classification: {} }] },
      { id: 'j-su', code: 'J-SU', status: 'active', currentVersionNo: 1, version: 1, versions: [{ versionNo: 1, validFrom: '2026-01-01', title: { fa: 'سرپرست کارگاه', en: 'Site supervisor', fr: 'Chef de chantier' }, family: null, level: null, classification: {} }] },
      { id: 'j-w', code: 'J-W', status: 'active', currentVersionNo: 1, version: 1, versions: [{ versionNo: 1, validFrom: '2026-01-01', title: { fa: 'جوشکار', en: 'Welder', fr: 'Soudeur' }, family: 'جوشکاری', level: null, classification: {} }] },
    ],
    positions: [
      { id: 'po-pm', code: 'PM-01', jobId: 'j-pm', legalEntityId: 'le-1', projectId: PROJ, headcount: 1, validFrom: '2026-01-01', validTo: null, reportsToId: null },
      { id: 'po-su', code: 'SU-01', jobId: 'j-su', legalEntityId: 'le-1', projectId: PROJ, headcount: 1, validFrom: '2026-01-01', validTo: null, reportsToId: 'po-pm' },
      { id: 'po-w', code: 'WD-01', jobId: 'j-w', legalEntityId: 'le-1', projectId: PROJ, headcount: 3, validFrom: '2026-01-01', validTo: null, reportsToId: 'po-su' },
    ],
    assignments: [
      { id: 'as-1', employeeId: P1, positionId: 'po-w', kind: 'primary', allocationPct: 100, validFrom: '2026-01-01', validTo: null, state: 'approved', reason: null, version: 2 },
      { id: 'as-2', employeeId: P2, positionId: 'po-su', kind: 'primary', allocationPct: 100, validFrom: '2026-01-01', validTo: null, state: 'draft', reason: null, version: 1 },
    ],
  };
}
fresh();
const manage = () => S.role === 'hr';
const missing = (id) => dom.missingDocs(TYPES, S.docs.filter((d) => d.employeeId === id), today());
const fileView = (e) => {
  const profile = { ...EMPTY, ...(S.profiles[e.id] ?? {}) };
  return {
    employee: { id: e.id, fullName: e.fullName, staffCode: e.staffCode, hireDate: e.hireDate, endDate: e.endDate, position: e.position, status: e.status },
    profile, issues: dom.profileIssues(profile, today()), docTypes: TYPES, docs: S.docs.filter((d) => d.employeeId === e.id), missing: missing(e.id),
    codes: S.codes.filter((c) => c.employeeId === e.id).map((c) => ({ projectId: c.projectId, projectCode: 'P-100', projectName: 'پروژه نمونه', code: c.code })),
    projects: [{ id: PROJ, code: 'P-100', name: 'پروژه نمونه' }], canManage: manage(),
  };
};
const denied = () => problem(403, 'permission-denied', 'Needs staff.employee.manage');

export const personnelPerms = ['staff.position.view', 'staff.position.manage'];
const lifeOf = (a) => (a.state !== 'approved' ? a.state : today() < a.validFrom ? 'planned' : !a.validTo || a.validTo >= today() ? 'effective' : 'ended');
const titleOf = (p) => S.jobs.find((j) => j.id === p.jobId)?.versions.at(-1).title ?? { fa: p.code, en: p.code, fr: p.code };
const occupied = (pid) => S.assignments.filter((a) => a.positionId === pid && a.state === 'approved' && a.kind !== 'acting' && lifeOf(a) === 'effective').length;
const nameOf = (id) => S.employees.find((e) => e.id === id)?.fullName ?? '—';

export function personnelRoutes() {
  const emp = (u) => S.employees.find((e) => e.id === u.match(/personnel\/([^/?]+)/)[1]);
  return [
    ['POST', /^\/__e2e\/personnel\/reset$/, () => { fresh(); return [204, null]; }],
    ['POST', /^\/__e2e\/personnel\/role$/, (_u, raw) => { S.role = body(raw).role ?? 'hr'; return [204, null]; }],
    /* F-078 */
    ['GET', /^\/staff\/org-chart\?/, (u) => {
      const q = new URLSearchParams(u.split('?')[1]); const on = q.get('on') || today(); const projectId = q.get('projectId') || null;
      const c = dom.orgChart(S.positions.map((p) => ({ ...p, title: '' })), S.assignments.map((a) => ({ ...a, name: nameOf(a.employeeId) })), on, projectId);
      return [200, { on, projectId, roots: c.roots, totals: c.totals, titles: Object.fromEntries(S.positions.map((p) => [p.id, titleOf(p)])), projects: [{ id: PROJ, code: 'P-100', name: 'پروژه نمونه' }], can: { manage: manage() } }];
    }],
    ['GET', /^\/staff\/positions$/, () => [200, { items: S.positions.map((p) => ({ ...p, jobCode: S.jobs.find((j) => j.id === p.jobId)?.code, occupied: occupied(p.id) })), legalEntities: [{ id: 'le-1', name: 'شرکت نمونه' }], projects: [{ id: PROJ, code: 'P-100', name: 'پروژه نمونه' }], can: { manage: manage() } }]],
    ['GET', /^\/staff\/jobs$/, () => [200, { items: S.jobs, can: { manage: manage() } }]],
    ['POST', /^\/staff\/jobs$/, (_u, raw) => { if (!manage()) return denied(); const b = body(raw); const id = `j-${++seq}`; S.jobs.push({ id, code: b.code, status: 'active', currentVersionNo: 1, version: 1, versions: [{ versionNo: 1, validFrom: b.validFrom, title: b.title, family: b.family ?? null, level: b.level ?? null, classification: {} }] }); return [201, { id }]; }],
    ['POST', /^\/staff\/positions$/, (_u, raw) => {
      if (!manage()) return denied(); const b = body(raw);
      if (S.positions.some((p) => p.code === b.code)) return problem(409, 'duplicate-code', 'Another position has this code');
      const id = `po-${++seq}`; S.positions.push({ id, code: b.code, jobId: b.jobId, legalEntityId: b.legalEntityId, projectId: b.projectId ?? null, headcount: b.headcount, validFrom: b.validFrom, validTo: null, reportsToId: b.reportsToId ?? null }); return [201, { id }];
    }],
    ['PUT', /^\/staff\/positions\/[^/]+\/reports-to$/, (u, raw) => {
      if (!manage()) return denied(); const id = u.split('/')[3]; const b = body(raw);
      if (dom.reportsToLoop(S.positions, id, b.reportsToId)) return problem(409, 'reports-to-loop', 'A position cannot report to itself or to one of its own subordinates');
      S.positions = S.positions.map((p) => (p.id === id ? { ...p, reportsToId: b.reportsToId } : p)); return [204, null];
    }],
    ['GET', /^\/staff\/assignments(\?|$)/, (u) => { const st = new URLSearchParams(u.split('?')[1] ?? '').get('state'); return [200, { items: S.assignments.filter((a) => !st || a.state === st).map((a) => ({ ...a, employeeName: nameOf(a.employeeId), positionCode: S.positions.find((p) => p.id === a.positionId)?.code, life: lifeOf(a) })).sort((a, b) => b.validFrom.localeCompare(a.validFrom)), can: { manage: manage() } }]; }],
    ['POST', /^\/staff\/assignments$/, (_u, raw) => { if (!manage()) return denied(); const b = body(raw); const id = `as-${++seq}`; S.assignments.push({ id, employeeId: b.employeeId, positionId: b.positionId, kind: b.kind, allocationPct: b.allocationPct, validFrom: b.validFrom, validTo: b.validTo ?? null, state: 'draft', reason: null, version: 1 }); return [201, { id }]; }],
    ['POST', /^\/staff\/assignments\/[^/]+\/approve$/, (u) => {
      if (!manage()) return denied(); const a = S.assignments.find((x) => x.id === u.split('/')[3]); const p = S.positions.find((x) => x.id === a.positionId);
      if (a.kind !== 'acting' && occupied(p.id) >= p.headcount) return problem(400, 'validation', 'The assignment cannot be approved', ['position-full']);
      a.state = 'approved'; a.version++; return [204, null];
    }],
    ['POST', /^\/staff\/assignments\/[^/]+\/cancel$/, (u) => { if (!manage()) return denied(); const a = S.assignments.find((x) => x.id === u.split('/')[3]); a.state = 'cancelled'; a.version++; return [204, null]; }],
    ['POST', /^\/staff\/assignments\/[^/]+\/end$/, (u, raw) => {
      if (!manage()) return denied(); const a = S.assignments.find((x) => x.id === u.split('/')[3]); const b = body(raw);
      a.state = 'superseded'; const id = `as-${++seq}`; S.assignments.push({ ...a, id, validTo: b.validTo, state: 'approved', reason: b.reason, version: 1 }); return [201, { id }];
    }],
    ['GET', /^\/staff\/employees$/, () => [200, { items: S.employees, canManage: manage() }]],
    ['GET', /^\/staff\/personnel\/checklist$/, () => [200, { items: S.employees.filter((e) => e.status === 'active').map((e) => ({ employeeId: e.id, missing: missing(e.id) })) }]],
    ['POST', /^\/staff\/personnel\/import$/, (_u, raw) => {
      if (!manage()) return denied();
      const b = body(raw);
      const parsed = dom.parseStaffRows(b.rows, today());
      if (parsed.unknownHeader) return problem(400, 'import-header', 'No column of names or national ids was found in the first row');
      const seen = new Set();
      const plan = parsed.rows.map((r) => {
        const blocking = r.issues.filter((i) => i === 'national-id' || i === 'iban' || i.endsWith(':date'));
        const match = (r.profile.nationalId && S.employees.find((e) => S.profiles[e.id]?.nationalId === r.profile.nationalId)) || (r.staffCode && S.employees.find((e) => e.staffCode === r.staffCode)) || null;
        const issues = [...r.issues];
        if (match && r.profile.nationalId && S.profiles[match.id]?.nationalId && S.profiles[match.id].nationalId !== r.profile.nationalId) issues.push('code-conflict');
        const key = r.profile.nationalId ?? r.staffCode ?? `#${r.line}`; if (seen.has(key)) issues.push('duplicate-row'); seen.add(key);
        return { line: r.line, fullName: r.fullName, action: blocking.length || issues.length > r.issues.length ? 'error' : match ? 'update' : 'new', employeeId: match?.id ?? null, issues, row: r };
      });
      const summary = { new: plan.filter((p) => p.action === 'new').length, update: plan.filter((p) => p.action === 'update').length, error: plan.filter((p) => p.action === 'error').length };
      if (b.commit) for (const p of plan) {
        if (p.action === 'error') continue;
        let id = p.employeeId;
        if (!id) { id = `0193bbbb-0000-7000-8000-${String(++seq).padStart(12, '0')}`; S.employees.push({ id, ref: `emp:${id}`, userId: null, fullName: p.row.fullName, staffCode: p.row.staffCode, hireDate: p.row.hireDate, endDate: null, position: p.row.position, managerUserId: null, status: 'active', version: 1 }); }
        S.profiles[id] = { ...EMPTY, ...(S.profiles[id] ?? {}), ...Object.fromEntries(Object.entries(p.row.profile).filter(([, v]) => v !== null && v !== '')) };
      }
      return [200, { summary, rows: plan.map(({ row: _r, ...x }) => x), committed: !!b.commit }];
    }],
    ['GET', /^\/staff\/personnel\/[^/]+$/, (u) => { const e = emp(u); return e ? [200, fileView(e)] : problem(404, 'not-found', 'Not found'); }],
    ['PUT', /^\/staff\/personnel\/[^/]+\/profile$/, (u, raw) => {
      if (!manage()) return denied();
      const e = emp(u); const b = { ...EMPTY, ...body(raw) };
      const issues = dom.profileIssues(b, today()).filter((i) => ['national-id', 'iban', 'birth-date'].includes(i));
      if (issues.length) return problem(400, 'validation', 'Some values are not valid', issues);
      if (b.nationalId && S.employees.some((x) => x.id !== e.id && S.profiles[x.id]?.nationalId === b.nationalId)) return problem(409, 'duplicate-national-id', 'Another employee has this national id');
      S.profiles[e.id] = b; return [204, null];
    }],
    ['POST', /^\/staff\/personnel\/[^/]+\/docs$/, (u, raw) => {
      if (!manage()) return denied();
      const e = emp(u); const b = body(raw); const t = TYPES.find((x) => x.key === b.typeKey);
      const id = `0193bbbb-0000-7000-8000-d${String(++seq).padStart(11, '0')}`;
      S.docs.push({ id, employeeId: e.id, typeKey: b.typeKey, fileName: 'رسید.pdf', size: 1024, validUntil: t?.expires ? b.validUntil : null, note: null, at: new Date().toISOString() });
      return [201, { id }];
    }],
    ['DELETE', /^\/staff\/personnel\/[^/]+\/docs\/[^/]+$/, (u) => { if (!manage()) return denied(); const d = u.split('/').pop(); S.docs = S.docs.filter((x) => x.id !== d); return [204, null]; }],
    ['PUT', /^\/staff\/personnel\/[^/]+\/project-codes$/, (u, raw) => {
      if (!manage()) return denied();
      const e = emp(u); const b = body(raw);
      if (S.codes.some((c) => c.projectId === b.projectId && c.code === b.code && c.employeeId !== e.id)) return problem(409, 'duplicate-code', 'Another employee has this code on this project');
      S.codes = [...S.codes.filter((c) => !(c.employeeId === e.id && c.projectId === b.projectId)), ...(b.code ? [{ employeeId: e.id, projectId: b.projectId, code: b.code }] : [])];
      return [204, null];
    }],
  ];
}
