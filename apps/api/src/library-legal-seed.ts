/* ADR-097: the first legal rules pack of the PAX library: Iranian payroll 1405, every row with its LEGAL-REGISTER-1405 id,
   its official document and the republication it was read in, its confidence and status. Imported once (platform
   migration 0197) as "system-import" with the validity "source-read": the official sites were not reachable, so the
   numbers come from full republications of the official texts; rows whose text was not found are drafts. A new year or
   directive is a new version through the console (three people), never an edit of this file's content in place. */
import type { SeedItem } from './modules/platform/public-api';
import irPayroll from './library-content/legal-ir-payroll.json';

const first = { en: 'Iranian payroll 1405 (rules from the republished official texts; LEGAL-REGISTER-1405)', fr: 'Paie iranienne 1405 (règles des textes officiels republiés ; LEGAL-REGISTER-1405)', fa: 'حقوق ایران ۱۴۰۵ (قاعده‌ها از بازنشر متن‌های رسمی؛ LEGAL-REGISTER-1405)' };

export const LIBRARY_LEGAL_SEED: readonly SeedItem[] = [
  {
    key: 'legal.ir-payroll', category: 'legal-rules', payloadType: 'legal-rules@1', validity: 'source-read', changeNote: first,
    title: { fa: 'قاعده‌های حقوق و دستمزد ایران', en: 'Iranian payroll rules', fr: 'Règles de paie iraniennes' },
    summary: {
      fa: 'حداقل مزد، حق مسکن، بن، تأهل، اولاد، پایه سنوات، اضافه‌کار و نوبت‌کاری، سهم‌ها و سقف بیمه، پله‌های مالیات حقوق، عیدی و سنوات؛ هر ردیف با تاریخ اعتبار، سند رسمی، اطمینان و وضعیت.',
      en: 'Minimum wage, housing, household goods, marriage and child allowances, seniority, overtime and shift premiums, social security rates and ceiling, salary tax brackets, New Year bonus and severance; each row dated, with its official document, confidence and status.',
      fr: 'Salaire minimum, indemnités de logement, de biens de consommation, de mariage et par enfant, ancienneté, majorations, taux et plafond de sécurité sociale, barème de l’impôt sur les salaires, prime de Nouvel An et indemnité de fin de contrat ; chaque ligne datée, avec son texte officiel, sa fiabilité et son statut.',
    },
    tags: ['payroll', 'legal', 'iran'], industries: [], countries: ['IR'],
    meta: { references: [{ standard: 'Labour Code of Iran', edition: '1369', clause: null }, { standard: 'Social Security Act of Iran', edition: '1354', clause: null }, { standard: 'Direct Taxes Act of Iran', edition: null, clause: 'art. 84-92, 137' }], jurisdictions: ['IR'], industries: [], languages: ['fa', 'en', 'fr'], dependencies: { modules: ['hr'], items: [] }, reviewDueOn: '2027-03-20', validUntil: null },
    payload: irPayroll,
  },
];
