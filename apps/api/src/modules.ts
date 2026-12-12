/* The modules this build contains, in any order (the registry sorts by dependency). */
import type { PaxModule } from './kernel/module';
import { aiModule } from './modules/ai';
import { auditModule } from './modules/audit';
import { companyCoreModule } from './modules/company-core';
import { identityModule } from './modules/identity';
import { jobsModule } from './modules/jobs';
import { notificationModule } from './modules/notification';
import { numberingModule } from './modules/numbering';
import { documentsModule } from './modules/documents';
import { siteModule } from './modules/site';
import { hseQualityModule } from './modules/hse-quality';
import { workflowModule } from './modules/workflow';
import { platformModule } from './modules/platform';
import { projectControlsModule } from './modules/project-controls';
import { formsModule } from './modules/forms';
import { qualityModule } from './modules/quality';
import { engineeringModule } from './modules/engineering';
import { financeModule } from './modules/finance';
import { hrModule } from './modules/hr';
import { libraryModule } from './modules/library';
import { staffModule } from './modules/staff';
import { contractsModule } from './modules/contracts';
import { correspondenceModule } from './modules/correspondence';
import { inventoryModule } from './modules/inventory';
import { procurementModule } from './modules/procurement';
import { equipmentModule } from './modules/equipment';

export const MODULES: readonly PaxModule[] = [platformModule, auditModule, identityModule, companyCoreModule, jobsModule, numberingModule, notificationModule, documentsModule, workflowModule, libraryModule, formsModule, staffModule, aiModule, projectControlsModule, siteModule, hseQualityModule, qualityModule, financeModule, hrModule, engineeringModule, contractsModule, inventoryModule, procurementModule, correspondenceModule, equipmentModule];
