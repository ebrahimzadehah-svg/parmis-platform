# Legacy attendance, monthly timesheet and payslip — reverse-engineering notes (draft)

Scope: `baseline/src/07-app.js` (cited as `A:line`) and `baseline/src/08-fix.js` (cited as `F:line`). Line numbers are
**file lines in the split files** (original HTML line = file line + 743 / + 34919). Read-only analysis; nothing was executed.
Complements `payroll.md` (the `hrCalc(x, mk)` chain): this note covers everything that **produces** the row `x` and what
happens **after** the calculation. "Not verified" marks anything not confirmed by reading code.

## 0. Key findings up front

1. `hrSheet` (7 layers), `hrDay` (5), `hrAttCtx` (2), `hrPresence` (3) and `slHtml` (10) are decorator chains; every layer
   captures the previous one and calls it. All layers are live and must be ported in order.
2. The latest fixes changed the meaning of the data: a person in an approved daily report is a **full day** present, whatever
   hours the report says (F:4862-4864); overtime and shortfall come **only from approved forms** (F:4890-4899); the manual
   monthly "days present" figure is **ignored** (F:4997-5004). Older logic below those layers still runs but is overwritten.
3. Nothing day-level is ever frozen. The timesheet is recomputed from live sources on every call until the payroll list is
   finalised; then only 16 monthly numbers and the `hrCalc` result per person are stored (A:6734).

## 1. Call graph (innermost first)

| Function | Layers (file:line) | What each layer adds |
|---|---|---|
| `hrPresence(from,to)` → `Map(personId → Map(iso → hours))` | A:6479 | approved reports: crew members get row hours `e.h`, "other people present" get standard hours, office entries with status `P` get `e.h` or standard |
| | A:16719 | piece-work ("کنترات") entries `r.ktr[]` → at least standard hours |
| | **F:4862** | every entry replaced by `fullH` = calendar hours of that person for that day, else standard hours (F:4859) |
| `hrRepAbs(from,to)` | A:6490 | office reports (`ph='O'`): entries with status `A`/`L`/`M` |
| `hrAttCtx(mk)` | A:6508 | month window, leave/mission form days `F`, unpaid-leave days `FU`, `pres`, `abs`, manual `att`, `today` |
| | **A:16730** | manual hours `ath`, notes `atn`, piece-work labels, manual-movement forms `trd`, hourly leave `lvh`, forget counter `fgt`; **mutates `ctx.pres`** |
| `hrWorkday(p,dn)` | A:6497 → **A:25430** | rotation → calendar → (no calendar) not Friday and not project holiday |
| `hrDay(p,dn,ctx)` | A:6499 | base precedence (§3.2) |
| | A:13588 | staff-bank person outside assignment windows `p.gw` → `X` |
| | A:16751 | decorates result with `h`, `ktr`, `trd`, `lvh`, `mh`, `note` |
| | A:16905 | after end-of-service date → `X` |
| | **F:4961** | cross-unit rule for staff-bank people (§3.4) |
| `hrSheet(mk)` | A:6524 | base aggregation (§4.1) |
| | A:13593 | drops concurrent-role people (`p.np`); counts `X` days → `x.out` |
| | A:25440 | calendar-based overtime / shortfall / holiday-work hours |
| | F:1065 | shift-work quantities `x.hq`, automatic night hours, Friday hours, legal-hours overtime |
| | F:4890 | overtime and shortfall from forms only; recomputes `hrs` |
| | F:4997 | forces `days` = counted present days; flags `tsNone`, `dIgn` |
| | **F:5035** | `x.out` for staff-bank people without an assignment window in this unit |
| `hrActIn(p,a,b)` | A:13614 → F:5033 | who is listed in a month |
| `drStdH()` | A:6393 → A:25429 | standard hours/day: project `hr.stdh` or 8; with a unit calendar, its average working-day hours rounded to 2 dp |
| `slHtml(x,mk,o)` | A:15481, 25492, 33551, 33557, F:1132, 1632, 1940, 4221, 4719, **5278** | payslip (§7) |

Date primitives: day number = days since 1970-01-01 UTC (A:27); dates are stored as Gregorian ISO strings; weekday
`pwd(dn)`: Saturday = 0 … Friday = 6 (A:34); month key `mk = jy*12 + (jm-1)` is **always Jalali** (A:136-139);
`hrDays(mk) = monthStartDn(mk+1) − monthStartDn(mk)` → 31 / 30 / 29 (A:6471, A:91). "Today" is the browser's local date (A:32).

## 2. Sources of attendance and where they are stored

| # | Source | Storage | Read by |
|---|---|---|---|
| 1 | Daily reports, only **approved** ones (`drStatus(r).st === 'ok'`: report `st='sent'` plus an approval record for the same revision by a valid approver, A:4797-4803; head-office variant F:5331) | `u/<author>/rep`, approvals `u/<approver>/apr` (A:4534); in memory `S.dr.reps`, `S.dr.aprIx` | `hrPresence`, `hrRepAbs` |
| 1a | — execution reports: crew rows `r.wk[]` (`fm` foreman, `hp[]` helpers; sub-contractor rows skipped, A:5131-5138), `r.ind[]` other people present, `r.ktr[]` piece-work | same | A:6483-6484, A:16721 |
| 1b | — office reports (`ph='O'`): `r.ofc[] = {p, st: P/A/L/M, h}` (A:5456). On creation the list is pre-filled with all office/supervision people as `P`, except rotation rest days and Fridays (A:5168) — this is the only "present by default" mechanism left | same | A:6485, A:6490 |
| 2 | Approved forms (`fmApproved(tp)`, A:6934): leave `lv` (types: earned, sick, unpaid, emergency; A:6827), mission `ms`, overtime permit `ot`, advance `ad`, penalty `pn` (A:6935-6944), manual movement `trd` (A:16668), shortfall `ks` (F:4870), settlement `st` (A:6847) | `u/<author>/frm/<id>` (A:6925); in memory `S.fm.forms` | `fmHrDays`, `fmHrEffects`, `hrAttCtx`, `ksOf`, `tsSettleMap` |
| 3 | Manual day corrections: status `att[id][iso]`, hours `ath[id][iso]`, note `atn[id][iso]` | month document `hrw/<pid>/pay/m<mk>` (A:6519, A:16647) | `hrAttCtx`, `hrDay` |
| 4 | Manual monthly overrides `rows[id][field]` (blue cells) | same document | `hrSheet` (A:6527, A:6534) |
| 5 | Time-clock import | `clk/<pid>/m/k<mk>` (+ `_1`, `_2` … when larger than ~190 KB, A:13955, A:13993-13998): `d[personId][dayOfMonth] = "HHMM-HHMM"` or `"HHMM"`, `un[code]` unmatched codes, `cov[]` covered date ranges, `files[]` | `clkCmp` only |
| 6 | Rotation cycle `p.rot = {w, r, s, adj[{d, t:'on'|'off'}]}`; end of service `p.jst = {s, d}`; device code `p.cid`; assignment windows `p.gw` | person record inside the project document (`S.P.hr.people`, A:5112); `gw`, `from`, `to` are synced from the staff-bank assignments (A:13547-13550) | `hrRotOn`, `tsEndOf`, `clkIdx`, `hrDay` |
| 7 | Work calendars `cals[]`, unit calendar `calU[pid]`, default `calD`, company holidays `hol[]` | company settings `hrc/v1` (A:25376, A:13894); project holidays `S.P.info.holidays` | `hcShifts`, `hcHol` (A:25393-25404) |

**Time clock.** Files: xlsx/xls/xlsm/xlsb/ods (first sheet), or text (CSV/TXT/DAT such as ZKTeco `attlog`), UTF-8 with
Windows-1256 fallback, delimiter auto-detected among tab `,` `;` `|`, otherwise whitespace with date+time re-joined
(A:14031-14043). Columns are guessed from header words and value statistics and can be re-mapped by the user
(A:14044-14069, A:14133). Two layouts: one row per punch (code, date, time or datetime) or one row per day (code, date,
in, out) (A:14072-14086). Dates: Jalali or Gregorian, Persian/Arabic digits, 8-digit compact, Excel serials; 2-digit years
≥ 50 → 13xx else 14xx; `d/m/y` vs `m/d/y` guessed (A:14011-14022, A:14066-14067). Per person and day only **first and last
punch** are kept; a day is "complete" when it has ≥ 2 punches at least 10 minutes apart (A:14002, A:14085); hours =
`(last − first) mod 24h` rounded to 0.1 (A:14003). Matching order: device code `p.cid` → national ID → unique normalised
name (A:14091-14096); a code found through ID or name is written into the person record and committed (A:14139, A:14150);
unmatched codes are kept under `un` and migrate automatically once a person gets that code (A:14098-14101, A:13985).
The month of a punch is its Jalali month (A:14140).

**The clock never changes attendance by itself.** `clkCmp` (A:14156-14172) only classifies each covered day:
`ok`, `nc` (present in report, no punch), `nr` (punch but not present), `inc` (single punch), `hr` (hours differ by more
than `CK_HR = 2`, A:13961). The user may apply clock hours to all `hr`/`nr` days in bulk — this writes manual `att='P'`,
`ath=clock hours`, note "per time clock" (A:16843-16851) — or to one day (A:16842).

## 3. Day classification

### 3.1 Status codes (A:6495, A:13583)
`P` present · `A` absent · `L` paid leave · `U` unpaid leave · `M` mission · `R` rest / holiday · `?` unknown (a working
day in the past with no record) · `X` not in this unit (other project, outside assignment, after end of service) ·
`''` future working day. Manual entry can set P/A/L/U/M/R only (A:16817).

### 3.2 Precedence in the active chain (first match wins)
1. Staff-bank person, day outside every assignment window `p.gw` and no manual status → `X` (src `asg`) (A:13589).
2. Day after end of service (`p.jst` with status left/settled and a date, else last day of an approved settlement form)
   and no manual status → `X` (src `end`) (A:16878, A:16906).
3. Manual status `att[id][iso]` → that status (src `man`) (A:6500).
4. Approved leave form covering the day → `U` if the form type is unpaid, else `L` — **only if the day is a working day**,
   otherwise `R`. Approved mission form → `M` on any day (A:6501, A:6511).
5. Presence map has the day → `P` with its hours (src `rep`) (A:6502).
6. Office report recorded `A`/`L`/`M` → that status (A:6503).
7. Not a working day → `R` (A:6504). 8. Day after today → `''` (A:6505). 9. Otherwise `?` (A:6506).
Then the outer layer F:4961 may rewrite the result for staff-bank people (§3.4), except manual days.

Sick and emergency leave are counted as paid leave `L`; only the literal type "بدون حقوق" is unpaid (A:6511).

### 3.3 Working day, rotation and calendars
- Rotation (A:6473-6477): a per-day adjustment `adj` wins; otherwise with `w` work days, `r` rest days and start date `s`:
  `i = (dn − s) mod (w + r)`; on duty when `i < w`. No `w` or no `s` → `null` (no rotation).
  Adjustments are toggled by clicking a day in the rotation grid (A:6669-6675).
- `hrWorkday` (A:25430): rotation result if not null; else, if the person has a calendar (scheme calendar `sc.cal`, else
  unit calendar, A:25424), the day has working minutes; else not Friday and not in project holidays (A:6497).
- Calendar day (A:25398-25404): exception range first (`off` → no shifts, `work` → its shifts or the weekday pattern);
  then official holiday (company list ∪ project list, A:25393-25397) unless `cal.hol === false`; then weekday pattern
  (up to three shifts, a shift ending before it starts crosses midnight, A:25386).
  Cyclic calendar (`cal.cyc.on`, e.g. 24 h on / 48 h off): position in cycle from `cyc.s`; official holidays are **not**
  applied, only `off` exceptions (F:1020-1026).
- Day kind (A:25406-25410): `work` (has shifts), `hol` (off-exception or official holiday), `rest` (weekly rest).
- Night minutes = overlap of shifts with the calendar's night window, default 22:00–06:00 (A:25418-25422).

### 3.4 Staff-bank people working in several units (F:4934-4977)
Applies only when `p.g` is set, the staff bank is loaded and the day is not manual (F:4964). `z` = set of units whose
approved daily reports mention the person that day (index over **all** loaded reports, cached ~3 s, F:4936-4948).
`own` = unit of the assignment covering the day, else the last assignment that ended before, else the first future one,
else `null` (F:4952-4957). "Here" = `own === this unit`, or, without any assignment, this unit reported the person.
- Here and reported anywhere and inner status not P/L/U/M → `P`, full-day hours (F:4967-4970).
- Here, no assignment at all, inner status `?`/`R`/`''` → `X` (only reported days count) (F:4971).
- Not here and (reported anywhere, or inner `P`, or inner `?`/`R`/`''`) → `X` (src `oth`): the day belongs to the owning
  unit's timesheet and pay (F:4974). Inner A/L/U/M are kept.

### 3.5 Hours of a present day
After F:4862 the presence map holds the full-day hours for every reported day. `hrAttCtx` (A:16737-16746) then applies:
- manual-movement forms: "hourly leave" records `lvh` and, if present, sets hours to `min(max(std, cur), cur + span)`
  (no presence is created); "justified late/early" → `max(cur, std)`; all other types (forgot to punch, in-town mission,
  work outside site, device failure, other) create presence when missing or replace it when the form span is longer:
  `span = (t2 − t1) mod 24h` rounded to 0.1, or standard hours without times (A:16739-16743);
- manual status: non-`P` deletes the presence entry; `P` without presence adds standard hours (A:16745);
- manual hours `ath` > 0 overwrite (A:16746). Entering hours without a status forces `P` (A:16831); 0 clears (A:16837).
There is no per-day overtime, night or shortfall field; these exist only as monthly totals (§4).

## 4. Monthly sheet `hrSheet(mk)`

### 4.1 Row fields as finally produced

| Field | Rule (active behaviour) | Where |
|---|---|---|
| people | project people with `act !== false`, or staff-bank people with an assignment window overlapping the month, or reported/owned in the month; concurrent-role (`np`) people removed | A:6528, A:13614, F:5030-5033, A:13594 |
| `days` | count of `P` days. A stored manual `rows[id].days` is stripped before calculation, exposed as `dIgn`, and never used | A:6532-6533, F:4999-5004 |
| `lvp`, `lvu`, `abs`, `mis` | counts of `L`, `U`, `A`, `M` days; manual monthly override allowed | A:6532-6535 |
| `unk` | count of `?` days; cannot be overridden | A:6535 |
| `rw` | days with `P` or `M` while the rotation says rest (`hrRotOn === false`); override allowed | A:6532 |
| `sch` | rotation on-duty days in the month (informational; ignores start/end of service) | A:6530 |
| `ot` | Σ hours of approved overtime forms dated in the month, capped at scheme `otMax` (a monthly cap); manual override wins | F:4893-4898, A:6939 |
| `ks` | Σ hours of approved shortfall forms in the month; manual override wins | F:4873, F:4896-4898 |
| `hrs` | `max(0, round2(Σ presence hours + ot − ks))`; manual override wins. A manual `ot` is **not** added (uses the form value) | A:6529, F:4896-4898 |
| `night` | manual only (default 0); with scheme `nAuto`: Σ over present days of shift night hours × `min(1, h / calendar hours)` | A:6535, F:1054, F:1076 |
| `hol` | with a calendar: Σ presence hours on `hol` days, plus on `rest` days when the scheme basis is not `rot`; skipped for daily/hourly schemes or `holOn === false`; plus `holW` (official holiday that is a duty day in a cyclic calendar) when the scheme asks | A:25435, A:25448, F:1057, F:1077 |
| `fri`, `hq` | Friday hours on calendar work days and the quantity set `{days, hrs, night, fri, friD, hol, holD, holW}`, only for schemes with shift options | F:1050-1062, F:1075-1079 |
| `pen`, `adv` | approved penalty / advance forms whose **approval date** falls in the month, converted to payroll currency at the current rate; override allowed | A:6940-6941, A:6533-6535 |
| `bonus`, `add`, `ded` | manual only | A:6535 |
| `out` | number of `X` days, for staff-bank people only (with windows: A:13596; without: F:5031-5037) → payroll pro-rata | payroll.md §3.2 |
| `o`, `auto`, `calN`, `tsNone` | raw overrides, automatic values (grey placeholders), calendar name, "no timesheet at all" flag (`days+lvp+lvu+abs+mis = 0`) | A:6531-6535, A:25447, F:5004 |

Superseded but still executed: base overtime `Σ max(0, h − std)` and shortfall `Σ (std − h)` (A:6529); calendar overtime
/ shortfall `hcOtCalc` (A:25433-25437, A:25446-25448); "overtime above legal hours" `otB='leg'` (`hours − legW/7 × days`,
default 44 h/week, F:1061, F:1078) — all three are overwritten by F:4898 unless a manual value exists.

Rounding: base 1 decimal (A:6533), calendar layer 1 decimal (A:25388), shift quantities and the form layer 2 decimals
(F:1012, F:4858).

### 4.2 Month boundaries, joiners, leavers, several projects
- Month = Jalali month; all loops run over `hrDays(mk)` days (A:6509, A:6532). Pay proration by month length is done
  later in `hrCalc`, not here.
- Joiners: a staff-bank person gets `X` before the first assignment window (A:13589) and those days go to `x.out`.
  A person entered only in the project list has **no start-date check**: working days before joining are `?`
  (A:6499-6507); `p.from` is used only by the absence streak (A:16880).
- Leavers: days after `p.jst.d` or the settlement form's last day are `X` (A:16906). For non-staff-bank people `X` days
  are simply not counted (no `out`).
- Several projects in one month: each project computes its own sheet; the owning unit (assignment) gets the day, the
  reporting unit shows `X` (F:4974); `x.out` reduces monthly-type pay in the unit (payroll.md §3.2). A person with a
  concurrent role (`np`) is excluded from the secondary unit's sheet (A:13594).
- Automatic job status (display only): more than `TS_LEFT_D = 15` consecutive `A`/`?` days → "left work"; ≥ 5 →
  "consecutive absence"; looks back up to 45 days into the previous month (A:16872-16896). "Register all" writes
  `p.jst = {s:'left', d: last present day}` and commits (A:16941-16946).

## 5. Approval workflow, locks and snapshots

- Month document `hrw/<pid>/pay/m<mk>`: `rows`, `att`, `ath`, `atn`, `wf`, `fin`, `snap`, `lb0`, `lbd`, `lvx`, `slip`, `at`.
  Saved as a **whole-document overwrite**, debounced 600 ms (A:6522).
- Timesheet states `wf.st` (A:10648): `draft` → `sub` (sent by site administration; only a confirmation if people have
  unknown days, A:10666) → `pm` (project manager = configured person, else any admin, A:10651, A:10667) → `apr`
  (head-office administration "Tehran": owner or HQ role, A:10622, A:10668). `ret` (returned with mandatory reason)
  from `sub`/`pm`; `reopen` by head office from `apr` → `ret` (A:10669-10670). Each step stores `{by, at}`.
- Every transition also writes a small status document `u/<uid>/frs/tsw~<pid>~<mk>` so inboxes can list months without
  opening them (A:12171-12177); the PM and head-office inboxes and the head-office queue of "approved, payroll not final"
  months read these (A:12184-12213, A:15288-15296). Finalising writes status `fin` (A:15283-15284).
- Lock while `sub`/`pm`/`apr` or final (A:10650): monthly cells are disabled and `CHG['hr.ts']` refuses (A:10674-10675).
  The same handler serves the money fields (bonus, advance, other additions/deductions) on the "monthly information" tab
  (its inputs use `data-ch="hr.ts"`, F:2274), so they are locked too — not verified in the running app.
- Office-kind projects (`info.kind === 'office'`) skip the workflow (A:10677-10678, A:9591).
- **Final payroll** (`ACT['hr.fin']`, outermost first): staff bank loaded and summary dialog listing people with no
  timesheet (F:4712-4715, F:5019) → Esfand leave cap after success (A:31338-31346) → status `fin` (A:15284) → company
  settings loaded (A:13910) → write leave balance to staff bank (A:13848-13854) → timesheet must be `apr` (A:10677) →
  base (A:6734): `fin = true`, `lb0` = leave balances before, `snap[] = {id, n, c: hrCalc result, x: {days, ot, night,
  hol, mis, lvp, lvu, abs, rw, hrs, ks, pen, bonus, adv, add, ded}}`, new leave balances, `lbd` = per-person delta.
- What final locks: monthly cells and day edits (A:6689, A:16824, A:16829). Print, Excel, bank list, payslips, cost
  posting and the monthly-information tab then read the snapshot (`hrRowsCalc`, A:6743; F:2245).
  Not stored in the snapshot: day statuses, `unk`, `out`, `fri`, `hq`, `sch`.
- Re-open (`hr.unfin`, A:6735): `fin = false`, leave balances restored by subtracting `lbd`, snapshot deleted, staff-bank
  balance rolled back (A:13851-13855), status document reset (A:15285).
- Cost posting (`hr.sync`, A:6748-6756, F:1674-1682): from the rows of a final month, grouped totals rounded to integers
  are written into project costs with `src='hr'`, replacing earlier `hr` rows and the daily-report labour estimate of
  the same month.

## 6. Leave balance

- Balance `S.hrw.d.lb[personId]` in days (A:6553); seeded from the staff-bank record when missing (A:13570); copied back
  to the staff bank with "as of month" `lbm` on finalisation (A:13848-13852).
- Accrual and consumption happen **only inside `hrCalc` for the office scheme basis** and are persisted only on
  finalisation: `avail = balance + monthly entitlement`; `want = lvp + abs`; `lvUsed = min(want, avail)`; the rest becomes
  unpaid (A:6566-6567); new balance = `round2(avail − lvUsed)` (A:6734).
- Monthly entitlement (A:31253-31257): numeric scheme `ent` (default office scheme 2.5 days, A:6545); otherwise legal
  yearly days ÷ 12 rounded to 4 decimals (26 → 2.1667; hazardous work 30 → 2.5); 0 when no legal version applies.
- Year end: finalising month 12 (Esfand) caps every balance at `lvCarry` (9 days), storing the cut in `lvx` (A:31341-31345).
- Other scheme bases (rotation, fixed, daily, hourly) neither accrue nor consume: `avail` and `lvUsed` stay 0 so the
  balance is untouched (A:6557, A:6734). Hourly leave (`lvh`) is displayed only (A:16741, A:16770).

## 7. Payslip (`slHtml` chain)

- Rows (A:15489-15521): base wage (or "base + seniority base" in list method, or hourly), shortfall as a negative line,
  housing, food, marriage, child allowance (with child count), overtime / night / holiday work (`hours × multiplier`
  shown with the hourly basis), shift premium, mission, bonus, other additions, monthly eidi / sanavat, gross total;
  social insurance (employee amount, employer rate and amount), unemployment insurance, tax with effective rate;
  advance, loan instalment, penalty, other deductions; employer accruals; grand totals. Footer: net (in words for IRR),
  gross, total deductions, taxable income, total employer cost, month and year-to-date table, leave box, payment method.
- Figures calculated only in the payslip:
  `hourly = monthly ÷ P2.div` and `daily = monthly ÷ 30` for display (A:15485);
  insurance basis and taxable income back-computed when the result lacks them (A:15447-15448);
  employer rate split 20 % + 3 % unemployment **only when the rate is exactly 23** (A:15506-15510);
  total deductions `insE + tax + adv + loan + pen + ded` (A:15516);
  accrual split `eidi = accr × eidi ÷ (eidi + san)`, sanavat = remainder (A:15517);
  effective tax rate `tax ÷ taxB × 100` (A:15512);
  year-to-date = this month + **final** months of the same Jalali year of the same project (A:15437-15446, A:15522);
  agreed-net check `round(net − netA)`, "matches" within 2 units (A:33559);
  company-paid tax / insurance shown as employer lines with the employee amount zeroed (F:1632-1640);
  recurring contract deductions folded into "other deductions" with a breakdown (F:4221-4226);
  custom scheme items and the agreed mission allowance replace generic rows by string replacement (F:1132-1143, F:1940-1948);
  method box and the "nd" top-up row (F:4719-4739); insurance-basis note (F:5278-5284).
- Context: the scheme and calendar of the person are set while rendering so `hrP()` returns scheme coefficients (A:25492).
- Rounding: amounts through `fmtN(v, currency decimals)` (A:15483); quantities to 1–2 decimals; words from
  `Math.round(|net|)` (A:15424). The Excel payslip writes the **unrounded** numbers with a number format (A:16457, A:16496).
- Issue (A:15545-15565): draft watermark until the month is final; on a final month each person receives a permanent
  number `<year>-<month>-<sequence>` in order of first issue, and the first issue timestamp becomes issue and payment
  date (A:15434, A:15553-15557). Only head-office finance may issue (A:15570-15573, A:12653); head-office list A:16538.
- Outputs: print HTML; PDF = each slip rendered to a JPEG image (html2canvas, scale 3) on an A4 page (A:16427-16443);
  Excel = summary sheet with SUM formulas + one sheet per person (A:16445-16520).
- Bank file: there is no bank-format file. The payroll Excel has a second sheet "bank list": name, bank, account/IBAN
  text from the personnel file, `Math.round(net)` (A:6747); a third sheet is added for the agreed-net method (F:4756-4760).

## 8. Country-specific (Iran) versus generic

**Iran localisation**: Jalali month keys and lengths, leap rule (A:90-93, A:138); Saturday-first week and Friday as weekly
rest (A:34, A:6497, A:5168); rotation ("اقماری") schemes 22/8 (A:6544); leave types and "sick = paid" treatment (A:6827,
A:6511); 26 / 30 days yearly leave and 9-day carry-over (A:31253-31256, A:31341); 44 h legal week (F:1061); night window
22:00–06:00 default (A:25419); warnings for overtime above 4 h/day and for overtime with night or hazardous work
(A:31362-31363); payslip wording, 20 + 3 % split, "insurance workshop code", amount in words with "ریال" (A:15506,
A:15529, A:15525); Persian/Arabic digit and Windows-1256 handling in the clock import (A:14008, A:14038); 2-digit Jalali
year rule (A:14011); "Tehran" as head office in the workflow labels (A:10648).
**Generic mechanics**: source precedence engine, approved-document gating, weekly and cyclic calendars with exceptions and
holidays, rotation cycles with per-day adjustments, manual overrides with automatic fallback, multi-unit ownership of a
day, three-step approval with return/reopen, month finalisation snapshot, leave ledger (balance, accrual, cap), device
import with column detection and identity matching, comparison categories, payslip model with year-to-date.

## 9. Suspected flaws and risks

| # | Issue | Where |
|---|---|---|
| 1 | An **approved** timesheet is not frozen: `wf` only stores a state; `hrSheet` keeps reading live reports, forms, calendars and rotations until the payroll is final. A report or form approved later, or a calendar/holiday edit, silently changes an approved month. | A:10664-10671, A:6524, A:6734 |
| 2 | The workflow lock on day edits is lost: the guarded `ACT['hr.at']` (A:10676) is replaced by a plain assignment later; the day editor, "unknown → present/absent" and "apply clock hours" check only `fin`. | A:16823-16833, A:6710-6713, A:16843-16849 |
| 3 | The on-screen payroll table of a **final** month is recalculated live; only print, exports, payslips and the monthly-information tab read the snapshot. Screen and documents can disagree. | A:6721 vs A:6743, F:2245 |
| 4 | Day-level attendance is never stored; the attendance calendar of a final month keeps changing (rotation toggles have no month lock at all). | A:6669-6675, A:16775-16780 |
| 5 | Calling the chain for a month other than the loaded one silently drops all manual statuses, hours and overrides (`S.hrm.mk === mk` tests). The absence streak reads the previous month this way. | A:6512, A:6527, A:16733, A:16877-16881 |
| 6 | `hrs` and holiday hours are summed over the presence map regardless of the final status of the day: a day classified `L`, `U`, `M` or `X` that also appears in a report still contributes hours. | A:6529, A:25435, F:4897 |
| 7 | Manual hours or a movement-form span below a full day reduce `hrs` but create no shortfall; above a full day they create no overtime. Only the hourly scheme is affected, others ignore `hrs`. | A:16743-16746, F:4896-4898 |
| 8 | Dead configuration: scheme options "overtime only with permit" and "overtime above legal hours", and calendar-derived overtime/shortfall, are computed and then overwritten. The legal warning "overtime above 4 h/day" tests presence hours that are now always a full day. | A:25446, F:1078, F:4898, A:31362, F:4864 |
| 9 | A stored manual `days` override is silently ignored yet kept in the document; older months entered that way change value when reopened. | F:4999-5004 |
| 10 | Unknown days do not block submission, approval or finalisation, and payroll pays them for monthly schemes. | A:10666, payroll.md §7 #13 |
| 11 | No start date for people outside the staff bank: days before joining are `?`. `sch` counts rotation days outside the employment period. | A:6499-6507, A:6530 |
| 12 | Leave: balance exists only for the office scheme; absence is converted to leave; hourly leave never reduces the balance; sick leave is paid leave; a leave form on a rest day becomes `R` while `fmHrEffects` counts calendar days (two counting rules, the second one unused). Entitlement is not pro-rated for part months. | A:6566, A:16741, A:6511, A:6501, A:6937 |
| 13 | Leave ledger is a single mutable number with a per-month delta; editing the balance between finalise and re-open, or finalising months out of order, cannot be detected. Year-end cap runs only when a legal version exists. | A:6734-6735, A:13851, A:31341 |
| 14 | Advance and penalty are assigned to the month of the **approval timestamp converted in the viewer's local time zone**, and converted at today's FX rate. Two users can see different months near midnight. | A:6940-6941, A:148 |
| 15 | "Today" is the browser's local date; the boundary between `?` and future depends on the client clock. Date cells in clock files use local getters while Excel serials use UTC. | A:32, A:6505, A:14014-14015 |
| 16 | Clock import keeps only first/last punch per calendar date: night shifts crossing midnight split into two incomplete days, breaks are not deducted; `d/m/y` vs `m/d/y` is guessed; re-import overwrites days; large months are written as several documents without atomicity. Name matching auto-binds a device code to a person and commits the project. | A:14085, A:14020, A:14146, A:13993-13998, A:14139-14150 |
| 17 | Whole-document save with debounce and no version check: site and head office editing the same month overwrite each other (`rows`, `att`, `wf`). The workflow state is duplicated in a status document that can diverge (self-healing rewrite on render). | A:6522, A:12172-12179 |
| 18 | `ACT['rs.ts']` "submit" and "return" and `ACT['hr.unfin']` have no role check inside the handler ("return" does not even test the current state); `rs.ts` is exempt from the read-only block. Protection relies on hidden buttons — not verified. | A:10666, A:10669, A:10680, A:6735 |
| 19 | Re-opening a final month does not remove the posted cost rows, and payslip numbers / first issue date survive. | A:6735, A:6755, A:15553-15555 |
| 20 | Cross-unit classification depends on which reports and staff records happen to be loaded in the browser; with the staff bank not ready the layer is skipped silently. Its cache key is "sizes + 3-second bucket". | F:4937, F:4964 |
| 21 | Payslip: year-to-date ignores other projects and non-final months; leave balance shown is the current one, not the month's; multipliers and divisor in the text come from current settings, not from the snapshot; nine layers patch HTML by string/regex replacement. | A:15438-15442, A:15524, A:15498, F:1135, F:1947 |
| 22 | Mixed rounding (0.1 / 0.01 hours) between layers; errors inside layers are swallowed (`errLog`) and the partial row is returned. | A:6533, F:4858, A:25442, F:1080, F:4900 |
| 23 | In A:13594 an early-return statement sits behind a `//` comment on the same line (dead code; harmless). | A:13594 |

## 10. Proposed golden-master scenario (fictional, not executed)

Preconditions: legacy build loaded, any project open, run in the console **after 2025-10-22** (all days must be in the
past, A:6505). Globals used by bare name: `S`, `hrSheet`, `hrDay`, `hrAttCtx`, `tsRows`, `hcMonth`, `hcOf`, `drStdH`,
`dn2iso`, `clkBuild`, `clkEnc`, `clkVal`, `tsTm`, `fmApproved`. The snippet swaps `S.P`, `S.dr`, `S.acl`, `S.hrc`,
`S.hrw`, `S.hrm` and the global function `fmApproved` synchronously and restores them in `finally`; it calls no save,
commit or render function. Minimal fictional objects: a project with three people (no `g`, so staff-bank layers are
skipped); reports with `st:'sent'` plus an approval by an id listed in `S.acl.admins` (A:4782); forms returned by the
stub as `{f:{…}}`; one weekly calendar Saturday–Thursday 08:00–16:00, one company holiday.
Month: Mehr 1404 = 2025-09-23 … 2025-10-22, 30 days, Fridays on days 4, 11, 18, 25, holiday on day 9.

```js
(() => {
  const mk = 1404 * 12 + 6, e0 = (window.__errs || []).length;
  const keep = { P: S.P, dr: S.dr, acl: S.acl, hrc: S.hrc, hrw: S.hrw, hrm: S.hrm, fa: fmApproved };
  const rep = (k, date, ph, o) => Object.assign({ pid: 'gmP', by: 'gmU', k, rev: 1, st: 'sent', u: 'C.GM', date, ph }, o);
  const reps = [
    rep('r1', '2025-09-23', 'C', { wk: [{ fm: 'gmA', hp: ['gmC'], h: 10 }] }),
    rep('r2', '2025-09-24', 'C', { ind: ['gmA'], ktr: [{ p: 'gmC', w: 'GM piecework' }] }),
    rep('r3', '2025-09-26', 'C', { wk: [{ fm: 'gmA', h: 6 }] }),
    rep('r4', '2025-10-01', 'C', { wk: [{ fm: 'gmC', h: 8 }] }),
    rep('r5', '2025-09-27', 'O', { ofc: [{ p: 'gmB', st: 'P', h: '' }] }),
    rep('r6', '2025-09-28', 'O', { ofc: [{ p: 'gmB', st: 'A' }] }),
    rep('r7', '2025-09-29', 'O', { ofc: [{ p: 'gmB', st: 'M' }] })];
  const FORMS = {
    lv: [{ f: { p: 'gmB', type: 'استحقاقی', from: '2025-09-30', to: '2025-10-02' } },
         { f: { p: 'gmA', type: 'بدون حقوق', from: '2025-10-04', to: '2025-10-04' } }],
    ms: [{ f: { p: 'gmC', place: 'GM', from: '2025-10-05', to: '2025-10-06' } }],
    ot: [{ f: { p: 'gmA', date: '2025-09-23', hrs: 2.5 } }],
    ks: [{ f: { p: 'gmB', date: '2025-09-27', hrs: 1.5 } }],
    trd: [{ f: { p: 'gmB', date: '2025-10-04', type: 'فراموشی ثبت ورود و خروج', t1: '8:00', t2: '14:00' } }] };
  const day = { on: true, sh: [{ a: '08:00', b: '16:00' }] };
  try {
    S.P = { id: 'gmP', info: { name: 'GM project', holidays: [] }, costs: [], hr: { stdh: 8, people: [
      { id: 'gmA', n: 'Test Worker A', wt: 'd', ro: 'hp' },
      { id: 'gmB', n: 'Test Engineer B', wt: 'm', ro: 'en', of: true },
      { id: 'gmC', n: 'Test Rotation C', wt: 'm', ro: 'fm', rot: { w: 10, r: 5, s: '2025-09-23' }, jst: { s: 'left', d: '2025-10-15' } }] } };
    S.acl = { admins: ['gmAp'], people: {}, names: {} };
    S.dr = Object.assign({}, keep.dr, { reps: new Map(reps.map(r => [r.by + '|' + r.k, r])), aprs: new Map(),
      aprIx: new Map(reps.map(r => [r.by + '|' + r.k, [{ by: 'gmAp', rev: 1, st: 'ok', at: 1 }]])) });
    S.hrc = { st: 'ready', d: { pay: {}, hol: [{ d: '2025-10-01', n: 'GM holiday' }], calD: 'gmCal',
      cals: [{ id: 'gmCal', n: 'GM calendar', wk: [day, day, day, day, day, day, { on: false, sh: [] }] }] } };
    S.hrw = { pid: 'gmP', st: 'ready', d: { cur: 'IRR', w: {}, ps: { gmA: 'day', gmB: 'off', gmC: 'rot' } } };
    S.hrm = { mk, st: 'ready', d: { mk, fin: false,
      rows: { gmA: { days: 20, night: 3, bonus: 1000000 }, gmC: { ot: 4 } },
      att: { gmA: { '2025-09-25': 'P' }, gmB: { '2025-10-05': 'A' } }, ath: { gmA: { '2025-09-25': 5 } } } };
    fmApproved = tp => FORMS[tp] || [];
    const ctx = hrAttCtx(mk), K = ['sch', 'days', 'hrs', 'ot', 'night', 'hol', 'mis', 'lvp', 'lvu', 'abs', 'unk', 'rw', 'ks', 'bonus', 'out', 'dIgn', 'tsNone'];
    const sheet = hrSheet(mk).map(x => { const r = { id: x.p.id, autoHol: (x.auto || {}).hol }; K.forEach(k => { if (x[k] !== undefined) r[k] = x[k]; }); return r; });
    const days = {}; S.P.hr.people.forEach(p => { days[p.id] = Array.from({ length: ctx.n }, (_, i) => hrDay(p, ctx.s0 + i, ctx).s || '-').join(''); });
    const cal = tsRows(mk, ctx).map(x => Object.assign({ id: x.p.id }, x.t));
    const R = clkBuild({ map: { code: 0, name: -1, date: -1, time: -1, dt: 1, in: -1, out: -1 }, hdr: -1, fmt: 'auto',
      rows: [['12', '1404/07/01 07:30'], ['12', '1404/07/01 17:15'], ['0012', '1404/07/02 08:00']] });
    return JSON.stringify({ s0: dn2iso(ctx.s0), n: ctx.n, std: drStdH(), month: hcMonth(hcOf('gmCal'), mk), days, sheet, cal,
      clk: { n: R.n, bad: R.bad, d: [...R.out.get('12').days].map(([d, x]) => [d - ctx.s0 + 1, clkEnc(x)]), v: clkVal('0730-1715') },
      tm: [tsTm('7.30'), tsTm('25:00')], errs: (window.__errs || []).length - e0 });
  } finally { S.P = keep.P; S.dr = keep.dr; S.acl = keep.acl; S.hrc = keep.hrc; S.hrw = keep.hrw; S.hrm = keep.hrm; fmApproved = keep.fa; }
})()
```

Hand-derived expectation (from reading the code; use as a sanity check, then record the real output):

- `s0 '2025-09-23'`, `n 30`, `std 8`, `month {h: 200, d: 25, n: 30}`, `errs 0`, `tm [450, null]`.
- `days.gmA = 'PPPP????R?RU?????R??????R?????'` — days 1, 2, 4 from reports (day 4 is a Friday), day 3 manual, day 12 unpaid leave.
- `days.gmB = '???RPAMLRLRPA????R??????R?????'` — the leave form covers days 8–10 but day 9 is a holiday → `R`; day 12 comes from the movement form; day 13 manual absence.
- `days.gmC = 'PP??????P?RRMMR????????XXXXXXX'` — rotation 10/5; mission on rest days 13–14; `X` after leaving on day 23.

| id | sch | days | hrs | ot | night | hol | mis | lvp | lvu | abs | unk | rw | ks | other |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| gmA | 0 | 4 | 31.5 | 2.5 | 3 | 0 | 0 | 0 | 1 | 0 | 21 | 0 | 0 | `bonus 1000000`, `dIgn 20`, `autoHol 8`, `tsNone false` |
| gmB | 0 | 2 | 12.5 | 0 | 0 | 0 | 1 | 2 | 0 | 2 | 18 | 0 | 1.5 | `bonus 0`, `autoHol 0`, `tsNone false` |
| gmC | 20 | 3 | 24 | 4 | 0 | 8 | 2 | 0 | 0 | 0 | 15 | 2 | 0 | `bonus 0`, `autoHol 8`, `tsNone false` |

No row carries `out`, and only gmA carries `dIgn`.

Derivation notes: A's presence hours are 8 + 8 + 8 + 5 (manual) = 29, `hrs = 29 + 2.5 − 0`; the manual `days: 20` is
ignored; Friday work gives `autoHol 8` but `hol` stays 0 because the scheme is daily (A:25448). B: `hrs = 8 + 6 − 1.5`;
the 6-hour movement day creates no shortfall, `ks` is the form value. C: holiday work on day 9 → `hol 8`; manual `ot 4`
is kept but not added to `hrs`; `rw 2` = mission days on rotation rest; no `out` because C is not a staff-bank person.
- `cal` (attendance-calendar totals `{d, h, ot, k, lvh, abs, lv, mis, unk, fg}`): gmA `{4, 29, 2.5, 0, 0, 0, 1, 0, 21, 0}`;
  gmB `{2, 14, 0, 0, 0, 2, 2, 1, 18, 1}`; gmC `{3, 24, 0, 1, 0, 0, 0, 2, 15, 0}`.
- `clk`: `n 3`, `bad 0`, `d [[1, '0730-1715'], [2, '0800']]` (code `0012` normalises to `12`), `v {a: 450, b: 1035, full: true, h: 9.8}`.

Not covered by this scenario (needs staff-bank records, so record from a staging data set instead): assignment windows,
cross-unit ownership (§3.4), `x.out`, cyclic calendars and shift quantities (`x.hq`, `x.fri`), finalisation and payslips.

## 11. Not determined
- Whether `S.dr.reps` always contains the reports of other units (needed by §3.4) and how reports are loaded per role.
- Role gating of `rs.ts`, `hr.fin`, `hr.unfin` outside the handlers (menus, `roBlock`, `tlItemOk`).
- Intermediate `hrAtt` / `hrTs` / `hrOvw` render layers were read only for logic, not for layout.
- Runtime behaviour: every expectation in §10 is hand-derived and must be confirmed in the running legacy app.
