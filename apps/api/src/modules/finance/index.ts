import type { PaxModule } from '../../kernel/module';
import { FinanceService } from './application/finance.service';
import { FinanceController } from './http/finance.controller';
import { manifest } from './manifest';
import { financeLedger } from './migrations/0058_finance_ledger';
import { financeLineIntegrity } from './migrations/0064_finance_line_integrity';

/* Finance and accounting (ADR-050) */
export const financeModule: PaxModule = {
  manifest,
  controllers: [FinanceController],
  providers: [FinanceService],
  migrations: { '0058_finance_ledger': financeLedger, '0064_finance_line_integrity': financeLineIntegrity },
};
