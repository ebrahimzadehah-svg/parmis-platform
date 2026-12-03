import type { PaxModule } from '../../kernel/module';
import { MEMBERSHIP_DIRECTORY, MEMBERSHIP_SINK, PERMISSION_ENGINE } from '../../kernel/tokens';
import { AuthzService } from './application/authz.service';
import { CompanyService } from './application/company.service';
import { RoleTemplateService } from './application/role-template.service';
import { StructureService } from './application/structure.service';
import { StructureController } from './http/structure.controller';
import { CompanyController } from './http/company.controller';
import { manifest } from './manifest';
import { companyCoreTables } from './migrations/0006_company-core_core';
import { companyCoreUserSettings } from './migrations/0013_company-core_user_settings';
import { companyCoreContractScope } from './migrations/0021_company-core_contract_scope';
import { companyCoreOperations } from './migrations/0031_company-core_operations';
import { companyCoreProfiles } from './migrations/0043_company-core_profiles';
import { ProfileService } from './application/profile.service';
import { ProfileController } from './http/profile.controller';
import { CalendarService } from './application/calendar.service';
import { PeopleDirectory } from './application/people-directory';
import { CalendarController } from './http/calendar.controller';
import { companyWorkCalendars } from './migrations/0047_company-core_work_calendars';
import { companyLineManager } from './migrations/0068_company-core_line_manager';

export const companyCoreModule: PaxModule = {
  manifest,
  controllers: [CompanyController, StructureController, ProfileController, CalendarController],
  providers: [
    AuthzService, CompanyService, RoleTemplateService, StructureService, ProfileService, CalendarService, PeopleDirectory,
    { provide: PERMISSION_ENGINE, useExisting: AuthzService },
    { provide: MEMBERSHIP_SINK, useExisting: CompanyService },
    { provide: MEMBERSHIP_DIRECTORY, useExisting: CompanyService },
  ],
  /* roles that follow their templates pick up new module permissions (PERMISSION_MODEL 6-1) */
  cronTasks: [{ name: 'company-core.role-templates', everyMinutes: 10, run: async (get) => { await get<RoleTemplateService>(RoleTemplateService).syncAll(); } }],
  migrations: { '0006_company-core_core': companyCoreTables, '0013_company-core_user_settings': companyCoreUserSettings, '0021_company-core_contract_scope': companyCoreContractScope, '0031_company-core_operations': companyCoreOperations, '0043_company-core_profiles': companyCoreProfiles, '0047_company-core_calendars': companyWorkCalendars, '0068_company-core_line_manager': companyLineManager },
};
