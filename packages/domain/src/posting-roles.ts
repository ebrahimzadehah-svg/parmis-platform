/* Posting roles (AUD-009 §5.2, ADR-090): the one vocabulary by which any module asks finance for a voucher through
   requestPosting. A module adds its roles here with their default account per standard; a company narrows them in
   fin_posting_roles. Neutral ground: contracts, procurement, inventory, equipment and payroll all use it. */
export type PostingRole =
  | 'contract-receivable' | 'contract-revenue' | 'contract-payable' | 'contract-cost'
  | 'retention-receivable' | 'retention-payable' | 'insurance-receivable' | 'insurance-payable'
  | 'advance-received' | 'advance-paid' | 'wht-receivable' | 'wht-payable' | 'vat-output' | 'vat-input'
  | 'other-deduction-receivable' | 'other-deduction-payable';

/* the default account of each role by the book's standard (a company changes them in its posting rules) */
export const DEFAULT_ROLE_ACCOUNTS: Record<'ir' | 'fr', Record<PostingRole, string>> = {
  ir: {
    'contract-receivable': '111205', 'contract-revenue': '411010', 'contract-payable': '211001', 'contract-cost': '511103',
    'retention-receivable': '111206', 'retention-payable': '211106', 'insurance-receivable': '111207', 'insurance-payable': '211109',
    'advance-received': '211202', 'advance-paid': '111502', 'wht-receivable': '111503', 'wht-payable': '211108',
    'vat-output': '211105', 'vat-input': '111305', 'other-deduction-receivable': '111301', 'other-deduction-payable': '211110',
  },
  /* France: the accounts of the present chart; retenue, avances and autoliquidation get their own accounts with the French
     posting rules (F-14) */
  fr: {
    'contract-receivable': '411000', 'contract-revenue': '704000', 'contract-payable': '401000', 'contract-cost': '604000',
    'retention-receivable': '467000', 'retention-payable': '467000', 'insurance-receivable': '467000', 'insurance-payable': '467000',
    'advance-received': '467000', 'advance-paid': '467000', 'wht-receivable': '467000', 'wht-payable': '467000',
    'vat-output': '445710', 'vat-input': '445660', 'other-deduction-receivable': '467000', 'other-deduction-payable': '467000',
  },
};
