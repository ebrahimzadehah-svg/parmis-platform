/* PAX Intelligence UI (concept, pending ADR-019): state and gating logic without React or DOM.
   Mirrors docs/ai: risk classes R0–R3 (AI_ARCHITECTURE §6-1), the forbidden-for-AI list (§6-2), the level × risk
   matrix (AI_PERMISSION_MATRIX §3) and the availability switches (AI-10). The real checks run on the server; this
   module only decides what the interface shows. Unit-tested in packages/ui/test/ai.test.ts. */

export type RiskClass = 'R0' | 'R1' | 'R2' | 'R3';
/** L1 search & knowledge · L2 analytics · L3 copilot · L4 controlled agent · L5 automation; 0 = no AI permission */
export type AiLevel = 0 | 1 | 2 | 3 | 4 | 5;

const RISK_RANK: Record<RiskClass, number> = { R0: 0, R1: 1, R2: 2, R3: 3 };

/** Minimum AI level for a risk class (AI_PERMISSION_MATRIX §3). */
export function requiredLevel(risk: RiskClass): AiLevel {
  return risk === 'R0' ? 1 : risk === 'R1' ? 3 : 4;
}

export type ForbiddenKind =
  | 'approve' | 'post' | 'payment' | 'bank-details' | 'payroll' | 'permissions' | 'delete' | 'restricted-export' | 'external-message';

/** Actions with no AI tool at any level or permission (AI_ARCHITECTURE §6-2). Matched on the action id. */
export const FORBIDDEN_ACTIONS: ReadonlyArray<{ kind: ForbiddenKind; match: RegExp }> = [
  { kind: 'approve', match: /\.(approve|reject|return|override|reassign)$/ },
  { kind: 'post', match: /\.(post|reverse|close-period|reconcile)$/ },
  { kind: 'payment', match: /\.payment\.(create|register|approve|execute|release)$|\.pay$/ },
  { kind: 'bank-details', match: /bank-(account|details)\.(create|update|change)$/ },
  { kind: 'payroll', match: /payroll\.(finalize|run|post)$/ },
  { kind: 'permissions', match: /\.(role|permission|authority|delegation|security-policy|ai-policy)\.(create|update|delete|assign|grant|revoke)$/ },
  { kind: 'delete', match: /\.(delete|purge|hard-delete)$/ },
  { kind: 'restricted-export', match: /\.export-restricted$/ },
  { kind: 'external-message', match: /\.(send-email|send-external|webhook\.send)$/ },
];

export function forbiddenKind(action: string): ForbiddenKind | null {
  return FORBIDDEN_ACTIONS.find((f) => f.match.test(action))?.kind ?? null;
}

/* ---------------------------------------------------------------- access and availability */

export interface AiAccess {
  /** company AI policy (and platform kill switch) */
  tenantEnabled: boolean;
  /** AI enabled for the module the user is in */
  moduleEnabled: boolean;
  /** highest AI level granted to the user here (0 = no AI permission) */
  level: AiLevel;
  /** highest risk class the company allows AI to prepare */
  maxRisk: RiskClass;
  /** the user's own module permissions relevant to proposals (the AI never has more) */
  permissions: string[];
  /** step-up MFA done in this session (needed for R3) */
  stepUp?: boolean;
  usage: { used: number; limit: number };
}

export type AiAvailability = 'ok' | 'company-off' | 'module-off' | 'no-access' | 'limit-reached';

export function availability(a: AiAccess): AiAvailability {
  if (!a.tenantEnabled) return 'company-off';
  if (!a.moduleEnabled) return 'module-off';
  if (a.level < 1) return 'no-access';
  if (a.usage.limit > 0 && a.usage.used >= a.usage.limit) return 'limit-reached';
  return 'ok';
}

export function usageState(used: number, limit: number): { pct: number; level: 'ok' | 'warn' | 'reached' } {
  if (limit <= 0) return { pct: 0, level: 'ok' };
  const pct = Math.min(100, Math.round((used / limit) * 100));
  return { pct, level: used >= limit ? 'reached' : pct >= 80 ? 'warn' : 'ok' };
}

/* ---------------------------------------------------------------- proposals and gating */

export interface AiProposal {
  id: string;
  /** tool / action id, e.g. procurement.purchase-request.create-draft */
  action: string;
  risk: RiskClass;
  title: string;
  module: string;
  /** the user's module permission the action needs */
  permission: string;
  /** the AI permission the action needs (ai.copilot.draft, ai.agent.execute …) */
  aiPermission: string;
  /** "requires approval by …" (workflow route preview; read-only) */
  route?: string[];
  changes: Array<{ label: string; value: string }>;
  /** label of the confirm button: the real action, never "Yes" */
  confirmLabel: string;
  /** shown after a simulated confirmation */
  result?: string;
  /** where the user does it themselves (module link) */
  openLabel?: string;
  openTarget?: string;
}

export type GateOutcome =
  | 'none' // R0: no confirmation needed
  | 'confirm' // R1/R2 (R3 with step-up): explicit confirmation
  | 'step-up' // R3 without step-up MFA
  | 'forbidden' // on the forbidden-for-AI list
  | 'above-policy' // company caps AI below this risk
  | 'level' // the user's AI level is too low
  | 'permission' // the user lacks the module permission
  | 'unavailable'; // AI off, no access or limit reached

/** What the interface may offer for a proposal. Order: availability → forbidden → level → company policy → permission → step-up. */
export function gateProposal(p: Pick<AiProposal, 'action' | 'risk' | 'permission'>, a: AiAccess): GateOutcome {
  if (availability(a) !== 'ok') return 'unavailable';
  if (forbiddenKind(p.action)) return 'forbidden';
  if (p.risk === 'R0') return 'none';
  if (a.level < requiredLevel(p.risk)) return 'level';
  if (RISK_RANK[p.risk] > RISK_RANK[a.maxRisk]) return 'above-policy';
  if (!a.permissions.includes(p.permission)) return 'permission';
  if (p.risk === 'R3' && !a.stepUp) return 'step-up';
  return 'confirm';
}

/** Outcomes where the only offer is "open in the module". */
export const OPEN_IN_MODULE: ReadonlySet<GateOutcome> = new Set(['forbidden', 'above-policy', 'level', 'permission', 'step-up', 'unavailable']);

/* ---------------------------------------------------------------- context chips */

export type ContextKind = 'company' | 'module' | 'project' | 'record' | 'selection';

export interface ContextChip {
  id: string;
  kind: ContextKind;
  label: string;
  /** the company chip is fixed: changing company starts a new conversation */
  locked?: boolean;
}

export function buildContext(input: {
  company: { id: string; label: string };
  module?: { id: string; label: string } | null;
  project?: { id: string; label: string } | null;
  record?: { id: string; label: string } | null;
  selection?: { id: string; label: string } | null;
}): ContextChip[] {
  const out: ContextChip[] = [{ id: `company:${input.company.id}`, kind: 'company', label: input.company.label, locked: true }];
  if (input.module) out.push({ id: `module:${input.module.id}`, kind: 'module', label: input.module.label });
  if (input.project) out.push({ id: `project:${input.project.id}`, kind: 'project', label: input.project.label });
  if (input.record) out.push({ id: `record:${input.record.id}`, kind: 'record', label: input.record.label });
  if (input.selection) out.push({ id: `selection:${input.selection.id}`, kind: 'selection', label: input.selection.label });
  return out;
}

export function companyOf(chips: ContextChip[]): string | undefined {
  return chips.find((c) => c.kind === 'company')?.id;
}

/* ---------------------------------------------------------------- conversation state machine */

export type AiBlock =
  | { kind: 'table'; caption: string; head: string[]; rows: string[][]; end?: number[] }
  | { kind: 'sources'; items: AiSource[] }
  | { kind: 'suggestions'; items: AiSuggestion[] }
  | { kind: 'proposal'; proposal: AiProposal }
  | { kind: 'refusal'; title: string; reason: string; openLabel?: string; openTarget?: string }
  | { kind: 'report'; title: string; sections: string[]; meta: string; openTarget?: string }
  | { kind: 'file'; name: string; pages: number; points: Array<{ text: string; page: number }> }
  | { kind: 'untrusted'; source: string; text: string; note: string }
  | { kind: 'notice'; tone: 'info' | 'warning'; text: string };

export interface AiSource {
  id: string;
  kind: 'record' | 'document' | 'page' | 'report';
  label: string;
  meta?: string;
  target?: string;
}

export interface AiSuggestion {
  id: string;
  label: string;
  /** asked as the next question when picked */
  prompt?: string;
  scriptId?: string;
  /** or an app action handled by the consumer */
  target?: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  blocks?: AiBlock[];
  attachment?: { name: string; pages?: number };
  /** characters of `text` revealed so far (assistant) */
  shown: number;
  status: 'streaming' | 'done' | 'stopped';
}

export type ProposalStatus = 'proposed' | 'confirming' | 'executed' | 'cancelled';
export type AiView = 'chat' | 'history' | 'help';

export interface AiState {
  open: boolean;
  view: AiView;
  messages: AiMessage[];
  proposals: Record<string, { proposal: AiProposal; status: ProposalStatus }>;
  context: ContextChip[];
  /** chips the user removed; auto-context does not bring them back until the place changes */
  removed: string[];
  access: AiAccess;
  streamingId: string | null;
}

export type AiEvent =
  | { type: 'open'; view?: AiView }
  | { type: 'close' }
  | { type: 'toggle' }
  | { type: 'view'; view: AiView }
  | { type: 'ask'; id: string; text: string; attachment?: { name: string; pages?: number } }
  | { type: 'answer'; id: string; text: string; blocks?: AiBlock[] }
  | { type: 'tick'; chars: number }
  | { type: 'finish' }
  | { type: 'stop' }
  | { type: 'request-confirm'; id: string }
  | { type: 'confirm'; id: string }
  | { type: 'cancel'; id: string }
  | { type: 'set-context'; chips: ContextChip[] }
  | { type: 'remove-chip'; id: string }
  | { type: 'new' }
  | { type: 'set-access'; access: AiAccess };

export function initialAiState(access: AiAccess, context: ContextChip[] = []): AiState {
  return { open: false, view: 'chat', messages: [], proposals: {}, context, removed: [], access, streamingId: null };
}

/** Visible context: auto chips minus the ones the user removed. */
export function visibleContext(s: Pick<AiState, 'context' | 'removed'>): ContextChip[] {
  return s.context.filter((c) => c.locked || !s.removed.includes(c.id));
}

export function canAsk(s: AiState): boolean {
  return availability(s.access) === 'ok' && s.streamingId === null;
}

export function aiReducer(s: AiState, e: AiEvent): AiState {
  switch (e.type) {
    case 'open': return { ...s, open: true, view: e.view ?? s.view };
    case 'close': return { ...s, open: false };
    case 'toggle': return { ...s, open: !s.open };
    case 'view': return { ...s, view: e.view };
    case 'ask': {
      if (!canAsk(s) || !e.text.trim()) return s;
      return { ...s, view: 'chat', messages: [...s.messages, { id: e.id, role: 'user', text: e.text.trim(), attachment: e.attachment, shown: e.text.length, status: 'done' }] };
    }
    case 'answer': {
      const proposals = { ...s.proposals };
      for (const b of e.blocks ?? []) if (b.kind === 'proposal' && !proposals[b.proposal.id]) proposals[b.proposal.id] = { proposal: b.proposal, status: 'proposed' };
      const msg: AiMessage = { id: e.id, role: 'assistant', text: e.text, blocks: e.blocks, shown: 0, status: e.text ? 'streaming' : 'done' };
      return { ...s, messages: [...s.messages, msg], proposals, streamingId: e.text ? e.id : null };
    }
    case 'tick': {
      if (!s.streamingId) return s;
      let done = false;
      const messages = s.messages.map((m) => {
        if (m.id !== s.streamingId) return m;
        const shown = Math.min(m.text.length, m.shown + Math.max(1, e.chars));
        done = shown >= m.text.length;
        return { ...m, shown, status: done ? ('done' as const) : m.status };
      });
      return { ...s, messages, streamingId: done ? null : s.streamingId };
    }
    case 'finish':
      return s.streamingId ? { ...s, messages: s.messages.map((m) => (m.id === s.streamingId ? { ...m, shown: m.text.length, status: 'done' } : m)), streamingId: null } : s;
    case 'stop':
      return s.streamingId ? { ...s, messages: s.messages.map((m) => (m.id === s.streamingId ? { ...m, status: 'stopped' } : m)), streamingId: null } : s;
    case 'request-confirm': {
      const p = s.proposals[e.id];
      if (!p || p.status !== 'proposed' || gateProposal(p.proposal, s.access) !== 'confirm') return s;
      return { ...s, proposals: { ...s.proposals, [e.id]: { ...p, status: 'confirming' } } };
    }
    case 'confirm': {
      const p = s.proposals[e.id];
      // the explicit confirmation step is mandatory, and the gate is checked again at execution time
      if (!p || p.status !== 'confirming' || gateProposal(p.proposal, s.access) !== 'confirm') return s;
      return { ...s, proposals: { ...s.proposals, [e.id]: { ...p, status: 'executed' } } };
    }
    case 'cancel': {
      const p = s.proposals[e.id];
      if (!p || (p.status !== 'confirming' && p.status !== 'proposed')) return s;
      return { ...s, proposals: { ...s.proposals, [e.id]: { ...p, status: p.status === 'confirming' ? 'proposed' : 'cancelled' } } };
    }
    case 'set-context': {
      const companyChanged = companyOf(s.context) !== undefined && companyOf(e.chips) !== companyOf(s.context);
      const same = e.chips.map((c) => c.id).join('|') === s.context.map((c) => c.id).join('|');
      if (same) return s;
      if (companyChanged) return { ...s, context: e.chips, removed: [], messages: [], proposals: {}, streamingId: null };
      return { ...s, context: e.chips, removed: s.removed.filter((id) => e.chips.some((c) => c.id === id)) };
    }
    case 'remove-chip': {
      const chip = s.context.find((c) => c.id === e.id);
      if (!chip || chip.locked || s.removed.includes(e.id)) return s;
      return { ...s, removed: [...s.removed, e.id] };
    }
    case 'new': return { ...s, view: 'chat', messages: [], proposals: {}, streamingId: null, removed: [] };
    case 'set-access': return { ...s, access: e.access };
  }
}

/** Characters revealed per tick so a reply of any length "streams" in roughly a second and a half. */
export function streamStep(length: number, tickMs = 30, targetMs = 1500): number {
  return Math.max(2, Math.ceil(length / Math.max(1, targetMs / tickMs)));
}
