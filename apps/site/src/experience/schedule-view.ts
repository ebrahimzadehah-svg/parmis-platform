/* Shared drawing helpers for the schedule views (cinematic window and interactive workspace): one time axis, the same
   bar geometry and number formats, so both show exactly what the engine calculated (epc-model.ts). */
import type { Lang } from '../i18n/ui';
import type { Row } from './epc-model';

export const T0 = '2026-01-01';
export const T1 = '2027-09-30';
const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
const SPAN = day(T1) - day(T0);
/** x position (0–100 %) of the START of a day */
export const x = (d: string) => ((day(d) - day(T0)) / SPAN) * 100;
/** x position of the END of a day (an activity's finish day is worked) */
export const xe = (d: string) => ((day(d) + 1 - day(T0)) / SPAN) * 100;
export const months = (() => {
  const out: { iso: string; m: number; y: number }[] = [];
  for (let k = 0; ; k++) { const dt = new Date(Date.UTC(2026, k, 1)); const iso = dt.toISOString().slice(0, 10); if (iso > T1) break; out.push({ iso, m: dt.getUTCMonth(), y: dt.getUTCFullYear() }); }
  return out;
})();
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (m: number, y: number, short = false) => (m === 0 || !short ? `${MON[m]} ${String(y).slice(2)}` : MON[m]);
/** Activity label: package steps carry their package's name ("Compressor K-201 · Assembly"). */
export const label = (r: Row, rows: Row[]) => (r.level >= 4 && r.parent ? `${rows.find((k) => k.id === r.parent)!.name} · ${r.name}` : r.name);
export const pct = (v: number, lang: Lang, digits = 1) => (v * 100).toLocaleString(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const num = (v: number, lang: Lang, digits = 0) => v.toLocaleString(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const fmtDate = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MON[m - 1]} ${y}`; };
