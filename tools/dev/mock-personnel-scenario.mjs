/* F-070 personnel file, development only, synthetic people only, with the real rules (@pax/domain personnel.ts): the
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

export function personnelRoutes() {
  const emp = (u) => S.employees.find((e) => e.id === u.match(/personnel\/([^/?]+)/)[1]);
  return [
    ['POST', /^\/__e2e\/personnel\/reset$/, () => { fresh(); return [204, null]; }],
    ['POST', /^\/__e2e\/personnel\/role$/, (_u, raw) => { S.role = body(raw).role ?? 'hr'; return [204, null]; }],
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
