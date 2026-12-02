/* The nonconformity reference scenario for the browser tests (ADR-051), development only, synthetic data only. The
   rules are the real ones of packages/domain (checkNcrStep, ncrTarget); only the storage and the HTTP are faked. The
   nonconformity was raised by someone else (Sara Ahmadi), so the signed-in quality manager may approve and verify it.
   Reset: POST /v1/__e2e/ncr/reset. */
import { dom } from './mock-incident-scenario.mjs';

const U1 = '0193aaaa-0000-7000-8000-0000000000a1'; const U2 = '0193aaaa-0000-7000-8000-0000000000a2';
const P1 = '0193aaaa-0000-7000-8000-000000000101';
const names = { [U1]: 'Demo manager', [U2]: 'Sara Ahmadi' };
const now = () => new Date().toISOString();
const fresh = () => ({ id: 'n9', number: 'E2E-NCR-001', workKey: 'free:Slab level 4', title: 'Concrete cover below the drawing at slab level 4', severity: 'major', source: 'site', state: 'open',
  raisedBy: U2, raisedAt: new Date(Date.now() - 48 * 36e5).toISOString(), disposition: null, dispositionNote: null, clientApproval: null, cause: null, description: 'Cover measured 32 to 38 mm on axis C; the drawing asks 50 mm.',
  requirement: 'Drawing S-204 note 3: cover 50 mm', containment: 'Pour of level 5 stopped on axis C', cost: null, currency: null, approvedBy: null, verifiedBy: null, closedAt: null, history: [{ at: new Date(Date.now() - 48 * 36e5).toISOString(), by: U2, step: 'raise', note: null }], version: 1 });
let N = fresh();
const STEPS = ['propose', 'approve', 'reject-proposal', 'implement', 'verify', 'close', 'reopen', 'void'];
const facts = (disposition = N.disposition) => ({ state: N.state, author: N.raisedBy === U1, manage: true, request: true, independent: true, disposition, clientApproval: N.clientApproval, openActions: 0, hasCause: !!N.cause?.trim() });
const view = () => ({ ...N, inspectionId: null, voidReason: null, projectId: P1, unitId: null, place: { code: 'A', name: 'برج مسکونی الف' }, work: null, workLabel: 'Slab level 4', actions: [], files: [], names,
  can: { manage: true, request: true, edit: true, addAction: true, selfApproval: N.raisedBy === U1, /* as the server lists them (quality.service.ts): possible steps assume the cause and actions are in place; the
     step itself checks them when taken (DEF-023: the mock used to hide "close" and so missed the card's defect) */
  steps: STEPS.filter((s) => !dom.checkNcrStep(s, { ...facts(), disposition: N.disposition ?? 'rework', clientApproval: N.clientApproval ?? 'x', hasCause: true, openActions: 0 })) },
  blockers: { openActions: 0, cause: !!N.cause?.trim() } });
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title) => [status, { type: `https://pax/problems/${slug}`, title, status, slug }];

export const ncrRoutes = [
  ['POST', /^\/__e2e\/ncr\/reset$/, () => { N = fresh(); return [204, null]; }],
  ['GET', /^\/quality\/ncrs\/n9$/, () => [200, view()]],
  ['PUT', /^\/quality\/ncrs\/n9$/, (_u, raw) => {
    const b = body(raw);
    for (const k of ['description', 'requirement', 'containment', 'cause', 'cost', 'currency']) if (k in b) N[k] = b[k];
    N.version++; return [200, { version: N.version }];
  }],
  ['POST', /^\/quality\/ncrs\/n9\/step$/, (_u, raw) => {
    const b = body(raw);
    const issue = dom.checkNcrStep(b.step, facts(b.step === 'propose' ? b.disposition ?? null : N.disposition));
    if (issue) return problem(409, issue === 'cause' ? 'cause-needed' : issue === 'self-approval' ? 'self-approval' : 'invalid-state', `${b.step}: ${issue}`);
    if (b.step === 'propose') { N.disposition = b.disposition; N.dispositionNote = b.dispositionNote ?? null; }
    if (b.step === 'approve') { N.clientApproval = b.clientApproval ?? N.clientApproval; N.approvedBy = U1; }
    if (b.step === 'verify') N.verifiedBy = U1;
    if (b.step === 'close') N.closedAt = now();
    N.history.push({ at: now(), by: U1, step: b.step, note: b.note ?? null });
    N.state = dom.ncrTarget(b.step); N.version++;
    return [200, { state: N.state, version: N.version }];
  }],
];
