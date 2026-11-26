/* In-app notifications (DATA_MODEL 5-3; TENANCY_MODEL 4: recipients only members of the same tenant). notify() runs in
   the caller's transaction. E-mail delivery of notifications uses the Mailer (ADR-024) in a later package. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

export interface NewNotification { recipientUserId: string; kind: string; title: string; body?: string; link?: string; sourceEventId?: string }

@Injectable()
export class NotificationService {
  constructor(@Inject(Database) private readonly database: Database) {}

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
    return id;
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
