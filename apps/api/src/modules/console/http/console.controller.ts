/* Console routes for signed-in staff (second factor done; PHASE4_PLAN 4.2). Every route checks the staff role:
   viewer reads; operator sets up and manages companies; owner also manages staff (4.4). Every change is logged in
   plat_staff_events. The console reads only control-plane data (plat_), never a company's operational records. */
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { idParam } from '@pax/shared';
import { Authenticated } from '../../../kernel/access';
import { ProblemException } from '../../../kernel/problem';
import { CurrentSession, type RequestSession } from '../../../kernel/request-context';
import { ZodPipe } from '../../../kernel/validation';
import { PlatformService, StaffService, TenantStateError } from '../../platform/public-api';
import { ConsoleAccess } from '../application/access';
import { ProvisioningService, SlugTakenError } from '../application/provisioning.service';

const id = new ZodPipe(idParam);
const wizardBody = z.strictObject({
  name: z.string().trim().min(2).max(200),
  legalName: z.string().trim().max(200).optional(),
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/),
  kind: z.enum(['customer', 'internal', 'demo', 'sandbox']),
  country: z.string().regex(/^[A-Z]{2}$/), locale: z.enum(['fa', 'en', 'fr']), timezone: z.string().min(3).max(64), currency: z.string().regex(/^[A-Z]{3}$/),
  items: z.array(z.strictObject({ code: z.string().min(1).max(60), quantity: z.number().int().positive().max(100000).optional() })).min(1).max(30),
  admin: z.strictObject({ email: z.string().trim().email().max(254), name: z.string().trim().min(1).max(200) }),
});
const statusBody = z.strictObject({ status: z.enum(['active', 'locked']), reason: z.string().trim().min(3).max(500) });
const listQuery = z.strictObject({ q: z.string().max(100).optional(), status: z.enum(['provisioning', 'active', 'locked', 'offboarding', 'deleted']).optional() });

@Controller('v1/console')
export class ConsoleController {
  constructor(
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(ProvisioningService) private readonly provisioning: ProvisioningService,
    @Inject(ConsoleAccess) private readonly access: ConsoleAccess,
  ) {}

  @Get('me') @Authenticated()
  me(@CurrentSession() s: RequestSession) { return this.staff.profile(s.userId); }

  @Get('catalogue') @Authenticated()
  async catalogue(@CurrentSession() s: RequestSession) { await this.access.require(s.userId, 'viewer'); return this.platform.catalogue(); }

  @Get('tenants') @Authenticated()
  async tenants(@CurrentSession() s: RequestSession, @Query(new ZodPipe(listQuery)) q: z.infer<typeof listQuery>) {
    await this.access.require(s.userId, 'viewer');
    return { items: await this.platform.listTenants(q) };
  }

  @Get('tenants/:id') @Authenticated()
  async tenant(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string) {
    await this.access.require(s.userId, 'viewer');
    const t = await this.platform.tenantDetail(tenantId);
    if (!t) throw new ProblemException(404, 'not-found', 'Not found');
    return { ...t, provisioning: await this.platform.provisioningOfTenant(tenantId) };
  }

  /* The company wizard: answers when the saga stops (done, or failed at a step that can be retried) */
  @Post('tenants') @Authenticated() @HttpCode(201)
  async create(@CurrentSession() s: RequestSession, @Body(new ZodPipe(wizardBody)) b: z.infer<typeof wizardBody>) {
    await this.access.require(s.userId, 'operator');
    try { return await this.provisioning.create(b, s.userId); }
    catch (e) { if (e instanceof SlugTakenError) throw new ProblemException(409, 'conflict', 'This short name is already used'); throw e; }
  }

  @Post('provisioning/:id/retry') @Authenticated() @HttpCode(200)
  async retry(@CurrentSession() s: RequestSession, @Param('id', id) runId: string) {
    await this.access.require(s.userId, 'operator');
    const r = await this.provisioning.retry(runId, s.userId);
    if (!r) throw new ProblemException(404, 'not-found', 'Not found');
    return r;
  }

  /* Lock (every user of the company loses access at once, data kept) or reactivate, always with a reason */
  @Put('tenants/:id/status') @Authenticated() @HttpCode(200)
  async status(@CurrentSession() s: RequestSession, @Param('id', id) tenantId: string, @Body(new ZodPipe(statusBody)) b: z.infer<typeof statusBody>) {
    await this.access.require(s.userId, 'operator');
    try {
      const snap = await this.platform.setTenantStatus(tenantId, b.status, b.reason, s.userId);
      await this.staff.record(s.userId, `company-${b.status === 'locked' ? 'locked' : 'activated'}`, { tenantId, reason: b.reason });
      return { status: b.status, accessMode: snap.accessMode };
    } catch (e) {
      if (e instanceof TenantStateError) throw new ProblemException(409, 'invalid-state', e.message);
      if ((e as Error).message?.includes('no result')) throw new ProblemException(404, 'not-found', 'Not found');
      throw e;
    }
  }
}
