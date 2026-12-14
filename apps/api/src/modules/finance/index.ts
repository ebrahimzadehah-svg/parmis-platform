import type { PaxModule } from '../../kernel/module';
import { FinanceService } from './application/finance.service';
import { FinanceController } from './http/finance.controller';
import { TreasuryService } from './application/treasury.service';
import { TreasuryController } from './http/treasury.controller';
import { financeTreasury } from './migrations/0079_finance_treasury';
import { BankReconciliationService } from './application/bank-reconciliation.service';
import { financeBankReconciliation } from './migrations/0080_finance_bank_reconciliation';
import { InvoiceService } from './application/invoice.service';
import { InvoiceController } from './http/invoice.controller';
import { financeInvoicing } from './migrations/0081_finance_invoicing';
import { PettyCashService } from './application/petty-cash.service';
import { PettyCashController } from './http/petty-cash.controller';
import { financePettyCash } from './migrations/0082_finance_petty_cash';
import { PaymentService } from './application/payment.service';
import { PaymentController } from './http/payment.controller';
import { financePayments } from './migrations/0083_finance_payments';
import { AmortizationService } from './application/amortization.service';
import { AmortizationController } from './http/amortization.controller';
import { financeAmortization } from './migrations/0084_finance_amortization';
import { ProjectCostService } from './application/project-cost.service';
import { ProjectCostController } from './http/project-cost.controller';
import { financeProjectCosts } from './migrations/0085_finance_project_costs';
import { YearEndService } from './application/year-end.service';
import { YearEndController } from './http/year-end.controller';
import { FxRevaluationService } from './application/fx-revaluation.service';
import { FxRevaluationController } from './http/fx-revaluation.controller';
import { financeFxRevaluation } from './migrations/0086_finance_fx_revaluation';
import { FixedAssetService } from './application/fixed-asset.service';
import { FixedAssetController } from './http/fixed-asset.controller';
import { financeFixedAssets } from './migrations/0087_finance_fixed_assets';
import { ProjectPnlService } from './application/project-pnl.service';
import { ProjectPnlController } from './http/project-pnl.controller';
import { BudgetService } from './application/budget.service';
import { BudgetController } from './http/budget.controller';
import { financeBudgets } from './migrations/0088_finance_budgets';
import { TaxReturnService } from './application/tax-return.service';
import { TaxReturnController } from './http/tax-return.controller';
import { financeTaxReturns } from './migrations/0089_finance_tax_returns';
import { FinanceOverviewService } from './application/overview.service';
import { FinanceOverviewController } from './http/overview.controller';
import { manifest } from './manifest';
import { financeLedger } from './migrations/0058_finance_ledger';
import { financeLineIntegrity } from './migrations/0064_finance_line_integrity';
import { financeLineTracking } from './migrations/0110_finance_line_tracking';
import { financeVoucherTemplates } from './migrations/0112_finance_voucher_templates';
import { financeChequeBooks } from './migrations/0117_finance_cheque_books';
import { financeGuarantees } from './migrations/0119_finance_guarantees';
import { financePosNetting } from './migrations/0120_finance_pos_netting';
import { financeLoans } from './migrations/0122_finance_loans';
import { financeAssetRegister } from './migrations/0125_finance_asset_register';
import { financeAssetLife } from './migrations/0128_finance_asset_life';
import { financePosReversal } from './migrations/0130_finance_pos_reversal';
import { financeChequeGuaranteeSteps } from './migrations/0133_finance_cheque_guarantee_steps';
import { financeBankGroups } from './migrations/0134_finance_bank_groups';
import { financeDiscountChequePrint } from './migrations/0136_finance_discount_cheque_print';
import { financePaymentStages } from './migrations/0138_finance_payment_stages';
import { financeAuditFixes } from './migrations/0139_finance_audit_fixes';
import { financePostingRoles } from './migrations/0141_finance_posting_roles';
import { financeLedgerGuards } from './migrations/0158_finance_ledger_guards';
import { financeEquipmentHireAccounts } from './migrations/0163_finance_equipment_hire_accounts';
import { financeHireAccountDetails } from './migrations/0166_finance_hire_account_details';
import { financeContractPositionAccounts } from './migrations/0176_finance_contract_position_accounts';
import { financeInvoiceSource } from './migrations/0180_finance_invoice_source';
import { LoanService } from './application/loan.service';
import { ForecastService } from './application/forecast.service';
import { PosService } from './application/pos.service';
import { NettingService } from './application/netting.service';
import { GuaranteeService } from './application/guarantee.service';
import { VoucherTemplateService } from './application/template.service';

/* Finance and accounting (ADR-050) */
export const financeModule: PaxModule = {
  manifest,
  controllers: [FinanceController, TreasuryController, InvoiceController, PettyCashController, PaymentController, AmortizationController, ProjectCostController, YearEndController, FxRevaluationController, FixedAssetController, ProjectPnlController, BudgetController, TaxReturnController, FinanceOverviewController],
  providers: [FinanceService, VoucherTemplateService, GuaranteeService, PosService, NettingService, LoanService, ForecastService, TreasuryService, BankReconciliationService, InvoiceService, PettyCashService, PaymentService, AmortizationService, ProjectCostService, YearEndService, FxRevaluationService, FixedAssetService, ProjectPnlService, BudgetService, TaxReturnService, FinanceOverviewService],
  migrations: { '0058_finance_ledger': financeLedger, '0064_finance_line_integrity': financeLineIntegrity, '0079_finance_treasury': financeTreasury, '0080_finance_bank_reconciliation': financeBankReconciliation, '0081_finance_invoicing': financeInvoicing, '0082_finance_petty_cash': financePettyCash, '0083_finance_payments': financePayments, '0084_finance_amortization': financeAmortization, '0085_finance_project_costs': financeProjectCosts, '0086_finance_fx_revaluation': financeFxRevaluation, '0087_finance_fixed_assets': financeFixedAssets, '0088_finance_budgets': financeBudgets, '0089_finance_tax_returns': financeTaxReturns, '0110_finance_line_tracking': financeLineTracking, '0112_finance_voucher_templates': financeVoucherTemplates, '0117_finance_cheque_books': financeChequeBooks, '0119_finance_guarantees': financeGuarantees, '0120_finance_pos_netting': financePosNetting, '0122_finance_loans': financeLoans, '0125_finance_asset_register': financeAssetRegister, '0128_finance_asset_life': financeAssetLife, '0130_finance_pos_reversal': financePosReversal, '0133_finance_cheque_guarantee_steps': financeChequeGuaranteeSteps, '0134_finance_bank_groups': financeBankGroups, '0136_finance_discount_cheque_print': financeDiscountChequePrint, '0138_finance_payment_stages': financePaymentStages, '0139_finance_audit_fixes': financeAuditFixes, '0141_finance_posting_roles': financePostingRoles, '0158_finance_ledger_guards': financeLedgerGuards, '0163_finance_equipment_hire_accounts': financeEquipmentHireAccounts, '0166_finance_hire_account_details': financeHireAccountDetails, '0176_finance_contract_position_accounts': financeContractPositionAccounts, '0180_finance_invoice_source': financeInvoiceSource },
};
