/* In-app notifications (DATA_MODEL 5-3; TENANCY_MODEL 4: recipients only members of the same tenant). notify() runs in
   the caller's transaction. E-mail copies (ADR-024 mailer): notify() queues a job in the same transaction; the job runs a
   minute later from Cron and sends only if the notification is still unread and the member has not turned e-mail off. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { publicOrigin } from '../../../kernel/env';
import { MAILER, type Mailer } from '../../../kernel/tokens';
import { CompanyService } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';
import { QueueService } from '../../jobs/public-api';
import { EMAIL_KINDS, mailLang, renderNotificationEmail } from './email-templates';

const EMAIL_DELAY_MS = 60_000;
/* Links stored with notifications are app paths; e-mails point to the matching app route */
const appUrl = (link: string | null) => {
  if (!link) return `${publicOrigin()}/app/`;
  const m = /^\/(?:inbox|requests)\/([0-9a-f-]{36})$/i.exec(link);
  if (m) return `${publicOrigin()}/app/#/requests/${m[1]}`;
  /* any other page of the application (incidents, lessons, actions): its hash route, when the path is plain */
  return /^\/[A-Za-z0-9/_-]{1,200}$/.test(link) ? `${publicOrigin()}/app/#${link}` : `${publicOrigin()}/app/`;
};

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

export interface NewNotification { recipientUserId: string; kind: string; title: string; body?: string; link?: string; sourceEventId?: string }

@Injectable()
export class NotificationService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CompanyService) private readonly company: CompanyService,
  ) {}

  /* db: tenant-scoped (transaction). A recipient who is not an active member of this tenant is skipped. */
  async notify(db: Kysely<any>, n: NewNotification): Promise<string | null> {
    const member = await db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(n.recipientUserId)).where('status', '=', 'active').executeTakeFirst();
    if (!member) return null;
    if (n.link && !n.link.startsWith('/')) throw new Error('notification links are relative to the application (C-08)');
    const id = uuidv7();
    await db.insertInto('ntf_notifications').values({
      id: toBin(id), recipient_user_id: toBin(n.recipientUserId), kind: n.kind, title: n.title.slice(0, 300), body: n.body?.slice(0, 2000) ?? null,
      link: n.link ?? null, source_event_id: n.sourceEventId ? toBin(n.sourceEventId) : null,
    }).execute();
    if (EMAIL_KINDS.has(n.kind) && (await this.emailEnabled(db, n.recipientUserId))) {
      await this.queue.enqueue(db, 'notification.email', { notificationId: id }, { runAt: new Date(Date.now() + EMAIL_DELAY_MS), dedupKey: `ntf-email:${id}` });
    }
    return id;
  }

  private async emailEnabled(db: Kysely<any>, userId: string): Promise<boolean> {
    const p = await db.selectFrom('ntf_preferences').select('email_enabled').where('user_id', '=', toBin(userId)).executeTakeFirst();
    return p ? Boolean(p.email_enabled) : true;
  }

  /* Job notification.email (idempotent: emailed_at is set once; a read notification is not e-mailed) */
  async sendEmail(ctx: RequestContext, notificationId: string): Promise<'sent' | 'skipped'> {
    const db = this.database.tenant(ctx);
    const n = await db.selectFrom('ntf_notifications').select(['id', 'recipient_user_id', 'kind', 'title', 'body', 'link', 'read_at', 'emailed_at'])
      .where('id', '=', toBin(notificationId)).executeTakeFirst();
    if (!n || n.read_at || n.emailed_at) return 'skipped';
    const userId = fromBin(n.recipient_user_id);
    if (!(await this.emailEnabled(db, userId))) return 'skipped';
    const member = await db.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(userId)).where('status', '=', 'active').executeTakeFirst();
    if (!member) return 'skipped';
    const who = (await this.identity.namesOf([userId])).get(userId);
    if (!who) return 'skipped';
    const locale = who.locale ?? (await this.company.profile(ctx).catch(() => null))?.locale ?? 'en';
    const mail = renderNotificationEmail({ kind: n.kind, title: n.title, body: n.body }, mailLang(locale), appUrl(n.link));
    if (!mail) return 'skipped';
    /* mark first (conditional), then send: a crash after marking loses one copy rather than sending it twice */
    const marked = await db.updateTable('ntf_notifications').set({ emailed_at: instant(new Date()) }).where('id', '=', n.id).where('emailed_at', 'is', null).executeTakeFirst();
    if (Number(marked.numUpdatedRows) !== 1) return 'skipped';
    await this.mailer.send({ to: who.email, kind: `notification:${n.kind}`, subject: mail.subject, text: mail.text });
    return 'sent';
  }

  async preferences(ctx: RequestContext, userId: string): Promise<{ emailEnabled: boolean }> {
    return { emailEnabled: await this.emailEnabled(this.database.tenant(ctx), userId) };
  }

  async setPreferences(ctx: RequestContext, userId: string, emailEnabled: boolean): Promise<void> {
    await this.database.tenant(ctx).insertInto('ntf_preferences')
      .values({ id: toBin(uuidv7()), user_id: toBin(userId), email_enabled: emailEnabled, updated_at: instant(new Date()) })
      .onDuplicateKeyUpdate({ email_enabled: emailEnabled, updated_at: instant(new Date()) }).execute();
  }

  async list(ctx: RequestContext, userId: string, unreadOnly: boolean) {
    let q = this.database.tenant(ctx).selectFrom('ntf_notifications').select(['id', 'kind', 'title', 'body', 'link', 'created_at', 'read_at'])
      .where('recipient_user_id', '=', toBin(userId)).orderBy('created_at', 'desc').limit(100);
    if (unreadOnly) q = q.where('read_at', 'is', null);
    return (await q.execute()).map((r) => ({ id: fromBin(r.id), kind: r.kind, title: r.title, body: r.body, link: r.link, createdAt: r.created_at, read: r.read_at !== null }));
  }

  async unreadCount(ctx: RequestContext, userId: string): Promise<number> {
    const r = await this.database.tenant(ctx).selectFrom('ntf_notifications').select((eb) => eb.fn.countAll().as('n'))
      .where('recipient_user_id', '=', toBin(userId)).where('read_at', 'is', null).executeTakeFirst();
    return Number(r?.n ?? 0);
  }

  /* Only the recipient can mark their own notifications (another user's id answers as not found) */
  async markRead(ctx: RequestContext, userId: string, ids: string[] | 'all'): Promise<number> {
    let q = this.database.tenant(ctx).updateTable('ntf_notifications').set({ read_at: instant(new Date()) })
      .where('recipient_user_id', '=', toBin(userId)).where('read_at', 'is', null);
    if (ids !== 'all') q = q.where('id', 'in', ids.map(toBin));
    return Number((await q.executeTakeFirst()).numUpdatedRows);
  }
}
