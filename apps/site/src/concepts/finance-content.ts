/* Sample module page: PAX Finance (EN). Capabilities = ARCHITECTURE_BLUEPRINT §3-3 `finance` row; integrations =
   §5 events + §3-3 optional dependencies; security = PERMISSION_MODEL / SECURITY_ARCHITECTURE concepts, phrased
   as design ("designed to"), never as shipped. Status: Planned. Synthetic, not final marketing copy. */
export const FINANCE = {
  metaTitle: 'PAX Finance — Finance & Accounting (design concept)',
  metaDesc: 'PAX Finance: ledger, invoices, payments, treasury and commitments in one module, designed to take entries from approved work in other PAX modules. Planned. Design concept.',
  hero: {
    eyebrow: 'PAX Finance · Finance & Accounting',
    title: 'Your ledger, connected to the work behind it.',
    lead: 'General ledger, invoices, payments, treasury and commitments in one module. Designed to receive entries from approved work in other modules, and to work on its own when you start with Finance alone.',
    primary: 'Request a Demo', secondary: 'Join Early Access', tertiary: 'Explore the Platform',
  },
  values: [
    { title: 'One ledger, many sources', text: 'Entries designed to come from approved payroll, customer statements, purchase orders and subcontract statements, each with a link back to its source.' },
    { title: 'Commitments before invoices', text: 'Approved purchase orders appear as commitments, so spend is visible before the supplier invoice arrives.' },
    { title: 'Works on its own', text: 'Run PAX Finance with PAX Core alone. Add other modules later; their entries start to arrive when they are switched on.' },
  ],
  challenges: [
    ['Invoices and payroll are typed again into accounting.', 'Automatic entries from approved events in active modules; manual entry or import when a module is not used.'],
    ['Spend becomes visible only when the invoice arrives.', 'Commitments from approved purchase orders; accruals from approved subcontract statements.'],
    ['Payments are approved by e-mail, with no limits.', 'One workflow with approval-authority limits and separation of duties.'],
    ['Entities and currencies live in separate spreadsheets.', 'Legal entities from PAX Core and multi-currency amounts in one ledger.'],
  ] as [string, string][],
  features: [
    ['General ledger', 'Chart of accounts, detail accounts and vouchers with approval and posting.'],
    ['Sales & purchase invoices', 'Customer and supplier invoices, linked to their source documents.'],
    ['Receipts & payments', 'Payment requests, payments and receipts; status returned to the source module.'],
    ['Petty cash', 'Petty-cash funds, replenishment and settlement.'],
    ['Treasury', 'Cash and bank positions with multi-currency amounts.'],
    ['Commitments', 'Open commitments from approved orders and contracts, against actuals.'],
    ['Guarantees', 'Bank guarantees and their expiry, referenced from contracts.'],
    ['Financial reports', 'Ledgers, balances, ageing and commitments, filtered by entity, cost centre or project.'],
  ] as [string, string][],
  workflows: [
    { title: 'Voucher approval', steps: ['Draft', 'Submitted', 'Reviewed', 'Approved within limit', 'Posted'] },
    { title: 'Payment request', steps: ['Requested', 'Approved', 'Paid', 'Status back to the source'] },
  ],
  reports: ['Trial balance', 'General ledger & account statements', 'Receivables & payables ageing', 'Cash & treasury position', 'Commitments vs actuals', 'Cost by cost centre or project (optional)'],
  integrationsLead: 'Every source is optional. Without it, enter or import the transactions directly.',
  uses: [
    ['Consulting & professional services', 'Client invoicing and receivables, payroll entries from PAX HR. No projects needed.', ['hr', 'correspondence']],
    ['Manufacturing & industrial', 'Purchase commitments and payables from PAX Procurement; stock or accrued cost on goods receipt.', ['procurement', 'equipment']],
    ['Engineering, EPC & construction', 'Approved client statements become sales invoices; subcontract statements become accruals.', ['contracts', 'subcontracts']],
    ['Groups with several companies', 'Legal entities and currencies from PAX Core, one consistent chart of accounts.', ['company-management']],
  ] as [string, string, string[]][],
  security: [
    ['Separation of duties', 'Designed so that the person who prepares a voucher or payment cannot approve it.'],
    ['Approval-authority limits', 'Limits per role and amount; above the limit, the next approver is required.'],
    ['Scope per grant', 'Access by company, legal entity, project or own records.'],
    ['Sensitive bank details', 'Counterparty bank details treated as sensitive, with a second approval for changes.'],
    ['Audit trail', 'Every posting and approval recorded with who, when and what changed.'],
  ] as [string, string][],
  related: ['procurement', 'contracts', 'subcontracts', 'hr', 'company-management'],
  labels: {
    value: 'Why PAX Finance', challenges: 'The challenge → how PAX Finance is designed to handle it', features: 'Capabilities', preview: 'Interface', workflows: 'Workflows',
    reports: 'Reports', integrations: 'Integrations', uses: 'Use cases by industry', security: 'Security & permissions', related: 'Related modules',
    planned: 'Planned', designed: 'Designed — in development', start: 'Typical companions', ctaTitle: 'See PAX Finance before it launches.',
    ctaLead: 'Request a walkthrough of the concept, or join the early-access list to hear when PAX Finance becomes available.',
    voucher: { title: 'V-1184 · November payroll accrual', src: 'Created from PAX HR · payroll finalised', cols: ['Account', 'Debit', 'Credit'], lines: [['Salaries and wages', '€241,650', ''], ['Employer social charges', '€42,660', ''], ['Payroll payable', '', '€221,480'], ['Social charges payable', '', '€62,830']], total: ['Total', '€284,310', '€284,310'], status: 'Posted · balanced' },
  },
};
