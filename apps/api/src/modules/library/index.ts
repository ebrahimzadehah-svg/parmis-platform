import type { PaxModule } from '../../kernel/module';
import type { RecallNotice } from '../platform/public-api';
import { LibraryService } from './application/library.service';
import { LibraryTargets } from './application/targets';
import { LibraryController } from './http/library.controller';
import { manifest } from './manifest';
import { libraryCore } from './migrations/0062_library_core';

export const libraryModule: PaxModule = { manifest, controllers: [LibraryController], providers: [LibraryTargets, LibraryService], migrations: { '0062_library_core': libraryCore },
  jobHandlers: {
    /* AUD-LIB-004: tell one company that a version it adopted was recalled */
    'library.recall-notify': async (c) => { await c.get<LibraryService>(LibraryService).notifyRecall(c.ctx, c.payload as RecallNotice); },
  },
};
