# Legacy payroll calculation — reverse-engineering notes (draft)

Scope: `baseline/src/07-app.js` and `baseline/src/08-fix.js`. All line numbers are **file lines in the split files**
(original HTML line = file line + 743 for `07-app.js`, + 34919 for `08-fix.js`). Read-only analysis; nothing was executed.
Anything marked **not verified** was not confirmed by reading code.

## 0. Key finding: `hrCalc` is a 13-layer decorator chain, not a single function

`function_map.json` labels 12 of the 13 `hrCalc` entries "replace", but **every one of them captures the previous
`hrCalc` in a closure (`const c0 = hrCalc` / `c1`) and calls it**. No layer is dead. The "active" function at
`08-fix.js:4522` is only the outermost wrapper; the numbers are produced by all 13 layers together.
The same is true of `hrPay` (8 layers), `hrP` (4 layers), `hrSheet` (7 layers) and `slHtml` (10 layers).
A re-implementation must port the whole chain, in order.

## 1. Active call graph

### 1.1 `hrCalc(x, mk)` layers — listed innermost (runs first) to outermost (called by the app)

| # | File:line | Captures | Purpose | Guard (when it changes numbers) |
|---|-----------|----------|---------|---------------------------------|
| 1 | 07-app.js:6554 | — | Base engine: scheme models, allowances, OT, insurance, tax, loans, net, accrual | always |
| 2 | 07-app.js:13601 | c0 | Pro-rata for days assigned to another project (`x.out`) | `x.out > 0` and scheme is monthly-type (13602-13604) |
| 3 | 07-app.js:15633 | c0 | "Company payroll list" method (`xl`): calendar-day pay, marriage allowance, monthly eidi/sanavat, insurance cap, manual tax | `P2.xl` true (15634) |
| 4 | 07-app.js:25482 | c0 | Sets scheme context `HC_SC`/`HC_CAL` for `hrP()`; scheme-level `mes`; shift premium `shp` % | always sets context; premium if `sc.shp > 0` (25488) |
| 5 | 07-app.js:31322 | c0 | Sets month context `S._hlMk` for versioned legal params; penalty rule (Art. 45); child-eligibility evidence | `hlFor(mk)` non-null (31326) |
| 6 | 07-app.js:33135 | c0 | Insurance/tax treatment of monthly-paid eidi and sanavat | `r.xl` and `eidiM>0 or sanM>0` (33136) |
| 7 | 07-app.js:33154 | c1 | Adds the "separate item" from salary breakdown (`brEm/brEd/brEh`) into `x.add` and recalculates | any of `px.brE*` non-zero (33161) |
| 8 | 08-fix.js:1098 | c1 | Scheme custom items (`sc.xi`) and Friday-work premium (`sc.friOn`) | `sc.friOn` or `sc.xi.length` (1101) |
| 9 | 08-fix.js:1599 | c1 | Rebuilds insurance base from per-item "insurable" flags (`pset.insI`); manual insurance removed | always (calls `re`, 1553) |
| 10 | 08-fix.js:1611 | c1 | Manual tax from tax portal (`o.tx`), "paid by company" options (`o.txc`, `o.inc`) | `o.tx` / `o.txc` / `o.inc` set (1625-1627) |
| 11 | 08-fix.js:1927 | c1 | Agreed mission allowance per person (`misA/misT/misV`) | `p.misA` and `px.misV > 0` (1925) |
| 12 | 08-fix.js:2576 | c0 | Place-of-service (project) insurance/tax rules, recurring contract deductions, supplementary insurance | rules/deductions exist (2584) |
| 13 | 08-fix.js:4522 | c0 | **Last definition.** Selects method per contract: `std` (pass-through + `pym`) or `nd` ("daily wage from agreed net") | `pmOf(p, mk).m === 'nd'` (4525) |

`window.__nd.std` (08-fix.js:4521) exposes layers 1–12 without layer 13.

### 1.2 Helpers called by the chain

| Function | File:line | Last definition? | Used by layer |
|----------|-----------|------------------|---------------|
| `hrP()` effective parameters | 07-app.js:6468 → wrapped 25458 → 08-fix.js:1028 → **08-fix.js:1764** | 1764 is last; all four are live wrappers | 1,2,3,4,8,10,13 |
| `hrPayDef()` defaults | 07-app.js:6464 | yes | via `hrP` |
| `hrcSrc()` settings source | 07-app.js:13890 | yes | via `hrP`, `hrSchemes`, `cfg` |
| `hlOver()`, `hlFor`, `hlVers`, `hlSeed`, `hlV`, `hlCtxMk` | 07-app.js:31242, 31237, 31236, 31226, 31238, 31239 | yes | via `hrP`; 5 |
| `hrSchemeOf(p)` | 07-app.js:6552, wrapped **25467** | 25467 last (adds `__pv` preview) | all |
| `hrSchemes()` / `HR_SCH_DEF` | 07-app.js:6550 / 6543 (+ `loc` inserted 33122) | yes | via `hrSchemeOf` |
| `hrWageIn(id, cur)`, `hcur()`, `fxConv` | 07-app.js:4528, 4424, 2540 | yes | 1 |
| `hrWt(p)` | 07-app.js:6461 | yes | 1 |
| `drStdH()` | 07-app.js:6393, wrapped **25429** | 25429 last | 1 (hourly) |
| `hrLeaveBal(id)`, `hlEnt(sc)` | 07-app.js:6553, 31253 | yes | 1 (office) |
| `hlKidsN(p, mk)`, `hlKids` | 07-app.js:31307, 31264 | yes | 1, 3, 5 |
| `hrTax(P2, taxable)` | 07-app.js:6538 | yes (only definition) | 1,2,3,6,9,10,12 + `hcAddGross`, `hxAdd` |
| `hrLoanOf(pid, mk)` | 07-app.js:6539 | yes (only definition) | 1 |
| `hrDays(mk)` | 07-app.js:6471 | yes | 2, 3 |
| `p2Px(id)` | 07-app.js:15607 | yes | 3, 7, 11 |
| `hcCalOfPerson`, `hcAddGross` | 07-app.js:25424, 25469 | yes | 4, 8, 10 |
| `brkP2(sc)`, `brkMonEx(P2)` | 07-app.js:33217, 33132 | yes | 6, 9, 12 |
| `hxAdd` | 08-fix.js:1086 | yes | 8 |
| `window.__ins.{re, parts, apply, splitBase, p2Of, flag, pjRates, ndQ, ndSolve}` | 08-fix.js:1553, 1530, 1544, 1520, 1518, 1516, 1563, 1571, 1583 | yes | 9, 11, 13 |
| `stfOfP(p)` | 07-app.js:13495 | yes | 12, 13, `hlKids` |
| `dAct`, `window.__pjFor`, `window.__pjRules` | 08-fix.js:2380, 4060, 4058 | yes | 12, `pjRates` |
| `cfg`, `ctOf`, `pmOf` (nd) | 08-fix.js:4500, 4507, 4511 | yes | 13 |

### 1.3 `hrPay()` (payroll list page — **HTML renderer, not a calculation**)

Chain: 07-app.js:6719 (base table; calls `hrSheet(mk)` then `hrCalc` per row at 6721) → 10678 (timesheet approval banner)
→ 13922 (currency selector) → 15576 (slip buttons) → 15670 (xl detail table) → 31372 (legal-version info) → 08-fix.js:1645
(tax/insurance per person table) → **08-fix.js:4671 (last)**. The last layer post-processes the HTML string with regexes
(08-fix.js:4679-4688) and appends the `nd` table (`ndTable`, 4574). Rows for a finalised month come from the stored snapshot,
not from recalculation: `hrRowsCalc` (07-app.js:6743).

## 2. Inputs

### 2.1 Call signature
`hrCalc(x, mk)` — `mk` = Jalali month key `jy * 12 + (jm - 1)` (07-app.js:138). `x` is one timesheet row produced by `hrSheet(mk)` (07-app.js:6535):

| Field | Meaning |
|-------|---------|
| `x.p` | person record (see 2.2) |
| `x.days`, `x.lvp`, `x.lvu`, `x.abs`, `x.mis`, `x.unk` | present days, paid leave, unpaid leave, absence, mission days, unknown days |
| `x.ot`, `x.night`, `x.hol` | overtime, night, holiday-work **hours** |
| `x.hrs`, `x.ks`, `x.rw` | total hours, shortfall hours ("kasr-e kar"), days worked on rest days |
| `x.pen`, `x.bonus`, `x.add`, `x.adv`, `x.ded` | penalty, cash bonus, other additions, advance, other deductions (money) |
| `x.o` | manual month overrides `S.hrm.d.rows[id]`: `tx` (manual tax), `txc` (tax paid by company), `inc` (insurance paid by company), `ndT` (nd manual tax), `ndX` (zero-work exception `{d, why, by…}`), legacy `ins`/`ndI` (ignored) |
| `x.out` | days assigned to another unit (07-app.js:13596, 08-fix.js:5037) |
| `x.fri`, `x.hq` | Friday hours and calendar quantities (08-fix.js:1075-1079) |
| `x.__brA`, `x.__hxA` | internal markers **written back by hrCalc** (07-app.js:33160, 08-fix.js:1123) |

### 2.2 Person (`x.p`, project people list) and staff-bank record (`stfOfP(p)` when `p.g` set)
`id`, `n`, `wt` ('m' monthly / 'd' daily / 'h' hourly; legacy `dw`) (6461); `rot {w, r, s, adj}` work/rest cycle (6473);
`kids` legacy child count; `mar` married; `i720` (false = <720 insured days); `noIns`; `mes` (eidi+sanavat paid monthly);
`mesX`; `misA` (15606, 33119, 08-fix.js:1924). Staff record: `kd[]` children `{bd, sx, stu, dis, mar, job, ok, lg, del}`,
`sx`, `cmo` (07-app.js:31264-31285); `ctrs[]` contracts `{id, no, dt, to, end, pym, ndA, items[{k, amt}], oth}`
(08-fix.js:4507-4515, 2487); `pym`, `ndA`; `cin {dl[], exE, exR, exU, hard, lnx, v}` (08-fix.js:2500-2503); `asg[]` assignments (4062).

### 2.3 Per-project confidential doc `S.hrw.d` (Firestore `hrw/<pid>`, 07-app.js:6035)
`w[id]` wage in the person's unit, `wc[id]` wage currency, `cur` payroll currency (4528, 4424); `ps[id]` scheme id (6552);
`px[id]` extras: `sy` seniority base, `netA`, `sanM`, `eidiY` (15605), `brEm/brEd/brEh`, `nr` (33120), `misT`, `misV` (08-fix.js:1923);
`lb[id]` leave balance (6553); `loans[] {p, start, n, amt}` (6539).

### 2.4 Company settings `S.hrc.d` (Firestore `hrc/v1`, 07-app.js:13894) — falls back to `S.hrw.d` if not loaded (13890)
- `pay`: `div, ot, night, hol, misr, insE, insR, childIns, taxEx, eidi, san, housing, food, child, br[]` (6464), `xl, mar, minW, eidiY, insCap` (15661-15662), `sanIns, sanTax, eidiTxAll` (33377).
- `sch[]` schemes: `id, n, b (rot|office|fixed|daily|hourly), w, r, x, xf, ent, ded, ks, ot, alw, ins, tax` (6543-6549); later additions `cal, otK, nK, holK, misK, txE, div, hsrc, xlM, cIns, alwH/F/C/M, mes, shp, otReq, otMax, holOn` (25446-25488), `haz` (31256), `bal, baln, nd, nh` (33174-33220), `friOn, friK, xi[], nAuto, holW, otB, legW` (08-fix.js:1061-1117).
- `cals[]`, `calU`, `calD` work calendars (07-app.js:25390, 25423).
- `law.vs[]` legal parameter versions (31236).
- `pset.nd {bd, inc[], dinc[]}` (08-fix.js:4500); `pset.insI {itemKey: bool}` (1511); `pset.ul[pid].r` place-of-service rules (4057-4058).

### 2.5 Month document `S.hrm` (Firestore `hrw/<pid>/pay/m<mk>`, 07-app.js:6519)
`d.rows[id]` manual overrides, `d.att` manual attendance, `d.fin`, `d.snap[] {id, n, c, x}` frozen results (6734), `d.lb0`, `d.lbd`, `d.lvx`.

## 3. Calculation rules

Notation: `P2 = hrP()`; `sc` = scheme; `w` = stored wage converted to payroll currency; all arithmetic is IEEE-754 double, **no rounding** unless stated.

### 3.0 Effective parameters `hrP()`
`P2 = hrPayDef() ⊕ hrcSrc().pay ⊕ hlOver()` (07-app.js:6468) then scheme overrides when `HC_SC` is set: `otK→ot, nK→night, holK→hol, misK→misr, txE→taxEx`, `div` (fixed or from calendar), `xlM`, `cIns`, `alwH/F/C/M=false → 0` (25458-25465);
calendar divisor = cycle hours (08-fix.js:1028) or `weekly hours ÷ max(6, workdays) × 30` (08-fix.js:1760-1764; earlier `× 52 ÷ 12`, 07-app.js:25416).
Defaults (6464): `div 220, ot 1.4, night 0.35, hol 1.4, misr 0, insE 7, insR 23, childIns false, taxEx 2/7, eidi 2, san 1, housing 0, food 0, child 0, br []`.

### 3.1 Layer 1 — base engine (07-app.js:6554-6579)
- `n = 30` (hard-coded), `dv = P2.div || 220` (6555).
- Wage model (6556): monthly `t='m'`: `monthly = w`; daily `t='d'`: `monthly = w × 30`; hourly `t='h'`: `monthly = w × dv`.
  `daily = (t='d') ? w : monthly / 30`; `hourly = (t='h') ? w : monthly / dv`.
- Base wage by scheme basis `sc.b`:
  - `daily` (6558): `paid = days + lvp + mis`; `base = daily × paid`.
  - `hourly` (6559): `paidH = max(0, hrs − (sc.ot≠false ? ot : 0)) + (lvp + mis) × stdH`; `base = hourly × paidH`; `paid = min(30, paidH / stdH)`.
  - `rot` with a personal cycle (`p.rot.w` and `p.rot.s`) (6562): `unpaid = lvu + abs`; `paid = max(0, 30 − unpaid)`; `extra = rw`.
    Without one (6563): `paid = min(30, (days + mis) × (cw + cr) / cw + lvp)`, `cw = p.rot.w || sc.w || 22`, `cr = p.rot.r || sc.r || 0`.
    `base = daily × paid + (sc.x ≠ 'cap' ? extra × daily × (sc.xf || 1) : 0)` (6564).
  - `office` (6566-6567): `avail = leaveBalance + monthlyEntitlement`; `want = lvp + abs`; `lvUsed = min(want, avail)`; `unpaid = lvu + (want − lvUsed)`; `base = max(0, monthly − daily × unpaid)`; `paid = 30 − unpaid`.
  - `fixed` (6568): `unpaid = sc.ded ? lvu + abs : 0`; same base formula.
- Allowance proration (6569): `fr = 0` if `sc.alw === false`; `min(1, paid/30)` for daily/rot/hourly; `1` for office/fixed.
  `housing = P2.housing × fr`, `food = P2.food × fr`, `child = P2.child × kidsN × fr` (6570).
- Premiums (6571), only if `sc.ot ≠ false`: `otp = ot × hourly × P2.ot`; `nightp = night × hourly × P2.night`; `holp = hol × hourly × P2.hol`. Mission: `misp = mis × daily × P2.misr`.
- Shortfall (6572): `ksAmt = ks × hourly` unless hourly scheme or `sc.ks === false`.
- `gross = max(0, base − ksAmt) + housing + food + child + otp + nightp + holp + misp + bonus + add` (6573).
- Insurance (6574): `insBase = sc.ins===false ? 0 : gross − (P2.childIns ? 0 : child)`; `insE = insBase × insE%`; `insR = insBase × insR%`.
- Tax (6575): `tax = sc.tax===false ? 0 : hrTax(P2, gross − insE × P2.taxEx)`.
- Loans (6539): sum over loans of the person with `start ≤ mk < start + n` of `amt / n`.
- `net = gross − insE − tax − adv − loan − pen − ded` (6576).
- Accrual (6577): `accr = monthly × (P2.eidi + P2.san) / 12`; `cost = gross + insR + accr` (6578).

`hrTax` (6538): progressive brackets sorted by `upto` (empty = ∞); `tax = Σ (min(taxable, upto) − prev) × rate / 100`; clamps at ≥ 0. The table is **monthly** and lives in `pay.br`; there is no annualisation or year-to-date logic.

### 3.2 Layer 2 — days in another project (07-app.js:13601-13612)
`f = min(1, out / hrDays(mk))`; `base' = max(0, base − monthly × f)`; housing/food/child × `(1 − f)`; gross, insurance, tax and net recomputed with the layer-1 formulas; `accr × (1 − f)`; `paid' = max(0, paid − out × 30 / days)`.

### 3.3 Layer 3 — "company payroll list" method, `P2.xl` (07-app.js:15633-15652)
- `D = hrDays(mk)` (29/30/31); `daily = monthly / 30` (15635-15636).
- daily/hourly: `paidD = min(D, paid)`, base unchanged; others: `paidD = max(0, D − unpaid − out)`, `base = daily × paidD (+ rot extra)` (15638-15639). So monthly staff are paid **calendar days ÷ 30**.
- `k = sc.alw===false ? 0 : min(1, paidD/D)`; `kk = min(1, paidD/D)` (15640).
- `housing = P2.housing × k`; `food = P2.food × k`; `marA = p.mar ? P2.mar × k : 0`; `child = (p.i720===false) ? 0 : P2.child × kidsN × k` (15641).
- Monthly eidi/sanavat when `p.mes` (15642): `eY = px.eidiY || P2.eidiY || min(P2.eidiD/30 × monthly, P2.eidiCapD/30 × P2.minW)` (defaults 60 and 90 days); `eidiM = eY/12 × kk`; `sanM = (px.sanM || monthly/12) × kk`.
- `gross = max(0, base − ksAmt) + housing + food + marA + child + otp + nightp + holp + misp + bonus + add + eidiM + sanM` (15643).
- Insurance (15644-15646): `cap = P2.insCap × paidD`; `insB = noIns ? 0 : clamp(gross − child* − misp − eidiM, 0, cap)` (*child excluded unless `childIns`); `insE = insB × insE%`, `insR = insB × insR%`.
- Tax base (15647): `taxB = max(0, gross − misp − nightp − holp − insE × taxEx)`; manual tax `o.tx` overrides (15648).
- `net` as layer 1; `accr = mes ? 0 : monthly × (eidi + san)/12 × kk` (15650); `syAmt = min(monthly, px.sy)/30 × paidD` (informational split of base).

### 3.4 Layer 4 — shift premium (07-app.js:25482-25491, 25469-25479)
`shiftp = max(0, base − ksAmt) × sc.shp / 100`, added through `hcAddGross`: `insB' = min(cap, insB + add)`, `taxB' = taxB + add − ΔinsE × taxEx`, tax recomputed unless manual, `net += add − ΔinsE − Δtax`.

### 3.5 Layer 5 — legal context (07-app.js:31322-31332)
If a legal version applies: when `P2.penDed` is false and `pen > 0` → `penX = pen; net += pen; pen = 0` (31328), i.e. penalties are **not** deducted (labour law Art. 45). Adds `kidsN`, `kev[]` evidence.

### 3.6 Layer 6 — monthly eidi/sanavat treatment (07-app.js:33135-33148)
`eidiEx = P2.eidiTxAll ? 0 : min(eidiM, brkMonEx(P2)/12)` where `brkMonEx` = `upto` of the first bracket if its rate is 0 (33132); `sanEx = P2.sanTax ? 0 : sanM`.
Unless `P2.sanIns`: `insB = clamp(gross − child* − misp − eidiM − sanM, 0, insCap × paid)`. `taxB' = max(0, taxB + ΔinsE × taxEx − eidiEx − sanEx)`; tax recomputed unless manual.

### 3.7 Layer 7 — breakdown "separate item" (07-app.js:33154-33167)
`amt = round(brEm × min(1, paid/D) + brEd × paid + brEh × paidH)` (33162); lower chain is re-run with `add + amt`; result gets `brE`, `brN`.

### 3.8 Layer 8 — scheme items (08-fix.js:1098-1127)
Friday premium `friD × daily × friK` (default 0.4, 1110). Custom items (1111-1118): `fix` (`v`, optionally × `min(1, paid/D)`), `pct` (`base × v%`), `hr` (`qty × hourly × k`), `day` (`qty × daily × k`).
Items that are both insurable and taxable are injected into `x.add` and the lower chain is re-run (1119-1120); others go through `hxAdd` (1086).

### 3.9 Layer 9 — itemised insurance base (08-fix.js:1553-1561)
Gross is decomposed into items (`parts`, 1530-1542); each has an insurable flag: `pset.insI[k]` else default table `INS_BK` (1504-1508: mission 0, eidi 0, child = `childIns`, sanavat = `sanIns`, everything else 1).
`B1 = noIns ? 0 : clamp(Σ insurable, 0, cap)`, `cap = r.xl && insCap>0 ? insCap × paid : ∞` (1556-1557). If `|B1 − B0| ≥ 0.5`, premiums are scaled `× B1/B0`, `taxB += ΔinsE × taxEx`, tax recomputed (1544-1552).

### 3.10 Layer 10 — manual tax / company-paid (08-fix.js:1611-1630)
`o.tx` replaces tax (`net −= o.tx − tax`). `o.txc`: `txCo = tax; net += tax; cost += tax`. `o.inc`: same for `insE` (1625-1627). Manual insurance is hard-disabled (`insMan = false`, 1617).

### 3.11 Layer 11 — agreed mission allowance (08-fix.js:1927-1937)
`A = V` (type 1), `V × clamp(paid/D)` (type 2), `V × x.mis` (type 3); `d = A − misp` added to gross, net and cost; then `__ins.re` re-evaluates insurance (1934).

### 3.12 Layer 12 — place-of-service rules and contract deductions (08-fix.js:2576-2625)
- Rules `R` of the unit where the person is assigned that month (`__pjFor`, 4060): `R.on === false` → no insurance. Otherwise `pE = R.insE ?? P2.insE`, `pR = R.insR ?? P2.insR`; `hard: pR += 4`; `exU: pR −= 3`; `exR: pR −= 20 × exR%/100`; `exE: pE = 0` (2594-2596).
- Tax (2604-2611): `tb = max(0, taxB + ΔinsE × taxEx − txEx)`, `txEx` = tax-exempt recurring deductions + legacy `lnx` + `R.tA`; `R.tOn === false → tax 0`; `R.tP → tax × (100 − tP)/100`.
- Recurring deductions `cin.dl[]` active in the month (`dAct`, 2380), legacy fixed deduction, supplementary insurance `R.sE` (employee) / `R.sR` (employer): `net −= Σ`; `cost += ΔinsR + supR` (2613-2621).

### 3.13 Layer 13 — method `nd` "daily wage from agreed net" (08-fix.js:4522-4564)
Method comes from the contract valid in the month (`ctOf`, 4507; else staff record `pym`, 4515). For `std` the result only gains `pym`, `ctId` (4525). For `nd`:
- `bd = pset.nd.bd` (1..31, default 30) (4501); `daily = A / bd`, `A` = agreed monthly net (4528).
- Payable work `P0 = round3(hourly ? r0.paid : days + lvp + mis)`; zero-work exception `ndX.d` if `P0 = 0` (4528-4529).
- `N = round(daily × Pd)` (proportional net) (4530); `tax = round(o.ndT)` (manual, 4531).
- Included earnings `E[k] = round(...)` for keys in `pset.nd.inc` out of `base, hous, food, mar, child, ot, mis, bonus, add` (4533-4534); `Es = ΣE`.
- Deductions `loan, adv, dedC, ded, pen`: those in `pset.nd.dinc` → `Di` (inside the net equation), others → `Dp` (after net) (4535-4536).
- Solve top-up "karaneh": `ndSolve(N + tax + Di − Es, IQ, Pd)` (4539) — see §5.3. `kar = max(0, round(K0))`.
- `gross = Es + kar`; `chk = gross − ins − tax − Di`; `ok = |chk − N| < 1`; `net = chk − Dp` (4542); `insR = round(B × pR/100)`; `cost = gross + insR + accr + supR` (4561).

### 3.14 Leave
Monthly entitlement `hlEnt` (07-app.js:31253): scheme `ent` if numeric, else `lvY/12` (26/12) or `lvYH/12` (30/12, hazardous), rounded to 4 decimals.
On finalise the balance becomes `round2(avail − lvUsed)` (6734); finalising the 12th month caps balances at `lvCarry` (9 days) (31341-31345).

### 3.15 Rounding summary
Standard method: none inside the engine. Display uses `fmtN(x, 0)` = `toFixed(0)` (07-app.js:151-155, 584); Excel/bank export uses `Math.round` per column (6747);
finance posting rounds group totals (6753). `nd` method rounds every component to integers (`R0`, 08-fix.js:4504). Breakdown rounds the solved wage to 2 decimals and lines to integers (07-app.js:33238, 33241).

## 4. Legal parameter versioning (hrlaw.js, 07-app.js:31180-31257)

- Catalogue `HL_P` (31191-31220): `[key, group, title, unit, default, legal basis, basis kind (l law / r decree / p practice-needs-confirmation), options]`. Defaults are the 1405 values:

| Key | Default | Line | | Key | Default | Line |
|-----|---------|------|-|-----|---------|------|
| `minD` min. daily wage | 5,541,850 IRR | 31192 | | `insE` | 7 % | 31206 |
| `food` (bon) monthly | 22,000,000 | 31193 | | `insR` (20 % + 3 % unemployment) | 23 % | 31207 |
| `housing` monthly | 30,000,000 (flagged "to be confirmed") | 31194 | | `insCapX` | 7 × minD / day | 31208 |
| `mar` marriage monthly | 5,000,000 | 31195 | | `eidiD` / `eidiCapD` | 60 / 90 days | 31209-31210 |
| `childX` per child | 3 × minD | 31196 | | `san` | 1 month / year | 31211 |
| `c720` | 720 days | 31197 | | `ot` / `night` / `hol` | 1.4 / 0.35 / 1.4 | 31212-31215 |
| `cAge` | 18 | 31198 | | `otMax` | 4 h/day (warning) | 31213 |
| `cStudy`, `cDis` | true | 31199-31200 | | `lvY` / `lvYH` / `lvCarry` | 26 / 30 / 9 days | 31216-31218 |
| `cDau`, `cMom` | 'rev' (HR approval) | 31201-31202 | | `penDed` | false | 31219 |
| `cMax` | 0 (no limit) | 31203 | | `cBasis` | 'day' | 31204 |
| `childIns` | false | 31205 | | | | |

- Storage: `hrc/v1 → law.vs[] = {id, mk, v{key: value}, src{key: text}, note, at, by}` (31236, 31385). A version is valid **from month `mk`** onwards.
- Selection `hlFor(mk)` (31237): versions sorted by `mk`; the last one with `version.mk ≤ mk`. Returns `null` if `HL_OFF`, `mk` invalid, or the month precedes the first version → legacy behaviour (raw `pay` settings, integer `p.kids`, 31307).
- If no version is stored, a synthetic seed valid from `HL_MK0 = 1405 × 12` (Farvardin 1405, 31188) is built from current `pay` settings (`hlSeed`, 31226-31235).
- Missing key in a version → falls back to the hard-coded `HL_P` default (`hlV`, 31238).
- Month context `hlCtxMk()` (31239): `S._hlMk` (set only by layer 5 at 31323 and by `__ins.p2Of` at 08-fix.js:1518) → else `S.hrm.mk` → else today's month.
- Derived overrides `hlOver()` (31242-31251): `child = round(childX × minD)`, `minW = minD × 30`, `insCap = round(insCapX × minD)`, `eidi = eidiD / 30`, plus the listed keys verbatim.
- **Not versioned**: tax brackets `pay.br`, `taxEx`, `div`, `misr`, `xl`, `sanIns/sanTax/eidiTxAll`, schemes, calendars, `pset.*`. Finalised months are protected only by the stored snapshot (6743).
- Tax table constant `BRK_TAX1405` (33380), inserted by a button (33530): monthly IRR `≤ 400,000,000: 0 %; ≤ 800,000,000: 10 %; ≤ 1,000,000,000: 15 %; ≤ 1,200,000,000: 20 %; ≤ 1,400,000,000: 25 %; above: 30 %`. Whether these match the official 1405 table was **not verified**.

Child-allowance eligibility engine `hlKids` (31264-31305): per child, per day of the month: under `cAge` → ok; disabled → ok; student until certificate date `stu` → ok; unmarried unemployed daughter per `cDau`; female employee needs approval unless `cMom === 'yes'` or `r.cmo`; `< 720` insured days → none. Fraction `f` = eligible days ÷ days in month (`cBasis 'day'`), or first-day / last-day status. `kidsN = round4(Σ f)`. Without child records the legacy integer `p.kids` is paid (31267-31270).

## 5. Reverse calculation

### 5.1 `brkSolve(s0, nr)` (07-app.js:33218-33239) — numeric, not closed form
- Target `= round(nr × U.n)`; `U` from `brkUnit(sc)` (33171): rot → monthly for `sc.w || 22` work days; daily → rate × `sc.nd || 26`; hourly → rate × `sc.nh || 220`; else monthly.
- Unknown `v`: mode `base` (default) → base wage `v + syW`; mode `item` (`sc.bal === 'item'`) → base fixed at legal minimum `wMin` and `v` is the separate item (33220-33224).
- Evaluation: `brkRun` (33203-33214) writes a virtual person `__pv` into `S.hrw.d.w/px/ps`, builds a full reference month (`days` = 22 / 26, no OT, no deductions) and calls the **whole `hrCalc` chain**, then restores state in `finally`. Reference month `brkMk()` (33183) = current month if it has 30 days, otherwise month 7 of the current year.
- Algorithm: bracket `hi = max(2 × target, 1e6)`, doubled up to 40 times while `net(hi) < target` (33227); integer bisection up to 80 iterations until `hi − lo ≤ 1` (33229); final pick of best among `hi − 1, hi, hi + 1` (33230).
- Tolerance: `tol = 2` currency units for monthly units, `max(2, ceil(U.n))` for daily/hourly (33237). `diff = round(net − target)`. Submission is refused if `|diff| > tol` (33327); UI shows "equal" within `tol` (33270).
- Warnings: net below legal-minimum net, base below `minD`, empty tax table, `xl` off, insurance cap reached (33228-33236).
- Output also carries non-deterministic fields `id`, `at`, `by` (33238).

### 5.2 `brkCalc()` (07-app.js:33422-33436)
A UI "quick negotiation calculator": builds an in-memory subject from form state `S.ui.brk.cx` (scheme, rate, married, kids, seniority base, mes, insured), calls `brkSolve`, and returns HTML (`brkTable`, 33247). Nothing is stored. It is a renderer, not a calculation routine.

### 5.3 `__ins.ndSolve(T0, Q, Pd)` (08-fix.js:1583-1590) — closed form + fixed-point correction
Solve `K − round(e × min(cap, EsI + fk × K)) = T0`: initial `k = (T0 + e × EsI)/(1 − e)` if the top-up is insurable, else `T0 + e × EsI`; if over the cap `k = T0 + e × cap`;
then up to 8 iterations `ins ← round(B(round(T0 + ins)) × e)` until stable; `K0 = T0 + ins`. Acceptance check in the caller: `|chk − N| < 1` (4542). Negative `K0` is clamped to 0 with a warning (4541, 4549).

## 6. Country-specific (Iran) vs generic

**Iran localisation pack**
1. Jalali calendar month keys, month lengths 31/30/29, month 12 leave-carry rule (07-app.js:138, 6471, 31341).
2. Minimum daily wage and Supreme Labour Council annual decrees: housing, food ("bon"), marriage allowance (31192-31195).
3. Child allowance = 3 × min daily wage, 720-day contribution condition, age 18 / student / disabled / daughter rules — Social Security Law Art. 86 (31196-31204, 31264).
4. Social security: 7 % employee, 23 % employer (20 + 3 unemployment), daily cap 7 × min daily wage × paid days (31206-31208, 15644); hardship +4, unemployment exemption −3, employer 20 % exemption (08-fix.js:2595).
5. Insurability table: mission and eidi not insurable, child allowance not insurable by practice (08-fix.js:1504-1508).
6. Tax: monthly progressive table, exemption of 2/7 of employee insurance (07-app.js:6464), mission/night/holiday pay excluded from tax base in list method (15647), eidi exemption 1/12 of annual exemption, sanavat exempt (33129-33132), tax-portal manual amount (08-fix.js:1605).
7. Eidi: 60 days' wage capped at 90 days' minimum wage; sanavat 1 month per year (31209-31211, 15642).
8. Labour law factors: overtime ×1.4 (Art. 59), night +35 % (Art. 58), holiday ×1.4 (Art. 62), 220 h/month divisor = 44 h/week (6464, 08-fix.js:1756-1760), max 4 h OT/day.
9. Leave: 26 days/year (30 hazardous), carry-over cap 9 days (Art. 64-66) (31216-31218).
10. No penalty deduction from wages (Art. 45) (31219, 31328).
11. "Labour-office list" method: wage ÷ 30 × calendar days; seniority base ("paye sanavat") (15597).
12. Satellite rotation schemes 22/8 and local 26/4 defaults (6544, 33121); Friday as weekly rest (6497, 08-fix.js:1056).
13. Rial/Toman input switch (33280-33285).

**Generic mechanics**: layered parameter resolution (defaults → company → dated legal version → scheme), wage models (monthly/daily/hourly), scheme bases, proration, progressive bracket function, loan instalments, advances, recurring deductions with date ranges, manual overrides, company-paid tax/insurance, month finalisation snapshot, net-to-gross solver, custom earning items with insurable/taxable flags, multi-unit assignment proration, work calendars.

## 7. Suspected flaws and risks

| # | Issue | Where |
|---|-------|-------|
| 1 | Money is binary floating point end to end in the standard method; results such as `x.xx…` rials are stored in snapshots unrounded. | 07-app.js:6554-6578, 6734 |
| 2 | Rounding is inconsistent: none (std), per-component integer (nd), per-column on export, `toFixed` on display. Exported `gross − deductions` can differ from exported `net` by a few rials; bank file uses `round(net)`. | 07-app.js:151-155, 6747; 08-fix.js:4504 |
| 3 | 13 nested wrappers; layers 7 and 8 each run the lower chain twice (up to 4 evaluations per call) and `brkSolve` calls the chain roughly 40 times for a typical target (worst case ~130). Order of layers is defined only by file position. | 07-app.js:33158/33164; 08-fix.js:1103/1120; 07-app.js:33227-33230 |
| 4 | `hrCalc` mutates its input row (`x.add`, `x.__brA`, `x.__hxA`); idempotence depends on those markers. | 07-app.js:33160; 08-fix.js:1101, 1123 |
| 5 | Legal-version context leak: `S._hlMk` is set only inside layer 5. Layers 6, 10, 12, 13 call `hrP()` outside it and resolve the version from `S.hrm.mk` or today — wrong when calculating a month other than the open one (e.g. `brkSolve` with `brkMk()`). | 07-app.js:31239, 31323, 33138, 33217; 08-fix.js:1615, 2585, 4527 |
| 6 | Tax brackets, `taxEx`, divisor and scheme definitions are not versioned; re-opening or recalculating an unfinalised past month uses today's table. | 07-app.js:6468, 31241 |
| 7 | Missing key in an old legal version silently falls back to hard-coded 1405 defaults. | 07-app.js:31238 |
| 8 | Hard-coded constants: 30-day month, 220 divisor, 22/26 day references, 1405 legal figures and tax table, FX defaults. | 07-app.js:6555, 6464, 33173-33175, 31192-31219, 33380, 2530 |
| 9 | Wages in a foreign currency are converted with the **live** FX rate at calculation time (auto-fetched), so an unfinalised month changes value over time. | 07-app.js:4528, 2533-2540 |
| 10 | If the staff bank (`S.stf`) is not loaded, `stfOfP` returns null and layers 12-13 silently fall back to `std` with no project rules or contract deductions; only finalisation is guarded. | 07-app.js:13495; 08-fix.js:2579, 4512, 4713 |
| 11 | If company settings are not loaded, `hrcSrc()` silently falls back to the project doc `S.hrw.d` (different parameters, no error). | 07-app.js:13890 |
| 12 | Office scheme converts **absence** into paid leave while balance lasts (`want = lvp + abs`). Looks unintended or at least undocumented. | 07-app.js:6566 |
| 13 | "Unknown" days (`x.unk`) are ignored by the standard method: for office/fixed/rot-with-cycle they are paid in full. Only `nd` warns. | 07-app.js:6562-6568; 08-fix.js:4551 |
| 14 | Holiday-work pay is `hours × hourly × 1.4` on top of full base — ambiguous whether 140 % or a 40 % premium was intended; night uses premium-only 0.35. | 07-app.js:6571 |
| 15 | `xl` method pays `calendar days / 30` (31-day month = 103.3 %, 29-day month = 96.7 %) while insurance cap and allowances use the same day count; layer 2 mixes `30` and real month length. | 07-app.js:15639, 13611 |
| 16 | Hourly scheme: `paid = min(30, paidH / stdH)` (e.g. 220 h ÷ 8 = 27.5 "days") drives allowance proration and the insurance cap. | 07-app.js:6559, 15638, 15644 |
| 17 | Accrual `monthly × (eidi + san)/12` ignores the eidi cap that `eidiM` applies. | 07-app.js:15642 vs 15650 |
| 18 | Agreed mission allowance adjusts gross/net/cost but not the tax base; outside `xl` the legal mission allowance is taxed and the agreed one is not. | 08-fix.js:1933; 07-app.js:6573-6575 |
| 19 | Loan instalment = `amt / n` unrounded, no last-instalment adjustment, no link to actual repayment. | 07-app.js:6539 |
| 20 | Insurance base is back-computed from premium ÷ rate when `insB` is absent (non-`xl`); division by rate, undefined when rate is 0. | 07-app.js:25471; 08-fix.js:1089, 1546, 2588 |
| 21 | `nd`: negative top-up is clamped to 0, so paid net exceeds the agreed proportional net (warning only); `taxB` there ignores scheme-level `taxEx`. | 08-fix.js:4541, 4549, 4559 |
| 22 | `brkMk()` depends on today's date; `brkSolve` results are not reproducible across months; `brkRun` temporarily mutates shared state `S.hrw.d`. | 07-app.js:33183, 33205-33213 |
| 23 | `brkMonEx` returns the first zero-rate bracket limit (a monthly figure) and the eidi exemption is that ÷ 12; naming in UI calls it annual. Legal correctness **not verified**. | 07-app.js:33132, 33138, 33376 |
| 24 | Dead code: manual insurance branch (`insMan = false`); legacy `o.ins` / `ndI` values kept but ignored. | 08-fix.js:1617-1622, 4609 |
| 25 | UI and calculation mixed: `hrPay` computes totals inside a template (6722) and later layers patch the HTML by regex; `brkCalc`, `ndTable`, `slHtml` likewise; errors are swallowed by `try/catch → errLog` and the un-adjusted result is returned. | 07-app.js:6719-6733; 08-fix.js:4679-4688, 1135, 1601, 1628, 2623, 4563 |
| 26 | Legal parameters flagged in code itself as unconfirmed: housing 1405, daughter rule, female-employee child allowance, child-allowance insurability. | 07-app.js:31194, 31201, 31202, 31205 |
| 27 | Female employees get no child allowance by default until HR approval (`cMom = 'rev'`). | 07-app.js:31278 |
| 28 | Tolerances differ: `< 1` (nd), `≤ 2` or `≤ ceil(n)` (breakdown), `0.5` thresholds in insurance layers. | 08-fix.js:4542, 1547; 07-app.js:33237 |

## 8. Proposed golden-master scenario (fictional data)

### 8.1 Preconditions in the running app
- Any project must be open: `S.P` non-null (needed by `fxMan` at 07-app.js:2536 and `drStdH` at 6393).
- The snippet replaces `S.hrc`, `S.hrw`, `S.hrm` with fictional objects **synchronously** and restores them in `finally`; it calls no save function. Do not interact with the UI while it runs.
- Globals read: `S.P`, `S.hrw.d`, `S.hrc`, `S.hrm.mk`, `S.stf` (not used because the test person has no `g`), `HL_OFF` must be `false`, `BRK_TAX1405`, `window.__ins`, `window.__nd`.
- `S`, `hrCalc`, `hrP`, `BRK_TAX1405` are script-level globals and are reachable from the console by bare name.

### 8.2 Scenario A — standard method, office scheme, `xl` on, month 1405/07 (30 days), default legal table

```js
(() => {
  const mk = 1405 * 12 + 6;                       // Mehr 1405 → 16866
  const keep = { hrc: S.hrc, hrw: S.hrw, hrm: S.hrm };
  try {
    S.hrc = { st: 'ready', d: {
      pay: { xl: true, br: JSON.parse(JSON.stringify(BRK_TAX1405)) },
      law: { vs: [{ id: 'gm', mk: 1405 * 12, v: {} }] },   // empty version → HL_P defaults
      pset: {} } };
    S.hrw = { pid: S.P.id, st: 'ready', d: { cur: 'IRR',
      w: { gm1: 750000000 }, px: { gm1: { sy: 2100000 } }, ps: { gm1: 'off' }, lb: { gm1: 1 },
      loans: [{ p: 'gm1', start: mk, n: 10, amt: 50000000 }] } };
    S.hrm = { mk, st: 'ready', d: { mk, fin: false, rows: {} } };
    const p = { id: 'gm1', n: 'Test Person A', wt: 'm', mar: true, kids: 2 };
    const x = { p, days: 24, ot: 10, night: 0, hol: 0, mis: 0, lvp: 1, lvu: 1, abs: 0, unk: 0, rw: 0,
                hrs: 0, ks: 2, pen: 500000, bonus: 5000000, add: 0, adv: 10000000, ded: 0, o: {} };
    return JSON.stringify({ P2: hrP(), full: hrCalc(x, mk), std: window.__nd.std(x, mk) }, null, 1);
  } finally { S.hrc = keep.hrc; S.hrw = keep.hrw; S.hrm = keep.hrm; }
})()
```

Hand-derived expectation (from reading the code, **not executed** — use only as a sanity check):
`paid 29`, `base 725,000,000`, `ksAmt 6,818,181.82`, `housing 29,000,000`, `food 21,266,666.67`, `marA 4,833,333.33`, `child 32,142,730`, `otp 47,727,272.73`,
`gross 858,151,820.91`, `insB 826,009,090.91`, `insE 57,820,636.36`, `insR 189,982,090.91`, `taxB 841,631,639.09`, `tax 46,244,745.86`, `loan 5,000,000`,
`pen 0` / `penX 500,000` (not deducted), `net 739,086,438.68`, `accr 181,250,000`, `cost 1,229,383,911.82`, `pym 'std'`.

### 8.3 Scenario B — pure helpers (no globals needed beyond the functions)
```js
hrTax({ br: BRK_TAX1405 }, 841631639.0909)                      // expected ≈ 46,244,745.86
__ins.ndSolve(300000000, { EsI: 100000000, fk: 1, e: 0.07, cap: Infinity, noIns: false }, 30)
                                                                // expected { K0: 330107527, ins: 30107527, B: 430107527 }
```

### 8.4 Scenario C — reverse calculation (run inside the same swap as 8.2, before `finally`)
```js
brkSolve({ k: 'calc', kind: 'c', n: 'GM', sc: hrSchemes().find(s => s.id === 'off'), sy: 0, mar: true, kids: 2,
           mes: false, mesX: true, noIns: false, r: null, p: null, E: {} }, 500000000)
```
Compare only `target, w, E, r, net, diff, tol, warn`; ignore `id`, `at`, `by`, and note that `mk` (hence the legal version) depends on the date of the run (`brkMk`, 33183). Requires `hrwOk()` true (`S.hrw.pid === S.P.id`, satisfied by the swap) and `S.db` present (33238).

### 8.5 Scenario D — `nd` method
Needs a staff-bank record with a contract (`S.stf.L` Map entry with `ctrs[{pym:'nd', ndA, dt, to}]`, person `p.g` pointing to it, `S.stf.st = 'ready'`) and `pset.nd = { bd: 30, inc: [...], dinc: [...] }`. The exact minimal staff record shape was **not verified** end to end; record it from a staging data set instead of hand-building it.

## 9. Not determined
- Whether the 1405 legal figures and `BRK_TAX1405` match official publications (code itself flags housing as unconfirmed).
- Timesheet derivation details (`hrSheet` 7 layers, `hrDay` 5 layers, `hrAttCtx` 2 layers) were only skimmed; they feed `x` but are outside `hrCalc`.
- Payslip (`slHtml`, 10 layers) and finance posting were not analysed beyond rounding.
- Intermediate `hrPay` layers at 07-app.js:15576, 15670, 31372 and 08-fix.js:1645 were skimmed only (they render tables and inputs).
- Runtime behaviour was not executed; hand-derived figures in §8 need confirmation against the running legacy app.
