/* Reconciling a contract's four numbers, step F-11b (ADR-093; PROGRESS-TO-PAYMENT.md §4.3, §4.4, §7.1, §7.4), per line and
   in total:
     A: physical progress at contract price (budget or credit weights, never price weights, so front-loading never reaches
        revenue), capped by the contract and its approved revisions;
     B: what the payment rules bill from the site;
     C: what we claimed;
     D: what the client certified (for money, it wins).
   A − B is work done the contract does not pay yet; C − D is the client's cut (the disputes ledger); D − A > 0 is billing
   ahead of the work (a red warning). With the output method, revenue to date is A and billing to date is D: A − D > 0 is a
   contract asset (work done not billed), < 0 a contract liability; each period books only the change from the period
   before. Pure rules, no I/O. */
import Decimal from 'decimal.js';
import type { RoleLine } from './contracts';

export interface FourNumbers { physical: string; billable: string; claimed: string; certified: string }
export interface ContractReconciled { unbilledWork: string; clientCut: string; overBilled: string; contractAsset: string; contractLiability: string }

export function reconcileContract(n: FourNumbers, ceiling?: string | null): ContractReconciled {
  const D = (x: string) => new Decimal(x || 0);
  const A = ceiling !== undefined && ceiling !== null ? Decimal.min(D(n.physical), D(ceiling)) : D(n.physical);
  const position = A.minus(n.certified);
  return {
    unbilledWork: Decimal.max(0, A.minus(n.billable)).toString(),
    clientCut: Decimal.max(0, D(n.claimed).minus(n.certified)).toString(),
    overBilled: Decimal.max(0, D(n.certified).minus(A)).toString(),
    contractAsset: Decimal.max(0, position).toString(),
    contractLiability: Decimal.max(0, position.neg()).toString(),
  };
}

/** this period's contract asset/liability entry: the change of the position (A − D) from the period before; positive raises
    the asset (or lowers the liability), negative the reverse */
export function positionChange(current: ContractReconciled, previous: ContractReconciled | null): string {
  const pos = (r: ContractReconciled) => new Decimal(r.contractAsset).minus(r.contractLiability);
  return pos(current).minus(previous ? pos(previous) : 0).toString();
}

/** the period's voucher of the position (output method, a contract with the client), from the position booked before to
    the one now: the asset and the liability move by their own change, revenue by the difference; a position crossing from
    asset to liability empties one and fills the other in the same voucher */
export function positionRoles(previous: Pick<ContractReconciled, 'contractAsset' | 'contractLiability'> | null, current: Pick<ContractReconciled, 'contractAsset' | 'contractLiability'>): RoleLine[] {
  const out: RoleLine[] = [];
  const put = (role: RoleLine['role'], amount: Decimal, debitSide: boolean) => {
    if (amount.isZero()) return;
    const dr = debitSide === amount.gt(0);
    out.push({ role, debit: dr ? amount.abs().toString() : '0', credit: dr ? '0' : amount.abs().toString() });
  };
  const asset = new Decimal(current.contractAsset).minus(previous?.contractAsset ?? 0);
  const liability = new Decimal(current.contractLiability).minus(previous?.contractLiability ?? 0);
  put('contract-asset', asset, true);
  put('contract-liability', liability, false);
  put('contract-revenue', asset.minus(liability), false);
  return out;
}

/* Retention held (PROGRESS-TO-PAYMENT.md §7.4): until the right to it is unconditional (acceptance and the guarantee period),
   the retention the client keeps is a contract asset, not a receivable (IFRS 15 §107, Iranian standard 43). The books keep
   it on its own role (retention-receivable); the report adds it to the contract asset. Sums the retention deductions booked. */
export function retentionHeld(deductions: { kind: string; current: string }[]): string {
  return deductions.filter((d) => d.kind === 'retention').reduce((t, d) => t.plus(d.current || 0), new Decimal(0)).toString();
}

/* Expected loss (§7.4; IAS 37 onerous contracts, Iranian standard 9 before it): when the project's cost at completion (EAC)
   is above the revenue of its contracts with the client, the whole loss is recognised at once. Here it is a warning only:
   the provision is the accountant's decision. Everything is compared in the project's cost currency with its own rates
   (units of the base for one unit of each currency); a currency without a rate is said, never guessed. */
export type ExpectedLoss =
  | { state: 'no-forecast' }
  | { state: 'no-rate'; currency: string }
  | { state: 'ok'; currency: string; eac: string; revenue: string; loss: string; dataDate: string | null };
export function expectedLoss(x: { eac: string | null; base: string; rates: Record<string, number>; dataDate?: string | null; revenue: { amount: string; currency: string }[] }): ExpectedLoss {
  if (x.eac === null || x.eac === '') return { state: 'no-forecast' };
  let revenue = new Decimal(0);
  for (const r of x.revenue) {
    const rate = r.currency === x.base ? 1 : x.rates[r.currency];
    if (rate === undefined || rate === null || !(rate > 0)) return { state: 'no-rate', currency: r.currency };
    revenue = revenue.plus(new Decimal(r.amount || 0).times(rate));
  }
  const loss = Decimal.max(0, new Decimal(x.eac).minus(revenue));
  return { state: 'ok', currency: x.base, eac: new Decimal(x.eac).toString(), revenue: revenue.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString(), loss: loss.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString(), dataDate: x.dataDate ?? null };
}
