/* Posting roles (AUD-009 §5.2, ADR-090): the one vocabulary by which any module asks finance for a voucher through
   requestPosting. A module adds its roles here with their default account per standard; a company narrows them in
   fin_posting_roles. Neutral ground: contracts, procurement, inventory, equipment and payroll all use it. */
export type PostingRole =
  | 'contract-receivable' | 'contract-revenue' | 'contract-payable' | 'contract-cost'
  | 'retention-receivable' | 'retention-payable' | 'insurance-receivable' | 'insurance-payable'
  | 'advance-received' | 'advance-paid' | 'wht-receivable' | 'wht-payable' | 'vat-output' | 'vat-input'
  | 'other-deduction-receivable' | 'other-deduction-payable'
  /* inventory and procurement (INVENTORY-PURCHASING.md scenarios A-G): the stock, goods in transit, received not yet
     invoiced (the clearing account the invoice later empties), what is issued to a project, and the count's difference */
  | 'inventory' | 'goods-in-transit' | 'grni-clearing' | 'inventory-consumption' | 'inventory-adjustment'
  /* equipment (ADR-095): the monthly internal hire of the company's own machines: the project's cost (project detail) against
     its recovery by the equipment unit (machine detail). Both are expense accounts, so the company's result is unchanged
     and no revenue is made inside one legal entity; the project carries the cost */
  | 'equipment-hire-cost' | 'equipment-hire-recovery'
  /* contracts (F-11b §4.4, output method): work done not billed yet (an asset) or billed ahead of the work (a liability) */
  | 'contract-asset' | 'contract-liability'
  /* deposits (C-08): a subcontractor's deposit set against a debt of theirs to us (its other receivable), a deposit
     forfeited (kept by us, or lost to the client: other operating income and expense), and the insurance deposit paid
     to social security for the subcontractor (note to article 38) */
  | 'deposit-offset' | 'deposit-forfeit' | 'ssa-payable';

/* the default account of each role by the book's standard (a company changes them in its posting rules) */
export const DEFAULT_ROLE_ACCOUNTS: Record<'ir' | 'fr', Record<PostingRole, string>> = {
  ir: {
    'contract-receivable': '111205', 'contract-revenue': '411010', 'contract-payable': '211001', 'contract-cost': '511103',
    'retention-receivable': '111206', 'retention-payable': '211106', 'insurance-receivable': '111207', 'insurance-payable': '211109',
    'advance-received': '211202', 'advance-paid': '111502', 'wht-receivable': '111503', 'wht-payable': '211108',
    'vat-output': '211105', 'vat-input': '111305', 'other-deduction-receivable': '111301', 'other-deduction-payable': '211110',
    'inventory': '111401', 'goods-in-transit': '111402', 'grni-clearing': '211101', 'inventory-consumption': '511102', 'inventory-adjustment': '411202',
    'equipment-hire-cost': '511111', 'equipment-hire-recovery': '511112',
    'contract-asset': '111208', 'contract-liability': '211203',
    'deposit-offset': '111301', 'deposit-forfeit': '411204', 'ssa-payable': '211103',
  },
  /* France: the accounts of the present chart; retenue, avances and autoliquidation get their own accounts with the French
     posting rules (F-14) */
  fr: {
    'contract-receivable': '411000', 'contract-revenue': '704000', 'contract-payable': '401000', 'contract-cost': '604000',
    'retention-receivable': '467000', 'retention-payable': '467000', 'insurance-receivable': '467000', 'insurance-payable': '467000',
    'advance-received': '467000', 'advance-paid': '467000', 'wht-receivable': '467000', 'wht-payable': '467000',
    'vat-output': '445710', 'vat-input': '445660', 'other-deduction-receivable': '467000', 'other-deduction-payable': '467000',
    /* stock 31, purchases 601; received not invoiced (408), in transit and the count's difference get theirs with F-14 */
    'inventory': '311000', 'goods-in-transit': '467000', 'grni-clearing': '467000', 'inventory-consumption': '601000', 'inventory-adjustment': '467000',
    /* a contra pair under 6135 (not 79, dropped by the 2025 PCG reform; not 708: internal hire is not revenue) */
    'equipment-hire-cost': '613510', 'equipment-hire-recovery': '613590',
    /* factures à établir; produits constatés d'avance */
    'contract-asset': '418100', 'contract-liability': '487000',
    /* no forfeited deposit or social-security deposit in French practice: a waiting account until F-14 */
    'deposit-offset': '467000', 'deposit-forfeit': '467000', 'ssa-payable': '467000',
  },
};

/* audit note on ADR-095: the accounts whose first detail level is required from the start (a cost on 511111/613510 names
   its project, a recovery on 511112/613590 its machine), so the ledger refuses such a line without it, hand-keyed or not */
export const DETAIL_REQUIRED_ACCOUNTS: Record<'ir' | 'fr', readonly string[]> = { ir: ['511111', '511112'], fr: ['613510', '613590'] };
