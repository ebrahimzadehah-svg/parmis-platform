/* Synthetic demonstration data, the SAME for both alternatives. Every company, person, project and amount is invented;
   nothing comes from a real company. Values are generated deterministically so screenshots repeat. */
import { tri, type Tri } from '../lib/i18n';

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
export const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;

/* ---------- the customer company shown in the company and project screens ---------- */
export const COMPANY = {
  name: tri('گروه صنعتی اروند (نمونه)', 'Arvand Industrial Group (sample)', 'Groupe industriel Arvand (exemple)'),
  short: 'AIG', industry: tri('EPC و پتروشیمی', 'EPC and petrochemicals', 'EPC et pétrochimie'),
  entities: [tri('اروند ساخت', 'Arvand Construction', 'Arvand Construction'), tri('اروند مهندسی', 'Arvand Engineering', 'Arvand Ingénierie')],
};

export interface Person { id: string; name: string; role: Tri; initials: string }
export const PEOPLE: Person[] = [
  { id: 'u1', name: 'Negar Rahimi', role: tri('مدیر پروژه', 'Project manager', 'Cheffe de projet'), initials: 'NR' },
  { id: 'u2', name: 'Kaveh Saeedi', role: tri('مدیرعامل', 'Managing director', 'Directeur général'), initials: 'KS' },
  { id: 'u3', name: 'Claire Martin', role: tri('کنترل پروژه', 'Project controls', 'Contrôle de projet'), initials: 'CM' },
  { id: 'u4', name: 'Arash Nouri', role: tri('مهندس کارگاه', 'Site engineer', 'Ingénieur chantier'), initials: 'AN' },
  { id: 'u5', name: 'Sara Amini', role: tri('مدیر مالی', 'Finance manager', 'Responsable financière'), initials: 'SA' },
  { id: 'u6', name: 'Paul Durand', role: tri('خرید', 'Procurement', 'Achats'), initials: 'PD' },
  { id: 'u7', name: 'Leila Karimi', role: tri('HSE', 'HSE lead', 'Responsable HSE'), initials: 'LK' },
  { id: 'u8', name: 'Omid Tehrani', role: tri('مهندس فرایند', 'Process engineer', 'Ingénieur procédés'), initials: 'OT' },
  { id: 'u9', name: 'Julie Bernard', role: tri('حسابدار', 'Accountant', 'Comptable'), initials: 'JB' },
  { id: 'u10', name: 'Reza Ahmadi', role: tri('سرپرست کارگاه', 'Site supervisor', 'Chef de chantier'), initials: 'RA' },
];
export const person = (id: string) => PEOPLE.find((p) => p.id === id)!;

export type Health = 'on-track' | 'at-risk' | 'late';
export interface Project {
  id: string; code: string; name: Tri; client: Tri; manager: string; health: Health;
  planned: number; actual: number; spi: number; cpi: number; budget: number; start: string; finish: string; nextMilestone: Tri; nextDate: string; openRisks: number;
}
export const PROJECTS: Project[] = [
  { id: 'p1', code: 'RF-2041', name: tri('بازسازی واحد تقطیر ۲', 'Distillation unit 2 revamp', 'Rénovation unité de distillation 2'), client: tri('پالایش جنوب (نمونه)', 'South Refining (sample)', 'Raffinage Sud (exemple)'), manager: 'u1', health: 'at-risk', planned: 0.62, actual: 0.57, spi: 0.92, cpi: 1.03, budget: 48_600_000, start: '2026-01-10', finish: '2027-05-30', nextMilestone: tri('تحویل مبدل‌های حرارتی', 'Heat exchangers delivered', 'Livraison échangeurs'), nextDate: '2026-12-04', openRisks: 7 },
  { id: 'p2', code: 'PL-1180', name: tri('خط لوله‌ی گاز ۱۸ اینچ', '18-inch gas pipeline', 'Gazoduc 18 pouces'), client: tri('گاز شمال (نمونه)', 'North Gas (sample)', 'Gaz Nord (exemple)'), manager: 'u3', health: 'on-track', planned: 0.44, actual: 0.46, spi: 1.04, cpi: 0.98, budget: 21_300_000, start: '2026-03-01', finish: '2027-02-15', nextMilestone: tri('اتمام جوشکاری قطعه‌ی ۳', 'Section 3 welding complete', 'Soudage tronçon 3 terminé'), nextDate: '2026-12-11', openRisks: 3 },
  { id: 'p3', code: 'PC-0907', name: tri('واحد پلی‌اتیلن سنگین', 'HDPE plant', 'Unité PEHD'), client: tri('پتروشیمی مروارید (نمونه)', 'Morvarid Petrochemical (sample)', 'Pétrochimie Morvarid (exemple)'), manager: 'u1', health: 'late', planned: 0.81, actual: 0.71, spi: 0.84, cpi: 0.95, budget: 96_200_000, start: '2025-04-01', finish: '2026-12-31', nextMilestone: tri('راه‌اندازی مکانیکی', 'Mechanical completion', 'Achèvement mécanique'), nextDate: '2026-12-20', openRisks: 12 },
  { id: 'p4', code: 'PW-3302', name: tri('نیروگاه خورشیدی ۵۰ مگاوات', '50 MW solar farm', 'Centrale solaire 50 MW'), client: tri('انرژی سبز (نمونه)', 'Green Energy (sample)', 'Énergie Verte (exemple)'), manager: 'u4', health: 'on-track', planned: 0.28, actual: 0.29, spi: 1.02, cpi: 1.06, budget: 34_800_000, start: '2026-06-15', finish: '2027-09-30', nextMilestone: tri('نصب سازه‌ی بلوک A', 'Block A structures installed', 'Structures bloc A posées'), nextDate: '2026-12-18', openRisks: 2 },
  { id: 'p5', code: 'TK-0512', name: tri('مخازن ذخیره‌ی بندر', 'Port storage tanks', 'Réservoirs portuaires'), client: tri('پایانه‌های خلیج (نمونه)', 'Gulf Terminals (sample)', 'Terminaux du Golfe (exemple)'), manager: 'u3', health: 'at-risk', planned: 0.53, actual: 0.49, spi: 0.95, cpi: 0.91, budget: 15_900_000, start: '2026-02-01', finish: '2027-01-31', nextMilestone: tri('آزمون هیدرواستاتیک T-3', 'Tank T-3 hydrotest', 'Épreuve hydraulique T-3'), nextDate: '2026-12-09', openRisks: 5 },
];
export const project = (id: string) => PROJECTS.find((p) => p.id === id)!;

/* monthly S-curve of the main project (cumulative planned, actual, earned) */
export const SCURVE = (() => {
  const months = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'];
  const plan = months.map((_, i) => Math.round(100 / (1 + Math.exp(-(i - 8) / 2.4))) / 100);
  const actual = plan.map((p, i) => (i <= 10 ? Math.max(0, p - 0.004 * i * (i > 5 ? 1.3 : 1)) : undefined));
  return { months, plan, actual };
})();

/* approvals waiting (company workspace and approval workspace) */
export type ApprovalKind = 'payment' | 'po' | 'timesheet' | 'change' | 'document' | 'leave';
export interface Approval {
  id: string; kind: ApprovalKind; ref: string; title: Tri; project: string | null; amount: number | null; requester: string; age: number; due: number; stage: number; stages: number;
}
export const APPROVALS: Approval[] = [
  { id: 'a1', kind: 'payment', ref: 'PAY-2026-0418', title: tri('پرداخت صورت‌وضعیت ۷ پیمانکار عایق', 'Interim payment 7 — insulation subcontractor', 'Paiement situation 7 — sous-traitant isolation'), project: 'p1', amount: 412_500, requester: 'u5', age: 2, due: 1, stage: 2, stages: 3 },
  { id: 'a2', kind: 'po', ref: 'PO-2026-1932', title: tri('سفارش خرید شیرهای کنترلی', 'Purchase order — control valves', 'Commande — vannes de régulation'), project: 'p3', amount: 186_200, requester: 'u6', age: 1, due: 2, stage: 1, stages: 2 },
  { id: 'a3', kind: 'change', ref: 'VO-014', title: tri('دستور تغییر: مسیر جدید لوله‌کشی', 'Variation order — rerouted piping', 'Ordre de modification — tuyauterie déviée'), project: 'p1', amount: 98_000, requester: 'u3', age: 4, due: -1, stage: 1, stages: 3 },
  { id: 'a4', kind: 'timesheet', ref: 'TS-NOV-AN', title: tri('کارکرد آبان کارگاه', 'November site timesheet', 'Feuille de temps novembre'), project: 'p2', amount: null, requester: 'u4', age: 0, due: 3, stage: 1, stages: 1 },
  { id: 'a5', kind: 'document', ref: 'DOC-P-1120 R2', title: tri('مدرک P&ID واحد ۲۰۰ بازنگری ۲', 'P&ID unit 200, revision 2', 'P&ID unité 200, révision 2'), project: 'p3', amount: null, requester: 'u8', age: 3, due: 0, stage: 2, stages: 2 },
  { id: 'a6', kind: 'payment', ref: 'PAY-2026-0421', title: tri('پیش‌پرداخت تأمین‌کننده‌ی پنل', 'Advance payment — PV panel supplier', 'Avance — fournisseur panneaux'), project: 'p4', amount: 1_250_000, requester: 'u5', age: 1, due: 4, stage: 1, stages: 3 },
  { id: 'a7', kind: 'leave', ref: 'LV-0882', title: tri('مرخصی دو هفته‌ای سرپرست کارگاه', 'Two-week leave — site supervisor', 'Congé deux semaines — chef de chantier'), project: null, amount: null, requester: 'u10', age: 1, due: 5, stage: 1, stages: 1 },
  { id: 'a8', kind: 'po', ref: 'PO-2026-1940', title: tri('سفارش خرید فولاد ساختمانی', 'Purchase order — structural steel', 'Commande — acier de charpente'), project: 'p4', amount: 742_000, requester: 'u6', age: 0, due: 2, stage: 1, stages: 2 },
];

/* notifications and activity */
export const ACTIVITY = [
  { who: 'u3', what: tri('برنامه‌ی زمانی RF-2041 را به‌روز کرد؛ پایان ۶ روز جلو رفت', 'updated the RF-2041 schedule; finish moved 6 days later', 'a mis à jour le planning RF-2041 ; fin décalée de 6 jours'), when: 12 },
  { who: 'u7', what: tri('گزارش رویداد نزدیک‌به‌حادثه در PC-0907 ثبت کرد', 'reported a near miss on PC-0907', 'a déclaré un presque-accident sur PC-0907'), when: 38 },
  { who: 'u6', what: tri('سفارش PO-2026-1940 را برای تأیید فرستاد', 'sent PO-2026-1940 for approval', 'a soumis PO-2026-1940 à approbation'), when: 64 },
  { who: 'u4', what: tri('گزارش روزانه‌ی ۱۴۰۵/۰۹/۰۵ را تأیید کرد', 'approved the daily report of 26 Nov', 'a approuvé le rapport journalier du 26 nov.'), when: 140 },
  { who: 'u5', what: tri('صورت‌وضعیت ۹ کارفرما را ارسال کرد', 'submitted interim statement 9 to the client', 'a envoyé la situation 9 au client'), when: 300 },
];

export const MODULE_KEYS = ['project-controls', 'site', 'engineering', 'procurement', 'inventory', 'contracts', 'finance', 'hr', 'hse-quality', 'risk', 'equipment', 'correspondence', 'manufacturing', 'sales', 'analytics', 'company-management'] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];
export const MODULE_NAMES: Record<ModuleKey, Tri> = {
  'project-controls': tri('کنترل پروژه', 'Project controls', 'Contrôle de projet'),
  site: tri('کارگاه و گزارش روزانه', 'Site and daily reports', 'Chantier et rapports'),
  engineering: tri('مهندسی و مدارک', 'Engineering documents', 'Documents d’ingénierie'),
  procurement: tri('خرید', 'Procurement', 'Achats'),
  inventory: tri('انبار و موجودی', 'Inventory', 'Stocks'),
  contracts: tri('قراردادها', 'Contracts', 'Contrats'),
  finance: tri('مالی و حسابداری', 'Finance and accounting', 'Finance et comptabilité'),
  hr: tri('منابع انسانی', 'Human resources', 'Ressources humaines'),
  'hse-quality': tri('HSE و کیفیت', 'HSE and quality', 'HSE et qualité'),
  risk: tri('ریسک و ایمنی فرایند', 'Risk and process safety', 'Risques et sécurité procédés'),
  equipment: tri('دارایی و نگهداری', 'Assets and maintenance', 'Actifs et maintenance'),
  correspondence: tri('مکاتبات', 'Correspondence', 'Correspondance'),
  manufacturing: tri('تولید', 'Manufacturing', 'Production'),
  sales: tri('فروش و CRM', 'Sales and CRM', 'Ventes et CRM'),
  analytics: tri('تحلیل داده', 'Analytics', 'Analytique'),
  'company-management': tri('مدیریت شرکت', 'Company management', 'Gestion d’entreprise'),
};
/* what this sample company subscribes to; the rest is shown as available to add, never as active */
export const ENTITLED: ModuleKey[] = ['project-controls', 'site', 'engineering', 'procurement', 'contracts', 'finance', 'hr', 'hse-quality', 'risk', 'correspondence'];
