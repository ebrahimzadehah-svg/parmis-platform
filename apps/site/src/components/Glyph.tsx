import {
  BookUser, Building2, ChartColumn, ChartGantt, ClipboardList, Cog, DraftingCompass, FilePen, Handshake, Landmark, Languages, Layers, Lock, Mail,
  ShieldCheck, ShoppingCart, Workflow, type LucideIcon,
} from 'lucide-react';

/* Website icon set: the application's module icons (DESIGN.md §3.3) with two industry-neutral replacements
   (audit V7): HSEQ = ShieldCheck instead of HardHat, Equipment = Cog instead of Forklift. Static, no client JS. */
const ICONS: Record<string, LucideIcon> = {
  finance: Landmark, hr: BookUser, 'company-management': Building2, 'project-controls': ChartGantt, site: ClipboardList,
  engineering: DraftingCompass, procurement: ShoppingCart, contracts: FilePen, subcontracts: Handshake, equipment: Cog,
  'hse-quality': ShieldCheck, correspondence: Mail, workflow: Workflow, reporting: ChartColumn, core: Layers, security: Lock, languages: Languages,
};

export function Glyph({ slug, className = 'size-4' }: { slug: string; className?: string }) {
  const I = ICONS[slug] ?? Layers;
  return <I className={className} aria-hidden="true" />;
}
