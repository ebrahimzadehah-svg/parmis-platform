/* Single switch for search-engine indexing (SITEMAP §1): staging = false → every page gets
   <meta name="robots" content="noindex, nofollow"> and robots.txt disallows all. Production: set true
   and add sitemap.xml / a permissive robots.txt. */
export const SITE_CONFIG = {
  indexable: false,
  /** Placeholder until the application (app.) exists. */
  appUrl: '#',
} as const;
