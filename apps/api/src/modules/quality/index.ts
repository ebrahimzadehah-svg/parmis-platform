import type { PaxModule } from '../../kernel/module';
import { QualityService } from './application/quality.service';
import { QualityController } from './http/quality.controller';
import { manifest } from './manifest';
import { qualityCore } from './migrations/0056_quality_core';

/* Quality assurance and control, a module of its own (ADR-049) */
export const qualityModule: PaxModule = {
  manifest,
  controllers: [QualityController],
  providers: [QualityService],
  migrations: { '0056_quality_core': qualityCore },
};
