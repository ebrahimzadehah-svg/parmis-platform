import { Body, Controller, Get, HttpCode, Inject, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { ShiftService } from '../application/shift.service';

const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuid = z.string().uuid();
const ref = z.string().regex(/^(emp:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const shiftBody = z.strictObject({ id: uuid.nullable(), code: z.string().trim().min(1).max(20), name: z.string().trim().min(1).max(100), start: hm, end: hm, breakMinutes: z.number().int().min(0).max(600), active: z.boolean(), expectedVersion: z.number().int().nullable() });
const assignBody = z.strictObject({ ref, from: date, shiftId: uuid.nullable(), projectId: uuid.nullable(), costCenter: z.string().trim().min(1).max(40).nullable() });

/* Shifts and allocation (ADR-063): the service checks hr.attendance.manage / view */
@Controller('v1/hr')
export class ShiftController {
  constructor(@Inject(ShiftService) private readonly shifts: ShiftService) {}

  @Get('shifts') @Authenticated()
  list(@Ctx() ctx: RequestContext) { return this.shifts.shifts(ctx); }

  @Post('shifts') @Authenticated() @HttpCode(200)
  save(@Ctx() ctx: RequestContext, @Body(new ZodPipe(shiftBody)) b: z.infer<typeof shiftBody>) { return this.shifts.saveShift(ctx, b); }

  @Get('assignments') @Authenticated()
  assignments(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ on: date }))) q: { on: string }) { return this.shifts.assignments(ctx, q.on); }

  @Put('assignments') @Authenticated() @HttpCode(204)
  async assign(@Ctx() ctx: RequestContext, @Body(new ZodPipe(assignBody)) b: z.infer<typeof assignBody>) { await this.shifts.assign(ctx, b); }

  /* F-071: rotation work (22/8, 26/4…) */
  @Get('rotations') @Authenticated()
  rotations(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ on: date }))) q: { on: string }) { return this.shifts.rotations(ctx, q.on); }
  @Put('rotations') @Authenticated() @HttpCode(204)
  async setRotation(@Ctx() ctx: RequestContext, @Body(new ZodPipe(z.strictObject({ ref, from: date, workDays: z.number().int().min(0).max(89), restDays: z.number().int().min(0).max(89) }))) b: { ref: string; from: string; workDays: number; restDays: number }) { await this.shifts.setRotation(ctx, b); }

  @Get('allocation') @Authenticated()
  allocation(@Ctx() ctx: RequestContext, @Query(new ZodPipe(z.strictObject({ month: z.string().regex(/^(P\d{4}|\d{4})-\d{2}$/) }))) q: { month: string }) { return this.shifts.allocation(ctx, q.month); }
}
