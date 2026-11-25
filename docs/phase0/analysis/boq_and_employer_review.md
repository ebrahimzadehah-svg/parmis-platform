# BOQ (فهرست بها) and employer statement review — legacy behaviour (draft)

Status: Phase 0 draft, read-only analysis of the legacy baseline. Nothing here was executed in a browser.
Reference notation: `07:N` = `baseline/src/07-app.js` line N, `08:N` = `baseline/src/08-fix.js` line N.
The statement engine itself (`pyCalcAll`, rules C-70..C-79) is documented in `CALCULATION_REGISTER.md` and is not repeated; this note covers what the engine calls from `bq.js`, the BOQ-mode branch, and the review layer `pb.js`.

Active versions (checked against `docs/phase0/function_map.json` and by grepping reassignments):

| Function | Active definition | Note |
|---|---|---|
| all `bq*` helpers, `stLive`, `stLiveOn`, `itemPctAt` | 07:10972–11055 | never redefined later |
| `stFreeze` | 07:14680 | replaces 07:11037 (adds per-section previous statement and `s.cx`) |
| `newStmt` | chain 07:2418 → 07:11041 → 07:14708 → 07:17596 | each layer wraps the previous one |
| `pyCalcAll` | 08:3017 wraps 07:14627 | wrapper first runs `prcFeeSync(P)` (purchase-fee items), then the original |
| `pb*` calculation functions (`pbRowsLive`, `pbSnap`, `pbAprInit`, `pbAprCalc`, `pbRec`, `pbApply`, `pbUnapply`, `pbWf`) | 07:20787–20882 | never redefined |
| `pbSubView`, `pbSec` | 08:3319, 08:3320 | view-only wrappers (`ipcLive`, 08:3299) |
| `pbAprView`, `pbCmpView`, `pbDisView`, `pbInvView` | 07:21187–21189, 07:21114 | view-only wrappers (print bar, voucher note) |
| `mgaState`, `mgaMine`, `ACT['mga.req']` | 07:24188, 07:24198, 07:24206 | moved to the workflow engine; see flaw F-01 |
| `drStatus` | 08:5331 wraps 07:4797 | only changes head-office reports |
| `dedSec` | 08:2381 | **unrelated**: recurring payroll deductions in the HR contract form, not statement deductions |

---

## 1. BOQ data model

Storage: `P.boq` — an array inside the project document, normalised by `boqL(P)` (07:10972). There is no separate collection.

| Field | Meaning | Source |
|---|---|---|
| `id` | `'bq' + 7 random chars`; the stable key used everywhere (statement quantities, review rows `bq:<id>`) | 07:11140 |
| `code`, `ti`, `u` | code, description, unit (free text) | 07:11140 |
| `q` | contract quantity | 07:11140, edit 07:11121 |
| `r` | unit price, in the row's own currency | 07:11140 |
| `cur`, `fx` | optional currency (only if different from the project currency) and the fixed rate "1 unit of `cur` = `fx` project currency" | 07:10974–10975, 07:11135–11136 |
| `it` | code of the contract item (`P.items[].code`) the row belongs to; empty = not billed | 07:10978, 07:11098 |
| `w` | links to site work items: `[{ c: <P.cw[].id>, f: <conversion factor> }]`; one BOQ row can have several, and one work item can feed several BOQ rows | 07:10996, 07:11137–11138 |

There are **no coefficient fields** (overhead, regional, mobilisation, tender plus/minus). The only "coefficient" (ضریب) in this module is `w[].f`, a unit-conversion factor from the site work item's unit to the BOQ unit (07:11084 tooltip, 07:11138 requires `f > 0`).

Links:
- **BOQ row → contract item** (`r.it`). `bqItems(P)` groups rows by item code and skips rows with no `it` (07:10978). An item is "BOQ-based" as soon as one row points at it (`bqIsItem`, 07:10980; `pyBasis` returns `'boq'`, 07:14600).
- **Contract item amount is derived**: `bqSync` sets `it.amount = Σ q × r × fx` over its rows, only when that sum is > 0 (07:10982–10988); if all rows share one foreign currency it also stores `it.cur`, `it.orig`, `it.rate` (07:10989). It runs after every BOQ edit (`bqDone`, 07:11117). The amount, currency and FX inputs of such items are locked in the contract-items screen (07:11186, 07:11190–11191) and global scaling is refused (07:11192).
- **BOQ row → site work item** (`P.cw`, the execution-works list of the daily report; shape at 07:5704: `id, no, ti, u, q, t (task), dc, w, mat`). Auto-link by equal code or equal title (07:11310–11314); seeding one BOQ row per unlinked work item (07:11144–11150).
- `P.fin.ctype` (`ls` / `boq` / `mix`, 07:10973) is a label only; no calculation reads it (set at 07:11118, 07:11291, 08:3172; read for display at 07:11073).

Import: tab/semicolon/comma separated text, columns code, description, unit, quantity, unit price, optional contract item code (07:11159–11169, 07:11319–11327). "Replace" keeps `id` and `w` of rows with the same code (07:11168).

Per-statement BOQ data lives on the statement object:

| Field | Meaning | Source |
|---|---|---|
| `s.bq` | `{ boqRowId: cumulative reported quantity }` — snapshot from approved daily reports up to `s.to`; its presence switches the statement to quantity mode (`qm = !!s.bq`) | 07:11045, 07:11049, 07:14636 |
| `s.bqa` | `{ boqRowId: cumulative quantity approved by the consultant/employer }`, sparse | 07:11243, 07:20853 |
| `s.pcts` | cumulative percent per contract item (0..1, 4 decimals); for BOQ items it is a derived cache | 07:14648 |
| `s.auto`, `s.pm`, `s.frz` | auto draft flag, manually overridden item codes, freeze timestamp | 07:11042, 07:11052, 07:14685 |

## 2. Formulas

### 2.1 Unit price factor — `bqK`

`bqK(r, P) = (+r.r || 0) × bqFx(r, P)` (07:10976), "unit price in the base currency".
`bqFx` = 1 when the row currency equals the project currency; otherwise `r.fx` if > 0, else the **current** table rate `fxConv(1, cur, projectCur, P)` (07:10975).
`bqVal = q × bqK` (07:10977). No overheads, no adjustment, no rounding.

### 2.2 Reported quantity from daily reports — `bqRep(P, to)` (07:10994–11004)

1. Build a map work-item id → list of `(boqRowId, factor)` from `r.w` (07:10996); factor defaults to 1 (`+x.f || 1`).
2. Take approved reports only: `xOkReps()` = reports of the open project whose `drStatus(r).st === 'ok'` (07:10313), with `r.date <= to` (07:10998).
3. For each work line `e` in `r.wk` with a work item `e.w` and quantity `e.v`: add `v × factor` to every linked BOQ row (07:10999–11000). Own crews and subcontractor lines are in the same `wk` array (`ex`, `sb` fields, 07:5172, 07:5357), so both count.
4. Quantities reported for work items with no BOQ link are collected in `un` and shown as "reported work without a BOQ row" (07:11000, 07:11093–11094); they never reach a statement.
5. Each total is rounded to **3 decimals** (07:11002).

`bqRepC` memoises per `P.id | P.updated | to`, invalidated when `S.dr.tl` is replaced or after 200 entries (07:11011, 07:11027).

### 2.3 Effective quantity — `bqEff(s, id)` (07:11008)

`approved (s.bqa[id])` if it is neither `null`/`undefined` nor `''`, otherwise `reported (s.bq[id])`, otherwise 0. So the three quantities are: contract `r.q`, reported `s.bq`, approved `s.bqa`; "measured" does not exist as a separate value.

### 2.4 BOQ-mode rows in `pyCalcAll` (branch `if (L && qm)`, 07:14639–14650)

For each BOQ row `r` of contract item `it` (amount `a`), statement `s`, previous statement `prev` of the same payment section:

| Quantity | Formula | Line |
|---|---|---|
| `k` | `bqK(r, P)` | 07:14642 |
| `q` (cumulative, effective) | `bqEff(s, r.id)` | 07:14642 |
| `qr` (cumulative, reported) | `+s.bq[r.id] \|\| 0` | 07:14642 |
| `pq` (previous cumulative) | `bqEff(prev, r.id)` if `prev.bq` exists; else `r.q × clamp(prev.pcts[it.code], 0, 1)`; 0 if no previous | 07:14643 |
| `qa` | approved value or `null` | 07:14644 |
| row cumulative / previous / period amount | `q × k`, `pq × k`, `(q − pq) × k` | 07:14646 |

Item level: `cur = Σ q×k`, `pv = Σ pq×k`, `period = cur − pv`, `curPct = cur / a` (0 if `a` is 0), `prevPct = pv / a` (07:14645, 07:14648–14649). `curPct` is **not clamped** and the period can be negative.
Percent cache: when the statement is live, or the project is "legacy" (no payment sections and no `cl`/`ins` items, 07:14628), `s.pcts[it.code] = round(curPct, 4)` is written back (07:14648). The amounts never use that rounded value.

Reported-versus-calculated difference: per item `rep = Σ qr × k`; `repDiff += rep − cur` (07:14645, 07:14648); `grossRep = gross + repDiff` (07:14670). It is the period gross that would result if the reported cumulative quantities were used instead of the approved ones for the current statement. Shown only when `|grossRep − gross| > 0.5` (07:11207).

A statement created before the BOQ existed has no `s.bq`, so its BOQ items fall through to the percent branch (07:14658–14659); a banner offers conversion via `st.bqref` (07:11228, 07:11242).

### 2.5 BOQ screen figures

Done-to-date = `bqRep(P, asOf)`; value done = `Σ done × bqK` (07:11073, 07:11076); "ready for statement" = `max(0, done − bqEff(lastStatementWithBq))` (07:11082); over-run colouring at > 100 % and > 125 % of contract quantity (07:11090).

## 3. Live statements and freezing

- `stLiveOn(s)` (07:11029): `s.auto` and `status === 'draft'` and not (management approval requested and its state is `wait` or `ok`).
- `stLive(P, s, prev)` (07:11030–11036) returns a **copy**: for every item not flagged in `s.pm`, `pct = max(itemPctAt(P, s.to), prev pct)`; and `bq = bqRepC(P, s.to).q` if the statement already has `bq` or any BOQ row is linked to an item. `itemPctAt` is the weighted task progress at a date from the approved-report timeline and returns `null` unless the schedule result belongs to that project (07:11012–11026).
- `pyCalcAll` uses the live copy only when `P === S.P` (07:14635); the stored statement is not updated while live.
- New statements are auto (`s.auto = true`, `s.pm = {}`), start with percentages and a `bq` snapshot taken at creation (07:11041–11046). Period: `from` = previous `to` + 1 day, `to` = report date (07:2423).
- Manual override of a lump-sum percent on an auto statement stores the value and flags `s.pm[code]` (07:11052, 07:11055); "refresh" clears all flags (07:11053). BOQ item percentages cannot be edited (07:11231).
- `stFreeze(s)` (07:14680–14686), only for drafts: if live, copies live `pcts` and `bq` into the statement and sets `s.frz`; always snapshots item-closing/instalment cumulative amounts into `s.cx` and their percent into `s.pcts`.
- Freeze call sites: status change away from draft (07:11237), workflow-stage select ≥ 3 (07:21015), and the first `mga.req` wrapper (07:11051). The last one is no longer reached, and the first two run after approval, when the statement is no longer live (flaw F-01).
- Non-auto statements with `bq`: quantities are re-snapshotted when the period end changes (07:11238) or on demand (`st.bqref`, 07:11242), while `bqSnapOk` (draft, not in approval, 07:11048). Period fields are locked during approval (07:11235–11236).
- Management-approval signature `stSig` (07:11058) covers number, period, `bq`, non-BOQ percentages, adjustments and lines; a change invalidates the approval.

## 4. Employer review (`pb.js`, 07:20757–21075)

Design stated in the banner: no parallel model; everything hangs on `P.stmts[]` and `P.pbD` (07:20758–20765).

### 4.1 Submitted version — `s.sub`

`pbRowsLive(s)` (07:20787–20793) flattens the engine result into rows with a unique key:

| Row kind | Key | Quantity / rate representation |
|---|---|---|
| BOQ row | `bq:<boqId>` | real quantities; `rate = k`; `amt = period`, rounded to 2 decimals |
| any non-BOQ contract item (percent, item-closing, instalments) | `it:<code>` | unit `٪`, contract qty 100, `rate = amount / 100`, quantities = percent × 100 rounded to 4 decimals |
| adjustment line | `adj:<id>` | lump sum, qty 1, `rate = amount` (the internal `pbadj` line is excluded) |

`pbSnap` (07:20796–20799) stores `s.sub = { at, by, date, ref, rows, total }`, sets `pbMode` (`priced`/`net`, output only, 07:20905) and `wf ≥ 2`. Taken automatically when the statement is sent (07:21004, 07:21006, 07:21015). The submitted version carries **no deductions** (07:20918). "Rebuild" archives the old one in `s.subOld` and discards an unsaved approved version (07:21020); refused once the approved version is saved.

### 4.2 Approved version — `s.apr2`

`pbAprInit` (07:20802–20806) copies each submitted row to `{ k, code, title, unit, cq, sRate, sCum, sAmt, prevQ, cumQ, rate, st, note }` with `cumQ`/`rate` initialised to the submitted values, plus `date, ref, arch, formNo, formDate, ded[], formNet, formNote, saved, hist`. The user edits per row the **approved cumulative quantity** and **approved rate** (07:21023), may add employer-added items (`k = new:<id>`, `isNew`, 07:21024), and enters deductions from the review form (فرم رسیدگی).

Formulas (`pbAprCalc`, 07:20815–20823):

| Value | Formula | Line |
|---|---|---|
| row approved amount | `round2((cumQ − prevQ) × rate)` | 07:20808 |
| approved gross | `round2(Σ row amounts)` | 07:20818 |
| deduction amount | `mode === 'pct'` → `gross × val / 100`, else `val`; rounded to 2 | 07:20819 |
| `vat` | sum of deductions with `kind === 'vat'` (an addition) | 07:20820 |
| `dedT` | sum of all other kinds: `adv, ins, ret, pen, oth` (07:20775) | 07:20820 |
| `net` | `round2(gross + vat − dedT)` | 07:20821 |
| `mism` | `net − formNet` if a form net is entered and they differ by more than 1 | 07:20822 |
| `diff` | `gross − submitted total` | 07:20822 |

Automatic row status (`pbRowSt`, 07:20809–20814): `none`, `rej` (approved ≤ 0.5 while submitted > 0.5), `rate`, `full`, `part`, `inc`; the user can override. "Suggest from contract terms" copies the statement's own lines as deduction rows, classifying them by Persian keywords in the title (07:21029–21030). "Match the form" books the mismatch as an extra row, flipping it to an addition when negative (07:21032).

### 4.3 Applying the approved version — `pbApply` (07:20850–20868)

Precondition in the handler: no later approved statement in the same section, and at least one of letter no., archive no., form no. (07:21034–21035).

1. Back up `pcts, bqa, lines, adj, pm, auto, status` once into `s.pbLive`, restore from it, set `auto = false` (07:20848–20851).
2. `bq:` rows → `s.bqa[id] = round4(cumQ)` for **every** BOQ row; `it:` rows → `s.pcts[code] = clamp(cumQ / 100, 0, 1)` and `pm[code] = 1`; `adj:` rows → amount replaced (07:20853–20855).
3. Status becomes `approved` (kept if `paid`) (07:20857).
4. Recalculate; `rest = approved gross − engine base`; if `|rest| > 0.5` add adjustment line `pbadj` ("rate corrections and new items") (07:20858–20859). This is where rate changes and employer-added items end up.
5. Statement lines are **replaced** by the review deductions as fixed amounts: `vat → add`, `adv → adv`, others → `ded` (07:20860).
6. `s.apr`, dispute reconciliation `pbRec`, `saved = true`, check values `A.chk = { gross: base, net }` (07:20861–20863); stage 8 if this statement has open disputes, else 9 (07:20865).

The handler warns when the engine net differs from the review net by more than 1 (advance cap or rows) (07:21037–21038). `pbUnapply` restores the backup, removes `pbadj`, undoes reconciliation, returns to `submitted`, stage 5 (07:20869–20872); refused if a later statement is approved or the invoice is sent (07:21040).

A second, older approval path still exists: typing the consultant's quantity straight into `s.bqa` on a sent statement (07:11201, 07:11243) and "register consultant approval" which only sets `s.apr` and `status = 'approved'` (07:11245).

### 4.4 Disputes — `P.pbD`

Record (07:20840, manual 07:21044): `id, auto, sid, no, sec, k, code, title, unit, type (q | rate | ded), amt, q, reason, note, st, res[], woff, hist[], at`.
Remaining amount `pbRem = amt − Σ res.amt − woff` (07:20826); "open" = state not `done`/`closed` (07:20827). States: `open, rev, resub, apr, done, closed` (07:20772).

Reconciliation `pbRec` (07:20833–20845), per approved row (not new, not adjustment), **cumulative**:
- quantity gap = `round2((sCum − cumQ) × sRate)`; rate gap = `round2(cumQ × (sRate − rate))` (07:20836).
- `target = max(0, gap − written-off amounts of closed disputes of the same key and type)` (07:20838–20839).
- `target > open remaining + 0.5` → a new dispute for the difference (07:20840).
- `target < open remaining − 0.5` → the difference is booked as a resolution on the oldest open disputes first; a dispute whose remainder drops to ≤ 0.5 becomes `apr` (07:20841).

Carry-over to the next statement works through the engine, not through the ledger: the previous cumulative is the **approved** quantity (`bqEff(prev)`, 07:14643; overwritten percent, 07:20854), so the next statement's reported cumulative automatically re-claims what was cut, and `pbRec` then nets it against the old dispute. Closing a dispute as `done`/`closed` moves its remainder to `woff` so it is not recreated (07:21041). "Resubmitted" is a marker only (07:21043). Deduction disputes are manual and never reconciled (07:21044).

### 4.5 Invoice and accounting

- `pb.inv` (07:21050–21056), only after the approved version is saved: `s.inv = { no, date, gross: approved gross, vat, other, total = gross + vat + other, dedT, st: 'issued' }`. VAT is typed by the user, pre-filled from the review form (07:20976). Contract deductions do not reduce the invoice; receivable = `total − dedT` (07:20978). Unique invoice number per project only (07:21053). Void keeps history in `s.invVoid`, not allowed after "sent" (07:21058).
- Sales-invoice list across projects: `sinvAll` (07:21082–21091), balance = `total − dedT − payments linked to the statement`.
- Voucher generation (07:18820–18836): statements with status `approved`/`paid`. With a saved approved version the voucher is produced **only once an invoice exists**, dated at the invoice date (07:18823–18824); otherwise at the statement date. Credit revenue = engine `base` (+ invoice "other"), credit VAT = invoice VAT; statement lines are debited to accounts chosen by **Persian keywords in the line title** (insurance, retention, tax, else other) or advance (07:18828–18832); receivable = credits − debits (07:18834).
- The approval date also drives the cash forecast and the revenue ledger entry (07:22784, 07:29524).

## 5. Workflow states

Two overlapping state fields.

`s.status` (07:2411): `draft → submitted → approved → paid`.

| Transition | Trigger | Guard / effect | Line |
|---|---|---|---|
| draft (live) → draft (in approval) | management approval request | live recalculation stops | 07:11029, 07:24206 |
| draft → submitted | "register sending to employer" | approval state `ok`; stores `s.sent`; snapshot `s.sub`; stage ≥ 3 | 07:11244, 07:21004 |
| draft → any | status drop-down | approval `ok` required when online and not yet sent; `stFreeze`; snapshot | 07:11234, 07:11237, 07:21006 |
| submitted → approved | legacy "register consultant approval" | none | 07:11245 |
| submitted → approved | `pbApply` | see 4.3 | 07:20857 |
| approved → submitted | `pbUnapply` | see 4.3 | 07:20870 |
| any → paid | status drop-down only | no link to recorded payments | 07:2738 |

`s.wf` (07:20768), 12 stages: 1 draft, 2 ready to send, 3 sent, 4 under employer review, 5 reviewed copy received, 6 awaiting review form, 7 approved statement and review form received, 8 disputes under review, 9 ready to invoice, 10 invoiced, 11 invoice sent, 12 closed.
Automatic moves: 2 on snapshot (07:20798); 3 on send (07:21004); 5 on starting the approved version (07:21021); 7 when form number or form net is entered (07:21022); 8/9 on apply (07:20865); 5 on un-apply (07:20871); 10 invoice, 11 invoice sent, 9 invoice void (07:21055–21058). The user can set any stage by hand; only "≥ 3 from draft" and "≥ 10 without invoice" are checked (07:21013–21017). If `s.wf` is empty it is inferred from status and invoice (07:20875–20882). Stages 4, 6 and 12 are manual only.

## 6. Country-specific versus generic

| Topic | Finding | Line |
|---|---|---|
| Price-list coefficients (overhead «بالاسری», regional, mobilisation, tender plus/minus) | **Not implemented.** The price is the contract unit rate times FX only | 07:10976 |
| Price adjustment («تعدیل», index-based) | **Not implemented.** Only a free manual adjustment line per statement, labelled "adjustment / extra work" | 07:20791, 07:2753 |
| Review form («فرم رسیدگی»), consultant («مشاور») approval, three-party signature block | Iranian practice in naming and layout; mechanics are a generic "certified versus applied" comparison | 07:20936, 07:21070 |
| Deduction kinds: advance recovery, VAT, insurance, retention («حسن انجام کار»), penalties | Iranian defaults as a fixed list; amounts are user-entered | 07:20775 |
| Keyword classification of line titles (insurance, retention, tax, penalty) | Persian-language dependent; used for suggestions and for account selection | 07:21030, 07:18831–18832 |
| Currencies IRR, IRT (= 10 IRR), USD, EUR; default project currency IRR; built-in fallback rates | Iran-specific constants | 07:582, 07:2530, 07:2537, 07:2541 |
| Statement period dates | stored as ISO dates; Jalali only for display | 07:2423 |
| Generic mechanics | cumulative-less-previous valuation, BOQ link to site work with conversion factor, certified quantity overriding reported, dispute ledger, invoice from certified amount | sections 2–4 |

## 7. Suspected flaws and risks

| ID | Finding | Line |
|---|---|---|
| F-01 | **Freeze is skipped on the approval request (suspected regression, not verified at runtime).** The workflow-engine version of `ACT['mga.req']` is a plain replacement, so the earlier wrapper that called `stFreeze` is lost. After the request, `stLiveOn` is false and the engine uses the stored `s.bq`/`s.pcts`, which for an auto draft are still the values taken when the statement was created. The approval signature is also computed on those stored values. The two remaining freeze call sites run only after approval is `ok`, when `stLiveOn` is already false, so they snapshot `s.cx` but not the live quantities | 07:11051, 07:24206–24213, 07:11029, 07:11045, 07:14682–14683 |
| F-02 | `bqRep(P, to)` ignores its `P` for the report source: `xOkReps` always reads reports of the open project. With the database not ready it returns nothing, so a live BOQ draft would show zero quantities, and the status-change guard is also skipped in that state (effect not verified at runtime) | 07:10313, 07:10998, 07:11234 |
| F-03 | Money is binary floating point throughout; row amounts are unrounded in the engine but rounded to 2 decimals in the review layer, and tolerances of 0.5 and 1 currency unit are hard-coded | 07:14646, 07:20776, 07:20822, 07:20840 |
| F-04 | Three different quantity precisions: 3 decimals from reports, 4 in the review layer, free input for approved quantities | 07:11002, 07:20777, 07:11243 |
| F-05 | 4-decimal percent cache: `s.pcts` for BOQ items is rounded while amounts are not; a later statement whose predecessor lacks `bq` rebuilds the previous quantity from that rounded percent | 07:14648, 07:14643 |
| F-06 | Non-BOQ items are sent to the employer as "percent × 100" with 4 decimals and `rate = amount / 100`; the approved amount is recomputed from rounded quantities, so an untouched row can differ from the submitted amount | 07:20790, 07:20808 |
| F-07 | No cap on over-measurement: cumulative quantity may exceed contract quantity and item percent may exceed 1 (only coloured in the UI) | 07:14648, 07:11090 |
| F-08 | Approved **rate** is not stored anywhere reusable: the rate cut is merged into one lump `pbadj` line, and the next statement starts again from the contract rate. If the user does not re-enter the rate, `pbRec` sees no gap and marks the old rate dispute as approved although it was never paid | 07:20859, 07:20804, 07:20836–20841 |
| F-09 | Same effect for item-closing and instalment rows: `pbApply` writes `s.pcts`, which the engine ignores for those bases, so the next statement's previous cumulative is the full amount and an untouched row auto-resolves the dispute | 07:20854, 07:14652 |
| F-10 | Employer-added items exist only in the approved version of one statement and are folded into `pbadj`; they are never cumulative | 07:21024, 07:20859 |
| F-11 | `pbApply` replaces all statement lines by fixed amounts; the engine then caps the advance line at the remaining advance, so engine net can differ from the review form (only a toast) | 07:20860, 07:14665, 07:21038 |
| F-12 | Review deductions are a flat percentage of approved gross; VAT is "any row of kind `vat`" and is added before deductions; invoice VAT is a free-typed number | 07:20819–20821, 07:21052 |
| F-13 | Two approval paths with different accounting timing (statement date versus invoice date); un-apply is allowed while an issued, unsent invoice exists, leaving an invoice with stale amounts | 07:11245, 07:18823, 07:21040 |
| F-14 | Voucher revenue uses engine `base` while the invoice shows approved gross; they agree only within the 0.5 tolerance of `pbadj` and when no cap applies | 07:18825, 07:21055 |
| F-15 | Account selection and deduction kinds depend on Persian keywords in free-text titles | 07:18831–18832, 07:21030 |
| F-16 | `pyCalcAll` has side effects: writes `s.pcts` in legacy mode, runs `prcFeeSync` and may schedule a save; the "next statement" card temporarily pushes a statement into `P.stmts` | 07:14648, 08:3017, 07:11302 |
| F-17 | A foreign-currency row without `fx` is valued at today's table rate, so history would move with the exchange rate. All creation paths found do set `fx` (currency change, import, wizard), so this is a residual risk for rows created otherwise | 07:10975, 07:11135, 07:11165, 07:11342 |
| F-18 | Deleting a BOQ row silently removes it from earlier statements; deleting a work item drops its reported quantities | 07:11142, 07:5705 |
| F-19 | `bqSync` keeps the old item amount when the BOQ sum is 0, so item percent can be computed against a stale amount | 07:10987 |
| F-20 | `paid` is a manual label; dispute state `apr` counts as "open" in counters; the `done` branch in `pbRec` is dead because closing already moves the remainder to `woff` | 07:2738, 07:20827, 07:20998, 07:20838, 07:21041 |
| F-21 | Duplicated logic: quantity aggregation from reports exists twice (`cwDone` and `bqRep`); the filter of the BOQ list is written twice; the import parser exists twice; an older "volumes" module has its own done/approved quantities feeding percentages | 07:4878, 07:10998, 07:11075, 07:11131, 07:11162, 07:11322, 07:2742–2748, 07:2810 |
| F-22 | The line references for C-71, C-72 and C-75..C-78 in `CALCULATION_REGISTER.md` are about 9 lines above the current positions in the split file (for example the lump-sum row is at 07:14658–14659) | 07:14658 |

## 8. Proposed golden-master scenario (`browser/06_boq_review`)

All data is fictional. Run in the console of the synthetic legacy build with the whole app loaded (the wrapper in `08-fix.js` must be active).
Globals that must exist: `S` (`S.P`, `S.db.uid`, `S.asOf`), `CUR`, `pyCalcAll`, `bqItems`, `bqK`, `bqEff`, `pbSnap`, `pbAprInit`, `pbAprCalc`, `pbRec`, `pbApply`, `pbUnapply`, `pbRem`, `pbD`.
Parts A and B use a project object that is not the open project, so live mode is off and nothing is saved. Part C needs `S.P` to point at the test project because `calcStmt` reads `S.P` (07:2417); the swap is synchronous and restored in `finally`. No statement is a draft, so live mode stays off there too. Random ids and timestamps are excluded from the output.

```js
(() => {
  const L = () => [{ id: 'l1', kind: 'ded', title: 'Retention', mode: 'pct', val: 5 }, { id: 'l2', kind: 'add', title: 'VAT', mode: 'pct', val: 10 }];
  const mk = () => ({ id: 'TESTBOQ', info: { name: 'BOQ test', start: '2026-01-01', currency: 'IRR' }, fin: { advancePct: 10, lines: [] }, tasks: [], pays: [], pbD: [],
    items: [{ code: 'A1', title: 'Earthworks', amount: 10000000 }, { code: 'A2', title: 'Imported equipment', amount: 50000000 }, { code: 'A3', title: 'Engineering', amount: 2000000 }],
    boq: [{ id: 'b1', code: '0101', ti: 'Excavation', u: 'm3', q: 1000, r: 6000, it: 'A1', w: [{ c: 'cw1', f: 1 }] },
      { id: 'b2', code: '0102', ti: 'Trench', u: 'm', q: 200, r: 20000, it: 'A1', w: [] },
      { id: 'b3', code: '0201', ti: 'Pump set', u: 'set', q: 10, r: 50, cur: 'USD', fx: 100000, it: 'A2', w: [] },
      { id: 'b4', code: '0999', ti: 'Not assigned', u: 'no', q: 5, r: 1000, it: '', w: [] }],
    stmts: [{ id: 's1', no: 1, date: '2026-01-31', from: '2026-01-01', to: '2026-01-31', status: 'submitted', pcts: { A3: 0.25 }, bq: { b1: 300, b2: 50.5, b3: 2 }, adj: [], lines: L() },
      { id: 's2', no: 2, date: '2026-02-28', from: '2026-02-01', to: '2026-02-28', status: 'submitted', pcts: { A3: 0.5 }, bq: { b1: 650.125, b2: 120, b3: 2 }, adj: [], lines: L() }] });
  const r2 = x => Math.round(x * 100) / 100, r6 = x => Math.round(x * 1e6) / 1e6, out = {};
  /* A — engine in BOQ mode, approved quantities set directly */
  const P = mk(); P.stmts[0].bqa = { b1: 280 }; P.stmts[1].bqa = { b3: 1.5 };
  const M = pyCalcAll(P);
  out.A = P.stmts.map(s => { const c = M.get(s.id); return { no: s.no, qm: c.qm, live: c.live,
    rows: c.rows.map(r => [r.code, r.pb, r6(r.prevPct), r6(r.curPct), r2(r.prevAmt), r2(r.curAmt), r2(r.period)]),
    bqRows: c.bqRows.map(x => [x.r.id, x.k, x.pq, x.qr, x.qa, x.q, r2(x.prevAmt), r2(x.cumAmt), r2(x.period)]),
    gross: r2(c.gross), grossRep: r2(c.grossRep), cum: r2(c.cum), base: r2(c.base), net: r2(c.net), storedPcts: s.pcts }; });
  out.A_k = P.boq.map(r => [r.id, bqK(r, P)]); out.A_items = [...bqItems(P).keys()];
  /* B — review formulas and dispute ledger, pure */
  const row = (k, sRate, sCum, prevQ, cumQ, rate, x) => Object.assign({ k, code: k, title: k, unit: '', cq: 0, sRate, sCum, sAmt: r2((sCum - prevQ) * sRate), prevQ, cumQ, rate, st: '', note: '' }, x);
  const sub = rows => ({ rows: rows.filter(r => !r.isNew).map(r => ({ k: r.k, amt: r.sAmt, curQ: r.sCum - r.prevQ })) });
  const Q = { id: 'TESTPB', pbD: [] }, D = [{ id: 'd1', kind: 'ret', mode: 'pct', val: 5 }, { id: 'd2', kind: 'vat', mode: 'pct', val: 10 }, { id: 'd3', kind: 'adv', mode: 'fix', val: 100000 }];
  const R1 = [row('bq:b1', 6000, 300, 0, 280, 6000), row('bq:b2', 20000, 50.5, 0, 50.5, 18000), row('it:A3', 20000, 25, 0, 25, 20000), row('new:x', 0, 0, 0, 1, 150000, { isNew: 1, st: 'new' })];
  const R2 = [row('bq:b1', 6000, 650.125, 280, 650.125, 6000), row('bq:b2', 20000, 120, 50.5, 110, 18000), row('it:A3', 20000, 50, 25, 50, 20000)];
  const t1 = { id: 't1', no: 1, sub: sub(R1), apr2: { rows: R1, ded: D, formNet: 3300000 } }, t2 = { id: 't2', no: 2, sub: sub(R2), apr2: { rows: R2, ded: D, formNet: '' } };
  const led = X => pbD(X).map(d => [d.no, d.k, d.type, d.amt, d.q, d.st, (d.res || []).map(x => [x.no, x.amt]), pbRem(d)]);
  const cx = s => { const X = pbAprCalc(s); return { rows: X.rows.map(r => [r.k, r.amt, r.st2]), gross: X.gross, vat: X.vat, dedT: X.dedT, net: X.net, mism: X.mism, sub: X.sub, diff: X.diff }; };
  out.B = { c1: cx(t1), c2: cx(t2) }; pbRec(Q, t1); out.B.ledger1 = led(Q); pbRec(Q, t2); out.B.ledger2 = led(Q);
  /* C — snapshot, apply and un-apply on the real functions (S.P swapped) */
  const keep = S.P, T = mk();
  try { S.P = T; const s1 = T.stmts[0], s2 = T.stmts[1];
    pbSnap(s1, 'L-1', '2026-02-05'); const A = pbAprInit(s1); A.date = '2026-02-20'; A.ref = 'R-1'; A.formNet = 13800000; A.ded = D.map(d => Object.assign({}, d));
    A.rows.find(r => r.k === 'bq:b1').cumQ = 280; A.rows.find(r => r.k === 'bq:b2').rate = 18000; A.rows.push(row('new:x', 0, 0, 0, 1, 150000, { isNew: 1, st: 'new' }));
    const c = pbApply(s1); pbSnap(s2, 'L-2', '2026-03-05');
    out.C = { subTotal1: s1.sub.total, subRows1: s1.sub.rows.map(r => [r.k, r.unit, r.cq, r.rate, r.prevQ, r.cumQ, r.amt]), status: s1.status, wf: s1.wf, bqa: s1.bqa, pcts: s1.pcts, pm: s1.pm,
      adj: s1.adj.map(a => [a.id, a.amount]), lines: s1.lines.map(l => [l.kind, l.mode, l.val]), chk: A.chk, base: r2(c.base), net: r2(c.net), ledger: led(T),
      subRows2: s2.sub.rows.map(r => [r.k, r.prevQ, r.cumQ, r.amt]), subTotal2: s2.sub.total };
    pbUnapply(s1); out.C.after = { status: s1.status, wf: s1.wf, bqa: s1.bqa, adj: s1.adj.length, ledger: led(T).length, saved: s1.apr2.saved };
  } finally { S.P = keep; }
  return JSON.stringify(out);
})()
```

Hand-computed expectations (to be confirmed by the recorded run; not executed here):

- **A, statement 1:** A1 = 280 × 6,000 + 50.5 × 20,000 = 2,690,000 (percent 0.269); A2 = 2 × 5,000,000 = 10,000,000; A3 = 500,000. Gross 13,190,000; `grossRep` 13,310,000 (b1 reported 300 against approved 280); net = 13,190,000 + 1,319,000 − 659,500 = 13,849,500.
- **A, statement 2:** A1 cumulative 6,300,750, period 3,610,750, percent 0.630075 (stored 0.6301); A2 period (1.5 − 2) × 5,000,000 = −2,500,000; A3 period 500,000. Gross 1,610,750; `grossRep` 4,110,750; cumulative 14,800,750; net 1,691,287.5. Row b4 is absent from all results.
- **B, statement 1:** row amounts 1,680,000 (`part`), 909,000 (`rate`), 500,000 (`full`), 150,000 (`new`); gross 3,239,000; VAT 323,900; deductions 261,950; net 3,300,950; mismatch 950; submitted 3,310,000; difference −71,000. Ledger: quantity dispute 120,000 (20 units) on b1, rate dispute 101,000 on b2.
- **B, statement 2:** gross 3,791,750; submitted 4,110,750; difference −319,000. Ledger: b1 dispute resolved by 120,000 (state `apr`, remainder 0); b2 rate dispute 101,000 still open; new b2 quantity dispute 200,000 (10 units); new b2 rate dispute 119,000.
- **C:** submitted total 13,310,000; approved gross 13,239,000; `bqa` = {b1: 280, b2: 50.5, b3: 2}; `pbadj` = +49,000 (−101,000 rate cut + 150,000 new item); lines fixed 661,950 (deduction), 1,323,900 (addition), 100,000 (advance, below the 6,200,000 cap); check gross 13,239,000 and net 13,800,950; status `approved`; stage 8; second submitted total 4,110,750 with b1 previous quantity 280. After un-apply: status `submitted`, stage 5, `bqa` empty, no `pbadj`, empty ledger.

Not covered by this scenario and needing a separate one with real report fixtures: `bqRep` (approved daily reports → quantities), `stLive`/`stFreeze`, and the F-01 sequence (create auto draft → add approved reports → request management approval → compare amounts before and after).

## Open questions

1. F-01: does requesting management approval really revert an auto draft to its creation-time quantities? Needs one runtime check.
2. Should the target keep both approval paths (direct consultant quantity, and the full review form), or only the second?
3. Are price-list coefficients and index-based adjustment required in the target for Iran, given that the legacy has neither?
4. How should an approved rate change and employer-added items be carried cumulatively (F-08, F-10)?
5. Which document is authoritative for revenue: the engine base or the invoice gross (F-14)?
