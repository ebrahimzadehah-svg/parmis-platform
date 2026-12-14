/* Work fronts WF-1a: the board, crews, packages, scope, readiness and release (WorkFrontsService checks the rights). */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { RNC_REASONS, type RncReason } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { WorkFrontsService } from '../application/work-fronts.service';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max);
const version = z.number().int().min(0);
const kind = z.enum(['drawings', 'materials-list', 'materials', 'tools', 'scaffold', 'permit', 'predecessor', 'method', 'crew', 'other']);

@Controller('site')
export class WorkFrontsController {
  constructor(@Inject(WorkFrontsService) private readonly wf: WorkFrontsService) {}

  @Get('projects/:id/work-fronts') @Authenticated()
  board(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Query(new ZodPipe(z.strictObject({ from: date, weeks: z.coerce.number().int().min(1).max(12).default(4) }))) q: { from: string; weeks: number }) { return this.wf.board(ctx, id, q); }
  @Post('projects/:id/work-fronts/evaluate') @Authenticated() @HttpCode(200)
  evaluate(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.evaluate(ctx, id); }
  /* WF-2: norms, the weekly proposal, and the technical office's decision on a proposed package */
  @Get('projects/:id/norms') @Authenticated()
  norms(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.norms(ctx, id); }
  @Put('projects/:id/norms') @Authenticated() @HttpCode(204)
  async saveNorm(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, componentId: uuid.nullable().optional(), mhPerCell: z.number().positive().max(100_000), factor: z.number().positive().max(10).optional(), sample: z.boolean().optional(), note: text(300).nullable().optional() }))) b: { workItemId: string; componentId?: string | null; mhPerCell: number; factor?: number; sample?: boolean; note?: string | null }) { await this.wf.saveNorm(ctx, id, b); }
  @Post('projects/:id/work-fronts/propose') @Authenticated() @HttpCode(201)
  propose(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ workItemId: uuid, componentId: uuid.nullable().optional(), crewId: uuid, weekStart: date.nullable().optional() }))) b: { workItemId: string; componentId?: string | null; crewId: string; weekStart?: string | null }) { return this.wf.propose(ctx, id, b); }
  @Post('work-packages/:id/draft') @Authenticated() @HttpCode(200)
  decideDraft(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ accept: z.boolean(), expectedVersion: version }))) b: { accept: boolean; expectedVersion: number }) { return this.wf.decideDraft(ctx, id, b); }
  @Get('projects/:id/work-fronts/documents') @Authenticated()
  documents(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.documents(ctx, id); }
  @Post('projects/:id/crews') @Authenticated() @HttpCode(201)
  crew(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ code: text(20).min(1), name: text(120).min(2), discipline: text(40).nullable().optional(), foremanUserId: uuid.nullable().optional(), members: z.number().int().min(1).max(500), weekHours: z.number().min(1).max(100).optional(), availability: z.number().gt(0).max(1).optional() }))) b: { code: string; name: string; discipline?: string | null; foremanUserId?: string | null; members: number; weekHours?: number; availability?: number }) { return this.wf.saveCrew(ctx, id, null, b); }
  @Post('projects/:id/work-packages') @Authenticated() @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ title: text(200).min(3), discipline: text(40).nullable().optional(), crewId: uuid.nullable().optional(), weekStart: date.nullable().optional(), estMh: z.number().min(0).max(1e7).nullable().optional(), areaLocationId: uuid.nullable().optional() }))) b: { title: string; discipline?: string | null; crewId?: string | null; weekStart?: string | null; estMh?: number | null; areaLocationId?: string | null }) { return this.wf.createPackage(ctx, id, b); }
  @Get('work-packages/:id') @Authenticated()
  card(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string) { return this.wf.card(ctx, id); }
  @Put('work-packages/:id/scope') @Authenticated()
  scope(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ cells: z.array(z.strictObject({ workItemId: uuid, componentId: uuid.nullable().optional(), placeKey: text(64).min(1), estMh: z.number().min(0).max(1e6).nullable().optional() })).max(2000), expectedVersion: version }))) b: { cells: { workItemId: string; componentId?: string | null; placeKey: string; estMh?: number | null }[]; expectedVersion: number }) { return this.wf.setScope(ctx, id, b); }
  @Post('work-packages/:id/constraints') @Authenticated() @HttpCode(201)
  addConstraint(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ kind, title: text(200).min(3), mandatory: z.boolean().optional(), alwaysBlocking: z.boolean().optional(), leadDays: z.number().int().min(0).max(120).nullable().optional(), validUntil: date.nullable().optional(), ownerUserId: uuid.nullable().optional(), cells: z.array(text(200)).max(2000).nullable().optional(), source: z.enum(['manual', 'eng', 'sched', 'qc']).optional(), documents: z.array(text(64)).max(200).nullable().optional() }))) b: Parameters<WorkFrontsService['addConstraint']>[2]) { return this.wf.addConstraint(ctx, id, b); }
  @Post('work-package-constraints/:id/confirm') @Authenticated() @HttpCode(200)
  confirm(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ confirmed: z.boolean(), reference: text(100).nullable().optional(), note: text(500).nullable().optional(), validUntil: date.nullable().optional(), notApplicable: z.boolean().optional(), naReason: text(500).nullable().optional(), expectedVersion: version }))) b: Parameters<WorkFrontsService['confirmConstraint']>[2]) { return this.wf.confirmConstraint(ctx, id, b); }
  @Post('work-packages/:id/release') @Authenticated() @HttpCode(200)
  release(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.wf.release(ctx, id, b.expectedVersion); }
  @Post('work-packages/:id/risk') @Authenticated() @HttpCode(200)
  risk(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ reason: text(1000), expectedVersion: version }))) b: { reason: string; expectedVersion: number }) { return this.wf.requestRisk(ctx, id, b); }
  @Post('work-packages/:id/risk/decide') @Authenticated() @HttpCode(200)
  decide(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ approve: z.boolean(), reason: text(500).nullable().optional(), expectedVersion: version }))) b: { approve: boolean; reason?: string | null; expectedVersion: number }) { return this.wf.decideRisk(ctx, id, b); }
  @Post('work-packages/:id/resume') @Authenticated() @HttpCode(200)
  resume(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.wf.resume(ctx, id, b.expectedVersion); }
  @Post('work-packages/:id/move') @Authenticated() @HttpCode(200)
  move(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ crewId: uuid.nullable(), weekStart: date.nullable(), overCapacityReason: text(500).nullable().optional(), expectedVersion: version }))) b: { crewId: string | null; weekStart: string | null; overCapacityReason?: string | null; expectedVersion: number }) { return this.wf.move(ctx, id, b); }
  @Post('work-packages/:id/split') @Authenticated() @HttpCode(201)
  split(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ expectedVersion: version }))) b: { expectedVersion: number }) { return this.wf.split(ctx, id, b.expectedVersion); }
  @Post('work-packages/:id/close') @Authenticated() @HttpCode(200)
  close(@Ctx() ctx: RequestContext, @Param('id', new ZodPipe(uuid)) id: string, @Body(new ZodPipe(z.strictObject({ carry: z.boolean().optional(), missReason: z.enum(RNC_REASONS).nullable().optional(), expectedVersion: version }))) b: { carry?: boolean; missReason?: RncReason | null; expectedVersion: number }) { return this.wf.close(ctx, id, b); }
}
