/* Safety as one module (ADR-085): the company's safety overview, its lessons and alerts, and the validation of its
   indicators and rules under one side menu (ADR-082, one menu, never two); the tab bar the three pages shared is gone.
   A place's registers (incidents, observations, actions) stay in the place, where the work is done. */
import { ShieldCheck } from 'lucide-react';
import { href, navigate, useRoute } from '@/lib/router';
import { useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { ModuleNav, ModuleNavItem } from '@/shell/shell';

export function useHseNav(): ModuleNav | undefined {
  const { t } = useT();
  const { ready, can } = useReady();
  const route = useRoute();
  if (!ready.access.modules.includes('hse-quality') || !can('hse-quality.record.view')) return undefined;
  const [, second] = route.segments;
  const page = second === 'lessons' ? 'lessons' : second === 'validation' ? 'validation' : second === undefined ? 'home' : null;
  const item = (key: string, label: string, path: string): ModuleNavItem => ({ key, label, active: page === key, hash: href(path), onClick: () => navigate(path) });
  return {
    label: t.hseNav.sections, title: t.hseNav.title, icon: ShieldCheck, home: item('home', t.hse.overview.title, '/hse'),
    groups: [
      { key: 'learn', label: t.hseNav.groups.learn, items: [item('lessons', t.hse.lessons.title, '/hse/lessons')] },
      { key: 'assurance', label: t.hseNav.groups.assurance, items: [item('validation', t.hse.validation.title, '/hse/validation')] },
    ],
  };
}
