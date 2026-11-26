import type { PaxModule } from '../../kernel/module';
import { SESSION_RESOLVER } from '../../kernel/tokens';
import { StaffService } from '../platform/public-api';
import { ConsoleController } from './http/console.controller';
import { ConsoleAuthController } from './http/console-auth.controller';
import { manifest } from './manifest';

/* In the console build the sessions are staff sessions (console-modules.ts removes the customer resolver) */
export const consoleModule: PaxModule = {
  manifest,
  controllers: [ConsoleAuthController, ConsoleController],
  providers: [{ provide: SESSION_RESOLVER, useExisting: StaffService }],
};
