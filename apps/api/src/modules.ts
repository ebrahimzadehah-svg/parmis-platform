/* The modules this build contains, in any order (the registry sorts by dependency). */
import type { PaxModule } from './kernel/module';
import { platformModule } from './modules/platform';

export const MODULES: readonly PaxModule[] = [platformModule];
