import type { PaxModule } from '../../kernel/module';
import { HseService } from './application/hse.service';
import { IncidentService } from './application/incident.service';
import { HseController } from './http/hse.controller';
import { manifest } from './manifest';
import { hseCore } from './migrations/0041_hse_core';
import { hseCategory } from './migrations/0042_hse_category';
import { hseCase } from './migrations/0044_hse_case';

export const hseQualityModule: PaxModule = {
  manifest,
  controllers: [HseController],
  providers: [HseService, IncidentService],
  migrations: { '0041_hse-quality_core': hseCore, '0042_hse-quality_category': hseCategory, '0044_hse-quality_case': hseCase },
};
