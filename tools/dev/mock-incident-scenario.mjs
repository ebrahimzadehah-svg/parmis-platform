/* The incident reference scenario for the browser tests (ADR-051), development only, synthetic data only. The rules
   are the real ones: the next required action, the steps and their blockers and the check of the people affected
   come from packages/domain (loaded with jiti); only the storage and the HTTP are faked. The scenario: a fracture
   reported and wrongly recorded as first aid (the case the owner's amendment names) goes from report to assessment
   and to its investigation. Reset: POST /v1/__e2e/reset. */
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
export const dom = await jiti.import('../../packages/domain/src/index.ts');

const U1 = '0193aaaa-0000-7000-8000-0000000000a1';
const P1 = '0193aaaa-0000-7000-8000-000000000101';
const names = { [U1]: 'Demo manager', '0193aaaa-0000-7000-8000-0000000000a2': 'Sara Ahmadi' };
const now = () => new Date().toISOString();
const fresh = () => ({
  id: 'e1', number: 'E2E-INC-001', status: 'reported', kind: 'injury', eventTypes: ['injury', 'dropped-object'], occurredOn: new Date(Date.now() - 864e5).toISOString().slice(0, 10), occurredTime: '09:40',
  title: 'Scaffold clamp fell on a fitter’s foot', location: 'Block B, level 3', description: 'A scaffold clamp fell from level 4 and struck the right foot of a pipe fitter. X-ray at the clinic: fractured metatarsal.',
  immediateAction: 'Area barricaded, first aid, transfer to the clinic.', privacy: true, reportedBy: U1, reportedAt: new Date(Date.now() - 26 * 36e5).toISOString(),
  persons: [{ id: 'p1', seq: 0, person: 'Fitter A (synthetic)', employer: 'subcontractor', employerName: 'Piping subcontractor (synthetic)', jobTitle: 'Pipe fitter', injuryClass: 'first-aid', permanent: false, bodyPart: 'Right foot', nature: 'fracture', daysAway: 0, daysRestricted: 0, returnToWork: 'not-off' }],
  actual: { people: 1, environment: 0, asset: 0, operations: 0 }, potential: { people: 0, environment: 0, asset: 0, operations: 0 },
  assessedBy: null, assessedAt: null, investigationRequired: false, investigationOwner: null, investigationDue: null, reviewedAt: null,
  history: [{ kind: 'status', from: null, to: 'reported', note: null, by: U1, at: new Date(Date.now() - 26 * 36e5).toISOString() }], version: 1,
  stagesDone: {}, sheets: {}, reportable: null,
});
let S = fresh();

function facts() {
  const hipo = dom.isHighPotential(S.potential) || dom.peopleSeverity(S.persons) >= 4;
  return {
    status: S.status, investigationRequired: dom.requiresInvestigation(S.persons, S.potential, S.investigationRequired), hasRootCause: false, openActions: 0,
    reviewRequired: false, classified: S.persons.length === 0 || dom.checkPersons(S.persons, true).length === 0, hipo,
  };
}
function view() {
  const f = facts();
  const cats = dom.casesOf(S.persons);
  const next = dom.nextAction({
    ...f, reviewed: !!S.reviewedAt, investigationStarted: !!S.investigationOwner, severityReviewed: S.history.some((h) => h.kind === 'classification') || !!S.assessedAt,
    persons: S.persons.length, unclassified: S.persons.filter((p) => !p.injuryClass).length, natureConflicts: S.persons.filter(dom.belowNature).length, toVerify: 0,
    formal: false, investigationMissing: S.status === 'investigating' ? ['root-cause'] : [], stagesOpen: { rca: S.status === 'investigating' && openParallel().length ? openParallel() : null, closure: null }, actions: { inWork: 0, toVerify: 0, toReview: 0, total: 0 },
  });
  const w = dom.worstPerson(S.persons);
  return {
    id: S.id, number: S.number, status: S.status, kind: S.kind, eventTypes: S.eventTypes, occurredOn: S.occurredOn, occurredTime: S.occurredTime, title: S.title, location: S.location,
    description: S.description, immediateAction: S.immediateAction, privacy: S.privacy, severity: { actual: { ...S.actual, people: dom.peopleSeverity(S.persons) }, potential: S.potential },
    actualSeverity: dom.worst({ ...S.actual, people: dom.peopleSeverity(S.persons) }), potentialSeverity: dom.worst(S.potential), highPotential: f.hipo, sifPotential: dom.isSifPotential(S.potential),
    category: dom.incidentCategory({ kind: S.kind, injuryClass: w?.injuryClass ?? null, permanent: !!w?.permanent }), verified: !!S.assessedAt, assessedBy: S.assessedBy, assessedAt: S.assessedAt,
    investigationRequired: f.investigationRequired, investigationOwner: S.investigationOwner, investigationDue: S.investigationDue, investigationOverdue: false, reviewedBy: null, reviewedAt: S.reviewedAt,
    processSafety: null, regulatory: null, projectId: P1, unitId: null, discoveredAt: null, employerAwareAt: null, emergency: 'medical', toVerify: [], regulatoryOverdue: false, reopened: 0,
    reportedBy: S.reportedBy, reportedAt: S.reportedAt, closedAt: null, voidReason: null, version: S.version, persons: S.persons, cases: { cases: cats.cases, recordable: cats.recordable, lti: cats.lti, thirdParty: cats.thirdParty },
    personsCount: S.persons.length, actions: [], photos: [], history: S.history, steps: dom.nextSteps(f),
    facts: { investigationRequired: f.investigationRequired, reviewRequired: false, reviewWhy: null, highPotential: f.hipo, classified: f.classified },
    next: { ...next, owners: [], actionDue: null }, pseSuggestionFromPersons: dom.pseFromPersons(S.persons), can: { edit: true, manage: true, medical: true, view: true },
    controls: { profile: 'professional', 'hse.independent-verification': true }, names,
  };
}
/* the procedure of the scenario: flash done at the report, assessment by the step, then containment, preliminary
   investigation and reporting assessment in parallel (the professional starter procedure of packages/domain) */
const PARALLEL = ['contain', 'prelim', 'regulatory'];
const openParallel = () => (S.assessedAt ? PARALLEL.filter((n) => !S.stagesDone[n]) : []);
function stageStatus(id) {
  if (id === 'flash') return 'done';
  if (id === 'assess') return S.assessedAt ? 'done' : 'active';
  if (PARALLEL.includes(id)) return !S.assessedAt ? 'waiting' : S.stagesDone[id] ? 'done' : 'active';
  if (id === 'formal') return S.assessedAt ? 'skipped' : 'waiting';
  return 'waiting';
}
function timeline() {
  const g = dom.hseIncidentProcedure('professional');
  const nodes = g.nodes.map((n) => {
    const status = stageStatus(n.id);
    return { id: n.id, kind: n.kind, human: dom.isHuman(n.kind), name: n.name, status, round: 1, activatedAt: status === 'waiting' || status === 'skipped' ? null : S.reportedAt, doneAt: S.stagesDone[n.id]?.at ?? (n.id === 'flash' ? S.reportedAt : n.id === 'assess' ? S.assessedAt : null), doneBy: status === 'done' ? U1 : null, outcome: status === 'done' ? 'done' : null, people: status === 'waiting' ? [] : [U1], deliverables: [], control: n.control ?? null, deadlines: [] };
  });
  return { runId: 'run-e1', procedure: { key: 'hse-quality.incident.professional', name: { en: 'Incident management (professional)', fr: 'Gestion des incidents (professionnelle)', fa: 'مدیریت حادثه (حرفه‌ای)' }, version: 1 }, status: 'active', timeZone: 'Asia/Tehran', startedAt: S.reportedAt, closedAt: null, now: now(), nodes, edges: g.edges, deadlines: [], events: [], names };
}
const problem = (status, slug, title, errors) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, ...(errors ? { errors } : {}) }];
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const stale = (b) => b.expectedVersion !== undefined && b.expectedVersion !== S.version;

export const scenarioRoutes = [
  ['POST', /^\/__e2e\/reset$/, () => { S = fresh(); return [204, null]; }],
  ['GET', /^\/hse\/incidents\/e1$/, () => [200, view()]],
  ['GET', /^\/hse\/incidents\/e1\/procedure$/, () => [200, { timeline: timeline(), can: { stages: openParallel(), deadlines: {} }, sheets: S.sheets }]],
  ['PUT', /^\/hse\/incidents\/e1\/procedure\/stages\/[^/]+\/sheet$/, (u, raw) => {
    const node = u.split('/')[6]; const sheet = dom.INCIDENT_STAGE_SHEETS[node]; const b = body(raw);
    if (!openParallel().includes(node) || !sheet || sheet.closedBy !== 'form') return problem(409, 'invalid-state', 'This stage is not in progress');
    const issues = dom.checkSheet(sheet, b.data ?? {}, false);
    if (issues.length) return problem(400, 'validation', 'Check the form', issues.map((i) => ({ path: `data.${i.path}`, message: i.code })));
    S.sheets[node] = { round: 1, data: b.data, savedBy: U1, savedAt: now(), submittedBy: null, submittedAt: null }; return [200, { savedAt: now() }];
  }],
  ['POST', /^\/hse\/incidents\/e1\/procedure\/stages\/[^/]+$/, (u, raw) => {
    const node = u.split('/')[6]; const sheet = dom.INCIDENT_STAGE_SHEETS[node]; const b = body(raw);
    if (stale(b)) return problem(409, 'stale-version', 'Changed meanwhile');
    if (!openParallel().includes(node)) return problem(409, 'invalid-state', 'This stage is not in progress');
    let data = null;
    if (sheet?.closedBy === 'form') {
      data = b.data ?? S.sheets[node]?.data ?? {};
      const issues = dom.checkSheet(sheet, data, true);
      if (issues.length) return problem(400, 'validation', 'The form of the stage is not complete', issues.map((i) => ({ path: `data.${i.path}`, message: i.code })));
    }
    if (node === 'regulatory' && !S.reportable) return problem(409, 'reporting-decision-needed', 'Record in Reporting whether the event must be reported');
    if (data) S.sheets[node] = { round: 1, data, savedBy: U1, savedAt: now(), submittedBy: U1, submittedAt: now() };
    S.stagesDone[node] = { at: now() }; S.version++; return [200, { version: S.version }];
  }],
  ['PUT', /^\/hse\/incidents\/e1\/persons$/, (_u, raw) => {
    const b = body(raw); if (stale(b)) return problem(409, 'stale-version', 'Changed meanwhile');
    const persons = (b.persons ?? []).map((p, i) => ({ ...p, id: `p${i + 1}`, seq: i }));
    const issues = dom.checkPersons(persons, false);
    if (issues.length) return problem(400, 'validation', 'Check the people affected', issues.map((i) => ({ path: i.path, message: i.code })));
    S.persons = persons; S.version++; return [200, { version: S.version }];
  }],
  ['PUT', /^\/hse\/incidents\/e1\/classification$/, (_u, raw) => {
    const b = body(raw); if (stale(b)) return problem(409, 'stale-version', 'Changed meanwhile');
    const before = { actual: S.actual, potential: S.potential };
    S.actual = { ...S.actual, ...b.actual }; S.potential = { ...S.potential, ...b.potential };
    S.history.push({ kind: 'classification', from: before, to: { actual: S.actual, potential: S.potential }, note: b.justification ?? null, by: U1, at: now() });
    S.version++; return [200, { version: S.version }];
  }],
  ['POST', /^\/hse\/incidents\/e1\/step$/, (_u, raw) => {
    const b = body(raw); if (stale(b)) return problem(409, 'stale-version', 'Changed meanwhile');
    const f = facts(); const allowed = dom.nextSteps(f).find((x) => x.step === b.step);
    if (!allowed) return problem(409, 'invalid-state', `"${b.step}" is not possible from "${S.status}"`);
    if (allowed.blockedBy === 'classification') return problem(409, 'classification-needed', 'Give each person affected his outcome first');
    if (allowed.blockedBy) return problem(409, 'investigation-needed', 'Blocked');
    const to = dom.stepTarget(b.step, f);
    if (b.step === 'assess') Object.assign(S, { assessedBy: U1, assessedAt: now(), investigationRequired: f.investigationRequired });
    if (b.step === 'start-investigation') Object.assign(S, { investigationOwner: b.owner ?? U1, investigationDue: b.due ?? null });
    S.history.push({ kind: 'status', from: S.status, to, note: b.note ?? null, by: U1, at: now() });
    S.status = to; S.version++; return [200, { status: to, version: S.version }];
  }],
];
