/* The engineering and document control reference scenario for the browser tests (ADR-089, ADR-051), development only,
   synthetic data only. The rules are the real ones of packages/domain (engineering.ts: revision codes, review status,
   construction verdict, progress, transmittal checks); only the storage and the HTTP are faked. The approval engine is
   played by POST /__e2e/eng/approve/:revisionId. Reset: POST /__e2e/eng/reset. */
import { dom } from './mock-incident-scenario.mjs';

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const U1 = '0193aaaa-0000-7000-8000-0000000000a1'; const U2 = '0193aaaa-0000-7000-8000-0000000000a2';
const project = { id: P1, code: 'A', name: 'برج مسکونی الف' };
const settings0 = () => ({ revFormat: 'alpha-then-numeric', codes: dom.CODE_PRESETS.pax.map((c) => ({ ...c })), credits: structuredClone(dom.DEFAULT_CREDIT_TABLE), clientApproval: true, answerDays: 14, resubmitDays: null, workingDays: false, externalReview: false, deemed: null });
const today = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
let seq = 0; const nid = (p) => `${p}${++seq}`;
const hist = (step, note = null) => ({ at: new Date().toISOString(), by: U1, step, note });

let S;
function fresh() {
  seq = 100;
  S = { sigs: [], settings: settings0(), docs: [], revs: [], trs: [], lines: [], comments: [], files: {}, trNo: 0, pkgs: [], ins: [], inLines: [], inNo: 0, qs: [], qNo: 0, trends: [], blobs: {}, books: [], hoNo: 0, rules: [], copies: [], tags: [], docTags: [], classes: {}, refOn: true, values: [] };
  /* one drawing already usable for construction, one specification with the client, so the home is not empty */
  const d1 = { id: 'd1', number: 'A-ST-DWG-001', title: 'نقشه‌ی فونداسیون', discipline: 'ST', docType: 'drawing', originator: 'own', weight: 3, plannedOn: '2026-06-01', clientApproval: true, status: 'active', cancelReason: null, history: [hist('register')], version: 1 };
  const d2 = { id: 'd2', number: 'A-ME-SPC-002', title: 'مشخصات فنی تهویه', discipline: 'ME', docType: 'specification', originator: 'own', weight: 1, plannedOn: '2026-07-01', clientApproval: true, status: 'active', cancelReason: null, history: [hist('register')], version: 1 };
  S.docs.push(d1, d2);
  S.revs.push({ id: 'r1', documentId: 'd1', code: 'A', purpose: 'IFA', state: 'superseded', issuedOn: '2026-05-10', clientCode: '2', description: null, author: U1, requestId: null, history: [], version: 3 },
    { id: 'r2', documentId: 'd1', code: '0', purpose: 'IFC', state: 'issued', issuedOn: '2026-06-02', clientCode: '1', description: null, author: U1, requestId: null, history: [], version: 3 },
    { id: 'r3', documentId: 'd2', code: 'A', purpose: 'IFR', state: 'issued', issuedOn: '2026-11-20', clientCode: null, description: null, author: U1, requestId: null, history: [], version: 2 });
  S.trs.push({ id: 't1', number: 'A-TR-0001', recipient: 'دفتر فنی کارفرما', via: 'email', purpose: 'IFR', note: null, state: 'sent', sentOn: addDays(today(), -7), dueOn: addDays(today(), 7), history: [], version: 2 });
  S.lines.push({ id: 'l1', transmittalId: 't1', documentId: 'd2', revisionId: 'r3', sheets: null, copies: null, clientCode: null, answeredOn: null, answerRef: null });
  S.trNo = 1;
}
fresh();

/* E-2a: the code that decides is the client's, else ours to the vendor */
const facts = (r) => ({ id: r.id, code: r.code, purpose: r.purpose, state: r.state, issuedOn: r.issuedOn, clientCode: dom.decisiveCode(r.clientCode ?? null, r.vendorCode ?? null) });
const needsCode = (d) => !!d.clientApproval || !!d.packageId;
const revsOf = (docId) => S.revs.filter((r) => r.documentId === docId);
function awaiting() {
  const m = new Map();
  for (const l of S.lines) { const t = S.trs.find((x) => x.id === l.transmittalId); if (t?.state === 'sent' && !l.clientCode && ['IFR', 'IFA', 'IFC'].includes(t.purpose)) m.set(l.revisionId, t.dueOn); }
  return m;
}
const revView = (r, w = awaiting()) => ({ ...facts(r), documentId: r.documentId, description: r.description, author: r.author, requestId: r.requestId, transmittalId: null, clientAnsweredOn: null, history: r.history, version: r.version, vendorCode: r.vendorCode ?? null, receivedOn: r.receivedOn ?? null, resubmitDueOn: r.resubmitDueOn ?? null,
  status: dom.reviewStatus({ ...facts(r), awaitingClient: w.has(r.id), dueOn: w.get(r.id) ?? null }, today(), S.settings.codes), files: (S.files[r.id] ?? []) });
function registerItem(d) {
  const revs = revsOf(d.id); const f = revs.map(facts); const cur = dom.currentRevision(f); const last = revs.at(-1);
  return { ...d, current: cur ? { id: cur.id, code: cur.code, purpose: cur.purpose, clientCode: cur.clientCode, issuedOn: cur.issuedOn } : null, latest: last ? revView(last) : null,
    weightUsed: dom.documentWeight({ weight: d.weight ?? null, docType: d.docType }, S.settings.credits.typeHours),
    progress: d.status === 'cancelled' ? 0 : dom.documentProgress(f, dom.creditsFor(S.settings.credits, d.docType), S.settings.codes), late: d.status === 'active' && !!d.plannedOn && d.plannedOn < today() && !f.some((r) => r.state === 'issued' || r.state === 'superseded'),
    openComments: S.comments.filter((c) => c.documentId === d.id && c.state !== 'closed').length, construction: dom.constructionUse(f, needsCode(d), S.settings.codes), resubmitDue: null };
}
const register = () => ({ project, settings: S.settings, items: S.docs.map(registerItem), disciplines: [...new Set([...dom.DEFAULT_DISCIPLINES, ...S.docs.map((d) => d.discipline)])], docTypes: dom.DOC_TYPES, can: { manage: true, approve: true, send: true } });
function trView(t) {
  const ls = S.lines.filter((l) => l.transmittalId === t.id).map((l) => { const d = S.docs.find((x) => x.id === l.documentId); const r = S.revs.find((x) => x.id === l.revisionId); return { deemed: false, ...l, number: d.number, title: d.title, code: r.code,
    deemable: dom.deemedIssues({ rule: S.settings.deemed ?? null, kind: t.kind ?? 'issue', state: t.state, purpose: t.purpose, dueOn: t.dueOn, clientCode: l.clientCode }, today()).length === 0 }; });
  return { kind: 'issue', packageId: null, ...t, lines: ls, ...dom.transmittalStatus({ state: t.state, dueOn: t.dueOn, lines: ls }, today()) };
}
/* E-2g: a revision already on a transmittal to the client (not cancelled), other than one */
const forwarded = (rid, except = null) => S.lines.some((l) => l.revisionId === rid && l.transmittalId !== except && ((t) => t && (t.kind ?? 'issue') === 'issue' && t.state !== 'cancelled')(S.trs.find((x) => x.id === l.transmittalId)));
const forwardable = (r, except = null) => { const d = S.docs.find((x) => x.id === r.documentId); return !!d?.packageId && d.status === 'active' && !dom.forwardIssues({ vendor: true, clientReview: !!d.clientApproval, state: r.state, ourCode: r.vendorCode ?? null, forwarded: forwarded(r.id, except) }, S.settings.codes).length; };
const ready = () => [
  ...S.revs.filter((r) => r.state === 'approved' && !S.docs.find((d) => d.id === r.documentId)?.packageId).map((r) => { const d = S.docs.find((x) => x.id === r.documentId); return { revisionId: r.id, documentId: d.id, number: d.number, title: d.title, code: r.code, vendor: null }; }),
  ...S.revs.filter((r) => forwardable(r)).map((r) => { const d = S.docs.find((x) => x.id === r.documentId); return { revisionId: r.id, documentId: d.id, number: d.number, title: d.title, code: r.code, vendor: { package: S.pkgs.find((p) => p.id === d.packageId)?.number ?? '', code: r.vendorCode } }; }),
];
/* E-2f: a controlled copy as the server shows it */
const copyView = (c) => { const d = S.docs.find((x) => x.id === c.documentId); const r = S.revs.find((x) => x.id === c.revisionId); const t = S.trs.find((x) => x.id === c.transmittalId);
  return { ...c, number: d?.number ?? '', title: d?.title ?? '', rev: r?.code ?? '', purpose: r?.purpose ?? null, transmittal: t?.number ?? null, supersededByRev: S.revs.find((x) => x.id === c.supersededBy)?.code ?? null, state: dom.copyState(c) }; };
const body = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };
const problem = (status, slug, title, errors) => [status, { type: `https://pax/problems/${slug}`, title, status, slug, ...(errors ? { errors: errors.map((m) => ({ path: 'engineering', message: m })) } : {}) }];

export const engineeringRoutes = [
  ['POST', /^\/__e2e\/eng\/reset$/, () => { fresh(); return [204, null]; }],
  /* the approval engine: the discipline lead and the project manager approved */
  ['POST', /^\/__e2e\/eng\/approve\/[^/]+$/, (u) => { const r = S.revs.find((x) => x.id === u.split('/').pop()); if (!r || r.state !== 'in-review') return problem(409, 'invalid-state', 'Not in review'); r.state = 'approved'; r.version++; r.history.push(hist('approved')); return [204, null]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/overview$/, () => {
    const reg = register(); const live = reg.items.filter((i) => i.status === 'active'); const trs = S.trs.map(trView);
    const discs = [...new Set(live.map((i) => i.discipline))].sort();
    return [200, { project, indicators: { documents: live.length, progress: dom.registerProgress(live.map((i) => ({ weight: i.weightUsed.weight, progress: i.progress }))), unweighted: live.filter((i) => i.weightUsed.source === 'none').length, inReview: live.filter((i) => i.latest?.state === 'in-review').length, ready: ready().length,
      withClient: live.filter((i) => ['with-client', 'client-overdue'].includes(i.latest?.status)).length, overdueAnswers: trs.filter((x) => x.overdue).length, late: live.filter((i) => i.late).length,
      openComments: S.comments.filter((c) => c.state === 'open').length, overdueComments: 0, forConstruction: live.filter((i) => i.construction.usable).length },
    byDiscipline: discs.map((k) => { const xs = live.filter((i) => i.discipline === k); return { discipline: k, documents: xs.length, progress: dom.registerProgress(xs.map((i) => ({ weight: i.weightUsed.weight, progress: i.progress }))) ?? 0 }; }),
    work: [...S.copies.filter((c) => c.userId === U1 && !c.ackOn && !c.supersededOn).map((c) => { const v = copyView(c); return { kind: 'copy', id: c.id, label: `${v.number} rev ${v.rev}`, sub: v.title }; }), ...ready().map((r) => ({ kind: 'transmit', id: r.documentId, label: `${r.number} rev ${r.code}`, sub: r.title })), ...trs.filter((x) => x.overdue).map((x) => ({ kind: 'chase', id: x.id, label: x.number, sub: x.recipient }))],
    can: { manage: true, approve: true, send: true } }];
  }],
  ['GET', /^\/engineering\/projects\/[^/]+\/documents$/, () => [200, register()]],
  ['POST', /^\/engineering\/projects\/[^/]+\/documents$/, (_u, raw) => {
    const b = body(raw);
    if (S.docs.some((d) => d.number === b.number)) return problem(409, 'duplicate-number', 'Another document of the project has this number');
    if (b.packageId && !['vendor', 'subcontractor'].includes(b.originator)) return problem(400, 'validation', 'A package document is the vendor\'s', ['originator']);
    const d = { id: nid('d'), number: b.number, clientNumber: b.clientNumber ?? null, packageId: b.packageId ?? null, vendorNumber: b.vendorNumber ?? null, activityId: b.activityId ?? null, title: b.title, discipline: b.discipline, docType: b.docType, originator: b.originator, weight: b.weight ?? null, plannedOn: b.plannedOn ?? null, clientApproval: b.clientApproval ?? true, status: 'active', cancelReason: null, history: [hist('register')], version: 1 };
    S.docs.push(d); return [201, { id: d.id }];
  }],
  ['GET', /^\/engineering\/projects\/[^/]+\/activities$/, () => [200, { items: [{ id: 'act-e1', code: 'E1', name: 'طراحی سازه', plannedStart: '2026-05-01', plannedFinish: '2026-08-30', progress: 40, drivenByDocuments: true, proposed: null }], schedule: true }]],
  ['POST', /^\/engineering\/projects\/[^/]+\/documents\/import$/, (_u, raw) => {
    const b = body(raw); const have = new Set(S.docs.map((d) => d.number.toUpperCase()));
    const exists = []; const ready = []; const issues = [];
    for (const d of b.docs) { if (have.has(d.number.toUpperCase())) exists.push(d.number); else if (d.activityCode && d.activityCode !== 'E1') issues.push({ row: d.row, field: 'activity', code: 'unknown-activity' }); else ready.push(d); }
    if (!b.dryRun) for (const d of ready) S.docs.push({ id: nid('d'), number: d.number, clientNumber: d.clientNumber ?? null, activityId: d.activityCode ? 'act-e1' : null, title: d.title, discipline: d.discipline, docType: d.docType, originator: d.originator, weight: d.weight ?? null, plannedOn: d.plannedOn ?? null, clientApproval: true, status: 'active', cancelReason: null, history: [hist('import')], version: 1 });
    return [200, { created: b.dryRun ? [] : ready.map((d) => d.number), willCreate: b.dryRun ? ready.map((d) => d.number) : [], exists, issues }];
  }],
  /* the client's reviewer in PAX (the mock's user plays them) */
  ['GET', /^\/engineering\/review$/, () => [200, { items: S.settings.externalReview ? S.trs.filter((t) => t.via === 'pax' && t.state !== 'draft').map(trView) : [] }]],
  ['GET', /^\/engineering\/review\/transmittals\/[^/]+$/, (u) => { const t = S.trs.find((x) => x.id === u.split('/').pop() && x.via === 'pax'); if (!t || !S.settings.externalReview) return problem(404, 'not-found', 'Not found');
    const tv = trView(t); return [200, { project, codes: S.settings.codes, transmittal: tv, files: Object.fromEntries(tv.lines.map((l) => [l.revisionId, S.files[l.revisionId] ?? []])), comments: S.comments.filter((c) => tv.lines.some((l) => l.revisionId === c.revisionId) && c.source !== 'internal') }]; }],
  ['POST', /^\/engineering\/review\/transmittals\/[^/]+\/answer$/, (u, raw) => {
    const t = S.trs.find((x) => x.id === u.split('/')[4]); const b = body(raw);
    for (const x of b.lines) for (const m of x.marks ?? []) { const l = S.lines.find((y) => y.id === x.lineId); const is = dom.markIssues(m.mark, S.files[l.revisionId] ?? []); if (is.length) return problem(400, 'validation', 'The place on the sheet is not right', is.map((i) => `mark:${i}`)); }
    for (const x of b.lines) { const l = S.lines.find((y) => y.id === x.lineId); if (!S.settings.codes.some((c) => c.code === x.code)) return problem(400, 'validation', 'Unknown code', ['code']);
      Object.assign(l, { clientCode: x.code, answeredOn: today(), clientSigned: true }); Object.assign(S.revs.find((r) => r.id === l.revisionId), { clientCode: x.code });
      S.sigs.push({ revisionId: l.revisionId, type: 'client-answer', signer: U1, method: 'session', statement: `${t.number} code ${x.code}`, at: new Date().toISOString(), files: [] });
      if (x.comment) S.comments.push({ id: nid('c'), revisionId: l.revisionId, documentId: l.documentId, seq: 1, source: 'client', text: x.comment, responsible: null, dueOn: null, state: 'open', response: null, responseKind: null, overdue: false, history: [], version: 1 });
      /* E-2j: the reviewer's boxes on the sheet, each a comment at its place */
      for (const m of x.marks ?? []) S.comments.push({ id: nid('c'), revisionId: l.revisionId, documentId: l.documentId, seq: S.comments.filter((c) => c.revisionId === l.revisionId).length + 1, source: 'client', text: m.text, mark: m.mark, responsible: null, dueOn: null, state: 'open', response: null, responseKind: null, overdue: false, history: [], version: 1 }); }
    if (S.lines.filter((l) => l.transmittalId === t.id).every((l) => l.clientCode)) t.state = 'answered';
    t.version++; return [204, null];
  }],
  ['GET', /^\/engineering\/projects\/[^/]+\/settings$/, () => [200, { settings: S.settings, can: { manage: true } }]],
  ['PUT', /^\/engineering\/projects\/[^/]+\/settings$/, (_u, raw) => { const b = body(raw); const issues = dom.codeSetIssues(b.codes ?? []); if (issues.length) return problem(400, 'validation', 'The code set is not sound', issues.map((x) => `codes:${x}`));
    const di = dom.deemedRuleIssues(b.deemed ? { code: b.deemed.code, clause: b.deemed.clause.trim() } : null, b.codes); if (di.length) return problem(400, 'validation', 'Deemed approval', di.map((x) => `deemed:${x}`)); S.settings = b; return [204, null]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/comments$/, () => [200, { items: S.comments.map((c) => { const d = S.docs.find((x) => x.id === c.documentId); const r = S.revs.find((x) => x.id === c.revisionId); return { ...c, documentNumber: d.number, documentTitle: d.title, revisionCode: r.code }; }), names: {}, can: { manage: true, close: true } }]],
  ['GET', /^\/engineering\/projects\/[^/]+\/transmittals$/, () => [200, { items: [...S.trs].reverse().map(trView), ready: ready(), settings: S.settings, can: { send: true } }]],
  ['POST', /^\/engineering\/projects\/[^/]+\/transmittals$/, (_u, raw) => {
    const b = body(raw);
    for (const l of b.lines) { const r = S.revs.find((x) => x.id === l.revisionId); const d = S.docs.find((x) => x.id === r?.documentId);
      if (d?.packageId) { const issues = dom.forwardIssues({ vendor: true, clientReview: !!d.clientApproval, state: r.state, ourCode: r.vendorCode ?? null, forwarded: forwarded(r.id) }, S.settings.codes); if (issues.length) return problem(400, 'validation', 'Not forwardable', issues.map((x) => `forward:${x}`)); } }
    const t = { id: nid('t'), number: null, recipient: b.recipient, via: b.via, purpose: b.purpose, note: b.note ?? null, state: 'draft', sentOn: null, dueOn: null, history: [hist('prepare')], version: 1 };
    S.trs.push(t);
    for (const l of b.lines) { const r = S.revs.find((x) => x.id === l.revisionId); S.lines.push({ id: nid('l'), transmittalId: t.id, documentId: r.documentId, revisionId: r.id, sheets: l.sheets ?? null, copies: null, clientCode: null, answeredOn: null, answerRef: null }); }
    return [201, { id: t.id }];
  }],
  ['GET', /^\/engineering\/projects\/[^/]+\/construction$/, () => [200, { items: S.docs.filter((d) => d.status === 'active').map((d) => { const v = dom.constructionUse(revsOf(d.id).map(facts), needsCode(d), S.settings.codes); return { documentId: d.id, number: d.number, title: d.title, discipline: d.discipline, usable: v.usable, reason: v.usable ? null : v.reason, revisionId: v.usable ? v.revisionId : null, code: v.usable ? v.code : null }; }) }]],
  ['GET', /^\/engineering\/documents\/[^/]+$/, (u) => {
    const d = S.docs.find((x) => x.id === u.split('/').pop()); if (!d) return problem(404, 'not-found', 'Not found');
    const revs = revsOf(d.id); const f = revs.map(facts); const w = awaiting();
    return [200, { project, settings: S.settings, document: { ...d, clientNumber: d.clientNumber ?? null, vendorNumber: d.vendorNumber ?? null, package: d.packageId ? (({ id, number, supplier }) => ({ id, number, supplier }))(S.pkgs.find((p) => p.id === d.packageId)) : null, activityId: d.activityId ?? null, activity: d.activityId ? { code: 'E1', name: 'طراحی سازه', progress: 40 } : null }, revisions: revs.map((r) => revView(r, w)), current: dom.currentRevision(f)?.id ?? null, construction: dom.constructionUse(f, needsCode(d), S.settings.codes), progress: dom.documentProgress(f, dom.creditsFor(S.settings.credits, d.docType), S.settings.codes),
      nextCode: dom.nextRevCode(f, S.settings.revFormat), comments: S.comments.filter((c) => c.documentId === d.id),
      transmittals: S.lines.filter((l) => l.documentId === d.id).map((l) => { const t = S.trs.find((x) => x.id === l.transmittalId); return { id: t.id, number: t.number, purpose: t.purpose, state: t.state, sentOn: t.sentOn, dueOn: t.dueOn, recipient: t.recipient, revisionId: l.revisionId, clientCode: l.clientCode, answeredOn: l.answeredOn, answerRef: l.answerRef }; }),
      vendorReview: (() => { const r = revs.find((x) => x.state === 'in-review' && !x.requestId && d.packageId); return r ? { revisionId: r.id, version: r.version } : null; })(),
      review: null, names: { [U1]: 'مدیر نمونه', [U2]: 'سارا احمدی' }, copies: S.copies.filter((c) => c.documentId === d.id).reverse().map(copyView), signatures: S.sigs.filter((x) => revs.some((r) => r.id === x.revisionId)), can: { manage: d.status === 'active', approve: true, send: true } }];
  }],
  ['POST', /^\/engineering\/documents\/[^/]+\/revisions$/, (u, raw) => {
    const d = S.docs.find((x) => x.id === u.split('/')[3]); const b = body(raw); const prev = revsOf(d.id);
    if (d.packageId) return problem(409, 'invalid-state', 'A vendor document\'s revision comes through an incoming transmittal');
    if (prev.some((r) => ['draft', 'in-review', 'approved'].includes(r.state))) return problem(409, 'invalid-state', 'A revision is in progress');
    const code = b.code || dom.nextRevCode(prev.map(facts), S.settings.revFormat);
    const issue = dom.revCodeIssue(code, prev); if (issue) return problem(400, 'validation', 'Bad code', [issue]);
    const r = { id: nid('r'), documentId: d.id, code, purpose: null, state: 'draft', issuedOn: null, clientCode: null, description: b.description ?? null, author: U1, requestId: null, history: [hist('create')], version: 1 };
    S.revs.push(r); S.files[r.id] = (b.fileIds ?? []).map((id) => ({ id, name: `${id}.pdf`, mime: 'application/pdf', kind: 'pdf', size: 1000 }));
    return [201, { id: r.id, code }];
  }],
  ['PUT', /^\/engineering\/revisions\/[^/]+$/, (u, raw) => { const r = S.revs.find((x) => x.id === u.split('/').pop()); const b = body(raw); if (r.state !== 'draft') return problem(409, 'invalid-state', 'Only a draft'); r.description = b.description ?? null; S.files[r.id] = (b.fileIds ?? []).map((id) => ({ id, name: `${id}.pdf`, mime: 'application/pdf', kind: 'pdf', size: 1000 })); r.version++; return [204, null]; }],
  ['POST', /^\/engineering\/revisions\/[^/]+\/submit$/, (u) => {
    const r = S.revs.find((x) => x.id === u.split('/')[3]); const before = revsOf(r.documentId).filter((x) => x.id !== r.id && ['issued', 'superseded'].includes(x.state)).map((x) => x.id);
    const issues = dom.submitIssues({ files: (S.files[r.id] ?? []).length, openCommentsBefore: S.comments.filter((c) => before.includes(c.revisionId) && c.state === 'open').length });
    if (issues.length) return problem(400, 'validation', 'Cannot submit', issues);
    r.state = 'in-review'; r.requestId = `req-${r.id}`; r.version++; r.history.push(hist('submit')); return [200, { state: 'in-review' }];
  }],
  ['POST', /^\/engineering\/revisions\/[^/]+\/cancel$/, (u) => { const r = S.revs.find((x) => x.id === u.split('/')[3]); if (!dom.revisionTarget('cancel', r.state)) return problem(409, 'invalid-state', 'Not cancellable'); r.state = 'cancelled'; r.version++; return [204, null]; }],
  ['POST', /^\/engineering\/revisions\/[^/]+\/comments$/, (u, raw) => { const r = S.revs.find((x) => x.id === u.split('/')[3]); const b = body(raw);
    /* E-2i: a box on one of the revision's own drawings, by the real domain rule */
    if (b.mark) { const issues = dom.markIssues(b.mark, S.files[r.id] ?? []); if (issues.length) return problem(400, 'validation', 'The place on the sheet is not right', issues.map((x) => `mark:${x}`)); }
    S.comments.push({ mark: b.mark ?? null, id: nid('c'), revisionId: r.id, documentId: r.documentId, seq: S.comments.filter((c) => c.revisionId === r.id).length + 1, source: b.source, text: b.text, responsible: null, dueOn: b.dueOn ?? null, state: 'open', response: null, responseKind: null, overdue: false, history: [hist('raise')], version: 1 }); return [201, { id: 'c' }]; }],
  ['POST', /^\/engineering\/comments\/[^/]+\/step$/, (u, raw) => { const c = S.comments.find((x) => x.id === u.split('/')[3]); const b = body(raw); const next = dom.commentTarget(b.step, c.state); if (!next) return problem(409, 'invalid-state', 'Not possible'); c.state = next; if (b.step === 'answer') { c.response = b.response; c.responseKind = b.responseKind; } c.version++; return [204, null]; }],
  ['GET', /^\/engineering\/transmittals\/[^/]+$/, (u) => { const t = S.trs.find((x) => x.id === u.split('/').pop()); return t ? [200, { project, codes: S.settings.codes, deemed: S.settings.deemed ?? null, transmittal: trView(t), names: {}, can: { send: true } }] : problem(404, 'not-found', 'Not found'); }],
  ['POST', /^\/engineering\/transmittals\/[^/]+\/send$/, (u, raw) => {
    const t = S.trs.find((x) => x.id === u.split('/')[3]); const b = body(raw); const ls = S.lines.filter((l) => l.transmittalId === t.id);
    const dueOn = b.dueOn ?? (['IFR', 'IFA'].includes(t.purpose) ? addDays(b.sentOn, S.settings.answerDays) : null);
    const ok = new Set(ls.map((l) => S.revs.find((r) => r.id === l.revisionId)).filter((r) => forwardable(r, t.id)).map((r) => r.id));
    const issues = dom.transmittalIssues({ lines: ls.map((l) => ({ documentId: l.documentId, revisionState: ok.has(l.revisionId) ? 'approved' : S.revs.find((r) => r.id === l.revisionId).state })), purpose: t.purpose, dueOn, sentOn: b.sentOn });
    if (issues.length) return problem(400, 'validation', 'Cannot send', issues);
    /* DEF-131 (and its recheck): the server's rule (@pax/domain sendDateIssues) */
    const deemedOn = (t.kind ?? 'issue') !== 'return' && !!S.settings.deemed;
    const dates = dom.sendDateIssues({ sentOn: b.sentOn, dueOn, today: today(), contractualDue: ['IFR', 'IFA'].includes(t.purpose) ? addDays(b.sentOn, S.settings.answerDays) : null, deemedOn, lateReason: b.late?.reason ?? null, lateEvidence: b.late?.fileIds?.length ?? 0 });
    if (dates.length) return problem(400, 'validation', 'Cannot send', dates.map((x) => `send:${x}`));
    if (deemedOn && dom.sentLate(b.sentOn, today()) && b.late) t.lateSend = `registered ${today()} for ${b.sentOn}: ${b.late.reason}`;
    t.number = `A-TR-${String(++S.trNo).padStart(4, '0')}`;
    for (const l of ls) { const r = S.revs.find((x) => x.id === l.revisionId); for (const o of revsOf(r.documentId).filter((x) => x.state === 'issued' && x.id !== r.id)) o.state = 'superseded'; Object.assign(r, { state: 'issued', purpose: t.purpose, issuedOn: r.issuedOn ?? b.sentOn }); r.version++; }
    Object.assign(t, { state: 'sent', sentOn: b.sentOn, dueOn }); t.version++;
    /* E-2f: the domain's matrix, as the server's distributeIssued */
    if ((t.kind ?? 'issue') === 'issue') for (const l of ls) {
      const r = S.revs.find((x) => x.id === l.revisionId); const d = S.docs.find((x) => x.id === r.documentId);
      for (const c of S.copies.filter((c) => c.documentId === d.id && c.revisionId !== r.id && !c.supersededOn)) Object.assign(c, { supersededOn: b.sentOn, supersededBy: r.id, version: c.version + 1 });
      for (const c of dom.recipientsFor({ discipline: d.discipline, docType: d.docType }, t.purpose, S.rules)) S.copies.push({ id: nid('cp'), documentId: d.id, revisionId: r.id, transmittalId: t.id, ...c, sentOn: b.sentOn, ackOn: null, ackBy: null, ackRef: null, supersededOn: null, supersededBy: null, version: 1 });
    }
    return [200, { number: t.number }];
  }],
  ['POST', /^\/engineering\/transmittals\/[^/]+\/answer$/, (u, raw) => {
    const t = S.trs.find((x) => x.id === u.split('/')[3]); const b = body(raw);
    /* DEF-130: the server's rule (@pax/domain answerChange): an answer once; a correction needs a reason; never over the client's own signature */
    const changes = b.lines.map((x) => { const l = S.lines.find((y) => y.id === x.lineId); return [x, l, dom.answerChange({ existing: l.clientCode ?? null, next: x.code, deemed: !!l.deemed, documentCancelled: S.docs.find((d) => d.id === l.documentId)?.status === 'cancelled', clientSigned: !!l.clientSigned, reason: x.correction ?? null })]; });
    const bad = changes.find(([, , c]) => !['new', 'same', 'correct'].includes(c));
    if (bad) return problem(409, 'invalid-state', 'Not answered', [bad[2]]);
    for (const [x, l, c] of changes) { if (c === 'same') continue; if (c === 'correct') l.correctedFrom = l.clientCode; Object.assign(l, { clientCode: x.code, answeredOn: x.answeredOn, answerRef: x.ref ?? null }); Object.assign(S.revs.find((r) => r.id === l.revisionId), { clientCode: x.code }); }
    for (const c of b.comments ?? []) { const l = S.lines.find((y) => y.id === c.lineId); S.comments.push({ id: nid('c'), revisionId: l.revisionId, documentId: l.documentId, seq: S.comments.filter((x) => x.revisionId === l.revisionId).length + 1, source: 'client', text: c.text, responsible: null, dueOn: null, state: 'open', response: null, responseKind: null, overdue: false, history: [], version: 1 }); }
    if (S.lines.filter((l) => l.transmittalId === t.id).every((l) => l.clientCode)) t.state = 'answered';
    t.version++; return [204, null];
  }],
  /* E-2e: approval deemed under the project's contract (the domain's rule decides, as the server) */
  ['POST', /^\/engineering\/transmittals\/[^/]+\/deemed$/, (u, raw) => {
    const t = S.trs.find((x) => x.id === u.split('/')[3]); const b = body(raw); const rule = S.settings.deemed ?? null;
    if (b.expectedVersion !== t.version) return problem(409, 'version-conflict', 'Changed meanwhile');
    for (const id of b.lineIds) { const l = S.lines.find((y) => y.id === id && y.transmittalId === t.id); if (!l) return problem(400, 'validation', 'Another transmittal');
      const issues = dom.deemedIssues({ rule, kind: t.kind ?? 'issue', state: t.state, purpose: t.purpose, dueOn: t.dueOn, clientCode: l.clientCode }, today());
      if (issues.length) return problem(409, 'invalid-state', 'Not deemed', issues.map((x) => `deemed:${x}`)); }
    const on = dom.deemedOn(t.dueOn);
    for (const id of b.lineIds) { const l = S.lines.find((y) => y.id === id); Object.assign(l, { clientCode: rule.code, answeredOn: on, answerRef: rule.clause.slice(0, 120), deemed: true }); Object.assign(S.revs.find((r) => r.id === l.revisionId), { clientCode: rule.code });
      S.sigs.push({ revisionId: l.revisionId, type: 'client-answer', signer: U1, method: 'recorded', statement: `${t.number} code ${rule.code} deemed (${rule.clause})`, at: new Date().toISOString(), files: [] }); }
    if (S.lines.filter((l) => l.transmittalId === t.id).every((l) => l.clientCode)) t.state = 'answered';
    t.version++; return [204, null];
  }],
  /* E-2h: the check behind a printed revision's QR code (the domain's verdict, as the server) */
  ['GET', /^\/engineering\/check\/[^/]+$/, (u) => {
    const r = S.revs.find((x) => x.id === u.split('/').pop()); if (!r) return problem(404, 'not-found', 'Not found');
    const d = S.docs.find((x) => x.id === r.documentId); const f = revsOf(d.id).map(facts);
    const verdict = d.status === 'cancelled' ? { kind: 'cancelled' } : dom.revisionCheck(r.id, f, needsCode(d), S.settings.codes);
    const cur = verdict.kind === 'superseded' ? S.revs.find((x) => x.id === dom.currentRevision(f)?.id) : null;
    return [200, { document: { id: d.id, number: d.number, title: d.title, discipline: d.discipline }, project: { code: project.code, name: project.name },
      revision: { id: r.id, code: r.code, purpose: r.purpose, issuedOn: r.issuedOn, clientCode: dom.decisiveCode(r.clientCode ?? null, r.vendorCode ?? null) }, verdict,
      current: cur ? { id: cur.id, code: cur.code, issuedOn: cur.issuedOn } : null, codes: S.settings.codes, checkedAt: new Date().toISOString(), canOpen: true }];
  }],
  /* the client's delay of a transmittal ran out: its dates move back by n days (browser tests only) */
  ['POST', /^\/__e2e\/eng\/age\/[^/]+$/, (u, raw) => { const t = S.trs.find((x) => x.id === u.split('/').pop()); const n = body(raw).days ?? 15; if (!t) return problem(404, 'not-found', 'Not found'); t.sentOn = addDays(t.sentOn, -n); t.dueOn = addDays(t.dueOn, -n); return [204, null]; }],
];

/* ---------------------------------------------------------------- E-2a: vendor packages, incoming, our review, the return */
const pkgView = (p) => ({ id: p.id, number: p.number, supplier: p.supplier, title: p.title, discipline: p.discipline, critical: p.critical, orderedOn: p.orderedOn, resubmitDays: p.resubmitDays, state: p.state, history: [], version: p.version });
function vdrl(pid) {
  return S.docs.filter((d) => d.packageId && (!pid || d.packageId === pid)).map((d) => {
    const rs = revsOf(d.id).filter((r) => r.state !== 'cancelled'); const last = rs.at(-1); const lastRet = [...rs].reverse().find((r) => r.resubmitDueOn);
    const received = rs.map((r) => r.receivedOn).filter(Boolean).sort();
    const what = (r) => dom.toReturn({ state: r.state, ourCode: r.vendorCode ?? null, clientCode: r.clientCode ?? null, returnedOn: r.returnedOn ?? null, clientPassedOn: r.clientPassedOn ?? null });
    const back = [...rs].reverse().find((r) => what(r));
    return { packageId: d.packageId, documentId: d.id, number: d.number, vendorNumber: d.vendorNumber ?? null, title: d.title, docType: d.docType, plannedOn: d.plannedOn, firstReceivedOn: received[0] ?? null, cancelled: d.status === 'cancelled',
      holding: S.inLines.some((l) => l.documentId === d.id && l.intake === 'pending'), inReview: last?.state === 'in-review', awaitingReturn: !!back,
      toReturn: back ? { revisionId: back.id, rev: back.code, what: what(back), code: dom.decisiveCode(back.clientCode ?? null, back.vendorCode) } : null,
      withClient: !!last && forwarded(last.id) && !last.clientCode, clientCode: last?.clientCode ?? null,
      resubmitDueOn: lastRet?.resubmitDueOn ?? null, resubmitted: !!lastRet && rs.indexOf(lastRet) < rs.length - 1, lastCode: last?.code ?? null, lastState: last?.state ?? null, ourCode: last?.vendorCode ?? null, current: dom.currentRevision(rs.map(facts))?.code ?? null };
  });
}
const holdingLines = () => S.inLines.filter((l) => l.intake === 'pending').map((l) => { const i = S.ins.find((x) => x.id === l.incomingId); const d = l.documentId ? S.docs.find((x) => x.id === l.documentId) : null;
  return { lineId: l.id, incomingId: i.id, incomingNumber: i.number, sender: i.sender, receivedOn: i.receivedOn, documentId: l.documentId, number: d?.number ?? l.number, title: d?.title ?? l.title, code: l.code, purpose: l.purpose }; });
export const vendorRoutes = [
  ['GET', /^\/engineering\/projects\/[^/]+\/packages$/, () => [200, { items: S.pkgs.map((p) => ({ ...pkgView(p), status: dom.packageStatus(vdrl(p.id), today()) })), can: { manage: true, review: true, send: true } }]],
  ['POST', /^\/engineering\/projects\/[^/]+\/packages$/, (_u, raw) => {
    const b = body(raw); if (S.pkgs.some((p) => p.number === b.number)) return problem(409, 'duplicate-number', 'This order already has a package');
    const p = { id: nid('p'), number: b.number, supplier: b.supplier, title: b.title, discipline: b.discipline, critical: !!b.critical, orderedOn: b.orderedOn ?? null, resubmitDays: b.resubmitDays ?? null, state: 'open', version: 1 };
    S.pkgs.push(p); return [201, { id: p.id }];
  }],
  ['GET', /^\/engineering\/packages\/[^/]+$/, (u) => {
    const p = S.pkgs.find((x) => x.id === u.split('/').pop()); if (!p) return problem(404, 'not-found', 'Not found');
    const lines = vdrl(p.id); const t = today();
    return [200, { project, package: pkgView(p), status: dom.packageStatus(lines, t), documents: lines.map((l) => ({ ...l, lateDays: dom.lateDays(l, t), resubmitOverdue: !l.resubmitted && !!l.resubmitDueOn && l.resubmitDueOn < t })),
      incoming: S.ins.filter((i) => i.packageId === p.id).map((i) => ({ id: i.id, number: i.number, theirNumber: i.theirNumber, receivedOn: i.receivedOn })),
      returns: S.trs.filter((x) => x.kind === 'return' && x.packageId === p.id).reverse().map((x) => ({ id: x.id, number: x.number, sentOn: x.sentOn, dueOn: x.dueOn })), settings: S.settings, can: { manage: true, review: true, send: true } }];
  }],
  ['PUT', /^\/engineering\/packages\/[^/]+$/, (u, raw) => { const p = S.pkgs.find((x) => x.id === u.split('/').pop()); const b = body(raw); Object.assign(p, { ...b, state: b.state ?? p.state }); p.version++; return [200, { ok: true }]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/incoming$/, () => [200, {
    items: [...S.ins].reverse().map((i) => { const ls = S.inLines.filter((l) => l.incomingId === i.id); const p = S.pkgs.find((x) => x.id === i.packageId);
      return { id: i.id, number: i.number, senderKind: i.senderKind, sender: i.sender, theirNumber: i.theirNumber, receivedOn: i.receivedOn, package: p ? { id: p.id, number: p.number } : null, lines: ls.length, pending: ls.filter((l) => l.intake === 'pending').length, refused: ls.filter((l) => l.intake === 'refused').length }; }),
    holding: holdingLines(), packages: S.pkgs.map((p) => ({ id: p.id, number: p.number, supplier: p.supplier })), can: { manage: true } }]],
  ['POST', /^\/engineering\/projects\/[^/]+\/incoming$/, (_u, raw) => {
    const b = body(raw); const byPkg = b.senderKind === 'vendor' || b.senderKind === 'subcontractor';
    if (byPkg && !b.packageId) return problem(400, 'validation', 'Choose the package', ['package']);
    const issues = []; const seen = [];
    b.lines.forEach((l, k) => {
      const d = l.documentId ? S.docs.find((x) => x.id === l.documentId) : S.docs.find((x) => x.number === l.number);
      if (d && (byPkg ? d.packageId !== b.packageId : d.originator !== dom.originatorOf(b.senderKind))) issues.push(`${k + 1}:not-theirs`);
      const key = d ? d.id : `new:${l.number}`;
      for (const x of dom.intakeIssues({ code: l.code, files: l.fileIds.length, knownDocument: !!d, number: l.number, title: l.title, usedCodes: d ? revsOf(d.id).map((r) => r.code) : [] }, seen, key)) issues.push(`${k + 1}:${x}`);
      seen.push({ key, code: l.code.toUpperCase() });
    });
    if (issues.length) return problem(400, 'validation', 'Some lines cannot be registered', issues);
    const i = { id: nid('in'), number: `A-IN-${String(++S.inNo).padStart(4, '0')}`, senderKind: b.senderKind, packageId: byPkg ? b.packageId : null, sender: b.sender, theirNumber: b.theirNumber ?? null, receivedOn: b.receivedOn, note: b.note ?? null };
    S.ins.push(i);
    b.lines.forEach((l, k) => { const d = l.documentId ? S.docs.find((x) => x.id === l.documentId) : null;
      S.inLines.push({ id: nid('il'), incomingId: i.id, seq: k + 1, documentId: d?.id ?? null, number: d ? null : l.number, title: d ? null : l.title, code: l.code.toUpperCase(), purpose: l.purpose, files: l.fileIds.map((id) => ({ id, name: `${id}.pdf`, mime: 'application/pdf', kind: 'pdf', size: 1000 })), intake: 'pending', reason: null, revisionId: null }); });
    return [201, { id: i.id, number: i.number }];
  }],
  ['GET', /^\/engineering\/incoming\/[^/]+$/, (u) => {
    const i = S.ins.find((x) => x.id === u.split('/').pop()); if (!i) return problem(404, 'not-found', 'Not found'); const p = S.pkgs.find((x) => x.id === i.packageId);
    return [200, { project, incoming: { ...i, package: p ? { id: p.id, number: p.number, supplier: p.supplier } : null, history: [] },
      lines: S.inLines.filter((l) => l.incomingId === i.id).map((l) => { const d = l.documentId ? S.docs.find((x) => x.id === l.documentId) : null; return { id: l.id, seq: l.seq, documentId: l.documentId, number: d?.number ?? l.number, title: d?.title ?? l.title, code: l.code, purpose: l.purpose, intake: l.intake, reason: l.reason, revisionId: l.revisionId, files: l.files }; }),
      names: {}, can: { manage: true } }];
  }],
  ['POST', /^\/engineering\/incoming\/lines\/[^/]+\/intake$/, (u, raw) => {
    const l = S.inLines.find((x) => x.id === u.split('/')[4]); const b = body(raw); const i = S.ins.find((x) => x.id === l.incomingId);
    if (l.intake !== 'pending') return problem(409, 'invalid-state', 'Already decided');
    if (b.decision === 'refuse') { if (!b.reason?.trim()) return problem(400, 'validation', 'Say why', ['reason']); Object.assign(l, { intake: 'refused', reason: b.reason }); return [200, { revisionId: null, documentId: l.documentId }]; }
    let d = l.documentId ? S.docs.find((x) => x.id === l.documentId) : S.docs.find((x) => x.number === l.number);
    if (!d) { d = { id: nid('d'), number: l.number, clientNumber: null, packageId: i.packageId, vendorNumber: null, activityId: null, title: l.title, discipline: S.pkgs.find((p) => p.id === i.packageId)?.discipline ?? 'GN', docType: i.packageId ? 'vendor-document' : 'other', originator: dom.originatorOf(i.senderKind), weight: null, plannedOn: null, clientApproval: false, status: 'active', cancelReason: null, history: [hist('register', i.number)], version: 1 }; S.docs.push(d); }
    const go = dom.afterIntake(i.senderKind, l.purpose);
    if (go === 'received') for (const o of revsOf(d.id).filter((x) => x.state === 'issued')) o.state = 'superseded';
    const r = { id: nid('r'), documentId: d.id, code: l.code, purpose: l.purpose, state: go === 'review' ? 'in-review' : 'issued', issuedOn: go === 'received' ? i.receivedOn : null, receivedOn: i.receivedOn, clientCode: null, vendorCode: null, resubmitDueOn: null, description: null, author: U1, requestId: null, history: [hist('received', i.number)], version: 1 };
    S.revs.push(r); S.files[r.id] = l.files; Object.assign(l, { intake: 'accepted', documentId: d.id, revisionId: r.id });
    return [200, { revisionId: r.id, documentId: d.id }];
  }],
  ['POST', /^\/engineering\/revisions\/[^/]+\/vendor-review$/, (u, raw) => {
    const r = S.revs.find((x) => x.id === u.split('/')[3]); const b = body(raw); const def = dom.codeOf(S.settings.codes, b.code);
    if (r.state !== 'in-review' || r.requestId) return problem(409, 'invalid-state', 'Not waiting for our review');
    if (!def) return problem(400, 'validation', 'Unknown code', ['code']);
    const comments = (b.comments ?? []).filter((c) => c.trim());
    if (def.resubmit && !comments.length) return problem(400, 'validation', 'Comments needed', ['comments']);
    Object.assign(r, { state: 'approved', vendorCode: b.code }); r.version++; r.history.push(hist('reviewed', b.code));
    comments.forEach((text, k) => S.comments.push({ id: nid('c'), revisionId: r.id, documentId: r.documentId, seq: k + 1, source: 'internal', text, responsible: null, dueOn: null, state: 'open', response: null, responseKind: null, overdue: false, history: [], version: 1 }));
    S.sigs.push({ revisionId: r.id, type: 'vendor-review', signer: U1, method: 'session', statement: `code ${b.code}`, at: new Date().toISOString(), files: [] });
    return [200, { ok: true }];
  }],
  ['POST', /^\/engineering\/packages\/[^/]+\/return$/, (u, raw) => {
    const p = S.pkgs.find((x) => x.id === u.split('/')[3]); const b = body(raw);
    const revs = b.revisionIds.map((id) => S.revs.find((r) => r.id === id));
    const what = (r) => dom.toReturn({ state: r.state, ourCode: r.vendorCode ?? null, clientCode: r.clientCode ?? null, returnedOn: r.returnedOn ?? null, clientPassedOn: r.clientPassedOn ?? null });
    if (revs.some((r) => !r || !what(r))) return problem(400, 'validation', 'Only reviewed documents', ['not-ready']);
    const t = { id: nid('t'), number: `A-TR-${String(++S.trNo).padStart(4, '0')}`, kind: 'return', packageId: p.id, recipient: p.supplier, via: b.via, purpose: 'IFI', note: b.note ?? null, state: 'sent', sentOn: b.sentOn, dueOn: null, history: [], version: 1 };
    const days = p.resubmitDays ?? S.settings.resubmitDays;
    for (const r of revs) {
      const code = dom.decisiveCode(r.clientCode ?? null, r.vendorCode); const first = what(r) === 'ours';
      const due = dom.resubmitDue(code, S.settings.codes, b.sentOn, days, null); if (due && (!t.dueOn || due > t.dueOn)) t.dueOn = due;
      for (const o of revsOf(r.documentId).filter((x) => x.state === 'issued' && x.id !== r.id)) o.state = 'superseded';
      Object.assign(r, { state: 'issued', issuedOn: r.issuedOn ?? b.sentOn, resubmitDueOn: due, ...(first ? { returnedOn: b.sentOn } : {}), ...(r.clientCode ? { clientPassedOn: b.sentOn } : {}) }); r.version++;
      S.lines.push({ id: nid('l'), transmittalId: t.id, documentId: r.documentId, revisionId: r.id, sheets: null, copies: null, clientCode: code, answeredOn: b.sentOn, answerRef: null });
    }
    S.trs.push(t); return [200, { id: t.id, number: t.number }];
  }],
  ['GET', /^\/engineering\/incoming\/lines\/[^/]+\/files\/[^/]+$/, () => [200, { ok: true }]],
  /* E-2g: a pump package with its datasheet received and reviewed with our code (browser tests only) */
  ['POST', /^\/__e2e\/eng\/vendor-reviewed$/, (_u, raw) => {
    const b = body(raw);
    const p = { id: 'pk9', number: 'PO-4410', supplier: 'Pump vendor', title: 'Pumps', discipline: 'ME', critical: false, orderedOn: '2026-10-01', resubmitDays: 7, state: 'open', version: 1 };
    const d = { id: 'dv9', number: 'A-ME-DAT-090', clientNumber: null, packageId: p.id, vendorNumber: 'PV-77-DS', activityId: null, title: 'برگه‌ی مشخصات پمپ', discipline: 'ME', docType: 'datasheet', originator: 'vendor', weight: null, plannedOn: null, clientApproval: b.clientReview ?? true, status: 'active', cancelReason: null, history: [], version: 1 };
    const r = { id: 'rv9', documentId: d.id, code: '001', purpose: 'IFA', state: 'approved', issuedOn: null, clientCode: null, vendorCode: b.code ?? '2', receivedOn: '2026-11-20', description: null, author: U1, requestId: null, history: [], version: 2 };
    S.pkgs.push(p); S.docs.push(d); S.revs.push(r); S.files[r.id] = [{ id: 'f-pump', name: 'f-pump.pdf', mime: 'application/pdf', kind: 'pdf', size: 1000 }];
    return [204, null];
  }],
];

/* ---------------------------------------------------------------- E-2b: technical queries (RFI / TQ) */
const qView = (q) => ({ ...q, ball: dom.ballInCourt(q.direction, q.state), overdue: dom.queryOverdue(q, today()) });
const qNum = () => `A-RFI-${String(++S.qNo).padStart(4, '0')}`;
export const queryRoutes = [
  ['GET', /^\/engineering\/projects\/[^/]+\/queries$/, () => { const items = [...S.qs].reverse().map(qView); return [200, { items, stats: dom.queryStats(items.filter((x) => x.state !== 'draft' && x.state !== 'void'), today()), names: { [U1]: 'مدیر نمونه' }, can: { raise: true, raiseOutside: true }, settings: S.settings }]; }],
  ['POST', /^\/engineering\/projects\/[^/]+\/queries$/, (_u, raw) => {
    const b = body(raw); const issues = dom.queryIssues({ direction: b.direction, subject: b.subject ?? '', question: b.question ?? '', party: b.party ?? null, packageId: b.packageId ?? null, senderIsVendor: !!b.senderKind, requiredBy: b.requiredBy ?? null, raisedOn: today(), scheduleImpact: b.scheduleImpact ?? 'none', scheduleDays: b.scheduleDays ?? null });
    if (issues.length) return problem(400, 'validation', 'Not complete', issues);
    const open = b.direction !== 'outgoing';
    const refs = (b.refs ?? []).map((r) => ({ documentId: r.documentId, revisionId: r.revisionId ?? dom.currentRevision(revsOf(r.documentId).map(facts))?.id ?? null }));
    const q = { id: nid('q'), number: open ? qNum() : null, direction: b.direction, party: b.party ?? null, packageId: b.packageId ?? null, theirRef: b.theirRef ?? null, via: b.via ?? null, subject: b.subject, question: b.question, proposal: b.proposal ?? null,
      discipline: b.discipline, priority: b.priority ?? 'normal', location: b.location ?? null, refs, requiredBy: b.requiredBy ?? null, raisedOn: open ? today() : null, dueOn: open ? dom.queryDue(today(), b.requiredBy ?? null, S.settings.answerDays, null) : null,
      costImpact: b.costImpact ?? 'none', costNote: b.costNote ?? null, scheduleImpact: b.scheduleImpact ?? 'none', scheduleDays: b.scheduleImpact === 'yes' ? b.scheduleDays : null, revisionNeeded: false, responsible: null, state: open ? 'open' : 'draft',
      answer: null, answerRef: null, answeredOn: null, answeredBy: null, closedOn: null, closedBy: null, voidReason: null, changeProposedOn: null, raisedBy: U1, history: [hist(open ? 'raise' : 'create')], version: 1, files: (b.fileIds ?? []).map((id) => ({ id, name: `${id}.pdf`, mime: 'application/pdf', kind: 'pdf', size: 1000 })), answerFiles: [] };
    S.qs.push(q); return [201, { id: q.id, number: q.number }];
  }],
  ['GET', /^\/engineering\/queries\/[^/]+$/, (u) => {
    const q = S.qs.find((x) => x.id === u.split('/').pop()); if (!q) return problem(404, 'not-found', 'Not found');
    const refs = q.refs.map((r) => { const d = S.docs.find((x) => x.id === r.documentId); const rs = revsOf(r.documentId); const cur = dom.currentRevision(rs.map(facts)); return { documentId: r.documentId, number: d?.number ?? '', title: d?.title ?? '', revisionId: r.revisionId, code: rs.find((x) => x.id === r.revisionId)?.code ?? null, currentCode: cur?.code ?? null, stale: !!cur && !!r.revisionId && cur.id !== r.revisionId }; });
    const st = q.state;
    const impact = dom.proposesChange(q);
    return [200, { project: { ...project, legalEntityId: 'le1' }, query: { ...qView(q), refs, package: null }, files: q.files, answerFiles: q.answerFiles, names: { [U1]: 'مدیر نمونه' },
      can: { edit: st === 'draft' || st === 'open', send: st === 'draft', answer: st === 'open', close: st === 'answered', reopen: st === 'answered' || st === 'closed', void: st === 'draft' || st === 'open', proposeChange: st === 'closed' && !q.changeProposedOn && impact } }];
  }],
  ['PUT', /^\/engineering\/queries\/[^/]+$/, (u, raw) => { const q = S.qs.find((x) => x.id === u.split('/').pop()); const b = body(raw); if (q.version !== b.expectedVersion) return problem(409, 'version-conflict', 'Changed'); Object.assign(q, { subject: q.state === 'open' ? q.subject : b.subject, priority: b.priority, requiredBy: b.requiredBy ?? null, costImpact: b.costImpact, scheduleImpact: b.scheduleImpact, scheduleDays: b.scheduleDays ?? null }); q.version++; return [200, { ok: true }]; }],
  ['POST', /^\/engineering\/queries\/[^/]+\/step$/, (u, raw) => {
    const q = S.qs.find((x) => x.id === u.split('/')[3]); const b = body(raw);
    if (q.version !== b.expectedVersion) return problem(409, 'version-conflict', 'Changed');
    const next = dom.queryTarget(b.step, q.state); if (!next) return problem(409, 'invalid-state', 'Not possible now');
    if ((b.step === 'reopen' || b.step === 'void') && !b.note?.trim()) return problem(400, 'validation', 'Say why', ['note']);
    if (b.step === 'answer' && !b.answer?.trim()) return problem(400, 'validation', 'Write the answer', ['answer']);
    if (b.step === 'send') Object.assign(q, { number: qNum(), raisedOn: today(), dueOn: dom.queryDue(today(), q.requiredBy, S.settings.answerDays, null) });
    if (b.step === 'answer') Object.assign(q, { answer: b.answer, answerRef: b.answerRef ?? null, answeredOn: b.answeredOn || today(), answeredBy: U1, revisionNeeded: !!b.revisionNeeded, ...(b.costImpact ? { costImpact: b.costImpact } : {}), ...(b.scheduleImpact ? { scheduleImpact: b.scheduleImpact, scheduleDays: b.scheduleImpact === 'yes' ? b.scheduleDays : null } : {}), answerFiles: (b.fileIds ?? []).map((id) => ({ id, name: `${id}.pdf`, mime: 'application/pdf', kind: 'pdf', size: 1000 })) });
    if (b.step === 'close') { Object.assign(q, { closedOn: today(), closedBy: U1, ...(b.costImpact ? { costImpact: b.costImpact } : {}), ...(b.scheduleImpact ? { scheduleImpact: b.scheduleImpact, scheduleDays: b.scheduleImpact === 'yes' ? b.scheduleDays : null } : {}) }); if (b.proposeChange && dom.proposesChange(q)) { q.changeProposedOn = today(); S.trends.push({ ref: `RFI:${q.number}` }); } }
    if (b.step === 'void') q.voidReason = b.note;
    q.state = next; q.version++; q.history.push(hist(b.step, b.note ?? null));
    return [200, { number: q.number }];
  }],
  ['POST', /^\/engineering\/queries\/[^/]+\/propose-change$/, (u) => { const q = S.qs.find((x) => x.id === u.split('/')[3]); if (q.changeProposedOn) return problem(409, 'invalid-state', 'Already'); q.changeProposedOn = today(); S.trends.push({ ref: `RFI:${q.number}` }); return [200, { ok: true }]; }],
  ['GET', /^\/engineering\/documents\/[^/]+\/queries$/, (u) => { const id = u.split('/')[3]; return [200, { items: S.qs.filter((q) => q.state !== 'draft' && q.refs.some((r) => r.documentId === id)).map(qView) }]; }],
  ['GET', /^\/engineering\/review\/queries$/, () => [200, { items: S.settings.externalReview ? S.qs.filter((q) => q.via === 'pax' && q.state !== 'draft').map(qView) : [] }]],
  ['POST', /^\/engineering\/review\/queries\/[^/]+\/answer$/, (u, raw) => { const q = S.qs.find((x) => x.id === u.split('/')[4]); const b = body(raw); if (q.state !== 'open') return problem(409, 'invalid-state', 'Not open'); Object.assign(q, { state: 'answered', answer: b.answer, answeredOn: today(), answeredBy: U1 }); q.version++; return [200, { ok: true }]; }],
  ['GET', /^\/__e2e\/eng\/trends$/, () => [200, { items: S.trends }]],
];

/* ---------------------------------------------------------------- E-2c: two revisions compared */
/* two sheets drawn as SVG: the later moves a wall and adds a door (two changed areas) */
const SHEET = (extra) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="#fff"/><rect x="40" y="40" width="520" height="320" fill="none" stroke="#000" stroke-width="4"/>${extra}</svg>`;
/* a one-page PDF of lines (x1 y1 x2 y2, points on an A4 landscape page), its cross-reference table counted */
function pdfOf(lines) {
  const content = `2 w\n${lines.map(([x1, y1, x2, y2]) => `${x1} ${y1} m ${x2} ${y2} l S`).join('\n')}\n`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R >>', `<< /Length ${content.length} >>\nstream\n${content}endstream`];
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return out;
}
export const compareRoutes = [
  ['POST', /^\/__e2e\/eng\/sheets\/[^/]+$/, (u, raw) => {
    const d = S.docs.find((x) => x.id === u.split('/').pop()); const b = body(raw);
    for (const o of revsOf(d.id).filter((x) => x.state === 'issued')) o.state = 'superseded';
    const mk = (code, svg, state, desc) => { const r = { id: nid('r'), documentId: d.id, code, purpose: 'IFC', state, issuedOn: '2026-11-01', clientCode: null, description: desc, author: U1, requestId: null, history: [], version: 1 }; const fid = `${r.id}-f`; S.revs.push(r);
      const pdf = b.pdf ? pdfOf(code === '1' ? [[60, 60, 780, 60], [60, 535, 780, 535], [420, 60, 420, 535]] : [[60, 60, 780, 60], [60, 535, 780, 535], [460, 60, 460, 535], [640, 100, 700, 100]]) : null;
      S.files[r.id] = [{ id: fid, name: `${d.number}-${code}.${pdf ? 'pdf' : 'svg'}`, mime: pdf ? 'application/pdf' : 'image/svg+xml', kind: pdf ? 'pdf' : 'image', size: (pdf ?? svg).length, sha256: b.same ? 'same' : `sha-${code}` }]; S.blobs[fid] = pdf ?? svg; return r; };
    const base = '<line x1="300" y1="40" x2="300" y2="360" stroke="#000" stroke-width="4"/>';
    const a = mk('1', SHEET(base), 'superseded', null);
    const later = b.same ? SHEET(base) : SHEET('<line x1="340" y1="40" x2="340" y2="360" stroke="#000" stroke-width="4"/><rect x="460" y="300" width="60" height="50" fill="none" stroke="#000" stroke-width="4"/>');
    const bb = mk('2', later, 'issued', 'Wall at axis 3 moved 40 mm east; door D-14 added.');
    S.comments.push({ id: nid('c'), revisionId: a.id, documentId: d.id, seq: 1, source: 'client', text: 'Show the door to the plant room', responsible: null, dueOn: null, state: 'closed', response: 'Door D-14 added', responseKind: 'accepted', overdue: false, history: [], version: 1 });
    return [200, { a: a.id, b: bb.id }];
  }],
  /* E-2j: a revision's file becomes a drawing the page can draw (an image sheet) */
  ['POST', /^\/__e2e\/eng\/sheet-file\/[^/]+$/, (u) => { const r = S.revs.find((x) => x.id === u.split('/').pop()); const fid = `${r.id}-s`;
    S.files[r.id] = [{ id: fid, name: 'sheet.svg', mime: 'image/svg+xml', kind: 'image', size: 100 }]; S.blobs[fid] = SHEET('<line x1="300" y1="40" x2="300" y2="360" stroke="#000" stroke-width="4"/>'); return [200, { fileId: fid }]; }],
  ['GET', /^\/engineering\/documents\/[^/]+\/compare/, (u) => {
    const [path, qs] = u.split('?'); const id = path.split('/')[3]; const q = new URLSearchParams(qs ?? '');
    const d = S.docs.find((x) => x.id === id); const revs = revsOf(id);
    const ra = revs.find((r) => r.id === q.get('a')); const rb = revs.find((r) => r.id === q.get('b'));
    if (!ra || !rb) return problem(400, 'validation', 'Two revisions', ['revisions']);
    const files = (r) => (S.files[r.id] ?? []).map((f) => ({ ...f, sha256: f.sha256 ?? null }));
    const v = (r) => ({ id: r.id, code: r.code, state: r.state, purpose: r.purpose, issuedOn: r.issuedOn, description: r.description ?? null });
    const fa = files(ra); const fb = files(rb);
    return [200, { project, document: { id, number: d.number, title: d.title }, revisions: revs.filter((r) => r.state !== 'cancelled').map(v), a: { ...v(ra), files: fa }, b: { ...v(rb), files: fb },
      sameFiles: !!fa[0]?.sha256 && fa.map((f) => f.sha256).join() === fb.map((f) => f.sha256).join(),
      changes: { description: rb.description ?? null, comments: S.comments.filter((c) => c.revisionId === ra.id).map((c) => ({ seq: c.seq, source: c.source, text: c.text, response: c.response, state: c.state })),
        queries: S.qs.filter((x) => x.revisionNeeded && x.refs.some((r) => r.documentId === id)).map((x) => ({ id: x.id, number: x.number, subject: x.subject, answer: x.answer })) } }];
  }],
];
export const blobOf = (fid) => S.blobs[fid] ?? null;

/* ---------------------------------------------------------------- E-2d: the handover */
function hoLines() {
  return S.docs.map((d) => {
    const rs = revsOf(d.id); const f = rs.map(facts); const cur = dom.currentRevision(f);
    const gaps = dom.handoverGaps({ docType: d.docType, status: d.status, handoverRequired: d.handoverRequired ?? true, needsCode: needsCode(d), openComments: S.comments.filter((c) => c.documentId === d.id && c.state !== 'closed').length }, f, S.settings.codes, S.settings.asBuiltRequired ?? true);
    return gaps === null ? null : { documentId: d.id, number: d.number, clientNumber: d.clientNumber ?? null, title: d.title, section: dom.sectionOf({ handoverSection: d.handoverSection ?? null, discipline: d.discipline }), discipline: d.discipline, docType: d.docType,
      ready: gaps.length === 0, gaps, revisionId: cur?.id ?? null, rev: cur?.code ?? null, purpose: cur?.purpose ?? null, code: cur?.clientCode ?? null, issuedOn: cur?.issuedOn ?? null,
      files: cur ? (S.files[cur.id] ?? []).map((x) => ({ id: x.id, name: x.name, size: x.size, sha256: `sha-${x.id}` })) : [] };
  }).filter(Boolean);
}
export const handoverRoutes = [
  ['GET', /^\/engineering\/projects\/[^/]+\/handover$/, () => {
    const ls = hoLines(); const r = dom.readiness(ls);
    return [200, { ...r, missing: ls.filter((l) => !l.ready), sections: [...new Set(ls.map((l) => l.section))].sort(), disciplines: [...new Set(ls.map((l) => l.discipline))].sort(), asBuiltRequired: S.settings.asBuiltRequired ?? true,
      books: S.books.map((b) => ({ id: b.id, number: b.number, title: b.title, state: b.state, compiledOn: b.compiledOn, issuedOn: b.issuedOn, recipient: b.recipient, documents: b.lines.length, missing: b.missing.length })), can: { compile: true } }];
  }],
  ['POST', /^\/engineering\/projects\/[^/]+\/handover\/books$/, (_u, raw) => {
    const b = body(raw); const sc = b.scope ?? {};
    const all = hoLines().filter((l) => (!sc.sections?.length || sc.sections.includes(l.section)) && (!sc.disciplines?.length || sc.disciplines.includes(l.discipline)));
    if (!all.length) return problem(400, 'validation', 'Nothing in scope', ['scope']);
    const { included, missing } = dom.bookIndex(all);
    if (!included.length) return problem(400, 'validation', 'Nothing ready', ['nothing-ready']);
    const book = { id: nid('hb'), number: `A-HOB-${String(++S.hoNo).padStart(3, '0')}`, title: b.title, state: 'compiled', compiledOn: today(), issuedOn: null, recipient: null, note: b.note ?? null, lines: included, missing, history: [], version: 1 };
    S.books.push(book); return [201, { id: book.id, number: book.number }];
  }],
  ['GET', /^\/engineering\/handover\/books\/[^/]+$/, (u) => {
    const b = S.books.find((x) => x.id === u.split('/').pop()); if (!b) return problem(404, 'not-found', 'Not found');
    return [200, { project: { ...project, legalEntityId: 'le1' }, book: { ...b, files: b.lines.reduce((n, l) => n + l.files.length, 0), bytes: b.lines.reduce((n, l) => n + l.files.reduce((m, f) => m + f.size, 0), 0) }, names: {}, can: { issue: b.state === 'compiled', void: b.state === 'compiled' } }];
  }],
  ['POST', /^\/engineering\/handover\/books\/[^/]+\/step$/, (u, raw) => {
    const b = S.books.find((x) => x.id === u.split('/')[4]); const x = body(raw);
    if (b.state !== 'compiled') return problem(409, 'invalid-state', 'Not compiled');
    if (x.step === 'issue') { if (!x.recipient?.trim()) return problem(400, 'validation', 'To whom', ['recipient']); Object.assign(b, { state: 'issued', recipient: x.recipient, issuedOn: x.issuedOn }); }
    else Object.assign(b, { state: 'void' });
    b.version++; return [200, { ok: true }];
  }],
  /* a document edited (the fields of the register's form, E-2d's handover ones included) */
  ['PUT', /^\/engineering\/documents\/[^/]+$/, (u, raw) => {
    const d = S.docs.find((x) => x.id === u.split('/').pop()); const b = body(raw);
    if (!d) return problem(404, 'not-found', 'Not found');
    if (b.expectedVersion !== d.version) return problem(409, 'version-conflict', 'Changed');
    for (const k of ['number', 'clientNumber', 'title', 'discipline', 'docType', 'originator', 'weight', 'plannedOn', 'clientApproval', 'vendorNumber', 'handoverSection', 'handoverRequired']) if (b[k] !== undefined) d[k] = b[k];
    d.version++; return [204, null];
  }],
  /* E-2d test helper: the drawing d1 issued as built and approved */
  ['POST', /^\/__e2e\/eng\/as-built\/[^/]+$/, (u) => {
    const d = S.docs.find((x) => x.id === u.split('/').pop());
    for (const o of revsOf(d.id).filter((x) => x.state === 'issued')) o.state = 'superseded';
    const r = { id: nid('r'), documentId: d.id, code: '1', purpose: 'ABD', state: 'issued', issuedOn: today(), clientCode: '1', description: 'As built', author: U1, requestId: null, history: [], version: 1 };
    S.revs.push(r); S.files[r.id] = [{ id: `${r.id}-f`, name: `${d.number}-1.pdf`, mime: 'application/pdf', kind: 'pdf', size: 2048 }];
    return [200, { id: r.id }];
  }],
];

/* E-2f: the distribution matrix and the controlled copies (the domain's rules, as the server) */
function saveRule(u, raw) {
  const b = body(raw); const id = u.split('/')[5] ?? null;
  const r = { discipline: b.discipline || null, docType: b.docType || null, purposes: b.purposes ?? [], userId: b.recipientUserId || null, name: b.recipientName?.trim() || null, role: b.role, medium: b.medium, copies: b.copies ?? null };
  const issues = dom.distRuleIssues(r); if (issues.length) return problem(400, 'validation', 'The rule is not complete', issues.map((x) => `dist:${x}`));
  if (r.userId && ![U1, U2].includes(r.userId)) return problem(400, 'validation', 'Not a colleague', ['dist:recipient']);
  if (id) Object.assign(S.rules.find((x) => x.id === id), r); else S.rules.push({ id: nid('rule'), ...r });
  return [200, { id: id ?? S.rules.at(-1).id }];
}
export const distributionRoutes = [
  ['GET', /^\/engineering\/projects\/[^/]+\/distribution$/, () => [200, { items: S.rules, names: { [U1]: 'مدیر نمونه', [U2]: 'سارا احمدی' }, can: { manage: true } }]],
  ['POST', /^\/engineering\/projects\/[^/]+\/distribution$/, (u, raw) => saveRule(u, raw)],
  ['PUT', /^\/engineering\/projects\/[^/]+\/distribution\/[^/]+$/, (u, raw) => saveRule(u, raw)],
  ['DELETE', /^\/engineering\/distribution\/[^/]+$/, (u) => { S.rules = S.rules.filter((x) => x.id !== u.split('/').pop()); return [204, null]; }],
  ['GET', /^\/engineering\/transmittals\/[^/]+\/copies$/, (u) => [200, { items: S.copies.filter((c) => c.transmittalId === u.split('/')[3]).map(copyView), names: { [U1]: 'مدیر نمونه', [U2]: 'سارا احمدی' }, can: { record: true } }]],
  ['GET', /^\/engineering\/copies\/mine$/, () => [200, { items: S.copies.filter((c) => c.userId === U1).reverse().map((c) => ({ ...copyView(c), project: { code: project.code, name: project.name }, files: dom.copyState(c) === 'superseded' ? [] : (S.files[c.revisionId] ?? []) })) }]],
  ['POST', /^\/engineering\/copies\/[^/]+\/ack$/, (u, raw) => {
    const c = S.copies.find((x) => x.id === u.split('/')[3]); const b = body(raw); if (!c) return problem(404, 'not-found', 'Not found');
    if (c.userId && c.userId !== U1) return problem(403, 'permission-denied', 'A colleague acknowledges their own copy');
    const on = c.userId ? today() : (b.ackOn ?? ''); const issues = dom.ackIssues(c, on, today());
    if (issues.length) return issues.length === 1 && issues[0] === 'date' ? problem(400, 'validation', 'Date', ['copy:date']) : problem(409, 'invalid-state', 'Not possible', issues.map((x) => `copy:${x}`));
    if (b.expectedVersion !== c.version) return problem(409, 'version-conflict', 'Changed');
    Object.assign(c, { ackOn: on, ackBy: U1, ackRef: c.userId ? null : (b.ref ?? null), version: c.version + 1 }); return [204, null];
  }],
];

/* E-2k: the tag register and the structured handover, by the real domain rules (@pax/domain engineering-cfihos) */
const tagView = (t) => ({ ...t, values: S.values.filter((v) => v.tagId === t.id).length, documents: S.docTags.filter((l) => l.tagId === t.id && S.docs.find((d) => d.id === l.documentId)?.status !== 'cancelled').length });
const hFacts = () => {
  const hDocs = S.docs.map((d) => ({ number: d.number, title: d.title, docType: d.docType, discipline: d.discipline, originator: d.originator ?? 'own', clientNumber: d.clientNumber ?? null, cancelled: d.status === 'cancelled' }));
  const hTags = S.tags.map((t) => ({ number: t.number, description: t.description, tagClass: t.tagClass, classCode: t.classCode ?? null, discipline: t.discipline, void: t.state === 'void' }));
  const hLinks = S.docTags.map((l) => ({ document: S.docs.find((d) => d.id === l.documentId)?.number, tag: S.tags.find((t) => t.id === l.tagId)?.number })).filter((l) => l.document && l.tag);
  const hRevs = S.revs.filter((r) => r.state === 'issued' || r.state === 'superseded').map((r) => ({ document: S.docs.find((d) => d.id === r.documentId).number, code: r.code, state: r.state, purpose: r.purpose ?? null, issuedOn: r.issuedOn ?? null, clientCode: r.clientCode ?? null, files: (S.files[r.id] ?? []).map((f) => ({ name: f.name, sha256: f.sha256 ?? null })) }));
  const hValues = S.values.map((v) => ({ tag: S.tags.find((t) => t.id === v.tagId)?.number, property: v.property, name: v.name, value: v.value, unit: v.unit })).filter((v) => v.tag);
  return { hDocs, hTags, hLinks, hRevs, hValues };
};
/* E-2l: a made-up reference library in the shape of the real one (no publisher's data in PAX's code or tests) */
const REF = {
  'tag-class': [
    { code: 'RC-301', short: null, name: 'centrifugal pump', parent: 'pump', data: { 'tag class definition': 'A made-up test class: a pump that moves liquid by a rotating impeller.' } },
    { code: 'RC-302', short: null, name: 'pressure transmitter', parent: 'transmitter', data: { 'tag class definition': 'A made-up test class: an instrument sending a pressure signal.' } },
    { code: 'RC-303', short: null, name: 'positive displacement pump', parent: 'pump', data: {} },
  ],
  'document-type': [
    { code: 'RD-1', short: 'DS1', name: 'data sheet', parent: null, data: { 'document type description': 'Made-up: the design data of an item.' } },
    { code: 'RD-2', short: 'GA1', name: 'general arrangement drawing', parent: null, data: {} },
    { code: 'RD-3', short: 'OM1', name: 'operating manual', parent: null, data: {} },
  ],
  'tag-class-property': [
    { code: 'RC-301|RP-1', parent: 'RC-301', name: 'rated flow', data: { 'property CFIHOS unique code': 'RP-1', 'SI unit of measure name': 'cubic metre per hour' } },
    { code: 'RC-301|RP-2', parent: 'RC-301', name: 'design pressure', data: { 'property CFIHOS unique code': 'RP-2', 'SI unit of measure name': 'bar' } },
  ],
  unit: [
    { code: 'RU-1', short: 'BAR', name: 'bar', parent: null, data: { 'unit of measure symbol': 'bar' } },
    { code: 'RU-2', short: 'KPA', name: 'kilopascal', parent: null, data: { 'unit of measure symbol': 'kPa' } },
    { code: 'RU-3', short: 'MQH', name: 'cubic metre per hour', parent: null, data: { 'unit of measure symbol': 'm3/h' } },
  ],
  'class-document': [
    { code: 'RQ-1', parent: 'RC-301', name: 'data sheet', data: { 'document type CFIHOS unique code': 'RD-1' } },
    { code: 'RQ-2', parent: 'RC-301', name: 'general arrangement drawing', data: { 'document type CFIHOS unique code': 'RD-2' } },
    { code: 'RQ-3', parent: 'RC-301', name: 'operating manual', data: { 'document type CFIHOS unique code': 'RD-3' } },
  ],
};
/* E-2m: a made-up DEXPI-shaped class table */
const DEXPI = {
  class: [
    { code: 'ProcessEquipment.SpinningWidget', short: 'ProcessEquipment', name: 'spinning widget', parent: 'ProcessEquipment.Widget', data: { package: 'ProcessEquipment', description: 'A made-up DEXPI-shaped class.' } },
    { code: 'Piping.TestFlange', short: 'Piping', name: 'test flange', parent: 'Piping.PipeFitting', data: { package: 'Piping' } },
  ],
  'class-property': [{ code: 'ProcessEquipment.SpinningWidget|DesignSpeed', parent: 'ProcessEquipment.SpinningWidget', name: 'design speed', data: { kind: 'template' } }],
};
const refClass = (code) => (code?.startsWith('dexpi:') ? ((c) => c && { ...c, code: `dexpi:${c.code}` })(DEXPI.class.find((x) => x.code === code.slice(6))) : REF['tag-class'].find((x) => x.code === code));
export const tagRoutes = [
  ['POST', /^\/__e2e\/eng\/reference-off$/, () => { S.refOn = false; return [204, null]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/reference$/, () => [200, { available: S.refOn, key: 'ref.cfihos-rdl', versionNo: S.refOn ? 1 : null, edition: S.refOn ? 'test' : null, publisher: S.refOn ? 'Synthetic' : null, dexpi: { available: S.refOn, versionNo: S.refOn ? 1 : null, edition: S.refOn ? 'test' : null } }]],
  ['GET', /^\/engineering\/projects\/[^/]+\/reference\/dexpi-class/, (u) => { const q = new URLSearchParams(u.split('?')[1] ?? '').get('q') ?? '';
    return [200, { items: S.refOn ? dom.refSearch(DEXPI.class, q, 30).map((x) => ({ code: `dexpi:${x.code}`, short: x.data.package, name: x.name, parent: x.parent, definition: x.data.description ?? null })) : [] }]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/reference\/(tag-class|document-type|unit)/, (u) => { const [path, qs] = u.split('?'); const tbl = path.split('/').pop(); const q = new URLSearchParams(qs ?? '').get('q') ?? '';
    return [200, { items: S.refOn ? dom.refSearch(REF[tbl], q, 30).map((x) => ({ code: x.code, short: x.short, name: x.name, parent: x.parent, definition: x.data['tag class definition'] ?? x.data['document type description'] ?? x.data['unit of measure symbol'] ?? null })) : [] }]; }],
  ['GET', /^\/engineering\/tags\/[^/]+\/class$/, (u) => { const t = S.tags.find((x) => x.id === u.split('/')[3]); const c = t?.classCode ? refClass(t.classCode) : null;
    if (!c) return [200, { class: null, properties: [], documents: [] }];
    if (c.code.startsWith('dexpi:')) return [200, { source: 'dexpi', class: { code: c.code, name: c.name, parent: c.parent, definition: c.data.description ?? null }, properties: DEXPI['class-property'].filter((p) => `dexpi:${p.parent}` === c.code).map((p) => ({ code: p.code, name: p.name, unit: null })), documents: [] }];
    const mapped = S.docTags.filter((l) => l.tagId === t.id).map((l) => S.docs.find((d) => d.id === l.documentId)).filter((d) => d && d.status !== 'cancelled').map((d) => ({ number: d.number, code: (S.classes[d.docType] ?? '').trim().toLowerCase() })).filter((d) => d.code);
    return [200, { class: { code: c.code, name: c.name, parent: c.parent, definition: c.data['tag class definition'] ?? null },
      properties: REF['tag-class-property'].filter((p) => p.parent === c.code).map((p) => ({ code: p.data['property CFIHOS unique code'], name: p.name, unit: p.data['SI unit of measure name'] ?? null })),
      documents: REF['class-document'].filter((r) => r.parent === c.code).map((r) => { const code = r.data['document type CFIHOS unique code']; const ty = REF['document-type'].find((x) => x.code === code); const keys = [code, ty?.short ?? ''].filter(Boolean).map((k) => k.toLowerCase());
        return { code, name: r.name, short: ty?.short ?? null, by: mapped.filter((m) => keys.includes(m.code)).map((m) => m.number) }; }) }]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/tags$/, () => [200, { items: [...S.tags].sort((a, b) => (a.number < b.number ? -1 : 1)).map(tagView), can: { manage: true } }]],
  ['POST', /^\/engineering\/projects\/[^/]+\/tags$/, (_u, raw) => { const b = body(raw); const cls = b.classCode ? refClass(b.classCode) : null; if (b.classCode && !cls) return problem(400, 'validation', 'Class', ['tag:class-code']);
    const t = { number: dom.normTag(b.number), description: b.description.trim(), tagClass: b.tagClass?.trim() || cls?.name || null, classCode: cls?.code ?? null, discipline: b.discipline?.trim() || null };
    const is = dom.tagIssues(t, S.tags.map((x) => x.number)); if (is.length) return problem(400, 'validation', 'The tag is not right', is.map((x) => `tag:${x}`));
    const id = nid('tag'); S.tags.push({ id, ...t, state: 'active', voidReason: null, version: 1 }); return [201, { id }]; }],
  ['PUT', /^\/engineering\/tags\/[^/]+$/, (u, raw) => { const was = S.tags.find((x) => x.id === u.split('/').pop()); const b = body(raw); const cls = b.classCode ? refClass(b.classCode) : null; if (b.classCode && !cls) return problem(400, 'validation', 'Class', ['tag:class-code']);
    const t = { number: dom.normTag(b.number), description: b.description.trim(), tagClass: b.tagClass?.trim() || cls?.name || null, classCode: cls?.code ?? null, discipline: b.discipline?.trim() || null };
    const is = dom.tagIssues(t, S.tags.filter((x) => x.id !== was.id).map((x) => x.number)); if (t.number !== was.number && S.docTags.some((l) => l.tagId === was.id)) is.push('renumber');
    if (is.length) return problem(400, 'validation', 'The tag is not right', is.map((x) => `tag:${x}`)); Object.assign(was, t); was.version++; return [204, null]; }],
  ['POST', /^\/engineering\/tags\/[^/]+\/void$/, (u, raw) => { const t = S.tags.find((x) => x.id === u.split('/')[3]); const b = body(raw); if (!b.reason?.trim()) return problem(400, 'validation', 'Why', ['tag:reason']); Object.assign(t, { state: 'void', voidReason: b.reason.trim() }); t.version++; return [204, null]; }],
  /* E-2o: property values, by the real domain rule (the mock's property RP-1 is a number) */
  ['GET', /^\/engineering\/tags\/[^/]+\/values$/, (u) => { const t = S.tags.find((x) => x.id === u.split('/')[3]); const c = t?.classCode ? refClass(t.classCode) : null;
    const props = !c ? [] : c.code.startsWith('dexpi:') ? DEXPI['class-property'].filter((p) => `dexpi:${p.parent}` === c.code).map((p) => ({ code: p.code, name: p.name, unit: null, type: null }))
      : REF['tag-class-property'].filter((p) => p.parent === c.code).map((p) => ({ code: p.data['property CFIHOS unique code'], name: p.name, unit: p.data['SI unit of measure name'] ?? null, type: p.data['property CFIHOS unique code'] === 'RP-1' ? 'Number' : 'Text' }));
    return [200, { tag: { id: t.id, number: t.number }, class: c ? { code: c.code, name: c.name } : null, properties: props.map((p) => { const v = S.values.find((x) => x.tagId === t.id && x.property === p.code); return { ...p, value: v?.value ?? '', unitWritten: v?.unit ?? null }; }), can: { manage: t.state === 'active' } }]; }],
  ['PUT', /^\/engineering\/tags\/[^/]+\/values$/, (u, raw) => { const t = S.tags.find((x) => x.id === u.split('/')[3]); const b = body(raw); const c = t?.classCode ? refClass(t.classCode) : null;
    if (!c) return problem(400, 'validation', 'No class', ['value:no-class']);
    const props = c.code.startsWith('dexpi:') ? DEXPI['class-property'].filter((p) => `dexpi:${p.parent}` === c.code).map((p) => ({ code: p.code, name: p.name, unit: null, type: null }))
      : REF['tag-class-property'].filter((p) => p.parent === c.code).map((p) => ({ code: p.data['property CFIHOS unique code'], name: p.name, unit: p.data['SI unit of measure name'] ?? null, type: p.data['property CFIHOS unique code'] === 'RP-1' ? 'Number' : 'Text' }));
    const issues = []; const keep = [];
    for (const v of b.values) { const p = props.find((x) => x.code === v.property); if (!p) { issues.push(`value:${v.property}:property`); continue; } if (!v.value.trim()) continue;
      const unit = v.unit?.trim() || p.unit || null; const vi = dom.valueIssues({ value: v.value, unit }, p.type); if (vi.length) { issues.push(...vi.map((x) => `value:${v.property}:${x}`)); continue; } keep.push({ tagId: t.id, property: p.code, name: p.name, value: v.value.trim(), unit }); }
    if (issues.length) return problem(400, 'validation', 'A value', issues);
    S.values = [...S.values.filter((x) => x.tagId !== t.id), ...keep]; return [200, { saved: keep.length }]; }],
  /* E-2n: the register from and to Excel, by the server's rules */
  ['POST', /^\/engineering\/projects\/[^/]+\/tags\/import$/, (_u, raw) => { const b = body(raw);
    const existing = new Set(S.tags.map((t) => t.number)); const issues = []; const exists = []; const ready = []; const inSheet = [];
    for (const t of b.tags) {
      const number = dom.normTag(t.number);
      if (existing.has(number)) { exists.push(number); continue; }
      const ti = dom.tagIssues({ number, description: t.description.trim(), tagClass: t.tagClass?.trim() || null, discipline: null }, inSheet);
      if (ti.length) { issues.push(...ti.map((code) => ({ row: t.row, field: 'number', code }))); continue; }
      const cls = t.classCode ? refClass(t.classCode) : null;
      if (t.classCode && !cls) { issues.push({ row: t.row, field: 'classCode', code: 'class-code' }); continue; }
      const docs = (t.documents ?? []).map((n) => S.docs.find((d) => d.number === n.toUpperCase() && d.status !== 'cancelled'));
      if (docs.some((d) => !d)) { issues.push({ row: t.row, field: 'documents', code: 'unknown-document' }); continue; }
      inSheet.push(number); ready.push({ t, number, cls, docs });
    }
    const links = ready.reduce((n, x) => n + x.docs.length, 0);
    if (b.dryRun || !ready.length) return [200, { created: [], willCreate: ready.map((x) => x.number), links, exists, issues }];
    for (const x of ready) { const id = nid('tag'); S.tags.push({ id, number: x.number, description: x.t.description.trim(), tagClass: x.t.tagClass?.trim() || x.cls?.name || null, classCode: x.cls?.code ?? null, discipline: x.t.discipline || null, state: 'active', voidReason: null, version: 1 });
      for (const d of x.docs) S.docTags.push({ documentId: d.id, tagId: id }); }
    return [200, { created: ready.map((x) => x.number), willCreate: [], links, exists, issues }]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/tags\/rows$/, () => [200, { project: 'A', items: [...S.tags].sort((a, b) => (a.number < b.number ? -1 : 1)).map((t) => ({ number: t.number, description: t.description, tagClass: t.tagClass, classCode: t.classCode ?? null, discipline: t.discipline, state: t.state,
    documents: S.docTags.filter((l) => l.tagId === t.id).map((l) => S.docs.find((d) => d.id === l.documentId)).filter((d) => d && d.status !== 'cancelled').map((d) => d.number).sort() })) }]],
  ['GET', /^\/engineering\/documents\/[^/]+\/tags$/, (u) => { const id = u.split('/')[3]; return [200, { items: S.docTags.filter((l) => l.documentId === id).map((l) => S.tags.find((t) => t.id === l.tagId)).sort((a, b) => (a.number < b.number ? -1 : 1)).map((t) => ({ ...t, documents: 0 })), can: { manage: true } }]; }],
  ['PUT', /^\/engineering\/documents\/[^/]+\/tags$/, (u, raw) => { const id = u.split('/')[3]; const b = body(raw);
    if (b.tagIds.some((x) => S.tags.find((t) => t.id === x)?.state !== 'active')) return problem(400, 'validation', 'Only active tags', ['tag:link']);
    S.docTags = [...S.docTags.filter((l) => l.documentId !== id), ...[...new Set(b.tagIds)].map((tagId) => ({ documentId: id, tagId }))]; return [204, null]; }],
  ['GET', /^\/engineering\/projects\/[^/]+\/handover-data$/, () => { const f = hFacts(); const live = f.hDocs.filter((d) => !d.cancelled);
    return [200, { classes: S.classes, types: [...new Set(live.map((d) => d.docType))].sort(), gaps: dom.dataGaps({ docs: f.hDocs, tags: f.hTags, links: f.hLinks, classes: S.classes, values: f.hValues }), counts: { documents: live.length, tags: f.hTags.filter((t) => !t.void).length, links: f.hLinks.length }, can: { manage: true } }]; }],
  ['PUT', /^\/engineering\/projects\/[^/]+\/handover-data\/classes$/, (_u, raw) => { const b = body(raw); const clean = Object.fromEntries(Object.entries(b.classes).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const bad = dom.classMapIssues(clean, dom.DOC_TYPES); if (bad.length) return problem(400, 'validation', 'A class code', bad.map((x) => `class:${x}`)); S.classes = clean; return [204, null]; }],
  /* what the ZIP holds (the mock serves no ZIP): its four tables, as the server builds them */
  ['GET', /^\/__e2e\/eng\/handover-tables$/, () => { const f = hFacts(); return [200, dom.handoverTables({ project: 'A', docs: f.hDocs, revs: f.hRevs, tags: f.hTags, links: f.hLinks, classes: S.classes, values: f.hValues })]; }],
];
