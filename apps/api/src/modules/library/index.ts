import type { PaxModule } from '../../kernel/module';
import { LibraryService } from './application/library.service';
import { LibraryTargets } from './application/targets';
import { LibraryController } from './http/library.controller';
import { manifest } from './manifest';
import { libraryCore } from './migrations/0062_library_core';

export const libraryModule: PaxModule = { manifest, controllers: [LibraryController], providers: [LibraryTargets, LibraryService], migrations: { '0062_library_core': libraryCore } };
