/* Content model of the public website (docs/website/WEBSITE_ARCHITECTURE.md §3). Every visible string exists in
   the three site languages; French is a full translation, not a fallback. */
export const LANGS = ['fa', 'en', 'fr'] as const;
export type Lang = (typeof LANGS)[number];
/** A string in every site language. */
export type T = Record<Lang, string>;

export type Status = 'available' | 'early-access' | 'in-development' | 'coming-soon' | 'planned';
export type GroupId = 'enterprise' | 'delivery' | 'operations' | 'industrial' | 'governance';
export type Scope = 'project' | 'hybrid' | 'company';

/** Module page body (one file per module in src/content/module-pages/). Integrations and related modules are
    derived from the shared graph (catalog.ts), so they are not repeated here. */
export interface ModulePage {
  slug: string;
  hero: { title: T; lead: T };
  /** roles that use it, industry-neutral (audit P5) */
  who: T;
  /** what happens when this module is used alone, without other modules (audit M5) */
  standalone: T;
  values: { title: T; text: T }[];
  /* the sections below may be left out by the shorter pages of planned modules (ADR-043); features then come from the
     product map (packages/shared capabilities.ts) */
  challenges?: { pain: T; answer: T }[];
  features?: { title: T; text?: T }[];
  workflows?: { title: T; steps: T[] }[];
  reports?: T[];
  uses: { industry: T; text: T; with: string[] }[];
  security?: { title: T; text: T }[];
  faq: { q: T; a: T }[];
}

/** Content blocks of the generic pages (src/content/pages.ts), rendered by src/components/Blocks.astro. */
export type Block =
  | { kind: 'cards'; id?: string; title?: T; lead?: T; cols?: 2 | 3 | 4; items: { title: T; text: T; status?: Status; icon?: string }[] }
  | { kind: 'rows'; id?: string; title?: T; lead?: T; items: { title: T; text: T; status?: Status }[] }
  | { kind: 'steps'; id?: string; title?: T; lead?: T; items: { title: T; text: T }[] }
  | { kind: 'table'; id?: string; title?: T; lead?: T; head: T[]; rows: T[][] }
  | { kind: 'faq'; id?: string; title?: T; items: { q: T; a: T }[] }
  | { kind: 'prose'; id?: string; title?: T; paragraphs: T[] }
  | { kind: 'note'; text: T }
  /* components with their own data */
  | { kind: 'ecosystem'; title?: T; lead?: T }
  | { kind: 'flows'; title?: T; lead?: T; events?: boolean }
  | { kind: 'status'; title?: T; lead?: T }
  | { kind: 'plans'; title?: T; lead?: T }
  | { kind: 'industries'; title?: T; lead?: T }
  | { kind: 'modules'; title?: T; lead?: T }
  | { kind: 'form'; form: 'demo' | 'early-access' | 'contact' }
  | { kind: 'cta' };

export interface GenericPage {
  slug: string;
  /** footer / navigation group */
  group: 'product' | 'company' | 'resources' | 'legal';
  title: T;
  /** meta description, 120–160 characters per language */
  description: T;
  eyebrow?: T;
  lead: T;
  blocks: Block[];
}

export interface Plan {
  id: string;
  name: T;
  for: T;
  includes: T[];
  note?: T;
  highlight?: boolean;
}
