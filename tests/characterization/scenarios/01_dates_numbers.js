/* Dates (Gregorian / Jalali day numbers), weekdays, month arithmetic and number
   formatting/parsing. All inputs are fixed literals; nothing depends on "today". */
function scenario() {
  const isoDates = ['1970-01-01', '2000-02-29', '2024-03-19', '2024-03-20', '2025-03-20', '2025-03-21', '2026-03-20', '2026-03-21', '2026-11-25', '2027-03-21', '2029-03-20', '2030-12-31'];
  const dates = isoDates.map(iso => { const dn = iso2dn(iso), j = dn2j(dn); return { iso, dn, back: dn2iso(dn), jalali: j, jalaliBack: j2dn(j[0], j[1], j[2]), weekdaySat0: pwd(dn), monthKey: monthKey(dn) }; });
  const jYears = [1399, 1400, 1401, 1402, 1403, 1404, 1405, 1406, 1407, 1408, 1412];
  const jalali = jYears.map(y => ({ y, leap: jLeap(y), esfandLen: jMonthLen(y, 12), firstDay: dn2iso(j2dn(y, 1, 1)) }));
  const addMonthsCases = [['2026-01-31', 1], ['2026-01-31', 2], ['2024-01-31', 1], ['2026-03-31', -1], ['2026-12-15', 1], ['2026-05-10', 12], ['2026-05-10', -13]]
    .map(([iso, k]) => ({ iso, k, out: dn2iso(addMonths(iso2dn(iso), k)) }));
  const nums = [0, 1, -1, 1234.5, 1234567.891, -9876543.21, 0.004, 0.005, 1e12, 315100.00, null, '', 'abc'];
  PREF.fa = false; const fmtEn = nums.map(x => ({ x, d0: fmtN(x, 0), d2: fmtN(x, 2) })); const pctEn = [0, 0.125, 0.5, 1, 1.2345].map(x => ({ x, p0: fmtP(x), p1: fmtP(x, 1) }));
  PREF.fa = true; const fmtFa = nums.map(x => ({ x, d0: fmtN(x, 0), d2: fmtN(x, 2) }));
  const parse = ['1234', '1,234.5', '۱٬۲۳۴٫۵', '١٢٣', '12/5', '-3', '50%', '', '-', 'abc', ' 7 '].map(s => ({ s, out: parseNum(s) }));
  const clampCases = [[5, 0, 1], [-2, 0, 1], [0.3, 0, 1]].map(a => ({ a, out: clamp(a[0], a[1], a[2]) }));
  PREF.cal = 'j'; PREF.fa = false; const fmtJ = isoDates.slice(0, 5).map(iso => ({ iso, std: fmtD(iso2dn(iso)), long: fmtD(iso2dn(iso), 'long'), md: fmtD(iso2dn(iso), 'md') }));
  PREF.cal = 'g'; const fmtG = isoDates.slice(0, 5).map(iso => ({ iso, std: fmtD(iso2dn(iso)), my: fmtD(iso2dn(iso), 'my') }));
  PREF.cal = 'j'; PREF.fa = true;
  return { inputs: { isoDates, jYears, nums }, outputs: { dates, jalali, addMonthsCases, fmtEn, fmtFa, pctEn, parse, clampCases, fmtJ, fmtG } };
}
