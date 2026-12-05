/* GL-12 (F-8): the supporting documents of a voucher. Before posting they are added and removed freely; once the
   voucher is posted (or void) it is evidence: a document that arrives late may still be added, but none is taken away,
   so what the auditor saw stays there. */
export type VoucherFilesIssue = 'not-allowed' | 'evidence-kept' | 'too-many' | null;
export const VOUCHER_FILES_MAX = 20;

export function voucherFilesChange(state: string, have: string[], want: string[], write: boolean): VoucherFilesIssue {
  if (!write) return 'not-allowed';
  if (new Set(want).size > VOUCHER_FILES_MAX) return 'too-many';
  const final = state === 'posted' || state === 'void';
  if (final && have.some((x) => !want.includes(x))) return 'evidence-kept';
  return null;
}
