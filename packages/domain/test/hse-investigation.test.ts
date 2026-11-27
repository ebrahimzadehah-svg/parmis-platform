import { describe, expect, it } from 'vitest';
import { causeTree, checkExtension, checkWorkspace, dueOf, emptyWorkspace, extensionNeedsApproval, fishbone, investigationBlocks, needsFormalInvestigation, validatedRootCauses, weakControlsOnly, whyChain, type Cause, type InvestigationWorkspace } from '../src';

const c = (x: Partial<Cause> & { id: string }): Cause => ({ level: 'contributing', category: 'equipment', text: 'x', status: 'hypothesis', evidenceIds: [], ...x });
const ws = (x: Partial<InvestigationWorkspace>): InvestigationWorkspace => ({ ...emptyWorkspace(), ...x });

describe('investigation workspace', () => {
  it('only a root cause validated by a person counts; hypotheses never do', () => {
    expect(validatedRootCauses(ws({ causes: [c({ id: 'a', level: 'root' })] }))).toEqual([]);
    expect(investigationBlocks(ws({ causes: [c({ id: 'a', level: 'root' })] }), false)).toEqual(['root-cause']);
    expect(investigationBlocks(ws({ causes: [c({ id: 'a', level: 'root', status: 'validated' })] }), false)).toEqual([]);
  });
  it('a formal investigation also needs terms of reference, a team of two and a submitted report', () => {
    expect(investigationBlocks(ws({ causes: [c({ id: 'a', level: 'root', status: 'validated' })] }), true)).toEqual(['terms-of-reference', 'team', 'report']);
  });
  it('links must point to evidence and causes that exist; the cause tree has no loop', () => {
    const codes = checkWorkspace(ws({ causes: [c({ id: 'a', parentId: 'b', evidenceIds: ['e9'] }), c({ id: 'b', parentId: 'a' })] })).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['unknown-evidence', 'cycle']));
  });
  it('the same causes read as a tree, a fishbone and a five-whys chain', () => {
    const causes = [c({ id: 'top', level: 'direct', category: 'people' }), c({ id: 'w2', parentId: 'top', category: 'procedure' }), c({ id: 'w3', parentId: 'w2', level: 'root', category: 'management', status: 'validated' }), c({ id: 'x', parentId: 'top', status: 'rejected' })];
    expect(causeTree(causes)[0]!.children.length).toBe(2);
    expect(fishbone(causes).management.map((x) => x.id)).toEqual(['w3']);
    expect(fishbone(causes).equipment).toEqual([]);
    expect(whyChain(causes).map((x) => x.id)).toEqual(['top', 'w2', 'w3']);
  });
});

describe('corrective actions', () => {
  it('a high or critical action answered only by procedures or protective equipment is flagged', () => {
    expect(weakControlsOnly('critical', ['administrative', 'ppe'])).toBe(true);
    expect(weakControlsOnly('critical', ['engineering'])).toBe(false);
    expect(weakControlsOnly('low', ['ppe'])).toBe(false);
  });
  it('an extension moves the date forward with a reason, one at a time; high and critical need approval', () => {
    expect(checkExtension('2026-12-01', '2026-11-30', 'Supplier late', false)).toBe('order');
    expect(checkExtension('2026-12-01', '2026-12-15', 'late', false)).toBe('reason');
    expect(checkExtension('2026-12-01', '2026-12-15', 'Supplier late', true)).toBe('pending');
    expect(extensionNeedsApproval('high') && !extensionNeedsApproval('medium')).toBe(true);
  });
  it('the due date in force is the last approved extension', () => {
    expect(dueOf('2026-12-01', [{ id: '1', from: '2026-12-01', to: '2026-12-20', reason: 'r', by: 'u', at: 'x', status: 'approved' }, { id: '2', from: '2026-12-20', to: '2027-01-10', reason: 'r', by: 'u', at: 'x', status: 'pending' }])).toBe('2026-12-20');
  });
});

describe('formal investigation', () => {
  it('applies, with its control on, to categories 1 and 2 and high-potential events only', () => {
    expect(needsFormalInvestigation(true, false, 2)).toBe(true);
    expect(needsFormalInvestigation(true, true, 6)).toBe(true);
    expect(needsFormalInvestigation(true, false, 3)).toBe(false);
    expect(needsFormalInvestigation(false, true, 1)).toBe(false);
  });
});
