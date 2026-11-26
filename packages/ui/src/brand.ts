/* Brand configuration (Master Prompt §6: the product must be renamable without wide code changes; TD-17).
   Product name PAX (ADR-014); descriptor and slogan per DESIGN.md §2. A white-label deployment supplies its own Brand.
   Visual tokens live in tokens.ts / styles.css; the logo geometry and colours in Logo.tsx. */

export interface Brand {
  productName: { fa: string; en: string };
  /** Category line under the name. */
  descriptor: { fa: string; en: string; fr: string };
  slogan: { fa: string; en: string; fr: string };
  /** Letter of the monogram used below the wordmark's minimum size. */
  mark: string;
  /** URL of a customer logo image (white label); when absent the PAX wordmark is drawn. */
  logoUrl?: string;
}

export const DEFAULT_BRAND: Brand = {
  productName: { fa: 'PAX', en: 'PAX' },
  descriptor: { fa: 'پلتفرم یکپارچه‌ی مدیریت سازمانی', en: 'Unified Enterprise Management Platform', fr: 'Plateforme unifiée de gestion d’entreprise' },
  slogan: { fa: 'از راهبرد تا اجرا.', en: 'From Strategy to Execution.', fr: 'De la stratégie à l’exécution.' },
  mark: 'P',
};
