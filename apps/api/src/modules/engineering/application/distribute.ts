/* E-2f (ADR-089): the controlled copies made when a transmittal issues revisions, called by the send in its own
   transaction (no dependency on the services, so the send can call it without a cycle). */
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { recipientsFor, type DistMedium, type DistRole, type DistRule, type IssuePurpose } from '@pax/domain';
import type { NotificationService } from '../../notification/public-api';

type Row = Record<string, any>;
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };
export const ruleOf = (r: Row): DistRule & { id: string } => ({ id: fromBin(r.id), discipline: r.discipline ?? null, docType: r.doc_type ?? null, purposes: json<IssuePurpose[]>(r.purposes, []),
  userId: r.recipient_user_id ? fromBin(r.recipient_user_id) : null, name: r.recipient_name ?? null, role: r.role as DistRole, medium: r.medium as DistMedium, copies: r.copies === null || r.copies === undefined ? null : Number(r.copies) });

type Notify = Pick<NotificationService, 'notify'>;
/* Called by the send of a transmittal, in its transaction, once its revisions are issued: a controlled copy for every
   recipient the matrix names for each document, and every earlier copy of those documents superseded. */
export async function distributeIssued(trx: Kysely<any>, notifications: Notify, x: { projectId: string; projectCode: string; transmittalId: string; number: string; purpose: IssuePurpose; sentOn: string; actor: string;
  revisions: { id: Buffer; documentId: Buffer; code: string }[] }): Promise<{ copies: number; superseded: number }> {
  const rules = (await trx.selectFrom('eng_distribution_rules').selectAll().where('project_id', '=', toBin(x.projectId)).where('active', '=', true).execute()).map(ruleOf);
  let copies = 0; let superseded = 0;
  for (const r of x.revisions) {
    const d = await trx.selectFrom('eng_documents').select(['id', 'number', 'title', 'discipline', 'doc_type']).where('id', '=', r.documentId).executeTakeFirstOrThrow();
    /* the copies of earlier revisions are out of date from today */
    const old = await trx.selectFrom('eng_copies').selectAll().where('document_id', '=', d.id).where('revision_id', '!=', r.id).where('superseded_on', 'is', null).execute();
    if (old.length) {
      await trx.updateTable('eng_copies').set((eb) => ({ superseded_on: x.sentOn, superseded_by: r.id, updated_by: toBin(x.actor), version: eb('version', '+', 1) })).where('id', 'in', old.map((o) => o.id)).where('superseded_on', 'is', null).execute();
      superseded += old.length;
      for (const u of new Set(old.filter((o) => o.recipient_user_id).map((o) => fromBin(o.recipient_user_id))))
        await notifications.notify(trx, { recipientUserId: u, kind: 'engineering.copy.superseded', title: `${d.number} rev ${r.code}`, body: `${x.projectCode} — ${d.title}`, link: '/eng/copies' });
    }
    for (const c of recipientsFor({ discipline: d.discipline, docType: d.doc_type }, x.purpose, rules)) {
      await trx.insertInto('eng_copies').values({ id: toBin(uuidv7()), project_id: toBin(x.projectId), document_id: d.id, revision_id: r.id, transmittal_id: toBin(x.transmittalId),
        recipient_user_id: c.userId ? toBin(c.userId) : null, recipient_name: c.userId ? null : c.name, role: c.role, medium: c.medium, copies: c.copies, sent_on: x.sentOn, created_by: toBin(x.actor), updated_by: toBin(x.actor) }).execute();
      copies++;
      if (c.userId && c.userId !== x.actor) await notifications.notify(trx, { recipientUserId: c.userId, kind: 'engineering.copy.received', title: `${d.number} rev ${r.code}`, body: `${x.projectCode} — ${d.title} (${x.number})`, link: '/eng/copies' });
    }
  }
  return { copies, superseded };
}

