/* Country packs (ADR-079, FIN-LOC-01): the rules of a legal entity follow its country, never the language. Which book
   standard a country's books use, and which statutory outputs apply to a legal entity, are decided here once and used
   by the menu, the services and the exports alike. A country without a pack is "not yet", never another country's. */
export type BookStandard = 'ir' | 'fr';
export type StatutoryOutput = 'ir-tax-return';

const STANDARD_OF_COUNTRY: Record<string, BookStandard> = { IR: 'ir', FR: 'fr' };
const OUTPUTS_OF_COUNTRY: Record<string, StatutoryOutput[]> = { IR: ['ir-tax-return'], FR: [] };

/** the book standard a country's legal entities use; null when PAX has no pack for that country yet */
export const bookStandardOf = (country: string | null | undefined): BookStandard | null => (country ? STANDARD_OF_COUNTRY[country.toUpperCase()] ?? null : null);

/** whether a legal entity's books match its country's pack (an inconsistent book is shown a configuration warning) */
export const bookConsistent = (country: string | null | undefined, standard: BookStandard): boolean => bookStandardOf(country) === standard;

/** the statutory outputs that apply to a legal entity: those of its country, and only when its books are that country's */
export function statutoryOutputs(country: string | null | undefined, standard: BookStandard | null | undefined): StatutoryOutput[] {
  if (!country || !standard || !bookConsistent(country, standard)) return [];
  return OUTPUTS_OF_COUNTRY[country.toUpperCase()] ?? [];
}
export const statutoryApplies = (country: string | null | undefined, standard: BookStandard | null | undefined, output: StatutoryOutput) => statutoryOutputs(country, standard).includes(output);
