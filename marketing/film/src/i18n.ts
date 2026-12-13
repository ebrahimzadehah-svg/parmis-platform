/* Every word on screen comes from here (nothing is baked into images). Persian is RTL; the film's master is English. */
export type Lang = 'en' | 'fr' | 'fa';
export const DIR: Record<Lang, 'ltr' | 'rtl'> = { en: 'ltr', fr: 'ltr', fa: 'rtl' };

export const COPY = {
  en: {
    complex: 'Complex projects.',
    one: 'One platform.',
    field: ['From the field', 'to the boardroom.'],
    endLine: 'Complex Projects. One Platform.',
    endSub: 'Built for the way enterprises work.',
    synthetic: 'Synthetic demonstration data',
  },
  fr: {
    complex: 'Projets complexes.',
    one: 'Une seule plateforme.',
    field: ['Du chantier', 'à la direction.'],
    endLine: 'Projets complexes. Une seule plateforme.',
    endSub: 'Conçue pour la façon dont travaillent les entreprises.',
    synthetic: 'Données de démonstration fictives',
  },
  fa: {
    complex: 'پروژه‌های پیچیده.',
    one: 'یک پلتفرم.',
    field: ['از کارگاه', 'تا اتاق مدیریت.'],
    endLine: 'پروژه‌های پیچیده. یک پلتفرم.',
    endSub: 'ساخته‌شده برای شیوهٔ کار سازمان‌ها.',
    synthetic: 'داده‌های نمایشی ساختگی',
  },
} satisfies Record<Lang, Record<string, string | string[]>>;
