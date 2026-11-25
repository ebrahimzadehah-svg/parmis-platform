/* Website UI strings (navigation, footer, common labels). Page content lives in src/content.
   French: navigation and home are translated; other pages fall back to English with a notice (SITEMAP §1). */
export const LANGS = ['fa', 'en', 'fr'] as const;
export type Lang = (typeof LANGS)[number];
export const DIR: Record<Lang, 'rtl' | 'ltr'> = { fa: 'rtl', en: 'ltr', fr: 'ltr' };
export const LANG_NAME: Record<Lang, string> = { fa: 'فارسی', en: 'English', fr: 'Français' };

const fa = {
  product: 'محصول', platform: 'پلتفرم', modules: 'ماژول‌ها', allModules: 'همه‌ی ماژول‌ها', solutions: 'راه‌حل‌ها', industries: 'صنایع',
  integrations: 'یکپارچگی', pricing: 'قیمت', resources: 'منابع', help: 'مرکز راهنما', docs: 'مستندات', security: 'امنیت',
  company: 'شرکت', about: 'درباره‌ی ما', contact: 'تماس', privacy: 'حریم خصوصی', terms: 'شرایط استفاده',
  login: 'ورود', bookDemo: 'درخواست دمو', trial: 'آزمایش رایگان', demo: 'دمو', menu: 'منو', language: 'زبان', theme: 'حالت نمایش',
  inDevelopment: 'در حال توسعه', available: 'در دسترس', learnMore: 'بیشتر بدانید', home: 'خانه',
  groups: { delivery: 'برنامه‌ریزی و اجرا', commercial: 'قرارداد و مالی', organisation: 'سازمان و منابع' },
  rights: 'همه‌ی حقوق محفوظ است.', previewNote: 'تصویر محصول از نسخه‌ی دموی واقعی با داده‌ی ساختگی، پس از Phase 8',
  formNote: 'ارسال فرم پس از راه‌اندازی سرویس (Phase 3) فعال می‌شود.', translationPending: '',
  problems: 'مشکلاتی که حل می‌کند', capabilities: 'قابلیت‌های اصلی', connects: 'ارتباط با ماژول‌های دیگر', who: 'برای چه کسانی',
  statusNote: 'این ماژول در PAX در حال ساخت است؛ قابلیت‌ها از نرم‌افزار فعلی تحلیل شده‌اند و پس از گذر از آزمون برابری «در دسترس» می‌شوند.',
};
type Strings = typeof fa;

const en: Strings = {
  product: 'Product', platform: 'Platform', modules: 'Modules', allModules: 'All modules', solutions: 'Solutions', industries: 'Industries',
  integrations: 'Integrations', pricing: 'Pricing', resources: 'Resources', help: 'Help Center', docs: 'Documentation', security: 'Security',
  company: 'Company', about: 'About', contact: 'Contact', privacy: 'Privacy', terms: 'Terms',
  login: 'Log in', bookDemo: 'Book a demo', trial: 'Free trial', demo: 'Demo', menu: 'Menu', language: 'Language', theme: 'Theme',
  inDevelopment: 'In development', available: 'Available', learnMore: 'Learn more', home: 'Home',
  groups: { delivery: 'Planning & delivery', commercial: 'Contracts & finance', organisation: 'Organisation & resources' },
  rights: 'All rights reserved.', previewNote: 'Product preview from the real demo tenant with synthetic data, after Phase 8',
  formNote: 'Submissions open once the service is live (Phase 3).', translationPending: '',
  problems: 'Problems it solves', capabilities: 'Key capabilities', connects: 'Works with', who: 'Built for',
  statusNote: 'This module is being built in PAX; capabilities come from the analysed current software and become “Available” after its parity test.',
};

const fr: Strings = {
  ...en,
  product: 'Produit', platform: 'Plateforme', modules: 'Modules', allModules: 'Tous les modules', solutions: 'Solutions', industries: 'Secteurs',
  integrations: 'Intégrations', pricing: 'Tarifs', resources: 'Ressources', help: 'Centre d’aide', docs: 'Documentation', security: 'Sécurité',
  company: 'Entreprise', about: 'À propos', contact: 'Contact', privacy: 'Confidentialité', terms: 'Conditions',
  login: 'Se connecter', bookDemo: 'Demander une démo', trial: 'Essai gratuit', demo: 'Démo', menu: 'Menu', language: 'Langue', theme: 'Thème',
  inDevelopment: 'En développement', available: 'Disponible', learnMore: 'En savoir plus', home: 'Accueil',
  groups: { delivery: 'Planification et exécution', commercial: 'Contrats et finance', organisation: 'Organisation et ressources' },
  rights: 'Tous droits réservés.', previewNote: 'Aperçu du produit issu du vrai tenant de démonstration, après la phase 8',
  formNote: 'Les envois seront ouverts dès la mise en service (phase 3).', translationPending: 'Traduction à venir — contenu affiché en anglais.',
  problems: 'Problèmes résolus', capabilities: 'Fonctionnalités clés', connects: 'Fonctionne avec', who: 'Conçu pour',
  statusNote: 'Ce module est en cours de construction dans PAX ; il deviendra « Disponible » après son test de parité.',
};

export const UI: Record<Lang, Strings> = { fa, en, fr };

/** Pick a localised value; French falls back to English. */
export function pick<T>(v: { fa: T; en: T; fr?: T }, lang: Lang): T {
  return lang === 'fr' ? (v.fr ?? v.en) : v[lang];
}
