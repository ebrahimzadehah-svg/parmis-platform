/* ADR-043: the modules with a data domain of their own that the enterprise amendment adds to the catalogue. All are
   'planned' (no code): the owner sees them in the console, no customer workspace shows them, and no public offer naming
   them can be sold (catalogue honesty, ADR-029). Additive only. */
import type { Migration } from 'kysely';

const n = (en: string, fr: string, fa: string) => JSON.stringify({ en, fr, fa });
const MODULES: [string, string, string, number][] = [
  ['portfolio', 'enterprise', n('Advanced Portfolio Management', 'Gestion avancée de portefeuille', 'مدیریت پیشرفته‌ی پورتفولیو'), 15],
  ['document-control', 'engineering', n('Document Control', 'Gestion documentaire', 'کنترل مدارک'), 125],
  ['power-generation', 'energy', n('Power Generation Management', 'Gestion de la production d’électricité', 'مدیریت تولید و فروش برق'), 165],
  ['trade', 'commercial', n('International Trade Management', 'Gestion du commerce international', 'مدیریت بازرگانی بین‌المللی'), 75],
  ['retail', 'commercial', n('Retail, POS and E-commerce', 'Commerce de détail, caisse et e-commerce', 'خرده‌فروشی، صندوق و فروشگاه اینترنتی'), 76],
];

export const platformEnterpriseCatalogue: Migration = {
  async up(db) {
    for (const [key, family, name, sort] of MODULES) {
      await db.insertInto('plat_modules').values({ key, kind: 'business', availability: 'planned', sold: true, family_key: family, name_i18n: name, sort })
        .onDuplicateKeyUpdate({ key }).execute();
    }
  },
  async down() {},
};
