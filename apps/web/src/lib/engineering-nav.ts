/* Engineering and document control as one module (ADR-089, ADR-082): the overview, the document register, the
   transmittals, the comment sheet and the drawings for construction under one side menu. The project chosen stays in the
   address (?project=), so every item of the menu keeps it. A document or a transmittal opens in its own page. */
import { FileText } from 'lucide-react';
import { href, navigate, useRoute } from '@/lib/router';
import { useT } from '@/lib/i18n';
import { useReady } from '@/lib/session';
import type { ModuleNav, ModuleNavItem } from '@/shell/shell';

export type EngView = 'home' | 'register' | 'transmittals' | 'comments' | 'construction' | 'settings' | 'packages' | 'incoming' | 'queries' | 'handover' | 'distribution' | 'tags';
const VIEWS: readonly EngView[] = ['home', 'register', 'transmittals', 'comments', 'construction', 'settings', 'packages', 'incoming', 'queries', 'handover', 'distribution', 'tags'];
export const engViewOf = (v: string | null): EngView => (VIEWS as readonly string[]).includes(v ?? '') ? (v as EngView) : 'home';

export function useEngineeringNav(projectId: string | null, active: EngView | null): ModuleNav | undefined {
  const { t } = useT();
  const { ready, can } = useReady();
  useRoute();
  if (!ready.access.modules.includes('engineering') || !can('engineering.document.view')) return undefined;
  const E = t.eng;
  const item = (key: EngView, label: string): ModuleNavItem => {
    const q = { project: projectId ?? undefined, view: key === 'home' ? undefined : key };
    return { key, label, active: active === key, hash: href('/eng', q), onClick: () => navigate('/eng', q) };
  };
  return {
    label: E.sections, title: t.moduleNames.engineering, icon: FileText, home: item('home', E.nav.overview),
    groups: [
      { key: 'documents', label: E.nav.groups.documents, items: [item('register', E.nav.register), item('comments', E.nav.comments), item('tags', E.tg.nav)] },
      { key: 'exchange', label: E.nav.groups.exchange, items: [item('transmittals', E.nav.transmittals), item('incoming', E.nav.incoming), item('queries', E.nav.queries), item('distribution', E.dist.nav),
        /* E-2f: my own copies, across projects */
        { key: 'copies', label: E.dist.mine, active: false, hash: href('/eng/copies'), onClick: () => navigate('/eng/copies') }] },
      /* E-2a: what vendors owe and send */
      { key: 'vendors', label: E.nav.groups.vendors, items: [item('packages', E.nav.packages)] },
      { key: 'use', label: E.nav.groups.use, items: [item('construction', E.nav.construction), item('handover', E.nav.handover), ...(can('engineering.document.manage') ? [item('settings', E.nav.settings)] : [])] },
    ],
  };
}
