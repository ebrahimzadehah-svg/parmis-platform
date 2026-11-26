import {
  BookUser, Building, ChartGantt, ClipboardList, DraftingCompass, FilePen, Forklift, Handshake, HardHat, Landmark, Mail, ShoppingCart, type LucideIcon,
} from 'lucide-react';

/* One Lucide icon per module (same mapping as the application, DESIGN.md §3.3). Rendered statically: no client JS. */
const ICONS: Record<string, LucideIcon> = {
  'project-controls': ChartGantt, site: ClipboardList, engineering: DraftingCompass, 'hse-quality': HardHat, contracts: FilePen,
  subcontracts: Handshake, procurement: ShoppingCart, finance: Landmark, hr: BookUser, equipment: Forklift, correspondence: Mail,
  'company-management': Building,
};

export function ModuleGlyph({ slug, className = 'size-4' }: { slug: string; className?: string }) {
  const I = ICONS[slug] ?? Building;
  return <I className={className} aria-hidden="true" />;
}
