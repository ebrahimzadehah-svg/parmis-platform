import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ProblemException } from '../../../kernel/problem';
import { ZodPipe } from '../../../kernel/validation';
import { PayDecreeService, type DecreeBody } from '../application/pay-decree.service';
import { PayRunService } from '../application/pay-run.service';
import { PaySettlementService, type SettlementBody } from '../application/pay-settlement.service';

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const period = z.string().regex(/^P\d{4}-\d{2}$/);
const rial = z.string().regex(/^\d{1,15}$/);
const amount = z.string().regex(/^\d{1,15}(\.\d{1,2})?$/);
const reason = z.string().trim().min(5).max(500);
const l3 = z.strictObject({ fa: z.string().trim().min(1).max(120), en: z.string().trim().min(1).max(120), fr: z.string().trim().min(1).max(120) });
const terms = {
  dailyWage: rial, seniorityDaily: rial, housing: rial.nullable(), food: rial.nullable(), marriage: rial.nullable(), married: z.boolean(), children: z.number().int().min(0).max(20),
};
const decreeBody = z.strictObject({
  employeeId: uuid, legalEntityId: uuid, validFrom: day, validTo: day.nullable().optional(), contractType: z.enum(['permanent', 'fixed-term', 'project', 'part-time', 'daily', 'hourly']),
  ...terms, hardWork: z.boolean(), shift: z.enum(['none', 'two', 'three', 'night']), taxReduction: z.enum(['none', 'less-developed']),
  items: z.array(z.strictObject({ code: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), amount: rial, basis: z.enum(['monthly', 'daily']) })).max(20),
  agreedNet: rial.nullable().optional(), residual: z.enum(['wage', 'item']).nullable().optional(),
  insuranceNo: z.string().trim().regex(/^\d{0,20}$/).nullable().optional(), nationalId: z.string().trim().regex(/^(\d{10})?$/).nullable().optional(),
  workshopCode: z.string().trim().max(20).nullable().optional(), contractRef: z.string().trim().max(60).nullable().optional(), note: z.string().trim().max(500).nullable().optional(),
});
const settlementBody = z.strictObject({
  employeeId: uuid, legalEntityId: uuid, endDate: day, reason: z.enum(['resignation', 'end-of-contract', 'dismissal', 'retirement', 'other']), leaveDays: z.number().min(0).max(400),
  deductions: z.array(z.strictObject({ label: z.string().trim().min(2).max(120), amount: rial })).max(10),
});

/* Iranian payroll (ADR-097): decrees, runs, payslips, lists and settlements; the services check every right, the
   separation of duties and the legal entity */
@Controller('v1/hr/payroll')
export class PayrollController {
  constructor(@Inject(PayDecreeService) private readonly decrees: PayDecreeService, @Inject(PayRunService) private readonly runs: PayRunService, @Inject(PaySettlementService) private readonly settlements: PaySettlementService) {}

  @Get('entities') @Authenticated()
  entities(@Ctx() ctx: RequestContext) { return this.decrees.entities(ctx); }
  @Get('rules') @Authenticated()
  rules(@Ctx() ctx: RequestContext) { return this.decrees.rulesView(ctx); }
  /* F-077: whether approved penalties are deducted (Labour Code art. 45: off unless the company turns it on) */
  @Post('settings') @Authenticated() @HttpCode(204)
  async settings(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ penaltyDeduct: z.boolean() }))) b: { penaltyDeduct: boolean }) { await this.decrees.saveSettings(ctx, b); }
  @Post('rules/override') @Authenticated() @HttpCode(204)
  async override(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ key: z.string().max(80), value: z.string().regex(/^\d+(\.\d+)?(\/\d+)?$/).max(40), validFrom: day, reason }))) b: { key: string; value: string; validFrom: string; reason: string }) { await this.decrees.setOverride(ctx, b); }
  @Post('elements') @Authenticated() @HttpCode(204)
  async element(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ code: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), label: l3, kind: z.enum(['earning', 'deduction']), insurable: z.boolean(), taxable: z.boolean(), role: z.enum(['payroll-other', 'payroll-deduction', 'payroll-overtime', 'payroll-shift']), active: z.boolean() }))) b: never) { await this.decrees.saveElement(ctx, b); }

  @Get('decrees') @Authenticated()
  decreeList(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ legalEntityId: uuid, employeeId: uuid.optional() }))) q: { legalEntityId: string; employeeId?: string }) { return this.decrees.list(ctx, q.legalEntityId, q.employeeId); }
  @Post('decrees') @Authenticated()
  decreeCreate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(decreeBody)) b: DecreeBody) { return this.decrees.create(ctx, b); }
  /* UP-04: the legal floor of a decree being typed */
  @Post('decrees/check') @Authenticated() @HttpCode(200)
  decreeCheck(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ validFrom: day, validTo: day.nullable().optional(), ...terms }))) b: never) { return this.decrees.checkDraft(ctx, b); }
  /* F-075: the decree from an agreed net (a proposal; saved as a draft and issued by a second person) */
  @Post('decrees/solve') @Authenticated() @HttpCode(200)
  decreeSolve(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ legalEntityId: uuid, validFrom: day, agreedNet: rial, residual: z.enum(['wage', 'item']), itemCode: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/).nullable().optional(),
    dailyWage: rial.nullable().optional(), seniorityDaily: rial, housing: rial.nullable(), food: rial.nullable(), marriage: rial.nullable(), married: z.boolean(), children: z.number().int().min(0).max(20),
    hardWork: z.boolean(), shift: z.enum(['none', 'two', 'three', 'night']), taxReduction: z.enum(['none', 'less-developed']),
    items: z.array(z.strictObject({ code: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), amount: rial, basis: z.enum(['monthly', 'daily']) })).max(20) }))) b: never) { return this.decrees.solve(ctx, b); }
  @Post('decrees/:id/issue') @Authenticated() @HttpCode(204)
  async decreeIssue(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { await this.decrees.issue(ctx, id); }
  @Post('decrees/:id/cancel') @Authenticated() @HttpCode(204)
  async decreeCancel(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason }))) b: { reason: string }) { await this.decrees.cancel(ctx, id, b.reason); }

  @Get('runs') @Authenticated()
  runList(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ legalEntityId: uuid }))) q: { legalEntityId: string }) { return this.runs.list(ctx, q.legalEntityId); }
  @Post('runs/calculate') @Authenticated()
  calculate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ legalEntityId: uuid, period, kind: z.enum(['monthly', 'eidi']).default('monthly') }))) b: { legalEntityId: string; period: string; kind: 'monthly' | 'eidi' }) { return this.runs.calculate(ctx, b); }
  @Post('inputs') @Authenticated() @HttpCode(204)
  async input(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ legalEntityId: uuid, period, employeeId: uuid, code: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/), amount, reason }))) b: never) { await this.runs.saveInput(ctx, b); }
  @Get('runs/:id') @Authenticated()
  run(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.runs.get(ctx, id); }
  @Post('runs/:id/:step') @Authenticated() @HttpCode(204)
  async step(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Param('step', new ZodPipe(z.enum(['submit', 'approve', 'return', 'post']))) step: 'submit' | 'approve' | 'return' | 'post', @Body(new ZodPipe(z.strictObject({ reason: reason.optional() }))) b: { reason?: string }) {
    if (step === 'return' && !b.reason) throw new ProblemException(400, 'validation', 'A reason', {}, [{ path: 'reason', message: 'required' }]);
    await this.runs.step(ctx, id, step, b.reason);
  }
  @Post('checks/:id/accept') @Authenticated() @HttpCode(204)
  async accept(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason }))) b: { reason: string }) { await this.runs.acceptCheck(ctx, id, b.reason); }
  @Get('runs/:id/sso-list') @Authenticated() @Header('content-type', 'text/csv; charset=utf-8')
  sso(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ part: z.enum(['workshop', 'workers']).default('workers') }))) q: { part: 'workshop' | 'workers' }) { return this.runs.ssoList(ctx, id, q.part); }
  @Get('runs/:id/tax-list') @Authenticated() @Header('content-type', 'text/csv; charset=utf-8')
  tax(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.runs.taxList(ctx, id); }
  @Get('slips/mine') @Authenticated()
  mine(@Ctx() ctx: RequestContext) { return this.runs.mine(ctx); }
  @Get('slips/:id') @Authenticated()
  slip(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.runs.slip(ctx, id); }
  @Get('access-log') @Authenticated()
  access(@Ctx() ctx: RequestContext) { return this.runs.accessLog(ctx); }

  @Get('settlements') @Authenticated()
  settlementList(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ legalEntityId: uuid }))) q: { legalEntityId: string }) { return this.settlements.list(ctx, q.legalEntityId); }
  @Post('settlements/preview') @Authenticated() @HttpCode(200)
  settlementPreview(@Ctx() ctx: RequestContext, @Body(new ZodPipe(settlementBody)) b: SettlementBody) { return this.settlements.preview(ctx, b); }
  @Post('settlements') @Authenticated()
  settlementCreate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(settlementBody)) b: SettlementBody) { return this.settlements.create(ctx, b); }
  @Get('settlements/:id') @Authenticated()
  settlement(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.settlements.get(ctx, id); }
  @Post('settlements/:id/approve') @Authenticated() @HttpCode(204)
  async settlementApprove(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { await this.settlements.approve(ctx, id); }
  @Post('settlements/:id/post') @Authenticated() @HttpCode(204)
  async settlementPost(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { await this.settlements.post(ctx, id); }
  @Post('settlements/:id/cancel') @Authenticated() @HttpCode(204)
  async settlementCancel(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason }))) b: { reason: string }) { await this.settlements.cancel(ctx, id, b.reason); }
}
