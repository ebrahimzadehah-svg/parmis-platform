/* Fictional project used by the spike endpoints (same network as golden scenario 03 A_basic). */
import type { Project } from '@parmis/domain';
const T = (id: string, lvl: number, name: string, o: object = {}) => Object.assign({ id, lvl, name, ms: false, d: 5, pr: [], it: '', pct: 0, as: null, af: null }, o);
const pr = (id: string) => ({ id, t: 'FS', lag: 0 });
export const demoProject = (): Project & Record<string, unknown> => ({
  info: { start: '2026-01-03', cal: 'all', holidays: [], cpmV: 2 }, fin: { margin: 15 }, items: [], baseline: null, cals: [],
  tasks: [T('S', 1, 'Project'), T('M0', 2, 'Start', { ms: true }), T('A', 2, 'Design', { d: 10, pr: [pr('M0')] }), T('B', 2, 'Procure', { d: 20, pr: [pr('A')] }),
    T('C', 2, 'Site prep', { d: 7, pr: [pr('M0')] }), T('D', 2, 'Install', { d: 12, pr: [pr('B'), pr('C')] }), T('E', 2, 'Docs', { d: 3, pr: [pr('A')] }),
    T('M1', 2, 'Handover', { ms: true, pr: [pr('D'), pr('E')] })],
});
