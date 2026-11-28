import type { PaxModule } from '../../kernel/module';
import { QualityService } from './application/quality.service';
import { QualityRecordsService } from './application/quality-records.service';
import { QualityController } from './http/quality.controller';
import { manifest } from './manifest';
import { qualityCore } from './migrations/0056_quality_core';
import { qualityAudits } from './migrations/0057_quality_audits';

/* Quality assurance and control, a module of its own (ADR-049) */
export const qualityModule: PaxModule = {
  manifest,
  controllers: [QualityController],
  providers: [QualityService, QualityRecordsService],
  migrations: { '0056_quality_core': qualityCore, '0057_quality_audits': qualityAudits },
};
