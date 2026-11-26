import type { PaxModule } from '../../kernel/module';
import { ENTITLEMENT_SOURCE } from '../../kernel/tokens';
import { PlatformService } from './application/platform.service';
import { HealthController } from './http/health.controller';
import { manifest } from './manifest';
import { spikeMigrations } from './legacy-spike';
import { platformCore } from './migrations/0004_platform_core';
import { platformRiskModule } from './migrations/0011_platform_risk_module';

export const platformModule: PaxModule = {
  manifest,
  controllers: [HealthController],
  providers: [PlatformService, { provide: ENTITLEMENT_SOURCE, useExisting: PlatformService }],
  migrations: { ...spikeMigrations, '0004_platform_core': platformCore, '0011_platform_risk_module': platformRiskModule },
};
