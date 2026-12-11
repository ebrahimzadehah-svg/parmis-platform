import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { TreasuryService } from '../application/treasury.service';
import { BankReconciliationService } from '../application/bank-reconciliation.service';
import { GuaranteeService } from '../application/guarantee.service';
import { PosService } from '../application/pos.service';
import { NettingService } from '../application/netting.service';
import { LoanService } from '../application/loan.service';
import { ForecastService } from '../application/forecast.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const code = z.string().trim().regex(/^\d{2,20}$/);
const amount = z.string().regex(/^\d{1,20}(\.\d{1,4})?$/);
const dets = z.array(z.string().trim().max(20).nullable()).max(4).optional();
const accountBody = z.strictObject({ code: z.string().trim().min(1).max(20), name: z.string().trim().min(1).max(200), kind: z.enum(['bank', 'cash', 'petty']), custodianUserId: uuid.nullable().optional(), ceiling: z.string().regex(/^\d{1,20}(\.\d{1,4})?$/).nullable().optional(), ledgerAccount: code, bankName: z.string().trim().max(120).nullable().optional(), accountNo: z.string().trim().max(60).nullable().optional(), iban: z.string().trim().max(40).nullable().optional(), active: z.boolean().optional() });
const settingsBody = z.strictObject({ receivable: code, inCollection: code, payable: code });
const txnBody = z.strictObject({ kind: z.enum(['receipt', 'payment', 'transfer']), date, treasuryId: uuid, toTreasuryId: uuid.nullable().optional(), counterAccount: code.nullable().optional(), counterDetails: dets, amount, method: z.enum(['cash', 'transfer', 'card', 'other']), reference: z.string().trim().max(120).nullable().optional(), description: z.string().trim().max(500).nullable().optional(), posTerminalId: uuid.nullable().optional() });
/* F-9a: the Sayad identifier and the other fields printed on a cheque */
const chequeFields = { sayadId: z.string().trim().max(40).nullable().optional(), series: z.string().trim().max(20).nullable().optional(), branch: z.string().trim().max(120).nullable().optional(), accountNo: z.string().trim().max(60).nullable().optional(), drawer: z.string().trim().max(200).nullable().optional() };
const chequeBody = z.strictObject({ ...chequeFields, direction: z.enum(['received', 'issued']), number: z.string().trim().min(1).max(40), bankName: z.string().trim().max(120).nullable(), dueDate: date, date, amount, partyAccount: code, partyDetails: dets, treasuryId: uuid.nullable().optional(), description: z.string().trim().max(500).nullable().optional() });
/* F-9j (TR-14): a cheque leaf layout, millimetres */
const mmField = z.strictObject({ top: z.number().min(0).max(250), start: z.number().min(0).max(250), width: z.number().min(1).max(250) }).nullable();
const layoutBody = z.strictObject({ width: z.number(), height: z.number(), fields: z.strictObject({ date: mmField, amount: mmField, words: mmField, payee: mmField, sayad: mmField, note: mmField }) });
/* F-9h (TR-06, TR-10) */
const seriesBody = z.strictObject({ plan: z.strictObject({ firstNumber: z.string().trim().regex(/^\d{1,20}$/), count: z.number().int().min(1).max(120), firstDue: date, everyMonths: z.number().int().min(0).max(24), amount: amount.nullable().optional(), total: amount.nullable().optional() }),
  direction: z.enum(['received', 'issued']), bankName: z.string().trim().max(120).nullable(), date, partyAccount: code, partyDetails: dets, treasuryId: uuid.nullable().optional(), description: z.string().trim().max(500).nullable().optional() });
const batchStepBody = z.strictObject({ items: z.array(z.strictObject({ id: uuid, expectedVersion: z.number().int() })).min(1).max(200), step: z.enum(['deposit', 'clear', 'bounce']), date, treasuryId: uuid.nullable().optional(), note: z.string().trim().max(500).nullable().optional() });
const replaceBody = z.strictObject({ ...chequeFields, number: z.string().trim().min(1).max(40), bankName: z.string().trim().max(120).nullable().optional(), dueDate: date, date, amount, note: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int() });
const bookBody = z.strictObject({ treasuryId: uuid, series: z.string().trim().max(20).nullable().optional(), firstNo: z.string().regex(/^\d{1,15}$/), leaves: z.number().int().min(1).max(500), sayad: z.boolean(), receivedOn: date.nullable().optional(), note: z.string().trim().max(300).nullable().optional() });
const spoilBody = z.strictObject({ number: z.string().regex(/^\d{1,15}$/), reason: z.string().trim().min(2).max(300), date });
/* F-9b: guarantees given and received */
const gPurpose = z.enum(['bid', 'performance', 'advance', 'retention', 'orders', 'customs', 'facility', 'employee', 'other']);
const guaranteeBody = z.strictObject({ direction: z.enum(['given', 'received']), kind: z.enum(['bank-guarantee', 'cheque', 'promissory-note']), purpose: gPurpose, number: z.string().trim().min(1).max(60), issuer: z.string().trim().max(200).nullable().optional(), treasuryId: uuid.nullable().optional(), partyAccount: code, partyDetails: dets, projectId: uuid.nullable().optional(), amount, issuedOn: date, expiresOn: date.nullable().optional(), collateral: amount.nullable().optional(), fee: amount.nullable().optional(), description: z.string().trim().max(500).nullable().optional() });
const guaranteeStepBody = z.strictObject({ step: z.enum(['extend', 'reduce', 'release', 'forfeit', 'demand', 'settle']), date, amount: amount.nullable().optional(), collateralUsed: amount.nullable().optional(), claimWithdrawn: z.boolean().optional(), expiresOn: date.nullable().optional(), resultAccount: code.nullable().optional(), resultDetails: dets, treasuryId: uuid.nullable().optional(), note: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int() });
/* F-9c: card terminals and party netting */
const rate = z.string().regex(/^\d{1,3}(\.\d{1,4})?$/);
const posBody = z.strictObject({ code: z.string().trim().min(1).max(20), name: z.string().trim().min(1).max(200), terminalNo: z.string().trim().max(40).nullable().optional(), acquirer: z.string().trim().max(120).nullable().optional(), treasuryId: uuid, clearingAccount: code.nullable().optional(), feeAccount: code.nullable().optional(), feeRate: rate.nullable().optional(), feeCap: amount.nullable().optional(), active: z.boolean().optional(), expectedVersion: z.number().int().optional() });
const posSettleBody = z.strictObject({ date, receiptIds: z.array(uuid).min(1).max(2000), fee: amount.nullable().optional(), reference: z.string().trim().max(60).nullable().optional(), cutoff: date.nullable().optional() });
const posReverseBody = z.strictObject({ date, reason: z.string().trim().min(3).max(500) });
const part = z.strictObject({ invoiceId: uuid, amount });
const nettingBody = z.strictObject({ partyCode: z.string().trim().min(1).max(20), date, amount, receivableAccount: code, payableAccount: code, sales: z.array(part).max(200), purchases: z.array(part).max(200), note: z.string().trim().max(500).nullable().optional() });
/* F-9d: loans and instalments */
const loanBody = z.strictObject({ direction: z.enum(['borrowed', 'lent']), kind: z.enum(['bank', 'employee', 'sales', 'other']), number: z.string().trim().min(1).max(60), lender: z.string().trim().max(200).nullable().optional(), partyCode: z.string().trim().max(20).nullable().optional(), treasuryId: uuid, principal: amount, ratePct: rate, method: z.enum(['annuity', 'equal-principal', 'flat']), count: z.number().int().min(1).max(600), everyMonths: z.number().int().min(1).max(12), startOn: date, firstDue: date, principalAccount: code.nullable().optional(), interestAccount: code.nullable().optional(), penaltyAccount: code.nullable().optional(), disbursed: z.boolean(), description: z.string().trim().max(500).nullable().optional() });
const loanPayBody = z.strictObject({ date, interest: amount.nullable().optional(), penalty: amount.nullable().optional(), treasuryId: uuid.nullable().optional(), expectedVersion: z.number().int() });
const stepBody = z.strictObject({ ownership: z.enum(['confirmed', 'pending', 'not-applicable']).nullable().optional(), step: z.enum(['deposit', 'clear', 'bounce', 'return', 'endorse', 'cancel', 'unendorse']), date, treasuryId: uuid.nullable().optional(), endorseeAccount: code.nullable().optional(), endorseeDetails: dets, note: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int() });

const col = z.number().int().min(1).max(50);
const stMapping = z.strictObject({ delimiter: z.enum([',', ';', '\t']), header: z.boolean(), dateColumn: col, dateFormat: z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY/MM/DD', 'DD.MM.YYYY']), amountColumn: col.nullable(), inColumn: col.nullable(), outColumn: col.nullable(), descriptionColumn: col.nullable(), referenceColumn: col.nullable(), decimalComma: z.boolean() })
  .refine((m) => !!m.amountColumn || (!!m.inColumn && !!m.outColumn), { message: 'An amount column, or both in and out columns' });
const stBody = z.strictObject({ fileName: z.string().min(1).max(200), text: z.string().min(1).max(1_000_000), mapping: stMapping });
const signed = z.string().regex(/^-?\d{1,20}(\.\d{1,4})?$/);

/* Treasury, step F-2a (ADR-064): the service checks the rights at the legal entity */
@Controller('v1/finance')
export class TreasuryController {
  constructor(@Inject(TreasuryService) private readonly treasury: TreasuryService, @Inject(BankReconciliationService) private readonly rec: BankReconciliationService, @Inject(GuaranteeService) private readonly guarantees: GuaranteeService, @Inject(PosService) private readonly pos: PosService, @Inject(NettingService) private readonly netting: NettingService, @Inject(LoanService) private readonly loans: LoanService, @Inject(ForecastService) private readonly forecast: ForecastService) {}

  @Get('entities/:le/treasury') @Authenticated()
  overview(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.treasury.overview(ctx, le); }

  @Post('entities/:le/treasury/accounts') @Authenticated() @HttpCode(200)
  saveAccount(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(accountBody)) b: z.infer<typeof accountBody>) { return this.treasury.saveAccount(ctx, le, b); }

  @Put('entities/:le/treasury/settings') @Authenticated() @HttpCode(204)
  async settings(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(settingsBody)) b: z.infer<typeof settingsBody>) { await this.treasury.saveSettings(ctx, le, b); }

  @Get('entities/:le/treasury/txns') @Authenticated()
  txns(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ from: date.optional(), to: date.optional() }))) q: { from?: string; to?: string }) { return this.treasury.txns(ctx, le, q); }

  @Post('entities/:le/treasury/txns') @Authenticated()
  record(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(txnBody)) b: z.infer<typeof txnBody>) { return this.treasury.record(ctx, le, b); }

  @Get('entities/:le/cheques') @Authenticated()
  cheques(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ direction: z.enum(['received', 'issued']).optional(), state: z.string().max(20).optional(), dueTo: date.optional() }))) q: { direction?: 'received' | 'issued'; state?: string; dueTo?: string }) { return this.treasury.cheques(ctx, le, q); }

  @Post('entities/:le/cheques') @Authenticated()
  addCheque(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(chequeBody)) b: z.infer<typeof chequeBody>) { return this.treasury.addCheque(ctx, le, b); }
  /* F-9l (AU-11) */
  @Post('cheques/:id/printed') @Authenticated() @HttpCode(200)
  chequePrinted(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ payee: z.string().trim().min(2).max(200), reason: z.string().trim().max(500).nullable().optional() }))) b: { payee: string; reason?: string | null }) { return this.treasury.recordPrint(ctx, id, b); }
  /* F-9j (TR-14) */
  @Put('entities/:le/treasury/:id/cheque-layout') @Authenticated() @HttpCode(204)
  async chequeLayout(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ layout: layoutBody.nullable() }))) b: { layout: z.infer<typeof layoutBody> | null }) { await this.treasury.setChequeLayout(ctx, le, id, b.layout); }
  /* F-9h */
  @Post('entities/:le/cheques/series') @Authenticated()
  addSeries(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(seriesBody)) b: z.infer<typeof seriesBody>) { return this.treasury.addSeries(ctx, le, b); }
  @Post('entities/:le/cheques/batch-step') @Authenticated() @HttpCode(200)
  batchStep(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(batchStepBody)) b: z.infer<typeof batchStepBody>) { return this.treasury.batchStep(ctx, le, b); }

  @Post('cheques/:id/replace') @Authenticated() @HttpCode(200)
  replace(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(replaceBody)) b: z.infer<typeof replaceBody>) { return this.treasury.replaceCheque(ctx, id, b); }

  @Get('entities/:le/guarantees') @Authenticated()
  guaranteeList(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ direction: z.enum(['given', 'received']).optional(), state: z.string().max(20).optional() }))) q: { direction?: 'given' | 'received'; state?: string }) { return this.guarantees.list(ctx, le, q); }

  @Post('entities/:le/guarantees') @Authenticated()
  guaranteeAdd(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(guaranteeBody)) b: z.infer<typeof guaranteeBody>) { return this.guarantees.create(ctx, le, b); }

  @Get('entities/:le/pos-terminals') @Authenticated()
  posList(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.pos.list(ctx, le); }

  @Post('entities/:le/pos-terminals') @Authenticated()
  posAdd(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(posBody)) b: z.infer<typeof posBody>) { return this.pos.save(ctx, le, null, b); }

  @Put('entities/:le/pos-terminals/:id') @Authenticated()
  posSet(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(posBody)) b: z.infer<typeof posBody>) { return this.pos.save(ctx, le, id, b); }

  @Post('pos-terminals/:id/settle') @Authenticated() @HttpCode(200)
  posSettle(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(posSettleBody)) b: z.infer<typeof posSettleBody>) { return this.pos.settle(ctx, id, b); }
  /* F-9f */
  @Get('pos-terminals/:id/settlements') @Authenticated()
  posSettlements(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ offset: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(200).default(50) }))) q: { offset: number; limit: number }) { return this.pos.settlements(ctx, id, q.offset, q.limit); }
  @Post('pos-settlements/:id/reverse') @Authenticated() @HttpCode(200)
  posReverse(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(posReverseBody)) b: z.infer<typeof posReverseBody>) { return this.pos.reverse(ctx, id, b); }

  @Get('entities/:le/netting') @Authenticated()
  nettingPosition(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ party: z.string().trim().min(1).max(20), receivable: code.optional(), payable: code.optional() }))) q: { party: string; receivable?: string; payable?: string }) { return this.netting.position(ctx, le, q); }

  @Post('entities/:le/netting') @Authenticated()
  nettingAdd(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(nettingBody)) b: z.infer<typeof nettingBody>) { return this.netting.create(ctx, le, b); }

  @Get('entities/:le/loans') @Authenticated()
  loanList(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ direction: z.enum(['borrowed', 'lent']).optional() }))) q: { direction?: 'borrowed' | 'lent' }) { return this.loans.list(ctx, le, q); }

  @Post('entities/:le/loans') @Authenticated()
  loanAdd(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(loanBody)) b: z.infer<typeof loanBody>) { return this.loans.create(ctx, le, b); }

  @Post('loans/:id/pay') @Authenticated() @HttpCode(200)
  loanPay(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(loanPayBody)) b: z.infer<typeof loanPayBody>) { return this.loans.pay(ctx, id, b); }

  @Post('loans/:id/settle') @Authenticated() @HttpCode(200)
  loanSettle(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(loanPayBody)) b: z.infer<typeof loanPayBody>) { return this.loans.pay(ctx, id, b, true); }

  @Get('entities/:le/cash-forecast') @Authenticated()
  cashForecast(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Query(new ZodPipe(z.strictObject({ to: date.optional() }))) q: { to?: string }) { return this.forecast.events(ctx, le, q); }

  @Post('guarantees/:id/step') @Authenticated() @HttpCode(200)
  guaranteeStep(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(guaranteeStepBody)) b: z.infer<typeof guaranteeStepBody>) { return this.guarantees.step(ctx, id, b); }

  @Get('entities/:le/cheque-books') @Authenticated()
  books(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.treasury.books(ctx, le); }

  @Post('entities/:le/cheque-books') @Authenticated()
  addBook(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(bookBody)) b: z.infer<typeof bookBody>) { return this.treasury.addBook(ctx, le, b); }

  @Post('cheque-books/:id/state') @Authenticated() @HttpCode(204)
  async bookState(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ state: z.enum(['active', 'closed']) }))) b: { state: 'active' | 'closed' }) { await this.treasury.setBook(ctx, id, b.state); }

  @Post('cheque-books/:id/spoil') @Authenticated() @HttpCode(204)
  async spoil(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(spoilBody)) b: z.infer<typeof spoilBody>) { await this.treasury.spoilLeaf(ctx, id, b); }

  @Post('cheques/:id/step') @Authenticated() @HttpCode(200)
  step(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(stepBody)) b: z.infer<typeof stepBody>) { return this.treasury.chequeStep(ctx, id, b); }

  /* ---------- bank reconciliation (ADR-065) ---------- */
  @Post('entities/:le/banks/:bank/statement/preview') @Authenticated() @HttpCode(200)
  stPreview(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Body(new ZodPipe(stBody)) b: z.infer<typeof stBody>) { return this.rec.preview(ctx, le, bank, b.text, b.mapping); }

  @Post('entities/:le/banks/:bank/statement') @Authenticated()
  stImport(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Body(new ZodPipe(stBody)) b: z.infer<typeof stBody>) { return this.rec.import(ctx, le, bank, b.fileName, b.text, b.mapping); }

  @Get('entities/:le/banks/:bank/reconciliation') @Authenticated()
  reconciliation(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Query(new ZodPipe(z.strictObject({ at: date, statementBalance: signed.optional() }))) q: { at: string; statementBalance?: string }) { return this.rec.reconciliation(ctx, le, bank, q.at, q.statementBalance ?? null); }

  @Post('entities/:le/banks/:bank/auto-match') @Authenticated() @HttpCode(200)
  autoMatch(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string) { return this.rec.autoMatchNow(ctx, le, bank); }

  @Post('entities/:le/banks/:bank/match') @Authenticated() @HttpCode(204)
  async match(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Body(new ZodPipe(z.strictObject({ statementLineId: uuid, voucherLineId: uuid }))) b: { statementLineId: string; voucherLineId: string }) { await this.rec.match(ctx, le, bank, b.statementLineId, b.voucherLineId); }

  @Post('entities/:le/banks/:bank/unmatch') @Authenticated() @HttpCode(204)
  async unmatch(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Body(new ZodPipe(z.strictObject({ statementLineId: uuid }))) b: { statementLineId: string }) { await this.rec.unmatch(ctx, le, bank, b.statementLineId); }
  /* F-9i (TR-15) */
  @Post('entities/:le/banks/:bank/match-group') @Authenticated()
  matchGroup(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Body(new ZodPipe(z.strictObject({ statementLineIds: z.array(uuid).min(1).max(200), voucherLineIds: z.array(uuid).min(1).max(200), note: z.string().trim().max(500).nullable().optional() }))) b: { statementLineIds: string[]; voucherLineIds: string[]; note?: string | null }) { return this.rec.matchGroup(ctx, le, bank, b); }
  @Post('entities/:le/banks/:bank/unmatch-group') @Authenticated() @HttpCode(204)
  async unmatchGroup(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Body(new ZodPipe(z.strictObject({ groupId: uuid }))) b: { groupId: string }) { await this.rec.unmatchGroup(ctx, le, bank, b.groupId); }
  @Post('entities/:le/banks/:bank/statement-lines/:line/book') @Authenticated()
  bookLine(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Param('bank', new ZodPipe(uuid)) bank: string, @Param('line', new ZodPipe(uuid)) line: string, @Body(new ZodPipe(z.strictObject({ account: code, details: dets, description: z.string().trim().max(500).nullable().optional() }))) b: { account: string; details?: (string | null)[]; description?: string | null }) { return this.rec.bookLine(ctx, le, bank, line, b); }
}
