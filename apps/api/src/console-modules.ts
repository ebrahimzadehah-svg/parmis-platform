/* Module set of the Platform Owner Console build (PHASE4_PLAN; ADR-028). The same modules as the customer application,
   so services, migrations and checks are shared, but:
   - no customer HTTP routes: every controller is removed except the health probe and the console's own
   - sessions are staff sessions: the identity module's resolver is removed, the console module provides StaffService
   The customer build (modules.ts) never contains the console module, so console routes do not exist there. */
import type { PaxModule } from './kernel/module';
import { SESSION_RESOLVER } from './kernel/tokens';
import { MODULES } from './modules';
import { consoleModule } from './modules/console';

const KEEP_HTTP = new Set(['platform']); // health
export const CONSOLE_MODULES: readonly PaxModule[] = [
  ...MODULES.map((m): PaxModule => ({
    ...m,
    controllers: KEEP_HTTP.has(m.manifest.id) ? m.controllers : [],
    providers: (m.providers ?? []).filter((p) => !(typeof p === 'object' && 'provide' in p && p.provide === SESSION_RESOLVER)),
  })),
  consoleModule,
];
