/* Website build configuration (docs/website/SEO_STRATEGY.md, DEPLOYMENT_PLAN.md).
   One switch decides the environment, read from the build environment:
     PAX_SITE_ENV=production  → canonical/OG on https://pax-parmis.fr, indexable, sitemap.xml and an open robots.txt
     (default: staging)       → canonical on https://staging.pax-parmis.fr, noindex, robots.txt disallows all, no sitemap
   PAX_PREVIEW_CONCEPTS=1 additionally builds the two archived design concepts under /preview/ (default off). */
const env: Record<string, string | undefined> =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

export const STAGE: 'staging' | 'production' = env.PAX_SITE_ENV === 'production' ? 'production' : 'staging';

export const ORIGINS = { staging: 'https://staging.pax-parmis.fr', production: 'https://pax-parmis.fr' } as const;

export const SITE_CONFIG = {
  stage: STAGE,
  /** search-engine indexing: only on the production build */
  indexable: STAGE === 'production',
  /** absolute origin used for canonical, hreflang, Open Graph and the sitemap */
  origin: ORIGINS[STAGE],
  /** build the archived design concepts under /preview/ */
  previewConcepts: env.PAX_PREVIEW_CONCEPTS === '1',
} as const;
