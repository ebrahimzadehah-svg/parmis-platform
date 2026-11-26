/* The modules this build contains, in any order (the registry sorts by dependency). */
import type { PaxModule } from './kernel/module';
import { aiModule } from './modules/ai';
import { auditModule } from './modules/audit';
import { companyCoreModule } from './modules/company-core';
import { identityModule } from './modules/identity';
import { platformModule } from './modules/platform';

export const MODULES: readonly PaxModule[] = [platformModule, auditModule, identityModule, companyCoreModule, aiModule];
