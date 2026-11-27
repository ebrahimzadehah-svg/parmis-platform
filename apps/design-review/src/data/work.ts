/* Synthetic working data for the home, launcher, project and approval screens. Invented, deterministic, and shared by
   both alternatives. Nothing here comes from a real company. "Today" in the preview is 27 Nov 2026. */
import type { LucideIcon } from 'lucide-react';
import {
  BarChart3, Boxes, BriefcaseBusiness, Building, CalendarRange, Factory, FileStack, HardHat, Handshake, Landmark, Mail, ShieldAlert,
  ShieldCheck, ShoppingCart, Users, Wrench,
} from 'lucide-react';
import { tri, type Tri } from '../lib/i18n';
import type { ApprovalKind, ModuleKey } from './core';

export const TODAY = '2026-11-27';
export const addDays = (iso: string, d: number) => {
  const x = new Date(`${iso}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + d);
  return x.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000);

/* ------------------------------------------------------------------ module catalogue (launcher) */

export type Family = 'projects' | 'ops' | 'finance' | 'safety' | 'engineering' | 'intelligence';
export const FAMILIES: { key: Family; label: Tri }[] = [
  { key: 'projects', label: tri('پروژه‌ها', 'Projects', 'Projets') },
  { key: 'ops', label: tri('عملیات و زنجیره‌ی تأمین', 'Operations and supply chain', 'Opérations et chaîne logistique') },
  { key: 'finance', label: tri('مالی و منابع انسانی', 'Finance and people', 'Finance et personnel') },
  { key: 'safety', label: tri('ایمنی و ریسک', 'Safety and risk', 'Sécurité et risques') },
  { key: 'engineering', label: tri('مهندسی و مدارک', 'Engineering and documents', 'Ingénierie et documents') },
  { key: 'intelligence', label: tri('هوش تجاری', 'Intelligence', 'Intelligence') },
];

export interface ModuleMeta { family: Family; icon: LucideIcon; desc: Tri; soon?: boolean }
export const MODULE_META: Record<ModuleKey, ModuleMeta> = {
  'project-controls': { family: 'projects', icon: CalendarRange, desc: tri('برنامه‌ی زمانی، WBS، پیشرفت و ارزش کسب‌شده', 'Schedule, WBS, progress and earned value', 'Planning, WBS, avancement et valeur acquise') },
  site: { family: 'projects', icon: HardHat, desc: tri('گزارش روزانه، نیروی کار، آب‌وهوا و عکس کارگاه', 'Daily reports, manpower, weather and site photos', 'Rapports journaliers, effectifs, météo et photos') },
  contracts: { family: 'projects', icon: Handshake, desc: tri('قرارداد، صورت‌وضعیت و دستور تغییر', 'Contracts, interim statements and variations', 'Contrats, situations et avenants') },
  procurement: { family: 'ops', icon: ShoppingCart, desc: tri('درخواست، استعلام، سفارش خرید و پیگیری تحویل', 'Requests, RFQs, purchase orders and expediting', 'Demandes, appels d’offres, commandes et relances') },
  inventory: { family: 'ops', icon: Boxes, desc: tri('انبارها، ورود و خروج کالا و موجودی', 'Warehouses, receipts, issues and stock levels', 'Entrepôts, entrées, sorties et niveaux de stock') },
  equipment: { family: 'ops', icon: Wrench, desc: tri('دارایی‌ها، برنامه‌ی نگهداری و دستور کار', 'Assets, maintenance plans and work orders', 'Actifs, plans de maintenance et ordres de travail') },
  manufacturing: { family: 'ops', icon: Factory, desc: tri('برنامه‌ریزی تولید، BOM و کنترل کف کارگاه', 'Production planning, BOM and shop floor', 'Planification, nomenclatures et atelier'), soon: true },
  finance: { family: 'finance', icon: Landmark, desc: tri('دفتر کل، پرداخت، دریافت و بودجه', 'Ledger, payables, receivables and budgets', 'Grand livre, fournisseurs, clients et budgets') },
  hr: { family: 'finance', icon: Users, desc: tri('پرسنل، کارکرد، مرخصی و حقوق', 'People, timesheets, leave and payroll', 'Personnel, temps, congés et paie') },
  sales: { family: 'finance', icon: BriefcaseBusiness, desc: tri('مشتریان، فرصت‌ها، پیشنهاد قیمت و قرارداد فروش', 'Customers, opportunities, quotes and sales contracts', 'Clients, opportunités, devis et contrats'), soon: true },
  'company-management': { family: 'finance', icon: Building, desc: tri('ساختار سازمانی، شرکت‌ها و سیاست‌ها', 'Organisation, legal entities and policies', 'Organisation, entités et politiques') },
  'hse-quality': { family: 'safety', icon: ShieldCheck, desc: tri('رویداد، بازرسی، NCR و مجوز کار', 'Incidents, inspections, NCRs and permits to work', 'Incidents, inspections, NC et permis de travail') },
  risk: { family: 'safety', icon: ShieldAlert, desc: tri('ثبت ریسک، HAZOP، LOPA و اقدام‌ها', 'Risk register, HAZOP, LOPA and actions', 'Registre des risques, HAZOP, LOPA et actions') },
  engineering: { family: 'engineering', icon: FileStack, desc: tri('مدارک، بازنگری‌ها، ترانسمیتال و نظر کارفرما', 'Documents, revisions, transmittals and client comments', 'Documents, révisions, transmissions et commentaires') },
  correspondence: { family: 'engineering', icon: Mail, desc: tri('نامه‌های وارده و صادره با پیگیری پاسخ', 'Incoming and outgoing letters with reply tracking', 'Courriers entrants et sortants avec suivi') },
  analytics: { family: 'intelligence', icon: BarChart3, desc: tri('گزارش‌ساز، داشبورد اختصاصی و صدور داده', 'Report builder, custom dashboards and data export', 'Générateur de rapports, tableaux et export'), soon: true },
};

/* ------------------------------------------------------------------ home: this week, alerts */

export interface WeekItem { id: string; day: number; kind: 'milestone' | 'activity' | 'meeting' | 'inspection'; title: Tri; project: string; critical?: boolean }
export const WEEK: WeekItem[] = [
  { id: 'w1', day: 0, kind: 'meeting', title: tri('جلسه‌ی پیشرفت هفتگی با کارفرما', 'Weekly progress meeting with client', 'Réunion d’avancement hebdomadaire'), project: 'p1' },
  { id: 'w2', day: 1, kind: 'inspection', title: tri('بازرسی جوش لوله‌ی ۱۸ اینچ، کیلومتر ۴۲', 'Weld inspection, KP 42', 'Inspection soudure, PK 42'), project: 'p2' },
  { id: 'w3', day: 2, kind: 'activity', title: tri('شروع نصب مبدل E-204', 'Start installing exchanger E-204', 'Début pose échangeur E-204'), project: 'p1', critical: true },
  { id: 'w4', day: 3, kind: 'milestone', title: tri('تحویل مبدل‌های حرارتی', 'Heat exchangers delivered', 'Livraison échangeurs'), project: 'p1', critical: true },
  { id: 'w5', day: 4, kind: 'activity', title: tri('آزمون هیدرواستاتیک T-3', 'Tank T-3 hydrotest', 'Épreuve hydraulique T-3'), project: 'p5' },
  { id: 'w6', day: 6, kind: 'milestone', title: tri('اتمام سازه‌ی بلوک A', 'Block A structures complete', 'Structures bloc A terminées'), project: 'p4' },
];

export type AlertKind = 'late' | 'ncr' | 'docs' | 'budget';
export interface AlertItem { id: string; kind: AlertKind; count: number; title: Tri; project: string; module: ModuleKey }
export const ALERTS: AlertItem[] = [
  { id: 'x1', kind: 'late', count: 4, title: tri('فعالیت بحرانی با تأخیر', 'late critical activities', 'activités critiques en retard'), project: 'p3', module: 'project-controls' },
  { id: 'x2', kind: 'ncr', count: 3, title: tri('NCR باز بیش از ۱۴ روز', 'NCRs open more than 14 days', 'NC ouvertes depuis plus de 14 jours'), project: 'p1', module: 'hse-quality' },
  { id: 'x3', kind: 'docs', count: 9, title: tri('مدرک منتظر پاسخ کارفرما', 'documents awaiting client response', 'documents en attente du client'), project: 'p1', module: 'engineering' },
  { id: 'x4', kind: 'budget', count: 2, title: tri('بسته‌ی هزینه بالای بودجه', 'cost packages over budget', 'lots de coûts au-dessus du budget'), project: 'p5', module: 'finance' },
];

/* portfolio S-curve: cumulative earned value in € million, all five projects */
export const PORTFOLIO = (() => {
  const months = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'];
  const plan = months.map((_, i) => Math.round((216.8 / (1 + Math.exp(-(i - 6.5) / 2.6))) * 10) / 10);
  const actual = plan.map((p, i) => (i <= 10 ? Math.round(p * (1 - 0.006 * i) * 10) / 10 : undefined));
  return { months, plan, actual };
})();

/* ------------------------------------------------------------------ project RF-2041 */

export interface Milestone { id: string; name: Tri; baseline: string; forecast: string; done?: boolean }
export const MILESTONES: Milestone[] = [
  { id: 'm1', name: tri('شروع کار', 'Kick-off', 'Lancement'), baseline: '2026-01-10', forecast: '2026-01-10', done: true },
  { id: 'm2', name: tri('تأیید طراحی پایه', 'Basic design approved', 'Ingénierie de base approuvée'), baseline: '2026-03-20', forecast: '2026-03-27', done: true },
  { id: 'm3', name: tri('سفارش اقلام طویل‌المدت', 'Long-lead items ordered', 'Articles longs délais commandés'), baseline: '2026-05-15', forecast: '2026-05-12', done: true },
  { id: 'm4', name: tri('توقف واحد', 'Unit shutdown', 'Arrêt de l’unité'), baseline: '2026-09-01', forecast: '2026-09-08', done: true },
  { id: 'm5', name: tri('تحویل مبدل‌های حرارتی', 'Heat exchangers delivered', 'Livraison échangeurs'), baseline: '2026-11-24', forecast: '2026-12-04' },
  { id: 'm6', name: tri('اتمام مکانیکی', 'Mechanical completion', 'Achèvement mécanique'), baseline: '2027-02-28', forecast: '2027-03-12' },
  { id: 'm7', name: tri('راه‌اندازی', 'Start-up', 'Démarrage'), baseline: '2027-04-15', forecast: '2027-04-26' },
  { id: 'm8', name: tri('تحویل نهایی', 'Final handover', 'Réception finale'), baseline: '2027-05-30', forecast: '2027-06-05' },
];

export interface CritAct { code: string; name: Tri; wbs: string; owner: string; float: number; finish: string; forecast: string; progress: number }
export const CRITICAL: CritAct[] = [
  { code: 'A-2310', name: tri('نصب مبدل‌های E-201 تا E-206', 'Install exchangers E-201 to E-206', 'Pose échangeurs E-201 à E-206'), wbs: '3.2.1', owner: 'u4', float: 0, finish: '2026-12-10', forecast: '2026-12-16', progress: 0.35 },
  { code: 'A-2335', name: tri('لوله‌کشی خط بالاسری ستون', 'Column overhead piping', 'Tuyauterie de tête de colonne'), wbs: '3.3.4', owner: 'u10', float: 0, finish: '2026-12-22', forecast: '2026-12-28', progress: 0.18 },
  { code: 'A-1980', name: tri('ساخت پیش‌ساخته‌ی اسپول‌ها', 'Spool prefabrication', 'Préfabrication des spools'), wbs: '3.3.1', owner: 'u10', float: 2, finish: '2026-12-01', forecast: '2026-12-03', progress: 0.82 },
  { code: 'A-2402', name: tri('کابل‌کشی ابزار دقیق', 'Instrument cabling', 'Câblage instrumentation'), wbs: '3.5.2', owner: 'u4', float: 3, finish: '2027-01-14', forecast: '2027-01-16', progress: 0.05 },
  { code: 'A-2120', name: tri('تعویض سینی‌های ستون C-101', 'Replace C-101 column trays', 'Remplacement plateaux C-101'), wbs: '3.1.3', owner: 'u8', float: 0, finish: '2026-11-30', forecast: '2026-12-02', progress: 0.9 },
];

export interface CbsRow { code: string; name: Tri; budget: number; actual: number; committed: number }
export const CBS: CbsRow[] = [
  { code: '10', name: tri('مهندسی', 'Engineering', 'Ingénierie'), budget: 5_800_000, actual: 5_420_000, committed: 5_610_000 },
  { code: '20', name: tri('تجهیزات', 'Equipment', 'Équipements'), budget: 17_900_000, actual: 11_300_000, committed: 16_850_000 },
  { code: '30', name: tri('مصالح عمده', 'Bulk materials', 'Matériaux vrac'), budget: 7_400_000, actual: 4_150_000, committed: 6_020_000 },
  { code: '40', name: tri('ساخت و نصب', 'Construction', 'Construction'), budget: 12_600_000, actual: 5_900_000, committed: 8_400_000 },
  { code: '50', name: tri('راه‌اندازی', 'Commissioning', 'Mise en service'), budget: 2_100_000, actual: 120_000, committed: 380_000 },
  { code: '90', name: tri('اقتضائی', 'Contingency', 'Provisions'), budget: 2_800_000, actual: 640_000, committed: 640_000 },
];

export interface RiskItem { id: string; title: Tri; p: number; i: number; owner: string }
export const RISKS: RiskItem[] = [
  { id: 'R-07', title: tri('تأخیر حمل مبدل‌ها از بندر', 'Exchanger shipment delayed at port', 'Retard expédition échangeurs au port'), p: 4, i: 4, owner: 'u6' },
  { id: 'R-11', title: tri('کمبود جوشکار دارای گواهی', 'Shortage of certified welders', 'Manque de soudeurs qualifiés'), p: 3, i: 4, owner: 'u10' },
  { id: 'R-03', title: tri('تغییر الزامات کارفرما در مسیر لوله', 'Client changes piping route', 'Le client modifie le tracé'), p: 3, i: 3, owner: 'u3' },
  { id: 'R-14', title: tri('خوردگی بیش از انتظار پوسته‌ی ستون', 'Worse-than-expected shell corrosion', 'Corrosion de virole supérieure aux prévisions'), p: 2, i: 5, owner: 'u8' },
  { id: 'R-09', title: tri('بارندگی در دوره‌ی بالابری', 'Rain during heavy lifts', 'Pluie pendant les levages'), p: 3, i: 2, owner: 'u4' },
  { id: 'R-16', title: tri('نوسان نرخ ارز در خرید محلی', 'Currency swings on local purchases', 'Variations de change achats locaux'), p: 4, i: 2, owner: 'u5' },
  { id: 'R-02', title: tri('تأخیر مجوز کار گرم', 'Hot-work permit delays', 'Retards permis de travail à chaud'), p: 2, i: 3, owner: 'u7' },
];

export const DAILY = {
  date: '2026-11-26', by: 'u4', approvedBy: 'u1',
  weather: { temp: 19, wind: 14, cond: tri('آفتابی، کمی ابری', 'Sunny, light cloud', 'Ensoleillé, quelques nuages') },
  manpower: [
    { trade: tri('جوشکار', 'Welders', 'Soudeurs'), n: 34 }, { trade: tri('لوله‌کش', 'Pipe fitters', 'Tuyauteurs'), n: 28 },
    { trade: tri('برق و ابزار دقیق', 'E&I', 'Élec. et instrum.'), n: 17 }, { trade: tri('داربست', 'Scaffolders', 'Échafaudeurs'), n: 12 },
    { trade: tri('سایر', 'Other', 'Autres'), n: 21 },
  ],
  equipment: 9, hours: 1_008, incidents: 0, photos: 14,
  note: tri('سینی‌های ۱ تا ۱۸ ستون C-101 نصب شد. بالابری E-201 به دلیل باد برای فردا برنامه‌ریزی شد.', 'Trays 1–18 of column C-101 installed. E-201 lift rescheduled to tomorrow due to wind.', 'Plateaux 1 à 18 de C-101 posés. Levage E-201 reporté à demain (vent).'),
};

export interface DocWait { ref: string; title: Tri; rev: string; sent: string; due: string; discipline: Tri }
export const DOCS_WAITING: DocWait[] = [
  { ref: 'RF-PI-DW-2210', title: tri('ایزومتریک خط بالاسری', 'Overhead line isometrics', 'Isométriques ligne de tête'), rev: 'C', sent: '2026-11-06', due: '2026-11-20', discipline: tri('لوله‌کشی', 'Piping', 'Tuyauterie') },
  { ref: 'RF-ME-DS-0412', title: tri('برگه‌ی مشخصات مبدل E-204', 'E-204 exchanger datasheet', 'Fiche technique E-204'), rev: 'B', sent: '2026-11-14', due: '2026-11-28', discipline: tri('مکانیک', 'Mechanical', 'Mécanique') },
  { ref: 'RF-IN-IL-0090', title: tri('فهرست ابزار دقیق', 'Instrument index', 'Liste des instruments'), rev: 'D', sent: '2026-11-18', due: '2026-12-02', discipline: tri('ابزار دقیق', 'Instrumentation', 'Instrumentation') },
  { ref: 'RF-PR-PF-0003', title: tri('نمودار جریان فرایند واحد ۲', 'Unit 2 process flow diagram', 'Schéma de procédé unité 2'), rev: '2', sent: '2026-11-21', due: '2026-12-05', discipline: tri('فرایند', 'Process', 'Procédés') },
];

export const TEAM: { id: string; role: Tri; site?: boolean }[] = [
  { id: 'u1', role: tri('مدیر پروژه', 'Project manager', 'Cheffe de projet') },
  { id: 'u3', role: tri('کنترل پروژه', 'Project controls', 'Contrôle de projet') },
  { id: 'u4', role: tri('مهندس کارگاه', 'Site engineer', 'Ingénieur chantier'), site: true },
  { id: 'u10', role: tri('سرپرست کارگاه', 'Site supervisor', 'Chef de chantier'), site: true },
  { id: 'u8', role: tri('مهندس فرایند', 'Process engineer', 'Ingénieur procédés') },
  { id: 'u6', role: tri('خرید', 'Procurement', 'Achats') },
  { id: 'u7', role: tri('HSE', 'HSE lead', 'Responsable HSE'), site: true },
];

/* ------------------------------------------------------------------ approval workspace details */

export interface StageDef { name: Tri; approver: string; limit?: number }
export interface Comment { who: string; when: string; text: Tri; kind: 'comment' | 'event' }
export interface ApprovalDetail { stages: StageDef[]; attachments: { name: string; size: string }[]; lowRisk: boolean; delegated?: boolean; thread: Comment[]; summary: Tri }

const STAGES: Record<ApprovalKind, (n: number) => StageDef[]> = {
  payment: (n) => [
    { name: tri('بررسی کنترل پروژه', 'Project controls check', 'Contrôle projet'), approver: 'u3' },
    { name: tri('مدیر پروژه', 'Project manager', 'Cheffe de projet'), approver: 'u1', limit: 500_000 },
    { name: tri('مدیرعامل', 'Managing director', 'Directeur général'), approver: 'u2' },
  ].slice(0, n),
  po: (n) => [
    { name: tri('مدیر پروژه', 'Project manager', 'Cheffe de projet'), approver: 'u1', limit: 500_000 },
    { name: tri('مدیر مالی', 'Finance manager', 'Responsable financière'), approver: 'u5' },
  ].slice(0, n),
  change: (n) => [
    { name: tri('مدیر پروژه', 'Project manager', 'Cheffe de projet'), approver: 'u1', limit: 500_000 },
    { name: tri('کمیته‌ی تغییر', 'Change board', 'Comité des modifications'), approver: 'u3' },
    { name: tri('کارفرما', 'Client', 'Client'), approver: 'u2' },
  ].slice(0, n),
  timesheet: () => [{ name: tri('مدیر پروژه', 'Project manager', 'Cheffe de projet'), approver: 'u1' }],
  document: (n) => [
    { name: tri('بررسی رشته', 'Discipline review', 'Revue discipline'), approver: 'u8' },
    { name: tri('تأیید مدیر پروژه', 'Project manager approval', 'Approbation cheffe de projet'), approver: 'u1' },
  ].slice(0, n),
  leave: () => [{ name: tri('مدیر مستقیم', 'Line manager', 'Responsable'), approver: 'u1' }],
};

export function approvalDetail(a: { id: string; kind: ApprovalKind; stages: number; amount: number | null; requester: string; age: number }): ApprovalDetail {
  const stages = STAGES[a.kind](a.stages);
  const atts: Record<ApprovalKind, { name: string; size: string }[]> = {
    payment: [{ name: 'IPC-07-signed.pdf', size: '2.4 MB' }, { name: 'measurement-sheet-07.xlsx', size: '310 KB' }, { name: 'retention-calc.pdf', size: '96 KB' }],
    po: [{ name: 'bid-tabulation.xlsx', size: '540 KB' }, { name: 'technical-evaluation.pdf', size: '1.1 MB' }],
    change: [{ name: 'VO-014-scope.pdf', size: '880 KB' }, { name: 'piping-reroute-sketch.dwg', size: '3.2 MB' }],
    timesheet: [{ name: 'timesheet-nov.csv', size: '42 KB' }],
    document: [{ name: 'P&ID-200-R2.pdf', size: '5.6 MB' }, { name: 'comment-sheet-R1.xlsx', size: '120 KB' }],
    leave: [],
  };
  const summaries: Record<ApprovalKind, Tri> = {
    payment: tri('صورت‌وضعیت ماه هفتم بر پایه‌ی صورت‌جلسه‌ی کارکرد تأییدشده؛ ۵٪ کسر حسن انجام کار اعمال شده است.', 'Month-7 statement based on the agreed measurement sheet; 5% retention applied.', 'Situation du mois 7 sur la base du métré validé ; retenue de 5 % appliquée.'),
    po: tri('پایین‌ترین پیشنهاد فنی‌پذیرفته از میان سه تأمین‌کننده؛ تحویل ۱۴ هفته.', 'Lowest technically acceptable bid of three suppliers; 14-week delivery.', 'Offre la moins-disante techniquement conforme sur trois ; livraison 14 semaines.'),
    change: tri('تغییر مسیر لوله به دلیل برخورد با سازه‌ی موجود؛ اثر زمانی ۴ روز روی مسیر غیربحرانی.', 'Piping reroute because of a clash with existing steel; 4-day impact on a non-critical path.', 'Déviation de tuyauterie due à un conflit avec la charpente ; impact de 4 jours hors chemin critique.'),
    timesheet: tri('۱۸۴ ساعت کار در کارگاه، شامل ۱۲ ساعت اضافه‌کار.', '184 site hours, including 12 hours of overtime.', '184 heures sur site, dont 12 heures supplémentaires.'),
    document: tri('نظرهای بازنگری ۱ کارفرما اعمال شده است؛ آماده‌ی صدور برای ساخت.', 'Client comments from revision 1 incorporated; ready to issue for construction.', 'Commentaires client de la révision 1 intégrés ; prêt pour émission BPE.'),
    leave: tri('۱۰ روز کاری؛ جانشین: آرش نوری.', '10 working days; cover: Arash Nouri.', '10 jours ouvrés ; remplaçant : Arash Nouri.'),
  };
  const thread: Comment[] = [
    { who: a.requester, when: addDays(TODAY, -a.age), kind: 'event', text: tri('برای تأیید فرستاد', 'submitted for approval', 'a soumis pour approbation') },
    ...(a.stages > 1 ? [{ who: stages[0]!.approver, when: addDays(TODAY, -Math.max(0, a.age - 1)), kind: 'event' as const, text: tri('مرحله‌ی ۱ را تأیید کرد', 'approved stage 1', 'a approuvé l’étape 1') }] : []),
    { who: 'u3', when: addDays(TODAY, -Math.max(0, a.age - 1)), kind: 'comment', text: tri('مقادیر با گزارش پیشرفت هفته‌ی ۴۷ هم‌خوان است.', 'Quantities match the week-47 progress report.', 'Les quantités correspondent au rapport de la semaine 47.') },
  ];
  return {
    stages, attachments: atts[a.kind], summary: summaries[a.kind], thread,
    lowRisk: a.kind === 'timesheet' || a.kind === 'leave' || (a.amount !== null && a.amount < 200_000 && a.kind !== 'change'),
    delegated: a.id === 'a5' || a.id === 'a4',
  };
}

export const KIND_LABEL: Record<ApprovalKind, Tri> = {
  payment: tri('پرداخت', 'Payment', 'Paiement'),
  po: tri('سفارش خرید', 'Purchase order', 'Commande'),
  change: tri('دستور تغییر', 'Change', 'Modification'),
  document: tri('مدرک', 'Document', 'Document'),
  timesheet: tri('کارکرد', 'Timesheet', 'Feuille de temps'),
  leave: tri('مرخصی', 'Leave', 'Congé'),
};
