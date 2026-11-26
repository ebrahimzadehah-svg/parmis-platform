/* Setting up a customer company from the console (SUBSCRIPTION_MODEL 6; PHASE4_PLAN 4.2), as a saga of idempotent steps
   recorded in plat_provisioning_runs: tenant -> subscription -> admin -> company -> activate -> welcome. A failed step is
   retried from where it stopped; the company becomes active only after its workspace exists, and the administrator is
   e-mailed only after that. The console orchestrates through the modules' public APIs; it touches no table itself. */
import { Inject, Injectable } from '@nestjs/common';
import { appOrigin } from '../../../kernel/env';
import { CompanyService } from '../../company-core/public-api';
import { appLink, IdentityService } from '../../identity/public-api';
import { PlatformService, StaffService } from '../../platform/public-api';

export interface CompanyWizard {
  name: string; legalName?: string; slug: string; kind: 'customer' | 'internal' | 'demo' | 'sandbox';
  country: string; locale: 'fa' | 'en' | 'fr'; timezone: string; currency: string;
  items: { code: string; quantity?: number }[];
  admin: { email: string; name: string };
}
interface RunInput extends CompanyWizard { adminUserId?: string; adminCreated?: boolean }

const STEPS = ['tenant', 'subscription', 'admin', 'company', 'activate', 'welcome'] as const;
type Step = (typeof STEPS)[number];
export class SlugTakenError extends Error { constructor() { super('slug taken'); this.name = 'SlugTakenError'; } }

@Injectable()
export class ProvisioningService {
  constructor(
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(StaffService) private readonly staff: StaffService,
  ) {}

  async create(input: CompanyWizard, staffId: string) {
    if (await this.platform.tenantBySlug(input.slug)) throw new SlugTakenError();
    const runId = await this.platform.startProvisioning(input, staffId);
    await this.staff.record(staffId, 'company-setup-started', { runId, slug: input.slug, name: input.name });
    return this.run(runId, staffId);
  }

  async retry(runId: string, staffId: string) {
    const r = await this.platform.provisioningRun(runId);
    if (!r || r.status !== 'failed') return r;
    await this.platform.provisioningProgress(runId, { status: 'running', error: null, retry: true });
    await this.staff.record(staffId, 'company-setup-retried', { runId, step: r.step });
    return this.run(runId, staffId);
  }

  private async run(runId: string, staffId: string) {
    let r = (await this.platform.provisioningRun(runId))!;
    const input = r.input as RunInput;
    let tenantId = r.tenantId;
    for (const step of STEPS.slice(STEPS.indexOf(r.step as Step))) {
      try {
        await this.platform.provisioningProgress(runId, { step });
        switch (step) {
          case 'tenant':
            if (!tenantId) {
              tenantId = await this.platform.createTenant({ slug: input.slug, displayName: input.name, kind: input.kind, country: input.country, locale: input.locale, timezone: input.timezone, currency: input.currency, createdVia: 'console' }, staffId);
              await this.platform.provisioningProgress(runId, { tenantId });
            }
            break;
          case 'subscription':
            if (!(await this.platform.tenantDetail(tenantId!))?.subscription) await this.platform.subscribe(tenantId!, input.items, 'active', 'console onboarding', staffId);
            break;
          case 'admin':
            if (!input.adminUserId) {
              const a = await this.identity.ensureAdminAccount(input.admin.email, input.admin.name);
              input.adminUserId = a.userId; input.adminCreated = a.created;
              await this.platform.provisioningProgress(runId, { input });
            }
            break;
          case 'company':
            try {
              await this.company.setupCompany(tenantId!, { name: input.name, legalName: input.legalName, country: input.country, currency: input.currency, locale: input.locale, timezone: input.timezone }, input.adminUserId!);
            } catch (e) {
              if ((e as { slug?: string }).slug !== 'conflict') throw e; // already set up by an earlier attempt
            }
            break;
          case 'activate':
            if ((await this.platform.tenantDetail(tenantId!))?.status === 'provisioning') await this.platform.activateTenant(tenantId!, 'console onboarding complete', staffId);
            break;
          case 'welcome':
            await this.identity.sendAdminWelcome(input.adminUserId!, input.adminCreated === true, appLink(appOrigin(), 'reset-password'), input.name);
            break;
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        await this.platform.provisioningProgress(runId, { status: 'failed', error: `${step}: ${message}` });
        await this.staff.record(staffId, 'company-setup-failed', { runId, step, error: message.slice(0, 200) });
        return this.platform.provisioningRun(runId);
      }
    }
    await this.platform.provisioningProgress(runId, { status: 'done', step: 'welcome' });
    await this.staff.record(staffId, 'company-setup-done', { runId, tenantId });
    r = (await this.platform.provisioningRun(runId))!;
    return r;
  }
}
