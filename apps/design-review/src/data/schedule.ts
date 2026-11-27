/* Synthetic schedule of RF-2041 "Distillation unit 2 revamp" (invented): WBS with engineering, procurement,
   construction by unit and commissioning. Calculated in the browser with the SAME engine the server uses
   (packages/domain scheduling.ts: CPM, D-01 cycles refused, D-02 zero durations only for milestones). */
import type { ScheduleActivity } from '@pax/domain';
import { tri, type Tri } from '../lib/i18n';

export type Rel = 'FS' | 'SS' | 'FF' | 'SF';
export interface Act {
  id: string; parentId: string | null; name: Tri; dur: number; milestone?: boolean; kind?: 'start' | 'finish';
  preds: { id: string; type: Rel; lag: number }[]; resp: string; baseDur?: number; constraint?: { type: 'SNET' | 'FNLT'; date: string } | null;
}

const A = (id: string, parentId: string | null, name: Tri, dur: number, preds: [string, Rel?, number?][] = [], resp = 'u3', extra: Partial<Act> = {}): Act => ({
  id, parentId, name, dur, preds: preds.map(([p, t, l]) => ({ id: p, type: t ?? 'FS', lag: l ?? 0 })), resp, ...extra,
});

export const START = '2026-01-10';
export const DATA_DATE = '2026-11-27';

export function seedSchedule(): Act[] {
  const acts: Act[] = [
    A('M000', null, tri('شروع پروژه', 'Project start', 'Démarrage du projet'), 0, [], 'u1', { milestone: true, kind: 'start' }),
    A('E', null, tri('مهندسی', 'Engineering', 'Ingénierie'), 0),
    A('E100', 'E', tri('بازبینی طراحی پایه', 'Basic design review', 'Revue de l’ingénierie de base'), 15, [['M000']], 'u8', { baseDur: 15 }),
    A('E110', 'E', tri('طراحی تفصیلی لوله‌کشی', 'Detailed piping design', 'Études détaillées tuyauterie'), 40, [['E100']], 'u8', { baseDur: 36 }),
    A('E120', 'E', tri('طراحی ابزار دقیق', 'Instrumentation design', 'Études instrumentation'), 30, [['E110', 'SS', 10]], 'u8', { baseDur: 30 }),
    A('E130', 'E', tri('طراحی سیویل و سازه', 'Civil and structural design', 'Études génie civil'), 20, [['E100']], 'u8', { baseDur: 20 }),
    A('E140', 'E', tri('صدور نقشه‌های IFC', 'IFC drawings issued', 'Plans BPE émis'), 0, [['E110'], ['E120'], ['E130']], 'u8', { milestone: true }),
    A('P', null, tri('تأمین کالا', 'Procurement', 'Approvisionnement'), 0),
    A('P200', 'P', tri('سفارش مبدل‌های حرارتی', 'Heat exchanger PO', 'Commande échangeurs'), 10, [['E100']], 'u6', { baseDur: 10 }),
    A('P210', 'P', tri('ساخت مبدل‌ها', 'Heat exchanger fabrication', 'Fabrication échangeurs'), 90, [['P200']], 'u6', { baseDur: 80 }),
    A('P220', 'P', tri('حمل مبدل‌ها', 'Heat exchanger delivery', 'Livraison échangeurs'), 12, [['P210']], 'u6', { baseDur: 12 }),
    A('P230', 'P', tri('سفارش شیرهای کنترلی', 'Control valves PO', 'Commande vannes'), 8, [['E120']], 'u6', { baseDur: 8 }),
    A('P240', 'P', tri('ساخت شیرها', 'Valve fabrication', 'Fabrication vannes'), 60, [['P230']], 'u6', { baseDur: 60 }),
    A('P250', 'P', tri('حمل شیرها', 'Valve delivery', 'Livraison vannes'), 10, [['P240']], 'u6', { baseDur: 10 }),
    A('P260', 'P', tri('کالای انبوه لوله‌کشی', 'Piping bulk materials', 'Matériel vrac tuyauterie'), 45, [['E110', 'SS', 20]], 'u6', { baseDur: 40 }),
    A('P270', 'P', tri('فولاد سازه‌ای', 'Structural steel', 'Acier de charpente'), 35, [['E130']], 'u6', { baseDur: 35 }),
    A('C', null, tri('اجرا', 'Construction', 'Construction'), 0),
    A('C1', 'C', tri('سیویل و سازه', 'Civil and structures', 'Génie civil et structures'), 0),
    A('C300', 'C1', tri('آماده‌سازی کارگاه', 'Site preparation', 'Préparation du site'), 10, [['E100']], 'u10', { baseDur: 10 }),
    A('C310', 'C1', tri('فونداسیون‌ها', 'Foundations', 'Fondations'), 25, [['C300'], ['E130']], 'u10', { baseDur: 25 }),
    A('C320', 'C1', tri('نصب سازه‌ی پایپ‌رک', 'Pipe rack erection', 'Montage du rack'), 30, [['C310'], ['P270']], 'u10', { baseDur: 28 }),
  ];
  const units: [string, Tri][] = [['100', tri('واحد ۱۰۰', 'Unit 100', 'Unité 100')], ['200', tri('واحد ۲۰۰', 'Unit 200', 'Unité 200')], ['300', tri('واحد ۳۰۰', 'Unit 300', 'Unité 300')]];
  const finals: string[] = [];
  units.forEach(([u, name], i) => {
    const w = `U${u}`;
    acts.push(A(w, 'C', name, 0));
    acts.push(A(`${w}-M`, w, tri('مکانیکال', 'Mechanical', 'Mécanique'), 0));
    acts.push(A(`${w}-10`, `${w}-M`, tri('نصب مبدل‌ها', 'Install heat exchangers', 'Pose des échangeurs'), i === 1 ? 18 : 12, [['P220'], ['C310']], 'u4', { baseDur: 12 }));
    acts.push(A(`${w}-20`, `${w}-M`, tri('پیش‌ساخت لوله', 'Piping prefabrication', 'Préfabrication tuyauterie'), 30 + i * 5, [['P260', 'SS', 10 + i * 5]], 'u4', { baseDur: 30 + i * 5 }));
    acts.push(A(`${w}-30`, `${w}-M`, tri('نصب لوله‌کشی', 'Piping erection', 'Montage tuyauterie'), 40 + i * 4, [['C320'], [`${w}-20`, 'SS', 15]], 'u4', { baseDur: 38 + i * 4 }));
    acts.push(A(`${w}-40`, `${w}-M`, tri('آزمون هیدرواستاتیک', 'Hydrotest', 'Épreuve hydraulique'), 12, [[`${w}-30`]], 'u4', { baseDur: 12 }));
    acts.push(A(`${w}-E`, w, tri('برق و ابزار دقیق', 'Electrical and instrumentation', 'Électricité et instrumentation'), 0));
    acts.push(A(`${w}-50`, `${w}-E`, tri('سینی کابل', 'Cable trays', 'Chemins de câbles'), 20, [['C320']], 'u10', { baseDur: 20 }));
    acts.push(A(`${w}-60`, `${w}-E`, tri('نصب ابزار دقیق', 'Instrument installation', 'Pose instrumentation'), 25, [['P250'], [`${w}-30`, 'FF', 5]], 'u10', { baseDur: 22 }));
    acts.push(A(`${w}-70`, `${w}-E`, tri('آزمون حلقه‌ها', 'Loop checks', 'Essais de boucles'), 15, [[`${w}-60`], [`${w}-50`]], 'u10', { baseDur: 15 }));
    finals.push(`${w}-40`, `${w}-70`, `${w}-10`);
  });
  acts.push(
    A('K', null, tri('راه‌اندازی', 'Commissioning', 'Mise en service'), 0),
    A('K600', 'K', tri('اتمام مکانیکی', 'Mechanical completion', 'Achèvement mécanique'), 0, finals.map((f) => [f] as [string]), 'u1', { milestone: true }),
    A('K610', 'K', tri('پیش‌راه‌اندازی', 'Pre-commissioning', 'Pré-mise en service'), 20, [['K600']], 'u4', { baseDur: 20 }),
    A('K620', 'K', tri('راه‌اندازی', 'Commissioning', 'Mise en service'), 15, [['K610']], 'u4', { baseDur: 15 }),
    A('K630', 'K', tri('شروع بهره‌برداری', 'Start-up', 'Démarrage'), 0, [['K620']], 'u1', { milestone: true }),
  );
  return acts;
}

export function toEngine(acts: Act[], useBase = false): ScheduleActivity[] {
  return acts.map((a) => ({
    id: a.id, name: a.name.en, parentId: a.parentId, durationDays: a.milestone ? 0 : useBase ? a.baseDur ?? a.dur : a.dur,
    milestone: Boolean(a.milestone), milestoneKind: a.kind, predecessors: a.preds.map((p) => ({ id: p.id, type: p.type, lagDays: p.lag })),
    constraint: a.constraint ? { type: a.constraint.type, date: a.constraint.date } : null,
  }));
}
