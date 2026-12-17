/* The demonstration ecosystem on STAGING (ADR-051, gate 2): eight synthetic companies, one per industry family the
   owner named (EPC, manufacturing, energy, trading, oil and gas, engineering, services, holding), each built the way
   that industry works: factories and production lines, power plants grouped in a portfolio, a refinery with its
   process units, warehouses without any project, subsidiaries under a holding. Everything goes through the
   application's own services and their rules (structure, roles, entitlements, the quick incident report, the
   nonconformity), never by writing tables directly. Reproducible: fixed names and dates; "ecosystem-reset" removes it
   all, "ecosystem" builds it again the same way. Synthetic only: people are @example.invalid, every company and
   place is invented and says so. Passwords are random, written to one file next to the environment (mode 600). */
import { chmodSync, writeFileSync } from 'node:fs';
import type { Kysely } from 'kysely';
import { fromBin } from '@pax/db';
import { systemContext, type RequestContext } from '@pax/shared';
import type { INestApplicationContext } from '@nestjs/common';
import { randomToken } from './kernel/crypto';
import type { Database } from './kernel/db';
import { purgeTenant, purgeUser } from './tools/purge';

type UnitType = 'site' | 'facility' | 'factory' | 'production-line' | 'power-plant' | 'refinery' | 'process-plant' | 'warehouse' | 'distribution-center' | 'branch' | 'office';
interface UnitSpec { code: string; name: string; type: UnitType; parent?: string; entity?: number; country?: string }
interface Company {
  slug: string; industry: string; name: string; legalName: string; country: string; currency: string; locale: 'fa' | 'en' | 'fr'; timezone: string;
  entities?: { name: string; country: string; currency: string }[];
  orgUnits: { code: string; name: string }[];
  units: UnitSpec[];
  projects: { code: string; name: string; start: string; end: string; unit?: string }[];
  portfolio?: { code: string; name: string; type: string; of: ('units' | 'projects' | 'entities')[] };
  incident: { at: string; occurredOn: string; title: string; eventTypes: string[]; potential: 'low' | 'medium' | 'high' | 'critical'; injured?: boolean; description: string };
  ncr: { at: string; title: string; source: 'site' | 'supplier' | 'internal' | 'client'; severity: 'minor' | 'major' | 'critical'; description: string };
}

export const ECOSYSTEM: Company[] = [
  { slug: 'demo-epc', industry: 'EPC', name: 'البرز صنعت (EPC نمونه)', legalName: 'شرکت البرز صنعت نمونه (سهامی خاص)', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran',
    orgUnits: [{ code: 'ENG', name: 'مهندسی' }, { code: 'PROC', name: 'تأمین کالا' }, { code: 'CONST', name: 'اجرا' }],
    units: [{ code: 'YARD-1', name: 'کارگاه ساخت و پیش‌ساخت (نمونه)', type: 'site' }],
    projects: [{ code: 'EPC-01', name: 'توسعه‌ی واحد فرآورش گاز (نمونه)', start: '2026-03-21', end: '2028-03-20' }, { code: 'EPC-02', name: 'خط لوله‌ی ۲۴ اینچ نفت خام، ۸۵ کیلومتر (نمونه)', start: '2026-05-01', end: '2027-10-30' }],
    portfolio: { code: 'PF-EPC', name: 'پروژه‌های EPC (نمونه)', type: 'project', of: ['projects'] },
    incident: { at: 'project:EPC-01', occurredOn: '2026-11-12', title: 'سقوط آچار از تراز ۱۲ متری کنار گذرگاه', eventTypes: ['near-miss', 'dropped-object'], potential: 'high', description: 'آچار از دست جوشکار روی داربست افتاد؛ کسی زیر آن نبود.' },
    ncr: { at: 'project:EPC-01', title: 'جوش سر به سر خط ۸ اینچ در رادیوگرافی رد شد', source: 'site', severity: 'major', description: 'تخلخل خوشه‌ای در جوش W-118؛ گزارش RT-0412.' } },
  { slug: 'demo-mfg', industry: 'Manufacturing', name: 'سپید قطعه (تولید نمونه)', legalName: 'شرکت سپید قطعه نمونه', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran',
    orgUnits: [{ code: 'PROD', name: 'تولید' }, { code: 'QA', name: 'تضمین کیفیت' }, { code: 'MNT', name: 'نگهداری و تعمیرات' }],
    units: [{ code: 'FA1', name: 'کارخانه‌ی ریخته‌گری (نمونه)', type: 'factory' }, { code: 'FA1-L1', name: 'خط ریخته‌گری ۱', type: 'production-line', parent: 'FA1' }, { code: 'FA1-L2', name: 'خط ماشین‌کاری ۲', type: 'production-line', parent: 'FA1' },
      { code: 'FA2', name: 'کارخانه‌ی مونتاژ (نمونه)', type: 'factory' }],
    projects: [], portfolio: { code: 'PF-MFG', name: 'کارخانه‌ها (نمونه)', type: 'manufacturing', of: ['units'] },
    incident: { at: 'unit:FA1-L2', occurredOn: '2026-11-08', title: 'گیر کردن انگشت در قالب پرس', eventTypes: ['injury'], potential: 'high', injured: true, description: 'حفاظ پرس برای تعویض قالب باز بود.' },
    ncr: { at: 'unit:FA2', title: 'قطر داخلی بوش خارج از تلرانس (محموله‌ی تأمین‌کننده)', source: 'supplier', severity: 'major', description: '۴۰ قطعه از ۲۰۰ قطعه‌ی نمونه‌برداری‌شده رد شد.' } },
  { slug: 'demo-energy', industry: 'Energy', name: 'تابش انرژی پاک (نمونه)', legalName: 'شرکت تابش انرژی پاک نمونه', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran',
    orgUnits: [{ code: 'OPS', name: 'بهره‌برداری' }, { code: 'AM', name: 'مدیریت دارایی' }],
    units: [{ code: 'SOL-1', name: 'نیروگاه خورشیدی ۱۰ مگاواتی (نمونه)', type: 'power-plant' }, { code: 'SOL-2', name: 'نیروگاه خورشیدی ۵ مگاواتی (نمونه)', type: 'power-plant' }, { code: 'WND-1', name: 'مزرعه‌ی بادی ۲۰ مگاواتی (نمونه)', type: 'power-plant' }],
    projects: [], portfolio: { code: 'PF-PWR', name: 'نیروگاه‌ها (نمونه)', type: 'energy', of: ['units'] },
    incident: { at: 'unit:SOL-1', occurredOn: '2026-11-03', title: 'جرقه در جعبه‌ی تقسیم اینورتر ۳ هنگام بازدید', eventTypes: ['near-miss', 'electrical'], potential: 'critical', description: 'کابل ایزوله نشده بود؛ کسی آسیب ندید.' },
    ncr: { at: 'unit:SOL-2', title: 'گشتاور پیچ‌های سازه‌ی پنل کمتر از مقدار مشخصات', source: 'internal', severity: 'minor', description: 'در ۱۲ ردیف از ۸۰ ردیف.' } },
  { slug: 'demo-trade', industry: 'Trading', name: 'Caspian Trading (exemple)', legalName: 'Caspian Trading SARL (exemple)', country: 'FR', currency: 'EUR', locale: 'fr', timezone: 'Europe/Paris',
    entities: [{ name: 'Caspian Trading FZE (sample)', country: 'AE', currency: 'AED' }],
    orgUnits: [{ code: 'SALES', name: 'Ventes' }, { code: 'LOG', name: 'Logistique' }],
    units: [{ code: 'WH-LYS', name: 'Entrepôt de Lyon (exemple)', type: 'warehouse' }, { code: 'DC-MRS', name: 'Centre de distribution de Marseille (exemple)', type: 'distribution-center' }, { code: 'BR-DXB', name: 'Bureau de Dubaï (exemple)', type: 'branch', entity: 1, country: 'AE' }],
    projects: [], portfolio: { code: 'PF-TRD', name: 'Sites commerciaux (exemple)', type: 'commercial', of: ['units'] },
    incident: { at: 'unit:WH-LYS', occurredOn: '2026-11-14', title: 'Chariot élévateur contre un rack', eventTypes: ['property-damage', 'vehicle'], potential: 'medium', description: 'Rack endommagé, déchargé et isolé.' },
    ncr: { at: 'unit:DC-MRS', title: 'Lot reçu avec emballages écrasés', source: 'supplier', severity: 'minor', description: '12 cartons sur 60.' } },
  { slug: 'demo-oilgas', industry: 'Oil and gas', name: 'پالایش کارون (نمونه)', legalName: 'شرکت پالایش کارون نمونه', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran',
    orgUnits: [{ code: 'OPS', name: 'بهره‌برداری' }, { code: 'TS', name: 'خدمات فنی' }, { code: 'HSE', name: 'ایمنی و محیط زیست' }],
    units: [{ code: 'REF-1', name: 'پالایشگاه کارون (نمونه)', type: 'refinery' }, { code: 'CDU', name: 'واحد تقطیر اتمسفریک', type: 'process-plant', parent: 'REF-1' }, { code: 'HDS', name: 'واحد گوگردزدایی', type: 'process-plant', parent: 'REF-1' }],
    projects: [{ code: 'TA-1405', name: 'تعمیرات اساسی واحد تقطیر ۱۴۰۵ (نمونه)', start: '2026-09-23', end: '2026-12-21', unit: 'CDU' }],
    incident: { at: 'unit:CDU', occurredOn: '2026-11-06', title: 'نشت از درزگیر پمپ P-104B', eventTypes: ['loss-of-containment'], potential: 'high', description: 'حدود ۴۰ لیتر نفت سفید؛ پمپ متوقف و ایزوله شد.' },
    ncr: { at: 'unit:REF-1', title: 'گواهی آزمون شیر ایمنی PSV-221 در پرونده نیست', source: 'internal', severity: 'major', description: 'در بازرسی پرونده‌ی تجهیزات.' } },
  { slug: 'demo-eng', industry: 'Engineering', name: 'Pardis Engineering (sample)', legalName: 'Pardis Engineering Consultants (sample)', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris',
    orgUnits: [{ code: 'PRC', name: 'Process' }, { code: 'MEC', name: 'Mechanical' }, { code: 'ELE', name: 'Electrical' }, { code: 'CIV', name: 'Civil' }],
    units: [{ code: 'HQ', name: 'Head office (sample)', type: 'office' }],
    projects: [{ code: 'ENG-01', name: 'FEED study, gas compression station (sample)', start: '2026-06-01', end: '2027-02-28' }, { code: 'ENG-02', name: 'Detail design, water treatment plant (sample)', start: '2026-09-01', end: '2027-08-31' }],
    incident: { at: 'unit:HQ', occurredOn: '2026-11-17', title: 'Slip on a wet floor at the entrance', eventTypes: ['near-miss'], potential: 'low', description: 'No injury; the cleaning sign was missing.' },
    ncr: { at: 'project:ENG-02', title: 'Drawing issued for construction without its check signature', source: 'internal', severity: 'major', description: 'Drawing WTP-C-2041 rev. B.' } },
  { slug: 'demo-services', industry: 'Services', name: 'نیک خدمات (نمونه)', legalName: 'شرکت نیک خدمات نمونه', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran',
    orgUnits: [{ code: 'FM', name: 'خدمات تأسیسات' }, { code: 'CLN', name: 'نظافت' }],
    units: [{ code: 'S-TWR', name: 'برج اداری مشتری الف (نمونه)', type: 'site' }, { code: 'S-HSP', name: 'بیمارستان مشتری ب (نمونه)', type: 'site' }, { code: 'S-MAL', name: 'مرکز خرید مشتری ج (نمونه)', type: 'site' }],
    projects: [], portfolio: { code: 'PF-FM', name: 'قراردادهای خدمات (نمونه)', type: 'facility', of: ['units'] },
    incident: { at: 'unit:S-HSP', occurredOn: '2026-11-10', title: 'پاشیدن ماده‌ی ضدعفونی به چشم نظافتچی', eventTypes: ['injury'], potential: 'medium', injured: true, description: 'عینک ایمنی نزده بود؛ شست‌وشو و کمک اولیه.' },
    ncr: { at: 'unit:S-MAL', title: 'شکایت مشتری از تأخیر رسیدگی به خرابی آسانسور', source: 'client', severity: 'minor', description: 'پاسخ پس از ۶ ساعت؛ تعهد قرارداد ۲ ساعت.' } },
  { slug: 'demo-holding', industry: 'Holding', name: 'گروه پارسیان (هلدینگ نمونه)', legalName: 'شرکت گروه پارسیان نمونه (سهامی عام)', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran',
    entities: [{ name: 'پارسیان سازه (زیرمجموعه‌ی نمونه)', country: 'IR', currency: 'IRR' }, { name: 'Parsian Europe SAS (filiale exemple)', country: 'FR', currency: 'EUR' }],
    orgUnits: [{ code: 'BOARD', name: 'هیئت‌مدیره و راهبری' }, { code: 'FIN', name: 'مالی گروه' }],
    units: [{ code: 'FA-PS', name: 'کارخانه‌ی بتن پارسیان (نمونه)', type: 'factory', entity: 1 }],
    projects: [{ code: 'PS-01', name: 'مجتمع مسکونی پارسیان (نمونه)', start: '2026-04-01', end: '2028-06-30' }],
    portfolio: { code: 'PF-GRP', name: 'شرکت‌های گروه (نمونه)', type: 'investment', of: ['entities'] },
    incident: { at: 'unit:FA-PS', occurredOn: '2026-11-11', title: 'واژگونی جزئی میکسر در محوطه', eventTypes: ['vehicle', 'property-damage'], potential: 'high', description: 'زمین پس از باران نشست کرد؛ راننده آسیبی ندید.' },
    ncr: { at: 'project:PS-01', title: 'مقاومت نمونه‌ی ۲۸ روزه‌ی بتن سقف طبقه‌ی ۴ کمتر از رده', source: 'site', severity: 'critical', description: 'C25 به‌جای C30؛ آزمایش غیرمخرب در جریان است.' } },
];

const PEOPLE = (slug: string) => [
  { key: 'admin', email: `${slug}.admin@example.invalid`, name: 'Admin (synthetic)' },
  { key: 'hse', email: `${slug}.hse@example.invalid`, name: 'HSE officer (synthetic)' },
  { key: 'qc', email: `${slug}.qc@example.invalid`, name: 'Quality engineer (synthetic)' },
  { key: 'ops', email: `${slug}.ops@example.invalid`, name: 'Operations manager (synthetic)' },
] as const;

export async function buildEcosystem(app: INestApplicationContext, database: Database, mig: Kysely<any>, credentialsFile: string) {
  const { IdentityService } = await import('./modules/identity/public-api');
  const { PlatformService } = await import('./modules/platform/public-api');
  const { CompanyService, StructureService } = await import('./modules/company-core/public-api');
  const { IncidentService } = await import('./modules/hse-quality/application/incident.service');
  const { QualityService } = await import('./modules/quality/application/quality.service');
  const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
  const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService); const structure = app.get(StructureService);
  const incidents = app.get(IncidentService); const quality = app.get(QualityService); const roleTemplates = app.get(RoleTemplateService);
  const lines: string[] = [];
  for (const c of ECOSYSTEM) {
    if (await mig.selectFrom('plat_tenants').select('id').where('slug', '=', c.slug).executeTakeFirst()) { console.log(`ecosystem: ${c.slug} exists, kept`); continue; }
    const ids: Record<string, string> = {};
    for (const p of PEOPLE(c.slug)) { const pw = `${randomToken(15)}-${randomToken(6)}`; ids[p.key] = await identity.createUser(p.email, p.name, pw, { verified: true }); lines.push(`${p.email}\t${pw}`); }
    const tid = await platform.createTenant({ slug: c.slug, displayName: c.name, kind: 'sandbox', country: c.country, locale: c.locale, timezone: c.timezone, currency: c.currency, createdVia: 'test' } as never);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'demo');
    await platform.activateTenant(tid, 'demo');
    /* safety and quality for all; the site and the schedule where the company works in projects */
    for (const key of ['hse-quality', 'quality', ...(c.projects.length ? ['site', 'project-controls'] : [])]) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: `Demonstration ecosystem (${c.industry}), staging` } as never);
    const { legalEntityId: le0 } = await company.setupCompany(tid, { name: c.name, legalName: c.legalName, country: c.country, currency: c.currency, locale: c.locale, timezone: c.timezone }, ids.admin!);
    /* the roles of the entitled modules (safety officer, quality control…), as the ten-minute sync would make them */
    await roleTemplates.sync(tid);
    const sys: RequestContext = systemContext('demo-ecosystem', 'demo', tid);
    const as = (key: string): RequestContext => ({ requestId: 'demo-ecosystem', actor: { kind: 'user', userId: ids[key]!, channel: 'ui' }, tenantId: tid, locale: c.locale, startedAt: Date.now() });
    const entities = [le0];
    for (const e of c.entities ?? []) { await platform.reserve(tid, 'legal_entities'); entities.push(await company.createLegalEntity(sys, { name: e.name, country: e.country, currency: e.currency, registrationNo: 'DEMO' }, ids.admin!)); }
    const main = (await database.tenant(sys).selectFrom('core_org_units').select(['id', 'code']).execute()).find((u) => u.code === 'MAIN')!;
    for (const o of c.orgUnits) await company.createOrgUnit(sys, { legalEntityId: le0, parentId: fromBin(main.id), code: o.code, name: o.name }, ids.admin!);
    /* people and their roles, company-wide */
    for (const key of ['hse', 'qc', 'ops']) { await platform.reserve(tid, 'users_full'); await company.activate(tid, ids[key]!, []); }
    const members = await company.listMembers(sys);
    const mid = (key: string) => members.find((m) => m.userId === ids[key])!.id;
    for (const [key, role, why] of [['hse', 'hse-officer', 'Safety officer of the company'], ['qc', 'qc-engineer', 'Quality control of the company'], ['qc', 'library-manager', 'Adopts the library templates (ADR-054)'], ['ops', 'executive', 'Operations management']] as const) {
      await company.assignRole(sys, { membershipId: mid(key), roleKey: role, scope: { type: 'company', id: null }, reason: why }, ids.admin!);
    }
    /* operational units, parents first */
    const unitIds: Record<string, string> = {};
    for (const u of c.units) {
      const b = { code: u.code, name: u.name, type: u.type, legalEntityId: entities[u.entity ?? 0]!, parentId: u.parent ? unitIds[u.parent] : null, status: 'active', country: u.country ?? c.country, timezone: c.timezone } as never;
      await structure.createUnit(as('admin'), b);
      const row = await database.tenant(sys).selectFrom('core_operational_units').select('id').where('code', '=', u.code).executeTakeFirstOrThrow();
      unitIds[u.code] = fromBin(row.id);
    }
    const projectIds: Record<string, string> = {};
    for (const p of c.projects) {
      await platform.reserve(tid, 'active_projects');
      projectIds[p.code] = await company.createProject(as('admin'), { code: p.code, name: p.name, legalEntityId: le0, orgUnitId: null, startDate: p.start, endDate: p.end }, ids.admin!);
      await database.tenant(sys).updateTable('core_projects').set({ status: 'active' }).where('code', '=', p.code).execute();
      if (p.unit) await structure.setProjectUnit(as('admin'), projectIds[p.code]!, unitIds[p.unit]!);
    }
    /* the operations manager supervises the first project's site: they report nonconformities there, quality control
       decides them (someone other than the author approves: ADR-049) */
    if (c.projects.length) await company.assignRole(sys, { membershipId: mid('ops'), roleKey: 'site-supervisor', scope: { type: 'project', id: projectIds[c.projects[0]!.code]! }, reason: 'Supervises the site of the first project (demonstration)' }, ids.admin!)
    /* the company-wide staff requests (trip orders, leave) the operations manager writes are approved by a person, not
       the administrators' fallback (the forms lifecycle on staging, ADR-051 gate 5): the safety officer supervises them
       in this demonstration */
    await company.assignRole(sys, { membershipId: mid('hse'), roleKey: 'site-supervisor', scope: { type: 'company', id: null }, reason: 'Supervises the company-wide staff requests (demonstration)' }, ids.admin!);
    /* ADR-056: the safety officer and the quality engineer report to the operations manager (line manager) */
    for (const k of ['hse', 'qc']) await company.setManager(sys, mid(k), mid('ops'), ids.admin!);
    if (c.portfolio) {
      await structure.createPortfolio(as('admin'), { code: c.portfolio.code, name: c.portfolio.name, type: c.portfolio.type } as never);
      const pf = await database.tenant(sys).selectFrom('core_portfolios').select('id').where('code', '=', c.portfolio.code).executeTakeFirstOrThrow();
      const add = [
        ...(c.portfolio.of.includes('units') ? c.units.filter((u) => !u.parent).map((u) => ({ kind: 'operational-unit' as const, id: unitIds[u.code]! })) : []),
        ...(c.portfolio.of.includes('projects') ? Object.values(projectIds).map((id) => ({ kind: 'project' as const, id })) : []),
        ...(c.portfolio.of.includes('entities') ? entities.map((id) => ({ kind: 'legal-entity' as const, id })) : []),
      ];
      await structure.changeMembers(as('admin'), fromBin(pf.id), { add, remove: [] } as never);
    }
    /* one incident and one nonconformity, through the services and their rules */
    const where = (at: string) => (at.startsWith('unit:') ? { unitId: unitIds[at.slice(5)]! } : { projectId: projectIds[at.slice(8)]! });
    const i = c.incident;
    await incidents.quickReport(as('hse'), where(i.at), { occurredOn: i.occurredOn, occurredTime: '10:15', title: i.title, location: null, description: i.description, immediateAction: null, eventTypes: i.eventTypes as never,
      persons: i.injured ? [{ person: 'Worker A (synthetic)', employer: 'own', employerName: null }] : [], potential: i.potential, photos: [], privacy: true });
    const n = c.ncr;
    await quality.raiseNcr(as('qc'), where(n.at), { source: n.source, severity: n.severity, title: n.title, description: n.description, requirement: null, containment: null, workLabel: null } as never);
    console.log(`ecosystem: ${c.slug} (${c.industry}) — ${entities.length} legal entit${entities.length > 1 ? 'ies' : 'y'}, ${c.units.length} units, ${c.projects.length} projects${c.portfolio ? ', 1 portfolio' : ''}, 4 people, 1 incident, 1 NCR`);
  }
  if (lines.length) { writeFileSync(credentialsFile, `# PAX staging demonstration ecosystem (synthetic). Remove with: node dist/demo.js ecosystem-reset\n${lines.join('\n')}\n`, { mode: 0o600, flag: 'a' }); chmodSync(credentialsFile, 0o600); }
}

export async function removeEcosystem(mig: Kysely<any>, auditDb: string | undefined, credentialsFile: string) {
  for (const c of ECOSYSTEM) {
    const t = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', c.slug).executeTakeFirst();
    if (t) await purgeTenant(mig, fromBin(t.id), auditDb);
    for (const p of PEOPLE(c.slug)) await purgeUser(mig, p.email);
    console.log(`ecosystem: ${c.slug} removed`);
  }
  writeFileSync(credentialsFile, ''); chmodSync(credentialsFile, 0o600);
}

/* Existing ecosystems: gives the operations manager the site-supervisor role on the first project where it is missing
   (idempotent; synthetic companies only). Used by the staging browser scenario of the nonconformity (ADR-051 gate 3). */
export async function topUpEcosystemRoles(app: INestApplicationContext, database: Database, mig: Kysely<any>) {
  const { CompanyService } = await import('./modules/company-core/public-api');
  const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
  const company = app.get(CompanyService); const roleTemplates = app.get(RoleTemplateService);
  for (const c of ECOSYSTEM) {
    if (!c.projects.length) continue;
    const t = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', c.slug).executeTakeFirst();
    if (!t) { console.log(`ecosystem roles: ${c.slug} not built, skipped`); continue; }
    const tid = fromBin(t.id);
    /* the roles of new templates (library-manager), as the ten-minute sync would make them */
    await roleTemplates.sync(tid);
    const sys: RequestContext = systemContext('demo-ecosystem', 'demo', tid);
    const members = await company.listMembers(sys);
    const byEmail = async (email: string) => { const u = await mig.selectFrom('idn_users').select('id').where('email_normalized', '=', email).executeTakeFirst(); return u ? fromBin(u.id) : null; };
    const ops = await byEmail(`${c.slug}.ops@example.invalid`); const admin = await byEmail(`${c.slug}.admin@example.invalid`);
    const m = members.find((x) => x.userId === ops);
    if (!ops || !admin || !m) { console.log(`ecosystem roles: ${c.slug} has no operations manager, skipped`); continue; }
    const p = await database.tenant(sys).selectFrom('core_projects').select('id').where('code', '=', c.projects[0]!.code).executeTakeFirst();
    if (!p) continue;
    const pid = fromBin(p.id);
    const has = (await company.listAssignments(sys, m.id)).some((a) => a.roleKey === 'site-supervisor' && a.scope.type === 'project' && a.scope.id === pid);
    if (has) console.log(`ecosystem roles: ${c.slug} site supervisor kept`);
    else {
      await company.assignRole(sys, { membershipId: m.id, roleKey: 'site-supervisor', scope: { type: 'project', id: pid }, reason: 'Supervises the site of the first project (demonstration)' }, admin);
      console.log(`ecosystem roles: ${c.slug} operations manager is site supervisor of ${c.projects[0]!.code}`);
    }
    /* the company-wide requests the operations manager writes are supervised by the safety officer (not by the writer) */
    for (const a of (await company.listAssignments(sys, m.id)).filter((a) => a.roleKey === 'site-supervisor' && a.scope.type === 'company')) {
      await company.revokeAssignment(sys, a.id, admin);
      console.log(`ecosystem roles: ${c.slug} company-wide supervision moved from the operations manager`);
    }
    const hse = await byEmail(`${c.slug}.hse@example.invalid`); const mh = members.find((x) => x.userId === hse);
    /* ADR-056: the safety officer and the quality engineer report to the operations manager */
    const qcU = await byEmail(`${c.slug}.qc@example.invalid`);
    for (const x of [mh, members.find((y) => y.userId === qcU)]) {
      if (!x) continue;
      if (x.managerId === m.id) console.log(`ecosystem roles: ${c.slug} line manager kept`);
      else { await company.setManager(sys, x.id, m.id, admin); console.log(`ecosystem roles: ${c.slug} reports to the operations manager`); }
    }
    /* ADR-056: a company keeps its own copy of a form's route; in these demonstration companies the personal requests
       take the shipped route again (line manager first), as their administrator would with "back to the original route" */
    {
      const { WorkflowService } = await import('./modules/workflow/public-api');
      const { FORM_TEMPLATES, formRequestType, formRoute } = await import('@pax/domain');
      const wf = app.get(WorkflowService);
      for (const t of FORM_TEMPLATES.filter((x) => x.selfService)) {
        const d = await wf.getDefinition(sys, formRequestType(t.key));
        if (JSON.stringify(d.definition) === JSON.stringify(formRoute(t))) continue;
        await wf.publish(sys, formRequestType(t.key), d.name, formRoute(t), admin);
        console.log(`ecosystem roles: ${c.slug} ${t.key} back to the shipped route`);
      }
    }
    if (mh) {
      if ((await company.listAssignments(sys, mh.id)).some((a) => a.roleKey === 'site-supervisor' && a.scope.type === 'company')) console.log(`ecosystem roles: ${c.slug} company-wide supervisor kept`);
      else {
        await company.assignRole(sys, { membershipId: mh.id, roleKey: 'site-supervisor', scope: { type: 'company', id: null }, reason: 'Supervises the company-wide staff requests (demonstration)' }, admin);
        console.log(`ecosystem roles: ${c.slug} the safety officer supervises the company-wide requests`);
      }
    }
    /* ADR-054: quality control also manages the library */
    const qc = await byEmail(`${c.slug}.qc@example.invalid`); const mq = members.find((x) => x.userId === qc);
    if (mq) {
      if ((await company.listAssignments(sys, mq.id)).some((a) => a.roleKey === 'library-manager')) console.log(`ecosystem roles: ${c.slug} library manager kept`);
      else { await company.assignRole(sys, { membershipId: mq.id, roleKey: 'library-manager', scope: { type: 'company', id: null }, reason: 'Adopts the library templates (ADR-054)' }, admin); console.log(`ecosystem roles: ${c.slug} quality control is library manager`); }
    }
  }
}

/* ADR-094 on staging (COR-1): demo-epc gets what a company sets up before writing letters, synthetic only and only if
   missing (repeatable): the correspondence module granted; the operations manager writes letters of EPC-01; the quality
   engineer keeps the secretariat; a synthetic managing director (not the company administrator, whose role needs
   two-step sign-in) manages correspondence and is a signatory allowed to bind the company, with a synthetic signature
   and stamp (drawn shapes, no real person's mark); his password goes to the ecosystem credentials file (mode 600). */
export async function topUpEcosystemCorrespondence(app: INestApplicationContext, database: Database, mig: Kysely<any>, credentialsFile: string) {
  const { PlatformService } = await import('./modules/platform/public-api');
  const { CompanyService } = await import('./modules/company-core/public-api');
  const { DocumentsService } = await import('./modules/documents/public-api');
  const { CorrespondenceService } = await import('./modules/correspondence/public-api');
  const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
  const { IdentityService } = await import('./modules/identity/public-api');
  const { appendFileSync } = await import('node:fs');
  const platform = app.get(PlatformService); const company = app.get(CompanyService); const docs = app.get(DocumentsService); const cor = app.get(CorrespondenceService); const identity = app.get(IdentityService);
  const slug = 'demo-epc';
  const t = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', slug).executeTakeFirst();
  if (!t) { console.log(`ecosystem correspondence: ${slug} not built, skipped`); return; }
  const tid = fromBin(t.id);
  const sys: RequestContext = systemContext('demo-ecosystem', 'demo', tid);
  const byEmail = async (email: string) => { const u = await mig.selectFrom('idn_users').select('id').where('email_normalized', '=', email).executeTakeFirst(); return u ? fromBin(u.id) : null; };
  const admin = await byEmail(`${slug}.admin@example.invalid`); const ops = await byEmail(`${slug}.ops@example.invalid`); const qc = await byEmail(`${slug}.qc@example.invalid`);
  if (!admin || !ops || !qc) { console.log('ecosystem correspondence: people missing, skipped'); return; }
  const mdEmail = `${slug}.md@example.invalid`;
  let md = await byEmail(mdEmail);
  if (!md) {
    const pw = `${randomToken(15)}-${randomToken(6)}`;
    md = await identity.createUser(mdEmail, 'Managing director (synthetic)', pw, { verified: true });
    appendFileSync(credentialsFile, `${mdEmail}\t${pw}\n`, { mode: 0o600 }); chmodSync(credentialsFile, 0o600);
    await platform.reserve(tid, 'users_full'); await company.activate(tid, md, []);
    console.log('ecosystem correspondence: managing director created');
  } else console.log('ecosystem correspondence: managing director kept');
  const snap = await platform.snapshot(tid);
  if (snap?.modules.correspondence?.state !== 'enabled') {
    await platform.addOverride(tid, { kind: 'grant', key: 'correspondence', expiresAt: null, reason: 'Demonstration company: correspondence tested on staging (synthetic)' } as never);
    console.log('ecosystem correspondence: correspondence granted');
  }
  await app.get(RoleTemplateService).sync(tid);
  const members = await company.listMembers(sys);
  const mid = (u: string) => members.find((m) => m.userId === u)!.id;
  const p = await database.tenant(sys).selectFrom('core_projects').select('id').where('code', '=', 'EPC-01').executeTakeFirst();
  if (!p) { console.log('ecosystem correspondence: EPC-01 missing, stopped'); return; }
  const pid = fromBin(p.id);
  const ensureRole = async (u: string, roleKey: string, scope: { type: 'company' | 'project'; id: string | null }, reason: string) => {
    const has = (await company.listAssignments(sys, mid(u))).some((a) => a.roleKey === roleKey && a.scope.type === scope.type && (a.scope.id ?? null) === scope.id);
    if (!has) { await company.assignRole(sys, { membershipId: mid(u), roleKey, scope, reason }, admin); console.log(`ecosystem correspondence: ${roleKey} given`); }
    else console.log(`ecosystem correspondence: ${roleKey} kept`);
  };
  await ensureRole(ops, 'letter-writer', { type: 'project', id: pid }, 'Writes the letters of EPC-01 (demonstration)');
  await ensureRole(qc, 'secretariat', { type: 'company', id: null }, 'Keeps the secretariat (demonstration)');
  await ensureRole(md, 'correspondence-manager', { type: 'company', id: null }, 'Signs letters and keeps the secretariat settings (demonstration)');
  const as: RequestContext = { requestId: 'demo-ecosystem', actor: { kind: 'user', userId: md, channel: 'ui' }, tenantId: tid, locale: 'en', startedAt: Date.now() };
  const le = fromBin((await database.tenant(sys).selectFrom('core_projects').select('legal_entity_id').where('id', '=', p.id).executeTakeFirstOrThrow()).legal_entity_id);
  const s = await cor.settings(as, le);
  if (s.signatories.some((x) => x.userId === md)) { console.log('ecosystem correspondence: signatory kept'); return; }
  const png = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));
  const stampFile = await docs.upload(as, 'stamp-synthetic.png', png('iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAYAAAA5ZDbSAAACkklEQVR4nO2WwW0bQRAEGYkjUbAKx2EJ/FGAQfNud6Z7eqsAPQ+cruJJejwAAABq+fP193v3j3rTsVTEJLoYZVRiF6EOSOwi1LEIXYQ6DqGLUMcgdBEq4YQuZoLECTdaMlnU5NtbSBKTtGWZZBnJ2z7ilPGn7PzFcYMfB20+YuQbovfHDrtBlIvob+0CMV7GDyhmtJ/Rxzcy0tPIo4WM8jXqWCNGeBtxpDHW/qyPG4StR8ujhmLn0u6gAGyc2hwSiNyt/IADkDombg8Sz7y9fUhcE7eXVt/E1dDmncAaWrwTV0u5fwJrKfVPXA/KOhDYg5IOxPView8Ce9EeuGQFvGVbE95eT7Z1Ia4vBA5nuQ2/nr1Z7kNcfwgcDoHDIXA4txvxD9YMbnci7hwIHA6BXzht0zGBP/lblbpt30OmXImbuG/fQ6YQeNdDhtyJm7Zx30OGEJjA8RsvP9R6/SInBH7CGxwcmF/RBN70kCEEDg/8JDnuEwITeNNDxqTGfULgF07bdFzgRAgcTklgInuw1InA/iw1IrA/BA6HwOGUBiayli19COzLljYE9qUlMJE1bO1CYD+2NuEt9mJ7DwJ7UdKDyB6UdSCwB6UdiKyl3D+BtbT4J7KGNu8E1tDqnci9tPv+5AOJvAeZawL3IPPMW1yP3LH8gGBs3NocEoSdU7uDBmPp8tOjiPwea4/Wxw1ghL8RRxoyytuoYw0Y6Wvk0QJGexp9fAPj/VwZYD1kM3FeosYsEusi7lt7kSP23xk5cugLx22+O3ja6FN2/pOV8e4CkrddJklG0patrIpRCpp8eyu7RFWKm3CjPVUS/ydY9bnHohBOWAHqGIRtQh2HsE2oYxG2EXVAojZC1AMhJgDk8QMTRt54qnZvTAAAAABJRU5ErkJggg=='));
  const sigFile = await docs.upload(as, 'signature-synthetic.png', png('iVBORw0KGgoAAAANSUhEUgAAAMgAAABQCAYAAABcbTqwAAABv0lEQVR4nO3WQW7jMBAEQD/Cj83vkxORwLAjiSI1M1QVkONC091hsI8HAAAAAAAAAAAAAAAAAAAAAADAtZ7Pr++9P9G3rkTviR0Zx2Bj6T25s4/DYH30ntzIgYy136zedT/QzJGM9Znek7tiIGO9p/fkZpRrrG1Rvev+gNlFGuq92b/EHskAVxZorF96LyCiNGPF9B753ZKiy4r+fpTo3NHfLyFLQXcbK0veLHeklK2Yu4yVMWPGm0JlLWT1R5I5W+bbLlWhiAo3HlUh05AbMwbbq8JITaVbt1TKcvrW7AE/qTRSU/HmVxUznLq5UtCm4kiN22N0314tcOWRmooZKt78qitDpeCVbt1SKUulW7cs+Ug+3Zfpxh4VMlW48ailHsmqj6PJnC3zbWct8UhWfxxNtox6H/2PJrjLSE2WrHrfkTe6oLuN1ETnjv5+lKGPZGZZ/31z9ZGaqPx6H/jfrRml3X2gv678Q+GP0q+u/LMLNNB70b3ftfuuDvaUebRQA23Te4yuLvaONepnYv5S9B7ncB9GiqP3QgwUw+MoxEBx9F6IgWLovSADxdA7AAAAAAAAAAAAAAAAAAAAAEAVP8CHmBvr2yIUAAAAAElFTkSuQmCC'));
  const { id: stampId } = await cor.saveStamp(as, { legalEntityId: le, name: 'Company seal (synthetic)', fileId: stampFile.id });
  await cor.saveSignatory(as, { legalEntityId: le, userId: md, title: 'Managing director (synthetic)', mayBind: true, stampId, fileId: sigFile.id });
  console.log('ecosystem correspondence: signatory, signature and stamp set');
}

/* A synthetic company only for the staging browser test of the library (AUD-LIB-010): rebuilt before each run, so the
   test always covers a first adoption and a template nobody adopted. Only this synthetic company and its three
   synthetic people are removed; nothing else is touched. */
export const E2E_LIBRARY_SLUG = 'e2e-library';
export async function resetE2eLibraryCompany(app: INestApplicationContext, database: Database, mig: Kysely<any>, auditDb: string | undefined, credentialsFile: string) {
  const people = ['admin', 'qc', 'ops'].map((k) => ({ key: k, email: `${E2E_LIBRARY_SLUG}.${k}@example.invalid`, name: `${k === 'qc' ? 'Quality engineer' : k === 'ops' ? 'Site supervisor' : 'Admin'} (synthetic e2e)` }));
  const old = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', E2E_LIBRARY_SLUG).executeTakeFirst();
  if (old) await purgeTenant(mig, fromBin(old.id), auditDb);
  for (const p of people) await purgeUser(mig, p.email);
  const { IdentityService } = await import('./modules/identity/public-api');
  const { PlatformService } = await import('./modules/platform/public-api');
  const { CompanyService } = await import('./modules/company-core/public-api');
  const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
  const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService); const roleTemplates = app.get(RoleTemplateService);
  const ids: Record<string, string> = {}; const lines: string[] = [];
  for (const p of people) { const pw = `${randomToken(15)}-${randomToken(6)}`; ids[p.key] = await identity.createUser(p.email, p.name, pw, { verified: true }); lines.push(`${p.email}\t${pw}`); }
  const tid = await platform.createTenant({ slug: E2E_LIBRARY_SLUG, displayName: 'E2E library (synthetic)', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' } as never);
  await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'e2e');
  await platform.activateTenant(tid, 'e2e');
  for (const key of ['quality', 'site']) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'Staging browser test of the library (synthetic)' } as never);
  await company.setupCompany(tid, { name: 'E2E library (synthetic)', legalName: 'E2E library (synthetic)', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, ids.admin!);
  await roleTemplates.sync(tid);
  const sys: RequestContext = systemContext('e2e-library', 'demo', tid);
  for (const key of ['qc', 'ops']) { await platform.reserve(tid, 'users_full'); await company.activate(tid, ids[key]!, []); }
  const members = await company.listMembers(sys);
  const mid = (key: string) => members.find((m) => m.userId === ids[key])!.id;
  const le = (await database.tenant(sys).selectFrom('core_legal_entities').select('id').executeTakeFirstOrThrow()).id;
  await platform.reserve(tid, 'active_projects');
  const as = (key: string): RequestContext => ({ requestId: 'e2e-library', actor: { kind: 'user', userId: ids[key]!, channel: 'ui' }, tenantId: tid, locale: 'en', startedAt: Date.now() });
  const pid = await company.createProject(as('admin'), { code: 'E2E-01', name: 'E2E library project (synthetic)', legalEntityId: fromBin(le), orgUnitId: null, startDate: '2026-01-01', endDate: '2027-12-31' }, ids.admin!);
  await database.tenant(sys).updateTable('core_projects').set({ status: 'active' }).where('code', '=', 'E2E-01').execute();
  await company.assignRole(sys, { membershipId: mid('qc'), roleKey: 'qc-engineer', scope: { type: 'company', id: null }, reason: 'e2e' }, ids.admin!);
  await company.assignRole(sys, { membershipId: mid('qc'), roleKey: 'library-manager', scope: { type: 'company', id: null }, reason: 'e2e' }, ids.admin!);
  await company.assignRole(sys, { membershipId: mid('ops'), roleKey: 'site-supervisor', scope: { type: 'project', id: pid }, reason: 'e2e' }, ids.admin!);
  /* reads the company's records, the library included, and adopts nothing (the negative path of the test) */
  await company.assignRole(sys, { membershipId: mid('ops'), roleKey: 'read-only', scope: { type: 'company', id: null }, reason: 'e2e' }, ids.admin!);
  writeFileSync(credentialsFile, `# PAX staging e2e library company (synthetic), rebuilt before each run\n${lines.join('\n')}\n`, { mode: 0o600 }); chmodSync(credentialsFile, 0o600);
  console.log(`e2e-library: rebuilt (${people.length} people, project E2E-01)`);
}

/* ADR-051 gate 5 on staging for site, project controls and finance (1405/09/13): demo-epc gets what a real company would
   set up before using them, synthetic only and only if missing (repeatable):
     - a planner (project controller of EPC-01), an accountant and a chief accountant (two people: nobody posts their
       own voucher); their passwords are added to the ecosystem credentials file (mode 600, never printed);
     - a site unit on EPC-01 with the quality engineer as reporter and the operations manager as approver;
     - a short schedule for EPC-01 (when it has none);
     - finance (beta on staging) granted to demo-epc and its Iranian books set up. */
export async function topUpEcosystemOperations(app: INestApplicationContext, database: Database, mig: Kysely<any>, credentialsFile: string) {
  const { appendFileSync } = await import('node:fs');
  const { IdentityService } = await import('./modules/identity/public-api');
  const { PlatformService } = await import('./modules/platform/public-api');
  const { CompanyService } = await import('./modules/company-core/public-api');
  const { SiteService } = await import('./modules/site/application/site.service');
  const { ScheduleService } = await import('./modules/project-controls/application/schedule.service');
  const { FinanceService } = await import('./modules/finance/application/finance.service');
  const { uuidv7 } = await import('@pax/db');
  const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
  const site = app.get(SiteService); const schedule = app.get(ScheduleService); const fin = app.get(FinanceService);
  const slug = 'demo-epc';
  const t = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', slug).executeTakeFirst();
  if (!t) { console.log(`ecosystem operations: ${slug} not built, skipped`); return; }
  const tid = fromBin(t.id);
  const sys: RequestContext = systemContext('demo-ecosystem', 'demo', tid);
  const byEmail = async (email: string) => { const u = await mig.selectFrom('idn_users').select('id').where('email_normalized', '=', email).executeTakeFirst(); return u ? fromBin(u.id) : null; };
  const admin = (await byEmail(`${slug}.admin@example.invalid`))!;
  const as = (userId: string): RequestContext => ({ requestId: 'demo-ecosystem', actor: { kind: 'user', userId, channel: 'ui' }, tenantId: tid, locale: 'en', startedAt: Date.now() });

  /* the new people */
  const newPeople = [{ key: 'planner', name: 'Planner (synthetic)' }, { key: 'acc', name: 'Accountant (synthetic)' }, { key: 'chief', name: 'Chief accountant (synthetic)' }, { key: 'hrm', name: 'HR officer (synthetic)' }];
  const ids: Record<string, string> = {};
  for (const p of newPeople) {
    const email = `${slug}.${p.key}@example.invalid`;
    let u = await byEmail(email);
    if (!u) {
      const pw = `${randomToken(15)}-${randomToken(6)}`;
      u = await identity.createUser(email, p.name, pw, { verified: true });
      appendFileSync(credentialsFile, `${email}\t${pw}\n`, { mode: 0o600 }); chmodSync(credentialsFile, 0o600);
      await platform.reserve(tid, 'users_full'); await company.activate(tid, u, []);
      console.log(`ecosystem operations: ${p.key} created`);
    } else console.log(`ecosystem operations: ${p.key} kept`);
    ids[p.key] = u;
  }
  /* finance: beta on staging, granted to this demonstration company (its roles appear with the module) */
  const snap = await platform.snapshot(tid);
  for (const key of ['finance', 'hr']) {
    if (snap?.modules[key]?.state === 'enabled') continue;
    await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: `Demonstration company: ${key} tested on staging (synthetic)` } as never);
    console.log(`ecosystem operations: ${key} granted`);
  }
  const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
  await app.get(RoleTemplateService).sync(tid);
  const members = await company.listMembers(sys);
  const mid = (u: string) => members.find((m) => m.userId === u)!.id;
  const p = await database.tenant(sys).selectFrom('core_projects').select('id').where('code', '=', 'EPC-01').executeTakeFirst();
  if (!p) { console.log('ecosystem operations: EPC-01 missing, stopped'); return; }
  const pid = fromBin(p.id);
  const ensureRole = async (u: string, roleKey: string, scope: { type: 'company' | 'project'; id: string | null }, reason: string) => {
    const has = (await company.listAssignments(sys, mid(u))).some((a) => a.roleKey === roleKey && a.scope.type === scope.type && (a.scope.id ?? null) === scope.id);
    if (!has) { await company.assignRole(sys, { membershipId: mid(u), roleKey, scope, reason }, admin); console.log(`ecosystem operations: ${roleKey} given`); }
  };
  await ensureRole(ids.planner!, 'project-controller', { type: 'project', id: pid }, 'Plans and follows the schedule of EPC-01 (demonstration)');
  await ensureRole(ids.acc!, 'accountant', { type: 'company', id: null }, 'Writes the vouchers (demonstration)');
  await ensureRole(ids.chief!, 'chief-accountant', { type: 'company', id: null }, 'Checks and posts the vouchers (demonstration)');
  await ensureRole(ids.hrm!, 'hr-officer', { type: 'company', id: null }, 'Employees, leave and attendance (demonstration)');

  /* the site unit: the operations manager (site manager of EPC-01) sets it up; the quality engineer reports, he approves */
  const qc = (await byEmail(`${slug}.qc@example.invalid`))!; const ops = (await byEmail(`${slug}.ops@example.invalid`))!;
  await ensureRole(ops, 'site-manager', { type: 'project', id: pid }, 'Manages the site of EPC-01: report units, reporters and approvers (demonstration)');
  const unitRow = await database.tenant(sys).selectFrom('site_report_units').select('id').where('project_id', '=', p.id).where('unit_key', '=', 'C.MAIN').executeTakeFirst().catch(() => undefined);
  if (!unitRow) {
    const u = await site.saveUnit(as(ops), pid, { key: 'C.MAIN', name: 'Main construction site', phase: 'C' });
    await site.setMembers(as(ops), pid, u.id, [{ userId: qc, role: 'reporter' }, { userId: ops, role: 'approver' }]);
    console.log('ecosystem operations: site unit C.MAIN set up');
  } else console.log('ecosystem operations: site unit kept');

  /* a short schedule for EPC-01 */
  const sched = await schedule.get(as(ids.planner!), pid).catch(() => null);
  if (!sched?.activities.length) {
    const a1 = uuidv7(); const a2 = uuidv7(); const a3 = uuidv7();
    await schedule.save(as(ids.planner!), pid, {
      version: sched?.schedule?.version ?? null, startDate: '2026-09-01', calendar: 'fri', holidays: [], deadline: null, dataDate: null,
      activities: [
        { id: a1, parentId: null, code: 'A100', name: 'Foundations of the pipe rack', durationDays: 30, milestone: false, predecessors: [] },
        { id: a2, parentId: null, code: 'A200', name: 'Steel erection of the pipe rack', durationDays: 45, milestone: false, predecessors: [{ id: a1, type: 'FS', lagDays: 0 }] },
        { id: a3, parentId: null, code: 'M900', name: 'Pipe rack ready for piping', durationDays: 0, milestone: true, predecessors: [{ id: a2, type: 'FS', lagDays: 0 }] },
      ],
    } as never, ids.planner!);
    console.log('ecosystem operations: schedule of EPC-01 set up');
  } else console.log('ecosystem operations: schedule kept');

  /* the Iranian books, set up by the chief accountant */
  const le = (await company.listLegalEntities(sys))[0]!.id;
  try { await fin.setup(as(ids.chief!), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' }); console.log('ecosystem operations: books set up'); }
  catch (e) { console.log(`ecosystem operations: books kept (${(e as { slug?: string }).slug ?? (e as Error).message})`); }
}

/* ADR-097 on staging (F-13): a small synthetic Iranian company, demo-pay, kept apart so locking its Persian months never
   touches the shared demonstration companies (other staging tests walk back through their months). Built once and
   kept: an administrator, two HR officers (each certifies the other's month), a payroll officer who prepares and a
   payroll approver who approves (never the same person), an accountant with the Iranian books, three site workers
   without an account with issued decrees, and Aban 1405 entered, approved, certified and locked. The staging browser
   test runs the month's payroll there; the owner can join it ("owner-join demo-pay"). Synthetic only. */
export async function buildPayrollDemo(app: INestApplicationContext, database: Database, mig: Kysely<any>, credentialsFile: string) {
  const { IdentityService } = await import('./modules/identity/public-api');
  const { PlatformService } = await import('./modules/platform/public-api');
  const { CompanyService, CalendarService } = await import('./modules/company-core/public-api');
  const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
  const { EmployeeService } = await import('./modules/staff/public-api');
  const { AttendanceService, MonthService } = await import('./modules/hr/public-api');
  const { PayDecreeService } = await import('./modules/hr/application/pay-decree.service');
  const { FinanceService } = await import('./modules/finance/application/finance.service');
  const { isWorkday, periodDates } = await import('@pax/domain');
  const { appendFileSync } = await import('node:fs');
  const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
  const slug = 'demo-pay';
  if (await mig.selectFrom('plat_tenants').select('id').where('slug', '=', slug).executeTakeFirst()) { console.log(`payroll demo: ${slug} exists, kept`); return; }
  const people = [
    { key: 'admin', name: 'Administrator (synthetic)' }, { key: 'hra', name: 'HR officer A (synthetic)' }, { key: 'hrb', name: 'HR officer B (synthetic)' },
    { key: 'officer', name: 'Payroll officer (synthetic)' }, { key: 'approver', name: 'Payroll approver (synthetic)' }, { key: 'acc', name: 'Chief accountant (synthetic)' },
  ];
  const ids: Record<string, string> = {};
  for (const p of people) {
    const email = `${slug}.${p.key}@example.invalid`; const pw = `${randomToken(15)}-${randomToken(6)}`;
    ids[p.key] = await identity.createUser(email, p.name, pw, { verified: true });
    appendFileSync(credentialsFile, `${email}\t${pw}\n`, { mode: 0o600 }); chmodSync(credentialsFile, 0o600);
  }
  const tid = await platform.createTenant({ slug, displayName: 'آرین سازه (حقوق نمونه)', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
  await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'demo');
  await platform.activateTenant(tid, 'demo');
  for (const key of ['hr', 'finance']) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'Payroll demonstration company (synthetic, ADR-097)' } as never);
  const { legalEntityId: le } = await company.setupCompany(tid, { name: 'آرین سازه (حقوق نمونه)', legalName: 'شرکت آرین سازه نمونه', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, ids.admin!);
  await app.get(RoleTemplateService).sync(tid);
  const sys: RequestContext = systemContext('demo-payroll', 'demo', tid);
  const as = (key: string): RequestContext => ({ requestId: 'demo-payroll', actor: { kind: 'user', userId: ids[key]!, channel: 'ui' }, tenantId: tid, locale: 'fa', startedAt: Date.now() });
  for (const key of ['hra', 'hrb', 'officer', 'approver', 'acc']) { await platform.reserve(tid, 'users_full'); await company.activate(tid, ids[key]!, []); }
  const members = await company.listMembers(sys);
  const mid = (key: string) => members.find((m) => m.userId === ids[key])!.id;
  for (const [key, role] of [['hra', 'hr-officer'], ['hrb', 'hr-officer'], ['officer', 'payroll-officer'], ['approver', 'payroll-approver'], ['acc', 'chief-accountant']] as const) {
    await company.assignRole(sys, { membershipId: mid(key), roleKey: role, scope: { type: 'company', id: null } as never, reason: 'Payroll demonstration (synthetic)' }, ids.admin!);
  }
  await app.get(FinanceService).setup(as('acc'), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
  const staff = app.get(EmployeeService);
  const workers = [
    { name: 'کارگر نمونه یک', code: 'DP-01', hire: '2024-04-01', daily: '5541850', married: true, children: 2, ins: '9000000001' },
    { name: 'کارگر نمونه دو', code: 'DP-02', hire: '2025-02-01', daily: '6200000', married: false, children: 0, ins: '9000000002' },
    { name: 'سرکارگر نمونه', code: 'DP-03', hire: '2023-09-01', daily: '8500000', married: true, children: 1, ins: '9000000003' },
  ];
  const decrees = app.get(PayDecreeService);
  const refs: string[] = [];
  for (const w of workers) {
    const { id } = await staff.create(as('hra'), { fullName: w.name, staffCode: w.code, hireDate: w.hire });
    refs.push(`emp:${id}`);
    const d = await decrees.create(as('officer'), { employeeId: id, legalEntityId: le, validFrom: '2026-03-21', validTo: null, contractType: 'permanent', dailyWage: w.daily, seniorityDaily: w.code === 'DP-03' ? '333334' : '0', housing: null, food: null, marriage: null,
      married: w.married, children: w.children, hardWork: false, shift: 'none', taxReduction: 'none', items: [], insuranceNo: w.ins, workshopCode: '5550001234' });
    await decrees.issue(as('approver'), d.id);
  }
  /* Aban 1405: present eight hours on every working day, then approved, certified and locked by two HR officers */
  const M = 'P1405-08';
  const cal = await app.get(CalendarService).company(database.tenant(sys));
  const att = app.get(AttendanceService); const months = app.get(MonthService);
  for (const d of periodDates(M)) if (isWorkday(d, cal as never)) await att.saveSheet(as('hra'), d, refs.map((ref) => ({ ref, kind: 'present' as const, hours: 8 })));
  for (const x of (await months.list(as('hra'), M, 'all')).items) {
    const by = x.ref === ids.hra ? 'hrb' : 'hra';
    await months.approve(as(by), M, x.ref); await months.certify(as(by), M, x.ref);
  }
  await months.lock(as('hra'), M);
  console.log(`payroll demo: ${slug} built (three workers, Aban 1405 locked)`);
}
