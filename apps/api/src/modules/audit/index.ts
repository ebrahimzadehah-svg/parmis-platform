import type { PaxModule } from '../../kernel/module';
import { manifest } from './manifest';
import { auditTables } from './migrations/0003_audit_tables';

export const auditModule: PaxModule = {
  manifest,
  auditMigrations: (schema) => ({ '0003_audit_tables': auditTables(schema) }),
};
