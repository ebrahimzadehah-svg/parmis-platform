import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { TreasuryService } from '../application/treasury.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const code = z.string().trim().regex(/^\d{2,20}$/);
const amount = z.string().regex(/^\d{1,20}(\.\d{1,4})?$/);
const dets = z.array(z.string().trim().max(20).nullable()).max(4).optional();
const accountBody = z.strictObject({ code: z.string().trim().min(1).max(20), name: z.string().trim().min(1).max(200), kind: z.enum(['bank', 'cash']), ledgerAccount: code, bankName: z.string().trim().max(120).nullable().optional(), accountNo: z.string().trim().max(60).nullable().optional(), iban: z.string().trim().max(40).nullable().optional(), active: z.boolean().optional() });
const settingsBody = z.strictObject({ receivable: code, inCollection: code, payable: code });
const txnBody = z.strictObject({ kind: z.enum(['receipt', 'payment', 'transfer']), date, treasuryId: uuid, toTreasuryId: uuid.nullable().optional(), counterAccount: code.nullable().optional(), counterDetails: dets, amount, method: z.enum(['cash', 'transfer', 'card', 'other']), reference: z.string().trim().max(120).nullable().optional(), description: z.string().trim().max(500).nullable().optional() });
const chequeBody = z.strictObject({ direction: z.enum(['received', 'issued']), number: z.string().trim().min(1).max(40), bankName: z.string().trim().max(120).nullable(), dueDate: date, date, amount, partyAccount: code, partyDetails: dets, treasuryId: uuid.nullable().optional(), description: z.string().trim().max(500).nullable().optional() });
const stepBody = z.strictObject({ step: z.enum(['deposit', 'clear', 'bounce', 'return', 'endorse', 'cancel']), date, treasuryId: uuid.nullable().optional(), endorseeAccount: code.nullable().optional(), endorseeDetails: dets, note: z.string().trim().max(500).nullable().optional(), expectedVersion: z.number().int() });

/* Treasury, step F-2a (ADR-064): the service checks the rights at the legal entity */
@Controller('v1/finance')
export class TreasuryController {
  constructor(@Inject(TreasuryService) private readonly treasury: TreasuryService) {}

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

  @Post('cheques/:id/step') @Authenticated() @HttpCode(200)
  step(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(stepBody)) b: z.infer<typeof stepBody>) { return this.treasury.chequeStep(ctx, id, b); }
}
