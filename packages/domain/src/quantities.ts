/* RD-1 (docs/research/rnd/ENGINEERING-REFERENCE-DATA.md §4.2): one engine for execution reference data and conversions.
   Steel sections (weight and paint surface per metre computed from their dimensions, steel-sections.ts), rebar (d²/162),
   pipe, plate, flat, round and square bar, mesh; Iranian market names ("اچ ۲۰", "تیرآهن ۱۴", "نبشی ۶ ضخامت ۶"…) read into
   exact designations, never a number guessed without the user's choice; general units with a factor to SI. Decimal, never
   floating point in a sum; every result carries its trace (dataset, version, formula). No structural design values. */
import Decimal from 'decimal.js';
import { STEEL_SECTIONS, STEEL_SECTIONS_VERSION } from './steel-sections';

export type SectionFamily = 'IPE' | 'INP' | 'HE-A' | 'HE-B' | 'HE-M' | 'HE-AA' | 'UNP' | 'UPE' | 'L' | 'T';
export const SECTION_FAMILIES: readonly SectionFamily[] = ['IPE', 'HE-A', 'HE-B', 'HE-M', 'HE-AA', 'INP', 'UNP', 'UPE', 'L', 'T'];
export const STEEL_DENSITY = 7850; /* kg/m³ */

export type Subject =
  | { kind: 'section'; family: SectionFamily; size: string }
  | { kind: 'rebar'; d: number }
  | { kind: 'pipe'; od: number; t: number }
  | { kind: 'plate'; t: number }
  | { kind: 'flat'; b: number; t: number }
  | { kind: 'round-bar'; d: number }
  | { kind: 'square-bar'; a: number }
  | { kind: 'mesh'; d1: number; s1: number; d2: number; s2: number };

export interface SectionDims { family: SectionFamily; size: string; h: number; b: number; tw: number; tf: number; r1: number; r2: number; taper: number }
const Q = 1 - Math.PI / 4;
const D = (v: number | string) => new Decimal(v);

/* the section's dimensions by family and size ("200", "60x60x6"); null when the dataset has no such section */
export function sectionDims(family: SectionFamily, size: string): SectionDims | null {
  const rows = STEEL_SECTIONS[family];
  if (!rows) return null;
  const key = size.replace(/\s+/g, '').toLowerCase();
  for (const r of rows) {
    if (family === 'L') {
      const [a, b, t, r1, r2] = r as number[];
      if (`${a}x${b}x${t}` === key) return { family, size: `${a}x${b}x${t}`, h: a!, b: b!, tw: t!, tf: t!, r1: r1!, r2: r2!, taper: 0 };
      continue;
    }
    if (String(r[0]).toLowerCase() !== key) continue;
    const n = r.slice(1) as number[];
    if (family === 'T') return { family, size: String(r[0]), h: n[1]!, b: n[0]!, tw: n[2]!, tf: n[2]!, r1: n[3]!, r2: n[4]!, taper: 0 };
    if (family === 'INP') return { family, size: String(r[0]), h: n[0]!, b: n[1]!, tw: n[2]!, tf: n[3]!, r1: n[4]!, r2: n[5]!, taper: 0.14 };
    if (family === 'UNP') return { family, size: String(r[0]), h: n[0]!, b: n[1]!, tw: n[2]!, tf: n[3]!, r1: n[4]!, r2: n[5]!, taper: 0.08 };
    return { family, size: String(r[0]), h: n[0]!, b: n[1]!, tw: n[2]!, tf: n[3]!, r1: n[4]!, r2: 0, taper: 0 };
  }
  return null;
}
export function sectionsOf(family: SectionFamily): SectionDims[] {
  return (STEEL_SECTIONS[family] ?? []).map((r) => sectionDims(family, family === 'L' ? `${r[0]}x${r[1]}x${r[2]}` : String(r[0]))!).filter(Boolean);
}
export function sectionLabel(family: SectionFamily, size: string) { return family === 'L' ? `L ${size.replace(/x/g, '×')}` : `${family} ${size}`; }

/* cross-section area in mm², from the geometry with root and toe radii; tapered flanges (INP 14 %, UNP 8 % or 5 %) with
   their thickness where the standard gives it */
export function sectionArea(x: SectionDims): number {
  const { family: f, h, b, tw, tf, r1, r2, taper } = x;
  if (f === 'L') return tf * (h + b - tf) + Q * (r1 * r1 - 2 * r2 * r2);
  if (f === 'T') return b * tf + (h - tf) * tf + Q * (r1 * r1 - 2 * r2 * r2);
  if (f === 'UPE') return h * tw + 2 * tf * (b - tw) + 2 * Q * r1 * r1;
  if (f === 'INP') {
    const w = (b - tw) / 2; const out = w * tf + taper * (w * w / 2 - w * b / 4); const atWeb = tf + taper * (w - b / 4);
    return 4 * out + 2 * tw * atWeb + tw * (h - 2 * atWeb) + 4 * Q * (r1 * r1 - r2 * r2);
  }
  if (f === 'UNP') {
    /* up to 300 the thickness is given at half the flange width; above it at the middle of the outstand, where a taper
       (5 %) leaves the area of a rectangle */
    const w = b - tw; const pos = h <= 300 ? b / 2 : w / 2;
    return 2 * (w * tf + taper * (w * w / 2 - w * pos)) + tw * h + 2 * Q * (r1 * r1 - r2 * r2);
  }
  return h * tw + 2 * tf * (b - tw) + 4 * Q * r1 * r1;
}

/* weight per metre (kg/m, 3 decimals) of what has one; plate and mesh have a weight per m² instead (kgPerSquareMetre) */
export function kgPerMetre(s: Subject): string | null {
  const rho = STEEL_DENSITY / 1e6; /* kg per mm² per metre */
  switch (s.kind) {
    case 'section': { const x = sectionDims(s.family, s.size); return x ? D(sectionArea(x) * rho).toDecimalPlaces(3).toString() : null; }
    case 'rebar': return D(s.d).pow(2).div(162).toDecimalPlaces(3).toString(); /* the site's rule: d²/162 */
    case 'pipe': return s.t > 0 && s.t * 2 < s.od ? D((s.od - s.t) * s.t * Math.PI * rho).toDecimalPlaces(3).toString() : null;
    case 'flat': return D(s.b * s.t * rho).toDecimalPlaces(3).toString();
    case 'round-bar': return D(Math.PI / 4 * s.d * s.d * rho).toDecimalPlaces(3).toString();
    case 'square-bar': return D(s.a * s.a * rho).toDecimalPlaces(3).toString();
    default: return null;
  }
}
export function kgPerSquareMetre(s: Subject): string | null {
  if (s.kind === 'plate') return D(s.t).mul(STEEL_DENSITY).div(1000).toDecimalPlaces(3).toString();
  if (s.kind === 'mesh') return D(s.d1).pow(2).div(162).div(s.s1 / 1000).plus(D(s.d2).pow(2).div(162).div(s.s2 / 1000)).toDecimalPlaces(3).toString();
  return null;
}
/* the surface to paint per metre (m²/m): I and H from their outline with the root radii (checked against the coating
   table), pipe, flat, round and square bar; other families have none yet */
export function paintPerMetre(s: Subject): string | null {
  if (s.kind === 'section') {
    const x = sectionDims(s.family, s.size);
    if (!x || !['IPE', 'HE-A', 'HE-B', 'HE-M', 'HE-AA'].includes(x.family)) return null;
    return D((2 * x.h + 4 * x.b - 2 * x.tw - (8 - 2 * Math.PI) * x.r1) / 1000).toDecimalPlaces(3).toString();
  }
  if (s.kind === 'pipe') return D(Math.PI * s.od / 1000).toDecimalPlaces(3).toString();
  if (s.kind === 'flat') return D(2 * (s.b + s.t) / 1000).toDecimalPlaces(3).toString();
  if (s.kind === 'round-bar') return D(Math.PI * s.d / 1000).toDecimalPlaces(3).toString();
  if (s.kind === 'square-bar') return D(4 * s.a / 1000).toDecimalPlaces(3).toString();
  return null;
}
export function subjectLabel(s: Subject): string {
  switch (s.kind) {
    case 'section': return sectionLabel(s.family, s.size);
    case 'rebar': return `Ø${s.d}`;
    case 'pipe': return `Ø${s.od}×${s.t}`;
    case 'plate': return `PL ${s.t}`;
    case 'flat': return `FL ${s.b}×${s.t}`;
    case 'round-bar': return `RD ${s.d}`;
    case 'square-bar': return `SQ ${s.a}`;
    case 'mesh': return `Ø${s.d1}@${s.s1}/Ø${s.d2}@${s.s2}`;
  }
}

/* ------------------------------------------------------------------ conversion with its trace (scenarios A, D, G) */
export type QtyUnit = 'm' | 'piece' | 'kg' | 't' | 'm2';
export interface Converted { kg: string; trace: { dataset: string; version: number; formula: string; perUnit: string } }
export type ConvertIssue = 'no-weight' | 'piece-length' | 'unit' | 'amount';
export function convertToKg(subject: Subject, qty: string, unit: QtyUnit, pieceLengthM?: string | null): Converted | ConvertIssue {
  let q: Decimal; try { q = D(qty); } catch { return 'amount'; }
  if (!q.isFinite() || q.lt(0)) return 'amount';
  const dataset = subject.kind === 'section' ? 'steel-sections' : 'steel-formulas';
  const version = subject.kind === 'section' ? STEEL_SECTIONS_VERSION : 1;
  if (unit === 'kg') return { kg: q.toString(), trace: { dataset, version, formula: 'kg', perUnit: '1' } };
  if (unit === 't') return { kg: q.mul(1000).toString(), trace: { dataset, version, formula: 't × 1000', perUnit: '1000' } };
  if (unit === 'm2') {
    const w = kgPerSquareMetre(subject);
    if (!w) return 'no-weight';
    return { kg: q.mul(w).toDecimalPlaces(3).toString(), trace: { dataset, version, formula: `m² × ${w} kg/m²`, perUnit: w } };
  }
  const w = kgPerMetre(subject);
  if (!w) return 'no-weight';
  if (unit === 'm') return { kg: q.mul(w).toDecimalPlaces(3).toString(), trace: { dataset, version, formula: `m × ${w} kg/m`, perUnit: w } };
  if (unit === 'piece') {
    let len: Decimal; try { len = D(pieceLengthM ?? ''); } catch { return 'piece-length'; }
    if (!len.isFinite() || len.lte(0)) return 'piece-length';
    return { kg: q.mul(len).mul(w).toDecimalPlaces(3).toString(), trace: { dataset, version, formula: `pieces × ${len.toString()} m × ${w} kg/m`, perUnit: len.mul(w).toDecimalPlaces(3).toString() } };
  }
  return 'unit';
}

/* scenario E: the weighbridge against the theoretical weight; outside the tolerance (default ±3 %) a second person confirms */
export function weighbridgeCheck(theoreticalKg: string, measuredKg: string, tolerancePct = 3): { deviationPct: string; outside: boolean } {
  const th = D(theoreticalKg);
  if (th.lte(0)) return { deviationPct: '0', outside: false };
  const dev = D(measuredKg).minus(th).div(th).mul(100);
  return { deviationPct: dev.toDecimalPlaces(2).toString(), outside: dev.abs().gt(tolerancePct) };
}

/* ------------------------------------------------------------------ general units (R-10): a factor to SI, same kind only
   AUD #22/#14/#28: a quantity's kind is part of its meaning, so these never convert into one another:
   - pressure on an unstated basis (also a difference), gauge pressure (…g) and absolute pressure (…a): from one basis to the
     other needs the atmosphere at the time, which the engine does not guess ('basis');
   - a temperature (with its offset) and a temperature difference (Δ, no offset);
   - a plain ratio (%, fraction), a volume (mole) fraction (ppmv, %vol) and a mass fraction (ppmw, %wt).
   A text that is not a number is an issue ('number'), never an exception. */
export type UnitKind = 'length' | 'mass' | 'volume' | 'area' | 'pressure' | 'pressure-gauge' | 'pressure-absolute' | 'temperature' | 'temperature-difference' | 'ratio' | 'volume-fraction' | 'mass-fraction' | 'conductivity' | 'resistivity' | 'cell-constant';
const UNITS: Record<string, { kind: UnitKind; f: number; o?: number }> = {
  mm: { kind: 'length', f: 0.001 }, cm: { kind: 'length', f: 0.01 }, m: { kind: 'length', f: 1 }, km: { kind: 'length', f: 1000 }, in: { kind: 'length', f: 0.0254 }, ft: { kind: 'length', f: 0.3048 },
  g: { kind: 'mass', f: 0.001 }, kg: { kind: 'mass', f: 1 }, t: { kind: 'mass', f: 1000 }, lb: { kind: 'mass', f: 0.45359237 },
  l: { kind: 'volume', f: 0.001 }, m3: { kind: 'volume', f: 1 }, gal: { kind: 'volume', f: 0.003785411784 },
  m2: { kind: 'area', f: 1 }, cm2: { kind: 'area', f: 0.0001 }, ft2: { kind: 'area', f: 0.09290304 }, ha: { kind: 'area', f: 10000 },
  pa: { kind: 'pressure', f: 1 }, kpa: { kind: 'pressure', f: 1000 }, mpa: { kind: 'pressure', f: 1e6 }, bar: { kind: 'pressure', f: 1e5 }, psi: { kind: 'pressure', f: 6894.757293168 },
  kpag: { kind: 'pressure-gauge', f: 1000 }, barg: { kind: 'pressure-gauge', f: 1e5 }, psig: { kind: 'pressure-gauge', f: 6894.757293168 },
  kpaa: { kind: 'pressure-absolute', f: 1000 }, bara: { kind: 'pressure-absolute', f: 1e5 }, psia: { kind: 'pressure-absolute', f: 6894.757293168 },
  c: { kind: 'temperature', f: 1, o: 273.15 }, k: { kind: 'temperature', f: 1, o: 0 }, f: { kind: 'temperature', f: 5 / 9, o: 255.3722222222222 },
  dc: { kind: 'temperature-difference', f: 1 }, dk: { kind: 'temperature-difference', f: 1 }, df: { kind: 'temperature-difference', f: 5 / 9 },
  pct: { kind: 'ratio', f: 0.01 }, frac: { kind: 'ratio', f: 1 },
  ppmv: { kind: 'volume-fraction', f: 1e-6 }, pctvol: { kind: 'volume-fraction', f: 0.01 },
  ppmw: { kind: 'mass-fraction', f: 1e-6 }, pctwt: { kind: 'mass-fraction', f: 0.01 },
  /* AUD #23: conductivity, its reciprocal resistivity, and a cell's constant are three kinds (κ = K·G, ρ = 1/κ) */
  's/m': { kind: 'conductivity', f: 1 }, 'ms/cm': { kind: 'conductivity', f: 0.1 }, 'us/cm': { kind: 'conductivity', f: 1e-4 },
  'ohm.m': { kind: 'resistivity', f: 1 }, 'ohm.cm': { kind: 'resistivity', f: 0.01 }, 'mohm.cm': { kind: 'resistivity', f: 1e4 },
  '1/m': { kind: 'cell-constant', f: 1 }, '1/cm': { kind: 'cell-constant', f: 100 },
};
const PRESSURES: readonly UnitKind[] = ['pressure', 'pressure-gauge', 'pressure-absolute'];
export const UNIT_CODES = Object.keys(UNITS);
/* the symbol shown for each code (language-neutral) */
const SYMBOLS: Record<string, string> = { m3: 'm³', m2: 'm²', cm2: 'cm²', ft2: 'ft²', pa: 'Pa', kpa: 'kPa', mpa: 'MPa', kpag: 'kPa(g)', barg: 'bar(g)', psig: 'psi(g)', kpaa: 'kPa(a)', bara: 'bar(a)', psia: 'psi(a)',
  's/m': 'S/m', 'ms/cm': 'mS/cm', 'us/cm': 'µS/cm', 'ohm.m': 'Ω·m', 'ohm.cm': 'Ω·cm', 'mohm.cm': 'MΩ·cm', '1/m': 'm⁻¹', '1/cm': 'cm⁻¹',
  c: '°C', k: 'K', f: '°F', dc: 'Δ°C', dk: 'ΔK', df: 'Δ°F', pct: '%', frac: '—', ppmv: 'ppm(v)', pctvol: '%vol', ppmw: 'ppm(w)', pctwt: '%wt' };
export const unitSymbol = (code: string): string => SYMBOLS[code.toLowerCase()] ?? code;
export const unitKind = (code: string): UnitKind | null => UNITS[code.toLowerCase()]?.kind ?? null;
export type UnitConvertIssue = 'unit' | 'kind' | 'basis' | 'number';
export function convertUnit(qty: string, from: string, to: string): string | UnitConvertIssue {
  const a = UNITS[from.toLowerCase()]; const b = UNITS[to.toLowerCase()];
  if (!a || !b) return 'unit';
  if (a.kind !== b.kind) return PRESSURES.includes(a.kind) && PRESSURES.includes(b.kind) ? 'basis' : 'kind';
  let x: Decimal;
  try { x = new Decimal(String(qty).trim()); } catch { return 'number'; }
  if (!x.isFinite()) return 'number';
  const si = x.mul(a.f).plus(a.o ?? 0);
  return si.minus(b.o ?? 0).div(b.f).toSignificantDigits(12).toString();
}

/* AUD #28: a gas's mass concentration from its mole (volume) fraction, only through this explicit ideal-gas function with
   every assumption declared: molar mass M (g/mol), absolute pressure P (Pa), temperature T (K) and the basis (dry or wet,
   carried, never converted here). mg/m³ = x(ppmv) × M × P ÷ (R × T) × 0.001, R = 8.314462618 J/(mol·K). No default
   reference conditions; a non-positive input is an issue. */
export const GAS_CONSTANT = '8.314462618';
export function idealGasMgPerM3(x: { ppmv: string; molarMass: string; pressurePa: string; temperatureK: string; basis: 'dry' | 'wet' }): { mgPerM3: string; basis: 'dry' | 'wet'; formula: string } | 'number' | 'range' {
  let v: Decimal[];
  try { v = [x.ppmv, x.molarMass, x.pressurePa, x.temperatureK].map((s) => new Decimal(String(s).trim())); } catch { return 'number'; }
  if (v.some((d) => !d.isFinite())) return 'number';
  const [ppm, M, P, T] = v as [Decimal, Decimal, Decimal, Decimal];
  if (ppm.isNegative() || !M.gt(0) || !P.gt(0) || !T.gt(0)) return 'range';
  const mg = ppm.mul(M).mul(P).div(new Decimal(GAS_CONSTANT).mul(T)).mul('0.001');
  return { mgPerM3: mg.toSignificantDigits(8).toString(), basis: x.basis, formula: 'ppmv × M × P / (R × T) × 0.001' };
}

/* R-09, scenario H: theoretical coverage m²/l = volume solids % × 10 ÷ dry film µm; practical with the loss */
export function paintNeed(volumeSolidsPct: string, dryFilmMicron: string, lossPct: string, areaM2: string): { theoretical: string; litres: string } {
  const th = D(volumeSolidsPct).mul(10).div(dryFilmMicron);
  const practical = th.mul(D(1).minus(D(lossPct).div(100)));
  return { theoretical: th.toDecimalPlaces(2).toString(), litres: practical.lte(0) ? '0' : D(areaM2).div(practical).toDecimalPlaces(1).toString() };
}

/* ------------------------------------------------------------------ market names (§3) */
export interface Alias { alias: string; subject: Subject }
export interface Candidate { subject: Subject; label: string; why: 'alias' | 'market' | 'standard' }
/* Persian and Arabic digits, ×, *, x and «در» read alike; the Persian decimal separator as a point */
export function normalizeDesignation(text: string): string {
  return text.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[٫]/g, '.').replace(/‌/g, ' ').replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/\s*(×|\*|\bx\b|\sدر\s)\s*/gi, 'x').replace(/(\d)\s*x\s*(\d)/gi, '$1x$2').replace(/[،,]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}
const num = (s: string | undefined) => (s === undefined ? NaN : Number(s));
const sec = (family: SectionFamily, size: string): Candidate | null => (sectionDims(family, size) ? { subject: { kind: 'section', family, size }, label: sectionLabel(family, size), why: 'market' } : null);
/* the meanings a text may have, the likeliest first; a company's own names (aliases) come before the base list. Nothing is
   chosen for the user: with several meanings (an angle without its thickness, a «هاش» without its weight) all are listed */
export function parseDesignation(text: string, aliases: readonly Alias[] = []): Candidate[] {
  const t = normalizeDesignation(text);
  if (!t) return [];
  const out: Candidate[] = [];
  const push = (c: Candidate | null) => { if (c && !out.some((o) => o.label === c.label)) out.push(c); };
  for (const a of aliases) if (t.includes(normalizeDesignation(a.alias))) push({ subject: a.subject, label: subjectLabel(a.subject), why: 'alias' });
  const n = t.match(/\d+(?:\.\d+)?/g) ?? [];
  const first = num(n[0]);
  /* the standard designations: IPE 200, HEB200, HE-B 200, UNP 100, L 60x60x6 */
  const std = t.match(/\b(ipe|inp|he-?aa|he-?a|he-?b|he-?m|unp|upe)\s*-?\s*(\d+)/);
  if (std) {
    const code = std[1]!.replace('-', '');
    const fam = ({ ipe: 'IPE', inp: 'INP', hea: 'HE-A', heb: 'HE-B', hem: 'HE-M', heaa: 'HE-AA', unp: 'UNP', upe: 'UPE' } as Record<string, SectionFamily>)[code]!;
    const c = sec(fam, std[2]!);
    if (c) push({ ...c, why: 'standard' });
  }
  const lstd = t.match(/\bl\s*(\d+)x(\d+)x(\d+(?:\.\d+)?)/);
  if (lstd) { const c = sec('L', `${lstd[1]}x${lstd[2]}x${lstd[3]}`); if (c) push({ ...c, why: 'standard' }); }
  /* the engine's own labels read back (PL 10, FL 50×5, Ø16, Ø114.3×6.02, RD 20, SQ 20, T 60, plate 10, pl-10mm) */
  const lab = t.match(/^(?:pl|plate)\s*-?\s*(\d+(?:\.\d+)?)\s*(?:mm)?$/);
  if (lab) push({ subject: { kind: 'plate', t: num(lab[1]) }, label: `PL ${num(lab[1])}`, why: 'standard' });
  const flab = t.match(/^(?:fl|flat)\s*-?\s*(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
  if (flab) push({ subject: { kind: 'flat', b: num(flab[1]), t: num(flab[2]) }, label: `FL ${num(flab[1])}×${num(flab[2])}`, why: 'standard' });
  const dia = t.match(/^ø\s*(\d+(?:\.\d+)?)(?:x(\d+(?:\.\d+)?))?$/);
  if (dia) push(dia[2] ? { subject: { kind: 'pipe', od: num(dia[1]), t: num(dia[2]) }, label: `Ø${num(dia[1])}×${num(dia[2])}`, why: 'standard' } : { subject: { kind: 'rebar', d: num(dia[1]) }, label: `Ø${num(dia[1])}`, why: 'standard' });
  const bar = t.match(/^(rd|sq)\s*(\d+(?:\.\d+)?)$/);
  if (bar) push(bar[1] === 'rd' ? { subject: { kind: 'round-bar', d: num(bar[2]) }, label: `RD ${num(bar[2])}`, why: 'standard' } : { subject: { kind: 'square-bar', a: num(bar[2]) }, label: `SQ ${num(bar[2])}`, why: 'standard' });
  const tee = t.match(/^t\s*(\d+)$/);
  if (tee) { const c = sec('T', tee[1]!); if (c) push({ ...c, why: 'standard' }); }
  const cm = (v: number) => String(v * 10);
  if (/(هاش|اچ|بال ?پهن|بال‌پهن)/.test(t) && Number.isFinite(first)) {
    const order: SectionFamily[] = /فوق ?سنگین/.test(t) ? ['HE-M'] : /سبک/.test(t) ? ['HE-A'] : /سنگین/.test(t) ? ['HE-B'] : ['HE-B', 'HE-A', 'HE-M'];
    for (const f of order) push(sec(f, cm(first)) ?? sec(f, String(first)));
  } else if (/(روسی|inp)/.test(t) && Number.isFinite(first)) push(sec('INP', cm(first)) ?? sec('INP', String(first)));
  else if (/(تیرآهن|تیر آهن|تیر|نیم ?پهن)/.test(t) && Number.isFinite(first)) push(sec('IPE', cm(first)) ?? sec('IPE', String(first)));
  if (/ناودانی/.test(t) && Number.isFinite(first)) {
    const vals = n.map(num).filter((v) => v !== 0);
    const size = vals[0]!;
    if (/upe/.test(t)) push(sec('UPE', cm(size)) ?? sec('UPE', String(size)));
    else push(sec('UNP', cm(size)) ?? sec('UNP', String(size)));
  }
  if (/نبشی/.test(t) && Number.isFinite(first)) {
    const pair = t.match(/(\d+)x(\d+)/);
    let a: number; let b: number;
    if (pair) { a = num(pair[1]) * 10; b = num(pair[2]) * 10; } else { a = first * 10; b = a; }
    const thick = t.match(/(?:ضخامت|ض)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:میل|mm)/);
    const tt = thick ? num(thick[1] ?? thick[2]) : NaN;
    const rows = sectionsOf('L').filter((x) => x.h === Math.max(a, b) && x.b === Math.min(a, b));
    for (const x of rows) if (!Number.isFinite(tt) || x.tw === tt) push({ subject: { kind: 'section', family: 'L', size: x.size }, label: sectionLabel('L', x.size), why: 'market' });
  }
  if (/سپری/.test(t) && Number.isFinite(first)) push(sec('T', cm(first)) ?? sec('T', String(first)));
  if (/(میلگرد|آرماتور|میل گرد)/.test(t) && Number.isFinite(first) && first >= 6 && first <= 40) push({ subject: { kind: 'rebar', d: first }, label: `Ø${first}`, why: 'market' });
  if (/لوله/.test(t) && Number.isFinite(first)) {
    const inch = /اینچ|"|inch/.test(t) ? NPS_OD[String(first)] : undefined;
    const od = inch ?? first;
    const th = t.match(/(?:ضخامت|ض)\s*(\d+(?:\.\d+)?)/);
    const wall = th ? num(th[1]) : inch ? NPS_STD_WALL[String(first)] : NaN;
    if (Number.isFinite(wall)) push({ subject: { kind: 'pipe', od, t: wall }, label: `Ø${od}×${wall}`, why: 'market' });
  }
  if (/ورق/.test(t) && Number.isFinite(first) && first > 0 && first <= 200) push({ subject: { kind: 'plate', t: first }, label: `PL ${first}`, why: 'market' });
  const fl = t.match(/تسمه\s*(\d+)x(\d+(?:\.\d+)?)/);
  if (fl) push({ subject: { kind: 'flat', b: num(fl[1]), t: num(fl[2]) }, label: `FL ${fl[1]}×${fl[2]}`, why: 'market' });
  return out;
}
/* pipe by nominal inch: outside diameter and the standard wall (schedule 40), mm */
export const NPS_OD: Record<string, number> = { '0.5': 21.3, '0.75': 26.7, '1': 33.4, '1.25': 42.2, '1.5': 48.3, '2': 60.3, '2.5': 73, '3': 88.9, '4': 114.3, '5': 141.3, '6': 168.3, '8': 219.1, '10': 273, '12': 323.9 };
export const NPS_STD_WALL: Record<string, number> = { '0.5': 2.77, '0.75': 2.87, '1': 3.38, '1.25': 3.56, '1.5': 3.68, '2': 3.91, '2.5': 5.16, '3': 5.49, '4': 6.02, '5': 6.55, '6': 7.11, '8': 8.18, '10': 9.27, '12': 9.53 };

/* the quantity part of a smart field's text: «۱۴ شاخه»، «۱۲ متری»، «۱۲۰ متر»، «۵۰۰ کیلو»، «۲ تن»، «۱۲ مترمربع» */
export function quantityText(text: string): { qty: string | null; unit: QtyUnit | null; pieceLengthM: string | null } {
  const t = normalizeDesignation(text);
  const piece = t.match(/(\d+(?:\.\d+)?)\s*(?:شاخه|عدد|تا)(?=\s|$)/);
  const pieceLen = t.match(/(\d+(?:\.\d+)?)\s*متری/);
  const area = t.match(/(\d+(?:\.\d+)?)\s*(?:مترمربع|متر مربع|m2)/);
  const metre = t.match(/(\d+(?:\.\d+)?)\s*(?:متر|m)(?=\s|$)/);
  const kg = t.match(/(\d+(?:\.\d+)?)\s*(?:کیلو|کیلوگرم|kg)/);
  const ton = t.match(/(\d+(?:\.\d+)?)\s*(?:تن|t)(?=\s|$)/);
  if (piece) return { qty: piece[1]!, unit: 'piece', pieceLengthM: pieceLen?.[1] ?? null };
  if (area) return { qty: area[1]!, unit: 'm2', pieceLengthM: null };
  if (metre) return { qty: metre[1]!, unit: 'm', pieceLengthM: null };
  if (kg) return { qty: kg[1]!, unit: 'kg', pieceLengthM: null };
  if (ton) return { qty: ton[1]!, unit: 't', pieceLengthM: null };
  return { qty: null, unit: null, pieceLengthM: pieceLen?.[1] ?? null };
}
