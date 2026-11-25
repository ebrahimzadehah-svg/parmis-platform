/* Brand configuration (Master Prompt §6: the product must be renamable without wide code changes; TD-17).
   Product name: Pax (owner, 1405/09/05, ADR-014). A deployment or a white-label customer supplies its own Brand. */
import type { LogoConcept } from './Logo';
import type { Direction, FontEn, FontFa } from './tokens';

export interface Brand {
  productName: { fa: string; en: string };
  /** Category line under the name (DESIGN.md §2). */
  descriptor: { fa: string; en: string; fr: string };
  /** Slogan (DESIGN.md §2). */
  slogan: { fa: string; en: string; fr: string };
  /** One or two letters shown in the logo mark until a real logo exists. */
  mark: string;
  /** URL of a logo image (optional); when absent the mark is drawn from `mark` and the primary colour. */
  logoUrl?: string;
  /** Drawn logo used when there is no logo file (Pax wordmark). */
  logo: LogoConcept;
  direction: Direction['id'];
  fontFa: FontFa;
  fontEn: FontEn;
}

export const DEFAULT_BRAND: Brand = {
  productName: { fa: 'PAX', en: 'PAX' },
  descriptor: { fa: 'پلتفرم یکپارچه‌ی مدیریت سازمانی', en: 'Unified Enterprise Management Platform', fr: 'Plateforme unifiée de gestion d’entreprise' },
  slogan: { fa: 'از راهبرد تا اجرا.', en: 'From Strategy to Execution.', fr: 'De la stratégie à l’exécution.' },
  mark: 'P',
  logo: 'pax',
  direction: 'pax',
  fontFa: 'vazirmatn',
  fontEn: 'inter',
};
