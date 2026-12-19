import type { PaxModule } from '../../kernel/module';
import { ContractsService } from './application/contracts.service';
import { ContractsController } from './http/contracts.controller';
import { ClaimsService } from './application/claims.service';
import { ClaimsController } from './http/claims.controller';
import { contractsClaims } from './migrations/0211_contracts_claims';
import { manifest } from './manifest';
import { contractsCore } from './migrations/0142_contracts_core';
import { contractsEditors } from './migrations/0143_contracts_editors';
import { contractsBilling } from './migrations/0168_contracts_billing';
import { contractsSiteSnapshot } from './migrations/0170_contracts_site_snapshot';
import { contractsClientDecision } from './migrations/0173_contracts_client_decision';
import { contractsPositions } from './migrations/0177_contracts_positions';
import { contractsAdvances } from './migrations/0184_contracts_advances';
import { contractsReleases } from './migrations/0183_contracts_releases';
import { contractsClearances } from './migrations/0187_contracts_clearances';
import { contractsReleaseMethods } from './migrations/0190_contracts_release_methods';
import { contractsAdvanceGuarantee } from './migrations/0191_contracts_advance_guarantee';
import { contractsClearanceScope } from './migrations/0193_contracts_clearance_scope';

/* Contracts and progress certificates, a module of its own (ADR-090) */
export const contractsModule: PaxModule = {
  manifest,
  controllers: [ContractsController, ClaimsController],
  providers: [ContractsService, ClaimsService],
  migrations: { '0142_contracts_core': contractsCore, '0143_contracts_editors': contractsEditors, '0168_contracts_billing': contractsBilling, '0170_contracts_site_snapshot': contractsSiteSnapshot, '0173_contracts_client_decision': contractsClientDecision, '0177_contracts_positions': contractsPositions, '0183_contracts_releases': contractsReleases, '0184_contracts_advances': contractsAdvances, '0187_contracts_clearances': contractsClearances, '0190_contracts_release_methods': contractsReleaseMethods, '0191_contracts_advance_guarantee': contractsAdvanceGuarantee, '0193_contracts_clearance_scope': contractsClearanceScope, '0211_contracts_claims': contractsClaims },
};
