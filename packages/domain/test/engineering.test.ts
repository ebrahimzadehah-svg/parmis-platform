import { describe, expect, it } from 'vitest';
import {
  activityFromDocuments, clientCodeEffect, commentTarget, completedOn, constructionUse, currentRevision, documentProgress, finalApproval, nextRevCode, referenceStale,
  registerProgress, revCodeIssue, reviewStatus, revisionTarget, submitIssues, transmittalIssues, transmittalStatus, type RevFacts,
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
  it('code 2 is final approval unless the project says otherwise', () => {
    expect(finalApproval('2')).toBe(true);
    expect(finalApproval('2', false)).toBe(false);
    expect(finalApproval('3')).toBe(false);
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

describe('the register\'s progress (one source, the legacy\'s stage weights)', () => {
  it('a document moves 10 → 30 → 60 → 80 → 100 %', () => {
    expect(documentProgress([R('a', 'A', null, 'draft')])).toBe(0.1);
    expect(documentProgress([R('a', 'A', null, 'in-review')])).toBe(0.3);
    expect(documentProgress([R('a', 'A', 'IFR', 'issued', '2026-01-01')])).toBe(0.6);
    expect(documentProgress([R('a', 'A', 'IFR', 'superseded', '2026-01-01'), R('b', 'B', 'IFA', 'issued', '2026-02-01')])).toBe(0.8);
    expect(documentProgress([R('b', 'B', 'IFA', 'issued', '2026-02-01', '1')])).toBe(1);
    expect(documentProgress([R('c', '0', 'IFC', 'issued', '2026-03-01')])).toBe(1);
    /* for information is not a production step; a new draft after an issue does not lower it */
    expect(documentProgress([R('a', 'A', 'IFI', 'issued', '2026-01-01')])).toBe(0);
    expect(documentProgress([R('a', 'A', 'IFR', 'issued', '2026-01-01'), R('b', 'B', null, 'draft')])).toBe(0.6);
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
  it('a document is complete on its issue for construction or the client\'s final approval, whichever came first', () => {
    expect(completedOn([{ ...R('a', 'A', 'IFA', 'superseded', '2026-02-01', '1'), clientAnsweredOn: '2026-02-10' }, R('b', '0', 'IFC', 'issued', '2026-03-01')])).toBe('2026-02-10');
    expect(completedOn([{ ...R('a', 'A', 'IFA', 'issued', '2026-02-01', '2'), clientAnsweredOn: '2026-02-10' }], false)).toBeNull();
    expect(completedOn([R('a', 'A', 'IFR', 'issued', '2026-02-01')])).toBeNull();
  });
});
