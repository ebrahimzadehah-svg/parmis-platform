/* Design review 13 — the living module home (Design System v3, docs/design/VISUAL_AUDIT_1405-09-14.md). One template for
   every module: a hero in the module's own accent over a quiet geometric pattern, KPIs that count up with their trend,
   a ring for the one ratio that matters, the trend chart from the shared visualization layer, the work waiting, the
   module's sections and a live activity feed. The modules differ only by accent, icon and data, so PAX reads as one
   product while each module keeps an identity. Motion is short, eased and staggered, and switches off entirely under
   "reduce motion". */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDownRight, ArrowUpRight, BadgeCheck, Building2, FolderKanban, PackageCheck, PenTool, CalendarClock, ChevronLeft, ChevronRight, ClipboardCheck, FileCheck2, HardHat, Landmark,
  Plus, Receipt, ShieldAlert, Sparkles, Users, Wallet,
} from 'lucide-react';
import { cn, FlowDiagram, MoonGlyph, moonPhase, ProgressChart, Sparkline, SunGlyph, type FlowTone } from '@pax/ui';
import { Shell } from '../shell/shell';
import { useFmt, useL, tri, type Tri } from '../lib/i18n';
import { Av } from '../ui/kit';
import { usePrefs } from '../lib/prefs';

type ModKey = 'finance' | 'hse' | 'quality' | 'hr';
type Fmt = 'money' | 'num' | 'pct' | 'days';
interface Kpi { label: Tri; value: number; fmt: Fmt; delta: number; good: boolean; spark: number[] }
interface Mod {
  key: ModKey; accent: string; icon: typeof Landmark; title: Tri; tagline: Tri; action: Tri;
  kpis: Kpi[]; ring: { label: Tri; value: number; note: Tri; facts: { label: Tri; value: Tri; tone?: 'good' | 'bad' }[] };
  /** what flows into this module from the others (the branch diagram the owner liked, 1405/09/14) */
  links: { key: string; icon: typeof Landmark; label: Tri; sub: Tri; tone: FlowTone; badge?: number }[];
  trend: { title: Tri; xs: string[]; actual: number[]; planned: number[]; unit: Fmt };
  /** how this month's work moves to done: the whole, what started, what is done (Linear-inspired, the owner 1405/09/14) */
  progress: { title: Tri; labels: [Tri, Tri, Tri]; perLabel: Tri; scope0: number; scope1: number; started: number; done: number };
  work: { label: Tri; count: number; urgent?: boolean }[];
  sections: { label: Tri; items: Tri[]; icon: typeof Landmark }[];
  feed: { who: string; what: Tri; ago: number }[];
}

const MONTHS = ['2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'];
const MODS: Mod[] = [
  { key: 'finance', accent: '#168575', icon: Landmark, title: tri('مالی و حسابداری', 'Finance and accounting', 'Finance et comptabilité'), tagline: tri('سود سال از برنامه جلوتر است؛ ۲ پرداخت منتظر تأیید شماست.', 'The year\'s result is ahead of plan; 2 payments wait for your approval.', 'Le résultat de l\'année devance le plan ; 2 paiements attendent votre approbation.'), action: tri('سند تازه', 'New voucher', 'Nouvelle écriture'),
    kpis: [
      { label: tri('بانک و صندوق', 'Banks and cash', 'Banques et caisses'), value: 18_450_000_000, fmt: 'money', delta: 6.2, good: true, spark: [12, 13, 12.5, 14, 15.1, 16.8, 18.4] },
      { label: tri('طلب از مشتریان', 'Receivable', 'Créances'), value: 7_200_000_000, fmt: 'money', delta: -3.1, good: true, spark: [8.4, 8.1, 7.9, 7.7, 7.5, 7.4, 7.2] },
      { label: tri('بدهی به تأمین‌کنندگان', 'Payable', 'Dettes'), value: 3_100_000_000, fmt: 'money', delta: 4.0, good: false, spark: [2.6, 2.7, 2.8, 2.7, 2.9, 3.0, 3.1] },
      { label: tri('سود سال', 'Result of the year', 'Résultat'), value: 2_380_000_000, fmt: 'money', delta: 12.5, good: true, spark: [0.3, 0.7, 1.0, 1.3, 1.7, 2.0, 2.38] },
    ],
    ring: { label: tri('وصول مطالبات در موعد', 'Collected on time', 'Encaissé à temps'), value: 0.83, note: tri('هدف ۹۰٪', 'target 90%', 'cible 90 %'),
      facts: [{ label: tri('وصول‌شده این ماه', 'Collected this month', 'Encaissé ce mois'), value: tri('۴٫۱ میلیارد', '4.1bn', '4,1 Md') }, { label: tri('سررسید گذشته', 'Overdue', 'En retard'), value: tri('۱٫۲ میلیارد', '1.2bn', '1,2 Md'), tone: 'bad' }, { label: tri('میانگین روز وصول', 'Average days to collect', 'Délai moyen'), value: tri('۳۸ روز', '38 days', '38 j'), tone: 'good' }] },
    links: [
      { key: 'projects', icon: FolderKanban, label: tri('پروژه‌ها', 'Projects', 'Projets'), sub: tri('هزینه‌ی پروژه', 'Project costs', 'Coûts'), tone: 'indigo', badge: 6 },
      { key: 'procurement', icon: PackageCheck, label: tri('خرید و انبار', 'Procurement', 'Achats'), sub: tri('فاکتور تأمین‌کننده', 'Supplier invoices', 'Factures'), tone: 'yellow', badge: 3 },
      { key: 'hr', icon: Users, label: tri('منابع انسانی', 'HR', 'RH'), sub: tri('کارکرد برای حقوق', 'Time for payroll', 'Paie'), tone: 'teal' },
      { key: 'bank', icon: Building2, label: tri('بانک', 'Bank', 'Banque'), sub: tri('صورت‌حساب', 'Statements', 'Relevés'), tone: 'green' },
    ],
    trend: { title: tri('درآمد واقعی در برابر بودجه', 'Revenue against budget', 'Produits et budget'), xs: MONTHS, actual: [3.1, 3.4, 3.2, 3.9, 4.2, 4.6, 4.9], planned: [3.0, 3.3, 3.5, 3.7, 4.0, 4.2, 4.5], unit: 'num' },
    progress: { title: tri('اسناد این دوره', 'This period\'s vouchers', 'Écritures de la période'), labels: [tri('همه', 'All', 'Toutes'), tri('بررسی‌شده', 'Checked', 'Contrôlées'), tri('قطعی', 'Posted', 'Validées')], perLabel: tri('قطعی در روز', 'Posted that day', 'Validées ce jour'), scope0: 210, scope1: 320, started: 52, done: 248 },
    work: [{ label: tri('سند بررسی‌شده برای قطعی کردن', 'Checked vouchers to post', 'Pièces à valider'), count: 4 }, { label: tri('درخواست پرداخت برای تأیید', 'Payments to approve', 'Paiements à approuver'), count: 2, urgent: true }, { label: tri('مشتری با سررسید گذشته', 'Customers overdue', 'Clients en retard'), count: 3 }, { label: tri('دوره‌ی تمام‌شده‌ی باز', 'Ended periods still open', 'Périodes à clôturer'), count: 1 }],
    sections: [
      { icon: Receipt, label: tri('حسابداری', 'Accounting', 'Comptabilité'), items: [tri('اسناد', 'Vouchers', 'Écritures'), tri('سرفصل', 'Chart', 'Plan'), tri('بستن سال', 'Year end', 'Clôture')] },
      { icon: Wallet, label: tri('دریافت و پرداخت', 'Receipts and payments', 'Trésorerie'), items: [tri('خزانه', 'Treasury', 'Trésorerie'), tri('چک', 'Cheques', 'Chèques'), tri('تطبیق بانک', 'Reconciliation', 'Rapprochement')] },
      { icon: FileCheck2, label: tri('گزارش‌ها', 'Reports', 'États'), items: [tri('تراز', 'Trial balance', 'Balance'), tri('سود و زیان پروژه', 'Project P&L', 'Résultat par projet'), tri('اظهارنامه', 'Tax return', 'Déclaration')] },
    ],
    feed: [{ who: 'u3', what: tri('سند ۱۲۴ را قطعی کرد', 'posted voucher 124', 'a validé la pièce 124'), ago: 4 }, { who: 'u2', what: tri('فاکتور فروش ۵۸ را صادر کرد', 'issued sales invoice 58', 'a émis la facture 58'), ago: 26 }, { who: 'u5', what: tri('تطبیق بانک ملت را بست', 'closed the bank reconciliation', 'a terminé le rapprochement'), ago: 71 }] },
  { key: 'hse', accent: '#C2671B', icon: ShieldAlert, title: tri('ایمنی، بهداشت و محیط زیست', 'Health, safety and environment', 'Santé, sécurité, environnement'), tagline: tri('۴۲ روز بدون حادثه‌ی منجر به غیبت؛ یک بررسی از مهلت گذشته است.', '42 days without a lost-time injury; one investigation is overdue.', '42 jours sans accident avec arrêt ; une enquête est en retard.'), action: tri('گزارش رویداد', 'Report an event', 'Signaler'),
    kpis: [
      { label: tri('TRIR', 'TRIR', 'TRIR'), value: 0.82, fmt: 'num', delta: -18, good: true, spark: [1.4, 1.3, 1.1, 1.05, 0.95, 0.9, 0.82] },
      { label: tri('روز بدون حادثه', 'Days without LTI', 'Jours sans arrêt'), value: 42, fmt: 'days', delta: 0, good: true, spark: [5, 12, 19, 26, 33, 38, 42] },
      { label: tri('مشاهده‌های ایمنی', 'Safety observations', 'Observations'), value: 316, fmt: 'num', delta: 22, good: true, spark: [180, 210, 230, 250, 270, 290, 316] },
      { label: tri('اقدام‌های باز', 'Open actions', 'Actions ouvertes'), value: 17, fmt: 'num', delta: -9, good: true, spark: [28, 25, 24, 22, 20, 19, 17] },
    ],
    ring: { label: tri('رعایت مهلت رویه‌ها', 'Procedures on time', 'Procédures à temps'), value: 0.71, note: tri('۱۰ از ۱۴', '10 of 14', '10 sur 14'),
      facts: [{ label: tri('ساعت کار بی‌حادثه', 'Safe hours worked', 'Heures sans accident'), value: tri('۲۱۸ هزار', '218k', '218 k'), tone: 'good' }, { label: tri('بررسی گذشته از مهلت', 'Investigations overdue', 'Enquêtes en retard'), value: tri('۱', '1', '1'), tone: 'bad' }, { label: tri('بازدید این ماه', 'Inspections this month', 'Inspections du mois'), value: tri('۲۴', '24', '24') }] },
    links: [
      { key: 'site', icon: HardHat, label: tri('کارگاه', 'Site', 'Chantier'), sub: tri('گزارش روزانه', 'Daily reports', 'Rapports'), tone: 'yellow', badge: 2 },
      { key: 'quality', icon: BadgeCheck, label: tri('کیفیت', 'Quality', 'Qualité'), sub: tri('اقدام مشترک', 'Shared actions', 'Actions'), tone: 'indigo' },
      { key: 'hr', icon: Users, label: tri('منابع انسانی', 'HR', 'RH'), sub: tri('آموزش و صلاحیت', 'Training', 'Formation'), tone: 'teal' },
    ],
    trend: { title: tri('شاخص فراوانی حادثه (TRIR)', 'Incident rate (TRIR)', 'Taux d\'incidents (TRIR)'), xs: MONTHS, actual: [1.4, 1.3, 1.1, 1.05, 0.95, 0.9, 0.82], planned: [1.2, 1.15, 1.1, 1.05, 1.0, 0.95, 0.9], unit: 'num' },
    progress: { title: tri('اقدام‌های اصلاحی این ماه', 'This month\'s corrective actions', 'Actions correctives du mois'), labels: [tri('همه', 'All', 'Toutes'), tri('در جریان', 'Under way', 'En cours'), tri('بسته‌شده', 'Closed', 'Clôturées')], perLabel: tri('بسته‌شده در روز', 'Closed that day', 'Clôturées ce jour'), scope0: 24, scope1: 32, started: 5, done: 25 },
    work: [{ label: tri('بررسی گذشته از مهلت', 'Investigation overdue', 'Enquête en retard'), count: 1, urgent: true }, { label: tri('رویداد برای طبقه‌بندی', 'Events to classify', 'Événements à classer'), count: 3 }, { label: tri('اقدام برای تأیید اثربخشی', 'Actions to verify', 'Actions à vérifier'), count: 5 }],
    sections: [
      { icon: ShieldAlert, label: tri('رویدادها', 'Events', 'Événements'), items: [tri('حادثه‌ها', 'Incidents', 'Incidents'), tri('مشاهده‌ها', 'Observations', 'Observations'), tri('بررسی', 'Investigations', 'Enquêtes')] },
      { icon: ClipboardCheck, label: tri('پیشگیری', 'Prevention', 'Prévention'), items: [tri('درس‌آموخته', 'Lessons', 'Retours'), tri('اقدام‌ها', 'Actions', 'Actions'), tri('بازدید', 'Inspections', 'Inspections')] },
      { icon: FileCheck2, label: tri('گزارش‌ها', 'Reports', 'Rapports'), items: [tri('شاخص‌ها', 'Indicators', 'Indicateurs'), tri('رعایت رویه‌ها', 'Compliance', 'Conformité')] },
    ],
    feed: [{ who: 'u4', what: tri('شبه‌حادثه در کارگاه A را گزارش کرد', 'reported a near miss on site A', 'a signalé un presque-accident'), ago: 9 }, { who: 'u1', what: tri('بررسی INC-031 را بست', 'closed investigation INC-031', 'a clôturé l\'enquête INC-031'), ago: 45 }, { who: 'u6', what: tri('درس‌آموخته‌ی کار در ارتفاع را منتشر کرد', 'published a lesson on work at height', 'a publié un retour d\'expérience'), ago: 120 }] },
  { key: 'quality', accent: '#2F6FDB', icon: BadgeCheck, title: tri('کنترل و تضمین کیفیت', 'Quality control and assurance', 'Contrôle et assurance qualité'), tagline: tri('نرخ پذیرش بازرسی‌ها ۹۴٪ است؛ ۲ عدم‌انطباق منتظر تصمیم است.', 'Inspections pass at 94%; 2 nonconformities wait for a decision.', '94 % des contrôles passent ; 2 non-conformités attendent une décision.'), action: tri('بازرسی تازه', 'New inspection', 'Nouveau contrôle'),
    kpis: [
      { label: tri('پذیرش بازرسی‌ها', 'First-pass yield', 'Taux de conformité'), value: 0.94, fmt: 'pct', delta: 2.1, good: true, spark: [0.88, 0.9, 0.9, 0.91, 0.92, 0.93, 0.94] },
      { label: tri('عدم‌انطباق باز', 'Open NCRs', 'NC ouvertes'), value: 9, fmt: 'num', delta: -25, good: true, spark: [16, 15, 14, 12, 11, 10, 9] },
      { label: tri('میانگین بستن', 'Mean time to close', 'Délai moyen'), value: 11, fmt: 'days', delta: -8, good: true, spark: [18, 16, 15, 14, 13, 12, 11] },
      { label: tri('ممیزی‌های امسال', 'Audits this year', 'Audits'), value: 6, fmt: 'num', delta: 0, good: true, spark: [1, 2, 2, 3, 4, 5, 6] },
    ],
    ring: { label: tri('چک‌لیست‌های کامل', 'Checklists complete', 'Listes complètes'), value: 0.88, note: tri('۲۲ از ۲۵', '22 of 25', '22 sur 25'),
      facts: [{ label: tri('بازرسی این ماه', 'Inspections this month', 'Contrôles du mois'), value: tri('۵۱', '51', '51') }, { label: tri('رد شده', 'Rejected', 'Refusés'), value: tri('۳', '3', '3'), tone: 'bad' }, { label: tri('ممیزی بعدی', 'Next audit', 'Prochain audit'), value: tri('۱۲ روز', '12 days', '12 j') }] },
    links: [
      { key: 'docs', icon: PenTool, label: tri('مهندسی و مدارک', 'Engineering', 'Ingénierie'), sub: tri('نقشه‌ی مرجع', 'Reference drawings', 'Plans'), tone: 'indigo' },
      { key: 'procurement', icon: PackageCheck, label: tri('خرید و انبار', 'Procurement', 'Achats'), sub: tri('بازرسی ورود کالا', 'Receiving inspection', 'Réception'), tone: 'yellow', badge: 4 },
      { key: 'projects', icon: FolderKanban, label: tri('پروژه‌ها', 'Projects', 'Projets'), sub: tri('نقطه‌ی توقف', 'Hold points', 'Points d\'arrêt'), tone: 'teal' },
    ],
    trend: { title: tri('عدم‌انطباق‌های باز', 'Open nonconformities', 'Non-conformités ouvertes'), xs: MONTHS, actual: [16, 15, 14, 12, 11, 10, 9], planned: [15, 14, 13, 12, 11, 10, 9], unit: 'num' },
    progress: { title: tri('بازرسی‌های این ماه', 'This month\'s inspections', 'Contrôles du mois'), labels: [tri('برنامه', 'Planned', 'Prévus'), tri('شروع‌شده', 'Started', 'Commencés'), tri('پذیرفته', 'Passed', 'Conformes')], perLabel: tri('پذیرفته در روز', 'Passed that day', 'Conformes ce jour'), scope0: 60, scope1: 74, started: 9, done: 51 },
    work: [{ label: tri('عدم‌انطباق برای تصمیم', 'NCRs to decide', 'NC à décider'), count: 2, urgent: true }, { label: tri('نقطه‌ی توقف برای آزادسازی', 'Hold points to release', 'Points d\'arrêt'), count: 4 }],
    sections: [
      { icon: ClipboardCheck, label: tri('بازرسی', 'Inspection', 'Contrôle'), items: [tri('چک‌لیست‌ها', 'Checklists', 'Listes'), tri('ورود کالا', 'Receiving', 'Réception')] },
      { icon: BadgeCheck, label: tri('عدم‌انطباق', 'Nonconformity', 'Non-conformité'), items: [tri('NCR', 'NCRs', 'NC'), tri('اقدام اصلاحی', 'CAPA', 'CAPA')] },
      { icon: FileCheck2, label: tri('سیستم', 'System', 'Système'), items: [tri('ممیزی‌ها', 'Audits', 'Audits'), tri('قالب‌ها', 'Templates', 'Modèles')] },
    ],
    feed: [{ who: 'u2', what: tri('چک‌لیست بتن‌ریزی را تأیید کرد', 'approved the concrete checklist', 'a approuvé la liste béton'), ago: 12 }, { who: 'u5', what: tri('NCR-014 را باز کرد', 'opened NCR-014', 'a ouvert NC-014'), ago: 38 }] },
  { key: 'hr', accent: '#7559E0', icon: Users, title: tri('منابع انسانی', 'Human resources', 'Ressources humaines'), tagline: tri('حضور ماه آذر ۹۶٪ کامل است؛ ۳ روز ناهمخوان منتظر تصمیم است.', 'This month\'s attendance is 96% complete; 3 mismatched days wait for a decision.', 'Le pointage du mois est complet à 96 % ; 3 jours à arbitrer.'), action: tri('افزودن کارمند', 'Add an employee', 'Ajouter un salarié'),
    kpis: [
      { label: tri('کارکنان فعال', 'Active employees', 'Effectif'), value: 148, fmt: 'num', delta: 3.5, good: true, spark: [131, 134, 137, 140, 142, 145, 148] },
      { label: tri('حاضر امروز', 'Present today', 'Présents'), value: 0.92, fmt: 'pct', delta: 1.0, good: true, spark: [0.88, 0.9, 0.89, 0.91, 0.9, 0.91, 0.92] },
      { label: tri('ساعت اضافه‌کار ماه', 'Overtime this month', 'Heures sup.'), value: 412, fmt: 'num', delta: -6, good: true, spark: [520, 500, 480, 460, 440, 430, 412] },
      { label: tri('مرخصی در جریان', 'On leave', 'En congé'), value: 7, fmt: 'num', delta: 0, good: true, spark: [5, 6, 8, 7, 6, 8, 7] },
    ],
    ring: { label: tri('کارکرد ماه تأییدشده', 'Month approved', 'Mois approuvé'), value: 0.96, note: tri('۱۴۲ از ۱۴۸', '142 of 148', '142 sur 148'),
      facts: [{ label: tri('روز ناهمخوان', 'Mismatched days', 'Jours à arbitrer'), value: tri('۳', '3', '3'), tone: 'bad' }, { label: tri('مرخصی این ماه', 'Leave this month', 'Congés du mois'), value: tri('۴۶ روز', '46 days', '46 j') }, { label: tri('غیبت', 'Absence rate', 'Absentéisme'), value: tri('۱٫۸٪', '1.8%', '1,8 %'), tone: 'good' }] },
    links: [
      { key: 'site', icon: HardHat, label: tri('کارگاه', 'Site', 'Chantier'), sub: tri('ساعت‌زنی', 'Time clock', 'Badgeuse'), tone: 'yellow', badge: 3 },
      { key: 'finance', icon: Landmark, label: tri('مالی', 'Finance', 'Finance'), sub: tri('حقوق', 'Payroll', 'Paie'), tone: 'green' },
      { key: 'hse', icon: ShieldAlert, label: tri('ایمنی', 'HSE', 'HSE'), sub: tri('صلاحیت', 'Competence', 'Habilitations'), tone: 'indigo' },
    ],
    trend: { title: tri('ساعت کار در برابر برنامه‌ی شیفت', 'Hours worked against the shift plan', 'Heures et planning'), xs: MONTHS, actual: [24.1, 24.8, 25.2, 25.0, 25.9, 26.4, 26.8], planned: [24, 24.5, 25, 25.5, 26, 26.5, 27], unit: 'num' },
    progress: { title: tri('روزهای کارکرد این ماه', 'This month\'s working days', 'Jours travaillés du mois'), labels: [tri('همه', 'All', 'Tous'), tri('ثبت‌شده', 'Entered', 'Saisis'), tri('تأییدشده', 'Approved', 'Approuvés')], perLabel: tri('تأیید در روز', 'Approved that day', 'Approuvés ce jour'), scope0: 3100, scope1: 3256, started: 410, done: 2380 },
    work: [{ label: tri('روز ناهمخوان برای تصمیم', 'Mismatched days to decide', 'Jours à arbitrer'), count: 3, urgent: true }, { label: tri('درخواست مرخصی', 'Leave requests', 'Demandes de congé'), count: 6 }, { label: tri('ماه برای تأیید حقوق', 'Months to certify for payroll', 'Mois à certifier'), count: 2 }],
    sections: [
      { icon: Users, label: tri('کارکنان', 'People', 'Personnel'), items: [tri('پرونده‌ها', 'Records', 'Dossiers'), tri('قراردادها', 'Contracts', 'Contrats')] },
      { icon: CalendarClock, label: tri('زمان', 'Time', 'Temps'), items: [tri('حضور و غیاب', 'Attendance', 'Pointage'), tri('شیفت‌ها', 'Shifts', 'Équipes'), tri('مرخصی', 'Leave', 'Congés')] },
      { icon: HardHat, label: tri('کارگاه', 'Site', 'Chantier'), items: [tri('ثبت روزانه', 'Daily entry', 'Saisie'), tri('ساعت‌زنی', 'Time clock', 'Badgeuse')] },
    ],
    feed: [{ who: 'u6', what: tri('ماه آبان را برای حقوق تأیید کرد', 'certified November for payroll', 'a certifié novembre'), ago: 15 }, { who: 'u1', what: tri('مرخصی ۳ روزه را تأیید کرد', 'approved a 3-day leave', 'a approuvé un congé'), ago: 52 }] },
];
const NEW_EVENTS: Record<ModKey, Tri[]> = {
  finance: [tri('دریافت از کارفرما را ثبت کرد', 'recorded a client receipt', 'a enregistré un encaissement'), tri('دسته‌ی پرداخت ۹ را ساخت', 'created payment batch 9', 'a créé le lot 9')],
  hse: [tri('مشاهده‌ی ایمنی تازه ثبت کرد', 'logged a safety observation', 'a saisi une observation'), tri('اقدام ACT-77 را تأیید کرد', 'verified action ACT-77', 'a vérifié l\'action ACT-77')],
  quality: [tri('نقطه‌ی توقف را آزاد کرد', 'released a hold point', 'a levé un point d\'arrêt'), tri('رسید کالا را بازرسی کرد', 'inspected a delivery', 'a contrôlé une réception')],
  hr: [tri('روز ناهمخوان را تصمیم گرفت', 'decided a mismatched day', 'a arbitré un jour'), tri('فایل ساعت‌زنی را وارد کرد', 'imported the time-clock file', 'a importé la badgeuse')],
};

/* a month of daily progress toward this period's total: an S-shaped advance, the scope grows early, today is day 13 */
const DAYS = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 10, 22 + i)).toISOString().slice(0, 10));
const TODAY = 12;
function progressSeries(p: Mod['progress']) {
  const ease = (k: number) => k * k * (3 - 2 * k);
  const scope = DAYS.map((_, i) => Math.round(p.scope0 + (p.scope1 - p.scope0) * ease(Math.min(1, i / 9))));
  const done = DAYS.map((_, i) => (i > TODAY ? null : Math.round(p.done * ease(i / TODAY))));
  const started = done.map((d, i) => (d === null ? null : Math.round(d + p.started * ease(Math.min(1, i / 5)))));
  const per = done.map((d, i) => (d === null || i === 0 ? null : Math.max(0, d - (done[i - 1] ?? 0))));
  return { scope, started, done, per: per.map((v, i) => (i % 3 === 0 ? v : null)) };
}

/* the reader asked the system for less motion */
function useReducedMotion() {
  const [r, setR] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const m = window.matchMedia('(prefers-reduced-motion: reduce)'); const h = () => setR(m.matches); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, []);
  return r;
}
/* a number that counts up to its value (ease-out, 900 ms), once per value */
function CountUp({ value, format }: { value: number; format: (v: number) => string }) {
  const reduced = useReducedMotion();
  const [v, setV] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) { setV(value); return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 900); setV(value * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return <span className="num">{format(v)}</span>;
}
/* a ring for the one ratio that matters, drawn on arrival */
function Ring({ value, accent, label, note }: { value: number; accent: string; label: string; note: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(value)); return () => cancelAnimationFrame(id); }, [value]);
  const fmt = useFmt(); const r = 52; const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-5">
      <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={`${label} ${fmt.pct(value)}`} className="shrink-0 -rotate-90">
        <circle cx="66" cy="66" r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
        <circle cx="66" cy="66" r={r} fill="none" stroke={accent} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - shown)} className="pax-ring" />
      </svg>
      <div className="min-w-0"><div className="num text-[28px] font-[510] tracking-[-0.02em]">{fmt.pct(value)}</div><div className="text-sm text-fg">{label}</div><div className="text-xs text-fg-2">{note}</div></div>
    </div>
  );
}
const rise = (i: number): CSSProperties => ({ animationDelay: `${60 + i * 55}ms` });

/* The owner (1405/09/14): instead of a glow, a small sun by day, a sunset at dusk and a moon at night, with the time.
   The time that matters: the reader's own, and the other place the company works in (Tehran and Paris), so a manager
   in Paris knows what time it is on the Iranian site. Quiet, small, updated every half minute. */
const SKY_NAMES: Record<string, Tri> = {
  new: tri('ماه نو', 'New moon', 'Nouvelle lune'), 'waxing-crescent': tri('هلال رو به رشد', 'Waxing crescent', 'Premier croissant'), 'first-quarter': tri('تربیع اول', 'First quarter', 'Premier quartier'),
  'waxing-gibbous': tri('رو به بدر', 'Waxing gibbous', 'Gibbeuse croissante'), full: tri('ماه کامل', 'Full moon', 'Pleine lune'), 'waning-gibbous': tri('پس از بدر', 'Waning gibbous', 'Gibbeuse décroissante'),
  'last-quarter': tri('تربیع دوم', 'Last quarter', 'Dernier quartier'), 'waning-crescent': tri('هلال رو به کاهش', 'Waning crescent', 'Dernier croissant'),
};

function DayClock() {
  const { t, L, lang } = useL();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(id); }, []);
  const loc = lang === 'fa' ? 'fa-IR-u-nu-arabext' : lang === 'fr' ? 'fr-FR' : 'en-GB';
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const other = here === 'Asia/Tehran' ? { tz: 'Europe/Paris', name: t('پاریس', 'Paris', 'Paris') } : { tz: 'Asia/Tehran', name: t('تهران', 'Tehran', 'Téhéran') };
  const time = (tz?: string) => new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
  /* the date in the reader's own order: «شنبه ۱۴ آذر ۱۴۰۵», "Saturday 5 December 2026" */
  const parts = new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR-u-ca-persian-nu-arabext' : loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(now);
  const part = (k: string) => parts.find((x) => x.type === k)?.value ?? '';
  const date = `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
  const CITY: Record<string, string> = { 'Asia/Tehran': t('تهران', 'Tehran', 'Téhéran'), 'Europe/Paris': t('پاریس', 'Paris', 'Paris') };
  const h = now.getHours();
  const moon = moonPhase(now);
  const MOON = SKY_NAMES;
  const day = h >= 6 && h < 17; const dusk = h >= 17 && h < 20;
  const moonName = `${L(MOON[moon.name]!)} · ${new Intl.NumberFormat(loc, { style: 'percent' }).format(moon.illumination)}`;
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-fg-2" data-day-clock>
      {day ? <SunGlyph label={t('روز', 'Day', 'Jour')} /> : dusk ? <SunGlyph setting label={t('غروب', 'Dusk', 'Crépuscule')} /> : <MoonGlyph at={now} label={moonName} />}
      {!day && !dusk && <span title={moonName}>{L(MOON[moon.name]!)}</span>}
      {!day && !dusk && <span className="text-fg-3">·</span>}
      <span>{CITY[here] ? `${CITY[here]} ` : ''}<span className="num font-[510] text-fg">{time()}</span></span>
      <span className="text-fg-3">·</span><span>{date}</span>
      <span className="text-fg-3">·</span><span>{other.name} <span className="num font-[510] text-fg">{time(other.tz)}</span></span>
    </div>
  );
}

export function ModuleHomeScreen() {
  const { L, t, rtl, lang } = useL();
  const fmt = useFmt();
  /* the open module comes from the sidebar (one navigation, Design System v3) */
  const { sub } = usePrefs();
  const key: ModKey = (['finance', 'hse', 'quality', 'hr'] as const).includes(sub as ModKey) ? (sub as ModKey) : 'finance';
  const m = MODS.find((x) => x.key === key)!;
  const [feed, setFeed] = useState(m.feed);
  const tick = useRef(0);
  useEffect(() => { setFeed(m.feed); tick.current = 0; }, [m]);
  /* the activity of the module arrives live (sample events every 7 seconds) */
  useEffect(() => {
    const id = window.setInterval(() => { const ev = NEW_EVENTS[key][tick.current++ % NEW_EVENTS[key].length]!; setFeed((f) => [{ who: `u${1 + (tick.current % 6)}`, what: ev, ago: 0 }, ...f].slice(0, 6)); }, 7000);
    return () => window.clearInterval(id);
  }, [key]);
  const value = (k: Kpi, v: number) => (k.fmt === 'money' ? fmt.compact(v) : k.fmt === 'pct' ? fmt.pct(v) : k.fmt === 'days' ? `${fmt.num(Math.round(v))} ${t('روز', 'd', 'j')}` : Number.isInteger(k.value) ? fmt.num(Math.round(v)) : fmt.num1(v));
  const hour = new Date().getHours();
  const hello = hour >= 5 && hour < 12 ? t('صبح بخیر', 'Good morning', 'Bonjour') : hour >= 12 && hour < 18 ? t('عصر بخیر', 'Good afternoon', 'Bon après-midi') : t('شب بخیر', 'Good evening', 'Bonsoir');
  const Chevron = rtl ? ChevronLeft : ChevronRight;
  const style = useMemo(() => ({ '--mod': m.accent } as CSSProperties), [m.accent]);
  const Icon = m.icon;
  const prog = useMemo(() => progressSeries(m.progress), [m]);
  return (
    <Shell crumbs={[{ label: L(m.title) }]}>
      <div key={key} style={style} className="mx-auto flex max-w-[1600px] flex-col gap-5 p-[var(--page-pad)]" data-module-home={key} data-viz-palette="night">
        {/* header: calm, no glow; a sun, a sunset or a moon with the time instead (the owner, 1405/09/14) */}
        <section className="pax-rise relative overflow-hidden rounded-[calc(var(--radius-card)+4px)] border border-line bg-surface p-6 sm:p-7" data-module-header-card>
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5"><span className="text-xs text-fg-2">{hello}، {t('مدیر نمونه', 'Sample manager', 'Responsable')}</span><DayClock /></div>
              <h1 className="text-2xl font-[560] tracking-[-0.02em] text-fg sm:text-[26px]">{L(m.title)}</h1>
              <p className="mt-1.5 max-w-xl text-sm text-fg-2"><Sparkles className="me-1 inline size-3.5 text-[var(--mod)]" />{L(m.tagline)}</p>
            </div>
            <button type="button" className="pax-press inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium text-white shadow-sm hover:brightness-110" style={{ background: 'var(--mod)' }}><Plus className="size-4" />{L(m.action)}</button>
          </div>
        </section>

        {/* KPIs that count up, with their trend */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {m.kpis.map((k, i) => {
            const Arrow = k.delta >= 0 ? ArrowUpRight : ArrowDownRight;
            return (
              <button key={k.label.en} type="button" style={rise(i + 1)} className="pax-rise pax-lift group relative min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-4 text-start">
                <span aria-hidden className="absolute inset-x-0 top-0 h-0.5 bg-[var(--mod)] opacity-0 transition-opacity group-hover:opacity-100" />
                <span className="block truncate text-[13px] font-[510] text-fg-2">{L(k.label)}</span>
                <span className="mt-1 flex items-end justify-between gap-2">
                  <span className="text-xl font-[510] tracking-[-0.02em] text-fg sm:text-[22px]"><CountUp value={k.value} format={(v) => value(k, v)} /></span>
                  <span className="pax-draw"><Sparkline values={k.spark} width={64} height={24} color="var(--viz-primary-700)" /></span>
                </span>
                <span className={cn('mt-1 inline-flex items-center gap-0.5 text-xs font-medium', k.delta === 0 ? 'text-fg-2' : k.good ? 'text-success' : 'text-danger')}>
                  <Arrow className="size-3.5" />{k.delta === 0 ? t('بدون تغییر', 'no change', 'stable') : `${fmt.num1(Math.abs(k.delta))}٪ ${t('نسبت به ماه قبل', 'vs last month', 'vs mois dernier')}`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* this month's progress, from the shared visualization layer (ProgressChart, palette "Indigo night") */}
          <section style={rise(5)} className="pax-rise min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-5 lg:col-span-2" data-progress>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-[510] text-fg">{L(m.progress.title)}</h2>
              <span className="text-xs text-fg-3">{fmt.dateShort(DAYS[0]!)} – {fmt.dateShort(DAYS[DAYS.length - 1]!)}</span>
            </div>
            <ProgressChart xs={DAYS} scope={prog.scope} started={prog.started} done={prog.done} perPeriod={prog.per} today={TODAY} height={210}
              xLabel={(x) => fmt.dateShort(x)} valueFormat={(v) => fmt.num(Math.round(v))} ariaLabel={L(m.progress.title)}
              labels={{ scope: L(m.progress.labels[0]), started: L(m.progress.labels[1]), done: L(m.progress.labels[2]), perPeriod: L(m.progress.perLabel) }}
              stats={[
                { label: L(m.progress.labels[0]), value: fmt.num(prog.scope[TODAY]!), note: `+${fmt.pct((prog.scope[TODAY]! - m.progress.scope0) / m.progress.scope0)}`, noteRole: 'negative' },
                { label: L(m.progress.labels[1]), value: fmt.num(m.progress.started), note: fmt.pct(m.progress.started / prog.scope[TODAY]!) },
                { label: L(m.progress.labels[2]), value: fmt.num(m.progress.done), note: fmt.pct(m.progress.done / prog.scope[TODAY]!) },
              ]} />
          </section>
          <section style={rise(6)} className="pax-rise flex flex-col gap-5 rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <Ring value={m.ring.value} accent="var(--viz-primary-700)" label={L(m.ring.label)} note={L(m.ring.note)} />
            {/* the figures behind the ratio, so the card is never an empty frame */}
            <dl className="mt-auto divide-y divide-line border-t border-line">
              {m.ring.facts.map((f) => (
                <div key={f.label.en} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
                  <dt className="text-fg-2">{L(f.label)}</dt>
                  <dd className={cn('num font-[510]', f.tone === 'bad' ? 'text-danger' : f.tone === 'good' ? 'text-success' : 'text-fg')}>{L(f.value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        {/* the work, what happens and what comes in: side by side on a wide screen, so the width carries information */}
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {/* the work waiting */}
          <section style={rise(7)} className="pax-rise min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <h2 className="mb-2 text-[13px] font-[510] text-fg">{t('منتظر شما', 'Waiting for you', 'En attente de vous')}</h2>
            <ul className="flex flex-col gap-1">{m.work.map((w) => (
              <li key={w.label.en}><button type="button" className="pax-press group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start text-sm hover:bg-surface-2">
                <span className={cn('num grid h-7 min-w-7 place-items-center rounded-full px-2 text-xs font-semibold', w.urgent ? 'pax-pulse bg-danger text-white' : 'bg-[color-mix(in_oklab,var(--mod)_14%,transparent)] text-[var(--mod)]')}>{fmt.num(w.count)}</span>
                <span className="flex-1">{L(w.label)}</span><Chevron className="size-4 text-fg-3 transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
              </button></li>))}</ul>
          </section>
          {/* live activity */}
          <section style={rise(8)} className="pax-rise min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4">
            <h2 className="mb-2 flex items-center gap-2 text-[13px] font-[510] text-fg"><span className="pax-live size-2 rounded-full bg-success" />{t('فعالیت زنده', 'Live activity', 'Activité en direct')}</h2>
            <ul className="flex flex-col">{feed.map((f, i) => (
              <li key={`${f.what.en}-${i}-${feed.length}`} className={cn('flex items-center gap-3 border-b border-line py-2 text-sm last:border-0', i === 0 && f.ago === 0 && 'pax-slide')}>
                <Av id={f.who} size={26} /><span className="flex-1">{L(f.what)}</span>
                <span className="text-xs text-fg-3">{f.ago === 0 ? t('همین حالا', 'just now', 'à l\'instant') : `${fmt.num(f.ago)} ${t('دقیقه پیش', 'min ago', 'min')}`}</span>
              </li>))}</ul>
          </section>
          {/* what flows into this module from the others: the shared branch diagram */}
          <section style={rise(9)} className="pax-rise min-w-0 rounded-[var(--radius-card)] border border-line bg-surface p-4 md:col-span-2 xl:col-span-1" data-links>
            <h2 className="mb-1 text-[13px] font-[510] text-fg">{t('اتصال‌ها', 'Connections', 'Connexions')}</h2>
            <p className="mb-3 text-xs text-fg-3">{t('آنچه از ماژول‌های دیگر به این ماژول می‌رسد', 'What reaches this module from the others', 'Ce qui arrive des autres modules')}</p>
            <FlowDiagram dir={rtl ? 'rtl' : 'ltr'} ariaLabel={t('اتصال‌های ماژول', 'Module connections', 'Connexions du module')} className="mx-auto max-w-[420px]"
              root={{ key: m.key, label: L(m.title), icon: <Icon />, tone: 'neutral' }}
              nodes={m.links.map((l) => ({ key: l.key, label: L(l.label), sub: L(l.sub), tone: l.tone, icon: <l.icon />, badge: l.badge ? fmt.num(l.badge) : undefined, onSelect: () => undefined }))} />
          </section>
        </div>

        {/* the module's sections, compact */}
          <section style={rise(10)} className="pax-rise grid gap-3 sm:grid-cols-3">
            {m.sections.map((s) => (
              <div key={s.label.en} className="pax-lift flex items-start gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[color-mix(in_oklab,var(--mod)_12%,transparent)] text-[var(--mod)]"><s.icon className="size-4" /></span>
                <div className="min-w-0"><div className="text-[13px] font-[510] text-fg">{L(s.label)}</div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">{s.items.map((x) => <a key={x.en} href="#" onClick={(e) => e.preventDefault()} className="text-fg-2 hover:text-[var(--mod)]">{L(x)}</a>)}</div></div>
              </div>
            ))}
          </section>

        {/* review only: every sky the header can show, so the owner sees the sun at night and the moon by day */}
        <section className="rounded-[var(--radius-card)] border border-dashed border-line bg-surface p-4" data-sky-samples>
          <h2 className="mb-3 text-[13px] font-[510] text-fg">{t('نمونه‌ی آسمانِ سرصفحه (فقط برای بازبینی)', 'Every sky of the header (review only)', 'Tous les ciels de l\'en-tête (revue)')}</h2>
          <div className="flex flex-wrap items-end gap-6 text-center text-2xs text-fg-2">
            <div className="flex flex-col items-center gap-1.5"><SunGlyph size={44} label="day" /><span>{t('روز', 'Day', 'Jour')}</span></div>
            <div className="flex flex-col items-center gap-1.5"><SunGlyph size={44} setting label="dusk" /><span>{t('غروب', 'Dusk', 'Crépuscule')}</span></div>
            {[0, 3.7, 7.4, 11, 14.8, 18.5, 22.1, 25.8].map((d) => { const at = new Date(Date.UTC(2024, 3, 8, 18, 21) + d * 86_400_000); return (
              <div key={d} className="flex flex-col items-center gap-1.5"><MoonGlyph size={44} at={at} label="moon" /><span>{L(SKY_NAMES[moonPhase(at).name]!)}</span></div>); })}
          </div>
        </section>
        <p className="text-center text-2xs text-fg-3">{lang === 'fa' ? 'نمونه‌ی طراحی با داده‌ی ساختگی؛ با «کاهش حرکت» در تنظیمات سیستم، همه‌ی حرکت‌ها خاموش می‌شوند.' : 'Design sample with synthetic data; with "reduce motion" in the system settings, all motion is off.'}</p>
      </div>
    </Shell>
  );
}
export type { ReactNode };
