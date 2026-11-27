/* Synthetic purchase orders of the sample company (grid and record screens). Every supplier, item, amount and number
   is invented and generated deterministically from a fixed seed, so screenshots repeat. Nothing comes from a real
   company. The record screen derives lines, deliveries, approvals, related documents, activity and files from the PO. */
import { tri, type Tri } from '../lib/i18n';
import { PROJECTS, pick, project, rng } from './core';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'purple';
export const TODAY = '2026-11-27';
export const ME = 'u1';

export function addDays(iso: string, n: number) {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/* ---------------------------------------------------------------- vocabularies */

export type PoStatus = 'draft' | 'pending' | 'approved' | 'sent' | 'partial' | 'received' | 'closed' | 'cancelled';
export const PO_STATUSES: PoStatus[] = ['draft', 'pending', 'approved', 'sent', 'partial', 'received', 'closed', 'cancelled'];
export const PO_STATUS: Record<PoStatus, { label: Tri; tone: Tone }> = {
  draft: { label: tri('پیش‌نویس', 'Draft', 'Brouillon'), tone: 'neutral' },
  pending: { label: tri('در انتظار تأیید', 'Pending approval', 'En attente d’approbation'), tone: 'warning' },
  approved: { label: tri('تأییدشده', 'Approved', 'Approuvée'), tone: 'info' },
  sent: { label: tri('ارسال‌شده به تأمین‌کننده', 'Sent to supplier', 'Envoyée au fournisseur'), tone: 'accent' },
  partial: { label: tri('دریافت بخشی', 'Partially received', 'Réception partielle'), tone: 'purple' },
  received: { label: tri('دریافت کامل', 'Received', 'Reçue'), tone: 'success' },
  closed: { label: tri('بسته', 'Closed', 'Clôturée'), tone: 'neutral' },
  cancelled: { label: tri('لغوشده', 'Cancelled', 'Annulée'), tone: 'danger' },
};
export const OPEN_STATUSES: PoStatus[] = ['draft', 'pending', 'approved', 'sent', 'partial'];

export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export const PRIORITIES: Priority[] = ['urgent', 'high', 'normal', 'low'];
export const PRIORITY: Record<Priority, { label: Tri; tone: Tone }> = {
  urgent: { label: tri('فوری', 'Urgent', 'Urgente'), tone: 'danger' },
  high: { label: tri('بالا', 'High', 'Haute'), tone: 'warning' },
  normal: { label: tri('عادی', 'Normal', 'Normale'), tone: 'neutral' },
  low: { label: tri('پایین', 'Low', 'Basse'), tone: 'info' },
};

export type Currency = 'EUR' | 'USD' | 'IRR';
export const CURRENCIES: Currency[] = ['EUR', 'USD', 'IRR'];
/* indicative rates for sorting and budget checks only (synthetic) */
export const TO_EUR: Record<Currency, number> = { EUR: 1, USD: 0.92, IRR: 1 / 650_000 };

export type BudgetState = 'ok' | 'tight' | 'over';
export const BUDGET_STATE: Record<BudgetState, { label: Tri; tone: Tone }> = {
  ok: { label: tri('در بودجه', 'Within budget', 'Dans le budget'), tone: 'success' },
  tight: { label: tri('نزدیک سقف', 'Near limit', 'Proche du plafond'), tone: 'warning' },
  over: { label: tri('بیش از بودجه', 'Over budget', 'Hors budget'), tone: 'danger' },
};

export interface Supplier { id: string; name: Tri; country: string; rating: number; cats: string[] }
export const SUPPLIERS: Supplier[] = [
  { id: 's1', name: tri('فولاد کویرسان', 'Kavirsan Steel Co.', 'Aciers Kavirsan'), country: 'IR', rating: 4.2, cats: ['steel', 'piping'] },
  { id: 's2', name: tri('دلتافلو کنترل', 'Deltaflo Controls', 'Deltaflo Contrôles'), country: 'DE', rating: 4.6, cats: ['valves', 'instruments'] },
  { id: 's3', name: tri('راین‌متریک ابزار دقیق', 'Rheinmetrik Instruments', 'Rheinmetrik Instruments'), country: 'DE', rating: 4.8, cats: ['instruments'] },
  { id: 's4', name: tri('عایق‌سازان کاسپین‌تک', 'Caspitek Insulation', 'Caspitek Isolation'), country: 'IR', rating: 3.9, cats: ['consumables', 'services'] },
  { id: 's5', name: tri('پمپ‌سازی سهندکار', 'Sahandkar Pumps', 'Pompes Sahandkar'), country: 'IR', rating: 4.1, cats: ['mechanical'] },
  { id: 's6', name: tri('شیرآلات مریدیان‌فلو', 'Meridianflo Valves', 'Robinetterie Meridianflo'), country: 'IT', rating: 4.4, cats: ['valves', 'piping'] },
  { id: 's7', name: tri('کابل پرسیس‌نور', 'Persisnoor Cables', 'Câbles Persisnoor'), country: 'IR', rating: 4.0, cats: ['electrical'] },
  { id: 's8', name: tri('مصالح زاگرس‌بنا', 'Zagrosbana Materials', 'Matériaux Zagrosbana'), country: 'IR', rating: 3.7, cats: ['civil'] },
  { id: 's9', name: tri('نوردسیل گسکت', 'Nordseal Gaskets AB', 'Nordseal Joints AB'), country: 'SE', rating: 4.5, cats: ['piping', 'consumables'] },
  { id: 's10', name: tri('لجستیک هرمزبار', 'Hormozbar Logistics', 'Logistique Hormozbar'), country: 'AE', rating: 4.3, cats: ['services'] },
  { id: 's11', name: tri('داربست البرزسازه', 'Alborzsaze Scaffolding', 'Échafaudages Alborzsaze'), country: 'IR', rating: 3.8, cats: ['services', 'hse'] },
  { id: 's12', name: tri('اوریون‌ولت برق', 'Orionvolt Electrical', 'Orionvolt Électrique'), country: 'TR', rating: 4.1, cats: ['electrical', 'instruments'] },
  { id: 's13', name: tri('خدمات فرایندی لیون‌پراسس', 'Lyonprocess Services', 'Lyonprocess Services'), country: 'FR', rating: 4.7, cats: ['services', 'mechanical'] },
  { id: 's14', name: tri('ایمن‌پوش آریا', 'Aryasafe Equipment', 'Équipements Aryasafe'), country: 'IR', rating: 4.0, cats: ['hse', 'consumables'] },
];
export const supplier = (id: string) => SUPPLIERS.find((s) => s.id === id)!;

interface Item { name: Tri; unit: Tri; price: number }
const u = {
  m: tri('متر', 'm', 'm'), pcs: tri('عدد', 'pcs', 'pcs'), kg: tri('کیلوگرم', 'kg', 'kg'), day: tri('روز', 'day', 'jour'), m3: tri('مترمکعب', 'm³', 'm³'),
  set: tri('دست', 'set', 'lot'), t: tri('تن', 't', 't'), joint: tri('اتصال', 'joint', 'joint'),
};
export const CATEGORIES: { id: string; label: Tri; cbs: string; items: Item[] }[] = [
  { id: 'piping', label: tri('لوله و اتصالات', 'Piping and fittings', 'Tuyauterie et raccords'), cbs: '310', items: [
    { name: tri('لوله‌ی فولادی ۶ اینچ SCH40', 'Carbon steel pipe 6" SCH40', 'Tube acier 6" SCH40'), unit: u.m, price: 86 },
    { name: tri('فلنج گلودار ۶ اینچ کلاس ۳۰۰', 'Weld-neck flange 6" class 300', 'Bride à collerette 6" classe 300'), unit: u.pcs, price: 140 },
    { name: tri('زانویی ۹۰ درجه ۴ اینچ', 'Elbow 90° LR 4"', 'Coude 90° 4"'), unit: u.pcs, price: 38 },
  ] },
  { id: 'valves', label: tri('شیرآلات', 'Valves', 'Robinetterie'), cbs: '320', items: [
    { name: tri('شیر کشویی ۴ اینچ کلاس ۳۰۰', 'Gate valve 4" class 300', 'Robinet-vanne 4" classe 300'), unit: u.pcs, price: 1_850 },
    { name: tri('شیر کنترلی گلوب ۳ اینچ', 'Globe control valve 3"', 'Vanne de régulation 3"'), unit: u.pcs, price: 12_400 },
    { name: tri('شیر توپی ۲ اینچ کلاس ۶۰۰', 'Ball valve 2" class 600', 'Robinet à boisseau 2" classe 600'), unit: u.pcs, price: 960 },
  ] },
  { id: 'instruments', label: tri('ابزار دقیق', 'Instrumentation', 'Instrumentation'), cbs: '330', items: [
    { name: tri('ترانسمیتر فشار ۰ تا ۶۰ بار', 'Pressure transmitter 0–60 barg', 'Transmetteur de pression 0–60 barg'), unit: u.pcs, price: 2_100 },
    { name: tri('دبی‌سنج کوریولیس ۳ اینچ', 'Coriolis flow meter 3"', 'Débitmètre Coriolis 3"'), unit: u.pcs, price: 9_800 },
    { name: tri('المان دمایی RTD', 'RTD temperature element', 'Sonde de température RTD'), unit: u.pcs, price: 420 },
  ] },
  { id: 'electrical', label: tri('برق', 'Electrical', 'Électricité'), cbs: '340', items: [
    { name: tri('کابل قدرت ۳×۹۵', 'Power cable 3×95 mm²', 'Câble de puissance 3×95 mm²'), unit: u.m, price: 54 },
    { name: tri('تابلوی فشار ضعیف', 'LV switchboard panel', 'Tableau BT'), unit: u.set, price: 28_500 },
    { name: tri('سینی کابل ۳۰۰ میلی‌متر', 'Cable tray 300 mm', 'Chemin de câbles 300 mm'), unit: u.m, price: 31 },
  ] },
  { id: 'civil', label: tri('مصالح ساختمانی', 'Civil materials', 'Matériaux génie civil'), cbs: '210', items: [
    { name: tri('بتن آماده C30', 'Ready-mix concrete C30', 'Béton prêt à l’emploi C30'), unit: u.m3, price: 92 },
    { name: tri('میلگرد B500 قطر ۱۶', 'Rebar B500 Ø16', 'Armature B500 Ø16'), unit: u.t, price: 740 },
    { name: tri('تخته‌ی قالب‌بندی', 'Formwork plywood', 'Contreplaqué de coffrage'), unit: u.pcs, price: 36 },
  ] },
  { id: 'steel', label: tri('فولاد سازه‌ای', 'Structural steel', 'Charpente métallique'), cbs: '220', items: [
    { name: tri('تیرآهن HEB 300', 'HEB 300 beam', 'Poutrelle HEB 300'), unit: u.t, price: 1_120 },
    { name: tri('گریتینگ ۱×۶ متر', 'Grating panel 1×6 m', 'Caillebotis 1×6 m'), unit: u.pcs, price: 310 },
    { name: tri('پیچ مهار M24', 'Anchor bolt M24', 'Boulon d’ancrage M24'), unit: u.pcs, price: 22 },
  ] },
  { id: 'mechanical', label: tri('تجهیزات مکانیکی', 'Mechanical equipment', 'Équipements mécaniques'), cbs: '350', items: [
    { name: tri('پمپ گریز از مرکز ۲۵ مترمکعب', 'Centrifugal pump 25 m³/h', 'Pompe centrifuge 25 m³/h'), unit: u.set, price: 46_000 },
    { name: tri('مبدل پوسته و لوله', 'Shell-and-tube heat exchanger', 'Échangeur tubes et calandre'), unit: u.set, price: 138_000 },
    { name: tri('موتور فن ایرکولر', 'Air cooler fan motor', 'Moteur de ventilateur aéroréfrigérant'), unit: u.pcs, price: 7_600 },
  ] },
  { id: 'services', label: tri('خدمات', 'Services', 'Prestations'), cbs: '610', items: [
    { name: tri('بازرسی شخص ثالث', 'Third-party inspection', 'Inspection tierce partie'), unit: u.day, price: 780 },
    { name: tri('اجاره‌ی جرثقیل ۱۰۰ تن', 'Crane hire 100 t', 'Location grue 100 t'), unit: u.day, price: 2_400 },
    { name: tri('رادیوگرافی جوش', 'Weld radiography (NDT)', 'Radiographie des soudures'), unit: u.joint, price: 65 },
  ] },
  { id: 'consumables', label: tri('مصرفی', 'Consumables', 'Consommables'), cbs: '620', items: [
    { name: tri('الکترود جوشکاری E7018', 'Welding electrode E7018', 'Électrode de soudage E7018'), unit: u.kg, price: 6 },
    { name: tri('صفحه‌ی سنگ ۷ اینچ', 'Grinding disc 7"', 'Disque à meuler 7"'), unit: u.pcs, price: 4 },
    { name: tri('کپسول گاز آرگون', 'Argon gas cylinder', 'Bouteille d’argon'), unit: u.pcs, price: 58 },
  ] },
  { id: 'hse', label: tri('تجهیزات ایمنی', 'HSE equipment', 'Équipements HSE'), cbs: '630', items: [
    { name: tri('کمربند ایمنی تمام‌بدن', 'Full-body safety harness', 'Harnais antichute'), unit: u.pcs, price: 120 },
    { name: tri('گازسنج چهارگاز', '4-gas detector', 'Détecteur 4 gaz'), unit: u.pcs, price: 690 },
    { name: tri('کپسول آتش‌نشانی CO₂ ۹ کیلوگرم', 'CO₂ fire extinguisher 9 kg', 'Extincteur CO₂ 9 kg'), unit: u.pcs, price: 140 },
  ] },
];
export const category = (id: string) => CATEGORIES.find((c) => c.id === id)!;

/* ---------------------------------------------------------------- purchase orders */

export interface PO {
  id: string; no: string; supplier: string; project: string | null; category: string; buyer: string;
  orderDate: string; needDate: string; status: PoStatus; amount: number; currency: Currency;
  received: number; invoiced: number; cbs: string; priority: Priority;
  /* CBS line in the PO currency: budget and what other commitments already use */
  cbsBudget: number; committedOther: number; seed: number;
}

export const budgetUse = (p: PO) => (p.committedOther + p.amount) / p.cbsBudget;
export const budgetState = (p: PO): BudgetState => { const x = budgetUse(p); return x > 1 ? 'over' : x > 0.9 ? 'tight' : 'ok'; };
export const eur = (p: PO) => p.amount * TO_EUR[p.currency];
export const isLate = (p: PO) => OPEN_STATUSES.includes(p.status) && p.needDate < TODAY && p.received < 1;
export const projectCode = (id: string | null) => (id ? project(id).code : null);

const BUYERS = ['u6', 'u6', 'u6', 'u6', 'u1', 'u1', 'u4', 'u10', 'u3', 'u5'];

export const PURCHASE_ORDERS: PO[] = (() => {
  const R = rng(20261127);
  const out: PO[] = [];
  for (let i = 0; i < 2000; i++) {
    const sup = pick(R, SUPPLIERS);
    const cat = pick(R, sup.cats);
    const proj = R() < 0.84 ? pick(R, PROJECTS).id : null;
    const orderDate = addDays('2026-01-03', Math.floor(Math.pow(R(), 0.8) * 327));
    const lead = 14 + Math.floor(R() * 110);
    const needDate = addDays(orderDate, lead);
    const age = daysBetween(orderDate, TODAY);
    let status: PoStatus;
    if (R() < 0.035) status = 'cancelled';
    else if (age < 8) status = pick(R, ['draft', 'pending', 'pending', 'approved'] as const);
    else if (age < 28) status = pick(R, ['pending', 'approved', 'sent', 'sent', 'sent'] as const);
    else if (needDate > TODAY) status = pick(R, ['sent', 'sent', 'partial', 'approved', 'sent'] as const);
    else status = pick(R, ['partial', 'received', 'received', 'closed', 'closed', 'closed', 'sent'] as const);
    const cr = R();
    const currency: Currency = cr < 0.62 ? 'EUR' : cr < 0.86 ? 'USD' : 'IRR';
    const base = Math.exp(7.8 + R() * 5.6);
    const amount = currency === 'IRR' ? Math.round((base * 650_000) / 1e6) * 1e6 : Math.round((currency === 'USD' ? base / 0.92 : base) / 10) * 10;
    const received = status === 'received' || status === 'closed' ? 1 : status === 'partial' ? Math.round((0.15 + R() * 0.7) * 20) / 20 : 0;
    const invoiced = status === 'closed' ? 1 : status === 'received' ? (R() < 0.5 ? 1 : Math.round((0.4 + R() * 0.5) * 20) / 20) : status === 'partial' ? Math.round(received * R() * 20) / 20 : 0;
    const prio = R();
    const priority: Priority = prio < 0.07 ? 'urgent' : prio < 0.24 ? 'high' : prio < 0.86 ? 'normal' : 'low';
    const code = proj ? project(proj).code : 'CO';
    const cbs = `${code}.${String(1 + Math.floor(R() * 6)).padStart(2, '0')}.${category(cat).cbs}`;
    const cbsBudget = Math.round(amount * (1.15 + R() * 3.2));
    const over = R() < 0.075;
    const committedOther = over ? Math.round(cbsBudget - amount * (0.55 + R() * 0.4)) : Math.round((cbsBudget - amount) * R() * 0.95);
    out.push({
      id: `po${i + 1}`, no: `PO-2026-${String(i + 1).padStart(4, '0')}`, supplier: sup.id, project: proj, category: cat,
      buyer: pick(R, BUYERS), orderDate, needDate, status, amount, currency, received, invoiced, cbs, priority, cbsBudget, committedOther, seed: i * 7919 + 13,
    });
  }
  /* numbers follow the order date, newest first in the default list */
  out.sort((a, b) => (a.orderDate < b.orderDate ? -1 : a.orderDate > b.orderDate ? 1 : 0));
  out.forEach((p, i) => { p.no = `PO-2026-${String(i + 1).padStart(4, '0')}`; });
  return out.reverse();
})();

/* ---------------------------------------------------------------- derived detail of one PO */

export interface PoLine { n: number; item: Tri; unit: Tri; qty: number; price: number; total: number }
export function poLines(p: PO): PoLine[] {
  const R = rng(p.seed);
  const cat = category(p.category);
  const n = 2 + Math.floor(R() * 4);
  const w = Array.from({ length: n }, () => 0.3 + R());
  const sum = w.reduce((a, b) => a + b, 0);
  let left = p.amount;
  return w.map((x, i) => {
    const it = cat.items[i % cat.items.length]!;
    const total = i === n - 1 ? left : Math.round((p.amount * x) / sum);
    left -= total;
    const unitPrice = it.price / TO_EUR[p.currency];
    const qty = Math.max(1, Math.round(total / unitPrice));
    return { n: i + 1, item: it.name, unit: it.unit, qty, price: total / qty, total };
  });
}

export type DeliveryState = 'delivered' | 'transit' | 'planned' | 'late';
export interface Delivery { n: number; date: string; share: number; state: DeliveryState }
export function poDeliveries(p: PO): Delivery[] {
  const R = rng(p.seed + 1);
  const n = 1 + Math.floor(R() * 3);
  const lead = daysBetween(p.orderDate, p.needDate);
  let acc = 0;
  return Array.from({ length: n }, (_, i) => {
    const share = 1 / n;
    acc += share;
    const date = addDays(p.orderDate, Math.round(lead * (0.55 + (0.45 * (i + 1)) / n)));
    const state: DeliveryState = acc <= p.received + 0.001 ? 'delivered'
      : p.status === 'cancelled' ? 'planned'
        : date < TODAY ? 'late' : (p.status === 'sent' || p.status === 'partial') && daysBetween(TODAY, date) < 21 ? 'transit' : 'planned';
    return { n: i + 1, date, share, state };
  });
}

export type StepState = 'done' | 'current' | 'waiting' | 'rejected' | 'skipped';
export interface ApprovalStep { who: string | null; role: Tri; state: StepState; at: string | null; note?: Tri; rule?: Tri }
export function poApprovals(p: PO): ApprovalStep[] {
  const big = eur(p) > 250_000;
  const pm = p.project ? project(p.project).manager : 'u2';
  const done = !['draft', 'pending', 'cancelled'].includes(p.status);
  const d = (n: number) => `${addDays(p.orderDate, n)}T${String(9 + (n % 7)).padStart(2, '0')}:${String((p.seed % 50) + 5).padStart(2, '0')}`;
  const steps: ApprovalStep[] = [
    { who: p.buyer, role: tri('درخواست‌دهنده', 'Requested by', 'Demandé par'), state: p.status === 'draft' ? 'current' : 'done', at: p.status === 'draft' ? null : d(0) },
    { who: null, role: tri('کنترل خودکار بودجه', 'Automatic budget check', 'Contrôle budgétaire automatique'), state: p.status === 'draft' ? 'waiting' : 'done', at: p.status === 'draft' ? null : d(0),
      note: budgetState(p) === 'over' ? tri('بیش از بودجه‌ی CBS؛ تأیید مالی لازم شد', 'Exceeds the CBS budget; finance approval added', 'Dépasse le budget CBS ; approbation finance ajoutée') : tri('در بودجه‌ی CBS', 'Within the CBS budget', 'Dans le budget CBS') },
    { who: pm, role: tri('مدیر پروژه', 'Project manager', 'Chef de projet'), state: done ? 'done' : p.status === 'pending' ? 'current' : p.status === 'cancelled' ? 'rejected' : 'waiting', at: done || p.status === 'cancelled' ? d(1) : null,
      note: p.status === 'cancelled' ? tri('رد شد: نیاز با سفارش دیگری پوشش داده شد', 'Rejected: the need is covered by another order', 'Rejetée : besoin couvert par une autre commande') : undefined },
  ];
  if (big || budgetState(p) === 'over') steps.push({ who: 'u5', role: tri('مدیر مالی', 'Finance manager', 'Responsable financière'), state: done ? 'done' : p.status === 'cancelled' ? 'skipped' : 'waiting', at: done ? d(2) : null, rule: tri('مبلغ بیش از ۲۵۰ هزار یورو یا خارج از بودجه', 'Amount over €250k or over budget', 'Montant > 250 k€ ou hors budget') });
  if (eur(p) > 600_000) steps.push({ who: 'u2', role: tri('مدیرعامل', 'Managing director', 'Directeur général'), state: done ? 'done' : p.status === 'cancelled' ? 'skipped' : 'waiting', at: done ? d(3) : null, rule: tri('مبلغ بیش از ۶۰۰ هزار یورو', 'Amount over €600k', 'Montant > 600 k€') });
  return steps;
}

export type DocState = 'approved' | 'open' | 'matched' | 'pending' | 'disputed' | 'paid' | 'scheduled' | 'posted';
export interface RelatedDoc { no: string; date: string; amount: number | null; state: DocState; note?: Tri }
export interface Quote { supplier: string; amount: number; weeks: number; score: number; chosen: boolean }
export function poRelated(p: PO) {
  const R = rng(p.seed + 2);
  const num = Number(p.no.slice(-4));
  const requisition: RelatedDoc = { no: `PR-2026-${String(num + 311).padStart(4, '0')}`, date: addDays(p.orderDate, -6 - Math.floor(R() * 10)), amount: Math.round(p.amount * 0.97), state: 'approved' };
  const others = SUPPLIERS.filter((s) => s.id !== p.supplier && s.cats.includes(p.category));
  const pool = others.length >= 2 ? others : SUPPLIERS.filter((s) => s.id !== p.supplier);
  const quotes: Quote[] = [
    { supplier: p.supplier, amount: p.amount, weeks: Math.max(2, Math.round(daysBetween(p.orderDate, p.needDate) / 7)), score: 82 + Math.floor(R() * 14), chosen: true },
    { supplier: pool[0]!.id, amount: Math.round(p.amount * (0.94 + R() * 0.18)), weeks: Math.round(4 + R() * 14), score: 60 + Math.floor(R() * 25), chosen: false },
    { supplier: pool[1 % pool.length]!.id, amount: Math.round(p.amount * (1.03 + R() * 0.2)), weeks: Math.round(3 + R() * 12), score: 55 + Math.floor(R() * 30), chosen: false },
  ];
  const receipts: RelatedDoc[] = poDeliveries(p).filter((d) => d.state === 'delivered').map((d, i) => ({
    no: `GRN-26-${String(num * 3 + i).padStart(5, '0')}`, date: addDays(d.date, 1), amount: null, state: 'posted' as DocState,
    note: tri(`${Math.round(d.share * 100)}٪ مقدار`, `${Math.round(d.share * 100)}% of quantity`, `${Math.round(d.share * 100)} % de la quantité`),
  }));
  const invoices: RelatedDoc[] = [];
  const payments: RelatedDoc[] = [];
  if (p.invoiced > 0) {
    const parts = p.invoiced >= 1 && receipts.length > 1 ? 2 : 1;
    for (let i = 0; i < parts; i++) {
      const amt = Math.round((p.amount * p.invoiced) / parts);
      const disputed = i === 0 && R() < 0.12;
      const st: DocState = disputed ? 'disputed' : p.status === 'closed' ? 'matched' : R() < 0.7 ? 'matched' : 'pending';
      const date = addDays(receipts[i]?.date ?? p.needDate, 4 + i * 9);
      invoices.push({ no: `INV-${p.supplier.toUpperCase()}-${String(num * 2 + i).padStart(5, '0')}`, date, amount: amt, state: st,
        note: st === 'disputed' ? tri('اختلاف قیمت واحد با سفارش', 'Unit price differs from the order', 'Prix unitaire différent de la commande') : st === 'matched' ? tri('تطبیق سه‌طرفه انجام شد', '3-way match passed', 'Rapprochement à 3 voies validé') : undefined });
      if (st === 'matched') payments.push({ no: `PAY-2026-${String(num + 400 + i).padStart(4, '0')}`, date: addDays(date, 30), amount: amt, state: addDays(date, 30) <= TODAY ? 'paid' : 'scheduled' });
    }
  }
  return { requisition, quotes, receipts, invoices, payments };
}

/* ---------------------------------------------------------------- activity (chatter) */

export type EntryKind = 'note' | 'message' | 'change' | 'system';
export interface Entry { id: string; kind: EntryKind; who: string | null; at: string; text?: Tri; field?: Tri; from?: string; to?: string; incoming?: boolean }

/* edits made in the grid or the record panel during this preview session (kept in memory only) */
const SESSION_LOG = new Map<string, Entry[]>();
let logSeq = 0;
export function logEntry(poId: string, e: Omit<Entry, 'id' | 'at'> & { at?: string }) {
  const list = SESSION_LOG.get(poId) ?? [];
  const now = new Date();
  const at = e.at ?? `${TODAY}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  list.push({ ...e, at, id: `s${++logSeq}` });
  SESSION_LOG.set(poId, list);
}
export const sessionEntries = (poId: string) => SESSION_LOG.get(poId) ?? [];

export function poActivity(p: PO): Entry[] {
  const R = rng(p.seed + 3);
  const at = (n: number, h = 10) => `${addDays(p.orderDate, n)}T${String(h).padStart(2, '0')}:${String(Math.floor(R() * 60)).padStart(2, '0')}`;
  const sup = supplier(p.supplier);
  const out: Entry[] = [
    { id: 'a1', kind: 'system', who: p.buyer, at: at(0, 9), text: tri('سفارش را از درخواست خرید ساخت', 'created the order from the purchase requisition', 'a créé la commande depuis la demande d’achat') },
    { id: 'a2', kind: 'note', who: p.buyer, at: at(0, 11), text: tri('@Negar Rahimi مقایسه‌ی سه پیشنهاد پیوست است؛ پیشنهاد انتخاب‌شده بهترین زمان تحویل را دارد.', '@Negar Rahimi the three-quote comparison is attached; the chosen offer has the best delivery time.', '@Negar Rahimi la comparaison des trois offres est jointe ; l’offre retenue a le meilleur délai.') },
  ];
  if (p.status !== 'draft') out.push({ id: 'a3', kind: 'change', who: p.buyer, at: at(0, 14), field: tri('وضعیت', 'Status', 'Statut'), from: 'draft', to: 'pending' });
  if (!['draft', 'pending'].includes(p.status)) {
    out.push({ id: 'a4', kind: 'change', who: p.project ? project(p.project).manager : 'u2', at: at(1, 10), field: tri('وضعیت', 'Status', 'Statut'), from: 'pending', to: p.status === 'cancelled' ? 'cancelled' : 'approved' });
  }
  if (R() < 0.6) out.push({ id: 'a5', kind: 'change', who: 'u6', at: at(2, 15), field: tri('تاریخ نیاز', 'Need date', 'Date de besoin'), from: addDays(p.needDate, -7), to: p.needDate });
  if (['sent', 'partial', 'received', 'closed'].includes(p.status)) {
    out.push({ id: 'a6', kind: 'message', who: p.buyer, at: at(2, 11), text: tri(`سفارش برای ${sup.name.fa} فرستاده شد. لطفاً تأیید سفارش و برنامه‌ی تحویل را بفرستید.`, `Order sent to ${sup.name.en}. Please send the order acknowledgement and delivery schedule.`, `Commande envoyée à ${sup.name.fr}. Merci d’envoyer l’accusé de réception et le planning de livraison.`) });
    out.push({ id: 'a7', kind: 'message', who: null, incoming: true, at: at(4, 9), text: tri('سفارش را تأیید می‌کنیم. ارسال اول طبق برنامه است؛ گواهی مواد (MTC) همراه بار می‌آید.', 'We acknowledge the order. The first shipment is on schedule; material certificates (MTC) travel with the goods.', 'Nous accusons réception. La première livraison est dans les temps ; les certificats matière (MTC) accompagnent les marchandises.') });
  }
  if (p.received > 0) out.push({ id: 'a8', kind: 'system', who: 'u10', at: at(Math.max(5, daysBetween(p.orderDate, p.needDate) - 10), 13), text: tri('رسید کالا را در کارگاه ثبت کرد', 'posted a goods receipt on site', 'a enregistré une réception sur chantier') });
  if (R() < 0.5) out.push({ id: 'a9', kind: 'note', who: 'u3', at: at(6, 16), text: tri('@Paul Durand لطفاً پیش از ارسال دوم، گزارش بازرسی را در پرونده بگذار.', '@Paul Durand please file the inspection report before the second shipment.', '@Paul Durand merci de classer le rapport d’inspection avant la deuxième livraison.') });
  return out.filter((e) => e.at.slice(0, 10) <= TODAY);
}

export interface Attachment { name: string; kind: 'pdf' | 'sheet' | 'image' | 'drawing' | 'mail'; size: number; who: string; at: string }
export function poFiles(p: PO): Attachment[] {
  const R = rng(p.seed + 4);
  const sup = supplier(p.supplier).name.en.split(' ')[0];
  const files: Attachment[] = [
    { name: `${p.no}_signed.pdf`, kind: 'pdf', size: 180_000 + Math.floor(R() * 200_000), who: p.buyer, at: addDays(p.orderDate, 1) },
    { name: `Quotation_${sup}_rev2.pdf`, kind: 'pdf', size: 420_000 + Math.floor(R() * 900_000), who: p.buyer, at: addDays(p.orderDate, -3) },
    { name: 'Bid_tabulation.xlsx', kind: 'sheet', size: 64_000 + Math.floor(R() * 50_000), who: p.buyer, at: addDays(p.orderDate, -2) },
  ];
  if (['instruments', 'valves', 'mechanical'].includes(p.category)) files.push({ name: `Datasheet_${p.cbs.split('.').pop()}-${(p.seed % 900) + 100}.pdf`, kind: 'pdf', size: 310_000, who: 'u8', at: addDays(p.orderDate, -8) });
  if (p.category === 'piping' || p.category === 'steel') files.push({ name: `GA_drawing_${p.cbs.split('.').pop()}.dwg`, kind: 'drawing', size: 2_400_000, who: 'u8', at: addDays(p.orderDate, -10) });
  if (p.received > 0) files.push({ name: 'Delivery_photo_01.jpg', kind: 'image', size: 1_850_000, who: 'u10', at: addDays(p.needDate, -9) });
  if (p.status !== 'draft' && p.status !== 'pending') files.push({ name: 'Order_acknowledgement.eml', kind: 'mail', size: 38_000, who: p.buyer, at: addDays(p.orderDate, 4) });
  return files.filter((f) => f.at <= TODAY);
}
