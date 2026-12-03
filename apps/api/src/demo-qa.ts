/* The QA company on STAGING for the independent auditor (owner's request 1405/09/12; docs/qa/QA_TENANT.md): one isolated
   synthetic company, eight role accounts and one supporting site supervisor, realistic data across the modules that are
   released on staging, rebuilt the same way by "qa-reset". Everything goes through the application's own services and
   their rules, never by writing business tables directly.

   Isolation: the company is a tenant of its own (kind sandbox, slug qa-audit); its people are @example.invalid and
   belong to no other company. The reset removes only this tenant (purgeTenant) and, with --new-passwords, only these
   synthetic people (purgeUser). No other company, person or the production site is touched.

   Accounts stay the same across resets: a person who exists keeps their password and their two-step sign-in, so the
   auditor's credentials and authenticator keep working. "--new-passwords" recreates the people with new random
   passwords (when a password was changed or an account is locked). Passwords are written only to one file next to the
   environment (mode 600) and never printed, committed or put in an issue. */
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Kysely } from 'kysely';
import { fromBin, toBin } from '@pax/db';
import { systemContext, type RequestContext } from '@pax/shared';
import type { INestApplicationContext } from '@nestjs/common';
import { randomToken } from './kernel/crypto';
import type { Database } from './kernel/db';
import { purgeTenant, purgeUser } from './tools/purge';

export const QA_SLUG = 'qa-audit';
type Key = 'admin' | 'pm' | 'hse' | 'quality' | 'finance' | 'procurement' | 'employee' | 'auditor' | 'supervisor';
/* the role each requested account plays, and the PAX roles that give it (see docs/qa/QA_TENANT.md for the reasons) */
export const QA_PEOPLE: readonly { key: Key; name: string; role: string }[] = [
  { key: 'admin', name: 'Hélène Moreau (QA — Company administrator)', role: 'Company Administrator' },
  { key: 'pm', name: 'Daniel Okafor (QA — Project manager)', role: 'Project Manager' },
  { key: 'hse', name: 'مریم کاظمی (QA — مدیر HSE)', role: 'HSE Manager' },
  { key: 'quality', name: 'Julien Petit (QA — Quality manager)', role: 'Quality Manager' },
  { key: 'finance', name: 'رضا توکلی (QA — مدیر مالی)', role: 'Finance Manager' },
  { key: 'procurement', name: 'Sofia Rossi (QA — Procurement manager)', role: 'Procurement Manager' },
  { key: 'employee', name: 'Karim Benali (QA — Employee)', role: 'Employee' },
  { key: 'auditor', name: 'Anna Schmidt (QA — Read-only auditor)', role: 'Read-only Auditor' },
  { key: 'supervisor', name: 'Lucas Martin (QA — Site supervisor, supporting account)', role: 'Site supervisor (supporting)' },
];
export const qaEmail = (k: Key) => `qa.${k}@example.invalid`;

const readCredentials = (file: string): Map<string, string> => {
  const m = new Map<string, string>();
  if (!existsSync(file)) return m;
  for (const line of readFileSync(file, 'utf8').split('\n')) { const [e, p] = line.split('\t'); if (e && p && !e.startsWith('#')) m.set(e.trim(), p.trim()); }
  return m;
};

export async function resetQaCompany(app: INestApplicationContext, database: Database, mig: Kysely<any>, auditDb: string | undefined, credentialsFile: string, newPasswords: boolean) {
  const { IdentityService, normalizeEmail } = await import('./modules/identity/public-api');
  const { PlatformService } = await import('./modules/platform/public-api');
  const { CompanyService, StructureService } = await import('./modules/company-core/public-api');
  const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
  const { WorkflowService } = await import('./modules/workflow/public-api');
  const { IncidentService } = await import('./modules/hse-quality/application/incident.service');
  const { QualityService } = await import('./modules/quality/application/quality.service');
  const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService); const structure = app.get(StructureService);
  const roleTemplates = app.get(RoleTemplateService); const wf = app.get(WorkflowService); const incidents = app.get(IncidentService); const quality = app.get(QualityService);

  /* 1. only this synthetic company goes; its people go only when new passwords are asked for */
  const old = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', QA_SLUG).executeTakeFirst();
  if (old) await purgeTenant(mig, fromBin(old.id), auditDb);
  const known = newPasswords ? new Map<string, string>() : readCredentials(credentialsFile);
  const ids = {} as Record<Key, string>; const lines: string[] = []; let kept = 0;
  for (const p of QA_PEOPLE) {
    const email = qaEmail(p.key);
    const row = await mig.selectFrom('idn_users').select('id').where('email_normalized', '=', normalizeEmail(email)).executeTakeFirst();
    if (row && known.has(email)) { ids[p.key] = fromBin(row.id); lines.push(`${email}\t${known.get(email)}`); kept++; continue; }
    if (row) await purgeUser(mig, email);
    const pw = `${randomToken(15)}-${randomToken(6)}`;
    ids[p.key] = await identity.createUser(email, p.name, pw, { verified: true });
    lines.push(`${email}\t${pw}`);
  }
  writeFileSync(credentialsFile, `# PAX staging QA company "${QA_SLUG}" (synthetic). Rebuild: node dist/demo.js qa-reset [--new-passwords]\n${lines.join('\n')}\n`, { mode: 0o600 });
  chmodSync(credentialsFile, 0o600);

  /* 2. the company: a French parent with an Iranian subsidiary, so EN, FR and FA, two currencies and two calendars are real */
  const tid = await platform.createTenant({ slug: QA_SLUG, displayName: 'PAX QA — Atlas Industries (synthetic)', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' } as never);
  await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'qa');
  await platform.activateTenant(tid, 'qa');
  /* the business modules released on staging (beta; finance since 1405/09/12); procurement is not built (docs/qa/QA_TENANT.md) */
  for (const key of ['hse-quality', 'quality', 'site', 'project-controls', 'finance']) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'QA company for the independent auditor (staging, synthetic)' } as never);
  const { legalEntityId: leFr } = await company.setupCompany(tid, { name: 'Atlas Industries (synthetic)', legalName: 'Atlas Industries SAS (synthetic)', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, ids.admin);
  await roleTemplates.sync(tid);
  const sys: RequestContext = systemContext('qa-reset', 'demo', tid);
  const as = (k: Key): RequestContext => ({ requestId: 'qa-reset', actor: { kind: 'user', userId: ids[k], channel: 'ui' }, tenantId: tid, locale: 'en', startedAt: Date.now() });
  await platform.reserve(tid, 'legal_entities');
  const leIr = await company.createLegalEntity(sys, { name: 'اطلس صنعت ایران (نمونه)', country: 'IR', currency: 'IRR', registrationNo: 'QA-IR-001' }, ids.admin);
  const main = (await database.tenant(sys).selectFrom('core_org_units').select(['id', 'code']).execute()).find((u) => u.code === 'MAIN')!;
  for (const [code, name] of [['ENG', 'Engineering'], ['OPS', 'Operations'], ['HSE', 'Health, safety and environment'], ['QUA', 'Quality'], ['FIN', 'Finance'], ['PROC', 'Procurement']] as const) {
    await company.createOrgUnit(sys, { legalEntityId: leFr, parentId: fromBin(main.id), code, name }, ids.admin);
  }
  const unitIds: Record<string, string> = {};
  for (const u of [
    { code: 'SITE-LYS', name: 'Lyon logistics hub — construction site (synthetic)', type: 'site', le: leFr, country: 'FR', tz: 'Europe/Paris' },
    { code: 'FAC-TBZ', name: 'کارخانه‌ی پمپ تبریز (نمونه)', type: 'factory', le: leIr, country: 'IR', tz: 'Asia/Tehran' },
  ]) {
    await structure.createUnit(as('admin'), { code: u.code, name: u.name, type: u.type, legalEntityId: u.le, parentId: null, status: 'active', country: u.country, timezone: u.tz } as never);
    unitIds[u.code] = fromBin((await database.tenant(sys).selectFrom('core_operational_units').select('id').where('code', '=', u.code).executeTakeFirstOrThrow()).id);
  }
  const projectIds: Record<string, string> = {};
  for (const p of [
    { code: 'QA-P1', name: 'Lyon logistics hub extension (synthetic)', le: leFr, start: '2026-03-02', end: '2027-11-30', status: 'active', unit: 'SITE-LYS' },
    { code: 'QA-P2', name: 'بازسازی ایستگاه پمپاژ تبریز (نمونه)', le: leIr, start: '2026-05-01', end: '2027-06-30', status: 'active', unit: null },
    { code: 'QA-P3', name: 'Warehouse solar roof — phase 2 (synthetic)', le: leFr, start: '2027-01-15', end: '2027-09-30', status: 'planned', unit: null },
  ]) {
    await platform.reserve(tid, 'active_projects');
    projectIds[p.code] = await company.createProject(as('admin'), { code: p.code, name: p.name, legalEntityId: p.le, orgUnitId: null, startDate: p.start, endDate: p.end }, ids.admin);
    if (p.status !== 'planned') await database.tenant(sys).updateTable('core_projects').set({ status: p.status }).where('code', '=', p.code).execute();
    if (p.unit) await structure.setProjectUnit(as('admin'), projectIds[p.code]!, unitIds[p.unit]!);
  }
  const P1 = projectIds['QA-P1']!; const P2 = projectIds['QA-P2']!;

  /* 3. people and roles (least privilege; each assignment has its reason, as in the members page) */
  for (const p of QA_PEOPLE) if (p.key !== 'admin') { await platform.reserve(tid, 'users_full'); await company.activate(tid, ids[p.key], []); }
  const members = await company.listMembers(sys);
  const mid = (k: Key) => members.find((m) => m.userId === ids[k])!.id;
  const project = (id: string) => ({ type: 'project' as const, id });
  const whole = { type: 'company' as const, id: null };
  const grants: [Key, string, { type: 'company' | 'project'; id: string | null }, string][] = [
    ['pm', 'project-manager', project(P1), 'Project manager of QA-P1'],
    ['pm', 'project-manager', project(P2), 'Project manager of QA-P2'],
    ['pm', 'project-controller', project(P1), 'Plans and updates the schedule of QA-P1'],
    ['hse', 'hse-officer', whole, 'HSE manager of the company'],
    ['quality', 'qc-engineer', whole, 'Quality manager of the company'],
    ['quality', 'library-manager', whole, 'Adopts PAX library templates (ADR-054)'],
    ['finance', 'chief-accountant', whole, 'Finance manager: the books of both legal entities (sets up, posts, closes periods)'],
    ['finance', 'finance-officer', whole, 'Finance manager: project costs and the finance stages of forms'],
    ['procurement', 'storekeeper', whole, 'Procurement manager: store stage of material and purchase forms (no procurement module yet)'],
    ['employee', 'project-member', project(P1), 'Site engineer on QA-P1'],
    ['auditor', 'read-only', whole, 'Internal auditor: reads the company, changes nothing'],
    ['supervisor', 'site-supervisor', project(P1), 'Supervises the QA-P1 site: first approver of its forms and reports'],
  ];
  for (const [k, roleKey, scope, reason] of grants) await company.assignRole(sys, { membershipId: mid(k), roleKey, scope, reason }, ids.admin);
  for (const [k, pid, title] of [['pm', P1, 'Project manager'], ['pm', P2, 'Project manager'], ['employee', P1, 'Site engineer'], ['supervisor', P1, 'Site supervisor']] as const) {
    await company.addProjectMember(as('admin'), pid, mid(k), title);
  }

  /* 4. records in each released module, through the services and their rules. General requests go to executives and,
     with none in this company, to the company administrator (the route's fallback) */
  const r1 = await wf.submitGeneral(as('employee'), { title: 'Rent a 50 t mobile crane for two weeks (synthetic)', description: 'Roof steel erection, grid lines C–F. Three quotes attached later.', projectId: P1 });
  await wf.act(as('admin'), { requestId: r1.requestId, expectedRound: 1, stage: 'approval', action: 'approve', comment: 'Approved; book the crane from a certified supplier.' });
  await wf.submitGeneral(as('employee'), { title: 'Extra night shift for the slab pour on level 2 (synthetic)', description: 'Pour window 22:00–06:00; lighting and security to be arranged.', projectId: P1 });
  await wf.submitGeneral(as('pm'), { title: 'Approve the revised look-ahead schedule for QA-P2 (synthetic)', projectId: P2 });

  await incidents.quickReport(as('employee'), { projectId: P1 }, { occurredOn: '2026-11-20', occurredTime: '09:40', title: 'Unsecured ladder at the loading dock (synthetic)', location: 'Dock 3', description: 'Ladder not tied off; nobody was on it. Taken out of use.',
    immediateAction: 'Ladder removed and tagged', eventTypes: ['near-miss'] as never, persons: [], potential: 'high', photos: [], privacy: true });
  await incidents.quickReport(as('hse'), { unitId: unitIds['FAC-TBZ']! }, { occurredOn: '2026-11-18', occurredTime: '14:05', title: 'دست‌کش گیر کرده در دستگاه تراش (نمونه)', location: 'خط ماشین‌کاری', description: 'اپراتور دست را به‌موقع بیرون کشید؛ آسیب سطحی.',
    immediateAction: 'دستگاه متوقف شد', eventTypes: ['injury'] as never, persons: [{ person: 'Operator A (synthetic)', employer: 'own', employerName: null }], potential: 'medium', photos: [], privacy: true });

  /* the French books, set up by the finance manager, with two vouchers written and not posted: nobody posts their own
     voucher, so posting needs a second finance person (scenario S16). The Iranian books are left to set up (S17). */
  const { FinanceService } = await import('./modules/finance/application/finance.service');
  const fin = app.get(FinanceService);
  await fin.setup(as('finance'), leFr, { standard: 'fr', calendar: 'gregorian', currency: 'EUR', decimals: 2, firstYear: 2026, template: 'standard' });
  const line = (account: string, debit: string, credit: string) => ({ account, details: [], debit, credit });
  await fin.createVoucher(as('finance'), leFr, { date: '2026-03-02', description: 'Share capital paid in (synthetic)', reference: 'QA-CAP-01', lines: [line('512000', '500000.00', '0'), line('101000', '0', '500000.00')] });
  await fin.createVoucher(as('finance'), leFr, { date: '2026-04-15', description: 'Rebar for QA-P1, supplier invoice F-2026-118 (synthetic)', reference: 'F-2026-118', lines: [line('601000', '18400.00', '0'), line('445660', '3680.00', '0'), line('401000', '0', '22080.00')] });

  await quality.raiseNcr(as('quality'), { projectId: P1 }, { source: 'site', severity: 'major', title: 'Anchor bolts of column C4 out of position (synthetic)', description: 'Offset 18 mm against the drawing; base plate cannot be set.', requirement: 'Drawing S-102 rev. C: tolerance ±6 mm', containment: 'Column C4 erection on hold', workLabel: null } as never);
  await quality.raiseNcr(as('quality'), { unitId: unitIds['FAC-TBZ']! }, { source: 'supplier', severity: 'minor', title: 'پوسته‌ی پمپ با گواهی ناقص تحویل شد (نمونه)', description: 'گواهی ۳.۱ برای ۲ قطعه از ۱۰ قطعه نیست.', requirement: null, containment: 'قطعه‌ها قرنطینه شدند', workLabel: null } as never);

  /* 5. isolation, checked on the result: each QA person is a member of this company only, and the company is a sandbox */
  const memberships = await mig.selectFrom('core_memberships').select(['tenant_id', 'user_id']).where('user_id', 'in', Object.values(ids).map((id) => toBin(id))).execute();
  const elsewhere = memberships.filter((m) => fromBin(m.tenant_id) !== tid);
  const kind = (await mig.selectFrom('plat_tenants').select('kind').where('slug', '=', QA_SLUG).executeTakeFirstOrThrow()).kind;
  if (elsewhere.length || memberships.length !== QA_PEOPLE.length || kind !== 'sandbox') throw new Error(`qa: isolation check failed (other companies ${elsewhere.length}, memberships ${memberships.length}, kind ${kind})`);
  console.log(`qa: isolation checked — ${memberships.length} people, each a member of ${QA_SLUG} only; tenant kind ${kind}`);
  console.log(`qa: company "${QA_SLUG}" rebuilt — 2 legal entities, 2 units, 3 projects, ${QA_PEOPLE.length} people (${kept} kept with their password, ${QA_PEOPLE.length - kept} new), 3 requests, 2 incidents, 2 nonconformities, French books with 2 vouchers; credentials in ${credentialsFile} (mode 600)`);
}
