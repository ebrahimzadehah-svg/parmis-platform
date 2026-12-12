/* F-8 GL-16: voucher templates and recurring vouchers (rules: @pax/domain voucher-template.ts). A template is saved from a
   voucher (its lines, description and reference) or edited; a recurring one is due on a day of the book's calendar. The
   templates that are due are listed; a person opens one as a new voucher, which goes through the usual steps, and
   saving that voucher moves the template to its next due date (FinanceService.createVoucher, in the same transaction). */
import { Inject, Injectable } from '@nestjs/common';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { firstDue, localDay, validRecurrence, type Recurrence } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { FinanceService, type LineInput } from './finance.service';

const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const json = <T>(v: unknown, d: T): T => { if (v === null || v === undefined) return d; if (typeof v !== 'string') return v as T; try { return JSON.parse(v) as T; } catch { return d; } };

export interface TemplateInput { name: string; fromVoucher?: string | null; recurrence?: Recurrence | null; active?: boolean }

@Injectable()
export class VoucherTemplateService {
  constructor(@Inject(FinanceService) private readonly fin: FinanceService, @Inject(AuditService) private readonly audit: AuditService) {}

  /* `today` is the day where the company is (A-07) */
  private view(t: Record<string, any>, today: string) {
    const nextOn = day(t.next_on);
    return { id: fromBin(t.id), name: t.name as string, description: (t.description ?? null) as string | null, reference: (t.reference ?? null) as string | null, lines: json<LineInput[]>(t.lines, []),
      recurrence: t.every_months ? { everyMonths: Number(t.every_months), day: Number(t.day) } : null, nextOn, due: !!(t.every_months && nextOn && nextOn <= today), active: Boolean(t.active), lastVoucherId: t.last_voucher_id ? fromBin(t.last_voucher_id) : null };
  }

  async list(ctx: RequestContext, le: string) {
    const r = await this.fin.rights(ctx, le);
    if (!r.view) throw new ProblemException(403, 'permission-denied', 'Reading the books');
    const rows = await r.db.selectFrom('fin_voucher_templates').selectAll().where('legal_entity_id', '=', toBin(le)).orderBy('name').execute();
    const today = localDay(r.entity.country);
    const items = rows.map((t) => this.view(t, today));
    return { items, due: items.filter((x) => x.active && x.due).length, can: { write: r.write } };
  }

  async get(ctx: RequestContext, id: string) {
    const db = (await this.rowOf(ctx, id));
    return { ...this.view(db.t, localDay(db.r.entity.country)), entity: db.le };
  }

  private async rowOf(ctx: RequestContext, id: string) {
    /* the template's legal entity decides the rights; a template of an entity the person cannot see is not found */
    const probe = await this.fin.rawTemplate(ctx, id);
    if (!probe) throw new ProblemException(404, 'not-found', 'Not found');
    const le = fromBin(probe.legal_entity_id);
    const r = await this.fin.rights(ctx, le).catch(() => { throw new ProblemException(404, 'not-found', 'Not found'); });
    if (!r.view) throw new ProblemException(404, 'not-found', 'Not found');
    return { t: probe, r, le };
  }

  async create(ctx: RequestContext, le: string, b: TemplateInput): Promise<{ id: string }> {
    const r = await this.fin.rights(ctx, le);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    if (!validRecurrence(b.recurrence ?? null)) throw new ProblemException(400, 'validation', 'The recurrence is not valid', {}, [{ path: 'recurrence', message: 'invalid' }]);
    if (!b.fromVoucher) throw new ProblemException(400, 'validation', 'A template is saved from a voucher', {}, [{ path: 'fromVoucher', message: 'required' }]);
    const v = await this.fin.voucher(ctx, b.fromVoucher);
    if (v.entity.id !== le) throw new ProblemException(400, 'validation', 'The voucher belongs to another company', {}, [{ path: 'fromVoucher', message: 'entity' }]);
    const book = await this.fin.bookOf(r.db, le);
    const lines: LineInput[] = v.lines.map((l) => ({ account: l.account, details: [...l.details], debit: l.debit, credit: l.credit, currency: l.currency ?? null, fxAmount: l.fxAmount ?? null, rate: l.rate ?? null, description: l.description ?? null }));
    const rec = b.recurrence ?? null;
    const id = uuidv7();
    const name = b.name.trim();
    if (await r.db.selectFrom('fin_voucher_templates').select('id').where('legal_entity_id', '=', toBin(le)).where('name', '=', name).executeTakeFirst()) throw new ProblemException(409, 'name-taken', 'A template of this name exists');
    await r.db.transaction().execute(async (trx) => {
      await trx.insertInto('fin_voucher_templates').values({ id: toBin(id), legal_entity_id: toBin(le), name, description: v.description, reference: v.reference, lines: JSON.stringify(lines),
        every_months: rec?.everyMonths ?? null, day: rec?.day ?? null, next_on: rec ? firstDue(localDay(r.entity.country), rec, book.calendar) : null, active: true, created_by: toBin(r.me), updated_by: toBin(r.me) }).execute();
      await this.audit.record(trx, ctx, { action: 'finance.template.created', objectModule: 'finance', objectType: 'voucher-template', objectId: id, changes: { entity: le, name, from: b.fromVoucher, recurrence: rec } });
    });
    return { id };
  }

  async update(ctx: RequestContext, id: string, b: { name?: string; recurrence?: Recurrence | null; active?: boolean }): Promise<void> {
    const { t, r, le } = await this.rowOf(ctx, id);
    if (!r.write) throw new ProblemException(403, 'permission-denied', 'Writing vouchers');
    if (b.recurrence !== undefined && !validRecurrence(b.recurrence)) throw new ProblemException(400, 'validation', 'The recurrence is not valid', {}, [{ path: 'recurrence', message: 'invalid' }]);
    const book = await this.fin.bookOf(r.db, le);
    /* A-18: a name taken by another template is said as such (409), not as a database error */
    if (b.name?.trim() && await r.db.selectFrom('fin_voucher_templates').select('id').where('legal_entity_id', '=', toBin(le)).where('name', '=', b.name.trim()).where('id', '!=', t.id).executeTakeFirst()) throw new ProblemException(409, 'name-taken', 'A template of this name exists');
    /* A-14: the due date is recomputed only when the recurrence itself changes, and never passes a due month whose voucher
       is not made yet (renaming a template does not lose this month's voucher) */
    const was = t.every_months ? { everyMonths: Number(t.every_months), day: Number(t.day) } : null;
    const changed = b.recurrence !== undefined && ((b.recurrence?.everyMonths ?? null) !== (was?.everyMonths ?? null) || (b.recurrence?.day ?? null) !== (was?.day ?? null));
    const rec = changed ? b.recurrence : undefined;
    const today = localDay(r.entity.country);
    const pending = day(t.next_on) && day(t.next_on)! <= today ? day(t.next_on) : null;
    await r.db.transaction().execute(async (trx) => {
      await trx.updateTable('fin_voucher_templates').set((eb) => ({
        ...(b.name ? { name: b.name.trim() } : {}),
        ...(b.active !== undefined ? { active: b.active } : {}),
        ...(rec !== undefined ? { every_months: rec?.everyMonths ?? null, day: rec?.day ?? null, next_on: rec ? (pending ?? firstDue(today, rec, book.calendar)) : null } : {}),
        updated_by: toBin(r.me), version: eb('version', '+', 1) })).where('id', '=', t.id).execute();
      await this.audit.record(trx, ctx, { action: 'finance.template.changed', objectModule: 'finance', objectType: 'voucher-template', objectId: id, changes: { name: b.name, active: b.active, recurrence: rec } });
    });
  }
}
