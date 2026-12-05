import { describe, expect, it } from 'vitest';
import { bookConsistent, bookStandardOf, statutoryApplies, statutoryOutputs } from '../src';

/* FIN-LOC-01 / ADR-079: rules follow the legal entity's country; the language never decides. */
describe('country packs', () => {
  it('each country with a pack has its book standard; a country without one is not yet supported, never another country\'s', () => {
    expect(bookStandardOf('IR')).toBe('ir');
    expect(bookStandardOf('fr')).toBe('fr');
    expect(bookStandardOf('DE')).toBeNull();
    expect(bookStandardOf(null)).toBeNull();
  });
  it('the Iranian declaration applies only to an Iranian entity with Iranian books', () => {
    expect(statutoryApplies('IR', 'ir', 'ir-tax-return')).toBe(true);
    expect(statutoryApplies('FR', 'fr', 'ir-tax-return')).toBe(false);
    expect(statutoryApplies('FR', 'ir', 'ir-tax-return')).toBe(false); /* French entity with Iranian books: inconsistent */
    expect(statutoryApplies('IR', 'fr', 'ir-tax-return')).toBe(false); /* Iranian entity with French books: inconsistent */
    expect(statutoryOutputs('DE', 'fr')).toEqual([]);
  });
  it('a book is consistent only with its country\'s standard', () => {
    expect(bookConsistent('IR', 'ir')).toBe(true);
    expect(bookConsistent('IR', 'fr')).toBe(false);
    expect(bookConsistent('DE', 'fr')).toBe(false);
  });
});
