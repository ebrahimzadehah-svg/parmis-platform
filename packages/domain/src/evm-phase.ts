/* Earned value by contract section (F-007; legacy evm.js "phase table"): per section G/E/P/C, the budget of its
   activities (resources × price in the base currency; without priced resources the project BAC shared by planned
   duration), the planned value and earned value at the data date (budget × planned and actual percent of each
   activity), the variance and the schedule index. Actual cost stays at project level: costs are recorded against cost
   accounts, not sections. Pure rules. */
export interface PhaseEvmActivity { id: string; phase: 'G' | 'E' | 'P' | 'C' | null; budget: number; days: number; plannedPct: number; actualPct: number }
export interface PhaseEvmRow { phase: 'G' | 'E' | 'P' | 'C' | null; bac: number; pv: number; ev: number; sv: number; spi: number | null; share: number; planned: number; earned: number }

export function evmByPhase(acts: readonly PhaseEvmActivity[], projectBac: number): PhaseEvmRow[] {
  const priced = acts.some((a) => a.budget > 0);
  const totalDays = acts.reduce((n, a) => n + Math.max(0, a.days), 0);
  const budgetOf = (a: PhaseEvmActivity) => (priced ? Math.max(0, a.budget) : totalDays > 0 ? (projectBac * Math.max(0, a.days)) / totalDays : 0);
  const rows = new Map<string, PhaseEvmRow>();
  for (const a of acts) {
    const k = a.phase ?? '-';
    const r = rows.get(k) ?? { phase: a.phase, bac: 0, pv: 0, ev: 0, sv: 0, spi: null, share: 0, planned: 0, earned: 0 };
    const b = budgetOf(a);
    r.bac += b; r.pv += b * a.plannedPct; r.ev += b * a.actualPct;
    rows.set(k, r);
  }
  const total = [...rows.values()].reduce((n, r) => n + r.bac, 0);
  const order = ['G', 'E', 'P', 'C', '-'];
  return [...rows.entries()].sort(([x], [y]) => order.indexOf(x) - order.indexOf(y)).map(([, r]) => ({ ...r, sv: r.ev - r.pv, spi: r.pv > 0 ? r.ev / r.pv : null, share: total > 0 ? r.bac / total : 0, planned: r.bac > 0 ? r.pv / r.bac : 0, earned: r.bac > 0 ? r.ev / r.bac : 0 }));
}
