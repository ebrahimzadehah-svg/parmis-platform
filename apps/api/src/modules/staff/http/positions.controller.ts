import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { PositionService } from '../application/positions.service';

/* Job architecture, J-0 (ADR-087): the service checks staff.position.view / manage */
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const l3 = z.strictObject({ fa: z.string().trim().max(200), en: z.string().trim().max(200), fr: z.string().trim().max(200) });
const classification = z.strictObject({
  'ir-job-plan': z.strictObject({ grade: z.number().int().min(1).max(20) }).optional(),
  'fr-ccn': z.strictObject({ idcc: z.string().regex(/^\d{4}$/), category: z.enum(['ouvrier', 'etam', 'cadre']), coefficient: z.number().int().min(1).max(10000).nullable().optional(), position: z.string().trim().max(40).nullable().optional() }).optional(),
});
const jobVersion = { title: l3, family: z.string().trim().max(80).nullable().optional(), level: z.string().trim().max(40).nullable().optional(), classification: classification.optional(), validFrom: date, note: z.string().trim().max(500).nullable().optional() };
const code = z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9._-]+$/);
const jobBody = z.strictObject({ code, ...jobVersion });
const jobVersionBody = z.strictObject({ ...jobVersion, expectedVersion: z.number().int().min(1) });
const establishmentBody = z.strictObject({ legalEntityId: uuid, code, name: z.string().trim().min(1).max(200), identifiers: z.record(z.string().regex(/^[a-zA-Z]{2,30}$/), z.string().trim().max(40)).optional(), operationalUnitId: uuid.nullable().optional() });
const positionBody = z.strictObject({ code, jobId: uuid, legalEntityId: uuid, establishmentId: uuid.nullable().optional(), orgUnitId: uuid.nullable().optional(), operationalUnitId: uuid.nullable().optional(), projectId: uuid.nullable().optional(), costCenter: z.string().trim().max(40).nullable().optional(), headcount: z.number().int().min(1).max(10000), validFrom: date, validTo: date.nullable().optional(), reportsToId: uuid.nullable().optional() });
const pct = z.number().min(0).max(100);
const assignmentBody = z.strictObject({ employeeId: uuid, positionId: uuid, kind: z.enum(['primary', 'additional', 'acting', 'temporary']), allocationPct: pct, managerUserId: uuid.nullable().optional(), validFrom: date, validTo: date.nullable().optional(), reason: z.string().trim().max(500).nullable().optional(), supersedesId: uuid.nullable().optional() });
const versionBody = z.strictObject({ expectedVersion: z.number().int().min(1) });
const reasonBody = z.strictObject({ reason: z.string().trim().min(3).max(500) });
const endBody = z.strictObject({ validTo: date, reason: z.string().trim().min(3).max(500) });
const splitsBody = z.strictObject({ from: date, splits: z.array(z.strictObject({ validFrom: date, validTo: date.nullable().optional(), costCenter: z.string().trim().max(40).nullable().optional(), projectId: uuid.nullable().optional(), pct: pct })).max(50) });
const periodQuery = z.strictObject({ from: date, to: date });
const id = new ZodPipe(uuid);

@Controller('v1/staff')
export class PositionController {
  constructor(@Inject(PositionService) private readonly positions: PositionService) {}

  @Get('jobs') @Authenticated()
  jobs(@Ctx() ctx: RequestContext) { return this.positions.jobs(ctx); }
  @Post('jobs') @Authenticated() @HttpCode(201)
  createJob(@Ctx() ctx: RequestContext, @Body(new ZodPipe(jobBody)) b: z.infer<typeof jobBody>) { return this.positions.createJob(ctx, b); }
  @Post('jobs/:id/versions') @Authenticated() @HttpCode(201)
  newJobVersion(@Ctx() ctx: RequestContext, @Param('id', id) jid: string, @Body(new ZodPipe(jobVersionBody)) b: z.infer<typeof jobVersionBody>) { return this.positions.newJobVersion(ctx, jid, b); }

  @Get('establishments') @Authenticated()
  establishments(@Ctx() ctx: RequestContext) { return this.positions.establishments(ctx); }
  @Post('establishments') @Authenticated() @HttpCode(201)
  createEstablishment(@Ctx() ctx: RequestContext, @Body(new ZodPipe(establishmentBody)) b: z.infer<typeof establishmentBody>) { return this.positions.createEstablishment(ctx, b); }

  @Get('positions') @Authenticated()
  list(@Ctx() ctx: RequestContext) { return this.positions.positions(ctx); }
  @Post('positions') @Authenticated() @HttpCode(201)
  createPosition(@Ctx() ctx: RequestContext, @Body(new ZodPipe(positionBody)) b: z.infer<typeof positionBody>) { return this.positions.createPosition(ctx, b); }

  /* F-078 */
  @Put('positions/:id/reports-to') @Authenticated() @HttpCode(204)
  async reportsTo(@Ctx() ctx: RequestContext, @Param('id', id) pid: string, @Body(new ZodPipe(z.strictObject({ reportsToId: uuid.nullable() }))) b: { reportsToId: string | null }) { await this.positions.setReportsTo(ctx, pid, b.reportsToId); }
  @Get('org-chart') @Authenticated()
  chart(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ on: date.optional(), projectId: uuid.optional() }))) q: { on?: string; projectId?: string }) { return this.positions.chart(ctx, q); }
  @Get('assignments') @Authenticated()
  allAssignments(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ state: z.enum(['draft', 'approved', 'cancelled', 'superseded']).optional() }))) q: { state?: string }) { return this.positions.allAssignments(ctx, q); }

  @Get('employees/:id/assignments') @Authenticated()
  assignmentsOf(@Ctx() ctx: RequestContext, @Param('id', id) eid: string) { return this.positions.assignmentsOf(ctx, eid); }
  /* the reader over a period (segments clipped to it), as payroll uses it */
  @Get('employees/:id/segments') @Authenticated()
  segments(@Ctx() ctx: RequestContext, @Param('id', id) eid: string, @Query(new ZodPipe(periodQuery)) q: z.infer<typeof periodQuery>) { return this.positions.betweenFor(ctx, eid, q.from, q.to); }

  @Post('assignments') @Authenticated() @HttpCode(201)
  propose(@Ctx() ctx: RequestContext, @Body(new ZodPipe(assignmentBody)) b: z.infer<typeof assignmentBody>) { return this.positions.propose(ctx, b); }
  @Post('assignments/:id/approve') @Authenticated() @HttpCode(204)
  async approve(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(versionBody)) b: z.infer<typeof versionBody>) { await this.positions.approve(ctx, aid, b.expectedVersion); }
  @Post('assignments/:id/cancel') @Authenticated() @HttpCode(204)
  async cancel(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(reasonBody)) b: z.infer<typeof reasonBody>) { await this.positions.cancel(ctx, aid, b.reason); }
  @Post('assignments/:id/end') @Authenticated() @HttpCode(201)
  end(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(endBody)) b: z.infer<typeof endBody>) { return this.positions.end(ctx, aid, b.validTo, b.reason); }
  @Put('assignments/:id/splits') @Authenticated() @HttpCode(204)
  async splits(@Ctx() ctx: RequestContext, @Param('id', id) aid: string, @Body(new ZodPipe(splitsBody)) b: z.infer<typeof splitsBody>) { await this.positions.setSplits(ctx, aid, b.from, b.splits); }
}
