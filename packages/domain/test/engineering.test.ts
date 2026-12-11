import { describe, expect, it } from 'vitest';
import {
  activityFromDocuments, dueDate, mdrFromRows, mdrToRows, CODE_PRESETS, codeSetIssues, CREDIT_PRESETS, creditIssues, creditsFor, clientCodeEffect, commentTarget, completedOn, constructionUse, currentRevision, documentProgress, finalApproval, nextRevCode, referenceStale,
  registerProgress, revCodeIssue, reviewStatus, revisionTarget, submitIssues, transmittalIssues, transmittalStatus, type RevFacts, documentWeight, startedOn,
} from '../src/engineering';

const R = (id: string, code: string, purpose: RevFacts['purpose'], state: RevFacts['state'], issuedOn: string | null = null, clientCode: RevFacts['clientCode'] = null): RevFacts => ({ id, code, purpose, state, issuedOn, clientCode });

describe('revision codes (ADR-089)', () => {
  it('letters before the first issue for construction, then numbers; never reused', () => {
    expect(nextRevCode([])).toBe('A');
    expect(nextRevCode([{ code: 'A', purpose: 'IFR', state: 'superseded' }, { code: 'B', purpose: 'IFA', state: 'issued' }])).toBe('C');
    expect(nextRevCode([{ code: 'C', purpose: 'IFC', state: 'issued' }])).toBe('0');
    expect(nextRevCode([{ code: 'C', purpose: 'IFC', state: 'superseded' }, { code: '0', purpose: 'IFC', state: 'issued' }])).toBe('1');
    expect(nextRevCode([{ code: 'Z', purpose: 'IFR', state: 'issued' }])).toBe('AA');
    expect(nextRevCode([{ code: 'AZ', purpose: 'IFR', state: 'issued' }])).toBe('BA');
    expect(revCodeIssue('B', [{ code: 'A' }, { code: 'B' }])).toBe('duplicate');
    expect(revCodeIssue('b!', [])).toBe('format');
  });
  it('the project\'s own formats (legacy settings): 0,1,2 / 00,01 / A..Z', () => {
    expect(nextRevCode([], 'n')).toBe('0');
    expect(nextRevCode([{ code: '9', purpose: 'IFR', state: 'issued' }], 'n')).toBe('10');
    expect(nextRevCode([], 'n2')).toBe('00');
    expect(nextRevCode([{ code: '07', purpose: 'IFR', state: 'issued' }], 'n2')).toBe('08');
    expect(nextRevCode([{ code: 'C', purpose: 'IFC', state: 'issued' }], 'a')).toBe('D');
  });
});

describe('a revision\'s life', () => {
  it('draft → review → approved → issued; returned goes back to draft; an issued one is not cancelled', () => {
    expect(revisionTarget('submit', 'draft')).toBe('in-review');
    expect(revisionTarget('return', 'in-review')).toBe('draft');
    expect(revisionTarget('approve', 'in-review')).toBe('approved');
    expect(revisionTarget('issue', 'approved')).toBe('issued');
    expect(revisionTarget('issue', 'draft')).toBeNull();
    expect(revisionTarget('cancel', 'issued')).toBeNull();
  });
  it('is submitted only with its file and with the previous revision\'s comments answered', () => {
    expect(submitIssues({ files: 0, openCommentsBefore: 2 })).toEqual(['no-file', 'open-comments']);
    expect(submitIssues({ files: 1, openCommentsBefore: 0 })).toEqual([]);
  });
});

describe('what site and quality may build from', () => {
  const revs = [R('a', 'A', 'IFR', 'superseded', '2026-01-10', '2'), R('b', 'B', 'IFA', 'superseded', '2026-02-10', '1'), R('c', '0', 'IFC', 'issued', '2026-03-01')];
  it('the current revision is the latest issued; a superseded one never is', () => {
    expect(currentRevision(revs)?.id).toBe('c');
    expect(currentRevision([R('a', 'A', 'IFR', 'superseded', '2026-01-10')])).toBeNull();
  });
  it('only an issue for construction, approved by the client where required', () => {
    expect(constructionUse(revs, false)).toEqual({ usable: true, revisionId: 'c', code: '0' });
    expect(constructionUse(revs, true)).toEqual({ usable: false, reason: 'awaiting-client' });
    expect(constructionUse([R('c', '0', 'IFC', 'issued', '2026-03-01', '2')], true)).toMatchObject({ usable: true });
    expect(constructionUse([R('c', '0', 'IFC', 'issued', '2026-03-01', '3')], true)).toEqual({ usable: false, reason: 'client-rejected' });
    expect(constructionUse([R('b', 'B', 'IFA', 'issued', '2026-02-10', '1')], false)).toEqual({ usable: false, reason: 'not-for-construction' });
    expect(constructionUse([R('d', 'A', null, 'draft')], false)).toEqual({ usable: false, reason: 'not-issued' });
  });
  it('a reference to an older revision is stale once a newer one is issued', () => {
    expect(referenceStale('b', revs)).toBe(true);
    expect(referenceStale('c', revs)).toBe(false);
    expect(referenceStale(null, revs)).toBe(false);
  });
});

describe('the client\'s answer: one vocabulary', () => {
  it('each code says what the next revision must do; I (noted) is not a rejection', () => {
    expect(clientCodeEffect('1')).toBe('none');
    expect(clientCodeEffect('I')).toBe('none');
    expect(clientCodeEffect('2')).toBe('incorporate-comments');
    expect(clientCodeEffect('3')).toBe('resubmit');
    expect(clientCodeEffect('4')).toBe('resubmit');
  });
  it('code 2 counts as approval in PAX\'s set; a project may say otherwise', () => {
    expect(finalApproval('2')).toBe(true);
    expect(finalApproval('3')).toBe(false);
    expect(finalApproval('2', CODE_PRESETS.pax.map((c) => (c.code === '2' ? { ...c, approval: false } : c)))).toBe(false);
  });
  it('the review status is derived from the facts', () => {
    const base = { awaitingClient: false, dueOn: null };
    expect(reviewStatus({ ...R('x', 'A', 'IFR', 'issued', '2026-01-01'), awaitingClient: true, dueOn: '2026-01-15' }, '2026-01-10')).toBe('with-client');
    expect(reviewStatus({ ...R('x', 'A', 'IFR', 'issued', '2026-01-01'), awaitingClient: true, dueOn: '2026-01-15' }, '2026-01-16')).toBe('client-overdue');
    expect(reviewStatus({ ...R('x', 'A', 'IFR', 'issued', '2026-01-01', '3'), ...base }, '2026-01-16')).toBe('revise-resubmit');
    expect(reviewStatus({ ...R('x', 'A', 'IFI', 'issued', '2026-01-01', 'I'), ...base }, '2026-01-16')).toBe('noted');
    expect(reviewStatus({ ...R('x', 'A', null, 'approved'), ...base }, '2026-01-16')).toBe('ready');
    expect(reviewStatus({ ...R('x', 'A', 'IFR', 'superseded', '2026-01-01', '1'), ...base }, '2026-01-16')).toBe('superseded');
  });
});

describe('transmittals', () => {
  it('needs lines, different documents, approved revisions, and a due date when an answer is asked', () => {
    expect(transmittalIssues({ lines: [], purpose: 'IFR', dueOn: null, sentOn: '2026-01-01' })).toEqual(['empty', 'due-date']);
    expect(transmittalIssues({ lines: [{ documentId: 'd', revisionState: 'approved' }, { documentId: 'd', revisionState: 'draft' }], purpose: 'IFI', dueOn: null, sentOn: '2026-01-01' })).toEqual(['duplicate-document', 'not-approved']);
    expect(transmittalIssues({ lines: [{ documentId: 'd', revisionState: 'approved' }], purpose: 'IFA', dueOn: '2026-01-15', sentOn: '2026-01-01' })).toEqual([]);
    expect(transmittalIssues({ lines: [{ documentId: 'd', revisionState: 'approved' }], purpose: 'IFA', dueOn: '2025-12-31', sentOn: '2026-01-01' })).toEqual(['due-date']);
  });
  it('is overdue while a line has no code after the due date', () => {
    const t = { state: 'sent' as const, dueOn: '2026-01-15', lines: [{ documentId: 'a', revisionId: 'r1', clientCode: '1' as const }, { documentId: 'b', revisionId: 'r2', clientCode: null }] };
    expect(transmittalStatus(t, '2026-01-16')).toEqual({ answered: 1, total: 2, overdue: true });
    expect(transmittalStatus(t, '2026-01-15').overdue).toBe(false);
    expect(transmittalStatus({ ...t, lines: t.lines.map((l) => ({ ...l, clientCode: '2' as const })) }, '2026-02-01').overdue).toBe(false);
  });
});

describe('the register\'s progress (PROGRESS_RULES_STANDARD.md section 3)', () => {
  it('a drawing: IDC 20, IFR 50, code 2 stays 50, IFA 70, code 1 gives 85, IFC 100; a draft earns nothing', () => {
    expect(documentProgress([R('a', 'A', null, 'draft')])).toBe(0);
    expect(documentProgress([R('a', 'A', null, 'in-review')])).toBe(0.2);
    expect(documentProgress([R('a', 'A', 'IFR', 'issued', '2026-01-01')])).toBe(0.5);
    /* code 2 on an IFR is "comments received, proceed": it stays at IFR 50 … */
    expect(documentProgress([R('a', 'A', 'IFR', 'issued', '2026-01-01', '2')])).toBe(0.5);
    /* … unless the contract has no IFA stage (the project's option): then it is the approval */
    expect(documentProgress([R('a', 'A', 'IFR', 'issued', '2026-01-01', '2')], creditsFor({ default: CREDIT_PRESETS.pax, approvalOnIfr: true }, 'drawing'))).toBe(0.85);
    expect(completedOn([{ ...R('a', 'A', 'IFR', 'issued', '2026-01-01', '1'), clientAnsweredOn: '2026-01-09' }], CREDIT_PRESETS['pax-calc'])).toBeNull();
    expect(completedOn([{ ...R('a', 'A', 'IFR', 'issued', '2026-01-01', '1'), clientAnsweredOn: '2026-01-09' }], creditsFor({ default: CREDIT_PRESETS['pax-calc'], approvalOnIfr: true }, 'x'))).toBe('2026-01-09');
    expect(documentProgress([R('a', 'A', 'IFR', 'superseded', '2026-01-01'), R('b', 'B', 'IFA', 'issued', '2026-02-01')])).toBe(0.7);
    expect(documentProgress([R('b', 'B', 'IFA', 'issued', '2026-02-01', '1')])).toBe(0.85);
    expect(documentProgress([R('b', 'B', 'IFA', 'superseded', '2026-02-01', '1'), R('c', '0', 'IFC', 'issued', '2026-03-01')])).toBe(1);
    /* for information earns only on the information-only table; a new draft after an issue does not lower it */
    expect(documentProgress([R('a', 'A', 'IFI', 'issued', '2026-01-01')])).toBe(0.2);
    expect(documentProgress([R('a', 'A', 'IFI', 'issued', '2026-01-01')], CREDIT_PRESETS['pax-info'])).toBe(1);
    expect(documentProgress([R('a', 'A', 'IFR', 'issued', '2026-01-01'), R('b', 'B', null, 'draft')])).toBe(0.5);
  });
  it('code 3 on an IFC voids it (back to APP, or IFA); code 4 withdraws that revision\'s issue credit', () => {
    const app = R('b', 'B', 'IFA', 'superseded', '2026-02-01', '1');
    expect(documentProgress([app, R('c', '0', 'IFC', 'issued', '2026-03-01', '3')])).toBe(0.85);
    expect(documentProgress([R('b', 'B', 'IFA', 'superseded', '2026-02-01'), R('c', '0', 'IFC', 'issued', '2026-03-01', '3')])).toBe(0.7);
    /* code 3 on an IFA keeps its issue credit, without approval */
    expect(documentProgress([R('b', 'B', 'IFA', 'issued', '2026-02-01', '3')])).toBe(0.7);
    /* code 4: only the internal check remains of that revision; earlier ones keep theirs */
    expect(documentProgress([R('b', 'B', 'IFA', 'issued', '2026-02-01', '4')])).toBe(0.2);
    expect(documentProgress([R('a', 'A', 'IFR', 'superseded', '2026-01-01'), R('b', 'B', 'IFA', 'issued', '2026-02-01', '4')])).toBe(0.5);
    expect(documentProgress([app, R('c', '0', 'IFC', 'issued', '2026-03-01', '4')])).toBe(0.85);
  });
  it('the types\' tables: calculations approve at 100; specifications at 90; as built counts only where the project opts in', () => {
    expect(creditsFor(null, 'calculation').APPROVED).toBe(1);
    expect(creditsFor(null, 'specification').APPROVED).toBe(0.9);
    expect(creditsFor(null, 'drawing')).toBe(CREDIT_PRESETS.pax);
    /* a project's own table wins, its default for types it did not set */
    expect(creditsFor({ default: CREDIT_PRESETS['pax-2026'] }, 'calculation')).toBe(CREDIT_PRESETS['pax-2026']);
    expect(documentProgress([R('c', '0', 'IFC', 'issued', '2026-03-01')], CREDIT_PRESETS['pax-asbuilt'])).toBe(0.9);
    expect(documentProgress([R('c', '0', 'IFC', 'superseded', '2026-03-01'), R('d', '1', 'ABD', 'issued', '2026-09-01')], CREDIT_PRESETS['pax-asbuilt'])).toBe(1);
    for (const c of Object.values(CREDIT_PRESETS)) expect(creditIssues(c)).toEqual([]);
  });
  it('weight: budget hours, then the type\'s standard hours, then 1 with a warning; started on the first internal check', () => {
    expect(documentWeight({ weight: 40, docType: 'drawing' }, { drawing: 24 })).toEqual({ weight: 40, source: 'budget' });
    expect(documentWeight({ weight: null, docType: 'drawing' }, { drawing: 24 })).toEqual({ weight: 24, source: 'type' });
    expect(documentWeight({ weight: 0, docType: 'drawing' }, null)).toEqual({ weight: 1, source: 'none' });
    expect(startedOn([{ state: 'draft', submittedOn: null }, { state: 'issued', submittedOn: '2026-01-05' }, { state: 'superseded', submittedOn: '2026-01-02' }])).toBe('2026-01-02');
    expect(startedOn([{ state: 'draft', submittedOn: null }])).toBeNull();
    /* a revision sent back to draft by the internal check has no credit, so it does not start the document */
    expect(startedOn([{ state: 'draft', submittedOn: '2026-01-01' }, { state: 'cancelled', submittedOn: '2025-12-01' }])).toBeNull();
  });
  it('weighted mean of the register; no weight counts 1; an empty register has none', () => {
    expect(registerProgress([{ weight: 3, progress: 1 }, { weight: 1, progress: 0.6 }])).toBeCloseTo(0.9, 10);
    expect(registerProgress([{ weight: null, progress: 1 }, { weight: null, progress: 0 }])).toBe(0.5);
    expect(registerProgress([])).toBeNull();
  });
});

describe('comments', () => {
  it('open → answered → closed; a closed comment stays closed; an unsatisfying answer reopens it', () => {
    expect(commentTarget('answer', 'open')).toBe('answered');
    expect(commentTarget('close', 'answered')).toBe('closed');
    expect(commentTarget('close', 'open')).toBeNull();
    expect(commentTarget('reopen', 'answered')).toBe('open');
    expect(commentTarget('answer', 'closed')).toBeNull();
  });
});

describe('an engineering activity takes its progress from its documents (ADR-089)', () => {
  it('weighted mean, started with its first document, finished when the last one is', () => {
    expect(activityFromDocuments([
      { weight: 3, progress: 1, startedOn: '2026-01-05', completedOn: '2026-03-01' },
      { weight: 1, progress: 0.6, startedOn: '2026-01-20', completedOn: null },
    ])).toEqual({ percent: 90, actualStart: '2026-01-05', actualFinish: null });
    expect(activityFromDocuments([
      { weight: 1, progress: 1, startedOn: '2026-01-05', completedOn: '2026-03-01' },
      { weight: 1, progress: 1, startedOn: '2026-01-20', completedOn: '2026-04-10' },
      { weight: 5, progress: 0, startedOn: null, completedOn: null, cancelled: true },
    ])).toEqual({ percent: 100, actualStart: '2026-01-05', actualFinish: '2026-04-10' });
    expect(activityFromDocuments([])).toBeNull();
  });
  it('a document is complete on its valid issue for construction, or approval where that is full; a code 3 on its IFC takes the finish away', () => {
    const appd = { ...R('a', 'A', 'IFA', 'superseded', '2026-02-01', '1'), clientAnsweredOn: '2026-02-10' };
    expect(completedOn([appd, R('b', '0', 'IFC', 'issued', '2026-03-01')])).toBe('2026-03-01');
    expect(completedOn([appd, R('b', '0', 'IFC', 'issued', '2026-03-01', '3')])).toBeNull();
    expect(completedOn([appd])).toBeNull();
    /* a calculation: approval is full */
    expect(completedOn([appd], CREDIT_PRESETS['pax-calc'])).toBe('2026-02-10');
    expect(completedOn([{ ...R('a', 'A', 'IFA', 'issued', '2026-02-01', '2'), clientAnsweredOn: '2026-02-10' }], CREDIT_PRESETS['pax-calc'], CODE_PRESETS['expro-internal'])).toBeNull();
    expect(completedOn([{ ...R('a', 'A', 'IFA', 'issued', '2026-02-01', '2'), clientAnsweredOn: '2026-02-10' }], CREDIT_PRESETS['pax-calc'], CODE_PRESETS.pax)).toBe('2026-02-10');
    expect(completedOn([R('a', 'A', 'IFI', 'issued', '2026-02-01')], CREDIT_PRESETS['pax-info'])).toBe('2026-02-01');
    expect(completedOn([R('a', 'A', 'IFR', 'issued', '2026-02-01')])).toBeNull();
  });
});

describe('the project\'s code set: a code acts by its meaning, never by its sign (research 1405/09/15)', () => {
  const ifc = [R('c', '0', 'IFC', 'issued', '2026-03-01', '4')];
  it('Code 4 stops the work in PAX\'s set and lets it go on where it means "review not required" (EXPRO)', () => {
    expect(constructionUse(ifc, true, CODE_PRESETS.pax)).toEqual({ usable: false, reason: 'client-rejected' });
    expect(constructionUse(ifc, true, CODE_PRESETS['expro-internal'])).toMatchObject({ usable: true });
    expect(clientCodeEffect('4', CODE_PRESETS.pax)).toBe('resubmit');
    expect(clientCodeEffect('4', CODE_PRESETS['expro-internal'])).toBe('none');
  });
  it('B of the A-E set lets the work go on but asks for a new revision, and is not yet approval', () => {
    const b = [R('c', '0', 'IFC', 'issued', '2026-03-01', 'B')];
    expect(constructionUse(b, true, CODE_PRESETS.abcde)).toMatchObject({ usable: true });
    expect(clientCodeEffect('B', CODE_PRESETS.abcde)).toBe('resubmit');
    expect(finalApproval('B', CODE_PRESETS.abcde)).toBe(false);
  });
  it('the review status reads the meaning; every preset is a sound set', () => {
    const base = { awaitingClient: false, dueOn: null };
    expect(reviewStatus({ ...R('x', 'A', 'IFA', 'issued', '2026-01-01', 'RJ'), ...base }, '2026-02-01', CODE_PRESETS['ir-epc'])).toBe('rejected');
    expect(reviewStatus({ ...R('x', 'A', 'IFA', 'issued', '2026-01-01', 'VAO'), ...base }, '2026-02-01', CODE_PRESETS['fr-visa'])).toBe('approved-with-comments');
    for (const set of Object.values(CODE_PRESETS)) expect(codeSetIssues(set)).toEqual([]);
  });
  it('a set without approval, with a code twice, or that approves while stopping the work is refused', () => {
    const one = CODE_PRESETS.pax[0]!;
    expect(codeSetIssues([{ ...one, approval: false }, { ...CODE_PRESETS.pax[2]! }])).toContain('no-approval');
    expect(codeSetIssues([one, one, CODE_PRESETS.pax[2]!])).toContain('duplicate');
    expect(codeSetIssues([{ ...one, proceed: false }, CODE_PRESETS.pax[2]!])).toContain('contradiction');
    expect(codeSetIssues([{ ...one, code: 'toolong' }, CODE_PRESETS.pax[2]!])).toContain('code');
  });
});

describe('credits by document type (EXPRO: no credit between steps, 100% only as built)', () => {
  it('a drawing issued for construction is at 80% under the EXPRO table, 100% once as built', () => {
    const e = CREDIT_PRESETS['expro-drawing'];
    expect(documentProgress([R('c', '0', 'IFC', 'issued', '2026-03-01')], e)).toBe(0.8);
    expect(documentProgress([R('c', '0', 'IFC', 'superseded', '2026-03-01'), R('d', '1', 'ABD', 'issued', '2026-09-01')], e)).toBe(1);
    expect(completedOn([R('c', '0', 'IFC', 'issued', '2026-03-01')], e)).toBeNull();
    expect(completedOn([R('d', '1', 'ABD', 'issued', '2026-09-01')], e)).toBe('2026-09-01');
  });
  it('the type\'s own table wins over the project default; tables must grow along the steps', () => {
    const t = { default: CREDIT_PRESETS.pax, byType: { calculation: CREDIT_PRESETS['expro-drawing'] } };
    expect(creditsFor(t, 'calculation')).toBe(CREDIT_PRESETS['expro-drawing']);
    expect(creditsFor(t, 'drawing')).toBe(CREDIT_PRESETS.pax);
    expect(creditsFor(null, 'drawing')).toBe(CREDIT_PRESETS.pax);
    for (const c of Object.values(CREDIT_PRESETS)) expect(creditIssues(c)).toEqual([]);
    expect(creditIssues({ ...CREDIT_PRESETS.pax, IFR: 0.9 })).toContain('order');
    expect(creditIssues({ ...CREDIT_PRESETS.pax, ABD: 1.5 })).toContain('range');
  });
});

describe('due dates in calendar or working days', () => {
  /* Iran: Friday off (and a holiday); France: Saturday and Sunday off */
  const ir = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3, 4], hours: [{ start: '08:00', end: '16:00' }], holidays: ['2026-03-21'], extraWorkdays: [] };
  const fr = { timeZone: 'Europe/Paris', workDays: [1, 2, 3, 4, 5], hours: [{ start: '08:00', end: '17:00' }], holidays: [], extraWorkdays: [] };
  it('14 calendar days, or 10 working days skipping weekends and holidays', () => {
    expect(dueDate('2026-03-02', 14, null)).toBe('2026-03-16');
    /* Monday 2 March 2026 + 10 French working days = Monday 16 March */
    expect(dueDate('2026-03-02', 10, fr)).toBe('2026-03-16');
    /* Thursday 19 March 2026 + 3 Iranian working days: Saturday 21 is a holiday, Friday off → 22, 23, 24 */
    expect(dueDate('2026-03-19', 3, ir)).toBe('2026-03-24');
  });
});

describe('the register in Excel', () => {
  it('reads Persian headers and Persian digits, maps types and originators in any language, reports each bad row', () => {
    const { docs, issues } = mdrFromRows([
      ['شماره مدرک', 'عنوان', 'رشته', 'نوع', 'وزن', 'تاریخ برنامه‌ای', 'کد فعالیت', 'شماره کارفرما'],
      ['a-st-dwg-001', 'نقشه‌ی فونداسیون', 'st', 'نقشه', '۳', '2026-06-01', 'E1', 'CL-001'],
      ['A-ST-CAL-002', 'محاسبات', 'ST', 'note de calcul', '', '', '', ''],
      ['', '', '', '', '', '', '', ''],
      ['A-ST-DWG-001', 'Duplicate', 'ST', 'drawing', '', '', '', ''],
      ['A-X-3', 'Bad type', 'ST', 'poster', 'x', '01/06/2026', '', ''],
    ]);
    expect(docs.map((d) => [d.row, d.number, d.docType, d.weight, d.activityCode])).toEqual([[2, 'A-ST-DWG-001', 'drawing', 3, 'E1'], [3, 'A-ST-CAL-002', 'calculation', null, null]]);
    expect(docs[0]).toMatchObject({ discipline: 'ST', clientNumber: 'CL-001', plannedOn: '2026-06-01', originator: 'own' });
    expect(issues).toEqual([
      { row: 5, field: 'number', code: 'duplicate' },
      { row: 6, field: 'docType', code: 'type' }, { row: 6, field: 'weight', code: 'weight' }, { row: 6, field: 'plannedOn', code: 'date' },
    ]);
  });
  it('a sheet without a number or a title column is refused as a whole', () => {
    expect(mdrFromRows([['Name', 'Foo'], ['x', 'y']]).issues.map((i) => i.code)).toEqual(['no-number-column', 'no-title-column']);
  });
  it('what PAX writes reads back the same', () => {
    const labels = { number: 'Number', clientNumber: "Client's number", title: 'Title', discipline: 'Discipline', docType: 'Type', originator: 'Prepared by', weight: 'Weight', plannedOn: 'Planned issue', activity: 'Activity', rev: 'Rev', status: 'Status', progress: 'Progress' };
    const rows = mdrToRows([{ number: 'A-1', clientNumber: null, title: 'T', discipline: 'CV', docType: 'report', originator: 'vendor', weight: 2, plannedOn: '2026-01-01', activityCode: 'E1', rev: 'B', status: 'issued', progress: 0.6 }], labels);
    const back = mdrFromRows(rows.map((r) => r.map((c) => (c === null ? '' : String(c)))));
    expect(back.issues).toEqual([]);
    expect(back.docs[0]).toMatchObject({ number: 'A-1', docType: 'report', originator: 'vendor', weight: 2, activityCode: 'E1' });
  });
});
