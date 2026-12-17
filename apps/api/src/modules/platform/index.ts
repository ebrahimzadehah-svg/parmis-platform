import { platformQuality } from './migrations/0055_platform_quality';
import type { PaxModule } from '../../kernel/module';
import { ENTITLEMENT_SOURCE } from '../../kernel/tokens';
import { CatalogueService } from './application/catalogue.service';
import { PlatformService } from './application/platform.service';
import { StaffService } from './application/staff.service';
import { HealthController } from './http/health.controller';
import { manifest } from './manifest';
import { spikeMigrations } from './legacy-spike';
import { platformCore } from './migrations/0004_platform_core';
import { platformRiskModule } from './migrations/0011_platform_risk_module';
import { platformStaff } from './migrations/0014_platform_staff';
import { platformProvisioning } from './migrations/0015_platform_provisioning';
import { platformProvisioningColumn } from './migrations/0016_platform_provisioning_column';
import { platformFlexibleCatalogue } from './migrations/0017_platform_flexible_catalogue';
import { platformEnterpriseCatalogue } from './migrations/0030_platform_enterprise_catalogue';
import { platformReleases } from './migrations/0035_platform_releases';
import { platformRateWindows } from './migrations/0060_platform_rate_windows';
import { platformLibrary } from './migrations/0061_platform_library';
import { platformLibraryModule } from './migrations/0063_platform_library_module';
import { platformLibraryForms } from './migrations/0065_platform_library_forms';
import { platformLibraryProcedures } from './migrations/0066_platform_library_procedures';
import { platformLibraryRecall } from './migrations/0067_platform_library_recall';
import { platformStaffModule } from './migrations/0070_platform_staff_module';
import { platformTaxRules } from './migrations/0201_platform_tax_rules';
import { platformReferenceData } from './migrations/0131_platform_reference_data';
import { platformLibraryLegal } from './migrations/0197_platform_library_legal';
import { GlobalLibraryService } from './application/library.service';

export const platformModule: PaxModule = {
  manifest,
  controllers: [HealthController],
  providers: [PlatformService, CatalogueService, StaffService, GlobalLibraryService, { provide: ENTITLEMENT_SOURCE, useExisting: PlatformService }],
  migrations: { ...spikeMigrations, '0004_platform_core': platformCore, '0011_platform_risk_module': platformRiskModule, '0014_platform_staff': platformStaff, '0015_platform_provisioning': platformProvisioning, '0016_platform_provisioning_column': platformProvisioningColumn, '0017_platform_flexible_catalogue': platformFlexibleCatalogue, '0030_platform_enterprise_catalogue': platformEnterpriseCatalogue, '0035_platform_releases': platformReleases, '0055_platform_quality': platformQuality, '0060_platform_rate_windows': platformRateWindows, '0061_platform_library': platformLibrary, '0063_platform_library_module': platformLibraryModule, '0065_platform_library_forms': platformLibraryForms, '0066_platform_library_procedures': platformLibraryProcedures, '0067_platform_library_recall': platformLibraryRecall, '0070_platform_staff_module': platformStaffModule, '0131_platform_reference_data': platformReferenceData, '0197_platform_library_legal': platformLibraryLegal, '0201_platform_tax_rules': platformTaxRules },
};
