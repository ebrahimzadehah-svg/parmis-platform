/* COR-1 (ADR-091): letters (outgoing, incoming, internal) with their parties, links, review and signature steps,
   referrals, confidential lists, views of confidential letters and dispatches; the secretariat's settings per legal
   entity (letterhead, layout, mail), stamps and signatories, and an address book. Files stay in documents, numbers in
   numbering. Additive; re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const correspondenceCore: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'cor_settings'))) {
      await withStd(createTenantTable(db, 'cor_settings')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('letterhead', 'json', (c) => c.notNull())
        .addColumn('layout', 'json', (c) => c.notNull())
        .addColumn('mail_from_name', 'varchar(150)')
        .addColumn('mail_reply_to', 'varchar(254)')
        .addColumn('reply_days', 'integer', (c) => c.notNull().defaultTo(7))
        .addColumn('working_days', 'boolean', (c) => c.notNull().defaultTo(true))
        .addColumn('secret_header', 'boolean', (c) => c.notNull().defaultTo(true))
        .addUniqueConstraint('uq_cor_settings_entity', ['tenant_id', 'legal_entity_id'])).execute();
    }
    if (!(await hasTable(db, 'cor_stamps'))) {
      await withStd(createTenantTable(db, 'cor_stamps')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('name', 'varchar(150)', (c) => c.notNull())
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))).execute();
      await db.schema.createIndex('ix_cor_stamp_entity').on('cor_stamps').columns(['tenant_id', 'legal_entity_id']).execute();
    }
    if (!(await hasTable(db, 'cor_signatories'))) {
      await withStd(createTenantTable(db, 'cor_signatories')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('user_id', UUID, (c) => c.notNull())
        .addColumn('title', 'varchar(150)')
        .addColumn('may_bind', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('valid_from', 'date')
        .addColumn('valid_to', 'date')
        .addColumn('stamp_id', UUID)
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
        .addUniqueConstraint('uq_cor_signatory', ['tenant_id', 'legal_entity_id', 'user_id'])).execute();
    }
    if (!(await hasTable(db, 'cor_contacts'))) {
      await withStd(createTenantTable(db, 'cor_contacts')
        .addColumn('name', 'varchar(200)', (c) => c.notNull())
        .addColumn('title', 'varchar(100)')
        .addColumn('organization', 'varchar(200)')
        .addColumn('email', 'varchar(254)')
        .addColumn('phone', 'varchar(40)')
        .addColumn('address', 'varchar(500)')).execute();
      await db.schema.createIndex('ix_cor_contact_name').on('cor_contacts').columns(['tenant_id', 'name']).execute();
    }
    if (!(await hasTable(db, 'cor_letters'))) {
      await withStd(createTenantTable(db, 'cor_letters')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID)
        .addColumn('direction', 'varchar(10)', (c) => c.notNull())
        .addColumn('kind', 'varchar(20)', (c) => c.notNull())
        .addColumn('state', 'varchar(20)', (c) => c.notNull())
        .addColumn('number', 'varchar(80)')
        .addColumn('number_on', 'date')
        .addColumn('sender_ref', 'varchar(100)')
        .addColumn('sender_date', 'date')
        .addColumn('received_on', 'date')
        .addColumn('received_via', 'varchar(20)')
        .addColumn('shams', 'varchar(60)')
        .addColumn('subject', 'varchar(500)', (c) => c.notNull())
        .addColumn('body', 'json')
        .addColumn('body_text', 'text')
        .addColumn('layout', 'json')
        .addColumn('lang', 'varchar(2)', (c) => c.notNull().defaultTo('fa'))
        .addColumn('closing', 'varchar(150)')
        .addColumn('classification', 'varchar(14)', (c) => c.notNull().defaultTo('normal'))
        .addColumn('urgency', 'varchar(10)', (c) => c.notNull().defaultTo('normal'))
        .addColumn('binding', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('reply_required', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('due_on', 'date')
        .addColumn('answered', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('author_id', UUID)
        .addColumn('signer_id', UUID)
        .addColumn('stamp_id', UUID)
        .addColumn('signed_at', INSTANT)
        .addColumn('pdf_file_id', UUID)
        .addColumn('pdf_sha256', 'char(64)')
        .addColumn('closed_at', INSTANT)
        .addColumn('void_reason', 'varchar(1000)')
        .addUniqueConstraint('uq_cor_letter_number', ['tenant_id', 'direction', 'number'])).execute();
      await db.schema.createIndex('ix_cor_letter_place').on('cor_letters').columns(['tenant_id', 'legal_entity_id', 'project_id']).execute();
      await db.schema.createIndex('ix_cor_letter_state').on('cor_letters').columns(['tenant_id', 'state']).execute();
    }
    const child = async (t: string, build: (b: ReturnType<typeof createTenantTable>) => ReturnType<typeof createTenantTable>) => {
      if (await hasTable(db, t)) return;
      await tenantForeignKey(withStd(build(createTenantTable(db, t).addColumn('letter_id', UUID, (c) => c.notNull()))), 'letter_id', 'cor_letters').execute();
      await db.schema.createIndex(`ix_${t}_letter`).on(t).columns(['tenant_id', 'letter_id']).execute();
    };
    await child('cor_parties', (b) => b
      .addColumn('role', 'varchar(6)', (c) => c.notNull())
      .addColumn('contact_id', UUID)
      .addColumn('user_id', UUID)
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('title', 'varchar(100)')
      .addColumn('organization', 'varchar(200)')
      .addColumn('email', 'varchar(254)')
      .addColumn('answer_required', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('answered_by', UUID)
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)));
    await child('cor_links', (b) => b
      .addColumn('kind', 'varchar(12)', (c) => c.notNull())
      .addColumn('target_letter_id', UUID)
      .addColumn('target_module', 'varchar(40)')
      .addColumn('target_type', 'varchar(40)')
      .addColumn('target_id', UUID)
      .addColumn('label', 'varchar(200)'));
    await child('cor_steps', (b) => b
      .addColumn('step', 'integer', (c) => c.notNull())
      .addColumn('role', 'varchar(8)', (c) => c.notNull())
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('state', 'varchar(10)', (c) => c.notNull())
      .addColumn('note', 'varchar(1000)')
      .addColumn('decided_at', INSTANT));
    await child('cor_referrals', (b) => b
      .addColumn('from_user', UUID, (c) => c.notNull())
      .addColumn('to_user', UUID, (c) => c.notNull())
      .addColumn('instruction', 'varchar(10)', (c) => c.notNull())
      .addColumn('note', 'varchar(2000)')
      .addColumn('due_on', 'date')
      .addColumn('state', 'varchar(6)', (c) => c.notNull())
      .addColumn('done_note', 'varchar(2000)')
      .addColumn('done_at', INSTANT)
      .addColumn('seen_at', INSTANT));
    await child('cor_access', (b) => b.addColumn('user_id', UUID, (c) => c.notNull()));
    await child('cor_views', (b) => b.addColumn('user_id', UUID, (c) => c.notNull()).addColumn('sight', 'varchar(6)', (c) => c.notNull()));
    await child('cor_dispatches', (b) => b
      .addColumn('method', 'varchar(12)', (c) => c.notNull())
      .addColumn('sent_on', 'date', (c) => c.notNull())
      .addColumn('recipients', 'varchar(1000)')
      .addColumn('tracking', 'varchar(100)')
      .addColumn('delivered_on', 'date')
      .addColumn('message_id', 'varchar(300)')
      .addColumn('delivered', 'boolean')
      .addColumn('pdf_sha256', 'char(64)')
      .addColumn('note', 'varchar(1000)'));
  },
  async down(db) {
    for (const t of ['cor_dispatches', 'cor_views', 'cor_access', 'cor_referrals', 'cor_steps', 'cor_links', 'cor_parties', 'cor_letters', 'cor_contacts', 'cor_signatories', 'cor_stamps', 'cor_settings']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
  },
};
