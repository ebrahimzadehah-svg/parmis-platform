import type { PaxModule } from '../../kernel/module';
import { CorrespondenceService } from './application/correspondence.service';
import { CorrespondenceController } from './http/correspondence.controller';
import { manifest } from './manifest';
import { correspondenceCore } from './migrations/0144_correspondence_core';

/* Correspondence and secretariat, a module of its own (ADR-091) */
export const correspondenceModule: PaxModule = {
  manifest,
  controllers: [CorrespondenceController],
  providers: [CorrespondenceService],
  migrations: { '0144_correspondence_core': correspondenceCore },
};
