import type { PaxModule } from '../../kernel/module';
import { SESSION_RESOLVER } from '../../kernel/tokens';
import { StaffService } from '../platform/public-api';
import { CatalogueController } from './http/catalogue.controller';
import { ConsoleController } from './http/console.controller';
import { ConsoleAuthController } from './http/console-auth.controller';
import { manifest } from './manifest';
import { ConsoleAccess } from './application/access';
import { ProvisioningService } from './application/provisioning.service';

/* In the console build the sessions are staff sessions (console-modules.ts removes the customer resolver) */
export const consoleModule: PaxModule = {
  manifest,
  controllers: [ConsoleAuthController, ConsoleController, CatalogueController],
  providers: [ConsoleAccess, ProvisioningService, { provide: SESSION_RESOLVER, useExisting: StaffService }],
};
