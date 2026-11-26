import type { PaxModule } from '../../kernel/module';
import { HealthController } from './http/health.controller';
import { manifest } from './manifest';
import { spikeMigrations } from './legacy-spike';

export const platformModule: PaxModule = {
  manifest,
  controllers: [HealthController],
  migrations: spikeMigrations,
};
