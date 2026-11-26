import type { PaxModule } from '../../kernel/module';
import { MEMBERSHIP_DIRECTORY, MEMBERSHIP_SINK, PERMISSION_ENGINE } from '../../kernel/tokens';
import { AuthzService } from './application/authz.service';
import { CompanyService } from './application/company.service';
import { CompanyController } from './http/company.controller';
import { manifest } from './manifest';
import { companyCoreTables } from './migrations/0006_company-core_core';

export const companyCoreModule: PaxModule = {
  manifest,
  controllers: [CompanyController],
  providers: [
    AuthzService, CompanyService,
    { provide: PERMISSION_ENGINE, useExisting: AuthzService },
    { provide: MEMBERSHIP_SINK, useExisting: CompanyService },
    { provide: MEMBERSHIP_DIRECTORY, useExisting: CompanyService },
  ],
  migrations: { '0006_company-core_core': companyCoreTables },
};
