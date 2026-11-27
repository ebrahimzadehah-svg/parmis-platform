import type { PaxModule } from '../../kernel/module';
import { MEMBERSHIP_DIRECTORY, MEMBERSHIP_SINK, PERMISSION_ENGINE } from '../../kernel/tokens';
import { AuthzService } from './application/authz.service';
import { CompanyService } from './application/company.service';
import { RoleTemplateService } from './application/role-template.service';
import { CompanyController } from './http/company.controller';
import { manifest } from './manifest';
import { companyCoreTables } from './migrations/0006_company-core_core';
import { companyCoreUserSettings } from './migrations/0013_company-core_user_settings';
import { companyCoreContractScope } from './migrations/0021_company-core_contract_scope';

export const companyCoreModule: PaxModule = {
  manifest,
  controllers: [CompanyController],
  providers: [
    AuthzService, CompanyService, RoleTemplateService,
    { provide: PERMISSION_ENGINE, useExisting: AuthzService },
    { provide: MEMBERSHIP_SINK, useExisting: CompanyService },
    { provide: MEMBERSHIP_DIRECTORY, useExisting: CompanyService },
  ],
  /* roles that follow their templates pick up new module permissions (PERMISSION_MODEL 6-1) */
  cronTasks: [{ name: 'company-core.role-templates', everyMinutes: 10, run: async (get) => { await get<RoleTemplateService>(RoleTemplateService).syncAll(); } }],
  migrations: { '0006_company-core_core': companyCoreTables, '0013_company-core_user_settings': companyCoreUserSettings, '0021_company-core_contract_scope': companyCoreContractScope },
};
