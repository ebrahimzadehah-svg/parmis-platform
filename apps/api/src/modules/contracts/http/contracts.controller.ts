import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ContractsService } from '../application/contracts.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const dec = z.string().regex(/^\d{1,20}(\.\d{1,6})?$/);
const signed = z.string().regex(/^-?\d{1,20}(\.\d{1,4})?$/);
const code = z.string().trim().min(1).max(40);
const version = z.number().int();
const contractFields = {
  projectId: uuid.nullable().optional(), kind: z.enum(['unit-price', 'lump-sum', 'price-list', 'cost-plus']), code, title: z.string().trim().min(1).max(300), partyCode: code,
  partyName: z.string().trim().max(200).nullable().optional(), currency: z.string().regex(/^[A-Z]{3}$/), initialAmount: dec, startsOn: date.nullable().optional(), endsOn: date.nullable().optional(),
  allowancePct: dec.optional(), note: z.string().trim().max(4000).nullable().optional(),
};
const createBody = z.strictObject({ legalEntityId: uuid, direction: z.enum(['client', 'subcontract']), ...contractFields });
const updateBody = z.strictObject({ ...contractFields, expectedVersion: version });
const item = z.strictObject({ code, description: z.string().trim().min(1).max(500), unit: z.string().trim().min(1).max(20), quantity: dec, unitPrice: dec, lumpSum: z.boolean().optional(), payRule: z.enum(['unit-complete', 'staged', 'measured', 'measured-accepted']).nullable().optional() });
const itemsBody = z.strictObject({ items: z.array(item).max(5000), expectedVersion: version });
/* F-11b-0: a line's link to the work measured by place it bills from */
const linksBody = z.strictObject({ links: z.array(z.strictObject({ itemCode: code, workItemId: uuid, componentIds: z.array(uuid).max(50).nullable().optional(), placeIds: z.array(uuid).max(20000).nullable().optional(), factor: dec.optional(), shares: z.record(z.string().max(40), z.number().min(0).max(1)).nullable().optional() })).max(5000), expectedVersion: version });
const asOfQuery = z.strictObject({ asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const rulesBody = z.strictObject({ rules: z.array(z.strictObject({ code: z.string().trim().min(1).max(20), kind: z.enum(['retention', 'insurance', 'advance', 'wht', 'vat', 'other']), ratePct: dec, cap: dec.nullable().optional() })).max(30), expectedVersion: version });
const signBody = z.strictObject({ signedOn: date, expectedVersion: version });
const revisionBody = z.strictObject({ kind: z.enum(['amendment', 'addendum', 'work-order', 'minutes']), amountChange: signed, daysChange: z.number().int().min(-36500).max(36500).optional(), reason: z.string().trim().min(5).max(1000), items: z.array(item).max(1000).optional() });
const decideBody = z.strictObject({ approve: z.boolean(), note: z.string().trim().max(1000).nullable().optional() });
const lines = z.array(z.strictObject({ code, done: dec, claimed: dec.nullable().optional(), reason: z.string().trim().max(500).nullable().optional() })).max(5000);
const certBody = z.strictObject({ periodEnd: date, lines, claimRef: z.string().trim().max(100).nullable().optional(), finalInstallment: z.boolean().optional() });
const certUpdate = z.strictObject({ periodEnd: date, lines, claimRef: z.string().trim().max(100).nullable().optional(), finalInstallment: z.boolean().optional(), expectedVersion: version });
const listQuery = z.strictObject({ legalEntityId: uuid.optional(), projectId: uuid.optional(), direction: z.enum(['client', 'subcontract']).optional() });

/* Contracts and progress certificates (ADR-090): the service checks the rights at the contract's place */
@Controller('v1/contracts')
export class ContractsController {
  constructor(@Inject(ContractsService) private readonly contracts: ContractsService) {}

  @Get('places') @Authenticated()
  places(@Ctx() ctx: RequestContext) { return this.contracts.places(ctx); }
  @Get() @Authenticated()
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) { return this.contracts.list(ctx, q); }
  @Post() @Authenticated() @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createBody)) b: z.infer<typeof createBody>) { return this.contracts.create(ctx, b); }
  @Get(':id') @Authenticated()
  get(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.contracts.get(ctx, id); }
  @Put(':id') @Authenticated() @HttpCode(204)
  async update(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(updateBody)) b: z.infer<typeof updateBody>) { await this.contracts.update(ctx, id, b); }
  /* F-11b: the client's figure on an approved certificate, and settling a dispute */
  @Post('certificates/:id/client-decision') @Authenticated()
  clientDecision(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ lines: z.array(z.strictObject({ code, certified: dec, reason: z.string().trim().max(1000).nullable().optional() })).min(1).max(5000), ref: z.string().trim().min(1).max(120), expectedVersion: version }))) b: { lines: { code: string; certified: string; reason?: string | null }[]; ref: string; expectedVersion: number }) { return this.contracts.clientDecision(ctx, id, b); }
  @Post('disputes/:id/settle') @Authenticated() @HttpCode(204)
  async settle(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ state: z.enum(['resolved', 'withdrawn']), resolution: z.string().trim().min(3).max(1000) }))) b: { state: 'resolved' | 'withdrawn'; resolution: string }) { await this.contracts.settleDispute(ctx, id, b); }
  @Put(':id/revenue-method') @Authenticated()
  revenueMethod(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ method: z.enum(['billing', 'output']), expectedVersion: version }))) b: { method: 'billing' | 'output'; expectedVersion: number }) { return this.contracts.setRevenueMethod(ctx, id, b); }
  @Post(':id/positions') @Authenticated()
  bookPosition(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ periodEnd: date }))) b: { periodEnd: string }) { return this.contracts.bookPosition(ctx, id, b); }
  /* R-3, C-07: advance installments: planned, removed while planned, invoiced in finance by another person */
  @Post(':id/advances') @Authenticated()
  addAdvance(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ amount: z.string().max(30), dueDate: date, condition: z.string().max(300).nullish() }))) b: { amount: string; dueDate: string; condition?: string | null }) { return this.contracts.addAdvance(ctx, id, b); }
  @Delete('advances/:aid') @Authenticated() @HttpCode(204)
  async removeAdvance(@Ctx() ctx: RequestContext, @Param('aid', new ZodPipe(uuid)) aid: string) { await this.contracts.removeAdvance(ctx, aid); }
  @Post('advances/:aid/invoice') @Authenticated()
  invoiceAdvance(@Ctx() ctx: RequestContext, @Param('aid', new ZodPipe(uuid)) aid: string) { return this.contracts.invoiceAdvance(ctx, aid); }
  /* C-09: clearances: recorded, decided by another person */
  @Post(':id/clearances') @Authenticated()
  recordClearance(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ date, letterRef: z.string().min(1).max(80), branch: z.string().max(120).nullish(), note: z.string().max(300).nullish(), alsoCovers: z.array(uuid).max(50).optional() }))) b: { date: string; letterRef: string; branch?: string | null; note?: string | null; alsoCovers?: string[] }) { return this.contracts.recordClearance(ctx, id, b); }
  @Get(':id/clearance-scope') @Authenticated()
  clearanceScopeCandidates(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.contracts.clearanceScopeCandidates(ctx, id); }
  @Post('clearances/:cid/decision') @Authenticated() @HttpCode(204)
  async decideClearance(@Ctx() ctx: RequestContext, @Param('cid', new ZodPipe(uuid)) cid: string, @Body(new ZodPipe(z.strictObject({ approve: z.boolean(), note: z.string().max(500).nullish() }))) b: { approve: boolean; note?: string | null }) { await this.contracts.decideClearance(ctx, cid, b); }
  /* R-3: the guarantee that backs an installment (null takes it away), and the guarantees that may */
  @Put('advances/:aid/guarantee') @Authenticated() @HttpCode(204)
  async setAdvanceGuarantee(@Ctx() ctx: RequestContext, @Param('aid', new ZodPipe(uuid)) aid: string, @Body(new ZodPipe(z.strictObject({ guaranteeId: uuid.nullable() }))) b: { guaranteeId: string | null }) { await this.contracts.setAdvanceGuarantee(ctx, aid, b); }
  @Get(':id/advance-guarantees') @Authenticated()
  advanceGuaranteeCandidates(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.contracts.advanceGuaranteeCandidates(ctx, id); }
  /* C-08: deposit releases: asked with condition and evidence, decided by another person */
  @Post(':id/releases') @Authenticated()
  requestRelease(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ kind: z.enum(['retention', 'insurance']), method: z.enum(['release', 'offset', 'forfeit', 'ssa']).optional(), amount: z.string().max(30), date, condition: z.enum(['provisional-acceptance', 'final-acceptance', 'clearance', 'other']), evidence: z.string().min(1).max(300) }))) b: { kind: 'retention' | 'insurance'; method?: 'release' | 'offset' | 'forfeit' | 'ssa'; amount: string; date: string; condition: 'provisional-acceptance' | 'final-acceptance' | 'clearance' | 'other'; evidence: string }) { return this.contracts.requestRelease(ctx, id, b); }
  @Post('releases/:rid/decision') @Authenticated()
  decideRelease(@Ctx() ctx: RequestContext, @Param('rid', new ZodPipe(uuid)) rid: string, @Body(new ZodPipe(z.strictObject({ approve: z.boolean(), note: z.string().max(500).nullish() }))) b: { approve: boolean; note?: string | null }) { return this.contracts.decideRelease(ctx, rid, b); }
  @Get(':id/links') @Authenticated()
  links(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.contracts.links(ctx, id); }
  @Put(':id/links') @Authenticated() @HttpCode(204)
  async setLinks(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(linksBody)) b: z.infer<typeof linksBody>) { await this.contracts.setLinks(ctx, id, b); }
  @Get(':id/site') @Authenticated()
  site(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(asOfQuery)) q: { asOf: string }) { return this.contracts.siteQuantities(ctx, id, q.asOf); }
  @Get(':id/reconcile') @Authenticated()
  reconcile(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(asOfQuery)) q: { asOf: string }) { return this.contracts.reconciliation(ctx, id, q.asOf); }
  @Put(':id/items') @Authenticated() @HttpCode(204)
  async items(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(itemsBody)) b: z.infer<typeof itemsBody>) { await this.contracts.setItems(ctx, id, b); }
  @Put(':id/rules') @Authenticated() @HttpCode(204)
  async rules(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(rulesBody)) b: z.infer<typeof rulesBody>) { await this.contracts.setRules(ctx, id, b); }
  @Post(':id/sign') @Authenticated() @HttpCode(204)
  async sign(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(signBody)) b: z.infer<typeof signBody>) { await this.contracts.sign(ctx, id, b); }
  @Post(':id/revisions') @Authenticated() @HttpCode(201)
  propose(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(revisionBody)) b: z.infer<typeof revisionBody>) { return this.contracts.propose(ctx, id, b); }
  @Post('revisions/:rid/decision') @Authenticated() @HttpCode(204)
  async decide(@Ctx() ctx: RequestContext, @Param('rid', new ZodPipe(uuid)) rid: string, @Body(new ZodPipe(decideBody)) b: z.infer<typeof decideBody>) { await this.contracts.decide(ctx, rid, b); }
  @Post(':id/certificates') @Authenticated() @HttpCode(201)
  createCertificate(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(certBody)) b: z.infer<typeof certBody>) { return this.contracts.createCertificate(ctx, id, b); }
  @Put('certificates/:cid') @Authenticated() @HttpCode(204)
  async updateCertificate(@Ctx() ctx: RequestContext, @Param('cid', new ZodPipe(uuid)) cid: string, @Body(new ZodPipe(certUpdate)) b: z.infer<typeof certUpdate>) { await this.contracts.updateCertificate(ctx, cid, b); }
  @Get('certificates/:cid/preview') @Authenticated()
  preview(@Ctx() ctx: RequestContext, @Param('cid', new ZodPipe(uuid)) cid: string) { return this.contracts.preview(ctx, cid); }
  @Post('certificates/:cid/submit') @Authenticated() @HttpCode(204)
  async submit(@Ctx() ctx: RequestContext, @Param('cid', new ZodPipe(uuid)) cid: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { await this.contracts.submit(ctx, cid, b); }
  @Post('certificates/:cid/decision') @Authenticated()
  decideCertificate(@Ctx() ctx: RequestContext, @Param('cid', new ZodPipe(uuid)) cid: string, @Body(new ZodPipe(decideBody.extend({ expectedVersion: version }))) b: { approve: boolean; note?: string | null; expectedVersion: number }) { return this.contracts.decideCertificate(ctx, cid, b); }
}
