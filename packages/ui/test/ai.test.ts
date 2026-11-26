import { describe, expect, it } from 'vitest';
import {
  AI_LABELS, aiReducer, availability, buildContext, canAsk, forbiddenKind, gateProposal, initialAiState, isAskPaxShortcut, requiredLevel,
  streamStep, usageState, visibleContext, type AiAccess, type AiProposal, type AiState,
} from '../src/ai';

/* PAX Intelligence UI (concept): risk-class gating, the forbidden-for-AI list, availability states, context chips and
   the conversation state machine. Mirrors docs/ai (AI_ARCHITECTURE §6, AI_PERMISSION_MATRIX §3). */

const ACCESS: AiAccess = {
  tenantEnabled: true, moduleEnabled: true, level: 4, maxRisk: 'R2',
  permissions: ['procurement.purchase-request.create', 'procurement.purchase-request.submit', 'finance.cash-flow.create'], usage: { used: 142, limit: 500 },
};

const prop = (over: Partial<AiProposal>): AiProposal => ({
  id: 'p1', action: 'procurement.purchase-request.create-draft', risk: 'R1', title: 'PR', module: 'procurement',
  permission: 'procurement.purchase-request.create', aiPermission: 'ai.copilot.draft', changes: [], confirmLabel: 'Create draft', ...over,
});

const CTX = buildContext({ company: { id: 'co-a', label: 'Sample Co. A' }, module: { id: 'finance', label: 'Finance' }, project: { id: 'p101', label: 'Office Tower' } });

function state(access: AiAccess = ACCESS): AiState {
  return initialAiState(access, CTX);
}

describe('forbidden-for-AI list (AI_ARCHITECTURE §6-2)', () => {
  it.each([
    ['contracts.statement.approve', 'approve'], ['workflow.request.reject', 'approve'], ['workflow.request.return', 'approve'], ['workflow.task.reassign', 'approve'],
    ['finance.voucher.post', 'post'], ['finance.voucher.reverse', 'post'], ['finance.period.close-period', 'post'], ['finance.bank.reconcile', 'post'],
    ['finance.payment.execute', 'payment'], ['finance.payment.create', 'payment'], ['finance.bank-account.update', 'bank-details'],
    ['hr.payroll.finalize', 'payroll'], ['company-core.role.update', 'permissions'], ['company-core.permission.grant', 'permissions'],
    ['workflow.authority.update', 'permissions'], ['documents.file.delete', 'delete'], ['hr.employees.export-restricted', 'restricted-export'],
    ['correspondence.letter.send-external', 'external-message'],
  ])('%s is forbidden (%s)', (action, kind) => {
    expect(forbiddenKind(action)).toBe(kind);
  });

  it('allows drafts, submits and reads', () => {
    for (const a of ['procurement.purchase-request.create-draft', 'procurement.purchase-request.submit', 'finance.cash-flow.prepare-forecast-draft', 'finance.invoices.query', 'finance.payment-request.create-draft']) {
      expect(forbiddenKind(a), a).toBeNull();
    }
  });

  it('forbidden actions can never be confirmed, whatever the level, policy or permission', () => {
    const god: AiAccess = { ...ACCESS, level: 5, maxRisk: 'R3', stepUp: true, permissions: ['contracts.statement.approve'] };
    const p = prop({ id: 'x', action: 'contracts.statement.approve', risk: 'R1', permission: 'contracts.statement.approve' });
    expect(gateProposal(p, god)).toBe('forbidden');
    let s = aiReducer(initialAiState(god, CTX), { type: 'answer', id: 'a1', text: '', blocks: [{ kind: 'proposal', proposal: p }] });
    s = aiReducer(s, { type: 'request-confirm', id: 'x' });
    s = aiReducer(s, { type: 'confirm', id: 'x' });
    expect(s.proposals.x.status).toBe('proposed');
  });
});

describe('risk-class gating (AI_PERMISSION_MATRIX §3)', () => {
  it('maps risk to the minimum AI level', () => {
    expect([requiredLevel('R0'), requiredLevel('R1'), requiredLevel('R2'), requiredLevel('R3')]).toEqual([1, 3, 4, 4]);
  });
  it('R0 needs no confirmation; R1 and R2 need explicit confirmation', () => {
    expect(gateProposal(prop({ risk: 'R0' }), ACCESS)).toBe('none');
    expect(gateProposal(prop({ risk: 'R1' }), ACCESS)).toBe('confirm');
    expect(gateProposal(prop({ risk: 'R2', action: 'procurement.purchase-request.submit', permission: 'procurement.purchase-request.submit' }), ACCESS)).toBe('confirm');
  });
  it('blocks by level, company policy, permission and step-up', () => {
    expect(gateProposal(prop({ risk: 'R1' }), { ...ACCESS, level: 2 })).toBe('level');
    expect(gateProposal(prop({ risk: 'R2' }), { ...ACCESS, level: 3 })).toBe('level');
    expect(gateProposal(prop({ risk: 'R3' }), ACCESS)).toBe('above-policy');
    expect(gateProposal(prop({ permission: 'procurement.purchase-request.approve-budget' }), ACCESS)).toBe('permission');
    const r3: AiAccess = { ...ACCESS, maxRisk: 'R3', permissions: [...ACCESS.permissions, 'finance.payment-request.create'] };
    const payReq = prop({ risk: 'R3', action: 'finance.payment-request.create-draft', permission: 'finance.payment-request.create' });
    expect(gateProposal(payReq, r3)).toBe('step-up');
    expect(gateProposal(payReq, { ...r3, stepUp: true })).toBe('confirm');
  });
  it('nothing is offered when AI is unavailable', () => {
    expect(gateProposal(prop({}), { ...ACCESS, tenantEnabled: false })).toBe('unavailable');
    expect(gateProposal(prop({ risk: 'R0' }), { ...ACCESS, level: 0 })).toBe('unavailable');
  });
});

describe('availability and usage', () => {
  it('reports company off, module off, no access and limit reached in that order', () => {
    expect(availability(ACCESS)).toBe('ok');
    expect(availability({ ...ACCESS, tenantEnabled: false, moduleEnabled: false, level: 0 })).toBe('company-off');
    expect(availability({ ...ACCESS, moduleEnabled: false })).toBe('module-off');
    expect(availability({ ...ACCESS, level: 0 })).toBe('no-access');
    expect(availability({ ...ACCESS, usage: { used: 500, limit: 500 } })).toBe('limit-reached');
  });
  it('usage levels', () => {
    expect(usageState(142, 500)).toEqual({ pct: 28, level: 'ok' });
    expect(usageState(420, 500).level).toBe('warn');
    expect(usageState(600, 500)).toEqual({ pct: 100, level: 'reached' });
    expect(usageState(3, 0).level).toBe('ok');
  });
  it('no questions while AI is unavailable', () => {
    const s = aiReducer(state({ ...ACCESS, moduleEnabled: false }), { type: 'ask', id: 'u1', text: 'hello' });
    expect(s.messages).toHaveLength(0);
  });
});

describe('context chips', () => {
  it('builds company (locked), module, project, record', () => {
    const c = buildContext({ company: { id: 'co-a', label: 'A' }, module: { id: 'contracts', label: 'Contracts' }, record: { id: 'CS-P101-004', label: 'Statement 4' } });
    expect(c.map((x) => x.id)).toEqual(['company:co-a', 'module:contracts', 'record:CS-P101-004']);
    expect(c[0].locked).toBe(true);
  });
  it('removes chips except the company; navigation within the company keeps the conversation', () => {
    let s = aiReducer(state(), { type: 'remove-chip', id: 'project:p101' });
    s = aiReducer(s, { type: 'remove-chip', id: 'company:co-a' });
    expect(visibleContext(s).map((c) => c.id)).toEqual(['company:co-a', 'module:finance']);
    s = aiReducer(s, { type: 'ask', id: 'u1', text: 'q' });
    // same place again: the removed chip stays removed
    s = aiReducer(s, { type: 'set-context', chips: [...CTX] });
    expect(visibleContext(s).map((c) => c.id)).not.toContain('project:p101');
    // new place within the same company: new chips, conversation kept
    s = aiReducer(s, { type: 'set-context', chips: buildContext({ company: { id: 'co-a', label: 'A' }, module: { id: 'project-controls', label: 'PC' } }) });
    expect(s.messages).toHaveLength(1);
    expect(s.removed).toEqual([]);
  });
  it('switching company starts a new conversation', () => {
    let s = aiReducer(state(), { type: 'ask', id: 'u1', text: 'q' });
    s = aiReducer(s, { type: 'set-context', chips: buildContext({ company: { id: 'co-b', label: 'B' } }) });
    expect(s.messages).toEqual([]);
    expect(visibleContext(s).map((c) => c.id)).toEqual(['company:co-b']);
  });
});

describe('conversation state machine', () => {
  it('ask → answer streams → done; no second question while streaming', () => {
    let s = aiReducer(state(), { type: 'ask', id: 'u1', text: '  Show delayed projects  ' });
    expect(s.messages[0]).toMatchObject({ role: 'user', text: 'Show delayed projects' });
    s = aiReducer(s, { type: 'answer', id: 'a1', text: 'Three projects are behind plan.' });
    expect(s.streamingId).toBe('a1');
    expect(canAsk(s)).toBe(false);
    expect(aiReducer(s, { type: 'ask', id: 'u2', text: 'more' }).messages).toHaveLength(2);
    s = aiReducer(s, { type: 'tick', chars: 10 });
    expect(s.messages[1].shown).toBe(10);
    for (let i = 0; i < 5; i++) s = aiReducer(s, { type: 'tick', chars: 10 });
    expect(s.messages[1]).toMatchObject({ status: 'done', shown: 31 });
    expect(s.streamingId).toBeNull();
  });
  it('stop and finish', () => {
    let s = aiReducer(state(), { type: 'answer', id: 'a1', text: 'abcdef' });
    s = aiReducer(aiReducer(s, { type: 'tick', chars: 2 }), { type: 'stop' });
    expect(s.messages[0]).toMatchObject({ status: 'stopped', shown: 2 });
    s = aiReducer(s, { type: 'answer', id: 'a2', text: 'xyz' });
    s = aiReducer(s, { type: 'finish' });
    expect(s.messages[1]).toMatchObject({ status: 'done', shown: 3 });
  });
  it('proposal: needs review then explicit confirm; cancel returns to proposed', () => {
    let s = aiReducer(state(), { type: 'answer', id: 'a1', text: '', blocks: [{ kind: 'proposal', proposal: prop({}) }] });
    expect(s.proposals.p1.status).toBe('proposed');
    expect(aiReducer(s, { type: 'confirm', id: 'p1' }).proposals.p1.status).toBe('proposed'); // no confirm without the dialog step
    s = aiReducer(s, { type: 'request-confirm', id: 'p1' });
    expect(s.proposals.p1.status).toBe('confirming');
    expect(aiReducer(s, { type: 'cancel', id: 'p1' }).proposals.p1.status).toBe('proposed');
    s = aiReducer(s, { type: 'confirm', id: 'p1' });
    expect(s.proposals.p1.status).toBe('executed');
    expect(aiReducer(s, { type: 'request-confirm', id: 'p1' }).proposals.p1.status).toBe('executed');
  });
  it('access withdrawn between review and confirm blocks execution', () => {
    let s = aiReducer(state(), { type: 'answer', id: 'a1', text: '', blocks: [{ kind: 'proposal', proposal: prop({}) }] });
    s = aiReducer(s, { type: 'request-confirm', id: 'p1' });
    s = aiReducer(s, { type: 'set-access', access: { ...ACCESS, tenantEnabled: false } });
    expect(aiReducer(s, { type: 'confirm', id: 'p1' }).proposals.p1.status).toBe('confirming');
  });
  it('R3 above company policy cannot enter confirmation', () => {
    let s = aiReducer(state(), { type: 'answer', id: 'a1', text: '', blocks: [{ kind: 'proposal', proposal: prop({ id: 'r3', risk: 'R3' }) }] });
    s = aiReducer(s, { type: 'request-confirm', id: 'r3' });
    expect(s.proposals.r3.status).toBe('proposed');
  });
  it('new conversation clears messages and proposals; open / close / views', () => {
    let s = aiReducer(state(), { type: 'open', view: 'history' });
    expect(s).toMatchObject({ open: true, view: 'history' });
    s = aiReducer(aiReducer(s, { type: 'ask', id: 'u', text: 'q' }), { type: 'new' });
    expect(s).toMatchObject({ messages: [], proposals: {}, view: 'chat' });
    expect(aiReducer(s, { type: 'toggle' }).open).toBe(false);
  });
  it('stream step scales with length', () => {
    expect(streamStep(10)).toBe(2);
    expect(streamStep(1000)).toBe(20);
  });
});

describe('shortcut and labels', () => {
  it('⌘J / Ctrl J opens Ask PAX; ⌘K does not', () => {
    expect(isAskPaxShortcut({ key: 'j', metaKey: true, ctrlKey: false })).toBe(true);
    expect(isAskPaxShortcut({ key: 'J', metaKey: false, ctrlKey: true })).toBe(true);
    expect(isAskPaxShortcut({ key: 'k', metaKey: true, ctrlKey: false })).toBe(false);
    expect(isAskPaxShortcut({ key: 'j', metaKey: false, ctrlKey: false })).toBe(false);
  });
  const flat = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v).map((x) => `${k}.${x}`) : [k])).sort();
  it('fa, en and fr labels have the same keys', () => {
    expect(flat(AI_LABELS.fa)).toEqual(flat(AI_LABELS.en));
    expect(flat(AI_LABELS.fr)).toEqual(flat(AI_LABELS.en));
  });
  it('Persian labels have no stray English (brand and codes aside) and use Persian yeh/kaf', () => {
    const get = (k: string) => k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], AI_LABELS.fa);
    const bad = flat(AI_LABELS.fa).map((k) => { const v = get(k); return typeof v === 'function' ? (v as (...a: string[]) => string)('۱', '۲') : String(v); })
      .filter((s) => /[A-Za-z]{2,}/.test(s.replace(/\bPAX\b/g, '')) || /[يك]/.test(s));
    expect(bad).toEqual([]);
  });
});
