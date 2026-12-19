/* F-015/F-052 (legacy claim.js, dl2.js): the delay and loss claim of a client contract. One claim file per contract
   (its settings, heads, deductions and text) and its delay events, each from one source (a confirmed stoppage, a
   discrepancy sent to claim, a late activity, a late answer of the client) or typed by hand. A source makes at most one
   event (unique source key). Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsClaims: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'con_claims'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'con_claims')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('settings', 'json', (c) => c.notNull())
        .addColumn('heads', 'json', (c) => c.notNull())
        .addColumn('deductions', 'json', (c) => c.notNull())
        .addColumn('number', 'varchar(60)')
        .addColumn('claim_date', 'date')
        .addColumn('intro', 'text')
        .addColumn('conclusion', 'text')
        .addColumn('submitted_on', 'date')
        .addColumn('submitted_ref', 'varchar(120)')
        .addColumn('submitted_by', UUID)
        .addUniqueConstraint('uq_con_claim_contract', ['tenant_id', 'contract_id'])), 'contract_id', 'con_contracts').execute();
    }
    if (!(await hasTable(db, 'con_delay_events'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'con_delay_events')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('seq', 'integer', (c) => c.notNull())
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('title', 'varchar(300)', (c) => c.notNull())
        .addColumn('description', 'text')
        .addColumn('source', 'varchar(12)', (c) => c.notNull())
        .addColumn('source_key', 'varchar(120)')
        .addColumn('source_ref', 'varchar(120)')
        .addColumn('cause', 'varchar(16)', (c) => c.notNull())
        .addColumn('entitlement', 'varchar(10)', (c) => c.notNull())
        .addColumn('activity_ids', 'json')
        /* the critical-path status typed by hand, used only when no activity of the schedule is linked */
        .addColumn('critical_manual', 'varchar(8)')
        .addColumn('from_date', 'date', (c) => c.notNull())
        .addColumn('to_date', 'date')
        .addColumn('eot_requested', 'integer')
        .addColumn('concurrent_days', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('eot_approved', 'integer')
        .addColumn('notified_on', 'date')
        .addColumn('notice_ref', 'varchar(120)')
        .addColumn('notice_letter_id', UUID)
        .addColumn('evidence', 'json')
        .addColumn('archive_ref', 'varchar(120)')
        .addColumn('in_claim', 'boolean', (c) => c.notNull().defaultTo(true))
        .addColumn('state', 'varchar(10)', (c) => c.notNull())
        .addColumn('decided_on', 'date')
        .addColumn('decision_ref', 'varchar(120)')
        .addColumn('state_changed_at', INSTANT)
        .addUniqueConstraint('uq_con_delay_seq', ['tenant_id', 'contract_id', 'seq'])
        .addUniqueConstraint('uq_con_delay_source', ['tenant_id', 'contract_id', 'source_key'])), 'contract_id', 'con_contracts').execute();
    }
  },
  async down(db) {
    for (const t of ['con_delay_events', 'con_claims']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
  },
};
