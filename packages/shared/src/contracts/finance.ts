/* Finance contracts, step F-1 (ADR-050; FINANCE_DESIGN.md) */
import { z } from 'zod';

/* A-18: a real calendar day (no 2026-02-30 nor month 13), refused with a 400 rather than a database error */
const realDay = (x: string) => { const d = new Date(`${x}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x; };
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(realDay, 'not a calendar day');
const text = (n: number) => z.string().trim().max(n).nullable().optional();
const amount = z.string().regex(/^\d{1,20}(\.\d{1,4})?$/);
const code = z.string().regex(/^\d{1,20}$/);
const detailCode = z.string().trim().regex(/^[A-Za-z0-9._-]{1,20}$/);

export const financeSetupBody = z.strictObject({
  standard: z.enum(['ir', 'fr']), calendar: z.enum(['persian', 'gregorian']), currency: z.string().regex(/^[A-Z]{3}$/), decimals: z.number().int().min(0).max(4),
  firstYear: z.number().int().min(1300).max(2200), template: z.enum(['standard', 'empty']),
}).refine((b) => (b.calendar === 'persian' ? b.firstYear <= 1500 : b.firstYear >= 1900), { message: 'The first year is not a year of this calendar', path: ['firstYear'] }); /* A-18 */
export const accountBody = z.strictObject({
  code, name: z.string().trim().min(2).max(300), nature: z.enum(['debit', 'credit', 'either']).optional(), active: z.boolean().optional(),
  details: z.array(z.enum(['required', 'optional', 'none'])).length(4).optional(), currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
});
export const detailBody = z.strictObject({ code: detailCode, name: z.string().trim().min(2).max(300), type: z.enum(['party', 'bank', 'project', 'unit', 'cost-center', 'employee', 'asset', 'other']), nationalId: text(40), active: z.boolean().optional() });
const line = z.strictObject({
  account: code, details: z.array(detailCode.nullable()).max(4).optional(), debit: amount, credit: amount,
  currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(), fxAmount: amount.nullable().optional(), rate: z.string().regex(/^\d{1,14}(\.\d{1,10})?$/).nullable().optional(), description: text(500),
  followNo: text(40), followDate: date.nullable().optional(),
});
export const openingBody = z.strictObject({ lines: z.array(line).min(2).max(5000) });
export const voucherBody = z.strictObject({ date, description: text(1000), reference: text(120), lines: z.array(line).min(1).max(500), state: z.enum(['note', 'draft']).optional(), expectedVersion: z.number().int().optional(), templateId: z.string().uuid().nullable().optional() });
export const voucherStepBody = z.strictObject({ step: z.enum(['draft', 'check', 'uncheck', 'post', 'reverse', 'void']), note: text(1000), expectedVersion: z.number().int() });
const recurrence = z.strictObject({ everyMonths: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) }).nullable();
export const templateBody = z.strictObject({ name: z.string().trim().min(2).max(200), fromVoucher: z.string().uuid(), recurrence: recurrence.optional() });
export const templateUpdateBody = z.strictObject({ name: z.string().trim().min(2).max(200).optional(), recurrence: recurrence.optional(), active: z.boolean().optional() });
export const postBatchBody = z.strictObject({ to: date });
export const voucherFilesBody = z.strictObject({ fileIds: z.array(z.string().uuid()).max(20) });
export const periodBody = z.strictObject({ close: z.boolean(), reason: text(1000) });
export const vouchersQuery = z.strictObject({ from: date.optional(), to: date.optional(), state: z.enum(['note', 'draft', 'checked', 'posted', 'void']).optional(), q: z.string().max(100).optional() });
export const trialQuery = z.strictObject({ from: date, to: date, level: z.coerce.number().int().min(1).max(3).optional(), detail: z.coerce.number().int().min(1).max(4).optional() });
export const ledgerQuery = z.strictObject({ account: code, from: date, to: date, detail: detailCode.optional(), follow: z.string().trim().min(1).max(40).optional() });
export type OpeningBody = z.infer<typeof openingBody>;
export type TemplateBody = z.infer<typeof templateBody>;
export type TemplateUpdateBody = z.infer<typeof templateUpdateBody>;
export type PostBatchBody = z.infer<typeof postBatchBody>;
export type VoucherFilesBody = z.infer<typeof voucherFilesBody>;
export type FinanceSetupBody = z.infer<typeof financeSetupBody>;
export type AccountBody = z.infer<typeof accountBody>;
export type DetailBody = z.infer<typeof detailBody>;
export type VoucherBody = z.infer<typeof voucherBody>;
export type VoucherStepBody = z.infer<typeof voucherStepBody>;
