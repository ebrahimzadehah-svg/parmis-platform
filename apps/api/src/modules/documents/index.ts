import type { PaxModule } from '../../kernel/module';
import { DocumentsService } from './application/documents.service';
import { DocumentsController } from './http/documents.controller';
import { manifest } from './manifest';
import { documentsCore } from './migrations/0037_documents_core';

export const documentsModule: PaxModule = {
  manifest,
  controllers: [DocumentsController],
  providers: [DocumentsService],
  migrations: { '0037_documents_core': documentsCore },
  cronTasks: [{ name: 'documents.clean', everyMinutes: 30, run: async (get) => { await get<DocumentsService>(DocumentsService).clean(Date.now() + 20_000); } }],
};
