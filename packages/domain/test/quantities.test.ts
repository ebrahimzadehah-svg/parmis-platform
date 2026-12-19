import { describe, expect, it } from 'vitest';
import { subjectLabel, convertToKg, convertUnit, unitKind, idealGasMgPerM3, kgPerMetre, kgPerSquareMetre, normalizeDesignation, paintNeed, paintPerMetre, parseDesignation, quantityText, sectionArea, sectionDims, sectionsOf, SECTION_FAMILIES, weighbridgeCheck, type SectionFamily } from '../src/quantities';
import { STEEL_SECTIONS_VERSION } from '../src/steel-sections';
import { BOOK } from './steel-book';

/* RD-1 R-01: every section's computed area and weight against the book within 0.5 % (either figure: the book rounds the
   weight from the area to three significant figures), and the paint surface where the coating table gives it */
describe('steel sections: computed from their dimensions, checked against the book (≤ 0.5 %)', () => {
  it('every row of the dataset is in the book check and passes', () => {
    const total = SECTION_FAMILIES.reduce((t, f) => t + sectionsOf(f).length, 0);
    expect(total).toBe(BOOK.length);
    const bad: string[] = [];
    for (const [family, size, bookA, bookG, bookU] of BOOK) {
      const x = sectionDims(family as SectionFamily, size)!;
      expect(x, `${family} ${size}`).not.toBeNull();
      const A = sectionArea(x) / 100;
      const G = Number(kgPerMetre({ kind: 'section', family: family as SectionFamily, size }));
      const dev = Math.min(Math.abs(A - bookA) / bookA, Math.abs(G - bookG) / bookG) * 100;
      if (dev > 0.5) bad.push(`${family} ${size}: ${dev.toFixed(2)} %`);
      if (bookU !== null) {
        const U = Number(paintPerMetre({ kind: 'section', family: family as SectionFamily, size }));
        if (Math.abs(U - bookU) > 0.005 && Math.abs(U - bookU) / bookU > 0.005) bad.push(`${family} ${size} paint ${U} / ${bookU}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('well-known values', () => {
    expect(kgPerMetre({ kind: 'section', family: 'IPE', size: '200' })).toBe('22.36');
    expect(Number(kgPerMetre({ kind: 'section', family: 'HE-B', size: '200' }))).toBeCloseTo(61.3, 0);
    expect(Number(kgPerMetre({ kind: 'section', family: 'L', size: '60x60x6' }))).toBeCloseTo(5.42, 1);
    expect(paintPerMetre({ kind: 'section', family: 'IPE', size: '200' })).toBe('0.768');
    expect(paintPerMetre({ kind: 'section', family: 'UNP', size: '100' })).toBeNull();
    expect(sectionDims('IPE', '210')).toBeNull();
  });
});

describe('formulas: rebar, pipe, plate, flat, bars, mesh', () => {
  it('rebar by d²/162 (scenario D: Ø16, 120 m ≈ 189.6 kg)', () => {
    expect(kgPerMetre({ kind: 'rebar', d: 16 })).toBe('1.58');
    expect(convertToKg({ kind: 'rebar', d: 16 }, '120', 'm')).toMatchObject({ kg: '189.6' });
  });
  it('pipe, plate, flat, round and square bar, mesh', () => {
    expect(Number(kgPerMetre({ kind: 'pipe', od: 114.3, t: 6.02 }))).toBeCloseTo(16.07, 1);
    expect(kgPerMetre({ kind: 'pipe', od: 50, t: 25 })).toBeNull();
    expect(kgPerSquareMetre({ kind: 'plate', t: 10 })).toBe('78.5');
    expect(kgPerMetre({ kind: 'flat', b: 50, t: 5 })).toBe('1.963');
    expect(Number(kgPerMetre({ kind: 'round-bar', d: 20 }))).toBeCloseTo(2.466, 3);
    expect(kgPerMetre({ kind: 'square-bar', a: 20 })).toBe('3.14');
    expect(kgPerSquareMetre({ kind: 'mesh', d1: 8, s1: 200, d2: 8, s2: 200 })).toBe('3.951');
    expect(kgPerMetre({ kind: 'plate', t: 10 })).toBeNull();
    expect(kgPerSquareMetre({ kind: 'rebar', d: 10 })).toBeNull();
    expect(paintPerMetre({ kind: 'pipe', od: 100, t: 5 })).toBe('0.314');
  });
});

describe('conversion with its trace', () => {
  it('scenario A: 14 pieces of 12 m of HE-B 200, with dataset and version', () => {
    const r = convertToKg({ kind: 'section', family: 'HE-B', size: '200' }, '14', 'piece', '12');
    expect(r).toMatchObject({ trace: { dataset: 'steel-sections', version: STEEL_SECTIONS_VERSION } });
    const w = Number(kgPerMetre({ kind: 'section', family: 'HE-B', size: '200' }));
    expect(Number((r as { kg: string }).kg)).toBeCloseTo(14 * 12 * w, 2);
  });
  it('scenario G: metres to kilograms only for what has a weight per metre; a piece needs its length', () => {
    expect(convertToKg({ kind: 'plate', t: 10 }, '5', 'm')).toBe('no-weight');
    expect(convertToKg({ kind: 'plate', t: 10 }, '2', 'm2')).toMatchObject({ kg: '157' });
    expect(convertToKg({ kind: 'rebar', d: 12 }, '3', 'piece')).toBe('piece-length');
    expect(convertToKg({ kind: 'rebar', d: 12 }, '3', 'piece', '0')).toBe('piece-length');
    expect(convertToKg({ kind: 'rebar', d: 12 }, '-1', 'm')).toBe('amount');
    expect(convertToKg({ kind: 'rebar', d: 12 }, '2', 't')).toMatchObject({ kg: '2000' });
    expect(convertToKg({ kind: 'rebar', d: 12 }, '7', 'kg')).toMatchObject({ kg: '7' });
  });
  it('scenario E: the weighbridge outside ±3 % needs a second person', () => {
    const th = (convertToKg({ kind: 'section', family: 'IPE', size: '200' }, '20', 'piece', '12') as { kg: string }).kg;
    expect(weighbridgeCheck(th, '5100').outside).toBe(true);
    expect(weighbridgeCheck(th, '5300').outside).toBe(false);
    expect(weighbridgeCheck('100', '103').outside).toBe(false);
    expect(weighbridgeCheck('100', '103.1').outside).toBe(true);
    expect(weighbridgeCheck('100', '96.9', 3)).toEqual({ deviationPct: '-3.1', outside: true });
    expect(weighbridgeCheck('0', '5').outside).toBe(false);
  });
});

describe('units and paint', () => {
  it('only within one kind; temperature with its offset', () => {
    expect(convertUnit('1', 'ft', 'm')).toBe('0.3048');
    expect(convertUnit('2', 't', 'kg')).toBe('2000');
    expect(convertUnit('10', 'bar', 'psi')).toBe('145.03773773');
    expect(convertUnit('100', 'c', 'f')).toBe('212');
    expect(convertUnit('1', 'm', 'kg')).toBe('kind');
    expect(convertUnit('1', 'm', 'furlong')).toBe('unit');
  });
  it('AUD #22: a kind is part of the meaning (pressure basis, temperature difference, fractions); text is an issue', () => {
    expect(convertUnit('10', 'barg', 'psig')).toBe('145.03773773');
    expect(convertUnit('2', 'bara', 'kpaa')).toBe('200');
    expect(convertUnit('1', 'barg', 'bara')).toBe('basis');
    expect(convertUnit('1', 'bar', 'barg')).toBe('basis');
    expect(convertUnit('1', 'psia', 'bar')).toBe('basis');
    expect(convertUnit('10', 'dc', 'df')).toBe('18');
    expect(convertUnit('10', 'dc', 'dk')).toBe('10');
    expect(convertUnit('10', 'c', 'dc')).toBe('kind');
    expect(convertUnit('25', 'pct', 'frac')).toBe('0.25');
    expect(convertUnit('1.5', 'pctvol', 'ppmv')).toBe('15000');
    expect(convertUnit('100', 'ppmv', 'ppmw')).toBe('kind');
    expect(convertUnit('5', 'pct', 'pctvol')).toBe('kind');
    expect(convertUnit('abc', 'm', 'mm')).toBe('number');
    expect(convertUnit('', 'm', 'mm')).toBe('number');
    expect(convertUnit('Infinity', 'm', 'mm')).toBe('number');
    expect(unitKind('BARG')).toBe('pressure-gauge');
    expect(unitKind('furlong')).toBeNull();
  });
  it('AUD #23/#28: conductivity, resistivity and cell constant are kinds; mg/m³ only through the declared ideal-gas function', () => {
    expect(convertUnit('1413', 'us/cm', 's/m')).toBe('0.1413');
    expect(convertUnit('1.413', 'ms/cm', 'us/cm')).toBe('1413');
    expect(convertUnit('7.07714', 'ohm.m', 'ohm.cm')).toBe('707.714');
    expect(convertUnit('1', '1/cm', '1/m')).toBe('100');
    expect(convertUnit('1', 's/m', 'ohm.m')).toBe('kind');
    expect(convertUnit('1', '1/cm', 'us/cm')).toBe('kind');
    expect(convertUnit('100', 'ppmv', 'pctwt')).toBe('kind');
    const co2 = idealGasMgPerM3({ ppmv: '100', molarMass: '44.01', pressurePa: '101325', temperatureK: '298.15', basis: 'dry' });
    expect(typeof co2 === 'object' && co2.mgPerM3).toBe('179.88667');
    expect(typeof co2 === 'object' && co2.basis).toBe('dry');
    expect(idealGasMgPerM3({ ppmv: '100', molarMass: '44.01', pressurePa: '101325', temperatureK: '0', basis: 'wet' })).toBe('range');
    expect(idealGasMgPerM3({ ppmv: '-1', molarMass: '44.01', pressurePa: '101325', temperatureK: '298.15', basis: 'dry' })).toBe('range');
    expect(idealGasMgPerM3({ ppmv: 'x', molarMass: '44.01', pressurePa: '101325', temperatureK: '298.15', basis: 'dry' })).toBe('number');
  });
  it('scenario H: 55 % solids at 75 µm with 30 % loss over 65 m²', () => {
    expect(paintNeed('55', '75', '30', '65')).toEqual({ theoretical: '7.33', litres: '12.7' });
    expect(paintNeed('55', '75', '100', '65').litres).toBe('0');
  });
});

describe('market names (§3)', () => {
  const labels = (t: string) => parseDesignation(t).map((c) => c.label);
  it('Persian digits and separators read alike', () => {
    expect(normalizeDesignation('قوطی ۴۰ در ۴۰')).toBe('قوطی 40x40');
    expect(normalizeDesignation('L 60*60×6')).toBe('l 60x60x6');
  });
  it('scenarios A and B: «اچ ۲۰» offers HE-B first; «هاش سبک ۲۰» is HE-A only', () => {
    expect(labels('اچ ۲۰، ۱۴ شاخه ۱۲ متری')).toEqual(['HE-B 200', 'HE-A 200', 'HE-M 200']);
    expect(labels('هاش سبک ۲۰')).toEqual(['HE-A 200']);
    expect(labels('هاش فوق سنگین ۲۰')).toEqual(['HE-M 200']);
    expect(labels('هاش سنگین ۲۰')).toEqual(['HE-B 200']);
  });
  it('IPE, INP, channels, T, standard designations', () => {
    expect(labels('تیرآهن ۱۴')).toEqual(['IPE 140']);
    expect(labels('تیرآهن روسی ۲۰')).toEqual(['INP 200']);
    expect(labels('ناودانی ۱۰')).toEqual(['UNP 100']);
    expect(labels('ناودانی UPE ۱۰')).toEqual(['UPE 100']);
    expect(labels('سپری ۶')).toEqual(['T 60']);
    expect(labels('HEB200')).toEqual(['HE-B 200']);
    expect(labels('IPE 300')).toEqual(['IPE 300']);
  });
  it('scenario C: an angle without its thickness lists the thicknesses; with it, one', () => {
    const six = labels('نبشی ۶');
    expect(six.length).toBeGreaterThan(1);
    expect(six.every((l) => l.startsWith('L 60×60×'))).toBe(true);
    expect(labels('نبشی ۶ ضخامت ۶')).toEqual(['L 60×60×6']);
    expect(labels('نبشی ۶ ۶ میل')).toEqual(['L 60×60×6']);
    expect(labels('نبشی ۸×۶').every((l) => l.startsWith('L 80×60×'))).toBe(true);
    expect(labels('L 60x60x6')).toEqual(['L 60×60×6']);
  });
  it('rebar, pipe by inch, plate, flat; nothing guessed for unknown text', () => {
    expect(labels('میلگرد ۱۶')).toEqual(['Ø16']);
    expect(labels('آرماتور ۱۴ آجدار')).toEqual(['Ø14']);
    expect(labels('لوله مانیسمان ۴ اینچ')).toEqual(['Ø114.3×6.02']);
    expect(labels('ورق ۱۰ میل')).toEqual(['PL 10']);
    expect(labels('تسمه ۵۰×۵')).toEqual(['FL 50×5']);
    expect(labels('سیمان')).toEqual([]);
    expect(labels('تیرآهن ۲۱')).toEqual([]);
  });
  it('scenario I: a company\'s own name comes first, only where it is given', () => {
    const aliases = [{ alias: 'تیرآهن ذوب ۲۰', subject: { kind: 'section' as const, family: 'IPE' as const, size: '200' } }];
    expect(parseDesignation('تیرآهن ذوب ۲۰', aliases)[0]).toMatchObject({ label: 'IPE 200', why: 'alias' });
    expect(parseDesignation('تیرآهن ذوب ۲۰')[0]?.why).toBe('market');
  });
  it('every label of the engine reads back to the same subject (round trip)', () => {
    const subjects = [
      ...SECTION_FAMILIES.flatMap((f) => sectionsOf(f).map((x) => ({ kind: 'section' as const, family: f, size: x.size }))),
      { kind: 'rebar' as const, d: 16 }, { kind: 'pipe' as const, od: 114.3, t: 6.02 }, { kind: 'plate' as const, t: 10 }, { kind: 'plate' as const, t: 2.5 },
      { kind: 'flat' as const, b: 50, t: 5 }, { kind: 'round-bar' as const, d: 20 }, { kind: 'square-bar' as const, a: 20 },
    ];
    const lost = subjects.filter((s) => !parseDesignation(subjectLabel(s)).some((c) => JSON.stringify(c.subject) === JSON.stringify(s))).map(subjectLabel);
    expect(lost).toEqual([]);
    for (const v of ['PL10', 'PL 10', 'PL 10mm', 'pl-10', 'plate 10']) expect(parseDesignation(v).map((c) => c.label)).toEqual(['PL 10']);
  });
  it('the quantity part', () => {
    expect(quantityText('اچ ۲۰، ۱۴ شاخه ۱۲ متری')).toEqual({ qty: '14', unit: 'piece', pieceLengthM: '12' });
    expect(quantityText('میلگرد ۱۶ ۱۲۰ متر')).toEqual({ qty: '120', unit: 'm', pieceLengthM: null });
    expect(quantityText('ورق ۱۰ ۱۲ مترمربع')).toEqual({ qty: '12', unit: 'm2', pieceLengthM: null });
    expect(quantityText('۵۰۰ کیلو')).toEqual({ qty: '500', unit: 'kg', pieceLengthM: null });
    expect(quantityText('۲ تن')).toEqual({ qty: '2', unit: 't', pieceLengthM: null });
    expect(quantityText('تیرآهن ۲۰')).toEqual({ qty: null, unit: null, pieceLengthM: null });
  });
});
