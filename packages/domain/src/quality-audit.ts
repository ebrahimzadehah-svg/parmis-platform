/* Quality assurance and control, step Q-2 (docs/modules/QUALITY_DESIGN.md): checklist templates with conditional items
   and the checklists filled from them; quality audits with graded findings; inspection of incoming materials; the cost
   of poor quality. Pure rules, no I/O. */

/* ---------------------------------------------------------------- checklist templates */
export const ITEM_TYPES = ['pass-fail', 'yes-no', 'number', 'text'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export interface ChecklistItem {
  id: string; text: string; type: ItemType; required: boolean;
  /* a failed answer asks for a note or a photo */
  failNote?: boolean; failPhoto?: boolean;
  /* yes-no: which answer is a failure */
  failOn?: 'yes' | 'no';
  /* number: the range accepted */
  min?: number | null; max?: number | null; unit?: string | null;
  /* shown only when an earlier item has this answer */
  showIf?: { itemId: string; equals: string } | null;
}
export interface ChecklistTemplate { sections: { title: string; items: ChecklistItem[] }[] }
export type TemplateIssue = { path: string; code: 'empty' | 'duplicate-id' | 'condition' | 'range' };

export function checkTemplate(t: ChecklistTemplate): TemplateIssue[] {
  const out: TemplateIssue[] = [];
  const seen = new Set<string>();
  const items = t.sections.flatMap((s) => s.items);
  if (!items.length) out.push({ path: 'sections', code: 'empty' });
  t.sections.forEach((s, si) => s.items.forEach((it, ii) => {
    const path = `sections.${si}.items.${ii}`;
    if (seen.has(it.id)) out.push({ path, code: 'duplicate-id' });
    if (it.showIf && !seen.has(it.showIf.itemId)) out.push({ path: `${path}.showIf`, code: 'condition' });
    if (it.type === 'number' && it.min != null && it.max != null && it.min > it.max) out.push({ path, code: 'range' });
    seen.add(it.id);
  }));
  return out;
}

export interface Answer { value: string | null; note?: string | null; fileIds?: string[] }
export type Answers = Record<string, Answer>;
const NA = 'na';

/* the items shown with these answers (a hidden item is not asked) */
export function visibleItems(t: ChecklistTemplate, answers: Answers): ChecklistItem[] {
  const shown = new Set<string>();
  const out: ChecklistItem[] = [];
  for (const it of t.sections.flatMap((s) => s.items)) {
    if (it.showIf && (!shown.has(it.showIf.itemId) || answers[it.showIf.itemId]?.value !== it.showIf.equals)) continue;
    shown.add(it.id); out.push(it);
  }
  return out;
}
export function itemFailed(it: ChecklistItem, a: Answer | undefined): boolean {
  const v = a?.value;
  if (v === null || v === undefined || v === '' || v === NA) return false;
  if (it.type === 'pass-fail') return v === 'fail';
  if (it.type === 'yes-no') return !!it.failOn && v === it.failOn;
  if (it.type === 'number') { const n = Number(v); return !Number.isFinite(n) || (it.min != null && n < it.min) || (it.max != null && n > it.max); }
  return false;
}
export interface ChecklistResult { result: 'pass' | 'fail'; score: number | null; failed: string[]; missing: string[]; needs: { itemId: string; what: 'note' | 'photo' }[] }
export function evaluateChecklist(t: ChecklistTemplate, answers: Answers): ChecklistResult {
  const items = visibleItems(t, answers);
  const missing = items.filter((it) => it.required && !answers[it.id]?.value?.toString().trim()).map((it) => it.id);
  const failed = items.filter((it) => itemFailed(it, answers[it.id])).map((it) => it.id);
  const needs: ChecklistResult['needs'] = [];
  for (const id of failed) {
    const it = items.find((x) => x.id === id)!;
    if (it.failNote && !answers[id]?.note?.trim()) needs.push({ itemId: id, what: 'note' });
    if (it.failPhoto && !(answers[id]?.fileIds?.length)) needs.push({ itemId: id, what: 'photo' });
  }
  const judged = items.filter((it) => it.type !== 'text' && answers[it.id]?.value && answers[it.id]!.value !== NA);
  const score = judged.length ? Math.round(((judged.length - failed.length) / judged.length) * 1000) / 10 : null;
  return { result: failed.length ? 'fail' : 'pass', score, failed, missing, needs };
}

/* ---------------------------------------------------------------- quality audits */
export const AUDIT_STATES = ['planned', 'in-progress', 'reported', 'closed', 'cancelled'] as const;
export type AuditState = (typeof AUDIT_STATES)[number];
export const FINDING_GRADES = ['major', 'minor', 'observation', 'opportunity'] as const;
export type FindingGrade = (typeof FINDING_GRADES)[number];
/* a nonconformity found in an audit is corrected; an observation or an opportunity for improvement may be */
export const findingNeedsAction = (g: FindingGrade) => g === 'major' || g === 'minor';
export type AuditStep = 'start' | 'report' | 'close' | 'reopen' | 'cancel';
export interface AuditFacts { state: AuditState; manage: boolean; auditor: boolean; auditorIsAuditee: boolean; findings: { grade: FindingGrade; actions: number; openActions: number }[]; hasSummary: boolean }
export type AuditIssue = 'not-allowed' | 'state' | 'impartiality' | 'summary' | 'actions-missing' | 'actions-open';

export function checkAuditStep(step: AuditStep, f: AuditFacts): AuditIssue | null {
  switch (step) {
    case 'start':
      if (!(f.manage || f.auditor)) return 'not-allowed';
      if (f.state !== 'planned') return 'state';
      return f.auditorIsAuditee ? 'impartiality' : null;
    case 'report':
      if (!(f.manage || f.auditor)) return 'not-allowed';
      if (f.state !== 'in-progress') return 'state';
      return f.hasSummary ? null : 'summary';
    case 'close':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'reported') return 'state';
      if (f.findings.some((x) => findingNeedsAction(x.grade) && x.actions === 0)) return 'actions-missing';
      return f.findings.some((x) => x.openActions > 0) ? 'actions-open' : null;
    case 'reopen': return !f.manage ? 'not-allowed' : f.state === 'closed' || f.state === 'reported' ? null : 'state';
    case 'cancel': return !f.manage ? 'not-allowed' : f.state === 'planned' || f.state === 'in-progress' ? null : 'state';
  }
}
export const auditTarget = (s: AuditStep): AuditState => (s === 'start' ? 'in-progress' : s === 'report' ? 'reported' : s === 'close' ? 'closed' : s === 'reopen' ? 'in-progress' : 'cancelled');
/* findings are added or changed only while the audit is done or reported, not once closed */
export const findingsOpen = (s: AuditState) => s === 'in-progress' || s === 'reported';

/* ---------------------------------------------------------------- incoming materials */
export const RECEIVING_RESULTS = ['accepted', 'accepted-with-concession', 'quarantine', 'rejected'] as const;
export type ReceivingResult = (typeof RECEIVING_RESULTS)[number];
export type ReceivingIssue = 'certificate' | 'concession' | 'comments' | null;
/* a material whose certificate is required is accepted only with its certificate checked; a concession names its
   agreement; a rejection or a quarantine says why */
export function checkReceiving(b: { result: ReceivingResult; certificateRequired: boolean; certificateOk: boolean; concession: string | null; comments: string | null }): ReceivingIssue {
  if ((b.result === 'accepted' || b.result === 'accepted-with-concession') && b.certificateRequired && !b.certificateOk) return 'certificate';
  if (b.result === 'accepted-with-concession' && !b.concession?.trim()) return 'concession';
  if ((b.result === 'rejected' || b.result === 'quarantine') && !b.comments?.trim()) return 'comments';
  return null;
}
export function supplierScores(rows: readonly { supplier: string; result: ReceivingResult | null }[], ncrs: readonly { supplier: string | null }[]) {
  const by = new Map<string, { supplier: string; lots: number; accepted: number; rejected: number; ncrs: number }>();
  for (const r of rows) {
    if (!r.result || r.result === 'quarantine') continue;
    const k = r.supplier.trim().toLowerCase();
    const s = by.get(k) ?? { supplier: r.supplier.trim(), lots: 0, accepted: 0, rejected: 0, ncrs: 0 };
    s.lots++; if (r.result === 'rejected') s.rejected++; else s.accepted++;
    by.set(k, s);
  }
  for (const n of ncrs) if (n.supplier) { const s = by.get(n.supplier.trim().toLowerCase()); if (s) s.ncrs++; }
  return [...by.values()].map((s) => ({ ...s, acceptance: s.lots ? Math.round((s.accepted / s.lots) * 1000) / 10 : null })).sort((a, b) => (a.acceptance ?? 0) - (b.acceptance ?? 0));
}

/* the cost of poor quality, by currency (never added across currencies) */
export function costOfPoorQuality(ncrs: readonly { cost: number | null; currency: string | null; state: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of ncrs) if (n.cost && n.state !== 'void') { const c = n.currency ?? '—'; out[c] = Math.round(((out[c] ?? 0) + n.cost) * 100) / 100; }
  return out;
}
