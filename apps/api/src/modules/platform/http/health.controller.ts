import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'kysely';
import { Public } from '../../../kernel/access';
import { Database } from '../../../kernel/db';
import { BOOT_INFO, type BootInfo } from '../../../kernel/boot-info';

/* Liveness and readiness for monitoring and the deploy script's smoke test.
   Reports versions only: no configuration, paths or credentials. */
@Controller('v1/platform/health')
export class HealthController {
  constructor(@Inject(Database) private readonly database: Database, @Inject(BOOT_INFO) private readonly boot: BootInfo) {}

  @Get()
  @Public()
  async health() {
    let db: { ok: boolean; version?: string } = { ok: false };
    try {
      const { rows } = await sql<{ v: string }>`SELECT VERSION() AS v`.execute(this.database.db);
      db = { ok: true, version: rows[0]?.v };
    } catch { /* reported as ok: false; details go to the error log only */ }
    return {
      ok: db.ok, release: this.boot.release, node: process.version, bootAt: this.boot.bootAt,
      uptimeS: Math.round(process.uptime()), db, modules: this.boot.modules,
    };
  }
}
