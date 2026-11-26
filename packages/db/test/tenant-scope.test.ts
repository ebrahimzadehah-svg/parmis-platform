/* Compile-level tests of the tenant scope: the SQL Kysely would send, without a database.
   Database-level checks (composite FKs, grants) run on staging (apps/api selftest). */
import {
  DummyDriver, Kysely, MysqlAdapter, MysqlIntrospector, MysqlQueryCompiler, sql, type CompiledQuery,
} from 'kysely';
import { describe, expect, it } from 'vitest';
import { classifyTable, fromBin, isUuid, PlatformOnlyPlugin, TenantScopeError, TenantScopePlugin, toBin, uuidv7 } from '../src';

const A = '0190f5a2-0000-7000-8000-00000000000a';
const B = '0190f5a2-0000-7000-8000-00000000000b';

const base = new Kysely<any>({
  dialect: {
    createAdapter: () => new MysqlAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new MysqlIntrospector(db),
    createQueryCompiler: () => new MysqlQueryCompiler(),
  },
});
const tdb = base.withPlugin(new TenantScopePlugin(A));
const tenantParams = (q: CompiledQuery) => q.parameters.filter((p) => p instanceof Uint8Array).map((p) => fromBin(p as Uint8Array));

describe('tenant scope: reads', () => {
  it('adds tenant_id to a plain select', () => {
    const q = tdb.selectFrom('pc_projects').select('id').compile();
    expect(q.sql).toBe('select `id` from `pc_projects` where `pc_projects`.`tenant_id` = ?');
    expect(tenantParams(q)).toEqual([A]);
  });

  it('keeps existing conditions and parenthesises OR groups', () => {
    const q = tdb.selectFrom('pc_projects').selectAll()
      .where((eb) => eb.or([eb('code', '=', 'X'), eb('code', '=', 'Y')])).compile();
    expect(q.sql).toBe('select * from `pc_projects` where (`code` = ? or `code` = ?) and `pc_projects`.`tenant_id` = ?');
  });

  it('uses the alias and scopes every joined tenant table in its ON clause, including left joins', () => {
    const q = tdb.selectFrom('pc_projects as p')
      .innerJoin('pc_activities as a', 'a.project_id', 'p.id')
      .leftJoin('site_reports as r', 'r.project_id', 'p.id')
      .select(['p.id', 'a.id as aid']).compile();
    expect(q.sql).toBe(
      'select `p`.`id`, `a`.`id` as `aid` from `pc_projects` as `p` '
      + 'inner join `pc_activities` as `a` on `a`.`project_id` = `p`.`id` and `a`.`tenant_id` = ? '
      + 'left join `site_reports` as `r` on `r`.`project_id` = `p`.`id` and `r`.`tenant_id` = ? '
      + 'where `p`.`tenant_id` = ?',
    );
    expect(tenantParams(q)).toEqual([A, A, A]);
  });

  it('scopes subqueries in WHERE and in FROM', () => {
    const q = tdb.selectFrom('pc_projects').select('id')
      .where('id', 'in', (eb: any) => eb.selectFrom('pc_activities').select('project_id')).compile();
    expect(q.sql).toContain('(select `project_id` from `pc_activities` where `pc_activities`.`tenant_id` = ?)');
    expect(tenantParams(q)).toHaveLength(2);
    const q2 = tdb.selectFrom((eb: any) => eb.selectFrom('pc_activities').select('project_id').as('x')).selectAll().compile();
    expect(q2.sql).toBe('select * from (select `project_id` from `pc_activities` where `pc_activities`.`tenant_id` = ?) as `x`');
  });

  it('scopes CTE bodies and lets the CTE name through', () => {
    const q = tdb.with('open_items', (db) => db.selectFrom('pc_activities').select('id')).selectFrom('open_items').selectAll().compile();
    expect(q.sql).toBe('with `open_items` as (select `id` from `pc_activities` where `pc_activities`.`tenant_id` = ?) select * from `open_items`');
  });

  it('scopes schema-qualified tables (audit database)', () => {
    const q = tdb.withSchema('stg_audit').selectFrom('aud_events').select('id').compile();
    expect(q.sql).toBe('select `id` from `stg_audit`.`aud_events` where `stg_audit`.`aud_events`.`tenant_id` = ?');
  });
});

describe('tenant scope: writes', () => {
  it('sets tenant_id on every inserted row', () => {
    const q = tdb.insertInto('pc_projects').values([{ id: toBin(uuidv7()), code: 'P1' }, { id: toBin(uuidv7()), code: 'P2' }]).compile();
    expect(q.sql).toBe('insert into `pc_projects` (`id`, `code`, `tenant_id`) values (?, ?, ?), (?, ?, ?)');
    expect(tenantParams(q).filter((t) => t === A)).toHaveLength(2);
  });

  it('accepts the own tenant_id and refuses another one', () => {
    expect(() => tdb.insertInto('pc_projects').values({ tenant_id: toBin(A), code: 'P' }).compile()).not.toThrow();
    expect(() => tdb.insertInto('pc_projects').values({ tenant_id: toBin(B), code: 'P' }).compile()).toThrow(TenantScopeError);
  });

  it('scopes update and delete, and refuses moving rows between tenants', () => {
    expect(tdb.updateTable('pc_projects').set({ code: 'Z' }).where('code', '=', 'P').compile().sql)
      .toBe('update `pc_projects` set `code` = ? where `code` = ? and `pc_projects`.`tenant_id` = ?');
    expect(tdb.deleteFrom('pc_projects').where('code', '=', 'P').compile().sql)
      .toBe('delete from `pc_projects` where `code` = ? and `pc_projects`.`tenant_id` = ?');
    expect(() => tdb.updateTable('pc_projects').set({ tenant_id: toBin(B) }).compile()).toThrow(/cannot be updated/);
    expect(() => tdb.insertInto('pc_projects').values({ code: 'P' }).onDuplicateKeyUpdate({ tenant_id: toBin(B) }).compile()).toThrow(/cannot be updated/);
  });

  it('scopes an update or delete with no WHERE at all (never touches other tenants)', () => {
    expect(tdb.deleteFrom('pc_projects').compile().sql).toBe('delete from `pc_projects` where `pc_projects`.`tenant_id` = ?');
  });
});

describe('tenant scope: fails closed', () => {
  it('refuses platform and identity tables and the audit platform exceptions', () => {
    expect(() => tdb.selectFrom('plat_tenants').selectAll().compile()).toThrow(/platform table/);
    expect(() => tdb.selectFrom('idn_users').selectAll().compile()).toThrow(/platform table/);
    expect(() => tdb.selectFrom('aud_chain_seals').selectAll().compile()).toThrow(/platform table/);
    expect(() => tdb.selectFrom('pc_projects').innerJoin('idn_users', 'idn_users.id', 'pc_projects.created_by').selectAll().compile()).toThrow(/platform table/);
  });
  it('refuses tables outside the catalogue', () => {
    expect(() => tdb.selectFrom('spike_items').selectAll().compile()).toThrow(/not in the module catalogue/);
  });
  it('refuses raw SQL statements and DDL', () => {
    expect(() => tdb.getExecutor().transformQuery(sql`select * from pc_projects`.toOperationNode(), { queryId: 'x' } as never)).toThrow(/RawNode/);
    expect(() => tdb.schema.dropTable('pc_projects').compile()).toThrow(/DropTableNode/);
  });
  it('refuses INSERT ... SELECT', () => {
    expect(() => tdb.insertInto('pc_projects').columns(['code']).expression((eb) => eb.selectFrom('pc_activities').select('name')).compile()).toThrow(/INSERT \.\.\. SELECT/);
  });
  it('allows raw expressions inside a scoped query', () => {
    const q = tdb.selectFrom('pc_projects').select(sql<number>`count(*)`.as('n')).compile();
    expect(q.sql).toBe('select count(*) as `n` from `pc_projects` where `pc_projects`.`tenant_id` = ?');
  });
});

describe('platform database path', () => {
  const pdb = base.withPlugin(new PlatformOnlyPlugin());
  it('reaches platform tables unchanged', () => {
    expect(pdb.selectFrom('plat_tenants as t').innerJoin('plat_subscriptions as s', 's.tenant_id', 't.id').select('t.id').compile().sql)
      .toBe('select `t`.`id` from `plat_tenants` as `t` inner join `plat_subscriptions` as `s` on `s`.`tenant_id` = `t`.`id`');
    expect(pdb.insertInto('plat_tenants').values({ slug: 'x' }).compile().sql).toBe('insert into `plat_tenants` (`slug`) values (?)');
  });
  it('refuses tenant data, unknown tables and raw statements', () => {
    expect(() => pdb.selectFrom('pc_projects').selectAll().compile()).toThrow(/not a platform table/);
    expect(() => pdb.selectFrom('plat_tenants').innerJoin('core_company_profiles', 'core_company_profiles.tenant_id', 'plat_tenants.id').selectAll().compile()).toThrow(/not a platform table/);
    expect(() => pdb.schema.dropTable('plat_tenants').compile()).toThrow(/DropTableNode/);
  });
});

describe('ids and tables', () => {
  it('generates time-ordered UUIDv7 that round-trip through BINARY(16)', () => {
    const ids = Array.from({ length: 200 }, () => uuidv7());
    expect(ids.every(isUuid)).toBe(true);
    expect(ids.every((id) => id[14] === '7')).toBe(true);
    expect([...ids].sort()).toEqual(ids);
    expect(fromBin(toBin(ids[0]!))).toBe(ids[0]);
  });
  it('classifies tables by prefix', () => {
    expect(classifyTable('fin_vouchers')).toBe('tenant');
    expect(classifyTable('sys_outbox')).toBe('tenant');
    expect(classifyTable('aud_events')).toBe('tenant');
    expect(classifyTable('aud_platform_events')).toBe('platform');
    expect(classifyTable('plat_tenants')).toBe('platform');
    expect(classifyTable('kysely_migration')).toBe('unknown');
  });
});
