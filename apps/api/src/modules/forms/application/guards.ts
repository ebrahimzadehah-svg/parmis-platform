/* Checks before a form is sent (ADR-057): a module that owns what a form leads to registers a check here (the leave
   register refuses a leave beyond the balance when the company's rule says so). The dependency goes from that module to
   forms, never the other way. A check throws a problem to refuse; it never changes the form. */
import { Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import type { RequestContext } from '@pax/shared';

export type FormGuard = (db: Kysely<any>, ctx: RequestContext, values: Record<string, unknown>) => Promise<void>;

@Injectable()
export class FormGuards {
  private readonly byForm = new Map<string, FormGuard[]>();
  register(formKey: string, g: FormGuard): void { this.byForm.set(formKey, [...(this.byForm.get(formKey) ?? []), g]); }
  async check(db: Kysely<any>, ctx: RequestContext, formKey: string, values: Record<string, unknown>): Promise<void> {
    for (const g of this.byForm.get(formKey) ?? []) await g(db, ctx, values);
  }
}
