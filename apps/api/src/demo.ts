/* Demo company on STAGING (PHASE3_PLAN 3.8): a synthetic company so the web app can be tried with realistic data.
     node dist/demo.js seed    creates it (once; refuses if it exists)
     node dist/demo.js reset   removes it and its synthetic users, then nothing is left
     node dist/demo.js experiment-fulltext   PR-15: Persian FULLTEXT on this MariaDB (temporary table, removed after)
     node dist/demo.js smtp-check       checks the SMTP connection and login, sends nothing
     node dist/demo.js ecosystem-correspondence   demo-epc: correspondence roles and a synthetic signatory (ADR-094)
     node dist/demo.js ecosystem-payroll   demo-pay: a small synthetic Iranian company for payroll, Aban 1405 locked (ADR-097)
     node dist/demo.js release-beta <module> [...]   moves business modules from coming soon to beta (staging only)
     node dist/demo.js catalogue-planned <module>      back to planned (a test or a mistake made it live; the owner decides releases)
     node dist/demo.js owner-roles      gives the owner's account in the demo company the safety officer, quality control and site
                                        manager roles (the owner is the administrator who is not a synthetic person)
     node dist/demo.js ecosystem        builds the demonstration ecosystem: eight synthetic companies, one per industry
                                        (ADR-051 gate 2; apps/api/src/demo-ecosystem.ts); "ecosystem-reset" removes it
     node dist/demo.js owner-join <slug>   gives the owner's account (the company administrator of the demo company who is
                                        not a synthetic person) a membership in one company of the demonstration ecosystem,
                                        with the administrator, safety officer, quality control and site manager roles
     node dist/demo.js qa-reset [--new-passwords]   rebuilds the isolated QA company for the independent auditor
                                        (demo-qa.ts; docs/qa/QA_TENANT.md); people keep their passwords unless asked
     node dist/demo.js owner <e-mail>   gives the owner an administrator account in the demo company and e-mails a link to
                                        choose the password (the address must be on PAX_MAIL_ALLOWLIST; no password is
                                        created that anyone sees; the address is never written to the repository)
   Synthetic only: people are @example.invalid, names and projects are invented. The passwords are random and written to
   one file next to the environment files (mode 600), never printed. Runs only where PAX_ENV=staging. */
import { chmodSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { normalizeForSearch } from '@pax/shared';
import { fromBin, toBin } from '@pax/db';
import { systemContext, type RequestContext } from '@pax/shared';
import { createApp } from './app';
import { randomToken } from './kernel/crypto';
import { createDb, Database, type DbCredentials } from './kernel/db';
import { envHome, loadEnv, readEnvFile } from './kernel/env';
import { MemoryMailer, SmtpMailer, allowedRecipient, mailerFromEnv, smtpFromEnv } from './kernel/mailer';
import { MODULES } from './modules';
import { purgeTenant, purgeUser } from './tools/purge';
import { resetQaCompany } from './demo-qa';
import { buildEcosystem, buildPayrollDemo, removeEcosystem, resetE2eLibraryCompany, topUpEcosystemRoles, topUpEcosystemOperations, topUpEcosystemCorrespondence } from './demo-ecosystem';

const home = envHome();
const appEnv = readEnvFile(resolve(home, '.env'));
const migEnv = { ...appEnv, ...readEnvFile(resolve(home, '.env.migrate')) };
if (appEnv.PAX_ENV !== 'staging') { console.error('demo runs only where PAX_ENV=staging'); process.exit(2); }
loadEnv(resolve(home, '.env'));
const creds = (e: Record<string, string>): DbCredentials => ({ host: e.DB_HOST!, database: e.DB_NAME!, user: e.DB_USER!, password: e.DB_PASSWORD! });

const SLUG = 'demo-parmis';
const CREDENTIALS = resolve(home, '.pax-demo-credentials');
const ECOSYSTEM_CREDENTIALS = resolve(home, '.pax-demo-ecosystem-credentials');
const E2E_CREDENTIALS = resolve(home, '.pax-e2e-credentials');
const QA_CREDENTIALS = resolve(home, '.pax-qa-credentials');
const PEOPLE = [
  { key: 'admin', email: 'demo.admin@example.invalid', name: 'نگار رحیمی (مدیر سامانه)' },
  { key: 'manager', email: 'demo.manager@example.invalid', name: 'کاوه سعیدی (مدیرعامل)' },
  { key: 'pm', email: 'demo.pm@example.invalid', name: 'Claire Martin (Project manager)' },
  { key: 'engineer', email: 'demo.engineer@example.invalid', name: 'آرش نوری (مهندس کارگاه)' },
  { key: 'viewer', email: 'demo.viewer@example.invalid', name: 'سارا امینی (حسابرس)' },
  { key: 'contractor', email: 'demo.contractor@example.invalid', name: 'Paul Durand (Subcontractor)' },
] as const;

(async () => {
  const cmd = process.argv[2];
  const mig: Kysely<any> = createDb(creds(migEnv));
  const database = new Database(() => createDb(creds(appEnv)), appEnv.AUDIT_DB_NAME);
  try {
    const existing = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', SLUG).executeTakeFirst();
    if (cmd === 'reset') {
      if (existing) await purgeTenant(mig, fromBin(existing.id), appEnv.AUDIT_DB_NAME);
      for (const p of PEOPLE) await purgeUser(mig, p.email);
      writeFileSync(CREDENTIALS, ''); chmodSync(CREDENTIALS, 0o600);
      console.log('demo: removed');
      return;
    }
    if (cmd === 'experiment-fulltext') { await experimentFulltext(mig); return; }
    if (cmd === 'ecosystem-reset') { await removeEcosystem(mig, appEnv.AUDIT_DB_NAME, ECOSYSTEM_CREDENTIALS); return; }
    if (cmd === 'ecosystem') {
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try { await buildEcosystem(app, database, mig, ECOSYSTEM_CREDENTIALS); } finally { await app.close(); }
      return;
    }
    if (cmd === 'library-import') {
      /* the first global library content, once, labelled system-import (ADR-054 T-7); existing items are kept */
      const { GlobalLibraryService } = await import('./modules/platform/public-api');
      const { LIBRARY_SEED, LIBRARY_FORMS_SEED, LIBRARY_PROCEDURES_SEED } = await import('./library-seed');
      const { LIBRARY_LEGAL_SEED, LIBRARY_LEGAL_TAX_SEED } = await import('./library-legal-seed');
      const r = await new GlobalLibraryService(database).importSeed([...LIBRARY_SEED, ...LIBRARY_FORMS_SEED, ...LIBRARY_PROCEDURES_SEED, ...LIBRARY_LEGAL_SEED, ...LIBRARY_LEGAL_TAX_SEED]);
      console.log(`library: created ${r.created.length} (${r.created.join(', ') || '—'}), kept ${r.kept.length}`);
      return;
    }
    if (cmd === 'refdata-import') {
      /* E-2l: a publisher's reference dataset (refdata-sets.ts) from its own file, uploaded beside the app by
         tools/deploy/api-staging.sh refdata; a new published library version, or nothing when the file is the same */
      const { GlobalLibraryService } = await import('./modules/platform/public-api');
      const { REF_DATA_SETS } = await import('./refdata-sets');
      const { unzip } = await import('./modules/platform/application/unzip');
      const { readFileSync } = await import('node:fs');
      const set = REF_DATA_SETS.find((x) => x.key === process.argv[3]);
      const file = process.argv[4] ?? '';
      if (!set || !file) { console.error(`usage: demo.js refdata-import ${REF_DATA_SETS.map((x) => x.key).join('|')} FILE`); process.exitCode = 2; return; }
      const bytes = readFileSync(file);
      const r = await new GlobalLibraryService(database).importRefData({ ...set, bytes, tables: set.read(unzip(bytes, { want: set.want })) });
      console.log(`refdata ${set.key}: version ${r.versionNo}${r.created ? '' : ' (the same file: nothing imported)'}`);
      for (const t of r.tables) console.log(`  ${t.key}: ${t.rows} rows${t.skipped ? `, ${t.skipped} without code or name` : ''}${t.duplicates ? `, ${t.duplicates} duplicates` : ''}`);
      return;
    }
    if (cmd === 'refdata-find') {
      /* E-2l, read only: the best matches of a search in one table of a published reference dataset */
      const { GlobalLibraryService } = await import('./modules/platform/public-api');
      const [key, tbl, ...q] = process.argv.slice(3);
      const g = new GlobalLibraryService(database);
      const info = await g.refInfo(key ?? '');
      if (!info) { console.log(`refdata ${key}: no published version`); return; }
      const r = await g.refFind(key!, tbl ?? '', q.join(' '), 10);
      console.log(`refdata ${key} v${info.versionNo} (${String(info.manifest.edition)}), ${tbl} "${q.join(' ')}":`);
      for (const x of r?.items ?? []) console.log(`  ${x.code}  ${x.name}${x.short ? `  [${x.short}]` : ''}`);
      return;
    }
    if (cmd === 'e2e-library-reset') {
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try { await resetE2eLibraryCompany(app, database, mig, appEnv.AUDIT_DB_NAME, E2E_CREDENTIALS); } finally { await app.close(); }
      return;
    }
    if (cmd === 'qa-reset') {
      /* the isolated QA company for the independent auditor (docs/qa/QA_TENANT.md); only that company is rebuilt */
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try { await resetQaCompany(app, database, mig, appEnv.AUDIT_DB_NAME, QA_CREDENTIALS, process.argv.includes('--new-passwords')); } finally { await app.close(); }
      return;
    }
    if (cmd === 'ecosystem-operations') {
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try { await topUpEcosystemOperations(app, database, mig, ECOSYSTEM_CREDENTIALS); } finally { await app.close(); }
      return;
    }
    if (cmd === 'ecosystem-correspondence') {
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try { await topUpEcosystemCorrespondence(app, database, mig, ECOSYSTEM_CREDENTIALS); } finally { await app.close(); }
      return;
    }
    if (cmd === 'ecosystem-payroll') {
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try { await buildPayrollDemo(app, database, mig, ECOSYSTEM_CREDENTIALS); } finally { await app.close(); }
      return;
    }
    if (cmd === 'ecosystem-roles') {
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try { await topUpEcosystemRoles(app, database, mig); } finally { await app.close(); }
      return;
    }
    if (cmd === 'smtp-check') {
      const smtp = smtpFromEnv();
      if (!smtp) { console.error('smtp: not configured'); process.exitCode = 1; return; }
      await new SmtpMailer(smtp).verify();
      console.log(`smtp: connection and login to ${smtp.host}:${smtp.port} OK (nothing sent)`);
      return;
    }
    if (cmd === 'owner') {
      if (!existing) { console.error('demo: run "seed" first'); process.exitCode = 1; return; }
      await owner(database, fromBin(existing.id), process.argv[3] ?? '');
      return;
    }
    if (cmd === 'entitlements') {
      /* read only: the demo company's grants and what its current snapshot says of the business modules */
      if (!existing) { console.error('demo: run "seed" first'); process.exitCode = 1; return; }
      const ov = await mig.selectFrom('plat_entitlement_overrides').select(['kind', 'target_key', 'expires_at', 'revoked_at']).where('tenant_id', '=', existing.id).execute();
      for (const o of ov) console.log(`override: ${o.kind} ${o.target_key}${o.revoked_at ? ' (revoked)' : ''}${o.expires_at ? ` until ${String(o.expires_at)}` : ''}`);
      const snap = await mig.selectFrom('plat_entitlement_snapshots').select(['version', 'content', 'computed_at']).where('tenant_id', '=', existing.id).where('is_current', '=', 1).executeTakeFirst();
      const c = snap ? (typeof snap.content === 'string' ? JSON.parse(snap.content) : snap.content) : null;
      console.log(`snapshot v${snap?.version} at ${String(snap?.computed_at)}`);
      for (const k of ['project-controls', 'site', 'hse-quality']) console.log(`module ${k}: ${JSON.stringify(c?.modules?.[k] ?? null)}`);
      const mods = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', ['project-controls', 'site', 'hse-quality']).execute();
      for (const m of mods) console.log(`catalogue ${m.key}: ${m.availability}`);
      const others = await mig.selectFrom('plat_entitlement_overrides as o').innerJoin('plat_tenants as t', 't.id', 'o.tenant_id').select(['t.slug', 'o.target_key']).where('o.target_key', '=', 'hse-quality').where('o.revoked_at', 'is', null).execute();
      for (const o of others) console.log(`grant of hse-quality to: ${o.slug}`);
      return;
    }
    if (cmd === 'grant-module') {
      /* the demo company gets a module, as the console's grant does (owner's request 1405/09/06) */
      if (!existing) { console.error('demo: run "seed" first'); process.exitCode = 1; return; }
      const key = process.argv[3] ?? '';
      const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
      try {
        const { PlatformService } = await import('./modules/platform/public-api');
        const snap = await app.get(PlatformService).addOverride(fromBin(existing.id), { kind: 'grant', key, expiresAt: null, reason: 'Owner tries the module in the demo company on staging' });
        console.log(`demo: ${key} granted; snapshot v${snap.version}: ${JSON.stringify((snap as { modules?: Record<string, unknown> }).modules?.[key] ?? null)}`);
      } finally { await app.close(); }
      return;
    }
    if (cmd === 'companies') {
      /* read only: each company (not the automated test ones) with its real (not synthetic) members, whether the
         safety officer role exists there and what its entitlements say of the site and safety modules */
      const ts = await mig.selectFrom('plat_tenants').select(['id', 'slug', 'display_name', 'kind', 'status']).where('status', '!=', 'deleted').where('slug', 'not like', 'selftest%').execute();
      const synthetic = new Set((await mig.selectFrom('idn_users').select('id').where('email', 'like', '%@example.invalid').execute()).map((u) => fromBin(u.id)));
      for (const t of ts) {
        const tid = fromBin(t.id);
        const sys: RequestContext = systemContext('demo-report', 'demo', tid);
        const tdb = database.tenant(sys);
        const members = (await tdb.selectFrom('core_memberships').select('user_id').where('status', '=', 'active').execute()).filter((m) => !synthetic.has(fromBin(m.user_id)));
        const roles = (await tdb.selectFrom('core_roles').select('key').where('status', '=', 'active').execute()).map((r) => r.key);
        const snap = await mig.selectFrom('plat_entitlement_snapshots').select('content').where('tenant_id', '=', t.id).where('is_current', '=', 1).executeTakeFirst();
        const c = snap ? (typeof snap.content === 'string' ? JSON.parse(snap.content) : snap.content) : null;
        console.log(`${t.slug} [${t.kind}] "${t.display_name}": real members ${members.length}; hse-officer role ${roles.includes('hse-officer') ? 'yes' : 'NO'}; site-manager role ${roles.includes('site-manager') ? 'yes' : 'NO'}; site ${c?.modules?.site?.state ?? 'none'}; hse-quality ${c?.modules?.['hse-quality']?.state ?? 'none'}`);
      }
      return;
    }
    if (cmd === 'release-beta') { await releaseBeta(database, process.argv.slice(3)); return; }
    if (cmd === 'catalogue-planned') { await cataloguePlanned(database, process.argv[3] ?? ''); return; }
    if (cmd === 'owner-roles') {
      if (!existing) { console.error('demo: run "seed" first'); process.exitCode = 1; return; }
      await ownerRoles(database, fromBin(existing.id));
      return;
    }
    if (cmd === 'owner-join') {
      if (!existing) { console.error('demo: run "seed" first'); process.exitCode = 1; return; }
      await ownerJoin(database, mig, fromBin(existing.id), process.argv[3] ?? '');
      return;
    }
    if (cmd === 'staff') { await consoleOwner(database, process.argv[3] ?? '', process.argv.slice(4).join(' ')); return; }
    if (cmd !== 'seed') { console.error('usage: demo.js seed | reset | owner <e-mail> | staff <e-mail> [name]'); process.exitCode = 2; return; }
    if (existing) { console.error('demo: the demo company exists; run "reset" first'); process.exitCode = 1; return; }
    await seed(database);
  } finally {
    await database.close(); await mig.destroy();
  }
})().catch((e) => { console.error('demo failed:', (e as Error).message, (e as Error).stack?.split('\n').slice(1, 6).join(' | ')); process.exit(1); });

/* The first console owner (PHASE4_PLAN 4.1/4.4): creates the staff account, or sends a new link if it exists, by e-mail */
async function consoleOwner(database: Database, emailArg: string, nameArg: string) {
  const email = emailArg.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('usage: demo.js staff <e-mail> [name]'); process.exitCode = 2; return; }
  const smtp = smtpFromEnv();
  if (!smtp || !allowedRecipient(email, smtp)) { console.error('staff: the address is not on PAX_MAIL_ALLOWLIST (or SMTP is not configured): no link would arrive'); process.exitCode = 1; return; }
  const { StaffService } = await import('./modules/platform/public-api');
  const { setupLink, setupMail } = await import('./modules/console/application/staff-admin.service');
  const staff = new StaffService(database);
  const name = nameArg.trim() || 'PAX Owner';
  const existing = await staff.staffIdByEmail(email);
  const token = existing ? await staff.issueSetup(existing) : (await staff.createStaff(email, name, 'owner', null)).setupToken;
  await mailerFromEnv().send(setupMail(email, name, setupLink(token)));
  console.log(`staff: console owner ${existing ? 'exists; a new setup link was sent' : 'created; a setup link was sent'} (valid 24 hours)`);
}

/* A module back to "planned" on staging (a selftest made inventory live once its code arrived, 1405/09/21): the owner
   decides what is released; nothing else changes and the entitlement snapshots are recomputed */
async function cataloguePlanned(database: Database, key: string) {
  if (!/^[a-z][a-z-]*$/.test(key)) { console.error('usage: demo.js catalogue-planned <module>'); process.exitCode = 2; return; }
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
  try {
    const { CatalogueService } = await import('./modules/platform/public-api');
    const r = await app.get(CatalogueService).updateModule(key, { availability: 'planned' });
    console.log(`catalogue: ${key} ${r.from} -> ${r.availability} (${r.recomputed} entitlement snapshots recomputed)`);
  } finally {
    await app.close();
  }
}

/* Business modules out of "coming soon" on staging, with the same checks as the console (owner's request 1405/09/06) */
async function releaseBeta(database: Database, keys: string[]) {
  if (!keys.length) { console.error('usage: demo.js release-beta <module> [...]'); process.exitCode = 2; return; }
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
  try {
    const { CatalogueService } = await import('./modules/platform/public-api');
    const catalogue = app.get(CatalogueService);
    for (const key of keys) {
      const r = await catalogue.updateModule(key, { availability: 'beta' });
      console.log(`catalogue: ${key} ${r.from} -> ${r.availability} (${r.recomputed} entitlement snapshots recomputed)`);
    }
  } finally {
    await app.close();
  }
}

/* The safety officer and site manager roles for the owner's own account in the demo company (owner's request
   1405/09/06): found as the company administrator who is not one of the synthetic people, so no address is needed */
/* the owner joins one company of the demonstration ecosystem (found by the same rule as ownerRoles: the company
   administrator of the demo company who is not a synthetic person; no address is ever typed or printed) */
async function ownerJoin(database: Database, mig: Kysely<any>, demoTid: string, slug: string) {
  if (!/^demo-[a-z]+$/.test(slug) || slug === SLUG) { console.error('usage: demo.js owner-join demo-<industry>'); process.exitCode = 2; return; }
  const target = await mig.selectFrom('plat_tenants').select('id').where('slug', '=', slug).executeTakeFirst();
  if (!target) { console.error(`demo: no company ${slug}; run "ecosystem" first`); process.exitCode = 1; return; }
  const tid = fromBin(target.id);
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
  try {
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { PlatformService } = await import('./modules/platform/public-api');
    const company = app.get(CompanyService); const platform = app.get(PlatformService);
    const demoSys: RequestContext = systemContext('demo-owner', 'demo', demoTid);
    const admins = await database.tenant(demoSys).selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id')
      .innerJoin('core_memberships as m', 'm.id', 'a.membership_id').select(['m.user_id as uid']).where('r.key', '=', 'company-admin').where('a.revoked_at', 'is', null).execute();
    const synthetic = new Set((await database.platform().selectFrom('idn_users').select('id').where('email', 'like', '%@example.invalid').execute()).map((u) => fromBin(u.id)));
    const owners = admins.filter((a) => !synthetic.has(fromBin(a.uid)));
    if (owners.length !== 1) { console.error(`demo: expected one owner account, found ${owners.length}`); process.exitCode = 1; return; }
    const uid = fromBin(owners[0]!.uid);
    const sys: RequestContext = systemContext('demo-owner', 'demo', tid);
    if (!(await company.isActiveMember(tid, uid))) { await platform.reserve(tid, 'users_full'); await company.activate(tid, uid, []); console.log(`demo: the owner is now a member of ${slug}`); }
    const mid = (await company.listMembers(sys)).find((m) => m.userId === uid)!.id;
    const ecosystemAdmin = (await database.tenant(sys).selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id').innerJoin('core_memberships as m', 'm.id', 'a.membership_id')
      .select('m.user_id as uid').where('r.key', '=', 'company-admin').where('a.revoked_at', 'is', null).executeTakeFirstOrThrow()).uid;
    for (const roleKey of ['company-admin', 'hse-officer', 'qc-engineer', 'site-manager']) {
      const has = await database.tenant(sys).selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id')
        .select('a.id').where('a.membership_id', '=', toBin(mid)).where('r.key', '=', roleKey).where('a.revoked_at', 'is', null).executeTakeFirst();
      if (has) { console.log(`demo: the owner already has ${roleKey} in ${slug}`); continue; }
      const role = await database.tenant(sys).selectFrom('core_roles').select('id').where('key', '=', roleKey).where('status', '=', 'active').executeTakeFirst();
      if (!role) { console.log(`demo: ${slug} has no ${roleKey} role (module not entitled)`); continue; }
      await company.assignRole(sys, { membershipId: mid, roleKey, scope: { type: 'company', id: null }, reason: 'Owner tries the demonstration company on staging' }, fromBin(ecosystemAdmin));
      console.log(`demo: ${roleKey} given to the owner in ${slug}`);
    }
  } finally {
    await app.close();
  }
}

async function ownerRoles(database: Database, tid: string) {
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
  try {
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { ENTITLEMENT_SOURCE } = await import('./kernel/tokens');
    const company = app.get(CompanyService);
    const sys: RequestContext = systemContext('demo-owner', 'demo', tid);
    /* the module roles exist once the company is entitled to the module (the template sync runs every ten minutes) */
    const snap = await app.get<{ snapshot: (t: string) => Promise<{ modules: Record<string, { state: string }> } | null> }>(ENTITLEMENT_SOURCE).snapshot(tid);
    for (const k of ['site', 'hse-quality', 'quality']) console.log(`demo: entitlement ${k}: ${snap?.modules[k]?.state ?? 'none'}`);
    const synced = await app.get(RoleTemplateService).sync(tid);
    console.log(`demo: role templates synced ${JSON.stringify(synced)}`);
    const admins = await database.tenant(sys).selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id')
      .innerJoin('core_memberships as m', 'm.id', 'a.membership_id').select(['m.id as mid', 'm.user_id as uid'])
      .where('r.key', '=', 'company-admin').where('a.revoked_at', 'is', null).execute();
    const synthetic = new Set((await database.platform().selectFrom('idn_users').select('id').where('email', 'like', '%@example.invalid').execute()).map((u) => fromBin(u.id)));
    const owners = admins.filter((a) => !synthetic.has(fromBin(a.uid)));
    if (owners.length !== 1) { console.error(`demo: expected one owner account, found ${owners.length}`); process.exitCode = 1; return; }
    const o = owners[0]!;
    for (const roleKey of ['hse-officer', 'site-manager', 'qc-engineer']) {
      const has = await database.tenant(sys).selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id')
        .select('a.id').where('a.membership_id', '=', o.mid).where('r.key', '=', roleKey).where('a.revoked_at', 'is', null).executeTakeFirst();
      if (has) { console.log(`demo: the owner already has ${roleKey}`); continue; }
      await company.assignRole(sys, { membershipId: fromBin(o.mid), roleKey, scope: { type: 'company', id: null }, reason: 'Owner tries the site, safety and quality modules on staging' }, fromBin(o.uid));
      console.log(`demo: ${roleKey} given to the owner (whole company)`);
    }
  } finally {
    await app.close();
  }
}

/* The owner's own administrator account in the demo company (ADR-026 follow-up, owner's request 1405/09/05) */
async function owner(database: Database, tid: string, emailArg: string) {
  const email = emailArg.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('usage: demo.js owner <e-mail>'); process.exitCode = 2; return; }
  const smtp = smtpFromEnv();
  if (!smtp || !allowedRecipient(email, smtp)) { console.error('demo: the address is not on PAX_MAIL_ALLOWLIST (or SMTP is not configured): no link would arrive'); process.exitCode = 1; return; }
  const { app } = await createApp({ modules: MODULES, database, mailer: mailerFromEnv(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
  try {
    const { IdentityService, appLink, normalizeEmail } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const identity = app.get(IdentityService); const company = app.get(CompanyService);
    const found = await database.platform().selectFrom('idn_users').select('id').where('email_normalized', '=', normalizeEmail(email)).executeTakeFirst();
    /* a new account gets a long random password nobody sees; the owner sets their own through the e-mailed link */
    const userId = found ? fromBin(found.id) : await identity.createUser(email, 'PAX Owner', `${randomToken(24)}-${randomToken(24)}`, { verified: true });
    await company.activate(tid, userId, []);
    const sys: RequestContext = systemContext('demo-owner', 'demo', tid);
    const membership = (await company.listMembers(sys)).find((m) => m.userId === userId)!;
    const has = await database.tenant(sys).selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id')
      .select('a.id').where('a.membership_id', '=', toBin(membership.id)).where('r.key', '=', 'company-admin').where('a.revoked_at', 'is', null).executeTakeFirst();
    if (!has) await company.assignRole(sys, { membershipId: membership.id, roleKey: 'company-admin', scope: { type: 'company', id: null }, reason: 'Owner access to the staging demo company' }, userId);
    await identity.requestPasswordReset(email, { ip: undefined, userAgent: 'pax-demo-cli' }, appLink('https://staging.pax-parmis.fr', 'reset-password'));
    console.log(`demo: owner account ${found ? 'updated' : 'created'} as company administrator of the demo company; a link to choose the password was sent (valid 30 minutes)`);
  } finally {
    await app.close();
  }
}

async function seed(database: Database) {
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('demo app error', id, e), release: 'demo' });
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { PlatformService } = await import('./modules/platform/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { WorkflowService } = await import('./modules/workflow/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService); const wf = app.get(WorkflowService);

    const passwords: string[] = [];
    const ids: Record<string, string> = {};
    for (const p of PEOPLE) {
      const password = `${randomToken(15)}-${randomToken(6)}`;
      ids[p.key] = await identity.createUser(p.email, p.name, password, { verified: true });
      passwords.push(`${p.email}\t${password}`);
    }
    writeFileSync(CREDENTIALS, `# PAX staging demo accounts (synthetic). Remove with: node dist/demo.js reset\n${passwords.join('\n')}\n`, { mode: 0o600 });
    chmodSync(CREDENTIALS, 0o600);

    const tid = await platform.createTenant({ slug: SLUG, displayName: 'PAX Demo — پارس سازه (نمونه)', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' });
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'demo');
    await platform.activateTenant(tid, 'demo');
    const { legalEntityId: le1 } = await company.setupCompany(tid, { name: 'پارس سازه (نمونه)', legalName: 'شرکت پارس سازه نمونه (سهامی خاص)', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, ids.admin!);
    const sys: RequestContext = systemContext('demo-seed', 'demo', tid);
    const as = (key: string): RequestContext => ({ requestId: 'demo-seed', actor: { kind: 'user', userId: ids[key]!, channel: 'ui' }, tenantId: tid, locale: 'fa', startedAt: Date.now() });

    /* Structure: a second legal entity (Europe) and a tree of units */
    await platform.reserve(tid, 'legal_entities');
    const le2 = await company.createLegalEntity(sys, { name: 'Pars Saze Europe SAS (démo)', country: 'FR', currency: 'EUR', registrationNo: 'DEMO-000' }, ids.admin!);
    const units = await database.tenant(sys).selectFrom('core_org_units').select(['id', 'code']).execute();
    const main = units.find((u) => u.code === 'MAIN')!;
    const unit = async (legalEntityId: string, parentId: string | null, code: string, name: string) => company.createOrgUnit(sys, { legalEntityId, parentId, code, name }, ids.admin!);
    await unit(le1, fromBin(main.id), 'ENG', 'معاونت مهندسی');
    const prj = await unit(le1, fromBin(main.id), 'PRJ', 'معاونت اجرا و پروژه‌ها');
    const north = await unit(le1, prj, 'SITE-N', 'کارگاه‌های شمال');
    await unit(le1, prj, 'SITE-S', 'کارگاه‌های جنوب');
    await unit(le1, fromBin(main.id), 'HSE', 'ایمنی، بهداشت و محیط زیست');
    const eu = await unit(le2, null, 'EU-OPS', 'Opérations Europe');

    /* Projects (all invented) */
    const project = async (code: string, name: string, legalEntityId: string, orgUnitId: string | null, start: string, end: string, status: string) => {
      await platform.reserve(tid, 'active_projects');
      const id = await company.createProject(as('admin'), { code, name, legalEntityId, orgUnitId, startDate: start, endDate: end }, ids.admin!);
      if (status !== 'planned') await database.tenant(sys).updateTable('core_projects').set({ status }).where('id', '=', toBin(id)).execute();
      return id;
    };
    const p1 = await project('PS-1405-01', 'احداث مخزن ذخیره ۲۰ هزار مترمکعبی', le1, north, '2026-04-01', '2027-09-30', 'active');
    const p2 = await project('PS-1405-02', 'بازسازی خط لوله ۱۲ اینچ ایستگاه شمالی', le1, north, '2026-06-15', '2027-03-20', 'active');
    await project('PS-1405-03', 'ساختمان اداری مرکزی — فاز ۲', le1, prj, '2026-10-01', '2028-01-31', 'planned');
    await project('PS-1404-07', 'نیروگاه خورشیدی ۵ مگاواتی', le1, prj, '2025-03-01', '2026-02-28', 'closed');
    const p5 = await project('EU-2026-01', 'Rénovation entrepôt logistique Lyon', le2, eu, '2026-05-01', '2027-06-30', 'active');

    /* People and roles */
    for (const key of ['manager', 'pm', 'engineer', 'viewer', 'contractor']) { await platform.reserve(tid, 'users_full'); await company.activate(tid, ids[key]!, []); }
    await database.tenant(sys).updateTable('core_memberships').set({ member_type: 'external' }).where('user_id', '=', toBin(ids.contractor!)).execute();
    const members = await company.listMembers(sys);
    const mid = (key: string) => members.find((m) => m.userId === ids[key])!.id;
    const assign = (key: string, roleKey: string, scope: { type: 'company' | 'legal-entity' | 'org-unit' | 'project'; id: string | null }, reason: string) =>
      company.assignRole(sys, { membershipId: mid(key), roleKey, scope, reason }, ids.admin!);
    await assign('manager', 'executive', { type: 'company', id: null }, 'مدیرعامل');
    await assign('pm', 'project-member', { type: 'project', id: p5 }, 'Chef de projet Lyon');
    await assign('pm', 'read-only', { type: 'company', id: null }, 'Lecture de l’ensemble des projets');
    await assign('engineer', 'project-member', { type: 'project', id: p1 }, 'مهندس کارگاه مخزن');
    await assign('engineer', 'project-member', { type: 'project', id: p2 }, 'مهندس کارگاه خط لوله');
    await assign('viewer', 'read-only', { type: 'company', id: null }, 'حسابرسی داخلی');
    await assign('contractor', 'project-member', { type: 'project', id: p2 }, 'پیمانکار جوشکاری');
    for (const [key, pid, title] of [['engineer', p1, 'مهندس کارگاه'], ['engineer', p2, 'مهندس کارگاه'], ['contractor', p2, 'پیمانکار جزء']] as const) {
      await company.addProjectMember(as('admin'), pid, mid(key), title);
    }

    /* Approval requests: one decided, two waiting for the managing director */
    const r1 = await wf.submitGeneral(as('engineer'), { title: 'خرید ۲۰ دستگاه هارنس ایمنی کار در ارتفاع', description: 'برای کار روی سقف مخزن. سه پیش‌فاکتور پیوست خواهد شد.', projectId: p1 });
    await wf.act(as('manager'), { requestId: r1.requestId, expectedRound: 1, stage: 'approval', action: 'approve', comment: 'موافقم؛ از تأمین‌کنندهٔ دارای گواهی خریداری شود.' });
    await wf.submitGeneral(as('engineer'), { title: 'اجارهٔ جرثقیل ۵۰ تن برای دو هفته', description: 'نصب ورق‌های سقف مخزن؛ برنامهٔ کاری پیوست است.', projectId: p1 });
    await wf.submitGeneral(as('contractor'), { title: 'Demande de prolongation de 5 jours — soudure ligne 12"', description: 'Retard de livraison des tubes.', projectId: p2 });
    await wf.submitGeneral(as('pm'), { title: 'Validation du planning de rénovation — Lyon', projectId: p5 });

    console.log(`demo: company "${SLUG}" created with ${PEOPLE.length} synthetic people; credentials in ${CREDENTIALS} (mode 600)`);
  } finally {
    await app.close();
  }
}

/* PR-15: does InnoDB FULLTEXT on MariaDB find Persian text once it is normalized (normalizeForSearch)? Synthetic rows in a
   temporary table, removed at the end. Prints the server settings and each query with its hits. */
async function experimentFulltext(mig: Kysely<any>) {
  const T = 'sys_exp_fulltext';
  const vars = await sql<{ Variable_name: string; Value: string }>`SHOW VARIABLES WHERE Variable_name IN ('innodb_ft_min_token_size','innodb_ft_max_token_size','innodb_ft_enable_stopword','ft_min_word_len','version')`.execute(mig);
  for (const v of vars.rows) console.log(`setting ${v.Variable_name} = ${v.Value}`);
  await sql`DROP TABLE IF EXISTS ${sql.id(T)}`.execute(mig);
  await sql`CREATE TABLE ${sql.id(T)} (id INT PRIMARY KEY, body TEXT NOT NULL, FULLTEXT KEY ft_body (body)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`.execute(mig);
  const docs = [
    'احداث مخزن ذخیره ۲۰ هزار مترمکعبی', 'بازسازی خط لوله ۱۲ اینچ ایستگاه شمالی', 'گزارش روزانه کارگاه: نصب ورق‌های سقف مخزن',
    'درخواست خرید كلاه ايمني براي پيمانكار', 'صورت‌وضعیت شماره ۷ پیمانکار جوشکاری', 'تأمین آب شرب کارگاه', 'HSE observation: missing harness on roof',
  ];
  for (const [i, d] of docs.entries()) await sql`INSERT INTO ${sql.id(T)} (id, body) VALUES (${i + 1}, ${normalizeForSearch(d)})`.execute(mig);
  const queries: [string, string][] = [
    ['exact word', 'مخزن'], ['two words (all)', '+مخزن +ذخیره'], ['prefix', 'ذخیر*'], ['Arabic letters in the query (kaf, yeh)', 'كلاه'],
    ['Arabic letters stored, Persian query', 'ایمنی'], ['half-space word (ورق‌ها)', 'ورق‌های'], ['compound with half-space', 'صورت‌وضعیت'],
    ['Persian digits', '۷'], ['three letters', 'آب*'], ['two letters', 'آب'], ['Latin, case', 'harness'], ['word inside a word (no prefix)', 'مکعبی'],
  ];
  for (const [label, q] of queries) {
    const nq = normalizeForSearch(q).split(' ').map((w) => (q.includes('+') || w.startsWith('+') ? w : w)).join(' ');
    const r = await sql<{ id: number }>`SELECT id FROM ${sql.id(T)} WHERE MATCH(body) AGAINST(${nq} IN BOOLEAN MODE) ORDER BY id`.execute(mig);
    console.log(`query ${label.padEnd(42)} ${JSON.stringify(q)} -> ${JSON.stringify(nq)}: ${r.rows.map((x) => x.id).join(',') || '(none)'}`);
  }
  await sql`DROP TABLE ${sql.id(T)}`.execute(mig);
  console.log('experiment: table removed');
}
