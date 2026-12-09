/* The reference datasets PAX offers in its library (E-2l): who publishes each, where its file comes from, and how its
   tables are read (@pax/domain refdata). Only this description is in PAX's code: the data is imported on the server
   from the publisher's own file (tools/deploy/api-staging.sh refdata), never kept in the repository. */
import { CFIHOS_TABLES, csvTables, dexpiTables, type RefTable } from '@pax/domain';
import type { LibraryMeta } from '@pax/shared';

export interface RefDataSet {
  key: string; dataset: string; edition: string; publisher: string; sourceUrl: string; sourceFile: string; permission: string;
  /* the files of the publisher's archive the dataset reads, and its own reader of their tables */
  want: (name: string) => boolean;
  read(files: readonly { name: string; bytes: Uint8Array }[]): RefTable[];
  title: { fa: string; en: string; fr: string }; summary: { fa: string; en: string; fr: string }; tags: string[]; industries: string[]; countries: string[]; meta: LibraryMeta;
}

export const REF_DATA_SETS: readonly RefDataSet[] = [
  {
    key: 'ref.cfihos-rdl', dataset: 'cfihos-rdl', edition: '2.0 (core)', publisher: 'IOGP — JIP36 CFIHOS',
    sourceUrl: 'https://www.jip36-cfihos.org/cfihos-standards/', sourceFile: 'CORE-CFIHOS-CSV-v2.0.zip',
    /* the owner's statement, 1405/09/17 (2026-12-08): IOGP's permission obtained for PAX to offer the RDL in its library */
    permission: 'Permission of IOGP obtained by the PAX owner (recorded 2026-12-08); source and copyright: IOGP, JIP36 CFIHOS.',
    want: (n) => /\.csv$/i.test(n),
    read: (files) => csvTables(CFIHOS_TABLES, files),
    title: { fa: 'کتابخانه‌ی داده‌ی مرجع CFIHOS (نسخه‌ی ۲.۰، هسته)', en: 'CFIHOS reference data library (v2.0, core)', fr: 'Bibliothèque de données de référence CFIHOS (v2.0, cœur)' },
    summary: {
      fa: 'کلاس‌های تگ و تجهیز، نوع‌های مدرک، رشته‌ها، ویژگی‌ها، واحدها و مدارک لازم برای هر کلاس؛ ماژول مهندسی از آن برای کلاس تگ‌ها و کلاس مدارک تحویل استفاده می‌کند. منبع: IOGP، JIP36.',
      en: 'Tag and equipment classes, document types, disciplines, properties, units and the documents each class requires; engineering uses it for tag classes and the handover document classes. Source: IOGP, JIP36.',
      fr: 'Classes de repères et d’équipements, types de documents, disciplines, propriétés, unités et documents requis par classe ; l’ingénierie s’en sert pour les classes de repères et de documents de remise. Source : IOGP, JIP36.',
    },
    tags: ['cfihos', 'handover', 'tags', 'reference-data'], industries: ['oil-gas', 'petrochemical', 'power', 'epc'], countries: ['INTL'],
    meta: { references: [{ standard: 'CFIHOS', edition: '2.0', clause: null }], jurisdictions: ['INTL'], industries: ['oil-gas', 'petrochemical', 'power', 'epc'], languages: ['en'], dependencies: { modules: ['engineering'], items: [] } },
  },
  {
    key: 'ref.dexpi', dataset: 'dexpi', edition: '2.0.1', publisher: 'DEXPI Initiative',
    sourceUrl: 'https://gitlab.com/dexpi/Specification/-/releases', sourceFile: 'Specification-V2.0.1.zip',
    /* the specification's own licence (dexpi.org/specification/2.0.1, "License"): CC BY 4.0, credit given here */
    permission: 'CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Source: DEXPI Specification 2.0.1, DEXPI Initiative. PAX read the plant classes and their properties from the model files; no other change.',
    want: (n) => /\/src\/model\/Plant\/[A-Za-z]+\/[A-Za-z]+\.py$/.test(n),
    read: (files) => dexpiTables(files.map((f) => ({ name: f.name, text: new TextDecoder().decode(f.bytes) }))),
    title: { fa: 'کلاس‌های تأسیسات DEXPI (نسخه‌ی ۲.۰.۱)', en: 'DEXPI plant classes (v2.0.1)', fr: 'Classes d’installation DEXPI (v2.0.1)' },
    summary: {
      fa: 'کلاس‌های تجهیزات فرایندی، ابزار دقیق، لوله‌کشی و ساختار تأسیسات در نقشه‌های P&ID، با ویژگی‌ها و ارجاع ISO 15926؛ برای کلاس تگ‌ها و ورود آینده‌ی P&ID. منبع: DEXPI، مجوز CC BY 4.0.',
      en: 'Process equipment, instrumentation, piping and plant structure classes of P&IDs, with their properties and ISO 15926 references; for tag classes and a future P&ID import. Source: DEXPI, CC BY 4.0.',
      fr: 'Classes d’équipements de procédé, d’instrumentation, de tuyauterie et de structure d’installation des P&ID, avec propriétés et références ISO 15926 ; pour les classes de repères et un futur import de P&ID. Source : DEXPI, CC BY 4.0.',
    },
    tags: ['dexpi', 'pid', 'tags', 'reference-data'], industries: ['oil-gas', 'petrochemical', 'chemicals', 'epc'], countries: ['INTL'],
    meta: { references: [{ standard: 'DEXPI', edition: '2.0.1', clause: null }, { standard: 'ISO 15926', edition: null, clause: null }], jurisdictions: ['INTL'], industries: ['oil-gas', 'petrochemical', 'chemicals', 'epc'], languages: ['en'], dependencies: { modules: ['engineering'], items: [] } },
  },
];
