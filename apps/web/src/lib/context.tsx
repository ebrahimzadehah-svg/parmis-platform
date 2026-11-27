/* Operational contexts besides projects (ADR-043): operational units (site, factory, power plant, warehouse, branch…)
   and portfolios. Loaded only with the permission to see them; the API filters by scope. A company without units or
   portfolios never sees these words in its menus. */
import { Boxes, Building2, Factory, Flame, Store, Truck, Warehouse, Zap, type LucideIcon } from 'lucide-react';
import { OPERATIONAL_UNIT_TYPES, PORTFOLIO_TYPES, type L3 } from '@pax/shared';
import { api } from './api';
import { useResource } from './data';
import { useRoute } from './router';
import { useReady } from './session';

export interface OperationalUnit {
  id: string; code: string; name: string; type: string; legalEntityId: string; orgUnitId: string | null; parentId: string | null;
  lifecycleStage: string; status: string; country: string | null; timezone: string | null; address: string | null; description: string | null; version: number; projects?: number;
}
export interface Portfolio { id: string; code: string; name: string; type: string; legalEntityId: string | null; managerUserId: string | null; description: string | null; status: string; members: number; version: number }

export function useUnits() {
  const { can, ready } = useReady();
  return useResource((signal) => (can('company-core.operational-unit.view')
    ? api<{ items: OperationalUnit[]; canCreate: boolean }>('GET', '/company-core/operational-units', { signal, quiet: true }).catch(() => ({ items: [] as OperationalUnit[], canCreate: false }))
    : Promise.resolve({ items: [] as OperationalUnit[], canCreate: false })), [ready.company.tenantId], ['units', 'structure']);
}

export function usePortfolios() {
  const { can, ready } = useReady();
  return useResource((signal) => (can('company-core.portfolio.view')
    ? api<{ items: Portfolio[]; canCreate: boolean }>('GET', '/company-core/portfolios', { signal, quiet: true }).catch(() => ({ items: [] as Portfolio[], canCreate: false }))
    : Promise.resolve({ items: [] as Portfolio[], canCreate: false })), [ready.company.tenantId], ['portfolios']);
}

/* #/u/<id> (operational unit) and #/portfolios/<id> */
export function useCurrentContext(): { kind: 'project' | 'unit' | 'portfolio'; id: string } | null {
  const r = useRoute();
  const [a, b] = r.segments;
  if (a === 'p' && b) return { kind: 'project', id: b };
  if (a === 'u' && b) return { kind: 'unit', id: b };
  if (a === 'portfolios' && b) return { kind: 'portfolio', id: b };
  return null;
}

const ICONS: Record<string, LucideIcon> = {
  factory: Factory, 'production-line': Factory, 'process-plant': Flame, refinery: Flame, 'power-plant': Zap, warehouse: Warehouse,
  'distribution-center': Truck, branch: Building2, store: Store, office: Building2,
};
export const unitIcon = (type: string): LucideIcon => ICONS[type] ?? Boxes;
export const l3 = (x: L3 | undefined, lang: string) => (x ? (x as Record<string, string>)[lang] ?? x.en : '');
export const unitTypeName = (type: string, lang: string) => l3((OPERATIONAL_UNIT_TYPES as Record<string, L3>)[type], lang) || type;
export const portfolioTypeName = (type: string, lang: string) => l3((PORTFOLIO_TYPES as Record<string, L3>)[type], lang) || type;
