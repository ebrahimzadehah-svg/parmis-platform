import type { L } from '@/lib/i18n';
import type { PersonId } from './core';

/* Project Controls synthetic data for Sample Office Tower (P-101). */

/** Monthly cumulative % — planned (baseline 3), actual (to Nov 2026), forecast (from Nov 2026). */
export const S_CURVE: Array<{ m: string; planned: number; actual?: number; forecast?: number }> = (() => {
  const months: string[] = [];
  const d = new Date('2025-03-15T12:00:00');
  for (let i = 0; i < 31; i++) {
    months.push(d.toISOString().slice(0, 10));
    d.setMonth(d.getMonth() + 1);
  }
  const n = months.length - 1;
  const nowIdx = 20; // 2026-11
  const k = 8;
  const shape = (x: number, c: number) => {
    const f = (t: number) => 1 / (1 + Math.exp(-k * (t - c)));
    return (f(x) - f(0)) / (f(1) - f(0));
  };
  // centre the S so that the baseline reads 66.0 % at the data date (matches the project header)
  let lo = 0.3;
  let hi = 0.8;
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    if (shape(nowIdx / n, mid) > 0.66) lo = mid; else hi = mid;
  }
  const c = (lo + hi) / 2;
  const planned = (i: number) => shape(i / n, c) * 100;
  const endRatio = 62.4 / planned(nowIdx);
  return months.map((m, i) => {
    const row: { m: string; planned: number; actual?: number; forecast?: number } = { m, planned: Math.round(planned(i) * 10) / 10 };
    if (i <= nowIdx) {
      const r = i <= 6 ? 1 : 1 - ((i - 6) / (nowIdx - 6)) * (1 - endRatio);
      row.actual = Math.round(planned(i) * r * 10) / 10;
    }
    if (i >= nowIdx) {
      const tt = (i - nowIdx) / (n - nowIdx);
      const ease = 1 - (1 - tt) ** 1.6;
      row.forecast = Math.round((62.4 + ease * (96.2 - 62.4)) * 10) / 10;
    }
    return row;
  });
})();

export const EVM = {
  pv: 818_400_000_000,
  ev: 773_800_000_000,
  ac: 758_600_000_000,
  bac: 1_240_000_000_000,
  eac: 1_215_700_000_000,
  spi: 0.95,
  cpi: 1.02,
  spiPrev: 0.97,
  cpiPrev: 1.01,
  finishForecast: '2027-11-12',
  finishBaseline: '2027-09-30',
};

export interface Activity {
  id: string;
  name: L;
  wbs: string;
  start: string;
  finish: string;
  float: number;
  pct: number;
  slip: number;
  owner: PersonId;
}

export const CRITICAL: Activity[] = [
  { id: 'A-120', name: { fa: 'بتن‌ریزی دال طبقه‌ی ۱۴', en: 'Level 14 slab concrete pour' }, wbs: '02.03.14', start: '2026-11-18', finish: '2026-11-29', float: 0, pct: 70, slip: 7, owner: 'hamid' },
  { id: 'A-124', name: { fa: 'قالب‌بندی ستون‌های طبقه‌ی ۱۵', en: 'Level 15 column formwork' }, wbs: '02.03.15', start: '2026-11-24', finish: '2026-12-06', float: 0, pct: 25, slip: 6, owner: 'hamid' },
  { id: 'A-131', name: { fa: 'نصب اسکلت نمای شرقی', en: 'East facade sub-frame installation' }, wbs: '03.01.02', start: '2026-11-10', finish: '2026-12-15', float: 2, pct: 40, slip: 9, owner: 'reza' },
  { id: 'A-142', name: { fa: 'تأمین و نصب ترانس اصلی', en: 'Main transformer supply and install' }, wbs: '04.02.01', start: '2026-12-01', finish: '2027-01-20', float: 0, pct: 0, slip: 0, owner: 'parisa' },
  { id: 'A-150', name: { fa: 'رایزر تأسیسات مکانیکی طبقات ۸ تا ۱۲', en: 'Mechanical risers, levels 8–12' }, wbs: '04.01.03', start: '2026-11-05', finish: '2026-12-20', float: 3, pct: 55, slip: 3, owner: 'babak' },
  { id: 'A-158', name: { fa: 'آزمایش بارگذاری شمع‌های محوطه', en: 'Site piles load testing' }, wbs: '01.02.04', start: '2026-12-08', finish: '2026-12-18', float: 5, pct: 0, slip: 0, owner: 'maryam' },
];

export type MsStatus = 'achieved' | 'on-track' | 'at-risk' | 'late';
export interface Milestone {
  id: string;
  name: L;
  baseline: string;
  forecast: string;
  status: MsStatus;
}

export const MILESTONES: Milestone[] = [
  { id: 'M-04', name: { fa: 'اتمام سازه‌ی زیرزمین', en: 'Substructure complete' }, baseline: '2025-12-20', forecast: '2025-12-28', status: 'achieved' },
  { id: 'M-06', name: { fa: 'اتمام اسکلت طبقه‌ی ۱۰', en: 'Frame to level 10' }, baseline: '2026-07-15', forecast: '2026-07-30', status: 'achieved' },
  { id: 'M-07', name: { fa: 'اتمام اسکلت طبقه‌ی ۱۴', en: 'Frame to level 14' }, baseline: '2026-11-20', forecast: '2026-11-29', status: 'late' },
  { id: 'M-08', name: { fa: 'شروع نصب نما', en: 'Facade installation start' }, baseline: '2026-12-10', forecast: '2026-12-19', status: 'at-risk' },
  { id: 'M-09', name: { fa: 'اتمام سازه (بام)', en: 'Structure topped out' }, baseline: '2027-02-28', forecast: '2027-03-18', status: 'at-risk' },
  { id: 'M-10', name: { fa: 'برق‌دار شدن دائم', en: 'Permanent power energised' }, baseline: '2027-05-30', forecast: '2027-06-05', status: 'on-track' },
];

/** Slippage in days per WBS area per month (last 6 months), for the heatmap. */
export const SLIP_AREAS: Array<{ wbs: string; name: L; values: number[] }> = [
  { wbs: '01', name: { fa: 'زیرسازی و فونداسیون', en: 'Substructure' }, values: [0, 0, 1, 0, 0, 0] },
  { wbs: '02', name: { fa: 'اسکلت بتنی', en: 'Concrete frame' }, values: [1, 2, 2, 4, 6, 7] },
  { wbs: '03', name: { fa: 'نما', en: 'Facade' }, values: [0, 0, 3, 5, 8, 9] },
  { wbs: '04', name: { fa: 'تأسیسات', en: 'MEP' }, values: [0, 1, 1, 2, 3, 3] },
  { wbs: '05', name: { fa: 'نازک‌کاری', en: 'Finishes' }, values: [0, 0, 0, 0, 1, 2] },
  { wbs: '06', name: { fa: 'محوطه', en: 'External works' }, values: [0, 0, 0, 1, 0, 1] },
];
export const SLIP_MONTHS = ['2026-06-15', '2026-07-15', '2026-08-15', '2026-09-15', '2026-10-15', '2026-11-15'];

export interface LookAhead {
  id: string;
  name: L;
  start: string;
  finish: string;
  crew: L;
  ready: 'ready' | 'constraint' | 'blocked';
}

export const LOOK_AHEAD: LookAhead[] = [
  { id: 'A-120', name: { fa: 'بتن‌ریزی دال طبقه‌ی ۱۴ (ادامه)', en: 'Level 14 slab pour (cont.)' }, start: '2026-11-26', finish: '2026-11-29', crew: { fa: 'اکیپ بتن ۲', en: 'Concrete crew 2' }, ready: 'ready' },
  { id: 'A-124', name: { fa: 'قالب‌بندی ستون‌های طبقه‌ی ۱۵', en: 'Level 15 column formwork' }, start: '2026-11-28', finish: '2026-12-06', crew: { fa: 'قالب‌بندی نمونه', en: 'Sample Formwork Co.' }, ready: 'ready' },
  { id: 'A-131', name: { fa: 'اسکلت نمای شرقی، طبقات ۶ تا ۹', en: 'East facade frame, levels 6–9' }, start: '2026-11-29', finish: '2026-12-08', crew: { fa: 'اکیپ نما ۱', en: 'Facade crew 1' }, ready: 'constraint' },
  { id: 'A-150', name: { fa: 'رایزر تأسیسات طبقه‌ی ۱۱', en: 'Mechanical riser, level 11' }, start: '2026-12-01', finish: '2026-12-05', crew: { fa: 'تأسیسات برقی نمونه', en: 'Sample Electrical Works' }, ready: 'ready' },
  { id: 'A-142', name: { fa: 'تحویل ترانس اصلی به کارگاه', en: 'Main transformer delivery to site' }, start: '2026-12-01', finish: '2026-12-03', crew: { fa: 'تأمین', en: 'Procurement' }, ready: 'blocked' },
  { id: 'A-158', name: { fa: 'آزمایش بارگذاری شمع‌ها', en: 'Pile load testing' }, start: '2026-12-08', finish: '2026-12-10', crew: { fa: 'آزمایشگاه نمونه', en: 'Sample Testing Lab' }, ready: 'constraint' },
];

/** Compact schedule for the project workspace Gantt (WBS level 2). */
export const GANTT: Array<{ id: string; name: L; start: string; finish: string; pct: number; critical?: boolean; milestone?: boolean }> = [
  { id: '01', name: { fa: 'زیرسازی و فونداسیون', en: 'Substructure' }, start: '2025-03-01', finish: '2025-12-28', pct: 100 },
  { id: '02', name: { fa: 'اسکلت بتنی', en: 'Concrete frame' }, start: '2025-10-01', finish: '2027-03-18', pct: 71, critical: true },
  { id: '03', name: { fa: 'نما', en: 'Facade' }, start: '2026-09-01', finish: '2027-06-30', pct: 12, critical: true },
  { id: '04', name: { fa: 'تأسیسات', en: 'MEP' }, start: '2026-04-01', finish: '2027-08-15', pct: 34 },
  { id: '05', name: { fa: 'نازک‌کاری', en: 'Finishes' }, start: '2026-12-15', finish: '2027-09-15', pct: 0 },
  { id: 'M-09', name: { fa: 'اتمام سازه', en: 'Topped out' }, start: '2027-03-18', finish: '2027-03-18', pct: 0, milestone: true },
];
