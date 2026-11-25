# Subcontractor contract / statement / deductions / payment — legacy logic (draft)

Status: draft from static code reading only (no browser, no server). Nothing here was executed.
References: `07:N` = `baseline/src/07-app.js` line N, `08:N` = `baseline/src/08-fix.js`, `10:N` = `baseline/src/10-parmis-pay.js`.
"Active" = last definition in load order per `docs/phase0/function_map.json`. Most functions are *wrapped* (the new version calls the previous one), so the active behaviour is the whole chain, listed inner to outer.

Generations found (all still partly live):

| Gen | Section | What it added |
|---|---|---|
| rs | 07:10682-10746, 07:12835-12894 | first statement: quantities vs daily reports, flat retention + "other deduction", direct payment |
| sub | 07:14981-15262 | contract "subjects" (lines), WBS progress reference, advance + amortisation |
| scw | 07:17704-17856 | work done per contract line with execution stages |
| sst2 | 07:27925-28141 | cover sheet, invoice permission, payment request, void, auto-issue |
| scx1..5 | 07:28146-29464 | unified file: contract terms, reconciliation, deductions engine, accrual/payment, KPIs/settlement |
| sst3/sst8 | 07:28607-28695, 07:28868-29065 | step guide, informal (no-invoice) payment, contractor confirmation, sheet dispatch |
| scxadv | 07:29939-30014 | advances / on-account mirrored from HQ finance vouchers |
| sst4/sst5 | 07:34030-34164 | on-account deduction, three-way comparison form, itemised deductions |
| pay chain | 10:1-627 | payment schedule lines, release, payment batch, multi-part payments |

No `sst*`/`scx*` function is redefined in `08-fix.js`; it only touches the contract register form (`crRowsSec` 08:392, `crSyncSub` 08:490).

---

## 1. Data model

All project data hangs off the open project object `S.P`. HQ contract register lives on the "office" project (`crHQ().creg.list`, 07:27940).

### 1.1 Subcontractor / contract — `S.P.subs[]` (`scSub(id)` 07:14991)

| Field | Meaning | Set at |
|---|---|---|
| `id, n, no, dc, scope, oh, act` | id, name, contract no, discipline, scope, "food/dorm by us", active | 07:15018-15019 |
| `ln[]` | contract lines ("subjects"): `{id, ti, ty:'u'|'ls', u, q, t:[taskIds], st:[stage names], cr:1 if from register}` | 07:15062, 07:17772 |
| `retP` | retention % default for new statements; default **5** | 07:15024, 07:15046, 07:15061 |
| `cd` | contract date | 07:15061 |
| `advPct`, `advRp` | advance % of contract; recovery % per statement (empty = advPct) | 07:15243, 07:34035 |
| `cr, crTyp, amt, cur, from, to, email` | link to register contract, effective amount incl. amendments, currency | 07:17047 |
| `ctyp, cap, insP, advAmt, advMode, advQ[], advG, ded[], dedV, life, settle, pmN, ctrM, reqU, vatP` | terms copied read-only from the register | 07:28242-28244 |
| `rel[]` | deposit releases / offsets `{k:'ret'|'ins'|'dep', amt, date, ref, prq, why, off}` | 07:29030, 07:29340 |
| `setl`, `setlH[]` | final settlement record and undo history | 07:29338, 07:29361 |
| `ie` | internal-equipment contract marker (no retention/advance) | 07:19975, 07:19982 |

Rates are confidential and stored outside the project: `S.hrw.d.sl[subId][lineId]` (line rate or lump sum) and `S.hrw.d.sr[subId][cwId]` (rate per site work item), document `hrw/<pid>` (07:14995, 07:12837, 07:28617). A masked copy `S.scw.sl/sr` is used when wages are hidden (07:28611-28613, 07:28622). Register rates are pushed into `sl` by `scwCrRates` (07:17778-17781).

Line amount: `scAmt = ty==='ls' ? rate : rate × q` (07:14996); contract total `scTotal = Σ scAmt` (07:14997). A commitment record `S.P.cmt[]` with id `'sc_'+subId`, `type:'sc'`, amount `Math.round(total)` is kept in sync (07:15004-15008; skipped for `ie` 07:19979 and while masked rates are not loaded 07:28624).

### 1.2 HQ register contract — `crHQ().creg.list[]`
`{id, no, typ:'SC', pid, st:'draft|signed|closed|void', party{n,..}, amt, cur, days, retP:5, advP:0, insP:0, vatOn, vatP, rows[{id,ti,ty,u,q,rate,st[],t[],qf}], amd[{amt,days}], subId, ctyp, cap, advMode, advQ[{id,amt,due,cond}], advG, ded[], dedH[], life, settle}` — defaults at 07:17188; effective amount `crEff = amt + Σ amd.amt` (07:16996); SCX fields read at 07:28209-28215; contract-defined deductions `ded[] = {id, n, g, m:'p'|'a', v, b:'g'|'ga'|'n', cap, rel}` (07:28219). Sync to project on signed/closed: 07:17038-17048, 07:17769-17775, 07:28239-28246, 08:490-495.

### 1.3 Work done (daily report)
- `r.wk[]` entries with `ex==='sub'`, `sb`, `w` (site work item id), `v` qty, `sn` man-days (07:10688).
- `r.scw[] = {sb, ln, sg, v, n}` — quantity per contract line and stage index (07:17710, 07:17825-17827). Only approved reports count (`xOkReps` 07:10313).

### 1.4 Statement — `S.P.sst[]` (`rsSL` 07:10684), voided ones moved to `S.P.sstVoid[]` (07:27938, 07:28076)

| Field | Meaning | Ref |
|---|---|---|
| `id, no ('SC-nnn'), sub, from, to, md` | header; `md` = claimed man-days | 07:12874, 07:28080 |
| `rows[] {cw, q, rate}` | lines on site work items (old model) | 07:12874, 07:12876 |
| `lr[] {ln, q, rate, m, rb}` | lines on contract subjects; `q` = contractor-submitted qty (percent for lump sum); `m`=manually edited; `rate` frozen at approval | 07:15146, 07:15149, 07:15135 |
| `retP, ded, advP, advM` | retention %, total other deductions, advance recovery %, manual-override flag | 07:15145, 07:15245, 07:34091 |
| `dl[] {id, t, n, amt}` | itemised deductions (types `SST_DED`) | 07:34087-34096 |
| `xl[] {id, n, g, amt}` | contracts-office adjustments (penalty/addition) | 07:28480-28482 |
| `disc{key:{res,why,no,date,q,by,at}}` | discrepancy rulings, key `cw:<id>` / `ln:<id>` | 07:28315, 07:28336-28340 |
| `cno, cdate, rcv, claim, cnote, files[]` | contractor's own statement no/date/received/gross claimed | 07:28362-28376 |
| `st, ap{sig,lsig,sup,cp,pm,hq,adv}, ret{by,at,note}` | workflow state and approvals | 07:12880-12884, 07:15133-15135 |
| `cov, covH[], f2` | frozen cover (engine result + `at, by`), history, "new flow" flag | 07:27974, 07:28536, 07:29050 |
| `prq, sinv{no,date,amt,eco,rcv,note,files,hold,exc}, cok, snd, wl, wlp, inf` | payment request id, invoice, contractor confirmation, dispatch, informal flag | 07:27977, 07:28999, 07:28939, 07:28908, 07:28682 |
| `acr{at,amt,cur}, paid{date,amt,prq,ref}, part{amt,at}` | accrual posted, paid, partially paid | 07:28973, 07:29029 |
| `log[]`, `ltr`, `void{note,st,by,at}` | action history, result letter id, void record | 07:28312, 07:28520, 07:28075 |

### 1.5 Money records
- **Costs** `S.P.costs[]`: advance `src:'scadv', sb` (ids `scadv_*` 07:15254/07:17959, converted payment 07:28278, HQ mirror `hqadv_*` 07:29964); accrual `id:'sst_'+o.id, src:'sst', acr:1` (07:28972); legacy cash payment `sst_<id>[_k]` (07:15198); settlement adjustment `setl_<subId>` negative amount (07:29343).
- **Payment requests** `S.P.prq[]` (`prqL` 07:23840): `{id, no, sst | sb(+advQ) | sb+rel, amt, cur, payee, cmt, winv, hold, sinv, cx, paid{date,ref,by,at,cost,liab}, pays[], sch[]}` (07:27976, 07:28259, 07:29062, 10:204-212).
- **On-account payments** `S.P.hqOnAcc[] = {id, sb, date, amt, cur, ref, desc, ev}` mirrored from HQ account 111304 (07:29947, 07:29965-29970).
- **Flow settings** `S.P.sstFlow = {cp, cpBy, lgl}` (07:28310).

---

## 2. Statement amount calculation

Active chain of `rsSstCalc(o)`: 07:12838 (base) ← `scCalcBase` 07:15118 ← 07:28326 ← 07:15124 (advance) ← 07:20270 (ie rates) ← 07:28141 (frozen net) ← 07:34050 (display net).

### 2.1 Site-work rows (`o.rows`, old model) — 07:12838-12842
```
rep   = Σ approved daily-report qty for (sub, cw) with from ≤ date ≤ to        (07:10688)
cl    = +row.q                      ok = min(cl, rep)          dif = cl − rep
rate  = row.rate > 0 ? row.rate : hrpSubRate(o, cw) || 0                        (07:12837, 07:28622)
amt   = cl × rate                   okAmt = ok × rate
```
Unlisted reported items are returned as `extra` (07:12840). Flag count = rows with `dif > 1e-9`, plus 1 if claimed man-days `o.md` exceed reported (07:12842).

### 2.2 Contract-subject rows (`o.lr`) — `scSstRows` 07:15107-15115 wrapped by 07:17834-17841
For line `x` (unit `ty='u'` or lump sum `ty='ls'`; for lump sum all quantities are **percent**, contract qty `cq = 100`):
```
q       = +r.q                                    (contractor-submitted this period)
prev    = Σ r.q of other statements of same sub with z.to < o.from          (scPrev 07:15104)
ref     = max(0, P(to) − P(from−1 day)) × (ls ? 100 : x.q)                   (scRef 07:15106)
          P = duration/weight-weighted mean progress of linked WBS leaves   (scProg 07:15000)
          ref = null when no task is linked
rep     = unit-matched site-work qty on linked tasks (07:15105)
          + Σ r.scw qty of the LAST stage in period (07:17832); 0 for ls
capLeft = cq > 0 ? max(0, cq − prev) : ∞
lim     = ref == null ? ∞ : max(ref, rep)                                    (07:15110)
   if the line has any stage report (scwHas): lim = ls ? (ref ?? ∞) : done   (07:17837-17838)
          done = Σ last-stage qty in [from, to]                              (scwSum 07:17718)
ok      = min(q, lim, capLeft)
rate    = r.rate > 0 ? r.rate : scRate(sub, line)        k = ls ? rate/100 : rate
amt     = q × k                     okAmt = ok × k
flag    = q > lim + 1e-6 || q > capLeft + 1e-6           over = q > capLeft + 1e-6
```
Intermediate stages are tracking only; only the last stage ("completed") feeds statements (07:17708, 07:17714-17715).

Totals (07:15120): `amt += Σ amt; okAmt += Σ okAmt; ret = okAmt × retP/100; net = okAmt − ret − ded`.
Then advance (07:15125-15126): `adv = scAdvMap(sub).get(id).amt; ded0 = ded; ded += adv; net −= adv`.

Period vs cumulative: every statement is a **period** statement (`from`..`to`); cumulative-previous is only used for the contract-quantity cap and print columns. New statement `from` = last `to` + 1 day, else project start (07:12874, 07:28692).

Auto-fill (`scFill` 07:15144-15147 ← 07:17843 ← 07:34144): `q = min(ref, capLeft)` rounded to 2 decimals (1e-8 for lump sum); staged lines get `round2(min(done, cap))`; finally every contract line is present (q=0) and sorted in contract order. Auto-issue for all subcontractors with approved work since their last statement: `sst2.auto` 07:28086-28103.

### 2.3 Three-way comparison (sst5Sec 07:34105-34126)
Per line, shown as quantity and amount:
- **Contract**: `x.q`, rate, `cAmt = ls ? rate : rate × x.q` (07:34108).
- **Site** (`sys`): staged line → `ls ? ref : rep`; else if any of ref/rep exists → `max(ref, rep)`; else null (07:34108). `sAmt = sys × k`.
- **Contractor-submitted**: `y.q`, `y.amt`.
- **Difference** `d = q − sys`; **approved** `y.ok`, `y.okAmt`.
- Header check: `|o.claim − Σ amt| > 0.5` shows a warning only (07:34122).

### 2.4 Discrepancies (scx2)
`scxFlags` lists rows with `dif > 1e-9` and lines with `flag` (07:28316-28321). Each needs a ruling in `o.disc[key].res`:
- `rep` accept daily-report quantity (ok stays capped as above);
- `msr` measured by minutes/take-off: `ok = min(claimed, d.q[, capLeft])`, may exceed the daily-report limit (07:28329-28331);
- `ref` referred to supervisor — still open.
Open = no ruling or `ref` (07:28322). Any open item blocks transitions to pm/cp/hq/apr (07:28383). Rulings editable until apr (07:28335).

---

## 3. Deductions engine — `scxEngine(o)`

Active chain: 07:28441-28462 ← 07:34044-34047 (on-account) ← 07:34131-34135 (itemised deductions). `sst2Calc(o)` returns frozen `o.cov` if present, else the engine (07:28464). Rounding helper `scxR = Math.round(+v || 0)` — whole currency units, half up (07:28438).

Order of application and formulas (`gross = scxR(c.okAmt)`, 07:28442):

| # | Line id | Group | Formula / base | Rate source, default | Ref |
|---|---|---|---|---|---|
| 1 | `vat` | add | `scxR(gross × vatP/100)` | `s.vatP`, else register `vatP` if `vatOn`; **0 if `o.inf`**; no default | 07:28443-28444 |
| 2 | `ret` | dep (release `fin`) | `scxR(okAmt_unrounded × o.retP/100)` | `o.retP` copied from `s.retP`; default 5 | 07:28446, 07:15120 |
| 3 | `ins` | dep (release `clr`) | `scxR(gross × insP/100)` | `s.insP` else register `insP`; no default | 07:28443, 07:28447 |
| 4 | `adv` | adv | `scxR(c.adv)` — see §4 | | 07:28448 |
| 5 | `oth` | con | `scxR(c.ded0)` = `o.ded`; later replaced by one line per `o.dl[]` item `dl:<id>`, each `scxR(amt)`, group `pen` for late/HSE/damage else `con`; rounding difference re-added to `pay` | 07:28449, 07:34132-34134, 07:34087 |
| 6 | `d:<id>` | per definition | contract-defined `s.ded[]` in array order: `amt = m==='a' ? v : base × v/100`; base `g` = gross, `ga` = gross + adds so far, `n` = gross + adds − all deductions so far; cumulative cap `amt = max(0, min(amt, cap − Σ same line in earlier approved covers))`; `scxR`; zero lines dropped; if group `add`, `adds += amt` | no defaults | 07:28451-28457 |
| 7 | `x:<id>` | default `pen` | manual adjustments `o.xl[]`, `scxR(amt)`; group `add` increases `adds` | | 07:28458 |
| 8 | totals | | `minus = Σ non-add; inv = gross + adds; pay = inv − minus` | | 07:28459 |
| 9 | `onacc` | on | `bal = max(0, Σ hqOnAcc(sub) − Σ onacc in other covers); amt = scxR(max(0, min(bal, pay))); pay −= amt` | not for `ie` | 07:34045-34046, 07:34040-34041 |
| 10 | fix-up | | if `pay < 0` after step 5 replacement and `onacc > 0`, on-account is reduced by `min(onacc, −pay)` | | 07:34134 |

Result: `{gross, lines[], vatP, vat, retP, ret, insP, ins, adv, other, adds, inv, pay, onBal, onacc, crNo, insSrc, dedV, claim, live:1}` (07:28461). "Earlier approved covers" = same sub, `z.cov`, `z.to ≤ o.to`, state apr/paid (07:28440).

Group constants: `SCX_G` 07:28437 (+`on` 07:34038); selectable groups `SCX_DG` 07:28157; bases `SCX_BASE` 07:28159; release conditions `SCX_REL` 07:28158; itemised types `SST_DED` 07:34087 (food, dorm, material supplied, consumables, tools, labour, machinery, transport, fuel, delay penalty, HSE penalty, damage/rework, other).

Not built in: tax withholding and any statutory rate. They exist only as user-defined `leg` lines (hint text 07:28186; header comment "no default percent" 07:27930).

Freezing: on hq→apr the cover is stored `o.cov = engine + {at, by}`, `o.f2 = 1` (07:27974) and lines are refreshed once more (07:28536). Amount fields lock after `f2` (07:27985, 07:28479). Contract deduction terms are versioned in `c.dedH` and the version count is stored as `dedV` (07:28234, 07:28242).

---

## 4. Advance payment, amortisation, retention

### 4.1 Advance amount and payment
- Contract advance: register `scxAdvAmt = round(crEff.amt × advP/100)` (07:28161) synced to `s.advAmt`; project view falls back to `s.amt × advPct/100` (07:29992); older `scAdvStat` uses `scTotal × advPct/100` (07:15230).
- Instalments `advQ[]`; sum must equal the advance within 0.5 (07:28226). Instalment state plan → req → apr → paid (07:28251-28256).
- "Paid advance" = cost rows `src:'scadv', sb` (07:15219). Sources: payment request paid through `prq.paygo` (07:28278); direct entry from the register form `creg.advpay` (07:17952-17962; whether the button is still rendered is not verified); HQ voucher debit on the advance account with detail1 = subcontractor name, detail2 = project (07:29952-29964).
- Advance guarantee `advG` is only displayed (07:28289).

### 4.2 Amortisation — `scAdvMap(sub)` 07:15223-15227
Statements of the sub sorted by `to`, then `no` (07:15221). For each `z`, with running `rec`:
```
paid = Σ scadv costs dated ≤ z.to                                  (07:15220)
if frozen (z.ap.adv set and (z.paid or z.st==='apr')): a = z.ap.adv (07:15222)
else if p = scAdvPOf(z) > 0:  a = max(0, min(okAmt × p/100, paid − rec))
rec += a
```
`scAdvPOf` (07:34037): drafts/returned without manual override use the contract value `advRp` (or `advPct`); otherwise the stored `o.advP`. Stored at submit (07:34055) and frozen as `o.ap.adv = Math.round(a)` at approval (07:15135). Base is the approved gross before VAT; no cap other than unamortised paid advance.

### 4.3 Retention and deposits
- Retention `okAmt × retP/100` per statement (07:15120); insurance deposit `gross × insP/100` (07:28447); other `dep` group lines.
- Balance per kind: `cum(kind) − Σ s.rel(kind) − open release requests(kind)` (`scxDepBal` 07:29054).
- Release (`scx.rel`/`scx.relgo` 07:29055-29063): requires a ticked "condition met" box plus evidence text, amount ≤ balance + 0.5; creates a payment request `rel:k` and submits it to the pay workflow. On payment the cost row is removed and `s.rel` gets an entry (07:29027-29030). Conditions are labels only: retention = provisional/final handover, insurance = insurance clearance certificate (07:29053).

---

## 5. Payment stage

1. **Approval (hq→apr)**: cover frozen; if `cov.pay > 0` a payment request is created with `winv:1` (07:27975-27977); accrual cost row `sst_<id>` with `amount = scxCostAmt(cov) = round(gross + adds(non-VAT) − pen − con − adv)` dated today (07:28594, 07:28968-28973); result letter draft or registered sheet (07:28515-28520, 07:28914-28918).
2. **Contractor confirmation** `o.cok` (07:28936-28940). Informal (`o.inf`) statements skip the invoice: confirmation clears `winv` (07:28939).
3. **Invoice** (`sst2.invgo` 07:28992-29006, wrapped 07:34162): number/date/amount mandatory; duplicate number for the same subcontractor rejected (07:28985, 07:28995); stage amount `0 < part ≤ remaining + 0.5` (07:28996); `diff = Math.round(amt − cov.inv)`; any non-zero diff sets `sinv.hold` and blocks the request (07:28998-29003) until exception approval by owner/contracts office (07:29007-29014) or invoice return (07:29015). If nothing remains to pay, the invoice is recorded without a request (`sst4InvZero` 07:34057-34066).
4. **Approval queue**: request states `prqState` = cx, paid, winv (waiting / on hold), draft, sub, apr, rej, ret (07:24061, 07:27990, 07:29017). Default pay workflow for subcontractor requests: obligation owner (PM) (10:90-92, 10:183) → finance expert → finance manager → CEO, CEO step unconditional for `q.sst || q.sb` (07:28576-28583). Published custom templates may differ (not verified).
5. **Payment**: `prq.paygo` chain 07:24101 ← 07:28009 ← 07:28276 ← 07:29021 ← 07:29065 ← 10:476. Blocks: state must be `apr` for subcontractor requests (07:29023); `paid + q.amt ≤ cov.pay + 0.5` (07:29024); invoice on hold (07:29024); bank reference mandatory (07:24102). Payment does not create a cost for new-flow statements (07:29028); statement becomes `paid` when total paid ≥ `cov.pay − 0.5`, else `o.part` (07:29029).
6. **Staged payment**: next-stage request `scx.next` (07:29037-29042); rejected request can be re-issued (07:29044-29045) or the statement reopened to contracts office when nothing is paid (07:29046-29051).
7. **Pay chain (10-parmis-pay)**: schedule lines per request, hold per line, batch payment against bank balance, payments stored in `q.pays[]`, `q.paid` mirrored only when fully paid (10:204-212, 10:584-604).
8. **HQ accounting** (derived on the fly in `akLedger`, 07:29197-29238), accounts `SCX_ACC0` (07:28569), overridable via `cfg.scAcc` (07:28572):
   - approval: Dr cost 511103 `gross + adds(non-VAT) − pen − con`; Cr payable 211001 `pay − vat`, Cr 211106 retention, Cr 211109 insurance deposit, Cr 111502 advance recovered, Cr 111304 on-account, Cr 211108 statutory, Cr 211110 other deposits (07:29214-29220);
   - invoice: Dr 111305 purchase VAT / Cr payable (07:29223);
   - payment: Dr payable / Cr cash (07:29225); deposit release: Dr deposit / Cr cash (07:29228);
   - paid advance is reclassified to asset 111502 (07:29207); settlement offset voucher (07:29372-29376).
9. **Contractor ledger** `scxLedger(sub)` (07:29072-29110): credit = `cov.pay + adv + onacc` per approved statement; debit = advances, on-account, payments; releases appear on both sides; invoices are informational.

---

## 6. Final settlement and the 14 indicators (scx5)

`scxCum(sub)` (07:28466-28473) over statements with cover in state apr/paid (`A`), all statements (`L`):

| # | Key | Formula | Ref |
|---|---|---|---|
| 1 | `amt` | `s.amt` (register amount incl. amendments) | 07:28471 |
| 2 | `claims` | `Σ_L o.claim` | 07:28470 |
| 3 | `appr` | `Σ_A cov.gross` | 07:28470 |
| 4 | `pct` | `amt > 0 ? appr/amt × 100 : 0` | 07:29260 |
| 5 | `rem` | `amt − appr` | 07:29260 |
| 6 | `inv` | `Σ_L sinv.amt` where invoice not on hold | 07:29256 |
| 7 | `payable` | `Σ_A cov.pay` | 07:28470 |
| 8 | `paid` | `Σ` amounts of fully paid requests linked to statements + legacy direct payments | 07:28469 |
| 9 | `unpaid` | `max(0, payable − paid)` | 07:28472 |
| 10 | `advPaid` | `Σ` scadv costs | 07:28471 |
| 11 | `advRem` | `max(0, max(0, advPaid − Σ_A adv lines) − settlement offset)` | 07:28472, 07:29258 |
| 12 | `held` | `max(0, ret + ins + otherDep − Σ s.rel)` | 07:29258 |
| 13 | `rel` | `Σ s.rel.amt` (paid or offset) | 07:29257 |
| 14 | `legPen` | `Σ_A` lines with group `leg` or `pen` | 07:29261 |

Labels: `SCX_K14` 07:29265-29270.

Settlement preconditions (`scxSetlChk` 07:29280-29288): no statement in sup/cp/pm/hq/ret and no draft with `rows` quantity > 0; at least one approved statement; `unpaid ≤ 0.5`; no open payment request; advance remainder coverable by deposits (warning only).

Calculation (`scxSetlCalc(sub, claims)` 07:29313-29320):
```
bal[k]   = cum[k] − Σ s.rel[k]                       k ∈ ret, ins, dep
need     = { adv: advRem, cl: max(0, claims) }
offset   : for adv then cl, consume bal in order ret → dep → ins
rel[k]   = max(0, bal[k] − used[k])        relAmt = Σ rel
due      = round(unsatisfied adv + unsatisfied cl)     (owed by the subcontractor)
```
Posting (`scx.setlgo` 07:29331-29354): requires handover/final take-off reference, claims description if claims > 0, insurance clearance reference if insurance deposit is released; writes offsets into `s.rel` (`off:1`), a negative cost `setl_<sub>` of `−round(off.adv + off.cl)`, one release payment request per deposit kind, `s.setl`. State = done when all release requests are paid or cancelled (07:29274-29278). Reopen: owner only, nothing paid (07:29355-29361). A settled contract rejects new statement transitions (07:29364).

Role dashboards (PM / contracts / finance / CEO work queues): `scxRoleData` 07:29385-29409.

---

## 7. Workflow states and transitions

Derived state `rsSstSt(o)` (07:12844 wrapped 07:15129): `paid` if `o.paid`; `ret` if returned; `draft` if no `st` or if the approved signature no longer matches rows/quantities; else `o.st`. Labels `RS_SST` 07:10683, 07:28309, 07:28951. Handler `ACT['rs.sgo']`, chain 07:12878 ← 07:15131 ← 07:19987 ← 07:27969 ← 07:28381 ← 07:28534 ← 07:28977 ← 07:29364 ← 07:34055.

| From → To | Who | Conditions / effects | Ref |
|---|---|---|---|
| draft/ret → sup | site editor (`rsSE`) | needs rows or lines; stores signatures | 07:12880, 07:15133 |
| sup → pm (or cp if enabled) | site supervisor (`M.sup`) or admin | confirm when flags; no open discrepancy | 07:12881, 07:28383, 07:28387 |
| cp → pm (`cpok`) | project control (`cpBy` or admin) | | 07:28384 |
| pm → hq | project manager | no open discrepancy | 07:12882 |
| hq → apr | contracts office (`prOk('s')`) | rates loaded; missing rates confirmed as zero; rates frozen; cover, request, accrual, letter | 07:12883, 07:15135, 07:27973-27979, 07:28979 |
| any → ret | reason required | approvals cleared | 07:12884, 07:28385 |
| any unpaid → void | editor for drafts; contracts office/owner later | reason; open request cancelled; accrual cost removed | 07:28064-28078, 07:28982 |
| apr → hq (reopen) | contracts office | nothing paid; cover archived to `covH` | 07:29046-29051 |

After approval (`scxPhase` 07:28595-28605): `winv` (waiting contractor confirmation / invoice) → `hold` (invoice mismatch) → `wsub`/`queue` (request in approval) → `wpay` (approved) → `part` → `done`; also `rej`, `wq` (unpaid remainder without request). Letter phases: nol, wlgl, wreg, reg, sent (07:28522-28527). Sheet dispatch mode: standalone numbered document / attached to letter / not sent (07:28872), registered in the secretariat (07:28826).

Legacy path: statements approved before sst2 (`!o.f2`) are paid directly with `rs.spaid`, which books `round(net)` split over client-contract items as cash cost (07:15187-15200, 07:28015).

---

## 8. Country-specific (Iran) versus generic

Iran-specific or locale-bound:
- Insurance withholding kept "until clearance certificate" (مفاصاحساب), released on that certificate (07:28447, 07:29053, 07:29336). This matches social-security withholding practice; the code does not cite the law and has no default rate.
- VAT (ارزش افزوده): rate only from the contract (07:28443); shown separately on the invoice (07:28949); invoice form asks for economic number / national ID (07:28989); invoice wording (07:28513).
- "Informal" payment without invoice, VAT forced to 0 (07:28443, 07:28682).
- Good-performance retention (حسن انجام کار) default 5% (07:17188); release on provisional/final handover (07:28158).
- Withholding tax (مالیات تکلیفی) only as a user-defined statutory line (07:28186).
- Chart-of-accounts codes 511103, 211001, 211106, 211108, 211109, 211110, 111502, 111305, 111304 (07:28569-28570, 07:29947).
- Rial/toman handling (toman × 10) (07:27311); default currency IRR (07:2541, 07:4423).
- Jalali year in payment voucher numbers `PV-<year>-nnnn`, fallback 1405 (10:510-517).
- Number parsing accepts Persian digits and `a/b` as decimal `a.b` (07:163-168).
- Contract type list includes price-list based contracts (07:28155); secretariat letter flow (07:28519).

Generic mechanics: quantity × rate valuation, progress-based reference, contract-quantity cap, percent/fixed deductions with bases and cumulative caps, advance recovery, deposit ledger, accrual at approval, staged payment, settlement offset.

---

## 9. Suspected flaws and risks

Calculation
1. Float money throughout; only the engine rounds, to whole units (07:28438). Retention is taken on unrounded `okAmt`, VAT/insurance on rounded `gross` (07:28444-28447). Whole-unit rounding is also applied for currencies with decimals (`moneyS` supports decimals, 07:586).
2. Mixed tolerances: 1e-9, 1e-6, 0.004, 0.01, 0.5, 1 (07:12842, 07:15112, 07:29216, 07:29219, 07:28996, 07:24103).
3. VAT base is `gross` only: additions increase the invoice without VAT and penalties do not reduce the VAT base (07:28444, 07:28458-28459).
4. Bases `ga` and `n` include VAT, because VAT is an `add` line counted in `adds` (07:28450-28453).
5. Cumulative previous quantity uses **claimed** `q` of statements in any state with `z.to < o.from` (07:15104), not approved quantity; overlapping periods are ignored. It drives the contract cap and the printed cumulative columns (07:28837).
6. Advance recovery is order-dependent and reserved by unapproved drafts (07:15225); freeze test uses raw `z.st` (07:15222).
7. Cumulative cap of contract deductions ignores parallel unapproved statements and later-dated ones (07:28440).
8. `msr` ruling on site-work rows has no contract cap (07:28329).
9. Manual adjustment amounts are not checked for sign (07:28482), unlike itemised deductions (07:34095).
10. Negative `pay` is possible (deductions above gross); no request is created and nothing is carried to the next statement (07:27975).
11. Lump-sum lines store `q = 1` in the contract but are capped at 100 percent in statements (07:15075, 07:15109).

Inconsistencies / duplicated logic
12. Three contract values: `s.amt` (07:17047), `scTotal` (07:14997), `crFinal` (07:27262). KPIs use `s.amt`, which is absent for subcontractors defined only in the project.
13. Four advance amounts: 07:17945 (`c.amt`), 07:28161 (`crEff`), 07:15230 (`scTotal`), 07:29992.
14. `rsSstCalc().net` differs by context: legacy net (07:15120-15126), frozen `cov.pay` (07:28141), engine `pay` only while the statement view renders (global flag `S._sstDisp`, 07:34051-34053).
15. `rsSstCalc(o).gross` does not exist; dashboard amounts are always 0 (07:29393-29397).
16. `pct` is already ×100 and is formatted with `fmtP`, which multiplies by 100 again (07:29260, 07:29272, 07:29292, 07:162).
17. `scxCum.paid` counts only fully paid requests at `q.amt` (07:28469); `scxPaidAmt` counts partial payments (07:28589-28592). `unpaid` and the settlement precondition disagree with staged payments.
18. Settlement precheck looks at `rows` only, not `lr`, for drafts (07:29283).
19. Batch payment (10:584-604, `payPost` 10:486-507) does not run the `prq.paygo` hooks: advance cost gets `src:'sst'` without `sb` (10:497) so it is invisible to `scAdvCosts` (07:15219); deposit release is not written to `s.rel` and a cost row is created (compare 07:29028-29030); `o.paid`/`o.part` not updated. Code reading only; runtime not verified.
20. Deposit-release payment skips the "approved" check: the outer wrapper removes `q.sb` before the check runs (07:29065 vs 07:29023); the base handler has no state check (07:24102), only the dialog opener has (07:24097).
21. Two cost category names for the same thing: 'پیمانکاران جزء' (07:28970) and 'پیمانکار فرعی' (07:24106).
22. `rsSstSt` never returns `void`, yet several filters test it (07:28335, 07:29077, 07:34041).

Controls / design
23. Stored but not enforced: per-statement ceiling `cap`, advance guarantee `advG`, lifecycle `life` (07:28176, 07:28242, 07:28289).
24. Return (`ret`) has no role check in the handler except at the project-control stage (07:12884, 07:28385); generic guards not verified.
25. Invoice match is `Math.round(amt − cov.inv)`; sub-unit differences pass (07:28998). Duplicate check ignores voided statements (07:28985).
26. Accrual is dated on the approval day, not the period end (07:28972).
27. HQ advance mirror matches the subcontractor by normalised name (07:29951); on-account totals are summed without currency conversion in one view (07:29991) and converted in another (07:34039).
28. UI composed by string search/replace on Persian labels; business sections depend on markup (07:17854, 07:28110-28132, 07:34129, 07:34150).
29. Hard-coded: retention 5 (07:12874, 07:15024, 07:15046, 07:17188), account codes (07:28569), `SC-` numbering from list length (07:12874, corrected by 07:28080-28081), year fallback 1405 (10:511).
30. Claimed man-days `o.md` raise a flag but have no monetary effect (07:12842).

---

## 10. Proposed golden-master scenario

Fully fictional data. Run in the browser console with any project open as owner, not while a render is in progress. Nothing is saved (`commit()` is never called; originals are restored). No WBS link and no daily reports are used, so `ref = null` and approved quantity = submitted quantity up to the contract cap.

Globals needed: `S.P` with `info`, arrays `subs`, `sst`, `costs`, `prq`; functions `scSstRows`, `rsSstCalc`, `scxEngine`, `scxCostAmt`, `scxCum`, `scxKpi`, `scxSetlCalc`, `scxLedger`, `scxPhase`, `hrpSig`, `scLsig`, `ccur`; `xOkReps()` must be callable (returns no reports for the fictional sub id).

```js
(() => {
  const P = S.P, keep = { subs: P.subs, sst: P.sst, costs: P.costs, prq: P.prq, on: P.hqOnAcc };
  const sub = { id: 'gmS1', n: 'GM Fictional Sub', no: 'GM-001', act: true, amt: 1000000000,
    retP: 10, advPct: 20, advRp: 25, vatP: 10, insP: 5,
    ln: [{ id: 'L1', ti: 'Fence', ty: 'u', u: 'm', q: 1000, t: [] },
         { id: 'L2', ti: 'Survey', ty: 'ls', u: 'ls', q: 1, t: [] }],
    ded: [{ id: 't1', n: 'Statutory 2%', g: 'leg', m: 'p', v: 2, b: 'g', cap: '' },
          { id: 'c1', n: 'Camp fee', g: 'con', m: 'a', v: 1500000, b: 'g', cap: 2000000 },
          { id: 'n1', n: 'Levy on net 1%', g: 'con', m: 'p', v: 1, b: 'n', cap: '' }] };
  const o = { id: 'gmO1', no: 'SC-901', sub: 'gmS1', from: '2026-01-01', to: '2026-01-31',
    md: '', retP: 10, advP: 25, rows: [], claim: 330000000,
    lr: [{ ln: 'L1', q: 250.5, rate: 1234567 }, { ln: 'L2', q: 12.5, rate: 80000000 }],
    dl: [{ id: 'd1', t: 'food', n: '', amt: 3333333.4 }, { id: 'd2', t: 'late', n: '', amt: 1000000.4 }],
    ded: 4333333.8, xl: [{ id: 'x1', n: 'Bonus', g: 'add', amt: 2000000 }] };
  const adv = { id: 'gmA1', src: 'scadv', sb: 'gmS1', date: '2026-01-05',
    amount: 100000000, cur: ccur(), orig: 100000000 };
  try {
    P.subs = [sub]; P.sst = [o]; P.costs = [adv]; P.prq = [];
    P.hqOnAcc = [{ id: 'gmN1', sb: 'gmS1', date: '2026-02-01', amt: 7000000 }];
    const rows = scSstRows(o).map(y => ({ ln: y.x.id, q: y.q, prev: y.prev, ok: y.ok, amt: y.amt, okAmt: y.okAmt, flag: y.flag }));
    const c = rsSstCalc(o), E = scxEngine(o);
    const A = { rows, calc: { amt: c.amt, okAmt: c.okAmt, ret: c.ret, adv: c.adv, ded0: c.ded0, net: c.net },
      engine: JSON.parse(JSON.stringify(E)), cost: scxCostAmt(E) };
    o.st = 'apr'; o.f2 = 1; o.cov = JSON.parse(JSON.stringify(E)); delete o.cov.live;
    o.ap = { sig: hrpSig(o), lsig: scLsig(o), adv: E.adv, hq: { by: 'gm', at: 0 } };
    const B = { cum: scxCum('gmS1'), setl: scxSetlCalc('gmS1', 500000), phase: scxPhase(o),
      ledger: scxLedger('gmS1').map(x => [x.d, x.cr || 0, x.dr || 0, x.bal]) };
    B.kpi = (k => { const K = scxKpi('gmS1'); return Object.fromEntries(k.map(x => [x, K[x]])); })(
      ['amt','claims','appr','pct','rem','inv','payable','paid','unpaid','advPaid','advRem','held','rel','legPen']);
    return JSON.stringify({ A, B }, null, 1);
  } finally { P.subs = keep.subs; P.sst = keep.sst; P.costs = keep.costs; P.prq = keep.prq;
    if (keep.on === undefined) delete P.hqOnAcc; else P.hqOnAcc = keep.on; }
})()
```

Values derived by hand from the code (to be confirmed by the first real run; they are predictions, not observations):

| Item | Expected |
|---|---|
| L1 okAmt / L2 okAmt | 309,259,033.5 / 10,000,000 |
| `calc.okAmt`, `calc.ret`, `calc.adv` | 319,259,033.5; 31,925,903.35; 79,814,758.375 |
| `engine.gross` | 319,259,034 |
| lines in order | vat 31,925,903; ret 31,925,903; ins 15,962,952; adv 79,814,758; dl:d1 3,333,333 (con); dl:d2 1,000,000 (pen); d:t1 6,385,181; d:c1 1,500,000; d:n1 2,112,628; x:x1 +2,000,000; onacc 7,000,000 |
| `engine.adds`, `engine.inv` | 33,925,903; 353,184,937 |
| `engine.pay` | 204,150,182 (211,150,181 − 7,000,000 on-account + 1 rounding difference of itemised deductions) |
| `engine.other` | 14,331,142 |
| `cost` (accrual) | 233,498,315 |
| `cum.appr / payable / advRec / advRem / ret / ins / rem` | 319,259,034 / 204,150,182 / 79,814,758 / 20,185,242 / 31,925,903 / 15,962,952 / 680,740,966 |
| `kpi.pct / held / legPen / unpaid` | 31.9259034 / 47,888,855 / 7,385,181 / 204,150,182 |
| `setl.off`, `setl.rel`, `relAmt`, `due` | adv 20,185,242 + cl 500,000 from retention; ret 11,240,661, ins 15,962,952; 27,203,613; 0 |
| `phase[0]` | `winv` |
| ledger | 2026-01-05 dr 100,000,000; 2026-01-31 cr 290,964,940; 2026-02-01 dr 7,000,000; final balance 183,964,940 |

Additional scenarios worth capturing later: line with linked WBS tasks and stage reports (limits in §2.2), `msr` ruling, cumulative cap across two approved statements, second statement to exercise `scPrev` and advance exhaustion, informal statement (`inf`), invoice mismatch hold, staged payment through both the single-payment and the batch path.

---

## Open questions
1. Is the batch payment path (10:584) the only one used in production, and does it really leave advances unamortised and releases unrecorded (flaw 19)?
2. Is `creg.advpay` (direct advance entry without approval) still reachable in the current register form?
3. Should cumulative-previous use approved quantity instead of claimed (flaw 5)? Which did users rely on?
4. Intended VAT base when there are additions or penalties (flaws 3, 4)?
5. Are published custom pay-workflow templates in use, overriding the default chain?
6. Is there a generic permission guard in front of `rs.sgo` returns and `prq.paygo` (flaws 20, 24)?
7. Rounding policy for non-rial contracts.
