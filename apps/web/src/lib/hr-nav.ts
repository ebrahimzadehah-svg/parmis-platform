/* The HR module as one module (ADR-084; the visual audit of 1405/09/14: "the HR module page is empty while its parts are
   scattered in the main menu"): employees, time and attendance, leave, under one side menu (ADR-082, one menu, never
   two), each entry only for the rights that open it. Choosing who is shown (mine, my team, everyone) stays a filter on
   the page; the menu chooses the page. */
import { Users } from 'lucide-react';
import { href, navigate, useRoute } from '@/lib/router';
import { useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { ModuleNav, ModuleNavItem } from '@/shell/shell';

export type HrPage = 'home' | 'employees' | 'org-chart' | 'positions' | 'assignments' | 'month' | 'entry' | 'exceptions' | 'months' | 'shifts' | 'allocation' | 'clock' | 'leave' | 'balances' | 'pay-runs' | 'pay-decrees' | 'pay-settlements' | 'pay-rules' | 'pay-mine' | 'pay-access';

/** which HR page the address shows */
export function hrPageOf(segments: string[], view: string | null): HrPage | null {
  const [first] = segments;
  if (first === 'hr') return 'home';
  if (first === 'employees') return 'employees';
  /* F-078 */
  if (first === 'organization') return segments[1] === 'positions' ? 'positions' : segments[1] === 'assignments' ? 'assignments' : 'org-chart';
  if (first === 'leave') return view === 'balances' ? 'balances' : 'leave';
  /* ADR-097: payroll */
  if (first === 'payroll') { const s = segments[1]; return s === 'decrees' ? 'pay-decrees' : s === 'settlements' ? 'pay-settlements' : s === 'rules' ? 'pay-rules' : s === 'mine' ? 'pay-mine' : s === 'access' ? 'pay-access' : 'pay-runs'; }
  if (first === 'attendance') return view === 'entry' || view === 'exceptions' || view === 'months' || view === 'shifts' || view === 'allocation' || view === 'clock' ? view : 'month';
  return null;
}

export function useHrNav(): ModuleNav | undefined {
  const { t } = useT();
  const { ready, can } = useReady();
  const route = useRoute();
  if (!ready.access.modules.includes('hr')) return undefined;
  const page = hrPageOf(route.segments, route.query.get('view'));
  const A = t.attendance;
  const item = (key: HrPage, label: string, path: string, query?: Record<string, string>): ModuleNavItem => ({
    key, label, active: page === key, hash: href(path, query), onClick: () => navigate(path, query),
  });
  const manage = can('hr.attendance.manage'); const view = can('hr.attendance.view');
  const payroll = can('hr.payroll.prepare') || can('hr.payroll.approve') || can('hr.payroll.view-salaries');
  const groups = [
    { key: 'people', label: t.hr.groups.people, items: [...(can('staff.employee.view') ? [item('employees', t.employees.title, '/employees')] : []),
      ...(can('staff.position.view') ? [item('org-chart', t.organization.tabs.chart, '/organization'), item('positions', t.organization.tabs.positions, '/organization/positions'), item('assignments', t.organization.tabs.assignments, '/organization/assignments')] : [])] },
    { key: 'time', label: t.hr.groups.time, items: [
      item('month', t.hr.month, '/attendance'),
      ...(manage ? [item('entry', A.entry, '/attendance', { view: 'entry' })] : []),
      item('exceptions', A.exceptions.tab, '/attendance', { view: 'exceptions' }),
      item('months', t.hr.approval, '/attendance', { view: 'months' }),
      ...(manage ? [item('shifts', A.shifts.tab, '/attendance', { view: 'shifts' })] : []),
      ...(view ? [item('allocation', A.shifts.allocationTab, '/attendance', { view: 'allocation' })] : []),
      ...(can('hr.clock.import') ? [item('clock', A.clock.tab, '/attendance', { view: 'clock' })] : []),
    ] },
    /* ADR-097: payroll for whoever holds a payroll right; one's own payslips for everyone */
    { key: 'payroll', label: t.hr.groups.payroll, items: [
      ...(payroll ? [item('pay-runs', t.payroll.nav.runs, '/payroll'), item('pay-decrees', t.payroll.nav.decrees, '/payroll/decrees'), item('pay-settlements', t.payroll.nav.settlements, '/payroll/settlements')] : []),
      ...(can('hr.payroll.view-salaries') || can('hr.payroll.rules') || payroll ? [item('pay-rules', t.payroll.nav.rules, '/payroll/rules')] : []),
      item('pay-mine', t.payroll.nav.mine, '/payroll/mine'),
      ...(can('hr.payroll.view-salaries') ? [item('pay-access', t.payroll.nav.access, '/payroll/access')] : []),
    ] },
    { key: 'leave', label: t.hr.groups.leave, items: [
      item('leave', t.leave.title, '/leave'),
      ...(can('staff.leave.view') ? [item('balances', t.leave.balances, '/leave', { view: 'balances' })] : []),
    ] },
  ].filter((g) => g.items.length > 0);
  return { label: t.hr.sections, title: t.hr.title, icon: Users, home: item('home', t.hr.home.title, '/hr'), groups };
}
