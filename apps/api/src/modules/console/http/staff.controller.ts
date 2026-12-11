/* Console: overview, activity log and staff accounts (PHASE4_PLAN 4.4). Staff administration is for owners only. */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { idParam } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { CurrentSession, type RequestSession } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { CatalogueService, PlatformService, StaffError, StaffService } from '../../platform/public-api';
import { ConsoleAccess } from '../application/access';
import { StaffAdminService } from '../application/staff-admin.service';

const id = new ZodPipe(idParam);
const role = z.enum(['owner', 'operator', 'viewer']);
const inviteBody = z.strictObject({ email: z.string().trim().email().max(254), name: z.string().trim().min(1).max(200), role });
const updateBody = z.strictObject({ role: role.optional(), status: z.enum(['active', 'disabled']).optional(), reason: z.string().trim().min(3).max(500) });
const eventsQuery = z.strictObject({ before: z.string().regex(/^\d{4}-\d{2}-\d{2}[ T][\d:.]+Z?$/).optional(), staffId: z.string().uuid().optional(), actions: z.enum(['1', '0']).optional() });

@Controller('v1/console')
export class StaffController {
  constructor(
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(StaffAdminService) private readonly admin: StaffAdminService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(CatalogueService) private readonly catalogue: CatalogueService,
    @Inject(ConsoleAccess) private readonly access: ConsoleAccess,
  ) {}

  /* Dashboard figures: companies by status, catalogue state, latest console actions */
  @Get('overview') @Authenticated({ self: true })
  async overview(@CurrentSession() s: RequestSession) {
    await this.access.require(s.userId, 'viewer');
    const [tenants, cat, events] = await Promise.all([this.platform.listTenants(), this.catalogue.catalogue(), this.staff.events({ limit: 8, actionsOnly: true })]);
    const count = <T>(xs: T[], key: (x: T) => string) => xs.reduce<Record<string, number>>((a, x) => { a[key(x)] = (a[key(x)] ?? 0) + 1; return a; }, {});
    return {
      companies: { total: tenants.length, byStatus: count(tenants, (t) => t.status), byKind: count(tenants, (t) => t.kind) },
      modules: count(cat.modules.filter((m) => m.kind === 'business'), (m) => m.availability),
      items: count(cat.items, (i) => i.status),
      families: cat.families.filter((f) => f.status === 'active').length,
      recent: events,
    };
  }

  @Get('events') @Authenticated({ self: true })
  async events(@CurrentSession() s: RequestSession, @Query(new ZodPipe(eventsQuery)) q: z.infer<typeof eventsQuery>) {
    await this.access.require(s.userId, 'viewer');
    return { items: await this.staff.events({ before: q.before?.replace('T', ' ').replace('Z', ''), staffId: q.staffId, actionsOnly: q.actions === '1', limit: 100 }) };
  }

  @Get('staff') @Authenticated({ self: true })
  async list(@CurrentSession() s: RequestSession) {
    await this.access.require(s.userId, 'owner');
    return { items: await this.staff.list() };
  }

  @Post('staff') @Authenticated({ self: true }) @HttpCode(201)
  async invite(@CurrentSession() s: RequestSession, @Body(new ZodPipe(inviteBody)) b: z.infer<typeof inviteBody>) {
    await this.access.require(s.userId, 'owner');
    try { return await this.admin.invite(b.email, b.name, b.role, s.userId); }
    catch (e) { if (e instanceof StaffError && e.code === 'conflict') throw new ProblemException(409, 'conflict', 'This e-mail already has a console account'); throw e; }
  }

  @Post('staff/:id/setup-link') @Authenticated({ self: true }) @HttpCode(204)
  async link(@CurrentSession() s: RequestSession, @Param('id', id) staffId: string) {
    await this.access.require(s.userId, 'owner');
    if (!(await this.admin.newLink(staffId, s.userId))) throw new ProblemException(404, 'not-found', 'Not found');
  }

  @Put('staff/:id') @Authenticated({ self: true }) @HttpCode(204)
  async update(@CurrentSession() s: RequestSession, @Param('id', id) staffId: string, @Body(new ZodPipe(updateBody)) b: z.infer<typeof updateBody>) {
    await this.access.require(s.userId, 'owner');
    try { await this.staff.update(staffId, { role: b.role, status: b.status }, s.userId); }
    catch (e) { if (e instanceof StaffError) throw new ProblemException(409, 'last-owner', 'The console needs at least one active owner, and you cannot disable yourself'); throw e; }
    await this.staff.record(s.userId, 'staff-changed', { target: staffId, role: b.role, status: b.status, reason: b.reason });
  }
}
