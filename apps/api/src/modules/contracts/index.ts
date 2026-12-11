import type { PaxModule } from '../../kernel/module';
import { ContractsService } from './application/contracts.service';
import { ContractsController } from './http/contracts.controller';
import { manifest } from './manifest';
import { contractsCore } from './migrations/0142_contracts_core';

/* Contracts and progress certificates, a module of its own (ADR-090) */
export const contractsModule: PaxModule = {
  manifest,
  controllers: [ContractsController],
  providers: [ContractsService],
  migrations: { '0142_contracts_core': contractsCore },
};
