/* Identity tables (DATA_MODEL section 3-2; SECURITY_ARCHITECTURE section 3). Platform level: a person has one
   identity and may belong to several tenants (memberships live in company-core, package 3.4).
   Tokens and session ids are stored only as SHA-256; the TOTP secret is field-encrypted (ENC). */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const now3 = sql`CURRENT_TIMESTAMP(3)`;
const HASH = sql`binary(32)`;

export const identityCore: Migration = {
  async up(db) {
    const s = db.schema;
    await s.createTable('idn_users')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('email', 'varchar(254)', (c) => c.notNull())
      .addColumn('email_normalized', 'varchar(254)', (c) => c.notNull().unique())
      .addColumn('email_verified_at', INSTANT)
      .addColumn('display_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('locale', 'varchar(10)')
      .addColumn('status', enumOf('invited', 'active', 'locked', 'disabled'), (c) => c.notNull())
      .addColumn('password_hash', 'varchar(255)')
      .addColumn('password_changed_at', INSTANT)
      .addColumn('last_login_at', INSTANT)
      .addColumn('locked_until', INSTANT)
      /* consecutive failures without a successful sign-in; 100 locks the account until a reset (NIST, 3-5) */
      .addColumn('failed_logins', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .modifyEnd(TABLE_OPTIONS).execute();

    await s.createTable('idn_sessions')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('session_hash', HASH, (c) => c.notNull().unique())
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('active_tenant_id', UUID)
      /* authenticator assurance: 1 password, 2 password + second factor */
      .addColumn('aal', 'smallint', (c) => c.notNull())
      .addColumn('mfa_pending', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('last_auth_at', INSTANT, (c) => c.notNull())
      .addColumn('last_seen_at', INSTANT, (c) => c.notNull())
      .addColumn('ip', 'varbinary(16)')
      .addColumn('user_agent', 'varchar(300)')
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('expires_at', INSTANT, (c) => c.notNull())
      .addColumn('revoked_at', INSTANT)
      .addColumn('revoke_reason', 'varchar(40)')
      .addForeignKeyConstraint('fk_idn_sessions_user_id', ['user_id'], 'idn_users', ['id'])
      .addForeignKeyConstraint('fk_idn_sessions_active_tenant_id', ['active_tenant_id'], 'plat_tenants', ['id'])
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createIndex('ix_idn_sessions_user').on('idn_sessions').columns(['user_id', 'revoked_at']).execute();

    await s.createTable('idn_mfa_methods')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('kind', enumOf('totp'), (c) => c.notNull())
      .addColumn('secret_enc', 'varbinary(512)', (c) => c.notNull())
      .addColumn('secret_key_id', 'smallint', (c) => c.notNull())
      .addColumn('last_used_step', 'bigint')
      .addColumn('confirmed_at', INSTANT)
      .addColumn('disabled_at', INSTANT)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addForeignKeyConstraint('fk_idn_mfa_methods_user_id', ['user_id'], 'idn_users', ['id'])
      .modifyEnd(TABLE_OPTIONS).execute();

    await s.createTable('idn_recovery_codes')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('code_hash', HASH, (c) => c.notNull())
      .addColumn('batch_no', 'integer', (c) => c.notNull())
      .addColumn('used_at', INSTANT)
      .addUniqueConstraint('uq_idn_recovery_codes', ['user_id', 'code_hash'])
      .addForeignKeyConstraint('fk_idn_recovery_codes_user_id', ['user_id'], 'idn_users', ['id'])
      .modifyEnd(TABLE_OPTIONS).execute();

    await s.createTable('idn_one_time_tokens')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('user_id', UUID)
      .addColumn('purpose', enumOf('password_reset', 'email_verify', 'email_change'), (c) => c.notNull())
      .addColumn('token_hash', HASH, (c) => c.notNull().unique())
      .addColumn('email', 'varchar(254)', (c) => c.notNull())
      .addColumn('expires_at', INSTANT, (c) => c.notNull())
      .addColumn('used_at', INSTANT)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addForeignKeyConstraint('fk_idn_one_time_tokens_user_id', ['user_id'], 'idn_users', ['id'])
      .modifyEnd(TABLE_OPTIONS).execute();

    await s.createTable('idn_invitations')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('tenant_id', UUID, (c) => c.notNull())
      .addColumn('email_normalized', 'varchar(254)', (c) => c.notNull())
      .addColumn('token_hash', HASH, (c) => c.notNull().unique())
      .addColumn('initial_role_keys', 'json', (c) => c.notNull())
      .addColumn('invited_by', UUID)
      .addColumn('expires_at', INSTANT, (c) => c.notNull())
      .addColumn('accepted_at', INSTANT)
      .addColumn('accepted_user_id', UUID)
      .addColumn('revoked_at', INSTANT)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addForeignKeyConstraint('fk_idn_invitations_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createIndex('ix_idn_invitations_tenant').on('idn_invitations').columns(['tenant_id', 'email_normalized']).execute();

    /* Throttling counters shared by all Passenger processes (Redis is not active on the host, 3-5); kept 90 days */
    await s.createTable('idn_login_attempts')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('email_normalized', 'varchar(254)')
      .addColumn('user_id', UUID)
      .addColumn('ip', 'varbinary(16)')
      .addColumn('kind', enumOf('password', 'totp', 'recovery', 'reset_request'), (c) => c.notNull())
      .addColumn('succeeded', 'boolean', (c) => c.notNull())
      .addColumn('failure_reason', 'varchar(40)')
      .addColumn('at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createIndex('ix_idn_login_attempts_email').on('idn_login_attempts').columns(['email_normalized', 'at']).execute();
    await s.createIndex('ix_idn_login_attempts_ip').on('idn_login_attempts').columns(['ip', 'at']).execute();
    await s.createIndex('ix_idn_login_attempts_user').on('idn_login_attempts').columns(['user_id', 'kind', 'at']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
