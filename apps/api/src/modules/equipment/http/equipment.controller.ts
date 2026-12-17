import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { EquipmentService } from '../application/equipment.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const version = z.number().int();
const text = (m: number) => z.string().trim().max(m);
const hours = z.number().min(0).max(24);
export const machineBody = z.strictObject({ legalEntityId: uuid, code: text(40).min(1), name: text(200).min(1), machineClass: text(40).min(1), maker: text(100).nullable().optional(), model: text(100).nullable().optional(), serial: text(100).nullable().optional(),
  plate: text(40).nullable().optional(), year: z.number().int().min(1950).max(2100).nullable().optional(), ownership: z.enum(['own', 'hired', 'leased']), meterUnit: z.enum(['hour', 'km']).optional(), fuelNorm: z.number().min(0).max(10000).nullable().optional() });
export const assignBody = z.strictObject({ projectId: uuid, from: date, to: date.nullable().optional() });
const permitBody = z.strictObject({ reason: text(500).min(10), until: date });
export const usageBody = z.strictObject({ projectId: uuid, day: date, work: hours, idle: hours.optional(), down: hours.optional(), splitReason: text(500).nullable().optional(), note: text(500).nullable().optional() });
/* EQP low: the source 'daily-report' is set by site's proposal only, never by an API caller */
const meterBody = z.strictObject({ day: date, value: z.number().min(0).max(1e9), replaced: z.boolean().optional(), reason: text(500).nullable().optional() });
const certBody = z.strictObject({ kind: text(40).min(1), reference: text(100).nullable().optional(), issuedOn: date.nullable().optional(), validUntil: date, issuer: text(200).nullable().optional() });
const planBody = z.strictObject({ name: text(200).min(1), everyHours: z.number().positive().max(1e6).nullable().optional(), everyDays: z.number().int().positive().max(3650).nullable().optional(), lastHours: z.number().min(0).max(1e9), lastDay: date });
const woBody = z.strictObject({ kind: z.enum(['preventive', 'corrective', 'inspection']), title: text(300).min(1), planId: uuid.nullable().optional() });
const woClose = z.strictObject({ cost: z.number().min(0).max(1e15).nullable().optional(), labourHours: z.number().min(0).max(1e5).nullable().optional(), downHours: z.number().min(0).max(1e5).nullable().optional(), cause: text(500).nullable().optional(), expectedVersion: version });
const band = z.strictObject({ from: date, rate: z.number().min(0).max(1e15), idlePct: z.number().min(0).max(100) });
const rateBody = z.strictObject({ legalEntityId: uuid, machineId: uuid.nullable().optional(), machineClass: text(40).nullable().optional(), projectId: uuid, unit: z.enum(['hour', 'day', 'month']), bands: z.array(band).min(1).max(50), minimumUnits: z.number().int().min(0).max(1000).nullable().optional() });

/* Equipment (EQUIPMENT.md): the service checks the rights at the machine's place */
@Controller('v1/equipment')
export class EquipmentController {
  constructor(@Inject(EquipmentService) private readonly eq: EquipmentService) {}

  @Get('places') @Authenticated()
  places(@Ctx() ctx: RequestContext) { return this.eq.places(ctx); }
  @Get('machines') @Authenticated()
  machines(@Ctx() ctx: RequestContext) { return this.eq.machines(ctx); }
  @Post('machines') @Authenticated() @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(machineBody)) b: z.infer<typeof machineBody>) { return this.eq.saveMachine(ctx, null, b); }
  @Get('machines/:id') @Authenticated()
  machine(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.eq.machine(ctx, id); }
  @Put('machines/:id') @Authenticated()
  update(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(machineBody.extend({ expectedVersion: version }))) b: z.infer<typeof machineBody> & { expectedVersion: number }) { return this.eq.saveMachine(ctx, id, b); }
  @Post('machines/:id/assign') @Authenticated() @HttpCode(201)
  assign(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(assignBody)) b: z.infer<typeof assignBody>) { return this.eq.assign(ctx, id, b); }
  @Post('machines/:id/permit') @Authenticated() @HttpCode(204)
  permit(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(permitBody)) b: z.infer<typeof permitBody>) { return this.eq.permit(ctx, id, b); }
  @Post('assignments/:id/end') @Authenticated() @HttpCode(204)
  endAssignment(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ to: date }))) b: { to: string }) { return this.eq.endAssignment(ctx, id, b); }
  @Post('machines/:id/usage') @Authenticated() @HttpCode(201)
  usage(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(usageBody)) b: z.infer<typeof usageBody>) { return this.eq.recordUsage(ctx, id, b); }
  @Post('usage/:id/decide') @Authenticated() @HttpCode(204)
  decideUsage(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ accept: z.boolean(), expectedVersion: version, replaces: uuid.nullable().optional(), splitReason: text(500).nullable().optional() }))) b: { accept: boolean; expectedVersion: number; replaces?: string | null; splitReason?: string | null }) { return this.eq.decideUsage(ctx, id, b); }
  @Post('machines/:id/meter') @Authenticated()
  meter(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(meterBody)) b: z.infer<typeof meterBody>) { return this.eq.readMeter(ctx, id, b); }
  @Post('machines/:id/certificates') @Authenticated() @HttpCode(201)
  certificate(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(certBody)) b: z.infer<typeof certBody>) { return this.eq.saveCertificate(ctx, id, b); }
  @Post('machines/:id/plans') @Authenticated() @HttpCode(201)
  plan(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(planBody)) b: z.infer<typeof planBody>) { return this.eq.savePlan(ctx, id, b); }
  @Post('machines/:id/work-orders') @Authenticated() @HttpCode(201)
  openWo(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(woBody)) b: z.infer<typeof woBody>) { return this.eq.openWorkOrder(ctx, id, b); }
  @Post('work-orders/:id/close') @Authenticated() @HttpCode(204)
  closeWo(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(woClose)) b: z.infer<typeof woClose>) { return this.eq.closeWorkOrder(ctx, id, b); }
  @Post('rates') @Authenticated() @HttpCode(201)
  rate(@Ctx() ctx: RequestContext, @Body(new ZodPipe(rateBody)) b: z.infer<typeof rateBody>) { return this.eq.saveRate(ctx, b); }
  @Post('rates/:id/approve') @Authenticated() @HttpCode(204)
  approveRate(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.eq.approveRate(ctx, id, b.expectedVersion); }
  @Post('rates/:id/amend') @Authenticated() @HttpCode(204)
  amendRate(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ band, reason: text(500).min(5), expectedVersion: version }))) b: { band: z.infer<typeof band>; reason: string; expectedVersion: number }) { return this.eq.amendRate(ctx, id, b); }
  @Post('machines/:id/fuel') @Authenticated() @HttpCode(201)
  fuel(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ day: date, source: z.enum(['tank', 'station', 'supplier']), litres: z.number().positive().max(100_000), meter: z.number().min(0).max(1e9), full: z.boolean().optional(), cost: z.number().min(0).max(1e15).nullable().optional(), reference: text(100).nullable().optional() }))) b: { day: string; source: 'tank' | 'station' | 'supplier'; litres: number; meter: number; full?: boolean; cost?: number | null; reference?: string | null }) { return this.eq.recordFuel(ctx, id, b); }
  @Post('machines/:id/inspections') @Authenticated() @HttpCode(201)
  inspect(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ answers: z.array(z.strictObject({ itemId: text(40), ok: z.boolean(), note: text(500).nullable().optional() })).min(1).max(100) }))) b: { answers: { itemId: string; ok: boolean; note?: string | null }[] }) { return this.eq.inspect(ctx, id, b); }
  @Get('machines/:id/external') @Authenticated()
  external(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.eq.external(ctx, id); }
  @Put('machines/:id/external') @Authenticated()
  saveExternal(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ orderLineId: uuid, unit: z.enum(['hour', 'day', 'month']), minimumUnits: z.number().int().min(0).max(1000).nullable().optional(), idlePct: z.number().min(0).max(100).optional(), fuelBy: z.enum(['us', 'supplier']), operatorBy: z.enum(['us', 'supplier']), idleDays: z.number().int().min(1).max(60).optional(), from: date.optional() }))) b: { orderLineId: string; unit: 'hour' | 'day' | 'month'; minimumUnits?: number | null; idlePct?: number; fuelBy: 'us' | 'supplier'; operatorBy: 'us' | 'supplier'; idleDays?: number; from?: string }) { return this.eq.saveExternalTerm(ctx, id, b); }
  @Post('machines/:id/external/receipts') @Authenticated()
  receiveExternal(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ date, dryRun: z.boolean().optional() }))) b: { date: string; dryRun?: boolean }) { return this.eq.receiveExternal(ctx, id, b); }
  @Post('hire-runs') @Authenticated()
  runHire(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ legalEntityId: uuid, date, dryRun: z.boolean().optional() }))) b: { legalEntityId: string; date: string; dryRun?: boolean }) { return this.eq.runHire(ctx, b); }
  @Get('projects/:id/machines') @Authenticated()
  projectMachines(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ day: date }))) q: { day: string }) { return this.eq.projectMachines(ctx, id, q.day); }
  @Get('settings/:le') @Authenticated()
  settings(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string) { return this.eq.settings(ctx, le); }
  @Put('settings/:le') @Authenticated() @HttpCode(204)
  saveSettings(@Ctx() ctx: RequestContext, @Param('le', new ZodPipe(uuid)) le: string, @Body(new ZodPipe(z.strictObject({ certKinds: z.array(text(100)).max(50).optional(), permitMaxDays: z.number().int().min(1).max(90).optional(), reason: text(500).nullable().optional(), checklists: z.record(text(40), z.array(z.strictObject({ id: text(40), text: text(200), critical: z.boolean() })).max(50)).optional(), requireCheck: z.boolean().optional(), noPermitKinds: z.array(text(100)).max(50).optional(), expectedVersion: z.number().int().min(0) }))) b: { certKinds?: string[]; permitMaxDays?: number; reason?: string | null; checklists?: Record<string, { id: string; text: string; critical: boolean }[]>; requireCheck?: boolean; noPermitKinds?: string[]; expectedVersion: number }) { return this.eq.saveSettings(ctx, le, b); }
  @Get('machines/:id/rates') @Authenticated()
  rates(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.eq.machineRates(ctx, id); }
  @Get('machines/:id/hire') @Authenticated()
  hire(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ projectId: uuid, from: date, to: date }))) q: { projectId: string; from: string; to: string }) { return this.eq.hire(ctx, id, q); }
}
