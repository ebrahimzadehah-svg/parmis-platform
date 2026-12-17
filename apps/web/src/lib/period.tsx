/* HR months in the company's calendar (ADR-097, HR-1): an Iranian employer closes Persian months (P1405-09), others
   Gregorian ones (2026-12). The server says which and the current month; the picker steps month by month and offers the
   recent months in a list, labelled in the reader's language (Persian month names with Persian digits in Persian). */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { payPeriodOf, periodShift } from '@pax/domain';
import { api } from '@/lib/api';
import { useResource } from '@/lib/data';
import { useT } from '@/lib/i18n';

export interface HrCalendar { calendar: 'persian' | 'gregorian'; current: string }
const FALLBACK: HrCalendar = { calendar: 'gregorian', current: new Date().toISOString().slice(0, 7) };

export function useHrCalendar(): HrCalendar | null {
  const r = useResource((signal) => api<HrCalendar | null>('GET', '/hr/months/calendar', { signal, quiet: true }).then((x) => (x && x.current ? x : FALLBACK)).catch(() => FALLBACK), [], ['attendance']);
  return r.data ?? null;
}

const FA_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const LATIN_MONTHS = ['Farvardin', 'Ordibehesht', 'Khordad', 'Tir', 'Mordad', 'Shahrivar', 'Mehr', 'Aban', 'Azar', 'Dey', 'Bahman', 'Esfand'];

/** a month key as the reader says it: «آذر ۱۴۰۵», "Azar 1405", "Dec 2026" */
export function periodLabel(key: string, lang: string, num: (v: number) => string): string {
  const p = payPeriodOf(key);
  if (!p) return key;
  if (p.calendar === 'persian') return lang === 'fa' ? `${FA_MONTHS[p.month - 1]} ${num(p.year).replace(/٬|,/g, '')}` : `${LATIN_MONTHS[p.month - 1]} ${p.year}`;
  return new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${p.from}T12:00:00Z`));
}

export function PeriodPicker({ value, onChange, ariaLabel, around = 18 }: { value: string; onChange: (key: string) => void; ariaLabel: string; around?: number }) {
  const { lang, fmt, t } = useT();
  const keys: string[] = [];
  for (let i = around; i >= -2; i--) { const k = periodShift(value, -i); if (k) keys.push(k); }
  const prev = periodShift(value, -1); const next = periodShift(value, 1);
  const btn = 'grid size-8 place-items-center rounded-lg border border-line-input bg-surface text-fg-2 hover:bg-surface-2 disabled:opacity-40';
  return (
    <div className="flex items-center gap-1" data-period-picker={value}>
      <button type="button" className={btn} aria-label={t.payroll.prevMonth} onClick={() => prev && onChange(prev)}><ChevronRight className="hidden size-4 rtl:block" /><ChevronLeft className="size-4 rtl:hidden" /></button>
      <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} className="h-8 rounded-lg border border-line-input bg-surface px-2 text-sm">
        {[...new Set(keys)].reverse().map((k) => <option key={k} value={k}>{periodLabel(k, lang, fmt.num)}</option>)}
      </select>
      <button type="button" className={btn} aria-label={t.payroll.nextMonth} onClick={() => next && onChange(next)}><ChevronLeft className="hidden size-4 rtl:block" /><ChevronRight className="size-4 rtl:hidden" /></button>
    </div>
  );
}
