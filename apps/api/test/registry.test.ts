import { describe, expect, it } from 'vitest';
import type { PaxModule } from '../src/kernel/module';
import { buildRegistry, RegistryError } from '../src/kernel/module-registry';
import { MODULES } from '../src/modules';

const mod = (id: string, kind: string, prefix: string, extra: Record<string, unknown> = {}): PaxModule => ({
  manifest: { id, version: '0.1.0', kind, tablePrefix: prefix, entitlement: kind === 'business' ? id : null, ...extra } as never,
});
const noop = { async up() {}, async down() {} };
const issuesOf = (mods: PaxModule[]) => {
  try { buildRegistry(mods); return []; } catch (e) { if (e instanceof RegistryError) return e.issues; throw e; }
};

describe('module registry', () => {
  it('accepts the modules of this build', () => {
    const r = buildRegistry(MODULES);
    expect(r.modules.map((m) => m.manifest.id)).toContain('platform');
  });

  it('orders modules after their required dependencies', () => {
    const r = buildRegistry([
      mod('finance', 'business', 'fin_', { dependsOn: { required: ['company-core'] } }),
      mod('company-core', 'platform', 'core_', { dependsOn: { required: ['identity'] } }),
      mod('identity', 'platform', 'idn_'),
    ]);
    expect(r.modules.map((m) => m.manifest.id)).toEqual(['identity', 'company-core', 'finance']);
  });

  it('reports a missing required dependency but tolerates a missing optional one', () => {
    expect(issuesOf([mod('finance', 'business', 'fin_', { dependsOn: { required: ['company-core'] } })]))
      .toEqual(['finance: required dependency company-core is not registered']);
    expect(issuesOf([mod('finance', 'business', 'fin_', { dependsOn: { optional: ['procurement'] } })])).toEqual([]);
  });

  it('reports dependency cycles', () => {
    const issues = issuesOf([
      mod('identity', 'platform', 'idn_', { dependsOn: { required: ['company-core'] } }),
      mod('company-core', 'platform', 'core_', { dependsOn: { required: ['identity'] } }),
    ]);
    expect(issues.some((i) => i.startsWith('dependency cycle'))).toBe(true);
  });

  it('reports duplicates, invalid manifests and collects every issue at once', () => {
    const issues = issuesOf([mod('identity', 'platform', 'idn_'), mod('identity', 'platform', 'idn_'), mod('finance', 'business', 'fn_')]);
    expect(issues).toContain('identity: registered twice');
    expect(issues.some((i) => i.startsWith('finance: tablePrefix'))).toBe(true);
  });

  it('checks migration names, ownership and numbering', () => {
    const issues = issuesOf([
      { ...mod('identity', 'platform', 'idn_'), migrations: { '0003_identity_users': noop, '0004_finance_vouchers': noop, 'users': noop } },
      { ...mod('company-core', 'platform', 'core_'), migrations: { '0003_company-core_profiles': noop } },
    ]);
    expect(issues).toContain('identity: migration 0004_finance_vouchers is named for module finance');
    expect(issues).toContain('identity: migration users must be NNNN_<module>_<description>');
    expect(issues).toContain('company-core: migration number 0003 already used by 0003_identity_users');
  });

  it('only the audit module may declare audit-database migrations, and their names are checked too', () => {
    expect(issuesOf([{ ...mod('identity', 'platform', 'idn_'), auditMigrations: () => ({ '0009_identity_x': noop }) }]))
      .toContain('identity: only the audit module may declare audit migrations');
    expect(issuesOf([
      { ...mod('audit', 'shared-service', 'aud_'), auditMigrations: () => ({ '0005_audit_x': noop }) },
      { ...mod('identity', 'platform', 'idn_'), migrations: { '0005_identity_y': noop } },
    ])).toContain('identity: migration number 0005 already used by 0005_audit_x');
  });

  it('rejects a permission declared by two modules', () => {
    /* The schema already prevents foreign prefixes, so a duplicate can only be within one module id registered twice */
    const issues = issuesOf([
      mod('identity', 'platform', 'idn_', { permissions: ['identity.user.view'] }),
      mod('identity', 'platform', 'idn_', { permissions: ['identity.user.view'] }),
    ]);
    expect(issues).toContain('identity: permission identity.user.view already declared by identity');
  });
});

describe('module registry: jobs, events, cron (3.5)', () => {
  const noop = async () => {};
  it('job kinds, cron task names and consumers belong to their module; consumed events are declared and emitted', () => {
    const issues = issuesOf([
      { ...mod('jobs', 'shared-service', 'job_'), jobHandlers: { 'other.x': noop }, cronTasks: [{ name: 'jobs.tick', everyMinutes: 0, run: noop }] },
      { ...mod('notification', 'shared-service', 'ntf_', { events: { consumes: ['company-core.project.created'] } }), eventHandlers: { 'company-core.project.archived': { welcome: noop } } },
    ]);
    expect(issues).toContain('jobs: job other.x must start with jobs.');
    expect(issues).toContain('jobs: cron task jobs.tick needs everyMinutes >= 1');
    expect(issues).toContain('notification: handles company-core.project.archived without declaring it in events.consumes');
    expect(issues).toContain('event company-core.project.archived is consumed but no module emits it');
  });
  it('PR-07: a module that emits <entity>.created must also emit its end (deleted, voided or archived)', () => {
    expect(issuesOf([mod('company-core', 'platform', 'core_', { events: { emits: ['company-core.project.created'] } })]))
      .toContain('company-core: company-core.project.created needs a matching .deleted, .voided or .archived event (PR-07)');
    expect(issuesOf([mod('company-core', 'platform', 'core_', { events: { emits: ['company-core.project.created', 'company-core.project.archived'] } })])).toEqual([]);
  });
});
