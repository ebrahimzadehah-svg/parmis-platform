import type { FilterOperator } from './logic';

/* DataTable chrome strings. Defaults for Persian, English and French; consumers override any key via `labels`. */

export type TableLang = 'fa' | 'en' | 'fr';

export interface DataTableLabels {
  filter: string; filters: string; addFilter: string; clearFilters: string; where: string; and: string;
  field: string; operator: string; value: string; valueTo: string; customDate: string; chooseValues: string;
  ops: Record<FilterOperator, string>;
  sort: string; sortBy: string; asc: string; desc: string;
  group: string; groupBy: string; groupNone: string;
  display: string; density: string; compact: string; comfortable: string; columns: string; properties: string; showTotals: string;
  search: string; searchPlaceholder: string;
  export: string; exportAs: string; exportCsv: string; exportXlsx: string; exportPdf: string;
  views: string; saveView: string; saveAs: string; viewName: string; unsaved: string; save: string; cancel: string;
  close: string; back: string; done: string; more: string; open: string; actions: string; remove: string; expand: string; collapse: string;
  totals: string; records: (n: string) => string; selected: (n: string) => string; groupCount: (n: string) => string;
  rowsPerPage: string; page: (a: string, b: string) => string; prev: string; next: string;
  selectAll: string; selectRow: string; clearSelection: string; resize: string;
  noRows: string; loading: string; error: string; retry: string; keyboardHint: string;
}

const en: DataTableLabels = {
  filter: 'Filter', filters: 'Filters', addFilter: 'Add filter', clearFilters: 'Clear filters', where: 'Where', and: 'and',
  field: 'Field', operator: 'Operator', value: 'Value', valueTo: 'and', customDate: 'Pick a date…', chooseValues: 'Choose…',
  ops: {
    contains: 'contains', notContains: 'does not contain', startsWith: 'starts with', is: 'is', isNot: 'is not', isAnyOf: 'is any of',
    isEmpty: 'is empty', isNotEmpty: 'is not empty', eq: '=', neq: '≠', gt: 'greater than', gte: 'at least', lt: 'less than', lte: 'at most',
    between: 'between', before: 'before', after: 'after', on: 'on', onOrBefore: 'on or before', onOrAfter: 'on or after',
  },
  sort: 'Sort', sortBy: 'Sort by', asc: 'Ascending', desc: 'Descending',
  group: 'Group', groupBy: 'Group by', groupNone: 'No grouping',
  display: 'Display', density: 'Density', compact: 'Compact', comfortable: 'Comfortable', columns: 'Columns', properties: 'Properties', showTotals: 'Show totals row',
  search: 'Search', searchPlaceholder: 'Search…',
  export: 'Export', exportAs: 'Export as', exportCsv: 'CSV', exportXlsx: 'Excel (.xlsx)', exportPdf: 'PDF',
  views: 'Views', saveView: 'Save view', saveAs: 'Save as new view', viewName: 'View name', unsaved: 'Unsaved changes', save: 'Save', cancel: 'Cancel',
  close: 'Close', back: 'Back', done: 'Done', more: 'More', open: 'Open', actions: 'Actions', remove: 'Remove', expand: 'Expand', collapse: 'Collapse',
  totals: 'Total', records: (n) => `${n} records`, selected: (n) => `${n} selected`, groupCount: (n) => `${n} items`,
  rowsPerPage: 'Rows per page', page: (a, b) => `Page ${a} of ${b}`, prev: 'Previous page', next: 'Next page',
  selectAll: 'Select all rows', selectRow: 'Select row', clearSelection: 'Clear selection', resize: 'Resize column',
  noRows: 'No records match these filters.', loading: 'Loading…', error: 'The list could not be loaded.', retry: 'Try again',
  keyboardHint: 'J / K to move · X to select · Enter to open',
};

const fa: DataTableLabels = {
  filter: 'فیلتر', filters: 'فیلترها', addFilter: 'افزودن فیلتر', clearFilters: 'پاک کردن فیلترها', where: 'که', and: 'و',
  field: 'فیلد', operator: 'عملگر', value: 'مقدار', valueTo: 'تا', customDate: 'انتخاب تاریخ…', chooseValues: 'انتخاب…',
  ops: {
    contains: 'شامل', notContains: 'شامل نباشد', startsWith: 'شروع با', is: 'برابر با', isNot: 'مخالف با', isAnyOf: 'یکی از',
    isEmpty: 'خالی باشد', isNotEmpty: 'خالی نباشد', eq: '=', neq: '≠', gt: 'بیشتر از', gte: 'دست‌کم', lt: 'کمتر از', lte: 'حداکثر',
    between: 'بین', before: 'پیش از', after: 'پس از', on: 'در تاریخ', onOrBefore: 'تا', onOrAfter: 'از',
  },
  sort: 'مرتب‌سازی', sortBy: 'مرتب‌سازی بر اساس', asc: 'صعودی', desc: 'نزولی',
  group: 'گروه‌بندی', groupBy: 'گروه‌بندی بر اساس', groupNone: 'بدون گروه‌بندی',
  display: 'نمایش', density: 'تراکم', compact: 'فشرده', comfortable: 'راحت', columns: 'ستون‌ها', properties: 'ویژگی‌های قابل نمایش', showTotals: 'نمایش ردیف جمع',
  search: 'جست‌وجو', searchPlaceholder: 'جست‌وجو…',
  export: 'خروجی', exportAs: 'خروجی با قالب', exportCsv: 'CSV', exportXlsx: 'اکسل', exportPdf: 'PDF',
  views: 'نماها', saveView: 'ذخیره‌ی نما', saveAs: 'ذخیره به‌عنوان نمای جدید', viewName: 'نام نما', unsaved: 'تغییرات ذخیره‌نشده', save: 'ذخیره', cancel: 'انصراف',
  close: 'بستن', back: 'بازگشت', done: 'تأیید', more: 'بیشتر', open: 'باز کردن', actions: 'کارها', remove: 'حذف', expand: 'باز کردن', collapse: 'جمع کردن',
  totals: 'جمع', records: (n) => `${n} رکورد`, selected: (n) => `${n} مورد انتخاب شد`, groupCount: (n) => `${n} مورد`,
  rowsPerPage: 'ردیف در صفحه', page: (a, b) => `صفحه‌ی ${a} از ${b}`, prev: 'صفحه‌ی قبل', next: 'صفحه‌ی بعد',
  selectAll: 'انتخاب همه‌ی ردیف‌ها', selectRow: 'انتخاب ردیف', clearSelection: 'لغو انتخاب', resize: 'تغییر عرض ستون',
  noRows: 'هیچ رکوردی با این فیلترها پیدا نشد.', loading: 'در حال بارگذاری…', error: 'فهرست بارگذاری نشد.', retry: 'تلاش دوباره',
  keyboardHint: 'با J و K حرکت کنید، با X انتخاب و با Enter باز کنید',
};

const fr: DataTableLabels = {
  filter: 'Filtrer', filters: 'Filtres', addFilter: 'Ajouter un filtre', clearFilters: 'Effacer les filtres', where: 'Où', and: 'et',
  field: 'Champ', operator: 'Opérateur', value: 'Valeur', valueTo: 'et', customDate: 'Choisir une date…', chooseValues: 'Choisir…',
  ops: {
    contains: 'contient', notContains: 'ne contient pas', startsWith: 'commence par', is: 'est', isNot: 'n’est pas', isAnyOf: 'est l’un de',
    isEmpty: 'est vide', isNotEmpty: 'n’est pas vide', eq: '=', neq: '≠', gt: 'supérieur à', gte: 'au moins', lt: 'inférieur à', lte: 'au plus',
    between: 'entre', before: 'avant', after: 'après', on: 'le', onOrBefore: 'au plus tard le', onOrAfter: 'à partir du',
  },
  sort: 'Trier', sortBy: 'Trier par', asc: 'Croissant', desc: 'Décroissant',
  group: 'Grouper', groupBy: 'Grouper par', groupNone: 'Aucun regroupement',
  display: 'Affichage', density: 'Densité', compact: 'Compacte', comfortable: 'Confortable', columns: 'Colonnes', properties: 'Propriétés', showTotals: 'Afficher la ligne de total',
  search: 'Rechercher', searchPlaceholder: 'Rechercher…',
  export: 'Exporter', exportAs: 'Exporter en', exportCsv: 'CSV', exportXlsx: 'Excel (.xlsx)', exportPdf: 'PDF',
  views: 'Vues', saveView: 'Enregistrer la vue', saveAs: 'Enregistrer comme nouvelle vue', viewName: 'Nom de la vue', unsaved: 'Modifications non enregistrées', save: 'Enregistrer', cancel: 'Annuler',
  close: 'Fermer', back: 'Retour', done: 'Terminé', more: 'Plus', open: 'Ouvrir', actions: 'Actions', remove: 'Supprimer', expand: 'Déplier', collapse: 'Replier',
  totals: 'Total', records: (n) => `${n} enregistrements`, selected: (n) => `${n} sélectionné(s)`, groupCount: (n) => `${n} éléments`,
  rowsPerPage: 'Lignes par page', page: (a, b) => `Page ${a} sur ${b}`, prev: 'Page précédente', next: 'Page suivante',
  selectAll: 'Sélectionner toutes les lignes', selectRow: 'Sélectionner la ligne', clearSelection: 'Effacer la sélection', resize: 'Redimensionner la colonne',
  noRows: 'Aucun enregistrement ne correspond à ces filtres.', loading: 'Chargement…', error: 'La liste n’a pas pu être chargée.', retry: 'Réessayer',
  keyboardHint: 'J / K pour se déplacer · X pour sélectionner · Entrée pour ouvrir',
};

export const DATA_TABLE_LABELS: Record<TableLang, DataTableLabels> = { fa, en, fr };

export function tableLabels(lang: TableLang, overrides?: Partial<DataTableLabels>): DataTableLabels {
  const base = DATA_TABLE_LABELS[lang] ?? en;
  return overrides ? { ...base, ...overrides, ops: { ...base.ops, ...overrides.ops } } : base;
}

/* ---------------------------------------------------------------- formatting */

export interface TableFormat {
  number: (n: number) => string;
  amount: (n: number, currency: string) => string;
  currency: (code: string) => string;
  date: (iso: string) => string;
  /** separator between numbers in one line (DEF-141): « · » reads as the Persian zero next to Persian digits, so fa uses «، » */
  sep?: string;
}

const LOCALE: Record<TableLang, string> = { fa: 'fa-IR', en: 'en-GB', fr: 'fr-FR' };
const MINOR_UNITS: Record<string, number> = { IRR: 0, IRT: 0, JPY: 0 };

/** Intl-based defaults: Persian digits and the Solar Hijri calendar in fa; currencies keep their minor units. */
export function defaultTableFormat(lang: TableLang): TableFormat {
  const loc = LOCALE[lang] ?? 'en-GB';
  const n0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const n2 = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const d = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian' : loc, lang === 'fa' ? { year: 'numeric', month: '2-digit', day: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
  return {
    number: (n) => n0.format(n),
    amount: (n, c) => ((MINOR_UNITS[c] ?? 2) === 0 ? n0.format(n) : n2.format(n)),
    currency: (c) => c,
    date: (iso) => (iso ? d.format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)) : ''),
    sep: lang === 'fa' ? '، ' : ' · ',
  };
}
