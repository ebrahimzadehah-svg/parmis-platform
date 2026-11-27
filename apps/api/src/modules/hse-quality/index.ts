import type { PaxModule } from '../../kernel/module';
import { HseService } from './application/hse.service';
import { HseController } from './http/hse.controller';
import { manifest } from './manifest';
import { hseCore } from './migrations/0041_hse_core';
import { hseCategory } from './migrations/0042_hse_category';

export const hseQualityModule: PaxModule = {
  manifest,
  controllers: [HseController],
  providers: [HseService],
  migrations: { '0041_hse-quality_core': hseCore, '0042_hse-quality_category': hseCategory },
};
