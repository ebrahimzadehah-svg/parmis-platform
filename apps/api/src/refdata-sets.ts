/* The reference datasets PAX offers in its library (E-2l): who publishes each, where its file comes from, and how its
   tables are read (@pax/domain refdata). Only this description is in PAX's code: the data is imported on the server
   from the publisher's own file (tools/deploy/api-staging.sh refdata), never kept in the repository. */
import { CFIHOS_TABLES, type RefTableSpec } from '@pax/domain';
import type { LibraryMeta } from '@pax/shared';

export interface RefDataSet {
  key: string; dataset: string; edition: string; publisher: string; sourceUrl: string; sourceFile: string; permission: string; specs: readonly RefTableSpec[];
  title: { fa: string; en: string; fr: string }; summary: { fa: string; en: string; fr: string }; tags: string[]; industries: string[]; countries: string[]; meta: LibraryMeta;
}

export const REF_DATA_SETS: readonly RefDataSet[] = [
  {
    key: 'ref.cfihos-rdl', dataset: 'cfihos-rdl', edition: '2.0 (core)', publisher: 'IOGP — JIP36 CFIHOS',
    sourceUrl: 'https://www.jip36-cfihos.org/cfihos-standards/', sourceFile: 'CORE-CFIHOS-CSV-v2.0.zip',
    /* the owner's statement, 1405/09/17 (2026-12-08): IOGP's permission obtained for PAX to offer the RDL in its library */
    permission: 'Permission of IOGP obtained by the PAX owner (recorded 2026-12-08); source and copyright: IOGP, JIP36 CFIHOS.',
    specs: CFIHOS_TABLES,
    title: { fa: 'کتابخانه‌ی داده‌ی مرجع CFIHOS (نسخه‌ی ۲.۰، هسته)', en: 'CFIHOS reference data library (v2.0, core)', fr: 'Bibliothèque de données de référence CFIHOS (v2.0, cœur)' },
    summary: {
      fa: 'کلاس‌های تگ و تجهیز، نوع‌های مدرک، رشته‌ها، ویژگی‌ها، واحدها و مدارک لازم برای هر کلاس؛ ماژول مهندسی از آن برای کلاس تگ‌ها و کلاس مدارک تحویل استفاده می‌کند. منبع: IOGP، JIP36.',
      en: 'Tag and equipment classes, document types, disciplines, properties, units and the documents each class requires; engineering uses it for tag classes and the handover document classes. Source: IOGP, JIP36.',
      fr: 'Classes de repères et d’équipements, types de documents, disciplines, propriétés, unités et documents requis par classe ; l’ingénierie s’en sert pour les classes de repères et de documents de remise. Source : IOGP, JIP36.',
    },
    tags: ['cfihos', 'handover', 'tags', 'reference-data'], industries: ['oil-gas', 'petrochemical', 'power', 'epc'], countries: ['INTL'],
    meta: { references: [{ standard: 'CFIHOS', edition: '2.0', clause: null }], jurisdictions: ['INTL'], industries: ['oil-gas', 'petrochemical', 'power', 'epc'], languages: ['en'], dependencies: { modules: ['engineering'], items: [] } },
  },
];
