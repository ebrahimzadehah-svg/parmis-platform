import type { PaxModule } from '../../kernel/module';
import { HseService } from './application/hse.service';
import { IncidentService } from './application/incident.service';
import { InvestigationService } from './application/investigation.service';
import { HseController } from './http/hse.controller';
import { manifest } from './manifest';
import { hseCore } from './migrations/0041_hse_core';
import { hseCategory } from './migrations/0042_hse_category';
import { hseCase } from './migrations/0044_hse_case';
import { hseInvestigation } from './migrations/0045_hse_investigation';

export const hseQualityModule: PaxModule = {
  manifest,
  controllers: [HseController],
  providers: [HseService, InvestigationService, IncidentService],
  migrations: { '0041_hse-quality_core': hseCore, '0042_hse-quality_category': hseCategory, '0044_hse-quality_case': hseCase, '0045_hse-quality_investigation': hseInvestigation },
};
