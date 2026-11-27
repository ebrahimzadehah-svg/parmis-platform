/* Industry solutions (ADR-043; amendment 10-13, trading amendment 12-13): for each industry, the operational structure
   it typically has, the suite and template that serve it, the KPIs its dashboards will show (with formula, unit and the
   module that owns the data) and its cross-module flows. This is a design description shown to the owner as a concept
   preview (console, staging); it is never shown to customers as an operational feature. KPI formulas follow the
   cited standards; each one is validated again when its module is built. */
import type { L3 } from './organization';

const n = (en: string, fr: string, fa: string): L3 => ({ en, fr, fa });

export interface IndustryKpi { key: string; name: L3; formula: string; unit: string; source: string; standard?: string }
export interface Industry {
  key: string; name: L3; summary: L3; suite: string; template?: string;
  /* typical structure: [depth, unit kind or 'portfolio'/'project'/'company', example name] */
  structure: [number, string, string][];
  kpis: IndustryKpi[];
  flows: string[];
  scenarios: string[];
}

export const INDUSTRIES: readonly Industry[] = [
  {
    key: 'renewables', suite: 'suite:renewables', template: 'template:solar-portfolio',
    name: n('Renewable energy producers', 'Producteurs d’énergies renouvelables', 'تولیدکنندگان انرژی تجدیدپذیر'),
    summary: n('Owners of operating plants and plants under construction: production, sales, performance and investment without fake projects.', 'Propriétaires de centrales en exploitation et en construction : production, ventes, performance et investissement.', 'مالکان نیروگاه‌های در بهره‌برداری و در حال احداث: تولید، فروش، عملکرد و سرمایه‌گذاری بدون پروژه‌ی ساختگی.'),
    structure: [[0, 'company', 'Solar Holding'], [1, 'portfolio', 'Energy portfolio'], [2, 'power-plant', 'Solar plant A (operation)'], [2, 'power-plant', 'Solar plant B (operation)'], [2, 'power-plant', 'Solar plant C (construction)'], [3, 'project', 'Build plant C (EPC)']],
    kpis: [
      { key: 'energy', name: n('Energy produced', 'Énergie produite', 'انرژی تولیدشده'), formula: 'Σ AC energy at the delivery meter', unit: 'MWh', source: 'power-generation' },
      { key: 'pr', name: n('Performance ratio', 'Indice de performance', 'نسبت عملکرد (PR)'), formula: 'E_AC / (P_STC × H_POA / G_STC)', unit: '%', source: 'power-generation', standard: 'IEC 61724-1' },
      { key: 'yield', name: n('Specific yield', 'Productible spécifique', 'بازده ویژه'), formula: 'E_AC / P_DC installed', unit: 'kWh/kWp', source: 'power-generation', standard: 'IEC 61724-1' },
      { key: 'cf', name: n('Capacity factor', 'Facteur de charge', 'ضریب ظرفیت'), formula: 'E / (P_nominal × hours in period)', unit: '%', source: 'power-generation' },
      { key: 'availability', name: n('Availability', 'Disponibilité', 'دسترس‌پذیری'), formula: 'available time / (period time − excluded time)', unit: '%', source: 'power-generation', standard: 'IEC 61724-3' },
      { key: 'curtailment', name: n('Curtailment losses', 'Pertes d’écrêtement', 'تلفات محدودسازی شبکه'), formula: 'Σ estimated energy not injected on grid order', unit: 'MWh', source: 'power-generation' },
      { key: 'revenue', name: n('Energy revenue', 'Revenus énergie', 'درآمد فروش انرژی'), formula: 'Σ billed energy × tariff (PPA, market)', unit: 'currency', source: 'power-generation' },
      { key: 'receivables', name: n('Receivables', 'Créances', 'مطالبات'), formula: 'Σ open energy invoices', unit: 'currency', source: 'finance' },
      { key: 'lcoe', name: n('LCOE', 'LCOE', 'هزینه‌ی هم‌تراز انرژی (LCOE)'), formula: 'Σ discounted costs / Σ discounted energy', unit: 'currency/MWh', source: 'finance' },
      { key: 'irr', name: n('Project IRR', 'TRI', 'نرخ بازده داخلی (IRR)'), formula: 'rate where NPV of cash flows = 0', unit: '%', source: 'finance' },
      { key: 'maintenance', name: n('Open maintenance work', 'Travaux de maintenance ouverts', 'کارهای نگهداری باز'), formula: 'count of open maintenance work orders', unit: 'count', source: 'equipment' },
    ],
    flows: ['power-sales', 'procure-to-pay'], scenarios: ['C'],
  },
  {
    key: 'manufacturing', suite: 'suite:manufacturing-industry', template: 'template:multi-factory',
    name: n('Manufacturers (one or many factories)', 'Industriels (une ou plusieurs usines)', 'تولیدکنندگان (یک یا چند کارخانه)'),
    summary: n('Factories with lines, warehouses and cost centres; production, stock, cost, quality and maintenance per factory and compared across factories.', 'Usines avec lignes, entrepôts et centres de coût ; production, stock, coût, qualité et maintenance par usine.', 'کارخانه با خط تولید، انبار و مرکز هزینه؛ تولید، موجودی، بهای تمام‌شده، کیفیت و نگهداری برای هر کارخانه و مقایسه‌ی کارخانه‌ها.'),
    structure: [[0, 'company', 'Manufacturing group'], [1, 'portfolio', 'Manufacturing portfolio'], [2, 'factory', 'Factory A'], [3, 'production-line', 'Line 1'], [3, 'warehouse', 'Raw materials store'], [2, 'factory', 'Factory B']],
    kpis: [
      { key: 'volume', name: n('Production volume', 'Volume de production', 'حجم تولید'), formula: 'Σ good units reported', unit: 'units', source: 'manufacturing' },
      { key: 'utilization', name: n('Capacity utilization', 'Taux d’utilisation', 'بهره‌گیری از ظرفیت'), formula: 'actual output / available capacity', unit: '%', source: 'manufacturing' },
      { key: 'oee', name: n('OEE', 'TRS', 'OEE'), formula: 'availability × performance × quality', unit: '%', source: 'manufacturing', standard: 'ISO 22400-2' },
      { key: 'unit-cost', name: n('Unit cost', 'Coût unitaire', 'بهای تمام‌شده‌ی واحد'), formula: 'total manufacturing cost / good units', unit: 'currency/unit', source: 'finance' },
      { key: 'scrap', name: n('Scrap rate', 'Taux de rebut', 'نرخ ضایعات'), formula: 'scrap quantity / total quantity produced', unit: '%', source: 'manufacturing' },
      { key: 'downtime', name: n('Downtime', 'Temps d’arrêt', 'توقف'), formula: 'Σ unplanned stop time', unit: 'h', source: 'equipment' },
      { key: 'turnover', name: n('Inventory turnover', 'Rotation des stocks', 'گردش موجودی'), formula: 'COGS / average inventory value', unit: 'times', source: 'inventory' },
      { key: 'energy', name: n('Energy per unit', 'Énergie par unité', 'انرژی هر واحد'), formula: 'energy consumed / good units', unit: 'kWh/unit', source: 'energy', standard: 'ISO 50001' },
      { key: 'margin', name: n('Profitability by factory', 'Rentabilité par usine', 'سودآوری هر کارخانه'), formula: '(revenue − cost) by factory dimension', unit: 'currency', source: 'finance' },
    ],
    flows: ['production', 'procure-to-pay', 'order-to-cash'], scenarios: ['B'],
  },
  {
    key: 'epc', suite: 'suite:epc', template: 'template:epc-contractor',
    name: n('EPC and construction contractors', 'Entreprises EPC et de construction', 'پیمانکاران EPC و اجرایی'),
    summary: n('Many projects (E, EP, PC, C, EPC) each with only the modules its contract needs; managers see their project, functions see all their projects.', 'Plusieurs projets (E, EP, PC, C, EPC), chacun avec les seuls modules utiles.', 'چند پروژه (E، EP، PC، C، EPC) هر کدام فقط با ماژول‌های لازم قرارداد خودش؛ مدیر پروژه پروژه‌ی خودش را می‌بیند و مدیر هر واحد همه‌ی پروژه‌های مجاز را.'),
    structure: [[0, 'company', 'EPC contractor'], [1, 'portfolio', 'Project portfolio'], [2, 'project', 'Project A (EPC)'], [2, 'project', 'Project B (C only)'], [2, 'project', 'Project C (E only)']],
    kpis: [
      { key: 'progress', name: n('Progress: actual vs planned', 'Avancement réel / prévu', 'پیشرفت واقعی در برابر برنامه'), formula: 'weighted actual % vs weighted planned % at data date', unit: '%', source: 'project-controls' },
      { key: 'spi', name: n('SPI', 'SPI', 'SPI'), formula: 'EV / PV', unit: 'ratio', source: 'project-controls', standard: 'ANSI/EIA-748' },
      { key: 'cpi', name: n('CPI', 'CPI', 'CPI'), formula: 'EV / AC', unit: 'ratio', source: 'project-controls', standard: 'ANSI/EIA-748' },
      { key: 'delay', name: n('Forecast finish variance', 'Écart de fin prévue', 'انحراف پایان پیش‌بینی‌شده'), formula: 'forecast finish − baseline finish', unit: 'days', source: 'project-controls' },
      { key: 'changes', name: n('Open changes', 'Modifications ouvertes', 'تغییرات باز'), formula: 'count and value of submitted change requests', unit: 'count / currency', source: 'project-controls' },
      { key: 'billing', name: n('Billed vs earned', 'Facturé / acquis', 'صورت‌وضعیت در برابر ارزش کسب‌شده'), formula: 'certified billing / earned value', unit: '%', source: 'contracts' },
      { key: 'cash', name: n('Project cash flow', 'Trésorerie projet', 'جریان نقدی پروژه'), formula: 'receipts − payments by period', unit: 'currency', source: 'finance' },
      { key: 'trir', name: n('TRIR', 'TF (TRIR)', 'نرخ کل حوادث ثبت‌شدنی (TRIR)'), formula: 'recordable incidents × 200,000 / hours worked', unit: 'rate', source: 'hse-quality', standard: 'OSHA 29 CFR 1904' },
    ],
    flows: ['official-report', 'daily-to-billing', 'procure-to-pay'], scenarios: ['D', 'H'],
  },
  {
    key: 'oil-gas', suite: 'suite:oil-gas',
    name: n('Oil, gas, petrochemical and refining', 'Pétrole, gaz, pétrochimie et raffinage', 'نفت، گاز، پتروشیمی و پالایش'),
    summary: n('Operating facilities and major projects: asset integrity, process safety, HSE, maintenance and engineering documents.', 'Installations et grands projets : intégrité, sécurité des procédés, HSE, maintenance, documents.', 'تأسیسات در بهره‌برداری و پروژه‌های بزرگ: یکپارچگی دارایی، ایمنی فرایند، HSE، نگهداری و مدارک مهندسی.'),
    structure: [[0, 'company', 'Operator'], [1, 'refinery', 'Refinery'], [2, 'process-plant', 'Crude unit'], [2, 'process-plant', 'Hydrocracker'], [1, 'project', 'Revamp project']],
    kpis: [
      { key: 'pse', name: n('Process safety events (Tier 1 / 2)', 'Événements sécurité procédés (niveaux 1 / 2)', 'رخدادهای ایمنی فرایند (سطح ۱ و ۲)'), formula: 'count of PSE by tier', unit: 'count', source: 'hse-quality', standard: 'API RP 754' },
      { key: 'moc', name: n('Open management of change', 'MOC ouverts', 'مدیریت تغییرهای باز'), formula: 'count of open MOC by age', unit: 'count', source: 'risk' },
      { key: 'recommendations', name: n('Overdue study recommendations', 'Recommandations d’étude en retard', 'توصیه‌های دیرشده‌ی مطالعات'), formula: 'open recommendations past due date', unit: 'count', source: 'risk' },
      { key: 'backlog', name: n('Maintenance backlog', 'Carnet de maintenance', 'کارهای معوق نگهداری'), formula: 'estimated hours of open work orders / weekly capacity', unit: 'weeks', source: 'equipment' },
      { key: 'availability', name: n('Unit availability', 'Disponibilité des unités', 'دسترس‌پذیری واحدها'), formula: 'uptime / period time', unit: '%', source: 'equipment' },
      { key: 'trir', name: n('TRIR', 'TF (TRIR)', 'TRIR'), formula: 'recordable incidents × 200,000 / hours worked', unit: 'rate', source: 'hse-quality', standard: 'OSHA 29 CFR 1904' },
    ],
    flows: ['procure-to-pay', 'official-report'], scenarios: ['E'],
  },
  {
    key: 'process-safety', suite: 'suite:process-safety-consultancy', template: 'template:hse-consultancy',
    name: n('Process safety and HSE consultancies', 'Cabinets de sécurité des procédés et HSE', 'مشاوران ایمنی فرایند و HSE'),
    summary: n('Studies for clients (HAZOP, HAZID, LOPA, SIL, bow-tie), document control and reports, without finance, production or project controls.', 'Études pour clients (HAZOP, HAZID, LOPA, SIL), documents et rapports, sans finance ni production.', 'مطالعه برای کارفرمایان (HAZOP، HAZID، LOPA، SIL، Bow-Tie)، کنترل مدارک و گزارش، بدون نیاز به مالی، تولید یا کنترل پروژه.'),
    structure: [[0, 'company', 'Consultancy'], [1, 'project', 'Client A — HAZOP of unit 100'], [1, 'project', 'Client B — LOPA and SIL']],
    kpis: [
      { key: 'studies', name: n('Studies by status', 'Études par état', 'مطالعات بر اساس وضعیت'), formula: 'count of studies by stage (planned, sessions, report, closed)', unit: 'count', source: 'risk' },
      { key: 'sessions', name: n('Session hours', 'Heures de séance', 'ساعت جلسات'), formula: 'Σ recorded session hours', unit: 'h', source: 'risk' },
      { key: 'recommendations', name: n('Recommendations open / closed', 'Recommandations ouvertes / closes', 'توصیه‌های باز و بسته'), formula: 'count by status and owner', unit: 'count', source: 'risk' },
      { key: 'ranking', name: n('Risk ranking distribution', 'Répartition des risques', 'توزیع رتبه‌ی ریسک'), formula: 'scenarios per cell of the company risk matrix', unit: 'count', source: 'risk', standard: 'ISO 31000 / IEC 31010' },
      { key: 'revalidation', name: n('Revalidations due', 'Revalidations à prévoir', 'بازاعتبارسنجی‌های در پیش'), formula: 'studies whose revalidation date falls in the period', unit: 'count', source: 'risk', standard: 'IEC 61882' },
    ],
    flows: ['official-report'], scenarios: ['F'],
  },
  {
    key: 'trading', suite: 'suite:trading', template: 'template:trading-company',
    name: n('Trading, distribution, import and export', 'Négoce, distribution, import et export', 'بازرگانی، توزیع، واردات و صادرات'),
    summary: n('From sourcing to sales: branches, warehouses, brands and markets; landed cost and margins; agency and back-to-back trades; no project needed.', 'De l’achat à la vente : agences, entrepôts, marques et marchés ; coût de revient rendu et marges.', 'از تأمین تا فروش: شعبه، انبار، برند و بازار؛ قیمت تمام‌شده‌ی وارداتی و حاشیه سود؛ نمایندگی و Back-to-Back؛ بدون نیاز به پروژه.'),
    structure: [[0, 'company', 'Trading company'], [1, 'branch', 'Tehran branch'], [1, 'branch', 'Lyon branch'], [1, 'warehouse', 'Central warehouse'], [1, 'distribution-center', 'Distribution centre'], [1, 'sales-region', 'Region North']],
    kpis: [
      { key: 'revenue', name: n('Sales revenue', 'Chiffre d’affaires', 'درآمد فروش'), formula: 'Σ invoiced net sales', unit: 'currency', source: 'finance', standard: 'IFRS 15' },
      { key: 'gross-margin', name: n('Gross margin', 'Marge brute', 'حاشیه سود ناخالص'), formula: '(revenue − COGS) / revenue', unit: '%', source: 'finance' },
      { key: 'landed', name: n('Landed cost variance', 'Écart de coût rendu', 'انحراف قیمت تمام‌شده‌ی وارداتی'), formula: 'actual landed cost − estimated landed cost', unit: 'currency', source: 'finance', standard: 'IAS 2' },
      { key: 'dso', name: n('Days sales outstanding', 'DSO', 'دوره‌ی وصول مطالبات'), formula: 'receivables / revenue × days in period', unit: 'days', source: 'finance' },
      { key: 'dio', name: n('Days inventory outstanding', 'DIO', 'دوره‌ی نگهداری موجودی'), formula: 'inventory / COGS × days in period', unit: 'days', source: 'inventory' },
      { key: 'dpo', name: n('Days payable outstanding', 'DPO', 'دوره‌ی پرداخت بدهی'), formula: 'payables / COGS × days in period', unit: 'days', source: 'finance' },
      { key: 'ccc', name: n('Cash conversion cycle', 'Cycle de conversion de trésorerie', 'چرخه‌ی تبدیل نقد'), formula: 'DIO + DSO − DPO', unit: 'days', source: 'finance' },
      { key: 'otd', name: n('On-time delivery', 'Livraison à l’heure', 'تحویل به‌موقع'), formula: 'orders delivered by the promised date / orders delivered', unit: '%', source: 'sales' },
      { key: 'fill', name: n('Order fill rate', 'Taux de service', 'نرخ تکمیل سفارش'), formula: 'quantity shipped on first shipment / quantity ordered', unit: '%', source: 'inventory' },
      { key: 'returns', name: n('Return rate', 'Taux de retour', 'نرخ مرجوعی'), formula: 'returned quantity / sold quantity', unit: '%', source: 'sales' },
      { key: 'turnover', name: n('Inventory turnover', 'Rotation des stocks', 'گردش موجودی'), formula: 'COGS / average inventory value', unit: 'times', source: 'inventory' },
    ],
    flows: ['order-to-cash', 'procure-to-pay', 'import-to-inventory', 'back-to-back', 'commission', 'returns'], scenarios: ['A', 'J', 'K', 'L', 'M', 'N', 'O', 'P'],
  },
];

/* cross-module flows (docs/strategy/ENTERPRISE_ARCHITECTURE.md 8) */
export const FLOWS: Record<string, { name: L3; steps: string[] }> = {
  'official-report': { name: n('Official project report', 'Rapport officiel de projet', 'گزارش رسمی پروژه'), steps: ['project-controls', 'workflow', 'correspondence', 'numbering', 'document-control'] },
  'procure-to-pay': { name: n('Procure to pay', 'Achat au paiement', 'از درخواست خرید تا پرداخت'), steps: ['procurement', 'workflow', 'inventory', 'finance'] },
  'daily-to-billing': { name: n('Daily report to billing', 'Du rapport journalier à la facturation', 'از گزارش روزانه تا صورت‌وضعیت'), steps: ['site', 'project-controls', 'contracts', 'finance'] },
  production: { name: n('Production', 'Production', 'تولید'), steps: ['manufacturing', 'inventory', 'hse-quality', 'finance', 'sales'] },
  'power-sales': { name: n('Power sales', 'Vente d’électricité', 'فروش برق'), steps: ['power-generation', 'workflow', 'finance'] },
  'order-to-cash': { name: n('Order to cash', 'De la commande à l’encaissement', 'از سفارش تا وصول'), steps: ['sales', 'inventory', 'finance'] },
  'import-to-inventory': { name: n('Import to inventory', 'De l’import au stock', 'از واردات تا موجودی'), steps: ['procurement', 'trade', 'inventory', 'finance'] },
  'back-to-back': { name: n('Back-to-back trade', 'Négoce back-to-back', 'معامله‌ی Back-to-Back'), steps: ['sales', 'procurement', 'finance'] },
  commission: { name: n('Commission-based sale', 'Vente à la commission', 'فروش پورسانتی'), steps: ['sales', 'workflow', 'finance'] },
  returns: { name: n('Returns', 'Retours', 'مرجوعی'), steps: ['sales', 'inventory', 'finance'] },
};
