import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { RequestContext } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { Ctx } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { EmployeeService } from '../application/employee.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const base = {
  fullName: z.string().trim().min(2).max(200), staffCode: z.string().trim().max(40).nullable().optional(), hireDate: date.nullable().optional(),
  position: z.string().trim().max(120).nullable().optional(), managerUserId: z.string().uuid().nullable().optional(),
};
const createBody = z.strictObject(base);
const updateBody = z.strictObject({ ...base, expectedVersion: z.number().int().min(1) });
const endBody = z.strictObject({ endDate: date });
const id = new ZodPipe(z.string().uuid());

/* Employee records (ADR-057): the service checks staff.employee.view / manage */
@Controller('v1/staff/employees')
export class EmployeeController {
  constructor(@Inject(EmployeeService) private readonly employees: EmployeeService) {}

  @Get() @Authenticated()
  list(@Ctx() ctx: RequestContext) { return this.employees.list(ctx); }

  /* the employees without an account, for the person field of a form filed for someone else */
  @Get('picker') @Authenticated()
  picker(@Ctx() ctx: RequestContext) { return this.employees.picker(ctx); }

  @Post() @Authenticated() @HttpCode(201)
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(createBody)) b: z.infer<typeof createBody>) { return this.employees.create(ctx, b); }

  @Put(':id') @Authenticated()
  update(@Ctx() ctx: RequestContext, @Param('id', id) eid: string, @Body(new ZodPipe(updateBody)) b: z.infer<typeof updateBody>) { return this.employees.update(ctx, eid, b); }

  @Post(':id/end') @Authenticated() @HttpCode(204)
  async end(@Ctx() ctx: RequestContext, @Param('id', id) eid: string, @Body(new ZodPipe(endBody)) b: z.infer<typeof endBody>) { await this.employees.end(ctx, eid, b.endDate); }
}
