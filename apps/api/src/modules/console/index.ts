import type { PaxModule } from '../../kernel/module';
import { SESSION_RESOLVER } from '../../kernel/tokens';
import { StaffService } from '../platform/public-api';
import { CatalogueController } from './http/catalogue.controller';
import { StaffController } from './http/staff.controller';
import { SystemController } from './http/system.controller';
import { LibraryConsoleController } from './http/library.controller';
import { StaffAdminService } from './application/staff-admin.service';
import { ConsoleController } from './http/console.controller';
import { ConsoleAuthController } from './http/console-auth.controller';
import { manifest } from './manifest';
import { ConsoleAccess } from './application/access';
import { ProvisioningService } from './application/provisioning.service';

/* In the console build the sessions are staff sessions (console-modules.ts removes the customer resolver) */
export const consoleModule: PaxModule = {
  manifest,
  controllers: [ConsoleAuthController, ConsoleController, CatalogueController, StaffController, SystemController, LibraryConsoleController],
  providers: [ConsoleAccess, ProvisioningService, StaffAdminService, { provide: SESSION_RESOLVER, useExisting: StaffService }],
};
