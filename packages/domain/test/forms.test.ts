import { describe, expect, it } from 'vitest';
import {
  CLIENT_RESULTS, FORM_TEMPLATES, actionRows, checkFormDefinition, daysBetween, formAmount, formRoute, formTemplate, hoursBetween, initialValues, prepareForm, tableSums, validateForm,
  type FormDefinition,
} from '../src/index';

const leave = formTemplate('leave')!;

describe('form templates', () => {
  it('ships the 20 legacy forms with sound definitions, unique keys and codes, and labels in three languages', () => {
    expect(FORM_TEMPLATES).toHaveLength(20);
    expect(new Set(FORM_TEMPLATES.map((t) => t.key)).size).toBe(20);
    expect(new Set(FORM_TEMPLATES.map((t) => t.code)).size).toBe(20);
    for (const t of FORM_TEMPLATES) {
      expect(checkFormDefinition(t.definition), t.key).toEqual([]);
      const labels = [t.name, ...t.definition.fields.flatMap((x) => [x.label, ...(x.columns ?? []).map((c) => c.label), ...(x.options ?? []).map((o) => o.label)])];
      for (const l of labels) expect(l.fa && l.en && l.fr, `${t.key}: ${l.en}`).toBeTruthy();
      for (const k of t.titleFields) expect(t.definition.fields.some((x) => x.key === k), `${t.key}.${k}`).toBe(true);
      /* a form that needs approval has at least one approver; the minutes and the punch list are final when submitted */
      expect(t.approval ? t.stages.length > 0 : t.stages.length === 0, t.key).toBe(true);
      if (t.approval) expect(formRoute(t).stages.map((s) => s.key)).toEqual(t.stages.map((s) => s.key));
    }
  });

  it('maps the legacy signature chains to company roles; the replacement in a shift swap approves it himself', () => {
    /* ADR-056: the line manager of the person first, the site supervisor role when none is set */
    expect(leave.stages.map((s) => s.resolver)).toEqual(['manager-of:p?role:site-supervisor', 'role:hr-officer', 'role:project-manager']);
    /* the staff self-service forms: personal requests only, each about a person field "p" */
    const self = FORM_TEMPLATES.filter((t) => t.selfService).map((t) => t.key).sort();
    expect(self).toEqual(['advance', 'clearance', 'leave', 'mission', 'mission-report', 'overtime', 'shift-swap']);
    for (const k of self) expect(formTemplate(k)!.definition.fields.some((f) => f.key === 'p' && f.type === 'person'), k).toBe(true);
    expect(formTemplate('penalty')!.selfService).toBeUndefined();
    const swap = formRoute(formTemplate('shift-swap')!);
    expect(swap.stages[0]!.groups[0]!.resolver).toBe('field:p2');
    expect(swap.stages[0]!.skipIfRequesterInRole).toBe(false);
    expect(formRoute(formTemplate('provisional-acceptance')!).stages.map((s) => s.groups[0]!.resolver)).toEqual(['role:executive']);
  });

  it('knows which client answers send a document back for a new revision', () => {
    expect(CLIENT_RESULTS.codes.revise).toEqual(['3']);
    expect(formTemplate('transmittal')!.client).toEqual({ kind: 'codes', dueDays: 7 });
    expect(formTemplate('inspection-request')!.client!.dueDays).toBe(2);
  });

  it('seeds checklists with their usual rows in the reader\'s language', () => {
    expect((initialValues(formTemplate('clearance')!.definition, 'en').ck as unknown[])[0]).toEqual({ item: 'Tools and equipment returned' });
    expect(initialValues(leave.definition)).toEqual({});
  });
});

describe('validation and computed values', () => {
  it('computes the leave days (both days included) and refuses a return before the start', () => {
    const ok = prepareForm(leave.definition, { p: '  Sara Ahmadi ', type: 'annual', from: '2026-12-01', to: '2026-12-03', days: 99 });
    expect(ok.errors).toEqual([]);
    expect(ok.values).toMatchObject({ p: 'Sara Ahmadi', days: 3 });
    const bad = prepareForm(leave.definition, { p: 'Sara', type: 'annual', from: '2026-12-05', to: '2026-12-03' });
    expect(bad.errors).toContainEqual({ path: 'to', code: 'order' });
    expect(daysBetween('2026-12-01', undefined)).toBe(1);
  });

  it('refuses missing required fields, wrong options, wrong types and unknown keys', () => {
    const r = prepareForm(leave.definition, { type: 'holiday', from: '01/12/2026', hacker: 1 });
    expect(r.errors).toEqual(expect.arrayContaining([
      { path: 'hacker', code: 'unknown' }, { path: 'p', code: 'required' }, { path: 'type', code: 'option' }, { path: 'from', code: 'type' },
    ]));
  });

  it('counts overtime hours, also past midnight', () => {
    const ot = formTemplate('overtime')!;
    expect(hoursBetween('17:00', '20:30')).toBe(3.5);
    expect(hoursBetween('22:00', '02:00')).toBe(4);
    expect(prepareForm(ot.definition, { p: 'Ali', date: '2026-12-01', t1: '17:00', t2: '19:15' }).values.hrs).toBe(2.25);
  });

  it('checks table rows, drops empty ones, sums columns and gives the amount that routes the approval', () => {
    const pc = formTemplate('petty-cash')!;
    const r = prepareForm(pc.definition, { holder: 'Reza', it: [{ desc: 'Fuel', amt: 1200 }, { desc: ' ', amt: '' }, { desc: 'Water', amt: 300.5 }] });
    expect(r.errors).toEqual([]);
    expect((r.values.it as unknown[]).length).toBe(2);
    expect(tableSums(pc.definition, r.values)).toEqual({ it: { amt: 1500.5 } });
    expect(formAmount(pc.definition, r.values)).toBe(1500.5);
    expect(formAmount(formTemplate('advance')!.definition, { amt: 5000 })).toBe(5000);
    const bad = prepareForm(pc.definition, { holder: 'Reza', it: [{ desc: 'Fuel', amt: -5, extra: 1 }] });
    expect(bad.errors).toEqual(expect.arrayContaining([{ path: 'it.0.amt', code: 'min' }, { path: 'it.0.extra', code: 'unknown' }]));
    expect(prepareForm(pc.definition, { holder: 'Reza', it: [] }).errors).toContainEqual({ path: 'it', code: 'required' });
  });

  it('hides conditional fields: not required and not kept', () => {
    const def: FormDefinition = { schemaVersion: 1, fields: [
      { key: 'kind', type: 'select', label: { fa: 'نوع', en: 'Kind', fr: 'Type' }, options: [{ value: 'a', label: { fa: 'a', en: 'a', fr: 'a' } }, { value: 'b', label: { fa: 'b', en: 'b', fr: 'b' } }] },
      { key: 'why', type: 'text', label: { fa: 'چرا', en: 'Why', fr: 'Pourquoi' }, required: true, visibleIf: { field: 'kind', equals: 'b' } },
    ] };
    expect(prepareForm(def, { kind: 'a', why: 'secret' })).toEqual({ values: { kind: 'a' }, errors: [] });
    expect(validateForm(def, { kind: 'b' })).toEqual([{ path: 'why', code: 'required' }]);
  });

  it('checks definitions made in the form builder', () => {
    const L = { fa: 'x', en: 'x', fr: 'x' };
    const def: FormDefinition = { schemaVersion: 1, fields: [
      { key: 'Bad key', type: 'text', label: L },
      { key: 's', type: 'select', label: L },
      { key: 't', type: 'table', label: L },
      { key: 'c', type: 'text', label: L, visibleIf: { field: 'nowhere', equals: 'x' } },
      { key: 'c', type: 'text', label: { fa: '', en: '', fr: '' } },
    ] };
    expect(checkFormDefinition(def)).toEqual(['Bad key: key', 's: options', 't: columns', 'c: condition', 'c: duplicate', 'c: label']);
  });

  it('refuses builder definitions whose references point at the wrong kind of field', () => {
    const L = { fa: 'x', en: 'x', fr: 'x' };
    const def: FormDefinition = { schemaVersion: 1, fields: [
      { key: 'kind', type: 'text', label: L },
      { key: 'other', type: 'text', label: L, visibleIf: { field: 'kind', equals: 'x' } },
      { key: 'days', type: 'number', label: L, computeDays: { from: 'kind', to: 'kind' } },
      { key: 'rows', type: 'table', label: L, sumOf: ['what'], actionPlan: { what: 'what', due: 'who' }, columns: [
        { key: 'what', type: 'text', label: L }, { key: 'who', type: 'person', label: L }, { key: 'inner', type: 'table', label: L, columns: [{ key: 'x', type: 'text', label: L }] },
      ] },
      { key: 'opt', type: 'select', label: L, options: [{ value: 'A b', label: L }] },
    ] };
    expect(checkFormDefinition(def)).toEqual(['other: condition', 'days: compute', 'rows.inner: nested', 'rows: sum', 'rows: action-plan', 'opt: option-values']);
    expect(checkFormDefinition({ schemaVersion: 1, fields: [{ key: 'h', type: 'section', label: L }] })).toEqual(['definition: empty']);
  });

  it('turns the decisions of the minutes into action items, with the status of each row', () => {
    const t = formTemplate('minutes')!;
    const rows = actionRows(t.definition, { subj: 'Weekly', date: '2026-02-01', act: [
      { what: 'Send the drawings', who: 'Ali', due: '2026-02-10' }, { what: '  ', who: 'x' }, { what: 'Order steel', st: 'done' }, { what: 'Drop it', st: 'cancelled', due: 'soon' },
    ] });
    expect(rows).toEqual([
      { field: 'act', row: 0, what: 'Send the drawings', who: 'Ali', due: '2026-02-10', status: 'open' },
      { field: 'act', row: 2, what: 'Order steel', who: null, due: null, status: 'done' },
      { field: 'act', row: 3, what: 'Drop it', who: null, due: null, status: 'cancelled' },
    ]);
    expect(actionRows(formTemplate('leave')!.definition, { p: 'x' })).toEqual([]);
  });
});
