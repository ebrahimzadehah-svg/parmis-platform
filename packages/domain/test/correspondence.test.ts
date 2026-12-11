import { describe, expect, it } from 'vitest';
import { canAct, defaultSeries, isFrozen, isNumbered, letterDate, patternIssues, patternSample, referralOverdue, replyStatus, sightOf, signIssue, subjectFor, type ReplyFacts } from '../src/correspondence';
import { cleanDoc, cleanLayout, defaultLayout, docText, letterTypst, tstr, type LetterPrint, type LNode } from '../src/letter-typst';

describe('letter life', () => {
  it('a draft has no number; a signed letter is frozen and only voided, never discarded', () => {
    expect(isNumbered('draft')).toBe(false);
    expect(isNumbered('issued')).toBe(true);
    expect(canAct('draft', 'discard')).toBe(true);
    expect(canAct('issued', 'discard')).toBe(false);
    expect(canAct('issued', 'edit')).toBe(false);
    expect(canAct('issued', 'void')).toBe(true);
    expect(canAct('voided', 'void')).toBe(false);
    expect(isFrozen('out', 'issued')).toBe(true);
    expect(isFrozen('in', 'registered')).toBe(false);
    expect(isFrozen('out', 'awaiting-signature')).toBe(false);
  });
});

describe('confidentiality (scenario D)', () => {
  const v = (o: Partial<{ view: boolean; register: boolean; confidential: boolean }>) => ({ userId: 'u9', view: false, register: false, confidential: false, ...o });
  it('a normal letter is seen by the place; a confidential one only by the named, the confidential right, and the secretariat as a header', () => {
    expect(sightOf({ classification: 'normal', named: [] }, v({ view: true }))).toBe('full');
    expect(sightOf({ classification: 'normal', named: [] }, v({}))).toBe('none');
    expect(sightOf({ classification: 'confidential', named: [] }, v({ view: true }))).toBe('none');
    expect(sightOf({ classification: 'confidential', named: [] }, v({ register: true }))).toBe('header');
    expect(sightOf({ classification: 'secret', named: ['u9'] }, v({}))).toBe('full');
    expect(sightOf({ classification: 'secret', named: [] }, v({ confidential: true }))).toBe('full');
  });
  it('a header view of a secret letter hides its subject', () => {
    expect(subjectFor('S', 'secret', 'header')).toBeNull();
    expect(subjectFor('S', 'confidential', 'header')).toBe('S');
    expect(subjectFor('S', 'secret', 'full')).toBe('S');
  });
});

describe('ball in court (scenarios A and F)', () => {
  const base: ReplyFacts = { direction: 'out', state: 'sent', replyRequired: true, dueOn: '2026-12-10', awaiting: [{ answered: false }, { answered: false }], answered: false };
  it('two main recipients: waiting, partial, answered; overdue after the due date', () => {
    expect(replyStatus(base, '2026-12-09')).toEqual({ court: 'them', status: 'waiting', overdue: false, daysLeft: 1 });
    expect(replyStatus({ ...base, awaiting: [{ answered: true }, { answered: false }] }, '2026-12-11')).toMatchObject({ status: 'partial', overdue: true });
    expect(replyStatus({ ...base, awaiting: [{ answered: true }, { answered: true }] }, '2026-12-11')).toMatchObject({ court: null, status: 'answered', overdue: false });
  });
  it('an incoming letter waits for us; a draft or a letter needing no answer has no court', () => {
    expect(replyStatus({ ...base, direction: 'in', state: 'registered', awaiting: [] }, '2026-12-09').court).toBe('us');
    expect(replyStatus({ ...base, state: 'draft' }, '2026-12-09').court).toBeNull();
    expect(replyStatus({ ...base, replyRequired: false }, '2026-12-09').court).toBeNull();
  });
  it('a referral is late only while open and after its date', () => {
    expect(referralOverdue({ state: 'open', dueOn: '2026-12-10' }, '2026-12-11')).toBe(true);
    expect(referralOverdue({ state: 'open', dueOn: '2026-12-10' }, '2026-12-10')).toBe(false);
    expect(referralOverdue({ state: 'done', dueOn: '2026-12-10' }, '2026-12-11')).toBe(false);
  });
});

describe('numbering', () => {
  it('the default carries the year and starts again each year', () => {
    expect(defaultSeries('project')).toEqual({ pattern: '{PRJ}-{DIR}-{YYYY}-{SEQ:4}', reset: 'year' });
    expect(patternIssues(defaultSeries('company').pattern, 'year')).toEqual([]);
    expect(patternSample('{PRJ}-{DIR}-{YYYY}-{SEQ:4}', 42, 1405, 9, { PRJ: 'P1', DIR: 'OUT' })).toBe('P1-OUT-1405-0042');
  });
  it('a yearly reset without the year, a monthly one without the month, or no sequence is refused', () => {
    expect(patternIssues('{DIR}-{SEQ:4}', 'year')).toContain('year-missing');
    expect(patternIssues('{DIR}-{SEQ:4}', 'never')).toEqual([]);
    expect(patternIssues('{YYYY}-{SEQ}', 'month')).toContain('month-missing');
    expect(patternIssues('{DIR}-{YYYY}', 'year')).toContain('no-seq');
    expect(patternIssues('{FOO}-{SEQ}', 'never')).toContain('unknown-token');
    expect(patternIssues('A"{SEQ}', 'never')).toContain('bad-char');
  });
});

describe('signatories (scenario C)', () => {
  const people = [{ userId: 'u1', legalEntityId: 'le', active: true, validFrom: null, validTo: '2026-11-20', mayBind: true }, { userId: 'u2', legalEntityId: 'le', active: true, validFrom: null, validTo: null, mayBind: false }];
  it('expired, not a signatory, or not allowed to bind', () => {
    expect(signIssue(people, 'u1', 'le', '2026-11-26', false)).toBe('expired');
    expect(signIssue(people, 'u1', 'le', '2026-11-20', true)).toBeNull();
    expect(signIssue(people, 'u3', 'le', '2026-11-26', false)).toBe('not-signatory');
    expect(signIssue(people, 'u2', 'le', '2026-11-26', true)).toBe('binding');
    expect(signIssue(people, 'u2', 'other', '2026-11-26', false)).toBe('not-signatory');
  });
});

describe('dates on the letter', () => {
  it('Persian calendar and digits for an Iranian letter', () => {
    expect(letterDate('2026-12-11', 'persian', 'fa')).toBe('۱۴۰۵/۰۹/۲۰');
    expect(letterDate('2026-12-11', 'gregorian', 'latin')).toBe('11/12/2026');
  });
});

describe('the editor document', () => {
  it('keeps the known nodes and attributes, and refuses anything else', () => {
    const r = cleanDoc({ type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: 'justify', lineHeight: '1.5', indent: 2, onclick: 'x' }, content: [{ type: 'text', text: 'سلام', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: '14pt', color: 'red' } }] }] }] });
    expect(r).toEqual({ doc: { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: 'justify', lineHeight: 1.5, indent: 2 }, content: [{ type: 'text', text: 'سلام', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { fontSize: 14, color: null } }] }] }] } });
    expect(cleanDoc({ type: 'doc', content: [{ type: 'image', attrs: { src: 'http://x' } }] })).toEqual({ issue: 'unknown-node' });
    expect(cleanDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type: 'link' }] }] }] })).toEqual({ issue: 'unknown-node' });
    expect(cleanDoc({ type: 'other' })).toEqual({ issue: 'not-a-document' });
    expect(cleanDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x'.repeat(200_001) }] }] })).toEqual({ issue: 'too-large' });
  });
  it('gives its plain text', () => {
    expect(docText({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'hardBreak' }, { type: 'text', text: 'b' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'c' }] }] })).toBe('a\nb\nc');
  });
  it('brings any layout within bounds, in half millimetres', () => {
    const l = cleanLayout({ size: 99, margin: { top: 3, side: 20.3 }, stamp: { layer: 'back', dx: 100 } }, 'rtl');
    expect(l.size).toBe(24); expect(l.margin.top).toBe(10); expect(l.margin.side).toBe(20.5);
    expect(l.stamp).toMatchObject({ layer: 'back', dx: 60 });
    expect(cleanLayout({ stamp: null }, 'rtl').stamp).toBeNull();
    expect(defaultLayout('rtl').signature.side).toBe('left');
  });
});

describe('Typst source', () => {
  it('a string can never close itself or start a command', () => {
    expect(tstr('a"b\\c\n#x')).toBe('"a\\"b\\\\c\\n#x"');
  });
  const body: LNode = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '"); #panic("x' }] }] };
  const print = (issued: boolean): LetterPrint => ({
    lang: 'fa', title: 'T', issued, number: issued ? 'P1-OUT-1405-0001' : null, date: issued ? '۱۴۰۵/۰۹/۲۰' : null, attachments: 'ندارد',
    to: [{ name: 'رضایی', title: 'جناب آقای', organization: 'کارفرما' }], subject: 'موضوع', references: [], body, closing: 'با احترام',
    signer: { name: 'امضاکننده', title: 'مدیرعامل', signature: '/sig' }, stamp: '/stamp', cc: [], attachmentList: [], classification: null, urgency: null,
    labels: { number: 'شماره', date: 'تاریخ', attachments: 'پیوست', subject: 'موضوع', cc: 'رونوشت', attachmentList: 'پیوست‌ها', draft: 'پیش‌نویس', page: 'صفحه', of: 'از', seal: 'امضای درون PAX', signature: 'جای امضا', stamp: 'جای مهر' },
    layout: defaultLayout('rtl'), letterhead: { mode: 'generated', firstPageOnly: true, name: 'شرکت' },
  });
  it('user text stays inside string literals', () => {
    const src = letterTypst(print(false));
    expect(src).toContain('"\\"); #panic(\\"x"');
    expect(src).not.toMatch(/^#panic/m);
  });
  it('a draft carries the draft mark and neither signature nor stamp; the issued letter has both', () => {
    const d = letterTypst(print(false));
    expect(d).toContain('"پیش‌نویس"');
    expect(d).not.toContain('"/sig"');
    expect(d).not.toContain('"/stamp"');
    const i = letterTypst(print(true));
    expect(i).not.toContain('"پیش‌نویس"');
    expect(i).toContain('image("/sig"');
    expect(i).toContain('image("/stamp"');
  });
  it('the stamp behind the signature is drawn first', () => {
    const p = print(true); p.layout = { ...p.layout, stamp: { layer: 'back', size: 30, dx: 0, dy: 0 } };
    const s = letterTypst(p);
    expect(s.indexOf('"/stamp"')).toBeLessThan(s.indexOf('"/sig"'));
    const f = letterTypst(print(true));
    expect(f.indexOf('"/stamp"')).toBeGreaterThan(f.indexOf('"/sig"'));
  });
});
