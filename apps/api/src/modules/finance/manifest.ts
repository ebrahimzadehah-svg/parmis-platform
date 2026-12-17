import { defineManifest } from '@pax/shared';

/* Finance and accounting (ADR-050; docs/modules/FINANCE_DESIGN.md): the main accounting of each legal entity, Iran and
   France. Step F-1: the general ledger (chart, floating details, fiscal years and periods, vouchers, reports). */
export const manifest = defineManifest({
  id: 'finance',
  version: '0.15.0',
  kind: 'business',
  tablePrefix: 'fin_',
  entitlement: 'finance',
  dependsOn: { required: ['company-core', 'identity', 'audit', 'documents', 'platform', 'edoc'], optional: ['project-controls'] },
  permissions: [
    /* the ledgers, balances and statements of the legal entity */
    'finance.ledger.view',
    /* write vouchers (notes and drafts) and mark them checked */
    'finance.voucher.write',
    /* post a checked voucher (permanent) and reverse a posted one */
    'finance.voucher.post',
    /* the chart of accounts, floating details and the book's settings */
    'finance.chart.manage',
    /* open and close periods and fiscal years */
    'finance.period.manage',
    /* ADR-064: record receipts, payments, transfers and the steps of cheques (each makes a system voucher) */
    'finance.treasury.write',
    /* ADR-064: the banks and cash boxes and the cheque accounts */
    'finance.treasury.manage',
    /* ADR-066: draft invoices, parties and allocations */
    'finance.invoice.write',
    /* ADR-066: issue invoices and credit notes, set tax codes, approve a party's bank change */
    'finance.invoice.issue',
    /* ADR-067: the custodian of a petty cash fund writes and submits its expense claims (own funds only) */
    'finance.pettycash.claim',
    /* ADR-068: request a payment to a supplier */
    'finance.payment.request',
    /* ADR-068: approve or reject a payment request (never one's own) */
    'finance.payment.approve',
    /* ADR-098 (F-12): Iran's tax and statutory pages (e-invoice records, inbox, filings, statutory books, calendar) */
    'finance.tax.view',
    /* ADR-098: export records, import receipts and the inbox, adjust a draft filing, export the electronic books */
    'finance.tax.prepare',
    /* ADR-098: accept or refuse an invoice of the purchase inbox */
    'finance.tax.decide',
    /* ADR-098: make a filing final or reopen it, and keep the tax settings and the company's own rates */
    'finance.tax.finalize',
  ],
  /* posting fixes the books; closing a period fixes everything in it */
  sensitivePermissions: ['finance.voucher.post', 'finance.period.manage', 'finance.treasury.write', 'finance.treasury.manage', 'finance.invoice.issue', 'finance.payment.approve', 'finance.tax.finalize'],
  events: { emits: [], consumes: [] },
});
