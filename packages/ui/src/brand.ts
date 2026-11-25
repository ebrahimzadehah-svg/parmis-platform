/* Brand configuration (Master Prompt §6: the product must be renamable without wide code changes; TD-17).
   "Parmis" is only the working name. A deployment or a white-label customer supplies its own Brand. */
import type { Direction } from './tokens';

export interface Brand {
  productName: { fa: string; en: string };
  /** One or two letters shown in the logo mark until a real logo exists. */
  mark: string;
  /** URL of a logo image (optional); when absent the mark is drawn from `mark` and the primary colour. */
  logoUrl?: string;
  direction: Direction['id'];
}

export const DEFAULT_BRAND: Brand = {
  productName: { fa: 'پارمیس', en: 'Parmis' },
  mark: 'P',
  direction: 'steel',
};
