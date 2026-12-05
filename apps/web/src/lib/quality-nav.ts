/* Quality as one module (ADR-085): the company's overview, the template library and the company's audits under one
   side menu (ADR-082); the switch the home page had between templates and audits becomes the menu. A place's register
   (works, inspections, NCRs, punch) stays in the place, where the work is done. */
import { BadgeCheck } from 'lucide-react';
import { href, navigate, useRoute } from '@/lib/router';
import { useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { ModuleNav, ModuleNavItem } from '@/shell/shell';

export type QualityView = 'home' | 'templates' | 'audits';
export const qualityViewOf = (v: string | null): QualityView => (v === 'templates' || v === 'audits' ? v : 'home');

export function useQualityNav(): ModuleNav | undefined {
  const { t } = useT();
  const { ready, can } = useReady();
  const route = useRoute();
  if (!ready.access.modules.includes('quality') || !can('quality.record.view')) return undefined;
  const view = route.segments.length === 1 ? qualityViewOf(route.query.get('view')) : null;
  const item = (key: QualityView, label: string): ModuleNavItem => {
    const q = key === 'home' ? undefined : { view: key };
    return { key, label, active: view === key, hash: href('/quality', q), onClick: () => navigate('/quality', q) };
  };
  return {
    label: t.qualityNav.sections, title: t.qualityNav.title, icon: BadgeCheck, home: item('home', t.qualityNav.overview),
    groups: [
      { key: 'library', label: t.qualityNav.groups.library, items: [item('templates', t.quality.templates)] },
      { key: 'audit', label: t.qualityNav.groups.audit, items: [item('audits', t.quality.companyAudits)] },
    ],
  };
}
