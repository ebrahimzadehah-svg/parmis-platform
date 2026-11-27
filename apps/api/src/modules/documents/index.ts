import type { PaxModule } from '../../kernel/module';
import { DocumentsService } from './application/documents.service';
import { DocumentsController } from './http/documents.controller';
import { manifest } from './manifest';
import { documentsCore } from './migrations/0037_documents_core';
import { documentsEvidence } from './migrations/0050_documents_evidence';

export const documentsModule: PaxModule = {
  manifest,
  controllers: [DocumentsController],
  providers: [DocumentsService],
  migrations: { '0037_documents_core': documentsCore, '0050_documents_evidence': documentsEvidence },
  cronTasks: [{ name: 'documents.clean', everyMinutes: 30, run: async (get) => { await get<DocumentsService>(DocumentsService).clean(Date.now() + 20_000); } }],
};
