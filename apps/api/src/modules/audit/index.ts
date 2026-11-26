import type { PaxModule } from '../../kernel/module';
import { AuditService } from './application/audit.service';
import { manifest } from './manifest';
import { auditTables } from './migrations/0003_audit_tables';

export const auditModule: PaxModule = {
  manifest,
  providers: [AuditService],
  auditMigrations: (schema) => ({ '0003_audit_tables': auditTables(schema) }),
  cronTasks: [{ name: 'audit.seal', everyMinutes: 1, run: async (get) => { await get<AuditService>(AuditService).sealAll(Date.now() + 15_000); } }],
};
