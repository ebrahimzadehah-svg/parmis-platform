/* Console: system health, usage, security and releases (ADR-043 console). Everything here is infrastructure or control-plane
   data reached through public APIs: queue and event delivery counts by kind (jobs), sign-in counts (identity), usage
   against limits and module adoption (platform), audit chain integrity (audit). No company's operational record, no
   e-mail, IP address, payload or error text is ever read or returned (architecture test: the console reads no customer
   operational data). Every staff role may read; checking the audit chains is logged. */
import { Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { Authenticated } from '../../../kernel/access';
import { BOOT_INFO, type BootInfo } from '../../../kernel/boot-info';
import { CurrentSession, type RequestSession } from '../../../kernel/request-context';
import { AuditService } from '../../audit/public-api';
import { IdentityService } from '../../identity/public-api';
import { OutboxService, QueueService } from '../../jobs/public-api';
import { PlatformService, StaffService } from '../../platform/public-api';
import { ConsoleAccess } from '../application/access';

@Controller('v1/console/system')
export class SystemController {
  constructor(
    @Inject(ConsoleAccess) private readonly access: ConsoleAccess,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(StaffService) private readonly staff: StaffService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(BOOT_INFO) private readonly boot: BootInfo,
  ) {}

  /* Background work, event delivery, sign-in security and PAX Intelligence, in one read */
  @Get('health') @Authenticated({ self: true })
  async health(@CurrentSession() s: RequestSession) {
    await this.access.require(s.userId, 'viewer');
    const [queue, outbox, security, aiOn] = await Promise.all([this.queue.health(), this.outbox.health(), this.identity.securityStats(), this.platform.flagOnCount('ai.enabled')]);
    const aiModule = this.boot.modules.find((m) => m.startsWith('ai@')) ?? null;
    return {
      release: this.boot.release, bootAt: this.boot.bootAt, node: process.version, uptimeS: Math.round(process.uptime()),
      queue, outbox, security,
      /* ADR-019: no provider adapter exists in the code and no AI tool is registered; the switch is a per-company flag */
      ai: { module: aiModule, providers: [] as string[], tools: 0, companiesSwitchedOn: aiOn },
    };
  }

  @Get('usage') @Authenticated({ self: true })
  async usage(@CurrentSession() s: RequestSession) {
    await this.access.require(s.userId, 'viewer');
    return { items: await this.platform.usage() };
  }

  @Get('releases') @Authenticated({ self: true })
  async releases(@CurrentSession() s: RequestSession) {
    await this.access.require(s.userId, 'viewer');
    return { current: { release: this.boot.release, bootAt: this.boot.bootAt, modules: this.boot.modules }, items: await this.platform.releases() };
  }

  /* Module readiness: which companies have each module (the catalogue and the product map are read by the page) */
  @Get('modules') @Authenticated({ self: true })
  async modules(@CurrentSession() s: RequestSession) {
    await this.access.require(s.userId, 'viewer');
    return { adoption: await this.platform.moduleAdoption(), running: this.boot.modules };
  }

  /* Recompute every company's sealed audit chain and report only whether it is intact (no audit event is returned) */
  @Post('audit-check') @Authenticated({ self: true }) @HttpCode(200)
  async auditCheck(@CurrentSession() s: RequestSession) {
    await this.access.require(s.userId, 'viewer');
    const tenants = (await this.platform.listTenants()).filter((t) => t.status !== 'deleted');
    const items = [];
    for (const t of tenants) items.push({ tenantId: t.id, name: t.name, ...(await this.audit.verify(t.id)) });
    await this.staff.record(s.userId, 'audit-checked', { companies: items.length, broken: items.filter((i) => !i.ok).length });
    return { checkedAt: new Date().toISOString(), items };
  }
}
