/* Incident investigation and corrective actions (ADR-046 phase C; docs/architecture/INCIDENT_INVESTIGATION_WORKFLOW.md,
   CAPA_ARCHITECTURE.md). The investigation is a workspace: terms of reference, team, a timeline, an evidence register,
   interviews, causes at several levels (each a hypothesis until a person validates it, linked to its evidence), the
   barriers that failed or were missing, findings and recommendations, and a report. The aim is prevention and
   learning, not blame: causes are about conditions and systems; a person, never the software, validates a conclusion.
   Corrective actions carry their type, priority, place in the hierarchy of controls, due dates with justified
   extensions, cost, evidence of implementation and the criteria by which their effectiveness is judged. */

export const CAUSE_LEVELS = ['direct', 'contributing', 'organizational', 'systemic', 'root'] as const;
export type CauseLevel = (typeof CAUSE_LEVELS)[number];
/* the fishbone branches (people, method, equipment, environment, management, design) */
export const CAUSE_CATEGORIES = ['people', 'procedure', 'equipment', 'environment', 'management', 'design'] as const;
export type CauseCategory = (typeof CAUSE_CATEGORIES)[number];
export const METHODS = ['5-why', 'fishbone', 'cause-tree', 'fault-tree', 'barrier', 'bow-tie', 'ecfa', 'human-factors', '8d', 'pdca', 'qrqc', 'other'] as const;
export type Method = (typeof METHODS)[number];
export type ClaimStatus = 'hypothesis' | 'validated' | 'rejected';

/* ECFA: events and the conditions around them, those that made the event possible marked as causal factors */
export interface TimelineEntry { id: string; at: string; text: string; kind: 'fact' | 'hypothesis' | 'condition'; source?: string | null; causal?: boolean }
/* human and organizational factors behind a cause: human error is never accepted as a final root cause on its own */
export const HOF_FACTORS = ['workload', 'competence', 'training', 'communication', 'supervision', 'fatigue', 'work-environment', 'procedure-quality', 'equipment-design', 'organizational-decision', 'production-pressure', 'management-system'] as const;
export type HofFactor = (typeof HOF_FACTORS)[number];
export interface Evidence {
  id: string; kind: 'photo' | 'document' | 'physical' | 'record' | 'data' | 'statement'; description: string; location?: string | null;
  collectedBy?: string | null; collectedAt?: string | null; fileIds: string[];
  /* who held it and what was done with it, in order */
  custody: { at: string; by: string; action: string }[];
  /* confidential evidence is read by the safety officers and the leader only */
  confidentiality?: 'internal' | 'confidential';
  /* notes on the evidence, never on the file itself (the original is kept as it was) */
  annotations?: { id: string; fileId?: string | null; at: string; by: string; text: string }[];
}
export interface Interview { id: string; person: string; role?: string | null; date: string; interviewer?: string | null; summary: string; fileIds: string[]; confidential: boolean }
export interface Cause { id: string; level: CauseLevel; category: CauseCategory; text: string; status: ClaimStatus; parentId?: string | null; evidenceIds: string[]; validatedBy?: string | null; validatedAt?: string | null; hof?: HofFactor[] }
export interface Barrier { id: string; name: string; side: 'prevention' | 'mitigation'; state: 'effective' | 'degraded' | 'bypassed' | 'failed' | 'missing' | 'not-tested'; causeId?: string | null; note?: string | null; owner?: string | null; safetyCritical?: boolean }
/* a fault tree, qualitative: the top event, intermediate events under AND or OR gates, basic and undeveloped events */
export interface FtNode { id: string; kind: 'top' | 'intermediate' | 'basic' | 'undeveloped'; gate?: 'and' | 'or' | null; text: string; parentId?: string | null; evidenceIds?: string[]; causeId?: string | null }
/* the people of the investigation and their part (RACI), with any conflict of interest declared */
export const TEAM_ROLES = ['leader', 'hse', 'operations', 'engineering', 'maintenance', 'quality', 'process-safety', 'contractor', 'independent', 'external'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
export interface TeamMember { userId: string; role: TeamRole; raci: 'R' | 'A' | 'C' | 'I'; conflict?: string | null }
export interface Finding { id: string; text: string; status: 'fact' | 'hypothesis' | 'approved'; evidenceIds: string[] }
export interface Recommendation { id: string; text: string; causeId?: string | null; actionId?: string | null }
export interface InvestigationWorkspace {
  scope?: string | null; objectives?: string | null; termsOfReference?: string | null; plan?: string | null;
  team: string[]; methods: Method[];
  timeline: TimelineEntry[]; evidence: Evidence[]; interviews: Interview[];
  causes: Cause[]; barriers: Barrier[]; findings: Finding[]; recommendations: Recommendation[];
  /* the event the bow-tie is centred on, and its threats and consequences */
  topEvent?: string | null; threats?: string[]; consequences?: string[];
  faultTree?: FtNode[];
  /* 8D: the eight disciplines, for organisations that work with them */
  eightD?: { d1?: string | null; d2?: string | null; d3?: string | null; d4?: string | null; d5?: string | null; d6?: string | null; d7?: string | null; d8?: string | null };
  members?: TeamMember[];
  report: { summary?: string | null; conclusions?: string | null; preliminary?: string | null; preliminaryAt?: string | null; status: 'draft' | 'submitted' | 'approved'; submittedBy?: string | null; submittedAt?: string | null; approvedBy?: string | null; approvedAt?: string | null };
}
export const emptyWorkspace = (): InvestigationWorkspace => ({ team: [], methods: ['5-why'], timeline: [], evidence: [], interviews: [], causes: [], barriers: [], findings: [], recommendations: [], threats: [], consequences: [], report: { status: 'draft' } });

/* a conclusion only a person validated counts (no hypothesis, never the software's suggestion) */
export const validatedRootCauses = (w: InvestigationWorkspace | null | undefined) => (w?.causes ?? []).filter((c) => c.level === 'root' && c.status === 'validated');

export type WorkspaceIssue = { path: string; code: 'required' | 'unknown-evidence' | 'unknown-parent' | 'cycle' | 'order' | 'unvalidated' | 'fault-tree' | 'independent-leader' };
/* the workspace holds together: links point to things that exist, the cause tree has no loop */
export function checkWorkspace(w: InvestigationWorkspace): WorkspaceIssue[] {
  const out: WorkspaceIssue[] = [];
  const ev = new Set(w.evidence.map((e) => e.id)); const causes = new Map(w.causes.map((c) => [c.id, c]));
  w.causes.forEach((c, i) => {
    if (!c.text.trim()) out.push({ path: `causes.${i}.text`, code: 'required' });
    if (c.evidenceIds.some((e) => !ev.has(e))) out.push({ path: `causes.${i}.evidenceIds`, code: 'unknown-evidence' });
    if (c.parentId && !causes.has(c.parentId)) out.push({ path: `causes.${i}.parentId`, code: 'unknown-parent' });
    /* walking up from a cause must end */
    const seen = new Set<string>([c.id]); let p = c.parentId ? causes.get(c.parentId) : undefined;
    while (p) { if (seen.has(p.id)) { out.push({ path: `causes.${i}.parentId`, code: 'cycle' }); break; } seen.add(p.id); p = p.parentId ? causes.get(p.parentId) : undefined; }
  });
  w.findings.forEach((f, i) => { if (f.evidenceIds.some((e) => !ev.has(e))) out.push({ path: `findings.${i}.evidenceIds`, code: 'unknown-evidence' }); });
  w.recommendations.forEach((r, i) => { if (r.causeId && !causes.has(r.causeId)) out.push({ path: `recommendations.${i}.causeId`, code: 'unknown-parent' }); });
  w.barriers.forEach((b, i) => { if (b.causeId && !causes.has(b.causeId)) out.push({ path: `barriers.${i}.causeId`, code: 'unknown-parent' }); });
  if (w.faultTree?.length) for (const issue of checkFaultTree(w.faultTree)) out.push({ path: `faultTree.${issue.path}`, code: 'fault-tree' });
  /* the independent reviewer is not the one who leads the investigation */
  const lead = (w.members ?? []).filter((m) => m.role === 'leader').map((m) => m.userId);
  (w.members ?? []).forEach((m, i) => { if (m.role === 'independent' && lead.includes(m.userId)) out.push({ path: `members.${i}`, code: 'independent-leader' }); });
  return out;
}

/* what blocks completing the investigation: a validated root cause always; with a formal investigation (Enterprise,
   high-risk places) also terms of reference, a team of two or more and a submitted report */
export type InvestigationBlock = 'root-cause' | 'human-factors' | 'terms-of-reference' | 'team' | 'report';
export function investigationBlocks(w: InvestigationWorkspace | null | undefined, formal: boolean): InvestigationBlock[] {
  const out: InvestigationBlock[] = [];
  if (!validatedRootCauses(w).length) out.push('root-cause');
  /* a root cause about people says which human and organizational factors were behind it (no "human error" alone) */
  if (validatedRootCauses(w).some((c) => c.category === 'people' && !(c.hof ?? []).length)) out.push('human-factors');
  if (formal) {
    if (!w?.termsOfReference?.trim()) out.push('terms-of-reference');
    if ((w?.team.length ?? 0) < 2) out.push('team');
    if (w?.report.status !== 'submitted' && w?.report.status !== 'approved') out.push('report');
  }
  return out;
}

/* the formal investigation applies, where its control is on, to categories 1 and 2 and high-potential events */
export const needsFormalInvestigation = (controlOn: boolean, highPotential: boolean, category: number) => controlOn && (highPotential || category <= 2);

/* the cause tree: roots of the drawing are causes without a parent */
export interface CauseNode { cause: Cause; children: CauseNode[] }
export function causeTree(causes: readonly Cause[]): CauseNode[] {
  const byParent = new Map<string | null, Cause[]>();
  const ids = new Set(causes.map((c) => c.id));
  for (const c of causes) { const k = c.parentId && ids.has(c.parentId) ? c.parentId : null; byParent.set(k, [...(byParent.get(k) ?? []), c]); }
  const build = (p: string | null, depth: number): CauseNode[] => depth > 20 ? [] : (byParent.get(p) ?? []).map((c) => ({ cause: c, children: build(c.id, depth + 1) }));
  return build(null, 0);
}
/* the fishbone: causes by branch, rejected ones left out */
export function fishbone(causes: readonly Cause[]): Record<CauseCategory, Cause[]> {
  return Object.fromEntries(CAUSE_CATEGORIES.map((k) => [k, causes.filter((c) => c.category === k && c.status !== 'rejected')])) as Record<CauseCategory, Cause[]>;
}
/* the five whys: the longest chain from the top cause down */
export function whyChain(causes: readonly Cause[]): Cause[] {
  const tree = causeTree(causes.filter((c) => c.status !== 'rejected'));
  const longest = (n: CauseNode): Cause[] => [n.cause, ...n.children.map(longest).sort((a, b) => b.length - a.length)[0] ?? []];
  return tree.map(longest).sort((a, b) => b.length - a.length)[0] ?? [];
}

/* ---------------------------------------------------------------- corrective and preventive actions */

export const ACTION_TYPES = ['immediate', 'corrective', 'preventive', 'systemic'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];
export const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export type Priority = (typeof PRIORITIES)[number];
/* the hierarchy of controls, most effective first */
export const CONTROL_LEVELS = ['elimination', 'substitution', 'engineering', 'administrative', 'ppe'] as const;
export type ControlLevel = (typeof CONTROL_LEVELS)[number];
export const controlRank = (c: ControlLevel | null | undefined) => (c ? CONTROL_LEVELS.indexOf(c) : 99);
/* a high or critical risk answered only by procedures or protective equipment deserves a second look */
export const weakControlsOnly = (priority: Priority, levels: readonly (ControlLevel | null | undefined)[]) =>
  (priority === 'high' || priority === 'critical') && levels.length > 0 && levels.every((l) => controlRank(l) >= controlRank('administrative'));

export interface Extension { id: string; from: string; to: string; reason: string; by: string; at: string; status: 'pending' | 'approved' | 'rejected'; decidedBy?: string | null; decidedAt?: string | null; note?: string | null }
/* an extension of a high or critical action is decided by someone other than its requester; others apply at once */
export const extensionNeedsApproval = (priority: Priority) => priority === 'high' || priority === 'critical';
export type ExtensionIssue = 'order' | 'reason' | 'pending' | 'self-approval' | 'not-pending';
export function checkExtension(current: string, to: string, reason: string, pending: boolean): ExtensionIssue | null {
  if (pending) return 'pending';
  if (to <= current) return 'order';
  if (reason.trim().length < 5) return 'reason';
  return null;
}
/* the due date in force: the last approved extension, else the original */
export const dueOf = (original: string, extensions: readonly Extension[]) => extensions.filter((e) => e.status === 'approved').map((e) => e.to).sort().pop() ?? original;


/* ---------------------------------------------------------------- fault tree (qualitative) */

export type FtIssue = { path: string; code: 'top' | 'parent' | 'gate' | 'leaf' | 'cycle' };
/* one top event; every event with children has a gate; leaves are basic or undeveloped; no loop */
export function checkFaultTree(nodes: readonly FtNode[]): FtIssue[] {
  const out: FtIssue[] = [];
  const ids = new Map(nodes.map((n) => [n.id, n]));
  if (nodes.filter((n) => n.kind === 'top').length !== 1) out.push({ path: 'top', code: 'top' });
  nodes.forEach((n, i) => {
    const kids = nodes.filter((x) => x.parentId === n.id);
    if (n.kind === 'top' && n.parentId) out.push({ path: `${i}.parentId`, code: 'parent' });
    if (n.kind !== 'top' && (!n.parentId || !ids.has(n.parentId))) out.push({ path: `${i}.parentId`, code: 'parent' });
    if (kids.length && !n.gate) out.push({ path: `${i}.gate`, code: 'gate' });
    if (!kids.length && (n.kind === 'top' || n.kind === 'intermediate')) out.push({ path: `${i}`, code: 'leaf' });
    if (kids.length && (n.kind === 'basic' || n.kind === 'undeveloped')) out.push({ path: `${i}`, code: 'leaf' });
    const seen = new Set([n.id]); let p = n.parentId ? ids.get(n.parentId) : undefined;
    while (p) { if (seen.has(p.id)) { out.push({ path: `${i}.parentId`, code: 'cycle' }); break; } seen.add(p.id); p = p.parentId ? ids.get(p.parentId) : undefined; }
  });
  return out;
}
/* the minimal cut sets of the top event: the smallest combinations of basic events that together cause it (MOCUS,
   boolean logic only; no probability is computed here) */
export function minimalCutSets(nodes: readonly FtNode[], limit = 200): string[][] {
  const top = nodes.find((n) => n.kind === 'top');
  if (!top || checkFaultTree(nodes).length) return [];
  const kids = (id: string) => nodes.filter((x) => x.parentId === id);
  const expand = (id: string, depth: number): string[][] => {
    const n = nodes.find((x) => x.id === id)!;
    const k = kids(id);
    if (!k.length || depth > 30) return [[id]];
    const sets = k.map((c) => expand(c.id, depth + 1));
    if (n.gate === 'or') return sets.flat().slice(0, limit * 4);
    /* and: every combination of one set from each child */
    return sets.reduce<string[][]>((acc, s) => acc.flatMap((a) => s.map((b) => [...new Set([...a, ...b])])).slice(0, limit * 4), [[]]);
  };
  const all = expand(top.id, 0).map((s) => [...s].sort());
  /* keep the minimal ones */
  const uniq = [...new Map(all.map((s) => [s.join('|'), s])).values()].sort((a, b) => a.length - b.length);
  const out: string[][] = [];
  for (const s of uniq) if (!out.some((m) => m.every((x) => s.includes(x)))) out.push(s);
  return out.slice(0, limit);
}
